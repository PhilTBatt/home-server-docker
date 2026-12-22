import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import cookie from "@fastify/cookie";
import { createGames, type EndFacts } from "./games.js";
import { codeDropped, codeWrong, gamesOff, gameOn, joinNeedsJson, noGame, notPlaying, plainHttpGame, seatCookie, seatsFull, tooManyAims, wrongCode, aimWrong, afterWrong, games, mostWaiting, tooManyReaders, joinBodyLimit, leaveBodyLimit } from "./routes.js";
import { court } from "./pong.js";

async function buildApp(options: { on?: boolean; guard?: boolean; logs?: string[]; waitMs?: number } = {}) {
  const clock = { at: 1_000_000 };
  const ended: EndFacts[] = [];
  let kept = createGames();
  const makeGames = (onEnd: (facts: EndFacts) => void) => {
    kept = createGames({ random: () => 0.5, makeCode: () => "123456", onEnd: (facts) => {
      ended.push(facts);
      onEnd(facts);
    } });
    return kept;
  };
  const app = Fastify(options.logs === undefined ? { trustProxy: true } : { trustProxy: true, logger: { level: "info", stream: { write: (line: string) => void options.logs?.push(line) } } });
  await app.register(cookie);
  app.register(games, { on: options.on ?? true, guard: options.guard, makeGames, now: () => clock.at, waitMs: options.waitMs ?? 40, tickMs: 60_000 });
  await app.ready();
  return { app, clock, kept, ended };
}

type App = Awaited<ReturnType<typeof buildApp>>["app"];
const join = (app: App, code: string, cookies: Record<string, string> = {}) => app.inject({ method: "POST", url: "/games/pong/join", payload: { code }, cookies });
const seatOf = (response: Awaited<ReturnType<typeof join>>) => response.cookies.find((one) => one.name === seatCookie);

test("with WALL_GAMES off every route is a 404 that says so, the players' routes too", async () => {
  const { app, kept } = await buildApp({ on: false });
  for (const [method, url] of [["POST", "/games/pong"], ["GET", "/games/pong"], ["DELETE", "/games/pong"], ["POST", "/games/pong/join"], ["GET", "/games/pong/me"], ["POST", "/games/pong/aim"], ["POST", "/games/pong/leave"], ["GET", "/wall/pong?after=-1"]] as const) {
    const response = await app.inject({ method, url, payload: method === "POST" ? { code: "123456" } : undefined });
    assert.deepEqual([response.statusCode, response.json()], [404, gamesOff], url);
  }
  assert.equal(kept.running(), false);
  await app.close();
});

test("a phone joins with the wall's code and gets a seat cookie that is HttpOnly, SameSite Strict and lasts an hour at most", async () => {
  const { app } = await buildApp();
  assert.deepEqual((await join(app, "123456")).json(), noGame);
  const started = await app.inject({ method: "POST", url: "/games/pong" });
  assert.deepEqual([started.statusCode, started.json()], [201, { code: "123456", seconds: 300 }]);
  assert.equal(started.headers["cache-control"], "no-store");
  assert.equal((await app.inject({ method: "POST", url: "/games/pong" })).statusCode, 200, "asking again while it waits gives the same code");
  const first = await join(app, "123456");
  assert.deepEqual([first.statusCode, first.json()], [200, { seat: "left" }]);
  const held = seatOf(first);
  assert.ok(held !== undefined);
  assert.match(held.value, /^[0-9a-f]{64}$/);
  assert.equal(held.httpOnly, true);
  assert.equal(held.sameSite, "Strict");
  assert.equal(held.path, "/");
  assert.equal(held.maxAge, 3600);
  const me = await app.inject({ method: "GET", url: "/games/pong/me", cookies: { [seatCookie]: held.value } });
  assert.deepEqual(me.json(), { seat: "left", state: "waiting", score: [0, 0], winner: null, others: false, startsInMs: 0 });
  const again = await join(app, "123456", { [seatCookie]: held.value });
  assert.deepEqual(again.json(), { seat: "left" }, "the same phone keeps its seat");
  const second = await join(app, "123456");
  assert.deepEqual(second.json(), { seat: "right" });
  assert.deepEqual((await join(app, "123456")).json(), seatsFull);
  assert.deepEqual((await app.inject({ method: "POST", url: "/games/pong" })).json(), gameOn);
  await app.close();
});

test("joining needs a JSON body with only a 6-digit code, and with LOGIN_GUARD on it needs https", async () => {
  const { app } = await buildApp();
  await app.inject({ method: "POST", url: "/games/pong" });
  const form = await app.inject({ method: "POST", url: "/games/pong/join", headers: { "content-type": "text/plain" }, payload: "123456" });
  assert.deepEqual([form.statusCode, form.json()], [415, joinNeedsJson]);
  for (const payload of [{ code: "12345" }, { code: 123456 }, { code: "123456", seat: "left" }, {}]) {
    const response = await app.inject({ method: "POST", url: "/games/pong/join", payload });
    assert.deepEqual([response.statusCode, response.json()], [400, codeWrong], JSON.stringify(payload));
  }
  await app.close();
  const guarded = (await buildApp({ guard: true })).app;
  await guarded.inject({ method: "POST", url: "/games/pong" });
  const plain = await join(guarded, "123456");
  assert.deepEqual([plain.statusCode, plain.json()], [403, plainHttpGame]);
  const secure = await guarded.inject({ method: "POST", url: "/games/pong/join", payload: { code: "123456" }, headers: { "x-forwarded-proto": "https" } });
  assert.equal(secure.statusCode, 200);
  await guarded.close();
});

