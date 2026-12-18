/**
 * Question templates: patterns whose numbers change each time, with the
 * answer worked out in code, so a template's answer key is always right.
 *
 * A strong (frontier) model writes templates, given only the subject, level
 * and topic unless the admin chooses to show it some bank questions. The
 * admin checks each template against sample questions and approves it. After
 * that the app makes as many questions from it as drills need, for free.
 * The admin's private question writer can reword them for variety; a
 * rewording that changes any number is thrown away.
 */
import { FUNCTION_NAMES, evaluate, fillText, type Value } from "@/lib/template-math";
import type { BankQuestion, Difficulty, QuestionTemplate, TemplateSpec, TemplateStatus, TemplateVar } from "@/lib/types";
import { generate, generatePrivately, parseJsonReply, privateWriter } from "./ai";
import { HttpError, type UserRow } from "./auth";
import { newId } from "./crypto";
import { db } from "./db";
import { bankExamples, difficultyOf, getQuestion, insertQuestions, type QuestionDraft } from "./question-bank";
import { startersFor } from "./starter-templates";

/** Tries at finding numbers that keep every rule, before a template is judged unusable. */
const TRIES = 400;
const MAX_VARS = 12;
const SAMPLES = 3;
/** Rewording requests sent to the private writer at once. */
const REWORD_AT_ONCE = 4;

interface TemplateRow {
  id: string;
  subject: string;
  level: string;
  topic: string;
  difficulty: number;
  spec: string;
  status: string;
  created_at: number;
  made: number;
}

/** One question made from a template. */
export interface Made {
  text: string;
  options?: string[];
  answer: string;
  explanation: string;
}

/* ---------- reading and checking a template ---------- */

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : typeof v === "number" ? String(v) : "");

function cleanVar(raw: unknown): TemplateVar | string {
  if (!raw || typeof raw !== "object") return "isn't described";
  const r = raw as Record<string, unknown>;
  if (Array.isArray(r.pick)) {
    const pick = r.pick
      .filter((p) => typeof p === "string" || typeof p === "number")
      .map((p) => (typeof p === "string" ? p.slice(0, 80) : p))
      .slice(0, 40);
    return pick.length ? { pick } : "has nothing to pick from";
  }
  if (typeof r.calc === "string") return r.calc.trim() ? { calc: r.calc.trim().slice(0, 400) } : "has an empty calc";
  const min = Number(r.min);
  const max = Number(r.max);
  const step = r.step === undefined ? 1 : Number(r.step);
  if (!Number.isFinite(min) || !Number.isFinite(max) || min > max) return "needs a min and max, with min no more than max";
  if (!(step > 0) || (max - min) / step > 1_000_000) return "needs a step above 0";
  return { min, max, ...(step !== 1 ? { step } : {}) };
}

/** A template from the AI or the admin's editor, cleaned; or the reason it can't be used. */
export function cleanSpec(raw: unknown, fallbackTopic = ""): TemplateSpec | string {
  if (!raw || typeof raw !== "object") return "isn't a template";
  const r = raw as Record<string, unknown>;
  const text = str(r.text, 2000);
  if (!text) return "has no question text";
  const topic = str(r.topic, 100) || fallbackTopic;
  if (!topic) return "needs a topic";
  const answer = str(r.answer, 400);
  if (!answer) return "has no answer formula";
  const vars: Record<string, TemplateVar> = {};
  const rawVars = r.vars && typeof r.vars === "object" ? Object.entries(r.vars as Record<string, unknown>) : [];
  if (rawVars.length > MAX_VARS) return `has more than ${MAX_VARS} blanks`;
  for (const [name, v] of rawVars) {
    if (!/^[A-Za-z_][A-Za-z0-9_]{0,19}$/.test(name) || FUNCTION_NAMES.includes(name) || name === "answer") return `can't use "${name}" as a blank's name`;
    const clean = cleanVar(v);
    if (typeof clean === "string") return `blank "${name}" ${clean}`;
    vars[name] = clean;
  }
  const type = r.type === "mcq" ? "mcq" : "short";
  const distractors = (Array.isArray(r.distractors) ? r.distractors : []).map((d) => str(d, 400)).filter(Boolean).slice(0, 6);
  if (type === "mcq" && distractors.length < 3) return "is multiple choice but has fewer than 3 wrong options";
  return {
    topic,
    difficulty: difficultyOf(r.difficulty),
    type,
    text,
    vars,
    rules: (Array.isArray(r.rules) ? r.rules : []).map((x) => str(x, 400)).filter(Boolean).slice(0, 12),
    answer,
    answerText: str(r.answerText, 400) || "{answer}",
    ...(type === "mcq" ? { distractors } : {}),
    ...(str(r.explanation, 2000) ? { explanation: str(r.explanation, 2000) } : {}),
    marks: Math.max(1, Math.min(10, Math.round(Number(r.marks) || 1))),
  };
}

