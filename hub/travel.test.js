// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { featuresOf, pageReplies } from "./page-replies.js";
import { offline, openPage, replied } from "./page-rig.js";
import { pageEvent } from "./page-dom.js";
import { changeLine, laterTrains, mostLater, trainStateText } from "./train-rows.js";

const first = { leaves: "08:31", expected: "On time", cancelled: false, bus: false, reason: null, arrives: "09:02", arrivesExpected: "On time", platform: "2", tight: null, best: { leaves: "09:10", expected: "On time", platform: "4", destination: "Delta", arrives: "09:40", arrivesExpected: "On time", change: 8, bus: false, reason: null }, fallback: null, tram: null };
const late = { ...first, leaves: "08:47", expected: "08:52", arrives: "09:18", arrivesExpected: "09:20", best: { ...first.best, leaves: "09:30", expected: "09:31", platform: null, change: 11 } };
const journeys = { from: "Alpha Central", via: "Charlie Parkway", to: "Bravo Junction", walk: 5, journeys: [first, late], messages: [] };

/**
 * @param {Awaited<ReturnType<typeof openPage>>} page
 * @returns {string[]}
 */
function segments(page) {
  const box = page.byId("segments-travel");
  return page.shown("segments-travel") ? box.children.map((/** @type {any} */ one) => one.textContent) : [];
}

test("a change of trains is said from what the hub gives: when he gets in, the train he changes to, its platform and the minutes between, with the expected times over the timetable's", () => {
  assert.equal(changeLine("Charlie Parkway", first), "Change at Charlie Parkway: 09:02 to 09:10, platform 4 (8 min)");
  assert.equal(changeLine("Charlie Parkway", late), "Change at Charlie Parkway: 09:20 to 09:31 (11 min)");
  assert.equal(changeLine("Charlie Parkway", { ...first, best: null }), "Change at Charlie Parkway: no train on the board yet");
  assert.equal(changeLine("Charlie Parkway", { ...first, best: null, tight: first.best }), "Change at Charlie Parkway: 09:02 to 09:10, platform 4 (8 min, tight)");
  for (const odd of [null, [], "x", { ...first, cancelled: true }, { leaves: "08:31" }, { ...first, arrives: "soon", arrivesExpected: "soon" }, { ...first, best: { ...first.best, leaves: 9 } }]) assert.equal(changeLine("Charlie Parkway", odd), null);
  for (const odd of [null, undefined, "", 4]) assert.equal(changeLine(odd, first), null);
});

test("the trains after the next one are rows with their own state, and only a few of them", () => {
  assert.deepEqual(laterTrains("Charlie Parkway", [first, late]), [{ time: "08:47", where: "Platform 2", change: "Change at Charlie Parkway: 09:20 to 09:31 (11 min)", state: "Expected 08:52", late: true }]);
  assert.deepEqual(laterTrains(null, [first]), []);
  assert.equal(laterTrains(null, Array(9).fill({ ...first, platform: null })).length, mostLater);
  assert.equal(laterTrains(null, [first, { ...first, platform: null }])[0].where, "No platform yet");
  assert.deepEqual([{ ...first, cancelled: true }, { ...first, expected: "Delayed" }].map(trainStateText), [{ text: "Cancelled", late: true }, { text: "Delayed", late: true }]);
});

test("Travel's views follow their switches: no control with only the trains on, and Plan only with the train explorer's", async () => {
  const only = await openPage({ features: { trains: true }, replies: pageReplies() });
  await only.open("travel");
  assert.deepEqual(segments(only), []);
  assert.equal(only.shown("train-card"), true);
  for (const [features, names] of /** @type {[Record<string, boolean>, string[]][]} */ ([
    [{ trains: true, stationBoards: true }, ["Now", "Boards"]],
    [{ trains: true, commute: true }, ["Now", "Stats"]],
    [{ trains: true, trainExplorer: true }, ["Now", "Plan"]],
    [{ trains: true, stationBoards: true, trainExplorer: true, trainJourneys: true, leavePlan: true, commute: true }, ["Now", "Boards", "Plan", "Stats"]],
  ])) {
    const page = await openPage({ features, replies: pageReplies() });
    await page.open("travel");
    assert.deepEqual(segments(page), names);
    assert.deepEqual(page.byId("segments-travel").children.map((/** @type {any} */ one) => one.getAttribute("aria-pressed")), names.map((name) => String(name === "Now")));
  }
});

test("choosing a view shows its cards and no others, asks for them, and takes its place in the phone's history so back still goes up", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  await page.open("travel");
  assert.equal(page.asked("/api/commute"), 0);
  assert.equal(page.asked("/api/stations"), 0);
  const steps = page.view.history.length;
  await page.open("travel/stats");
  assert.deepEqual(["train-card", "board-card", "txc-card", "commute-card"].map(page.shown), [false, false, false, true]);
  assert.equal(page.asked("/api/commute"), 1);
  assert.equal(page.view.location.hash, "#travel/stats");
  assert.equal(page.view.history.length, steps);
  await page.back();
  assert.equal(page.shown("page-home"), true);
  const linked = await openPage({ features: featuresOf("all"), replies: pageReplies(), hash: "#travel/boards" });
  assert.equal(linked.shown("board-card"), true);
  assert.equal(linked.asked("/api/trains"), 0, "the next train isn't asked for while the boards show");
});

