"use client";

import Link from "next/link";
import { useState } from "react";
import { Button, Card, CardTitle, List, ListRow, Tag } from "@/components/ui/core";
import { Field, Textarea } from "@/components/ui/form";
import { Dialog } from "@/components/ui/overlay";
import { requestRefund } from "@/lib/api";
import { REFUND_POLICY, REFUND_SUMMARY, sgd } from "@/lib/refunds";
import type { RefundOffer } from "@/lib/types";

const STATUS: Record<string, { label: string; tone: "good" | "warn" | "neutral" | "info" }> = {
  requested: { label: "Refund asked for", tone: "info" },
  processing: { label: "Refund on its way", tone: "info" },
  refunded: { label: "Refunded", tone: "good" },
  declined: { label: "Refund declined", tone: "warn" },
};

function closes(at: number) {
  return new Date(at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

/** Recent payments on the Family and Plans pages, with a refund button while the policy allows one. */
export function RefundsCard({ offers, onChanged }: { offers: RefundOffer[]; onChanged: () => void }) {
  const [asking, setAsking] = useState<RefundOffer | null>(null);
  if (offers.length === 0) return null;
  return (
    <Card>
      <CardTitle
        description={
          <>
            {REFUND_SUMMARY}{" "}
            <Link href="/refunds" className="underline underline-offset-2 hover:text-ink">
              Refund policy
            </Link>
          </>
        }
      >
        Recent payments
      </CardTitle>
      <List>
        {offers.map((offer) => {
          const p = offer.payment;
          const refund = p.refund ? STATUS[p.refund.status] : null;
          return (
            <ListRow
              key={p.id}
              title={`${p.amount} · ${p.planName}${p.parentName === "themselves" ? "" : ` for ${p.childName}`}`}
              meta={
                p.refund
                  ? `${p.refund.amount} back${p.refund.note ? ` · ${p.refund.note}` : ""}`
                  : offer.eligible
                    ? `Paid ${p.decidedOn ?? p.createdOn} · ${offer.usedPercent}% used · refund ${offer.amount} until ${closes(offer.closesAt)}`
                    : `Paid ${p.decidedOn ?? p.createdOn} · ${offer.reason}`
              }
            >
              {refund ? (
                <Tag tone={refund.tone}>{refund.label}</Tag>
              ) : (
                offer.eligible && <Button onClick={() => setAsking(offer)}>Ask for a refund</Button>
              )}
            </ListRow>
          );
        })}
      </List>
      <AskRefundDialog offer={asking} onClose={() => setAsking(null)} onDone={onChanged} />
    </Card>
  );
}

function AskRefundDialog({ offer, onClose, onDone }: { offer: RefundOffer | null; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!offer) return;
    setBusy(true);
    try {
      await requestRefund(offer.payment.id, reason.trim());
      onDone();
      setReason("");
      onClose();
    } catch {
      /* ErrorToast shows the message */
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={offer !== null} onClose={onClose} title="Ask for a refund">
      {offer && (
        <div className="flex flex-col gap-4">
          <p className="text-[14px] text-muted">
            You&apos;ll get back <span className="text-ink">{offer.amount}</span>: the {offer.payment.amount} paid, less the{" "}
            {sgd(REFUND_POLICY.feeCents)} administrative fee. It goes back the way you paid. Once it&apos;s refunded, the{" "}
            {offer.payment.planName} days this payment added are taken off the account.
          </p>
          <Field label="Why? (optional)" hint="It helps us improve.">
            <Textarea rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button onClick={onClose} disabled={busy}>
              Keep the plan
            </Button>
            <Button variant="primary" onClick={() => void submit()} disabled={busy}>
              {busy ? "Sending…" : `Ask for ${offer.amount} back`}
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
