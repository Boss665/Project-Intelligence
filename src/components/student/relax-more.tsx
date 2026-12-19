"use client";

/**
 * More break games: Rooftop Courier (a platformer), Snail Siege (tower
 * defence) and Hilltop Banners (a turn-based territory game against the
 * computer). They share the kit in ./relax-kit.
 */
import { ArrowLeft, ArrowRight, ArrowUp, Castle, Church, Coins, Droplets, Flag, House, Leaf, Tent, Warehouse } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/core";
import { cn } from "@/lib/cn";
import { drawPaused, GameCanvas, type GameProps, GOLD, H, useHeldKeys, useLive, W, WHITE } from "./relax-kit";

/* ---------- Rooftop Courier (platformer) ---------- */

interface Roof {
  x: number;
  /** The top of the roof. */
  y: number;
  w: number;
  /** A floating awning rather than a building. */
  ledge?: boolean;
}
interface Parcel {
  x: number;
  y: number;
  taken: boolean;
}
interface Pigeon {
  x: number;
  y: number;
  phase: number;
}

const CAT = 20;
const GRAVITY = 1500;
const JUMP_V = 570;
const RUN = 230;

/** Deterministic 0–1 noise from a number, for window lights that don't flicker. */
const hash = (n: number) => {
  const x = Math.sin(n * 127.1) * 43758.5453;
  return x - Math.floor(x);
};

