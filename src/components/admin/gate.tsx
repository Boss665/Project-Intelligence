"use client";

import { useState, type ReactNode } from "react";
import useSWR from "swr";
import { TwoFactorDialog } from "@/components/two-factor";
import { Button, Card } from "@/components/ui/core";
import { getMe, keys, signOut } from "@/lib/api";
import { STUDY_URL } from "@/lib/config";

/**
 * Shows the admin panel only to admins. This is for tidiness: the server
 * checks every admin request itself, so hiding the screens isn't the lock.
 * Anyone else gets a note, not a redirect: the admin host sends "/" back to
 * /admin, so a redirect would go round in circles.
 */
export function AdminGate({ children }: { children: ReactNode }) {
  const { data: me } = useSWR(keys.me, getMe);
  const [settingUp, setSettingUp] = useState(false);
  if (me?.role === "admin" && me.twoFactorRequired && !me.twoFactor) {
    return (
      <div className="flex min-h-dvh items-center justify-center p-5">
        <Card className="w-full max-w-[460px]">
          <h1 className="font-display text-2xl font-semibold">Turn on two-step sign-in</h1>
          <p className="text-muted">
            The admin panel needs a code from an authenticator app (such as Aegis or Authy) as well as your password. Set it up once and the
            panel opens.
          </p>
          <div className="flex flex-wrap gap-3">
            <Button variant="primary" onClick={() => setSettingUp(true)}>
              Set up two-step sign-in
            </Button>
            <Button onClick={signOut}>Sign out</Button>
          </div>
        </Card>
        <TwoFactorDialog open={settingUp} onClose={() => setSettingUp(false)} />
      </div>
    );
  }
  if (me?.role === "admin") return <>{children}</>;
  if (!me) return <p className="p-8 text-muted">Checking your access…</p>;
  return (
    <div className="flex min-h-dvh items-center justify-center p-5">
      <Card className="w-full max-w-[420px]">
        <h1 className="font-display text-2xl font-semibold">This is for admins only</h1>
        <p className="text-muted">You&apos;re signed in as {me.name}, which isn&apos;t an admin account.</p>
        <div className="flex flex-wrap gap-3">
          <a href={STUDY_URL} className="inline-flex min-h-11 items-center rounded-xl px-4 font-medium underline underline-offset-4">
            Go to Nightfall Study
          </a>
          <Button onClick={signOut}>Sign out</Button>
        </div>
      </Card>
    </div>
  );
}
