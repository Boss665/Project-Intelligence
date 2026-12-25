/**
 * The question bank: questions the admin uploads, types in or approves,
 * which Practice drills and test papers are built from.
 *
 * An uploaded paper (PDF, Word or text) is read by the AI and split into
 * questions; a CSV or JSON file is read as it is. Either way the questions
 * wait in review until the admin approves them, so students never see a
 * question nobody has checked.
 */
import { rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { MAX_QUESTIONS_PER_UPLOAD, MAX_SCAN_PAGES, QUESTION_FILE_TYPES, QUESTION_IMAGE_TYPES } from "@/lib/config";
import { primaryTopics } from "@/lib/syllabus-primary";
import type { BankCoverage, BankQuestion, BankSource, BankStatus, Difficulty, QuestionType, QuestionUpload } from "@/lib/types";
import { cleanQuestion } from "@/lib/worksheet";
import { generate, generatePrivately, parseJsonReply, privateWriter, usableTier } from "./ai";
import { HttpError, type UserRow } from "./auth";
import { newId } from "./crypto";
import { db, FILES_DIR } from "./db";
import { extractText, readPdf, renderPdfPages } from "./extract";
import { ANSWER_CHECK, QUESTION_TYPES_LINE, TYPE_LINE, wordProblemRules } from "./question-rules";

/** How much of an uploaded paper's text the AI reads, in characters. */
const MAX_PAPER_CHARS = 30_000;
/**
 * A PDF with less text than this per page is taken to be a scan (pictures
 * of pages), and is read from page images instead.
 */
const SCAN_TEXT_PER_PAGE = 200;
/** Page images sent to the AI at a time. Batches share one page, so a question across two pages is seen whole. */
const PAGES_PER_BATCH = 4;
/** Room for a whole paper's questions in one reply. */
const READ_REPLY_TOKENS = 8000;

const IMAGE_TYPES: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" };

type PageImage = { type: string; bytes: Uint8Array };

interface QuestionRow {
  id: string;
  number: number | null;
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
  needs_check?: number;
}

interface UploadRow {
  id: string;
  file_name: string;
  subject: string;
  level: string;
  status: string;
  found: number;
  problems: string;
  page_files: string;
  created_at: number;
  pending: number;
}

/** What a question needs before it goes in the bank: a cleaned question plus its topic, difficulty and answer. */
export type QuestionDraft = Pick<
  BankQuestion,
  "type" | "text" | "options" | "parts" | "marks" | "topic" | "difficulty" | "answer" | "explanation" | "page" | "unclear"
>;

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
    ...(Number.isInteger(r.page) && (r.page as number) > 0 ? { page: r.page as number } : {}),
    ...(r.unclear === true ? { unclear: true } : {}),
  };
}

function toQuestion(row: QuestionRow): BankQuestion {
  const data = JSON.parse(row.data) as Omit<QuestionDraft, "topic" | "difficulty" | "type">;
  return {
    id: row.id,
    number: row.number ?? 0,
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
    ...(data.page ? { page: data.page } : {}),
    ...(data.unclear ? { unclear: true } : {}),
    ...(row.needs_check ? { needsCheck: true } : {}),
  };
}

function dataOf(draft: QuestionDraft) {
  const { text, options, parts, marks, answer, explanation, page, unclear } = draft;
  return JSON.stringify({
    text,
    ...(options ? { options } : {}),
    ...(parts ? { parts } : {}),
    marks,
    answer,
    explanation,
    ...(page ? { page } : {}),
    ...(unclear ? { unclear } : {}),
  });
}

