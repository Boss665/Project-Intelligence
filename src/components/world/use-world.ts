"use client";

import { useEffect, useEffectEvent, type RefObject } from "react";
import useSWR, { useSWRConfig } from "swr";
import { getWorld, keys } from "@/lib/api";
import type { EntryDraft, EntryType, World, WorldEntry } from "@/lib/worlds";

/** One world, kept in step across the tabs. */
export function useWorld(id: string) {
  const { data: world, error, mutate } = useSWR(id ? keys.world(id) : null, () => getWorld(id));
  return {
    world,
    error: error as Error | undefined,
    /** Shows part of the world as just saved, without waiting. */
    show: (part: Partial<World>) => mutate((w) => (w ? { ...w, ...part } : w), { revalidate: false }),
    /** Shows a page as just saved, then fetches the rest (a rename changes the pages that link to it). */
    showEntry: async (entry: WorldEntry) => {
      await mutate((w) => (w ? { ...w, entries: [...w.entries.filter((e) => e.id !== entry.id), entry].sort((a, b) => a.name.localeCompare(b.name)) } : w), { revalidate: false });
      void mutate();
    },
    reload: () => mutate(),
  };
}

/** How often a world several people work on is asked for again. */
const REFRESH = 30_000;
/** The parts of a world other people change. Not the conversation, which is each person's own. */
const SHARED: string[] = [keys.world("")[0], keys.stories("")[0], keys.story("", "")[0], keys.chapter("", "", "")[0]];

/** Shows other people's changes to a shared world within half a minute, while its tab is in view. */
export function useSharedWorld(id: string, shared: boolean) {
  const { mutate } = useSWRConfig();
  useEffect(() => {
    if (!shared) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void mutate((key) => Array.isArray(key) && SHARED.includes(key[0] as string) && key[1] === id);
    }, REFRESH);
    return () => clearInterval(timer);
  }, [id, shared, mutate]);
}

export type WorldTab = "wiki" | "map" | "timeline" | "storyboard" | "write" | "lightspeed";

/** Where things in a world live. Everything is in the address, so Back works and a page can be bookmarked. */
export interface Place {
  tab?: WorldTab;
  /** A page's ID, or "new" for the form to write one. */
  page?: string;
  edit?: boolean;
  /** For a new page: what's filled in already. */
  name?: string;
  type?: EntryType;
  year?: number;
  /** Wiki: a category to list, by its ID. */
  category?: EntryType;
  /** Lightspeed: a message to start from. */
  say?: string;
  /** Map: the shape to pick out. */
  shape?: string;
  /** Storyboard and Write: the open story, chapter and scene. */
  story?: string;
  chapter?: string;
  scene?: string;
}

export function worldHref(id: string, { tab = "wiki", ...rest }: Place = {}) {
  const query = new URLSearchParams({ id });
  if (tab !== "wiki") query.set("tab", tab);
  for (const [key, value] of Object.entries(rest)) if (value !== undefined && value !== false && value !== "") query.set(key, value === true ? "1" : String(value));
  return `/world?${query}`;
}

/* ---------- unsaved work ---------- */

/** Page edits not saved yet, so looking something up on another page doesn't lose them. Kept until the site is closed or reloaded. */
const drafts = new Map<string, SavedDraft>();
export interface SavedDraft {
  draft: EntryDraft;
  /** The version of the page the edit started from. */
  from?: number;
}

export const draftKey = (worldId: string, page: string) => `${worldId}/${page}`;
export const draftFor = (key: string) => drafts.get(key);
export const keepDraft = (key: string, draft: SavedDraft) => void drafts.set(key, draft);
export const dropDraft = (key: string) => void drafts.delete(key);

/** Asks before closing or reloading the site while something isn't saved. `busy` adds a screen's own unsaved work. */
export function useUnsavedWarning(busy?: () => boolean) {
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (drafts.size > 0 || busy?.()) event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);
}

/** The words of an error, for showing beside the work. */
export const problemOf = (error: unknown) => (error instanceof Error ? error.message : "Something went wrong. Please try again.");
export const codeOf = (error: unknown) => (error as { code?: string } | null)?.code;

/** "just now", "5 min ago", "3 days ago", or the date once it's more than a month old. */
export function ago(at: number, now = Date.now()) {
  const minutes = Math.floor((now - at) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.floor(hours / 24);
  if (days <= 30) return days === 1 ? "yesterday" : `${days} days ago`;
  return new Date(at).toLocaleDateString("en-SG", { day: "numeric", month: "short", year: "numeric" });
}

/** Closes a menu on a press outside it, or Escape. */
export function useDismiss(open: boolean, wrap: RefObject<HTMLElement | null>, close: () => void) {
  const onClose = useEffectEvent(close);
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!wrap.current?.contains(event.target as Node)) onClose();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, wrap]);
}
