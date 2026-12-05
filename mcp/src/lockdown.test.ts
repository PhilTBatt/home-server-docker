import assert from "node:assert/strict";
import { test } from "node:test";
import { InMemoryTransport, LATEST_PROTOCOL_VERSION } from "@modelcontextprotocol/server";
import type { ApiGet, ApiPost } from "./api.js";
import { readConfig } from "./config.js";
import { buildServer, lockdownCheck, lockdownTool, lockedToolWhy, type LockState } from "./tools.js";

type Reply = { id: number; result?: { content: Array<{ type: string; text: string }>; isError?: boolean }; error?: { message: string } };

function fakeApi() {
  const calls: string[] = [];
  const get: ApiGet = async (path) => {
    calls.push(`GET ${path}`);
    return path === "/lockdown" ? { locked: true, since: "2026-11-30T21:00:00.000Z", by: "voice", unreadable: false } : { ok: true };
  };
  const post: ApiPost = async (path) => {
    calls.push(`POST ${path}`);
    return { ok: true };
  };
  return { get, post, calls };
}

async function connect(state: () => LockState, api = fakeApi()) {
  const [client, serverSide] = InMemoryTransport.createLinkedPair();
  const waiting = new Map<number, (reply: Reply) => void>();
  client.onmessage = (message) => waiting.get((message as Reply).id)?.(message as Reply);
  await buildServer(api.get, api.post, true, api.get, async () => ({}), { wallPages: true, builtPages: true, pageSets: true, voiceMore: true, lockdown: async () => state() }).connect(serverSide);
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
  return { api, call: (name: string, args: Record<string, unknown> = {}) => request("tools/call", { name, arguments: args }), list: async () => ((await request("tools/list")).result as unknown as { tools: { name: string; description: string }[] }).tools };
}

test("get_lockdown is a read tool that asks GET /lockdown and says only the phone can undo it, and that nothing here can lock or undo it", async () => {
  const { call, list, api } = await connect(() => "locked");
  const tool = (await list()).find((one) => one.name === lockdownTool);
  assert.ok(tool !== undefined);
  for (const words of [/Only Phil's phone can undo it, with a yes: never Jarvis, the wall or you/, /nothing here can lock it or undo it/, /LOCKDOWN, off by default; it fails with a 404/, /confirm is true \(and only there\) when LOCKDOWN_CONFIRM is on/, /lock only on a yes/]) assert.match(tool.description, words);
  const reply = await call(lockdownTool);
  assert.equal(reply.result?.isError, undefined);
  assert.equal(JSON.parse(reply.result?.content[0].text ?? "null").locked, true);
  assert.deepEqual(api.calls, ["GET /lockdown"]);
});

test("while locked every other tool, reads and actions, Spotify's and the wall's, is refused before it asks the hub anything", async () => {
  const { call, list, api } = await connect(() => "locked");
  const names = (await list()).map((one) => one.name).filter((name) => name !== lockdownTool);
  assert.ok(names.length > 60);
  const args: Record<string, Record<string, unknown>> = { run_chore: { job: "run-tests" }, set_reminder: { text: "Stretch", at: "2026-01-31T07:00:00Z" }, open_wall_page: { page: "server" }, show_cards: { title: "Tomorrow", cards: ["train", "weather"] }, start_slideshow: { sets: ["network"] }, control_slideshow: { do: "next" }, open_wall_page_for: { page: "server", seconds: 60 } };
  for (const name of ["get_status", "get_mode", "run_chore", "set_reminder", "spotify_pause", "open_wall_page", "show_cards", "get_catch_up", "get_page_sets", "start_slideshow", "control_slideshow", "open_wall_page_for", "wall_back"]) {
    assert.ok(names.includes(name), name);
    const reply = await call(name, args[name] ?? {});
    assert.equal(reply.result?.isError, true, name);
    assert.equal(reply.result?.content[0].text, lockedToolWhy, name);
  }
  assert.deepEqual(api.calls, []);
});

test("open, tools work as before, and with no check given (MCP_LOCKDOWN off) nothing asks GET /lockdown", async () => {
  const { call, api } = await connect(() => "open");
  assert.equal((await call("get_status")).result?.isError, undefined);
  assert.deepEqual(api.calls, ["GET /system/status"]);
});

test("only a 200 that says locked true counts as locked; a 404, an error or anything else passes through as before", async () => {
  let answer: () => unknown = () => ({ locked: true });
  const asked: string[] = [];
  const check = lockdownCheck(async (path) => {
    asked.push(path);
    return answer();
  });
  assert.equal(await check(), "locked");
  for (const other of [() => ({ locked: false }), () => ({ locked: "yes" }), () => null, () => [], () => {
    throw new Error("The API replied 404 to /lockdown: Lockdown is switched off");
  }, () => {
    throw new Error("Couldn't reach the API");
  }]) {
    answer = other;
    assert.equal(await check(), "open");
  }
  assert.ok(asked.every((path) => path === "/lockdown"));
});

test("MCP_LOCKDOWN is off unless on, and anything else is refused", () => {
  assert.equal("lockdown" in readConfig({ API_TOKEN: "t", MCP_ACTIONS: "off" }), false);
  assert.equal(readConfig({ API_TOKEN: "t", MCP_ACTIONS: "off", MCP_LOCKDOWN: "on" }).lockdown, true);
  assert.throws(() => readConfig({ API_TOKEN: "t", MCP_ACTIONS: "off", MCP_LOCKDOWN: "yes" }), /MCP_LOCKDOWN must be on or off/);
});

test("while locked, show_on_wall and get_wall_answers are refused too, before the hub is asked", async () => {
  const api = fakeApi();
  const [client, serverSide] = InMemoryTransport.createLinkedPair();
  const waiting = new Map<number, (reply: Reply) => void>();
  client.onmessage = (message) => waiting.get((message as Reply).id)?.(message as Reply);
  await buildServer(api.get, api.post, false, api.get, async () => ({}), { lockdown: async () => "locked", canvas: "on" }).connect(serverSide);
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
  for (const [name, args] of [["show_on_wall", { version: 1 }], ["get_wall_answers", {}]] as const) {
    const reply = await request("tools/call", { name, arguments: args });
    assert.equal(reply.result?.content[0].text, lockedToolWhy, name);
  }
  assert.deepEqual(api.calls, []);
});
