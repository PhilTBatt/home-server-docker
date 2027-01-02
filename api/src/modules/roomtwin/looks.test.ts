import assert from "node:assert/strict";
import { mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { importKind } from "./import.js";
import { noLooks, readLooksFile, roomLooksBroken } from "./looks.js";
import { createRoomTwin } from "./roomtwin.js";

const item = (id: string) => ({ id, kind: "desk", name: "Example desk", x: 200, y: 100, z: 0, width: 140, depth: 70, height: 75, turn: 0 });
const layout = (name: string, ids: string[] = ["desk1", "shelf1"]) => ({ name, items: ids.map(item), devices: [], projector: null });
const room = { floor: "#112233", walls: "#aabbcc", ceiling: "#ffffff" };
const size = { width: 420, depth: 360, height: 250 };
const first = "00000001";
const second = "00000002";
const file = (layouts: unknown[], more: object = {}) => ({ kind: importKind, v: 1, room: size, looks: room, layouts, current: 0, ...more });
const sent = (name: string, colours: object = { desk1: "#00ff00" }) => ({ name, items: [item("desk1"), item("shelf1")], colours });

async function stand() {
  const dir = await mkdtemp(join(tmpdir(), "room-looks-"));
  const files = { room: join(dir, "room-twin.json"), looks: join(dir, "room-looks.json") };
  const logs: unknown[] = [];
  const fails = { on: "" };
  let ids = 0;
  const make = () =>
    createRoomTwin({
      file: files.room,
      newId: () => String(++ids).padStart(8, "0"),
      log: (facts, line) => logs.push([facts, line]),
      save: async (path, text) => {
        if (path.endsWith(fails.on) && fails.on !== "") throw new Error("disk full");
        await writeFile(path, text, { mode: 0o600 });
      },
    });
  const saved = async () => JSON.parse(await readFile(files.looks, "utf8"));
  const layouts = async () => JSON.parse(await readFile(files.room, "utf8")).layouts.length as number;
  return { files, logs, fails, make, twin: make(), saved, layouts };
}

test("the room's colours and a thing's are kept in their own file, read back after a restart, shown on the page and the wall, and taken off again", async () => {
  const { files, logs, make, twin, saved } = await stand();
  await twin.add(layout("Now"), "app");
  const before = await readFile(files.room, "utf8");
  assert.deepEqual((await twin.page(false)).looks, noLooks);
  assert.equal(await twin.looks({ room: { ...room, walls: "#AABBCC" } }), "ok");
  assert.equal(await twin.looks({ layout: first, item: "desk1", colour: "#FF0000" }), "ok");
  assert.equal(await twin.looks({ layout: first, item: "shelf1", colour: "#0000ff" }), "ok");
  assert.deepEqual(await saved(), { v: 1, room, layouts: { [first]: { desk1: "#ff0000", shelf1: "#0000ff" } } });
  assert.equal(await readFile(files.room, "utf8"), before, "the room's own file is as it was, so an older hub still reads it");
  const again = make();
  assert.deepEqual((await again.page(false)).looks, { room, layouts: { [first]: { desk1: "#ff0000", shelf1: "#0000ff" } } });
  assert.deepEqual((await again.wallPage(false)).looks, { room, items: { desk1: "#ff0000", shelf1: "#0000ff" } });
  assert.equal(await again.looks({ layout: first, item: "desk1", colour: null }), "ok");
  assert.equal(await again.looks({ layout: first, item: "shelf1", colour: null }), "ok");
  assert.equal(await again.looks({ room: null }), "ok");
  assert.deepEqual(await saved(), { v: 1, room: null, layouts: {} });
  assert.doesNotMatch(JSON.stringify(logs), /#|Example|desk1|00000001/, "logs hold counts and fixed words only");
});

test("a thing whose id is a word JavaScript objects already have is coloured like any other", async () => {
  const { twin } = await stand();
  await twin.add(layout("Now", ["constructor", "desk1"]), "app");
  await twin.looks({ layout: first, item: "desk1", colour: "#ff0000" });
  assert.deepEqual(Object.keys((await twin.page(false)).looks.layouts[first]), ["desk1"]);
  assert.equal(await twin.looks({ layout: first, item: "constructor", colour: "#00ff00" }), "ok");
  assert.deepEqual((await twin.page(false)).looks.layouts[first], { constructor: "#00ff00", desk1: "#ff0000" });
});

test("the colours' file is private when the hub saves it itself", async () => {
  const dir = await mkdtemp(join(tmpdir(), "room-looks-"));
  const twin = createRoomTwin({ file: join(dir, "room-twin.json") });
  assert.equal(await twin.looks({ room }), "ok");
  assert.equal((await stat(join(dir, "room-looks.json"))).mode & 0o777, 0o600);
});

test("a colour change is exactly the room's three, or one thing in one layout that's there", async () => {
  const { twin } = await stand();
  await twin.add(layout("Now"), "app");
  const one = { layout: first, item: "desk1", colour: "#ff0000" };
  for (const bad of [null, [], "x", {}, { room: {} }, { room: { ...room, extra: "#000000" } }, { room: { ...room, floor: "red" } }, { room: { ...room, floor: null } }, { room, layout: first }, { ...one, colour: "#fff" }, { ...one, colour: "#ff00001" }, { ...one, colour: 1 }, { layout: first, item: "desk1" }, { ...one, layout: "now" }, { ...one, item: "Desk 1" }, { ...one, more: 1 }]) assert.equal(await twin.looks(bad), "bad", JSON.stringify(bad));
  assert.equal(await twin.looks({ ...one, layout: "ffffffff" }), "unknown");
  assert.equal(await twin.looks({ ...one, item: "ghost" }), "no item");
  assert.equal(await twin.looks({ ...one, item: "constructor" }), "no item");
  assert.deepEqual((await twin.page(false)).looks, noLooks);
});

test("a copied layout copies its colours, a deleted one drops them, and a thing that's gone loses its own at the next save", async () => {
  const { twin, saved } = await stand();
  await twin.add(layout("Now"), "app");
  await twin.looks({ layout: first, item: "desk1", colour: "#ff0000" });
  await twin.looks({ layout: first, item: "shelf1", colour: "#0000ff" });
  assert.deepEqual(await twin.add({ name: "Copy", from: first }, "app"), { result: "ok", id: second });
  const both = { desk1: "#ff0000", shelf1: "#0000ff" };
  assert.deepEqual((await saved()).layouts, { [first]: both, [second]: both });
  await twin.looks({ layout: second, item: "desk1", colour: "#00ff00" });
  assert.equal((await twin.page(false)).looks.layouts[first].desk1, "#ff0000", "the copy's are its own");
  await twin.save(first, layout("Now", ["desk1"]));
  assert.deepEqual((await twin.page(false)).looks.layouts[first], { desk1: "#ff0000" });
  assert.equal(await twin.remove(second), "ok");
  assert.deepEqual(await saved(), { v: 1, room: null, layouts: { [first]: { desk1: "#ff0000" } } });
});

test("a copy whose colours or layout couldn't be saved isn't made, and neither half is left behind", async () => {
  for (const half of ["room-looks.json", "room-twin.json"]) {
    const { twin, fails, saved, layouts } = await stand();
    await twin.add(layout("Now"), "app");
    await twin.looks({ layout: first, item: "desk1", colour: "#ff0000" });
    fails.on = half;
    assert.deepEqual(await twin.add({ name: "Copy", from: first }, "app"), { result: "not saved", id: null }, half);
    assert.equal(await layouts(), 1, half);
    assert.deepEqual((await saved()).layouts, { [first]: { desk1: "#ff0000" } }, half);
  }
});

test("damaged colours are never written over: the room is still shown without them and layouts are still copied and deleted", async () => {
  const { files, logs, make } = await stand();
  await writeFile(files.looks, "{");
  const twin = make();
  await twin.add(layout("Now"), "app");
  assert.equal((await twin.add({ name: "Copy", from: first }, "app")).result, "ok");
  assert.equal(await twin.remove(second), "ok");
  const page = await twin.page(false);
  assert.deepEqual([page.layouts.length, page.looks], [1, noLooks]);
  assert.deepEqual((await twin.wallPage(false)).looks, { room: null, items: {} });
  await assert.rejects(() => twin.looks({ room }), { message: roomLooksBroken });
  await assert.rejects(() => twin.bring(file([sent("A")])), { message: roomLooksBroken });
  assert.equal((await twin.page(false)).layouts.length, 1);
  assert.equal(await readFile(files.looks, "utf8"), "{");
  assert.equal(logs.filter((one) => JSON.stringify(one).includes("bad file")).length, 1, "said once");
  await writeFile(files.looks, JSON.stringify({ v: 1, room, layouts: {} }));
  assert.deepEqual((await twin.page(false)).looks.room, room, "back once it's put right");
});

test("the colours' file is read strictly: one version, whole colours, real ids", () => {
  const good = { v: 1, room, layouts: { [first]: { desk1: "#ff0000" } } };
  assert.deepEqual(readLooksFile(JSON.stringify(good)), { room, layouts: good.layouts });
  const many = Object.fromEntries(Array.from({ length: 9 }, (_, at) => [String(at).padStart(8, "0"), {}]));
  const items = Object.fromEntries(Array.from({ length: 61 }, (_, at) => [`i${at}`, "#000000"]));
  for (const bad of [{ ...good, v: 2 }, { v: 1, layouts: {} }, { ...good, room: {} }, { ...good, room: [] }, { ...good, layouts: [] }, { ...good, layouts: { now: {} } }, { ...good, layouts: { [first]: { "Desk 1": "#000000" } } }, { ...good, layouts: { [first]: { desk1: "red" } } }, { ...good, layouts: many }, { ...good, layouts: { [first]: items } }, { ...good, extra: 1 }, [], null]) assert.equal(readLooksFile(JSON.stringify(bad)), null, JSON.stringify(bad).slice(0, 80));
  assert.equal(readLooksFile("{"), null);
  assert.equal(readLooksFile(`${JSON.stringify(good)}${" ".repeat(64 * 1024)}`), null);
});

test("a room from a file sets the size and colours, adds its layouts as the app's, makes its own current and shown, and changes none that were there", async () => {
  const { twin, saved, logs } = await stand();
  await twin.add(layout("Mine"), "app");
  await twin.looks({ layout: first, item: "desk1", colour: "#ff0000" });
  const mine = (await twin.page(false)).layouts[0];
  assert.deepEqual(await twin.bring(file([sent("A"), sent("B\u202e", {})], { current: 1 })), { result: "ok", id: "00000003", free: 5 });
  const page = await twin.page(false);
  assert.deepEqual(page.room, size);
  assert.deepEqual([page.current, page.shown], ["00000003", "00000003"]);
  assert.deepEqual(page.layouts.map(({ id, name, by }) => [id, name, by]), [[first, "Mine", "app"], [second, "A", "app"], ["00000003", "B", "app"]]);
  assert.deepEqual(page.layouts[0], { ...mine, current: false, shown: false });
  assert.deepEqual(await saved(), { v: 1, room, layouts: { [first]: { desk1: "#ff0000" }, [second]: { desk1: "#00ff00" } } });
  await twin.bring(file([sent("C", {})], { looks: null }));
  assert.deepEqual((await twin.page(false)).looks.room, room, "a file with no colours leaves the room's as they are");
  assert.doesNotMatch(JSON.stringify(logs), /Mine|Example|420|#/);
});

test("a room that doesn't fit, or isn't exactly right, changes nothing and says how many spaces are free", async () => {
  const { twin, files } = await stand();
  for (let made = 0; made < 6; made++) await twin.add(layout(`Layout ${made}`), "app");
  const before = await readFile(files.room, "utf8");
  assert.deepEqual(await twin.bring(file([sent("A"), sent("B"), sent("C")])), { result: "full", id: null, free: 2 });
  const good = file([sent("A")]);
  for (const bad of [null, {}, { ...good, kind: "room" }, { ...good, v: 2 }, { ...good, extra: 1 }, { ...good, room: null }, { ...good, room: { width: 420, depth: 360 } }, { ...good, looks: undefined }, { ...good, looks: { floor: "#000000" } }, { ...good, layouts: [] }, { ...good, layouts: {} }, { ...good, layouts: Array.from({ length: 9 }, () => sent("A")) }, { ...good, current: 1 }, { ...good, current: -1 }, { ...good, current: "0" }, file([sent("A"), { ...sent("B"), items: [item("desk1"), item("desk1")] }]), file([{ ...sent("A"), devices: [] }]), file([{ name: "A", items: [] }]), file([sent("")]), file([null]), file([sent("A", { ghost: "#000000" })]), file([sent("A", { constructor: "#000000" })]), file([sent("A", { desk1: "red" })]), file([sent("A", [])])]) assert.equal((await twin.bring(bad)).result, "bad", JSON.stringify(bad)?.slice(0, 120));
  assert.equal(await readFile(files.room, "utf8"), before);
  await assert.rejects(stat(files.looks), { code: "ENOENT" });
  assert.equal((await twin.bring(file([sent("A"), sent("B")]))).result, "ok", "what fits exactly goes in");
});

test("a room that couldn't be saved in either file is left out of both", async () => {
  for (const half of ["room-looks.json", "room-twin.json"]) {
    const { twin, fails, saved } = await stand();
    await twin.add(layout("Mine"), "app");
    await twin.looks({ room: { ...room, floor: "#000000" } });
    fails.on = half;
    assert.equal((await twin.bring(file([sent("A")]))).result, "not saved", half);
    const page = await twin.page(false);
    assert.deepEqual([page.room, page.layouts.length, page.current], [null, 1, first], half);
    assert.deepEqual(page.looks, { room: { ...room, floor: "#000000" }, layouts: {} }, half);
    assert.deepEqual(await saved(), { v: 1, room: { ...room, floor: "#000000" }, layouts: {} }, half);
  }
});

test("a new thing with an old one's id doesn't take its colour, in a layout that's saved or a draft that's replaced", async () => {
  const { twin, fails, saved } = await stand();
  await twin.add(layout("Now"), "app");
  await twin.add(layout("Draft"), "ai");
  for (const id of [first, second]) await twin.looks({ layout: id, item: "shelf1", colour: "#ff0000" });
  await twin.save(first, layout("Now", ["desk1"]));
  await twin.save(first, layout("Now"));
  await twin.add({ ...layout("Draft", ["desk1"]), replace: second }, "ai");
  await twin.add({ ...layout("Draft"), replace: second }, "ai");
  assert.deepEqual([(await twin.page(false)).looks.layouts, (await saved()).layouts], [{}, {}]);
  await twin.looks({ layout: first, item: "shelf1", colour: "#ff0000" });
  fails.on = "room-looks.json";
  assert.equal(await twin.save(first, layout("Now", ["desk1"])), "ok", "colours that can't be saved don't hold up the layout");
});

test("a room file sent twice by the browser is put in once", async () => {
  const { twin, layouts } = await stand();
  const body = file([sent("One"), sent("Two")], { current: 1 });
  assert.deepEqual(await twin.bring(body, "0a1b2c3d"), { result: "ok", id: "0a1b2c3d", free: 6 });
  assert.deepEqual(await twin.bring(body, "0a1b2c3d"), { result: "ok", id: "0a1b2c3d", free: 6 });
  assert.equal(await layouts(), 2);
  assert.equal((await twin.page(false)).current, "0a1b2c3d");
});
