"use client";

import { useEffect, useRef } from "react";
import type { ChatMessage } from "@/lib/types";
import { Markdown } from "@/components/ui/markdown";
import { BrandMark } from "@/components/brand";

export function Thread({ messages, pending }: { messages: ChatMessage[]; pending?: boolean }) {
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages.length, pending]);

  return (
    <div className="flex flex-col gap-4" aria-live="polite">
      {messages.map((message) =>
        message.role === "user" ? (
          <div key={message.id} className="flex justify-end">
            <div className="max-w-[85%] rounded-2xl rounded-br-md border border-line-strong/40 bg-[linear-gradient(160deg,var(--color-selected),var(--color-hover))] px-4 py-3 whitespace-pre-wrap shadow-[inset_0_1px_0_oklch(1_0_0/0.06)]">
              <span className="sr-only">You said: </span>
              {message.text}
            </div>
          </div>
        ) : (
          <div key={message.id} className="flex items-start gap-3">
            <BrandMark className="mt-1 size-7" />
            <div className="surface min-w-0 max-w-[calc(100%-40px)] rounded-2xl rounded-tl-md border border-line px-4 py-3">
              <span className="sr-only">AI said: </span>
              <Markdown>{message.text}</Markdown>
            </div>
          </div>
        )
      )}
      {pending && (
        <div className="flex items-start gap-3">
          <BrandMark className="mt-1 size-7" />
          <div className="surface flex items-center gap-1.5 rounded-2xl rounded-tl-md border border-line px-4 py-4 text-muted">
            <span className="typing-dot size-1.5 rounded-full bg-accent" />
            <span className="typing-dot size-1.5 rounded-full bg-accent [animation-delay:140ms]" />
            <span className="typing-dot size-1.5 rounded-full bg-accent [animation-delay:280ms]" />
            <span className="sr-only">The AI is writing a reply</span>
          </div>
        </div>
      )}
      <div ref={endRef} />
    </div>
  );
}
