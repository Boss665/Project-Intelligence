/**
 * Stories set in a world: a storyboard of chapters and scenes, and the text of
 * each chapter. Also the personal dictionary. Shared by the screens
 * (src/components/world) and the server (src/server/stories.ts).
 */

export const STORY_LIMITS = {
  stories: 20,
  chapters: 100,
  /** Scenes in one chapter. */
  scenes: 40,
  title: 120,
  /** What happens in a scene. */
  note: 1200,
  /** Pages of the wiki tied to a scene. */
  pages: 12,
  /** Characters in one chapter, about 17,000 words. */
  text: 100_000,
  /** Characters Lightspeed can rewrite at once. */
  selection: 6000,
  /** A whole storyboard as it's saved, in characters: well under the request size the server and its proxy take. */
  board: 5_000_000,
  strokes: 120,
  /** Points in one sketch, over all its strokes. */
  points: 3000,
  words: 2000,
  word: 60,
  meaning: 300,
} as const;

/** A scene's frame, in its own units; it's drawn at any size. */
export const FRAME_W = 640;
export const FRAME_H = 360;
export const INKS = ["silver", "teal", "coral", "blue"] as const;
export type Ink = (typeof INKS)[number];

/** One line of a sketch: x, y, x, y… */
export interface Stroke {
  ink: Ink;
  width: number;
  points: number[];
}
export const STROKE_WIDTHS = [3, 9] as const;

export interface Scene {
  id: string;
  title: string;
  /** What happens. */
  note: string;
  /** IDs of the wiki pages in it: who and where. */
  pages: string[];
  sketch: Stroke[];
}

export interface Chapter {
  id: string;
  title: string;
  scenes: Scene[];
}

export interface StorySummary {
  id: string;
  title: string;
  words: number;
  updatedAt: number;
}

export interface Story extends StorySummary {
  board: Chapter[];
  boardRev: number;
  /** Words written in each chapter, by its ID. */
  wordsIn: Record<string, number>;
}

export interface ChapterText {
  text: string;
  rev: number;
}

export interface DictionaryWord {
  id: string;
  word: string;
  meaning: string;
}

/** What Lightspeed can do beside a chapter. */
export const HELP_ACTIONS = ["ideas", "continue", "rewrite", "check", "ask"] as const;
export type HelpAction = (typeof HELP_ACTIONS)[number];

/** What a chapter is called when it has no title: "Chapter 3". */
export const chapterName = (chapter: Pick<Chapter, "title">, index: number) => chapter.title || `Chapter ${index + 1}`;

/** Words in a text. Chinese characters count one each, as a word processor does. */
export const countWords = (text: string) => text.match(/\p{Script=Han}|(?:(?!\p{Script=Han})[\p{L}\p{N}])+(?:['’-](?:(?!\p{Script=Han})[\p{L}\p{N}])+)*/gu)?.length ?? 0;
