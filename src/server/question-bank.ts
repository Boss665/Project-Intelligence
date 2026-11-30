/**
 * The question bank: questions the admin uploads, types in or approves,
 * which Practice drills and test papers are built from.
 *
 * An uploaded paper (PDF, Word or text) is read by the AI and split into
 * questions; a CSV or JSON file is read as it is. Either way the questions
 * wait in review until the admin approves them, so students never see a
 * question nobody has checked.
 */
import { MAX_QUESTIONS_PER_UPLOAD, QUESTION_FILE_TYPES } from "@/lib/config";
import { primaryTopics } from "@/lib/syllabus-primary";
import type { BankCoverage, BankQuestion, BankSource, BankStatus, Difficulty, QuestionType, QuestionUpload } from "@/lib/types";
import { cleanQuestion } from "@/lib/worksheet";
import { generate, parseJsonReply } from "./ai";
import { HttpError, type UserRow } from "./auth";
import { newId } from "./crypto";
import { db } from "./db";
import { extractText } from "./extract";

/** How much of an uploaded paper's text the AI reads, in characters. */
const MAX_PAPER_CHARS = 30_000;

interface QuestionRow {
  id: string;
  subject: string;
  level: string;
  topic: string;
  difficulty: number;
  type: string;
  data: string;
  source: string;
  upload_id: string;
  status: string;
  created_at: number;
  updated_at: number;
}

interface UploadRow {
  id: string;
  file_name: string;
  subject: string;
  level: string;
  status: string;
  found: number;
  problems: string;
  created_at: number;
  pending: number;
}

/** What a question needs before it goes in the bank: a cleaned question plus its topic, difficulty and answer. */
export type QuestionDraft = Pick<BankQuestion, "type" | "text" | "options" | "parts" | "marks" | "topic" | "difficulty" | "answer" | "explanation">;

function str(value: unknown, max: number) {
  return typeof value === "string" ? value.trim().slice(0, max) : typeof value === "number" ? String(value) : "";
}

/** 1, 2 or 3; also reads "easy", "medium" and "hard". Anything else is medium. */
export function difficultyOf(value: unknown): Difficulty {
  const words: Record<string, Difficulty> = { easy: 1, medium: 2, hard: 3 };
  const word = words[str(value, 10).toLowerCase()];
  if (word) return word;
  const n = Math.round(Number(value));
  return n === 1 || n === 2 || n === 3 ? n : 2;
}

/** Splits "a | b | c" (as CSV cells hold options) into a list; lists pass through. */
function list(value: unknown) {
  if (Array.isArray(value)) return value;
  const text = str(value, 6000);
  return text ? text.split("|").map((s) => s.trim()).filter(Boolean) : [];
}

/** One question from a file, the AI or the admin's form, cleaned; or the reason it can't be used. */
export function cleanDraft(raw: unknown, fallbackTopic = ""): QuestionDraft | string {
  if (!raw || typeof raw !== "object") return "isn't a question";
  const r = raw as Record<string, unknown>;
  const q = cleanQuestion({ ...r, options: list(r.options), parts: list(r.parts) });
  if (!q) return "has no question text";
  const topic = str(r.topic, 100) || fallbackTopic;
  if (!topic) return "needs a topic";
  return {
    ...q,
    marks: q.marks || 1,
    topic,
    difficulty: difficultyOf(r.difficulty),
    answer: str(r.answer, 4000),
    explanation: str(r.explanation, 4000),
  };
}

function toQuestion(row: QuestionRow): BankQuestion {
  const data = JSON.parse(row.data) as Omit<QuestionDraft, "topic" | "difficulty" | "type">;
  return {
    id: row.id,
    subject: row.subject,
    level: row.level,
    topic: row.topic,
    difficulty: difficultyOf(row.difficulty),
    type: row.type as QuestionType,
    text: data.text,
    ...(data.options ? { options: data.options } : {}),
    ...(data.parts ? { parts: data.parts } : {}),
    marks: data.marks,
    answer: data.answer ?? "",
    explanation: data.explanation ?? "",
    source: row.source as BankSource,
    uploadId: row.upload_id,
    status: row.status as BankStatus,
    createdAt: row.created_at,
  };
}

