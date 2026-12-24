"use client";

import { Layers, Maximize2, Minus, Plus, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { Button, ButtonLink, ErrorNote } from "@/components/ui/core";
import { Input, Select } from "@/components/ui/form";
import { Dialog } from "@/components/ui/overlay";
import { editEntry, saveEras } from "@/lib/api";
import { cn } from "@/lib/cn";
import { nameKey, pointsAt } from "@/lib/wiki";
import { WORLD_LIMITS, formatYear, whenOf, type Era, type World, type WorldEntry } from "@/lib/worlds";
import { parseYear } from "./entry-form";
import { problemOf, useWorld, worldHref } from "./use-world";

/** An event with a year, which is what the timeline can place. */
type Dated = WorldEntry & { year: number };

const EVERYTHING = "All events";
/** Pixels kept clear at each side when everything is fitted in: the right one leaves room for a last event's name. */
const LEFT = 48;
const RIGHT = 230;
const LANE = 52;
const AXIS = 38;
const ERA_ROW = 38;
/** Closest zoom: this many pixels to a year. */
const CLOSEST = 160;

/** Which years are in view: the one at the left edge, and how many pixels each takes. */
interface View {
  start: number;
  scale: number;
}

/** The world's history: a chart to pan and zoom, or a list from top to bottom on a phone. */
export function Timeline({ world, open }: { world: World; open: string | null }) {
  const [filter, setFilter] = useState(EVERYTHING);
  const [editingEras, setEditingEras] = useState(false);
  const events = useMemo(() => world.entries.filter((e) => e.type === "event"), [world.entries]);
  const dated = useMemo(() => events.filter((e): e is Dated => e.year !== null).sort((a, b) => a.year - b.year || (a.yearEnd ?? a.year) - (b.yearEnd ?? b.year)), [events]);
  const undated = events.filter((e) => e.year === null);

  // Pages with at least one event tied to them, in either direction.
  const tied = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const page of world.entries) {
      const ids = dated.filter((e) => e.id !== page.id && (pointsAt(e, page.name) || pointsAt(page, e.name))).map((e) => e.id);
      if (ids.length > 0) map.set(page.name, new Set(ids));
    }
    return map;
  }, [world.entries, dated]);
  const only = tied.get(filter);
  const shown = only ? dated.filter((e) => only.has(e.id)) : dated;
  const empty = dated.length === 0 && world.eras.length === 0;

  return (
    <div data-still className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2.5 sm:px-5">
        <h1 className="sr-only">Timeline of {world.name}</h1>
        {tied.size > 0 && (
          <div className="min-w-24 flex-1 sm:max-w-52">
            <Select aria-label="Show the history of one page" options={[EVERYTHING, ...tied.keys()]} value={only ? filter : EVERYTHING} onChange={(e) => setFilter(e.target.value)} />
          </div>
        )}
        <span className="flex-1 max-sm:hidden" />
        <Button onClick={() => setEditingEras(true)}>
          <Layers size={16} aria-hidden="true" />
          Eras
        </Button>
        <ButtonLink variant="primary" aria-label="New event" href={worldHref(world.id, { page: "new", type: "event" })}>
          <Plus size={17} aria-hidden="true" />
          New<span className="max-sm:hidden">event</span>
        </ButtonLink>
      </div>

      {empty ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 py-12 text-center">
          <h2 className="font-display text-2xl font-semibold text-balance">Nothing has happened yet</h2>
          <p className="max-w-[52ch] text-muted">
            Give an event a year and it appears here. Years are whole numbers and can be negative, so year 0 can be anything you like: a founding, a landing, a flood.
          </p>
          <Button onClick={() => setEditingEras(true)}>Name the eras first</Button>
        </div>
      ) : (
        <>
          <Chart key={world.id} world={world} events={shown} open={open} onEras={() => setEditingEras(true)} />
          <YearList world={world} events={shown} open={open} />
        </>
      )}

      {undated.length > 0 && <Undated world={world} events={undated} />}
      {editingEras && <ErasDialog world={world} onClose={() => setEditingEras(false)} />}
    </div>
  );
}

