import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import type { Caller } from "../../caller.js";
import { createJarvisDesk } from "./jarvis.js";
import { createLoudnessStore, levelFreshMs, mostPostsPerSecond, readLevel, screenSeenMs } from "./loudness.js";
import { barsOff, levelBodyLimit, levelsByJarvis, loudness, tooManyLevels } from "./loudness-routes.js";

test("a level is a whole number from 0 to 100, or null, and nothing else may come with it", () => {
  for (const level of [0, 1, 55, 100, null]) assert.deepEqual(readLevel({ level }), { level });
  for (const body of [null, [], "5", 5, {}, { level: 101 }, { level: -1 }, { level: 2.5 }, { level: "5" }, { level: true }, { level: Number.NaN }, { level: 5, text: "hello" }, { loud: 5 }]) assert.ok("refused" in readLevel(body), JSON.stringify(body));
});

test("the store gives the last level for a second, nothing while muted, and forgets a level a mute came after", () => {
  const store = createLoudnessStore();
  assert.deepEqual(store.read(0, false), { level: null });
  store.take(30, 10, false);
  assert.deepEqual(store.read(10, false), { level: 30 });
  assert.deepEqual(store.read(10 + levelFreshMs, false), { level: 30 });
  assert.deepEqual(store.read(11 + levelFreshMs, false), { level: null });
  store.take(60, 5_000, true);
  assert.deepEqual(store.read(5_000, false), { level: null }, "a level sent while muted isn't kept");
  store.take(70, 6_000, false);
  assert.deepEqual(store.read(6_000, true), { level: null });
  assert.deepEqual(store.read(6_001, false), { level: null });
  store.take(80, 7_000, false);
  store.take(null, 7_100, false);
  assert.deepEqual(store.read(7_100, false), { level: null }, "null from Jarvis clears it");
  assert.deepEqual(store.read(6_000, false), { level: null });
});

test("Jarvis is wanted only while a screen read in the last 5 seconds, and at most 20 levels a second are taken", () => {
  const store = createLoudnessStore();
  assert.equal(store.wanted(0), false);
  store.read(1_000, false);
  assert.equal(store.wanted(1_000 + screenSeenMs - 1), true);
  assert.equal(store.wanted(1_000 + screenSeenMs), false);
  for (let i = 0; i < mostPostsPerSecond; i++) assert.equal(store.take(i, 2_000 + i, false), "kept");
  assert.equal(store.take(1, 2_500, false), "busy");
  assert.equal(store.take(1, 3_000, false), "kept");
  assert.deepEqual(store.tally(), { posts: mostPostsPerSecond + 1, reads: 1, busy: 1, mutedDrops: 0 });
  assert.deepEqual(store.tally(), { posts: 0, reads: 0, busy: 0, mutedDrops: 0 });
});

async function routes(on = true) {
  let at = 1_000;
  const logs: unknown[] = [];
  const desk = createJarvisDesk();
  const app = Fastify({ logger: { level: "info", stream: { write: (line: string) => void logs.push(JSON.parse(line)) } } });
  app.decorateRequest("caller", "none");
  app.addHook("onRequest", async (request) => void (request.caller = (request.headers["x-test-caller"] as Caller | undefined) ?? "jarvis"));
  await app.register(loudness, { on, desk, now: () => at, tallyMs: 60_000 });
  return { app, desk, logs, step: (ms: number) => (at += ms), at: () => at };
}

test("off, both routes are a 404 that says so", async () => {
  const { app } = await routes(false);
  assert.deepEqual([(await app.inject({ method: "GET", url: "/wall/loudness" })).statusCode, (await app.inject({ method: "GET", url: "/wall/loudness" })).json()], [404, barsOff]);
  assert.equal((await app.inject({ method: "POST", url: "/wall/loudness", payload: { level: 3 } })).statusCode, 404);
  await app.close();
});

