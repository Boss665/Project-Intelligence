"use client";

import { Plus, X } from "lucide-react";
import { useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Button, ErrorNote } from "@/components/ui/core";
import { Field, Input, Textarea } from "@/components/ui/form";
import { cn } from "@/lib/cn";
import { nameKey } from "@/lib/wiki";
import { WORLD_LIMITS, type EntryDraft, type World, type WorldEntry } from "@/lib/worlds";
import { CategoryPicker } from "./categories";
import { TypeIcon } from "./type-icon";
import { problemOf } from "./use-world";

/** A year typed in a box, or null while it's empty, not a number or further off than a world goes. */
export function parseYear(text: string) {
  if (!/^\s*[-−]?\d[\d,\s]*$/.test(text)) return null;
  const year = Number(text.replace("−", "-").replace(/[,\s]/g, ""));
  return Math.abs(year) <= WORLD_LIMITS.year ? year : null;
}
const yearText = (year: number | null) => (year === null ? "" : String(year));

/**
 * Writes or edits one wiki page, and one of Lightspeed's suggestions before it's
 * added. Typing [[ in the text suggests pages to link to.
 */
export function EntryForm({
  world,
  initial,
  pages,
  submit,
  save,
  onChange,
  onCancel,
}: {
  world: World;
  initial: EntryDraft;
  /** The world's other pages, to link to. */
  pages: WorldEntry[];
  submit: string;
  /** Saves it. A thrown error is shown and the form stays open. */
  save: (draft: EntryDraft) => Promise<void>;
  /** Told about every change, so an unfinished edit can be kept. */
  onChange?: (draft: EntryDraft) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  // Years are kept as typed, so a half-typed "-" isn't wiped.
  const [years, setYears] = useState({ start: yearText(initial.year), end: yearText(initial.yearEnd) });
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const listId = useId();

  function set(change: Partial<EntryDraft>) {
    const next = { ...draft, ...change };
    setDraft(next);
    onChange?.(next);
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (draft.type === "event" && ((years.start.trim() && parseYear(years.start) === null) || (years.end.trim() && parseYear(years.end) === null))) {
      setProblem(`Write years as whole numbers, such as 1204 or -300, up to ${WORLD_LIMITS.year.toLocaleString("en-SG")}. For anything else, use the date in the world's own words.`);
      return;
    }
    setBusy(true);
    setProblem("");
    try {
      await save(draft);
    } catch (e) {
      setProblem(problemOf(e));
      setBusy(false);
    }
  }

  const setRow = <K extends "facts" | "links">(field: K, index: number, change: Partial<EntryDraft[K][number]>) =>
    set({ [field]: draft[field].map((row, i) => (i === index ? { ...row, ...change } : row)) });
  const dropRow = (field: "facts" | "links", index: number) => set({ [field]: (draft[field] as unknown[]).filter((_, i) => i !== index) });

  return (
    <form onSubmit={onSubmit} data-entry-form className="flex flex-col gap-7">
      <div className="flex flex-col gap-4">
        <CategoryPicker world={world} value={draft.type} onChange={(type) => set({ type })} />
        <Field label="Name">
          <Input value={draft.name} onChange={(e) => set({ name: e.target.value })} maxLength={WORLD_LIMITS.name} required className="font-display text-lg font-semibold" />
        </Field>
        <Field label="In one line" hint="Shown in lists and search. Lightspeed always knows this much about every page.">
          <Input value={draft.summary} onChange={(e) => set({ summary: e.target.value })} maxLength={WORLD_LIMITS.summary} />
        </Field>
        {draft.type === "event" && (
          <div className="grid gap-4 sm:grid-cols-[1fr_1fr_1.6fr]">
            <Field label="Year">
              <Input
                inputMode="text"
                value={years.start}
                onChange={(e) => {
                  setYears({ ...years, start: e.target.value });
                  set({ year: parseYear(e.target.value) });
                }}
                placeholder="1204"
              />
            </Field>
            <Field label="Ended (if it lasted)">
              <Input
                inputMode="text"
                value={years.end}
                onChange={(e) => {
                  setYears({ ...years, end: e.target.value });
                  set({ yearEnd: parseYear(e.target.value) });
                }}
                placeholder="1210"
              />
            </Field>
            <Field label="Date in the world's own words (optional)">
              <Input value={draft.dateLabel} onChange={(e) => set({ dateLabel: e.target.value })} maxLength={WORLD_LIMITS.dateLabel} placeholder="Third Age, spring" />
            </Field>
          </div>
        )}
      </div>

      <ArticleBox value={draft.body} onChange={(body) => set({ body })} pages={pages} world={world} />

      <fieldset className="flex flex-col gap-2.5">
        <legend className="mb-2.5 font-display text-base font-semibold">Fact box</legend>
        {draft.facts.map((fact, i) => (
          <div key={i} className="flex items-center gap-2">
            <Input aria-label={`Fact ${i + 1}: label`} value={fact.label} onChange={(e) => setRow("facts", i, { label: e.target.value })} maxLength={WORLD_LIMITS.label} placeholder="Capital" className="flex-[1_1_0]" />
            <Input aria-label={`Fact ${i + 1}: value`} value={fact.value} onChange={(e) => setRow("facts", i, { value: e.target.value })} maxLength={WORLD_LIMITS.value} placeholder="Vell" className="flex-[2_1_0]" />
            <RemoveRow label={`Remove fact ${i + 1}`} onClick={() => dropRow("facts", i)} />
          </div>
        ))}
        {draft.facts.length < WORLD_LIMITS.facts && (
          <Button size="sm" className="self-start" onClick={() => set({ facts: [...draft.facts, { label: "", value: "" }] })}>
            <Plus size={15} aria-hidden="true" />
            Add a fact
          </Button>
        )}
      </fieldset>

      <fieldset className="flex flex-col gap-2.5">
        <legend className="mb-2.5 font-display text-base font-semibold">Relations to other pages</legend>
        <datalist id={listId}>
          {pages.map((p) => (
            <option key={p.id} value={p.name} />
          ))}
        </datalist>
        {draft.links.map((link, i) => (
          <div key={i} className="flex items-center gap-2">
            <Input aria-label={`Relation ${i + 1}: how they're related`} value={link.label} onChange={(e) => setRow("links", i, { label: e.target.value })} maxLength={WORLD_LIMITS.label} placeholder="child of" className="flex-[1_1_0]" />
            <Input aria-label={`Relation ${i + 1}: page`} list={listId} value={link.to} onChange={(e) => setRow("links", i, { to: e.target.value })} maxLength={WORLD_LIMITS.name} placeholder="Queen Maren" className="flex-[2_1_0]" />
            <RemoveRow label={`Remove relation ${i + 1}`} onClick={() => dropRow("links", i)} />
          </div>
        ))}
        {draft.links.length < WORLD_LIMITS.relations && (
          <Button size="sm" className="self-start" onClick={() => set({ links: [...draft.links, { to: "", label: "" }] })}>
            <Plus size={15} aria-hidden="true" />
            Add a relation
          </Button>
        )}
      </fieldset>

      {problem && <ErrorNote>{problem}</ErrorNote>}
      <div className="sticky bottom-0 z-10 -mx-1 flex justify-end gap-2 border-t border-line bg-panel px-1 py-3">
        <Button onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="primary" disabled={busy || !draft.name.trim()}>
          {busy ? "Saving…" : submit}
        </Button>
      </div>
    </form>
  );
}

function RemoveRow({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} title="Remove" onClick={onClick} className="flex size-11 shrink-0 items-center justify-center rounded-xl text-muted transition-colors duration-150 hover:bg-hover hover:text-ink">
      <X size={16} aria-hidden="true" />
    </button>
  );
}

