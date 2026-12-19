"use client";

import { RotateCcw } from "lucide-react";
import { useState, type FormEvent } from "react";
import useSWR, { useSWRConfig } from "swr";
import { Button, Card, CardTitle, EmptyState, List, ListRow, StatusNote } from "@/components/ui/core";
import { Input } from "@/components/ui/form";
import { getMyResets, getMyUsage, keys, redeemResetCode, spendReset } from "@/lib/api";
import type { LimitReset, ResetKind } from "@/lib/types";

const CLEARS: Record<ResetKind, string[]> = { fiveHour: ["fiveHour"], full: ["fiveHour", "daily", "weekly"] };

export const RESET_LABELS: Record<ResetKind, { name: string; clears: string }> = {
  fiveHour: { name: "5-hour reset", clears: "Clears your 5-hour limit" },
  full: { name: "Full reset", clears: "Clears your 5-hour, daily and weekly limits" },
};

const SOURCES: Record<LimitReset["source"], string> = {
  points: "bought with points",
  payment: "bought by a parent",
  admin: "given by Nightfall",
  code: "from a code",
};

function expiry(at: number) {
  const days = Math.ceil((at - Date.now()) / 86_400_000);
  if (days <= 1) return "Use it by tomorrow";
  return `Use it within ${days} days`;
}

/**
 * The student's limit resets: use one when a limit is hit, or enter a code
 * for one. Resets last 7 days. A trial's total is never reset.
 */
export function ResetsCard() {
  const { mutate } = useSWRConfig();
  const { data } = useSWR(keys.myResets, getMyResets);
  const { data: usage } = useSWR(keys.myUsage, getMyUsage);
  // Gold for a reset that would free up a limit that's full right now.
  const full = usage?.windows.filter((w) => w.limit > 0 && w.used >= w.limit).map((w) => w.window) ?? [];
  const unblocks = (kind: ResetKind) => full.length > 0 && full.every((w) => CLEARS[kind].includes(w));
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ tone: "good" | "bad"; text: string } | null>(null);

  async function use(reset: LimitReset) {
    setBusy(reset.id);
    setNote(null);
    try {
      await mutate(keys.myResets, await spendReset(reset.id), { revalidate: false });
      await mutate(keys.myUsage);
      setNote({ tone: "good", text: `${RESET_LABELS[reset.kind].name} used. You can send more now.` });
    } catch (error) {
      setNote({ tone: "bad", text: error instanceof Error ? error.message : "Couldn't use that reset." });
    } finally {
      setBusy(null);
    }
  }

  async function redeem(event: FormEvent) {
    event.preventDefault();
    if (!code.trim()) return setNote({ tone: "bad", text: "Enter a code first." });
    setBusy("code");
    setNote(null);
    try {
      const result = await redeemResetCode(code);
      await mutate(keys.myResets, result, { revalidate: false });
      setNote({ tone: "good", text: result.message });
      setCode("");
    } catch (error) {
      setNote({ tone: "bad", text: error instanceof Error ? error.message : "That code didn't work." });
    } finally {
      setBusy(null);
    }
  }

  const resets = data?.resets ?? [];
  // The one to use now: a 5-hour reset if that's enough, else a full one; the soonest to expire first.
  const suggested = [...resets]
    .sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "fiveHour" ? -1 : 1))
    .find((r) => data?.usable[r.kind] && unblocks(r.kind))?.id;
  return (
    <Card id="resets">
      <CardTitle description="Hit a limit? A reset clears it so you can keep going. Each reset lasts 7 days from when you get it. The free trial's total can't be reset.">
        Limit resets
      </CardTitle>
      {data && resets.length === 0 && (
        <EmptyState>No resets right now. Buy a 5-hour reset with points in the shop, or ask a parent for a full reset.</EmptyState>
      )}
      {resets.length > 0 && (
        <List>
          {resets.map((r) => (
            <ListRow
              key={r.id}
              leading={<RotateCcw size={18} aria-hidden="true" />}
              title={RESET_LABELS[r.kind].name}
              meta={`${RESET_LABELS[r.kind].clears}. ${expiry(r.expiresAt)}, ${SOURCES[r.source]}.`}
            >
              <Button
                size="sm"
                variant={r.id === suggested ? "primary" : "ghost"}
                disabled={busy !== null || !data?.usable[r.kind]}
                title={data?.usable[r.kind] ? undefined : "Nothing for this reset to clear yet"}
                onClick={() => void use(r)}
              >
                {busy === r.id ? "Using…" : "Use now"}
              </Button>
            </ListRow>
          ))}
        </List>
      )}
      <form onSubmit={redeem} className="flex flex-wrap gap-3">
        <Input
          aria-label="Reset code"
          value={code}
          onChange={(e) => {
            setCode(e.target.value);
            setNote(null);
          }}
          placeholder="Have a reset code?"
          className="w-auto flex-[1_1_220px] uppercase"
          autoComplete="off"
        />
        <Button type="submit" disabled={busy !== null}>
          {busy === "code" ? "Checking…" : "Get reset"}
        </Button>
      </form>
      {note && <StatusNote tone={note.tone}>{note.text}</StatusNote>}
    </Card>
  );
}
