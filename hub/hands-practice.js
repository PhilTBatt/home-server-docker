// @ts-check

/**
 * @typedef {[number, number, number]} Point
 * @typedef {{ side: "left" | "right", sure: number, points: Point[] }} Hand
 * @typedef {{ x: number, y: number, size: number, pinch: number, reach: number[] }} Measured
 * @typedef {{ kind: string, t?: number, x?: number, y?: number, vx?: number, vy?: number, heldMs?: number, zoom?: number, [key: string]: unknown }} HandEvent
 * @typedef {import("./hands-page.js").EngineState} EngineState
 * @typedef {"wake" | "corners" | "tap" | "hold" | "grab" | "throw" | "flick" | "stretch" | "sleep"} StepId
 * @typedef {{ id: StepId, line: string }} Step
 * @typedef {{ pinchOn: number, pinchOff: number, pinchDeep: number, grabOn: number, grabOff: number, grabDeep: number, grabMost: number, gainSlow: number, gainFast: number }} Defaults
 * @typedef {{ open: number[], pinched: number[], loose: number[], fist: number[], span: number[], wide: number, high: number }} Samples
 * @typedef {{ tuning: Partial<Defaults>, span: number, wide: number, high: number }} Tuned
 * @typedef {{ on: boolean, done: boolean, index: number, count: number, id: StepId | null, line: string, hint: string, corners: boolean[] }} PracticeView
 */

/** @type {Step[]} */
export const practiceSteps = [
  { id: "wake", line: "Hold up an open palm, fingers up, and keep it still until the ring fills." },
  { id: "corners", line: "Reach towards each corner of the wall in turn, as far as is comfortable, and pause there." },
  { id: "tap", line: "Touch your thumb and first finger together, then let go. That's a tap." },
  { id: "hold", line: "Pinch again and keep it closed for a moment before you let go." },
  { id: "grab", line: "Close your hand into a fist, move it across, then open it. Grab, drag, let go." },
  { id: "throw", line: "Make a fist, sweep it sideways and open your hand while it's still moving. That's a throw." },
  { id: "flick", line: "With an open hand, swipe quickly to one side and stop." },
  { id: "stretch", line: "Pinch with both hands and pull them apart, like stretching a picture." },
  { id: "sleep", line: "Drop your hand to your side. It goes back to sleep." },
];
export const asleepHint = "It's gone back to sleep: hold up an open palm again.";
export const doneLine = "That's all of them. It's tuned to your hand now.";
export const tuningStore = "hands-tuning";
export const tuningVersion = 1;
export const tunedKeys = ["pinchOn", "pinchOff", "grabOn", "grabOff", "gainSlow", "gainFast"];
export const samplesMost = 600;
export const samplesLeast = 8;
export const cornerOut = 0.4;
export const cornerUp = 0.25;
export const cornerStill = 0.6;
export const cornerPauseMs = 350;
export const holdLeastMs = 700;
export const dragLeast = 0.25;
export const throwLeast = 1;
export const stretchLeast = 0.15;
export const rangeLeast = 0.2;
export const usualHand = { pinchClosed: 0.12, pinchOpen: 0.75, fistClosed: 0.37, fistOpen: 0.96 };
export const shareLeast = 0.05;
export const shareMost = 0.9;
export const aboveDeep = 0.03;
export const belowMost = 0.05;
export const offGap = 0.08;
export const crossShare = 0.8;
export const gainLeast = 0.5;
export const gainMost = 2.5;
export const wallWide = 2;
export const closedShare = 0.1;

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
  return Math.round(value * 1000) / 1000;
}

/**
 * @param {number[]} values
 * @param {number} share
 * @returns {number}
 */
export function shareOf(values, share) {
  if (values.length === 0) return Number.NaN;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.round((sorted.length - 1) * share)))];
}

/**
 * @param {number[]} reach
 * @returns {number}
 */
export function looseOf(reach) {
  return (reach[1] + reach[2] + reach[3]) / 3;
}

/**
 * @param {number} threshold
 * @param {number} closed
 * @param {number} open
 * @returns {number}
 */
export function shareBetween(threshold, closed, open) {
  return clamp((threshold - closed) / (open - closed), shareLeast, shareMost);
}

/**
 * @returns {Samples}
 */
export function emptySamples() {
  return { open: [], pinched: [], loose: [], fist: [], span: [], wide: 0, high: 0 };
}

/**
 * @param {Samples} samples
 * @param {Defaults} defaults
 * @returns {Tuned}
 */
