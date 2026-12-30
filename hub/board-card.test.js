// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { wiringProblems } from "./card-wiring.js";
import { boardError, codesFrom, favouritesFrom, isStationBoard, movedUp, namesFrom, phoneBoard, shortReason, starPressed, stationAsked, tabsNote } from "./board-card.js";
import { featuresOf, pageReplies } from "./page-replies.js";
import { offline, openPage, replied } from "./page-rig.js";

const fixture = {"station":"GGG","name":"Gamma","at":"2026-11-22T07:50:12.000Z","departures":[{"due":"08:14","expected":"On time","platform":"16","destination":"Delta","via":"via Epsilon","operator":"Made Up Rail","cancelled":false,"reason":null},{"due":"08:20","expected":"08:31","platform":null,"destination":"Zeta & Eta","via":null,"operator":null,"cancelled":false,"reason":"a fault"},{"due":"08:25","expected":"Cancelled","platform":null,"destination":"Theta","via":null,"operator":null,"cancelled":true,"reason":"a shortage of staff"},{"due":"08:30","expected":"On time","platform":"2","destination":null,"via":null,"operator":null,"cancelled":false,"reason":null}],"buses":2,"messages":["Disruption between Gamma & Delta."],"platforms":true};

test("the API's real answer to GET /stations/board is taken, and anything else is refused", () => {
  assert.ok(isStationBoard(fixture));
  for (const bad of [null, [], {}, { ...fixture, station: "ggg" }, { ...fixture, at: "soon" }, { ...fixture, departures: [{ ...fixture.departures[0], cancelled: "no" }] }, { ...fixture, messages: ["a", "b", "c", "d"] }, { ...fixture, name: "x".repeat(41) }, { ...fixture, departures: null }]) assert.equal(isStationBoard(bad), false, JSON.stringify(bad).slice(0, 60));
});

test("the phone's board is the station, when it was made, a line per train with its status and reason, and the notices", () => {
  if (!isStationBoard(fixture)) throw new Error("fixture");
  const board = phoneBoard(fixture);
  assert.equal(board.title, "Gamma");
  assert.equal(board.made, "Board at 07:50");
  assert.deepEqual(board.lines, [
    { time: "08:14", destination: "Delta via Epsilon", platform: "16", status: "On time", late: false, reason: "" },
    { time: "08:20", destination: "Zeta & Eta", platform: "", status: "Exp 08:31", late: true, reason: "a fault" },
    { time: "08:25", destination: "Theta", platform: "", status: "Cancelled", late: true, reason: "a shortage of staff" },
    { time: "08:30", destination: "See the station's board", platform: "2", status: "On time", late: false, reason: "" },
  ]);
  assert.deepEqual(board.notes, ["Disruption between Gamma & Delta.", "2 replacement buses on the board."]);
  assert.equal(board.empty, null);
  assert.equal(phoneBoard({ ...fixture, departures: [], buses: 1, messages: [] }).empty, "No trains in the next two hours.");
  assert.deepEqual(phoneBoard({ ...fixture, departures: [], buses: 1, messages: [] }).notes, ["1 replacement bus on the board."]);
});

test("a reason several trains share is said once with how many, one train's own stays on its row, and no train loses its lateness", () => {
  if (!isStationBoard(fixture)) throw new Error("fixture");
  const [, late] = fixture.departures;
  const fault = "This train has been delayed by a fault with the signals";
  const board = phoneBoard({ ...fixture, departures: [{ ...late, reason: fault }, { ...late, due: "08:40", expected: "08:52", reason: fault }, { ...late, due: "08:50", reason: "This train has been cancelled because of a shortage of staff", cancelled: true }] });
  assert.deepEqual(board.why, ["2 trains: A fault with the signals"]);
  assert.deepEqual(board.lines.map((line) => [line.status, line.reason]), [["Exp 08:31", ""], ["Exp 08:52", ""], ["Cancelled", "A shortage of staff"]]);
  assert.equal(shortReason(null), "");
  assert.equal(shortReason("trespassers on the line"), "trespassers on the line", "words it doesn't know are left as they came");
});

