import assert from "node:assert/strict";
import { test } from "node:test";
import { InMemoryTransport, LATEST_PROTOCOL_VERSION } from "@modelcontextprotocol/server";
import type { ApiGet, ApiPost } from "./api.js";
import { readConfig } from "./config.js";
import { buildServer } from "./tools.js";
import { mapArea } from "./map-tools.js";

type Reply = { id: number; result?: unknown; error?: { code: number; message: string } };
type ToolInfo = { name: string; description?: string; inputSchema: Record<string, unknown> };

async function connect(options: { actions?: boolean; wallPages?: boolean; places?: boolean; mapMarks?: boolean } = {}) {
  const calls: string[] = [];
  const get: ApiGet = async (path) => {
    calls.push(`GET ${path}`);
    return {};
  };
  const post: ApiPost = async (path, body) => {
    calls.push(`POST ${path} ${JSON.stringify(body)}`);
    return { open: "map", marks: 1, seconds: 120, by: "claude" };
  };
  const [client, serverSide] = InMemoryTransport.createLinkedPair();
  const waiting = new Map<number, (reply: Reply) => void>();
  client.onmessage = (message) => waiting.get((message as Reply).id)?.(message as Reply);
  await buildServer(get, post, options.actions ?? true, get, async () => ({}), options.wallPages ?? false, false, false, false, undefined, options.places ?? false, "off", undefined, false, undefined, options.mapMarks ?? false).connect(serverSide);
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
  const listTools = async () => ((await request("tools/list")).result as { tools: ToolInfo[] }).tools;
  const callTool = (name: string, args: Record<string, unknown> = {}) => request("tools/call", { name, arguments: args });
  return { listTools, callTool, calls };
}

function refused(reply: Reply) {
  return reply.error !== undefined || (reply.result as { isError?: boolean }).isError === true;
}

const madeUpTown = { lon: -2.1, lat: 52.6 };

test("Claude Code gets show_on_map and clear_map with the action tools, marked as Claude; read-only leaves them out", async () => {
  const on = await connect();
  const names = (await on.listTools()).map((tool) => tool.name);
  assert.ok(names.includes("show_on_map") && names.includes("clear_map"));
  const reply = await on.callTool("show_on_map", { title: "Trip", marks: [{ kind: "pin", at: madeUpTown, label: "Made-up Town" }] });
  assert.equal(refused(reply), false);
  assert.deepEqual(on.calls, ['POST /wall/map/marks {"by":"claude","title":"Trip","marks":[{"kind":"pin","at":{"lon":-2.1,"lat":52.6},"label":"Made-up Town"}]}']);
  await on.callTool("clear_map");
  assert.equal(on.calls[1], 'POST /wall/map/marks/clear {"by":"claude"}');
  const readOnly = await connect({ actions: false });
  assert.ok(!(await readOnly.listTools()).some((tool) => tool.name === "show_on_map" || tool.name === "clear_map"));
});

