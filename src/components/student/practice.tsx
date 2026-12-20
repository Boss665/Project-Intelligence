"use client";

import {
  Clock,
  Download,
  Flame,
  FileText,
  Gamepad2,
  Gem,
  History,
  Lock,
  Play,
  ShoppingBag,
  Target,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import {
  Button,
  ButtonLink,
  Card,
  CardTitle,
  EmptyState,
  ErrorNote,
  List,
  ListRow,
  LoadingRows,
  Page,
  PageHeader,
  ProgressBar,
  Section,
  Tag,
} from "@/components/ui/core";
import { Input, Segmented } from "@/components/ui/form";
import { Dialog } from "@/components/ui/overlay";
import {
  downloadPapers,
  getMe,
  getPoints,
  keys,
  listStudentPapers,
  paperZipUrl,
  practiceOverview,
  startDrill,
  startPaper,
  unlockPaper,
} from "@/lib/api";
import { EARN } from "@/lib/shop";
import { SUBJECTS } from "@/lib/config";
import type { StudentPaper, TopicMastery } from "@/lib/types";
import { useMyPlan } from "@/lib/use-plan";

/** Real subjects only (the config list can hold a placeholder like "[Your subject]"). */
export const PRACTICE_SUBJECTS = SUBJECTS.filter((s) => !s.startsWith("["));

function masteryLabel(t: TopicMastery) {
  if (t.score === null) return "Not practised yet";
  if (t.score < 40) return "Needs work";
  if (t.score < 70) return "Getting there";
  if (t.score < 90) return "Good";
  return "Strong";
}

function ago(ms: number) {
  const days = Math.floor((Date.now() - ms) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  return `${days} days ago`;
}

export function PracticeScreen() {
  const router = useRouter();
  const [subject, setSubject] = useState(PRACTICE_SUBJECTS[0]);
  const { data: me } = useSWR(keys.me, getMe);
  const overview = useSWR(keys.practice(subject), () =>
    practiceOverview(subject),
  );
  const [starting, setStarting] = useState<string | null>(null);
  const [ownTopic, setOwnTopic] = useState("");
  const [source, setSource] = useState<"bank" | "fresh">("bank");
  const [kind, setKind] = useState<"any" | "word">("any");
  const { practice } = useMyPlan();

  async function drill(topics: string[], key: string) {
    setStarting(key);
    try {
      const session = await startDrill(subject, topics, { fresh: source === "fresh", type: kind });
      router.push(`/practice/session?id=${session.id}`);
    } catch {
      setStarting(null);
    }
  }

  const data = overview.data;
  const tried = data?.topics.filter((t) => t.score !== null) ?? [];

  return (
    <Page>
      <PageHeader
        eyebrow="Study tools"
        title="Practice"
        description={`Short drills on the topics you find hardest, and timed test papers${me?.level ? ` for ${me.level}` : ""}. Every answer you give helps it pick what to practise next.`}
      />
      <PointsCard />
      <Segmented
        label="Subject"
        hideLabel
        options={PRACTICE_SUBJECTS.map((s) => ({ value: s, label: s }))}
        value={subject}
        onChange={setSubject}
      />

      {!practice && (
        <Card>
          <CardTitle description="Drills from the question bank, picked for your weakest topics, come with the Standard and Plus plans. A parent can upgrade on their Family page.">
            Topic drills
          </CardTitle>
        </Card>
      )}
      {practice && (
        <Card>
          <CardTitle
            description={
              tried.length
                ? "Your weakest topics, from your recent answers. A drill is 5 questions, marked as you go."
                : "Start with a drill: it gives you a feel for each topic, and your scores show up here."
            }
          >
            Your weak topics
          </CardTitle>
          <div className="flex flex-wrap items-start gap-x-6 gap-y-3">
            <Segmented
              label="Questions"
              options={[
                { value: "bank", label: "From the bank" },
                { value: "fresh", label: "Fresh, written for you" },
              ]}
              value={source}
              onChange={setSource}
            />
            <Segmented
              label="Kind"
              options={[
                { value: "any", label: "Any" },
                { value: "word", label: "Word problems" },
              ]}
              value={kind}
              onChange={setKind}
            />
          </div>
          {source === "fresh" && (
            <p className="text-[13px] text-muted">
              The AI writes new questions aimed at your weak topics and level. It uses the Standard AI, so it counts towards your AI usage, and your teacher checks the
              questions afterwards.
            </p>
          )}
          {overview.error && (
            <ErrorNote>Couldn&apos;t load your topics.</ErrorNote>
          )}
          {overview.isLoading && <LoadingRows count={2} />}
          {data && data.topics.length === 0 && (
            <EmptyState>
              There are no {subject} questions for your level yet. Type a topic
              below and the AI will write a drill for you.
            </EmptyState>
          )}
          {data && data.weak.length > 0 && (
            <div className="flex flex-col gap-4">
              {data.topics
                .filter((t) => data.weak.includes(t.topic))
                .map((t) => (
                  <TopicRow
                    key={t.topic}
                    topic={t}
                    busy={starting !== null}
                    starting={starting === t.topic}
                    onPractise={() => void drill([t.topic], t.topic)}
                  />
                ))}
              <div className="flex justify-end">
                <Button
                  variant="primary"
                  disabled={starting !== null}
                  onClick={() => void drill(data.weak, "weak")}
                >
                  <Target size={16} aria-hidden="true" />{" "}
                  {starting === "weak"
                    ? "Getting questions…"
                    : "Practise these"}
                </Button>
              </div>
            </div>
          )}
          <form
            className="flex flex-wrap items-center gap-2 border-t border-line pt-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (ownTopic.trim()) void drill([ownTopic.trim()], "own");
            }}
          >
            <Input
              className="min-w-0 flex-[1_1_220px]"
              aria-label="Another topic to practise"
              placeholder="Or practise another topic, e.g. Ratio"
              value={ownTopic}
              onChange={(e) => setOwnTopic(e.target.value)}
            />
            <Button
              type="submit"
              disabled={starting !== null || !ownTopic.trim()}
            >
              {starting === "own" ? "Getting questions…" : "Start drill"}
            </Button>
          </form>
        </Card>
      )}

      <PapersSection subject={subject} />

      {data && data.topics.length > data.weak.length && (
        <Section title="All topics" count={data.topics.length}>
          <Card className="gap-4">
            {data.topics
              .filter((t) => !data.weak.includes(t.topic))
              .map((t) => (
                <TopicRow
                  key={t.topic}
                  topic={t}
                  busy={starting !== null}
                  starting={starting === t.topic}
                  onPractise={() => void drill([t.topic], t.topic)}
                />
              ))}
          </Card>
        </Section>
      )}

      {data && data.recent.length > 0 && (
        <Section title="Recent practice">
          <List>
            {data.recent.map((s) => (
              <ListRow
                key={s.id}
                leading={
                  s.kind === "paper" ? (
                    <FileText size={18} />
                  ) : (
                    <Target size={18} />
                  )
                }
                title={s.title}
                meta={`${s.kind === "paper" ? "Test paper" : "Drill"} · ${ago(s.startedAt)}${s.finishedAt ? ` · ${s.score} / ${s.maxScore} marks` : " · not finished"}`}
              >
                <Button
                  size="sm"
                  variant="quiet"
                  onClick={() => router.push(`/practice/session?id=${s.id}`)}
                >
                  {s.finishedAt ? "Review" : "Carry on"}
                </Button>
              </ListRow>
            ))}
          </List>
        </Section>
      )}
    </Page>
  );
}

