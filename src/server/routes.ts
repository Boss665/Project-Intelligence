/**
 * Every /api address the app answers, in one table at the bottom of this file.
 * Each entry names who may call it: anyone ("public"), anyone signed in,
 * an approved account ("active"), or an admin.
 */
import { readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { ACCESS_EMAIL, APP_NAME, LEVELS, MAX_SYLLABUS_DOCS, MAX_UPLOAD_MB, QUESTION_FILE_TYPES, REGIONS, UPLOAD_FILE_TYPES, levelOpen, paymentsOpen, signupOpen } from "@/lib/config";
import { CHAT_KEEP_DAYS, openChatsOf } from "@/lib/limits";
import { BUILT_IN_PLANS, CONTRIBUTOR_PLAN, planIncludes } from "@/lib/products";
import { PROMPT_BLOCKS } from "@/lib/prompts";
import { cleanProfile } from "@/lib/profile";
import { cleanQuestion, normaliseWorksheet } from "@/lib/worksheet";
import type {
  BillingSettings,
  Subscription,
  Card,
  ChatList,
  ChatMessage,
  CurrentUser,
  Effort,
  FamilyChild,
  FamilyOverview,
  GatewaySettings,
  WriterSettings,
  HelpLevel,
  ParentAccount,
  PendingRequest,
  Plan,
  PromoCode,
  PromptBlock,
  PromptVersion,
  Product,
  ProductUsageRow,
  QuestionMix,
  Provider,
  ResetKind,
  ProviderDraft,
  SpendSettings,
  Student,
  StudySet,
  SyllabusDoc,
  TierId,
  TierSettings,
  TutoringSession,
  UsagePeriod,
  UsageSummary,
  Worksheet,
} from "@/lib/types";
import { renderSVG } from "uqr";
import { RateLimited, rateLimit, type RateBucket } from "./rate-limit";
import { checkHuman } from "./turnstile";
import { apiBase, generate, parseJsonReply, planOf, testEndpoint, WRITER_DEFAULT_TOKENS } from "./ai";
import {
  accessOf,
  addPaidDays,
  billing,
  DEFAULT_BILLING,
  linkCodeFor,
  listPayments,
  newReference,
  discounted,
  type PaymentRow,
  priceCents,
  settlePayment,
  startTrial,
  unusedPromo,
} from "./billing";
import { usageWindows } from "./limits";
import {
  type Access,
  adminTwoFactorRequired,
  clientIp,
  endAllSessions,
  endOtherSessions,
  endSession,
  HttpError,
  readProfile,
  recordAttempt,
  refundAttempt,
  takeAttempt,
  requireAccess,
  startSession,
  tooManyAttempts,
  type UserRow,
} from "./auth";
import { decrypt, encrypt, hashPassword, newId, newToken, sha256, verifyPassword } from "./crypto";
import { appOrigin, chatOrigin, resetEmail, sendMail, worldOrigin } from "./mail";
import { db, deleteItem, FILES_DIR, getItem, getSetting, listItems, saveItem, setSetting, together, type StoredGateway, type StoredWriter } from "./db";
import { extractText } from "./extract";
import * as bank from "./question-bank";
import * as prune from "./question-prune";
import * as reports from "./question-reports";
import * as templates from "./templates";
import * as papers from "./papers";
import * as practice from "./practice";
import * as points from "./points";
import { shopItem } from "@/lib/shop";
import {
  RESET_KINDS,
  addResetCode,
  deleteResetCode,
  fullResetCount,
  grantReset,
  listResetCodes,
  myResets,
  planResettable,
  redeemResetCode,
  setResetCodeActive,
  useReset,
} from "./resets";
import { QUESTION_TYPES_LINE, wordProblemRules } from "./question-rules";
import * as games from "./games";
import * as relax from "./relax";
import * as stories from "./stories";
import * as worlds from "./worlds";
import { fileName, worksheetDocx, worksheetPdf } from "./worksheet-export";
import { formatDate, formatDateTime, startOf } from "./time";
import { checkTotp, newTotpSecret, totpUri } from "./totp";
import { adminLog, adminSignedIn, logAdmin } from "./admin-log";
import { adminIpAllowed } from "./client-ip";
import { canonicalEmail, signupFlags } from "./signup-checks";
import { cardPortal, checkPayment, handleWebhook, openCheckout, setRenewal, stopCharges, stripeReady, type SubscriptionRow } from "./stripe";
import { sgd } from "@/lib/refunds";
import { decideRefund, refundOffers, requestRefund } from "./refunds";

interface Ctx {
  request: Request;
  url: URL;
  user: UserRow;
  params: Record<string, string>;
}
type Handler = (ctx: Ctx) => unknown | Promise<unknown>;

const TIER_IDS: TierId[] = ["lite", "standard", "pro"];
const BLOCKS: PromptBlock[] = PROMPT_BLOCKS;

/** The id of a saved plan, or a 400. */
function planId(value: unknown, message = "Unknown plan.") {
  return oneOf(value, getSetting<Plan[]>("plans").map((p) => p.id), message);
}

const COMING_SOON_LEVEL = "Secondary and JC are coming soon. For now, pick a Primary level.";

/** Throws while payments are closed (the test launch). */
function checkPaymentsOpen() {
  if (!paymentsOpen()) throw new HttpError(403, "Payments aren't available yet during the test launch.", "payments-closed");
}

/** Plans given as free trials, which nobody buys. */
function isTrialPlan(id: string) {
  const settings = billing();
  return id === "trial" || id === settings.trialPlan || id === settings.chatTrialPlan;
}

/* ---------- small helpers ---------- */

async function body(request: Request): Promise<Record<string, unknown>> {
  try {
    const data = await request.json();
    if (data && typeof data === "object" && !Array.isArray(data)) return data as Record<string, unknown>;
  } catch {
    /* fall through */
  }
  throw new HttpError(400, "That request couldn't be read.");
}

function text(value: unknown, max = 500) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

/** A plan usage limit: a whole number of usage units, 0 for no limit. */
function limit(value: unknown) {
  return Math.max(0, Math.min(1_000_000_000_000, Math.round(Number(value) || 0)));
}

/** A tier's usage multiplier, kept as text like the prices. */
function multiplier(value: unknown, fallback: string) {
  const n = Number(typeof value === "string" ? value.trim() : value);
  if (value === "" || value === undefined) return fallback || "1";
  if (!Number.isFinite(n) || n <= 0 || n > 1000) throw new HttpError(400, "Usage multipliers must be a number above 0, like 1, 2 or 3.5.");
  return String(n);
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], message: string): T {
  if (typeof value === "string" && (allowed as readonly string[]).includes(value)) return value as T;
  throw new HttpError(400, message);
}

function last4(key: string) {
  return key.trim().slice(-4);
}

function httpUrl(value: string) {
  if (!value) return "";
  try {
    const url = new URL(value);
    if (url.protocol === "http:" || url.protocol === "https:") return value;
  } catch {
    /* fall through */
  }
  throw new HttpError(400, "Addresses must start with http:// or https://");
}

function sizeLabel(bytes: number) {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function parentNameOf(user: UserRow) {
  if (!user.parent_id) return "";
  const parent = db().prepare("SELECT name FROM users WHERE id = ? AND role = 'parent'").get(user.parent_id) as { name: string } | undefined;
  return parent?.name ?? "";
}

function toCurrentUser(user: UserRow): CurrentUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    planId: user.plan_id,
    region: user.region || REGIONS[0],
    level: user.level,
    role: user.role,
    profile: readProfile(user),
    access: accessOf(user),
    linkCode: linkCodeFor(user),
    parentName: parentNameOf(user),
    twoFactor: Boolean(user.totp_secret),
    ...(user.role === "admin" ? { twoFactorRequired: adminTwoFactorRequired() } : {}),
  };
}

function withCookie(data: unknown, cookie: string) {
  return Response.json(data, { headers: { "set-cookie": cookie } });
}

/* ---------- accounts ---------- */

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const WINDOW = 15 * 60_000;

const signUp: Handler = async ({ request }) => {
  if (!signupOpen()) throw new HttpError(403, `Sign-ups are closed during the test launch. Email ${ACCESS_EMAIL} to ask for access.`, "signup-closed");
  const input = await body(request);
  const name = text(input.name, 80);
  const email = text(input.email, 200).toLowerCase();
  const password = typeof input.password === "string" ? input.password : "";
  if (!name) throw new HttpError(400, "Enter your name.");
  if (!EMAIL.test(email)) throw new HttpError(400, "Enter a valid email address.");
  if (password.length < 8 || password.length > 200) throw new HttpError(400, "Use a password of at least 8 characters.");
  // Sign-ups on the Chat site are chat members: no school level, and they pay for themselves.
  const role = input.accountType === "parent" ? "parent" : input.accountType === "member" ? "member" : "student";
  const level = role === "student" ? text(input.level, 60) : "";
  if (role === "student" && !LEVELS.includes(level)) throw new HttpError(400, "Pick your school level.");
  if (role === "student" && !levelOpen(level)) throw new HttpError(400, COMING_SOON_LEVEL);

  const ipKey = `signup:${clientIp(request)}`;
  // Counted before the await, so a burst can't all pass. A 409 counts too, so
  // this can't be used to check many addresses for accounts.
  if (takeAttempt(ipKey, 5, 60 * 60_000)) throw new HttpError(429, "Too many sign-ups from here. Try again in an hour.");
  await checkHuman(input.turnstileToken, "signup", clientIp(request));
  // Signs of one person making many accounts, shown to the admin beside the request.
  const canonical = canonicalEmail(email);
  const twin = db().prepare("SELECT email FROM users WHERE email_canonical = ? AND email != ? LIMIT 1").get(canonical, email) as
    | { email: string }
    | undefined;
  const flags = await signupFlags(email, twin?.email ?? null);
  const waiting = db().prepare("SELECT COUNT(*) AS n FROM users WHERE status = 'waiting'").get() as { n: number };
  if (waiting.n >= 500) throw new HttpError(503, "Sign-ups are paused for now. Please try again later.");
  if (db().prepare("SELECT 1 FROM users WHERE email = ?").get(email)) {
    throw new HttpError(409, "An account with this email already exists. Sign in instead.");
  }

  const id = newId("u");
  db()
    .prepare(
      "INSERT INTO users (id, name, email, email_canonical, signup_flags, password_hash, role, status, plan_id, region, level, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'waiting', 'studylite', ?, ?, ?)"
    )
    .run(id, name, email, canonical, JSON.stringify(flags), hashPassword(password), role, REGIONS[0], level, Date.now());
  return withCookie({ role, status: "waiting" }, startSession(id));
};

/** Checked when the email has no account, so a wrong email takes as long as a wrong password. */
const DUMMY_HASH = hashPassword("no-account-timing-placeholder");
/** Credential attempts from any address, after the human check. */
const CREDENTIAL_ATTEMPTS_PER_EMAIL = 24;
/** Wrong two-step codes allowed per account per window, whichever addresses they come from. */
const TOTP_FAILS_PER_ACCOUNT = 10;

/** How long the code step of a sign-in stays open once the password was right. */
const CODE_STEP_MS = 5 * 60_000;
/** Wrong codes on one code step before the sign-in has to start again. */
const CODE_STEP_TRIES = 5;
/**
 * Sign-ins whose password was right, waiting for the authenticator code, by
 * the hash of the ticket the browser holds. The code step needs no second
 * password or robot check, so the code box can come up as a step of its own.
 * shortcut: in memory, per process, like the rate limits; a restart only
 * means signing in again.
 */
const awaitingCode = new Map<string, { userId: string; ip: string; expires: number; tries: number }>();

/** Opens the code step for a user whose password was right; returns the ticket for the browser. */
function openCodeStep(userId: string, ip: string) {
  const now = Date.now();
  for (const [k, v] of awaitingCode) if (v.expires <= now) awaitingCode.delete(k);
  const ticket = newToken();
  awaitingCode.set(sha256(ticket), { userId, ip, expires: now + CODE_STEP_MS, tries: 0 });
  return ticket;
}

/** Checks an authenticator code for a sign-in; throws if it's wrong or too many were. */
function checkSignInCode(user: UserRow, code: string) {
  // Per account as well as per address, so spreading guesses over many addresses doesn't help.
  const accountKey = `totp-login:${user.id}`;
  if (tooManyAttempts(accountKey, TOTP_FAILS_PER_ACCOUNT)) throw new HttpError(429, "Too many wrong codes. Wait 15 minutes and try again.");
  const step = checkTotp(decrypt(user.totp_secret), code, user.totp_last_step);
  if (step === null) {
    recordAttempt(accountKey, WINDOW);
    throw new HttpError(401, "That code isn't right. Try the newest code in your app.", "totp");
  }
  db().prepare("UPDATE users SET totp_last_step = ? WHERE id = ?").run(step, user.id);
}

function signedIn(user: UserRow, ip: string, how: string) {
  if (user.role === "admin") adminSignedIn(user, ip, how);
  return withCookie({ role: user.role, status: user.status }, startSession(user.id));
}

const signIn: Handler = async ({ request }) => {
  const input = await body(request);
  const email = text(input.email, 200).toLowerCase();
  const password = typeof input.password === "string" ? input.password : "";
  const ip = clientIp(request);
  const key = `login:${ip}:${email}`;
  // Counted before the await, so requests sent at once can't all pass; given back on success.
  if (takeAttempt(key, 8, WINDOW)) throw new HttpError(429, "Too many tries. Wait 15 minutes and try again.");
  await checkHuman(input.turnstileToken, "login", ip);
  const emailKey = `login-email:${email}`;
  if (takeAttempt(emailKey, CREDENTIAL_ATTEMPTS_PER_EMAIL, WINDOW)) {
    throw new HttpError(429, "Too many tries. Wait 15 minutes and try again.");
  }
  const user = db().prepare("SELECT * FROM users WHERE email = ?").get(email) as UserRow | undefined;
  // From outside ADMIN_ALLOWED_IPS the admin account answers like a wrong password, so it doesn't confirm itself.
  const blocked = user?.role === "admin" && !adminIpAllowed(ip);

  // The admin's backup sign-in, for a lost password or phone: the backup code instead of password and app code.
  if (input.backupCode !== undefined) {
    // Checked first, so the time taken doesn't depend on whether the email exists.
    const codeOk = backupCodeMatches(input.backupCode);
    if (!user || user.role !== "admin" || blocked || !codeOk) throw new HttpError(401, "That email or backup code isn't right.");
    refundAttempt(emailKey);
    refundAttempt(key);
    adminSignedIn(user, ip, "backup code");
    return withCookie({ role: user.role, status: user.status }, startSession(user.id));
  }

  const passwordOk = verifyPassword(password, user?.password_hash ?? DUMMY_HASH);
  if (!user || blocked || !passwordOk) throw new HttpError(401, "That email or password isn't right.");
  refundAttempt(emailKey); // Wrong authenticator codes are tracked separately below.
  if (user.totp_secret) {
    refundAttempt(key); // the password was right; asking for the code isn't a failed try
    // Only now, with the password right, is the code asked for, so the form can't tell anyone which accounts have one.
    if (!input.totpCode) return { needsCode: true, ticket: openCodeStep(user.id, ip) };
    checkSignInCode(user, typeof input.totpCode === "string" ? input.totpCode : "");
  }
  refundAttempt(key);
  return signedIn(user, ip, user.totp_secret ? "password and app code" : "password only");
};

