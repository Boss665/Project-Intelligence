/**
 * Online payments through Stripe Checkout: PayNow and cards, one 30-day
 * payment at a time (no subscriptions; Stripe's PayNow can't renew itself).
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
 * through fulfil(), which only acts on a payment still waiting.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import type { Plan } from "@/lib/types";
import { HttpError } from "./auth";
import { addPaidDays, billing, type PaymentRow } from "./billing";
import { db } from "./db";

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
async function stripe<T>(method: "GET" | "POST", path: string, params?: Record<string, string>, idempotencyKey?: string): Promise<T> {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  if (!key) throw new HttpError(503, "Online payment isn't set up yet.");
  const response = await fetch(`${apiBase()}/v1${path}`, {
    method,
    headers: {
      authorization: `Bearer ${key}`,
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

/** A price such as "S$12" or "S$4.50", in cents; null if it has no number. */
export function priceCents(price: string, discountPercent = 0) {
  const match = price.match(/(\d+(?:\.\d+)?)/);
  if (!match) return null;
  const off = Math.min(100, Math.max(0, discountPercent));
  return Math.round(Number(match[1]) * 100 * (1 - off / 100));
}

export interface CheckoutSession {
  id: string;
  url: string | null;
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
export async function openCheckout(payment: Pick<PaymentRow, "id" | "reference">, plan: Plan, cents: number, returnTo: string, email: string) {
  if (cents < MIN_CENTS) throw new HttpError(400, "That amount is too small to pay online. Use the PayNow transfer instead.");
  const join = returnTo.includes("?") ? "&" : "?";
  const session = await stripe<CheckoutSession>("POST", "/checkout/sessions", {
    mode: "payment",
    "payment_method_types[0]": "paynow",
    "payment_method_types[1]": "card",
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": "sgd",
    "line_items[0][price_data][unit_amount]": String(cents),
    "line_items[0][price_data][product_data][name]": `${plan.name}, ${billing().paidDays} days`,
    client_reference_id: payment.id,
    "metadata[payment_id]": payment.id,
    "metadata[reference]": payment.reference,
    "payment_intent_data[description]": `${plan.name} (${payment.reference})`,
    ...(email ? { customer_email: email } : {}),
    success_url: `${returnTo}${join}paid=${payment.id}`,
    cancel_url: `${returnTo}${join}cancelled=${payment.id}`,
  });
  if (!session.url) throw new HttpError(502, "Couldn't open the payment page. Please try again.");
  db().prepare("UPDATE payments SET stripe_session = ? WHERE id = ?").run(session.id, payment.id);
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
  // The update is the lock: if the webhook and the return check arrive together, only one adds the days.
  // It and the days go in one transaction, so a failure leaves the payment open for Stripe's retry.
  const conn = db();
  conn.exec("BEGIN IMMEDIATE");
  try {
    const claimed = conn
      .prepare("UPDATE payments SET status = 'confirmed', decided_at = ?, decided_by = 'Stripe' WHERE id = ? AND status IN ('waiting', 'cancelled')")
      .run(Date.now(), row.id);
    if (claimed.changes > 0) {
      addPaidDays(row.child_id, billing().paidDays, row.plan_id);
      if (row.promo_code_id) {
        conn.prepare("UPDATE promo_redemptions SET payment_id = ? WHERE code_id = ? AND user_id = ?").run(row.id, row.promo_code_id, row.child_id);
      }
    }
    conn.exec("COMMIT");
  } catch (error) {
    conn.exec("ROLLBACK");
    console.error(`[stripe] payment ${row.id} was paid but couldn't be confirmed:`, error instanceof Error ? error.message : error);
    throw error;
  }
  return "confirmed";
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
export async function refundCheckout(sessionId: string, cents: number, paymentId: string) {
  const session = await stripe<{ payment_intent: string | null }>("GET", `/checkout/sessions/${encodeURIComponent(sessionId)}`);
  if (!session.payment_intent) throw new HttpError(400, "Stripe has no payment for this checkout to refund.");
  const refund = await stripe<{ id: string }>(
    "POST",
    "/refunds",
    { payment_intent: session.payment_intent, amount: String(cents), "metadata[payment_id]": paymentId },
    `refund-${paymentId}`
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
  const session = event.data?.object;
  if (!event.type || !CHECKOUT_EVENTS.has(event.type) || !session?.id) return { received: true };
  // A failed bank payment ends that Checkout; the payer can start a new one.
  fulfil(event.type === "checkout.session.async_payment_failed" ? { ...session, status: "expired" } : session);
  return { received: true };
}
