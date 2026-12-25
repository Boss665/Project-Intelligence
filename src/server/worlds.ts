/**
 * Worldbuilder: worlds, their wiki pages, map, eras and AI conversation.
 *
 * Every function takes the signed-in person and only ever reads or writes
 * worlds they own or have joined (worldRow; inviting people is in ./people.ts).
 * The AI never changes a world by itself: what it suggests is kept beside the
 * conversation until the person adds it (answerProposal).
 */
import { cleanName, linkedNames, nameKey, renameLinks } from "@/lib/wiki";
import { mapFacts, MAP_LIMITS, MAP_STYLES, MIN_POINTS, onMap, simplify, type MapShape, type Point, type ShapeKind } from "@/lib/world-map";
import {
  EMPTY_DRAFT,
  ICON_IDS,
  WORLD_LIMITS as LIMITS,
  categoriesOf,
  typeOf,
  whenOf,
  formatYear,
  type CanonCheck,
  type Category,
  type EntryDraft,
  type EntryType,
  type Era,
  type Proposal,
  type World,
  type WorldCard,
  type WorldEntry,
  type WorldMessage,
  type WorldSummary,
} from "@/lib/worlds";
import { chapterName, type Chapter } from "@/lib/stories";
import { checkProduct, generate, parseJsonReply } from "./ai";
import { HttpError, type UserRow } from "./auth";
import { newId } from "./crypto";
import { db, deleteItem, getItem, saveItem, together } from "./db";

export type Input = Record<string, unknown>;

/* ---------- reading what the browser (or the AI) sends ---------- */

export const line = (value: unknown, max: number) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "");
export const prose = (value: unknown, max: number) => (typeof value === "string" ? value.replace(/\r\n?/g, "\n").trim().slice(0, max) : "");
export const list = (value: unknown): Input[] => (Array.isArray(value) ? value.filter((v): v is Input => Boolean(v) && typeof v === "object") : []);
const pageName = (value: unknown) => cleanName(typeof value === "string" ? value : "").slice(0, LIMITS.name).trim();

function year(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.max(-LIMITS.year, Math.min(LIMITS.year, n)) : null;
}

/** The category meant by an ID, or (as the AI writes it) a name. */
function readType(value: unknown, own: Category[]): EntryType | undefined {
  const key = typeof value === "string" ? nameKey(value) : "";
  return categoriesOf(own).find((t) => t.id === value || nameKey(t.label) === key || nameKey(t.plural) === key)?.id;
}

/** A whole page, cleaned; fields left out stay as they were in `was`. */
function readDraft(input: Input, own: Category[], was: EntryDraft = EMPTY_DRAFT): EntryDraft {
  const has = (key: string) => input[key] !== undefined;
  const type = readType(input.type, own) ?? was.type;
  const draft: EntryDraft = {
    type,
    name: has("name") ? pageName(input.name) : was.name,
    summary: has("summary") ? line(input.summary, LIMITS.summary) : was.summary,
    body: has("body") ? prose(input.body, LIMITS.body) : was.body,
    year: has("year") ? year(input.year) : was.year,
    yearEnd: has("yearEnd") ? year(input.yearEnd) : was.yearEnd,
    dateLabel: has("dateLabel") ? line(input.dateLabel, LIMITS.dateLabel) : was.dateLabel,
    facts: has("facts")
      ? list(input.facts)
          .map((f) => ({ label: line(f.label, LIMITS.label), value: line(f.value, LIMITS.value) }))
          .filter((f) => f.label && f.value)
          .slice(0, LIMITS.facts)
      : was.facts,
    links: has("links")
      ? list(input.links)
          .map((l) => ({ to: pageName(l.to), label: line(l.label, LIMITS.label) }))
          .filter((l) => l.to)
          .slice(0, LIMITS.relations)
      : was.links,
  };
  if (!draft.name) throw new HttpError(400, "Give the page a name.");
  // Only events are dated.
  if (draft.type !== "event") return { ...draft, year: null, yearEnd: null, dateLabel: "" };
  if (draft.year === null) draft.yearEnd = null;
  if (draft.year !== null && draft.yearEnd !== null && draft.yearEnd < draft.year) throw new HttpError(400, "The end year must be the same as the start year or later.");
  return draft;
}