/** The code step of a sign-in: the ticket from a right password, and the authenticator code. */
const signInCode: Handler = async ({ request }) => {
  const input = await body(request);
  const ip = clientIp(request);
  if (takeAttempt(`login-code:${ip}`, 30, WINDOW)) throw new HttpError(429, "Too many tries. Wait 15 minutes and try again.");
  const hash = sha256(text(input.ticket, 100));
  const waiting = awaitingCode.get(hash);
  const again = new HttpError(401, "That sign-in timed out. Enter your password again.", "code-expired");
  // Bound to the address the password came from, so a ticket that leaks can't be used elsewhere.
  if (!waiting || waiting.ip !== ip) throw again;
  if (waiting.expires <= Date.now()) {
    awaitingCode.delete(hash);
    throw again;
  }
  const user = db().prepare("SELECT * FROM users WHERE id = ?").get(waiting.userId) as UserRow | undefined;
  if (!user || !user.totp_secret || (user.role === "admin" && !adminIpAllowed(ip))) {
    awaitingCode.delete(hash);
    throw again;
  }
  try {
    checkSignInCode(user, text(input.totpCode, 20));
  } catch (error) {
    if (++waiting.tries >= CODE_STEP_TRIES) awaitingCode.delete(hash);
    throw error;
  }
  awaitingCode.delete(hash);
  refundAttempt(`login-code:${ip}`);
  return signedIn(user, ip, "password and app code");
};

/* ---------- forgotten password, by email ---------- */

const RESET_MINUTES = 60;

/**
 * Emails a reset link. The answer is the same whether or not the address has
 * an account, so this can't be used to find out who is signed up. The admin
 * is left out: its password comes from ADMIN_PASSWORD (and the backup code),
 * which the server would put back on its next start.
 */
const forgotPassword: Handler = async ({ request }) => {
  const input = await body(request);
  const email = text(input.email, 200).toLowerCase();
  const ip = clientIp(request);
  if (!EMAIL.test(email)) throw new HttpError(400, "Enter a valid email address.");
  const ipKey = `forgot:${ip}`;
  const emailKey = `forgot-email:${email}`;
  // Limit the work sent to Turnstile per address, even for rejected requests.
  if (takeAttempt(ipKey, 10, 60 * 60_000)) {
    throw new HttpError(429, "Too many reset emails. Try again in an hour.");
  }
  await checkHuman(input.turnstileToken, "forgot", ip);
  // Only verified requests spend the email quota. Reserve a slot before sending.
  if (takeAttempt(emailKey, 3, 60 * 60_000)) {
    throw new HttpError(429, "Too many reset emails. Try again in an hour.");
  }

  const user = db().prepare("SELECT * FROM users WHERE email = ?").get(email) as UserRow | undefined;
  if (user && user.role !== "admin") {
    const token = newToken();
    db().prepare("DELETE FROM password_resets WHERE user_id = ? OR expires_at < ?").run(user.id, Date.now());
    db()
      .prepare("INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES (?, ?, ?)")
      .run(sha256(token), user.id, Date.now() + RESET_MINUTES * 60_000);
    // The link opens on the site the form was sent from, so it matches the site the person uses.
    const site = input.site === "chat" || input.site === "world" ? input.site : "study";
    const origin = { study: appOrigin, chat: chatOrigin, world: worldOrigin }[site]();
    const mail = resetEmail(user.name, `${origin}/reset?token=${token}`, site);
    // Not awaited: how long this takes mustn't tell anyone whether the address has an account.
    sendMail(user.email, mail.subject, mail.text).catch((e) => console.error("[mail] Couldn't send:", e instanceof Error ? e.message : e));
  }
  return { ok: true };
};

const resetPassword: Handler = async ({ request }) => {
  const input = await body(request);
  const password = typeof input.password === "string" ? input.password : "";
  if (password.length < 8 || password.length > 200) throw new HttpError(400, "Use a password of at least 8 characters.");
  const key = `reset:${clientIp(request)}`;
  if (tooManyAttempts(key, 10)) throw new HttpError(429, "Too many tries. Wait 15 minutes and try again.");
  const hash = sha256(typeof input.token === "string" ? input.token.slice(0, 200) : "");
  const row = db().prepare("SELECT user_id FROM password_resets WHERE token_hash = ? AND expires_at > ?").get(hash, Date.now()) as
    | { user_id: string }
    | undefined;
  if (!row) {
    recordAttempt(key, WINDOW);
    throw new HttpError(400, "This reset link has expired or was already used. Ask for a new one.", "reset-expired");
  }
  db().prepare("UPDATE users SET password_hash = ? WHERE id = ? AND role != 'admin'").run(hashPassword(password), row.user_id);
  db().prepare("DELETE FROM password_resets WHERE user_id = ?").run(row.user_id);
  // Whoever held the old password is signed out everywhere.
  endAllSessions(row.user_id);
  return { ok: true };
};

/**
 * The admin's backup code: its hash is ADMIN_BACKUP_HASH in the server's
 * settings (DEPLOY.md shows how to make one). It isn't in the database, so
 * nobody can change it from the web, not even a signed-in admin.
 */
function backupCodeMatches(code: unknown) {
  const hash = process.env.ADMIN_BACKUP_HASH?.trim();
  if (!hash) return false;
  if (!hash.startsWith("scrypt$")) {
    console.error("[admin] ADMIN_BACKUP_HASH doesn't look like a hash made by the command in DEPLOY.md.");
    return false;
  }
  // Codes are shown in groups like 1a2b-3c4d-…; accept them with or without the dashes.
  const typed = typeof code === "string" ? code.toLowerCase().replace(/[^0-9a-f]/g, "") : "";
  return Boolean(typed) && verifyPassword(typed, hash);
}

/* ---------- two-step sign-in (any account, optional) ---------- */

/**
 * Two-step sign-in changes need the password, so someone using a device left
 * signed in can't switch it on with their own phone and lock the owner out.
 */
async function checkOwnPassword(request: Request, user: UserRow) {
  const input = await body(request);
  const key = `totp:${user.id}`;
  if (tooManyAttempts(key, 8)) throw new HttpError(429, "Too many tries. Wait 15 minutes and try again.");
  if (!verifyPassword(typeof input.password === "string" ? input.password : "", user.password_hash)) {
    recordAttempt(key, WINDOW);
    throw new HttpError(403, "That password isn't right.", "wrong-password");
  }
}

/** Makes a new secret and the QR code for it. Nothing changes until the first code confirms it. */
const setupTwoFactor: Handler = async ({ request, user }) => {
  await checkOwnPassword(request, user);
  const secret = newTotpSecret();
  db().prepare("UPDATE users SET totp_pending = ? WHERE id = ?").run(encrypt(secret), user.id);
  const uri = totpUri(secret, user.email, APP_NAME);
  return { secret, qrSvg: renderSVG(uri) };
};

const enableTwoFactor: Handler = async ({ request, user }) => {
  const input = await body(request);
  const key = `totp:${user.id}`;
  if (tooManyAttempts(key, 8)) throw new HttpError(429, "Too many tries. Wait 15 minutes and try again.");
  if (!user.totp_pending) throw new HttpError(400, "Scan a new QR code first.");
  const secret = decrypt(user.totp_pending);
  const step = checkTotp(secret, input.code, 0);
  if (step === null) {
    recordAttempt(key, WINDOW);
    throw new HttpError(400, "That code isn't right. Check the app shows Nightfall Study, then try the newest code.");
  }
  db()
    .prepare("UPDATE users SET totp_secret = totp_pending, totp_pending = '', totp_last_step = ? WHERE id = ?")
    .run(step, user.id);
  // Other devices sign in again, this time with a code.
  endOtherSessions(request, user.id);
  return toCurrentUser({ ...user, totp_secret: user.totp_pending, totp_pending: "" });
};

const disableTwoFactor: Handler = async ({ request, user }) => {
  if (user.role === "admin" && adminTwoFactorRequired()) {
    throw new HttpError(400, "The admin panel needs two-step sign-in, so it can't be turned off. To move it to a new phone, sign in with the backup code and set it up again.");
  }
  await checkOwnPassword(request, user);
  db().prepare("UPDATE users SET totp_secret = '', totp_pending = '' WHERE id = ?").run(user.id);
  return toCurrentUser({ ...user, totp_secret: "", totp_pending: "" });
};

const signOut: Handler = ({ request }) => withCookie({ ok: true }, endSession(request));

const sessionInfo: Handler = ({ user }) =>
  user ? { signedIn: true, role: user.role, status: user.status, name: user.name } : { signedIn: false };

/* ---------- student: account ---------- */

const getMe: Handler = ({ user }) => toCurrentUser(user);

const patchMe: Handler = async ({ request, user }) => {
  const input = await body(request);
  const region = input.region === undefined ? user.region : text(input.region, 80);
  const level = input.level === undefined ? user.level : text(input.level, 60);
  const name = input.name === undefined ? user.name : text(input.name, 80);
  const profile = input.profile === undefined ? readProfile(user) : cleanProfile(input.profile);
  if (!REGIONS.includes(region)) throw new HttpError(400, "That region isn't available yet.");
  // Chat members have no level, so it's only checked when it changes.
  if (level !== user.level && !LEVELS.includes(level)) throw new HttpError(400, "Pick a school level from the list.");
  // A student already on a level that isn't open yet keeps it; nobody can move to one.
  if (level !== user.level && !levelOpen(level)) throw new HttpError(400, COMING_SOON_LEVEL);
  if (!name) throw new HttpError(400, "Enter your name.");
  const profileJson = JSON.stringify(profile);
  db()
    .prepare("UPDATE users SET region = ?, level = ?, name = ?, profile = ? WHERE id = ?")
    .run(region, level, name, profileJson, user.id);
  return toCurrentUser({ ...user, region, level, name, profile: profileJson });
};

/** A student or parent deletes their own account. The admin account lives in the server's settings, so it can't. */
const deleteMe: Handler = async ({ request, user }) => {
  if (user.role === "admin") throw new HttpError(400, "The admin account is set on the server, so it can't be deleted here.");
  const input = await body(request);
  const password = typeof input.password === "string" ? input.password : "";
  const key = `delete:${user.id}`;
  if (tooManyAttempts(key, 5)) throw new HttpError(429, "Too many tries. Wait 15 minutes and try again.");
  if (!verifyPassword(password, user.password_hash)) {
    recordAttempt(key, WINDOW);
    throw new HttpError(403, "That password isn't right.", "wrong-password");
  }
  await deleteAccount(user.id);
  return withCookie({ ok: true }, endSession(request));
};

const myUsage: Handler = ({ user }) => ({ windows: usageWindows(user.id, planOf(user)) });

/* ---------- limit resets (see ./resets.ts) ---------- */

const getMyResets: Handler = ({ user }) => myResets(user.id, planOf(user));
const useMyReset: Handler = ({ user, params }) => useReset(user, planOf(user), params.id);
const redeemMyResetCode: Handler = async ({ request, user }) => {
  const key = `reset-code:${user.id}`;
  if (tooManyAttempts(key, 10)) throw new HttpError(429, "Too many tries. Wait 15 minutes and try again.");
  try {
    return redeemResetCode(user, planOf(user), text((await body(request)).code, 60));
  } catch (error) {
    if (error instanceof HttpError && error.status === 404) recordAttempt(key, WINDOW);
    throw error;
  }
};

const getTiers: Handler = ({ user }) => {
  const settings = getSetting<TierSettings>("tiers");
  if (user.role === "admin") return settings;
  // Students don't need to see model IDs or prices.
  return {
    ...settings,
    tiers: settings.tiers.map((t) => ({ ...t, modelId: "", maxReplyTokens: "", inputPricePerM: "", outputPricePerM: "", creditMultiplier: "" })),
    visionModelId: "",
    pricing: undefined,
    creditPricePerM: "",
  };
};

const getPlans: Handler = () => getSetting<Plan[]>("plans");

/* ---------- student: chat ---------- */

/**
 * A conversation, kept on the server. The browser only sends the new
 * message and the conversation's id, so nobody can hand the AI a made-up
 * history (fake AI replies are a common way to steer it) or use the app as
 * a general AI service by sending whole conversations of their own.
 */
interface SavedChat {
  id: string;
  mode: "chat" | "general";
  /** First words of the first message, for the history list. */
  title?: string;
  updatedAt?: number;
  messages: Array<Pick<ChatMessage, "role" | "text">>;
}

/** How long a conversation is kept after its last message. */
const CHAT_KEEP_MS = CHAT_KEEP_DAYS * 86_400_000;

/** The live (not yet expired) Chat site conversations, newest first. */
function liveChats(userId: string) {
  const cutoff = Date.now() - CHAT_KEEP_MS;
  return listItems<SavedChat>(userId, "chat").filter((c) => c.mode === "general" && (c.updatedAt ?? 0) > cutoff);
}

const listChats: Handler = ({ user }) =>
  ({
    chats: liveChats(user.id).map((c) => ({ id: c.id, title: c.title ?? "Chat", updatedAt: c.updatedAt ?? 0 })),
    limit: openChatsOf(planOf(user)),
  }) satisfies ChatList;

const getChat: Handler = ({ user, params }) => {
  const saved = getItem<SavedChat>(user.id, "chat", params.id);
  if (!saved || saved.mode !== "general" || (saved.updatedAt ?? 0) <= Date.now() - CHAT_KEEP_MS) throw new HttpError(404, "That chat has expired or was deleted.");
  return saved.messages.map((m, i) => ({ id: `${saved.id}-${i}`, role: m.role, text: m.text, chatId: saved.id }) satisfies ChatMessage);
};

const deleteChat: Handler = ({ user, params }) => deleteItem(user.id, "chat", params.id);
/** Most messages kept per conversation (the AI sees fewer: see MAX_HISTORY in ./ai.ts). */
const MAX_SAVED_MESSAGES = 40;
let chatsSweptAt = 0;

const chat: Handler = async ({ request, user }) => {
  const input = await body(request);
  const message = text(input.text, 20_000);
  if (!message) throw new HttpError(400, "Type a message first.");
  // "chat" is study help on the home screen; "general" is the everyday chat.
  const mode = oneOf(input.mode ?? "chat", ["chat", "general"] as const, "Unknown chat mode.");
  const tier = oneOf(input.tier, TIER_IDS, "Pick an AI mode.");
  const effort = oneOf(input.effort ?? "balanced", ["quick", "balanced", "deep"] as Effort[], "Pick an effort level.");

  // Old conversations go once an hour at most.
  if (Date.now() - chatsSweptAt > 3_600_000) {
    chatsSweptAt = Date.now();
    db().prepare("DELETE FROM items WHERE kind = 'chat' AND updated_at < ?").run(Date.now() - CHAT_KEEP_MS);
  }
  const saved = typeof input.chatId === "string" ? getItem<SavedChat>(user.id, "chat", input.chatId) : undefined;
  const expired = saved !== undefined && (saved.updatedAt ?? Date.now()) <= Date.now() - CHAT_KEEP_MS;
  const existing = saved?.mode === mode && !expired ? saved : undefined;
  // The Chat site keeps a history; a plan only holds so many conversations at once.
  if (mode === "general" && !existing && liveChats(user.id).length >= openChatsOf(planOf(user))) {
    throw new HttpError(409, "You've reached the most chats your plan keeps. Delete one from your chat history to start another.", "chat-limit");
  }
  const conversation: SavedChat = existing ?? { id: newId("c"), mode, title: message.replace(/\s+/g, " ").slice(0, 60), messages: [] };
  conversation.messages.push({ role: "user", text: message });

  const reply = await generate(user, { mode, tier, effort, messages: conversation.messages });
  conversation.messages.push({ role: "assistant", text: reply });
  conversation.messages = conversation.messages.slice(-MAX_SAVED_MESSAGES);
  conversation.updatedAt = Date.now();
  saveItem(user.id, "chat", conversation);
  return { id: newId("m"), role: "assistant", text: reply, chatId: conversation.id } satisfies ChatMessage;
};

