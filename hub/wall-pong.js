// @ts-check

/**
 * @typedef {"none" | "waiting" | "playing" | "over"} PongState
 * @typedef {"left" | "right"} Seat
 * @typedef {"won" | "stopped" | "left" | "quiet" | "unjoined" | "long"} Ended
 * @typedef {{ x: number, y: number, vx: number, vy: number }} Ball
 * @typedef {{ width: number, height: number, paddleX: number, paddleHalf: number, paddleThick: number, ball: number }} Court
 * @typedef {{ seq: number, state: PongState, code: string | null, seats: [boolean, boolean], paddles: [number, number], ball: Ball | null, score: [number, number], winner: Seat | null, ended: Ended | null, startsInMs: number, court: Court }} PongView
 * @typedef {{ x: number, y: number, width: number, height: number }} Rect
 * @typedef {{ paddles: [Rect, Rect], ball: Rect | null, net: Rect[] }} PongPlan
 * @typedef {{ refused: (response: Response) => boolean, pause: (ms: number, signal: AbortSignal) => Promise<void>, on: () => boolean }} PongHooks
 */

export const pongStates = ["none", "waiting", "playing", "over"];
export const endedKinds = ["won", "stopped", "left", "quiet", "unjoined", "long"];
export const stage = { width: 1280, height: 720 };
export const pongLimitMs = 30_000;
export const offGapMs = 60_000;
export const notOnGapMs = 5_000;
export const quietGapMs = 0;
export const backoffFirstMs = 1_000;
export const backoffMostMs = 30_000;
export const aheadMostMs = 5_000;
export const busyGapMs = 1_000;
export const netDashes = 15;
export const joinPage = "hub.home/pong.html";

/** @type {Record<Ended, string>} */
export const endedLines = {
  won: "",
  stopped: "Game stopped",
  left: "A player left the game",
  quiet: "A phone went quiet, so the game ended",
  unjoined: "Nobody joined, so the game ended",
  long: "Time's up",
};

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @param {number} low
 * @param {number} high
 * @returns {value is number}
 */
function within(value, low, high) {
  return typeof value === "number" && Number.isFinite(value) && value >= low && value <= high;
}

/**
 * @param {unknown} value
 * @returns {Court | null}
 */
function readCourt(value) {
  if (!isObject(value)) return null;
  const { width, height, paddleX, paddleHalf, paddleThick, ball } = value;
  if (!within(width, 1, 100) || !within(height, 1, 100) || !within(paddleX, 0, width / 4) || !within(paddleHalf, 0.01, height / 2) || !within(paddleThick, 0.01, width / 8) || !within(ball, 0.01, height / 4)) return null;
  return { width, height, paddleX, paddleHalf, paddleThick, ball };
}

/**
 * @param {unknown} value
 * @returns {PongView | null}
 */
export function readPong(value) {
  if (!isObject(value) || !Number.isSafeInteger(value.seq) || typeof value.state !== "string" || !pongStates.includes(value.state)) return null;
  const court = readCourt(value.court);
  if (court === null) return null;
  const state = /** @type {PongState} */ (value.state);
  const code = value.code;
  if (code !== null && (typeof code !== "string" || !/^\d{6}$/.test(code) || state !== "waiting")) return null;
  const seats = value.seats;
  if (!Array.isArray(seats) || seats.length !== 2 || !seats.every((one) => typeof one === "boolean")) return null;
  const paddles = value.paddles;
  if (!Array.isArray(paddles) || paddles.length !== 2 || !paddles.every((one) => within(one, 0, court.height))) return null;
  const score = value.score;
  if (!Array.isArray(score) || score.length !== 2 || !score.every((one) => Number.isSafeInteger(one) && one >= 0 && one <= 99)) return null;
  const winner = value.winner;
  if (winner !== null && winner !== "left" && winner !== "right") return null;
  const ended = value.ended;
  if (ended !== null && (typeof ended !== "string" || !endedKinds.includes(ended))) return null;
  if (!within(value.startsInMs, 0, 60_000)) return null;
  /** @type {Ball | null} */
  let ball = null;
  if (value.ball !== null) {
    const given = value.ball;
    if (!isObject(given) || !within(given.x, -court.width, court.width * 2) || !within(given.y, 0, court.height) || !within(given.vx, -100, 100) || !within(given.vy, -100, 100)) return null;
    ball = { x: given.x, y: given.y, vx: given.vx, vy: given.vy };
  }
  return {
    seq: /** @type {number} */ (value.seq),
    state,
    code: /** @type {string | null} */ (code),
    seats: [seats[0], seats[1]],
    paddles: [paddles[0], paddles[1]],
    ball,
    score: [score[0], score[1]],
    winner: /** @type {Seat | null} */ (winner),
    ended: /** @type {Ended | null} */ (ended),
    startsInMs: value.startsInMs,
    court,
  };
}