/** The article, with page suggestions while a [[link is being typed. */
function ArticleBox({ value, onChange, pages, world }: { value: string; onChange: (text: string) => void; pages: WorldEntry[]; world: World }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  /** Where the open [[ starts and what's typed after it, or null when none is open. */
  const [open, setOpen] = useState<{ at: number; typed: string } | null>(null);
  const [pick, setPick] = useState(0);
  const [full, setFull] = useState(false);
  const menuId = useId();
  const id = useId();

  const matches = useMemo(() => {
    if (!open) return [];
    const key = nameKey(open.typed);
    const starts = pages.filter((p) => nameKey(p.name).startsWith(key));
    return [...starts, ...pages.filter((p) => !starts.includes(p) && nameKey(p.name).includes(key))].slice(0, 6);
  }, [open, pages]);
  // The list can get shorter while it's open, when someone else deletes a page.
  const at = Math.min(pick, matches.length - 1);

  function look(box: HTMLTextAreaElement) {
    const typed = /\[\[([^[\]|\n]*)$/.exec(box.value.slice(0, box.selectionStart));
    setOpen(typed && box.selectionStart === box.selectionEnd ? { at: box.selectionStart - typed[1].length, typed: typed[1] } : null);
    setPick(0);
  }

  /** Writes text over part of the box and leaves the cursor after it. */
  function write(from: number, to: number, text: string, cursor = from + text.length) {
    const next = value.slice(0, from) + text + value.slice(to);
    setFull(next.length > WORLD_LIMITS.body);
    // The end would be cut off when it's saved.
    if (next.length > WORLD_LIMITS.body) return;
    onChange(next);
    // After React has put the new text in the box.
    requestAnimationFrame(() => {
      const box = ref.current;
      if (!box) return;
      box.focus();
      box.setSelectionRange(cursor, cursor);
      look(box);
    });
  }

  function choose(name: string) {
    if (!open) return;
    const end = open.at + open.typed.length;
    // Use the closing ]] if it's already there.
    write(open.at, value.slice(end, end + 2) === "]]" ? end + 2 : end, `${name}]]`);
  }

  function onKeyDown(event: KeyboardEvent) {
    if (!open || matches.length === 0) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setPick((at + (event.key === "ArrowDown" ? 1 : matches.length - 1)) % matches.length);
    } else if (event.key === "Enter" || event.key === "Tab") {
      event.preventDefault();
      choose(matches[at].name);
    } else if (event.key === "Escape") {
      setOpen(null);
    }
  }

  function linkButton() {
    const box = ref.current;
    if (!box) return;
    const { selectionStart: from, selectionEnd: to } = box;
    // A selection becomes a link; otherwise start one and suggest pages.
    if (to > from) write(from, to, `[[${value.slice(from, to)}]]`);
    else write(from, from, "[[");
  }

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-end justify-between gap-3">
        <label htmlFor={id} className="font-display text-base font-semibold">
          Article
        </label>
        <Button size="sm" variant="quiet" onClick={linkButton}>
          Link a page
        </Button>
      </div>
      <Textarea
        ref={ref}
        id={id}
        role="combobox"
        aria-expanded={Boolean(open) && matches.length > 0}
        aria-controls={menuId}
        aria-autocomplete="list"
        aria-activedescendant={open && matches.length > 0 ? `${menuId}-${at}` : undefined}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setFull(false);
          look(e.target);
        }}
        onSelect={(e) => look(e.currentTarget)}
        onKeyDown={onKeyDown}
        onBlur={() => setOpen(null)}
        maxLength={WORLD_LIMITS.body}
        rows={12}
        className="auto-grow min-h-72 font-prose text-[16.5px]"
        placeholder={"What everyone in the world knows, and what they don't.\n\n## A heading\n\nType [[ to link to another page."}
      />
      {full && <ErrorNote>There&apos;s no room for that link. Shorten the article first.</ErrorNote>}
      <div className="flex flex-wrap justify-between gap-x-4 text-xs text-muted">
        <span>
          <code className="font-mono">[[Page name]]</code> links a page, <code className="font-mono">##</code> starts a heading, <code className="font-mono">**bold**</code>, <code className="font-mono">*italic*</code>
        </span>
        <span className="tabular-nums">
          {value.length.toLocaleString("en-SG")} of {WORLD_LIMITS.body.toLocaleString("en-SG")}
        </span>
      </div>
      {open && (
        // Stuck above the save bar, so it's in view wherever the cursor is in a long article.
        <div className="sticky bottom-19 z-20 -mt-1">
          <ul id={menuId} role="listbox" aria-label="Pages to link to" className="flex flex-col gap-0.5 rounded-[14px] border border-line-strong/50 bg-raised p-1.5 shadow-[0_12px_32px_oklch(0_0_0/0.5)]">
            {matches.map((page, i) => (
              <li
                key={page.id}
                id={`${menuId}-${i}`}
                role="option"
                aria-selected={i === at}
                // Keeps the box focused; losing focus would close this list before the click lands.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(page.name)}
                className={cn("flex min-h-11 cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 text-sm", i === pick ? "bg-selected" : "hover:bg-hover")}
              >
                <TypeIcon type={page.type} own={world.categories} size={18} className="text-world/85" />
                <span className="font-medium">{page.name}</span>
                <span className="min-w-0 flex-1 truncate text-muted">{page.summary}</span>
              </li>
            ))}
            {matches.length === 0 && (
              <li className="px-2.5 py-2 text-sm text-muted">{open.typed.trim() ? `No page called ${open.typed.trim()} yet. Finish the link and you can make it later.` : "Type a page's name."}</li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