/* ---------- student: study sets ---------- */

async function upload(form: FormData, field = "file", types = UPLOAD_FILE_TYPES, wrongType = "Use a PDF, Word (.docx) or text file.") {
  const file = form.get(field);
  if (!(file instanceof File) || file.size === 0) return null;
  if (file.size > MAX_UPLOAD_MB * 1024 * 1024) throw new HttpError(413, `Files must be ${MAX_UPLOAD_MB} MB or smaller.`);
  const ext = file.name.toLowerCase().split(".").pop() ?? "";
  if (!types.split(",").includes(`.${ext}`)) throw new HttpError(400, wrongType);
  return { name: file.name.slice(0, 200), bytes: new Uint8Array(await file.arrayBuffer()), size: file.size };
}

const listStudy: Handler = ({ user }) => listItems<StudySet>(user.id, "study");

const createStudy: Handler = async ({ request, user }) => {
  const form = await request.formData();
  const kind = oneOf(form.get("kind"), ["flashcards", "quiz"] as const, "Pick flashcards or quiz.");
  const notes = text(form.get("notes"), 30_000);
  const file = await upload(form);
  const fileText = file ? await extractText(file.name, file.bytes) : "";
  if (file && !fileText && !notes) {
    throw new HttpError(400, "That file's text couldn't be read. Paste your notes into the box instead.");
  }
  const source = [notes, fileText].filter(Boolean).join("\n\n").slice(0, 30_000);
  if (!source) throw new HttpError(400, "Add some notes or a topic first.");

  const reply = await generate(user, {
    mode: "study",
    instructions:
      `OUTPUT FORMAT\nMake ${kind === "quiz" ? "quiz questions" : "flashcards"} from the student's notes. ` +
      'Reply with only JSON, no other text: {"title": "short title", "subject": "school subject", "cards": [{"front": "...", "back": "..."}]}. ' +
      (kind === "quiz"
        ? "front is the question; back is the correct answer with a one-line reason."
        : "front is a term or question; back is the answer."),
    messages: [{ role: "user", text: source }],
  });
  const parsed = parseJsonReply<{ title?: unknown; subject?: unknown; cards?: unknown }>(reply);
  const cards: Card[] = (Array.isArray(parsed.cards) ? parsed.cards : [])
    .map((c) => ({ front: text((c as Card)?.front, 2000), back: text((c as Card)?.back, 4000) }))
    .filter((c) => c.front && c.back)
    .slice(0, 60);
  if (cards.length === 0) throw new HttpError(502, "The AI didn't return any cards. Please try again.");
  const set: StudySet = {
    id: newId("s"),
    title: text(parsed.title, 80) || file?.name || "Study set",
    subject: text(parsed.subject, 60) || "General",
    kind,
    cards,
  };
  saveItem(user.id, "study", set);
  return set;
};

const deleteStudy: Handler = ({ user, params }) => deleteItem(user.id, "study", params.id);
const deleteSheet: Handler = ({ user, params }) => deleteItem(user.id, "worksheet", params.id);
const deleteTutoring: Handler = ({ user, params }) => deleteItem(user.id, "tutoring", params.id);

/* ---------- student: worksheets ---------- */

const listSheets: Handler = ({ user }) => listItems<Worksheet>(user.id, "worksheet").map(normaliseWorksheet);

const MIX_LINE: Record<QuestionMix, string> = {
  mixed:
    "Mix the types: about a third mcq, the rest a mix of short, structured, open and word problems (where the subject has them), in the style this subject and level use in school papers.",
  mcq: "Make every question type mcq.",
  open: "Don't use mcq. Mix short, structured, open and word-problem questions (word problems where the subject has them), in the style this subject and level use in school papers.",
};

const createSheet: Handler = async ({ request, user }) => {
  const input = await body(request);
  const subject = text(input.subject, 60);
  const level = text(input.level, 60);
  const topic = text(input.topic, 200);
  const count = Math.max(1, Math.min(20, Math.round(Number(input.count) || 10)));
  const answerKey = input.answerKey === true;
  const mix = oneOf(input.mix ?? "mixed", ["mixed", "mcq", "open"] as QuestionMix[], "Pick the kinds of question.");
  if (!topic) throw new HttpError(400, "Enter a topic first.");
  if (user.role !== "admin" && !levelOpen(level)) throw new HttpError(400, COMING_SOON_LEVEL);

  const reply = await generate(user, {
    mode: "worksheets",
    subject,
    level,
    instructions:
      `OUTPUT FORMAT\nWrite exactly ${count} practice questions, easiest first. ${MIX_LINE[mix]}\n` +
      `${QUESTION_TYPES_LINE}\n` +
      (mix === "mcq" ? "" : wordProblemRules()) +
      'Reply with only JSON, no other text: {"title": "short title", "questions": [{"type": "mcq" | "short" | "structured" | "open" | "word", ' +
      '"text": "the question", "options": ["4 options, mcq only"], "parts": ["sub-questions, structured or word only, optional"], "marks": 2}]' +
      (answerKey
        ? ', "answers": ["..."]}. answers holds one answer per question, in the same order: for mcq the option number and a one-line reason; otherwise the answer with its unit and the marking points.'
        : "}. Do not include answers.") +
      "\nDon't number the questions, options or parts, and don't add answer lines or blanks for writing: the app adds those. " +
      "Use **bold** only for key words. Describe any diagram, table or picture in words inside the question.",
    messages: [{ role: "user", text: `Subject: ${subject}\nLevel: ${level}\nTopic: ${topic}` }],
  });
  const parsed = parseJsonReply<{ title?: unknown; questions?: unknown; answers?: unknown }>(reply);
  const given = Array.isArray(parsed.answers) ? (parsed.answers as unknown[]) : [];
  // Each question stays with its own answer, so one that can't be used or has no answer doesn't shift the rest.
  const pairs = (Array.isArray(parsed.questions) ? parsed.questions : [])
    .flatMap((raw, i) => {
      const question = cleanQuestion(raw);
      const answer = given[i] ?? "";
      return question ? [{ question, answer: text(typeof answer === "string" ? answer : JSON.stringify(answer), 4000) }] : [];
    })
    .slice(0, 40);
  const questions = pairs.map((p) => p.question);
  if (questions.length === 0) throw new HttpError(502, "The AI didn't return any questions. Please try again.");
  const sheet: Worksheet = {
    id: newId("w"),
    title: text(parsed.title, 80) || `${topic} practice`,
    subject,
    level,
    topic,
    questions,
    answerKey,
    ...(answerKey ? { answers: pairs.some((p) => p.answer) ? pairs.map((p) => p.answer || "No answer given.") : [] } : {}),
  };
  saveItem(user.id, "worksheet", sheet);
  return sheet;
};

/** Downloads a worksheet as a PDF or Word file, with or without its answer key. */
const exportSheet: Handler = async ({ user, params, url }) => {
  const saved = getItem<Worksheet>(user.id, "worksheet", params.id);
  if (!saved) throw new HttpError(404, "Worksheet not found.");
  const sheet = normaliseWorksheet(saved);
  const format = oneOf(url.searchParams.get("format") ?? "pdf", ["pdf", "docx"] as const, "Pick PDF or Word.");
  const withKey = url.searchParams.get("key") === "1" && Boolean(sheet.answers?.length);
  const file = format === "pdf" ? await worksheetPdf(sheet, withKey) : await worksheetDocx(sheet, withKey);
  const name = fileName(sheet, format, withKey);
  return new Response(new Uint8Array(file), {
    headers: {
      "content-type": format === "pdf" ? "application/pdf" : "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "content-disposition": `attachment; filename="${name.replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "")}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "cache-control": "no-store",
    },
  });
};

/* ---------- student: tutoring ---------- */

const HELP_NOTE: Record<HelpLevel, string> = {
  hints: "Give short hints only and let the student do the working.",
  steps: "Guide the student one step at a time and wait for their answer.",
  walkthrough: "Walk through the solution in full, one step per reply, explaining each step.",
};

function tutorInstructions(session: TutoringSession) {
  return (
    `TUTORING SESSION\n${HELP_NOTE[session.help]}\nThis is step ${session.step} of ${session.totalSteps}. ` +
    (session.step >= session.totalSteps ? "Wrap up: confirm the answer and offer a similar question to try." : "Do not give the final answer yet.")
  );
}

/** Tutoring isn't on every plan (not on Light). */
function checkTutoring(user: UserRow) {
  if (planOf(user).tutoring === false) {
    throw new HttpError(403, "Tutoring isn't included in your plan. A parent can upgrade it on their Family page.", "no-tutoring");
  }
}

const listTutoring: Handler = ({ user }) => listItems<TutoringSession>(user.id, "tutoring");

const startTutoring: Handler = async ({ request, user }) => {
  checkTutoring(user);
  const input = await body(request);
  const question = text(input.question, 8000);
  if (!question) throw new HttpError(400, "Type the question you're stuck on.");
  const session: TutoringSession = {
    id: newId("t"),
    topic: question.slice(0, 48),
    subject: text(input.subject, 60),
    help: oneOf(input.help, ["hints", "steps", "walkthrough"] as HelpLevel[], "Pick how much help you want."),
    step: 1,
    totalSteps: 4,
    messages: [{ id: newId("m"), role: "user", text: question }],
  };
  const reply = await generate(user, {
    mode: "tutoring",
    subject: session.subject,
    instructions: tutorInstructions(session),
    messages: session.messages,
  });
  session.messages.push({ id: newId("m"), role: "assistant", text: reply });
  saveItem(user.id, "tutoring", session);
  return session;
};

const replyTutoring: Handler = async ({ request, user, params }) => {
  const session = getItem<TutoringSession>(user.id, "tutoring", params.id);
  if (!session) throw new HttpError(404, "Session not found.");
  checkTutoring(user);
  const input = await body(request);
  const answer = text(input.text, 8000);
  if (!answer) throw new HttpError(400, "Type your answer first.");
  session.messages.push({ id: newId("m"), role: "user", text: answer });
  session.step = Math.min(session.step + 1, session.totalSteps);
  const reply = await generate(user, {
    mode: "tutoring",
    subject: session.subject,
    instructions: tutorInstructions(session),
    messages: session.messages,
  });
  session.messages.push({ id: newId("m"), role: "assistant", text: reply });
  saveItem(user.id, "tutoring", session);
  return session;
};

/* ---------- student: syllabus ---------- */

interface DocRow {
  id: string;
  name: string;
  subject: string;
  level: string;
  size: number;
  text?: string;
  created_at: number;
}

function toDoc(row: DocRow): SyllabusDoc {
  return {
    id: row.id,
    name: row.name,
    subject: row.subject,
    level: row.level,
    addedOn: formatDate(row.created_at),
    sizeLabel: sizeLabel(row.size),
    readable: Boolean(row.text?.trim()),
    url: `/api/syllabus/${row.id}/file`,
  };
}

const listSyllabus: Handler = ({ user }) =>
  (db().prepare("SELECT * FROM syllabus_docs WHERE user_id = ? ORDER BY created_at DESC").all(user.id) as unknown as DocRow[]).map(toDoc);

/**
 * The admin adds a syllabus document to a student's account. Students don't
 * upload these themselves: they email them in (see the Syllabus screen), so
 * a person looks at every file before the AI reads it.
 */