test("wrong codes are refused, five of them change the wall's code, and the logs never hold a code or a seat", async () => {
  const logs: string[] = [];
  const { app, kept } = await buildApp({ logs });
  await app.inject({ method: "POST", url: "/games/pong" });
  for (let i = 0; i < 4; i++) assert.deepEqual((await join(app, "000001")).json(), wrongCode);
  const dropped = await join(app, "000001");
  assert.deepEqual([dropped.statusCode, dropped.json()], [403, codeDropped]);
  assert.notEqual(kept.view(0).code, null);
  const joined = await join(app, kept.view(0).code as string);
  const held = seatOf(joined)?.value as string;
  await app.inject({ method: "POST", url: "/games/pong/aim", payload: { seq: 1, y: 0.25 }, cookies: { [seatCookie]: held } });
  await app.inject({ method: "DELETE", url: "/games/pong" });
  await app.close();
  const all = logs.join("\n");
  for (const secret of ["123456", "000001"]) assert.equal(all.includes(`"${secret}"`), false, "a code in the logs");
  for (const secret of [held, held.slice(0, 16)]) assert.equal(all.includes(secret), false, "a seat in the logs");
  assert.ok(all.includes("\"ended\":\"stopped\""));
});

test("a seat cookie only moves its own paddle, an odd aim is refused, too many are a 429, and leaving clears the cookie", async () => {
  const { app, kept } = await buildApp();
  await app.inject({ method: "POST", url: "/games/pong" });
  const left = seatOf(await join(app, "123456"))?.value as string;
  const right = seatOf(await join(app, "123456"))?.value as string;
  const aimed = await app.inject({ method: "POST", url: "/games/pong/aim", payload: { seq: 1, y: -1 }, cookies: { [seatCookie]: left } });
  assert.equal(aimed.statusCode, 200);
  assert.equal(aimed.json().kept, true);
  assert.equal(aimed.json().state, "playing");
  assert.deepEqual(kept.view(0).paddles, [court.paddleHalf, court.height / 2]);
  for (const payload of [{ seq: 2, y: 3 }, { seq: 2 }, { seq: 2, y: 0, x: 1 }]) assert.deepEqual((await app.inject({ method: "POST", url: "/games/pong/aim", payload, cookies: { [seatCookie]: left } })).json(), aimWrong);
  const big = await app.inject({ method: "POST", url: "/games/pong/aim", payload: { seq: 2, y: 0, pad: "x".repeat(200) }, cookies: { [seatCookie]: left } });
  assert.equal(big.statusCode, 413);
  let busy = 0;
  for (let i = 0; i < 62; i++) {
    const response = await app.inject({ method: "POST", url: "/games/pong/aim", payload: { seq: 10 + i, y: 0 }, cookies: { [seatCookie]: right } });
    if (response.statusCode === 429) {
      busy++;
      assert.deepEqual(response.json(), tooManyAims);
    }
  }
  assert.equal(busy, 2);
  const nobody = await app.inject({ method: "POST", url: "/games/pong/aim", payload: { seq: 1, y: 0 } });
  assert.deepEqual([nobody.statusCode, nobody.json()], [401, notPlaying]);
  const left2 = await app.inject({ method: "POST", url: "/games/pong/leave", cookies: { [seatCookie]: right } });
  assert.deepEqual(left2.json(), { left: true });
  assert.equal(left2.cookies.find((one) => one.name === seatCookie)?.value, "");
  const after = await app.inject({ method: "GET", url: "/games/pong/me", cookies: { [seatCookie]: left } });
  assert.deepEqual([after.statusCode, after.json()], [401, notPlaying], "the game ended, so the other phone's access ended too");
  assert.equal(after.cookies.find((one) => one.name === seatCookie)?.value, "");
  await app.close();
});

test("the wall's long poll waits for a change, answers straight away for after=-1, and checks after", async () => {
  const { app } = await buildApp({ waitMs: 5_000 });
  const first = await app.inject({ method: "GET", url: "/wall/pong?after=-1" });
  assert.equal(first.headers["cache-control"], "no-store");
  assert.equal(first.json().state, "none");
  const started = Date.now();
  const waiting = app.inject({ method: "GET", url: `/wall/pong?after=${first.json().seq}` });
  await new Promise((resolve) => setTimeout(resolve, 30));
  await app.inject({ method: "POST", url: "/games/pong" });
  const woken = await waiting;
  assert.ok(Date.now() - started < 2_000);
  assert.deepEqual(woken.json(), { seq: 1, state: "waiting", code: "123456", seats: [false, false], paddles: [4.5, 4.5], ball: null, score: [0, 0], winner: null, ended: null, startsInMs: 0, court }, "the hub's waiting fixture is this output");
  assert.deepEqual((await app.inject({ method: "GET", url: "/wall/pong?after=x" })).json(), afterWrong);
  await app.close();
});

