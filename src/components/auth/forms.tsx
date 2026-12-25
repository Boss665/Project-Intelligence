"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore, type FormEvent } from "react";
import useSWR from "swr";
import { Button, Card, ErrorNote } from "@/components/ui/core";
import { Field, Input, Segmented } from "@/components/ui/form";
import { LevelPicker } from "@/components/ui/level-picker";
import { ACCESS_EMAIL, ADMIN_URL, CHAT_NAME, APP_NAME, signupOpen } from "@/lib/config";
import { forgotPassword, getSession, go, resetPassword, signIn, signInCode, signOut, signUp, type SessionInfo, type Site } from "@/lib/api";
import { returnPath } from "@/lib/return-to";
import { Turnstile } from "./turnstile";

/** The admin panel's own address (home.), where signing in leads to the panel. */
function onAdminHost() {
  if (typeof window === "undefined") return false;
  const host = window.location.hostname;
  return host === new URL(ADMIN_URL).hostname || host.startsWith("home.");
}

/**
 * Where someone belongs once the server knows who they are. Everyone stays
 * on the site they signed in on: the admin too, who reaches the panel from
 * the sidebar, apart from on the panel's own address. Parents go to their
 * Family page on Study. Anyone else goes back to the page that sent them to
 * sign in, if one did.
 */
function homeFor(session: SessionInfo, site: Site = "study", toPanel = false) {
  if (session.status !== "active") return "/pending";
  if (session.role === "parent") return "/family";
  return session.role === "admin" && site === "study" && (toPanel || onAdminHost()) ? "/admin" : returnPath(window.location.search);
}

function noChanges() {
  return () => {};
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

export function SignInForm({ recovery = false, site = "study" }: { recovery?: boolean; site?: Site }) {
  // "backup" is the admin's way in when the password or phone is lost: email and recovery code only.
  const [mode, setMode] = useState<"password" | "backup">(recovery ? "backup" : "password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  // Once the password is right on an account with an authenticator app, the code step's ticket.
  const [ticket, setTicket] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [backupCode, setBackupCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const human = useHumanCheck();
  const backup = mode === "backup";

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!human.token) return setProblem(ROBOT_NOTE);
    setBusy(true);
    setProblem("");
    try {
      const input = backup ? { email, backupCode, turnstileToken: human.token } : { email, password, turnstileToken: human.token };
      const done = await signIn(input);
      if ("needsCode" in done) {
        setTicket(done.ticket);
        setBusy(false);
        return;
      }
      go(homeFor(done, site, recovery));
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Couldn't sign in. Try again.");
      human.reset();
      setBusy(false);
    }
  }

  async function sendCode(code: string) {
    if (busy) return;
    setBusy(true);
    setProblem("");
    try {
      go(homeFor(await signInCode(ticket, code), site));
    } catch (e) {
      // A timed-out step (or too many wrong codes) goes back to the password.
      if ((e as { code?: string }).code === "code-expired") startOver();
      setProblem(e instanceof Error ? e.message : "Couldn't sign in. Try again.");
      setTotpCode("");
      setBusy(false);
    }
  }

  function startOver() {
    setTicket("");
    setTotpCode("");
    setPassword("");
    human.reset();
  }

  if (ticket) {
    return (
      <Card>
        <h1 className="font-display text-2xl font-semibold">Two-step sign-in</h1>
        <p className="text-[14px] text-muted">Enter the 6-digit code from your authenticator app for {email}.</p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendCode(totpCode);
          }}
          className="flex flex-col gap-4"
        >
          <Field label="Code" hint="Lost your phone? Ask the admin to turn off two-step sign-in for you.">
            <Input
              autoFocus
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={7}
              required
              value={totpCode}
              onChange={(e) => {
                const code = e.target.value;
                setTotpCode(code);
                // Six digits is a whole code: send it without a click.
                if (/^\d{6}$/.test(code.replace(/\s/g, ""))) void sendCode(code);
              }}
              className="font-mono tracking-[0.3em]"
            />
          </Field>
          {problem && <ErrorNote>{problem}</ErrorNote>}
          <Button type="submit" variant="primary" disabled={busy || !totpCode.trim()}>
            {busy ? "Checking…" : "Sign in"}
          </Button>
        </form>
        <p className="text-[14px] text-muted">
          <button
            type="button"
            onClick={() => {
              startOver();
              setProblem("");
            }}
            className={linkClass}
          >
            Back
          </button>
        </p>
      </Card>
    );
  }

  function switchMode() {
    setMode(backup ? "password" : "backup");
    setProblem("");
  }

  return (
    <Card>
      <h1 className="font-display text-2xl font-semibold">{backup ? "Recovery sign-in" : "Sign in"}</h1>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Field label="Email">
          <Input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        {backup ? (
          <Field label="Recovery code" hint="Dashes are optional.">
            <Input
              autoComplete="off"
              spellCheck={false}
              required
              value={backupCode}
              onChange={(e) => setBackupCode(e.target.value)}
              className="font-mono tracking-wider"
            />
          </Field>
        ) : (
          <>
            <div className="flex flex-col gap-1.5">
              <Field label="Password">
                <Input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
              </Field>
              <Link href="/forgot" className="w-fit self-end text-[13px] text-muted underline-offset-4 hover:text-ink hover:underline">
                Forgot password?
              </Link>
            </div>
          </>
        )}
        <Turnstile key={human.key} action="login" onToken={human.setToken} />
        {problem && <ErrorNote>{problem}</ErrorNote>}
        <Button type="submit" variant="primary" disabled={busy || !human.token}>
          {busy ? "Signing in…" : "Sign in"}
        </Button>
      </form>
      <p className="text-[14px] text-muted">
        {backup ? (
          <button type="button" onClick={switchMode} className={linkClass}>
            Sign in with a password instead
          </button>
        ) : site === "world" ? (
          "Worldbuilder is in private testing. Sign in with your Nightfall account."
        ) : (
          <>
            New here?{" "}
            <Link href="/signup" className={linkClass}>
              Ask for an account
            </Link>
          </>
        )}
      </p>
    </Card>
  );
}

