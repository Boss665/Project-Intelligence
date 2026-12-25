"use client";

import { Check, Copy, PanelRight, Plus, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode, type RefObject } from "react";
import useSWR, { useSWRConfig } from "swr";
import { Button, ButtonLink, ErrorNote, LoadingRows } from "@/components/ui/core";
import { Field, Input, Select, SwitchRow } from "@/components/ui/form";
import { getChapter, helpWrite, keys } from "@/lib/api";
import { cn } from "@/lib/cn";
import { knownWords, wordsIn } from "@/lib/spelling";
import { STORY_LIMITS, chapterName, countWords, type Chapter, type ChapterText, type HelpAction, type Story } from "@/lib/stories";
import type { World } from "@/lib/worlds";
import { boardStore, textStore, useAutosave, type Autosave, type AutosaveState } from "./autosave";
import { Dictionary, useDictionary } from "./dictionary";
import { Editor, typeOver, type Range } from "./editor";
import { LightspeedMark } from "./icons";
import { SaveNote, SaveProblem } from "./save-bar";
import { SketchView } from "./sketch";
import { useSpelling } from "./spelling/speller";
import { ChapterTitle, WithStory, newStoryId, wordsOf } from "./stories";
import { TypeIcon } from "./type-icon";
import { problemOf, worldHref } from "./use-world";
import { WikiText } from "./wiki";

/** Writes a story chapter by chapter, with its scenes, a spell checker, a dictionary and Lightspeed beside it. */
export function Write({ world, storyId, chapterId }: { world: World; storyId: string | null; chapterId: string | null }) {
  return (
    <WithStory
      world={world}
      storyId={storyId}
      tab="write"
      intro={{ title: "Write a story in this world", text: "A quiet page for each chapter, with your scenes and wiki beside it. The spell checker already knows every name in this world, and you can teach it the rest." }}
    >
      {(story, menu) => <Desk key={story.id} world={world} story={story} menu={menu} chapterId={chapterId} />}
    </WithStory>
  );
}

