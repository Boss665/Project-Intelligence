/**
 * Practice: short drills on a student's weakest topics, and published test
 * papers they sit against the clock. Every marked answer is recorded, and
 * each topic keeps a mastery score that leans on recent answers.
 *
 * A session keeps a copy of its questions (answers included, never sent to
 * the student before marking), so later edits to the bank don't change a
 * paper someone is sitting or has sat.
 */
import type {
  BankQuestion,
  Difficulty,
  MarkedAnswer,
  PracticeOverview,
  PracticeQuestion,
  PracticeSession,
  SessionSummary,
  StudentPaper,
  TopicMastery,
} from "@/lib/types";
import { generate, MAX_INPUT_CHARS, parseJsonReply, planOf } from "./ai";
import { HttpError, type UserRow } from "./auth";
import { newId } from "./crypto";
import { db } from "./db";
import { getPublishedPaper, paperQuestions } from "./papers";
import { award, awardStreak, balance, owns, sessionPoints, streak, unlockPaper } from "./points";
import { liveCandidates, writeQuestionsWithAI } from "./question-bank";
import { questionsFromTemplates } from "./templates";
import { EARN, band } from "@/lib/shop";

const DAY_MS = 86_400_000;
/** Questions answered this recently aren't picked for a drill again. */
const RECENT_DAYS = 7;
/** How many weak topics a "Practise these" drill covers. */
const WEAK_TOPICS = 3;
/** A topic scoring under this counts as weak. */
const WEAK_BELOW = 70;
export const DRILL_SIZE = 5;

interface SessionRow {
  id: string;
  user_id: string;
  kind: string;
  title: string;
  subject: string;
  level: string;
  paper_id: string;
  questions: string;
  responses: string;
  marked: string;
  duration_min: number;
  started_at: number;
  finished_at: number | null;
  score: number;
  max_score: number;
}

/** What a student may see of a question before answering it. */
function forStudent(q: BankQuestion): PracticeQuestion {
  return {
    id: q.id,
    type: q.type,
    text: q.text,
    ...(q.options ? { options: q.options } : {}),
    ...(q.parts ? { parts: q.parts } : {}),
    marks: q.marks,
    topic: q.topic,
    difficulty: q.difficulty,
  };
}

function loadRow(userId: string, id: string) {
  const row = db().prepare("SELECT * FROM practice_sessions WHERE id = ? AND user_id = ? AND kind != 'game'").get(id, userId) as SessionRow | undefined;
  if (!row) throw new HttpError(404, "Practice session not found.");
  return row;
}

function toSession(row: SessionRow): PracticeSession {
  const questions = JSON.parse(row.questions) as BankQuestion[];
  return {
    id: row.id,
    kind: row.kind === "paper" ? "paper" : "drill",
    title: row.title,
    subject: row.subject,
    level: row.level,
    paperId: row.paper_id,
    questions: questions.map(forStudent),
    responses: JSON.parse(row.responses) as Record<string, string>,
    marked: JSON.parse(row.marked) as MarkedAnswer[],
    durationMin: row.duration_min,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    score: row.score,
    maxScore: row.max_score,
    pointsEarned: sessionPoints(row.user_id, row.id),
  };
}

function startSession(user: UserRow, s: { kind: "drill" | "paper"; title: string; subject: string; level: string; paperId?: string; questions: BankQuestion[]; durationMin?: number }) {
  const id = newId("ps");
  const maxScore = s.questions.reduce((n, q) => n + q.marks, 0);
  db()
    .prepare(
      "INSERT INTO practice_sessions (id, user_id, kind, title, subject, level, paper_id, questions, duration_min, started_at, max_score) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
    )
    .run(id, user.id, s.kind, s.title, s.subject, s.level, s.paperId ?? "", JSON.stringify(s.questions), s.durationMin ?? 0, Date.now(), maxScore);
  return getSession(user, id);
}

export function getSession(user: UserRow, id: string) {
  return toSession(loadRow(user.id, id));
}

/* ---------- mastery ---------- */

/** Mixes a new result (0–100) into a topic's score: the newest answers count for 30%. */
export function nextMastery(old: number | null, result: number) {
  return old === null ? result : 0.7 * old + 0.3 * result;
}