/* ---------- the chart ---------- */

/** A round step between marks (1, 2 or 5 and noughts) that keeps them about 110px apart. */
function stepFor(scale: number) {
  const rough = 110 / scale;
  const power = 10 ** Math.floor(Math.log10(rough));
  return Math.max(1, ([1, 2, 5, 10].find((n) => n * power >= rough) ?? 10) * power);
}

/** Roughly how wide an event's name and date are drawn; lanes only need a good guess. */
const labelWidth = (e: WorldEntry) => Math.min(230, Math.max(e.name.length * 8, whenOf(e).length * 7) + 26);

/** Puts each thing in the first row where it doesn't run into the one before. */
function rows<T>(items: T[], from: (item: T) => number, to: (item: T) => number) {
  const ends: number[] = [];
  const placed = items.map((item) => {
    const start = from(item);
    let row = ends.findIndex((end) => end <= start);
    if (row < 0) row = ends.length;
    ends[row] = to(item);
    return { item, row };
  });
  return { placed, count: ends.length };
}

function Chart({ world, events, open, onEras }: { world: World; events: Dated[]; open: string | null; onEras: () => void }) {
  const router = useRouter();
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  /** Null until the person moves it: then everything is fitted in. */
  const [moved, setMoved] = useState<View | null>(null);
  const drag = useRef<{ x: number; y: number; top: number; view: View; far: boolean } | null>(null);
  const { eras } = world;

  const { first, last } = useMemo(() => {
    const years = [...events.flatMap((e) => [e.year, e.yearEnd ?? e.year]), ...eras.flatMap((e) => [e.start, e.end ?? e.start])];
    const first = years.length > 0 ? Math.min(...years) : 0;
    return { first, last: Math.max(first + 10, ...years) };
  }, [events, eras]);

  const fitted = useMemo<View>(() => {
    const scale = Math.min(CLOSEST, Math.max(1, width - LEFT - RIGHT) / (last - first));
    return { scale, start: first - LEFT / scale };
  }, [width, first, last]);
  const view = moved ?? fitted;

  /** Keeps some of the history on screen, and the zoom within reason. */
  const clamp = useCallback(
    ({ start, scale }: View): View => {
      const s = Math.max(fitted.scale / 4, Math.min(CLOSEST, scale));
      return { scale: s, start: Math.max(first - (width * 0.8) / s, Math.min(last - (width * 0.2) / s, start)) };
    },
    [fitted.scale, first, last, width]
  );
  /** Zooms by a factor, keeping the year under `x` where it is. */
  const zoom = useCallback(
    (factor: number, x = width / 2) =>
      setMoved((was) => {
        const v = was ?? fitted;
        const { scale } = clamp({ ...v, scale: v.scale * factor });
        return clamp({ scale, start: v.start + x / v.scale - x / scale });
      }),
    [clamp, fitted, width]
  );
  const pan = useCallback(
    (px: number) =>
      setMoved((was) => {
        const v = was ?? fitted;
        return clamp({ ...v, start: v.start + px / v.scale });
      }),
    [clamp, fitted]
  );

  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    const watch = new ResizeObserver(() => setWidth(box.clientWidth));
    watch.observe(box);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    // React's own wheel events can't stop the page from scrolling or zooming.
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      if (event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) pan(event.deltaX || event.deltaY);
      else zoom(Math.exp(-event.deltaY * (event.deltaMode === 1 ? 0.05 : 0.0018)), event.clientX - box.getBoundingClientRect().left);
    };
    box.addEventListener("wheel", onWheel, { passive: false });
    return () => box.removeEventListener("wheel", onWheel);
  }, [pan, zoom]);

  // Coming from an event's page: bring that event into view.
  useEffect(() => {
    if (open && width > 0) document.getElementById(`tl-${open}`)?.scrollIntoView({ block: "center" });
  }, [open, width]);

  const { scale } = view;
  const lanes = useMemo(() => {
    const at = (year: number) => year * scale;
    return rows(events, (e) => at(e.year), (e) => Math.max(at(e.yearEnd ?? e.year) + 14, at(e.year) + labelWidth(e)) + 10);
  }, [events, scale]);
  const eraRows = useMemo(() => rows(eras, (e) => e.start, (e) => e.end ?? Infinity), [eras]);

  const x = (year: number) => (year - view.start) * scale;
  const step = stepFor(scale);
  const marks: number[] = [];
  if (width > 0) for (let y = Math.ceil(view.start / step) * step; x(y) < width; y += step) marks.push(y);
  const top = AXIS + eraRows.count * ERA_ROW + 14;

  function onPointerDown(event: ReactPointerEvent) {
    if (event.button !== 0) return;
    drag.current = { x: event.clientX, y: event.clientY, top: ref.current!.scrollTop, view, far: false };
  }
  function onPointerMove(event: ReactPointerEvent) {
    const d = drag.current;
    if (!d) return;
    if (!d.far) {
      if (Math.hypot(event.clientX - d.x, event.clientY - d.y) < 5) return;
      d.far = true;
      ref.current!.setPointerCapture(event.pointerId);
    }
    setMoved(clamp({ ...d.view, start: d.view.start - (event.clientX - d.x) / d.view.scale }));
    ref.current!.scrollTop = d.top - (event.clientY - d.y);
  }
  function onKeyDown(event: KeyboardEvent) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const act = { ArrowLeft: () => pan(-width * 0.15), ArrowRight: () => pan(width * 0.15), "+": () => zoom(1.4), "=": () => zoom(1.4), "-": () => zoom(1 / 1.4), "0": () => setMoved(null) }[event.key];
    if (!act) return;
    event.preventDefault();
    act();
  }

  return (
    <div className="relative hidden min-h-0 flex-1 md:flex">
      <div
        ref={ref}
        role="region"
        aria-label="Timeline. Arrow keys move, plus and minus zoom, 0 shows everything"
        tabIndex={0}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={() => {
          // Left set for the click that follows, which must not open a page after a drag.
          if (drag.current && !drag.current.far) drag.current = null;
        }}
        onPointerCancel={() => (drag.current = null)}
        onClickCapture={(event) => {
          if (drag.current?.far) event.preventDefault();
          drag.current = null;
        }}
        onDoubleClick={(event) => {
          if ((event.target as Element).closest("a, button")) return;
          router.push(worldHref(world.id, { page: "new", type: "event", year: Math.round(view.start + (event.clientX - ref.current!.getBoundingClientRect().left) / scale) }));
        }}
        onKeyDown={onKeyDown}
        className="relative flex-1 cursor-grab touch-none overflow-x-hidden overflow-y-auto select-none focus-visible:-outline-offset-2 active:cursor-grabbing"
      >
        <div className="relative min-h-full overflow-hidden" style={{ height: top + lanes.count * LANE + 90 }}>
          {/* Eras tint the ground under everything that happened in them. */}
          {eras.map((era, i) => {
            const left = Math.max(0, x(era.start));
            const right = era.end === null ? width : Math.min(width, x(era.end));
            return right > left ? <div key={era.id} aria-hidden="true" className={cn("absolute inset-y-0 border-l border-line-strong/40", i % 2 ? "bg-world/[0.025]" : "bg-world/[0.06]")} style={{ left, width: right - left }} /> : null;
          })}
          {marks.map((year) => (
            <div key={year} aria-hidden="true" className="absolute inset-y-0 w-px bg-line/70" style={{ left: x(year) }} />
          ))}

          <div className="sticky top-0 z-10 border-b border-line bg-canvas/90" style={{ height: AXIS }}>
            {marks.map((year) => (
              <span key={year} className="absolute top-2.5 -translate-x-1/2 text-[12.5px] whitespace-nowrap text-muted tabular-nums" style={{ left: x(year) }}>
                {formatYear(year)}
              </span>
            ))}
          </div>

          {eraRows.placed.map(({ item: era, row }) => {
            const left = x(era.start);
            const right = era.end === null ? width + 20 : x(era.end);
            if (right < 0 || left > width) return null;
            const from = Math.max(left, -20);
            return (
              <button
                key={era.id}
                type="button"
                onClick={onEras}
                title={`${era.name}: ${formatYear(era.start)} to ${era.end === null ? "now" : formatYear(era.end)}`}
                className="absolute flex h-8 items-center overflow-hidden rounded-lg border border-world/30 bg-[color-mix(in_oklch,var(--color-world)_14%,var(--color-canvas))] text-left text-[13px] font-medium text-ink transition-colors duration-150 hover:border-world/60"
                style={{ left: from, width: Math.max(6, Math.min(right, width + 20) - from - 2), top: AXIS + 6 + row * ERA_ROW }}
              >
                <span className="truncate px-2.5" style={{ marginLeft: from < 0 ? -from : 0 }}>
                  {era.name}
                </span>
              </button>
            );
          })}

          {lanes.placed.map(({ item: e, row }) => {
            const left = x(e.year);
            const length = Math.max(0, ((e.yearEnd ?? e.year) - e.year) * scale);
            const label = labelWidth(e);
            if (left + Math.max(length, label) < 0 || left > width) return null;
            const long = length > 14;
            // A long event's name slides along with the view, so it's readable from anywhere inside it.
            const slide = long ? Math.max(0, Math.min(length - label, -left + 8)) : 0;
            return (
              <Link
                key={e.id}
                id={`tl-${e.id}`}
                href={worldHref(world.id, { page: e.id })}
                draggable={false}
                title={e.summary || undefined}
                className={cn("group absolute flex h-11 flex-col justify-center rounded-md", open === e.id && "bg-selected")}
                style={{ left: left - 6, top: top + row * LANE, width: Math.max(length + 12, label) }}
              >
                <span
                  aria-hidden="true"
                  className={cn("absolute top-[7px] left-0 rounded-full bg-world transition-transform duration-150", long ? "h-1.5 ring-0" : "size-3 ring-4 ring-canvas group-hover:scale-125")}
                  style={long ? { width: length + 12, top: 3 } : undefined}
                />
                <span className="flex min-w-0 flex-col pl-5" style={{ transform: long ? `translateX(${slide - 14}px)` : undefined, maxWidth: label + (long ? 20 : 0), paddingTop: long ? 8 : 0 }}>
                  <span className="truncate text-[14px] leading-tight font-medium underline-offset-4 group-hover:underline">{e.name}</span>
                  <span className="truncate text-[12px] leading-tight text-muted tabular-nums">{whenOf(e)}</span>
                </span>
              </Link>
            );
          })}
        </div>
      </div>
      <div className="absolute right-4 bottom-4 flex items-center gap-1 rounded-xl border border-line bg-raised p-1 shadow-[0_8px_24px_oklch(0_0_0/0.4)]">
        <ZoomButton label="Zoom out" onClick={() => zoom(1 / 1.4)} icon={Minus} />
        <ZoomButton label="Zoom in" onClick={() => zoom(1.4)} icon={Plus} />
        <ZoomButton label="Show everything" onClick={() => setMoved(null)} icon={Maximize2} />
      </div>
      <p className="pointer-events-none absolute bottom-5 left-5 text-[13px] text-muted">Drag to move, scroll to zoom, double-click to add an event there.</p>
    </div>
  );
}

