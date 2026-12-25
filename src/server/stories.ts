/**
 * Stories in Worldbuilder: storyboards, chapters and the personal dictionary.
 * Like ./worlds.ts, everything here only ever reaches worlds the signed-in person
 * owns or has joined. The dictionary is each person's own.
 */
import { nameKey } from "@/lib/wiki";
import {
  FRAME_H,
  FRAME_W,
  HELP_ACTIONS,
  INKS,
  STORY_LIMITS as LIMITS,
  STROKE_WIDTHS,
  chapterName,
  countWords,
  type Chapter,
  type ChapterText,
  type DictionaryWord,
  type HelpAction,
  type Ink,
  type Scene,
  type Story,
  type StorySummary,
  type Stroke,
} from "@/lib/stories";
import { checkProduct, generate } from "./ai";
import { HttpError, type UserRow } from "./auth";
import { newId } from "./crypto";
import { db, together } from "./db";
import { STALE, canonFor, getWorld, line, list, moreCanon, prose, worldRow, type Input } from "./worlds";

/* ---------- reading what the browser sends ---------- */

function readSketch(value: unknown): Stroke[] {
  let room: number = LIMITS.points;
  return list(value)
    .slice(0, LIMITS.strokes)
    .flatMap((s): Stroke[] => {
      const raw = (Array.isArray(s.points) ? s.points : []).slice(0, room * 2);
      const points = raw.map((n, i) => Math.round(Math.max(0, Math.min(i % 2 ? FRAME_H : FRAME_W, Number(n) || 0))));
      if (points.length % 2) points.pop();
      if (points.length < 2) return [];
      room -= points.length / 2;
      return [{ ink: INKS.includes(s.ink as Ink) ? (s.ink as Ink) : INKS[0], width: STROKE_WIDTHS.find((w) => w === s.width) ?? STROKE_WIDTHS[0], points }];
    });
}

function readBoard(value: unknown, entryIds: Set<string>): Chapter[] {
  const raw = list(value);
  if (raw.length > LIMITS.chapters) throw new HttpError(400, `A story can have up to ${LIMITS.chapters} chapters.`);
  const seen = new Set<string>();
  /** The thing's own ID, unless it's missing or used twice. */
  const idOf = (given: unknown, prefix: string) => {
    const id = line(given, 40);
    const use = id && !seen.has(id) ? id : newId(prefix);
    seen.add(use);
    return use;
  };
  return raw.map((c): Chapter => {
    const title = line(c.title, LIMITS.title);
    const scenes = list(c.scenes);
    if (scenes.length > LIMITS.scenes) throw new HttpError(400, `A chapter can have up to ${LIMITS.scenes} scenes. Start another chapter for the rest.`);
    return {
      id: idOf(c.id, "ch"),
      title,
      scenes: scenes.map(
        (s): Scene => ({
          id: idOf(s.id, "sc"),
          title: line(s.title, LIMITS.title),
          note: prose(s.note, LIMITS.note),
          pages: [...new Set((Array.isArray(s.pages) ? s.pages : []).filter((p): p is string => typeof p === "string" && entryIds.has(p)))].slice(0, LIMITS.pages),
          sketch: readSketch(s.sketch),
        })
      ),
    };
  });
}

/* ---------- stories ---------- */

interface StoryRow {
  id: string;
  user_id: string;
  title: string;
  board: string;
  board_rev: number;
  updated_at: number;
}

const DAY = 24 * 60 * 60 * 1000;
/** How long a deleted chapter's text is kept, in case it's brought back with undo. */
const KEEP_GONE = 30 * DAY;

function storyRow(user: UserRow, worldId: string, id: string, only?: "owner"): StoryRow {
  worldRow(user, worldId, only);
  const row = db().prepare("SELECT * FROM world_stories WHERE id = ? AND world_id = ?").get(id, worldId) as unknown as StoryRow | undefined;
  if (!row) throw new HttpError(404, "That story doesn't exist, or it was deleted.");
  return row;
}

export function listStories(user: UserRow, worldId: string): StorySummary[] {
  worldRow(user, worldId);
  return db()
    .prepare(
      `SELECT s.id, s.title, s.updated_at AS updatedAt,
        (SELECT COALESCE(SUM(t.words), 0) FROM world_texts t WHERE t.story_id = s.id AND t.gone_at IS NULL) AS words
       FROM world_stories s WHERE s.world_id = ? ORDER BY s.updated_at DESC`
    )
    .all(worldId) as unknown as StorySummary[];
}

