import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { InMemoryTransport, LATEST_PROTOCOL_VERSION } from "@modelcontextprotocol/server";
import type { ApiGet } from "./api.js";
import { readConfig } from "./config.js";
import { featuresPath, featuresWaitMs, hiddenLine, hiddenTools, listedWhileOn, offFeatures, switchboardFeatures, toolFeatures, toolsHiddenBy, unreachableLine } from "./hide-off.js";
import { buildServer, type ServerOptions } from "./tools.js";

type Tool = { name: string; description?: string; inputSchema?: unknown; annotations?: unknown };
type Reply = { id: number; result?: { tools?: Tool[]; content?: Array<{ type: string; text: string }>; isError?: boolean }; error?: { message: string } };

const claudeCode: ServerOptions = { places: true, canvas: "on", pages: true };
const jarvisSide: ServerOptions = { wallPages: true, builtPages: true, pageSets: true, voiceMore: true, places: true, canvas: "jarvis", mapMarks: true, morning: true, doorClose: true };

async function served(options: ServerOptions, actions = true) {
  const calls: string[] = [];
  const get: ApiGet = async (path) => {
    calls.push(path);
    return path === "/lockdown" ? { locked: false } : { ok: true };
  };
  const [client, serverSide] = InMemoryTransport.createLinkedPair();
  const waiting = new Map<number, (reply: Reply) => void>();
  client.onmessage = (message) => waiting.get((message as Reply).id)?.(message as Reply);
  await buildServer(get, async () => ({ ok: true }), actions, get, async () => ({}), options).connect(serverSide);
  await client.start();
  let nextId = 1;
  const request = (method: string, params: Record<string, unknown> = {}) => {
    const id = nextId++;
    return new Promise<Reply>((resolve) => {
      waiting.set(id, resolve);
      void client.send({ jsonrpc: "2.0", id, method, params });
    });
  };
  await request("initialize", { protocolVersion: LATEST_PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: "test", version: "1.0.0" } });
  await client.send({ jsonrpc: "2.0", method: "notifications/initialized" });
  const tools = (await request("tools/list")).result?.tools ?? [];
  return { tools, names: tools.map((tool) => tool.name), calls, call: (name: string) => request("tools/call", { name, arguments: {} }) };
}

function answer(on: boolean): Record<string, boolean> {
  return { ...Object.fromEntries(switchboardFeatures.map((name) => [name, on])), ...(on ? Object.fromEntries(listedWhileOn.map((name) => [name, true])) : {}), alerts: on, talk: on };
}

const everyFeature = [...switchboardFeatures, ...listedWhileOn] as string[];

test("MCP_HIDE_OFF is off unless set to on, and anything else stops the server starting", () => {
  assert.equal("hideOff" in readConfig({ API_TOKEN: "t", MCP_ACTIONS: "on" }), false);
  assert.equal("hideOff" in readConfig({ API_TOKEN: "t", MCP_ACTIONS: "on", MCP_HIDE_OFF: "off" }), false);
  assert.equal(readConfig({ API_TOKEN: "t", MCP_ACTIONS: "on", MCP_HIDE_OFF: "on" }).hideOff, true);
  for (const bad of ["yes", "ON", "1", "true"]) assert.throws(() => readConfig({ API_TOKEN: "t", MCP_ACTIONS: "on", MCP_HIDE_OFF: bad }), { message: "MCP_HIDE_OFF must be on or off" });
});

test("with nothing hidden given (MCP_HIDE_OFF off), every tool is offered exactly as before", async () => {
  const before = await served(claudeCode);
  const empty = await served({ ...claudeCode, hidden: new Set() });
  assert.deepEqual(empty.tools, before.tools);
});

test("with every feature off, every mapped tool is hidden and can't be called, and a tool with no mapping is still offered", async () => {
  const all = await served(claudeCode);
  const hidden = toolsHiddenBy(offFeatures(answer(false)) ?? new Set());
  assert.equal(hidden.size, Object.keys(toolFeatures).length);
  const some = await served({ ...claudeCode, hidden });
  assert.ok(some.names.length < all.names.length);
  assert.deepEqual(some.names.filter((name) => name in toolFeatures), []);
  for (const name of all.names.filter((one) => !(one in toolFeatures))) assert.ok(some.names.includes(name), `${name} has no mapping, so it's always offered`);
  for (const name of ["get_reminders", "set_reminder", "spotify_play", "request_media"].filter((one) => one in toolFeatures)) {
    const refused = await some.call(name);
    assert.ok(refused.error !== undefined || refused.result?.isError === true, name);
  }
  assert.ok(some.names.includes("get_status") && some.names.includes("get_features") && some.names.includes("get_lockdown"));
});

test("with every feature on, nothing is hidden", async () => {
  const off = offFeatures(answer(true));
  assert.deepEqual([...(off ?? ["unreadable"])], []);
  const all = await served(claudeCode);
  const on = await served({ ...claudeCode, hidden: toolsHiddenBy(off ?? new Set()) });
  assert.deepEqual(on.tools, all.tools);
});

