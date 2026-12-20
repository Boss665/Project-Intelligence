/**
 * Points: an append-only ledger per student. The balance is the sum of the
 * ledger; each award is unique per (reason, ref), so the same drill, paper
 * or game can never pay out twice, and spending checks the balance inside a
 * write transaction so two purchases at once can't overdraw.
 */
import { COSMETIC_SLOTS, EARN, SHOP_ITEMS, shopItem, type CosmeticSlot } from "@/lib/shop";
import type { Cosmetics, PointEntry, PointsSummary, ResetKind, ShopState, Streak } from "@/lib/types";
import { HttpError } from "./auth";
import { db } from "./db";
import { grantReset } from "./resets";
import { localDay, startOf } from "./time";

const DAY_MS = 86_400_000;

/** What an admin's balance shows as: admins have unlimited points, to playtest the shop and games. */
export const UNLIMITED_POINTS = 999_999;

/** Admins spend nothing and play every game free. */
export function isUnlimited(userId: string) {
  const row = db().prepare("SELECT role FROM users WHERE id = ?").get(userId) as { role: string } | undefined;
  return row?.role === "admin";
}

export function balance(userId: string) {
  if (isUnlimited(userId)) return UNLIMITED_POINTS;
  const row = db().prepare("SELECT COALESCE(SUM(delta), 0) AS n FROM point_ledger WHERE user_id = ?").get(userId) as { n: number };
  return row.n;
}

/** Points earned (not spent) today, all of them or from games only. */
export function earnedToday(userId: string, gamesOnly = false, now = Date.now()) {
  const row = db()
    .prepare(`SELECT COALESCE(SUM(delta), 0) AS n FROM point_ledger WHERE user_id = ? AND delta > 0 AND created_at >= ? ${gamesOnly ? "AND reason = 'game'" : ""}`)
    .get(userId, startOf("today", new Date(now))) as { n: number };
  return row.n;
}

/**
 * Gives points once per (reason, ref), within the daily caps. Returns the
 * points actually given: less than asked near the cap, 0 if already paid.
 */
