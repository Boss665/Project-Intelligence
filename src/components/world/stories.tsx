"use client";

import { Check, ChevronDown, Pencil, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import useSWR, { useSWRConfig } from "swr";
import { Button, ErrorNote, LoadingRows, Page } from "@/components/ui/core";
import { Field, Input } from "@/components/ui/form";
import { Dialog } from "@/components/ui/overlay";
import { createStory, deleteStory, getStory, keys, listStories, renameStory } from "@/lib/api";
import { cn } from "@/lib/cn";
import { STORY_LIMITS, type Chapter, type Story, type StorySummary } from "@/lib/stories";
import type { World } from "@/lib/worlds";
import { forget } from "./autosave";
import { PartIcon } from "./icons";
import { problemOf, useDismiss, worldHref, type WorldTab } from "./use-world";

export const newStoryId = (prefix: "ch" | "sc") => `${prefix}_${crypto.randomUUID().slice(0, 12)}`;
export const wordsOf = (n: number) => `${n.toLocaleString("en-SG")} word${n === 1 ? "" : "s"}`;

/**
 * What the Storyboard and Write tabs share: finds the story to show (the one
 * in the address, or the last one worked on) and gives it to `children` with
 * the menu that switches between stories.
 */
export function WithStory({ world, storyId, tab, intro, children }: { world: World; storyId: string | null; tab: WorldTab; intro: { title: string; text: string }; children: (story: Story, menu: ReactNode) => ReactNode }) {
  const { data: stories, error } = useSWR(keys.stories(world.id), () => listStories(world.id));
  const id = stories && (stories.find((s) => s.id === storyId) ?? stories[0])?.id;
  const { data: story, error: storyError } = useSWR(id ? keys.story(world.id, id) : null, () => getStory(world.id, id!));
  const problem = error ?? storyError;

  if (stories?.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-5 py-14">
        <div className="flex w-full max-w-[520px] flex-col gap-6">
          <PartIcon part={tab === "write" ? "write" : "storyboard"} size={52} strokeWidth={1.2} className="text-world" />
          <div className="flex flex-col gap-2">
            <h1 className="font-display text-[30px] leading-[1.1] font-semibold text-balance sm:text-[34px]">{intro.title}</h1>
            <p className="max-w-[56ch] text-muted">{intro.text}</p>
          </div>
          <StoryTitle world={world} tab={tab} />
        </div>
      </div>
    );
  }
  if (!stories || !story) return <Page wide>{problem ? <ErrorNote>{problemOf(problem)}</ErrorNote> : <LoadingRows count={4} />}</Page>;
  return children(story, <StoryMenu world={world} story={story} stories={stories} tab={tab} />);
}

/** Names a new story, or renames one. */
function StoryTitle({ world, tab, story, onDone }: { world: World; tab: WorldTab; story?: Story; onDone?: () => void }) {
  const router = useRouter();
  const { mutate } = useSWRConfig();
  const [title, setTitle] = useState(story?.title ?? "");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setProblem("");
    try {
      const saved = story ? await renameStory(world.id, story.id, title) : await createStory(world.id, title);
      await mutate<Story>(keys.story(world.id, saved.id), (was) => (was ? { ...was, title: saved.title } : saved), { revalidate: false });
      await mutate(keys.stories(world.id));
      if (!story) router.push(worldHref(world.id, { tab, story: saved.id }));
      onDone?.();
    } catch (e) {
      setProblem(problemOf(e));
    }
    setBusy(false);
  }
  return (
    <form onSubmit={save} className="flex flex-col gap-4">
      <Field label="Title">
        <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={STORY_LIMITS.title} required placeholder="The Pilot's Daughter" />
      </Field>
      {problem && <ErrorNote>{problem}</ErrorNote>}
      <Button type="submit" variant="primary" disabled={busy || !title.trim()} className="self-start">
        {busy ? "Saving…" : story ? "Rename" : "Start this story"}
      </Button>
    </form>
  );
}

const itemClass = "flex min-h-11 w-full items-center gap-2.5 rounded-[10px] px-2.5 text-left text-sm text-ink/90 transition-colors duration-150 hover:bg-hover hover:text-ink";

