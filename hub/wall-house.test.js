// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { detailPages } from "./wall-cards.js";
import { pageGroups } from "./wall-pages.js";
import { cellPx, gridHeight, gridWidth, houseNote, houseView, isHouseMapPage, labelSide, readHouseMap, waitingShown } from "./wall-house.js";

/** @returns {import("./wall-house.js").HouseMapPage} */
function page() {
  return {
    kind: "house",
    guest: false,
    grid: { width: 48, height: 27 },
    home: "home",
    scout: "ok",
    rooms: [{ name: "Lounge", x: 0, y: 0, width: 20, height: 12, placed: 2, online: 1 }, { name: "Kitchen", x: 20, y: 0, width: 10, height: 12, placed: 0, online: 0 }],
    placed: [
      { id: "aaaaaaaaaaa1", name: "Example TV", kind: "tv", online: true, x: 2, y: 3, room: "Lounge" },
      { id: "aaaaaaaaaaa2", name: "Radio", kind: "speaker", online: false, x: 5, y: 26, room: null },
    ],
    waiting: [
      { id: "aaaaaaaaaaa3", name: "Example Speaker", kind: "speaker", online: true, found: "Could play music on it", uses: ["speaker"] },
      { id: "aaaaaaaaaaa4", name: "Laptop", kind: "computer", online: true, found: null, uses: [] },
    ],
    more: 0,
    heardOnly: 1,
    counts: { placed: 2, waiting: 2, online: 3, onlinePlaced: 1 },
  };
}

test("the house page is read strictly: wrong shapes are refused, wrong parts are left out and counted", () => {
  assert.deepEqual(readHouseMap(page()), { page: page(), dropped: 0 });
  assert.ok(isHouseMapPage(page()));
  for (const bad of [null, [], { ...page(), kind: "devices" }, { ...page(), grid: { width: 40, height: 27 } }, { ...page(), home: "lounge" }, { ...page(), scout: "fine" }, { ...page(), rooms: "x" }, { ...page(), counts: { placed: -1, waiting: 0, online: 0, onlinePlaced: 0 } }, { ...page(), more: 1.5 }]) assert.equal(readHouseMap(bad), null, JSON.stringify(bad).slice(0, 80));
  const odd = { ...page(), rooms: [...page().rooms, { name: "Too wide", x: 40, y: 0, width: 10, height: 2, placed: 0, online: 0 }], placed: [...page().placed, { id: "aaaaaaaaaaa5", name: "Off the map", kind: "tv", online: true, x: 48, y: 0, room: null }, { id: "aaaaaaaaaaa6", name: "Bad\u200bname", kind: "tv", online: true, x: 1, y: 1, room: null }], waiting: [...page().waiting, { id: "aaaaaaaaaaa7", name: "Odd", kind: "tv", online: true, found: null, uses: ["shell"] }] };
  const read = readHouseMap(odd);
  assert.equal(read?.dropped, 4);
  assert.deepEqual(read?.page.rooms.map((room) => room.name), ["Lounge", "Kitchen"]);
  const guest = readHouseMap({ ...page(), guest: true });
  assert.deepEqual([guest?.page.home, guest?.page.heardOnly], [null, 0], "a guest page never says home or away, whatever it carries");
});

test("the view draws rooms and dots on an 18-pixel grid that fills 864 by 486, online dots glow, and labels go above at the bottom edge", () => {
  const view = houseView(page(), {});
  assert.deepEqual([view.width, view.height, cellPx, gridWidth, gridHeight], [864, 486, 18, 48, 27]);
  assert.deepEqual(view.rooms[0], { key: "Lounge", name: "Lounge", line: "1 of 2 on", left: 0, top: 0, width: 360, height: 216 });
  assert.equal(view.rooms[1].line, "", "an empty room has no line");
  assert.deepEqual(view.dots, [
    { key: "aaaaaaaaaaa1", name: "Example TV", kindWord: "TV", online: "on", left: 45, top: 63, below: true, side: "start" },
    { key: "aaaaaaaaaaa2", name: "Radio", kindWord: "Speaker", online: "off", left: 99, top: 477, below: false, side: "middle" },
  ]);
  assert.deepEqual([labelSide(0), labelSide(3), labelSide(4), labelSide(43), labelSide(44), labelSide(47)], ["start", "start", "middle", "middle", "end", "end"], "names near the plan's sides lean inwards so they're never cut off");
  assert.deepEqual([labelSide(7, 8), labelSide(8, 8), labelSide(39, 8), labelSide(40, 8)], ["start", "middle", "middle", "end"], "the phone's smaller plan leans names in further from the sides");
  assert.deepEqual([view.home, view.homeTone, view.count, view.sub], ["You're home", "home", "1 glowing", "2 devices on the map · 2 rooms"]);
  assert.equal(view.note, houseNote);
  assert.match(view.note, /never says which room/);
});

