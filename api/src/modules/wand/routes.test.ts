import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import { createJarvisDesk } from "../wall/jarvis.js";
import { notOpenNow, noPageDetails, pageDetailsFailed, privateInGuest } from "../wall/routes.js";
import { flickNeedsPage, gestureWrong, moveWrong } from "./wand.js";
import { afterWrong, mostWaiting, nothingToTake, screenWrong, tooManyGestures, tooManyMoves, wand, wandOff } from "./routes.js";
import { createWand } from "./wand.js";

async function buildApp(options: { on?: boolean; privatePages?: string[]; mode?: string | null; logs?: string[]; waitMs?: number; activeMs?: number; tallyMs?: number; details?: Partial<Record<string, () => Promise<unknown>>> } = {}) {
  const clock = { at: 1_000_000 };
  const desk = createJarvisDesk();
  const mode = { now: options.mode ?? null };
  const kept = createWand({ activeMs: options.activeMs });
  const app = Fastify(options.logs === undefined ? {} : { logger: { level: "info", stream: { write: (line: string) => void options.logs?.push(line) } } });
  const details = options.details ?? { server: async () => ({ nodes: 3 }), deals: async () => ({ count: 2 }), brain: async () => ({ notes: 1 }), alerts: async () => Promise.reject(new Error("no")) };
  app.register(wand, { on: options.on ?? true, desk, privatePages: options.privatePages ?? [], mode: () => mode.now, pageDetails: details, wand: kept, now: () => clock.at, waitMs: options.waitMs ?? 40, tallyMs: options.tallyMs });
  await app.ready();
  return { app, clock, desk, mode, kept };
}

const move = (app: Awaited<ReturnType<typeof buildApp>>["app"], seq: number, x = 0, y = 0) => app.inject({ method: "POST", url: "/wand/move", payload: { seq, x, y } });
const gesture = (app: Awaited<ReturnType<typeof buildApp>>["app"], payload: object) => app.inject({ method: "POST", url: "/wand/gesture", payload });

test("every route is a 404 that says so while WAND is off, even with a body that wouldn't parse", async () => {
  const { app, kept } = await buildApp({ on: false });
  for (const [method, url] of [["POST", "/wand/move"], ["POST", "/wand/gesture"], ["GET", "/wall/wand"], ["GET", "/wall/wand?after=-1&pointing=card:server"], ["GET", "/wand/state"], ["GET", "/wand/take"]] as const) {
    const response = await app.inject({ method, url, payload: method === "POST" ? { seq: 1, x: 0, y: 0 } : undefined });
    assert.deepEqual([response.statusCode, response.json()], [404, wandOff], url);
  }
  const broken = await app.inject({ method: "POST", url: "/wand/move", headers: { "content-type": "application/json" }, payload: "{" });
  assert.deepEqual([broken.statusCode, broken.json()], [404, wandOff]);
  assert.equal(kept.seq(), 0);
  assert.equal(kept.pointed(Date.now()), null);
  await app.close();
});

test("a move is checked, kept newest-first by seq, and the wall reads it straight away with after=-1", async () => {
  const { app } = await buildApp();
  assert.deepEqual((await move(app, 5, 0.5, -0.25)).json(), { seq: 1, kept: true });
  assert.deepEqual((await move(app, 4, 0.9, 0.9)).json(), { seq: 1, kept: false });
  for (const payload of [{ seq: 6, x: 2, y: 0 }, { seq: 6, x: 0 }, { seq: 6, x: 0, y: 0, why: "x" }, { seq: "6", x: 0, y: 0 }]) {
    const refused = await app.inject({ method: "POST", url: "/wand/move", payload });
    assert.deepEqual([refused.statusCode, refused.json()], [400, { error: moveWrong }], JSON.stringify(payload));
  }
  const big = await app.inject({ method: "POST", url: "/wand/move", payload: { seq: 1, x: 0, y: 0, pad: "x".repeat(400) } });
  assert.equal(big.statusCode, 413, "a move's body is tiny");
  const read = await app.inject({ method: "GET", url: "/wall/wand?after=-1" });
  assert.equal(read.headers["cache-control"], "no-store");
  assert.deepEqual(read.json(), { seq: 1, at: new Date(1_000_000).toISOString(), x: 0.5, y: -0.25, active: true, gestures: [] });
  await app.close();
});

