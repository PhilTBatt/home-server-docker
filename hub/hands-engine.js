// @ts-check

import { createOneEuro, createOneEuroPoint } from "./hands-filter.js";
import { INDEX_KNUCKLE, INDEX_TIP, LITTLE_KNUCKLE, LITTLE_TIP, MIDDLE_KNUCKLE, MIDDLE_TIP, RING_KNUCKLE, RING_TIP, THUMB_TIP, WRIST, pointCount } from "./hands-format.js";

/**
 * @typedef {import("./hands-format.js").Hand} Hand
 * @typedef {import("./hands-format.js").HandFrame} HandFrame
 * @typedef {import("./hands-format.js").HandSide} HandSide
 * @typedef {{ kind: "wake", t: number, side: HandSide } | { kind: "sleep", t: number, why: "dropped" | "lost" | "idle" } | { kind: "aim", t: number, x: number, y: number } | { kind: "pinch-start", t: number, x: number, y: number } | { kind: "pinch-end", t: number, x: number, y: number, heldMs: number } | { kind: "tap", t: number, x: number, y: number } | { kind: "grab", t: number, x: number, y: number } | { kind: "let-go", t: number, x: number, y: number, vx: number, vy: number } | { kind: "flick", t: number, vx: number, vy: number } | { kind: "twist", t: number, turns: number } | { kind: "stretch-start", t: number, x: number, y: number } | { kind: "stretch", t: number, zoom: number, turn: number, x: number, y: number } | { kind: "stretch-end", t: number } | { kind: "palm-start", t: number } | { kind: "palm-end", t: number }} HandEvent
 * @typedef {"asleep" | "waking" | "aim" | "pinch" | "grab" | "stretch"} EngineMode
 * @typedef {{ mode: EngineMode, awake: boolean, waking: number, x: number, y: number, side: HandSide | null, seen: { hands: number, span: number, cut: boolean } }} EngineState
 * @typedef {{ -readonly [K in keyof typeof handTuning]: number }} HandTuning
 * @typedef {{ x: number, y: number, size: number, span: number, pinch: number, reach: [number, number, number, number], open: [number, number, number, number], face: number, tilt: number, across: number, cut: boolean, flat: boolean, splay: number, long: number, wide: number, longDeep: number, wideDeep: number, nip: number, nipDeep: number, fingers: [number, number, number, number], fingersDeep: [number, number, number, number], area: number, curl: number }} HandMeasure
 * @typedef {"unsettled" | "not-facing"} RefusalWhy
 * @typedef {{ paused: boolean, pausedWhy: "talking" | null, refused: Refusal | null }} Listening
 * @typedef {{ t: number, move: "grab" | "pinch", why: RefusalWhy }} Refusal
 * @typedef {{ push: (frame: HandFrame) => HandEvent[], state: () => EngineState, listening: () => Listening, tune: (partial: Partial<HandTuning>) => void, reset: () => void }} HandEngine
 * @typedef {ReturnType<typeof createTrack>} Track
 * @typedef {{ track: Track, at: number, cost: number, fits: boolean, near: number, flipped: boolean }} Pair
 */

export const handTuning = Object.freeze({
  minSure: 0.3,
  depth: 1,
  sizeMs: 250,
  sideMs: 400,
  calmJitter: 0.07,
  calmLeast: 0.2,
  jitterMs: 500,
  deepShare: 0.5,
  featureCutoff: 4,
  featureBeta: 1,
  aimCutoff: 1.2,
  aimBeta: 0.4,
  speedMs: 60,
  speedGapMs: 400,
  jumpHands: 1.5,
  jumpSpeed: 30,
  jumpMost: 6,
  followEdge: 0.5,
  followSizeLeast: 0.15,
  followSizeJitter: 4,
  followNear: 1,
  followSpeed: 10,
  followAccel: 400,
  followSizeSpeed: 0.02,
  followMost: 4,
  followAloneSpeed: 60,
  followAloneMost: 6,
  followLostNear: 1.5,
  followLostShare: 1,
  followLostGaps: 4,
  followSide: 0.5,
  followSizeCost: 1,
  followShapeCost: 1.5,
  followDoubtMs: 300,
  newHandCost: 3,
  forgetMs: 400,
  frameGapMs: 150,
  frameShare: 0.1,
  wakeMs: 500,
  wakeLeak: 2,
  wakeReach: 0.84,
  wakeLeast: 0.7,
  wakeFace: 0.55,
  wakeTilt: 32,
  wakeUpright: 22,
  wakeSlant: 0.5,
  wakeStill: 0.8,
  wakeCurl: 0.15,
  wakePalmsMost: 1,
  shutFace: 0.4,
  shutTilt: 75,
  shutSpeed: 4.5,
  wakeSpan: 0.03,
  rearmMs: 300,
  wakeQuietMs: 700,
  lostMs: 1000,
  idleMs: 15000,
  idleTravel: 0.12,
  pinchOn: 0.34,
  pinchOff: 0.52,
  pinchDeep: 0.19,
  pinchDeepOff: 0.15,
  pinchOthers: 0.42,
  pinchMs: 45,
  pinchQuick: 0.05,
  quickFrameMs: 70,
  pinchClear: 0.6,
  grabOn: 0.52,
  grabOff: 0.64,
  grabDeep: 0.4,
  grabMost: 0.68,
  grabDeepOff: 0.12,
  grabMs: 45,
  deepCalm: 0.7,
  afterGrabMs: 150,
  tapMs: 500,
  tapGaps: 1.5,
  tapTravel: 0.08,
  gainSlow: 0.25,
  gainFast: 1.1,
  speedSlow: 0.6,
  speedFast: 5,
  wallAspect: 16 / 9,
  freezeMs: 120,
  settleMs: 110,
  settleTravel: 0.12,
  throwWindowMs: 100,
  throwLagMs: 50,
  throwLeast: 0.25,
  throwMost: 8,
  flickSpeed: 11,
  flickStartShare: 0.6,
  flickFromShare: 0.3,
  flickFromMs: 250,
  flickRestLeastMs: 100,
  flickSteadyShare: 0.65,
  flickTravel: 1.3,
  flickRestMs: 70,
  flickBackShare: 0.5,
  flickStopShare: 0.35,
  flickMostMs: 300,
  flickGaps: 1.5,
  flickSettleMs: 150,
  flickDownShare: 0.35,
  flickBackMs: 600,
  flickAfterMs: 250,
  twistDead: 1 / 36,
  twistPerHand: 0.055,
  twistStep: 1 / 180,
  twistCutoff: 2,
  twistBeta: 1,
  stretchSizeLow: 0.6,
  stretchSizeHigh: 1.6,
  stretchReach: 12,
  stretchLevel: 3.5,
  stretchCoverMs: 500,
  stretchGain: 0.3,
  stretchSyncMs: 1500,
  steadyTravel: 0.25,
  steadyAngle: 20,
  steadyTurn: 2.5,
  steadyMs: 250,
  presentFace: 0.4,
  presentTilt: 60,
  presentMs: 150,
  stillMs: 150,
  stillGaps: 1,
  stillBaseMs: 200,
  keptMs: 450,
  keptShape: 0.15,
  keptLagMs: 250,
  keptRise: 0.3,
  keptSpeed: 1.5,
  livingShape: 0.4,
  livingTravel: 0.5,
  livingWindowMs: 400,
  stillSpeed: 0.8,
  stillFace: 0.5,
  pauseMs: 300,
  pauseStillMs: 1000,
  throwHeldMs: 250,
  attendMs: 2000,
  attendRiseMs: 1000,
  attendFast: 3,
  droopHands: 3.5,
  droopMs: 500,
  flickMost: 24,
  flickGain: 1,
  flickLateGaps: 0.5,
  flickOpen: 0.6,
  flickFace: 0.3,
  flickFaceDuring: 0.45,
  flickPreFace: 0.4,
  flickPreMs: 1000,
  palmMs: 500,
  palmReach: 0.9,
  palmLeast: 0.8,
  palmSplay: 21,
  palmStill: 0.8,
  palmEndMs: 150,
  dropHands: 3.2,
  dropMs: 650,
  downTilt: 120,
  downMs: 250,
  awayFace: 0.3,
  awayTilt: 105,
  awayMs: 400,
});

