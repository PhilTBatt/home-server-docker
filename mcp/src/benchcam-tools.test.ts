import assert from "node:assert/strict";
import { test } from "node:test";
import { InMemoryTransport, LATEST_PROTOCOL_VERSION } from "@modelcontextprotocol/server";
import { ApiReplied, type ApiPost } from "./api.js";
import { benchAskTool, benchAskTools, benchAsks, benchOff, benchSayIt, benchShut, benchWaitMs, noBenchOpen } from "./benchcam-tools.js";
import { buildServer, loadLater } from "./tools.js";

type Reply = { id: number; result?: { tools?: { name: string; description?: string; _meta?: unknown }[]; content?: Array<{ type: string; text: string }>; isError?: boolean }; error?: { message: string } };

async function served(slowPost: ApiPost, only: ReadonlySet<string> | null = new Set(benchAskTools), actions = true) {
  const [client, serverSide] = InMemoryTransport.createLinkedPair();
  const waiting = new Map<number, (reply: Reply) => void>();
  client.onmessage = (message) => waiting.get((message as Reply).id)?.(message as Reply);
  const never = async () => assert.fail("not the quick one");
  await buildServer(never, never, actions, never, never, { slowPost, ...(only === null ? {} : { only }), first: new Set(["get_status"]) }).connect(serverSide);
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
  return { tools: (await request("tools/list")).result?.tools ?? [], call: async (args: Record<string, unknown>) => request("tools/call", { name: "bench_ask", arguments: args }) };
}

const textOf = (reply: Reply) => JSON.parse(reply.result?.content?.[0]?.text ?? "null") as unknown;

test("bench_ask is Jarvis's alone, actions or not, looked up rather than always loaded, and says when not to use it", async () => {
  for (const actions of [true, false]) {
    const { tools } = await served(async () => ({}), null, actions);
    assert.ok(!tools.some((tool) => tool.name === "bench_ask"), "Claude Code is never offered it");
    const his = await served(async () => ({}), new Set(benchAskTools), actions);
    assert.deepEqual(his.tools.map((tool) => [tool.name, tool._meta]), [["bench_ask", loadLater]]);
  }
  for (const words of [/only while a line from your own code says he's building on camera/, /only when his question is about what's in front of him/, /Never use it for what the drawn circuit in that line already answers/, /ask once for a question/]) assert.match(benchAskTool.description, words);
  assert.match(benchSayIt, /never say it's safe/);
  assert.equal(benchWaitMs, 58_000, "inside the minute the tool's client waits");
});

test("it asks the bench once with what he said, and gives back the hub's own words", async () => {
  const asked: unknown[] = [];
  const { call } = await served(async (path, body) => (asked.push([path, body]), { say: "The blue one's a hole out: it's in c14, it wants c15.", did: "looked" }));
  assert.deepEqual(textOf(await call({ ask: "step", said: "is the blue one in the right place" })), { say: "The blue one's a hole out: it's in c14, it wants c15.", how: benchSayIt });
  for (const ask of benchAsks) await call({ ask });
  assert.deepEqual(asked.slice(0, 2), [["/benchcam/ask", { ask: "step", said: "is the blue one in the right place" }], ["/benchcam/ask", { ask: "step" }]]);
  assert.equal(asked.length, 1 + benchAsks.length);
  for (const bad of [{}, { ask: "photo" }, { ask: "step", said: "" }, { ask: "step", said: "x".repeat(201) }, { ask: "step", more: 1 }]) {
    const reply = await call(bad);
    assert.ok(reply.error !== undefined || reply.result?.isError === true, JSON.stringify(bad));
  }
  assert.equal(asked.length, 1 + benchAsks.length, "nothing odd reached the hub");
});

test("with the bench shut, for guests or in a lockdown, it says so plainly and looks at nothing", async () => {
  for (const [status, problem] of [[404, noBenchOpen], [409, benchShut], [423, benchShut]] as const) {
    const { call } = await served(async () => {
      throw new ApiReplied(status, "no");
    });
    assert.deepEqual(textOf(await call({ ask: "board" })), { problem });
  }
  const off = await served(async () => {
    throw new ApiReplied(404, "The API replied 404 to /benchcam/ask: The bench camera is switched off: set BENCH_CAMERA=on in api/.env");
  });
  assert.deepEqual(textOf(await off.call({ ask: "step" })), { problem: benchOff });
  assert.match(benchOff, /in Switches on his phone/, "what the phone's page calls it");
  const { call } = await served(async () => ({ odd: true }));
  assert.deepEqual(textOf(await call({ ask: "board" })), { problem: "The hub's answer couldn't be read" });
  const broken = await served(async () => {
    throw new ApiReplied(500, "The API replied 500 to /benchcam/ask");
  });
  assert.equal((await broken.call({ ask: "board" })).result?.isError, true);
});
