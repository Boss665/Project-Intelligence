/**
 * The app's database: one SQLite file in DATA_DIR (./data by default,
 * /data in Docker). Tables are created the first time the server starts.
 */
import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { DEFAULT_PROMPTS } from "@/lib/prompts";
import type { Plan, SpendSettings, TierSettings } from "@/lib/types";
import { hashPassword, newId } from "./crypto";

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
  plan_id TEXT NOT NULL DEFAULT 'basic',
  region TEXT NOT NULL DEFAULT 'Singapore',
  level TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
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
CREATE TABLE IF NOT EXISTS promo_redemptions (
  code_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  redeemed_at INTEGER NOT NULL,
  PRIMARY KEY (code_id, user_id)
);
`;

const DEFAULT_TIERS: TierSettings = {
  defaultTier: "standard",
  tiers: [
    { id: "lite", name: "Lite", blurb: "Short, fast answers", enabled: true, modelId: "", maxReplyTokens: "", inputPricePerM: "", outputPricePerM: "" },
    { id: "standard", name: "Standard", blurb: "Step-by-step help", enabled: true, modelId: "", maxReplyTokens: "", inputPricePerM: "", outputPricePerM: "" },
    { id: "pro", name: "Pro", blurb: "In-depth worked solutions", enabled: true, modelId: "", maxReplyTokens: "", inputPricePerM: "", outputPricePerM: "" },
  ],
};

const DEFAULT_PLANS: Plan[] = [
  { id: "basic", name: "Basic", price: "S$5", dailyMessages: 40, tiers: ["lite", "standard"] },
  { id: "pro", name: "Pro", price: "S$10", dailyMessages: 120, tiers: ["lite", "standard", "pro"] },
];

const DEFAULT_SPEND: SpendSettings = { monthlyLimit: "", alertPercent: "80", blockAtLimit: true };

export interface StoredGateway {
  url: string;
  keyEnc: string | null;
  keyLast4: string | null;
  autoFailover: boolean;
}

const DEFAULTS: Record<string, unknown> = {
  tiers: DEFAULT_TIERS,
  plans: DEFAULT_PLANS,
  spend: DEFAULT_SPEND,
  gateway: { url: "", keyEnc: null, keyLast4: null, autoFailover: true } satisfies StoredGateway,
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

  // Fill in plan prices that were left blank.
  const plansRow = conn.prepare("SELECT value FROM settings WHERE key = 'plans'").get() as { value: string } | undefined;
  if (plansRow) {
    const plans = JSON.parse(plansRow.value) as Plan[];
    let changed = false;
    for (const plan of plans) {
      const price = DEFAULT_PLANS.find((p) => p.id === plan.id)?.price;
      if (!plan.price && price) {
        plan.price = price;
        changed = true;
      }
    }
    if (changed) conn.prepare("UPDATE settings SET value = ? WHERE key = 'plans'").run(JSON.stringify(plans));
  }
}

function seed(conn: DatabaseSync) {
  const now = Date.now();
  const hasPrompts = conn.prepare("SELECT 1 FROM prompt_versions LIMIT 1").get();
  if (!hasPrompts) {
    const insert = conn.prepare(
      "INSERT INTO prompt_versions (id, block, text, saved_at, saved_by, current) VALUES (?, ?, ?, ?, 'Default', 1)"
    );
    for (const block of ["shared", "lite", "standard", "pro"] as const) {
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
    const existing = conn.prepare("SELECT id FROM users WHERE email = ?").get(email) as { id: string } | undefined;
    if (existing) {
      conn
        .prepare("UPDATE users SET password_hash = ?, role = 'admin', status = 'active' WHERE id = ?")
        .run(hashPassword(password), existing.id);
    } else {
      conn
        .prepare(
          "INSERT INTO users (id, name, email, password_hash, role, status, plan_id, created_at) VALUES (?, ?, ?, ?, 'admin', 'active', 'pro', ?)"
        )
        .run(newId("u"), process.env.ADMIN_NAME?.trim() || "Admin", email, hashPassword(password), now);
    }
  } else if (!conn.prepare("SELECT 1 FROM users WHERE role = 'admin'").get()) {
    console.warn("[setup] No admin account yet. Set ADMIN_EMAIL and ADMIN_PASSWORD, then restart.");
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

/* ---------- per-student saved things (study sets, worksheets, sessions, projects) ---------- */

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
