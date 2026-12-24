import assert from "node:assert/strict";
import { test } from "node:test";
import { createGames, hashOf, mostAimsPerSecond, paddleBumpMs, tickMs, mostWrongCodes, mostWrongPerGame, overShownMs, quietMs, readAim, waitingMs, mostGameMs, type EndFacts } from "./games.js";
import { court, countdownMs, moveBall, paddleAt, pointsToWin, round3 } from "./pong.js";

function makeGames() {
  let tokens = 0;
  let codes = 0;
  const ended: EndFacts[] = [];
  const games = createGames({
    random: () => 0.5,
    makeToken: () => (++tokens).toString(16).padStart(64, "a"),
    makeCode: () => ["123456", "654321", "111111", "222222"][codes++ % 4],
    onEnd: (facts) => ended.push(facts),
  });
  return { games, ended };
}

function seated(at = 0) {
  const made = makeGames();
  const started = made.games.start(at);
  assert.ok(started !== "playing");
  const left = made.games.join(started.code, undefined, at);
  const right = made.games.join(started.code, undefined, at);
  assert.ok(typeof left === "object" && typeof right === "object");
  return { ...made, left: left.token, right: right.token };
}

test("an aim is exactly { seq, y } with y from -1 to 1, and nothing else gets through", () => {
  assert.deepEqual(readAim({ seq: 3, y: -0.5 }), { seq: 3, y: -0.5 });
  assert.deepEqual(readAim({ seq: 0, y: -0 }), { seq: 0, y: 0 });
  for (const body of [null, [], "x", { seq: 1 }, { seq: 1, y: 2 }, { seq: -1, y: 0 }, { seq: 1.5, y: 0 }, { seq: 1, y: 0, x: 0 }, { seq: "1", y: 0 }, { seq: 1, y: Number.NaN }]) {
    assert.equal(readAim(body), null, JSON.stringify(body));
  }
});

test("starting gives a code, starting again while it waits gives the same code, and while a game is played it's refused", () => {
  const { games } = makeGames();
  assert.equal(games.view(0).state, "none");
  assert.deepEqual(games.start(0), { code: "123456", seconds: waitingMs / 1000, again: false });
  assert.deepEqual(games.start(60_000), { code: "123456", seconds: waitingMs / 1000 - 60, again: true });
  assert.equal(games.view(0).code, "123456");
  games.join("123456", undefined, 1);
  games.join("123456", undefined, 2);
  assert.equal(games.start(3), "playing");
  assert.equal(games.view(3).code, null, "the code goes once both seats are taken");
});

test("the right code takes the left seat then the right one; a third phone is refused, and a phone that already holds a seat keeps it", () => {
  const { games } = makeGames();
  assert.equal(games.join("123456", undefined, 0), "none", "no game yet");
  games.start(0);
  const left = games.join("123456", undefined, 1);
  assert.ok(typeof left === "object");
  assert.equal(left.seat, "left");
  assert.equal(games.view(1).state, "waiting");
  assert.deepEqual(games.view(1).seats, [true, false]);
  const again = games.join("999999", left.token, 2);
  assert.deepEqual(again, { token: left.token, seat: "left", again: true });
  const right = games.join("123456", undefined, 3);
  assert.ok(typeof right === "object");
  assert.equal(right.seat, "right");
  assert.equal(games.view(3).state, "playing");
  assert.equal(games.view(3).startsInMs, countdownMs);
  assert.equal(games.join("123456", undefined, 4), "full");
  assert.equal(games.seatOf(left.token), "left");
  assert.equal(games.seatOf("f".repeat(64)), null);
  assert.equal(games.seatOf("not a token"), null);
});

test("five wrong codes give the wall a new code, and fifteen in one game end it", () => {
  const { games, ended } = makeGames();
  games.start(0);
  for (let i = 1; i < mostWrongCodes; i++) assert.equal(games.join("000000", undefined, i), "wrong");
  assert.equal(games.join("000000", undefined, 10), "dropped");
  assert.equal(games.view(10).code, "654321");
  assert.equal(games.join("123456", undefined, 11), "wrong", "the old code is gone");
  let last: unknown = null;
  for (let i = mostWrongCodes + 1; i < mostWrongPerGame; i++) last = games.join("000000", undefined, 20 + i);
  assert.equal(last, "dropped");
  assert.equal(games.view(40).state, "over");
  assert.equal(ended[0].ended, "unjoined");
  assert.equal(ended[0].tally.wrong, mostWrongPerGame);
});

