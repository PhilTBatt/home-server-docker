// @ts-check
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";
import { buildLessons, notHeardSays, notSetUpSays } from "./gadgets-pico.js";
import { gadgetDoors, gadgetLines, gadgetsPageLink } from "./room-gadget-panel.js";
import { firstPlace, gadgetState, gadgetWallLines, gadgetWords, gadgetsEveryMs, mostGadgets, placeAt, readGadgetList, readRoomGadgets, readingsWords, restsOn, sceneGadgets, topUnder } from "./room-gadgets.js";
import { itemKinds } from "./room-twin.js";
import { pageOf, routeFrom } from "./sections.js";

/**
 * @typedef {import("./room-gadgets.js").RoomGadget} RoomGadget
 * @typedef {import("./room-gadgets.js").Readings} Readings
 * @typedef {import("./room-twin.js").Item} Item
 */

const read = (/** @type {string} */ file) => readFileSync(new URL(file, import.meta.url), "utf8");
const now = Date.parse("2026-12-29T12:00:00.000Z");
const room = { width: 402, depth: 500, height: 250 };
/** @type {Readings} */
const none = { temperature: null, humidity: null, light: null, open: null, moving: null };
/** @type {RoomGadget} */
const box = { id: "room-box-1", name: "Example box", kind: "roombox", place: { x: 100, y: 120, z: 75 }, on: true, heardAt: "2026-12-29T11:59:30.000Z", setUp: true, update: false, readings: { ...none, temperature: 21.44, humidity: 47.6, light: 120.4 } };
/** @type {RoomGadget} */
const pad = { id: "pad-1", name: "Example pad", kind: "pad", place: null, on: true, heardAt: null, setUp: true, update: false, readings: null };
/** @type {(more?: Partial<Item>) => Item} */
const item = (more = {}) => ({ id: "i1", kind: "desk", name: "", x: 200, y: 100, z: 0, width: 140, depth: 70, height: 75, turn: 0, ...more });

test("the reader keeps every good gadget as it was sent, a plugged-in pad that has never been heard among them", () => {
  assert.deepEqual(readRoomGadgets({ guest: false, gadgets: [box, pad] }), { guest: false, gadgets: [box, pad] });
  assert.deepEqual(readRoomGadgets({ guest: true, gadgets: [] }), { guest: true, gadgets: [] });
  const quiet = { ...box, on: null, heardAt: null, readings: null };
  assert.deepEqual(readGadgetList([quiet, { ...box, on: false, readings: { ...none, open: false, moving: true } }])?.length, 2);
  assert.equal(readGadgetList([{ ...box, name: "\u{1f916}".repeat(40) }])?.length, 1, "a name is counted in characters, as the API counts it");
  assert.equal(readGadgetList([{ ...box, kind: "newthing" }])?.length, 1, "a kind from a newer API still shows");
  assert.equal(readGadgetList([{ ...box, place: { x: 2000, y: 2000, z: 500 } }, { ...box, place: { x: 0, y: 0, z: 0 } }])?.length, 2);
});

test("a reply of the wrong shape or with more than sixteen is refused whole", () => {
  for (const bad of [null, undefined, [], "x", {}, { gadgets: [] }, { guest: "no", gadgets: [] }, { guest: false }, { guest: false, gadgets: {} }]) assert.equal(readRoomGadgets(bad), null, JSON.stringify(bad));
  for (const bad of [null, undefined, {}, "x", { length: 0 }]) assert.equal(readGadgetList(bad), null);
  const many = (/** @type {number} */ count) => Array.from({ length: count }, (_, at) => ({ ...box, id: `box-${at}` }));
  assert.equal(readGadgetList(many(mostGadgets))?.length, 16);
  assert.equal(readGadgetList(many(17)), null);
  assert.equal(readRoomGadgets({ guest: false, gadgets: many(17) }), null);
});

