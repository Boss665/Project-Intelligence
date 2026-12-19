"use client";

import { Check, ChevronDown, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";

/* ---------- Dialog ---------- */

export function Dialog({
  open,
  onClose,
  title,
  wide = false,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  /** Room for two things side by side, such as a before and after. */
  wide?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === ref.current) onClose();
      }}
      className={`m-auto ${wide ? "w-[min(820px,calc(100vw-32px))]" : "w-[min(440px,calc(100vw-32px))]"} rounded-2xl border border-line-strong/50 bg-panel p-0 text-ink shadow-[0_24px_64px_oklch(0_0_0/0.6)]`}
    >
      <div className="flex flex-col gap-4 p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 id={titleId} className="font-display text-lg font-semibold">
            {title}
          </h2>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="flex size-11 items-center justify-center rounded-[10px] text-muted hover:bg-hover hover:text-ink"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

/* ---------- Picker (a small dropdown menu) ---------- */

export interface PickerOption<T extends string> {
  value: T;
  label: string;
  hint?: string;
  badge?: string;
  disabled?: boolean;
}

export function Picker<T extends string>({
  label,
  value,
  options,
  onChange,
  placement = "down",
}: {
  label: string;
  value: T;
  options: ReadonlyArray<PickerOption<T>>;
  onChange: (value: T) => void;
  placement?: "up" | "down";
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const current = options.find((o) => o.value === value);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((o) => !o)}
        className="flex min-h-11 items-center gap-1.5 rounded-full border border-line px-3.5 text-sm transition-colors duration-150 hover:border-line-strong hover:bg-hover aria-expanded:border-line-strong aria-expanded:bg-hover"
      >
        <span className="text-muted">{label}</span>
        <span>{current?.label}</span>
        <ChevronDown size={14} className={cn("text-muted transition-transform duration-150", open && "rotate-180")} aria-hidden="true" />
      </button>
      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label={label}
          className={cn(
            "absolute right-0 z-20 flex min-w-[240px] flex-col gap-0.5 rounded-[14px] border border-line-strong/50 bg-raised p-1.5 shadow-[0_12px_32px_oklch(0_0_0/0.5)]",
            placement === "down" ? "top-[calc(100%+6px)]" : "bottom-[calc(100%+6px)]"
          )}
        >
          {options.map((option) => (
            <button
              key={option.value}
              type="button"
              role="menuitemradio"
              aria-checked={option.value === value}
              disabled={option.disabled}
              onClick={() => {
                onChange(option.value);
                setOpen(false);
              }}
              className="flex min-h-12 w-full items-center gap-2.5 rounded-[10px] px-2.5 py-1.5 text-left hover:bg-hover disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-transparent"
            >
              <span className="flex flex-1 flex-col">
                <span className="text-sm font-medium">{option.label}</span>
                {option.hint && <span className="text-xs text-muted">{option.hint}</span>}
              </span>
              {option.badge && <span className="rounded-full bg-hover px-2 py-0.5 text-xs text-silver">{option.badge}</span>}
              {option.value === value && <Check size={16} className="text-accent" aria-hidden="true" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
