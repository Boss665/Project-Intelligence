/**
 * The points shop catalogue and earning rules, shared by the server and the
 * screens. Points are for personal progress only: nobody else sees them.
 */

export type CosmeticSlot = "accent" | "frame" | "title" | "badge";
export type ShopKind = CosmeticSlot | "ai_credit" | "game_pass" | "limit_reset" | "relax_time";

export interface ShopItem {
  id: string;
  kind: ShopKind;
  name: string;
  description: string;
  cost: number;
  /**
   * accent: a CSS colour; frame: a frame style; title: the title text; badge: a badge's
   * name (drawn by the screens); ai_credit: % of the daily limit added; relax_time:
   * minutes of break-game time added today.
   */
  value: string;
  /** How long a boost or pass lasts; none for cosmetics, which are kept. */
  hours?: number;
}

/** What earns points. Kept in one place so the rules are easy to see and tune. */
export const EARN = {
  correctAnswer: 2,
  finishDrill: 10,
  finishPaper: 25,
  /** Extra for a paper: 1 point per this many percent scored. */
  paperPercentPer: 4,
  /** When a topic moves up a band (Needs work → Getting there → Good → Strong). */
  bandUp: 5,
  /** Per day of streak, for the first finish of the day, up to streakCap days. */
  streakDay: 5,
  streakCap: 7,
  /** Most points a student can earn in a day, so easy questions can't be farmed. */
  dailyCap: 300,
  /** Most points a day from games. */
  gamesDailyCap: 30,
} as const;

/** The points a game round costs without a pass. */
export const GAME_PLAY_COST = 10;

/** Mastery bands, matching the labels on the Practice page. */
export function band(score: number | null) {
  if (score === null) return -1;
  if (score < 40) return 0;
  if (score < 70) return 1;
  if (score < 90) return 2;
  return 3;
}

