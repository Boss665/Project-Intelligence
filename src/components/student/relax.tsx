"use client";

import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Bean,
  Cloud,
  Clover,
  Coffee,
  Fish,
  Flower,
  Flower2,
  Hourglass,
  Leaf,
  Moon,
  Orbit,
  Pause,
  Play,
  Rocket,
  Sparkles,
  Sprout,
  Star,
  Sun,
  Telescope,
  TreeDeciduous,
  TreePine,
  Trees,
  Trophy,
} from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import { Button, ButtonLink, Card, ErrorNote, LoadingRows, Page } from "@/components/ui/core";
import { beatRelax, getRelax, keys, startRelax } from "@/lib/api";
import { cn } from "@/lib/cn";
import type { RelaxGameId } from "@/lib/types";

/** How often a game in play tells the server it's still going. The server counts at most 20s per beat. */
const BEAT_MS = 10_000;

const ICONS: Record<RelaxGameId, typeof Star> = {
  "star-catcher": Star,
  "star-pairs": Sparkles,
  comet: Rocket,
  "teacup-tower": Coffee,
  "otter-dive": Fish,
  greenhouse: Sprout,
};

export function minutesLeft(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return m > 0 ? `${m} min${s ? ` ${s}s` : ""}` : `${s}s`;
}

/** The relax games on the Games page, with today's game time. */
export function RelaxSection() {
  const { data, error } = useSWR(keys.relax, getRelax);
  if (error) return <ErrorNote>Couldn&apos;t load the relax games.</ErrorNote>;
  if (!data) return <LoadingRows count={1} />;
  const out = data.leftSeconds <= 0;
  return (
    <section className="flex flex-col gap-3" aria-labelledby="relax-title">
      <div className="flex flex-col gap-1">
        <h2 id="relax-title" className="font-display text-xl font-semibold">
          Take a break
        </h2>
        <p className="text-[14px] text-muted">
          {data.unlimited ? (
            <>Just for fun: no revision, no points. Students get {data.limitSeconds / 60} minutes of game time a day; as an admin you have no limit, so you can playtest.</>
          ) : (
            <>
              Just for fun: no revision, no points. You get {data.limitSeconds / 60 - data.extraMinutes} minutes of game time a day
              {data.extraMinutes > 0 && `, plus ${data.extraMinutes} extra today from the shop`}
              {out ? ", and today's is used up. Back tomorrow, or get a longer break in the shop." : ` (${minutesLeft(data.leftSeconds)} left today).`}
            </>
          )}
        </p>
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-3">
        {data.games.map((g) => {
          const Icon = ICONS[g.id];
          return (
            <Card key={g.id} className="gap-3">
              <span className="flex size-11 items-center justify-center rounded-xl bg-dusk-deep text-ink">
                <Icon size={20} aria-hidden="true" />
              </span>
              <div className="flex flex-col gap-1">
                <span className="font-display text-lg font-semibold">{g.name}</span>
                <span className="text-[13px] text-muted">{g.description}</span>
              </div>
              <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
                <span className="text-[13px] text-muted">{g.best !== null ? `Best ${g.best}` : "Not played yet"}</span>
                {out ? (
                  <Button size="sm" disabled>
                    Back tomorrow
                  </Button>
                ) : (
                  <ButtonLink href={`/practice/games/relax?game=${g.id}`} size="sm" variant="primary">
                    Play
                  </ButtonLink>
                )}
              </div>
            </Card>
          );
        })}
      </div>
    </section>
  );
}

/* ---------- playing ---------- */

type Phase = "ready" | "playing" | "over" | "timeup";

