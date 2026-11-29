// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { existsSync, readFileSync } from "node:fs";
import { columnKeys, dayBefore, flyHomes, guestNote, hints, isRememberPage, itemKeys, most, noteKeys, notesLineFor, pageKeys, rememberNote, rememberView, whenFor } from "./wall-remember.js";
import { pageGroups } from "./wall-pages.js";
import { detailPages } from "./wall-cards.js";

const hubFolder = existsSync("hub/wall.js") ? "hub" : ".";
const now = Date.parse("2026-11-30T14:00:00.000Z");

const pasted = '{"kind":"remember","guest":false,"columns":[{"day":"today","count":3,"items":[{"text":"Water the plants","at":"2026-11-30T09:00:00.000Z","repeat":null,"snoozed":false,"wentOff":true,"next":false},{"text":"Take the laundry out","at":"2026-11-30T14:34:00.000Z","repeat":null,"snoozed":false,"wentOff":false,"next":true},{"text":"Bins out","at":"2026-11-30T20:00:00.000Z","repeat":"daily","snoozed":false,"wentOff":false,"next":false}]},{"day":"tomorrow","count":3,"items":[{"text":"Order the new mic","at":"2026-12-01T08:30:00.000Z","repeat":null,"snoozed":false,"wentOff":false,"next":false},{"text":"Sign up for the forecast key","at":"2026-12-01T17:30:00.000Z","repeat":null,"snoozed":true,"wentOff":false,"next":false},{"text":"Look at the security patches","at":"2026-12-01T19:00:00.000Z","repeat":null,"snoozed":false,"wentOff":false,"next":false}]},{"day":"week","count":2,"items":[{"text":"Try look-ups on auto","at":"2026-12-03T12:00:00.000Z","repeat":"weekly","snoozed":false,"wentOff":false,"next":false},{"text":"Move the room round","at":"2026-12-05T10:00:00.000Z","repeat":null,"snoozed":false,"wentOff":false,"next":false}]}],"later":1,"notes":{"state":"ok","count":9,"days":["2026-11-24","2026-11-26","2026-11-28","2026-11-29",null,"2026-11-30"]}}';
const pastedGuest = '{"kind":"remember","guest":true,"columns":[{"day":"today","count":3,"items":[{"text":null,"at":"2026-11-30T09:00:00.000Z","repeat":null,"snoozed":false,"wentOff":true,"next":false},{"text":null,"at":"2026-11-30T14:34:00.000Z","repeat":null,"snoozed":false,"wentOff":false,"next":true},{"text":null,"at":"2026-11-30T20:00:00.000Z","repeat":"daily","snoozed":false,"wentOff":false,"next":false}]},{"day":"tomorrow","count":3,"items":[{"text":null,"at":"2026-12-01T08:30:00.000Z","repeat":null,"snoozed":false,"wentOff":false,"next":false},{"text":null,"at":"2026-12-01T17:30:00.000Z","repeat":null,"snoozed":true,"wentOff":false,"next":false},{"text":null,"at":"2026-12-01T19:00:00.000Z","repeat":null,"snoozed":false,"wentOff":false,"next":false}]},{"day":"week","count":2,"items":[{"text":null,"at":"2026-12-03T12:00:00.000Z","repeat":"weekly","snoozed":false,"wentOff":false,"next":false},{"text":null,"at":"2026-12-05T10:00:00.000Z","repeat":null,"snoozed":false,"wentOff":false,"next":false}]}],"later":1,"notes":{"state":"ok","count":2,"days":["2026-11-29","2026-11-30"]}}';

/** @returns {import("./wall-remember.js").RememberPage} */
function fromTheApi() {
  return JSON.parse(pasted);
}

/**
 * @param {(page: any) => void} change
 * @returns {unknown}
 */
function changed(change) {
  const page = fromTheApi();
  change(page);
  return page;
}

test("the API's real output is taken, in normal and guest mode, with the keys the API test pins", () => {
  const page = fromTheApi();
  assert.ok(isRememberPage(page));
  assert.ok(isRememberPage(JSON.parse(pastedGuest)));
  assert.deepEqual(Object.keys(page).sort(), pageKeys);
  assert.deepEqual(Object.keys(page.columns[0]).sort(), columnKeys);
  assert.deepEqual(Object.keys(page.columns[0].items[0]).sort(), itemKeys);
  assert.deepEqual(Object.keys(page.notes).sort(), noteKeys);
  assert.ok(isRememberPage({ ...page, columns: page.columns.map((column) => ({ ...column, count: 0, items: [] })), later: 0, notes: { state: "off", count: 0, days: [] } }), "nothing at all is a page too");
});