export function getStory(user: UserRow, worldId: string, id: string): Story {
  const row = storyRow(user, worldId, id);
  const texts = db().prepare("SELECT chapter_id, words FROM world_texts WHERE story_id = ? AND gone_at IS NULL").all(id) as Array<{ chapter_id: string; words: number }>;
  return {
    id: row.id,
    title: row.title,
    words: texts.reduce((n, t) => n + t.words, 0),
    updatedAt: row.updated_at,
    board: JSON.parse(row.board),
    boardRev: row.board_rev,
    wordsIn: Object.fromEntries(texts.map((t) => [t.chapter_id, t.words])),
  };
}

function readTitle(input: Input) {
  const title = line(input.title, LIMITS.title);
  if (!title) throw new HttpError(400, "Give the story a title.");
  return title;
}

/** A new story, with one empty chapter to start in. */
export function createStory(user: UserRow, worldId: string, input: Input): Story {
  const world = worldRow(user, worldId);
  const title = readTitle(input);
  if (listStories(user, worldId).length >= LIMITS.stories) throw new HttpError(409, `A world can hold up to ${LIMITS.stories} stories. Delete one to make room.`);
  const id = newId("st");
  const now = Date.now();
  const board: Chapter[] = [{ id: newId("ch"), title: "", scenes: [] }];
  db().prepare("INSERT INTO world_stories (id, world_id, user_id, title, board, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)").run(id, worldId, world.user_id, title, JSON.stringify(board), now, now);
  return getStory(user, worldId, id);
}

export function renameStory(user: UserRow, worldId: string, id: string, input: Input): Story {
  storyRow(user, worldId, id);
  db().prepare("UPDATE world_stories SET title = ?, updated_at = ? WHERE id = ?").run(readTitle(input), Date.now(), id);
  return getStory(user, worldId, id);
}

/** A story can be a book's worth of work and can't be brought back, so only the world's owner can delete one. */
export function deleteStory(user: UserRow, worldId: string, id: string) {
  storyRow(user, worldId, id, "owner");
  together(() => {
    db().prepare("DELETE FROM world_texts WHERE story_id = ?").run(id);
    db().prepare("DELETE FROM world_stories WHERE id = ?").run(id);
  });
}

export function saveBoard(user: UserRow, worldId: string, id: string, input: Input): Pick<Story, "board" | "boardRev"> {
  const row = storyRow(user, worldId, id);
  if (Number(input.rev) !== row.board_rev) throw new HttpError(409, STALE, "stale");
  const entryIds = new Set((db().prepare("SELECT id FROM world_entries WHERE world_id = ?").all(worldId) as Array<{ id: string }>).map((e) => e.id));
  const board = readBoard(input.board, entryIds);
  const saved = JSON.stringify(board);
  if (saved.length > LIMITS.board) throw new HttpError(400, "This storyboard is too big to save. Delete some sketches or scenes, or plan the rest as another story.");
  const now = Date.now();
  together(() => {
    db().prepare("UPDATE world_stories SET board = ?, board_rev = board_rev + 1, updated_at = ? WHERE id = ?").run(saved, now, id);
    // Text whose chapter was deleted waits a while, so undoing the deletion brings it back.
    const here = JSON.stringify(board.map((c) => c.id));
    db().prepare("UPDATE world_texts SET gone_at = ? WHERE story_id = ? AND gone_at IS NULL AND chapter_id NOT IN (SELECT value FROM json_each(?))").run(now, id, here);
    db().prepare("UPDATE world_texts SET gone_at = NULL WHERE story_id = ? AND chapter_id IN (SELECT value FROM json_each(?))").run(id, here);
    db().prepare("DELETE FROM world_texts WHERE story_id = ? AND gone_at < ?").run(id, now - KEEP_GONE);
  });
  return { board, boardRev: row.board_rev + 1 };
}

/* ---------- what's written in a chapter ---------- */

