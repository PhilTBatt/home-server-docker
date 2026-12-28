// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { featuresOf, pageReplies } from "./page-replies.js";
import { openPage, replied } from "./page-rig.js";
import { boxOf, cellAt, houseSummary, trayEmptyWords, nearestCell, overlaps, rectFrom, roomProblem, roomsBody, spotOf, withRoom, withoutRoom } from "./house-edit.js";

const lounge = { name: "Lounge", x: 0, y: 0, width: 20, height: 12 };

test("a point on the plan is the square under it, on a plan of any size; off the plan is no square, or the nearest edge while dragging", () => {
  assert.deepEqual(cellAt(0, 0, 480, 270), { x: 0, y: 0 });
  assert.deepEqual(cellAt(479.9, 269.9, 480, 270), { x: 47, y: 26 });
  assert.deepEqual(cellAt(100, 50, 480, 270), { x: 10, y: 5 });
  assert.equal(cellAt(-1, 5, 480, 270), null);
  assert.equal(cellAt(480, 5, 480, 270), null);
  assert.equal(cellAt(5, 5, 0, 0), null);
  assert.deepEqual(nearestCell(-50, 999, 480, 270), { x: 0, y: 26 });
  assert.deepEqual(nearestCell(999, -1, 480, 270), { x: 47, y: 0 });
});

test("a dragged box takes in both squares, whichever way it was dragged", () => {
  assert.deepEqual(rectFrom({ x: 5, y: 6 }, { x: 2, y: 3 }), { x: 2, y: 3, width: 4, height: 4 });
  assert.deepEqual(rectFrom({ x: 1, y: 1 }, { x: 1, y: 1 }), { x: 1, y: 1, width: 1, height: 1 });
  assert.ok(overlaps(lounge, { x: 19, y: 11, width: 2, height: 2 }));
  assert.ok(!overlaps(lounge, { x: 20, y: 0, width: 2, height: 2 }), "touching is fine");
});

test("the phone checks a room the way the hub will, and says what's wrong in plain words", () => {
  assert.equal(roomProblem([], lounge, null), "");
  assert.match(roomProblem([], { ...lounge, name: "  " }, null), /Give the room a name/);
  assert.match(roomProblem([], { ...lounge, name: "A".repeat(25) }, null), /up to 24 characters/);
  assert.match(roomProblem([], { ...lounge, width: 1 }, null), /at least 2 squares/);
  assert.match(roomProblem([lounge], { ...lounge, name: "lounge", x: 30, y: 0, width: 2, height: 2 }, null), /already a room/);
  assert.match(roomProblem([lounge], { name: "Hall", x: 10, y: 5, width: 4, height: 4 }, null), /can touch but not overlap/);
  assert.equal(roomProblem([lounge], { ...lounge, name: "Front room" }, 0), "", "renaming a room checks it against the others only");
  const full = Array.from({ length: 16 }, (_, i) => ({ name: `Room ${i}`, x: (i % 8) * 6, y: Math.floor(i / 8) * 9, width: 2, height: 2 }));
  assert.match(roomProblem(full, { name: "One more", x: 40, y: 20, width: 2, height: 2 }, null), /up to 16 rooms/);
});

test("rooms are sent as the hub takes them: name, x, y, width and height only", () => {
  const rooms = withRoom([lounge], { name: "  Kitchen  ", x: 20, y: 0, width: 10, height: 12 }, null);
  assert.deepEqual(roomsBody(rooms), { rooms: [lounge, { name: "Kitchen", x: 20, y: 0, width: 10, height: 12 }] });
  assert.deepEqual(withRoom(rooms, { ...lounge, name: "Front room" }, 0)[0].name, "Front room");
  assert.deepEqual(withoutRoom(rooms, 0), [{ name: "Kitchen", x: 20, y: 0, width: 10, height: 12 }]);
  assert.deepEqual(roomsBody([{ .../** @type {any} */ (lounge), placed: 3, online: 1 }]), { rooms: [lounge] }, "the page's counts never go back");
});

