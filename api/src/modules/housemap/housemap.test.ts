import assert from "node:assert/strict";
import { mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { DevicesPage, DeviceView } from "../devices/devices.js";
import type { ExplorerDevice, ExplorerPage } from "../explorer/explorer.js";
import { createHouseMap, homeNow, houseMapBroken, houseMapCouldNotRead, houseMapPage, type HouseMapFacts } from "./housemap.js";
import { houseMapStore } from "./privacy.js";
import { gridHeight, gridWidth, mostPlaced, mostRooms, readHouseMapFile, readRooms, readSpot, roomAt, tidyRoomName, type HouseMapFile } from "./settings.js";

function device(id: string, name: string, online: boolean | null): DeviceView {
  return { id, name, named: true, kind: "tv", online, firstSeen: null, lastSeen: null, today: null, days: [], ip: null, mac: null, random: null };
}

function devicesOf(devices: DeviceView[], online = devices.filter((one) => one.online === true).length): DevicesPage {
  return { kind: "devices", guest: false, scout: { state: "ok", why: null, at: null, ping: "off", pingWhy: null, answered: null, others: [] }, counts: { known: devices.length, online, newToday: 0, named: devices.length }, devices };
}

function heard(deviceId: string | null): ExplorerDevice {
  return { deviceId, name: "Example Speaker", named: false, kind: null, ip: "192.168.1.30", uses: ["speaker"], note: "Could play music on it", services: [] };
}

function explorerOf(devices: ExplorerDevice[]): ExplorerPage {
  const look = { state: "ok" as const, why: null, at: null, asked: 1, heard: devices.length, cut: false };
  return { kind: "explorer", guest: false, everyMinutes: 60, lastLooked: null, looks: { mdns: look, ssdp: look }, counts: { devices: devices.length, services: 0, couldUse: devices.length }, devices, more: 0 };
}

const lounge = { name: "Lounge", x: 0, y: 0, width: 20, height: 12 };
const kitchen = { name: "Kitchen", x: 20, y: 0, width: 10, height: 12 };

test("rooms are whole squares inside the 48 by 27 grid, at least 2 by 2, never overlapping, each name once, and nothing else", () => {
  assert.deepEqual([gridWidth, gridHeight], [48, 27]);
  assert.deepEqual(readRooms([lounge, kitchen]), [lounge, kitchen], "rooms may touch");
  assert.deepEqual(readRooms([]), []);
  assert.deepEqual(readRooms([{ ...lounge, name: "  Front\u0000 room  " }]), [{ ...lounge, name: "Front room" }]);
  assert.deepEqual(readRooms([{ name: "Corner", x: 46, y: 25, width: 2, height: 2 }]), [{ name: "Corner", x: 46, y: 25, width: 2, height: 2 }]);
  for (const bad of [
    [lounge, { ...kitchen, x: 19 }],
    [lounge, { ...kitchen, name: "lounge" }],
    [{ ...lounge, width: 1 }],
    [{ ...lounge, height: 28 }],
    [{ ...lounge, x: 47, width: 2 }],
    [{ ...lounge, y: 26, height: 2 }],
    [{ ...lounge, x: -1 }],
    [{ ...lounge, x: 1.5 }],
    [{ ...lounge, name: "" }],
    [{ ...lounge, name: "\u200b" }],
    [{ ...lounge, name: 4 }],
    [{ ...lounge, colour: "red" }],
    [null],
    "Lounge",
    Array.from({ length: mostRooms + 1 }, (_, i) => ({ name: `Room ${i}`, x: (i % 8) * 6, y: Math.floor(i / 8) * 9, width: 2, height: 2 })),
  ]) assert.equal(readRooms(bad), null, JSON.stringify(bad));
  assert.notEqual(readRooms(Array.from({ length: mostRooms }, (_, i) => ({ name: `Room ${i}`, x: (i % 8) * 6, y: Math.floor(i / 8) * 9, width: 2, height: 2 }))), null);
  assert.equal(tidyRoomName("A".repeat(40)).length, 24);
});

test("a spot is a whole square inside the grid, and a device is in the room whose squares hold it", () => {
  assert.deepEqual(readSpot({ x: 0, y: 0 }), { x: 0, y: 0 });
  assert.deepEqual(readSpot({ x: 47, y: 26 }), { x: 47, y: 26 });
  for (const bad of [{ x: 48, y: 0 }, { x: 0, y: 27 }, { x: -1, y: 0 }, { x: 0.5, y: 1 }, { x: 1 }, { x: 1, y: 1, room: "Lounge" }, [1, 2], null]) assert.equal(readSpot(bad), null, JSON.stringify(bad));
  assert.equal(roomAt([lounge, kitchen], { x: 19, y: 11 })?.name, "Lounge");
  assert.equal(roomAt([lounge, kitchen], { x: 20, y: 0 })?.name, "Kitchen", "a room's right edge belongs to the next room");
  assert.equal(roomAt([lounge, kitchen], { x: 30, y: 0 }), null);
  assert.equal(roomAt([lounge], { x: 0, y: 12 }), null);
});

test("the saved file is read strictly: any wrong part and it's not used", () => {
  const good: HouseMapFile = { rooms: [lounge], placed: { "0123456789ab": { x: 1, y: 2 } } };
  assert.deepEqual(readHouseMapFile(JSON.stringify(good)), good);
  for (const bad of ["", "{", "[]", JSON.stringify({ rooms: [lounge] }), JSON.stringify({ ...good, placed: { "not-an-id": { x: 1, y: 2 } } }), JSON.stringify({ ...good, placed: { "0123456789ab": { x: 99, y: 2 } } }), JSON.stringify({ ...good, rooms: [lounge, lounge] }), JSON.stringify({ ...good, placed: Object.fromEntries(Array.from({ length: mostPlaced + 1 }, (_, i) => [i.toString(16).padStart(12, "0"), { x: 0, y: 0 }])) })]) assert.equal(readHouseMapFile(bad), null, bad.slice(0, 60));
  assert.equal(readHouseMapFile(" ".repeat(70_000)), null, "too big to be the map");
});

test("home or away only, from the hub's mode: away mode is away, any other mode is home, and without modes it isn't known; never a room", () => {
  assert.equal(homeNow("away"), "away");
  assert.equal(homeNow("normal"), "home");
  assert.equal(homeNow("bedtime"), "home");
  assert.equal(homeNow(null), null);
});

test("the page puts placed devices in their rooms and glows the online ones; the rest wait, the explorer's finds first", () => {
  const held: HouseMapFile = { rooms: [lounge, kitchen], placed: { aaaaaaaaaaa1: { x: 2, y: 2 }, aaaaaaaaaaa2: { x: 22, y: 3 }, aaaaaaaaaaa3: { x: 40, y: 20 }, aaaaaaaaaaa9: { x: 5, y: 5 } } };
  const devices = devicesOf([device("aaaaaaaaaaa1", "TV", true), device("aaaaaaaaaaa2", "Radio", false), device("aaaaaaaaaaa3", "Printer", null), device("aaaaaaaaaaa4", "Laptop", true), device("aaaaaaaaaaa5", "Speaker", false)]);
  const page = houseMapPage(held, devices, explorerOf([heard("aaaaaaaaaaa5"), heard("aaaaaaaaaaa1"), heard(null)]), false, "home");
  assert.deepEqual(page.grid, { width: 48, height: 27 });
  assert.equal(page.home, "home");
  assert.deepEqual(page.placed, [
    { id: "aaaaaaaaaaa1", name: "TV", kind: "tv", online: true, x: 2, y: 2, room: "Lounge" },
    { id: "aaaaaaaaaaa2", name: "Radio", kind: "tv", online: false, x: 22, y: 3, room: "Kitchen" },
    { id: "aaaaaaaaaaa3", name: "Printer", kind: "tv", online: null, x: 40, y: 20, room: null },
  ], "a placed device the tracker no longer lists isn't drawn");
  assert.deepEqual(page.rooms, [{ ...lounge, placed: 1, online: 1 }, { ...kitchen, placed: 1, online: 0 }]);
  assert.deepEqual(page.waiting.map((one) => [one.id, one.found]), [["aaaaaaaaaaa5", "Could play music on it"], ["aaaaaaaaaaa4", null]], "the explorer's find waits first, then the online ones");
  assert.deepEqual(page.waiting[0].uses, ["speaker"]);
  assert.equal(page.heardOnly, 1, "a find the tracker doesn't know can't be placed yet, so it's only counted");
  assert.deepEqual(page.counts, { placed: 3, waiting: 2, online: 2, onlinePlaced: 1 });
  assert.equal(page.more, 0);
  assert.equal(page.scout, "ok");
});

test("in guest mode the page says nothing of home or away, nor of unplaced finds", () => {
  const page = houseMapPage({ rooms: [lounge], placed: {} }, { ...devicesOf([device("aaaaaaaaaaa1", "TV", true)]), guest: true }, explorerOf([heard(null)]), true, "home");
  assert.equal(page.guest, true);
  assert.equal(page.home, null);
  assert.equal(page.heardOnly, 0);
});

test("only 40 devices wait on the page, with the rest counted", () => {
  const many = Array.from({ length: 45 }, (_, i) => device(i.toString(16).padStart(12, "0"), `Device ${i}`, false));
  const page = houseMapPage({ rooms: [], placed: {} }, devicesOf(many), null, false, null);
  assert.equal(page.waiting.length, 40);
  assert.equal(page.more, 5);
  assert.equal(page.counts.waiting, 45);
});

async function made(devices: DeviceView[] = [device("aaaaaaaaaaa1", "TV", true)]) {
  const dir = await mkdtemp(join(tmpdir(), "house-map-"));
  const file = join(dir, "data", "house-map.json");
  const logs: [HouseMapFacts, string][] = [];
  const asked: boolean[] = [];
  const map = createHouseMap({ file, devices: { page: async (guest) => (asked.push(guest), devicesOf(devices)) }, mode: () => "normal", log: (facts, line) => logs.push([facts, line]) });
  return { dir, file, logs, asked, map };
}

test("rooms and places are saved to the API's own file, mode 600, and read back after a restart", async () => {
  const { file, logs, map } = await made();
  assert.equal(await map.rooms({ rooms: [lounge] }), "ok");
  assert.equal(await map.place("aaaaaaaaaaa1", { x: 3, y: 4 }), "ok");
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), { rooms: [lounge], placed: { aaaaaaaaaaa1: { x: 3, y: 4 } } });
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  const again = createHouseMap({ file, devices: { page: async () => devicesOf([device("aaaaaaaaaaa1", "TV", true)]) } });
  const page = await again.page(false);
  assert.deepEqual(page.placed.map((one) => [one.id, one.room]), [["aaaaaaaaaaa1", "Lounge"]]);
  assert.deepEqual(logs.map(([facts]) => facts), [{ event: "rooms", rooms: 1 }, { event: "placed", placed: 1 }], "logs hold counts only, never a room's name");
  assert.ok(!JSON.stringify(logs).includes("Lounge"));
});

