import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { placeNames, trickyWords } from "./place-names.js";
import { withoutWakePhrase } from "./speech.js";

export type SaidWord = { word: string; said: string };
export type SaidWordsStore = { load(): Promise<SaidWord[]>; save(words: readonly SaidWord[]): Promise<void> };
export type SaidWords = {
  all(): readonly SaidWord[];
  own(): readonly SaidWord[];
  add(word: string, said: string): Promise<{ added: SaidWord } | { refused: string }>;
  remove(word: string): Promise<boolean>;
  changed(listener: () => void): () => void;
};

export const saidWordsFile = fileURLToPath(new URL("../data/said-words.json", import.meta.url));
export const mostSaidWords = 100;
export const mostWordChars = 40;
export const mostSaidChars = 60;
export const starterWords: readonly SaidWord[] = [...placeNames, ...trickyWords];

export const wordNotLettersSay = `A word can only have letters, spaces, dashes and apostrophes, and ${mostWordChars} characters at most.`;
export const saidNotLettersSay = `How it's said can only have letters, spaces, dashes and apostrophes, and ${mostSaidChars} characters at most.`;
export const saidWakeSay = "I can't say a word as my own wake word.";
export const sameWordSay = "That's the word spelt the usual way, so nothing would change. Spell it how it sounds.";
export const tooManyWordsSay = `I'm holding ${mostSaidWords} of your words already, so take one out first.`;
export const wordUnsavedSay = "I couldn't save that, so nothing's changed.";

const plainWords = /^\p{L}[\p{L}\p{M}' -]*$/u;

export function tidyWord(text: string): string {
  return text.normalize("NFC").replace(/[\u2018\u2019]/g, "'").replace(/[\u2010\u2011]/g, "-").replace(/\s+/g, " ").trim();
}

export function wordKey(word: string): string {
  return tidyWord(word).toLowerCase().replace(/[ -]+/g, " ");
}

export function sameWord(word: string, said: string): boolean {
  return wordKey(word) === wordKey(said);
}

function fits(text: string, most: number): boolean {
  return text.length <= most && plainWords.test(text);
}

export function canKeepWord(word: string): boolean {
  return fits(word, mostWordChars);
}

export function refusedWord(word: string, said: string): string | null {
  if (!fits(word, mostWordChars)) return wordNotLettersSay;
  if (!fits(said, mostSaidChars)) return saidNotLettersSay;
  if (withoutWakePhrase(said) !== said) return saidWakeSay;
  return sameWord(word, said) ? sameWordSay : null;
}

export function readSaidWords(value: unknown): SaidWord[] | null {
  if (!Array.isArray(value) || value.length > mostSaidWords) return null;
  const words: SaidWord[] = [];
  const seen = new Set<string>();
  for (const one of value as unknown[]) {
    if (typeof one !== "object" || one === null || Array.isArray(one)) return null;
    const { word, said, ...rest } = one as Record<string, unknown>;
    if (typeof word !== "string" || typeof said !== "string" || Object.keys(rest).length > 0) return null;
    if (tidyWord(word) !== word || tidyWord(said) !== said || refusedWord(word, said) !== null || seen.has(wordKey(word))) return null;
    seen.add(wordKey(word));
    words.push({ word, said });
  }
  return words;
}

function goodWords(value: unknown): SaidWord[] | null {
  if (!Array.isArray(value)) return null;
  return (value as unknown[]).reduce<SaidWord[]>((kept, one) => readSaidWords([...kept, one]) ?? kept, []);
}

export function saidWordsStore(path = saidWordsFile, note: (line: string) => void = () => {}): SaidWordsStore {
  let unread = false;
  return {
    async load() {
      let text: string;
      try {
        text = await readFile(path, "utf8");
      } catch (error) {
        unread = (error as NodeJS.ErrnoException).code !== "ENOENT";
        if (unread) note("your own said words couldn't be read, so only the built-in ones are used, and none can be added until he's restarted");
        return [];
      }
      let value: unknown = null;
      try {
        value = JSON.parse(text);
      } catch {}
      const words = goodWords(value);
      if (words !== null && words.length === (value as unknown[]).length) return words;
      try {
        await writeFile(`${path}.bad`, text, { mode: 0o600 });
        note(`${words === null ? "your said words file couldn't be read" : `${(value as unknown[]).length - words.length} of your said words couldn't be read`}, so the file as it was is kept as jarvis/data/said-words.json.bad`);
      } catch {
        unread = true;
        note("some of your said words couldn't be read or copied, so none can be added until he's restarted");
      }
      return words ?? [];
    },
    async save(words) {
      if (unread) throw new Error("The words saved before couldn't be read, so nothing is written over them");
      const next = `${path}.new`;
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      await writeFile(next, `${JSON.stringify(words)}\n`, { mode: 0o600 });
      await rename(next, path);
    },
  };
}

function withStarters(own: readonly SaidWord[]): readonly SaidWord[] {
  const his = new Set(own.map((one) => wordKey(one.word)));
  return [...own, ...starterWords.filter((one) => !his.has(wordKey(one.word)))];
}

export async function createSaidWords(store: SaidWordsStore = saidWordsStore()): Promise<SaidWords> {
  let own: readonly SaidWord[] = await store.load();
  let all = withStarters(own);
  const listeners = new Set<() => void>();
  let last: Promise<unknown> = Promise.resolve();
  const keep = async (next: readonly SaidWord[]): Promise<boolean> => {
    try {
      await store.save(next);
    } catch {
      return false;
    }
    own = next;
    all = withStarters(next);
    for (const listener of [...listeners]) listener();
    return true;
  };
  const inOrder = <T>(job: () => Promise<T>): Promise<T> => {
    const run = last.then(job);
    last = run.catch(() => undefined);
    return run;
  };
  return {
    all: () => all,
    own: () => own,
    add: (given, givenSaid) =>
      inOrder(async () => {
        const added: SaidWord = { word: tidyWord(given), said: tidyWord(givenSaid) };
        const refused = refusedWord(added.word, added.said);
        if (refused !== null) return { refused };
        const rest = own.filter((one) => wordKey(one.word) !== wordKey(added.word));
        if (rest.length >= mostSaidWords) return { refused: tooManyWordsSay };
        return (await keep([...rest, added])) ? { added } : { refused: wordUnsavedSay };
      }),
    remove: (given) =>
      inOrder(async () => {
        const rest = own.filter((one) => wordKey(one.word) !== wordKey(given));
        return rest.length < own.length && (await keep(rest));
      }),
    changed(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