export function RooftopCourier({ paused, onScore, onEnd }: GameProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useLive({ paused, onScore, onEnd });
  const keys = useHeldKeys(["arrowleft", "arrowright", "arrowup", "a", "d", "w", " "]);
  const touch = useRef({ left: false, right: false, jump: false });
  const state = useRef({
    x: 60,
    y: 200,
    vx: 0,
    vy: 0,
    grounded: false,
    coyote: 0,
    buffer: 0,
    jumpHeld: false,
    camera: 0,
    far: 60,
    roofs: [{ x: -40, y: 260, w: 320 }] as Roof[],
    parcels: [] as Parcel[],
    pigeons: [] as Pigeon[],
    parcelsTaken: 0,
    score: 0,
    t: 0,
    over: false,
  });

  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    const s = state.current;
    let last = performance.now();
    let frame = 0;

    /** Builds the city ahead of the camera. */
    const extend = () => {
      let end = s.roofs.filter((r) => !r.ledge).at(-1)!;
      while (end.x + end.w < s.camera + W * 2) {
        const hard = Math.min(1, s.far / 6000);
        const gap = 50 + Math.random() * (40 + 50 * hard);
        const y = Math.max(170, Math.min(310, end.y + (Math.random() - 0.5) * 110));
        const roof: Roof = { x: end.x + end.w + gap, y, w: 110 + Math.random() * (170 - 70 * hard) };
        s.roofs.push(roof);
        // A ledge over some gaps, a parcel on many roofs, and pigeons later on.
        if (gap > 75 && Math.random() < 0.5) s.roofs.push({ x: end.x + end.w + gap / 2 - 30, y: Math.min(end.y, y) - 70, w: 60, ledge: true });
        if (Math.random() < 0.6) s.parcels.push({ x: roof.x + roof.w / 2, y: roof.y - 40 - Math.random() * 40, taken: false });
        if (s.far > 800 && Math.random() < 0.25 + hard * 0.3) s.pigeons.push({ x: roof.x + roof.w, y: roof.y - 30 - Math.random() * 60, phase: Math.random() * 6 });
        end = roof;
      }
      s.roofs = s.roofs.filter((r) => r.x + r.w > s.camera - 50);
      s.parcels = s.parcels.filter((p) => p.x > s.camera - 50);
      s.pigeons = s.pigeons.filter((p) => p.x > s.camera - 80);
    };

    const loop = (now: number) => {
      const dt = Math.min(0.033, (now - last) / 1000);
      last = now;
      if (!live.current.paused && !s.over) {
        s.t += dt;
        const k = keys.current;
        const left = k.has("arrowleft") || k.has("a") || touch.current.left;
        const right = k.has("arrowright") || k.has("d") || touch.current.right;
        const jump = k.has("arrowup") || k.has("w") || k.has(" ") || touch.current.jump;
        // Running, with a little slide when you let go.
        const want = (right ? RUN : 0) - (left ? RUN : 0);
        s.vx += (want - s.vx) * Math.min(1, dt * (s.grounded ? 12 : 5));
        // Jumping forgives a late press (coyote time) and an early one (a buffer).
        s.coyote = s.grounded ? 0.1 : Math.max(0, s.coyote - dt);
        s.buffer = jump && !s.jumpHeld ? 0.12 : Math.max(0, s.buffer - dt);
        if (s.buffer > 0 && s.coyote > 0) {
          s.vy = -JUMP_V;
          s.buffer = 0;
          s.coyote = 0;
        }
        // Letting go early makes a shorter hop.
        if (!jump && s.vy < -220) s.vy = -220;
        s.jumpHeld = jump;
        s.vy = Math.min(900, s.vy + GRAVITY * dt);

        const prevBottom = s.y + CAT;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.x = Math.max(s.camera + 4, s.x);
        s.grounded = false;
        for (const r of s.roofs) {
          const over = s.x + CAT > r.x && s.x < r.x + r.w;
          if (over && s.vy >= 0 && prevBottom <= r.y + 2 && s.y + CAT >= r.y) {
            s.y = r.y - CAT;
            s.vy = 0;
            s.grounded = true;
          } else if (!r.ledge && over && s.y + CAT > r.y + 6 && prevBottom > r.y + 2) {
            // Ran into the side of a building: stop at its wall.
            s.x = s.vx > 0 ? r.x - CAT : r.x + r.w;
            s.vx = 0;
          }
        }
        for (const p of s.parcels) {
          if (!p.taken && Math.abs(p.x - (s.x + CAT / 2)) < 18 && Math.abs(p.y - (s.y + CAT / 2)) < 20) {
            p.taken = true;
            s.parcelsTaken += 1;
          }
        }
        for (const p of s.pigeons) {
          p.x -= 40 * dt;
          p.phase += dt * 8;
          if (Math.abs(p.x - (s.x + CAT / 2)) < 16 && Math.abs(p.y - (s.y + CAT / 2)) < 14) {
            s.over = true;
          }
        }
        s.camera = Math.max(s.camera, s.x - 170);
        s.far = Math.max(s.far, s.x);
        extend();
        const score = Math.floor(s.far / 40) + s.parcelsTaken * 5;
        if (score !== s.score) {
          s.score = score;
          live.current.onScore(score);
        }
        if (s.y > H + 40) s.over = true;
        if (s.over) live.current.onEnd(s.score);
      }

      // Dusk over the city: sky, a far skyline that moves slowly, then the rooftops.
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, "#2b2350");
      g.addColorStop(0.55, "#8a4b6e");
      g.addColorStop(1, "#e59a6b");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "#f7d79a";
      ctx.beginPath();
      ctx.arc(380, 110, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(40,28,60,0.55)";
      const farShift = s.camera * 0.3;
      for (let i = Math.floor(farShift / 50) - 1; i < farShift / 50 + 12; i++) {
        const h = 60 + hash(i) * 110;
        ctx.fillRect(i * 50 - farShift, H - h, 46, h);
      }
      ctx.save();
      ctx.translate(-s.camera, 0);
      for (const r of s.roofs) {
        if (r.ledge) {
          // A striped awning.
          for (let x = 0; x < r.w; x += 12) {
            ctx.fillStyle = (x / 12) % 2 ? "#e9e1d0" : "#c8554f";
            ctx.fillRect(r.x + x, r.y, Math.min(12, r.w - x), 8);
          }
          continue;
        }
        ctx.fillStyle = "#2a2035";
        ctx.fillRect(r.x, r.y, r.w, H - r.y);
        ctx.fillStyle = "#4a3a55";
        ctx.fillRect(r.x - 3, r.y, r.w + 6, 6);
        for (let wx = r.x + 12; wx < r.x + r.w - 14; wx += 24) {
          for (let wy = r.y + 20; wy < H; wy += 30) {
            ctx.fillStyle = hash(wx * 3.1 + wy) > 0.55 ? "#f4c56b" : "#3a2f48";
            ctx.fillRect(wx, wy, 10, 14);
          }
        }
        // A chimney on some roofs.
        if (hash(r.x) > 0.6) {
          ctx.fillStyle = "#3b2d47";
          ctx.fillRect(r.x + r.w * 0.7, r.y - 18, 14, 18);
        }
      }
      for (const p of s.parcels) {
        if (p.taken) continue;
        const bob = Math.sin(s.t * 3 + p.x) * 3;
        ctx.fillStyle = "#c9925a";
        ctx.fillRect(p.x - 8, p.y - 8 + bob, 16, 14);
        ctx.fillStyle = "#7a5230";
        ctx.fillRect(p.x - 1, p.y - 8 + bob, 2, 14);
        ctx.fillRect(p.x - 8, p.y - 2 + bob, 16, 2);
      }
      for (const p of s.pigeons) {
        ctx.fillStyle = "#c9c6d6";
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, 9, 6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(p.x - 2, p.y);
        ctx.lineTo(p.x + 4, p.y - 8 - Math.sin(p.phase) * 5);
        ctx.lineTo(p.x + 8, p.y);
        ctx.fill();
        ctx.fillStyle = "#f2a24a";
        ctx.fillRect(p.x - 12, p.y - 1, 4, 2);
      }
      // The courier cat, facing the way it runs.
      ctx.save();
      ctx.translate(s.x + CAT / 2, s.y + CAT / 2);
      if (s.vx < -5) ctx.scale(-1, 1);
      ctx.fillStyle = "#1d1a24";
      ctx.beginPath();
      ctx.roundRect(-10, -6, 20, 14, 6);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(8, -8, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(3, -12);
      ctx.lineTo(5, -19);
      ctx.lineTo(8, -13);
      ctx.moveTo(9, -13);
      ctx.lineTo(12, -19);
      ctx.lineTo(14, -11);
      ctx.fill();
      ctx.strokeStyle = "#1d1a24";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-10, 0);
      ctx.quadraticCurveTo(-18, -4 + Math.sin(s.t * 10) * 3, -16, -14);
      ctx.stroke();
      ctx.fillStyle = GOLD;
      ctx.fillRect(-6, -4, 8, 6);
      ctx.fillStyle = "#9be38a";
      ctx.fillRect(9, -10, 2, 2);
      ctx.restore();
      ctx.restore();

      ctx.fillStyle = WHITE;
      ctx.font = "600 14px sans-serif";
      ctx.textAlign = "left";
      ctx.fillText(`${s.parcelsTaken} parcels`, 12, 20);
      if (s.t < 3 && !s.over) {
        ctx.textAlign = "center";
        ctx.font = "600 16px sans-serif";
        ctx.fillText("Run right, jump the gaps, mind the pigeons", W / 2, 60);
      }
      if (live.current.paused && !s.over) drawPaused(ctx);
      frame = requestAnimationFrame(loop);
    };
    extend();
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [live, keys]);

  const hold = (key: "left" | "right" | "jump", label: string, Icon: typeof ArrowUp, className?: string) => (
    <Button
      size="sm"
      aria-label={label}
      className={cn("h-12 touch-none select-none", className)}
      onPointerDown={() => {
        touch.current[key] = true;
      }}
      onPointerUp={() => {
        touch.current[key] = false;
      }}
      onPointerLeave={() => {
        touch.current[key] = false;
      }}
      onPointerCancel={() => {
        touch.current[key] = false;
      }}
    >
      <Icon size={18} aria-hidden="true" />
    </Button>
  );
  return (
    <div className="flex flex-col items-start gap-3">
      <GameCanvas canvasRef={canvas} label="Rooftop Courier: run and jump across the rooftops" />
      <div className="flex w-full max-w-[640px] justify-between gap-2 sm:hidden">
        <div className="flex gap-2">
          {hold("left", "Run left", ArrowLeft, "w-14")}
          {hold("right", "Run right", ArrowRight, "w-14")}
        </div>
        {hold("jump", "Jump", ArrowUp, "w-20")}
      </div>
    </div>
  );
}

