import assert from "node:assert/strict";
import { test } from "node:test";
import { commaPauseMs, cutOf, noteCut, pauseAfter, quietAtEnd, quietLevelMost, sentencePauseMs, withPauses } from "./pauses.js";
import { phoneVoice } from "./phone.js";
import { saidProperly } from "./said-properly.js";
import { createSentences } from "./sentences.js";
import { soundFor, type SpeechEngine } from "./speech.js";

const rate = 1000;
const signal = new AbortController().signal;

function sound(loud: number, quiet: number, level = 0): Uint8Array {
  const made = new Uint8Array((loud + quiet) * 2);
  const view = new DataView(made.buffer);
  for (let at = 0; at < loud + quiet; at++) view.setInt16(at * 2, at < loud ? (at % 2 === 0 ? 8000 : -8000) : at % 2 === 0 ? level : -level, true);
  return made;
}

function engineOf(chunks: Uint8Array[], asked: string[] = []): SpeechEngine {
  return {
    name: "Test",
    sampleRate: rate,
    splitsSentences: false,
    async *speak(text) {
      for await (const piece of text) {
        asked.push(piece);
        yield* chunks;
      }
    },
    check: async () => void asked.push("checked"),
  };
}

const samples = async (chunks: Uint8Array[], text: string) => (await soundFor(withPauses(engineOf(chunks)), text, signal)).length / 2;

test("a sentence is followed by about 220 ms and a comma by about 120, a cut-off long piece by none", () => {
  assert.deepEqual([sentencePauseMs, commaPauseMs], [220, 120]);
  for (const text of ["Done.", "Is it?", "Now!", "Wait\u2026", "\"Quite.\"", "Here's the list:", "Shopping list", "(At last.)"]) assert.equal(pauseAfter(text), sentencePauseMs, text);
  for (const text of ["Well,", "It's on;", "Right then -", "Well, "]) assert.equal(pauseAfter(text), commaPauseMs, text);
  for (const text of ["", "  ", "...", "and so on ".repeat(30)]) assert.equal(pauseAfter(text), 0, text);
});

test("the quiet at the end of a sound is counted in samples, with a voice's faint hiss taken as quiet", () => {
  assert.equal(quietAtEnd(sound(50, 30)), 30);
  assert.equal(quietAtEnd(sound(50, 30, quietLevelMost)), 30);
  assert.equal(quietAtEnd(sound(50, 30, quietLevelMost + 1)), 0);
  assert.equal(quietAtEnd(sound(0, 30)), 30);
  assert.equal(quietAtEnd(new Uint8Array(0)), 0);
  const shifted = new Uint8Array(sound(5, 3).length + 1);
  shifted.set(sound(5, 3), 1);
  assert.equal(quietAtEnd(shifted.subarray(1)), 3, "wherever it starts in memory");
});

test("a sentence cut in two is left open: its first clause gets a comma, not a full stop, and a cut between words gets nothing", () => {
  const start = createSentences({ start: "clause" });
  const [clause] = start.push("Good morning to you all, it's a cold one.");
  assert.equal(clause, "Good morning to you all", "the caption is as it was");
  assert.equal(saidProperly(clause), "Good morning to you all,");
  assert.equal(pauseAfter(clause), commaPauseMs);
  const long = createSentences({ start: "sentence", maxChars: 60 });
  const pieces = [...long.push("The kettle is on, and the toast is nearly done which is about time given how late it all is.\nShopping for later\n"), ...long.end()];
  assert.deepEqual(pieces.map((piece) => saidProperly(piece)), ["The kettle is on,", "and the toast is nearly done which is about time given how", "late it all is.", "Shopping for later."]);
  assert.deepEqual(pieces.map(pauseAfter), [commaPauseMs, 0, sentencePauseMs, sentencePauseMs]);
  assert.equal(pauseAfter(`Done. ${clause}`), commaPauseMs, "joined on to the sentence before it");
  for (let n = 0; n < 70; n++) noteCut(`filler ${n}`, true);
  assert.equal(cutOf(clause), null, "only the latest are remembered");
});

test("an engine that stops dead is topped up to the pause, and one that leaves enough gets nothing", async () => {
  assert.equal(await samples([sound(500, 0)], "Done."), 720);
  assert.equal(await samples([sound(500, 100)], "Done."), 720);
  assert.equal(await samples([sound(500, 100)], "Well,"), 620);
  assert.equal(await samples([sound(500, 300)], "Done."), 800);
  const enough = sound(500, 220);
  assert.equal(await soundFor(withPauses(engineOf([enough])), "Done.", signal), enough, "the very same sound");
  const made = await soundFor(withPauses(engineOf([sound(500, 0)])), "Done.", signal);
  assert.deepEqual(made.subarray(0, 1000), sound(500, 0), "what he said is untouched");
  assert.ok(made.subarray(1000).every((byte) => byte === 0));
});

test("quiet split across an engine's chunks is added up, and the pause goes on the last chunk, never as one of its own", async () => {
  const chunks: number[] = [];
  const engine = withPauses(engineOf([sound(400, 50), sound(0, 60), sound(0, 10)]));
  for await (const chunk of engine.speak((async function* () { yield "Done."; })(), signal)) chunks.push(chunk.length / 2);
  assert.deepEqual(chunks, [450, 60, 110]);
});

test("every sound that comes out has whole samples, even when an engine cuts one in half", async () => {
  const whole = sound(20, 0);
  const engine = withPauses(engineOf([whole.slice(0, 7), whole.slice(7, 8), whole.slice(8, 33), whole.slice(33)]));
  const pieces: Uint8Array[] = [];
  for await (const chunk of engine.speak((async function* () { yield "Done."; })(), signal)) pieces.push(chunk);
  assert.ok(pieces.every((piece) => piece.length % 2 === 0));
  assert.deepEqual(Buffer.concat(pieces).subarray(0, 40), Buffer.from(whole));
  assert.equal(Buffer.concat(pieces).length, 480);
  assert.equal((await soundFor(withPauses(engineOf([sound(20, 0), new Uint8Array(1)])), "Done.", signal)).length % 2, 0, "a stray byte at the end is dropped");
});

test("each piece gets its own pause, no sound stays no sound, and the check goes through", async () => {
  const asked: string[] = [];
  const engine = withPauses(engineOf([sound(10, 0)], asked));
  const lengths: number[] = [];
  for await (const chunk of engine.speak((async function* () { yield "Well,"; yield "done."; })(), signal)) lengths.push(chunk.length / 2);
  assert.deepEqual(lengths, [130, 230]);
  await engine.check(signal);
  assert.deepEqual(asked, ["Well,", "done.", "checked"]);
  assert.deepEqual([engine.name, engine.sampleRate, engine.splitsSentences], ["Test", rate, false]);
  await assert.rejects(soundFor(withPauses(engineOf([])), "Done.", signal), /sent no sound/);
});

test("the phone gets one whole sound a sentence, pause and all", async () => {
  const wavs: number[] = [];
  assert.equal(await phoneVoice(withPauses(engineOf([sound(100, 0)])), "One thing. Then another.", signal, true, async (wav) => void wavs.push(wav.length)), 2);
  assert.deepEqual(wavs, [44 + 640, 44 + 640]);
});