export const knuckleShare = 1.6;
export const depthSignSources = Object.freeze(["camera", "sim"]);
export const palmFace = 0.55;
export const fingerLong = Object.freeze([0.95, 1.03, 0.9, 0.7]);
export const reachMost = 1.4;
export const leanLeast = 0.5;
export const tracksMost = 4;
export const historySize = 128;

const fingerEnds = [
  [INDEX_KNUCKLE, INDEX_TIP],
  [MIDDLE_KNUCKLE, MIDDLE_TIP],
  [RING_KNUCKLE, RING_TIP],
  [LITTLE_KNUCKLE, LITTLE_TIP],
];
const palmSet = [WRIST, INDEX_KNUCKLE, MIDDLE_KNUCKLE, RING_KNUCKLE, LITTLE_KNUCKLE];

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
 * @param {number} places
 * @returns {number}
 */
function rounded(value, places) {
  const by = 10 ** places;
  const done = Math.round(value * by) / by;
  return done === 0 ? 0 : done;
}

/**
 * @param {number} from
 * @param {number} to
 * @returns {number}
 */
export function angleStep(from, to) {
  let step = to - from;
  while (step > Math.PI) step -= 2 * Math.PI;
  while (step <= -Math.PI) step += 2 * Math.PI;
  return step;
}

/**
 * @param {number} speed
 * @param {{ gainSlow: number, gainFast: number, speedSlow: number, speedFast: number }} tuning
 * @returns {number}
 */
export function aimGain(speed, tuning) {
  const wide = tuning.speedFast - tuning.speedSlow;
  const share = wide > 0 ? clamp((speed - tuning.speedSlow) / wide, 0, 1) : 1;
  const eased = share * share * (3 - 2 * share);
  return tuning.gainSlow + (tuning.gainFast - tuning.gainSlow) * eased;
}

/**
 * @param {Hand} hand
 * @param {number} aspect
 * @param {number} depth
 * @returns {HandMeasure | null}
 */
export function measureHand(hand, aspect, depth) {
  const points = hand.points;
  if (!Array.isArray(points) || points.length !== pointCount) return null;
  const deep = aspect * depth;
  /**
   * @param {number} a
   * @param {number} b
   * @returns {number}
   */
  const far = (a, b) => Math.hypot((points[a][0] - points[b][0]) * aspect, points[a][1] - points[b][1], (points[a][2] - points[b][2]) * deep);
  const size = Math.max(far(WRIST, MIDDLE_KNUCKLE), knuckleShare * far(INDEX_KNUCKLE, LITTLE_KNUCKLE));
  if (!(size > 0) || !Number.isFinite(size)) return null;
  let x = 0;
  let y = 0;
  for (const at of palmSet) {
    x += points[at][0] * aspect;
    y += points[at][1];
  }
  x /= palmSet.length;
  y /= palmSet.length;
  let cut = false;
  for (const point of points) {
    if (point[0] < 0 || point[0] > 1 || point[1] < 0 || point[1] > 1) {
      cut = true;
      break;
    }
  }
  const wrist = points[WRIST];
  const ax = (points[INDEX_KNUCKLE][0] - wrist[0]) * aspect;
  const ay = points[INDEX_KNUCKLE][1] - wrist[1];
  const bx = (points[LITTLE_KNUCKLE][0] - wrist[0]) * aspect;
  const by = points[LITTLE_KNUCKLE][1] - wrist[1];
  const ux = (points[MIDDLE_KNUCKLE][0] - wrist[0]) * aspect;
  const uy = points[MIDDLE_KNUCKLE][1] - wrist[1];
  const kx = (points[LITTLE_KNUCKLE][0] - points[INDEX_KNUCKLE][0]) * aspect;
  const ky = points[LITTLE_KNUCKLE][1] - points[INDEX_KNUCKLE][1];
  const lean = clamp(Math.hypot(ux, uy) / size, leanLeast, 1);
  let flat = depth === 0;
  if (!flat) {
    flat = true;
    for (const point of points) {
      if (point[2] !== 0) {
        flat = false;
        break;
      }
    }
  }
  /** @type {[number, number, number, number]} */
  const reach = [0, 0, 0, 0];
  /** @type {[number, number, number, number]} */
  const open = [0, 0, 0, 0];
  /** @type {[number, number, number, number]} */
  const fingers = [0, 0, 0, 0];
  /** @type {[number, number, number, number]} */
  const fingersDeep = [0, 0, 0, 0];
  for (let at = 0; at < 4; at += 1) {
    const knuckle = points[fingerEnds[at][0]];
    const tip = points[fingerEnds[at][1]];
    fingers[at] = Math.hypot((tip[0] - knuckle[0]) * aspect, tip[1] - knuckle[1]);
    fingersDeep[at] = (tip[2] - knuckle[2]) * deep;
    open[at] = Math.min(reachMost, fingers[at] / (size * fingerLong[at] * lean));
    reach[at] = flat ? open[at] : Math.min(reachMost, Math.hypot(fingers[at], fingersDeep[at]) / (size * fingerLong[at]));
  }
  return {
    x,
    y,
    size,
    span: Math.hypot((points[MIDDLE_TIP][0] - wrist[0]) * aspect, points[MIDDLE_TIP][1] - wrist[1]),
    pinch: far(THUMB_TIP, INDEX_TIP) / size,
    reach,
    open,
    face: clamp((ax * by - ay * bx) / (size * size * palmFace), -1.5, 1.5),
    tilt: Math.atan2(ux, -uy),
    across: Math.atan2(ky, kx),
    cut,
    flat,
    long: Math.hypot(ux, uy),
    wide: Math.hypot(kx, ky),
    longDeep: (points[MIDDLE_KNUCKLE][2] - wrist[2]) * deep,
    wideDeep: (points[LITTLE_KNUCKLE][2] - points[INDEX_KNUCKLE][2]) * deep,
    nip: Math.hypot((points[THUMB_TIP][0] - points[INDEX_TIP][0]) * aspect, points[THUMB_TIP][1] - points[INDEX_TIP][1]),
    nipDeep: (points[THUMB_TIP][2] - points[INDEX_TIP][2]) * deep,
    fingers,
    fingersDeep,
    area: ax * by - ay * bx,
    curl: flat ? 0 : ((points[INDEX_TIP][2] + points[MIDDLE_TIP][2] + points[RING_TIP][2] + points[LITTLE_TIP][2] - points[INDEX_KNUCKLE][2] - points[MIDDLE_KNUCKLE][2] - points[RING_KNUCKLE][2] - points[LITTLE_KNUCKLE][2]) / 4 + (points[THUMB_TIP][2] - points[INDEX_KNUCKLE][2]) / 2) * deep / size,
    splay: Math.abs(angleStep(Math.atan2(points[INDEX_TIP][1] - points[INDEX_KNUCKLE][1], (points[INDEX_TIP][0] - points[INDEX_KNUCKLE][0]) * aspect), Math.atan2(points[LITTLE_TIP][1] - points[LITTLE_KNUCKLE][1], (points[LITTLE_TIP][0] - points[LITTLE_KNUCKLE][0]) * aspect))),
  };
}

/**
 * @param {number} id
 * @param {number} t
 * @param {HandTuning} tuning
 */