test("on a day at home the next train's card and its view go, and Travel goes with them when there's nothing else in it", async () => {
  const replies = { ...pageReplies(), "/api/office-days": { days: ["tue"], today: { day: "2026-12-14", weekday: "mon", office: false, oneOff: false }, tomorrow: { day: "2026-12-15", weekday: "tue", office: true, oneOff: false }, next: { day: "2026-12-15", weekday: "tue" } } };
  const page = await openPage({ features: { trains: true, commute: true }, replies });
  await page.open("travel");
  await page.settle();
  assert.deepEqual([page.shown("train-card"), page.shown("commute-card")], [false, true]);
  const alone = await openPage({ features: { trains: true }, replies });
  assert.equal(alone.page.querySelector('[data-page="travel"]'), null);
  await alone.pass(5);
  assert.equal(alone.shown("page-home"), true);
});

test("Now shows the next train with its change, and the ones after it as rows; a hub it can't read says so and leaves no old train behind", async () => {
  const page = await openPage({ features: { trains: true }, replies: { ...pageReplies(), "/api/trains": journeys } });
  await page.open("travel");
  assert.deepEqual(["train-time", "train-to", "train-state", "train-change"].map(page.text), ["08:31", "To Bravo Junction, platform 2", "On time", "Change at Charlie Parkway: 09:02 to 09:10, platform 4 (8 min)"]);
  assert.equal(page.text("train-later-list"), "08:47Platform 2Change at Charlie Parkway: 09:20 to 09:31 (11 min)Expected 08:52");
  page.replies["/api/trains"] = { ...journeys, journeys: [late] };
  await page.pass(121_000);
  assert.equal(page.shown("train-later"), false);
  assert.equal(page.byId("train-state").classList.contains("late"), true);
  page.replies["/api/trains"] = journeys;
  await page.pass(121_000);
  assert.equal(page.shown("train-later"), true);
  page.replies["/api/trains"] = offline;
  await page.pass(121_000);
  assert.equal(page.text("train-to"), "Couldn't reach the API.");
  assert.deepEqual([page.text("train-state"), page.shown("train-change"), page.shown("train-later")], ["", false, false]);
  page.replies["/api/trains"] = journeys;
  await page.pass(31_000);
  assert.equal(page.text("train-time"), "08:31", "one that failed is asked for again at the next refresh");
});

test("the stations dropdown lists exactly the hub's saved names, picking one asks for its board, and the button says which is showing", async () => {
  const page = await openPage({ features: { stationBoards: true }, replies: pageReplies() });
  await page.open("travel");
  assert.equal(page.text("board-names"), "Your stations");
  await page.click("board-names");
  const options = () => page.byId("pick-options").children;
  assert.deepEqual(options().map((/** @type {any} */ one) => one.textContent), ["home", "work"]);
  assert.equal(page.byId("pick-sheet").open, true);
  await page.click(options()[1]);
  assert.equal(page.byId("pick-sheet").open, false);
  assert.equal(page.asks.filter((one) => one.path === "/api/stations/board?station=work").length, 1);
  assert.equal(page.text("board-names"), "work");
  await page.pass(5);
  await page.click("board-names");
  assert.deepEqual(options().map((/** @type {any} */ one) => one.getAttribute("aria-pressed")), ["false", "true"]);
  const none = await openPage({ features: { stationBoards: true }, replies: { ...pageReplies(), "/api/stations": { names: [], station: null } } });
  await none.open("travel");
  assert.equal(none.shown("board-names"), false);
  assert.equal(none.shown("board-search"), true);
});

test("any other station is typed in a sheet, which stays open with the reason when what's typed can't be a station", async () => {
  const page = await openPage({ features: { stationBoards: true }, replies: pageReplies() });
  await page.open("travel");
  await page.click("board-search");
  page.byId("board-form").requestSubmit();
  await page.settle();
  assert.equal(page.byId("board-sheet").open, true);
  assert.match(page.text("board-form-status"), /three-letter code/);
  assert.equal(page.asked("/api/stations/board"), 0);
  page.byId("board-station").value = "ggg";
  page.byId("board-form").requestSubmit();
  await page.settle();
  assert.equal(page.byId("board-sheet").open, false);
  assert.equal(page.asks.some((one) => one.path === "/api/stations/board?station=ggg"), true);
  assert.equal(page.text("board-names"), "Another station");
  page.replies["/api/stations/board"] = () => replied(400, { error: "That isn't a station" });
  await page.pass(5);
  await page.click("board-search");
  page.byId("board-form").requestSubmit();
  await page.settle();
  assert.equal(page.text("board-status"), "That isn't a station");
});

