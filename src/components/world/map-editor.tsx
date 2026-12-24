"use client";

import { Maximize2, Minus, MousePointer2, Mountain, Plus, Redo2, Route, SquareDashed, MapPin, Trash2, Undo2, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useEffectEvent, useId, useMemo, useRef, useState, useSyncExternalStore, type PointerEvent as ReactPointerEvent } from "react";
import { Button, ButtonLink, ErrorNote } from "@/components/ui/core";
import { Field, Input } from "@/components/ui/form";
import { createEntry } from "@/lib/api";
import { cn } from "@/lib/cn";
import { nameKey } from "@/lib/wiki";
import { KIND_LABEL, MAP_H, MAP_LIMITS, MAP_STYLES, MAP_W, MIN_POINTS, coastlines, labelPoint, onMap, simplify, smoothPath, type MapShape, type Point, type ShapeKind } from "@/lib/world-map";
import { EMPTY_DRAFT, WORLD_LIMITS, type World, type WorldEntry } from "@/lib/worlds";
import { LandmarkSign, Mark, MarkLabel, REGION_INK, Waterlines, labelShift } from "./map-marks";
import { mapStore, type MapState } from "./map-store";
import { ZoomButton } from "./timeline";
import { problemOf, useWorld, worldHref } from "./use-world";

type Tool = "select" | ShapeKind;

const TOOLS: ReadonlyArray<{ id: Tool; label: string; key: string; icon: LucideIcon; hint: string; phone?: boolean }> = [
  { id: "select", label: "Select", key: "v", icon: MousePointer2, hint: "Press a shape to pick it out. Drag the sea to move around, scroll to zoom.", phone: true },
  { id: "land", label: "Land", key: "l", icon: Mountain, hint: "Draw a coast in one stroke. Land drawn over land joins up." },
  { id: "region", label: "Region", key: "r", icon: SquareDashed, hint: "Draw around an area in one stroke: a kingdom, a forest, a sea." },
  { id: "route", label: "Route", key: "t", icon: Route, hint: "Press along the way to add points. Double-click or press Enter to finish, Esc to give up." },
  { id: "landmark", label: "Landmark", key: "m", icon: MapPin, hint: "Press where it stands.", phone: true },
];

/** How the map sits in the window: zoom, then the position of its corner. */
interface View {
  k: number;
  x: number;
  y: number;
}
const CLOSEST = 6;

type Drag =
  | { kind: "pan"; from: Point; view: View; hit: string | null; far: boolean }
  | { kind: "move"; from: Point; shape: MapShape; far: boolean }
  | { kind: "vertex"; index: number; shape: MapShape }
  | { kind: "stroke" }
  | { kind: "press"; from: Point; view: View; far: boolean }
  | { kind: "pinch"; distance: number; middle: Point; view: View };

const between = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const newId = () => `s_${crypto.randomUUID().slice(0, 12)}`;

