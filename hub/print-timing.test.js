// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { pageEvent } from "./page-dom.js";
import { openPage, replied } from "./page-rig.js";
import { pageReplies } from "./page-replies.js";
import { isQuiet, isTiming, quietAbout, quietView, reminderText, timingView } from "./print-timing.js";

const now = Date.parse("2026-12-29T19:00:00.000Z");
const suggest = { startAt: "2026-12-29T22:30:00.000Z", startClock: "22:30", doneAt: "2026-12-30T08:30:00.000Z", doneClock: "08:30", why: "up", line: "Start at 22:30 and it's done at 08:30, when you're up" };
const asleep = { minutes: 600, doneAt: "2026-12-30T05:00:00.000Z", doneClock: "05:00", lands: "asleep", line: "Done about 05:00, while you're asleep", overnight: true, suggest, quiet: null };
const clear = { ...suggest, startAt: "2026-12-30T08:30:00.000Z", startClock: "08:30", doneAt: "2026-12-30T18:30:00.000Z", doneClock: "18:30", line: "Start at 08:30 and it's done at 18:30, when you're up" };
const slowed = { ...asleep, quiet: { later: true, line: "Done some time after 05:00, as Quiet slows it at bedtime", suggest: clear } };
const up = { minutes: 95, doneAt: "2026-12-29T20:35:00.000Z", doneClock: "20:35", lands: "up", line: "Done about 20:35", overnight: false, suggest: null, quiet: null };
const quiet = { on: true, chosen: false, can: true, why: null, holding: false };
const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
const card = readFileSync(new URL("./printer-card.js", import.meta.url), "utf8");

test("the timing is taken only in the hub's own shape", () => {
  assert.equal(isTiming(asleep), true);
  assert.equal(isTiming(up), true);
  assert.equal(isTiming(slowed), true);
  assert.equal(isTiming({ ...slowed, quiet: { ...slowed.quiet, suggest: null } }), true);
  for (const bad of [null, [], { ...up, minutes: 0 }, { ...up, minutes: 1.5 }, { ...up, doneClock: "soon" }, { ...up, doneAt: "later" }, { ...up, lands: "away" }, { ...up, line: "a\u200bb" }, { ...up, overnight: "yes" }, { ...asleep, suggest: { ...suggest, startClock: "half ten" } }, { ...asleep, suggest: { ...suggest, why: "bored" } }, { ...asleep, suggest: { ...suggest, line: "x".repeat(201) } }, { ...asleep, suggest: { ...suggest, startAt: 5 } }, { ...asleep, suggest: "start later" }, { ...asleep, quiet: undefined }, { ...asleep, quiet: "on" }, { ...slowed, quiet: { ...slowed.quiet, later: "yes" } }, { ...slowed, quiet: { ...slowed.quiet, line: "" } }, { ...slowed, quiet: { ...slowed.quiet, suggest: { ...clear, why: "bored" } } }]) assert.equal(isTiming(bad), false, JSON.stringify(bad).slice(0, 90));
  assert.deepEqual([isQuiet(quiet), isQuiet(null), isQuiet(undefined), isQuiet({ ...quiet, on: "yes" }), isQuiet({ ...quiet, why: "a\u202eb" }), isQuiet("on")], [true, true, true, false, false, false]);
});

test("a print that ends while he's up gets no extra sheet, only Done about on the plate question", () => {
  const view = timingView(/** @type {import("./print-timing.js").Timing} */ (up), { title: "Hallway hook", reminders: true, quiet, now });
  assert.deepEqual([view.sheet, view.done, view.remind, view.quiet.shown], [false, "Done about 20:35", null, false]);
});

