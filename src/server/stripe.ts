/**
 * Online payments through Stripe Checkout, two ways:
 *   - one-off: PayNow or card, for one period (billing().paidDays);
 *   - subscription: card only, renewing every period until cancelled.
 *     Stripe's PayNow can't charge by itself, so it can't renew.
 *
 * Settings, in web.env:
 *   STRIPE_SECRET_KEY      the secret key (sk_live_… or sk_test_…)
 *   STRIPE_WEBHOOK_SECRET  the signing secret of the webhook (whsec_…) that
 *                          sends checkout events to /api/stripe/webhook
 * Without the secret key, online payment is off and only the manual PayNow
 * transfer is offered.
 *
 * A payment is confirmed by whichever comes first: Stripe's webhook, or the
 * check the page makes when the payer comes back from Checkout. Both go
 * through fulfil(), which only acts on a payment still waiting. Renewals
 * arrive as invoice.paid webhooks and become payments of their own.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import type { Plan } from "@/lib/types";
import { HttpError } from "./auth";
import { addPaymentDays, billing, newReference, priceCents, settlePayment, type PaymentRow } from "./billing";
import { newId } from "./crypto";
import { db, getSetting } from "./db";
import { sgd } from "@/lib/refunds";

/**
 * The Stripe API version these calls are written for. Pinned, so a newer
 * default on the account can't move fields (an invoice's payment_intent and
 * subscription, a subscription's current_period_end) from under us.
 */
const STRIPE_VERSION = "2024-06-20";

/** Stripe's smallest SGD charge, in cents. */
const MIN_CENTS = 50;

/** Webhook events older than this are refused, so a captured one can't be replayed later. */
const SIGNATURE_TOLERANCE_S = 300;

export function stripeReady() {
  return Boolean(process.env.STRIPE_SECRET_KEY?.trim());
}

function apiBase() {
  // Tests point this at a stand-in server; never in production, so the key only goes to Stripe.
  const base = process.env.NODE_ENV === "production" ? undefined : process.env.STRIPE_API_BASE;
  return (base ?? "https://api.stripe.com").replace(/\/+$/, "");
}

/** Stripe takes form-encoded bodies, with nested keys like line_items[0][price_data][currency]. */
async function stripe<T>(method: "GET" | "POST" | "DELETE", path: string, params?: Record<string, string>, idempotencyKey?: string): Promise<T> {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  if (!key) throw new HttpError(503, "Online payment isn't set up yet.");
  const response = await fetch(`${apiBase()}/v1${path}`, {
    method,
    headers: {
      authorization: `Bearer ${key}`,
      "stripe-version": STRIPE_VERSION,
      ...(params ? { "content-type": "application/x-www-form-urlencoded" } : {}),
      // Stripe does a repeated request with the same key only once.
      ...(idempotencyKey ? { "idempotency-key": idempotencyKey } : {}),
    },
    body: params ? new URLSearchParams(params) : undefined,
    signal: AbortSignal.timeout(20_000),
  });
  const data = (await response.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!response.ok) {
    console.error(`[stripe] ${method} ${path} failed: ${response.status} ${data.error?.message ?? ""}`);
    throw new HttpError(502, data.error?.message ? `Stripe said: ${data.error.message}` : "Couldn't reach the payment service. Please try again in a moment.");
  }
  return data;
}

export interface CheckoutSession {
  id: string;
  url: string | null;
  mode?: "payment" | "subscription";
  /** Subscription mode: the subscription, its customer and its first invoice. */
  subscription?: string | null;
  customer?: string | null;
  invoice?: string | null;
  payment_intent?: string | null;
  status: "open" | "complete" | "expired";
  payment_status: "paid" | "unpaid" | "no_payment_required";
  amount_total: number | null;
  currency: string | null;
  client_reference_id: string | null;
}

/**
 * Opens a Stripe Checkout page for a waiting payment and saves its id.
 * `returnTo` is the page the payer comes back to; ?paid= or ?cancelled= is added.
 */