/** Draws the world: land, regions, routes and landmarks, each of which can be a page's place on the map. */
export function MapEditor({ world, focus }: { world: World; focus: string | null }) {
  const store = mapStore(world);
  const { shapes, canUndo, canRedo, status, problem } = useSyncExternalStore(store.subscribe, store.snapshot, store.snapshot);
  const svgRef = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  /** Null until the person moves it: then the whole map is fitted in. */
  const [moved, setMoved] = useState<View | null>(null);
  const [tool, setTool] = useState<Tool>("select");
  const [selected, setSelected] = useState<string | null>(focus);
  /** The page the next landmark is for, when it was picked from the list. */
  const [placing, setPlacing] = useState<WorldEntry | null>(null);
  /** The stroke or route being drawn, and where the pointer is. */
  const [drawing, setDrawing] = useState<Point[]>([]);
  const [pointer, setPointer] = useState<Point | null>(null);
  /** The shape as it's being dragged; only the end of a drag is a change to the map. */
  const [dragged, setDragged] = useState<MapShape | null>(null);
  /** The coastline just generated, until something else is drawn or it's kept. */
  const [offered, setOffered] = useState<MapShape[] | null>(null);
  const drag = useRef<Drag | null>(null);
  const pointers = useRef(new Map<number, Point>());

  const fitted = useMemo<View>(() => {
    const k = Math.max(0.05, Math.min((size.w - 32) / MAP_W, (size.h - 32) / MAP_H));
    return { k, x: (size.w - MAP_W * k) / 2, y: (size.h - MAP_H * k) / 2 };
  }, [size]);
  const view = moved ?? fitted;

  const byId = useMemo(() => new Map(world.entries.map((e) => [e.id, e])), [world.entries]);
  const byName = useMemo(() => new Map(world.entries.map((e) => [nameKey(e.name), e])), [world.entries]);
  const nameOf = (s: MapShape) => byId.get(s.entryId)?.name ?? s.name;

  const drawn = dragged ? shapes.map((s) => (s.id === dragged.id ? dragged : s)) : shapes;
  const lands = useMemo(() => (dragged?.kind === "land" ? shapes.map((s) => (s.id === dragged.id ? dragged : s)) : shapes).filter((s) => s.kind === "land"), [shapes, dragged]);
  const others = (["region", "route", "landmark"] as const).flatMap((kind) => drawn.filter((s) => s.kind === kind));
  const landmarks = drawn.filter((s) => s.kind === "landmark");
  const current = drawn.find((s) => s.id === selected);
  const full = shapes.length >= MAP_LIMITS.shapes;

  /* ---------- moving around ---------- */

  useEffect(() => {
    const box = svgRef.current;
    if (!box) return;
    const watch = new ResizeObserver(() => setSize({ w: box.clientWidth, h: box.clientHeight }));
    watch.observe(box);
    return () => watch.disconnect();
  }, []);

  /** Keeps part of the map in the window, and the zoom within reason. */
  function clamp({ k, x, y }: View): View {
    const zoom = Math.max(fitted.k * 0.6, Math.min(CLOSEST, k));
    const keep = 120;
    return { k: zoom, x: Math.max(keep - MAP_W * zoom, Math.min(size.w - keep, x)), y: Math.max(keep - MAP_H * zoom, Math.min(size.h - keep, y)) };
  }
  /** Zooms by a factor, keeping what's under `at` where it is. */
  function zoom(factor: number, at: Point = [size.w / 2, size.h / 2], from: View = view) {
    const k = Math.max(fitted.k * 0.6, Math.min(CLOSEST, from.k * factor));
    setMoved(clamp({ k, x: at[0] - ((at[0] - from.x) / from.k) * k, y: at[1] - ((at[1] - from.y) / from.k) * k }));
  }
  const onWheel = useEffectEvent((event: WheelEvent) => {
    event.preventDefault();
    const box = svgRef.current!.getBoundingClientRect();
    zoom(Math.exp(-event.deltaY * (event.deltaMode === 1 ? 0.05 : 0.0018)), [event.clientX - box.left, event.clientY - box.top]);
  });
  useEffect(() => {
    const box = svgRef.current;
    if (!box) return;
    // React's own wheel events can't stop the page from zooming.
    const listener = (event: WheelEvent) => onWheel(event);
    box.addEventListener("wheel", listener, { passive: false });
    return () => box.removeEventListener("wheel", listener);
  }, []);

  /** A place in the window, and the same place on the map. */
  const onScreen = (event: { clientX: number; clientY: number }): Point => {
    const box = svgRef.current!.getBoundingClientRect();
    return [event.clientX - box.left, event.clientY - box.top];
  };
  const toMap = ([x, y]: Point): Point => onMap([(x - view.x) / view.k, (y - view.y) / view.k]);

  function lookAt(shape: MapShape) {
    const [x, y] = labelPoint(shape);
    const k = Math.max(view.k, fitted.k * 1.4);
    setMoved(clamp({ k, x: size.w / 2 - x * k, y: size.h / 2 - y * k }));
  }

  /* ---------- saving ---------- */

  useEffect(() => store.adopt(world), [store, world]);
  useEffect(() => () => void store.save(), [store]);

  /* ---------- changing the map ---------- */

  function choose(next: Tool) {
    setTool(next);
    setDrawing([]);
    setPlacing(null);
    if (next !== "select") setSelected(null);
  }
  function add(kind: ShapeKind, points: Point[], more: Partial<MapShape> = {}) {
    const shape: MapShape = { id: newId(), kind, points, entryId: "", name: "", style: MAP_STYLES[kind][0].id, ...more };
    store.change([...shapes, shape]);
    setSelected(shape.id);
    setOffered(null);
    // Coasts usually come in several strokes; anything else is named next.
    if (kind !== "land") setTool("select");
  }
  const update = (id: string, change: Partial<MapShape>, group?: string) => store.change(shapes.map((s) => (s.id === id ? { ...s, ...change } : s)), group);
  function remove(id: string) {
    store.change(shapes.filter((s) => s.id !== id));
    setSelected(null);
  }
  function offerCoast() {
    const kept = offered ? shapes.filter((s) => !offered.includes(s)) : shapes;
    const made = coastlines(Math.random).map((points): MapShape => ({ id: newId(), kind: "land", points, entryId: "", name: "", style: "land" }));
    store.change([...made, ...kept], "coast");
    setOffered(made);
    setSelected(null);
  }
  /** Ends a freehand stroke: smoothed, and dropped if it's only a slip of the hand. */
  function finishStroke(kind: "land" | "region") {
    let tolerance = 1.6 / view.k;
    let points = simplify(drawing, tolerance);
    while (points.length > 220) points = simplify(drawing, (tolerance *= 1.5));
    const wide = Math.max(...drawing.map((p) => p[0])) - Math.min(...drawing.map((p) => p[0]));
    const tall = Math.max(...drawing.map((p) => p[1])) - Math.min(...drawing.map((p) => p[1]));
    setDrawing([]);
    if (points.length >= MIN_POINTS[kind] && Math.max(wide, tall) * view.k > 14) add(kind, points);
  }
  function finishRoute() {
    // A double-click adds its spot twice.
    const points = drawing.filter((p, i) => i === 0 || between(p, drawing[i - 1]) * view.k > 4);
    setDrawing([]);
    if (points.length >= MIN_POINTS.route) add("route", points);
  }
  /** A route point close to a landmark goes exactly there, so the AI knows the route joins it. */
  function snapped(point: Point): Point {
    const near = shapes.filter((s) => s.kind === "landmark").find((s) => between(s.points[0], point) * view.k < 16);
    return near ? near.points[0] : point;
  }

  /* ---------- pointer ---------- */

  function onPointerDown(event: ReactPointerEvent<SVGSVGElement>) {
    if (event.button > 1) return;
    const at = onScreen(event);
    pointers.current.set(event.pointerId, at);
    event.currentTarget.setPointerCapture(event.pointerId);
    if (pointers.current.size === 2) {
      // A second finger means zooming, whatever the first had started.
      const [a, b] = [...pointers.current.values()];
      drag.current = { kind: "pinch", distance: between(a, b), middle: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], view };
      setDragged(null);
      if (tool !== "route") setDrawing([]);
      return;
    }
    const target = event.target as Element;
    if (event.button === 1) drag.current = { kind: "pan", from: at, view, hit: null, far: true };
    else if (tool === "land" || tool === "region") {
      if (full) return;
      drag.current = { kind: "stroke" };
      setDrawing([toMap(at)]);
    } else if (tool === "route" || tool === "landmark") drag.current = { kind: "press", from: at, view, far: false };
    else {
      const vertex = target.getAttribute("data-vertex");
      const middle = target.getAttribute("data-middle");
      const hit = target.closest("[data-shape]")?.getAttribute("data-shape") ?? null;
      const shape = shapes.find((s) => s.id === hit);
      if (current && vertex) drag.current = { kind: "vertex", index: Number(vertex), shape: current };
      else if (current && middle) {
        const index = Number(middle) + 1;
        drag.current = { kind: "vertex", index, shape: { ...current, points: current.points.toSpliced(index, 0, toMap(at)) } };
      }
      // Landmarks move straight away; anything bigger must be picked first, so land isn't dragged off by accident.
      else if (shape && (shape.kind === "landmark" || shape.id === selected)) drag.current = { kind: "move", from: at, shape, far: false };
      else drag.current = { kind: "pan", from: at, view, hit, far: false };
    }
  }

  function onPointerMove(event: ReactPointerEvent<SVGSVGElement>) {
    const at = onScreen(event);
    if (pointers.current.has(event.pointerId)) pointers.current.set(event.pointerId, at);
    if (tool === "route" && drawing.length > 0) setPointer(toMap(at));
    const d = drag.current;
    if (!d) return;
    if (d.kind === "pinch") {
      const [a, b] = [...pointers.current.values()];
      if (!a || !b) return;
      const middle: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      zoom(between(a, b) / d.distance, middle, { ...d.view, x: d.view.x + middle[0] - d.middle[0], y: d.view.y + middle[1] - d.middle[1] });
      return;
    }
    if (d.kind === "stroke") {
      const point = toMap(at);
      setDrawing((line) => (line.length === 0 || between(line[line.length - 1], point) * view.k > 3 ? [...line, point] : line));
      return;
    }
    if (d.kind === "vertex") {
      setDragged({ ...d.shape, points: d.shape.points.with(d.index, toMap(at)) });
      return;
    }
    if (!d.far && between(at, d.from) < 5) return;
    d.far = true;
    const dx = at[0] - d.from[0];
    const dy = at[1] - d.from[1];
    if (d.kind === "move") {
      // Stops at the edge as a whole, so the shape keeps its shape.
      const xs = d.shape.points.map((p) => p[0]);
      const ys = d.shape.points.map((p) => p[1]);
      const mx = Math.max(-Math.min(...xs), Math.min(MAP_W - Math.max(...xs), dx / view.k));
      const my = Math.max(-Math.min(...ys), Math.min(MAP_H - Math.max(...ys), dy / view.k));
      setDragged({ ...d.shape, points: d.shape.points.map(([x, y]) => onMap([x + mx, y + my])) });
    } else setMoved(clamp({ ...d.view, x: d.view.x + dx, y: d.view.y + dy }));
  }

  function onPointerUp(event: ReactPointerEvent<SVGSVGElement>) {
    const at = onScreen(event);
    pointers.current.delete(event.pointerId);
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.kind === "stroke") finishStroke(tool as "land" | "region");
    if (d.kind === "vertex" || d.kind === "move") {
      if (dragged) update(dragged.id, { points: dragged.points });
      setSelected(d.shape.id);
      setDragged(null);
    }
    if (d.kind === "pan" && !d.far) setSelected(d.hit);
    if (d.kind === "press" && !d.far && !full) {
      if (tool === "landmark") add("landmark", [toMap(at)], placing ? { entryId: placing.id, name: placing.name } : {});
      else if (drawing.length < MAP_LIMITS.points) setDrawing([...drawing, snapped(toMap(at))]);
      setPlacing(null);
    }
  }
  function onPointerCancel(event: ReactPointerEvent<SVGSVGElement>) {
    pointers.current.delete(event.pointerId);
    if (drag.current?.kind === "stroke") setDrawing([]);
    drag.current = null;
    setDragged(null);
  }

  /* ---------- keyboard ---------- */

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if ((event.target as Element).closest?.("input, textarea, select, dialog")) return;
    const command = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    const move = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[key];
    let done = true;
    if (command && key === "z") {
      if (event.shiftKey) store.redo();
      else store.undo();
    } else if (command && key === "y") store.redo();
    else if (command || event.altKey) done = false;
    else if (key === "escape") {
      if (drawing.length > 0) setDrawing([]);
      else if (tool !== "select") choose("select");
      else setSelected(null);
    } else if (key === "enter" && tool === "route" && drawing.length > 0) finishRoute();
    else if ((key === "delete" || key === "backspace") && current) remove(current.id);
    else if (key === "+" || key === "=") zoom(1.4);
    else if (key === "-") zoom(1 / 1.4);
    else if (key === "0") setMoved(null);
    else if (move && current && event.shiftKey) update(current.id, { points: current.points.map(([x, y]) => onMap([x + move[0] * 4, y + move[1] * 4])) }, `nudge/${current.id}`);
    else if (move && !(event.target as Element).closest("button, a")) setMoved(clamp({ ...view, x: view.x - move[0] * 80, y: view.y - move[1] * 80 }));
    else {
      const next = TOOLS.find((t) => t.key === key);
      if (next) choose(next.id);
      done = Boolean(next);
    }
    if (done) event.preventDefault();
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  /* ---------- on screen ---------- */

  const r = 4.5 / view.k;
  const active = TOOLS.find((t) => t.id === tool)!;
  const preview = tool === "route" && pointer && drawing.length > 0 ? [...drawing, pointer] : drawing;

  return (
    <div data-still className="flex min-h-0 flex-1 flex-col">
      <h1 className="sr-only">Map of {world.name}</h1>
      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-2 border-b border-line px-3 py-2.5 sm:gap-x-3 sm:px-5">
        <div role="toolbar" aria-label="Drawing tools" className="flex gap-1 rounded-xl border border-line bg-canvas p-1">
          {TOOLS.map(({ id, label, key, icon: Icon, phone }) => (
            <button
              key={id}
              type="button"
              aria-pressed={tool === id}
              title={`${label} (${key.toUpperCase()})`}
              onClick={() => choose(id)}
              className={cn(
                "min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-medium transition-colors duration-150 sm:px-3 md:min-h-9",
                phone ? "flex" : "hidden md:flex",
                tool === id ? "bg-selected text-ink" : "text-muted hover:bg-hover hover:text-ink"
              )}
            >
              <Icon size={16} className={tool === id ? "text-accent" : undefined} aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
        <div className="flex gap-1">
          <HistoryButton label="Undo" icon={Undo2} onClick={() => store.undo()} disabled={!canUndo} />
          <HistoryButton label="Redo" icon={Redo2} onClick={() => store.redo()} disabled={!canRedo} />
        </div>
        <span className="flex-1" />
        <SaveNote status={status} onRetry={() => void store.save()} />
      </div>
      {status === "failed" && <Notice>{problem}</Notice>}
      {status === "stale" && (
        <Notice>
          <span className="flex-1">This map was also changed somewhere else, perhaps in another tab. Which one do you want to keep?</span>
          <Button size="sm" onClick={() => void store.settle("newer")}>
            Use the other one
          </Button>
          <Button size="sm" onClick={() => void store.settle("this")}>
            Keep this one
          </Button>
        </Notice>
      )}

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <div className="relative min-h-0 min-w-0 flex-1">
          <svg
            ref={svgRef}
            role="img"
            aria-label={`Map of ${world.name}. Everything on it is listed beside it.`}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerCancel}
            onPointerLeave={() => setPointer(null)}
            onDoubleClick={(event) => {
              // The map holds the pointer while it's down, so the event itself always says "map".
              const vertex = document.elementFromPoint(event.clientX, event.clientY)?.getAttribute("data-vertex");
              if (tool === "route") finishRoute();
              else if (vertex && current && current.points.length > MIN_POINTS[current.kind]) update(current.id, { points: current.points.toSpliced(Number(vertex), 1) });
            }}
            className={cn("absolute inset-0 size-full touch-none select-none", tool === "select" ? "cursor-grab active:cursor-grabbing" : "cursor-crosshair")}
          >
            <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
              <rect width={MAP_W} height={MAP_H} fill="color-mix(in oklch, var(--color-world) 5%, var(--color-canvas))" />
              <path d={GRID} fill="none" stroke="var(--color-silver)" strokeOpacity={0.055} vectorEffect="non-scaling-stroke" className="pointer-events-none" />
              <Waterlines lands={lands} />
              {lands.map((s) => (
                <Mark key={s.id} shape={s} selected={s.id === selected} live={tool === "select"} scale={view.k} />
              ))}
              {others.map((s) => (
                <Mark key={s.id} shape={s} selected={s.id === selected} live={tool === "select"} scale={view.k} />
              ))}
              {[...lands, ...others].map((s) => (
                <MarkLabel key={s.id} shape={s} name={nameOf(s)} scale={view.k} shift={labelShift(s, nameOf(s), landmarks, view.k)} />
              ))}
              <rect width={MAP_W} height={MAP_H} fill="none" stroke="var(--color-world)" strokeOpacity={0.35} vectorEffect="non-scaling-stroke" className="pointer-events-none" />
              {preview.length > 0 && (
                <g className="pointer-events-none">
                  <path d={tool === "route" ? smoothPath(preview, false) : `M${preview.map((p) => p.join(" ")).join("L")}${tool === "land" || tool === "region" ? "Z" : ""}`} fill={tool === "route" ? "none" : "var(--color-accent)"} fillOpacity={0.08} stroke="var(--color-accent)" strokeWidth={2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
                  {tool === "route" && drawing.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r={r} fill="var(--color-accent)" />)}
                </g>
              )}
              {tool === "select" && current && current.kind !== "landmark" && (
                <g className="hidden md:block" fill="var(--color-canvas)" stroke="var(--color-accent)">
                  {/* Between two points: drag to bend the line there with a new one. */}
                  {current.points.length < 60 &&
                    current.points.map((p, i) => {
                      const next = current.points[i + 1] ?? (current.kind === "route" ? null : current.points[0]);
                      if (!next || between(p, next) * view.k < 34) return null;
                      return <circle key={`m${i}`} data-middle={i} cx={(p[0] + next[0]) / 2} cy={(p[1] + next[1]) / 2} r={r * 0.75} fill="var(--color-accent)" stroke="none" opacity={0.6} className="cursor-copy" />;
                    })}
                  {current.points.map((p, i) => (
                    <circle key={i} data-vertex={i} cx={p[0]} cy={p[1]} r={r} strokeWidth={1.8} vectorEffect="non-scaling-stroke" className="cursor-move" />
                  ))}
                </g>
              )}
            </g>
          </svg>

          {shapes.length === 0 && tool === "select" && (
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-4 px-6 text-center">
              <h2 className="font-display text-2xl font-semibold text-balance">An empty sea</h2>
              <p className="max-w-[46ch] text-muted">Start with a made-up coastline and change it, or draw your own. The AI knows what you put here: what&apos;s in which region, and what each road joins.</p>
              <div className="pointer-events-auto flex flex-wrap justify-center gap-2">
                <Button variant="primary" onClick={offerCoast}>
                  Start with a coastline
                </Button>
                <Button className="max-md:hidden" onClick={() => choose("land")}>
                  Draw my own
                </Button>
              </div>
            </div>
          )}
          {offered && offered.length > 0 && offered.every((s) => shapes.includes(s)) && (
            <div className="absolute top-4 left-1/2 flex w-max max-w-[calc(100%-24px)] -translate-x-1/2 items-center gap-1 rounded-xl border border-line bg-raised p-1 shadow-[0_8px_24px_oklch(0_0_0/0.4)]">
              <Button variant="quiet" size="sm" onClick={offerCoast}>
                Try another coastline
              </Button>
              <Button size="sm" onClick={() => setOffered(null)}>
                Keep this one
              </Button>
            </div>
          )}
          <p className="pointer-events-none absolute bottom-5 left-5 hidden max-w-[calc(100%-190px)] text-[13px] text-muted [text-shadow:0_1px_4px_var(--color-canvas)] md:block">
            {full && tool !== "select" ? `This map is full: ${MAP_LIMITS.shapes} shapes is the most it holds.` : placing ? `Press where ${placing.name} stands.` : active.hint}
          </p>
          {placing && <p className="pointer-events-none absolute inset-x-4 top-4 text-center text-sm md:hidden">Press where {placing.name} stands.</p>}
          <div className="absolute right-4 bottom-4 flex items-center gap-1 rounded-xl border border-line bg-raised p-1 shadow-[0_8px_24px_oklch(0_0_0/0.4)]">
            <ZoomButton label="Zoom out" onClick={() => zoom(1 / 1.4)} icon={Minus} />
            <ZoomButton label="Zoom in" onClick={() => zoom(1.4)} icon={Plus} />
            <ZoomButton label="Show the whole map" onClick={() => setMoved(null)} icon={Maximize2} />
          </div>
        </div>

        <aside
          aria-label={current ? "The shape you picked" : "On this map"}
          className={cn("shrink-0 flex-col gap-4 overflow-y-auto border-line bg-panel/85 p-4 max-md:max-h-[46dvh] max-md:border-t md:w-[300px] md:border-l md:p-5", current || shapes.length > 0 ? "flex" : "hidden md:flex")}
        >
          {current ? (
            <ShapePanel
              key={current.id}
              world={world}
              shape={current}
              name={nameOf(current)}
              onName={(name) => update(current.id, { name, entryId: byName.get(nameKey(name))?.id ?? "" }, `name/${current.id}`)}
              onChange={(change) => update(current.id, change)}
              onDelete={() => remove(current.id)}
              onClose={() => setSelected(null)}
            />
          ) : (
            <MapIndex
              world={world}
              shapes={shapes}
              nameOf={nameOf}
              onPick={(shape) => {
                choose("select");
                setSelected(shape.id);
                lookAt(shape);
              }}
              onPlace={(entry) => {
                choose("landmark");
                setPlacing(entry);
              }}
            />
          )}
        </aside>
      </div>
    </div>
  );
}

/** Lines every 100 units, both ways. */
const GRID = [
  ...Array.from({ length: MAP_W / 100 - 1 }, (_, i) => `M${(i + 1) * 100} 0V${MAP_H}`),
  ...Array.from({ length: MAP_H / 100 - 1 }, (_, i) => `M0 ${(i + 1) * 100}H${MAP_W}`),
].join("");

function HistoryButton({ label, icon: Icon, onClick, disabled }: { label: string; icon: LucideIcon; onClick: () => void; disabled: boolean }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} disabled={disabled} className="flex size-11 items-center justify-center rounded-xl text-ink transition-colors duration-150 enabled:hover:bg-hover disabled:cursor-not-allowed disabled:text-muted/40">
      <Icon size={17} aria-hidden="true" />
    </button>
  );
}

