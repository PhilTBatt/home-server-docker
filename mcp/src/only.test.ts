import assert from "node:assert/strict";
import { test } from "node:test";
import { InMemoryTransport, LATEST_PROTOCOL_VERSION } from "@modelcontextprotocol/server";
import type { ApiGet, ApiPost } from "./api.js";
import { mostOnlyTools, readConfig } from "./config.js";
import { buildServer, type CanvasTools } from "./tools.js";

type Reply = { id: number; result?: { tools?: { name: string }[]; content?: Array<{ type: string; text: string }>; isError?: boolean }; error?: { message: string } };

async function listed(only?: ReadonlySet<string>, actions = true, canvas: CanvasTools = "off") {
  const get: ApiGet = async () => ({ ok: true });
  const post: ApiPost = async () => ({ ok: true });
  const [client, serverSide] = InMemoryTransport.createLinkedPair();
  const waiting = new Map<number, (reply: Reply) => void>();
  client.onmessage = (message) => waiting.get((message as Reply).id)?.(message as Reply);
  await buildServer(get, post, actions, get, async () => ({}), { wallPages: true, builtPages: true, pageSets: true, voiceMore: true, places: true, canvas, only }).connect(serverSide);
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
  return { names: ((await request("tools/list")).result?.tools ?? []).map((tool) => tool.name), call: (name: string) => request("tools/call", { name, arguments: {} }) };
}

test("with MCP_TOOLS, the server offers only the tools named, and a tool left out can't be called either", async () => {
  const all = (await listed()).names;
  assert.ok(all.length > 50 && all.includes("explain_deal_listing") && all.includes("get_status"));
  const some = await listed(new Set(["get_status", "get_mode", "not_a_tool"]));
  assert.deepEqual(some.names.sort(), ["get_mode", "get_status"]);
  const refused = await some.call("explain_deal_listing");
  assert.ok(refused.error !== undefined || refused.result?.isError === true, JSON.stringify(refused));
  assert.equal((await some.call("get_status")).result?.isError, undefined);
});

test("without MCP_TOOLS every tool is offered as before, as Claude Code's sessions get them", async () => {
  assert.equal("only" in readConfig({ API_TOKEN: "t", MCP_ACTIONS: "off" }), false);
  assert.equal("only" in readConfig({ API_TOKEN: "t", MCP_ACTIONS: "off", MCP_TOOLS: " " }), false);
});

test("MCP_TOOLS is a list of tool names, separated by commas, and anything else stops the server starting", () => {
  assert.deepEqual([...(readConfig({ API_TOKEN: "t", MCP_ACTIONS: "off", MCP_TOOLS: "get_status, get_mode,get_status" }).only ?? [])], ["get_status", "get_mode"]);
  for (const bad of ["get status", "get_status,", ",get_status", "Get_Status", "get-status", "get_status;rm", "a".repeat(65), Array.from({ length: mostOnlyTools + 1 }, (_, n) => `tool_${n}`).join(",")]) {
    assert.throws(() => readConfig({ API_TOKEN: "t", MCP_ACTIONS: "off", MCP_TOOLS: bad }), { message: `MCP_TOOLS must be up to ${mostOnlyTools} tool names, separated by commas` }, bad.slice(0, 40));
  }
});

test("Jarvis's copy with MCP_CANVAS=jarvis offers show_on_wall and get_wall_answers when his list names them, and neither when it doesn't", async () => {
  const cards = ["show_on_wall", "get_wall_answers"];
  const named = await listed(new Set(["get_status", ...cards]), false, "jarvis");
  assert.deepEqual(named.names.sort(), ["get_status", "get_wall_answers", "show_on_wall"]);
  const left = await listed(new Set(["get_status"]), false, "jarvis");
  assert.deepEqual(left.names, ["get_status"]);
  const refused = await left.call("get_wall_answers");
  assert.ok(refused.error !== undefined || refused.result?.isError === true, JSON.stringify(refused));
  assert.ok(!(await listed(new Set(["get_status", ...cards]), false, "off")).names.some((name) => cards.includes(name)), "named but with the card tools off, there's nothing to offer");
});