export async function openCheckout(
  payment: Pick<PaymentRow, "id" | "reference" | "child_id">,
  plan: Plan,
  cents: number,
  returnTo: string,
  email: string,
  subscription?: { fullCents: number; discountPercent: number },
  /** What a one-off payment is for, if not the plan's days (a limit reset). */
  itemName?: string
) {
  if (cents < MIN_CENTS) throw new HttpError(400, "That amount is too small to pay online. Use the PayNow transfer instead.");
  const join = returnTo.includes("?") ? "&" : "?";
  const days = billing().paidDays;
  const shared = {
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": "sgd",
    client_reference_id: payment.id,
    "metadata[payment_id]": payment.id,
    "metadata[reference]": payment.reference,
    ...(email ? { customer_email: email } : {}),
    success_url: `${returnTo}${join}paid=${payment.id}`,
    cancel_url: `${returnTo}${join}cancelled=${payment.id}`,
  };
  let params: Record<string, string>;
  if (subscription) {
    // Renews every `days` days at the full price, by card. A promo code only comes off the first payment.
    let coupon = "";
    if (subscription.discountPercent > 0) {
      coupon = (
        await stripe<{ id: string }>("POST", "/coupons", {
          percent_off: String(subscription.discountPercent),
          duration: "once",
          max_redemptions: "1",
          name: `${subscription.discountPercent}% off the first payment`,
        })
      ).id;
    }
    params = {
      ...shared,
      mode: "subscription",
      "payment_method_types[0]": "card",
      "line_items[0][price_data][unit_amount]": String(subscription.fullCents),
      "line_items[0][price_data][recurring][interval]": "day",
      "line_items[0][price_data][recurring][interval_count]": String(days),
      "line_items[0][price_data][product_data][name]": `${plan.name}, renews every ${days} days`,
      "subscription_data[metadata][payment_id]": payment.id,
      "subscription_data[metadata][child_id]": payment.child_id,
      "subscription_data[metadata][plan_id]": plan.id,
      "subscription_data[description]": `${plan.name} (${payment.reference})`,
      ...(coupon ? { "discounts[0][coupon]": coupon } : {}),
    };
  } else {
    params = {
      ...shared,
      mode: "payment",
      "payment_method_types[0]": "paynow",
      "payment_method_types[1]": "card",
      "line_items[0][price_data][unit_amount]": String(cents),
      "line_items[0][price_data][product_data][name]": itemName ?? `${plan.name}, ${days} days`,
      "payment_intent_data[description]": `${itemName ?? plan.name} (${payment.reference})`,
    };
  }
  const session = await stripe<CheckoutSession>("POST", "/checkout/sessions", params);
  if (!session.url) throw new HttpError(502, "Couldn't open the payment page. Please try again.");
  db().prepare("UPDATE payments SET stripe_session = ? WHERE id = ?").run(session.id, payment.id);
  // Either account may have been deleted while Stripe was answering, too late for stopCharges to see this page.
  const here = db().prepare("SELECT 1 FROM payments p JOIN users a ON a.id = p.parent_id JOIN users b ON b.id = p.child_id WHERE p.id = ?").get(payment.id);
  if (!here) {
    await stripe("POST", `/checkout/sessions/${encodeURIComponent(session.id)}/expire`);
    throw new HttpError(404, "Account not found.");
  }
  return session.url;
}

/**
 * Confirms a Stripe payment if the session shows it paid in full.
 * Safe to call more than once: only a payment still open changes.
 * A payment cancelled here (a newer choice, or the payer pressed Cancel)
 * is still confirmed if its checkout gets paid: the money was taken.
 * Returns the payment's status afterwards.
 */
