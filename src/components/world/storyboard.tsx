"use client";

import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Plus, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useState, type DragEvent, type ReactNode } from "react";
import { Button, ButtonLink } from "@/components/ui/core";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { cn } from "@/lib/cn";
import { STORY_LIMITS, chapterName, type Chapter, type Scene, type Story } from "@/lib/stories";
import type { World, WorldEntry } from "@/lib/worlds";
import { boardStore, saveOpenText, useAutosave } from "./autosave";
import { PartIcon } from "./icons";
import { SaveNote, SaveProblem, ToolButton, UndoButtons } from "./save-bar";
import { SketchPad, SketchView } from "./sketch";
import { ChapterTitle, WithStory, newStoryId, wordsOf } from "./stories";
import { TypeIcon } from "./type-icon";
import { worldHref } from "./use-world";

/** Plans a story as scenes in chapters, each with a sketch, a note and the wiki pages in it. */
export function Storyboard({ world, storyId, sceneId }: { world: World; storyId: string | null; sceneId: string | null }) {
  return (
    <WithStory
      world={world}
      storyId={storyId}
      tab="storyboard"
      intro={{ title: "Plan a story in this world", text: "Sketch it scene by scene, note what happens, and tie each scene to the people and places in your wiki. Then write it, chapter by chapter, with the plan beside you." }}
    >
      {(story, menu) => <Board key={story.id} world={world} story={story} menu={menu} sceneId={sceneId} />}
    </WithStory>
  );
}

/** Where a scene being dragged would land. */
type Spot = { chapter: string; index: number };

