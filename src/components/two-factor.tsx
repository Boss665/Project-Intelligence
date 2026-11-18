"use client";

import { useState, type FormEvent } from "react";
import useSWR, { useSWRConfig } from "swr";
import { Button, ErrorNote } from "@/components/ui/core";
import { Field, Input } from "@/components/ui/form";
import { Dialog } from "@/components/ui/overlay";
import { disableTwoFactor, enableTwoFactor, getMe, keys, setupTwoFactor } from "@/lib/api";
import type { CurrentUser } from "@/lib/types";

/** Turns two-step sign-in (a code from an authenticator app) on or off for the signed-in account. */
export function TwoFactorDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data: me } = useSWR(keys.me, getMe);
  return (
    <Dialog open={open} onClose={onClose} title="Two-step sign-in">
      {me && open && <TwoFactorForm key={String(me.twoFactor)} on={me.twoFactor} onDone={onClose} />}
    </Dialog>
  );
}

function TwoFactorForm({ on, onDone }: { on: boolean; onDone: () => void }) {
  const { mutate } = useSWRConfig();
  const [password, setPassword] = useState("");
  const [setup, setSetup] = useState<{ secret: string; qrSvg: string } | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  function act(work: () => Promise<void>) {
    return async (event: FormEvent) => {
      event.preventDefault();
      setBusy(true);
      setProblem("");
      try {
        await work();
      } catch (e) {
        setProblem(e instanceof Error ? e.message : "That didn't work. Try again.");
      } finally {
        setBusy(false);
      }
    };
  }

  const saved = (me: CurrentUser) => mutate(keys.me, me, { revalidate: false });

  const passwordField = (
    <Field label="Your password">
      <Input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
    </Field>
  );

  if (on) {
    return (
      <form onSubmit={act(async () => saved(await disableTwoFactor(password)).then(onDone))} className="flex flex-col gap-4">
        <p className="text-[15px] text-muted">It&apos;s on: signing in needs your password and a code from your authenticator app.</p>
        {passwordField}
        {problem && <ErrorNote>{problem}</ErrorNote>}
        <div className="flex justify-end">
          <Button type="submit" variant="danger" disabled={busy || !password}>
            {busy ? "Turning off…" : "Turn off two-step sign-in"}
          </Button>
        </div>
      </form>
    );
  }

  if (!setup) {
    return (
      <form onSubmit={act(async () => setSetup(await setupTwoFactor(password)))} className="flex flex-col gap-4">
        <p className="text-[15px] text-muted">
          Signing in will also ask for a code from an authenticator app on your phone (Google Authenticator, Microsoft
          Authenticator, 1Password and others), so your password alone isn&apos;t enough.
        </p>
        {passwordField}
        {problem && <ErrorNote>{problem}</ErrorNote>}
        <div className="flex justify-end">
          <Button type="submit" variant="primary" disabled={busy || !password}>
            {busy ? "Checking…" : "Continue"}
          </Button>
        </div>
      </form>
    );
  }

  return (
    <form onSubmit={act(async () => saved(await enableTwoFactor(code)).then(onDone))} className="flex flex-col gap-4">
      <p className="text-[15px] text-muted">Scan this with your authenticator app, then type the 6-digit code it shows.</p>
      {/* eslint-disable-next-line @next/next/no-img-element -- an inline SVG made by the server, not a remote image */}
      <img
        src={`data:image/svg+xml;utf8,${encodeURIComponent(setup.qrSvg)}`}
        alt="QR code for your authenticator app"
        className="mx-auto size-48 rounded-xl bg-white p-2"
      />
      <p className="text-center text-[13px] text-muted">
        Can&apos;t scan it? Enter this key in the app:
        <span className="mt-1 block font-mono text-[13.5px] tracking-wider break-all text-ink">{setup.secret.match(/.{1,4}/g)?.join(" ")}</span>
      </p>
      <Field label="Code from the app">
        <Input
          autoFocus
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={7}
          required
          value={code}
          onChange={(e) => setCode(e.target.value)}
          className="font-mono tracking-[0.3em]"
        />
      </Field>
      {problem && <ErrorNote>{problem}</ErrorNote>}
      <div className="flex justify-end">
        <Button type="submit" variant="primary" disabled={busy || code.replace(/\s/g, "").length !== 6}>
          {busy ? "Turning on…" : "Turn on"}
        </Button>
      </div>
    </form>
  );
}
