import assert from "node:assert/strict";
import { test } from "node:test";
import { court, countdownMs, moveBall, mostServeAngle, mostSpeed, newRally, paddleAt, pointsToWin, serve, serveWaitMs, startSpeed, stepRally, type Rally } from "./pong.js";

const half = () => 0.5;
const near = (actual: number, expected: number, why?: string) => assert.ok(Math.abs(actual - expected) < 1e-9, `${why ?? ""} ${actual} is not ${expected}`);

test("a paddle's aim from -1 to 1 spans the court without leaving it, and anything past is held at the edge", () => {
  near(paddleAt(-1), court.paddleHalf);
  near(paddleAt(1), court.height - court.paddleHalf);
  near(paddleAt(0), court.height / 2);
  near(paddleAt(-5), court.paddleHalf);
  near(paddleAt(9), court.height - court.paddleHalf);
});

test("a serve starts in the middle at the starting speed, towards the side asked, within 30 degrees of flat", () => {
  for (const pick of [0, 0.25, 0.5, 0.999]) {
    for (const toward of [1, -1] as const) {
      const ball = serve(toward, () => pick);
      assert.deepEqual([ball.x, ball.y], [court.width / 2, court.height / 2]);
      near(Math.hypot(ball.vx, ball.vy), startSpeed);
      assert.equal(Math.sign(ball.vx), toward);
      assert.ok(Math.abs(Math.atan2(ball.vy, Math.abs(ball.vx))) <= mostServeAngle + 1e-9);
    }
  }
});

test("the ball bounces off the top and bottom and keeps its speed", () => {
  const moved = moveBall({ x: 8, y: 0.5, vx: 1, vy: -6 }, [4.5, 4.5], 100);
  near(moved.ball.y, 2 * court.ball - (0.5 - 0.6));
  assert.ok(moved.ball.vy > 0);
  const low = moveBall({ x: 8, y: 8.5, vx: 1, vy: 6 }, [4.5, 4.5], 100);
  near(low.ball.y, 2 * (court.height - court.ball) - 9.1);
  assert.ok(low.ball.vy < 0);
  assert.deepEqual([moved.hit, moved.out, low.hit, low.out], [null, null, null, null]);
});

test("a paddle sends the ball back faster, steeper the further from its middle it's hit, and never past the top speed", () => {
  const face = court.paddleX + court.paddleThick / 2;
  const middle = moveBall({ x: face + court.ball + 0.1, y: 4.5, vx: -8, vy: 0 }, [4.5, 4.5], 50);
  assert.equal(middle.hit, "left");
  near(middle.ball.vx, 8 * 1.06);
  near(middle.ball.vy, 0);
  const edge = moveBall({ x: face + court.ball + 0.1, y: 5.6, vx: -8, vy: 0 }, [4.5, 4.5], 50);
  assert.equal(edge.hit, "left");
  assert.ok(edge.ball.vy > 0 && edge.ball.vx > 0);
  const right = moveBall({ x: court.width - face - court.ball - 0.1, y: 3.5, vx: mostSpeed, vy: 0 }, [4.5, 3.4], 50);
  assert.equal(right.hit, "right");
  near(Math.hypot(right.ball.vx, right.ball.vy), mostSpeed);
  assert.ok(right.ball.vx < 0);
});

test("a fast ball can't pass through a paddle between two ticks, and a miss goes out on that side", () => {
  const face = court.paddleX + court.paddleThick / 2;
  const fast = moveBall({ x: 3, y: 4.5, vx: -mostSpeed, vy: 0 }, [4.5, 4.5], 250);
  assert.equal(fast.hit, "left");
  const missed = moveBall({ x: face + court.ball + 0.05, y: 1, vx: -8, vy: 0 }, [7, 4.5], 50);
  assert.equal(missed.hit, null);
  const gone = moveBall(missed.ball, [7, 4.5], 200);
  assert.equal(gone.out, "left");
  const goneRight = moveBall({ x: court.width - 0.1, y: 1, vx: 8, vy: 0 }, [4.5, 7], 100);
  assert.equal(goneRight.out, "right");
});

test("a rally waits for the countdown, serves, scores for the other side on a miss, serves to the loser after a wait, and ends at five", () => {
  let rally: Rally = newRally(0, half);
  assert.equal(rally.serveAt, countdownMs);
  assert.equal(stepRally(rally, 0, countdownMs - 1, half).rally.ball, null);
  rally = stepRally(rally, 0, countdownMs + 10, half).rally;
  assert.ok(rally.ball !== null);
  rally = { ...rally, toward: 1, ball: { x: 0.2, y: 1, vx: -8, vy: 0 }, paddles: [8, 4.5] };
  const scored = stepRally(rally, 5_000, 5_100, half);
  assert.equal(scored.scored, "right");
  assert.deepEqual(scored.rally.score, [0, 1]);
  assert.equal(scored.rally.ball, null);
  assert.equal(scored.rally.serveAt, 5_100 + serveWaitMs);
  assert.equal(scored.rally.toward, -1, "served to the left, who lost the point");
  let late: Rally = { ...scored.rally, score: [pointsToWin - 1, 2], ball: { x: court.width - 0.1, y: 1, vx: 8, vy: 0 }, paddles: [4.5, 8] };
  late = stepRally(late, 9_000, 9_100, half).rally;
  assert.deepEqual([late.score, late.winner], [[pointsToWin, 2], "left"]);
  assert.equal(stepRally(late, 9_100, 20_000, half).rally, late, "nothing moves once there's a winner");
});