test("an aim moves only that phone's paddle, an old seq is ignored, and more than 60 in a second are refused", () => {
  const { games, left, right } = seated();
  const kept = games.aim(left, { seq: 5, y: -1 }, 10);
  assert.ok(typeof kept === "object" && kept !== null);
  assert.equal(kept.kept, true);
  assert.deepEqual(kept.view, { seat: "left", state: "playing", score: [0, 0], winner: null, others: true, startsInMs: countdownMs - 10 });
  assert.deepEqual(games.view(10).paddles, [round3(paddleAt(-1)), court.height / 2]);
  const old = games.aim(left, { seq: 4, y: 1 }, 11);
  assert.ok(typeof old === "object" && old !== null && old.kept === false);
  assert.deepEqual(games.view(11).paddles, [round3(paddleAt(-1)), court.height / 2]);
  games.aim(right, { seq: 1, y: 0.5 }, 12);
  assert.equal(games.view(12).paddles[1], round3(paddleAt(0.5)));
  let refused = 0;
  for (let i = 0; i < mostAimsPerSecond + 5; i++) if (games.aim(right, { seq: 10 + i, y: 0 }, 100 + i) === "busy") refused++;
  assert.equal(refused, 6, "the right phone had one aim in this second already");
  assert.equal(games.aim("f".repeat(64), { seq: 1, y: 0 }, 200), null);
});

test("a game is played to five by ticks, and when it ends every seat's access ends with it and the wall clears after a while", () => {
  const { games, ended, left, right } = seated();
  let at = 0;
  let scoredByRight = 0;
  while (games.view(at).state === "playing" && at < 600_000) {
    at += 33;
    const ball = games.view(at).ball;
    games.aim(right, { seq: at, y: ball === null ? 0 : (ball.y - court.height / 2) / (court.height / 2 - court.paddleHalf) }, at);
    games.aim(left, { seq: at, y: 1 }, at);
    games.tick(at);
    scoredByRight = games.view(at).score[1];
  }
  const over = games.view(at);
  assert.equal(over.state, "over");
  assert.equal(over.winner, "right");
  assert.equal(scoredByRight, pointsToWin);
  assert.deepEqual(over.seats, [false, false]);
  assert.equal(ended.length, 1);
  assert.equal(ended[0].ended, "won");
  assert.deepEqual([ended[0].left, ended[0].right], [0, pointsToWin]);
  assert.equal(JSON.stringify(ended).includes(left.slice(0, 12)), false, "no token in what's logged");
  assert.equal(games.seatOf(left), null);
  assert.equal(games.seatOf(right), null);
  assert.equal(games.me(left, at), null);
  assert.equal(games.aim(right, { seq: at + 1, y: 0 }, at), null);
  games.tick(at + overShownMs - 1);
  assert.equal(games.view(at + overShownMs - 1).state, "over");
  games.tick(at + overShownMs);
  assert.equal(games.view(at + overShownMs).state, "none");
  assert.equal(games.running(), false);
});

test("a phone gone quiet for 30 seconds ends a game, a waiting game ends after 5 minutes, and none lasts more than 20 minutes", () => {
  const quiet = seated();
  quiet.games.tick(quietMs - 1);
  assert.equal(quiet.games.view(quietMs - 1).state, "playing");
  quiet.games.tick(quietMs);
  assert.equal(quiet.ended[0].ended, "quiet");
  const waiting = makeGames();
  waiting.games.start(0);
  waiting.games.tick(waitingMs - 1);
  assert.equal(waiting.games.view(0).state, "waiting");
  waiting.games.tick(waitingMs);
  assert.equal(waiting.ended[0].ended, "unjoined");
  const long = seated();
  long.games.tick(10);
  for (let at = 10_000; at <= mostGameMs; at += 10_000) {
    long.games.me(long.left, at);
    long.games.me(long.right, at);
    long.games.tick(at);
    if (long.games.view(at).state !== "playing") break;
  }
  assert.ok(long.ended.length === 1 && ["long", "won"].includes(long.ended[0].ended));
});

