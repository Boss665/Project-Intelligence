"use client";

import { Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import useSWR, { useSWRConfig } from "swr";
import { Button, ErrorNote, LoadingRows } from "@/components/ui/core";
import { Field, Input } from "@/components/ui/form";
import { Dialog } from "@/components/ui/overlay";
import { answerInvite, invitePerson, keys, listInvites, listPeople, removePerson } from "@/lib/api";
import { WORLD_URL } from "@/lib/config";
import { cn } from "@/lib/cn";
import { WORLD_LIMITS, type World, type WorldInvite, type WorldPerson } from "@/lib/worlds";
import { forget } from "./autosave";
import { problemOf, worldHref } from "./use-world";

/** In the bar at the top of a world: who works on it, and inviting them. */
export function ShareButton({ world }: { world: World }) {
  const [open, setOpen] = useState(false);
  const label = world.owner === null ? "Share this world" : "People in this world";
  return (
    <>
      <button
        type="button"
        aria-label={world.people > 0 ? `${label}: ${world.people + 1} people` : label}
        title={label}
        onClick={() => setOpen(true)}
        className="flex h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-xl px-2.5 text-[14.5px] text-muted transition-colors duration-150 hover:bg-hover hover:text-ink"
      >
        <Users size={18} aria-hidden="true" />
        {world.people > 0 ? <span className="tabular-nums">{world.people + 1}</span> : <span className="hidden xl:inline">Share</span>}
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title={world.owner === null ? `Share ${world.name}` : `Who works on ${world.name}`}>
        {/* Mounted fresh each time, so it opens on who's there now. */}
        {open && <People world={world} />}
      </Dialog>
    </>
  );
}

function People({ world }: { world: World }) {
  const router = useRouter();
  const { mutate } = useSWRConfig();
  const mine = world.owner === null;
  const { data: people, error } = useSWR(keys.worldPeople(world.id), () => listPeople(world.id));
  const [email, setEmail] = useState("");
  const emailRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState("");
  /** The invitation is made, but the person has to be told some other way. */
  const [unsent, setUnsent] = useState(false);
  const [problem, setProblem] = useState("");
  const full = (people?.length ?? 0) >= WORLD_LIMITS.people;

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setDone("");
    setUnsent(false);
    setProblem("");
    try {
      await work();
    } catch (e) {
      setProblem(problemOf(e));
    }
    setBusy(false);
    // The button pressed is disabled or gone by now, and with nothing in focus Escape doesn't close the dialog.
    emailRef.current?.focus();
  }

  const send = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const to = email.trim();
      const { people: now, emailed } = await invitePerson(world.id, to);
      await mutate(keys.worldPeople(world.id), now, { revalidate: false });
      // From now on it's asked for again regularly, so their joining shows here.
      void mutate<World>(keys.world(world.id), (w) => w && { ...w, shared: true }, { revalidate: false });
      setEmail("");
      setUnsent(!emailed);
      setDone(emailed ? `Invitation sent to ${to}.` : `Invited, but the email to ${to} didn't go out. Ask them to sign in at ${new URL(WORLD_URL).host}: the invitation is waiting there.`);
    });
  };

  const remove = (person: WorldPerson) => {
    if (person.joined && !window.confirm(`Remove ${person.name} from ${world.name}? What they wrote stays. They'd need a new invitation to come back.`)) return;
    void run(async () => {
      await removePerson(world.id, person.id);
      await mutate(keys.worldPeople(world.id));
      void mutate(keys.world(world.id));
      setDone(person.joined ? `${person.name} is no longer in this world.` : `The invitation to ${person.email} is cancelled.`);
    });
  };

  const leave = (person: WorldPerson) => {
    if (!window.confirm(`Leave ${world.name}? What you wrote stays, and your conversation with Lightspeed about it is deleted. You'd need a new invitation to come back.`)) return;
    void run(async () => {
      await removePerson(world.id, person.id);
      forget(world.id);
      void mutate(keys.worlds);
      router.push("/");
    });
  };

  if (!people) return error ? <ErrorNote>{problemOf(error)}</ErrorNote> : <LoadingRows count={2} />;
  return (
    <div className="flex flex-col gap-5">
      {mine && (
        <form onSubmit={send} className="flex flex-col gap-2">
          <div className="flex items-end gap-2">
            <Field label="Their email address" className="min-w-0 flex-1">
              <Input ref={emailRef} type="email" autoComplete="off" required maxLength={200} value={email} onChange={(e) => setEmail(e.target.value)} disabled={full} placeholder="name@example.com" />
            </Field>
            <Button type="submit" variant="primary" disabled={busy || full || !email.trim()} className="h-11">
              Invite
            </Button>
          </div>
          <p className="text-[13px] text-muted">
            {full ? `A world holds up to ${WORLD_LIMITS.people} invited people. Remove someone to invite another.` : "They join by signing in with that address. Worldbuilder is in private testing, so their account has to be in the test group too."}
          </p>
        </form>
      )}
      {/* Always there, so screen readers hear it change; empty, it takes no room. */}
      <p role="status" className={cn("text-[14px] empty:-mb-5", unsent ? "rounded-xl bg-warn-bg px-4 py-3 break-words text-warn-ink" : "text-ink")}>
        {done}
      </p>
      {problem && <ErrorNote>{problem}</ErrorNote>}
      <ul className="divide-y divide-line border-y border-line">
        <Row name={mine ? "You" : world.owner!} note="Made this world" />
        {people.map((p) => (
          <Row key={p.id} name={p.you ? "You" : p.joined ? p.name : p.email} note={p.joined ? p.email : "Hasn't answered yet"}>
            {p.you ? (
              <Button size="sm" onClick={() => leave(p)} disabled={busy}>
                Leave
              </Button>
            ) : (
              mine && (
                <Button size="sm" variant="quiet" onClick={() => remove(p)} disabled={busy} aria-label={p.joined ? `Remove ${p.name}` : `Cancel the invitation to ${p.email}`}>
                  {p.joined ? "Remove" : "Cancel"}
                </Button>
              )
            )}
          </Row>
        ))}
      </ul>
      <p className="text-[14px] text-muted">
        {mine
          ? "Everyone here can change what's in the world, and delete pages. Only you can rename or delete it, delete a story, or invite people. Each person's conversation with Lightspeed is their own."
          : `Everyone here can change what's in the world, and delete pages. Only ${world.owner} can rename or delete it, delete a story, or invite people. Your conversation with Lightspeed is yours alone, and counts towards your own plan's usage.`}
      </p>
    </div>
  );
}