function SaveNote({ status, onRetry }: { status: MapState["status"]; onRetry: () => void }) {
  if (status === "failed") {
    return (
      <span className="flex items-center gap-2">
        <span role="status" className="text-[13px] text-danger">
          Not saved
        </span>
        <Button size="sm" onClick={onRetry}>
          Try again
        </Button>
      </span>
    );
  }
  return (
    <span role="status" className="text-[13px] text-muted">
      {status === "stale" ? "Not saved" : status === "saved" ? "Saved" : "Saving…"}
    </span>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-2 bg-danger-bg px-5 py-2 text-[14.5px] text-danger-ink">
      {children}
    </div>
  );
}

/* ---------- beside the map ---------- */

function ShapePanel({
  world,
  shape,
  name,
  onName,
  onChange,
  onDelete,
  onClose,
}: {
  world: World;
  shape: MapShape;
  name: string;
  onName: (name: string) => void;
  onChange: (change: Partial<MapShape>) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const { showEntry } = useWorld(world.id);
  const listId = useId();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const page = world.entries.find((e) => e.id === shape.entryId);
  const styles = MAP_STYLES[shape.kind];

  /** Writes an empty page with this name and ties the shape to it, without leaving the map. */
  async function makePage() {
    setBusy(true);
    setProblem("");
    try {
      const entry = await createEntry(world.id, { ...EMPTY_DRAFT, type: "place", name });
      await showEntry(entry);
      onChange({ entryId: entry.id, name: entry.name });
    } catch (e) {
      setProblem(problemOf(e));
    }
    setBusy(false);
  }

  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-display text-lg font-semibold">{KIND_LABEL[shape.kind]}</h2>
        <Button size="sm" variant="quiet" onClick={onClose}>
          Done
        </Button>
      </div>
      <Field label="Name on the map" hint={page ? undefined : "Use a page's name to link the two."}>
        <Input value={name} list={listId} maxLength={WORLD_LIMITS.name} onChange={(e) => onName(e.target.value)} autoFocus={!name && shape.kind !== "land"} placeholder={shape.kind === "route" ? "The Salt Road" : "Vell"} />
      </Field>
      <datalist id={listId}>
        {world.entries
          .filter((e) => e.type !== "event")
          .map((e) => (
            <option key={e.id} value={e.name} />
          ))}
      </datalist>
      {page ? (
        <div className="flex flex-col gap-2">
          {page.summary && <p className="text-[14.5px] text-ink/90">{page.summary}</p>}
          <ButtonLink size="sm" className="self-start" href={worldHref(world.id, { page: page.id })}>
            Open its page
          </ButtonLink>
        </div>
      ) : (
        name.trim() && (
          <Button size="sm" className="self-start" onClick={makePage} disabled={busy}>
            {busy ? "Making it…" : "Make a page for it"}
          </Button>
        )
      )}
      {problem && <ErrorNote>{problem}</ErrorNote>}
      {styles.length > 1 && (
        <div role="group" aria-label={shape.kind === "region" ? "Colour" : "Kind"} className="flex flex-col gap-1.5">
          <span className="text-[13px] text-muted">{shape.kind === "region" ? "Colour" : "Kind"}</span>
          <div className="grid grid-cols-2 gap-1">
            {styles.map((style) => (
              <button
                key={style.id}
                type="button"
                aria-pressed={shape.style === style.id}
                onClick={() => onChange({ style: style.id })}
                className={cn("flex min-h-11 items-center gap-2.5 rounded-lg px-2.5 text-sm transition-colors duration-150 md:min-h-9", shape.style === style.id ? "bg-selected font-medium text-ink" : "text-muted hover:bg-hover hover:text-ink")}
              >
                {shape.kind === "region" && <span aria-hidden="true" className="size-3.5 rounded-full" style={{ background: REGION_INK[style.id] }} />}
                {shape.kind === "landmark" && <LandmarkSign style={style.id} />}
                {style.label}
              </button>
            ))}
          </div>
        </div>
      )}
      {shape.kind !== "landmark" && <p className="hidden text-[13px] text-muted md:block">Drag a point to reshape it. Double-click a point to remove it.</p>}
      <Button size="sm" variant="quiet" className="-ml-3 self-start text-muted" onClick={onDelete}>
        <Trash2 size={15} aria-hidden="true" />
        Delete from the map
      </Button>
    </>
  );
}