/** Adds questions to the bank in one go. */
export function insertQuestions(
  drafts: QuestionDraft[],
  meta: { subject: string; level: string; source: BankSource; status: BankStatus; uploadId?: string; templateId?: string; needsCheck?: boolean }
) {
  const conn = db();
  const insert = conn.prepare(
    "INSERT INTO questions (id, number, subject, level, topic, difficulty, type, data, source, upload_id, status, created_at, updated_at, template_id, needs_check) VALUES (?, (SELECT COALESCE(MAX(number), 0) + 1 FROM questions), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
  );
  const now = Date.now();
  const ids: string[] = [];
  conn.exec("BEGIN");
  try {
    for (const draft of drafts) {
      const id = newId("q");
      insert.run(id, meta.subject, meta.level, draft.topic, draft.difficulty, draft.type, dataOf(draft), meta.source, meta.uploadId ?? "", meta.status, now, now, meta.templateId ?? "", meta.needsCheck ? 1 : 0);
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
  'Fractions,easy,mcq,What is 1/2 + 1/4?,1/4 | 2/4 | 3/4 | 1,,1,3/4,"Change 1/2 to 2/4, then add."\n' +
  'Area and perimeter,medium,structured,A rectangle is 8 cm long and 5 cm wide.,,Find its area. | Find its perimeter.,4,"(a) 40 cm² (b) 26 cm",Area = length × width; perimeter = 2 × (length + width).\n';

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

/** What the AI is told about each question it copies out, for text and page images alike. */
function readingInstructions(subject: string, level: string, extra = "") {
  const topics = primaryTopics(level, subject);
  return (
    "OUTPUT FORMAT\nThe input is a school paper or question list. Copy out every question in it, as written; don't invent new ones. " +
    "Keep a question with its parts together. Describe any diagram, table or picture in words inside the question.\n" +
    extra +
    "For each question give: topic (a short syllabus topic name" +
    (topics ? `, using these topics where one fits: ${topics}` : "") +
    "), difficulty (1 easy, 2 medium, 3 hard for this level), type (mcq = options to pick from; short = a one-line answer; " +
    "structured = working or several parts; open = answered in sentences; word = a word problem, an everyday situation that takes two or more steps), marks (as printed, or your best estimate), " +
    'answer (only if the paper gives the answer or mark scheme, otherwise "") and explanation ("" unless the paper has one).\n' +
    'Reply with only JSON, no other text: {"questions": [{"topic": "...", "difficulty": 2, "type": "mcq", "text": "...", ' +
    '"options": ["mcq only"], "parts": ["structured or word only"], "marks": 2, "answer": "", "explanation": ""' +
    (extra ? ', "page": 1, "unclear": false' : "") +
    "}]}. Don't number the questions, options or parts."
  );
}

async function askForQuestions(user: UserRow, subject: string, level: string, instructions: string, text: string, images?: PageImage[]) {
  const reply = await generate(user, {
    mode: "worksheets",
    subject,
    level,
    instructions,
    maxReplyTokens: READ_REPLY_TOKENS,
    messages: [{ role: "user", text }],
    images,
  });
  const parsed = parseJsonReply<{ questions?: unknown }>(reply);
  return Array.isArray(parsed.questions) ? parsed.questions : [];
}

/** Asks the AI to split a paper's text into separate, tagged questions. */
function readPaperWithAI(user: UserRow, paper: string, subject: string, level: string) {
  return askForQuestions(user, subject, level, readingInstructions(subject, level), paper.slice(0, MAX_PAPER_CHARS));
}

/** First pages of each batch: 4 pages at a time, each batch starting on the last page of the one before. */
export function pageBatches(pages: number, size = PAGES_PER_BATCH) {
  const starts: number[] = [];
  for (let start = 0; start < pages; start += size - 1) {
    starts.push(start);
    if (start + size >= pages) break;
  }
  return starts;
}

/** A question's first words, to spot the same question read twice from the page two batches share. */
function sameQuestionKey(text: string) {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 80);
}

/**
 * Reads questions from page images (a scanned PDF or photos) with the
 * vision model, a few pages at a time. Returns the questions, with their
 * page numbers, and a note for each batch that failed.
 */
async function readPagesWithAI(user: UserRow, pages: PageImage[], subject: string, level: string) {
  const raws: unknown[] = [];
  const problems: string[] = [];
  const seen = new Set<string>();
  const extra =
    "The input is photos or scans of the paper's pages, in order. Read the questions from the images. " +
    "Skip a question whose start is not on these pages, and one cut off at the end of the last page: the pages before and after are read separately. " +
    "Give page: the number of the page it starts on, counting the first image as 1. " +
    "Set unclear: true if any part was hard to read (blurred, cut off, handwriting) so a person checks it.\n";
  for (const start of pageBatches(pages.length)) {
    const batch = pages.slice(start, start + PAGES_PER_BATCH);
    const label = batch.length === 1 ? `Page ${start + 1}` : `Pages ${start + 1}–${start + batch.length}`;
    try {
      const found = await askForQuestions(user, subject, level, readingInstructions(subject, level, extra), `${label} of ${pages.length}.`, batch);
      for (const raw of found) {
        const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
        const key = sameQuestionKey(str(r.text ?? r.question, 4000));
        if (key && seen.has(key)) continue;
        if (key) seen.add(key);
        const page = Math.round(Number(r.page));
        raws.push({ ...r, page: page >= 1 && page <= batch.length ? start + page : start + 1 });
      }
    } catch (error) {
      problems.push(`${label} couldn't be read: ${error instanceof HttpError ? error.message : "the AI didn't answer."}`);
    }
  }
  return { raws, problems };
}

/** Where an upload's page image is kept. */
function pagePath(file: string) {
  return path.join(FILES_DIR, path.basename(file));
}

async function removePages(files: string[]) {
  await Promise.all(files.map((f) => rm(pagePath(f), { force: true })));
}

/** One uploaded page image, for checking a question against what was on the paper. */
export function pageImage(uploadId: string, page: number) {
  const row = db().prepare("SELECT page_files FROM question_uploads WHERE id = ?").get(uploadId) as { page_files: string } | undefined;
  const file = row ? (JSON.parse(row.page_files) as string[])[page - 1] : undefined;
  if (!file) throw new HttpError(404, "Page not found.");
  const ext = file.split(".").pop() ?? "";
  return { path: pagePath(file), type: IMAGE_TYPES[ext] ?? "application/octet-stream" };
}

const extOf = (name: string) => name.toLowerCase().split(".").pop() ?? "";

/**
 * Adds an uploaded file's questions to the bank, all waiting for review.
 *
 * - CSV or JSON: read as it is.
 * - Typed PDF, Word or text: the text is read by the AI.
 * - Scanned PDF, or photos (several photos are the pages of one paper):
 *   the page images are read by the vision model, and kept so the admin
 *   can check each question against its page.
 *
 * A file the AI can't read is still listed, as failed, so the admin can see what happened.
 */
export async function importUpload(
  user: UserRow,
  files: Array<{ name: string; bytes: Uint8Array }>,
  subject: string,
  level: string
): Promise<QuestionUpload> {
  if (files.length === 0) throw new HttpError(400, "Choose a file first.");
  for (const f of files) {
    if (!QUESTION_FILE_TYPES.split(",").includes(`.${extOf(f.name)}`)) {
      throw new HttpError(400, "Use a PDF, Word (.docx), text, CSV, JSON or photo (PNG, JPG, WebP) file.");
    }
  }
  const photos = files.every((f) => QUESTION_IMAGE_TYPES.split(",").includes(`.${extOf(f.name)}`));
  if (files.length > 1 && !photos) throw new HttpError(400, "Upload one file at a time, or several photos of one paper's pages.");
  if (files.length > MAX_SCAN_PAGES) throw new HttpError(400, `Upload up to ${MAX_SCAN_PAGES} photos at a time.`);
  if (!subject || !level) throw new HttpError(400, "Pick the subject and level first.");

  const first = files[0];
  const ext = extOf(first.name);
  const id = newId("qu");
  const problems: string[] = [];
  let raws: unknown[] = [];
  let failed = "";
  let pages: PageImage[] = [];

  if (ext === "csv" || ext === "json") {
    const content = new TextDecoder().decode(first.bytes);
    raws = ext === "csv" ? csvQuestions(content) : jsonQuestions(content);
  } else {
    let paper = "";
    if (photos) {
      pages = files.map((f) => ({ type: IMAGE_TYPES[extOf(f.name)], bytes: f.bytes }));
    } else if (ext === "pdf") {
      const pdf = await readPdf(first.bytes);
      if (pdf.pages > 0 && pdf.text.trim().length < SCAN_TEXT_PER_PAGE * pdf.pages) {
        // A scan: read it from pictures of its pages.
        if (pdf.pages > MAX_SCAN_PAGES) problems.push(`Only the first ${MAX_SCAN_PAGES} of ${pdf.pages} pages were read. Split long papers into parts.`);
        try {
          pages = (await renderPdfPages(first.bytes)).map((bytes) => ({ type: "image/png", bytes }));
        } catch {
          throw new HttpError(400, "That scanned PDF's pages couldn't be turned into images. Try exporting it again, or upload photos of the pages.");
        }
      } else paper = pdf.text;
    } else {
      paper = await extractText(first.name, first.bytes);
    }

    if (pages.length) {
      const read = await readPagesWithAI(user, pages, subject, level);
      raws = read.raws;
      problems.push(...read.problems);
      if (raws.length === 0 && read.problems.length) failed = read.problems[0].replace(/^Pages? [\d–]+ couldn't be read: /, "");
    } else {
      if (!paper.trim()) throw new HttpError(400, "That file's text couldn't be read. If it's a scan, try a PDF of the scan or photos of the pages.");
      if (paper.length > MAX_PAPER_CHARS) problems.push(`Only the first ${MAX_PAPER_CHARS.toLocaleString()} characters were read. Split long papers into parts.`);
      try {
        raws = await readPaperWithAI(user, paper, subject, level);
      } catch (error) {
        failed = error instanceof HttpError ? error.message : "The AI couldn't read that file.";
      }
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

  // Keep the page images while there are questions to check against them.
  const pageFiles = drafts.length ? pages.map((p, i) => `${id}-p${i + 1}.${p.type === "image/jpeg" ? "jpg" : p.type.split("/")[1]}`) : [];
  await Promise.all(pageFiles.map((file, i) => writeFile(pagePath(file), pages[i].bytes)));

  const status = drafts.length ? "ready" : "failed";
  const name = files.length > 1 ? `${first.name} + ${files.length - 1} more` : first.name;
  db()
    .prepare(
      "INSERT INTO question_uploads (id, admin_id, file_name, subject, level, status, found, problems, page_files, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
    )
    .run(id, user.id, name.slice(0, 200), subject, level, status, drafts.length, JSON.stringify(problems.slice(0, 50)), JSON.stringify(pageFiles), Date.now());
  insertQuestions(drafts, { subject, level, source: "upload", status: "review", uploadId: id });
  return listUploads().find((u) => u.id === id)!;
}

/* ---------- writing new questions to fill gaps ---------- */


/** How many bank questions the AI is shown as models when it writes new ones. */
const EXAMPLES = 4;

/**
 * Live questions to model new ones on: on the same topics, nearest the
 * difficulty wanted, and ones the admin uploaded or typed in before ones
 * the AI wrote.
 */
export function bankExamples(want: { subject: string; level: string; topics: string[]; difficulty?: Difficulty; type?: QuestionType | "any" }, limit = EXAMPLES) {
  return liveCandidates({ subject: want.subject, level: want.level, topics: want.topics, type: want.type })
    .sort(
      (a, b) =>
        Number(a.source === "ai") - Number(b.source === "ai") ||
        (want.difficulty ? Math.abs(a.difficulty - want.difficulty) - Math.abs(b.difficulty - want.difficulty) : 0)
    )
    .slice(0, limit);
}

const squash = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "");

/**
 * Asks the AI for new questions, with answers, and adds them to the bank.
 *
 * With `forStudent`, it's a student's drill that needs them: the Standard
 * tier writes them (or the student's own tier if their plan has no Standard)
 * and the cost counts on that student's usage. No bank question is sent.
 * They go in live, because the student is about to answer them, and wait in
 * the admin's review queue (needsCheck) until someone checks them.
 *
 * With the admin's private question writer set up, it writes them, and
 * nothing goes to the shared AI: it is shown a few of the bank's questions
 * on the topic and writes new ones that test the same skills in the same
 * style, with different numbers and situations. Without one, the shared AI
 * writes them from the topic alone, and no bank question is sent to it.
 *
 * Used when a drill or paper needs more questions than the bank has (added
 * live; the admin can still edit or remove them, and students can report
 * them), and by the admin's "Generate" (added for review).
 */
export async function writeQuestionsWithAI(
  user: UserRow,
  want: {
    subject: string;
    level: string;
    topics: string[];
    count: number;
    difficulty?: Difficulty;
    type?: QuestionType | "any";
    status?: BankStatus;
    forStudent?: boolean;
  }
): Promise<BankQuestion[]> {
  const count = Math.max(1, Math.min(20, want.count));
  const topics = want.topics.filter(Boolean);
  const levelWord = { 1: "easy", 2: "medium", 3: "hard" } as const;
  const privately = !want.forStudent && privateWriter() !== null;
  const type = want.type ?? "any";
  const examples = privately && topics.length ? bankExamples({ ...want, topics }) : [];
  const shown = examples.map((q) => ({
    topic: q.topic,
    difficulty: q.difficulty,
    type: q.type,
    text: q.text,
    ...(q.options ? { options: q.options } : {}),
    ...(q.parts ? { parts: q.parts } : {}),
    marks: q.marks,
    answer: q.answer,
    ...(q.explanation ? { explanation: q.explanation } : {}),
  }));
  const reply = await (privately ? generatePrivately : generate)(user, {
    mode: "worksheets",
    ...(want.forStudent ? { tier: usableTier(user, "standard") } : {}),
    subject: want.subject,
    level: want.level,
    maxReplyTokens: READ_REPLY_TOKENS,
    instructions:
      `OUTPUT FORMAT\nWrite exactly ${count} new practice questions. ${TYPE_LINE[type]} ` +
      (want.difficulty ? `Make every question ${levelWord[want.difficulty]} for this level. ` : "Mix easy, medium and hard. ") +
      (shown.length
        ? "The message has example questions from the school's question bank. Write new questions that test the same skills, in the same style, wording and standard, " +
          "but with different numbers, names, objects and situations. Don't copy an example or only change one number, and vary the new questions from each other. "
        : "") +
      `${ANSWER_CHECK}\n${QUESTION_TYPES_LINE}\n` +
      (type === "any" || type === "word" ? wordProblemRules(want.difficulty) : "") +
      'Reply with only JSON, no other text: {"questions": [{"topic": "one of the topics given", "difficulty": 1, "type": "mcq", "text": "...", ' +
      '"options": ["mcq only"], "parts": ["structured or word only"], "marks": 2, "answer": "the correct answer with its unit; for mcq the correct option text; for written answers the marking points", ' +
      '"explanation": "one or two lines on how to get the answer"}]}. difficulty is 1 easy, 2 medium or 3 hard. ' +
      "Don't number the questions, options or parts. Describe any diagram in words inside the question.",
    messages: [
      {
        role: "user",
        text:
          `Subject: ${want.subject}\nLevel: ${want.level}\nTopics: ${topics.join("; ") || "any topic in the syllabus"}` +
          (shown.length ? `\n\nExample questions from the bank (don't copy them):\n${JSON.stringify(shown)}` : ""),
      },
    ],
  });
  const parsed = parseJsonReply<{ questions?: unknown }>(reply);
  const seen = new Set(examples.map((q) => squash(q.text)));
  const drafts = (Array.isArray(parsed.questions) ? parsed.questions : [])
    .map((raw) => cleanDraft(raw, topics[0] ?? ""))
    .filter((d): d is QuestionDraft => typeof d !== "string")
    // A copy of an example, or of another new question, is dropped.
    .filter((d) => {
      const key = squash(d.text);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map((d) => ({
      ...d,
      // Keep the topic names the bank already uses, so mastery groups them together.
      topic: topics.find((t) => t.toLowerCase() === d.topic.toLowerCase()) ?? (topics.length === 1 ? topics[0] : d.topic),
      difficulty: want.difficulty ?? d.difficulty,
      // Asked for word problems: a story question that came back as "structured" or "short" still counts as one.
      type: type === "word" && d.type !== "mcq" && d.type !== "open" ? ("word" as const) : d.type,
    }))
    .slice(0, count);
  if (drafts.length === 0) throw new HttpError(502, "The AI didn't return any questions. Please try again.");
  const ids = insertQuestions(drafts, {
    subject: want.subject,
    level: want.level,
    source: "ai",
    status: want.forStudent ? "live" : (want.status ?? "live"),
    needsCheck: want.forStudent,
  });
  return ids.map((id) => getQuestion(id)!);
}

/** The admin's "Generate": new questions modelled on the bank's, waiting in review. */
export async function generateForReview(user: UserRow, want: { subject: string; level: string; topic: string; count: number; difficulty?: Difficulty; type?: QuestionType | "any" }) {
  if (!want.subject || !want.level) throw new HttpError(400, "Pick the subject and level first.");
  if (!want.topic) throw new HttpError(400, "Type or pick a topic.");
  if (!privateWriter()) throw new HttpError(400, "Set up your private question writer first, so the bank's questions stay on your own machine.");
  const modelledOn = bankExamples({ ...want, topics: [want.topic] }).length;
  const written = await writeQuestionsWithAI(user, { ...want, topics: [want.topic], status: "review" });
  return { added: written.length, modelledOn };
}

/**
 * An admin's feedback on an AI-written question, sent back to the AI that
 * writes the bank's questions (the private writer when it's set up, as when
 * the question was written) for a corrected version. Nothing is saved here:
 * the admin compares the fix with the original and saves it with editQuestion.
 */
export async function reviseWithAI(user: UserRow, id: string, feedback: string): Promise<{ question: QuestionDraft; changes: string }> {
  const current = getQuestion(id);
  if (!current) throw new HttpError(404, "Question not found.");
  if (current.source !== "ai") throw new HttpError(400, "Only questions the AI wrote can be sent back to it. Edit this one yourself.");
  const note = feedback.trim().slice(0, 1000);
  if (!note) throw new HttpError(400, "Say what's wrong with the question first.");
  const original = {
    topic: current.topic,
    difficulty: current.difficulty,
    type: current.type,
    text: current.text,
    ...(current.options ? { options: current.options } : {}),
    ...(current.parts ? { parts: current.parts } : {}),
    marks: current.marks,
    answer: current.answer,
    explanation: current.explanation,
  };
  const reply = await (privateWriter() ? generatePrivately : generate)(user, {
    mode: "worksheets",
    subject: current.subject,
    level: current.level,
    maxReplyTokens: READ_REPLY_TOKENS,
    instructions:
      "OUTPUT FORMAT\nThe message has a practice question you wrote for the school's question bank, and a teacher's note on what's wrong with it. " +
      "Rewrite the question so the note is fully dealt with. Keep everything the note doesn't ask you to change: the topic, difficulty, type, style and wording, " +
      `unless the fix needs it. ${ANSWER_CHECK}\n${QUESTION_TYPES_LINE}\n` +
      (current.type === "word" ? wordProblemRules(current.difficulty) : "") +
      'Reply with only JSON, no other text: {"question": {"topic": "...", "difficulty": 2, "type": "mcq", "text": "...", "options": ["mcq only"], "parts": ["structured or word only"], ' +
      '"marks": 2, "answer": "the correct answer with its unit; for mcq the correct option text; for written answers the marking points", ' +
      '"explanation": "one or two lines on how to get the answer"}, "changes": "one or two plain sentences for the teacher on what you changed"}. ' +
      "Don't number the options or parts. Describe any diagram in words inside the question.",
    messages: [{ role: "user", text: `Subject: ${current.subject}\nLevel: ${current.level}\n\nThe question:\n${JSON.stringify(original)}\n\nThe teacher's note:\n${note}` }],
  });
  const parsed = parseJsonReply<{ question?: unknown; changes?: unknown }>(reply);
  const draft = cleanDraft(parsed.question, current.topic);
  if (typeof draft === "string") throw new HttpError(502, "The AI's fix couldn't be read. Please try again.");
  return {
    // Keep the topic name the bank already uses, so mastery keeps grouping it.
    question: { ...draft, topic: draft.topic.toLowerCase() === current.topic.toLowerCase() ? current.topic : draft.topic },
    changes: str(parsed.changes, 600),
  };
}

/** Live questions matching a filter, least used first, then in random order. */
export function liveCandidates(filter: { subject: string; level: string; topics?: string[]; difficulty?: Difficulty; type?: QuestionType | "any"; /** Only questions staff have checked. */ checked?: boolean }) {
  const where = ["subject = ?", "level = ?", "status = 'live'"];
  if (filter.checked) where.push("needs_check = 0");
  const args: Array<string | number> = [filter.subject, filter.level];
  if (filter.topics?.length) {
    where.push(`topic IN (${filter.topics.map(() => "?").join(", ")})`);
    args.push(...filter.topics);
  }
  if (filter.difficulty) {
    where.push("difficulty = ?");
    args.push(filter.difficulty);
  }
  if (filter.type && filter.type !== "any") {
    where.push("type = ?");
    args.push(filter.type);
  }
  const rows = db()
    .prepare(
      `SELECT q.*, (SELECT COUNT(*) FROM attempts a WHERE a.question_id = q.id) AS used FROM questions q WHERE ${where.join(" AND ")} ORDER BY used, random() LIMIT 400`
    )
    .all(...args) as unknown as QuestionRow[];
  return rows.map(toQuestion);
}

/* ---------- the admin's bank screens ---------- */

export interface QuestionFilter {
  subject?: string;
  level?: string;
  topic?: string;
  difficulty?: Difficulty;
  status?: BankStatus;
  uploadId?: string;
  /** A question's ID (Q-1042, 1042 or its full id), or words in it, its answer or its topic. */
  search?: string;
}

/** The number in a question ID typed as "Q-1042", "q1042", "#1042" or "1042"; null if it isn't one. */
export function questionNumber(text: string) {
  const match = text.trim().match(/^(?:q\s*-?\s*|#)?(\d{1,9})$/i);
  return match ? Number(match[1]) : null;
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
  // The review queue also holds live questions written for a student's drill that nobody has checked yet.
  if (filter.status === "review") where.push("(status = 'review' OR needs_check = 1)");
  else add("status", filter.status);
  add("upload_id", filter.uploadId);
  const search = filter.search?.trim().slice(0, 200);
  if (search) {
    const number = questionNumber(search);
    if (number !== null) {
      where.push("number = ?");
      args.push(number);
    } else {
      // The full id, or the words anywhere in the question's text, options, answer or topic.
      const like = `%${search.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
      where.push("(id = ? OR data LIKE ? ESCAPE '\\' OR topic LIKE ? ESCAPE '\\')");
      args.push(search, like, like);
    }
  }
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
  // Approving it (saving it as live) is the admin's check.
  const needsCheck = changes.status === "live" ? 0 : current.needsCheck ? 1 : 0;
  db()
    .prepare("UPDATE questions SET topic = ?, difficulty = ?, type = ?, data = ?, status = ?, needs_check = ?, updated_at = ? WHERE id = ?")
    .run(draft.topic, draft.difficulty, draft.type, dataOf(draft), status, needsCheck, Date.now(), id);
  return getQuestion(id)!;
}

/** Approves (or sends back to review) several questions at once. */
export function setStatus(ids: string[], status: BankStatus) {
  // Approving (live) is the admin's check; sending back to review keeps the flag as it was.
  const update = db().prepare("UPDATE questions SET status = ?, needs_check = CASE WHEN ? = 'live' THEN 0 ELSE needs_check END, updated_at = ? WHERE id = ?");
  const now = Date.now();
  let changed = 0;
  for (const id of ids.slice(0, 500)) changed += Number(update.run(status, status, now, id).changes);
  return { changed };
}

export function deleteQuestions(ids: string[]) {
  const remove = db().prepare("DELETE FROM questions WHERE id = ?");
  let removed = 0;
  for (const id of ids) removed += Number(remove.run(id).changes);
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
    pages: (JSON.parse(r.page_files) as string[]).length,
    createdAt: r.created_at,
  }));
}

/**
 * Undoes an upload: its questions still in review are removed. Questions
 * already approved stay, since the admin has checked them. The upload is
 * taken off the list once none of its questions are left.
 */
export async function undoUpload(id: string) {
  const conn = db();
  const row = conn.prepare("SELECT page_files FROM question_uploads WHERE id = ?").get(id) as { page_files: string } | undefined;
  if (!row) throw new HttpError(404, "Upload not found.");
  const removed = Number(conn.prepare("DELETE FROM questions WHERE upload_id = ? AND status = 'review'").run(id).changes);
  const left = (conn.prepare("SELECT COUNT(*) AS n FROM questions WHERE upload_id = ?").get(id) as { n: number }).n;
  if (left === 0) {
    conn.prepare("DELETE FROM question_uploads WHERE id = ?").run(id);
    await removePages(JSON.parse(row.page_files) as string[]);
  }
  return { removed, kept: left };
}

/**
 * Deletes an uploaded document: its record and saved page images. With
 * `questions` "all", every question read from it goes too; otherwise the
 * ones already approved stay in the bank (no longer linked to the file)
 * and only those still in review are removed. Returns the ids removed, so
 * their reports can be closed.
 */
export async function deleteUpload(id: string, questions: "all" | "unapproved") {
  const conn = db();
  const row = conn.prepare("SELECT page_files FROM question_uploads WHERE id = ?").get(id) as { page_files: string } | undefined;
  if (!row) throw new HttpError(404, "Upload not found.");
  const gone = (
    conn.prepare(`SELECT id FROM questions WHERE upload_id = ?${questions === "all" ? "" : " AND status = 'review'"}`).all(id) as Array<{ id: string }>
  ).map((r) => r.id);
  deleteQuestions(gone);
  const kept = Number(conn.prepare("UPDATE questions SET upload_id = '' WHERE upload_id = ?").run(id).changes);
  conn.prepare("DELETE FROM question_uploads WHERE id = ?").run(id);
  await removePages(JSON.parse(row.page_files) as string[]);
  return { removed: gone.length, kept, ids: gone };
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