function Board({ world, story, menu, sceneId }: { world: World; story: Story; menu: ReactNode; sceneId: string | null }) {
  const router = useRouter();
  const store = boardStore(world.id, story);
  const state = useAutosave(store);
  const board = state.value;
  const [dragged, setDragged] = useState<string | null>(null);
  const [spot, setSpot] = useState<Spot | null>(null);
  useEffect(() => store.adopt({ value: story.board, rev: story.boardRev }), [store, story]);
  useEffect(() => () => void store.save(), [store]);

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    // A text box undoes its own typing.
    if (!(event.ctrlKey || event.metaKey) || (event.target as HTMLElement).closest("input, textarea, select, dialog")) return;
    const key = event.key.toLowerCase();
    if (key !== "z" && key !== "y") return;
    event.preventDefault();
    if (key === "y" || event.shiftKey) store.redo();
    else store.undo();
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  const href = (scene?: string) => worldHref(world.id, { tab: "storyboard", story: story.id, scene });
  const setChapter = (id: string, change: Partial<Chapter>, group = "") => store.change(board.map((c) => (c.id === id ? { ...c, ...change } : c)), group);

  function addScene(chapter: Chapter) {
    const scene: Scene = { id: newStoryId("sc"), title: "", note: "", pages: [], sketch: [] };
    setChapter(chapter.id, { scenes: [...chapter.scenes, scene] });
    router.push(href(scene.id));
  }
  function moveScene(id: string, to: Spot) {
    const scene = board.flatMap((c) => c.scenes).find((s) => s.id === id);
    const from = board.find((c) => c.scenes.some((s) => s.id === id));
    if (!scene || !from) return;
    const target = board.find((c) => c.id === to.chapter);
    if (!target || (target !== from && target.scenes.length >= STORY_LIMITS.scenes)) return;
    const was = from.scenes.findIndex((s) => s.id === id);
    // Taking it out shifts the ones after it down by one.
    const index = target === from && was < to.index ? to.index - 1 : to.index;
    if (target === from && index === was) return;
    store.change(
      board.map((c) => {
        const left = c === from ? c.scenes.filter((s) => s.id !== id) : c.scenes;
        return c === target ? { ...c, scenes: left.toSpliced(index, 0, scene) } : c === from ? { ...c, scenes: left } : c;
      })
    );
  }
  function removeChapter(chapter: Chapter, index: number) {
    const words = story.wordsIn[chapter.id] ?? 0;
    const holds = [chapter.scenes.length > 0 && `${chapter.scenes.length} scene${chapter.scenes.length === 1 ? "" : "s"}`, words > 0 && wordsOf(words)].filter(Boolean).join(" and ");
    if (holds && !window.confirm(`Delete ${chapterName(chapter, index)}, with its ${holds}? Undo brings it back until you leave the site.`)) return;
    saveOpenText(world.id, story.id, chapter.id);
    store.change(board.filter((c) => c.id !== chapter.id));
  }

  const at = board.findIndex((c) => c.scenes.some((s) => s.id === sceneId));
  const bar = (
    <div className="sticky top-[105px] z-20 border-b border-line bg-canvas/85 backdrop-blur-md lg:top-[61px]">
      <div className="mx-auto flex w-full max-w-[1320px] items-center gap-2 px-4 py-1.5 sm:px-6">
        {menu}
        <span className="flex-1" />
        <SaveNote store={store} state={state} />
        <UndoButtons store={store} state={state} />
      </div>
      <SaveProblem store={store} state={state} what="storyboard" />
    </div>
  );

  if (at >= 0) {
    return (
      <>
        {bar}
        <SceneView
          key={sceneId}
          world={world}
          board={board}
          at={at}
          sceneId={sceneId!}
          href={href}
          onChange={(change, group) => setChapter(board[at].id, { scenes: board[at].scenes.map((s) => (s.id === sceneId ? { ...s, ...change } : s)) }, group && `${sceneId}/${group}`)}
          onMove={(to) => moveScene(sceneId!, to)}
          onRemove={() => {
            setChapter(board[at].id, { scenes: board[at].scenes.filter((s) => s.id !== sceneId) });
            router.push(href());
          }}
        />
      </>
    );
  }

  function onDrop(event: DragEvent) {
    event.preventDefault();
    if (dragged && spot) moveScene(dragged, spot);
    setDragged(null);
    setSpot(null);
  }

  return (
    <>
      {bar}
      <div className="mx-auto flex w-full max-w-[1320px] flex-col gap-12 px-4 pt-8 pb-24 sm:px-6">
        <h1 className="sr-only">Storyboard of {story.title}</h1>
        {board.map((chapter, c) => (
          <section
            key={chapter.id}
            aria-label={chapterName(chapter, c)}
            className="flex flex-col gap-4"
            onDragOver={(event) => {
              if (!dragged) return;
              event.preventDefault();
              // Over a card, the nearer side of it; anywhere else in the chapter, the end.
              const card = (event.target as HTMLElement).closest<HTMLElement>("[data-scene]");
              let index = chapter.scenes.length;
              if (card) {
                const box = card.getBoundingClientRect();
                index = Number(card.dataset.scene) + (event.clientX > box.left + box.width / 2 ? 1 : 0);
              }
              if (spot?.chapter !== chapter.id || spot.index !== index) setSpot({ chapter: chapter.id, index });
            }}
            onDrop={onDrop}
          >
            <header className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <div className="flex min-w-0 flex-[1_1_240px] items-baseline gap-3">
                <span className="font-display text-[22px] font-semibold text-world tabular-nums" aria-hidden="true">
                  {c + 1}
                </span>
                <ChapterTitle chapter={chapter} index={c} onChange={(title) => setChapter(chapter.id, { title }, `${chapter.id}/title`)} className="flex-1 py-1.5 text-[22px]" />
              </div>
              <div className="flex items-center">
                <ButtonLink size="sm" variant="quiet" href={worldHref(world.id, { tab: "write", story: story.id, chapter: chapter.id })}>
                  <PartIcon part="write" size={17} />
                  {story.wordsIn[chapter.id] ? wordsOf(story.wordsIn[chapter.id]) : "Write it"}
                </ButtonLink>
                <ToolButton label="Move this chapter earlier" icon={ArrowUp} onClick={() => store.change(swap(board, c, c - 1))} disabled={c === 0} />
                <ToolButton label="Move this chapter later" icon={ArrowDown} onClick={() => store.change(swap(board, c, c + 1))} disabled={c === board.length - 1} />
                <ToolButton label="Delete this chapter" icon={Trash2} onClick={() => removeChapter(chapter, c)} />
              </div>
            </header>
            <ol className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-x-4 gap-y-7 sm:grid-cols-[repeat(auto-fill,minmax(226px,1fr))] sm:gap-x-5">
              {chapter.scenes.map((scene, i) => (
                <li
                  key={scene.id}
                  data-scene={i}
                  draggable
                  onDragStart={(event) => {
                    event.dataTransfer.effectAllowed = "move";
                    event.dataTransfer.setData("text/plain", scene.title || `Scene ${i + 1}`);
                    setDragged(scene.id);
                  }}
                  onDragEnd={() => {
                    setDragged(null);
                    setSpot(null);
                  }}
                  className={cn("relative transition-opacity duration-150", dragged === scene.id && "opacity-40")}
                >
                  {spot?.chapter === chapter.id && spot.index === i && <Landing side="left" />}
                  {spot?.chapter === chapter.id && spot.index === chapter.scenes.length && i === chapter.scenes.length - 1 && <Landing side="right" />}
                  <SceneCard world={world} scene={scene} number={i + 1} href={href(scene.id)} />
                </li>
              ))}
              {chapter.scenes.length < STORY_LIMITS.scenes && (
                <li>
                  <button
                    type="button"
                    onClick={() => addScene(chapter)}
                    className={cn(
                      "flex aspect-video w-full items-center justify-center gap-2 rounded-xl border border-dashed text-[14.5px] transition-colors duration-150 hover:border-silver-dim hover:text-ink",
                      spot?.chapter === chapter.id && chapter.scenes.length === 0 ? "border-accent text-ink" : "border-line-strong/70 text-muted"
                    )}
                  >
                    <Plus size={17} aria-hidden="true" />
                    {chapter.scenes.length === 0 ? "First scene" : "Add a scene"}
                  </button>
                </li>
              )}
            </ol>
          </section>
        ))}
        <div className="flex flex-wrap gap-2 border-t border-line pt-7">
          {board.length < STORY_LIMITS.chapters && (
            <Button onClick={() => store.change([...board, { id: newStoryId("ch"), title: "", scenes: [] }])}>
              <Plus size={17} aria-hidden="true" />
              New chapter
            </Button>
          )}
          <ButtonLink variant="quiet" href={worldHref(world.id, { tab: "lightspeed", say: `Look at the storyboard of "${story.title}". What three scenes could come next, and what does each one set up?` })}>
            <PartIcon part="lightspeed" size={18} />
            Ask Lightspeed what comes next
          </ButtonLink>
        </div>
      </div>
    </>
  );
}

