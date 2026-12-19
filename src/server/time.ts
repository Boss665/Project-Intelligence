/** Dates and "today / this week / this month" in the app's time zone. */
import type { UsagePeriod } from "@/lib/types";

export const TIME_ZONE = process.env.APP_TIMEZONE || "Asia/Singapore";

const partsFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

/** How far the app's time zone is ahead of UTC at this moment, in milliseconds. */
function offsetMs(at: Date) {
  const p = Object.fromEntries(partsFormat.formatToParts(at).map((x) => [x.type, Number(x.value)]));
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(at.getTime() / 1000) * 1000;
}

/** Whether it's peak hours (PEAK_HOURS: weekday evenings) in the app's time zone. */
export function isPeakHour(at = Date.now(), hours: { start: number; end: number } = { start: 15, end: 22 }) {
  const local = new Date(at + offsetMs(new Date(at)));
  const day = local.getUTCDay();
  const hour = local.getUTCHours();
  return day >= 1 && day <= 5 && hour >= hours.start && hour < hours.end;
}

/** The moment the current day, week (Monday) or month began, as epoch milliseconds. */
export function startOf(period: UsagePeriod, at = new Date()) {
  const offset = offsetMs(at);
  const local = new Date(at.getTime() + offset);
  const y = local.getUTCFullYear();
  const m = local.getUTCMonth();
  const d = local.getUTCDate();
  if (period === "today") return Date.UTC(y, m, d) - offset;
  if (period === "week") return Date.UTC(y, m, d - ((local.getUTCDay() + 6) % 7)) - offset;
  return Date.UTC(y, m, 1) - offset;
}

export function formatDate(ms: number) {
  return new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: TIME_ZONE });
}

export function formatDateTime(ms: number) {
  return new Date(ms).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: TIME_ZONE,
  });
}

const dayFormat = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });

/** The calendar day in the app's time zone, like "2026-11-30". */
export function localDay(ms: number) {
  return dayFormat.format(new Date(ms));
}
