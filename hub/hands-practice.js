// @ts-check

/**
 * @typedef {[number, number, number]} Point
 * @typedef {{ side: "left" | "right", sure: number, points: Point[] }} Hand
 * @typedef {{ x: number, y: number, size: number, pinch: number, reach: number[], open?: number[], face?: number, tilt?: number }} Measured
 * @typedef {{ kind: string, t?: number, x?: number, y?: number, vx?: number, vy?: number, heldMs?: number, zoom?: number, [key: string]: unknown }} HandEvent
 * @typedef {import("./hands-page.js").EngineState} EngineState
 * @typedef {"wake" | "corners" | "tap" | "hold" | "grab" | "throw" | "flick" | "stretch" | "sleep"} StepId
 * @typedef {{ id: StepId, name: string, line: string }} Step
 * @typedef {{ pinchOn: number, pinchOff: number, pinchDeep: number, grabOn: number, grabOff: number, grabDeep: number, grabMost: number, gainSlow: number, gainFast: number }} Defaults
 * @typedef {{ wakeFace: number, wakeLeast: number, wakeReach: number, wakeTilt: number, flickSpeed: number }} Limits
 * @typedef {{ open: number[], pinched: number[], loose: number[], fist: number[], span: number[], wide: number, high: number }} Samples
 * @typedef {{ tuning: Partial<Defaults>, span: number, wide: number, high: number }} Tuned
 * @typedef {"todo" | "done" | "skipped"} Result
 * @typedef {{ label: string, ok: boolean }} Check
 * @typedef {{ kind: "bar" | "checks" | "corners", share: number, mark: number | null, label: string, ok: boolean, checks: Check[], corners: boolean[] }} Meter
 * @typedef {{ frames: number, hands: number, face: number, open: number, upright: number, closest: number, curl: number, pinched: boolean, tapped: boolean, fisted: boolean, peak: number, two: number, zoom: number, unsettled: boolean }} Tried
 * @typedef {{ t: number, move: "grab" | "pinch", why: "unsettled" | "not-facing" }} Refusal
 * @typedef {{ refused: Refusal | null, paused?: boolean }} Listening
 * @typedef {{ on: boolean, done: boolean, index: number, count: number, id: StepId | null, name: string, line: string, hint: string, corners: boolean[], results: Result[], meter: Meter | null, ticked: StepId | null, eased: boolean }} PracticeView
 */

