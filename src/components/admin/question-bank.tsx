"use client";

import { Check, FileUp, Plus, Trash2, Undo2, X } from "lucide-react";
import { useRef, useState, type DragEvent, type FormEvent } from "react";
import useSWR, { useSWRConfig } from "swr";
import { Button, Card, CardTitle, EmptyState, ErrorNote, List, ListRow, LoadingRows, Page, PageHeader, Section, StatusNote, Tag } from "@/components/ui/core";
import { Field, Input, Segmented, Select, Textarea } from "@/components/ui/form";
import { LevelPicker } from "@/components/ui/level-picker";
import { Markdown } from "@/components/ui/markdown";
import { Dialog } from "@/components/ui/overlay";
import {
  QUESTION_TEMPLATE_URL,
  addBankQuestion,
  bankCoverage,
  deleteBankQuestion,
  editBankQuestion,
  keys,
  listBankQuestions,
  listQuestionUploads,
  reviewBankQuestions,
  undoQuestionUpload,
  uploadQuestions,
  type BankFilter,
} from "@/lib/api";
import { cn } from "@/lib/cn";
import { MAX_QUESTIONS_PER_UPLOAD, MAX_UPLOAD_MB, QUESTION_FILE_TYPES, SUBJECTS } from "@/lib/config";
import type { BankQuestion, Difficulty, QuestionType, QuestionUpload } from "@/lib/types";
import { TYPE_LABEL } from "@/lib/worksheet";

const DIFFICULTY: ReadonlyArray<{ value: "1" | "2" | "3"; label: string }> = [
  { value: "1", label: "Easy" },
  { value: "2", label: "Medium" },
  { value: "3", label: "Hard" },
];
const DIFFICULTY_LABEL: Record<Difficulty, string> = { 1: "Easy", 2: "Medium", 3: "Hard" };
const TYPES = Object.keys(TYPE_LABEL) as QuestionType[];

