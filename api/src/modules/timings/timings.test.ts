import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import type { Caller } from "../../caller.js";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { timingsByJarvis, timingsOff, timingsRoutes } from "./routes.js";
import { averagesOf, createTimings, mostAnswers, readTimings, stageIds, staleMs, timingsShape, waitOf, type TimedAnswer } from "./timings.js";

const answer = (more: Partial<TimedAnswer> = {}): TimedAnswer => ({ at: "2026-11-29T12:00:00.000Z", wake: 120, recording: 2400, whisper: 600, claude: 1500, sentence: 300, kokoro: 400, playback: 50, ...more });
const at = new Date("2026-11-29T12:05:00.000Z");
const env: Record<string, string> = { API_TOKEN: "test-token-0123456789abcdef0123456789", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", QBIT_API_KEY: "k", JELLYFIN_API_KEY: "k", LOGIN_GUARD: "off", NTFY_TOPIC: "test-topic", WALL_SPEAKING: "wobble" };
for (const key of ["ALERTS", "HEARTBEAT", "DAILY_SUMMARY", "MEMORY_INBOX", "MEMORY_UPLOAD", "DEALS", "FIND_PHONE", "TRAINS", "TRAIN_ALERTS", "EXPIRY_ALERTS", "WATCHERS", "CATCH_UP", "MODES", "REMINDERS", "CHORES", "SESSIONS", "SPOTIFY", "TALK", "PROJECTOR", "EVENTS", "MORNING", "SWITCHES"]) env[key] = "off";
const hub = { authorization: `Bearer ${env.API_TOKEN}` };
const wall = { authorization: `Bearer ${env.WALL_TOKEN}` };

test("the stages are the seven Jarvis times, in the order a spoken question goes through him", () => {
  assert.deepEqual(stageIds, ["wake", "recording", "whisper", "claude", "sentence", "kokoro", "playback"]);
});

test("readTimings takes up to 20 answers, each an ISO time and every stage as whole milliseconds or null", () => {
  assert.deepEqual(readTimings({ answers: [] }), []);
  assert.deepEqual(readTimings({ answers: [answer(), answer({ wake: null, recording: null, whisper: null })] }), [answer(), answer({ wake: null, recording: null, whisper: null })]);
  assert.equal(readTimings({ answers: Array.from({ length: mostAnswers }, () => answer()) })?.length, 20);
});

test("readTimings refuses anything else: more than 20, extra or missing keys, words, fractions, negatives, huge numbers and odd times", () => {
  const { kokoro: _gone, ...missing } = answer();
  const refused: unknown[] = [
    null,
    [],
    "timings",
    {},
    { answers: [], extra: 1 },
    { answers: Array.from({ length: mostAnswers + 1 }, () => answer()) },
    { answers: [{ ...answer(), text: "what's the time" }] },
    { answers: [missing] },
    { answers: [answer({ claude: 1.5 })] },
    { answers: [answer({ claude: -1 })] },
    { answers: [answer({ claude: 600_001 })] },
    { answers: [{ ...answer(), claude: "1500" }] },
    { answers: [answer({ at: "yesterday" })] },
    { answers: [answer({ at: "2026-13-45T99:00:00.000Z" })] },
    { answers: ["answer"] },
  ];
  for (const body of refused) assert.equal(readTimings(body), null, JSON.stringify(body));
});

test("the wait after you stop talking adds Whisper, Claude, the first sentence, Kokoro and playback, only when all five are known", () => {
  assert.equal(waitOf(answer()), 600 + 1500 + 300 + 400 + 50);
  assert.equal(waitOf(answer({ kokoro: null })), null, "a typed or unspoken answer has no wait");
});

test("averages are per stage, over the answers that had that stage, rounded to whole milliseconds, with how many there were", () => {
  const averages = averagesOf([answer(), answer({ claude: 2000, wake: null }), answer({ claude: 1001, wake: null, recording: null, whisper: null })]);
  assert.equal(averages.answers, 3);
  assert.deepEqual(averages.stages.find((stage) => stage.id === "claude"), { id: "claude", ms: 1500, count: 3 });
  assert.deepEqual(averages.stages.find((stage) => stage.id === "wake"), { id: "wake", ms: 120, count: 1 });
  assert.deepEqual(averages.stages.find((stage) => stage.id === "whisper"), { id: "whisper", ms: 600, count: 2 });
  assert.deepEqual(averages.wait, { ms: Math.round((2850 + 3350) / 2), count: 2 });
  assert.deepEqual(averagesOf([]), { answers: 0, stages: stageIds.map((id) => ({ id, ms: null, count: 0 })), wait: { ms: null, count: 0 } });
});

test("the store keeps only the last list Jarvis told it, says when, and is stale after 15 minutes", () => {
  const timings = createTimings();
  assert.deepEqual(timings.view(at), { answers: [], averages: averagesOf([]), toldAt: null, stale: false });
  assert.equal(timings.summary(at), null);
  timings.tell([answer({ claude: 999 })], at);
  timings.tell([answer()], at);
  assert.deepEqual(timings.view(at).answers, [answer()]);
  assert.equal(timings.view(at).toldAt, at.toISOString());
  assert.deepEqual(timings.summary(new Date(at.getTime() + 60_000)), { averages: averagesOf([answer()]), ageMs: 60_000, stale: false });
  assert.equal(timings.view(new Date(at.getTime() + staleMs + 1)).stale, true);
  assert.equal(timings.summary(new Date(at.getTime() + staleMs + 1))?.stale, true);
});

test("the routes take a good list, refuse a bad one with the shape, and are 404s saying how to switch them on when off", async () => {
  const on = Fastify();
  on.decorateRequest("caller", "none");
  on.addHook("onRequest", async (request) => void (request.caller = (request.headers["x-test-caller"] as Caller | undefined) ?? "jarvis"));
  await on.register(timingsRoutes, { prefix: "/timings", timings: createTimings(), now: () => at });
  const told = await on.inject({ method: "POST", url: "/timings", payload: { answers: [answer()] } });
  assert.deepEqual([told.statusCode, told.json()], [200, { kept: 1 }]);
  const bad = await on.inject({ method: "POST", url: "/timings", payload: { answers: [{ ...answer(), words: "hello" }] } });
  assert.deepEqual([bad.statusCode, bad.json()], [400, { error: timingsShape }]);
  const read = await on.inject({ method: "GET", url: "/timings" });
  assert.deepEqual([read.statusCode, read.headers["cache-control"], read.json().answers], [200, "no-store", [answer()]]);
  const off = Fastify();
  off.decorateRequest("caller", "none");
  off.addHook("onRequest", async (request) => void (request.caller = (request.headers["x-test-caller"] as Caller | undefined) ?? "jarvis"));
  await off.register(timingsRoutes, { prefix: "/timings" });
  for (const method of ["GET", "POST"] as const) {
    const reply = await off.inject({ method, url: "/timings", payload: method === "POST" ? { answers: [] } : undefined });
    assert.deepEqual([reply.statusCode, reply.json()], [404, timingsOff]);
  }
});

test("TIMINGS is left out of the settings unless set to on, and anything else is refused in the usual words", () => {
  assert.equal("timings" in readConfig(env), false);
  assert.equal("timings" in readConfig({ ...env, TIMINGS: "off" }), false);
  assert.deepEqual(readConfig({ ...env, TIMINGS: "on" }).timings, { on: true });
  assert.throws(() => readConfig({ ...env, TIMINGS: "yes" }), { message: "Settings in api/.env with a value that isn't allowed: TIMINGS (off or on)" });
});

test("in the app, only the hub's token tells and reads /timings, and the how page carries the averages only with TIMINGS on", async () => {
  const app = await buildApp({ logger: false, config: readConfig({ ...env, TIMINGS: "on" }) });
  for (const auth of [{ headers: wall }, { cookies: { wall_token: env.WALL_TOKEN } }, {}]) {
    assert.equal((await app.inject({ method: "POST", url: "/timings", payload: { answers: [answer()] }, ...auth })).statusCode, 401);
    assert.equal((await app.inject({ method: "GET", url: "/timings", ...auth })).statusCode, 401);
  }
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "how", by: "words" } })).statusCode, 200);
  const before = (await app.inject({ method: "GET", url: "/wall/pages/how", headers: wall })).json().details;
  assert.equal(before.timings, null, "on, but nothing told yet");
  assert.equal((await app.inject({ method: "POST", url: "/timings", headers: hub, payload: { answers: [answer(), answer({ claude: 2500 })] } })).statusCode, 200);
  const after = (await app.inject({ method: "GET", url: "/wall/pages/how", headers: wall })).json().details;
  assert.deepEqual(Object.keys(after.timings).sort(), ["ageMs", "averages", "stale"]);
  assert.deepEqual(after.timings.averages.stages.find((stage: { id: string }) => stage.id === "claude"), { id: "claude", ms: 2000, count: 2 });
  assert.equal(typeof after.timings.ageMs, "number");
  assert.equal(after.timings.stale, false);
  assert.ok(!JSON.stringify(after.timings).includes("2026-11-29"), "the wall gets averages, never the answers' times");
  const off = await buildApp({ logger: false, config: readConfig(env) });
  assert.equal((await off.inject({ method: "GET", url: "/timings", headers: hub })).statusCode, 404);
  assert.equal((await off.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "how", by: "words" } })).statusCode, 200);
  assert.equal("timings" in (await off.inject({ method: "GET", url: "/wall/pages/how", headers: wall })).json().details, false, "off means the page is exactly as before");
});

