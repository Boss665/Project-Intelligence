"use client";

import { useState, type ReactNode } from "react";
import useSWR, { useSWRConfig } from "swr";
import {
  Button,
  Card,
  CardTitle,
  ErrorNote,
  LoadingRows,
  Page,
  PageHeader,
  ProgressBar,
  StatusNote,
  Tag,
} from "@/components/ui/core";
import { Field, Input, Segmented, SwitchRow } from "@/components/ui/form";
import { getSpendSettings, getUsage, keys, saveSpendSettings } from "@/lib/api";
import { COST_CURRENCY } from "@/lib/config";
import { formatUnits } from "@/lib/limits";
import type { SpendSettings, UsagePeriod } from "@/lib/types";

const PERIODS = [
  { value: "today", label: "Today" },
  { value: "week", label: "This week" },
  { value: "month", label: "This month" },
] as const;

const num = (n: number) => n.toLocaleString("en-GB");
const money = (n: number) => `${COST_CURRENCY} ${n.toFixed(2)}`;

export function UsageScreen() {
  const [period, setPeriod] = useState<UsagePeriod>("today");
  const { data, error, isLoading } = useSWR(keys.usage(period), ([, p]) => getUsage(p));
  const spend = useSWR(keys.spend, getSpendSettings);

  return (
    <Page wide>
      <PageHeader eyebrow="Admin"
        title="Usage"
        description="See how much Study and the Chat site are used and what they cost. Costs are estimates from the prices in AI tiers."
        actions={<Segmented label="Period" hideLabel options={PERIODS} value={period} onChange={setPeriod} />}
      />

      {error && <ErrorNote>Couldn&apos;t load usage.</ErrorNote>}
      {isLoading && !data && <LoadingRows count={2} />}
      {data && (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <Stat label="Messages" value={num(data.messages)} />
          <Stat label="Active accounts" value={num(data.activeStudents)} />
          <Stat label="Estimated cost" value={money(data.estimatedCost)} />
          <Stat label="At a limit now" value={num(data.atCap)} />
        </div>
      )}

      {spend.data ? <SpendCard key={JSON.stringify(spend.data)} initial={spend.data} /> : <LoadingRows count={1} />}

      {data && (
        <>
          <TableCard
            title="By product"
            head={["Product", "Messages", "People", "Counted against limits", "Estimated cost"]}
            rows={data.byProduct.map((r) => [r.name, num(r.messages), num(r.people), num(r.units), money(r.cost)])}
          />
          <TableCard
            title="By AI tier"
            head={["Tier", "Messages", "Tokens in", "Tokens out", "Counted against limits", "Estimated cost"]}
            rows={data.byTier.map((r) => [r.name, num(r.messages), num(r.tokensIn), num(r.tokensOut), num(r.units), money(r.cost)])}
          />
          <TableCard
            title="By provider"
            head={["Provider", "Requests", "Failed", "Estimated cost"]}
            rows={data.byProvider.map((r) => [
              r.name,
              num(r.requests),
              r.failed > 0 ? <Tag tone="warn">{r.failed}</Tag> : "0",
              money(r.cost),
            ])}
          />
          <TableCard
            title="By plan"
            head={["Plan", "People on it", "Messages", "Counted against limits", "Estimated cost"]}
            rows={data.byPlan.map((r) => [r.name, num(r.students), num(r.messages), num(r.units), money(r.cost)])}
          />
          <Card>
            <CardTitle description="Each student's and chat member's usage right now, across both sites, against their plan's 5-hour, daily and weekly limits, in tokens times the tier multiplier.">
              By person
            </CardTitle>
            <ul className="flex flex-col">
              {data.byStudent.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center gap-3 border-t border-line py-3">
                  <span className="min-w-0 flex-[1_1_160px] font-medium">{s.name}</span>
                  <Tag>{s.plan}</Tag>
                  <div className="grid min-w-[260px] flex-[2_1_420px] grid-cols-[repeat(auto-fit,minmax(130px,1fr))] gap-3">
                    {s.windows.map((w) => (
                      <div key={w.window} className="flex flex-col gap-1">
                        <span className="text-xs text-muted tabular-nums">
                          {w.label}: {formatUnits(w.used)} {w.limit ? `of ${formatUnits(w.limit)}` : "(no limit)"}
                        </span>
                        <ProgressBar value={w.limit ? (w.used / w.limit) * 100 : 0} label={`${s.name}'s ${w.label} usage`} />
                      </div>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        </>
      )}
    </Page>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-line bg-panel p-4 sm:p-5 shadow-[inset_0_1px_0_oklch(1_0_0/0.035)]">
      <span className="text-[13px] text-muted">{label}</span>
      <span className="font-display text-[22px] font-semibold tabular-nums sm:text-[28px]">{value}</span>
    </div>
  );
}

function TableCard({ title, head, rows }: { title: string; head: string[]; rows: ReactNode[][] }) {
  return (
    <Card>
      <CardTitle>{title}</CardTitle>
      <div className="relative overflow-x-auto">
        <table className="stack-table w-full border-collapse text-left text-sm md:min-w-[520px]">
          <thead>
            <tr className="text-xs text-muted">
              {head.map((h, i) => (
                <th key={h} scope="col" className={`border-b border-line px-3 py-2.5 font-medium ${i > 0 ? "text-right" : ""}`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((cells, r) => (
              <tr key={r} className="border-b border-line last:border-b-0">
                {cells.map((cell, i) =>
                  i === 0 ? (
                    <th key={i} scope="row" className="stack-title px-3 py-3 font-medium">
                      {cell}
                    </th>
                  ) : (
                    <td key={i} data-label={head[i]} className="px-3 py-3 text-right tabular-nums">
                      {cell}
                    </td>
                  )
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function SpendCard({ initial }: { initial: SpendSettings }) {
  const { mutate } = useSWRConfig();
  const [form, setForm] = useState(initial);
  const [saving, setSaving] = useState(false);
  const dirty = JSON.stringify(form) !== JSON.stringify(initial);

  async function save() {
    setSaving(true);
    try {
      await mutate(keys.spend, saveSpendSettings(form), { revalidate: false });
    } catch {
      /* the message is shown by ErrorToast */
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardTitle description="Stops a surprise bill. Compare these estimates with your gateway's logs and each provider's bill.">
        Spend limit
      </CardTitle>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-4">
        <Field label={`Monthly spend limit (${COST_CURRENCY})`}>
          <Input
            inputMode="decimal"
            value={form.monthlyLimit}
            onChange={(e) => setForm({ ...form, monthlyLimit: e.target.value })}
            placeholder="e.g. 50"
          />
        </Field>
        <Field label="Alert me at this share of the limit (%)">
          <Input
            type="number"
            min={1}
            max={100}
            value={form.alertPercent}
            onChange={(e) => setForm({ ...form, alertPercent: e.target.value })}
          />
        </Field>
      </div>
      <SwitchRow
        title="Block new messages when the limit is reached"
        description="Everyone sees a message asking them to try again later."
        checked={form.blockAtLimit}
        onChange={(blockAtLimit) => setForm({ ...form, blockAtLimit })}
      />
      <div className="flex flex-wrap items-center justify-end gap-3">
        <StatusNote>{dirty ? "Unsaved changes" : ""}</StatusNote>
        <Button variant="primary" onClick={save} disabled={!dirty || saving}>
          {saving ? "Saving…" : "Save limit"}
        </Button>
      </div>
    </Card>
  );
}
