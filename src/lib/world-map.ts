/**
 * The world map: its shapes, the geometry behind drawing them, a coastline
 * to start from, and what the map says in words (for the AI).
 */

export type Point = [x: number, y: number];
export type ShapeKind = "land" | "region" | "route" | "landmark";

export interface MapShape {
  id: string;
  kind: ShapeKind;
  points: Point[];
  /** The wiki page this shows, or "" for none; the page's name is then the label. */
  entryId: string;
  /** The label when no page is linked. */
  name: string;
  /** One of MAP_STYLES[kind]. */
  style: string;
}

export const MAP_W = 1600;
export const MAP_H = 1000;
export const MAP_LIMITS = { shapes: 400, points: 400 } as const;

/** The looks each kind of shape can have; the first is the default. */
export const MAP_STYLES: Record<ShapeKind, ReadonlyArray<{ id: string; label: string }>> = {
  land: [{ id: "land", label: "Land" }],
  region: [
    { id: "teal", label: "Teal" },
    { id: "blue", label: "Blue" },
    { id: "coral", label: "Coral" },
    { id: "violet", label: "Violet" },
    { id: "silver", label: "Silver" },
  ],
  route: [
    { id: "road", label: "Road" },
    { id: "river", label: "River" },
    { id: "sea", label: "Sea route" },
  ],
  landmark: [
    { id: "town", label: "Town" },
    { id: "capital", label: "Capital" },
    { id: "fort", label: "Fort" },
    { id: "port", label: "Port" },
    { id: "ruin", label: "Ruin" },
    { id: "peak", label: "Peak" },
  ],
};

export const KIND_LABEL: Record<ShapeKind, string> = { land: "Land", region: "Region", route: "Route", landmark: "Landmark" };
/** The fewest points that make each kind of shape. */
export const MIN_POINTS: Record<ShapeKind, number> = { land: 3, region: 3, route: 2, landmark: 1 };

const round = (n: number) => Math.round(n * 10) / 10;
const clamp = (n: number, max: number) => Math.max(0, Math.min(max, n));
/** A point kept on the map, to a tenth of a unit. */
export const onMap = ([x, y]: Point): Point => [round(clamp(x, MAP_W)), round(clamp(y, MAP_H))];

/* ---------- geometry ---------- */

export function toSegment([px, py]: Point, [ax, ay]: Point, [bx, by]: Point) {
  const dx = bx - ax;
  const dy = by - ay;
  const length = dx * dx + dy * dy;
  const t = length === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / length));
  return { distance: Math.hypot(px - ax - t * dx, py - ay - t * dy), t };
}

/** Drops points that barely bend a line (Douglas-Peucker), so a drawn stroke keeps its shape in few points. */
export function simplify(points: Point[], tolerance: number): Point[] {
  if (points.length < 3) return points;
  const keep = new Set([0, points.length - 1]);
  const stack: Array<[number, number]> = [[0, points.length - 1]];
  while (stack.length > 0) {
    const [from, to] = stack.pop()!;
    let worst = tolerance;
    let at = -1;
    for (let i = from + 1; i < to; i++) {
      const { distance } = toSegment(points[i], points[from], points[to]);
      if (distance > worst) {
        worst = distance;
        at = i;
      }
    }
    if (at > 0) {
      keep.add(at);
      stack.push([from, at], [at, to]);
    }
  }
  return points.filter((_, i) => keep.has(i));
}

/** Whether a point is inside a closed shape. */
export function inside([x, y]: Point, shape: Point[]) {
  let hit = false;
  for (let i = 0, j = shape.length - 1; i < shape.length; j = i++) {
    const [ax, ay] = shape[i];
    const [bx, by] = shape[j];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) hit = !hit;
  }
  return hit;
}

/** The middle of a shape, for its label: the middle point of a route, the centre of area of anything closed. */
export function labelPoint(shape: Pick<MapShape, "kind" | "points">): Point {
  const { points } = shape;
  if (shape.kind === "landmark") return points[0];
  if (shape.kind === "route") {
    const mid = (points.length - 1) / 2;
    const [ax, ay] = points[Math.floor(mid)];
    const [bx, by] = points[Math.ceil(mid)];
    return [(ax + bx) / 2, (ay + by) / 2];
  }
  let area = 0;
  let cx = 0;
  let cy = 0;
  points.forEach(([ax, ay], i) => {
    const [bx, by] = points[(i + 1) % points.length];
    const cross = ax * by - bx * ay;
    area += cross;
    cx += (ax + bx) * cross;
    cy += (ay + by) * cross;
  });
  if (Math.abs(area) < 1) return points[0];
  return [cx / (3 * area), cy / (3 * area)];
}

