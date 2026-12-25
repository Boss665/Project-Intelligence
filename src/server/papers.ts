/**
 * Test papers: the admin sets out sections (topics, question type, how many
 * questions, and the share of easy, medium and hard), the bank fills them,
 * and the AI can top up whatever the bank was short of. Published papers
 * are sat by students at that level, and can be downloaded as a zip of
 * PDF and Word files.
 */
import { zipSync, strToU8, type Zippable } from "fflate";
import type { BankQuestion, Difficulty, DifficultyMix, Paper, PaperDetail, PaperSection, PaperStatus, QuestionType, Shortfall, Worksheet } from "@/lib/types";
import { plainText } from "@/lib/worksheet";
import { HttpError, type UserRow } from "./auth";
import { newId } from "./crypto";
import { db } from "./db";
import { getQuestion, liveCandidates, writeQuestionsWithAI } from "./question-bank";
import { worksheetDocx, worksheetPdf } from "./worksheet-export";

const MAX_SECTIONS = 10;
const MAX_SECTION_QUESTIONS = 40;
const TYPES: Array<QuestionType | "any"> = ["any", "mcq", "short", "structured", "open", "word"];

interface PaperRow {
  id: string;
  title: string;
  subject: string;
  level: string;
  duration_min: number;
  unlock_cost: number;
  difficulty: number;
  status: string;
  sections: string;
  shortfalls: string;
  created_by: string;
  created_at: number;
  updated_at: number;
}

/** A paper's overall difficulty, L1 to L3; anything else is L2. */
function paperDifficulty(value: unknown): Difficulty {
  const n = Number(value);
  return n === 1 || n === 3 ? n : 2;
}

