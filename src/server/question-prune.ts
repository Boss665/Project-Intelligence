/**
 * Pruning the question bank: finds questions added more than once (the
 * same paper uploaded twice, a question typed in that was already there,
 * the AI writing one the bank had) and removes the extra copies.
 *
 * Code finds copies on its own: the same words, or nearly the same words
 * with exactly the same numbers. Questions that test the same skill with
 * different numbers are never matched, since those are the practice the
 * bank is for. If the admin asks, their private question writer also reads
 * each topic's questions and points out ones that ask the same thing in
 * other words. The bank's questions only ever go to that private writer.
 *
 * Finding changes nothing: the admin sees each group with the copy to keep
 * picked, and removes the extras in one go or group by group.
 */
import type { BankQuestion, DuplicateGroup, DuplicateScan } from "@/lib/types";
import { generatePrivately, parseJsonReply, privateWriter } from "./ai";
import { HttpError, type UserRow } from "./auth";
import { db } from "./db";
import { deleteQuestions, getQuestion, listQuestions } from "./question-bank";
import { closeReportsFor } from "./question-reports";

/** Share of words two questions with the same numbers must have in common to count as one question. */
const CLOSE_WORDS = 0.8;
/** Questions the private writer reads at a time. */
const AI_BATCH = 40;
/** The most batches one AI check sends, so a big bank can't tie up the writer for hours. */
const AI_MAX_BATCHES = 12;
/** The most questions one scan looks at. */
const MAX_SCAN = 5000;

/** Everything a student reads in a question: its text, options and parts. */
function wording(q: BankQuestion) {
  return [q.text, ...(q.options ?? []), ...(q.parts ?? [])].join(" ").replace(/\*\*/g, "").toLowerCase();
}

/** What a question's copy has in common with it: its letters and digits, and its numbers in order. */
function fingerprint(q: BankQuestion) {
  const text = wording(q);
  const numbers = text.match(/\d+(?:\.\d+)?/g) ?? [];
  const words = new Set(text.replace(/\d+(?:\.\d+)?/g, " ").split(/[^a-z]+/).filter((w) => w.length > 1));
  return { exact: text.replace(/[^a-z0-9]+/g, ""), numbers: numbers.join(","), words };
}

function overlap(a: Set<string>, b: Set<string>) {
  if (a.size === 0 && b.size === 0) return 1;
  let shared = 0;
  for (const w of a) if (b.has(w)) shared++;
  return shared / (a.size + b.size - shared);
}

/**
 * The copy to keep: an approved one before one in review, one someone
 * has checked before one in use but unchecked, one the school uploaded or
 * typed before one the AI wrote, and then the oldest.
 */
function keeperOrder(a: BankQuestion, b: BankQuestion) {
  return (
    Number(a.status !== "live") - Number(b.status !== "live") ||
    Number(Boolean(a.needsCheck)) - Number(Boolean(b.needsCheck)) ||
    Number(a.source === "ai") - Number(b.source === "ai") ||
    a.number - b.number
  );
}

/** Joins questions into groups as matches are found. */
class Groups {
  private parent = new Map<string, string>();
  readonly how = new Map<string, DuplicateGroup["reason"]>();
  find(id: string): string {
    const up = this.parent.get(id) ?? id;
    if (up === id) return id;
    const root = this.find(up);
    this.parent.set(id, root);
    return root;
  }
  join(a: string, b: string, reason: DuplicateGroup["reason"]) {
    const [ra, rb] = [this.find(a), this.find(b)];
    const rank = { exact: 0, close: 1, ai: 2 } as const;
    const worst = [this.how.get(ra), this.how.get(rb), reason].filter(Boolean).sort((x, y) => rank[y!] - rank[x!])[0]!;
    if (ra !== rb) this.parent.set(rb, ra);
    this.how.set(ra, worst);
  }
}

/** Longest the comparing below may hold up everyone else's requests, in ms: this is one process. */
const MAX_HOLD = 20;

/** Code's matches: the same words, or nearly the same words and exactly the same numbers. */
async function matchInCode(questions: BankQuestion[], groups: Groups) {
  const prints = questions.map((q) => ({ q, ...fingerprint(q) }));
  // Only questions with the same numbers can be copies, so only those are compared word by word.
  const byNumbers = new Map<string, typeof prints>();
  for (const p of prints) byNumbers.set(p.numbers, [...(byNumbers.get(p.numbers) ?? []), p]);
  let since = performance.now();
  for (const bucket of byNumbers.values()) {
    for (let i = 0; i < bucket.length; i++) {
      if (performance.now() - since > MAX_HOLD) {
        await new Promise((resolve) => setImmediate(resolve));
        since = performance.now();
      }
      for (let j = i + 1; j < bucket.length; j++) {
        const [a, b] = [bucket[i], bucket[j]];
        if (a.exact && a.exact === b.exact) groups.join(a.q.id, b.q.id, "exact");
        else if (overlap(a.words, b.words) >= CLOSE_WORDS) groups.join(a.q.id, b.q.id, "close");
      }
    }
  }
}

/** Splits questions into batches the writer reads, a topic at a time. */
function batchesOf(questions: BankQuestion[]) {
  const byTopic = new Map<string, BankQuestion[]>();
  for (const q of questions) {
    const key = q.topic.toLowerCase();
    byTopic.set(key, [...(byTopic.get(key) ?? []), q]);
  }
  const batches: BankQuestion[][] = [];
  for (const list of byTopic.values()) {
    if (list.length < 2) continue;
    for (let i = 0; i < list.length; i += AI_BATCH) batches.push(list.slice(i, i + AI_BATCH));
  }
  return batches;
}