function chapterOf(story: StoryRow, chapterId: string) {
  const board = JSON.parse(story.board) as Chapter[];
  const index = board.findIndex((c) => c.id === chapterId);
  if (index < 0) throw new HttpError(404, "That chapter doesn't exist, or it was deleted.");
  return { board, index, chapter: board[index] };
}

const readText = (storyId: string, chapterId: string): ChapterText =>
  (db().prepare("SELECT text, rev FROM world_texts WHERE story_id = ? AND chapter_id = ?").get(storyId, chapterId) as ChapterText | undefined) ?? { text: "", rev: 0 };

export function getText(user: UserRow, worldId: string, id: string, chapterId: string): ChapterText {
  chapterOf(storyRow(user, worldId, id), chapterId);
  return readText(id, chapterId);
}

export function saveText(user: UserRow, worldId: string, id: string, chapterId: string, input: Input): { rev: number; words: number } {
  const story = storyRow(user, worldId, id);
  chapterOf(story, chapterId);
  if (typeof input.text !== "string") throw new HttpError(400, "There's no text to save.");
  const text = input.text.replace(/\r\n?/g, "\n");
  // Refused, never cut short: this is someone's writing.
  if (text.length > LIMITS.text) throw new HttpError(400, `A chapter holds up to ${LIMITS.text.toLocaleString("en-SG")} characters. Move the rest to a new chapter.`);
  const was = readText(id, chapterId);
  if (Number(input.rev) !== was.rev) throw new HttpError(409, STALE, "stale");
  const words = countWords(text);
  const now = Date.now();
  together(() => {
    db()
      .prepare(
        "INSERT INTO world_texts (story_id, chapter_id, world_id, user_id, text, words, rev, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (story_id, chapter_id) DO UPDATE SET text = excluded.text, words = excluded.words, rev = excluded.rev, updated_at = excluded.updated_at"
      )
      .run(id, chapterId, worldId, story.user_id, text, words, was.rev + 1, now);
    db().prepare("UPDATE world_stories SET updated_at = ? WHERE id = ?").run(now, id);
  });
  return { rev: was.rev + 1, words };
}

/* ---------- Lightspeed beside a chapter ---------- */

/** Most characters of the chapter the AI reads (about 4k tokens): the end of it, or around the selection. */
const CHAPTER_CHARS = 16_000;

const TASK: Record<HelpAction, string> = {
  ideas: "Suggest three really different things that could happen next in this chapter. Two or three sentences each, as a numbered list. Follow the scenes planned for it if there are any left.",
  continue: "Carry on from where the chapter stops, in the same voice, for 150 to 250 words. Reply with only the new prose: no heading, notes or quotation marks around it.",
  rewrite: "Rewrite the selected passage. Keep its meaning and the writer's voice, and about the same length unless asked otherwise. Reply with only the rewritten passage: no heading, notes or quotation marks around it.",
  check: "Compare this chapter with the world. List anything that contradicts it (names, dates, places, rules, who knows whom), quoting the line and naming the page. If nothing does, say so in one sentence. Don't comment on style.",
  ask: "Answer the person's message about this chapter.",
};