function readShapes(value: unknown, entryIds: Set<string>): MapShape[] {
  const raw = list(value);
  if (raw.length > MAP_LIMITS.shapes) throw new HttpError(400, `A map holds up to ${MAP_LIMITS.shapes} shapes. Delete some first.`);
  const ids = new Set<string>();
  return raw.flatMap((s): MapShape[] => {
    const kind = s.kind as ShapeKind;
    if (!Object.hasOwn(MAP_STYLES, String(s.kind))) return [];
    const points = (Array.isArray(s.points) ? s.points : [])
      .filter((p): p is Point => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]))
      .slice(0, kind === "landmark" ? 1 : MAP_LIMITS.points)
      .map((p) => onMap([p[0], p[1]]));
    const id = line(s.id, 40);
    if (points.length < MIN_POINTS[kind] || !id || ids.has(id)) return [];
    ids.add(id);
    const entryId = typeof s.entryId === "string" && entryIds.has(s.entryId) ? s.entryId : "";
    return [{ id, kind, points, entryId, name: line(s.name, LIMITS.name), style: MAP_STYLES[kind].find((o) => o.id === s.style)?.id ?? MAP_STYLES[kind][0].id }];
  });
}

function readEras(value: unknown): Era[] {
  const raw = list(value);
  if (raw.length > LIMITS.eras) throw new HttpError(400, `A world can have up to ${LIMITS.eras} eras.`);
  return raw
    .map((e): Era => {
      const name = line(e.name, LIMITS.name);
      const start = year(e.start);
      const end = year(e.end);
      if (!name) throw new HttpError(400, "Give every era a name.");
      if (start === null) throw new HttpError(400, `Give ${name} a start year.`);
      if (end !== null && end < start) throw new HttpError(400, `${name} ends before it starts.`);
      return { id: line(e.id, 40) || newId("era"), name, start, end };
    })
    .sort((a, b) => a.start - b.start);
}

/* ---------- the tables ---------- */

interface WorldRow {
  id: string;
  user_id: string;
  name: string;
  genre: string;
  premise: string;
  map: string;
  map_rev: number;
  eras: string;
  eras_rev: number;
  categories: string;
  created_at: number;
  updated_at: number;
  owner_name: string;
  pages: number;
  people: number;
}
interface EntryRow {
  id: string;
  type: EntryType;
  name: string;
  summary: string;
  body: string;
  year: number | null;
  year_end: number | null;
  date_label: string;
  facts: string;
  links: string;
  created_at: number;
  updated_at: number;
}

const NOT_FOUND = "That world doesn't exist, or you can't open it any more.";
export const STALE = "This was changed since you opened it, in another tab or by someone who shares this world. Copy anything you want to keep, then reload the page.";

/** The worlds someone may open, their own and those they've joined, with what a list shows beside each. Takes their ID twice. */
const OPEN_WORLDS = `SELECT w.*, (SELECT name FROM users u WHERE u.id = w.user_id) AS owner_name,
    (SELECT COUNT(*) FROM world_entries e WHERE e.world_id = w.id) AS pages,
    (SELECT COUNT(*) FROM world_members m WHERE m.world_id = w.id AND m.user_id != '') AS people
  FROM worlds w WHERE (w.user_id = ? OR w.id IN (SELECT world_id FROM world_members WHERE user_id = ?))`;

/** A world the person owns or has joined, once they're allowed in Worldbuilder at all. "owner" is for what only its owner may do. */
export function worldRow(user: UserRow, id: string, only?: "owner"): WorldRow {
  checkProduct(user, "world");
  const row = db().prepare(`${OPEN_WORLDS} AND w.id = ?`).get(user.id, user.id, id) as unknown as WorldRow | undefined;
  if (!row) throw new HttpError(404, NOT_FOUND);
  if (only === "owner" && row.user_id !== user.id) throw new HttpError(403, "Only the person who made this world can do that.", "not-owner");
  return row;
}

