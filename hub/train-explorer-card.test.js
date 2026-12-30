// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { askOf, errorText, isRunReply, lateText, runView } from "./train-explorer-card.js";
import { pageReplies } from "./page-replies.js";
import { openPage } from "./page-rig.js";

/**
 * @param {string} name
 * @param {Partial<import("./train-explorer-card.js").RunStop>} [fields]
 * @returns {import("./train-explorer-card.js").RunStop}
 */
function stop(name, fields = {}) {
  return { name, code: null, arrive: { booked: "08:42", expected: "08:43", actual: false, late: 1 }, depart: { booked: "08:43", expected: "08:44", actual: false, late: 1 }, platform: { now: "2", booked: "2", confirmed: false, changed: false, usual: null }, cancelled: false, status: null, asked: null, ...fields };
}

/** @returns {import("./train-explorer-card.js").RunReply} */
function sample() {
  return {
    standIn: true,
    train: { headcode: "2A57", operator: "Stand-in Railways", departs: "08:33", from: "Alpha Central", to: "Charlie Parkway", destination: "Hotel Halt", cancelled: false, late: 1 },
    stops: [
      stop("Alpha Central", { arrive: null, depart: { booked: "08:33", expected: "08:34", actual: true, late: 1 }, platform: { now: "1", booked: "1", confirmed: true, changed: false, usual: null }, asked: "from" }),
      stop("Bravo Junction", { platform: { now: "2", booked: "2", confirmed: false, changed: false, usual: "4" } }),
      stop("Charlie Parkway", { arrive: { booked: "08:50", expected: "08:50", actual: false, late: 0 }, asked: "to" }),
      stop("Hotel Halt", { depart: null, cancelled: true }),
    ],
    where: { kind: "between", stop: 0, next: 1, fraction: 0.4, reported: true, words: "Between Alpha Central and Bravo Junction" },
    weather: { text: "Raining when you get in at 08:50, 7°C", note: "From home's forecast: the hub doesn't know where stations are yet" },
    reasons: [],
    credit: "Made-up trains from the hub's stand-in for Realtime Trains",
    left: { minute: 7, hour: 79, day: 799 },
  };
}

test("the reply is checked before it's drawn", () => {
  assert.equal(isRunReply(sample()), true);
  for (const bad of [null, { ...sample(), stops: [] }, { ...sample(), stops: [{ ...sample().stops[0], platform: { ...sample().stops[0].platform, now: "<b>" } }] }, { ...sample(), train: { ...sample().train, departs: "8:33" } }, { ...sample(), weather: { text: 1 } }, { ...sample(), reasons: [1] }, { ...sample(), credit: null }]) assert.equal(isRunReply(bad), false, JSON.stringify(bad)?.slice(0, 60));
});

test("the run reads as one line a stop: booked, expected, platform with whether it's confirmed or usual, and the dot after the stop it last left", () => {
  const view = runView(sample());
  assert.equal(view.title, "The 08:33 from Alpha Central");
  assert.equal(view.sub, "to Hotel Halt · 2A57 · 1 min late · stand-in trains");
  assert.deepEqual(view.lines.map((line) => [line.name, line.booked, line.expected, line.platform, line.note, line.tone, line.asked, line.dot]), [
    ["Alpha Central", "08:33", "08:34", "1", "", "past", true, "after"],
    ["Bravo Junction", "08:43", "08:44", "2", "usually 4", "later", false, null],
    ["Charlie Parkway", "08:50", "on time", "2", "not confirmed", "later", true, null],
    ["Hotel Halt", "08:42", "cancelled", "2", "not confirmed", "later", false, null],
  ]);
  assert.equal(view.where, "Between Alpha Central and Bravo Junction");
  assert.equal(view.weather, "Raining when you get in at 08:50, 7°C");
  assert.equal(lateText(-2), "2 min early");
  assert.equal(lateText(null), "no live time");
  assert.equal(lateText(0), "on time");
});

test("what's asked is checked on the phone too, and the hub's refusals read plainly with the choices or the trains near then", () => {
  assert.deepEqual(askOf({ from: " Alpha  Central ", at: "08:33", day: "today", to: "" }), { from: "Alpha Central", at: "08:33", day: "today" });
  assert.deepEqual(askOf({ from: "XAC", at: "23:05", day: "tomorrow", to: "XEB" }), { from: "XAC", at: "23:05", day: "tomorrow", to: "XEB" });
  for (const bad of [{ from: "", at: "08:33", day: "today", to: "" }, { from: "XAC", at: "", day: "today", to: "" }, { from: "<b>", at: "08:33", day: "today", to: "" }, { from: "XAC", at: "08:33", day: "today", to: "x" }]) assert.equal(typeof askOf(bad), "string");
  assert.equal(errorText({ error: "More than one station has that name: say which", choices: ["Testford A", "Testford B"] }, 409), "More than one station has that name: say which: Testford A, Testford B.");
  assert.equal(errorText({ error: "No train leaves there at 08:34", nearest: [{ departs: "08:33", to: "Hotel Halt" }] }, 404), "No train leaves there at 08:34. Near then: 08:33 to Hotel Halt.");
  assert.equal(errorText(null, 502), "The hub said 502.");
});

test("the card is on the Home tab, hidden until the hub says the train explorer is on, and the app shows it from the features", () => {
  const page = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  assert.match(page, /<section id="txc-card" class="stack" aria-labelledby="txc-heading" hidden>/);
  for (const id of ["txc-form", "txc-from", "txc-at", "txc-tomorrow", "txc-to", "txc-wall", "txc-status", "txc-run", "txc-title", "txc-sub", "txc-where", "txc-stops", "txc-weather", "txc-reasons", "txc-credit"]) assert.match(page, new RegExp(`id="${id}"`), id);
  const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.match(app, /showTrainExplorer\(features\.trainExplorer === true\);/);
  const card = readFileSync(new URL("./train-explorer-card.js", import.meta.url), "utf8");
  assert.ok(!card.includes("innerHTML"), "words go in as text only");
});

test("the train on the screen is the last one asked for, and On the wall says it's asking", async () => {
  /** @type {((reply: unknown) => void)[]} */
  const waiting = [];
  /** @type {((reply: unknown) => void)[]} */
  const wall = [];
  const page = await openPage({ features: { trainExplorer: true }, replies: { ...pageReplies(), "/api/train-explorer/run": () => new Promise((done) => waiting.push(done)), "POST /api/train-explorer/show": () => new Promise((done) => wall.push(done)) } });
  await page.open("travel");
  page.byId("txc-from").value = "Alpha";
  const show = async (/** @type {string} */ at) => {
    page.byId("txc-at").value = at;
    page.byId("txc-form").requestSubmit();
    await page.settle();
  };
  await show("08:33");
  await show("09:03");
  waiting[1]({ ...sample(), train: { ...sample().train, departs: "09:03" } });
  await page.settle();
  waiting[0](sample());
  await page.settle();
  assert.deepEqual([page.text("txc-title"), page.text("txc-status")], ["The 09:03 from Alpha Central", ""]);
  await page.click("txc-wall");
  assert.equal(page.text("txc-status"), "Asking the wall...");
  wall[0]({ shown: true });
  await page.settle();
  assert.equal(page.text("txc-status"), "It's on the wall.");
});
