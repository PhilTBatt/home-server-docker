import assert from "node:assert/strict";
import { test } from "node:test";
import { readConfig } from "./config.js";
import { beepsWithinMs, createBeepLabeller, createSounds, hearsIn, keptForMs, keptSounds, labelAgainMs, soundsFor, readSoundsSetting, sampleRate, soundLabels, toneOf, windowSamples, type Labeller } from "./sounds.js";

const token = "t".repeat(64);

function tone(hz: number, ms: number, amplitude = 6_000): Int16Array {
  const count = Math.round((ms / 1000) * sampleRate);
  const samples = new Int16Array(count);
  for (let i = 0; i < count; i++) samples[i] = Math.round(amplitude * Math.sin((2 * Math.PI * hz * i) / sampleRate));
  return samples;
}

function hush(ms: number, amplitude = 0): Int16Array {
  const count = Math.round((ms / 1000) * sampleRate);
  const samples = new Int16Array(count);
  let seed = 7;
  for (let i = 0; i < count; i++) {
    seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
    samples[i] = amplitude === 0 ? 0 : Math.round(((seed / 2_147_483_648) * 2 - 1) * amplitude);
  }
  return samples;
}

function joined(...parts: Int16Array[]): Int16Array {
  const all = new Int16Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
}

function mixed(one: Int16Array, two: Int16Array): Int16Array {
  return one.map((sample, i) => Math.max(-32_768, Math.min(32_767, sample + (two[i] ?? 0))));
}

function bytesOf(samples: Int16Array): Uint8Array {
  const bytes = new Uint8Array(samples.length * 2);
  const view = new DataView(bytes.buffer);
  samples.forEach((sample, i) => view.setInt16(i * 2, sample, true));
  return bytes;
}

function beeps(count: number, hz = 2_000, onMs = 300, offMs = 300): Int16Array {
  const parts: Int16Array[] = [];
  for (let i = 0; i < count; i++) parts.push(tone(hz, onMs), hush(offMs));
  return joined(...parts);
}

test("EARS_SOUNDS is off unless set to beeps, needs EARS_WAKE=on, and anything else stops ears, saying what it must be", () => {
  for (const value of [undefined, "", " ", "off", " off "]) assert.equal(readSoundsSetting(value, true), "off", String(value));
  assert.equal(readSoundsSetting(" beeps ", true), "beeps");
  for (const value of ["on", "yes", "BEEPS", "yamnet"]) assert.throws(() => readSoundsSetting(value, true), /EARS_SOUNDS must be off or beeps/, value);
  assert.throws(() => readSoundsSetting("beeps", false), /needs EARS_WAKE=on/);
  assert.equal("sounds" in readConfig({ EARS_TOKEN: token }), false);
  assert.equal("sounds" in readConfig({ EARS_TOKEN: token, EARS_SOUNDS: "off" }), false);
  assert.equal(readConfig({ EARS_TOKEN: token, EARS_MICROPHONE: "pretend", EARS_WAKE: "on", EARS_SOUNDS: "beeps" }).sounds, "beeps");
  assert.throws(() => readConfig({ EARS_TOKEN: token, EARS_MICROPHONE: "pretend", EARS_SOUNDS: "beeps" }), /needs EARS_WAKE=on/);
});

test("the labels are a fixed list of short lowercase words, the same as the hub's", () => {
  assert.deepEqual([...soundLabels], ["beeping", "doorbell", "knocking", "alarm", "dog"]);
});

test("a steady note is tonal and loud enough, while noise and silence aren't", () => {
  const note = toneOf(tone(2_000, 40));
  assert.ok(note.share > 0.9, String(note.share));
  assert.equal(note.bin, Math.round((2_000 * windowSamples) / sampleRate));
  assert.ok(note.level > 3_000);
  const noise = toneOf(hush(40, 6_000));
  assert.ok(noise.share < 0.2, String(noise.share));
  const silence = toneOf(hush(40));
  assert.equal(silence.share, 0);
  assert.equal(silence.level, 0);
  const faint = toneOf(tone(2_000, 40, 100));
  assert.ok(faint.level < 250);
});

test("three short beeps on one note make beeping, and two don't", () => {
  const labeller = createBeepLabeller();
  assert.deepEqual(labeller.push(beeps(2), 10_000), []);
  const more = createBeepLabeller();
  assert.deepEqual(more.push(beeps(3), 10_000), ["beeping"]);
});

