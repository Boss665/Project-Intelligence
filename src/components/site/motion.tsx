"use client";

import { ArrowUp, Zap } from "lucide-react";
import { useRef, type ReactNode } from "react";
import { buttonClass } from "@/components/ui/core";
import { cn } from "@/lib/cn";
import { gsap, jumpToLightspeed, useGSAP } from "@/lib/motion";

/*
  The main website's moving parts. Everything here is drawn complete on the
  server; the animations only start once the page has loaded, and none of
  them run for people who turn on reduced motion.
*/

const MOTION_OK = "(prefers-reduced-motion: no-preference)";

/** Sends the hero's starfield back up to lightspeed. Hidden when motion is reduced. */
export function LightspeedButton({ className }: { className?: string }) {
  return (
    <button
      type="button"
      onClick={jumpToLightspeed}
      className={cn(buttonClass("quiet", "sm"), "group text-muted hover:text-ink motion-reduce:hidden", className)}
    >
      <Zap size={15} aria-hidden="true" className="transition-transform duration-300 ease-out group-hover:-rotate-12 group-hover:scale-125" />
      Jump to lightspeed
    </button>
  );
}

/** Flies back up to the hero and punches the starfield to lightspeed on arrival. */
export function BackToStars() {
  function go() {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (still || window.scrollY < 4) {
      window.scrollTo({ top: 0 });
      if (!still) jumpToLightspeed();
      return;
    }
    let done = false;
    const arrive = () => {
      if (done) return;
      done = true;
      window.removeEventListener("scrollend", arrive);
      jumpToLightspeed();
    };
    window.addEventListener("scrollend", arrive);
    // Browsers without scrollend still get the jump.
    window.setTimeout(arrive, 1400);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <button type="button" onClick={go} className={cn(buttonClass("ghost", "sm"), "group w-fit")}>
      <ArrowUp size={15} aria-hidden="true" className="transition-transform duration-300 ease-out group-hover:-translate-y-0.5" />
      Back to the stars
    </button>
  );
}

/* ---------- The constellation ---------- */

const STARS = [
  { id: "study", label: "Study", x: 54, y: 150, colour: "var(--color-accent)", live: true },
  { id: "worldbuilder", label: "Worldbuilder", x: 196, y: 52, colour: "var(--color-world)", live: false },
  { id: "tactical", label: "Tactical", x: 326, y: 128, colour: "var(--color-tactical)", live: false },
];

// Faint background stars, so the three products read as part of a bigger sky.
const DUST = [
  [20, 40], [104, 22], [140, 104], [262, 26], [352, 64], [250, 176], [118, 186], [300, 88], [82, 92], [226, 120],
];

/**
 * Three stars, one per product, joined into a constellation that draws
 * itself as the section scrolls into view. Each star links to its product.
 */
export function Constellation({ className }: { className?: string }) {
  const root = useRef<SVGSVGElement>(null);

  useGSAP(
    () => {
      gsap.matchMedia().add(
        MOTION_OK,
        () => {
          const tl = gsap.timeline({
            defaults: { ease: "none" },
            scrollTrigger: { trigger: root.current, start: "top 90%", end: "bottom 62%", scrub: 0.6 },
          });
          tl.from("[data-dust]", { opacity: 0, stagger: 0.03, duration: 0.3 }, 0)
            .from("[data-star='study']", { scale: 0, transformOrigin: "50% 50%", duration: 0.25, ease: "back.out(3)" }, 0.1)
            .from("[data-line='0']", { strokeDashoffset: 1, duration: 0.5 }, 0.3)
            .from("[data-star='worldbuilder']", { scale: 0, transformOrigin: "50% 50%", duration: 0.25, ease: "back.out(3)" }, 0.75)
            .from("[data-line='1']", { strokeDashoffset: 1, duration: 0.5 }, 0.9)
            .from("[data-star='tactical']", { scale: 0, transformOrigin: "50% 50%", duration: 0.25, ease: "back.out(3)" }, 1.35)
            .from("[data-label]", { opacity: 0, y: 6, stagger: 0.2, duration: 0.3 }, 0.4);
        },
        root.current!
      );
    },
    { scope: root }
  );

  const [a, b, c] = STARS;
  return (
    <svg
      ref={root}
      viewBox="0 0 380 200"
      role="group"
      aria-label="The Nightfall products as a constellation"
      className={cn("h-auto w-full max-w-[380px] overflow-visible", className)}
    >
      {DUST.map(([x, y]) => (
        <circle key={`${x}-${y}`} data-dust="" cx={x} cy={y} r="1" fill="oklch(0.97 0.01 260)" opacity="0.4" />
      ))}
      <path data-line="0" d={`M${a.x} ${a.y}L${b.x} ${b.y}`} pathLength={1} strokeDasharray="1" stroke="oklch(0.86 0.018 262 / 0.5)" strokeWidth="1" />
      <path data-line="1" d={`M${b.x} ${b.y}L${c.x} ${c.y}`} pathLength={1} strokeDasharray="1" stroke="oklch(0.86 0.018 262 / 0.5)" strokeWidth="1" />
      {STARS.map((star) => (
        <a key={star.id} href={`#${star.id}`} aria-label={star.label} className="group outline-none">
          <g data-star={star.id}>
            {/* A large invisible target, so the star is easy to tap. */}
            <circle cx={star.x} cy={star.y} r="22" fill="transparent" />
            <circle
              cx={star.x}
              cy={star.y}
              r="11"
              fill={star.colour}
              opacity="0.14"
              className="origin-center transition-transform duration-300 [transform-box:fill-box] group-hover:scale-150 group-focus-visible:scale-150"
            />
            <path
              d={sparkle(star.x, star.y, 7)}
              fill={star.live ? star.colour : "none"}
              stroke={star.colour}
              strokeWidth={star.live ? 0 : 1.3}
              className="origin-center transition-transform duration-300 [transform-box:fill-box] group-hover:scale-125 group-hover:rotate-45 group-focus-visible:scale-125"
            />
            <circle
              cx={star.x}
              cy={star.y}
              r="16"
              fill="none"
              stroke="var(--color-accent)"
              strokeWidth="2"
              className="opacity-0 group-focus-visible:opacity-100"
            />
          </g>
          <text
            data-label=""
            x={star.x}
            y={star.y + (star.id === "worldbuilder" ? -22 : 30)}
            textAnchor="middle"
            fontFamily="var(--font-mono)"
            fontSize="10.5"
            letterSpacing="0.12em"
            fill="oklch(0.86 0.018 262)"
            className="transition-colors group-hover:fill-ink"
          >
            {star.label.toUpperCase()}
          </text>
        </a>
      ))}
    </svg>
  );
}