/** Records marked answers and updates mastery. Returns the topics that moved up a band. */
function recordAttempts(user: UserRow, session: SessionRow, questions: BankQuestion[], marked: MarkedAnswer[]) {
  const bandUps: string[] = [];
  const conn = db();
  const now = Date.now();
  const insert = conn.prepare(
    "INSERT INTO attempts (user_id, session_id, question_id, subject, topic, marks_got, marks_max, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
  );
  const current = conn.prepare("SELECT score, attempts FROM topic_mastery WHERE user_id = ? AND subject = ? AND topic = ?");
  const upsert = conn.prepare(
    "INSERT INTO topic_mastery (user_id, subject, topic, score, attempts, last_seen) VALUES (?, ?, ?, ?, ?, ?) " +
      "ON CONFLICT (user_id, subject, topic) DO UPDATE SET score = excluded.score, attempts = excluded.attempts, last_seen = excluded.last_seen"
  );
  conn.exec("BEGIN");
  try {
    for (const m of marked) {
      const q = questions.find((x) => x.id === m.questionId);
      if (!q) continue;
      insert.run(user.id, session.id, q.id, session.subject, q.topic, m.marksGot, m.marksMax, now);
      const old = current.get(user.id, session.subject, q.topic) as { score: number; attempts: number } | undefined;
      const result = m.marksMax > 0 ? (100 * m.marksGot) / m.marksMax : 0;
      const next = nextMastery(old?.score ?? null, result);
      upsert.run(user.id, session.subject, q.topic, next, (old?.attempts ?? 0) + 1, now);
      if (old && band(Math.round(next)) > band(Math.round(old.score)) && !bandUps.includes(q.topic)) bandUps.push(q.topic);
    }
    conn.exec("COMMIT");
  } catch (error) {
    conn.exec("ROLLBACK");
    throw error;
  }
  return bandUps;
}

/** Points for marked answers (full marks only) and for topics that moved up a band. */
function payAnswers(user: UserRow, session: SessionRow, marked: MarkedAnswer[], bandUps: string[]) {
  let total = 0;
  for (const m of marked) {
    if (m.marksMax > 0 && m.marksGot >= m.marksMax) {
      total += award(user.id, "answer", `${session.id}:${m.questionId}`, EARN.correctAnswer, `Correct answer in ${session.title}`, session.id);
    }
  }
  for (const topic of bandUps) {
    total += award(user.id, "band", `${session.id}:${topic}`, EARN.bandUp, `${topic} moved up a level`, session.id);
  }
  return total;
}

/** Topics for a subject at the student's level, weakest first: low scores, then never practised, then the rest. */
export function topicMastery(user: UserRow, subject: string): TopicMastery[] {
  const rows = db()
    .prepare("SELECT topic, score, attempts, last_seen FROM topic_mastery WHERE user_id = ? AND subject = ?")
    .all(user.id, subject) as Array<{ topic: string; score: number; attempts: number; last_seen: number }>;
  // Only topics with a question staff have checked: an unchecked one may be what another student typed.
  const bankTopics = db()
    .prepare("SELECT DISTINCT topic FROM questions WHERE subject = ? AND level = ? AND status = 'live' AND needs_check = 0")
    .all(subject, user.level) as Array<{ topic: string }>;
  const byTopic = new Map<string, TopicMastery>();
  for (const { topic } of bankTopics) byTopic.set(topic, { topic, score: null, attempts: 0, lastSeen: null });
  for (const r of rows) byTopic.set(r.topic, { topic: r.topic, score: Math.round(r.score), attempts: r.attempts, lastSeen: r.last_seen });
  const rank = (t: TopicMastery) => (t.score === null ? 1 : t.score < WEAK_BELOW ? 0 : 2);
  return [...byTopic.values()].sort(
    (a, b) => rank(a) - rank(b) || (a.score ?? 0) - (b.score ?? 0) || (a.lastSeen ?? 0) - (b.lastSeen ?? 0) || a.topic.localeCompare(b.topic)
  );
}

export function overview(user: UserRow, subject: string): PracticeOverview {
  const topics = topicMastery(user, subject);
  const recent = (
    db()
      .prepare("SELECT * FROM practice_sessions WHERE user_id = ? AND subject = ? ORDER BY started_at DESC LIMIT 8")
      .all(user.id, subject) as unknown as SessionRow[]
  ).map(summary);
  return {
    subject,
    level: user.level,
    topics,
    weak: topics.slice(0, WEAK_TOPICS).map((t) => t.topic),
    recent,
    points: balance(user.id),
    streak: streak(user.id),
  };
}

