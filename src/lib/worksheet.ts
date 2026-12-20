/**
 * Worksheet questions: cleaning what the AI returns, reading worksheets saved
 * before questions had types, and how much answer space each question gets.
 * Used by the server (creating and exporting) and the Worksheets screen.
 */
import type { QuestionMix, QuestionType, Worksheet, WorksheetQuestion } from "./types";

const TYPES: QuestionType[] = ["mcq", "short", "structured", "open", "word"];

export const MIX_OPTIONS: ReadonlyArray<{ value: QuestionMix; label: string }> = [
  { value: "mixed", label: "Mixed" },
  { value: "mcq", label: "MCQ only" },
  { value: "open", label: "Written only" },
];

export const TYPE_LABEL: Record<QuestionType, string> = {
  mcq: "MCQ",
  short: "Short answer",
  structured: "Structured",
  open: "Open-ended",
  word: "Word problem",
};

function str(value: unknown, max: number) {
  return typeof value === "string" ? value.trim().slice(0, max) : typeof value === "number" ? String(value) : "";
}

/** Removes numbering the AI sometimes adds, like "1." "(a)" "(2)" or "A)". */
function unnumber(text: string) {
  return text.replace(/^\s*(\(?\d{1,2}[.)]|\(?[a-dA-D][.)]|\(\d\)|\([a-h]\))\s+/, "").trim();
}

/** Turns one question from the AI (or an old saved string) into a clean WorksheetQuestion. */
export function cleanQuestion(raw: unknown): WorksheetQuestion | null {
  if (typeof raw === "string") {
    const text = raw.trim().slice(0, 4000);
    return text ? { type: "short", text, marks: 0 } : null;
  }
  if (!raw || typeof raw !== "object") return null;
  const q = raw as Record<string, unknown>;
  const text = str(q.text ?? q.question, 4000);
  if (!text) return null;
  let type = TYPES.includes(q.type as QuestionType) ? (q.type as QuestionType) : "short";
  const options = (Array.isArray(q.options) ? q.options : []).map((o) => unnumber(str(o, 500))).filter(Boolean).slice(0, 6);
  const parts = (Array.isArray(q.parts) ? q.parts : []).map((p) => unnumber(str(p, 1500))).filter(Boolean).slice(0, 6);
  if (type === "mcq" && options.length < 2) type = "short";
  const marks = Math.max(0, Math.min(40, Math.round(Number(q.marks) || 0)));
  return {
    type,
    text,
    ...(type === "mcq" ? { options } : {}),
    ...((type === "structured" || type === "word") && parts.length ? { parts } : {}),
    marks,
  };
}

/** A saved worksheet with every question in the current shape. */
export function normaliseWorksheet(sheet: Worksheet): Worksheet {
  const questions = (sheet.questions as unknown[]).map(cleanQuestion).filter((q): q is WorksheetQuestion => q !== null);
  return { ...sheet, questions };
}

export function totalMarks(questions: WorksheetQuestion[]) {
  return questions.reduce((sum, q) => sum + q.marks, 0);
}

/**
 * Answer space, in ruled lines, for a question (or one part of it).
 * Working questions also get a box; see workingHeight().
 */
export function answerLines(q: WorksheetQuestion, subject: string) {
  const marks = q.marks || 2;
  if (q.type === "mcq") return 0;
  if (q.type === "short") return 1;
  if (q.type === "open") {
    // Long compositions (English continuous writing) get a page or more of lines.
    if (subject === "English" && marks >= 10) return Math.min(30, 12 + marks);
    return Math.min(14, Math.max(3, marks * 2));
  }
  return 1; // structured and word problems: the answer line under the working box
}

/** Whether a question gets a boxed working space (structured questions outside English, and every word problem). */
export function needsWorking(q: WorksheetQuestion, subject: string) {
  return q.type === "word" || (q.type === "structured" && subject !== "English");
}

/** Height of the working box in points (1/72 inch), for the whole question or one part. */
export function workingHeight(q: WorksheetQuestion, parts = 1) {
  const marks = q.marks || 3;
  return Math.max(70, Math.min(260, (40 + marks * 26) / parts));
}

/** Splits text on **bold** markers into runs; drops other stray markdown. */
export function richRuns(text: string): Array<{ text: string; bold: boolean }> {
  const runs: Array<{ text: string; bold: boolean }> = [];
  const pieces = text.split(/(\*\*[^*]+\*\*)/g);
  for (const piece of pieces) {
    if (!piece) continue;
    const bold = /^\*\*[^*]+\*\*$/.test(piece);
    const clean = (bold ? piece.slice(2, -2) : piece).replace(/(^|[^*])\*([^*\n]+)\*/g, "$1$2").replace(/`([^`]+)`/g, "$1");
    if (clean) runs.push({ text: clean, bold });
  }
  return runs.length ? runs : [{ text, bold: false }];
}

/** Text with markdown markers removed, for file names and plain places. */
export function plainText(text: string) {
  return richRuns(text)
    .map((r) => r.text)
    .join("");
}
