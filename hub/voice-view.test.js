// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { hubDownSays, isGeneralPage, shownGroups } from "./settings-view.js";
import { addFrom, clipAddress, engineWords, failedWords, hearFrom, isVoicePage, keptOrder, mostSaid, mostWord, newVoicesWords, noVoicesWords, onSlider, sliderWords, spelling, troubleSays, troubleWords, turnedDownWords, usedWords, useOf, voiceGroupId, voicesInOrder, voiceView, withVoice } from "./voice-view.js";

const butler = { id: "Abcd1234Efgh", name: "The Butler", about: "Dry and calm", made: true };
const other = { id: "Wxyz9876Mnop", name: "Second try", about: null, made: false };
const known = (/** @type {Record<string, unknown>} */ more = {}) => ({ jarvis: true, token: true, looking: false, state: "known", ageMs: 1000, engine: "elevenlabs", voices: [other, butler], pick: { id: butler.id, name: butler.name, steady: 50 }, trouble: null, code: null, usage: { month: "2026-12", characters: 12_300, most: 140_000, costEstimateUsd: 0.492 }, words: [{ word: "Cholmondeley", said: "chumley" }], ...more });
const page = (/** @type {Record<string, unknown>} */ more = {}) => /** @type {import("./voice-view.js").VoicePage} */ (/** @type {unknown} */ (known(more)));

test("the card takes only the shape the hub sends", () => {
  for (const good of [known(), known({ voices: null, pick: null, usage: null, words: null }), known({ engine: "kokoro" }), { jarvis: false, token: false, looking: false, state: "never" }, { jarvis: true, token: true, looking: true, state: "old" }]) assert.equal(isVoicePage(good), true, JSON.stringify(good));
  for (const bad of [null, [], {}, { state: "never" }, known({ jarvis: "yes" }), known({ looking: undefined }), known({ looking: "yes" }), known({ token: undefined }), known({ state: "new" }), known({ engine: "constructor" }), known({ engine: null }), known({ voices: [{ ...butler, id: "../x" }] }), known({ voices: [{ ...butler, name: "" }] }), known({ voices: [{ ...butler, name: "x".repeat(41) }] }), known({ voices: [{ ...butler, about: 7 }] }), known({ pick: { id: butler.id, name: "x", steady: 101 } }), known({ trouble: "toString" }), known({ trouble: undefined }), known({ code: undefined }), known({ code: "<b>x</b>" }), known({ code: "a".repeat(61) }), known({ usage: { characters: -1, most: 1, costEstimateUsd: 0 } }), known({ words: [{ word: "x" }] }), known({ words: "x" })]) assert.equal(isVoicePage(bad), false, JSON.stringify(bad));
});

test("the page has words for every trouble and every engine the hub can send, and the same limits", () => {
  const told = readFileSync(new URL("../api/src/modules/voice/told.ts", import.meta.url), "utf8");
  const listOf = (/** @type {string} */ name) => [...(new RegExp(`${name} = \\[([^\\]]*)\\]`).exec(told)?.[1] ?? "").matchAll(/"([^"]+)"/g)].map((one) => one[1]);
  assert.deepEqual(listOf("voiceTroubles"), Object.keys(troubleWords));
  assert.deepEqual(listOf("voiceEngines").filter((one) => one !== "elevenlabs"), Object.keys(engineWords));
  assert.equal(engineWords.off, `His voice is off, so he only writes. To turn it on, set JARVIS_VOICE to ${listOf("voiceEngines").filter((one) => one !== "elevenlabs" && one !== "off").join(", ")} or elevenlabs in his settings file on the server, then restart him.`);
  assert.ok(told.includes(`mostWord = ${mostWord};`) && told.includes(`mostSaid = ${mostSaid};`));
  for (const words of Object.values(troubleWords)) assert.match(words, /\.$/);
});

