"use client";

import useSWR from "swr";
import { Picker, type PickerOption } from "@/components/ui/overlay";
import { getMe, getPlans, getTierSettings, keys } from "@/lib/api";
import { comingSoonTiers } from "@/lib/config";
import type { Effort, TierId } from "@/lib/types";

export const EFFORTS: ReadonlyArray<PickerOption<Effort>> = [
  { value: "quick", label: "Quick", hint: "Short, fast answers" },
  { value: "balanced", label: "Balanced", hint: "A good default" },
  { value: "deep", label: "Deep", hint: "Slower, step-by-step working" },
];

/**
 * Works out which AI tiers this student may use, from their plan and the
 * tiers the admin has switched on. Tiers that are "Coming soon" (the test
 * launch) show but can't be picked, except by the admin. Returns the picker
 * options and the tier to use when the student hasn't picked one.
 */
export function useTierOptions() {
  const { data: me } = useSWR(keys.me, getMe);
  const { data: plans } = useSWR(keys.plans, getPlans);
  const { data: settings } = useSWR(keys.tiers, getTierSettings);

  const plan = plans?.find((p) => p.id === me?.planId);
  const soon = me?.role === "admin" ? [] : comingSoonTiers();
  const options: PickerOption<TierId>[] = (settings?.tiers ?? [])
    .filter((tier) => tier.enabled)
    .map((tier) => {
      const comingSoon = soon.includes(tier.id);
      const allowed = !comingSoon && (me?.role === "admin" || (plan?.tiers.includes(tier.id) ?? false));
      const unlockingPlan = plans?.find((p) => p.tiers.includes(tier.id));
      return {
        value: tier.id,
        label: tier.name,
        hint: tier.blurb,
        disabled: !allowed,
        badge: comingSoon ? "Coming soon" : allowed ? undefined : unlockingPlan ? `${unlockingPlan.name} plan` : "Unavailable",
      };
    });

  const allowedIds = options.filter((o) => !o.disabled).map((o) => o.value);
  const fallback: TierId | null =
    settings && allowedIds.includes(settings.defaultTier) ? settings.defaultTier : (allowedIds[0] ?? null);

  return { options, allowedIds, fallback, ready: Boolean(me && plans && settings) };
}

export function TierPickers({
  tier,
  effort,
  onTier,
  onEffort,
  placement = "down",
}: {
  tier: TierId | null;
  effort: Effort;
  onTier: (tier: TierId) => void;
  onEffort: (effort: Effort) => void;
  placement?: "up" | "down";
}) {
  const { options } = useTierOptions();
  if (!tier) return null;
  return (
    <div className="flex flex-wrap justify-end gap-2">
      <Picker label="Model" value={tier} options={options} onChange={onTier} placement={placement} />
      <Picker label="Effort" value={effort} options={EFFORTS} onChange={onEffort} placement={placement} />
    </div>
  );
}
