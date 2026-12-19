"use client";

import { useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import {
  Button,
  Card,
  CardTitle,
  EmptyState,
  ErrorNote,
  List,
  ListRow,
  LoadingRows,
  Page,
  PageHeader,
  Section,
  StatusNote,
  Tag,
} from "@/components/ui/core";
import { Field, Input, Select, SwitchRow } from "@/components/ui/form";
import { confirmPayment, decideRefund, getBillingSettings, getPlans, keys, listAdminPayments, rejectPayment, saveBillingSettings } from "@/lib/api";
import { REFUND_POLICY, sgd } from "@/lib/refunds";
import type { BillingSettings, Payment, Plan } from "@/lib/types";

const STATUS_TAG: Record<Payment["status"], { label: string; tone: "good" | "warn" | "neutral" | "info" }> = {
  waiting: { label: "Waiting", tone: "info" },
  confirmed: { label: "Confirmed", tone: "good" },
  rejected: { label: "Rejected", tone: "warn" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

export function PaymentsScreen() {
  const { data, error, isLoading } = useSWR(keys.payments, listAdminPayments);
  const { data: settings } = useSWR(keys.billing, getBillingSettings);
  const { data: plans } = useSWR(keys.plans, getPlans);
  const { mutate } = useSWRConfig();
  const [busyId, setBusyId] = useState<string | null>(null);

  async function decide(id: string, action: (id: string) => Promise<void>) {
    setBusyId(id);
    try {
      await action(id);
      await Promise.all([mutate(keys.payments), mutate(keys.students)]);
    } catch {
      /* ErrorToast shows the message */
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Page wide>
      <PageHeader eyebrow="Admin"
        title="Payments"
        description="Parents (for a child on Study) and chat members (for themselves, on the Chat site) pay online through Stripe, by PayNow or card, and the time is added automatically. If the PayNow transfer is on, they can also transfer with a reference code: check it arrived in your bank app, then confirm it here."
      />

      <Section title="Waiting to confirm" count={data?.waiting.length}>
        {error && <ErrorNote>Couldn&apos;t load payments.</ErrorNote>}
        {isLoading && <LoadingRows count={2} />}
        {data && data.waiting.length === 0 && <EmptyState>No payments waiting.</EmptyState>}
        {data && data.waiting.length > 0 && (
          <List>
            {data.waiting.map((p) => (
              <ListRow
                key={p.id}
                title={
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-mono">{p.reference}</span>
                    <span>
                      {p.amount} · {p.planName}
                    </span>
                  </span>
                }
                meta={`For ${p.childName} · from ${p.parentName}${p.parentName === "themselves" ? " (Chat site)" : ""}${p.parentEmail ? ` (${p.parentEmail})` : ""} · ${p.createdOn}`}
              >
                <Button variant="primary" disabled={busyId === p.id} onClick={() => decide(p.id, confirmPayment)}>
                  Confirm
                </Button>
                <Button disabled={busyId === p.id} onClick={() => decide(p.id, rejectPayment)}>
                  Reject
                </Button>
              </ListRow>
            ))}
          </List>
        )}
      </Section>

      <Section title="Refund requests" count={data?.refunds.length}>
        {data && data.refunds.length === 0 && (
          <EmptyState>
            No refund requests. Payers can ask within {REFUND_POLICY.windowHours} hours of paying, if they&apos;ve used {REFUND_POLICY.maxUsagePercent}% or
            less of the plan; {sgd(REFUND_POLICY.feeCents)} is kept.
          </EmptyState>
        )}
        {data && data.refunds.length > 0 && (
          <List>
            {data.refunds.map((p) => (
              <ListRow
                key={p.id}
                title={
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-mono">{p.reference}</span>
                    <span>
                      {p.refund?.amount} back of {p.amount} · {p.planName}
                    </span>
                  </span>
                }
                meta={`For ${p.childName} · from ${p.parentName}${p.parentEmail ? ` (${p.parentEmail})` : ""} · ${p.refund?.usedPercent}% used · asked ${p.refund?.requestedOn ?? ""}${p.refund?.reason ? ` · "${p.refund.reason}"` : ""}`}
              >
                <Tag>{p.method === "stripe" ? "Stripe" : "Transfer"}</Tag>
                {p.refund?.status === "processing" ? (
                  <Tag tone="info">Refunding…</Tag>
                ) : (
                  <>
                    {p.method === "stripe" && (
                      <Button variant="primary" disabled={busyId === p.id} onClick={() => decide(p.id, (id) => decideRefund(id, "refund").then(() => undefined))}>
                        Refund {p.refund?.amount} via Stripe
                      </Button>
                    )}
                    <Button
                      variant={p.method === "stripe" ? "ghost" : "primary"}
                      disabled={busyId === p.id}
                      onClick={() => decide(p.id, (id) => decideRefund(id, "manual").then(() => undefined))}
                    >
                      {p.method === "stripe" ? "I paid it back myself" : `Paid back ${p.refund?.amount} by PayNow`}
                    </Button>
                    <Button disabled={busyId === p.id} onClick={() => decide(p.id, (id) => decideRefund(id, "decline").then(() => undefined))}>
                      Decline
                    </Button>
                  </>
                )}
              </ListRow>
            ))}
          </List>
        )}
      </Section>

      {settings && plans && <BillingCard key={JSON.stringify(settings)} saved={settings} plans={plans} />}

      <Section title="Last 90 days" count={data?.recent.length}>
        {data && data.recent.length === 0 && <EmptyState>Nothing yet.</EmptyState>}
        {data && data.recent.length > 0 && (
          <List>
            {data.recent.map((p) => (
              <ListRow
                key={p.id}
                title={
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-mono">{p.reference}</span>
                    <span>
                      {p.amount} · {p.planName}
                    </span>
                  </span>
                }
                meta={`For ${p.childName} · from ${p.parentName} · asked ${p.createdOn}${p.decidedOn ? ` · decided ${p.decidedOn}` : ""}`}
              >
                <Tag>{p.subscription ? "Subscription" : p.method === "stripe" ? "Stripe" : "Transfer"}</Tag>
                <Tag tone={STATUS_TAG[p.status].tone}>{STATUS_TAG[p.status].label}</Tag>
                {p.refund?.status === "refunded" && <Tag tone="warn">Refunded {p.refund.amount}</Tag>}
                {p.refund?.status === "declined" && <Tag>Refund declined</Tag>}
              </ListRow>
            ))}
          </List>
        )}
      </Section>
    </Page>
  );
}

function BillingCard({ saved, plans }: { saved: BillingSettings; plans: Plan[] }) {
  const { mutate } = useSWRConfig();
  const [form, setForm] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const set = <K extends keyof BillingSettings>(key: K, value: BillingSettings[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setNote("");
  };
  const dirty = JSON.stringify(form) !== JSON.stringify(saved);

  async function save() {
    setBusy(true);
    try {
      await mutate(keys.billing, saveBillingSettings(form), { revalidate: false });
      setNote("Saved.");
    } catch {
      setNote("Couldn't save. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardTitle description="Online payment through Stripe is on whenever STRIPE_SECRET_KEY is set on the server (see DEPLOY.md). The PayNow transfer below is the manual fallback you confirm yourself. Trial changes apply to people approved from now on.">
        PayNow transfer and free trial
      </CardTitle>
      <SwitchRow
        title="Offer the PayNow transfer"
        description="People can pay by PayNow transfer with a reference code, and you confirm it above. Turn off to take online payments only."
        checked={form.manualPayNow}
        onChange={(on) => set("manualPayNow", on)}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="PayNow UEN or mobile number">
          <Input value={form.payNowNumber} maxLength={40} placeholder="e.g. 9123 4567" onChange={(e) => set("payNowNumber", e.target.value)} />
        </Field>
        <Field label="Name people will see in their bank app">
          <Input value={form.payNowName} maxLength={100} onChange={(e) => set("payNowName", e.target.value)} />
        </Field>
        <Field label="Free trial length (days)" hint="0 turns the trial off.">
          <Input type="number" min={0} max={366} value={form.trialDays} onChange={(e) => set("trialDays", Number(e.target.value))} />
        </Field>
        <Field label="Trial plan for students (Study sign-ups)">
          <Select
            options={plans.map((p) => p.name)}
            value={plans.find((p) => p.id === form.trialPlan)?.name ?? ""}
            onChange={(e) => {
              const plan = plans.find((p) => p.name === e.target.value);
              if (plan) set("trialPlan", plan.id);
            }}
          />
        </Field>
        <Field label="Trial plan for chat members (Chat site sign-ups)" hint="Pick a plan that covers the Chat site.">
          <Select
            options={plans.map((p) => p.name)}
            value={plans.find((p) => p.id === form.chatTrialPlan)?.name ?? ""}
            onChange={(e) => {
              const plan = plans.find((p) => p.name === e.target.value);
              if (plan) set("chatTrialPlan", plan.id);
            }}
          />
        </Field>
        <Field label="Days each confirmed payment adds">
          <Input type="number" min={1} max={366} value={form.paidDays} onChange={(e) => set("paidDays", Number(e.target.value))} />
        </Field>
        <Field label="Note shown with the payment details">
          <Input value={form.note} maxLength={300} onChange={(e) => set("note", e.target.value)} />
        </Field>
        <Field label="Price of a full limit reset" hint="Parents buy these online for a child. Leave blank to stop selling them.">
          <Input value={form.resetPrice ?? ""} maxLength={20} placeholder="e.g. S$4" onChange={(e) => set("resetPrice", e.target.value)} />
        </Field>
      </div>
      <div className="flex items-center justify-end gap-3">
        <StatusNote>{note}</StatusNote>
        <Button variant="primary" onClick={save} disabled={busy || !dirty}>
          {busy ? "Saving…" : "Save"}
        </Button>
      </div>
    </Card>
  );
}
