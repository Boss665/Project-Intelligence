/**
 * Cloudflare Turnstile: checks that a sign-in or sign-up came from a person,
 * not a bot. The form gets a one-time token from the widget
 * (src/components/auth/turnstile.tsx) and sends it with the request; this asks
 * Cloudflare whether the token is real.
 *
 * The secret key comes from TURNSTILE_SECRET_KEY in web.env. Without it the
 * check is skipped (with a warning in the log), so the app still works on a
 * computer with no secret set.
 */
import { HttpError } from "./auth";

const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

let warned = false;

interface VerifyResult {
  success: boolean;
  action?: string;
  hostname?: string;
  "error-codes"?: string[];
}

/** Throws a friendly 403 unless `token` is a fresh, valid Turnstile token for `action`. */
export async function checkHuman(token: unknown, action: "login" | "signup" | "forgot" | "waitlist", ip: string) {
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  if (!secret) {
    if (!warned) console.warn("[turnstile] TURNSTILE_SECRET_KEY isn't set, so sign-ins and sign-ups aren't checked for bots.");
    warned = true;
    return;
  }
  if (typeof token !== "string" || !token || token.length > 2048) {
    throw new HttpError(403, "Please complete the check that you're not a robot, then try again.", "turnstile");
  }

  const form = new URLSearchParams({ secret, response: token });
  if (ip && ip !== "local") form.set("remoteip", ip);
  let result: VerifyResult;
  try {
    const response = await fetch(VERIFY_URL, { method: "POST", body: form, signal: AbortSignal.timeout(10_000) });
    result = (await response.json()) as VerifyResult;
  } catch (error) {
    console.error("[turnstile] Couldn't reach Cloudflare:", error instanceof Error ? error.message : error);
    throw new HttpError(503, "We couldn't check that you're not a robot just now. Please try again in a moment.", "turnstile");
  }

  // The token must be real and made by this form (a sign-in token can't be reused to sign up).
  if (!result.success || (result.action && result.action !== action)) {
    console.warn("[turnstile] Rejected:", result["error-codes"]?.join(", ") || `action ${result.action}`);
    throw new HttpError(403, "The robot check didn't go through. Please try it again.", "turnstile");
  }
}