export function fulfil(session: CheckoutSession): string {
  // The session names its payment (client_reference_id), and the payment names its session.
  const row = db()
    .prepare("SELECT * FROM payments WHERE id = ? AND stripe_session = ?")
    .get(session.client_reference_id ?? "", session.id) as PaymentRow | undefined;
  if (!row) return "unknown";
  if (row.status !== "waiting" && row.status !== "cancelled") return row.status;
  if (session.status === "expired") {
    if (row.status === "cancelled") return "cancelled";
    db().prepare("UPDATE payments SET status = 'cancelled', decided_at = ?, decided_by = 'Stripe' WHERE id = ? AND status = 'waiting'").run(Date.now(), row.id);
    return "cancelled";
  }
  const paidInFull =
    session.payment_status === "paid" &&
    session.currency === "sgd" &&
    session.amount_total === row.amount_cents;
  if (!paidInFull) return row.status;
  // If the webhook and the return check arrive together, only one adds the days. A failure leaves the payment open for Stripe's retry.
  try {
    settlePayment(row, "Stripe", () => {
      if (session.subscription) startSubscription(row, session);
    });
  } catch (error) {
    console.error(`[stripe] payment ${row.id} was paid but couldn't be confirmed:`, error instanceof Error ? error.message : error);
    throw error;
  }
  return "confirmed";
}

/* ---------- subscriptions ---------- */

export interface SubscriptionRow {
  id: string;
  payer_id: string;
  child_id: string;
  plan_id: string;
  customer: string;
  cents: number;
  status: string;
  cancel_at_period_end: number;
  current_period_end: number;
  created_at: number;
  updated_at: number;
}

/** The first payment of a subscription went through: remember the subscription, so renewals can find it. */
function startSubscription(row: PaymentRow, session: CheckoutSession) {
  const now = Date.now();
  const until = (db().prepare("SELECT paid_until FROM users WHERE id = ?").get(row.child_id) as { paid_until: number } | undefined)?.paid_until ?? now;
  // What each renewal charges: the full price, without a first-payment promo.
  const plan = getSetting<Plan[]>("plans").find((p) => p.id === row.plan_id);
  const full = priceCents(plan?.price ?? "") ?? row.amount_cents;
  db()
    .prepare(
      `INSERT INTO subscriptions (id, payer_id, child_id, plan_id, customer, cents, status, cancel_at_period_end, current_period_end, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'active', 0, ?, ?, ?) ON CONFLICT (id) DO NOTHING`
    )
    .run(session.subscription!, row.parent_id, row.child_id, row.plan_id, session.customer ?? "", full, until, now, now);
  db()
    .prepare("UPDATE payments SET stripe_subscription = ?, stripe_invoice = ?, kind = 'subscription' WHERE id = ?")
    .run(session.subscription!, session.invoice ?? "", row.id);
}

interface StripeInvoice {
  id: string;
  subscription: string | null;
  billing_reason: string | null;
  amount_paid: number;
  currency: string;
  payment_intent: string | null;
  subscription_details?: { metadata?: Record<string, string> } | null;
}

/**
 * A renewal was paid: record it as a payment of its own and add the days.
 * The first payment is handled by its Checkout, so only renewals count here,
 * and each invoice only once.
 */
export function renewalPaid(invoice: StripeInvoice) {
  if (invoice.billing_reason !== "subscription_cycle" || !invoice.subscription || invoice.currency !== "sgd") return "ignored";
  let sub = db().prepare("SELECT * FROM subscriptions WHERE id = ?").get(invoice.subscription) as SubscriptionRow | undefined;
  if (!sub) {
    // The first payment's webhook hasn't arrived yet: find it through the subscription's metadata.
    const first = db()
      .prepare("SELECT * FROM payments WHERE id = ?")
      .get(invoice.subscription_details?.metadata?.payment_id ?? "") as PaymentRow | undefined;
    if (!first) return "unknown";
    sub = { id: invoice.subscription, payer_id: first.parent_id, child_id: first.child_id, plan_id: first.plan_id } as SubscriptionRow;
  }
  const id = newId("pay");
  const conn = db();
  conn.exec("BEGIN IMMEDIATE");
  try {
    const now = Date.now();
    const added = conn
      .prepare(
        `INSERT INTO payments (id, parent_id, child_id, plan_id, amount, reference, status, method, kind, amount_cents, stripe_subscription, stripe_invoice, stripe_payment_intent, created_at, decided_at, decided_by)
         VALUES (?, ?, ?, ?, ?, ?, 'confirmed', 'stripe', 'subscription', ?, ?, ?, ?, ?, ?, 'Stripe renewal') ON CONFLICT DO NOTHING`
      )
      .run(id, sub.payer_id, sub.child_id, sub.plan_id, `${sgd(invoice.amount_paid)} (renewal)`, newReference(), invoice.amount_paid, invoice.subscription, invoice.id, invoice.payment_intent ?? "", now, now);
    if (added.changes > 0) addPaymentDays({ id, child_id: sub.child_id, plan_id: sub.plan_id });
    conn.exec("COMMIT");
    return added.changes > 0 ? "renewed" : "already";
  } catch (error) {
    conn.exec("ROLLBACK");
    console.error(`[stripe] renewal ${invoice.id} was paid but couldn't be recorded:`, error instanceof Error ? error.message : error);
    throw error;
  }
}

