import { CalendarDays, Flag, Gem, MapPin, Scale, User, UsersRound, type LucideProps } from "lucide-react";
import type { EntryType } from "@/lib/worlds";

const ICONS = { place: MapPin, people: UsersRound, character: User, faction: Flag, event: CalendarDays, item: Gem, rule: Scale };

/** The icon for a kind of wiki page. */
export function TypeIcon({ type, ...props }: { type: EntryType } & LucideProps) {
  const Icon = ICONS[type];
  return <Icon aria-hidden="true" {...props} />;
}
