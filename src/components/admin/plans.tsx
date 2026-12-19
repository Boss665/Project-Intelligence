"use client";

import { Plus, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import useSWR, { useSWRConfig } from "swr";
import {
  Button,
  Card,
  CardTitle,
  EmptyState,
  ErrorNote,
  LoadingRows,
  Page,
  PageHeader,
  StatusNote,
  Tag,
} from "@/components/ui/core";
import { Field, Input, SwitchRow } from "@/components/ui/form";
import {
  addPromoCode,
  deletePromoCode,
  getPlans,
  getTierSettings,
  keys,
  listPromoCodes,
  savePlans,
  setPromoActive,
} from "@/lib/api";
import { DEFAULT_OPEN_CHATS, LIMIT_WINDOWS, PEAK_HOURS, formatUnits, multiplierOf } from "@/lib/limits";
import { BUILT_IN_PLANS, CONTRIBUTOR_PLAN, PRODUCTS, productsOf } from "@/lib/products";
import type { Plan, Product, TierId, TierSettings } from "@/lib/types";
import { ResetCodesCard } from "./resets";


/** "Study + Chat", "Chat only", "Study only". */
function coverLabel(plan: Plan) {
  const list = productsOf(plan);
  if (list.length === 2) return "Study + Chat";
  return list[0] === "chat" ? "Chat only" : "Study only";
}

export function AdminPlansScreen() {
  const plans = useSWR(keys.plans, getPlans);
  const tiers = useSWR(keys.tiers, getTierSettings);

  return (
    <Page wide>
      <PageHeader eyebrow="Admin"
        title="Plans & limits"
        description="Set what each plan costs, which products it covers (Study, the Chat site or both), which AI tiers it includes and how much it can use. Leave a limit empty for no limit."
      />
      {tiers.data && <MultiplierNote tierSettings={tiers.data} />}
      {plans.error && <ErrorNote>Couldn&apos;t load plans.</ErrorNote>}
      {plans.data && tiers.data ? (
        <PlansForm key={JSON.stringify(plans.data)} initial={plans.data} tierSettings={tiers.data} />
      ) : (
        <LoadingRows count={2} />
      )}
      <PromoCodes />
      <ResetCodesCard />
    </Page>
  );
}

/** Explains how a tier's tokens count against the limits below. */
function MultiplierNote({ tierSettings }: { tierSettings: TierSettings }) {
  const parts = tierSettings.tiers.map((t) => `${t.name} ${multiplierOf(t.usageMultiplier)}x`);
  return (
    <p className="text-[13px] text-muted">
      Limits count every token sent and received, times the tier&apos;s multiplier ({parts.join(", ")}). Change the
      multipliers in AI tiers.
    </p>
  );
}

function PlansForm({ initial, tierSettings }: { initial: Plan[]; tierSettings: TierSettings }) {
  const { mutate } = useSWRConfig();
  const [plans, setPlans] = useState(initial);
  const [saving, setSaving] = useState(false);
  const dirty = JSON.stringify(plans) !== JSON.stringify(initial);

  const update = (id: Plan["id"], changes: Partial<Plan>) =>
    setPlans((list) => list.map((p) => (p.id === id ? { ...p, ...changes } : p)));

  const setTier = (plan: Plan, tier: TierId, on: boolean) =>
    update(plan.id, { tiers: on ? [...new Set([...plan.tiers, tier])] : plan.tiers.filter((t) => t !== tier) });

  // A plan always covers at least one product, so the last one can't be switched off.
  const setProduct = (plan: Plan, product: Product, on: boolean) => {
    const next = on ? [...new Set([...productsOf(plan), product])] : productsOf(plan).filter((p) => p !== product);
    if (next.length > 0) update(plan.id, { products: next });
  };

  /** A new plan, Chat only to start with; it gets its real id when saved. */
  const addPlan = () =>
    setPlans((list) => [
      ...list,
      {
        id: `new-${crypto.randomUUID()}`,
        name: "New plan",
        price: "",
        limits: { fiveHour: 0, daily: 0, weekly: 0, total: 0 },
        tiers: ["lite", "standard"],
        tutoring: false,
        peakMultiplier: 1,
        openChats: DEFAULT_OPEN_CHATS,
        products: ["chat"],
      },
    ]);

  const removePlan = (id: string) => setPlans((list) => list.filter((p) => p.id !== id));

  async function save() {
    setSaving(true);
    try {
      await mutate(keys.plans, savePlans(plans), { revalidate: false });
      await mutate(keys.myUsage);
    } catch {
      /* the message is shown by ErrorToast */
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(280px,1fr))] gap-4">
        {plans.map((plan) => (
          <Card key={plan.id}>
            <div className="flex items-start justify-between gap-2">
              <span className="flex min-w-0 flex-col gap-1">
                <h2 className="font-display text-lg font-semibold">{plan.name || "Untitled plan"}</h2>
                <Tag tone={productsOf(plan).length === 2 ? "neutral" : "info"} className="w-fit">{coverLabel(plan)}</Tag>
              </span>
              {!BUILT_IN_PLANS.includes(plan.id) && (
                <Button size="sm" variant="quiet" aria-label={`Remove ${plan.name || "plan"}`} title="Remove plan" onClick={() => removePlan(plan.id)}>
                  <Trash2 size={16} aria-hidden="true" />
                </Button>
              )}
            </div>
            <Field label="Plan name">
              <Input value={plan.name} onChange={(e) => update(plan.id, { name: e.target.value })} />
            </Field>
            <span className="text-[13px] text-muted">Covers</span>
            {PRODUCTS.map((product) => (
              <SwitchRow
                key={product.id}
                title={product.id === "chat" ? "Chat site" : product.name}
                description={product.blurb}
                checked={productsOf(plan).includes(product.id)}
                onChange={(on) => setProduct(plan, product.id, on)}
              />
            ))}
            <Field
              label="Price per month"
              hint={
                plan.id === "trial"
                  ? "The free trial isn't sold; leave this empty."
                  : plan.id === CONTRIBUTOR_PLAN
                    ? "Your own plan, which you can also give testers on Users & access. It isn't sold, and they keep access when their trial ends."
                  : "What parents (Study) or chat members (Chat site) pay, e.g. S$5. Plans with no price aren't offered."
              }
            >
              <Input value={plan.price} onChange={(e) => update(plan.id, { price: e.target.value })} placeholder="S$0" />
            </Field>
            <Field label="Saved chats at once" hint="Chat conversations kept for 7 days. Starting another needs a delete first.">
              <Input
                inputMode="numeric"
                value={plan.openChats ?? ""}
                onChange={(e) => update(plan.id, { openChats: Number(e.target.value.replace(/[^\d]/g, "")) || undefined })}
                placeholder={String(DEFAULT_OPEN_CHATS)}
              />
            </Field>
            <Field label="Peak-hour multiplier" hint={`Usage counts this many times over on ${PEAK_HOURS.label}. 1 for none.`}>
              <Input
                type="number"
                min={1}
                max={5}
                step={0.1}
                value={plan.peakMultiplier ?? ""}
                placeholder="1"
                onChange={(e) => update(plan.id, { peakMultiplier: e.target.value === "" ? undefined : Number(e.target.value) })}
              />
            </Field>
            <div className="flex flex-col gap-1.5">
              <span className="text-[13px] text-muted">Usage limits, in tokens</span>
              {LIMIT_WINDOWS.map((w) => (
                <label key={w.id} className="flex items-center justify-between gap-3 text-sm">
                  <span className="whitespace-nowrap">{w.every.charAt(0).toUpperCase() + w.every.slice(1)}</span>
                  <span className="w-[140px] shrink-0">
                    <Input
                      inputMode="numeric"
                      aria-label={`${plan.name || "Plan"} limit ${w.every}`}
                      value={plan.limits?.[w.id] || ""}
                      onChange={(e) =>
                        update(plan.id, { limits: { ...plan.limits, [w.id]: Number(e.target.value.replace(/[^\d]/g, "")) || 0 } })
                      }
                      placeholder="No limit"
                      className="text-right tabular-nums"
                    />
                  </span>
                </label>
              ))}
              <span className="text-xs text-muted">
                {LIMIT_WINDOWS.map((w) => (plan.limits?.[w.id] ? `${formatUnits(plan.limits[w.id])} ${w.every}` : `no limit ${w.every}`)).join(" · ")}
              </span>
            </div>
            <span className="text-[13px] text-muted">AI tiers included</span>
            {tierSettings.tiers.map((tier) => (
              <SwitchRow
                key={tier.id}
                title={tier.name}
                description={tier.enabled ? undefined : "Switched off in AI tiers"}
                checked={plan.tiers.includes(tier.id)}
                onChange={(on) => setTier(plan, tier.id, on)}
              />
            ))}
            <span className="text-[13px] text-muted">Study tools</span>
            <SwitchRow
              title="Tutoring"
              description="Step-by-step tutor sessions"
              checked={plan.tutoring !== false}
              onChange={(on) => update(plan.id, { tutoring: on })}
            />
            <SwitchRow
              title="Question bank practice"
              description="Drills from the question bank"
              checked={plan.practice !== false}
              onChange={(on) => update(plan.id, { practice: on })}
            />
            <SwitchRow
              title="All test papers"
              description="Off: L1 (easiest) papers only"
              checked={plan.allPapers !== false}
              onChange={(on) => update(plan.id, { allPapers: on })}
            />
          </Card>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-3">
        <Button variant="quiet" onClick={addPlan} disabled={saving} className="mr-auto">
          <Plus size={16} aria-hidden="true" />
          Add a plan
        </Button>
        <StatusNote>{dirty ? "Unsaved changes" : ""}</StatusNote>
        <Button onClick={() => setPlans(initial)} disabled={!dirty || saving}>
          Discard
        </Button>
        <Button variant="primary" onClick={save} disabled={!dirty || saving}>
          {saving ? "Saving…" : "Save plans"}
        </Button>
      </div>
    </>
  );
}

function PromoCodes() {
  const { data: codes, error } = useSWR(keys.promoCodes, listPromoCodes);
  const { mutate } = useSWRConfig();
  const [form, setForm] = useState({ code: "", discount: "", uses: "", expires: "" });
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);

  async function add(event: FormEvent) {
    event.preventDefault();
    const code = form.code.trim().toUpperCase();
    const discount = Number(form.discount);
    const uses = Number(form.uses);
    if (!code) return setProblem("Enter a code.");
    if (codes?.some((c) => c.code === code)) return setProblem("That code already exists.");
    if (!(discount > 0 && discount <= 100)) return setProblem("Discount must be between 1 and 100%.");
    if (!(uses > 0)) return setProblem("Uses allowed must be at least 1.");
    setProblem("");
    setBusy(true);
    try {
      await addPromoCode({ code, discountPercent: discount, usesAllowed: uses, expires: form.expires.trim() || "No expiry" });
      await mutate(keys.promoCodes);
      setForm({ code: "", discount: "", uses: "", expires: "" });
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
      await mutate(keys.promoCodes);
    } catch {
      /* the message is shown by ErrorToast */
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardTitle description="Students and chat members enter these on their Plans page; the discount comes off their next payment.">Promo codes</CardTitle>
      <form onSubmit={add} className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] items-end gap-3">
        <Field label="Code">
          <Input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="e.g. WELCOME10" className="uppercase" />
        </Field>
        <Field label="Discount (%)">
          <Input type="number" min={1} max={100} value={form.discount} onChange={(e) => setForm({ ...form, discount: e.target.value })} />
        </Field>
        <Field label="Uses allowed">
          <Input type="number" min={1} value={form.uses} onChange={(e) => setForm({ ...form, uses: e.target.value })} />
        </Field>
        <Field label="Expires">
          <Input type="date" value={form.expires} onChange={(e) => setForm({ ...form, expires: e.target.value })} />
        </Field>
        <Button type="submit" variant="primary" disabled={busy}>
          Add code
        </Button>
      </form>
      {problem && <StatusNote tone="bad">{problem}</StatusNote>}

      {error && <ErrorNote>Couldn&apos;t load promo codes.</ErrorNote>}
      {codes && codes.length === 0 && <EmptyState>No promo codes yet.</EmptyState>}
      {codes && codes.length > 0 && (
        <div className="relative overflow-x-auto">
          <table className="stack-table w-full border-collapse text-left text-sm md:min-w-[640px]">
            <thead>
              <tr className="text-xs text-muted">
                {["Code", "Discount", "Used", "Expires", "Status"].map((h) => (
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
                    <td data-label="Discount" className="px-3 py-2">{c.discountPercent}% off</td>
                    <td data-label="Used" className="px-3 py-2 tabular-nums">
                      {c.used} of {c.usesAllowed}
                    </td>
                    <td data-label="Expires" className="px-3 py-2 text-muted">{c.expires}</td>
                    <td data-label="Status" className="px-3 py-2">
                      <Tag tone={c.active && !usedUp ? "good" : "warn"}>{usedUp ? "Used up" : c.active ? "Active" : "Off"}</Tag>
                    </td>
                    <td className="stack-actions px-3 py-2">
                      <div className="flex justify-end gap-2">
                        <Button size="sm" disabled={busy} onClick={() => act(() => setPromoActive(c.id, !c.active))}>
                          {c.active ? "Turn off" : "Turn on"}
                        </Button>
                        <Button
                          size="sm"
                          variant="quiet"
                          aria-label={`Delete ${c.code}`}
                          disabled={busy}
                          onClick={() => act(() => deletePromoCode(c.id))}
                        >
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
