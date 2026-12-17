// @ts-check

import { cpus } from "node:os";
import { pathToFileURL } from "node:url";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { createHandEngine } from "./hands-engine.js";
import { packHandFrame } from "./hands-format.js";
import { awakeActivities, lifeActivities, makeRecording } from "./hands-sim.js";

/**
 * @typedef {import("./hands-engine.js").HandEvent} HandEvent
 * @typedef {import("./hands-engine.js").HandTuning} HandTuning
 * @typedef {import("./hands-sim.js").Recording} Recording
 * @typedef {import("./hands-sim.js").Meant} Meant
 * @typedef {{ n: number, caught: number, late: number[], nNormal: number, caughtNormal: number, lateNormal: number[] }} KindTally
 * @typedef {{ ms: number, wakes: number, moves: number, awakeMs: number, runs: number, moved: number, throws: number }} LifeTally
 * @typedef {{ n: number, caught: number, ms: number, wakes: number, moves: number }} CondTally
 * @typedef {{ n: number, ok: number }} CheckTally
 * @typedef {{ seed: number, at: number, what: string }} Miss
 * @typedef {{ recordings: number, frames: number, sessions: number, sessionsNormal: number, kinds: Record<string, KindTally>, extras: Record<string, number>, extrasNormal: Record<string, number>, life: Record<string, LifeTally>, conds: Record<string, CondTally>, checks: Record<string, CheckTally>, quick: Record<string, CheckTally>, misses: Miss[], old: Tally | null }} Tally
 * @typedef {{ count: number, seed: number, from?: number, step?: number, tuning?: Partial<HandTuning>, misses?: number, sweep?: { what: "fps" | "noise" | "quick", value: number, fps?: number } }} EvalAsk
 */

export const moveKinds = Object.freeze(["wake", "pinch-start", "tap", "pinch-end", "twist", "grab", "let-go", "flick", "stretch-start", "stretch-end", "palm-start", "palm-end", "sleep", "aim"]);
export const doingKinds = Object.freeze(["pinch-start", "grab", "flick", "stretch-start"]);
export const extraKinds = Object.freeze(["wake", "sleep", "pinch-start", "tap", "grab", "let-go", "flick", "twist", "stretch-start", "palm-start"]);
export const fixedSetMadeWith = "node hub/hands-eval.js --fixed-set > hub/hands-fixed-set.js";
const steady = { clean: true, fps: 15, noise: 0.5, distance: 1.5, odd: false, edge: false, alone: true, flat: false };
const life = { clean: true, fps: 12, noise: 0.5, distance: 1.9, odd: false, edge: false, flat: false, lengthMs: 7000 };
const awake = { clean: true, fps: 12, noise: 1, distance: 1.9, odd: false, edge: false, flat: false, lengthMs: 14000 };
/** @type {{ name: string, ask: import("./hands-sim.js").RecordingAsk }[]} */
export const fixedClips = [
  { name: "wake, aim about, drop", ask: { ...steady, seed: 1, kind: "deliberate", handed: "right", moves: ["aim", "aim"] } },
  { name: "two taps", ask: { ...steady, seed: 12, kind: "deliberate", handed: "right", moves: ["tap", "tap"] } },
  { name: "a pinch held", ask: { ...steady, seed: 23, kind: "deliberate", handed: "right", moves: ["pinch-hold"] } },
  { name: "a twist", ask: { ...steady, seed: 34, kind: "deliberate", handed: "right", moves: ["twist"] } },
  { name: "grab, carry, put down", ask: { ...steady, seed: 45, kind: "deliberate", handed: "right", moves: ["grab-drop"] } },
  { name: "grab and throw", ask: { ...steady, seed: 56, kind: "deliberate", handed: "right", moves: ["grab-throw"] } },
  { name: "two flicks", ask: { ...steady, seed: 69, kind: "deliberate", handed: "right", moves: ["flick", "flick"] } },
  { name: "a two-handed stretch", ask: { ...steady, seed: 78, kind: "deliberate", handed: "right", moves: ["stretch"] } },
  { name: "an open palm", ask: { ...steady, seed: 89, kind: "deliberate", handed: "right", moves: ["palm"] } },
  { name: "a drag with the hand hidden for a moment", ask: { ...steady, seed: 100, kind: "deliberate", handed: "right", moves: ["covered-drag"] } },
  { name: "a sensor with no depth", ask: { ...steady, seed: 111, kind: "deliberate", handed: "right", flat: true, moves: ["tap", "grab-drop"] } },
  { name: "left-handed, noisier, 30 a second", ask: { ...steady, seed: 122, kind: "deliberate", handed: "left", fps: 30, noise: 1, moves: ["tap", "grab-throw"] } },
  { name: "ordinary life: drinking", ask: { ...life, seed: 133, kind: "life", handed: "right", activity: "drinking" } },
  { name: "ordinary life: typing", ask: { ...life, seed: 144, kind: "life", handed: "right", activity: "typing" } },
  { name: "ordinary life: talking", ask: { ...life, seed: 156, kind: "life", handed: "right", activity: "talking" } },
  { name: "ordinary life: waving", ask: { ...life, seed: 166, kind: "life", handed: "right", activity: "waving" } },
  { name: "ordinary life: phone", ask: { ...life, seed: 177, kind: "life", handed: "right", activity: "phone" } },
  { name: "ordinary life: passer-by", ask: { ...life, seed: 188, kind: "life", handed: "right", activity: "passer-by", lengthMs: 14000 } },
  { name: "ordinary life: clapping", ask: { ...life, seed: 199, kind: "life", handed: "right", activity: "clapping" } },
  { name: "ordinary life: pointing", ask: { ...life, seed: 212, kind: "life", handed: "right", activity: "pointing" } },
  { name: "awake: someone else joins and grabs, waves and pinches", ask: { ...awake, seed: 222, kind: "life", handed: "right", activity: "second-person" } },
  { name: "awake: someone closer crosses in front with a fist", ask: { ...awake, seed: 233, kind: "life", handed: "right", activity: "second-person-closer" } },
  { name: "awake: someone else's hand passes close to his", ask: { ...awake, seed: 244, kind: "life", handed: "right", activity: "second-person-near" } },
  { name: "awake: then he scratches his head", ask: { ...awake, seed: 255, kind: "life", handed: "right", activity: "awake-scratch" } },
  { name: "awake: then he picks up a cup and drinks", ask: { ...awake, seed: 266, kind: "life", handed: "right", activity: "awake-cup" } },
];
export const sweeps = Object.freeze({ fps: Object.freeze([8, 10, 12, 15, 30, 60]), noise: Object.freeze([0.5, 1, 1.5, 2, 3, 4, 6]), quick: Object.freeze([0, 150, 300, 500]) });
export const quickRates = Object.freeze([10, 15, 30]);
export const quickSweepMoves = Object.freeze(["reach-tap", "reach-grab", "reach-tap", "reach-grab"]);
export const quickKinds = Object.freeze(["pinch-start", "tap", "grab", "let-go"]);
export const quickSeedMix = 0x9e3779b9;
export const sweepKinds = Object.freeze(["wake", "pinch-start", "tap", "grab", "let-go", "flick", "twist", "stretch-start", "palm-start"]);
export const earlyMs = 250;
export const lateMs = 1000;
export const wakeLateMs = 2000;
export const sleepLateMs = 2500;
export const aimWithin = 40;
export const throwWithin = 35;

