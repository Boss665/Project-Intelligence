/**
 * Starter question templates for Primary Mathematics, about three a topic
 * for each level. The admin adds a level's set from the Question bank
 * screen; they arrive waiting for review like any other template. A test
 * checks that every one makes questions.
 */
import type { Difficulty, TemplateSpec, TemplateVar } from "@/lib/types";

export const STARTER_SUBJECT = "Mathematics";

const NAMES: TemplateVar = { pick: ["Mei", "Ali", "Siti", "Ravi", "Jun Wei", "Aisha", "Kumar", "Hui Min", "Farah", "Wei Ling"] };

type Starter = { level: string; spec: TemplateSpec };

function t(
  level: string,
  topic: string,
  difficulty: Difficulty,
  text: string,
  vars: Record<string, TemplateVar>,
  rules: string[],
  answer: string,
  answerText: string,
  explanation: string,
  marks = 1
): Starter {
  return { level, spec: { topic, difficulty, type: "short", text, vars, rules, answer, answerText, explanation, marks } };
}

const r = (min: number, max: number, step?: number): TemplateVar => (step ? { min, max, step } : { min, max });
const calc = (formula: string): TemplateVar => ({ calc: formula });
const pick = (...values: Array<string | number>): TemplateVar => ({ pick: values });

const P1 = "Primary 1";
const P2 = "Primary 2";
const P3 = "Primary 3";
const P4 = "Primary 4";
const P5 = "Primary 5";
const P6 = "Primary 6";

