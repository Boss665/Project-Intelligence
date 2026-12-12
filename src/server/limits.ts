/**
 * How much of each plan limit a student has used, and the check that runs
 * before every AI request. See src/lib/limits.ts for how usage is counted.
 */
import { FIVE_HOURS_MS, LIMIT_WINDOWS, PEAK_HOURS, formatReset } from "@/lib/limits";
import type { LimitWindow, Plan, UsageWindow } from "@/lib/types";
import { HttpError } from "./auth";
import { db } from "./db";
import { aiBoostPercent } from "./points";
import { startOf } from "./time";

const DAY_MS = 24 * 60 * 60 * 1000;

interface UsagePoint {
  units: number;
  created_at: number;
}

const HOUR_MS = 60 * 60 * 1000;

/** Today's peak hours, or null outside them. */
function peakNow(now: number) {
  const midnight = startOf("today", new Date(now));
  const start = midnight + PEAK_HOURS.start * HOUR_MS;
  const end = midnight + PEAK_HOURS.end * HOUR_MS;
  return now >= start && now < end ? { start, end } : null;
}

/** Where each window starts, now. */
function windowStarts(now: number): Record<LimitWindow, number> {
  const at = new Date(now);
  return { fiveHour: now - FIVE_HOURS_MS, daily: startOf("today", at), weekly: startOf("week", at), total: 0, peak: peakNow(now)?.start ?? now };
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
  const starts = windowStarts(now);
  // Read from the earliest window that has a limit (all usage if there's a total limit).
  // The peak limit only applies during peak hours, and only on plans that have one.
  const peak = peakNow(now);
  const limited = LIMIT_WINDOWS.filter(({ id }) =>
    id === "total" ? (plan.limits?.total ?? 0) > 0 : id === "peak" ? peak !== null && (plan.limits?.peak ?? 0) > 0 : true
  );
  const from = Math.min(...limited.map(({ id }) => starts[id]));
  const points = db()
    .prepare("SELECT units, created_at FROM usage WHERE user_id = ? AND ok = 1 AND created_at >= ? ORDER BY created_at")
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
    const inWindow = points.filter((p) => p.created_at >= starts[id]);
    const used = inWindow.reduce((sum, p) => sum + p.units, 0);
    const boost = boostOf(id);
    const limit = Math.max(0, plan.limits?.[id] ?? 0) + boost;
    let resetsAt: number | null;
    if (id === "fiveHour") resetsAt = rollingReset(inWindow, used, limit);
    else if (id === "peak") resetsAt = peak?.end ?? null;
    else if (id === "total" || inWindow.length === 0) resetsAt = null;
    else resetsAt = starts[id] + (id === "daily" ? DAY_MS : 7 * DAY_MS);
    return { window: id, label, used: Math.round(used), limit, resetsAt, ...(boost ? { boost } : {}) };
  });
}

/** Throws a friendly 429 if any of the student's limits is used up. */
export function checkLimits(userId: string, plan: Plan) {
  const windows = usageWindows(userId, plan);
  // Report the limit that frees up last, so the student isn't told to come back too early.
  const full = windows.filter((w) => w.limit > 0 && w.used >= w.limit);
  if (full.some((w) => w.window === "total")) {
    throw new HttpError(429, "You've used all of your free trial. Ask a parent to choose a plan on their Family page.");
  }
  const blocked = full.sort((a, b) => (b.resetsAt ?? 0) - (a.resetsAt ?? 0))[0];
  if (!blocked) return;
  const when = blocked.resetsAt ? formatReset(blocked.resetsAt) : "soon";
  const name = { fiveHour: "5-hour", daily: "daily", weekly: "weekly", total: "trial", peak: "peak-hour" }[blocked.window];
  throw new HttpError(429, `You've used your ${name} limit. You can send more ${when.startsWith("in ") ? when : `on ${when}`}.`);
}