/**
 * @param {boolean} [withOld]
 * @returns {Tally}
 */
export function emptyTally(withOld = true) {
  return { recordings: 0, frames: 0, sessions: 0, sessionsNormal: 0, kinds: {}, extras: {}, extrasNormal: {}, life: {}, conds: {}, checks: {}, quick: {}, misses: [], old: withOld ? emptyTally(false) : null };
}

/**
 * @param {Meant} one
 * @returns {string}
 */
export function quickBucket(one) {
  if (one.coast === true) return `${one.kind}, still coasting onto the spot`;
  const from = Math.floor((one.after ?? 0) / 100) * 100;
  return `${one.kind}, ${from} to ${from + 100} ms after arriving`;
}

/**
 * @param {Recording} recording
 * @returns {boolean}
 */
export function isNormal(recording) {
  return recording.sensor.fps === 30 && !recording.sensor.grey && recording.sensor.noise <= 1 && !recording.sensor.lowSure && Math.abs(recording.scene.turned) <= 15 && Math.abs(recording.scene.raised) <= 15 && recording.scene.away >= 1 && recording.scene.away <= 2.4 && !recording.scene.edge;
}

/**
 * @param {Recording} recording
 * @returns {string[]}
 */
export function conditionsOf(recording) {
  const { sensor, scene } = recording;
  return [
    `frames a second: ${sensor.fps}`,
    `noise: ${sensor.noise <= 0.5 ? "half the real level" : sensor.noise <= 1 ? "the real level" : sensor.noise <= 2 ? "twice" : "three times"}`,
    `camera: ${sensor.grey ? "grey (sides from the palm)" : "colour"}`,
    `depth: ${sensor.flat ? "none (2D)" : "yes"}`,
    `hand: ${scene.away < 1 ? "big and close" : scene.away <= 2.4 ? "middling" : "small and far"}`,
    `angle: ${Math.abs(scene.turned) > 15 || Math.abs(scene.raised) > 15 ? "odd" : "straight on"}`,
    `sure: ${sensor.lowSure ? "low" : "usual"}`,
    `handed: ${recording.handed}`,
    `view: ${scene.edge ? "hand at the picture's edge" : "hand well inside"}`,
  ];
}

/**
 * @param {Tally} tally
 * @param {string} kind
 * @returns {KindTally}
 */
