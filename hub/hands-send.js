// @ts-check

import { createBackoff, createSeq, createThrottle, roundPoint } from "./wand.js";

/**
 * @typedef {{ x: number, y: number }} Spot
 * @typedef {{ kind: string, t?: number, x?: number, y?: number, turns?: number, heldMs?: number, [key: string]: unknown }} HandEvent
 * @typedef {{ kind: "aim", x: number, y: number } | { kind: "tap", x: number, y: number } | { kind: "hold-start", x: number, y: number } | { kind: "hold-end" } | { kind: "twist", turns: number }} Signal
 * @typedef {{ path: string, body: Record<string, unknown> }} Sent
 * @typedef {{ wand?: boolean, hands?: boolean }} Features
 * @typedef {"" | "off" | "login" | "failed"} SendNote
 * @typedef {"ok" | "refused" | "off" | "busy" | "failed"} Answer
 * @typedef {{ post: (path: string, body: Record<string, unknown>) => Promise<number>, now?: () => number, wait?: (ms: number) => Promise<void>, features?: Features }} SenderOptions
 */

export const movePath = "/api/wand/move";
export const gesturePath = "/api/wand/gesture";
export const movesPerSecond = 30;
export const heartbeatMs = 2_000;
export const gestureGapMs = 120;
export const queueMost = 12;
export const holdAfterMs = 450;
export const twistMost = 1;

/**
 * @param {number} value
 * @param {number} low
 * @param {number} high
 * @returns {number}
 */
function clamp(value, low, high) {
  return Math.min(high, Math.max(low, value));
}

/**
 * @param {number} value
 * @returns {number}
 */
function tidy(value) {
  const rounded = Math.round(value * 1000) / 1000;
  return rounded === 0 ? 0 : rounded;
}

/**
 * @param {Spot} spot
 * @returns {Spot}
 */
export function wallSpot(spot) {
  const rounded = roundPoint({ x: clamp(spot.x, -1, 1), y: clamp(spot.y, -1, 1) });
  return { x: rounded.x === 0 ? 0 : rounded.x, y: rounded.y === 0 ? 0 : rounded.y };
}

/** @type {Record<string, { at: boolean, hands: boolean, body: (signal: Record<string, unknown>) => Record<string, unknown> }>} */
export const gestures = {
  tap: { at: true, hands: false, body: () => ({ kind: "tap" }) },
  "hold-start": { at: true, hands: false, body: () => ({ kind: "hold-start" }) },
  "hold-end": { at: false, hands: false, body: () => ({ kind: "hold-end" }) },
  twist: { at: false, hands: false, body: (signal) => ({ kind: "twist", turns: tidy(clamp(Number(signal.turns), -twistMost, twistMost)) }) },
};

/**
 * @param {Signal | { kind: string, [key: string]: unknown }} signal
 * @param {() => number} seq
 * @param {Features} [features]
 * @returns {Sent[]}
 */
export function requestsFor(signal, seq, features = {}) {
  const given = /** @type {Record<string, unknown>} */ (signal);
  if (signal.kind === "aim") return [{ path: movePath, body: { seq: seq(), ...wallSpot({ x: Number(given.x), y: Number(given.y) }) } }];
  const maker = Object.hasOwn(gestures, signal.kind) ? gestures[signal.kind] : undefined;
  if (maker === undefined || (maker.hands && features.hands !== true)) return [];
  /** @type {Sent[]} */
  const sent = [];
  if (maker.at && Number.isFinite(given.x) && Number.isFinite(given.y)) sent.push({ path: movePath, body: { seq: seq(), ...wallSpot({ x: Number(given.x), y: Number(given.y) }) } });
  sent.push({ path: gesturePath, body: { seq: seq(), ...maker.body(given) } });
  return sent;
}

/**
 * @param {number} [afterMs]
 * @returns {{ take: (events: HandEvent[], t: number) => Signal[] }}
 */
export function createSignals(afterMs = holdAfterMs) {
  /** @type {{ t: number, x: number, y: number, held: boolean } | null} */
  let pinch = null;
  return {
    take(events, t) {
      /** @type {Signal[]} */
      const signals = [];
      const endHold = () => {
        if (pinch !== null && pinch.held) signals.push({ kind: "hold-end" });
        pinch = null;
      };
      for (const event of events) {
        const x = Number(event.x);
        const y = Number(event.y);
        if (event.kind === "aim") {
          signals.push({ kind: "aim", x, y });
          if (pinch !== null) {
            pinch.x = x;
            pinch.y = y;
          }
        } else if (event.kind === "pinch-start") {
          endHold();
          pinch = { t: Number.isFinite(event.t) ? Number(event.t) : t, x, y, held: false };
        } else if (event.kind === "pinch-end" || event.kind === "sleep") endHold();
        else if (event.kind === "tap") signals.push({ kind: "tap", x, y });
        else if (event.kind === "twist") signals.push({ kind: "twist", turns: Number(event.turns) });
      }
      if (pinch !== null && !pinch.held && t - pinch.t >= afterMs) {
        pinch.held = true;
        signals.push({ kind: "hold-start", x: pinch.x, y: pinch.y });
      }
      return signals;
    },
  };
}

