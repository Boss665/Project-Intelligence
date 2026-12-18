"use client";

import { ArrowLeft, Check, Clock, Download, Flag, X } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import { Button, Card, ErrorNote, LoadingRows, Page, PageHeader, ProgressBar, StatusNote, Tag } from "@/components/ui/core";
import { Field, Input, Textarea } from "@/components/ui/form";
import { Markdown } from "@/components/ui/markdown";
import { Dialog } from "@/components/ui/overlay";
import { answerDrill, finishPractice, getPracticeSession, keys, paperZipUrl, reportQuestion, saveResponses } from "@/lib/api";
import { cn } from "@/lib/cn";
import { REPORT_REASONS } from "@/lib/reports";
import type { MarkedAnswer, PracticeQuestion, PracticeSession, ReportReason } from "@/lib/types";
import { PointsPop } from "./points-pop";

const LETTERS = "ABCDEFGH";

export function PracticeSessionScreen() {
  const id = useSearchParams().get("id") ?? "";
  const { data, error, isLoading } = useSWR(id ? keys.practiceSession(id) : null, () => getPracticeSession(id));

  return (
    <Page>
      <Link href="/practice" className="inline-flex items-center gap-1.5 self-start text-[13px] text-muted hover:text-ink">
        <ArrowLeft size={15} aria-hidden="true" /> Practice
      </Link>
      {(error || !id) && <ErrorNote>Couldn&apos;t find that practice session.</ErrorNote>}
      {isLoading && <LoadingRows count={3} />}
      {data && (data.finishedAt ? <Review session={data} /> : data.kind === "drill" ? <Drill key={data.id} session={data} /> : <PaperSitting key={data.id} session={data} />)}
    </Page>
  );
}

/* ---------- answering ---------- */