function kindOf(tally, kind) {
  tally.kinds[kind] ??= { n: 0, caught: 0, late: [], nNormal: 0, caughtNormal: 0, lateNormal: [] };
  return tally.kinds[kind];
}

/**
 * @param {Tally} tally
 * @param {string} name
 * @param {boolean} ok
 */
function check(tally, name, ok) {
  tick(tally.checks, name, ok);
}

/**
 * @param {Record<string, CheckTally>} book
 * @param {string} name
 * @param {boolean} ok
 */
function tick(book, name, ok) {
  book[name] ??= { n: 0, ok: 0 };
  book[name].n += 1;
  if (ok) book[name].ok += 1;
}

/**
 * @param {number} ax
 * @param {number} ay
 * @param {number} bx
 * @param {number} by
 * @returns {number}
 */
function degreesApart(ax, ay, bx, by) {
  const long = Math.hypot(ax, ay) * Math.hypot(bx, by);
  if (!(long > 0)) return 180;
  return (Math.acos(Math.min(1, Math.max(-1, (ax * bx + ay * by) / long))) * 180) / Math.PI;
}

/**
 * @param {Recording} recording
 * @param {Tally} tally
 * @param {Partial<HandTuning>} [tuning]
 * @param {number} [seed]
 * @param {number} [missesMost]
 * @returns {HandEvent[]}
 */
