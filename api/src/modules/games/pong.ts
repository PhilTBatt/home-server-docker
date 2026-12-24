export const court = { width: 16, height: 9, paddleX: 0.6, paddleHalf: 1.2, paddleThick: 0.25, ball: 0.2 } as const;
export const startSpeed = 7;
export const mostSpeed = 16;
export const speedUp = 1.06;
export const mostAngle = Math.PI / 3;
export const mostServeAngle = Math.PI / 6;
export const pointsToWin = 5;
export const serveWaitMs = 1_500;
export const countdownMs = 3_000;

export type Seat = "left" | "right";
export type Ball = { x: number; y: number; vx: number; vy: number };
export type Rally = { paddles: [number, number]; ball: Ball | null; score: [number, number]; serveAt: number; toward: 1 | -1; winner: Seat | null };

const reach = court.height / 2 - court.paddleHalf;
const leftFace = court.paddleX + court.paddleThick / 2;
const rightFace = court.width - court.paddleX - court.paddleThick / 2;

export function clampUnit(value: number): number {
  return Math.min(1, Math.max(-1, value));
}

export function paddleAt(aim: number): number {
  return court.height / 2 + clampUnit(aim) * reach;
}

export function round3(value: number): number {
  const rounded = Math.round(value * 1000) / 1000;
  return rounded === 0 ? 0 : rounded;
}

export function newRally(at: number, random: () => number): Rally {
  return { paddles: [court.height / 2, court.height / 2], ball: null, score: [0, 0], serveAt: at + countdownMs, toward: random() < 0.5 ? -1 : 1, winner: null };
}

export function serve(toward: 1 | -1, random: () => number): Ball {
  const angle = (random() * 2 - 1) * mostServeAngle;
  return { x: court.width / 2, y: court.height / 2, vx: toward * startSpeed * Math.cos(angle), vy: startSpeed * Math.sin(angle) };
}

function bounceOff(paddle: number, y: number, speed: number, toward: 1 | -1): Ball {
  const offset = clampUnit((y - paddle) / (court.paddleHalf + court.ball));
  const angle = offset * mostAngle;
  const next = Math.min(mostSpeed, speed * speedUp);
  return { x: toward === 1 ? leftFace + court.ball : rightFace - court.ball, y, vx: toward * next * Math.cos(angle), vy: next * Math.sin(angle) };
}

function offWalls(ball: Ball): Ball {
  let { y, vy } = ball;
  const top = court.ball;
  const bottom = court.height - court.ball;
  for (let i = 0; i < 4 && (y < top || y > bottom); i++) {
    if (y < top) {
      y = 2 * top - y;
      vy = Math.abs(vy);
    } else {
      y = 2 * bottom - y;
      vy = -Math.abs(vy);
    }
  }
  return { ...ball, y: Math.min(bottom, Math.max(top, y)), vy };
}

export function moveBall(ball: Ball, paddles: [number, number], ms: number): { ball: Ball; hit: Seat | null; out: Seat | null } {
  const seconds = Math.max(0, ms) / 1000;
  const moved = offWalls({ ...ball, x: ball.x + ball.vx * seconds, y: ball.y + ball.vy * seconds });
  const speed = Math.hypot(ball.vx, ball.vy);
  if (ball.vx < 0 && ball.x - court.ball >= leftFace && moved.x - court.ball < leftFace) {
    const share = (ball.x - court.ball - leftFace) / (ball.x - moved.x);
    const y = offWalls({ ...ball, y: ball.y + ball.vy * seconds * share }).y;
    if (Math.abs(y - paddles[0]) <= court.paddleHalf + court.ball) return { ball: bounceOff(paddles[0], y, speed, 1), hit: "left", out: null };
  }
  if (ball.vx > 0 && ball.x + court.ball <= rightFace && moved.x + court.ball > rightFace) {
    const share = (rightFace - ball.x - court.ball) / (moved.x - ball.x);
    const y = offWalls({ ...ball, y: ball.y + ball.vy * seconds * share }).y;
    if (Math.abs(y - paddles[1]) <= court.paddleHalf + court.ball) return { ball: bounceOff(paddles[1], y, speed, -1), hit: "right", out: null };
  }
  if (moved.x + court.ball < 0) return { ball: moved, hit: null, out: "left" };
  if (moved.x - court.ball > court.width) return { ball: moved, hit: null, out: "right" };
  return { ball: moved, hit: null, out: null };
}

export function stepRally(rally: Rally, fromAt: number, toAt: number, random: () => number): { rally: Rally; scored: Seat | null } {
  if (rally.winner !== null || toAt <= fromAt) return { rally, scored: null };
  if (rally.ball === null) {
    if (toAt < rally.serveAt) return { rally, scored: null };
    const ball = serve(rally.toward, random);
    return stepRally({ ...rally, ball }, Math.max(fromAt, rally.serveAt), toAt, random);
  }
  const moved = moveBall(rally.ball, rally.paddles, toAt - fromAt);
  if (moved.out === null) return { rally: { ...rally, ball: moved.ball }, scored: null };
  const scored: Seat = moved.out === "left" ? "right" : "left";
  const score: [number, number] = scored === "left" ? [rally.score[0] + 1, rally.score[1]] : [rally.score[0], rally.score[1] + 1];
  const winner = score[0] >= pointsToWin ? "left" : score[1] >= pointsToWin ? "right" : null;
  return { rally: { ...rally, ball: null, score, serveAt: toAt + serveWaitMs, toward: scored === "left" ? 1 : -1, winner }, scored };
}
