"use client";

import { PolicyLinks } from "@/components/billing/policy-links";
import { RefundsCard } from "@/components/billing/refunds";
import { SubscriptionsCard } from "@/components/billing/subscriptions";
import { LogOut, Plus } from "lucide-react";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import useSWR, { useSWRConfig } from "swr";
import { Brand } from "@/components/brand";
import { DeleteAccountDialog } from "@/components/delete-account";
import { TwoFactorDialog } from "@/components/two-factor";
import {
  Button,
  Card,
  CardTitle,
  EmptyState,
  ErrorNote,
  LoadingRows,
  Page,
  PageHeader,
  ProgressBar,
  StatusNote,
  Tag,
} from "@/components/ui/core";
import { Field, Input, Segmented } from "@/components/ui/form";
import { LevelPicker } from "@/components/ui/level-picker";
import { Dialog } from "@/components/ui/overlay";
import { accessLabel, accessTone, formatDay } from "@/lib/access";
import { addChild, buyChildReset, cancelPayment, getFamily, getMe, getPlans, go, keys, linkChild, requestPayment, signOut, type PayMethod } from "@/lib/api";
import { PaymentReturnNote, PaymentsClosedNote } from "@/components/student/plans";
import { paymentsOpen } from "@/lib/config";
import { planIncludes } from "@/lib/products";
import { formatReset } from "@/lib/limits";
import type { BillingSettings, FamilyChild, Payment, Plan } from "@/lib/types";

/** Shows the Family page only to parents; everyone else goes back to the app. */
export function ParentGate({ children }: { children: ReactNode }) {
  const { data: me } = useSWR(keys.me, getMe);
  const allowed = me?.role === "parent";
  useEffect(() => {
    if (me && !allowed) go(me.role === "admin" ? "/admin" : "/");
  }, [me, allowed]);
  if (!allowed) return <p className="p-8 text-muted">Checking your account…</p>;
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex items-center justify-between gap-3 border-b border-line bg-panel px-5 py-2">
        <Brand tag="Parent" />
        <div className="flex items-center gap-2">
          <span className="hidden text-sm text-muted sm:inline">{me.name}</span>
          <button
            type="button"
            aria-label="Sign out"
            title="Sign out"
            onClick={signOut}
            className="flex size-11 items-center justify-center rounded-[10px] text-muted hover:bg-hover hover:text-ink"
          >
            <LogOut size={18} aria-hidden="true" />
          </button>
        </div>
      </header>
      <main className="flex min-w-0 flex-1 flex-col">{children}</main>
    </div>
  );
}

export function FamilyScreen() {
  const { data, error, isLoading, mutate: refreshFamily } = useSWR(keys.family, getFamily);
  const { data: plans } = useSWR(keys.plans, getPlans);
  const [adding, setAdding] = useState(false);
  const [paying, setPaying] = useState<{ child: FamilyChild; payment?: Payment } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [securing, setSecuring] = useState(false);
  const { data: me } = useSWR(keys.me, getMe);

  return (
    <Page>
      <PageHeader eyebrow="Family"
        title="Family"
        description="Add your children, follow their trial and usage, and choose their plans."
        actions={
          <Button variant="primary" onClick={() => setAdding(true)}>
            <Plus size={16} aria-hidden="true" />
            Add a child
          </Button>
        }
      />

      <PaymentsClosedNote />
      <PaymentReturnNote refresh={[keys.family]} />
      {error && <ErrorNote>Couldn&apos;t load your family.</ErrorNote>}
      {isLoading && <LoadingRows count={2} />}
      {data && data.children.length === 0 && (
        <EmptyState>
          No children yet. Tap <span className="text-ink">Add a child</span> to make their login or link the account they already
          have. Each child starts with a {data.billing.trialDays}-day free trial.
        </EmptyState>
      )}
      {data?.children.map((child) => (
        <ChildCard
          key={child.id}
          child={child}
          plans={plans ?? []}
          onChoosePlan={() => setPaying({ child })}
          onShowPayment={(payment) => setPaying({ child, payment })}
          resetPrice={data?.online ? (data.billing.resetPrice ?? "") : ""}
        />
      ))}

      {data && <SubscriptionsCard subscriptions={data.subscriptions} onChanged={() => void refreshFamily()} />}
      {data && <RefundsCard offers={data.refunds} onChanged={() => void refreshFamily()} />}
      {data && paymentsOpen() && <HowPaymentWorks billing={data.billing} online={data.online} />}

      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="quiet" onClick={() => setSecuring(true)} className="text-muted">
          Two-step sign-in: {me?.twoFactor ? "on" : "off"}
        </Button>
        <Button variant="quiet" onClick={() => setDeleting(true)} className="text-muted">
          Delete my parent account
        </Button>
      </div>
      <TwoFactorDialog open={securing} onClose={() => setSecuring(false)} />
      <DeleteAccountDialog open={deleting} onClose={() => setDeleting(false)} role="parent" />

      <AddChildDialog open={adding} onClose={() => setAdding(false)} />
      {data && (
        <PlanDialog
          open={paying !== null}
          onClose={() => setPaying(null)}
          child={paying?.child ?? null}
          existing={paying?.payment}
          plans={plans ?? []}
          billing={data.billing}
          online={data.online}
        />
      )}
    </Page>
  );
}