/** @type {Step[]} */
export const practiceSteps = [
  { id: "wake", name: "Wake", line: "Hold up an open palm, fingers up, and keep it still until the ring fills." },
  { id: "corners", name: "Reach", line: "Reach towards each corner of the wall in turn, as far as is comfortable, and pause there." },
  { id: "tap", name: "Tap", line: "Touch your thumb and first finger together, then let go. That's a tap." },
  { id: "hold", name: "Hold", line: "Pinch again and keep it closed for a moment before you let go." },
  { id: "grab", name: "Grab", line: "Close your hand into a fist, move it across, then open it. Grab, drag, let go." },
  { id: "throw", name: "Throw", line: "Make a fist, sweep it sideways and open your hand while it's still moving. That's a throw." },
  { id: "flick", name: "Flick", line: "With an open hand, swipe quickly to one side and stop." },
  { id: "stretch", name: "Stretch", line: "Pinch with both hands and pull them apart, like stretching a picture." },
  { id: "sleep", name: "Sleep", line: "Drop your hand to your side. It goes back to sleep." },
];
export const asleepHint = "It's gone back to sleep: hold up an open palm again.";
export const doneLine = "That's all of them. It's tuned to your hand now.";
export const nextLine = "Now open the wall and try grabbing the Server: point at it, make a fist, pull it towards the middle and let go.";
export const easedWords = "It's made that a little easier for your hand.";
/** @type {Record<string, string>} */
export const hints = {
  noHand: "Hold your hand up where the camera can see it.",
  face: "Face your palm to the camera, fingers pointing up.",
  spread: "Spread your fingers wide and keep them straight.",
  upright: "Point your fingers at the ceiling.",
  still: "Keep your hand still until the ring fills.",
  corners: "Move your whole arm, not just your hand, and pause at each corner for a moment.",
  closer: "Bring your thumb and finger right together.",
  quick: "Let go straight away: a tap is quick and still.",
  settlePinch: "Stop the hand for a moment, then pinch.",
  settleFist: "Stop the hand for a moment, then make a fist.",
  hold: "Keep your thumb and finger together for a second before you let go.",
  curl: "Curl all your fingers right in, like gripping a bar.",
  drag: "Keep the fist closed while you move it across, then open it.",
  release: "Open your hand while it's still moving, like letting go of a ball.",
  faster: "Faster: a quick swipe, then stop dead.",
  flat: "Keep your hand open and facing the camera as you swipe.",
  both: "Hold both hands up where the camera can see them.",
  together: "Pinch with both hands at the same moment, then pull them apart.",
  drop: "Drop your hand right down, out of view.",
};
export const hintAfterMs = 5_000;
export const tickMs = 1_200;
export const easeShare = 0.6;
export const peakFall = 0.85;
export const tuningStore = "hands-tuning";
export const tuningVersion = 1;
export const tunedKeys = ["pinchOn", "pinchOff", "grabOn", "grabOff", "gainSlow", "gainFast"];
/** @type {Record<string, [number, number]>} */
export const tunedBounds = { pinchOn: [0.7, 1.4], pinchOff: [0.8, 1.3], grabOn: [0.85, 1.15], grabOff: [0.9, 1.2], gainFast: [0.45, 2.3], gainSlow: [0.45, 2.3] };
export const spanLeast = 0.01;
export const spanMost = 0.95;
export const spanSmall = 0.08;
export const spanBig = 0.45;
/** @type {Limits} */
export const practiceLimits = { wakeFace: 0.55, wakeLeast: 0.7, wakeReach: 0.84, wakeTilt: 32, flickSpeed: 11 };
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
export const slowShareMost = 0.6;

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
 * @param {Partial<Defaults>} tuning
 * @param {Defaults} defaults
 * @returns {Partial<Defaults>}
 */
export function boundTuning(tuning, defaults) {
  /** @type {Record<string, number>} */
  const out = {};
  for (const key of tunedKeys) {
    const value = /** @type {Record<string, number | undefined>} */ (tuning)[key];
    if (value === undefined || !Number.isFinite(value)) continue;
    const base = /** @type {Record<string, number>} */ (defaults)[key];
    out[key] = clamp(value, base * tunedBounds[key][0], base * tunedBounds[key][1]);
  }
  if (out.gainFast !== undefined) out.gainFast = clamp(out.gainFast, gainLeast, gainMost);
  if (out.gainSlow !== undefined) out.gainSlow = Math.min(out.gainSlow, (out.gainFast ?? defaults.gainFast) * slowShareMost);
  if (out.pinchOn !== undefined) out.pinchOn = Math.max(out.pinchOn, defaults.pinchDeep + aboveDeep);
  if (out.grabOn !== undefined) out.grabOn = clamp(out.grabOn, defaults.grabDeep + aboveDeep, defaults.grabMost - belowMost);
  const pinchOn = out.pinchOn ?? defaults.pinchOn;
  const grabOn = out.grabOn ?? defaults.grabOn;
  if (out.pinchOff !== undefined || pinchOn + offGap > defaults.pinchOff) out.pinchOff = Math.max(out.pinchOff ?? defaults.pinchOff, pinchOn + offGap);
  if (out.grabOff !== undefined || grabOn + offGap > defaults.grabOff) out.grabOff = Math.max(out.grabOff ?? defaults.grabOff, grabOn + offGap);
  for (const key of Object.keys(out)) out[key] = tidy(out[key]);
  return out;
}

/**
 * @param {Tuned | null} tuned
 * @param {Defaults} defaults
 * @returns {Record<string, number>}
 */
