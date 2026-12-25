/**
 * Working on a world together. The owner invites people by email address, and
 * each invitation waits on that person's own list of worlds until they answer.
 * What joining lets them do is decided by worldRow in ./worlds.ts.
 *
 * shortcut: an invitation goes to whoever's account has the address, and sign-up doesn't check that an
 * address is really theirs. Fine while the admin makes every account; before sign-ups open here, check it.
 */
import { WORLD_LIMITS as LIMITS, type WorldInvite, type WorldPerson } from "@/lib/worlds";
import { checkProduct } from "./ai";
import { HttpError, takeAttempt, type UserRow } from "./auth";
import { newId } from "./crypto";
import { db, together } from "./db";
import { inviteEmail, sendMail, worldOrigin } from "./mail";
import { EMAIL } from "./signup-checks";
import { forgetChat, line, worldRow, type Input } from "./worlds";

const DAY = 24 * 60 * 60 * 1000;
/** Most invitations one account sends in a day, and most one address gets, from everyone: each is an email in someone's inbox. */
const SENT_A_DAY = 20;
const GOT_A_DAY = 3;

interface MemberRow {
  id: string;
  email: string;
  /** Empty until they join. */
  user_id: string;
  name: string | null;
}

export function listPeople(user: UserRow, worldId: string): WorldPerson[] {
  const mine = worldRow(user, worldId).user_id === user.id;
  const rows = db()
    .prepare("SELECT m.id, m.email, m.user_id, u.name FROM world_members m LEFT JOIN users u ON u.id = m.user_id WHERE m.world_id = ? ORDER BY m.created_at")
    .all(worldId) as unknown as MemberRow[];
  // Email addresses, and who hasn't answered yet, are only for the person who invited them.
  return rows
    .filter((r) => mine || r.user_id)
    .map((r) => ({ id: r.id, name: r.name ?? "", email: mine ? r.email : "", joined: r.user_id !== "", you: r.user_id === user.id }));
}

/** Invites an email address. It never says whether that address has an account, only whether the email went out. */
export async function invite(user: UserRow, worldId: string, input: Input): Promise<{ people: WorldPerson[]; emailed: boolean }> {
  const world = worldRow(user, worldId, "owner");
  const email = line(input.email, 200).toLowerCase();
  if (!EMAIL.test(email)) throw new HttpError(400, "Enter a valid email address.");
  if (email === user.email) throw new HttpError(400, "That's your own address. Enter the address of someone you'd like to work with.");
  const people = listPeople(user, worldId);
  const known = people.find((p) => p.email === email);
  if (known) throw new HttpError(409, known.joined ? `${known.name} is already in this world.` : "You've already invited that address. To send it again, cancel the invitation first.");
  if (people.length >= LIMITS.people) throw new HttpError(409, `You can invite up to ${LIMITS.people} people to a world. Remove someone to make room.`);
  if (takeAttempt(`invite:${user.id}`, SENT_A_DAY, DAY) || takeAttempt(`invited:${email}`, GOT_A_DAY, DAY)) {
    throw new HttpError(429, "That's as many invitations as can be sent for now. Try again tomorrow.");
  }
  db().prepare("INSERT INTO world_members (id, world_id, email, created_at) VALUES (?, ?, ?, ?)").run(newId("wm"), worldId, email, Date.now());
  const mail = inviteEmail(user.name, world.name, worldOrigin());
  const emailed = await sendMail(email, mail.subject, mail.text).catch((e) => {
    console.error("[mail] Couldn't send:", e instanceof Error ? e.message : e);
    return false;
  });
  return { people: listPeople(user, worldId), emailed };
}

/** The owner takes someone out (or takes back an invitation), or someone leaves. What they wrote stays; their conversation about the world goes. */
export function removePerson(user: UserRow, worldId: string, personId: string) {
  const world = worldRow(user, worldId);
  const row = db().prepare("SELECT user_id FROM world_members WHERE id = ? AND world_id = ?").get(personId, worldId) as { user_id: string } | undefined;
  if (!row || (world.user_id !== user.id && row.user_id !== user.id)) throw new HttpError(404, "They aren't in this world any more.");
  together(() => {
    if (row.user_id) forgetChat(world, row.user_id);
    db().prepare("DELETE FROM world_members WHERE id = ?").run(personId);
  });
}

/* ---------- the invited person's side ---------- */

export function listInvites(user: UserRow): WorldInvite[] {
  checkProduct(user, "world");
  return db()
    .prepare(
      `SELECT m.id, w.name AS world, u.name AS "from" FROM world_members m JOIN worlds w ON w.id = m.world_id JOIN users u ON u.id = w.user_id
       WHERE m.email = ? AND m.user_id = '' ORDER BY m.created_at DESC`
    )
    .all(user.email) as unknown as WorldInvite[];
}

/** Joins the world, and says which it was, or turns the invitation down. */
export function answerInvite(user: UserRow, id: string, input: Input): { worldId: string | null } {
  checkProduct(user, "world");
  const row = db().prepare("SELECT world_id FROM world_members WHERE id = ? AND email = ? AND user_id = ''").get(id, user.email) as { world_id: string } | undefined;
  if (!row) throw new HttpError(404, "That invitation isn't there any more. Ask for another one.");
  if (input.answer === "join") {
    db().prepare("UPDATE world_members SET user_id = ? WHERE id = ?").run(user.id, id);
    return { worldId: row.world_id };
  }
  if (input.answer !== "decline") throw new HttpError(400, "Choose to join or decline.");
  db().prepare("DELETE FROM world_members WHERE id = ?").run(id);
  return { worldId: null };
}
