"use client";

import type { CSSProperties, ReactNode } from "react";
import { useRef } from "react";
import { mulberry32 } from "@/components/night-sky";
import { gsap, ScrollTrigger, useGSAP } from "@/lib/motion";

/*
  The admin sky: night falls as you scroll. At the top of a page the last
  dusk light sits on the horizon and only a few stars are out. Scroll down
  and the glow sinks, cool moonlight rises in the corner, the fainter stars
  come out and the Milky Way surfaces. The stars drift up at two depths.

  The sky is drawn in SVG from a fixed seed, so the server renders it
  complete (the dusk state) and nothing depends on script. Fixed behind the
  page, never takes a pointer. With reduced motion the colours still change
  with the page, but nothing moves.
*/

// Wide view box with "slice": stars stay round and keep their size on any screen.
const W = 1600;
const H = 1300;

type Star = { x: number; y: number; r: number; o: number; warm?: boolean; twinkle?: CSSProperties };

/** Faint, distant stars: they come out as the night deepens. */
const FAR: Star[] = (() => {
  const random = mulberry32(41);
  return Array.from({ length: 170 }, () => ({
    x: random() * W,
    y: random() * H,
    r: 0.45 + random() * 0.6,
    o: 0.18 + random() * 0.4,
  }));
})();

/** Fewer, brighter stars that sit closer and drift faster. Some twinkle. */
const NEAR: Star[] = (() => {
  const random = mulberry32(83);
  const beats = mulberry32(184);
  return Array.from({ length: 38 }, () => {
    const o = 0.45 + random() * 0.45;
    const twinkles = beats() < 0.3;
    const beat = 3.2 + beats() * 4;
    const phase = beats() * 6;
    return {
      x: random() * W,
      y: random() * H,
      r: random() < 0.12 ? 1.9 : 1 + random() * 0.6,
      o,
      warm: random() < 0.1,
      twinkle: twinkles ? ({ "--o": o.toFixed(2), "--d": `${beat.toFixed(1)}s`, "--delay": `-${phase.toFixed(1)}s` } as CSSProperties) : undefined,
    };
  });
})();

/** The Milky Way: a dense drift of tiny stars along a diagonal band. */
const BAND_ANGLE = -24;
const BAND: Star[] = (() => {
  const random = mulberry32(127);
  const gauss = () => (random() + random() + random() - 1.5) / 1.5; // roughly -1..1, weighted to the middle
  const cos = Math.cos((BAND_ANGLE * Math.PI) / 180);
  const sin = Math.sin((BAND_ANGLE * Math.PI) / 180);
  return Array.from({ length: 260 }, () => {
    const along = (random() * 2 - 1) * 1000;
    const across = gauss() * 150;
    return {
      x: W / 2 + along * cos - across * sin,
      y: H / 2 + along * sin + across * cos,
      r: 0.35 + random() * 0.5,
      o: (0.15 + random() * 0.4) * (1 - Math.abs(across) / 260),
    };
  });
})();

const COOL = "oklch(0.97 0.01 260)";
const WARM = "oklch(0.93 0.07 85)";

function Stars({ stars }: { stars: Star[] }) {
  return stars.map((s, i) => (
    <circle
      key={i}
      cx={s.x.toFixed(1)}
      cy={s.y.toFixed(1)}
      r={s.r.toFixed(2)}
      fill={s.warm ? WARM : COOL}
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
        tl.to(layer("dusk"), { opacity: 0 }, 0)
          .to(layer("night"), { opacity: 1 }, 0)
          .to(layer("far"), { opacity: 1 }, 0)
          .to(layer("milky"), { opacity: 1, duration: 0.8 }, 0.2);

        if (moving) {
          const vh = (share: number) => () => -window.innerHeight * share;
          tl.to(layer("dusk"), { yPercent: 16 }, 0)
            .to(layer("far"), { y: vh(0.07) }, 0)
            .to(layer("milky"), { y: vh(0.07) }, 0)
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
      <div data-sky="dusk" className="admin-sky-dusk absolute inset-0" />
      <div data-sky="night" className="admin-sky-night absolute inset-0 opacity-0" />
      <Layer name="milky" className="opacity-0">
        <defs>
          <radialGradient id="admin-sky-band">
            <stop offset="0" stopColor="oklch(0.8 0.035 285)" stopOpacity="0.1" />
            <stop offset="0.5" stopColor="oklch(0.55 0.09 292)" stopOpacity="0.06" />
            <stop offset="1" stopColor="oklch(0.42 0.13 292)" stopOpacity="0" />
          </radialGradient>
        </defs>
        <ellipse cx={W / 2} cy={H / 2} rx="1050" ry="210" fill="url(#admin-sky-band)" transform={`rotate(${BAND_ANGLE} ${W / 2} ${H / 2})`} />
        <Stars stars={BAND} />
      </Layer>
      <Layer name="far" className="opacity-55">
        <Stars stars={FAR} />
      </Layer>
      <Layer name="near">
        <Stars stars={NEAR} />
      </Layer>
    </div>
  );
}