test("more than 60 moves in a second are answered 429, and none of them is kept", async () => {
  const { app, clock } = await buildApp();
  for (let i = 0; i < 60; i++) {
    clock.at += 10;
    assert.equal((await move(app, i)).statusCode, 200);
  }
  const refused = await move(app, 100, 1, 1);
  assert.deepEqual([refused.statusCode, refused.json()], [429, tooManyMoves]);
  assert.equal((await app.inject({ method: "GET", url: "/wall/wand?after=-1" })).json().x, 0);
  clock.at += 1_000;
  assert.equal((await move(app, 101)).statusCode, 200);
  await app.close();
});

test("a waiting wall wakes as soon as a move comes, and otherwise answers after its wait with nothing new", async () => {
  const { app } = await buildApp({ waitMs: 5_000 });
  const started = Date.now();
  const waiting = app.inject({ method: "GET", url: "/wall/wand?after=0" });
  await new Promise((resolve) => setTimeout(resolve, 30));
  await move(app, 1, 0.1, 0.2);
  const woken = await waiting;
  assert.ok(Date.now() - started < 2_000, "woken by the move, not the 5 second wait");
  assert.deepEqual([woken.json().seq, woken.json().x], [1, 0.1]);
  await app.close();
  const quiet = (await buildApp({ waitMs: 60 })).app;
  const before = Date.now();
  const nothing = await quiet.inject({ method: "GET", url: "/wall/wand?after=0" });
  assert.ok(Date.now() - before >= 50);
  assert.equal(nothing.json().seq, 0);
  await quiet.close();
});

test("a wall waiting while the wand is aimed hears when it stops, without waiting out the long poll", async () => {
  const { app, clock } = await buildApp({ waitMs: 5_000, activeMs: 40 });
  await move(app, 1);
  const started = Date.now();
  clock.at += 40;
  const answer = await app.inject({ method: "GET", url: "/wall/wand?after=1" });
  assert.ok(Date.now() - started < 2_000);
  assert.deepEqual([answer.json().seq, answer.json().active], [2, false]);
  await app.close();
});

test("after, screen and pointing are checked; a pointing the hub doesn't know never blanks the wall's answer", async () => {
  const { app, kept, clock } = await buildApp();
  for (const after of ["abc", "-2", "1.5", "1".repeat(16)]) assert.deepEqual((await app.inject({ method: "GET", url: `/wall/wand?after=${after}` })).json(), afterWrong, after);
  assert.deepEqual((await app.inject({ method: "GET", url: "/wall/wand?after=-1&screen=Living%20Room" })).json(), screenWrong);
  const odd = await app.inject({ method: "GET", url: "/wall/wand?after=-1&pointing=item:jellyfin" });
  assert.equal(odd.statusCode, 200);
  assert.equal(kept.pointed(clock.at), null);
  await app.inject({ method: "GET", url: "/wall/wand?after=-1&pointing=card:server" });
  assert.deepEqual(kept.pointed(clock.at), { kind: "card", key: "server" });
  await app.close();
});

test("gestures are checked and given to the wall after the seq it saw, kept 10 seconds and the last 20", async () => {
  const { app, clock } = await buildApp();
  assert.deepEqual((await gesture(app, { seq: 1, kind: "tap" })).json(), { seq: 1, kept: true });
  assert.deepEqual((await gesture(app, { seq: 2, kind: "twist", turns: 0.25 })).json(), { seq: 2, kept: true });
  assert.deepEqual((await gesture(app, { seq: 2, kind: "twist", turns: 0.25 })).json(), { seq: 2, kept: false });
  assert.deepEqual((await gesture(app, { seq: 3, kind: "wave" })).json(), { error: gestureWrong });
  assert.deepEqual((await gesture(app, { seq: 3, kind: "flick-up" })).json(), { error: flickNeedsPage });
  assert.deepEqual((await app.inject({ method: "GET", url: "/wall/wand?after=1" })).json().gestures, [{ seq: 2, kind: "twist", turns: 0.25 }]);
  clock.at += 10_000;
  assert.deepEqual((await app.inject({ method: "GET", url: "/wall/wand?after=-1" })).json().gestures, []);
  for (let i = 10; i < 35; i++) {
    clock.at += 200;
    await gesture(app, { seq: i, kind: "hold-end" });
  }
  assert.equal((await app.inject({ method: "GET", url: "/wall/wand?after=-1" })).json().gestures.length, 20);
  await app.close();
});

