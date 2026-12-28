// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { detailPages } from "./wall-cards.js";
import { pageGroups } from "./wall-pages.js";
import { isSensorsPage, sensorsView, sensorsWhen } from "./wall-sensors.js";

const now = Date.parse("2026-12-22T14:30:00.000Z");
const page = { kind: "sensors", boards: 4, room: { name: "My room", temp: 21.46, humidity: 48.2, quiet: false }, filament: { name: "Filament box", temp: 22, humidity: 18.6, quiet: false }, door: { name: "Door", open: false, since: "2026-12-22T14:05:00.000Z", quiet: false }, window: { name: "Window", open: true, since: "2026-12-21T22:10:00.000Z", quiet: false } };
const silent = { name: "Window", open: null, since: null, quiet: true };

test("the wall takes only a sensors page of the hub's own shape, and a quiet board never carries a number", () => {
  assert.equal(isSensorsPage(page), true);
  assert.equal(isSensorsPage({ kind: "sensors", boards: 0, room: null, filament: null, door: null, window: null }), true);
  assert.equal(isSensorsPage({ ...page, window: silent, room: { name: "My room", temp: null, humidity: null, quiet: true } }), true);
  for (const odd of [null, [], { ...page, kind: "shared" }, { ...page, extra: 1 }, { ...page, boards: 17 }, { ...page, boards: -1 }, { ...page, room: { ...page.room, temp: 99 } }, { ...page, room: { ...page.room, humidity: "48" } }, { ...page, room: { ...page.room, name: "a\u202eb" } }, { ...page, room: { ...page.room, name: "" } }, { ...page, room: { ...page.room, name: "n".repeat(41) } }, { ...page, room: { ...page.room, quiet: true } }, { ...page, room: { ...page.room, token: "x" } }, { ...page, door: { ...page.door, since: "today" } }, { ...page, door: { ...page.door, open: "yes" } }, { ...page, door: { ...page.door, since: null } }, { ...page, window: { ...silent, open: true } }, { ...page, filament: [] }]) assert.equal(isSensorsPage(odd), false, JSON.stringify(odd)?.slice(0, 90));
});

test("the room's temperature and humidity are the big numbers, with the door, the window and the filament box beside them", () => {
  const view = sensorsView(/** @type {import("./wall-sensors.js").SensorsPage} */ (page), now);
  assert.deepEqual([view.headline, view.sub, view.tone], ["Your room", "4 boards, all heard from", "ok"]);
  assert.deepEqual(view.big, { temp: "21.5\u00b0", humidity: "48% humidity", label: "My room", quiet: false });
  assert.deepEqual(view.tiles, [
    { label: "Door", value: "Shut", sub: "since 14:05", tone: "ok" },
    { label: "Window", value: "Open", sub: "since 21 Dec, 22:10", tone: "warm" },
    { label: "Filament box", value: "19%", sub: "humidity \u00b7 22.0\u00b0", tone: "ok" },
  ]);
  assert.equal(sensorsWhen("2026-12-22T14:05:00.000Z", now), "14:05");
});

test("a board that's gone quiet says so and shows no number, a missing one has no tile, and no boards is its own page", () => {
  const quiet = sensorsView(/** @type {import("./wall-sensors.js").SensorsPage} */ ({ ...page, room: { name: "My room", temp: null, humidity: null, quiet: true }, window: silent, filament: { name: "Filament box", temp: null, humidity: null, quiet: true }, door: null }), now);
  assert.deepEqual(quiet.big, { temp: "\u2013", humidity: "", label: "My room \u00b7 not heard from", quiet: true });
  assert.deepEqual(quiet.tiles, [{ label: "Window", value: "Not heard from", sub: "Window", tone: "quiet" }, { label: "Filament box", value: "Not heard from", sub: "Filament box", tone: "quiet" }]);
  assert.equal(quiet.sub, "3 of 4 not heard from in the last 5 minutes");
  const doorOnly = sensorsView({ kind: "sensors", boards: 1, room: null, filament: null, door: { name: "Door", open: true, since: "2026-12-22T14:05:00.000Z", quiet: false }, window: null }, now);
  assert.deepEqual([doorOnly.headline, doorOnly.big, doorOnly.tiles.length, doorOnly.sub], ["The sensors", null, 1, "1 board, all heard from"]);
  const none = sensorsView({ kind: "sensors", boards: 0, room: null, filament: null, door: null, window: null }, now);
  assert.deepEqual([none.headline, none.tone, none.big, none.tiles], ["No boards yet", "quiet", null, []]);
  assert.match(none.sub, /circuit studio/);
});

