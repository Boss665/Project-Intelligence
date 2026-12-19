"use client";

import { Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import useSWR, { useSWRConfig } from "swr";
import { Button, Card, CardTitle, EmptyState, ErrorNote, StatusNote, Tag } from "@/components/ui/core";
import { Field, Input, Segmented } from "@/components/ui/form";
import { Dialog } from "@/components/ui/overlay";
import { addResetCode, deleteResetCode, giveResets, keys, listResetCodes, setResetCodeActive } from "@/lib/api";
import type { ResetKind, Student } from "@/lib/types";

const KIND_OPTIONS = [
  { value: "fiveHour", label: "5-hour" },
  { value: "full", label: "Full" },
] as const satisfies ReadonlyArray<{ value: ResetKind; label: string }>;

const KIND_HINT: Record<ResetKind, string> = {
  fiveHour: "Clears the 5-hour limit.",
  full: "Clears the 5-hour, daily and weekly limits.",
};

/** "1 full, 2 5-hour", or "" for none. */
export function resetsLine(resets: Record<ResetKind, number>) {
  return [resets.full ? `${resets.full} full` : "", resets.fiveHour ? `${resets.fiveHour} 5-hour` : ""].filter(Boolean).join(", ");
}

/** Gives one student or chat member some limit resets, each lasting 7 days from now. */
export function GiveResetsDialog({ student, onClose }: { student: Student | null; onClose: () => void }) {
  const { mutate } = useSWRConfig();
  const [kind, setKind] = useState<ResetKind>("full");
  const [count, setCount] = useState("1");
  const [busy, setBusy] = useState(false);

  async function give(event: FormEvent) {
    event.preventDefault();
    if (!student) return;
    setBusy(true);
    try {
      await giveResets(student.id, kind, Number(count));
      await mutate(keys.students);
      onClose();
    } catch {
      /* the message is shown by ErrorToast */
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={student !== null} onClose={onClose} title={`Give ${student?.name ?? ""} resets`}>
      <form onSubmit={give} className="flex flex-col gap-4">
        <Segmented label="Kind of reset" options={KIND_OPTIONS} value={kind} onChange={setKind} />
        <p className="text-[14px] text-muted">{KIND_HINT[kind]} They use it when they need it, within 7 days. A free trial&apos;s total can&apos;t be reset.</p>
        <Field label="How many">
          <Input type="number" min={1} max={10} value={count} onChange={(e) => setCount(e.target.value)} />
        </Field>
        <div className="flex justify-end gap-2">
          <Button variant="quiet" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={busy}>
            {busy ? "Giving…" : "Give resets"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** Shared reset codes: anyone can enter one on their Plans page, once each, until its uses run out. */
export function ResetCodesCard() {
  const { data: codes, error } = useSWR(keys.resetCodes, listResetCodes);
  const { mutate } = useSWRConfig();
  const [form, setForm] = useState<{ code: string; kind: ResetKind; uses: string; note: string }>({ code: "", kind: "fiveHour", uses: "", note: "" });
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);

  async function add(event: FormEvent) {
    event.preventDefault();
    const code = form.code.trim().toUpperCase();
    const uses = Number(form.uses);
    if (code.length < 4) return setProblem("Make the code at least 4 letters or numbers.");
    if (!(uses >= 1)) return setProblem("Uses allowed must be at least 1.");
    setProblem("");
    setBusy(true);
    try {
      await addResetCode({ code, kind: form.kind, usesAllowed: uses, note: form.note.trim() });
      await mutate(keys.resetCodes);
      setForm({ code: "", kind: form.kind, uses: "", note: "" });
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Couldn't add that code.");
    } finally {
      setBusy(false);
    }
  }

  async function act(action: () => Promise<void>) {
    setBusy(true);
    try {
      await action();
      await mutate(keys.resetCodes);
    } catch {
      /* the message is shown by ErrorToast */
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardTitle description="Students and chat members enter these under Limit resets on their Plans page. Each person can use a code once; the reset they get lasts 7 days. To give one person resets, use Users & access.">
        Reset codes
      </CardTitle>
      <form onSubmit={add} className="flex flex-col gap-3">
        <Segmented label="Kind of reset" options={KIND_OPTIONS} value={form.kind} onChange={(kind) => setForm({ ...form, kind })} />
        <div className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] items-end gap-3">
          <Field label="Code">
            <Input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="e.g. EXAMWEEK" className="uppercase" />
          </Field>
          <Field label="Uses allowed">
            <Input type="number" min={1} value={form.uses} onChange={(e) => setForm({ ...form, uses: e.target.value })} />
          </Field>
          <Field label="Note (only you see it)">
            <Input value={form.note} maxLength={200} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="e.g. Exam week" />
          </Field>
          <Button type="submit" variant="primary" disabled={busy}>
            Add code
          </Button>
        </div>
      </form>
      {problem && <StatusNote tone="bad">{problem}</StatusNote>}

      {error && <ErrorNote>Couldn&apos;t load reset codes.</ErrorNote>}
      {codes && codes.length === 0 && <EmptyState>No reset codes yet.</EmptyState>}
      {codes && codes.length > 0 && (
        <div className="relative overflow-x-auto">
          <table className="stack-table w-full border-collapse text-left text-sm md:min-w-[640px]">
            <thead>
              <tr className="text-xs text-muted">
                {["Code", "Reset", "Used", "Note", "Status"].map((h) => (
                  <th key={h} scope="col" className="border-b border-line px-3 py-2.5 font-medium">
                    {h}
                  </th>
                ))}
                <th scope="col" className="border-b border-line px-3 py-2.5">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {codes.map((c) => {
                const usedUp = c.used >= c.usesAllowed;
                return (
                  <tr key={c.id} className="border-b border-line last:border-b-0">
                    <td className="stack-title px-3 py-2 font-mono font-medium">{c.code}</td>
                    <td data-label="Reset" className="px-3 py-2">{c.kind === "full" ? "Full" : "5-hour"}</td>
                    <td data-label="Used" className="px-3 py-2 tabular-nums">
                      {c.used} of {c.usesAllowed}
                    </td>
                    <td data-label="Note" className="px-3 py-2 text-muted">{c.note || `Made ${c.createdOn}`}</td>
                    <td data-label="Status" className="px-3 py-2">
                      <Tag tone={c.active && !usedUp ? "good" : "warn"}>{usedUp ? "Used up" : c.active ? "Active" : "Off"}</Tag>
                    </td>
                    <td className="stack-actions px-3 py-2">
                      <div className="flex justify-end gap-2">
                        <Button size="sm" disabled={busy} onClick={() => act(() => setResetCodeActive(c.id, !c.active))}>
                          {c.active ? "Turn off" : "Turn on"}
                        </Button>
                        <Button size="sm" variant="quiet" aria-label={`Delete ${c.code}`} disabled={busy} onClick={() => act(() => deleteResetCode(c.id))}>
                          <Trash2 size={16} aria-hidden="true" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