/**
 * @param {Signal[]} queue
 * @param {Signal} signal
 * @returns {Signal[]}
 */
export function queued(queue, signal) {
  const last = queue[queue.length - 1];
  if (signal.kind === "twist" && last !== undefined && last.kind === "twist") return [...queue.slice(0, -1), { kind: "twist", turns: clamp(last.turns + signal.turns, -twistMost, twistMost) }];
  if (queue.length >= queueMost) return queue;
  return [...queue, signal];
}

/**
 * @param {number} status
 * @returns {Answer}
 */
export function answerOf(status) {
  if (status === 401) return "refused";
  if (status === 404) return "off";
  if ((status >= 200 && status < 300) || status === 409 || status === 403) return "ok";
  if (status === 429) return "busy";
  return "failed";
}

/**
 * @param {SendNote} note
 * @returns {string}
 */
export function noteWords(note) {
  if (note === "login") return "Log in on the hub page first, then come back.";
  if (note === "off") return "The wand is switched off on the hub (WAND). Everything here still works: it just isn't going to the wall.";
  if (note === "failed") return "Couldn't reach the hub: trying again.";
  return "";
}

/**
 * @param {SenderOptions} options
 * @returns {{ take: (signals: Signal[], awake: boolean) => void, note: () => SendNote, sent: () => number, rest: () => void }}
 */
export function createSender(options) {
  const now = options.now ?? (() => Date.now());
  const wait = options.wait ?? ((ms) => new Promise((done) => setTimeout(done, ms)));
  const features = options.features ?? {};
  const seq = createSeq();
  const throttle = createThrottle(movesPerSecond);
  const backoff = createBackoff();
  const next = () => seq.next(now());
  /** @type {Spot | null} */
  let aim = null;
  /** @type {Spot | null} */
  let sentAim = null;
  let sentAt = -Infinity;
  let flying = false;
  let draining = false;
  /** @type {Signal[]} */
  let queue = [];
  /** @type {SendNote} */
  let note = features.wand === false ? "off" : "";
  let count = 0;

  /**
   * @param {Sent} sent
   * @returns {Promise<boolean>}
   */
  const send = async (sent) => {
    let status = 0;
    try {
      status = await options.post(sent.path, sent.body);
    } catch {
      status = 0;
    }
    const answer = answerOf(status);
    if (answer === "ok") {
      backoff.succeeded();
      count += 1;
      if (note === "failed") note = "";
      return true;
    }
    if (answer === "refused") note = "login";
    else if (answer === "off") note = "off";
    else {
      backoff.failed(now());
      if (answer === "failed") note = "failed";
    }
    return false;
  };

  const stopped = () => note === "login" || note === "off";

  /**
   * @param {boolean} awake
   */
  const pump = (awake) => {
    if (flying || stopped() || aim === null || !backoff.ready(now())) return;
    const changed = sentAim === null || sentAim.x !== aim.x || sentAim.y !== aim.y;
    if (!changed && !(awake && now() - sentAt >= heartbeatMs)) return;
    if (!throttle.ready(now())) return;
    const going = aim;
    flying = true;
    void send(requestsFor({ kind: "aim", x: going.x, y: going.y }, next, features)[0]).then((ok) => {
      flying = false;
      if (ok) {
        sentAim = going;
        sentAt = now();
      }
    });
  };

  const drain = async () => {
    if (draining) return;
    draining = true;
    while (queue.length > 0 && !stopped()) {
      if (!backoff.ready(now())) {
        queue = [];
        break;
      }
      const signal = /** @type {Signal} */ (queue.shift());
      let ok = true;
      for (const sent of requestsFor(signal, next, features)) {
        ok = await send(sent);
        if (!ok) break;
      }
      if (!ok) {
        queue = [];
        break;
      }
      await wait(gestureGapMs);
    }
    if (stopped()) queue = [];
    draining = false;
  };

  return {
    take(signals, awake) {
      if (stopped()) return;
      for (const signal of signals) {
        if (signal.kind === "aim") aim = wallSpot(signal);
        else queue = queued(queue, signal);
      }
      pump(awake);
      if (queue.length > 0) void drain();
    },
    note: () => note,
    sent: () => count,
    rest() {
      aim = null;
      sentAim = null;
      queue = [];
    },
  };
}