/* ---------- Snail Siege (tower defence) ---------- */

const TILE = 40;
const COLS_TD = W / TILE;
const ROWS_TD = H / TILE;

/** The garden path, as tile corners the snails crawl between. */
const PATH: Array<[number, number]> = [
  [-1, 1],
  [3, 1],
  [3, 6],
  [1, 6],
  [1, 8],
  [7, 8],
  [7, 3],
  [10, 3],
  [10, 6],
  [12, 6],
];

/** Every tile the path (and the lettuce patch) covers, so nothing can be built on it. */
const PATH_TILES = (() => {
  const set = new Set<string>(["11,4", "11,5"]);
  for (let i = 0; i < PATH.length - 1; i++) {
    const [ax, ay] = PATH[i];
    const [bx, by] = PATH[i + 1];
    const steps = Math.max(Math.abs(bx - ax), Math.abs(by - ay));
    for (let n = 0; n <= steps; n++) set.add(`${ax + Math.sign(bx - ax) * n},${ay + Math.sign(by - ay) * n}`);
  }
  return set;
})();

type TowerKind = "hedgehog" | "sprinkler" | "frog";

/** A little spiky ball, for the hedgehog (in the same shape as an icon). */
function Spiky({ size = 18, ...props }: { size?: number } & React.ComponentProps<"svg">) {
  const points = Array.from({ length: 16 }, (_, i) => {
    const a = (i / 16) * Math.PI * 2;
    const r = i % 2 ? 6.5 : 10;
    return `${12 + Math.cos(a) * r},${12 + Math.sin(a) * r}`;
  }).join(" ");
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" {...props}>
      <polygon points={points} />
    </svg>
  );
}