function QuestionText({ question, number }: { question: PracticeQuestion; number?: number }) {
  return (
    <div className="flex flex-col gap-2 text-[15px]">
      <div className="flex gap-2">
        {number !== undefined && <span className="font-semibold tabular-nums">{number}.</span>}
        <div className="min-w-0 flex-1">
          <Markdown>{question.text}</Markdown>
        </div>
        <span className="shrink-0 text-[13px] text-muted tabular-nums">
          [{question.marks} mark{question.marks === 1 ? "" : "s"}]
        </span>
      </div>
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

function AnswerInput({
  question,
  value,
  onChange,
  disabled,
  marked,
}: {
  question: PracticeQuestion;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  marked?: MarkedAnswer;
}) {
  if (question.type === "mcq" && question.options) {
    const correct = marked ? LETTERS.indexOf(marked.answer.trim()[0]) : -1;
    return (
      <fieldset className="flex flex-col gap-2" disabled={disabled}>
        <legend className="sr-only">Pick one answer</legend>
        {question.options.map((option, i) => {
          const picked = value === String(i);
          return (
            <label
              key={i}
              className={cn(
                "flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 text-[15px] transition-colors duration-150",
                picked ? "border-accent bg-accent-soft/25" : "border-line-strong/70 hover:bg-hover",
                marked && i === correct && "border-accent bg-accent-soft/40",
                marked && picked && i !== correct && "border-danger bg-danger-bg",
                disabled && "cursor-default"
              )}
            >
              <input type="radio" className="sr-only" name={question.id} checked={picked} onChange={() => onChange(String(i))} />
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full border border-line-strong text-[13px] font-semibold">{LETTERS[i]}</span>
              <span>{option}</span>
            </label>
          );
        })}
      </fieldset>
    );
  }
  if (question.type === "short") {
    return <Input aria-label="Your answer" value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} placeholder="Your answer" />;
  }
  return (
    <Textarea
      aria-label="Your answer"
      rows={question.type === "open" ? 6 : 4}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      placeholder={question.parts ? "Answer each part, e.g. (a) … (b) …, and show your working" : "Your answer, with working"}
    />
  );
}

function Result({ marked }: { marked: MarkedAnswer }) {
  const full = marked.marksGot === marked.marksMax;
  const none = marked.marksGot === 0;
  return (
    <div className={cn("flex flex-col gap-2 rounded-xl border px-4 py-3 text-[14px]", full ? "border-accent/50 bg-accent-soft/15" : none ? "border-danger/40 bg-danger-bg/40" : "border-warn-ink/40 bg-warn-bg/40")}>
      <div className="flex items-center gap-2 font-semibold">
        {full ? <Check size={16} aria-hidden="true" /> : none ? <X size={16} aria-hidden="true" /> : null}
        {marked.marksGot} / {marked.marksMax} mark{marked.marksMax === 1 ? "" : "s"}
        {marked.points ? <PointsPop points={marked.points} className="ml-auto" /> : null}
      </div>
      {marked.feedback && <p>{marked.feedback}</p>}
      {marked.answer && (
        <div>
          <span className="text-muted">Answer: </span>
          <Markdown>{marked.answer}</Markdown>
        </div>
      )}
      {marked.explanation && <p className="text-muted">{marked.explanation}</p>}
    </div>
  );
}

/* ---------- reporting a problem with a question ---------- */

/** "Report a problem": tells the admin a question is wrong or unclear. */
function ReportProblem({ sessionId, question }: { sessionId: string; question: PracticeQuestion }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ReportReason>("unclear");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  async function send() {
    setBusy(true);
    try {
      await reportQuestion(sessionId, { questionId: question.id, reason, note });
      setSent(true);
      setOpen(false);
    } catch {
      /* the message is shown by ErrorToast */
    } finally {
      setBusy(false);
    }
  }

  // The question's ID, so a student can quote it when something goes wrong; the admin finds it on the Question bank screen.
  const id = (
    <span className="ml-auto select-all font-mono text-[12px] text-muted" title="Quote this ID if something is wrong with the question">
      ID {question.id}
    </span>
  );
  if (sent)
    return (
      <div className="flex flex-wrap items-center gap-2">
        <StatusNote tone="good">Thanks for telling us. Your teacher will check this question.</StatusNote>
        {id}
      </div>
    );
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="inline-flex items-center gap-1.5 text-[13px] text-muted underline-offset-2 hover:text-ink hover:underline" onClick={() => setOpen(true)}>
          <Flag size={13} aria-hidden="true" /> Report a problem
        </button>
        {id}
      </div>
      <Dialog open={open} onClose={() => setOpen(false)} title="Something wrong with this question?">
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-[14px] font-medium">What&apos;s the problem?</legend>
            {REPORT_REASONS.map((r) => (
              <label
                key={r.value}
                className={cn(
                  "flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 text-[15px]",
                  reason === r.value ? "border-accent bg-accent-soft/25" : "border-line-strong/70 hover:bg-hover"
                )}
              >
                <input type="radio" name={`reason-${question.id}`} checked={reason === r.value} onChange={() => setReason(r.value)} />
                {r.label}
              </label>
            ))}
          </fieldset>
          <Field label="Tell us more (optional)" hint="For example, which part is unclear or what you think the answer should be.">
            <Textarea rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="quiet" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={busy}>
              {busy ? "Sending…" : "Send report"}
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}

/* ---------- drills: one question at a time, marked straight away ---------- */

function Drill({ session }: { session: PracticeSession }) {
  const { mutate } = useSWRConfig();
  const [marked, setMarked] = useState<MarkedAnswer[]>(session.marked);
  const firstOpen = session.questions.findIndex((q) => !session.marked.some((m) => m.questionId === q.id));
  const [index, setIndex] = useState(firstOpen < 0 ? session.questions.length - 1 : firstOpen);
  const [response, setResponse] = useState("");
  const [busy, setBusy] = useState(false);

  const question = session.questions[index];
  const result = marked.find((m) => m.questionId === question.id);
  const done = marked.length;
  const last = index === session.questions.length - 1;

  async function check() {
    setBusy(true);
    try {
      const answer = await answerDrill(session.id, question.id, response);
      setMarked((list) => [...list.filter((m) => m.questionId !== answer.questionId), answer]);
      if (answer.points) void mutate(keys.points);
    } catch {
      /* the message is shown by ErrorToast */
    } finally {
      setBusy(false);
    }
  }

  async function finish() {
    setBusy(true);
    try {
      const finished = await finishPractice(session.id);
      mutate(keys.practiceSession(session.id), finished, { revalidate: false });
      mutate((key) => Array.isArray(key) && String(key[0]).startsWith("practice/"));
      mutate(keys.points);
    } catch {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader eyebrow={`${session.subject} drill`} title={session.title} />
      <div className="flex flex-col gap-1.5">
        <div className="flex justify-between text-[13px] text-muted tabular-nums">
          <span>
            Question {index + 1} of {session.questions.length}
          </span>
          <span>{marked.reduce((n, m) => n + m.marksGot, 0)} marks so far</span>
        </div>
        <ProgressBar value={(100 * done) / session.questions.length} label="Drill progress" />
      </div>
      <Card>
        <div className="flex flex-wrap gap-2">
          <Tag>{question.topic}</Tag>
        </div>
        <QuestionText question={question} />
        <AnswerInput question={question} value={result ? result.response : response} onChange={setResponse} disabled={Boolean(result) || busy} marked={result} />
        {result && <Result marked={result} />}
        <ReportProblem key={question.id} sessionId={session.id} question={question} />
        <div className="flex flex-wrap justify-end gap-2">
          {!result && (
            <Button variant="primary" disabled={busy || !response.trim()} onClick={() => void check()}>
              {busy ? "Marking…" : "Check answer"}
            </Button>
          )}
          {result && !last && (
            <Button
              variant="primary"
              onClick={() => {
                setIndex(index + 1);
                setResponse("");
              }}
            >
              Next question
            </Button>
          )}
          {(result || done === session.questions.length) && last && (
            <Button variant="primary" disabled={busy} onClick={() => void finish()}>
              See how you did
            </Button>
          )}
        </div>
      </Card>
      {!last && !result && (
        <button type="button" className="self-end text-[13px] text-muted underline-offset-2 hover:underline" onClick={() => setIndex(index + 1)}>
          Skip this question
        </button>
      )}
    </>
  );
}

/* ---------- papers: all questions, timed, marked when handed in ---------- */

function formatClock(ms: number) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function PaperSitting({ session }: { session: PracticeSession }) {
  const { mutate } = useSWRConfig();
  const [responses, setResponses] = useState<Record<string, string>>(session.responses);
  const [saved, setSaved] = useState("");
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const dirty = useRef(false);
  const endsAt = session.durationMin > 0 ? session.startedAt + session.durationMin * 60_000 : null;
  const left = endsAt ? endsAt - now : null;
  const handedIn = useRef(false);

  // Answers are saved a couple of seconds after each change.
  useEffect(() => {
    if (!dirty.current) return;
    const timer = setTimeout(() => {
      saveResponses(session.id, responses)
        .then(() => setSaved("All answers saved"))
        .catch(() => setSaved("Couldn't save just now. Your answers are still here."));
    }, 2000);
    return () => clearTimeout(timer);
  }, [responses, session.id]);

  async function handIn() {
    if (handedIn.current) return;
    handedIn.current = true;
    setBusy(true);
    try {
      const finished = await finishPractice(session.id, responses);
      mutate(keys.practiceSession(session.id), finished, { revalidate: false });
      mutate((key) => Array.isArray(key) && String(key[0]).startsWith("practice/"));
      mutate(keys.points);
      window.scrollTo({ top: 0 });
    } catch {
      handedIn.current = false;
      setBusy(false);
    }
  }

  // The clock ticks every second while there's a time limit; at zero, what's there is handed in.
  const latestHandIn = useRef(handIn);
  useEffect(() => {
    latestHandIn.current = handIn;
  });
  useEffect(() => {
    if (!endsAt) return;
    const timer = setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t >= endsAt) void latestHandIn.current();
    }, 1000);
    return () => clearInterval(timer);
  }, [endsAt]);

  const answered = session.questions.filter((q) => (responses[q.id] ?? "").trim()).length;
  const set = (qid: string, value: string) => {
    dirty.current = true;
    setSaved("Saving…");
    setResponses((r) => ({ ...r, [qid]: value }));
  };

  return (
    <>
      <PageHeader eyebrow={`${session.subject} · ${session.level} · test paper`} title={session.title} />
      <div className="sticky top-0 z-10 -mx-2 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-panel/95 px-4 py-3 backdrop-blur">
        {left !== null && (
          <span className={cn("inline-flex items-center gap-1.5 font-semibold tabular-nums", left < 5 * 60_000 && "text-warn-ink")} role="timer" aria-live="off">
            <Clock size={16} aria-hidden="true" /> {formatClock(left)} left
          </span>
        )}
        <span className="text-[13px] text-muted tabular-nums">
          {answered} of {session.questions.length} answered
        </span>
        <StatusNote>{saved}</StatusNote>
        <Button
          size="sm"
          variant="primary"
          className="ml-auto"
          disabled={busy}
          onClick={() => {
            const blank = session.questions.length - answered;
            if (blank === 0 || window.confirm(`${blank} question${blank === 1 ? " is" : "s are"} still blank. Hand in anyway?`)) void handIn();
          }}
        >
          {busy ? "Marking…" : "Hand in"}
        </Button>
      </div>
      {session.questions.map((q, i) => (
        <Card key={q.id} className="gap-3">
          <QuestionText question={q} number={i + 1} />
          <AnswerInput question={q} value={responses[q.id] ?? ""} onChange={(v) => set(q.id, v)} disabled={busy} />
          <ReportProblem sessionId={session.id} question={q} />
        </Card>
      ))}
    </>
  );
}

