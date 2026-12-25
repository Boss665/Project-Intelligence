/** Finding the words in a text for the spell checker (src/components/world/spelling). */

export interface Found {
  word: string;
  start: number;
  end: number;
}

const WORD = /[\p{Script=Latin}\p{M}\p{N}_]+(?:['’][\p{Script=Latin}\p{M}\p{N}_]+)*/gu;

/** Every word worth checking. Numbers, words with a digit in them and other scripts are left alone. */
export function wordsIn(text: string): Found[] {
  const found: Found[] = [];
  for (const match of text.matchAll(WORD)) {
    const word = match[0];
    if (/[\p{N}_]/u.test(word) || word.length < 2) continue;
    found.push({ word, start: match.index, end: match.index + word.length });
  }
  return found;
}

/** A word as the dictionary has it: a straight apostrophe. */
export const plain = (word: string) => word.replaceAll("’", "'").normalize("NFC");
/** A word as the person's own words are looked up: no case, and no 's. */
export const wordKey = (word: string) => plain(word).toLowerCase().replace(/'s$|(?<=s)'$/, "");

/** The -ise spelling of an -ize word, which British English also accepts: organize, organise. */
export const iseOf = (word: string) => word.replace(/iz(?=(e|ed|es|er|ers|ing|ation|ations|ational|able)$)/i, (z) => (z === "IZ" ? "IS" : "is"));

/** Every name and invented word that's right in this world, from its page names and the person's dictionary. */
export const knownWords = (names: string[]) => new Set(names.flatMap((name) => wordsIn(name).map((w) => wordKey(w.word))));
