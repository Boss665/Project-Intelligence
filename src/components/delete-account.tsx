"use client";

import { useState, type FormEvent } from "react";
import { Button, ErrorNote } from "@/components/ui/core";
import { Field, Input } from "@/components/ui/form";
import { Dialog } from "@/components/ui/overlay";
import { deleteAccount, go } from "@/lib/api";

const WHAT_GOES = {
  student: "Your study sets, worksheets, tutoring sessions and syllabus files are deleted, and you're signed out.",
  parent: "Your children keep their own accounts but are no longer linked to you, and their subscriptions and any payment you haven't finished are cancelled.",
  // Shown on the Chat site, to chat members and students alike: one account covers both sites.
  member: "Your saved chats are deleted, any subscription stops and you're signed out. The same account works on Nightfall Study, so it closes there too.",
  // Shown on Worldbuilder.
  world: "Your worlds, with every page, map and conversation, are deleted, for the people you share them with too, and you're signed out. What you wrote in someone else's world stays there. The same account works on Nightfall Study and Chat, so it closes there too, and everything saved there goes with it.",
};

/** Deletes the signed-in person's own account (not the admin's), after they type their password. */
export function DeleteAccountDialog({ open, onClose, role }: { open: boolean; onClose: () => void; role: keyof typeof WHAT_GOES }) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setProblem("");
    try {
      await deleteAccount(password);
      go("/login");
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Couldn't delete your account. Try again.");
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onClose={onClose} title="Delete your account">
      <form onSubmit={submit} className="flex flex-col gap-4">
        <p className="text-[15px] text-muted">
          {WHAT_GOES[role]} This can&apos;t be undone.
        </p>
        <Field label="Type your password to confirm">
          <Input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        {problem && <ErrorNote>{problem}</ErrorNote>}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Keep my account</Button>
          <Button type="submit" variant="danger" disabled={busy || !password}>
            {busy ? "Deleting…" : "Delete my account"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