/**
 * @param {unknown} picture
 * @returns {boolean}
 */
export function gamesOn(picture) {
  return typeof picture === "object" && picture !== null && !Array.isArray(picture) && /** @type {{ games?: unknown }} */ (picture).games === true;
}

/**
 * @param {number} after
 * @returns {string}
 */
export function pongAddress(after) {
  return `/api/wall/pong?after=${Number.isSafeInteger(after) && after >= -1 ? after : -1}`;
}

/**
 * @param {number} failures
 * @returns {number}
 */
export function backoffMs(failures) {
  if (failures <= 0) return 0;
  return Math.min(backoffMostMs, backoffFirstMs * 2 ** Math.min(failures - 1, 10));
}

/**
 * @param {number} status
 * @param {number} asked
 * @param {number} seq
 * @returns {number}
 */
export function gapAfter(status, asked, seq) {
  if (status === 404) return offGapMs;
  if (status === 429) return busyGapMs;
  return seq === asked ? busyGapMs : quietGapMs;
}

/**
 * @param {Ball} ball
 * @param {number} ms
 * @param {Court} court
 * @returns {{ x: number, y: number }}
 */
export function ballAt(ball, ms, court) {
  const seconds = Math.min(aheadMostMs, Math.max(0, ms)) / 1000;
  const top = court.ball;
  const span = court.height - 2 * court.ball;
  let y = ball.y + ball.vy * seconds - top;
  if (span > 0) {
    const folded = ((y % (2 * span)) + 2 * span) % (2 * span);
    y = folded > span ? 2 * span - folded : folded;
  }
  return { x: Math.round((ball.x + ball.vx * seconds) * 1000) / 1000, y: Math.round((y + top) * 1000) / 1000 };
}

/**
 * @param {Court} court
 * @returns {number}
 */
export function scaleOf(court) {
  return Math.min(stage.width / court.width, stage.height / court.height);
}

/**
 * @param {PongView} view
 * @param {{ x: number, y: number } | null} ball
 * @returns {PongPlan}
 */
export function planCourt(view, ball) {
  const court = view.court;
  const scale = scaleOf(court);
  const left = (stage.width - court.width * scale) / 2;
  const top = (stage.height - court.height * scale) / 2;
  /**
   * @param {number} x
   * @param {number} y
   * @param {number} width
   * @param {number} height
   * @returns {Rect}
   */
  const rect = (x, y, width, height) => ({ x: Math.round(left + x * scale), y: Math.round(top + y * scale), width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) });
  const thick = court.paddleThick;
  const half = court.paddleHalf;
  const paddles = /** @type {[Rect, Rect]} */ ([rect(court.paddleX - thick / 2, view.paddles[0] - half, thick, half * 2), rect(court.width - court.paddleX - thick / 2, view.paddles[1] - half, thick, half * 2)]);
  const dash = court.height / (netDashes * 2);
  /** @type {Rect[]} */
  const net = [];
  for (let i = 0; i < netDashes; i++) net.push(rect(court.width / 2 - 0.04, dash * (i * 2 + 0.5), 0.08, dash));
  const shown = ball !== null && ball.x >= -court.ball && ball.x <= court.width + court.ball ? rect(ball.x - court.ball, ball.y - court.ball, court.ball * 2, court.ball * 2) : null;
  return { paddles, ball: shown, net };
}

