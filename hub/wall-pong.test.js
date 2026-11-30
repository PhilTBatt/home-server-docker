// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { aheadMostMs, backoffMs, ballAt, busyGapMs, codeText, gapAfter, moving, planCourt, pongAddress, pongLines, readPong, scaleOf } from "./wall-pong.js";

const court = { width: 16, height: 9, paddleX: 0.6, paddleHalf: 1.2, paddleThick: 0.25, ball: 0.2 };

const playingFromTheApi = { seq: 4, state: "playing", code: null, seats: [true, true], paddles: [3.18, 5.49], ball: { x: 11.5, y: 4.5, vx: 7, vy: 0 }, score: [0, 0], winner: null, ended: null, startsInMs: 0, court: { width: 16, height: 9, paddleX: 0.6, paddleHalf: 1.2, paddleThick: 0.25, ball: 0.2 } };
const waitingFromTheApi = { seq: 1, state: "waiting", code: "123456", seats: [false, false], paddles: [4.5, 4.5], ball: null, score: [0, 0], winner: null, ended: null, startsInMs: 0, court: { width: 16, height: 9, paddleX: 0.6, paddleHalf: 1.2, paddleThick: 0.25, ball: 0.2 } };

test("the API's real answers, playing and waiting, are taken as they are", () => {
  assert.deepEqual(readPong(playingFromTheApi), playingFromTheApi);
  assert.deepEqual(readPong(waitingFromTheApi), waitingFromTheApi);
  assert.deepEqual(readPong({ ...waitingFromTheApi, state: "none", code: null }), { ...waitingFromTheApi, state: "none", code: null });
});

test("anything odd in an answer is refused whole", () => {
  const odd = [
    null,
    [],
    { ...playingFromTheApi, seq: 1.5 },
    { ...playingFromTheApi, state: "paused" },
    { ...playingFromTheApi, code: "123456" },
    { ...waitingFromTheApi, code: "12345" },
    { ...waitingFromTheApi, code: "<b>1</b>" },
    { ...playingFromTheApi, seats: [true] },
    { ...playingFromTheApi, paddles: [3, 50] },
    { ...playingFromTheApi, paddles: ["3", 4] },
    { ...playingFromTheApi, score: [-1, 0] },
    { ...playingFromTheApi, score: [0, 1.5] },
    { ...playingFromTheApi, winner: "middle" },
    { ...playingFromTheApi, ended: "exploded" },
    { ...playingFromTheApi, startsInMs: -1 },
    { ...playingFromTheApi, ball: { x: 1, y: 1, vx: 1 } },
    { ...playingFromTheApi, ball: { x: 1, y: 99, vx: 1, vy: 1 } },
    { ...playingFromTheApi, court: { ...court, width: 0 } },
    { ...playingFromTheApi, court: undefined },
  ];
  for (const one of odd) assert.equal(readPong(one), null, JSON.stringify(one));
});

test("the wall asks with its last seq, -1 at first and for anything odd", () => {
  assert.equal(pongAddress(-1), "/api/wall/pong?after=-1");
  assert.equal(pongAddress(42), "/api/wall/pong?after=42");
  assert.equal(pongAddress(Number.NaN), "/api/wall/pong?after=-1");
  assert.equal(pongAddress(-7), "/api/wall/pong?after=-1");
  assert.deepEqual([backoffMs(0), backoffMs(1), backoffMs(3), backoffMs(40)], [0, 1000, 4000, 30000]);
});

test("between answers the ball runs on in a straight line, off the top and bottom, for up to 5 seconds, since the hub now answers only at a serve, a bounce, a point or a paddle move", () => {
  assert.equal(aheadMostMs, 5_000);
  assert.deepEqual(ballAt({ x: 8, y: 4.5, vx: 7, vy: 0 }, 100, court), { x: 8.7, y: 4.5 });
  const bounced = ballAt({ x: 8, y: 0.5, vx: 0, vy: -6 }, 100, court);
  assert.ok(Math.abs(bounced.y - 0.5) < 1e-9, `${bounced.y}`);
  assert.deepEqual(ballAt({ x: 2, y: 4.5, vx: 3.5, vy: 0 }, 4_000, court), { x: 16, y: 4.5 }, "across the whole court at the slowest");
  assert.deepEqual(ballAt({ x: 8, y: 4.5, vx: 10, vy: 0 }, 60_000, court), { x: 58, y: 4.5 });
  assert.deepEqual(ballAt({ x: 8, y: 4.5, vx: 10, vy: 0 }, -50, court), { x: 8, y: 4.5 });
});