const TOWERS: Record<TowerKind, { name: string; cost: number; range: number; every: number; damage: number; color: string; Icon: (props: { size?: number; style?: React.CSSProperties; "aria-hidden"?: boolean | "true" }) => React.ReactNode; about: string }> = {
  hedgehog: { name: "Hedgehog", cost: 30, range: 70, every: 0.6, damage: 2, color: "#a77b52", Icon: Spiky, about: "Quick, short reach" },
  sprinkler: { name: "Sprinkler", cost: 40, range: 80, every: 0.5, damage: 0.5, color: "#5fa8d8", Icon: Droplets, about: "Slows every snail near it" },
  frog: { name: "Pond frog", cost: 60, range: 115, every: 1.4, damage: 6, color: "#5bb86a", Icon: Leaf, about: "Slow, long tongue, big hit" },
};

interface Tower {
  kind: TowerKind;
  col: number;
  row: number;
  level: number;
  cooldown: number;
  /** Where its last hit landed, drawn for a moment. */
  flash: { x: number; y: number; t: number } | null;
}
interface Snail {
  /** Distance travelled along the path, in pixels. */
  d: number;
  hp: number;
  max: number;
  speed: number;
  slow: number;
  big: boolean;
}

const center = ([c, r]: [number, number]) => [c * TILE + TILE / 2, r * TILE + TILE / 2] as const;
const SEGMENTS = PATH.slice(1).map((p, i) => {
  const [ax, ay] = center(PATH[i]);
  const [bx, by] = center(p);
  return { ax, ay, bx, by, len: Math.hypot(bx - ax, by - ay) };
});
const PATH_LEN = SEGMENTS.reduce((n, s) => n + s.len, 0);

function pointAt(d: number) {
  let left = d;
  for (const s of SEGMENTS) {
    if (left <= s.len) return { x: s.ax + ((s.bx - s.ax) * left) / s.len, y: s.ay + ((s.by - s.ay) * left) / s.len };
    left -= s.len;
  }
  const last = SEGMENTS.at(-1)!;
  return { x: last.bx, y: last.by };
}

const upgradeCost = (t: { level: number }) => 35 * t.level;
const statsOf = (t: Tower) => {
  const base = TOWERS[t.kind];
  return { range: base.range + (t.level - 1) * 12, damage: base.damage * (1 + (t.level - 1) * 0.6) };
};

interface Hud {
  coins: number;
  lettuces: number;
  wave: number;
  nextIn: number;
  /** The tapped defender, for its upgrade button. */
  selected: { key: string; kind: TowerKind; level: number } | null;
}