export function scoreRecording(recording, tally, tuning, seed = 0, missesMost = 0) {
  const engine = createHandEngine(tuning);
  /** @type {HandEvent[]} */
  const events = [];
  /** @type {number[]} */
  const aimT = [];
  /** @type {number[]} */
  const aimX = [];
  /** @type {number[]} */
  const aimY = [];
  let awakeMs = 0;
  let last = Number.NaN;
  let awake = false;
  for (const frame of recording.frames) {
    if (awake && !Number.isNaN(last)) awakeMs += frame.t - last;
    last = frame.t;
    for (const event of engine.push(frame)) {
      if (event.kind === "aim") {
        aimT.push(event.t);
        aimX.push(event.x);
        aimY.push(event.y);
      } else events.push(event);
      if (event.kind === "wake") awake = true;
      if (event.kind === "sleep") awake = false;
    }
  }
  tally.recordings += 1;
  tally.frames += recording.frames.length;
  const conds = conditionsOf(recording);
  for (const cond of conds) tally.conds[cond] ??= { n: 0, caught: 0, ms: 0, wakes: 0, moves: 0 };
  if (!recording.deliberate) {
    const life = (tally.life[recording.activity] ??= { ms: 0, wakes: 0, moves: 0, awakeMs: 0, runs: 0, moved: 0, throws: 0 });
    let wakes = 0;
    let moves = 0;
    for (const event of events) {
      if (event.kind === "wake") wakes += 1;
      if (doingKinds.includes(event.kind)) moves += 1;
      if (event.kind === "let-go" && Math.hypot(event.vx, event.vy) > 0) life.throws += 1;
    }
    wakes = Math.max(0, wakes - recording.meant.filter((one) => one.kind === "wake").length);
    life.ms += recording.lengthMs;
    life.wakes += wakes;
    life.moves += moves;
    life.awakeMs += awakeMs;
    life.runs += 1;
    if (moves > 0) life.moved += 1;
    for (const cond of awakeActivities.includes(recording.activity) ? [] : conds) {
      tally.conds[cond].ms += recording.lengthMs;
      tally.conds[cond].wakes += wakes;
      tally.conds[cond].moves += moves;
    }
    if ((wakes > 0 || moves > 0) && tally.misses.length < missesMost) tally.misses.push({ seed, at: Math.round(events[0]?.t ?? 0), what: `${recording.activity}: ${wakes} wakes, ${moves} moves` });
    return events;
  }
  const normal = isNormal(recording);
  tally.sessions += 1;
  if (normal) tally.sessionsNormal += 1;
  const used = new Set();
  /**
   * @param {string} kind
   * @param {number} from
   * @param {number} to
   * @returns {HandEvent | null}
   */
  const take = (kind, from, to) => {
    for (const event of events) {
      if (event.kind !== kind || used.has(event) || event.t < from) continue;
      if (event.t > to) return null;
      used.add(event);
      return event;
    }
    return null;
  };
  /**
   * @param {number} t
   * @returns {[number, number]}
   */
  const aimed = (t) => {
    let x = 0;
    let y = 0;
    for (let n = 0; n < aimT.length && aimT[n] <= t; n += 1) {
      x = aimX[n];
      y = aimY[n];
    }
    return [x, y];
  };
  /**
   * @param {Meant} one
   * @param {boolean} caught
   * @param {number} late
   */
  const mark = (one, caught, late) => {
    const kind = kindOf(tally, one.kind);
    kind.n += 1;
    if (normal) kind.nNormal += 1;
    if (caught) {
      kind.caught += 1;
      kind.late.push(late);
      if (normal) {
        kind.caughtNormal += 1;
        kind.lateNormal.push(late);
      }
    } else if (tally.misses.length < missesMost) tally.misses.push({ seed, at: Math.round(one.t), what: `missed ${one.kind}` });
    if (one.after !== undefined || one.coast === true) tick(tally.quick, quickBucket(one), caught);
    if (one.kind !== "aim") {
      for (const cond of conds) {
        tally.conds[cond].n += 1;
        if (caught) tally.conds[cond].caught += 1;
      }
    }
  };
  const meant = [...recording.meant].sort((a, b) => a.t - b.t);
  for (let at = 0; at < meant.length; at += 1) {
    const one = meant[at];
    if (one.kind === "aim") {
      const [x0, y0] = aimed(one.t - 30);
      const [x1, y1] = aimed((one.t1 ?? one.t) + 200);
      const dx = one.dx ?? 0;
      const dy = one.dy ?? 0;
      if ((Math.abs(x0) > 0.9 && x0 * dx > 0) || (Math.abs(y0) > 0.9 && y0 * dy > 0)) continue;
      mark(one, degreesApart(x1 - x0, y1 - y0, dx, dy) <= aimWithin, 0);
    } else if (one.kind === "cover") {
      let broke = false;
      for (const event of events) if ((event.kind === "let-go" || event.kind === "sleep") && event.t >= one.t && event.t <= (one.t1 ?? one.t) + 200) broke = true;
      check(tally, "a hand hidden mid-drag keeps its grab", !broke);
      if (broke && tally.misses.length < missesMost) tally.misses.push({ seed, at: Math.round(one.t), what: "let go while covered" });
    } else if (one.kind === "twist") {
      let end = one.t + 3000;
      for (let next = at + 1; next < meant.length; next += 1) {
        if (meant[next].kind === "pinch-end") {
          end = meant[next].t + 300;
          break;
        }
      }
      let sum = 0;
      let first = Number.NaN;
      for (const event of events) {
        if (event.kind !== "twist" || used.has(event) || event.t < one.t - 100 || event.t > end) continue;
        used.add(event);
        sum += event.turns;
        if (Number.isNaN(first)) first = event.t;
      }
      const want = one.turns ?? 0;
      const caught = !Number.isNaN(first) && sum * want > 0;
      mark(one, caught, first - one.t);
      if (caught) check(tally, "a twist's size is within half of what he turned", Math.abs(sum) >= 0.5 * Math.abs(want) && Math.abs(sum) <= 1.5 * Math.abs(want));
    } else {
      const most = one.kind === "wake" ? wakeLateMs : one.kind === "sleep" ? sleepLateMs : one.kind === "palm-start" ? lateMs + 600 : lateMs;
      const event = take(one.kind, one.t - earlyMs, one.t + most);
      mark(one, event !== null, event === null ? 0 : event.t - one.t);
      if (event === null) continue;
      if (event.kind === "let-go") {
        if (one.thrown) check(tally, "a throw goes the way he threw it", degreesApart(event.vx, event.vy, one.dx ?? 0, one.dy ?? 0) <= throwWithin && Math.hypot(event.vx, event.vy) >= 0.5);
        else check(tally, "a put-down isn't a throw", Math.hypot(event.vx, event.vy) <= 1);
      }
      if (event.kind === "pinch-end" && one.tap === false) {
        let tapped = false;
        for (const other of events) if (other.kind === "tap" && other.t === event.t) tapped = true;
        check(tally, "a long or travelling pinch isn't a tap", !tapped);
      }
      if (event.kind === "stretch-end") {
        /** @type {HandEvent | null} */
        let final = null;
        for (const other of events) if (other.kind === "stretch" && other.t <= event.t && other.t >= one.t - 4000) final = other;
        const zoom = final !== null && final.kind === "stretch" ? final.zoom : 1;
        const turn = final !== null && final.kind === "stretch" ? final.turn : 0;
        check(tally, "a stretch's zoom is within a quarter of what he did", zoom / (one.zoom ?? 1) >= 0.75 && zoom / (one.zoom ?? 1) <= 1.25);
        check(tally, "a stretch's turn is within a twentieth of a turn", Math.abs(turn - (one.turn ?? 0)) <= 0.05);
      }
    }
  }
  /** @type {Set<number>} */
  const twisted = new Set();
  for (const event of events) {
    if (used.has(event) || !extraKinds.includes(event.kind)) continue;
    if (event.kind === "twist") {
      const slot = Math.floor(event.t / 1500);
      if (twisted.has(slot)) continue;
      twisted.add(slot);
    }
    tally.extras[event.kind] = (tally.extras[event.kind] ?? 0) + 1;
    if (normal) tally.extrasNormal[event.kind] = (tally.extrasNormal[event.kind] ?? 0) + 1;
    if (tally.misses.length < missesMost) tally.misses.push({ seed, at: Math.round(event.t), what: `extra ${event.kind}` });
  }
  return events;
}

