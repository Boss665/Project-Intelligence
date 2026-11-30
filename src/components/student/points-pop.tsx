"use client";

import { Gem } from "lucide-react";
import { useRef } from "react";
import { gsap, useGSAP } from "@/lib/motion";

/** "+12 points", with a small pop when it appears (none with reduced motion). */
export function PointsPop({ points, className = "" }: { points: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.fromTo(ref.current, { scale: 0.6, y: 6, opacity: 0 }, { scale: 1, y: 0, opacity: 1, duration: 0.45, ease: "back.out(2.4)" });
      });
      return () => mm.revert();
    },
    { scope: ref, dependencies: [points] }
  );
  if (points <= 0) return null;
  return (
    <span ref={ref} className={`inline-flex items-center gap-1 rounded-full bg-accent-soft px-2.5 py-1 text-xs font-semibold text-accent-ink ${className}`}>
      <Gem size={13} aria-hidden="true" /> +{points} points
    </span>
  );
}
