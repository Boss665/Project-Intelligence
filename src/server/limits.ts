/**
 * How much of each plan limit a student has used, and the check that runs
 * before every AI request. See src/lib/limits.ts for how usage is counted.
 */
import { FIVE_HOURS_MS, LIMIT_WINDOWS, formatReset } from "@/lib/limits";
import type { LimitWindow, Plan, UsageWindow } from "@/lib/types";
import { HttpError } from "./auth";
import { db } from "./db";
import { aiBoostPercent } from "./points";
import { startOf } from "./time";

const DAY_MS = 24 * 60 * 60 * 1000;

interface UsagePoint {
  units: number;
  created_at: number;
  /** 1 for marking practice answers, which count on the weekly limit and a trial's total only. */
  marking: number;
}

/** Windows that marking doesn't count towards. */
const NOT_FOR_MARKING: LimitWindow[] = ["fiveHour", "daily"];

/**
 * When the student last cleared each window with a reset (see ./resets.ts):
 * a 5-hour reset clears the 5-hour window, a full one the 5-hour, daily and
 * weekly windows. 0 if never.
 */
function clearedAt(userId: string): Record<LimitWindow, number> {
  const rows = db()
    .prepare("SELECT kind, MAX(used_at) AS at FROM limit_resets WHERE user_id = ? AND used_at IS NOT NULL GROUP BY kind")
    .all(userId) as Array<{ kind: string; at: number }>;
  const at = (kind: string) => rows.find((r) => r.kind === kind)?.at ?? 0;
  const full = at("full");
  return { fiveHour: Math.max(full, at("fiveHour")), daily: full, weekly: full, total: 0 };
}

/** Where each window starts, now. */
function windowStarts(now: number): Record<LimitWindow, number> {
  const at = new Date(now);
  return { fiveHour: now - FIVE_HOURS_MS, daily: startOf("today", at), weekly: startOf("week", at), total: 0 };
}

/**
 * When a rolling window has room again: if over the limit, the moment enough
 * old usage has dropped out to get back under it; otherwise when the oldest
 * usage drops out.
 */
function rollingReset(points: UsagePoint[], used: number, limit: number) {
  if (points.length === 0) return null;
  if (limit <= 0 || used < limit) return points[0].created_at + FIVE_HOURS_MS;
  let left = used;
  for (const p of points) {
    left -= p.units;
    if (left < limit) return p.created_at + FIVE_HOURS_MS;
  }
  return points[points.length - 1].created_at + FIVE_HOURS_MS;
}

/** One student's usage against each of their plan's limits. */
export function usageWindows(userId: string, plan: Plan, now = Date.now()): UsageWindow[] {
  const natural = windowStarts(now);
  const cleared = clearedAt(userId);
  // A used reset moves a window's start up to when it was used.
  const starts = Object.fromEntries(LIMIT_WINDOWS.map(({ id }) => [id, Math.max(natural[id], cleared[id])])) as Record<LimitWindow, number>;
  // Read from the earliest window that has a limit (all usage if there's a total limit).
  const limited = LIMIT_WINDOWS.filter(({ id }) => id !== "total" || (plan.limits?.total ?? 0) > 0);
  const from = Math.min(...limited.map(({ id }) => starts[id]));
  const points = db()
    .prepare("SELECT units, created_at, marking FROM usage WHERE user_id = ? AND ok = 1 AND created_at >= ? ORDER BY created_at")
    .all(userId, from) as unknown as UsagePoint[];

  // AI boosts bought with points add a share of the daily limit (and of the 5-hour one) while they last.
  // The weekly limit gets the same extra units as the day, so it doesn't block a boost. Trial totals aren't boosted.
  const percent = aiBoostPercent(userId, now);
  const boostOf = (id: LimitWindow) => {
    const base = (w: LimitWindow) => Math.max(0, plan.limits?.[w] ?? 0);
    if (!percent || id === "total" || base(id) === 0) return 0;
    return Math.round(((id === "weekly" ? base("daily") || base("weekly") / 7 : base(id)) * percent) / 100);
  };

  return limited.map(({ id, label }) => {
    const inWindow = points.filter((p) => p.created_at >= starts[id] && !(p.marking && NOT_FOR_MARKING.includes(id)));
    const used = inWindow.reduce((sum, p) => sum + p.units, 0);
    const boost = boostOf(id);
    const limit = Math.max(0, plan.limits?.[id] ?? 0) + boost;
    let resetsAt: number | null;
    if (id === "fiveHour") resetsAt = rollingReset(inWindow, used, limit);
    else if (id === "total" || inWindow.length === 0) resetsAt = null;
    else resetsAt = natural[id] + (id === "daily" ? DAY_MS : 7 * DAY_MS);
    return { window: id, label, used: Math.round(used), limit, resetsAt, ...(boost ? { boost } : {}) };
  });
}

/**
 * Throws a friendly 429 if any of the student's limits is used up. Marking
 * (options.marking) is only held back by the weekly limit and a trial's total.
 */
export function checkLimits(userId: string, plan: Plan, options: { marking?: boolean } = {}) {
  const windows = usageWindows(userId, plan).filter((w) => !options.marking || !NOT_FOR_MARKING.includes(w.window));
  // Report the limit that frees up last, so the student isn't told to come back too early.
  const full = windows.filter((w) => w.limit > 0 && w.used >= w.limit);
  if (full.some((w) => w.window === "total")) {
    throw new HttpError(429, "You've used all of your free trial. Ask a parent to choose a plan on their Family page.");
  }
  const blocked = full.sort((a, b) => (b.resetsAt ?? 0) - (a.resetsAt ?? 0))[0];
  if (!blocked) return;
  const when = blocked.resetsAt ? formatReset(blocked.resetsAt) : "soon";
  const name = { fiveHour: "5-hour", daily: "daily", weekly: "weekly", total: "trial" }[blocked.window];
  throw new HttpError(429, `You've used your ${name} limit. You can send more ${when.startsWith("in ") ? when : `on ${when}`}.`);
}