/**
 * @param {string} code
 * @returns {string}
 */
export function codeText(code) {
  return /^\d{6}$/.test(code) ? `${code.slice(0, 3)} ${code.slice(3)}` : "";
}

/**
 * @param {Seat} seat
 * @returns {string}
 */
function sideName(seat) {
  return seat === "left" ? "Left" : "Right";
}

/**
 * @param {PongView} view
 * @param {number} sinceMs
 * @returns {{ big: string, small: string }}
 */
export function pongLines(view, sinceMs) {
  if (view.state === "waiting") {
    const ready = view.seats.filter(Boolean).length;
    return { big: view.code === null ? "" : codeText(view.code), small: `Play Pong: open ${joinPage} on a phone and type this code. ${ready === 0 ? "Two players needed." : "One player in, one more needed."}` };
  }
  if (view.state === "playing") {
    const left = Math.max(0, view.startsInMs - Math.max(0, sinceMs));
    if (view.ball === null && left > 0) return { big: String(Math.ceil(left / 1000)), small: "Tilt your phone to move your paddle" };
    return { big: "", small: "" };
  }
  if (view.state === "over") {
    const score = `${view.score[0]} - ${view.score[1]}`;
    if (view.ended === "won" && view.winner !== null) return { big: `${sideName(view.winner)} wins`, small: score };
    return { big: view.ended === null ? "Game over" : endedLines[view.ended] || "Game over", small: score };
  }
  return { big: "", small: "" };
}

/**
 * @param {PongView | null} view
 * @param {boolean} pageOpen
 * @returns {boolean}
 */
export function pongCovers(view, pageOpen) {
  return view !== null && !(view.state === "waiting" && pageOpen);
}

/**
 * @param {PongView} view
 * @returns {boolean}
 */
export function moving(view) {
  return view.state === "playing" && view.ball !== null;
}

/**
 * @param {HTMLElement} stageElement
 * @returns {{ layer: HTMLElement, canvas: HTMLCanvasElement, big: HTMLElement, small: HTMLElement, scores: [HTMLElement, HTMLElement] }}
 */
function buildLayer(stageElement) {
  const layer = document.createElement("section");
  layer.className = "pg";
  layer.setAttribute("aria-label", "Pong");
  const canvas = document.createElement("canvas");
  canvas.className = "pg-court";
  canvas.width = stage.width;
  canvas.height = stage.height;
  const left = document.createElement("span");
  left.className = "pg-score pg-score-left";
  const right = document.createElement("span");
  right.className = "pg-score pg-score-right";
  const big = document.createElement("p");
  big.className = "pg-big";
  const small = document.createElement("p");
  small.className = "pg-small";
  layer.append(canvas, left, right, big, small);
  layer.hidden = true;
  stageElement.append(layer);
  return { layer, canvas, big, small, scores: [left, right] };
}

/**
 * @param {CanvasRenderingContext2D} context
 * @param {PongPlan} plan
 */
function drawPlan(context, plan) {
  context.clearRect(0, 0, stage.width, stage.height);
  context.fillStyle = "rgba(255, 255, 255, 0.25)";
  for (const dash of plan.net) context.fillRect(dash.x, dash.y, dash.width, dash.height);
  context.fillStyle = "#e8f1ff";
  for (const paddle of plan.paddles) context.fillRect(paddle.x, paddle.y, paddle.width, paddle.height);
  if (plan.ball !== null) context.fillRect(plan.ball.x, plan.ball.y, plan.ball.width, plan.ball.height);
}