test("one bad gadget is left out and the rest stay", () => {
  /** @type {Record<string, unknown>[]} */
  const wrong = [
    ...["", "Room", "a b", "a_b", "../x", "a".repeat(25), 4, null].map((id) => ({ id })),
    ...["", "x".repeat(41), "a\u0000b", "a\nb", "a\u0085b", "a\u200bb", "a\u202eb", "a\u2060b", "\ufeffa", null, 5].map((name) => ({ name })),
    ...["", "Robot", "room-box", "a".repeat(21), 5, null].map((kind) => ({ kind })),
    ...[undefined, [], {}, { x: 1, y: 1 }, { x: -1, y: 1, z: 1 }, { x: 2001, y: 1, z: 1 }, { x: 1, y: 2001, z: 1 }, { x: 1, y: 1, z: 501 }, { x: NaN, y: 1, z: 1 }, { x: "1", y: 1, z: 1 }].map((place) => ({ place })),
    ...[undefined, 1, "on"].map((on) => ({ on })),
    ...[undefined, "yesterday", "", 5, `2026-12-29T11:59:30.000Z${" ".repeat(20)}`].map((heardAt) => ({ heardAt })),
    ...[undefined, null, 1].flatMap((flag) => [{ setUp: flag }, { update: flag }]),
    ...[undefined, [], {}, { ...none, temperature: "21" }, { ...none, temperature: Infinity }, { ...none, humidity: -101 }, { ...none, light: 1_000_001 }, { ...none, open: 1 }, { ...none, moving: "no" }].map((readings) => ({ readings })),
  ];
  for (const change of wrong) assert.deepEqual(readGadgetList([{ ...box, ...change }, pad]), [pad], JSON.stringify(change));
  assert.deepEqual(readGadgetList([null, "x", [], pad]), [pad]);
});

test("a gadget is on, off or not known, and only the placed ones are in the scene", () => {
  assert.deepEqual([true, false, null].map((on) => gadgetState({ ...box, on })), ["on", "off", "unknown"]);
  const scene = { key: "gadget-room-box-1", kind: "roombox", x: 100, y: 120, z: 75, state: "on", label: "Example box", picked: false };
  assert.deepEqual(sceneGadgets([box, pad]), [scene]);
  assert.deepEqual(sceneGadgets([box], "gadget-room-box-1"), [{ ...scene, picked: true }]);
  assert.equal(sceneGadgets([box], "room-box-1")[0].picked, false);
  assert.deepEqual(sceneGadgets([]), []);
});

test("readings are said in the hub's own words, and what isn't measured isn't said", () => {
  assert.equal(readingsWords(null), "");
  assert.equal(readingsWords(none), "");
  assert.equal(readingsWords(box.readings), "21.4\u00b0C \u00b7 48% humidity \u00b7 120 lux");
  assert.equal(readingsWords({ ...none, temperature: 0, humidity: 0, light: 0 }), "0.0\u00b0C \u00b7 0% humidity \u00b7 0 lux", "nought is a reading");
  assert.deepEqual([true, false].map((open) => readingsWords({ ...none, open })), ["Open", "Shut"]);
  assert.deepEqual([true, false].map((moving) => readingsWords({ ...none, moving })), ["movement now", ""]);
});

test("the panel says each state in a line, then the readings, then an update", () => {
  assert.deepEqual(gadgetLines(box, now), ["On. Heard just now.", "21.4\u00b0C \u00b7 48% humidity \u00b7 120 lux."]);
  assert.deepEqual(gadgetLines({ ...box, on: false, heardAt: "2026-12-29T08:03:00.000Z", readings: null, update: true }, now), ["Off or asleep. Last heard 08:03.", "A newer program is ready for it."]);
  assert.deepEqual(gadgetLines({ ...box, on: null, heardAt: null, readings: none }, now), [notHeardSays]);
  assert.deepEqual(gadgetLines({ ...box, setUp: false, on: null, heardAt: null, readings: null }, now), [notSetUpSays]);
  assert.deepEqual([true, false, null].map((on) => gadgetLines({ ...pad, on }, now)), [["Connected."], ["Not connected."], ["Not heard from since the hub last started."]], "a pad never needs a time");
});

test("the wall counts what's on and says two gadgets' readings at most", () => {
  assert.deepEqual(gadgetWallLines([]), []);
  assert.deepEqual(gadgetWallLines([{ ...pad, on: null }]), ["0 of 1 gadget on now."]);
  assert.deepEqual(gadgetWallLines([pad, { ...box, on: false, readings: none }]), ["1 of 2 gadgets on now."]);
  const door = { ...box, id: "door-1", name: "Example door", readings: { ...none, open: true } };
  assert.deepEqual(gadgetWallLines([pad, box, door, { ...door, id: "door-2", name: "Third" }]), ["4 of 4 gadgets on now.", "Example box: 21.4\u00b0C \u00b7 48% humidity \u00b7 120 lux.", "Example door: Open."]);
});