function Row({ name, note, children }: { name: string; note: string; children?: React.ReactNode }) {
  return (
    <li className="flex min-h-14 items-center gap-3 py-2">
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-medium [overflow-wrap:anywhere]">{name}</span>
        {note && <span className="text-[13.5px] [overflow-wrap:anywhere] text-muted">{note}</span>}
      </span>
      {children}
    </li>
  );
}

/** Invitations to other people's worlds, above the list of worlds. */
export function Invites() {
  const { data: invites } = useSWR(keys.worldInvites, listInvites);
  if (!invites?.length) return null;
  return (
    <section aria-label="Invitations" className="rise-in flex flex-col gap-3">
      {invites.map((invite) => (
        <Invite key={invite.id} invite={invite} />
      ))}
    </section>
  );
}

function Invite({ invite }: { invite: WorldInvite }) {
  const router = useRouter();
  const { mutate } = useSWRConfig();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  async function answer(choice: "join" | "decline") {
    setBusy(true);
    setProblem("");
    try {
      const { worldId } = await answerInvite(invite.id, choice);
      await mutate(keys.worldInvites, (all) => (all as WorldInvite[] | undefined)?.filter((i) => i.id !== invite.id), { revalidate: false });
      void mutate(keys.worlds);
      if (worldId) router.push(worldHref(worldId));
    } catch (e) {
      setProblem(problemOf(e));
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded-2xl bg-info-bg px-5 py-4 text-info-ink">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <p className="min-w-0 flex-[1_1_260px] break-words">
          <strong className="font-semibold">{invite.from}</strong> invited you to work on <strong className="font-semibold">{invite.world}</strong>.
        </p>
        <div className="flex gap-2">
          <Button variant="primary" onClick={() => answer("join")} disabled={busy}>
            Join
          </Button>
          <Button onClick={() => answer("decline")} disabled={busy}>
            Decline
          </Button>
        </div>
      </div>
      {problem && <ErrorNote>{problem}</ErrorNote>}
    </div>
  );
}
