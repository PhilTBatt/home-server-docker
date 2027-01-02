// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test, { mock } from "node:test";
import { againSays, awaySays, beamLines, createLayoutSaver, loggedOutSays, openingLayout, newLayoutName, footprint, surfaceWords, freeId, itemKinds, itemSizes, keepInside, layoutBody, moveTo, newItem, newPart, newProjector, notLoadedSays, placeDevice, readRoomTwinPage, readRoomWallPage, roomWallView, savedSays, saveAfterMs, saveAgainMs, savingSays, sceneOf, snap, turned, unplaced, unsaved, wholeFrom, without } from "./room-twin.js";

/** @typedef {import("./room-twin.js").Layout} Layout */

const room = { width: 400, depth: 500, height: 250 };
/** @type {(x: number, y: number, z: number, on?: string, item?: string | null) => import("./room-twin.js").Hit} */
const hit = (x, y, z, on = "back wall", item = null) => ({ x, y, z, on, item });
/** @type {import("./room-twin.js").Beam} */
const beam = { lens: { x: 200, y: 400, z: 120 }, centre: hit(200, 0, 120), corners: [hit(33.3, 0, 213.8), hit(366.7, 0, 213.8), hit(366.7, 0, 26.2), hit(33.3, 0, 26.2)], distance: 400, width: 333, height: 188, surface: "back wall", landsOn: ["back wall"], fits: true, parts: [] };
/** @type {Layout} */
const layout = {
  id: "0a1b2c3d",
  name: "Now",
  by: "app",
  current: true,
  shown: true,
  items: [{ id: "i1", kind: "desk", name: "", x: 200, y: 100, z: 0, width: 140, depth: 70, height: 75, turn: 0, outside: false }],
  devices: [{ id: "0123456789ab", x: 200, y: 100, z: 75, name: "Example TV", kind: "tv", online: true, known: true }],
  projector: { x: 200, y: 400, z: 120, aim: 0, tilt: 0, throw: 1.2, parts: [] },
  beam,
  beamWhy: null,
};
const page = { kind: "room", guest: false, room, current: "0a1b2c3d", shown: "0a1b2c3d", layouts: [layout], devices: { state: "ok", list: [{ id: "0123456789ab", name: "Example TV", kind: "tv", online: true }, { id: "ba9876543210", name: "Example speaker", kind: "speaker", online: false }] }, counts: { layouts: 1, drafts: 0 } };

test("the room page is read strictly: a known shape, or nothing", () => {
  assert.deepEqual(readRoomTwinPage(page), page);
  for (const bad of [null, {}, { ...page, kind: "house" }, { ...page, current: "ffffffff" }, { ...page, room: { width: 50, depth: 500, height: 250 } }, { ...page, layouts: [{ ...layout, items: [{ ...layout.items[0], kind: "piano" }] }] }, { ...page, layouts: [{ ...layout, name: "a\u202eb" }] }, { ...page, layouts: [{ ...layout, beam: { ...beam, corners: [] } }] }, { ...page, devices: { state: "maybe", list: [] } }]) assert.equal(readRoomTwinPage(bad), null, JSON.stringify(bad).slice(0, 80));
  assert.deepEqual(readRoomTwinPage({ ...page, devices: { state: "ok", list: [{ id: "x", name: "Bad", kind: "tv", online: true }, ...page.devices.list] } })?.devices.list.length, 2, "a device that isn't the right shape is left out");
  const wall = { kind: "room", guest: false, room, layout, layouts: 1, devices: "ok" };
  assert.deepEqual(readRoomWallPage(wall), wall);
  for (const bad of [{ ...wall, layouts: 9 }, { ...wall, devices: "x" }, { ...wall, layout: { ...layout, by: "jarvis" } }]) assert.equal(readRoomWallPage(bad), null);
});

test("every kind has a size, new items start in the middle with a free id, and turning swaps the footprint and keeps it inside", () => {
  for (const kind of itemKinds) assert.ok(itemSizes[kind] !== undefined, kind);
  assert.equal(freeId([{ ...layout.items[0], id: "i1" }, { ...layout.items[0], id: "i3" }]), "i2");
  assert.equal(newItem("bed", room, layout.items, ["i2", "i3"]).id, "i4", "one whose colour is still kept isn't used again");
  assert.deepEqual(newItem("bed", room, layout.items), { id: "i2", kind: "bed", name: "", x: 200, y: 250, z: 0, width: 140, depth: 200, height: 50, turn: 0 });
  assert.equal(newItem("piano", room, []).kind, "box");
  const window = newItem("window", room, []);
  assert.equal(window.z, 90);
  const bed = { ...newItem("bed", room, []), x: 70, y: 400 };
  const once = turned(bed, room);
  assert.deepEqual([once.turn, footprint(once)], [90, { across: 200, along: 140 }]);
  assert.equal(once.x, 100, "pushed in off the left wall");
  assert.equal(turned(turned(turned(once, room), room), room).turn, 0);
});

