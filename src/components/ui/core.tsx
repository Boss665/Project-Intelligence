import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

/* ---------- Buttons ---------- */

type Variant = "primary" | "ghost" | "quiet" | "danger";
type Size = "md" | "sm";

export function buttonClass(variant: Variant = "ghost", size: Size = "md") {
  return cn(
    "inline-flex shrink-0 items-center justify-center gap-2 rounded-xl font-medium whitespace-nowrap",
    "transition-[background-color,border-color,color,transform,box-shadow] duration-150 ease-out active:translate-y-px disabled:active:translate-y-0",
    "disabled:cursor-not-allowed",
    size === "md" ? "min-h-11 px-4 text-[15px]" : "min-h-11 px-3 text-[13px]",
    variant === "primary" &&
      "bg-accent bg-[linear-gradient(180deg,oklch(1_0_0/0.22),transparent_60%)] font-semibold text-on-accent shadow-[0_1px_0_oklch(1_0_0/0.4)_inset,0_-1px_0_oklch(0_0_0/0.15)_inset,0_8px_20px_-8px_oklch(0.84_0.145_80/0.55)] hover:bg-accent-hover hover:shadow-[0_1px_0_oklch(1_0_0/0.4)_inset,0_-1px_0_oklch(0_0_0/0.15)_inset,0_10px_24px_-8px_oklch(0.84_0.145_80/0.7)] disabled:bg-hover disabled:bg-none disabled:text-muted disabled:shadow-none",
    variant === "ghost" &&
      "border border-line-strong/80 bg-raised/50 text-ink shadow-[inset_0_1px_0_oklch(1_0_0/0.04)] hover:border-silver-dim hover:bg-hover disabled:opacity-45 disabled:hover:border-line-strong disabled:hover:bg-transparent",
    variant === "quiet" && "text-ink hover:bg-hover disabled:opacity-45 disabled:hover:bg-transparent",
    variant === "danger" && "border border-danger-bg bg-danger-bg text-danger-ink hover:brightness-110 disabled:opacity-45 disabled:hover:brightness-100"
  );
}

export function Button({
  variant = "ghost",
  size = "md",
  className,
  type = "button",
  ...props
}: ComponentProps<"button"> & { variant?: Variant; size?: Size }) {
  return <button type={type} className={cn(buttonClass(variant, size), className)} {...props} />;
}

export function ButtonLink({
  variant = "ghost",
  size = "md",
  className,
  ...props
}: ComponentProps<typeof Link> & { variant?: Variant; size?: Size }) {
  return <Link className={cn(buttonClass(variant, size), className)} {...props} />;
}

/* ---------- Layout ---------- */

