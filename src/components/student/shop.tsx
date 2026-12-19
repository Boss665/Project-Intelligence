"use client";

import { ArrowLeft, Check, Gem, Hourglass, Lock, Ticket } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import { Button, Card, EmptyState, ErrorNote, List, ListRow, LoadingRows, Page, PageHeader, Tag } from "@/components/ui/core";
import { Segmented } from "@/components/ui/form";
import { Dialog } from "@/components/ui/overlay";
import { buyItem, equipItem, getShop, keys, listStudentPapers, unlockPaper } from "@/lib/api";
import type { ShopKind } from "@/lib/shop";
import type { ShopEntry, StudentPaper } from "@/lib/types";
import { Badge, frameStyle } from "./cosmetics";

type Tab = "cosmetics" | "boosts" | "games" | "papers";

const TABS: Array<{ value: Tab; label: string }> = [
  { value: "cosmetics", label: "Cosmetics" },
  { value: "boosts", label: "AI boosts" },
  { value: "games", label: "Games" },
  { value: "papers", label: "Papers" },
];

const KINDS: Record<Exclude<Tab, "papers">, ShopKind[]> = {
  cosmetics: ["accent", "frame", "title", "badge"],
  boosts: ["ai_credit", "limit_reset"],
  games: ["game_pass", "relax_time"],
};

const SLOT_NAMES: Partial<Record<ShopKind, string>> = {
  accent: "Avatar colours",
  frame: "Avatar frames",
  title: "Titles",
  badge: "Name badges",
  game_pass: "Revision rounds",
  relax_time: "Break time",
};

const COSMETIC_KINDS: ShopKind[] = ["accent", "frame", "title", "badge"];