/**
 * @param {number} seed
 * @param {number} index
 * @returns {import("./hands-sim.js").RecordingAsk}
 */
export function askFor(seed, index) {
  const own = (Math.imul(seed, 2654435761) + Math.imul(index + 1, 40503)) >>> 0;
  if (index % 2 === 0) return { seed: own, kind: "deliberate" };
  const all = [...lifeActivities, ...awakeActivities];
  return { seed: own, kind: "life", activity: all[((index - 1) / 2) % all.length] };
}

/**
 * @param {number} seed
 * @param {number} index
 * @returns {import("./hands-sim.js").RecordingAsk | null}
 */
export function quickAskFor(seed, index) {
  if (index % 2 !== 0) return null;
  const own = ((Math.imul(seed, 2654435761) + Math.imul(index + 1, 40503)) ^ quickSeedMix) >>> 0;
  return { seed: own, kind: "deliberate", quick: true };
}

/**
 * @param {number} seed
 * @param {number} index
 * @param {"fps" | "noise" | "quick"} what
 * @param {number} value
 * @param {number} [fps]
 * @returns {import("./hands-sim.js").RecordingAsk}
 */
export function sweepAsk(seed, index, what, value, fps = 30) {
  const own = (Math.imul(seed, 2654435761) + Math.imul(index + 1, 40503)) >>> 0;
  const usual = { seed: own, kind: /** @type {"deliberate"} */ ("deliberate"), fps: 30, noise: 1, distance: [1.1, 1.5, 1.9, 2.3][index % 4], odd: false, edge: false, lowSure: false, grey: false };
  if (what === "quick") return { ...usual, fps, quick: true, quickMs: value, moves: [...quickSweepMoves] };
  return what === "fps" ? { ...usual, fps: value } : { ...usual, noise: value };
}

/**
 * @param {EvalAsk} ask
 * @returns {Tally}
 */
export function evaluate(ask) {
  const tally = emptyTally();
  const step = ask.step ?? 1;
  for (let index = ask.from ?? 0; index < ask.count; index += step) {
    const made = ask.sweep === undefined ? askFor(ask.seed, index) : sweepAsk(ask.seed, index, ask.sweep.what, ask.sweep.value, ask.sweep.fps);
    const quick = ask.sweep === undefined ? quickAskFor(ask.seed, index) : null;
    for (const one of quick === null ? [made] : [made, quick]) {
      const own = emptyTally(false);
      scoreRecording(makeRecording(one), own, ask.tuning, one.seed, ask.misses ?? 0);
      mergeTally(tally, own);
      if (tally.old !== null && one.quick !== true) mergeTally(tally.old, own);
    }
  }
  if (tally.old !== null) tally.old.misses = [];
  return tally;
}

/**
 * @param {Tally} into
 * @param {Tally} from
 */
export function mergeTally(into, from) {
  into.recordings += from.recordings;
  into.frames += from.frames;
  into.sessions += from.sessions;
  into.sessionsNormal += from.sessionsNormal;
  into.misses.push(...from.misses);
  for (const [kind, one] of Object.entries(from.kinds)) {
    const mine = kindOf(into, kind);
    mine.n += one.n;
    mine.caught += one.caught;
    mine.nNormal += one.nNormal;
    mine.caughtNormal += one.caughtNormal;
    for (const late of one.late) mine.late.push(late);
    for (const late of one.lateNormal) mine.lateNormal.push(late);
  }
  for (const [kind, n] of Object.entries(from.extras)) into.extras[kind] = (into.extras[kind] ?? 0) + n;
  for (const [kind, n] of Object.entries(from.extrasNormal)) into.extrasNormal[kind] = (into.extrasNormal[kind] ?? 0) + n;
  for (const [name, one] of Object.entries(from.life)) {
    const mine = (into.life[name] ??= { ms: 0, wakes: 0, moves: 0, awakeMs: 0, runs: 0, moved: 0, throws: 0 });
    mine.runs += one.runs;
    mine.moved += one.moved;
    mine.throws += one.throws;
    mine.ms += one.ms;
    mine.wakes += one.wakes;
    mine.moves += one.moves;
    mine.awakeMs += one.awakeMs;
  }
  for (const [name, one] of Object.entries(from.conds)) {
    const mine = (into.conds[name] ??= { n: 0, caught: 0, ms: 0, wakes: 0, moves: 0 });
    mine.n += one.n;
    mine.caught += one.caught;
    mine.ms += one.ms;
    mine.wakes += one.wakes;
    mine.moves += one.moves;
  }
  for (const [name, one] of Object.entries(from.checks)) {
    const mine = (into.checks[name] ??= { n: 0, ok: 0 });
    mine.n += one.n;
    mine.ok += one.ok;
  }
  for (const [name, one] of Object.entries(from.quick)) {
    const mine = (into.quick[name] ??= { n: 0, ok: 0 });
    mine.n += one.n;
    mine.ok += one.ok;
  }
  if (into.old !== null && from.old !== null) mergeTally(into.old, from.old);
}

