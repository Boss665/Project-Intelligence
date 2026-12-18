/**
 * Compares a student's answer with a model answer when both are a single
 * number, a fraction or a mixed number, with an optional $ and unit, such as
 * "24 cm", "$3.50", "1 2/5", "15x" or "x = 4". Anything else is left to the AI.
 */

type Form = "number" | "fraction" | "mixed";

interface Parsed {
  value: number;
  form: Form;
  /** A fraction already in its simplest form, or not a fraction. */
  simplest: boolean;
  dollars: boolean;
  unit: string;
}

/** Spellings of a unit that mean the same thing. */
const UNIT_ALIASES: Record<string, string> = {
  min: "min",
  mins: "min",
  minute: "min",
  minutes: "min",
  h: "h",
  hr: "h",
  hrs: "h",
  hour: "h",
  hours: "h",
  s: "s",
  sec: "s",
  secs: "s",
  second: "s",
  seconds: "s",
  c: "cents",
  "¢": "cents",
  cent: "cents",
  cents: "cents",
  "°": "°",
  deg: "°",
  degree: "°",
  degrees: "°",
  l: "l",
  litre: "l",
  litres: "l",
  liter: "l",
  liters: "l",
  ml: "ml",
  kg: "kg",
  g: "g",
  km: "km",
  m: "m",
  cm: "cm",
  mm: "mm",
  cm2: "cm2",
  "sq cm": "cm2",
  m2: "m2",
  cm3: "cm3",
  m3: "m3",
  "%": "%",
};

/** Units a student may leave off: the question already says what is measured. Letters such as x or n may not be left off. */
const MAY_LEAVE_OFF = new Set(["min", "h", "s", "cents", "°", "l", "ml", "kg", "g", "km", "m", "cm", "mm", "cm2", "m2", "cm3", "m3", "%"]);

function gcd(a: number, b: number): number {
  while (b) [a, b] = [b, a % b];
  return a;
}

const NUMBER = /^(?:[a-z]\s*=\s*)?(s?\$)?\s*(-?)\s*(?:(\d+)\s+(\d+)\s*\/\s*(\d+)|(\d+)\s*\/\s*(\d+)|(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d*\.?\d+))\s*([a-z%°¢][a-z0-9%°¢ ]*)?$/;

export function parseAnswer(text: string): Parsed | null {
  const t = text
    .trim()
    .toLowerCase()
    .replace(/ℓ/g, "l")
    .replace(/²|\^2/g, "2")
    .replace(/³|\^3/g, "3")
    .replace(/\s*°\s*/g, "°")
    .replace(/[.。]+$/, "")
    .trim();
  const m = NUMBER.exec(t);
  if (!m) return null;
  const sign = m[2] ? -1 : 1;
  const rawUnit = (m[9] ?? "").trim().replace(/\s+/g, " ");
  const unit = UNIT_ALIASES[rawUnit] ?? rawUnit;
  const dollars = Boolean(m[1]);
  if (m[3] !== undefined) {
    const [whole, n, d] = [Number(m[3]), Number(m[4]), Number(m[5])];
    if (!d || n >= d) return null;
    return { value: sign * (whole + n / d), form: "mixed", simplest: gcd(n, d) === 1, dollars, unit };
  }
  if (m[6] !== undefined) {
    const [n, d] = [Number(m[6]), Number(m[7])];
    if (!d) return null;
    return { value: (sign * n) / d, form: "fraction", simplest: gcd(n, d) === 1, dollars, unit };
  }
  return { value: sign * Number(m[8].replace(/,/g, "")), form: "number", simplest: true, dollars, unit };
}

/**
 * Whether the response can be judged against the key in code: same form
 * (a mixed number for a mixed number, a fraction in simplest form for one),
 * and a unit that matches or may be left off. Null when it can't be judged.
 */
export function compareAnswers(key: string, response: string): { same: boolean } | null {
  const k = parseAnswer(key);
  const r = parseAnswer(response);
  if (!k || !r) return null;
  if (k.form === "number" ? r.form !== "number" : k.form === "mixed" ? r.form !== "mixed" : r.form !== "fraction") return null;
  if (k.form !== "number" && k.simplest && !r.simplest) return null;
  if (r.dollars && !k.dollars) return null;
  if (r.unit !== k.unit && !(r.unit === "" && MAY_LEAVE_OFF.has(k.unit))) return null;
  return { same: Math.abs(k.value - r.value) < 1e-9 };
}