export function RelaxPlayScreen() {
  const id = (useSearchParams().get("game") ?? "") as RelaxGameId;
  const { data } = useSWR(keys.relax, getRelax);
  const { mutate } = useSWRConfig();
  const game = data?.games.find((g) => g.id === id);

  const [phase, setPhase] = useState<Phase>("ready");
  const [run, setRun] = useState(0);
  const [score, setScore] = useState(0);
  const [left, setLeft] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  const [busy, setBusy] = useState(false);
  const play = useRef<string | null>(null);

  const active = phase === "playing" && !paused;
  const shownLeft = left ?? data?.leftSeconds ?? 0;
  // Admins have no daily limit (the server still gets beats, but never runs them out).
  const unlimited = Boolean(data?.unlimited);

  const begin = useCallback(async () => {
    setBusy(true);
    try {
      const p = await startRelax(id);
      play.current = p.id;
      setLeft(p.leftSeconds);
      return true;
    } catch {
      // ErrorToast says why (usually: no game time left today).
      void mutate(keys.relax);
      return false;
    } finally {
      setBusy(false);
    }
  }, [id, mutate]);

  const sendBeat = useCallback(
    async (finalScore?: number) => {
      const playId = play.current;
      if (!playId) return;
      try {
        const t = await beatRelax(playId, finalScore);
        setLeft(t.leftSeconds);
        if (t.leftSeconds <= 0) {
          play.current = null;
          setPhase("timeup");
        }
      } catch {
        // A missed beat is counted on the next one.
      }
    },
    [],
  );

  async function start() {
    if (await begin()) {
      setScore(0);
      setPaused(false);
      setRun((r) => r + 1);
      setPhase("playing");
    }
  }

  // Pausing (or switching tabs) closes the sitting so the pause isn't counted; carrying on opens a new one.
  async function pause() {
    setPaused(true);
    await sendBeat();
    play.current = null;
  }
  async function resume() {
    if (await begin()) setPaused(false);
  }

  // Switching tabs or apps pauses the game.
  const onHide = useRef(() => {});
  useEffect(() => {
    onHide.current = () => {
      if (document.hidden && phase === "playing" && !paused) void pause();
    };
  });
  useEffect(() => {
    const onVis = () => onHide.current();
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  // While playing: count down on screen, and beat the server every few seconds.
  useEffect(() => {
    if (!active) return;
    const tick = window.setInterval(() => setLeft((l) => (l === null || unlimited ? l : Math.max(0, l - 1))), 1000);
    const beat = window.setInterval(() => void sendBeat(), BEAT_MS);
    return () => {
      window.clearInterval(tick);
      window.clearInterval(beat);
    };
  }, [active, sendBeat, unlimited]);

  // The on-screen clock ran out: check with the server, which has the final say.
  useEffect(() => {
    if (active && left === 0) void sendBeat();
  }, [active, left, sendBeat]);

  // Leaving the page (or closing the tab) counts the time up to now.
  useEffect(() => {
    const onLeave = () => {
      const playId = play.current;
      if (playId) navigator.sendBeacon(`/api/relax/plays/${playId}/beat`, new Blob(["{}"], { type: "application/json" }));
    };
    window.addEventListener("pagehide", onLeave);
    return () => {
      window.removeEventListener("pagehide", onLeave);
      const playId = play.current;
      if (playId) void beatRelax(playId).catch(() => {});
      void mutate(keys.relax);
    };
  }, [mutate]);

  const onEnd = useCallback(
    (final: number) => {
      setScore(final);
      setPhase("over");
      void sendBeat(final).then(() => {
        play.current = null;
        void mutate(keys.relax);
      });
    },
    [sendBeat, mutate],
  );

  const Game = GAMES[id] ?? Comet;

  return (
    <Page>
      <Link href="/practice/games" className="inline-flex items-center gap-1.5 self-start text-[13px] text-muted hover:text-ink">
        <ArrowLeft size={15} aria-hidden="true" /> Games
      </Link>
      {data && !game && <ErrorNote>That game doesn&apos;t exist.</ErrorNote>}
      {!data && <LoadingRows count={2} />}
      {game && (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-col">
              <span className="font-display text-xl font-semibold">{game.name}</span>
              <span className="text-[13px] text-muted">{game.description}</span>
            </div>
            <span
              className={cn("inline-flex items-center gap-1.5 text-[14px] tabular-nums", shownLeft <= 60 ? "text-warn-ink" : "text-muted")}
              title="Game time left today"
            >
              <Hourglass size={15} aria-hidden="true" />{" "}
              {unlimited ? "No time limit (admin)" : shownLeft > 0 ? `${minutesLeft(shownLeft)} left today` : "No game time left today"}
            </span>
          </div>

          {phase === "timeup" ? (
            <TimeUp />
          ) : phase === "playing" ? (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-3">
                <span className="font-display text-lg font-semibold tabular-nums">Score {score}</span>
                {paused ? (
                  <Button size="sm" variant="primary" disabled={busy} onClick={() => void resume()}>
                    <Play size={14} aria-hidden="true" /> Carry on
                  </Button>
                ) : (
                  <Button size="sm" onClick={() => void pause()}>
                    <Pause size={14} aria-hidden="true" /> Pause
                  </Button>
                )}
              </div>
              <Game key={run} paused={!active} onScore={setScore} onEnd={onEnd} />
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              {phase === "over" && (
                <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border border-line px-4 py-3" role="status">
                  <span className="flex flex-col">
                    <span className="text-[13px] text-muted">Score</span>
                    <span className="font-display text-3xl font-semibold tabular-nums">{score}</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-[14px] text-muted">
                    <Trophy size={15} aria-hidden="true" /> Best {Math.max(score, game.best ?? 0)}
                  </span>
                </div>
              )}
              {phase === "ready" && <HowTo game={id} />}
              <Button variant="primary" className="self-start" disabled={busy || shownLeft <= 0} onClick={() => void start()}>
                {shownLeft <= 0 ? "No game time left today" : busy ? "Getting ready…" : phase === "over" ? "Play again" : "Start"}
              </Button>
            </div>
          )}
        </Card>
      )}
    </Page>
  );
}

const HOW_TO: Record<RelaxGameId, string> = {
  "star-catcher": "Move with your mouse, finger, or the arrow keys. Gold stars are 1 point, big white ones 5. A meteor costs a life; you have three.",
  "star-pairs": "Tap two cards to turn them over. Matching pairs stay up. Fewer moves, higher score.",
  comet: "Steer with the arrow keys, WASD, a swipe, or the buttons under the sky. The edges wrap around. Each bit of stardust is 10 points.",
  "teacup-tower":
    "Tap, click, or press Space to set the sliding cup down. Each cup is 1 point; a perfect drop is 2, and three perfect drops in a row widen the cup again. Miss the stack completely and the tower's done.",
  "otter-dive":
    "Hold your finger, the mouse button, Space or the down arrow to dive; let go and the otter floats up. Each gap is 1 point, each pearl 3. Bump into rock or kelp and the dive's over.",
  greenhouse:
    "Slide every pot at once with the arrow keys, WASD, a swipe, or the buttons. Two of the same plant meet and grow into the next one, and the bigger it grows, the more it scores. It ends when the bench is full and nothing can move.",
};

function HowTo({ game }: { game: RelaxGameId }) {
  return <p className="text-[14px] text-muted">{HOW_TO[game]}</p>;
}

function TimeUp() {
  return (
    <div className="flex flex-col items-start gap-3 rounded-xl border border-line px-4 py-5" role="status">
      <Coffee size={22} aria-hidden="true" className="text-accent" />
      <p className="font-display text-lg font-semibold">That&apos;s your game time for today</p>
      <p className="text-[14px] text-muted">Nice break. The games will be back tomorrow, or you can spend points on a longer break. Ready for a bit more study?</p>
      <div className="flex flex-wrap gap-2">
        <ButtonLink href="/practice" variant="primary" size="sm">
          Back to Practice
        </ButtonLink>
        <ButtonLink href="/" size="sm">
          Study
        </ButtonLink>
        <ButtonLink href="/practice/shop?tab=games" size="sm" variant="quiet">
          Longer break
        </ButtonLink>
      </div>
    </div>
  );
}

interface GameProps {
  paused: boolean;
  onScore: (score: number) => void;
  onEnd: (score: number) => void;
}

const GAMES: Record<RelaxGameId, (props: GameProps) => React.ReactNode> = {
  "star-catcher": StarCatcher,
  "star-pairs": StarPairs,
  comet: Comet,
  "teacup-tower": TeacupTower,
  "otter-dive": OtterDive,
  greenhouse: Greenhouse,
};

/* ---------- shared canvas bits ---------- */

const W = 480;
const H = 360;
const SKY = "#14152b";
const GOLD = "#f2c14e";
const WHITE = "#f4f3ff";
const METEOR = "#ef7b5a";
const DUSK = "#5b3fa6";

/** A fixed backdrop of faint stars, drawn the same each frame. */
function makeBackdrop(seed: number) {
  let s = seed;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  return Array.from({ length: 60 }, () => ({ x: rnd() * W, y: rnd() * H, r: rnd() * 1.2 + 0.3, a: rnd() * 0.5 + 0.15 }));
}

function drawSky(ctx: CanvasRenderingContext2D, backdrop: ReturnType<typeof makeBackdrop>) {
  ctx.fillStyle = SKY;
  ctx.fillRect(0, 0, W, H);
  for (const b of backdrop) {
    ctx.globalAlpha = b.a;
    ctx.fillStyle = WHITE;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawStar(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 === 0 ? r : r * 0.45;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
}

function GameCanvas({ canvasRef, label, ...props }: { canvasRef: React.RefObject<HTMLCanvasElement | null>; label: string } & React.ComponentProps<"canvas">) {
  return (
    <canvas
      ref={canvasRef}
      width={W}
      height={H}
      role="img"
      aria-label={label}
      className="block aspect-[4/3] w-full max-w-[640px] touch-none rounded-xl border border-line select-none"
      {...props}
    />
  );
}

/** Keeps arrow keys from scrolling the page while a game is on screen. */
function useArrowKeys(onKey: (key: string) => void) {
  const ref = useRef(onKey);
  useEffect(() => {
    ref.current = onKey;
  });
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "].includes(e.key)) e.preventDefault();
      ref.current(e.key);
    };
    window.addEventListener("keydown", down);
    return () => window.removeEventListener("keydown", down);
  }, []);
}

/* ---------- Star Catcher ---------- */

interface Faller {
  x: number;
  y: number;
  v: number;
  kind: "star" | "big" | "meteor";
  spin: number;
}

function StarCatcher({ paused, onScore, onEnd }: GameProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useRef({ paused, onScore, onEnd });
  useEffect(() => {
    live.current = { paused, onScore, onEnd };
  });
  const keysDown = useRef(new Set<string>());

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (["ArrowLeft", "ArrowRight", "a", "d", "A", "D"].includes(e.key)) {
        e.preventDefault();
        keysDown.current.add(e.key.toLowerCase());
      }
    };
    const up = (e: KeyboardEvent) => keysDown.current.delete(e.key.toLowerCase());
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);

  const state = useRef({ x: W / 2, target: null as number | null, items: [] as Faller[], score: 0, lives: 3, t: 0, spawn: 0, over: false });

  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    const backdrop = makeBackdrop(7);
    const s = state.current;
    let last = performance.now();
    let frame = 0;
    const PW = 76;

    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!live.current.paused && !s.over) {
        s.t += dt;
        // Steering: keys, or glide towards the pointer.
        const k = keysDown.current;
        if (k.has("arrowleft") || k.has("a")) s.x -= 360 * dt;
        if (k.has("arrowright") || k.has("d")) s.x += 360 * dt;
        if (s.target !== null) s.x += (s.target - s.x) * Math.min(1, dt * 14);
        s.x = Math.max(PW / 2, Math.min(W - PW / 2, s.x));

        const speed = 1 + s.t / 45;
        s.spawn -= dt;
        if (s.spawn <= 0) {
          const r = Math.random();
          const kind: Faller["kind"] = r < Math.min(0.38, 0.18 + s.t / 300) ? "meteor" : r > 0.93 ? "big" : "star";
          s.items.push({ x: 16 + Math.random() * (W - 32), y: -16, v: (90 + Math.random() * 60) * speed, kind, spin: Math.random() * Math.PI });
          s.spawn = Math.max(0.28, 0.75 - s.t / 120);
        }
        for (const it of s.items) {
          it.y += it.v * dt;
          it.spin += dt * 2;
        }
        const py = H - 28;
        s.items = s.items.filter((it) => {
          const caught = it.y > py - 12 && it.y < py + 12 && Math.abs(it.x - s.x) < PW / 2 + 8;
          if (caught) {
            if (it.kind === "meteor") s.lives -= 1;
            else s.score += it.kind === "big" ? 5 : 1;
            live.current.onScore(s.score);
            return false;
          }
          return it.y < H + 20;
        });
        if (s.lives <= 0) {
          s.over = true;
          live.current.onEnd(s.score);
        }
      }

      drawSky(ctx, backdrop);
      for (const it of s.items) {
        if (it.kind === "meteor") {
          ctx.strokeStyle = "rgba(239,123,90,0.35)";
          ctx.lineWidth = 6;
          ctx.beginPath();
          ctx.moveTo(it.x, it.y);
          ctx.lineTo(it.x - 8, it.y - 30);
          ctx.stroke();
          ctx.fillStyle = METEOR;
          ctx.beginPath();
          ctx.arc(it.x, it.y, 9, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.save();
          ctx.translate(it.x, it.y);
          ctx.rotate(it.spin * 0.3);
          drawStar(ctx, 0, 0, it.kind === "big" ? 14 : 9, it.kind === "big" ? WHITE : GOLD);
          ctx.restore();
        }
      }
      // The catcher: a crescent-moon bowl.
      ctx.fillStyle = DUSK;
      ctx.beginPath();
      ctx.roundRect(s.x - PW / 2, H - 32, PW, 12, 6);
      ctx.fill();
      ctx.fillStyle = GOLD;
      ctx.fillRect(s.x - PW / 2 + 6, H - 34, PW - 12, 3);
      // Lives.
      for (let i = 0; i < 3; i++) {
        ctx.globalAlpha = i < s.lives ? 1 : 0.2;
        drawStar(ctx, W - 18 - i * 22, 18, 8, WHITE);
      }
      ctx.globalAlpha = 1;
      if (live.current.paused && !s.over) {
        ctx.fillStyle = "rgba(10,10,25,0.55)";
        ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = WHITE;
        ctx.font = "600 22px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("Paused", W / 2, H / 2);
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, []);

  const aim = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    state.current.target = ((e.clientX - box.left) / box.width) * W;
  };
  return (
    <GameCanvas
      canvasRef={canvas}
      label="Star Catcher: catch falling stars, avoid meteors"
      onPointerMove={aim}
      onPointerDown={aim}
      onPointerLeave={() => (state.current.target = null)}
    />
  );
}