const swap = (board: Chapter[], a: number, b: number) => board.with(a, board[b]).with(b, board[a]);

/** The line that shows where a dragged scene will go. */
function Landing({ side }: { side: "left" | "right" }) {
  return <span aria-hidden="true" className={cn("pointer-events-none absolute inset-y-0 w-0.5 rounded-full bg-accent", side === "left" ? "-left-[9px] sm:-left-[11px]" : "-right-[9px] sm:-right-[11px]")} />;
}

const pagesOf = (world: World, scene: Scene) => scene.pages.flatMap((id): WorldEntry[] => world.entries.filter((e) => e.id === id));

function SceneCard({ world, scene, number, href }: { world: World; scene: Scene; number: number; href: string }) {
  const pages = pagesOf(world, scene);
  return (
    <Link href={href} draggable={false} className="group flex flex-col gap-2.5 rounded-xl">
      <SketchView strokes={scene.sketch} className="rounded-xl border border-line-strong/50 transition-colors duration-150 group-hover:border-silver-dim" />
      <span className="flex flex-col gap-1">
        <span className="flex items-baseline gap-2">
          <span className="text-[13px] text-muted tabular-nums">{number}</span>
          <span className={cn("min-w-0 flex-1 leading-snug font-medium break-words", !scene.title && "text-muted")}>{scene.title || "Untitled scene"}</span>
        </span>
        {scene.note && <span className="line-clamp-3 text-[14px] leading-snug text-muted">{scene.note}</span>}
        {pages.length > 0 && (
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-[13px] text-ink/85">
            {pages.slice(0, 3).map((p) => (
              <span key={p.id} className="flex min-w-0 items-center gap-1.5">
                <TypeIcon type={p.type} own={world.categories} size={15} className="text-world" />
                <span className="truncate">{p.name}</span>
              </span>
            ))}
            {pages.length > 3 && <span className="text-muted">{pages.length - 3} more</span>}
          </span>
        )}
      </span>
    </Link>
  );
}

const ADD_PAGE = "Add a page from the wiki";