test("a device is placed only if the tracker knows it, and taken off only if it's there", async () => {
  const { map } = await made();
  assert.equal(await map.place("bbbbbbbbbbbb", { x: 1, y: 1 }), "unknown");
  assert.equal(await map.place("aaaaaaaaaaa1", { x: 48, y: 1 }), "bad");
  assert.equal(await map.place("AAAAAAAAAAA1", { x: 1, y: 1 }), "bad");
  assert.equal(await map.unplace("aaaaaaaaaaa1"), "unknown");
  assert.equal(await map.place("aaaaaaaaaaa1", { x: 1, y: 1 }), "ok");
  assert.equal(await map.place("aaaaaaaaaaa1", { x: 2, y: 1 }), "ok", "moving it");
  assert.equal(await map.unplace("aaaaaaaaaaa1"), "ok");
  assert.deepEqual((await map.page(false)).placed, []);
});

test("rooms take { rooms } and nothing else", async () => {
  const { map } = await made();
  for (const body of [null, [], { rooms: [lounge], placed: {} }, { rooms: [lounge, { ...lounge, name: "Other" }] }, { rooms: "Lounge" }]) assert.equal(await map.rooms(body), "bad", JSON.stringify(body));
  assert.equal(await map.rooms({ rooms: [] }), "ok", "every room can be cleared");
});