test("bad input is refused: wrong kinds, keys, days, counts, words, markup-free but hidden characters, and guest pages carrying words", () => {
  const bad = [
    null,
    [],
    "remember",
    changed((page) => (page.kind = "reminder")),
    changed((page) => (page.extra = 1)),
    changed((page) => delete page.later),
    changed((page) => (page.later = -1)),
    changed((page) => (page.later = 1.5)),
    changed((page) => (page.later = most.count + 1)),
    changed((page) => (page.guest = "no")),
    changed((page) => page.columns.reverse()),
    changed((page) => page.columns.pop()),
    changed((page) => (page.columns[0].day = "yesterday")),
    changed((page) => (page.columns[0].count = 2)),
    changed((page) => (page.columns[0].count = most.count + 1)),
    changed((page) => (page.columns[0].items = Array.from({ length: most.items + 1 }, () => page.columns[0].items[2]))),
    changed((page) => (page.columns[0].items[0].text = "")),
    changed((page) => (page.columns[0].items[0].text = "x".repeat(most.text + 1))),
    changed((page) => (page.columns[0].items[0].text = "Bins\u202eout")),
    changed((page) => (page.columns[0].items[0].text = "Bins\u200bout")),
    changed((page) => (page.columns[0].items[0].text = "Bins\nout")),
    changed((page) => (page.columns[0].items[0].text = " Bins")),
    changed((page) => (page.columns[0].items[0].text = 3)),
    changed((page) => (page.columns[0].items[1].at = "tomorrow")),
    changed((page) => (page.columns[0].items[1].at = "2026-11-30T14:34:00+01:00")),
    changed((page) => (page.columns[0].items[1].repeat = "hourly")),
    changed((page) => (page.columns[0].items[1].snoozed = "yes")),
    changed((page) => (page.columns[0].items[0].next = true)),
    changed((page) => (page.columns[0].items[2].next = true)),
    changed((page) => (page.columns[1].items[0].wentOff = true)),
    changed((page) => (page.columns[1].items[0].extra = true)),
    changed((page) => (page.guest = true)),
    changed((page) => (page.notes.state = "on")),
    changed((page) => (page.notes.count = 3)),
    changed((page) => page.notes.days.push("2026-11-30")),
    changed((page) => (page.notes.days[0] = "2026-11-24-a-file-name.md")),
    changed((page) => (page.notes.days[0] = "2026-13-40")),
    changed((page) => (page.notes = { state: "off", count: 2, days: [] })),
    changed((page) => (page.notes = { state: "failed", count: 0, days: ["2026-11-30"] })),
    changed((page) => (page.notes.title = "A note's title")),
  ];
  for (const [i, one] of bad.entries()) assert.equal(isRememberPage(one), false, `case ${i}`);
});

test("reminders are drawn by day with the next one due glowing, times worded for the wall, and what's beyond the five or the week counted", () => {
  const view = rememberView(fromTheApi(), now);
  assert.deepEqual(view.columns.map((column) => [column.name, column.count, column.empty]), [["Today", "3", false], ["Tomorrow", "3", false], ["This week", "2", false]]);
  assert.deepEqual(view.columns[0].cards, [
    { what: "Water the plants", when: "went off at 09:00", due: false, went: true },
    { what: "Take the laundry out", when: "in 34 min", due: true, went: false },
    { what: "Bins out", when: "20:00 \u00b7 every day", due: false, went: false },
  ]);
  assert.deepEqual(view.columns[1].cards.map((card) => card.when), ["08:30", "snoozed to 17:30", "19:00"]);
  assert.deepEqual(view.columns[2].cards.map((card) => card.when), ["Thu 12:00 \u00b7 every week", "Sat 10:00"]);
  assert.deepEqual(view.columns.map((column) => column.more), ["", "", "1 more after this week"]);
  assert.equal(view.columns.flatMap((column) => column.cards).filter((card) => card.due).length, 1);
  assert.equal(view.note, rememberNote);
  assert.deepEqual(view.hints, hints);
  const many = changed((page) => {
    page.columns[0].count = 9;
    page.later = 0;
  });
  assert.ok(isRememberPage(many));
  assert.deepEqual(rememberView(/** @type {any} */ (many), now).columns.map((column) => column.more), ["and 6 more", "", ""]);
  const empty = changed((page) => {
    page.columns = page.columns.map((/** @type {any} */ column) => ({ ...column, count: 0, items: [] }));
    page.later = 0;
  });
  assert.deepEqual(rememberView(/** @type {any} */ (empty), now).columns.map((column) => [column.empty, column.cards.length]), [[true, 0], [true, 0], [true, 0]]);
});

