/**
 * Relax games: short arcade-style games for a break, with no revision in
 * them. They earn no points, but they have a daily time limit
 * (RELAX_MINUTES_PER_DAY), counted here on the server.
 *
 * The game runs in the browser and "beats" every few seconds while it's
 * being played. Each beat adds the time since the last one, but never more
 * than MAX_GAP_MS, so a tab left in the background doesn't eat the day's
 * time (and a paused game, which stops beating, costs nothing). When the
 * day's time is gone, beats say so and the game stops; new plays are refused
 * until tomorrow. Admins have no limit, so they can playtest.
 */
import { RELAX_MINUTES_PER_DAY } from "@/lib/config";
import type { RelaxGameId, RelaxPlay, RelaxState, RelaxTime } from "@/lib/types";
import { HttpError, type UserRow } from "./auth";
import { newId } from "./crypto";
import { db } from "./db";
import { relaxBonusMinutes } from "./points";
import { startOf } from "./time";

export const RELAX_GAMES: Array<{ id: RelaxGameId; name: string; description: string }> = [
  { id: "star-catcher", name: "Star Catcher", description: "Catch the falling stars, dodge the meteors. It gets faster the longer you last." },
  { id: "star-pairs", name: "Star Pairs", description: "Turn over cards two at a time and find all eight pairs in as few moves as you can." },
  { id: "comet", name: "Comet", description: "Steer a comet around the sky, collect stardust and grow your tail. Don't hit yourself." },
  { id: "teacup-tower", name: "Teacup Tower", description: "The café's busiest hour: stack the sliding teacups as high as you can. Whatever overhangs is lost." },
  { id: "otter-dive", name: "Otter Dive", description: "A curious otter floats up through the kelp forest. Hold to dive, slip through the gaps and grab the pearls." },
  { id: "rooftop-courier", name: "Rooftop Courier", description: "A courier cat races across the city rooftops at dusk. Jump the gaps, grab the parcels, and duck the pigeons." },
  { id: "snail-siege", name: "Snail Siege", description: "Snails are after the lettuce patch. Place hedgehogs, sprinklers and frogs along the garden path to hold them off, wave after wave." },
  { id: "hilltop-banners", name: "Hilltop Banners", description: "A strategy game against the computer: take turns claiming villages in the valley. Bigger villages win over smaller rivals next door." },
  { id: "greenhouse", name: "Greenhouse", description: "Slide the pots along the potting bench. Two of the same grow into the next plant, from a seed all the way up to a grove." },
];

/** The client beats every 10 seconds; a longer gap only counts this much. */
export const MAX_GAP_MS = 20_000;

const LIMIT_MS = RELAX_MINUTES_PER_DAY * 60_000;

/** Today's limit: the daily minutes, plus any extra break time bought in the shop for today. */
function limitMs(userId: string, now: number) {
  return LIMIT_MS + relaxBonusMinutes(userId, now) * 60_000;
}

function usedToday(userId: string, now: number) {
  const row = db()
    .prepare("SELECT COALESCE(SUM(used_ms), 0) AS used FROM relax_plays WHERE user_id = ? AND started_at >= ?")
    .get(userId, startOf("today", new Date(now))) as { used: number };
  return row.used;
}

function time(user: Pick<UserRow, "id" | "role">, now: number): RelaxTime {
  if (user.role === "admin") return { limitSeconds: LIMIT_MS / 1000, leftSeconds: LIMIT_MS / 1000, unlimited: true };
  const limit = limitMs(user.id, now);
  return { limitSeconds: limit / 1000, leftSeconds: Math.max(0, Math.floor((limit - usedToday(user.id, now)) / 1000)) };
}

export function relaxState(user: UserRow, now = Date.now()): RelaxState {
  const bests = db()
    .prepare("SELECT game, MAX(score) AS best FROM relax_plays WHERE user_id = ? AND score IS NOT NULL GROUP BY game")
    .all(user.id) as Array<{ game: string; best: number }>;
  return {
    ...time(user, now),
    extraMinutes: user.role === "admin" ? 0 : relaxBonusMinutes(user.id, now),
    games: RELAX_GAMES.map((g) => ({ ...g, best: bests.find((b) => b.game === g.id)?.best ?? null })),
  };
}

export function startPlay(user: UserRow, gameId: string, now = Date.now()): RelaxPlay {
  if (!RELAX_GAMES.some((g) => g.id === gameId)) throw new HttpError(404, "Game not found.");
  const left = time(user, now);
  if (left.leftSeconds <= 0) throw new HttpError(400, "That's all your game time for today. Back tomorrow!");
  const id = newId("rx");
  db().prepare("INSERT INTO relax_plays (id, user_id, game, started_at, last_seen) VALUES (?, ?, ?, ?, ?)").run(id, user.id, gameId, now, now);
  return { id, ...left };
}

/** Counts the time since the last beat (up to the day's limit), and keeps the best score if one is sent. */
export function beat(user: UserRow, playId: string, score: unknown, now = Date.now()): RelaxTime {
  const conn = db();
  const row = conn.prepare("SELECT last_seen, score FROM relax_plays WHERE id = ? AND user_id = ?").get(playId, user.id) as
    | { last_seen: number; score: number | null }
    | undefined;
  if (!row) throw new HttpError(404, "Game not found.");
  const room = user.role === "admin" ? MAX_GAP_MS : Math.max(0, limitMs(user.id, now) - usedToday(user.id, now));
  const add = Math.max(0, Math.min(now - row.last_seen, MAX_GAP_MS, room));
  const s = typeof score === "number" && Number.isFinite(score) ? Math.max(0, Math.min(Math.round(score), 1_000_000)) : null;
  conn
    .prepare("UPDATE relax_plays SET used_ms = used_ms + ?, last_seen = ?, score = MAX(COALESCE(score, 0), COALESCE(?, score)) WHERE id = ?")
    .run(add, now, s, playId);
  return time(user, now);
}