test("a reader past the fourth waiting one gets a 429 straight away instead of a view, so it can't spin", async () => {
  const { app } = await buildApp({ waitMs: 2_000 });
  const first = (await app.inject({ method: "GET", url: "/wall/pong?after=-1" })).json();
  const held = Array.from({ length: mostWaiting }, () => app.inject({ method: "GET", url: `/wall/pong?after=${first.seq}` }));
  await new Promise((resolve) => setTimeout(resolve, 30));
  const started = Date.now();
  const fifth = await app.inject({ method: "GET", url: `/wall/pong?after=${first.seq}` });
  assert.ok(Date.now() - started < 500);
  assert.deepEqual([fifth.statusCode, fifth.json(), fifth.headers["cache-control"]], [429, tooManyReaders, "no-store"]);
  await app.inject({ method: "POST", url: "/games/pong" });
  for (const one of await Promise.all(held)) assert.equal(one.statusCode, 200);
  assert.equal((await app.inject({ method: "GET", url: "/wall/pong?after=-1" })).statusCode, 200);
  await app.close();
});

test("the wall's view while a game is played has exactly these keys and types (the hub's fixture is this output)", async () => {
  const { app, kept, clock } = await buildApp();
  await app.inject({ method: "POST", url: "/games/pong" });
  const left = seatOf(await join(app, "123456"))?.value as string;
  const right = seatOf(await join(app, "123456"))?.value as string;
  clock.at += 3_500;
  await app.inject({ method: "POST", url: "/games/pong/aim", payload: { seq: 1, y: -0.4 }, cookies: { [seatCookie]: left } });
  await app.inject({ method: "POST", url: "/games/pong/aim", payload: { seq: 1, y: 0.3 }, cookies: { [seatCookie]: right } });
  kept.tick(clock.at);
  const view = (await app.inject({ method: "GET", url: "/wall/pong?after=-1" })).json();
  assert.deepEqual(Object.keys(view), ["seq", "state", "code", "seats", "paddles", "ball", "score", "winner", "ended", "startsInMs", "court"]);
  assert.equal(typeof view.seq, "number");
  assert.equal(view.state, "playing");
  assert.equal(view.code, null);
  assert.deepEqual(view.seats, [true, true]);
  assert.ok(view.paddles.every((one: unknown) => typeof one === "number"));
  assert.deepEqual(Object.keys(view.ball), ["x", "y", "vx", "vy"]);
  assert.ok(Object.values(view.ball).every((one) => typeof one === "number"));
  assert.deepEqual(view.score, [0, 0]);
  assert.deepEqual([view.winner, view.ended, view.startsInMs], [null, null, 0]);
  assert.deepEqual(view.court, { width: 16, height: 9, paddleX: 0.6, paddleHalf: 1.2, paddleThick: 0.25, ball: 0.2 });
  assert.deepEqual(view, { seq: 4, state: "playing", code: null, seats: [true, true], paddles: [3.18, 5.49], ball: { x: 11.5, y: 4.5, vx: 7, vy: 0 }, score: [0, 0], winner: null, ended: null, startsInMs: 0, court });
  await app.close();
});

test("joining and leaving take at most a small body: up to the limit works as before, and one byte more is a 413 that takes no seat and leaves none", async () => {
  const { app } = await buildApp();
  const padded = (start: string, bytes: number) => `${start}${" ".repeat(bytes - start.length - 1)}}`;
  const send = (url: string, payload: string, cookies: Record<string, string> = {}) => app.inject({ method: "POST", url, headers: { "content-type": "application/json" }, payload, cookies });
  assert.deepEqual([joinBodyLimit, leaveBodyLimit], [256, 128]);
  const code = (await app.inject({ method: "POST", url: "/games/pong" })).json().code as string;
  const over = await send("/games/pong/join", padded(`{"code":"${code}"`, joinBodyLimit + 1));
  assert.deepEqual([over.statusCode, seatOf(over)], [413, undefined]);
  const joined = await send("/games/pong/join", padded(`{"code":"${code}"`, joinBodyLimit));
  assert.equal(joined.statusCode, 200);
  const seat = { [seatCookie]: seatOf(joined)?.value as string };
  assert.equal((await send("/games/pong/leave", padded("{", leaveBodyLimit + 1), seat)).statusCode, 413);
  assert.equal((await app.inject({ method: "GET", url: "/games/pong/me", cookies: seat })).statusCode, 200, "still seated");
  const left = await send("/games/pong/leave", padded("{", leaveBodyLimit), seat);
  assert.deepEqual([left.statusCode, left.json()], [200, { left: true }]);
  await app.close();
});