test("the explorer's finds wait first, marked as found; the rest are counted, and so are finds the scout hasn't seen", () => {
  const view = houseView(page(), {});
  assert.deepEqual(view.waiting, [
    { key: "aaaaaaaaaaa3", name: "Example Speaker", line: "Found by the explorer. Could play music on it", found: true, online: "on" },
    { key: "aaaaaaaaaaa4", name: "Laptop", line: "Computer · here now", found: false, online: "on" },
  ]);
  assert.equal(view.waitingTitle, "Waiting to be placed · 2");
  assert.equal(view.waitingMore, "1 more was heard by the explorer but not seen by the scout yet.");
  const many = { ...page(), waiting: Array.from({ length: 10 }, (_, i) => ({ id: `aaaaaaaaab${String(i).padStart(2, "0")}`, name: `Device ${i}`, kind: /** @type {const} */ ("tv"), online: false, found: null, uses: [] })), counts: { ...page().counts, waiting: 14 }, heardOnly: 0 };
  const lots = houseView(many, {});
  assert.equal(lots.waiting.length, waitingShown);
  assert.equal(lots.waitingMore, "and 9 more in the hub app.");
  assert.equal(houseView({ ...page(), waiting: [], counts: { ...page().counts, waiting: 0 } }, {}).waitingTitle, "Nothing waiting");
});

test("with the scout stale nothing glows and online isn't claimed; away and unknown read plainly", () => {
  const view = houseView({ ...page(), scout: "stale" }, {});
  assert.deepEqual(view.dots.map((dot) => dot.online), ["unknown", "unknown"]);
  assert.equal(view.count, "Online not known");
  assert.equal(view.rooms[0].line, "2 devices");
  assert.match(view.scout, /nothing glows/);
  assert.deepEqual([houseView({ ...page(), home: "away" }, {}).home, houseView({ ...page(), home: "away" }, {}).homeTone], ["You're out", "away"]);
  assert.deepEqual([houseView({ ...page(), home: null }, {}).home, houseView({ ...page(), home: null }, {}).homeTone], ["", "none"]);
});

test("in guest mode, even a page that came before the mode changed says nothing of home and nothing of unseen finds", () => {
  const view = houseView(page(), { guestNow: true });
  assert.deepEqual([view.home, view.homeTone], ["", "none"]);
  assert.equal(view.waitingMore, "");
  assert.match(view.guest, /Guest mode/);
});

test("empty maps say what to do in the hub app", () => {
  assert.match(houseView({ ...page(), rooms: [] }, {}).empty, /draw them once in the hub app/);
  assert.match(houseView({ ...page(), placed: [] }, {}).empty, /drag them into place in the hub app/);
  assert.equal(houseView(page(), {}).empty, "");
  assert.match(houseView(page(), { dropped: 2 }).guest, /2 things left out/);
});

test("the wall asks for the house page's details while it's open, and it's on the map of maps with the house's pages", () => {
  assert.ok(detailPages.includes("house"));
  assert.ok(pageGroups.find((group) => group.name === "Around the house")?.ids.includes("house"));
});

test("the page has its own stylesheet with hm- names only, one moving layer, text of at least 14px, and stills for low power and less motion", () => {
  const css = readFileSync(new URL("./wall-house.css", import.meta.url), "utf8");
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  const js = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  assert.match(html, /<link rel="stylesheet" href="wall-house.css">/);
  for (const name of css.match(/\.[a-z][a-z0-9-]*/g) ?? []) assert.match(name, /^\.(hm-|stage$|system$|jarvis$|top$|clock$|middle$|morning$|quiet$)/, name);
  assert.equal((css.match(/infinite/g) ?? []).length, 1, "one moving layer: the glow behind the online dots");
  assert.match(css, /\.hm-glows \{[^}]*animation: hm-breathe 5s ease-in-out infinite;/);
  const sizes = (css.match(/font-size: (\d+)px/g) ?? []).map((one) => Number(one.replace(/\D/g, "")));
  assert.ok(sizes.length > 10 && sizes.every((size) => size >= 14), "text on the wall is at least 14px");
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\n  \.hm-page,\n  \.hm-glows \{\n    animation: none;/);
  assert.match(readFileSync(new URL("./wall-low-power.css", import.meta.url), "utf8"), /body\.low-power \*,[\s\S]*animation: none !important;/, "low power stills every animation, the glow's too");
  const section = html.slice(html.indexOf('<section id="house-page"'), html.indexOf('<section id="explorer-page"'));
  for (const name of section.match(/class="([^"]+)"/g) ?? []) for (const one of name.slice(7, -1).split(" ")) assert.match(one, /^hm-/, one);
  assert.match(js, /^fullPages\.push\("hm-shown"\);$/m, "a full page, so the remote's targets skip the orbit while it shows");
  assert.match(js, /stage\.classList\.toggle\("hm-shown", shown\)/);
  for (const other of ["wall.css", "style.css", "wall-sky.css", "wall-pong.css", "wall-low-power.css"]) assert.doesNotMatch(readFileSync(new URL(`./${other}`, import.meta.url), "utf8"), /\.hm-/, `no hm- class in ${other}`);
});