const toEntry = (r: EntryRow): WorldEntry => ({
  id: r.id,
  type: r.type,
  name: r.name,
  summary: r.summary,
  body: r.body,
  year: r.year,
  yearEnd: r.year_end,
  dateLabel: r.date_label,
  facts: JSON.parse(r.facts),
  links: JSON.parse(r.links),
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const entriesOf = (worldId: string) =>
  (db().prepare("SELECT * FROM world_entries WHERE world_id = ? ORDER BY name COLLATE NOCASE").all(worldId) as unknown as EntryRow[]).map(toEntry);

function entryOf(worldId: string, id: string) {
  const row = db().prepare("SELECT * FROM world_entries WHERE id = ? AND world_id = ?").get(id, worldId) as unknown as EntryRow | undefined;
  if (!row) throw new HttpError(404, "That page doesn't exist, or it was deleted.");
  return toEntry(row);
}

const categoriesIn = (row: WorldRow) => JSON.parse(row.categories) as Category[];

const toSummary = (user: UserRow, row: WorldRow): WorldSummary => ({
  id: row.id,
  name: row.name,
  genre: row.genre,
  premise: row.premise,
  pages: row.pages,
  updatedAt: row.updated_at,
  owner: row.user_id === user.id ? null : row.owner_name,
  people: row.people,
});

function toWorld(user: UserRow, row: WorldRow): World {
  return {
    ...toSummary(user, row),
    shared: Boolean(db().prepare("SELECT 1 FROM world_members WHERE world_id = ?").get(row.id)),
    entries: entriesOf(row.id),
    categories: categoriesIn(row),
    eras: JSON.parse(row.eras),
    erasRev: row.eras_rev,
    map: JSON.parse(row.map),
    mapRev: row.map_rev,
  };
}

const touch = (worldId: string) => db().prepare("UPDATE worlds SET updated_at = ? WHERE id = ?").run(Date.now(), worldId);

/** Saves a page over an old one. The time always moves on, so two quick saves never look like the same version. */
function writeEntry(id: string, draft: EntryDraft, was: number) {
  db()
    .prepare(
      "UPDATE world_entries SET type = ?, name = ?, summary = ?, body = ?, year = ?, year_end = ?, date_label = ?, facts = ?, links = ?, updated_at = ? WHERE id = ?"
    )
    .run(draft.type, draft.name, draft.summary, draft.body, draft.year, draft.yearEnd, draft.dateLabel, JSON.stringify(draft.facts), JSON.stringify(draft.links), Math.max(Date.now(), was + 1), id);
}

function checkNameFree(entries: WorldEntry[], name: string, except?: string) {
  const twin = entries.find((e) => e.id !== except && nameKey(e.name) === nameKey(name));
  if (twin) throw new HttpError(409, `There's already a page called ${twin.name}. Pick another name.`, "name-taken");
}

/* ---------- worlds ---------- */

/** The map with fewer points and shapes and no names: enough for a small picture of it. */
const sketchOf = (map: MapShape[]): MapShape[] => map.slice(0, 120).map((s) => ({ ...s, name: "", points: simplify(s.points, 5) }));

export function listWorlds(user: UserRow): WorldCard[] {
  checkProduct(user, "world");
  const rows = db().prepare(`${OPEN_WORLDS} ORDER BY w.updated_at DESC`).all(user.id, user.id) as unknown as WorldRow[];
  return rows.map((r) => ({ ...toSummary(user, r), map: sketchOf(JSON.parse(r.map) as MapShape[]) }));
}

function readWorld(input: Input) {
  const name = line(input.name, LIMITS.worldName);
  if (!name) throw new HttpError(400, "Give your world a name.");
  return { name, genre: line(input.genre, LIMITS.genre), premise: prose(input.premise, LIMITS.premise) };
}

export function createWorld(user: UserRow, input: Input): World {
  checkProduct(user, "world");
  const { count } = db().prepare("SELECT COUNT(*) AS count FROM worlds WHERE user_id = ?").get(user.id) as { count: number };
  if (count >= LIMITS.worlds) throw new HttpError(409, `You can keep up to ${LIMITS.worlds} worlds. Delete one to make room.`);
  const { name, genre, premise } = readWorld(input);
  const id = newId("w");
  const now = Date.now();
  db().prepare("INSERT INTO worlds (id, user_id, name, genre, premise, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)").run(id, user.id, name, genre, premise, now, now);
  return getWorld(user, id);
}

export const getWorld = (user: UserRow, id: string) => toWorld(user, worldRow(user, id));

export function editWorld(user: UserRow, id: string, input: Input): World {
  worldRow(user, id, "owner");
  const { name, genre, premise } = readWorld(input);
  db().prepare("UPDATE worlds SET name = ?, genre = ?, premise = ?, updated_at = ? WHERE id = ?").run(name, genre, premise, Date.now(), id);
  return getWorld(user, id);
}

export function deleteWorld(user: UserRow, id: string) {
  const row = worldRow(user, id, "owner");
  together(() => eraseWorld(row));
}

/** Everything in a world, everyone's conversation about it included. Call it inside `together`. */
function eraseWorld(world: Pick<WorldRow, "id" | "user_id">) {
  const people = db().prepare("SELECT user_id FROM world_members WHERE world_id = ? AND user_id != ''").all(world.id) as Array<{ user_id: string }>;
  for (const id of [world.user_id, ...people.map((p) => p.user_id)]) forgetChat(world, id);
  for (const table of ["world_entries", "world_texts", "world_stories", "world_members"]) db().prepare(`DELETE FROM ${table} WHERE world_id = ?`).run(world.id);
  db().prepare("DELETE FROM worlds WHERE id = ?").run(world.id);
}

/* ---------- pages ---------- */

export function createEntry(user: UserRow, worldId: string, input: Input): WorldEntry {
  const world = worldRow(user, worldId);
  const draft = readDraft(input, categoriesIn(world));
  const entries = entriesOf(worldId);
  if (entries.length >= LIMITS.entries) throw new HttpError(409, `A world can have up to ${LIMITS.entries} pages. Delete some to make room.`);
  checkNameFree(entries, draft.name);
  const id = newId("we");
  const now = Date.now();
  db()
    .prepare(
      "INSERT INTO world_entries (id, world_id, user_id, type, name, summary, body, year, year_end, date_label, facts, links, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
    )
    .run(id, worldId, world.user_id, draft.type, draft.name, draft.summary, draft.body, draft.year, draft.yearEnd, draft.dateLabel, JSON.stringify(draft.facts), JSON.stringify(draft.links), now, now);
  touch(worldId);
  return entryOf(worldId, id);
}

/** Saves a page. `updatedAt` is the version it was edited from; a new name is followed by every link to the page. */
export function editEntry(user: UserRow, worldId: string, id: string, input: Input): WorldEntry {
  const own = categoriesIn(worldRow(user, worldId));
  const was = entryOf(worldId, id);
  if (Number(input.updatedAt) !== was.updatedAt) throw new HttpError(409, STALE, "stale");
  const draft = readDraft(input, own, was);
  const entries = entriesOf(worldId);
  checkNameFree(entries, draft.name, id);
  together(() => {
    if (draft.name !== was.name) {
      // A page can link to itself, so its own text follows the rename too.
      const follow = (e: EntryDraft) => ({
        ...e,
        body: renameLinks(e.body, was.name, draft.name),
        links: e.links.map((l) => (nameKey(l.to) === nameKey(was.name) ? { ...l, to: draft.name } : l)),
      });
      Object.assign(draft, follow(draft));
      for (const other of entries) {
        if (other.id === id) continue;
        const next = follow(other);
        if (next.body !== other.body || next.links.some((l, i) => l.to !== other.links[i].to)) writeEntry(other.id, next, other.updatedAt);
      }
    }
    writeEntry(id, draft, was.updatedAt);
    touch(worldId);
  });
  return entryOf(worldId, id);
}

/** Deletes a page and the relations to it. Its map shapes keep its name, and [[links]] to it become links to a missing page. */
export function deleteEntry(user: UserRow, worldId: string, id: string) {
  const row = worldRow(user, worldId);
  const gone = entryOf(worldId, id);
  together(() => {
    for (const other of entriesOf(worldId)) {
      const links = other.links.filter((l) => nameKey(l.to) !== nameKey(gone.name));
      if (other.id !== id && links.length !== other.links.length) writeEntry(other.id, { ...other, links }, other.updatedAt);
    }
    const shapes = JSON.parse(row.map) as MapShape[];
    if (shapes.some((s) => s.entryId === id)) {
      const map = shapes.map((s) => (s.entryId === id ? { ...s, entryId: "", name: gone.name } : s));
      db().prepare("UPDATE worlds SET map = ?, map_rev = map_rev + 1 WHERE id = ?").run(JSON.stringify(map), worldId);
    }
    db().prepare("DELETE FROM world_entries WHERE id = ?").run(id);
    touch(worldId);
  });
}

/* ---------- the person's own categories ---------- */

function readCategory(input: Input, own: Category[], id: string): Category {
  const label = pageName(input.label).slice(0, LIMITS.category).trim();
  const plural = pageName(input.plural).slice(0, LIMITS.category).trim() || label;
  if (!label) throw new HttpError(400, "Give the category a name.");
  // The AI and the filters know categories by name, so each name can mean only one.
  const others = categoriesOf(own.filter((c) => c.id !== id));
  const twin = others.find((t) => [label, plural].some((n) => nameKey(n) === nameKey(t.label) || nameKey(n) === nameKey(t.plural) || nameKey(n) === t.id));
  if (twin) throw new HttpError(409, `There's already a category called ${twin.plural}. Pick another name.`, "name-taken");
  return { id, label, plural, icon: ICON_IDS.find((i) => i === input.icon) ?? ICON_IDS[0] };
}

function writeCategories(worldId: string, categories: Category[]) {
  db().prepare("UPDATE worlds SET categories = ?, updated_at = ? WHERE id = ?").run(JSON.stringify(categories), Date.now(), worldId);
}

export function createCategory(user: UserRow, worldId: string, input: Input): Category {
  const own = categoriesIn(worldRow(user, worldId));
  if (own.length >= LIMITS.categories) throw new HttpError(409, `A world can have up to ${LIMITS.categories} categories of its own.`);
  const category = readCategory(input, own, newId("cat"));
  writeCategories(worldId, [...own, category]);
  return category;
}

export function editCategory(user: UserRow, worldId: string, id: string, input: Input): Category {
  const own = categoriesIn(worldRow(user, worldId));
  if (!own.some((c) => c.id === id)) throw new HttpError(404, "That category doesn't exist, or it was deleted.");
  const category = readCategory(input, own, id);
  writeCategories(worldId, own.map((c) => (c.id === id ? category : c)));
  return category;
}

/** Deletes a category. Its pages aren't deleted: they move to the category in `moveTo`. */
export function deleteCategory(user: UserRow, worldId: string, id: string, input: Input) {
  const own = categoriesIn(worldRow(user, worldId));
  if (!own.some((c) => c.id === id)) throw new HttpError(404, "That category doesn't exist, or it was deleted.");
  const left = own.filter((c) => c.id !== id);
  const pages = entriesOf(worldId).filter((e) => e.type === id);
  const moveTo = readType(input.moveTo, left);
  if (pages.length > 0 && !moveTo) throw new HttpError(400, "Choose a category for its pages to move to.");
  together(() => {
    for (const page of pages) writeEntry(page.id, { ...page, type: moveTo! }, page.updatedAt);
    writeCategories(worldId, left);
  });
}

/* ---------- the map and the eras ---------- */

export function saveMap(user: UserRow, worldId: string, input: Input) {
  const row = worldRow(user, worldId);
  if (Number(input.rev) !== row.map_rev) throw new HttpError(409, STALE, "stale");
  const map = readShapes(input.map, new Set(entriesOf(worldId).map((e) => e.id)));
  db().prepare("UPDATE worlds SET map = ?, map_rev = map_rev + 1, updated_at = ? WHERE id = ?").run(JSON.stringify(map), Date.now(), worldId);
  return { map, mapRev: row.map_rev + 1 };
}

export function saveEras(user: UserRow, worldId: string, input: Input) {
  const row = worldRow(user, worldId);
  if (Number(input.rev) !== row.eras_rev) throw new HttpError(409, STALE, "stale");
  const eras = readEras(input.eras);
  db().prepare("UPDATE worlds SET eras = ?, eras_rev = eras_rev + 1, updated_at = ? WHERE id = ?").run(JSON.stringify(eras), Date.now(), worldId);
  return { eras, erasRev: row.eras_rev + 1 };
}

/* ---------- what the AI is told about a world ---------- */

/** Most characters of a world sent with one request (about 6k tokens). */
export const CANON_CHARS = 24_000;

/** What else the AI is told beside the world itself. */
export interface MoreCanon {
  stories?: string[];
  words?: string[];
}

/** The person's stories in outline, latest first, and the words from their dictionary that come up in `text`. */
export function moreCanon(user: UserRow, worldId: string, text: string): MoreCanon {
  const stories = db().prepare("SELECT title, board FROM world_stories WHERE world_id = ? ORDER BY updated_at DESC").all(worldId) as Array<{ title: string; board: string }>;
  const words = db().prepare("SELECT word, meaning FROM world_words WHERE user_id = ? ORDER BY word_key").all(user.id) as Array<{ word: string; meaning: string }>;
  const said = text.toLowerCase().replaceAll("’", "'").replace(/\s+/g, " ");
  return {
    stories: stories.flatMap((s) => [
      `${s.title}:`,
      ...(JSON.parse(s.board) as Chapter[]).map((c, i) => `- ${chapterName(c, i)}: ${c.scenes.map((x) => [x.title, x.note.slice(0, 120)].filter(Boolean).join(", ")).filter(Boolean).join("; ") || "nothing planned yet"}`),
    ]),
    words: words.filter((w) => mentions(said, w.word)).map((w) => `- ${w.word}${w.meaning ? `: ${w.meaning}` : ""}`),
  };
}

/** One page in full, as the AI reads it. */
function pageText(e: WorldEntry, own: Category[]) {
  const when = e.type === "event" ? whenOf(e) : "";
  return [
    `## ${e.name} (${typeOf(e.type, own).label}${when ? `, ${when}` : ""})`,
    e.summary,
    e.facts.map((f) => `${f.label}: ${f.value}`).join("; "),
    e.links.map((l) => `${l.label || "related to"}: ${l.to}`).join("; "),
    e.body,
  ]
    .filter(Boolean)
    .join("\n");
}

/** Whether a text mentions a name as whole words, whatever the capitals. */
function mentions(text: string, name: string) {
  const escaped = nameKey(name).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "u").test(text);
}

/**
 * The world as text for the AI, within CANON_CHARS. Every page is listed by
 * name first, in up to three quarters of the space; then the eras, dated events, map, stories and dictionary; then pages in full, the
 * ones the conversation names first, then those linked to them, then the
 * latest edits. Anything left out is said to be left out.
 */
export function canonFor(world: World, recentText: string, more: MoreCanon = {}): { text: string; readInFull: number } {
  const cap = CANON_CHARS;
  const parts: string[] = [];
  let room = cap;
  const push = (text: string) => {
    parts.push(text);
    room -= text.length + 2;
  };
  /** A titled list that stops at `share` characters and says how much it left out. */
  const section = (title: string, lines: string[], share: number) => {
    if (lines.length === 0) return;
    const kept: string[] = [];
    let used = title.length + 40;
    for (const l of lines) {
      if (used + l.length + 1 > Math.min(share, room)) break;
      kept.push(l);
      used += l.length + 1;
    }
    if (kept.length < lines.length) kept.push(`(${lines.length - kept.length} more not shown)`);
    push(`${title}\n${kept.join("\n")}`);
  };

  const { entries } = world;
  push(`THE WORLD: ${world.name}${world.genre ? ` (${world.genre})` : ""}${world.premise ? `\n${world.premise}` : ""}`);
  // Summaries are dropped before names are: the AI should at least know every page exists.
  const index = (summaryChars: number) => entries.map((e) => `- ${e.name} (${typeOf(e.type, world.categories).label})${summaryChars && e.summary ? `: ${e.summary.slice(0, summaryChars)}` : ""}`);
  const share = cap * 0.38;
  const lines = [LIMITS.summary, 90].map(index).find((l) => l.join("\n").length < share - 60) ?? index(0);
  // Only hundreds of long names pass this, and then it says how many are missing.
  section(`EVERY PAGE (${entries.length})`, lines, cap * 0.75);
  section("ERAS", world.eras.map((e) => `- ${e.name}: ${formatYear(e.start)} to ${e.end === null ? "now" : formatYear(e.end)}`), 1500);
  const dated = entries.filter((e) => e.type === "event" && e.year !== null).sort((a, b) => a.year! - b.year!);
  section("DATED EVENTS, IN ORDER", dated.map((e) => `- ${whenOf({ ...e, dateLabel: "" })}${e.dateLabel ? ` (${e.dateLabel})` : ""}: ${e.name}`), 2500);
  const names = new Map(entries.map((e) => [e.id, e.name]));
  section("THE MAP", mapFacts(world.map, (s) => names.get(s.entryId) ?? s.name).map((l) => `- ${l}`), 2500);

  section("STORIES SET HERE, AS STORYBOARDED", more.stories ?? [], 3500);
  section("THE PERSON'S OWN WORDS (spell them this way)", more.words ?? [], 1500);

  const said = recentText.toLowerCase().replace(/\s+/g, " ");
  const byName = new Map(entries.map((e) => [nameKey(e.name), e]));
  const named = entries.filter((e) => mentions(said, e.name));
  const near = named.flatMap((e) => [...e.links.map((l) => l.to), ...linkedNames(e.body)].map((n) => byName.get(nameKey(n))).filter((x) => x !== undefined));
  const latest = [...entries].sort((a, b) => b.updatedAt - a.updatedAt);
  const order = new Set([...entries.filter((e) => e.type === "rule"), ...named, ...near, ...latest]);
  const full: string[] = [];
  let left = room - 60;
  for (const e of order) {
    const text = pageText(e, world.categories);
    // A long page that doesn't fit is skipped, so shorter ones after it still get in.
    if (text.length + 2 > left) continue;
    full.push(text);
    left -= text.length + 2;
  }
  if (full.length > 0) push(`PAGES IN FULL (${full.length} of ${entries.length})\n${full.join("\n\n")}`);
  return { text: parts.join("\n\n").slice(0, cap), readInFull: full.length };
}

/* ---------- asking the AI ---------- */

const CHAT = "world-chat";
/** Everyone has a conversation of their own about a world. An item's ID can't be used twice, so a collaborator's also has theirs in it. */
const chatId = (world: Pick<WorldRow, "id" | "user_id">, userId: string) => `wc_${world.id}${world.user_id === userId ? "" : `_${userId}`}`;
/** Most messages kept in a world's conversation (the AI sees fewer: see MAX_HISTORY in ./ai.ts). */
const MAX_MESSAGES = 60;
/** Longest reply, on every tier: room for the suggestion cards after the answer. */
const REPLY_TOKENS = 6000;
/** Most suggestions taken from one reply. */
const MAX_PROPOSALS = 8;

interface SavedChat {
  id: string;
  messages: WorldMessage[];
}

const readChat = (user: UserRow, world: WorldRow) => getItem<SavedChat>(user.id, CHAT, chatId(world, user.id))?.messages ?? [];
function writeChat(user: UserRow, world: WorldRow, messages: WorldMessage[]) {
  const saved: SavedChat = { id: chatId(world, user.id), messages: messages.slice(-MAX_MESSAGES) };
  saveItem(user.id, CHAT, saved);
}
export const forgetChat = (world: Pick<WorldRow, "id" | "user_id">, userId: string) => deleteItem(userId, CHAT, chatId(world, userId));

export const getChat = (user: UserRow, worldId: string): WorldMessage[] => readChat(user, worldRow(user, worldId));
export const clearChat = (user: UserRow, worldId: string) => forgetChat(worldRow(user, worldId), user.id);

const proposalFormat = (own: Category[]) => `SUGGESTING PAGES
When the person wants something added to the world or changed in it, write your normal reply first, then end with one block exactly like this:
\`\`\`canon
{"pages": [{"action": "add", "type": "character", "name": "Maren Vell", "summary": "one line", "body": "a few short paragraphs in Markdown, with [[Page name]] links to other pages", "facts": [{"label": "Born", "value": "Vell"}], "links": [{"to": "Page name", "label": "child of"}]}]}
\`\`\`
- type is one of: ${categoriesOf(own).map((t) => t.label.toLowerCase()).join(", ")}. An event can also have "year" and "yearEnd" (whole numbers) and "dateLabel" (the date in the world's words).
- To change a page, use "action": "change" with that page's exact name, and only the parts that change. "body" replaces the whole text, so include what should stay, and only rewrite a body you can see in full above.
- At most ${MAX_PROPOSALS} pages. The app shows them as cards and the person decides, so never say something has been added or saved, and don't mention the block.
- Leave the block out when nothing should be added or changed.`;

/** Takes the ```canon block out of a reply and reads the suggestions in it. */
export function readProposals(reply: string, { entries, categories }: Pick<World, "entries" | "categories">): { text: string; proposals: Proposal[]; lost: boolean } {
  // Smaller models sometimes call the block json, or forget to close it.
  const block = /```(?:canon|json)[ \t]*\n([\s\S]*?)(?:\n[ \t]*```|$)/.exec(reply);
  // Ordinary JSON the person asked for stays in the reply.
  if (!block || (block[0].startsWith("```json") && !block[1].includes('"pages"'))) return { text: reply.trim(), proposals: [], lost: false };
  const text = reply.replace(block[0], "").trim();
  let raw: Input[];
  try {
    raw = list(parseJsonReply<{ pages?: unknown }>(block[1]).pages);
  } catch {
    return { text, proposals: [], lost: true };
  }
  const byName = new Map(entries.map((e) => [nameKey(e.name), e]));
  const taken = new Set<string>();
  const proposals = raw.slice(0, MAX_PROPOSALS).flatMap((input): Proposal[] => {
    const name = pageName(input.name);
    const existing = byName.get(nameKey(name));
    if (!name || taken.has(nameKey(name)) || (input.action === "change" && !existing)) return [];
    let clean: EntryDraft;
    try {
      clean = readDraft({ ...input, name: existing?.name ?? name }, categories, existing);
    } catch {
      return [];
    }
    taken.add(nameKey(name));
    const base = { id: newId("wp"), status: "waiting" as const };
    // "Add" for a page that's already there is really a change to it.
    if (!existing) return [{ ...base, action: "add", draft: clean }];
    const changed = (Object.keys(EMPTY_DRAFT) as Array<keyof EntryDraft>).filter((k) => JSON.stringify(clean[k]) !== JSON.stringify(existing[k]));
    if (changed.length === 0) return [];
    return [{ ...base, action: "change", entryId: existing.id, draft: { name: existing.name, ...Object.fromEntries(changed.map((k) => [k, clean[k]])) } }];
  });
  return { text, proposals, lost: proposals.length === 0 && raw.length > 0 };
}