export function engineTuning(tuned, defaults) {
  /** @type {Record<string, number>} */
  const all = {};
  for (const key of tunedKeys) all[key] = /** @type {Record<string, number>} */ (defaults)[key];
  if (tuned === null) return all;
  return { ...all, ...boundTuning(tuned.tuning, defaults) };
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
      tuning.pinchOn = on;
      tuning.pinchOff = clamp(closed + (open - closed) * shareBetween(defaults.pinchOff, usualHand.pinchClosed, usualHand.pinchOpen), on + offGap, 0.9);
    }
  }
  if (samples.loose.length >= samplesLeast && samples.fist.length >= samplesLeast) {
    const open = shareOf(samples.loose, 0.5);
    const closed = shareOf(samples.fist, closedShare);
    if (open - closed >= rangeLeast) {
      const on = clamp(closed + (open - closed) * shareBetween(defaults.grabOn, usualHand.fistClosed, usualHand.fistOpen), defaults.grabDeep + aboveDeep, defaults.grabMost - belowMost);
      tuning.grabOn = on;
      tuning.grabOff = clamp(closed + (open - closed) * shareBetween(defaults.grabOff, usualHand.fistClosed, usualHand.fistOpen), on + offGap, 0.95);
    }
  }
  if (samples.wide > 0) {
    const fast = clamp(wallWide / (samples.wide * crossShare), gainLeast, gainMost);
    tuning.gainFast = fast;
    tuning.gainSlow = (fast * defaults.gainSlow) / defaults.gainFast;
  }
  const span = samples.span.length === 0 ? 0 : clamp(shareOf(samples.span, 0.5), spanLeast, spanMost);
  return { tuning: boundTuning(tuning, defaults), span: tidy(span), wide: tidy(samples.wide), high: tidy(samples.high) };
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
 * @param {Defaults} [defaults]
 * @returns {Tuned | null}
 */
export function readStored(text, defaults) {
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
  const span = /** @type {number} */ (given.span);
  return { tuning: defaults === undefined ? tuning : boundTuning(tuning, defaults), span: span === 0 ? 0 : clamp(span, spanLeast, spanMost), wide: /** @type {number} */ (given.wide), high: /** @type {number} */ (given.high) };
}

/**
 * @param {number} value
 * @returns {string}
 */
function twoPlaces(value) {
  return value.toFixed(2);
}

/**
 * @param {Tuned} tuned
 * @param {Defaults} defaults
 * @param {number} heightPixels
 * @returns {string[]}
 */
export function tunedLines(tuned, defaults, heightPixels) {
  const lines = [];
  if (tuned.span > 0) {
    const size = `Your hand: ${Math.round(tuned.span * 100)}% of the picture's height${heightPixels > 0 ? ` (about ${Math.round(tuned.span * heightPixels)} px)` : ""}.`;
    const judged = tuned.span < spanSmall ? " That's small: come a little closer for steadier tracking." : tuned.span > spanBig ? " That's big: step back a little so your hand stays in view as you move." : " A good distance.";
    lines.push(size + judged);
  }
  if (tuned.wide > 0) lines.push(`Your reach: ${tuned.wide.toFixed(1)} palms across and ${tuned.high.toFixed(1)} up and down. Moving about ${(tuned.wide * crossShare).toFixed(1)} palms now crosses the whole wall.`);
  const all = { ...defaults, ...boundTuning(tuned.tuning, defaults) };
  if (tuned.tuning.pinchOn !== undefined) lines.push(`Pinch: counts once thumb and finger are within ${twoPlaces(all.pinchOn)} of a palm (it was ${twoPlaces(defaults.pinchOn)}), and lets go past ${twoPlaces(all.pinchOff)}.`);
  if (tuned.tuning.grabOn !== undefined) lines.push(`Fist: counts once your fingers curl below ${twoPlaces(all.grabOn)} of their length (it was ${twoPlaces(defaults.grabOn)}), and opens past ${twoPlaces(all.grabOff)}.`);
  return lines;
}

