/**
 * Sends email through Resend (https://resend.com), over its plain HTTPS API.
 *
 * Settings, in web.env:
 *   RESEND_API_KEY  the API key (starts with re_)
 *   MAIL_FROM       who the email is from, on a domain verified in Resend,
 *                   e.g. "Nightfall Study <no-reply@nightfall-lightspeedai.xyz>"
 * Without them nothing is sent and the app says so in its log.
 */
import { APP_NAME, MAIN_DOMAIN } from "@/lib/config";

/** Whether password-reset email can be sent. */
export function mailConfigured() {
  return Boolean(process.env.RESEND_API_KEY?.trim() && process.env.MAIL_FROM?.trim());
}

/** The app's public address, for links in emails. A fixed setting, never read from the request. */
export function appOrigin() {
  return (process.env.APP_ORIGIN ?? `https://app.${MAIN_DOMAIN}`).replace(/\/+$/, "");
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

export function resetEmail(name: string, link: string) {
  return {
    subject: `Reset your ${APP_NAME} password`,
    text:
      `Hi ${name || "there"},\n\n` +
      `Someone asked to reset the password for your ${APP_NAME} account. To choose a new one, open this link within the next hour:\n\n` +
      `${link}\n\n` +
      `If that wasn't you, ignore this email: your password stays the same.\n`,
  };
}