test("the wall waits a second before asking again when the hub says too many screens are waiting or answers with the seq it already had, so it never spins", () => {
  assert.equal(busyGapMs, 1_000);
  assert.equal(gapAfter(429, -1, 7), busyGapMs);
  assert.equal(gapAfter(200, 7, 7), busyGapMs);
  assert.equal(gapAfter(200, 7, 8), 0);
  assert.equal(gapAfter(200, -1, 0), 0);
  assert.equal(gapAfter(404, 7, -1), 60_000);
  const js = readFileSync(new URL("./wall-pong.js", import.meta.url), "utf8");
  assert.match(js, /gap = gapAfter\(response\.status, asked, seq\)/);
});

test("the court fills the stage, 80 pixels to a unit, with the paddles at their aims and the ball where it is", () => {
  assert.equal(scaleOf(court), 80);
  const read = readPong(playingFromTheApi);
  assert.ok(read !== null);
  const plan = planCourt(read, { x: 11.5, y: 4.5 });
  assert.deepEqual(plan.paddles[0], { x: 38, y: 158, width: 20, height: 192 });
  assert.deepEqual(plan.paddles[1], { x: 1222, y: 343, width: 20, height: 192 });
  assert.deepEqual(plan.ball, { x: 904, y: 344, width: 32, height: 32 });
  assert.equal(plan.net.length, 15);
  assert.equal(planCourt(read, { x: -3, y: 4 }).ball, null, "a ball off the court isn't drawn");
  assert.equal(planCourt(read, null).ball, null);
});

test("the words on the wall: the code to join while waiting, the countdown, nothing while playing, and how it ended", () => {
  const waiting = readPong(waitingFromTheApi);
  assert.ok(waiting !== null);
  assert.deepEqual(pongLines(waiting, 0), { big: "123 456", small: "Play Pong: open hub.home/pong.html on a phone and type this code. Two players needed." });
  assert.equal(pongLines({ ...waiting, seats: [true, false] }, 0).small.endsWith("One player in, one more needed."), true);
  const counting = { ...waiting, state: /** @type {const} */ ("playing"), code: null, startsInMs: 2_500 };
  assert.equal(pongLines(counting, 0).big, "3");
  assert.equal(pongLines(counting, 1_000).big, "2");
  assert.equal(pongLines(counting, 2_600).big, "");
  const playing = readPong(playingFromTheApi);
  assert.ok(playing !== null);
  assert.deepEqual(pongLines(playing, 0), { big: "", small: "" });
  assert.equal(moving(playing), true);
  assert.equal(moving(waiting), false);
  const over = { ...playing, state: /** @type {const} */ ("over"), ball: null, score: /** @type {[number, number]} */ ([2, 5]), winner: /** @type {const} */ ("right"), ended: /** @type {const} */ ("won") };
  assert.deepEqual(pongLines(over, 0), { big: "Right wins", small: "2 - 5" });
  assert.deepEqual(pongLines({ ...over, winner: null, ended: "quiet" }, 0), { big: "A phone went quiet, so the game ended", small: "2 - 5" });
  assert.equal(codeText("12345"), "");
});

test("the layer's classes carry the pg- prefix and none of them is already used in wall.css", () => {
  const source = readFileSync(new URL("./wall-pong.js", import.meta.url), "utf8");
  const css = readFileSync(new URL("./wall.css", import.meta.url), "utf8");
  const ours = readFileSync(new URL("./wall-pong.css", import.meta.url), "utf8");
  const classes = [...source.matchAll(/className = "([^"]+)"/g)].flatMap((match) => match[1].split(" "));
  assert.ok(classes.length >= 5);
  for (const name of classes) {
    assert.match(name, /^pg(-|$)/);
    assert.equal(css.includes(`.${name}`), false, `${name} is in wall.css already`);
    assert.ok(ours.includes(`.${name}`), `${name} has no rule in wall-pong.css`);
  }
  assert.equal(/animation:|transition|filter|box-shadow|will-change/.test(ours), false, "nothing costly in its CSS: only the canvas moves, and only while a ball is in play");
});