interface StripeSubscription {
  id: string;
  status: string;
  cancel_at_period_end: boolean;
  current_period_end: number;
  customer: string;
}

/** Keeps our copy of a subscription in step with Stripe. */
export function subscriptionChanged(sub: StripeSubscription) {
  db()
    .prepare("UPDATE subscriptions SET status = ?, cancel_at_period_end = ?, current_period_end = ?, updated_at = ? WHERE id = ?")
    .run(sub.status, sub.cancel_at_period_end ? 1 : 0, sub.current_period_end * 1000, Date.now(), sub.id);
}

/** Turns automatic renewal off (it ends after the period already paid for) or back on. */
export async function setRenewal(subscriptionId: string, on: boolean) {
  const sub = await stripe<StripeSubscription>("POST", `/subscriptions/${encodeURIComponent(subscriptionId)}`, { cancel_at_period_end: on ? "false" : "true" });
  subscriptionChanged(sub);
}

/** Ends a subscription now, with no more payments (after a refund, or when an account is deleted). */
export async function endSubscription(subscriptionId: string) {
  const path = `/subscriptions/${encodeURIComponent(subscriptionId)}`;
  const sub = await stripe<StripeSubscription>("DELETE", path).catch(async (error) => {
    // Stripe refuses to end one that has already ended, which is fine.
    const now = await stripe<StripeSubscription>("GET", path);
    if (now.status !== "canceled") throw error;
    return now;
  });
  subscriptionChanged(sub);
}

/**
 * Before an account goes: closes its open payment pages and ends every
 * subscription it pays for or is paid for by, so nothing more is charged.
 * Throws if Stripe can't be reached, so the account isn't deleted yet.
 */
export async function stopCharges(userId: string) {
  const done = new Set<string>();
  // Looked up again after every round, as a payment can be started or go through while Stripe is answering.
  for (;;) {
    // A Checkout page stays open for 24 hours, even after a newer choice cancelled the payment here.
    const pages = (
      db()
        .prepare(
          "SELECT stripe_session AS id FROM payments WHERE (parent_id = ? OR child_id = ?) AND stripe_session != '' AND (status = 'waiting' OR (status = 'cancelled' AND created_at > ?))"
        )
        .all(userId, userId, Date.now() - 86_400_000) as Array<{ id: string }>
    ).filter((p) => !done.has(p.id));
    for (const { id } of pages) {
      await closeCheckout(id);
      done.add(id);
    }
    const subs = (
      db()
        .prepare("SELECT id FROM subscriptions WHERE (payer_id = ? OR child_id = ?) AND status NOT IN ('canceled', 'incomplete_expired')")
        .all(userId, userId) as Array<{ id: string }>
    ).filter((s) => !done.has(s.id));
    for (const { id } of subs) {
      await endSubscription(id);
      done.add(id);
    }
    if (pages.length === 0 && subs.length === 0) return;
  }
}

/** Closes a Checkout page so it can't be paid. If it was paid already, that's recorded, with any subscription it started. */
async function closeCheckout(sessionId: string) {
  const path = `/checkout/sessions/${encodeURIComponent(sessionId)}`;
  try {
    await stripe("POST", `${path}/expire`);
  } catch (error) {
    const session = await stripe<CheckoutSession>("GET", path);
    // Still payable, so the account has to stay for now.
    if (session.status === "open") throw error;
    fulfil(session);
  }
}