test("a board shows five trains and See all with the count, then all of them, and its notices fold under how many there are", async () => {
  const base = /** @type {any} */ (pageReplies()["/api/stations/board"]);
  const board = { ...base, departures: Array.from({ length: 9 }, (_, at) => ({ ...base.departures[0], due: `09:0${at}` })), buses: 0, messages: ["Buses replace trains on Sunday."] };
  const page = await openPage({ features: { stationBoards: true }, replies: { ...pageReplies(), "/api/stations/board": board } });
  await page.open("travel");
  const pick = async () => {
    await page.click("board-names");
    await page.click(page.byId("pick-options").children[0]);
    await page.pass(5);
  };
  await pick();
  const rows = () => page.byId("board-lines").children.length;
  assert.deepEqual([rows(), page.text("board-all")], [5, "See all 9 departures"]);
  await page.click("board-all");
  assert.deepEqual([rows(), page.text("board-all"), page.byId("board-all").getAttribute("aria-expanded")], [9, "Show fewer", "true"]);
  await pick();
  assert.equal(rows(), 5, "another board starts short again");
  assert.deepEqual([page.text("board-notices-count"), page.text("board-notices-first"), page.byId("board-notices").open], ["1 notice", "Buses replace trains on Sunday.", false]);
  page.replies["/api/stations/board"] = { ...board, departures: board.departures.slice(0, 5), messages: [] };
  await pick();
  assert.deepEqual([page.shown("board-all"), page.shown("board-notices")], [false, false]);
});

test("a sheet closes on back, on its close button, on a tap above it and on a swipe down, gives the focus back to what opened it, and never leaves a step behind in the history", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  await page.open("travel/boards");
  const sheet = page.byId("pick-sheet");
  const top = sheet.querySelector(".sheet-top");
  sheet.box = { left: 0, top: 400, width: 390, height: 400 };
  const at = page.view.history.at;
  const asked = page.asks.length;
  /** @type {Record<string, () => unknown>} */
  const ways = {
    back: () => page.back(),
    button: () => page.click(sheet.querySelector(".sheet-close")),
    above: () => sheet.dispatchEvent(pageEvent("click", { clientY: 120 })),
    swipe: () => (top.dispatchEvent(pageEvent("pointerdown", { clientY: 410 })), top.dispatchEvent(pageEvent("pointerup", { clientY: 520 }))),
    "the phone's own": () => sheet.close(),
  };
  for (const [way, close] of Object.entries(ways)) {
    await page.click("board-names");
    assert.equal(sheet.open, true, way);
    assert.equal(page.view.history.at, at + 1);
    await close();
    await page.pass(5);
    assert.equal(sheet.open, false, way);
    assert.equal(page.page.activeElement, page.byId("board-names"), way);
    assert.equal(page.view.history.at, at, way);
    assert.equal(page.shown("board-card"), true, way);
    assert.equal(page.view.location.hash, "#travel/boards");
  }
  assert.equal(page.asks.length, asked, "closing one isn't opening the page again");
  await page.click("board-names");
  sheet.dispatchEvent(pageEvent("click", { clientY: 600 }));
  top.dispatchEvent(pageEvent("pointerdown", { clientY: 410 }));
  top.dispatchEvent(pageEvent("pointerup", { clientY: 430 }));
  await page.pass(5);
  assert.equal(sheet.open, true, "a tap inside it, or a short drag, leaves it open");
  await page.back();
  await page.back();
  assert.equal(page.shown("page-home"), true);
});

test("forward never opens a closed sheet's empty step, a reload with one open lands on the page under it, and a lost login closes it", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  await page.open("travel/boards");
  const at = page.view.history.at;
  await page.click("board-names");
  await page.back();
  page.view.history.go(1);
  await page.pass(20, 2);
  assert.deepEqual([page.view.history.at, page.byId("pick-sheet").open, page.shown("board-card")], [at, false, true]);
  await page.back();
  assert.equal(page.shown("page-home"), true);
  await page.open("travel/boards");
  await page.click("board-names");
  page.replies["/api/talk/status"] = () => replied(401, {});
  await page.pass(31_000);
  assert.equal(page.shown("dashboard"), false);
  assert.equal(page.byId("pick-sheet").open, false, "a sheet left open would stop the login box being tapped");
  const again = await openPage({ features: featuresOf("all"), replies: pageReplies(), history: [{ state: { level: 0 }, hash: "" }, { state: { level: 1 }, hash: "#travel/boards" }, { state: { level: 2, over: true }, hash: "#travel/boards" }] });
  await again.pass(20, 2);
  assert.deepEqual([again.view.history.at, again.shown("board-card")], [1, true]);
  await again.back();
  assert.equal(again.shown("page-home"), true);
});

test("the places for leaving early are asked for when Plan opens, not as the app does", async () => {
  const page = await openPage({ features: { trains: true, leavePlan: true }, replies: { ...pageReplies(), "/api/leave-plan": { places: [{ name: "the office", stop: "Alpha", walk: 5 }], chosen: [] } } });
  assert.equal(page.asked("/api/leave-plan"), 0);
  await page.open("travel/plan");
  assert.equal(page.asked("/api/leave-plan"), 1);
  assert.deepEqual(page.byId("lpl-place").children.map((/** @type {any} */ one) => one.value), ["the office"]);
});
