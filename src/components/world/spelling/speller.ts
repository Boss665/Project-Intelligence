"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { wordKey, wordsIn } from "@/lib/spelling";
import type { Ask, Tell } from "./spelling.worker";

/** Wait this long after typing before checking. */
const CHECK_AFTER = 250;
const OFF_KEY = "worldbuilder/spelling-off";

/** What's known so far: a new object each time something is learnt, for React. */
interface Verdicts {
  state: "loading" | "ready" | "failed";
  right: ReadonlyMap<string, boolean>;
}

let worker: Worker | undefined;
let verdicts: Verdicts = { state: "loading", right: new Map() };
const listeners = new Set<() => void>();
const waiting = new Map<string, Array<(words: string[]) => void>>();

function set(change: Partial<Verdicts>) {
  verdicts = { ...verdicts, ...change };
  listeners.forEach((listener) => listener());
}
const send = (message: Ask) => worker?.postMessage(message);

function start() {
  if (worker) return;
  worker = new Worker(new URL("./spelling.worker.ts", import.meta.url), { type: "module" });
  worker.addEventListener("message", ({ data }: MessageEvent<Tell>) => {
    if ("ready" in data) set({ state: data.ready ? "ready" : "failed" });
    else if ("checked" in data) set({ right: new Map([...verdicts.right, ...data.checked]) });
    else {
      waiting.get(data.suggested)?.forEach((answer) => answer(data.words));
      waiting.delete(data.suggested);
    }
  });
  worker.addEventListener("error", () => set({ state: "failed" }));
  // Addresses from the page itself: inside the worker they may be relative to something else.
  send({ files: { aff: new URL(new URL("./en-gb.aff.txt", import.meta.url).href, location.href).href, dic: new URL(new URL("./en-gb.dic.txt", import.meta.url).href, location.href).href } });
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** Likely words for a misspelt one, best first. */
export const suggestionsFor = (word: string) =>
  new Promise<string[]>((answer) => {
    waiting.set(word, [...(waiting.get(word) ?? []), answer]);
    send({ suggest: word });
  });

/** Checks a text as it's written. `known` holds the words that are right here whatever the dictionary says. */
export function useSpelling(text: string, known: ReadonlySet<string>) {
  const { state, right } = useSyncExternalStore(subscribe, () => verdicts, () => verdicts);
  const [on, setOn] = useState(() => typeof window === "undefined" || localStorage.getItem(OFF_KEY) !== "1");

  useEffect(() => {
    if (!on) return;
    start();
    const timer = setTimeout(() => {
      const check = [...new Set(wordsIn(text).map((w) => w.word))].filter((w) => !verdicts.right.has(w));
      if (check.length > 0) send({ check });
    }, CHECK_AFTER);
    return () => clearTimeout(timer);
  }, [text, on]);

  const isWrong = useMemo(() => (word: string) => on && right.get(word) === false && !known.has(wordKey(word)), [on, right, known]);
  return {
    on,
    state,
    isWrong,
    turn: (next: boolean) => {
      setOn(next);
      if (next) localStorage.removeItem(OFF_KEY);
      else localStorage.setItem(OFF_KEY, "1");
    },
  };
}
