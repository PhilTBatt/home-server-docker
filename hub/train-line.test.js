// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { drawTrack } from "./app-track.js";
import { endOf, gap, lineFrom, minuteAt, start, tripAt } from "./train-line.js";
import { standInCanvas } from "./wall-look-canvas-rig.js";

const leg = { leaves: "08:31", expected: "On time", platform: "2", cancelled: false, arrives: "09:02", arrivesExpected: "On time" };
const best = { leaves: "09:10", expected: "09:12", platform: "4", arrives: "09:30", arrivesExpected: "On time" };
const now = 8 * 60;

test("the line has where he gets on, where he changes and where he gets off, each at its real time", () => {
  const line = lineFrom({ to: "City", via: "Middle", legs: [{ ...leg, best }] }, now);
  assert.deepEqual(line?.stops.map((one) => [one.name, one.time, one.minute]), [["Platform 2", "08:31", 511], ["Middle", "09:02", 542], ["City", "09:30", 570]]);
  assert.deepEqual(line?.stops[1].then, { time: "09:12", minute: 552, where: "platform 4" });
  const straight = lineFrom({ to: "City", via: null, legs: [leg] }, now);
  assert.deepEqual(straight?.stops.map((one) => one.name), ["Platform 2", "City"]);
});

test("a cancelled train is left for the next one that runs, a late one is told, and times over midnight still go forwards", () => {
  const line = lineFrom({ to: "City", via: null, legs: [{ ...leg, cancelled: true }, { ...leg, leaves: "08:47", expected: "08:52" }] }, now);
  assert.deepEqual([line?.stops[0].time, line?.late, line?.off], ["08:52", true, false]);
  assert.equal(lineFrom({ to: "City", legs: [{ ...leg, cancelled: true }] }, now)?.off, true);
  const night = lineFrom({ to: "City", via: null, legs: [{ ...leg, leaves: "23:50", arrives: "00:20" }] }, 23 * 60 + 40);
  assert.deepEqual(night?.stops.map((one) => one.minute), [1430, 1460]);
});

test("with a time missing, or nothing read, there's no line to drag along", () => {
  for (const read of [null, undefined, {}, { locked: true }, { to: "City", legs: [] }, { to: "City", legs: [{ ...leg, leaves: "soon", expected: "Delayed" }] }, { to: "City", via: null, legs: [{ ...leg, arrives: null, arrivesExpected: null }] }, { to: "City", via: "Middle", legs: [{ ...leg, best: { ...best, arrives: null, arrivesExpected: null } }] }]) assert.equal(lineFrom(read, now), null);
});

test("dragging the train says the time and what's next all the way along", () => {
  const line = /** @type {import("./train-line.js").Line} */ (lineFrom({ to: "City", via: "Middle", legs: [{ ...leg, best }] }, now));
  assert.deepEqual([minuteAt(line, start), minuteAt(line, 0), minuteAt(line, endOf(line))], [480, 511, 570]);
  assert.deepEqual(tripAt(line, start / 2), { kick: "08:16", big: "In 15 min", sub: "Then the 08:31 comes in." });
  assert.deepEqual(tripAt(line, 0), { kick: "08:31", big: "Platform 2", sub: "You're in at 09:30." });
  assert.deepEqual(tripAt(line, gap / 2), { kick: "08:47", big: "Middle", sub: "Next, in 15 min." });
  assert.deepEqual(tripAt(line, gap), { kick: "09:02", big: "Change here", sub: "Middle, 10 min. Then the 09:12, platform 4." });
  assert.deepEqual(tripAt(line, endOf(line)), { kick: "09:30", big: "City", sub: "You're there." });
  let last = 0;
  for (let x = start; x <= endOf(line); x += 0.1) {
    assert.ok(minuteAt(line, x) >= last);
    last = minuteAt(line, x);
  }
});

test("the train is drawn where it's been dragged to, and says which way the line runs under a finger", () => {
  const line = /** @type {import("./train-line.js").Line} */ (lineFrom({ to: "City", via: "Middle", legs: [{ ...leg, best }] }, now));
  /** @type {any} */ (globalThis).document = { createElement: () => ({ getContext: () => standInCanvas().context }) };
  const at = { wide: 400, tall: 430, low: 142, high: 430, sharp: 1, p: 1, held: false };
  const canvas = /** @type {any} */ ({ width: 0, height: 0, getContext: () => standInCanvas().context });
  const [first, last] = [drawTrack(canvas, line, { ...at, x: start }), drawTrack(canvas, line, { ...at, x: endOf(line) })];
  assert.ok(first !== null && last !== null);
  assert.ok(first.ux > 0 && first.uy < 0 && last.x > first.x && last.y < first.y, "up and to the right");
  for (const one of [first, last]) assert.ok(one.x > 0 && one.x < 400 && one.y > 0 && one.y < 430);
  delete (/** @type {any} */ (globalThis).document);
});
