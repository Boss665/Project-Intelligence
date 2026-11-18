"use client";

import { ArrowLeft, Trash2 } from "lucide-react";
import { useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import { Composer } from "@/components/chat/composer";
import { Thread } from "@/components/chat/thread";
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
import { deleteSession, keys, listSessions, replyInSession, startSession } from "@/lib/api";
import { SUBJECTS } from "@/lib/config";
import { useMyPlan } from "@/lib/use-plan";
import type { HelpLevel, TutoringSession } from "@/lib/types";

const HELP = [
  { value: "hints", label: "Hints only" },
  { value: "steps", label: "Step by step" },
  { value: "walkthrough", label: "Full walkthrough" },
] as const;

const SUBJECT_OPTIONS = SUBJECTS.map((s) => ({ value: s, label: s }));

export function TutoringScreen() {
  const { data: sessions, error, isLoading } = useSWR(keys.sessions, listSessions);
  const { mutate } = useSWRConfig();
  const [subject, setSubject] = useState(SUBJECTS[0]);
  const [help, setHelp] = useState<HelpLevel>("steps");
  const [question, setQuestion] = useState("");
  const [starting, setStarting] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);

  const active = sessions?.find((s) => s.id === activeId);
  const { tutoring } = useMyPlan();

  if (!tutoring) {
    return (
      <Page>
        <PageHeader eyebrow="Study tools" title="Tutoring" description="Work through a problem one step at a time with a tutor." />
        <Card>
          <CardTitle description="Your plan doesn't include Tutoring. Ask a parent to switch you to Pro or Max on their Family page.">
            Not on your plan
          </CardTitle>
        </Card>
      </Page>
    );
  }

  async function start() {
    setStarting(true);
    try {
      const session = await startSession({ subject, help, question: question.trim() });
      await mutate(keys.sessions);
      setQuestion("");
      setActiveId(session.id);
    } catch {
      /* the message is shown by ErrorToast */
    } finally {
      setStarting(false);
    }
  }

  async function remove(id: string) {
    await deleteSession(id);
    mutate(keys.sessions);
  }

  if (active) return <SessionView session={active} onBack={() => setActiveId(null)} />;

  return (
    <Page>
      <PageHeader eyebrow="Study tools" title="Tutoring" description="Work through a problem one step at a time with a tutor." />

      <Card>
        <CardTitle>Start a session</CardTitle>
        <Segmented label="Subject" options={SUBJECT_OPTIONS} value={subject} onChange={setSubject} />
        <Field label="What are you stuck on?">
          <Textarea
            rows={3}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Type or paste the question"
            className="min-h-24 resize-y"
          />
        </Field>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <Segmented label="How much help" options={HELP} value={help} onChange={setHelp} />
          <Button variant="primary" onClick={start} disabled={!question.trim() || starting}>
            {starting ? "Starting…" : "Start session"}
          </Button>
        </div>
      </Card>

      <Section title="Continue a session" count={sessions?.length}>
        {error && <ErrorNote>Couldn&apos;t load your sessions.</ErrorNote>}
        {isLoading && <LoadingRows />}
        {sessions && sessions.length === 0 && <EmptyState>No sessions yet.</EmptyState>}
        {sessions && sessions.length > 0 && (
          <List>
            {sessions.map((s) => (
              <ListRow key={s.id} title={s.topic} meta={`${s.subject} · Step ${s.step} of ${s.totalSteps}`}>
                <Button onClick={() => setActiveId(s.id)}>Resume</Button>
                <Button variant="quiet" aria-label={`Delete ${s.topic}`} onClick={() => remove(s.id)}>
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

function SessionView({ session, onBack }: { session: TutoringSession; onBack: () => void }) {
  const { mutate } = useSWRConfig();
  const [pending, setPending] = useState(false);
  const done = session.step >= session.totalSteps;

  async function reply(text: string) {
    setPending(true);
    try {
      await mutate(keys.sessions, async (current: TutoringSession[] | undefined) => {
        const updated = await replyInSession(session.id, text);
        return current?.map((s) => (s.id === updated.id ? updated : s));
      }, { revalidate: false });
    } catch {
      /* the message is shown by ErrorToast */
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex-1 px-5 pt-6 pb-6 sm:px-6">
        <div className="mx-auto flex w-full max-w-[720px] flex-col gap-6">
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="quiet" onClick={onBack}>
              <ArrowLeft size={16} aria-hidden="true" />
              All sessions
            </Button>
            <h1 className="min-w-0 flex-1 truncate font-display text-xl font-semibold">{session.topic}</h1>
            <Tag>{session.subject}</Tag>
            <Tag tone={done ? "info" : "neutral"}>{done ? "Finished" : `Step ${session.step} of ${session.totalSteps}`}</Tag>
          </div>
          <Thread messages={session.messages} pending={pending} />
        </div>
      </div>
      <div className="sticky bottom-0 border-t border-line bg-canvas/95 px-5 py-3 backdrop-blur sm:px-6">
        <div className="mx-auto w-full max-w-[720px]">
          <Composer
            onSend={reply}
            disabled={pending}
            label="Your answer"
            placeholder={done ? "Ask a follow-up question…" : "Type your answer or ask for a hint…"}
            allowFiles={false}
          />
        </div>
      </div>
    </div>
  );
}