test("the map holds at most 120 devices", async () => {
  const ids = Array.from({ length: mostPlaced + 1 }, (_, i) => i.toString(16).padStart(12, "0"));
  const { map } = await made(ids.map((id) => device(id, "Device", false)));
  for (const id of ids.slice(0, mostPlaced)) assert.equal(await map.place(id, { x: 0, y: 0 }), "ok");
  assert.equal(await map.place(ids[mostPlaced], { x: 0, y: 0 }), "full");
  assert.equal(await map.place(ids[0], { x: 1, y: 0 }), "ok", "moving one that's there is fine");
});

test("a save that fails changes nothing and says so in fixed words", async () => {
  const logs: [HouseMapFacts, string][] = [];
  const map = createHouseMap({ file: "/nowhere/house-map.json", devices: { page: async () => devicesOf([device("aaaaaaaaaaa1", "TV", true)]) }, save: async () => Promise.reject(new Error("disk full")), log: (facts, line) => logs.push([facts, line]) });
  assert.equal(await map.rooms({ rooms: [lounge] }), "not saved");
  assert.deepEqual((await map.page(false)).rooms, []);
  assert.deepEqual(logs, [[{ event: "not saved" }, "the house map file couldn't be saved"]]);
});

test("the map counts its rooms and placed devices, and forgetting it empties the file through the module, so it stays empty after a restart; a forget that can't be saved keeps it", async () => {
  const { dir, file, logs, map } = await made();
  assert.deepEqual(await map.kept(), { rooms: 0, placed: 0 });
  assert.equal(await map.rooms({ rooms: [lounge, kitchen] }), "ok");
  assert.equal(await map.place("aaaaaaaaaaa1", { x: 3, y: 4 }), "ok");
  assert.deepEqual(await map.kept(), { rooms: 2, placed: 1 });
  assert.equal(await map.forget(), "ok");
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), { rooms: [], placed: {} });
  assert.deepEqual(await map.kept(), { rooms: 0, placed: 0 });
  const page = await map.page(false);
  assert.deepEqual([page.rooms, page.placed, page.waiting.map((one) => one.id)], [[], [], ["aaaaaaaaaaa1"]], "every device waits to be placed again");
  assert.deepEqual(logs.at(-1), [{ event: "forgotten", rooms: 2, placed: 1 }, "the house map was forgotten"]);
  assert.ok(!JSON.stringify(logs).includes("Lounge"));
  const again = createHouseMap({ file, devices: { page: async () => devicesOf([]) } });
  assert.deepEqual(await again.kept(), { rooms: 0, placed: 0 });
  let fail = false;
  const flaky = createHouseMap({ file: join(dir, "flaky.json"), devices: { page: async () => devicesOf([]) }, save: async () => (fail ? Promise.reject(new Error("disk full")) : undefined) });
  assert.equal(await flaky.rooms({ rooms: [lounge] }), "ok");
  fail = true;
  assert.equal(await flaky.forget(), "not saved");
  assert.deepEqual(await flaky.kept(), { rooms: 1, placed: 0 });
});