function createTrack(id, t, tuning) {
  const feature = { minCutoff: tuning.featureCutoff, beta: tuning.featureBeta, dCutoff: 2 };
  return {
    id,
    born: t,
    seenT: t,
    seenNow: false,
    fresh: true,
    centre: createOneEuroPoint({ minCutoff: tuning.aimCutoff, beta: tuning.aimBeta, dCutoff: 2 }),
    fPinch: createOneEuro(feature),
    fOpen: [createOneEuro(feature), createOneEuro(feature), createOneEuro(feature), createOneEuro(feature)],
    fFace: createOneEuro(feature),
    fSplay: createOneEuro(feature),
    fCurl: createOneEuro(feature),
    fDeep: [createOneEuro(feature), createOneEuro(feature), createOneEuro(feature), createOneEuro(feature)],
    fNipDeep: createOneEuro(feature),
    fLongDeep: createOneEuro(feature),
    fWideDeep: createOneEuro(feature),
    fSpin: createOneEuro({ minCutoff: tuning.twistCutoff, beta: tuning.twistBeta, dCutoff: 2 }),
    x: 0,
    y: 0,
    px: 0,
    py: 0,
    vx: 0,
    vy: 0,
    speed: 0,
    size: 0,
    rawSize: 0,
    jitter: tuning.calmJitter,
    calm: 1,
    span: 0,
    vote: 0,
    pinch: 1,
    reach: [1, 1, 1, 1],
    open: [1, 1, 1, 1],
    face: 0,
    tilt: 0,
    across: 0,
    spinRaw: 0,
    spin: 0,
    cut: false,
    flat: false,
    splay: 0,
    curl: 0,
    pinching: false,
    pinchWait: Number.NaN,
    grabbing: false,
    grabWait: Number.NaN,
    grabEndT: Number.NEGATIVE_INFINITY,
    presentSince: Number.NaN,
    presentBefore: 0,
    stillSince: Number.NaN,
    keptSince: Number.NaN,
    keptOpen: 0,
    keptPinch: 0,
    keptEnd: Number.NEGATIVE_INFINITY,
    keptSlow: false,
    keptFrom: 0,
    pinchReady: false,
    grabReady: false,
    pinchKept: false,
    grabKept: false,
    pinchMeant: false,
    grabMeant: false,
    closeT: Number.NEGATIVE_INFINITY,
    withT: Number.NEGATIVE_INFINITY,
    wakeHeld: 0,
    armed: true,
    unfitMs: 0,
    ht: new Float64Array(historySize),
    hx: new Float64Array(historySize),
    hy: new Float64Array(historySize),
    hs: new Float64Array(historySize),
    ho: new Float64Array(historySize),
    hn: 0,
  };
}

/**
 * @param {Track} track
 * @returns {HandSide}
 */
function sideOf(track) {
  return track.vote >= 0 ? "right" : "left";
}

/**
 * @param {Partial<HandTuning>} [tuning]
 * @returns {HandEngine}
 */
