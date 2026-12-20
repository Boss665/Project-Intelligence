"use client";

/** What every break game shares: the canvas size, its props, and a few helpers. */
import { useEffect, useRef } from "react";

export interface GameProps {
  paused: boolean;
  onScore: (score: number) => void;
  onEnd: (score: number) => void;
}

export const W = 480;
export const H = 360;
export const GOLD = "#f2c14e";
export const WHITE = "#f4f3ff";

export type Dir = "up" | "down" | "left" | "right";

export function GameCanvas({ canvasRef, label, ...props }: { canvasRef: React.RefObject<HTMLCanvasElement | null>; label: string } & React.ComponentProps<"canvas">) {
  return (
    <canvas
      ref={canvasRef}
      width={W}
      height={H}
      role="img"
      aria-label={label}
      className="block aspect-[4/3] w-full max-w-[640px] touch-none rounded-xl border border-line select-none"
      {...props}
    />
  );
}

/** Keeps arrow keys from scrolling the page while a game is on screen. */
export function useArrowKeys(onKey: (key: string) => void) {
  const ref = useRef(onKey);
  useEffect(() => {
    ref.current = onKey;
  });
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "].includes(e.key)) e.preventDefault();
      ref.current(e.key);
    };
    window.addEventListener("keydown", down);
    return () => window.removeEventListener("keydown", down);
  }, []);
}

/** The keys held down right now (lower case), for games steered by holding keys. */
export function useHeldKeys(keys: string[]) {
  const held = useRef(new Set<string>());
  const watched = useRef(keys);
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      const k = e.key.toLowerCase();
      if (!watched.current.includes(k)) return;
      e.preventDefault();
      held.current.add(k);
    };
    const up = (e: KeyboardEvent) => held.current.delete(e.key.toLowerCase());
    const clear = () => held.current.clear();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", clear);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", clear);
    };
  }, []);
  return held;
}

/** Dims a canvas game and says it's paused. */
export function drawPaused(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = "rgba(10,10,25,0.55)";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = WHITE;
  ctx.font = "600 22px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("Paused", W / 2, H / 2);
}

/** Keeps a game's props in a ref, so its animation loop always sees the latest. */
export function useLive(props: GameProps) {
  const live = useRef(props);
  useEffect(() => {
    live.current = props;
  });
  return live;
}
