import assert from "node:assert/strict";
import { createServer } from "node:http";
import { test } from "node:test";
import { actionsEnv, allowedHubTools, hubMapTools, hubReadTools, hubServerFor, hubWallToolsFor, isHubAction, needsHubYes } from "./hub-tools.js";
import { factsWiring, liveFacts, type FactsConfig } from "./live-facts.js";
import { mapMarksFact, mapMarksOn } from "./map-marks.js";

async function standIn(status: number): Promise<{ url: string; asked: string[]; close: () => void }> {
  const asked: string[] = [];
  const server = createServer((request, response) => {
    asked.push(`${request.method} ${request.url} ${request.headers.authorization ?? ""}`);
    response.writeHead(status, { "content-type": "application/json" });
    response.end(JSON.stringify(status === 200 ? { showing: false, by: null, title: null, marks: 0, leftSeconds: 0 } : { error: "off" }));
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const address = server.address() as { port: number };
  return { url: `http://127.0.0.1:${address.port}`, asked, close: () => {
    server.closeAllConnections();
    server.close();
  } };
}

test("the map's tools come only with the wall's pages and the hub's map marks, the server is told MCP_MAP_MARKS only then, and neither needs a yes or is an action", () => {
  const paged = { ...hubServerFor("t"), wallPages: true };
  const marked = { ...paged, mapMarks: true };
  assert.deepEqual(hubMapTools, ["show_on_map", "clear_map"]);
  assert.deepEqual(actionsEnv(marked), { MCP_ACTIONS: "off", MCP_WALL_PAGES: "on", MCP_MAP_MARKS: "on" });
  assert.deepEqual(actionsEnv(paged), { MCP_ACTIONS: "off", MCP_WALL_PAGES: "on" });
  assert.deepEqual(actionsEnv({ ...hubServerFor("t"), mapMarks: true }), { MCP_ACTIONS: "off" }, "nothing without the wall's pages");
  assert.deepEqual(allowedHubTools(marked), [...hubReadTools, "open_wall_page", "show_library_title", "show_station_board", "show_train_run", "show_journeys", "show_train_lines", "show_on_map", "clear_map"]);
  assert.deepEqual(allowedHubTools({ ...hubServerFor("t"), mapMarks: true }), hubReadTools);
  assert.deepEqual(hubWallToolsFor({ wallPages: true, mapMarks: false }), ["open_wall_page", "show_library_title", "show_station_board", "show_train_run", "show_journeys", "show_train_lines"]);
  for (const tool of hubMapTools) {
    assert.equal(isHubAction(tool), false, tool);
    assert.equal(needsHubYes({ musicYes: "all" }, tool), false, tool);
  }
});

test("at start he asks the hub once whether map marks are on, with the hub's token, and takes anything but a 200 or a failure to reach it as off", async () => {
  const on = await standIn(200);
  const off = await standIn(404);
  try {
    assert.equal(await mapMarksOn("hub-token", AbortSignal.timeout(2_000), on.url), true);
    assert.deepEqual(on.asked, ["GET /wall/map/marks Bearer hub-token"]);
    assert.equal(await mapMarksOn("hub-token", AbortSignal.timeout(2_000), off.url), false);
  } finally {
    on.close();
    off.close();
  }
  assert.equal(await mapMarksOn("hub-token", AbortSignal.timeout(2_000), "http://127.0.0.1:9"), false);
});

test("his live fact names the tools, says his own places go by name only with the places switch, and never asks him for their positions", () => {
  const withPlaces = mapMarksFact("places");
  assert.match(withPlaces, /show_on_map/);
  assert.match(withPlaces, /clear_map/);
  assert.match(withPlaces, /only by the names get_places gives/);
  assert.match(withPlaces, /never give a position for one of them/);
  const without = mapMarksFact("public");
  assert.match(without, /His own places can't go on it/);
  assert.doesNotMatch(without, /get_places/);
  for (const fact of [withPlaces, without]) assert.match(fact, /Neither needs his yes/);
});

test("the fact is given only with JARVIS_WALL_PAGES=on and the tool handed to him, and never in a guest chat", () => {
  const config = { ears: "wake", followUp: 6, hubActions: true, hubToken: "a-token", trainAlerts: false, web: "off", brainQuestions: false, clock: true, modes: false, guest: true, reminders: false, morning: false, voices: false, otherVoices: "answer", musicYes: "changes", phone: false, wall: true, wallBrain: false, projector: false, wallPages: "on" } as unknown as FactsConfig;
  const atHub = { reminders: true, spotify: true, talk: true, wall: true, modes: true, trainAlerts: true, projector: true };
  const facts = (more: { guest?: boolean; wallPages?: "on" | "words"; marks?: "places" | "public" }) => liveFacts(factsWiring({ ...config, wallPages: more.wallPages ?? "on" }, { voice: "off", guest: more.guest ?? false, hubOn: true, atHub, wallPageIds: ["server", "map"], ...(more.marks === undefined ? {} : { mapMarks: more.marks }) }).input);
  assert.ok(facts({ marks: "places" }).includes(mapMarksFact("places")));
  assert.ok(facts({ marks: "public" }).includes(mapMarksFact("public")));
  assert.ok(!facts({}).includes("show_on_map"));
  assert.ok(!facts({ marks: "places", guest: true }).includes("show_on_map"));
  assert.ok(!facts({ marks: "places", wallPages: "words" }).includes("show_on_map"));
});
