"use client";

import { useState, type FormEvent } from "react";
import { Turnstile } from "@/components/auth/turnstile";
import { Button, ErrorNote } from "@/components/ui/core";
import { Field, Input } from "@/components/ui/form";
import { joinWaitlist, problemText } from "@/lib/api";

const ROBOT_NOTE = "Please wait for the check that you're not a robot to finish.";

export function WaitlistForm() {
  const [email, setEmail] = useState("");
  const [token, setToken] = useState("");
  // The robot check loads only once someone starts on the form.
  const [started, setStarted] = useState(false);
  // Each token works once, so a failed try needs a fresh widget.
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [problem, setProblem] = useState("");

  function tokenArrived(next: string) {
    setToken(next);
    // Only the "please wait" note is answered by a token; a failed try's message stays.
    if (next) setProblem((current) => (current === ROBOT_NOTE ? "" : current));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!token) return setProblem(ROBOT_NOTE);
    setBusy(true);
    setProblem("");
    try {
      await joinWaitlist({ email, turnstileToken: token });
      setDone(true);
    } catch (e) {
      setProblem(problemText(e));
      setToken("");
      setAttempt((n) => n + 1);
    }
    setBusy(false);
  }

  if (done) {
    return (
      <p role="status" className="rounded-xl border border-line bg-raised px-4 py-3 text-ink">
        You&apos;re on the Study waitlist. We&apos;ll email you when your place is ready.
      </p>
    );
  }
  return (
    <form onSubmit={submit} onFocus={() => setStarted(true)} className="flex max-w-[420px] flex-col gap-3">
      <Field label="Your email" hint="Used only to tell you about Study access.">
        <Input
          type="email"
          autoComplete="email"
          required
          disabled={busy}
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            setProblem("");
          }}
        />
      </Field>
      {started && <Turnstile key={attempt} action="waitlist" onToken={tokenArrived} />}
      {problem && <ErrorNote>{problem}</ErrorNote>}
      <Button type="submit" variant="primary" disabled={busy} className="min-h-12">
        {busy ? "Joining…" : "Join the waitlist"}
      </Button>
    </form>
  );
}
