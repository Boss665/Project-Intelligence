import type { CSSProperties } from "react";

/**
 * A night sky drawn in SVG: deterministic stars over a dusk glow, with the
 * last light of the sun on the horizon. Fills its positioned parent.
 * Server-rendered, no script; some stars twinkle with CSS (.star-twinkle).
 */
export function NightSky({
  stars = 90,
  seed = 7,
  horizon = 0.78,
  glow = "var(--color-accent)",
  className,
}: {
  stars?: number;
  seed?: number;
  /** Where the horizon sits, from 0 (top) to 1 (bottom). */
  horizon?: number;
  /** The colour of the light at the horizon. */
  glow?: string;
  className?: string;
}) {
  const random = mulberry32(seed);
  // A second generator for the twinkles, so adding them didn't move any star.
  const beats = mulberry32(seed + 101);
  const h = 1000 * horizon;
  const points = Array.from({ length: stars }, () => {
    const y = Math.pow(random(), 1.4) * (h - 40);
    return {
      x: random() * 1000,
      y,
      r: random() < 0.08 ? 2.2 : 0.7 + random() * 0.9,
      o: (0.25 + random() * 0.6) * (1 - (y / h) * 0.6),
      warm: random() < 0.12,
      twinkle: beats() < 0.26,
      beat: 2.8 + beats() * 3.6,
      phase: beats() * 6,
    };
  });
  return (
    <svg
      viewBox="0 0 1000 1000"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      className={className ?? "absolute inset-0 size-full"}
    >
      <defs>
        <linearGradient id={`sky-${seed}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="oklch(0.13 0.024 275)" />
          <stop offset={horizon * 0.62} stopColor="oklch(0.17 0.04 280)" />
          <stop offset={horizon} stopColor="oklch(0.34 0.12 292)" />
          <stop offset={horizon} stopColor="oklch(0.12 0.022 275)" />
          <stop offset="1" stopColor="oklch(0.1 0.02 275)" />
        </linearGradient>
        <radialGradient id={`sun-${seed}`}>
          <stop offset="0" stopColor={glow} stopOpacity="0.55" />
          <stop offset="0.35" stopColor={glow} stopOpacity="0.14" />
          <stop offset="1" stopColor={glow} stopOpacity="0" />
        </radialGradient>
        <clipPath id={`above-${seed}`}>
          <rect width="1000" height={h} />
        </clipPath>
      </defs>
      <rect width="1000" height="1000" fill={`url(#sky-${seed})`} />
      <ellipse cx="500" cy={h} rx="560" ry="300" fill={`url(#sun-${seed})`} clipPath={`url(#above-${seed})`} />
      {points.map((p, i) => (
        <circle
          key={i}
          cx={p.x.toFixed(1)}
          cy={p.y.toFixed(1)}
          r={p.r.toFixed(2)}
          fill={p.warm ? "oklch(0.93 0.07 85)" : "oklch(0.97 0.01 260)"}
          opacity={p.o.toFixed(2)}
          // Roughly one star in four twinkles, each on its own beat.
          className={p.twinkle ? "star-twinkle" : undefined}
          style={p.twinkle ? ({ "--o": p.o.toFixed(2), "--d": `${p.beat.toFixed(1)}s`, "--delay": `-${p.phase.toFixed(1)}s` } as CSSProperties) : undefined}
        />
      ))}
      <rect x="0" y={h - 0.75} width="1000" height="1.5" fill={glow} opacity="0.7" />
      {[0.035, 0.08, 0.14].map((step, i) => (
        <rect key={step} x={150 + i * 90} y={h + 1000 * step} width={700 - i * 180} height="1" fill="oklch(0.86 0.018 262)" opacity={0.18 - i * 0.05} />
      ))}
    </svg>
  );
}

/** A small seeded random number generator, so the sky is the same on every render. */
export function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