/** A Stripe page where the payer can change their card or see their invoices. */
export async function cardPortal(customer: string, returnTo: string) {
  const portal = await stripe<{ url: string }>("POST", "/billing_portal/sessions", { customer, return_url: returnTo });
  return portal.url;
}

/** Asks Stripe how a payment's Checkout went, and confirms it if paid. */
export async function checkPayment(row: { id: string; status: string; stripe_session: string }) {
  if ((row.status !== "waiting" && row.status !== "cancelled") || !row.stripe_session) return row.status;
  const session = await stripe<CheckoutSession>("GET", `/checkout/sessions/${encodeURIComponent(row.stripe_session)}`);
  return fulfil(session);
}

/**
 * Refunds part or all of a paid Checkout to the way it was paid. Returns
 * Stripe's refund id. Stripe answers with an error if the payment method
 * can't be refunded this way; the admin then pays it back themselves.
 */
export async function refundStripePayment(row: Pick<PaymentRow, "id" | "stripe_session" | "stripe_payment_intent">, cents: number) {
  let intent = row.stripe_payment_intent;
  if (!intent && row.stripe_session) {
    const session = await stripe<CheckoutSession>("GET", `/checkout/sessions/${encodeURIComponent(row.stripe_session)}`);
    intent = session.payment_intent ?? "";
    // A subscription's first payment is paid through its first invoice.
    if (!intent && session.invoice) {
      intent = (await stripe<StripeInvoice>("GET", `/invoices/${encodeURIComponent(session.invoice)}`)).payment_intent ?? "";
    }
  }
  if (!intent) throw new HttpError(400, "Stripe has no payment for this to refund.");
  const refund = await stripe<{ id: string }>(
    "POST",
    "/refunds",
    { payment_intent: intent, amount: String(cents), "metadata[payment_id]": row.id },
    `refund-${row.id}`
  );
  return refund.id;
}

/** Checks a webhook's Stripe-Signature header against the raw body. */
export function verifySignature(rawBody: string, header: string | null, now = Date.now()) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!secret || !header) return false;
  const parts = header.split(",").map((p) => p.trim().split("="));
  const timestamp = Number(parts.find(([k]) => k === "t")?.[1]);
  if (!Number.isFinite(timestamp) || Math.abs(now / 1000 - timestamp) > SIGNATURE_TOLERANCE_S) return false;
  const expected = createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest();
  return parts
    .filter(([k]) => k === "v1")
    .some(([, sig]) => {
      const given = Buffer.from(sig ?? "", "hex");
      return given.length === expected.length && timingSafeEqual(given, expected);
    });
}

const SUBSCRIPTION_EVENTS = new Set(["customer.subscription.updated", "customer.subscription.deleted"]);

const CHECKOUT_EVENTS = new Set([
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "checkout.session.async_payment_failed",
  "checkout.session.expired",
]);

/** Handles one webhook delivery. Throws a 400 if it isn't really from Stripe. */
export function handleWebhook(rawBody: string, signature: string | null) {
  if (!verifySignature(rawBody, signature)) throw new HttpError(400, "Bad signature.");
  const event = JSON.parse(rawBody) as { type?: string; data?: { object?: CheckoutSession } };
  if (event.type === "invoice.paid") {
    renewalPaid(event.data?.object as unknown as StripeInvoice);
    return { received: true };
  }
  if (event.type && SUBSCRIPTION_EVENTS.has(event.type)) {
    subscriptionChanged(event.data?.object as unknown as StripeSubscription);
    return { received: true };
  }
  const session = event.data?.object;
  if (!event.type || !CHECKOUT_EVENTS.has(event.type) || !session?.id) return { received: true };
  // A failed bank payment ends that Checkout; the payer can start a new one.
  fulfil(event.type === "checkout.session.async_payment_failed" ? { ...session, status: "expired" } : session);
  return { received: true };
}
