import { memo } from "react";
import { labelPoint, smoothPath, type MapShape } from "@/lib/world-map";
import { cn } from "@/lib/cn";

/** The ink for each region tint. */
export const REGION_INK: Record<string, string> = {
  teal: "var(--color-world)",
  blue: "var(--color-chat)",
  coral: "var(--color-tactical)",
  violet: "color-mix(in oklch, var(--color-dusk) 45%, var(--color-silver))",
  silver: "var(--color-silver)",
};

/** Landmark signs, drawn in screen pixels around 0,0. */
const SIGNS: Record<string, React.ReactNode> = {
  town: <circle r="4" />,
  capital: (
    <>
      <circle r="8" fill="var(--color-canvas)" stroke="var(--color-ink)" strokeWidth="1.6" />
      <circle r="4.2" />
    </>
  ),
  fort: <path d="M-7 7V-7h3.4v3h2v-3h3.2v3h2v-3H7V7Z" />,
  port: <path d="M0-8.5a2.6 2.6 0 0 1 1 5V6c2.6-.4 4.4-2 5-4.4L7.8 3C7 6.6 4 8.6 0 9-4 8.6-7 6.6-7.8 3L-6 1.6C-5.4 4-3.6 5.6-1 6v-9.5a2.6 2.6 0 0 1 1-5Z" />,
  ruin: <path d="M-8 7h16v2H-8ZM-6-7h3V5h-3ZM-1.5-2h3v7h-3ZM3-5l3-2V5H3Z" />,
  peak: <path d="M-9 7 0-9 9 7Zm9-11.5L-2.8.5-1 1.5 0 0l1.2 1.4L2.9.7Z" fillRule="evenodd" />,
};

/** A landmark's sign on its own, for the style buttons. */
export function LandmarkSign({ style }: { style: string }) {
  return (
    <svg viewBox="-10 -10 20 20" className="size-5" fill="currentColor" aria-hidden="true">
      {SIGNS[style]}
    </svg>
  );
}

/** The soft lines that ripple out from every coast, as on an engraved chart. Drawn under all the land. */
export const Waterlines = memo(function Waterlines({ lands }: { lands: MapShape[] }) {
  return (
    <g fill="none" stroke="var(--color-world)" strokeLinejoin="round" aria-hidden="true" className="pointer-events-none">
      {[64, 40, 20].map((width) => (
        <g key={width} strokeWidth={width} opacity={0.05}>
          {lands.map((s) => (
            <path key={s.id} d={smoothPath(s.points, true)} />
          ))}
        </g>
      ))}
      {/* Every coast is inked before any land is filled, so land drawn over land joins into one. */}
      <g strokeWidth={3} opacity={0.75}>
        {lands.map((s) => (
          <path key={s.id} d={smoothPath(s.points, true)} vectorEffect="non-scaling-stroke" />
        ))}
      </g>
    </g>
  );
});

const LAND = "color-mix(in oklch, var(--color-world) 13%, var(--color-raised))";

/** One shape. `live` shapes can be pressed; the thicker clear stroke makes lines easier to hit. */
export const Mark = memo(function Mark({ shape, selected, live, scale }: { shape: MapShape; selected: boolean; live: boolean; scale: number }) {
  const events = live ? "pointer-events-auto cursor-pointer" : "pointer-events-none";
  if (shape.kind === "landmark") {
    const [x, y] = shape.points[0];
    return (
      <g data-shape={shape.id} transform={`translate(${x} ${y}) scale(${1 / scale})`} className={events} fill="var(--color-ink)">
        <circle r="20" fill="transparent" />
        {selected && <circle r="15" fill="none" stroke="var(--color-accent)" strokeWidth="2" />}
        <g stroke="var(--color-canvas)" strokeWidth="3" strokeLinejoin="round" paintOrder="stroke">
          {SIGNS[shape.style]}
        </g>
      </g>
    );
  }
  const d = smoothPath(shape.points, shape.kind !== "route");
  const line = { vectorEffect: "non-scaling-stroke" as const, strokeLinejoin: "round" as const, strokeLinecap: "round" as const };
  return (
    <g data-shape={shape.id} className={events}>
      {shape.kind === "land" && <path d={d} fill={LAND} />}
      {shape.kind === "region" && <path d={d} fill={REGION_INK[shape.style]} fillOpacity={0.16} stroke={REGION_INK[shape.style]} strokeOpacity={0.85} strokeWidth={1.5} strokeDasharray="7 5" {...line} />}
      {shape.kind === "route" && (
        <>
          <path d={d} fill="none" stroke="transparent" strokeWidth={18} {...line} />
          {shape.style === "river" ? (
            <path d={d} fill="none" stroke="var(--color-chat)" strokeWidth={2.5} {...line} />
          ) : (
            <path d={d} fill="none" stroke="var(--color-silver)" strokeOpacity={0.9} strokeWidth={2} strokeDasharray={shape.style === "road" ? "10 5" : "1 7"} {...line} />
          )}
        </>
      )}
      {selected && <path d={d} fill="none" stroke="var(--color-accent)" strokeWidth={2} {...line} className="pointer-events-none" />}
    </g>
  );
});

/**
 * How far up or down (in screen pixels) an area's name moves so it isn't drawn
 * over a landmark or its name. Stays put if every spot is taken.
 */
export function labelShift(shape: MapShape, name: string, landmarks: MapShape[], scale: number) {
  if (shape.kind !== "land" && shape.kind !== "region") return 0;
  const [x, y] = labelPoint(shape);
  const half = name.length * 5 + 40;
  const near = landmarks.map((m) => [(m.points[0][0] - x) * scale, (m.points[0][1] - y) * scale]).filter(([dx]) => Math.abs(dx) < half);
  // A landmark takes up the space from just above its sign to under its name, 36 pixels down.
  return [0, -34, 50, -60, 76].find((shift) => near.every(([, dy]) => shift < dy - 20 || shift > dy + 46)) ?? 0;
}

/** A shape's name, kept the same size on screen at any zoom. */
export const MarkLabel = memo(function MarkLabel({ shape, name, scale, shift }: { shape: MapShape; name: string; scale: number; shift: number }) {
  if (!name) return null;
  const [x, y] = labelPoint(shape);
  const { kind } = shape;
  return (
    <text
      transform={`translate(${x} ${y}) scale(${1 / scale})`}
      y={kind === "landmark" ? 26 : kind === "route" ? -9 : shift}
      textAnchor="middle"
      dominantBaseline="middle"
      stroke="var(--color-canvas)"
      strokeWidth={4}
      strokeOpacity={0.8}
      strokeLinejoin="round"
      paintOrder="stroke"
      fill={kind === "region" ? `color-mix(in oklch, ${REGION_INK[shape.style]} 45%, var(--color-ink))` : kind === "route" ? "var(--color-silver)" : "var(--color-ink)"}
      className={cn(
        "pointer-events-none select-none",
        kind === "land" && "font-display text-[19px] font-semibold tracking-[0.12em]",
        kind === "region" && "font-display text-[15px] font-semibold",
        kind === "route" && "text-[12.5px] italic",
        kind === "landmark" && "text-[13.5px] font-medium"
      )}
    >
      {name}
    </text>
  );
});