test("the top under a spot follows turned furniture and the highest thing there, and passes over what nothing stands on", () => {
  const desk = item();
  assert.deepEqual([topUnder([], 200, 100), topUnder([desk], 270, 135), topUnder([desk], 271, 100), topUnder([desk], 200, 136)], [0, 75, 0, 0]);
  for (const turn of /** @type {const} */ ([90, 270])) assert.deepEqual([topUnder([item({ turn })], 200, 170), topUnder([item({ turn })], 270, 100)], [75, 0], String(turn));
  assert.equal(topUnder([item({ turn: 180 })], 270, 100), 75);
  const stacked = item({ id: "i2", kind: "box", z: 75, width: 50, depth: 50, height: 50 });
  assert.deepEqual([topUnder([desk, stacked], 200, 100), topUnder([stacked, desk], 200, 100), topUnder([desk, stacked], 250, 100)], [125, 125, 75]);
  for (const kind of itemKinds) assert.equal(topUnder([item({ kind })], 200, 100), restsOn.includes(kind) ? 75 : 0, kind);
  for (const kind of restsOn) assert.ok(itemKinds.includes(kind), kind);
  assert.equal(topUnder([item({ z: 400, height: 500 })], 200, 100), 500);
});

test("a dropped gadget snaps to 5 cm, stays in the room and rests on what's under it", () => {
  assert.deepEqual(placeAt(room, 203, 98, [item()]), { x: 205, y: 100, z: 75 });
  assert.deepEqual(placeAt(room, 12, 402, []), { x: 10, y: 400, z: 0 });
  assert.deepEqual(placeAt(room, -30, 900, []), { x: 0, y: 500, z: 0 });
  assert.deepEqual(placeAt(room, 9999, -1, []), { x: 402, y: 0, z: 0 }, "the wall itself, though it isn't a multiple of five");
  assert.equal(placeAt(room, 268, 100, [item()]).z, 75, "the snapped spot is the one looked under");
  assert.equal(placeAt(room, 273, 100, [item()]).z, 0);
  assert.equal(placeAt(room, 200, 100, [item({ z: 200, height: 100 })]).z, 250, "never above the ceiling");
});

test("a new gadget starts on the desk, then a table, then the middle of the floor", () => {
  const desk = item({ x: 300, y: 400 });
  const table = item({ id: "i2", kind: "table", x: 100, y: 200, height: 60 });
  assert.deepEqual(firstPlace(room, [table, desk]), { x: 300, y: 400, z: 75 });
  assert.deepEqual(firstPlace(room, [item({ kind: "sofa", x: 50, y: 50 }), table]), { x: 100, y: 200, z: 60 });
  assert.deepEqual(firstPlace(room, []), { x: 200, y: 250, z: 0 });
});

test("every kind the API knows has words, and the limits agree", () => {
  const source = read("../api/src/modules/gadgets/gadgets.ts");
  const kinds = [...(/export const gadgetKinds = \[([^\]]+)\]/.exec(source)?.[1] ?? "").matchAll(/"([a-z]+)"/g)].map((one) => one[1]);
  assert.ok(kinds.length >= 15);
  assert.deepEqual(Object.keys(gadgetWords).sort(), [...kinds].sort());
  for (const words of Object.values(gadgetWords)) assert.match(words, /^\S.*\S$/);
  assert.equal(Number(/export const mostGadgets = (\d+);/.exec(source)?.[1]), mostGadgets);
  assert.equal(gadgetsEveryMs, 10_000);
  for (const kind of Object.keys(gadgetDoors)) assert.ok(kinds.includes(kind), kind);
});

