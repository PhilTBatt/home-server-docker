import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import { InMemoryTransport, LATEST_PROTOCOL_VERSION } from "@modelcontextprotocol/server";
import { ApiReplied, createApiGet, cutShortWords, mostReplyBytes, notJsonWords, slowWords, tooBigWords, unreachedWords, type ApiGet, type ApiPost } from "./api.js";
import { readConfig } from "./config.js";
import { buildServer, lockdownCheck, lockdownTool, lockedToolWhy, lockUnknownWhy, type LockState } from "./tools.js";

afterEach(() => {
  mock.restoreAll();
});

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

test("only a 404 (LOCKDOWN off) or a 200 that says locked false is open; locked true is locked; a timeout, an error, any other status or any other body can't be read, so the tools stay shut", async () => {
  let answer: () => unknown = () => ({ locked: true });
  const asked: string[] = [];
  const check = lockdownCheck(async (path) => {
    asked.push(path);
    return answer();
  });
  const replied = (status: number, why = "") => () => {
    throw new ApiReplied(status, `The API replied ${status} to /lockdown${why}`);
  };
  const failed = (words: string) => () => {
    throw new Error(words);
  };
  assert.equal(await check(), "locked");
  answer = () => ({ locked: true, since: "2026-11-30T21:00:00.000Z", by: "voice", unreadable: true, confirm: true });
  assert.equal(await check(), "locked");
  for (const open of [() => ({ locked: false }), () => ({ locked: false, since: null, by: null, unreadable: false, confirm: true }), replied(404, ": Lockdown is switched off"), replied(404)]) {
    answer = open;
    assert.equal(await check(), "open");
  }
  const unreadable = [() => ({ locked: "yes" }), () => ({ locked: "false" }), () => ({ locked: 0 }), () => ({ locked: null }), () => ({}), () => ({ Locked: false }), () => null, () => undefined, () => [], () => [{ locked: false }], () => "false", () => false, replied(500), replied(401, ": Unauthorized"), replied(403), replied(423), replied(429), replied(502), replied(503), failed(slowWords), failed(unreachedWords), failed(notJsonWords), failed(tooBigWords), failed(cutShortWords), failed("The API replied 404 to /lockdown: Lockdown is switched off")];
  for (const [at, other] of unreadable.entries()) {
    answer = other;
    assert.equal(await check(), "unknown", `case ${at}`);
  }
  assert.ok(asked.length === unreadable.length + 6 && asked.every((path) => path === "/lockdown"));
});

test("the same through the real reader: a 404 and locked false open, locked true locks, and a 500, a 401, a page that isn't JSON, a reply that's too big, an API that can't be reached or doesn't answer in time all keep the tools shut", async () => {
  const check = lockdownCheck(createApiGet("test-token", 50));
  const cases: Array<[() => Promise<Response>, LockState]> = [
    [async () => new Response(JSON.stringify({ error: "Lockdown is switched off" }), { status: 404 }), "open"],
    [async () => new Response(JSON.stringify({ locked: false, since: null, by: null, unreadable: false }), { status: 200 }), "open"],
    [async () => new Response(JSON.stringify({ locked: true, since: "2026-11-30T21:00:00.000Z", by: "phone", unreadable: false }), { status: 200 }), "locked"],
    [async () => new Response(JSON.stringify({ error: "Internal Server Error" }), { status: 500 }), "unknown"],
    [async () => new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 }), "unknown"],
    [async () => new Response("<html>locked: false</html>", { status: 200 }), "unknown"],
    [async () => new Response(JSON.stringify({ locked: false, pad: "x".repeat(mostReplyBytes) }), { status: 200 }), "unknown"],
    [async () => new Response(JSON.stringify({ locked: "false" }), { status: 200 }), "unknown"],
    [async () => {
      throw new TypeError("fetch failed");
    }, "unknown"],
  ];
  for (const [at, [reply, state]] of cases.entries()) {
    mock.restoreAll();
    mock.method(globalThis, "fetch", reply);
    assert.equal(await check(), state, `case ${at}`);
  }
  mock.restoreAll();
  mock.method(globalThis, "fetch", (_input: unknown, init?: RequestInit) => new Promise<Response>((_resolve, reject) => init?.signal?.addEventListener("abort", () => reject(init.signal?.reason))));
  const started = Date.now();
  assert.equal(await check(), "unknown");
  assert.ok(Date.now() - started < 2_000);
  mock.restoreAll();
});

test("when the hub can't be asked, every other tool is refused before it asks anything, in words that say the hub couldn't be asked and not that it's locked down, and get_lockdown is still tried", async () => {
  const { call, list, api } = await connect(() => "unknown");
  const names = (await list()).map((one) => one.name).filter((name) => name !== lockdownTool);
  const args: Record<string, Record<string, unknown>> = { run_chore: { job: "run-tests" }, set_reminder: { text: "Stretch", at: "2026-01-31T07:00:00Z" }, open_wall_page: { page: "server" } };
  for (const name of ["get_status", "get_mode", "run_chore", "set_reminder", "spotify_pause", "open_wall_page", "get_catch_up", "wall_back"]) {
    assert.ok(names.includes(name), name);
    const reply = await call(name, args[name] ?? {});
    assert.deepEqual([reply.result?.isError, reply.result?.content[0].text], [true, lockUnknownWhy], name);
  }
  assert.deepEqual(api.calls, []);
  assert.equal((await call(lockdownTool)).result?.isError, undefined);
  assert.deepEqual(api.calls, ["GET /lockdown"]);
  assert.equal(lockUnknownWhy, "The hub couldn't be asked whether it's locked down, so its tools are paused for Claude Code and Jarvis until it answers. Only get_lockdown works (and stop_door, which stops a moving door): try again in a minute, and say the hub isn't answering rather than that it's locked down.");
  assert.notEqual(lockUnknownWhy, lockedToolWhy);
});

test("stop_door is never refused: locked, or with the lockdown unreadable, it goes straight to the hub without asking first, while the door's other tools stay shut", async () => {
  for (const state of ["locked", "unknown", "open"] as const) {
    const { call, api } = await connect(() => state);
    assert.equal((await call("stop_door")).result?.isError, undefined, state);
    assert.deepEqual(api.calls, ["POST /door/stop"], state);
    if (state === "open") continue;
    for (const name of ["open_door", "get_door"]) assert.equal((await call(name)).result?.isError, true, `${name} ${state}`);
    assert.deepEqual(api.calls, ["POST /door/stop"], state);
  }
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
  await buildServer(api.get, api.post, true, api.get, async () => ({}), { lockdown: async () => "locked", canvas: "on" }).connect(serverSide);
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
