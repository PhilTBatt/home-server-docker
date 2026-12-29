import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rmdir, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createSaidWords, mostSaidWords, readSaidWords, refusedWord, saidNotLettersSay, saidWakeSay, saidWordsFile, saidWordsStore, sameWordSay, starterWords, tooManyWordsSay, wordNotLettersSay, wordUnsavedSay, type SaidWord, type SaidWordsStore } from "./said-words.js";

function heldStore(start: SaidWord[] = []): SaidWordsStore & { saves: SaidWord[][]; failing: boolean } {
  let held = start;
  const store = {
    saves: [] as SaidWord[][],
    failing: false,
    load: async () => held,
    save: async (words: readonly SaidWord[]) => {
      if (store.failing) throw new Error("disk full");
      held = [...words];
      store.saves.push(held);
    },
  };
  return store;
}

test("his words come first and win over the starter list, whatever case they're in", async () => {
  const words = await createSaidWords(heldStore([{ word: "Testholme", said: "tezzum" }]));
  assert.deepEqual(words.own(), [{ word: "Testholme", said: "tezzum" }]);
  assert.equal(words.all().length, starterWords.length + 1);
  assert.deepEqual(words.all()[0], { word: "Testholme", said: "tezzum" });
  assert.deepEqual(await words.add("keighley", "keith lee"), { added: { word: "keighley", said: "keith lee" } });
  assert.deepEqual(words.all().filter((one) => one.word.toLowerCase() === "keighley"), [{ word: "keighley", said: "keith lee" }], "the starter's own is put aside");
  assert.equal(await words.remove("KEIGHLEY"), true);
  assert.deepEqual(words.all().filter((one) => one.word.toLowerCase() === "keighley"), starterWords.filter((one) => one.word === "Keighley"), "and comes back when his goes");
});

test("adding the same word again changes it, taking one out says whether it was there, and whoever's listening hears each change", async () => {
  const store = heldStore();
  const words = await createSaidWords(store);
  let heard = 0;
  const stop = words.changed(() => heard++);
  const before = words.all();
  assert.equal(words.all(), before, "the same list until something changes");
  await words.add(" Test\u2019s  End ", "tess-tend");
  assert.deepEqual(words.own(), [{ word: "Test's End", said: "tess-tend" }]);
  await words.add("test's-end", "testy end");
  assert.deepEqual(words.own(), [{ word: "test's-end", said: "testy end" }]);
  assert.equal(await words.remove("nothing"), false);
  assert.equal(heard, 2);
  assert.equal(await words.remove("Test's End"), true);
  stop();
  await words.add("Testham", "tessum");
  assert.equal(heard, 3);
  assert.equal(store.saves.length, 4);
});

test("only letters, spaces, dashes and apostrophes go in, short enough, never his wake word, and never the word as it's spelt", async () => {
  const store = heldStore();
  const words = await createSaidWords(store);
  for (const [word, said, why] of [
    ["", "nothing", wordNotLettersSay],
    ["B52", "bee fifty two", wordNotLettersSay],
    ["x".repeat(41), "ex", wordNotLettersSay],
    ["<b>", "bee", wordNotLettersSay],
    ["-dash", "dash", wordNotLettersSay],
    ["Testham", "", saidNotLettersSay],
    ["Testham", "tess.um", saidNotLettersSay],
    ["Testham", "<break>", saidNotLettersSay],
    ["Testham", "x".repeat(61), saidNotLettersSay],
    ["Testham", "hey jarvis", saidWakeSay],
    ["Testham", "say hey-Jarvis now", saidWakeSay],
    ["Test-ham", "test  HAM", sameWordSay],
  ]) assert.deepEqual(await words.add(word, said), { refused: why }, `${word}: ${said}`);
  assert.deepEqual(store.saves, []);
  assert.deepEqual(await words.add("x".repeat(40), "y".repeat(60)), { added: { word: "x".repeat(40), said: "y".repeat(60) } });
  assert.deepEqual(await words.add("Tailham", "tail ham"), { added: { word: "Tailham", said: "tail ham" } }, "a space is a change he can hear");
});

test("a hundred at most, though one he has can still be changed", async () => {
  const letters = (n: number) => `${String.fromCharCode(97 + Math.floor(n / 26))}${String.fromCharCode(97 + (n % 26))}`;
  const full = Array.from({ length: mostSaidWords }, (_, n) => ({ word: `test${letters(n)}`, said: "tess" }));
  const words = await createSaidWords(heldStore(full));
  assert.equal(mostSaidWords, 100);
  assert.deepEqual(await words.add("onemore", "won more"), { refused: tooManyWordsSay });
  assert.deepEqual(await words.add("testaa", "tessa"), { added: { word: "testaa", said: "tessa" } });
  assert.equal(words.own().length, mostSaidWords);
});

