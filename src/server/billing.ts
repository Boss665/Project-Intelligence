/**
 * Free trials and payments.
 *
 * Each student or chat member gets one free trial (BillingSettings.trialDays,
 * on trialPlan for students and chatTrialPlan for chat members), starting
 * when an admin approves them or a parent creates their account. After it
 * ends the AI is locked until someone pays: a parent for a student (on the
 * Family page), a chat member for themselves (on the Chat site's Plans
 * page). They pay by PayNow with a reference code; an admin confirms it on
 * the Payments screen, which adds BillingSettings.paidDays. Admins and
 * parents aren't billed.
 */
import { randomInt } from "node:crypto";
import type { AccessInfo, BillingSettings, Payment, PaymentRefund, PaymentStatus, Plan, PlanId } from "@/lib/types";
import { sgd } from "@/lib/refunds";
import { CONTRIBUTOR_PLAN } from "@/lib/products";
import { HttpError, type UserRow } from "./auth";
import { db, getSetting, together } from "./db";
import { grantReset } from "./resets";
import { canonicalEmail } from "./signup-checks";
import { formatDate, formatDateTime } from "./time";

const DAY_MS = 86_400_000;

export const DEFAULT_BILLING: BillingSettings = {
  trialDays: 3,
  trialPlan: "trial",
  chatTrialPlan: "trial",
  paidDays: 30,
  payNowName: "",
  payNowNumber: "",
  note: "We confirm payments within one working day.",
  manualPayNow: true,
  resetPrice: "S$4",
};

export function billing(): BillingSettings {
  return { ...DEFAULT_BILLING, ...getSetting<Partial<BillingSettings>>("billing") };
}

/** Students and chat members are billed; admins and parents aren't. */
export function isBilled(role: string) {
  return role === "student" || role === "member";
}

/** Where a user stands: on a trial, paid up, ended, or not billed at all (staff, and testers on Contributor). */
export function accessOf(user: Pick<UserRow, "role" | "trial_ends_at" | "paid_until" | "plan_id">, now = Date.now()): AccessInfo {
  if (!isBilled(user.role) || user.plan_id === CONTRIBUTOR_PLAN) return { kind: "staff", until: null };
  if (user.paid_until > now) return { kind: "paid", until: user.paid_until };
  if (user.trial_ends_at > now) return { kind: "trial", until: user.trial_ends_at };
  return { kind: "ended", until: null };
}

/** Throws a friendly error if a student's trial or paid time has run out. */
export function checkAccess(user: UserRow) {
  if (user.role === "parent") throw new HttpError(403, "Parent accounts can't use the study tools. Sign in as your child instead.", "not-student");
  if (accessOf(user).kind !== "ended") return;
  if (user.role === "member") {
    throw new HttpError(402, user.paid_until ? "Your plan has ended. Renew it on the Plans page." : "Your free trial has ended. Choose a plan on the Plans page.", "no-access");
  }
  const message = user.trial_ends_at
    ? "Your free trial has ended. Ask a parent to choose a plan for you on their Family page."
    : "Your plan has ended. Ask a parent to renew it on their Family page.";
  throw new HttpError(402, message, "no-access");
}

/** Most free trials a parent can hand out over the account's life, matching the child limit. */
export const MAX_PARENT_TRIALS = 6;

/**
 * Starts a student's or chat member's free trial, once. Does nothing if they've
 * had one or have paid, if this email has had a trial before (even on a
 * deleted account), or if the parent who made the account has used up theirs.
 */
export function startTrial(userId: string, now = Date.now()) {
  const user = db()
    .prepare("SELECT email, parent_id, role, trial_ends_at, paid_until FROM users WHERE id = ?")
    .get(userId) as { email: string; parent_id: string; role: string; trial_ends_at: number; paid_until: number } | undefined;
  if (!user || (user.role !== "student" && user.role !== "member") || user.trial_ends_at !== 0 || user.paid_until !== 0) return;
  if (user.parent_id) {
    const given = db().prepare("SELECT COUNT(*) AS n FROM trial_grants WHERE parent_id = ?").get(user.parent_id) as { n: number };
    if (given.n >= MAX_PARENT_TRIALS) return;
  }
  // One trial per inbox: you+1@gmail.com is you@gmail.com. Children a parent adds keep their own
  // address, as siblings often share a +tagged inbox; parents have their own trial cap above.
  const trialKey = user.parent_id ? user.email : canonicalEmail(user.email);
  const grant = db().prepare("INSERT OR IGNORE INTO trial_grants (email, parent_id, granted_at) VALUES (?, ?, ?)").run(trialKey, user.parent_id, now);
  if (grant.changes === 0) return;
  const settings = billing();
  const ends = now + settings.trialDays * DAY_MS;
  const update = "UPDATE users SET trial_ends_at = ?, plan_id = ? WHERE id = ? AND role = ? AND trial_ends_at = 0 AND paid_until = 0";
  db().prepare(update).run(ends, settings.trialPlan, userId, "student");
  db().prepare(update).run(ends, settings.chatTrialPlan, userId, "member");
}

