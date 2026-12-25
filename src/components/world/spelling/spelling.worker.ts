import nspell from "nspell";
import { iseOf, plain } from "@/lib/spelling";

/** Checks spelling away from the page, so loading the dictionary never holds up typing. Talked to by ./speller.ts. */
export type Ask = { files: { aff: string; dic: string } } | { check: string[] } | { suggest: string };
export type Tell = { ready: boolean } | { checked: Array<[word: string, right: boolean]> } | { suggested: string; words: string[] };

const tell = (message: Tell) => self.postMessage(message);
let spell: Promise<ReturnType<typeof nspell>>;

async function read(url: string) {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`The dictionary didn't load (${answer.status}).`);
  return answer.text();
}

self.addEventListener("message", async ({ data }: MessageEvent<Ask>) => {
  try {
    if ("files" in data) {
      spell = Promise.all([read(data.files.aff), read(data.files.dic)]).then(([aff, dic]) => nspell(aff, dic));
      await spell;
      return tell({ ready: true });
    }
    const speller = await spell;
    if ("check" in data) {
      const right = (word: string) => speller.correct(word) || (iseOf(word) !== word && speller.correct(iseOf(word)));
      // "Lantern's" is right when "Lantern" is.
      return tell({ checked: data.check.map((word) => [word, right(plain(word)) || right(plain(word).replace(/'s$/i, ""))]) });
    }
    const word = plain(data.suggest);
    // The first letter is rarely the wrong one, so "which" comes before "rich" for "wich".
    const off = (w: string) => Number(w[0]?.toLowerCase() !== word[0].toLowerCase());
    tell({ suggested: data.suggest, words: speller.suggest(word).sort((a, b) => off(a) - off(b)).slice(0, 5) });
  } catch {
    tell({ ready: false });
  }
});