test("what the card shows goes by whether Jarvis is there and which voice he uses", () => {
  assert.deepEqual(voiceView({ jarvis: false, token: true, looking: false, state: "never" }), { line: "Start Jarvis to change his voice.", online: null, words: null });
  assert.equal(voiceView(page({ jarvis: false })).line, "Start Jarvis to change his voice.", "a stopped Jarvis can't be asked, even with his last news still here");
  assert.match(voiceView({ jarvis: true, token: true, looking: false, state: "old" }).line, /^Waiting for Jarvis/);
  const kokoro = voiceView(page({ engine: "kokoro", voices: null }));
  assert.match(kokoro.line, /^He's speaking with Kokoro, on the server\. .*set JARVIS_VOICE to elevenlabs and JARVIS_ELEVENLABS_KEY to a key from elevenlabs\.io, both in his settings file on the server, then restart him\.$/);
  assert.match(voiceView({ jarvis: false, token: false, looking: false, state: "never" }).line, /^Jarvis needs his own key to the hub first\. On the server, make JARVIS_API_TOKEN /, "said before Start Jarvis, since he may well be running");
  for (const words of [...Object.values(engineWords), ...Object.values(troubleWords), noVoicesWords([]), noVoicesWords(null)]) assert.doesNotMatch(words, /README|\.md/, "nothing sends him to a file of notes");
  assert.deepEqual([kokoro.online, kokoro.words?.length], [null, 1], "the words work with any voice");
  assert.match(voiceView(page({ engine: "piper" })).line, /^He's speaking with Piper/);
  assert.deepEqual([voiceView(page()).line, voiceView(page()).online?.voices?.length], ["", 2]);
});

test("voices he designed come first, and an empty list says where they're made", () => {
  assert.deepEqual(voicesInOrder([other, butler]).map((one) => one.name), ["The Butler", "Second try"]);
  assert.deepEqual(voicesInOrder(null), []);
  assert.match(noVoicesWords([]), /^No voices in the account yet\. Make one at elevenlabs\.io: .*Voice Design/);
  assert.match(noVoicesWords([]), /it shows here in a few seconds\.$/);
  assert.match(noVoicesWords(null), /couldn't be read/);
  assert.equal(noVoicesWords(null, true), "", "not said while he's still looking");
  assert.equal(noVoicesWords([butler]), "");
  const says = (/** @type {Record<string, unknown>} */ more) => troubleSays(/** @type {any} */ (known(more)));
  assert.deepEqual([says({ trouble: "no-voice", voices: [] }), says({ trouble: "no-voice" }), says({ trouble: "key", voices: [] }), says({})], ["", troubleWords["no-voice"], troubleWords.key, ""], "with none to pick from, picking one isn't the advice");
  assert.deepEqual([says({ voices: [other] }), says({ voices: [other], trouble: "key" }), says({ voices: null })], [troubleWords["voice-gone"], troubleWords.key, ""], "the voice in use has gone from the account, though he hasn't tried it since");
  assert.deepEqual([says({ trouble: "away", code: "unsupported_model" }), says({ trouble: "key", code: "invalid_api_key" })], [`${turnedDownWords} Their word for it: unsupported_model.`, `${troubleWords.key} Their word for it: invalid_api_key.`], "their own word for it, for when it has to be looked up");
  assert.equal(says({ voices: Array.from({ length: 60 }, () => other) }), "", "a full list may just have left it off");
});

test("a new list keeps the voices on screen where they are, with new ones after them, designed first, and says how many", () => {
  const made = { id: "Made1234Made", name: "Third try", about: null, made: true };
  const found = { id: "Libr1234Aaaa", name: "Alder", about: null, made: false };
  const names = (/** @type {string[]} */ shown, /** @type {any[] | null} */ voices) => keptOrder(shown, voices).map((one) => one.name);
  assert.deepEqual(names([], [other, butler]), ["The Butler", "Second try"], "nothing on screen yet, so designed ones come first");
  assert.deepEqual(names([butler.id, other.id], [found, made, other, butler]), ["The Butler", "Second try", "Third try", "Alder"]);
  assert.deepEqual(names([butler.id, other.id], [made, other]), ["Second try", "Third try"], "one that's gone from the account goes");
  assert.deepEqual(names([butler.id], null), []);
  assert.deepEqual([0, 1, 3].map(newVoicesWords), ["", "1 new voice, at the end of the list.", "3 new voices, at the end of the list."]);
});

test("the month's use reads as characters and a cost", () => {
  assert.equal(usedWords({ month: "2026-12", characters: 12_300, most: 140_000, costEstimateUsd: 0.492 }), "12,300 of 140,000 characters this month, about $0.49");
  assert.equal(usedWords({ month: "2026-12", characters: 90, most: 140_000, costEstimateUsd: 0.0036 }), "90 of 140,000 characters this month, under $0.01");
  assert.equal(usedWords({ month: "2026-12", characters: 0, most: 140_000, costEstimateUsd: 0 }), "0 of 140,000 characters this month, about $0.00");
  assert.equal(usedWords(null), "");
});

test("the voice in use says so only while the slider is where it was kept", () => {
  const pick = { id: butler.id, name: butler.name, steady: 52 };
  assert.deepEqual([onSlider(52), onSlider(53), onSlider(0), onSlider(100)], [50, 55, 0, 100]);
  assert.deepEqual([useOf(butler.id, pick, 50), useOf(butler.id, pick, 80), useOf(other.id, pick, 50), useOf(butler.id, null, 50)], ["in use", "moved", "other", "other"]);
  assert.deepEqual([0, 20, 50, 80, 100].map(sliderWords), ["as lively as he goes", "20 of 100, on the lively side", "halfway", "80 of 100, on the steady side", "as steady as he goes"]);
});

test("the boxes send only plain letters: how it sounds when it's typed, else the word as he says it now", () => {
  assert.deepEqual(hearFrom("Cholmondeley", " chumley "), { ask: { said: "chumley" } });
  assert.deepEqual(hearFrom("Cholmondeley", ""), { ask: { word: "Cholmondeley" } });
  assert.deepEqual(hearFrom(" ", ""), { why: "Type a word first." });
  assert.deepEqual(hearFrom("", "chum<b>ley"), { why: "Letters, spaces, dashes and apostrophes only." });
  assert.deepEqual(addFrom("Cholmondeley", "chumley"), { ask: { word: "Cholmondeley", said: "chumley" } });
  assert.deepEqual(addFrom("Cholmondeley", ""), { why: "Type the word, and how it sounds." });
  assert.deepEqual(addFrom("A1", "a one"), { why: "Letters, spaces, dashes and apostrophes only." });
  assert.equal(spelling("St Osyth\u2019s", 40), "St Osyth's");
});

test("a sound is only ever fetched from the hub's own clips, and a failure is said in words", () => {
  assert.equal(clipAddress({ clip: "0123456789abcdef" }), "/api/voice/clip/0123456789abcdef");
  for (const bad of [null, {}, { clip: "https://example.com/a.wav" }, { clip: "../../wall/voice/clip" }, { clip: 7 }]) assert.equal(clipAddress(bad), null, JSON.stringify(bad));
  assert.equal(failedWords({ error: "ElevenLabs didn't answer. Try again in a minute" }, 409), "ElevenLabs didn't answer. Try again in a minute.");
  assert.equal(failedWords(null, 500), "The hub replied 500.");
  assert.equal(failedWords("<html>", 502), hubDownSays);
  assert.equal(failedWords({ error: "Unauthorized" }, 401), "Log in on the hub page first, then come back.");
});

test("the card sits straight after the Sound group and the search finds it by voice, steadiness and pronounce", () => {
  const row = (/** @type {string} */ id, /** @type {string} */ name) => ({ id, name, value: "Kept", set: true, where: "Here.", link: null });
  const groups = [{ id: "switches", name: "Switches", about: "x", rows: [row("a1", "switches")] }, { id: "sound", name: "Sound", about: "x", rows: [row("voice", "Jarvis's voice: volume")] }, { id: "day", name: "Your day", about: "x", rows: [row("office", "office days")] }];
  assert.deepEqual(withVoice(groups, true).map((one) => one.id), ["switches", "sound", voiceGroupId, "day"]);
  assert.equal(withVoice(groups, false), groups);
  assert.deepEqual(withVoice([groups[0]], true).map((one) => one.id), ["switches", voiceGroupId]);
  assert.equal(isGeneralPage({ groups: withVoice(groups, true) }), true);
  for (const typed of ["voice", "his voice", "steadiness", "pronounce", "use this one", "differently", "jarvis's voice", "sound"]) assert.ok(shownGroups(withVoice(groups, true), typed).some((one) => one.id === voiceGroupId), typed);
  assert.deepEqual(shownGroups(withVoice(groups, true), "office").map((one) => one.id), ["day"]);
});
