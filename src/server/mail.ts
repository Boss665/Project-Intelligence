/**
 * Sends email through Resend (https://resend.com), over its plain HTTPS API.
 *
 * Settings, in web.env:
 *   RESEND_API_KEY  the API key (starts with re_)
 *   MAIL_FROM       who the email is from, on a domain verified in Resend,
 *                   e.g. "Nightfall Study <no-reply@nightfall-lightspeedai.xyz>"
 * Without them nothing is sent and the app says so in its log.
 */
import { APP_NAME, CHAT_NAME, MAIN_DOMAIN, WORLD_NAME } from "@/lib/config";

/** The app's public address, for links in emails. A fixed setting, never read from the request. */
export function appOrigin() {
  return (process.env.APP_ORIGIN ?? `https://app.${MAIN_DOMAIN}`).replace(/\/+$/, "");
}

/** The Chat site's public address (CHAT_ORIGIN), for reset links asked for there. */
export function chatOrigin() {
  return (process.env.CHAT_ORIGIN ?? `https://chat.${MAIN_DOMAIN}`).replace(/\/+$/, "");
}

/** Worldbuilder's public address (WORLD_ORIGIN), for reset links asked for there and invitations. */
export function worldOrigin() {
  return (process.env.WORLD_ORIGIN ?? `https://worldbuilder.${MAIN_DOMAIN}`).replace(/\/+$/, "");
}

export async function sendMail(to: string, subject: string, text: string) {
  const key = process.env.RESEND_API_KEY?.trim();
  const from = process.env.MAIL_FROM?.trim();
  if (!key || !from) {
    console.warn("[mail] RESEND_API_KEY and MAIL_FROM aren't set, so no email was sent.");
    return false;
  }
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ from, to: [to], subject, text }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    console.error(`[mail] Resend refused the email (${response.status}):`, (await response.text().catch(() => "")).slice(0, 300));
    return false;
  }
  return true;
}

/**
 * A name someone typed, made safe to put in an email: one line, no links or
 * web addresses. Email addresses aren't verified, so whoever typed the name
 * may not own the inbox. `none` is what to say when nothing is left of it.
 */
function mailName(name: string, none: string) {
  const safe = name
    .replace(/[\r\n\t\u2028\u2029]+/g, " ")
    .split(" ")
    .filter((word) => !/[/@]|\w[.:]\w/.test(word))
    .join(" ")
    .trim()
    .slice(0, 40);
  return safe || none;
}

/** One account works on Study and the Chat site; the email names the site it was asked for on. */
export function resetEmail(name: string, link: string, from: "study" | "chat" | "world" = "study") {
  const site = { study: APP_NAME, chat: CHAT_NAME, world: WORLD_NAME }[from];
  return {
    subject: `Reset your ${site} password`,
    text:
      `Hi ${mailName(name, "there")},\n\n` +
      `Someone asked to reset the password for your ${site} account. To choose a new one, open this link within the next hour:\n\n` +
      `${link}\n\n` +
      `If that wasn't you, ignore this email: your password stays the same.\n`,
  };
}

/** An invitation to someone's world. The link is only the site: the invitation waits there for whoever signs in with this address. */
export function inviteEmail(from: string, world: string, link: string) {
  const who = mailName(from, "Someone");
  return {
    subject: `${who} invited you to a world on ${WORLD_NAME}`,
    text:
      `Hi,\n\n` +
      `${who} would like to work with you on ${mailName(world, "a world")}, in ${WORLD_NAME}. To answer, sign in with this email address:\n\n` +
      `${link}\n\n` +
      `The invitation is at the top of the first page. ${WORLD_NAME} is in private testing, so your account has to be in the test group to get in.\n\n` +
      `If you don't know them, ignore this email: nothing happens unless you join.\n`,
  };
}
