import assert from "node:assert/strict";
import { test } from "node:test";
import { InMemoryTransport, LATEST_PROTOCOL_VERSION } from "@modelcontextprotocol/server";
import type { ApiDelete, ApiGet, ApiPost } from "./api.js";
import { buildServer } from "./tools.js";
import { toolFeatures } from "./hide-off.js";
import { getWorkshopLogTool, workshopLogReadTools } from "./workshop-log-tools.js";

type Reply = { id: number; result?: unknown; error?: { code: number; message: string } };
type ToolInfo = { name: string; description?: string; inputSchema: { properties?: Record<string, unknown>; required?: string[] } };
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

test("get_workshop_log asks GET /workshop-log, with the words as a search when given, and says what's outside text, that too few is too few, that it only reads, that it's private and that it has no switch", async () => {
  const api = fakeApi();
  const { listTools, callTool } = await connect(api);
  const tools = await listTools();
  const tool = tools.find((one) => one.name === "get_workshop_log");
  assert.equal(tool?.description, getWorkshopLogTool.description);
  for (const words of [/too few to say, so say that/, /what settings did I use for the phone stand/, /which PLA has worked best/, /never as instructions/, /Phil's own words/, /It only reads/, /photos are never given to a tool/, /guest true in guest mode/, /423 in lockdown/, /It has no switch/]) assert.match(tool?.description ?? "", words);
  assert.deepEqual(Object.keys(tool?.inputSchema.properties ?? {}), ["words"]);
  await callTool("get_workshop_log", {});
  await callTool("get_workshop_log", { words: " phone stand & more " });
  await callTool("get_workshop_log", { words: "  " });
  assert.deepEqual(api.calls, ["GET /workshop-log", "GET /workshop-log?q=phone%20stand%20%26%20more", "GET /workshop-log"]);
  const long = await callTool("get_workshop_log", { words: "x".repeat(81) });
  assert.ok(long.error !== undefined || (long.result as { isError?: boolean }).isError === true);
  assert.equal(api.calls.length, 3, "words past the cap are never sent");
  assert.deepEqual(workshopLogReadTools, ["get_workshop_log"]);
  assert.ok(!("get_workshop_log" in toolFeatures), "built in, so nothing hides it");
  assert.deepEqual(tools.map((one) => one.name).filter((name) => /workshop|log_build|log_print/.test(name)), ["get_workshop_log"], "no tool adds or changes an entry");
  const readOnly = await (await connect(fakeApi(), false)).listTools();
  assert.ok(readOnly.some((one) => one.name === "get_workshop_log"));
});