/**
 * @param {Result[]} results
 * @returns {string}
 */
export function skippedLine(results) {
  const names = practiceSteps.filter((_, at) => results[at] === "skipped").map((step) => step.name);
  if (names.length === 0) return "";
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return `Skipped: ${list}. Practise again any time to try ${names.length === 1 ? "it" : "them"}.`;
}

/**
 * @param {number} value
 * @param {number} closed
 * @param {number} open
 * @returns {number}
 */
export function closeness(value, closed, open) {
  return clamp((open - value) / (open - closed), 0, 1);
}

/**
 * @param {StepId} id
 * @param {Tried} tried
 * @param {{ pinch: number, curl: number, flick: number }} marks
 * @param {boolean} two
 * @returns {string}
 */
export function hintFor(id, tried, marks, two) {
  const seen = tried.frames > 0 ? tried.hands / tried.frames : 0;
  if (id !== "sleep" && seen < 0.5) return hints.noHand;
  if (id === "wake") {
    if (tried.face < tried.hands * 0.5) return hints.face;
    if (tried.open < tried.hands * 0.5) return hints.spread;
    if (tried.upright < tried.hands * 0.5) return hints.upright;
    return hints.still;
  }
  if (id === "corners") return hints.corners;
  if ((id === "tap" || id === "hold") && tried.unsettled) return hints.settlePinch;
  if ((id === "grab" || id === "throw") && tried.unsettled) return hints.settleFist;
  if (id === "tap") return tried.closest < marks.pinch ? hints.closer : hints.quick;
  if (id === "hold") return tried.closest < marks.pinch ? hints.closer : hints.hold;
  if (id === "grab") return tried.curl < marks.curl ? hints.curl : hints.drag;
  if (id === "throw") return tried.curl < marks.curl ? hints.curl : hints.release;
  if (id === "flick") return tried.peak < marks.flick ? hints.faster : hints.flat;
  if (id === "stretch") return two ? hints.together : hints.both;
  return hints.drop;
}

/**
 * @returns {Tried}
 */
export function freshTried() {
  return { frames: 0, hands: 0, face: 0, open: 0, upright: 0, closest: 0, curl: 0, pinched: false, tapped: false, fisted: false, peak: 0, two: 0, zoom: 1, unsettled: false };
}

/**
 * @param {Measured} me
 * @param {"left" | "right"} side
 * @param {Limits} limits
 * @returns {Check[]}
 */
export function palmChecks(me, side, limits) {
  const open = me.open ?? [];
  const least = open.length === 4 ? Math.min(...open) : 0;
  const spread = open.length === 4 ? (open[0] + open[1] + open[2] + open[3]) / 4 : 0;
  return [
    { label: "Palm to camera", ok: me.face !== undefined && me.face * (side === "right" ? 1 : -1) >= limits.wakeFace },
    { label: "Fingers open", ok: least >= limits.wakeLeast && spread >= limits.wakeReach },
    { label: "Fingers up", ok: me.tilt !== undefined && Math.abs(me.tilt) <= (limits.wakeTilt * Math.PI) / 180 },
  ];
}

/**
 * @param {{ measure: (hand: Hand, aspect: number) => Measured | null, defaults: Defaults, current?: () => Partial<Defaults>, limits?: Limits }} options
 * @returns {{ start: () => void, stop: () => void, skip: () => boolean, take: (events: HandEvent[], state: EngineState, hands: Hand[], aspect: number, t: number, listening?: Listening) => boolean, view: () => PracticeView, tuned: () => Tuned }}
 */
