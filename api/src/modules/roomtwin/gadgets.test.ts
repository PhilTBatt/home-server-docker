import assert from "node:assert/strict";
import { mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import type { LiveGadget } from "../gadgets/live.js";
import type { BoardView } from "../sensors/sensors.js";
import { createRoomGadgets, roomGadgetsBroken, roomGadgetsCouldNotRead } from "./gadgets.js";
import { readRoomGadgetsFile } from "./settings.js";

const live = (id: string): LiveGadget => ({ id, name: "Test gadget", kind: "roombox", on: null, heardAt: null, setUp: true, update: false });
const spot = { x: 120, y: 80, z: 74 };
const board: BoardView = { id: "roombox-1", name: "Room box", role: "room", heardAt: "2026-12-29T12:00:00.000Z", quiet: false, temp: 20.5, humidity: 40, light: 300, pressure: 1000, motion: { now: true, lastAt: null }, open: null, trend: [] };

async function stand(more: { failSave?: boolean } = {}) {
  const file = join(await mkdtemp(join(tmpdir(), "room-gadgets-")), "room-gadgets.json");
  const logs: unknown[] = [];
  const now = { ids: ["roombox-1", "pad-1"], readable: true, boards: [board] };
  const make = () => createRoomGadgets({ file, live: () => now.ids.map(live), readable: () => now.readable, boards: () => now.boards, log: (facts, line) => logs.push([facts, line]), ...(more.failSave === true ? { save: async () => Promise.reject(new Error("full")) } : {}) });
  const placesOf = async () => JSON.parse(await readFile(file, "utf8")).places as { id: string }[];
  return { file, logs, now, make, room: make(), placesOf };
}

test("a gadget's place is kept in its own private file, read back after a restart, moved, and taken out", async () => {
  const { file, logs, make, room } = await stand();
  assert.deepEqual((await room.page(false)).gadgets.map((one) => one.place), [null, null], "no file yet is nothing placed");
  assert.equal(await room.put("roombox-1", spot), "ok");
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), { v: 1, places: [{ id: "roombox-1", ...spot }] });
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  assert.deepEqual((await make().page(false)).gadgets.map((one) => one.place), [spot, null]);
  assert.equal(await room.put("roombox-1", { ...spot, x: 5 }), "ok");
  assert.deepEqual((await make().placed(false)).map((one) => [one.id, one.place?.x]), [["roombox-1", 5]], "one place each, and only the placed ones");
  assert.deepEqual([await room.put("ghost-1", spot), await room.remove("pad-1")], ["unknown", "unknown"]);
  assert.equal(await room.remove("roombox-1"), "ok");
  assert.deepEqual(await make().placed(false), []);
  assert.doesNotMatch(JSON.stringify(logs), /roombox|Test gadget|120/);
});

test("forgetting a gadget drops only its place, and a damaged file or a failed save never rejects", async () => {
  const { file, logs, make, room, placesOf } = await stand();
  await room.put("roombox-1", spot);
  await room.put("pad-1", spot);
  await room.forget("roombox-1");
  assert.deepEqual((await placesOf()).map((one) => one.id), ["pad-1"]);
  logs.length = 0;
  await room.forget("roombox-1");
  assert.deepEqual(logs, [], "nothing placed is nothing saved");
  const full = createRoomGadgets({ file, live: () => [], save: async () => Promise.reject(new Error("full")) });
  await full.forget("pad-1");
  assert.deepEqual((await placesOf()).map((one) => one.id), ["pad-1"]);
  await writeFile(file, "{");
  await make().forget("pad-1");
  assert.equal(await readFile(file, "utf8"), "{");
});

test("two gadgets placed at once are both kept", async () => {
  const { room, placesOf } = await stand();
  await Promise.all([room.put("roombox-1", spot), room.put("pad-1", spot)]);
  assert.deepEqual((await placesOf()).map((one) => one.id), ["roombox-1", "pad-1"]);
});

