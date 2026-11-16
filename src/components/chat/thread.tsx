"use client";

import { useEffect, useRef } from "react";
import type { ChatMessage } from "@/lib/types";
import { Markdown } from "@/components/ui/markdown";
import { cn } from "@/lib/cn";

export function Thread({ messages, pending }: { messages: ChatMessage[]; pending?: boolean }) {
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages.length, pending]);

  return (
    <div className="flex flex-col gap-4" aria-live="polite">
      {messages.map((message) => (
        <div
          key={message.id}
          className={cn("flex", message.role === "user" ? "justify-end" : "justify-start")}
        >
          <div
            className={cn(
              "max-w-[85%] rounded-2xl px-4 py-3",
              message.role === "user" ? "border border-line-strong/40 bg-selected whitespace-pre-wrap" : "border border-line bg-panel"
            )}
          >
            <span className="sr-only">{message.role === "user" ? "You said: " : "AI said: "}</span>
            {message.role === "assistant" ? <Markdown>{message.text}</Markdown> : message.text}
          </div>
        </div>
      ))}
      {pending && (
        <div className="flex justify-start">
          <div className="flex items-center gap-1.5 rounded-2xl border border-line bg-panel px-4 py-3 text-muted">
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
