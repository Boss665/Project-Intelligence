/**
 * Plan usage limits, shared by the server and the screens.
 *
 * Usage is counted in usage units: every token a message uses (sent and
 * received) times the usage multiplier of the tier it ran on. With the
 * default multipliers, 1,000 Pro tokens use 6,000 units and 1,000 Lite
 * tokens use 1,000. Each plan has three limits on those units:
 *   - fiveHour: a rolling window of the last 5 hours
 *   - daily: since midnight in the app's time zone
 *   - weekly: since Monday 00:00 in the app's time zone
 *   - total: everything ever used; never resets (the free trial's limit)
 *
 * During peak hours (weekday evenings), usage on plans with a peak multiplier
 * counts that many times over, on top of the tier multiplier.
 */
import type { LimitWindow, TierId } from "./types";

export const LIMIT_WINDOWS: ReadonlyArray<{ id: LimitWindow; label: string; every: string }> = [
  { id: "fiveHour", label: "5-hour", every: "every 5 hours" },
  { id: "daily", label: "Today", every: "per day" },
  { id: "weekly", label: "This week", every: "per week" },
  { id: "total", label: "Trial total", every: "in total (never resets)" },
];

/** Busy hours, in the app's time zone: weekdays from 3pm to 10pm, when most homework happens. */
export const PEAK_HOURS = { start: 15, end: 22, label: "weekdays 3pm to 10pm" } as const;

/** A plan's peak-hour multiplier: 1 (none) unless set above 1. */
export function peakMultiplierOf(plan: { peakMultiplier?: number } | undefined) {
  const n = Number(plan?.peakMultiplier);
  return Number.isFinite(n) && n > 1 ? n : 1;
}

/** Length of the rolling window, in milliseconds. */
export const FIVE_HOURS_MS = 5 * 60 * 60 * 1000;

/** The multipliers the app ships with; the admin can change them in AI tiers. */
export const DEFAULT_MULTIPLIERS: Record<TierId, string> = { lite: "1", standard: "3", pro: "6" };

/** A tier's multiplier as a number, falling back to 1 for anything unreadable. */
export function multiplierOf(value: string | undefined) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 1;
}

/** "12,500", "450k", "1.2M": short enough for a usage line. */
export function formatUnits(n: number) {
  if (n >= 1_000_000) return `${trim(n / 1_000_000)}M`;
  if (n >= 10_000) return `${trim(n / 1_000)}k`;
  return Math.round(n).toLocaleString("en-SG");
}

function trim(n: number) {
  return (Math.round(n * 10) / 10).toString();
}

/** "in 2 h 10 min", "in 25 min", "Mon 9:00 am": when a limit frees up. */
export function formatReset(resetsAt: number, now = Date.now()) {
  const mins = Math.max(1, Math.ceil((resetsAt - now) / 60_000));
  if (mins < 60) return `in ${mins} min`;
  if (mins < 24 * 60) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m ? `in ${h} h ${m} min` : `in ${h} h`;
  }
  return new Date(resetsAt).toLocaleString("en-SG", {
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Singapore",
  });
}

/** Saved Chat conversations are kept this many days after their last message. */
export const CHAT_KEEP_DAYS = 7;

/** Most saved Chat conversations at once when a plan doesn't say. */
export const DEFAULT_OPEN_CHATS = 3;

/** A plan's cap on saved Chat conversations. */
export function openChatsOf(plan: { openChats?: number } | undefined) {
  const n = plan?.openChats;
  return typeof n === "number" && Number.isFinite(n) && n >= 1 ? Math.floor(n) : DEFAULT_OPEN_CHATS;
}
