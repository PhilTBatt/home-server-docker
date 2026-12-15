import assert from "node:assert/strict";
import { test } from "node:test";
import { anotherPassLine, clipMsFor, compare, hearLeastMs, hearMostMs, hearReadyMs, hearSentences, mostPasses, mostSentences, passLine, loadSentences, readSentences, runHearTest, wordsOf, type HearDeps } from "./hear-test.js";
import { busyLine } from "./mic-test.js";

const card = { number: 3, device: "plughw:3,0", capture: "pcmC3D0c", mixer: "controlC3" };

function pretend(script: string) {
  return () => ({ command: process.execPath, args: ["-e", script] });
}

const talking = `const sound = Buffer.alloc(3200); for (let i = 0; i < 3200; i += 2) sound.writeInt16LE(i % 4 === 0 ? 2000 : -2000, i); process.stdout.write(sound); setInterval(() => {}, 1000);`;

function harness(changes: Partial<HearDeps> & { answers?: Array<string | null>; heard?: Array<string | Error> } = {}) {
  const said: string[] = [];
  const slept: number[] = [];
  const asked: number[] = [];
  const levels: unknown[] = [];
  const answers = [...(changes.answers ?? [null])];
  let call = 0;
  let clock = 0;
  const heard = changes.heard ?? ["Set a timer for 10 minutes", "show me the train"];
  const deps: HearDeps = {
    env: {},
    say: (line) => void said.push(line),
    sentences: ["Set a timer for ten minutes.", "Show me the trains."],
    toText: async (sound) => {
      asked.push(sound.length);
      const next = heard[call++ % heard.length];
      clock += 800;
      if (next instanceof Error) throw next;
      return next;
    },
    readLine: async () => answers.shift() ?? null,
    findCard: async () => card,
    setLevel: async (...args) => void levels.push(args),
    recorder: pretend(talking),
    sleep: async (ms) => void slept.push(ms),
    now: () => clock,
    clipMs: () => 600,
    ...changes,
  };
  return { deps, said, slept, asked, levels, run: () => runHearTest(deps) };
}

test("its built-in sentences are made up and few, and a sentence file is read line by line, skipping blanks and # lines, with limits that say what's wrong", () => {
  assert.deepEqual(readSentences(null), [...hearSentences]);
  assert.ok(hearSentences.length <= mostSentences);
  assert.deepEqual(readSentences("# my stations\nTrains from Example Road.\n\n  Show me the board for Sample Central.  \r\n"), ["Trains from Example Road.", "Show me the board for Sample Central."]);
  assert.equal(readSentences("\n# nothing\n"), "ears/hear-test.txt has no sentences in it, so put one on each line, or remove the file to use the 8 built-in ones");
  assert.equal(readSentences(Array.from({ length: 21 }, (_, at) => `Sentence ${at}.`).join("\n")), "ears/hear-test.txt has 21 sentences, but the test takes at most 20");
  assert.equal(readSentences(`Fine.\n${"a".repeat(201)}`), "sentence 2 in ears/hear-test.txt is longer than 200 characters, so split it");
  assert.equal(readSentences("Fine.\nBad\u0007one."), "sentence 2 in ears/hear-test.txt has a control character in it");
});

test("words are compared without case or punctuation, with numbers as words, so 10 and ten match", () => {
  assert.deepEqual(wordsOf("Hey, Jarvis! Set a timer for 10 minutes."), ["hey", "jarvis", "set", "a", "timer", "for", "ten", "minutes"]);
  assert.deepEqual(wordsOf("What’s 21 — and 'quoted' 7?"), ["what's", "twenty", "one", "and", "quoted", "seven"]);
  assert.deepEqual(wordsOf("   "), []);
});

test("comparing counts the words heard right, the ones missed or wrong, and the extra ones, and stars the wrong ones in what was heard", () => {
  assert.deepEqual(compare("Set a timer for ten minutes.", "Set a timer for 10 minutes"), { right: 6, total: 6, extra: 0, marked: "set a timer for ten minutes", missed: [] });
  assert.deepEqual(compare("Show me the trains.", "show me the train"), { right: 3, total: 4, extra: 0, marked: "show me the *train*", missed: ["trains"] });
  assert.deepEqual(compare("Hey Jarvis, stop.", "Hey Javis stop it now"), { right: 2, total: 3, extra: 2, marked: "hey *javis* stop *it* *now*", missed: ["jarvis"] });
  assert.deepEqual(compare("Put the music on.", "put music on"), { right: 3, total: 4, extra: 0, marked: "put music on", missed: ["the"] });
  assert.deepEqual(compare("Hello.", ""), { right: 0, total: 1, extra: 0, marked: "", missed: ["hello"] });
});

test("each recording's length grows with the sentence, between 4 and 10 seconds", () => {
  assert.equal(clipMsFor("Hi."), hearLeastMs);
  assert.equal(clipMsFor("Put some music on in the kitchen."), 2_000 + 7 * 500);
  assert.equal(clipMsFor("word ".repeat(40)), hearMostMs);
});

