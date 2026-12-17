import assert from "node:assert/strict";
import { test } from "node:test";
import { InMemoryTransport, LATEST_PROTOCOL_VERSION } from "@modelcontextprotocol/server";
import type { ApiGet, ApiPost } from "./api.js";
import { reportTool } from "./report-tool.js";
import { buildServer, type CanvasTools } from "./tools.js";

type Reply = { id: number; result?: { content?: Array<{ type: string; text: string }>; isError?: boolean; tools?: { name: string; description?: string }[] } };

const hubSaid = { saved: { phone: true }, id: "bedroom-tv", draft: { days: 7 } };

async function connect(options: { canvas?: CanvasTools; pages?: boolean; actions?: boolean } = {}) {
  const calls: string[] = [];
  const get: ApiGet = async (path) => (calls.push(`GET ${path}`), { ok: true });
  const post: ApiPost = async (path, body) => (calls.push(`POST ${path} ${JSON.stringify(body)}`), hubSaid);
  const [client, serverSide] = InMemoryTransport.createLinkedPair();
  const waiting = new Map<number, (reply: Reply) => void>();
  client.onmessage = (message) => waiting.get((message as Reply).id)?.(message as Reply);
  await buildServer(get, post, options.actions ?? true, get, async () => ({}), { canvas: options.canvas ?? "on", pages: options.pages ?? true }).connect(serverSide);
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
  return { calls, list: async () => (await request("tools/list")).result?.tools ?? [], call: async (name: string, args: Record<string, unknown>) => (await request("tools/call", { name, arguments: args })).result };
}

test("save_research_report is offered only to Claude Code's copy, with pages on, MCP_CANVAS=on and the actions", async () => {
  assert.ok((await (await connect()).list()).some((tool) => tool.name === reportTool.name));
  for (const options of [{ pages: false }, { actions: false }, { canvas: "jarvis" as const }, { canvas: "off" as const }]) assert.ok(!(await (await connect(options)).list()).some((tool) => tool.name === reportTool.name), JSON.stringify(options));
});

test("it sends the report to POST /canvas/report exactly as given, odd fields and all, and gives back the hub's answer", async () => {
  const server = await connect();
  const odd = { id: "bedroom-tv", report: { version: 1, title: "x", extra: true } };
  const sent = await server.call(reportTool.name, odd);
  assert.deepEqual(server.calls, [`POST /canvas/report ${JSON.stringify(odd)}`]);
  assert.deepEqual(JSON.parse(sent?.content?.[0]?.text ?? ""), hubSaid);
});

test("its words say the hub lays it out, nothing can become markup, it's private and for the phone only, and what to do if it isn't there", () => {
  for (const phrase of [/hub's own code lays it out/, /Nothing you send can become markup or code/, /private and for the phone only, never the wall/, /If this tool isn't there, or the hub answers 404/, /give Phil the whole report in the terminal instead and say why/, /research skill's form/]) assert.match(reportTool.description, phrase);
});
