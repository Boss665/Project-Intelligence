"use client";

import type { CSSProperties, ReactNode } from "react";
import { useRef } from "react";
import { mulberry32 } from "@/components/night-sky";
import { ShootingStars } from "@/components/shooting-stars";
import { gsap, ScrollTrigger, useGSAP } from "@/lib/motion";

/*
  The admin sky: night falls as you scroll. At the top of a page the dusk
  afterglow still arcs overhead in violet and only the bright stars are out.
  Scroll down and the glow drains away, moonlight cools the zenith, the
  faint stars come out and the Milky Way rises across the sky. The ground
  stays dark the whole way. Stars drift up at two depths, a few of them
  sparkle with the four-point star of the Nightfall mark, and now and then
  a shooting star crosses.

  The sky is drawn in SVG from fixed seeds, so the server renders it
  complete (the dusk state) and nothing depends on script. Fixed behind the
  page, never takes a pointer. With reduced motion the colours still change
  with the page, but nothing moves.
*/

// Wide view box with "slice": stars stay round and keep their size on any screen.
const W = 1600;
const H = 1300;

type Star = { x: number; y: number; r: number; o: number; tint?: string; twinkle?: CSSProperties };

const WHITE = "oklch(0.97 0.01 260)";
const SILVER = "oklch(0.86 0.04 262)";
const WARM = "oklch(0.93 0.07 85)";

const beat = (o: number, random: () => number, slow = 3.2, spread = 4) =>
  ({ "--o": o.toFixed(2), "--d": `${(slow + random() * spread).toFixed(1)}s`, "--delay": `-${(random() * 6).toFixed(1)}s` }) as CSSProperties;

/** Faint, distant stars: they come out as the night deepens. Thinner near the ground. */
const FAR: Star[] = (() => {
  const random = mulberry32(41);
  return Array.from({ length: 260 }, () => {
    const y = Math.pow(random(), 1.3) * H;
    return {
      x: random() * W,
      y,
      r: 0.4 + random() * 0.65,
      o: (0.2 + random() * 0.45) * (1 - (y / H) * 0.55),
      tint: random() < 0.3 ? SILVER : WHITE,
    };
  });
})();

/** Fewer, brighter stars that sit closer and drift faster. Some twinkle. */
const NEAR: Star[] = (() => {
  const random = mulberry32(83);
  const beats = mulberry32(184);
  return Array.from({ length: 46 }, () => {
    const y = Math.pow(random(), 1.2) * H;
    const o = (0.5 + random() * 0.45) * (1 - (y / H) * 0.4);
    const tint = random();
    return {
      x: random() * W,
      y,
      r: random() < 0.14 ? 1.9 : 1 + random() * 0.6,
      o,
      tint: tint < 0.1 ? WARM : tint < 0.35 ? SILVER : WHITE,
      twinkle: beats() < 0.32 ? beat(o, beats) : undefined,
    };
  });
})();

/** The Milky Way: a dense drift of tiny stars along a diagonal band, with a few bright knots. */
const BAND_ANGLE = -26;
const BAND_COS = Math.cos((BAND_ANGLE * Math.PI) / 180);
const BAND_SIN = Math.sin((BAND_ANGLE * Math.PI) / 180);
const BAND_X = W * 0.52;
const BAND_Y = H * 0.4;
const onBand = (along: number, across: number) => ({ x: BAND_X + along * BAND_COS - across * BAND_SIN, y: BAND_Y + along * BAND_SIN + across * BAND_COS });
const BAND: Star[] = (() => {
  const random = mulberry32(127);
  const gauss = () => (random() + random() + random() + random() - 2) / 2; // roughly -1..1, weighted to the middle
  const dust = Array.from({ length: 620 }, () => {
    const across = gauss() * 170;
    return {
      ...onBand((random() * 2 - 1) * 1050, across),
      r: 0.3 + random() * 0.5,
      o: (0.18 + random() * 0.5) * (1 - Math.abs(across) / 240),
      tint: random() < 0.4 ? SILVER : WHITE,
    };
  });
  const knots = Array.from({ length: 18 }, () => ({
    ...onBand((random() * 2 - 1) * 900, gauss() * 90),
    r: 0.9 + random() * 0.6,
    o: 0.6 + random() * 0.3,
  }));
  return [...dust, ...knots];
})();

