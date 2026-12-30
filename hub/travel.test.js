// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { knownStation } from "./board-card.js";
import { featuresOf, pageReplies } from "./page-replies.js";
import { offline, openPage, replied } from "./page-rig.js";
import { pageEvent } from "./page-dom.js";
import { changeLine, laterTrains, mostLater, trainStateText, trainTile, withBuses } from "./train-rows.js";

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

test("choosing a view shows its cards and no others, asks for them, and takes its place in the phone's history so it leaves no step of Back", async () => {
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
  assert.equal(page.view.history.at, 0, "no steps of Back are left over");
  const linked = await openPage({ features: featuresOf("all"), replies: pageReplies(), hash: "#travel/boards" });
  assert.equal(linked.shown("board-card"), true);
  assert.equal(linked.asked("/api/trains"), 0, "the next train isn't asked for while the boards show");
});

test("on a day at home the next train's card and its view go, and so does every tile that opens it", async () => {
  const replies = { ...pageReplies(), "/api/office-days": { days: ["tue"], today: { day: "2026-12-14", weekday: "mon", office: false, oneOff: false }, tomorrow: { day: "2026-12-15", weekday: "tue", office: true, oneOff: false }, next: { day: "2026-12-15", weekday: "tue" } } };
  const page = await openPage({ features: { trains: true, commute: true }, replies });
  await page.open("travel");
  await page.settle();
  assert.deepEqual([page.shown("train-card"), page.shown("commute-card")], [false, true]);
  const alone = await openPage({ features: { trains: true }, replies });
  assert.deepEqual(alone.page.querySelectorAll('.tab [data-page="travel"]').filter((/** @type {any} */ one) => !one.hidden).length, 0);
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
  assert.equal(page.text("board-names"), "home");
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

test("Boards opens on the first station's board, once, and with none to open on, or guests here, it says how to see one", async () => {
  const boards = (/** @type {Page} */ page) => page.asks.map((one) => one.path).filter((path) => path.startsWith("/api/stations/board"));
  const page = await openPage({ features: { stationBoards: true, modes: true }, replies: pageReplies() });
  await page.open("travel");
  assert.deepEqual([boards(page), page.shown("board-shown"), page.text("board-names"), page.text("board-status")], [["/api/stations/board?station=AAA"], true, "home", ""]);
  await page.pass(30 * 60_000, 60_000);
  await page.click("tab-button-home");
  await page.open("travel");
  assert.equal(boards(page).length, 1, "left open, or come back to, it never asks again by itself");
  page.replies["/api/mode"] = { ...pageReplies()["/api/mode"], mode: "guest" };
  await page.pass(11_000, 1_000);
  assert.deepEqual([boards(page).length, page.shown("board-shown"), page.text("board-names"), page.text("board-status")], [1, false, "Your stations", "Pick one of your stations, or press the magnifying glass for any other."], "one that opened by itself goes as guests come");
  page.replies["/api/mode"] = pageReplies()["/api/mode"];
  await page.pass(11_000, 1_000);
  assert.deepEqual([boards(page).length, page.shown("board-shown")], [2, true], "and is back once they've gone");
  const none = { names: [], favourites: { chosen: false, most: 4, list: [] } };
  const empty = await openPage({ features: { stationBoards: true }, replies: { ...pageReplies(), "/api/stations": none } });
  await empty.open("travel");
  assert.deepEqual([boards(empty), empty.shown("board-shown"), empty.shown("board-keep"), empty.text("board-status")], [[], false, false, "Press the magnifying glass and type a station to see its trains."]);
  const guests = await openPage({ features: { stationBoards: true, modes: true }, replies: { ...pageReplies(), "/api/mode": { ...pageReplies()["/api/mode"], mode: "guest" } } });
  await guests.open("travel");
  assert.deepEqual([boards(guests), guests.text("board-names"), guests.text("board-status")], [[], "Your stations", "Pick one of your stations, or press the magnifying glass for any other."]);
  const down = await openPage({ features: { stationBoards: true }, replies: { ...pageReplies(), "/api/stations/board": () => replied(502, { error: "National Rail didn't answer" }) } });
  await down.open("travel");
  assert.equal(down.text("board-status"), "National Rail didn't answer");
});

test("the last station asked for is the one that shows, however late an earlier one's board lands", async () => {
  const board = /** @type {any} */ (pageReplies()["/api/stations/board"]);
  /** @type {Map<string, (reply: unknown) => void>} */
  const waiting = new Map();
  const page = await openPage({ features: { stationBoards: true }, replies: { ...pageReplies(), "/api/stations/board": (/** @type {{ path: string }} */ ask) => new Promise((done) => waiting.set(ask.path.split("=")[1], done)) } });
  await page.open("travel");
  await page.click("board-names");
  await page.click(page.byId("pick-options").children[1]);
  assert.deepEqual([...waiting.keys()], ["AAA", "work"], "a tap while the first is still on its way isn't lost");
  waiting.get("work")?.({ ...board, station: "BBB", name: "Beta Town" });
  await page.settle();
  waiting.get("AAA")?.({ ...board, station: "AAA", name: "Alpha" });
  await page.settle();
  assert.deepEqual([page.text("board-title"), page.text("board-names"), page.text("board-status")], ["Beta Town", "work", ""]);
});

test("any other station is typed in a sheet, which stays open with the reason when what's typed can't be a station", async () => {
  const page = await openPage({ features: { stationBoards: true }, replies: pageReplies() });
  await page.open("travel");
  await page.click("board-search");
  page.byId("board-form").requestSubmit();
  await page.settle();
  assert.equal(page.byId("board-sheet").open, true);
  assert.match(page.text("board-form-status"), /three-letter code/);
  assert.equal(page.asked("/api/stations/board"), 1, "only the board it opened with");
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
  assert.deepEqual([page.byId("board-sheet").open, page.text("board-form-status"), page.text("board-status"), page.shown("board-shown")], [true, "That isn't a station", "", true], "the reason's in the sheet, and the board behind it stays");
  page.replies["/api/stations/board"] = offline;
  page.byId("board-form").requestSubmit();
  await page.settle();
  assert.deepEqual([page.byId("board-sheet").open, page.text("board-form-status"), page.text("board-status")], [true, "The hub didn't answer.", ""]);
  /** @type {(reply: unknown) => void} */
  let answer = () => {};
  page.replies["/api/stations/board"] = () => new Promise((done) => (answer = done));
  page.byId("board-form").requestSubmit();
  await page.settle();
  assert.deepEqual([page.byId("board-sheet").open, page.text("board-form-status")], [true, "Asking National Rail..."]);
  page.byId("board-sheet").close();
  answer(replied(400, { error: "That isn't a station" }));
  await page.settle();
  assert.equal(page.text("board-status"), "That isn't a station", "with the sheet shut by hand it's said on the page");
});

test("a first board that couldn't be read keeps its Try again once the sheet's shut", async () => {
  const page = await openPage({ features: { stationBoards: true }, replies: { ...pageReplies(), "/api/stations/board": offline } });
  await page.open("travel/boards");
  await page.click("board-search");
  page.byId("board-station").value = "GGG";
  page.byId("board-form").requestSubmit();
  await page.settle();
  page.byId("board-sheet").close();
  assert.equal(page.text("board-status"), "The hub didn't answer.");
  await page.pass(61_000, 1_000);
  assert.ok(page.asks.filter((one) => one.path === "/api/stations/board?station=GGG").length > 1, "it's asked for again");
});

test("a station's full name that the sheet lists, or the board shows, is asked for by its code, and one of his own names still comes first", async () => {
  const listed = [{ crs: "AAA", name: "Alpha" }, { crs: "BBB", name: "Beta Town" }];
  assert.deepEqual(["beta town", "Alpha", "ggg", "Nowhere"].map((typed) => knownStation(typed, ["home"], listed)), ["BBB", "AAA", "ggg", "Nowhere"]);
  assert.equal(knownStation("alpha", ["Alpha"], [{ crs: "CCC", name: "Alpha" }]), "alpha");
  const page = await openPage({ features: { stationBoards: true }, replies: pageReplies() });
  await page.open("travel/boards");
  const typed = async (/** @type {string} */ name) => {
    await page.click("board-search");
    page.byId("board-station").value = name;
    page.byId("board-form").requestSubmit();
    await page.settle();
    return page.asks.filter((one) => one.path.startsWith("/api/stations/board")).at(-1)?.path;
  };
  assert.equal(await typed("Beta Town"), "/api/stations/board?station=BBB");
  assert.equal(page.byId("board-sheet").open, false);
  assert.equal(await typed("gamma"), "/api/stations/board?station=GGG");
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
  assert.deepEqual([sheet.open, page.view.history.at], [false, 0]);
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

test("Stats says when its list is only the last five of the month's journeys, and not when it's all of them", async () => {
  const good = pageReplies();
  const [one] = good["/api/commute"].journeys;
  const many = (/** @type {number} */ count) => ({ ...good, "/api/commute": { ...good["/api/commute"], journeys: Array.from({ length: count }, () => one) } });
  for (const [count, said] of /** @type {const} */ ([[7, true], [5, false]])) {
    const page = await openPage({ features: { trains: true, commute: true }, replies: many(count), hash: "#travel/stats" });
    await page.settle();
    assert.deepEqual([page.byId("commute-list").children.length, page.text("commute-note").startsWith(`The list is the last 5 of ${count} journeys. Most reliable`)], [5, said], String(count));
  }
});

test("a board, a favourite, a train or a journey for the wall that the hub never answers comes to an end and says so", async () => {
  const hung = (/** @type {unknown} */ _ask, /** @type {AbortSignal | undefined} */ signal) => new Promise((_, fail) => signal?.addEventListener("abort", () => fail(signal.reason)));
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "/api/stations/board": hung, "/api/train-explorer/journeys": hung, "POST /api/train-explorer/journeys/show": hung, "POST /api/train-explorer/show": hung, "POST /api/train-lines/show": hung, "POST /api/stations/show": hung } });
  await page.open("travel/boards");
  await page.pass(61_000, 5_000);
  assert.equal(page.text("board-status"), "The hub didn't answer.");
  page.replies["/api/stations/board"] = pageReplies()["/api/stations/board"];
  page.byId("board-station").value = "ggg";
  page.byId("board-go").click();
  await page.settle();
  page.replies["PUT /api/stations/favourites"] = hung;
  page.replies["/api/stations"] = hung;
  await page.click("board-star");
  assert.deepEqual([page.text("board-keep-status"), page.byId("board-star").disabled], ["Saving...", true]);
  await page.pass(122_000, 5_000);
  assert.deepEqual([page.text("board-keep-status"), page.byId("board-star").disabled], ["The hub didn't answer, so it may not have been changed.", false]);
  await page.click("board-wall");
  assert.equal(page.text("board-keep-status"), "Asking the wall...");
  await page.pass(61_000, 5_000);
  assert.equal(page.text("board-keep-status"), "The hub didn't answer, so it may not be on the wall.");
  page.byId("jny-from").value = "Alpha Central";
  page.byId("jny-to").value = "Golf Lane";
  page.byId("jny-time").value = "08:00";
  page.byId("jny-form").requestSubmit();
  await page.pass(61_000, 5_000);
  assert.equal(page.text("jny-status"), "The hub didn't answer.");
  for (const button of ["jny-wall", "jny-diagram"]) {
    await page.click(button);
    assert.equal(page.text("jny-status"), "Asking the wall...", button);
    await page.pass(61_000, 5_000);
    assert.equal(page.text("jny-status"), "The hub didn't answer.", button);
  }
  page.byId("txc-from").value = "Alpha";
  page.byId("txc-at").value = "08:33";
  await page.click("txc-wall");
  await page.pass(61_000, 5_000);
  assert.equal(page.text("txc-status"), "The hub didn't answer.");
});

test("your stations that never come are given up on, so they can be asked for again", async () => {
  const hung = (/** @type {unknown} */ _ask, /** @type {AbortSignal | undefined} */ signal) => new Promise((_, fail) => signal?.addEventListener("abort", () => fail(signal.reason)));
  const page = await openPage({ features: { stationBoards: true }, replies: { ...pageReplies(), "/api/stations": hung } });
  await page.open("travel");
  await page.pass(61_000, 5_000);
  assert.equal(page.text("board-status"), "Couldn't reach the API.");
});

test("an older ask that's lost says nothing over the newer one's answer: a board, a plan, a train and a journey", async () => {
  const plan = /** @type {any} */ ({ places: [{ name: "Work", stop: "Alpha", walk: 4 }], chosen: [] });
  /** @type {((reply: unknown) => void)[]} */
  const waiting = [];
  const wait = () => new Promise((done) => waiting.push(done));
  const page = await openPage({ features: { ...featuresOf("all") }, replies: { ...pageReplies(), "/api/leave-plan": plan, "/api/leave-plan/when": wait, "/api/train-explorer/run": wait, "/api/train-explorer/journeys": wait } });
  await page.open("travel/plan");
  page.byId("lpl-place").value = "Work";
  page.byId("txc-from").value = "Alpha";
  page.byId("txc-at").value = "08:33";
  page.byId("jny-from").value = "Alpha Central";
  page.byId("jny-to").value = "Golf Lane";
  page.byId("jny-time").value = "08:00";
  for (const [form, line] of [["lpl-form", "lpl-status"], ["txc-form", "txc-status"], ["jny-form", "jny-status"]]) {
    waiting.length = 0;
    page.byId(form).requestSubmit();
    await page.settle();
    page.byId(form).requestSubmit();
    await page.settle();
    const working = page.text(line);
    waiting[0](offline);
    await page.settle();
    assert.equal(page.text(line), working, `${form}: the newer one's still being worked out`);
  }
  await page.open("travel/boards");
  page.replies["/api/stations/board"] = wait;
  waiting.length = 0;
  for (const name of [0, 1]) {
    await page.click("board-names");
    await page.click(page.byId("pick-options").children[name]);
  }
  const asking = page.text("board-status");
  waiting[0](offline);
  await page.settle();
  assert.equal(page.text("board-status"), asking);
});

test("a replacement bus says so on the card, its tile, the rows after it and at the change, and never has a platform", async () => {
  const bus = { ...first, bus: true, platform: "2" };
  assert.equal(changeLine("Charlie Parkway", { ...first, best: { ...first.best, bus: true } }), "Change at Charlie Parkway: 09:02 to 09:10, replacement bus (8 min)");
  assert.equal(laterTrains(null, [first, { ...bus, platform: null }])[0].where, "Replacement bus");
  assert.deepEqual(trainTile({ to: "Bravo Junction", via: null, legs: [bus], leave: null }, Date.now())[2], { is: "pill", text: "Replacement bus \u00b7 on time", late: false });
  const page = await openPage({ features: { trains: true }, replies: { ...pageReplies(), "/api/trains": { ...journeys, journeys: [bus, late] } } });
  await page.open("travel");
  assert.equal(page.text("train-to"), "To Bravo Junction, by replacement bus");
});

test("on a line with no change the board's buses are among its trains in the order they leave, over midnight too", async () => {
  const departure = (/** @type {string} */ due, more = {}) => ({ due, expected: "On time", cancelled: false, platform: "2", ...more });
  assert.deepEqual(withBuses([departure("23:50"), departure("00:20")], [departure("00:05", { bus: true })]).map((/** @type {any} */ one) => one.due), ["23:50", "00:05", "00:20"]);
  assert.deepEqual(withBuses([departure("08:31")], undefined).length, 1);
  const page = await openPage({ features: { trains: true }, replies: { ...pageReplies(), "/api/trains": { from: "Alpha Central", to: "Bravo Junction", departures: [departure("08:47")], busDepartures: [departure("08:31", { platform: null, bus: true })], buses: 1, messages: [] } } });
  await page.open("travel");
  assert.deepEqual([page.text("train-time"), page.text("train-to")], ["08:31", "To Bravo Junction, by replacement bus"]);
});
