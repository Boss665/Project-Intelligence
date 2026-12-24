import type { SVGProps } from "react";
import type { ICON_IDS } from "@/lib/worlds";
import { cn } from "@/lib/cn";

/*
  Worldbuilder's own icons, drawn for it as one family: a 24 grid, one line
  weight, round ends, and the main shape washed with a little of its own
  colour, like ink on a chart. They take the text colour. Everyday controls
  (add, delete, edit, search) stay on lucide, as in the rest of the product.
*/

/** What's drawn: the washed main shape, and the lines over it. */
type Art = { wash: string; line?: string };

const TYPES = {
  place: { wash: "M12 21c-3.9-4.4-6.2-7.8-6.2-11.1a6.2 6.2 0 0 1 12.4 0C18.2 13.2 15.9 16.6 12 21Z", line: "M12 7.6a2.3 2.3 0 1 1 0 4.6 2.3 2.3 0 0 1 0-4.6Z" },
  people: { wash: "M7 20c0-3.4 2-5.6 5-5.6s5 2.2 5 5.6ZM12 5.6a2.9 2.9 0 1 1 0 5.8 2.9 2.9 0 0 1 0-5.8Z", line: "M6.6 7.2a2.2 2.2 0 1 0 .6 4.3M2.8 17.4c0-2 1-3.4 2.9-3.7M17.4 7.2a2.2 2.2 0 1 1-.6 4.3M21.2 17.4c0-2-1-3.4-2.9-3.7" },
  character: { wash: "M4.6 20.4c.3-4.2 3-6.6 7.4-6.6s7.1 2.4 7.4 6.6ZM12 3.6a3.7 3.7 0 1 1 0 7.4 3.7 3.7 0 0 1 0-7.4Z", line: "m9.2 14.2 2.8 3.2 2.8-3.2" },
  faction: { wash: "M6 4.2h12.6l-2.8 4.6 2.8 4.6H6Z", line: "M6 3v18" },
  event: { wash: "M12 4a4 4 0 1 1 0 8 4 4 0 0 1 0-8Z", line: "M3 18h18M12 12v6M5.6 16.3v3.4M18.4 16.3v3.4" },
  item: { wash: "M7.4 4.4h9.2L21 9.8 12 20.6 3 9.8Z", line: "M3 9.8h18M8.6 9.8 12 20.6l3.4-10.8L12 4.4Z" },
  rule: { wash: "M5.4 20.6V10a6.6 6.6 0 0 1 13.2 0v10.6Z", line: "M9 10.4h6M9 13.8h6M9 17.2h3.4" },
} satisfies Record<string, Art>;