/** One story: its chapters, and the one being written. */
function Desk({ world, story, menu, chapterId }: { world: World; story: Story; menu: ReactNode; chapterId: string | null }) {
  const router = useRouter();
  const board = boardStore(world.id, story);
  const boardState = useAutosave(board);
  const chapters = boardState.value;
  useEffect(() => board.adopt({ value: story.board, rev: story.boardRev }), [board, story]);
  const index = Math.max(0, chapters.findIndex((c) => c.id === chapterId));
  const chapter = chapters[index] as Chapter | undefined;
  const { data: loaded, error } = useSWR(chapter ? keys.chapter(world.id, story.id, chapter.id) : null, async () => {
    // A chapter just made has to reach the server before its text can.
    await board.flush();
    return getChapter(world.id, story.id, chapter!.id);
  });

  const href = (id: string) => worldHref(world.id, { tab: "write", story: story.id, chapter: id });
  const full = chapters.length >= STORY_LIMITS.chapters;
  function addChapter() {
    const made: Chapter = { id: newStoryId("ch"), title: "", scenes: [] };
    board.change([...chapters, made]);
    void board.save();
    router.push(href(made.id));
  }
  const names = chapters.map((c, i) => `${i + 1}. ${chapterName(c, i)}`);
  const total = Object.entries(story.wordsIn).reduce((n, [id, words]) => n + (chapters.some((c) => c.id === id) ? words : 0), 0);

  if (!chapter) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-4 px-5 py-14 text-center">
        {menu}
        <p className="text-muted">This story has no chapters yet.</p>
        <Button variant="primary" onClick={addChapter}>
          <Plus size={17} aria-hidden="true" />
          New chapter
        </Button>
      </div>
    );
  }
  const picker = (
    <div className="flex items-center gap-1 max-sm:order-last max-sm:w-full lg:hidden">
      <Select aria-label="Chapter" options={names} value={names[index]} onChange={(e) => router.push(href(chapters[names.indexOf(e.target.value)].id))} className="sm:max-w-60" />
      {!full && (
        <Button variant="quiet" aria-label="New chapter" title="New chapter" onClick={addChapter} className="px-3!">
          <Plus size={17} aria-hidden="true" />
        </Button>
      )}
    </div>
  );
  const list = (
    <nav aria-label="Chapters" className="sticky top-[118px] hidden max-h-[calc(100dvh-118px)] w-56 shrink-0 flex-col gap-3 overflow-y-auto pt-8 pb-8 lg:flex">
      <ol className="flex flex-col gap-0.5">
        {chapters.map((c, i) => (
          <li key={c.id}>
            <Link
              href={href(c.id)}
              aria-current={i === index ? "page" : undefined}
              className={cn("flex min-h-10 items-baseline gap-2.5 rounded-lg px-2.5 py-2 text-[14.5px] leading-snug transition-colors duration-150", i === index ? "bg-selected font-semibold text-ink" : "text-ink/85 hover:bg-hover hover:text-ink")}
            >
              <span className="w-4 shrink-0 text-right text-[13px] font-normal text-muted tabular-nums">{i + 1}</span>
              <span className="min-w-0 flex-1 break-words">{chapterName(c, i)}</span>
              {story.wordsIn[c.id] > 0 && <span className="text-xs font-normal text-muted tabular-nums">{story.wordsIn[c.id].toLocaleString("en-SG")}</span>}
            </Link>
          </li>
        ))}
      </ol>
      {!full && (
        <Button size="sm" variant="quiet" className="self-start text-muted" onClick={addChapter}>
          <Plus size={15} aria-hidden="true" />
          New chapter
        </Button>
      )}
      <p className="border-t border-line px-2.5 pt-3 text-[13px] text-muted">{wordsOf(total)} in this story</p>
    </nav>
  );

  if (!loaded) {
    return (
      <div className="mx-auto w-full max-w-[1320px] px-4 pt-4 sm:px-6">
        <div className="flex flex-wrap items-center gap-2">
          {menu}
          {picker}
        </div>
        <SaveProblem store={board} state={boardState} what="storyboard" />
        <div className="mx-auto max-w-[70ch] pt-10">{error ? <ErrorNote>{problemOf(error)}</ErrorNote> : <LoadingRows count={3} />}</div>
      </div>
    );
  }
  return <ChapterDesk key={chapter.id} world={world} story={story} board={board} boardState={boardState} chapter={chapter} index={index} loaded={loaded} menu={menu} picker={picker} list={list} />;
}

const PANELS = [
  { id: "scenes", label: "Scenes" },
  { id: "spelling", label: "Spelling" },
  { id: "words", label: "Dictionary" },
  { id: "lightspeed", label: "Lightspeed" },
] as const;
type PanelId = (typeof PANELS)[number]["id"];

/** Something Lightspeed wrote for this chapter, with the passage it was about. */
interface Help {
  action: HelpAction;
  text: string;
  about: string;
  range: Range;
}