function MapIndex({ world, shapes, nameOf, onPick, onPlace }: { world: World; shapes: MapShape[]; nameOf: (s: MapShape) => string; onPick: (shape: MapShape) => void; onPlace: (entry: WorldEntry) => void }) {
  const placed = new Set(shapes.map((s) => s.entryId));
  const waiting = world.entries.filter((e) => e.type === "place" && !placed.has(e.id));
  const groups = (["landmark", "region", "route", "land"] as const).map((kind) => ({ kind, items: shapes.filter((s) => s.kind === kind) })).filter((g) => g.items.length > 0);
  const row = "flex min-h-11 w-full items-center gap-2.5 rounded-lg px-2 text-left text-[14.5px] transition-colors duration-150 hover:bg-hover md:min-h-9";
  return (
    <>
      {waiting.length > 0 && (
        <section className="flex flex-col gap-1">
          <h2 className="text-[13px] font-medium text-muted">Places not on the map yet</h2>
          <ul>
            {waiting.map((e) => (
              <li key={e.id}>
                <button type="button" onClick={() => onPlace(e)} className={row}>
                  <span className="min-w-0 flex-1 truncate">{e.name}</span>
                  <MapPin size={15} className="text-muted" aria-hidden="true" />
                  <span className="sr-only">Place it</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {groups.map(({ kind, items }) => (
        <section key={kind} className="flex flex-col gap-1">
          <h2 className="text-[13px] font-medium text-muted">{kind === "land" ? "Land" : `${KIND_LABEL[kind]}s`}</h2>
          <ul>
            {items.map((s, i) => (
              <li key={s.id}>
                <button type="button" onClick={() => onPick(s)} className={row}>
                  <span className={cn("min-w-0 flex-1 truncate", !nameOf(s) && "text-muted")}>{nameOf(s) || `Unnamed ${kind}${items.length > 1 ? ` ${i + 1}` : ""}`}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {waiting.length === 0 && groups.length === 0 && (
        <p className="text-[14.5px] text-muted">
          What you draw is listed here. Places in <Link href={worldHref(world.id)} className="text-ink underline">your wiki</Link> show up too, ready to put on the map.
        </p>
      )}
    </>
  );
}
