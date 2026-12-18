"use client";

import { Check, Eye, FileUp, Flag, Plus, Search, Sparkles, Trash2, TriangleAlert, Undo2, X } from "lucide-react";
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
  addStarterTemplates,
  bankCoverage,
  generateBankQuestions,
  getQuestionWriter,
  listQuestionReports,
  resolveQuestionReports,
  saveQuestionWriter,
  testQuestionWriter,
  deleteBankQuestion,
  deleteTemplate,
  editTemplate,
  fillFromTemplates,
  listTemplates,
  setTemplateStatus,
  writeTemplates,
  editBankQuestion,
  keys,
  listBankQuestions,
  listQuestionUploads,
  questionPageUrl,
  reviewBankQuestions,
  undoQuestionUpload,
  uploadQuestions,
  type BankFilter,
} from "@/lib/api";
import { cn } from "@/lib/cn";
import { MAX_QUESTIONS_PER_UPLOAD, MAX_SCAN_PAGES, MAX_UPLOAD_MB, QUESTION_FILE_TYPES, SUBJECTS } from "@/lib/config";
import { REPORT_REASONS } from "@/lib/reports";
import type { BankQuestion, Difficulty, QuestionTemplate, QuestionType, QuestionUpload, ReportedQuestion, WriterSettings } from "@/lib/types";
import { TYPE_LABEL } from "@/lib/worksheet";

const DIFFICULTY: ReadonlyArray<{ value: "1" | "2" | "3"; label: string }> = [
  { value: "1", label: "Easy" },
  { value: "2", label: "Medium" },
  { value: "3", label: "Hard" },
];
const DIFFICULTY_LABEL: Record<Difficulty, string> = { 1: "Easy", 2: "Medium", 3: "Hard" };
const TYPES = Object.keys(TYPE_LABEL) as QuestionType[];

const isPhoto = (file: File) => /\.(png|jpe?g|webp)$/i.test(file.name);

/**
 * Phone photos are often 3–8 MB. Shrinks one to at most 2000 px on its long
 * side as a JPEG, which is still sharp enough to read, so several pages fit
 * in one upload. Returns the original if it's already small or can't be read.
 */
async function shrinkPhoto(file: File): Promise<File> {
  if (file.size < 1_000_000) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    return blob ? new File([blob], file.name.replace(/\.\w+$/, ".jpg"), { type: "image/jpeg" }) : file;
  } catch {
    return file;
  }
}

