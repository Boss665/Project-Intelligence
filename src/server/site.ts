/** The main website's saved things: the admin's announcements and the Study waitlist. */
import type { Announcement, AnnouncementKind, Announcements, WaitlistEntry } from "@/lib/types";
import { db, getSetting, setSetting, together } from "./db";
import { EMAIL } from "./signup-checks";
import { HttpError } from "./auth";
import { newId } from "./crypto";
import { formatDate } from "./time";

export const MAX_ANNOUNCEMENT_CHARS = 200;

export function announcements(): Announcements {
  return getSetting<Announcements | undefined>("announcements") ?? { maintenance: { on: false, message: "" }, launch: { on: false, message: "" } };
}

/**
 * Changes only the announcements sent, and refuses one that changed since the
 * edit began (`was`), so an old tab can't bring back a notice taken down since.
 */
export function saveAnnouncements(input: Record<string, unknown>): Announcements {
  return together(() => {
    const current = announcements();
    const clean = (kind: AnnouncementKind) => {
      if (input[kind] === undefined) return current[kind];
      const value = (input[kind] ?? {}) as { on?: unknown; message?: unknown; was?: Partial<Announcement> };
      if (value.was?.on !== current[kind].on || value.was?.message !== current[kind].message) {
        throw new HttpError(409, `The ${kind} announcement was changed in another tab. Reload the page, then make your change again.`);
      }
      const message = typeof value.message === "string" ? value.message.trim() : "";
      const on = value.on === true;
      if (message.length > MAX_ANNOUNCEMENT_CHARS) throw new HttpError(400, `Keep each announcement to ${MAX_ANNOUNCEMENT_CHARS} characters.`);
      if (on && !message) throw new HttpError(400, "Write a message before showing an announcement.");
      return { on, message };
    };
    const saved = { maintenance: clean("maintenance"), launch: clean("launch") };
    setSetting("announcements", saved);
    return saved;
  });
}

/** Adding an address twice is quietly fine, so the form doesn't tell anyone who is already on the list. */
export function joinWaitlist(input: unknown) {
  const email = typeof input === "string" ? input.trim().toLowerCase() : "";
  if (email.length > 254 || !EMAIL.test(email)) throw new HttpError(400, "Enter a valid email address.");
  db().prepare("INSERT INTO waitlist (id, email, created_at) VALUES (?, ?, ?) ON CONFLICT(email) DO NOTHING").run(newId("w"), email, Date.now());
}

export function waitlist(): WaitlistEntry[] {
  const rows = db().prepare("SELECT id, email, created_at FROM waitlist ORDER BY created_at DESC").all() as Array<{ id: string; email: string; created_at: number }>;
  return rows.map((row) => ({ id: row.id, email: row.email, joinedAt: formatDate(row.created_at) }));
}

/** By ID, not email: the access log records the address of each admin request, and must not keep the person's email. */
export function removeFromWaitlist(id: string) {
  db().prepare("DELETE FROM waitlist WHERE id = ?").run(id);
}
