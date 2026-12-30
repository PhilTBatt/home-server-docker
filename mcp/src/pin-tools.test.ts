import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { InMemoryTransport, LATEST_PROTOCOL_VERSION } from "@modelcontextprotocol/server";
import type { ApiGet, ApiPost } from "./api.js";
import { buildServer } from "./tools.js";
import { pinActionTools } from "./pin-tools.js";

type Reply = { id: number; result?: unknown; error?: { code: number; message: string } };
type ToolInfo = { name: string; description?: string };

function fakeApi() {
  const calls: string[] = [];
  const get: ApiGet = async (path) => {
    calls.push(`GET ${path}`);
    return { pin: null };
  };
  const post: ApiPost = async (path, body) => {
    calls.push(body === undefined ? `POST ${path}` : `POST ${path} ${JSON.stringify(body)}`);
    return { ok: true };
  };
  return { get, post, remove: get, calls };
}

async function connect(api: ReturnType<typeof fakeApi>, actions: boolean, wallPages = false) {
  const [client, serverSide] = InMemoryTransport.createLinkedPair();
  const waiting = new Map<number, (reply: Reply) => void>();
  client.onmessage = (message) => {
    const reply = message as Reply;
    waiting.get(reply.id)?.(reply);
  };
  await buildServer(api.get, api.post, actions, api.get, api.remove, { wallPages, pageSets: wallPages, voiceMore: wallPages }).connect(serverSide);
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

function refused(reply: Reply): boolean {
  return reply.error !== undefined || (reply.result as { isError?: boolean }).isError === true;
}

test("get_wall_pin reads GET /wall/pin for everyone, read-only too, and names its switch", async () => {
  const api = fakeApi();
  const reading = await connect(api, false);
  const tool = (await reading.listTools()).find((one) => one.name === "get_wall_pin");
  for (const words of [/404 while the hub has no wall \(WALL_TOKEN isn't set\)/, /two minutes/, /bedtime or guest/, /only reads/, /binned when page review binned the page/]) assert.match(tool?.description ?? "", words);
  await reading.callTool("get_wall_pin");
  assert.deepEqual(api.calls, ["GET /wall/pin"]);
});

test("the pin actions are Claude Code's only: never read-only, never Jarvis's server, and they ask in .claude/settings.json", async () => {
  const readOnly = (await (await connect(fakeApi(), false)).listTools()).map((one) => one.name);
  for (const name of pinActionTools) assert.ok(!readOnly.includes(name), `read-only: ${name}`);
  for (const actions of [false, true]) {
    const jarvis = (await (await connect(fakeApi(), actions, true)).listTools()).map((one) => one.name);
    for (const name of pinActionTools) assert.ok(!jarvis.includes(name), `Jarvis, actions ${actions}: ${name}`);
    assert.ok(jarvis.includes("get_wall_pin"));
  }
  const claude = (await (await connect(fakeApi(), true)).listTools()).map((one) => one.name);
  for (const name of pinActionTools) assert.equal(claude.filter((one) => one === name).length, 1, name);
  const settings = JSON.parse(readFileSync(new URL("../../.claude/settings.json", import.meta.url), "utf8")) as { permissions: { ask: string[]; allow: string[] } };
  for (const name of pinActionTools) assert.ok(settings.permissions.ask.includes(`mcp__hub__${name}`) && !settings.permissions.allow.includes(`mcp__hub__${name}`), name);
  assert.ok(settings.permissions.allow.includes("mcp__hub__get_wall_pin"));
});

test("pin_wall_page, let_go_wall_page and pace_slideshow post what was asked with by claude, and refuse what doesn't fit without calling the API", async () => {
  const api = fakeApi();
  const on = await connect(api, true);
  await on.callTool("pin_wall_page", { how: "keep" });
  await on.callTool("pin_wall_page", { how: "for", minutes: 10, page: "weather" });
  await on.callTool("pin_wall_page", { how: "leave" });
  await on.callTool("let_go_wall_page");
  await on.callTool("pace_slideshow", { gapSeconds: 30, loop: true });
  assert.deepEqual(api.calls, ['POST /wall/pin {"how":"keep","by":"claude"}', 'POST /wall/pin {"how":"for","page":"weather","minutes":10,"by":"claude"}', 'POST /wall/pin {"how":"leave","by":"claude"}', 'POST /wall/pin/off {"by":"claude"}', 'POST /wall/pin/pace {"gapSeconds":30,"loop":true,"by":"claude"}']);
  api.calls.length = 0;
  for (const args of [{}, { how: "hold" }, { how: "for" }, { how: "keep", minutes: 5 }, { how: "for", minutes: 0 }, { how: "for", minutes: 721 }, { how: "for", minutes: 2.5 }, { how: "keep", page: "../wall" }, { how: "leave", page: "sky" }]) assert.ok(refused(await on.callTool("pin_wall_page", args)), JSON.stringify(args));
  for (const args of [{}, { gapSeconds: 4 }, { gapSeconds: 601 }, { loop: "yes" }]) assert.ok(refused(await on.callTool("pace_slideshow", args)), JSON.stringify(args));
  assert.deepEqual(api.calls, []);
});
