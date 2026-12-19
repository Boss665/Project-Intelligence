"use client";

import { Check } from "lucide-react";
import { PolicyLinks } from "@/components/billing/policy-links";
import { useEffect, useState, type FormEvent } from "react";
import useSWR, { useSWRConfig } from "swr";
import { Button, Card, CardTitle, ErrorNote, LoadingRows, Page, PageHeader, StatusNote, Tag } from "@/components/ui/core";
import { Input } from "@/components/ui/form";
import { ResetsCard } from "@/components/student/resets";
import { accessLabel } from "@/lib/access";
import { applyPromoCode, checkPayment, getMe, getPlans, getTierSettings, keys } from "@/lib/api";
import { ACCESS_EMAIL, CHAT_NAME, comingSoonTiers, paymentsOpen, signupOpen } from "@/lib/config";
import { PEAK_HOURS, peakMultiplierOf } from "@/lib/limits";
import { planIncludes } from "@/lib/products";
import { cn } from "@/lib/cn";
import type { CurrentUser, Plan, PromoResult } from "@/lib/types";

/** "Lite AI" plus the plan's tiers that are coming soon: "Lite AI (Standard and Pro coming soon)". */
export function tierLine(plan: Plan, tierName: (id: string) => string) {
  const soon = comingSoonTiers();
  const now = plan.tiers.filter((t) => !soon.includes(t)).map(tierName);
  const later = plan.tiers.filter((t) => soon.includes(t)).map(tierName);
  const base = now.length ? `${now.join(", ")} AI` : "AI";
  return later.length ? `${base} (${later.join(" and ")} coming soon)` : base;
}

/** Shown on every Plans and Family page while payments are closed (the test launch). */
export function PaymentsClosedNote() {
  if (paymentsOpen()) return null;
  return (
    <Card className="border-accent/30">
      <CardTitle description={`Plans can't be bought during the test launch. Prices are shown so you know what's coming. Questions? Email ${ACCESS_EMAIL}.`}>
        Payments aren&apos;t available yet
      </CardTitle>
    </Card>
  );
}

/**
 * Shown when someone comes back from Stripe Checkout (?paid= or ?cancelled=
 * in the address). Asks the server to check the payment with Stripe, so the
 * time is added without waiting for the webhook, then refreshes `refresh`.
 */
export function PaymentReturnNote({ refresh }: { refresh: string[] }) {
  const { mutate } = useSWRConfig();
  const [state, setState] = useState<"none" | "checking" | "paid" | "pending" | "cancelled" | "failed">("none");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const paid = params.get("paid");
    const cancelled = params.get("cancelled");
    if (!paid && !cancelled) return;
    // Take the id out of the address, so a reload doesn't show the note again.
    window.history.replaceState(null, "", window.location.pathname);
    void (async () => {
      if (!paid) return setState("cancelled");
      setState("checking");
      try {
        const { status } = await checkPayment(paid);
        setState(status === "confirmed" ? "paid" : "pending");
      } catch {
        setState("failed");
      }
      refresh.forEach((key) => void mutate(key));
    })();
    // Runs once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (state === "none") return null;
  const text = {
    checking: ["Checking your payment…", "One moment while we confirm it with Stripe."],
    paid: ["Payment received. Thank you!", "What you paid for has been added to the account."],
    pending: ["Payment not confirmed yet", "If you paid, it can take a minute. Refresh this page shortly; nothing more to do."],
    cancelled: ["Payment cancelled", "Nothing was charged. Choose a plan again whenever you're ready."],
    failed: ["Couldn't check the payment", "If you paid, it will still be added shortly. Refresh this page in a minute."],
  }[state];
  return (
    <Card className={cn(state === "paid" ? "border-accent/40" : "border-line")}>
      <CardTitle description={text[1]}>{text[0]}</CardTitle>
    </Card>
  );
}

/** "3x the usage of Light", compared on the weekly limit with the cheapest plan. */
export function usageLine(plan: Plan, previous?: Plan) {
  const mine = plan.limits.weekly;
  const theirs = previous?.limits.weekly ?? 0;
  if (!mine) return "No weekly usage limit";
  if (!previous || !theirs) return plan.limits.fiveHour > 0 ? "Usage limits that reset every 5 hours, daily and weekly" : "Daily and weekly usage limits";
  const ratio = Math.round((mine / theirs) * 10) / 10;
  const usage = ratio === 1 ? `Same usage as ${previous.name}` : `${ratio}x the usage of ${previous.name}`;
  return plan.limits.fiveHour > 0 ? usage : `${usage}, with no 5-hour limit`;
}

/** What a plan includes of Practice, and whether peak hours count extra. */
export function studyLines(plan: Plan) {
  return [
    plan.practice === false ? "No topic drills" : "Topic drills from the question bank",
    plan.allPapers === false ? "L1 test papers" : "Every test paper, L1 to L3",
    peakMultiplierOf(plan) > 1 ? `Usage counts ${peakMultiplierOf(plan)}x on ${PEAK_HOURS.label}` : "No peak-hour rates",
  ];
}

