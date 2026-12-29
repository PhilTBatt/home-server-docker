// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { detailPages } from "./wall-cards.js";
import { pageGroups } from "./wall-pages.js";
import { afternoonLines, dayLine, goodnightView, isGoodnightPage, itemNote, itemTitle, mostMoving, starsFor, surface } from "./wall-goodnight.js";

const now = Date.parse("2026-11-24T23:12:00.000Z");

/**
 * @param {Partial<import("./wall-goodnight.js").GoodnightPage>} fields
 * @returns {import("./wall-goodnight.js").GoodnightPage}
 */
function samplePage(fields = {}) {
  return {
    kind: "goodnight",
    at: "2026-11-24T23:12:00.000Z",
    guest: false,
    today: {
      date: "2026-11-24",
      weekday: "Tuesday",
      office: true,
      items: [
        { time: "07:14", title: "07:14 train", note: "3 min late", kind: "train", done: true },
        { time: "10:30", title: "Standup", note: "15 min", kind: "event", done: true },
        { time: "17:30", title: "Five-a-side", note: "1 hour", kind: "event", done: true },
        { time: "19:00", title: "Bins out", note: "Reminder, done", kind: "reminder", done: true },
      ],
      more: 1,
    },
    tomorrow: {
      date: "2026-11-25",
      weekday: "Wednesday",
      office: false,
      items: [
        { time: "08:15", title: "Call the vet", note: "Reminder", kind: "reminder", done: false },
        { time: "10:30", title: "Standup", note: "15 min", kind: "event", done: false },
      ],
      more: 0,
      afternoon: { items: [{ time: "14:00", title: "Planning", note: "1 hour", kind: "event", done: false }], more: 0, freeFrom: "15:00" },
      first: "08:15",
    },
    wake: "07:30",
    line: "Night. Tomorrow's a home day, nothing before 08:15.",
    sources: { calendar: "ok", office: "ok", reminders: "ok", trains: "ok" },
    ...fields,
  };
}

/**
 * @param {{ x: number, y: number, w: number, h: number }} a
 * @param {{ x: number, y: number, w: number, h: number }} b
 * @returns {boolean}
 */
function overlaps(a, b) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

test("the page is checked before it's drawn", () => {
  assert.equal(isGoodnightPage(samplePage()), true);
  assert.equal(isGoodnightPage(samplePage({ guest: true, wake: null, line: "Goodnight. Sleep well." })), true);
  const page = samplePage();
  for (const bad of [null, {}, { ...page, kind: "mum" }, { ...page, line: "" }, { ...page, line: "x".repeat(121) }, { ...page, wake: "7:30" }, { ...page, sources: { ...page.sources, trains: "maybe" } }, { ...page, today: { ...page.today, items: [...page.today.items, page.today.items[0]] } }, { ...page, today: { ...page.today, items: [{ ...page.today.items[0], kind: "game" }] } }, { ...page, today: { ...page.today, items: [{ ...page.today.items[0], title: "bad\u0007" }] } }, { ...page, tomorrow: { ...page.tomorrow, afternoon: { items: [], more: -1, freeFrom: null } } }, { ...page, tomorrow: { ...page.tomorrow, first: "noon" } }, { ...page, today: { ...page.today, office: "yes" } }]) assert.equal(isGoodnightPage(bad), false, JSON.stringify(bad).slice(0, 80));
});

test("cards read as the board has them: a time before an event's title, done events marked, the afternoon as one card", () => {
  assert.equal(itemTitle({ time: "10:30", title: "Standup", note: null, kind: "event", done: false }), "10:30 Standup");
  assert.equal(itemTitle({ time: "07:14", title: "07:14 train", note: null, kind: "train", done: true }), "07:14 train");
  assert.equal(itemTitle({ time: "06:59", title: "Leave by 06:59", note: null, kind: "leave", done: false }), "Leave by 06:59");
  assert.equal(itemTitle({ time: null, title: "Out of office", note: "All day", kind: "event", done: false }), "Out of office");
  assert.equal(itemNote({ time: "10:30", title: "Standup", note: "15 min", kind: "event", done: true }), "15 min · done");
  assert.equal(itemNote({ time: "10:30", title: "Standup", note: null, kind: "event", done: true }), "Done");
  assert.equal(itemNote({ time: "19:00", title: "Bins", note: "Reminder, done", kind: "reminder", done: true }), "Reminder, done");
  assert.deepEqual(afternoonLines({ items: [{ time: "14:00", title: "Planning", note: "1 hour", kind: "event", done: false }], more: 2, freeFrom: "16:00" }), ["14:00 Planning · 1 hour", "2 more", "Free after 16:00"]);
  assert.equal(dayLine(samplePage().today), "Tuesday · office day · 1 more");
  assert.equal(dayLine(samplePage().tomorrow), "Wednesday · home day");
  assert.equal(dayLine({ ...samplePage().tomorrow, office: null }), "Wednesday");
});

