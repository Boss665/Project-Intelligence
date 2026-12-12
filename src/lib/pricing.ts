/**
 * What the AI provider charges, for the cost estimates on Usage & spend.
 *
 * Two ways to price, set on AI tiers:
 *   - "split": a price per 1M input tokens and one per 1M output tokens, per tier.
 *   - "credits": a reseller that sells credits at one price per 1M tokens and
 *     charges each model a multiplier of it, the same for input, cached input
 *     and output (e.g. US$5 for 50M tokens is US$0.10 per 1M at 1x).
 */
import type { Tier, TierSettings } from "./types";

/** US$5 buys about 50M tokens at 1x. */
export const DEFAULT_CREDIT_PRICE_PER_M = "0.10";

const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

/** The provider's price per 1M tokens on this tier, for input and output. */
export function pricePerM(tier: Tier, settings: Pick<TierSettings, "pricing" | "creditPricePerM">) {
  if (settings.pricing === "credits") {
    const flat = num(settings.creditPricePerM || DEFAULT_CREDIT_PRICE_PER_M) * num(tier.creditMultiplier);
    return { input: flat, output: flat };
  }
  return { input: num(tier.inputPricePerM), output: num(tier.outputPricePerM) };
}

/** What one reply cost, in the cost currency. */
export function replyCost(tier: Tier, settings: Pick<TierSettings, "pricing" | "creditPricePerM">, tokensIn: number, tokensOut: number) {
  const price = pricePerM(tier, settings);
  return (tokensIn * price.input + tokensOut * price.output) / 1_000_000;
}