test("a print that would end while he's asleep shows when, the start time that ends it when he's up, Remind me and Quiet tonight", () => {
  const view = timingView(/** @type {import("./print-timing.js").Timing} */ (asleep), { title: "Hallway hook", reminders: true, quiet, now });
  assert.deepEqual([view.sheet, view.title, view.line, view.done], [true, "Done about 05:00, while you're asleep", "Start at 22:30 and it's done at 08:30, when you're up.", "Done about 05:00"]);
  assert.deepEqual(view.remind, { label: "Remind me at 22:30", at: "2026-12-29T22:30:00.000Z", text: "Start the print: Hallway hook" });
  assert.deepEqual(view.quiet, { shown: true, on: true, off: false, why: quietAbout });
  assert.equal(timingView(/** @type {import("./print-timing.js").Timing} */ (asleep), { title: "Hallway hook", reminders: false, quiet, now }).remind, null, "no Remind me without reminders");
  assert.equal(timingView(/** @type {import("./print-timing.js").Timing} */ (asleep), { title: "Hallway hook", reminders: true, quiet, now: Date.parse(suggest.startAt) }).remind, null, "nor for a time that's already here");
  const none = timingView(/** @type {import("./print-timing.js").Timing} */ ({ ...asleep, suggest: null }), { title: "x", reminders: true, quiet: null, now });
  assert.deepEqual([none.sheet, none.line, none.remind, none.quiet.shown], [true, "The hub can't see a start time that ends it while you're up.", null, false]);
  const through = timingView(/** @type {import("./print-timing.js").Timing} */ ({ ...up, overnight: true }), { title: "x", reminders: true, quiet, now });
  assert.deepEqual([through.sheet, through.line, through.quiet.shown], [true, "It runs through the night.", true], "a print that runs through bedtime offers Quiet tonight even when it ends in the morning");
});

test("with Quiet ticked nothing promises the slicer's finish time: it says later than that and suggests a start clear of bedtime; unticked, the plain words are back", () => {
  const timing = /** @type {import("./print-timing.js").Timing} */ (slowed);
  const on = timingView(timing, { title: "Hallway hook", reminders: true, quiet, now });
  assert.deepEqual([on.sheet, on.title, on.line, on.remind?.label, on.remind?.at, on.done], [true, "Done some time after 05:00, as Quiet slows it at bedtime", "Start at 08:30 and it's done at 18:30, when you're up.", "Remind me at 08:30", clear.startAt, "Done some time after 05:00, as Quiet slows it at bedtime"]);
  for (const off of [{ ...quiet, on: false }, { ...quiet, can: false }, null]) {
    const plain = timingView(timing, { title: "Hallway hook", reminders: true, quiet: off, now });
    assert.deepEqual([plain.title, plain.remind?.label, plain.done], ["Done about 05:00, while you're asleep", "Remind me at 22:30", "Done about 05:00"]);
  }
  const suggestedOnly = timingView({ ...timing, quiet: { ...slowed.quiet, later: false, line: "Done about 05:00, while you're out", suggest: /** @type {any} */ (clear) } }, { title: "x", reminders: true, quiet, now });
  assert.deepEqual([suggestedOnly.title, suggestedOnly.done, suggestedOnly.line], ["Done about 05:00, while you're out", "Done about 05:00", "Start at 08:30 and it's done at 18:30, when you're up."]);
  const morning = /** @type {import("./print-timing.js").Timing} */ ({ ...up, quiet: { ...slowed.quiet, line: "Done some time after 20:35, as Quiet slows it at bedtime" } });
  assert.deepEqual([timingView(morning, { title: "x", reminders: true, quiet, now }).sheet, timingView(morning, { title: "x", reminders: true, quiet, now }).quiet.shown, timingView(morning, { title: "x", reminders: true, quiet: null, now }).sheet], [true, true, false]);
});