/** During the test launch: no sign-up form, just how to ask for access by email. */
function RequestAccess({ site }: { site: Site }) {
  const chat = site === "chat";
  const subject = encodeURIComponent(`Access to ${chat ? CHAT_NAME : APP_NAME}`);
  const body = encodeURIComponent(
    chat
      ? "Hi Nightfall,\n\nI'd like to try Nightfall Chat.\n\nName:\nEmail to sign in with:\n"
      : "Hi Nightfall,\n\nI'd like to try Nightfall Study.\n\nI'm a (student / parent):\nName:\nEmail to sign in with:\nSchool level (Primary 1–6):\n"
  );
  return (
    <Card>
      <div className="flex flex-col gap-1.5">
        <p className="eyebrow text-[11px] text-accent-ink">Test launch</p>
        <h1 className="font-display text-2xl font-semibold">Ask for access by email</h1>
      </div>
      <p className="text-muted">
        {chat ? CHAT_NAME : APP_NAME} is in a test launch, so new accounts are set up by hand. Email us your name and the email you&apos;d like to
        sign in with{chat ? "" : ", whether you're a student or a parent, and the student's level"}, and we&apos;ll reply once your account is ready.
      </p>
      {!chat && <p className="text-[14px] text-muted">For now Study covers Primary 1 to 6. Secondary and JC are coming soon.</p>}
      <a href={`mailto:${ACCESS_EMAIL}?subject=${subject}&body=${body}`} className="font-mono text-[15px] text-accent-ink underline underline-offset-4">
        {ACCESS_EMAIL}
      </a>
      <p className="text-[14px] text-muted">
        Already have an account?{" "}
        <Link href="/login" className={linkClass}>
          Sign in
        </Link>
      </p>
    </Card>
  );
}

export function SignUpForm({ site = "study" }: { site?: Site }) {
  if (!signupOpen()) return <RequestAccess site={site} />;
  return <OpenSignUpForm site={site} />;
}

