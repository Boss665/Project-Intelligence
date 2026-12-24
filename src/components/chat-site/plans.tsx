"use client";

import { PolicyLinks } from "@/components/billing/policy-links";
import { RefundsCard } from "@/components/billing/refunds";
import { SubscriptionsCard } from "@/components/billing/subscriptions";
import { ArrowUpRight, Check } from "lucide-react";
import { useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import { PaymentReturnNote, PaymentsClosedNote, PromoCard, studyLines, tierLine, usageLine } from "@/components/student/plans";
import { ResetsCard } from "@/components/student/resets";
import { Button, Card, CardTitle, ErrorNote, LoadingRows, Page, PageHeader, Tag } from "@/components/ui/core";
import { accessLabel } from "@/lib/access";
import { cancelOwnPayment, getMe, getMyBilling, getPlans, getTierSettings, keys, payForSelf, type MyBilling, type PayMethod } from "@/lib/api";
import { cn } from "@/lib/cn";
import { STUDY_URL, paymentsOpen } from "@/lib/config";
import { openChatsOf } from "@/lib/limits";
import { planIncludes } from "@/lib/products";
import type { CurrentUser, Payment, Plan } from "@/lib/types";

/**
 * The Chat site's Plans page. Chat members choose and pay for their own plan
 * (online through Stripe, or a PayNow transfer an admin confirms); students
 * see their plan, which a parent pays for on Study.
 */
export function ChatPlansScreen() {
  const { data: plans, error } = useSWR(keys.plans, getPlans);
  const { data: me } = useSWR(keys.me, getMe);
  const { data: tierSettings } = useSWR(keys.tiers, getTierSettings);
  const member = me?.role === "member";
  const { data: billing, mutate: refreshBilling } = useSWR(member ? keys.myBilling : null, getMyBilling);

  // Plans that cover the Chat site and have a price: free trials aren't sold.
  const forSale = plans?.filter((p) => p.price && planIncludes(p, "chat")) ?? [];
  const tierName = (id: string) => tierSettings?.tiers.find((t) => t.id === id)?.name ?? id;

  return (
    <Page>
      <PageHeader
        eyebrow="Account"
        title="Plans"
        description={
          !member
            ? "What each plan includes on the Chat site."
            : billing?.online
              ? "Subscribe to renew by card, or pay for one period at a time by PayNow or card. The time is added as soon as it goes through."
              : "Choose a plan and pay by PayNow. We add the time once we see your payment."
        }
      />

      {me && <AccessCard me={me} />}
      <PaymentsClosedNote />
      <PaymentReturnNote refresh={[keys.myBilling, keys.me]} />
      {member && billing?.waiting && <WaitingPayment payment={billing.waiting} billing={billing} />}

      {error && <ErrorNote>Couldn&apos;t load plans.</ErrorNote>}
      {!plans && !error && <LoadingRows count={3} />}
      {plans && forSale.length === 0 && <p className="text-muted">Plans don&apos;t have prices yet. Please check back soon.</p>}
      {plans && forSale.length > 0 && (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-4">
          {forSale.map((plan, i) => (
            <PlanCard
              key={plan.id}
              plan={plan}
              current={plan.id === me?.planId}
              features={[
                tierLine(plan, tierName),
                usageLine(plan, i > 0 ? forSale[0] : undefined),
                `Keeps ${openChatsOf(plan)} chats at once`,
                ...(planIncludes(plan, "study") ? ["Nightfall Study included", ...studyLines(plan)] : []),
              ]}
              me={me}
              billing={member ? billing : undefined}
            />
          ))}
        </div>
      )}

      {member && billing && <SubscriptionsCard subscriptions={billing.subscriptions} onChanged={() => void refreshBilling()} />}
      {member && billing && <RefundsCard offers={billing.refunds} onChanged={() => void refreshBilling()} />}
      {me && me.role !== "admin" && <ResetsCard />}
      {me && me.role !== "admin" && <PromoCard />}
      <PolicyLinks />
    </Page>
  );
}

function PlanCard({
  plan,
  current,
  features,
  me,
  billing,
}: {
  plan: Plan;
  current: boolean;
  features: string[];
  me?: CurrentUser;
  billing?: MyBilling;
}) {
  const { mutate } = useSWRConfig();
  const [busy, setBusy] = useState(false);

  async function choose(method: PayMethod) {
    setBusy(true);
    try {
      const started = await payForSelf(plan.id, method);
      if (started.checkoutUrl) {
        // Off to Stripe; the page comes back to /plans?paid=… when done.
        window.location.assign(started.checkoutUrl);
        return;
      }
      await Promise.all([mutate(keys.myBilling), mutate(keys.me)]);
      window.scrollTo({ top: 0, behavior: "smooth" });
      setBusy(false);
    } catch {
      /* ErrorToast shows the message */
      setBusy(false);
    }
  }
  const online = billing?.online ?? false;

  return (
    <Card className={cn(!current && "border-line-strong/70")}>
      <h2 className="font-display text-lg font-semibold">{plan.name}</h2>
      <p className="flex items-baseline gap-1.5">
        <span className="font-display text-[32px] font-semibold tabular-nums">{plan.price}</span>
        <span className="text-muted">{billing ? `per ${billing.paidDays} days` : "per month"}</span>
      </p>
      <ul className="flex flex-col gap-2.5">
        {features.map((f) => (
          <li key={f} className="flex items-start gap-2.5">
            <Check size={16} className="mt-0.5 shrink-0 text-silver" aria-hidden="true" />
            <span>{f}</span>
          </li>
        ))}
      </ul>
      <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
        {current && <Tag className="min-h-11 px-3.5">{me?.access.kind === "trial" ? "Your trial plan" : "Your current plan"}</Tag>}
        {billing && !paymentsOpen() && <Tag className="min-h-11 px-3.5">Payments unavailable</Tag>}
        {billing && paymentsOpen() && online && (
          <Button variant={current ? "ghost" : "primary"} onClick={() => choose("subscription")} disabled={busy}>
            {busy ? "One moment…" : "Subscribe (card)"}
          </Button>
        )}
        {billing && paymentsOpen() && (online || billing.manualPayNow) && (
          <Button
            variant={online || current ? "ghost" : "primary"}
            onClick={() => choose(online ? "stripe" : "paynow")}
            disabled={busy || (!online && billing.waiting?.planId === plan.id)}
          >
            {!online && billing.waiting?.planId === plan.id
              ? "Waiting for payment"
              : busy
                ? "One moment…"
                : online
                  ? `Pay for ${billing.paidDays} days`
                  : current && me?.access.kind === "paid"
                    ? "Renew"
                    : "Choose"}
          </Button>
        )}
        {billing && paymentsOpen() && online && billing.manualPayNow && (
          <Button variant="quiet" onClick={() => choose("paynow")} disabled={busy || billing.waiting?.planId === plan.id}>
            {billing.waiting?.planId === plan.id ? "Transfer waiting" : "PayNow transfer"}
          </Button>
        )}
      </div>
    </Card>
  );
}

/** Trial or paid status. Students are pointed to Study, where a parent pays. */
function AccessCard({ me }: { me: CurrentUser }) {
  if (me.role === "admin") {
    return (
      <Card>
        <CardTitle description="The admin account has every plan and AI tier, so you can try things before anyone else.">Admin</CardTitle>
      </Card>
    );
  }
  const ended = me.access.kind === "ended";
  const member = me.role === "member";
  return (
    <Card className={cn(ended && "border-warn-ink/40")}>
      <CardTitle
        description={
          member
            ? ended
              ? "Chat is paused until you choose a plan below."
              : me.access.kind === "trial"
                ? paymentsOpen()
                  ? "Enjoy everything on your plan. Choose a plan before the trial ends to keep going."
                  : "Enjoy everything on your plan during the test launch."
                : me.access.kind === "staff"
                  ? "You're testing Nightfall, so your plan isn't billed."
                  : "Thanks! Your plan is paid for. Choose it again below to add more time. If you change plan, the time left is converted by price."
            : "A parent chooses and pays for your plan on Nightfall Study."
        }
      >
        {ended ? "Your trial or plan has ended" : accessLabel(me.access)}
      </CardTitle>
      {!member && (
        <a href={`${STUDY_URL}/plans`} className="inline-flex w-fit items-center gap-1.5 text-[14px] font-medium underline underline-offset-4">
          Open Plans on Nightfall Study
          <ArrowUpRight size={14} aria-hidden="true" />
        </a>
      )}
    </Card>
  );
}

/** The PayNow details for a plan the member chose, until an admin confirms the payment. */
function WaitingPayment({ payment, billing }: { payment: Payment; billing: MyBilling }) {
  const { mutate } = useSWRConfig();
  const [busy, setBusy] = useState(false);
  const hasPayNow = billing.payNowNumber.trim() !== "";

  async function cancel() {
    setBusy(true);
    try {
      await cancelOwnPayment(payment.id);
      await mutate(keys.myBilling);
    } catch {
      /* ErrorToast shows the message */
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="border-accent/40">
      <CardTitle description={`Pay by PayNow with this reference so we can match it to you. ${billing.note}`.trim()}>
        Pay for {payment.planName}
      </CardTitle>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-[10px] border border-line bg-canvas p-3.5 text-[14px]">
        <dt className="text-muted">PayNow to</dt>
        <dd className="font-medium">
          {hasPayNow ? (
            <>
              {billing.payNowNumber}
              {billing.payNowName && <span className="text-muted"> ({billing.payNowName})</span>}
            </>
          ) : (
            <span className="text-warn-ink">Not set up yet. Please try again later.</span>
          )}
        </dd>
        <dt className="text-muted">Amount</dt>
        <dd className="font-medium tabular-nums">{payment.amount}</dd>
        <dt className="text-muted">Reference</dt>
        <dd className="font-mono font-medium">{payment.reference}</dd>
      </dl>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[14px] text-muted">
          Once we see it, you get {billing.paidDays} days of {payment.planName}.
        </p>
        <Button variant="quiet" onClick={cancel} disabled={busy}>
          {busy ? "Cancelling…" : "Cancel"}
        </Button>
      </div>
    </Card>
  );
}
