// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { wiringProblems } from "./card-wiring.js";
import { boardError, isStationBoard, namesFrom, phoneBoard, stationAsked } from "./board-card.js";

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

test("what's typed is a code or a plain name, checked as the hub checks it, and a refusal lists his names", () => {
  assert.equal(stationAsked("  ggg "), "ggg");
  assert.equal(stationAsked("Beta   Town"), "Beta Town");
  for (const bad of ["", "   ", "../x", "a?b", "1st", "x".repeat(61)]) assert.equal(stationAsked(bad), null, bad);
  assert.deepEqual(namesFrom({ names: [{ name: "Alpha", crs: "AAA" }, { name: "<b>", crs: "BBB" }, 5] }), ["Alpha"]);
  assert.deepEqual(namesFrom(null), []);
  assert.deepEqual(namesFrom({ names: ["Alpha", "Beta Town", "../x"] }), ["Alpha", "Beta Town"], "a refusal lists the names alone");
  assert.equal(boardError({ error: "That isn't a three-letter station code or one of the names in STATION_BOARD_NAMES", names: ["Alpha", "Beta Town"] }, 400), "That isn't a three-letter station code or one of the names in STATION_BOARD_NAMES. Your names: Alpha, Beta Town.");
  assert.equal(boardError({ error: "Couldn't get the departure board: the board replied 500" }, 502), "Couldn't get the departure board: the board replied 500");
  assert.equal(boardError(null, 502), "The hub answered 502.");
});

test("the card is on the phone page, shown only with stationBoards in the features, draws words only as text, and its board- classes clash with nothing", () => {
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  assert.match(html, /<section id="board-card" class="stack" aria-labelledby="board-heading" hidden>/);
  assert.match(html, /<link rel="stylesheet" href="board-card.css">/);
  const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.match(app, /showBoardCard\(features\.stationBoards === true, sheets\);/);
  const js = readFileSync(new URL("./board-card.js", import.meta.url), "utf8");
  assert.doesNotMatch(js, /innerHTML|insertAdjacentHTML|outerHTML/);
  assert.match(js, /encodeURIComponent\(station\)/);
  assert.deepEqual(wiringProblems("board-card", "stationBoards", "loadBoardNames"), []);
  const others = ["style.css", "wall.css"].map((name) => readFileSync(new URL(`./${name}`, import.meta.url), "utf8")).join("\n");
  assert.doesNotMatch(others, /\.board-/);
  const css = readFileSync(new URL("./board-card.css", import.meta.url), "utf8");
  for (const name of [...css.matchAll(/\.([a-z][a-z0-9-]*)/g)].map((match) => match[1])) assert.match(name, /^board-/, name);
});