test("a Forget asked while a device's place is still being saved waits its turn in the module's queue, so the old plan is never written back after it", async () => {
  const { dir } = await made();
  const file = join(dir, "held.json");
  const logs: HouseMapFacts[] = [];
  let reached: () => void = () => undefined;
  let release: () => void = () => undefined;
  const atSave = new Promise<void>((resolve) => (reached = resolve));
  const held = new Promise<void>((resolve) => (release = resolve));
  let saves = 0;
  const save = async (path: string, text: string) => {
    if (saves++ === 0) {
      reached();
      await held;
    }
    await writeFile(path, text);
  };
  const map = createHouseMap({ file, devices: { page: async () => devicesOf([device("aaaaaaaaaaa1", "TV", true)]) }, save, log: (facts) => logs.push(facts) });
  const placing = map.place("aaaaaaaaaaa1", { x: 3, y: 4 });
  await atSave;
  const forgetting = map.forget();
  const early = await Promise.race([forgetting.then(() => "forgotten"), new Promise((resolve) => setTimeout(() => resolve("waiting"), 50))]);
  assert.equal(early, "waiting", "the Forget doesn't start while the save before it is still being written");
  release();
  assert.deepEqual(await Promise.all([placing, forgetting]), ["ok", "ok"]);
  assert.equal(saves, 2);
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), { rooms: [], placed: {} });
  assert.deepEqual(await map.kept(), { rooms: 0, placed: 0 });
  assert.deepEqual(logs, [{ event: "placed", placed: 1 }, { event: "forgotten", rooms: 0, placed: 1 }], "and it counts the device that save placed");
});