/** Soft clouds of light along the band, and patches of dark dust across its middle, so it isn't one smooth streak. */
const BAND_CLOUDS = (() => {
  const random = mulberry32(311);
  return Array.from({ length: 11 }, (_, i) => ({
    along: -1000 + i * 200 + (random() - 0.5) * 120,
    across: (random() - 0.5) * 70,
    rx: 170 + random() * 190,
    ry: 70 + random() * 90,
    glow: random() < 0.45 ? "core" : "glow",
    opacity: 0.55 + random() * 0.45,
  }));
})();
const BAND_RIFT = (() => {
  const random = mulberry32(377);
  return Array.from({ length: 9 }, (_, i) => ({
    along: -760 + i * 170 + (random() - 0.5) * 90,
    across: 14 + (random() - 0.5) * 34,
    rx: 70 + random() * 120,
    ry: 14 + random() * 22,
    opacity: 0.35 + random() * 0.4,
  }));
})();

/** The four-point star from the Nightfall mark, as bright sparkles in the near sky. */
const SPARKLES = (() => {
  const random = mulberry32(256);
  return [
    { x: 1310, y: 150, s: 17, tint: WHITE },
    { x: 1490, y: 470, s: 10, tint: SILVER },
    { x: 960, y: 70, s: 9, tint: WHITE },
    { x: 410, y: 220, s: 12, tint: WHITE },
    { x: 140, y: 610, s: 9, tint: WARM },
    { x: 1150, y: 760, s: 11, tint: SILVER },
  ].map((spark) => ({ ...spark, style: beat(0.95, random, 4.5, 3.5) }));
})();
// The mark's sparkle, centred on 0,0 with a radius of 1.
const SPARKLE_PATH = "M0 -1 C0.09 -0.25 0.25 -0.09 1 0 C0.25 0.09 0.09 0.25 0 1 C-0.09 0.25 -0.25 0.09 -1 0 C-0.25 -0.09 -0.09 -0.25 0 -1 Z";

function Stars({ stars }: { stars: Star[] }) {
  return stars.map((s, i) => (
    <circle
      key={i}
      cx={s.x.toFixed(1)}
      cy={s.y.toFixed(1)}
      r={s.r.toFixed(2)}
      fill={s.tint ?? WHITE}
      opacity={s.o.toFixed(2)}
      className={s.twinkle ? "star-twinkle" : undefined}
      style={s.twinkle}
    />
  ));
}

/** One star layer: taller than the screen so it has room to drift up. */
function Layer({ name, children, className }: { name: string; children: ReactNode; className?: string }) {
  return (
    <svg
      data-sky={name}
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="xMidYMid slice"
      className={`absolute inset-x-0 top-0 h-[125lvh] w-full ${className ?? ""}`}
    >
      {children}
    </svg>
  );
}

