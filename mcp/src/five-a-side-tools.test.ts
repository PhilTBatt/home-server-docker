import assert from "node:assert/strict";
import { test } from "node:test";
import { InMemoryTransport, LATEST_PROTOCOL_VERSION } from "@modelcontextprotocol/server";
import type { ApiDelete, ApiGet, ApiPost } from "./api.js";
import { buildServer } from "./tools.js";
import { toolFeatures } from "./hide-off.js";
import { fiveASideActionTools, fiveASideReadTools } from "./five-a-side-tools.js";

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

function refused(reply: Reply) {
  return reply.error !== undefined || (reply.result as CallResult).isError === true;
}

test("get_five_a_side asks GET /five-a-side and says it's only what he told it, guest mode and lockdown, and that it has no switch", async () => {
  const api = fakeApi();
  const { listTools, callTool } = await connect(api);
  const about = (await listTools()).find((one) => one.name === "get_five_a_side")?.description ?? "";
  for (const words of [/Phil has told the hub/, /a gap doesn't mean he didn't play/, /get_football's/, /only reads/, /409 in guest mode/, /423 while the hub's locked down/, /no switch/]) assert.match(about, words);
  await callTool("get_five_a_side");
  assert.deepEqual(api.calls, ["GET /five-a-side"]);
  for (const name of [...fiveASideReadTools, ...fiveASideActionTools]) assert.ok(!(name in toolFeatures), `${name} is built in, so nothing hides it`);
});

test("note_score sends his goals and theirs, with a day only when there's one, and refuses goals that don't fit the result without calling the API", async () => {
  const api = fakeApi();
  const { listTools, callTool } = await connect(api);
  await callTool("note_score", { result: "won", us: 6, them: 4 });
  await callTool("note_score", { result: "lost", us: 3, them: 5, day: "2026-12-15", extra: "dropped" });
  await callTool("note_score", { result: "drew", us: 0, them: 0 });
  assert.deepEqual(api.calls, ['POST /five-a-side {"us":6,"them":4}', 'POST /five-a-side {"us":3,"them":5,"day":"2026-12-15"}', 'POST /five-a-side {"us":0,"them":0}']);
  api.calls.length = 0;
  for (const bad of [{}, { us: 6, them: 4 }, { result: "lost", us: 6, them: 4 }, { result: "won", us: 4, them: 4 }, { result: "won", us: 51, them: 4 }, { result: "won", us: 6.5, them: 4 }, { result: "won", us: 6, them: 4, day: "tuesday" }]) assert.ok(refused(await callTool("note_score", bad)), JSON.stringify(bad));
  assert.deepEqual(api.calls, []);
  const about = (await listTools()).find((one) => one.name === "note_score")?.description ?? "";
  for (const words of [/we won 6-4/, /Only when he says it himself/, /never for a match on TV/, /corrects the first/, /Say the score back/, /409 in guest mode/, /423/]) assert.match(about, words);
});

test("without actions only the read is offered", async () => {
  const names = (await (await connect(fakeApi(), false)).listTools()).map((one) => one.name);
  assert.deepEqual([names.includes("get_five_a_side"), names.includes("note_score")], [true, false]);
});
