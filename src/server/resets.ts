/**
 * Limit resets. A student gets one (bought with points, paid for by a
 * parent, given by an admin, or from a shared code), keeps it for 7 days,
 * and uses it when they hit a limit:
 *   - "fiveHour" (points) clears the 5-hour limit;
 *   - "full" (money, or given by an admin) clears the 5-hour, daily and weekly limits.
 * A trial's total is never reset. Using one makes those windows count only
 * usage after it (see usageWindows in ./limits.ts).
 */
import type { LimitReset, LimitWindow, MyResets, Plan, ResetCode, ResetKind, ResetSource } from "@/lib/types";
import { HttpError, type UserRow } from "./auth";
import { newId } from "./crypto";
import { db } from "./db";
import { usageWindows } from "./limits";
import { formatDate } from "./time";

const DAY_MS = 86_400_000;
/** How long a reset can be kept before it's used. */
export const RESET_DAYS = 7;
export const RESET_KINDS: ResetKind[] = ["fiveHour", "full"];
export const RESET_NAMES: Record<ResetKind, string> = { fiveHour: "5-hour reset", full: "Full reset" };

/** The windows each kind of reset clears. */
export const CLEARS: Record<ResetKind, LimitWindow[]> = { fiveHour: ["fiveHour"], full: ["fiveHour", "daily", "weekly"] };

interface ResetRow {
  id: string;
  user_id: string;
  kind: ResetKind;
  source: ResetSource;
  ref: string;
  created_at: number;
  expires_at: number;
  used_at: number | null;
}