test("what's typed is a code or a plain name, checked as the hub checks it, and a refusal lists his names", () => {
  assert.equal(stationAsked("  ggg "), "ggg");
  assert.equal(stationAsked("Beta   Town"), "Beta Town");
  for (const bad of ["", "   ", "../x", "a?b", "1st", "x".repeat(61)]) assert.equal(stationAsked(bad), null, bad);
  assert.deepEqual(namesFrom({ names: [{ name: "Alpha", crs: "AAA" }, { name: "<b>", crs: "BBB" }, 5] }), ["Alpha"]);
  assert.deepEqual(namesFrom(null), []);
  assert.deepEqual(namesFrom({ names: ["Alpha", "Beta Town", "../x"] }), ["Alpha", "Beta Town"], "a refusal lists the names alone");
  assert.equal(boardError({ error: "That isn't a three-letter station code or one of the names in STATION_BOARD_NAMES", names: ["Alpha", "Beta Town"] }, 400), "That isn't a three-letter station code or one of your own names for a station. Your names: Alpha, Beta Town.");
  assert.equal(boardError({ error: "That isn't a three-letter station code or one of the names in STATION_BOARD_NAMES", names: [] }, 400), "That isn't a three-letter station code or one of your own names for a station");
  assert.equal(boardError({ error: "Couldn't get the departure board: the board replied 500" }, 502), "Couldn't get the departure board: the board replied 500");
  assert.equal(boardError(null, 502), "The hub answered 502.");
});

