/**
 * Two-step sign-in with an authenticator app: the 6-digit codes that change
 * every 30 seconds (TOTP, RFC 6238), the kind Google Authenticator,
 * Microsoft Authenticator and 1Password show.
 */
import { createHmac, randomBytes } from "node:crypto";

const STEP_SECONDS = 30;
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/** A new random secret, in the base32 form apps accept when typed by hand. */
export function newTotpSecret() {
  const bytes = randomBytes(20);
  let bits = "";
  for (const byte of bytes) bits += byte.toString(2).padStart(8, "0");
  return bits.match(/.{5}/g)!.map((chunk) => ALPHABET[parseInt(chunk, 2)]).join("");
}

function fromBase32(secret: string) {
  const bits = [...secret].map((c) => ALPHABET.indexOf(c).toString(2).padStart(5, "0")).join("");
  return Buffer.from(bits.match(/.{8}/g)!.map((byte) => parseInt(byte, 2)));
}

/** The code for one 30-second step. */
export function totpCode(secret: string, step: number) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const hash = createHmac("sha1", fromBase32(secret)).update(counter).digest();
  const offset = hash[hash.length - 1] & 0xf;
  return String((hash.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

export function currentStep(now = Date.now()) {
  return Math.floor(now / 1000 / STEP_SECONDS);
}

/**
 * Checks a typed code, allowing one step either side for a phone clock that's
 * slightly off. Returns the step it matched, or null. A code at or before
 * `lastStep` is refused, so a code someone saw over a shoulder can't be used again.
 */
export function checkTotp(secret: string, typed: unknown, lastStep: number, now = Date.now()) {
  const code = typeof typed === "string" ? typed.replace(/\s/g, "") : "";
  if (!/^\d{6}$/.test(code)) return null;
  const step = currentStep(now);
  for (const candidate of [step - 1, step, step + 1]) {
    if (candidate > lastStep && totpCode(secret, candidate) === code) return candidate;
  }
  return null;
}

/** The link an authenticator app reads from the QR code. */
export function totpUri(secret: string, account: string, issuer: string) {
  const label = encodeURIComponent(`${issuer}:${account}`);
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=${STEP_SECONDS}`;
}
