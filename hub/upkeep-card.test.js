// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { wiringProblems } from "./card-wiring.js";
import { featuresOf, pageReplies } from "./page-replies.js";
import { openPage } from "./page-rig.js";
import { cardRules, guestCards, pages, sheets } from "./sections.js";
import { allFineWords, damagedWords, hoursUnreadWords, isUpkeepReply, stateWords, upkeepEveryMs, upkeepRow, upkeepSheetView, upkeepView, whenWords } from "./upkeep-card.js";

const good = pageReplies()["/api/printer/upkeep"];
const [rail, fans, plate] = good.tasks;
const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
const script = readFileSync(new URL("./upkeep-card.js", import.meta.url), "utf8");

test("the Upkeep card is on the Workshop page after the Printer card, only with the printer on, hidden from guests, and reads once a minute", () => {
  const page = pages.find((one) => one.id === "workshop");
  assert.deepEqual(page?.views.find((view) => view.id === "filament")?.cards, ["filament-card", "upkeep-card"]);
  assert.deepEqual([cardRules["upkeep-card"]({ printer: true }), cardRules["upkeep-card"]({}), guestCards.includes("upkeep-card"), sheets.includes("upkeep-sheet"), upkeepEveryMs], [true, false, false, true, 60_000], "it blanks itself for guests from its own reply, as it has no route prefix of its own");
  assert.deepEqual(wiringProblems("upkeep-card", "printer", "loadUpkeep"), []);
  const section = /<section id="upkeep-card"[\s\S]*?\n        <\/section>\n/.exec(html)?.[0] ?? "";
  for (const id of ["upkeep-count", "upkeep-guest", "upkeep-hours", "upkeep-rows", "upkeep-note", "upkeep-status", "upkeep-sheet", "upkeep-sheet-title", "upkeep-sheet-interval", "upkeep-sheet-last", "upkeep-sheet-steps", "upkeep-sheet-link", "upkeep-sheet-done", "upkeep-sheet-snooze"]) assert.equal(section.split(`id="${id}"`).length, 2, id);
  assert.match(section, /<button id="upkeep-sheet-done" class="primary" type="button">Done<\/button>\s*<button id="upkeep-sheet-snooze" type="button">Snooze a week<\/button>/);
  assert.match(section, /<a id="upkeep-sheet-link"[^>]*target="_blank" rel="noopener noreferrer">/);
  assert.ok(html.indexOf('id="upkeep-card"') > html.indexOf('id="printer-card"') && html.indexOf('id="upkeep-card"') < html.indexOf('id="page-health"'));
});

test("the card takes only the hub's own reply: known states, plain words and a link to Bambu's wiki", () => {
  assert.equal(isUpkeepReply(good), true);
  assert.equal(isUpkeepReply({ ...good, guest: true, tasks: [] }), true);
  for (const bad of [null, [], { ...good, hours: -1 }, { ...good, checked: "no" }, { ...good, note: "" }, { ...good, guest: false }, { ...good, tasks: "none" }, { ...good, tasks: Array.from({ length: 41 }, () => rail) }]) assert.equal(isUpkeepReply(bad), false, JSON.stringify(bad).slice(0, 80));
  for (const bad of [{ id: "../x" }, { title: "a\u200bb" }, { title: "" }, { state: "late" }, { interval: 4 }, { guess: "yes" }, { steps: [] }, { steps: ["ok", "bad\u202e"] }, { steps: "wipe" }, { link: "https://evil.example/wiki.bambulab.com/" }, { link: "javascript:alert(1)" }, { link: "https://wiki.bambulab.com/x?y=<z>" }, { snoozedUntil: "later" }, { doneAt: 5 }, { doneHours: -2 }, { daysLeft: "soon" }, { hoursLeft: Number.NaN }]) assert.equal(isUpkeepReply({ ...good, tasks: [{ ...rail, ...bad }] }), false, JSON.stringify(bad));
});