test("the card is on the phone page, shown only with stationBoards in the features, draws words only as text, and its board- classes clash with nothing", () => {
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  assert.match(html, /<section id="board-card" class="stack" aria-labelledby="board-heading" hidden>/);
  assert.match(html, /<link rel="stylesheet" href="board-card.css">/);
  const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.match(app, /showBoardCard\(features\.stationBoards === true, sheets, /);
  const js = readFileSync(new URL("./board-card.js", import.meta.url), "utf8");
  assert.doesNotMatch(js, /innerHTML|insertAdjacentHTML|outerHTML/);
  assert.match(js, /encodeURIComponent\(station\)/);
  assert.deepEqual(wiringProblems("board-card", "stationBoards", "loadBoardNames"), []);
  const others = ["style.css", "wall.css"].map((name) => readFileSync(new URL(`./${name}`, import.meta.url), "utf8")).join("\n");
  assert.doesNotMatch(others, /\.board-/);
  const css = readFileSync(new URL("./board-card.css", import.meta.url), "utf8");
  for (const name of [...css.matchAll(/\.([a-z][a-z0-9-]*)/g)].map((match) => match[1])) assert.match(name, /^board-/, name);
});

const two = { chosen: true, most: 4, list: [{ crs: "AAA", name: "Alpha" }, { crs: "BBB", name: "Beta Town" }] };

test("his favourites are taken only whole, and an older hub with none just has no star", () => {
  assert.deepEqual(favouritesFrom({ names: [], favourites: two }), two);
  for (const bad of [null, {}, { favourites: null }, { favourites: { ...two, list: [{ crs: "aaa", name: "x" }] } }, { favourites: { ...two, chosen: 1 } }, { favourites: { ...two, list: [{ crs: "AAA" }] } }]) assert.equal(favouritesFrom(bad), null, JSON.stringify(bad));
});

test("the star adds a station at the end or takes it off, and says four is the most on a fifth", () => {
  assert.deepEqual(starPressed(two, "GGG"), { stations: ["AAA", "BBB", "GGG"] });
  assert.deepEqual(starPressed(two, "AAA"), { stations: ["BBB"] });
  const four = { ...two, list: ["AAA", "BBB", "CCC", "DDD"].map((crs) => ({ crs, name: crs })) };
  const fifth = starPressed(four, "GGG");
  assert.ok("full" in fifth && fifth.full.startsWith("Four is the most"));
  assert.deepEqual(starPressed(four, "DDD"), { stations: ["AAA", "BBB", "CCC"] });
  assert.deepEqual(movedUp(two, "BBB"), ["BBB", "AAA"]);
  assert.deepEqual(movedUp(two, "AAA"), ["AAA", "BBB"]);
  assert.match(tabsNote({ ...two, chosen: false }), /own train's stations/);
  assert.match(tabsNote(/** @type {any} */ (favouritesFrom({ favourites: { ...two, chosen: false, damaged: true } }))), /^The hub's file of the stations you picked is damaged.*api\/data\/station-favourites\.json/);
  assert.match(tabsNote(four), /Four is the most/);
  assert.match(tabsNote({ chosen: false, most: 4, list: [] }), /None yet/);
});

test("on the phone: the star and the wall button sit under the board, a press saves the whole list, and the list is under the station box", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: {
    ...pageReplies(),
    "PUT /api/stations/favourites": (/** @type {{ body: any }} */ ask) => ({ favourites: { chosen: true, most: 4, list: ask.body.stations.map((/** @type {string} */ crs) => ({ crs, name: `Station ${crs}` })) } }),
    "POST /api/stations/show": { shown: "GGG", name: "Gamma", trains: 4, seconds: 120 },
  } });
  await page.open("travel/boards");
  page.byId("board-station").value = "ggg";
  page.byId("board-go").click();
  await page.settle();
  assert.ok(page.shown("board-star") && page.shown("board-wall"));
  assert.equal(page.text("board-star"), "☆ Keep as a tab on the wall");
  await page.click("board-star");
  assert.deepEqual(page.asks.filter((one) => one.method === "PUT").map((one) => one.body), [{ stations: ["AAA", "BBB", "GGG"] }]);
  assert.equal(page.text("board-star"), "★ A tab on the wall");
  assert.equal(page.byId("board-star").getAttribute("aria-pressed"), "true");
  await page.click("board-wall");
  assert.deepEqual(page.asks.filter((one) => one.path === "/api/stations/show").map((one) => one.body), [{ station: "GGG", by: "words" }]);
  assert.equal(page.text("board-keep-status"), "It's on the wall.");
  await page.click("board-search");
  const items = () => page.byId("board-tabs-list").querySelectorAll("li").map((/** @type {any} */ item) => item.textContent);
  assert.deepEqual(items(), ["Station AAARemove", "Station BBBUpRemove", "Station GGGUpRemove"]);
  await page.click(page.byId("board-tabs-list").querySelectorAll("button")[3]);
  assert.deepEqual(page.asks.filter((one) => one.method === "PUT").at(-1)?.body, { stations: ["AAA", "GGG", "BBB"] });
  page.replies["PUT /api/stations/favourites"] = replied(409, { error: "Four is the most" });
  await page.click(page.byId("board-tabs-list").querySelectorAll("button")[0]);
  assert.equal(page.text("board-tabs-status"), "Four is the most");
  assert.equal(items().length, 3);
  page.replies["PUT /api/stations/favourites"] = offline;
  await page.click(page.byId("board-tabs-list").querySelectorAll("button")[0]);
  assert.deepEqual([page.text("board-tabs-status"), items().length], ["The hub didn't answer. This is what it has now.", 2], "the answer can be lost after the hub's saved it, so it's asked what it has");
  page.replies["/api/stations"] = offline;
  await page.click(page.byId("board-tabs-list").querySelectorAll("button")[0]);
  assert.equal(page.text("board-tabs-status"), "The hub didn't answer, so it may not have been changed.");
});

test("a station's code is only taken with one of his names and in a code's shape, and the one shown is the one ticked, whether he typed its name or its code", async () => {
  assert.deepEqual([...codesFrom({ names: [{ name: "home", crs: "AAA" }, { name: "work", crs: "bb" }, { name: "a\u202eb", crs: "CCC" }] })], [["home", "AAA"]]);
  const board = pageReplies()["/api/stations/board"];
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "/api/stations/board": { ...board, station: "BBB", name: "Beta Town" } } });
  await page.open("travel/boards");
  page.byId("board-station").value = "bbb";
  page.byId("board-go").click();
  await page.settle();
  assert.equal(page.text("board-names"), "work");
  await page.click("board-names");
  assert.deepEqual(page.byId("pick-options").children.map((/** @type {any} */ one) => one.getAttribute("aria-pressed")), ["false", "true"]);
});