/** A four-pointed star centred on (x, y). */
function sparkle(x: number, y: number, r: number) {
  const k = r * 0.28;
  return `M${x} ${y - r}C${x + k * 0.4} ${y - k} ${x + k} ${y - k * 0.4} ${x + r} ${y}C${x + k} ${y + k * 0.4} ${x + k * 0.4} ${y + k} ${x} ${y + r}C${x - k * 0.4} ${y + k} ${x - k} ${y + k * 0.4} ${x - r} ${y}C${x - k} ${y - k * 0.4} ${x - k * 0.4} ${y - k} ${x} ${y - r}Z`;
}

/* ---------- Product art ---------- */

/**
 * Holds a product card's artwork. When the card scrolls into view the art
 * comes to life (contours draw in, units deploy), and with a mouse the art
 * tilts toward the pointer like a map picked up off the table. The frame
 * itself stays still so the pointer never loses it.
 */
export function ArtStage({ children, className }: { children: ReactNode; className?: string }) {
  const root = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);

  useGSAP(
    (_, contextSafe) => {
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        const trigger = { trigger: root.current, start: "top 82%", once: true };
        const draw = [...root.current!.querySelectorAll("[data-draw]")];
        if (draw.length) {
          gsap.fromTo(
            draw,
            { strokeDasharray: 1, strokeDashoffset: 1 },
            { strokeDashoffset: 0, duration: 1.6, ease: "power2.out", stagger: { each: 0.05, from: "random" }, scrollTrigger: trigger }
          );
        }
        const pop = [...root.current!.querySelectorAll("[data-pop]")];
        if (pop.length) {
          const tl = gsap.timeline({ scrollTrigger: trigger });
          tl.from(pop, { scale: 0, transformOrigin: "50% 50%", duration: 0.5, ease: "back.out(2.6)", stagger: 0.14 }).from(
            root.current!.querySelectorAll("[data-route]"),
            { opacity: 0, duration: 0.6 },
            "-=0.2"
          );
        }
      });

      mm.add(`${MOTION_OK} and (pointer: fine)`, () => {
        const frame = root.current!;
        const art = inner.current!;
        const turnX = gsap.quickTo(art, "rotationX", { duration: 0.7, ease: "power3.out" });
        const turnY = gsap.quickTo(art, "rotationY", { duration: 0.7, ease: "power3.out" });
        const move = contextSafe!((event: PointerEvent) => {
          const box = frame.getBoundingClientRect();
          turnY(((event.clientX - box.left) / box.width - 0.5) * 7);
          turnX(-((event.clientY - box.top) / box.height - 0.5) * 7);
        });
        const leave = contextSafe!(() => {
          turnX(0);
          turnY(0);
        });
        frame.addEventListener("pointermove", move);
        frame.addEventListener("pointerleave", leave);
        return () => {
          frame.removeEventListener("pointermove", move);
          frame.removeEventListener("pointerleave", leave);
        };
      });
    },
    { scope: root }
  );

  return (
    <div ref={root} className={cn("[perspective:900px]", className)}>
      <div ref={inner} className="size-full">
        {children}
      </div>
    </div>
  );
}