test("keeping inside clamps an item to the walls and under the ceiling, and snapping rounds to 5 cm", () => {
  const item = layout.items[0];
  assert.deepEqual([keepInside({ ...item, x: -50, y: 900 }, room).x, keepInside({ ...item, x: -50, y: 900 }, room).y], [70, 465]);
  assert.equal(keepInside({ ...item, z: 240 }, room).z, 175);
  assert.deepEqual([snap(12), snap(13), snap(-2)], [10, 15, -0]);
});

test("dragging moves an item, a device or the projector, snapped and kept in the room; taking out leaves the rest", () => {
  const moved = moveTo(layout, "item-i1", 1000, 33, room);
  assert.deepEqual([moved.items[0].x, moved.items[0].y], [330, 35]);
  assert.deepEqual([moveTo(layout, "device-0123456789ab", 52, 999, room).devices[0].x, moveTo(layout, "device-0123456789ab", 52, 999, room).devices[0].y], [50, 500]);
  const aimed = moveTo(layout, "projector", -20, 251, room).projector;
  assert.deepEqual([aimed?.x, aimed?.y], [1, 250]);
  assert.equal(moveTo(layout, "nothing", 1, 1, room), layout);
  assert.equal(without(layout, "item-i1").items.length, 0);
  assert.equal(without(layout, "device-0123456789ab").devices.length, 0);
  assert.equal(without(layout, "projector").projector, null);
});

test("a saved body is only what the hub takes: no outside, beam, names from devices or flags", () => {
  assert.deepEqual(layoutBody(layout), { name: "Now", items: [{ id: "i1", kind: "desk", name: "", x: 200, y: 100, z: 0, width: 140, depth: 70, height: 75, turn: 0 }], devices: [{ id: "0123456789ab", x: 200, y: 100, z: 75 }], projector: { x: 200, y: 400, z: 120, aim: 0, tilt: 0, throw: 1.2, parts: [] } });
  assert.deepEqual([unsaved(layout).beam, unsaved(layout).beamWhy], [null, "The beam is worked out again once this is saved."]);
});

test("devices already in this layout aren't offered again, a placed one starts on desk height in the middle, and a projector and parts start sensibly", () => {
  const read = /** @type {import("./room-twin.js").RoomTwinPage} */ (readRoomTwinPage(page));
  assert.deepEqual(unplaced(read, layout).map((one) => one.id), ["ba9876543210"]);
  const placed = placeDevice(layout, read.devices.list[1], room);
  assert.deepEqual(placed.devices[1], { id: "ba9876543210", x: 200, y: 250, z: 75, name: "Example speaker", kind: "speaker", online: false, known: true });
  assert.equal(placeDevice(placed, read.devices.list[1], room), placed, "never twice");
  assert.deepEqual(newProjector(room), { x: 200, y: 440, z: 120, aim: 0, tilt: 0, throw: 1.2, parts: [] });
  assert.deepEqual(newPart("clock"), { kind: "clock", left: 0.75, top: 0.05, width: 0.2, height: 0.25 });
  assert.equal(newPart("video").kind, "card");
});

test("numbers typed in are whole and in range, or refused", () => {
  assert.deepEqual(["12", " 400 ", "-5", "1.5", "", "abc", "99999"].map((text) => wholeFrom(text, -10, 500)), [12, 400, -5, null, null, null, null]);
  assert.equal(wholeFrom("600", 0, 500), null);
});

test("the beam is said in plain words: its size, where it lands, how far, what it spills onto and where each part lands", () => {
  assert.deepEqual(beamLines(layout, room), ["Picture 333 by 188 cm on the back wall, 4.0 m away."]);
  const spilling = { ...layout, beam: { ...beam, fits: false, landsOn: ["back wall", "ceiling"], parts: [{ kind: "clock", corners: beam.corners, landsOn: ["back wall"] }] } };
  assert.deepEqual(beamLines(spilling, room), ["Picture 333 by 188 cm on the back wall, 4.0 m away.", "It spills onto the ceiling.", "Clock lands on the back wall."]);
  assert.deepEqual(beamLines({ ...layout, beam: null, beamWhy: "No projector is placed in this layout" }, room), ["No projector is placed in this layout"]);
  assert.deepEqual(beamLines(layout, null), ["Set the room's size first."]);
  assert.deepEqual([surfaceWords(["ceiling", "right wall"]), surfaceWords(["floor", "desk", "Shelf by the door"]), surfaceWords([])], ["the ceiling and the right wall", "the floor, the desk and Shelf by the door", "something else"]);
});