export function tuningFrom(samples, defaults) {
  /** @type {Partial<Defaults>} */
  const tuning = {};
  if (samples.open.length >= samplesLeast && samples.pinched.length >= samplesLeast) {
    const open = shareOf(samples.open, 0.5);
    const closed = shareOf(samples.pinched, closedShare);
    if (open - closed >= rangeLeast) {
      const on = clamp(closed + (open - closed) * shareBetween(defaults.pinchOn, usualHand.pinchClosed, usualHand.pinchOpen), defaults.pinchDeep + aboveDeep, 0.6);
      tuning.pinchOn = tidy(on);
      tuning.pinchOff = tidy(clamp(closed + (open - closed) * shareBetween(defaults.pinchOff, usualHand.pinchClosed, usualHand.pinchOpen), on + offGap, 0.9));
    }
  }
  if (samples.loose.length >= samplesLeast && samples.fist.length >= samplesLeast) {
    const open = shareOf(samples.loose, 0.5);
    const closed = shareOf(samples.fist, closedShare);
    if (open - closed >= rangeLeast) {
      const on = clamp(closed + (open - closed) * shareBetween(defaults.grabOn, usualHand.fistClosed, usualHand.fistOpen), defaults.grabDeep + aboveDeep, defaults.grabMost - belowMost);
      tuning.grabOn = tidy(on);
      tuning.grabOff = tidy(clamp(closed + (open - closed) * shareBetween(defaults.grabOff, usualHand.fistClosed, usualHand.fistOpen), on + offGap, 0.95));
    }
  }
  if (samples.wide > 0) {
    const fast = clamp(wallWide / (samples.wide * crossShare), gainLeast, gainMost);
    tuning.gainFast = tidy(fast);
    tuning.gainSlow = tidy((fast * defaults.gainSlow) / defaults.gainFast);
  }
  return { tuning, span: samples.span.length === 0 ? 0 : tidy(shareOf(samples.span, 0.5)), wide: tidy(samples.wide), high: tidy(samples.high) };
}

/**
 * @param {Tuned | null} before
 * @param {Tuned} next
 * @returns {Tuned}
 */
export function mergeTuned(before, next) {
  if (before === null) return next;
  return { tuning: { ...before.tuning, ...next.tuning }, span: next.span > 0 ? next.span : before.span, wide: next.wide > 0 ? next.wide : before.wide, high: next.wide > 0 ? next.high : before.high };
}

/**
 * @param {Tuned} tuned
 * @returns {string}
 */
export function storeText(tuned) {
  return JSON.stringify({ v: tuningVersion, ...tuned });
}

/**
 * @param {string | null} text
 * @returns {Tuned | null}
 */
export function readStored(text) {
  if (text === null || text.length > 2_000) return null;
  /** @type {unknown} */
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const given = /** @type {Record<string, unknown>} */ (value);
  if (given.v !== tuningVersion || typeof given.tuning !== "object" || given.tuning === null || Array.isArray(given.tuning)) return null;
  const fair = (/** @type {unknown} */ one) => typeof one === "number" && Number.isFinite(one) && one >= 0 && one <= 100;
  /** @type {Record<string, number>} */
  const tuning = {};
  for (const [key, one] of Object.entries(given.tuning)) {
    if (!tunedKeys.includes(key) || !fair(one) || one === 0) return null;
    tuning[key] = /** @type {number} */ (one);
  }
  if (!fair(given.span) || !fair(given.wide) || !fair(given.high)) return null;
  return { tuning, span: /** @type {number} */ (given.span), wide: /** @type {number} */ (given.wide), high: /** @type {number} */ (given.high) };
}

/**
 * @param {Tuned} tuned
 * @param {Defaults} defaults
 * @param {number} heightPixels
 * @returns {string[]}
 */
export function tunedLines(tuned, defaults, heightPixels) {
  const lines = [];
  if (tuned.span > 0) lines.push(`Your hand is ${Math.round(tuned.span * 100)}% of the picture's height${heightPixels > 0 ? ` (about ${Math.round(tuned.span * heightPixels)} px)` : ""}.`);
  if (tuned.wide > 0) lines.push(`Your comfortable reach is ${tuned.wide.toFixed(1)} palms across and ${tuned.high.toFixed(1)} up and down. ${Math.round(crossShare * 100)}% of that now crosses the wall.`);
  const all = { ...defaults, ...tuned.tuning };
  if (tuned.tuning.pinchOn !== undefined) lines.push(`A pinch counts when thumb and finger are closer than ${all.pinchOn.toFixed(2)} of a palm, and lets go past ${all.pinchOff.toFixed(2)}.`);
  if (tuned.tuning.grabOn !== undefined) lines.push(`A fist counts when your fingers curl below ${all.grabOn.toFixed(2)} of their length, and opens past ${all.grabOff.toFixed(2)}.`);
  return lines;
}

/**
 * @param {{ measure: (hand: Hand, aspect: number) => Measured | null, defaults: Defaults }} options
 * @returns {{ start: () => void, stop: () => void, skip: () => boolean, take: (events: HandEvent[], state: EngineState, hands: Hand[], aspect: number, t: number) => boolean, view: () => PracticeView, tuned: () => Tuned }}
 */
