/**
 * The app's database: one SQLite file in DATA_DIR (./data by default,
 * /data in Docker). Tables are created the first time the server starts.
 */
import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { DEFAULT_MULTIPLIERS } from "@/lib/limits";
import { CONTRIBUTOR_PLAN } from "@/lib/products";
import { DEFAULT_PROMPTS, PROMPT_BLOCKS } from "@/lib/prompts";
import type { Plan, SpendSettings, TierId, TierSettings } from "@/lib/types";
import { hashPassword, newId, verifyPassword } from "./crypto";
import { canonicalEmail } from "./signup-checks";

export const DATA_DIR = path.resolve(/*turbopackIgnore: true*/ process.env.DATA_DIR || "./data");
export const FILES_DIR = path.join(DATA_DIR, "files");

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'student',
  status TEXT NOT NULL DEFAULT 'waiting',
  plan_id TEXT NOT NULL DEFAULT 'studylite',
  region TEXT NOT NULL DEFAULT 'Singapore',
  level TEXT NOT NULL DEFAULT '',
  profile TEXT NOT NULL DEFAULT '{}',
  parent_id TEXT NOT NULL DEFAULT '',
  trial_ends_at INTEGER NOT NULL DEFAULT 0,
  paid_until INTEGER NOT NULL DEFAULT 0,
  link_code TEXT NOT NULL DEFAULT '',
  totp_secret TEXT NOT NULL DEFAULT '',
  totp_pending TEXT NOT NULL DEFAULT '',
  totp_last_step INTEGER NOT NULL DEFAULT 0,
  email_canonical TEXT NOT NULL DEFAULT '',
  signup_flags TEXT NOT NULL DEFAULT '[]',
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  parent_id TEXT NOT NULL,
  child_id TEXT NOT NULL,
  plan_id TEXT NOT NULL,
  amount TEXT NOT NULL,
  reference TEXT NOT NULL UNIQUE,
  promo_code_id TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'waiting',
  created_at INTEGER NOT NULL,
  decided_at INTEGER,
  decided_by TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS payments_by_status ON payments (status, created_at);