test("today ebbs down the left, tomorrow rises up the right with its afternoon on top, and nothing overlaps the time, the heads, each other or Jarvis's caption", () => {
  const view = goodnightView(samplePage(), now);
  assert.equal(view.clock, "23:12");
  assert.equal(view.night, "Tuesday night · sleep well");
  const today = view.cards.filter((card) => card.side === "today");
  const tomorrow = view.cards.filter((card) => card.side === "tomorrow");
  assert.deepEqual(today.map((card) => card.title), ["07:14 train", "10:30 Standup", "17:30 Five-a-side", "19:00 Bins out"]);
  assert.deepEqual(tomorrow.map((card) => card.title), ["08:15 Call the vet", "10:30 Standup", "Afternoon"]);
  assert.ok(tomorrow[0].y > tomorrow[1].y && tomorrow[1].y > tomorrow[2].y, "tomorrow comes in from the water upwards");
  assert.ok(today[0].y < today[3].y, "today goes out downwards");
  assert.deepEqual(tomorrow[2].lines, ["14:00 Planning · 1 hour", "Free after 15:00"]);
  const middle = { x: 420, y: 136, w: 440, h: 210 };
  const heads = [
    { x: 32, y: 16, w: 320, h: 100 },
    { x: 900, y: 72, w: 348, h: 46 },
  ];
  const caption = { x: 390, y: 543, w: 500, h: 177 };
  const wake = view.wake === null ? null : { x: view.wake.x - 116, y: view.wake.y - 50, w: 110, h: 46 };
  for (const card of view.cards) {
    assert.ok(card.x >= 32 && card.x + card.w <= 1248 && card.y >= 120, `${card.title} stays on the wall`);
    assert.ok(!overlaps(card, middle), `${card.title} clear of the time`);
    for (const head of heads) assert.ok(!overlaps(card, head), `${card.title} clear of the heads`);
    assert.ok(!overlaps(card, caption), `${card.title} clear of the caption`);
    if (wake !== null) assert.ok(!overlaps(card, wake), `${card.title} clear of the wake time`);
    for (const other of view.cards) if (other !== card) assert.ok(!overlaps(card, other), `${card.title} and ${other.title}`);
  }
  assert.ok(wake !== null && !overlaps(wake, caption) && !overlaps(wake, { x: 613, y: 430, w: 54, h: 54 }), "the wake time is clear of the caption and Jarvis");
  for (const tether of view.tethers) assert.ok(tether.h > 0, "every card hangs over the water");
  assert.equal(view.buoys.length, view.cards.length);
  assert.equal(view.moving, mostMoving);
  assert.equal(goodnightView(samplePage({ wake: null }), now).moving, mostMoving - 1, "no lamp, one layer fewer");
});

test("a full tomorrow still fits under its head: the afternoon card keeps only the lines there's room for", () => {
  const event = (/** @type {string} */ time, /** @type {string} */ title) => ({ time, title, note: "30 min", kind: /** @type {const} */ ("event"), done: false });
  const page = samplePage({ tomorrow: { ...samplePage().tomorrow, items: [event("08:15", "One"), event("09:00", "Two"), event("10:30", "Three")], afternoon: { items: [event("14:00", "Four"), event("16:00", "Five")], more: 2, freeFrom: "19:00" } } });
  const view = goodnightView(page, now);
  const tomorrow = view.cards.filter((card) => card.side === "tomorrow");
  assert.equal(tomorrow.length, 4);
  assert.ok(Math.min(...tomorrow.map((card) => card.y)) >= 126, "clear of the head");
  assert.deepEqual(tomorrow[3].lines, ["14:00 Four · 30 min"]);
  assert.equal(tomorrow[3].title, "Afternoon · 3 more", "what didn't fit is counted");
  const two = goodnightView(samplePage({ tomorrow: { ...page.tomorrow, items: page.tomorrow.items.slice(0, 2) } }), now).cards.filter((card) => card.side === "tomorrow");
  assert.deepEqual(two[2].lines, ["14:00 Four · 30 min", "16:00 Five · 30 min", "2 more"], "with room, three lines");
  assert.equal(two[2].title, "Afternoon");
});

test("the water sits low, so the cards and Jarvis are above it", () => {
  for (let x = 0; x <= 1280; x += 40) {
    const y = surface(x, []);
    assert.ok(y > 440 && y < 530, `${x}: ${y}`);
  }
  assert.ok(surface(640, []) > 484, "Jarvis rests on the still water in the middle");
});