test("the house map is on what the hub knows about me: rooms and placed devices counted as items, the file's size, no dates, and Forget empties it", async () => {
  const { file, map } = await made();
  const store = houseMapStore(map, file);
  assert.deepEqual([store.id, store.title, store.place, store.noForget], ["house-map", "Your house map", "disk", undefined]);
  assert.match(store.holds, /up to 16: its name, up to 24 characters, and its box on the 48 by 27 grid\) and each device you placed \(up to 120: the hub's own id for it and its square, never its name or address\)$/);
  assert.match(store.kept, /no time limit; Forget here empties the map, so the wall's house page shows no rooms/);
  assert.deepEqual(await store.count(new Date()), { items: 0, unit: "items", bytes: 0, oldest: null });
  await map.rooms({ rooms: [lounge, kitchen] });
  await map.place("aaaaaaaaaaa1", { x: 3, y: 4 });
  const counted = await store.count(new Date());
  assert.deepEqual([counted.items, counted.unit, counted.oldest, counted.bytes], [3, "items", null, (await stat(file)).size]);
  assert.equal(await store.forget?.(new Date()), "forgot");
  assert.equal((await store.count(new Date())).items, 0);
  const broken = houseMapStore({ ...map, kept: async () => Promise.reject(new Error("no")), forget: async () => "not saved" }, file);
  assert.equal((await broken.count(new Date())).items, null);
  await assert.rejects(broken.forget?.(new Date()) ?? Promise.resolve(), /couldn't be saved/);
});

test("a damaged map file is never written over or shown as an empty house, comes back once the file does, and Forget starts again", async () => {
  const { dir } = await made();
  const file = join(dir, "bad.json");
  const hurt = JSON.stringify({ rooms: "x" });
  await writeFile(file, hurt);
  const logs: HouseMapFacts[] = [];
  const map = createHouseMap({ file, devices: { page: async () => devicesOf([]) }, log: (facts) => logs.push(facts) });
  for (const ask of [() => map.page(false), () => map.page(true), () => map.rooms({ rooms: [lounge] }), () => map.place("aaaaaaaaaaa1", { x: 1, y: 1 }), () => map.unplace("aaaaaaaaaaa1"), () => map.kept()]) await assert.rejects(ask, { message: houseMapBroken });
  assert.equal(await readFile(file, "utf8"), hurt, "left as it was");
  assert.deepEqual(logs, [{ event: "bad file" }], "said once");
  assert.equal((await houseMapStore(map, file).count(new Date())).items, null);
  await writeFile(file, JSON.stringify({ rooms: [lounge], placed: {} }));
  assert.equal((await map.page(false)).rooms[0].name, lounge.name);
  await assert.rejects(() => createHouseMap({ file: dir, devices: { page: async () => devicesOf([]) } }).page(false), { message: houseMapCouldNotRead });
  await writeFile(file, hurt);
  const again = createHouseMap({ file, devices: { page: async () => devicesOf([]) } });
  assert.equal(await again.forget(), "ok");
  assert.deepEqual((await again.page(false)).rooms, []);
});

test("the page asks the tracker as a guest in guest mode, and says home or away from the hub's mode", async () => {
  const { map, asked } = await made();
  assert.equal((await map.page(true)).home, null);
  assert.equal((await map.page(false)).home, "home");
  assert.deepEqual(asked, [true, false]);
});
