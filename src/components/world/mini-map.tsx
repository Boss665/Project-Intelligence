import { memo } from "react";
import { cn } from "@/lib/cn";
import { MAP_H, MAP_W, coastlines, labelPoint, smoothPath, type MapShape, type Point } from "@/lib/world-map";
import { mulberry32 } from "@/components/night-sky";
import { Mark, Waterlines } from "./map-marks";

/** Units of the map shown when it's cropped around one place. */
const CROP_W = 620;
const CROP_H = (CROP_W * MAP_H) / MAP_W;

/** The hills of a world nobody has drawn yet: the same for that world every time. */
function hills(seed: string) {
  const [land] = coastlines(mulberry32([...seed].reduce((n, c) => (Math.imul(n, 31) + c.charCodeAt(0)) | 0, 7)));
  const middle: Point = [land.reduce((n, p) => n + p[0], 0) / land.length, land.reduce((n, p) => n + p[1], 0) / land.length];
  return [1.5, 1.2, 0.92, 0.66, 0.42, 0.2].map((size) =>
    // Each ring sits a little higher and to the left, so it reads as rising ground.
    smoothPath(land.map(([x, y]) => [Math.round(middle[0] + (x - middle[0]) * size - (1 - size) * 60), Math.round(middle[1] + (y - middle[1]) * size - (1 - size) * 45)]), true)
  );
}

/**
 * A small picture of a world's map, framed like a plate in an atlas. With
 * nothing drawn yet it shows dashed hills made up from the world's ID. `focus`
 * crops it around one shape.
 */
export const MiniMap = memo(function MiniMap({ shapes, seed, focus, className }: { shapes: MapShape[]; seed: string; focus?: MapShape; className?: string }) {
  const [x, y] = focus ? labelPoint(focus) : [0, 0];
  const box = focus
    ? [Math.max(0, Math.min(MAP_W - CROP_W, x - CROP_W / 2)), Math.max(0, Math.min(MAP_H - CROP_H, y - CROP_H / 2)), CROP_W, CROP_H]
    : [0, 0, MAP_W, MAP_H];
  const of = (kind: MapShape["kind"]) => shapes.filter((s) => s.kind === kind);
  return (
    <div className={cn("relative aspect-[16/10] overflow-hidden rounded-xl border border-line-strong/50 bg-canvas", className)}>
      <svg viewBox={box.join(" ")} preserveAspectRatio="xMidYMid slice" aria-hidden="true" className="absolute inset-0 size-full">
        {shapes.length === 0 ? (
          <g fill="none" stroke="var(--color-world)" strokeWidth={1.3} strokeDasharray="5 5">
            {hills(seed).map((d, i) => (
              <path key={i} d={d} vectorEffect="non-scaling-stroke" opacity={0.22 + i * 0.07} />
            ))}
          </g>
        ) : (
          <>
            <Waterlines lands={of("land")} />
            {(["land", "region", "route", "landmark"] as const).flatMap((kind) => of(kind).map((s) => <Mark key={s.id} shape={s} selected={false} live={false} scale={focus ? 0.62 : 0.34} />))}
            {focus && focus.kind !== "landmark" && focus.kind !== "route" && <path d={smoothPath(focus.points, true)} fill="none" stroke="var(--color-ink)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />}
            {focus?.kind === "landmark" && <circle cx={x} cy={y} r={34} fill="none" stroke="var(--color-ink)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />}
          </>
        )}
      </svg>
      {/* The inner line of a printed map's frame. */}
      <span aria-hidden="true" className="pointer-events-none absolute inset-[5px] rounded-[7px] border border-world/15" />
    </div>
  );
});