function summary(row: SessionRow): SessionSummary {
  return {
    id: row.id,
    kind: row.kind === "paper" ? "paper" : "drill",
    title: row.title,
    subject: row.subject,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    score: row.score,
    maxScore: row.max_score,
  };
}

/* ---------- drills ---------- */

/** The difficulty a drill aims at for a topic: easy while it's weak, hard once it's strong. */
function targetDifficulty(score: number | null): Difficulty {
  if (score === null || score < 40) return 1;
  return score < 75 ? 2 : 3;
}

/** How a drill gets its questions. */
export interface DrillOptions {
  /**
   * Fresh questions: skip the bank and have the AI write new ones aimed at
   * the student's weak topics and level, on the Standard tier and the
   * student's own usage. They're added to the bank for an admin to check.
   */
  fresh?: boolean;
  /** Only word problems ("word"), or any type. */
  type?: "any" | "word";
}

/**
 * A short drill on the given topics (or the student's weakest). Bank
 * questions come first, nearest the right difficulty and not answered in
 * the last week; then new ones from approved templates (answers worked out
 * in code); the AI writes any still missing, for this student (see
 * writeQuestionsWithAI's forStudent). With `fresh`, the AI writes them all.
 */
export async function startDrill(user: UserRow, subject: string, chosen: string[], options: DrillOptions = {}, count = DRILL_SIZE) {
  const type = options.type ?? "any";
  if (!subject) throw new HttpError(400, "Pick a subject first.");
  if (!user.level) throw new HttpError(400, "Set your school level first.");
  const mastery = topicMastery(user, subject);
  const topics = chosen.length ? chosen : mastery.slice(0, WEAK_TOPICS).map((t) => t.topic);
  if (topics.length === 0) throw new HttpError(400, "There are no questions for this subject yet. Type a topic to practise.");

  const recent = new Set(
    (
      db().prepare("SELECT question_id FROM attempts WHERE user_id = ? AND created_at > ?").all(user.id, Date.now() - RECENT_DAYS * DAY_MS) as Array<{
        question_id: string;
      }>
    ).map((r) => r.question_id)
  );
  const picked: BankQuestion[] = [];
  // Take turns between topics so a drill covers all of them. Fresh drills skip the bank.
  const pools = (options.fresh ? [] : topics).map((topic) => {
    const target = targetDifficulty(mastery.find((m) => m.topic === topic)?.score ?? null);
    return liveCandidates({ subject, level: user.level, topics: [topic], type })
      .filter((q) => !recent.has(q.id))
      .sort((a, b) => Math.abs(a.difficulty - target) - Math.abs(b.difficulty - target));
  });
  for (let round = 0; picked.length < count && pools.some((p) => p.length); round++) {
    for (const pool of pools) {
      const next = pool.shift();
      if (next && picked.length < count) picked.push(next);
    }
  }

  const weakest = mastery.find((m) => topics.includes(m.topic));
  if (picked.length < count && !options.fresh) {
    picked.push(
      ...questionsFromTemplates({ subject, level: user.level, topics, count: count - picked.length, difficulty: targetDifficulty(weakest?.score ?? null), type }),
    );
  }
  const missing = count - picked.length;
  if (missing > 0) {
    try {
      picked.push(
        ...(await writeQuestionsWithAI(user, {
          subject,
          level: user.level,
          topics,
          count: missing,
          difficulty: targetDifficulty(weakest?.score ?? null),
          type,
          forStudent: true,
        })),
      );
    } catch (error) {
      // A drill with fewer questions is still useful; with none, say why.
      if (picked.length === 0) throw error;
    }
  }
  // "Fractions drill", "Fractions and Decimals", "Fractions, Decimals and 1 more".
  const title = (type === "word" ? "Word problems: " : "") + (
    topics.length === 1
      ? `${topics[0]} drill`
      : topics.length === 2
        ? `${topics[0]} and ${topics[1]}`
        : `${topics.slice(0, 2).join(", ")} and ${topics.length - 2} more`);
  return startSession(user, { kind: "drill", title, subject, level: user.level, questions: picked });
}

/* ---------- marking ---------- */

