"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback } from "react";
import { ButtonLink, ErrorNote, LoadingRows, Page } from "@/components/ui/core";
import { cn } from "@/lib/cn";
import { categoriesOf } from "@/lib/worlds";
import { PartIcon } from "./icons";
import { Lightspeed } from "./lightspeed";
import { MapEditor } from "./map-editor";
import { ShareButton } from "./people";
import { WorldShell } from "./shell";
import { Storyboard } from "./storyboard";
import { Timeline } from "./timeline";
import { useSharedWorld, useWorld, worldHref, type WorldTab } from "./use-world";
import { Wiki } from "./wiki";
import { Write } from "./write";

const TABS: ReadonlyArray<{ id: WorldTab; label: string }> = [
  { id: "wiki", label: "Wiki" },
  { id: "map", label: "Map" },
  { id: "timeline", label: "Timeline" },
  { id: "storyboard", label: "Storyboard" },
  { id: "write", label: "Write" },
  { id: "lightspeed", label: "Lightspeed" },
];

/** One world. The address says which tab and page: see worldHref. */
export function WorldScreen() {
  const params = useSearchParams();
  const id = params.get("id") ?? "";
  const tab = TABS.find((t) => t.id === params.get("tab"))?.id ?? "wiki";
  const { world, error } = useWorld(id);
  useSharedWorld(id, (world?.people ?? 0) > 0);

  // On a phone the row of tabs scrolls; keep the open one in view.
  const tabsRef = useCallback((nav: HTMLElement | null) => {
    const row = nav?.parentElement;
    const at = nav?.querySelector<HTMLElement>(`[data-tab="${tab}"]`);
    if (row && at) row.scrollLeft = at.offsetLeft - (row.clientWidth - at.offsetWidth) / 2;
  }, [tab]);

  const tabs = (
    <nav ref={tabsRef} aria-label="Parts of this world" className="relative flex w-max gap-1">
      {TABS.map(({ id: t, label }) => (
        <Link
          key={t}
          data-tab={t}
          // The story that's open stays open between planning it and writing it.
          href={worldHref(id, { tab: t, story: t === "storyboard" || t === "write" ? (params.get("story") ?? undefined) : undefined })}
          aria-current={t === tab ? "page" : undefined}
          className={cn(
            "relative flex min-h-11 items-center gap-2 px-3 text-[14.5px] transition-colors duration-150 lg:min-h-15",
            t === tab
              ? "font-semibold text-ink after:absolute after:inset-x-3 after:bottom-0 after:h-[3px] after:rounded-t-full after:bg-accent"
              : "text-muted hover:text-ink"
          )}
        >
          <PartIcon part={t} size={19} className={t === tab ? "text-accent" : undefined} />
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
      actions={world && <ShareButton world={world} />}
      fill={tab === "map" || tab === "timeline"}
    >
      {world && tab === "map" ? (
        <MapEditor key={world.id} world={world} focus={params.get("shape")} />
      ) : world && tab === "timeline" ? (
        <Timeline world={world} open={params.get("page")} />
      ) : world && tab === "storyboard" ? (
        <Storyboard world={world} storyId={params.get("story")} sceneId={params.get("scene")} />
      ) : world && tab === "write" ? (
        <Write world={world} storyId={params.get("story")} chapterId={params.get("chapter")} />
      ) : world && tab === "lightspeed" ? (
        <Lightspeed key={params.get("say") ?? ""} world={world} say={params.get("say") ?? ""} />
      ) : world ? (
        <Wiki
          world={world}
          page={params.get("page")}
          category={categoriesOf(world.categories).find((t) => t.id === params.get("category"))?.id ?? null}
          editing={params.has("edit")}
          start={{
            name: params.get("name") ?? "",
            type: categoriesOf(world.categories).find((t) => t.id === params.get("type"))?.id,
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
