"use client";

import { ArrowLeft, ChevronDown, Pencil, Plus, Search, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useMemo, useRef, useState, type ReactNode } from "react";
import { useSWRConfig } from "swr";
import { Button, ButtonLink, Card, ErrorNote, Tag } from "@/components/ui/core";
import { Input } from "@/components/ui/form";
import { Markdown } from "@/components/ui/markdown";
import { createEntry, deleteEntry, deleteWorld, editEntry, editWorld, keys } from "@/lib/api";
import { cn } from "@/lib/cn";
import { headings, linkedNames, nameKey, pageIn, pointsAt, toMarkdown } from "@/lib/wiki";
import type { MapShape } from "@/lib/world-map";
import { EMPTY_DRAFT, ENTRY_TYPES, categoriesOf, typeOf, whenOf, type EntryDraft, type EntryType, type World, type WorldEntry } from "@/lib/worlds";
import { forget } from "./autosave";
import { CanonCheckPanel } from "./canon-check";
import { CategoryIndex, CategoryPage } from "./categories";
import { EntryForm } from "./entry-form";
import { PartIcon } from "./icons";
import { MiniMap } from "./mini-map";
import { TypeIcon } from "./type-icon";
import { ago, draftFor, draftKey, dropDraft, keepDraft, problemOf, useWorld, worldHref } from "./use-world";
import { WorldForm } from "./worlds";

/** The wiki tab: an index of pages beside the front page, one page, or the form to write one. */
export function Wiki({
  world,
  page,
  category,
  editing,
  start,
}: {
  world: World;
  /** The open page's ID, "new", or null for the front page. */
  page: string | null;
  /** The category to list, or null. */
  category: EntryType | null;
  editing: boolean;
  /** For a new page: what's filled in already. */
  start: { name: string; type?: EntryType; year: number | null };
}) {
  const entry = world.entries.find((e) => e.id === page);
  const front = !page && !category;
  return (
    <div className="mx-auto grid w-full max-w-[1320px] flex-1 items-start md:grid-cols-[264px_minmax(0,1fr)]">
      {/* On a phone the index is on the front page only; an open page has a link back to it. */}
      <PageIndex world={world} open={page} className={front ? "flex" : "hidden md:flex"} />
      <div className={cn("min-w-0 px-4 pt-6 pb-20 sm:px-6 md:order-none md:pt-9 lg:px-10", front && "order-first")}>
        {!front && (
          <ButtonLink href={worldHref(world.id)} variant="quiet" size="sm" className="mb-3 -ml-3 md:hidden">
            <ArrowLeft size={16} aria-hidden="true" />
            The wiki
          </ButtonLink>
        )}
        {page === "new" ? (
          <PageEditor key={`new/${start.name}/${start.type}/${start.year}`} world={world} start={start} />
        ) : entry && editing ? (
          <PageEditor key={entry.id} world={world} entry={entry} />
        ) : entry ? (
          <PageView key={entry.id} world={world} entry={entry} />
        ) : page ? (
          <MissingPage key={page} world={world} page={page} />
        ) : category ? (
          <CategoryPage key={category} world={world} id={category} />
        ) : (
          <FrontPage world={world} />
        )}
      </div>
    </div>
  );
}

/** A page that isn't there. If someone else deleted it in the middle of an edit, the edit can still be saved as a new page. */
function MissingPage({ world, page }: { world: World; page: string }) {
  const router = useRouter();
  const [left] = useState(() => draftFor(draftKey(world.id, page)));
  return (
    <div className="flex flex-col items-start gap-4">
      <ErrorNote>{left ? "This page was deleted while you were editing it. What you wrote is still here." : "That page doesn't exist, or it was deleted."}</ErrorNote>
      <div className="flex flex-wrap gap-2">
        {left && (
          <Button
            variant="primary"
            onClick={() => {
              keepDraft(draftKey(world.id, "new"), { draft: left.draft });
              dropDraft(draftKey(world.id, page));
              router.push(worldHref(world.id, { page: "new" }));
            }}
          >
            Make it a new page
          </Button>
        )}
        <ButtonLink href={worldHref(world.id)}>Back to the wiki</ButtonLink>
      </div>
    </div>
  );
}

