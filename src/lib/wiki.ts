/**
 * [[Page name]] links in wiki text: finding them, following a rename, and
 * turning them into Markdown links. [[Page name|other words]] shows other words.
 */

const LINK = /\[\[([^[\]|\n]+)(?:\|([^[\]\n]*))?\]\]/g;

/** How names are compared: capitals and extra spaces don't matter. */
export const nameKey = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();

/** A page name with nothing in it that would break a [[link]]. */
export const cleanName = (name: string) => name.replace(/[[\]|\n\r]/g, " ").replace(/\s+/g, " ").trim();

/** Every page name a text links to, each once, as written. */
export function linkedNames(text: string): string[] {
  const seen = new Map<string, string>();
  for (const [, name] of text.matchAll(LINK)) if (!seen.has(nameKey(name))) seen.set(nameKey(name), name.trim());
  return [...seen.values()];
}

/** The text with links to one page pointing at its new name. */
export function renameLinks(text: string, from: string, to: string) {
  const key = nameKey(from);
  return text.replace(LINK, (whole, name: string, shown?: string) => (nameKey(name) === key ? `[[${to}${shown === undefined ? "" : `|${shown}`}]]` : whole));
}

/** Where wiki links point in the Markdown; the page view turns these back into page names. */
export const WIKI_HREF = "#page:";

/** Markdown with each [[link]] as an ordinary link to #page:<name>. */
export function toMarkdown(text: string) {
  return text.replace(LINK, (_, name: string, shown?: string) => {
    const words = (shown?.trim() || name.trim()).replace(/([\\`*_{}<>#])/g, "\\$1");
    return `[${words}](${WIKI_HREF}${encodeURIComponent(name.trim()).replace(/[()]/g, (c) => (c === "(" ? "%28" : "%29"))})`;
  });
}

/** Whether a page's text or relations point at this name. */
export function pointsAt(entry: { body: string; links: Array<{ to: string }> }, name: string) {
  const key = nameKey(name);
  return entry.links.some((l) => nameKey(l.to) === key) || linkedNames(entry.body).some((n) => nameKey(n) === key);
}

/** The headings in an article (# to ###), for its contents list. Lines inside ``` blocks don't count. */
export function headings(text: string): Array<{ level: number; text: string }> {
  let fenced = false;
  const found: Array<{ level: number; text: string }> = [];
  for (const line of text.split("\n")) {
    if (line.trimStart().startsWith("```")) fenced = !fenced;
    const match = fenced ? null : /^(#{1,3})\s+(.+?)\s*#*$/.exec(line);
    if (match) found.push({ level: match[1].length, text: match[2].replace(LINK, (_, name: string, shown?: string) => shown || name).replace(/[*_`]/g, "") });
  }
  return found;
}