/* ---------- after: the marks, answers and feedback ---------- */

function Review({ session }: { session: PracticeSession }) {
  const pct = session.maxScore ? Math.round((100 * session.score) / session.maxScore) : 0;
  const byTopic = new Map<string, { got: number; max: number }>();
  for (const m of session.marked) {
    const topic = session.questions.find((q) => q.id === m.questionId)?.topic ?? "Other";
    const t = byTopic.get(topic) ?? { got: 0, max: 0 };
    byTopic.set(topic, { got: t.got + m.marksGot, max: t.max + m.marksMax });
  }

  return (
    <>
      <PageHeader eyebrow={`${session.subject} ${session.kind === "paper" ? "test paper" : "drill"}`} title={session.title} />
      <Card>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-col gap-1">
            <span className="text-[13px] text-muted">Your score</span>
            <span className="font-display text-4xl font-semibold tabular-nums">
              {session.score} <span className="text-xl text-muted">/ {session.maxScore}</span>
            </span>
            <span className="text-[14px] text-muted">
              {pct}%{session.kind === "drill" && session.marked.length < session.questions.length ? ` · ${session.questions.length - session.marked.length} skipped` : ""}
            </span>
            {session.pointsEarned > 0 && <PointsPop points={session.pointsEarned} className="self-start" />}
          </div>
          <div className="flex flex-wrap gap-2">
            {session.kind === "paper" && session.paperId && (
              <a className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-line-strong/80 px-4 text-[15px] hover:bg-hover" href={paperZipUrl(session.paperId, ["pdf"])}>
                <Download size={16} aria-hidden="true" /> Paper and answers (.zip)
              </a>
            )}
            <Link href="/practice" className="inline-flex min-h-11 items-center rounded-xl bg-accent px-4 text-[15px] font-semibold text-on-accent hover:bg-accent-hover">
              Back to Practice
            </Link>
          </div>
        </div>
        {byTopic.size > 1 && (
          <div className="flex flex-col gap-3 border-t border-line pt-4">
            {[...byTopic].map(([topic, t]) => (
              <div key={topic} className="flex flex-col gap-1">
                <div className="flex justify-between text-[14px]">
                  <span>{topic}</span>
                  <span className="text-muted tabular-nums">
                    {t.got} / {t.max}
                  </span>
                </div>
                <ProgressBar value={t.max ? (100 * t.got) / t.max : 0} label={`${topic} score`} />
              </div>
            ))}
          </div>
        )}
      </Card>
      {session.questions.map((q, i) => {
        const marked = session.marked.find((m) => m.questionId === q.id);
        return (
          <Card key={q.id} className="gap-3">
            <QuestionText question={q} number={i + 1} />
            {marked ? (
              <>
                {q.type !== "mcq" && (
                  <p className="rounded-xl bg-canvas/60 px-3 py-2 text-[14px] whitespace-pre-wrap">
                    <span className="text-muted">You wrote: </span>
                    {marked.response || "(blank)"}
                  </p>
                )}
                {q.type === "mcq" && <AnswerInput question={q} value={marked.response} onChange={() => {}} disabled marked={marked} />}
                <Result marked={marked} />
              </>
            ) : (
              <p className="text-[13px] text-muted">Skipped.</p>
            )}
            <ReportProblem sessionId={session.id} question={q} />
          </Card>
        );
      })}
    </>
  );
}