const addSyllabus: Handler = async ({ request, params }) => {
  const student = db().prepare("SELECT id FROM users WHERE id = ? AND role = 'student'").get(params.id) as { id: string } | undefined;
  if (!student) throw new HttpError(404, "Student not found.");
  const form = await request.formData();
  const file = await upload(form);
  if (!file) throw new HttpError(400, "Choose a file first.");
  const full = () => (db().prepare("SELECT COUNT(*) AS n FROM syllabus_docs WHERE user_id = ?").get(student.id) as { n: number }).n >= MAX_SYLLABUS_DOCS;
  const tooMany = `A student can have up to ${MAX_SYLLABUS_DOCS} documents.`;
  if (full()) throw new HttpError(400, tooMany);
  const row: DocRow = {
    id: newId("d"),
    name: file.name,
    subject: text(form.get("subject"), 60),
    level: text(form.get("level"), 60),
    size: file.size,
    created_at: Date.now(),
  };
  const extracted = await extractText(file.name, file.bytes);
  await writeFile(path.join(FILES_DIR, row.id), file.bytes);
  // Check again after the waits above: another upload may have landed meanwhile.
  if (full()) {
    await removeDocFiles([row.id]);
    throw new HttpError(400, tooMany);
  }
  db()
    .prepare("INSERT INTO syllabus_docs (id, user_id, name, subject, level, size, text, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .run(row.id, student.id, row.name, row.subject, row.level, row.size, extracted, row.created_at);
  return toDoc({ ...row, text: extracted });
};

async function removeDocFiles(ids: string[]) {
  await Promise.all(ids.map((id) => rm(path.join(FILES_DIR, id), { force: true })));
}

const removeSyllabus: Handler = async ({ user, params }) => {
  const result = db().prepare("DELETE FROM syllabus_docs WHERE id = ? AND user_id = ?").run(params.id, user.id);
  if (result.changes) await removeDocFiles([params.id]);
};

const FILE_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  txt: "text/plain; charset=utf-8",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

const openSyllabus: Handler = async ({ user, params }) => {
  const row = db().prepare("SELECT name FROM syllabus_docs WHERE id = ? AND user_id = ?").get(params.id, user.id) as
    | { name: string }
    | undefined;
  if (!row) throw new HttpError(404, "Document not found.");
  const ext = row.name.toLowerCase().split(".").pop() ?? "";
  const bytes = await readFile(path.join(FILES_DIR, params.id));
  return new Response(new Uint8Array(bytes), {
    headers: {
      "content-type": FILE_TYPES[ext] ?? "application/octet-stream",
      "content-disposition": `${ext === "pdf" || ext === "txt" ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(row.name)}`,
      "x-content-type-options": "nosniff",
      "cache-control": "private, no-store",
    },
  });
};

/* ---------- admin: question bank ---------- */

function bankFilter(url: URL): bank.QuestionFilter {
  const get = (name: string) => text(url.searchParams.get(name), 100) || undefined;
  const difficulty = get("difficulty");
  const status = get("status");
  return {
    subject: get("subject"),
    level: get("level"),
    topic: get("topic"),
    difficulty: difficulty ? bank.difficultyOf(difficulty) : undefined,
    status: status === "live" || status === "review" ? status : undefined,
    uploadId: get("upload"),
    search: get("search"),
  };
}

function ids(value: unknown) {
  return (Array.isArray(value) ? value : []).filter((v): v is string => typeof v === "string").slice(0, 500);
}

const listBank: Handler = ({ url }) => bank.listQuestions(bankFilter(url));

const addBankQuestion: Handler = async ({ request }) => {
  const input = await body(request);
  return bank.addQuestion(input.question, text(input.subject, 60), text(input.level, 60));
};

const editBankQuestion: Handler = async ({ request, params }) => bank.editQuestion(params.id, await body(request));

/** Sends an AI-written question back to the AI with the admin's note; returns its fix, unsaved. */
const reviseBankQuestion: Handler = async ({ request, params, user }) => bank.reviseWithAI(user, params.id, text((await body(request)).feedback, 1000));

const deleteBankQuestion: Handler = ({ params }) => {
  if (!bank.deleteQuestions([params.id]).removed) throw new HttpError(404, "Question not found.");
  reports.closeReportsFor([params.id]);
};

/** Approves or rejects (deletes) questions waiting for review. */
const reviewBank: Handler = async ({ request }) => {
  const input = await body(request);
  const action = oneOf(input.action, ["approve", "reject"] as const, "Pick approve or reject.");
  const chosen = ids(input.ids);
  if (action === "approve") return bank.setStatus(chosen, "live");
  const removed = bank.deleteQuestions(chosen);
  reports.closeReportsFor(chosen);
  return removed;
};

/** New questions modelled on the bank's, written by the private question writer, waiting in review. */
const generateBankQuestions: Handler = async ({ request, user }) => {
  const input = await body(request);
  const type = input.type === undefined ? "any" : oneOf(input.type, ["any", "mcq", "short", "structured", "open", "word"] as const, "Pick a question type.");
  return bank.generateForReview(user, {
    subject: text(input.subject, 60),
    level: text(input.level, 60),
    topic: text(input.topic, 100),
    count: Math.max(1, Math.min(20, Math.round(Number(input.count) || 5))),
    ...(input.difficulty ? { difficulty: bank.difficultyOf(input.difficulty) } : {}),
    type,
  });
};

/** Repeated questions in a subject and level, found by code and, if asked, the private writer. Removes nothing. */
const findBankDuplicates: Handler = async ({ request, user }) => {
  const input = await body(request);
  return prune.findDuplicates(user, {
    subject: text(input.subject, 60),
    level: text(input.level, 60),
    topic: text(input.topic, 100) || undefined,
    useAI: input.useAI === true,
  });
};

/** Removes the extra copies the admin confirmed, keeping the copy chosen in each group. */
const pruneBankDuplicates: Handler = async ({ request }) => {
  const input = await body(request);
  const groups = (Array.isArray(input.groups) ? input.groups : [])
    .filter((g): g is Record<string, unknown> => Boolean(g) && typeof g === "object")
    .map((g) => ({ keep: text(g.keep, 60), remove: ids(g.remove) }))
    .filter((g) => g.keep && g.remove.length);
  if (groups.length === 0) throw new HttpError(400, "Pick the copies to remove.");
  return prune.pruneDuplicates(groups);
};

/** Deletes an uploaded document; ?questions=all also removes every question read from it. */
const deleteBankUpload: Handler = async ({ params, url }) => {
  const done = await bank.deleteUpload(params.id, url.searchParams.get("questions") === "all" ? "all" : "unapproved");
  reports.closeReportsFor(done.ids);
  return { removed: done.removed, kept: done.kept };
};

const listQuestionReports: Handler = () => reports.listReports();

const resolveQuestionReports: Handler = async ({ request, params }) => {
  const input = await body(request);
  return reports.resolveReports(params.id, oneOf(input.action, ["fixed", "dismissed"] as const, "Pick fixed or dismissed."));
};

/* ---------- admin: question templates ---------- */

const listTemplates: Handler = ({ url }) => templates.listTemplates(text(url.searchParams.get("subject"), 60), text(url.searchParams.get("level"), 60));

const addTemplate: Handler = async ({ request }) => {
  const input = await body(request);
  return templates.addTemplate(input.template, text(input.subject, 60), text(input.level, 60));
};

const editTemplate: Handler = async ({ request, params }) => templates.editTemplate(params.id, (await body(request)).template);

const setTemplateStatus: Handler = async ({ request, params }) =>
  templates.setTemplateStatus(params.id, oneOf((await body(request)).status, ["review", "live", "retired"] as const, "Pick a status."));

const deleteTemplate: Handler = ({ params }) => templates.deleteTemplate(params.id);

/** The frontier model (the Pro tier) writes templates for a topic, waiting for review. */
const writeTemplates: Handler = async ({ request, user }) => {
  const input = await body(request);
  return templates.writeTemplates(user, {
    subject: text(input.subject, 60),
    level: text(input.level, 60),
    topic: text(input.topic, 100),
    count: Math.round(Number(input.count) || 3),
    ...(input.difficulty ? { difficulty: bank.difficultyOf(input.difficulty) } : {}),
    showExamples: input.showExamples === true,
  });
};

/** A batch of questions from approved templates, reworded by the private writer if asked. */
const fillFromTemplates: Handler = async ({ request, user }) => {
  const input = await body(request);
  return templates.fillFromTemplates(user, {
    subject: text(input.subject, 60),
    level: text(input.level, 60),
    topic: text(input.topic, 100) || undefined,
    perTemplate: Math.round(Number(input.perTemplate) || 5),
    reword: input.reword === true,
  });
};

/* ---------- admin: the private question writer ---------- */

function toWriter(stored: StoredWriter): WriterSettings {
  return { url: stored.url, keyLast4: stored.keyLast4, model: stored.model, maxTokens: stored.maxTokens || WRITER_DEFAULT_TOKENS };
}

const getWriter: Handler = () => toWriter(getSetting<StoredWriter>("question_writer"));

const putWriter: Handler = async ({ request }) => {
  const input = await body(request);
  const stored = getSetting<StoredWriter>("question_writer");
  stored.url = httpUrl(text(input.url, 500));
  stored.model = text(input.model, 200);
  if (input.maxTokens !== undefined) stored.maxTokens = Math.max(1000, Math.min(200_000, Math.round(Number(input.maxTokens) || WRITER_DEFAULT_TOKENS)));
  const newKey = text(input.newKey, 500);
  if (newKey) {
    stored.keyEnc = encrypt(newKey);
    stored.keyLast4 = last4(newKey);
  } else if (input.clearKey === true) {
    stored.keyEnc = null;
    stored.keyLast4 = null;
  }
  setSetting("question_writer", stored);
  return toWriter(stored);
};

/** Checks the writer's address answers, with the key just typed or the saved one. Many local servers need no key. */
const testWriter: Handler = async ({ request }) => {
  const input = await body(request);
  const url = text(input.url, 500);
  if (!url) return { note: "Add an address first" };
  httpUrl(url);
  const stored = getSetting<StoredWriter>("question_writer");
  const key = text(input.newKey, 500) || (stored.keyEnc ? decrypt(stored.keyEnc) : "");
  try {
    await testEndpoint(url, key);
    return { note: `Connected at ${formatDateTime(Date.now())}` };
  } catch (error) {
    const reason = error instanceof Error && /refused|answered/.test(error.message) ? error.message : `no answer from ${apiBase(url)}`;
    return { note: `Couldn't connect: ${reason}` };
  }
};

const bankCoverage: Handler = ({ url }) =>
  bank.coverage(text(url.searchParams.get("subject"), 60), text(url.searchParams.get("level"), 60));

const listBankUploads: Handler = () => bank.listUploads();

/** One file, or several photos of a paper's pages (in the order chosen). */
const uploadQuestions: Handler = async ({ request, user }) => {
  const form = await request.formData();
  const wrong = "Use a PDF, Word (.docx), text, CSV, JSON or photo (PNG, JPG, WebP) file.";
  const files = [];
  for (const entry of form.getAll("file")) {
    const one = new FormData();
    one.set("file", entry);
    const file = await upload(one, "file", QUESTION_FILE_TYPES, wrong);
    if (file) files.push(file);
  }
  return bank.importUpload(user, files, text(form.get("subject"), 60), text(form.get("level"), 60));
};

const undoBankUpload: Handler = ({ params }) => bank.undoUpload(params.id);

/** A page image from a scanned paper or photo upload, to check questions against. */
const bankPage: Handler = async ({ params }) => {
  const page = bank.pageImage(params.id, Number(params.page));
  const bytes = await readFile(page.path).catch(() => {
    throw new HttpError(404, "Page not found.");
  });
  return new Response(new Uint8Array(bytes), {
    headers: { "content-type": page.type, "x-content-type-options": "nosniff", "cache-control": "private, max-age=3600" },
  });
};

const bankTemplate: Handler = () =>
  new Response(bank.CSV_TEMPLATE, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": 'attachment; filename="question-bank-template.csv"',
      "cache-control": "no-store",
    },
  });

/* ---------- admin: test papers ---------- */

const listAdminPapers: Handler = () => papers.listPapers();
const getAdminPaper: Handler = ({ params }) => papers.getPaper(params.id);
const createAdminPaper: Handler = async ({ request, user }) => papers.createPaper(user, await body(request));
const editAdminPaper: Handler = async ({ request, params }) => papers.editPaper(params.id, await body(request));
const swapPaperQuestion: Handler = async ({ request, params }) => papers.swapQuestion(params.id, text((await body(request)).questionId, 60));
const fillPaperWithAI: Handler = ({ params, user }) => papers.fillWithAI(user, params.id);
const duplicateAdminPaper: Handler = ({ params, user }) => papers.duplicatePaper(user, params.id);
const deleteAdminPaper: Handler = ({ params }) => papers.deletePaper(params.id);
const downloadAdminPaper: Handler = ({ params, url }) =>
  papers.bundlePapers([papers.getPaper(params.id)], papers.formatsOf(url.searchParams.get("formats")), () => url.searchParams.get("answers") !== "0");

/* ---------- student: practice ---------- */

const practiceOverview: Handler = ({ user, url }) => practice.overview(user, text(url.searchParams.get("subject"), 60));

const startDrill: Handler = async ({ request, user }) => {
  const input = await body(request);
  const topics = (Array.isArray(input.topics) ? input.topics : []).map((t) => text(t, 100)).filter(Boolean).slice(0, 5);
  if (user.role !== "admin" && planOf(user).practice === false) {
    throw new HttpError(403, "Question bank practice isn't included in your plan. A parent can upgrade it on their Family page.", "no-practice");
  }
  return practice.startDrill(user, text(input.subject, 60), topics, {
    fresh: input.fresh === true,
    type: input.type === "word" ? "word" : "any",
  });
};

const getPracticeSession: Handler = ({ user, params }) => {
  const session = practice.getSession(user, params.id);
  // A paper's marks and answers only come back once it's handed in.
  return session.kind === "paper" && !session.finishedAt ? { ...session, marked: [] } : session;
};

const answerDrill: Handler = async ({ request, user, params }) => {
  const input = await body(request);
  return practice.answerDrill(user, params.id, text(input.questionId, 60), typeof input.response === "string" ? input.response : "");
};

const saveResponses: Handler = async ({ request, user, params }) => {
  const input = await body(request);
  return practice.saveResponses(user, params.id, (input.responses && typeof input.responses === "object" ? input.responses : {}) as Record<string, unknown>);
};

/** A student's report that a question has a problem. */
const reportPracticeQuestion: Handler = async ({ request, user, params }) => {
  const input = await body(request);
  return reports.reportQuestion(user, params.id, text(input.questionId, 60), text(input.reason, 40), typeof input.note === "string" ? input.note : "");
};

const finishPractice: Handler = async ({ request, user, params }) => {
  const input = await body(request).catch(() => ({}) as Record<string, unknown>);
  const responses = input.responses && typeof input.responses === "object" ? (input.responses as Record<string, unknown>) : undefined;
  return practice.finishSession(user, params.id, responses);
};

const listStudentPapers: Handler = ({ user, url }) => practice.papersFor(user, text(url.searchParams.get("subject"), 60) || undefined);
const startStudentPaper: Handler = ({ user, params }) => practice.startPaper(user, params.id);

/** Published papers at the student's level; the answers only for papers they've handed in. */
function studentPapers(user: UserRow, ids: string[]) {
  return ids.map((id) => {
    const paper = papers.getPublishedPaper(id);
    if (!paper || paper.level !== user.level) throw new HttpError(404, "Paper not found.");
    if (!practice.paperInPlan(user, paper)) throw practice.paperNotInPlan();
    if (practice.isLocked(user, paper)) throw new HttpError(403, `Unlock "${paper.title}" with points first.`);
    return paper;
  });
}

const downloadStudentPaper: Handler = ({ user, params, url }) =>
  papers.bundlePapers(studentPapers(user, [params.id]), papers.formatsOf(url.searchParams.get("formats")), (p) => practice.hasFinishedPaper(user, p.id));

const downloadStudentPapers: Handler = async ({ request, user }) => {
  const input = await body(request);
  const chosen = ids(input.ids).slice(0, 20);
  return papers.bundlePapers(studentPapers(user, chosen), papers.formatsOf(input.formats), (p) => practice.hasFinishedPaper(user, p.id));
};

const unlockStudentPaper: Handler = ({ user, params }) => practice.unlockStudentPaper(user, params.id);

/* ---------- student: points, shop and games ---------- */

const getPoints: Handler = ({ user }) => points.summary(user.id);
/** AI boosts add to the 5-hour, daily and weekly limits; a plan with only a trial total has nothing to boost. */
function canBoost(user: UserRow) {
  const limits = planOf(user).limits;
  return Boolean(limits && (limits.fiveHour > 0 || limits.daily > 0 || limits.weekly > 0));
}
const shopFlags = (user: UserRow) => ({ aiBoostable: canBoost(user), fiveHourResettable: planResettable(planOf(user), "fiveHour") });
const getShop: Handler = ({ user }) => ({ ...points.shopState(user.id), ...shopFlags(user) });
const buyShopItem: Handler = ({ user, params }) => {
  if (params.id.startsWith("ai-") && !canBoost(user)) throw new HttpError(400, "AI boosts work on paid plans. Your plan's limit can't be boosted.");
  if (shopItem(params.id)?.kind === "limit_reset" && !planResettable(planOf(user), "fiveHour")) {
    throw new HttpError(400, "Your plan has no 5-hour limit, so a 5-hour reset wouldn't clear anything.");
  }
  return { ...points.buyItem(user.id, params.id), ...shopFlags(user) };
};
const equipShopItem: Handler = async ({ request, user, params }) => {
  const input = await body(request).catch(() => ({}) as Record<string, unknown>);
  return { ...points.equip(user.id, params.id, input.on !== false), ...shopFlags(user) };
};
const getGames: Handler = ({ user }) => games.gamesState(user);
const startGame: Handler = ({ user, params }) => games.startGame(user, params.id);
const finishGame: Handler = async ({ request, user, params }) => {
  const input = await body(request);
  const answers = input.answers && typeof input.answers === "object" ? (input.answers as Record<string, unknown>) : {};
  return games.finishGame(user, params.id, answers);
};

const getRelax: Handler = ({ user }) => relax.relaxState(user);
const startRelax: Handler = ({ user, params }) => relax.startPlay(user, params.id);
const beatRelax: Handler = async ({ request, user, params }) => {
  const input = await body(request).catch(() => ({}) as Record<string, unknown>);
  return relax.beat(user, params.id, input.score);
};

/* ---------- student: promo codes ---------- */

interface PromoRow {
  id: string;
  code: string;
  discount_percent: number;
  uses_allowed: number;
  used: number;
  expires: string;
  active: number;
}

function promoExpired(expires: string) {
  const end = Date.parse(expires);
  return Number.isFinite(end) && end + 86_400_000 < Date.now();
}

const applyPromo: Handler = async ({ request, user }) => {
  const code = text((await body(request)).code, 60);
  const row = db().prepare("SELECT * FROM promo_codes WHERE code = ? COLLATE NOCASE").get(code) as PromoRow | undefined;
  if (!row) return { ok: false, message: "That code isn't valid. Check the spelling and try again." };
  const redeemed = db().prepare("SELECT payment_id FROM promo_redemptions WHERE code_id = ? AND user_id = ?").get(row.id, user.id) as
    | { payment_id: string }
    | undefined;
  if (redeemed?.payment_id) return { ok: false, message: "You've already used this code." };
  const applied = { ok: true, message: `Code applied: ${row.discount_percent}% off your next bill.` };
  if (redeemed) return applied;
  if (!row.active || row.used >= row.uses_allowed || promoExpired(row.expires)) {
    return { ok: false, message: "That code has expired or has no uses left." };
  }
  db().prepare("INSERT INTO promo_redemptions (code_id, user_id, redeemed_at) VALUES (?, ?, ?)").run(row.id, user.id, Date.now());
  db().prepare("UPDATE promo_codes SET used = used + 1 WHERE id = ?").run(row.id);
  return applied;
};