test("boxes and spots are percentages of the plan, so it fits any phone", () => {
  assert.deepEqual(boxOf({ x: 12, y: 0, width: 24, height: 27 }), { left: "25%", top: "0%", width: "50%", height: "100%" });
  assert.deepEqual(spotOf({ x: 0, y: 26 }), { left: `${(0.5 / 48) * 100}%`, top: `${(26.5 / 27) * 100}%` });
});

test("the card's summary counts rooms and devices and says home or away, never a room", () => {
  /** @type {import("./wall-house.js").HouseMapPage} */
  const page = { kind: "house", guest: false, grid: { width: 48, height: 27 }, home: "home", scout: "ok", rooms: [{ ...lounge, placed: 1, online: 1 }], placed: [], waiting: [], more: 0, heardOnly: 0, counts: { placed: 1, waiting: 4, online: 2, onlinePlaced: 1 } };
  assert.equal(houseSummary(page), "1 room, 1 device on the map, 4 waiting. You're home.");
  assert.equal(houseSummary({ ...page, rooms: [], home: null }), "No rooms yet: choose Draw rooms and drag a box for each.");
  assert.equal(houseSummary({ ...page, home: "away" }).endsWith("You're out."), true);
});

test("the phone asks for GET /house-map only when the features list says houseMap, and the card only sends to the house map's own routes", () => {
  const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.match(app, /@property \{boolean\} \[houseMap\]/);
  assert.match(app, /function loadHouseMap\(\) \{\n  if \(knownFeatures\?\.houseMap !== true\) return;\n/);
  const card = readFileSync(new URL("./house-card.js", import.meta.url), "utf8");
  const urls = [...card.matchAll(/[`"](\/api\/[^`"]*)[`"]/g)].map((match) => match[1]);
  assert.deepEqual([...new Set(urls)].sort(), ["/api/house-map", "/api/house-map/devices/${encodeURIComponent(id)}", "/api/house-map/rooms"]);
  assert.doesNotMatch(card, /innerHTML|insertAdjacentHTML|eval\(|new Function|setAttribute\("style"/);
});

test("with no devices at all the map never says every device is on it", () => {
  const none = /** @type {any} */ ({ placed: [], waiting: [] });
  assert.equal(trayEmptyWords(none), "No devices to place yet. They come here once one's been seen on the network.");
  assert.equal(trayEmptyWords({ ...none, placed: [{}] }), "Every device is on the map.");
});

test("the map's own page says it under the plan", async () => {
  const good = pageReplies();
  const page = await openPage({ features: featuresOf("all"), replies: { ...good, "/api/house-map": { .../** @type {any} */ (good["/api/house-map"]), placed: [], waiting: [], more: 0 } }, hash: "#house/map" });
  assert.equal(page.text("house-map-tray"), "No devices to place yet. They come here once one's been seen on the network.");
});

test("a house map whose file is damaged says so, and keeps the map you were looking at", async () => {
  const good = pageReplies();
  const error = "The file your house map is in is damaged, so nothing on it is shown or changed";
  const damaged = () => replied(500, { error, damaged: true });
  const fresh = await openPage({ features: featuresOf("all"), replies: { ...good, "/api/house-map": damaged }, hash: "#house/map" });
  assert.equal(fresh.text("house-map-summary"), `${error}.`);
  let broken = false;
  const page = await openPage({ features: featuresOf("all"), replies: { ...good, "/api/house-map": () => (broken ? damaged() : good["/api/house-map"]) }, hash: "#house/map" });
  const before = page.text("house-map-plan");
  assert.notEqual(before, "");
  broken = true;
  await page.pass(5 * 60_000);
  assert.deepEqual([page.text("house-map-summary"), page.text("house-map-plan")], [`${error}. This is the map as it was last read.`, before]);
});