test("switching one feature off hides only its own tools", () => {
  const hidden = toolsHiddenBy(offFeatures({ ...answer(true), spotify: false }) ?? new Set());
  assert.ok(hidden.size > 0);
  assert.ok([...hidden].every((name) => toolFeatures[name] === "spotify"));
  assert.deepEqual([...toolsHiddenBy(offFeatures({ ...answer(true), countdowns: undefined }) ?? new Set())].sort(), Object.keys(toolFeatures).filter((name) => toolFeatures[name] === "countdowns").sort());
});

test("what Jarvis follows the hub for is hidden by its own switch: doing things later, the timings, his spend, the patterns and the last patch", () => {
  const without = (feature: string) => [...toolsHiddenBy(offFeatures({ ...answer(true), [feature]: undefined }) ?? new Set())].sort();
  assert.deepEqual(without("remindersLater"), ["set_later"]);
  assert.deepEqual(without("timings"), ["get_timings"]);
  assert.deepEqual(without("spend"), ["get_spend"]);
  assert.deepEqual(without("patterns"), ["accept_pattern", "get_patterns", "offer_pattern"]);
  assert.deepEqual(without("teach"), ["get_last_patch"]);
  assert.deepEqual(without("privacy"), ["get_personal_data"]);
});

test("hiding only removes tools: every tool still offered is exactly as it was, so no tool's yes changes", async () => {
  for (const options of [claudeCode, jarvisSide]) {
    const all = await served(options);
    const some = await served({ ...options, hidden: toolsHiddenBy(offFeatures(answer(false)) ?? new Set()) });
    for (const tool of some.tools) assert.deepEqual(tool, all.tools.find((one) => one.name === tool.name), tool.name);
  }
});

test("MCP_TOOLS still decides first: a tool is offered only when it's named and not hidden", async () => {
  const only = new Set(["get_status", "get_reminders", "get_mode", "get_backup"]);
  const listed = await served({ ...jarvisSide, only, hidden: new Set(["get_reminders", "get_backup", "get_downloads"]) }, false);
  assert.deepEqual(listed.names.sort(), ["get_mode", "get_status"]);
});

test("a lockdown check still guards every tool left after hiding", async () => {
  const [client, serverSide] = InMemoryTransport.createLinkedPair();
  const waiting = new Map<number, (reply: Reply) => void>();
  client.onmessage = (message) => waiting.get((message as Reply).id)?.(message as Reply);
  await buildServer(async () => ({ ok: true }), async () => ({ ok: true }), true, async () => ({ ok: true }), async () => ({}), { hidden: new Set(["get_reminders"]), lockdown: async () => "locked" }).connect(serverSide);
  await client.start();
  let nextId = 1;
  const request = (method: string, params: Record<string, unknown> = {}) => {
    const id = nextId++;
    return new Promise<Reply>((resolve) => {
      waiting.set(id, resolve);
      void client.send({ jsonrpc: "2.0", id, method, params });
    });
  };
  await request("initialize", { protocolVersion: LATEST_PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: "test", version: "1.0.0" } });
  await client.send({ jsonrpc: "2.0", method: "notifications/initialized" });
  const names = ((await request("tools/list")).result?.tools ?? []).map((tool) => tool.name);
  assert.ok(!names.includes("get_reminders") && names.includes("get_status"));
  assert.equal((await request("tools/call", { name: "get_status", arguments: {} })).result?.isError, true);
});

test("the API's answer is read strictly: anything odd hides nothing", () => {
  for (const odd of [null, "on", [], 3, {}, { ...answer(true), wall: "yes" }, { ...answer(true), reminders: undefined }, { ...answer(true), party: false }, { ...answer(true), party: "on" }]) assert.equal(offFeatures(odd), null, JSON.stringify(odd));
});