/* ---------- admin: users ---------- */

function readFlags(value: string): string[] {
  try {
    const flags: unknown = JSON.parse(value || "[]");
    return Array.isArray(flags) ? flags.filter((f): f is string => typeof f === "string") : [];
  } catch {
    return [];
  }
}

const listPending: Handler = () =>
  (
    db().prepare("SELECT * FROM users WHERE role IN ('student', 'parent', 'member') AND status = 'waiting' ORDER BY created_at").all() as unknown as UserRow[]
  ).map(
    (u): PendingRequest => ({
      id: u.id,
      name: u.name,
      email: u.email,
      level: u.level,
      role: u.role === "parent" || u.role === "member" ? u.role : "student",
      requestedOn: formatDate(u.created_at),
      flags: readFlags(u.signup_flags),
    })
  );

const approve: Handler = ({ params }) => {
  const result = db()
    .prepare("UPDATE users SET status = 'active' WHERE id = ? AND role IN ('student', 'parent', 'member') AND status = 'waiting'")
    .run(params.id);
  if (result.changes > 0) startTrial(params.id);
};

/** Removes a student, chat member or parent account and everything that belongs only to it. Stops its charges first. */
async function deleteAccount(id: string) {
  const user = db().prepare("SELECT id, role FROM users WHERE id = ? AND role IN ('student', 'parent', 'member')").get(id) as
    | { id: string; role: string }
    | undefined;
  if (!user) return;
  await stopCharges(id);
  const docs = db().prepare("SELECT id FROM syllabus_docs WHERE user_id = ?").all(id) as Array<{ id: string }>;
  together(() => {
    // Children keep their accounts; they're just no longer linked. Payment records stay for the admin's history.
    db().prepare("UPDATE users SET parent_id = '' WHERE parent_id = ?").run(id);
    db().prepare("UPDATE payments SET status = 'cancelled' WHERE (parent_id = ? OR child_id = ?) AND status = 'waiting'").run(id, id);
    for (const table of ["sessions", "password_resets", "items", "syllabus_docs", "promo_redemptions", "practice_sessions", "attempts", "topic_mastery", "point_ledger", "inventory", "relax_plays"]) {
      db().prepare(`DELETE FROM ${table} WHERE user_id = ?`).run(id);
    }
    // A paid reset stays with its payment record, so a refund already asked for can still be decided.
    db().prepare("DELETE FROM limit_resets WHERE user_id = ? AND source != 'payment'").run(id);
    // The question may still be wrong, so the report stays, without who sent it or what they wrote.
    db().prepare("UPDATE question_reports SET user_id = '', note = '' WHERE user_id = ?").run(id);
    worlds.deleteWorldsOf(id);
    db().prepare("DELETE FROM users WHERE id = ?").run(id);
  });
  await removeDocFiles(docs.map((d) => d.id));
}

const decline: Handler = ({ params }) => deleteAccount(params.id);

const listStudents: Handler = () => {
  const parentEmails = new Map(
    (db().prepare("SELECT id, email FROM users WHERE role = 'parent'").all() as Array<{ id: string; email: string }>).map((p) => [p.id, p.email])
  );
  const resetRows = db()
    .prepare("SELECT user_id, kind, COUNT(*) AS n FROM limit_resets WHERE used_at IS NULL AND expires_at > ? GROUP BY user_id, kind")
    .all(Date.now()) as Array<{ user_id: string; kind: ResetKind; n: number }>;
  const resetsOf = (id: string) => {
    const out: Record<ResetKind, number> = { fiveHour: 0, full: 0 };
    for (const r of resetRows) if (r.user_id === id && r.kind in out) out[r.kind] = r.n;
    return out;
  };
  return (
    db().prepare("SELECT * FROM users WHERE role IN ('student', 'member') AND status != 'waiting' ORDER BY created_at").all() as unknown as UserRow[]
  ).map(
    (u): Student => ({
      id: u.id,
      role: u.role === "member" ? "member" : "student",
      name: u.name,
      email: u.email,
      planId: u.plan_id,
      level: u.level,
      status: u.status === "suspended" ? "suspended" : "active",
      joinedOn: formatDate(u.created_at),
      access: accessOf(u),
      parentEmail: parentEmails.get(u.parent_id) ?? "",
      twoFactor: Boolean(u.totp_secret),
      resets: resetsOf(u.id),
    })
  );
};

/** Gives a student or chat member limit resets (1 to 10), each lasting 7 days. */
const giveResets: Handler = async ({ request, params }) => {
  const input = await body(request);
  const kind = oneOf(input.kind, RESET_KINDS, "Pick a 5-hour or full reset.");
  const count = Math.round(Number(input.count ?? 1));
  if (!Number.isFinite(count) || count < 1 || count > 10) throw new HttpError(400, "Give between 1 and 10 resets.");
  const target = db().prepare("SELECT id FROM users WHERE id = ? AND role IN ('student', 'member')").get(params.id) as { id: string } | undefined;
  if (!target) throw new HttpError(404, "Student not found.");
  for (let i = 0; i < count; i++) grantReset(target.id, kind, "admin");
  return { ok: true };
};

const getResetCodes: Handler = () => listResetCodes();

const postResetCode: Handler = async ({ request, user }) => {
  const input = await body(request);
  return addResetCode(user, {
    code: text(input.code, 40),
    kind: oneOf(input.kind, RESET_KINDS, "Pick a 5-hour or full reset."),
    usesAllowed: Number(input.usesAllowed),
    note: text(input.note, 200),
  });
};

const patchResetCode: Handler = async ({ request, params }) => {
  setResetCodeActive(params.id, (await body(request)).active === true);
};

const removeResetCode: Handler = ({ params }) => deleteResetCode(params.id);

const listParents: Handler = () => {
  const parents = db()
    .prepare("SELECT * FROM users WHERE role = 'parent' AND status != 'waiting' ORDER BY created_at")
    .all() as unknown as UserRow[];
  const children = db().prepare("SELECT name, parent_id FROM users WHERE role = 'student' AND parent_id != ''").all() as Array<{
    name: string;
    parent_id: string;
  }>;
  return parents.map(
    (u): ParentAccount => ({
      id: u.id,
      name: u.name,
      email: u.email,
      status: u.status === "suspended" ? "suspended" : "active",
      joinedOn: formatDate(u.created_at),
      children: children.filter((c) => c.parent_id === u.id).map((c) => c.name),
      twoFactor: Boolean(u.totp_secret),
    })
  );
};

const patchStudent: Handler = async ({ request, params }) => {
  const input = await body(request);
  if (input.planId !== undefined) {
    db()
      .prepare("UPDATE users SET plan_id = ? WHERE id = ? AND role IN ('student', 'member')")
      .run(planId(input.planId), params.id);
  }
  if (input.status !== undefined) {
    const status = oneOf(input.status, ["active", "suspended"] as const, "Unknown status.");
    db()
      .prepare("UPDATE users SET status = ? WHERE id = ? AND role IN ('student', 'parent', 'member') AND status != 'waiting'")
      .run(status, params.id);
    if (status === "suspended") endAllSessions(params.id);
  }
  // For someone who lost their phone: they sign in with just their password again.
  if (input.twoFactor === false) {
    db().prepare("UPDATE users SET totp_secret = '', totp_pending = '' WHERE id = ? AND role IN ('student', 'parent', 'member')").run(params.id);
  }
  if (input.addDays !== undefined) {
    const days = Math.round(Number(input.addDays));
    if (!Number.isFinite(days) || days < 1 || days > 366) throw new HttpError(400, "Add between 1 and 366 days.");
    addPaidDays(params.id, days);
  }
};

const removeStudent: Handler = ({ params }) => deleteAccount(params.id);

/* ---------- admin: gateway and providers ---------- */

function toGateway(stored: StoredGateway): GatewaySettings {
  return { url: stored.url, keyLast4: stored.keyLast4, autoFailover: stored.autoFailover };
}

const getGateway: Handler = () => toGateway(getSetting<StoredGateway>("gateway"));

const putGateway: Handler = async ({ request }) => {
  const input = await body(request);
  const stored = getSetting<StoredGateway>("gateway");
  stored.url = httpUrl(text(input.url, 500));
  stored.autoFailover = input.autoFailover !== false;
  const newKey = text(input.newKey, 500);
  if (newKey) {
    stored.keyEnc = encrypt(newKey);
    stored.keyLast4 = last4(newKey);
  }
  setSetting("gateway", stored);
  return toGateway(stored);
};

interface ProviderRow {
  id: string;
  position: number;
  name: string;
  base_url: string;
  key_enc: string | null;
  key_last4: string | null;
  models: string;
  enabled: number;
  last_test: string | null;
}

function providerRows() {
  return db().prepare("SELECT * FROM providers ORDER BY position").all() as unknown as ProviderRow[];
}

function toProvider(row: ProviderRow): Provider {
  return {
    id: row.id,
    name: row.name,
    baseUrl: row.base_url,
    keyLast4: row.key_last4,
    models: row.models,
    enabled: row.enabled === 1,
    lastTest: row.last_test,
  };
}

const getProviders: Handler = () => providerRows().map(toProvider);

const putProviders: Handler = async ({ request }) => {
  const input = await body(request);
  const drafts = (Array.isArray(input.providers) ? input.providers : []) as ProviderDraft[];
  if (drafts.length > 10) throw new HttpError(400, "You can list up to 10 providers.");
  const existing = new Map(providerRows().map((r) => [r.id, r]));
  const rows = drafts.map((draft, position) => {
    const old = existing.get(String(draft.id));
    const newKey = text(draft.newKey, 500);
    return {
      id: old?.id ?? newId("pv"),
      position,
      name: text(draft.name, 80),
      base_url: httpUrl(text(draft.baseUrl, 500)),
      key_enc: newKey ? encrypt(newKey) : (old?.key_enc ?? null),
      key_last4: newKey ? last4(newKey) : (old?.key_last4 ?? null),
      models: text(draft.models, 1000),
      enabled: draft.enabled === false ? 0 : 1,
      last_test: old?.last_test ?? null,
    };
  });
  const conn = db();
  conn.exec("BEGIN");
  try {
    conn.exec("DELETE FROM providers");
    const insert = conn.prepare(
      "INSERT INTO providers (id, position, name, base_url, key_enc, key_last4, models, enabled, last_test) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
    );
    for (const r of rows) insert.run(r.id, r.position, r.name, r.base_url, r.key_enc, r.key_last4, r.models, r.enabled, r.last_test);
    conn.exec("COMMIT");
  } catch (error) {
    conn.exec("ROLLBACK");
    throw error;
  }
  return providerRows().map(toProvider);
};

/** Tests an address with the key just typed, or the saved one if none was typed. */
const testConnection: Handler = async ({ request }) => {
  const input = await body(request);
  const url = text(input.url, 500);
  if (!url) return { note: "Add an address first" };
  httpUrl(url);
  let key = text(input.newKey, 500);
  let providerId: string | null = null;
  if (input.kind === "provider") {
    const row = db().prepare("SELECT id, key_enc FROM providers WHERE id = ?").get(text(input.id, 80)) as
      | { id: string; key_enc: string | null }
      | undefined;
    providerId = row?.id ?? null;
    if (!key && row?.key_enc) key = decrypt(row.key_enc);
  } else if (!key) {
    const stored = getSetting<StoredGateway>("gateway");
    if (stored.keyEnc) key = decrypt(stored.keyEnc);
  }
  if (!key) return { note: "Add a key first" };

  let note: string;
  try {
    await testEndpoint(url, key);
    note = `Connected at ${formatDateTime(Date.now())}`;
  } catch (error) {
    const reason = error instanceof Error && /refused|answered/.test(error.message) ? error.message : `no answer from ${apiBase(url)}`;
    note = `Couldn't connect: ${reason}`;
  }
  if (providerId) db().prepare("UPDATE providers SET last_test = ? WHERE id = ?").run(note, providerId);
  return { note };
};

/* ---------- admin: tiers, prompts, plans ---------- */

const putTiers: Handler = async ({ request }) => {
  const input = (await body(request)) as unknown as TierSettings;
  const current = getSetting<TierSettings>("tiers");
  const tiers = current.tiers.map((old) => {
    const next = (Array.isArray(input.tiers) ? input.tiers : []).find((t) => t?.id === old.id);
    if (!next) return old;
    return {
      id: old.id,
      name: text(next.name, 40) || old.name,
      blurb: text(next.blurb, 120),
      enabled: next.enabled !== false,
      modelId: text(next.modelId, 200),
      maxReplyTokens: text(next.maxReplyTokens, 12),
      inputPricePerM: text(next.inputPricePerM, 12),
      outputPricePerM: text(next.outputPricePerM, 12),
      creditMultiplier: text(next.creditMultiplier, 12),
      usageMultiplier: multiplier(next.usageMultiplier, old.usageMultiplier),
    };
  });
  const settings: TierSettings = {
    tiers,
    defaultTier: oneOf(input.defaultTier, TIER_IDS, "Unknown default tier."),
    visionModelId: text(input.visionModelId, 200),
    pricing: input.pricing === "credits" ? "credits" : "split",
    creditPricePerM: text(input.creditPricePerM, 12),
  };
  setSetting("tiers", settings);
  return settings;
};

interface PromptRow {
  id: string;
  block: PromptBlock;
  text: string;
  saved_at: number;
  saved_by: string;
  current: number;
}

function toVersion(row: PromptRow): PromptVersion {
  return { id: row.id, block: row.block, text: row.text, savedOn: formatDateTime(row.saved_at), savedBy: row.saved_by, current: row.current === 1 };
}

const listPrompts: Handler = () =>
  (db().prepare("SELECT * FROM prompt_versions ORDER BY saved_at DESC, rowid DESC").all() as unknown as PromptRow[]).map(toVersion);

function savePrompt(block: PromptBlock, promptText: string, by: string) {
  const row: PromptRow = { id: newId("v"), block, text: promptText, saved_at: Date.now(), saved_by: by, current: 1 };
  db().prepare("UPDATE prompt_versions SET current = 0 WHERE block = ?").run(block);
  db()
    .prepare("INSERT INTO prompt_versions (id, block, text, saved_at, saved_by, current) VALUES (?, ?, ?, ?, ?, 1)")
    .run(row.id, row.block, row.text, row.saved_at, row.saved_by);
  return toVersion(row);
}

const postPrompt: Handler = async ({ request, user }) => {
  const input = await body(request);
  const promptText = typeof input.text === "string" ? input.text.slice(0, 50_000) : "";
  return savePrompt(oneOf(input.block, BLOCKS, "Unknown prompt block."), promptText, user.name);
};

/** Removes one old prompt version. The version in use can't be removed. */
const deletePromptVersion: Handler = ({ params }) => {
  const old = db().prepare("SELECT current FROM prompt_versions WHERE id = ?").get(params.id) as { current: number } | undefined;
  if (!old) throw new HttpError(404, "Version not found.");
  if (old.current === 1) throw new HttpError(400, "That's the version in use. Save or restore another one first.");
  db().prepare("DELETE FROM prompt_versions WHERE id = ?").run(params.id);
};

/** Clears a prompt's history: every old version of the block goes, the one in use stays. */
const clearPromptHistory: Handler = ({ url }) => {
  const block = oneOf(url.searchParams.get("block"), BLOCKS, "Unknown prompt block.");
  return { removed: Number(db().prepare("DELETE FROM prompt_versions WHERE block = ? AND current = 0").run(block).changes) };
};

const restorePrompt: Handler = ({ params, user }) => {
  const old = db().prepare("SELECT * FROM prompt_versions WHERE id = ?").get(params.id) as PromptRow | undefined;
  if (!old) throw new HttpError(404, "Version not found.");
  return savePrompt(old.block, old.text, user.name);
};

