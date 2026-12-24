// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { anglesFor, boardSlots, cutRing, extraEntries, isShapedWall, mostRingNoteChars, outwardOf, pageOf, ringMost, ringOf, ringOrder, ringSetFor, ringTagView, weatherEntry } from "./wall-orbit.js";
import { lookedPicture, modeLook } from "./wall-modes.js";

/** @typedef {import("./wall-logic.js").WallItem} WallItem */

/**
 * @param {string} key
 * @param {boolean} [needs]
 * @returns {WallItem}
 */
function item(key, needs = false) {
  return { key, label: key, value: "1", note: "fine", colour: needs ? "warm" : "grey", needs };
}

const keys = ["server", "train", "backup", "deals", "reminder", "alerts", "music"];

/**
 * @param {Partial<{ phase: string, mode: string | null, homeDay: unknown, items: WallItem[] }>} [extra]
 */
function picture(extra = {}) {
  return { phase: "daytime", mode: null, items: keys.map((key) => item(key)), ...extra };
}

const home = { weather: "8°, light rain until 3pm", reminders: [{ text: "Call the vet", at: "16:00" }], calendar: { kind: "calendar-slot", state: "ok", why: null, guest: false, events: [{ time: null, until: null, title: "All day thing", kind: "event", tentative: false, now: false }, { time: "19:00", until: "20:00", title: "Book club", kind: "event", tentative: false, now: false }], more: 0, tomorrow: 2 } };

/**
 * @param {{ entries: WallItem[] }} ring
 * @returns {string[]}
 */
const keysOf = (ring) => ring.entries.map((one) => one.key);

test("the shaped orbit is on only when the picture says shapedOrbit: true, exactly", () => {
  assert.equal(isShapedWall({ shapedOrbit: true }), true);
  for (const value of [null, undefined, [], {}, { shapedOrbit: "true" }, { shapedOrbit: 1 }, { shapedOrbit: false }]) assert.equal(isShapedWall(value), false, JSON.stringify(value));
});

test("each ring comes up by itself from what the wall already knows: guests, then gaming, then the morning, then a home day, else everyday", () => {
  assert.equal(ringSetFor(picture()), "everyday");
  assert.equal(ringSetFor(picture({ phase: "morning" })), "morning");
  assert.equal(ringSetFor(picture({ homeDay: home })), "home");
  assert.equal(ringSetFor(picture({ homeDay: { weather: 3, reminders: [] } })), "everyday", "a home day the wall can't read isn't one");
  assert.equal(ringSetFor(picture({ mode: "gaming", phase: "morning", homeDay: home })), "gaming");
  assert.equal(ringSetFor(picture({ mode: "guest", phase: "morning", homeDay: home })), "guests");
  assert.equal(ringSetFor(picture({ mode: "bedtime" })), "everyday");
});

test("the everyday ring is the very same items, so nothing changes outside the other rings", () => {
  const one = picture();
  assert.equal(ringOf(one, []).entries, one.items);
});

test("the morning ring holds the train, the reminder and the music, in that order", () => {
  assert.deepEqual(keysOf(ringOf(picture({ phase: "morning" }), [])), ["train", "reminder", "music"]);
});

test("a home day's ring holds the weather, today's first reminder, the next timed event and the music, and the plain reminder steps aside for today's", () => {
  const ring = ringOf(picture({ homeDay: home }), []);
  assert.deepEqual(keysOf(ring), ["so-weather", "so-today", "so-next", "music", "deals"]);
  assert.deepEqual(ring.entries.slice(0, 3).map((one) => [one.label, one.value, one.note]), [["Weather", "8°", "light rain until 3pm"], ["Today", "16:00", "Call the vet"], ["Next", "19:00", "Book club"]]);
  const quiet = ringOf(picture({ homeDay: { weather: null, reminders: [] } }), []);
  assert.deepEqual(keysOf(quiet), ["music", "reminder", "deals"]);
});

