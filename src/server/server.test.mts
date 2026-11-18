/**
 * Tests for the server rules that cost money or lock people out if they break:
 * time windows, discounts, paid days, the AI request guard, request size,
 * promo codes and the admin password. Run with `npm test`.
 *
 * Each run uses a fresh database in a temp folder.
 */
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

process.env.DATA_DIR = mkdtempSync(path.join(tmpdir(), "nightfall-test-"));
process.env.ADMIN_EMAIL = "admin@test.sg";
process.env.ADMIN_PASSWORD = "first-password";
process.env.APP_TIMEZONE = "Asia/Singapore";

const { db, setSetting } = await import("./db");
const { startOf } = await import("./time");
const { addPaidDays, discounted, startTrial } = await import("./billing");
const { startSession } = await import("./auth");
const { encrypt, newId } = await import("./crypto");
const { generate } = await import("./ai");
const { handle } = await import("./routes");

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

function addStudent() {
  const id = newId("u");
  db()
    .prepare("INSERT INTO users (id, name, email, password_hash, role, status, level, created_at) VALUES (?, 'Mei', ?, 'x', 'student', 'active', 'Primary 5', ?)")
    .run(id, `${id}@test.sg`, Date.now());
  return id;
}

function cookieFor(userId: string) {
  return startSession(userId).split(";")[0];
}

/* ---------- time and money ---------- */

test("the week starts on Monday midnight in Singapore, even late on Sunday", () => {
  // Sunday 15 Nov 2026, 23:30 in Singapore (15:30 UTC).
  const sundayNight = new Date(Date.UTC(2026, 10, 15, 15, 30));
  // That week began Monday 9 Nov, 00:00 in Singapore: 8 Nov 16:00 UTC.
  assert.equal(startOf("week", sundayNight), Date.UTC(2026, 10, 8, 16));
  // Monday 16 Nov, 00:30 in Singapore: a new week has begun.
  assert.equal(startOf("week", new Date(Date.UTC(2026, 10, 15, 16, 30))), Date.UTC(2026, 10, 15, 16));
  assert.equal(startOf("today", sundayNight), Date.UTC(2026, 10, 14, 16));
});

test("discounts keep the currency and round to cents", () => {
  assert.equal(discounted("S$4.50", 10), "S$4.05");
  assert.equal(discounted("S$10", 50), "S$5");
  assert.equal(discounted("S$10", 100), "S$0");
  assert.equal(discounted("Free", 20), "Free");
});

test("paying during a trial adds the paid days after the trial ends", () => {
  const id = addStudent();
  const now = Date.now();
  startTrial(id, now);
  const { trial_ends_at } = db().prepare("SELECT trial_ends_at FROM users WHERE id = ?").get(id) as { trial_ends_at: number };
  addPaidDays(id, 30, "pro", now);
  const after = db().prepare("SELECT paid_until, plan_id FROM users WHERE id = ?").get(id) as { paid_until: number; plan_id: string };
  assert.equal(after.paid_until, trial_ends_at + 30 * DAY);
  assert.equal(after.plan_id, "pro");
});

/* ---------- the AI request guard ---------- */

test("one AI request at a time per student, and a cap on what it sends", async () => {
  const sent: number[] = [];
  const gateway = createServer((req, res) => {
    let raw = "";
    req.on("data", (chunk) => (raw += chunk));
    req.on("end", () => {
      const { messages } = JSON.parse(raw) as { messages: Array<{ role: string; content: string }> };
      sent.push(messages.filter((m) => m.role !== "system").reduce((n, m) => n + m.content.length, 0));
      setTimeout(() => {
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify({ choices: [{ message: { content: "Hello!" } }], usage: { prompt_tokens: 10, completion_tokens: 5 } }));
      }, 200);
    });
  });
  await new Promise<void>((resolve) => gateway.listen(0, "127.0.0.1", resolve));
  try {
    const port = (gateway.address() as AddressInfo).port;
    setSetting("gateway", { url: `http://127.0.0.1:${port}`, keyEnc: encrypt("test-key"), keyLast4: "-key", autoFailover: false });
    const tiers = (await import("./db")).getSetting<{ tiers: Array<{ modelId: string }> }>("tiers");
    tiers.tiers.forEach((t) => (t.modelId = "test-model"));
    setSetting("tiers", tiers);

    const id = addStudent();
    startTrial(id);
    const user = db().prepare("SELECT * FROM users WHERE id = ?").get(id) as unknown as Parameters<typeof generate>[0];
    const long = "x".repeat(30_000);
    const ask = () => generate(user, { mode: "chat", messages: [{ role: "user", text: long }, { role: "assistant", text: long }, { role: "user", text: "hi" }] });

    const [first, second] = await Promise.allSettled([ask(), ask()]);
    assert.equal(first.status, "fulfilled");
    assert.equal(second.status, "rejected");
    assert.equal((second as PromiseRejectedResult).reason.code, "busy");
    assert.equal(sent[0], 40_000, "only the newest 40,000 characters are sent");
    // Once the first answer is back, the student can ask again.
    assert.equal(await ask(), "Hello!");
  } finally {
    gateway.close();
  }
});

/* ---------- requests ---------- */

test("a request body without a stated size is refused before it's read", async () => {
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('{"email":"a@b.sg"}'));
      controller.close();
    },
  });
  const request = new Request("http://app.test/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json", "transfer-encoding": "chunked" },
    body,
    duplex: "half",
  } as RequestInit);
  const response = await handle(request, ["auth", "login"]);
  assert.equal(response.status, 411);
});

test("a promo code already used on a payment isn't offered again", async () => {
  const id = addStudent();
  const codeId = newId("c");
  db().prepare("INSERT INTO promo_codes (id, code, discount_percent, uses_allowed, used, expires, active) VALUES (?, 'HELLO20', 20, 10, 1, 'No expiry', 1)").run(codeId);
  db().prepare("INSERT INTO promo_redemptions (code_id, user_id, redeemed_at, payment_id) VALUES (?, ?, ?, 'pay_1')").run(codeId, id, Date.now());
  const request = new Request("http://app.test/api/promo", {
    method: "POST",
    headers: { "content-type": "application/json", cookie: cookieFor(id) },
    body: JSON.stringify({ code: "hello20" }),
  });
  const result = (await (await handle(request, ["promo"])).json()) as { ok: boolean; message: string };
  assert.equal(result.ok, false);
  assert.match(result.message, /already used/);
});

/* ---------- the admin account ---------- */

test("changing the admin password signs out old sessions; a plain restart doesn't", () => {
  const admin = db().prepare("SELECT id FROM users WHERE email = 'admin@test.sg'").get() as { id: string };
  const sessions = () => (db().prepare("SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?").get(admin.id) as { n: number }).n;
  const restart = () => {
    db().close();
    delete (globalThis as { __appDb?: unknown }).__appDb;
    db();
  };
  startSession(admin.id);
  restart();
  assert.equal(sessions(), 1, "same password: still signed in");
  process.env.ADMIN_PASSWORD = "second-password";
  restart();
  assert.equal(sessions(), 0, "new password: old sessions are gone");
});
