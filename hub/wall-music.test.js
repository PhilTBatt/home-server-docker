// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { barCount, bars, clockOf, isWallMusic, musicShown, musicView } from "./wall-music.js";

/** @returns {import("./wall-music.js").WallMusic} */
function music() {
  return { progressMs: 92_000, durationMs: 238_000, device: "a computer", next: [{ title: "Harbour Light", by: "A Band" }] };
}

test("the music details are checked before they're drawn", () => {
  assert.equal(isWallMusic(music()), true);
  assert.equal(isWallMusic({ progressMs: null, durationMs: null, device: null, next: [] }), true);
  for (const bad of [null, [], { ...music(), progressMs: -1 }, { ...music(), durationMs: Infinity }, { ...music(), device: 4 }, { ...music(), device: "a".repeat(41) }, { ...music(), next: [{ title: 1, by: "x" }] }, { ...music(), next: [music().next[0], music().next[0], music().next[0], music().next[0]] }, { ...music(), next: "x" }]) assert.equal(isWallMusic(bad), false, JSON.stringify(bad));
});

test("times read as minutes and seconds, with hours for something long", () => {
  assert.deepEqual([clockOf(0), clockOf(92_400), clockOf(238_000), clockOf(3_725_000)], ["0:00", "1:32", "3:58", "1:02:05"]);
});

test("the song shows with its band, the kind of device, how far through it is, counting on from when the picture was made, never past its end", () => {
  assert.deepEqual(musicView({ title: "Northern Lights", by: "A Band" }, music(), 4_000), { title: "Northern Lights", line: "A Band \u00b7 playing on a computer", elapsed: "1:36", total: "3:58", fraction: 96_000 / 238_000, next: [{ title: "Harbour Light", by: "A Band" }] });
  assert.equal(musicView({ title: "x", by: "y" }, music(), 10_000_000).elapsed, "3:58", "never past the end");
  assert.equal(musicView({ title: "x", by: "y" }, music(), -5_000).elapsed, "1:32", "a wall clock behind the hub's doesn't count back");
  const bare = musicView({ title: "x", by: "y" }, { progressMs: null, durationMs: null, device: null, next: [] }, 0);
  assert.deepEqual([bare.line, bare.elapsed, bare.total, bare.fraction], ["y", "", "", 0]);
});

test("the music look is up only while a song plays with WALL_MUSIC on, and steps aside for a page, the middle, standby, the morning and bedtime", () => {
  const base = { music: music(), playing: { title: "x", by: "y" }, opened: false, middle: false, resting: false, morningOn: false, bedtime: false };
  assert.equal(musicShown(base), true);
  for (const over of [{ music: null }, { playing: null }, { opened: true }, { middle: true }, { resting: true }, { morningOn: true }, { bedtime: true }, { lookingUp: true }]) assert.equal(musicShown({ ...base, ...over }), false, JSON.stringify(over));
  assert.equal(musicShown({ ...base, lookingUp: false }), true);
});

test("the ring is 64 bars evenly round him, in two colours, each with its own beat", () => {
  assert.equal(bars.length, barCount);
  assert.equal(barCount, 64);
  assert.ok(bars.every((bar, i) => bar.angle === (i * 360) / 64 && bar.seconds >= 0.6 && bar.seconds <= 1.4 && bar.delay <= 0));
  assert.deepEqual([...new Set(bars.map((bar) => bar.tone))].sort(), ["purple", "warm"]);
});
