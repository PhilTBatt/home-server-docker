// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { isRoutinesView, moveChoices, moveValue, moveWords, sheetNote, startAsk, startLine } from "./routines-card.js";
import { pageEvent } from "./page-dom.js";
import { openPage } from "./page-rig.js";

const routine = { id: "0a1b2c3d", name: "Home time", steps: ["lights on"], createdAt: "2026-12-08T12:00:00.000Z" };
const places = [{ id: "home", name: "Example Home" }, { id: "work", name: "Example Works" }];
const moves = { home: true, places };

test("a start on a move and the places to pick from are read strictly, and an API without them is still read", () => {
  const view = { most: 20, mostSteps: 5, routines: [{ ...routine, move: { on: "leave", place: "work", name: "Example Works" } }, { ...routine, id: "1a1b2c3d", move: { on: "home", off: "no home" }, missed: "18:02" }], moves };
  assert.ok(isRoutinesView(view));
  assert.ok(isRoutinesView({ ...view, moves: { home: false, places: null } }));
  assert.ok(isRoutinesView({ ...view, moves: undefined }));
  for (const bad of [{ move: { on: "stay" } }, { move: { on: "leave", place: 5 } }, { move: { on: "home", off: "toString" } }, { move: { on: "home" }, start: { days: "daily", at: "08:20" } }, { move: "home" }]) assert.equal(isRoutinesView({ ...view, routines: [{ ...routine, ...bad }] }), false, JSON.stringify(bad));
  for (const bad of [{ home: "yes", places }, { home: true, places: [{ id: "work" }] }, { home: true }]) assert.equal(isRoutinesView({ ...view, moves: bad }), false, JSON.stringify(bad));
});

test("each says when it starts on a move, why it never will when it can't, and the sheet offers home and each place both ways", () => {
  assert.deepEqual([moveWords({ on: "home" }), moveWords({ on: "leave", name: "Example Works" }), moveWords({ on: "arrive" })], ["when you get home", "when you leave Example Works", "when you get to a place"]);
  assert.equal(startLine({ ...routine, move: { on: "home" } }, true), "Starts itself when you get home.");
  assert.equal(startLine({ ...routine, move: { on: "arrive", place: "work", name: "Example Works" }, missed: "09:00" }, true), "Starts itself when you get to Example Works. It didn't start at 09:00 today: Jarvis was off or busy, or the house was resting.");
  assert.equal(startLine({ ...routine, move: { on: "leave", place: "gym", off: "place gone" } }, true), "Starts itself when you leave a place. That place isn't in your places any more, so it never does: pick another.");
  assert.equal(startLine({ ...routine, move: { on: "leave", place: "work", name: "Example Works", off: "location off" } }, true), "Starts itself when you leave Example Works. The hub isn't told where your phone is, so it never does. The switch for that is Where your phone is, on the Switches page.");
  assert.equal(startLine({ ...routine, move: { on: "home", off: "no home" } }, true), "Starts itself when you get home. The hub can't tell when you get home, so it never does. The switch for that is Noticing when your phone is home, on the Switches page.");
  assert.deepEqual(moveChoices(moves).map((one) => one.words), ["When I get home", "When I leave Example Home", "When I leave Example Works", "When I get to Example Works"]);
  assert.deepEqual(moveChoices({ home: false, places }).map((one) => one.value), ["leave:home", "arrive:home", "leave:work", "arrive:work"]);
  assert.deepEqual([moveChoices(undefined), moveChoices({ home: false, places: null })], [[], []]);
  assert.deepEqual([moveValue({ on: "home" }), moveValue({ on: "arrive", place: "work" })], ["home", "arrive:work"]);
  assert.deepEqual([startAsk("home", ""), startAsk("leave:work", ""), startAsk("arrive:gym-2", "08:20")], [{ on: "home" }, { on: "leave", place: "work" }, { on: "arrive", place: "gym-2" }]);
  const names = readFileSync(new URL("../api/src/modules/settings/registry.ts", import.meta.url), "utf8");
  for (const [key, name] of [["LOCATION", "where your phone is"], ["LOCATION_HOME", "noticing when your phone is home"]]) assert.ok(names.includes(`{ key: "${key}", name: "${name}"`), "the names the Switches page gives them");
  assert.equal(sheetNote(moves, true), "");
  assert.equal(sheetNote(undefined, false), "For office days, tell the hub which they are first: Settings says how.");
  assert.equal(sheetNote({ home: true, places: null }, true), "To start one when you leave or get to a place, the switch Where your phone is has to be on: the Switches page says how.");
  assert.equal(sheetNote({ home: false, places: [] }, false), "For office days, tell the hub which they are first: Settings says how. To start one when you leave or get to a place, name your places on the server first.");
});

test("on the page: the sheet lists home and the places, sends a move with no time, and shows one that can't start now as it is", async () => {
  /** @type {any} */
  let view = { most: 20, mostSteps: 5, offices: true, next: null, routines: [routine, { ...routine, id: "1a1b2c3d", name: "Off work", move: { on: "leave", place: "work", name: "Example Works" } }], moves };
  const page = await openPage({ features: { routines: true }, replies: { "/api/routines": () => view, "/api/routines/0a1b2c3d/start": () => ({ routine }), "/api/routines/1a1b2c3d/start": () => ({ routine }) }, hash: "#jarvis/routines" });
  const sent = () => page.asks.filter((one) => one.method !== "GET").map((one) => [one.method, one.path, one.body]);
  const buttons = () => page.byId("routines-list").querySelectorAll("button");
  const options = () => page.byId("routines-days").querySelectorAll("option").map((/** @type {any} */ one) => one.textContent);
  assert.deepEqual(buttons().map((/** @type {any} */ one) => one.textContent), ["Set a time", "Change"]);
  assert.match(page.text("routines-list"), /Starts itself when you leave Example Works\./);
  await page.click(buttons()[1]);
  assert.deepEqual([page.byId("routines-days").value, page.byId("routines-at-row").hidden], ["leave:work", true]);
  assert.deepEqual(options(), ["Never", "Every day", "Weekdays", "Office days", "When I get home", "When I leave Example Home", "When I leave Example Works", "When I get to Example Works"]);
  page.byId("routines-sheet").close();
  await page.click(buttons()[0]);
  assert.equal(options().length, 8, "the places are listed once, however often it opens");
  page.byId("routines-days").value = "daily";
  page.byId("routines-days").dispatchEvent(pageEvent("change"));
  assert.equal(page.byId("routines-at-row").hidden, false);
  page.byId("routines-days").value = "home";
  page.byId("routines-days").dispatchEvent(pageEvent("change"));
  assert.equal(page.byId("routines-at-row").hidden, true);
  page.byId("routines-form").dispatchEvent(pageEvent("submit"));
  await page.settle();
  assert.deepEqual(sent(), [["PUT", "/api/routines/0a1b2c3d/start", { on: "home" }]]);

  page.forget();
  view = { ...view, moves: { home: false, places: [] } };
  await page.open("home");
  await page.pass(60_000, 10_000);
  await page.open("jarvis/routines");
  await page.pass(5);
  assert.match(page.text("routines-list"), /Starts itself when you leave Example Works\./);
  await page.click(buttons()[1]);
  assert.deepEqual(options().slice(4), ["When I leave Example Works (not now)"]);
  assert.equal(page.byId("routines-days").value, "leave:work");
  assert.equal(page.text("routines-form-status"), "To start one when you leave or get to a place, name your places on the server first.");
});