/**
 * @param {number[]} list
 * @param {number} share
 * @returns {number}
 */
export function percentile(list, share) {
  if (list.length === 0) return 0;
  const sorted = [...list].sort((a, b) => a - b);
  return Math.round(sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))]);
}

/**
 * @param {number} part
 * @param {number} whole
 * @returns {number}
 */
function percent(part, whole) {
  return whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0;
}

/**
 * @param {number} count
 * @param {number} ms
 * @returns {number}
 */
function anHour(count, ms) {
  return ms > 0 ? Math.round((count / (ms / 3_600_000)) * 100) / 100 : 0;
}

/**
 * @param {Tally} tally
 */
export function summarise(tally) {
  /** @type {Record<string, { meant: number, caught: number, lateMedianMs: number, late95Ms: number, meantNormal: number, caughtNormal: number, lateMedianNormalMs: number, late95NormalMs: number, extras: number, extrasNormal: number }>} */
  const moves = {};
  for (const kind of moveKinds) {
    const one = tally.kinds[kind];
    if (one === undefined) continue;
    moves[kind] = { meant: one.n, caught: percent(one.caught, one.n), lateMedianMs: percentile(one.late, 0.5), late95Ms: percentile(one.late, 0.95), meantNormal: one.nNormal, caughtNormal: percent(one.caughtNormal, one.nNormal), lateMedianNormalMs: percentile(one.lateNormal, 0.5), late95NormalMs: percentile(one.lateNormal, 0.95), extras: tally.extras[kind] ?? 0, extrasNormal: tally.extrasNormal[kind] ?? 0 };
  }
  /** @type {Record<string, { hours: number, falseWakesAnHour: number, falseMovesAnHour: number, awakeShare: number }>} */
  const life = {};
  /** @type {Record<string, { runs: number, moved: number, movesAnHour: number, throws: number, hours: number }>} */
  const awake = {};
  const all = { ms: 0, wakes: 0, moves: 0, awakeMs: 0 };
  for (const [name, one] of Object.entries(tally.life)) {
    if (awakeActivities.includes(name)) {
      awake[name] = { runs: one.runs, moved: percent(one.moved, one.runs), movesAnHour: anHour(one.moves, one.ms), throws: one.throws, hours: Math.round((one.ms / 3_600_000) * 100) / 100 };
      continue;
    }
    life[name] = { hours: Math.round((one.ms / 3_600_000) * 100) / 100, falseWakesAnHour: anHour(one.wakes, one.ms), falseMovesAnHour: anHour(one.moves, one.ms), awakeShare: percent(one.awakeMs, one.ms) };
    all.ms += one.ms;
    all.wakes += one.wakes;
    all.moves += one.moves;
    all.awakeMs += one.awakeMs;
  }
  /** @type {Record<string, { meant: number, caught: number, lifeHours: number, falseWakesAnHour: number, falseMovesAnHour: number }>} */
  const conditions = {};
  for (const name of Object.keys(tally.conds).sort()) {
    const one = tally.conds[name];
    conditions[name] = { meant: one.n, caught: percent(one.caught, one.n), lifeHours: Math.round((one.ms / 3_600_000) * 100) / 100, falseWakesAnHour: anHour(one.wakes, one.ms), falseMovesAnHour: anHour(one.moves, one.ms) };
  }
  /** @type {Record<string, { tried: number, right: number }>} */
  const checks = {};
  for (const [name, one] of Object.entries(tally.checks)) checks[name] = { tried: one.n, right: percent(one.ok, one.n) };
  /** @type {Record<string, { meant: number, caught: number }>} */
  const quick = {};
  for (const name of Object.keys(tally.quick).sort()) quick[name] = { meant: tally.quick[name].n, caught: percent(tally.quick[name].ok, tally.quick[name].n) };
  let extras = 0;
  for (const n of Object.values(tally.extras)) extras += n;
  let extrasNormal = 0;
  for (const n of Object.values(tally.extrasNormal)) extrasNormal += n;
  return {
    recordings: tally.recordings,
    frames: tally.frames,
    sessions: tally.sessions,
    sessionsNormal: tally.sessionsNormal,
    extrasASession: tally.sessions > 0 ? Math.round((extras / tally.sessions) * 1000) / 1000 : 0,
    extrasASessionNormal: tally.sessionsNormal > 0 ? Math.round((extrasNormal / tally.sessionsNormal) * 1000) / 1000 : 0,
    moves,
    checks,
    quick,
    life,
    awake,
    lifeAll: { hours: Math.round((all.ms / 3_600_000) * 100) / 100, falseWakesAnHour: anHour(all.wakes, all.ms), falseMovesAnHour: anHour(all.moves, all.ms), awakeShare: percent(all.awakeMs, all.ms) },
    conditions,
  };
}

/**
 * @param {(string | number)[][]} rows
 * @returns {string}
 */
