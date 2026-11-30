import assert from "node:assert/strict";
import { test } from "node:test";
import { axes, beamOf, cast, itemWords } from "./beam.js";
import type { Item, Projector, RoomSize } from "./settings.js";

const room: RoomSize = { width: 400, depth: 500, height: 250 };
const projector: Projector = { x: 200, y: 400, z: 120, aim: 0, tilt: 0, throw: 1.2, parts: [] };
const desk: Item = { id: "desk1", kind: "desk", name: "", x: 200, y: 100, z: 0, width: 140, depth: 70, height: 75, turn: 0 };

function near(actual: number, expected: number, within = 0.11): void {
  assert.ok(Math.abs(actual - expected) <= within, `${actual} isn't near ${expected}`);
}

test("aim 0 faces the back wall, 90 the right wall, 180 the front and 270 the left, and tilt 90 faces the ceiling, with right and up square to forward", () => {
  for (const [aim, x, y] of [
    [0, 0, -1],
    [90, 1, 0],
    [180, 0, 1],
    [270, -1, 0],
  ]) {
    const { forward, right, up } = axes(aim, 0);
    near(forward[0], x, 1e-9);
    near(forward[1], y, 1e-9);
    near(up[2], 1, 1e-9);
    near(forward[0] * right[0] + forward[1] * right[1] + forward[2] * right[2], 0, 1e-9);
  }
  near(axes(0, 0).right[0], 1, 1e-9);
  near(axes(0, 90).forward[2], 1, 1e-9);
  const { forward, right, up } = axes(37, 21);
  near(forward[0] * up[0] + forward[1] * up[1] + forward[2] * up[2], 0, 1e-9);
  near(right[0] * up[0] + right[1] * up[1] + right[2] * up[2], 0, 1e-9);
});

test("a straight beam lands on the back wall at the lens height, as wide as the distance over the throw ratio, 16 by 9, and fits", () => {
  const { beam, why } = beamOf(projector, room, []);
  assert.equal(why, null);
  assert.ok(beam !== null);
  assert.deepEqual(beam.centre, { x: 200, y: 0, z: 120, on: "back wall", item: null });
  assert.deepEqual([beam.distance, beam.width, beam.height, beam.surface, beam.fits], [400, 333, 188, "back wall", true]);
  assert.deepEqual(beam.landsOn, ["back wall"]);
  near(beam.corners[0].x, 200 - 333.3 / 2, 0.2);
  near(beam.corners[0].z, 120 + 187.5 / 2, 0.2);
  assert.ok(beam.corners.every((corner) => corner.y === 0 && corner.on === "back wall"));
});

test("a picture too big for the wall spills onto the ceiling and the side walls, and doesn't fit", () => {
  const { beam } = beamOf({ ...projector, throw: 0.4 }, room, []);
  assert.ok(beam !== null);
  assert.equal(beam.fits, false);
  assert.equal(beam.surface, "back wall");
  assert.deepEqual(beam.landsOn, ["back wall", "left wall", "right wall"]);
});

test("something in the way catches the beam: a desk in front of a low projector, by its name or kind", () => {
  const low = { ...projector, z: 60, tilt: -5 };
  const { beam } = beamOf(low, room, [desk]);
  assert.ok(beam !== null);
  assert.equal(beam.centre.on, "item");
  assert.equal(beam.centre.item, "desk1");
  assert.equal(beam.surface, "desk");
  near(beam.centre.y, 135, 0.2);
  assert.equal(beamOf(low, room, [{ ...desk, name: "Work desk" }]).beam?.surface, "Work desk");
  assert.equal(itemWords({ kind: "tv-stand", name: "" }), "TV stand");
});

test("a turned item swaps its width and depth, and an item the projector sits inside doesn't block it", () => {
  const turned = { ...desk, turn: 90 as const, y: 300, z: 100, height: 40 };
  assert.equal(cast([200, 400, 120], [0, -1, 0], room, [turned]).y, 370);
  const shelf: Item = { id: "s", kind: "shelf", name: "", x: 200, y: 400, z: 0, width: 80, depth: 30, height: 200, turn: 0 };
  assert.equal(cast([200, 400, 120], [0, -1, 0], room, [shelf]).on, "back wall");
});

test("pointed up it lands on the ceiling, and pointed down on the floor", () => {
  assert.equal(beamOf({ ...projector, tilt: 90 }, room, []).beam?.surface, "ceiling");
  assert.equal(beamOf({ ...projector, tilt: -60, y: 250 }, room, []).beam?.surface, "floor");
});

test("projected parts are cast through their own corners: a clock in the top left lands in the picture's top left", () => {
  const { beam } = beamOf({ ...projector, parts: [{ kind: "clock", left: 0, top: 0, width: 0.25, height: 0.25 }] }, room, []);
  assert.ok(beam !== null);
  assert.equal(beam.parts.length, 1);
  const [part] = beam.parts;
  assert.deepEqual([part.kind, part.landsOn], ["clock", ["back wall"]]);
  near(part.corners[0].x, beam.corners[0].x, 0.2);
  near(part.corners[0].z, beam.corners[0].z, 0.2);
  near(part.corners[2].x, beam.corners[0].x + 333.3 / 4, 0.3);
});

test("no beam without a projector, a room size, or with the projector outside the room, each saying why", () => {
  assert.deepEqual(beamOf(null, room, []), { beam: null, why: "No projector is placed in this layout" });
  assert.deepEqual(beamOf(projector, null, []), { beam: null, why: "The room's size isn't set yet" });
  for (const outside of [{ ...projector, x: 400 }, { ...projector, y: 0 }, { ...projector, z: 250 }, { ...projector, y: 600 }]) assert.deepEqual(beamOf(outside, room, []), { beam: null, why: "The projector is outside the room" });
});