/* ---------- the index ---------- */

function PageIndex({ world, open, className }: { world: World; open: string | null; className: string }) {
  const [search, setSearch] = useState("");
  const key = nameKey(search);
  const shown = world.entries.filter((e) => !key || nameKey(`${e.name} ${e.summary}`).includes(key) || nameKey(e.body).includes(key));
  const groups = categoriesOf(world.categories)
    .map((t) => ({ ...t, pages: shown.filter((e) => e.type === t.id) }))
    .filter((g) => g.pages.length > 0);

  return (
    <nav
      aria-label="Pages"
      className={cn(className, "flex-col gap-3 px-4 pt-6 pb-16 sm:px-6 md:sticky md:top-[105px] md:h-[calc(100dvh-105px)] md:overflow-y-auto md:border-r md:border-line md:px-3 md:pt-5 md:pb-6 lg:top-[61px] lg:h-[calc(100dvh-61px)]")}
    >
      <ButtonLink href={worldHref(world.id, { page: "new" })} className="justify-between!">
        New page
        <Plus size={17} className="text-accent" aria-hidden="true" />
      </ButtonLink>
      {world.entries.length > 0 && (
        <>
          <label className="relative block">
            <span className="sr-only">Search pages</span>
            <Search size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" aria-hidden="true" />
            <Input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search pages" className="pl-9" />
          </label>
          {groups.map((group) => (
            <section key={group.id} className="flex flex-col">
              <h2>
                <Link
                  href={worldHref(world.id, { category: group.id })}
                  className="group flex min-h-11 items-center gap-2 rounded-lg px-2 text-[13px] font-medium text-muted transition-colors duration-150 hover:text-ink md:min-h-9"
                >
                  <TypeIcon type={group.id} own={world.categories} size={17} className="text-world/80" />
                  <span className="min-w-0 flex-1 truncate">{group.plural}</span>
                  <span className="font-normal tabular-nums">{group.pages.length}</span>
                </Link>
              </h2>
              {/* Hung under its heading's name, so the icons make a column to scan down. */}
              <ul>
                {group.pages.map((e) => (
                  <li key={e.id}>
                    <Link
                      href={worldHref(world.id, { page: e.id })}
                      aria-current={open === e.id ? "page" : undefined}
                      className={cn(
                        "flex min-h-11 items-center rounded-lg pr-2 pl-[33px] text-[14.5px] transition-colors duration-150 md:min-h-8",
                        open === e.id ? "bg-selected font-semibold text-ink" : "text-ink/90 hover:bg-hover hover:text-ink"
                      )}
                    >
                      <span className="truncate">{e.name}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {shown.length === 0 && (
            <p className="px-2 text-sm text-muted">
              Nothing matches.{" "}
              <Link href={worldHref(world.id, { page: "new", name: search.trim() })} className="text-ink underline">
                Write a page called {search.trim()}
              </Link>
            </p>
          )}
        </>
      )}
    </nav>
  );
}

/* ---------- the front page ---------- */

function FrontPage({ world }: { world: World }) {
  const router = useRouter();
  const { mutate } = useSWRConfig();
  const { show } = useWorld(world.id);
  const [editing, setEditing] = useState(false);
  const [problem, setProblem] = useState("");
  const mine = world.owner === null;
  const recent = useMemo(() => [...world.entries].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 8), [world.entries]);
  const missing = useMemo(() => wantedPages(world.entries), [world.entries]);

  async function remove() {
    if (!window.confirm(`Delete ${world.name}, with its ${world.entries.length} page${world.entries.length === 1 ? "" : "s"}, map, timeline and conversation?${world.people > 0 ? ` It goes for the ${world.people === 1 ? "other person" : `${world.people} others`} in it too.` : ""} This can't be undone.`)) return;
    try {
      await deleteWorld(world.id);
      forget(world.id);
      void mutate(keys.worlds);
      router.push("/");
    } catch (e) {
      setProblem(problemOf(e));
    }
  }

  if (editing) {
    return (
      <Card>
        <h1 className="font-display text-xl font-semibold">About this world</h1>
        <WorldForm
          world={world}
          submit="Save"
          onCancel={() => setEditing(false)}
          save={async (input) => {
            await show(await editWorld(world.id, input));
            void mutate(keys.worlds);
            setEditing(false);
          }}
        />
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
          <span className="text-[13px] text-muted">Deleting a world removes everything in it for good.</span>
          <Button variant="danger" size="sm" onClick={remove}>
            <Trash2 size={15} aria-hidden="true" />
            Delete this world
          </Button>
        </div>
        {problem && <ErrorNote>{problem}</ErrorNote>}
      </Card>
    );
  }

  return (
    <div className="flex max-w-[960px] flex-col gap-11">
      <header className="rise-in grid items-start gap-x-10 gap-y-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-start justify-between gap-4">
              <h1 className="min-w-0 font-display text-[34px] leading-[1.06] font-semibold text-balance break-words sm:text-[44px]">{world.name}</h1>
              {mine && (
                <Button size="sm" variant="quiet" onClick={() => setEditing(true)}>
                  <Pencil size={15} aria-hidden="true" />
                  Edit
                </Button>
              )}
            </div>
            {(world.genre || !mine) && <p className="text-muted">{[world.genre, !mine && `made by ${world.owner}`].filter(Boolean).join(" · ")}</p>}
          </div>
          {world.premise ? (
            <p className="max-w-[62ch] font-prose text-[18px] leading-[1.65] whitespace-pre-wrap text-ink/90">{world.premise}</p>
          ) : mine && (
            <button type="button" onClick={() => setEditing(true)} className="min-h-11 self-start rounded-lg text-left text-muted underline underline-offset-4 hover:text-ink">
              Add a premise, so Lightspeed knows what makes this world different
            </button>
          )}
        </div>
        <Link href={worldHref(world.id, { tab: "map" })} className="group flex w-full max-w-[460px] flex-col gap-2 xl:max-w-none">
          <MiniMap shapes={world.map} seed={world.id} className="transition-colors duration-150 group-hover:border-silver-dim" />
          <span className="flex items-center gap-2 text-[14px] text-muted transition-colors duration-150 group-hover:text-ink">
            <PartIcon part="map" size={17} />
            {world.map.length > 0 ? "Open the map" : "Nobody has mapped this world yet. Draw it"}
          </span>
        </Link>
      </header>

      {world.entries.length === 0 ? (
        <FirstPages world={world} />
      ) : (
        <>
          <CategoryIndex world={world} />
          <section className="flex flex-col gap-3">
            <h2 className="font-display text-lg font-semibold">Recent changes</h2>
            <ul className="divide-y divide-line border-y border-line">
              {/* Fewer on a phone, where the index of pages is below. */}
              {recent.map((e) => (
                <li key={e.id} className="max-md:nth-[n+5]:hidden">
                  <PageRow world={world} entry={e} note={ago(e.updatedAt)} />
                </li>
              ))}
            </ul>
          </section>
          {missing.length > 0 && (
            <section className="flex flex-col gap-3">
              <div className="flex flex-col gap-1">
                <h2 className="font-display text-lg font-semibold">Mentioned but not written</h2>
                <p className="text-[14px] text-muted">Pages you&apos;ve linked to that don&apos;t exist yet. Pick one to write it.</p>
              </div>
              <ul className="flex flex-wrap gap-2">
                {missing.map((m) => (
                  <li key={m.name}>
                    <Link
                      href={worldHref(world.id, { page: "new", name: m.name })}
                      className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-dashed border-line-strong px-3.5 text-sm transition-colors duration-150 hover:border-silver-dim hover:bg-hover"
                    >
                      {m.name}
                      <span className="text-xs text-muted tabular-nums" title={`Linked from ${m.count} page${m.count === 1 ? "" : "s"}`}>
                        {m.count}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}

/** Names the wiki links to that have no page, most linked first. */
function wantedPages(entries: WorldEntry[]) {
  const have = new Set(entries.map((e) => nameKey(e.name)));
  const wanted = new Map<string, { name: string; count: number }>();
  for (const entry of entries) {
    for (const name of namesIn(entry)) {
      const key = nameKey(name);
      if (have.has(key)) continue;
      wanted.set(key, { name: wanted.get(key)?.name ?? name, count: (wanted.get(key)?.count ?? 0) + 1 });
    }
  }
  return [...wanted.values()].sort((a, b) => b.count - a.count).slice(0, 24);
}

/** An empty world: what the kinds of page are, and quicker ways to begin. */
function FirstPages({ world }: { world: World }) {
  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <h2 className="font-display text-xl font-semibold">Start anywhere</h2>
        <p className="max-w-[62ch] text-muted">Most worlds begin with one place someone could stand in, or one rule everything else follows from. Pick a kind of page to write the first one.</p>
      </div>
      <ul className="divide-y divide-line border-y border-line">
        {ENTRY_TYPES.map((t) => (
          <li key={t.id}>
            <Link href={worldHref(world.id, { page: "new", type: t.id })} className="group flex min-h-14 items-center gap-4 px-2 py-2.5 transition-colors duration-150 hover:bg-hover/60">
              <TypeIcon type={t.id} own={[]} size={24} className="text-world" />
              <span className="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-baseline sm:gap-4">
                <span className="w-28 shrink-0 font-medium">{t.label}</span>
                <span className="text-[14px] text-muted">{t.hint}</span>
              </span>
              <Plus size={17} className="shrink-0 text-muted transition-colors group-hover:text-accent" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <ButtonLink href={worldHref(world.id, { tab: "lightspeed", say: "Suggest three pages to start this world with, going by its premise." })}>
          <PartIcon part="lightspeed" size={18} />
          Ask Lightspeed for first ideas
        </ButtonLink>
        <ButtonLink href={worldHref(world.id, { tab: "map" })}>
          <PartIcon part="map" size={18} />
          Start with a map
        </ButtonLink>
      </div>
    </section>
  );
}

export function PageRow({ world, entry, note }: { world: World; entry: WorldEntry; note?: ReactNode }) {
  return (
    <Link href={worldHref(world.id, { page: entry.id })} className="flex min-h-14 items-center gap-3.5 px-2 py-2.5 transition-colors duration-150 hover:bg-hover/60">
      <TypeIcon type={entry.type} own={world.categories} size={21} className="text-world/85" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-medium">{entry.name}</span>
        {entry.summary && <span className="truncate text-[13.5px] text-muted">{entry.summary}</span>}
      </span>
      {note && <span className="shrink-0 text-[13px] text-muted">{note}</span>}
    </Link>
  );
}

/* ---------- links between pages ---------- */

const namesIn = (entry: WorldEntry) => [...new Map([...entry.links.map((l) => l.to), ...linkedNames(entry.body)].map((n) => [nameKey(n), n])).values()];

/** A link to a page by name: solid if it exists, dashed if it's still to be written. */
export function PageLink({ world, name, children }: { world: World; name: string; children?: ReactNode }) {
  const entry = world.entries.find((e) => nameKey(e.name) === nameKey(name));
  return entry ? (
    <Link href={worldHref(world.id, { page: entry.id })} title={entry.summary || undefined} className="text-ink underline decoration-world/60 decoration-1 underline-offset-4 transition-colors duration-150 hover:decoration-world">
      {children ?? entry.name}
    </Link>
  ) : (
    <Link
      href={worldHref(world.id, { page: "new", name })}
      title="Not written yet. Press to write it"
      className="text-muted underline decoration-line-strong decoration-dashed decoration-1 underline-offset-4 transition-colors duration-150 hover:text-ink hover:decoration-silver"
    >
      {children ?? name}
      <span className="sr-only"> (not written yet)</span>
    </Link>
  );
}

/** Wiki text with its [[links]] working. */
export function WikiText({ world, children }: { world: World; children: string }) {
  const link = useCallback(
    (href: string, words: ReactNode) => {
      const name = pageIn(href);
      return name === null ? null : (
        <PageLink world={world} name={name}>
          {words}
        </PageLink>
      );
    },
    [world]
  );
  return <Markdown link={link}>{toMarkdown(children)}</Markdown>;
}

/* ---------- one page ---------- */

function PageView({ world, entry }: { world: World; entry: WorldEntry }) {
  const router = useRouter();
  const { show, reload } = useWorld(world.id);
  const articleRef = useRef<HTMLDivElement>(null);
  const [problem, setProblem] = useState("");
  const [, redraw] = useState(0);
  const contents = useMemo(() => headings(entry.body), [entry.body]);
  const linkedFrom = useMemo(() => world.entries.filter((e) => e.id !== entry.id && pointsAt(e, entry.name)), [world.entries, entry]);
  const shape = world.map.find((s) => s.entryId === entry.id);
  const unsaved = draftFor(draftKey(world.id, entry.id));
  const when = entry.type === "event" ? whenOf(entry) : "";

  async function remove() {
    const links = linkedFrom.length;
    if (!window.confirm(`Delete ${entry.name}?${links ? ` ${links} page${links === 1 ? "" : "s"} link${links === 1 ? "s" : ""} to it; those links will show as not written yet.` : ""} This can't be undone.`)) return;
    try {
      await deleteEntry(world.id, entry.id);
      dropDraft(draftKey(world.id, entry.id));
      router.push(worldHref(world.id));
      await show({ entries: world.entries.filter((e) => e.id !== entry.id) });
      void reload();
    } catch (e) {
      setProblem(problemOf(e));
    }
  }

  return (
    <article className="flex flex-col gap-6">
      {unsaved && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-info-bg px-4 py-2.5 text-info-ink">
          <span className="flex-1">You have an unsaved edit of this page.</span>
          <span className="flex gap-1">
            <Button
              size="sm"
              variant="quiet"
              onClick={() => {
                dropDraft(draftKey(world.id, entry.id));
                redraw((n) => n + 1);
              }}
            >
              Discard it
            </Button>
            <ButtonLink size="sm" href={worldHref(world.id, { page: entry.id, edit: true })}>
              Continue editing
            </ButtonLink>
          </span>
        </div>
      )}
      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <h1 className="min-w-0 flex-[1_1_320px] font-display text-[32px] leading-[1.08] font-semibold text-balance break-words sm:text-[40px]">{entry.name}</h1>
          <div className="flex gap-2">
            <ButtonLink size="sm" href={worldHref(world.id, { tab: "lightspeed", say: `About ${entry.name}: ` })}>
              <PartIcon part="lightspeed" size={17} />
              Ask
            </ButtonLink>
            <ButtonLink size="sm" variant="primary" href={worldHref(world.id, { page: entry.id, edit: true })}>
              <Pencil size={15} aria-hidden="true" />
              Edit
            </ButtonLink>
          </div>
        </div>
        {entry.summary && <p className="max-w-[60ch] text-[17.5px] leading-snug text-pretty text-ink/90">{entry.summary}</p>}
        <p className="flex flex-wrap items-center gap-x-2 text-[13.5px] text-muted">
          <Link href={worldHref(world.id, { category: entry.type })} className="flex min-h-11 items-center gap-2 text-ink/90 underline decoration-transparent underline-offset-4 transition-colors duration-150 hover:decoration-world sm:min-h-0">
            <TypeIcon type={entry.type} own={world.categories} size={18} className="text-world" />
            {typeOf(entry.type, world.categories).label}
          </Link>
          <span aria-hidden="true">·</span>
          <span>changed {ago(entry.updatedAt)}</span>
        </p>
      </header>

      <div className="grid items-start gap-x-12 gap-y-8 xl:grid-cols-[minmax(0,68ch)_minmax(240px,1fr)]">
        <aside className="flex flex-col gap-5 xl:order-2">
          <FactBox world={world} entry={entry} when={when} />
          {shape && <OnTheMap world={world} shape={shape} className="hidden xl:flex" />}
          {contents.length > 2 && (
            <nav aria-label="On this page" className="hidden flex-col gap-1 xl:flex">
              <h2 className="pb-1 text-[13px] font-medium text-muted">On this page</h2>
              <Contents contents={contents} article={articleRef} />
            </nav>
          )}
        </aside>
        <div className="flex min-w-0 flex-col gap-8">
          {contents.length > 2 && (
            <details className="group rounded-xl border border-line px-4 xl:hidden">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between text-sm text-muted [&::-webkit-details-marker]:hidden">
                On this page
                <ChevronDown size={16} className="transition-transform duration-150 group-open:rotate-180" aria-hidden="true" />
              </summary>
              <div className="flex flex-col gap-1 pb-3">
                <Contents contents={contents} article={articleRef} />
              </div>
            </details>
          )}
          <div ref={articleRef} className="font-prose text-[17.5px] leading-[1.72] text-ink/95 [&_[data-heading]]:text-ink [&_[data-heading]]:mt-8 [&_[data-heading]]:scroll-mt-24 [&_h3]:text-[22px] [&_h4]:text-[17px] [&_p]:my-3.5">
            {entry.body ? (
              <WikiText world={world}>{entry.body}</WikiText>
            ) : (
              <p className="text-muted">
                Nothing written yet.{" "}
                <Link href={worldHref(world.id, { page: entry.id, edit: true })} className="text-ink underline">
                  Write the article
                </Link>
              </p>
            )}
          </div>
          {/* Beside the article on a wide screen, under it otherwise. */}
          {shape && <OnTheMap world={world} shape={shape} className="flex xl:hidden" />}
          {linkedFrom.length > 0 && (
            <section className="flex flex-col gap-2">
              <h2 className="font-display text-lg font-semibold">Linked from</h2>
              <ul className="divide-y divide-line border-y border-line">
                {linkedFrom.map((e) => {
                  const label = e.links.find((l) => nameKey(l.to) === nameKey(entry.name))?.label;
                  return (
                    <li key={e.id}>
                      <PageRow world={world} entry={e} note={label && <Tag>{label}</Tag>} />
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
          <CanonCheckPanel world={world} entry={entry} />
          {problem && <ErrorNote>{problem}</ErrorNote>}
          <Button variant="quiet" size="sm" className="-ml-3 self-start text-muted" onClick={remove}>
            <Trash2 size={15} aria-hidden="true" />
            Delete this page
          </Button>
        </div>
      </div>
    </article>
  );
}

function Contents({ contents, article }: { contents: Array<{ level: number; text: string }>; article: React.RefObject<HTMLDivElement | null> }) {
  const top = Math.min(...contents.map((c) => c.level));
  // An empty heading is still counted, so the ones after it lead to the right place.
  return contents.map((c, i) => c.text.trim() && (
    <button
      key={i}
      type="button"
      onClick={() => {
        const heading = article.current?.querySelectorAll<HTMLElement>("[data-heading]")[i];
        heading?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      }}
      className={cn("min-h-11 rounded-md text-left text-[14px] text-ink/85 underline-offset-4 hover:text-ink hover:underline xl:min-h-8", c.level > top && "pl-4 text-muted")}
    >
      {c.text}
    </button>
  ));
}

function OnTheMap({ world, shape, className }: { world: World; shape: MapShape; className: string }) {
  return (
    <Link href={worldHref(world.id, { tab: "map", shape: shape.id })} className={cn("group w-full max-w-[460px] flex-col gap-2", className)}>
      <MiniMap shapes={world.map} seed={world.id} focus={shape} className="transition-colors duration-150 group-hover:border-silver-dim" />
      <span className="text-[13.5px] text-muted transition-colors duration-150 group-hover:text-ink">Show it on the map</span>
    </Link>
  );
}

function FactBox({ world, entry, when }: { world: World; entry: WorldEntry; when: string }) {
  // Relations with the same label share a row: "allied with: Vell, Orrin".
  const relations = new Map<string, string[]>();
  for (const { to, label } of entry.links) relations.set(label || "related to", [...(relations.get(label || "related to") ?? []), to]);
  if (!when && entry.facts.length === 0 && relations.size === 0) return null;
  return (
    <div className="surface flex flex-col rounded-2xl border border-line px-5 py-3 text-[14.5px]">
      <dl className="divide-y divide-line">
        {when && (
          <Fact label="When">
            <Link href={worldHref(world.id, { tab: "timeline", page: entry.id })} className="underline decoration-world/60 underline-offset-4 hover:decoration-world">
              {when}
            </Link>
          </Fact>
        )}
        {entry.facts.map((f, i) => (
          <Fact key={i} label={f.label}>
            {f.value}
          </Fact>
        ))}
        {[...relations].map(([label, names]) => (
          <Fact key={label} label={label}>
            {names.map((name, i) => (
              <span key={name}>
                {i > 0 && ", "}
                <PageLink world={world} name={name} />
              </span>
            ))}
          </Fact>
        ))}
      </dl>
    </div>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex gap-4 py-2.5">
      <dt className="w-[38%] shrink-0 break-words text-muted first-letter:uppercase">{label}</dt>
      <dd className="min-w-0 flex-1 break-words">{children}</dd>
    </div>
  );
}

/* ---------- writing a page ---------- */

function PageEditor({ world, entry, start }: { world: World; entry?: WorldEntry; start?: { name: string; type?: EntryType; year: number | null } }) {
  const router = useRouter();
  const { showEntry } = useWorld(world.id);
  const key = draftKey(world.id, entry?.id ?? "new");
  const [kept] = useState(() => {
    const saved = draftFor(key);
    // A dashed link or "New event" starts a fresh page even if another new one was left unfinished.
    return saved && (entry || (!start?.name && !start?.type)) ? saved : undefined;
  });
  // The version the form was opened on: the world refreshes underneath, and a save must not pass over someone else's.
  const [from] = useState(kept?.from ?? entry?.updatedAt);
  const initial: EntryDraft = kept?.draft ?? entry ?? { ...EMPTY_DRAFT, name: start?.name ?? "", type: start?.type ?? "place", year: start?.year ?? null };
  const pages = useMemo(() => world.entries.filter((e) => e.id !== entry?.id), [world.entries, entry?.id]);
  const back = () => router.push(worldHref(world.id, entry ? { page: entry.id } : {}));

  return (
    <Card className="mx-auto w-full max-w-[860px] pb-0 sm:pb-0">
      <h1 className="font-display text-xl font-semibold">{entry ? `Editing ${entry.name}` : "New page"}</h1>
      {kept && !entry && <p className="text-[14px] text-muted">This is the page you started earlier and hadn&apos;t saved.</p>}
      <EntryForm
        world={world}
        initial={initial}
        pages={pages}
        submit={entry ? "Save" : "Add this page"}
        onChange={(draft) => keepDraft(key, { draft, from })}
        onCancel={() => {
          if (draftFor(key) && !window.confirm("Throw away what you've written here?")) return;
          dropDraft(key);
          back();
        }}
        save={async (draft) => {
          const saved = entry ? await editEntry(world.id, entry.id, { ...draft, updatedAt: from! }) : await createEntry(world.id, draft);
          dropDraft(key);
          await showEntry(saved);
          router.replace(worldHref(world.id, { page: saved.id }));
        }}
      />
    </Card>
  );
}