export function ZoomButton({ label, onClick, icon: Icon }: { label: string; onClick: () => void; icon: typeof Plus }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} className="flex size-11 items-center justify-center rounded-lg text-muted transition-colors duration-150 hover:bg-hover hover:text-ink md:size-9">
      <Icon size={17} aria-hidden="true" />
    </button>
  );
}

/* ---------- the list, for phones ---------- */

function YearList({ world, events, open }: { world: World; events: Dated[]; open: string | null }) {
  const lines = [...world.eras.map((era) => ({ year: era.start, era, event: null })), ...events.map((event) => ({ year: event.year, era: null, event }))].sort(
    (a, b) => a.year - b.year || (a.era ? -1 : 0) - (b.era ? -1 : 0)
  );
  return (
    <ol className="min-h-0 flex-1 overflow-y-auto px-4 pt-5 pb-10 md:hidden">
      {lines.map(({ era, event }) =>
        era ? (
          <li key={era.id} className="flex items-baseline justify-between gap-3 pt-5 pb-2 first:pt-0">
            <h2 className="font-display text-lg font-semibold">{era.name}</h2>
            <span className="shrink-0 text-[13px] text-muted tabular-nums">
              {formatYear(era.start)} to {era.end === null ? "now" : formatYear(era.end)}
            </span>
          </li>
        ) : (
          event && (
            <li key={event.id} className="relative pl-6 before:absolute before:inset-y-0 before:left-[5px] before:w-px before:bg-line-strong/50">
              <span aria-hidden="true" className="absolute top-[17px] left-0 size-[11px] rounded-full bg-world ring-4 ring-canvas" />
              <Link href={worldHref(world.id, { page: event.id })} className={cn("flex min-h-14 flex-col justify-center rounded-lg px-2 py-2", open === event.id && "bg-selected")}>
                <span className="font-medium">{event.name}</span>
                <span className="text-[13.5px] text-muted">
                  {whenOf(event)}
                  {event.summary && ` · ${event.summary}`}
                </span>
              </Link>
            </li>
          )
        )
      )}
    </ol>
  );
}

