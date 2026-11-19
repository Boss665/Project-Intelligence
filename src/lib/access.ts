/** How a student's trial or paid access is described on screen. */
import type { AccessInfo } from "./types";

const DAY_MS = 86_400_000;

export function formatDay(ms: number) {
  return new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Singapore" });
}

/** "Free trial · 5 days left", "Paid until 16 Dec 2026", "Trial ended". */
export function accessLabel(access: AccessInfo, now = Date.now()) {
  if (access.kind === "staff") return "Not billed";
  if (access.kind === "ended") return "Ended";
  const until = access.until ?? now;
  if (access.kind === "trial") {
    const days = Math.max(0, Math.ceil((until - now) / DAY_MS));
    return days <= 1 ? "Free trial · ends today" : `Free trial · ${days} days left`;
  }
  return `Paid until ${formatDay(until)}`;
}

export function accessTone(access: AccessInfo): "good" | "warn" | "info" | "neutral" {
  if (access.kind === "paid") return "good";
  if (access.kind === "trial") return "info";
  if (access.kind === "ended") return "warn";
  return "neutral";
}