/**
 * @param {HTMLElement} element
 * @param {string} text
 */
function setText(element, text) {
  if (element.textContent !== text) element.textContent = text;
}

/**
 * @param {HTMLElement} stageElement
 * @param {AbortSignal} signal
 * @param {PongHooks} hooks
 */
export async function followPong(stageElement, signal, hooks) {
  /** @type {ReturnType<typeof buildLayer> | null} */
  let parts = null;
  /** @type {PongView | null} */
  let view = null;
  let seenAt = 0;
  let seq = -1;
  let failures = 0;
  let frame = 0;
  /** @type {ReturnType<typeof setInterval> | null} */
  let watching = null;

  const stopFrames = () => {
    if (frame !== 0) cancelAnimationFrame(frame);
    frame = 0;
  };
  const draw = () => {
    frame = 0;
    if (parts === null || view === null) return;
    const since = performance.now() - seenAt;
    const context = parts.canvas.getContext("2d");
    if (context !== null) drawPlan(context, planCourt(view, view.ball === null ? null : ballAt(view.ball, since, view.court)));
    const lines = pongLines(view, since);
    setText(parts.big, lines.big);
    setText(parts.small, lines.small);
    if (!document.hidden && (moving(view) || lines.big !== "" && view.state === "playing")) frame = requestAnimationFrame(draw);
  };
  const cover = () => {
    const covers = pongCovers(view, stageElement.classList.contains("opened"));
    document.body.classList.toggle("pg-on", covers);
    if (parts !== null) parts.layer.hidden = !covers;
    const waiting = view !== null && view.state === "waiting";
    if (waiting && watching === null) watching = setInterval(cover, 1000);
    if (!waiting && watching !== null) {
      clearInterval(watching);
      watching = null;
    }
  };
  /**
   * @param {PongView | null} next
   */
  const show = (next) => {
    view = next !== null && next.state !== "none" ? next : null;
    seenAt = performance.now();
    cover();
    if (view === null) {
      stopFrames();
      return;
    }
    if (parts === null) parts = buildLayer(stageElement);
    cover();
    parts.layer.dataset.state = view.state;
    setText(parts.scores[0], view.state === "waiting" ? "" : String(view.score[0]));
    setText(parts.scores[1], view.state === "waiting" ? "" : String(view.score[1]));
    if (frame === 0) draw();
  };
  const awake = () => {
    if (document.hidden) stopFrames();
    else if (view !== null && frame === 0) draw();
  };
  document.addEventListener("visibilitychange", awake);
  signal.addEventListener("abort", () => {
    document.removeEventListener("visibilitychange", awake);
    show(null);
  }, { once: true });

  while (!signal.aborted) {
    if (!hooks.on()) {
      show(null);
      seq = -1;
      await hooks.pause(notOnGapMs, signal);
      continue;
    }
    let gap = quietGapMs;
    const asking = new AbortController();
    const stop = () => asking.abort();
    const timer = setTimeout(stop, pongLimitMs);
    signal.addEventListener("abort", stop, { once: true });
    try {
      const asked = seq;
      const response = await fetch(pongAddress(asked), { cache: "no-store", signal: asking.signal });
      if (hooks.refused(response)) return;
      if (response.status === 404) {
        show(null);
        seq = -1;
      } else if (!response.ok && response.status !== 429) throw new Error(`the hub answered ${response.status}`);
      else if (response.ok) {
        const read = readPong(await response.json());
        if (read === null) throw new Error("the hub's answer was odd");
        failures = 0;
        seq = read.seq;
        show(read);
      }
      gap = gapAfter(response.status, asked, seq);
    } catch {
      if (signal.aborted) return;
      failures++;
      gap = backoffMs(failures);
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", stop);
    }
    if (gap > 0) await hooks.pause(gap, signal);
  }
}
