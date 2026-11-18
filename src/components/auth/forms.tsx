"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import useSWR from "swr";
import { Button, Card, ErrorNote } from "@/components/ui/core";
import { Field, Input, Segmented } from "@/components/ui/form";
import { LevelPicker } from "@/components/ui/level-picker";
import { getSession, go, signIn, signOut, signUp, type SessionInfo } from "@/lib/api";
import { Turnstile } from "./turnstile";

/** Where someone belongs once the server knows who they are. */
function homeFor(session: SessionInfo) {
  if (session.status !== "active") return "/pending";
  if (session.role === "parent") return "/family";
  return session.role === "admin" ? "/admin" : "/";
}

const linkClass = "font-medium text-ink underline underline-offset-4";

const ROBOT_NOTE = "Please wait for the check that you're not a robot to finish.";

/**
 * The Turnstile token for a form. Each token works once, so after a failed
 * try `reset()` shows a fresh widget for the next one.
 */
function useHumanCheck() {
  const [token, setToken] = useState("");
  const [key, setKey] = useState(0);
  return {
    token,
    setToken,
    key,
    reset() {
      setToken("");
      setKey((k) => k + 1);
    },
  };
}

export function SignInForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  // The admin's second step: shown once the server asks for the backup code.
  const [askCode, setAskCode] = useState(false);
  const [backupCode, setBackupCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const human = useHumanCheck();

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!human.token) return setProblem(ROBOT_NOTE);
    setBusy(true);
    setProblem("");
    try {
      go(homeFor(await signIn({ email, password, backupCode: askCode ? backupCode : undefined, turnstileToken: human.token })));
    } catch (e) {
      if ((e as { code?: string }).code === "backup-code") setAskCode(true);
      setProblem(e instanceof Error ? e.message : "Couldn't sign in. Try again.");
      human.reset();
      setBusy(false);
    }
  }

  return (
    <Card>
      <h1 className="font-display text-2xl font-semibold">Sign in</h1>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Field label="Email">
          <Input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Password">
          <Input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        {askCode && (
          <Field label="Admin backup code" hint="The code that was made for this server. Dashes are optional.">
            <Input
              autoFocus
              autoComplete="one-time-code"
              spellCheck={false}
              required
              value={backupCode}
              onChange={(e) => setBackupCode(e.target.value)}
              className="font-mono tracking-wider"
            />
          </Field>
        )}
        <Turnstile key={human.key} action="login" onToken={human.setToken} />
        {problem && <ErrorNote>{problem}</ErrorNote>}
        <Button type="submit" variant="primary" disabled={busy || !human.token}>
          {busy ? "Signing in…" : "Sign in"}
        </Button>
      </form>
      <p className="text-[14px] text-muted">
        New here?{" "}
        <Link href="/signup" className={linkClass}>
          Ask for an account
        </Link>
      </p>
    </Card>
  );
}

export function SignUpForm() {
  const [accountType, setAccountType] = useState<"student" | "parent">("student");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [level, setLevel] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const human = useHumanCheck();

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (accountType === "student" && !level) {
      setProblem("Pick your school level: tap Primary, Secondary or JC, then your year.");
      return;
    }
    if (!human.token) return setProblem(ROBOT_NOTE);
    setBusy(true);
    setProblem("");
    try {
      go(homeFor(await signUp({ name, email, password, level, accountType, turnstileToken: human.token })));
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Couldn't sign up. Try again.");
      human.reset();
      setBusy(false);
    }
  }

  return (
    <Card>
      <div className="flex flex-col gap-1.5">
        <h1 className="font-display text-2xl font-semibold">Ask for an account</h1>
        <p className="text-[14px] text-muted">An admin approves each sign-up before you can start.</p>
      </div>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Segmented
          label="I'm a"
          options={[
            { value: "student", label: "Student" },
            { value: "parent", label: "Parent" },
          ]}
          value={accountType}
          onChange={(v) => {
            setAccountType(v);
            setProblem("");
          }}
        />
        {accountType === "parent" && (
          <p className="text-[14px] text-muted">
            Once you&apos;re approved you can add your children, start their free trial and choose their plans.
          </p>
        )}
        <Field label="Your name">
          <Input autoComplete="name" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Email">
          <Input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        {accountType === "student" && <LevelPicker label="Your school level" value={level} onChange={setLevel} />}
        <Field label="Password" hint="At least 8 characters">
          <Input
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
        <Turnstile key={human.key} action="signup" onToken={human.setToken} />
        {problem && <ErrorNote>{problem}</ErrorNote>}
        <Button type="submit" variant="primary" disabled={busy || !human.token}>
          {busy ? "Sending…" : "Sign up"}
        </Button>
      </form>
      <p className="text-[14px] text-muted">
        Already have an account?{" "}
        <Link href="/login" className={linkClass}>
          Sign in
        </Link>
      </p>
    </Card>
  );
}

export function PendingNotice() {
  const { data: session, isValidating: checking, mutate } = useSWR("session", getSession);

  useEffect(() => {
    if (!session) return;
    if (!session.signedIn) go("/login");
    else if (session.status === "active") go(homeFor(session));
  }, [session]);

  const suspended = session?.status === "suspended";
  return (
    <Card>
      <h1 className="font-display text-2xl font-semibold">
        {!session ? "One moment…" : suspended ? "Your account is paused" : "Waiting for approval"}
      </h1>
      {session && (
        <p className="text-muted">
          {suspended
            ? "An admin has paused this account. Get in touch with them if you think that's a mistake."
            : `Thanks${session.name ? `, ${session.name}` : ""}. An admin needs to approve your account before you can start. Check back soon.`}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        {!suspended && (
          <Button variant="primary" onClick={() => mutate()} disabled={checking}>
            {checking ? "Checking…" : "Check again"}
          </Button>
        )}
        <Button onClick={signOut}>Sign out</Button>
      </div>
    </Card>
  );
}
