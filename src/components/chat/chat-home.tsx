"use client";

import {
  BookOpen,
  Calculator,
  FileText,
  FlaskConical,
  GraduationCap,
  Lightbulb,
  ListChecks,
  MessageCircle,
  PenLine,
  Sparkles,
  SquarePen,
  Utensils,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import useSWR, { useSWRConfig } from "swr";
import { BrandMark } from "@/components/brand";
import { ShootingStars } from "@/components/shooting-stars";
import { Button, ErrorNote } from "@/components/ui/core";
import { getMe, keys, sendMessage } from "@/lib/api";
import { chatStore, generalChatStore, useChatMessages } from "@/lib/chat-store";
import { useMyPlan } from "@/lib/use-plan";
import type { Effort, TierId } from "@/lib/types";
import { Composer } from "./composer";
import { Thread } from "./thread";
import { TierPickers, useTierOptions } from "./tier-pickers";

/** Starting points shown on an empty chat. Tapping one sends it. */
type Starter = { icon: LucideIcon; subject: string; text: string };

const STARTERS: Starter[] = [
  { icon: Calculator, subject: "Maths", text: "Show me how to solve a ratio word problem, step by step" },
  { icon: FlaskConical, subject: "Science", text: "Quiz me on the water cycle, one question at a time" },
  { icon: PenLine, subject: "English", text: "Help me plan a composition about an act of kindness" },
  { icon: ListChecks, subject: "Revision", text: "Make me a one-week revision plan for my next test" },
];

const GENERAL_STARTERS: Starter[] = [
  { icon: Lightbulb, subject: "Ideas", text: "Give me five fun things to do with friends this weekend" },
  { icon: Utensils, subject: "Cooking", text: "What's an easy dinner I can cook with eggs and rice?" },
  { icon: Sparkles, subject: "Curious", text: "Why is the sky orange at sunset?" },
  { icon: MessageCircle, subject: "Writing", text: "Help me write a birthday message for my best friend" },
];

const TOOLS: Array<{ href: string; icon: LucideIcon; label: string; hint: string }> = [
  { href: "/study", icon: BookOpen, label: "Study", hint: "Flashcards and quizzes" },
  { href: "/worksheets", icon: FileText, label: "Worksheets", hint: "Practice sheets to print" },
  { href: "/tutoring", icon: GraduationCap, label: "Tutoring", hint: "Step-by-step help" },
];

/** "this morning", "this afternoon" or "tonight", from the student's own clock. */
function usePartOfDay() {
  return useSyncExternalStore(
    noChanges,
    () => {
      const hour = new Date().getHours();
      if (hour >= 5 && hour < 12) return "this morning";
      if (hour >= 12 && hour < 18) return "this afternoon";
      return "tonight";
    },
    () => "tonight"
  );
}

function noChanges() {
  return () => {};
}

/** "study" is study help on the Study home screen; "general" is the Chat site. */
export function ChatHome({ kind = "study" }: { kind?: "study" | "general" }) {
  const general = kind === "general";
  const store = general ? generalChatStore : chatStore;
  const messages = useChatMessages(store);
  const { tutoring } = useMyPlan();
  const tools = TOOLS.filter((t) => tutoring || t.href !== "/tutoring");
  const starters = general ? GENERAL_STARTERS : STARTERS;
  const { mutate } = useSWRConfig();
  const partOfDay = usePartOfDay();
  const { data: me } = useSWR(keys.me, getMe);
  const { allowedIds, fallback } = useTierOptions();
  const [picked, setPicked] = useState<TierId | null>(null);
  const [effort, setEffort] = useState<Effort>("balanced");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const tier = picked && allowedIds.includes(picked) ? picked : fallback;

  async function send(text: string) {
    if (!tier) return;
    setError(null);
    const chatId = store.chatId();
    store.add({ id: crypto.randomUUID(), role: "user", text });
    setPending(true);
    try {
      const reply = await sendMessage({ mode: general ? "general" : "chat", tier, effort, text, chatId });
      store.add(reply);
      mutate(keys.myUsage);
      mutate(keys.chats);
    } catch (e) {
      // A new chat that the plan has no room for: drop the unsent message.
      if ((e as { code?: string }).code === "chat-limit" && !chatId) store.clear();
      setError(e instanceof Error ? e.message : "Something went wrong. Please try again.");
    } finally {
      setPending(false);
    }
  }

  const pickers = (placement: "up" | "down") => (
    <TierPickers tier={tier} effort={effort} onTier={setPicked} onEffort={setEffort} placement={placement} />
  );

  if (messages.length === 0) {
    return (
      <div className="relative flex flex-1 flex-col items-center justify-center overflow-hidden px-5 py-12 sm:px-6">
        <div aria-hidden="true" className="starfield pointer-events-none absolute inset-x-0 top-0 h-[55%] opacity-80" />
        <ShootingStars className="bottom-auto h-[45%] [mask-image:linear-gradient(to_bottom,black_60%,transparent)]" minGap={7000} maxGap={14000} />
        <div className="relative flex w-full max-w-[720px] flex-col gap-8">
          <div className="rise-in flex flex-col items-center gap-3 text-center">
            {/* The lamp comes on: the sun rises over the horizon once as the page opens. */}
            <BrandMark
              className="mark-rise size-12 drop-shadow-[0_8px_24px_oklch(0.84_0.145_80/0.25)]"
              accent={general ? "var(--color-chat)" : undefined}
            />
            <h1 className="font-display text-[clamp(30px,5.4vw,46px)] leading-[1.05] font-semibold text-balance">
              Welcome back{me ? `, ${me.name.split(/\s+/)[0]}` : ""}
            </h1>
            <p className="text-[16.5px] text-muted">{general ? `What's on your mind ${partOfDay}?` : `What are we working on ${partOfDay}?`}</p>
          </div>
          {/* Above the suggestions below, so the Model and Effort menus open over them. */}
          <div className="rise-in relative z-10 flex flex-col gap-2.5 [--i:1]">
            <Composer onSend={send} disabled={pending || !tier} allowFiles={false} />
            {pickers("down")}
            {error && <ErrorNote>{error}</ErrorNote>}
          </div>
          <div className="rise-in flex flex-col gap-3 [--i:2]">
            <span className="eyebrow text-center text-silver-dim">Try asking</span>
            <ul className="grid gap-2 sm:grid-cols-2">
              {starters.map(({ icon: Icon, subject, text }) => (
                <li key={text}>
                  <button
                    type="button"
                    disabled={pending || !tier}
                    onClick={() => send(text)}
                    className="surface group flex min-h-14 w-full items-center gap-3 rounded-xl border border-line px-3.5 py-2.5 text-left transition-[border-color,transform] duration-150 hover:-translate-y-px hover:border-line-strong disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0"
                  >
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-raised text-silver ring-1 ring-line transition-[color,transform] duration-300 ease-out group-hover:-rotate-6 group-hover:scale-110 group-hover:text-accent group-active:scale-95 group-disabled:rotate-0 group-disabled:scale-100">
                      <Icon size={17} aria-hidden="true" />
                    </span>
                    <span className="flex min-w-0 flex-col">
                      <span className="text-xs text-muted">{subject}</span>
                      <span className="text-[14.5px] leading-snug">{text}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
          {!general && (
          <nav aria-label="Study tools" className={`rise-in grid gap-2 [--i:3] ${tools.length === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
            {tools.map(({ href, icon: Icon, label, hint }) => (
              <Link
                key={href}
                href={href}
                className="group flex flex-col items-center gap-1 rounded-xl px-2 py-3 text-center transition-colors duration-150 hover:bg-hover"
              >
                <Icon
                  size={18}
                  className="text-silver transition-transform duration-300 ease-out group-hover:-translate-y-0.5 group-hover:scale-110"
                  aria-hidden="true"
                />
                <span className="text-[14px] font-medium">{label}</span>
                <span className="hidden text-xs text-muted sm:block">{hint}</span>
              </Link>
            ))}
          </nav>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex-1 px-5 pt-8 pb-6 sm:px-6">
        <div className="mx-auto w-full max-w-[720px]">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h1 className={general ? "font-display text-lg font-semibold" : "sr-only"}>Chat</h1>
            {general && (
              <Button variant="quiet" onClick={() => store.clear()} disabled={pending}>
                <SquarePen size={16} aria-hidden="true" />
                New chat
              </Button>
            )}
          </div>
          <Thread messages={messages} pending={pending} />
        </div>
      </div>
      <div className="sticky bottom-0 border-t border-line bg-canvas/80 px-5 py-3 backdrop-blur-md sm:px-6">
        <div className="mx-auto flex w-full max-w-[720px] flex-col gap-2">
          {error && <ErrorNote>{error}</ErrorNote>}
          <Composer onSend={send} disabled={pending || !tier} placeholder="Reply…" allowFiles={false} />
          {pickers("up")}
        </div>
      </div>
    </div>
  );
}