function until(ms: number) {
  return new Date(ms).toLocaleString("en-SG", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

export function ShopScreen() {
  const { data, error, isLoading, mutate } = useSWR(keys.shop, getShop);
  const { mutate: refresh } = useSWRConfig();
  // A link can open a section, e.g. /practice/shop?tab=games.
  const asked = useSearchParams().get("tab");
  const [tab, setTab] = useState<Tab>(() => TABS.find((t) => t.value === asked)?.value ?? "cosmetics");
  const [buying, setBuying] = useState<ShopEntry | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  async function run(id: string, action: () => Promise<unknown>) {
    setBusy(id);
    try {
      const state = await action();
      if (state && typeof state === "object" && "items" in state) await mutate(state as Awaited<ReturnType<typeof getShop>>, { revalidate: false });
      await Promise.all([refresh(keys.points), refresh(keys.myUsage), refresh(keys.games), refresh(keys.myResets)]);
      return true;
    } catch {
      return false; // ErrorToast shows the reason
    } finally {
      setBusy(null);
    }
  }

  const items = data?.items ?? [];
  return (
    <Page>
      <Link href="/practice" className="inline-flex items-center gap-1.5 self-start text-[13px] text-muted hover:text-ink">
        <ArrowLeft size={15} aria-hidden="true" /> Practice
      </Link>
      <PageHeader
        eyebrow="Points shop"
        title="Spend your points"
        description="Points come from practice: right answers, finished drills and papers, and keeping your streak. Only you can see them."
        actions={
          data && (
            <span className="inline-flex items-center gap-2 rounded-xl border border-line px-4 py-2 font-display text-xl font-semibold tabular-nums">
              <Gem size={18} className="text-accent" aria-hidden="true" /> {data.unlimited ? "Unlimited" : data.balance.toLocaleString("en-SG")}
            </span>
          )
        }
      />
      <Segmented label="Shop section" hideLabel options={TABS} value={tab} onChange={setTab} />
      {error && <ErrorNote>Couldn&apos;t load the shop.</ErrorNote>}
      {isLoading && <LoadingRows count={3} />}

      {data && tab !== "papers" && (
        <div className="flex flex-col gap-6">
          {KINDS[tab].map((kind) => (
            <section key={kind} className="flex flex-col gap-3">
              {SLOT_NAMES[kind] && <h2 className="font-display text-lg font-semibold">{SLOT_NAMES[kind]}</h2>}
              <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3">
                {items
                  .filter((i) => i.kind === kind)
                  .map((item) => (
                    <ItemCard
                      key={item.id}
                      item={item}
                      balance={data.balance}
                      busy={
                        busy !== null ||
                        (item.kind === "ai_credit" && data.aiBoostable === false) ||
                        (item.kind === "limit_reset" && data.fiveHourResettable === false)
                      }
                      onBuy={() => setBuying(item)}
                      onWear={(on) => void run(item.id, () => equipItem(item.id, on))}
                    />
                  ))}
              </div>
            </section>
          ))}
          {tab === "boosts" && data.aiBoostable === false && (
            <p className="text-[13px] text-muted">
              AI boosts raise daily and 5-hour limits, which your current plan doesn&apos;t have, so they can&apos;t be bought yet.
            </p>
          )}
          {tab === "boosts" && (
            <p className="text-[13px] text-muted">
              {data.fiveHourResettable === false
                ? "Your plan has no 5-hour limit, so a 5-hour reset wouldn't clear anything. "
                : "A reset you buy waits until you need it: use it within 7 days. "}
              <Link className="text-accent hover:underline" href="/plans#resets">
                Your resets
              </Link>
            </p>
          )}
          {tab === "games" && (
            <p className="text-[13px] text-muted">
              Without a pass, each revision round costs a few points. Extra break time is added to today&apos;s game time and runs out at midnight.{" "}
              <Link className="text-accent hover:underline" href="/practice/games">
                Go to the games
              </Link>
            </p>
          )}
        </div>
      )}
      {data && tab === "papers" && <LockedPapers balance={data.balance} onUnlock={(p) => run(p.id, () => unlockPaper(p.id))} busy={busy} />}

      <Dialog open={buying !== null} onClose={() => setBuying(null)} title={`Buy ${buying?.name ?? ""}?`}>
        <p className="text-[15px] text-ink/90">
          {buying?.description}{" "}
          {data?.unlimited
            ? "It's free for admins, to playtest."
            : `It costs ${buying?.cost} points, leaving you ${(data?.balance ?? 0) - (buying?.cost ?? 0)}.`}
        </p>
        <div className="flex justify-end gap-2">
          <Button variant="quiet" onClick={() => setBuying(null)}>
            Not now
          </Button>
          <Button
            variant="primary"
            disabled={busy !== null}
            onClick={() => buying && void run(buying.id, () => buyItem(buying.id)).then((ok) => ok && setBuying(null))}
          >
            {busy ? "Buying…" : data?.unlimited ? "Get it" : `Buy for ${buying?.cost} points`}
          </Button>
        </div>
      </Dialog>
    </Page>
  );
}

function Preview({ item }: { item: ShopEntry }) {
  if (item.kind === "accent") return <span aria-hidden="true" className="size-10 rounded-full ring-2 ring-white/10" style={{ background: item.value }} />;
  if (item.kind === "frame")
    return (
      <span
        aria-hidden="true"
        className="size-10 rounded-full bg-[linear-gradient(150deg,var(--color-dusk),var(--color-dusk-deep))]"
        style={frameStyle(undefined, item.value, "var(--color-panel)")}
      />
    );
  if (item.kind === "badge")
    return (
      <span aria-hidden="true" className="flex items-center gap-1.5 text-[13px] text-muted">
        Your name <Badge value={item.value} size={18} />
      </span>
    );
  if (item.kind === "relax_time") return <Hourglass size={24} className="text-accent" aria-hidden="true" />;
  if (item.kind === "game_pass") return <Ticket size={24} className="text-accent" aria-hidden="true" />;
  if (item.kind === "title")
    return (
      <span aria-hidden="true" className="flex flex-col leading-tight">
        <span className="text-[13px] text-muted">Your name</span>
        <span className="text-xs font-medium text-accent">{item.value}</span>
      </span>
    );
  return <Gem size={24} className="text-accent" aria-hidden="true" />;
}

function ItemCard({
  item,
  balance,
  busy,
  onBuy,
  onWear,
}: {
  item: ShopEntry;
  balance: number;
  busy: boolean;
  onBuy: () => void;
  onWear: (on: boolean) => void;
}) {
  const cosmetic = COSMETIC_KINDS.includes(item.kind);
  const short = balance < item.cost;
  return (
    <Card className="gap-3">
      <div className="flex min-h-10 items-center justify-between gap-3">
        <Preview item={item} />
        {item.equipped ? <Tag tone="good">Wearing</Tag> : item.owned && cosmetic ? <Tag>Owned</Tag> : null}
        {!cosmetic && item.activeUntil && <Tag tone="good">Active</Tag>}
      </div>
      <div className="flex flex-col gap-1">
        <span className="font-medium">{item.name}</span>
        <span className="text-[13px] text-muted">{item.description}</span>
        {!cosmetic && item.activeUntil && <span className="text-[13px] text-accent">Until {until(item.activeUntil)}</span>}
      </div>
      <div className="mt-auto flex flex-wrap items-center gap-2">
        {cosmetic && item.owned ? (
          <Button size="sm" variant={item.equipped ? "quiet" : "ghost"} disabled={busy} onClick={() => onWear(!item.equipped)}>
            {item.equipped ? (
              "Take off"
            ) : (
              <>
                <Check size={15} aria-hidden="true" /> Wear
              </>
            )}
          </Button>
        ) : (
          <Button
            size="sm"
            variant="primary"
            disabled={busy || short}
            onClick={onBuy}
            title={short ? `You need ${item.cost - balance} more points` : undefined}
          >
            <Gem size={14} aria-hidden="true" /> {item.cost} {!cosmetic && item.activeUntil ? "· add more" : ""}
          </Button>
        )}
        {short && !(cosmetic && item.owned) && <span className="text-xs text-muted">{item.cost - balance} more to go</span>}
      </div>
    </Card>
  );
}

function LockedPapers({ balance, onUnlock, busy }: { balance: number; onUnlock: (p: StudentPaper) => Promise<boolean>; busy: string | null }) {
  const { data, error, isLoading, mutate } = useSWR(keys.studentPapers(""), () => listStudentPapers(""));
  const paid = data?.filter((p) => p.unlockCost > 0) ?? [];
  if (error) return <ErrorNote>Couldn&apos;t load test papers.</ErrorNote>;
  if (isLoading) return <LoadingRows count={2} />;
  if (paid.length === 0) return <EmptyState>No papers to unlock for your level yet. Challenge papers show up here when your school adds them.</EmptyState>;
  return (
    <List>
      {paid.map((p) => (
        <ListRow
          key={p.id}
          leading={p.locked ? <Lock size={16} aria-hidden="true" /> : <Check size={16} aria-hidden="true" />}
          title={p.title}
          meta={`${p.subject} · ${p.questionCount} questions · ${p.totalMarks} marks`}
        >
          {p.locked ? (
            <Button
              size="sm"
              variant="primary"
              disabled={busy !== null || balance < p.unlockCost}
              onClick={() =>
                void onUnlock(p).then((ok) => {
                  if (ok) void mutate();
                })
              }
            >
              <Gem size={14} aria-hidden="true" /> {busy === p.id ? "Unlocking…" : `Unlock · ${p.unlockCost}`}
            </Button>
          ) : (
            <Tag tone="good">Unlocked · on Practice</Tag>
          )}
        </ListRow>
      ))}
    </List>
  );
}
