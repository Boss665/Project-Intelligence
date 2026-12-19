import { Coffee, Crown, Feather, Fish, Mountain, Sprout } from "lucide-react";
import type { CSSProperties } from "react";

/** The icon for each badge a student can wear, by the badge's value in the shop. */
export const BADGE_ICONS: Record<string, typeof Crown> = { sprout: Sprout, fish: Fish, coffee: Coffee, feather: Feather, mountain: Mountain, crown: Crown };

/** A worn badge, shown next to the student's name. */
export function Badge({ value, size = 14, className }: { value: string | undefined; size?: number; className?: string }) {
  const Icon = value ? BADGE_ICONS[value] : undefined;
  return Icon ? <Icon size={size} className={className ?? "shrink-0 text-accent"} aria-hidden="true" /> : null;
}

/**
 * The ring an accent colour and frame draw around an avatar. `gap` is the
 * colour behind the avatar, for frames with a gap in them.
 */
export function frameStyle(accent: string | undefined, frame: string | undefined, gap = "var(--color-canvas)"): CSSProperties | undefined {
  if (!accent && !frame) return undefined;
  const color = accent ?? "var(--color-accent)";
  if (frame === "dashed") return { outline: `2px dashed ${color}`, outlineOffset: 2 };
  if (frame === "dotted") return { outline: `2.5px dotted ${color}`, outlineOffset: 2 };
  if (frame === "double") return { boxShadow: `0 0 0 1.5px ${color}, 0 0 0 3.5px ${gap}, 0 0 0 5px ${color}` };
  if (frame === "thick") return { boxShadow: `0 0 0 2px ${gap}, 0 0 0 5px ${color}` };
  if (frame === "glow") return { boxShadow: `0 0 0 2px ${color}, 0 0 14px 2px ${color}` };
  if (frame === "halo") return { boxShadow: `0 0 0 2px ${color}, 0 0 0 4px ${gap}, 0 0 22px 6px ${color}` };
  return { boxShadow: `0 0 0 2px ${gap}, 0 0 0 3.5px ${color}` };
}
