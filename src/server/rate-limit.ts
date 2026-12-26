/**
 * Request limits, so one visitor or one account can't flood the app.
 *
 * Counts are kept in memory, per app process, and reset on restart. That's
 * enough for one container; real flood protection (a DDoS) has to happen in
 * front of the server, e.g. Cloudflare (see DEPLOY.md).
 */
import { HttpError } from "./auth";

/**
 * How many requests each bucket allows per minute. Measured on the built app:
 * opening a page makes 4 requests and moving between pages about 1.5, so
 * clicking around non-stop comes to about 120 a minute.
 */
export const RATE_LIMITS = {
  /**
   * Every /api request from one address, signed in or not. Kept high on
   * purpose: a school or home network puts many students behind one address.
   */
  ip: 300,
  /** Every /api request from one signed-in account: twice a busy student's pace. */
  user: 60,
  /** AI requests (chat, study sets, worksheets, tutoring) per account: one every 7 seconds or so. */
  ai: 8,
  /**
   * AI requests from one address, all accounts together, so a script running
   * many accounts in parallel can't multiply the per-account limit past
   * about 19 accounts' worth. High on purpose: a class drilling together on
   * one school network sends an answer every few seconds each.
   */
  aiIp: 150,
  /** File uploads and worksheet downloads per account: these are heavy to process. */
  files: 6,
  /** Joining the Study waitlist, per address: it needs no account. */
  waitlist: 6,
} as const;

export type RateBucket = keyof typeof RATE_LIMITS;

const WINDOW_MS = 60_000;
const counters = new Map<string, { count: number; resetAt: number }>();

/** Thrown when a limit is hit; the API adds a Retry-After header. */
export class RateLimited extends HttpError {
  constructor(public retryAfterSeconds: number) {
    super(429, "You're going a bit fast. Please wait a moment and try again.", "rate-limited");
  }
}

/** Forgets every count. For tests, so each starts with a fresh minute. */
export function resetRateLimits() {
  counters.clear();
}

/** Counts one request against `bucket` for `who`; throws RateLimited if it's over. */
export function rateLimit(bucket: RateBucket, who: string, now = Date.now()) {
  const key = `${bucket}:${who}`;
  let entry = counters.get(key);
  if (!entry || entry.resetAt <= now) {
    entry = { count: 0, resetAt: now + WINDOW_MS };
    counters.set(key, entry);
  }
  entry.count += 1;
  if (counters.size > 20_000) {
    for (const [k, v] of counters) if (v.resetAt <= now) counters.delete(k);
  }
  if (entry.count > RATE_LIMITS[bucket]) throw new RateLimited(Math.max(1, Math.ceil((entry.resetAt - now) / 1000)));
}