test("only Jarvis's token, or the hub's he uses without his own, tells /timings: the phone's login is refused and still reads, and the wall's token never gets in", async () => {
  const jarvisToken = "test-jarvis-token-0123456789abcdef01";
  const app = await buildApp({ logger: false, config: readConfig({ ...env, TIMINGS: "on", JARVIS_API_TOKEN: jarvisToken }) });
  const tell = (auth: Record<string, unknown>) => app.inject({ method: "POST", url: "/timings", payload: { answers: [answer()] }, ...auth });
  const login = await tell({ cookies: { hub_token: env.API_TOKEN } });
  assert.deepEqual([login.statusCode, login.json()], [403, timingsByJarvis]);
  assert.equal((await tell({ headers: wall })).statusCode, 401);
  assert.equal((await tell({ cookies: { wall_token: env.WALL_TOKEN } })).statusCode, 401);
  assert.deepEqual((await app.inject({ method: "GET", url: "/timings", cookies: { hub_token: env.API_TOKEN } })).json().answers, []);
  assert.deepEqual((await tell({ headers: { authorization: `Bearer ${jarvisToken}` } })).json(), { kept: 1 });
  assert.deepEqual((await tell({ headers: hub })).json(), { kept: 1 });
  assert.equal((await app.inject({ method: "GET", url: "/timings", cookies: { hub_token: env.API_TOKEN } })).json().answers.length, 1);
});