test("more than 10 gestures in a second are answered 429", async () => {
  const { app } = await buildApp();
  for (let i = 0; i < 10; i++) assert.equal((await gesture(app, { seq: i, kind: "tap" })).statusCode, 200);
  assert.deepEqual([(await gesture(app, { seq: 99, kind: "tap" })).statusCode, (await gesture(app, { seq: 99, kind: "tap" })).json()], [429, tooManyGestures]);
  await app.close();
});

test("a flick up opens that page on the wall by wand, but a private one stays shut in guest mode", async () => {
  const { app, desk, clock, mode } = await buildApp({ privatePages: ["deals"] });
  const flung = await gesture(app, { seq: 1, kind: "flick-up", page: "server" });
  assert.deepEqual(flung.json(), { seq: 1, kept: true, open: "server", seconds: 120 });
  assert.deepEqual(desk.view(clock.at).page, { id: "server", tab: "server", by: "wand", ageMs: 0 });
  assert.equal((await gesture(app, { seq: 2, kind: "flick-up", page: "deals" })).statusCode, 200, "private pages open outside guest mode");
  mode.now = "guest";
  const refused = await gesture(app, { seq: 3, kind: "flick-up", page: "deals" });
  assert.deepEqual([refused.statusCode, refused.json()], [403, privateInGuest]);
  assert.equal((await app.inject({ method: "GET", url: "/wall/wand?after=-1" })).json().gestures.length, 2, "a refused flick never reaches the wall");
  const again = await gesture(app, { seq: 1, kind: "flick-up", page: "train" });
  assert.equal(again.json().kept, false);
  assert.equal(desk.view(clock.at).page?.id, "dealwatch", "a repeated gesture opens nothing");
  await app.close();
});

test("the phone's state says what's pointed at, with the hub's own title, and what's open, for 10 seconds", async () => {
  const { app, desk, clock } = await buildApp();
  assert.deepEqual((await app.inject({ method: "GET", url: "/wand/state" })).json(), { pointing: null, open: null });
  await app.inject({ method: "GET", url: "/wall/wand?after=-1&pointing=item:train" });
  desk.openPage("server", "words", clock.at);
  const state = await app.inject({ method: "GET", url: "/wand/state" });
  assert.equal(state.headers["cache-control"], "no-store");
  assert.deepEqual(state.json(), { pointing: { kind: "item", key: "train", title: "Next train" }, open: "server" });
  await app.inject({ method: "GET", url: "/wall/wand?after=-1&pointing=firefly:2" });
  assert.deepEqual((await app.inject({ method: "GET", url: "/wand/state" })).json().pointing, { kind: "firefly", key: "2", title: "A note waiting in the brain's inbox" });
  clock.at += 10_000;
  assert.deepEqual((await app.inject({ method: "GET", url: "/wand/state" })).json().pointing, null);
  clock.at += 120_000;
  assert.equal((await app.inject({ method: "GET", url: "/wand/state" })).json().open, null, "a page that's had its time isn't open");
  await app.close();
});

test("a page opened for longer than two minutes stays open to the phone for its own length", async () => {
  const { app, desk, clock } = await buildApp();
  desk.openPage("server", "words", clock.at, 300_000);
  clock.at += 200_000;
  assert.equal((await app.inject({ method: "GET", url: "/wand/state" })).json().open, "server");
  clock.at += 100_000;
  assert.equal((await app.inject({ method: "GET", url: "/wand/state" })).json().open, null);
  await app.close();
});

