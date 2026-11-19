"use client";

import { useState, type FormEvent } from "react";
import { useSWRConfig } from "swr";
import { Button, StatusNote } from "@/components/ui/core";
import { Field, Input, Segmented } from "@/components/ui/form";
import { LevelPicker } from "@/components/ui/level-picker";
import { Dialog } from "@/components/ui/overlay";
import { addAccount, keys } from "@/lib/api";
import { ACCESS_EMAIL } from "@/lib/config";

type AccountType = "student" | "parent" | "member";

/**
 * Makes an account for someone who asked for access by email. It's ready at
 * once; a student's or chat member's free trial starts now.
 */
export function AddAccountDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title="Add an account">
      {open && <AddAccountForm />}
    </Dialog>
  );
}

function AddAccountForm() {
  const { mutate } = useSWRConfig();
  const [accountType, setAccountType] = useState<AccountType>("student");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [level, setLevel] = useState("Primary 1");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ text: string; bad?: boolean }>({ text: "" });

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setStatus({ text: "" });
    try {
      await addAccount({ name, email, password, accountType, level });
      await Promise.all([mutate(keys.students), mutate(keys.parents)]);
      setStatus({ text: `Added ${name}. Send them their email and password; they can change the password with Forgot password.` });
      setName("");
      setEmail("");
      setPassword("");
    } catch (e) {
      setStatus({ text: e instanceof Error ? e.message : "Couldn't add that account.", bad: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <p className="text-[14px] text-muted">
        For people who emailed {ACCESS_EMAIL}. The account works straight away; a student&apos;s or chat member&apos;s free trial starts now.
      </p>
      <Segmented<AccountType>
        label="Account type"
        options={[
          { value: "student", label: "Student" },
          { value: "parent", label: "Parent" },
          { value: "member", label: "Chat member" },
        ]}
        value={accountType}
        onChange={setAccountType}
      />
      <Field label="Name">
        <Input required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label="Email they'll sign in with">
        <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </Field>
      {accountType === "student" && <LevelPicker label="School level" value={level} onChange={setLevel} />}
      <Field label="Password" hint="At least 8 characters. You send it to them.">
        <Input type="text" autoComplete="off" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
      </Field>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="primary" disabled={busy}>
          {busy ? "Adding…" : "Add account"}
        </Button>
        {status.text && <StatusNote tone={status.bad ? "bad" : "good"}>{status.text}</StatusNote>}
      </div>
    </form>
  );
}