export function PlansScreen() {
  const { data: plans, error } = useSWR(keys.plans, getPlans);
  const { data: me } = useSWR(keys.me, getMe);
  const { data: tierSettings } = useSWR(keys.tiers, getTierSettings);

  // Plans that cover Study and have a price: free trials aren't something a parent can buy.
  const paid = plans?.filter((p) => p.price && planIncludes(p, "study")) ?? [];
  const tierName = (id: string) => tierSettings?.tiers.find((t) => t.id === id)?.name ?? id;

  return (
    <Page>
      <PageHeader eyebrow="Account" title="Plans" description="A parent chooses and pays for your plan from their parent account." />

      {me && me.role === "student" && <AccessCard me={me} />}
      <PaymentsClosedNote />

      {error && <ErrorNote>Couldn&apos;t load plans.</ErrorNote>}
      {!plans && !error && <LoadingRows count={3} />}
      {plans && (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-4">
          {paid.map((plan, i) => {
            const current = plan.id === me?.planId;
            const features = [
              tierLine(plan, tierName),
              usageLine(plan, i > 0 ? paid[0] : undefined),
              "Study, Worksheets and Syllabus",
              plan.tutoring === false ? "No Tutoring" : "Step-by-step Tutoring",
              ...studyLines(plan),
              ...(planIncludes(plan, "chat") ? [`${CHAT_NAME} included`] : []),
            ];
            return (
              <Card key={plan.id} className={cn(!current && "border-line-strong/70")}>
                <h2 className="font-display text-lg font-semibold">{plan.name}</h2>
                <p className="flex items-baseline gap-1.5">
                  <span className="font-display text-[32px] font-semibold tabular-nums">{plan.price || "Price coming soon"}</span>
                  <span className="text-muted">per month</span>
                </p>
                <ul className="flex flex-col gap-2.5">
                  {features.map((f) => (
                    <li key={f} className="flex items-start gap-2.5">
                      <Check size={16} className="mt-0.5 shrink-0 text-silver" aria-hidden="true" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
                {current && (
                  <div className="mt-auto pt-1">
                    <Tag className="min-h-11 px-3.5">{me?.access.kind === "trial" ? "Your free trial plan" : "Your current plan"}</Tag>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      <ResetsCard />
      <PromoCard />
      <PolicyLinks />
    </Page>
  );
}

/** Trial or paid status, and the code a parent uses to link this account. */
function AccessCard({ me }: { me: CurrentUser }) {
  const ended = me.access.kind === "ended";
  return (
    <Card className={cn(ended && "border-warn-ink/40")}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <CardTitle
          description={
            ended
              ? "Your study tools are paused until a parent chooses a plan for you."
              : me.access.kind === "trial"
                ? paymentsOpen()
                  ? "Enjoy everything on your plan. A parent can choose a plan before the trial ends."
                  : "Enjoy everything on your plan during the test launch."
                : me.access.kind === "staff"
                  ? "You're testing Nightfall, so your plan isn't billed."
                  : "Thanks! Your plan is paid for."
          }
        >
          {ended ? "Your trial or plan has ended" : accessLabel(me.access)}
        </CardTitle>
      </div>
      {me.parentName ? (
        <p className="text-[14px] text-muted">
          Linked to <span className="text-ink">{me.parentName}</span>&apos;s parent account.
        </p>
      ) : (
        <div className="flex flex-col gap-2 rounded-[10px] border border-line bg-canvas p-3.5">
          <p className="text-[14px] text-muted">
            {signupOpen() ? (
              <>
                Ask a parent to sign up as a <span className="text-ink">Parent</span>, then tap Add a child and enter this code:
              </>
            ) : (
              <>
                Ask a parent to email {ACCESS_EMAIL} for a <span className="text-ink">Parent</span> account, then tap Add a child and enter this
                code:
              </>
            )}
          </p>
          <p className="font-mono text-2xl font-semibold tracking-[0.2em] text-ink">{me.linkCode}</p>
        </div>
      )}
    </Card>
  );
}

export function PromoCard() {
  const [code, setCode] = useState("");
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<PromoResult | null>(null);
  const [emptyNote, setEmptyNote] = useState(false);

  async function apply(event: FormEvent) {
    event.preventDefault();
    if (!code.trim()) {
      setEmptyNote(true);
      return;
    }
    setEmptyNote(false);
    setChecking(true);
    setResult(await applyPromoCode(code));
    setChecking(false);
  }

  return (
    <Card>
      <CardTitle description="Have a code? Enter it here and the discount goes on your next bill.">Promo code</CardTitle>
      <form onSubmit={apply} className="flex flex-wrap gap-3">
        <Input
          aria-label="Promo code"
          value={code}
          onChange={(e) => {
            setCode(e.target.value);
            setResult(null);
          }}
          placeholder="Enter code"
          className="w-auto flex-[1_1_220px] uppercase"
          autoComplete="off"
        />
        <Button type="submit" variant="primary" disabled={checking}>
          {checking ? "Checking…" : "Apply"}
        </Button>
      </form>
      {emptyNote && <StatusNote tone="bad">Enter a code first.</StatusNote>}
      {result && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-line bg-canvas py-1 pr-1 pl-3.5">
          <StatusNote tone={result.ok ? "good" : "bad"}>{result.message}</StatusNote>
          {result.ok && (
            <Button
              variant="quiet"
              onClick={() => {
                setResult(null);
                setCode("");
              }}
            >
              Remove
            </Button>
          )}
        </div>
      )}
    </Card>
  );
}