function ChapterDesk({
  world,
  story,
  board,
  boardState,
  chapter,
  index,
  loaded,
  menu,
  picker,
  list,
}: {
  world: World;
  story: Story;
  /** The storyboard, which holds the chapters' titles. */
  board: Autosave<Chapter[]>;
  boardState: AutosaveState<Chapter[]>;
  chapter: Chapter;
  index: number;
  loaded: ChapterText;
  menu: ReactNode;
  picker: ReactNode;
  list: ReactNode;
}) {
  const store = textStore(world.id, story.id, chapter.id, loaded);
  const state = useAutosave(store);
  const text = state.value;
  const boxRef = useRef<HTMLTextAreaElement>(null);
  const [range, setRange] = useState<Range>({ start: 0, end: 0 });
  const [panel, setPanel] = useState<PanelId>("scenes");
  /** On a narrow screen the panel is a sheet that opens over the page. */
  const [sheet, setSheet] = useState(false);
  const [help, setHelp] = useState<Help | null>(null);
  const dictionary = useDictionary();
  const known = useMemo(() => knownWords([world.name, ...world.entries.map((e) => e.name), ...(dictionary.words ?? []).map((w) => w.word)]), [world, dictionary.words]);
  const spelling = useSpelling(text, known);
  useEffect(() => store.adopt({ value: loaded.text, rev: loaded.rev }), [store, loaded]);
  useEffect(() => () => void store.save(), [store]);

  const over = text.length - STORY_LIMITS.text;
  const title = chapterName(chapter, index);

  return (
    <>
      <div className="sticky top-[105px] z-20 border-b border-line bg-canvas/85 backdrop-blur-md lg:top-[61px]">
        <div className="mx-auto flex w-full max-w-[1320px] flex-wrap items-center gap-2 px-4 py-1.5 sm:flex-nowrap sm:px-6">
          {menu}
          {picker}
          <span className="flex-1" />
          <span className="text-[13px] whitespace-nowrap text-muted tabular-nums max-sm:hidden">{wordsOf(countWords(text))}</span>
          <span aria-hidden="true" className="text-muted max-sm:hidden">
            ·
          </span>
          {state.status === "saved" ? <SaveNote store={board} state={boardState} /> : <SaveNote store={store} state={state} />}
          <Button variant="quiet" aria-expanded={sheet} aria-label="Scenes, spelling, dictionary and Lightspeed" title="Scenes, spelling, dictionary and Lightspeed" onClick={() => setSheet(true)} className="px-3! xl:hidden">
            <PanelRight size={18} aria-hidden="true" />
          </Button>
        </div>
        <SaveProblem store={store} state={state} what="chapter" />
        <SaveProblem store={board} state={boardState} what="storyboard" />
      </div>
      <div className="mx-auto flex w-full max-w-[1320px] flex-1 items-start gap-8 px-4 sm:px-6 xl:gap-10">
        {list}
        <div className="mx-auto flex w-full max-w-[68ch] min-w-0 flex-col gap-5 pt-9 text-[19px]">
          <h1 className="sr-only">
            {title}, {story.title}
          </h1>
          <ChapterTitle
            chapter={chapter}
            index={index}
            onChange={(title) => board.change(board.snapshot().value.map((c) => (c.id === chapter.id ? { ...c, title } : c)), `${chapter.id}/title`)}
            className="w-full text-[28px] sm:text-[32px]"
          />
          {over > 0 && <ErrorNote>This chapter is {over.toLocaleString("en-SG")} characters over the most one can hold, so it isn&apos;t being saved. Move the rest to a new chapter.</ErrorNote>}
          <Editor boxRef={boxRef} label={`Text of ${title}`} value={text} onChange={(next) => store.type(next)} onSelect={setRange} isWrong={spelling.isWrong} onLearn={dictionary.add} />
        </div>
        {/* Beside the page on a wide screen; otherwise a sheet that comes up from the bottom. */}
        {sheet && <div aria-hidden="true" onClick={() => setSheet(false)} className="fixed inset-0 z-40 bg-canvas/60 xl:hidden" />}
        <aside
          aria-label="Beside the chapter"
          onKeyDown={(e) => e.key === "Escape" && setSheet(false)}
          className={cn(
            "flex-col gap-5 max-xl:fixed max-xl:inset-x-0 max-xl:bottom-0 max-xl:z-50 max-xl:mx-auto max-xl:max-h-[72dvh] max-xl:max-w-[640px] max-xl:overflow-y-auto max-xl:rounded-t-2xl max-xl:border max-xl:border-line-strong/50 max-xl:bg-panel max-xl:px-5 max-xl:pt-2 max-xl:pb-8 max-xl:shadow-[0_-12px_40px_oklch(0_0_0/0.5)]",
            "xl:sticky xl:top-[118px] xl:flex xl:max-h-[calc(100dvh-118px)] xl:w-[320px] xl:shrink-0 xl:overflow-y-auto xl:pt-7 xl:pr-1 xl:pb-8",
            sheet ? "flex" : "hidden"
          )}
        >
          <div className="flex items-center border-b border-line">
            <div role="group" aria-label="Show beside the chapter" className="flex min-w-0 flex-1 justify-between overflow-x-auto [scrollbar-width:none]">
              {PANELS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={panel === p.id}
                  onClick={() => setPanel(p.id)}
                  className={cn(
                    "relative min-h-11 px-1.5 text-[14px] whitespace-nowrap transition-colors duration-150",
                    panel === p.id ? "font-semibold text-ink after:absolute after:inset-x-1.5 after:bottom-0 after:h-0.5 after:rounded-full after:bg-accent" : "text-muted hover:text-ink"
                  )}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <button type="button" aria-label="Close" onClick={() => setSheet(false)} className="ml-2 flex size-11 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-hover hover:text-ink xl:hidden">
              <X size={18} aria-hidden="true" />
            </button>
          </div>
          {panel === "scenes" && <Scenes world={world} story={story} chapter={chapter} />}
          {panel === "spelling" && <Spelling text={text} spelling={spelling} boxRef={boxRef} onGo={() => setSheet(false)} onLearn={dictionary.add} />}
          {panel === "words" && <Dictionary />}
          {panel === "lightspeed" && (
            <Helper
              world={world}
              store={store}
              ask={(input) => helpWrite(world.id, story.id, chapter.id, input)}
              range={range}
              help={help}
              onHelp={setHelp}
              boxRef={boxRef}
              onUse={() => setSheet(false)}
            />
          )}
        </aside>
      </div>
    </>
  );
}

/** The chapter's scenes from the storyboard, to write from. */
function Scenes({ world, story, chapter }: { world: World; story: Story; chapter: Chapter }) {
  const board = worldHref(world.id, { tab: "storyboard", story: story.id });
  if (chapter.scenes.length === 0) {
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="text-[14px] text-muted">Nothing is planned for this chapter. Scenes you add to it on the storyboard show here while you write.</p>
        <ButtonLink size="sm" href={board}>
          Open the storyboard
        </ButtonLink>
      </div>
    );
  }
  return (
    <ol className="flex flex-col gap-6">
      {chapter.scenes.map((scene, i) => (
        <li key={scene.id} className="flex flex-col gap-2">
          {scene.sketch.length > 0 && <SketchView strokes={scene.sketch} className="rounded-xl border border-line-strong/50" />}
          <Link href={worldHref(world.id, { tab: "storyboard", story: story.id, scene: scene.id })} className="flex items-baseline gap-2 font-medium underline decoration-transparent underline-offset-4 transition-colors duration-150 hover:decoration-world">
            <span className="text-[13px] font-normal text-muted tabular-nums">{i + 1}</span>
            {scene.title || "Untitled scene"}
          </Link>
          {scene.note && <p className="text-[14.5px] leading-relaxed whitespace-pre-wrap text-ink/85">{scene.note}</p>}
          {scene.pages.length > 0 && (
            <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[14px]">
              {world.entries
                .filter((e) => scene.pages.includes(e.id))
                .map((e) => (
                  <li key={e.id}>
                    <Link href={worldHref(world.id, { page: e.id })} title={e.summary || undefined} className="flex min-h-9 items-center gap-1.5 underline decoration-transparent underline-offset-4 transition-colors duration-150 hover:decoration-world">
                      <TypeIcon type={e.type} own={world.categories} size={16} className="text-world" />
                      {e.name}
                    </Link>
                  </li>
                ))}
            </ul>
          )}
        </li>
      ))}
    </ol>
  );
}