const EXTRAS: Record<(typeof ICON_IDS)[number], Art> = {
  book: { wash: "M12 6.6C10 5 7 4.5 3.4 4.8v13.4c3.6-.3 6.6.2 8.6 1.8 2-1.6 5-2.1 8.6-1.8V4.8C17 4.5 14 5 12 6.6Z", line: "M12 6.6V20" },
  scroll: { wash: "M7.4 6.6v10.8A2.6 2.6 0 0 1 4.8 20h9.6a2.6 2.6 0 0 0 2.6-2.6V6.6A2.6 2.6 0 0 1 19.6 4H10a2.6 2.6 0 0 0-2.6 2.6Z", line: "M10.6 8.6h3.2M10.6 12h3.2M10.6 15.4h1.8" },
  spell: { wash: "M10.6 5c.7 5 2.5 6.8 7.5 7.5-5 .7-6.8 2.5-7.5 7.5-.7-5-2.5-6.8-7.5-7.5 5-.7 6.8-2.5 7.5-7.5Z", line: "M18.4 3.4v4.4M16.2 5.6h4.4M19 17.4v2.8M17.6 18.8h2.8" },
  potion: { wash: "M6 13.6h12a6.2 6.2 0 1 1-12 0Z", line: "M9.4 3.6v5.6A6.3 6.3 0 0 0 6 13.6M14.6 3.6v5.6a6.3 6.3 0 0 1 3.4 4.4M8 3.6h8" },
  rune: { wash: "M7.4 3.6 16.6 4l2.6 7-2 9.4-10.4-.2L4.6 12Z", line: "M10.6 16.8V7.4l3.6 3.2-3.6 3.2" },
  eye: { wash: "M2.6 12C5.2 7.8 8.3 5.7 12 5.7s6.8 2.1 9.4 6.3c-2.6 4.2-5.7 6.3-9.4 6.3S5.2 16.2 2.6 12Z", line: "M12 9.2a2.8 2.8 0 1 1 0 5.6 2.8 2.8 0 0 1 0-5.6Z" },
  crown: { wash: "m3.6 7.6 4.3 4L12 4.6l4.1 7 4.3-4-1.7 9.6H5.3Z", line: "M5.3 20.4h13.4" },
  sword: { wash: "m20.4 3.6-.7 4.2-9.2 9.1-3.4-3.4 9.1-9.2Z", line: "m5 11.4 7.6 7.6M8.8 15.2l-5.2 5.2" },
  shield: { wash: "M12 3.4 19.6 6v6c0 4.3-3 7.2-7.6 8.8C7.4 19.2 4.4 16.3 4.4 12V6Z", line: "M12 3.4v17.4M4.5 11h15" },
  tower: { wash: "M7 20.6V10L5.2 8.2V3.8h3v2.4h2.3V3.8h3v2.4h2.3V3.8h3v4.4L17 10v10.6Z", line: "M10 20.6v-4a2 2 0 0 1 4 0v4" },
  key: { wash: "M8 3.8a4.2 4.2 0 1 1 0 8.4 4.2 4.2 0 0 1 0-8.4Z", line: "m11 11 9.2 9.2M15 15l2.4-2.4M18 18l2.2-2.2" },
  coin: { wash: "M12 3.6a8.4 8.4 0 1 1 0 16.8 8.4 8.4 0 0 1 0-16.8Z", line: "m12 7.8 2.8 4.2-2.8 4.2L9.2 12Z" },
  ship: { wash: "M12.6 3.4c3.8 2.4 5.6 5.8 5.8 10.2h-5.8ZM3.4 16.6h17.2c-.9 2.7-2.7 4-5.4 4H8.8c-2.7 0-4.5-1.3-5.4-4Z", line: "M9.8 6.6c-2.4 2-3.6 4.4-3.8 7h3.8Z" },
  wheel: { wash: "M12 3.6a8.4 8.4 0 1 1 0 16.8 8.4 8.4 0 0 1 0-16.8Z", line: "M12 9.8a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.4ZM12 3.6v6.2M12 14.2v6.2M3.6 12h6.2M14.2 12h6.2" },
  tree: { wash: "M12 3.4c3 0 5.2 2 5.2 4.6 1.8.6 3 2 3 3.9 0 2.6-2 4.3-4.6 4.3H8.4c-2.6 0-4.6-1.7-4.6-4.3 0-1.9 1.2-3.3 3-3.9 0-2.6 2.2-4.6 5.2-4.6Z", line: "M12 20.8v-9.4M12 15.6l3-3M9.2 20.8h5.6" },
  leaf: { wash: "M20 4.2C10.2 3.8 5 7.8 5 13.6c0 3.1 2 5.2 5.2 5.2C16.6 18.8 20.4 13.6 20 4.2Z", line: "M3.6 20.6C6 15.6 9.2 12 14 9.4" },
  beast: { wash: "M12 11.8c2.7 0 5.2 2.7 5.2 5.4 0 1.9-1.2 3-2.9 3-.9 0-1.5-.4-2.3-.4s-1.4.4-2.3.4c-1.7 0-2.9-1.1-2.9-3 0-2.7 2.5-5.4 5.2-5.4Z", line: "M4.8 9.6a1.5 1.8 0 1 1 0 3.6 1.5 1.8 0 0 1 0-3.6ZM8.9 4.6a1.6 2 0 1 1 0 4 1.6 2 0 0 1 0-4ZM15.1 4.6a1.6 2 0 1 1 0 4 1.6 2 0 0 1 0-4ZM19.2 9.6a1.5 1.8 0 1 1 0 3.6 1.5 1.8 0 0 1 0-3.6Z" },
  fish: { wash: "M2.8 12c2.6-4 5.8-5.8 9-5.8 3 0 5.1 1.8 6.3 3.8L21.2 7v10l-3.1-3c-1.2 2-3.3 3.8-6.3 3.8-3.2 0-6.4-1.8-9-5.8Z", line: "M7 11.2v.1M11.2 9c1.4 2 1.4 4 0 6" },
  bird: { wash: "M2.8 6.6c4.6-.4 7.7 1.4 9.2 5 1.5-3.6 4.6-5.4 9.2-5-1 5.2-3.8 8.2-7.6 8.8L12 19.6l-1.6-4.2C6.6 14.8 3.8 11.8 2.8 6.6Z" },
  bone: { wash: "M14.2 6.8a2.5 2.5 0 1 1 4.4-1.4A2.5 2.5 0 1 1 17.2 9.8l-7.4 7.4a2.5 2.5 0 1 1-4.4 1.4A2.5 2.5 0 1 1 6.8 14.2Z" },
  flame: { wash: "M12.4 3c.4 3.8 5.8 5.8 5.8 11.2a6.2 6.2 0 0 1-12.4 0c0-2.4 1-3.9 2.3-5.4.3 1.5.9 2.3 1.8 2.6-.2-3.4.6-6.2 2.5-8.4Z", line: "M12 20.4c-1.6 0-2.7-1.2-2.7-2.7 0-1.6 1.7-2.4 2.7-3.9 1 1.5 2.7 2.3 2.7 3.9 0 1.5-1.1 2.7-2.7 2.7Z" },
  drop: { wash: "M12 3.4c4 4.6 6.2 7.7 6.2 11a6.2 6.2 0 0 1-12.4 0c0-3.3 2.2-6.4 6.2-11Z", line: "M9 14.6a3 3 0 0 0 2.6 2.9" },
  star: { wash: "m12 3.2 2.7 5.6 6.1.8-4.5 4.3 1.1 6.1-5.4-3-5.4 3 1.1-6.1-4.5-4.3 6.1-.8Z" },
  moon: { wash: "M20 14.4A8.4 8.4 0 1 1 9.6 4a6.6 6.6 0 0 0 10.4 10.4Z", line: "M17 4v3.4M15.3 5.7h3.4" },
  planet: { wash: "M12 6.8a5.2 5.2 0 1 1 0 10.4 5.2 5.2 0 0 1 0-10.4Z", line: "M7 14.6c-2.6 1.6-4.2 3.1-3.8 3.9.7 1.1 5.2-.7 10.1-3.9s8.3-6.7 7.6-7.8c-.5-.8-2.6-.2-5.4 1.2" },
  gear: { wash: "M10.4 6L10.5 3.5L13.5 3.5L13.6 6L15.1 6.6L17 5L19 7L17.4 8.9L18 10.4L20.5 10.5L20.5 13.5L18 13.6L17.4 15.1L19 17L17 19L15.1 17.4L13.6 18L13.5 20.5L10.5 20.5L10.4 18L8.9 17.4L7 19L5 17L6.6 15.1L6 13.6L3.5 13.5L3.5 10.5L6 10.4L6.6 8.9L5 7L7 5L8.9 6.6Z", line: "M12 9.4a2.6 2.6 0 1 1 0 5.2 2.6 2.6 0 0 1 0-5.2Z" },
  hourglass: { wash: "M7 3.6h10c0 4-1.4 6-3.8 8.4 2.4 2.4 3.8 4.4 3.8 8.4H7c0-4 1.4-6 3.8-8.4C8.4 9.6 7 7.6 7 3.6Z", line: "M5.2 3.6h13.6M5.2 20.4h13.6M9.8 17.4h4.4M12 12v2.4" },
  lantern: { wash: "M7.4 9h9.2l.8 9H6.6Z", line: "M9.4 9V6.4h5.2V9M12 6.4V3.4M5.4 20.8h13.2M12 15.4c-1.9-1-1-2.4 0-3.6 1 1.2 1.9 2.6 0 3.6Z" },
  mask: { wash: "M4.4 4.8c5-1.4 10.2-1.4 15.2 0 .7 8-2.1 13.4-7.6 16-5.5-2.6-8.3-8-7.6-16Z", line: "M7.6 10.4c1-.9 2.2-.9 3.2 0M13.2 10.4c1-.9 2.2-.9 3.2 0M9 15c2 1.3 4 1.3 6 0" },
  bell: { wash: "M5.6 17.2c1.5-1.7 1.7-3.2 1.7-6.6a4.7 4.7 0 0 1 9.4 0c0 3.4.2 4.9 1.7 6.6Z", line: "M12 5.9V3.4M9.8 20a2.4 2.4 0 0 0 4.4 0" },
  bowl: { wash: "M3.4 12h17.2c-.4 4.8-3.6 8.4-8.6 8.4S3.8 16.8 3.4 12Z", line: "M9.2 8.8c-1.2-1.7 1.2-2.7 0-4.6M14.4 8.8c-1.2-1.7 1.2-2.7 0-4.6" },
  knot: { wash: "M12 14.6c-2.6-1.4-4.2-3.4-4.2-6a4.2 4.2 0 0 1 8.4 0c0 2.6-1.6 4.6-4.2 6Z", line: "M12 14.6c2.5-1.5 5-1.9 7.2-.6a4.2 4.2 0 0 1-4.2 7.2c-2.2-1.3-3.1-3.7-3-6.6ZM12 14.6c-2.5-1.5-5-1.9-7.2-.6A4.2 4.2 0 0 0 9 21.2c2.2-1.3 3.1-3.7 3-6.6Z" },
};

