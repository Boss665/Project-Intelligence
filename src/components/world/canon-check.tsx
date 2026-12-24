"use client";

import { ScanSearch } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import { Button, ErrorNote } from "@/components/ui/core";
import { useTierOptions } from "@/components/chat/tier-pickers";
import { checkWorld, keys } from "@/lib/api";
import type { TierId } from "@/lib/types";
import type { CanonCheck, World, WorldEntry } from "@/lib/worlds";
import { ago, problemOf, worldHref } from "./use-world";
import { PageLink } from "./wiki";

type Result = CanonCheck & { at: number };

/** Asks the AI for contradictions in the whole world, or between one page and the rest. The result stays until the site is reloaded. */
export function CanonCheckPanel({ world, entry, tier }: { world: World; entry?: WorldEntry; tier?: TierId | null }) {
  const { fallback } = useTierOptions();
  const { mutate } = useSWRConfig();
  const key = keys.worldCheck(world.id, entry?.id);
  const { data: result } = useSWR<Result>(key, null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const use = tier ?? fallback;
  if (world.entries.length < 2) return null;

  async function check() {
    if (!use) return;
    setBusy(true);
    setProblem("");
    try {
      await mutate(key, { ...(await checkWorld(world.id, use, entry?.id)), at: Date.now() }, { revalidate: false });
      void mutate(keys.myUsage);
    } catch (e) {
      setProblem(problemOf(e));
    }
    setBusy(false);
  }

  return (
    <section className="flex flex-col gap-3" aria-live="polite">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-1">
          <h2 className="font-display text-lg font-semibold">Contradictions</h2>
          <p className="text-[14px] text-muted">
            {result ? `Checked ${ago(result.at)}. ` : entry ? "The AI compares this page with the rest of the world. " : "The AI reads your world and lists what can't all be true. "}
            {result && (result.readInFull < result.total ? `It read ${result.readInFull} of ${result.total} pages in full and the rest by their one-line summaries.` : `It read all ${result.total} pages in full.`)}
          </p>
        </div>
        <Button size="sm" onClick={check} disabled={busy || !use}>
          <ScanSearch size={16} aria-hidden="true" />
          {busy ? "Checking…" : result ? "Check again" : entry ? "Check this page" : "Check the whole world"}
        </Button>
      </div>
      {problem && <ErrorNote>{problem}</ErrorNote>}
      {result && !busy && result.issues.length === 0 && <p className="rounded-xl border border-line px-4 py-3 text-ink/90">Nothing clashes{entry ? ` with ${entry.name}` : ""}.</p>}
      {result && !busy && result.issues.length > 0 && (
        <ol className="divide-y divide-line border-y border-line">
          {result.issues.map((issue, i) => (
            <li key={i} className="flex flex-col gap-1.5 py-3.5">
              <p>{issue.problem}</p>
              {issue.fix && <p className="text-[14.5px] text-muted">{issue.fix}</p>}
              <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[14px]">
                {issue.pages.map((name) => (
                  <PageLink key={name} world={world} name={name} />
                ))}
                <Link
                  href={worldHref(world.id, { tab: "ask", say: `Help me settle this: ${issue.problem}${issue.fix ? ` You suggested: ${issue.fix}` : ""}` })}
                  className="inline-flex min-h-11 items-center text-ink underline decoration-line-strong underline-offset-4 hover:decoration-silver sm:min-h-0"
                >
                  Fix it with the AI
                </Link>
              </p>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
