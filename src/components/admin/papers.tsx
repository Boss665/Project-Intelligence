"use client";

import { ArrowDown, ArrowLeft, ArrowUp, Copy, Download, Plus, RefreshCw, Sparkles, Trash2, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import useSWR, { useSWRConfig } from "swr";
import { Button, Card, CardTitle, EmptyState, ErrorNote, List, ListRow, LoadingRows, Page, PageHeader, Section, StatusNote, Tag } from "@/components/ui/core";
import { Field, Input, Segmented, Select } from "@/components/ui/form";
import { LevelPicker } from "@/components/ui/level-picker";
import { Markdown } from "@/components/ui/markdown";
import {
  adminPaperZipUrl,
  bankCoverage,
  createPaper,
  deletePaper,
  duplicatePaper,
  editPaper,
  fillPaperWithAI,
  getPaper,
  keys,
  listPapers,
  swapPaperQuestion,
} from "@/lib/api";
import { cn } from "@/lib/cn";
import { SUBJECTS } from "@/lib/config";
import type { Difficulty, PaperDetail, PaperSection, QuestionType } from "@/lib/types";
import { TYPE_LABEL } from "@/lib/worksheet";

const DIFFICULTY_LABEL: Record<Difficulty, string> = { 1: "Easy", 2: "Medium", 3: "Hard" };
const SECTION_TYPES: Array<{ value: QuestionType | "any"; label: string }> = [
  { value: "any", label: "Any type" },
  ...(Object.keys(TYPE_LABEL) as QuestionType[]).map((t) => ({ value: t, label: TYPE_LABEL[t] })),
];

type DraftSection = Pick<PaperSection, "title" | "topics" | "type" | "count" | "mix">;
const newSection = (n: number): DraftSection => ({ title: `Section ${"ABCDEFGHIJ"[n] ?? n + 1}`, topics: [], type: "any", count: 10, mix: { easy: 40, medium: 40, hard: 20 } });

export function PapersScreen() {
  const [openId, setOpenId] = useState<string | null>(null);
  const [building, setBuilding] = useState(false);
  const { data, error, isLoading } = useSWR(keys.papers, listPapers);

  if (openId) return <PaperEditor id={openId} onClose={() => setOpenId(null)} onOpen={setOpenId} />;

  return (
    <Page wide>
      <PageHeader
        eyebrow="Admin"
        title="Test papers"
        description="Set out a paper by topic, question type and difficulty. It's filled from the question bank, the AI can fill any gaps, and students at that level can sit it once it's published."
        actions={
          !building && (
            <Button variant="primary" onClick={() => setBuilding(true)}>
              <Plus size={16} aria-hidden="true" /> New paper
            </Button>
          )
        }
      />
      {building && (
        <NewPaper
          onCancel={() => setBuilding(false)}
          onCreated={(id) => {
            setBuilding(false);
            setOpenId(id);
          }}
        />
      )}
      {error && <ErrorNote>Couldn&apos;t load papers.</ErrorNote>}
      {isLoading && <LoadingRows count={3} />}
      {data && data.length === 0 && !building && <EmptyState>No papers yet. Start one with New paper.</EmptyState>}
      {data && data.length > 0 && (
        <List>
          {data.map((p) => (
            <ListRow key={p.id} title={p.title} meta={`L${p.difficulty} · ${p.subject} · ${p.level} · ${p.questionCount} questions · ${p.totalMarks} marks${p.durationMin ? ` · ${p.durationMin} min` : ""}${p.unlockCost ? ` · ${p.unlockCost} points to unlock` : ""}`}>
              {p.shortfalls.length > 0 && <Tag tone="warn">Gaps</Tag>}
              <Tag tone={p.status === "published" ? "good" : "neutral"}>{p.status === "published" ? "Published" : "Draft"}</Tag>
              <Button size="sm" onClick={() => setOpenId(p.id)}>
                Open
              </Button>
            </ListRow>
          ))}
        </List>
      )}
    </Page>
  );
}

/* ---------- setting out a new paper ---------- */

/** Paper difficulty: L1 papers are the easiest, and the only ones on plans without all papers. */
const PAPER_LEVELS = ["L1", "L2", "L3"] as const;
const levelOf = (label: string) => (Number(label.slice(1)) || 2) as Difficulty;

function NewPaper({ onCancel, onCreated }: { onCancel: () => void; onCreated: (id: string) => void }) {
  const { mutate } = useSWRConfig();
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState(SUBJECTS[0]);
  const [level, setLevel] = useState("Primary 5");
  const [duration, setDuration] = useState("60");
  const [difficulty, setDifficulty] = useState("L2");
  const [sections, setSections] = useState<DraftSection[]>([newSection(0)]);
  const [busy, setBusy] = useState(false);
  const { data: cover } = useSWR(keys.coverage(subject, level), () => bankCoverage(subject, level));
  const topics = cover?.map((c) => c.topic) ?? [];

  const update = (i: number, changes: Partial<DraftSection>) => setSections((list) => list.map((s, j) => (j === i ? { ...s, ...changes } : s)));
  const total = sections.reduce((n, s) => n + s.count, 0);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const paper = await createPaper({ title, subject, level, durationMin: Number(duration) || 0, difficulty: levelOf(difficulty), sections });
      await mutate(keys.papers);
      onCreated(paper.id);
    } catch {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardTitle description="Each section picks its questions from approved bank questions that match. You can change any question afterwards.">New paper</CardTitle>
      <form onSubmit={submit} className="flex flex-col gap-5">
        <div className="grid gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,110px)_minmax(0,90px)]">
          <Field label="Title">
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={`${subject} ${level} paper`} />
          </Field>
          <Field label="Subject">
            <Select options={SUBJECTS} value={subject} onChange={(e) => setSubject(e.target.value)} />
          </Field>
          <Field label="Minutes" hint="0 for no limit">
            <Input type="number" min={0} max={300} value={duration} onChange={(e) => setDuration(e.target.value)} />
          </Field>
          <Field label="Paper" hint="L1 is easiest">
            <Select options={PAPER_LEVELS} value={difficulty} onChange={(e) => setDifficulty(e.target.value)} />
          </Field>
        </div>
        <LevelPicker all value={level} onChange={setLevel} />

        {sections.map((section, i) => (
          <div key={i} className="flex flex-col gap-4 rounded-xl border border-line p-4">
            <div className="flex flex-wrap items-end gap-3">
              <Field label="Section" className="min-w-0 flex-[1_1_180px]">
                <Input value={section.title} onChange={(e) => update(i, { title: e.target.value })} />
              </Field>
              <Field label="Questions" className="w-24">
                <Input type="number" min={1} max={40} value={section.count} onChange={(e) => update(i, { count: Math.max(1, Math.min(40, Number(e.target.value) || 1)) })} />
              </Field>
              <Field label="Type" className="w-40">
                <select
                  className="min-h-11 w-full rounded-xl border border-line-strong/80 bg-canvas/70 px-3 text-[15px]"
                  value={section.type}
                  onChange={(e) => update(i, { type: e.target.value as DraftSection["type"] })}
                >
                  {SECTION_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </Field>
              {sections.length > 1 && (
                <Button size="sm" variant="quiet" aria-label={`Remove ${section.title}`} onClick={() => setSections((list) => list.filter((_, j) => j !== i))}>
                  <X size={16} aria-hidden="true" />
                </Button>
              )}
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-[13px] text-muted">Topics {section.topics.length === 0 && "(none picked: any topic)"}</span>
              {topics.length === 0 ? (
                <span className="text-[13px] text-muted">The bank has no approved {subject} questions for {level} yet, so the AI would write them all.</span>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {topics.map((t) => {
                    const on = section.topics.includes(t);
                    return (
                      <button
                        key={t}
                        type="button"
                        aria-pressed={on}
                        onClick={() => update(i, { topics: on ? section.topics.filter((x) => x !== t) : [...section.topics, t] })}
                        className={cn(
                          "min-h-9 rounded-full border px-3 text-[13px] transition-colors duration-150",
                          on ? "border-accent bg-accent-soft/40 text-ink" : "border-line-strong/70 text-muted hover:bg-hover hover:text-ink"
                        )}
                      >
                        {t}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            <div className="grid grid-cols-3 gap-3 sm:max-w-md">
              {(["easy", "medium", "hard"] as const).map((d) => (
                <Field key={d} label={`${d[0].toUpperCase()}${d.slice(1)} %`}>
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    value={section.mix[d]}
                    onChange={(e) => update(i, { mix: { ...section.mix, [d]: Math.max(0, Math.min(100, Number(e.target.value) || 0)) } })}
                  />
                </Field>
              ))}
            </div>
          </div>
        ))}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button size="sm" disabled={sections.length >= 10} onClick={() => setSections((list) => [...list, newSection(list.length)])}>
            <Plus size={15} aria-hidden="true" /> Add a section
          </Button>
          <div className="flex items-center gap-2">
            <span className="text-[13px] text-muted">{total} questions</span>
            <Button variant="quiet" onClick={onCancel}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={busy}>
              {busy ? "Building…" : "Build paper"}
            </Button>
          </div>
        </div>
      </form>
    </Card>
  );
}

/* ---------- editing a paper ---------- */

const FORMATS = [
  { value: "pdf", label: "PDF" },
  { value: "docx", label: "Word" },
  { value: "both", label: "Both" },
] as const;

function PaperEditor({ id, onClose, onOpen }: { id: string; onClose: () => void; onOpen: (id: string) => void }) {
  const { mutate } = useSWRConfig();
  const { data: paper, error, isLoading } = useSWR(keys.paper(id), () => getPaper(id));
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [format, setFormat] = useState<"pdf" | "docx" | "both">("pdf");

  /** Runs a change, then shows the paper the server sends back. */
  async function run(label: string, change: () => Promise<PaperDetail | void>) {
    setBusy(label);
    setNote("");
    try {
      const next = await change();
      if (next) await mutate(keys.paper(id), next, { revalidate: false });
      mutate(keys.papers);
      return next;
    } catch {
      /* the message is shown by ErrorToast */
    } finally {
      setBusy(null);
    }
  }

  const moveQuestion = (paper: PaperDetail, s: number, i: number, by: number) => {
    const sections = paper.sections.map((x) => ({ ...x, questionIds: [...x.questionIds] }));
    const list = sections[s].questionIds;
    const j = i + by;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    void run("move", () => editPaper(id, { sections }));
  };

  const removeQuestion = (paper: PaperDetail, s: number, qid: string) => {
    const sections = paper.sections.map((x, k) => (k === s ? { ...x, questionIds: x.questionIds.filter((q) => q !== qid) } : x));
    void run("remove", () => editPaper(id, { sections }));
  };

  return (
    <Page wide>
      <button type="button" onClick={onClose} className="inline-flex items-center gap-1.5 self-start text-[13px] text-muted hover:text-ink">
        <ArrowLeft size={15} aria-hidden="true" /> All papers
      </button>
      {error && <ErrorNote>Couldn&apos;t load this paper.</ErrorNote>}
      {isLoading && <LoadingRows count={3} />}
      {paper && (
        <>
          <PageHeader
            eyebrow={`${paper.subject} · ${paper.level}`}
            title={paper.title}
            description={`${paper.questionCount} questions · ${paper.totalMarks} marks${paper.durationMin ? ` · ${paper.durationMin} minutes` : " · no time limit"}`}
            actions={
              <Tag tone={paper.status === "published" ? "good" : "neutral"}>{paper.status === "published" ? "Published" : "Draft"}</Tag>
            }
          />

          <Card>
            <PaperDetails key={`${paper.title}|${paper.durationMin}|${paper.unlockCost}|${paper.difficulty}`} paper={paper} busy={busy !== null} onSave={(changes) => run("details", () => editPaper(id, changes))} />
            <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
              <Button
                variant="primary"
                disabled={busy !== null}
                onClick={() => void run("status", () => editPaper(id, { status: paper.status === "published" ? "draft" : "published" }))}
              >
                {paper.status === "published" ? "Unpublish" : "Publish to students"}
              </Button>
              <Button
                disabled={busy !== null}
                onClick={async () => {
                  const copy = await run("copy", () => duplicatePaper(id));
                  if (copy) onOpen(copy.id);
                }}
              >
                <Copy size={15} aria-hidden="true" /> Duplicate
              </Button>
              <span className="ml-auto flex flex-wrap items-center gap-2">
                <Segmented label="Download as" hideLabel options={FORMATS} value={format} onChange={setFormat} />
                <a
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-line-strong/80 px-4 text-[15px] hover:bg-hover"
                  href={adminPaperZipUrl(id, format === "both" ? ["pdf", "docx"] : [format])}
                >
                  <Download size={16} aria-hidden="true" /> .zip with answers
                </a>
              </span>
            </div>
            <StatusNote tone="good">{note}</StatusNote>
          </Card>

          {paper.shortfalls.length > 0 && (
            <div role="status" className="flex flex-wrap items-center gap-3 rounded-xl border border-warn-ink/40 bg-warn-bg/50 px-4 py-3">
              <p className="min-w-0 flex-[1_1_300px] text-[14px] text-warn-ink">
                The bank was short of{" "}
                {paper.shortfalls
                  .map((s) => `${s.missing} ${DIFFICULTY_LABEL[s.difficulty].toLowerCase()} in ${paper.sections[s.section]?.title || `section ${s.section + 1}`}`)
                  .join(", ")}
                .
              </p>
              <Button
                size="sm"
                disabled={busy !== null}
                onClick={async () => {
                  const next = await run("ai", () => fillPaperWithAI(id));
                  if (next) setNote(next.shortfalls.length ? "Some gaps are still open. Try again." : "Gaps filled. Check the new questions below.");
                }}
              >
                <Sparkles size={15} aria-hidden="true" /> {busy === "ai" ? "Writing questions…" : "Fill gaps with AI"}
              </Button>
            </div>
          )}

          {paper.sections.map((section, s) => (
            <Section key={s} title={section.title || `Section ${s + 1}`} count={section.questionIds.length}>
              <p className="-mt-1 text-[13px] text-muted">
                {section.topics.length ? section.topics.join(", ") : "Any topic"} · {SECTION_TYPES.find((t) => t.value === section.type)?.label} · {section.mix.easy}% easy, {section.mix.medium}% medium,{" "}
                {section.mix.hard}% hard
              </p>
              {section.questionIds.length === 0 && <EmptyState>No questions in this section.</EmptyState>}
              {section.questionIds.map((qid, i) => {
                const q = paper.questions[qid];
                if (!q) return null;
                const number = paper.sections.slice(0, s).reduce((n, x) => n + x.questionIds.length, 0) + i + 1;
                return (
                  <Card key={qid} className="gap-3 py-4 sm:py-4">
                    <div className="flex gap-3">
                      <span className="font-semibold tabular-nums">{number}.</span>
                      <div className="flex min-w-0 flex-1 flex-col gap-2 text-[15px]">
                        <Markdown>{q.text}</Markdown>
                        {q.options && (
                          <ol className="flex list-[upper-alpha] flex-col gap-0.5 pl-6 text-[14px]">
                            {q.options.map((o, k) => (
                              <li key={k}>{o}</li>
                            ))}
                          </ol>
                        )}
                        {q.parts && (
                          <ol className="flex list-[lower-alpha] flex-col gap-0.5 pl-6 text-[14px]">
                            {q.parts.map((p, k) => (
                              <li key={k}>{p}</li>
                            ))}
                          </ol>
                        )}
                        <p className="text-[13px] text-muted">
                          <span className="text-ink/80">Answer:</span> {q.answer || "none given"}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Tag>{q.topic}</Tag>
                      <Tag tone={q.difficulty === 3 ? "warn" : q.difficulty === 1 ? "good" : "neutral"}>{DIFFICULTY_LABEL[q.difficulty]}</Tag>
                      <Tag>
                        {q.marks} mark{q.marks === 1 ? "" : "s"}
                      </Tag>
                      {q.source === "ai" && <Tag tone="info">AI-written</Tag>}
                      <span className="ml-auto flex gap-1">
                        <Button size="sm" variant="quiet" aria-label="Move up" disabled={busy !== null || i === 0} onClick={() => moveQuestion(paper, s, i, -1)}>
                          <ArrowUp size={15} aria-hidden="true" />
                        </Button>
                        <Button
                          size="sm"
                          variant="quiet"
                          aria-label="Move down"
                          disabled={busy !== null || i === section.questionIds.length - 1}
                          onClick={() => moveQuestion(paper, s, i, 1)}
                        >
                          <ArrowDown size={15} aria-hidden="true" />
                        </Button>
                        <Button size="sm" variant="quiet" disabled={busy !== null} onClick={() => void run("swap", () => swapPaperQuestion(id, qid))}>
                          <RefreshCw size={15} aria-hidden="true" /> Swap
                        </Button>
                        <Button size="sm" variant="quiet" aria-label="Remove from paper" disabled={busy !== null} onClick={() => removeQuestion(paper, s, qid)}>
                          <X size={15} aria-hidden="true" />
                        </Button>
                      </span>
                    </div>
                  </Card>
                );
              })}
            </Section>
          ))}

          <div className="flex justify-end">
            <Button
              variant="danger"
              disabled={busy !== null}
              onClick={async () => {
                if (!window.confirm(`Delete "${paper.title}"? Students' past results stay, but nobody can sit it again.`)) return;
                await run("delete", () => deletePaper(id));
                onClose();
              }}
            >
              <Trash2 size={15} aria-hidden="true" /> Delete paper
            </Button>
          </div>
        </>
      )}
    </Page>
  );
}

function PaperDetails({ paper, busy, onSave }: { paper: PaperDetail; busy: boolean; onSave: (changes: { title: string; durationMin: number; unlockCost: number; difficulty: Difficulty }) => void }) {
  const [title, setTitle] = useState(paper.title);
  const [duration, setDuration] = useState(String(paper.durationMin));
  const [cost, setCost] = useState(String(paper.unlockCost));
  const [difficulty, setDifficulty] = useState(`L${paper.difficulty}`);
  const dirty =
    title !== paper.title || Number(duration) !== paper.durationMin || Number(cost) !== paper.unlockCost || levelOf(difficulty) !== paper.difficulty;
  return (
    <form
      className="flex flex-wrap items-end gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({ title, durationMin: Number(duration) || 0, unlockCost: Number(cost) || 0, difficulty: levelOf(difficulty) });
      }}
    >
      <Field label="Title" className="min-w-0 flex-[1_1_260px]">
        <Input value={title} onChange={(e) => setTitle(e.target.value)} />
      </Field>
      <Field label="Minutes" hint="0 for no limit" className="w-28">
        <Input type="number" min={0} max={300} value={duration} onChange={(e) => setDuration(e.target.value)} />
      </Field>
      <Field label="Unlock cost" hint="Points; 0 is free" className="w-32">
        <Input type="number" min={0} max={5000} value={cost} onChange={(e) => setCost(e.target.value)} />
      </Field>
      <Field label="Paper" hint="L1 is easiest" className="w-24">
        <Select options={PAPER_LEVELS} value={difficulty} onChange={(e) => setDifficulty(e.target.value)} />
      </Field>
      <Button type="submit" disabled={busy || !dirty} className="mb-5">
        Save
      </Button>
    </form>
  );
}
