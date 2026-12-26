/** The main website's saved things: the admin's announcements and the Study waitlist. */
import type { Announcements, WaitlistEntry } from "@/lib/types";
import { db, getSetting, setSetting } from "./db";
import { EMAIL } from "./signup-checks";
import { HttpError } from "./auth";
import { formatDate } from "./time";

export const MAX_ANNOUNCEMENT_CHARS = 200;

export function announcements(): Announcements {
  return getSetting<Announcements | undefined>("announcements") ?? { maintenance: { on: false, message: "" }, launch: { on: false, message: "" } };
}

export function saveAnnouncements(input: Record<string, unknown>): Announcements {
  const clean = (kind: keyof Announcements) => {
    const value = (input[kind] ?? {}) as { on?: unknown; message?: unknown };
    const message = typeof value.message === "string" ? value.message.trim() : "";
    const on = value.on === true;
    if (message.length > MAX_ANNOUNCEMENT_CHARS) throw new HttpError(400, `Keep each announcement to ${MAX_ANNOUNCEMENT_CHARS} characters.`);
    if (on && !message) throw new HttpError(400, "Write a message before showing an announcement.");
    return { on, message };
  };
  const saved = { maintenance: clean("maintenance"), launch: clean("launch") };
  setSetting("announcements", saved);
  return saved;
}

/** Adding an address twice is quietly fine, so the form doesn't tell anyone who is already on the list. */
export function joinWaitlist(input: unknown) {
  const email = typeof input === "string" ? input.trim().toLowerCase() : "";
  if (email.length > 254 || !EMAIL.test(email)) throw new HttpError(400, "Enter a valid email address.");
  db().prepare("INSERT OR IGNORE INTO waitlist (email, created_at) VALUES (?, ?)").run(email, Date.now());
}

export function waitlist(): WaitlistEntry[] {
  const rows = db().prepare("SELECT email, created_at FROM waitlist ORDER BY created_at DESC").all() as Array<{ email: string; created_at: number }>;
  return rows.map((row) => ({ email: row.email, joinedAt: formatDate(row.created_at) }));
}

export function removeFromWaitlist(email: string) {
  db().prepare("DELETE FROM waitlist WHERE email = ?").run(email);
}
