"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState, type KeyboardEvent } from "react";
import { Button, ButtonLink, ErrorNote } from "@/components/ui/core";
import { Field, Input, Select } from "@/components/ui/form";
import { createCategory, deleteCategory, editCategory } from "@/lib/api";
import { cn } from "@/lib/cn";
import { ICON_IDS, WORLD_LIMITS, categoriesOf, typeOf, type Category, type EntryType, type World } from "@/lib/worlds";
import { WorldIcon } from "./icons";
import { TypeIcon } from "./type-icon";
import { problemOf, useWorld, worldHref } from "./use-world";
import { PageRow } from "./wiki";

/** "Spells" from "Spell", for the plural box until the person writes their own. */
const guessPlural = (label: string) => {
  const word = label.trim();
  if (!word || /s$/i.test(word)) return word;
  if (/[^aeiou]y$/i.test(word)) return `${word.slice(0, -1)}ies`;
  return /(x|z|ch|sh)$/i.test(word) ? `${word}es` : `${word}s`;
};

/**
 * Makes or edits one of a world's own categories. Not a <form>, because it
 * also opens inside the form for writing a page.
 */
export function CategoryForm({ world, category, onDone, onCancel }: { world: World; category?: Category; onDone: (category: Category) => void; onCancel: () => void }) {
  const { show } = useWorld(world.id);
  const [label, setLabel] = useState(category?.label ?? "");
  const [plural, setPlural] = useState<string | null>(category?.plural ?? null);
  const [icon, setIcon] = useState(category?.icon ?? ICON_IDS.find((i) => !world.categories.some((c) => c.icon === i)) ?? ICON_IDS[0]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const iconsId = useId();

  async function save() {
    if (busy || !label.trim()) return;
    setBusy(true);
    setProblem("");
    try {
      const input = { label, plural: plural ?? guessPlural(label), icon };
      const saved = category ? await editCategory(world.id, category.id, input) : await createCategory(world.id, input);
      await show({ categories: category ? world.categories.map((c) => (c.id === saved.id ? saved : c)) : [...world.categories, saved] });
      onDone(saved);
    } catch (e) {
      setProblem(problemOf(e));
      setBusy(false);
    }
  }
  function onKeyDown(event: KeyboardEvent) {
    if (event.key === "Enter") {
      event.preventDefault();
      void save();
    }
    if (event.key === "Escape") onCancel();
  }

  return (
    <div role="group" aria-label={category ? `Edit ${category.plural}` : "New category"} className="rise-in flex flex-col gap-4 rounded-xl border border-line-strong/50 bg-canvas/60 p-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Category name">
          <Input value={label} onChange={(e) => setLabel(e.target.value)} onKeyDown={onKeyDown} maxLength={WORLD_LIMITS.category} placeholder="Spell" autoFocus />
        </Field>
        <Field label="For more than one">
          <Input value={plural ?? guessPlural(label)} onChange={(e) => setPlural(e.target.value)} onKeyDown={onKeyDown} maxLength={WORLD_LIMITS.category} placeholder="Spells" />
        </Field>
      </div>
      <div className="flex flex-col gap-1.5">
        <span id={iconsId} className="text-[13px] text-muted">
          Icon
        </span>
        <div role="group" aria-labelledby={iconsId} className="-mx-1 grid grid-cols-[repeat(auto-fill,minmax(44px,1fr))] gap-0.5">
          {ICON_IDS.map((id) => (
            <button
              key={id}
              type="button"
              aria-label={id}
              title={id[0].toUpperCase() + id.slice(1)}
              aria-pressed={icon === id}
              onClick={() => setIcon(id)}
              className={cn(
                "flex h-11 items-center justify-center rounded-lg transition-colors duration-150",
                icon === id ? "bg-selected text-world shadow-[inset_0_0_0_1px_var(--color-line-focus)]" : "text-ink/75 hover:bg-hover hover:text-ink"
              )}
            >
              <WorldIcon name={id} size={23} />
            </button>
          ))}
        </div>
      </div>
      {problem && <ErrorNote>{problem}</ErrorNote>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button size="sm" onClick={onCancel}>
          Cancel
        </Button>
        <Button size="sm" variant="primary" onClick={save} disabled={busy || !label.trim()}>
          {busy ? "Saving…" : category ? "Save category" : "Add category"}
        </Button>
      </div>
    </div>
  );
}

/** Picks what kind of page this is, or makes a new kind. */
export function CategoryPicker({ world, value, onChange }: { world: World; value: EntryType; onChange: (type: EntryType) => void }) {
  const [adding, setAdding] = useState(false);
  const labelId = useId();
  const picked = typeOf(value, world.categories);
  return (
    <div className="flex flex-col gap-2">
      <span id={labelId} className="text-[13px] text-muted">
        Category
      </span>
      <div role="group" aria-labelledby={labelId} className="flex flex-wrap gap-1.5">
        {categoriesOf(world.categories).map((t) => (
          <button
            key={t.id}
            type="button"
            aria-pressed={t.id === value}
            onClick={() => onChange(t.id)}
            className={cn(
              "flex min-h-11 items-center gap-2 rounded-lg border pr-3.5 pl-2.5 text-[14px] font-medium transition-colors duration-150",
              t.id === value ? "border-line-focus bg-selected text-ink" : "border-line text-muted hover:border-line-strong hover:text-ink"
            )}
          >
            <TypeIcon type={t.id} own={world.categories} size={19} className={t.id === value ? "text-world" : undefined} />
            {t.label}
          </button>
        ))}
        {!adding && world.categories.length < WORLD_LIMITS.categories && (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="flex min-h-11 items-center gap-1.5 rounded-lg border border-dashed border-line-strong pr-3.5 pl-2.5 text-[14px] text-muted transition-colors duration-150 hover:border-silver-dim hover:text-ink"
          >
            <Plus size={16} aria-hidden="true" />
            New category
          </button>
        )}
      </div>
      {"hint" in picked && picked.hint && <span className="text-[13px] text-muted">{picked.hint}.</span>}
      {adding && (
        <CategoryForm
          world={world}
          onCancel={() => setAdding(false)}
          onDone={(made) => {
            setAdding(false);
            onChange(made.id);
          }}
        />
      )}
    </div>
  );
}

/** The wiki's contents: every category with how many pages it has. */
export function CategoryIndex({ world }: { world: World }) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  return (
    <section className="flex flex-col gap-3">
      <div className="flex min-h-11 items-center justify-between gap-3">
        <h2 className="font-display text-lg font-semibold">Categories</h2>
        {!adding && world.categories.length < WORLD_LIMITS.categories && (
          <Button size="sm" variant="quiet" className="-mr-3" onClick={() => setAdding(true)}>
            <Plus size={15} aria-hidden="true" />
            New category
          </Button>
        )}
      </div>
      {adding && <CategoryForm world={world} onCancel={() => setAdding(false)} onDone={(made) => router.push(worldHref(world.id, { category: made.id }))} />}
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(168px,1fr))] gap-x-6 border-t border-line max-sm:grid-cols-2 max-sm:gap-x-4">
        {categoriesOf(world.categories).map((t) => {
          const count = world.entries.filter((e) => e.type === t.id).length;
          return (
            <li key={t.id} className="border-b border-line">
              <Link href={worldHref(world.id, { category: t.id })} className="group flex min-h-13 items-center gap-3 transition-colors duration-150">
                <TypeIcon type={t.id} own={world.categories} size={22} className={cn("transition-colors duration-150", count ? "text-world" : "text-silver-dim group-hover:text-world")} />
                <span className="min-w-0 flex-1 truncate text-[15px] font-medium underline decoration-transparent underline-offset-4 transition-colors duration-150 group-hover:decoration-world">{t.plural}</span>
                <span className="text-[13.5px] text-muted tabular-nums">{count}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** One category: its pages, and for the person's own ones, renaming and deleting. */
export function CategoryPage({ world, id }: { world: World; id: EntryType }) {
  const [mode, setMode] = useState<"" | "edit" | "delete">("");
  const kind = typeOf(id, world.categories);
  const own = world.categories.find((c) => c.id === id);
  const pages = world.entries.filter((e) => e.type === id);

  return (
    <div className="flex max-w-[820px] flex-col gap-7">
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <h1 className="flex min-w-0 items-center gap-3.5 font-display text-[32px] leading-tight font-semibold sm:text-[36px]">
          <TypeIcon type={id} own={world.categories} size={36} className="text-world" />
          <span className="min-w-0 break-words">{kind.plural}</span>
        </h1>
        <div className="flex gap-2">
          {own && !mode && (
            <Button size="sm" onClick={() => setMode("edit")}>
              <Pencil size={15} aria-hidden="true" />
              Edit category
            </Button>
          )}
          <ButtonLink size="sm" variant="primary" href={worldHref(world.id, { page: "new", type: id })}>
            <Plus size={16} aria-hidden="true" />
            New {kind.label.toLowerCase()}
          </ButtonLink>
        </div>
      </header>
      {own && mode === "edit" && (
        <div className="flex flex-col gap-2">
          <CategoryForm world={world} category={own} onDone={() => setMode("")} onCancel={() => setMode("")} />
          <Button size="sm" variant="quiet" className="self-start text-muted" onClick={() => setMode("delete")}>
            <Trash2 size={15} aria-hidden="true" />
            Delete this category
          </Button>
        </div>
      )}
      {own && mode === "delete" && <DeleteCategory world={world} category={own} pages={pages.length} onCancel={() => setMode("")} />}
      {pages.length > 0 ? (
        <ul className="divide-y divide-line border-y border-line">
          {pages.map((e) => (
            <li key={e.id}>
              <PageRow world={world} entry={e} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="max-w-[60ch] text-muted">
          {"hint" in kind && kind.hint ? `${kind.hint}. ` : ""}No pages here yet.
        </p>
      )}
    </div>
  );
}

function DeleteCategory({ world, category, pages, onCancel }: { world: World; category: Category; pages: number; onCancel: () => void }) {
  const router = useRouter();
  const { show, reload } = useWorld(world.id);
  const others = categoriesOf(world.categories.filter((c) => c.id !== category.id));
  const [moveTo, setMoveTo] = useState(others[0]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  async function remove() {
    setBusy(true);
    setProblem("");
    try {
      await deleteCategory(world.id, category.id, moveTo.id);
      router.replace(worldHref(world.id, pages ? { category: moveTo.id } : {}));
      await show({
        categories: world.categories.filter((c) => c.id !== category.id),
        entries: world.entries.map((e) => (e.type === category.id ? { ...e, type: moveTo.id } : e)),
      });
      void reload();
    } catch (e) {
      setProblem(problemOf(e));
      setBusy(false);
    }
  }
  return (
    <div className="flex flex-col gap-4 rounded-xl border border-line-strong/50 bg-canvas/60 p-4">
      <p>
        {pages
          ? `Delete the category ${category.plural}? Its ${pages === 1 ? "page is" : `${pages} pages are`} kept and moved to another category.`
          : `Delete the category ${category.plural}? It has no pages.`}
      </p>
      {pages > 0 && (
        <Field label="Move its pages to" className="max-w-64">
          <Select options={others.map((t) => t.plural)} value={moveTo.plural} onChange={(e) => setMoveTo(others.find((t) => t.plural === e.target.value) ?? others[0])} />
        </Field>
      )}
      {problem && <ErrorNote>{problem}</ErrorNote>}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="danger" onClick={remove} disabled={busy}>
          {busy ? "Deleting…" : "Delete category"}
        </Button>
        <Button size="sm" onClick={onCancel}>
          Keep it
        </Button>
      </div>
    </div>
  );
}
