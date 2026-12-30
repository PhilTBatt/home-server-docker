// @ts-check

import { createBackoff, createSeq, createThrottle, roundPoint } from "./wand.js";

/**
 * @typedef {{ x: number, y: number }} Spot
 * @typedef {{ kind: string, t?: number, x?: number, y?: number, turns?: number, heldMs?: number, [key: string]: unknown }} HandEvent
 * @typedef {{ kind: "aim", x: number, y: number } | { kind: "tap", x: number, y: number } | { kind: "press", x: number, y: number } | { kind: "release" } | { kind: "twist", turns: number } | { kind: "grab", x: number, y: number } | { kind: "let-go", x: number, y: number, vx: number, vy: number } | { kind: "spin", speed: number } | { kind: "stretch", zoom: number, turn: number, x: number, y: number } | { kind: "stretch-end" } | { kind: "rest" } | { kind: "pause" } | { kind: "resume" }} Signal
 * @typedef {{ path: string, body: Record<string, unknown> }} Sent
 * @typedef {{ wand?: boolean, hands?: boolean }} Features
 * @typedef {"" | "off" | "login" | "failed" | "hands-off"} SendNote
 * @typedef {"ok" | "refused" | "off" | "busy" | "failed"} Answer
 * @typedef {number | { status: number, kept?: boolean }} Reply
 * @typedef {"ok" | "stale" | "busy" | "failed" | "stopped" | "switched"} Outcome
 * @typedef {{ done: Promise<void>, cancel: () => void }} Timer
 * @typedef {{ post: (path: string, body: Record<string, unknown>, signal?: AbortSignal) => Promise<Reply>, now?: () => number, wait?: (ms: number) => Promise<void>, giveUp?: (ms: number) => Timer, features?: Features }} SenderOptions
 */

export const movePath = "/api/wand/move";
export const gesturePath = "/api/wand/gesture";
export const movesPerSecond = 30;
export const heartbeatMs = 2_000;
export const gestureGapMs = 120;
export const queueMost = 12;
export const holdAfterMs = 450;
export const twistMost = 1;
export const throwMost = 8;
export const spinMost = 4;
export const spinAtFlick = 0.16;
export const flickComfortable = 12;
export const spinCurve = 1.75;
export const flickSteep = 1.5;
export const zoomLeast = 0.2;
export const zoomMost = 5;
export const turnMost = 2;
export const stretchesPerSecond = 8;
export const stretchGapMs = 1000 / stretchesPerSecond;
export const endingTries = 4;
export const endingRetryMs = 250;
export const endings = Object.freeze(["let-go", "stretch-end", "rest", "release", "resume"]);
export const addedKinds = Object.freeze(["grab", "let-go", "stretch", "stretch-end", "spin", "rest", "press", "release", "pause", "resume"]);
export const pauseAfterMs = 600;
export const resumeAfterMs = 400;
export const sendTimeoutMs = 4_000;
export const endingTimeoutMs = 6_000;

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

/**
 * @param {unknown} value
 * @param {number} [instead]
 * @returns {number}
 */
function numberOr(value, instead = 0) {
  return typeof value === "number" && Number.isFinite(value) ? value : instead;
}

/**
 * @param {string} kind
 * @returns {boolean}
 */
export function isEnding(kind) {
  return endings.includes(kind);
}

/**
 * @param {number} vx
 * @param {number} vy
 * @returns {Signal | null}
 */
export function flickSignal(vx, vy) {
  if (!Number.isFinite(vx) || !Number.isFinite(vy)) return null;
  if (Math.abs(vy) >= Math.abs(vx) * flickSteep) return null;
  return { kind: "spin", speed: tidy(clamp(Math.sign(vx) * spinAtFlick * (Math.abs(vx) / flickComfortable) ** spinCurve, -spinMost, spinMost)) };
}

