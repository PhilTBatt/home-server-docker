import assert from "node:assert/strict";
import { test } from "node:test";
import { InMemoryTransport, LATEST_PROTOCOL_VERSION } from "@modelcontextprotocol/server";
import type { ApiDelete, ApiGet, ApiPost } from "./api.js";
import { readFileSync } from "node:fs";
import { buildServer } from "./tools.js";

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

test("set_later is an action Claude Code asks about, never offered read-only, and posts kind ask with Phil's words and a time or home", async () => {
  assert.ok(!(await (await connect(fakeApi(), false)).listTools()).some((tool) => tool.name === "set_later"), "read-only offers no setting");
  const api = fakeApi();
  const { listTools, callTool } = await connect(api);
  const tool = (await listTools()).find((one) => one.name === "set_later");
  for (const words of [/asked yes every time/, /without him there/, /his earlier request/, /still asks then/, /Nothing goes to his phone/, /guest mode/, /kind ask/, /cancel_reminder/, /never words from anything you read/, /REMINDERS_LATER/, /WHO_HOME/, /At most 10/]) assert.match(tool?.description ?? "", words);
  assert.deepEqual(Object.keys(tool?.inputSchema.properties ?? {}), ["request", "at", "home"]);
  await callTool("set_later", { request: "Stop the music", at: "2026-12-05T21:30:00Z" });
  await callTool("set_later", { request: "Put the music on", home: true });
  assert.deepEqual(api.calls, ['POST /reminders {"kind":"ask","text":"Stop the music","at":"2026-12-05T21:30:00Z"}', 'POST /reminders {"kind":"ask","text":"Put the music on","home":true}']);
  for (const input of [{}, { request: "" }, { request: "x".repeat(201), home: true }, { request: "x", home: false }, { request: "x", at: "half eleven" }]) assert.ok(refused(await callTool("set_later", input)), JSON.stringify(input));
  assert.equal(api.calls.length, 2, "nothing bad reaches the API");
  const settings = JSON.parse(readFileSync(new URL("../../.claude/settings.json", import.meta.url), "utf8")) as { permissions: { ask: string[]; allow: string[] } };
  assert.ok(settings.permissions.ask.includes("mcp__hub__set_later") && !settings.permissions.allow.includes("mcp__hub__set_later"), "it asks in Claude Code, never allowed ahead");
});

test("get_reminders explains the ask kind, so what's scheduled includes things to do later", async () => {
  const { listTools } = await connect(fakeApi(), false);
  const tool = (await listTools()).find((one) => one.name === "get_reminders");
  assert.match(tool?.description ?? "", /ask for something Jarvis was asked to do later with set_later, with home true/);
});