function norm(text: string) {
  return text
    .toLowerCase()
    .replace(/\*\*/g, "")
    // The commas in 1,000 go; a decimal point stays, or "1.5 cm" would read as "15 cm".
    .replace(/(?<=\d),(?=\d{3}(?!\d))/g, "")
    .replace(/(?:[\s,;:!?'"]|\.(?!\d))+/g, " ")
    .trim();
}

/** An answer squeezed for comparing: numbers by value ("1,000" = "1000", "0.50" = "0.5"), the rest without case, spaces or punctuation. */
function squeeze(text: string) {
  const plain = text.replace(/\*\*/g, "").trim();
  if (/\d/.test(plain) && /^[-+]?(?:\d{1,3}(?:,\d{3})+|\d*)(?:\.\d+)?$/.test(plain)) return String(Number(plain.replace(/,/g, "")));
  // A space between two digits stays: "1 1/2" isn't "11/2".
  return norm(plain).replace(/(?<!\d) | (?!\d)/g, "");
}

/** An option letter at the start of an answer ("A. 100", "(b) 2/3", "C) cat", "D: 9") and what follows it. "A 100" or "a lot" has no label. */
const OPTION_LABEL = /^(?:\(([a-f])\)|([a-f])(?:\)|\.(?!\d)|:))\s*([\s\S]*)$/i;

function splitLabel(text: string) {
  const m = OPTION_LABEL.exec(text.trim());
  if (!m) return { label: "", value: squeeze(text), whole: squeeze(text) };
  return { label: (m[1] ?? m[2]).toLowerCase(), value: squeeze(m[3]), whole: squeeze(text) };
}

/**
 * Whether a written answer says the same as the key: the same words or number,
 * or, when the key gives an option letter and its value ("A. 100"), the letter
 * alone ("A") or the value alone ("100"). A different letter never matches.
 */
export function sameAnswer(response: string, key: string) {
  const r = splitLabel(response);
  const k = splitLabel(key);
  if (!r.whole || !k.whole) return false;
  if (r.whole === k.whole) return true;
  if (r.label && k.label) return r.label === k.label && (r.value === k.value || !r.value);
  if (k.label) return r.whole === k.label || (!!k.value && r.whole === k.value);
  if (r.label) return !!r.value && r.value === k.whole;
  return false;
}

/** Which option an MCQ answer key points at: the option's text, or a letter or number like "C" or "(3)". */
export function mcqAnswerIndex(q: Pick<BankQuestion, "options" | "answer">): number | null {
  const options = q.options ?? [];
  const answer = norm(q.answer);
  if (!answer) return null;
  // The whole answer first, then the longest option it starts with: "1 1/2 because…" is "1 1/2", not "1".
  const texts = options.map(norm);
  const start = texts.filter((t) => t === answer || answer.startsWith(`${t} `)).sort((a, b) => b.length - a.length)[0];
  if (start) return texts.indexOf(start);
  const letter = /^(?:option\s*)?\(?([a-f])\)?(?:$|[\s.):,-])/i.exec(q.answer.trim());
  if (letter) {
    const i = letter[1].toLowerCase().charCodeAt(0) - 97;
    if (i < options.length) return i;
  }
  const digit = /^(?:option\s*)?\(?([1-6])\)?(?:$|[\s.):,-])/.exec(q.answer.trim());
  if (digit) {
    const i = Number(digit[1]) - 1;
    if (i < options.length) return i;
  }
  return null;
}

