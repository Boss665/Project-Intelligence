"use client";

import { useEffect, useRef } from "react";
import { WARP_EVENT } from "@/lib/motion";

interface Star {
  x: number;
  y: number;
  z: number;
  twinkle: number;
  warm: boolean;
}

/**
 * The hero's starfield. On load the stars stream past at lightspeed, then
 * slow to a drift. The heading follows the pointer, so moving the mouse
 * steers through the stars, and a WARP_EVENT (from the "Jump to lightspeed"
 * button) punches back up to lightspeed. People who turn on reduced motion
 * get a still sky.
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
    // When the last jump began. The page opens already at lightspeed.
    let jumpedAt = performance.now() - RAMP;
    // Where the pointer is steering (target) and where the heading is now, from -1 to 1.
    const aim = { x: 0, y: 0 };
    const heading = { x: 0, y: 0 };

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

    // A quick climb to lightspeed, then a long ease down to a slow drift.
    function speedAt(t: number) {
      const climb = Math.min(1, t / RAMP);
      const fade = Math.max(0, 1 - Math.max(0, t - RAMP) / 1900);
      return 0.00035 + 0.03 * climb * climb * fade * fade * fade;
    }

    function draw(speed: number, t: number) {
      ctx!.clearRect(0, 0, width, height);
      heading.x += (aim.x - heading.x) * 0.035;
      heading.y += (aim.y - heading.y) * 0.035;
      const cx = width * (0.5 + heading.x * 0.16);
      const cy = height * (0.42 + heading.y * 0.12);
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
      draw(speedAt(now - jumpedAt), now);
      frame = visible ? requestAnimationFrame(loop) : 0;
    }

    function steer(event: PointerEvent) {
      if (event.pointerType !== "mouse" || !visible) return;
      aim.x = (event.clientX / window.innerWidth) * 2 - 1;
      aim.y = (event.clientY / window.innerHeight) * 2 - 1;
    }

    function jump() {
      // Already mid-jump: keep going rather than restarting the climb.
      if (performance.now() - jumpedAt < RAMP) return;
      jumpedAt = performance.now();
      if (!frame) frame = requestAnimationFrame(loop);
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

    if (!still) {
      frame = requestAnimationFrame(loop);
      window.addEventListener("pointermove", steer, { passive: true });
      window.addEventListener(WARP_EVENT, jump);
    }
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", steer);
      window.removeEventListener(WARP_EVENT, jump);
      sizeObserver.disconnect();
      viewObserver.disconnect();
    };
  }, []);

  return <canvas ref={ref} aria-hidden="true" className={className} />;
}

/** How long the climb to lightspeed takes, in ms. */
const RAMP = 320;