test("the scene has a box per item with its turned footprint, a dot per device lit by whether it's on, the projector and the beam's corners", () => {
  const scene = sceneOf(room, { ...layout, items: [{ ...layout.items[0], turn: 90 }] }, { picked: "item-i1" });
  assert.deepEqual(scene.boxes, [{ key: "item-i1", x: 200, y: 100, z: 0, across: 70, along: 140, height: 75, tone: "wood", label: "Desk", picked: true, outside: false, shape: "desk", turn: 90, width: 140, depth: 70, colour: null, live: null }]);
  assert.deepEqual([scene.looks, scene.sky], [null, null]);
  assert.deepEqual(scene.dots, [{ key: "device-0123456789ab", x: 200, y: 100, z: 75, state: "on", label: "Example TV", picked: false }]);
  assert.deepEqual(scene.projector, { key: "projector", x: 200, y: 400, z: 120, aim: 0, tilt: 0, picked: false });
  assert.deepEqual(scene.beam?.lens, [200, 400, 120]);
  assert.deepEqual(scene.beam?.corners[0], [33.3, 0, 213.8]);
  const guest = sceneOf(room, layout, { guest: true });
  assert.deepEqual([guest.dots[0].state, guest.dots[0].label], ["unknown", "TV"], "a guest sees the kind, never the name or whether it's on");
  assert.equal(sceneOf(room, { ...layout, devices: [{ ...layout.devices[0], name: "", kind: null, known: false, online: null }] }).dots[0].label, "A device the scout no longer sees");
});