/** Every misspelt word in the chapter, to go through one by one. */
function Spelling({
  text,
  spelling,
  boxRef,
  onGo,
  onLearn,
}: {
  text: string;
  spelling: ReturnType<typeof useSpelling>;
  boxRef: RefObject<HTMLTextAreaElement | null>;
  /** A word was picked out in the text. */
  onGo: () => void;
  onLearn: (word: string) => Promise<void>;
}) {
  const { on, state, isWrong, turn } = spelling;
  const [problem, setProblem] = useState("");
  const wrong = useMemo(() => {
    const found = new Map<string, Range[]>();
    if (on) for (const w of wordsIn(text)) {
      if (!isWrong(w.word)) continue;
      const ranges = found.get(w.word);
      if (ranges) ranges.push({ start: w.start, end: w.end });
      else found.set(w.word, [{ start: w.start, end: w.end }]);
    }
    return [...found];
  }, [text, on, isWrong]);

  /** Selects the word in the text: the next one after the cursor, so pressing again goes through them all. */
  function go(ranges: Range[]) {
    const box = boxRef.current;
    if (!box) return;
    const next = ranges.find((r) => r.start > box.selectionStart) ?? ranges[0];
    onGo();
    // Focusing with the cursor there first makes the browser scroll to it.
    box.setSelectionRange(next.start, next.start);
    box.blur();
    box.focus();
    box.setSelectionRange(next.start, next.end);
  }

  return (
    <div className="flex flex-col gap-4">
      <SwitchRow title="Check spelling" description="British English. Names in this world and words in your dictionary are always right." checked={on} onChange={turn} />
      {problem && <ErrorNote>{problem}</ErrorNote>}
      {on && state === "failed" && <ErrorNote>The spell checker didn&apos;t load. Reload the page to try again.</ErrorNote>}
      {on && state !== "failed" && (
        <p role="status" className="text-[14px] text-muted">
          {state === "loading" ? "Loading the dictionary…" : wrong.length === 0 ? "Nothing misspelt in this chapter." : `${wrong.length} word${wrong.length === 1 ? "" : "s"} to look at. Press one to find it in the text.`}
        </p>
      )}
      {wrong.length > 0 && (
        <ul className="divide-y divide-line border-y border-line">
          {wrong.map(([word, ranges]) => (
            <li key={word} className="flex items-center">
              <button type="button" onClick={() => go(ranges)} className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-left transition-colors duration-150 hover:text-ink">
                <span className="truncate font-prose text-[16px] underline decoration-danger decoration-wavy decoration-1 underline-offset-4">{word}</span>
                {ranges.length > 1 && <span className="text-xs text-muted tabular-nums">{ranges.length} times</span>}
              </button>
              <Button size="sm" variant="quiet" className="-mr-3 text-muted" onClick={() => onLearn(word).then(() => setProblem(""), (e) => setProblem(problemOf(e)))}>
                It&apos;s right
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const ACTIONS: ReadonlyArray<{ id: HelpAction; label: string; hint: string }> = [
  { id: "ideas", label: "What could happen next?", hint: "Three ways to go on" },
  { id: "continue", label: "Carry on from here", hint: "The next couple of paragraphs, in your voice" },
  { id: "rewrite", label: "Rewrite what I've selected", hint: "Select a passage in the text first" },
  { id: "check", label: "Check it against the world", hint: "Names, dates and rules that don't fit" },
];

/** Asks Lightspeed about the chapter. What it writes goes into the text only when the person puts it there. */
function Helper({
  world,
  store,
  ask,
  range: picked,
  help,
  onHelp,
  boxRef,
  onUse,
}: {
  world: World;
  store: Autosave<string>;
  ask: (input: { action: HelpAction; selection?: string; request?: string }) => Promise<{ text: string }>;
  range: Range;
  help: Help | null;
  onHelp: (help: Help | null) => void;
  boxRef: RefObject<HTMLTextAreaElement | null>;
  onUse: () => void;
}) {
  const { mutate } = useSWRConfig();
  const { value: text } = useAutosave(store);
  const [busy, setBusy] = useState<HelpAction | null>(null);
  const [request, setRequest] = useState("");
  const [problem, setProblem] = useState("");
  const [copied, setCopied] = useState(false);
  // Without the spaces and line breaks around it, so a rewrite doesn't swallow them.
  const chosen = text.slice(picked.start, picked.end);
  const selection = chosen.trim();
  const start = picked.start + (chosen.length - chosen.trimStart().length);
  const range: Range = { start, end: start + selection.length };
  const tooLong = selection.length > STORY_LIMITS.selection;

  async function run(action: HelpAction, words = "") {
    setBusy(action);
    setProblem("");
    try {
      // Lightspeed reads what's saved, so everything is saved first.
      await store.flush();
      const about = action === "rewrite" || action === "ask" ? selection : "";
      const { text: reply } = await ask({ action, selection: about || undefined, request: words || undefined });
      onHelp({ action, text: reply, about, range });
      setCopied(false);
      setRequest("");
    } catch (e) {
      setProblem(problemOf(e));
    }
    setBusy(null);
    void mutate(keys.myUsage);
  }
  function onAsk(event: FormEvent) {
    event.preventDefault();
    if (request.trim()) void run("ask", request.trim());
  }

  const stillThere = help !== null && help.about !== "" && text.slice(help.range.start, help.range.end) === help.about;
  function use() {
    const box = boxRef.current;
    if (!box || !help) return;
    onUse();
    if (help.action === "rewrite") typeOver(box, help.range, help.text, true);
    else {
      const end = text.trimEnd().length;
      typeOver(box, { start: end, end: text.length }, `${end > 0 ? "\n\n" : ""}${help.text}`);
    }
    onHelp(null);
  }

  return (
    <div className="flex flex-col gap-5" aria-live="polite">
      {help ? (
        <section aria-label="Lightspeed's reply" className="flex flex-col gap-4">
          <div className="flex items-center gap-2.5">
            <LightspeedMark className="size-7" />
            <h2 className="min-w-0 flex-1 text-[14px] text-muted">{help.action === "ask" ? "About your question" : ACTIONS.find((a) => a.id === help.action)?.label}</h2>
          </div>
          {help.action === "continue" || help.action === "rewrite" ? (
            <p className="font-prose text-[16.5px] leading-relaxed whitespace-pre-wrap">{help.text}</p>
          ) : (
            <div className="text-[15px] leading-relaxed">
              <WikiText world={world}>{help.text}</WikiText>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {help.action === "continue" && (
              <Button size="sm" variant="primary" onClick={use}>
                Add to the end
              </Button>
            )}
            {help.action === "rewrite" && (
              <Button size="sm" variant="primary" onClick={use} disabled={!stillThere} title={stillThere ? undefined : "That passage has changed since you asked"}>
                Replace the passage
              </Button>
            )}
            <Button
              size="sm"
              onClick={() =>
                navigator.clipboard.writeText(help.text).then(
                  () => setCopied(true),
                  () => setProblem("Your browser didn't allow copying. Select the text and copy it yourself.")
                )
              }
            >
              {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
              {copied ? "Copied" : "Copy"}
            </Button>
            <Button size="sm" variant="quiet" onClick={() => onHelp(null)}>
              Dismiss
            </Button>
          </div>
        </section>
      ) : busy ? (
        <div className="flex items-center gap-3 text-[14.5px] text-muted">
          <LightspeedMark className="size-8" />
          <span className="flex items-center gap-1.5" aria-hidden="true">
            <span className="typing-dot size-1.5 rounded-full bg-accent" />
            <span className="typing-dot size-1.5 rounded-full bg-accent [animation-delay:140ms]" />
            <span className="typing-dot size-1.5 rounded-full bg-accent [animation-delay:280ms]" />
          </span>
          Reading your world and this chapter
        </div>
      ) : (
        <ul className="divide-y divide-line border-y border-line">
          {ACTIONS.map((a) => (
            <li key={a.id}>
              <button
                type="button"
                disabled={a.id === "rewrite" && (!selection || tooLong)}
                onClick={() => void run(a.id)}
                className="flex min-h-14 w-full flex-col justify-center py-2.5 text-left transition-colors duration-150 enabled:hover:bg-hover/50 disabled:cursor-not-allowed disabled:text-muted"
              >
                <span className="text-[15px] font-medium">{a.label}</span>
                <span className="text-[13.5px] text-muted">{a.id !== "rewrite" || !selection ? a.hint : tooLong ? `Select a shorter passage, up to ${STORY_LIMITS.selection.toLocaleString("en-SG")} characters` : `${wordsOf(countWords(selection))} selected`}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {problem && <ErrorNote>{problem}</ErrorNote>}
      <form onSubmit={onAsk} className="flex flex-col gap-2.5">
        <Field label={selection ? "Ask about the passage you selected" : "Ask about this chapter"}>
          <Input value={request} onChange={(e) => setRequest(e.target.value)} maxLength={2000} placeholder="Would she really say that?" disabled={busy !== null} />
        </Field>
        <Button size="sm" type="submit" className="self-start" disabled={busy !== null || !request.trim()}>
          Ask Lightspeed
        </Button>
      </form>
    </div>
  );
}
