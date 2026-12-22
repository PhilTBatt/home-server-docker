import assert from "node:assert/strict";
import { test } from "node:test";
import { InMemoryTransport, LATEST_PROTOCOL_VERSION } from "@modelcontextprotocol/server";
import type { ApiDelete, ApiGet, ApiPost } from "./api.js";
import { buildServer } from "./tools.js";
import { toolFeatures } from "./hide-off.js";
import { filamentReadTools, getFilamentTool } from "./filament-tools.js";

type Reply = { id: number; result?: unknown; error?: { code: number; message: string } };
type ToolInfo = { name: string; description?: string };
type CallResult = { content: Array<{ type: string; text: string }>; isError?: boolean };

function fakeApi() {
  const calls: string[] = [];
  const get: ApiGet = async (path) => (calls.push(`GET ${path}`), { ok: true });
  const post: ApiPost = async (path, body) => (calls.push(body === undefined ? `POST ${path}` : `POST ${path} ${JSON.stringify(body)}`), { done: true });
  const remove: ApiDelete = async (path) => (calls.push(`DELETE ${path}`), {});
  return { get, post, remove, calls };
}

async function connect(api: ReturnType<typeof fakeApi>, actions = true) {
  const [client, serverSide] = InMemoryTransport.createLinkedPair();
  const waiting = new Map<number, (reply: Reply) => void>();
  client.onmessage = (message) => waiting.get((message as Reply).id)?.(message as Reply);
  await buildServer(api.get, api.post, actions, api.get, api.remove).connect(serverSide);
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
  return {
    listTools: async () => ((await request("tools/list")).result as { tools: ToolInfo[] }).tools,
    callTool: (name: string, args: Record<string, unknown> = {}) => request("tools/call", { name, arguments: args }),
  };
}

test("get_filament asks GET /filament and says the grams are the hub's count, never to work out a percent, that it only reads, that it's private, and that it comes with the printer's switch", async () => {
  const api = fakeApi();
  const { listTools, callTool } = await connect(api);
  const tools = await listTools();
  const tool = tools.find((one) => one.name === "get_filament");
  assert.equal(tool?.description, getFilamentTool.description);
  for (const words of [/Never work out a percent from the grams/, /only for a Bambu spool with a tag/, /how much white PLA is left/, /It only reads/, /never by a tool/, /guest true in guest mode/, /423 in lockdown/, /\(PRINTER\)/, /404 while that's off/]) assert.match(tool?.description ?? "", words);
  await callTool("get_filament", {});
  assert.deepEqual(api.calls, ["GET /filament"]);
  assert.deepEqual(filamentReadTools, ["get_filament"]);
  assert.equal(toolFeatures.get_filament, "printer", "hidden while the printer is off");
  assert.deepEqual(tools.map((one) => one.name).filter((name) => /filament|spool/.test(name)), ["get_filament"], "no tool adds or changes a spool");
  const readOnly = await (await connect(fakeApi(), false)).listTools();
  assert.ok(readOnly.some((one) => one.name === "get_filament"));
});