/** @type {Record<string, { at: boolean, hands: boolean, body: (signal: Record<string, unknown>) => Record<string, unknown>, instead?: string }>} */
export const gestures = {
  tap: { at: true, hands: false, body: () => ({ kind: "tap" }) },
  "hold-start": { at: true, hands: false, body: () => ({ kind: "hold-start" }) },
  "hold-end": { at: false, hands: false, body: () => ({ kind: "hold-end" }) },
  twist: { at: false, hands: false, body: (signal) => ({ kind: "twist", turns: tidy(clamp(Number(signal.turns), -twistMost, twistMost)) }) },
  grab: { at: true, hands: true, body: () => ({ kind: "grab" }) },
  "let-go": { at: true, hands: true, body: (signal) => ({ kind: "let-go", vx: tidy(clamp(numberOr(signal.vx), -throwMost, throwMost)), vy: tidy(clamp(numberOr(signal.vy), -throwMost, throwMost)) }) },
  spin: { at: false, hands: true, body: (signal) => ({ kind: "spin", speed: tidy(clamp(numberOr(signal.speed), -spinMost, spinMost)) }) },
  stretch: { at: false, hands: true, body: (signal) => ({ kind: "stretch", zoom: tidy(clamp(numberOr(signal.zoom, 1), zoomLeast, zoomMost)), turn: tidy(clamp(numberOr(signal.turn), -turnMost, turnMost)), ...wallSpot({ x: numberOr(signal.x), y: numberOr(signal.y) }) }) },
  "stretch-end": { at: false, hands: true, body: () => ({ kind: "stretch-end" }) },
  rest: { at: false, hands: true, body: () => ({ kind: "rest" }) },
  press: { at: true, hands: true, body: () => ({ kind: "press" }), instead: "hold-start" },
  release: { at: false, hands: true, body: () => ({ kind: "release" }), instead: "hold-end" },
  pause: { at: false, hands: true, body: () => ({ kind: "pause" }) },
  resume: { at: false, hands: true, body: () => ({ kind: "resume" }) },
};

/**
 * @param {string} kind
 * @returns {boolean}
 */
export function needsHands(kind) {
  return Object.hasOwn(gestures, kind) && gestures[kind].hands && gestures[kind].instead === undefined;
}

/**
 * @param {Signal | { kind: string, [key: string]: unknown }} signal
 * @param {() => number} seq
 * @param {Features} [features]
 * @returns {Sent[]}
 */
export function requestsFor(signal, seq, features = {}) {
  const given = /** @type {Record<string, unknown>} */ (signal);
  if (signal.kind === "aim") return [{ path: movePath, body: { seq: seq(), ...wallSpot({ x: Number(given.x), y: Number(given.y) }) } }];
  const named = Object.hasOwn(gestures, signal.kind) ? gestures[signal.kind] : undefined;
  const maker = named !== undefined && named.hands && features.hands !== true && named.instead !== undefined ? gestures[named.instead] : named;
  if (maker === undefined || (maker.hands && features.hands !== true)) return [];
  /** @type {Sent[]} */
  const sent = [];
  if (maker.at && Number.isFinite(given.x) && Number.isFinite(given.y)) sent.push({ path: movePath, body: { seq: seq(), ...wallSpot({ x: Number(given.x), y: Number(given.y) }) } });
  sent.push({ path: gesturePath, body: { seq: seq(), ...maker.body(given) } });
  return sent;
}

/**
 * @param {number} [afterMs]
 * @returns {{ take: (events: HandEvent[], t: number, paused?: boolean) => Signal[] }}
 */