export function createHandEngine(tuning = {}) {
  /** @type {HandTuning} */
  const tuned = { ...handTuning };
  /** @type {Track[]} */
  let tracks = [];
  let nextId = 1;
  let lastT = Number.NaN;
  /** @type {Track | null} */
  let followed = null;
  /** @type {"aim" | "pinch" | "grab"} */
  let hold = "aim";
  let x = 0;
  let y = 0;
  let ux = 0;
  let uy = 0;
  let sentX = Number.NaN;
  let sentY = Number.NaN;
  let freezeUntil = Number.NEGATIVE_INFINITY;
  let holdT = 0;
  let holdX = 0;
  let holdY = 0;
  let holdTravel = 0;
  let spent = false;
  let twisting = false;
  let twistBase = 0;
  let twistX = 0;
  let twistY = 0;
  let activeT = 0;
  let activeX = 0;
  let activeY = 0;
  let downWait = Number.NaN;
  let awayWait = Number.NaN;
  let palm = false;
  let palmArmed = false;
  let palmHeld = 0;
  let palmEndWait = Number.NaN;
  /** @type {{ t0: number, x0: number, y0: number, peak: number, pvx: number, pvy: number, aimX: number, aimY: number, faceLow: number } | null} */
  let flick = null;
  let flickBlocked = false;
  let flickQuietUntil = Number.NEGATIVE_INFINITY;
  let quietUntil = Number.NEGATIVE_INFINITY;
  let shut = false;
  let paused = false;
  let freeT = Number.NEGATIVE_INFINITY;
  let pauseHeld = 0;
  let closedBefore = false;
  /** @type {Refusal | null} */
  let refused = null;
  let restT = Number.NEGATIVE_INFINITY;
  let lastFlickT = Number.NEGATIVE_INFINITY;
  let lastSpeed = 0;
  let awayT = Number.NEGATIVE_INFINITY;
  let restSince = Number.NaN;
  let lastFlickX = 0;
  let lastFlickY = 0;
  /** @type {{ due: number, vx: number, vy: number, aimX: number, aimY: number } | null} */
  let flickDue = null;
  /** @type {{ other: Track, far: number, angle: number, turn: number, midX: number, midY: number, x: number, y: number, sent: string } | null} */
  let stretch = null;
  let stretchReady = true;
  let seenHands = 0;
  let attention = 1;
  let frameMs = 1000 / 30;
  /** @type {{ t: number, x: number, y: number, size: number, vote: number, aimX: number, aimY: number, aimUx: number, aimUy: number } | null} */
  let jump = null;
  let wakeY = 0;
  let droopWait = Number.NaN;
  let signed = true;
  const at = new Float64Array(historySize);
  const aux = new Float64Array(historySize);
  const auy = new Float64Array(historySize);
  const acx = new Float64Array(historySize);
  const acy = new Float64Array(historySize);
  let an = 0;

  /**
   * @param {Partial<HandTuning>} partial
   */
  function tune(partial) {
    for (const key of /** @type {(keyof HandTuning)[]} */ (Object.keys(handTuning))) {
      const value = partial[key];
      if (typeof value === "number" && Number.isFinite(value)) tuned[key] = value;
    }
  }

  tune(tuning);

  function reset() {
    tracks = [];
    lastT = Number.NaN;
    followed = null;
    hold = "aim";
    x = 0;
    y = 0;
    ux = 0;
    uy = 0;
    sentX = Number.NaN;
    sentY = Number.NaN;
    freezeUntil = Number.NEGATIVE_INFINITY;
    spent = false;
    twisting = false;
    palm = false;
    flick = null;
    flickBlocked = false;
    flickDue = null;
    flickQuietUntil = Number.NEGATIVE_INFINITY;
    lastFlickT = Number.NEGATIVE_INFINITY;
    stretch = null;
    stretchReady = true;
    seenHands = 0;
    an = 0;
    attention = 1;
    droopWait = Number.NaN;
    jump = null;
    frameMs = 1000 / 30;
    paused = false;
    pauseHeld = 0;
    closedBefore = false;
    refused = null;
  }

  /**
   * @param {number} time
   * @returns {{ ux: number, uy: number, x: number, y: number }}
   */
  function aimAt(time) {
    const count = Math.min(an, historySize);
    for (let back = 1; back <= count; back += 1) {
      const slot = (an - back) % historySize;
      if (at[slot] <= time) return { ux: aux[slot], uy: auy[slot], x: acx[slot], y: acy[slot] };
    }
    if (count === 0) return { ux, uy, x, y };
    const slot = count < historySize ? 0 : an % historySize;
    return { ux: aux[slot], uy: auy[slot], x: acx[slot], y: acy[slot] };
  }

  /**
   * @param {Track} track
   * @param {number} time
   * @returns {{ x: number, y: number, t: number, spin: number } | null}
   */
  function trackAt(track, time) {
    const count = Math.min(track.hn, historySize);
    for (let back = 1; back <= count; back += 1) {
      const slot = (track.hn - back) % historySize;
      if (track.ht[slot] <= time) return { x: track.hx[slot], y: track.hy[slot], t: track.ht[slot], spin: track.hs[slot] };
    }
    return null;
  }

  /**
   * @param {Track} track
   * @param {HandMeasure} m
   * @param {Hand} hand
   * @param {number} t
   * @param {boolean} [trusted]
   */
  function feed(track, m, hand, t, trusted = true) {
    const gap = track.fresh ? 0 : t - track.seenT;
    const want = hand.side === "right" ? 1 : -1;
    const plain = Math.max(m.long, knuckleShare * m.wide);
    if (track.fresh) {
      track.size = m.size;
      track.vote = want;
      track.spinRaw = 0;
    } else if (gap <= tuned.frameGapMs * 2) {
      track.spinRaw += (angleStep(track.tilt, m.tilt) + angleStep(track.across, m.across)) / 2;
      track.jitter += (1 - Math.exp(-gap / tuned.jitterMs)) * (Math.abs(plain - track.rawSize) / track.size - track.jitter);
    }
    track.rawSize = plain;
    const calm = clamp(tuned.calmJitter / track.jitter, tuned.calmLeast, 1);
    const deepCalm = calm * tuned.deepShare;
    track.calm = calm;
    const unit = track.size;
    const longDeep = track.fLongDeep.filter(m.longDeep / unit, t, 1, deepCalm) * unit;
    const wideDeep = track.fWideDeep.filter(m.wideDeep / unit, t, 1, deepCalm) * unit;
    const size = Math.max(Math.hypot(m.long, longDeep), knuckleShare * Math.hypot(m.wide, wideDeep));
    if (!track.fresh) {
      track.size += (1 - Math.exp(-gap / tuned.sizeMs)) * (size - track.size);
      if (trusted) track.vote += (1 - Math.exp(-gap / tuned.sideMs)) * (want - track.vote);
    }
    const lean = clamp(m.long / track.size, leanLeast, 1);
    track.px = track.x;
    track.py = track.y;
    track.centre.filter(m.x, m.y, t, track.size, calm);
    track.x = track.centre.x();
    track.y = track.centre.y();
    if (track.fresh) {
      track.px = track.x;
      track.py = track.y;
    }
    const nip = track.fPinch.filter(m.nip / track.size, t, 1, calm);
    const nipDeep = track.fNipDeep.filter(m.nipDeep / track.size, t, 1, deepCalm);
    track.pinch = m.flat ? nip : Math.hypot(nip, nipDeep);
    for (let finger = 0; finger < 4; finger += 1) {
      const long = track.size * fingerLong[finger];
      const open = track.fOpen[finger].filter(Math.min(reachMost, m.fingers[finger] / (long * lean)), t, 1, calm);
      const deep = track.fDeep[finger].filter(m.fingersDeep[finger] / long, t, 1, deepCalm);
      track.open[finger] = open;
      track.reach[finger] = m.flat ? open : Math.min(reachMost, Math.hypot(open * lean, deep));
    }
    const sign = track.vote >= 0 ? 1 : -1;
    track.face = sign * track.fFace.filter(clamp(m.area / (track.size * track.size * palmFace), -1.5, 1.5), t, 1, calm);
    track.spin = track.fSpin.filter(track.spinRaw, t, 1, calm);
    track.tilt = m.tilt;
    track.across = m.across;
    track.cut = m.cut;
    track.flat = m.flat;
    track.splay = track.fSplay.filter(m.splay, t, 1, calm);
    track.curl = track.fCurl.filter(m.curl, t, 1, deepCalm);
    track.span = m.span;
    const slot = track.hn % historySize;
    track.ht[slot] = t;
    track.hx[slot] = track.x;
    track.hy[slot] = track.y;
    track.hs[slot] = track.spin;
    track.ho[slot] = (track.open[0] + track.open[1] + track.open[2] + track.open[3]) / 4;
    track.hn += 1;
    const then = trackAt(track, t - tuned.speedMs);
    if (then !== null && t - then.t <= tuned.speedGapMs && t > then.t) {
      const seconds = (t - then.t) / 1000;
      track.vx = (track.x - then.x) / seconds / track.size;
      track.vy = (track.y - then.y) / seconds / track.size;
    } else {
      track.vx = 0;
      track.vy = 0;
    }
    track.speed = Math.hypot(track.vx, track.vy);
    track.presentBefore = Number.isNaN(track.presentSince) ? 0 : t - track.presentSince;
    if (presented(track)) {
      if (Number.isNaN(track.presentSince)) track.presentSince = t;
    } else track.presentSince = Number.NaN;
    const base = trackAt(track, t - tuned.stillBaseMs);
    const drift = base !== null && t > base.t && t - base.t <= tuned.speedGapMs ? Math.hypot(track.x - base.x, track.y - base.y) / track.size / ((t - base.t) / 1000) : track.speed;
    if (drift <= tuned.stillSpeed / calm && track.face >= tuned.stillFace * calm) {
      if (Number.isNaN(track.stillSince)) track.stillSince = t;
    } else track.stillSince = Number.NaN;
    const shapeNow = track.ho[slot];
    if (Number.isNaN(track.keptSince) || Math.max(Math.abs(shapeNow - track.keptOpen), Math.abs(track.pinch - track.keptPinch)) > tuned.keptShape / calm) {
      if (t - track.keptSince >= tuned.keptMs) {
        track.keptEnd = t;
        track.keptFrom = track.speed;
        track.keptSlow = gap > 0 && gap <= tuned.frameGapMs && track.speed <= tuned.keptSpeed / calm;
      }
      track.keptSince = t;
      track.keptOpen = shapeNow;
      track.keptPinch = track.pinch;
    }
    track.seenT = t;
    track.seenNow = true;
    track.fresh = false;
    shape(track, t);
  }

  /**
   * @param {Track} track
   * @returns {number}
   */
  function openOf(track) {
    return (track.open[0] + track.open[1] + track.open[2] + track.open[3]) / 4;
  }

  /**
   * @param {Track} track
   * @returns {boolean}
   */
  function presented(track) {
    return track.face >= tuned.presentFace && Math.abs(track.tilt) <= (tuned.presentTilt * Math.PI) / 180;
  }

  /**
   * @param {Track} track
   * @param {number} t
   * @returns {boolean}
   */
  function readyToClose(track, t) {
    const then = trackAt(track, t - tuned.steadyMs);
    if (then === null || track.presentBefore < tuned.presentMs) return false;
    const travel = Math.hypot(track.x - then.x, track.y - then.y) / track.size;
    return travel <= tuned.steadyTravel / track.calm && Math.abs(track.spin - then.spin) <= (tuned.steadyAngle * Math.PI) / 180 / track.calm;
  }

  /**
   * @param {Track} track
   * @param {number} t
   * @returns {boolean}
   */
  function stillFor(track, t) {
    return t - track.stillSince >= tuned.stillMs - tuned.stillGaps * frameMs;
  }

  /**
   * @param {Track} track
   * @param {number} t
   * @returns {boolean}
   */
  function settling(track, t) {
    return track.keptSlow && t - track.keptEnd <= tuned.keptLagMs;
  }

  /**
   * @param {Track} track
   * @param {number} t
   * @returns {boolean}
   */
  function kept(track, t) {
    return settling(track, t) && track.presentBefore >= tuned.presentMs && track.face >= tuned.stillFace * track.calm && unhurried(track);
  }

  /**
   * @param {Track} track
   * @returns {boolean}
   */
  function unhurried(track) {
    return track.speed <= tuned.keptSpeed / track.calm && track.speed - track.keptFrom <= tuned.keptRise / track.calm;
  }

  /**
   * @param {Track} track
   * @param {number} t
   * @returns {boolean}
   */
  function living(track, t) {
    if (!Number.isNaN(track.stillSince) || settling(track, t)) return false;
    const count = Math.min(track.hn, historySize);
    const open = openOf(track);
    for (let back = 2; back <= count; back += 1) {
      const slot = (track.hn - back) % historySize;
      if (t - track.ht[slot] > tuned.livingWindowMs || track.ht[slot] < freeT) break;
      if (Math.abs(track.ho[slot] - open) > tuned.livingShape / track.calm && Math.hypot(track.hx[slot] - track.x, track.hy[slot] - track.y) / track.size > tuned.livingTravel) return true;
    }
    return false;
  }

  /**
   * @param {Track} track
   * @param {number} t
   */
  function shape(track, t) {
    const fist = Math.max(track.reach[1], track.reach[2], track.reach[3]);
    const loose = (track.reach[1] + track.reach[2] + track.reach[3]) / 3;
    const fair = track.face >= tuned.shutFace && Math.abs(track.tilt) <= (tuned.shutTilt * Math.PI) / 180 && track.speed <= tuned.shutSpeed;
    const grabLine = track.grabbing ? tuned.grabOff : track.pinching || (!track.flat && track.pinch < tuned.pinchOn) ? tuned.grabDeep : tuned.grabOn;
    const grabWant = track.grabbing ? loose > grabLine : loose < grabLine && fist < tuned.grabMost && fair;
    const grabDeep = track.grabbing ? loose > tuned.grabOff + tuned.grabDeepOff : grabWant && loose < tuned.grabDeep;
    if (!grabWant) track.grabWait = Number.NaN;
    else {
      if (Number.isNaN(track.grabWait)) {
        track.grabWait = t;
        track.grabReady = readyToClose(track, t);
        track.grabKept = kept(track, t);
      }
      if ((grabDeep && track.calm >= tuned.deepCalm) || t - track.grabWait >= tuned.grabMs / track.calm) {
        track.grabbing = !track.grabbing;
        track.grabWait = Number.NaN;
        if (!track.grabbing) track.grabEndT = t;
        else {
          track.grabMeant = (track.grabReady && stillFor(track, t)) || (track.grabKept && unhurried(track)) || (track.pinching && track.pinchMeant);
          track.closeT = track.pinching ? track.closeT : t;
        }
      }
    }
    const pinchWant = track.pinching ? track.pinch > tuned.pinchOff || track.grabbing : track.pinch < tuned.pinchOn && loose > (track.flat ? tuned.grabOn : tuned.pinchOthers) && fair && !track.grabbing && t - track.grabEndT >= tuned.afterGrabMs;
    const clear = track.pinching || loose >= tuned.pinchClear;
    const pinchDeep = track.pinching ? track.pinch > tuned.pinchOff + tuned.pinchDeepOff || track.grabbing : pinchWant && clear && track.pinch < tuned.pinchDeep;
    if (!pinchWant) track.pinchWait = Number.NaN;
    else {
      if (Number.isNaN(track.pinchWait)) {
        track.pinchWait = t;
        track.pinchReady = readyToClose(track, t);
        track.pinchKept = kept(track, t);
      }
      const quick = !track.pinching && clear && frameMs >= tuned.quickFrameMs && track.pinch < tuned.pinchOn - tuned.pinchQuick && track.calm >= tuned.deepCalm;
      if ((pinchDeep && track.calm >= tuned.deepCalm) || quick || t - track.pinchWait >= (clear ? tuned.pinchMs : tuned.pinchMs * 2) / track.calm) {
        track.pinching = !track.pinching;
        track.pinchWait = Number.NaN;
        if (track.pinching) {
          track.pinchMeant = (track.pinchReady && stillFor(track, t)) || (track.pinchKept && unhurried(track));
          track.closeT = t;
        }
      }
    }
  }

  /**
   * @param {Track} track
   * @returns {boolean}
   */
  function openPalm(track) {
    const least = Math.min(track.open[0], track.open[1], track.open[2], track.open[3]);
    const spread = (track.open[0] + track.open[1] + track.open[2] + track.open[3]) / 4;
    return least >= tuned.wakeLeast && spread >= tuned.wakeReach && track.face >= tuned.wakeFace && Math.abs(track.tilt) <= (tuned.wakeTilt * Math.PI) / 180;
  }

  /**
   * @param {HandFrame} frame
   * @param {number} t
   */
  function follow(frame, t) {
    for (const track of tracks) track.seenNow = false;
    /** @type {{ hand: Hand, m: HandMeasure, taken: boolean }[]} */
    const found = [];
    for (const hand of frame.hands) {
      if (!(hand.sure >= tuned.minSure)) continue;
      const m = measureHand(hand, frame.aspect, tuned.depth);
      if (m !== null) found.push({ hand, m, taken: false });
    }
    seenHands = found.length;
    /** @type {Pair[]} */
    const pairs = [];
    let unsure = Number.POSITIVE_INFINITY;
    for (const track of tracks) {
      const gap = (t - track.seenT) / 1000;
      const mine = track === followed;
      const lost = mine && gap * 1000 > Math.max(tuned.followDoubtMs, tuned.followLostGaps * frameMs) && hold === "aim";
      let reach = Math.min(lost ? tuned.followLostNear + tuned.followLostShare * track.speed * gap : tuned.followMost, tuned.followNear + tuned.followSpeed * gap + (tuned.followAccel * gap * gap) / 2);
      const alone = mine && hold === "aim" && found.length === 1 && tracks.every((other) => other === track || t - other.seenT > tuned.forgetMs);
      if (alone && !lost) reach = Math.max(reach, Math.min(tuned.followAloneMost, tuned.followNear + tuned.followAloneSpeed * gap));
      const slack = 1 + tuned.followSizeLeast + tuned.followSizeJitter * track.jitter + tuned.followSizeSpeed * track.speed;
      const radius = mine ? reach : Math.min(tuned.jumpMost, tuned.jumpHands + tuned.jumpSpeed * gap);
      for (let n = 0; n < found.length; n += 1) {
        const m = found[n].m;
        const ratio = m.size / track.size;
        const lead = Math.min(gap, (lost ? tuned.lostMs : tuned.frameGapMs) / 1000) * track.size;
        const near = Math.hypot(m.x - track.x - track.vx * lead, m.y - track.y - track.vy * lead) / track.size;
        const fits = near <= reach && ratio >= 1 / slack && ratio <= slack;
        const want = found[n].hand.side === "right" ? 1 : -1;
        const flipped = want * track.vote < -tuned.followSide;
        if (mine) {
          if (near > reach) continue;
          if (!fits || (flipped && !alone)) {
            if (near <= tuned.followNear) {
              if (fits) found[n].taken = true;
              unsure = Math.min(unsure, near);
            }
            continue;
          }
        } else if (ratio < 0.5 || ratio > 2) continue;
        const far = Math.min(near, Math.hypot(m.x - track.x, m.y - track.y) / track.size);
        if (far > radius) continue;
        let unlike = 0;
        for (let finger = 0; finger < 4; finger += 1) unlike += Math.abs(m.open[finger] - track.open[finger]) / 4;
        pairs.push({ track, at: n, fits, near, flipped, cost: far + (want * track.vote < -0.3 ? 0.75 : 0) + tuned.followSizeCost * Math.abs(Math.log(ratio)) + tuned.followShapeCost * unlike - (mine ? tuned.followEdge : 0) });
      }
    }
    /** @type {Pair | null} */
    let mine = null;
    for (const pair of pairs) if (pair.track === followed && !found[pair.at].taken && (mine === null || pair.cost < mine.cost)) mine = pair;
    if (mine !== null) {
      found[mine.at].taken = true;
      if (unsure > mine.near && !doubted(mine, pairs, found, t)) {
        if (mine.near > tuned.followNear && hold === "aim" && (jump === null || t - jump.t > tuned.followDoubtMs)) jump = { t, x: mine.track.x, y: mine.track.y, size: mine.track.size, vote: mine.track.vote, aimX: x, aimY: y, aimUx: ux, aimUy: uy };
        feed(mine.track, found[mine.at].m, found[mine.at].hand, t, !mine.flipped);
      }
    }
    for (const pair of bestPairs(pairs.filter((one) => one.track !== followed && !found[one.at].taken), found.length)) {
      found[pair.at].taken = true;
      feed(pair.track, found[pair.at].m, found[pair.at].hand, t);
    }
    if (followed !== null && followed.seenNow) for (const track of tracks) if (track.seenNow) track.withT = t;
    for (const one of found) {
      if (one.taken || tracks.length >= tracksMost) continue;
      const track = createTrack(nextId, t, tuned);
      nextId += 1;
      tracks.push(track);
      feed(track, one.m, one.hand, t);
      if (jump !== null && followed !== null && hold === "aim" && t - jump.t <= tuned.followDoubtMs && backAgain(track, jump, t)) {
        followed = track;
        x = jump.aimX;
        y = jump.aimY;
        ux = jump.aimUx;
        uy = jump.aimUy;
        flick = null;
        flickDue = null;
        jump = null;
      }
    }
    tracks = tracks.filter((track) => track === followed || track.seenNow || t - track.seenT <= tuned.forgetMs);
  }

  /**
   * @param {Track} track
   * @param {{ t: number, x: number, y: number, size: number, vote: number }} was
   * @param {number} t
   * @returns {boolean}
   */
  function backAgain(track, was, t) {
    const ratio = track.size / was.size;
    const slack = 1 + tuned.followSizeLeast + tuned.followSizeJitter * tuned.calmJitter;
    if (ratio < 1 / slack || ratio > slack || track.vote * was.vote < 0) return false;
    return Math.hypot(track.x - was.x, track.y - was.y) / was.size <= tuned.followNear + (tuned.followSpeed * (t - was.t)) / 1000;
  }

  /**
   * @param {Pair[]} pairs
   * @param {number} hands
   * @returns {Pair[]}
   */
  function bestPairs(pairs, hands) {
    /** @type {Pair[]} */
    let best = [];
    let least = Number.POSITIVE_INFINITY;
    /** @type {Pair[]} */
    const picked = [];
    /**
     * @param {number} at
     * @param {number} cost
     */
    const walk = (at, cost) => {
      if (at === hands) {
        if (cost < least) {
          least = cost;
          best = [...picked];
        }
        return;
      }
      walk(at + 1, cost + tuned.newHandCost);
      for (const pair of pairs) {
        if (pair.at !== at || picked.some((one) => one.track === pair.track)) continue;
        picked.push(pair);
        walk(at + 1, cost + pair.cost);
        picked.pop();
      }
    };
    walk(0, 0);
    return best;
  }

  /**
   * @param {Pair} mine
   * @param {Pair[]} pairs
   * @param {{ taken: boolean }[]} found
   * @param {number} t
   * @returns {boolean}
   */
  function doubted(mine, pairs, found, t) {
    for (const other of pairs) {
      if (other.at !== mine.at || other.track === mine.track || t - other.track.seenT > tuned.followDoubtMs || mine.track.seenT - other.track.withT > tuned.followDoubtMs) continue;
      if (other.cost < mine.cost + tuned.followEdge || (other.fits && other.near <= tuned.followNear)) return true;
      if (!other.fits || other.near > mine.near + tuned.followNear) continue;
      if (!pairs.some((one) => one.track === other.track && one.at !== mine.at && !found[one.at].taken)) return true;
    }
    return false;
  }

  /**
   * @param {HandEvent[]} out
   * @param {number} t
   */
  function sendAim(out, t) {
    const rx = rounded(x, 4);
    const ry = rounded(y, 4);
    if (rx === sentX && ry === sentY) return;
    sentX = rx;
    sentY = ry;
    out.push({ kind: "aim", t, x: rx, y: ry });
  }

  /**
   * @param {number} t
   */
  function remember(t) {
    const slot = an % historySize;
    at[slot] = t;
    aux[slot] = ux;
    auy[slot] = uy;
    acx[slot] = x;
    acy[slot] = y;
    an += 1;
  }

  /**
   * @param {number} t
   */
  function settle(t) {
    const then = aimAt(t - tuned.settleMs);
    if (Math.hypot(x - then.x, y - then.y) <= tuned.settleTravel) {
      ux -= x - then.x;
      uy -= y - then.y;
      x = then.x;
      y = then.y;
    }
    freezeUntil = t + tuned.freezeMs;
  }

  /**
   * @param {HandEvent[]} out
   * @param {number} t
   */
  function endStretch(out, t) {
    if (stretch === null) return;
    stretch = null;
    stretchReady = false;
    spent = true;
    out.push({ kind: "stretch-end", t });
  }

  /**
   * @param {HandEvent[]} out
   * @param {number} t
   * @param {boolean} thrown
   */
  function endHold(out, t, thrown) {
    endStretch(out, t);
    const px = rounded(x, 4);
    const py = rounded(y, 4);
    if (hold === "pinch") {
      const heldMs = Math.round(t - holdT);
      out.push({ kind: "pinch-end", t, x: px, y: py, heldMs });
      if (thrown && !spent && !twisting && heldMs <= tuned.tapMs + tuned.tapGaps * Math.max(0, frameMs - tuned.quickFrameMs / 2) && holdTravel <= tuned.tapTravel) out.push({ kind: "tap", t, x: rounded(holdX, 4), y: rounded(holdY, 4) });
    } else if (hold === "grab") {
      let vx = 0;
      let vy = 0;
      if (thrown && !spent && t - holdT >= tuned.throwHeldMs) {
        const late = aimAt(t - tuned.throwLagMs);
        const early = aimAt(t - tuned.throwLagMs - tuned.throwWindowMs);
        vx = (late.ux - early.ux) / (tuned.throwWindowMs / 1000);
        vy = (late.uy - early.uy) / (tuned.throwWindowMs / 1000);
        const fast = Math.hypot(vx, vy);
        if (fast < tuned.throwLeast) {
          vx = 0;
          vy = 0;
        } else if (fast > tuned.throwMost) {
          vx *= tuned.throwMost / fast;
          vy *= tuned.throwMost / fast;
        }
      }
      out.push({ kind: "let-go", t, x: px, y: py, vx: rounded(vx, 3), vy: rounded(vy, 3) });
    }
    hold = "aim";
    freeT = t;
    spent = false;
    stretchReady = true;
    twisting = false;
    freezeUntil = t + tuned.freezeMs;
    flickQuietUntil = t + tuned.flickAfterMs;
    flick = null;
  }

  /**
   * @param {HandEvent[]} out
   * @param {number} t
   * @param {"dropped" | "lost" | "idle"} why
   */
  function sleep(out, t, why) {
    if (palm) out.push({ kind: "palm-end", t });
    palm = false;
    endHold(out, t, false);
    out.push({ kind: "sleep", t, why });
    for (const track of tracks) {
      track.wakeHeld = 0;
      track.armed = track !== followed;
      track.unfitMs = 0;
    }
    followed = null;
    flick = null;
    flickDue = null;
    flickBlocked = false;
    stretchReady = true;
    downWait = Number.NaN;
    awayWait = Number.NaN;
    droopWait = Number.NaN;
    jump = null;
    palmHeld = 0;
    palmEndWait = Number.NaN;
  }

  /**
   * @param {HandEvent[]} out
   * @param {number} t
   * @param {number} gap
   */
  function doze(out, t, gap) {
    /** @type {Track | null} */
    let best = null;
    let palms = 0;
    for (const track of tracks) if (track.seenNow && openPalm(track) && track.speed <= tuned.wakeStill / track.calm) palms += 1;
    for (const track of tracks) {
      if (!track.seenNow) {
        if (t - track.seenT > tuned.frameGapMs) track.wakeHeld = 0;
        continue;
      }
      const fits = palms < tuned.wakePalmsMost + 1 && openPalm(track) && (!signed || track.curl < tuned.wakeCurl / track.calm) && track.speed <= tuned.wakeStill / track.calm && !track.cut && track.span >= tuned.wakeSpan;
      if (!track.armed) {
        if (fits) track.unfitMs = 0;
        else {
          track.unfitMs += gap;
          if (track.unfitMs >= tuned.rearmMs) track.armed = true;
        }
        continue;
      }
      if (fits) track.wakeHeld += Math.abs(track.tilt) <= (tuned.wakeUpright * Math.PI) / 180 ? gap : gap * tuned.wakeSlant;
      else track.wakeHeld = Math.max(0, track.wakeHeld - gap * tuned.wakeLeak);
      if (best === null || track.wakeHeld > best.wakeHeld) best = track;
    }
    if (best === null || best.wakeHeld < tuned.wakeMs) return;
    followed = best;
    for (const track of tracks) track.wakeHeld = 0;
    hold = "aim";
    x = 0;
    y = 0;
    ux = 0;
    uy = 0;
    an = 0;
    sentX = Number.NaN;
    sentY = Number.NaN;
    spent = false;
    twisting = false;
    palm = false;
    palmArmed = false;
    palmHeld = 0;
    palmEndWait = Number.NaN;
    flick = null;
    flickDue = null;
    flickBlocked = false;
    flickQuietUntil = t + tuned.wakeQuietMs;
    quietUntil = t + tuned.wakeQuietMs;
    shut = true;
    paused = false;
    pauseHeld = 0;
    closedBefore = false;
    refused = null;
    restT = t;
    restSince = t;
    awayT = Number.NEGATIVE_INFINITY;
    lastFlickT = Number.NEGATIVE_INFINITY;
    stretch = null;
    stretchReady = true;
    downWait = Number.NaN;
    awayWait = Number.NaN;
    freezeUntil = t + tuned.freezeMs;
    activeT = t;
    activeX = 0;
    activeY = 0;
    attention = 1;
    wakeY = best.y;
    droopWait = Number.NaN;
    out.push({ kind: "wake", t, side: sideOf(best) });
    remember(t);
    sendAim(out, t);
  }

  /**
   * @param {Track} me
   * @returns {Track | null}
   */
  function partner(me) {
    /** @type {Track | null} */
    let best = null;
    let near = Number.POSITIVE_INFINITY;
    for (const track of tracks) {
      if (track === me || !track.seenNow) continue;
      const ratio = track.size / me.size;
      if (ratio < tuned.stretchSizeLow || ratio > tuned.stretchSizeHigh) continue;
      if (track.vote * me.vote > tuned.followSide * tuned.followSide) continue;
      const far = Math.hypot(track.x - me.x, track.y - me.y) / me.size;
      if (far > tuned.stretchReach || far >= near || Math.abs(track.y - me.y) / me.size > tuned.stretchLevel) continue;
      near = far;
      best = track;
    }
    return best;
  }

  /**
   * @param {HandEvent[]} out
   * @param {Track} me
   * @param {number} t
   */
  function stretching(out, me, t) {
    if (stretch !== null) {
      const other = stretch.other;
      const closed = hold === "pinch" ? other.pinching : other.grabbing;
      if (!tracks.includes(other) || !closed || t - other.seenT > tuned.stretchCoverMs) {
        endStretch(out, t);
        return;
      }
      if (!other.seenNow) return;
      const dx = other.x - me.x;
      const dy = other.y - me.y;
      const far = Math.hypot(dx, dy);
      const angle = Math.atan2(dy, dx);
      stretch.turn += angleStep(stretch.angle, angle);
      stretch.angle = angle;
      const zoom = rounded(clamp(far / stretch.far, 0.05, 20), 3);
      const turn = rounded(stretch.turn / (2 * Math.PI), 3);
      const sx = rounded(clamp(stretch.x + (((me.x + other.x) / 2 - stretch.midX) / me.size) * tuned.stretchGain, -1, 1), 3);
      const sy = rounded(clamp(stretch.y + (((me.y + other.y) / 2 - stretch.midY) / me.size) * tuned.stretchGain * tuned.wallAspect, -1, 1), 3);
      const sent = `${zoom} ${turn} ${sx} ${sy}`;
      if (sent !== stretch.sent) {
        stretch.sent = sent;
        out.push({ kind: "stretch", t, zoom, turn, x: sx, y: sy });
      }
      return;
    }
    if (hold === "aim") return;
    const other = partner(me);
    if (other === null) return;
    const closed = hold === "pinch" ? other.pinching : other.grabbing;
    if (!closed) {
      stretchReady = true;
      return;
    }
    if (!stretchReady) return;
    if (Math.abs(other.closeT - me.closeT) > tuned.stretchSyncMs) {
      stretchReady = false;
      return;
    }
    const dx = other.x - me.x;
    const dy = other.y - me.y;
    const far = Math.hypot(dx, dy);
    if (!(far > 0)) return;
    stretch = { other, far, angle: Math.atan2(dy, dx), turn: 0, midX: (me.x + other.x) / 2, midY: (me.y + other.y) / 2, x, y, sent: "" };
    twisting = false;
    out.push({ kind: "stretch-start", t, x: rounded(x, 4), y: rounded(y, 4) });
  }

  /**
   * @param {HandEvent[]} out
   * @param {Track} me
   * @param {number} t
   */
  function flicking(out, me, t) {
    if (flickDue !== null && me.speed > (tuned.flickSpeed * tuned.flickBackShare) / me.calm && me.speed > lastSpeed) flickDue = null;
    lastSpeed = me.speed;
    if (flickDue !== null && t >= flickDue.due) {
      const due = flickDue;
      flickDue = null;
      if (hold === "aim" && me.face >= tuned.flickFace) {
        ux += due.aimX - x;
        uy += due.aimY - y;
        x = due.aimX;
        y = due.aimY;
        lastFlickT = t;
        lastFlickX = due.vx;
        lastFlickY = due.vy;
        out.push({ kind: "flick", t, vx: due.vx, vy: due.vy });
      }
    }
    if (me.speed < tuned.flickSpeed * tuned.flickFromShare) {
      if (Number.isNaN(restSince)) restSince = t;
      if (t - restSince >= tuned.flickRestLeastMs - frameMs / 2) restT = t;
    } else restSince = Number.NaN;
    if (me.face < tuned.flickPreFace * me.calm) awayT = t;
    if (hold !== "aim" || t < flickQuietUntil || paused) {
      flick = null;
      return;
    }
    if (flickBlocked) {
      if (me.speed < tuned.flickSpeed * 0.4) flickBlocked = false;
      return;
    }
    if (flick === null) {
      if (me.speed < tuned.flickSpeed * tuned.flickStartShare || flickDue !== null) return;
      if (t - restT > tuned.flickFromMs + tuned.flickGaps * frameMs || t - awayT < tuned.flickPreMs || me.face < tuned.flickFace || (me.open[0] + me.open[1] + me.open[2] + me.open[3]) / 4 < tuned.flickOpen) {
        flickBlocked = true;
        return;
      }
      const before = aimAt(t - tuned.speedMs - tuned.settleMs);
      const from = trackAt(me, t - tuned.speedMs) ?? { x: me.x, y: me.y, t };
      flick = { t0: from.t, x0: from.x, y0: from.y, peak: me.speed, pvx: me.vx, pvy: me.vy, aimX: before.x, aimY: before.y, faceLow: me.face };
      return;
    }
    flick.faceLow = Math.min(flick.faceLow, me.face);
    if (me.speed > flick.peak) {
      flick.peak = me.speed;
      flick.pvx = me.vx;
      flick.pvy = me.vy;
    }
    if (t - flick.t0 > tuned.flickMostMs + tuned.flickGaps * frameMs) {
      flick = null;
      flickBlocked = true;
      return;
    }
    if (me.speed > flick.peak * tuned.flickStopShare) return;
    const done = flick;
    flick = null;
    flickBlocked = true;
    const travel = Math.hypot(me.x - done.x0, me.y - done.y0) / me.size;
    if (travel < tuned.flickTravel || done.faceLow < tuned.flickFaceDuring * me.calm) return;
    const steady = travel / Math.max(0.03, (t - done.t0 - tuned.flickLateGaps * frameMs) / 1000);
    if (done.peak < tuned.flickSpeed && steady < tuned.flickSpeed * tuned.flickSteadyShare) return;
    const along = ((me.x - done.x0) * done.pvx + (me.y - done.y0) * done.pvy) / (Math.hypot(me.x - done.x0, me.y - done.y0) * done.peak);
    if (along < 0.8) return;
    if (t - lastFlickT < tuned.flickBackMs && done.pvx * lastFlickX + done.pvy * lastFlickY < 0) return;
    let vx = (done.pvx / done.peak) * steady * tuned.flickGain;
    let vy = (done.pvy / done.peak) * steady * tuned.flickGain * tuned.wallAspect;
    const fast = Math.hypot(vx, vy);
    if (fast > tuned.flickMost) {
      vx *= tuned.flickMost / fast;
      vy *= tuned.flickMost / fast;
    }
    const down = done.pvy > tuned.flickDownShare * done.peak;
    flickDue = { due: t + (down ? tuned.flickSettleMs : tuned.flickRestMs), vx: rounded(vx, 3), vy: rounded(vy, 3), aimX: done.aimX, aimY: done.aimY };
  }

  /**
   * @param {HandEvent[]} out
   * @param {Track} me
   * @param {number} t
   * @param {number} gap
   */
  function steer(out, me, t, gap) {
    if (shut && t >= quietUntil && !me.grabbing && !me.pinching) shut = false;
    if (!paused && hold === "aim" && living(me, t)) {
      paused = true;
      pauseHeld = 0;
    }
    if (paused) {
      if (!me.grabbing && !me.pinching && openPalm(me) && me.speed <= tuned.wakeStill / me.calm) pauseHeld += gap;
      else pauseHeld = 0;
      if (pauseHeld >= tuned.pauseMs || (!me.grabbing && !me.pinching && t - me.stillSince >= tuned.pauseStillMs)) paused = false;
    }
    const closed = me.grabbing || me.pinching;
    if (closed && !closedBefore && hold === "aim" && !shut && !paused && !(me.grabbing ? me.grabMeant : me.pinchMeant)) refused = { t, move: me.grabbing ? "grab" : "pinch", why: presented(me) && me.face >= tuned.stillFace * me.calm ? "unsettled" : "not-facing" };
    closedBefore = closed;
    if (hold === "aim" && me.grabbing && me.grabMeant && !shut && !paused) {
      if (palm) out.push({ kind: "palm-end", t });
      palm = false;
      flick = null;
      flickDue = null;
      settle(t);
      hold = "grab";
      holdT = t;
      spent = false;
      activeT = t;
      out.push({ kind: "grab", t, x: rounded(x, 4), y: rounded(y, 4) });
    } else if (hold === "aim" && me.pinching && me.pinchMeant && !shut && !paused) {
      if (palm) out.push({ kind: "palm-end", t });
      palm = false;
      flick = null;
      flickDue = null;
      settle(t);
      hold = "pinch";
      holdT = t;
      holdX = x;
      holdY = y;
      holdTravel = 0;
      spent = false;
      twisting = false;
      twistBase = me.spin;
      twistX = me.x;
      twistY = me.y;
      activeT = t;
      out.push({ kind: "pinch-start", t, x: rounded(x, 4), y: rounded(y, 4) });
    } else if (hold === "pinch" && !me.pinching) {
      const fist = me.grabbing;
      const wasSpent = spent;
      if (fist) spent = true;
      endHold(out, t, true);
      activeT = t;
      if (fist) {
        hold = "grab";
        holdT = t;
        spent = wasSpent;
        out.push({ kind: "grab", t, x: rounded(x, 4), y: rounded(y, 4) });
      }
    } else if (hold === "grab" && !me.grabbing) {
      endHold(out, t, true);
      activeT = t;
    }

    stretching(out, me, t);

    if (hold === "pinch" && stretch === null && !spent) {
      const turned = me.spin - twistBase;
      const dead = (tuned.twistDead + tuned.twistPerHand * (Math.hypot(me.x - twistX, me.y - twistY) / me.size)) * 2 * Math.PI;
      if (!twisting && Math.abs(turned) > dead) {
        twisting = true;
        twistBase += Math.sign(turned) * dead;
      }
      if (twisting) {
        const turns = rounded((me.spin - twistBase) / (2 * Math.PI), 4);
        if (Math.abs(turns) >= tuned.twistStep) {
          twistBase = me.spin;
          activeT = t;
          out.push({ kind: "twist", t, turns });
        }
      }
    }

    const still = t < freezeUntil || stretch !== null || twisting;
    if (!still) {
      const gain = aimGain(me.speed, tuned);
      const dx = ((me.x - me.px) / me.size) * gain;
      const dy = ((me.y - me.py) / me.size) * gain * tuned.wallAspect;
      ux += dx;
      uy += dy;
      x = clamp(x + dx, -1, 1);
      y = clamp(y + dy, -1, 1);
      if (hold === "pinch") holdTravel = Math.max(holdTravel, Math.hypot(x - holdX, y - holdY));
    }
    flicking(out, me, t);
    remember(t);
    sendAim(out, t);

    if (Math.hypot(x - activeX, y - activeY) > tuned.idleTravel) {
      activeT = t;
      activeX = x;
      activeY = y;
    }

    if (hold === "aim") {
      const least = Math.min(me.open[0], me.open[1], me.open[2], me.open[3]);
      const spread = (me.open[0] + me.open[1] + me.open[2] + me.open[3]) / 4;
      const fits = openPalm(me) && least >= tuned.palmLeast && spread >= tuned.palmReach && me.splay >= (tuned.palmSplay * Math.PI) / 180 && me.speed <= tuned.palmStill;
      if (!palm) {
        if (fits && palmArmed) palmHeld += gap;
        else palmHeld = Math.max(0, palmHeld - gap * tuned.wakeLeak);
        if (!fits && palmHeld === 0) palmArmed = true;
        if (palmHeld >= tuned.palmMs) {
          palm = true;
          palmHeld = 0;
          palmEndWait = Number.NaN;
          activeT = t;
          out.push({ kind: "palm-start", t });
        }
      } else if (fits) palmEndWait = Number.NaN;
      else {
        if (Number.isNaN(palmEndWait)) palmEndWait = t;
        if (t - palmEndWait >= tuned.palmEndMs) {
          palm = false;
          palmArmed = true;
          palmHeld = 0;
          out.push({ kind: "palm-end", t });
        }
      }
    } else palmHeld = 0;

    if (Math.abs(me.tilt) > (tuned.downTilt * Math.PI) / 180) {
      if (Number.isNaN(downWait)) downWait = t;
    } else downWait = Number.NaN;
    if (hold === "aim" && (me.face < tuned.awayFace || Math.abs(me.tilt) > (tuned.awayTilt * Math.PI) / 180)) {
      if (Number.isNaN(awayWait)) awayWait = t;
    } else awayWait = Number.NaN;
    if (hold === "aim" && (me.y - wakeY) / me.size > tuned.droopHands) {
      if (Number.isNaN(droopWait)) droopWait = t;
    } else droopWait = Number.NaN;
    if (hold !== "aim" || stretch !== null || palm) attention = 1;
    else if (presented(me) && Math.abs(me.fSpin.speed()) <= tuned.steadyTurn / me.calm && me.speed <= tuned.attendFast / me.calm) attention = Math.min(1, attention + gap / tuned.attendRiseMs);
    else attention -= gap / tuned.attendMs;
    let dropped = t - downWait >= tuned.downMs || t - awayWait >= tuned.awayMs || t - droopWait >= tuned.droopMs;
    if (!dropped && hold === "aim") {
      const count = Math.min(me.hn, historySize);
      let top = me.y;
      for (let back = 1; back <= count; back += 1) {
        const slot = (me.hn - back) % historySize;
        if (t - me.ht[slot] > tuned.dropMs) break;
        if (me.hy[slot] < top) top = me.hy[slot];
      }
      dropped = (me.y - top) / me.size >= tuned.dropHands;
    }
    if (dropped) sleep(out, t, "dropped");
    else if ((t - activeT >= tuned.idleMs || attention <= 0) && hold === "aim" && !palm) sleep(out, t, "idle");
  }

  /**
   * @param {HandFrame} frame
   * @returns {HandEvent[]}
   */
  function push(frame) {
    const t = frame.t;
    if (!Number.isFinite(t) || t <= lastT || !Array.isArray(frame.hands) || !(frame.aspect > 0)) return [];
    const gap = Number.isNaN(lastT) ? 0 : Math.min(t - lastT, tuned.frameGapMs);
    if (gap > 0) frameMs += (gap - frameMs) * tuned.frameShare;
    lastT = t;
    signed = depthSignSources.includes(frame.source);
    /** @type {HandEvent[]} */
    const out = [];
    follow(frame, t);
    if (followed === null) {
      doze(out, t, gap);
      return out;
    }
    const me = followed;
    if (!me.seenNow) {
      if (t - me.seenT > tuned.lostMs) sleep(out, t, "lost");
      return out;
    }
    steer(out, me, t, gap);
    return out;
  }

  /**
   * @returns {EngineState}
   */
  function state() {
    if (followed === null) {
      let most = 0;
      /** @type {Track | null} */
      let best = null;
      for (const track of tracks) {
        if (track.wakeHeld > most) {
          most = track.wakeHeld;
          best = track;
        }
      }
      const waking = clamp(most / tuned.wakeMs, 0, 1);
      return { mode: waking > 0 ? "waking" : "asleep", awake: false, waking, x: 0, y: 0, side: null, seen: { hands: seenHands, span: best === null ? (tracks.find((track) => track.seenNow)?.span ?? 0) : best.span, cut: false } };
    }
    return { mode: stretch !== null ? "stretch" : hold, awake: true, waking: 1, x: rounded(x, 4), y: rounded(y, 4), side: sideOf(followed), seen: { hands: seenHands, span: followed.seenNow ? followed.span : 0, cut: followed.seenNow && followed.cut } };
  }

  /**
   * @returns {Listening}
   */
  function listening() {
    const now = followed !== null && paused;
    return { paused: now, pausedWhy: now ? "talking" : null, refused };
  }

  return { push, state, listening, tune, reset };
}
