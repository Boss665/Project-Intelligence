/**
 * Refunds, under the policy in src/lib/refunds.ts: within 48 hours of the
 * payment going through, if no more than 10% of the usage it paid for has
 * been used, less a S$2 administrative fee.
 *
 * The payer asks; the admin approves (Stripe payments are refunded through
 * Stripe, PayNow transfers by the admin) or declines. A refund takes back
 * the days that payment added, and ends the subscription it belongs to, if
 * any, so it isn't charged again. A full limit reset can be refunded while
 * it hasn't been used; the refund takes it back.
 */
import { REFUND_POLICY, sgd } from "@/lib/refunds";
import type { Plan, RefundOffer } from "@/lib/types";
import { HttpError, type UserRow } from "./auth";
import { billing, listPayments, type PaymentRow } from "./billing";
import { db, getSetting } from "./db";
import { resetUnused, revokeUnusedReset } from "./resets";
import { endSubscription, refundStripePayment } from "./stripe";

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

type Row = PaymentRow;

function paymentRow(id: string) {
  return db().prepare("SELECT * FROM payments WHERE id = ?").get(id) as Row | undefined;
}

/** What was paid, in cents. Older PayNow payments only have the amount as text. */
function paidCents(row: Row) {
  if (row.amount_cents > 0) return row.amount_cents;
  const match = row.amount.match(/(\d+(?:\.\d+)?)/);
  return match ? Math.round(Number(match[1]) * 100) : 0;
}

/** The usage a payment paid for: the plan's weekly limit over the days it added. 0: the plan has no limit. */
function allowance(planId: string) {
  const plan = getSetting<Plan[]>("plans").find((p) => p.id === planId);
  const weekly = plan?.limits?.weekly ?? 0;
  const daily = plan?.limits?.daily ?? 0;
  const days = billing().paidDays;
  return weekly > 0 ? (weekly * days) / 7 : daily * days;
}

/** When the payment went through. */
const paidAt = (row: Row) => row.decided_at ?? row.created_at;

/** Whether a payment can be refunded now, how much would come back, and why not. */
export function refundCheck(row: Row, now = Date.now()) {
  const paid = paidCents(row);
  const refundCents = Math.max(0, paid - REFUND_POLICY.feeCents);
  const since = paidAt(row);
  const used = (
    db().prepare("SELECT COALESCE(SUM(units), 0) AS u FROM usage WHERE user_id = ? AND ok = 1 AND created_at >= ?").get(row.child_id, since) as { u: number }
  ).u;
  const limit = allowance(row.plan_id);
  // With no limit to measure against, any use at all counts as over.
  const usedPercent = limit > 0 ? Math.round((used / limit) * 1000) / 10 : used > 0 ? 100 : 0;
  // A limit reset bought later doesn't stop a plan payment being refunded.
  const newer = db()
    .prepare("SELECT 1 FROM payments WHERE child_id = ? AND status = 'confirmed' AND kind != 'reset' AND id != ? AND COALESCE(decided_at, created_at) > ?")
    .get(row.child_id, row.id, since);
  const reset = row.kind === "reset";

  let reason = "";
  if (row.status !== "confirmed") reason = "Only a payment that went through can be refunded.";
  else if (row.refund_status) reason = "A refund has already been asked for on this payment.";
  else if (now - since > REFUND_POLICY.windowHours * HOUR_MS) reason = `Refunds can only be asked for within ${REFUND_POLICY.windowHours} hours of paying.`;
  else if (reset && !resetUnused(row.id, now)) reason = "The limit reset has already been used.";
  else if (!reset && usedPercent > REFUND_POLICY.maxUsagePercent) reason = `More than ${REFUND_POLICY.maxUsagePercent}% of the plan's usage has been used (${usedPercent}%).`;
  else if (!reset && newer) reason = "Only the latest payment for an account can be refunded.";
  else if (refundCents <= 0) reason = `The payment is no more than the ${sgd(REFUND_POLICY.feeCents)} administrative fee.`;
  return { eligible: reason === "", reason, paidCents: paid, refundCents, usedPercent: reset ? 0 : usedPercent };
}

