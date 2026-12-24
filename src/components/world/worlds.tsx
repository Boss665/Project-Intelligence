"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import useSWR, { useSWRConfig } from "swr";
import { Button, Card, ErrorNote, LoadingRows, Page, PageHeader } from "@/components/ui/core";
import { Field, Input, Textarea } from "@/components/ui/form";
import { createWorld, keys, listWorlds } from "@/lib/api";
import { cn } from "@/lib/cn";
import { WORLD_LIMITS, type WorldCard, type WorldSummary } from "@/lib/worlds";
import { MiniMap } from "./mini-map";
import { Invites } from "./people";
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
        <Invites />
        <PageHeader
          title="Make your first world"
          description="Name it and say what it's about. You then get a private wiki, a map, a timeline, a place to plan and write its stories, and Lightspeed, an AI that reads all of it before it answers."
        />
        <Card>
          <WorldForm submit="Make this world" />
        </Card>
      </Page>
    );
  }
  return (
    <Page wide>
      <Invites />
      <PageHeader
        title="Your worlds"
        description="Each one is private to you and the people you invite to it."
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
      <WorldPlate world={worlds[0]} large />
      {worlds.length > 1 && (
        <ul className="grid gap-x-10 gap-y-8 border-t border-line pt-8 sm:grid-cols-2 lg:grid-cols-3">
          {worlds.slice(1).map((world) => (
            <li key={world.id}>
              <WorldPlate world={world} />
            </li>
          ))}
        </ul>
      )}
    </Page>
  );
}

/** One world, with its map as the picture. The one changed last is shown large, first. */
function WorldPlate({ world, large = false }: { world: WorldCard; large?: boolean }) {
  return (
    <Link href={worldHref(world.id)} className={cn("group grid items-center gap-x-9 gap-y-4", large && "md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]")}>
      <MiniMap shapes={world.map} seed={world.id} className="transition-colors duration-150 group-hover:border-silver-dim" />
      <span className="flex min-w-0 flex-col gap-2">
        <span className={cn("font-display font-semibold text-balance break-words underline decoration-transparent decoration-2 underline-offset-[5px] transition-colors duration-150 group-hover:decoration-world", large ? "text-[28px] leading-[1.12] sm:text-[34px]" : "text-[20px] leading-tight")}>
          {world.name}
        </span>
        {world.premise && <span className={cn("max-w-[60ch] font-prose text-ink/85", large ? "line-clamp-4 text-[16.5px] leading-relaxed" : "line-clamp-2 text-[15px] leading-normal")}>{world.premise}</span>}
        <span className="text-[13.5px] text-muted">
          {[world.genre, `${world.pages} page${world.pages === 1 ? "" : "s"}`, `changed ${ago(world.updatedAt)}`, world.owner ? `made by ${world.owner}` : world.people > 0 && `shared with ${world.people}`].filter(Boolean).join(" · ")}
        </span>
      </span>
    </Link>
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
      <Field label="Premise (optional)" hint="A few sentences on what makes this world different. Lightspeed, the AI here, reads this first, every time.">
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
