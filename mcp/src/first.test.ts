import assert from "node:assert/strict";
import { test } from "node:test";
import { InMemoryTransport, LATEST_PROTOCOL_VERSION } from "@modelcontextprotocol/server";
import type { ApiGet, ApiPost } from "./api.js";
import { mostOnlyTools, readConfig } from "./config.js";
import { buildServer, loadLater } from "./tools.js";

type Tool = { name: string; description?: string; _meta?: unknown };
type Reply = { id: number; result?: { tools?: Tool[] } };

async function listed(first?: ReadonlySet<string>, only?: ReadonlySet<string>): Promise<Tool[]> {
  const get: ApiGet = async () => ({ ok: true });
  const post: ApiPost = async () => ({ ok: true });
  const [client, serverSide] = InMemoryTransport.createLinkedPair();
  const waiting = new Map<number, (reply: Reply) => void>();
  client.onmessage = (message) => waiting.get((message as Reply).id)?.(message as Reply);
  await buildServer(get, post, true, get, async () => ({}), { wallPages: true, voiceMore: true, first, only }).connect(serverSide);
  await client.start();
  const request = (id: number, method: string, params: Record<string, unknown> = {}) =>
    new Promise<Reply>((resolve) => {
      waiting.set(id, resolve);
      void client.send({ jsonrpc: "2.0", id, method, params });
    });
  await request(1, "initialize", { protocolVersion: LATEST_PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: "test", version: "1.0.0" } });
  await client.send({ jsonrpc: "2.0", method: "notifications/initialized" });
  return (await request(2, "tools/list")).result?.tools ?? [];
}

test("with MCP_LOAD_FIRST, every tool but those named is marked to be looked up, and nothing else about a tool changes", async () => {
  const before = await listed();
  const after = await listed(new Set(["get_status", "run_chore", "not_a_tool"]));
  assert.ok(before.every((tool) => tool._meta === undefined), "as Claude Code's own sessions get them");
  assert.deepEqual(after.filter((tool) => tool._meta === undefined).map((tool) => tool.name).sort(), ["get_status", "run_chore"]);
  for (const tool of after) if (tool._meta !== undefined) assert.deepEqual(tool._meta, loadLater, tool.name);
  assert.deepEqual(after.map(({ _meta: _, ...rest }) => rest), before.map(({ _meta: _, ...rest }) => rest));
});

test("it works beside MCP_TOOLS, which still decides what's offered at all", async () => {
  const some = await listed(new Set(["get_status"]), new Set(["get_status", "get_mode"]));
  assert.deepEqual(some.map((tool) => [tool.name, tool._meta]).sort(), [["get_mode", loadLater], ["get_status", undefined]]);
});

test("MCP_LOAD_FIRST is a list of tool names, separated by commas, left out by default, and anything else stops the server starting", () => {
  const base = { API_TOKEN: "t", MCP_ACTIONS: "off" };
  assert.equal("first" in readConfig(base), false);
  assert.equal("first" in readConfig({ ...base, MCP_LOAD_FIRST: " " }), false);
  assert.deepEqual([...(readConfig({ ...base, MCP_LOAD_FIRST: "get_status, get_mode" }).first ?? [])], ["get_status", "get_mode"]);
  for (const bad of ["get status", "get_status,", "Get_Status", "get_status;rm"]) assert.throws(() => readConfig({ ...base, MCP_LOAD_FIRST: bad }), { message: `MCP_LOAD_FIRST must be up to ${mostOnlyTools} tool names, separated by commas` }, bad);
});