export function createPractice(options) {
  const limits = options.limits ?? practiceLimits;
  let on = false;
  let done = false;
  let index = 0;
  let samples = emptySamples();
  /** @type {Result[]} */
  let results = practiceSteps.map(() => /** @type {Result} */ ("todo"));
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
  let tried = freshTried();
  let stepT = Number.NaN;
  let lastT = 0;
  let doneT = Number.NaN;
  /** @type {StepId | null} */
  let doneId = null;
  let eased = false;
  let pinchSince = Number.NaN;
  /** @type {{ x: number, y: number, size: number, t: number } | null} */
  let was = null;
  let speedShown = 0;
  /** @type {Meter | null} */
  let meter = null;
  /** @type {Refusal | null} */
  let refusalSeen = null;

  /**
   * @param {number[]} list
   * @param {number} value
   */
  const keep = (list, value) => {
    if (!Number.isFinite(value)) return;
    list.push(value);
    if (list.length > samplesMost) list.shift();
  };

  const marks = () => {
    const now = { ...options.defaults, ...(options.current?.() ?? {}) };
    return { pinchOn: now.pinchOn, grabOn: now.grabOn, pinch: closeness(now.pinchOn, usualHand.pinchClosed, usualHand.pinchOpen), curl: closeness(now.grabOn, usualHand.fistClosed, usualHand.fistOpen), flick: limits.flickSpeed };
  };

  const enter = () => {
    corners = [false, false, false, false];
    reached = [];
    origin = null;
    rest = null;
    grabbed = null;
    dragged = 0;
    tried = freshTried();
    stepT = Number.NaN;
    eased = false;
    pinchSince = Number.NaN;
    speedShown = 0;
    meter = null;
  };

  /**
   * @param {Result} result
   * @returns {boolean}
   */
  const advance = (result) => {
    results[index] = result;
    doneId = result === "done" ? practiceSteps[index].id : null;
    doneT = lastT;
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
    stepT = t;
    if (!corners.every(Boolean)) return false;
    samples.wide = (reached[1].x + reached[3].x - reached[0].x - reached[2].x) / 2;
    samples.high = (reached[2].y + reached[3].y - reached[0].y - reached[1].y) / 2;
    return true;
  };

  /**
   * @param {StepId} id
   * @param {Measured | null} me
   * @param {"left" | "right"} side
   * @param {EngineState} state
   * @param {number} t
   * @returns {Meter | null}
   */
  const meterFor = (id, me, side, state, t) => {
    const now = marks();
    /** @type {Meter} */
    const base = { kind: "bar", share: 0, mark: null, label: "", ok: false, checks: [], corners: [] };
    if (id === "wake") {
      const checks = me === null ? palmChecks({ x: 0, y: 0, size: 0, pinch: 0, reach: [] }, side, limits).map((one) => ({ ...one, ok: false })) : palmChecks(me, side, limits);
      const share = state.awake ? 1 : state.mode === "waking" ? clamp(state.waking, 0, 1) : 0;
      const label = me === null ? "No hand seen yet" : state.awake ? "Awake" : checks.every((one) => one.ok) || state.mode === "waking" ? "Hold still..." : `Not yet: ${checks.filter((one) => !one.ok).map((one) => one.label.toLowerCase()).join(", ")}`;
      return { ...base, kind: "checks", share, label, ok: state.awake, checks };
    }
    if (id === "corners") {
      const count = corners.filter(Boolean).length;
      return { ...base, kind: "corners", share: count / 4, label: `${count} of 4 corners`, ok: count === 4, corners: [...corners] };
    }
    if (id === "tap" || id === "hold") {
      if (id === "hold" && state.mode === "pinch" && Number.isFinite(pinchSince)) {
        const held = t - pinchSince;
        return { ...base, share: clamp(held / holdLeastMs, 0, 1), mark: 1, label: held >= holdLeastMs ? "Held long enough: let go" : `Holding the pinch: ${(held / 1000).toFixed(1)} s of ${(holdLeastMs / 1000).toFixed(1)}`, ok: held >= holdLeastMs };
      }
      const share = me === null ? 0 : closeness(me.pinch, usualHand.pinchClosed, usualHand.pinchOpen);
      const pinched = state.mode === "pinch";
      return { ...base, share: pinched ? Math.max(share, now.pinch) : share, mark: now.pinch, label: me === null ? "No hand seen" : pinched ? "Pinched" : share >= now.pinch * 0.7 ? "Nearly: a little closer" : "Thumb and finger apart", ok: pinched };
    }
    if (id === "grab" || id === "throw") {
      if (state.mode === "grab") {
        if (id === "grab") return { ...base, share: clamp(dragged / dragLeast, 0, 1), mark: 1, label: dragged >= dragLeast ? "Far enough: open your hand" : "Holding: now move it across", ok: dragged >= dragLeast };
        return { ...base, share: 1, mark: now.curl, label: "Holding: sweep it and let go mid-swing", ok: true };
      }
      const share = me === null ? 0 : closeness(looseOf(me.reach), usualHand.fistClosed, usualHand.fistOpen);
      return { ...base, share, mark: now.curl, label: me === null ? "No hand seen" : share >= now.curl * 0.8 ? "Nearly: curl in a little more" : "Fingers open", ok: false };
    }
    if (id === "flick") return { ...base, share: clamp(speedShown / (now.flick * 1.25), 0, 1), mark: 0.8, label: `Swipe speed: ${Math.round(speedShown)} of ${now.flick} palms a second`, ok: speedShown >= now.flick };
    if (id === "stretch") {
      const checks = [
        { label: "Two hands in view", ok: state.seen.hands >= 2 },
        { label: "Both pinching", ok: state.mode === "stretch" },
      ];
      const share = state.mode === "stretch" ? clamp(Math.abs(tried.zoom - 1) / stretchLeast, 0, 1) : 0;
      return { ...base, kind: "checks", share, label: state.mode === "stretch" ? "Now pull them apart" : state.seen.hands >= 2 ? "Pinch with both" : "One hand seen", ok: share >= 1, checks };
    }
    return { ...base, kind: "checks", share: state.awake ? 0 : 1, label: state.awake ? "Still awake" : "Asleep", ok: !state.awake, checks: [{ label: "Hand dropped", ok: !state.awake }] };
  };

  return {
    start() {
      on = true;
      done = false;
      index = 0;
      samples = emptySamples();
      results = practiceSteps.map(() => /** @type {Result} */ ("todo"));
      asleep = false;
      doneId = null;
      doneT = Number.NaN;
      enter();
    },
    stop() {
      on = false;
    },
    skip() {
      if (!on) return false;
      return advance("skipped");
    },
    take(events, state, hands, aspect, t, listening) {
      lastT = t;
      const refusal = listening?.refused ?? null;
      const fresh = refusal !== null && refusal !== refusalSeen;
      refusalSeen = refusal;
      if (!on) return false;
      if (Number.isNaN(stepT)) stepT = t;
      const id = practiceSteps[index].id;
      if (fresh && refusal.why === "unsettled" && (refusal.move === "pinch" ? id === "tap" || id === "hold" : id === "grab" || id === "throw")) tried.unsettled = true;
      asleep = !state.awake && id !== "wake" && id !== "sleep";
      const hand = hands.find((one) => one.side === state.side) ?? hands[0];
      const me = hand === undefined ? null : options.measure(hand, aspect);
      const now = marks();
      tried.frames += 1;
      if (me !== null) {
        tried.hands += 1;
        const checks = palmChecks(me, hand?.side ?? "right", limits);
        if (checks[0].ok) tried.face += 1;
        if (checks[1].ok) tried.open += 1;
        if (checks[2].ok) tried.upright += 1;
        const closest = closeness(me.pinch, usualHand.pinchClosed, usualHand.pinchOpen);
        const curl = closeness(looseOf(me.reach), usualHand.fistClosed, usualHand.fistOpen);
        tried.closest = Math.max(tried.closest, closest);
        tried.curl = Math.max(tried.curl, curl);
        if (listening?.paused === true && state.mode === "aim" && ((closest >= now.pinch && (id === "tap" || id === "hold")) || (curl >= now.curl && (id === "grab" || id === "throw")))) tried.unsettled = true;
        if (was !== null && t > was.t && me.size > 0) {
          const speed = Math.hypot(me.x - was.x, me.y - was.y) / me.size / ((t - was.t) / 1000);
          speedShown = Math.max(speed, speedShown * peakFall);
          tried.peak = Math.max(tried.peak, speed);
        }
        was = { x: me.x, y: me.y, size: me.size, t };
      } else was = null;
      if (hands.length >= 2) tried.two += 1;
      if (state.mode === "pinch") {
        if (Number.isNaN(pinchSince)) pinchSince = t;
        tried.pinched = true;
      } else pinchSince = Number.NaN;
      if (state.mode === "grab") tried.fisted = true;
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
      for (const event of events) if (event.kind === "stretch") tried.zoom = Number(event.zoom);
      if (id === "corners") {
        if (me !== null && state.awake && cornersStep(me, t)) return advance("done");
      }
      for (const event of events) {
        if (id === "wake" && event.kind === "wake") return advance("done");
        if (id === "tap" && event.kind === "tap") return advance("done");
        if (id === "hold" && event.kind === "pinch-end" && Number(event.heldMs) >= holdLeastMs) return advance("done");
        if (id === "grab") {
          if (event.kind === "grab") {
            grabbed = { x: Number(event.x), y: Number(event.y) };
            dragged = 0;
          } else if (event.kind === "aim" && grabbed !== null) dragged = Math.max(dragged, Math.hypot(Number(event.x) - grabbed.x, Number(event.y) - grabbed.y));
          else if (event.kind === "let-go") {
            const far = grabbed === null ? 0 : Math.max(dragged, Math.hypot(Number(event.x) - grabbed.x, Number(event.y) - grabbed.y));
            grabbed = null;
            if (far >= dragLeast) return advance("done");
          }
        }
        if (id === "throw" && event.kind === "let-go" && Math.hypot(Number(event.vx), Number(event.vy)) >= throwLeast) return advance("done");
        if (id === "flick" && event.kind === "flick") return advance("done");
        if (id === "stretch" && event.kind === "stretch" && Math.abs(Number(event.zoom) - 1) >= stretchLeast) return advance("done");
        if (id === "sleep" && event.kind === "sleep") return advance("done");
      }
      if (id === "sleep" && !state.awake && state.seen.hands === 0) return advance("done");
      meter = meterFor(id, me, hand?.side ?? "right", state, t);
      const due = t - stepT >= hintAfterMs;
      if (due && !eased && !tried.unsettled && (id === "tap" || id === "hold") && !tried.pinched && tried.closest >= now.pinch * easeShare) {
        const before = tuningFrom(samples, options.defaults).tuning.pinchOn;
        if (before !== undefined && before > now.pinchOn) {
          eased = true;
          return true;
        }
      }
      if (due && !eased && !tried.unsettled && (id === "grab" || id === "throw") && !tried.fisted && tried.curl >= now.curl * easeShare) {
        const before = tuningFrom(samples, options.defaults).tuning.grabOn;
        if (before !== undefined && before > now.grabOn) {
          eased = true;
          return true;
        }
      }
      return false;
    },
    view() {
      const step = on ? practiceSteps[index] : null;
      const due = on && Number.isFinite(stepT) && lastT - stepT >= hintAfterMs;
      const hint = !on ? "" : asleep ? asleepHint : (due || tried.unsettled) && step !== null ? hintFor(step.id, tried, marks(), tried.two > 0) : "";
      return {
        on,
        done,
        index,
        count: practiceSteps.length,
        id: step?.id ?? null,
        name: step?.name ?? "",
        line: step?.line ?? (done ? doneLine : ""),
        hint,
        corners: [...corners],
        results: [...results],
        meter: on ? meter : null,
        ticked: doneId !== null && lastT - doneT < tickMs ? doneId : null,
        eased,
      };
    },
    tuned() {
      return tuningFrom(samples, options.defaults);
    },
  };
}
