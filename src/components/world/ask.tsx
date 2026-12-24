"use client";

import { Check, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import useSWR, { useSWRConfig } from "swr";
import { BrandMark } from "@/components/brand";
import { Composer } from "@/components/chat/composer";
import { useTierOptions } from "@/components/chat/tier-pickers";
import { Button, ErrorNote, LoadingRows } from "@/components/ui/core";
import { Picker } from "@/components/ui/overlay";
import { answerProposal, askWorld, clearWorldChat, getWorldChat, keys } from "@/lib/api";
import { cn } from "@/lib/cn";
import type { TierId } from "@/lib/types";
import { EMPTY_DRAFT, typeOf, whenOf, type EntryDraft, type Proposal, type World, type WorldMessage } from "@/lib/worlds";
import { CanonCheckPanel } from "./canon-check";
import { EntryForm } from "./entry-form";
import { TypeIcon } from "./type-icon";
import { problemOf, useWorld } from "./use-world";
import { PageLink, WikiText } from "./wiki";

/** The question being answered, in the page's cache so it still shows after a look at another tab. */
const askingKey = (id: string) => ["world/asking", id] as const;

/** Chat with an AI that reads the whole world. What it suggests becomes canon only when the person adds it. */
export function Ask({ world, say }: { world: World; say: string }) {
  const { mutate } = useSWRConfig();
  const { data: messages, error } = useSWR(keys.worldChat(world.id), () => getWorldChat(world.id));
  const { data: asking } = useSWR<string | null>(askingKey(world.id), null);
  const { options, allowedIds, fallback } = useTierOptions();
  const [picked, setPicked] = useState<TierId | null>(null);
  const [problem, setProblem] = useState("");
  const [unsent, setUnsent] = useState(say);
  /** The latest question, kept at the top so its answer and cards read downwards from there. */
  const lastRef = useRef<HTMLDivElement>(null);
  const tier = picked && allowedIds.includes(picked) ? picked : fallback;
  const count = (messages?.length ?? 0) + (asking ? 1 : 0);

  useEffect(() => {
    if (count > 0) lastRef.current?.scrollIntoView({ block: "start" });
  }, [count]);

  async function send(text: string) {
    if (!tier) return;
    setProblem("");
    await mutate(askingKey(world.id), text, { revalidate: false });
    try {
      await mutate(keys.worldChat(world.id), await askWorld(world.id, text, tier), { revalidate: false });
      setUnsent("");
    } catch (e) {
      setProblem(problemOf(e));
      // Back in the box, so it isn't lost.
      setUnsent(text);
    }
    await mutate(askingKey(world.id), null, { revalidate: false });
    void mutate(keys.myUsage);
  }

  async function clear() {
    if (!window.confirm("Clear this conversation? Pages you've added stay in your wiki; suggestions you haven't added are gone for good.")) return;
    try {
      await clearWorldChat(world.id);
      await mutate(keys.worldChat(world.id), [], { revalidate: false });
    } catch (e) {
      setProblem(problemOf(e));
    }
  }

  const lastQuestion = messages?.findLast((m) => m.role === "user")?.id;
  const newest = world.entries.reduce<World["entries"][number] | null>((a, b) => (b.type !== "event" && (!a || b.updatedAt > a.updatedAt) ? b : a), null);
  const starters = [
    world.entries.length === 0 ? "Suggest three pages to start this world with, going by its premise." : "What's missing from this world? Suggest up to three pages.",
    newest ? `Who would be most affected by ${newest.name}, and how?` : "What questions should I answer about this world first?",
    "Invent a rumour that people here half believe, and suggest a page for it.",
  ];

  if (!messages) return <div className="mx-auto w-full max-w-[760px] px-4 pt-8 sm:px-6">{error ? <ErrorNote>{problemOf(error)}</ErrorNote> : <LoadingRows count={3} />}</div>;
  const empty = messages.length === 0 && !asking;

  return (
    <div className="group/ask flex flex-1 flex-col">
      <div className="mx-auto flex w-full max-w-[760px] flex-1 flex-col gap-8 px-4 pt-7 pb-8 sm:px-6">
        {empty ? (
          <div className="flex flex-1 flex-col justify-center gap-8">
            <div className="flex flex-col gap-2">
              <h1 className="font-display text-[clamp(26px,4vw,36px)] leading-[1.1] font-semibold text-balance">Ask about {world.name}</h1>
              <p className="max-w-[60ch] text-[16px] text-muted">
                The AI reads your wiki, timeline and map before it answers. When it suggests a page, you get a card to add, edit or dismiss. Nothing goes into your world until you add it.
              </p>
            </div>
            <ul className="divide-y divide-line border-y border-line">
              {starters.map((text) => (
                <li key={text}>
                  <button type="button" disabled={!tier} onClick={() => send(text)} className="flex min-h-13 w-full items-center px-2 py-2.5 text-left transition-colors duration-150 hover:bg-hover/60 disabled:cursor-not-allowed disabled:opacity-50">
                    {text}
                  </button>
                </li>
              ))}
            </ul>
            <CanonCheckPanel world={world} tier={tier} />
          </div>
        ) : (
          <>
            <CanonCheckPanel world={world} tier={tier} />
            <div className="flex flex-col gap-5" aria-live="polite">
              <div className="flex items-center justify-between gap-3">
                <h1 className="font-display text-lg font-semibold">Conversation</h1>
                <Button variant="quiet" size="sm" onClick={clear} disabled={Boolean(asking)}>
                  <Trash2 size={15} aria-hidden="true" />
                  Clear
                </Button>
              </div>
              {messages.map((message) => (
                <div key={message.id} ref={!asking && message.id === lastQuestion ? lastRef : undefined} className="scroll-mt-32 md:scroll-mt-20">
                  <Message world={world} message={message} />
                </div>
              ))}
              {asking && (
                <>
                  <div ref={lastRef} className="scroll-mt-32 md:scroll-mt-20">
                    <Said>{asking}</Said>
                  </div>
                  <div className="flex items-center gap-3">
                    <BrandMark className="size-7" accent="var(--color-world)" />
                    <span className="flex items-center gap-1.5 text-muted">
                      <span className="typing-dot size-1.5 rounded-full bg-accent" />
                      <span className="typing-dot size-1.5 rounded-full bg-accent [animation-delay:140ms]" />
                      <span className="typing-dot size-1.5 rounded-full bg-accent [animation-delay:280ms]" />
                      <span className="sr-only">The AI is writing a reply</span>
                    </span>
                  </div>
                </>
              )}
            </div>
          </>
        )}
      </div>
      {/* Out of the way while a suggestion is being edited, which has its own bar here. */}
      <div className="sticky bottom-0 border-t border-line bg-canvas/85 px-4 py-3 backdrop-blur-md group-has-[[data-entry-form]]/ask:hidden sm:px-6">
        <div className="mx-auto flex w-full max-w-[760px] flex-col gap-2">
          {problem && <ErrorNote>{problem}</ErrorNote>}
          {/* A new key puts the text in the box: a question brought from another tab, or one that failed to send. */}
          <Composer key={unsent} initial={unsent} onSend={send} disabled={Boolean(asking) || !tier} placeholder={`Ask about ${world.name}`} allowFiles={false} />
          {tier && options.length > 1 && (
            <div className="flex justify-end">
              <Picker label="Model" value={tier} options={options} onChange={setPicked} placement="up" />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Said({ children }: { children: ReactNode }) {
  return (
    <div className="flex justify-end">
      <div className="max-w-[85%] rounded-2xl rounded-br-md border border-line-strong/40 bg-[linear-gradient(160deg,var(--color-selected),var(--color-hover))] px-4 py-3 whitespace-pre-wrap shadow-[inset_0_1px_0_oklch(1_0_0/0.06)]">
        <span className="sr-only">You said: </span>
        {children}
      </div>
    </div>
  );
}

function Message({ world, message }: { world: World; message: WorldMessage }) {
  if (message.role === "user") return <Said>{message.text}</Said>;
  return (
    <div className="flex items-start gap-3">
      <BrandMark className="mt-0.5 size-7" accent="var(--color-world)" />
      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <div className="text-[16px] leading-relaxed">
          <span className="sr-only">AI said: </span>
          <WikiText world={world}>{message.text}</WikiText>
        </div>
        {message.lost && <p className="rounded-xl bg-warn-bg px-4 py-2.5 text-[14.5px] text-warn-ink">The AI tried to suggest pages, but they came back garbled. Ask it to suggest them again.</p>}
        {message.proposals?.map((p) => <ProposalCard key={p.id} world={world} proposal={p} />)}
      </div>
    </div>
  );
}

/* ---------- suggestions ---------- */

const PART_LABEL: Partial<Record<keyof EntryDraft, string>> = { type: "Kind", summary: "In one line", body: "Article", year: "Year", yearEnd: "Ended", dateLabel: "Date", facts: "Facts", links: "Relations" };

function ProposalCard({ world, proposal }: { world: World; proposal: Proposal }) {
  const { mutate } = useSWRConfig();
  const { reload } = useWorld(world.id);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const { draft, action, status } = proposal;
  const existing = proposal.entryId ? world.entries.find((e) => e.id === proposal.entryId) : undefined;
  // The page may have been renamed since; the suggestion follows it.
  const full: EntryDraft = { ...EMPTY_DRAFT, ...existing, ...draft, name: existing?.name ?? draft.name };
  const gone = action === "change" && !existing;

  async function answer(choice: "add" | "dismiss", entry?: EntryDraft) {
    const messages = await answerProposal(world.id, proposal.id, choice, entry);
    if (choice === "add") await reload();
    await mutate(keys.worldChat(world.id), messages, { revalidate: false });
  }
  async function press(choice: "add" | "dismiss") {
    setBusy(true);
    setProblem("");
    try {
      await answer(choice);
    } catch (e) {
      setProblem(problemOf(e));
    }
    setBusy(false);
  }

  if (status !== "waiting") {
    return (
      <p className="flex min-h-11 items-center gap-2.5 rounded-xl border border-line px-4 text-[14.5px] text-muted">
        {status === "added" && <Check size={16} className="text-world" aria-hidden="true" />}
        <span className={cn(status === "dismissed" && "line-through decoration-line-strong")}>{status === "added" ? <PageLink world={world} name={full.name} /> : full.name}</span>
        <span>{status === "dismissed" ? "dismissed" : action === "add" ? "added to your wiki" : "changed"}</span>
      </p>
    );
  }

  return (
    <section aria-label={`Suggestion: ${full.name}`} className="surface flex flex-col gap-4 rounded-2xl border border-line-strong/50 p-5">
      <header className="flex items-start gap-3">
        <TypeIcon type={full.type} size={20} className="mt-0.5 shrink-0 text-world" />
        <div className="flex min-w-0 flex-col">
          <h2 className="font-display text-lg leading-tight font-semibold break-words">{full.name}</h2>
          <span className="text-[13.5px] text-muted">
            {action === "add" ? `New ${typeOf(full.type).label.toLowerCase()}` : "Change to a page you have"}
            {action === "add" && whenOf(full) && ` · ${whenOf(full)}`}
          </span>
        </div>
      </header>
      {editing ? (
        <EntryForm
          initial={full}
          pages={world.entries.filter((e) => e.id !== existing?.id)}
          submit={action === "add" ? "Add to world" : "Save the change"}
          onCancel={() => setEditing(false)}
          save={(entry) => answer("add", entry)}
        />
      ) : (
        <>
          {action === "add" ? <NewPage world={world} draft={full} /> : existing && <Changes world={world} before={existing} after={draft} />}
          {gone && <ErrorNote>The page this would change has been deleted.</ErrorNote>}
          {problem && <ErrorNote>{problem}</ErrorNote>}
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" onClick={() => press("add")} disabled={busy || gone}>
              {action === "add" ? "Add to world" : "Make this change"}
            </Button>
            <Button onClick={() => setEditing(true)} disabled={busy || gone}>
              Edit first
            </Button>
            <Button variant="quiet" onClick={() => press("dismiss")} disabled={busy}>
              Dismiss
            </Button>
          </div>
        </>
      )}
    </section>
  );
}

const rowsOf = (draft: Pick<EntryDraft, "facts" | "links">) => [...draft.facts.map((f) => ({ label: f.label, value: f.value, page: false })), ...draft.links.map((l) => ({ label: l.label || "related to", value: l.to, page: true }))];

function NewPage({ world, draft }: { world: World; draft: EntryDraft }) {
  const rows = rowsOf(draft);
  return (
    <div className="flex flex-col gap-3">
      {draft.summary && <p className="text-[15.5px]">{draft.summary}</p>}
      {draft.body && (
        <div className="text-[15px] leading-relaxed text-ink/90">
          <WikiText world={world}>{draft.body}</WikiText>
        </div>
      )}
      {rows.length > 0 && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-1.5 border-t border-line pt-3 text-[14.5px]">
          {rows.map((row, i) => (
            <div key={i} className="contents">
              <dt className="text-muted first-letter:uppercase">{row.label}</dt>
              <dd className="min-w-0 break-words">{row.page ? <PageLink world={world} name={row.value} /> : row.value}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

/** Each part that would change, as it is now and as it would be. */
function Changes({ world, before, after }: { world: World; before: EntryDraft; after: Proposal["draft"] }) {
  const parts = (Object.keys(PART_LABEL) as Array<keyof EntryDraft>).filter((k) => after[k] !== undefined);
  return (
    <div className="flex flex-col divide-y divide-line border-y border-line">
      {parts.map((part) => (
        <div key={part} className="flex flex-col gap-2 py-3">
          <h3 className="text-[13.5px] font-medium text-muted">{PART_LABEL[part]}</h3>
          <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
            <div className="min-w-0 text-muted">
              <span className="block text-xs">Now</span>
              <PartValue world={world} part={part} draft={before} />
            </div>
            <div className="min-w-0">
              <span className="block text-xs text-muted">After</span>
              <PartValue world={world} part={part} draft={after} />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function PartValue({ world, part, draft }: { world: World; part: keyof EntryDraft; draft: Partial<EntryDraft> }) {
  const value = draft[part];
  if (value === null || value === "" || (Array.isArray(value) && value.length === 0)) return <p className="italic">Nothing</p>;
  if (part === "body") {
    return (
      <div className="max-h-72 overflow-y-auto text-[14.5px] leading-relaxed" tabIndex={0} role="group" aria-label="Article">
        <WikiText world={world}>{draft.body ?? ""}</WikiText>
      </div>
    );
  }
  if (part === "facts" || part === "links") {
    return (
      <ul className="text-[14.5px]">
        {rowsOf({ facts: part === "facts" ? (draft.facts ?? []) : [], links: part === "links" ? (draft.links ?? []) : [] }).map((row, i) => (
          <li key={i}>
            {row.label}: {row.value}
          </li>
        ))}
      </ul>
    );
  }
  return <p className="text-[14.5px] break-words">{part === "type" && draft.type ? typeOf(draft.type).label : String(value)}</p>;
}
