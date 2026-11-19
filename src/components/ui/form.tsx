"use client";

import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

const control =
  "w-full min-h-11 rounded-xl border border-line-strong/80 bg-canvas/70 px-3 text-[15px] text-ink transition-colors duration-150 hover:border-silver-dim focus:border-line-focus disabled:cursor-not-allowed disabled:opacity-50";

export function Field({
  label,
  hint,
  children,
  className,
}: {
  label: ReactNode;
  hint?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={cn("flex flex-col gap-1.5 text-[13px] text-muted", className)}>
      <span>{label}</span>
      {children}
      {hint && <span className="text-xs">{hint}</span>}
    </label>
  );
}

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={cn(control, className)} {...props} />;
}

export function Select({ className, options, ...props }: ComponentProps<"select"> & { options: readonly string[] }) {
  return (
    <select className={cn(control, "pr-8", className)} {...props}>
      {options.map((option) => (
        <option key={option} value={option}>
          {option}
        </option>
      ))}
    </select>
  );
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea className={cn(control, "py-3 leading-relaxed", className)} {...props} />;
}

/* ---------- Segmented control ---------- */

export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
  hideLabel = false,
  equal = false,
}: {
  label: string;
  /** A disabled option shows but can't be picked; `badge` says why, e.g. "Soon". */
  options: ReadonlyArray<{ value: T; label: string; disabled?: boolean; badge?: string }>;
  value: T;
  onChange: (value: T) => void;
  hideLabel?: boolean;
  /** Equal-width options on one line that fill the row, instead of wrapping. */
  equal?: boolean;
}) {
  return (
    <div className={cn("flex flex-col items-start gap-1.5", equal && "w-full")} role="group" aria-label={label}>
      {!hideLabel && <span className="text-[13px] text-muted">{label}</span>}
      <div
        className={cn(
          "gap-1 rounded-xl border border-line bg-canvas p-1",
          equal ? "grid w-full auto-cols-fr grid-flow-col" : "inline-flex flex-wrap"
        )}
      >
        {options.map((option) => {
          const on = option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={on}
              disabled={option.disabled}
              onClick={() => onChange(option.value)}
              className={cn(
                "min-h-11 rounded-lg text-sm font-medium whitespace-nowrap transition-colors duration-150",
                equal ? "px-1" : "px-3.5",
                on
                  ? "bg-selected text-ink shadow-[inset_0_1px_0_oklch(1_0_0/0.06)]"
                  : option.disabled
                    ? "cursor-not-allowed text-muted/55"
                    : "text-muted hover:bg-hover hover:text-ink"
              )}
            >
              {option.label}
              {option.badge && (
                <span className="ml-1.5 rounded-md border border-line px-1.5 py-0.5 align-middle text-[11px] font-normal text-muted">{option.badge}</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ---------- Switch ---------- */

export function Switch({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="flex h-11 w-12 shrink-0 items-center justify-center disabled:cursor-not-allowed disabled:opacity-50"
    >
      <span
        aria-hidden="true"
        className={cn("block h-6 w-[42px] rounded-full p-0.5 transition-colors duration-200", checked ? "bg-accent" : "bg-line-strong")}
      >
        <span
          className={cn(
            "block size-5 rounded-full shadow-[0_1px_2px_oklch(0_0_0/0.4)] transition-transform duration-200 ease-[var(--ease-out-expo)]",
            checked ? "translate-x-[18px] bg-on-accent" : "translate-x-0 bg-silver"
          )}
        />
      </span>
    </button>
  );
}

export function SwitchRow({
  title,
  description,
  checked,
  onChange,
  disabled,
}: {
  title: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="font-medium">{title}</span>
        {description && <span className="text-[13px] text-muted">{description}</span>}
      </span>
      <Switch checked={checked} onChange={onChange} label={title} disabled={disabled} />
    </div>
  );
}