function table(rows) {
  const wide = rows[0].map((_, at) => Math.max(...rows.map((row) => String(row[at]).length)));
  return rows.map((row) => row.map((cell, at) => (at === 0 ? String(cell).padEnd(wide[at]) : String(cell).padStart(wide[at]))).join("  ")).join("\n");
}

/**
 * @param {Tally} tally
 * @returns {string}
 */
export function report(tally) {
  const sum = summarise(tally);
  /** @type {(string | number)[][]} */
  const moves = [["move", "meant", "caught %", "late median ms", "late 95% ms", "extras", "| usual: meant", "caught %", "late median ms", "late 95% ms", "extras"]];
  for (const [kind, one] of Object.entries(sum.moves)) moves.push([kind, one.meant, one.caught, one.lateMedianMs, one.late95Ms, one.extras, `| ${one.meantNormal}`, one.caughtNormal, one.lateMedianNormalMs, one.late95NormalMs, one.extrasNormal]);
  /** @type {(string | number)[][]} */
  const checks = [["check", "tried", "right %"]];
  for (const [name, one] of Object.entries(sum.checks)) checks.push([name, one.tried, one.right]);
  /** @type {(string | number)[][]} */
  const quick = [["a close made soon after the hand arrives", "meant", "caught %"]];
  for (const [name, one] of Object.entries(sum.quick)) quick.push([name, one.meant, one.caught]);
  const old = tally.old === null || tally.old.sessions === 0 ? null : summarise(tally.old);
  /** @type {(string | number)[][]} */
  const oldMoves = [["the old mix alone", "meant", "caught %", "| usual: meant", "caught %"]];
  if (old !== null) for (const [kind, one] of Object.entries(old.moves)) oldMoves.push([kind, one.meant, one.caught, `| ${one.meantNormal}`, one.caughtNormal]);
  /** @type {(string | number)[][]} */
  const life = [["ordinary life", "hours", "false wakes an hour", "false moves an hour", "awake %"]];
  for (const [name, one] of Object.entries(sum.life)) life.push([name, one.hours, one.falseWakesAnHour, one.falseMovesAnHour, one.awakeShare]);
  life.push(["all of it", sum.lifeAll.hours, sum.lifeAll.falseWakesAnHour, sum.lifeAll.falseMovesAnHour, sum.lifeAll.awakeShare]);
  /** @type {(string | number)[][]} */
  const awake = [["awake, then living", "runs", "with a move nobody meant %", "unmeant moves an hour", "throws"]];
  for (const [name, one] of Object.entries(sum.awake)) awake.push([name, one.runs, one.moved, one.movesAnHour, one.throws]);
  /** @type {(string | number)[][]} */
  const conditions = [["sensor", "moves meant", "caught %", "life hours", "false wakes an hour", "false moves an hour"]];
  for (const [name, one] of Object.entries(sum.conditions)) conditions.push([name, one.meant, one.caught, one.lifeHours, one.falseWakesAnHour, one.falseMovesAnHour]);
  return [
    `${sum.recordings} recordings, ${sum.frames} frames: ${sum.sessions} sessions on purpose (${sum.sessionsNormal} in usual conditions: 30 a second, a colour camera, noise at most the real level, straight on, 1 to 2.4 m, hand well inside the picture) and ${sum.lifeAll.hours} hours of ordinary life`,
    `extras a session: ${sum.extrasASession} (usual conditions: ${sum.extrasASessionNormal})`,
    "",
    table(moves),
    "",
    ...(quick.length > 1 ? [table(quick), ""] : []),
    ...(old !== null ? [`the old mix alone, without the quick sessions: ${old.sessions} sessions (${old.sessionsNormal} usual), extras a session ${old.extrasASession} (usual: ${old.extrasASessionNormal})`, table(oldMoves), ""] : []),
    table(checks),
    "",
    table(life),
    "",
    ...(awake.length > 1 ? [table(awake), ""] : []),
    table(conditions),
  ].join("\n");
}

/**
 * @param {"fps" | "noise"} what
 * @param {{ value: number, tally: Tally }[]} rows
 * @returns {string}
 */
export function sweepReport(what, rows) {
  /** @type {(string | number)[][]} */
  const lines = [[what === "fps" ? "frames a second" : "noise (x the real level)", "sessions", ...sweepKinds, "throw right %", "extras a session"]];
  for (const row of rows) {
    const sum = summarise(row.tally);
    lines.push([row.value, sum.sessions, ...sweepKinds.map((kind) => sum.moves[kind]?.caught ?? 0), sum.checks["a throw goes the way he threw it"]?.right ?? 0, sum.extrasASession]);
  }
  return table(lines);
}

/**
 * @param {{ fps: number, ms: number, tally: Tally }[]} rows
 * @returns {string}
 */