test("in guest mode the state hides a private page, pointed at or open", async () => {
  const { app, desk, clock, mode } = await buildApp({ privatePages: ["deals"] });
  await app.inject({ method: "GET", url: "/wall/wand?after=-1&pointing=card:deals" });
  desk.openPage("deals", "words", clock.at);
  assert.deepEqual((await app.inject({ method: "GET", url: "/wand/state" })).json(), { pointing: { kind: "card", key: "deals", title: "Deals" }, open: "dealwatch" });
  mode.now = "guest";
  assert.deepEqual((await app.inject({ method: "GET", url: "/wand/state" })).json(), { pointing: null, open: null });
  assert.deepEqual([(await app.inject({ method: "GET", url: "/wand/take" })).statusCode, (await app.inject({ method: "GET", url: "/wand/take" })).json()], [404, nothingToTake]);
  await app.close();
});

test("take gives the pointed page's details, or the open one's, by the same rules as the wall's own page details", async () => {
  const { app, desk, clock, mode } = await buildApp({ privatePages: ["deals"] });
  assert.deepEqual([(await app.inject({ method: "GET", url: "/wand/take" })).statusCode, (await app.inject({ method: "GET", url: "/wand/take" })).json()], [404, nothingToTake]);
  desk.openPage("server", "words", clock.at);
  const open = await app.inject({ method: "GET", url: "/wand/take" });
  assert.equal(open.headers["cache-control"], "no-store");
  assert.deepEqual(open.json(), { id: "server", at: new Date(clock.at).toISOString(), details: { nodes: 3 }, title: "The server" });
  await app.inject({ method: "GET", url: "/wall/wand?after=-1&pointing=item:deals" });
  assert.equal((await app.inject({ method: "GET", url: "/wand/take" })).json().id, "deals", "what's pointed at comes before what's open");
  await app.inject({ method: "GET", url: "/wall/wand?after=-1&pointing=firefly:0" });
  assert.equal((await app.inject({ method: "GET", url: "/wand/take" })).json().id, "server", "a firefly isn't a page, so the open page is taken");
  await app.inject({ method: "GET", url: "/wall/wand?after=-1&pointing=card:brain" });
  assert.deepEqual((await app.inject({ method: "GET", url: "/wand/take" })).json(), notOpenNow, "a page that only gives details while open says so");
  await app.inject({ method: "GET", url: "/wall/wand?after=-1&pointing=item:backup" });
  assert.deepEqual((await app.inject({ method: "GET", url: "/wand/take" })).json(), noPageDetails);
  await app.inject({ method: "GET", url: "/wall/wand?after=-1&pointing=item:alerts" });
  assert.deepEqual([(await app.inject({ method: "GET", url: "/wand/take" })).statusCode, (await app.inject({ method: "GET", url: "/wand/take" })).json()], [502, pageDetailsFailed]);
  await app.inject({ method: "GET", url: "/wall/wand?after=-1&pointing=card:deals" });
  mode.now = "guest";
  assert.equal((await app.inject({ method: "GET", url: "/wand/take" })).json().id, "server", "a private page pointed at in guest mode isn't taken");
  mode.now = null;
  desk.openPage("deals", "words", clock.at);
  mode.now = "guest";
  await app.inject({ method: "GET", url: "/wall/wand?after=-1&pointing=none" });
  assert.deepEqual((await app.inject({ method: "GET", url: "/wand/take" })).json(), nothingToTake);
  await app.close();
});

test("the logs hold counts a minute, never a position, a seq or a pointing", async () => {
  const logs: string[] = [];
  const { app, clock } = await buildApp({ logs, tallyMs: 60_000 });
  await move(app, 1, 0.123456, -0.654321);
  clock.at += 100;
  await move(app, 2, 0.111111, 0.222222);
  await move(app, 1, 0.5, 0.5);
  await gesture(app, { seq: 1, kind: "tap" });
  await gesture(app, { seq: 2, kind: "twist", turns: 0.333333 });
  await app.inject({ method: "GET", url: "/wall/wand?after=-1&pointing=card:security" });
  await app.inject({ method: "GET", url: "/wall/wand?after=-1&pointing=item:nowhere" });
  await app.close();
  const told = logs.map((line) => JSON.parse(line)).filter((line) => line.wand !== undefined);
  assert.deepEqual(told.map((line) => line.wand), [{ moves: 2, stale: 1, refused: 0, gestures: { tap: 1, twist: 1 }, wrongPointings: 1, opened: 0, took: 0, privateShut: 0 }]);
  const all = logs.join("\n");
  for (const secret of ["0.123456", "0.654321", "0.111111", "0.333333", "security", "nowhere"]) assert.ok(!all.includes(secret), secret);
  assert.ok(logs.every((line) => JSON.parse(line).level >= 30));
  assert.ok(!all.includes("/wall/wand"), "the routes log warnings only, so no address with a pointing is logged");
});