/* ---------- events without a year ---------- */

function Undated({ world, events }: { world: World; events: WorldEntry[] }) {
  const { showEntry } = useWorld(world.id);
  const [placing, setPlacing] = useState<string | null>(null);
  const [year, setYear] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const event = events.find((e) => e.id === placing);

  async function place(submit: FormEvent) {
    submit.preventDefault();
    if (!event) return;
    const value = parseYear(year);
    if (value === null) {
      setProblem("Write the year as a whole number, such as 1204 or -300.");
      return;
    }
    setBusy(true);
    setProblem("");
    try {
      await showEntry(await editEntry(world.id, event.id, { year: value, updatedAt: event.updatedAt }));
      setPlacing(null);
      setYear("");
    } catch (e) {
      setProblem(problemOf(e));
    }
    setBusy(false);
  }

  return (
    <section aria-label="Events without a year" className="flex max-h-[38dvh] flex-col gap-2 overflow-y-auto border-t border-line bg-panel/80 px-4 py-3 sm:px-5">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-1 text-[14px] text-muted">Waiting for a year</h2>
        {events.map((e) => (
          <button
            key={e.id}
            type="button"
            aria-expanded={placing === e.id}
            onClick={() => {
              setPlacing(placing === e.id ? null : e.id);
              setProblem("");
            }}
            className={cn("min-h-11 rounded-full border px-4 text-sm transition-colors duration-150 md:min-h-9", placing === e.id ? "border-line-focus bg-selected" : "border-line-strong/70 hover:border-silver-dim hover:bg-hover")}
          >
            {e.name}
          </button>
        ))}
      </div>
      {event && (
        <form onSubmit={place} className="flex flex-wrap items-center gap-2">
          <label htmlFor="place-year" className="text-[14px]">
            {event.name} happened in year
          </label>
          <Input id="place-year" autoFocus value={year} onChange={(e) => setYear(e.target.value)} className="w-32" />
          <Button type="submit" disabled={busy || !year.trim()}>
            {busy ? "Placing…" : "Place it"}
          </Button>
          <ButtonLink variant="quiet" href={worldHref(world.id, { page: event.id })}>
            Open its page
          </ButtonLink>
          {problem && <ErrorNote>{problem}</ErrorNote>}
        </form>
      )}
    </section>
  );
}

