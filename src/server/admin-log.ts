/**
 * A record of admin sign-ins and every change made in the admin panel, and an
 * email to the admin when they sign in from an address not seen before.
 * Kept for 180 days.
 */
import type { AdminLogEntry } from "@/lib/types";
import { db } from "./db";
import { sendMail } from "./mail";
import { formatDateTime } from "./time";

const KEEP_MS = 180 * 86_400_000;

export function logAdmin(userId: string, ip: string, action: string, now = Date.now()) {
  db().prepare("INSERT INTO admin_log (user_id, ip, action, created_at) VALUES (?, ?, ?, ?)").run(userId, ip, action.slice(0, 200), now);
}

/**
 * Records an admin sign-in. From an address this admin hasn't signed in from
 * before (and not their very first sign-in), emails them, so a stolen
 * password or cookie used elsewhere shows up straight away.
 */
export function adminSignedIn(user: { id: string; email: string }, ip: string, how: string, now = Date.now()) {
  db().prepare("DELETE FROM admin_log WHERE created_at < ?").run(now - KEEP_MS);
  const signIns = "action LIKE 'sign-in%'";
  const before = db().prepare(`SELECT 1 FROM admin_log WHERE user_id = ? AND ${signIns} LIMIT 1`).get(user.id);
  const known = db().prepare(`SELECT 1 FROM admin_log WHERE user_id = ? AND ip = ? AND ${signIns} LIMIT 1`).get(user.id, ip);
  logAdmin(user.id, ip, `sign-in (${how})`, now);
  if (!before || known) return false;
  console.warn(`[admin] Sign-in from a new address: ${ip}`);
  const when = formatDateTime(now);
  sendMail(
    user.email,
    "New sign-in to the Nightfall admin panel",
    `The admin panel was signed in to from an address it hasn't seen before:\n\n` +
      `Address: ${ip}\nWhen: ${when}\nHow: ${how}\n\n` +
      `If that was you, there's nothing to do. If it wasn't, change ADMIN_PASSWORD on the server and restart it ` +
      `(that signs everyone out), and check the access log in the admin panel.\n`
  ).catch((e) => console.error("[mail] Couldn't send:", e instanceof Error ? e.message : e));
  return true;
}

/** The newest entries first, for the admin panel's access log. */
export function adminLog(limit = 300): AdminLogEntry[] {
  const rows = db()
    .prepare("SELECT l.id, l.ip, l.action, l.created_at, u.email FROM admin_log l LEFT JOIN users u ON u.id = l.user_id ORDER BY l.id DESC LIMIT ?")
    .all(limit) as Array<{ id: number; ip: string; action: string; created_at: number; email: string | null }>;
  return rows.map((r) => ({ id: r.id, ip: r.ip, action: r.action, who: r.email ?? "Removed account", at: formatDateTime(r.created_at) }));
}