/** A smooth SVG path through every point (Catmull-Rom). */
export function smoothPath(points: Point[], closed: boolean) {
  const n = points.length;
  if (n === 0) return "";
  const at = (i: number) => (closed ? points[(i + n) % n] : points[Math.max(0, Math.min(n - 1, i))]);
  let d = `M${points[0][0]} ${points[0][1]}`;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    d += `C${round(p1[0] + (p2[0] - p0[0]) / 6)} ${round(p1[1] + (p2[1] - p0[1]) / 6)} ${round(p2[0] - (p3[0] - p1[0]) / 6)} ${round(p2[1] - (p3[1] - p1[1]) / 6)} ${p2[0]} ${p2[1]}`;
  }
  return closed ? `${d}Z` : d;
}

/* ---------- a coastline to start from ---------- */

/** One closed, uneven coast around a centre: a circle pushed in and out by a few waves. */
function coast(cx: number, cy: number, rx: number, ry: number, count: number, random: () => number): Point[] {
  const waves = [2, 3, 5, 8, 13, 21].map((n, i) => ({ n, size: [0.16, 0.15, 0.1, 0.07, 0.045, 0.03][i] * (0.6 + random() * 0.8), phase: random() * Math.PI * 2 }));
  return Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * Math.PI * 2;
    const reach = waves.reduce((sum, w) => sum + w.size * Math.sin(w.n * angle + w.phase), 1);
    return onMap([cx + Math.cos(angle) * rx * reach, cy + Math.sin(angle) * ry * reach]);
  });
}

/** A mainland and a few islands, as closed coasts. `random` returns 0 to 1. */
export function coastlines(random: () => number): Point[][] {
  const mainX = MAP_W * (0.42 + random() * 0.12);
  const mainY = MAP_H * (0.45 + random() * 0.1);
  const main = coast(mainX, mainY, 430, 270, 84, random);
  const islands: Point[][] = [];
  // Try spots around the edge of the map; keep the ones that don't touch land already there.
  for (let tries = 0; tries < 40 && islands.length < 3; tries++) {
    const size = 35 + random() * 55;
    const centre: Point = [120 + random() * (MAP_W - 240), 100 + random() * (MAP_H - 200)];
    const island = coast(centre[0], centre[1], size * 1.3, size, 26, random);
    const clear = [main, ...islands].every((land) => land.every(([x, y]) => Math.hypot(x - centre[0], y - centre[1]) > size * 1.3 + 60) && !inside(centre, land));
    if (clear) islands.push(island);
  }
  return [main, ...islands];
}

/* ---------- the map in words ---------- */

/** How close a landmark must be to a route to count as on it. */
const ON_ROUTE = 30;

function whereabouts([x, y]: Point) {
  const row = y < MAP_H / 3 ? "north" : y > (MAP_H * 2) / 3 ? "south" : "";
  const column = x < MAP_W / 3 ? "west" : x > (MAP_W * 2) / 3 ? "east" : "";
  return row || column ? `${row}${column}` : "centre";
}

/**
 * What the map shows, as plain lines worked out from the drawing: where
 * each landmark is, which region it's in, and which places a route joins.
 */
export function mapFacts(shapes: MapShape[], nameOf: (shape: MapShape) => string): string[] {
  const named = shapes.filter((s) => nameOf(s));
  const landmarks = named.filter((s) => s.kind === "landmark");
  const regions = named.filter((s) => s.kind === "region");
  const lines = landmarks.map((mark) => {
    const within = regions.filter((r) => inside(mark.points[0], r.points)).map(nameOf);
    const style = MAP_STYLES.landmark.find((s) => s.id === mark.style)?.label.toLowerCase() ?? "landmark";
    return `${nameOf(mark)} (${style}): ${whereabouts(mark.points[0])} of the map${within.length ? `, in ${within.join(" and ")}` : ""}.`;
  });
  for (const region of regions) lines.push(`${nameOf(region)} (region): ${whereabouts(labelPoint(region))} of the map.`);
  for (const route of named.filter((s) => s.kind === "route")) {
    const stops = landmarks
      .map((mark) => {
        let best = { distance: Infinity, along: 0 };
        for (let i = 0; i + 1 < route.points.length; i++) {
          const { distance, t } = toSegment(mark.points[0], route.points[i], route.points[i + 1]);
          if (distance < best.distance) best = { distance, along: i + t };
        }
        return { name: nameOf(mark), ...best };
      })
      .filter((stop) => stop.distance <= ON_ROUTE)
      .sort((a, b) => a.along - b.along)
      .map((stop) => stop.name);
    const style = MAP_STYLES.route.find((s) => s.id === route.style)?.label.toLowerCase() ?? "route";
    if (stops.length > 0) lines.push(`${nameOf(route)} (${style}): ${stops.length > 1 ? `joins ${stops.join(", then ")}` : `passes ${stops[0]}`}.`);
    else lines.push(`${nameOf(route)} (${style}): from the ${whereabouts(route.points[0])} to the ${whereabouts(route.points[route.points.length - 1])} of the map.`);
  }
  return lines;
}