test("every door opens a real guide or a page that's there", async () => {
  const built = await build({ entryPoints: [new URL("./src/circuits/lessons.ts", import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent" });
  const { lessons } = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
  for (const [kind, door] of Object.entries(gadgetDoors)) {
    assert.notEqual(door.words, "", kind);
    const [page, hash] = door.href.split("#");
    assert.match(page, /^[a-z-]+\.html$/, kind);
    assert.ok(existsSync(new URL(page, import.meta.url)), `${kind}: ${page}`);
    if (hash === undefined) continue;
    assert.match(hash, /^guide\//, kind);
    assert.ok(lessons.some((/** @type {any} */ one) => `guide/${one.id}` === hash && one.guide !== undefined), `${kind}: ${hash}`);
  }
  assert.deepEqual(Object.keys(buildLessons).filter((kind) => gadgetDoors[kind] === undefined), []);
  assert.deepEqual(gadgetDoors.robot, { href: "drive.html", words: "Drive it" });
  assert.equal(routeFrom(gadgetsPageLink.slice(1)).page, "gadgets");
  assert.deepEqual(pageOf("gadgets")?.views.map((view) => view.cards), [["gadgets-card"]]);
});

test("the wall loads nothing but the room's own three files for this", () => {
  const imports = (/** @type {string} */ file) => [...read(file).matchAll(/^import .* from "([^"]+)";$/gm)].map((one) => one[1]);
  assert.deepEqual(imports("./room-gadgets.js"), []);
  assert.deepEqual(imports("./room-live.js"), []);
  assert.deepEqual(imports("./room-twin.js"), ["./room-gadgets.js", "./room-live.js"]);
});

test("a dragged gadget lands on what the finger points at, highest first, the same all along a drag, and one on a wall keeps its height", async () => {
  const { dropPlace, isPastWalls } = await import("./room-gadgets.js");
  const size = { width: 400, depth: 500, height: 250 };
  /** @type {import("./room-twin.js").Item} */
  const desk = { id: "i1", kind: "desk", name: "", x: 200, y: 100, z: 0, width: 140, depth: 70, height: 75, turn: 0 };
  /** @type {(place: import("./room-gadgets.js").Place, kind?: string) => import("./room-gadgets.js").RoomGadget} */
  const one = (place, kind = "robot") => ({ id: "x-1", name: "X", kind, place, on: true, heardAt: null, setUp: true, update: false, readings: null });
  const ray = (/** @type {number} */ floorY) => (/** @type {number} */ height) => ({ x: 200, y: floorY + height });
  assert.deepEqual(dropPlace(ray(30), one({ x: 10, y: 10, z: 0 }), size, [desk]), { x: 200, y: 105, z: 75 }, "from the floor onto the desk");
  for (let y = -10; y < 200; y += 2) assert.deepEqual(dropPlace(ray(y), one({ x: 1, y: 1, z: 0 }), size, [desk]), dropPlace(ray(y), one({ x: 1, y: 1, z: 75 }), size, [desk]), `the same whatever height it had, at ${y}`);
  assert.deepEqual(dropPlace(ray(100), one({ x: 10, y: 10, z: 0 }), size, [desk]), { x: 200, y: 135, z: 75 }, "let go on the desk's front, it goes on the desk, not on the floor behind");
  assert.deepEqual(dropPlace(ray(300), one({ x: 200, y: 100, z: 75 }), size, [desk]), { x: 200, y: 300, z: 0 });
  assert.equal(dropPlace(ray(30), one({ x: 10, y: 10, z: 120 }, "doorboard"), size, [desk])?.z, 120);
  assert.equal(dropPlace(() => null, one({ x: 10, y: 10, z: 0 }), size, [desk]), null);
  assert.deepEqual([isPastWalls({ x: 400, y: 500, z: 250 }, size), isPastWalls({ x: 401, y: 0, z: 0 }, size), isPastWalls({ x: 0, y: 0, z: 251 }, size)], [false, true, true]);
});

test("when the hub can't be read a gadget's panel says so, not that it's on", async () => {
  const { gadgetLines, notKnownSays } = await import("./room-gadget-panel.js");
  const now = Date.parse("2026-12-29T18:00:00.000Z");
  assert.deepEqual(gadgetLines({ id: "x-1", name: "X", kind: "robot", place: null, on: null, heardAt: "2026-12-29T17:59:50.000Z", setUp: true, update: true, readings: null }, now, false), [notKnownSays]);
});