/** The payer's recent payments and refunds, for the Family and Plans pages. */
export function refundOffers(payerId: string, now = Date.now()): RefundOffer[] {
  const rows = db()
    .prepare(
      `SELECT * FROM payments WHERE parent_id = ? AND status = 'confirmed'
       AND COALESCE(decided_at, created_at) >= CASE WHEN refund_status != '' THEN ? ELSE ? END
       ORDER BY created_at DESC LIMIT 10`
    )
    .all(payerId, now - 14 * DAY_MS, now - REFUND_POLICY.windowHours * HOUR_MS) as unknown as Row[];
  return rows.map((row) => {
    const check = refundCheck(row, now);
    return {
      payment: listPayments("p.id = ?", row.id)[0],
      eligible: check.eligible,
      reason: check.reason,
      amount: sgd(row.refund_status ? row.refund_cents : check.refundCents),
      usedPercent: check.usedPercent,
      closesAt: paidAt(row) + REFUND_POLICY.windowHours * HOUR_MS,
    };
  });
}

/** The payer asks for a refund. It's checked against the policy now; the admin then approves or declines. */
export function requestRefund(payer: UserRow, paymentId: string, reason: string, now = Date.now()) {
  const row = paymentRow(paymentId);
  if (!row || row.parent_id !== payer.id) throw new HttpError(404, "Payment not found.");
  const check = refundCheck(row, now);
  if (!check.eligible) throw new HttpError(400, check.reason, "not-refundable");
  const asked = db()
    .prepare(
      "UPDATE payments SET refund_status = 'requested', refund_cents = ?, refund_used_percent = ?, refund_requested_at = ?, refund_reason = ? WHERE id = ? AND refund_status = ''"
    )
    .run(check.refundCents, check.usedPercent, now, reason, row.id);
  if (asked.changes === 0) throw new HttpError(400, "A refund has already been asked for on this payment.");
  return refundOffers(payer.id, now);
}

/**
 * The admin decides a refund request. "refund" pays it back through Stripe
 * (online payments only); "manual" records one the admin paid back
 * themselves, e.g. by PayNow; "decline" turns it down.
 */
export async function decideRefund(admin: UserRow, paymentId: string, action: "refund" | "manual" | "decline", note: string) {
  const row = paymentRow(paymentId);
  if (!row || row.refund_status !== "requested") throw new HttpError(404, "No refund request for that payment.");
  const now = Date.now();
  if (action === "decline") {
    db()
      .prepare("UPDATE payments SET refund_status = 'declined', refund_note = ?, refund_decided_at = ? WHERE id = ? AND refund_status = 'requested'")
      .run(note, now, row.id);
    return;
  }
  if (action === "refund" && (row.method !== "stripe" || (!row.stripe_session && !row.stripe_payment_intent))) {
    throw new HttpError(400, `This was a PayNow transfer. Pay back ${sgd(row.refund_cents)} yourself, then mark it as paid back.`);
  }
  if (row.kind === "reset" && !resetUnused(row.id, now)) {
    throw new HttpError(400, "The limit reset was used after the refund was asked for, so it can't be refunded. Decline it instead.");
  }
  // Claimed first, so two clicks can't refund twice.
  const claimed = db().prepare("UPDATE payments SET refund_status = 'processing' WHERE id = ? AND refund_status = 'requested'").run(row.id);
  if (claimed.changes === 0) throw new HttpError(409, "That refund is already being handled.");
  let refundRef = `Paid back by ${admin.name}`;
  if (action === "refund") {
    try {
      refundRef = await refundStripePayment(row, row.refund_cents);
    } catch (error) {
      db().prepare("UPDATE payments SET refund_status = 'requested' WHERE id = ?").run(row.id);
      throw error;
    }
  }
  db()
    .prepare("UPDATE payments SET refund_status = 'refunded', refund_ref = ?, refund_note = ?, refund_decided_at = ? WHERE id = ?")
    .run(refundRef, note, now, row.id);
  // The refund takes back what this payment bought: a reset not yet used, or the days it added.
  if (row.kind === "reset") {
    revokeUnusedReset(row.id, now);
    return;
  }
  const user = db().prepare("SELECT paid_until FROM users WHERE id = ?").get(row.child_id) as { paid_until: number } | undefined;
  if (user) {
    db().prepare("UPDATE users SET paid_until = ? WHERE id = ?").run(Math.max(now, user.paid_until - billing().paidDays * DAY_MS), row.child_id);
  }
  // A refunded subscription ends now, so it isn't charged again.
  if (row.stripe_subscription) {
    try {
      await endSubscription(row.stripe_subscription);
    } catch {
      throw new HttpError(502, `Refunded, but Stripe didn't end the subscription. Cancel ${row.stripe_subscription} in the Stripe Dashboard so it isn't charged again.`);
    }
  }
}
