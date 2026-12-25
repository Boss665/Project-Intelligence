"use client";

import { Pencil, Plus, Search, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import useSWR, { useSWRConfig } from "swr";
import { Button, ErrorNote, LoadingRows } from "@/components/ui/core";
import { Field, Input } from "@/components/ui/form";
import { addWord, deleteWord, editWord, keys, listWords } from "@/lib/api";
import { STORY_LIMITS, type DictionaryWord } from "@/lib/stories";
import { nameKey } from "@/lib/wiki";
import { problemOf } from "./use-world";

const byWord = (a: DictionaryWord, b: DictionaryWord) => a.word.localeCompare(b.word);

/** The person's own words, shared by all their worlds. */
export function useDictionary() {
  const { data: words, error } = useSWR(keys.dictionary, listWords);
  const { mutate } = useSWRConfig();
  const show = (change: (words: DictionaryWord[]) => DictionaryWord[]) => mutate<DictionaryWord[]>(keys.dictionary, (was) => change(was ?? []), { revalidate: false });
  return {
    words,
    error,
    add: async (word: string, meaning = "") => {
      const made = await addWord(word, meaning);
      await show((was) => [...was, made].sort(byWord));
    },
    edit: async (id: string, word: string, meaning: string) => {
      const saved = await editWord(id, word, meaning);
      await show((was) => was.map((w) => (w.id === id ? saved : w)).sort(byWord));
    },
    remove: async (id: string) => {
      await deleteWord(id);
      await show((was) => was.filter((w) => w.id !== id));
    },
  };
}

/** Adds, changes and removes words the spell checker should accept, with what they mean. */
export function Dictionary() {
  const { words, error, add, edit, remove } = useDictionary();
  const [search, setSearch] = useState("");
  /** The word being changed, "new", or none. */
  const [open, setOpen] = useState<string>("");
  const [problem, setProblem] = useState("");
  if (!words) return error ? <ErrorNote>{problemOf(error)}</ErrorNote> : <LoadingRows count={3} />;
  const key = nameKey(search);
  const shown = words.filter((w) => !key || nameKey(`${w.word} ${w.meaning}`).includes(key));

  return (
    <div className="flex flex-col gap-4">
      <p className="text-[14px] text-muted">Names and words you&apos;ve made up. They&apos;re never marked as misspelt, and Lightspeed knows what they mean. The same dictionary works in all your worlds.</p>
      {open === "new" ? (
        <WordForm save={add} onDone={() => setOpen("")} />
      ) : (
        <Button size="sm" className="self-start" onClick={() => setOpen("new")}>
          <Plus size={15} aria-hidden="true" />
          Add a word
        </Button>
      )}
      {words.length > 8 && (
        <label className="relative block">
          <span className="sr-only">Search your dictionary</span>
          <Search size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" aria-hidden="true" />
          <Input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search your dictionary" className="pl-9" />
        </label>
      )}
      {problem && <ErrorNote>{problem}</ErrorNote>}
      {shown.length > 0 && (
        <ul className="divide-y divide-line border-y border-line">
          {shown.map((w) => (
            <li key={w.id} className="py-1.5">
              {open === w.id ? (
                <div className="py-2">
                  <WordForm word={w} save={(word, meaning) => edit(w.id, word, meaning)} onDone={() => setOpen("")} />
                </div>
              ) : (
                <div className="flex items-start">
                  <span className="flex min-w-0 flex-1 flex-col py-2">
                    <span lang="und" className="font-prose text-[16px] font-medium break-words">
                      {w.word}
                    </span>
                    {w.meaning && <span className="text-[13.5px] text-muted">{w.meaning}</span>}
                  </span>
                  <button type="button" aria-label={`Change ${w.word}`} title="Change" onClick={() => setOpen(w.id)} className="flex size-11 shrink-0 items-center justify-center rounded-xl text-muted transition-colors duration-150 hover:bg-hover hover:text-ink">
                    <Pencil size={15} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove ${w.word}`}
                    title="Remove"
                    onClick={() => remove(w.id).then(() => setProblem(""), (e) => setProblem(problemOf(e)))}
                    className="-mr-2 flex size-11 shrink-0 items-center justify-center rounded-xl text-muted transition-colors duration-150 hover:bg-hover hover:text-ink"
                  >
                    <X size={16} aria-hidden="true" />
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {words.length > 0 && shown.length === 0 && <p className="text-[14px] text-muted">Nothing matches.</p>}
    </div>
  );
}

function WordForm({ word, save, onDone }: { word?: DictionaryWord; save: (word: string, meaning: string) => Promise<void>; onDone: () => void }) {
  const [text, setText] = useState(word?.word ?? "");
  const [meaning, setMeaning] = useState(word?.meaning ?? "");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  /** Whether the form is still open when a save comes back; by then another may be. */
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => void (open.current = false);
  }, []);
  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      await save(text, meaning);
      if (open.current) onDone();
    } catch (e) {
      setProblem(problemOf(e));
      setBusy(false);
    }
  }
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3">
      <Field label="Word">
        <Input value={text} onChange={(e) => setText(e.target.value)} maxLength={STORY_LIMITS.word} required autoFocus spellCheck={false} />
      </Field>
      <Field label="What it means (optional)">
        <Input value={meaning} onChange={(e) => setMeaning(e.target.value)} maxLength={STORY_LIMITS.meaning} placeholder="A tide that comes in twice" />
      </Field>
      {problem && <ErrorNote>{problem}</ErrorNote>}
      <div className="flex gap-2">
        <Button size="sm" type="submit" variant="primary" disabled={busy || !text.trim()}>
          {word ? "Save" : "Add word"}
        </Button>
        <Button size="sm" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
