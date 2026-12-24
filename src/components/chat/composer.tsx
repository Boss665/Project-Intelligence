"use client";

import { ArrowUp, Paperclip, Plus, X } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";

export function Composer({
  onSend,
  disabled,
  placeholder = "Ask anything",
  label = "Message",
  allowFiles = true,
  initial = "",
}: {
  onSend: (text: string) => void;
  disabled?: boolean;
  placeholder?: string;
  label?: string;
  allowFiles?: boolean;
  /** What the box starts with. */
  initial?: string;
}) {
  const [text, setText] = useState(initial);
  const [fileName, setFileName] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const canSend = text.trim().length > 0 && !disabled;

  function submit(event?: FormEvent) {
    event?.preventDefault();
    if (!canSend) return;
    onSend(fileName ? `${text.trim()}\n\n[Attached: ${fileName}]` : text.trim());
    setText("");
    setFileName(null);
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-2">
      {fileName && (
        <div className="flex items-center gap-2 self-start rounded-full border border-line bg-raised py-1 pr-1 pl-3 text-sm">
          <Paperclip size={14} aria-hidden="true" />
          <span className="max-w-[220px] truncate">{fileName}</span>
          <button
            type="button"
            aria-label={`Remove ${fileName}`}
            onClick={() => setFileName(null)}
            className="flex size-8 items-center justify-center rounded-full hover:bg-hover"
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      )}
      <div className="flex items-end gap-2 rounded-[28px] border border-line-strong/60 bg-[linear-gradient(180deg,oklch(1_0_0/0.035),transparent),var(--color-raised)] p-2 shadow-[inset_0_1px_0_oklch(1_0_0/0.06),0_14px_40px_-10px_oklch(0_0_0/0.6)] transition-[border-color,box-shadow] duration-200 focus-within:border-line-focus focus-within:shadow-[inset_0_1px_0_oklch(1_0_0/0.06),0_14px_40px_-10px_oklch(0_0_0/0.6),0_0_0_4px_oklch(0.84_0.145_80/0.08)]">
        {allowFiles && (
          <>
            <button
              type="button"
              aria-label="Add a file"
              onClick={() => fileRef.current?.click()}
              className="flex size-11 shrink-0 items-center justify-center rounded-full border border-line-strong text-silver transition-colors duration-150 hover:border-silver-dim hover:bg-hover hover:text-ink"
            >
              <Plus size={18} aria-hidden="true" />
            </button>
            <input
              ref={fileRef}
              type="file"
              className="hidden"
              tabIndex={-1}
              onChange={(e) => setFileName(e.target.files?.[0]?.name ?? null)}
            />
          </>
        )}
        <textarea
          aria-label={label}
          rows={1}
          value={text}
          placeholder={placeholder}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit();
            }
          }}
          className="auto-grow max-h-48 min-h-11 min-w-0 flex-1 resize-none bg-transparent px-1 py-[11px] leading-[22px] outline-none focus-visible:outline-none"
        />
        <button
          type="submit"
          aria-label="Send"
          disabled={!canSend}
          className="flex size-11 shrink-0 items-center justify-center rounded-full bg-accent text-on-accent transition-[background-color,transform] duration-150 enabled:hover:bg-accent-hover enabled:active:scale-95 disabled:cursor-not-allowed disabled:bg-hover disabled:text-muted"
        >
          <ArrowUp size={20} strokeWidth={2.25} aria-hidden="true" />
        </button>
      </div>
    </form>
  );
}
