/**
 * Signals that one person may be making many accounts. Each is a reason for
 * the admin to look before approving, not a wall: plus-addresses and small
 * mail providers are used by real people too, and every self sign-up already
 * waits for approval.
 */
import { readFileSync } from "node:fs";
import { resolve4, resolve6, resolveMx } from "node:dns/promises";

/** What an email address looks like, near enough: something, an @, and a domain with a dot. */
export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Mail services where dots in the name don't matter (a.b@gmail.com is ab@gmail.com). */
const DOTLESS = new Set(["gmail.com", "googlemail.com"]);

/**
 * The inbox an address really reaches, for spotting the same person twice:
 * lowercase, no +tag, and for Gmail no dots and one domain name.
 */
export function canonicalEmail(email: string) {
  const at = email.lastIndexOf("@");
  if (at < 1) return email.trim().toLowerCase();
  let local = email.slice(0, at).trim().toLowerCase();
  let domain = email.slice(at + 1).trim().toLowerCase().replace(/\.+$/, "");
  local = local.split("+")[0] || local;
  if (DOTLESS.has(domain)) {
    local = local.replaceAll(".", "");
    domain = "gmail.com";
  }
  return `${local}@${domain}`;
}

/**
 * The commonest throwaway-mail domains. For the full list, download
 * disposable_email_blocklist.conf from the disposable-email-domains project
 * on GitHub and point DISPOSABLE_DOMAINS_FILE at it (one domain a line).
 */
const BUILT_IN = [
  "10minutemail.com", "20minutemail.com", "33mail.com", "anonaddy.me", "burnermail.io", "discard.email",
  "dispostable.com", "dropmail.me", "emailondeck.com", "fakeinbox.com", "getairmail.com", "getnada.com",
  "guerrillamail.com", "guerrillamail.net", "guerrillamail.org", "guerrillamailblock.com", "harakirimail.com",
  "inboxkitten.com", "mail.tm", "mailcatch.com", "maildrop.cc", "mailinator.com", "mailinator.net", "mailnesia.com",
  "mintemail.com", "moakt.com", "mohmal.com", "mytemp.email", "nada.email", "sharklasers.com", "spam4.me",
  "spamgourmet.com", "temp-mail.io", "temp-mail.org", "tempail.com", "tempmail.com", "tempmail.dev", "tempmail.net",
  "tempmailo.com", "tempr.email", "throwawaymail.com", "trashmail.com", "trashmail.de", "yopmail.com", "yopmail.fr",
  "yopmail.net",
];

let disposable: { file: string; domains: Set<string> } | null = null;

function disposableDomains() {
  const file = process.env.DISPOSABLE_DOMAINS_FILE?.trim() ?? "";
  if (disposable?.file === file) return disposable.domains;
  const domains = new Set(BUILT_IN);
  if (file) {
    try {
      for (const line of readFileSync(file, "utf8").split("\n")) {
        const domain = line.trim().toLowerCase();
        if (domain && !domain.startsWith("#")) domains.add(domain);
      }
    } catch (e) {
      console.error("[signup] Couldn't read DISPOSABLE_DOMAINS_FILE:", e instanceof Error ? e.message : e);
    }
  }
  disposable = { file, domains };
  return domains;
}

/** Whether the address is at a throwaway-mail domain, or a subdomain of one. */
export function isDisposable(email: string) {
  const domains = disposableDomains();
  const parts = email.slice(email.lastIndexOf("@") + 1).toLowerCase().split(".");
  for (let i = 0; i < parts.length - 1; i++) if (domains.has(parts.slice(i).join("."))) return true;
  return false;
}

/**
 * Whether the domain can receive mail: it has an MX record, or (as mail
 * servers fall back to) an address. Only a clear "no such thing" from DNS
 * counts as no; a slow or failing lookup gives the benefit of the doubt.
 * SIGNUP_MX_CHECK=0 turns the lookup off.
 */
export async function acceptsMail(email: string): Promise<boolean> {
  if (process.env.SIGNUP_MX_CHECK?.trim() === "0") return true;
  const domain = email.slice(email.lastIndexOf("@") + 1);
  const missing = (e: unknown) => ["ENOTFOUND", "ENODATA"].includes((e as { code?: string }).code ?? "");
  const lookup = async () => {
    for (const resolve of [resolveMx, resolve4, resolve6]) {
      try {
        if ((await resolve(domain)).length > 0) return true;
      } catch (e) {
        if (!missing(e)) return true;
      }
    }
    return false;
  };
  const timeout = new Promise<boolean>((done) => setTimeout(() => done(true), 3000).unref());
  return Promise.race([lookup(), timeout]);
}

/** Why the admin might look twice at a sign-up; empty when nothing stands out. */
export async function signupFlags(email: string, sameInboxAs: string | null) {
  const flags: string[] = [];
  if (sameInboxAs) flags.push(`Same inbox as ${sameInboxAs}`);
  if (isDisposable(email)) flags.push("Throwaway email domain");
  else if (!(await acceptsMail(email))) flags.push("Email domain can't receive mail");
  return flags;
}