test("noise, faint beeps, very short clicks, long notes, beeps buried in noise and beeps on different notes aren't beeping", () => {
  const cases: [string, Int16Array][] = [
    ["noise", hush(5_000, 6_000)],
    ["faint beeps", joined(...Array.from({ length: 4 }, () => joined(tone(2_000, 300, 100), hush(300))))],
    ["clicks", joined(...Array.from({ length: 6 }, () => joined(tone(2_000, 40), hush(300))))],
    ["three long notes", joined(tone(2_000, 3_000), hush(300), tone(2_000, 3_000), hush(300), tone(2_000, 3_000), hush(300))],
    ["beeps buried in loud noise", joined(...Array.from({ length: 4 }, () => joined(mixed(tone(2_000, 300, 1_500), hush(300, 6_000)), hush(300, 6_000))))],
    ["different notes", joined(tone(800, 300), hush(300), tone(2_000, 300), hush(300), tone(3_500, 300), hush(300))],
    ["a note under the band", joined(beeps(4, 200))],
  ];
  for (const [name, samples] of cases) assert.deepEqual(createBeepLabeller().push(samples, 10_000), [], name);
});

test("beeps spread wider than the window don't add up, and after a label it waits a minute before labelling again", () => {
  let at = 0;
  const spread = createBeepLabeller();
  for (let i = 0; i < 3; i++) {
    at += beepsWithinMs / 2 + 1_000;
    assert.deepEqual(spread.push(beeps(1), at), [], String(i));
  }
  const labeller = createBeepLabeller();
  assert.deepEqual(labeller.push(beeps(3), 1_000), ["beeping"]);
  assert.deepEqual(labeller.push(beeps(3), 5_000), []);
  assert.deepEqual(labeller.push(beeps(3), 1_000 + labelAgainMs + 5_000), ["beeping"]);
});

test("clearing the labeller forgets a run of beeps in progress", () => {
  const labeller = createBeepLabeller();
  assert.deepEqual(labeller.push(beeps(2), 1_000), []);
  labeller.clear();
  assert.deepEqual(labeller.push(beeps(1), 2_000), []);
});

test("the sounds keep the label, a number and the time only, give those after a number, and pass the sound on in whole windows whatever size it comes in", () => {
  let at = Date.parse("2026-11-30T10:00:00.000Z");
  const given: number[] = [];
  const lines: string[] = [];
  const fake: Labeller = {
    push(samples) {
      given.push(samples.length);
      return samples.length >= windowSamples * 2 ? ["beeping"] : [];
    },
    clear() {},
  };
  const sounds = createSounds(fake, () => at, (line) => lines.push(line));
  sounds.push(new Uint8Array(windowSamples * 2 - 1));
  assert.deepEqual(given, []);
  sounds.push(new Uint8Array(1));
  assert.deepEqual(given, [windowSamples]);
  sounds.push(new Uint8Array(windowSamples * 4 + 3));
  assert.deepEqual(given, [windowSamples, windowSamples * 2]);
  assert.deepEqual(sounds.read(0), { last: 1, sounds: [{ n: 1, label: "beeping", at: "2026-11-30T10:00:00.000Z" }] });
  assert.deepEqual(sounds.read(1), { last: 1, sounds: [] });
  assert.deepEqual(lines, ["Sound 1 labelled beeping."]);
  at += keptForMs + 1;
  assert.deepEqual(sounds.read(0), { last: 1, sounds: [] });
});

test("the sounds keep at most 20, and forgetting drops them all but keeps counting", () => {
  const fake: Labeller = { push: () => ["beeping"], clear() {} };
  const sounds = createSounds(fake, () => 1_000);
  for (let i = 0; i < keptSounds + 5; i++) sounds.push(new Uint8Array(windowSamples * 2));
  const read = sounds.read(0);
  assert.equal(read.sounds.length, keptSounds);
  assert.equal(read.last, keptSounds + 5);
  assert.equal(read.sounds[0].n, 6);
  sounds.forget();
  assert.deepEqual(sounds.read(0), { last: keptSounds + 5, sounds: [] });
});

test("real beeps through the sounds become one beeping, with the bytes as a microphone sends them", () => {
  let at = 50_000;
  const sounds = createSounds(createBeepLabeller(), () => at);
  const bytes = bytesOf(beeps(4));
  for (let from = 0; from < bytes.length; from += 3_201) {
    sounds.push(bytes.slice(from, from + 3_201));
    at += 100;
  }
  assert.deepEqual(sounds.read(0).sounds.map((one) => one.label), ["beeping"]);
});

test("while ears is muted or failed, asking for the sounds gives none and forgets the ones kept, so an unmute starts afresh", () => {
  const fake: Labeller = { push: () => ["beeping"], clear() {} };
  const sounds = createSounds(fake, () => 1_000);
  sounds.push(new Uint8Array(windowSamples * 2));
  for (const state of ["idle", "recording", "working"]) assert.equal(hearsIn(state), true, state);
  for (const state of ["muted", "failed"]) assert.equal(hearsIn(state), false, state);
  assert.equal(soundsFor(sounds, true, 0).sounds.length, 1);
  assert.deepEqual(soundsFor(sounds, false, 0), { last: 1, sounds: [] });
  assert.deepEqual(soundsFor(sounds, true, 0), { last: 1, sounds: [] });
});
