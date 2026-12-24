"use client";

import { memo, useEffect, useEffectEvent, useRef, useState, type RefObject } from "react";
import { wordsIn } from "@/lib/spelling";
import { suggestionsFor } from "./spelling/speller";
import { problemOf, useDismiss } from "./use-world";

/** Part of the text: where it starts and ends. */
export interface Range {
  start: number;
  end: number;
}

/**
 * Replaces part of a text box the way typing does, so the browser's own undo
 * still works. `select` leaves the new text selected.
 */
export function typeOver(box: HTMLTextAreaElement, { start, end }: Range, text: string, select = false) {
  box.focus();
  box.setSelectionRange(start, end);
  if (!document.execCommand(text ? "insertText" : "delete", false, text)) {
    box.setRangeText(text, start, end, "end");
    box.dispatchEvent(new Event("input", { bubbles: true }));
  }
  if (select) box.setSelectionRange(start, start + text.length);
}

/** One paragraph of the layer under the text box: invisible text with a wavy line under each misspelt word. */
const Paragraph = memo(function Paragraph({ text, caret, isWrong }: { text: string; /** Where the cursor is, if it's in here: the word being typed isn't marked yet. */ caret: number; isWrong: (word: string) => boolean }) {
  const parts: React.ReactNode[] = [];
  let at = 0;
  for (const { word, start, end } of wordsIn(text)) {
    if (end === caret || !isWrong(word)) continue;
    parts.push(text.slice(at, start));
    parts.push(
      <span key={start} data-at={start} className="underline decoration-danger decoration-wavy decoration-1 underline-offset-[5px]">
        {word}
      </span>
    );
    at = end;
  }
  parts.push(text.slice(at));
  // The zero-width space keeps an empty paragraph a line tall.
  return <div>{text ? parts : "\u200b"}</div>;
});

function startsOf(paragraphs: string[]) {
  const starts: number[] = [];
  let at = 0;
  for (const p of paragraphs) {
    starts.push(at);
    at += p.length + 1;
  }
  return starts;
}

const LAYER = "font-prose text-[18px] leading-[1.78] tracking-normal whitespace-pre-wrap [overflow-wrap:break-word] sm:text-[19px]";

/**
 * Where a chapter is written: a plain text box as tall as its text, over a
 * copy of the same text that carries the spelling marks. Pressing a marked
 * word offers corrections.
 */
