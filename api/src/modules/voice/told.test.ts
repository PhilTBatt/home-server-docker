import assert from "node:assert/strict";
import { test } from "node:test";
import { createVoiceTold, mostSaidWords, mostVoices, readSaidWord, readSpelling, readVoiceState, voiceEngines, voiceKeptMs, voiceTroubles, type VoiceState } from "./told.js";

const good: VoiceState = {
  engine: "elevenlabs",
  voices: [
    { id: "Abcd1234Efgh", name: "The Butler", about: "Dry, calm, British", made: true },
    { id: "Wxyz9876Mnop", name: "Second try", about: null, made: false },
  ],
  pick: { id: "Abcd1234Efgh", name: "The Butler", steady: 50 },
  trouble: null,
  code: null,
  usage: { month: "2026-12", characters: 12_300, most: 140_000, costEstimateUsd: 0.492 },
  words: [{ word: "Cholmondeley", said: "chumley" }],
};
const none: VoiceState = { engine: "kokoro", voices: null, pick: null, trouble: null, code: null, usage: null, words: null };

test("what Jarvis says about his voice is taken only as those seven things in their shape, or refused whole", () => {
  assert.deepEqual(readVoiceState(good), good);
  assert.deepEqual(readVoiceState(none), none);
  for (const engine of voiceEngines) assert.equal(readVoiceState({ ...none, engine })?.engine, engine);
  for (const trouble of voiceTroubles) assert.equal(readVoiceState({ ...good, trouble })?.trouble, trouble);
  assert.equal(readVoiceState({ ...good, trouble: "away", code: "unsupported_model" })?.code, "unsupported_model");
  const voice = (good.voices ?? [])[0];
  const usage = good.usage;
  const bad: unknown[] = [
    null,
    [],
    "voice",
    {},
    { ...good, key: "not-a-real-key" },
    { ...good, engine: "other" },
    { ...good, engine: null },
    { ...good, trouble: "The key abc was refused" },
    { ...good, code: "The key abc was refused" },
    { ...good, code: "key123" },
    { ...good, code: "a".repeat(61) },
    { ...good, code: "" },
    { ...good, code: undefined },
    { ...good, voices: {} },
    { ...good, voices: [{ ...voice, preview: "https://example.com/a.mp3" }] },
    { ...good, voices: [{ ...voice, id: "short" }] },
    { ...good, voices: [{ ...voice, id: "../../etc/passwd1" }] },
    { ...good, voices: [{ ...voice, name: "" }] },
    { ...good, voices: [{ ...voice, name: "\u202e\u200b" }] },
    { ...good, voices: [{ ...voice, name: 7 }] },
    { ...good, voices: [{ ...voice, about: 7 }] },
    { ...good, voices: [{ ...voice, made: "yes" }] },
    { ...good, voices: [voice, voice] },
    { ...good, voices: Array.from({ length: mostVoices + 1 }, (_, at) => ({ ...voice, id: `Voice${String(at).padStart(4, "0")}` })) },
    { ...good, pick: { ...good.pick, steady: 101 } },
    { ...good, pick: { ...good.pick, steady: 50.5 } },
    { ...good, pick: { ...good.pick, steady: "50" } },
    { ...good, pick: { id: "Abcd1234Efgh", steady: 50 } },
    { ...good, usage: { ...usage, month: "December" } },
    { ...good, usage: { ...usage, month: "2026-13" } },
    { ...good, usage: { ...usage, characters: -1 } },
    { ...good, usage: { ...usage, most: 1.5 } },
    { ...good, usage: { ...usage, costEstimateUsd: Number.NaN } },
    { ...good, usage: { ...usage, costEstimateUsd: -0.1 } },
    { ...good, usage: { ...usage, card: "x" } },
    { ...good, words: [{ word: "Cholmondeley", said: "chumley", at: 1 }] },
    { ...good, words: [{ word: "Cholmondeley", said: "<b>" }] },
    { ...good, words: [{ word: "a", said: "b" }, { word: "A", said: "c" }] },
    { ...good, words: Array.from({ length: mostSaidWords + 1 }, (_, at) => ({ word: `w${"x".repeat(at % 30)}${"abcdefghij"[Math.floor(at / 30)]}`, said: "b" })) },
    Object.assign(Object.create({ engine: "kokoro" }), { voices: null, pick: null, trouble: null, code: null, usage: null, words: null, more: 1 }),
  ];
  for (const body of bad) assert.equal(readVoiceState(body), null, JSON.stringify(body)?.slice(0, 160));
  const most = readVoiceState({ ...good, voices: Array.from({ length: mostVoices }, (_, at) => ({ ...voice, id: `Voice${String(at).padStart(4, "0")}` })) });
  assert.equal(most?.voices?.length, mostVoices);
});

test("a voice's name comes from a website, so hidden characters go and long ones are cut", () => {
  const read = readVoiceState({ ...good, voices: [{ id: "Abcd1234Efgh", name: `\u202eThe\n Butler ${"x".repeat(60)}`, about: "\u200b", made: true }] });
  assert.equal(read?.voices?.[0].name, `The Butler ${"x".repeat(29)}`);
  assert.equal(read?.voices?.[0].about, null);
});

test("a word and how it sounds are letters, spaces, dashes and apostrophes only, with curly apostrophes made straight", () => {
  assert.deepEqual(readSaidWord({ word: "  Cholmondeley ", said: "chum - lee" }), { word: "Cholmondeley", said: "chum - lee" });
  assert.deepEqual(readSaidWord({ word: "St Osyth\u2019s", said: "saint toosies" }), { word: "St Osyth's", said: "saint toosies" });
  assert.equal(readSpelling("caf\u0065\u0301", 40), "caf\u00e9");
  assert.equal(readSpelling("Stow\u2011on\u2010Wold", 40), "Stow-on-Wold");
  for (const bad of ["", "  ", "3rd", "-dash", "a.b", "a<b", "a/b", "a\u202eb", "x".repeat(41), 7, null]) assert.equal(readSpelling(bad, 40), null, String(bad));
});

test("the hub keeps it in memory for 15 minutes, then says it's old; before he's said anything it says never, and forgetting leaves nothing", () => {
  const told = createVoiceTold();
  assert.deepEqual(told.view(0), { state: "never" });
  assert.deepEqual(told.tell(good, 1000), { changed: true });
  assert.deepEqual(told.tell(good, 2000), { changed: false });
  assert.deepEqual(told.view(62_000), { state: "known", ageMs: 60_000, ...good });
  assert.equal(told.tell({ ...good, engine: "x" }, 63_000), null, "a bad one is refused and leaves the last");
  assert.equal(told.view(2000 + voiceKeptMs).state, "known");
  assert.deepEqual(told.view(2001 + voiceKeptMs), { state: "old" });
  told.tell(good, 5_000_000);
  told.forget();
  assert.deepEqual(told.view(5_000_001), { state: "never" });
});