test("the API's real answers have these keys and types, and each request logs nothing, with one count line a minute", async () => {
  const { app, desk, logs, at } = await routes();
  desk.report({ activity: "waiting", muted: false, heard: null, said: null, lookUp: null }, at());
  const posted = await app.inject({ method: "POST", url: "/wall/loudness", payload: { level: 64 } });
  assert.deepEqual([posted.statusCode, posted.json()], [200, { wanted: false }]);
  const read = await app.inject({ method: "GET", url: "/wall/loudness" });
  assert.deepEqual([read.statusCode, read.json(), read.headers["cache-control"]], [200, { level: 64 }, "no-store"]);
  assert.deepEqual(Object.keys(read.json()), ["level"]);
  assert.equal(typeof read.json().level, "number");
  assert.deepEqual((await app.inject({ method: "POST", url: "/wall/loudness", payload: { level: 10 } })).json(), { wanted: true });
  assert.equal((await app.inject({ method: "POST", url: "/wall/loudness", payload: `{"level":${"1".repeat(levelBodyLimit)}}`, headers: { "content-type": "application/json" } })).statusCode, 413);
  assert.deepEqual(logs, []);
  await app.close();
  assert.equal(logs.length, 1);
  assert.deepEqual((logs[0] as { musicBars: unknown }).musicBars, { posts: 2, reads: 1, busy: 0, mutedDrops: 0 });
});

test("more than 20 levels in a second is a 429, and the mute Jarvis last reported always wins", async () => {
  const { app, desk, at, step } = await routes();
  desk.report({ activity: "waiting", muted: true, heard: null, said: null, lookUp: null }, at());
  assert.equal((await app.inject({ method: "POST", url: "/wall/loudness", payload: { level: 90 } })).statusCode, 200);
  assert.deepEqual((await app.inject({ method: "GET", url: "/wall/loudness" })).json(), { level: null });
  step(1_000);
  for (let i = 0; i < mostPostsPerSecond; i++) await app.inject({ method: "POST", url: "/wall/loudness", payload: { level: 1 } });
  const busy = await app.inject({ method: "POST", url: "/wall/loudness", payload: { level: 1 } });
  assert.deepEqual([busy.statusCode, busy.json()], [429, tooManyLevels]);
  await app.close();
});

test("a minute with no screen reading logs nothing, and nulls from Jarvis aren't counted as posts", async () => {
  const { app, desk, logs, at } = await routes();
  desk.report({ activity: "waiting", muted: false, heard: null, said: null, lookUp: null }, at());
  for (let i = 0; i < 3; i++) await app.inject({ method: "POST", url: "/wall/loudness", payload: { level: 40 } });
  await app.inject({ method: "POST", url: "/wall/loudness", payload: { level: null } });
  await app.close();
  assert.deepEqual(logs, [], "posts with no reads log no line");
  const store = createLoudnessStore();
  store.take(null, 0, false);
  store.take(5, 1, false);
  store.read(2, false);
  assert.deepEqual(store.tally(), { posts: 1, reads: 1, busy: 0, mutedDrops: 0 });
});

test("only Jarvis, or the hub's token he uses without his own, says how loud the music is: the phone's login and the wall's token are refused, and the wall still reads", async () => {
  const { app, desk, at } = await routes();
  desk.report({ activity: "waiting", muted: false, heard: null, said: null, lookUp: null }, at());
  const post = (caller: Caller, level: number) => app.inject({ method: "POST", url: "/wall/loudness", headers: { "x-test-caller": caller }, payload: { level } });
  for (const caller of ["login", "wall", "deckbuilder", "location", "none"] as Caller[]) {
    const refused = await post(caller, 90);
    assert.deepEqual([refused.statusCode, refused.json()], [403, levelsByJarvis], caller);
  }
  assert.deepEqual((await app.inject({ method: "GET", url: "/wall/loudness", headers: { "x-test-caller": "wall" } })).json(), { level: null });
  assert.equal((await post("jarvis", 40)).statusCode, 200);
  assert.equal((await post("hub", 41)).statusCode, 200);
  assert.deepEqual((await app.inject({ method: "GET", url: "/wall/loudness", headers: { "x-test-caller": "wall" } })).json(), { level: 41 });
  await app.close();
});
