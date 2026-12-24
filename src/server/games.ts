/**
 * Short games built on the student's own revision: Recall Rush (their
 * flashcards, quick-fire), Match Up (pair terms with meanings), Fact or Fib
 * (spot the cards with the wrong meaning), Number Sprint (mental arithmetic
 * for their level) and Tip the Scales (pick the bigger of two sums).
 *
 * The server builds each round and keeps its answers; the student only
 * gets the prompts, and the server scores what comes back, using its own
 * clock, so a score can't be made up. A round is stored as a practice
 * session of kind "game", which the practice screens never show.
 */
import { LEVELS, SUBJECTS } from "@/lib/config";
import type { GameId, GameInfo, GamePrompt, GameResult, GameRound, GamesState, StudySet } from "@/lib/types";
import { HttpError, type UserRow } from "./auth";
import { newId } from "./crypto";
import { db, listItems } from "./db";
import { award, balance, earnedToday, hasGamePass, spend } from "./points";
import { mcqAnswerIndex } from "./practice";
import { liveCandidates } from "./question-bank";
import { EARN, GAME_PLAY_COST } from "@/lib/shop";

const GAMES: Array<{ id: GameId; name: string; description: string; seconds: number }> = [
  { id: "recall-rush", name: "Recall Rush", description: "60 seconds of quick-fire questions from your flashcards. Pick the right answer before time runs out.", seconds: 60 },
  { id: "match-up", name: "Match Up", description: "Pair six terms with their meanings, against the clock.", seconds: 90 },
  { id: "number-sprint", name: "Number Sprint", description: "60 seconds of mental arithmetic, set for your level.", seconds: 60 },
  {
    id: "fact-or-fib",
    name: "Fact or Fib",
    description: "You're the detective: each card's meaning is either true or a fib swapped in from another card. Call it fast, but a wrong call costs you.",
    seconds: 60,
  },
  {
    id: "tip-the-scales",
    name: "Tip the Scales",
    description: "A market trader's scales: two sums, one on each pan. Pick the heavier side before the stall closes.",
    seconds: 45,
  },
];

/** Points scored per right answer, and taken off per wrong one, in the games where guessing pays. */
const SCORING: Record<GameId, { right: number; wrong: number }> = {
  "recall-rush": { right: 10, wrong: 0 },
  "match-up": { right: 10, wrong: 0 },
  "number-sprint": { right: 5, wrong: 0 },
  "fact-or-fib": { right: 10, wrong: 5 },
  "tip-the-scales": { right: 5, wrong: 3 },
};

/** Extra seconds allowed for the network before a finish counts as late. */
const GRACE_MS = 15_000;
/** Nobody answers faster than this, on average. */
const MIN_MS_PER_ANSWER = 250;

interface Stored {
  round: GameRound;
  /** The right answer for each prompt id: a choice index, a match id or a number. */
  answers: Record<string, string>;
}

