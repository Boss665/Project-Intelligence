"use client";

import { Eraser, Trash2 } from "lucide-react";
import { memo, useRef, useState, type PointerEvent } from "react";
import { cn } from "@/lib/cn";
import { FRAME_H, FRAME_W, INKS, STORY_LIMITS, STROKE_WIDTHS, type Ink, type Stroke } from "@/lib/stories";
import { simplify, smoothPath, toSegment, type Point } from "@/lib/world-map";
import { ToolButton } from "./save-bar";

const INK: Record<Ink, string> = { silver: "var(--color-silver)", teal: "var(--color-world)", coral: "var(--color-tactical)", blue: "var(--color-chat)" };
const INK_NAME: Record<Ink, string> = { silver: "Silver", teal: "Teal", coral: "Coral", blue: "Blue" };

const pairs = (flat: number[]) => Array.from({ length: flat.length / 2 }, (_, i): Point => [flat[i * 2], flat[i * 2 + 1]]);

const Line = memo(function Line({ stroke, faint = false }: { stroke: Stroke; faint?: boolean }) {
  const points = pairs(stroke.points);
  // A tap is a dot: a line of no length, drawn by its round ends.
  const d = points.length === 1 ? `M${points[0].join(" ")}h0.01` : smoothPath(points, false);
  return <path d={d} fill="none" stroke={INK[stroke.ink]} strokeWidth={stroke.width} strokeLinecap="round" strokeLinejoin="round" opacity={faint ? 0.2 : 1} />;
});

/** Corner marks, as in a camera's viewfinder: what an empty frame shows. */
const CORNERS = "M40 70V40H70M570 40H600V70M600 290V320H570M70 320H40V290";

/** A scene's frame, as a picture. */
export const SketchView = memo(function SketchView({ strokes, className }: { strokes: Stroke[]; className?: string }) {
  return (
    <svg viewBox={`0 0 ${FRAME_W} ${FRAME_H}`} aria-hidden="true" className={cn("block w-full bg-canvas", className)}>
      {strokes.length === 0 && <path d={CORNERS} fill="none" stroke="var(--color-line-strong)" strokeWidth={3} opacity={0.6} />}
      {strokes.map((s, i) => (
        <Line key={i} stroke={s} />
      ))}
    </svg>
  );
});

/** How close the eraser must come to a line to lift it, in the frame's units. */
const ERASER = 12;
const ROUND_TO = 1.4;

