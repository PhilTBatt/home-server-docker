import { createHash, randomBytes, randomInt } from "node:crypto";
import { court, moveBall, newRally, paddleAt, round3, stepRally, type Ball, type Rally, type Seat } from "./pong.js";

export const waitingMs = 5 * 60_000;
export const quietMs = 30_000;
export const mostGameMs = 20 * 60_000;
export const overShownMs = 10_000;
export const tickMs = 33;
export const paddleBumpMs = 100;
export const mostWrongCodes = 5;
export const mostWrongPerGame = 15;
export const mostAimsPerSecond = 60;
export const seatTokenPattern = /^[0-9a-f]{64}$/;
export const codePattern = /^\d{6}$/;
export const seats: readonly Seat[] = ["left", "right"];

export type GameState = "none" | "waiting" | "playing" | "over";
export type Ended = "won" | "stopped" | "left" | "quiet" | "unjoined" | "long";
export type Aim = { seq: number; y: number };
export type PongView = {
  seq: number;
  state: GameState;
  code: string | null;
  seats: [boolean, boolean];
  paddles: [number, number];
  ball: { x: number; y: number; vx: number; vy: number } | null;
  score: [number, number];
  winner: Seat | null;
  ended: Ended | null;
  startsInMs: number;
  court: typeof court;
};
export type SeatView = { seat: Seat; state: GameState; score: [number, number]; winner: Seat | null; others: boolean; startsInMs: number };
export type Joined = { token: string; seat: Seat; again: boolean } | "wrong" | "dropped" | "full" | "none";
export type Started = { code: string; seconds: number; again: boolean } | "playing";
export type GameTally = { started: number; joined: number; wrong: number; aims: number; stale: number; refused: number };
export type EndFacts = { ended: Ended; left: number; right: number; seconds: number; tally: GameTally };

type Holder = { hash: string; seat: Seat; lastSeq: number; heardAt: number; aimTimes: number[] };
type Game = { state: Exclude<GameState, "none">; code: string | null; startedAt: number; playAt: number; overAt: number; holders: Holder[]; rally: Rally; tickedAt: number; wrong: number[]; wrongAll: number; ended: Ended | null };

export type Games = {
  start(at: number): Started;
  join(code: string, held: string | undefined, at: number): Joined;
  seatOf(token: string | undefined): Seat | null;
  aim(token: string, aim: Aim, at: number): { kept: boolean; view: SeatView } | "busy" | null;
  me(token: string, at: number): SeatView | null;
  leave(token: string, at: number): boolean;
  stop(at: number): boolean;
  tick(at: number): void;
  running(): boolean;
  view(at: number): PongView;
  seq(): number;
  waitForChange(after: number, ms: number, signal: AbortSignal): Promise<void>;
  close(): void;
};

export function hashOf(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function readAim(body: unknown): Aim | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const given = body as Record<string, unknown>;
  if (Object.keys(given).length !== 2) return null;
  const { seq, y } = given;
  if (typeof seq !== "number" || !Number.isSafeInteger(seq) || seq < 0) return null;
  if (typeof y !== "number" || !Number.isFinite(y) || y < -1 || y > 1) return null;
  return { seq, y: y === 0 ? 0 : y };
}