test("the gaming ring is low and quiet: the reminder and the music", () => {
  assert.deepEqual(keysOf(ringOf(picture({ mode: "gaming" }), [])), ["reminder", "music"]);
});

test("the guests' ring has only safe things, never today's reminders or the calendar, and leaves out pages that are private now", () => {
  const guest = ringOf(picture({ mode: "guest", homeDay: home }), []);
  assert.deepEqual(keysOf(guest), ["music", "so-weather", "server", "train", "backup"]);
  assert.deepEqual(keysOf(ringOf(picture({ mode: "guest", homeDay: home }), ["music", "weather", "train"])), ["server", "backup"]);
  assert.deepEqual(extraEntries(picture({ mode: "guest", homeDay: home })).map((one) => one.key), ["so-weather"]);
});

test("a calendar marked as a guest's never puts an event on the ring", () => {
  assert.deepEqual(extraEntries(picture({ homeDay: { ...home, calendar: { ...home.calendar, guest: true } } })).map((one) => one.key), ["so-weather", "so-today"]);
  assert.deepEqual(extraEntries(picture({ homeDay: { ...home, calendar: { ...home.calendar, state: "failed", why: "x" } } })).map((one) => one.key), ["so-weather", "so-today"]);
});

test("anything that needs you stays on every ring, first, even past the ring's five", () => {
  const items = keys.map((key) => item(key, ["server", "backup", "deals"].includes(key)));
  assert.deepEqual(keysOf(ringOf(picture({ mode: "gaming", items }), [])), ["server", "backup", "deals", "reminder", "music"]);
  const all = keys.map((key) => item(key, true));
  assert.deepEqual(keysOf(ringOf(picture({ mode: "gaming", items: all }), [])), keys);
  assert.deepEqual(keysOf(ringOf(picture({ mode: "guest", items: all }), ["deals", "reminder"])), ["server", "train", "backup", "alerts", "music"], "except a private page's in guest mode");
});

test("a ring never holds more than five things of its own", () => {
  for (const extra of [{ phase: "morning" }, { homeDay: home }, { mode: "gaming" }, { mode: "guest", homeDay: home }]) assert.ok(ringOf(picture(extra), []).entries.length <= ringMost, JSON.stringify(extra));
  assert.equal(ringMost % 2, 1, "an odd count leaves the bottom of the ring, Jarvis's caption's, empty");
});

test("with the mode looks on, the ring is shaped from what the mode keeps", () => {
  const raw = { ...picture({ mode: "guest", homeDay: home }), modeLooks: { held: 0, sessions: null }, notes: null };
  const looked = lookedPicture(raw, modeLook(raw), ["backup"]);
  assert.deepEqual(keysOf(ringOf(looked, ["backup"])), ["music", "so-weather", "server", "train"]);
});

test("the ring's own entries are tied to the page they come from, for guest mode's private pages", () => {
  assert.deepEqual(["so-weather", "so-today", "so-next", "train", "toString"].map(pageOf), ["weather", "remember", "calendar", "train", "toString"]);
});

test("weather words split at the first comma when the first part is short, and are cut to fit", () => {
  assert.deepEqual(weatherEntry("8°, light rain"), { key: "so-weather", label: "Weather", value: "8°", note: "light rain", colour: "blue", needs: false });
  assert.equal(weatherEntry("Light rain for most of the day, clearing later")?.value, "Today");
  assert.equal(weatherEntry(null), null);
  assert.equal(weatherEntry("  "), null);
  const long = weatherEntry(`8°, ${"rain ".repeat(40)}`);
  assert.ok(long !== null && [...long.note].length <= mostRingNoteChars && long.note.endsWith("…"));
  assert.equal(cutRing("a\u0000b\n c", 10), "a b c");
});

test("leaving and arriving things drift along the line from Jarvis outwards, as on the board", () => {
  const orbit = { cx: 640, cy: 375 };
  assert.deepEqual(outwardOf({ x: 640, y: 130, side: "top" }, orbit), { x: 640, y: -90 });
  assert.deepEqual(outwardOf({ x: 1080, y: 375, side: "right" }, orbit), { x: 1080 + 132, y: 375 });
  assert.deepEqual(outwardOf({ x: 640, y: 375, side: "top" }, orbit), { x: 640, y: 375 });
});