test("when the file won't save nothing changes and nobody's told it did", async () => {
  const store = heldStore([{ word: "Testham", said: "tessum" }]);
  const words = await createSaidWords(store);
  let heard = 0;
  words.changed(() => heard++);
  store.failing = true;
  assert.deepEqual(await words.add("Testby", "tezby"), { refused: wordUnsavedSay });
  assert.equal(await words.remove("Testham"), false);
  assert.deepEqual([words.own(), heard], [[{ word: "Testham", said: "tessum" }], 0]);
  store.failing = false;
  assert.deepEqual(await words.add("Testby", "tezby"), { added: { word: "Testby", said: "tezby" } }, "and a failure doesn't stop the next");
});

test("two changes at once both stay", async () => {
  const words = await createSaidWords(heldStore());
  await Promise.all([words.add("Testham", "tessum"), words.add("Testby", "tezby")]);
  assert.deepEqual(words.own().map((one) => one.word), ["Testham", "Testby"]);
});

test("his file is his alone, written whole, and one with anything odd in it isn't used", async () => {
  const file = join(await mkdtemp(join(tmpdir(), "said-words-")), "data", "said-words.json");
  const words = await createSaidWords(saidWordsStore(file));
  assert.deepEqual(words.own(), [], "no file yet");
  await words.add("Testham", "tessum");
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  assert.equal(await readFile(file, "utf8"), '[{"word":"Testham","said":"tessum"}]\n');
  assert.deepEqual((await createSaidWords(saidWordsStore(file))).own(), [{ word: "Testham", said: "tessum" }], "there after a restart");
  await writeFile(file, "not json");
  assert.deepEqual((await createSaidWords(saidWordsStore(file))).own(), []);
  assert.match(saidWordsFile, /[\\/]data[\\/]said-words\.json$/);
  const good = { word: "Testham", said: "tessum" };
  assert.deepEqual(readSaidWords([good]), [good]);
  for (const odd of [null, {}, "x", [null], [[]], [{ word: "Testham" }], [{ ...good, extra: 1 }], [{ word: "Test1", said: "x" }], [{ word: " Testham", said: "tessum" }], [{ word: "Testham", said: "hey jarvis" }], [good, { word: "TESTHAM", said: "other" }], Array.from({ length: 101 }, (_, n) => ({ word: `test${String.fromCharCode(97 + Math.floor(n / 26))}${String.fromCharCode(97 + (n % 26))}`, said: "tess" }))]) assert.equal(readSaidWords(odd), null, JSON.stringify(odd).slice(0, 60));
});

test("one bad word in his file loses only that one, and the file as it was is kept before anything's written over it", async () => {
  const file = join(await mkdtemp(join(tmpdir(), "said-words-")), "said-words.json");
  const good = { word: "Testham", said: "tessum" };
  const text = JSON.stringify([good, { word: "Test1", said: "x" }]);
  await writeFile(file, text);
  const notes: string[] = [];
  const words = await createSaidWords(saidWordsStore(file, (line) => notes.push(line)));
  assert.deepEqual(words.own(), [good]);
  assert.match(notes.join(), /^1 of your said words couldn't be read/);
  await words.add("Exampleby", "exam bee");
  assert.equal(await readFile(`${file}.bad`, "utf8"), text);
  assert.equal(JSON.parse(await readFile(file, "utf8")).length, 2);
});

test("a file that couldn't be read at all is never written over", async () => {
  const file = join(await mkdtemp(join(tmpdir(), "said-words-")), "said-words.json");
  await mkdir(file);
  const notes: string[] = [];
  const words = await createSaidWords(saidWordsStore(file, (line) => notes.push(line)));
  assert.deepEqual([words.own(), notes.length], [[], 1]);
  assert.ok("refused" in (await words.add("Testham", "tessum")));
  await rmdir(file);
  assert.ok("refused" in (await words.add("Testham", "tessum")), "not until he's started again");
});

test("every word he starts with would pass his own rules, and none is there twice", () => {
  for (const one of starterWords) assert.equal(refusedWord(one.word, one.said), null, one.word);
  assert.equal(new Set(starterWords.map((one) => one.word.toLowerCase())).size, starterWords.length);
});
