"use client";

import { useEffect, useRef } from "react";

interface Star {
  x: number;
  y: number;
  z: number;
  twinkle: number;
  warm: boolean;
}

/**
 * The hero's starfield. On load the stars stream past at lightspeed, then
 * slow to a drift. People who turn on reduced motion get a still sky.
 */
export function WarpField({ className }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const stars: Star[] = Array.from({ length: 260 }, () => spawn(Math.random()));
    let width = 0;
    let height = 0;
    let frame = 0;
    let visible = true;
    const start = performance.now();

    function spawn(z: number): Star {
      return {
        x: (Math.random() * 2 - 1) * 1.6,
        y: (Math.random() * 2 - 1) * 1.1,
        z: Math.max(0.05, z),
        twinkle: Math.random() * Math.PI * 2,
        warm: Math.random() < 0.12,
      };
    }

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = canvas!.clientWidth;
      height = canvas!.clientHeight;
      canvas!.width = Math.round(width * dpr);
      canvas!.height = Math.round(height * dpr);
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (still) draw(0, 0);
    }

    // Lightspeed for the first moment, easing down to a slow drift.
    function speedAt(t: number) {
      const warm = Math.max(0, 1 - t / 1800);
      return 0.00035 + 0.03 * warm * warm * warm;
    }

    function draw(speed: number, t: number) {
      ctx!.clearRect(0, 0, width, height);
      const cx = width * 0.5;
      const cy = height * 0.42;
      const scale = Math.max(width, height) * 0.5;
      for (const star of stars) {
        star.z -= speed;
        if (star.z <= 0.05) Object.assign(star, spawn(1));
        const sx = cx + (star.x / star.z) * scale;
        const sy = cy + (star.y / star.z) * scale;
        if (sx < -20 || sx > width + 20 || sy < -20 || sy > height + 20) {
          Object.assign(star, spawn(1));
          continue;
        }
        const depth = 1 - star.z;
        const twinkle = 0.75 + 0.25 * Math.sin(t / 900 + star.twinkle);
        const alpha = Math.min(1, 0.18 + depth * 0.95) * twinkle;
        const colour = star.warm ? `rgba(255, 221, 160, ${alpha})` : `rgba(232, 236, 255, ${alpha})`;
        const trail = speed * 9;
        if (trail > 0.004) {
          const pz = star.z + trail;
          ctx!.strokeStyle = colour;
          ctx!.lineWidth = 0.6 + depth * 1.4;
          ctx!.beginPath();
          ctx!.moveTo(cx + (star.x / pz) * scale, cy + (star.y / pz) * scale);
          ctx!.lineTo(sx, sy);
          ctx!.stroke();
        } else {
          ctx!.fillStyle = colour;
          ctx!.beginPath();
          ctx!.arc(sx, sy, 0.4 + depth * 1.3, 0, Math.PI * 2);
          ctx!.fill();
        }
      }
    }

    function loop(now: number) {
      const t = now - start;
      draw(speedAt(t), t);
      frame = visible ? requestAnimationFrame(loop) : 0;
    }

    const sizeObserver = new ResizeObserver(resize);
    sizeObserver.observe(canvas);
    resize();

    // Only animate while the hero is on screen.
    const viewObserver = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible && !frame && !still) frame = requestAnimationFrame(loop);
    });
    viewObserver.observe(canvas);

    if (!still) frame = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(frame);
      sizeObserver.disconnect();
      viewObserver.disconnect();
    };
  }, []);

  return <canvas ref={ref} aria-hidden="true" className={className} />;
}