/* ---------- eras ---------- */

interface EraRow {
  id: string;
  name: string;
  start: string;
  end: string;
}

function ErasDialog({ world, onClose }: { world: World; onClose: () => void }) {
  const { show } = useWorld(world.id);
  const blank: EraRow = { id: "", name: "", start: "", end: "" };
  const [list, setList] = useState<EraRow[]>(() =>
    world.eras.length > 0 ? world.eras.map((e) => ({ id: e.id, name: e.name, start: String(e.start), end: e.end === null ? "" : String(e.end) })) : [blank]
  );
  /** The version this list was opened on. The world refreshes underneath, and a save must not pass over someone else's. */
  const [rev] = useState(world.erasRev);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  // Eras are looked up by name nowhere, so two may share one; each row is told apart by its place.
  const set = (index: number, change: Partial<EraRow>) => setList(list.map((row, i) => (i === index ? { ...row, ...change } : row)));

  async function save(event: FormEvent) {
    event.preventDefault();
    const used = list.filter((row) => row.name.trim() || row.start.trim() || row.end.trim());
    const wrong = used.find((row) => parseYear(row.start) === null || (row.end.trim() && parseYear(row.end) === null));
    if (wrong) {
      setProblem(`Give ${nameKey(wrong.name) ? wrong.name : "every era"} a start year, as a whole number. The end year can be empty if it's still going.`);
      return;
    }
    setBusy(true);
    setProblem("");
    try {
      const eras: Era[] = used.map((row) => ({ id: row.id, name: row.name, start: parseYear(row.start)!, end: parseYear(row.end) }));
      await show(await saveEras(world.id, eras, rev));
      onClose();
    } catch (e) {
      setProblem(problemOf(e));
      setBusy(false);
    }
  }

  return (
    <Dialog open onClose={onClose} title="Eras" wide>
      <form onSubmit={save} className="flex flex-col gap-4">
        <p className="text-[15px] text-muted">Named stretches of history, drawn as bands across the timeline. Leave the end empty for the one the world is in now.</p>
        <div className="flex flex-col gap-3 sm:gap-2">
          {list.map((row, i) => (
            <div key={i} className="grid grid-cols-[1fr_1fr_44px] gap-2 sm:grid-cols-[2fr_1fr_1fr_44px]">
              <Input aria-label={`Era ${i + 1}: name`} placeholder="The Long Calm" value={row.name} maxLength={WORLD_LIMITS.name} onChange={(e) => set(i, { name: e.target.value })} className="col-span-3 sm:col-span-1" />
              <Input aria-label={`Era ${i + 1}: first year`} placeholder="From 180" value={row.start} onChange={(e) => set(i, { start: e.target.value })} />
              <Input aria-label={`Era ${i + 1}: last year`} placeholder="Still going" value={row.end} onChange={(e) => set(i, { end: e.target.value })} />
              <button
                type="button"
                aria-label={`Remove ${row.name || `era ${i + 1}`}`}
                title="Remove"
                onClick={() => setList(list.filter((_, at) => at !== i))}
                className="flex size-11 items-center justify-center rounded-xl text-muted transition-colors duration-150 hover:bg-hover hover:text-ink"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
        {list.length < WORLD_LIMITS.eras && (
          <Button size="sm" className="self-start" onClick={() => setList([...list, blank])}>
            <Plus size={15} aria-hidden="true" />
            Add an era
          </Button>
        )}
        {problem && <ErrorNote>{problem}</ErrorNote>}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={busy}>
            {busy ? "Saving…" : "Save eras"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