/**
 * Saves the whole plan list. Plans not in the list are removed (not the
 * built-in ones, the trial plans, or one anybody is on); new ones get an id.
 */
const putPlans: Handler = async ({ request }) => {
  const input = await body(request);
  const incoming = (Array.isArray(input.plans) ? input.plans : []) as Plan[];
  const stored = getSetting<Plan[]>("plans");
  for (const old of stored) {
    if (incoming.some((p) => p?.id === old.id)) continue;
    if (BUILT_IN_PLANS.includes(old.id)) throw new HttpError(400, `${old.name} comes with the app, so it can't be removed.`);
    if (isTrialPlan(old.id)) throw new HttpError(400, `${old.name} is a free-trial plan. Choose another trial plan on Payments first.`);
    if (db().prepare("SELECT 1 FROM users WHERE plan_id = ?").get(old.id)) {
      throw new HttpError(400, `Some people are on ${old.name}. Move them to another plan under Users & access first.`);
    }
  }
  if (incoming.length > 30) throw new HttpError(400, "That's too many plans.");
  const plans = incoming.map((next): Plan => {
    const old = stored.find((p) => p.id === next?.id);
    const products = (["study", "chat"] as Product[]).filter((p) => Array.isArray(next?.products) && next.products.includes(p));
    if (products.length === 0) throw new HttpError(400, `Pick Study, Chat or both for ${text(next?.name, 40) || "each plan"}.`);
    return {
      id: old?.id ?? newId("plan"),
      name: text(next.name, 40) || old?.name || "New plan",
      price: text(next.price, 40),
      limits: {
        fiveHour: limit(next.limits?.fiveHour),
        daily: limit(next.limits?.daily),
        weekly: limit(next.limits?.weekly),
        total: limit(next.limits?.total),
      },
      tiers: TIER_IDS.filter((id) => Array.isArray(next.tiers) && next.tiers.includes(id)),
      tutoring: typeof next.tutoring === "boolean" ? next.tutoring : (old?.tutoring ?? true),
      practice: typeof next.practice === "boolean" ? next.practice : (old?.practice ?? true),
      allPapers: typeof next.allPapers === "boolean" ? next.allPapers : (old?.allPapers ?? true),
      peakMultiplier: Math.min(5, Math.max(1, Math.round((Number(next.peakMultiplier) || 1) * 100) / 100)),
      openChats: Math.min(50, Math.max(1, Math.floor(Number(next.openChats)) || openChatsOf(old))),
      products,
    };
  });
  setSetting("plans", plans);
  return plans;
};

function toPromo(row: PromoRow): PromoCode {
  return {
    id: row.id,
    code: row.code,
    discountPercent: row.discount_percent,
    usesAllowed: row.uses_allowed,
    used: row.used,
    expires: row.expires,
    active: row.active === 1,
  };
}

const listPromos: Handler = () =>
  (db().prepare("SELECT * FROM promo_codes ORDER BY rowid DESC").all() as unknown as PromoRow[]).map(toPromo);

const addPromo: Handler = async ({ request }) => {
  const input = await body(request);
  const code = text(input.code, 40).toUpperCase();
  if (!code) throw new HttpError(400, "Enter a code.");
  if (db().prepare("SELECT 1 FROM promo_codes WHERE code = ? COLLATE NOCASE").get(code)) {
    throw new HttpError(409, "That code already exists.");
  }
  const row: PromoRow = {
    id: newId("c"),
    code,
    discount_percent: Math.max(1, Math.min(100, Math.round(Number(input.discountPercent) || 0))),
    uses_allowed: Math.max(1, Math.min(1_000_000, Math.round(Number(input.usesAllowed) || 1))),
    used: 0,
    expires: text(input.expires, 40) || "No expiry",
    active: 1,
  };
  db()
    .prepare("INSERT INTO promo_codes (id, code, discount_percent, uses_allowed, used, expires, active) VALUES (?, ?, ?, ?, 0, ?, 1)")
    .run(row.id, row.code, row.discount_percent, row.uses_allowed, row.expires);
  return toPromo(row);
};

const patchPromo: Handler = async ({ request, params }) => {
  const input = await body(request);
  db().prepare("UPDATE promo_codes SET active = ? WHERE id = ?").run(input.active === true ? 1 : 0, params.id);
};

const deletePromo: Handler = ({ params }) => {
  db().prepare("DELETE FROM promo_redemptions WHERE code_id = ?").run(params.id);
  db().prepare("DELETE FROM promo_codes WHERE id = ?").run(params.id);
};

/* ---------- admin: usage ---------- */

const getUsage: Handler = ({ url }) => {
  const period = oneOf(url.searchParams.get("period") ?? "today", ["today", "week", "month"] as UsagePeriod[], "Unknown period.");
  const since = startOf(period);
  const conn = db();
  const plans = getSetting<Plan[]>("plans");
  const tiers = getSetting<TierSettings>("tiers").tiers;

  const tierRows = conn
    .prepare(
      "SELECT tier, SUM(ok) AS messages, SUM(tokens_in) AS tokens_in, SUM(tokens_out) AS tokens_out, SUM(units) AS units, SUM(cost) AS cost FROM usage WHERE created_at >= ? GROUP BY tier"
    )
    .all(since) as Array<{ tier: string; messages: number; tokens_in: number; tokens_out: number; units: number; cost: number }>;
  const byTier = tiers.map((tier) => {
    const row = tierRows.find((r) => r.tier === tier.id);
    return {
      name: tier.name,
      messages: row?.messages ?? 0,
      tokensIn: row?.tokens_in ?? 0,
      tokensOut: row?.tokens_out ?? 0,
      units: Math.round(row?.units ?? 0),
      cost: row?.cost ?? 0,
    };
  });

  const byProvider = (
    conn
      .prepare(
        "SELECT provider AS name, COUNT(*) AS requests, SUM(1 - ok) AS failed, SUM(cost) AS cost FROM usage WHERE created_at >= ? GROUP BY provider ORDER BY requests DESC"
      )
      .all(since) as Array<{ name: string; requests: number; failed: number; cost: number }>
  ).map((r) => ({ ...r }));

  const students = conn.prepare("SELECT id, name, plan_id, status FROM users WHERE role IN ('student', 'member') AND status != 'waiting' ORDER BY name").all() as Array<{
    id: string;
    name: string;
    plan_id: string;
    status: string;
  }>;
  const planRows = conn
    .prepare(
      "SELECT u.plan_id AS plan, SUM(g.ok) AS messages, SUM(g.units) AS units, SUM(g.cost) AS cost FROM usage g JOIN users u ON u.id = g.user_id WHERE g.created_at >= ? GROUP BY u.plan_id"
    )
    .all(since) as Array<{ plan: string; messages: number; units: number; cost: number }>;
  const byPlan = plans.map((plan) => {
    const row = planRows.find((r) => r.plan === plan.id);
    return {
      name: plan.name,
      students: students.filter((s) => s.plan_id === plan.id).length,
      messages: row?.messages ?? 0,
      units: Math.round(row?.units ?? 0),
      cost: row?.cost ?? 0,
    };
  });

  // The Chat site is the "general" mode and Worldbuilder is "world"; every other mode is Study.
  const productRows = conn
    .prepare(
      "SELECT CASE mode WHEN 'general' THEN 'chat' WHEN 'world' THEN 'world' ELSE 'study' END AS product, SUM(ok) AS messages, COUNT(DISTINCT CASE WHEN ok = 1 THEN user_id END) AS people, SUM(units) AS units, SUM(cost) AS cost FROM usage WHERE created_at >= ? GROUP BY product"
    )
    .all(since) as Array<{ product: Product; messages: number; people: number; units: number; cost: number }>;
  const byProduct = (["study", "chat", "world"] as Product[]).map((product): ProductUsageRow => {
    const row = productRows.find((r) => r.product === product);
    return {
      product,
      name: { study: "Study", chat: "Chat site", world: "Worldbuilder" }[product],
      messages: row?.messages ?? 0,
      people: row?.people ?? 0,
      units: Math.round(row?.units ?? 0),
      cost: row?.cost ?? 0,
    };
  });

  // Each person's usage right now against their plan's 5-hour, daily and weekly limits.
  const byStudent = students.map((s) => {
    const plan = plans.find((p) => p.id === s.plan_id) ?? plans[0];
    return { id: s.id, name: s.name, plan: plan?.name ?? s.plan_id, windows: usageWindows(s.id, plan) };
  });

  return {
    period,
    messages: byTier.reduce((sum, r) => sum + r.messages, 0),
    activeStudents: students.filter((s) => s.status === "active").length,
    estimatedCost: byTier.reduce((sum, r) => sum + r.cost, 0),
    atCap: byStudent.filter((s) => s.windows.some((w) => w.limit > 0 && w.used >= w.limit)).length,
    byProduct,
    byTier,
    byProvider,
    byPlan,
    byStudent,
  } satisfies UsageSummary;
};

const getSpend: Handler = () => getSetting<SpendSettings>("spend");

const putSpend: Handler = async ({ request }) => {
  const input = await body(request);
  const settings: SpendSettings = {
    monthlyLimit: text(input.monthlyLimit, 12),
    alertPercent: text(input.alertPercent, 6),
    blockAtLimit: input.blockAtLimit !== false,
  };
  setSetting("spend", settings);
  return settings;
};

/* ---------- parents: the Family page ---------- */

function childrenOf(parentId: string) {
  return db().prepare("SELECT * FROM users WHERE role = 'student' AND parent_id = ? ORDER BY created_at").all(parentId) as unknown as UserRow[];
}

function ownChild(parent: UserRow, childId: string) {
  const child = db().prepare("SELECT * FROM users WHERE id = ? AND role = 'student' AND parent_id = ?").get(childId, parent.id) as
    | UserRow
    | undefined;
  if (!child) throw new HttpError(404, "That child isn't linked to your account.");
  return child;
}

const getFamily: Handler = ({ user }): FamilyOverview => {
  const waiting = listPayments("p.parent_id = ? AND p.status = 'waiting' AND p.method = 'paynow'", user.id);
  return {
    children: childrenOf(user.id).map(
      (c): FamilyChild => ({
        id: c.id,
        name: c.name,
        email: c.email,
        level: c.level,
        planId: c.plan_id,
        status: c.status,
        access: accessOf(c),
        windows: usageWindows(c.id, planOf(c)),
        waitingPayment: waiting.find((p) => p.childId === c.id) ?? null,
        fullResets: fullResetCount(c.id),
        resettable: planResettable(planOf(c), "full"),
      })
    ),
    billing: billing(),
    online: stripeReady(),
    refunds: refundOffers(user.id),
    subscriptions: subscriptionsOf(user.id),
  };
};

const MAX_CHILDREN = 6;

function checkRoom(parentId: string) {
  const n = db().prepare("SELECT COUNT(*) AS n FROM users WHERE parent_id = ?").get(parentId) as { n: number };
  if (n.n >= MAX_CHILDREN) throw new HttpError(400, `A parent account can have up to ${MAX_CHILDREN} children.`);
}

/** The parent makes a login for their child. It's ready to use at once (the parent is already approved) and the trial starts now. */
const addChild: Handler = async ({ request, user }) => {
  const input = await body(request);
  const name = text(input.name, 80);
  const email = text(input.email, 200).toLowerCase();
  const password = typeof input.password === "string" ? input.password : "";
  const level = text(input.level, 60);
  if (!name) throw new HttpError(400, "Enter your child's name.");
  if (!EMAIL.test(email)) throw new HttpError(400, "Enter a valid email address for your child's login.");
  if (password.length < 8 || password.length > 200) throw new HttpError(400, "Use a password of at least 8 characters.");
  if (!LEVELS.includes(level)) throw new HttpError(400, "Pick your child's school level.");
  if (!levelOpen(level)) throw new HttpError(400, COMING_SOON_LEVEL);
  checkRoom(user.id);
  if (db().prepare("SELECT 1 FROM users WHERE email = ?").get(email)) {
    throw new HttpError(409, "That email already has an account. If it's your child's, link it with their code instead.");
  }
  const id = newId("u");
  db()
    .prepare(
      "INSERT INTO users (id, name, email, email_canonical, password_hash, role, status, plan_id, region, level, parent_id, created_at) VALUES (?, ?, ?, ?, ?, 'student', 'active', 'studylite', ?, ?, ?, ?)"
    )
    .run(id, name, email, canonicalEmail(email), hashPassword(password), REGIONS[0], level, user.id, Date.now());
  startTrial(id);
  return { ok: true };
};

/**
 * The admin makes an account for someone who asked by email (the test launch has
 * no sign-up form). It's ready at once, and a student's or chat member's trial
 * starts now. The admin passes the password on; they can change it with Forgot password.
 */
const addAccount: Handler = async ({ request }) => {
  const input = await body(request);
  const name = text(input.name, 80);
  const email = text(input.email, 200).toLowerCase();
  const password = typeof input.password === "string" ? input.password : "";
  const role = oneOf(input.accountType, ["student", "parent", "member"] as const, "Pick student, parent or chat member.");
  const level = role === "student" ? text(input.level, 60) : "";
  if (!name) throw new HttpError(400, "Enter their name.");
  if (!EMAIL.test(email)) throw new HttpError(400, "Enter a valid email address.");
  if (password.length < 8 || password.length > 200) throw new HttpError(400, "Use a password of at least 8 characters.");
  if (role === "student" && !LEVELS.includes(level)) throw new HttpError(400, "Pick their school level.");
  if (db().prepare("SELECT 1 FROM users WHERE email = ?").get(email)) throw new HttpError(409, "That email already has an account.");
  const id = newId("u");
  db()
    .prepare(
      "INSERT INTO users (id, name, email, email_canonical, password_hash, role, status, plan_id, region, level, created_at) VALUES (?, ?, ?, ?, ?, ?, 'active', 'studylite', ?, ?, ?)"
    )
    .run(id, name, email, canonicalEmail(email), hashPassword(password), role, REGIONS[0], level, Date.now());
  startTrial(id);
  return { ok: true };
};

/** Links an existing student, using the code shown on their Plans page. */
const linkChild: Handler = async ({ request, user }) => {
  const input = await body(request);
  const code = text(input.code, 20).toUpperCase().replace(/[^A-Z0-9]/g, "");
  const key = `link:${user.id}`;
  if (tooManyAttempts(key, 10)) throw new HttpError(429, "Too many tries. Wait 15 minutes and try again.");
  const child = code
    ? (db().prepare("SELECT id, parent_id FROM users WHERE link_code = ? AND role = 'student'").get(code) as
        | { id: string; parent_id: string }
        | undefined)
    : undefined;
  if (!child) {
    recordAttempt(key, WINDOW);
    throw new HttpError(404, "That code doesn't match a student. Check it on your child's Plans page.");
  }
  if (child.parent_id === user.id) return { ok: true };
  if (child.parent_id) throw new HttpError(409, "That student is already linked to another parent account.");
  checkRoom(user.id);
  db().prepare("UPDATE users SET parent_id = ? WHERE id = ?").run(user.id, child.id);
  return { ok: true };
};

/**
 * Starts a payment for a plan: a waiting payment row, then either a Stripe
 * Checkout page to send the payer to ("stripe" for one period by PayNow or
 * card, "subscription" to renew by card) or the PayNow transfer details
 * ("paynow"). One waiting payment per account: a new one replaces it.
 */
