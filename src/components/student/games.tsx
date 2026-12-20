"use client";

import { ArrowLeft, Brain, Calculator, Clock, Gem, Puzzle, Scale, SearchCheck, Trophy } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import { Button, ButtonLink, Card, ErrorNote, LoadingRows, Page, PageHeader, Tag } from "@/components/ui/core";
import { Input } from "@/components/ui/form";
import { finishGame, getGames, keys, startGame } from "@/lib/api";
import { cn } from "@/lib/cn";
import type { GameId, GameInfo, GameResult, GameRound } from "@/lib/types";
import { PointsPop } from "./points-pop";
import { RelaxSection } from "./relax";

const ICONS: Record<GameId, typeof Brain> = {
  "recall-rush": Brain,
  "match-up": Puzzle,
  "number-sprint": Calculator,
  "fact-or-fib": SearchCheck,
  "tip-the-scales": Scale,
};

function BackLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="inline-flex items-center gap-1.5 self-start text-[13px] text-muted hover:text-ink">
      <ArrowLeft size={15} aria-hidden="true" /> {label}
    </Link>
  );
}

export function GamesScreen() {
  const { data, error, isLoading } = useSWR(keys.games, getGames);
  // The server only sends a pass that hasn't run out. Admins play free, to playtest.
  const pass = Boolean(data?.passUntil) || Boolean(data?.unlimited);
  return (
    <Page>
      <BackLink href="/practice" label="Practice" />
      <PageHeader
        eyebrow="Games"
        title="Games"
        description="Games just for a break, with a daily time limit, and quick revision rounds built from your own flashcards and your level's maths."
      />
      <RelaxSection />
      <h2 className="font-display text-xl font-semibold">Revision rounds</h2>
      {error && <ErrorNote>Couldn&apos;t load the games.</ErrorNote>}
      {isLoading && <LoadingRows count={3} />}
      {data && (
        <>
          <p className="text-[14px] text-muted">
            {data.unlimited
              ? "As an admin, every round is free and your points are unlimited, so you can playtest."
              : `${pass ? "Your game pass is on: every round is free." : `A round costs ${data.playCost} points, or get a game pass in the shop.`} Games can earn up to ${data.dailyCap} points a day (${data.earnedToday} so far today). You have ${data.balance} points.`}
          </p>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-3">
            {data.games.map((g) => (
              <GameCard key={g.id} game={g} />
            ))}
          </div>
          {!pass && (
            <ButtonLink href="/practice/shop" size="sm" className="self-start">
              <Gem size={14} aria-hidden="true" /> Get a game pass
            </ButtonLink>
          )}
        </>
      )}
    </Page>
  );
}

function GameCard({ game }: { game: GameInfo }) {
  const Icon = ICONS[game.id];
  return (
    <Card className="gap-3">
      <span className="flex size-11 items-center justify-center rounded-xl bg-accent-soft text-accent-ink">
        <Icon size={20} aria-hidden="true" />
      </span>
      <div className="flex flex-col gap-1">
        <span className="font-display text-lg font-semibold">{game.name}</span>
        <span className="text-[13px] text-muted">{game.description}</span>
      </div>
      <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
        <span className="text-[13px] text-muted">{game.best !== null ? `Best ${game.best} · ${game.plays} played` : "Not played yet"}</span>
        <ButtonLink href={`/practice/games/play?game=${game.id}`} size="sm" variant="primary">
          Play
        </ButtonLink>
      </div>
    </Card>
  );
}

/* ---------- playing a round ---------- */

export function GamePlayScreen() {
  const id = (useSearchParams().get("game") ?? "") as GameId;
  const { data } = useSWR(keys.games, getGames);
  const { mutate } = useSWRConfig();
  const game = data?.games.find((g) => g.id === id);
  const [round, setRound] = useState<GameRound | null>(null);
  const [result, setResult] = useState<GameResult | null>(null);
  const [busy, setBusy] = useState(false);

  async function start() {
    setBusy(true);
    setResult(null);
    try {
      setRound(await startGame(id));
      void mutate(keys.points);
    } catch {
      // ErrorToast says why (no points, or no flashcards yet).
    } finally {
      setBusy(false);
    }
  }

  async function finish(answers: Record<string, string>) {
    if (!round) return;
    try {
      setResult(await finishGame(round.id, answers));
    } catch (e) {
      setResult({ score: 0, correct: 0, total: 0, points: 0, best: 0, note: e instanceof Error ? e.message : "That round couldn't be scored." });
    }
    setRound(null);
    void mutate(keys.games);
    void mutate(keys.points);
  }

  // The server only sends a pass that hasn't run out. Admins play free, to playtest.
  const pass = Boolean(data?.passUntil) || Boolean(data?.unlimited);
  return (
    <Page>
      <BackLink href="/practice/games" label="Games" />
      {data && !game && <ErrorNote>That game doesn&apos;t exist.</ErrorNote>}
      {!data && <LoadingRows count={2} />}
      {game && !round && (
        <Card>
          <PageHeader eyebrow="Game" title={game.name} description={game.description} />
          {result && <ResultPanel result={result} />}
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="primary" disabled={busy} onClick={() => void start()}>
              {busy ? "Getting ready…" : result ? "Play again" : "Start"}
            </Button>
            <span className="text-[13px] text-muted">
              {data?.unlimited ? "Free for admins" : pass ? "Free with your game pass" : `Costs ${data?.playCost} points · you have ${data?.balance}`}
            </span>
          </div>
        </Card>
      )}
      {round && <Round key={round.id} round={round} onFinish={(answers) => void finish(answers)} />}
    </Page>
  );
}