export async function helpWrite(user: UserRow, worldId: string, id: string, chapterId: string, input: Input): Promise<{ text: string }> {
  const story = storyRow(user, worldId, id);
  const { chapter, index } = chapterOf(story, chapterId);
  const action = HELP_ACTIONS.find((a) => a === input.action);
  if (!action) throw new HttpError(400, "Pick something for Lightspeed to do.");
  const request = prose(input.request, 2000);
  const selection = prose(input.selection, LIMITS.selection);
  if (action === "ask" && !request) throw new HttpError(400, "Type a message first.");
  if (action === "rewrite" && !selection) throw new HttpError(400, "Select the passage to rewrite first.");
  // Refused, not cut short: the rewrite replaces everything that was selected.
  if (action === "rewrite" && String(input.selection).trim().length > LIMITS.selection) throw new HttpError(400, `Select up to ${LIMITS.selection.toLocaleString("en-SG")} characters to rewrite at once.`);
  const { text } = readText(id, chapterId);
  if (!text.trim() && action !== "ask" && action !== "ideas") throw new HttpError(400, "Write something first, so there's something to go on.");

  const world = getWorld(user, worldId);
  const names = new Map(world.entries.map((e) => [e.id, e.name]));
  // Centre on the passage being asked about; otherwise the latest writing matters most.
  const at = selection ? text.indexOf(selection) : -1;
  const from = at < 0 ? Math.max(0, text.length - CHAPTER_CHARS) : Math.max(0, Math.min(at - CHAPTER_CHARS / 2, text.length - CHAPTER_CHARS));
  const part = text.slice(from, from + CHAPTER_CHARS);
  const scenes = chapter.scenes.map((s, i) => `${i + 1}. ${s.title || "Untitled"}${s.note ? `: ${s.note.slice(0, 400)}` : ""}${s.pages.length ? ` (${s.pages.flatMap((p) => names.get(p) ?? []).join(", ")})` : ""}`);
  const named = scenes.join("\n");
  const reply = await generate(user, {
    mode: "world",
    instructions: [
      canonFor(world, `${named}\n${part}\n${request}`, moreCanon(user, worldId, `${part}\n${request}`)).text,
      `THE CHAPTER BEING WRITTEN: ${chapterName(chapter, index)}, in the story "${story.title}"`,
      scenes.length > 0 && `Scenes planned for it:\n${named}`,
      `The chapter so far${from > 0 || from + CHAPTER_CHARS < text.length ? " (part of it)" : ""}:\n"""\n${part || "(nothing yet)"}\n"""`,
      selection && `Selected passage:\n"""\n${selection}\n"""`,
      `YOUR TASK\n${TASK[action]}`,
    ]
      .filter(Boolean)
      .join("\n\n"),
    messages: [{ role: "user", text: request || { ideas: "What could happen next?", continue: "Carry on from here.", rewrite: "Rewrite this passage.", check: "Does this chapter fit my world?", ask: "" }[action] }],
    maxReplyTokens: 4000,
  });
  // Prose goes straight into the chapter, so it can't carry the wiki's [[links]].
  const prosy = action === "continue" || action === "rewrite";
  return { text: (prosy ? reply.replace(/\[\[(?:[^[\]|]*\|)?([^[\]|]*)\]\]/g, "$1") : reply).trim() };
}

/* ---------- the personal dictionary ---------- */

export function listWords(user: UserRow): DictionaryWord[] {
  checkProduct(user, "world");
  return db().prepare("SELECT id, word, meaning FROM world_words WHERE user_id = ? ORDER BY word_key").all(user.id) as unknown as DictionaryWord[];
}

function readWord(input: Input) {
  const word = line(input.word, LIMITS.word).replaceAll("’", "'");
  if (!/\p{L}/u.test(word)) throw new HttpError(400, "Type a word to add.");
  return { word, meaning: line(input.meaning, LIMITS.meaning) };
}

function checkWordFree(words: DictionaryWord[], word: string, except?: string) {
  const twin = words.find((w) => w.id !== except && nameKey(w.word) === nameKey(word));
  if (twin) throw new HttpError(409, `${twin.word} is already in your dictionary.`, "word-taken");
}

export function addWord(user: UserRow, input: Input): DictionaryWord {
  const words = listWords(user);
  const { word, meaning } = readWord(input);
  checkWordFree(words, word);
  if (words.length >= LIMITS.words) throw new HttpError(409, `Your dictionary holds up to ${LIMITS.words.toLocaleString("en-SG")} words.`);
  const id = newId("wd");
  db().prepare("INSERT INTO world_words (id, user_id, word, word_key, meaning, created_at) VALUES (?, ?, ?, ?, ?, ?)").run(id, user.id, word, nameKey(word), meaning, Date.now());
  return { id, word, meaning };
}

export function editWord(user: UserRow, id: string, input: Input): DictionaryWord {
  const words = listWords(user);
  if (!words.some((w) => w.id === id)) throw new HttpError(404, "That word isn't in your dictionary any more.");
  const { word, meaning } = readWord(input);
  checkWordFree(words, word, id);
  db().prepare("UPDATE world_words SET word = ?, word_key = ?, meaning = ? WHERE id = ? AND user_id = ?").run(word, nameKey(word), meaning, id, user.id);
  return { id, word, meaning };
}

export function deleteWord(user: UserRow, id: string) {
  checkProduct(user, "world");
  db().prepare("DELETE FROM world_words WHERE id = ? AND user_id = ?").run(id, user.id);
}