test("the wall's view says the room's size, which layout, the beam and the devices on, and asks for the room or a layout when there's none", () => {
  const view = roomWallView({ kind: "room", guest: false, room, layout, layouts: 2, devices: "ok" }, { guestNow: false });
  assert.deepEqual([view.title, view.layout, view.lines, view.guest, view.empty], ["4.0 m by 5.0 m, 2.5 m high", "How the room is now: Now", ["Picture 333 by 188 cm on the back wall, 4.0 m away.", "1 of 1 device on now."], "", ""]);
  assert.ok(view.scene !== null);
  const draft = roomWallView({ kind: "room", guest: false, room, layout: { ...layout, current: false, by: "ai", items: [{ ...layout.items[0], outside: true }, { ...layout.items[0], id: "i2", outside: true }] }, layouts: 2, devices: "stale" }, { guestNow: true });
  assert.deepEqual([draft.layout, draft.lines.slice(1), draft.guest], ["Suggested by Jarvis or Claude: Now", ["1 device placed.", "2 items poke past a wall."], "Guest mode"]);
  assert.match(roomWallView({ kind: "room", guest: false, room: null, layout: null, layouts: 0, devices: "off" }, { guestNow: false }).empty, /Set the room's size/);
  assert.match(roomWallView({ kind: "room", guest: false, room, layout: null, layouts: 0, devices: "off" }, { guestNow: false }).empty, /Add a layout/);
  assert.match(roomWallView({ kind: "room", guest: false, room, layout: null, layouts: 1, devices: "off" }, { guestNow: false }).empty, /Pick a layout to show/, "with only a suggestion, the wall says to pick one");
});

test("the wall's room reads its gadgets when they're sent, and a wrong list is none rather than no room", () => {
  const wall = { kind: "room", guest: false, room, layout, layouts: 2, devices: "ok" };
  const gadget = { id: "room-box-1", name: "Example box", kind: "roombox", place: { x: 100, y: 120, z: 75 }, on: true, heardAt: "2026-12-29T11:59:30.000Z", setUp: true, update: false, readings: { temperature: 21, humidity: null, light: null, open: null, moving: null } };
  assert.equal("gadgets" in (readRoomWallPage(wall) ?? {}), false, "an API from before sends none");
  assert.deepEqual(readRoomWallPage({ ...wall, gadgets: [gadget] }), { ...wall, gadgets: [gadget] });
  assert.deepEqual(readRoomWallPage({ ...wall, gadgets: [gadget, { ...gadget, id: "NO" }] }), { ...wall, gadgets: [gadget] });
  for (const gadgets of [null, "x", {}, Array(17).fill(gadget)]) assert.deepEqual(readRoomWallPage({ ...wall, gadgets }), { ...wall, gadgets: [] });
});

test("the wall says and draws the placed gadgets after the devices, never to a guest, and is as it was without any", () => {
  /** @type {import("./room-twin.js").RoomWallPage} */
  const wall = { kind: "room", guest: false, room, layout: { ...layout, items: [{ ...layout.items[0], outside: true }] }, layouts: 2, devices: "ok" };
  /** @type {import("./room-gadgets.js").RoomGadget} */
  const gadget = { id: "room-box-1", name: "Example box", kind: "roombox", place: { x: 100, y: 120, z: 75 }, on: true, heardAt: null, setUp: true, update: false, readings: { temperature: 21, humidity: null, light: null, open: null, moving: null } };
  const plain = roomWallView(wall, { guestNow: false });
  const view = roomWallView({ ...wall, gadgets: [gadget, { ...gadget, id: "loose", place: null }] }, { guestNow: false });
  assert.deepEqual(view.lines.slice(1), ["1 of 1 device on now.", "1 of 1 gadget on now.", "Example box: 21.0\u00b0C.", "1 item pokes past a wall."]);
  assert.deepEqual(view.scene, { ...plain.scene, gadgets: [{ key: "gadget-room-box-1", kind: "roombox", x: 100, y: 120, z: 75, state: "on", label: "Example box", picked: false }] });
  assert.equal("gadgets" in (plain.scene ?? {}), false);
  for (const gadgets of [[], [{ ...gadget, place: null }]]) assert.deepEqual(roomWallView({ ...wall, gadgets }, { guestNow: false }), plain);
  assert.deepEqual(roomWallView({ ...wall, gadgets: [gadget] }, { guestNow: true }), roomWallView(wall, { guestNow: true }));
  assert.deepEqual(roomWallView({ ...wall, guest: true, gadgets: [gadget] }, { guestNow: false }), roomWallView({ ...wall, guest: true }, { guestNow: false }));
});

test("the room page is its own file, served with the policy: a module script from the build, no inline script or style, rp- classes only", () => {
  const html = readFileSync(new URL("./room.html", import.meta.url), "utf8");
  assert.match(html, /<script type="module" src="dist\/room-twin\.js"><\/script>/);
  assert.doesNotMatch(html, /<script>|<style|style="|\son[a-z]+="|https?:\/\//);
  for (const name of html.match(/class="([^"]+)"/g) ?? []) for (const one of name.slice(7, -1).split(" ")) assert.match(one, /^rp-/, one);
  const css = readFileSync(new URL("./room.css", import.meta.url), "utf8");
  for (const selector of css.match(/\.[a-z][a-z-]*/g) ?? []) assert.match(selector, /^\.rp-/, selector);
  const phone = readFileSync(new URL("./style.css", import.meta.url), "utf8");
  assert.doesNotMatch(phone, /\.rp-/, "the phone page's own styles never use rp-");
  const index = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  assert.match(index, /<section id="room-twin-card" class="card"[^>]*hidden>[\s\S]*?<a href="room\.html">Open the room in 3D<\/a>/);
  const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.match(app, /byId\("room-twin-card"\)\.hidden = features\.roomTwin !== true;/);
});

test("the wall's room page uses rt- classes only, its own stage word, and nothing on it moves on its own", () => {
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  const section = html.slice(html.indexOf('<section id="room-page"'), html.indexOf("\n      </section>", html.indexOf('<section id="room-page"')));
  for (const name of section.match(/class="([^"]+)"/g) ?? []) for (const one of name.slice(7, -1).split(" ")) assert.match(one, /^rt-/, one);
  assert.match(html, /<link rel="stylesheet" href="wall-room\.css">/);
  const css = readFileSync(new URL("./wall-room.css", import.meta.url), "utf8");
  for (const selector of css.match(/\.[a-z][a-z-]*/g) ?? []) assert.match(selector, /^\.(?:rt-[a-z-]+|stage|system|jarvis|top|clock|middle|morning|quiet)$/, selector);
  assert.doesNotMatch(css, /infinite/);
  const others = ["wall.css", "wall-low-power.css", "wall-sky.css"].map((file) => readFileSync(new URL(`./${file}`, import.meta.url), "utf8")).join("\n");
  assert.doesNotMatch(others, /\.rt-/, "no other wall styles use rt-");
  for (const size of css.match(/font-size:\s*(\d+)px/g) ?? []) assert.ok(Number(size.replace(/\D/g, "")) >= 14, size);
});

test("the phone opens the layout it had, else the shown one, else how the room is, else the first, so a lone suggestion still opens", () => {
  const one = (id) => ({ id });
  const page = (shown, current, ids) => /** @type {any} */ ({ shown, current, layouts: ids.map(one) });
  assert.equal(openingLayout(page("b", "a", ["a", "b", "c"]), "c"), "c");
  assert.equal(openingLayout(page("b", "a", ["a", "b"]), "gone"), "b");
  assert.equal(openingLayout(page(null, "a", ["a", "b"]), null), "a");
  assert.equal(openingLayout(page(null, null, ["s"]), null), "s");
  assert.equal(openingLayout(page(null, null, []), null), null);
});

test("a new layout is named for how the room is now until one is, then it's just a new layout, even after a suggestion or a copy", () => {
  assert.equal(newLayoutName(/** @type {any} */ ({ current: null, layouts: [] })), "How it is now");
  assert.equal(newLayoutName(/** @type {any} */ ({ current: null, layouts: [{ id: "s" }] })), "How it is now");
  assert.equal(newLayoutName(/** @type {any} */ ({ current: "a", layouts: [{ id: "a" }] })), "New layout");
});

test("the phone's page uses these, so what's tested is what it does", () => {
  const source = readFileSync(new URL("./src/room-twin.tsx", import.meta.url), "utf8");
  assert.match(source, /const id = openingLayout\(read, keep\);/);
  assert.match(source, /\{ name: newLayoutName\(page\), items: \[\]/);
});

test("a room file that's damaged is said to be, never as a hub that can't be reached, and what's on the page is said to be how it was", () => {
  const damaged = { ok: false, status: 500, json: { error: "The file your 3D room is in is damaged, so it isn't shown or changed", damaged: true } };
  assert.equal(notLoadedSays(damaged, false), "The file your 3D room is in is damaged, so it isn't shown or changed.");
  assert.equal(notLoadedSays(damaged, true), "The file your 3D room is in is damaged, so it isn't shown or changed. This is the room as it was last read.");
  assert.equal(notLoadedSays({ ok: false, status: 502, json: null }, false), "The hub couldn't be reached. Trying again...");
  assert.equal(notLoadedSays(null, true), "The hub couldn't be reached.");
  assert.match(readFileSync(new URL("./src/room-twin.tsx", import.meta.url), "utf8"), /setStatus\(\{ text: notLoadedSays\(reply, known\.current\), bad: true \}\)/);
});

/**
 * @param {(layout: Layout) => unknown} answer
 */
function saverWith(answer) {
  mock.timers.reset();
  mock.timers.enable({ apis: ["setTimeout"] });
  /** @type {string[]} */
  const put = [];
  /** @type {string[]} */
  const said = [];
  /** @type {string[]} */
  const read = [];
  const saver = createLayoutSaver({
    put: async (one) => {
      put.push(one.name);
      return /** @type {any} */ (await answer(one));
    },
    say: (text) => void said.push(text),
    saved: async (id) => void read.push(id),
  });
  const settle = async () => {
    for (let turn = 0; turn < 20; turn++) await new Promise((done) => setImmediate(done));
  };
  const pass = async (/** @type {number} */ ms) => {
    mock.timers.tick(ms);
    await settle();
  };
  return { saver, put, said, read, settle, pass };
}
const named = (/** @type {string} */ name) => ({ ...layout, name });
const fine = { ok: true, status: 200, json: { ok: true } };

test("a change made while the last one is on its way is saved after it, never lost under the hub's older answer, and one at a time", async () => {
  /** @type {((reply: unknown) => void)[]} */
  const waiting = [];
  const { saver, put, said, read, settle, pass } = saverWith(() => new Promise((done) => waiting.push(done)));
  saver.change(named("one"));
  await pass(saveAfterMs - 1);
  assert.deepEqual(put, []);
  await pass(1);
  assert.deepEqual([put, said.at(-1)], [["one"], savingSays]);
  saver.change(named("two"));
  await pass(saveAfterMs);
  assert.deepEqual([put, saver.waiting()], [["one"], true], "the second waits for the first");
  waiting[0](fine);
  await settle();
  assert.deepEqual([put, read], [["one", "two"], []], "nothing's read back while there's more to send");
  waiting[1](fine);
  await settle();
  assert.deepEqual([read, said.at(-1), saver.waiting()], [["0a1b2c3d"], savedSays, false]);
});

test("with no signal or no login a change is kept and sent again by itself, the newest one, and it says so until it's saved", async () => {
  /** @type {unknown} */
  let reply = null;
  const { saver, put, said, pass } = saverWith(() => reply);
  saver.change(named("one"), 0);
  await pass(0);
  assert.deepEqual([put, said.at(-1), saver.lost()], [["one"], awaySays, true]);
  await pass(saveAgainMs);
  assert.equal(put.length, 2, "it tries again");
  saver.change(named("two"));
  reply = { ok: false, status: 401, json: {} };
  await pass(saveAgainMs);
  assert.deepEqual([put.at(-1), said.at(-1)], ["two", loggedOutSays]);
  reply = { ok: false, status: 500, json: { error: "The 3D room couldn't be saved" } };
  await pass(saveAgainMs);
  assert.equal(said.at(-1), `The 3D room couldn't be saved. ${againSays}`);
  assert.equal(await saver.flush(), false, "nothing else is done on top of it");
  reply = fine;
  await pass(saveAgainMs);
  assert.deepEqual([said.at(-1), saver.lost()], [savedSays, false]);
  const sent = put.length;
  await pass(10 * saveAgainMs);
  assert.equal(put.length, sent, "and then it stops");
});

test("a change that's being sent again still counts as one that could be lost, however long the hub takes to answer", async () => {
  /** @type {((reply: unknown) => void)[]} */
  const answers = [];
  const { saver, settle, pass } = saverWith(() => new Promise((done) => answers.push(done)));
  saver.change(named("one"), 0);
  await pass(0);
  assert.equal(saver.lost(), false, "a first try isn't one that could be lost yet");
  answers[0](null);
  await settle();
  assert.equal(saver.lost(), true);
  await pass(saveAgainMs);
  assert.deepEqual([answers.length, saver.waiting(), saver.lost()], [2, false, true], "it's on its way again, and leaving still asks");
  answers[1](fine);
  await settle();
  assert.equal(saver.lost(), false);
});

test("a change the hub can't keep because the room's file is damaged stays on the page and is sent again until it's kept", async () => {
  let broken = true;
  const { saver, put, said, pass } = saverWith(() => (broken ? { ok: false, status: 500, json: { error: "The file your 3D room is in is damaged", damaged: true } } : fine));
  saver.change(named("Moved desk"));
  await pass(saveAfterMs);
  assert.deepEqual([said.at(-1), saver.lost()], [`The file your 3D room is in is damaged. ${againSays}`, true]);
  broken = false;
  await pass(saveAgainMs);
  assert.deepEqual([put, said.at(-1), saver.lost()], [["Moved desk", "Moved desk"], savedSays, false]);
});

test("a change waiting its turn goes before anything else is done, one held under a finger goes when asked, and one the hub refuses is said once", async () => {
  const { saver, put, said, pass } = saverWith((one) => (one.name === "bad" ? { ok: false, status: 400, json: { error: "Send a layout" } } : fine));
  saver.change(named("one"));
  assert.deepEqual([await saver.flush(), put], [true, ["one"]]);
  await pass(saveAfterMs);
  assert.deepEqual(put, ["one"], "not sent twice");
  saver.change(named("dragged"), null);
  await pass(60_000);
  assert.deepEqual([put, saver.waiting()], [["one"], true]);
  await Promise.all([saver.flush(), saver.flush()]);
  assert.deepEqual(put, ["one", "dragged"]);
  saver.change(named("bad"), 0);
  await pass(0);
  assert.deepEqual([said.at(-1), saver.waiting(), saver.lost()], ["Send a layout. That wasn't saved.", false, false]);
  saver.change(named("gone"));
  saver.forget();
  await pass(60_000);
  assert.equal(put.at(-1), "bad", "a deleted layout's last change isn't sent");
  mock.timers.reset();
});

test("a layout deleted while its last change is on the way isn't kept from going by it, however that ends", async () => {
  for (const ends of [null, { ok: false, status: 500, json: {} }, { ok: false, status: 400, json: {} }, fine]) {
    /** @type {((reply: unknown) => void)[]} */
    const waiting = [];
    const { saver, put, settle, pass } = saverWith(() => new Promise((done) => waiting.push(done)));
    saver.change(named("one"), 0);
    await pass(0);
    saver.forget();
    const went = saver.flush();
    waiting[0](ends);
    await settle();
    assert.deepEqual([await went, saver.waiting(), saver.lost()], [true, false, false], JSON.stringify(ends));
    await pass(10 * saveAgainMs);
    assert.equal(put.length, 1, "and it's never sent again");
  }
  mock.timers.reset();
});

test("too many changes at once, or one that took too long, is sent again, and a drag that's started is the newest change there is", async () => {
  for (const status of [408, 429]) {
    const replies = [{ ok: false, status, json: {} }, fine];
    const { saver, put, pass } = saverWith(() => replies.shift());
    saver.change(named("one"), 0);
    await pass(0);
    assert.equal(saver.lost(), true, String(status));
    await pass(saveAgainMs);
    assert.deepEqual([put, saver.lost()], [["one", "one"], false]);
  }
  /** @type {((reply: unknown) => void)[]} */
  const waiting = [];
  const { saver, put, said, settle, pass } = saverWith(() => new Promise((done) => waiting.push(done)));
  saver.change(named("one"), 0);
  await pass(0);
  saver.change(named("two"), null);
  waiting[0](null);
  await settle();
  assert.equal(saver.lost(), true);
  await pass(saveAgainMs);
  assert.deepEqual(put, ["one", "two"], "never the older one over the newer");
  saver.change(named("three"), null);
  waiting[1](fine);
  await settle();
  assert.deepEqual([put.at(-1), said.at(-1)], ["three", savingSays], "it isn't called saved with more to send");
  mock.timers.reset();
});

test("the 3D room's page sends what's waiting before it switches, adds, copies or goes, asks before it deletes, and never reads over a change", () => {
  const source = readFileSync(new URL("./src/room-twin.tsx", import.meta.url), "utf8");
  assert.match(source, /if \(saves\.waiting\(\)\) return;\n    const id = openingLayout/);
  assert.match(source, /const act = async [^\n]*\n    if \(!\(await saves\.flush\(\)\)\) return false;/);
  assert.match(source, /void saves\.flush\(\)\.then\(\(went\) => \{/);
  for (const [event, does] of [["visibilitychange", "hidden"], ["pagehide", "sendNow"], ["online", "sendNow"], ["beforeunload", "leaving"]]) {
    assert.ok(source.includes(`.addEventListener("${event}", ${does});`), event);
    assert.ok(source.includes(`.removeEventListener("${event}", ${does});`), event);
  }
  assert.match(source, /const hidden = \(\) => \{\n {6}if \(document\.hidden\) sendNow\(\);/, "put away, not brought back");
  assert.match(source, /if \(!went\) return setPage\(\(now\) => \(now === null \? null : \{ \.\.\.now \}\)\);/, "a layout with a change the hub didn't get stays the one picked");
  assert.match(source, /saves\.forget\(\);\n +void act\("DELETE"/, "a deleted one's last change goes with it");
  assert.match(source, /moveTo\(latest\.current \?\? layout, key, x, y, room\);\n +latest\.current = next;\n +setDraft\(next\);\n +saves\.change\(next, null\);/, "every step of a drag is a change to keep, from the newest one");
  assert.match(source, /const putDown = \(\) => \{\n {4}if \(hold\.current\.carried && hold\.current\.key !== null\) onMoved\(hold\.current\.key\);\n {4}hold\.current\.carried = false;\n {4}hold\.current\.key = null;/);
  assert.match(source, /now\.carried = true;\n +onMove\(now\.key, spot\.x, spot\.y\);/);
  for (const event of ["pagehide", "online"]) assert.ok(source.includes(`window.addEventListener("${event}", sendNow);`), event);
  assert.match(source, /keepalive: method === "PUT"/, "a change sent as the page goes still arrives");
  assert.match(source, /const leaving = [^\n]*\n      if \(!saves\.lost\(\)\) return;/, "the browser asks before a change that couldn't be saved goes");
  assert.match(source, /if \(!window\.confirm\(`Delete \$\{layout\.name\}\?/);
  assert.equal(source.match(/putDown\(\);/g)?.length, 3, "a drag ended by a lift, a second finger or the browser is saved");
  assert.match(source, /if \(room === null\) \{\n {4}return \([\s\S]*\{measure\}[\s\S]*newLayoutName\(page\)/, "no layout before there's a room to draw it in");
});

test("an empty room says it's yours and what to do, a number that can't be is said beside its box, and trouble stays in view", () => {
  const source = readFileSync(new URL("./src/room-twin.tsx", import.meta.url), "utf8");
  assert.match(source, /<p class="rp-bare">This is your room with nothing in it\. Add a bed or a desk under Add, below\.<\/p>/);
  assert.match(source, /<span class="rp-wrong" role="status">/);
  assert.match(source, /setWrong\(`Not \$\{text\.trim\(\) === "" \? "empty" : /);
  assert.match(source, /setText\(\(event\.target as HTMLInputElement\)\.value\);\n +setWrong\(""\);/, "and it goes as soon as he types");
  assert.match(source, /if \(reply === null \|\| reply\.status >= 500\) \{\n +if \(!known\.current\) again\.current = window\.setTimeout\(\(\) => void loadNow\.current\(null\), readAgainMs\);/, "a page that never opened tries again by itself");
  assert.match(source, /setPage\(read\);\n +known\.current = true;/);
  assert.match(source, /const timer = window\.setTimeout\(\(\) => end\.abort\(\), askMostMs\);[\s\S]*signal: end\.signal \}\);/, "nothing it asks can hang for good");
  assert.match(source, /\{layout\.items\.length === 0 && layout\.devices\.length === 0 && layout\.projector === null && gadgets\.every\(\(gadget\) => gadget\.place === null\) \? <p class="rp-bare">/);
  const css = readFileSync(new URL("./room.css", import.meta.url), "utf8");
  assert.match(css, /\.rp-bad \{[^}]*position: sticky;/);
  assert.match(css, /\.rp-bare \{[^}]*pointer-events: none;/, "words on the empty room never take the tap that turns it");
  assert.match(css, /\.rp-row > input \{[^}]*min-width: 0;/, "a long name's box stays on a small phone at 150% text");
});

test("each change starts the wait again, a miss isn't tried twice at once, and once it's saved or deleted the next change isn't called lost", async () => {
  /** @type {unknown} */
  let reply = fine;
  const { saver, put, pass } = saverWith(() => reply);
  saver.change(named("one"));
  await pass(saveAfterMs - 100);
  saver.change(named("two"));
  await pass(saveAfterMs - 100);
  assert.deepEqual(put, []);
  await pass(100);
  assert.deepEqual(put, ["two"]);
  reply = null;
  saver.change(named("three"), null);
  assert.deepEqual([await Promise.all([saver.flush(), saver.flush()]), put.length], [[false, false], 2]);
  reply = fine;
  await saver.flush();
  saver.change(named("four"), null);
  assert.equal(saver.lost(), false, "the last one was saved, so leaving asks nothing");
  reply = null;
  await saver.flush();
  assert.equal(saver.lost(), true);
  saver.forget();
  saver.change(named("five"), null);
  assert.equal(saver.lost(), false, "nor is another layout's, once that one's deleted");
  const before = put.length;
  saver.forget();
  assert.deepEqual([await saver.flush(), put.length], [true, before], "a deleted one's change isn't sent on the way to deleting it");
  /** @type {string[]} */
  const said = [];
  const busy = createLayoutSaver({ put: async () => fine, say: (text) => void said.push(text), saved: async () => busy.change(named("six"), null) });
  busy.change(named("five"), null);
  await busy.flush();
  assert.equal(said.at(-1), savingSays, "one changed while the last was being read back isn't called saved");
  mock.timers.reset();
});

test("a gadget let go is saved by itself and never in the layout, one save at a time, and one that fails goes back to where the hub has it", () => {
  const page = readFileSync(new URL("./src/room-twin.tsx", import.meta.url), "utf8");
  assert.match(page, /onMoved=\{\(key\) => \(key\.startsWith\("gadget-"\) \? kit\.drop\(\) : latest\.current !== null && change\(latest\.current\)\)\}/);
  assert.match(page, /scene\.current\?\.draw\(drawn\);\n {2}\}, \[JSON\.stringify\(drawn\)\]\);/, "the room is drawn again only when something in it changed, not at every read");
  assert.ok(page.indexOf("{kit.says}") < page.indexOf("<Stage\n"), "trouble with a gadget is said above the picture, in sight");
  const kit = readFileSync(new URL("./src/room/gadget-panel.tsx", import.meta.url), "utf8");
  assert.match(kit, /line\.current = line\.current\.then\(async \(\) => \{/);
  assert.equal(kit.match(/if \((?:turn !== asked\.current \|\| )?carried\.current !== null \|\| saving\.current > 0\) return;/g)?.length, 2, "a read never lands over a drag or a save");
  assert.match(kit, /move\(id, saved\.current\.get\(id\) \?\? null\);/);
  assert.match(kit, /setSays\(\(now\) => \(now\.from === "read" \? quiet : now\)\);/, "a good read never wipes a failed save's words");
});