test("a place is exactly x, y and z in whole centimetres inside the limits", async () => {
  const { room } = await stand();
  for (const bad of [null, [], "x", {}, { x: 1, y: 1 }, { ...spot, id: "roombox-1" }, { ...spot, x: 1.5 }, { ...spot, x: -1 }, { ...spot, y: 2001 }, { ...spot, z: 501 }, { ...spot, z: "74" }]) assert.equal(await room.put("roombox-1", bad), "bad", JSON.stringify(bad));
  assert.equal(await room.put("roombox-1", { x: 2000, y: 0, z: 500 }), "ok");
});

test("a place that couldn't be saved isn't shown as placed", async () => {
  const { room, logs } = await stand({ failSave: true });
  assert.equal(await room.put("roombox-1", spot), "not saved");
  assert.deepEqual(await room.placed(false), []);
  assert.deepEqual(logs, [[{ event: "not saved" }, "the 3D room's gadget places couldn't be saved"]]);
});

test("a damaged file is never written over or shown as empty, and is back once it's put right", async () => {
  const { file, logs, make, room } = await stand();
  await room.put("roombox-1", spot);
  const good = await readFile(file, "utf8");
  await writeFile(file, good.slice(0, -5));
  logs.length = 0;
  const later = make();
  for (const ask of [() => later.page(false), () => later.placed(false), () => later.put("pad-1", spot), () => later.remove("roombox-1")]) await assert.rejects(ask, { message: roomGadgetsBroken });
  assert.equal(await readFile(file, "utf8"), good.slice(0, -5));
  assert.equal(logs.length, 1, "said once");
  await writeFile(file, good);
  assert.equal((await later.placed(false)).length, 1);
  await assert.rejects(() => createRoomGadgets({ file: dirname(file), live: () => [] }).page(false), { message: roomGadgetsCouldNotRead });
});

test("the file is read strictly: one version, whole places, each gadget once, 16 at most", () => {
  const file = (places: unknown, v: unknown = 1) => readRoomGadgetsFile(JSON.stringify({ v, places }));
  const many = (count: number) => Array.from({ length: count }, (_, at) => ({ id: `pad-${at}`, ...spot }));
  assert.equal(file(many(16))?.length, 16);
  for (const bad of [file(many(17)), file([], 2), file({}), file([null]), file([spot]), file([{ id: "Pad 1", ...spot }]), file([{ id: "pad-1", ...spot, x: 0.5 }]), file([{ id: "pad-1", ...spot, name: "x" }]), file([...many(1), ...many(1)]), readRoomGadgetsFile("[]"), readRoomGadgetsFile("no")]) assert.equal(bad, null);
});

test("a removed gadget isn't shown and its place goes at the next save, but not while the gadgets' own file can't be read", async () => {
  const { now, room, placesOf } = await stand();
  await room.put("roombox-1", spot);
  await room.put("pad-1", spot);
  now.ids = [];
  now.readable = false;
  assert.equal(await room.remove("pad-1"), "ok");
  assert.deepEqual((await placesOf()).map((one) => one.id), ["roombox-1"]);
  now.ids = ["pad-1"];
  now.readable = true;
  assert.deepEqual((await room.page(false)).gadgets.map((one) => [one.id, one.place]), [["pad-1", null]]);
  assert.deepEqual((await placesOf()).map((one) => one.id), ["roombox-1"], "looking drops nothing");
  await room.put("pad-1", spot);
  assert.deepEqual((await placesOf()).map((one) => one.id), ["pad-1"]);
});

test("readings come from the gadget's own board while it isn't quiet, and guests get no gadgets", async () => {
  const { now, room } = await stand();
  await room.put("roombox-1", spot);
  const readings = async () => (await room.page(false)).gadgets.map((one) => one.readings);
  assert.deepEqual(await readings(), [{ temperature: 20.5, humidity: 40, light: 300, open: null, moving: true }, null]);
  now.boards = [{ ...board, motion: null, open: { now: false, since: "2026-12-29T12:00:00.000Z" } }];
  assert.deepEqual([(await readings())[0]?.open, (await readings())[0]?.moving], [false, null]);
  now.boards = [{ ...board, quiet: true }];
  assert.deepEqual(await readings(), [null, null]);
  assert.deepEqual([await room.page(true), await room.placed(true)], [{ guest: true, gadgets: [] }, []]);
});
