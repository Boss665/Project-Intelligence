/**
 * The refund policy, shared by the server (which enforces it) and the pages
 * that explain it (/refunds, /terms, the Plans and Family pages).
 */
export const REFUND_POLICY = {
  /** A refund can be asked for within this many hours of the payment going through. */
  windowHours: 48,
  /** ...if no more than this share of the usage the payment paid for has been used. */
  maxUsagePercent: 10,
  /** Kept from every refund, in cents (S$2). */
  feeCents: 200,
} as const;

/** "S$8.50" from 850. */
export function sgd(cents: number) {
  const value = Math.max(0, cents) / 100;
  return `S$${Number.isInteger(value) ? value : value.toFixed(2)}`;
}

/** The policy in one sentence, for the Plans and Family pages. */
export const REFUND_SUMMARY = `Changed your mind? Ask for a refund within ${REFUND_POLICY.windowHours} hours of paying, if no more than ${REFUND_POLICY.maxUsagePercent}% of the plan's usage has been used. A ${sgd(REFUND_POLICY.feeCents)} administrative fee is kept.`;