async function startPayment(payer: UserRow, child: Pick<UserRow, "id">, plan: Plan, choice: PayChoice, returnTo: string) {
  const method = choice === "paynow" ? "paynow" : "stripe";
  if (!plan.price) throw new HttpError(400, "That plan doesn't have a price yet. Please try again later.");
  if (method === "stripe" && !stripeReady()) throw new HttpError(400, "Online payment isn't set up yet. Use the PayNow transfer instead.");
  if (method === "paynow" && !billing().manualPayNow) throw new HttpError(400, "Please pay online.");
  if (choice === "subscription" && renewingSubscription(child.id)) {
    throw new HttpError(400, "This account already renews automatically. Turn off renewal first to switch plans.", "already-subscribed");
  }
  // A new choice replaces the waiting one. Paying online leaves a PayNow transfer waiting, as
  // the parent may already have sent it; the admin confirms or rejects that one as usual.
  db()
    .prepare(`UPDATE payments SET status = 'cancelled' WHERE child_id = ? AND status = 'waiting' AND kind != 'reset' ${method === "stripe" ? "AND method = 'stripe'" : ""}`)
    .run(child.id);
  // A promo code the student entered on their Plans page comes off this payment.
  const promo = unusedPromo(child.id);
  const amount = promo ? `${discounted(plan.price, promo.discount_percent)} (${promo.discount_percent}% off with ${promo.code})` : plan.price;
  const cents = priceCents(plan.price, promo?.discount_percent) ?? 0;
  const id = newId("pay");
  const reference = newReference();
  db()
    .prepare(
      "INSERT INTO payments (id, parent_id, child_id, plan_id, amount, reference, promo_code_id, status, method, amount_cents, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'waiting', ?, ?, ?)"
    )
    .run(id, payer.id, child.id, plan.id, amount, reference, promo?.id ?? "", method, cents, Date.now());
  let checkoutUrl: string | null = null;
  if (method === "stripe") {
    if (cents === 0) {
      // Fully covered by a promo code: nothing to pay, so it's confirmed now.
      settlePayment(db().prepare("SELECT * FROM payments WHERE id = ?").get(id) as unknown as PaymentRow, "Promo code");
    } else {
      try {
        const subscription = choice === "subscription" ? { fullCents: priceCents(plan.price) ?? cents, discountPercent: promo?.discount_percent ?? 0 } : undefined;
        checkoutUrl = await openCheckout({ id, reference, child_id: child.id }, plan, cents, returnTo, payer.email, subscription);
      } catch (error) {
        db().prepare("UPDATE payments SET status = 'cancelled' WHERE id = ?").run(id);
        throw error;
      }
    }
  }
  return { ...listPayments("p.id = ?", id)[0], checkoutUrl };
}

type PayChoice = "stripe" | "subscription" | "paynow";

function paymentMethod(value: unknown): PayChoice {
  return value === "stripe" || value === "subscription" ? value : "paynow";
}

/** A subscription that will charge again: active (or retrying a card) and not set to end. */
function renewingSubscription(childId: string) {
  return db()
    .prepare("SELECT * FROM subscriptions WHERE child_id = ? AND status IN ('active', 'trialing', 'past_due') AND cancel_at_period_end = 0")
    .get(childId) as SubscriptionRow | undefined;
}

/** The payer's subscriptions that haven't ended, for the Family and Plans pages. */
function subscriptionsOf(payerId: string): Subscription[] {
  const rows = db()
    .prepare("SELECT s.*, u.name AS child_name FROM subscriptions s LEFT JOIN users u ON u.id = s.child_id WHERE s.payer_id = ? AND s.status IN ('active', 'trialing', 'past_due', 'unpaid') ORDER BY s.created_at DESC")
    .all(payerId) as unknown as Array<SubscriptionRow & { child_name: string | null }>;
  const plans = getSetting<Plan[]>("plans");
  return rows.map((s) => ({
    id: s.id,
    childId: s.child_id,
    childName: s.child_name ?? "Removed account",
    planName: plans.find((p) => p.id === s.plan_id)?.name ?? s.plan_id,
    amount: sgd(s.cents),
    status: s.status === "past_due" || s.status === "unpaid" ? "card-problem" : "active",
    renews: !s.cancel_at_period_end,
    periodEnd: formatDate(s.current_period_end),
  }));
}

function ownSubscription(user: UserRow, id: string) {
  const sub = db().prepare("SELECT * FROM subscriptions WHERE id = ? AND payer_id = ?").get(id, user.id) as SubscriptionRow | undefined;
  if (!sub) throw new HttpError(404, "Subscription not found.");
  return sub;
}

/** Turns a subscription's automatic renewal off (it runs to the end of the paid period) or back on. */
const putRenewal: Handler = async ({ request, params, user }) => {
  const sub = ownSubscription(user, params.id);
  const input = await body(request);
  if (input.on === true && renewingSubscription(sub.child_id)) throw new HttpError(400, "Another plan already renews for this account.");
  await setRenewal(sub.id, input.on === true);
  return subscriptionsOf(user.id);
};

/** A Stripe page to change the card a subscription uses. */
const openCardPortal: Handler = async ({ params, user }) => {
  const sub = ownSubscription(user, params.id);
  if (!sub.customer) throw new HttpError(400, "Stripe hasn't linked a card to this subscription yet.");
  return { url: await cardPortal(sub.customer, user.role === "member" ? `${chatOrigin()}/plans` : `${appOrigin()}/family`) };
};

const requestPayment: Handler = async ({ request, user }) => {
  checkPaymentsOpen();
  const input = await body(request);
  const child = ownChild(user, text(input.childId, 60));
  const plan = getSetting<Plan[]>("plans").find((p) => p.id === input.planId);
  if (!plan || isTrialPlan(plan.id) || plan.id === CONTRIBUTOR_PLAN || !planIncludes(plan, "study")) throw new HttpError(400, "Pick a plan.");
  return startPayment(user, child, plan, paymentMethod(input.method), `${appOrigin()}/family`);
};

/** A parent buys their child a full limit reset, online only, at the price on the admin Payments screen. */
const buyChildReset: Handler = async ({ request, user }) => {
  checkPaymentsOpen();
  const child = ownChild(user, text((await body(request)).childId, 60));
  const price = billing().resetPrice;
  const cents = priceCents(price) ?? 0;
  if (!price || cents <= 0) throw new HttpError(400, "Limit resets aren't on sale right now.");
  if (!stripeReady()) throw new HttpError(400, "Online payment isn't set up yet, so resets can't be bought.");
  if (!planResettable(planOf(child), "full")) throw new HttpError(400, "Resets don't cover the free trial. Choose a plan instead.");
  db().prepare("UPDATE payments SET status = 'cancelled' WHERE child_id = ? AND status = 'waiting' AND kind = 'reset'").run(child.id);
  const id = newId("pay");
  const reference = newReference();
  db()
    .prepare(
      "INSERT INTO payments (id, parent_id, child_id, plan_id, amount, reference, status, method, amount_cents, kind, created_at) VALUES (?, ?, ?, ?, ?, ?, 'waiting', 'stripe', ?, 'reset', ?)"
    )
    .run(id, user.id, child.id, child.plan_id, price, reference, cents, Date.now());
  try {
    const plan = planOf(child);
    const checkoutUrl = await openCheckout({ id, reference, child_id: child.id }, plan, cents, `${appOrigin()}/family`, user.email, undefined, `Full limit reset for ${child.name}`);
    return { ...listPayments("p.id = ?", id)[0], checkoutUrl };
  } catch (error) {
    db().prepare("UPDATE payments SET status = 'cancelled' WHERE id = ?").run(id);
    throw error;
  }
};

const cancelPayment: Handler = ({ user, params }) => {
  db().prepare("UPDATE payments SET status = 'cancelled' WHERE id = ? AND parent_id = ? AND status = 'waiting'").run(params.id, user.id);
};

/* ---------- chat members: paying for themselves ---------- */

function checkMember(user: UserRow) {
  if (user.role !== "member") throw new HttpError(403, "Your plan is chosen and paid for by a parent on their Family page.", "not-member");
}

/** What a chat member needs on their Plans page: how to pay, and a payment waiting for the admin. */
const myBilling: Handler = ({ user }) => {
  const settings = billing();
  return {
    payNowName: settings.payNowName,
    payNowNumber: settings.payNowNumber,
    note: settings.note,
    paidDays: settings.paidDays,
    online: stripeReady(),
    manualPayNow: settings.manualPayNow,
    refunds: user.role === "member" ? refundOffers(user.id) : [],
    subscriptions: user.role === "member" ? subscriptionsOf(user.id) : [],
    waiting: user.role === "member" ? (listPayments("p.child_id = ? AND p.status = 'waiting' AND p.method = 'paynow'", user.id)[0] ?? null) : null,
  };
};

const payForSelf: Handler = async ({ request, user }) => {
  checkMember(user);
  checkPaymentsOpen();
  const input = await body(request);
  const plan = getSetting<Plan[]>("plans").find((p) => p.id === input.planId);
  if (!plan || isTrialPlan(plan.id) || plan.id === CONTRIBUTOR_PLAN || !planIncludes(plan, "chat")) throw new HttpError(400, "Pick a plan.");
  return startPayment(user, user, plan, paymentMethod(input.method), `${chatOrigin()}/plans`);
};

/** The payer is back from Stripe Checkout: ask Stripe how it went, so the time is added without waiting for the webhook. */
const checkOwnPayment: Handler = async ({ params, user }) => {
  const row = db().prepare("SELECT id, status, stripe_session FROM payments WHERE id = ? AND parent_id = ?").get(params.id, user.id) as
    | { id: string; status: string; stripe_session: string }
    | undefined;
  if (!row) throw new HttpError(404, "Payment not found.");
  return { status: await checkPayment(row) };
};

/** The payer asks for a refund on a recent payment (parents for their children, chat members for themselves). */
const askRefund: Handler = async ({ request, params, user }) => {
  const input = await body(request).catch(() => ({}) as Record<string, unknown>);
  return requestRefund(user, params.id, text(input.reason, 500));
};

/** Stripe's webhook. Public, but every delivery must carry Stripe's signature. */
const stripeWebhook: Handler = async ({ request }) => handleWebhook(await request.text(), request.headers.get("stripe-signature"));

const cancelOwnPayment: Handler = ({ user, params }) => {
  db().prepare("UPDATE payments SET status = 'cancelled' WHERE id = ? AND child_id = ? AND parent_id = ? AND status = 'waiting'").run(params.id, user.id, user.id);
};

/* ---------- admin: payments and trials ---------- */

const adminPayments: Handler = () => ({
  // Open Stripe checkouts confirm themselves, so only PayNow transfers wait for the admin.
  waiting: listPayments("p.status = 'waiting' AND p.method = 'paynow'"),
  recent: listPayments("p.status != 'waiting' AND p.created_at >= ?", Date.now() - 90 * 86_400_000).slice(0, 100),
  refunds: listPayments("p.refund_status IN ('requested', 'processing')"),
});

const decideAdminRefund: Handler = async ({ request, params, user }) => {
  const input = await body(request);
  const action = oneOf(input.action, ["refund", "manual", "decline"] as const, "Pick refund, paid back or decline.");
  await decideRefund(user, params.id, action, text(input.note, 300));
  return adminPayments({ request, params, user } as never);
};

function waitingPayment(id: string) {
  const row = db().prepare("SELECT * FROM payments WHERE id = ? AND status = 'waiting'").get(id) as PaymentRow | undefined;
  if (!row) throw new HttpError(404, "That payment isn't waiting any more.");
  return row;
}

const confirmPayment: Handler = ({ params, user }) => settlePayment(waitingPayment(params.id), user.name);

const rejectPayment: Handler = ({ params, user }) => {
  const row = waitingPayment(params.id);
  db().prepare("UPDATE payments SET status = 'rejected', decided_at = ?, decided_by = ? WHERE id = ?").run(Date.now(), user.name, row.id);
};

const getBilling: Handler = () => billing();

const putBilling: Handler = async ({ request }) => {
  const input = await body(request);
  const days = (value: unknown, fallback: number) => {
    const n = Math.round(Number(value));
    return Number.isFinite(n) && n >= 0 && n <= 366 ? n : fallback;
  };
  const settings: BillingSettings = {
    trialDays: days(input.trialDays, DEFAULT_BILLING.trialDays),
    trialPlan: planId(input.trialPlan, "Unknown trial plan."),
    chatTrialPlan: planId(input.chatTrialPlan ?? DEFAULT_BILLING.chatTrialPlan, "Unknown Chat site trial plan."),
    paidDays: Math.max(1, days(input.paidDays, DEFAULT_BILLING.paidDays)),
    payNowName: text(input.payNowName, 100),
    payNowNumber: text(input.payNowNumber, 40),
    note: text(input.note, 300),
    manualPayNow: input.manualPayNow !== false,
    resetPrice: text(input.resetPrice, 20),
  };
  setSetting("billing", settings);
  return settings;
};

/* ---------- the table ---------- */