test("went off says yesterday only when it was yesterday, the day before that by its name, and older by its date", () => {
  const item = { text: "Bins", at: "2026-11-30T09:00:00.000Z", repeat: null, snoozed: false, wentOff: true, next: false };
  assert.equal(whenFor(/** @type {any} */ (item), "today", now), "went off at 09:00");
  assert.equal(whenFor(/** @type {any} */ ({ ...item, at: "2026-11-29T23:59:00.000Z" }), "today", now), "went off yesterday at 23:59");
  assert.equal(whenFor(/** @type {any} */ ({ ...item, at: "2026-11-28T21:00:00.000Z" }), "today", now), "went off Saturday at 21:00");
  assert.equal(whenFor(/** @type {any} */ ({ ...item, at: "2026-11-24T08:00:00.000Z" }), "today", now), "went off Tuesday at 08:00");
  assert.equal(whenFor(/** @type {any} */ ({ ...item, at: "2026-11-21T08:00:00.000Z" }), "today", now), "went off on 21 Nov at 08:00");
  assert.equal(whenFor(/** @type {any} */ ({ ...item, at: "2026-06-30T23:30:00.000Z" }), "today", Date.parse("2026-07-01T12:00:00.000Z")), "went off at 00:30", "London's day in summer");
  assert.equal(dayBefore("2026-03-30"), "2026-03-29");
  assert.equal(dayBefore("2026-01-01"), "2025-12-31");
});

test("a reminder's words of 40 code points are taken, emoji and all, as the API cuts them", () => {
  const smile = "\u{1f600}";
  const fits = changed((page) => (page.columns[0].items[1].text = `${"x".repeat(38)}${smile}\u2026`));
  assert.ok(isRememberPage(fits));
  assert.ok(!isRememberPage(changed((page) => (page.columns[0].items[1].text = `${"x".repeat(40)}${smile}`))), "41 code points is too many");
  assert.ok(!isRememberPage(changed((page) => (page.columns[0].items[1].text = `${"x".repeat(38)}\ud83d`))), "half an emoji is refused");
});