test("a flick up, a take and a refused private flick are counted in the minute's tally, not logged one by one", async () => {
  const logs: string[] = [];
  const { app, desk, clock, mode } = await buildApp({ logs, tallyMs: 60_000, privatePages: ["deals"] });
  await gesture(app, { seq: 1, kind: "flick-up", page: "server" });
  desk.openPage("server", "words", clock.at);
  assert.equal((await app.inject({ method: "GET", url: "/wand/take" })).statusCode, 200);
  assert.equal((await app.inject({ method: "GET", url: "/wand/take" })).statusCode, 200);
  mode.now = "guest";
  assert.equal((await gesture(app, { seq: 2, kind: "flick-up", page: "deals" })).statusCode, 403);
  const before = logs.length;
  await app.close();
  assert.equal(before, 0, "nothing is logged per request");
  const told = logs.map((line) => JSON.parse(line)).filter((line) => line.wand !== undefined);
  assert.deepEqual(told.map((line) => [line.wand.opened, line.wand.took, line.wand.privateShut, line.wand.gestures]), [[1, 2, 1, { "flick-up": 1 }]]);
  assert.ok(!logs.join("\n").includes("server"), "no page id in the log");
});

test("refused private flicks in guest mode count toward the gesture limit, so a flood is answered 429", async () => {
  const { app } = await buildApp({ privatePages: ["deals"], mode: "guest" });
  for (let i = 0; i < 10; i++) assert.equal((await gesture(app, { seq: i, kind: "flick-up", page: "deals" })).statusCode, 403);
  assert.deepEqual([(await gesture(app, { seq: 20, kind: "flick-up", page: "deals" })).statusCode, (await gesture(app, { seq: 21, kind: "tap" })).statusCode], [429, 429]);
  await app.close();
});

test("at most 8 wall long polls wait at once; more are answered straight away with the state now", { timeout: 10_000 }, async () => {
  const { app, kept } = await buildApp({ waitMs: 30_000 });
  const stop = new AbortController();
  const held = { began: 0, ended: 0 };
  const wait = kept.waitForChange;
  kept.waitForChange = (after, ms, signal) => {
    held.began++;
    return wait(after, ms, signal).finally(() => void held.ended++);
  };
  const until = async (check: () => boolean) => {
    for (let tries = 0; tries < 800 && !check(); tries++) await new Promise((resolve) => setTimeout(resolve, 10));
  };
  try {
    await app.listen({ port: 0, host: "127.0.0.1" });
    const address = app.server.address();
    const url = `http://127.0.0.1:${typeof address === "object" && address !== null ? address.port : 0}/wall/wand?after=0`;
    const waiting = Array.from({ length: mostWaiting }, () => fetch(url, { signal: stop.signal }).then((answer) => answer.json()).catch(() => null));
    await until(() => held.began === mostWaiting);
    assert.deepEqual(held, { began: mostWaiting, ended: 0 }, "eight polls are held");
    const extra = await fetch(url);
    assert.equal(extra.status, 200);
    assert.deepEqual((await extra.json()).seq, 0);
    assert.deepEqual(held, { began: mostWaiting, ended: 0 }, "the ninth isn't held, and the eight still are");
    stop.abort();
    await Promise.all(waiting);
    await until(() => held.ended === mostWaiting);
    assert.equal(held.ended, mostWaiting, "the hub saw all eight go");
    let answered = false;
    const again = app.inject({ method: "GET", url: "/wall/wand?after=0" }).then((answer) => {
      answered = true;
      return answer;
    });
    await until(() => held.began === mostWaiting + 1);
    assert.deepEqual([held.began, answered], [mostWaiting + 1, false], "once they've gone, a poll waits again");
    kept.move({ seq: 1, x: 0, y: 0 }, Date.now());
    assert.equal((await again).json().seq, 1);
  } finally {
    stop.abort();
    app.server.closeAllConnections();
    await app.close();
  }
});