export function createSignals(afterMs = holdAfterMs) {
  /** @type {{ t: number, x: number, y: number, held: boolean } | null} */
  let pinch = null;
  let told = false;
  let changing = Number.NaN;
  return {
    take(events, t, paused = false) {
      /** @type {Signal[]} */
      const signals = [];
      const endHold = () => {
        if (pinch !== null && pinch.held) signals.push({ kind: "release" });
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
        } else if (event.kind === "pinch-end") endHold();
        else if (event.kind === "sleep") {
          endHold();
          told = false;
          changing = Number.NaN;
          signals.push({ kind: "rest" });
        } else if (event.kind === "wake") {
          told = false;
          changing = Number.NaN;
        } else if (event.kind === "tap") signals.push({ kind: "tap", x, y });
        else if (event.kind === "twist") signals.push({ kind: "twist", turns: Number(event.turns) });
        else if (event.kind === "grab") {
          endHold();
          signals.push({ kind: "grab", x, y });
        }
        else if (event.kind === "let-go") signals.push({ kind: "let-go", x, y, vx: Number(event.vx), vy: Number(event.vy) });
        else if (event.kind === "flick") {
          const flicked = flickSignal(Number(event.vx), Number(event.vy));
          if (flicked !== null) signals.push(flicked);
        } else if (event.kind === "stretch-start") endHold();
        else if (event.kind === "stretch") signals.push({ kind: "stretch", zoom: Number(event.zoom), turn: Number(event.turn), x, y });
        else if (event.kind === "stretch-end") signals.push({ kind: "stretch-end" });
      }
      if (paused === told) changing = Number.NaN;
      else {
        if (Number.isNaN(changing)) changing = t;
        if (t - changing >= (paused ? pauseAfterMs : resumeAfterMs)) {
          told = paused;
          changing = Number.NaN;
          signals.push({ kind: paused ? "pause" : "resume" });
        }
      }
      if (pinch !== null && !pinch.held && t - pinch.t >= afterMs) {
        pinch.held = true;
        signals.push({ kind: "press", x: pinch.x, y: pinch.y });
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
  if (queue.length < queueMost) return [...queue, signal];
  if (!isEnding(signal.kind)) return queue;
  let at = queue.length - 1;
  while (at > 0 && isEnding(queue[at].kind)) at -= 1;
  return [...queue.slice(0, at), ...queue.slice(at + 1), signal];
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
  if (note === "off") return "The wand is switched off on the hub: it needs the wall, and a lockdown switches it off. Everything here still works: it just isn't going to the wall.";
  if (note === "failed") return "Couldn't reach the hub: trying again.";
  if (note === "hands-off") return "Hand control has been switched off on the hub (HANDS), so grabbing, throwing, spinning and stretching have stopped. Pointing and tapping still go to the wall.";
  return "";
}

/**
 * @param {number} ms
 * @returns {Timer}
 */
export function timerFor(ms) {
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let id;
  const done = new Promise((resolve) => {
    id = setTimeout(() => resolve(undefined), ms);
  });
  return { done: /** @type {Promise<void>} */ (done), cancel: () => clearTimeout(id) };
}

/**
 * @param {SenderOptions} options
 * @returns {{ take: (signals: Signal[], awake: boolean) => void, note: () => SendNote, sent: () => number, rest: (awake?: boolean) => void }}
 */
export function createSender(options) {
  const now = options.now ?? (() => Date.now());
  const wait = options.wait ?? ((ms) => new Promise((done) => setTimeout(done, ms)));
  const features = options.features ?? {};
  const giveUp = options.giveUp ?? timerFor;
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
  /** @type {Signal | null} */
  let stretch = null;
  let stretchAt = -Infinity;
  let handsOn = features.hands === true;
  let switched = false;
  /** @type {SendNote} */
  let note = features.wand === false ? "off" : "";
  let count = 0;

  const live = () => ({ ...features, hands: handsOn });

  /**
   * @param {Sent} sent
   * @returns {Promise<Outcome>}
   */
  const send = async (sent) => {
    /** @type {Reply} */
    let reply = 0;
    const control = new AbortController();
    const timer = giveUp(isEnding(String(sent.body.kind)) ? endingTimeoutMs : sendTimeoutMs);
    try {
      reply = await Promise.race([
        options.post(sent.path, sent.body, control.signal),
        timer.done.then(() => {
          control.abort();
          return 0;
        }),
      ]);
    } catch {
      reply = 0;
    } finally {
      timer.cancel();
    }
    const status = typeof reply === "number" ? reply : reply.status;
    const kept = typeof reply === "number" || reply.kept !== false;
    if (status === 400 && addedKinds.includes(String(sent.body.kind))) {
      handsOn = false;
      switched = true;
      return "switched";
    }
    const answer = answerOf(status);
    if (answer === "ok") {
      backoff.succeeded();
      count += 1;
      if (note === "failed") note = "";
      return kept ? "ok" : "stale";
    }
    if (answer === "refused") note = "login";
    else if (answer === "off") note = "off";
    else {
      backoff.failed(now());
      if (answer === "failed") note = "failed";
      return answer;
    }
    return "stopped";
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
    void send(requestsFor({ kind: "aim", x: going.x, y: going.y }, next, features)[0]).then((outcome) => {
      flying = false;
      if (outcome === "ok" || outcome === "stale") {
        sentAim = going;
        sentAt = now();
      }
    });
  };

  const stretchDue = () => stretch !== null && now() - stretchAt >= stretchGapMs;

  /**
   * @param {Signal} signal
   * @returns {Promise<Outcome>}
   */
  const deliver = async (signal) => {
    const ending = isEnding(signal.kind);
    const requests = requestsFor(signal, next, live());
    const last = requests[requests.length - 1];
    if (last === undefined) return "ok";
    for (const sent of requests.slice(0, -1)) {
      const outcome = await send(sent);
      if (outcome === "stopped" || (!ending && outcome !== "ok" && outcome !== "stale")) return outcome;
    }
    let final = last;
    let outcome = await send(final);
    if (outcome === "switched" && !needsHands(signal.kind)) {
      const instead = requestsFor(signal, next, live()).at(-1);
      if (instead === undefined) return outcome;
      final = instead;
      outcome = await send(final);
    }
    for (let tries = 1; ending && tries < endingTries && (outcome === "stale" || outcome === "busy" || outcome === "failed"); tries += 1) {
      await wait(endingRetryMs);
      outcome = await send({ path: final.path, body: { ...final.body, seq: next() } });
    }
    return outcome;
  };

  const drain = async () => {
    if (draining) return;
    draining = true;
    while (!stopped() && (queue.length > 0 || stretchDue())) {
      /** @type {Signal} */
      let signal;
      if (queue.length > 0) signal = /** @type {Signal} */ (queue.shift());
      else {
        signal = /** @type {Signal} */ (stretch);
        stretch = null;
      }
      if (!isEnding(signal.kind) && !backoff.ready(now())) continue;
      if (signal.kind === "stretch") stretchAt = now();
      const outcome = await deliver(signal);
      if (outcome === "busy" || outcome === "failed") {
        queue = queue.filter((one) => isEnding(one.kind));
        stretch = null;
      } else if (outcome === "switched") {
        queue = queue.filter((one) => !needsHands(one.kind));
        stretch = null;
      }
      await wait(gestureGapMs);
    }
    if (stopped()) {
      queue = [];
      stretch = null;
    }
    draining = false;
  };

  return {
    take(signals, awake) {
      if (stopped()) return;
      for (const signal of signals) {
        if (signal.kind === "aim") aim = wallSpot(signal);
        else if (needsHands(signal.kind) && !handsOn) continue;
        else if (signal.kind === "stretch") stretch = signal;
        else {
          if (signal.kind === "stretch-end" && stretch !== null) queue = queued(queue, stretch);
          if (signal.kind === "stretch-end" || signal.kind === "rest") stretch = null;
          queue = queued(queue, signal);
        }
      }
      pump(awake);
      if (queue.length > 0 || stretchDue()) void drain();
    },
    note: () => (note === "" && switched ? "hands-off" : note),
    sent: () => count,
    rest(awake = false) {
      aim = null;
      sentAim = null;
      stretch = null;
      queue = queue.filter((one) => isEnding(one.kind));
      if (awake && handsOn && !stopped()) {
        queue = queued(queue, { kind: "rest" });
        void drain();
      }
    },
  };
}