/** A frame to sketch in, with mouse, finger or pen. The eraser lifts whole lines. */
export function SketchPad({ strokes, onChange }: { strokes: Stroke[]; onChange: (strokes: Stroke[]) => void }) {
  const [ink, setInk] = useState<Ink>("silver");
  const [width, setWidth] = useState<number>(STROKE_WIDTHS[0]);
  const [erasing, setErasing] = useState(false);
  const [live, setLive] = useState<Point[]>([]);
  const [lifted, setLifted] = useState<ReadonlySet<number>>(new Set());
  const box = useRef<SVGSVGElement>(null);
  const pen = useRef<number | null>(null);
  const used = strokes.reduce((n, s) => n + s.points.length / 2, 0);
  const full = strokes.length >= STORY_LIMITS.strokes || used >= STORY_LIMITS.points;

  function at(event: { clientX: number; clientY: number }): Point {
    const r = box.current!.getBoundingClientRect();
    return [Math.max(0, Math.min(FRAME_W, ((event.clientX - r.left) / r.width) * FRAME_W)), Math.max(0, Math.min(FRAME_H, ((event.clientY - r.top) / r.height) * FRAME_H))];
  }
  function lift(point: Point) {
    const hit = strokes.flatMap((s, i) => {
      const line = pairs(s.points);
      return line.some((p, j) => toSegment(point, p, line[j + 1] ?? p).distance < ERASER + s.width / 2) ? [i] : [];
    });
    if (hit.length > 0) setLifted((was) => new Set([...was, ...hit]));
  }

  function onDown(event: PointerEvent) {
    if (event.button !== 0 || pen.current !== null || (full && !erasing)) return;
    pen.current = event.pointerId;
    box.current!.setPointerCapture(event.pointerId);
    if (erasing) lift(at(event));
    else setLive([at(event)]);
  }
  function onMove(event: PointerEvent) {
    if (pen.current !== event.pointerId) return;
    // Fast strokes arrive several points at a time.
    const moves = event.nativeEvent.getCoalescedEvents?.() ?? [];
    const points = (moves.length > 0 ? moves : [event.nativeEvent]).map(at);
    if (erasing) points.forEach(lift);
    else setLive((was) => [...was, ...points]);
  }
  function onUp(event: PointerEvent) {
    if (pen.current !== event.pointerId) return;
    pen.current = null;
    if (erasing) {
      if (lifted.size > 0) onChange(strokes.filter((_, i) => !lifted.has(i)));
      setLifted(new Set());
    } else if (live.length > 0) {
      const points = simplify(live, ROUND_TO).slice(0, STORY_LIMITS.points - used);
      onChange([...strokes, { ink, width, points: points.flat().map(Math.round) }]);
      setLive([]);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <svg
        ref={box}
        viewBox={`0 0 ${FRAME_W} ${FRAME_H}`}
        role="img"
        aria-label="This scene's sketch. Draw with a mouse, finger or pen."
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        className={cn("block aspect-video w-full touch-none rounded-xl border border-line-strong/60 bg-canvas select-none", erasing ? "cursor-cell" : full ? "cursor-not-allowed" : "cursor-crosshair")}
      >
        {/* Thirds, to help place things. They don't show on the board. */}
        <path d={`M${FRAME_W / 3} 0V${FRAME_H}M${(FRAME_W * 2) / 3} 0V${FRAME_H}M0 ${FRAME_H / 3}H${FRAME_W}M0 ${(FRAME_H * 2) / 3}H${FRAME_W}`} stroke="var(--color-silver)" strokeOpacity={0.09} strokeDasharray="4 6" />
        {strokes.map((s, i) => (
          <Line key={i} stroke={s} faint={lifted.has(i)} />
        ))}
        {live.length > 0 && <Line stroke={{ ink, width, points: live.flat() }} />}
      </svg>
      <div role="toolbar" aria-label="Sketching" className="flex flex-wrap items-center gap-y-1 sm:gap-x-4">
        <div className="flex">
          {INKS.map((id) => (
            <button
              key={id}
              type="button"
              aria-label={`${INK_NAME[id]} ink`}
              title={INK_NAME[id]}
              aria-pressed={!erasing && ink === id}
              onClick={() => {
                setInk(id);
                setErasing(false);
              }}
              className="group flex h-11 w-9 items-center justify-center rounded-full"
            >
              <span className={cn("size-6 rounded-full transition-shadow duration-150", !erasing && ink === id ? "shadow-[0_0_0_2px_var(--color-canvas),0_0_0_4px_var(--color-ink)]" : "group-hover:shadow-[0_0_0_2px_var(--color-canvas),0_0_0_3px_var(--color-line-strong)]")} style={{ background: INK[id] }} />
            </button>
          ))}
        </div>
        <div className="flex">
          {STROKE_WIDTHS.map((w) => (
            <button
              key={w}
              type="button"
              aria-label={w === STROKE_WIDTHS[0] ? "Thin line" : "Thick line"}
              title={w === STROKE_WIDTHS[0] ? "Thin line" : "Thick line"}
              aria-pressed={!erasing && width === w}
              onClick={() => {
                setWidth(w);
                setErasing(false);
              }}
              className={cn("flex size-11 items-center justify-center rounded-xl transition-colors duration-150 hover:bg-hover", !erasing && width === w ? "bg-selected text-ink" : "text-muted")}
            >
              <span className="w-5 rounded-full bg-current" style={{ height: w === STROKE_WIDTHS[0] ? 2 : 6 }} />
            </button>
          ))}
          <button
            type="button"
            aria-label="Eraser"
            title="Eraser: lifts whole lines"
            aria-pressed={erasing}
            onClick={() => setErasing((e) => !e)}
            className={cn("flex size-11 items-center justify-center rounded-xl transition-colors duration-150 hover:bg-hover", erasing ? "bg-selected text-ink" : "text-muted")}
          >
            <Eraser size={18} aria-hidden="true" />
          </button>
        </div>
        <ToolButton label="Clear the sketch" icon={Trash2} onClick={() => onChange([])} disabled={strokes.length === 0} />
        {full && <span className="text-[13px] text-muted">This frame is full. Rub something out to draw more.</span>}
      </div>
    </div>
  );
}