/** The parts of a world, for its tabs. */
const PARTS = {
  wiki: EXTRAS.book,
  map: { wash: "m3.4 6.4 5.6-2 6 2 5.6-2v13.2l-5.6 2-6-2-5.6 2Z", line: "M9 4.4v13.2M15 6.4v13.2" },
  timeline: TYPES.event,
  storyboard: { wash: "M3.4 4.6h17.2v9.8H3.4Z", line: "m5.6 14.2 4-4.8 3 3.2 2.2-2.2 3.6 3.8M3.6 18.8h4.2M10 18.8h4.2M16.4 18.8h4" },
  write: { wash: "M20.4 3.6C12.8 4 8 8.6 7 16.8c7-.2 11.8-4.2 13.4-13.2Z", line: "M3.6 20.4C6.6 14.8 10 11.2 14.6 8.8" },
  lightspeed: { wash: "M15.4 3.6c.6 3.7 1.8 5 5.4 5.6-3.6.6-4.8 1.9-5.4 5.6-.6-3.7-1.8-5-5.4-5.6 3.6-.6 4.8-1.9 5.4-5.6Z", line: "m3.4 20.6 6.8-6.8M3.4 13.6l3.2-3.2M10.4 20.6l3.2-3.2" },
} satisfies Record<string, Art>;