function pickValue(v: TemplateVar, scope: Record<string, Value>, random: () => number): Value {
  if ("pick" in v) return v.pick[Math.floor(random() * v.pick.length)];
  if ("calc" in v) return evaluate(v.calc, scope);
  const step = v.step ?? 1;
  const n = Math.floor((v.max - v.min) / step + 1e-9);
  // Rounded to the step's decimal places, so 0.1 steps don't give 0.30000000000000004.
  const places = (String(step).split(".")[1] ?? "").length;
  return Number((v.min + step * Math.floor(random() * (n + 1))).toFixed(places));
}

function shuffle<T>(list: T[], random: () => number) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Makes one question from a template: picks values until every rule holds,
 * then fills in the question, the answer and the explanation. Throws with
 * the reason if no values work.
 */
export function makeQuestion(spec: TemplateSpec, random: () => number = Math.random): Made {
  let reason = "its rules were never all true";
  for (let attempt = 0; attempt < TRIES; attempt++) {
    try {
      const scope: Record<string, Value> = {};
      for (const [name, v] of Object.entries(spec.vars)) scope[name] = pickValue(v, scope, random);
      if (!spec.rules.every((rule) => Boolean(evaluate(rule, scope)))) continue;
      const answerValue = evaluate(spec.answer, scope);
      const withAnswer = { ...scope, answer: answerValue };
      const answer = fillText(spec.answerText, withAnswer);
      const text = fillText(spec.text, scope);
      const explanation = spec.explanation ? fillText(spec.explanation, withAnswer) : "";
      if (spec.type !== "mcq") return { text, answer, explanation };
      const wrong = [...new Set(spec.distractors!.map((d) => fillText(spec.answerText, { ...scope, answer: evaluate(d, scope) })))].filter((o) => o !== answer);
      if (wrong.length < 3) {
        reason = "its wrong options were too often the same as the answer or each other";
        continue;
      }
      return { text, options: shuffle([answer, ...wrong.slice(0, 3)], random), answer, explanation };
    } catch (error) {
      reason = error instanceof Error ? error.message : "a formula couldn't be worked out";
    }
  }
  throw new HttpError(400, `That template doesn't work: ${reason}.`);
}

