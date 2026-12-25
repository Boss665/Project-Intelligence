"use client";

import { useSyncExternalStore } from "react";
import { mutate } from "swr";
import { getChapter, getStory, getWorld, keys, saveBoard, saveChapter, saveMap } from "@/lib/api";
import { countWords, type Chapter, type ChapterText, type Story } from "@/lib/stories";
import type { MapShape } from "@/lib/world-map";
import type { World } from "@/lib/worlds";
import { codeOf, problemOf } from "./use-world";

/** Wait this long after the last change before saving, so a drawing session is a few requests, not hundreds. */
const SAVE_AFTER = 3000;
/** But never leave work unsaved for longer than this while someone keeps going without a pause. */
const SAVE_BY = 15_000;
/** Try again by itself this long after a save fails, for a dropped connection. */
const RETRY_AFTER = 20_000;
const MAX_UNDO = 100;

export type SaveStatus = "saved" | "waiting" | "saving" | "failed" | "stale";

interface Kept<T> {
  value: T;
  /** Which version of it the server has; a save must name the one it started from. */
  rev: number;
}
interface Source<T> {
  load: () => Promise<Kept<T>>;
  /** Saves it over version `rev` and returns the new version's number. */
  save: (value: T, rev: number) => Promise<number>;
  /** Keeps the page's cache in step once it's saved. */
  saved: (value: T, rev: number) => void;
}

export interface AutosaveState<T> {
  value: T;
  canUndo: boolean;
  canRedo: boolean;
  status: SaveStatus;
  problem: string;
}

/**
 * Something being worked on that saves by itself: a map, a storyboard, or a
 * chapter's text, with its undo history. It lives outside the screen, so
 * leaving the tab in the middle of a save loses nothing, and coming back finds
 * the same work and history.
 */
export class Autosave<T> {
  private past: T[] = [];
  private future: T[] = [];
  private savedValue: T;
  private rev: number;
  private timer?: ReturnType<typeof setTimeout>;
  /** The save under way, if there is one. */
  private saving?: Promise<void>;
  /** When the oldest change not saved yet was made. */
  private since = 0;
  /** What the last change was part of, so typing a name is one step to undo. */
  private group = "";
  private dropped = false;
  private listeners = new Set<() => void>();
  private state: AutosaveState<T>;