export function AdminSky() {
  const root = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const layer = (name: string) => root.current!.querySelector(`[data-sky="${name}"]`);
      const mm = gsap.matchMedia();

      mm.add({ moving: "(prefers-reduced-motion: no-preference)", still: "(prefers-reduced-motion: reduce)" }, (context) => {
        const { moving } = context.conditions!;
        const tl = gsap.timeline({
          defaults: { ease: "none", duration: 1 },
          scrollTrigger: {
            start: 0,
            // Never a zero-length range: a page too short to scroll stays at dusk.
            end: () => Math.max(ScrollTrigger.maxScroll(window), 1),
            scrub: 0.8,
            invalidateOnRefresh: true,
          },
        });

        // Colour and light: these change with the page even with reduced motion.
        tl.to(layer("dusk"), { opacity: 0, duration: 0.75, ease: "sine.in" }, 0)  // the afterglow lingers, then goes
          .to(layer("night"), { opacity: 1, duration: 0.85 }, 0.15)
          .to(layer("far"), { opacity: 1 }, 0)
          .to(layer("milky"), { opacity: 1, duration: 0.75 }, 0.12);

        if (moving) {
          const vh = (share: number) => () => -window.innerHeight * share;
          tl.to(layer("dusk"), { yPercent: -14, duration: 0.75 }, 0)
            .to(layer("far"), { y: vh(0.07) }, 0)
            .to(layer("milky"), { y: vh(0.1) }, 0)
            .to(layer("near"), { y: vh(0.2) }, 0);
        }
      });

      // Pages grow as their data loads: re-measure the scroll range when they do.
      let timer = 0;
      const resized = new ResizeObserver(() => {
        window.clearTimeout(timer);
        timer = window.setTimeout(() => ScrollTrigger.refresh(), 150);
      });
      resized.observe(document.body);
      return () => {
        window.clearTimeout(timer);
        resized.disconnect();
      };
    },
    { scope: root }
  );

  return (
    <div ref={root} aria-hidden="true" className="admin-sky pointer-events-none fixed inset-0 -z-10 transform-gpu overflow-hidden">
      <div data-sky="dusk" className="admin-sky-dusk absolute inset-x-0 top-0 h-[120lvh]" />
      <div data-sky="night" className="admin-sky-night absolute inset-0 opacity-0" />
      <Layer name="milky" className="opacity-0">
        <defs>
          <radialGradient id="admin-sky-band-glow">
            <stop offset="0" stopColor="oklch(0.62 0.1 292)" stopOpacity="0.26" />
            <stop offset="0.45" stopColor="oklch(0.42 0.13 292)" stopOpacity="0.12" />
            <stop offset="1" stopColor="oklch(0.26 0.09 285)" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="admin-sky-band-core">
            <stop offset="0" stopColor="oklch(0.86 0.04 262)" stopOpacity="0.2" />
            <stop offset="0.6" stopColor="oklch(0.86 0.04 262)" stopOpacity="0.06" />
            <stop offset="1" stopColor="oklch(0.86 0.04 262)" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="admin-sky-band-dust">
            <stop offset="0" stopColor="oklch(0.1 0.02 275)" stopOpacity="0.6" />
            <stop offset="1" stopColor="oklch(0.1 0.02 275)" stopOpacity="0" />
          </radialGradient>
        </defs>
        <g transform={`rotate(${BAND_ANGLE} ${BAND_X} ${BAND_Y})`}>
          <ellipse cx={BAND_X} cy={BAND_Y} rx="1150" ry="280" fill="url(#admin-sky-band-glow)" opacity="0.7" />
          {BAND_CLOUDS.map((c, i) => (
            <ellipse
              key={i}
              cx={(BAND_X + c.along).toFixed(0)}
              cy={(BAND_Y + c.across).toFixed(0)}
              rx={c.rx.toFixed(0)}
              ry={c.ry.toFixed(0)}
              fill={`url(#admin-sky-band-${c.glow})`}
              opacity={c.opacity.toFixed(2)}
            />
          ))}
        </g>
        <Stars stars={BAND} />
        {/* Dark dust down the middle of the band, drawn over its stars in uneven patches. */}
        <g transform={`rotate(${BAND_ANGLE} ${BAND_X} ${BAND_Y})`}>
          {BAND_RIFT.map((r, i) => (
            <ellipse
              key={i}
              cx={(BAND_X + r.along).toFixed(0)}
              cy={(BAND_Y + r.across).toFixed(0)}
              rx={r.rx.toFixed(0)}
              ry={r.ry.toFixed(0)}
              fill="url(#admin-sky-band-dust)"
              opacity={r.opacity.toFixed(2)}
            />
          ))}
        </g>
      </Layer>
      <Layer name="far" className="opacity-50">
        <Stars stars={FAR} />
      </Layer>
      <Layer name="near">
        <defs>
          <radialGradient id="admin-sky-halo">
            <stop offset="0" stopColor="oklch(0.97 0.01 260)" stopOpacity="0.35" />
            <stop offset="0.3" stopColor="oklch(0.86 0.04 262)" stopOpacity="0.1" />
            <stop offset="1" stopColor="oklch(0.86 0.04 262)" stopOpacity="0" />
          </radialGradient>
        </defs>
        <Stars stars={NEAR} />
        {SPARKLES.map((spark, i) => (
          <g key={i} transform={`translate(${spark.x} ${spark.y})`}>
            <g className="sky-sparkle" style={spark.style}>
              <circle r={spark.s * 1.6} fill="url(#admin-sky-halo)" />
              <path d={SPARKLE_PATH} transform={`scale(${spark.s})`} fill={spark.tint} />
              <circle r={spark.s * 0.12} fill="oklch(0.99 0.005 260)" />
            </g>
          </g>
        ))}
      </Layer>
      {/* Rare on purpose: this is a place to work. */}
      <ShootingStars minGap={16000} maxGap={38000} className="h-[70%]" />
    </div>
  );
}
