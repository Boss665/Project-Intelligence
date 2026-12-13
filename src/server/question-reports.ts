/**
 * Students' reports on practice questions: a wrong answer, an unclear
 * question, a typo. The admin sees them on the Question bank page, fixes or
 * removes the question, or dismisses the reports. A question reported by
 * enough different students is taken out of drills until the admin looks.
 */
import { PULL_AFTER_REPORTS, REPORT_REASONS } from "@/lib/reports";
import type { BankQuestion, ReportReason, ReportedQuestion } from "@/lib/types";
import { HttpError, type UserRow } from "./auth";
import { newId } from "./crypto";
import { db } from "./db";
import { getQuestion, setStatus } from "./question-bank";

/** Reports one student can send in a day, so the list can't be flooded. */
const DAILY_REPORTS = 20;
const DAY_MS = 86_400_000;

interface ReportRow {
  id: string;
  question_id: string;
  reason: string;
  note: string;
  pulled: number;
  created_at: number;
  student_name: string;
}

export function reportQuestion(user: UserRow, sessionId: string, questionId: string, reason: string, note: string) {
  const session = db().prepare("SELECT questions FROM practice_sessions WHERE id = ? AND user_id = ? AND kind != 'game'").get(sessionId, user.id) as
    | { questions: string }
    | undefined;
  if (!session) throw new HttpError(404, "Practice session not found.");
  if (!(JSON.parse(session.questions) as BankQuestion[]).some((q) => q.id === questionId)) throw new HttpError(404, "That question isn't in this session.");
  if (!REPORT_REASONS.some((r) => r.value === reason)) throw new HttpError(400, "Pick what's wrong with the question.");
  const conn = db();
  const today = (conn.prepare("SELECT COUNT(*) AS n FROM question_reports WHERE user_id = ? AND created_at > ?").get(user.id, Date.now() - DAY_MS) as { n: number }).n;
  if (today >= DAILY_REPORTS) throw new HttpError(429, "You've sent a lot of reports today. Thank you! Please try again tomorrow.");
  // A question removed from the bank since needs no report.
  const question = getQuestion(questionId);
  if (!question) return { pulled: false };

  const text = note.trim().slice(0, 500);
  const open = conn.prepare("SELECT id FROM question_reports WHERE question_id = ? AND user_id = ? AND status = 'open'").get(questionId, user.id) as
    | { id: string }
    | undefined;
  if (open) {
    conn.prepare("UPDATE question_reports SET reason = ?, note = ?, session_id = ? WHERE id = ?").run(reason, text, sessionId, open.id);
  } else {
    conn
      .prepare("INSERT INTO question_reports (id, question_id, user_id, session_id, reason, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(newId("rp"), questionId, user.id, sessionId, reason, text, Date.now());
  }

  const reporters = (conn.prepare("SELECT COUNT(*) AS n FROM question_reports WHERE question_id = ? AND status = 'open'").get(questionId) as { n: number }).n;
  if (reporters >= PULL_AFTER_REPORTS && question.status === "live") {
    setStatus([questionId], "review");
    conn.prepare("UPDATE question_reports SET pulled = 1 WHERE question_id = ? AND status = 'open'").run(questionId);
    return { pulled: true };
  }
  return { pulled: false };
}

/** Questions with open reports, the most reported first. */
export function listReports(): ReportedQuestion[] {
  const rows = db()
    .prepare(
      `SELECT r.id, r.question_id, r.reason, r.note, r.pulled, r.created_at, COALESCE(u.name, 'A student') AS student_name
       FROM question_reports r LEFT JOIN users u ON u.id = r.user_id
       WHERE r.status = 'open' ORDER BY r.created_at DESC LIMIT 1000`
    )
    .all() as unknown as ReportRow[];
  const byQuestion = new Map<string, ReportedQuestion>();
  for (const row of rows) {
    let entry = byQuestion.get(row.question_id);
    if (!entry) {
      const question = getQuestion(row.question_id);
      if (!question) continue;
      entry = { question, reports: [], pulled: false };
      byQuestion.set(row.question_id, entry);
    }
    entry.pulled ||= row.pulled === 1;
    entry.reports.push({ id: row.id, reason: row.reason as ReportReason, note: row.note, studentName: row.student_name, createdAt: row.created_at });
  }
  return [...byQuestion.values()].sort((a, b) => b.reports.length - a.reports.length || b.reports[0].createdAt - a.reports[0].createdAt);
}

/**
 * Closes a question's open reports. "fixed" after the admin has edited or
 * removed it; "dismissed" when nothing was wrong, which also puts a question
 * the reports took out of drills back in.
 */
export function resolveReports(questionId: string, action: "fixed" | "dismissed") {
  const conn = db();
  const pulled = conn.prepare("SELECT 1 FROM question_reports WHERE question_id = ? AND status = 'open' AND pulled = 1").get(questionId);
  if (action === "dismissed" && pulled && getQuestion(questionId)?.status === "review") setStatus([questionId], "live");
  const closed = Number(
    conn.prepare("UPDATE question_reports SET status = ?, resolved_at = ? WHERE question_id = ? AND status = 'open'").run(action, Date.now(), questionId).changes
  );
  return { closed };
}

/** Closes the reports on questions that were deleted. */
export function closeReportsFor(ids: string[]) {
  const close = db().prepare("UPDATE question_reports SET status = 'fixed', resolved_at = ? WHERE question_id = ? AND status = 'open'");
  const now = Date.now();
  for (const id of ids) close.run(now, id);
}