function ChildCard({
  child,
  plans,
  onChoosePlan,
  onShowPayment,
  resetPrice,
}: {
  child: FamilyChild;
  plans: Plan[];
  onChoosePlan: () => void;
  onShowPayment: (payment: Payment) => void;
  /** The price of a full reset when they're on sale online; "" otherwise. */
  resetPrice: string;
}) {
  const { mutate } = useSWRConfig();
  const [busy, setBusy] = useState(false);
  const [buyingReset, setBuyingReset] = useState(false);

  async function buyReset() {
    setBuyingReset(true);
    try {
      const started = await buyChildReset(child.id);
      if (started.checkoutUrl) window.location.assign(started.checkoutUrl);
    } catch {
      setBuyingReset(false); // ErrorToast shows the reason
    }
  }
  const plan = plans.find((p) => p.id === child.planId);
  const waiting = child.waitingPayment;
  const ended = child.access.kind === "ended";

  async function cancel() {
    if (!waiting) return;
    setBusy(true);
    try {
      await cancelPayment(waiting.id);
      await mutate(keys.family);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="font-display text-lg font-semibold">{child.name}</h2>
          <p className="text-[14px] break-all text-muted">
            {child.level || "Level not set"} · signs in as {child.email}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {plan && <Tag>{plan.name} plan</Tag>}
          {child.status === "suspended" ? (
            <Tag tone="warn">Paused by admin</Tag>
          ) : (
            <Tag tone={accessTone(child.access)}>{ended ? "Needs a plan" : accessLabel(child.access)}</Tag>
          )}
        </div>
      </div>

      {child.status === "waiting" && (
        <p className="text-[14px] text-muted">This account is still waiting for an admin to approve it. The free trial starts once it&apos;s approved.</p>
      )}

      {child.status !== "waiting" && (
        <div className="grid gap-3 sm:grid-cols-3">
          {child.windows
            .filter((w) => w.limit > 0)
            .map((w) => {
              const pct = (w.used / w.limit) * 100;
              return (
                <div key={w.window} className="flex flex-col gap-1">
                  <div className="flex justify-between gap-2 text-[13px] text-muted">
                    <span>{w.label}</span>
                    <span className="tabular-nums">
                      {w.used >= w.limit && w.resetsAt ? `Resets ${formatReset(w.resetsAt)}` : `${Math.min(100, Math.round(pct))}% used`}
                    </span>
                  </div>
                  <ProgressBar value={pct} label={`${child.name}'s ${w.label} usage`} />
                </div>
              );
            })}
        </div>
      )}

      {child.status === "active" && child.resettable && (resetPrice && paymentsOpen() ? true : child.fullResets > 0) && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
          <p className="max-w-[60ch] text-[14px] text-muted">
            A full reset clears {child.name}&apos;s 5-hour, daily and weekly limits when they use it, within 7 days of getting it.
            {child.fullResets > 0 && <span className="text-ink"> They have {child.fullResets} unused.</span>}
          </p>
          {resetPrice && paymentsOpen() && (
            <Button onClick={() => void buyReset()} disabled={buyingReset}>
              {buyingReset ? "Opening…" : `Buy a full reset · ${resetPrice}`}
            </Button>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
        {waiting ? (
          <>
            <p className="text-[14px]">
              <span className="text-muted">Waiting for us to confirm </span>
              {waiting.amount} for {waiting.planName}
              <span className="text-muted"> · ref </span>
              <span className="font-mono">{waiting.reference}</span>
            </p>
            <div className="flex gap-2">
              <Button variant="quiet" onClick={cancel} disabled={busy}>
                Cancel
              </Button>
              <Button onClick={() => onShowPayment(waiting)}>Payment details</Button>
            </div>
          </>
        ) : (
          <>
            <p className="text-[14px] text-muted">
              {!paymentsOpen()
                ? "Payments aren't available yet during the test launch."
                : child.access.kind === "paid" && child.access.until
                ? `Paying again adds more time after ${formatDay(child.access.until)}. If you change plan, the time left is converted by price.`
                : child.access.kind === "trial"
                  ? "Choose a plan any time; paid time starts when the trial ends."
                  : "The study tools are locked until a plan is paid for."}
            </p>
            {paymentsOpen() ? (
              <Button variant={ended ? "primary" : "ghost"} onClick={onChoosePlan} disabled={child.status !== "active"}>
                {child.access.kind === "paid" ? "Renew or change plan" : "Choose a plan"}
              </Button>
            ) : (
              <Button variant="ghost" disabled>
                Payments unavailable
              </Button>
            )}
          </>
        )}
      </div>
    </Card>
  );
}

function HowPaymentWorks({ billing, online }: { billing: BillingSettings; online: boolean }) {
  if (online) {
    return (
      <Card>
        <CardTitle description="Pay online by PayNow or card, through Stripe.">How paying works</CardTitle>
        <ol className="flex list-decimal flex-col gap-2 pl-5 text-[14px] text-muted marker:text-silver">
          <li>Tap Choose a plan on a child&apos;s card and pick a plan.</li>
          <li>
            Subscribe to renew by card every {billing.paidDays} days, or pay for {billing.paidDays} days at a time by PayNow (scan the QR code
            with your bank app) or card. Both are on the secure Stripe page.
          </li>
          <li>
            {billing.paidDays} days are added to your child&apos;s account as soon as the payment goes through. A subscription renews until you
            turn it off under Subscriptions; a one-off payment never renews.
          </li>
        </ol>
        <PolicyLinks />
      </Card>
    );
  }
  return (
    <Card>
      <CardTitle description="Payments are by PayNow transfer for now.">How paying works</CardTitle>
      <ol className="flex list-decimal flex-col gap-2 pl-5 text-[14px] text-muted marker:text-silver">
        <li>Tap Choose a plan on a child&apos;s card and pick a plan.</li>
        <li>Pay the amount by PayNow and put the reference code in the PayNow reference.</li>
        <li>
          We check the payment and add {billing.paidDays} days to your child&apos;s account. {billing.note}
        </li>
      </ol>
      <PolicyLinks />
    </Card>
  );
}

/* ---------- choosing a plan and paying ---------- */

function PlanDialog({
  open,
  onClose,
  child,
  existing,
  plans,
  billing,
  online,
}: {
  open: boolean;
  onClose: () => void;
  child: FamilyChild | null;
  existing?: Payment;
  plans: Plan[];
  billing: BillingSettings;
  online: boolean;
}) {
  return (
    <Dialog open={open} onClose={onClose} title={child ? `Plan for ${child.name}` : "Plan"}>
      {open && child && (
        <PlanForm
          key={`${child.id}-${existing?.id ?? "new"}`}
          child={child}
          existing={existing}
          plans={plans}
          billing={billing}
          online={online}
          onDone={onClose}
        />
      )}
    </Dialog>
  );
}

function PlanForm({
  child,
  existing,
  plans,
  billing,
  online,
  onDone,
}: {
  child: FamilyChild;
  existing?: Payment;
  plans: Plan[];
  billing: BillingSettings;
  online: boolean;
  onDone: () => void;
}) {
  const { mutate } = useSWRConfig();
  // Plans that cover Study, with a price (free trials have none).
  const priced = plans.filter((p) => p.price && planIncludes(p, "study"));
  const [planId, setPlanId] = useState(priced.find((p) => p.id === child.planId)?.id ?? priced[0]?.id ?? "");
  const [payment, setPayment] = useState<Payment | null>(existing ?? null);
  const [busy, setBusy] = useState(false);

  async function next(method: PayMethod) {
    setBusy(true);
    try {
      const started = await requestPayment(child.id, planId, method);
      if (started.checkoutUrl) {
        // Off to Stripe; the page comes back to /family?paid=… when done.
        window.location.assign(started.checkoutUrl);
        return;
      }
      await mutate(keys.family);
      // Fully covered by a promo code: already confirmed, nothing to pay.
      if (started.status === "confirmed") onDone();
      else setPayment(started);
      setBusy(false);
    } catch {
      /* ErrorToast shows the message */
      setBusy(false);
    }
  }

  if (payment) {
    const hasPayNow = billing.payNowNumber.trim() !== "";
    return (
      <>
        <p className="text-[14px] text-muted">
          Pay {payment.amount} for {payment.planName} by PayNow, with this reference so we can match it to {child.name}.
        </p>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-[10px] border border-line bg-canvas p-3.5 text-[14px]">
          <dt className="text-muted">PayNow to</dt>
          <dd className="font-medium">
            {hasPayNow ? (
              <>
                {billing.payNowNumber}
                {billing.payNowName && <span className="text-muted"> ({billing.payNowName})</span>}
              </>
            ) : (
              <span className="text-warn-ink">Not set up yet. Please contact the admin.</span>
            )}
          </dd>
          <dt className="text-muted">Amount</dt>
          <dd className="font-medium tabular-nums">{payment.amount}</dd>
          <dt className="text-muted">Reference</dt>
          <dd className="font-mono font-medium">{payment.reference}</dd>
        </dl>
        <p className="text-[14px] text-muted">
          Once we see the payment, {child.name} gets {billing.paidDays} days of {payment.planName}. {billing.note}
        </p>
        <div className="flex justify-end">
          <Button variant="primary" onClick={onDone}>
            Done
          </Button>
        </div>
      </>
    );
  }

  return (
    <>
      {priced.length === 0 ? (
        <p className="text-[14px] text-muted">Plans don&apos;t have prices yet. Please check back soon.</p>
      ) : (
        <div role="radiogroup" aria-label="Plan" className="flex flex-col gap-2">
          {priced.map((p) => {
            const on = p.id === planId;
            return (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setPlanId(p.id)}
                className={`flex min-h-14 items-center justify-between gap-3 rounded-[10px] border px-3.5 text-left transition-colors duration-150 ${
                  on ? "border-line-focus bg-selected" : "border-line hover:border-silver-dim"
                }`}
              >
                <span className="font-medium">{p.name}</span>
                <span className="tabular-nums">
                  {p.price}
                  <span className="text-[13px] text-muted"> / {billing.paidDays} days</span>
                </span>
              </button>
            );
          })}
        </div>
      )}
      {online && (
        <p className="text-[13px] text-muted">
          Subscribe to renew by card every {billing.paidDays} days until you turn it off, or pay for {billing.paidDays} days at a time by PayNow
          or card.
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        {billing.manualPayNow && (
          <Button variant="quiet" onClick={() => next("paynow")} disabled={busy || !planId}>
            {busy ? "One moment…" : online ? "PayNow transfer instead" : "Get payment details"}
          </Button>
        )}
        {online && (
          <Button onClick={() => next("stripe")} disabled={busy || !planId}>
            {busy ? "One moment…" : `Pay for ${billing.paidDays} days`}
          </Button>
        )}
        {online && (
          <Button variant="primary" onClick={() => next("subscription")} disabled={busy || !planId}>
            {busy ? "One moment…" : "Subscribe (card)"}
          </Button>
        )}
        {!online && !billing.manualPayNow && <p className="text-[14px] text-muted">Payments aren&apos;t set up yet. Please check back soon.</p>}
      </div>
    </>
  );
}

/* ---------- adding a child ---------- */

function AddChildDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title="Add a child">
      {open && <AddChildForm onDone={onClose} />}
    </Dialog>
  );
}

function AddChildForm({ onDone }: { onDone: () => void }) {
  const { mutate } = useSWRConfig();
  const [how, setHow] = useState<"new" | "link">("new");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [level, setLevel] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (how === "new" && !level) {
      setProblem("Pick your child's school level.");
      return;
    }
    setBusy(true);
    setProblem("");
    try {
      if (how === "new") await addChild({ name, email, password, level });
      else await linkChild(code);
      await mutate(keys.family);
      onDone();
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Couldn't add your child. Try again.");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Segmented
        label="How"
        hideLabel
        options={[
          { value: "new", label: "Make a new login" },
          { value: "link", label: "They have an account" },
        ]}
        value={how}
        onChange={(v) => {
          setHow(v);
          setProblem("");
        }}
      />
      {how === "new" ? (
        <>
          <Field label="Child's name">
            <Input required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="Email they'll sign in with" hint="Must be different from your own sign-in email.">
            <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <Field label="Password for them" hint="At least 8 characters">
            <Input type="password" autoComplete="new-password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
          <LevelPicker label="School level" value={level} onChange={setLevel} />
        </>
      ) : (
        <Field label="Link code" hint="Your child finds it on their Plans page.">
          <Input
            required
            value={code}
            maxLength={10}
            autoComplete="off"
            placeholder="e.g. K7Q2MX"
            className="font-mono uppercase"
            onChange={(e) => setCode(e.target.value)}
          />
        </Field>
      )}
      {problem && <StatusNote tone="bad">{problem}</StatusNote>}
      <div className="flex justify-end">
        <Button type="submit" variant="primary" disabled={busy}>
          {busy ? "Adding…" : how === "new" ? "Add and start trial" : "Link account"}
        </Button>
      </div>
    </form>
  );
}