/* ---------- Star Pairs ---------- */

const PAIR_ICONS = [Star, Moon, Sun, Orbit, Rocket, Sparkles, Cloud, Telescope];
const PAIR_NAMES = ["star", "moon", "sun", "planet", "rocket", "sparkles", "cloud", "telescope"];

function StarPairs({ paused, onScore, onEnd }: GameProps) {
  const [cards] = useState(() => {
    const list = [...PAIR_ICONS.keys(), ...PAIR_ICONS.keys()];
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  });
  const [up, setUp] = useState<number[]>([]);
  const [found, setFound] = useState<Set<number>>(new Set());
  const [moves, setMoves] = useState(0);
  const locked = up.length === 2;

  // Score: 200 for a perfect game (8 moves), 8 fewer per extra move, never below 20.
  const scoreFor = (m: number, pairs: number) => (pairs < 8 ? pairs * 10 : Math.max(20, 200 - (m - 8) * 8));

  function flip(i: number) {
    if (paused || locked || up.includes(i) || found.has(cards[i])) return;
    const next = [...up, i];
    setUp(next);
    if (next.length < 2) return;
    const m = moves + 1;
    setMoves(m);
    const [a, b] = next;
    if (cards[a] === cards[b]) {
      const f = new Set(found).add(cards[a]);
      setFound(f);
      setUp([]);
      onScore(scoreFor(m, f.size));
      if (f.size === 8) window.setTimeout(() => onEnd(scoreFor(m, 8)), 500);
    } else {
      window.setTimeout(() => setUp([]), 750);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-[13px] text-muted tabular-nums">
        {moves} moves · {found.size} of 8 pairs
      </p>
      <div className={cn("grid max-w-[440px] grid-cols-4 gap-2", paused && "pointer-events-none opacity-50")}>
        {cards.map((c, i) => {
          const Icon = PAIR_ICONS[c];
          const shown = up.includes(i) || found.has(c);
          return (
            <button
              key={i}
              type="button"
              onClick={() => flip(i)}
              aria-label={shown ? `Card ${i + 1}: ${PAIR_NAMES[c]}` : `Card ${i + 1}, face down`}
              className={cn(
                "flex aspect-square items-center justify-center rounded-xl border transition-[background-color,border-color,transform] duration-200",
                found.has(c)
                  ? "border-accent/50 bg-accent-soft/30 text-accent-ink"
                  : shown
                    ? "border-line-strong bg-raised text-ink"
                    : "border-line bg-dusk-deep hover:-translate-y-0.5 hover:border-line-strong",
              )}
            >
              {shown ? <Icon size={28} aria-hidden="true" /> : <span className="size-1.5 rounded-full bg-silver-dim" aria-hidden="true" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ---------- Comet ---------- */

const COLS = 20;
const ROWS = 15;
const CELL = W / COLS;
type Dir = "up" | "down" | "left" | "right";
const STEP: Record<Dir, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const OPPOSITE: Record<Dir, Dir> = { up: "down", down: "up", left: "right", right: "left" };

function Comet({ paused, onScore, onEnd }: GameProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useRef({ paused, onScore, onEnd });
  useEffect(() => {
    live.current = { paused, onScore, onEnd };
  });
  const state = useRef({
    body: [
      [6, 7],
      [5, 7],
      [4, 7],
    ] as Array<[number, number]>,
    dir: "right" as Dir,
    queue: [] as Dir[],
    dust: [14, 7] as [number, number],
    score: 0,
    over: false,
  });

  const turn = useCallback((d: Dir) => {
    const s = state.current;
    const lastDir = s.queue.at(-1) ?? s.dir;
    if (d !== lastDir && d !== OPPOSITE[lastDir] && s.queue.length < 3) s.queue.push(d);
  }, []);

  useArrowKeys((key) => {
    const map: Record<string, Dir> = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right", w: "up", s: "down", a: "left", d: "right" };
    const d = map[key] ?? map[key.toLowerCase()];
    if (d) turn(d);
  });

  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    const backdrop = makeBackdrop(3);
    const s = state.current;
    let frame = 0;
    let acc = 0;
    let last = performance.now();

    const placeDust = () => {
      for (;;) {
        const p: [number, number] = [Math.floor(Math.random() * COLS), Math.floor(Math.random() * ROWS)];
        if (!s.body.some(([x, y]) => x === p[0] && y === p[1])) return p;
      }
    };

    const step = () => {
      if (s.queue.length) s.dir = s.queue.shift()!;
      const [dx, dy] = STEP[s.dir];
      const head: [number, number] = [(s.body[0][0] + dx + COLS) % COLS, (s.body[0][1] + dy + ROWS) % ROWS];
      const eats = head[0] === s.dust[0] && head[1] === s.dust[1];
      const body = eats ? s.body : s.body.slice(0, -1);
      if (body.some(([x, y]) => x === head[0] && y === head[1])) {
        s.over = true;
        live.current.onEnd(s.score);
        return;
      }
      s.body = [head, ...body];
      if (eats) {
        s.score += 10;
        live.current.onScore(s.score);
        s.dust = placeDust();
      }
    };

    const loop = (now: number) => {
      const dt = now - last;
      last = now;
      if (!live.current.paused && !s.over) {
        acc += dt;
        const every = Math.max(70, 140 - s.body.length * 2);
        while (acc >= every && !s.over) {
          acc -= every;
          step();
        }
      }
      drawSky(ctx, backdrop);
      drawStar(ctx, s.dust[0] * CELL + CELL / 2, s.dust[1] * CELL + CELL / 2, CELL * 0.42, GOLD);
      s.body.forEach(([x, y], i) => {
        const fade = 1 - i / (s.body.length + 4);
        ctx.globalAlpha = Math.max(0.25, fade);
        ctx.fillStyle = i === 0 ? WHITE : DUSK;
        ctx.beginPath();
        ctx.arc(x * CELL + CELL / 2, y * CELL + CELL / 2, i === 0 ? CELL * 0.48 : CELL * (0.42 - Math.min(0.2, i * 0.008)), 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.globalAlpha = 1;
      if (live.current.paused && !s.over) {
        ctx.fillStyle = "rgba(10,10,25,0.55)";
        ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = WHITE;
        ctx.font = "600 22px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("Paused", W / 2, H / 2);
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, []);

  const swipe = useRef<{ x: number; y: number } | null>(null);
  const pad = (d: Dir, Icon: typeof ArrowUp, label: string) => (
    <Button size="sm" aria-label={label} className="w-12" onClick={() => turn(d)}>
      <Icon size={16} aria-hidden="true" />
    </Button>
  );
  return (
    <div className="flex flex-col items-start gap-3">
      <GameCanvas
        canvasRef={canvas}
        label="Comet: steer to collect stardust"
        onPointerDown={(e) => (swipe.current = { x: e.clientX, y: e.clientY })}
        onPointerUp={(e) => {
          const from = swipe.current;
          swipe.current = null;
          if (!from) return;
          const dx = e.clientX - from.x;
          const dy = e.clientY - from.y;
          if (Math.max(Math.abs(dx), Math.abs(dy)) < 20) return;
          turn(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up");
        }}
      />
      <div className="grid grid-cols-3 gap-1 self-center sm:hidden">
        <span />
        {pad("up", ArrowUp, "Up")}
        <span />
        {pad("left", ArrowLeft, "Left")}
        {pad("down", ArrowDown, "Down")}
        {pad("right", ArrowRight, "Right")}
      </div>
    </div>
  );
}

/** Dims a canvas game and says it's paused. */
function drawPaused(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = "rgba(10,10,25,0.55)";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = WHITE;
  ctx.font = "600 22px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("Paused", W / 2, H / 2);
}

/** Keeps a game's props in a ref, so its animation loop always sees the latest. */
function useLive(props: GameProps) {
  const live = useRef(props);
  useEffect(() => {
    live.current = props;
  });
  return live;
}

/* ---------- Teacup Tower ---------- */

const CUP_H = 26;
const CUP_COLORS = ["#f2c6b4", "#b9d8c2", "#c9c1ef", "#f4dd9b", "#a9cbe8", "#efb3c4"];

interface Cup {
  x: number;
  w: number;
}

function drawCup(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, color: string) {
  // Saucer, cup body and a handle on the right.
  ctx.fillStyle = "rgba(255,255,255,0.75)";
  ctx.beginPath();
  ctx.roundRect(x - 3, y + CUP_H - 5, w + 6, 5, 2.5);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x, y + 2, w, CUP_H - 7, [3, 3, 9, 9]);
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(x + w, y + 10, 5, -Math.PI / 2, Math.PI / 2);
  ctx.stroke();
  ctx.fillStyle = "rgba(255,255,255,0.35)";
  ctx.fillRect(x + 4, y + 5, Math.max(0, w - 8), 3);
}

function TeacupTower({ paused, onScore, onEnd }: GameProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useLive({ paused, onScore, onEnd });
  const state = useRef({
    stack: [{ x: W / 2 - 80, w: 160 }] as Cup[],
    moving: { x: 0, w: 160, dir: 1 },
    falling: [] as Array<Cup & { y: number; vy: number; color: string }>,
    camera: 0,
    score: 0,
    perfect: 0,
    over: false,
  });

  function drop() {
    const s = state.current;
    if (live.current.paused || s.over) return;
    const top = s.stack[s.stack.length - 1];
    const m = s.moving;
    const y = H - 40 - s.stack.length * CUP_H;
    const color = CUP_COLORS[s.stack.length % CUP_COLORS.length];
    // A near-perfect drop snaps into place, and a run of them widens the cup again.
    if (Math.abs(m.x - top.x) < 5) {
      s.perfect += 1;
      const w = Math.min(160, top.w + (s.perfect >= 3 ? 8 : 0));
      s.stack.push({ x: top.x - (w - top.w) / 2, w });
      s.score += 2;
    } else {
      s.perfect = 0;
      const left = Math.max(m.x, top.x);
      const right = Math.min(m.x + m.w, top.x + top.w);
      if (right - left <= 0) {
        s.falling.push({ x: m.x, w: m.w, y, vy: 0, color });
        s.over = true;
        live.current.onEnd(s.score);
        return;
      }
      // Whatever overhangs breaks off and falls.
      if (m.x < left) s.falling.push({ x: m.x, w: left - m.x, y, vy: 0, color });
      if (m.x + m.w > right) s.falling.push({ x: right, w: m.x + m.w - right, y, vy: 0, color });
      s.stack.push({ x: left, w: right - left });
      s.score += 1;
    }
    live.current.onScore(s.score);
    const next = s.stack[s.stack.length - 1];
    // The next cup slides in from alternate sides.
    s.moving = s.stack.length % 2 ? { x: 0, w: next.w, dir: 1 } : { x: W - next.w, w: next.w, dir: -1 };
  }

  useArrowKeys((key) => {
    if (key === " " || key === "Enter" || key === "ArrowDown") drop();
  });

  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    const s = state.current;
    let last = performance.now();
    let frame = 0;
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!live.current.paused) {
        if (!s.over) {
          const speed = 150 + Math.min(260, s.stack.length * 9);
          const m = s.moving;
          m.x += m.dir * speed * dt;
          if (m.x > W - m.w) m.dir = -1;
          if (m.x < 0) m.dir = 1;
        }
        for (const f of s.falling) {
          f.vy += 900 * dt;
          f.y += f.vy * dt;
        }
        s.falling = s.falling.filter((f) => f.y + s.camera < H + 60);
        const want = Math.max(0, s.stack.length * CUP_H - 170);
        s.camera += (want - s.camera) * Math.min(1, dt * 5);
      }

      // The café: warm wall, a window at night, and the counter.
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, "#3a2620");
      g.addColorStop(1, "#24171a");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "rgba(255,214,150,0.08)";
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc(80 + i * 160, 34, 60, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = "#f6cf86";
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc(80 + i * 160, 30, 6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.save();
      ctx.translate(0, s.camera);
      ctx.fillStyle = "#5a3a2c";
      ctx.fillRect(0, H - 40 + CUP_H, W, 400);
      ctx.fillStyle = "#7a5040";
      ctx.fillRect(0, H - 40 + CUP_H, W, 5);
      s.stack.forEach((c, i) => drawCup(ctx, c.x, H - 40 - i * CUP_H, c.w, CUP_COLORS[i % CUP_COLORS.length]));
      if (!s.over) drawCup(ctx, s.moving.x, H - 40 - s.stack.length * CUP_H, s.moving.w, CUP_COLORS[s.stack.length % CUP_COLORS.length]);
      for (const f of s.falling) drawCup(ctx, f.x, f.y, f.w, f.color);
      ctx.restore();
      ctx.fillStyle = WHITE;
      ctx.font = "600 15px sans-serif";
      ctx.textAlign = "left";
      ctx.fillText(`${s.stack.length - 1} cups`, 14, H - 12);
      if (s.perfect >= 2) {
        ctx.fillStyle = GOLD;
        ctx.fillText(`Perfect ×${s.perfect}`, 14, 22);
      }
      if (live.current.paused && !s.over) drawPaused(ctx);
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [live]);

  return <GameCanvas canvasRef={canvas} label="Teacup Tower: stack the sliding teacups" onPointerDown={drop} />;
}

/* ---------- Otter Dive ---------- */

interface Kelp {
  x: number;
  /** Top of the gap, from the surface. */
  gap: number;
  passed: boolean;
  pearl: boolean;
}

const OTTER_X = 110;
const GAP = 124;
const KELP_W = 46;

function OtterDive({ paused, onScore, onEnd }: GameProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useLive({ paused, onScore, onEnd });
  const holding = useRef({ pointer: false, keys: false });
  const state = useRef({ y: H / 2, vy: 0, kelp: [] as Kelp[], next: 0, t: 0, score: 0, over: false, bubbles: [] as Array<{ x: number; y: number; r: number }> });

  useEffect(() => {
    const isDive = (k: string) => k === " " || k === "ArrowDown" || k === "s" || k === "S";
    const down = (e: KeyboardEvent) => {
      if (!isDive(e.key)) return;
      e.preventDefault();
      holding.current.keys = true;
    };
    const up = (e: KeyboardEvent) => {
      if (isDive(e.key)) holding.current.keys = false;
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);

  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    const s = state.current;
    s.bubbles = Array.from({ length: 18 }, () => ({ x: Math.random() * W, y: Math.random() * H, r: 1 + Math.random() * 3 }));
    let last = performance.now();
    let frame = 0;
    const SURFACE = 30;
    const FLOOR = H - 24;

    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!live.current.paused && !s.over) {
        s.t += dt;
        const speed = 140 + Math.min(110, s.t * 2.5);
        // The otter floats up on its own; holding makes it dive.
        const diving = holding.current.pointer || holding.current.keys;
        s.vy += (diving ? 620 : -430) * dt;
        s.vy = Math.max(-260, Math.min(300, s.vy));
        s.y += s.vy * dt;
        if (s.y < SURFACE + 12) {
          s.y = SURFACE + 12;
          s.vy = 0;
        }
        if (s.y > FLOOR - 12) {
          s.y = FLOOR - 12;
          s.vy = 0;
        }
        s.next -= dt * speed;
        if (s.next <= 0) {
          const gap = SURFACE + 30 + Math.random() * (FLOOR - SURFACE - GAP - 60);
          s.kelp.push({ x: W + KELP_W, gap, passed: false, pearl: Math.random() < 0.45 });
          s.next = 230;
        }
        for (const k of s.kelp) k.x -= speed * dt;
        s.kelp = s.kelp.filter((k) => k.x > -KELP_W * 2);
        for (const k of s.kelp) {
          const overlapX = OTTER_X + 16 > k.x - KELP_W / 2 && OTTER_X - 16 < k.x + KELP_W / 2;
          if (overlapX && (s.y - 10 < k.gap || s.y + 10 > k.gap + GAP)) {
            s.over = true;
            live.current.onEnd(s.score);
          }
          if (k.pearl && Math.abs(k.x - OTTER_X) < 18 && Math.abs(k.gap + GAP / 2 - s.y) < 22) {
            k.pearl = false;
            s.score += 3;
            live.current.onScore(s.score);
          }
          if (!k.passed && k.x + KELP_W / 2 < OTTER_X - 16) {
            k.passed = true;
            s.score += 1;
            live.current.onScore(s.score);
          }
        }
        for (const b of s.bubbles) {
          b.y -= (20 + b.r * 10) * dt;
          b.x -= speed * 0.3 * dt;
          if (b.y < SURFACE) b.y = FLOOR;
          if (b.x < 0) b.x = W;
        }
      }

      // Water, light from the surface, the seabed.
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, "#1f6f8b");
      g.addColorStop(1, "#0b2236");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "rgba(190,235,255,0.25)";
      ctx.fillRect(0, 0, W, SURFACE);
      ctx.fillStyle = "rgba(255,255,255,0.05)";
      for (let i = 0; i < 4; i++) {
        const x = ((i * 150 - s.t * 12) % (W + 150)) + 60;
        ctx.beginPath();
        ctx.moveTo(x, SURFACE);
        ctx.lineTo(x + 40, SURFACE);
        ctx.lineTo(x - 30, H);
        ctx.lineTo(x - 90, H);
        ctx.fill();
      }
      ctx.strokeStyle = "rgba(255,255,255,0.35)";
      for (const b of s.bubbles) {
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = "#c9b27a";
      ctx.fillRect(0, FLOOR, W, H - FLOOR);

      for (const k of s.kelp) {
        // Rock hanging from above, kelp swaying up from the seabed.
        ctx.fillStyle = "#4a4560";
        ctx.beginPath();
        ctx.roundRect(k.x - KELP_W / 2, SURFACE, KELP_W, k.gap - SURFACE, [0, 0, 14, 14]);
        ctx.fill();
        ctx.fillStyle = "#2f8f55";
        ctx.beginPath();
        ctx.roundRect(k.x - KELP_W / 2 + 6, k.gap + GAP, KELP_W - 12, FLOOR - k.gap - GAP, [14, 14, 0, 0]);
        ctx.fill();
        ctx.fillStyle = "#47b06d";
        for (let y = k.gap + GAP + 14; y < FLOOR; y += 22) {
          const sway = Math.sin(s.t * 3 + y / 20) * 4;
          ctx.beginPath();
          ctx.ellipse(k.x - 12 + sway, y, 10, 5, -0.5, 0, Math.PI * 2);
          ctx.ellipse(k.x + 12 + sway, y + 10, 10, 5, 0.5, 0, Math.PI * 2);
          ctx.fill();
        }
        if (k.pearl) {
          ctx.fillStyle = "#fbf7ee";
          ctx.beginPath();
          ctx.arc(k.x, k.gap + GAP / 2, 7, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "rgba(255,255,255,0.9)";
          ctx.beginPath();
          ctx.arc(k.x - 2, k.gap + GAP / 2 - 2, 2, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // The otter, tilted the way it's swimming.
      ctx.save();
      ctx.translate(OTTER_X, s.y);
      ctx.rotate(Math.max(-0.5, Math.min(0.5, s.vy / 500)));
      ctx.fillStyle = "#8a5a3b";
      ctx.beginPath();
      ctx.ellipse(-6, 0, 20, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(-28, 2, 10, 4, 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#e3c9a4";
      ctx.beginPath();
      ctx.ellipse(-4, 4, 13, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#8a5a3b";
      ctx.beginPath();
      ctx.arc(14, -3, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#e3c9a4";
      ctx.beginPath();
      ctx.arc(19, -1, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#1a1a1a";
      ctx.beginPath();
      ctx.arc(16, -6, 1.8, 0, Math.PI * 2);
      ctx.arc(22, -2, 1.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      if (s.t < 3 && !s.over) {
        ctx.fillStyle = WHITE;
        ctx.font = "600 16px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("Hold to dive, let go to float", W / 2, H / 2 + 80);
      }
      if (live.current.paused && !s.over) drawPaused(ctx);
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [live]);

  const letGo = () => {
    holding.current.pointer = false;
  };
  return (
    <GameCanvas
      canvasRef={canvas}
      label="Otter Dive: hold to dive through the kelp"
      onPointerDown={() => {
        holding.current.pointer = true;
      }}
      onPointerUp={letGo}
      onPointerLeave={letGo}
      onPointerCancel={letGo}
    />
  );
}

/* ---------- Greenhouse ---------- */

const PLANTS: Array<{ name: string; Icon: typeof Star; bg: string; fg: string }> = [
  { name: "Seed", Icon: Bean, bg: "#5b4636", fg: "#f1dfc6" },
  { name: "Sprout", Icon: Sprout, bg: "#3f5e3a", fg: "#d6f0c2" },
  { name: "Fern", Icon: Leaf, bg: "#2f6b45", fg: "#d2f5dc" },
  { name: "Clover", Icon: Clover, bg: "#2d7a5e", fg: "#d8fbe9" },
  { name: "Daisy", Icon: Flower, bg: "#c9a227", fg: "#2b2208" },
  { name: "Rose", Icon: Flower2, bg: "#c0506a", fg: "#fff0f3" },
  { name: "Pine", Icon: TreePine, bg: "#21573f", fg: "#e1f7ea" },
  { name: "Oak", Icon: TreeDeciduous, bg: "#3d6a2a", fg: "#eefbe0" },
  { name: "Grove", Icon: Trees, bg: "#e0b84f", fg: "#2a1f05" },
];
const SIDE = 4;

/** Slides one row towards its start, growing equal neighbours once. Tiers are 1-based; 0 is empty. */
export function slideRow(row: number[]) {
  const tiles = row.filter(Boolean);
  const out: number[] = [];
  let gained = 0;
  for (let i = 0; i < tiles.length; i++) {
    if (tiles[i] === tiles[i + 1] && tiles[i] < PLANTS.length) {
      out.push(tiles[i] + 1);
      gained += 2 ** (tiles[i] + 1);
      i++;
    } else out.push(tiles[i]);
  }
  while (out.length < row.length) out.push(0);
  return { row: out, gained };
}

function moveGrid(grid: number[], dir: Dir) {
  const next = [...grid];
  let gained = 0;
  for (let line = 0; line < SIDE; line++) {
    // The cells of this line, in the order they slide towards.
    const cells = Array.from({ length: SIDE }, (_, i) => {
      if (dir === "left") return line * SIDE + i;
      if (dir === "right") return line * SIDE + (SIDE - 1 - i);
      if (dir === "up") return i * SIDE + line;
      return (SIDE - 1 - i) * SIDE + line;
    });
    const slid = slideRow(cells.map((c) => grid[c]));
    cells.forEach((c, i) => (next[c] = slid.row[i]));
    gained += slid.gained;
  }
  return { grid: next, gained, moved: next.some((v, i) => v !== grid[i]) };
}

function plant(grid: number[]) {
  const empty = grid.flatMap((v, i) => (v ? [] : [i]));
  if (empty.length === 0) return grid;
  const next = [...grid];
  next[empty[Math.floor(Math.random() * empty.length)]] = Math.random() < 0.9 ? 1 : 2;
  return next;
}

function Greenhouse({ paused, onScore, onEnd }: GameProps) {
  const [game, setGame] = useState(() => ({ grid: plant(plant(Array(SIDE * SIDE).fill(0))), score: 0, over: false }));
  const live = useLive({ paused, onScore, onEnd });

  function move(dir: Dir) {
    if (paused) return;
    setGame((g) => {
      if (g.over) return g;
      const m = moveGrid(g.grid, dir);
      if (!m.moved) return g;
      const grid = plant(m.grid);
      const stuck = (["up", "down", "left", "right"] as Dir[]).every((d) => !moveGrid(grid, d).moved);
      return { grid, score: g.score + m.gained, over: stuck };
    });
  }

  // Tell the page about the score, and the end, after the grid changes.
  useEffect(() => {
    live.current.onScore(game.score);
    if (game.over) window.setTimeout(() => live.current.onEnd(game.score), 600);
  }, [game.score, game.over, live]);

  useArrowKeys((key) => {
    const k = key.toLowerCase();
    const dir: Dir | undefined = ({ arrowup: "up", w: "up", arrowdown: "down", s: "down", arrowleft: "left", a: "left", arrowright: "right", d: "right" } as Record<string, Dir>)[k];
    if (dir) move(dir);
  });

  const swipe = useRef<{ x: number; y: number } | null>(null);
  const best = Math.max(...game.grid);
  const pad = (d: Dir, Icon: typeof ArrowUp, label: string) => (
    <Button size="sm" aria-label={label} className="w-12" onClick={() => move(d)}>
      <Icon size={16} aria-hidden="true" />
    </Button>
  );
  return (
    <div className="flex flex-col items-start gap-3">
      <p className="text-[13px] text-muted">
        Best plant so far: <span className="font-medium text-ink">{PLANTS[best - 1]?.name ?? "—"}</span>
        {best < PLANTS.length && <> · next up: {PLANTS[best]?.name}</>}
      </p>
      <div
        className={cn("grid w-full max-w-[400px] touch-none grid-cols-4 gap-2 rounded-2xl bg-[#3b2a20] p-2 select-none", paused && "opacity-50")}
        role="grid"
        aria-label="Greenhouse potting bench"
        onPointerDown={(e) => (swipe.current = { x: e.clientX, y: e.clientY })}
        onPointerUp={(e) => {
          const from = swipe.current;
          swipe.current = null;
          if (!from) return;
          const dx = e.clientX - from.x;
          const dy = e.clientY - from.y;
          if (Math.max(Math.abs(dx), Math.abs(dy)) < 20) return;
          move(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up");
        }}
      >
        {game.grid.map((tier, i) => {
          const p = PLANTS[tier - 1];
          return (
            <div
              key={i}
              role="gridcell"
              aria-label={p ? p.name : "Empty pot"}
              className="flex aspect-square flex-col items-center justify-center gap-0.5 rounded-xl transition-colors duration-150"
              style={{ background: p ? p.bg : "rgba(255,255,255,0.06)", color: p?.fg }}
            >
              {p && (
                <>
                  <p.Icon size={30} aria-hidden="true" />
                  <span className="text-[11px] font-medium">{p.name}</span>
                </>
              )}
            </div>
          );
        })}
      </div>
      <div className="grid grid-cols-3 gap-1 self-center sm:hidden">
        <span />
        {pad("up", ArrowUp, "Up")}
        <span />
        {pad("left", ArrowLeft, "Left")}
        {pad("down", ArrowDown, "Down")}
        {pad("right", ArrowRight, "Right")}
      </div>
    </div>
  );
}