export function award(userId: string, reason: string, ref: string, delta: number, label: string, sessionId = "", now = Date.now()) {
  if (delta <= 0) return 0;
  let room = EARN.dailyCap - earnedToday(userId, false, now);
  if (reason === "game") room = Math.min(room, EARN.gamesDailyCap - earnedToday(userId, true, now));
  const given = Math.min(Math.round(delta), room);
  if (given <= 0) return 0;
  const result = db()
    .prepare("INSERT OR IGNORE INTO point_ledger (user_id, delta, reason, ref, label, session_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run(userId, given, reason, ref, label.slice(0, 120), sessionId, now);
  return result.changes > 0 ? given : 0;
}

/**
 * Takes points off and runs `then` (adding the item) in one transaction,
 * or throws if the balance is too low. Nothing is taken if `then` throws.
 */
export function spend<T>(userId: string, cost: number, reason: string, ref: string, label: string, then: () => T): T {
  const conn = db();
  conn.exec("BEGIN IMMEDIATE");
  try {
    if (balance(userId) < cost) throw new HttpError(400, "You don't have enough points for that yet.");
    // Admins have unlimited points: nothing is taken off.
    if (cost > 0 && !isUnlimited(userId)) {
      conn
        .prepare("INSERT INTO point_ledger (user_id, delta, reason, ref, label, created_at) VALUES (?, ?, ?, ?, ?, ?)")
        .run(userId, -Math.round(cost), reason, ref, label.slice(0, 120), Date.now());
    }
    const result = then();
    conn.exec("COMMIT");
    return result;
  } catch (error) {
    conn.exec("ROLLBACK");
    throw error;
  }
}

/** Points a session has paid out so far, the streak bonus included. */
export function sessionPoints(userId: string, sessionId: string) {
  const row = db().prepare("SELECT COALESCE(SUM(delta), 0) AS n FROM point_ledger WHERE user_id = ? AND session_id = ? AND delta > 0").get(userId, sessionId) as {
    n: number;
  };
  return row.n;
}

/** Days in a row with a finished drill or paper, ending today (or yesterday, if today has none yet). */
export function streak(userId: string, now = Date.now()): Streak {
  const rows = db()
    .prepare("SELECT finished_at FROM practice_sessions WHERE user_id = ? AND finished_at IS NOT NULL AND kind IN ('drill', 'paper')")
    .all(userId) as Array<{ finished_at: number }>;
  const days = new Set(rows.map((r) => localDay(r.finished_at)));
  const today = localDay(now);
  // Walk back a day at a time; noon avoids slipping a day across time-zone changes.
  const noon = startOf("today", new Date(now)) + DAY_MS / 2;
  const dayBefore = (n: number) => localDay(noon - n * DAY_MS);
  let current = 0;
  const start = days.has(today) ? 0 : 1;
  while (days.has(dayBefore(start + current))) current++;
  let best = 0;
  let run = 0;
  let prev = "";
  for (const day of [...days].sort()) {
    const next = prev && localDay(Date.parse(`${prev}T12:00:00Z`) + DAY_MS) === day;
    run = next ? run + 1 : 1;
    best = Math.max(best, run);
    prev = day;
  }
  return { current, best, today: days.has(today) };
}

/** The first finish of each day pays a bonus that grows with the streak. */
export function awardStreak(userId: string, sessionId: string, now = Date.now()) {
  const s = streak(userId, now);
  if (!s.today || s.current === 0) return 0;
  const days = Math.min(s.current, EARN.streakCap);
  return award(userId, "streak", localDay(now), EARN.streakDay * days, `${s.current}-day streak`, sessionId, now);
}

/* ---------- inventory ---------- */

interface InventoryRow {
  item_id: string;
  equipped: number;
  acquired_at: number;
  expires_at: number | null;
}

function inventory(userId: string, now = Date.now()) {
  return (db().prepare("SELECT item_id, equipped, acquired_at, expires_at FROM inventory WHERE user_id = ?").all(userId) as unknown as InventoryRow[]).filter(
    (r) => r.expires_at === null || r.expires_at > now
  );
}

export function owns(userId: string, itemId: string, now = Date.now()) {
  return inventory(userId, now).some((r) => r.item_id === itemId);
}

/** Percent added to the AI limits by unexpired boosts. */
export function aiBoostPercent(userId: string, now = Date.now()) {
  return inventory(userId, now)
    .map((r) => shopItem(r.item_id))
    .filter((item) => item?.kind === "ai_credit")
    .reduce((n, item) => n + Number(item!.value), 0);
}

/** Minutes of break-game time bought for today (they run out at midnight). */
export function relaxBonusMinutes(userId: string, now = Date.now()) {
  return inventory(userId, now)
    .map((r) => shopItem(r.item_id))
    .filter((item) => item?.kind === "relax_time")
    .reduce((n, item) => n + Number(item!.value), 0);
}

export function hasGamePass(userId: string, now = Date.now()) {
  return isUnlimited(userId) || owns(userId, "game-pass", now);
}

/** The cosmetics a student has equipped, as their values. */
export function cosmetics(userId: string): Cosmetics {
  const out: Cosmetics = {};
  for (const r of inventory(userId)) {
    const item = shopItem(r.item_id);
    if (r.equipped && item && COSMETIC_SLOTS.includes(item.kind as CosmeticSlot)) out[item.kind as CosmeticSlot] = item.value;
  }
  return out;
}

function grant(userId: string, itemId: string, hours?: number, now = Date.now()) {
  db()
    .prepare("INSERT INTO inventory (user_id, item_id, equipped, acquired_at, expires_at) VALUES (?, ?, 0, ?, ?)")
    .run(userId, itemId, now, hours ? now + hours * 3_600_000 : null);
}

/** Buys a shop item. Cosmetics are bought once and kept; boosts and passes stack or extend. */
export function buyItem(userId: string, itemId: string) {
  const item = shopItem(itemId);
  if (!item) throw new HttpError(404, "That isn't in the shop.");
  const cosmetic = COSMETIC_SLOTS.includes(item.kind as CosmeticSlot);
  if (cosmetic && owns(userId, item.id)) throw new HttpError(400, "You already have that.");
  const now = Date.now();
  spend(userId, item.cost, "shop", `${item.id}:${now}`, item.name, () => {
    if (item.kind === "limit_reset") {
      // A reset isn't kept in the inventory: it goes with the student's other resets (see ./resets.ts).
      grantReset(userId, item.value as ResetKind, "points", `${item.id}:${now}`, now);
      return;
    }
    if (item.kind === "relax_time") {
      // Extra break time is for today only: it runs out when the day ends.
      db()
        .prepare("INSERT INTO inventory (user_id, item_id, equipped, acquired_at, expires_at) VALUES (?, ?, 0, ?, ?)")
        .run(userId, item.id, now, startOf("today", new Date(now + DAY_MS)));
      return;
    }
    if (item.kind === "game_pass") {
      // A second pass adds its days on to the end of the one running.
      const current = inventory(userId, now).find((r) => r.item_id === item.id);
      if (current?.expires_at) {
        db()
          .prepare("UPDATE inventory SET expires_at = expires_at + ? WHERE user_id = ? AND item_id = ? AND acquired_at = ?")
          .run(item.hours! * 3_600_000, userId, item.id, current.acquired_at);
        return;
      }
    }
    grant(userId, item.id, item.hours, now);
    // A first cosmetic in a slot goes on straight away.
    if (cosmetic && !cosmetics(userId)[item.kind as CosmeticSlot]) equip(userId, item.id, true);
  });
  return shopState(userId);
}

/** Puts a cosmetic on (taking off the other one in its slot), or takes it off. */
export function equip(userId: string, itemId: string, on: boolean) {
  const item = shopItem(itemId);
  if (!item || !COSMETIC_SLOTS.includes(item.kind as CosmeticSlot)) throw new HttpError(400, "Only cosmetics can be worn.");
  if (!owns(userId, itemId)) throw new HttpError(400, "Buy that first.");
  const sameSlot = SHOP_ITEMS.filter((i) => i.kind === item.kind).map((i) => i.id);
  const conn = db();
  if (on) conn.prepare(`UPDATE inventory SET equipped = 0 WHERE user_id = ? AND item_id IN (${sameSlot.map(() => "?").join(",")})`).run(userId, ...sameSlot);
  conn.prepare("UPDATE inventory SET equipped = ? WHERE user_id = ? AND item_id = ?").run(on ? 1 : 0, userId, itemId);
  return shopState(userId);
}

/** Unlocks a test paper that costs points. */
export function unlockPaper(userId: string, paperId: string, cost: number, title: string) {
  if (owns(userId, `paper:${paperId}`)) return;
  spend(userId, cost, "unlock", paperId, `Unlocked ${title}`, () => grant(userId, `paper:${paperId}`));
}

export function shopState(userId: string): ShopState {
  const now = Date.now();
  const rows = inventory(userId, now);
  return {
    balance: balance(userId),
    ...(isUnlimited(userId) ? { unlimited: true } : {}),
    items: SHOP_ITEMS.map((item) => {
      const mine = rows.filter((r) => r.item_id === item.id);
      const until = mine.map((r) => r.expires_at ?? 0).reduce((a, b) => Math.max(a, b), 0);
      return { ...item, owned: mine.length > 0, equipped: mine.some((r) => r.equipped === 1), activeUntil: until || null };
    }),
  };
}

export function summary(userId: string): PointsSummary {
  const history = (
    db()
      .prepare("SELECT delta, reason, label, created_at FROM point_ledger WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 20")
      .all(userId) as Array<{ delta: number; reason: string; label: string; created_at: number }>
  ).map((r): PointEntry => ({ delta: r.delta, reason: r.reason, label: r.label, at: r.created_at }));
  return {
    balance: balance(userId),
    ...(isUnlimited(userId) ? { unlimited: true } : {}),
    earnedToday: earnedToday(userId),
    dailyCap: EARN.dailyCap,
    streak: streak(userId),
    cosmetics: cosmetics(userId),
    history,
  };
}