export function createPractice(options) {
  let on = false;
  let done = false;
  let index = 0;
  let samples = emptySamples();
  /** @type {boolean[]} */
  let corners = [false, false, false, false];
  /** @type {{ x: number, y: number }[]} */
  let reached = [];
  /** @type {{ x: number, y: number, size: number } | null} */
  let origin = null;
  /** @type {{ x: number, y: number, t: number } | null} */
  let rest = null;
  /** @type {{ x: number, y: number } | null} */
  let grabbed = null;
  let dragged = 0;
  let asleep = false;

  /**
   * @param {number[]} list
   * @param {number} value
   */
  const keep = (list, value) => {
    if (!Number.isFinite(value)) return;
    list.push(value);
    if (list.length > samplesMost) list.shift();
  };

  const enter = () => {
    corners = [false, false, false, false];
    reached = [];
    origin = null;
    rest = null;
    grabbed = null;
    dragged = 0;
  };

  const advance = () => {
    index += 1;
    enter();
    if (index >= practiceSteps.length) {
      done = true;
      on = false;
    }
    return true;
  };

  /**
   * @param {Measured} me
   * @param {number} t
   * @returns {boolean}
   */
  const cornersStep = (me, t) => {
    if (origin === null) origin = { x: me.x, y: me.y, size: me.size };
    const dx = (me.x - origin.x) / origin.size;
    const dy = (me.y - origin.y) / origin.size;
    if (rest === null || Math.hypot(dx - rest.x, dy - rest.y) > cornerStill) rest = { x: dx, y: dy, t };
    if (t - rest.t < cornerPauseMs || Math.abs(dx) < cornerOut || Math.abs(dy) < cornerUp) return false;
    const which = (dy < 0 ? 0 : 2) + (dx < 0 ? 0 : 1);
    if (corners[which]) return false;
    corners[which] = true;
    reached[which] = { x: dx, y: dy };
    if (!corners.every(Boolean)) return false;
    samples.wide = (reached[1].x + reached[3].x - reached[0].x - reached[2].x) / 2;
    samples.high = (reached[2].y + reached[3].y - reached[0].y - reached[1].y) / 2;
    return true;
  };

  return {
    start() {
      on = true;
      done = false;
      index = 0;
      samples = emptySamples();
      asleep = false;
      enter();
    },
    stop() {
      on = false;
    },
    skip() {
      if (!on) return false;
      return advance();
    },
    take(events, state, hands, aspect, t) {
      if (!on) return false;
      const id = practiceSteps[index].id;
      asleep = !state.awake && id !== "wake" && id !== "sleep";
      const hand = hands.find((one) => one.side === state.side) ?? hands[0];
      const me = hand === undefined ? null : options.measure(hand, aspect);
      if (me !== null && state.awake) {
        const loose = looseOf(me.reach);
        if (state.mode === "aim") {
          keep(samples.open, me.pinch);
          keep(samples.loose, loose);
          if (state.seen.span > 0) keep(samples.span, state.seen.span);
        }
        if (id === "tap" || id === "hold") keep(samples.pinched, me.pinch);
        else if (id === "grab" || id === "throw") keep(samples.fist, loose);
      }
      if (id === "corners") return me !== null && state.awake && cornersStep(me, t) ? advance() : false;
      for (const event of events) {
        if (id === "wake" && event.kind === "wake") return advance();
        if (id === "tap" && event.kind === "tap") return advance();
        if (id === "hold" && event.kind === "pinch-end" && Number(event.heldMs) >= holdLeastMs) return advance();
        if (id === "grab") {
          if (event.kind === "grab") {
            grabbed = { x: Number(event.x), y: Number(event.y) };
            dragged = 0;
          } else if (event.kind === "aim" && grabbed !== null) dragged = Math.max(dragged, Math.hypot(Number(event.x) - grabbed.x, Number(event.y) - grabbed.y));
          else if (event.kind === "let-go") {
            const far = grabbed === null ? 0 : Math.max(dragged, Math.hypot(Number(event.x) - grabbed.x, Number(event.y) - grabbed.y));
            grabbed = null;
            if (far >= dragLeast) return advance();
          }
        }
        if (id === "throw" && event.kind === "let-go" && Math.hypot(Number(event.vx), Number(event.vy)) >= throwLeast) return advance();
        if (id === "flick" && event.kind === "flick") return advance();
        if (id === "stretch" && event.kind === "stretch" && Math.abs(Number(event.zoom) - 1) >= stretchLeast) return advance();
        if (id === "sleep" && event.kind === "sleep") return advance();
      }
      if (id === "sleep" && !state.awake && state.seen.hands === 0) return advance();
      return false;
    },
    view() {
      const step = on ? practiceSteps[index] : null;
      return { on, done, index, count: practiceSteps.length, id: step?.id ?? null, line: step?.line ?? (done ? doneLine : ""), hint: on && asleep ? asleepHint : "", corners: [...corners] };
    },
    tuned() {
      return tuningFrom(samples, options.defaults);
    },
  };
}