test("the page is wired into the wall like the others, drawn as text with no controls, with a plain twin for low power, and it isn't on the house map or the room in 3D", () => {
  const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  const css = readFileSync(new URL("./wall-sensors.css", import.meta.url), "utf8");
  assert.ok(detailPages.includes("sensors"));
  assert.ok(pageGroups.every((group) => !group.ids.includes("sensors")));
  const show = wall.slice(wall.indexOf("function showSensors("), wall.indexOf("function sharedRow("));
  assert.match(show, /const got = open\?\.page\.id === "sensors" \? detailsShown\(detail, "sensors", Date\.now\(\)\) : null;/);
  assert.match(show, /if \(open === null \|\| !isSensorsPage\(got\)\) return false;/);
  assert.doesNotMatch(show, /innerHTML|href|<a|button|addEventListener/);
  assert.match(wall, /\nfullPages\.push\("wsn-shown"\);\n/);
  assert.match(wall, /\|\| pcShown \|\| sensorsShown \|\|/);
  assert.match(html, /<section id="sensors" class="wsn-page" aria-label="Sensors" hidden>/);
  assert.match(html, /<link rel="stylesheet" href="wall-sensors\.css">/);
  for (const id of ["wsn-by", "wsn-headline", "wsn-sub", "wsn-big", "wsn-temp", "wsn-humidity", "wsn-label", "wsn-tiles", "wsn-left"]) assert.ok(html.includes(`id="${id}"`) && show.includes(`byId("${id}")`), id);
  assert.match(css, /\.wsn-page\[hidden\] \{\n  display: none;\n\}/);
  assert.match(css, /\.stage\.wsn-shown > \.jarvis,/);
  assert.match(css, /body\.low-power \.wsn-page \{\n  animation: none;\n\}/);
  for (const colour of css.matchAll(/(?:color|background|border-color): ([^;]+);/g)) assert.match(colour[1], /^(?:var\(--[a-z]+\)|rgba\(255, 255, 255, 0\.0\d\))$/, colour[1]);
  for (const file of ["wall-house.js", "src/wall-room-view.tsx"]) assert.doesNotMatch(readFileSync(new URL(`./${file}`, import.meta.url), "utf8"), /sensor/i, file);
});

test("a damp filament box is the hub's own word, and changes colour and says over what", () => {
  const damp = { ...page, filament: { name: "Filament box", temp: 22, humidity: 46, quiet: false, damp: 20 } };
  assert.equal(isSensorsPage(damp), true);
  assert.deepEqual(sensorsView(/** @type {import("./wall-sensors.js").SensorsPage} */ (damp), now).tiles[2], { label: "Filament box", value: "46%", sub: "damp: over 20% \u00b7 22.0\u00b0", tone: "warm" });
  for (const odd of [{ ...damp.filament, damp: 50 }, { ...damp.filament, damp: "20" }, { ...damp.filament, humidity: null }]) assert.equal(isSensorsPage({ ...page, filament: odd }), false);
  assert.equal(isSensorsPage({ ...page, room: { ...page.room, damp: 20 } }), false, "only the box has a line for damp");
});

test("guests are told it isn't shown to them, never that there are no boards", () => {
  const guests = { kind: "sensors", boards: 0, room: null, filament: null, door: null, window: null, guest: true };
  assert.equal(isSensorsPage(guests), true);
  const view = sensorsView(/** @type {import("./wall-sensors.js").SensorsPage} */ (guests), now);
  assert.deepEqual([view.headline, view.sub, view.tiles], ["Not shown to guests", "What the sensors say is private while guests are here", []]);
  assert.equal(isSensorsPage({ ...page, guest: true }), false, "and nothing of his comes with it");
});

test("a board with no tile of its own that's gone quiet is counted, and one alone says so plainly", () => {
  const view = (/** @type {any} */ more) => sensorsView(/** @type {import("./wall-sensors.js").SensorsPage} */ ({ ...page, ...more }), now).sub;
  assert.equal(isSensorsPage({ ...page, boards: 5, silent: 1 }), true);
  assert.equal(isSensorsPage({ ...page, silent: 9 }), false);
  assert.equal(view({ boards: 5, silent: 1 }), "1 of 5 not heard from in the last 5 minutes");
  assert.equal(view({ boards: 1, room: null, filament: null, door: null, window: silent }), "Not heard from in the last 5 minutes");
});

test("a board that's talking but has sent no reading of its own kind isn't called not heard from", () => {
  const view = sensorsView(/** @type {import("./wall-sensors.js").SensorsPage} */ ({ ...page, door: { name: "Door", open: null, since: null, quiet: false }, filament: { name: "Box", temp: 21, humidity: null, quiet: false } }), now);
  assert.deepEqual(view.tiles.map((tile) => [tile.label, tile.value, tile.tone]), [["Door", "No reading", "quiet"], ["Window", "Open", "warm"], ["Filament box", "No reading", "quiet"]]);
});