test("ticking Quiet on the sheet changes what it says at once, the plate question says the same, and a tick the hub couldn't keep goes back", async () => {
  const replies = pageReplies();
  const idle = { ...replies["/api/printer"], quiet: { ...quiet, on: false }, can: { ...replies["/api/printer"].can, start: { state: "works", why: null } }, printer: { ...replies["/api/printer"].printer, state: "idle", word: "Idle" } };
  const page = await openPage({ features: { printer: true }, replies: { ...replies, "/api/printer": idle, "/api/printer/timing": slowed, "/api/printer/timing?minutes=91": slowed } });
  await page.open("workshop/print");
  page.byId("printer-files").querySelector(".printer-plate-print")?.click();
  await page.settle();
  const tick = page.byId("printer-timing-quiet");
  assert.deepEqual([page.byId("printer-timing-sheet").open, page.text("printer-timing-title"), page.shown("printer-timing-quiet-row"), tick.checked], [true, "Done about 05:00, while you're asleep", true, false]);
  page.replies["POST /api/printer/quiet"] = () => replied(500, { error: "The hub couldn't keep that" });
  tick.checked = true;
  tick.dispatchEvent(pageEvent("change"));
  assert.deepEqual([page.text("printer-timing-title"), page.text("printer-timing-line")], [slowed.quiet.line, `${clear.line}.`]);
  await page.settle();
  assert.deepEqual([tick.checked, page.text("printer-timing-title")], [false, "Done about 05:00, while you're asleep"]);
  page.replies["POST /api/printer/quiet"] = { quiet };
  tick.checked = true;
  tick.dispatchEvent(pageEvent("change"));
  await page.settle();
  assert.equal(page.text("printer-timing-title"), slowed.quiet.line);
  page.replies["POST /api/printer/start/ask"] = { challenge: "0".repeat(32), question: "Is the plate clear?", file: "Hallway hook", plate: 1, minutes: 91, grams: 12.3, filament: "the external spool", options: "Bed levelling on", check: null };
  page.byId("printer-timing-now").onclick();
  await page.settle();
  assert.ok(page.text("printer-sheet-words").endsWith(`${slowed.quiet.line}.`), page.text("printer-sheet-words"));
});

test("Quiet is greyed with the printer's reason outside Developer Mode, and says when it's holding the speed down", () => {
  assert.deepEqual(quietView({ ...quiet, can: false, why: "The printer only takes this in LAN Only with Developer Mode" }), { shown: true, on: false, off: true, why: "The printer only takes this in LAN Only with Developer Mode" });
  assert.equal(quietView({ ...quiet, can: false }).why, "The printer refused it");
  assert.match(quietView({ ...quiet, holding: true }).why, /puts the speed back when bedtime ends/);
  assert.deepEqual([quietView(null), quietView(undefined)], [{ shown: false, on: false, off: true, why: "" }, { shown: false, on: false, off: true, why: "" }]);
});

test("the reminder's words are plain and short: a file's title is outside text", () => {
  assert.equal(reminderText("Hallway hook"), "Start the print: Hallway hook");
  assert.equal(reminderText("  a\u200bb\n\tc  "), "Start the print: ab c");
  assert.equal(reminderText("\u202e"), "Start the print: the sliced file on the hub");
  assert.equal(reminderText("x".repeat(400)).length, 200);
});

test("the start flow: timing is asked before the plate question, nothing here starts a print, and the reminder goes through the reminders the hub already has", () => {
  for (const id of ["printer-timing-sheet", "printer-timing-title", "printer-timing-line", "printer-timing-now", "printer-timing-remind", "printer-timing-quiet", "printer-timing-quiet-why", "printer-quiet", "printer-quiet-why"]) assert.equal(html.split(`id="${id}"`).length, 2, id);
  assert.match(html, /<button id="printer-timing-now" class="primary" type="button">Start now<\/button>/);
  const flow = /async function timeFirst\([\s\S]*?\n}\n/.exec(card)?.[0] ?? "";
  assert.match(flow, /fetch\(`\/api\/printer\/timing\?minutes=\$\{[^}]+\}`\)/);
  assert.doesNotMatch(flow, /\/api\/printer\/start"/, "the timing step never starts a print");
  assert.match(flow, /askToStart\(/);
  assert.equal([...card.matchAll(/"\/api\/printer\/start"/g)].length, 1, "still the one place a print is started: inside the plate question's yes");
  assert.match(card, /fetch\("\/api\/reminders", \{ method: "POST"/);
  assert.doesNotMatch(card, /setTimeout\([^)]*start/i, "no scheduled start");
});
