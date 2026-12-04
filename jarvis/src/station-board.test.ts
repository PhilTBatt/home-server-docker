import assert from "node:assert/strict";
import { test } from "node:test";
import { hubReadTools, hubWallTools } from "./hub-tools.js";
import { liveFacts, type FactsInput } from "./live-facts.js";
import { departuresPageId, stationBoardFact } from "./station-board.js";

const all: FactsInput = { voice: "kokoro", ears: "wake", followUp: 6, hubTools: true, hubActions: true, codeWordsReachHub: true, trainAlerts: true, brainQuestions: true, clock: false, web: "off" };

test("his live facts tell him to show a station's board with show_station_board only while he may open pages and the hub lists the departures page", () => {
  const listed = ["server", departuresPageId];
  assert.match(stationBoardFact({ wallPages: "on", hubTools: true }, listed) ?? "", /show_station_board/);
  assert.equal(stationBoardFact({ wallPages: "words", hubTools: true }, listed), null);
  assert.equal(stationBoardFact({ wallPages: "off", hubTools: true }, listed), null);
  assert.equal(stationBoardFact({ wallPages: "on", hubTools: false }, listed), null);
  assert.equal(stationBoardFact({ wallPages: "on", hubTools: true }, ["server"]), null, "with STATION_BOARDS off the hub doesn't list the page, so nothing is said");
  const facts = liveFacts({ ...all, wallPages: "on", wallPageIds: listed });
  assert.match(facts, /get_station_board reads any station's board without showing it/);
  assert.match(facts, /if that isn't the station he meant, say so/);
  assert.ok(!liveFacts({ ...all, wallPages: "on", wallPageIds: ["server"] }).includes("station_board"), "with it off his instructions are as before");
});

test("get_station_board is one of his read tools and show_station_board one of his wall tools, which need no yes", () => {
  assert.ok(hubReadTools.includes("get_station_board"));
  assert.ok(hubWallTools.includes("show_station_board"));
  assert.ok(!hubReadTools.includes("show_station_board"));
});
