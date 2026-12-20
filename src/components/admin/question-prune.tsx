"use client";

import { Copy, Scissors, Search, Sparkles } from "lucide-react";
import { useState, type FormEvent } from "react";
import useSWR from "swr";
import { Button, Card, CardTitle, EmptyState, StatusNote, Tag } from "@/components/ui/core";
import { Field, Input } from "@/components/ui/form";
import { bankCoverage, findBankDuplicates, getQuestionWriter, keys, pruneBankDuplicates } from "@/lib/api";
import { cn } from "@/lib/cn";
import type { BankQuestion, DuplicateGroup, DuplicateScan } from "@/lib/types";
import { TYPE_LABEL } from "@/lib/worksheet";

const REASON: Record<DuplicateGroup["reason"], { label: string; tone: "good" | "info" | "warn" }> = {
  exact: { label: "Same words", tone: "good" },
  close: { label: "Nearly the same, same numbers", tone: "info" },
  ai: { label: "The AI says they're the same", tone: "warn" },
};

function where(q: BankQuestion) {
  return [
    q.status === "review" ? "Waiting for review" : q.needsCheck ? "In use, not checked yet" : "Approved",
    q.source === "ai" ? "Written by AI" : q.uploadId ? "From an upload" : "Added by hand",
    q.topic,
    TYPE_LABEL[q.type],
  ].join(" · ");
}

/**
 * Finds questions added more than once and removes the extra copies. The
 * screen resets when the subject or level changes (it's keyed on them).
 */