test("asking the API: one GET /system/features, and when it can't be read every tool is offered with one fixed line", async () => {
  const lines: string[] = [];
  const asked: string[] = [];
  const hidden = await hiddenTools(async (path) => (asked.push(path), answer(false)), (line) => lines.push(line));
  assert.deepEqual(asked, [featuresPath]);
  assert.equal(hidden.size, Object.keys(toolFeatures).length);
  assert.deepEqual(lines, [hiddenLine(hidden.size)]);
  for (const broken of [async () => Promise.reject(new Error("Couldn't reach the API")), async () => ({ error: "Unauthorized" }), async () => "<html>"] as ApiGet[]) {
    const said: string[] = [];
    assert.equal((await hiddenTools(broken, (line) => said.push(line))).size, 0);
    assert.deepEqual(said, [unreachableLine]);
  }
  assert.match(hiddenLine(12), /^[a-z -:]+ 12 [a-z -]+$/);
  assert.ok(featuresWaitMs <= 2_000, "Jarvis's engine gives the server 5 seconds to be ready, so a slow hub must never use most of them");
  assert.match(readFileSync(new URL("../src/server.ts", import.meta.url), "utf8"), /hiddenTools\(createApiGet\(config\.apiToken, featuresWaitMs\),/);
});

test("every mapped tool is one the MCP server has, and each maps to a feature the hub lists", async () => {
  const names = new Set([...(await served(claudeCode)).names, ...(await served(jarvisSide)).names, ...(await served({ only: new Set(["bench_ask"]) })).names]);
  for (const [tool, feature] of Object.entries(toolFeatures)) {
    assert.ok(names.has(tool), `${tool} is mapped but the MCP server has no such tool`);
    assert.ok(everyFeature.includes(feature), `${tool} maps to ${feature}, which isn't a feature here`);
  }
});

test("a tool whose description names a mapped feature's switch has a mapping, so a new one isn't left offered while it's off", async () => {
  const camel = (key: string) => key.toLowerCase().replace(/_([a-z])/g, (_all, letter: string) => letter.toUpperCase());
  const unmapped: string[] = [];
  for (const options of [claudeCode, jarvisSide]) {
    for (const tool of (await served(options)).tools) {
      const keys = [...(tool.description ?? "").matchAll(/(?:switched off \(|switch on the hub is |while (?:it's|they're) off \()([A-Z][A-Z_]+)/g)].map((match) => camel(match[1]));
      if (keys.some((key) => everyFeature.includes(key)) && !(tool.name in toolFeatures)) unmapped.push(tool.name);
    }
  }
  assert.deepEqual(unmapped, [], `add these to toolFeatures in mcp/src/hide-off.ts: ${unmapped.join(", ")}`);
});

test("no tool's words name one of the wall's switches that's gone, since each is just there with WALL_TOKEN set", async () => {
  const builtIn = readFileSync(new URL("../../api/src/built-in.ts", import.meta.url), "utf8");
  const gone = [...(/builtInHub = \[([^\]]*)\]/.exec(builtIn)?.[1] ?? "").matchAll(/"([A-Z0-9_]+)"/g)].map((match) => match[1]).filter((name) => name.startsWith("WALL") || ["PAGE_REVIEW", "STATION_BOARDS"].includes(name));
  assert.ok(gone.includes("WALL") && gone.includes("WALL_PREACT") && gone.length > 25);
  const named = new RegExp(`\\b(?:${gone.join("|")})\\b`, "g");
  for (const options of [claudeCode, jarvisSide]) for (const tool of (await served(options)).tools) assert.deepEqual((tool.description ?? "").match(named), null, tool.name);
});

test("the features named here are ones GET /system/features really lists: the main switches always, the others only while on", () => {
  const config = readFileSync(new URL("../../api/src/config.ts", import.meta.url), "utf8");
  const shown = readFileSync(new URL("../../api/src/modules/system/shown.ts", import.meta.url), "utf8");
  const app = readFileSync(new URL("../../api/src/app.ts", import.meta.url), "utf8");
  const features = /export type Features = \{([^}]*)\}/.exec(config)?.[1] ?? "";
  for (const name of switchboardFeatures) assert.match(features, new RegExp(`\\b${name}: boolean;`), name);
  for (const name of listedWhileOn) {
    const listed = new RegExp(`^  ${name}: \\(config: Config\\) =>`, "m").test(shown) || new RegExp(`\\{ ${name}: true as const \\}`).test(shown) || new RegExp(`\\{ \\.\\.\\.\\w+, ${name}: true \\}`).test(app);
    assert.ok(listed, `${name} isn't one GET /system/features lists while it's on`);
    assert.doesNotMatch(features, new RegExp(`\\b${name}: boolean;`), name);
  }
});

test("search_hub and the routine tools are hidden while SEARCH or ROUTINES is off", () => {
  assert.deepEqual([toolFeatures.search_hub, toolFeatures.get_routines, toolFeatures.save_routine, toolFeatures.remove_routine], ["search", "routines", "routines", "routines"]);
  const hidden = toolsHiddenBy(new Set(["search", "routines"]));
  for (const tool of ["search_hub", "get_routines", "save_routine", "remove_routine"]) assert.ok(hidden.has(tool), tool);
  assert.equal(toolsHiddenBy(new Set()).has("search_hub"), false);
});

test("each of these tools goes with the switch its route is behind, so none is offered for something that's off", () => {
  const goes: Record<string, string[]> = { findPhone: ["stop_phone_ring"], calendar: ["get_calendar"], mail: ["get_mail"], forecastHere: ["get_forecast_here"], location: ["get_places"], dayMap: ["get_day_map"], tvs: ["get_tvs"], canvas: ["show_on_wall", "get_wall_answers"], canvasPages: ["show_page_on_wall", "save_research_report"], libraryWall: ["show_library_title"], stationBoardsWall: ["show_station_board"], trainExplorer: ["get_train_run", "show_train_run"], trainJourneys: ["get_journeys", "show_journeys"], trainDiagram: ["show_train_lines"], leavePlan: ["get_leave_plan", "set_leave_plan", "clear_leave_plan"], phoneInbox: ["send_to_phone"], phrases: ["get_phrases"], privacy: ["get_personal_data"] };
  for (const [feature, tools] of Object.entries(goes)) assert.deepEqual([...toolsHiddenBy(new Set([feature as keyof typeof goes & never]))].sort(), [...tools].sort(), feature);
});