/** What became of earlier suggestions, so the AI doesn't repeat them or think they're canon. */
function proposalNotes(messages: WorldMessage[]) {
  const all = messages.flatMap((m) => m.proposals ?? []).slice(-20);
  if (all.length === 0) return "";
  const WORD = { waiting: "not decided", added: "accepted", dismissed: "turned down" } as const;
  return `YOUR EARLIER SUGGESTIONS\n${all.map((p) => `- ${p.draft.name}: ${WORD[p.status]}`).join("\n")}`;
}

export async function ask(user: UserRow, worldId: string, input: Input): Promise<WorldMessage[]> {
  const row = worldRow(user, worldId);
  const world = toWorld(user, row);
  const question = prose(input.text, 6000);
  if (!question) throw new HttpError(400, "Type a message first.");
  const before = readChat(user, row);
  const recent = [...before.slice(-3).map((m) => m.text), question].join("\n");
  const reply = await generate(user, {
    mode: "world",
    instructions: [canonFor(world, recent, moreCanon(user, worldId, recent)).text, proposalNotes(before), proposalFormat(world.categories)].filter(Boolean).join("\n\n"),
    messages: [...before, { role: "user" as const, text: question }],
    maxReplyTokens: REPLY_TOKENS,
  });
  // The world may have changed while the AI was writing, so read it (and the conversation) again.
  const { text, proposals, lost } = readProposals(reply, getWorld(user, worldId));
  const messages: WorldMessage[] = [
    ...readChat(user, row),
    { id: newId("m"), role: "user", text: question },
    {
      id: newId("m"),
      role: "assistant",
      text: text || (proposals.length > 0 ? "Here's what I'd suggest." : "I couldn't put that into words. Please ask again."),
      ...(proposals.length > 0 ? { proposals } : {}),
      ...(lost ? { lost } : {}),
    },
  ];
  writeChat(user, row, messages);
  return readChat(user, row);
}