test("a shaped ring uses the board's five fixed places, so new things settle where the old ones were, and never the bottom of the ring", () => {
  const orbit = { cx: 640, cy: 375, rx: 440, ry: 245 };
  const five = boardSlots(5, orbit);
  assert.deepEqual(five, [
    { x: 602, y: 131, side: "top" },
    { x: 1039, y: 271, side: "right" },
    { x: 1039, y: 479, side: "right" },
    { x: 454, y: 597, side: "left" },
    { x: 215, y: 312, side: "left" },
  ]);
  assert.deepEqual(boardSlots(2, orbit), five?.slice(0, 2));
  assert.equal(boardSlots(6, orbit), null, "past five, when things that need you overflow, the evenly spread ring is used");
  for (const slot of five ?? []) assert.notEqual(slot.side, "bottom");
});

test("the gaming ring keeps to the top and the left, clear of the game card on the right", () => {
  const orbit = { cx: 640, cy: 375, rx: 440, ry: 245 };
  const slots = boardSlots(3, orbit, anglesFor("gaming"));
  assert.ok(slots !== null && slots.every((slot) => slot.x < 900));
  assert.deepEqual(anglesFor("home"), anglesFor(null));
  assert.equal(boardSlots(4, orbit, anglesFor("gaming")), null);
});

test("the ring's tag names the ring and lights its stop in the order", () => {
  const view = ringTagView("home");
  assert.equal(view.line, "Home day on the ring");
  assert.deepEqual(view.stops.map((stop) => stop.name), ["Morning", "Home day", "Everyday", "Gaming", "Guests"]);
  assert.deepEqual(view.stops.filter((stop) => stop.on).map((stop) => stop.name), ["Home day"]);
  assert.equal(view.stops.length, ringOrder.length);
});

test("the wall shapes the orbit only with the switch, keeps the ring's own entries off the pointer, and spins the shaped ring", () => {
  const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  assert.match(wall, /const ring = isShapedWall\(picture\) \? ringOf\(looked, pages\.privateNow\) : null;/);
  assert.match(wall, /showOrbit\(wand\.orbitRing \?\? looked, /);
  assert.match(wall, /showOrbit\(wand\.orbitRing \?\? picture, wand\.orbitAway, wand\.orbitAccent\)/);
  assert.match(wall, /pointable\(pages\.boxes\.filter\(\(one\) => !one\.key\.startsWith\("so-"\)\), pages\.privateNow\)/);
  const orbit = wall.slice(wall.indexOf("function showOrbit("), wall.indexOf("function showArcs("));
  assert.match(orbit, /\(shaped \? boardSlots\(circling\.length, orbit, anglesFor\(wand\.ringSet\)\) : null\) \?\? orbitSlots\(circling\.length, orbit\)/);
  assert.match(orbit, /itemElement\(item, shaped \? outwardOf\(slots\[i\], orbit\) : jarvisSpot\(\)\)/);
  assert.match(orbit, /const last = shaped \? ringSlots\.get\(key\) : undefined;/);
});

test("the ring's tag is hidden with the rest of the orbit's words, and its class names are its own", () => {
  const css = readFileSync(new URL("./wall.css", import.meta.url), "utf8");
  for (const look of [".phase-bedtime", "body.morning-on", "body.music-on", "body.looking-up", "body.big-timer"]) assert.ok(css.includes(`${look} .so-tag`), look);
  const others = ["style.css", "wall-low-power.css", "wall-sky.css", "wall-pong.css", "pong.css"].map((name) => readFileSync(new URL(`./${name}`, import.meta.url), "utf8"));
  for (const sheet of others) assert.doesNotMatch(sheet, /\.so-/);
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  assert.match(html, /<div id="items" class="items"><\/div>\n\s*<div id="so-tag" class="so-tag" hidden><\/div>/);
});