export function quickReport(rows) {
  /** @type {(string | number)[][]} */
  const lines = [["frames a second", "closed after arriving, ms", "sessions", ...quickKinds, "extras a session"]];
  for (const row of rows) {
    const sum = summarise(row.tally);
    lines.push([row.fps, row.ms, sum.sessions, ...quickKinds.map((kind) => sum.moves[kind]?.caught ?? 0), sum.extrasASession]);
  }
  return table(lines);
}

/**
 * @param {EvalAsk} ask
 * @param {number} workers
 * @returns {Promise<Tally>}
 */
export async function evaluateAcross(ask, workers) {
  const total = emptyTally();
  if (workers <= 1) {
    mergeTally(total, evaluate(ask));
    return total;
  }
  /** @type {Promise<Tally>[]} */
  const jobs = [];
  for (let n = 0; n < workers; n += 1) {
    jobs.push(
      new Promise((resolve, reject) => {
        const worker = new Worker(new URL(import.meta.url), { workerData: { handsEval: { ...ask, from: n, step: workers } } });
        worker.once("message", resolve);
        worker.once("error", reject);
      }),
    );
  }
  for (const tally of await Promise.all(jobs)) mergeTally(total, tally);
  return total;
}

/**
 * @returns {string}
 */
export function fixedSetModule() {
  const lines = [
    "// @ts-check",
    "",
    'import { unpackHandFrame } from "./hands-format.js";',
    "",
    "/**",
    ' * @typedef {import("./hands-format.js").HandFrame} HandFrame',
    " * @typedef {{ name: string, aspect: number, meant: [string, number][], frames: string[] }} FixedClip",
    " */",
    "",
    `export const fixedSetMadeWith = ${JSON.stringify(fixedSetMadeWith)};`,
    'export const fixedSource = "fixed";',
    "",
    "/**",
    " * @param {FixedClip} clip",
    " * @returns {HandFrame[]}",
    " */",
    "export function fixedFrames(clip) {",
    "  /** @type {HandFrame[]} */",
    "  const frames = [];",
    "  for (const text of clip.frames) {",
    "    const frame = unpackHandFrame(text, fixedSource, clip.aspect);",
    '    if ("refused" in frame) throw new Error(`${clip.name}: ${frame.refused}`);',
    "    frames.push(frame);",
    "  }",
    "  return frames;",
    "}",
    "",
    "/** @type {FixedClip[]} */",
    "export const fixedSet = [",
  ];
  for (const clip of fixedClips) {
    const recording = makeRecording(clip.ask);
    lines.push("  {");
    lines.push(`    name: ${JSON.stringify(clip.name)},`);
    lines.push(`    aspect: ${recording.scene.aspect},`);
    lines.push(`    meant: ${JSON.stringify(recording.meant.map((one) => [one.kind, Math.round(one.t)]))},`);
    lines.push("    frames: [");
    for (const frame of recording.frames) lines.push(`      ${JSON.stringify(packHandFrame(frame))},`);
    lines.push("    ],");
    lines.push("  },");
  }
  lines.push("];");
  return lines.join("\n");
}

/**
 * @param {string[]} args
 * @param {string} name
 * @param {number} fallback
 * @returns {number}
 */
function numberArg(args, name, fallback) {
  const at = args.indexOf(name);
  const value = at >= 0 ? Number(args[at + 1]) : Number.NaN;
  return Number.isFinite(value) ? value : fallback;
}

if (!isMainThread && workerData?.handsEval !== undefined) {
  parentPort?.postMessage(evaluate(workerData.handsEval));
} else if (isMainThread && process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  if (args.includes("--fixed-set")) {
    console.log(fixedSetModule());
    process.exit(0);
  }
  const ask = { count: numberArg(args, "--count", 2000), seed: numberArg(args, "--seed", 1), misses: numberArg(args, "--misses", 0) };
  const workers = Math.min(numberArg(args, "--workers", cpus().length), 8);
  const swept = args.indexOf("--sweep");
  if (swept >= 0 && args[swept + 1] === "quick") {
    /** @type {{ fps: number, ms: number, tally: Tally }[]} */
    const rows = [];
    for (const fps of quickRates) for (const ms of sweeps.quick) rows.push({ fps, ms, tally: await evaluateAcross({ ...ask, sweep: { what: "quick", value: ms, fps } }, workers) });
    console.log(quickReport(rows));
    process.exit(0);
  }
  if (swept >= 0) {
    const what = args[swept + 1] === "noise" ? "noise" : "fps";
    /** @type {{ value: number, tally: Tally }[]} */
    const rows = [];
    for (const value of sweeps[what]) rows.push({ value, tally: await evaluateAcross({ ...ask, sweep: { what, value } }, workers) });
    console.log(sweepReport(what, rows));
    process.exit(0);
  }
  const tally = await evaluateAcross(ask, workers);
  if (args.includes("--json")) console.log(JSON.stringify(summarise(tally), null, 2));
  else {
    console.log(report(tally));
    for (const miss of tally.misses.slice(0, ask.misses)) console.log(`seed ${miss.seed} at ${miss.at} ms: ${miss.what}`);
  }
}
