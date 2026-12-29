import assert from "node:assert/strict";
import { test } from "node:test";
import { readScreen, readShow, readShown } from "./read.js";

const corner = { x: 0.1, y: 0.2 };
const ring = (count: number, point: unknown = corner) => ({ show: { kind: "ring", points: Array.from({ length: count }, () => point) } });
const dot = (more: object = {}) => ({ show: { kind: "dot", x: 0.5, y: 0.5, r: 0.02, ...more } });

test("each thing it can show is read as it was sent, to the ends of its reach", () => {
  for (const good of [{ show: { kind: "ready" } }, { show: { kind: "dark" } }, dot(), dot({ x: 0, y: 1, r: 0.002 }), dot({ r: 0.2 }), ring(3), ring(64), ring(3, { x: -0.5, y: 1.5 })]) assert.deepEqual(readShow(good), good.show);
});

test("anything else to show is refused: an extra key, a number out of reach or none at all, and too few or too many points", () => {
  const bad = [
    null, [], "dark", {}, { kind: "dark" }, { show: null }, { show: [] }, { show: { kind: "on" } }, { show: { kind: "ready" }, more: 1 }, { show: { kind: "dark", x: 1 } },
    dot({ x: -0.01 }), dot({ x: 1.01 }), dot({ y: -0.01 }), dot({ y: 1.01 }), dot({ r: 0.0019 }), dot({ r: 0.21 }), dot({ x: "0.5" }), dot({ y: null }), dot({ r: Number.NaN }), dot({ x: Infinity }), dot({ colour: "red" }), { show: { kind: "dot", x: 0.5, y: 0.5 } },
    ring(2), ring(65), ring(3, { x: 0.1 }), ring(3, { ...corner, z: 1 }), ring(3, { x: -0.51, y: 0 }), ring(3, { x: 0, y: 1.51 }), ring(3, { x: "0", y: 0 }), ring(3, null), { show: { kind: "ring", points: "abc" } }, { show: { ...ring(3).show, r: 0.1 } },
  ];
  for (const one of bad) assert.equal(readShow(one), null, JSON.stringify(one));
});

test("a screen says its own id, its size in whole pixels and what it's painted, and nothing more", () => {
  const screen = { id: "abcd-1234", width: 1920, height: 1080, seen: 0 };
  for (const more of [{}, { id: "a".repeat(40) }, { width: 100, height: 8000 }, { seen: 1_800_000_000_000 }]) assert.deepEqual(readScreen({ ...screen, ...more }), { ...screen, ...more });
  for (const more of [{ id: "abcd-12" }, { id: "a".repeat(41) }, { id: "ABCD-1234" }, { id: 12345678 }, { id: "abcd-1234\n" }, { width: 99 }, { height: 8001 }, { width: 800.5 }, { height: "1080" }, { seen: -1 }, { seen: 1.5 }, { seen: null }, { more: 1 }]) assert.equal(readScreen({ ...screen, ...more }), null, JSON.stringify(more));
  assert.equal(readScreen({ id: "abcd-1234", width: 1920, height: 1080 }), null);
});

test("what's asked after is one whole number", () => {
  assert.equal(readShown({ seq: 7 }), 7);
  for (const bad of [null, {}, 7, { seq: "7" }, { seq: -1 }, { seq: 1.5 }, { seq: 7, more: 1 }]) assert.equal(readShown(bad), null, JSON.stringify(bad));
});