  constructor(kept: Kept<T>, private source: Source<T>) {
    this.savedValue = kept.value;
    this.rev = kept.rev;
    this.state = { value: kept.value, canUndo: false, canRedo: false, status: "saved", problem: "" };
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  snapshot = () => this.state;

  private set(change: Partial<AutosaveState<T>>) {
    this.state = { ...this.state, ...change, canUndo: this.past.length > 0, canRedo: this.future.length > 0 };
    this.listeners.forEach((listener) => listener());
  }

  get unsaved() {
    return this.state.value !== this.savedValue;
  }

  /** A new version. Changes in the same `group` one after another undo together. */
  change(value: T, group = "") {
    if (!group || group !== this.group) this.past = [...this.past, this.state.value].slice(-MAX_UNDO);
    this.group = group;
    this.future = [];
    this.show(value);
  }
  /** A new version, for something with an undo history of its own, such as a text box. */
  type(value: T) {
    this.show(value);
  }
  undo() {
    this.step(this.past, this.future);
  }
  redo() {
    this.step(this.future, this.past);
  }
  private step(from: T[], to: T[]) {
    if (from.length === 0) return;
    const value = from.pop()!;
    to.push(this.state.value);
    this.show(value);
    this.group = "";
  }
  private show(value: T) {
    if (!this.unsaved) this.since = Date.now();
    if (value === this.savedValue && !this.saving && this.state.status !== "stale") {
      // Back to what the server has: nothing to save.
      clearTimeout(this.timer);
      return this.set({ value, status: "saved", problem: "" });
    }
    // Someone else's newer version is a decision for the person, so nothing is saved until they make it.
    const { status } = this.state;
    this.set({ value, status: status === "stale" ? "stale" : this.saving ? "saving" : "waiting" });
    if (status !== "stale") this.saveIn(Math.max(0, Math.min(SAVE_AFTER, this.since + SAVE_BY - Date.now())));
  }

  private saveIn(ms: number) {
    clearTimeout(this.timer);
    if (this.dropped) return;
    this.timer = setTimeout(() => void this.save(), ms);
  }

  /** Saves now, if there's anything to save. */
  save(): Promise<void> {
    clearTimeout(this.timer);
    if (this.saving) return this.saving;
    if (this.dropped || !this.unsaved || this.state.status === "stale") return Promise.resolve();
    this.saving = this.send();
    return this.saving;
  }
  private async send() {
    const sent = this.state.value;
    this.since = Date.now();
    this.set({ status: "saving", problem: "" });
    try {
      const rev = await this.source.save(sent, this.rev);
      if (this.dropped) return;
      this.rev = rev;
      this.savedValue = sent;
      this.saving = undefined;
      this.source.saved(sent, this.rev);
      this.set({ status: this.unsaved ? "waiting" : "saved" });
      if (this.unsaved) this.saveIn(SAVE_AFTER);
    } catch (e) {
      if (this.dropped) return;
      this.saving = undefined;
      const stale = codeOf(e) === "stale";
      // Undone while it was being sent: there's nothing left to save.
      if (!stale && !this.unsaved) return this.set({ status: "saved", problem: "" });
      this.set({ status: stale ? "stale" : "failed", problem: problemOf(e) });
      if (!stale) this.saveIn(RETRY_AFTER);
    }
  }
  /** Saves everything, for work that needs the server to have it. Throws if it can't. */
  async flush() {
    while (!this.dropped && (this.unsaved || this.saving)) {
      await this.save();
      if (this.state.status === "failed" || this.state.status === "stale") throw new Error(this.state.problem || "This isn't saved yet.");
    }
  }

  /** What was just loaded: used if it's newer and nothing here is unsaved. */
  adopt(kept: Kept<T>) {
    if (this.saving || this.unsaved || kept.rev <= this.rev) return;
    this.take(kept);
  }
  private take({ value, rev }: Kept<T>) {
    this.rev = rev;
    this.savedValue = value;
    this.past = [];
    this.future = [];
    this.group = "";
    this.set({ value, status: "saved", problem: "" });
  }

  /** Settles a clash with a newer version saved somewhere else: use that one, or save this one over it. */
  async settle(keep: "newer" | "this") {
    try {
      const kept = await this.source.load();
      if (keep === "newer") {
        this.source.saved(kept.value, kept.rev);
        return this.take(kept);
      }
      this.rev = kept.rev;
      // Compared with what's there now, so going back to an older text is still a change to save.
      this.savedValue = kept.value;
      this.set({ status: this.unsaved ? "waiting" : "saved", problem: "" });
      await this.save();
    } catch (e) {
      this.set({ problem: problemOf(e) });
    }
  }

  /** Stops saving, for work whose world, story or chapter was deleted. */
  drop() {
    clearTimeout(this.timer);
    this.dropped = true;
    this.savedValue = this.state.value;
  }
}

/* ---------- everything open, by its address: "world/map", "world/story", "world/story/chapter" ---------- */

const stores = new Map<string, Autosave<never>>();

function storeOf<T>(key: string, make: () => Autosave<T>): Autosave<T> {
  let store = stores.get(key) as unknown as Autosave<T> | undefined;
  if (!store) stores.set(key, (store = make()) as unknown as Autosave<never>);
  return store;
}

export const mapStore = (world: World) =>
  storeOf<MapShape[]>(`${world.id}/map`, () =>
    new Autosave(
      { value: world.map, rev: world.mapRev },
      {
        load: async () => {
          const { map, mapRev } = await getWorld(world.id);
          return { value: map, rev: mapRev };
        },
        save: async (map, rev) => (await saveMap(world.id, map, rev)).mapRev,
        saved: (map, mapRev) => void mutate<World>(keys.world(world.id), (w) => w && { ...w, map, mapRev }, { revalidate: false }),
      }
    )
  );

export const boardStore = (worldId: string, story: Story) =>
  storeOf<Chapter[]>(`${worldId}/${story.id}`, () =>
    new Autosave(
      { value: story.board, rev: story.boardRev },
      {
        load: async () => {
          const { board, boardRev } = await getStory(worldId, story.id);
          return { value: board, rev: boardRev };
        },
        save: async (board, rev) => (await saveBoard(worldId, story.id, board, rev)).boardRev,
        saved: (board, boardRev) => void mutate<Story>(keys.story(worldId, story.id), (s) => s && { ...s, board, boardRev }, { revalidate: false }),
      }
    )
  );

const textKey = (worldId: string, storyId: string, chapterId: string) => `${worldId}/${storyId}/${chapterId}`;
export const textStore = (worldId: string, storyId: string, chapterId: string, loaded: ChapterText) =>
  storeOf<string>(textKey(worldId, storyId, chapterId), () =>
    new Autosave(
      { value: loaded.text, rev: loaded.rev },
      {
        load: async () => {
          const { text, rev } = await getChapter(worldId, storyId, chapterId);
          return { value: text, rev };
        },
        save: async (text, rev) => (await saveChapter(worldId, storyId, chapterId, text, rev)).rev,
        saved: (text, rev) => {
          void mutate<ChapterText>(keys.chapter(worldId, storyId, chapterId), { text, rev }, { revalidate: false });
          void mutate<Story>(keys.story(worldId, storyId), (s) => s && { ...s, wordsIn: { ...s.wordsIn, [chapterId]: countWords(text) } }, { revalidate: false });
        },
      }
    )
  );
/** Saves a chapter's text at once if it's open, before the chapter is deleted, so bringing it back brings it all back. */
export const saveOpenText = (worldId: string, storyId: string, chapterId: string) => void stores.get(textKey(worldId, storyId, chapterId))?.save();

export function useAutosave<T>(store: Autosave<T>) {
  return useSyncExternalStore(store.subscribe, store.snapshot, store.snapshot);
}

/** Whether anything open has changes the server doesn't have yet. */
export const anythingUnsaved = () => [...stores.values()].some((store) => store.unsaved);
export const saveEverything = () => stores.forEach((store) => void store.save());

/** Forgets the work of a world or story that was deleted: everything whose address starts with `prefix`. */
export function forget(prefix: string) {
  for (const [key, store] of stores) {
    if (key !== prefix && !key.startsWith(`${prefix}/`)) continue;
    store.drop();
    stores.delete(key);
  }
}