function PointsCard() {
  const { data } = useSWR(keys.points, getPoints);
  const [historyOpen, setHistoryOpen] = useState(false);
  if (!data) return null;
  const { current, best, today } = data.streak;
  return (
    <Card className="gap-4">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="flex items-center gap-3">
          <span className="flex size-11 items-center justify-center rounded-xl bg-accent-soft text-accent-ink">
            <Gem size={20} aria-hidden="true" />
          </span>
          <span className="flex flex-col">
            <span className="font-display text-2xl leading-tight font-semibold tabular-nums">
              {data.unlimited ? "Unlimited" : data.balance.toLocaleString("en-SG")}
            </span>
            <span className="text-[13px] text-muted">points</span>
          </span>
        </div>
        <div className="flex items-center gap-3">
          <span
            className={`flex size-11 items-center justify-center rounded-xl ${today ? "bg-[oklch(0.78_0.16_55/0.16)] text-[oklch(0.82_0.15_55)]" : "bg-hover text-muted"}`}
          >
            <Flame size={20} aria-hidden="true" />
          </span>
          <span className="flex flex-col">
            <span className="font-display text-2xl leading-tight font-semibold tabular-nums">
              {current} {current === 1 ? "day" : "days"}
            </span>
            <span className="text-[13px] text-muted">
              {today
                ? `Streak kept today · best ${best}`
                : current
                  ? "Practise today to keep it"
                  : "Finish a drill to start a streak"}
            </span>
          </span>
        </div>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="quiet"
            onClick={() => setHistoryOpen(true)}
          >
            <History size={15} aria-hidden="true" /> History
          </Button>
          <ButtonLink size="sm" href="/practice/games">
            <Gamepad2 size={15} aria-hidden="true" /> Games
          </ButtonLink>
          <ButtonLink size="sm" variant="primary" href="/practice/shop">
            <ShoppingBag size={15} aria-hidden="true" /> Shop
          </ButtonLink>
        </div>
      </div>
      <p className="text-[13px] text-muted">
        Earn {EARN.correctAnswer} for each right answer, {EARN.finishDrill} for
        a drill, {EARN.finishPaper}+ for a paper and a bonus for your streak. Up
        to {data.dailyCap} a day: {data.earnedToday} so far today.
      </p>
      <Dialog
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        title="Points history"
      >
        {data.history.length === 0 ? (
          <p className="text-[15px] text-muted">
            Nothing yet. Answer a question right to earn your first points.
          </p>
        ) : (
          <ul className="flex max-h-[60vh] flex-col gap-1 overflow-y-auto">
            {data.history.map((h, i) => (
              <li
                key={i}
                className="flex items-baseline justify-between gap-3 border-b border-line py-2 text-[15px] last:border-0"
              >
                <span className="flex min-w-0 flex-col">
                  <span className="truncate">{h.label || h.reason}</span>
                  <span className="text-xs text-muted">{ago(h.at)}</span>
                </span>
                <span
                  className={`shrink-0 font-semibold tabular-nums ${h.delta > 0 ? "text-accent" : "text-muted"}`}
                >
                  {h.delta > 0 ? `+${h.delta}` : h.delta}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Dialog>
    </Card>
  );
}

function TopicRow({
  topic,
  busy,
  starting,
  onPractise,
}: {
  topic: TopicMastery;
  busy: boolean;
  starting: boolean;
  onPractise: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <div className="flex min-w-0 flex-[1_1_240px] flex-col gap-1.5">
        <div className="flex items-baseline justify-between gap-3">
          <span className="truncate font-medium">{topic.topic}</span>
          <span className="shrink-0 text-[13px] text-muted tabular-nums">
            {masteryLabel(topic)}
            {topic.score !== null && ` · ${topic.score}%`}
          </span>
        </div>
        <ProgressBar
          value={topic.score ?? 0}
          label={`${topic.topic} mastery`}
        />
      </div>
      <Button size="sm" variant="quiet" disabled={busy} onClick={onPractise}>
        {starting ? "Getting questions…" : "Practise"}
      </Button>
    </div>
  );
}

const FORMATS = [
  { value: "pdf", label: "PDF" },
  { value: "both", label: "PDF + Word" },
] as const;

function PapersSection({ subject }: { subject: string }) {
  const router = useRouter();
  const { data, error, isLoading, mutate } = useSWR(
    keys.studentPapers(subject),
    () => listStudentPapers(subject),
  );
  const { allPapers } = useMyPlan();
  const { mutate: refresh } = useSWRConfig();
  const [unlocking, setUnlocking] = useState<StudentPaper | null>(null);
  const [format, setFormat] = useState<"pdf" | "both">("pdf");
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState("");
  const formats = format === "both" ? ["pdf", "docx"] : ["pdf"];

  async function sit(paper: StudentPaper) {
    setBusy(paper.id);
    try {
      const session = await startPaper(paper.id);
      router.push(`/practice/session?id=${session.id}`);
    } catch {
      setBusy(null);
    }
  }

  async function unlock(paper: StudentPaper) {
    setBusy(paper.id);
    try {
      await unlockPaper(paper.id);
      setUnlocking(null);
      await Promise.all([mutate(), refresh(keys.points)]);
    } catch {
      // The error toast says why (usually not enough points).
    } finally {
      setBusy(null);
    }
  }

  async function downloadSelected() {
    setBusy("zip");
    setProblem("");
    try {
      await downloadPapers(selected, formats);
    } catch (e) {
      setProblem(
        e instanceof Error ? e.message : "Couldn't download those papers.",
      );
    } finally {
      setBusy(null);
    }
  }

  return (
    <Section
      title="Test papers"
      count={data?.length}
      actions={
        data && data.length > 0 ? (
          <Segmented
            label="Download as"
            hideLabel
            options={FORMATS}
            value={format}
            onChange={setFormat}
          />
        ) : undefined
      }
    >
      {!allPapers && (
        <p className="text-[13px] text-muted">
          Your plan includes the L1 papers. Standard and Plus include every
          paper, L1 to L3.
        </p>
      )}
      {error && <ErrorNote>Couldn&apos;t load test papers.</ErrorNote>}
      {isLoading && <LoadingRows count={2} />}
      {data && data.length === 0 && (
        <EmptyState>
          No {subject} test papers for your level yet. Check back soon.
        </EmptyState>
      )}
      {data && data.length > 0 && (
        <>
          <List>
            {data.map((p) => (
              <ListRow
                key={p.id}
                leading={
                  p.locked ? (
                    <Lock size={16} aria-label="Locked" />
                  ) : (
                    <input
                      type="checkbox"
                      className="size-4 accent-[var(--color-accent)]"
                      aria-label={`Select ${p.title} to download`}
                      checked={selected.includes(p.id)}
                      onChange={(e) =>
                        setSelected((list) =>
                          e.target.checked
                            ? [...list, p.id]
                            : list.filter((id) => id !== p.id),
                        )
                      }
                    />
                  )
                }
                title={p.title}
                meta={
                  <span className="inline-flex flex-wrap items-center gap-x-2">
                    <span>
                      L{p.difficulty} · {p.questionCount} questions ·{" "}
                      {p.totalMarks} marks
                    </span>
                    {p.durationMin > 0 && (
                      <span className="inline-flex items-center gap-1">
                        · <Clock size={13} aria-hidden="true" /> {p.durationMin}{" "}
                        min
                      </span>
                    )}
                  </span>
                }
              >
                {p.best !== null && (
                  <Tag tone="good">
                    Best {p.best} / {p.totalMarks}
                  </Tag>
                )}
                {p.locked ? (
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={busy !== null}
                    onClick={() => setUnlocking(p)}
                  >
                    <Lock size={15} aria-hidden="true" /> Unlock ·{" "}
                    {p.unlockCost} points
                  </Button>
                ) : (
                  <>
                    <a
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-[13px] text-ink hover:bg-hover"
                      href={paperZipUrl(p.id, formats)}
                      aria-label={`Download ${p.title} as a zip`}
                    >
                      <Download size={15} aria-hidden="true" /> .zip
                    </a>
                    <Button
                      size="sm"
                      variant={p.openSessionId ? "primary" : "ghost"}
                      disabled={busy !== null}
                      onClick={() => void sit(p)}
                    >
                      <Play size={15} aria-hidden="true" />{" "}
                      {busy === p.id
                        ? "Opening…"
                        : p.openSessionId
                          ? "Carry on"
                          : p.best !== null
                            ? "Sit again"
                            : "Start"}
                    </Button>
                  </>
                )}
              </ListRow>
            ))}
          </List>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[13px] text-muted">
              The zip has the paper to print. Its answers are added once
              you&apos;ve handed the paper in here.
            </p>
            <Button
              size="sm"
              disabled={selected.length === 0 || busy !== null}
              onClick={() => void downloadSelected()}
            >
              <Download size={15} aria-hidden="true" />{" "}
              {busy === "zip"
                ? "Zipping…"
                : `Download ${selected.length || ""} selected`.replace(
                    "  ",
                    " ",
                  )}
            </Button>
          </div>
          {problem && <ErrorNote>{problem}</ErrorNote>}
        </>
      )}
      <Dialog
        open={unlocking !== null}
        onClose={() => setUnlocking(null)}
        title={`Unlock ${unlocking?.title ?? "paper"}?`}
      >
        <p className="text-[15px] text-ink/90">
          This uses {unlocking?.unlockCost} of your points. Once it&apos;s
          unlocked you can sit it and download it as often as you like.
        </p>
        <div className="flex justify-end gap-2">
          <Button variant="quiet" onClick={() => setUnlocking(null)}>
            Not now
          </Button>
          <Button
            variant="primary"
            disabled={busy !== null}
            onClick={() => unlocking && void unlock(unlocking)}
          >
            {busy ? "Unlocking…" : `Unlock for ${unlocking?.unlockCost} points`}
          </Button>
        </div>
      </Dialog>
    </Section>
  );
}