function OpenSignUpForm({ site }: { site: Site }) {
  // Everyone who signs up on the Chat site is a chat member: no school level, and they choose their own plan.
  const chat = site === "chat";
  const [accountType, setAccountType] = useState<"student" | "parent" | "member">(chat ? "member" : "student");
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
      go(homeFor(await signUp({ name, email, password, level, accountType, turnstileToken: human.token }), site));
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
        <p className="text-[14px] text-muted">
          {chat
            ? "An admin approves each sign-up. Your free trial starts once you're approved. Already on Nightfall Study? Sign in with the same account."
            : "An admin approves each sign-up before you can start."}
        </p>
      </div>
      <form onSubmit={submit} className="flex flex-col gap-4">
        {!chat && <Segmented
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
        />}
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
        <p className="text-[13px] text-muted">
          By signing up you agree to the{" "}
          <Link href="/terms" className={linkClass}>
            Terms and Conditions
          </Link>{" "}
          and the{" "}
          <Link href="/refunds" className={linkClass}>
            Refund policy
          </Link>
          .
        </p>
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

export function PendingNotice({ site = "study" }: { site?: Site }) {
  const { data: session, isValidating: checking, mutate } = useSWR("session", getSession);

  useEffect(() => {
    if (!session) return;
    if (!session.signedIn) go("/login");
    else if (session.status === "active") go(homeFor(session, site));
  }, [session, site]);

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

/** Asks for a reset link by email. Says the same thing whether or not the address has an account. */
export function ForgotForm({ site = "study" }: { site?: Site }) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [problem, setProblem] = useState("");
  const human = useHumanCheck();

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!human.token) return setProblem(ROBOT_NOTE);
    setBusy(true);
    setProblem("");
    try {
      await forgotPassword({ email, turnstileToken: human.token, site });
      setSent(true);
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Couldn't send that. Try again.");
      human.reset();
    }
    setBusy(false);
  }

  if (sent) {
    return (
      <Card>
        <h1 className="font-display text-2xl font-semibold">Check your email</h1>
        <p className="text-muted">
          If <span className="text-ink">{email}</span> has an account, we&apos;ve sent a link to choose a new password. It works for an hour. Nothing
          there? Check your spam folder.
        </p>
        <Link href="/login" className={linkClass}>
          Back to sign in
        </Link>
      </Card>
    );
  }

  return (
    <Card>
      <h1 className="font-display text-2xl font-semibold">Forgot your password?</h1>
      <p className="text-muted">Enter your email and we&apos;ll send you a link to choose a new one.</p>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Field label="Email">
          <Input type="email" autoComplete="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Turnstile key={human.key} action="forgot" onToken={human.setToken} />
        {problem && <ErrorNote>{problem}</ErrorNote>}
        <Button type="submit" variant="primary" disabled={busy || !human.token}>
          {busy ? "Sending…" : "Send reset link"}
        </Button>
      </form>
      <Link href="/login" className={linkClass}>
        Back to sign in
      </Link>
    </Card>
  );
}

/** The page the emailed link opens: choose a new password. */
export function ResetForm() {
  // The link carries the token in its address; null until the page is in the browser.
  const token = useSyncExternalStore(
    noChanges,
    () => new URLSearchParams(window.location.search).get("token") ?? "",
    () => null
  );
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [problem, setProblem] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setProblem("");
    try {
      await resetPassword({ token: token ?? "", password });
      setDone(true);
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Couldn't change the password. Try again.");
    }
    setBusy(false);
  }

  if (token === null) return <Card><h1 className="font-display text-2xl font-semibold">One moment…</h1></Card>;
  if (done) {
    return (
      <Card>
        <h1 className="font-display text-2xl font-semibold">Password changed</h1>
        <p className="text-muted">You&apos;ve been signed out everywhere. Sign in with your new password.</p>
        <Link href="/login" className={linkClass}>
          Go to sign in
        </Link>
      </Card>
    );
  }
  if (!token) {
    return (
      <Card>
        <h1 className="font-display text-2xl font-semibold">This link isn&apos;t complete</h1>
        <p className="text-muted">Open the link from the email again, or ask for a new one.</p>
        <Link href="/forgot" className={linkClass}>
          Send a new link
        </Link>
      </Card>
    );
  }
  return (
    <Card>
      <h1 className="font-display text-2xl font-semibold">Choose a new password</h1>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Field label="New password" hint="At least 8 characters.">
          <Input type="password" autoComplete="new-password" required minLength={8} autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        {problem && <ErrorNote>{problem}</ErrorNote>}
        <Button type="submit" variant="primary" disabled={busy}>
          {busy ? "Saving…" : "Change password"}
        </Button>
      </form>
      {problem.includes("expired") && (
        <Link href="/forgot" className={linkClass}>
          Send a new link
        </Link>
      )}
    </Card>
  );
}