function dataOf(draft: QuestionDraft) {
  const { text, options, parts, marks, answer, explanation } = draft;
  return JSON.stringify({ text, ...(options ? { options } : {}), ...(parts ? { parts } : {}), marks, answer, explanation });
}

/** Adds questions to the bank in one go. */
function insertQuestions(drafts: QuestionDraft[], meta: { subject: string; level: string; source: BankSource; status: BankStatus; uploadId?: string }) {
  const conn = db();
  const insert = conn.prepare(
    "INSERT INTO questions (id, subject, level, topic, difficulty, type, data, source, upload_id, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
  );
  const now = Date.now();
  const ids: string[] = [];
  conn.exec("BEGIN");
  try {
    for (const draft of drafts) {
      const id = newId("q");
      insert.run(id, meta.subject, meta.level, draft.topic, draft.difficulty, draft.type, dataOf(draft), meta.source, meta.uploadId ?? "", meta.status, now, now);
      ids.push(id);
    }
    conn.exec("COMMIT");
  } catch (error) {
    conn.exec("ROLLBACK");
    throw error;
  }
  return ids;
}

/* ---------- reading files ---------- */

/** Reads CSV text into rows of cells. Handles quoted cells with commas, quotes and line breaks. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const input = text.replace(/^﻿/, "");
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quoted) {
      if (ch === '"' && input[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && input[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

/** The columns a question bank CSV has, in the template's order. */
export const CSV_COLUMNS = ["topic", "difficulty", "type", "text", "options", "parts", "marks", "answer", "explanation"] as const;

/** A starter CSV for the admin to fill in. */
export const CSV_TEMPLATE =
  CSV_COLUMNS.join(",") +
  "\n" +
  'Fractions,easy,mcq,What is 1/2 + 1/4?,1/4 | 2/4 | 3/4 | 1,1,,1,"3/4","Change 1/2 to 2/4, then add."\n' +
  'Area and perimeter,medium,structured,A rectangle is 8 cm long and 5 cm wide.,Find its area. | Find its perimeter.,,4,"(a) 40 cm² (b) 26 cm",Area = length × width; perimeter = 2 × (length + width).\n';

/** Rows of a CSV file as raw questions, plus a note for each row that can't be read. */
export function csvQuestions(text: string) {
  const rows = parseCsv(text);
  const header = (rows.shift() ?? []).map((h) => h.trim().toLowerCase());
  if (!header.includes("text")) throw new HttpError(400, "The CSV needs a header row with at least a \"text\" column. Download the template to see the columns.");
  return rows.map((cells) => Object.fromEntries(header.map((h, i) => [h, cells[i] ?? ""])));
}

/** A JSON file: a list of questions, or {"questions": [...]}. */
export function jsonQuestions(text: string): unknown[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.replace(/^﻿/, ""));
  } catch {
    throw new HttpError(400, "That JSON file couldn't be read. Check it's valid JSON.");
  }
  const items = Array.isArray(parsed) ? parsed : (parsed as { questions?: unknown })?.questions;
  if (!Array.isArray(items)) throw new HttpError(400, 'The JSON file should be a list of questions, or {"questions": [...]}.');
  return items;
}

/** Asks the AI to split a paper's text into separate, tagged questions. */
async function readPaperWithAI(user: UserRow, paper: string, subject: string, level: string) {
  const topics = primaryTopics(level, subject);
  const reply = await generate(user, {
    mode: "worksheets",
    subject,
    level,
    instructions:
      "OUTPUT FORMAT\nThe text below is a school paper or question list. Copy out every question in it, as written; don't invent new ones. " +
      "Keep a question with its parts together. Describe any diagram, table or picture in words inside the question.\n" +
      "For each question give: topic (a short syllabus topic name" +
      (topics ? `, using these topics where one fits: ${topics}` : "") +
      "), difficulty (1 easy, 2 medium, 3 hard for this level), type (mcq = options to pick from; short = a one-line answer; " +
      "structured = working or several parts; open = answered in sentences), marks (as printed, or your best estimate), " +
      "answer (only if the text gives the answer or mark scheme, otherwise \"\") and explanation (\"\" unless the text has one).\n" +
      'Reply with only JSON, no other text: {"questions": [{"topic": "...", "difficulty": 2, "type": "mcq", "text": "...", ' +
      '"options": ["mcq only"], "parts": ["structured only"], "marks": 2, "answer": "", "explanation": ""}]}. ' +
      "Don't number the questions, options or parts.",
    messages: [{ role: "user", text: paper.slice(0, MAX_PAPER_CHARS) }],
  });
  const parsed = parseJsonReply<{ questions?: unknown }>(reply);
  return Array.isArray(parsed.questions) ? parsed.questions : [];
}