export function createGames(options: { random?: () => number; makeToken?: () => string; makeCode?: () => string; onEnd?: (facts: EndFacts) => void; onStart?: () => void } = {}): Games {
  const random = options.random ?? Math.random;
  const makeToken = options.makeToken ?? (() => randomBytes(32).toString("hex"));
  const makeCode = options.makeCode ?? (() => String(randomInt(0, 1_000_000)).padStart(6, "0"));
  let game: Game | null = null;
  let seq = 0;
  let tally: GameTally = { started: 0, joined: 0, wrong: 0, aims: 0, stale: 0, refused: 0 };
  const waiters = new Set<() => void>();
  let paddlesMoved = false;
  let paddlesSentAt = -Infinity;

  const bump = () => {
    seq++;
    for (const waiter of [...waiters]) waiter();
  };
  const freshCode = (old: string | null): string => {
    let code = makeCode();
    while (!codePattern.test(code) || code === old) code = String(randomInt(0, 1_000_000)).padStart(6, "0");
    return code;
  };
  const holderOf = (token: string | undefined): Holder | null => {
    if (game === null || typeof token !== "string" || !seatTokenPattern.test(token)) return null;
    const hash = hashOf(token);
    return game.holders.find((one) => one.hash === hash) ?? null;
  };
  const startsIn = (at: number): number => {
    if (game === null || game.state !== "playing" || game.rally.ball !== null) return 0;
    return Math.max(0, game.rally.serveAt - at);
  };

  const turned = (before: Ball | null, after: Ball | null): boolean => {
    if (before === null || after === null) return before !== after;
    return Math.sign(before.vx) !== Math.sign(after.vx) || Math.sign(before.vy) !== Math.sign(after.vy);
  };
  const sendPaddles = (at: number, now: boolean) => {
    if (now || (paddlesMoved && at - paddlesSentAt >= paddleBumpMs)) {
      paddlesMoved = false;
      paddlesSentAt = at;
      bump();
    }
  };

  function finish(ended: Ended, at: number): void {
    if (game === null || game.state === "over") return;
    const was = game;
    was.state = "over";
    was.ended = ended;
    was.code = null;
    was.overAt = at;
    was.holders = [];
    was.rally = { ...was.rally, ball: null };
    const facts: EndFacts = { ended, left: was.rally.score[0], right: was.rally.score[1], seconds: Math.round((at - was.startedAt) / 1000), tally };
    tally = { started: 0, joined: 0, wrong: 0, aims: 0, stale: 0, refused: 0 };
    bump();
    options.onEnd?.(facts);
  }

  function seatView(holder: Holder, at: number): SeatView {
    const shown = game as Game;
    return { seat: holder.seat, state: shown.state, score: [...shown.rally.score], winner: shown.rally.winner, others: shown.holders.length === 2, startsInMs: startsIn(at) };
  }

  return {
    start(at) {
      if (game !== null && game.state === "playing") return "playing";
      if (game !== null && game.state === "waiting") return { code: game.code as string, seconds: Math.max(0, Math.ceil((game.startedAt + waitingMs - at) / 1000)), again: true };
      game = { state: "waiting", code: freshCode(null), startedAt: at, playAt: 0, overAt: 0, holders: [], rally: newRally(at, random), tickedAt: at, wrong: [], wrongAll: 0, ended: null };
      tally.started++;
      options.onStart?.();
      bump();
      return { code: game.code as string, seconds: Math.round(waitingMs / 1000), again: false };
    },
    join(code, held, at) {
      if (game === null || game.state === "over") return "none";
      const already = holderOf(held);
      if (already !== null) return { token: held as string, seat: already.seat, again: true };
      if (game.state !== "waiting" || game.code === null) return "full";
      if (code !== game.code) {
        tally.wrong++;
        game.wrongAll++;
        game.wrong = [...game.wrong.filter((one) => at - one < waitingMs), at];
        if (game.wrongAll >= mostWrongPerGame) {
          finish("unjoined", at);
          return "dropped";
        }
        if (game.wrong.length >= mostWrongCodes) {
          game.wrong = [];
          game.code = freshCode(game.code);
          bump();
          return "dropped";
        }
        return "wrong";
      }
      const taken = new Set(game.holders.map((one) => one.seat));
      const seat = seats.find((one) => !taken.has(one)) as Seat;
      let token = makeToken();
      while (!seatTokenPattern.test(token)) token = randomBytes(32).toString("hex");
      game.holders.push({ hash: hashOf(token), seat, lastSeq: -1, heardAt: at, aimTimes: [] });
      tally.joined++;
      game.wrong = [];
      if (game.holders.length === 2) {
        game.state = "playing";
        game.code = null;
        game.playAt = at;
        game.rally = newRally(at, random);
        game.tickedAt = at;
      }
      bump();
      return { token, seat, again: false };
    },
    seatOf: (token) => holderOf(token)?.seat ?? null,
    aim(token, aim, at) {
      const holder = holderOf(token);
      if (holder === null || game === null) return null;
      holder.aimTimes = holder.aimTimes.filter((one) => at - one < 1_000 && one <= at);
      if (holder.aimTimes.length >= mostAimsPerSecond) {
        tally.refused++;
        return "busy";
      }
      holder.aimTimes.push(at);
      holder.heardAt = at;
      if (aim.seq <= holder.lastSeq) {
        tally.stale++;
        return { kept: false, view: seatView(holder, at) };
      }
      holder.lastSeq = aim.seq;
      tally.aims++;
      const index = holder.seat === "left" ? 0 : 1;
      const paddles: [number, number] = [...game.rally.paddles];
      paddles[index] = paddleAt(aim.y);
      if (paddles[index] !== game.rally.paddles[index]) paddlesMoved = true;
      game.rally = { ...game.rally, paddles };
      return { kept: true, view: seatView(holder, at) };
    },
    me(token, at) {
      const holder = holderOf(token);
      if (holder === null) return null;
      holder.heardAt = Math.max(holder.heardAt, at);
      return seatView(holder, at);
    },
    leave(token, at) {
      const holder = holderOf(token);
      if (holder === null || game === null) return false;
      if (game.state === "playing") {
        finish("left", at);
        return true;
      }
      game.holders = game.holders.filter((one) => one !== holder);
      bump();
      return true;
    },
    stop(at) {
      if (game === null || game.state === "over") return false;
      finish("stopped", at);
      return true;
    },
    tick(at) {
      if (game === null) return;
      if (game.state === "over") {
        if (at - game.overAt >= overShownMs) {
          game = null;
          bump();
        }
        return;
      }
      if (game.state === "waiting") {
        if (at - game.startedAt >= waitingMs) finish("unjoined", at);
        else for (const holder of [...game.holders]) if (at - holder.heardAt >= quietMs) {
          game.holders = game.holders.filter((one) => one !== holder);
          bump();
        }
        if (game !== null && game.state === "waiting") sendPaddles(at, false);
        return;
      }
      if (game.holders.some((holder) => at - holder.heardAt >= quietMs)) return finish("quiet", at);
      if (at - game.playAt >= mostGameMs) return finish("long", at);
      const stepped = stepRally(game.rally, game.tickedAt, at, random);
      const event = stepped.scored !== null || turned(game.rally.ball, stepped.rally.ball);
      game.rally = stepped.rally;
      game.tickedAt = at;
      if (game.rally.winner !== null) return finish("won", at);
      sendPaddles(at, event);
    },
    running: () => game !== null,
    view(at) {
      const shown = game;
      if (shown === null) return { seq, state: "none", code: null, seats: [false, false], paddles: [court.height / 2, court.height / 2], ball: null, score: [0, 0], winner: null, ended: null, startsInMs: 0, court };
      const now = shown.rally.ball;
      const ahead = shown.state === "playing" && now !== null ? Math.min(Math.max(0, at - shown.tickedAt), tickMs * 2) : 0;
      const ball = now === null || ahead === 0 ? now : moveBall(now, shown.rally.paddles, ahead).ball;
      const taken = new Set(shown.holders.map((one) => one.seat));
      return {
        seq,
        state: shown.state,
        code: shown.state === "waiting" ? shown.code : null,
        seats: shown.state === "over" ? [false, false] : [taken.has("left"), taken.has("right")],
        paddles: [round3(shown.rally.paddles[0]), round3(shown.rally.paddles[1])],
        ball: ball === null ? null : { x: round3(ball.x), y: round3(ball.y), vx: round3(ball.vx), vy: round3(ball.vy) },
        score: [...shown.rally.score],
        winner: shown.rally.winner,
        ended: shown.ended,
        startsInMs: Math.round(startsIn(at)),
        court,
      };
    },
    seq: () => seq,
    waitForChange(after, ms, signal) {
      if (seq !== after || signal.aborted || ms <= 0) return Promise.resolve();
      return new Promise((resolve) => {
        const done = () => {
          clearTimeout(timer);
          waiters.delete(done);
          signal.removeEventListener("abort", done);
          resolve();
        };
        const timer = setTimeout(done, ms);
        waiters.add(done);
        signal.addEventListener("abort", done, { once: true });
      });
    },
    close() {
      game = null;
      for (const waiter of [...waiters]) waiter();
    },
  };
}