/** Adds one of the AI's suggestions to the world (as it is, or as the person edited it), or dismisses it. */
export function answerProposal(user: UserRow, worldId: string, proposalId: string, input: Input): WorldMessage[] {
  const row = worldRow(user, worldId);
  const messages = readChat(user, row);
  const proposal = messages.flatMap((m) => m.proposals ?? []).find((p) => p.id === proposalId);
  if (!proposal) throw new HttpError(404, "That suggestion isn't here any more. Ask the AI again.");
  if (proposal.status !== "waiting") throw new HttpError(409, proposal.status === "added" ? "That's already in your world." : "You already dismissed that one.", "answered");
  if (input.answer !== "add" && input.answer !== "dismiss") throw new HttpError(400, "Choose to add or dismiss it.");
  // The page and the card change together, so a card can't be left offering what's already been done.
  together(() => {
    if (input.answer === "add") {
      const edited = list([input.entry])[0];
      if (proposal.action === "change") {
        const now = entryOf(worldId, proposal.entryId!);
        // A name in an untouched suggestion only says which page it's for; the page may have been renamed since.
        const change = edited ?? { ...proposal.draft, name: now.name };
        // The version the person was looking at, so a change someone else made meanwhile isn't lost.
        editEntry(user, worldId, now.id, { ...change, updatedAt: input.updatedAt });
      } else {
        createEntry(user, worldId, edited ?? { ...proposal.draft });
      }
    }
    proposal.status = input.answer === "add" ? "added" : "dismissed";
    writeChat(user, row, messages);
  });
  return messages;
}

