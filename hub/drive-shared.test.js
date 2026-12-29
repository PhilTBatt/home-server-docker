// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { lookOf } from "./drive-rig.js";
import { bend, buttons, calm, mix, readLook, spotOf, sticksOf, stopWords, times, wheelNames } from "./drive-shared.js";

const examples = JSON.parse(readFileSync(new URL("./drive-examples.json", import.meta.url), "utf8"));
const python = readFileSync(new URL("./circuits/boards/drive_mix.py", import.meta.url), "utf8");

test("each wheel gets the share the examples say, for two wheels and for three", () => {
  assert.ok(examples.mix.length > 20);
  for (const one of examples.mix) assert.deepEqual(mix(one.wheels, one.drive, one.slide, one.spin), one.want, JSON.stringify(one));
});

test("on three wheels, forwards leaves the back wheel still, sideways turns it the other way, and spinning turns all three alike", () => {
  const [left, right, back] = mix("three", 1, 0, 0);
  assert.deepEqual([Math.sign(/** @type {number} */ (left)), Math.sign(/** @type {number} */ (right)), back], [1, -1, 0]);
  assert.deepEqual(mix("three", 0, 1, 0), [0.5, 0.5, -1]);
  assert.deepEqual(mix("three", 0, 0, 1), [1, 1, 1]);
  assert.equal(wheelNames.three.length, 3);
});

test("a tilt under the dead zone is nothing, and the rest is bent as the examples say", () => {
  for (const one of examples.bend) assert.equal(bend(one.value, one.dead, one.full, one.curve), one.want, JSON.stringify(one));
});

test("the Pico's copy has the same angles, dead zone rule and ramps", () => {
  assert.match(python, /^AT = \(-60, 60, 180\)$/m);
  assert.match(python, new RegExp(`up=${times.rampUpMs}, down=${times.rampDownMs}`));
});

test("a message is always whole and never past the ends", () => {
  assert.deepEqual(sticksOf({ boot: "9f3a1c2e", n: 1, kind: "keys", go: true, drive: 4, slide: Number.NaN }), { v: 1, boot: "9f3a1c2e", n: 1, kind: "keys", go: true, drive: 1, slide: 0, spin: 0, buttons: 0 });
});

test("an old picture slows the driving down, never to nothing", () => {
  assert.deepEqual([calm(null), calm(100), calm(250), calm(800), calm(5000)], [1, 1, 1, 0.4, 0.4]);
});

test("an echo is put where it was heard from", () => {
  assert.deepEqual(spotOf({ i: 1, a: 0, mm: 500, at: { x: 100, y: 0, turn: 90 }, ageMs: 0 }), { x: 600, y: 0 });
  assert.equal(spotOf({ i: 1, a: 0, mm: null, at: null, ageMs: 0 }), null);
});

test("no two buttons share a bit, and every stop has words", () => {
  const bits = Object.values(buttons);
  assert.equal(bits.reduce((all, bit) => all | bit, 0), bits.reduce((sum, bit) => sum + bit, 0));
  for (const words of Object.values(stopWords)) assert.ok(words.length > 3);
});

test("a look is read with what the motors are told or without it, and not with a list missing, a word for a yes, or either part left out", () => {
  const live = { told: [1727, 1273], felt: [true, null] };
  for (const good of [lookOf(), lookOf({ live, wiring: true })]) assert.deepEqual(readLook(good), good);
  for (const bad of [{ live: {} }, { live: "on" }, { live: 1 }, { live: { told: [0, 0] } }, { live: { told: [0, 0], felt: [true] } }, { live: undefined }, { wiring: 1 }, { wiring: null }]) assert.equal(readLook({ ...lookOf(), ...bad }), null, JSON.stringify(bad));
  for (const gone of ["live", "wiring"]) assert.equal(readLook(Object.fromEntries(Object.entries(lookOf()).filter(([name]) => name !== gone))), null, gone);
});
