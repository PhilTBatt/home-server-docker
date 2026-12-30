import { failed, hubToolsOffWhy, offInHubWhy } from "./manner.js";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { readConfig } from "./config.js";
import { hubOffNote, type CodeWordReply } from "./code-words.js";
import { explainAction, explainDoneNote, explainedReply, explainFailedSay, explaining, explainOffNote, explainSlowReply, explainStartedReply } from "./explain.js";
import { switchesOf } from "./switches.js";

const base = { ANTHROPIC_API_KEY: "sk-ant-test-key", JARVIS_LOG: "off" };
const id = "0123456789abcdef";

async function standIn(handle: (request: IncomingMessage, response: ServerResponse) => void) {
  const calls: string[] = [];
  const server = createServer((request, response) => {
    calls.push(`${request.method} ${request.url} ${request.headers.authorization ?? ""}`);
    handle(request, response);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { calls, url, close: () => new Promise<void>((resolve) => server.close(() => resolve())) };
}

function json(response: ServerResponse, status: number, body: unknown) {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
}

const noWait = async () => {};

test("JARVIS_EXPLAIN is left out unless on, must be on or off, needs the hub's tools, and is one of his switches", () => {
  assert.ok(!("explain" in readConfig(base)));
  assert.equal(readConfig({ ...base, API_TOKEN: "t", JARVIS_EXPLAIN: " on " }).explain, true);
  assert.throws(() => readConfig({ ...base, JARVIS_EXPLAIN: "yes" }), { message: 'JARVIS_EXPLAIN must be on or off, not "yes"' });
  assert.throws(() => readConfig({ ...base, JARVIS_EXPLAIN: "on" }), /needs his login for the hub, and there's no API_TOKEN\./);
  assert.equal(switchesOf(readConfig(base)).JARVIS_EXPLAIN, "off");
});

test("asking posts /explain with the hub's token, then reads that id until it's done, and says the explanation", async () => {
  let reads = 0;
  const hub = await standIn((request, response) => {
    if (request.method === "POST") return json(response, 200, { id, askedAt: "2026-11-29T12:00:00.000Z", facts: 20 });
    reads++;
    json(response, 200, reads < 3 ? { id, state: "running", explanation: null, why: null } : { id, state: "done", explanation: "Caddy keeps\nrestarting.\u202e", why: null });
  });
  const action = explainAction("hub-token", { url: hub.url, wait: noWait });
  const started = await action.start(AbortSignal.timeout(2_000));
  assert.deepEqual(started, { id });
  assert.deepEqual(await action.wait(id, AbortSignal.timeout(2_000)), { say: "Caddy keeps restarting.", note: explainDoneNote });
  assert.deepEqual(hub.calls, ["POST /explain Bearer hub-token", ...Array.from({ length: 3 }, () => `GET /explain/${id} Bearer hub-token`)]);
  await hub.close();
});

test("a failed explanation says so, with the hub's fixed reason as a note", () => {
  assert.deepEqual(explainedReply({ state: "failed", explanation: null, why: "claude -p gave no answer" }), { say: failed(explainFailedSay, "The look didn't finish."), note: "claude -p gave no answer" });
  assert.deepEqual(explainedReply({ state: "done", explanation: "  " }), { say: failed(explainFailedSay, "The look didn't finish."), note: "the hub didn't say why" });
  assert.equal(explainedReply({ state: "running" }), null);
  assert.equal(explainedReply({ state: "odd" }), null);
});

test("off in the hub, busy, unreachable or with no hub tools, it says it couldn't and why, and never waits", async () => {
  const off = await standIn((_request, response) => json(response, 404, { error: "Explaining is switched off: set EXPLAIN to on in api/.env (it needs CHORES=on and the runner)" }));
  assert.deepEqual(await explainAction("t", { url: off.url }).start(AbortSignal.timeout(2_000)), { say: failed(explainFailedSay, offInHubWhy), note: explainOffNote });
  await off.close();
  const busy = await standIn((_request, response) => json(response, 409, { error: "run-tests is already running, since 2026-11-29T12:00:00Z: one at a time" }));
  const said = await explainAction("t", { url: busy.url }).start(AbortSignal.timeout(2_000));
  assert.ok("say" in said && said.say.startsWith("Something's already running"));
  await busy.close();
  const gone = await explainAction("t", { url: "http://127.0.0.1:9" }).start(AbortSignal.timeout(2_000));
  assert.ok("note" in gone && gone.note?.startsWith("couldn't reach the hub"));
  assert.deepEqual(await explainAction(null).start(AbortSignal.timeout(2_000)), { say: failed(explainFailedSay, hubToolsOffWhy), note: hubOffNote });
});

test("waiting gives up after its most and points to the phone page", async () => {
  let clock = 0;
  const hub = await standIn((_request, response) => json(response, 200, { id, state: "running" }));
  const reply = await explainAction("t", { url: hub.url, wait: async () => void (clock += 5_000), now: () => clock, mostMs: 20_000 }).wait(id, AbortSignal.timeout(2_000));
  assert.deepEqual(reply, explainSlowReply);
  assert.equal(hub.calls.length, 4);
  await hub.close();
});

test("explaining says it's started before the wait, and only the answer after", async () => {
  const said: CodeWordReply[] = [];
  await explaining({ start: async () => ({ id }), wait: async () => ({ say: "All fine." }) }, AbortSignal.timeout(1_000), async (reply) => void said.push(reply));
  assert.deepEqual(said, [explainStartedReply, { say: "All fine." }]);
  const refused: CodeWordReply[] = [];
  await explaining({ start: async () => ({ say: "No." }), wait: async () => assert.fail("never waits") }, AbortSignal.timeout(1_000), async (reply) => void refused.push(reply));
  assert.deepEqual(refused, [{ say: "No." }]);
});

test("the explain files write invisible characters as escapes, never raw", async () => {
  for (const name of ["explain.ts", "explain.test.ts"]) {
    const text = await readFile(new URL(`../src/${name}`, import.meta.url), "utf8");
    assert.equal(/[\u007f-\u009f\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff\ufffd]/.test(text), false, name);
  }
});
