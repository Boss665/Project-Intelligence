/** Sign-in sessions: a random token in a cookie, stored hashed in the database. */
import { cleanProfile } from "@/lib/profile";
import type { PlanId, Role, StudentProfile } from "@/lib/types";
import { db } from "./db";
import { newToken, sha256 } from "./crypto";

export const SESSION_COOKIE = "sid";
const SESSION_DAYS = 30;
/**
 * Admin sign-ins last much less, so a laptop left signed in or a stolen
 * cookie doesn't hold the panel open for a month. ADMIN_SESSION_HOURS, 12 by default.
 */
function adminSessionHours() {
  const hours = Number(process.env.ADMIN_SESSION_HOURS);
  return Number.isFinite(hours) && hours > 0 ? Math.min(hours, SESSION_DAYS * 24) : 12;
}
/**
 * Devices one account can be signed in on at once; signing in on another
 * signs out the oldest. Makes sharing one account among many people (or
 * behind a script that resells it) a nuisance.
 */
const MAX_SESSIONS = 3;

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string
  ) {
    super(message);
  }
}

export interface UserRow {
  id: string;
  name: string;
  email: string;
  password_hash: string;
  role: Role;
  status: "waiting" | "active" | "suspended";
  plan_id: PlanId;
  region: string;
  level: string;
  /** JSON of the student's StudentProfile. */
  profile: string;
  /** The parent account this student is linked to, or "". */
  parent_id: string;
  /** When the free trial ends (epoch ms); 0 if it hasn't started. */
  trial_ends_at: number;
  /** When paid access ends (epoch ms); 0 if never paid. */
  paid_until: number;
  /** Code a parent enters to link to this student; made on first use. */
  link_code: string;
  /** The authenticator-app secret, encrypted; "" when two-step sign-in is off. */
  totp_secret: string;
  /** A secret being set up, encrypted, until the first code from the app confirms it. */
  totp_pending: string;
  /** The last 30-second step a code was used for, so no code works twice. */
  totp_last_step: number;
  /** The inbox the email really reaches (see ./signup-checks.ts), for spotting one person twice. */
  email_canonical: string;
  /** JSON list of reasons the admin might look twice at this sign-up. */
  signup_flags: string;
  created_at: number;
}

/** The student's saved profile, cleaned; an empty profile if none is saved or it can't be read. */
export function readProfile(user: Pick<UserRow, "profile">): StudentProfile {
  try {
    return cleanProfile(JSON.parse(user.profile || "{}"));
  } catch {
    return cleanProfile({});
  }
}

function readCookie(request: Request, name: string) {
  const header = request.headers.get("cookie") ?? "";
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key !== name) continue;
    try {
      return decodeURIComponent(rest.join("="));
    } catch {
      return null; // a mangled cookie is the same as none, not a server error
    }
  }
  return null;
}

function cookieHeader(value: string, maxAgeSeconds: number) {
  const secure = (process.env.COOKIE_SECURE ?? (process.env.NODE_ENV === "production" ? "true" : "false")) === "true";
  return `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secure ? "; Secure" : ""}`;
}

/** Starts a session and returns the Set-Cookie value. */
export function startSession(userId: string) {
  const token = newToken();
  const admin = (db().prepare("SELECT role FROM users WHERE id = ?").get(userId) as { role: string } | undefined)?.role === "admin";
  const lifetimeSeconds = Math.round(admin ? adminSessionHours() * 3600 : SESSION_DAYS * 86_400);
  const expires = Date.now() + lifetimeSeconds * 1000;
  db().prepare("DELETE FROM sessions WHERE expires_at < ?").run(Date.now());
  db().prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)").run(sha256(token), userId, expires);
  // Every session of one account lasts the same time, so the latest expiries are the newest sign-ins (rowid breaks ties).
  db()
    .prepare(
      "DELETE FROM sessions WHERE user_id = ? AND token_hash NOT IN (SELECT token_hash FROM sessions WHERE user_id = ? ORDER BY expires_at DESC, rowid DESC LIMIT ?)"
    )
    .run(userId, userId, MAX_SESSIONS);
  return cookieHeader(token, lifetimeSeconds);
}

