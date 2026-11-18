import { useId } from "react";
import { APP_NAME } from "@/lib/config";
import { cn } from "@/lib/cn";
import { Tag } from "./ui/core";

/**
 * The Nightfall mark: a sun half-set below the horizon on a dusk tile, with
 * one star above. `accent` recolours the sun for the other products.
 * Inside a hovered link or button the sun peeks up and the star flares;
 * inside `.mark-rise` the sun rises once on load (see globals.css).
 */
export function BrandMark({ className, accent = "var(--color-accent)" }: { className?: string; accent?: string }) {
  const id = useId();
  const sky = `${id}-sky`;
  const sun = `${id}-sun`;
  const clip = `${id}-clip`;
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={cn("shrink-0", className)}>
      <defs>
        <linearGradient id={sky} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="oklch(0.2 0.04 275)" />
          <stop offset="0.62" stopColor="oklch(0.33 0.11 290)" />
          <stop offset="0.62" stopColor="oklch(0.14 0.024 275)" />
          <stop offset="1" stopColor="oklch(0.12 0.02 275)" />
        </linearGradient>
        <radialGradient id={sun} cx="0.5" cy="1" r="1">
          <stop offset="0" stopColor={accent} />
          <stop offset="1" stopColor={accent} stopOpacity="0.75" />
        </radialGradient>
        <clipPath id={clip}>
          <rect width="32" height="19.8" />
        </clipPath>
      </defs>
      <rect width="32" height="32" rx="8" fill={`url(#${sky})`} />
      {/* The clip stays put on the outer group so the sun can rise behind the horizon. */}
      <g clipPath={`url(#${clip})`}>
        <g className="brand-sun">
          <circle cx="16" cy="20" r="11" fill={accent} opacity="0.16" />
          <circle cx="16" cy="20" r="6.5" fill={`url(#${sun})`} />
        </g>
      </g>
      <rect x="4" y="19.8" width="24" height="1.1" rx="0.55" fill="oklch(0.86 0.018 262)" opacity="0.85" />
      <rect x="9" y="23.4" width="14" height="0.9" rx="0.45" fill="oklch(0.86 0.018 262)" opacity="0.35" />
      <circle className="brand-star" cx="24.5" cy="8" r="1.15" fill="oklch(0.97 0.01 260)" />
      <rect x="0.5" y="0.5" width="31" height="31" rx="7.5" fill="none" stroke="oklch(1 0 0 / 0.14)" />
    </svg>
  );
}

/** The mark and a product's name. Study is the default; the Chat site passes its name and light. */
export function Brand({ tag, name = APP_NAME, accent }: { tag?: string; name?: string; accent?: string }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <BrandMark className="size-8" accent={accent} />
      <span className="flex min-w-0 flex-col leading-tight">
        <span className="truncate font-display text-[15px] font-semibold [font-stretch:108%]">{name}</span>
        <span className="eyebrow text-[10px] text-info-ink">Beta</span>
      </span>
      {tag && <Tag>{tag}</Tag>}
    </div>
  );
}