export function DuplicatesCard({ subject, level, onChange }: { subject: string; level: string; onChange: () => void }) {
  const { data: writer } = useSWR(keys.questionWriter, getQuestionWriter);
  const { data: cover } = useSWR(keys.coverage(subject, level), () => bankCoverage(subject, level));
  const canUseAI = Boolean(writer?.url && writer.model);
  const [topic, setTopic] = useState("");
  const [useAI, setUseAI] = useState(false);
  const [scan, setScan] = useState<DuplicateScan | null>(null);
  /** The copy to keep in each group, by the group's suggested keeper. */
  const [keep, setKeep] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ text: string; bad?: boolean }>({ text: "" });

  async function find(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setStatus({ text: useAI && canUseAI ? "Looking, and asking your question writer. This can take a few minutes…" : "Looking…" });
    try {
      const found = await findBankDuplicates({ subject, level, topic: topic.trim() || undefined, useAI: useAI && canUseAI });
      setScan(found);
      setKeep({});
      setStatus({
        text:
          `Looked at ${found.scanned} question${found.scanned === 1 ? "" : "s"}` +
          (found.aiChecked ? `, with your question writer reading ${found.aiChecked} batch${found.aiChecked === 1 ? "" : "es"}` : "") +
          (found.groups.length ? `: ${found.extras} extra cop${found.extras === 1 ? "y" : "ies"} found.` : ": no repeats found."),
      });
    } catch (e) {
      setStatus({ text: e instanceof Error ? e.message : "Couldn't look for repeats.", bad: true });
    } finally {
      setBusy(false);
    }
  }

  const keeperOf = (g: DuplicateGroup) => keep[g.keep] ?? g.keep;

  async function remove(groups: DuplicateGroup[]) {
    const extras = groups.reduce((n, g) => n + g.questions.length - 1, 0);
    if (!window.confirm(`Remove ${extras} extra cop${extras === 1 ? "y" : "ies"}? One of each question is kept. This can't be undone.`)) return;
    setBusy(true);
    try {
      const done = await pruneBankDuplicates(groups.map((g) => ({ keep: keeperOf(g), remove: g.questions.map((q) => q.id).filter((id) => id !== keeperOf(g)) })));
      const gone = new Set(groups.map((g) => g.keep));
      setScan((s) => s && { ...s, groups: s.groups.filter((g) => !gone.has(g.keep)), extras: s.extras - extras });
      setStatus({
        text:
          `Removed ${done.removed} extra cop${done.removed === 1 ? "y" : "ies"}.` +
          (done.approved ? ` ${done.approved} kept cop${done.approved === 1 ? "y was" : "ies were"} approved, since the copy removed was approved.` : ""),
      });
      onChange();
    } catch (e) {
      setStatus({ text: e instanceof Error ? e.message : "Couldn't remove them.", bad: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardTitle description="Finds questions added more than once, such as a paper uploaded twice or a question the AI wrote that the bank already had. Questions that test the same skill with different numbers are kept. Nothing is removed until you confirm.">
        Remove repeated questions
      </CardTitle>
      <form onSubmit={find} className="flex flex-col gap-3">
        <Field label="Topic (leave blank for every topic)">
          <Input list="prune-topics" value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="Every topic" />
        </Field>
        <datalist id="prune-topics">
          {cover?.map((c) => (
            <option key={c.topic} value={c.topic} />
          ))}
        </datalist>
        <label className={cn("flex items-start gap-2 text-[14px]", !canUseAI && "text-muted")}>
          <input type="checkbox" className="mt-1" disabled={!canUseAI} checked={useAI && canUseAI} onChange={(e) => setUseAI(e.target.checked)} />
          <span>
            Also ask my private question writer to find questions that say the same thing in other words.{" "}
            <span className="text-muted">
              {canUseAI ? "Slower. The bank's questions only go to your own writer." : "Set up your private question writer at the bottom of this page to use this."}
            </span>
          </span>
        </label>
        <div className="flex flex-wrap items-center justify-end gap-3">
          <StatusNote tone={status.bad ? "bad" : "good"}>{status.text}</StatusNote>
          <Button type="submit" variant="primary" disabled={busy}>
            {useAI && canUseAI ? <Sparkles size={15} aria-hidden="true" /> : <Search size={15} aria-hidden="true" />} {busy ? "Looking…" : "Find repeats"}
          </Button>
        </div>
      </form>

      {scan && scan.problems.length > 0 && (
        <ul className="mt-3 flex flex-col gap-1 text-[13px] text-warn-ink">
          {scan.problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      {scan && scan.groups.length === 0 && scan.scanned > 0 && <div className="mt-4"><EmptyState>No repeated questions left in {topic.trim() || `${subject} · ${level}`}.</EmptyState></div>}
      {scan && scan.groups.length > 0 && (
        <div className="mt-4 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[14px]">
              {scan.groups.length} question{scan.groups.length === 1 ? "" : "s"} added more than once. Pick the copy to keep; the others are removed.
            </p>
            {scan.groups.length > 1 && (
              <Button size="sm" variant="primary" disabled={busy} onClick={() => void remove(scan.groups)}>
                <Scissors size={15} aria-hidden="true" /> Remove all {scan.extras} extras
              </Button>
            )}
          </div>
          {scan.groups.slice(0, 50).map((g) => (
            <div key={g.keep} className="rounded-xl border border-line p-3">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <Tag tone={REASON[g.reason].tone}>
                  <Copy size={12} className="mr-1" aria-hidden="true" /> {REASON[g.reason].label}
                </Tag>
                <Button size="sm" disabled={busy} onClick={() => void remove([g])}>
                  <Scissors size={15} aria-hidden="true" /> Remove {g.questions.length - 1} extra{g.questions.length === 2 ? "" : "s"}
                </Button>
              </div>
              <div className="flex flex-col gap-1.5" role="radiogroup" aria-label="Copy to keep">
                {g.questions.map((q) => {
                  const kept = keeperOf(g) === q.id;
                  return (
                    <label key={q.id} className={cn("flex cursor-pointer items-start gap-2.5 rounded-lg px-2 py-1.5", kept ? "bg-selected" : "hover:bg-hover")}>
                      <input type="radio" className="mt-1" name={`keep-${g.keep}`} checked={kept} onChange={() => setKeep((k) => ({ ...k, [g.keep]: q.id }))} />
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-baseline gap-x-2">
                          <span className="font-mono text-[12px] text-muted">Q-{q.number}</span>
                          <span className="text-[14px]">{q.text.replace(/\*\*/g, "")}</span>
                        </span>
                        <span className="block text-[12px] text-muted">
                          {kept ? "Keep · " : "Remove · "}
                          {where(q)}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          ))}
          {scan.groups.length > 50 && <p className="text-[13px] text-muted">Showing the first 50. Remove these to see the rest.</p>}
        </div>
      )}
    </Card>
  );
}