function formatDate(ms: number) {
  return new Date(ms).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

export function QuestionBankScreen() {
  const [subject, setSubject] = useState(SUBJECTS[0]);
  const [level, setLevel] = useState("Primary 5");
  const { mutate } = useSWRConfig();
  /** Reloads every list on the screen after a change. */
  const refresh = () => mutate((key) => (Array.isArray(key) ? String(key[0]).startsWith("admin/questions") : key === keys.questionUploads));

  return (
    <Page wide>
      <PageHeader
        eyebrow="Admin"
        title="Question bank"
        description="Upload papers or question lists, check what the AI read from them, generate more like them, and see which topics need more questions. Students only get approved questions."
      />
      <Card>
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <Field label="Subject">
            <Select options={SUBJECTS} value={subject} onChange={(e) => setSubject(e.target.value)} />
          </Field>
          <LevelPicker all value={level} onChange={setLevel} />
        </div>
      </Card>
      <FindQuestionCard onChange={refresh} />
      <ReportsSection onChange={refresh} />
      <UploadCard subject={subject} level={level} onDone={refresh} />
      <GenerateCard subject={subject} level={level} onDone={refresh} />
      <ReviewQueue subject={subject} level={level} onChange={refresh} />
      <TemplatesSection subject={subject} level={level} onChange={refresh} />
      <BankSection subject={subject} level={level} onChange={refresh} />
      <WriterCard />
    </Page>
  );
}

const SOURCE_LABEL: Record<BankQuestion["source"], string> = { upload: "From a file", ai: "AI-written", template: "From a template", bank: "Typed in" };

/** A question's ID, as students see it under each question. */
function QuestionIdTag({ id }: { id: string }) {
  return <span className="ml-auto select-all font-mono text-[12px] text-muted">{id}</span>;
}

/* ---------- finding a question by its ID ---------- */

function FindQuestionCard({ onChange }: { onChange: () => void }) {
  const [typed, setTyped] = useState("");
  const [id, setId] = useState("");
  const filter: BankFilter = { id };
  const { data, error, isLoading, mutate } = useSWR(id ? keys.bank(filter) : null, () => listBankQuestions(filter));
  const found = data?.[0];
  const [busy, setBusy] = useState(false);
  const changed = () => {
    void mutate();
    onChange();
  };

  async function run(work: () => Promise<unknown>) {
    setBusy(true);
    try {
      await work();
      changed();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardTitle description="Students see each question's ID under it, next to Report a problem. Paste one here to see the question, its answer and where it came from.">
        Find a question
      </CardTitle>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          setId(typed.trim());
        }}
      >
        <Field label="Question ID" className="min-w-[220px] flex-1">
          <Input value={typed} placeholder="q_1a2b3c4d5e6f7a8b" className="font-mono" onChange={(e) => setTyped(e.target.value)} />
        </Field>
        <Button type="submit" disabled={!typed.trim()}>
          <Search size={15} aria-hidden="true" /> Find
        </Button>
      </form>
      {error && <ErrorNote>Couldn&apos;t look that up.</ErrorNote>}
      {isLoading && <LoadingRows count={1} />}
      {id && data && !found && <EmptyState>No question has the ID {id}. It may have been removed.</EmptyState>}
      {found && found.status === "review" && <ReviewCard key={found.id} question={found} onChange={changed} />}
      {found && found.status === "live" && (
        <Card className="gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Tag tone="good">In drills</Tag>
            <Tag>
              {found.subject} · {found.level}
            </Tag>
            <Tag>{found.topic}</Tag>
            <Tag>{DIFFICULTY_LABEL[found.difficulty]}</Tag>
            <Tag tone="info">{SOURCE_LABEL[found.source]}</Tag>
            <QuestionIdTag id={found.id} />
          </div>
          <QuestionBody question={found} />
          <p className="text-[14px]">
            <span className="text-muted">Answer: </span>
            {found.answer || "(none)"}
          </p>
          {found.explanation && (
            <p className="text-[14px]">
              <span className="text-muted">Explanation: </span>
              {found.explanation}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <Button size="sm" variant="quiet" disabled={busy} onClick={() => void run(() => deleteBankQuestion(found.id))}>
              <Trash2 size={15} aria-hidden="true" /> Remove question
            </Button>
            <Button size="sm" disabled={busy} onClick={() => void run(() => editBankQuestion(found.id, { status: "review" }))}>
              Take out of drills for review
            </Button>
          </div>
        </Card>
      )}
    </Card>
  );
}

/* ---------- uploading ---------- */

function UploadCard({ subject, level, onDone }: { subject: string; level: string; onDone: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ text: string; bad?: boolean }>({ text: "" });
  const { data: uploads, error } = useSWR(keys.questionUploads, listQuestionUploads);

  async function send(list: FileList | null | undefined) {
    const chosen = [...(list ?? [])];
    if (chosen.length === 0 || busy) return;
    if (chosen.length > 1 && !chosen.every(isPhoto)) {
      setStatus({ text: "Upload one file at a time, or several photos of one paper's pages.", bad: true });
      return;
    }
    if (chosen.length > MAX_SCAN_PAGES) {
      setStatus({ text: `Upload up to ${MAX_SCAN_PAGES} photos at a time.`, bad: true });
      return;
    }
    setBusy(true);
    const first = chosen[0];
    setStatus({
      text: /\.(csv|json)$/i.test(first.name)
        ? `Reading ${first.name}…`
        : chosen.length > 1
          ? `The AI is reading ${chosen.length} pages. This can take a minute or two…`
          : `The AI is reading ${first.name}. A long or scanned paper can take a minute or two…`,
    });
    try {
      const files = await Promise.all(chosen.map((f) => (isPhoto(f) ? shrinkPhoto(f) : f)));
      const done = await uploadQuestions({ files, subject, level });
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
    void send(event.dataTransfer.files);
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
            A past paper or worksheet (PDF, Word or text, typed or scanned) is read by the AI and split into questions. For a paper on paper, choose
            photos of all its pages at once, in order. A CSV or JSON list is added as it is:{" "}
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
          multiple
          onChange={(e) => void send(e.target.files)}
        />
        <span className="text-xs text-muted">
          PDF, DOCX, TXT, CSV, JSON or photos (up to {MAX_SCAN_PAGES} pages), {MAX_UPLOAD_MB} MB in all, {MAX_QUESTIONS_PER_UPLOAD} questions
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
  const [showPage, setShowPage] = useState(false);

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
        <Tag tone="info">{question.page ? `Scan · page ${question.page}` : SOURCE_LABEL[question.source]}</Tag>
        <QuestionIdTag id={question.id} />
        {question.unclear && (
          <Tag tone="warn">
            <TriangleAlert size={13} className="mr-1" aria-hidden="true" /> Hard to read
          </Tag>
        )}
        {question.page && question.uploadId && (
          <Button size="sm" variant="quiet" className="ml-auto" aria-expanded={showPage} onClick={() => setShowPage((v) => !v)}>
            <Eye size={15} aria-hidden="true" /> {showPage ? "Hide page" : "Compare with page"}
          </Button>
        )}
      </div>
      {question.unclear && <p className="text-[13px] text-warn-ink">The AI couldn&apos;t read part of this clearly. Check it against the page before approving.</p>}
      {showPage && question.page && (
        <a href={questionPageUrl(question.uploadId, question.page)} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-xl border border-line bg-canvas">
          {/* eslint-disable-next-line @next/next/no-img-element -- an admin-only image from the API, not a static asset */}
          <img
            src={questionPageUrl(question.uploadId, question.page)}
            alt={`Page ${question.page} of the uploaded paper. Its image was deleted once the upload's questions were reviewed.`}
            loading="lazy"
            className="max-h-[520px] w-full object-contain"
          />
        </a>
      )}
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
              meta={`${q.topic} · ${DIFFICULTY_LABEL[q.difficulty]} · ${TYPE_LABEL[q.type]} · ${q.marks} mark${q.marks === 1 ? "" : "s"} · ${q.id}`}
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

/* ---------- students' reports ---------- */

const REASON_LABEL = Object.fromEntries(REPORT_REASONS.map((r) => [r.value, r.label])) as Record<string, string>;

function ReportsSection({ onChange }: { onChange: () => void }) {
  const { data, error } = useSWR(keys.questionReports, listQuestionReports);
  if (!error && (!data || data.length === 0)) return null;
  return (
    <Section title="Reported by students" count={data?.length}>
      {error && <ErrorNote>Couldn&apos;t load the reports.</ErrorNote>}
      {data && (
        <div className="flex flex-col gap-3">
          {data.slice(0, 30).map((r) => (
            <ReportCard key={r.question.id} reported={r} onChange={onChange} />
          ))}
        </div>
      )}
    </Section>
  );
}

function ReportCard({ reported, onChange }: { reported: ReportedQuestion; onChange: () => void }) {
  const q = reported.question;
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(q.text);
  const [options, setOptions] = useState((q.options ?? []).join("\n"));
  const [answer, setAnswer] = useState(q.answer);
  const [explanation, setExplanation] = useState(q.explanation);
  const [busy, setBusy] = useState(false);

  async function run(work: () => Promise<unknown>) {
    setBusy(true);
    try {
      await work();
      onChange();
    } catch {
      setBusy(false);
    }
  }

  const save = () =>
    run(async () => {
      await editBankQuestion(q.id, {
        text,
        answer,
        explanation,
        ...(q.type === "mcq" ? { options: options.split("\n").map((o) => o.trim()).filter(Boolean) } : {}),
        // A question the reports took out of drills goes back in once it's fixed.
        ...(reported.pulled ? { status: "live" as const } : {}),
      });
      await resolveQuestionReports(q.id, "fixed");
    });

  return (
    <Card className="gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Tag tone="warn">
          <Flag size={13} className="mr-1" aria-hidden="true" /> {reported.reports.length} report{reported.reports.length === 1 ? "" : "s"}
        </Tag>
        <Tag>
          {q.subject} · {q.level}
        </Tag>
        <Tag>{q.topic}</Tag>
        <Tag tone="info">{SOURCE_LABEL[q.source]}</Tag>
        {reported.pulled && <Tag tone="danger">Taken out of drills</Tag>}
        <QuestionIdTag id={q.id} />
      </div>
      <ul className="flex flex-col gap-1.5 text-[14px]">
        {reported.reports.slice(0, 10).map((r) => (
          <li key={r.id}>
            <span className="font-medium">{REASON_LABEL[r.reason] ?? r.reason}</span>
            {r.note && <span>: &ldquo;{r.note}&rdquo;</span>}
            <span className="text-muted">
              {" "}
              · {r.studentName}, {formatDate(r.createdAt)}
            </span>
          </li>
        ))}
      </ul>
      {editing ? (
        <div className="flex flex-col gap-3">
          <Field label="Question">
            <Textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} />
          </Field>
          {q.type === "mcq" && (
            <Field label="Options" hint="One per line">
              <Textarea rows={4} value={options} onChange={(e) => setOptions(e.target.value)} />
            </Field>
          )}
          <Field label="Answer and marking points">
            <Textarea rows={2} value={answer} onChange={(e) => setAnswer(e.target.value)} />
          </Field>
          <Field label="Explanation">
            <Textarea rows={2} value={explanation} onChange={(e) => setExplanation(e.target.value)} />
          </Field>
        </div>
      ) : (
        <>
          <QuestionBody question={q} />
          <p className="text-[14px]">
            <span className="text-muted">Answer: </span>
            {q.answer || "(none)"}
          </p>
        </>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <Button size="sm" variant="quiet" disabled={busy} onClick={() => void run(() => deleteBankQuestion(q.id))}>
          <Trash2 size={15} aria-hidden="true" /> Remove question
        </Button>
        <Button size="sm" variant="quiet" disabled={busy} onClick={() => void run(() => resolveQuestionReports(q.id, "dismissed"))}>
          Nothing wrong
        </Button>
        {editing ? (
          <Button size="sm" variant="primary" disabled={busy || !text.trim()} onClick={() => void save()}>
            <Check size={15} aria-hidden="true" /> Save fix
          </Button>
        ) : (
          <Button size="sm" variant="primary" onClick={() => setEditing(true)}>
            Fix it
          </Button>
        )}
      </div>
    </Card>
  );
}

/* ---------- generating more like the bank's ---------- */

const GENERATE_DIFFICULTY: ReadonlyArray<{ value: "any" | "1" | "2" | "3"; label: string }> = [{ value: "any", label: "Mixed" }, ...DIFFICULTY];

function GenerateCard({ subject, level, onDone }: { subject: string; level: string; onDone: () => void }) {
  const { data: writer } = useSWR(keys.questionWriter, getQuestionWriter);
  const { data: cover } = useSWR(keys.coverage(subject, level), () => bankCoverage(subject, level));
  const [topic, setTopic] = useState("");
  const [count, setCount] = useState("10");
  const [difficulty, setDifficulty] = useState<"any" | "1" | "2" | "3">("any");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ text: string; bad?: boolean }>({ text: "" });
  const ready = Boolean(writer?.url && writer.model);

  async function generate(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setStatus({ text: "Your question writer is working. On a home computer this can take a few minutes…" });
    try {
      const done = await generateBankQuestions({
        subject,
        level,
        topic: topic.trim(),
        count: Number(count) || 10,
        ...(difficulty === "any" ? {} : { difficulty: Number(difficulty) as Difficulty }),
      });
      setStatus({
        text:
          `Wrote ${done.added} question${done.added === 1 ? "" : "s"}` +
          (done.modelledOn ? `, modelled on ${done.modelledOn} from the bank` : " from the topic alone (the bank has none on it yet)") +
          ". Check them in the review queue below.",
      });
      onDone();
    } catch (e) {
      setStatus({ text: e instanceof Error ? e.message : "Couldn't generate questions.", bad: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardTitle description="Writes new questions with answers that test the same skills as the bank's questions on a topic, with different numbers and situations. They're written by your private question writer, so the bank's questions never leave your own machines, and they wait in review.">
        Generate more like these
      </CardTitle>
      {!ready ? (
        <p className="text-[14px] text-muted">Set up your private question writer at the bottom of this page first.</p>
      ) : (
        <form onSubmit={generate} className="flex flex-col gap-3">
          <div className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,90px)_auto]">
            <Field label="Topic">
              <Input required list="bank-topics" value={topic} onChange={(e) => setTopic(e.target.value)} />
            </Field>
            <Field label="How many">
              <Input type="number" min={1} max={20} value={count} onChange={(e) => setCount(e.target.value)} />
            </Field>
            <Segmented label="Difficulty" options={GENERATE_DIFFICULTY} value={difficulty} onChange={setDifficulty} />
          </div>
          <datalist id="bank-topics">
            {cover?.map((c) => (
              <option key={c.topic} value={c.topic} />
            ))}
          </datalist>
          <div className="flex flex-wrap items-center justify-end gap-3">
            <StatusNote tone={status.bad ? "bad" : "good"}>{status.text}</StatusNote>
            <Button type="submit" variant="primary" disabled={busy || !topic.trim()}>
              <Sparkles size={15} aria-hidden="true" /> {busy ? "Writing…" : "Generate"}
            </Button>
          </div>
        </form>
      )}
    </Card>
  );
}

/* ---------- the private question writer ---------- */

function WriterCard() {
  const { data, mutate } = useSWR(keys.questionWriter, getQuestionWriter);
  return (
    <Card>
      <CardTitle description="A model you run yourself, on your computer or a rented GPU, that writes the bank's new questions: Ollama, vLLM, llama.cpp, LM Studio or anything with an OpenAI-compatible API. Once it's set up, every question the app writes (here, and when a drill or paper runs short) comes from it, and the bank's questions are only ever sent to it, never to the shared AI.">
        Private question writer
      </CardTitle>
      {data && <WriterForm key={`${data.url}|${data.model}|${data.keyLast4}|${data.maxTokens}`} saved={data} onSaved={(w) => void mutate(w, { revalidate: false })} />}
    </Card>
  );
}

function WriterForm({ saved, onSaved }: { saved: WriterSettings; onSaved: (w: WriterSettings) => void }) {
  const [url, setUrl] = useState(saved.url);
  const [model, setModel] = useState(saved.model);
  const [maxTokens, setMaxTokens] = useState(String(saved.maxTokens));
  const [newKey, setNewKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      onSaved(await saveQuestionWriter({ url: url.trim(), model: model.trim(), maxTokens: Number(maxTokens) || undefined, ...(newKey ? { newKey } : {}) }));
      setNote(url.trim() ? "Saved" : "Turned off");
    } catch {
      /* the message is shown by ErrorToast */
    } finally {
      setBusy(false);
    }
  }

  async function test() {
    setNote("Testing…");
    setNote(await testQuestionWriter({ url: url.trim(), ...(newKey ? { newKey } : {}) }));
  }

  async function clearKey() {
    onSaved(await saveQuestionWriter({ url: url.trim(), model: model.trim(), clearKey: true }));
    setNote("Key removed");
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Address" hint="For example http://10.0.0.5:11434/v1 for Ollama, or your GPU's address through a private network or SSH tunnel">
          <Input value={url} placeholder="http://…" onChange={(e) => setUrl(e.target.value)} />
        </Field>
        <Field label="Model" hint="The model name the server uses, e.g. qwen2.5:32b-instruct">
          <Input value={model} onChange={(e) => setModel(e.target.value)} />
        </Field>
      </div>
      <Field
        label="Longest reply, in tokens"
        hint="Includes a thinking model's working. Keep it below the context length your server was started with, less about 4,000 for the question."
      >
        <Input type="number" min={1000} max={200000} step={1000} value={maxTokens} onChange={(e) => setMaxTokens(e.target.value)} />
      </Field>
      <Field label="Key (optional)" hint={saved.keyLast4 ? `A key ending ${saved.keyLast4} is saved. Type a new one to replace it.` : "Only if your server asks for one."}>
        <Input type="password" autoComplete="off" value={newKey} onChange={(e) => setNewKey(e.target.value)} />
      </Field>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <StatusNote tone={note.startsWith("Couldn") ? "bad" : "good"}>{note}</StatusNote>
        {saved.keyLast4 && (
          <Button type="button" size="sm" variant="quiet" disabled={busy} onClick={() => void clearKey()}>
            Remove key
          </Button>
        )}
        <Button type="button" variant="quiet" disabled={busy || !url.trim()} onClick={() => void test()}>
          Test
        </Button>
        <Button type="submit" variant="primary" disabled={busy || (Boolean(url.trim()) && !model.trim())}>
          Save
        </Button>
      </div>
    </form>
  );
}

/* ---------- question templates ---------- */

function TemplatesSection({ subject, level, onChange }: { subject: string; level: string; onChange: () => void }) {
  const { data, error, isLoading, mutate } = useSWR(keys.templates(subject, level), () => listTemplates(subject, level));
  const { data: cover } = useSWR(keys.coverage(subject, level), () => bankCoverage(subject, level));
  const live = data?.filter((t) => t.status === "live") ?? [];
  const topics = [...new Set([...(cover ?? []).map((c) => c.topic), ...(data ?? []).map((t) => t.topic)])].sort();
  const changed = () => {
    void mutate();
    onChange();
  };

  return (
    <Section title="Question templates" count={data?.length}>
      <p className="text-[14px] text-muted">
        A template is a question pattern whose numbers change every time, with the answer worked out by the app, so it&apos;s always right. Your Pro tier&apos;s model
        writes them; you approve each one after checking its sample questions. Drills that run short of bank questions make new ones from approved templates.
      </p>
      <datalist id="template-topics">
        {topics.map((t) => (
          <option key={t} value={t} />
        ))}
      </datalist>
      {subject === "Mathematics" && /^Primary [1-6]$/.test(level) && <StarterTemplatesCard subject={subject} level={level} onDone={changed} />}
      <WriteTemplatesCard subject={subject} level={level} onDone={changed} />
      {live.length > 0 && <FillCard subject={subject} level={level} topics={[...new Set(live.map((t) => t.topic))].sort()} onDone={changed} />}
      {error && <ErrorNote>Couldn&apos;t load the templates.</ErrorNote>}
      {isLoading && <LoadingRows count={2} />}
      {data && data.length === 0 && <EmptyState>No templates for {subject} · {level} yet.</EmptyState>}
      {data && data.length > 0 && (
        <div className="flex flex-col gap-3">
          {data.map((t) => (
            <TemplateCard key={t.id} template={t} onChange={changed} />
          ))}
        </div>
      )}
    </Section>
  );
}

/** Adds the app's ready-made Primary Maths templates for this level, waiting for review. */
function StarterTemplatesCard({ subject, level, onDone }: { subject: string; level: string; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ text: string; bad?: boolean }>({ text: "" });

  async function add() {
    setBusy(true);
    try {
      const done = await addStarterTemplates(subject, level);
      setStatus(
        done.added
          ? { text: `Added ${done.added} template${done.added === 1 ? "" : "s"} to check below.${done.skipped ? ` ${done.skipped} were already here.` : ""}` }
          : { text: "All of this level's starter templates are already here." }
      );
      onDone();
    } catch (e) {
      setStatus({ text: e instanceof Error ? e.message : "Couldn't add them.", bad: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardTitle description="About three templates a topic, written for this level's syllabus and checked to work. They wait below for you to approve, like any other template.">
        Starter templates for {level} Maths
      </CardTitle>
      <div className="flex flex-wrap items-center justify-end gap-3">
        <StatusNote tone={status.bad ? "bad" : "good"}>{status.text}</StatusNote>
        <Button variant="primary" disabled={busy} onClick={() => void add()}>
          <Plus size={15} aria-hidden="true" /> {busy ? "Adding…" : "Add starter templates"}
        </Button>
      </div>
    </Card>
  );
}

function WriteTemplatesCard({ subject, level, onDone }: { subject: string; level: string; onDone: () => void }) {
  const [topic, setTopic] = useState("");
  const [count, setCount] = useState("3");
  const [difficulty, setDifficulty] = useState<"any" | "1" | "2" | "3">("any");
  const [showExamples, setShowExamples] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ text: string; bad?: boolean; notes?: string[] }>({ text: "" });

  async function write(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setStatus({ text: "Writing templates…" });
    try {
      const done = await writeTemplates({
        subject,
        level,
        topic: topic.trim(),
        count: Number(count) || 3,
        showExamples,
        ...(difficulty === "any" ? {} : { difficulty: Number(difficulty) as Difficulty }),
      });
      setStatus({
        text: `${done.added} template${done.added === 1 ? "" : "s"} ready to check below.${done.rejected.length ? ` ${done.rejected.length} didn't work and were left out:` : ""}`,
        bad: done.added === 0,
        notes: done.rejected,
      });
      onDone();
    } catch (e) {
      setStatus({ text: e instanceof Error ? e.message : "Couldn't write templates.", bad: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardTitle description="Uses the model set for the Pro tier on AI tiers. It's given the subject, level and topic only, unless you tick the box.">Write templates</CardTitle>
      <form onSubmit={write} className="flex flex-col gap-3">
        <div className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,90px)_auto]">
          <Field label="Topic">
            <Input required list="template-topics" value={topic} onChange={(e) => setTopic(e.target.value)} />
          </Field>
          <Field label="How many">
            <Input type="number" min={1} max={5} value={count} onChange={(e) => setCount(e.target.value)} />
          </Field>
          <Segmented label="Difficulty" options={GENERATE_DIFFICULTY} value={difficulty} onChange={setDifficulty} />
        </div>
        <label className="flex items-start gap-2 text-[14px]">
          <input type="checkbox" className="mt-1" checked={showExamples} onChange={(e) => setShowExamples(e.target.checked)} />
          <span>
            Show it up to 4 of this topic&apos;s bank questions, so the templates match your style.{" "}
            <span className="text-muted">Those questions are sent to the hosted model.</span>
          </span>
        </label>
        <div className="flex flex-wrap items-center justify-end gap-3">
          <StatusNote tone={status.bad ? "bad" : "good"}>{status.text}</StatusNote>
          <Button type="submit" variant="primary" disabled={busy || !topic.trim()}>
            <Sparkles size={15} aria-hidden="true" /> {busy ? "Writing…" : "Write templates"}
          </Button>
        </div>
        {status.notes && status.notes.length > 0 && (
          <ul className="flex list-disc flex-col gap-1 pl-5 text-[13px] text-muted">
            {status.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        )}
      </form>
    </Card>
  );
}

function FillCard({ subject, level, topics, onDone }: { subject: string; level: string; topics: string[]; onDone: () => void }) {
  const { data: writer } = useSWR(keys.questionWriter, getQuestionWriter);
  const [topic, setTopic] = useState("");
  const [per, setPer] = useState("5");
  const [reword, setReword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ text: string; bad?: boolean }>({ text: "" });
  const canReword = Boolean(writer?.url && writer.model);

  async function fill(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setStatus({ text: reword ? "Making questions and rewording them on your writer…" : "Making questions…" });
    try {
      const done = await fillFromTemplates({ subject, level, perTemplate: Number(per) || 5, reword: reword && canReword, ...(topic ? { topic } : {}) });
      setStatus({ text: `Added ${done.added} question${done.added === 1 ? "" : "s"} to the bank${reword ? `, ${done.reworded} reworded` : ""}.` });
      onDone();
    } catch (e) {
      setStatus({ text: e instanceof Error ? e.message : "Couldn't make questions.", bad: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardTitle description="Adds questions from approved templates straight to the bank. Their answers are worked out by the app, so they don't need review.">
        Make questions from templates
      </CardTitle>
      <form onSubmit={fill} className="flex flex-col gap-3">
        <div className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,120px)]">
          <Field label="Topic">
            <Select options={["All topics", ...topics]} value={topic || "All topics"} onChange={(e) => setTopic(e.target.value === "All topics" ? "" : e.target.value)} />
          </Field>
          <Field label="Per template">
            <Input type="number" min={1} max={20} value={per} onChange={(e) => setPer(e.target.value)} />
          </Field>
        </div>
        <label className="flex items-start gap-2 text-[14px]">
          <input type="checkbox" className="mt-1" disabled={!canReword} checked={reword && canReword} onChange={(e) => setReword(e.target.checked)} />
          <span>
            Reword them with my private question writer, so they don&apos;t all read the same.{" "}
            <span className="text-muted">{canReword ? "A rewording that changes any number is thrown away." : "Set up the private question writer below first."}</span>
          </span>
        </label>
        <div className="flex flex-wrap items-center justify-end gap-3">
          <StatusNote tone={status.bad ? "bad" : "good"}>{status.text}</StatusNote>
          <Button type="submit" variant="primary" disabled={busy}>
            {busy ? "Making…" : "Make questions"}
          </Button>
        </div>
      </form>
    </Card>
  );
}

/** A template as the admin edits it: everything but the app's own fields. */
function specOf(t: QuestionTemplate) {
  const { topic, difficulty, type, text, vars, rules, answer, answerText, distractors, explanation, marks } = t;
  return { topic, difficulty, type, text, vars, rules, answer, answerText, ...(distractors ? { distractors } : {}), ...(explanation ? { explanation } : {}), marks };
}

function TemplateCard({ template: t, onChange }: { template: QuestionTemplate; onChange: () => void }) {
  const [editing, setEditing] = useState(false);
  const [json, setJson] = useState(() => JSON.stringify(specOf(t), null, 2));
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  async function run(work: () => Promise<unknown>) {
    setBusy(true);
    setProblem("");
    try {
      await work();
      onChange();
      setEditing(false);
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "That didn't work.");
    } finally {
      setBusy(false);
    }
  }

  function save() {
    let parsed: unknown;
    try {
      parsed = JSON.parse(json);
    } catch {
      setProblem("That isn't valid JSON. Check for a missing comma or quote.");
      return;
    }
    void run(() => editTemplate(t.id, parsed));
  }

  return (
    <Card className="gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Tag tone={t.status === "live" ? "good" : "warn"}>{t.status === "live" ? "Approved" : "Waiting for review"}</Tag>
        <Tag>{t.topic}</Tag>
        <Tag>{DIFFICULTY_LABEL[t.difficulty]}</Tag>
        <Tag>{t.type === "mcq" ? "Multiple choice" : "Short answer"}</Tag>
        {t.made > 0 && <Tag tone="info">{t.made} made</Tag>}
      </div>
      {editing ? (
        <Field label="Template (JSON)" hint="Blanks: pick, min/max/step or calc. Saving checks it still makes questions.">
          <Textarea rows={16} className="font-mono text-[13px]" value={json} onChange={(e) => setJson(e.target.value)} />
        </Field>
      ) : (
        <>
          <p className="rounded-xl bg-canvas/60 px-3 py-2 font-mono text-[13px] whitespace-pre-wrap">{t.text}</p>
          <p className="text-[13px] text-muted">
            Answer: <span className="font-mono">{t.answer}</span>
            {t.rules.length > 0 && (
              <>
                {" "}
                · Rules: <span className="font-mono">{t.rules.join(" · ")}</span>
              </>
            )}
          </p>
          {t.samples.length === 0 && <p className="text-[13px] text-danger">This template no longer makes questions. Edit its rules.</p>}
          {t.samples.length > 0 && (
            <div className="flex flex-col gap-2">
              <span className="text-[13px] font-medium">Sample questions</span>
              {t.samples.map((s, i) => (
                <div key={i} className="flex flex-col gap-1 rounded-xl border border-line px-3 py-2 text-[14px]">
                  <Markdown>{s.text}</Markdown>
                  {s.options && <p className="text-muted">Options: {s.options.join(" · ")}</p>}
                  <p>
                    <span className="text-muted">Answer: </span>
                    {s.answer}
                  </p>
                </div>
              ))}
            </div>
          )}
        </>
      )}
      {problem && <ErrorNote>{problem}</ErrorNote>}
      <div className="flex flex-wrap justify-end gap-2">
        {editing ? (
          <>
            <Button size="sm" variant="quiet" disabled={busy} onClick={() => setEditing(false)}>
              Cancel
            </Button>
            <Button size="sm" variant="primary" disabled={busy} onClick={save}>
              Save
            </Button>
          </>
        ) : (
          <>
            {t.status === "review" ? (
              <Button size="sm" variant="quiet" disabled={busy} onClick={() => void run(() => deleteTemplate(t.id))}>
                <X size={15} aria-hidden="true" /> Reject
              </Button>
            ) : (
              <Button size="sm" variant="quiet" disabled={busy} onClick={() => void run(() => setTemplateStatus(t.id, "retired"))}>
                Retire
              </Button>
            )}
            <Button size="sm" variant="quiet" disabled={busy} onClick={() => setEditing(true)}>
              Edit
            </Button>
            {t.status === "review" && (
              <Button size="sm" variant="primary" disabled={busy || t.samples.length === 0} onClick={() => void run(() => setTemplateStatus(t.id, "live"))}>
                <Check size={15} aria-hidden="true" /> Approve
              </Button>
            )}
          </>
        )}
      </div>
    </Card>
  );
}
