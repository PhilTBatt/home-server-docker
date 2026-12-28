// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { beamDegrees, createMap, reachMm, ringsMm, seenFrom, spotsMost, stepMm, stepsMost, strengthOf } from "./drive-map.js";
import { fakeCanvas, lookOf } from "./drive-rig.js";

const colours = { back: "back", line: "line", soft: "soft", ink: "ink", accent: "accent", ghost: "ghost" };
/** @param {number} i @param {number} a @param {number | null} mm @param {number} [ageMs] @param {any} [at] */
const echo = (i, a, mm, ageMs = 0, at = { x: 0, y: 0, turn: 0 }) => ({ i, a, mm, at, ageMs });
const near = (/** @type {number} */ got, /** @type {number} */ want) => Math.abs(got - want) < 0.01;

test("a place is turned round so the robot always points up: what's ahead of it is above it, whichever way it faces", () => {
  assert.deepEqual(seenFrom({ x: 0, y: 500 }, null), { x: 0, y: 500 });
  const right = seenFrom({ x: 500, y: 0 }, { x: 0, y: 0, turn: 90 });
  assert.ok(near(right.x, 0) && near(right.y, 500), "turned a quarter clockwise, what was to its right is ahead");
  const left = seenFrom({ x: 100, y: 700 }, { x: 100, y: 200, turn: 90 });
  assert.ok(near(left.x, -500) && near(left.y, 0), "and what was ahead is to its left");
});

test("an echo is drawn once as an arc as wide as the beam, from where it was heard, fading over three seconds, and one that heard nothing isn't drawn", () => {
  const map = createMap();
  map.hear(lookOf({ echoes: [echo(1, 0, 600, 0), echo(2, 30, null, 0)] }), 0);
  const size = 200;
  const scale = (size / 2 - size * 0.01) / reachMm;
  const arcs = (/** @type {number} */ now) => {
    const { calls, context } = fakeCanvas();
    map.paint(context, size, now, colours);
    return calls.filter(([what, , , , , , , ink]) => what === "arc" && ink === "accent");
  };
  const [arc, ...more] = arcs(0);
  assert.deepEqual(more, []);
  const [, x, y, radius, from, to, strength] = /** @type {number[]} */ (/** @type {unknown} */ (arc));
  assert.ok(near(x, 100) && near(y, 100) && near(radius, 600 * scale) && near(strength, 1));
  assert.ok(near(((to - from) * 180) / Math.PI, beamDegrees * 2) && near((((from + to) / 2) * 180) / Math.PI, -90), "straight up, 15 degrees to each side");
  assert.ok(near(Number(arcs(1500)[0][6]), 0.5));
  assert.deepEqual([arcs(3000).length, map.busy(3001), strengthOf({ ageMs: 9000 })], [0, false, 0]);
});

test("the rings are at 25 and 50 centimetres", () => {
  const map = createMap();
  map.hear(lookOf(), 0);
  const { calls, context } = fakeCanvas();
  map.paint(context, 1000, 0, colours);
  const rings = calls.filter(([what, , , , , , , ink]) => what === "arc" && ink === "line").map((one) => Math.round((Number(one[3]) * reachMm) / 490));
  assert.deepEqual([rings, [...ringsMm]], [[250, 500], [250, 500]]);
});

test("the way it's come and what it's heard are kept, each once, and never past their most", () => {
  const map = createMap();
  for (let at = 0; at < 3; at++) map.hear(lookOf({ at: { x: 0, y: at * (stepMm - 1), turn: 0 }, echoes: [echo(1, 0, 600), echo(2, 0, 601)] }), at * 100);
  assert.deepEqual(map.kept(), { spots: 1, steps: 2, fresh: 2 }, "a step shorter than the least isn't one, and two echoes off one spot are one spot");
  let i = 2;
  for (let at = 0; at < stepsMost + 300; at++) map.hear(lookOf({ at: { x: 1000 + at * stepMm, y: at * stepMm, turn: 0 }, echoes: [echo(++i, 0, 100, 0, { x: at * 90, y: at * 90, turn: 0 }), echo(++i, 40, 900, 0, { x: at * 90, y: 0, turn: 0 })] }), 300 + at * 100);
  map.busy(300 + (stepsMost + 300) * 100);
  const kept = map.kept();
  assert.deepEqual([kept.steps, kept.spots], [stepsMost, spotsMost]);
  assert.ok(kept.fresh <= 62, `${kept.fresh} on the go`);
});

test("it starts again when the robot does, when it's another robot, and when drive mode's off", () => {
  const far = lookOf({ at: { x: 900, y: 900, turn: 0 }, echoes: [echo(50, 0, 600)] });
  const starts = [
    ["it came back to where it counts from, too quick to have driven", lookOf({ at: { x: 0, y: 0, turn: 0 }, echoes: [] })],
    ["the hub counts its echoes from the start again", lookOf({ at: { x: 900, y: 900, turn: 0 }, echoes: [echo(1, 0, null)] })],
    ["the pretend one", lookOf({ robot: { id: "login", name: "Pretend robot", pretend: true, there: true, ageMs: 0, backMs: null }, at: { x: 900, y: 900, turn: 0 }, echoes: [] })],
    ["off", lookOf({ on: false })],
  ];
  for (const [why, look] of /** @type {[string, import("./drive-shared.js").Look][]} */ (starts)) {
    const map = createMap();
    map.hear(far, 0);
    assert.equal(map.kept().spots, 1);
    map.hear(look, 100);
    assert.equal(map.kept().spots, 0, why);
  }
  const map = createMap();
  map.hear(far, 0);
  map.hear(lookOf({ robot: null, at: null }), 100);
  map.hear(lookOf({ at: { x: 905, y: 900, turn: 0 } }), 200);
  assert.equal(map.kept().spots, 1, "one that goes quiet for a moment keeps its map");
});
