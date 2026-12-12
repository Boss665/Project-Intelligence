"use client";

import { useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import { Button, Card, ErrorNote, LoadingRows, Page, PageHeader, StatusNote } from "@/components/ui/core";
import { COST_CURRENCY, DEFAULT_REPLY_TOKENS } from "@/lib/config";
import { DEFAULT_CREDIT_PRICE_PER_M, pricePerM } from "@/lib/pricing";
import { Field, Input, Segmented, Switch, SwitchRow } from "@/components/ui/form";
import { getPlans, getTierSettings, keys, savePlans, saveTierSettings } from "@/lib/api";
import type { Plan, Tier, TierId, TierSettings } from "@/lib/types";

export function TiersScreen() {
  const settings = useSWR(keys.tiers, getTierSettings);
  const plans = useSWR(keys.plans, getPlans);

  return (
    <Page wide>
      {(settings.error || plans.error) && <ErrorNote>Couldn&apos;t load AI tier settings.</ErrorNote>}
      {settings.data && plans.data ? (
        <TiersForm key={JSON.stringify([settings.data, plans.data])} initial={settings.data} initialPlans={plans.data} />
      ) : (
        <>
          <PageHeader eyebrow="Admin" title="AI tiers" description="Set the model behind Lite, Standard and Pro, and which plans can use each one." />
          <LoadingRows count={3} />
        </>
      )}
    </Page>
  );
}

/** "US$0.05 per 1M tokens", or what's missing. */
function costLine(tier: Tier, settings: TierSettings) {
  const price = pricePerM(tier, settings).input;
  if (!price) return "Not set, so cost isn't estimated.";
  return `${COST_CURRENCY}${price.toFixed(price < 0.1 ? 4 : 2).replace(/0+$/, "").replace(/\.$/, "")} per 1M tokens.`;
}

function TiersForm({ initial, initialPlans }: { initial: TierSettings; initialPlans: Plan[] }) {
  const { mutate } = useSWRConfig();
  const [settings, setSettings] = useState(initial);
  const [plans, setPlans] = useState(initialPlans);
  const [saving, setSaving] = useState(false);

  const dirty = JSON.stringify([settings, plans]) !== JSON.stringify([initial, initialPlans]);

  const updateTier = (id: TierId, changes: Partial<Tier>) =>
    setSettings((s) => ({ ...s, tiers: s.tiers.map((t) => (t.id === id ? { ...t, ...changes } : t)) }));

  const setPlanTier = (planId: Plan["id"], tierId: TierId, on: boolean) =>
    setPlans((list) =>
      list.map((p) =>
        p.id === planId
          ? { ...p, tiers: on ? [...new Set([...p.tiers, tierId])] : p.tiers.filter((t) => t !== tierId) }
          : p
      )
    );

  async function save() {
    setSaving(true);
    try {
      await Promise.all([
        mutate(keys.tiers, saveTierSettings(settings), { revalidate: false }),
        mutate(keys.plans, savePlans(plans), { revalidate: false }),
      ]);
    } catch {
      /* the message is shown by ErrorToast */
    } finally {
      setSaving(false);
    }
  }

  const tierOptions = settings.tiers.map((t) => ({ value: t.id, label: t.name }));

  return (
    <>
      <PageHeader eyebrow="Admin"
        title="AI tiers"
        description="Set the model behind Lite, Standard and Pro, and which plans can use each one."
        actions={
          <Segmented
            label="Tier for new chats"
            options={tierOptions}
            value={settings.defaultTier}
            onChange={(defaultTier) => setSettings((s) => ({ ...s, defaultTier }))}
          />
        }
      />

      <Card>
        <div className="flex flex-col gap-0.5">
          <h2 className="font-display text-lg font-semibold">Provider pricing</h2>
          <span className="text-[13px] text-muted">
            How your provider charges, for the cost estimates on Usage &amp; spend. Credits: one price per 1M tokens, times each model&apos;s
            multiplier, the same for input, cached input and output.
          </span>
        </div>
        <Segmented
          label="Pricing"
          options={[
            { value: "split", label: "Input and output prices" },
            { value: "credits", label: "Credits x model multiplier" },
          ]}
          value={settings.pricing ?? "split"}
          onChange={(pricing) => setSettings((s) => ({ ...s, pricing }))}
        />
        {settings.pricing === "credits" && (
          <Field label="Credit price per 1M tokens at 1x" hint={`In ${COST_CURRENCY}. For example, US$5 for 50M tokens is 0.10.`} className="max-w-xs">
            <Input
              inputMode="decimal"
              value={settings.creditPricePerM ?? ""}
              onChange={(e) => setSettings((s) => ({ ...s, creditPricePerM: e.target.value }))}
              placeholder={DEFAULT_CREDIT_PRICE_PER_M}
            />
          </Field>
        )}
      </Card>

      {settings.tiers.map((tier) => (
        <Card key={tier.id}>
          <div className="flex items-center justify-between gap-3">
            <div className="flex flex-col gap-0.5">
              <h2 className="font-display text-lg font-semibold">{tier.name}</h2>
              <span className="text-[13px] text-muted">{tier.blurb}</span>
            </div>
            <Switch label={`Offer the ${tier.name} tier`} checked={tier.enabled} onChange={(enabled) => updateTier(tier.id, { enabled })} />
          </div>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(160px,1fr))] gap-4">
            <Field label="Model ID" hint="As named in the gateway">
              <Input value={tier.modelId} onChange={(e) => updateTier(tier.id, { modelId: e.target.value })} placeholder="model-id" />
            </Field>
            <Field label="Longest reply" hint={`In tokens. Blank uses ${DEFAULT_REPLY_TOKENS[tier.id]}`}>
              <Input
                inputMode="numeric"
                value={tier.maxReplyTokens}
                onChange={(e) => updateTier(tier.id, { maxReplyTokens: e.target.value })}
                placeholder={String(DEFAULT_REPLY_TOKENS[tier.id])}
              />
            </Field>
            {settings.pricing === "credits" ? (
              <Field label="Model multiplier" hint={`From your provider's price list. ${costLine(tier, settings)}`}>
                <Input
                  inputMode="decimal"
                  value={tier.creditMultiplier ?? ""}
                  onChange={(e) => updateTier(tier.id, { creditMultiplier: e.target.value })}
                  placeholder="e.g. 0.5"
                />
              </Field>
            ) : (
              <>
                <Field label="Input price per 1M tokens" hint={`In ${COST_CURRENCY}, from your provider. Used to estimate cost`}>
                  <Input
                    inputMode="decimal"
                    value={tier.inputPricePerM}
                    onChange={(e) => updateTier(tier.id, { inputPricePerM: e.target.value })}
                    placeholder="e.g. 3.00"
                  />
                </Field>
                <Field label="Output price per 1M tokens" hint={`In ${COST_CURRENCY}, from your provider. Used to estimate cost`}>
                  <Input
                    inputMode="decimal"
                    value={tier.outputPricePerM}
                    onChange={(e) => updateTier(tier.id, { outputPricePerM: e.target.value })}
                    placeholder="e.g. 3.00"
                  />
                </Field>
              </>
            )}
            <Field label="Usage multiplier" hint="Each token counts this many times against plan limits">
              <Input
                inputMode="decimal"
                value={tier.usageMultiplier}
                onChange={(e) => updateTier(tier.id, { usageMultiplier: e.target.value })}
                placeholder="e.g. 2"
              />
            </Field>
          </div>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-x-8 gap-y-2">
            {plans.map((plan) => (
              <SwitchRow
                key={plan.id}
                title={`Available on ${plan.name}`}
                checked={plan.tiers.includes(tier.id)}
                onChange={(on) => setPlanTier(plan.id, tier.id, on)}
              />
            ))}
          </div>
        </Card>
      ))}

      <Card>
        <div className="flex flex-col gap-0.5">
          <h2 className="font-display text-lg font-semibold">Reading scanned papers</h2>
          <span className="text-[13px] text-muted">
            Scanned PDFs and photos uploaded to the question bank are read by a model that can see images. Usage counts against the admin&apos;s own plan.
          </span>
        </div>
        <Field label="Vision model ID" hint={`Must accept images. Leave empty to use the Pro tier's model${settings.tiers.find((t) => t.id === "pro")?.modelId ? ` (${settings.tiers.find((t) => t.id === "pro")?.modelId})` : ""}.`}>
          <Input value={settings.visionModelId ?? ""} onChange={(e) => setSettings((s) => ({ ...s, visionModelId: e.target.value }))} placeholder="model-id" />
        </Field>
      </Card>

      <div className="flex flex-wrap items-center justify-end gap-3">
        <StatusNote>{dirty ? "Unsaved changes" : ""}</StatusNote>
        <Button
          onClick={() => {
            setSettings(initial);
            setPlans(initialPlans);
          }}
          disabled={!dirty || saving}
        >
          Discard
        </Button>
        <Button variant="primary" onClick={save} disabled={!dirty || saving}>
          {saving ? "Saving…" : "Save changes"}
        </Button>
      </div>
    </>
  );
}