/** The private writer's matches: questions in one topic that ask the same thing, however they're worded. */
async function matchWithAI(user: UserRow, subject: string, level: string, questions: BankQuestion[], groups: Groups) {
  const all = batchesOf(questions);
  const batches = all.slice(0, AI_MAX_BATCHES);
  const problems: string[] = [];
  if (all.length > batches.length) problems.push(`The AI checked the first ${batches.length} of ${all.length} groups of questions. Run it on one topic at a time to check the rest.`);
  for (const batch of batches) {
    const shown = batch.map((q, i) => ({
      n: i + 1,
      text: q.text,
      ...(q.options ? { options: q.options } : {}),
      ...(q.parts ? { parts: q.parts } : {}),
      answer: q.answer,
    }));
    try {
      const reply = await generatePrivately(user, {
        mode: "worksheets",
        subject,
        level,
        maxReplyTokens: 2000,
        instructions:
          "OUTPUT FORMAT\nThe message has numbered questions from a school's question bank, all on one topic. Some may have been added twice by mistake. " +
          "Find the questions that are the same question: they ask the same thing with the same numbers, names and situation, and have the same answer, " +
          "even if the wording, order or layout differs. Questions that test the same skill with different numbers, names or situations are NOT the same: " +
          "the bank keeps those on purpose. When unsure, leave them out.\n" +
          'Reply with only JSON, no other text: {"groups": [[1, 4], [2, 7, 9]]}: each group lists the numbers of questions that are the same question. ' +
          'Reply {"groups": []} if there are none.',
        messages: [{ role: "user", text: `Subject: ${subject}\nLevel: ${level}\nTopic: ${batch[0].topic}\n\n${JSON.stringify(shown)}` }],
      });
      const parsed = parseJsonReply<{ groups?: unknown }>(reply);
      for (const group of Array.isArray(parsed.groups) ? parsed.groups : []) {
        const ids = (Array.isArray(group) ? group : [])
          .map((n) => batch[Math.round(Number(n)) - 1]?.id)
          .filter((id): id is string => Boolean(id));
        for (const id of ids.slice(1)) groups.join(ids[0], id, "ai");
      }
    } catch (error) {
      problems.push(`${batch[0].topic}: ${error instanceof HttpError ? error.message : "the AI's answer couldn't be read."}`);
    }
  }
  return { checked: batches.length, problems };
}

/** Finds repeated questions in one subject and level (one topic if given). Removes nothing. */
export async function findDuplicates(user: UserRow, want: { subject: string; level: string; topic?: string; useAI?: boolean }): Promise<DuplicateScan> {
  if (!want.subject || !want.level) throw new HttpError(400, "Pick the subject and level first.");
  if (want.useAI && !privateWriter()) throw new HttpError(400, "Set up your private question writer first, so the bank's questions stay on your own machines.");
  // Both approved questions and ones waiting in review: a copy of an approved question shouldn't be approved again.
  const questions = listQuestions({ subject: want.subject, level: want.level, topic: want.topic || undefined }, MAX_SCAN).sort((a, b) => a.number - b.number);
  const groups = new Groups();
  await matchInCode(questions, groups);
  const ai = want.useAI ? await matchWithAI(user, want.subject, want.level, questions, groups) : { checked: 0, problems: [] };

  const members = new Map<string, BankQuestion[]>();
  for (const q of questions) {
    const root = groups.find(q.id);
    members.set(root, [...(members.get(root) ?? []), q]);
  }
  const found: DuplicateGroup[] = [];
  for (const [root, list] of members) {
    if (list.length < 2) continue;
    const sorted = [...list].sort(keeperOrder);
    found.push({ keep: sorted[0].id, reason: groups.how.get(root) ?? "exact", questions: sorted });
  }
  // Exact copies first: they're the safest to remove.
  const rank = { exact: 0, close: 1, ai: 2 } as const;
  found.sort((a, b) => rank[a.reason] - rank[b.reason] || a.questions[0].topic.localeCompare(b.questions[0].topic));
  return {
    groups: found,
    scanned: questions.length,
    extras: found.reduce((n, g) => n + g.questions.length - 1, 0),
    aiChecked: ai.checked,
    problems: ai.problems,
  };
}

/**
 * Removes the extra copies the admin confirmed. Each group names the copy
 * to keep; the others must be in the same subject and level. If an extra
 * was approved and the copy kept was still in review, the copy kept is
 * approved in its place, so the bank doesn't lose a live question.
 */
export function pruneDuplicates(groups: Array<{ keep: string; remove: string[] }>) {
  let removed = 0;
  let approved = 0;
  const approve = db().prepare("UPDATE questions SET status = 'live', needs_check = 0, updated_at = ? WHERE id = ?");
  for (const group of groups.slice(0, 500)) {
    const keep = getQuestion(group.keep);
    if (!keep) throw new HttpError(404, "A question to keep isn't in the bank any more. Find duplicates again.");
    const extras = [...new Set(group.remove)]
      .filter((id) => id !== keep.id)
      .map((id) => getQuestion(id))
      .filter((q): q is BankQuestion => q !== null);
    if (extras.some((q) => q.subject !== keep.subject || q.level !== keep.level)) throw new HttpError(400, "Copies must be in the same subject and level as the question kept.");
    if (keep.status !== "live" && extras.some((q) => q.status === "live")) {
      approve.run(Date.now(), keep.id);
      approved++;
    }
    const ids = extras.map((q) => q.id);
    removed += deleteQuestions(ids).removed;
    closeReportsFor(ids);
  }
  return { removed, approved };
}