function ResultPanel({ result }: { result: GameResult }) {
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border border-line px-4 py-3" role="status">
      <span className="flex flex-col">
        <span className="text-[13px] text-muted">Score</span>
        <span className="font-display text-3xl font-semibold tabular-nums">{result.score}</span>
      </span>
      <span className="text-[14px] text-muted">
        {result.correct} right{result.total ? ` of ${result.total}` : ""}
      </span>
      <span className="inline-flex items-center gap-1.5 text-[14px] text-muted">
        <Trophy size={15} aria-hidden="true" /> Best {result.best}
      </span>
      <PointsPop points={result.points} />
      {result.note && <p className="basis-full text-[13px] text-muted">{result.note}</p>}
    </div>
  );
}

/** The clock and the answers, for any of the games. Time up hands the answers in. */
function Round({ round, onFinish }: { round: GameRound; onFinish: (answers: Record<string, string>) => void }) {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [left, setLeft] = useState(round.seconds);
  const latest = useRef({ answers, onFinish, done: false });
  useEffect(() => {
    latest.current.answers = answers;
    latest.current.onFinish = onFinish;
  });

  function done() {
    if (latest.current.done) return;
    latest.current.done = true;
    latest.current.onFinish(latest.current.answers);
  }

  useEffect(() => {
    const ends = Date.now() + round.seconds * 1000;
    const timer = window.setInterval(() => {
      const s = Math.max(0, Math.ceil((ends - Date.now()) / 1000));
      setLeft(s);
      if (s === 0) {
        window.clearInterval(timer);
        done();
      }
    }, 250);
    return () => window.clearInterval(timer);
  }, [round.seconds]);

  const answer = (id: string, value: string) => setAnswers((a) => ({ ...a, [id]: value }));
  return (
    <Card>
      <div className="flex items-center justify-between gap-3">
        <span className="text-[13px] text-muted first-letter:uppercase">{round.source}</span>
        <span className={cn("inline-flex items-center gap-1.5 font-display text-xl font-semibold tabular-nums", left <= 10 && "text-warn-ink")} aria-live="off">
          <Clock size={17} aria-hidden="true" /> {left}s
        </span>
      </div>
      {round.game === "match-up" ? (
        <MatchUp round={round} answers={answers} onAnswer={answer} onDone={done} />
      ) : (
        <OneAtATime round={round} answers={answers} onAnswer={answer} onDone={done} />
      )}
    </Card>
  );
}