export function Page({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return (
    <div className={cn("mx-auto flex w-full flex-col gap-7 px-5 pt-8 pb-16 sm:px-8 sm:pt-10", wide ? "max-w-[1000px]" : "max-w-[880px]")}>
      {children}
    </div>
  );
}

export function PageHeader({
  title,
  description,
  actions,
  eyebrow,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  /** A short mono label above the title, e.g. the section of the app. */
  eyebrow?: string;
}) {
  return (
    <header className="rise-in flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          {eyebrow && <span className="eyebrow text-accent-ink/80">{eyebrow}</span>}
          <h1 className="font-display text-[clamp(28px,4vw,36px)] leading-[1.08] font-semibold text-balance">{title}</h1>
          {description && <p className="max-w-[60ch] text-[15.5px] text-muted">{description}</p>}
        </div>
        {actions}
      </div>
      <div aria-hidden="true" className="horizon-rule opacity-70" />
    </header>
  );
}

export function Card({ children, className, ...props }: ComponentProps<"section">) {
  return (
    <section
      className={cn(
        "surface flex flex-col gap-4 rounded-2xl border border-line p-5 sm:p-6",
        className
      )}
      {...props}
    >
      {children}
    </section>
  );
}

export function CardTitle({ children, description }: { children: ReactNode; description?: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <h2 className="font-display text-lg font-semibold">{children}</h2>
      {description && <p className="text-[14px] text-muted">{description}</p>}
    </div>
  );
}

export function Section({
  title,
  count,
  actions,
  children,
}: {
  title: string;
  count?: number;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2.5">
        <h2 className="font-display text-lg font-semibold">{title}</h2>
        {count !== undefined && <Tag>{count}</Tag>}
        {actions && <div className="ml-auto">{actions}</div>}
      </div>
      {children}
    </section>
  );
}

export function List({ children }: { children: ReactNode }) {
  return <ul className="flex flex-col gap-2">{children}</ul>;
}

export function ListRow({
  title,
  meta,
  leading,
  children,
  below,
}: {
  title: ReactNode;
  meta?: ReactNode;
  leading?: ReactNode;
  children?: ReactNode;
  below?: ReactNode;
}) {
  return (
    <li className="surface rounded-xl border border-line transition-colors duration-150 hover:border-line-strong/70">
      <div className="flex flex-wrap items-center gap-3 px-4 py-3">
        {leading && <span className="shrink-0 text-muted">{leading}</span>}
        <span className="flex min-w-0 flex-[1_1_220px] flex-col gap-0.5">
          <span className="truncate font-medium">{title}</span>
          {meta && <span className="text-[13px] text-muted">{meta}</span>}
        </span>
        {children && <span className="flex flex-wrap items-center gap-2">{children}</span>}
      </div>
      {below && <div className="border-t border-line px-4 py-4">{below}</div>}
    </li>
  );
}

/* ---------- Small pieces ---------- */

type Tone = "neutral" | "info" | "warn" | "danger" | "accent" | "good";

export function Tag({ children, tone = "neutral", className }: { children: ReactNode; tone?: Tone; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-xs font-medium whitespace-nowrap",
        tone === "neutral" && "bg-hover text-silver",
        tone === "good" && "bg-accent-soft text-accent-ink",
        tone === "info" && "bg-info-bg text-info-ink",
        tone === "warn" && "bg-warn-bg text-warn-ink",
        tone === "danger" && "bg-danger-bg text-danger-ink",
        tone === "accent" && "bg-accent text-on-accent",
        className
      )}
    >
      {children}
    </span>
  );
}

export function ProgressBar({ value, label }: { value: number; label: string }) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pct)}
      className="flex flex-col gap-[3px]"
    >
      <div className="h-1.5 overflow-hidden rounded-full bg-line">
        <div
          className={cn(
            "h-full rounded-full transition-[width] duration-500 ease-[var(--ease-out-expo)]",
            pct >= 90 ? "bg-danger" : "bg-[linear-gradient(90deg,var(--color-accent-soft),var(--color-accent))]"
          )}
          style={{ width: `${pct}%` }}
        />
      </div>
      <div aria-hidden="true" className="ruler-ticks h-[7px]" />
    </div>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return (
    <p className="starfield rounded-xl border border-dashed border-line-strong/50 bg-panel/40 px-4 py-9 text-center text-muted">{children}</p>
  );
}

export function LoadingRows({ count = 3 }: { count?: number }) {
  return (
    <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="surface h-[62px] animate-pulse rounded-xl border border-line" />
      ))}
    </div>
  );
}

export function ErrorNote({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="rounded-xl bg-danger-bg px-4 py-3 text-danger-ink">
      {children}
    </p>
  );
}

/** A short line that confirms an action, read out by screen readers. */
export function StatusNote({ children, tone = "muted" }: { children?: ReactNode; tone?: "muted" | "good" | "bad" }) {
  return (
    <span
      role="status"
      className={cn("text-[13px]", tone === "muted" && "text-muted", tone === "good" && "text-accent-ink", tone === "bad" && "text-danger")}
    >
      {children}
    </span>
  );
}
