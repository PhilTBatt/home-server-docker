import assert from "node:assert/strict";
import { test } from "node:test";
import { readConfig } from "./config.js";
import { createLoudness, freshMs, loudnessOf, readLoudnessSetting } from "./loudness.js";

const token = "t".repeat(64);

test("a frame's level becomes a number from 0 to 100, on a decibel scale from -60 dB to -12 dB of full scale", () => {
  for (const [level, value] of [[0, 0], [-5, 0], [Number.NaN, 0], [32, 0], [33, 0], [Math.round(32_768 * 10 ** (-24 / 20)), 75], [32_768, 100], [99_999, 100], [Math.round(32_768 * 10 ** (-36 / 20)), 50], [Math.round(32_768 * 10 ** (-12 / 20)), 100]] as const) assert.equal(loudnessOf(level), value, String(level));
  for (let level = 0; level < 32_768; level += 97) {
    const value = loudnessOf(level);
    assert.ok(Number.isInteger(value) && value >= 0 && value <= 100, String(level));
    assert.ok(value <= loudnessOf(level + 97));
  }
});

test("EARS_LOUDNESS is off unless set to on, needs EARS_WAKE=on, and anything else stops ears, saying what it must be", () => {
  for (const value of [undefined, "", " ", "off", " off "]) assert.equal(readLoudnessSetting(value, true), false, String(value));
  assert.equal(readLoudnessSetting(" on ", true), true);
  assert.throws(() => readLoudnessSetting("yes", true), /EARS_LOUDNESS must be on or off, not "yes"/);
  assert.throws(() => readLoudnessSetting("on", false), /needs EARS_WAKE=on/);
  assert.equal(readConfig({ EARS_TOKEN: token }).loudness, undefined);
  assert.equal("loudness" in readConfig({ EARS_TOKEN: token, EARS_LOUDNESS: "off" }), false);
  assert.equal(readConfig({ EARS_TOKEN: token, EARS_MICROPHONE: "pretend", EARS_WAKE: "on", EARS_LOUDNESS: "on" }).loudness, true);
  assert.throws(() => readConfig({ EARS_TOKEN: token, EARS_MICROPHONE: "pretend", EARS_LOUDNESS: "on" }), /needs EARS_WAKE=on/);
});

test("the meter gives the average of the last three frames heard, and nothing once none came in the last half second", () => {
  let at = 1_000;
  const meter = createLoudness(() => at);
  assert.equal(meter.read(), null);
  meter.push([32_768, 32_768, 0, 0, 32_768]);
  assert.equal(meter.read(), 33);
  meter.push([32_768]);
  assert.equal(meter.read(), 67);
  at += freshMs - 1;
  assert.equal(meter.read(), 100);
  at += 1;
  assert.equal(meter.read(), null);
  meter.push([32_768]);
  meter.clear();
  assert.equal(meter.read(), null);
});

test("the meter keeps only numbers, a few at a time, never the sound", () => {
  let at = 0;
  const meter = createLoudness(() => at);
  for (let step = 0; step < 1_000; step++) {
    at += 100;
    meter.push([step]);
  }
  assert.equal(typeof meter.read(), "number");
  assert.deepEqual(Object.keys(meter).sort(), ["clear", "push", "read"]);
});