/**
 * Adds an uploaded file's questions to the bank, all waiting for review.
 * A file the AI can't read is still listed, as failed, so the admin can see what happened.
 */
export async function importUpload(user: UserRow, file: { name: string; bytes: Uint8Array }, subject: string, level: string): Promise<QuestionUpload> {
  const ext = file.name.toLowerCase().split(".").pop() ?? "";
  if (!QUESTION_FILE_TYPES.split(",").includes(`.${ext}`)) throw new HttpError(400, "Use a PDF, Word (.docx), text, CSV or JSON file.");
  if (!subject || !level) throw new HttpError(400, "Pick the subject and level first.");

  const problems: string[] = [];
  let raws: unknown[];
  let failed = "";
  if (ext === "csv" || ext === "json") {
    const content = new TextDecoder().decode(file.bytes);
    raws = ext === "csv" ? csvQuestions(content) : jsonQuestions(content);
  } else {
    const paper = await extractText(file.name, file.bytes);
    if (!paper) throw new HttpError(400, "That file's text couldn't be read. If it's a scanned paper, try a typed copy.");
    if (paper.length > MAX_PAPER_CHARS) problems.push(`Only the first ${MAX_PAPER_CHARS.toLocaleString()} characters were read. Split long papers into parts.`);
    try {
      raws = await readPaperWithAI(user, paper, subject, level);
    } catch (error) {
      raws = [];
      failed = error instanceof HttpError ? error.message : "The AI couldn't read that file.";
    }
  }

  const drafts: QuestionDraft[] = [];
  raws.forEach((raw, i) => {
    const draft = cleanDraft(raw);
    // CSV rows are numbered as in a spreadsheet, after the header row.
    const where = ext === "csv" ? `Row ${i + 2}` : `Question ${i + 1}`;
    if (typeof draft === "string") problems.push(`${where} ${draft}.`);
    else drafts.push(draft);
  });
  if (drafts.length > MAX_QUESTIONS_PER_UPLOAD) {
    problems.push(`Only the first ${MAX_QUESTIONS_PER_UPLOAD} questions were added.`);
    drafts.length = MAX_QUESTIONS_PER_UPLOAD;
  }
  if (failed) problems.unshift(failed);
  else if (drafts.length === 0 && problems.length === 0) problems.push("No questions were found in that file.");

  const id = newId("qu");
  const status = drafts.length ? "ready" : "failed";
  db()
    .prepare("INSERT INTO question_uploads (id, admin_id, file_name, subject, level, status, found, problems, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .run(id, user.id, file.name.slice(0, 200), subject, level, status, drafts.length, JSON.stringify(problems.slice(0, 50)), Date.now());
  insertQuestions(drafts, { subject, level, source: "upload", status: "review", uploadId: id });
  return listUploads().find((u) => u.id === id)!;
}

/* ---------- the admin's bank screens ---------- */

export interface QuestionFilter {
  subject?: string;
  level?: string;
  topic?: string;
  difficulty?: Difficulty;
  status?: BankStatus;
  uploadId?: string;
}

/** Bank questions matching every filter given, newest first. */
export function listQuestions(filter: QuestionFilter = {}, limit = 500): BankQuestion[] {
  const where: string[] = [];
  const args: Array<string | number> = [];
  const add = (column: string, value: string | number | undefined) => {
    if (value === undefined || value === "") return;
    where.push(`${column} = ?`);
    args.push(value);
  };
  add("subject", filter.subject);
  add("level", filter.level);
  add("topic", filter.topic);
  add("difficulty", filter.difficulty);
  add("status", filter.status);
  add("upload_id", filter.uploadId);
  const sql = `SELECT * FROM questions ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY created_at DESC, id LIMIT ?`;
  return (db().prepare(sql).all(...args, limit) as unknown as QuestionRow[]).map(toQuestion);
}

export function getQuestion(id: string) {
  const row = db().prepare("SELECT * FROM questions WHERE id = ?").get(id) as QuestionRow | undefined;
  return row ? toQuestion(row) : null;
}

/** A question the admin types in: live straight away. */
export function addQuestion(raw: unknown, subject: string, level: string) {
  if (!subject || !level) throw new HttpError(400, "Pick the subject and level first.");
  const draft = cleanDraft(raw);
  if (typeof draft === "string") throw new HttpError(400, `That question ${draft}.`);
  const [id] = insertQuestions([draft], { subject, level, source: "bank", status: "live" });
  return getQuestion(id)!;
}

/** The admin's edits to a question; fields left out keep their value. */
export function editQuestion(id: string, changes: Record<string, unknown>) {
  const current = getQuestion(id);
  if (!current) throw new HttpError(404, "Question not found.");
  const draft = cleanDraft({ ...current, ...changes });
  if (typeof draft === "string") throw new HttpError(400, `That question ${draft}.`);
  const status = changes.status === undefined ? current.status : changes.status === "live" ? "live" : "review";
  db()
    .prepare("UPDATE questions SET topic = ?, difficulty = ?, type = ?, data = ?, status = ?, updated_at = ? WHERE id = ?")
    .run(draft.topic, draft.difficulty, draft.type, dataOf(draft), status, Date.now(), id);
  return getQuestion(id)!;
}

/** Approves (or sends back to review) several questions at once. */
export function setStatus(ids: string[], status: BankStatus) {
  const update = db().prepare("UPDATE questions SET status = ?, updated_at = ? WHERE id = ?");
  const now = Date.now();
  let changed = 0;
  for (const id of ids.slice(0, 500)) changed += Number(update.run(status, now, id).changes);
  return { changed };
}

export function deleteQuestions(ids: string[]) {
  const remove = db().prepare("DELETE FROM questions WHERE id = ?");
  let removed = 0;
  for (const id of ids.slice(0, 500)) removed += Number(remove.run(id).changes);
  return { removed };
}

export function listUploads(): QuestionUpload[] {
  const rows = db()
    .prepare(
      "SELECT u.*, (SELECT COUNT(*) FROM questions q WHERE q.upload_id = u.id AND q.status = 'review') AS pending FROM question_uploads u ORDER BY u.created_at DESC LIMIT 100"
    )
    .all() as unknown as UploadRow[];
  return rows.map((r) => ({
    id: r.id,
    fileName: r.file_name,
    subject: r.subject,
    level: r.level,
    status: r.status === "ready" ? "ready" : "failed",
    found: r.found,
    problems: JSON.parse(r.problems) as string[],
    pending: r.pending,
    createdAt: r.created_at,
  }));
}

/**
 * Undoes an upload: its questions still in review are removed. Questions
 * already approved stay, since the admin has checked them. The upload is
 * taken off the list once none of its questions are left.
 */
export function undoUpload(id: string) {
  const conn = db();
  if (!conn.prepare("SELECT 1 FROM question_uploads WHERE id = ?").get(id)) throw new HttpError(404, "Upload not found.");
  const removed = Number(conn.prepare("DELETE FROM questions WHERE upload_id = ? AND status = 'review'").run(id).changes);
  const left = (conn.prepare("SELECT COUNT(*) AS n FROM questions WHERE upload_id = ?").get(id) as { n: number }).n;
  if (left === 0) conn.prepare("DELETE FROM question_uploads WHERE id = ?").run(id);
  return { removed, kept: left };
}

/** Live questions for a subject and level, counted by topic and difficulty. */
export function coverage(subject: string, level: string): BankCoverage[] {
  const rows = db()
    .prepare("SELECT topic, difficulty, COUNT(*) AS n FROM questions WHERE subject = ? AND level = ? AND status = 'live' GROUP BY topic, difficulty ORDER BY topic")
    .all(subject, level) as Array<{ topic: string; difficulty: number; n: number }>;
  const byTopic = new Map<string, BankCoverage>();
  for (const r of rows) {
    const entry = byTopic.get(r.topic) ?? { topic: r.topic, easy: 0, medium: 0, hard: 0 };
    if (r.difficulty === 1) entry.easy += r.n;
    else if (r.difficulty === 3) entry.hard += r.n;
    else entry.medium += r.n;
    byTopic.set(r.topic, entry);
  }
  return [...byTopic.values()];
}
