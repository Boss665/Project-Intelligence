/**
 * The rules the AI follows when it writes or reads questions, kept in one
 * place so the bank's generator, the fix-it rewrite, paper reading,
 * worksheets and templates all describe question types the same way.
 */
import type { Difficulty, QuestionType } from "@/lib/types";

/** One line naming every question type, for any prompt that asks for "type". */
export const QUESTION_TYPES_LINE =
  "Question types: mcq = four options, exactly one correct; short = a one-line answer such as a number with its unit or a word; " +
  "structured = needs working or several steps, optionally split into parts; open = answered in sentences (explain, describe, write); " +
  "word = a word problem: an everyday situation, told in a few sentences, that takes two or more steps of working to solve, optionally split into parts.";

/** What the AI is told when every question must be one type (or any). */
export const TYPE_LINE: Record<QuestionType | "any", string> = {
  any: "Use the question types this subject and level use in school papers, including word problems where the subject has them.",
  mcq: "Every question is mcq, with four options and exactly one correct.",
  short: "Every question is short: a one-line answer.",
  structured: "Every question is structured: working or several parts.",
  open: "Every question is open: answered in sentences.",
  word: "Every question is a word problem (type word).",
};

/** How many steps a word problem takes at each difficulty. */
const WORD_STEPS: Record<Difficulty, string> = { 1: "two steps", 2: "two or three steps", 3: "three or more steps" };

/**
 * How to write a good word problem. Sent whenever the AI may write one, so
 * they come out alike whichever screen asked for them.
 */
export function wordProblemRules(difficulty?: Difficulty) {
  return (
    "WORD PROBLEMS\n" +
    "- Set each one in a familiar everyday situation for a student at this level (shopping, cooking, travel, saving, sports, school events, building or measuring things), told in plain sentences.\n" +
    `- It takes ${difficulty ? WORD_STEPS[difficulty] : "two steps when easy, two or three when medium, three or more when hard"} of working; say what to find in one clear final question.\n` +
    "- Give every number the working needs, with realistic values and units (prices in dollars and cents, sensible lengths, times and quantities). Add no facts it doesn't need, except at most one in a hard question.\n" +
    "- Choose the numbers so the answer is the kind this level expects: a whole number for lower primary, money to the cent, fractions in simplest form.\n" +
    "- Parts (a), (b) may build on each other; each part asks for one thing.\n" +
    "- Vary names, places and situations between questions, and keep them free of stereotypes and upsetting topics.\n" +
    "- The answer gives the final value with its unit, then each step as a marking point (one mark per step); marks equal the number of steps.\n"
  );
}

/** The check every written question goes through before it's returned. */
export const ANSWER_CHECK =
  "Work out every answer step by step before you write it, and check it against the question: the numbers, units and option must match exactly. " +
  "Only use information the question gives.";
