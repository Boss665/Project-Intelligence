"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/cn";

/**
 * Now and then a shooting star crosses this patch of sky. Fills its
 * positioned parent and never takes a pointer. Pauses while the tab is
 * hidden or the sky is off screen; nothing moves for people who turn on
 * reduced motion.
 */
export function ShootingStars({
  className,
  minGap = 4500,
  maxGap = 9000,
}: {
  className?: string;
  /** The shortest wait between two stars, in ms. */
  minGap?: number;
  /** The longest wait between two stars, in ms. */
  maxGap?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const sky = ref.current;
    if (!sky || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let timer = 0;
    let onScreen = true;
    function launch() {
      if (onScreen && !document.hidden && sky) {
        const star = document.createElement("span");
        star.className = "shooting-star";
        // Start in the upper part of the sky, heading down and to the left or right.
        const fromLeft = Math.random() < 0.5;
        star.style.left = `${(fromLeft ? 8 : 45) + Math.random() * 45}%`;
        star.style.top = `${4 + Math.random() * 30}%`;
        star.style.setProperty("--angle", `${fromLeft ? 8 + Math.random() * 16 : 156 + Math.random() * 16}deg`);
        star.style.setProperty("--length", `${90 + Math.random() * 90}px`);
        star.addEventListener("animationend", () => star.remove());
        sky.appendChild(star);
      }
      timer = window.setTimeout(launch, minGap + Math.random() * (maxGap - minGap));
    }

    const watch = new IntersectionObserver(([entry]) => (onScreen = entry.isIntersecting));
    watch.observe(sky);
    timer = window.setTimeout(launch, 1200 + Math.random() * 1600);
    return () => {
      window.clearTimeout(timer);
      watch.disconnect();
    };
  }, [minGap, maxGap]);

  return <div ref={ref} aria-hidden="true" className={cn("pointer-events-none absolute inset-0 overflow-hidden", className)} />;
}