test("Jarvis gets them only with MCP_WALL_PAGES and MCP_MAP_MARKS on, even read-only, marked as Jarvis", async () => {
  for (const actions of [false, true]) {
    const pagesOnly = await connect({ actions, wallPages: true });
    assert.ok(!(await pagesOnly.listTools()).some((tool) => tool.name === "show_on_map"), `marks off, actions ${actions}`);
    const on = await connect({ actions, wallPages: true, mapMarks: true });
    assert.ok((await on.listTools()).some((tool) => tool.name === "show_on_map"), `on, actions ${actions}`);
    await on.callTool("show_on_map", { marks: [{ kind: "label", at: madeUpTown, text: "Made-up Town" }] });
    assert.match(on.calls[0], /^POST \/wall\/map\/marks \{"by":"jarvis","marks":/);
  }
  assert.equal(readConfig({ API_TOKEN: "t", MCP_ACTIONS: "off", MCP_MAP_MARKS: "on" }).mapMarks, undefined, "needs MCP_WALL_PAGES");
  assert.equal(readConfig({ API_TOKEN: "t", MCP_ACTIONS: "off", MCP_WALL_PAGES: "on", MCP_MAP_MARKS: "on" }).mapMarks, true);
  assert.throws(() => readConfig({ API_TOKEN: "t", MCP_ACTIONS: "off", MCP_MAP_MARKS: "yes" }), /MCP_MAP_MARKS must be on or off/);
});

test("Phil's places go by name only, and only with the places switch, which the tool tells the hub; without it a place name is refused before the hub is asked", async () => {
  const off = await connect();
  const tool = (await off.listTools()).find((one) => one.name === "show_on_map");
  assert.match(tool?.description ?? "", /places switch is off/);
  assert.ok(refused(await off.callTool("show_on_map", { marks: [{ kind: "pin", at: { place: "home" } }] })));
  assert.deepEqual(off.calls, []);
  const on = await connect({ places: true });
  const described = (await on.listTools()).find((one) => one.name === "show_on_map")?.description ?? "";
  for (const words of [/only by name/, /Never give a position for one of his places/, /never a position/, /guests included/, /WALL_MAP_MARKS/]) assert.match(described, words);
  await on.callTool("show_on_map", { seconds: 60, marks: [{ kind: "route", via: [{ place: "home" }, madeUpTown], tone: "warm" }] });
  assert.deepEqual(on.calls, ['POST /wall/map/marks {"by":"claude","seconds":60,"places":true,"marks":[{"kind":"route","via":[{"place":"home"},{"lon":-2.1,"lat":52.6}],"tone":"warm"}]}']);
  assert.ok(refused(await on.callTool("show_on_map", { marks: [{ kind: "pin", at: { place: "home", lon: -2.1, lat: 52.6 } }] })), "a place can't come with a position");
});

test("the tool refuses wrong types, extra fields, too many marks, long or hidden-character labels and positions outside the map without asking the hub", async () => {
  const on = await connect({ places: true });
  const pin = { kind: "pin", at: madeUpTown };
  const bad: Record<string, unknown>[] = [
    { marks: [] },
    { marks: Array.from({ length: 21 }, () => pin) },
    { marks: [{ ...pin, colour: "red" }] },
    { marks: [pin], keep: true },
    { marks: [{ kind: "pin", at: { lon: "-2.1", lat: 52.6 } }] },
    { marks: [{ kind: "pin", at: { lon: madeUpTown.lat, lat: madeUpTown.lon } }] },
    { marks: [{ kind: "pin", at: { lon: mapArea.east + 0.01, lat: 53 } }] },
    { marks: [{ ...pin, label: "x".repeat(33) }] },
    { marks: [{ ...pin, label: "Lee" + String.fromCharCode(0x200b) + "ds" }] },
    { marks: [{ ...pin, label: "<b>x</b>" }] },
    { marks: [{ ...pin, tone: "red" }] },
    { marks: [{ kind: "route", via: [madeUpTown] }] },
    { marks: [{ kind: "area", around: madeUpTown, km: 51 }] },
    { marks: [pin], seconds: 30.5 },
    { marks: [pin], seconds: "60" },
    { marks: [{ kind: "label", at: madeUpTown }] },
  ];
  for (const args of bad) assert.ok(refused(await on.callTool("show_on_map", args)), JSON.stringify(args).slice(0, 80));
  assert.ok(refused(await on.callTool("clear_map", { all: true })));
  assert.deepEqual(on.calls, []);
});

test("a railway station goes by name as { station }, with or without the places switch, for the hub to find; a station with a position or a place too is refused before the hub is asked", async () => {
  for (const places of [false, true]) {
    const on = await connect({ places });
    const tool = (await on.listTools()).find((one) => one.name === "show_on_map");
    assert.match(tool?.description ?? "", /for a railway station give \{ station: name \}/i);
    assert.ok(!refused(await on.callTool("show_on_map", { marks: [{ kind: "route", via: [{ station: "Made-up Central" }, { station: "TQB" }], label: "The 08:33" }] })));
    for (const at of [{ station: "Made-up Central", lon: -1.5, lat: 53.8 }, { station: "" }, { station: "<b>Halt</b>" }]) assert.ok(refused(await on.callTool("show_on_map", { marks: [{ kind: "pin", at }] })), JSON.stringify(at));
    assert.deepEqual(on.calls, [`POST /wall/map/marks {"by":"claude",${places ? '"places":true,' : ""}"marks":[{"kind":"route","via":[{"station":"Made-up Central"},{"station":"TQB"}],"label":"The 08:33"}]}`]);
  }
});