/** Gives a student a reset that lasts RESET_DAYS. Returns its id. */
export function grantReset(userId: string, kind: ResetKind, source: ResetSource, ref = "", now = Date.now()) {
  const id = newId("rst");
  db()
    .prepare("INSERT INTO limit_resets (id, user_id, kind, source, ref, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run(id, userId, kind, source, ref, now, now + RESET_DAYS * DAY_MS);
  return id;
}

/** Unused resets that haven't run out, soonest to expire first. */
function unusedResets(userId: string, now = Date.now()) {
  return db()
    .prepare("SELECT * FROM limit_resets WHERE user_id = ? AND used_at IS NULL AND expires_at > ? ORDER BY expires_at")
    .all(userId, now) as unknown as ResetRow[];
}

/** Whether a reset of this kind would clear anything now: the plan has the limit and some of it is used. */
function wouldClear(kind: ResetKind, plan: Plan, userId: string, now = Date.now()) {
  return usageWindows(userId, plan, now).some((w) => CLEARS[kind].includes(w.window) && (plan.limits?.[w.window] ?? 0) > 0 && w.used > 0);
}

/** Whether the plan has any limit this kind of reset clears (a trial with only a total has none). */
export function planResettable(plan: Plan, kind: ResetKind) {
  return CLEARS[kind].some((w) => (plan.limits?.[w] ?? 0) > 0);
}

export function myResets(userId: string, plan: Plan, now = Date.now()): MyResets {
  return {
    resets: unusedResets(userId, now).map((r): LimitReset => ({ id: r.id, kind: r.kind, source: r.source, gotAt: r.created_at, expiresAt: r.expires_at })),
    usable: { fiveHour: wouldClear("fiveHour", plan, userId, now), full: wouldClear("full", plan, userId, now) },
  };
}

/** Unused full resets a student has, for the Family page. */
export function fullResetCount(userId: string, now = Date.now()) {
  return unusedResets(userId, now).filter((r) => r.kind === "full").length;
}

/** Uses one of the student's resets now. */
export function useReset(user: UserRow, plan: Plan, resetId: string, now = Date.now()) {
  const row = db().prepare("SELECT * FROM limit_resets WHERE id = ? AND user_id = ?").get(resetId, user.id) as ResetRow | undefined;
  if (!row) throw new HttpError(404, "That reset isn't yours.");
  if (row.used_at) throw new HttpError(400, "That reset has already been used.");
  if (row.expires_at <= now) throw new HttpError(400, "That reset has run out.");
  if (!planResettable(plan, row.kind)) {
    throw new HttpError(400, row.kind === "fiveHour" ? "Your plan has no 5-hour limit, so there's nothing for this reset to clear." : "Resets don't cover the free trial.");
  }
  if (!wouldClear(row.kind, plan, user.id, now)) {
    throw new HttpError(400, "You haven't used any of the limits this reset clears yet. Keep it for when you need it.");
  }
  // A 5-hour reset can't help while the day or week is used up: keep it rather than waste it.
  const stillFull = usageWindows(user.id, plan, now).find((w) => !CLEARS[row.kind].includes(w.window) && w.limit > 0 && w.used >= w.limit);
  if (stillFull) {
    const name = { fiveHour: "5-hour", daily: "daily", weekly: "weekly", total: "trial" }[stillFull.window];
    throw new HttpError(400, `Your ${name} limit is used up too, so this reset wouldn't let you send more yet. Keep it for later.`);
  }
  // The update is the lock: two clicks can't use it twice.
  const used = db().prepare("UPDATE limit_resets SET used_at = ? WHERE id = ? AND used_at IS NULL").run(now, row.id);
  if (used.changes === 0) throw new HttpError(400, "That reset has already been used.");
  return myResets(user.id, plan, now);
}

/** Takes back a reset that hasn't been used (a refunded payment). Returns whether there was one to take. */
export function revokeUnusedReset(ref: string, now = Date.now()) {
  return db().prepare("UPDATE limit_resets SET expires_at = ? WHERE ref = ? AND used_at IS NULL AND expires_at > ?").run(now, ref, now).changes > 0;
}

/** Whether the reset a payment bought is still unused (so the payment can be refunded). */
export function resetUnused(ref: string, now = Date.now()) {
  return Boolean(db().prepare("SELECT 1 FROM limit_resets WHERE ref = ? AND used_at IS NULL AND expires_at > ?").get(ref, now));
}

/* ---------- shared codes ---------- */

interface CodeRow {
  id: string;
  code: string;
  kind: ResetKind;
  uses_allowed: number;
  note: string;
  active: number;
  created_by: string;
  created_at: number;
  used: number;
}

const CODE_SELECT = "SELECT c.*, (SELECT COUNT(*) FROM reset_code_uses u WHERE u.code_id = c.id) AS used FROM reset_codes c";

function toCode(row: CodeRow): ResetCode {
  return {
    id: row.id,
    code: row.code,
    kind: row.kind,
    usesAllowed: row.uses_allowed,
    used: row.used,
    note: row.note,
    active: row.active === 1,
    createdOn: formatDate(row.created_at),
  };
}

export function listResetCodes(): ResetCode[] {
  return (db().prepare(`${CODE_SELECT} ORDER BY c.created_at DESC`).all() as unknown as CodeRow[]).map(toCode);
}

export function addResetCode(admin: UserRow, input: { code: string; kind: ResetKind; usesAllowed: number; note: string }, now = Date.now()) {
  const code = input.code.toUpperCase().replace(/[^A-Z0-9-]/g, "");
  if (code.length < 4) throw new HttpError(400, "Make the code at least 4 letters or numbers.");
  if (db().prepare("SELECT 1 FROM reset_codes WHERE code = ?").get(code)) throw new HttpError(409, "That code already exists.");
  const uses = Math.round(input.usesAllowed);
  if (!Number.isFinite(uses) || uses < 1 || uses > 100_000) throw new HttpError(400, "Uses must be between 1 and 100,000.");
  const id = newId("rc");
  db()
    .prepare("INSERT INTO reset_codes (id, code, kind, uses_allowed, note, active, created_by, created_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)")
    .run(id, code, input.kind, uses, input.note, admin.name, now);
  return toCode(db().prepare(`${CODE_SELECT} WHERE c.id = ?`).get(id) as unknown as CodeRow);
}

export function setResetCodeActive(id: string, active: boolean) {
  db().prepare("UPDATE reset_codes SET active = ? WHERE id = ?").run(active ? 1 : 0, id);
}

/** Deletes a code. Resets already got from it stay. */
export function deleteResetCode(id: string) {
  db().prepare("DELETE FROM reset_code_uses WHERE code_id = ?").run(id);
  db().prepare("DELETE FROM reset_codes WHERE id = ?").run(id);
}

/** A student enters a shared code: they get its reset, once per code, while it has uses left. */
export function redeemResetCode(user: UserRow, plan: Plan, entered: string, now = Date.now()) {
  const code = entered.toUpperCase().replace(/[^A-Z0-9-]/g, "");
  const row = code ? (db().prepare(`${CODE_SELECT} WHERE c.code = ?`).get(code) as unknown as CodeRow | undefined) : undefined;
  if (!row) throw new HttpError(404, "That code isn't valid. Check the spelling and try again.");
  if (!row.active) throw new HttpError(400, "That code has been switched off.");
  if (db().prepare("SELECT 1 FROM reset_code_uses WHERE code_id = ? AND user_id = ?").get(row.id, user.id)) {
    throw new HttpError(400, "You've already used this code.");
  }
  if (!planResettable(plan, row.kind)) {
    throw new HttpError(400, row.kind === "fiveHour" ? "Your plan has no 5-hour limit, so this code wouldn't clear anything." : "Resets don't cover the free trial.");
  }
  const conn = db();
  conn.exec("BEGIN IMMEDIATE");
  try {
    const used = (conn.prepare("SELECT COUNT(*) AS n FROM reset_code_uses WHERE code_id = ?").get(row.id) as { n: number }).n;
    if (used >= row.uses_allowed) throw new HttpError(400, "That code has no uses left.");
    const resetId = grantReset(user.id, row.kind, "code", row.id, now);
    conn.prepare("INSERT INTO reset_code_uses (code_id, user_id, reset_id, created_at) VALUES (?, ?, ?, ?)").run(row.id, user.id, resetId, now);
    conn.exec("COMMIT");
  } catch (error) {
    conn.exec("ROLLBACK");
    throw error;
  }
  return { ...myResets(user.id, plan, now), message: `You got a ${RESET_NAMES[row.kind].toLowerCase()}. Use it within ${RESET_DAYS} days.` };
}