test("a waiting phone that goes quiet gives its seat back, and leaving mid-game ends it for both", () => {
  const { games } = makeGames();
  games.start(0);
  const first = games.join("123456", undefined, 0);
  assert.ok(typeof first === "object");
  games.tick(quietMs);
  assert.deepEqual(games.view(quietMs).seats, [false, false]);
  assert.equal(games.seatOf(first.token), null);
  const both = seated();
  assert.equal(both.games.leave(both.right, 5), true);
  assert.equal(both.ended[0].ended, "left");
  assert.equal(both.games.seatOf(both.left), null);
  assert.equal(both.games.leave(both.left, 6), false);
});

test("stopping ends a game, and the hub keeps only each seat's hash", () => {
  const { games, ended, left } = seated();
  assert.equal(games.stop(1), true);
  assert.equal(games.stop(2), false);
  assert.equal(ended[0].ended, "stopped");
  assert.equal(hashOf(left).length, 64);
  assert.notEqual(hashOf(left), left);
});

test("a waiting wall is woken by a change, and the view's keys stay as the wall expects", async () => {
  const { games } = makeGames();
  const before = games.seq();
  const waiting = games.waitForChange(before, 5_000, new AbortController().signal);
  games.start(0);
  await waiting;
  assert.ok(games.seq() > before);
  const view = games.view(0);
  assert.deepEqual(Object.keys(view), ["seq", "state", "code", "seats", "paddles", "ball", "score", "winner", "ended", "startsInMs", "court"]);
  assert.deepEqual(view.court, court);
});

test("in a rally the wall is woken only by the serve, a bounce or a point, not by every tick, and the view runs the ball on to when it's asked", () => {
  const { games, left, right } = seated();
  let at = countdownMs - 1;
  games.tick(at);
  assert.equal(games.view(at).ball, null);
  const beforeServe = games.seq();
  at += tickMs;
  games.tick(at);
  assert.equal(games.seq(), beforeServe + 1, "the serve");
  const served = games.view(at).ball;
  assert.ok(served !== null && served.vy === 0, "random 0.5 serves straight across");
  const quiet = games.seq();
  let ticks = 0;
  while (at < countdownMs + 900) {
    at += tickMs;
    games.tick(at);
    ticks++;
  }
  assert.ok(ticks > 20);
  assert.equal(games.seq(), quiet, "a ball running straight wakes nobody");
  const ball = games.view(at).ball;
  assert.ok(ball !== null);
  const later = games.view(at + 20).ball;
  assert.ok(later !== null);
  assert.equal(later.x, round3(moveBall(ball, [court.height / 2, court.height / 2], 20).ball.x), "asked 20 ms after the tick, the ball is where it is then");
  let woke = 0;
  let turns = 0;
  let wasVx = Math.sign(ball.vx);
  const until = at + 10_000;
  while (at < until) {
    const before = games.seq();
    at += tickMs;
    games.tick(at);
    if (games.seq() !== before) woke++;
    const now = games.view(at).ball;
    const vx = now === null ? 0 : Math.sign(now.vx);
    if (vx !== wasVx) turns++;
    wasVx = vx;
  }
  assert.ok(turns >= 3, `${turns} paddle hits in 10 seconds`);
  assert.equal(woke, turns, "one wake for each paddle hit, about 300 ticks in all");
  void left;
  void right;
});

test("paddle moves wake the wall at most 10 times a second however fast the phones send them", () => {
  const { games, left, right } = seated();
  let at = 0;
  const start = games.seq();
  for (let i = 1; i <= 30; i++) {
    at = i * tickMs;
    games.aim(left, { seq: i, y: i % 2 === 0 ? 0.5 : -0.5 }, at);
    games.aim(right, { seq: i, y: i % 2 === 0 ? -0.5 : 0.5 }, at);
    games.tick(at);
  }
  const woken = games.seq() - start;
  assert.ok(woken >= 8 && woken <= Math.ceil((30 * tickMs) / paddleBumpMs), `woken ${woken} times in ${30 * tickMs} ms`);
  const still = games.seq();
  for (let i = 31; i <= 40; i++) {
    at = i * tickMs;
    games.aim(left, { seq: i, y: 0.5 }, at);
    games.tick(at);
  }
  assert.ok(games.seq() - still <= 1, "the same aim again isn't a move");
  assert.equal(games.view(at).paddles[0], round3(paddleAt(0.5)));
});