export const STARTER_TEMPLATES: Starter[] = [
  /* ---------- Primary 1 ---------- */
  t(P1, "Numbers to 100", 1, "What number is {t} tens and {o} ones?", { t: r(1, 9), o: r(0, 9) }, [], "10 * t + o", "{answer}", "{t} tens is {10 * t}, and {10 * t} + {o} = {answer}."),
  t(P1, "Numbers to 100", 1, "Which number is greater, {a} or {b}?", { a: r(10, 99), b: r(10, 99) }, ["a != b"], "max(a, b)", "{answer}", "Compare the tens first, then the ones: {answer} is greater."),
  t(P1, "Numbers to 100", 2, "What is the missing number? {a}, {a + 5}, ___, {a + 15}", { a: r(0, 80) }, [], "a + 10", "{answer}", "The numbers go up by 5 each time, so the missing number is {a + 5} + 5 = {answer}."),
  t(P1, "Addition and Subtraction", 1, "{a} + {b} = ?", { a: r(1, 60), b: r(1, 40) }, ["a + b <= 100"], "a + b", "{answer}", "{a} + {b} = {answer}."),
  t(P1, "Addition and Subtraction", 1, "{a} − {b} = ?", { a: r(20, 99), b: r(1, 50) }, ["b < a"], "a - b", "{answer}", "{a} − {b} = {answer}."),
  t(P1, "Addition and Subtraction", 2, "{name} had {a} stickers. {name} gave away {b} stickers. How many stickers does {name} have left?", { name: NAMES, a: r(20, 99), b: r(5, 50) }, ["b < a"], "a - b", "{answer}", "{a} − {b} = {answer}, so {name} has {answer} stickers left."),
  t(P1, "Addition and Subtraction", 2, "{name} has {a} marbles. A friend gives {name} {b} more marbles. How many marbles does {name} have now?", { name: NAMES, a: r(10, 70), b: r(5, 30) }, ["a + b <= 100"], "a + b", "{answer}", "{a} + {b} = {answer}."),
  t(P1, "Multiplication and Division", 1, "{a} × {b} = ?", { a: pick(2, 5, 10), b: r(1, 10) }, ["a * b <= 40"], "a * b", "{answer}", "{b} groups of {a} make {answer}."),
  t(P1, "Multiplication and Division", 1, "There are {g} bags with {n} oranges in each bag. How many oranges are there altogether?", { g: r(2, 5), n: r(2, 10) }, ["g * n <= 40"], "g * n", "{answer}", "{g} × {n} = {answer}."),
  t(P1, "Multiplication and Division", 2, "{total} sweets are shared equally among {k} children. How many sweets does each child get?", { k: r(2, 5), e: r(2, 10), total: calc("k * e") }, ["total <= 20"], "e", "{answer}", "{total} ÷ {k} = {answer}."),
  t(P1, "Money", 1, "{name} has {a} ten-cent coins. How much money is that?", { name: NAMES, a: r(2, 9) }, [], "10 * a", "{answer} cents", "{a} × 10 cents = {answer} cents."),
  t(P1, "Money", 1, "A pencil costs ${p}. A ruler costs ${q}. How much do they cost altogether?", { p: r(1, 9), q: r(1, 9) }, [], "p + q", "${answer}", "${p} + ${q} = ${answer}."),
  t(P1, "Money", 2, "{name} has ${a}. {name} spends ${b}. How much money does {name} have left?", { name: NAMES, a: r(10, 50), b: r(1, 40) }, ["b < a"], "a - b", "${answer}", "${a} − ${b} = ${answer}."),
  t(P1, "Length", 1, "Pencil A is {a} cm long. Pencil B is {b} cm long. What is their total length?", { a: r(5, 20), b: r(5, 20) }, [], "a + b", "{answer} cm", "{a} cm + {b} cm = {answer} cm."),
  t(P1, "Length", 2, "A red ribbon is {a} cm long. A blue ribbon is {b} cm long. How much longer is the red ribbon?", { a: r(20, 90), b: r(5, 60) }, ["a > b"], "a - b", "{answer} cm", "{a} cm − {b} cm = {answer} cm."),
  t(P1, "Length", 2, "A stick is {a} cm long. {name} cuts off {b} cm. How long is the stick now?", { name: NAMES, a: r(30, 99), b: r(5, 25) }, ["b < a"], "a - b", "{answer} cm", "{a} cm − {b} cm = {answer} cm."),
  t(P1, "Time", 1, "What time is it 1 hour after {h} o'clock?", { h: r(1, 11) }, [], "h + 1", "{answer} o'clock", "One hour after {h} o'clock is {answer} o'clock."),
  t(P1, "Time", 1, "What time is it 2 hours after {h} o'clock?", { h: r(1, 10) }, [], "h + 2", "{answer} o'clock", "Count on 2 hours from {h} o'clock: {answer} o'clock."),
  t(P1, "Time", 2, "The clock shows half past {h}. What time will it be 1 hour later?", { h: r(1, 10) }, [], "h + 1", "half past {answer}", "One hour after half past {h} is half past {answer}."),

  /* ---------- Primary 2 ---------- */
  t(P2, "Numbers to 1000", 1, "What number is {h} hundreds, {t} tens and {o} ones?", { h: r(1, 9), t: r(0, 9), o: r(0, 9) }, [], "100 * h + 10 * t + o", "{answer}", "{100 * h} + {10 * t} + {o} = {answer}."),
  t(P2, "Numbers to 1000", 2, "In {n}, what is the value of the digit in the tens place?", { h: r(1, 9), t: r(1, 9), o: r(0, 9), n: calc("100 * h + 10 * t + o") }, [], "10 * t", "{answer}", "The tens digit is {t}, so its value is {t} tens = {answer}."),
  t(P2, "Numbers to 1000", 1, "What number is {k} more than {n}?", { k: pick(10, 100), n: r(100, 880) }, [], "n + k", "{answer}", "{n} + {k} = {answer}."),
  t(P2, "Addition and Subtraction", 1, "{a} + {b} = ?", { a: r(100, 600), b: r(100, 399) }, ["a + b <= 1000"], "a + b", "{answer}", "{a} + {b} = {answer}."),
  t(P2, "Addition and Subtraction", 1, "{a} − {b} = ?", { a: r(300, 999), b: r(100, 299) }, [], "a - b", "{answer}", "{a} − {b} = {answer}."),
  t(P2, "Addition and Subtraction", 3, "A shop had {a} eggs. It sold {b} eggs in the morning and {c} eggs in the afternoon. How many eggs were left?", { a: r(300, 999), b: r(50, 200), c: r(50, 200) }, ["b + c < a"], "a - b - c", "{answer}", "It sold {b} + {c} = {b + c} eggs, so {a} − {b + c} = {answer} eggs were left.", 2),
  t(P2, "Multiplication and Division", 1, "{a} × {b} = ?", { a: pick(2, 3, 4, 5, 10), b: r(1, 10) }, [], "a * b", "{answer}", "{a} × {b} = {answer}."),
  t(P2, "Multiplication and Division", 1, "There are {rows} rows of chairs with {c} chairs in each row. How many chairs are there?", { rows: r(2, 10), c: pick(2, 3, 4, 5, 10) }, [], "rows * c", "{answer}", "{rows} × {c} = {answer}."),
  t(P2, "Multiplication and Division", 2, "{name} packs {total} cupcakes into boxes of {k}. How many boxes does {name} fill?", { name: NAMES, k: pick(2, 3, 4, 5, 10), e: r(2, 10), total: calc("k * e") }, [], "e", "{answer}", "{total} ÷ {k} = {answer} boxes."),
  t(P2, "Fractions", 1, "A cake is cut into {d} equal pieces. {name} eats {n} of the pieces. What fraction of the cake does {name} eat?", { name: NAMES, d: r(2, 12), n: r(1, 11) }, ["n < d", "gcd(n, d) == 1"], "n / d", "{n}/{d}", "{name} eats {n} out of {d} equal pieces, which is {n}/{d} of the cake."),
  t(P2, "Fractions", 2, "Which is greater, 1/{a} or 1/{b}?", { a: r(2, 12), b: r(2, 12) }, ["a != b"], "min(a, b)", "1/{answer}", "With the same numerator, the smaller denominator gives bigger parts, so 1/{answer} is greater."),
  t(P2, "Fractions", 2, "A shape has {d} equal parts. {n} of the parts are shaded. What fraction of the shape is NOT shaded?", { d: r(3, 12), n: r(1, 11) }, ["n < d", "gcd(d - n, d) == 1"], "(d - n) / d", "{d - n}/{d}", "{d} − {n} = {d - n} parts are not shaded, so {d - n}/{d} is not shaded."),
  t(P2, "Money", 1, "How many 20-cent coins make ${a}?", { a: r(1, 5) }, [], "5 * a", "{answer}", "$1 is five 20-cent coins, so ${a} is {a} × 5 = {answer} coins."),
  t(P2, "Money", 2, "A book costs ${money(a)} and a pen costs ${money(b)}. How much do they cost altogether?", { a: r(2, 15, 0.05), b: r(0.5, 4, 0.05) }, [], "a + b", "${money(answer)}", "${money(a)} + ${money(b)} = ${money(answer)}."),
  t(P2, "Money", 2, "{name} pays for a drink costing ${money(b)} with a ${a} note. How much change does {name} get?", { name: NAMES, a: pick(5, 10), b: r(0.5, 4.95, 0.05) }, [], "a - b", "${money(answer)}", "${a} − ${money(b)} = ${money(answer)}."),
  t(P2, "Length, Mass and Volume", 1, "A bag of rice has a mass of {a} kg. Another bag has a mass of {b} kg. What is their total mass?", { a: r(2, 20), b: r(2, 20) }, [], "a + b", "{answer} kg", "{a} kg + {b} kg = {answer} kg."),
  t(P2, "Length, Mass and Volume", 2, "A jug has {a} ℓ of water. {name} pours out {b} ℓ. How much water is left in the jug?", { name: NAMES, a: r(5, 20), b: r(1, 10) }, ["b < a"], "a - b", "{answer} ℓ", "{a} ℓ − {b} ℓ = {answer} ℓ."),
  t(P2, "Length, Mass and Volume", 2, "A rope {total} m long is cut into {k} equal pieces. How long is each piece?", { k: r(2, 5), e: r(2, 10), total: calc("k * e") }, [], "e", "{answer} m", "{total} m ÷ {k} = {answer} m."),
  t(P2, "Time", 1, "How many minutes are there in {h} hours?", { h: r(2, 5) }, [], "60 * h", "{answer} minutes", "1 hour is 60 minutes, so {h} hours is {h} × 60 = {answer} minutes."),
  t(P2, "Time", 2, "{name} started reading at 4:{m1} p.m. and stopped at 4:{m2} p.m. For how many minutes did {name} read?", { name: NAMES, m1: r(10, 25, 5), m2: r(30, 55, 5) }, [], "m2 - m1", "{answer} minutes", "From 4:{m1} to 4:{m2} is {m2} − {m1} = {answer} minutes."),
  t(P2, "Time", 2, "A show starts at {h} o'clock and lasts {m} minutes. At what time does it end?", { h: r(1, 10), m: pick(15, 20, 30, 45) }, [], "h * 100 + m", "{h}:{m}", "{m} minutes after {h} o'clock is {h}:{m}."),

  /* ---------- Primary 3 ---------- */
  t(P3, "Numbers to 10 000", 1, "What number is {th} thousands, {h} hundreds, {t} tens and {o} ones?", { th: r(1, 9), h: r(0, 9), t: r(0, 9), o: r(0, 9) }, [], "1000 * th + 100 * h + 10 * t + o", "{answer}", "{1000 * th} + {100 * h} + {10 * t} + {o} = {answer}."),
  t(P3, "Numbers to 10 000", 1, "In {n}, what is the value of the digit in the hundreds place?", { th: r(1, 9), h: r(1, 9), t: r(0, 9), o: r(0, 9), n: calc("1000 * th + 100 * h + 10 * t + o") }, [], "100 * h", "{answer}", "The hundreds digit is {h}, so its value is {answer}."),
  t(P3, "Numbers to 10 000", 1, "What number is {k} more than {n}?", { k: pick(10, 100, 1000), n: r(1000, 8899) }, [], "n + k", "{answer}", "{n} + {k} = {answer}."),
  t(P3, "Addition and Subtraction", 1, "{a} + {b} = ?", { a: r(1000, 6000), b: r(1000, 3999) }, ["a + b < 10000"], "a + b", "{answer}", "{a} + {b} = {answer}."),
  t(P3, "Addition and Subtraction", 1, "{a} − {b} = ?", { a: r(3000, 9999), b: r(1000, 2999) }, [], "a - b", "{answer}", "{a} − {b} = {answer}."),
  t(P3, "Addition and Subtraction", 2, "A library has {a} books. It buys {b} more books and then gives away {c} books. How many books does it have now?", { a: r(1000, 5000), b: r(100, 900), c: r(100, 900) }, [], "a + b - c", "{answer}", "{a} + {b} = {a + b}, and {a + b} − {c} = {answer}.", 2),
  t(P3, "Multiplication and Division", 2, "{a} × {b} = ?", { a: r(12, 999), b: pick(6, 7, 8, 9) }, [], "a * b", "{answer}", "{a} × {b} = {answer}."),
  t(P3, "Multiplication and Division", 2, "{total} ÷ {b} = ?", { b: r(2, 9), e: r(12, 99), total: calc("b * e") }, [], "e", "{answer}", "{total} ÷ {b} = {answer}, because {answer} × {b} = {total}."),
  t(P3, "Multiplication and Division", 3, "{name} buys {n} packets of stickers. Each packet has {k} stickers. {name} gives away {g} stickers. How many stickers does {name} have left?", { name: NAMES, n: r(3, 9), k: r(6, 12), g: r(5, 40) }, ["g < n * k"], "n * k - g", "{answer}", "{n} × {k} = {n * k} stickers, and {n * k} − {g} = {answer}.", 2),
  t(P3, "Fractions", 1, "Find the missing number: {n}/{d} = ?/{d * k}", { d: r(2, 9), n: r(1, 8), k: r(2, 5) }, ["n < d"], "n * k", "{answer}", "The denominator was multiplied by {k}, so multiply the numerator by {k}: {n} × {k} = {answer}."),
  t(P3, "Fractions", 2, "{a}/{d} + {b}/{d} = ? Give your answer in its simplest form.", { d: r(3, 12), a: r(1, 10), b: r(1, 10) }, ["a + b < d"], "(a + b) / d", "{frac(answer)}", "{a}/{d} + {b}/{d} = {a + b}/{d} = {frac(answer)}."),
  t(P3, "Fractions", 2, "{a}/{d} − {b}/{d} = ? Give your answer in its simplest form.", { d: r(3, 12), a: r(2, 11), b: r(1, 10) }, ["b < a", "a < d"], "(a - b) / d", "{frac(answer)}", "{a}/{d} − {b}/{d} = {a - b}/{d} = {frac(answer)}."),
  t(P3, "Money", 1, "Write {c} cents in dollars and cents.", { c: r(105, 995, 5) }, [], "c / 100", "${money(answer)}", "100 cents is $1, so {c} cents is ${money(answer)}."),
  t(P3, "Money", 2, "{name} buys {n} pens at ${money(p)} each. How much does {name} pay?", { name: NAMES, n: r(2, 5), p: r(0.5, 3, 0.1) }, [], "n * p", "${money(answer)}", "{n} × ${money(p)} = ${money(answer)}."),
  t(P3, "Money", 3, "{name} has ${a}. {name} spends ${money(b)} on lunch and ${money(c)} on a book. How much money is left?", { name: NAMES, a: r(10, 50), b: r(2, 8, 0.05), c: r(3, 15, 0.05) }, ["b + c < a"], "a - b - c", "${money(answer)}", "${money(b)} + ${money(c)} = ${money(b + c)}, and ${a} − ${money(b + c)} = ${money(answer)}.", 2),
  t(P3, "Length, Mass and Volume", 1, "Write {m} m {cm} cm in centimetres.", { m: r(1, 9), cm: r(1, 99) }, [], "100 * m + cm", "{answer} cm", "{m} m = {100 * m} cm, and {100 * m} + {cm} = {answer} cm."),
  t(P3, "Length, Mass and Volume", 2, "Write {g} g in kilograms and grams.", { g: r(1005, 9995, 5) }, ["g % 1000 != 0"], "g", "{floor(g / 1000)} kg {g % 1000} g", "1000 g = 1 kg, so {g} g = {floor(g / 1000)} kg {g % 1000} g."),
  t(P3, "Length, Mass and Volume", 3, "A tank has {a} ℓ {b} ml of water. {name} adds {c} ml. How many millilitres of water are in the tank now?", { name: NAMES, a: r(1, 5), b: r(100, 900, 50), c: r(150, 850, 50) }, [], "1000 * a + b + c", "{answer} ml", "{a} ℓ {b} ml = {1000 * a + b} ml, and {1000 * a + b} + {c} = {answer} ml.", 2),
  t(P3, "Time", 1, "How many minutes are there in {h} h {m} min?", { h: r(1, 4), m: r(5, 55, 5) }, [], "60 * h + m", "{answer} minutes", "{h} h = {60 * h} min, and {60 * h} + {m} = {answer} minutes."),
  t(P3, "Time", 2, "Write {m} minutes in hours and minutes.", { m: r(61, 179) }, ["m % 60 != 0"], "m", "{floor(m / 60)} h {m % 60} min", "60 minutes is 1 hour, so {m} min = {floor(m / 60)} h {m % 60} min."),
  t(P3, "Time", 3, "{name} studied for {a} minutes in the morning and {b} minutes in the evening. How long did {name} study altogether? Give your answer in hours and minutes.", { name: NAMES, a: r(30, 90, 5), b: r(30, 90, 5) }, ["(a + b) % 60 != 0"], "a + b", "{floor(answer / 60)} h {answer % 60} min", "{a} + {b} = {answer} minutes = {floor(answer / 60)} h {answer % 60} min.", 2),
  t(P3, "Area and Perimeter", 1, "A rectangle is {l} cm long and {w} cm wide. What is its perimeter?", { l: r(4, 20), w: r(2, 12) }, ["l > w"], "2 * (l + w)", "{answer} cm", "Perimeter = {l} + {w} + {l} + {w} = {answer} cm."),
  t(P3, "Area and Perimeter", 1, "A rectangle is {l} cm long and {w} cm wide. What is its area?", { l: r(3, 15), w: r(2, 10) }, ["l > w"], "l * w", "{answer} cm²", "Area = {l} × {w} = {answer} cm²."),
  t(P3, "Area and Perimeter", 2, "A square has a perimeter of {p} cm. What is its area?", { s: r(2, 15), p: calc("4 * s") }, [], "s * s", "{answer} cm²", "Each side is {p} ÷ 4 = {s} cm, so the area is {s} × {s} = {answer} cm²."),

  /* ---------- Primary 4 ---------- */
  t(P4, "Whole Numbers", 1, "Round {n} to the nearest {k}.", { k: pick(10, 100, 1000), n: r(1001, 99999) }, ["n % k != 0"], "round(n / k) * k", "{answer}", "Look at the digit to the right of the {k}s place: {n} rounds to {answer}."),
  t(P4, "Whole Numbers", 1, "In {n}, what is the value of the digit in the ten thousands place?", { a: r(1, 9), rest: r(0, 9999), n: calc("10000 * a + rest") }, [], "10000 * a", "{answer}", "The ten thousands digit is {a}, so its value is {answer}."),
  t(P4, "Whole Numbers", 2, "{a} × {b} = ?", { a: r(100, 999), b: r(11, 99) }, [], "a * b", "{answer}", "{a} × {b} = {answer}."),
  t(P4, "Factors and Multiples", 2, "What is the lowest common multiple of {a} and {b}?", { a: r(2, 12), b: r(2, 12) }, ["a < b", "gcd(a, b) < a"], "lcm(a, b)", "{answer}", "List the multiples of {a} and {b}: the first one they share is {answer}."),
  t(P4, "Factors and Multiples", 2, "What is the highest common factor of {a} and {b}?", { g: r(2, 9), x: r(1, 7), y: r(2, 9), a: calc("g * x"), b: calc("g * y") }, ["x < y", "gcd(x, y) == 1"], "g", "{answer}", "{a} = {g} × {x} and {b} = {g} × {y}, so the highest common factor is {answer}."),
  t(P4, "Factors and Multiples", 2, "What is the smallest multiple of {k} that is greater than {n}?", { k: r(3, 12), n: r(20, 150) }, ["n % k != 0"], "(floor(n / k) + 1) * k", "{answer}", "{n} ÷ {k} = {floor(n / k)} remainder {n % k}, so the next multiple is {floor(n / k) + 1} × {k} = {answer}."),
  t(P4, "Multiplication and Division", 1, "{total} ÷ {b} = ?", { b: r(2, 9), e: r(100, 999), total: calc("b * e") }, [], "e", "{answer}", "{total} ÷ {b} = {answer}."),
  t(P4, "Multiplication and Division", 2, "What is the remainder when {n} is divided by {b}?", { n: r(100, 999), b: r(3, 9) }, ["n % b != 0"], "n % b", "{answer}", "{n} = {floor(n / b)} × {b} + {answer}, so the remainder is {answer}."),
  t(P4, "Multiplication and Division", 2, "{name} has {n} beads and puts them into bags of {k}. How many bags are completely filled?", { name: NAMES, n: r(100, 900), k: r(6, 12) }, ["n % k != 0"], "floor(n / k)", "{answer}", "{n} ÷ {k} = {answer} remainder {n % k}, so {answer} bags are full.", 2),
  t(P4, "Fractions", 1, "Write {n}/{d} as a mixed number.", { d: r(2, 9), n: r(3, 45) }, ["n > d", "gcd(n, d) == 1"], "n / d", "{mixed(answer)}", "{n} ÷ {d} = {floor(n / d)} remainder {n % d}, so {n}/{d} = {mixed(answer)}."),
  t(P4, "Fractions", 2, "Find {a}/{d} of {n}.", { d: r(2, 9), a: r(1, 8), k: r(2, 12), n: calc("d * k") }, ["a < d", "gcd(a, d) == 1"], "a * k", "{answer}", "1/{d} of {n} is {k}, so {a}/{d} of {n} is {a} × {k} = {answer}."),
  t(P4, "Fractions", 3, "{a}/{b} + {c}/{d} = ? Give your answer in its simplest form.", { b: r(2, 6), k: pick(2, 3), d: calc("b * k"), a: r(1, 5), c: r(1, 17) }, ["a < b", "c < d", "gcd(a, b) == 1", "gcd(c, d) == 1"], "a / b + c / d", "{mixed(answer)}", "{a}/{b} = {a * k}/{d}, so {a * k}/{d} + {c}/{d} = {a * k + c}/{d} = {mixed(answer)}.", 2),
  t(P4, "Decimals", 1, "Round {x} to 1 decimal place.", { x: r(1, 99, 0.01) }, ["!isWhole(x * 10)"], "round(x, 1)", "{fixed(answer, 1)}", "Look at the hundredths digit to round {x} to {fixed(answer, 1)}."),
  t(P4, "Decimals", 1, "{a} + {b} = ?", { a: r(1, 50, 0.01), b: r(1, 50, 0.01) }, [], "round(a + b, 2)", "{answer}", "Line up the decimal points: {a} + {b} = {answer}."),
  t(P4, "Decimals", 2, "{x} × {k} = ?", { x: r(0.1, 9.9, 0.1), k: r(2, 9) }, [], "round(x * k, 2)", "{answer}", "{x} × {k} = {answer}."),
  t(P4, "Decimals", 2, "Write {n}/{d} as a decimal.", { d: pick(2, 4, 5, 10, 20, 25), n: r(1, 24) }, ["n < d", "gcd(n, d) == 1"], "n / d", "{answer}", "{n}/{d} = {100 * n / d}/100 = {answer}."),
  t(P4, "Area and Perimeter", 2, "The area of a rectangle is {A} cm². Its length is {l} cm. What is its breadth?", { l: r(5, 20), w: r(2, 12), A: calc("l * w") }, ["l > w"], "w", "{answer} cm", "Breadth = {A} ÷ {l} = {answer} cm."),
  t(P4, "Area and Perimeter", 2, "A figure is made of two rectangles. One is {a} cm by {b} cm, and the other is {c} cm by {d} cm. What is the total area of the figure?", { a: r(3, 12), b: r(2, 9), c: r(3, 12), d: r(2, 9) }, [], "a * b + c * d", "{answer} cm²", "{a} × {b} = {a * b} cm² and {c} × {d} = {c * d} cm², so the total is {answer} cm²."),
  t(P4, "Area and Perimeter", 3, "A square of side {s} cm is cut out of a rectangular card {l} cm by {w} cm. What is the area of the card left?", { l: r(10, 30), w: r(8, 20), s: r(2, 7) }, ["l > w", "s < w"], "l * w - s * s", "{answer} cm²", "{l} × {w} = {l * w} cm², and {l * w} − {s} × {s} = {answer} cm².", 2),
  t(P5, "Angles", 1, "Two angles lie on a straight line. One of them is {a}°. What is the other angle?", { a: r(15, 165, 5) }, [], "180 - a", "{answer}°", "Angles on a straight line add up to 180°, so 180° − {a}° = {answer}°."),
  t(P5, "Angles", 2, "Three angles meet at a point. Two of them are {a}° and {b}°. What is the third angle?", { a: r(40, 170, 5), b: r(40, 170, 5) }, [], "360 - a - b", "{answer}°", "Angles at a point add up to 360°, so 360° − {a}° − {b}° = {answer}°."),
  t(P4, "Angles", 1, "How many degrees are there in {k} right angles?", { k: r(2, 4) }, [], "90 * k", "{answer}°", "A right angle is 90°, so {k} right angles are {k} × 90° = {answer}°."),
  t(P4, "Angles", 2, "What fraction of a complete turn is {a}°?", { a: pick(45, 90, 120, 180, 270) }, [], "a / 360", "{frac(answer)}", "A complete turn is 360°, so {a}° is {a}/360 = {frac(answer)} of a turn."),
  t(P4, "Angles", 2, "How many degrees does the minute hand of a clock turn in {m} minutes?", { m: pick(5, 10, 15, 20, 30, 45) }, [], "6 * m", "{answer}°", "In 60 minutes it turns 360°, which is 6° a minute, so {m} × 6 = {answer}°."),
  t(P3, "Time", 1, "How many seconds are there in {m} minutes?", { m: r(2, 10) }, [], "60 * m", "{answer} seconds", "1 minute is 60 seconds, so {m} × 60 = {answer} seconds."),
  t(P3, "Time", 3, "Flight A takes {h1} h {m1} min. Flight B takes {h2} h {m2} min. How much longer does Flight A take? Give your answer in hours and minutes.", { h1: r(4, 9), m1: r(0, 55, 5), h2: r(1, 3), m2: r(5, 55, 5) }, ["(60 * h1 + m1 - 60 * h2 - m2) % 60 != 0"], "60 * h1 + m1 - 60 * h2 - m2", "{floor(answer / 60)} h {answer % 60} min", "Flight A is {60 * h1 + m1} min and Flight B is {60 * h2 + m2} min. The difference is {answer} min = {floor(answer / 60)} h {answer % 60} min.", 2),

  /* ---------- Primary 5 ---------- */
  t(P5, "Whole Numbers", 1, "Find the value of {a} + {b} × {c}.", { a: r(10, 99), b: r(2, 12), c: r(2, 12) }, [], "a + b * c", "{answer}", "Multiply first: {b} × {c} = {b * c}, then {a} + {b * c} = {answer}."),
  t(P5, "Whole Numbers", 2, "Find the value of ({a} + {b}) × {c} − {d}.", { a: r(5, 40), b: r(5, 40), c: r(2, 9), d: r(10, 99) }, ["(a + b) * c > d"], "(a + b) * c - d", "{answer}", "Brackets first: {a} + {b} = {a + b}. Then {a + b} × {c} = {(a + b) * c}, and {(a + b) * c} − {d} = {answer}."),
  t(P5, "Whole Numbers", 1, "{n} ÷ {k} = ?", { k: pick(10, 100, 1000), e: r(2, 999), n: calc("k * e") }, [], "e", "{answer}", "Dividing by {k} moves each digit to the right: {n} ÷ {k} = {answer}."),
  t(P5, "Fractions", 2, "{a}/{b} + {c}/{d} = ? Give your answer in its simplest form.", { b: r(2, 9), d: r(2, 9), a: r(1, 8), c: r(1, 8) }, ["b != d", "a < b", "c < d", "gcd(a, b) == 1", "gcd(c, d) == 1"], "a / b + c / d", "{mixed(answer)}", "Use the common denominator {lcm(b, d)}: {a}/{b} + {c}/{d} = {mixed(answer)}.", 2),
  t(P5, "Fractions", 2, "{a}/{b} × {c}/{d} = ? Give your answer in its simplest form.", { b: r(2, 9), d: r(2, 9), a: r(1, 8), c: r(1, 8) }, ["a < b", "c < d", "gcd(a, b) == 1", "gcd(c, d) == 1"], "a * c / (b * d)", "{frac(answer)}", "Multiply the numerators and the denominators: {a * c}/{b * d} = {frac(answer)}."),
  t(P5, "Fractions", 2, "{name} had ${n}. {name} spent {a}/{b} of it on a bag. How much money did {name} have left?", { name: NAMES, b: r(3, 8), a: r(1, 7), k: r(5, 20), n: calc("b * k") }, ["a < b", "gcd(a, b) == 1"], "n - n * a / b", "${answer}", "{a}/{b} of ${n} is ${n * a / b}, so ${n} − ${n * a / b} = ${answer} was left.", 2),
  t(P5, "Fractions", 1, "Write {n} ÷ {d} as a mixed number.", { d: r(2, 9), n: r(10, 60) }, ["n % d != 0"], "n / d", "{mixed(answer)}", "{n} ÷ {d} = {floor(n / d)} remainder {n % d} = {mixed(answer)}."),
  t(P5, "Decimals", 1, "{x} × {k} = ?", { k: pick(10, 100, 1000), x: r(0.01, 9.99, 0.01) }, [], "round(x * k, 3)", "{answer}", "Multiplying by {k} moves each digit to the left: {x} × {k} = {answer}."),
  t(P5, "Decimals", 1, "{x} ÷ {k} = ?", { k: pick(10, 100, 1000), x: r(1, 999, 0.1) }, [], "round(x / k, 4)", "{answer}", "Dividing by {k} moves each digit to the right: {x} ÷ {k} = {answer}."),
  t(P5, "Decimals", 1, "Write {g} g in kilograms.", { g: r(105, 9995, 5) }, [], "g / 1000", "{answer} kg", "1000 g = 1 kg, so {g} g = {g} ÷ 1000 = {answer} kg."),
  t(P5, "Decimals", 2, "{name} buys {n} kg of flour at ${money(p)} per kg. How much does {name} pay?", { name: NAMES, n: r(0.5, 5, 0.5), p: r(1.2, 4.8, 0.2) }, ["isWhole(n * p * 100)"], "round(n * p, 2)", "${money(answer)}", "{n} × ${money(p)} = ${money(answer)}.", 2),
  t(P5, "Percentage", 1, "Find {p}% of {n}.", { p: pick(5, 10, 15, 20, 25, 30, 50, 75), n: r(20, 500, 10) }, ["isWhole(n * p / 100)"], "n * p / 100", "{answer}", "{p}% of {n} = {p}/100 × {n} = {answer}."),
  t(P5, "Percentage", 1, "Write {a}/{b} as a percentage.", { b: pick(2, 4, 5, 10, 20, 25, 50), a: r(1, 49) }, ["a < b", "gcd(a, b) == 1"], "100 * a / b", "{answer}%", "{a}/{b} = {answer}/100 = {answer}%."),
  t(P5, "Percentage", 2, "A shirt costs ${c}. It is sold at a discount of {p}%. What is the sale price?", { c: r(20, 200, 5), p: pick(10, 15, 20, 25, 30, 40, 50) }, [], "c - c * p / 100", "${money(answer)}", "The discount is {p}% of ${c} = ${money(c * p / 100)}, so the sale price is ${money(answer)}.", 2),
  t(P5, "Percentage", 2, "There are {n} pupils in a hall. {g} of them are girls. What percentage of the pupils are boys?", { n: pick(20, 25, 40, 50, 200), g: r(5, 150) }, ["g < n", "isWhole(100 * (n - g) / n)"], "100 * (n - g) / n", "{answer}%", "There are {n} − {g} = {n - g} boys, and {n - g}/{n} = {answer}%."),
  t(P5, "Ratio", 1, "Write the ratio {a} : {b} in its simplest form.", { g: r(2, 9), x: r(1, 9), y: r(1, 9), a: calc("g * x"), b: calc("g * y") }, ["x != y", "gcd(x, y) == 1"], "x / y", "{x} : {y}", "Divide both by {g}: {a} : {b} = {x} : {y}."),
  t(P5, "Ratio", 2, "The ratio of red beads to blue beads is {x} : {y}. There are {red} red beads. How many blue beads are there?", { x: r(1, 9), y: r(1, 9), k: r(2, 12), red: calc("x * k") }, ["x != y", "gcd(x, y) == 1"], "y * k", "{answer}", "{x} units = {red}, so 1 unit = {k} and {y} units = {answer}."),
  t(P5, "Ratio", 2, "{name} and a friend share ${total} in the ratio {x} : {y}. How much does {name} get?", { name: NAMES, x: r(1, 9), y: r(1, 9), k: r(2, 25), total: calc("(x + y) * k") }, ["x != y", "gcd(x, y) == 1"], "x * k", "${answer}", "{x + y} units = ${total}, so 1 unit = ${k} and {name} gets {x} × ${k} = ${answer}.", 2),
  t(P5, "Area of Triangle", 1, "A triangle has a base of {b} cm and a height of {h} cm. What is its area?", { b: r(4, 24), h: r(3, 20) }, ["isWhole(b * h / 2)"], "b * h / 2", "{answer} cm²", "Area = 1/2 × {b} × {h} = {answer} cm²."),
  t(P5, "Area of Triangle", 2, "The area of a triangle is {A} cm². Its base is {b} cm. What is its height?", { b: r(4, 20), h: r(3, 20), A: calc("b * h / 2") }, ["isWhole(A)"], "h", "{answer} cm", "1/2 × {b} × height = {A}, so height = {A} × 2 ÷ {b} = {answer} cm."),
  t(P5, "Area of Triangle", 2, "A square of side {s} cm is cut along a diagonal into two triangles. What is the area of one triangle?", { s: r(4, 20) }, [], "s * s / 2", "{answer} cm²", "The square's area is {s * s} cm², and half of it is {answer} cm²."),
  t(P5, "Volume", 1, "A cuboid is {l} cm long, {w} cm wide and {h} cm high. What is its volume?", { l: r(3, 20), w: r(2, 12), h: r(2, 12) }, [], "l * w * h", "{answer} cm³", "Volume = {l} × {w} × {h} = {answer} cm³."),
  t(P5, "Volume", 2, "A cube has a volume of {v} cm³. What is the length of one edge?", { s: r(2, 12), v: calc("s * s * s") }, [], "s", "{answer} cm", "{s} × {s} × {s} = {v}, so each edge is {answer} cm."),
  t(P5, "Volume", 3, "A rectangular tank {l} cm by {w} cm is filled with water to a height of {h} cm. How many litres of water are in the tank?", { l: r(20, 60, 5), w: r(10, 40, 5), h: r(10, 40, 5) }, ["isWhole(l * w * h / 1000)"], "l * w * h / 1000", "{answer} ℓ", "{l} × {w} × {h} = {l * w * h} cm³ = {answer} ℓ, since 1000 cm³ = 1 ℓ.", 2),
  t(P5, "Angles", 2, "Two angles of a triangle are {a}° and {b}°. What is the third angle?", { a: r(20, 110, 5), b: r(20, 110, 5) }, ["a + b < 170"], "180 - a - b", "{answer}°", "The angles of a triangle add up to 180°, so 180° − {a}° − {b}° = {answer}°."),
  t(P5, "Rate", 1, "A machine prints {p} pages a minute. How many pages does it print in {m} minutes?", { p: r(8, 40), m: r(3, 15) }, [], "p * m", "{answer}", "{p} × {m} = {answer} pages."),
  t(P5, "Rate", 2, "{n} pens cost ${money(c)}. How much do {k} pens cost?", { n: r(2, 6), k: r(3, 12), u: r(0.5, 3, 0.1), c: calc("n * u") }, ["k != n"], "k * u", "${money(answer)}", "1 pen costs ${money(c)} ÷ {n} = ${money(u)}, so {k} pens cost ${money(answer)}.", 2),
  t(P5, "Rate", 2, "A tap fills {f} ℓ of water a minute. How long does it take to fill a tank of {v} ℓ?", { f: r(3, 15), m: r(4, 30), v: calc("f * m") }, [], "m", "{answer} minutes", "{v} ÷ {f} = {answer} minutes."),

  /* ---------- Primary 6 ---------- */
  t(P6, "Algebra", 1, "Find the value of {a}y + {b} when y = {y}.", { a: r(2, 9), b: r(1, 20), y: r(2, 12) }, [], "a * y + b", "{answer}", "{a} × {y} + {b} = {a * y} + {b} = {answer}."),
  t(P6, "Algebra", 1, "Simplify {a}x + {b}x − {c}x.", { a: r(2, 12), b: r(2, 12), c: r(1, 12) }, ["a + b > c + 1"], "a + b - c", "{answer}x", "{a} + {b} − {c} = {answer}, so the answer is {answer}x."),
  t(P6, "Algebra", 2, "{name} is n years old. {name}'s father is {k} times as old as {name}. What is the sum of their ages in terms of n?", { name: NAMES, k: r(3, 8) }, [], "k + 1", "{answer}n", "n + {k}n = {answer}n."),
  t(P6, "Algebra", 2, "Solve: {a}x + {b} = {c}", { a: r(2, 9), x: r(1, 12), b: r(1, 30), c: calc("a * x + b") }, [], "x", "x = {answer}", "{a}x = {c} − {b} = {c - b}, so x = {c - b} ÷ {a} = {answer}."),
  t(P6, "Fractions", 1, "{n} ÷ 1/{d} = ?", { n: r(2, 12), d: r(2, 9) }, [], "n * d", "{answer}", "Dividing by 1/{d} is the same as multiplying by {d}: {n} × {d} = {answer}."),
  t(P6, "Fractions", 2, "{a}/{b} ÷ {k} = ? Give your answer in its simplest form.", { b: r(2, 9), a: r(1, 8), k: r(2, 6) }, ["a < b", "gcd(a, b) == 1"], "a / (b * k)", "{frac(answer)}", "{a}/{b} ÷ {k} = {a}/{b} × 1/{k} = {frac(answer)}."),
  t(P6, "Fractions", 2, "A ribbon {l} m long is cut into pieces that are each {a}/{b} m long. How many pieces are there?", { b: r(2, 8), a: r(1, 7), l: r(2, 12) }, ["a < b", "gcd(a, b) == 1", "isWhole(l * b / a)"], "l * b / a", "{answer}", "{l} ÷ {a}/{b} = {l} × {b}/{a} = {answer} pieces."),
  t(P6, "Percentage", 2, "The price of a bag went up from ${a} to ${b}. What was the percentage increase?", { p: pick(5, 10, 15, 20, 25, 50), a: r(20, 400, 20), b: calc("a * (100 + p) / 100") }, ["isWhole(b)"], "p", "{answer}%", "The increase is ${b} − ${a} = ${b - a}, and {b - a}/{a} = {answer}%."),
  t(P6, "Percentage", 3, "After a {p}% discount, a watch costs ${s}. What was its price before the discount?", { p: pick(10, 20, 25, 30, 40, 50), o: r(20, 500, 20), s: calc("o * (100 - p) / 100") }, ["isWhole(s)"], "o", "${answer}", "${s} is {100 - p}% of the price, so 1% is ${s / (100 - p)} and 100% is ${answer}.", 2),
  t(P5, "Percentage", 2, "GST of 9% is added to a bill of ${b}. How much is the bill with GST?", { b: r(10, 500, 10) }, [], "b * 1.09", "${money(answer)}", "9% of ${b} is ${money(b * 0.09)}, so the total is ${money(answer)}."),
  t(P6, "Percentage", 2, "{p}% of a number is {v}. What is the number?", { p: pick(10, 20, 25, 40, 50, 75), n: r(20, 400, 20), v: calc("n * p / 100") }, ["isWhole(v)"], "n", "{answer}", "{p}% is {v}, so 1% is {v / p} and 100% is {answer}."),
  t(P6, "Ratio", 1, "Find the missing number: {a} : {b} = {c} : ?", { a: r(1, 9), b: r(1, 9), k: r(2, 9), c: calc("a * k") }, ["a != b"], "b * k", "{answer}", "{a} × {k} = {c}, so the missing number is {b} × {k} = {answer}."),
  t(P6, "Ratio", 2, "The ratio of {name}'s money to a friend's money is {x} : {y}. They have ${total} altogether. How much more money does the friend have than {name}?", { name: NAMES, x: r(1, 8), y: r(2, 9), k: r(3, 30), total: calc("(x + y) * k") }, ["x < y", "gcd(x, y) == 1"], "(y - x) * k", "${answer}", "{x + y} units = ${total}, so 1 unit = ${k}. The friend has {y - x} units more = ${answer}.", 2),
  t(P6, "Ratio", 3, "The ratio of boys to girls in a club is {x} : {y}. There are {diff} more girls than boys. How many children are in the club?", { x: r(1, 8), y: r(2, 9), k: r(2, 15), diff: calc("(y - x) * k") }, ["x < y", "gcd(x, y) == 1"], "(x + y) * k", "{answer}", "{y - x} units = {diff}, so 1 unit = {k}. There are {x + y} units = {answer} children.", 2),
  t(P6, "Average", 1, "Find the average of {a}, {b}, {c} and {d}.", { a: r(10, 99), b: r(10, 99), c: r(10, 99), d: r(10, 99) }, ["isWhole((a + b + c + d) / 4)"], "(a + b + c + d) / 4", "{answer}", "The total is {a + b + c + d}, and {a + b + c + d} ÷ 4 = {answer}."),
  t(P6, "Average", 2, "The average of 5 numbers is {m}. Four of the numbers are {a}, {b}, {c} and {d}. What is the fifth number?", { m: r(20, 60), a: r(10, 70), b: r(10, 70), c: r(10, 70), d: r(10, 70) }, ["5 * m - a - b - c - d > 0"], "5 * m - a - b - c - d", "{answer}", "The total of all 5 is {m} × 5 = {5 * m}, so the fifth is {5 * m} − {a + b + c + d} = {answer}."),
  t(P6, "Average", 3, "The average mass of {n} boys is {m} kg. Another boy with a mass of {x} kg joins them. What is the new average mass?", { n: r(3, 9), m: r(30, 50), x: r(25, 70) }, ["isWhole((n * m + x) / (n + 1))"], "(n * m + x) / (n + 1)", "{answer} kg", "The total mass was {n} × {m} = {n * m} kg, now {n * m + x} kg, and {n * m + x} ÷ {n + 1} = {answer} kg.", 2),
  t(P6, "Circles", 1, "Find the circumference of a circle with a diameter of {d} cm. Take π = 3.14.", { d: r(2, 30) }, [], "round(3.14 * d, 2)", "{answer} cm", "Circumference = π × d = 3.14 × {d} = {answer} cm."),
  t(P6, "Circles", 2, "Find the area of a circle with a radius of {rad} cm. Take π = 3.14.", { rad: r(2, 20) }, [], "round(3.14 * rad * rad, 2)", "{answer} cm²", "Area = π × r × r = 3.14 × {rad} × {rad} = {answer} cm²."),
  t(P6, "Circles", 2, "Find the area of a circle with a radius of {rad} cm. Take π = 22/7.", { rad: pick(7, 14, 21, 28, 35) }, [], "22 / 7 * rad * rad", "{answer} cm²", "Area = 22/7 × {rad} × {rad} = {answer} cm²."),
  t(P6, "Circles", 3, "A semicircle has a diameter of {d} cm. Find its perimeter. Take π = 3.14.", { d: r(4, 30, 2) }, [], "round(3.14 * d / 2 + d, 2)", "{answer} cm", "The curved edge is 3.14 × {d} ÷ 2 = {round(3.14 * d / 2, 2)} cm. Add the diameter: {round(3.14 * d / 2, 2)} + {d} = {answer} cm.", 2),
  t(P6, "Volume", 1, "A cuboid has a volume of {v} cm³. It is {l} cm long and {w} cm wide. What is its height?", { l: r(3, 15), w: r(2, 10), h: r(2, 12), v: calc("l * w * h") }, [], "h", "{answer} cm", "Height = {v} ÷ ({l} × {w}) = {v} ÷ {l * w} = {answer} cm."),
  t(P6, "Volume", 2, "A rectangular tank is {l} cm long and {w} cm wide. {add} cm³ of water is poured in. By how much does the water level rise?", { l: r(10, 50, 5), w: r(10, 40, 5), rise: r(1, 10), add: calc("l * w * rise") }, [], "rise", "{answer} cm", "The base area is {l} × {w} = {l * w} cm², so the level rises {add} ÷ {l * w} = {answer} cm."),
  t(P6, "Volume", 2, "How many cubes with edges of {e} cm can fit into a box {l} cm by {w} cm by {h} cm?", { e: r(2, 5), a: r(2, 8), b: r(2, 6), c: r(2, 6), l: calc("a * e"), w: calc("b * e"), h: calc("c * e") }, [], "a * b * c", "{answer}", "{l} ÷ {e} = {a}, {w} ÷ {e} = {b} and {h} ÷ {e} = {c}, so {a} × {b} × {c} = {answer} cubes."),
];

/** The starter templates for one level. */
export function startersFor(subject: string, level: string): TemplateSpec[] {
  return subject === STARTER_SUBJECT ? STARTER_TEMPLATES.filter((s) => s.level === level).map((s) => s.spec) : [];
}