const ART: Record<string, Art> = { ...EXTRAS, ...TYPES };

type IconProps = { size?: number; className?: string } & Omit<SVGProps<SVGSVGElement>, "ref">;

function Drawn({ art, size = 20, className, ...props }: { art: Art } & IconProps) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={cn("shrink-0", className)} {...props}>
      <path d={art.wash} fill="currentColor" fillOpacity={0.18} />
      {art.line && <path d={art.line} />}
    </svg>
  );
}

/** A category's icon, by name: a built-in category's own ID, or one of ICON_IDS. */
export const WorldIcon = ({ name, ...props }: { name: string } & IconProps) => <Drawn art={ART[name] ?? EXTRAS.book} {...props} />;

export const PartIcon = ({ part, ...props }: { part: keyof typeof PARTS } & IconProps) => <Drawn art={PARTS[part]} {...props} />;

/** Lightspeed, the AI in Worldbuilder: a star pulling away, on the same dusk tile as the product marks. */
export function LightspeedMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={cn("shrink-0", className)}>
      <rect width="32" height="32" rx="8" fill="var(--color-dusk-deep)" />
      <g stroke="var(--color-world)" strokeLinecap="round" strokeWidth="1.8">
        <path d="m5.6 26.4 8.6-8.6" />
        <path d="m5.8 18.2 4.4-4.4" opacity="0.55" />
        <path d="m13.8 26.2 4.4-4.4" opacity="0.55" />
      </g>
      <path d="M20.4 4.8c.8 5 2.4 6.7 7.2 7.4-4.8.8-6.4 2.4-7.2 7.4-.8-5-2.4-6.6-7.2-7.4 4.8-.7 6.4-2.4 7.2-7.4Z" fill="var(--color-ink)" />
      <rect x="0.5" y="0.5" width="31" height="31" rx="7.5" fill="none" stroke="oklch(1 0 0 / 0.14)" />
    </svg>
  );
}
