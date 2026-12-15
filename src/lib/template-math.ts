/**
 * A small calculator for question templates. It reads formulas such as
 * "round(a * b / 100, 2)" or "a > b && isWhole(a / 4)" and works them out
 * with the template's numbers. It only does arithmetic: there is no way for
 * a template to run code.
 */

export type Value = number | string;

type Token = { kind: "num"; value: number } | { kind: "str"; value: string } | { kind: "name"; value: string } | { kind: "op"; value: string };

const MAX_FORMULA = 400;
const OPERATORS = ["&&", "||", "==", "!=", "<=", ">=", "<", ">", "+", "-", "*", "/", "%", "^", "(", ")", ",", "!"];

function tokenize(source: string): Token[] {
  if (source.length > MAX_FORMULA) throw new Error("the formula is too long");
  const tokens: Token[] = [];
  let i = 0;
  while (i < source.length) {
    const ch = source[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    const number = /^(\d+(\.\d+)?|\.\d+)/.exec(source.slice(i));
    if (number) {
      tokens.push({ kind: "num", value: Number(number[0]) });
      i += number[0].length;
      continue;
    }
    const name = /^[A-Za-z_][A-Za-z0-9_]*/.exec(source.slice(i));
    if (name) {
      tokens.push({ kind: "name", value: name[0] });
      i += name[0].length;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const end = source.indexOf(ch, i + 1);
      if (end < 0) throw new Error("a quote isn't closed");
      tokens.push({ kind: "str", value: source.slice(i + 1, end) });
      i = end + 1;
      continue;
    }
    const op = OPERATORS.find((o) => source.startsWith(o, i)) ?? (ch === "×" ? "*" : ch === "÷" ? "/" : ch === "−" ? "-" : null);
    if (!op) throw new Error(`"${ch}" can't be used in a formula`);
    tokens.push({ kind: "op", value: op });
    i += OPERATORS.includes(op) ? op.length : 1;
  }
  return tokens;
}

function gcd(a: number, b: number): number {
  a = Math.abs(Math.round(a));
  b = Math.abs(Math.round(b));
  while (b) [a, b] = [b, a % b];
  return a;
}

const near = (x: number) => Math.abs(x - Math.round(x)) < 1e-9;

/** A number as a fraction in its simplest form, such as "3/4" or "7/2". */
export function fraction(x: number, maxDenominator = 1000) {
  if (near(x)) return String(Math.round(x));
  for (let d = 2; d <= maxDenominator; d++) {
    if (near(x * d)) {
      const n = Math.round(x * d);
      const g = gcd(n, d);
      return `${n / g}/${d / g}`;
    }
  }
  return formatNumber(x);
}

/** A number as a mixed number, such as "1 1/2". */
export function mixed(x: number) {
  if (near(x) || Math.abs(x) < 1) return fraction(x);
  const whole = Math.trunc(x);
  const rest = fraction(Math.abs(x - whole));
  return rest === "0" ? String(whole) : `${whole} ${rest}`;
}

/** A number for a question: whole numbers as they are, others to at most 4 decimal places without trailing zeros. */
export function formatNumber(x: number) {
  if (near(x)) return String(Math.round(x));
  return String(Number(x.toFixed(4)));
}

const FUNCTIONS: Record<string, (...args: Value[]) => Value> = {
  round: (x, dp = 0) => {
    const f = 10 ** Number(dp);
    return Math.round((Number(x) + Number.EPSILON) * f) / f;
  },
  floor: (x) => Math.floor(Number(x)),
  ceil: (x) => Math.ceil(Number(x)),
  abs: (x) => Math.abs(Number(x)),
  sqrt: (x) => Math.sqrt(Number(x)),
  min: (...xs) => Math.min(...xs.map(Number)),
  max: (...xs) => Math.max(...xs.map(Number)),
  gcd: (a, b) => gcd(Number(a), Number(b)),
  lcm: (a, b) => Math.abs(Math.round(Number(a)) * Math.round(Number(b))) / (gcd(Number(a), Number(b)) || 1),
  /** 1 if a whole number (allowing for tiny rounding errors), else 0. */
  isWhole: (x) => (near(Number(x)) ? 1 : 0),
  frac: (x) => fraction(Number(x)),
  mixed: (x) => mixed(Number(x)),
  /** Money with two decimal places: 12.5 becomes "12.50". */
  money: (x) => (Math.round(Number(x) * 100) / 100).toFixed(2),
  /** A number with exactly this many decimal places. */
  fixed: (x, dp = 2) => Number(x).toFixed(Math.max(0, Math.min(6, Number(dp)))),
};

/** The names a formula can call, for the AI's instructions and the admin's editor. */
export const FUNCTION_NAMES = Object.keys(FUNCTIONS);

/**
 * Works out a formula with the given values. Throws an Error with a short
 * reason if it can't be read or uses something it shouldn't.
 */
export function evaluate(source: string, scope: Record<string, Value>): Value {
  const tokens = tokenize(source);
  let pos = 0;
  const peek = () => tokens[pos];
  const isOp = (v: string) => peek()?.kind === "op" && peek()!.value === v;
  const expect = (v: string) => {
    if (!isOp(v)) throw new Error(`expected "${v}"`);
    pos++;
  };
  const num = (v: Value) => {
    if (typeof v !== "number") throw new Error(`"${v}" is text, not a number`);
    return v;
  };

  function primary(): Value {
    const t = peek();
    if (!t) throw new Error("the formula ends too soon");
    pos++;
    if (t.kind === "num" || t.kind === "str") return t.value;
    if (t.kind === "name") {
      if (isOp("(")) {
        const fn = Object.hasOwn(FUNCTIONS, t.value) ? FUNCTIONS[t.value] : null;
        if (!fn) throw new Error(`there is no function called ${t.value}`);
        pos++;
        const args: Value[] = [];
        if (!isOp(")")) {
          args.push(or());
          while (isOp(",")) {
            pos++;
            args.push(or());
          }
        }
        expect(")");
        return fn(...args);
      }
      if (!Object.hasOwn(scope, t.value)) throw new Error(`${t.value} isn't defined`);
      return scope[t.value];
    }
    if (t.value === "(") {
      const v = or();
      expect(")");
      return v;
    }
    if (t.value === "-") return -num(power());
    if (t.value === "!") return num(power()) ? 0 : 1;
    throw new Error(`"${t.value}" is in the wrong place`);
  }
  function power(): Value {
    const base = primary();
    if (isOp("^")) {
      pos++;
      return num(base) ** num(power());
    }
    return base;
  }
  function product(): Value {
    let v = power();
    while (isOp("*") || isOp("/") || isOp("%")) {
      const op = tokens[pos++].value;
      const r = num(power());
      v = op === "*" ? num(v) * r : op === "/" ? num(v) / r : num(v) % r;
    }
    return v;
  }
  function sum(): Value {
    let v = product();
    while (isOp("+") || isOp("-")) {
      const op = tokens[pos++].value;
      const r = product();
      v = op === "+" ? num(v) + num(r) : num(v) - num(r);
    }
    return v;
  }
  function compare(): Value {
    let v = sum();
    while (["<", ">", "<=", ">=", "==", "!="].some(isOp)) {
      const op = tokens[pos++].value;
      const r = sum();
      const eq = typeof v === "number" && typeof r === "number" ? Math.abs(v - r) < 1e-9 : v === r;
      v =
        op === "==" ? Number(eq) : op === "!=" ? Number(!eq) : op === "<" ? Number(num(v) < num(r) && !eq) : op === ">" ? Number(num(v) > num(r) && !eq) : op === "<=" ? Number(num(v) <= num(r) || eq) : Number(num(v) >= num(r) || eq);
    }
    return v;
  }
  function and(): Value {
    let v = compare();
    while (isOp("&&")) {
      pos++;
      const r = compare();
      v = Number(Boolean(v) && Boolean(r));
    }
    return v;
  }
  function or(): Value {
    let v = and();
    while (isOp("||")) {
      pos++;
      const r = and();
      v = Number(Boolean(v) || Boolean(r));
    }
    return v;
  }

  const result = or();
  if (pos < tokens.length) throw new Error(`"${tokens[pos].value}" is in the wrong place`);
  if (typeof result === "number" && !Number.isFinite(result)) throw new Error("the result isn't a number (dividing by zero?)");
  return result;
}

/** Fills each {formula} in a text with its value. "{{" and "}}" stand for braces. */
export function fillText(text: string, scope: Record<string, Value>) {
  return text
    .replace(/\{\{/g, "\u0001")
    .replace(/\}\}/g, "\u0002")
    .replace(/\{([^{}]+)\}/g, (_, formula: string) => {
      const value = evaluate(formula, scope);
      return typeof value === "number" ? formatNumber(value) : value;
    })
    .replace(/\u0001/g, "{")
    .replace(/\u0002/g, "}");
}