/** Paid time moved to another plan, worth the same money: 30 days at S$6 are about 8 at S$22. Unchanged if either plan has no price. */
function converted(ms: number, from: PlanId, to: PlanId) {
  const plans = getSetting<Plan[]>("plans");
  const [a, b] = [from, to].map((id) => priceCents(plans.find((p) => p.id === id)?.price ?? ""));
  return a && b ? Math.round((ms * a) / b) : ms;
}

/**
 * Adds paid days to a student or chat member, counting from whenever their
 * current access ends. On a change of plan, paid time still left is
 * converted by price, so a month of Plus doesn't upgrade a year of Light.
 */
export function addPaidDays(userId: string, days: number, planId?: PlanId, now = Date.now()) {
  const user = db().prepare("SELECT trial_ends_at, paid_until, plan_id FROM users WHERE id = ? AND role IN ('student', 'member')").get(userId) as
    | Pick<UserRow, "trial_ends_at" | "paid_until" | "plan_id">
    | undefined;
  if (!user) throw new HttpError(404, "Account not found.");
  const plan = planId ?? user.plan_id;
  const start = Math.max(now, user.trial_ends_at);
  const left = converted(Math.max(0, user.paid_until - start), user.plan_id, plan);
  db().prepare("UPDATE users SET paid_until = ?, plan_id = ? WHERE id = ?").run(start + left + days * DAY_MS, plan, userId);
}

/** Adds the days a payment bought, and notes the plan it replaced. */
export function addPaymentDays(payment: Pick<PaymentRow, "id" | "child_id" | "plan_id">) {
  db()
    .prepare("UPDATE payments SET plan_before = COALESCE((SELECT plan_id FROM users WHERE id = child_id), '') WHERE id = ?")
    .run(payment.id);
  addPaidDays(payment.child_id, billing().paidDays, payment.plan_id);
}

/** Takes back the days a refunded payment added, and the plan with them. */
export function takeBackDays(payment: PaymentRow, now = Date.now()) {
  const user = db().prepare("SELECT trial_ends_at, paid_until, plan_id FROM users WHERE id = ?").get(payment.child_id) as
    | Pick<UserRow, "trial_ends_at" | "paid_until" | "plan_id">
    | undefined;
  if (!user) return;
  // If the admin has changed the plan since, theirs stays.
  const plan = payment.plan_before && user.plan_id === payment.plan_id ? payment.plan_before : user.plan_id;
  const start = Math.max(now, user.trial_ends_at);
  const left = Math.max(0, user.paid_until - billing().paidDays * DAY_MS - start);
  db().prepare("UPDATE users SET paid_until = ?, plan_id = ? WHERE id = ?").run(start + converted(left, user.plan_id, plan), plan, payment.child_id);
}

/**
 * Confirms a payment and gives what it bought: days on the plan, or a limit
 * reset. All or nothing, and only once however often it's called. `also`
 * runs in the same transaction, after the days are added.
 */
export function settlePayment(payment: PaymentRow, decidedBy: string, also?: () => void) {
  together(() => {
    const claimed = db()
      .prepare("UPDATE payments SET status = 'confirmed', decided_at = ?, decided_by = ? WHERE id = ? AND status IN ('waiting', 'cancelled')")
      .run(Date.now(), decidedBy, payment.id);
    if (claimed.changes === 0) return;
    // A limit reset adds no days: the child gets a full reset to use within 7 days.
    if (payment.kind === "reset") grantReset(payment.child_id, "full", "payment", payment.id);
    else addPaymentDays(payment);
    also?.();
    if (payment.promo_code_id) {
      db().prepare("UPDATE promo_redemptions SET payment_id = ? WHERE code_id = ? AND user_id = ?").run(payment.id, payment.promo_code_id, payment.child_id);
    }
  });
}

/* ---------- link codes ---------- */

