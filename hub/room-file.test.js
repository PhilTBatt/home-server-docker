// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { bigRoomFile, brokenRoomFile, mostRoomFileBytes, newerRoomFile, notARoomFile, readRoomFile } from "./room-file.js";

const room = { width: 420, depth: 360, height: 250 };
const bed = { id: "i1", kind: "bed", name: "", x: 70, y: 200, z: 0, width: 140, depth: 200, height: 50, turn: 0 };
const layout = { name: "Now", items: [bed], colours: { i1: "#8a2233" } };
const good = { kind: "home-hub-room", v: 1, room, looks: { floor: "#111111", walls: "#222222", ceiling: "#333333" }, layouts: [layout, { ...layout, name: "Desk by the window", colours: {} }], current: 1 };
const empty = { room: null, layouts: [] };
const why = (/** @type {unknown} */ file, page = /** @type {any} */ (empty)) => {
  const read = readRoomFile(typeof file === "string" ? file : JSON.stringify(file), page);
  return read.ok ? "" : read.why;
};

test("a good file says what's in it and is sent as the hub takes it, with nothing extra", () => {
  const read = readRoomFile(JSON.stringify({ ...good, note: "extra", room: { ...room, note: 1 }, layouts: good.layouts.map((one) => ({ ...one, by: "ai", items: one.items.map((item) => ({ ...item, outside: true })) })) }), empty);
  assert.ok(read.ok);
  assert.deepEqual(read.file, good);
  assert.deepEqual([read.says, read.names, read.changes], ["2 layouts, 4.2 by 3.6 m", "Now, Desk by the window", ["Desk by the window becomes how the room is now."]]);
  const plain = readRoomFile(JSON.stringify({ ...good, looks: undefined, layouts: [{ name: "Now", items: [] }], current: 0 }), empty);
  assert.ok(plain.ok);
  assert.deepEqual([plain.says, plain.file.looks, plain.file.layouts], ["1 layout, 4.2 by 3.6 m", null, [{ name: "Now", items: [], colours: {} }]]);
});

test("with a room there already it says the size changes and the layouts stay", () => {
  const read = readRoomFile(JSON.stringify(good), { room: { width: 400, depth: 500, height: 240 }, layouts: [1, 2] });
  assert.ok(read.ok);
  assert.deepEqual(read.changes, ["Your room's size changes from 4.0 by 5.0 m, 2.4 m high, to 4.2 by 3.6 m, 2.5 m high.", "The 2 layouts you have stay.", "Desk by the window becomes how the room is now."]);
  const same = readRoomFile(JSON.stringify(good), { room, layouts: [1] });
  assert.ok(same.ok);
  assert.equal(same.changes[0], "The 1 layout you have stays.");
});

test("a file that can't be used is turned down in plain words, and why", () => {
  assert.equal(why(""), brokenRoomFile);
  assert.equal(why('{"kind":"home-hub-'), brokenRoomFile);
  for (const other of [[], 4, null, {}, { kind: "circuit" }, { ...good, v: "1" }]) assert.equal(why(other), notARoomFile, JSON.stringify(other));
  assert.equal(why({ ...good, v: 2 }), newerRoomFile);
  assert.equal(why(" ".repeat(mostRoomFileBytes + 1)), bigRoomFile);
  for (const size of [{ width: 90, depth: 360, height: 250 }, { width: 420.5, depth: 360, height: 250 }, null]) assert.match(why({ ...good, room: size }), /^The room's size in that file can't be used\./);
  assert.match(why({ ...good, looks: { floor: "red" } }), /colours in that file can't be used/);
  for (const layouts of [[], null, "x"]) assert.equal(why({ ...good, layouts }), "There are no layouts in that file.");
  for (const current of [-1, 2, 0.5, "0", undefined]) assert.match(why({ ...good, current }), /doesn't say which layout/);
  const one = (/** @type {unknown} */ change) => why({ ...good, layouts: [change], current: 0 });
  for (const name of ["", "  ", "x".repeat(33), "a\u202eb", 4]) assert.equal(one({ ...layout, name }), "Layout 1 has no name, or one the hub can't keep.");
  for (const change of [{ kind: "piano" }, { x: 1.5 }, { x: -1 }, { width: 501 }, { turn: 45 }, { turn: "90" }, { id: "I 1" }, { name: "x".repeat(25) }, { name: "a\u200bb" }]) assert.equal(one({ ...layout, items: [{ ...bed, ...change }] }), "Thing 1 in Now has a size, a place or a name the hub can't use.", JSON.stringify(change));
  assert.equal(one({ ...layout, items: [bed, bed] }), "Now has two things with the same id.");
  assert.equal(one({ ...layout, items: Array.from({ length: 61 }, (_, at) => ({ ...bed, id: `i${at}` })) }), "Now has 61 things in it. The most is 60.");
  for (const colours of [{ i9: "#8a2233" }, { i1: "red" }, []]) assert.equal(one({ ...layout, colours }), "The colours in Now can't be used.");
});

test("one with no space for all its layouts is turned down before it's sent", () => {
  assert.equal(why(good, { room, layouts: Array(7).fill(0) }), "That file has 2 layouts and there's space for 1. Delete some here first.");
  assert.equal(why(good, { room, layouts: Array(8).fill(0) }), "That file has 2 layouts and there's space for none. Delete some here first.");
  assert.equal(why({ ...good, layouts: Array(9).fill(layout) }), "That file has 9 layouts and there's space for 8. The most is 8.");
});
