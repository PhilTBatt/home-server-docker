import assert from "node:assert/strict";
import { test } from "node:test";
import { evenly, isStill, learn, trimmed, type Felt } from "./learn.js";
import { drawnShape, type ShapeName } from "./test-shapes.js";

const goes = [1, 2, 3, 4, 5];
const taught = (name: ShapeName) => ({ id: name, takes: goes.map((one) => drawnShape(name, { goes: one })) });

test("five goes at each are enough to tell a move drawn again, faster, slower, bigger or with a lean, from the others", () => {
  const known = learn([taught("circle"), taught("slash"), taught("zigzag")]);
  for (const name of ["circle", "slash", "zigzag"] as const) {
    for (const how of [{ goes: 8 }, { goes: 9, many: 34 }, { goes: 10, many: 62 }, { goes: 11, size: 1.1 }, { goes: 12, size: 0.5 }, { goes: 13, lean: 0.25 }]) assert.equal(known.guess(drawnShape(name, how)).is, name, `${name} ${JSON.stringify(how)}`);
  }
  assert.deepEqual(known.alike, []);
});

test("a shape it was never taught is none of them, even with only one move known", () => {
  assert.equal(learn([taught("circle"), taught("slash")]).guess(drawnShape("zigzag", { goes: 9 })).is, null);
  for (const name of ["slash", "zigzag"] as const) assert.equal(learn([taught("circle")]).guess(drawnShape(name, { goes: 9 })).is, null);
});

test("two moves drawn the same way are called alike, and neither is guessed between them", () => {
  const known = learn([taught("circle"), { id: "ring", takes: [6, 7, 8, 9, 10].map((one) => drawnShape("circle", { goes: one })) }, taught("slash")]);
  assert.deepEqual(known.alike, [["circle", "ring"]]);
  assert.equal(known.guess(drawnShape("circle", { goes: 14 })).is, null);
});

test("a hand held still is still however it leans, and nothing is guessed from it", () => {
  const still: Felt = Array.from({ length: 40 }, (_, at) => [20 + (at % 2), -10, 3] as const);
  assert.deepEqual([isStill(still), isStill([]), isStill([[1, 2, 3]]), isStill(drawnShape("slash"))], [true, true, true, false]);
  assert.equal(learn([taught("circle")]).guess(still).is, null);
  assert.equal(learn([]).guess(drawnShape("slash")).is, null);
});

test("the still part before and after a move is left out, and a shape is evened to as many points as asked", () => {
  const long = drawnShape("slash", { still: 30 });
  assert.ok(trimmed(long).length < long.length - 40);
  assert.equal(evenly([[0, 0, 0], [10, 20, -10]], 3).length, 3);
  assert.deepEqual(evenly([[0, 0, 0], [10, 20, -10]], 3), [[0, 0, 0], [5, 10, -5], [10, 20, -10]]);
  assert.equal(learn([taught("circle"), taught("slash")]).guess(long).is, "slash");
});