test("each job shows its state and when it's due, in hours or days, and the head counts what's due", () => {
  const view = upkeepView(good);
  assert.deepEqual([view.guest, view.count, view.hours], [false, "1 job due", "3.2 print hours so far"]);
  assert.match(view.note, /not yet checked against the live page or the printer's own reminders\.$/);
  assert.deepEqual(view.rows, [
    { id: "x-rail", title: "Clean and oil the X rail", chip: "Due", tone: "bad", when: "Due yesterday" },
    { id: "fans", title: "Check the fans for dust and strings", chip: "Due soon", tone: "warn", when: "Due tomorrow" },
    { id: "plate", title: "Wash the build plate", chip: "Fine", tone: "ok", when: "Due in 47 print hours" },
  ]);
  assert.deepEqual([whenWords({ ...rail, daysLeft: 0 }), whenWords({ ...rail, daysLeft: 12 }), whenWords({ ...rail, daysLeft: -16 }), whenWords({ ...plate, hoursLeft: 0 }), whenWords({ ...plate, hoursLeft: -12.5 }), whenWords({ ...plate, hoursLeft: 10, daysLeft: 3 })], ["Due today", "Due in 12 days", "Due 16 days ago", "Due now", "Due 13 print hours ago", "Due in 10 print hours or in 3 days"]);
  const needed = { ...rail, state: /** @type {const} */ ("when needed"), interval: "When the printer asks, or print quality drops", daysLeft: null, daysSince: null };
  assert.deepEqual(upkeepRow(needed), { id: "x-rail", title: rail.title, chip: "When needed", tone: "quiet", when: "When the printer asks, or print quality drops" });
  const snoozed = { ...rail, snoozedUntil: "2027-01-06T10:00:00.000Z" };
  assert.deepEqual([upkeepRow(snoozed).chip, upkeepRow(snoozed).tone, upkeepRow(snoozed).when], ["Snoozed", "quiet", "Snoozed until 6 Jan"]);
  assert.equal(upkeepView({ ...good, tasks: [snoozed, fans] }).count, allFineWords, "a snoozed job isn't counted");
  assert.equal(upkeepView({ ...good, tasks: [rail, { ...fans, state: "overdue" }] }).count, "2 jobs due");
  assert.equal(upkeepView({ ...good, checked: true }).note, "");
  assert.deepEqual(upkeepView({ ...good, guest: true, tasks: [] }), { guest: true, damaged: "", count: "", hours: "", note: "", rows: [] });
  assert.deepEqual(Object.keys(stateWords), ["fine", "soon", "due", "overdue", "when needed"]);
});

test("a job's sheet has its steps, its interval (marked when it's a guess), when it was last done, and Snooze only when there's something to snooze", () => {
  const sheet = upkeepSheetView(rail);
  assert.deepEqual([sheet.title, sheet.interval, sheet.last, sheet.steps, sheet.link, sheet.snooze], [rail.title, "Bambu says monthly", "Not done since the hub started counting", rail.steps, rail.link, true]);
  assert.equal(upkeepSheetView({ ...plate, guess: true, interval: "every 50 print hours is the hub's own pick" }).interval, "every 50 print hours is the hub's own pick (a guess, not Bambu's figure)");
  assert.deepEqual([upkeepSheetView(plate).snooze, upkeepSheetView(fans).snooze, upkeepSheetView({ ...rail, state: "when needed" }).snooze], [false, true, false]);
  assert.equal(upkeepSheetView({ ...rail, doneAt: "2026-12-30T10:00:00.000Z", doneHours: 41.5 }).last, "Last done on 30 Dec, at 41.5 print hours");
});

test("the card is drawn with textContent and only ever reads the upkeep and posts Done or Snooze for the job that's open", () => {
  assert.doesNotMatch(script, /innerHTML|insertAdjacentHTML|outerHTML|document\.write/);
  assert.deepEqual([...script.matchAll(/fetch\(([^,)]*)/g)].map((one) => one[1]), ['"/api/printer/upkeep"', "`/api/printer/upkeep/${id}/${what}`"]);
  assert.match(script, /if \(!\/\^\[a-z-\]\{1,20\}\$\/\.test\(id\) \|\| shown === null\) return;/);
});

test("a damaged note of what's been done, or past prints that can't be read, is said instead of nothing being due, and guests coming shut a job's sheet", async () => {
  const hurt = upkeepView({ ...good, damaged: true, hoursUnread: true, tasks: good.tasks.map((/** @type {any} */ task) => ({ ...task, state: "fine", snoozedUntil: null })) });
  assert.deepEqual([hurt.damaged, hurt.count, hurt.hours], [damagedWords, "", hoursUnreadWords]);
  const fine = good.tasks.map((/** @type {any} */ task) => ({ ...task, state: "fine", snoozedUntil: null }));
  assert.deepEqual([upkeepView({ ...good, tasks: fine }).count, upkeepView({ ...good, damaged: true, tasks: fine }).count, upkeepView({ ...good, hoursUnread: true, tasks: fine }).count], [allFineWords, "", ""]);
  assert.equal(isUpkeepReply({ ...good, damaged: true, hoursUnread: true }), true);
  assert.equal(isUpkeepReply({ ...good, damaged: "yes" }), false);
  /** @type {any} */
  let reply = { ...good, damaged: true };
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "/api/printer/upkeep": () => reply } });
  await page.open("workshop/filament");
  assert.deepEqual([page.shown("upkeep-damaged"), page.text("upkeep-damaged")], [true, damagedWords]);
  await page.click(page.byId("upkeep-rows").querySelector("button"));
  assert.equal(page.byId("upkeep-sheet").open, true);
  reply = { ...good, guest: true, tasks: [] };
  await page.pass(61_000);
  assert.equal(page.byId("upkeep-sheet").open, false);
});