export const SHOP_ITEMS: ShopItem[] = [
  { id: "accent-teal", kind: "accent", name: "Lagoon", description: "A teal ring around your avatar.", cost: 40, value: "oklch(0.74 0.12 190)" },
  { id: "accent-amber", kind: "accent", name: "Amber", description: "A warm amber ring around your avatar.", cost: 40, value: "oklch(0.8 0.14 75)" },
  { id: "accent-rose", kind: "accent", name: "Rose", description: "A rose ring around your avatar.", cost: 40, value: "oklch(0.72 0.15 10)" },
  { id: "accent-lime", kind: "accent", name: "Lime", description: "A bright lime ring around your avatar.", cost: 60, value: "oklch(0.85 0.17 130)" },
  { id: "accent-violet", kind: "accent", name: "Violet", description: "A violet ring around your avatar.", cost: 60, value: "oklch(0.7 0.16 295)" },
  { id: "accent-gold", kind: "accent", name: "Gold", description: "A gold ring, for the dedicated.", cost: 150, value: "oklch(0.84 0.13 90)" },
  { id: "accent-ocean", kind: "accent", name: "Deep sea", description: "A deep ocean blue ring around your avatar.", cost: 60, value: "oklch(0.62 0.14 245)" },
  { id: "accent-moss", kind: "accent", name: "Moss", description: "A soft moss green ring, fresh from the greenhouse.", cost: 60, value: "oklch(0.7 0.11 145)" },
  { id: "accent-coral", kind: "accent", name: "Coral", description: "A coral ring, from the reef.", cost: 80, value: "oklch(0.74 0.14 35)" },
  { id: "accent-ice", kind: "accent", name: "Glacier", description: "A pale icy ring around your avatar.", cost: 80, value: "oklch(0.88 0.06 220)" },
  { id: "frame-double", kind: "frame", name: "Double ring", description: "Two thin rings around your avatar.", cost: 80, value: "double" },
  { id: "frame-dashed", kind: "frame", name: "Dashed ring", description: "A dashed ring around your avatar.", cost: 80, value: "dashed" },
  { id: "frame-dotted", kind: "frame", name: "Dotted ring", description: "A ring of little dots around your avatar.", cost: 80, value: "dotted" },
  { id: "frame-thick", kind: "frame", name: "Bold ring", description: "A thick ring that stands out.", cost: 120, value: "thick" },
  { id: "frame-glow", kind: "frame", name: "Glow", description: "A soft glow around your avatar.", cost: 200, value: "glow" },
  { id: "frame-halo", kind: "frame", name: "Halo", description: "A bright ring with a wide soft halo.", cost: 300, value: "halo" },
  { id: "title-hunter", kind: "title", name: "Topic Hunter", description: "Shown under your name in the sidebar.", cost: 50, value: "Topic Hunter" },
  { id: "title-ace", kind: "title", name: "Paper Ace", description: "Shown under your name in the sidebar.", cost: 100, value: "Paper Ace" },
  { id: "title-streak", kind: "title", name: "Streak Keeper", description: "Shown under your name in the sidebar.", cost: 100, value: "Streak Keeper" },
  { id: "title-detective", kind: "title", name: "Fact Detective", description: "For catching fibs. Shown under your name.", cost: 80, value: "Fact Detective" },
  { id: "title-diver", kind: "title", name: "Deep Diver", description: "For the reef explorers. Shown under your name.", cost: 80, value: "Deep Diver" },
  { id: "title-gardener", kind: "title", name: "Head Gardener", description: "For growing the greenhouse. Shown under your name.", cost: 80, value: "Head Gardener" },
  { id: "title-architect", kind: "title", name: "Tower Architect", description: "For steady hands. Shown under your name.", cost: 80, value: "Tower Architect" },
  { id: "title-owl", kind: "title", name: "Night Owl", description: "For late-night revisers. Shown under your name.", cost: 120, value: "Night Owl" },
  { id: "title-scholar", kind: "title", name: "Scholar", description: "Shown under your name in the sidebar.", cost: 250, value: "Scholar" },
  { id: "title-legend", kind: "title", name: "Revision Legend", description: "The top title. Shown under your name in the sidebar.", cost: 500, value: "Revision Legend" },
  { id: "badge-leaf", kind: "badge", name: "Sprout badge", description: "A little sprout next to your name.", cost: 50, value: "sprout" },
  { id: "badge-fish", kind: "badge", name: "Reef badge", description: "A fish next to your name.", cost: 70, value: "fish" },
  { id: "badge-coffee", kind: "badge", name: "Teacup badge", description: "A steaming cup next to your name.", cost: 70, value: "coffee" },
  { id: "badge-feather", kind: "badge", name: "Quill badge", description: "A quill next to your name, for the writers.", cost: 90, value: "feather" },
  { id: "badge-mountain", kind: "badge", name: "Summit badge", description: "A mountain next to your name.", cost: 120, value: "mountain" },
  { id: "badge-crown", kind: "badge", name: "Crown badge", description: "A crown next to your name. For the very dedicated.", cost: 400, value: "crown" },
  { id: "ai-small", kind: "ai_credit", name: "AI boost", description: "Adds 20% to your daily and 5-hour AI limits for 24 hours.", cost: 150, value: "20", hours: 24 },
  { id: "ai-large", kind: "ai_credit", name: "Big AI boost", description: "Adds 60% to your daily and 5-hour AI limits for 24 hours.", cost: 400, value: "60", hours: 24 },
  { id: "reset-5h", kind: "limit_reset", name: "5-hour reset", description: "Clears your 5-hour AI limit when you use it. Use it within 7 days.", cost: 300, value: "fiveHour" },
  { id: "game-pass", kind: "game_pass", name: "Game pass", description: "Play every revision round as often as you like for 7 days.", cost: 60, value: "", hours: 24 * 7 },
  { id: "relax-10", kind: "relax_time", name: "10 extra minutes", description: "Adds 10 minutes of break-game time, for today only.", cost: 40, value: "10" },
  { id: "relax-30", kind: "relax_time", name: "30 extra minutes", description: "Adds 30 minutes of break-game time, for today only.", cost: 100, value: "30" },
];

export const COSMETIC_SLOTS: CosmeticSlot[] = ["accent", "frame", "title", "badge"];

export function shopItem(id: string) {
  return SHOP_ITEMS.find((item) => item.id === id);
}
