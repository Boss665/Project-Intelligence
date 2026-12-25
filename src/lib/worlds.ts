/**
 * Worldbuilder's shapes and limits, shared by the screens (src/components/world)
 * and the server (src/server/worlds.ts).
 */
import type { MapShape } from "./world-map";

/** One of the categories every world has (ENTRY_TYPES), or the ID of one the person made (World.categories). */
export type EntryType = string;

/** A category someone made for their own world, such as Spells. */
export interface Category {
  id: string;
  label: string;
  plural: string;
  /** One of WORLD_ICONS (src/components/world/icons.tsx). */
  icon: string;
}

/** The categories every world starts with, in the order they're listed. */
export const ENTRY_TYPES: ReadonlyArray<{ id: EntryType; label: string; plural: string; hint: string }> = [
  { id: "place", label: "Place", plural: "Places", hint: "A city, region, planet, building or ruin" },
  { id: "people", label: "People", plural: "Peoples", hint: "A culture, species or nation" },
  { id: "character", label: "Character", plural: "Characters", hint: "Someone with a name and a story" },
  { id: "faction", label: "Faction", plural: "Factions", hint: "A group that wants something" },
  { id: "event", label: "Event", plural: "Events", hint: "Something that happened. Give it a year to place it on the timeline" },
  { id: "item", label: "Item", plural: "Items", hint: "An object that matters" },
  { id: "rule", label: "Rule", plural: "Rules", hint: "How the world works: magic, physics, law. Lightspeed always reads these in full" },
];

/** The icons to choose from for a category, by name. They're drawn in src/components/world/icons.tsx. */
export const ICON_IDS = [
  "book", "scroll", "spell", "potion", "rune", "eye", "crown", "sword",
  "shield", "tower", "key", "coin", "ship", "wheel", "tree", "leaf",
  "beast", "fish", "bird", "bone", "flame", "drop", "star", "moon",
  "planet", "gear", "hourglass", "lantern", "mask", "bell", "bowl", "knot",
] as const;

/** Every category in a world: the built-in ones, then the person's own. */
export const categoriesOf = (own: readonly Category[]): ReadonlyArray<{ id: EntryType; label: string; plural: string; hint?: string }> => [...ENTRY_TYPES, ...own];
export const typeOf = (id: EntryType, own: readonly Category[]) => categoriesOf(own).find((t) => t.id === id) ?? { id, label: "Page", plural: "Pages" };

/** Limits the server enforces; the forms use the same ones. */
export const WORLD_LIMITS = {
  worlds: 20,
  /** People invited to one world, joined or not. */
  people: 10,
  entries: 400,
  name: 80,
  worldName: 80,
  genre: 60,
  premise: 1500,
  summary: 200,
  body: 6000,
  dateLabel: 80,
  facts: 20,
  relations: 40,
  label: 60,
  value: 200,
  eras: 30,
  categories: 30,
  category: 30,
  /** Years run from minus to plus this. */
  year: 10_000_000_000,
} as const;

/** A row of a page's fact box, e.g. Capital: Vell. */
export interface Fact {
  label: string;
  value: string;
}

/** A labelled link to another page, by its name, e.g. "child of" Queen Maren. The page may not exist yet. */
export interface Relation {
  to: string;
  label: string;
}

/** What someone writes on a page. */
export interface EntryDraft {
  type: EntryType;
  name: string;
  summary: string;
  /** Markdown, with [[Page name]] links. */
  body: string;
  /** Events only: when it happened, and when it ended if it lasted. */
  year: number | null;
  yearEnd: number | null;
  /** The date in the world's own words, e.g. "Third Age, spring". */
  dateLabel: string;
  facts: Fact[];
  links: Relation[];
}

export interface WorldEntry extends EntryDraft {
  id: string;
  createdAt: number;
  /** Sent back with a save, so an edit from another tab isn't overwritten. */
  updatedAt: number;
}

/** A named stretch of the world's history; no end means it's still going. */
export interface Era {
  id: string;
  name: string;
  start: number;
  end: number | null;
}

export interface WorldSummary {
  id: string;
  name: string;
  genre: string;
  premise: string;
  pages: number;
  updatedAt: number;
  /** The owner's name if it's someone else's world, or null if it's the person's own. */
  owner: string | null;
  /** How many people have joined it, not counting the owner. */
  people: number;
}

/** Someone invited to a world. Its owner sees everyone invited; the others see the names of those who've joined. */
export interface WorldPerson {
  id: string;
  /** Empty until they join. */
  name: string;
  /** Empty except for the owner. */
  email: string;
  joined: boolean;
  /** Whether this is the person looking. */
  you: boolean;
}

/** An invitation to someone else's world, waiting for an answer. */
export interface WorldInvite {
  id: string;
  world: string;
  from: string;
}

/** A world in the list, with a light copy of its map to show as a picture. */
export interface WorldCard extends WorldSummary {
  map: MapShape[];
}

export interface World extends WorldSummary {
  /** Whether anyone else is in it, or has been invited. */
  shared: boolean;
  entries: WorldEntry[];
  categories: Category[];
  eras: Era[];
  erasRev: number;
  map: MapShape[];
  mapRev: number;
}

/** A page the AI suggests adding, or changes to one. Nothing is saved until the person accepts it. */
export interface Proposal {
  id: string;
  action: "add" | "change";
  status: "waiting" | "added" | "dismissed";
  /** For a change: the page's ID. */
  entryId?: string;
  /** For a change: only the parts that change. */
  draft: Partial<EntryDraft> & { name: string };
}

export interface WorldMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  proposals?: Proposal[];
  /** The AI tried to suggest pages but they came back unreadable. */
  lost?: boolean;
}

export interface CanonIssue {
  /** Names of the pages involved. */
  pages: string[];
  problem: string;
  fix: string;
}

export interface CanonCheck {
  issues: CanonIssue[];
  /** How many pages the AI read in full, out of `total`; it saw the rest by summary only. */
  readInFull: number;
  total: number;
}

export const EMPTY_DRAFT: EntryDraft = { type: "place", name: "", summary: "", body: "", year: null, yearEnd: null, dateLabel: "", facts: [], links: [] };

/** A year as shown on the timeline: 1,204 or −300. */
export function formatYear(year: number) {
  return `${year < 0 ? "−" : ""}${Math.abs(year).toLocaleString("en-SG")}`;
}

/** When an event happened, in the world's own words if given: "Third Age, spring" or "1204 to 1210". */
export function whenOf(entry: Pick<EntryDraft, "year" | "yearEnd" | "dateLabel">) {
  if (entry.dateLabel) return entry.dateLabel;
  if (entry.year === null) return "";
  return entry.yearEnd !== null && entry.yearEnd !== entry.year ? `${formatYear(entry.year)} to ${formatYear(entry.yearEnd)}` : formatYear(entry.year);
}
