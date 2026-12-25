import { mulberry32 } from "@/components/night-sky";

/*
  Worldbuilder's backdrop: a survey chart at night. Contour lines of a country
  nobody has visited lie over a thin chart grid, with a few stars. The land
  drifts, very slowly, and a patch of moonlight crosses it, brightening the
  lines it passes over.

  The contours are worked out from a fixed seed (marching squares over a field
  of hills), so the server sends them complete and no script runs. The motion
  is CSS transforms only (.chart-* in globals.css). It pauses on any screen
  holding a [data-still] element (the map and the timeline), and never starts
  for people who ask for reduced motion.
*/

const W = 1600;
const H = 1000;
const CELL = 32;
const LEVELS = 11;

type Pt = [number, number];

/** Height of the invented land at a point: a few broad hills and ridges added up. */
const heightAt = (() => {
  const random = mulberry32(2049);
  const hills = Array.from({ length: 17 }, () => ({
    x: (random() * 1.2 - 0.1) * W,
    y: (random() * 1.2 - 0.1) * H,
    rx: 130 + random() * 260,
    ry: 100 + random() * 190,
    tilt: random() * Math.PI,
    size: (random() < 0.25 ? -0.55 : 1) * (0.45 + random() * 0.75),
  }));
  return (x: number, y: number) => {
    let sum = 0.12 * Math.sin(x / 210 + y / 330) + 0.09 * Math.sin(y / 120 - x / 400);
    for (const h of hills) {
      const dx = (x - h.x) * Math.cos(h.tilt) + (y - h.y) * Math.sin(h.tilt);
      const dy = (y - h.y) * Math.cos(h.tilt) - (x - h.x) * Math.sin(h.tilt);
      sum += h.size * Math.exp(-(dx * dx) / (h.rx * h.rx) - (dy * dy) / (h.ry * h.ry));
    }
    return sum;
  };
})();

/** One contour level as smooth SVG paths. */
function contour(level: number, field: number[][]) {
  const cols = field[0].length - 1;
  const rows = field.length - 1;
  // Each cell the level crosses gives a short line between two of its edges; edges are shared, so lines join up.
  const joins = new Map<string, string[]>();
  const points = new Map<string, Pt>();
  const link = (a: string, b: string) => {
    joins.set(a, [...(joins.get(a) ?? []), b]);
    joins.set(b, [...(joins.get(b) ?? []), a]);
  };
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const [tl, tr, br, bl] = [field[r][c], field[r][c + 1], field[r + 1][c + 1], field[r + 1][c]];
      const part = (a: number, b: number) => (level - a) / (b - a);
      const crossed: string[] = [];
      const edge = (key: string, a: number, b: number, at: (t: number) => Pt) => {
        if (a > level === b > level) return;
        points.set(key, at(part(a, b)));
        crossed.push(key);
      };
      edge(`h${r},${c}`, tl, tr, (t) => [(c + t) * CELL, r * CELL]);
      edge(`v${r},${c + 1}`, tr, br, (t) => [(c + 1) * CELL, (r + t) * CELL]);
      edge(`h${r + 1},${c}`, bl, br, (t) => [(c + t) * CELL, (r + 1) * CELL]);
      edge(`v${r},${c}`, tl, bl, (t) => [c * CELL, (r + t) * CELL]);
      if (crossed.length === 2) link(crossed[0], crossed[1]);
      if (crossed.length === 4) {
        link(crossed[0], crossed[1]);
        link(crossed[2], crossed[3]);
      }
    }
  }
  const used = new Set<string>();
  const paths: string[] = [];
  // Open lines (ending at the chart's edge) first, so each is walked from an end; closed rings after.
  const starts = [...joins.keys()].sort((a, b) => joins.get(a)!.length - joins.get(b)!.length);
  for (const start of starts) {
    if (used.has(start)) continue;
    const walk: Pt[] = [];
    let at: string | undefined = start;
    while (at) {
      used.add(at);
      walk.push(points.get(at)!);
      at = joins.get(at)!.find((n) => !used.has(n));
    }
    if (walk.length < 6) continue;
    const closed = joins.get(start)!.length === 2;
    paths.push(smooth(walk, closed));
  }
  return paths.join("");
}

/** A line rounded off at every corner: curves between the middles of its segments. */
function smooth(line: Pt[], closed: boolean) {
  const n = (v: number) => Math.round(v);
  const mid = (a: Pt, b: Pt): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const pts = closed ? [...line, line[0], line[1]] : line;
  const first = closed ? mid(pts[0], pts[1]) : pts[0];
  let d = `M${n(first[0])} ${n(first[1])}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const to = mid(pts[i], pts[i + 1]);
    d += `Q${n(pts[i][0])} ${n(pts[i][1])} ${n(to[0])} ${n(to[1])}`;
  }
  return d;
}

const CONTOURS = (() => {
  const field = Array.from({ length: Math.ceil(H / CELL) + 1 }, (_, r) => Array.from({ length: W / CELL + 1 }, (_, c) => heightAt(c * CELL, r * CELL)));
  const heights = field.flat();
  const low = Math.min(...heights);
  const high = Math.max(...heights);
  return Array.from({ length: LEVELS }, (_, i) => ({ d: contour(low + ((high - low) * (i + 0.7)) / LEVELS, field), index: i % 4 === 2 }));
})();

const STARS = (() => {
  const random = mulberry32(77);
  return Array.from({ length: 70 }, () => ({ x: random() * W, y: random() * H, r: 0.5 + random() * 0.8, o: 0.15 + random() * 0.4 }));
})();

function Land({ className }: { className: string }) {
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" className={`absolute inset-0 size-full ${className}`}>
      {/* Every fourth line is heavier, as on a printed survey map. */}
      <use href="#chart-contours" />
    </svg>
  );
}

export function ChartSky() {
  return (
    <div aria-hidden="true" className="chart-sky pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <svg className="absolute size-0">
        <defs>
          <g id="chart-contours" fill="none" stroke="var(--color-world)">
            {CONTOURS.map((c, i) => (
              <path key={i} d={c.d} strokeWidth={c.index ? 1.6 : 0.8} opacity={c.index ? 1 : 0.7} />
            ))}
          </g>
        </defs>
      </svg>
      <div className="chart-grid absolute inset-0" />
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" className="absolute inset-0 size-full">
        {STARS.map((s, i) => (
          <circle key={i} cx={s.x.toFixed(0)} cy={s.y.toFixed(0)} r={s.r.toFixed(1)} fill="var(--color-ink)" opacity={s.o.toFixed(2)} />
        ))}
      </svg>
      <div className="chart-drift absolute -inset-[6%]">
        <Land className="opacity-[0.13]" />
        {/* The moonlight: a soft window that crosses the land, over a brighter copy that moves back against it to stay put. */}
        <div className="chart-light absolute inset-0 overflow-hidden">
          <div className="chart-light-land absolute inset-0">
            <Land className="opacity-30" />
          </div>
        </div>
      </div>
    </div>
  );
}