/** Checks a template by making a few questions from it. Returns the samples, or the reason it doesn't work. */
function trySamples(spec: TemplateSpec, count = SAMPLES): Made[] | string {
  try {
    return Array.from({ length: count }, () => makeQuestion(spec));
  } catch (error) {
    return error instanceof Error ? error.message.replace(/^That template doesn't work: /, "").replace(/\.$/, "") : "it doesn't work";
  }
}

/* ---------- storing ---------- */

function toTemplate(row: TemplateRow): QuestionTemplate {
  const spec = JSON.parse(row.spec) as TemplateSpec;
  const samples = trySamples(spec);
  return {
    ...spec,
    id: row.id,
    subject: row.subject,
    level: row.level,
    status: row.status as TemplateStatus,
    createdAt: row.created_at,
    samples: typeof samples === "string" ? [] : samples.map(({ text, options, answer }) => ({ text, ...(options ? { options } : {}), answer })),
    made: row.made,
  };
}

const SELECT = "SELECT t.*, (SELECT COUNT(*) FROM questions q WHERE q.template_id = t.id) AS made FROM question_templates t";

export function listTemplates(subject: string, level: string): QuestionTemplate[] {
  const rows = db()
    .prepare(`${SELECT} WHERE t.subject = ? AND t.level = ? AND t.status != 'retired' ORDER BY t.status = 'live', t.topic, t.created_at DESC LIMIT 300`)
    .all(subject, level) as unknown as TemplateRow[];
  return rows.map(toTemplate);
}

function getTemplate(id: string) {
  const row = db().prepare(`${SELECT} WHERE t.id = ?`).get(id) as TemplateRow | undefined;
  if (!row) throw new HttpError(404, "Template not found.");
  return row;
}

function insertTemplate(spec: TemplateSpec, subject: string, level: string, status: TemplateStatus) {
  const id = newId("tp");
  const now = Date.now();
  db()
    .prepare("INSERT INTO question_templates (id, subject, level, topic, difficulty, spec, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .run(id, subject, level, spec.topic, spec.difficulty, JSON.stringify(spec), status, now, now);
  return id;
}

/** A template the admin typed or pasted in: checked, and live straight away. */
export function addTemplate(raw: unknown, subject: string, level: string) {
  if (!subject || !level) throw new HttpError(400, "Pick the subject and level first.");
  const spec = cleanSpec(raw);
  if (typeof spec === "string") throw new HttpError(400, `That template ${spec}.`);
  const samples = trySamples(spec);
  if (typeof samples === "string") throw new HttpError(400, `That template doesn't work: ${samples}.`);
  return toTemplate(getTemplate(insertTemplate(spec, subject, level, "live")));
}

/** The admin's edit to a template. It must still make questions. */
export function editTemplate(id: string, raw: unknown) {
  const row = getTemplate(id);
  const spec = cleanSpec(raw);
  if (typeof spec === "string") throw new HttpError(400, `That template ${spec}.`);
  const samples = trySamples(spec);
  if (typeof samples === "string") throw new HttpError(400, `That template doesn't work: ${samples}.`);
  db()
    .prepare("UPDATE question_templates SET topic = ?, difficulty = ?, spec = ?, updated_at = ? WHERE id = ?")
    .run(spec.topic, spec.difficulty, JSON.stringify(spec), Date.now(), row.id);
  return toTemplate(getTemplate(id));
}

/**
 * Approves, sends back to review or retires a template. A retired template
 * makes no more questions; the ones it made stay in the bank.
 */
export function setTemplateStatus(id: string, status: TemplateStatus) {
  getTemplate(id);
  db().prepare("UPDATE question_templates SET status = ?, updated_at = ? WHERE id = ?").run(status, Date.now(), id);
  return { status };
}

/** Templates still waiting for review are deleted outright. */
export function deleteTemplate(id: string) {
  const row = getTemplate(id);
  if (row.status !== "review") throw new HttpError(400, "Only templates waiting for review can be deleted. Retire an approved one instead.");
  db().prepare("DELETE FROM question_templates WHERE id = ?").run(id);
}

/**
 * Adds the built-in starter templates for a level (Primary Mathematics),
 * waiting for review. Ones already added, by their question text, are skipped.
 */
export function addStarterTemplates(subject: string, level: string) {
  const starters = startersFor(subject, level);
  if (starters.length === 0) throw new HttpError(400, `There are no starter templates for ${subject} · ${level}.`);
  const have = new Set(
    (db().prepare("SELECT spec FROM question_templates WHERE subject = ? AND level = ?").all(subject, level) as Array<{ spec: string }>).map(
      (row) => (JSON.parse(row.spec) as TemplateSpec).text
    )
  );
  let added = 0;
  for (const spec of starters) {
    if (have.has(spec.text)) continue;
    insertTemplate(spec, subject, level, "review");
    added++;
  }
  return { added, skipped: starters.length - added };
}

/* ---------- the frontier model writes templates ---------- */

const FORMAT = `OUTPUT FORMAT
You are writing question TEMPLATES for a practice app. The app picks values for the blanks, checks the rules, and works out the answer with your formula, so answers are always right. Students never see the template, only questions made from it.

Reply with only JSON, no other text: {"templates": [ ... ]}. Each template:
{
  "topic": "the topic given",
  "difficulty": 1, 2 or 3 (easy, medium, hard for this level),
  "type": "short" (a one-line answer) or "mcq" (four options),
  "text": the question, with {formulas} in braces where values go, e.g. "{name} had \${a}. She spent {b}% of it on a book. How much did she have left?",
  "vars": each blank, filled in this order:
    {"pick": ["Mei", "Ali", "Siti", "Ravi"]}  one of a list (names, objects, or numbers),
    {"min": 20, "max": 200, "step": 5}       a number in a range (step defaults to 1; use 0.1 or 0.01 for decimals),
    {"calc": "a * b / 100"}                   worked out from blanks before it,
  "rules": formulas that must all be true, so the numbers suit the level, e.g. ["a > b", "isWhole(a * b / 100)"],
  "answer": the formula for the answer, e.g. "a - a * b / 100",
  "answerText": how the answer is written, with {answer} for its value, e.g. "\${money(answer)}" or "{answer} cm²" or "{frac(answer)}",
  "distractors": mcq only: at least 3 formulas for believable wrong answers from common mistakes, e.g. ["a * b / 100", "a - b", "a + a * b / 100"],
  "explanation": a short worked solution with {formulas}, e.g. "{b}% of \${a} is \${money(a * b / 100)}, so \${a} − \${money(a * b / 100)} = \${money(answer)}.",
  "marks": 1 to 4
}
Formulas use numbers, blank names, + - * / % ^ ( ), comparisons < <= > >= == != and && ||, and these functions: round(x, places), floor, ceil, abs, sqrt, min, max, gcd, lcm, isWhole(x) (1 if a whole number), frac(x) ("3/4"), mixed(x) ("1 1/2"), money(x) ("12.50"), fixed(x, places).
Make every template work for many values, use rules to keep numbers sensible for the level (whole-number answers where the level expects them, no negative amounts, no tiny or huge numbers), and vary the situations, names and wording between templates. Only use maths and contexts from the syllabus for this level.`;

export async function writeTemplates(
  user: UserRow,
  want: { subject: string; level: string; topic: string; count: number; difficulty?: Difficulty; showExamples: boolean }
) {
  if (!want.subject || !want.level) throw new HttpError(400, "Pick the subject and level first.");
  if (!want.topic) throw new HttpError(400, "Type or pick a topic.");
  const count = Math.max(1, Math.min(5, want.count));
  const levelWord = { 1: "easy", 2: "medium", 3: "hard" } as const;
  // Bank questions are only sent to the hosted model when the admin ticks the box for this request.
  const examples = want.showExamples
    ? bankExamples({ subject: want.subject, level: want.level, topics: [want.topic], difficulty: want.difficulty }).map((q) => ({ text: q.text, answer: q.answer }))
    : [];
  const reply = await generate(user, {
    mode: "worksheets",
    tier: "pro",
    subject: want.subject,
    level: want.level,
    maxReplyTokens: 8000,
    instructions: `${FORMAT}\nWrite exactly ${count} different templates. ${want.difficulty ? `Make every one ${levelWord[want.difficulty]}.` : "Mix easy, medium and hard."}`,
    messages: [
      {
        role: "user",
        text:
          `Subject: ${want.subject}\nLevel: ${want.level}\nTopic: ${want.topic}` +
          (examples.length ? `\n\nQuestions from the school's bank, for style (write templates that test these skills; don't copy them):\n${JSON.stringify(examples)}` : ""),
      },
    ],
  });
  const parsed = parseJsonReply<{ templates?: unknown }>(reply);
  const rejected: string[] = [];
  const ids: string[] = [];
  for (const [i, raw] of (Array.isArray(parsed.templates) ? parsed.templates : []).slice(0, count).entries()) {
    const spec = cleanSpec(raw, want.topic);
    const problem = typeof spec === "string" ? spec : (() => {
      const samples = trySamples(spec);
      return typeof samples === "string" ? `doesn't work: ${samples}` : null;
    })();
    if (problem || typeof spec === "string") {
      rejected.push(`Template ${i + 1} ${problem}.`);
      continue;
    }
    ids.push(insertTemplate({ ...spec, topic: want.topic, ...(want.difficulty ? { difficulty: want.difficulty } : {}) }, want.subject, want.level, "review"));
  }
  if (ids.length === 0 && rejected.length === 0) throw new HttpError(502, "The AI didn't return any templates. Please try again.");
  return { added: ids.length, rejected };
}

/* ---------- making questions ---------- */

function liveTemplates(subject: string, level: string, topics?: string[]) {
  const where = ["subject = ?", "level = ?", "status = 'live'"];
  const args: string[] = [subject, level];
  if (topics?.length) {
    where.push(`topic IN (${topics.map(() => "?").join(", ")})`);
    args.push(...topics);
  }
  return (db().prepare(`SELECT * FROM question_templates WHERE ${where.join(" AND ")}`).all(...args) as unknown as TemplateRow[]).map((row) => ({
    id: row.id,
    spec: JSON.parse(row.spec) as TemplateSpec,
  }));
}

function draftOf(spec: TemplateSpec, made: Made): QuestionDraft {
  return {
    type: spec.type,
    text: made.text,
    ...(made.options ? { options: made.options } : {}),
    marks: spec.marks,
    topic: spec.topic,
    difficulty: spec.difficulty,
    answer: made.answer,
    explanation: made.explanation,
  };
}

/**
 * New questions for a drill from approved templates on these topics,
 * nearest the difficulty wanted, taking turns between templates. They go
 * into the bank as live questions, so marking, mastery and reports work as
 * for any other question.
 */
export function questionsFromTemplates(want: { subject: string; level: string; topics: string[]; count: number; difficulty?: Difficulty }): BankQuestion[] {
  const templates = liveTemplates(want.subject, want.level, want.topics).sort(
    (a, b) => (want.difficulty ? Math.abs(a.spec.difficulty - want.difficulty) - Math.abs(b.spec.difficulty - want.difficulty) : 0) || Math.random() - 0.5
  );
  if (templates.length === 0 || want.count <= 0) return [];
  const ids: string[] = [];
  const seen = new Set<string>();
  for (let i = 0; ids.length < want.count && i < want.count * 3; i++) {
    const t = templates[i % templates.length];
    try {
      const made = makeQuestion(t.spec);
      if (seen.has(made.text)) continue;
      seen.add(made.text);
      ids.push(...insertQuestions([draftOf(t.spec, made)], { subject: want.subject, level: want.level, source: "template", status: "live", templateId: t.id }));
    } catch {
      // A template that stopped working (edited rules) is skipped.
    }
  }
  return ids.map((id) => getQuestion(id)!).filter(Boolean);
}

/** Every number in a text, sorted, to check a rewording changed none. */
export function numbersIn(text: string) {
  return (text.match(/\d+(?:[.,]\d+)*/g) ?? []).map((n) => n.replace(/,(?=\d{3}\b)/g, "")).sort();
}

/**
 * Asks the private question writer to reword questions for variety. A
 * rewording that adds, drops or changes any number is thrown away, and the
 * template's own wording kept, so the worked-out answer still fits.
 */
async function reword(user: UserRow, subject: string, level: string, texts: string[]) {
  const reply = await generatePrivately(user, {
    mode: "worksheets",
    subject,
    level,
    instructions:
      `OUTPUT FORMAT\nRewrite each question below in natural, varied wording for a ${level} student in Singapore, so questions made from the same pattern don't all read the same. ` +
      "Keep every number, amount, unit and name exactly as given, written as digits. Don't add, remove or change any information, and don't answer the question. " +
      'Reply with only JSON, no other text: {"questions": ["...", "..."]}, one per question, in the same order.',
    messages: [{ role: "user", text: JSON.stringify(texts) }],
  }, { parallel: true });
  const out = parseJsonReply<{ questions?: unknown }>(reply).questions;
  const list = Array.isArray(out) ? out : [];
  return texts.map((original, i) => {
    const next = typeof list[i] === "string" ? (list[i] as string).trim() : "";
    const same = JSON.stringify(numbersIn(next)) === JSON.stringify(numbersIn(original));
    return next && same && next.length <= original.length * 3 ? next : original;
  });
}

/**
 * The admin's "Make questions": a batch from each approved template (on one
 * topic, or all), reworded by the private writer if asked, added live.
 */
export async function fillFromTemplates(user: UserRow, want: { subject: string; level: string; topic?: string; perTemplate: number; reword: boolean }) {
  const templates = liveTemplates(want.subject, want.level, want.topic ? [want.topic] : undefined);
  if (templates.length === 0) throw new HttpError(400, "There are no approved templates for that yet.");
  if (want.reword && !privateWriter()) throw new HttpError(400, "Set up your private question writer to reword questions, or untick Reword.");
  const per = Math.max(1, Math.min(20, want.perTemplate));
  const batches = templates.slice(0, 50).map((t) => {
    const made: Made[] = [];
    const seen = new Set<string>();
    for (let i = 0; made.length < per && i < per * 3; i++) {
      try {
        const m = makeQuestion(t.spec);
        if (!seen.has(m.text)) {
          seen.add(m.text);
          made.push(m);
        }
      } catch {
        break;
      }
    }
    return { t, made };
  });
  let reworded = 0;
  if (want.reword) {
    // A few templates' questions at a time: a GPU server answers several requests together, so this is faster per hour rented.
    const queue = batches.filter((b) => b.made.length);
    const worker = async () => {
      for (let b = queue.shift(); b; b = queue.shift()) {
        const batch = b;
        const texts = await reword(user, want.subject, want.level, batch.made.map((m) => m.text)).catch(() => batch.made.map((m) => m.text));
        texts.forEach((text, i) => {
          if (text !== batch.made[i].text) reworded++;
          batch.made[i] = { ...batch.made[i], text };
        });
      }
    };
    await Promise.all(Array.from({ length: REWORD_AT_ONCE }, worker));
  }
  let added = 0;
  for (const { t, made } of batches) {
    added += insertQuestions(made.map((m) => draftOf(t.spec, m)), { subject: want.subject, level: want.level, source: "template", status: "live", templateId: t.id }).length;
  }
  return { added, reworded };
}
