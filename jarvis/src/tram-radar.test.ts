import assert from "node:assert/strict";
import { test } from "node:test";
import { hubReadTools } from "./hub-tools.js";
import { liveFacts, type FactsInput } from "./live-facts.js";
import { tramRadarFact, mapPageId } from "./tram-radar.js";

const all: FactsInput = { voice: "kokoro", ears: "wake", followUp: 6, hubTools: true, hubActions: true, codeWordsReachHub: true, trainAlerts: true, brainQuestions: true, clock: false, web: "off" };

test("his live facts tell him to read get_tram_radar and say the places are estimated only while he has the hub's tools and the hub has its map", () => {
  assert.match(tramRadarFact({ hubTools: true }, ["server", mapPageId]) ?? "", /get_tram_radar/);
  assert.match(tramRadarFact({ hubTools: true }, [mapPageId]) ?? "", /estimated/);
  assert.equal(tramRadarFact({ hubTools: false }, [mapPageId]), null);
  assert.equal(tramRadarFact({ hubTools: true }, ["server"]), null, "with no map on the wall the hub doesn't list the map, so nothing is said");
  assert.match(liveFacts({ ...all, wallPages: "on", wallPageIds: ["server", mapPageId] }), /never a real position/);
  assert.ok(!liveFacts({ ...all, wallPages: "on", wallPageIds: ["server"] }).includes("tram_radar"), "with it off his instructions are as before");
});

test("get_tram_radar is one of his read tools, which need no yes", () => {
  assert.ok(hubReadTools.includes("get_tram_radar"));
});