CREATE TABLE IF NOT EXISTS subscriptions (
  id TEXT PRIMARY KEY,
  payer_id TEXT NOT NULL,
  child_id TEXT NOT NULL,
  plan_id TEXT NOT NULL,
  customer TEXT NOT NULL DEFAULT '',
  cents INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL,
  cancel_at_period_end INTEGER NOT NULL DEFAULT 0,
  current_period_end INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS subscriptions_by_child ON subscriptions (child_id, status);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_by_user ON sessions (user_id);
CREATE TABLE IF NOT EXISTS admin_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  ip TEXT NOT NULL,
  action TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS admin_log_by_time ON admin_log (created_at);
CREATE INDEX IF NOT EXISTS admin_log_by_ip ON admin_log (user_id, ip);
CREATE TABLE IF NOT EXISTS password_resets (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS password_resets_by_user ON password_resets (user_id);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS providers (
  id TEXT PRIMARY KEY,
  position INTEGER NOT NULL,
  name TEXT NOT NULL,
  base_url TEXT NOT NULL,
  key_enc TEXT,
  key_last4 TEXT,
  models TEXT NOT NULL DEFAULT '',
  enabled INTEGER NOT NULL DEFAULT 1,
  last_test TEXT
);
CREATE TABLE IF NOT EXISTS prompt_versions (
  id TEXT PRIMARY KEY,
  block TEXT NOT NULL,
  text TEXT NOT NULL,
  saved_at INTEGER NOT NULL,
  saved_by TEXT NOT NULL,
  current INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS items (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  data TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS items_by_user ON items (user_id, kind, updated_at);
CREATE TABLE IF NOT EXISTS syllabus_docs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  subject TEXT NOT NULL,
  level TEXT NOT NULL,
  size INTEGER NOT NULL,
  text TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS usage (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  mode TEXT NOT NULL,
  tier TEXT NOT NULL,
  model TEXT NOT NULL,
  provider TEXT NOT NULL,
  tokens_in INTEGER NOT NULL DEFAULT 0,
  tokens_out INTEGER NOT NULL DEFAULT 0,
  cost REAL NOT NULL DEFAULT 0,
  units REAL NOT NULL DEFAULT 0,
  ok INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS usage_by_time ON usage (created_at);
CREATE INDEX IF NOT EXISTS usage_by_user ON usage (user_id, created_at);
CREATE TABLE IF NOT EXISTS promo_codes (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  discount_percent INTEGER NOT NULL,
  uses_allowed INTEGER NOT NULL,
  used INTEGER NOT NULL DEFAULT 0,
  expires TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1
);
-- Every free trial ever given, kept when an account is deleted, so deleting
-- and re-making an account (or a parent's child) doesn't give a new trial.
CREATE TABLE IF NOT EXISTS trial_grants (
  email TEXT PRIMARY KEY,
  parent_id TEXT NOT NULL DEFAULT '',
  granted_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS promo_redemptions (
  code_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  redeemed_at INTEGER NOT NULL,
  payment_id TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (code_id, user_id)
);
CREATE TABLE IF NOT EXISTS questions (
  id TEXT PRIMARY KEY,
  subject TEXT NOT NULL,
  level TEXT NOT NULL,
  topic TEXT NOT NULL,
  difficulty INTEGER NOT NULL,
  type TEXT NOT NULL,
  data TEXT NOT NULL,
  source TEXT NOT NULL,
  upload_id TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS questions_by_topic ON questions (subject, level, topic, difficulty, status);
CREATE INDEX IF NOT EXISTS questions_by_upload ON questions (upload_id);
CREATE TABLE IF NOT EXISTS question_templates (
  id TEXT PRIMARY KEY,
  subject TEXT NOT NULL,
  level TEXT NOT NULL,
  topic TEXT NOT NULL,
  difficulty INTEGER NOT NULL,
  spec TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS templates_by_topic ON question_templates (subject, level, topic, status);
CREATE TABLE IF NOT EXISTS question_reports (
  id TEXT PRIMARY KEY,
  question_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open',
  pulled INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  resolved_at INTEGER
);
CREATE INDEX IF NOT EXISTS reports_by_question ON question_reports (question_id, status);
CREATE UNIQUE INDEX IF NOT EXISTS reports_one_open ON question_reports (question_id, user_id) WHERE status = 'open';
CREATE INDEX IF NOT EXISTS reports_by_user ON question_reports (user_id, created_at);
CREATE TABLE IF NOT EXISTS papers (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  subject TEXT NOT NULL,
  level TEXT NOT NULL,
  duration_min INTEGER NOT NULL DEFAULT 0,
  unlock_cost INTEGER NOT NULL DEFAULT 0,
  difficulty INTEGER NOT NULL DEFAULT 2,
  status TEXT NOT NULL,
  sections TEXT NOT NULL,
  shortfalls TEXT NOT NULL DEFAULT '[]',
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS papers_by_level ON papers (subject, level, status);
CREATE TABLE IF NOT EXISTS practice_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  subject TEXT NOT NULL,
  level TEXT NOT NULL,
  paper_id TEXT NOT NULL DEFAULT '',
  questions TEXT NOT NULL,
  responses TEXT NOT NULL DEFAULT '{}',
  marked TEXT NOT NULL DEFAULT '[]',
  duration_min INTEGER NOT NULL DEFAULT 0,
  started_at INTEGER NOT NULL,
  finished_at INTEGER,
  score REAL NOT NULL DEFAULT 0,
  max_score REAL NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS practice_sessions_by_user ON practice_sessions (user_id, started_at);
CREATE INDEX IF NOT EXISTS sessions_by_paper ON practice_sessions (paper_id, user_id);
CREATE TABLE IF NOT EXISTS attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  question_id TEXT NOT NULL,
  subject TEXT NOT NULL,
  topic TEXT NOT NULL,
  marks_got REAL NOT NULL,
  marks_max REAL NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS attempts_by_user ON attempts (user_id, created_at);
CREATE INDEX IF NOT EXISTS attempts_by_question ON attempts (question_id);
CREATE TABLE IF NOT EXISTS point_ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  delta INTEGER NOT NULL,
  reason TEXT NOT NULL,
  ref TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  session_id TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS points_once ON point_ledger (user_id, reason, ref);
-- Limit resets (see ./resets.ts): kind 'fiveHour' or 'full'; source 'points', 'payment', 'admin' or 'code'.
CREATE TABLE IF NOT EXISTS limit_resets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  source TEXT NOT NULL,
  ref TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  used_at INTEGER
);
CREATE INDEX IF NOT EXISTS limit_resets_by_user ON limit_resets (user_id, used_at);
CREATE TABLE IF NOT EXISTS reset_codes (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE COLLATE NOCASE,
  kind TEXT NOT NULL,
  uses_allowed INTEGER NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1,
  created_by TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS reset_code_uses (
  code_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  reset_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (code_id, user_id)
);
CREATE INDEX IF NOT EXISTS points_by_user ON point_ledger (user_id, created_at);
CREATE TABLE IF NOT EXISTS inventory (
  user_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  equipped INTEGER NOT NULL DEFAULT 0,
  acquired_at INTEGER NOT NULL,
  expires_at INTEGER,
  PRIMARY KEY (user_id, item_id, acquired_at)
);
CREATE INDEX IF NOT EXISTS inventory_by_user ON inventory (user_id, item_id);
CREATE TABLE IF NOT EXISTS topic_mastery (
  user_id TEXT NOT NULL,
  subject TEXT NOT NULL,
  topic TEXT NOT NULL,
  score REAL NOT NULL,
  attempts INTEGER NOT NULL,
  last_seen INTEGER NOT NULL,
  PRIMARY KEY (user_id, subject, topic)
);
CREATE TABLE IF NOT EXISTS relax_plays (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  game TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  last_seen INTEGER NOT NULL,
  used_ms INTEGER NOT NULL DEFAULT 0,
  score INTEGER
);
-- Worldbuilder (see ./worlds.ts). The *_rev numbers go up with each save, so a stale tab can't overwrite a newer one.
-- user_id is the world's owner on everything in it, whoever wrote it.
CREATE TABLE IF NOT EXISTS worlds (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  genre TEXT NOT NULL DEFAULT '',
  premise TEXT NOT NULL DEFAULT '',
  map TEXT NOT NULL DEFAULT '[]',
  map_rev INTEGER NOT NULL DEFAULT 0,
  eras TEXT NOT NULL DEFAULT '[]',
  eras_rev INTEGER NOT NULL DEFAULT 0,
  categories TEXT NOT NULL DEFAULT '[]',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS worlds_by_user ON worlds (user_id, updated_at);
CREATE TABLE IF NOT EXISTS world_entries (
  id TEXT PRIMARY KEY,
  world_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  type TEXT NOT NULL,
  name TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  year INTEGER,
  year_end INTEGER,
  date_label TEXT NOT NULL DEFAULT '',
  facts TEXT NOT NULL DEFAULT '[]',
  links TEXT NOT NULL DEFAULT '[]',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS world_entries_by_world ON world_entries (world_id, name);
CREATE INDEX IF NOT EXISTS world_entries_by_user ON world_entries (user_id);
-- Stories set in a world (see ./stories.ts). The board is the storyboard: chapters, each with its scenes.
CREATE TABLE IF NOT EXISTS world_stories (
  id TEXT PRIMARY KEY,
  world_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  board TEXT NOT NULL DEFAULT '[]',
  board_rev INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS world_stories_by_world ON world_stories (world_id, updated_at);
CREATE INDEX IF NOT EXISTS world_stories_by_user ON world_stories (user_id);
-- What's written in each chapter. gone_at is when its chapter left the board; undo brings it back, and it's removed for good after a while.
CREATE TABLE IF NOT EXISTS world_texts (
  story_id TEXT NOT NULL,
  chapter_id TEXT NOT NULL,
  world_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  text TEXT NOT NULL,
  words INTEGER NOT NULL,
  rev INTEGER NOT NULL,
  gone_at INTEGER,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (story_id, chapter_id)
);
CREATE INDEX IF NOT EXISTS world_texts_by_world ON world_texts (world_id);
CREATE INDEX IF NOT EXISTS world_texts_by_user ON world_texts (user_id);
-- People invited to someone else's world (see ./people.ts). user_id is empty until the person with that email joins.
CREATE TABLE IF NOT EXISTS world_members (
  id TEXT PRIMARY KEY,
  world_id TEXT NOT NULL,
  email TEXT NOT NULL,
  user_id TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  UNIQUE (world_id, email)
);
CREATE INDEX IF NOT EXISTS world_members_by_user ON world_members (user_id);
CREATE INDEX IF NOT EXISTS world_members_by_email ON world_members (email);
-- People waiting for Study, from the main website.
CREATE TABLE IF NOT EXISTS waitlist (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL
);
-- Someone's personal dictionary, shared by all their worlds.
CREATE TABLE IF NOT EXISTS world_words (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  word TEXT NOT NULL,
  word_key TEXT NOT NULL,
  meaning TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  UNIQUE (user_id, word_key)
);
CREATE INDEX IF NOT EXISTS relax_plays_by_user ON relax_plays (user_id, started_at);
CREATE TABLE IF NOT EXISTS question_uploads (
  id TEXT PRIMARY KEY,
  admin_id TEXT NOT NULL,
  file_name TEXT NOT NULL,
  subject TEXT NOT NULL,
  level TEXT NOT NULL,
  status TEXT NOT NULL,
  found INTEGER NOT NULL DEFAULT 0,
  problems TEXT NOT NULL DEFAULT '[]',
  page_files TEXT NOT NULL DEFAULT '[]',
  created_at INTEGER NOT NULL
);
`;

const DEFAULT_TIERS: TierSettings = {
  defaultTier: "standard",
  tiers: [
    { id: "lite", name: "Lite", blurb: "Short, fast answers", enabled: true, modelId: "", maxReplyTokens: "", inputPricePerM: "", outputPricePerM: "", usageMultiplier: DEFAULT_MULTIPLIERS.lite },
    { id: "standard", name: "Standard", blurb: "Step-by-step help", enabled: true, modelId: "", maxReplyTokens: "", inputPricePerM: "", outputPricePerM: "", usageMultiplier: DEFAULT_MULTIPLIERS.standard },
    { id: "pro", name: "Pro", blurb: "In-depth worked solutions", enabled: true, modelId: "", maxReplyTokens: "", inputPricePerM: "", outputPricePerM: "", usageMultiplier: DEFAULT_MULTIPLIERS.pro },
  ],
};

/**
 * Usage limits are in usage units (tokens x tier multiplier, see
 * src/lib/limits.ts). With Standard at 3x and Pro at 6x, a unit costs about
 * the same on either tier. Per day is 40% of the week and every 5 hours 25%,
 * so a long homework sitting isn't cut short; the weekly limit is what keeps
 * the cost down. Plus has no 5-hour limit. On weekday evenings (PEAK_HOURS), usage on Light and
 * Standard counts 1.5x; Plus has no peak rate.
 */
const windows = (weekly: number) => ({ fiveHour: weekly / 4, daily: (weekly * 2) / 5, weekly, total: 0 });
/** Plus (and Contributor) have no 5-hour limit: only the day and the week. */
const noFiveHour = (weekly: number) => ({ ...windows(weekly), fiveHour: 0 });
const PEAK = 1.5;
const STUDY: Plan["products"] = ["study"];
const BOTH: Plan["products"] = ["study", "chat"];
const ALL_TIERS: Plan["tiers"] = ["lite", "standard", "pro"];
/**
 * Three plans (Dec 2026), each priced with about S$0.60 to cover card,
 * PayNow and Stripe Billing fees. Standard has 3x Light's usage and Plus 8x.
 */
export const DEFAULT_PLANS: Plan[] = [
  { id: "trial", name: "Free trial", price: "", limits: { fiveHour: 0, daily: 0, weekly: 0, total: 150_000 }, tiers: ["lite", "standard"], tutoring: false, practice: true, allPapers: true, peakMultiplier: PEAK, openChats: 2, products: BOTH },
  { id: "studylite", name: "Light", price: "S$6", limits: windows(500_000), tiers: ["lite"], tutoring: false, practice: false, allPapers: false, peakMultiplier: PEAK, openChats: 3, products: STUDY },
  { id: "standard", name: "Standard", price: "S$11", limits: windows(1_500_000), tiers: ["lite", "standard"], tutoring: true, practice: true, allPapers: true, peakMultiplier: PEAK, openChats: 6, products: BOTH },
  { id: "plus", name: "Plus", price: "S$22", limits: noFiveHour(4_000_000), tiers: ALL_TIERS, tutoring: true, practice: true, allPapers: true, peakMultiplier: 1, openChats: 10, products: BOTH },
  // Not sold: the admin's plan, which the admin can also give testers.
  { id: "contributor", name: "Contributor", price: "", limits: noFiveHour(4_000_000), tiers: ALL_TIERS, tutoring: true, practice: true, allPapers: true, peakMultiplier: 1, openChats: 10, products: BOTH },
];

/** SHA-256 of earlier default prompts, so untouched ones are swapped for the current text. */
const OLD_DEFAULT_PROMPT_HASHES = new Set([
  "3e2007437e2d16c89fd4313408fb77683c29a8539eab6511e9653214fb0c7610",
  "afa867e194360bcb1822238c05ead8f2adcd32e41106264cfcf9d234196ac989",
  "a17d989062fe02a01a9c335ba6a9e055531bf74fafa0c3bc9d1acf9644e7b487",
  "682105359873766b7d0f79467987c3043158e86e8c80584e99b20c176e18f01e",
  // The defaults before the prompts were cut down again (Nov 2026).
  "ca8064e85aa9b21a1b28bdf1a948a5547e2e9dc3295c1acf5889ea1d823b2b8b",
  "5db56be9f8a9550a21ff7ad702d121c0c5647ef63f8ec93ec5c211a1b9e8356b",
  "106db5d192a3a7571655c3343a0f9bae8ddf3a6b6dec5e353e5caafac3779677",
  "95a72336985fccf42b57bf38feb18b7d68015be71ca6a484164ffaeca680b77c",
  "483ece09554b1b644240ee62f1919fcef745772457ff3073562324a98aa4e50e",
  "12664a2d8eab6fc377aac0244e22a2f4f1348904c505b844254d2abea241bbd8",
  "0b3a371adb89172faef530d6f3668d0ead9ec3b7732cd9118359546c0e44b63f",
  // The defaults before the level rules moved into their own blocks (Nov 2026).
  "56804f4415e56104d5843e8c8756ef7e9d3215925e5861b707677c156489822e",
  "457e915640d25c6c99c1de55651326d9644ee8e2369977b41e9fef9bfe554a9b",
  "353274913fdfbcd0eb2d07ea01f90c14cf35049a047b2e0e20908e3373a49365",
  "691912b3d0a35e91406c63e8236a2daf44771e7ce1858796826bb52224939cf1",
  // The defaults before the replies were made longer and more detailed (Dec 2026).
  "1721c15e793408c2cb900730e23f5d94e208df07417156af85a1d7499f6030d8",
  "2da8f14ff4b20484a33cb9d9eaab1dadba8722f6240931b16a71dca6a51d20fe",
  "85c258679d8f4544a335d9ad95885be3459eaa5179db9e2348b12e8c39cd9a50",
  "c2543ceeef81443620013e7a6e29f6003576fd74684ad4acc09d9cfb5bdb909e",
  "3ec73811b702e3eec0d1017d1bc7392a484478a20a509321130a03a83a79082b",
  "210920c7cbc7d2bef8841c4b59c1da260bec035965614c027a69907aa6426297",
  "ee52e808d9349c821678e378e931cfbf42ca57bfe9f1ef8797aec98dd911dbde",
  "1057f0f008b79c314497e063ce8443ad52c1840eacdc2c472601d7f680912151",
  "63923d76c4da7f5e35776f64ae77674b7d22724f7b3fb0971b351a024b7751b3",
]);

const DEFAULT_SPEND: SpendSettings = { monthlyLimit: "", alertPercent: "80", blockAtLimit: true };

export interface StoredGateway {
  url: string;
  keyEnc: string | null;
  keyLast4: string | null;
  autoFailover: boolean;
}

/**
 * The admin's own model for writing bank questions: an OpenAI-compatible
 * address on their computer or a GPU they rent. Bank questions are only
 * ever sent here, never to the shared gateway or providers.
 */
export interface StoredWriter {
  url: string;
  keyEnc: string | null;
  keyLast4: string | null;
  model: string;
  maxTokens?: number;
}

const DEFAULTS: Record<string, unknown> = {
  tiers: DEFAULT_TIERS,
  plans: DEFAULT_PLANS,
  spend: DEFAULT_SPEND,
  gateway: { url: "", keyEnc: null, keyLast4: null, autoFailover: true } satisfies StoredGateway,
  question_writer: { url: "", keyEnc: null, keyLast4: null, model: "" } satisfies StoredWriter,
};

const holder = globalThis as unknown as { __appDb?: DatabaseSync };

/** Opens the database on first use, so nothing runs while the app is being built. */
export function db(): DatabaseSync {
  if (holder.__appDb) return holder.__appDb;
  mkdirSync(FILES_DIR, { recursive: true });
  const conn = new DatabaseSync(path.join(DATA_DIR, "app.db"));
  conn.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;");
  conn.exec(SCHEMA);
  upgrade(conn);
  holder.__appDb = conn;
  seed(conn);
  return conn;
}

/**
 * Brings a database made by an older version of the app up to date.
 * Each step checks first, so running it again changes nothing.
 */
function upgrade(conn: DatabaseSync) {
  const columns = conn.prepare("PRAGMA table_info(users)").all() as Array<{ name: string }>;
  if (!columns.some((c) => c.name === "level")) {
    conn.exec("ALTER TABLE users ADD COLUMN level TEXT NOT NULL DEFAULT ''");
  }
  if (!columns.some((c) => c.name === "profile")) {
    conn.exec("ALTER TABLE users ADD COLUMN profile TEXT NOT NULL DEFAULT '{}'");
  }
  const promoColumns = conn.prepare("PRAGMA table_info(promo_redemptions)").all() as Array<{ name: string }>;
  if (!promoColumns.some((c) => c.name === "payment_id")) {
    conn.exec("ALTER TABLE promo_redemptions ADD COLUMN payment_id TEXT NOT NULL DEFAULT ''");
  }
  // Parents, free trials and payments.
  for (const [name, type] of [
    ["parent_id", "TEXT NOT NULL DEFAULT ''"],
    ["trial_ends_at", "INTEGER NOT NULL DEFAULT 0"],
    ["paid_until", "INTEGER NOT NULL DEFAULT 0"],
    ["link_code", "TEXT NOT NULL DEFAULT ''"],
    // Two-step sign-in (see ./totp.ts). Secrets are encrypted, like API keys.
    ["totp_secret", "TEXT NOT NULL DEFAULT ''"],
    ["totp_pending", "TEXT NOT NULL DEFAULT ''"],
    ["totp_last_step", "INTEGER NOT NULL DEFAULT 0"],
    // Spotting one person behind many accounts (see ./signup-checks.ts).
    ["email_canonical", "TEXT NOT NULL DEFAULT ''"],
    ["signup_flags", "TEXT NOT NULL DEFAULT '[]'"],
  ] as const) {
    if (columns.some((c) => c.name === name)) continue;
    conn.exec(`ALTER TABLE users ADD COLUMN ${name} ${type}`);
    // Students approved before trials existed get a 7-day trial from now, so nobody is locked out by the upgrade.
    if (name === "trial_ends_at") {
      conn.prepare("UPDATE users SET trial_ends_at = ? WHERE role = 'student' AND status != 'waiting'").run(Date.now() + 7 * 86_400_000);
    }
  }
  // Trials given before trial_grants existed count as given.
  conn.exec("INSERT OR IGNORE INTO trial_grants (email, parent_id, granted_at) SELECT email, parent_id, created_at FROM users WHERE trial_ends_at > 0");
  // Accounts from before email_canonical: fill it in, and count their trials against that inbox too.
  const unfilled = conn.prepare("SELECT id, email FROM users WHERE email_canonical = ''").all() as Array<{ id: string; email: string }>;
  if (unfilled.length > 0) {
    const fill = conn.prepare("UPDATE users SET email_canonical = ? WHERE id = ?");
    for (const u of unfilled) fill.run(canonicalEmail(u.email), u.id);
    const grants = conn.prepare("SELECT email, parent_id, granted_at FROM trial_grants WHERE parent_id = ''").all() as Array<{
      email: string;
      parent_id: string;
      granted_at: number;
    }>;
    const grant = conn.prepare("INSERT OR IGNORE INTO trial_grants (email, parent_id, granted_at) VALUES (?, '', ?)");
    for (const g of grants) grant.run(canonicalEmail(g.email), g.granted_at);
  }
  conn.exec("CREATE INDEX IF NOT EXISTS users_by_canonical_email ON users (email_canonical)");
  // Singapore is the only region for now.
  conn.exec("UPDATE users SET region = 'Singapore' WHERE region = ''");

  // Replace the first draft's prompts (with [APP NAME]-style blanks) if nobody has edited them.
  const now = Date.now();
  for (const block of ["shared", "lite", "standard", "pro"] as const) {
    const current = conn
      .prepare("SELECT id, text, saved_by FROM prompt_versions WHERE block = ? AND current = 1 ORDER BY saved_at DESC LIMIT 1")
      .get(block) as { id: string; text: string; saved_by: string } | undefined;
    const untouchedDraft = current?.saved_by === "Default" && /\[(APP NAME|REGION|LEVELS|LATEX OR PLAIN TEXT|ADD A LOCAL HELPLINE)\]|\[\d+\]/.test(current.text);
    if (untouchedDraft) {
      conn.prepare("UPDATE prompt_versions SET current = 0 WHERE block = ?").run(block);
      conn
        .prepare("INSERT INTO prompt_versions (id, block, text, saved_at, saved_by, current) VALUES (?, ?, ?, ?, 'Default', 1)")
        .run(newId("v"), block, DEFAULT_PROMPTS[block], now);
    }
  }

  // Swap earlier default prompts for the current ones, if nobody has edited them.
  for (const block of PROMPT_BLOCKS) {
    const current = conn
      .prepare("SELECT text, saved_by FROM prompt_versions WHERE block = ? AND current = 1 ORDER BY saved_at DESC LIMIT 1")
      .get(block) as { text: string; saved_by: string } | undefined;
    const hash = current ? createHash("sha256").update(current.text).digest("hex") : "";
    if (current?.saved_by === "Default" && OLD_DEFAULT_PROMPT_HASHES.has(hash)) {
      conn.prepare("UPDATE prompt_versions SET current = 0 WHERE block = ?").run(block);
      conn
        .prepare("INSERT INTO prompt_versions (id, block, text, saved_at, saved_by, current) VALUES (?, ?, ?, ?, 'Default', 1)")
        .run(newId("v"), block, DEFAULT_PROMPTS[block], now);
    }
  }

  // Add any prompt block that's new in this version (e.g. the primary blocks), with its default text.
  if (conn.prepare("SELECT 1 FROM prompt_versions LIMIT 1").get()) {
    for (const block of PROMPT_BLOCKS) {
      const has = conn.prepare("SELECT 1 FROM prompt_versions WHERE block = ? LIMIT 1").get(block);
      if (!has) {
        conn
          .prepare("INSERT INTO prompt_versions (id, block, text, saved_at, saved_by, current) VALUES (?, ?, ?, ?, 'Default', 1)")
          .run(newId("v"), block, DEFAULT_PROMPTS[block], now);
      }
    }
  }

  // Online payments through Stripe Checkout (see ./stripe.ts).
  const paymentColumns = conn.prepare("PRAGMA table_info(payments)").all() as Array<{ name: string }>;
  for (const [name, type] of [
    ["method", "TEXT NOT NULL DEFAULT 'paynow'"],
    ["stripe_session", "TEXT NOT NULL DEFAULT ''"],
    ["amount_cents", "INTEGER NOT NULL DEFAULT 0"],
    // Refunds (see ./refunds.ts): '' none, 'requested', 'processing', 'refunded' or 'declined'.
    ["refund_status", "TEXT NOT NULL DEFAULT ''"],
    ["refund_cents", "INTEGER NOT NULL DEFAULT 0"],
    ["refund_used_percent", "REAL NOT NULL DEFAULT 0"],
    ["refund_reason", "TEXT NOT NULL DEFAULT ''"],
    ["refund_note", "TEXT NOT NULL DEFAULT ''"],
    ["refund_ref", "TEXT NOT NULL DEFAULT ''"],
    ["refund_requested_at", "INTEGER"],
    ["refund_decided_at", "INTEGER"],
    // Subscriptions (see ./stripe.ts): 'once' or 'subscription', and the Stripe ids of a renewal.
    ["kind", "TEXT NOT NULL DEFAULT 'once'"],
    ["stripe_subscription", "TEXT NOT NULL DEFAULT ''"],
    ["stripe_invoice", "TEXT NOT NULL DEFAULT ''"],
    ["stripe_payment_intent", "TEXT NOT NULL DEFAULT ''"],
    // The plan the account was on before this payment, so a refund can put it back.
    ["plan_before", "TEXT NOT NULL DEFAULT ''"],
    // How much of the account's paid time is from this payment, in ms on its plan now; NULL on payments from before this was kept.
    ["added_ms", "INTEGER"],
  ] as const) {
    if (!paymentColumns.some((c) => c.name === name)) conn.exec(`ALTER TABLE payments ADD COLUMN ${name} ${type}`);
  }
  conn.exec("CREATE INDEX IF NOT EXISTS payments_by_stripe_session ON payments (stripe_session)");
  // Each Stripe invoice is one payment, so a webhook sent twice can't add the days twice.
  conn.exec("CREATE UNIQUE INDEX IF NOT EXISTS payments_by_stripe_invoice ON payments (stripe_invoice) WHERE stripe_invoice != ''");

  // Question uploads keep the page images of scanned papers and photos.
  const questionColumns = conn.prepare("PRAGMA table_info(questions)").all() as Array<{ name: string }>;
  if (!questionColumns.some((c) => c.name === "template_id")) {
    conn.exec("ALTER TABLE questions ADD COLUMN template_id TEXT NOT NULL DEFAULT ''");
  }
  // Questions the AI wrote for a student's drill are live, but wait for an admin's check (Dec 2026).
  if (!questionColumns.some((c) => c.name === "needs_check")) {
    conn.exec("ALTER TABLE questions ADD COLUMN needs_check INTEGER NOT NULL DEFAULT 0");
  }
  const uploadColumns = conn.prepare("PRAGMA table_info(question_uploads)").all() as Array<{ name: string }>;
  if (!uploadColumns.some((c) => c.name === "page_files")) {
    conn.exec("ALTER TABLE question_uploads ADD COLUMN page_files TEXT NOT NULL DEFAULT '[]'");
  }

  // Secondary 3, 4 and 5 became one level, O Levels (Dec 2026).
  for (const table of ["users", "syllabus_docs", "questions", "papers", "practice_sessions", "question_uploads"]) {
    conn.exec(`UPDATE ${table} SET level = 'O Levels' WHERE level IN ('Secondary 3', 'Secondary 4', 'Secondary 5')`);
  }

  // Worldbuilder's first version had no categories of one's own.
  const worldColumns = conn.prepare("PRAGMA table_info(worlds)").all() as Array<{ name: string }>;
  if (!worldColumns.some((c) => c.name === "categories")) {
    conn.exec("ALTER TABLE worlds ADD COLUMN categories TEXT NOT NULL DEFAULT '[]'");
  }
  // Test papers can cost points to unlock.
  const paperColumns = conn.prepare("PRAGMA table_info(papers)").all() as Array<{ name: string }>;
  if (!paperColumns.some((c) => c.name === "unlock_cost")) {
    conn.exec("ALTER TABLE papers ADD COLUMN unlock_cost INTEGER NOT NULL DEFAULT 0");
  }
  // Bank questions get a short number (shown as Q-1042) to find them by; earlier ones are numbered oldest first.
  const numbered = (conn.prepare("PRAGMA table_info(questions)").all() as Array<{ name: string }>).some((c) => c.name === "number");
  if (!numbered) {
    conn.exec("ALTER TABLE questions ADD COLUMN number INTEGER");
    conn.exec(
      "UPDATE questions SET number = (SELECT n FROM (SELECT id, ROW_NUMBER() OVER (ORDER BY created_at, rowid) AS n FROM questions) AS o WHERE o.id = questions.id)"
    );
  }
  conn.exec("CREATE UNIQUE INDEX IF NOT EXISTS questions_by_number ON questions (number)");

  // Test papers have a difficulty, L1 to L3; earlier papers count as L2.
  if (!paperColumns.some((c) => c.name === "difficulty")) {
    conn.exec("ALTER TABLE papers ADD COLUMN difficulty INTEGER NOT NULL DEFAULT 2");
  }

  // Usage is counted in tokens x tier multiplier: add the column and fill it in for earlier messages.
  const usageColumns = conn.prepare("PRAGMA table_info(usage)").all() as Array<{ name: string }>;
  if (!usageColumns.some((c) => c.name === "units")) {
    conn.exec("ALTER TABLE usage ADD COLUMN units REAL NOT NULL DEFAULT 0");
    conn.exec(
      `UPDATE usage SET units = (tokens_in + tokens_out) * CASE tier WHEN 'standard' THEN ${Number(DEFAULT_MULTIPLIERS.standard)} WHEN 'pro' THEN ${Number(DEFAULT_MULTIPLIERS.pro)} ELSE ${Number(DEFAULT_MULTIPLIERS.lite)} END`
    );
  }

  // Marking practice answers counts on the weekly limit (and a trial's total) only (Dec 2026).
  if (!usageColumns.some((c) => c.name === "marking")) {
    conn.exec("ALTER TABLE usage ADD COLUMN marking INTEGER NOT NULL DEFAULT 0");
  }

  // Give each AI tier a usage multiplier.
  const tiersRow = conn.prepare("SELECT value FROM settings WHERE key = 'tiers'").get() as { value: string } | undefined;
  if (tiersRow) {
    const settings = JSON.parse(tiersRow.value) as TierSettings;
    let changed = false;
    for (const tier of settings.tiers) {
      if (tier.usageMultiplier === undefined) {
        tier.usageMultiplier = DEFAULT_MULTIPLIERS[tier.id as TierId] ?? "1";
        changed = true;
      }
    }
    if (changed) conn.prepare("UPDATE settings SET value = ? WHERE key = 'tiers'").run(JSON.stringify(settings));
  }

  // Plans: fill in blank prices, swap messages-per-day for token limits, and add the Max plan.
  const plansRow = conn.prepare("SELECT value FROM settings WHERE key = 'plans'").get() as { value: string } | undefined;
  if (plansRow) {
    const plans = JSON.parse(plansRow.value) as Array<Plan & { dailyMessages?: number }>;
    let changed = false;
    for (const plan of plans) {
      const defaults = DEFAULT_PLANS.find((p) => p.id === plan.id);
      if (!plan.price && defaults?.price) {
        plan.price = defaults.price;
        changed = true;
      }
      if (!plan.limits) {
        plan.limits = { ...(defaults ?? DEFAULT_PLANS[0]).limits };
        changed = true;
      }
      if ("dailyMessages" in plan) {
        delete plan.dailyMessages;
        changed = true;
      }
    }
    for (const plan of DEFAULT_PLANS) {
      if (!plans.some((p) => p.id === plan.id)) {
        plans.push(structuredClone(plan));
        changed = true;
      }
    }
    if (changed) conn.prepare("UPDATE settings SET value = ? WHERE key = 'plans'").run(JSON.stringify(plans));
  }

  // New pricing (Nov 2026): Basic/Pro/Max get the new prices and limits, Max (x5) and the
  // free-trial plan are added, trials become 3 days on the trial plan, and admins get Max (x5).
  if (!conn.prepare("SELECT 1 FROM settings WHERE key = 'pricing_v2'").get()) {
    const row = conn.prepare("SELECT value FROM settings WHERE key = 'plans'").get() as { value: string } | undefined;
    if (row) {
      const stored = JSON.parse(row.value) as Plan[];
      const plans = DEFAULT_PLANS.map((plan) => {
        const old = stored.find((p) => p.id === plan.id);
        // Keep the admin's choice of AI tiers; everything else takes the new defaults.
        return old && plan.id !== "trial" && plan.id !== "max5" ? { ...structuredClone(plan), tiers: old.tiers } : structuredClone(plan);
      });
      conn.prepare("UPDATE settings SET value = ? WHERE key = 'plans'").run(JSON.stringify(plans));
    }
    const billingRow = conn.prepare("SELECT value FROM settings WHERE key = 'billing'").get() as { value: string } | undefined;
    if (billingRow) {
      const settings = { ...JSON.parse(billingRow.value), trialDays: 3, trialPlan: "trial" };
      conn.prepare("UPDATE settings SET value = ? WHERE key = 'billing'").run(JSON.stringify(settings));
    }
    conn.exec("UPDATE users SET plan_id = 'max5' WHERE role = 'admin'");
    conn.prepare("INSERT INTO settings (key, value) VALUES ('pricing_v2', '1')").run();
  }

  // Separate plans (Nov 2026): Study-only and Chat-only plans plus Unified for both, Standard
  // at 3x and Pro at 6x, no Tutoring on the trial, and Max (x5) replaced by the Contributor plan.
  if (!conn.prepare("SELECT 1 FROM settings WHERE key = 'pricing_v3'").get()) {
    const row = conn.prepare("SELECT value FROM settings WHERE key = 'plans'").get() as { value: string } | undefined;
    if (row) {
      const stored = JSON.parse(row.value) as Plan[];
      const oldBuiltIn = new Set(["trial", "basic", "pro", "max", "max5"]);
      // The shipped plans take the new defaults; plans the admin added stay as they are.
      const added = stored.filter((p) => !oldBuiltIn.has(p.id) && !DEFAULT_PLANS.some((d) => d.id === p.id));
      conn.prepare("UPDATE settings SET value = ? WHERE key = 'plans'").run(JSON.stringify([...structuredClone(DEFAULT_PLANS), ...added]));
    }
    // Multipliers still on the old defaults move to the new ones; ones the admin changed stay.
    const tiersRow = conn.prepare("SELECT value FROM settings WHERE key = 'tiers'").get() as { value: string } | undefined;
    if (tiersRow) {
      const settings = JSON.parse(tiersRow.value) as TierSettings;
      const old: Partial<Record<string, string>> = { standard: "2", pro: "3.5" };
      for (const tier of settings.tiers) {
        if (old[tier.id] !== undefined && tier.usageMultiplier === old[tier.id]) tier.usageMultiplier = DEFAULT_MULTIPLIERS[tier.id as TierId];
      }
      conn.prepare("UPDATE settings SET value = ? WHERE key = 'tiers'").run(JSON.stringify(settings));
    }
    // Basic, Pro and Max now cover Study only, so chat members on them (and their waiting
    // payments) move to the Chat plans. Max (x5) becomes Study Max, and admins Contributor.
    conn.exec(`
      UPDATE users SET plan_id = CASE plan_id WHEN 'basic' THEN 'chat' ELSE 'chatpro' END
        WHERE role = 'member' AND plan_id IN ('basic', 'pro', 'max', 'max5');
      UPDATE payments SET plan_id = CASE plan_id WHEN 'basic' THEN 'chat' ELSE 'chatpro' END
        WHERE plan_id IN ('basic', 'pro', 'max', 'max5') AND child_id IN (SELECT id FROM users WHERE role = 'member');
      UPDATE users SET plan_id = 'max' WHERE plan_id = 'max5';
      UPDATE payments SET plan_id = 'max' WHERE plan_id = 'max5';
      UPDATE users SET plan_id = 'contributor' WHERE role = 'admin';
    `);
    conn.prepare("INSERT INTO settings (key, value) VALUES ('pricing_v3', '1')").run();
  }

  // Three plans (Dec 2026): Lite, Standard and Plus replace the Study, Chat and Unified
  // plans. Everyone on a removed plan, and their waiting payments, moves to the closest one.
  if (!conn.prepare("SELECT 1 FROM settings WHERE key = 'pricing_v4'").get()) {
    const removed = ["basic", "pro", "max", "max5", "chat", "chatpro", "unified"];
    const row = conn.prepare("SELECT value FROM settings WHERE key = 'plans'").get() as { value: string } | undefined;
    if (row) {
      const stored = JSON.parse(row.value) as Plan[];
      const added = stored.filter((p) => !removed.includes(p.id) && !DEFAULT_PLANS.some((d) => d.id === p.id));
      conn.prepare("UPDATE settings SET value = ? WHERE key = 'plans'").run(JSON.stringify([...structuredClone(DEFAULT_PLANS), ...added]));
    }
    const move = `CASE plan_id WHEN 'basic' THEN 'studylite' WHEN 'pro' THEN 'standard' WHEN 'chat' THEN 'standard' ELSE 'plus' END`;
    const list = removed.map((id) => `'${id}'`).join(", ");
    conn.exec(`
      UPDATE users SET plan_id = ${move} WHERE plan_id IN (${list});
      UPDATE payments SET plan_id = ${move} WHERE plan_id IN (${list}) AND status = 'waiting';
    `);
    const billingRow = conn.prepare("SELECT value FROM settings WHERE key = 'billing'").get() as { value: string } | undefined;
    if (billingRow) {
      const settings = JSON.parse(billingRow.value) as Record<string, unknown>;
      for (const key of ["trialPlan", "chatTrialPlan"]) {
        if (removed.includes(String(settings[key]))) settings[key] = "trial";
      }
      conn.prepare("UPDATE settings SET value = ? WHERE key = 'billing'").run(JSON.stringify(settings));
    }
    conn.prepare("INSERT INTO settings (key, value) VALUES ('pricing_v4', '1')").run();
  }

  // Peak hours count extra instead of having their own limit (Dec 2026): built-in plans
  // get their default peak multiplier, and the old peak limit goes.
  if (!conn.prepare("SELECT 1 FROM settings WHERE key = 'peak_rate'").get()) {
    const row = conn.prepare("SELECT value FROM settings WHERE key = 'plans'").get() as { value: string } | undefined;
    if (row) {
      const plans = (JSON.parse(row.value) as Plan[]).map((plan) => {
        const limits = { ...plan.limits } as Plan["limits"] & { peak?: number };
        delete limits.peak;
        const fallback = DEFAULT_PLANS.find((d) => d.id === plan.id)?.peakMultiplier ?? 1;
        return { ...plan, limits, peakMultiplier: plan.peakMultiplier ?? fallback };
      });
      conn.prepare("UPDATE settings SET value = ? WHERE key = 'plans'").run(JSON.stringify(plans));
    }
    conn.prepare("INSERT INTO settings (key, value) VALUES ('peak_rate', '1')").run();
  }

  // Subscriptions (Dec 2026): Study Lite is now Light, and prices rise to cover Stripe
  // Billing's fee on renewals. Names and prices the admin changed stay.
  if (!conn.prepare("SELECT 1 FROM settings WHERE key = 'pricing_v5'").get()) {
    const row = conn.prepare("SELECT value FROM settings WHERE key = 'plans'").get() as { value: string } | undefined;
    if (row) {
      const plans = JSON.parse(row.value) as Plan[];
      const old: Record<string, { names: string[]; prices: string[] }> = {
        studylite: { names: ["Study Lite", "Lite"], prices: ["S$5.50", "S$5.60"] },
        standard: { names: ["Standard"], prices: ["S$10.50", "S$10.60"] },
        plus: { names: ["Plus"], prices: ["S$20.50", "S$20.70"] },
      };
      for (const plan of plans) {
        const was = old[plan.id];
        const now = DEFAULT_PLANS.find((d) => d.id === plan.id);
        if (!was || !now) continue;
        if (was.names.includes(plan.name)) plan.name = now.name;
        if (was.prices.includes(plan.price)) plan.price = now.price;
      }
      conn.prepare("UPDATE settings SET value = ? WHERE key = 'plans'").run(JSON.stringify(plans));
    }
    conn.prepare("INSERT INTO settings (key, value) VALUES ('pricing_v5', '1')").run();
  }

  // Plus has no 5-hour limit (Dec 2026), nor Contributor, which matches it.
  if (!conn.prepare("SELECT 1 FROM settings WHERE key = 'plus_no_5h'").get()) {
    const row = conn.prepare("SELECT value FROM settings WHERE key = 'plans'").get() as { value: string } | undefined;
    if (row) {
      const plans = (JSON.parse(row.value) as Plan[]).map((plan) =>
        plan.id === "plus" || plan.id === CONTRIBUTOR_PLAN ? { ...plan, limits: { ...plan.limits, fiveHour: 0 } } : plan
      );
      conn.prepare("UPDATE settings SET value = ? WHERE key = 'plans'").run(JSON.stringify(plans));
    }
    conn.prepare("INSERT INTO settings (key, value) VALUES ('plus_no_5h', '1')").run();
  }
}

function seed(conn: DatabaseSync) {
  const now = Date.now();
  const hasPrompts = conn.prepare("SELECT 1 FROM prompt_versions LIMIT 1").get();
  if (!hasPrompts) {
    const insert = conn.prepare(
      "INSERT INTO prompt_versions (id, block, text, saved_at, saved_by, current) VALUES (?, ?, ?, ?, 'Default', 1)"
    );
    for (const block of PROMPT_BLOCKS) {
      insert.run(newId("v"), block, DEFAULT_PROMPTS[block], now);
    }
  }
  const seeded = conn.prepare("SELECT 1 FROM settings WHERE key = 'providers_seeded'").get();
  if (!seeded) {
    conn
      .prepare("INSERT INTO providers (id, position, name, base_url, models, enabled) VALUES (?, 0, 'OpenRouter', 'https://openrouter.ai/api/v1', '', 1)")
      .run(newId("pv"));
    conn.prepare("INSERT INTO settings (key, value) VALUES ('providers_seeded', '1')").run();
  }

  // The admin account comes from the server's settings, so it can't be signed up for.
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (email && password) {
    const existing = conn.prepare("SELECT id, role, password_hash FROM users WHERE email = ?").get(email) as
      | { id: string; role: string; password_hash: string }
      | undefined;
    if (existing) {
      // Only when something changed: a new password, or an account becoming the admin. Its old
      // sessions end, so whoever held them (say, after a password leak) is signed out.
      if (existing.role !== "admin" || !verifyPassword(password, existing.password_hash)) {
        conn
          .prepare("UPDATE users SET password_hash = ?, role = 'admin', status = 'active', plan_id = 'contributor' WHERE id = ?")
          .run(hashPassword(password), existing.id);
        conn.prepare("DELETE FROM sessions WHERE user_id = ?").run(existing.id);
      }
    } else {
      conn
        .prepare(
          "INSERT INTO users (id, name, email, email_canonical, password_hash, role, status, plan_id, created_at) VALUES (?, ?, ?, ?, ?, 'admin', 'active', 'contributor', ?)"
        )
        .run(newId("u"), process.env.ADMIN_NAME?.trim() || "Admin", email, canonicalEmail(email), hashPassword(password), now);
    }
  } else if (!conn.prepare("SELECT 1 FROM users WHERE role = 'admin'").get()) {
    console.warn("[setup] No admin account yet. Set ADMIN_EMAIL and ADMIN_PASSWORD, then restart.");
  }

  // A new or changed ADMIN_BACKUP_HASH signs the admin out everywhere, so a
  // session made with an old (perhaps leaked) code ends with it.
  const backup = createHash("sha256").update(process.env.ADMIN_BACKUP_HASH?.trim() ?? "").digest("hex");
  const seen = conn.prepare("SELECT value FROM settings WHERE key = 'admin_backup_hash'").get() as { value: string } | undefined;
  if (seen?.value !== backup) {
    conn.exec("DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE role = 'admin')");
    conn
      .prepare("INSERT INTO settings (key, value) VALUES ('admin_backup_hash', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
      .run(backup);
  }
}

/** Runs several writes as one: all of them happen, or none. */
export function together<T>(work: () => T): T {
  // Already part of a bigger change, which is kept or undone as one.
  if (db().isTransaction) return work();
  db().exec("BEGIN IMMEDIATE");
  try {
    const result = work();
    db().exec("COMMIT");
    return result;
  } catch (error) {
    db().exec("ROLLBACK");
    throw error;
  }
}

export function getSetting<T>(key: string): T {
  const row = db().prepare("SELECT value FROM settings WHERE key = ?").get(key) as { value: string } | undefined;
  return row ? (JSON.parse(row.value) as T) : (structuredClone(DEFAULTS[key]) as T);
}

export function setSetting(key: string, value: unknown) {
  db()
    .prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    .run(key, JSON.stringify(value));
}

/* ---------- per-student saved things (study sets, worksheets, tutoring sessions) ---------- */

export function listItems<T>(userId: string, kind: string): T[] {
  const rows = db()
    .prepare("SELECT data FROM items WHERE user_id = ? AND kind = ? ORDER BY updated_at DESC")
    .all(userId, kind) as Array<{ data: string }>;
  return rows.map((r) => JSON.parse(r.data) as T);
}

export function getItem<T>(userId: string, kind: string, id: string): T | undefined {
  const row = db()
    .prepare("SELECT data FROM items WHERE id = ? AND user_id = ? AND kind = ?")
    .get(id, userId, kind) as { data: string } | undefined;
  return row ? (JSON.parse(row.data) as T) : undefined;
}

export function saveItem(userId: string, kind: string, item: { id: string }) {
  const now = Date.now();
  db()
    .prepare(
      "INSERT INTO items (id, user_id, kind, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?) " +
        "ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at"
    )
    .run(item.id, userId, kind, JSON.stringify(item), now, now);
}

export function deleteItem(userId: string, kind: string, id: string) {
  db().prepare("DELETE FROM items WHERE id = ? AND user_id = ? AND kind = ?").run(id, userId, kind);
}
