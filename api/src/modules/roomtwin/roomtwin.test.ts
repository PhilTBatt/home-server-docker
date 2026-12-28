import assert from "node:assert/strict";
import { mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import type { DevicesPage } from "../devices/devices.js";
import { createRoomTwin, roomTwinBroken, roomTwinCouldNotRead, type RoomTwinFacts } from "./roomtwin.js";

const scout = { state: "ok" as const, why: null, at: "2026-11-30T12:00:00.000Z", ping: "off" as const, pingWhy: null, answered: null, others: [] };
const device = { named: true, firstSeen: null, lastSeen: null, today: null, days: [], ip: "192.168.1.20", mac: "00:1a:2b:3c:4d:5e", random: false };
const devicesShown: DevicesPage = {
  kind: "devices",
  guest: false,
  scout,
  counts: { known: 2, online: 1, newToday: 0, named: 2 },
  devices: [
    { ...device, id: "0123456789ab", name: "Example TV", kind: "tv", online: true },
    { ...device, id: "ba9876543210", name: "Example speaker", kind: "speaker", online: false },
  ],
};
const item = { id: "desk1", kind: "desk", name: "Desk", x: 200, y: 100, z: 0, width: 140, depth: 70, height: 75, turn: 0 };
const projector = { x: 200, y: 400, z: 120, aim: 0, tilt: 0, throw: 1.2, parts: [] };

async function stand(options: { devices?: boolean; failSave?: boolean } = {}) {
  const file = join(await mkdtemp(join(tmpdir(), "room-twin-")), "room-twin.json");
  const logs: [RoomTwinFacts, string][] = [];
  const asked: boolean[] = [];
  let ids = 0;
  const twin = createRoomTwin({
    file,
    devices: options.devices === false ? undefined : { page: async (guest) => (asked.push(guest), devicesShown) },
    newId: () => ["0a1b2c3d", "0a1b2c3d", "1a2b3c4d", "2a3b4c5d"][ids++] ?? `${String(ids).padStart(8, "0")}`,
    log: (facts, line) => logs.push([facts, line]),
    ...(options.failSave === true
      ? {
          save: async () => {
            throw new Error("disk full");
          },
        }
      : {}),
  });
  return { twin, file, logs, asked };
}

test("an empty room twin has no room, no layouts and every device to place, online first", async () => {
  const { twin } = await stand();
  const page = await twin.page(false);
  assert.deepEqual([page.room, page.current, page.shown, page.layouts, page.counts], [null, null, null, [], { layouts: 0, drafts: 0 }]);
  assert.deepEqual(page.devices, { state: "ok", list: [{ id: "0123456789ab", name: "Example TV", kind: "tv", online: true }, { id: "ba9876543210", name: "Example speaker", kind: "speaker", online: false }] });
  assert.equal((await (await stand({ devices: false })).twin.page(false)).devices.state, "off");
});

test("the room's size, the first layout becoming current and shown, its beam worked out, and the file kept mode 600 with no address or device name", async () => {
  const { twin, file, logs } = await stand();
  assert.equal(await twin.room({ width: 400, depth: 500, height: 250 }), "ok");
  assert.deepEqual(await twin.add({ name: "Now", items: [item], devices: [{ id: "0123456789ab", x: 200, y: 100, z: 75 }], projector }, "app"), { result: "ok", id: "0a1b2c3d" });
  const page = await twin.page(false);
  assert.deepEqual([page.current, page.shown], ["0a1b2c3d", "0a1b2c3d"]);
  const [layout] = page.layouts;
  assert.deepEqual([layout.name, layout.by, layout.current, layout.shown], ["Now", "app", true, true]);
  assert.deepEqual(layout.items, [{ ...item, outside: false }]);
  assert.deepEqual(layout.devices, [{ id: "0123456789ab", x: 200, y: 100, z: 75, name: "Example TV", kind: "tv", online: true, known: true }]);
  assert.deepEqual([layout.beam?.surface, layout.beam?.width, layout.beamWhy], ["back wall", 333, null]);
  assert.deepEqual(page.devices.list.map((one) => one.id), ["0123456789ab", "ba9876543210"], "every device can be placed in another layout too");
  const text = await readFile(file, "utf8");
  assert.doesNotMatch(text, /192\.168|00:1a|Example TV/);
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  assert.deepEqual(logs.map(([facts]) => facts), [{ event: "room" }, { event: "added", by: "app", layouts: 1, items: 1 }]);
  assert.ok(logs.every(([facts]) => Object.values(facts).every((value) => typeof value === "number" || /^[a-z ]+$/.test(value))), "logs hold counts and fixed words only");
});

test("a copy is a new draft with a new id, current stays, shown moves only when asked, and the current layout can't be deleted", async () => {
  const { twin } = await stand();
  await twin.add({ name: "Now", items: [item], devices: [], projector: null }, "app");
  assert.deepEqual(await twin.add({ name: "Bed by the door", from: "0a1b2c3d" }, "app"), { result: "ok", id: "1a2b3c4d" });
  let page = await twin.page(false);
  assert.deepEqual([page.current, page.shown, page.counts], ["0a1b2c3d", "0a1b2c3d", { layouts: 2, drafts: 1 }]);
  assert.deepEqual(page.layouts[1].items, page.layouts[0].items);
  assert.equal(await twin.show({ id: "1a2b3c4d" }), "ok");
  assert.equal(await twin.remove("0a1b2c3d"), "current");
  assert.equal(await twin.makeCurrent({ id: "1a2b3c4d" }), "ok");
  assert.equal(await twin.remove("0a1b2c3d"), "ok");
  page = await twin.page(false);
  assert.deepEqual([page.current, page.shown, page.layouts.length], ["1a2b3c4d", "1a2b3c4d", 1]);
  assert.equal(await twin.show({ id: "ffffffff" }), "unknown");
  assert.equal(await twin.show({ id: "1a2b3c4d", extra: 1 }), "bad");
  assert.deepEqual(await twin.add({ name: "x", from: "ffffffff" }, "app"), { result: "bad", id: null });
});

test("saving replaces a layout's contents but keeps who made it; a bad body or an unknown id changes nothing", async () => {
  const { twin } = await stand();
  await twin.add({ name: "Draft", items: [], devices: [], projector: null }, "ai");
  assert.equal(await twin.save("0a1b2c3d", { name: "Draft two", items: [item], devices: [], projector }), "ok");
  const [layout] = (await twin.page(false)).layouts;
  assert.deepEqual([layout.name, layout.by, layout.items.length], ["Draft two", "ai", 1]);
  assert.equal(await twin.save("0a1b2c3d", { name: "", items: [], devices: [], projector: null }), "bad");
  assert.equal(await twin.save("ffffffff", { name: "x", items: [], devices: [], projector: null }), "unknown");
});

test("Jarvis and Claude only replace their own drafts that aren't how the room is now, and the app never replaces", async () => {
  const { twin } = await stand();
  await twin.add({ name: "Now", items: [], devices: [], projector: null }, "app");
  assert.deepEqual(await twin.add({ name: "Idea", items: [item], devices: [], projector: null }, "ai"), { result: "ok", id: "1a2b3c4d" });
  assert.deepEqual(await twin.add({ name: "Idea two", items: [], devices: [], projector: null, replace: "1a2b3c4d" }, "ai"), { result: "ok", id: "1a2b3c4d" });
  assert.equal((await twin.page(false)).layouts[1].name, "Idea two");
  assert.deepEqual(await twin.add({ name: "Mine now", items: [], devices: [], projector: null, replace: "0a1b2c3d" }, "ai"), { result: "not yours", id: null });
  assert.deepEqual(await twin.add({ name: "x", items: [], devices: [], projector: null, replace: "ffffffff" }, "ai"), { result: "unknown", id: null });
  assert.deepEqual(await twin.add({ name: "x", items: [], devices: [], projector: null, replace: "1a2b3c4d" }, "app"), { result: "bad", id: null });
  await twin.makeCurrent({ id: "1a2b3c4d" });
  assert.deepEqual(await twin.add({ name: "x", items: [], devices: [], projector: null, replace: "1a2b3c4d" }, "ai"), { result: "not yours", id: null }, "not once it's how the room is");
});

test("a first draft from Jarvis or Claude stays a draft: it isn't how the room is now or what the wall shows, and Phil's own first layout still is", async () => {
  const { twin } = await stand();
  assert.deepEqual(await twin.add({ name: "Idea", items: [item], devices: [], projector: null }, "ai"), { result: "ok", id: "0a1b2c3d" });
  let page = await twin.page(false);
  assert.deepEqual([page.current, page.shown, page.layouts[0].current, page.layouts[0].shown, page.counts.drafts], [null, null, false, false, 1]);
  assert.deepEqual(await twin.add({ name: "Idea two", items: [], devices: [], projector: null, replace: "0a1b2c3d" }, "ai"), { result: "ok", id: "0a1b2c3d" }, "so it can still replace it");
  assert.deepEqual((await twin.add({ name: "Now", items: [], devices: [], projector: null }, "app")).result, "ok");
  page = await twin.page(false);
  const now = page.layouts.find((layout) => layout.name === "Now");
  assert.deepEqual([page.current, page.shown], [now?.id, now?.id]);
});

test("copying a suggestion into a room with no real layout yet makes a draft too, so only a fresh layout or a pick becomes how the room is", async () => {
  const { twin } = await stand();
  await twin.add({ name: "Idea", items: [item], devices: [], projector: null }, "ai");
  const copied = await twin.add({ name: "Idea copy", from: "0a1b2c3d" }, "app");
  assert.equal(copied.result, "ok");
  const page = await twin.page(false);
  assert.deepEqual([page.current, page.shown, page.layouts.find((layout) => layout.id === copied.id)?.by], [null, null, "app"]);
});

test("up to eight layouts, then full", async () => {
  const { twin } = await stand();
  const results = [];
  for (let i = 0; i < 9; i++) results.push((await twin.add({ name: `L${i}`, items: [], devices: [], projector: null }, "app")).result);
  assert.deepEqual(results, ["ok", "ok", "ok", "ok", "ok", "ok", "ok", "ok", "full"]);
});

test("in guest mode device names and online go, and a device the scout no longer sees stays placed but unknown", async () => {
  const { twin, asked } = await stand();
  await twin.add({ name: "Now", items: [], devices: [{ id: "0123456789ab", x: 1, y: 1, z: 1 }, { id: "cccccccccccc", x: 2, y: 2, z: 2 }], projector: null }, "app");
  const guest = await twin.page(true);
  assert.deepEqual(guest.layouts[0].devices.map((one) => [one.name, one.kind, one.online, one.known]), [["", "tv", null, true], ["", null, null, false]]);
  assert.ok(guest.devices.list.every((one) => one.name === "" && one.online === null));
  assert.deepEqual(asked, [true]);
  const wall = await twin.wallPage(true);
  assert.deepEqual([wall.kind, wall.guest, wall.layout?.id, wall.layouts, wall.devices], ["room", true, "0a1b2c3d", 1, "ok"]);
  assert.doesNotMatch(JSON.stringify(wall), /Example/);
});

test("an item past the walls after the room shrinks is shown as outside; the wall page shows the shown layout", async () => {
  const { twin } = await stand();
  await twin.room({ width: 400, depth: 500, height: 250 });
  await twin.add({ name: "Now", items: [item], devices: [], projector: null }, "app");
  await twin.add({ name: "Other", items: [], devices: [], projector: null }, "app");
  await twin.room({ width: 200, depth: 500, height: 250 });
  assert.equal((await twin.page(false)).layouts[0].items[0].outside, true);
  await twin.show({ id: "1a2b3c4d" });
  assert.equal((await twin.wallPage(false)).layout?.name, "Other");
});

test("a file that can't be saved changes nothing in memory, logged as fixed words", async () => {
  const failing = await stand({ failSave: true });
  assert.equal(await failing.twin.room({ width: 400, depth: 500, height: 250 }), "not saved");
  assert.equal((await failing.twin.page(false)).room, null);
  assert.deepEqual(failing.logs, [[{ event: "not saved" }, "the 3D room's file couldn't be saved"]]);
});

test("a damaged room file is never written over or shown as an empty room, by the app, by Jarvis or on the wall, and it's back once the file is", async () => {
  const { twin, file, logs } = await stand();
  await twin.room({ width: 400, depth: 500, height: 250 });
  await twin.add({ name: "Now", items: [item], devices: [], projector: null }, "app");
  const good = await readFile(file, "utf8");
  const hurt = good.slice(0, -20);
  await writeFile(file, hurt);
  const later = createRoomTwin({ file, log: (facts, line) => logs.push([facts, line]) });
  logs.length = 0;
  const damaged = { message: roomTwinBroken };
  for (const ask of [() => later.page(false), () => later.wallPage(false), () => later.room({ width: 300, depth: 300, height: 250 }), () => later.add({ name: "New", items: [], devices: [], projector: null }, "app"), () => later.add({ name: "New", items: [], devices: [], projector: null }, "ai"), () => later.save("1a2b3c4d", { name: "Now", items: [], devices: [], projector: null }), () => later.remove("1a2b3c4d"), () => later.makeCurrent({ id: "1a2b3c4d" }), () => later.show({ id: "1a2b3c4d" })]) await assert.rejects(ask, damaged);
  assert.equal(await readFile(file, "utf8"), hurt, "left as it was");
  assert.deepEqual(logs, [[{ event: "bad file" }, "the 3D room's file wasn't the right shape, so nothing is shown or changed until it's put right"]], "said once");
  await writeFile(file, good);
  assert.equal((await later.page(false)).layouts[0].name, "Now");
  const folder = createRoomTwin({ file: dirname(file), log: (facts) => logs.push([facts, ""]) });
  await assert.rejects(() => folder.page(false), { message: roomTwinCouldNotRead });
  assert.deepEqual(logs.at(-1), [{ event: "unreadable" }, ""]);
});

test("a device tracker that fails says failed and nothing is online", async () => {
  const file = join(await mkdtemp(join(tmpdir(), "room-twin-")), "room-twin.json");
  const twin = createRoomTwin({ file, devices: { page: async () => Promise.reject(new Error("no")) } });
  await twin.add({ name: "Now", items: [], devices: [{ id: "0123456789ab", x: 1, y: 1, z: 1 }], projector: null }, "app");
  const page = await twin.page(false);
  assert.equal(page.devices.state, "failed");
  assert.deepEqual(page.layouts[0].devices[0], { id: "0123456789ab", x: 1, y: 1, z: 1, name: "", kind: null, online: null, known: false });
});