/** One scene, open: its sketch, what happens, and who and where. */
function SceneView({
  world,
  board,
  at,
  sceneId,
  href,
  onChange,
  onMove,
  onRemove,
}: {
  world: World;
  board: Chapter[];
  /** Which chapter it's in. */
  at: number;
  sceneId: string;
  href: (scene?: string) => string;
  /** Changes in the same group, such as typing a title, undo together. */
  onChange: (change: Partial<Scene>, group?: string) => void;
  onMove: (to: Spot) => void;
  onRemove: () => void;
}) {
  const chapter = board[at];
  const index = chapter.scenes.findIndex((s) => s.id === sceneId);
  const scene = chapter.scenes[index];
  const all = board.flatMap((c) => c.scenes);
  const place = all.findIndex((s) => s.id === sceneId);
  const [before, after] = [all[place - 1], all[place + 1]];
  const pages = pagesOf(world, scene);
  const names = board.map((c, i) => `${i + 1}. ${chapterName(c, i)}`);

  return (
    <div className="mx-auto flex w-full max-w-[1320px] flex-col gap-5 px-4 pt-4 pb-24 sm:px-6">
      <div className="flex flex-wrap items-center gap-x-2">
        <ButtonLink size="sm" variant="quiet" href={href()} className="-ml-3">
          <ArrowLeft size={16} aria-hidden="true" />
          Storyboard
        </ButtonLink>
        <h1 className="min-w-0 flex-1 truncate text-[14px] text-muted">
          Scene {index + 1} of {chapter.scenes.length} in {chapterName(chapter, at)}
        </h1>
        <div className="flex">
          <StepLink label="Previous scene" href={before && href(before.id)} icon={<ArrowLeft size={17} aria-hidden="true" />} />
          <StepLink label="Next scene" href={after && href(after.id)} icon={<ArrowRight size={17} aria-hidden="true" />} />
        </div>
      </div>
      <div className="grid items-start gap-x-10 gap-y-7 lg:grid-cols-[minmax(0,1.6fr)_minmax(300px,1fr)]">
        <SketchPad strokes={scene.sketch} onChange={(sketch) => onChange({ sketch })} />
        <div className="flex flex-col gap-5">
          <Field label="Scene title">
            <Input value={scene.title} onChange={(e) => onChange({ title: e.target.value }, "title")} maxLength={STORY_LIMITS.title} placeholder="The ferry doesn't come" className="font-display text-lg font-semibold" />
          </Field>
          <Field label="What happens">
            <Textarea value={scene.note} onChange={(e) => onChange({ note: e.target.value }, "note")} maxLength={STORY_LIMITS.note} rows={6} className="auto-grow min-h-36 text-[15.5px]" placeholder="Who wants what, what gets in the way, and what has changed by the end." />
          </Field>
          <div className="flex flex-col gap-2">
            <h2 className="text-[13px] text-muted">Who and where</h2>
            {pages.length > 0 && (
              <ul className="divide-y divide-line border-y border-line">
                {pages.map((p) => (
                  <li key={p.id} className="flex items-center gap-2.5">
                    <TypeIcon type={p.type} own={world.categories} size={19} className="text-world" />
                    <Link href={worldHref(world.id, { page: p.id })} title={p.summary || undefined} className="flex min-h-11 min-w-0 flex-1 items-center underline decoration-transparent underline-offset-4 transition-colors duration-150 hover:decoration-world">
                      <span className="truncate">{p.name}</span>
                    </Link>
                    <button
                      type="button"
                      aria-label={`Take ${p.name} out of this scene`}
                      title="Take out"
                      onClick={() => onChange({ pages: scene.pages.filter((id) => id !== p.id) })}
                      className="flex size-11 shrink-0 items-center justify-center rounded-xl text-muted transition-colors duration-150 hover:bg-hover hover:text-ink"
                    >
                      <X size={16} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {scene.pages.length < STORY_LIMITS.pages && world.entries.length > pages.length && (
              <Select
                aria-label={ADD_PAGE}
                options={[ADD_PAGE, ...world.entries.filter((e) => !scene.pages.includes(e.id)).map((e) => e.name)]}
                value={ADD_PAGE}
                onChange={(e) => {
                  const page = world.entries.find((p) => p.name === e.target.value);
                  if (page) onChange({ pages: [...scene.pages, page.id] });
                }}
              />
            )}
          </div>
          <div className="flex flex-wrap items-end gap-1 border-t border-line pt-5">
            <Field label="Chapter" className="min-w-40 flex-1">
              <Select options={names} value={names[at]} onChange={(e) => onMove({ chapter: board[names.indexOf(e.target.value)].id, index: STORY_LIMITS.scenes })} />
            </Field>
            <ToolButton label="Move this scene earlier" icon={ArrowUp} onClick={() => onMove({ chapter: chapter.id, index: index - 1 })} disabled={index === 0} />
            <ToolButton label="Move this scene later" icon={ArrowDown} onClick={() => onMove({ chapter: chapter.id, index: index + 2 })} disabled={index === chapter.scenes.length - 1} />
            <ToolButton label="Delete this scene" icon={Trash2} onClick={onRemove} />
          </div>
        </div>
      </div>
    </div>
  );
}

function StepLink({ label, href, icon }: { label: string; href?: string; icon: ReactNode }) {
  return href ? (
    <ButtonLink variant="quiet" aria-label={label} title={label} href={href} className="size-11 px-0!">
      {icon}
    </ButtonLink>
  ) : (
    <span aria-hidden="true" className="flex size-11 items-center justify-center text-muted/40">
      {icon}
    </span>
  );
}
