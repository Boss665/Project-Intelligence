/**
 * Artwork for the product cards on the main website, drawn in SVG from
 * code (no image files). Each takes its colour from the product's token.
 */

/** A small seeded random number generator, so the art is the same on every render. */
function seeded(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------- Worldbuilder: a contour map of an invented coast ---------- */

const PEAKS = [
  { x: 150, y: 120, size: 112, levels: 8, name: "Ashfall Reach", height: 1840 },
  { x: 395, y: 175, size: 84, levels: 6, name: "The Glass Coast", height: 620 },
  { x: 300, y: 50, size: 52, levels: 4, name: "Vell", height: 310 },
];

function contour(cx: number, cy: number, radius: number, random: () => number) {
  const waves = [2, 3, 5].map((n) => ({ n, amp: 0.05 + random() * 0.09, phase: random() * Math.PI * 2 }));
  const steps = 56;
  let d = "";
  for (let i = 0; i <= steps; i++) {
    const theta = (i / steps) * Math.PI * 2;
    const wobble = waves.reduce((sum, w) => sum + w.amp * Math.sin(w.n * theta + w.phase), 1);
    const x = cx + Math.cos(theta) * radius * wobble * 1.25;
    const y = cy + Math.sin(theta) * radius * wobble * 0.82;
    d += `${i === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  return `${d}Z`;
}

export function ContourMap() {
  const random = seeded(23);
  return (
    <svg viewBox="0 0 520 240" aria-hidden="true" className="size-full" preserveAspectRatio="xMidYMid slice">
      <defs>
        <radialGradient id="world-glow" cx="0.3" cy="0.45" r="0.7">
          <stop offset="0" stopColor="var(--color-world)" stopOpacity="0.16" />
          <stop offset="1" stopColor="var(--color-world)" stopOpacity="0" />
        </radialGradient>
        <pattern id="world-grid" width="40" height="40" patternUnits="userSpaceOnUse">
          <path d="M40 0H0V40" fill="none" stroke="oklch(0.86 0.018 262)" strokeOpacity="0.06" />
        </pattern>
      </defs>
      <rect width="520" height="240" fill="url(#world-grid)" />
      <rect width="520" height="240" fill="url(#world-glow)" />
      {PEAKS.map((peak) =>
        Array.from({ length: peak.levels }, (_, level) => {
          const radius = peak.size * (1 - level / (peak.levels + 0.6));
          return (
            <path
              key={`${peak.name}-${level}`}
              d={contour(peak.x, peak.y, radius, random)}
              fill="none"
              stroke="var(--color-world)"
              strokeWidth={level === 0 ? 1.4 : 0.9}
              strokeOpacity={level === 0 ? 0.75 : 0.22 + (level / peak.levels) * 0.5}
              strokeDasharray={level === 0 ? "4 3" : undefined}
              // ArtStage draws the solid contours in as the card scrolls into view.
              pathLength={level === 0 ? undefined : 1}
              data-draw={level === 0 ? undefined : ""}
            />
          );
        })
      )}
      {PEAKS.map((peak) => (
        <g key={peak.name} transform={`translate(${peak.x} ${peak.y})`}>
          <path d="M0 -5L4.5 3H-4.5Z" fill="var(--color-world)" />
          <text x="8" y="3" fill="oklch(0.92 0.02 200)" fontSize="10.5" fontFamily="var(--font-mono)" letterSpacing="0.06em">
            {peak.name.toUpperCase()}
          </text>
          <text x="8" y="15" fill="oklch(0.74 0.02 268)" fontSize="9" fontFamily="var(--font-mono)">
            {peak.height.toLocaleString("en-SG")} m
          </text>
        </g>
      ))}
      <g transform="translate(470 196)" fill="none" stroke="oklch(0.86 0.018 262)" strokeOpacity="0.6">
        <circle r="14" />
        <path d="M0 -20V20M-20 0H20" strokeOpacity="0.3" />
        <path d="M0 -12L3 0L0 12L-3 0Z" fill="var(--color-world)" stroke="none" />
      </g>
    </svg>
  );
}

/* ---------- Tactical Simulator: a hex map under a radar sweep ---------- */

const HEX = 22;
const COLS = 13;
const ROWS = 7;

function hexPoints(cx: number, cy: number) {
  return Array.from({ length: 6 }, (_, i) => {
    const angle = (Math.PI / 3) * i - Math.PI / 6;
    return `${(cx + HEX * Math.cos(angle)).toFixed(1)},${(cy + HEX * Math.sin(angle)).toFixed(1)}`;
  }).join(" ");
}

function hexCentre(col: number, row: number) {
  const w = Math.sqrt(3) * HEX;
  return { x: 18 + col * w + (row % 2) * (w / 2), y: 16 + row * HEX * 1.5 };
}

const UNITS = [
  { col: 3, row: 2, side: "blue", label: "A-1" },
  { col: 4, row: 4, side: "blue", label: "A-2" },
  { col: 2, row: 5, side: "blue", label: "HQ" },
  { col: 9, row: 1, side: "red", label: "?" },
  { col: 10, row: 3, side: "red", label: "R-3" },
] as const;

const TERRAIN = new Set(["6,2", "6,3", "7,3", "7,4", "5,5", "8,0"]);

export function HexRadar() {
  const random = seeded(5);
  const path = [hexCentre(3, 2), hexCentre(5, 2), hexCentre(7, 2), hexCentre(9, 2)];
  return (
    <div className="relative size-full overflow-hidden">
      <svg viewBox="0 0 520 240" aria-hidden="true" className="absolute inset-0 size-full" preserveAspectRatio="xMidYMid slice">
        {Array.from({ length: ROWS }, (_, row) =>
          Array.from({ length: COLS }, (_, col) => {
            const { x, y } = hexCentre(col, row);
            const rough = TERRAIN.has(`${col},${row}`);
            return (
              <polygon
                key={`${col}-${row}`}
                points={hexPoints(x, y)}
                fill={rough ? "oklch(0.86 0.018 262 / 0.07)" : "transparent"}
                stroke="oklch(0.86 0.018 262)"
                strokeOpacity={0.08 + random() * 0.07}
              />
            );
          })
        )}
        <polyline
          data-route=""
          points={path.map((p) => `${p.x},${p.y}`).join(" ")}
          fill="none"
          stroke="oklch(0.86 0.018 262)"
          strokeOpacity="0.55"
          strokeDasharray="3 4"
        />
        <path
          data-route=""
          d={`M${path[3].x - 6} ${path[3].y - 5}L${path[3].x} ${path[3].y}L${path[3].x - 6} ${path[3].y + 5}`}
          fill="none"
          stroke="oklch(0.86 0.018 262)"
          strokeOpacity="0.7"
        />
        {UNITS.map((unit) => {
          const { x, y } = hexCentre(unit.col, unit.row);
          const red = unit.side === "red";
          return (
            <g key={unit.label} transform={`translate(${x} ${y})`}>
              {/* ArtStage deploys the units onto the map as the card scrolls into view. */}
              <g data-pop="">
              {red ? (
                <path d="M0 -9L9 0L0 9L-9 0Z" fill="var(--color-tactical)" fillOpacity="0.2" stroke="var(--color-tactical)" strokeWidth="1.4" />
              ) : (
                <rect x="-9" y="-6.5" width="18" height="13" rx="1.5" fill="oklch(0.86 0.018 262 / 0.12)" stroke="oklch(0.9 0.02 262)" strokeWidth="1.2" />
              )}
              <text y="3.2" textAnchor="middle" fontSize="8" fontFamily="var(--font-mono)" fill={red ? "var(--color-tactical)" : "oklch(0.95 0.01 262)"}>
                {unit.label}
              </text>
              </g>
            </g>
          );
        })}
        <g fontFamily="var(--font-mono)" fontSize="9" fill="oklch(0.74 0.02 268)">
          <text x="12" y="232">GRID 07-C</text>
          <text x="508" y="232" textAnchor="end">
            TURN 04 / 12
          </text>
        </g>
      </svg>
      {/* The sweep: a soft wedge turning around the centre of the map. */}
      <div aria-hidden="true" className="absolute top-1/2 left-1/2 aspect-square w-[130%] -translate-x-1/2 -translate-y-1/2">
        <div className="radar-sweep size-full rounded-full bg-[conic-gradient(from_0deg,oklch(0.75_0.155_32/0.22),oklch(0.75_0.155_32/0.04)_40deg,transparent_70deg)]" />
      </div>
      <div aria-hidden="true" className="absolute top-1/2 left-1/2 aspect-square h-[46%] -translate-x-1/2 -translate-y-1/2 rounded-full border border-tactical/25" />
      <div aria-hidden="true" className="absolute top-1/2 left-1/2 aspect-square h-[92%] -translate-x-1/2 -translate-y-1/2 rounded-full border border-tactical/12" />
    </div>
  );
}