function str(value: unknown, max: number) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function toPaper(row: PaperRow): Paper {
  const sections = JSON.parse(row.sections) as PaperSection[];
  const ids = sections.flatMap((s) => s.questionIds);
  const { marks } = db()
    .prepare("SELECT COALESCE(SUM(json_extract(q.data, '$.marks')), 0) AS marks FROM json_each(?) j JOIN questions q ON q.id = j.value")
    .get(JSON.stringify(ids)) as { marks: number };
  return {
    id: row.id,
    title: row.title,
    subject: row.subject,
    level: row.level,
    durationMin: row.duration_min,
    unlockCost: row.unlock_cost ?? 0,
    difficulty: paperDifficulty(row.difficulty),
    status: row.status === "published" ? "published" : "draft",
    sections,
    shortfalls: JSON.parse(row.shortfalls) as Shortfall[],
    questionCount: ids.length,
    totalMarks: marks,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function row(id: string) {
  return db().prepare("SELECT * FROM papers WHERE id = ?").get(id) as PaperRow | undefined;
}

export function getPaper(id: string): PaperDetail {
  const found = row(id);
  if (!found) throw new HttpError(404, "Paper not found.");
  const paper = toPaper(found);
  const questions: Record<string, BankQuestion> = {};
  for (const qid of paper.sections.flatMap((s) => s.questionIds)) {
    const q = getQuestion(qid);
    if (q) questions[qid] = q;
  }
  return { ...paper, questions };
}

export function getPublishedPaper(id: string) {
  const found = row(id);
  return found && found.status === "published" ? toPaper(found) : null;
}

/** A paper's questions in order, skipping any since deleted from the bank. */
export function paperQuestions(paper: Paper) {
  return paper.sections.flatMap((s) => s.questionIds).map(getQuestion).filter((q): q is BankQuestion => q !== null);
}

export function listPapers(): Paper[] {
  return (db().prepare("SELECT * FROM papers ORDER BY updated_at DESC LIMIT 200").all() as unknown as PaperRow[]).map(toPaper);
}

/* ---------- building ---------- */

/** Splits a count into easy, medium and hard by the mix, so the parts add up to the count. */
export function splitByMix(count: number, mix: DifficultyMix): Record<Difficulty, number> {
  const weights = [Math.max(0, mix.easy), Math.max(0, mix.medium), Math.max(0, mix.hard)];
  const total = weights.reduce((a, b) => a + b, 0) || 1;
  const exact = weights.map((w) => (count * w) / total);
  const parts = exact.map(Math.floor);
  // Hand out what rounding down left over to the largest remainders.
  const order = exact.map((e, i) => ({ i, r: e - Math.floor(e) })).sort((a, b) => b.r - a.r);
  for (let k = 0; parts.reduce((a, b) => a + b, 0) < count; k++) parts[order[k % 3].i]++;
  return { 1: parts[0], 2: parts[1], 3: parts[2] };
}

function cleanSection(raw: unknown): PaperSection {
  const s = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const mix = (s.mix && typeof s.mix === "object" ? s.mix : {}) as Record<string, unknown>;
  const pct = (v: unknown, fallback: number) => Math.max(0, Math.min(100, Math.round(Number(v ?? fallback)) || 0));
  const cleanMix = { easy: pct(mix.easy, 40), medium: pct(mix.medium, 40), hard: pct(mix.hard, 20) };
  return {
    title: str(s.title, 80),
    topics: (Array.isArray(s.topics) ? s.topics : []).map((t) => str(t, 100)).filter(Boolean).slice(0, 30),
    type: TYPES.includes(s.type as QuestionType) ? (s.type as QuestionType | "any") : "any",
    count: Math.max(1, Math.min(MAX_SECTION_QUESTIONS, Math.round(Number(s.count) || 5))),
    mix: cleanMix.easy + cleanMix.medium + cleanMix.hard ? cleanMix : { easy: 40, medium: 40, hard: 20 },
    questionIds: (Array.isArray(s.questionIds) ? s.questionIds : []).filter((id): id is string => typeof id === "string").slice(0, MAX_SECTION_QUESTIONS * 2),
  };
}

/**
 * Fills each section from live bank questions that match its topics, type
 * and difficulty, least used first, never the same question twice in one
 * paper. Returns what each section was short of.
 */
export function fillSections(subject: string, level: string, sections: PaperSection[]) {
  const used = new Set<string>();
  const shortfalls: Shortfall[] = [];
  const filled = sections.map((section, index) => {
    const ids: string[] = [];
    const split = splitByMix(section.count, section.mix);
    for (const difficulty of [1, 2, 3] as Difficulty[]) {
      const want = split[difficulty];
      if (!want) continue;
      const found = liveCandidates({ subject, level, topics: section.topics, difficulty, type: section.type })
        .filter((q) => !used.has(q.id))
        .slice(0, want);
      found.forEach((q) => {
        used.add(q.id);
        ids.push(q.id);
      });
      if (found.length < want) shortfalls.push({ section: index, difficulty, missing: want - found.length });
    }
    return { ...section, questionIds: ids };
  });
  return { sections: filled, shortfalls };
}

export function createPaper(user: UserRow, input: Record<string, unknown>) {
  const subject = str(input.subject, 60);
  const level = str(input.level, 60);
  if (!subject || !level) throw new HttpError(400, "Pick the subject and level first.");
  const raw = Array.isArray(input.sections) ? input.sections : [];
  if (raw.length === 0) throw new HttpError(400, "Add at least one section.");
  const { sections, shortfalls } = fillSections(subject, level, raw.slice(0, MAX_SECTIONS).map(cleanSection));
  const id = newId("pp");
  const now = Date.now();
  const title = str(input.title, 120) || `${subject} ${level} paper`;
  db()
    .prepare(
      "INSERT INTO papers (id, title, subject, level, duration_min, difficulty, status, sections, shortfalls, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 'draft', ?, ?, ?, ?, ?)"
    )
    .run(id, title, subject, level, duration(input.durationMin), paperDifficulty(input.difficulty), JSON.stringify(sections), JSON.stringify(shortfalls), user.id, now, now);
  return getPaper(id);
}

function duration(value: unknown) {
  return Math.max(0, Math.min(300, Math.round(Number(value) || 0)));
}

function save(
  id: string,
  changes: { title?: string; durationMin?: number; unlockCost?: number; difficulty?: Difficulty; status?: PaperStatus; sections?: PaperSection[]; shortfalls?: Shortfall[] }
) {
  const current = getPaper(id);
  db()
    .prepare("UPDATE papers SET title = ?, duration_min = ?, unlock_cost = ?, difficulty = ?, status = ?, sections = ?, shortfalls = ?, updated_at = ? WHERE id = ?")
    .run(
      changes.title ?? current.title,
      changes.durationMin ?? current.durationMin,
      changes.unlockCost ?? current.unlockCost,
      changes.difficulty ?? current.difficulty,
      changes.status ?? current.status,
      JSON.stringify(changes.sections ?? current.sections),
      JSON.stringify(changes.shortfalls ?? current.shortfalls),
      Date.now(),
      id
    );
  return getPaper(id);
}

/** The admin's edits: title, time, status, and each section's questions in order (to reorder or remove). */
export function editPaper(id: string, input: Record<string, unknown>) {
  const current = getPaper(id);
  let sections: PaperSection[] | undefined;
  if (Array.isArray(input.sections)) {
    sections = input.sections.slice(0, MAX_SECTIONS).map(cleanSection);
    const seen = new Set<string>();
    // Only questions that are live, of this subject and level, and in the paper once.
    for (const s of sections) {
      s.questionIds = s.questionIds.filter((qid) => {
        const q = getQuestion(qid);
        const ok = q && q.status === "live" && q.subject === current.subject && q.level === current.level && !seen.has(qid);
        seen.add(qid);
        return ok;
      });
    }
  }
  const status = input.status === "published" || input.status === "draft" ? input.status : undefined;
  if (status === "published" && (sections ?? current.sections).every((s) => s.questionIds.length === 0)) {
    throw new HttpError(400, "Add some questions before publishing.");
  }
  return save(id, {
    title: input.title === undefined ? undefined : str(input.title, 120) || current.title,
    durationMin: input.durationMin === undefined ? undefined : duration(input.durationMin),
    // Points a student spends to unlock the paper; 0 means free.
    unlockCost: input.unlockCost === undefined ? undefined : Math.max(0, Math.min(5000, Math.round(Number(input.unlockCost) || 0))),
    difficulty: input.difficulty === undefined ? undefined : paperDifficulty(input.difficulty),
    status,
    sections,
    // Shortfalls for sections that were removed no longer apply.
    shortfalls: sections ? current.shortfalls.filter((s) => s.section < sections!.length) : undefined,
  });
}

/** Swaps one question for another from the bank with the same topic and difficulty. */
export function swapQuestion(id: string, questionId: string) {
  const paper = getPaper(id);
  const old = paper.questions[questionId];
  const section = paper.sections.find((s) => s.questionIds.includes(questionId));
  if (!old || !section) throw new HttpError(404, "That question isn't in this paper.");
  const inPaper = new Set(paper.sections.flatMap((s) => s.questionIds));
  const options = liveCandidates({ subject: paper.subject, level: paper.level, topics: [old.topic], difficulty: old.difficulty }).filter((q) => !inPaper.has(q.id));
  const next = options.find((q) => q.type === old.type) ?? options[0];
  if (!next) throw new HttpError(404, "The bank has no other question on this topic at this difficulty. Add one, or fill the gap with AI.");
  section.questionIds = section.questionIds.map((qid) => (qid === questionId ? next.id : qid));
  return save(id, { sections: paper.sections });
}

/** Asks the AI for the questions the bank was short of, and adds them to their sections. */
export async function fillWithAI(user: UserRow, id: string) {
  const paper = getPaper(id);
  const left: Shortfall[] = [];
  let firstError: unknown = null;
  for (const gap of paper.shortfalls) {
    const section = paper.sections[gap.section];
    if (!section) continue;
    try {
      const written = await writeQuestionsWithAI(user, {
        subject: paper.subject,
        level: paper.level,
        topics: section.topics,
        count: gap.missing,
        difficulty: gap.difficulty,
        type: section.type,
      });
      section.questionIds.push(...written.map((q) => q.id));
      if (written.length < gap.missing) left.push({ ...gap, missing: gap.missing - written.length });
    } catch (error) {
      firstError ??= error;
      left.push(gap);
    }
  }
  const saved = save(id, { sections: paper.sections, shortfalls: left });
  if (firstError && left.length === paper.shortfalls.length) throw firstError;
  return saved;
}

export function duplicatePaper(user: UserRow, id: string) {
  const paper = getPaper(id);
  const copy = newId("pp");
  const now = Date.now();
  db()
    .prepare(
      "INSERT INTO papers (id, title, subject, level, duration_min, unlock_cost, difficulty, status, sections, shortfalls, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?, ?, ?, ?)"
    )
    .run(copy, `${paper.title} (copy)`.slice(0, 120), paper.subject, paper.level, paper.durationMin, paper.unlockCost, paper.difficulty, JSON.stringify(paper.sections), JSON.stringify(paper.shortfalls), user.id, now, now);
  return getPaper(copy);
}

export function deletePaper(id: string) {
  if (!db().prepare("DELETE FROM papers WHERE id = ?").run(id).changes) throw new HttpError(404, "Paper not found.");
}

/* ---------- zip downloads ---------- */

export type PaperFormat = "pdf" | "docx";

/** A paper in the worksheet shape, so the worksheet PDF and Word export can lay it out. */
function asWorksheet(paper: Paper): Worksheet {
  const questions = paperQuestions(paper);
  return {
    id: paper.id,
    title: paper.title,
    subject: paper.subject,
    level: paper.level,
    topic: "",
    questions: questions.map(({ type, text, options, parts, marks }) => ({ type, text, ...(options ? { options } : {}), ...(parts ? { parts } : {}), marks })),
    answerKey: true,
    answers: questions.map((q) => [q.answer || "(no answer given)", q.explanation].filter(Boolean).join(" ")),
  };
}

/** A name safe for a file or folder inside a zip. */
function safeName(text: string) {
  return plainText(text).replace(/[\\/:*?"<>|\x00-\x1f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "Paper";
}

async function paperFiles(paper: Paper, formats: PaperFormat[], withAnswers: boolean): Promise<Zippable> {
  const sheet = asWorksheet(paper);
  const files: Zippable = {};
  for (const format of formats) {
    const make = format === "pdf" ? worksheetPdf : worksheetDocx;
    files[`Paper.${format}`] = new Uint8Array(await make(sheet, false));
    if (withAnswers) files[`Paper with answers.${format}`] = new Uint8Array(await make(sheet, true));
  }
  files["README.txt"] = strToU8(
    `${plainText(paper.title)}\r\n${paper.subject} · ${paper.level}\r\n` +
      `${paper.questionCount} questions, ${paper.totalMarks} marks${paper.durationMin ? `, ${paper.durationMin} minutes` : ""}.\r\n\r\n` +
      (withAnswers ? "\"Paper with answers\" has the answer key at the end.\r\n" : "The answers can be downloaded once you have handed this paper in on Practice.\r\n")
  );
  return files;
}

/**
 * One or more papers as a compressed zip: each paper's PDF and/or Word
 * file, plus a copy with the answer key where `withAnswers` allows it.
 */
export async function bundlePapers(papers: Paper[], formats: PaperFormat[], withAnswers: (paper: Paper) => boolean) {
  if (papers.length === 0) throw new HttpError(400, "Pick at least one paper.");
  const zip: Zippable = {};
  const names = new Set<string>();
  for (const paper of papers) {
    const files = await paperFiles(paper, formats, withAnswers(paper));
    if (papers.length === 1) Object.assign(zip, files);
    else {
      let folder = safeName(paper.title);
      for (let n = 2; names.has(folder); n++) folder = `${safeName(paper.title)} (${n})`;
      names.add(folder);
      zip[folder] = files;
    }
  }
  const bytes = zipSync(zip, { level: 6 });
  const name = papers.length === 1 ? `${safeName(`${papers[0].subject} ${papers[0].level} ${papers[0].title}`)}.zip` : `Test papers (${papers.length}).zip`;
  return new Response(new Uint8Array(bytes), {
    headers: {
      "content-type": "application/zip",
      "content-disposition": `attachment; filename="${name.replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "")}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "cache-control": "no-store",
    },
  });
}

/** The formats asked for, from "pdf,docx"; PDF if none. */
export function formatsOf(value: unknown): PaperFormat[] {
  const list = (typeof value === "string" ? value.split(",") : Array.isArray(value) ? value : []).map((v) => String(v).trim());
  const formats = (["pdf", "docx"] as const).filter((f) => list.includes(f));
  return formats.length ? formats : ["pdf"];
}