function shuffle<T>(list: T[]) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function clip(text: string, max: number) {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

/** Term and meaning pairs: the student's flashcards, or else bank questions with short answers. */
function pairs(user: UserRow): { pairs: Array<{ front: string; back: string }>; source: string } {
  const sets = listItems<StudySet>(user.id, "study").filter((s) => s.kind === "flashcards");
  const cards = sets.flatMap((s) => s.cards).filter((c) => c.front?.trim() && c.back?.trim());
  if (cards.length >= 6) return { pairs: shuffle(cards), source: "your flashcards" };
  const bank = SUBJECTS.filter((s) => !s.startsWith("["))
    .flatMap((subject) => liveCandidates({ subject, level: user.level }))
    // Unchecked questions may be about whatever another student typed as a topic.
    .filter((q) => !q.needsCheck && q.answer.trim() && (q.type === "short" || (q.type === "mcq" && mcqAnswerIndex(q) !== null)))
    .map((q) => ({ front: q.text, back: q.type === "mcq" ? q.options![mcqAnswerIndex(q)!] : q.answer }));
  if (bank.length >= 6) return { pairs: shuffle(bank), source: `practice questions for ${user.level}` };
  throw new HttpError(400, "Make a flashcard set first (6 cards or more), then this game uses it.");
}

function recallRush(user: UserRow) {
  const { pairs: all, source } = pairs(user);
  const used = all.slice(0, 20);
  const answers: Record<string, string> = {};
  const prompts: GamePrompt[] = used.map((card, i) => {
    const id = `p${i}`;
    // Three wrong choices from other cards, with different text.
    const wrong = shuffle(all.filter((c) => c.back.trim().toLowerCase() !== card.back.trim().toLowerCase()))
      .map((c) => c.back)
      .filter((b, j, list) => list.indexOf(b) === j)
      .slice(0, 3);
    const choices = shuffle([card.back, ...wrong]);
    answers[id] = String(choices.indexOf(card.back));
    return { id, prompt: clip(card.front, 300), choices: choices.map((c) => clip(c, 160)) };
  });
  return { prompts, answers, source };
}

function matchUp(user: UserRow) {
  const { pairs: all, source } = pairs(user);
  // Six pairs with different meanings, so each has one right match.
  const chosen: Array<{ front: string; back: string }> = [];
  for (const p of all) {
    if (chosen.length < 6 && !chosen.some((c) => c.back.trim().toLowerCase() === p.back.trim().toLowerCase())) chosen.push(p);
  }
  if (chosen.length < 6) throw new HttpError(400, "Match Up needs six cards with different answers.");
  const answers: Record<string, string> = {};
  const prompts = chosen.map((c, i) => ({ id: `p${i}`, prompt: clip(c.front, 160) }));
  // Numbered after shuffling, so a card's ID doesn't say which term it belongs to.
  const matches = shuffle(chosen).map((c, i) => {
    answers[`p${chosen.indexOf(c)}`] = `m${i}`;
    return { id: `m${i}`, text: clip(c.back, 160) };
  });
  return { prompts, answers, matches, source };
}

const rand = (lo: number, hi: number) => lo + Math.floor(Math.random() * (hi - lo + 1));

/** One arithmetic question for a level: the higher the level, the harder the mix. */
export function sum(rank: number): { prompt: string; answer: number } {
  const kinds = rank <= 1 ? ["add", "sub"] : rank <= 3 ? ["add", "sub", "times", "divide"] : rank <= 5 ? ["add", "sub", "times", "divide", "percent", "big-times"] : ["neg", "times", "divide", "percent", "square", "big-times"];
  const kind = kinds[rand(0, kinds.length - 1)];
  const top = rank <= 0 ? 20 : rank <= 1 ? 100 : 1000;
  switch (kind) {
    case "add": {
      const a = rand(1, top / 2);
      const b = rand(1, top / 2);
      return { prompt: `${a} + ${b}`, answer: a + b };
    }
    case "sub": {
      const a = rand(2, top);
      const b = rand(1, a);
      return { prompt: `${a} − ${b}`, answer: a - b };
    }
    case "times": {
      const a = rand(2, rank <= 3 ? 10 : 12);
      const b = rand(2, rank <= 3 ? 10 : 12);
      return { prompt: `${a} × ${b}`, answer: a * b };
    }
    case "divide": {
      const b = rand(2, 12);
      const answer = rand(2, 12);
      return { prompt: `${b * answer} ÷ ${b}`, answer };
    }
    case "percent": {
      const p = [10, 20, 25, 50, 75][rand(0, 4)];
      const n = rand(1, 20) * (p === 25 || p === 75 ? 4 : 10);
      return { prompt: `${p}% of ${n}`, answer: (p * n) / 100 };
    }
    case "big-times": {
      const a = rand(11, 99);
      const b = rand(2, 9);
      return { prompt: `${a} × ${b}`, answer: a * b };
    }
    case "square": {
      const a = rand(2, 20);
      return { prompt: `${a}²`, answer: a * a };
    }
    default: {
      const a = rand(-20, 20);
      const b = rand(-20, 20);
      return { prompt: `${a} + (${b})`, answer: a + b };
    }
  }
}

function numberSprint(user: UserRow) {
  const rank = Math.max(0, LEVELS.indexOf(user.level));
  const answers: Record<string, string> = {};
  const prompts = Array.from({ length: 60 }, (_, i) => {
    const s = sum(rank);
    answers[`p${i}`] = String(s.answer);
    return { id: `p${i}`, prompt: s.prompt };
  });
  return { prompts, answers, source: `arithmetic for ${user.level || "your level"}` };
}

/** Each card with its own meaning or, about half the time, another card's: Fact (0) or Fib (1). */
function factOrFib(user: UserRow) {
  const { pairs: all, source } = pairs(user);
  const answers: Record<string, string> = {};
  const prompts: GamePrompt[] = [];
  for (let i = 0; i < 30; i++) {
    const card = all[i % all.length];
    const others = all.filter((c) => c.back.trim().toLowerCase() !== card.back.trim().toLowerCase());
    const fib = others.length > 0 && Math.random() < 0.5;
    const shown = fib ? others[rand(0, others.length - 1)].back : card.back;
    const id = `p${i}`;
    answers[id] = fib ? "1" : "0";
    prompts.push({ id, prompt: clip(card.front, 300), claim: clip(shown, 200), choices: ["Fact", "Fib"] });
  }
  return { prompts, answers, source };
}

/** Two sums for the level that never weigh the same: Left (0) or Right (1) is heavier. */
function tipTheScales(user: UserRow) {
  const rank = Math.max(0, LEVELS.indexOf(user.level));
  const answers: Record<string, string> = {};
  const prompts: GamePrompt[] = [];
  for (let i = 0; prompts.length < 60 && i < 500; i++) {
    const a = sum(rank);
    const b = sum(rank);
    if (a.answer === b.answer) continue;
    const id = `p${prompts.length}`;
    answers[id] = a.answer > b.answer ? "0" : "1";
    prompts.push({ id, prompt: "Which side is heavier?", choices: [a.prompt, b.prompt] });
  }
  return { prompts, answers, source: `sums for ${user.level || "your level"}` };
}

function gameOf(id: string) {
  const game = GAMES.find((g) => g.id === id);
  if (!game) throw new HttpError(404, "Game not found.");
  return game;
}

/** Starts a round: free with a game pass, otherwise it costs a few points. */
export function startGame(user: UserRow, gameId: string): GameRound {
  const game = gameOf(gameId);
  const built: { prompts: GamePrompt[]; answers: Record<string, string>; source: string; matches?: GameRound["matches"] } =
    game.id === "recall-rush"
      ? recallRush(user)
      : game.id === "match-up"
        ? matchUp(user)
        : game.id === "fact-or-fib"
          ? factOrFib(user)
          : game.id === "tip-the-scales"
            ? tipTheScales(user)
            : numberSprint(user);
  const id = newId("gm");
  const now = Date.now();
  const round: GameRound = {
    id,
    game: game.id,
    seconds: game.seconds,
    prompts: built.prompts,
    ...(built.matches ? { matches: built.matches } : {}),
    source: built.source,
    startedAt: now,
  };
  const stored: Stored = { round, answers: built.answers };
  const cost = hasGamePass(user.id, now) ? 0 : GAME_PLAY_COST;
  spend(user.id, cost, "game-play", id, `Played ${game.name}`, () => {
    db()
      .prepare(
        "INSERT INTO practice_sessions (id, user_id, kind, title, subject, level, paper_id, questions, duration_min, started_at, max_score) VALUES (?, ?, 'game', ?, '', ?, '', ?, 0, ?, ?)"
      )
      .run(id, user.id, game.id, user.level, JSON.stringify(stored), now, built.prompts.length);
  });
  return round;
}

function bestScore(userId: string, gameId: string) {
  const row = db()
    .prepare("SELECT MAX(score) AS best, COUNT(*) AS plays FROM practice_sessions WHERE user_id = ? AND kind = 'game' AND title = ? AND finished_at IS NOT NULL")
    .get(userId, gameId) as { best: number | null; plays: number };
  return row;
}

/** Scores a finished round on the server, and pays points under the daily game cap. */
export function finishGame(user: UserRow, roundId: string, given: Record<string, unknown>): GameResult {
  const row = db().prepare("SELECT * FROM practice_sessions WHERE id = ? AND user_id = ? AND kind = 'game'").get(roundId, user.id) as
    | { title: string; questions: string; started_at: number; finished_at: number | null }
    | undefined;
  if (!row) throw new HttpError(404, "Game round not found.");
  if (row.finished_at) throw new HttpError(400, "This round is already over.");
  const { round, answers } = JSON.parse(row.questions) as Stored;
  const now = Date.now();
  const elapsed = now - row.started_at;
  const late = elapsed > round.seconds * 1000 + GRACE_MS;
  const responses = Object.entries(given).filter(([k, v]) => k in answers && (typeof v === "string" || typeof v === "number"));
  if (responses.length > 0 && elapsed < responses.length * MIN_MS_PER_ANSWER) throw new HttpError(400, "That round finished too fast to count.");

  const correct = responses.filter(([k, v]) => {
    if (round.game === "number-sprint") return Number(String(v).trim().replace(/,/g, "")) === Number(answers[k]) && String(v).trim() !== "";
    return String(v) === answers[k];
  }).length;
  const total = round.game === "match-up" ? round.prompts.length : responses.length;
  // An empty answer (a Match Up pair taken back) is not a wrong one.
  const wrong = responses.filter(([, v]) => String(v).trim() !== "").length - correct;
  const rule = SCORING[round.game];
  let score = Math.max(0, correct * rule.right - wrong * rule.wrong);
  // Match Up: finishing them all early earns a time bonus.
  if (round.game === "match-up" && correct === round.prompts.length) score += Math.max(0, Math.round((round.seconds * 1000 - elapsed) / 3000));

  const done = db()
    .prepare("UPDATE practice_sessions SET responses = ?, score = ?, finished_at = ? WHERE id = ? AND finished_at IS NULL")
    .run(JSON.stringify(Object.fromEntries(responses)), score, now, roundId);
  if (done.changes === 0) throw new HttpError(400, "This round is already over.");

  const earned = late ? 0 : Math.min(Math.floor(score / 5), 15);
  const points = award(user.id, "game", roundId, earned, `${gameOf(round.game).name}: ${score} points scored`, roundId, now);
  let note = "";
  if (late) note = "That round ran over time, so it scored no points.";
  else if (points < earned) note = `You've reached today's limit of ${EARN.gamesDailyCap} points from games. Your score still counts.`;
  return { score, correct, total, points, best: bestScore(user.id, round.game).best ?? score, note };
}

export function gamesState(user: UserRow): GamesState {
  const now = Date.now();
  const games: GameInfo[] = GAMES.map((g) => {
    const { best, plays } = bestScore(user.id, g.id);
    return { id: g.id, name: g.name, description: g.description, best, plays };
  });
  const pass = db()
    .prepare("SELECT MAX(expires_at) AS until FROM inventory WHERE user_id = ? AND item_id = 'game-pass' AND expires_at > ?")
    .get(user.id, now) as { until: number | null };
  return {
    games,
    balance: balance(user.id),
    playCost: GAME_PLAY_COST,
    passUntil: pass.until,
    ...(user.role === "admin" ? { unlimited: true } : {}),
    earnedToday: earnedToday(user.id, true, now),
    dailyCap: EARN.gamesDailyCap,
  };
}
