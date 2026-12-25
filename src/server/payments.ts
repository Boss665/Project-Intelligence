/**
 * Starting payments, for the Family, Plans and admin Payments screens: what is
 * bought, at what price, by PayNow or on Stripe. What a paid payment gives is
 * in ./billing.ts (settlePayment); talking to Stripe is in ./stripe.ts.
 */
import { sgd } from "@/lib/refunds";
import type { Plan, Subscription } from "@/lib/types";
import { planOf } from "./ai";
import { HttpError, type UserRow } from "./auth";
import { billing, discounted, listPayments, newReference, priceCents, settlePayment, unusedPromo, type PaymentRow } from "./billing";
import { newId } from "./crypto";
import { db, getSetting } from "./db";
import { appOrigin } from "./mail";
import { planResettable } from "./resets";
import { openCheckout, stripeReady, type SubscriptionRow } from "./stripe";
import { formatDate } from "./time";

/**
 * Starts a payment for a plan: a waiting payment row, then either a Stripe
 * Checkout page to send the payer to ("stripe" for one period by PayNow or
 * card, "subscription" to renew by card) or the PayNow transfer details
 * ("paynow"). One waiting payment per account: a new one replaces it.
 */
export async function startPayment(payer: UserRow, child: Pick<UserRow, "id">, plan: Plan, choice: PayChoice, returnTo: string) {
  const method = choice === "paynow" ? "paynow" : "stripe";
  if (!plan.price) throw new HttpError(400, "That plan doesn't have a price yet. Please try again later.");
  if (method === "stripe" && !stripeReady()) throw new HttpError(400, "Online payment isn't set up yet. Use the PayNow transfer instead.");
  if (method === "paynow" && !billing().manualPayNow) throw new HttpError(400, "Please pay online.");
  if (choice === "subscription" && renewingSubscription(child.id)) {
    throw new HttpError(400, "This account already renews automatically. Turn off renewal first to switch plans.", "already-subscribed");
  }
  // A new choice replaces the waiting one. Paying online leaves a PayNow transfer waiting, as
  // the parent may already have sent it; the admin confirms or rejects that one as usual.
  db()
    .prepare(`UPDATE payments SET status = 'cancelled' WHERE child_id = ? AND status = 'waiting' AND kind != 'reset' ${method === "stripe" ? "AND method = 'stripe'" : ""}`)
    .run(child.id);
  // A promo code the student entered on their Plans page comes off this payment.
  const promo = unusedPromo(child.id);
  const amount = promo ? `${discounted(plan.price, promo.discount_percent)} (${promo.discount_percent}% off with ${promo.code})` : plan.price;
  const cents = priceCents(plan.price, promo?.discount_percent) ?? 0;
  const id = newId("pay");
  const reference = newReference();
  db()
    .prepare(
      "INSERT INTO payments (id, parent_id, child_id, plan_id, amount, reference, promo_code_id, status, method, amount_cents, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'waiting', ?, ?, ?)"
    )
    .run(id, payer.id, child.id, plan.id, amount, reference, promo?.id ?? "", method, cents, Date.now());
  let checkoutUrl: string | null = null;
  if (method === "stripe") {
    if (cents === 0) {
      // Fully covered by a promo code: nothing to pay, so it's confirmed now.
      settlePayment(db().prepare("SELECT * FROM payments WHERE id = ?").get(id) as unknown as PaymentRow, "Promo code");
    } else {
      try {
        const subscription = choice === "subscription" ? { fullCents: priceCents(plan.price) ?? cents, discountPercent: promo?.discount_percent ?? 0 } : undefined;
        checkoutUrl = await openCheckout({ id, reference, child_id: child.id }, plan, cents, returnTo, payer.email, subscription);
      } catch (error) {
        db().prepare("UPDATE payments SET status = 'cancelled' WHERE id = ?").run(id);
        throw error;
      }
    }
  }
  return { ...listPayments("p.id = ?", id)[0], checkoutUrl };
}