export function Editor({
  boxRef,
  value,
  onChange,
  onSelect,
  isWrong,
  onLearn,
  label,
}: {
  boxRef: RefObject<HTMLTextAreaElement | null>;
  value: string;
  onChange: (text: string) => void;
  onSelect: (range: Range) => void;
  isWrong: (word: string) => boolean;
  /** Adds a word to the person's dictionary. */
  onLearn: (word: string) => Promise<void>;
  label: string;
}) {
  const layer = useRef<HTMLDivElement>(null);
  const [caret, setCaret] = useState(-1);
  const [fixing, setFixing] = useState<(Range & { word: string; left: number; top: number }) | null>(null);

  // Heard from the document: a phone's selection handles, and text selected by our own buttons, reach a text box's own events in no other way.
  const onLook = useEffectEvent(look);
  useEffect(() => {
    const changed = () => {
      if (boxRef.current && document.activeElement === boxRef.current) onLook(boxRef.current);
    };
    document.addEventListener("selectionchange", changed);
    return () => document.removeEventListener("selectionchange", changed);
  }, [boxRef]);

  // Where each paragraph starts, to place the cursor in one.
  const paragraphs = value.split("\n");
  const starts = startsOf(paragraphs);

  function look(box: HTMLTextAreaElement) {
    const { selectionStart: start, selectionEnd: end } = box;
    setCaret(document.activeElement === box && start === end ? start : -1);
    onSelect({ start, end });
  }
  /** Opens the corrections for a marked word the cursor was put in. */
  function press(box: HTMLTextAreaElement) {
    const { selectionStart: at, selectionEnd: end } = box;
    if (at !== end) return setFixing(null);
    const index = starts.findLastIndex((s) => s <= at);
    const mark = [...(layer.current?.children[index]?.querySelectorAll<HTMLElement>("[data-at]") ?? [])].find((m) => {
      const from = starts[index] + Number(m.dataset.at);
      return at >= from && at <= from + m.textContent!.length;
    });
    if (!mark) return setFixing(null);
    const from = starts[index] + Number(mark.dataset.at);
    const frame = layer.current!.getBoundingClientRect();
    const word = mark.getClientRects()[0];
    setFixing({ start: from, end: from + mark.textContent!.length, word: mark.textContent!, left: Math.max(0, Math.min(word.left - frame.left, frame.width - 260)), top: word.bottom - frame.top + 6 });
  }

  return (
    <div className="relative grid">
      <div ref={layer} aria-hidden="true" className={`${LAYER} pointer-events-none col-start-1 row-start-1 min-h-[52dvh] pb-24 text-transparent`}>
        {paragraphs.map((p, i) => (
          <Paragraph key={i} text={p} caret={caret >= starts[i] && caret <= starts[i] + p.length ? caret - starts[i] : -1} isWrong={isWrong} />
        ))}
      </div>
      <textarea
        ref={boxRef}
        aria-label={label}
        value={value}
        // The marks underneath do this, with the person's own words known.
        spellCheck={false}
        onChange={(e) => {
          setFixing(null);
          onChange(e.target.value);
          look(e.target);
        }}
        onClick={(e) => press(e.currentTarget)}
        onBlur={() => setCaret(-1)}
        placeholder="Begin anywhere."
        className={`${LAYER} col-start-1 row-start-1 size-full resize-none overflow-hidden bg-transparent pb-24 text-ink caret-accent outline-none placeholder:text-muted`}
      />
      {fixing && (
        <Corrections
          key={`${fixing.start}/${fixing.word}`}
          fixing={fixing}
          onClose={() => setFixing(null)}
          onPick={(word) => {
            setFixing(null);
            if (boxRef.current) typeOver(boxRef.current, fixing, word);
          }}
          onLearn={() => onLearn(fixing.word)}
        />
      )}
    </div>
  );
}

function Corrections({ fixing, onClose, onPick, onLearn }: { fixing: { word: string; left: number; top: number }; onClose: () => void; onPick: (word: string) => void; onLearn: () => Promise<void> }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [words, setWords] = useState<string[] | null>(null);
  const [problem, setProblem] = useState("");
  useDismiss(true, wrap, onClose);
  // Near the bottom of the screen the list would open out of sight.
  useEffect(() => {
    wrap.current?.scrollIntoView({ block: "nearest" });
  }, [words]);
  useEffect(() => {
    let open = true;
    void suggestionsFor(fixing.word).then((found) => open && setWords(found));
    return () => {
      open = false;
    };
  }, [fixing.word]);
  const item = "flex min-h-11 w-full items-center rounded-[10px] px-3 text-left text-[15px] transition-colors duration-150 hover:bg-hover sm:min-h-9";
  return (
    <div ref={wrap} role="group" aria-label={`Corrections for ${fixing.word}`} style={{ left: fixing.left, top: fixing.top }} className="absolute z-20 flex w-[260px] scroll-my-4 flex-col rounded-[14px] border border-line-strong/50 bg-raised p-1.5 shadow-[0_12px_32px_oklch(0_0_0/0.5)]">
      {words?.map((word) => (
        <button key={word} type="button" onClick={() => onPick(word)} className={`${item} font-prose font-medium`}>
          {word}
        </button>
      ))}
      {!words && <p className="px-3 py-2 text-[14px] text-muted">Looking it up…</p>}
      {words?.length === 0 && <p className="px-3 py-2 text-[14px] text-muted">No suggestions.</p>}
      {problem && <p className="px-3 py-2 text-[14px] text-danger">{problem}</p>}
      <span className="mx-3 my-1 border-t border-line" />
      <button type="button" onClick={() => onLearn().then(onClose, (e) => setProblem(problemOf(e)))} className={item}>
        <span className="truncate">Add {fixing.word} to my dictionary</span>
      </button>
    </div>
  );
}