/* ---------- checking for contradictions ---------- */

/** Asks the AI for contradictions: between one page and the rest of the world, or anywhere in it. */
export async function checkCanon(user: UserRow, worldId: string, input: Input): Promise<CanonCheck> {
  const world = getWorld(user, worldId);
  if (world.entries.length < 2) throw new HttpError(400, "Add at least two pages first, so there's something to compare.");
  const entry = typeof input.entryId === "string" && input.entryId ? entryOf(worldId, input.entryId) : null;
  const canon = canonFor(world, entry?.name ?? "");
  const reply = await generate(user, {
    mode: "world",
    instructions:
      `${canon.text}\n\nOUTPUT FORMAT\nLook for real contradictions: dates that can't both be true, someone in two places or alive after they died, a rule the story breaks, a family or allegiance that doesn't fit, a place the map puts somewhere else. ` +
      "Not gaps, style or things that are merely unexplained. Don't guess about pages you can only see by summary. " +
      'Reply with only JSON, no other text: {"issues": [{"pages": ["Page name", "Page name"], "problem": "what clashes, in one or two sentences", "fix": "one way to settle it"}]}. Use an empty list if nothing clashes.',
    messages: [{ role: "user", text: entry ? `Check the page "${entry.name}" against the rest of the world.` : "Check the whole world for contradictions." }],
    maxReplyTokens: REPLY_TOKENS,
  });
  const names = new Map(world.entries.map((e) => [nameKey(e.name), e.name]));
  const issues = list(parseJsonReply<{ issues?: unknown }>(reply).issues)
    .map((i) => ({
      pages: [...new Set((Array.isArray(i.pages) ? i.pages : []).flatMap((p) => names.get(nameKey(String(p))) ?? []))],
      problem: line(i.problem, 600),
      fix: line(i.fix, 600),
    }))
    .filter((i) => i.problem)
    .slice(0, 30);
  return { issues, readInFull: canon.readInFull, total: world.entries.length };
}

/**
 * Removes everything Worldbuilder keeps for someone, when their account is deleted: call it inside `together`, before
 * the account goes. What they wrote in other people's worlds stays there. (Their conversations are `items`, removed with the rest.)
 */
export function deleteWorldsOf(userId: string) {
  const worlds = db().prepare("SELECT id, user_id FROM worlds WHERE user_id = ?").all(userId) as Array<Pick<WorldRow, "id" | "user_id">>;
  worlds.forEach(eraseWorld);
  db().prepare("DELETE FROM world_members WHERE user_id = ? OR email = (SELECT email FROM users WHERE id = ?)").run(userId, userId);
  db().prepare("DELETE FROM world_words WHERE user_id = ?").run(userId);
}