export function SnailSiege({ paused, onScore, onEnd }: GameProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useLive({ paused, onScore, onEnd });
  const [build, setBuild] = useState<TowerKind>("hedgehog");
  const [hud, setHud] = useState<Hud>({ coins: 90, lettuces: 10, wave: 0, nextIn: 6, selected: null });
  const state = useRef({
    towers: [] as Tower[],
    snails: [] as Snail[],
    coins: 90,
    lettuces: 10,
    wave: 0,
    toSpawn: 0,
    spawnIn: 0,
    nextIn: 6,
    stopped: 0,
    score: 0,
    selected: null as string | null,
    over: false,
  });

  const sendWave = () => {
    const s = state.current;
    if (s.over || s.toSpawn > 0) return;
    // Calling a wave early earns a little bonus.
    if (s.wave > 0) s.coins += Math.round(s.nextIn * 2);
    s.wave += 1;
    s.toSpawn = 6 + s.wave * 2;
    s.spawnIn = 0;
    s.nextIn = 0;
  };

  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    const s = state.current;
    let last = performance.now();
    let frame = 0;
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!live.current.paused && !s.over) {
        // Waves: snails come out one by one; a short break after each wave.
        if (s.toSpawn > 0) {
          s.spawnIn -= dt;
          if (s.spawnIn <= 0) {
            const big = s.wave % 5 === 0 && s.toSpawn === 1;
            const hp = (4 + s.wave * 2.2) * (big ? 6 : 1);
            s.snails.push({ d: 0, hp, max: hp, speed: (big ? 22 : 34) + Math.min(20, s.wave), slow: 0, big });
            s.toSpawn -= 1;
            s.spawnIn = Math.max(0.45, 1 - s.wave * 0.03);
          }
        } else if (s.snails.length === 0) {
          if (s.nextIn <= 0 && s.wave > 0) {
            s.score += 20;
            s.nextIn = 10;
          }
          s.nextIn -= dt;
          if (s.nextIn <= 0) sendWave();
        }
        for (const sn of s.snails) {
          sn.slow = Math.max(0, sn.slow - dt);
          sn.d += sn.speed * (sn.slow > 0 ? 0.5 : 1) * dt;
        }
        for (const t of s.towers) {
          t.cooldown -= dt;
          if (t.flash) t.flash.t -= dt;
          const { range, damage } = statsOf(t);
          const [tx, ty] = center([t.col, t.row]);
          const near = s.snails.filter((sn) => sn.hp > 0 && Math.hypot(pointAt(sn.d).x - tx, pointAt(sn.d).y - ty) <= range);
          if (t.cooldown > 0 || near.length === 0) continue;
          t.cooldown = TOWERS[t.kind].every;
          if (t.kind === "sprinkler") {
            for (const sn of near) {
              sn.slow = 1.2;
              sn.hp -= damage;
            }
            t.flash = { x: tx, y: ty, t: 0.25 };
          } else {
            // Hit the snail furthest along.
            const target = near.reduce((a, b) => (b.d > a.d ? b : a));
            target.hp -= damage;
            const p = pointAt(target.d);
            t.flash = { x: p.x, y: p.y, t: 0.15 };
          }
        }
        const before = s.snails.length;
        s.snails = s.snails.filter((sn) => {
          if (sn.hp <= 0) {
            s.coins += sn.big ? 40 : 5;
            s.stopped += 1;
            s.score += sn.big ? 10 : 1;
            return false;
          }
          if (sn.d >= PATH_LEN) {
            s.lettuces -= sn.big ? 3 : 1;
            return false;
          }
          return true;
        });
        if (before !== s.snails.length) live.current.onScore(s.score);
        if (s.lettuces <= 0) {
          s.lettuces = 0;
          s.over = true;
          live.current.onEnd(s.score);
        }
      }

      // The garden: grass, the path, the lettuce patch at the end.
      ctx.fillStyle = "#3f6b3a";
      ctx.fillRect(0, 0, W, H);
      for (let c = 0; c < COLS_TD; c++) {
        for (let r = 0; r < ROWS_TD; r++) {
          if ((c + r) % 2 === 0) {
            ctx.fillStyle = "rgba(255,255,255,0.03)";
            ctx.fillRect(c * TILE, r * TILE, TILE, TILE);
          }
        }
      }
      ctx.strokeStyle = "#c9ad7c";
      ctx.lineWidth = TILE - 8;
      ctx.lineCap = "square";
      ctx.lineJoin = "round";
      ctx.beginPath();
      PATH.forEach((p, i) => {
        const [x, y] = center(p);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
      // The lettuce patch, on the grass beside where the path leaves the garden.
      const ey = center(PATH.at(-1)!)[1];
      ctx.fillStyle = "#5a3f2a";
      ctx.beginPath();
      ctx.roundRect(W - 46, ey - 92, 40, 52, 6);
      ctx.fill();
      for (let i = 0; i < Math.min(10, s.lettuces); i++) {
        ctx.fillStyle = i % 2 ? "#9ad36a" : "#7cc25a";
        ctx.beginPath();
        ctx.arc(W - 37 + (i % 3) * 11, ey - 82 + Math.floor(i / 3) * 11, 6, 0, Math.PI * 2);
        ctx.fill();
      }

      for (const t of s.towers) {
        const [x, y] = center([t.col, t.row]);
        const key = `${t.col},${t.row}`;
        if (s.selected === key) {
          ctx.strokeStyle = "rgba(255,255,255,0.5)";
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(x, y, statsOf(t).range, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.fillStyle = TOWERS[t.kind].color;
        ctx.beginPath();
        if (t.kind === "hedgehog") {
          // A spiky ball.
          for (let i = 0; i < 16; i++) {
            const a = (i / 16) * Math.PI * 2;
            const rr = i % 2 ? 11 : 15;
            ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
          }
        } else if (t.kind === "sprinkler") {
          ctx.roundRect(x - 10, y - 10, 20, 20, 4);
        } else {
          ctx.ellipse(x, y + 2, 15, 12, 0, 0, Math.PI * 2);
        }
        ctx.fill();
        if (t.kind === "frog") {
          ctx.fillStyle = "#fff";
          ctx.beginPath();
          ctx.arc(x - 6, y - 8, 4, 0, Math.PI * 2);
          ctx.arc(x + 6, y - 8, 4, 0, Math.PI * 2);
          ctx.fill();
        }
        for (let l = 1; l < t.level; l++) {
          ctx.fillStyle = GOLD;
          ctx.fillRect(x - 12 + l * 7, y + 14, 5, 3);
        }
        if (t.flash && t.flash.t > 0) {
          if (t.kind === "sprinkler") {
            ctx.strokeStyle = "rgba(140,200,255,0.6)";
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(x, y, statsOf(t).range * (1 - t.flash.t * 2), 0, Math.PI * 2);
            ctx.stroke();
          } else {
            ctx.strokeStyle = t.kind === "frog" ? "#f08aa0" : "#e8d3b0";
            ctx.lineWidth = t.kind === "frog" ? 4 : 2;
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(t.flash.x, t.flash.y);
            ctx.stroke();
          }
        }
      }

      for (const sn of s.snails) {
        const { x, y } = pointAt(sn.d);
        const r = sn.big ? 15 : 10;
        ctx.fillStyle = sn.slow > 0 ? "#9fc6e8" : "#d9c38f";
        ctx.beginPath();
        ctx.ellipse(x, y + r * 0.4, r * 1.2, r * 0.45, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = sn.big ? "#7a4f9a" : "#a0603a";
        ctx.beginPath();
        ctx.arc(x - 2, y - 2, r * 0.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "rgba(255,255,255,0.35)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(x - 2, y - 2, r * 0.4, 0, Math.PI * 1.5);
        ctx.stroke();
        ctx.fillStyle = "rgba(0,0,0,0.4)";
        ctx.fillRect(x - 12, y - r - 8, 24, 3);
        ctx.fillStyle = "#e85a5a";
        ctx.fillRect(x - 12, y - r - 8, 24 * Math.max(0, sn.hp / sn.max), 3);
      }

      if (s.wave === 0 && !s.over) {
        ctx.fillStyle = WHITE;
        ctx.font = "600 15px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("Tap the grass to place a defender", W / 2, H / 2 - 30);
      }
      if (live.current.paused && !s.over) drawPaused(ctx);

      // Keep the controls under the garden up to date.
      const picked = s.towers.find((t) => `${t.col},${t.row}` === s.selected);
      const next: Hud = {
        coins: s.coins,
        lettuces: s.lettuces,
        wave: s.wave,
        nextIn: Math.max(0, Math.ceil(s.nextIn)),
        selected: picked ? { key: s.selected!, kind: picked.kind, level: picked.level } : null,
      };
      setHud((h) =>
        h.coins === next.coins &&
        h.lettuces === next.lettuces &&
        h.wave === next.wave &&
        h.nextIn === next.nextIn &&
        h.selected?.key === next.selected?.key &&
        h.selected?.level === next.selected?.level
          ? h
          : next,
      );
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [live]);

  function tap(e: React.PointerEvent<HTMLCanvasElement>) {
    const s = state.current;
    if (paused || s.over) return;
    const box = e.currentTarget.getBoundingClientRect();
    const col = Math.floor((((e.clientX - box.left) / box.width) * W) / TILE);
    const row = Math.floor((((e.clientY - box.top) / box.height) * H) / TILE);
    const key = `${col},${row}`;
    if (s.towers.some((t) => `${t.col},${t.row}` === key)) {
      s.selected = s.selected === key ? null : key;
      return;
    }
    s.selected = null;
    if (PATH_TILES.has(key) || col < 0 || row < 0 || col >= COLS_TD || row >= ROWS_TD) return;
    if (s.coins < TOWERS[build].cost) return;
    s.coins -= TOWERS[build].cost;
    s.towers.push({ kind: build, col, row, level: 1, cooldown: 0, flash: null });
  }

  function upgrade() {
    const s = state.current;
    const t = s.towers.find((x) => `${x.col},${x.row}` === s.selected);
    if (!t || t.level >= 3 || s.coins < upgradeCost(t)) return;
    s.coins -= upgradeCost(t);
    t.level += 1;
  }

  const picked = hud.selected;
  const pickedCost = picked ? upgradeCost(picked) : 0;
  return (
    <div className="flex flex-col items-start gap-3">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[14px] tabular-nums">
        <span className="inline-flex items-center gap-1.5">
          <Coins size={15} className="text-accent" aria-hidden="true" /> {hud.coins} coins
        </span>
        <span>{hud.lettuces} lettuces left</span>
        <span className="text-muted">Wave {hud.wave}</span>
      </div>
      <GameCanvas canvasRef={canvas} label="Snail Siege: place defenders to stop the snails reaching the lettuces" onPointerDown={tap} />
      <div className="flex w-full max-w-[640px] flex-wrap items-center gap-2">
        {(Object.keys(TOWERS) as TowerKind[]).map((k) => {
          const t = TOWERS[k];
          return (
            <button
              key={k}
              type="button"
              aria-pressed={build === k}
              onClick={() => setBuild(k)}
              className={cn(
                "flex min-h-12 items-center gap-2 rounded-xl border px-3 py-1.5 text-left text-[13px] transition-colors duration-150",
                build === k ? "border-accent bg-accent-soft/20" : "border-line hover:bg-hover",
              )}
            >
              <t.Icon size={18} style={{ color: t.color }} aria-hidden="true" />
              <span className="flex flex-col leading-tight">
                <span className="font-medium">
                  {t.name} · {t.cost}
                </span>
                <span className="text-xs text-muted">{t.about}</span>
              </span>
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {picked ? (
          <>
            <span className="text-[13px] text-muted">
              {TOWERS[picked.kind].name}, level {picked.level}
            </span>
            <Button size="sm" disabled={paused || picked.level >= 3 || hud.coins < pickedCost} onClick={upgrade}>
              {picked.level >= 3 ? "Fully upgraded" : `Upgrade · ${pickedCost} coins`}
            </Button>
          </>
        ) : (
          <span className="text-[13px] text-muted">Tap a defender to upgrade it.</span>
        )}
        <Button size="sm" variant="quiet" disabled={paused || hud.nextIn <= 0} onClick={sendWave}>
          {hud.nextIn > 0 ? `Send the next wave now (${hud.nextIn}s)` : "Wave on its way"}
        </Button>
      </div>
    </div>
  );
}

/* ---------- Hilltop Banners (turn-based strategy) ---------- */

const SIZE = 6;
type Owner = 0 | 1 | 2; // nobody, you, the computer

interface Board {
  /** Each village's size, 1 to 5. */
  value: number[];
  owner: Owner[];
}

const VILLAGE_ICONS = [Tent, House, Warehouse, Church, Castle];
const VILLAGE_NAMES = ["Camp", "Hamlet", "Village", "Town", "Castle"];

/** A valley with the same villages mirrored through its middle, so neither side starts ahead on land. */
function newValley(): Board {
  const value = Array<number>(SIZE * SIZE).fill(0);
  for (let i = 0; i < value.length / 2; i++) {
    const r = Math.random();
    const v = r < 0.3 ? 1 : r < 0.55 ? 2 : r < 0.75 ? 3 : r < 0.92 ? 4 : 5;
    value[i] = v;
    value[value.length - 1 - i] = v;
  }
  return { value, owner: Array<Owner>(SIZE * SIZE).fill(0) };
}

function neighbours(i: number) {
  const r = Math.floor(i / SIZE);
  const c = i % SIZE;
  return [r > 0 ? i - SIZE : -1, r < SIZE - 1 ? i + SIZE : -1, c > 0 ? i - 1 : -1, c < SIZE - 1 ? i + 1 : -1].filter((n) => n >= 0);
}

/** Claims a village: neighbouring rival villages smaller than it come over too. */
export function claim(board: Board, i: number, who: 1 | 2): Board {
  const owner = [...board.owner];
  owner[i] = who;
  for (const n of neighbours(i)) {
    if (owner[n] !== 0 && owner[n] !== who && board.value[n] < board.value[i]) owner[n] = who;
  }
  return { value: board.value, owner };
}

export function tally(board: Board) {
  const t = { 1: 0, 2: 0 };
  board.owner.forEach((o, i) => {
    if (o) t[o] += board.value[i];
  });
  return t;
}

/** The computer's move: the claim that does best once your best answer is taken into account. */
export function computerMove(board: Board) {
  const empty = board.owner.flatMap((o, i) => (o ? [] : [i]));
  let best = empty[0];
  let bestScore = -Infinity;
  for (const i of empty) {
    const after = claim(board, i, 2);
    const left = empty.filter((e) => e !== i);
    // How far ahead the computer is after your best reply (or now, if the valley is full).
    const now = tally(after);
    let score = now[2] - now[1];
    for (const j of left) {
      const t = tally(claim(after, j, 1));
      score = Math.min(score, t[2] - t[1]);
    }
    score += Math.random() * 0.3;
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return best;
}

export function HilltopBanners({ paused, onScore, onEnd }: GameProps) {
  const [board, setBoard] = useState(newValley);
  const [turn, setTurn] = useState<1 | 2>(1);
  const [lastMove, setLastMove] = useState<number | null>(null);
  const [done, setDone] = useState(false);
  const live = useLive({ paused, onScore, onEnd });
  const totals = tally(board);
  const full = board.owner.every(Boolean);

  // The computer thinks for a moment, then claims a village.
  useEffect(() => {
    if (turn !== 2 || full || paused) return;
    const timer = window.setTimeout(() => {
      const i = computerMove(board);
      setBoard(claim(board, i, 2));
      setLastMove(i);
      setTurn(1);
    }, 550);
    return () => window.clearTimeout(timer);
  }, [turn, board, full, paused]);

  // Your score is the size of your land, with 50 more for winning; the page hears it at the end.
  const [mine, theirs] = [totals[1], totals[2]];
  useEffect(() => {
    live.current.onScore(mine);
    if (!full || done) return;
    const timer = window.setTimeout(() => {
      setDone(true);
      live.current.onEnd(mine + (mine > theirs ? 50 : 0));
    }, 2200);
    return () => window.clearTimeout(timer);
  }, [full, done, mine, theirs, live]);

  function pick(i: number) {
    if (paused || turn !== 1 || full || board.owner[i]) return;
    setBoard(claim(board, i, 1));
    setLastMove(null);
    setTurn(2);
  }

  const result = totals[1] > totals[2] ? "You win the valley!" : totals[1] < totals[2] ? "The rival lords win this time." : "A draw: the valley is shared.";
  return (
    <div className="flex flex-col items-start gap-3">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[14px] tabular-nums" role="status">
        <span className="inline-flex items-center gap-1.5">
          <Flag size={15} className="text-[#6fa8ff]" aria-hidden="true" /> You: {totals[1]}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Flag size={15} className="text-[#ef6f6f]" aria-hidden="true" /> Rivals: {totals[2]}
        </span>
        <span className="text-muted">{full ? result : turn === 1 ? "Your turn: claim a village" : "The rivals are choosing…"}</span>
      </div>
      <div className={cn("grid w-full max-w-[440px] grid-cols-6 gap-1.5 rounded-2xl bg-[#2c3b2a] p-2", paused && "opacity-50")}>
        {board.value.map((v, i) => {
          const Icon = VILLAGE_ICONS[v - 1];
          const o = board.owner[i];
          return (
            <button
              key={i}
              type="button"
              onClick={() => pick(i)}
              disabled={o !== 0 || turn !== 1 || full}
              aria-label={`${VILLAGE_NAMES[v - 1]}, size ${v}, ${o === 1 ? "yours" : o === 2 ? "the rivals'" : "unclaimed"}`}
              className={cn(
                "relative flex aspect-square flex-col items-center justify-center rounded-lg border text-[11px] font-semibold tabular-nums transition-colors duration-150",
                o === 1
                  ? "border-[#6fa8ff] bg-[#26406b] text-[#dbe8ff]"
                  : o === 2
                    ? "border-[#ef6f6f] bg-[#5e2a2f] text-[#ffe0e0]"
                    : "border-transparent bg-[#4b6a43] text-[#eef5e6] enabled:hover:bg-[#5a7d50]",
                lastMove === i && "ring-2 ring-[#ef6f6f] ring-offset-1 ring-offset-[#2c3b2a]",
              )}
            >
              <Icon size={18 + v * 2} aria-hidden="true" />
              <span>{v}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
