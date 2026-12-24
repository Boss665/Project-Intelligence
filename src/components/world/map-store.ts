"use client";

import { mutate } from "swr";
import { getWorld, keys, saveMap } from "@/lib/api";
import type { World } from "@/lib/worlds";
import type { MapShape } from "@/lib/world-map";
import { codeOf, problemOf } from "./use-world";

/** Wait this long after the last change before saving, so a drawing session is a few requests, not hundreds. */
const SAVE_AFTER = 3000;
const MAX_UNDO = 100;

export type MapStatus = "saved" | "waiting" | "saving" | "failed" | "stale";

export interface MapState {
  shapes: MapShape[];
  canUndo: boolean;
  canRedo: boolean;
  status: MapStatus;
  problem: string;
}

/**
 * One world's map while it's being drawn: its shapes, undo history and saving.
 * It lives outside the screen, so leaving the Map tab in the middle of a save
 * loses nothing, and coming back finds the same drawing and history.
 */
class MapStore {
  private past: MapShape[][] = [];
  private future: MapShape[][] = [];
  private savedShapes: MapShape[];
  private rev: number;
  private timer?: ReturnType<typeof setTimeout>;
  private busy = false;
  /** What the last change was part of, so typing a name is one step to undo. */
  private group = "";
  private listeners = new Set<() => void>();
  private state: MapState;

  constructor(private world: Pick<World, "id" | "map" | "mapRev">) {
    this.savedShapes = world.map;
    this.rev = world.mapRev;
    this.state = { shapes: world.map, canUndo: false, canRedo: false, status: "saved", problem: "" };
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  snapshot = () => this.state;

  private set(change: Partial<MapState>) {
    this.state = { ...this.state, ...change, canUndo: this.past.length > 0, canRedo: this.future.length > 0 };
    this.listeners.forEach((listener) => listener());
  }

  get unsaved() {
    return this.state.shapes !== this.savedShapes;
  }

  /** A new version of the map. Changes in the same `group` one after another undo together. */
  change(shapes: MapShape[], group = "") {
    if (!group || group !== this.group) this.past = [...this.past, this.state.shapes].slice(-MAX_UNDO);
    this.group = group;
    this.future = [];
    this.show(shapes);
  }
  undo() {
    const shapes = this.past.pop();
    if (!shapes) return;
    this.future.push(this.state.shapes);
    this.show(shapes);
    this.group = "";
  }
  redo() {
    const shapes = this.future.pop();
    if (!shapes) return;
    this.past.push(this.state.shapes);
    this.show(shapes);
    this.group = "";
  }
  private show(shapes: MapShape[]) {
    // Someone else's newer map is a decision for the person, so nothing is saved until they make it.
    const { status } = this.state;
    this.set({ shapes, status: status === "stale" ? "stale" : this.busy ? "saving" : "waiting" });
    if (status !== "stale") this.saveSoon();
  }

  private saveSoon() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.save(), SAVE_AFTER);
  }

  /** Saves now, if there's anything to save. */
  async save() {
    clearTimeout(this.timer);
    if (this.busy || !this.unsaved || this.state.status === "stale") return;
    this.busy = true;
    const sent = this.state.shapes;
    this.set({ status: "saving", problem: "" });
    try {
      const { mapRev } = await saveMap(this.world.id, sent, this.rev);
      this.rev = mapRev;
      this.savedShapes = sent;
      this.busy = false;
      this.set({ status: this.unsaved ? "waiting" : "saved" });
      void mutate<World>(keys.world(this.world.id), (w) => w && { ...w, map: sent, mapRev }, { revalidate: false });
      if (this.unsaved) this.saveSoon();
    } catch (e) {
      this.busy = false;
      this.set({ status: codeOf(e) === "stale" ? "stale" : "failed", problem: problemOf(e) });
    }
  }

  /** The world as just loaded: takes its map if it's newer and nothing here is unsaved. */
  adopt(world: World) {
    if (this.busy || this.unsaved || world.mapRev <= this.rev) return;
    this.take(world);
  }
  private take(world: World) {
    this.rev = world.mapRev;
    this.savedShapes = world.map;
    this.past = [];
    this.future = [];
    this.set({ shapes: world.map, status: "saved", problem: "" });
  }

  /** Settles a clash with a newer map saved somewhere else: use that one, or save this one over it. */
  async settle(keep: "newer" | "this") {
    try {
      const world = await getWorld(this.world.id);
      await mutate(keys.world(this.world.id), world, { revalidate: false });
      if (keep === "newer") return this.take(world);
      this.rev = world.mapRev;
      this.set({ status: "waiting", problem: "" });
      await this.save();
    } catch (e) {
      this.set({ problem: problemOf(e) });
    }
  }
}

const stores = new Map<string, MapStore>();

export function mapStore(world: World) {
  let store = stores.get(world.id);
  if (!store) stores.set(world.id, (store = new MapStore(world)));
  return store;
}

/** Whether any map has changes the server doesn't have yet. */
export const mapsUnsaved = () => [...stores.values()].some((store) => store.unsaved);