// No 0/O or 1/I, so codes are easy to read out and type.
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function randomCode(length: number) {
  return Array.from({ length }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join("");
}

/** The student's parent link code, made the first time it's needed. */
export function linkCodeFor(user: UserRow) {
  if (user.role !== "student") return "";
  if (user.link_code) return user.link_code;
  for (;;) {
    const code = randomCode(6);
    if (!db().prepare("SELECT 1 FROM users WHERE link_code = ?").get(code)) {
      db().prepare("UPDATE users SET link_code = ? WHERE id = ?").run(code, user.id);
      return code;
    }
  }
}

/* ---------- payments ---------- */

export interface PaymentRow {
  id: string;
  parent_id: string;
  child_id: string;
  plan_id: PlanId;
  amount: string;
  reference: string;
  /** The promo code taken off this payment, or "". */
  promo_code_id: string;
  status: PaymentStatus;
  method: string;
  stripe_session: string;
  amount_cents: number;
  created_at: number;
  decided_at: number | null;
  decided_by: string;
  refund_status: string;
  refund_cents: number;
  refund_used_percent: number;
  refund_reason: string;
  refund_note: string;
  refund_requested_at: number | null;
  refund_decided_at: number | null;
  /** "once", "subscription", or "reset" (a full limit reset, which adds no days). */
  kind: string;
  stripe_subscription: string;
  stripe_invoice: string;
  stripe_payment_intent: string;
  /** The plan the account was on before this payment; "" on payments from before this was kept. */
  plan_before: string;
}

const PAYMENT_SELECT = `
  SELECT p.*, c.name AS child_name, par.name AS parent_name, par.email AS parent_email
  FROM payments p
  LEFT JOIN users c ON c.id = p.child_id
  LEFT JOIN users par ON par.id = p.parent_id`;

type JoinedPayment = PaymentRow & { child_name: string | null; parent_name: string | null; parent_email: string | null };

/** Names of plans that were replaced (Dec 2026), for payments made on them. */
const RETIRED_PLANS: Record<string, string> = {
  basic: "Study Basic",
  pro: "Study Pro",
  max: "Study Max",
  max5: "Max (x5)",
  chat: "Chat",
  chatpro: "Chat Pro",
  unified: "Unified",
};

function toPayment(row: JoinedPayment): Payment {
  const plan = getSetting<Plan[]>("plans").find((p) => p.id === row.plan_id);
  return {
    id: row.id,
    reference: row.reference,
    childId: row.child_id,
    childName: row.child_name ?? "Removed account",
    // A chat member pays for themselves: the payer is the same account.
    parentName: row.parent_id === row.child_id ? "themselves" : (row.parent_name ?? "Removed parent"),
    parentEmail: row.parent_email ?? "",
    planId: row.plan_id,
    planName: row.kind === "reset" ? "Full limit reset" : (plan?.name ?? RETIRED_PLANS[row.plan_id] ?? row.plan_id),
    amount: row.amount,
    status: row.status,
    method: row.method === "stripe" ? "stripe" : "paynow",
    subscription: row.kind === "subscription",
    createdOn: formatDateTime(row.created_at),
    decidedOn: row.decided_at ? formatDate(row.decided_at) : null,
    refund: row.refund_status
      ? {
          status: row.refund_status as PaymentRefund["status"],
          amount: sgd(row.refund_cents),
          usedPercent: row.refund_used_percent,
          reason: row.refund_reason,
          note: row.refund_note,
          requestedOn: row.refund_requested_at ? formatDateTime(row.refund_requested_at) : null,
          decidedOn: row.refund_decided_at ? formatDate(row.refund_decided_at) : null,
        }
      : null,
  };
}

export function listPayments(where: string, ...args: Array<string | number>): Payment[] {
  return (db().prepare(`${PAYMENT_SELECT} WHERE ${where} ORDER BY p.created_at DESC`).all(...args) as unknown as JoinedPayment[]).map(toPayment);
}

/** A price such as "S$12" or "S$4.50", in cents; null if it has no number. */
export function priceCents(price: string, discountPercent = 0) {
  const match = price.match(/(\d+(?:\.\d+)?)/);
  if (!match) return null;
  const off = Math.min(100, Math.max(0, discountPercent));
  return Math.round(Number(match[1]) * 100 * (1 - off / 100));
}

/**
 * A price like "S$5" with a discount taken off, e.g. "S$4.50". Returns the
 * price unchanged if it has no number in it.
 */
export function discounted(price: string, percent: number) {
  const match = price.match(/^(.*?)(\d+(?:\.\d+)?)(.*)$/);
  if (!match || percent <= 0) return price;
  const value = Math.max(0, Number(match[2]) * (1 - Math.min(100, percent) / 100));
  const shown = Number.isInteger(value) ? String(value) : value.toFixed(2);
  return `${match[1]}${shown}${match[3]}`;
}

/** The student's promo code that hasn't been used on a confirmed payment yet, if any. */
export function unusedPromo(childId: string) {
  return db()
    .prepare(
      "SELECT c.id, c.code, c.discount_percent FROM promo_redemptions r JOIN promo_codes c ON c.id = r.code_id WHERE r.user_id = ? AND r.payment_id = '' ORDER BY r.redeemed_at LIMIT 1"
    )
    .get(childId) as { id: string; code: string; discount_percent: number } | undefined;
}

export function newReference() {
  for (;;) {
    const ref = `NS-${randomCode(6)}`;
    if (!db().prepare("SELECT 1 FROM payments WHERE reference = ?").get(ref)) return ref;
  }
}
