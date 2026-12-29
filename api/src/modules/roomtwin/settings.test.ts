import assert from "node:assert/strict";
import { test } from "node:test";
import { isOutside, readItem, readLayoutBody, readPart, readProjector, readRoom, readRoomTwinFile, tidyName, type Item } from "./settings.js";

const item: Item = { id: "bed1", kind: "bed", name: "Bed", x: 100, y: 150, z: 0, width: 140, depth: 200, height: 50, turn: 0 };
const projector = { x: 200, y: 400, z: 120, aim: 0, tilt: 0, throw: 1.2, parts: [] };

test("the room is whole centimetres: width and depth 100 to 2000, height 180 to 500, nothing else", () => {
  assert.deepEqual(readRoom({ width: 400, depth: 500, height: 250 }), { width: 400, depth: 500, height: 250 });
  for (const bad of [{ width: 99, depth: 500, height: 250 }, { width: 400, depth: 2001, height: 250 }, { width: 400, depth: 500, height: 179 }, { width: 400, depth: 500, height: 501 }, { width: 400.5, depth: 500, height: 250 }, { width: 400, depth: 500 }, { width: 400, depth: 500, height: 250, x: 1 }, null, [], "400"]) assert.equal(readRoom(bad), null, JSON.stringify(bad));
});

test("an item has a short id, a known kind, whole centimetres and a quarter turn, and its name is tidied and cut", () => {
  assert.deepEqual(readItem(item), item);
  assert.equal(readItem({ ...item, name: "  A\u0000very\u202e long name for a bed, honestly  " })?.name, "A very long name for a b");
  for (const bad of [{ ...item, id: "Bed" }, { ...item, id: "a".repeat(13) }, { ...item, kind: "piano" }, { ...item, turn: 45 }, { ...item, width: 0 }, { ...item, height: 501 }, { ...item, z: 401 }, { ...item, x: -1 }, { ...item, x: 1.5 }, { ...item, colour: "red" }, { ...item, name: 3 }]) assert.equal(readItem(bad), null, JSON.stringify(bad));
  assert.equal(tidyName("  \u2800 ", 10), "");
});

test("a projected part is a fraction of the picture that stays inside it, rounded to three places", () => {
  assert.deepEqual(readPart({ kind: "clock", left: 0.10004, top: 0, width: 0.25, height: 0.3 }), { kind: "clock", left: 0.1, top: 0, width: 0.25, height: 0.3 });
  for (const bad of [{ kind: "video", left: 0, top: 0, width: 0.5, height: 0.5 }, { kind: "card", left: 0.6, top: 0, width: 0.5, height: 0.5 }, { kind: "card", left: 0, top: 0, width: 0.01, height: 0.5 }, { kind: "card", left: -0.1, top: 0, width: 0.5, height: 0.5 }]) assert.equal(readPart(bad), null, JSON.stringify(bad));
});

test("a projector is null or its place, aim, tilt and throw ratio in range, with up to three parts", () => {
  assert.equal(readProjector(null), null);
  assert.deepEqual(readProjector({ ...projector, throw: 1.234 }), { ...projector, throw: 1.23 });
  const part = { kind: "card", left: 0, top: 0, width: 0.5, height: 0.5 };
  assert.equal((readProjector({ ...projector, parts: [part, part, part] }) as { parts: unknown[] }).parts.length, 3);
  for (const bad of [{ ...projector, aim: 360 }, { ...projector, tilt: -61 }, { ...projector, tilt: 91 }, { ...projector, throw: 0.2 }, { ...projector, throw: 3.1 }, { ...projector, parts: [part, part, part, part] }, { ...projector, parts: [{ ...part, kind: "x" }] }, { ...projector, zoom: 1 }, "x"]) assert.equal(readProjector(bad), "bad", JSON.stringify(bad));
});

test("a layout has a name, up to 60 items and 40 devices, each id once, and a projector or none", () => {
  const body = { name: " Desk by the window ", items: [item], devices: [{ id: "0123456789ab", x: 10, y: 20, z: 75 }], projector };
  assert.deepEqual(readLayoutBody(body), { ...body, name: "Desk by the window" });
  assert.deepEqual(readLayoutBody({ name: "Empty", items: [], devices: [] }), { name: "Empty", items: [], devices: [], projector: null });
  for (const bad of [{ ...body, name: " " }, { ...body, items: [item, item] }, { ...body, devices: [body.devices[0], body.devices[0]] }, { ...body, devices: [{ id: "phone", x: 1, y: 1, z: 1 }] }, { ...body, items: Array.from({ length: 61 }, (_, i) => ({ ...item, id: `i${i}` })) }, { ...body, projector: { x: 1 } }, { ...body, replace: "0a1b2c3d" }, { ...body, by: "ai" }]) assert.equal(readLayoutBody(bad), null, JSON.stringify(bad).slice(0, 80));
  assert.ok(readLayoutBody({ ...body, replace: "0a1b2c3d" }, ["replace"]) !== null);
});

test("the file is read strictly: a known shape, layouts with hub ids and makers, current and shown naming a layout, or nothing", () => {
  const layout = { id: "0a1b2c3d", by: "app", name: "Now", items: [item], devices: [], projector: null };
  const file = { room: { width: 400, depth: 500, height: 250 }, layouts: [layout], current: "0a1b2c3d", shown: "0a1b2c3d" };
  assert.deepEqual(readRoomTwinFile(JSON.stringify(file)), file);
  assert.deepEqual(readRoomTwinFile(JSON.stringify({ room: null, layouts: [], current: null, shown: null })), { room: null, layouts: [], current: null, shown: null });
  for (const bad of [{ ...file, current: "ffffffff" }, { ...file, layouts: [{ ...layout, by: "jarvis" }] }, { ...file, layouts: [{ ...layout, id: "x" }] }, { ...file, layouts: [layout, layout] }, { ...file, room: { width: 1 } }, { ...file, extra: true }]) assert.equal(readRoomTwinFile(JSON.stringify(bad)), null, JSON.stringify(bad).slice(0, 80));
  assert.equal(readRoomTwinFile("not json"), null);
  assert.equal(readRoomTwinFile(" ".repeat(256 * 1024 + 1)), null);
});

test("an item is outside the room when its turned footprint or its top passes a wall or the ceiling", () => {
  const room = { width: 400, depth: 500, height: 250 };
  assert.equal(isOutside(item, room), false);
  assert.equal(isOutside({ ...item, x: 50 }, room), true);
  assert.equal(isOutside({ ...item, turn: 90, x: 100, y: 150 }, room), false);
  assert.equal(isOutside({ ...item, turn: 90, x: 90, y: 60 }, room), true);
  assert.equal(isOutside({ ...item, z: 210 }, room), true);
});

test("a picture part touching the edge is still read after its fractions are rounded, and one saved a hair over is brought back in", () => {
  const saved = readPart({ kind: "clock", left: 0.0625, top: 0.0625, width: 0.9375, height: 0.9375 });
  assert.deepEqual(saved, { kind: "clock", left: 0.063, top: 0.063, width: 0.937, height: 0.937 });
  assert.deepEqual(readPart(saved), saved);
  assert.equal(readPart({ kind: "clock", left: 0.981, top: 0, width: 0.02, height: 1 }), null, "never made too small to read back");
  assert.deepEqual(readPart({ kind: "clock", left: 0.063, top: 0, width: 0.938, height: 1 }), { kind: "clock", left: 0.063, top: 0, width: 0.937, height: 1 });
});
