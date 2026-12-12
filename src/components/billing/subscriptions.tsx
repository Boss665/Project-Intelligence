"use client";

import { useState } from "react";
import { Button, Card, CardTitle, List, ListRow, Tag } from "@/components/ui/core";
import { cardPortalUrl, setRenewal } from "@/lib/api";
import type { Subscription } from "@/lib/types";

/** Card subscriptions on the Family and Plans pages: when they renew, and turning renewal off or back on. */
export function SubscriptionsCard({ subscriptions, onChanged }: { subscriptions: Subscription[]; onChanged: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  if (subscriptions.length === 0) return null;

  async function run(id: string, action: () => Promise<unknown>) {
    setBusy(id);
    try {
      await action();
      onChanged();
    } catch {
      /* ErrorToast shows the message */
    } finally {
      setBusy(null);
    }
  }

  async function changeCard(id: string) {
    setBusy(id);
    try {
      window.location.assign((await cardPortalUrl(id)).url);
    } catch {
      setBusy(null);
    }
  }

  return (
    <Card>
      <CardTitle description="Renews by card until you turn it off. Turning it off keeps the plan until the end of the period already paid for.">
        Subscriptions
      </CardTitle>
      <List>
        {subscriptions.map((s) => (
          <ListRow
            key={s.id}
            title={`${s.planName}${s.childName && s.childName !== "Removed account" ? ` for ${s.childName}` : ""} · ${s.amount}`}
            meta={
              s.status === "card-problem"
                ? "The last renewal didn't go through. Stripe will try the card again; you can change it."
                : s.renews
                  ? `Renews on ${s.periodEnd}`
                  : `Ends on ${s.periodEnd}, no more charges`
            }
          >
            {s.status === "card-problem" && <Tag tone="warn">Card problem</Tag>}
            <Button variant="quiet" disabled={busy === s.id} onClick={() => void changeCard(s.id)}>
              Change card
            </Button>
            {s.renews ? (
              <Button disabled={busy === s.id} onClick={() => void run(s.id, () => setRenewal(s.id, false))}>
                Turn off renewal
              </Button>
            ) : (
              <Button variant="primary" disabled={busy === s.id} onClick={() => void run(s.id, () => setRenewal(s.id, true))}>
                Keep renewing
              </Button>
            )}
          </ListRow>
        ))}
      </List>
    </Card>
  );
}