/** Marks an answer without the AI where it's certain: MCQ, blanks and exact short answers. Null means the AI should mark it. */
export function markInCode(q: BankQuestion, response: string): { marksGot: number; feedback: string } | null {
  if (!response.trim()) return { marksGot: 0, feedback: "No answer given." };
  if (q.type === "mcq") {
    const correct = mcqAnswerIndex(q);
    if (correct === null) return null;
    // The app sends the picked option's number; a typed answer ("B", "B. 3/4" or "3/4") is read like an answer key.
    const picked = /^\d+$/.test(response.trim()) && Number(response) < (q.options?.length ?? 0) ? Number(response) : mcqAnswerIndex({ options: q.options, answer: response });
    return picked === correct
      ? { marksGot: q.marks, feedback: "Correct." }
      : { marksGot: 0, feedback: `Not quite: the answer is ${String.fromCharCode(65 + correct)}.` };
  }
  // A word problem answered with just its final value (as the key gives it) is right; working is marked by the AI.
  if (q.type === "word" && q.answer && sameAnswer(response, q.answer.split(/\n|;/)[0])) return { marksGot: q.marks, feedback: "Correct." };
  if (q.type === "short" && q.answer) {
    // The whole key, or its first part before a note ("3.5 (to 1 d.p.)", "Paris; the capital").
    const firstPart = q.answer.split(/;|(?<=.)\(|\s[-–]\s|\bbecause\b/i)[0];
    if (sameAnswer(response, q.answer) || (firstPart.trim() && sameAnswer(response, firstPart))) return { marksGot: q.marks, feedback: "Correct." };
  }
  return null;
}

/** Splits a list into runs whose texts fit in one AI request; a longer message would lose its start. */
function batchesThatFit(texts: string[]) {
  const batches: string[][] = [];
  let room = 0;
  for (const text of texts) {
    if (batches.length === 0 || text.length > room) {
      batches.push([]);
      room = MAX_INPUT_CHARS - 2;
    }
    batches[batches.length - 1].push(text);
    room -= text.length + 1;
  }
  return batches;
}

/** Asks the AI to mark answers against their questions and model answers, in as few requests as they fit in. */
async function markWithAI(user: UserRow, subject: string, level: string, items: Array<{ q: BankQuestion; response: string }>) {
  const texts = items.map(({ q, response }, i) =>
    JSON.stringify({
      item: i + 1,
      question: q.text,
      ...(q.options ? { options: q.options, studentPicked: q.options[Number(response)] ?? response } : {}),
      ...(q.parts ? { parts: q.parts } : {}),
      maxMarks: q.marks,
      modelAnswer: q.answer || "(none: use your own judgement)",
      ...(q.options ? {} : { studentAnswer: response.slice(0, 4000) }),
    })
  );
  const results: Array<{ marks?: unknown; feedback?: unknown }> = [];
  for (const batch of batchesThatFit(texts)) results.push(...(await markBatch(user, subject, level, batch, results.length + 1)));
  return items.map((item, i) => ({
    marksGot: Math.max(0, Math.min(item.q.marks, Math.round(Number(results[i].marks) || 0))),
    feedback: typeof results[i].feedback === "string" ? results[i].feedback.slice(0, 1000) : "",
  }));
}

/** One marking request: a result for each item, numbered from `first`. */
async function markBatch(user: UserRow, subject: string, level: string, batch: string[], first: number) {
  // Marking runs on the Standard tier and counts on the weekly limit only (see GenerateInput.marking).
  const reply = await generate(user, {
    mode: "worksheets",
    marking: true,
    subject,
    level,
    maxReplyTokens: 4000,
    instructions:
      "OUTPUT FORMAT\nYou are marking a student's answers. For each item, give whole marks from 0 to maxMarks, comparing with modelAnswer where there is one " +
      "(accept equivalent answers, forms and wording; give part marks for correct working or partly correct answers), and one or two short sentences of feedback " +
      "to the student on what was right and what was missing. An answer that means the same as the model answer gets full marks even if it's written differently: " +
      "when the model answer is an option letter with its value, like \"A. 100\", the letter alone (\"A\") or the value alone (\"100\") is correct; so is the same number " +
      "written another way (1,000 and 1000; 0.5 and 1/2), or a difference only in capitals, spacing or punctuation. " +
      "Don't give the full model answer in the feedback.\n" +
      'Reply with only JSON, no other text: {"results": [{"item": 1, "marks": 1, "feedback": "..."}]}, one result per item, with that item\'s number.',
    messages: [{ role: "user", text: `[${batch.join(",")}]` }],
  });
  const parsed = parseJsonReply<{ results?: unknown }>(reply);
  const results = (Array.isArray(parsed.results) ? parsed.results : []) as Array<{ item?: unknown; marks?: unknown; feedback?: unknown } | null>;
  const numbered = results.some((r) => r?.item !== undefined);
  return batch.map((_, i) => {
    const result = numbered ? results.find((r) => Number(r?.item) === first + i) : results[i];
    // Better to hand in again than to be given 0 for an answer nobody marked.
    if (!result) throw new HttpError(502, "The AI didn't mark every answer. Please try again.");
    return result;
  });
}

/** Marks several answers: in code where possible, the rest by the AI in one request. */
async function markAll(user: UserRow, session: SessionRow, items: Array<{ q: BankQuestion; response: string }>): Promise<MarkedAnswer[]> {
  const results = items.map(({ q, response }) => markInCode(q, response));
  const forAI = items.map((item, i) => ({ ...item, i })).filter(({ i }) => results[i] === null);
  if (forAI.length) {
    const marked = await markWithAI(user, session.subject, session.level, forAI);
    forAI.forEach(({ i }, j) => (results[i] = marked[j]));
  }
  return items.map(({ q, response }, i) => ({
    questionId: q.id,
    response,
    marksGot: results[i]!.marksGot,
    marksMax: q.marks,
    feedback: results[i]!.feedback,
    answer: q.type === "mcq" && mcqAnswerIndex(q) !== null ? `${String.fromCharCode(65 + mcqAnswerIndex(q)!)}. ${q.options![mcqAnswerIndex(q)!]}` : q.answer,
    explanation: q.explanation,
  }));
}

/** Marks one drill answer straight away and updates the topic's mastery. */
export async function answerDrill(user: UserRow, id: string, questionId: string, response: string): Promise<MarkedAnswer> {
  const row = loadRow(user.id, id);
  if (row.kind !== "drill") throw new HttpError(400, "Papers are marked when you hand them in.");
  if (row.finished_at) throw new HttpError(400, "This drill is finished.");
  const questions = JSON.parse(row.questions) as BankQuestion[];
  const q = questions.find((x) => x.id === questionId);
  if (!q) throw new HttpError(404, "That question isn't in this drill.");
  const marked = JSON.parse(row.marked) as MarkedAnswer[];
  const already = marked.find((m) => m.questionId === questionId);
  if (already) return already;

  const [result] = await markAll(user, row, [{ q, response: response.slice(0, 4000) }]);
  // Check again after marking: the same answer may have been sent twice.
  const fresh = loadRow(user.id, id);
  const nowMarked = JSON.parse(fresh.marked) as MarkedAnswer[];
  const twice = nowMarked.find((m) => m.questionId === questionId);
  if (twice) return twice;
  const bandUps = recordAttempts(user, fresh, questions, [result]);
  result.points = payAnswers(user, fresh, [result], bandUps);
  nowMarked.push(result);
  db()
    .prepare("UPDATE practice_sessions SET marked = ?, score = score + ? WHERE id = ?")
    .run(JSON.stringify(nowMarked), result.marksGot, id);
  return result;
}

/** Saves a paper's answers so far, so a closed tab or a dropped connection loses nothing. */
export function saveResponses(user: UserRow, id: string, responses: Record<string, unknown>) {
  const row = loadRow(user.id, id);
  if (row.finished_at) throw new HttpError(400, "This paper has been handed in.");
  const ids = new Set((JSON.parse(row.questions) as BankQuestion[]).map((q) => q.id));
  const clean = Object.fromEntries(
    Object.entries(responses)
      .filter(([k, v]) => ids.has(k) && typeof v === "string")
      .map(([k, v]) => [k, (v as string).slice(0, 4000)])
  );
  db().prepare("UPDATE practice_sessions SET responses = ? WHERE id = ?").run(JSON.stringify(clean), id);
  return { saved: Object.keys(clean).length };
}

/**
 * Finishes a session. A paper is marked now, all at once; a drill's
 * answers were marked as they came, so this only closes it.
 */
export async function finishSession(user: UserRow, id: string, responses?: Record<string, unknown>) {
  let row = loadRow(user.id, id);
  if (row.finished_at) return toSession(row);
  if (row.kind === "paper") {
    if (responses) saveResponses(user, id, responses);
    row = loadRow(user.id, id);
    const questions = JSON.parse(row.questions) as BankQuestion[];
    const given = JSON.parse(row.responses) as Record<string, string>;
    const marked = await markAll(user, row, questions.map((q) => ({ q, response: given[q.id] ?? "" })));
    // Another hand-in may have finished it while the AI was marking.
    if (loadRow(user.id, id).finished_at) return getSession(user, id);
    const score = marked.reduce((n, m) => n + m.marksGot, 0);
    const done = db()
      .prepare("UPDATE practice_sessions SET marked = ?, score = ?, finished_at = ? WHERE id = ? AND finished_at IS NULL")
      .run(JSON.stringify(marked), score, Date.now(), id);
    if (done.changes === 0) return getSession(user, id);
    const bandUps = recordAttempts(user, row, questions, marked);
    payAnswers(user, row, marked, bandUps);
    // A paper handed in blank earns nothing for finishing.
    if (Object.values(given).some((v) => String(v).trim())) {
      const percent = row.max_score > 0 ? (100 * score) / row.max_score : 0;
      award(user.id, "paper", id, EARN.finishPaper + Math.round(percent / EARN.paperPercentPer), `Finished ${row.title}`, id);
    }
  } else {
    const done = db().prepare("UPDATE practice_sessions SET finished_at = ? WHERE id = ? AND finished_at IS NULL").run(Date.now(), id);
    if (done.changes === 0) return getSession(user, id);
    if ((JSON.parse(row.marked) as MarkedAnswer[]).length > 0) award(user.id, "drill", id, EARN.finishDrill, `Finished ${row.title}`, id);
  }
  awardStreak(user.id, id);
  return getSession(user, id);
}

/* ---------- test papers, for students ---------- */

/** Whether the student's plan covers this paper: plans without all papers get L1 (the easiest) only. */
export function paperInPlan(user: UserRow, paper: { difficulty: number }) {
  return user.role === "admin" || planOf(user).allPapers !== false || paper.difficulty === 1;
}

/** The friendly refusal for a paper the plan doesn't cover. */
export function paperNotInPlan() {
  return new HttpError(403, "Your plan includes the L1 papers only. A parent can upgrade it on their Family page for every paper.", "no-paper");
}

/** Published papers for the student's level, with their best score and any paper left unfinished. */
export function papersFor(user: UserRow, subject?: string): StudentPaper[] {
  const rows = db()
    .prepare(`SELECT id FROM papers WHERE status = 'published' AND level = ? ${subject ? "AND subject = ?" : ""} ORDER BY updated_at DESC`)
    .all(...(subject ? [user.level, subject] : [user.level])) as Array<{ id: string }>;
  const sessions = db().prepare("SELECT id, finished_at, score FROM practice_sessions WHERE user_id = ? AND paper_id = ?");
  return rows.flatMap(({ id }) => {
    const paper = getPublishedPaper(id)!;
    if (!paperInPlan(user, paper)) return [];
    const mine = sessions.all(user.id, id) as Array<{ id: string; finished_at: number | null; score: number }>;
    const finished = mine.filter((s) => s.finished_at);
    return {
      id,
      title: paper.title,
      subject: paper.subject,
      level: paper.level,
      difficulty: paper.difficulty,
      durationMin: paper.durationMin,
      totalMarks: paper.totalMarks,
      questionCount: paper.questionCount,
      best: finished.length ? Math.max(...finished.map((s) => s.score)) : null,
      openSessionId: mine.find((s) => !s.finished_at)?.id ?? null,
      unlockCost: paper.unlockCost,
      locked: isLocked(user, paper),
    };
  });
}

/** A paper that costs points stays locked until the student unlocks it. */
export function isLocked(user: UserRow, paper: { id: string; unlockCost: number }) {
  return paper.unlockCost > 0 && !owns(user.id, `paper:${paper.id}`);
}

/** Spends points to unlock a paper at the student's level. */
export function unlockStudentPaper(user: UserRow, paperId: string) {
  const paper = getPublishedPaper(paperId);
  if (!paper || paper.level !== user.level) throw new HttpError(404, "Paper not found.");
  if (!paperInPlan(user, paper)) throw paperNotInPlan();
  if (isLocked(user, paper)) unlockPaper(user.id, paper.id, paper.unlockCost, paper.title);
  return papersFor(user, paper.subject).find((p) => p.id === paperId)!;
}

/** Whether a student has handed in this paper, which lets them download its answers. */
export function hasFinishedPaper(user: UserRow, paperId: string) {
  return Boolean(db().prepare("SELECT 1 FROM practice_sessions WHERE user_id = ? AND paper_id = ? AND finished_at IS NOT NULL").get(user.id, paperId));
}

/** Starts sitting a paper, or carries on with one already started. */
export function startPaper(user: UserRow, paperId: string) {
  const paper = getPublishedPaper(paperId);
  if (!paper || paper.level !== user.level) throw new HttpError(404, "Paper not found.");
  if (!paperInPlan(user, paper)) throw paperNotInPlan();
  if (isLocked(user, paper)) throw new HttpError(403, "Unlock this paper with points first.");
  const open = db().prepare("SELECT id FROM practice_sessions WHERE user_id = ? AND paper_id = ? AND finished_at IS NULL").get(user.id, paperId) as
    | { id: string }
    | undefined;
  if (open) return getSession(user, open.id);
  return startSession(user, {
    kind: "paper",
    title: paper.title,
    subject: paper.subject,
    level: paper.level,
    paperId,
    questions: paperQuestions(paper),
    durationMin: paper.durationMin,
  });
}