/** Ends the session and returns a Set-Cookie value that clears the cookie. */
export function endSession(request: Request) {
  const token = readCookie(request, SESSION_COOKIE);
  if (token) db().prepare("DELETE FROM sessions WHERE token_hash = ?").run(sha256(token));
  return cookieHeader("", 0);
}

/** Signs the user out on every device but this one. */
export function endOtherSessions(request: Request, userId: string) {
  const token = readCookie(request, SESSION_COOKIE) ?? "";
  db().prepare("DELETE FROM sessions WHERE user_id = ? AND token_hash != ?").run(userId, sha256(token));
}

export function endAllSessions(userId: string) {
  db().prepare("DELETE FROM sessions WHERE user_id = ?").run(userId);
}

export function currentUser(request: Request): UserRow | null {
  const token = readCookie(request, SESSION_COOKIE);
  if (!token) return null;
  const row = db()
    .prepare(
      "SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?"
    )
    .get(sha256(token), Date.now()) as UserRow | undefined;
  return row ?? null;
}

/**
 * Whether the admin panel needs two-step sign-in. ADMIN_REQUIRE_2FA=1 or 0;
 * on by default in production, so the panel never sits behind a password alone.
 * The admin can still reach their own account to set it up.
 */
export function adminTwoFactorRequired() {
  const setting = process.env.ADMIN_REQUIRE_2FA?.trim();
  if (setting === "1" || setting === "true") return true;
  if (setting === "0" || setting === "false") return false;
  return process.env.NODE_ENV === "production";
}

/** active = any approved account; student = approved students and admins (not parents); parent = approved parents. */
export type Access = "public" | "signed-in" | "active" | "student" | "parent" | "admin";

/** Checks who is asking. Throws the right error if they aren't allowed. */
export function requireAccess(request: Request, access: Access): UserRow | null {
  if (access === "public") return currentUser(request);
  const user = currentUser(request);
  if (!user) throw new HttpError(401, "Please sign in.", "signed-out");
  if (access === "signed-in") return user;
  if (user.status === "waiting") throw new HttpError(403, "Your account is waiting for approval.", "waiting");
  if (user.status === "suspended") throw new HttpError(403, "Your account has been suspended.", "suspended");
  if (access === "admin" && user.role !== "admin") throw new HttpError(403, "This is for admins only.", "not-admin");
  if (access === "admin" && !user.totp_secret && adminTwoFactorRequired()) {
    throw new HttpError(403, "Turn on two-step sign-in to use the admin panel.", "admin-2fa-required");
  }
  if (access === "student" && user.role === "parent") throw new HttpError(403, "This is for students. Parents use the Family page.", "not-student");
  if (access === "parent" && user.role !== "parent") throw new HttpError(403, "This is for parent accounts.", "not-parent");
  return user;
}

/* ---------- slowing down password guessing ---------- */

const attempts = new Map<string, { count: number; resetAt: number }>();

/** Most sign-in keys remembered at once (each is about 100 bytes). */
const MAX_TRACKED = 50_000;

export function tooManyAttempts(key: string, max: number) {
  const now = Date.now();
  const entry = attempts.get(key);
  if (!entry || entry.resetAt < now) return false;
  return entry.count >= max;
}

export function recordAttempt(key: string, windowMs: number) {
  const now = Date.now();
  const entry = attempts.get(key);
  if (!entry || entry.resetAt < now) attempts.set(key, { count: 1, resetAt: now + windowMs });
  else entry.count += 1;
  if (attempts.size > 5000) for (const [k, v] of attempts) if (v.resetAt < now) attempts.delete(k);
  // Still too many (guesses spread over many addresses): drop the oldest, so memory stays bounded.
  for (const k of attempts.keys()) {
    if (attempts.size <= MAX_TRACKED) break;
    attempts.delete(k);
  }
}

/**
 * Counts one attempt now and says whether the key was already at its limit.
 * Call it before any await, so requests sent at the same time can't all pass
 * the check before any of them is counted.
 */
export function takeAttempt(key: string, max: number, windowMs: number) {
  if (tooManyAttempts(key, max)) return true;
  recordAttempt(key, windowMs);
  return false;
}

/** Gives back an attempt taken with takeAttempt, for one that succeeded. */
export function refundAttempt(key: string) {
  const entry = attempts.get(key);
  if (entry && entry.count > 0) entry.count -= 1;
}

export { clientIp } from "./client-ip";
