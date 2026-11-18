"use client";

import { ChevronLeft, ChevronRight, Plus, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import {
  Button,
  Card,
  CardTitle,
  EmptyState,
  ErrorNote,
  List,
  ListRow,
  LoadingRows,
  Page,
  PageHeader,
  Section,
  Tag,
} from "@/components/ui/core";
import { Field, Segmented, Textarea } from "@/components/ui/form";
import { createStudySet, deleteStudySet, keys, listStudySets } from "@/lib/api";
import { UPLOAD_FILE_TYPES } from "@/lib/config";
import type { StudySet } from "@/lib/types";

const KINDS = [
  { value: "flashcards", label: "Flashcards" },
  { value: "quiz", label: "Quiz" },
] as const;

export function StudyScreen() {
  const { data: sets, error, isLoading } = useSWR(keys.studySets, listStudySets);
  const { mutate } = useSWRConfig();
  const [notes, setNotes] = useState("");
  const [kind, setKind] = useState<StudySet["kind"]>("flashcards");
  const [file, setFile] = useState<File | null>(null);
  const fileName = file?.name ?? null;
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const canCreate = (notes.trim().length > 0 || fileName) && !creating;

  async function create() {
    setCreating(true);
    try {
      const set = await createStudySet({ notes, kind, file: file ?? undefined });
      await mutate(keys.studySets);
      setNotes("");
      setFile(null);
      setOpenId(set.id);
    } catch {
      /* the message is shown by ErrorToast */
    } finally {
      setCreating(false);
    }
  }

  async function remove(id: string) {
    await deleteStudySet(id);
    mutate(keys.studySets);
  }

  return (
    <Page>
      <PageHeader eyebrow="Study tools" title="Study" description="Turn your notes into flashcards and quizzes." />

      <Card>
        <CardTitle>New study set</CardTitle>
        <Field label="Your notes or topic">
          <Textarea
            rows={5}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Paste your notes, or type a topic"
            className="min-h-[132px] resize-y"
          />
        </Field>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-3">
            <Segmented label="Make" options={KINDS} value={kind} onChange={setKind} />
            <Button onClick={() => fileRef.current?.click()}>
              <Plus size={16} aria-hidden="true" />
              {fileName ? "Change file" : "Add a file"}
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept={UPLOAD_FILE_TYPES}
              className="hidden"
              tabIndex={-1}
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
            {fileName && <span className="self-center text-sm text-muted">{fileName}</span>}
          </div>
          <Button variant="primary" onClick={create} disabled={!canCreate}>
            {creating ? "Creating…" : kind === "quiz" ? "Create quiz" : "Create flashcards"}
          </Button>
        </div>
      </Card>

      <Section title="Your study sets" count={sets?.length}>
        {error && <ErrorNote>Couldn&apos;t load your study sets.</ErrorNote>}
        {isLoading && <LoadingRows />}
        {sets && sets.length === 0 && <EmptyState>No study sets yet. Make your first one above.</EmptyState>}
        {sets && sets.length > 0 && (
          <List>
            {sets.map((set) => (
              <ListRow
                key={set.id}
                title={set.title}
                meta={`${set.subject} · ${set.cards.length} ${set.kind === "quiz" ? (set.cards.length === 1 ? "question" : "questions") : set.cards.length === 1 ? "card" : "cards"}`}
                below={openId === set.id ? <SetViewer set={set} /> : undefined}
              >
                <Tag>{set.kind === "quiz" ? "Quiz" : "Flashcards"}</Tag>
                <Button aria-expanded={openId === set.id} onClick={() => setOpenId(openId === set.id ? null : set.id)}>
                  {openId === set.id ? "Close" : "Open"}
                </Button>
                <Button variant="quiet" aria-label={`Delete ${set.title}`} onClick={() => remove(set.id)}>
                  <Trash2 size={16} aria-hidden="true" />
                </Button>
              </ListRow>
            ))}
          </List>
        )}
      </Section>
    </Page>
  );
}

function SetViewer({ set }: { set: StudySet }) {
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const card = set.cards[index];
  if (!card) return null;

  const go = (step: number) => {
    setIndex((i) => (i + step + set.cards.length) % set.cards.length);
    setFlipped(false);
  };

  return (
    <div className="flex flex-col gap-3">
      <button
        type="button"
        onClick={() => setFlipped((f) => !f)}
        aria-label={flipped ? "Show the question" : "Show the answer"}
        className="flex min-h-[150px] flex-col items-center justify-center gap-2 rounded-xl border border-line bg-canvas px-6 py-8 text-center hover:border-line-focus"
      >
        <span className="text-xs tracking-wide text-muted uppercase">{flipped ? "Answer" : "Question"}</span>
        <span className="text-lg">{flipped ? card.back : card.front}</span>
        <span className="text-xs text-muted">{flipped ? "Click to see the question" : "Click to see the answer"}</span>
      </button>
      <div className="flex items-center justify-between gap-3">
        <Button onClick={() => go(-1)} aria-label="Previous card">
          <ChevronLeft size={16} aria-hidden="true" />
        </Button>
        <span className="text-sm text-muted" aria-live="polite">
          {index + 1} of {set.cards.length}
        </span>
        <Button onClick={() => go(1)} aria-label="Next card">
          <ChevronRight size={16} aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}