function StoryMenu({ world, story, stories, tab }: { world: World; story: Story; stories: StorySummary[]; tab: WorldTab }) {
  const router = useRouter();
  const { mutate } = useSWRConfig();
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState<"" | "new" | "rename">("");
  const wrap = useRef<HTMLDivElement>(null);
  const menuId = useId();
  useDismiss(open, wrap, () => setOpen(false));

  async function remove() {
    setOpen(false);
    if (!window.confirm(`Delete ${story.title}, with its storyboard and everything written in it? This can't be undone.`)) return;
    try {
      await deleteStory(world.id, story.id);
      forget(`${world.id}/${story.id}`);
      router.replace(worldHref(world.id, { tab }));
      await mutate(keys.stories(world.id));
    } catch (e) {
      window.alert(problemOf(e));
    }
  }
  const show = (which: "new" | "rename") => {
    setOpen(false);
    setDialog(which);
  };

  return (
    <div ref={wrap} className="relative -ml-2.5 min-w-0">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((o) => !o)}
        className="flex min-h-11 max-w-full items-center gap-1.5 rounded-xl px-2.5 transition-colors duration-150 hover:bg-hover"
      >
        <span className="sr-only">Story: </span>
        <span className="truncate font-display text-[16px] font-semibold">{story.title}</span>
        <ChevronDown size={15} className={cn("shrink-0 text-muted transition-transform duration-150", open && "rotate-180")} aria-hidden="true" />
      </button>
      {open && (
        <div id={menuId} className="absolute top-[calc(100%+4px)] left-0 z-40 flex max-h-[60dvh] w-[300px] max-w-[calc(100vw-32px)] flex-col gap-0.5 overflow-y-auto rounded-[14px] border border-line-strong/50 bg-raised p-2 shadow-[0_12px_32px_oklch(0_0_0/0.5)]">
          {stories.map((s) => (
            <Link key={s.id} href={worldHref(world.id, { tab, story: s.id })} onClick={() => setOpen(false)} aria-current={s.id === story.id ? "true" : undefined} className={itemClass}>
              <span className="min-w-0 flex-1 truncate font-medium">{s.title}</span>
              <span className="text-xs text-muted tabular-nums">{wordsOf(s.words)}</span>
              <Check size={15} className={cn("shrink-0", s.id === story.id ? "text-accent" : "invisible")} aria-hidden="true" />
            </Link>
          ))}
          <span className="mx-2.5 my-1 border-t border-line" />
          {stories.length < STORY_LIMITS.stories && (
            <button type="button" onClick={() => show("new")} className={itemClass}>
              <Plus size={16} className="text-muted" aria-hidden="true" />
              New story
            </button>
          )}
          <button type="button" onClick={() => show("rename")} className={itemClass}>
            <Pencil size={16} className="text-muted" aria-hidden="true" />
            Rename this story
          </button>
          {world.owner === null && (
            <button type="button" onClick={remove} className={itemClass}>
              <Trash2 size={16} className="text-muted" aria-hidden="true" />
              Delete this story
            </button>
          )}
        </div>
      )}
      <Dialog open={dialog !== ""} onClose={() => setDialog("")} title={dialog === "rename" ? "Rename this story" : "New story"}>
        {/* Mounted fresh each time, so the box starts from the right title. */}
        {dialog && <StoryTitle world={world} tab={tab} story={dialog === "rename" ? story : undefined} onDone={() => setDialog("")} />}
      </Dialog>
    </div>
  );
}

/** A chapter's title, typed where it's shown. It wraps rather than hiding the end of a long one. */
export function ChapterTitle({ chapter, index, onChange, className }: { chapter: Pick<Chapter, "title">; index: number; onChange: (title: string) => void; className: string }) {
  return (
    <textarea
      aria-label={`Title of chapter ${index + 1}`}
      value={chapter.title}
      rows={1}
      placeholder={`Chapter ${index + 1}`}
      maxLength={STORY_LIMITS.title}
      onChange={(e) => onChange(e.target.value.replace(/\n/g, " "))}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          e.currentTarget.blur();
        }
      }}
      className={cn("auto-grow min-w-0 resize-none border-b border-transparent bg-transparent font-display leading-tight font-semibold transition-colors duration-150 placeholder:text-ink/80 hover:border-line-strong focus:border-line-focus", className)}
    />
  );
}