test("it records every sentence once, after showing it, then shows each beside what Whisper heard, with a score, and stops when asked", async () => {
  const run = harness();
  assert.equal(await run.run(), 0);
  assert.deepEqual(run.slept, [hearReadyMs, hearReadyMs]);
  assert.equal(run.asked.length, 2);
  assert.ok(run.asked.every((bytes) => bytes > 0));
  assert.ok(run.said.includes("(1 of 2) Say: Set a timer for ten minutes."));
  const pass = run.said.slice(run.said.indexOf("== Pass 1: what Whisper heard"));
  assert.deepEqual(pass.slice(0, 8), [
    "== Pass 1: what Whisper heard",
    "1. You said: Set a timer for ten minutes.",
    "   It heard: Set a timer for 10 minutes",
    "   6 of 6 words right.",
    "2. You said: Show me the trains.",
    "   It heard: show me the train",
    "   3 of 4 words right. Missed or wrong: trains. Its words, wrong ones in stars: show me the *train*.",
    "Pass 1: 9 of 10 words right (90%), 0 extra words, Whisper took a median of 0.8 s.",
  ]);
  assert.equal(run.said.at(-1), anotherPassLine);
  assert.equal(run.said.includes("== Every pass, on the same recordings"), false);
});

test("after Enter it plays the same recordings to Whisper again, up to five passes, then lists every pass together", async () => {
  const run = harness({ answers: ["", "", "", "", "", ""], heard: ["Set a timer for ten minutes", "Show me the trains"] });
  assert.equal(await run.run(), 0);
  assert.equal(run.asked.length, 2 * mostPasses);
  assert.deepEqual(new Set(run.asked).size, 1, "the same recordings each time");
  const summary = run.said.slice(run.said.indexOf("== Every pass, on the same recordings") + 1);
  assert.equal(summary.length, mostPasses);
  assert.equal(summary[0], passLine(1, { right: 10, total: 10, extra: 0, medianMs: 800, failed: 0 }));
  const stopped = harness({ answers: ["", "q"] });
  await stopped.run();
  assert.equal(stopped.asked.length, 4);
});

test("a sentence Whisper can't do counts as none right and says why, and a microphone that's busy or won't start stops the test", async () => {
  const run = harness({ heard: [new Error("Whisper took longer than 60 seconds"), "Show me the trains"] });
  await run.run();
  assert.ok(run.said.includes("   Whisper couldn't turn it into text: Whisper took longer than 60 seconds."), run.said.join("\n"));
  assert.ok(run.said.includes("Pass 1: 4 of 10 words right (40%), 0 extra words, 1 not turned into text, Whisper took a median of 0.8 s."), run.said.join("\n"));
  const busy = harness({ recorder: pretend(`process.stderr.write("arecord: main:850: audio open error: Device or resource busy"); process.exit(1);`) });
  assert.equal(await busy.run(), 1);
  assert.equal(busy.said.at(-1), busyLine);
  assert.equal(busy.asked.length, 0);
  const noCard = harness({ findCard: async () => Promise.reject(new Error("No sound devices were passed in")) });
  assert.equal(await noCard.run(), 1);
  assert.deepEqual(noCard.said, ["The hearing test didn't start: No sound devices were passed in."]);
});

test("only a missing sentence file means the built-in sentences; one that's there but can't be read stops the test, saying why", async () => {
  const missing = Object.assign(new Error("ENOENT: no such file or directory"), { code: "ENOENT" });
  const denied = Object.assign(new Error("EACCES: permission denied"), { code: "EACCES" });
  assert.deepEqual(await loadSentences(async () => Promise.reject(missing)), [...hearSentences]);
  assert.equal(await loadSentences(async () => Promise.reject(denied)), "couldn't read ears/hear-test.txt (EACCES: permission denied)");
  assert.deepEqual(await loadSentences(async () => "Trains from Example Road.\n"), ["Trains from Example Road."]);
});

test("the hearing test records through the channel ears takes, with none named as before, and a channel the card lacks stops it", { timeout: 30_000 }, async () => {
  const asked: unknown[] = [];
  const plain = harness({ answers: ["q"], recorder: (found, channel) => (asked.push(channel), pretend(`process.stdout.write(Buffer.alloc(3200)); setInterval(() => {}, 1000);`)()) });
  await runHearTest(plain.deps);
  assert.ok(asked.length > 0);
  assert.ok(asked.every((channel) => channel === null));
  const named: unknown[] = [];
  const run = harness({ answers: ["q"], recorder: (found, channel) => (named.push(channel), pretend(`process.stdout.write(Buffer.alloc(3200)); setInterval(() => {}, 1000);`)()) });
  run.deps.env = { ...run.deps.env, EARS_MIC_CHANNEL: "1", EARS_MIC_CHANNELS: "6" };
  await runHearTest(run.deps);
  assert.ok(named.length > 0);
  assert.ok(named.every((channel) => JSON.stringify(channel) === `{"take":1,"of":6}`));
  const bad = harness({ recorder: () => assert.fail("it recorded") });
  bad.deps.env = { ...bad.deps.env, EARS_MIC_CHANNEL: "7", EARS_MIC_CHANNELS: "6" };
  assert.equal(await runHearTest(bad.deps), 1);
  assert.match(bad.said.at(-1) ?? "", /^The hearing test didn't start: EARS_MIC_CHANNEL is 7, but the card's microphone has 6 channels/);
});