export type PayChoice = "stripe" | "subscription" | "paynow";

export function paymentMethod(value: unknown): PayChoice {
  return value === "stripe" || value === "subscription" ? value : "paynow";
}

/** A subscription that will charge again: active (or retrying a card) and not set to end. */
export function renewingSubscription(childId: string) {
  return db()
    .prepare("SELECT * FROM subscriptions WHERE child_id = ? AND status IN ('active', 'trialing', 'past_due') AND cancel_at_period_end = 0")
    .get(childId) as SubscriptionRow | undefined;
}

/** The payer's subscriptions that haven't ended, for the Family and Plans pages. */
export function subscriptionsOf(payerId: string): Subscription[] {
  const rows = db()
    .prepare("SELECT s.*, u.name AS child_name FROM subscriptions s LEFT JOIN users u ON u.id = s.child_id WHERE s.payer_id = ? AND s.status IN ('active', 'trialing', 'past_due', 'unpaid') ORDER BY s.created_at DESC")
    .all(payerId) as unknown as Array<SubscriptionRow & { child_name: string | null }>;
  const plans = getSetting<Plan[]>("plans");
  return rows.map((s) => ({
    id: s.id,
    childId: s.child_id,
    childName: s.child_name ?? "Removed account",
    planName: plans.find((p) => p.id === s.plan_id)?.name ?? s.plan_id,
    amount: sgd(s.cents),
    status: s.status === "past_due" || s.status === "unpaid" ? "card-problem" : "active",
    renews: !s.cancel_at_period_end,
    periodEnd: formatDate(s.current_period_end),
  }));
}

export function ownSubscription(user: UserRow, id: string) {
  const sub = db().prepare("SELECT * FROM subscriptions WHERE id = ? AND payer_id = ?").get(id, user.id) as SubscriptionRow | undefined;
  if (!sub) throw new HttpError(404, "Subscription not found.");
  return sub;
}

/** Starts a parent's payment for a full limit reset for their child, online only, at the price on the admin Payments screen. */
export async function startResetPayment(payer: UserRow, child: UserRow) {
  const price = billing().resetPrice;
  const cents = priceCents(price) ?? 0;
  if (!price || cents <= 0) throw new HttpError(400, "Limit resets aren't on sale right now.");
  if (!stripeReady()) throw new HttpError(400, "Online payment isn't set up yet, so resets can't be bought.");
  if (!planResettable(planOf(child), "full")) throw new HttpError(400, "Resets don't cover the free trial. Choose a plan instead.");
  db().prepare("UPDATE payments SET status = 'cancelled' WHERE child_id = ? AND status = 'waiting' AND kind = 'reset'").run(child.id);
  const id = newId("pay");
  const reference = newReference();
  db()
    .prepare(
      "INSERT INTO payments (id, parent_id, child_id, plan_id, amount, reference, status, method, amount_cents, kind, created_at) VALUES (?, ?, ?, ?, ?, ?, 'waiting', 'stripe', ?, 'reset', ?)"
    )
    .run(id, payer.id, child.id, child.plan_id, price, reference, cents, Date.now());
  try {
    const plan = planOf(child);
    const checkoutUrl = await openCheckout({ id, reference, child_id: child.id }, plan, cents, `${appOrigin()}/family`, payer.email, undefined, `Full limit reset for ${child.name}`);
    return { ...listPayments("p.id = ?", id)[0], checkoutUrl };
  } catch (error) {
    db().prepare("UPDATE payments SET status = 'cancelled' WHERE id = ?").run(id);
    throw error;
  }
}

/** A payment still waiting for the admin, or a 404. */
export function waitingPayment(id: string) {
  const row = db().prepare("SELECT * FROM payments WHERE id = ? AND status = 'waiting'").get(id) as PaymentRow | undefined;
  if (!row) throw new HttpError(404, "That payment isn't waiting any more.");
  return row;
}