const ROUTES: Array<[method: string, pattern: string, access: Access, handler: Handler]> = [
  ["GET", "/health", "public", () => ({ ok: true })],
  ["POST", "/auth/signup", "public", signUp],
  ["POST", "/auth/login", "public", signIn],
  ["POST", "/auth/login/code", "public", signInCode],
  ["POST", "/auth/forgot", "public", forgotPassword],
  ["POST", "/auth/reset", "public", resetPassword],
  ["POST", "/auth/logout", "public", signOut],
  ["GET", "/auth/session", "public", sessionInfo],

  ["GET", "/me", "active", getMe],
  ["PATCH", "/me", "active", patchMe],
  ["POST", "/me/delete", "signed-in", deleteMe],
  ["POST", "/me/2fa/setup", "active", setupTwoFactor],
  ["POST", "/me/2fa/enable", "active", enableTwoFactor],
  ["POST", "/me/2fa/disable", "active", disableTwoFactor],
  ["GET", "/me/usage", "student", myUsage],
  ["GET", "/me/resets", "student", getMyResets],
  ["POST", "/me/resets/redeem", "student", redeemMyResetCode],
  ["POST", "/me/resets/:id/use", "student", useMyReset],
  ["GET", "/tiers", "active", getTiers],
  ["GET", "/plans", "active", getPlans],
  ["POST", "/chat", "student", chat],
  ["GET", "/chats", "student", listChats],
  ["GET", "/chats/:id", "student", getChat],
  ["DELETE", "/chats/:id", "student", deleteChat],
  ["GET", "/study-sets", "student", listStudy],
  ["POST", "/study-sets", "student", createStudy],
  ["DELETE", "/study-sets/:id", "student", deleteStudy],
  ["GET", "/worksheets", "student", listSheets],
  ["POST", "/worksheets", "student", createSheet],
  ["GET", "/worksheets/:id/export", "student", exportSheet],
  ["DELETE", "/worksheets/:id", "student", deleteSheet],
  ["GET", "/tutoring", "student", listTutoring],
  ["POST", "/tutoring", "student", startTutoring],
  ["POST", "/tutoring/:id/reply", "student", replyTutoring],
  ["DELETE", "/tutoring/:id", "student", deleteTutoring],
  ["GET", "/syllabus", "student", listSyllabus],
  ["DELETE", "/syllabus/:id", "student", removeSyllabus],
  ["GET", "/syllabus/:id/file", "student", openSyllabus],
  ["POST", "/promo", "student", applyPromo],
  ["GET", "/practice/overview", "student", practiceOverview],
  ["POST", "/practice/drills", "student", startDrill],
  ["GET", "/practice/sessions/:id", "student", getPracticeSession],
  ["POST", "/practice/sessions/:id/answer", "student", answerDrill],
  ["PUT", "/practice/sessions/:id/responses", "student", saveResponses],
  ["POST", "/practice/sessions/:id/finish", "student", finishPractice],
  ["POST", "/practice/sessions/:id/report", "student", reportPracticeQuestion],
  ["GET", "/practice/papers", "student", listStudentPapers],
  ["POST", "/practice/papers/download", "student", downloadStudentPapers],
  ["POST", "/practice/papers/:id/start", "student", startStudentPaper],
  ["GET", "/practice/papers/:id/download", "student", downloadStudentPaper],
  ["POST", "/practice/papers/:id/unlock", "student", unlockStudentPaper],
  ["GET", "/points", "student", getPoints],
  ["GET", "/shop", "student", getShop],
  ["POST", "/shop/:id/buy", "student", buyShopItem],
  ["POST", "/shop/:id/equip", "student", equipShopItem],
  ["GET", "/games", "student", getGames],
  ["POST", "/games/:id/start", "student", startGame],
  ["POST", "/games/rounds/:id/finish", "student", finishGame],
  ["GET", "/relax", "student", getRelax],
  ["POST", "/relax/:id/start", "student", startRelax],
  ["POST", "/relax/plays/:id/beat", "student", beatRelax],

  ["GET", "/worlds", "student", ({ user }) => worlds.listWorlds(user)],
  ["POST", "/worlds", "student", async ({ user, request }) => worlds.createWorld(user, await body(request))],
  ["GET", "/worlds/:id", "student", ({ user, params }) => worlds.getWorld(user, params.id)],
  ["PATCH", "/worlds/:id", "student", async ({ user, params, request }) => worlds.editWorld(user, params.id, await body(request))],
  ["DELETE", "/worlds/:id", "student", ({ user, params }) => worlds.deleteWorld(user, params.id)],
  ["POST", "/worlds/:id/entries", "student", async ({ user, params, request }) => worlds.createEntry(user, params.id, await body(request))],
  ["PUT", "/worlds/:id/entries/:entry", "student", async ({ user, params, request }) => worlds.editEntry(user, params.id, params.entry, await body(request))],
  ["DELETE", "/worlds/:id/entries/:entry", "student", ({ user, params }) => worlds.deleteEntry(user, params.id, params.entry)],
  ["PUT", "/worlds/:id/map", "student", async ({ user, params, request }) => worlds.saveMap(user, params.id, await body(request))],
  ["PUT", "/worlds/:id/eras", "student", async ({ user, params, request }) => worlds.saveEras(user, params.id, await body(request))],
  ["GET", "/worlds/:id/chat", "student", ({ user, params }) => worlds.getChat(user, params.id)],
  ["DELETE", "/worlds/:id/chat", "student", ({ user, params }) => worlds.clearChat(user, params.id)],
  ["POST", "/worlds/:id/ask", "student", async ({ user, params, request }) => worlds.ask(user, params.id, await body(request))],
  ["POST", "/worlds/:id/check", "student", async ({ user, params, request }) => worlds.checkCanon(user, params.id, await body(request))],
  ["POST", "/worlds/:id/categories", "student", async ({ user, params, request }) => worlds.createCategory(user, params.id, await body(request))],
  ["PUT", "/worlds/:id/categories/:category", "student", async ({ user, params, request }) => worlds.editCategory(user, params.id, params.category, await body(request))],
  ["DELETE", "/worlds/:id/categories/:category", "student", async ({ user, params, request }) => worlds.deleteCategory(user, params.id, params.category, await body(request))],
  ["GET", "/worlds/:id/stories", "student", ({ user, params }) => stories.listStories(user, params.id)],
  ["POST", "/worlds/:id/stories", "student", async ({ user, params, request }) => stories.createStory(user, params.id, await body(request))],
  ["GET", "/worlds/:id/stories/:story", "student", ({ user, params }) => stories.getStory(user, params.id, params.story)],
  ["PATCH", "/worlds/:id/stories/:story", "student", async ({ user, params, request }) => stories.renameStory(user, params.id, params.story, await body(request))],
  ["DELETE", "/worlds/:id/stories/:story", "student", ({ user, params }) => stories.deleteStory(user, params.id, params.story)],
  ["PUT", "/worlds/:id/stories/:story/board", "student", async ({ user, params, request }) => stories.saveBoard(user, params.id, params.story, await body(request))],
  ["GET", "/worlds/:id/stories/:story/chapters/:chapter", "student", ({ user, params }) => stories.getText(user, params.id, params.story, params.chapter)],
  ["PUT", "/worlds/:id/stories/:story/chapters/:chapter", "student", async ({ user, params, request }) => stories.saveText(user, params.id, params.story, params.chapter, await body(request))],
  ["POST", "/worlds/:id/stories/:story/chapters/:chapter/help", "student", async ({ user, params, request }) => stories.helpWrite(user, params.id, params.story, params.chapter, await body(request))],
  ["GET", "/dictionary", "student", ({ user }) => stories.listWords(user)],
  ["POST", "/dictionary", "student", async ({ user, request }) => stories.addWord(user, await body(request))],
  ["PUT", "/dictionary/:word", "student", async ({ user, params, request }) => stories.editWord(user, params.word, await body(request))],
  ["DELETE", "/dictionary/:word", "student", ({ user, params }) => stories.deleteWord(user, params.word)],
  ["POST", "/worlds/:id/proposals/:proposal", "student", async ({ user, params, request }) => worlds.answerProposal(user, params.id, params.proposal, await body(request))],

  ["GET", "/family", "parent", getFamily],
  ["POST", "/family/children", "parent", addChild],
  ["POST", "/family/link", "parent", linkChild],
  ["POST", "/family/payments", "parent", requestPayment],
  ["DELETE", "/family/payments/:id", "parent", cancelPayment],
  ["POST", "/family/resets", "parent", buyChildReset],

  ["GET", "/billing", "student", myBilling],
  ["POST", "/billing/payments", "student", payForSelf],
  ["DELETE", "/billing/payments/:id", "student", cancelOwnPayment],
  ["POST", "/payments/:id/check", "active", checkOwnPayment],
  ["POST", "/payments/:id/refund", "active", askRefund],
  ["PUT", "/subscriptions/:id/renewal", "active", putRenewal],
  ["POST", "/subscriptions/:id/card", "active", openCardPortal],
  ["POST", "/stripe/webhook", "public", stripeWebhook],

  ["GET", "/admin/pending", "admin", listPending],
  ["POST", "/admin/accounts", "admin", addAccount],
  ["POST", "/admin/pending/:id/approve", "admin", approve],
  ["POST", "/admin/pending/:id/decline", "admin", decline],
  ["GET", "/admin/students", "admin", listStudents],
  ["GET", "/admin/parents", "admin", listParents],
  ["GET", "/admin/payments", "admin", adminPayments],
  ["POST", "/admin/payments/:id/confirm", "admin", confirmPayment],
  ["POST", "/admin/payments/:id/reject", "admin", rejectPayment],
  ["POST", "/admin/payments/:id/refund", "admin", decideAdminRefund],
  ["GET", "/admin/billing", "admin", getBilling],
  ["PUT", "/admin/billing", "admin", putBilling],
  ["PATCH", "/admin/students/:id", "admin", patchStudent],
  ["POST", "/admin/students/:id/resets", "admin", giveResets],
  ["GET", "/admin/reset-codes", "admin", getResetCodes],
  ["POST", "/admin/reset-codes", "admin", postResetCode],
  ["PATCH", "/admin/reset-codes/:id", "admin", patchResetCode],
  ["DELETE", "/admin/reset-codes/:id", "admin", removeResetCode],
  ["POST", "/admin/students/:id/syllabus", "admin", addSyllabus],
  ["DELETE", "/admin/students/:id", "admin", removeStudent],
  ["GET", "/admin/gateway", "admin", getGateway],
  ["PUT", "/admin/gateway", "admin", putGateway],
  ["POST", "/admin/test", "admin", testConnection],
  ["GET", "/admin/providers", "admin", getProviders],
  ["PUT", "/admin/providers", "admin", putProviders],
  ["PUT", "/admin/tiers", "admin", putTiers],
  ["GET", "/admin/prompts", "admin", listPrompts],
  ["POST", "/admin/prompts", "admin", postPrompt],
  ["POST", "/admin/prompts/:id/restore", "admin", restorePrompt],
  ["DELETE", "/admin/prompts", "admin", clearPromptHistory],
  ["DELETE", "/admin/prompts/:id", "admin", deletePromptVersion],
  ["PUT", "/admin/plans", "admin", putPlans],
  ["GET", "/admin/promo-codes", "admin", listPromos],
  ["POST", "/admin/promo-codes", "admin", addPromo],
  ["PATCH", "/admin/promo-codes/:id", "admin", patchPromo],
  ["DELETE", "/admin/promo-codes/:id", "admin", deletePromo],
  ["GET", "/admin/questions", "admin", listBank],
  ["POST", "/admin/questions", "admin", addBankQuestion],
  ["GET", "/admin/questions/coverage", "admin", bankCoverage],
  ["POST", "/admin/questions/review", "admin", reviewBank],
  ["POST", "/admin/questions/generate", "admin", generateBankQuestions],
  ["POST", "/admin/questions/duplicates", "admin", findBankDuplicates],
  ["POST", "/admin/questions/prune", "admin", pruneBankDuplicates],
  ["GET", "/admin/question-reports", "admin", listQuestionReports],
  ["POST", "/admin/question-reports/:id", "admin", resolveQuestionReports],
  ["GET", "/admin/templates", "admin", listTemplates],
  ["POST", "/admin/templates", "admin", addTemplate],
  ["POST", "/admin/templates/write", "admin", writeTemplates],
  ["POST", "/admin/templates/fill", "admin", fillFromTemplates],
  ["PUT", "/admin/templates/:id", "admin", editTemplate],
  ["DELETE", "/admin/templates/:id", "admin", deleteTemplate],
  ["POST", "/admin/templates/:id/status", "admin", setTemplateStatus],
  ["GET", "/admin/question-writer", "admin", getWriter],
  ["PUT", "/admin/question-writer", "admin", putWriter],
  ["POST", "/admin/question-writer/test", "admin", testWriter],
  ["PATCH", "/admin/questions/:id", "admin", editBankQuestion],
  ["POST", "/admin/questions/:id/revise", "admin", reviseBankQuestion],
  ["DELETE", "/admin/questions/:id", "admin", deleteBankQuestion],
  ["GET", "/admin/question-uploads", "admin", listBankUploads],
  ["POST", "/admin/question-uploads", "admin", uploadQuestions],
  ["DELETE", "/admin/question-uploads/:id", "admin", undoBankUpload],
  ["DELETE", "/admin/question-uploads/:id/file", "admin", deleteBankUpload],
  ["GET", "/admin/question-uploads/:id/pages/:page", "admin", bankPage],
  ["GET", "/admin/question-template.csv", "admin", bankTemplate],
  ["GET", "/admin/papers", "admin", listAdminPapers],
  ["POST", "/admin/papers", "admin", createAdminPaper],
  ["GET", "/admin/papers/:id", "admin", getAdminPaper],
  ["PATCH", "/admin/papers/:id", "admin", editAdminPaper],
  ["DELETE", "/admin/papers/:id", "admin", deleteAdminPaper],
  ["POST", "/admin/papers/:id/swap", "admin", swapPaperQuestion],
  ["POST", "/admin/papers/:id/fill-ai", "admin", fillPaperWithAI],
  ["POST", "/admin/papers/:id/duplicate", "admin", duplicateAdminPaper],
  ["GET", "/admin/papers/:id/download", "admin", downloadAdminPaper],
  ["GET", "/admin/usage", "admin", getUsage],
  ["GET", "/admin/access-log", "admin", () => adminLog()],
  ["GET", "/admin/spend", "admin", getSpend],
  ["PUT", "/admin/spend", "admin", putSpend],
];

/** Routes that cost more than a normal request, and the extra limit each one counts against. */
const HEAVY: Record<string, RateBucket> = {
  "POST /chat": "ai",
  "POST /worlds/:id/ask": "ai",
  "POST /worlds/:id/check": "ai",
  "POST /worlds/:id/stories/:story/chapters/:chapter/help": "ai",
  "POST /study-sets": "ai",
  "POST /worksheets": "ai",
  "POST /tutoring": "ai",
  "POST /tutoring/:id/reply": "ai",
  "POST /admin/students/:id/syllabus": "files",
  "POST /admin/question-uploads": "files",
  "POST /practice/drills": "ai",
  "POST /practice/sessions/:id/answer": "ai",
  "POST /practice/sessions/:id/finish": "ai",
  "POST /admin/papers/:id/fill-ai": "ai",
  "POST /admin/questions/generate": "ai",
  "POST /admin/questions/:id/revise": "ai",
  "POST /admin/templates/write": "ai",
  "POST /admin/templates/fill": "ai",
  "GET /practice/papers/:id/download": "files",
  "POST /practice/papers/download": "files",
  "GET /admin/papers/:id/download": "files",
  "GET /worksheets/:id/export": "files",
};

/** Largest request body accepted, in bytes: an upload plus room for the form around it. */
const MAX_BODY_BYTES = (MAX_UPLOAD_MB + 1) * 1024 * 1024;

function match(pattern: string, segments: string[]) {
  const parts = pattern.split("/").filter(Boolean);
  if (parts.length !== segments.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < parts.length; i++) {
    if (parts[i].startsWith(":")) params[parts[i].slice(1)] = segments[i];
    else if (parts[i] !== segments[i]) return null;
  }
  return params;
}

/** Changes must come from the app's own pages, not from another website. */
function sameSite(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export async function handle(request: Request, segments: string[]): Promise<Response> {
  try {
    const ip = clientIp(request);
    rateLimit("ip", ip);
    // Refuse oversized bodies before reading them, so a huge upload can't fill the server's memory.
    // A body sent in chunks has no stated size to check, and the app's own pages never send one.
    if (request.headers.has("transfer-encoding")) throw new HttpError(411, "That request couldn't be read.");
    if (Number(request.headers.get("content-length")) > MAX_BODY_BYTES) {
      throw new HttpError(413, `Files must be ${MAX_UPLOAD_MB} MB or smaller.`);
    }
    for (const [method, pattern, access, handler] of ROUTES) {
      if (method !== request.method) continue;
      const params = match(pattern, segments);
      if (!params) continue;
      // Outside ADMIN_ALLOWED_IPS the admin routes don't exist, so they don't even confirm there's a panel.
      if (access === "admin" && !adminIpAllowed(ip)) throw new HttpError(404, "Not found.");
      if (method !== "GET" && !sameSite(request)) throw new HttpError(403, "That request came from another site.");
      const user = requireAccess(request, access) as UserRow;
      if (user) {
        rateLimit("user", user.id);
        const heavy = HEAVY[`${method} ${pattern}`];
        // The admin's own uploads and downloads (question papers, syllabus files) aren't capped per minute:
        // only the admin can send them, and a stack of papers shouldn't be held up. AI jobs still are.
        const adminFiles = heavy === "files" && access === "admin";
        if (heavy && !adminFiles) rateLimit(heavy, user.id);
        // Many accounts from one address can't add up to more AI than RATE_LIMITS.aiIp allows.
        if (heavy === "ai") rateLimit("aiIp", ip);
      }
      if (access === "admin" && method !== "GET") logAdmin(user.id, ip, `${method} /${segments.join("/")}`);
      const result = await handler({ request, url: new URL(request.url), user, params });
      if (result instanceof Response) return result;
      return Response.json(result ?? { ok: true }, { headers: { "cache-control": "no-store" } });
    }
    throw new HttpError(404, "Not found.");
  } catch (error) {
    if (error instanceof RateLimited) {
      return Response.json(
        { error: error.message, code: error.code },
        { status: 429, headers: { "retry-after": String(error.retryAfterSeconds) } }
      );
    }
    if (error instanceof HttpError) {
      return Response.json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error("[api]", error);
    return Response.json({ error: "Something went wrong on the server. Please try again." }, { status: 500 });
  }
}