/** Recall Rush, Number Sprint, Fact or Fib and Tip the Scales: one prompt after another until time runs out. */
function OneAtATime({
  round,
  answers,
  onAnswer,
  onDone,
}: {
  round: GameRound;
  answers: Record<string, string>;
  onAnswer: (id: string, v: string) => void;
  onDone: () => void;
}) {
  const [index, setIndex] = useState(0);
  const [typed, setTyped] = useState("");
  const prompt = round.prompts[index];
  const next = () => {
    setTyped("");
    if (index + 1 >= round.prompts.length) onDone();
    else setIndex(index + 1);
  };
  const answered = Object.keys(answers).length;

  useEffect(() => {
    if (!prompt?.choices) return;
    const onKey = (e: KeyboardEvent) => {
      // Two choices (left and right) can also be picked with the arrow keys.
      const arrow = prompt.choices!.length === 2 ? { ArrowLeft: 1, ArrowRight: 2 }[e.key] : undefined;
      const n = arrow ?? Number(e.key);
      if (n >= 1 && n <= prompt.choices!.length) {
        onAnswer(prompt.id, String(n - 1));
        next();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!prompt) return null;
  return (
    <div className="flex flex-col gap-4">
      <p className="text-[13px] text-muted">
        Question {index + 1} · {answered} answered
      </p>
      <p className={cn("font-medium", prompt.choices ? "text-lg" : "font-display text-4xl tabular-nums")}>{prompt.prompt}</p>
      {prompt.claim && (
        <p className="rounded-xl border border-dashed border-line-strong px-4 py-3 text-[15px]">
          <span className="block text-xs font-medium tracking-wide text-muted uppercase">Means</span>
          {prompt.claim}
        </p>
      )}
      {prompt.choices ? (
        <div className={cn("grid gap-2", prompt.choices.length === 2 ? "grid-cols-2" : "sm:grid-cols-2")}>
          {prompt.choices.map((c, i) => (
            <Button
              key={i}
              className={cn(
                "h-auto min-h-12 py-2 whitespace-normal",
                round.game === "tip-the-scales" ? "justify-center font-display text-2xl tabular-nums" : "justify-start text-left",
              )}
              onClick={() => {
                onAnswer(prompt.id, String(i));
                next();
              }}
            >
              {round.game !== "tip-the-scales" && <span className="text-muted tabular-nums">{i + 1}</span>} {c}
            </Button>
          ))}
        </div>
      ) : (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!typed.trim()) return;
            onAnswer(prompt.id, typed.trim());
            next();
          }}
        >
          <Input
            autoFocus
            inputMode="decimal"
            aria-label="Your answer"
            className="max-w-48 text-xl tabular-nums"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
          />
          <Button type="submit" variant="primary">
            Enter
          </Button>
          <Button variant="quiet" onClick={next}>
            Skip
          </Button>
        </form>
      )}
      <Button size="sm" variant="quiet" className="self-start" onClick={onDone}>
        Finish now
      </Button>
    </div>
  );
}

/** Match Up: pick a term, then its meaning. Pairs can be undone until all six are matched. */
function MatchUp({
  round,
  answers,
  onAnswer,
  onDone,
}: {
  round: GameRound;
  answers: Record<string, string>;
  onAnswer: (id: string, v: string) => void;
  onDone: () => void;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const matches = round.matches ?? [];
  const pairOf = (matchId: string) => Object.entries(answers).find(([, m]) => m === matchId)?.[0];
  const number = (promptId: string) => round.prompts.findIndex((p) => p.id === promptId) + 1;
  const all = round.prompts.every((p) => answers[p.id]);
  return (
    <div className="flex flex-col gap-4">
      <p className="text-[13px] text-muted">Pick a term, then the meaning that goes with it.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <ul className="flex flex-col gap-2" aria-label="Terms">
          {round.prompts.map((p, i) => (
            <li key={p.id}>
              <button
                type="button"
                aria-pressed={picked === p.id}
                onClick={() => setPicked(picked === p.id ? null : p.id)}
                className={cn(
                  "flex min-h-12 w-full items-center gap-3 rounded-xl border px-3 py-2 text-left text-[15px] transition-colors duration-150",
                  picked === p.id
                    ? "border-accent bg-accent-soft/20"
                    : answers[p.id]
                      ? "border-line bg-hover/60 text-muted"
                      : "border-line-strong/70 hover:bg-hover",
                )}
              >
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-hover text-xs font-semibold tabular-nums">{i + 1}</span>
                {p.prompt}
              </button>
            </li>
          ))}
        </ul>
        <ul className="flex flex-col gap-2" aria-label="Meanings">
          {matches.map((m) => {
            const pair = pairOf(m.id);
            return (
              <li key={m.id}>
                <button
                  type="button"
                  disabled={!picked && !pair}
                  onClick={() => {
                    if (picked) {
                      // Free this meaning from any other term first.
                      if (pair && pair !== picked) onAnswer(pair, "");
                      onAnswer(picked, m.id);
                      setPicked(null);
                    } else if (pair) onAnswer(pair, "");
                  }}
                  className={cn(
                    "flex min-h-12 w-full items-center gap-3 rounded-xl border px-3 py-2 text-left text-[15px] transition-colors duration-150 disabled:cursor-default",
                    pair ? "border-accent/50 bg-accent-soft/10" : "border-line-strong/70 enabled:hover:bg-hover",
                  )}
                >
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-hover text-xs font-semibold tabular-nums">
                    {pair ? number(pair) : ""}
                  </span>
                  {m.text}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="primary" disabled={!all} onClick={onDone}>
          Check my matches
        </Button>
        <Tag>{round.prompts.filter((p) => answers[p.id]).length} of 6 matched</Tag>
      </div>
    </div>
  );
}