test("in guest mode the page has no cards and no lamp, even if a page came with them, and says only goodnight, with the days marked private", () => {
  const view = goodnightView(samplePage({ guest: true, line: "Goodnight. Sleep well.", today: { ...samplePage().today, more: 0, office: null }, tomorrow: { ...samplePage().tomorrow, office: null, first: null } }), now);
  assert.deepEqual(view.cards, []);
  assert.equal(view.wake, null);
  assert.equal(view.today.kicker, "Today");
  assert.equal(view.today.day, "Tuesday · Private while guests are here");
  assert.equal(view.tomorrow.day, "Wednesday");
  assert.equal(view.today.empty, null);
  assert.equal(view.line, "Goodnight. Sleep well.");
});

test("an empty day says so only when the calendar was read, and says when it couldn't be", () => {
  const empty = samplePage({ today: { ...samplePage().today, items: [], more: 0 }, tomorrow: { ...samplePage().tomorrow, items: [], afternoon: null } });
  assert.equal(goodnightView(empty, now).today.empty, "Nothing in the calendar today");
  assert.equal(goodnightView(empty, now).tomorrow.empty, "Nothing in the calendar tomorrow");
  assert.equal(goodnightView({ ...empty, sources: { ...empty.sources, calendar: "failed" } }, now).today.empty, "The calendar couldn't be read");
  assert.equal(goodnightView({ ...empty, sources: { ...empty.sources, calendar: "off" } }, now).today.empty, null);
  assert.equal(goodnightView(samplePage(), now).today.empty, null);
  const late = { ...empty, at: "2026-11-25T00:30:00.000Z" };
  assert.equal(goodnightView(late, now).today.empty, null, "after midnight the day just gone wasn't read, so it isn't called empty");
  assert.equal(goodnightView({ ...late, sources: { ...late.sources, calendar: "failed" } }, now).today.empty, null);
  assert.equal(goodnightView(late, now).tomorrow.empty, "Nothing in the calendar tomorrow");
});

test("it redraws when the minute or the page changes, and not for the read time alone", () => {
  const view = goodnightView(samplePage(), now);
  assert.equal(goodnightView(samplePage({ at: "2026-11-24T23:12:30.000Z" }), now).key, view.key);
  assert.notEqual(goodnightView(samplePage(), now + 60_000).key, view.key);
  assert.notEqual(goodnightView(samplePage({ line: "Night. Sleep well." }), now).key, view.key);
});

test("the stars keep clear of the words and the moon, and are the same every time", () => {
  const stars = starsFor(11);
  assert.ok(stars.length >= 12, `${stars.length}`);
  assert.deepEqual(starsFor(11), stars);
  for (const star of stars) {
    assert.ok(!(star.x > 440 && star.x < 840 && star.y > 120 && star.y < 350), "clear of the time");
    assert.ok(!(star.x < 420 && star.y > 60) && !(star.x > 860 && star.y > 60), "clear of the tides");
  }
});

test("the page is a detail page in the Your day group, drawn only through Preact, with gn- classes that clash with nothing else", () => {
  assert.ok(detailPages.includes("goodnight"));
  assert.ok(pageGroups.find((group) => group.name === "Your day")?.ids.includes("goodnight"));
  const others = ["wall.css", "style.css", "wall-city.css", "wall-mum.css", "wall-window.css", "wall-devices.css", "wall-diagnostics.css", "wall-dealwatch.css", "wall-football.css", "wall-low-power.css"].map((name) => readFileSync(new URL(`./${name}`, import.meta.url), "utf8")).join("\n");
  assert.doesNotMatch(others, /\.gn-/);
  const css = readFileSync(new URL("./wall-goodnight.css", import.meta.url), "utf8");
  const classes = [...css.matchAll(/\.([a-z][a-z0-9-]*)/g)].map((match) => match[1]).filter((name) => name !== "stage" && !["system", "jarvis", "top", "clock", "middle", "morning", "quiet", "ns-back"].includes(name));
  for (const name of classes) assert.match(name, /^gn-/, name);
  for (const size of [...css.matchAll(/font-size: (\d+)px/g)].map((match) => Number(match[1]))) assert.ok(size >= 14, `${size}px`);
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  assert.match(html, /<link rel="stylesheet" href="wall-goodnight.css">/);
  assert.match(html, /<section id="goodnight" class="gn-page" aria-label="Goodnight" hidden>/);
  const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  assert.match(wall, /fullPages\.push\("gn-shown"\);/);
});
