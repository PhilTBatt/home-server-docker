// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { beamLines, openingLayout, newLayoutName, footprint, surfaceWords, freeId, itemKinds, itemSizes, keepInside, layoutBody, moveTo, newItem, newPart, newProjector, placeDevice, readRoomTwinPage, readRoomWallPage, roomWallView, sceneOf, snap, turned, unplaced, unsaved, wholeFrom, without } from "./room-twin.js";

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
  assert.deepEqual([unsaved(layout).beam, unsaved(layout).beamWhy], [null, "Saving, then the beam is worked out again."]);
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
  assert.deepEqual(scene.boxes, [{ key: "item-i1", x: 200, y: 100, z: 0, across: 70, along: 140, height: 75, tone: "wood", label: "Desk", picked: true, outside: false }]);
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
  const others = ["wall.css", "wall-low-power.css", "wall-pong.css", "wall-sky.css"].map((file) => readFileSync(new URL(`./${file}`, import.meta.url), "utf8")).join("\n");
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