test("when the page closes its words are cleared from its hidden section", () => {
  const js = readFileSync(`${hubFolder}/wall.js`, "utf8");
  const show = js.slice(js.indexOf("function showRemember("), js.indexOf("function showListening"));
  assert.match(show, /if \(open === null \|\| page === null\) \{\n    if \(box\.dataset\.shown !== undefined\) clearRemember\(box\);\n    return false;/);
  const clear = js.slice(js.indexOf("function clearRemember("), js.indexOf("function showRemember("));
  for (const id of ["rem-columns", "rem-flies", "rem-hints", "rem-notes-line", "rem-note"]) assert.ok(clear.includes(`"${id}"`), id);
  assert.match(clear, /delete box\.dataset\.shown;/);
});

test("times are London's: summer clocks, a minute away, one due now, and one that went off yesterday", () => {
  const item = { text: "x", at: "2026-07-01T17:00:00.000Z", repeat: null, snoozed: false, wentOff: false, next: false };
  assert.equal(whenFor(/** @type {any} */ (item), "tomorrow", Date.parse("2026-06-30T12:00:00.000Z")), "18:00");
  assert.equal(whenFor(/** @type {any} */ ({ ...item, at: "2026-11-30T14:00:30.000Z" }), "today", now), "in 1 min");
  assert.equal(whenFor(/** @type {any} */ ({ ...item, at: "2026-11-30T13:59:58.000Z" }), "today", now), "now");
  assert.equal(whenFor(/** @type {any} */ ({ ...item, at: "2026-11-30T14:10:00.000Z", snoozed: true }), "today", now), "snoozed, in 10 min");
  assert.equal(whenFor(/** @type {any} */ ({ ...item, at: "2026-11-29T21:00:00.000Z", wentOff: true }), "today", now), "went off yesterday at 21:00");
  assert.equal(whenFor(/** @type {any} */ ({ ...item, at: "2026-12-01T09:00:00.000Z", repeat: "weekdays" }), "tomorrow", now), "09:00 \u00b7 weekdays");
});

test("in guest mode every card says only a reminder and its time, and the note says why", () => {
  const view = rememberView(JSON.parse(pastedGuest), now);
  assert.equal(view.guest, true);
  assert.ok(view.columns.flatMap((column) => column.cards).every((card) => card.what === "A reminder"));
  assert.deepEqual(view.columns[0].cards.map((card) => card.when), ["went off at 09:00", "in 34 min", "20:00 \u00b7 every day"]);
  assert.equal(view.note, guestNote);
});

test("notes are the fireflies' own: one light for each of up to six, saying only when it came, never what it says", () => {
  const view = rememberView(fromTheApi(), now);
  assert.equal(view.flies.length, 6);
  assert.deepEqual(view.flies.map((fly) => fly.text), ["A note from 24 Nov", "A note from 26 Nov", "A note from 28 Nov", "A note from yesterday", "A note", "A note from today"]);
  assert.deepEqual(view.flies.map((fly) => [fly.x, fly.y]), flyHomes.map((home) => [home.x, home.y]));
  assert.deepEqual(view.flies.map((fly) => fly.path), ["rem-fly1", "rem-fly2", "rem-fly1", "rem-fly2", "rem-fly1", "rem-fly2"]);
  assert.deepEqual(view.flies.map((fly) => fly.seconds), [8, 10, 12, 8, 10, 12]);
  assert.deepEqual(view.flies.map((fly) => fly.delay), [-0, -1.3, -2.6, -3.9, -5.2, -6.5]);
  assert.equal(view.notesLine, "9 waiting in the brain\u2019s inbox");
  for (const fly of flyHomes) assert.ok(fly.x >= 0 && fly.x + 200 <= 416 && fly.y - 21 >= 40 && fly.y + 18 + 10 <= 448 - 40, "each light and its words sit inside the panel as they drift, clear of its title and count");
  assert.equal(notesLineFor({ state: "off", count: 0, days: [] }), "Notes as fireflies need WALL_NOTES and MEMORY_INBOX on");
  assert.equal(notesLineFor({ state: "failed", count: 0, days: [] }), "The brain\u2019s inbox couldn\u2019t be read just now");
  assert.equal(notesLineFor({ state: "ok", count: 0, days: [] }), "No notes waiting for the brain");
  const off = rememberView(/** @type {any} */ (changed((page) => (page.notes = { state: "off", count: 0, days: [] }))), now);
  assert.deepEqual([off.flies, off.hints.some((hint) => hint.includes("Note this"))], [[], false], "with notes off there are no lights and no hint to note something");
});

test("the remember page is a full page on the wall, in Your day, wired with its own rem- class names, paused unless shown and still with reduced motion", () => {
  assert.ok(detailPages.includes("remember"));
  assert.ok(pageGroups.find((group) => group.name === "Your day")?.ids.includes("remember"));
  const js = readFileSync(`${hubFolder}/wall.js`, "utf8");
  const css = readFileSync(`${hubFolder}/wall.css`, "utf8");
  const html = readFileSync(`${hubFolder}/wall.html`, "utf8");
  assert.match(js, /export const fullPages = \["rem-shown", /);
  assert.match(js, /stage\.classList\.toggle\("rem-shown", shown\)/);
  assert.match(js, /\|\| githubShown (?:\|\| [a-z]+Shown )*\|\| rememberShown\) \{/);
  const section = /<section id="remember"[\s\S]*?<span class="rem-time"[^\n]*\n\s*<\/section>\n/.exec(html)?.[0] ?? "";
  assert.ok(section.length > 0);
  for (const name of section.match(/class="([^"]+)"/g) ?? []) for (const one of name.slice(7, -1).split(" ")) assert.match(one, /^rem-/, one);
  const madeIn = js.slice(js.indexOf("function remFly"), js.indexOf("function showListening"));
  for (const name of madeIn.match(/made\("[a-z]+", [`"][^`"$]*/g) ?? []) for (const one of name.replace(/^made\("[a-z]+", [`"]?/, "").split(" ").filter((word) => word !== "")) assert.match(one, /^rem-/, one);
  for (const name of madeIn.match(/line\(`?"?[a-z- ]+/g) ?? []) for (const one of name.replace(/^line\(`?"?/, "").split(" ").filter((word) => word !== "")) assert.match(one, /^rem-/, one);
  assert.doesNotMatch(madeIn, /innerHTML|srcdoc|https?:|setAttribute\("style"/);
  const before = css.slice(0, css.indexOf(".rem-page {"));
  assert.doesNotMatch(before, /\.rem-|rem-shown|@keyframes rem-/, "nothing else in wall.css uses the rem- prefix");
  const mine = css.slice(css.indexOf(".rem-page {"));
  assert.equal((css.match(/\.rem-shown\b/g) ?? []).length, (css.match(/\.stage\.rem-shown\b/g) ?? []).length, "the stage word is used only on the stage");
  for (const block of mine.split("}").filter((one) => /animation:\s*rem-/.test(one) && !/@media/.test(one))) assert.match(block, /animation-play-state: paused/, block);
  assert.match(mine, /\.stage\.rem-shown \.rem-due,\n\.stage\.rem-shown \.rem-fly,\n\.stage\.rem-shown \.rem-glow \{\n\s*animation-play-state: running;/);
  assert.match(mine, /@media \(prefers-reduced-motion: reduce\) \{\n\s*\.rem-due,\n\s*\.rem-fly,\n\s*\.rem-glow \{\n\s*animation: none;/);
  assert.doesNotMatch(mine, /url\(|@import|font-face/);
});
