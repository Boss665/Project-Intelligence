"use client";

import { useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import { ErrorNote } from "@/components/ui/core";
import { getMe, keys, sendMessage } from "@/lib/api";
import { chatStore, useChatMessages } from "@/lib/chat-store";
import type { Effort, TierId } from "@/lib/types";
import { Composer } from "./composer";
import { Thread } from "./thread";
import { TierPickers, useTierOptions } from "./tier-pickers";

export function ChatHome() {
  const messages = useChatMessages();
  const { mutate } = useSWRConfig();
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
    const history = chatStore.get();
    chatStore.add({ id: crypto.randomUUID(), role: "user", text });
    setPending(true);
    try {
      const reply = await sendMessage({ mode: "chat", tier, effort, text, history });
      chatStore.add(reply);
      mutate(keys.myUsage);
    } catch (e) {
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
      <div className="flex flex-1 flex-col items-center justify-center px-5 py-12 sm:px-6">
        <div className="flex w-full max-w-[720px] flex-col gap-7">
          <div className="flex flex-col items-center gap-2 text-center">
            <h1 className="font-display text-[clamp(28px,5vw,40px)] leading-tight font-semibold tracking-tight">
              Welcome back{me ? `, ${me.name}` : ""}
            </h1>
            <p className="text-base text-muted">What are we working on today?</p>
          </div>
          <div className="flex flex-col gap-2.5">
            <Composer onSend={send} disabled={pending || !tier} allowFiles={false} />
            {pickers("down")}
            {error && <ErrorNote>{error}</ErrorNote>}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex-1 px-5 pt-8 pb-6 sm:px-6">
        <div className="mx-auto w-full max-w-[720px]">
          <h1 className="sr-only">Chat</h1>
          <Thread messages={messages} pending={pending} />
        </div>
      </div>
      <div className="sticky bottom-0 border-t border-line bg-canvas/95 px-5 py-3 backdrop-blur sm:px-6">
        <div className="mx-auto flex w-full max-w-[720px] flex-col gap-2">
          {error && <ErrorNote>{error}</ErrorNote>}
          <Composer onSend={send} disabled={pending || !tier} placeholder="Reply…" allowFiles={false} />
          {pickers("up")}
        </div>
      </div>
    </div>
  );
}
