"use client";

import { ChevronRight, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import useSWR, { useSWRConfig } from "swr";
import { Button, Card, ErrorNote, LoadingRows, Page, PageHeader } from "@/components/ui/core";
import { Field, Input, Textarea } from "@/components/ui/form";
import { createWorld, keys, listWorlds } from "@/lib/api";
import { WORLD_LIMITS, type WorldSummary } from "@/lib/worlds";
import { WorldShell } from "./shell";
import { ago, problemOf, worldHref } from "./use-world";

export function WorldsScreen() {
  return (
    <WorldShell>
      <Worlds />
    </WorldShell>
  );
}

/** Inside the shell, so it only loads once the person is let in. */
function Worlds() {
  const { data: worlds, error } = useSWR(keys.worlds, listWorlds);
  const [adding, setAdding] = useState(false);

  if (!worlds) {
    return (
      <Page>
        {error ? <ErrorNote>{problemOf(error)}</ErrorNote> : <LoadingRows count={3} />}
      </Page>
    );
  }
  if (worlds.length === 0) {
    return (
      <Page>
        <PageHeader
          title="Make your first world"
          description="Name it and say what it's about. You then get a private wiki, a map, a timeline, and an AI that reads all of it before it answers."
        />
        <Card>
          <WorldForm submit="Make this world" />
        </Card>
      </Page>
    );
  }
  return (
    <Page>
      <PageHeader
        title="Your worlds"
        description="Only you can see them."
        actions={
          !adding && (
            <Button variant="primary" onClick={() => setAdding(true)}>
              <Plus size={18} aria-hidden="true" />
              New world
            </Button>
          )
        }
      />
      {adding && (
        <Card className="rise-in">
          <WorldForm submit="Make this world" onCancel={() => setAdding(false)} />
        </Card>
      )}
      <ul className="flex flex-col gap-2">
        {worlds.map((world) => (
          <li key={world.id}>
            <Link
              href={worldHref(world.id)}
              className="surface group flex items-center gap-4 rounded-2xl border border-line px-5 py-4 transition-colors duration-150 hover:border-line-strong/70"
            >
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="truncate font-display text-lg font-semibold">{world.name}</span>
                {world.premise && <span className="line-clamp-2 max-w-[70ch] text-[14.5px] text-ink/85">{world.premise}</span>}
                <span className="text-[13px] text-muted">
                  {[world.genre, `${world.pages} page${world.pages === 1 ? "" : "s"}`, `changed ${ago(world.updatedAt)}`].filter(Boolean).join(" · ")}
                </span>
              </span>
              <ChevronRight size={18} className="shrink-0 text-muted transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </Page>
  );
}

/** A world's name, genre and premise: a new one here, or the open one on its front page (`save`). */
export function WorldForm({
  world,
  submit,
  save,
  onCancel,
}: {
  world?: WorldSummary;
  submit: string;
  save?: (input: { name: string; genre: string; premise: string }) => Promise<void>;
  onCancel?: () => void;
}) {
  const router = useRouter();
  const { mutate } = useSWRConfig();
  const [name, setName] = useState(world?.name ?? "");
  const [genre, setGenre] = useState(world?.genre ?? "");
  const [premise, setPremise] = useState(world?.premise ?? "");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setProblem("");
    try {
      const input = { name, genre, premise };
      if (save) await save(input);
      else {
        const made = await createWorld(input);
        await mutate(keys.world(made.id), made, { revalidate: false });
        void mutate(keys.worlds);
        router.push(worldHref(made.id));
        return;
      }
    } catch (e) {
      setProblem(problemOf(e));
    }
    setBusy(false);
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-[1.4fr_1fr]">
        <Field label="Name">
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={WORLD_LIMITS.worldName} required placeholder="The Sunken Marches" />
        </Field>
        <Field label="Genre (optional)">
          <Input value={genre} onChange={(e) => setGenre(e.target.value)} maxLength={WORLD_LIMITS.genre} placeholder="Low fantasy, for a tabletop game" />
        </Field>
      </div>
      <Field label="Premise (optional)" hint="A few sentences on what makes this world different. The AI reads this first, every time.">
        <Textarea
          value={premise}
          onChange={(e) => setPremise(e.target.value)}
          maxLength={WORLD_LIMITS.premise}
          rows={4}
          className="auto-grow min-h-28"
          placeholder="The sea took the lowlands in one night. Three hundred years on, the towns on the old hilltops trade by boat and argue about whose fault it was."
        />
      </Field>
      {problem && <ErrorNote>{problem}</ErrorNote>}
      <div className="flex flex-wrap justify-end gap-2">
        {onCancel && <Button onClick={onCancel}>Cancel</Button>}
        <Button type="submit" variant="primary" disabled={busy || !name.trim()}>
          {busy ? "Saving…" : submit}
        </Button>
      </div>
    </form>
  );
}
