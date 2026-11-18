"use client";

import { ArrowUp, RotateCcw } from "lucide-react";
import { useRef, useState } from "react";
import { BrandMark } from "@/components/brand";
import { gsap, useGSAP } from "@/lib/motion";

/**
 * A still of the Study chat, built from the app's own pieces. When it
 * scrolls into view the conversation plays out: the question arrives, the
 * AI types, then the working appears one step at a time and the answer
 * lands with a spark. "Play again" replays it. With reduced motion it's
 * simply the finished conversation.
 */
export function StudyPreview() {
  const root = useRef<HTMLElement>(null);
  const timeline = useRef<gsap.core.Timeline | null>(null);
  const [canReplay, setCanReplay] = useState(false);

  useGSAP(
    () => {
      gsap.matchMedia().add(
        "(prefers-reduced-motion: no-preference)",
        () => {
          const tl = gsap.timeline({
            defaults: { ease: "expo.out" },
            scrollTrigger: { trigger: root.current, start: "top 72%", once: true },
          });
          tl.from("[data-play='ask']", { y: 16, scale: 0.96, opacity: 0, transformOrigin: "100% 100%", duration: 0.6 })
            .fromTo("[data-play='typing']", { autoAlpha: 0, y: 6 }, { autoAlpha: 1, y: 0, duration: 0.3 }, "+=0.2")
            .to("[data-play='typing']", { autoAlpha: 0, duration: 0.2 }, "+=1.1")
            .from("[data-play='reply']", { y: 10, opacity: 0, duration: 0.5 }, "<")
            .from("[data-play='step']", { x: -10, opacity: 0, duration: 0.45, stagger: 0.6 }, "+=0.2")
            .fromTo(
              "[data-play='spark']",
              { scale: 0, rotation: -45, opacity: 1, transformOrigin: "50% 50%" },
              { scale: 1, rotation: 0, duration: 0.5, ease: "back.out(3)" },
              "-=0.1"
            )
            .to("[data-play='spark']", { opacity: 0, scale: 0.6, duration: 0.8, ease: "power2.in" }, "+=0.4")
            .from("[data-play='nudge']", { y: 6, opacity: 0, duration: 0.5 }, "-=0.9");
          timeline.current = tl;
          setCanReplay(true);
          return () => {
            timeline.current = null;
            setCanReplay(false);
          };
        },
        root.current!
      );
    },
    { scope: root }
  );

  function replay() {
    root.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    timeline.current?.restart();
  }

  return (
    <figure ref={root} className="flex flex-col gap-3 self-center" aria-label="A sample Study conversation">
      <div className="relative overflow-hidden rounded-2xl border border-line-strong/40 bg-canvas shadow-[0_30px_80px_-20px_oklch(0_0_0/0.7)]">
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-2.5">
          <span className="eyebrow truncate text-[10.5px] text-silver-dim">Primary 5 · Maths</span>
          <span className="shrink-0 rounded-full bg-hover px-2.5 py-0.5 text-[11px] whitespace-nowrap text-silver">Standard · Balanced</span>
        </div>
        <div className="flex flex-col gap-3 p-4 text-[13.5px] leading-snug">
          <div data-play="ask" className="ml-auto max-w-[86%] rounded-2xl rounded-br-md border border-line-strong/40 bg-selected px-3.5 py-2.5">
            The ratio of boys to girls is 3 : 5. There are 24 more girls than boys. How many pupils are there?
          </div>
          <div className="relative flex items-start gap-2.5">
            <BrandMark className="mt-0.5 size-6" />
            {/* "The AI is writing", shown over the reply's spot until the reply arrives. */}
            <div
              data-play="typing"
              aria-hidden="true"
              className="invisible absolute top-0 left-[34px] flex items-center gap-1 rounded-2xl rounded-tl-md border border-line bg-panel px-3.5 py-3"
            >
              {[0, 1, 2].map((i) => (
                <span key={i} className="typing-dot size-1.5 rounded-full bg-accent" style={{ animationDelay: `${i * 140}ms` }} />
              ))}
            </div>
            <div data-play="reply" className="surface flex flex-col gap-2 rounded-2xl rounded-tl-md border border-line px-3.5 py-3">
              <p>Let&apos;s use units.</p>
              <ol className="flex flex-col gap-1.5 tabular-nums">
                <li data-play="step">
                  <span className="text-accent-ink">1.</span> Girls − boys = 5 − 3 = <strong>2 units</strong>
                </li>
                <li data-play="step">
                  <span className="text-accent-ink">2.</span> 2 units = 24, so 1 unit = <strong>12</strong>
                </li>
                <li data-play="step" className="relative">
                  <span className="text-accent-ink">3.</span> Total = 8 units = 8 × 12 = <strong>96 pupils</strong>
                  <svg
                    data-play="spark"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                    className="pointer-events-none absolute -top-2 ml-1 inline-block size-5 opacity-0"
                  >
                    <path d="M12 1.5C12.8 8 16 11.2 22.5 12C16 12.8 12.8 16 12 22.5C11.2 16 8 12.8 1.5 12C8 11.2 11.2 8 12 1.5Z" fill="oklch(0.93 0.07 85)" />
                  </svg>
                </li>
              </ol>
              <p data-play="nudge" className="text-muted">
                Want to try one like it on your own?
              </p>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 border-t border-line p-2.5">
          <span className="flex-1 truncate px-2 text-[13px] text-muted">Reply…</span>
          <span className="flex size-8 items-center justify-center rounded-full bg-accent text-on-accent">
            <ArrowUp size={15} aria-hidden="true" />
          </span>
        </div>
      </div>
      <figcaption className="flex min-h-8 items-center justify-center gap-2 text-center text-[12.5px] text-muted">
        A sample conversation in Nightfall Study
        {canReplay && (
          <>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={replay}
              className="group inline-flex items-center gap-1 rounded-md px-1 py-0.5 text-silver underline-offset-3 transition-colors hover:text-ink hover:underline"
            >
              <RotateCcw size={12} aria-hidden="true" className="transition-transform duration-500 ease-out group-hover:-rotate-180" />
              Play again
            </button>
          </>
        )}
      </figcaption>
    </figure>
  );
}