function formatDate(ms: number) {
  return new Date(ms).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

export function QuestionBankScreen() {
  const [subject, setSubject] = useState(SUBJECTS[0]);
  const [level, setLevel] = useState("Primary 5");
  const { mutate } = useSWRConfig();
  /** Reloads every list on the screen after a change. */
  const refresh = () => mutate((key) => Array.isArray(key) ? String(key[0]).startsWith("admin/questions") : key === keys.questionUploads);

  return (
    <Page wide>
      <PageHeader
        eyebrow="Admin"
        title="Question bank"
        description="Upload papers or question lists, check what the AI read from them, and see which topics need more questions. Students only get approved questions."
      />
      <Card>
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <Field label="Subject">
            <Select options={SUBJECTS} value={subject} onChange={(e) => setSubject(e.target.value)} />
          </Field>
          <LevelPicker all value={level} onChange={setLevel} />
        </div>
      </Card>
      <UploadCard subject={subject} level={level} onDone={refresh} />
      <ReviewQueue subject={subject} level={level} onChange={refresh} />
      <BankSection subject={subject} level={level} onChange={refresh} />
    </Page>
  );
}

/* ---------- uploading ---------- */

function UploadCard({ subject, level, onDone }: { subject: string; level: string; onDone: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ text: string; bad?: boolean }>({ text: "" });
  const { data: uploads, error } = useSWR(keys.questionUploads, listQuestionUploads);

  async function send(file: File | undefined) {
    if (!file || busy) return;
    setBusy(true);
    setStatus({ text: /\.(csv|json)$/i.test(file.name) ? `Reading ${file.name}…` : `The AI is reading ${file.name}. A long paper can take a minute…` });
    try {
      const done = await uploadQuestions({ file, subject, level });
      setStatus(
        done.found
          ? { text: `Found ${done.found} question${done.found === 1 ? "" : "s"} in ${done.fileName}. Check them in the review queue below.` }
          : { text: done.problems[0] ?? "No questions were found in that file.", bad: true }
      );
      onDone();
    } catch (e) {
      setStatus({ text: e instanceof Error ? e.message : "Couldn't upload that file.", bad: true });
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  function drop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    void send(event.dataTransfer.files[0]);
  }

  async function undo(upload: QuestionUpload) {
    const result = await undoQuestionUpload(upload.id);
    setStatus({ text: `Removed ${result.removed} question${result.removed === 1 ? "" : "s"} from ${upload.fileName}${result.kept ? `; ${result.kept} already approved stay` : ""}.` });
    onDone();
  }

  return (
    <Card>
      <CardTitle
        description={
          <>
            A past paper or worksheet (PDF, Word or text) is read by the AI and split into questions. A CSV or JSON list is added as it is:{" "}
            <a className="text-accent-ink underline underline-offset-2" href={QUESTION_TEMPLATE_URL}>
              download the CSV template
            </a>
            . Everything lands in review first.
          </>
        }
      >
        Upload questions
      </CardTitle>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={drop}
        className={cn(
          "flex flex-col items-center gap-3 rounded-xl border border-dashed px-4 py-8 text-center transition-colors duration-150",
          dragging ? "border-accent bg-accent-soft/30" : "border-line-strong/60 bg-panel/40"
        )}
      >
        <FileUp size={22} className="text-muted" aria-hidden="true" />
        <p className="text-[14px] text-muted">
          Drop a file here for <span className="text-ink">{subject} · {level}</span>
        </p>
        <Button variant="primary" disabled={busy} onClick={() => input.current?.click()}>
          {busy ? "Reading…" : "Choose a file"}
        </Button>
        <input
          ref={input}
          type="file"
          accept={QUESTION_FILE_TYPES}
          className="sr-only"
          aria-label="Question file"
          onChange={(e) => void send(e.target.files?.[0])}
        />
        <span className="text-xs text-muted">
          PDF, DOCX, TXT, CSV or JSON, up to {MAX_UPLOAD_MB} MB and {MAX_QUESTIONS_PER_UPLOAD} questions
        </span>
      </div>
      <StatusNote tone={status.bad ? "bad" : "good"}>{status.text}</StatusNote>

      {error && <ErrorNote>Couldn&apos;t load past uploads.</ErrorNote>}
      {uploads && uploads.length > 0 && (
        <List>
          {uploads.slice(0, 8).map((u) => (
            <ListRow
              key={u.id}
              title={u.fileName}
              meta={`${u.subject} · ${u.level} · ${formatDate(u.createdAt)} · ${u.found} found${u.pending ? `, ${u.pending} to review` : ""}`}
              below={
                u.problems.length > 0 ? (
                  <ul className="flex list-disc flex-col gap-1 pl-5 text-[13px] text-muted">
                    {u.problems.slice(0, 6).map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                    {u.problems.length > 6 && <li>…and {u.problems.length - 6} more</li>}
                  </ul>
                ) : undefined
              }
            >
              <Tag tone={u.status === "ready" ? "good" : "danger"}>{u.status === "ready" ? "Read" : "Failed"}</Tag>
              {u.pending > 0 && (
                <Button size="sm" variant="quiet" onClick={() => void undo(u)}>
                  <Undo2 size={15} aria-hidden="true" /> Undo
                </Button>
              )}
            </ListRow>
          ))}
        </List>
      )}
    </Card>
  );
}

/* ---------- review queue ---------- */

function ReviewQueue({ subject, level, onChange }: { subject: string; level: string; onChange: () => void }) {
  const filter: BankFilter = { subject, level, status: "review" };
  const { data, error, isLoading } = useSWR(keys.bank(filter), () => listBankQuestions(filter));
  const [busy, setBusy] = useState(false);

  async function approveAll() {
    if (!data?.length) return;
    setBusy(true);
    try {
      await reviewBankQuestions("approve", data.map((q) => q.id));
      onChange();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section
      title="Waiting for review"
      count={data?.length}
      actions={
        data && data.length > 1 ? (
          <Button size="sm" disabled={busy} onClick={() => void approveAll()}>
            <Check size={15} aria-hidden="true" /> Approve all {data.length}
          </Button>
        ) : undefined
      }
    >
      {error && <ErrorNote>Couldn&apos;t load the review queue.</ErrorNote>}
      {isLoading && <LoadingRows count={2} />}
      {data && data.length === 0 && <EmptyState>Nothing to review for {subject} · {level}.</EmptyState>}
      {data && data.length > 0 && (
        <div className="flex flex-col gap-3">
          {data.slice(0, 50).map((q) => (
            <ReviewCard key={q.id} question={q} onChange={onChange} />
          ))}
          {data.length > 50 && <p className="text-[13px] text-muted">Showing the first 50. Approve or reject these to see the rest.</p>}
        </div>
      )}
    </Section>
  );
}

function ReviewCard({ question, onChange }: { question: BankQuestion; onChange: () => void }) {
  const [topic, setTopic] = useState(question.topic);
  const [difficulty, setDifficulty] = useState<Difficulty>(question.difficulty);
  const [marks, setMarks] = useState(String(question.marks));
  const [answer, setAnswer] = useState(question.answer);
  const [busy, setBusy] = useState(false);

  async function decide(approve: boolean) {
    setBusy(true);
    try {
      if (approve) {
        await editBankQuestion(question.id, { topic, difficulty, marks: Number(marks) || 1, answer, status: "live" });
      } else {
        await reviewBankQuestions("reject", [question.id]);
      }
      onChange();
    } catch {
      setBusy(false);
    }
  }

  return (
    <Card className="gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Tag>{TYPE_LABEL[question.type]}</Tag>
        <Tag tone="info">{question.source === "upload" ? "From a file" : question.source === "ai" ? "AI-written" : "Typed in"}</Tag>
      </div>
      <QuestionBody question={question} />
      <div className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_auto_minmax(0,90px)]">
        <Field label="Topic">
          <Input value={topic} onChange={(e) => setTopic(e.target.value)} />
        </Field>
        <Segmented label="Difficulty" options={DIFFICULTY} value={String(difficulty) as "1" | "2" | "3"} onChange={(v) => setDifficulty(Number(v) as Difficulty)} />
        <Field label="Marks">
          <Input type="number" min={1} max={40} value={marks} onChange={(e) => setMarks(e.target.value)} />
        </Field>
      </div>
      <Field label="Answer and marking points" hint={answer ? undefined : "No answer was found. Add one so the app can mark this question."}>
        <Textarea rows={2} value={answer} onChange={(e) => setAnswer(e.target.value)} />
      </Field>
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="quiet" disabled={busy} onClick={() => void decide(false)}>
          <X size={15} aria-hidden="true" /> Reject
        </Button>
        <Button size="sm" variant="primary" disabled={busy || !topic.trim()} onClick={() => void decide(true)}>
          <Check size={15} aria-hidden="true" /> Approve
        </Button>
      </div>
    </Card>
  );
}

function QuestionBody({ question }: { question: BankQuestion }) {
  return (
    <div className="flex flex-col gap-2 text-[15px]">
      <Markdown>{question.text}</Markdown>
      {question.options && (
        <ol className="flex list-[upper-alpha] flex-col gap-1 pl-6 text-[14px]">
          {question.options.map((o, i) => (
            <li key={i}>{o}</li>
          ))}
        </ol>
      )}
      {question.parts && (
        <ol className="flex list-[lower-alpha] flex-col gap-1 pl-6 text-[14px]">
          {question.parts.map((p, i) => (
            <li key={i}>{p}</li>
          ))}
        </ol>
      )}
    </div>
  );
}

/* ---------- the live bank ---------- */

function BankSection({ subject, level, onChange }: { subject: string; level: string; onChange: () => void }) {
  const [topic, setTopic] = useState("");
  const [adding, setAdding] = useState(false);
  const { data: cover } = useSWR(keys.coverage(subject, level), () => bankCoverage(subject, level));
  const filter: BankFilter = { subject, level, status: "live", topic: topic || undefined };
  const { data, error, isLoading } = useSWR(keys.bank(filter), () => listBankQuestions(filter));
  const total = cover?.reduce((n, c) => n + c.easy + c.medium + c.hard, 0) ?? 0;

  async function remove(id: string) {
    await deleteBankQuestion(id);
    onChange();
  }

  return (
    <Section
      title="In the bank"
      count={total}
      actions={
        <Button size="sm" onClick={() => setAdding(true)}>
          <Plus size={15} aria-hidden="true" /> Add a question
        </Button>
      }
    >
      {cover && cover.length > 0 && (
        <Card className="overflow-x-auto p-0 sm:p-0">
          <table className="stack-table w-full text-left text-[14px] tabular-nums">
            <thead className="text-[13px] text-muted">
              <tr className="border-b border-line">
                <th className="px-4 py-3 font-medium">Topic</th>
                <th className="px-4 py-3 font-medium">Easy</th>
                <th className="px-4 py-3 font-medium">Medium</th>
                <th className="px-4 py-3 font-medium">Hard</th>
              </tr>
            </thead>
            <tbody>
              {cover.map((c) => (
                <tr
                  key={c.topic}
                  className={cn("cursor-pointer border-b border-line last:border-0 hover:bg-hover", topic === c.topic && "bg-selected")}
                  onClick={() => setTopic(topic === c.topic ? "" : c.topic)}
                >
                  <td className="stack-title px-4 py-2.5">
                    <button type="button" className="text-left font-medium" aria-pressed={topic === c.topic}>
                      {c.topic}
                    </button>
                  </td>
                  {(["easy", "medium", "hard"] as const).map((d) => (
                    <td key={d} data-label={d[0].toUpperCase() + d.slice(1)} className={cn("px-4 py-2.5", c[d] < 3 && "text-warn-ink")}>
                      {c[d]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      {cover && cover.length > 0 && <p className="text-[13px] text-muted">Counts under 3 are highlighted: those topics and difficulties will need AI questions to fill a drill or paper. Pick a topic to see its questions.</p>}

      {error && <ErrorNote>Couldn&apos;t load the bank.</ErrorNote>}
      {isLoading && <LoadingRows count={3} />}
      {data && data.length === 0 && <EmptyState>No approved questions for {topic || `${subject} · ${level}`} yet.</EmptyState>}
      {data && data.length > 0 && (
        <List>
          {data.slice(0, 100).map((q) => (
            <ListRow
              key={q.id}
              title={q.text.replace(/\*\*/g, "")}
              meta={`${q.topic} · ${DIFFICULTY_LABEL[q.difficulty]} · ${TYPE_LABEL[q.type]} · ${q.marks} mark${q.marks === 1 ? "" : "s"}`}
            >
              <Button size="sm" variant="quiet" aria-label="Delete question" onClick={() => void remove(q.id)}>
                <Trash2 size={15} aria-hidden="true" />
              </Button>
            </ListRow>
          ))}
        </List>
      )}
      <Dialog open={adding} onClose={() => setAdding(false)} title={`Add a question · ${subject} · ${level}`}>
        {adding && (
          <AddQuestionForm
            subject={subject}
            level={level}
            defaultTopic={topic}
            onDone={() => {
              setAdding(false);
              onChange();
            }}
          />
        )}
      </Dialog>
    </Section>
  );
}

function AddQuestionForm({ subject, level, defaultTopic, onDone }: { subject: string; level: string; defaultTopic: string; onDone: () => void }) {
  const [topic, setTopic] = useState(defaultTopic);
  const [type, setType] = useState<QuestionType>("short");
  const [difficulty, setDifficulty] = useState<Difficulty>(2);
  const [text, setText] = useState("");
  const [options, setOptions] = useState("");
  const [marks, setMarks] = useState("1");
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      await addBankQuestion(subject, level, {
        topic,
        type,
        difficulty,
        text,
        marks: Number(marks) || 1,
        answer,
        ...(type === "mcq" ? { options: options.split("\n").map((o) => o.trim()).filter(Boolean) } : {}),
      });
      onDone();
    } catch {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Field label="Topic">
        <Input required value={topic} onChange={(e) => setTopic(e.target.value)} />
      </Field>
      <Field label="Type">
        <select
          className="min-h-11 w-full rounded-xl border border-line-strong/80 bg-canvas/70 px-3 text-[15px]"
          value={type}
          onChange={(e) => setType(e.target.value as QuestionType)}
        >
          {TYPES.map((t) => (
            <option key={t} value={t}>
              {TYPE_LABEL[t]}
            </option>
          ))}
        </select>
      </Field>
      <Segmented label="Difficulty" options={DIFFICULTY} value={String(difficulty) as "1" | "2" | "3"} onChange={(v) => setDifficulty(Number(v) as Difficulty)} />
      <Field label="Question">
        <Textarea required rows={3} value={text} onChange={(e) => setText(e.target.value)} />
      </Field>
      {type === "mcq" && (
        <Field label="Options" hint="One per line">
          <Textarea required rows={4} value={options} onChange={(e) => setOptions(e.target.value)} />
        </Field>
      )}
      <Field label="Marks">
        <Input type="number" min={1} max={40} value={marks} onChange={(e) => setMarks(e.target.value)} />
      </Field>
      <Field label="Answer and marking points">
        <Textarea rows={2} value={answer} onChange={(e) => setAnswer(e.target.value)} />
      </Field>
      <div className="flex justify-end">
        <Button type="submit" variant="primary" disabled={busy || !text.trim() || !topic.trim()}>
          {busy ? "Adding…" : "Add to the bank"}
        </Button>
      </div>
    </form>
  );
}
