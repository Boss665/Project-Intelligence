"use client";

import { BookOpen, MapIcon, MessagesSquare, Milestone, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ButtonLink, ErrorNote, LoadingRows, Page } from "@/components/ui/core";
import { cn } from "@/lib/cn";
import { TYPE_IDS, type EntryType } from "@/lib/worlds";
import { Ask } from "./ask";
import { MapEditor } from "./map-editor";
import { WorldShell } from "./shell";
import { Timeline } from "./timeline";
import { useWorld, worldHref, type WorldTab } from "./use-world";
import { Wiki } from "./wiki";

const TABS: ReadonlyArray<{ id: WorldTab; label: string; icon: LucideIcon }> = [
  { id: "wiki", label: "Wiki", icon: BookOpen },
  { id: "map", label: "Map", icon: MapIcon },
  { id: "timeline", label: "Timeline", icon: Milestone },
  { id: "ask", label: "Ask", icon: MessagesSquare },
];

/** One world. The address says which tab and page: see worldHref. */
export function WorldScreen() {
  const params = useSearchParams();
  const id = params.get("id") ?? "";
  const tab = TABS.find((t) => t.id === params.get("tab"))?.id ?? "wiki";
  const { world, error } = useWorld(id);

  const tabs = (
    <nav aria-label="Parts of this world" className="flex w-max gap-1">
      {TABS.map(({ id: t, label, icon: Icon }) => (
        <Link
          key={t}
          href={worldHref(id, { tab: t })}
          aria-current={t === tab ? "page" : undefined}
          className={cn(
            "relative flex min-h-11 items-center gap-2 px-3 text-[14.5px] transition-colors duration-150 md:min-h-15",
            t === tab
              ? "font-semibold text-ink after:absolute after:inset-x-3 after:bottom-0 after:h-[3px] after:rounded-t-full after:bg-accent"
              : "text-muted hover:text-ink"
          )}
        >
          <Icon size={17} className={t === tab ? "text-accent" : undefined} aria-hidden="true" />
          {label}
        </Link>
      ))}
    </nav>
  );

  return (
    <WorldShell
      name={
        <Link href={worldHref(id)} className="inline-block max-w-full truncate rounded-lg align-middle font-display text-[17px] font-semibold">
          {world?.name ?? "…"}
        </Link>
      }
      tabs={id ? tabs : undefined}
      fill={tab === "map" || tab === "timeline"}
    >
      {world && tab === "map" ? (
        <MapEditor key={world.id} world={world} focus={params.get("shape")} />
      ) : world && tab === "timeline" ? (
        <Timeline world={world} open={params.get("page")} />
      ) : world && tab === "ask" ? (
        <Ask key={params.get("say") ?? ""} world={world} say={params.get("say") ?? ""} />
      ) : world ? (
        <Wiki
          world={world}
          page={params.get("page")}
          editing={params.has("edit")}
          start={{
            name: params.get("name") ?? "",
            type: TYPE_IDS.find((t) => t === params.get("type")) as EntryType | undefined,
            year: params.get("year") ? Number(params.get("year")) : null,
          }}
        />
      ) : (
        <Page wide>
          {error || !id ? (
            <>
              <ErrorNote>{error?.message ?? "That address doesn't say which world to open."}</ErrorNote>
              <ButtonLink href="/" className="self-start">
                Back to your worlds
              </ButtonLink>
            </>
          ) : (
            <LoadingRows count={4} />
          )}
        </Page>
      )}
    </WorldShell>
  );
}
