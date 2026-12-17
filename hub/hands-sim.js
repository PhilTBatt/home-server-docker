// @ts-check

/**
 * @typedef {import("./hands-format.js").Hand} Hand
 * @typedef {import("./hands-format.js").HandFrame} HandFrame
 * @typedef {import("./hands-format.js").HandPoint} HandPoint
 * @typedef {{ next: () => number, range: (low: number, high: number) => number, int: (low: number, high: number) => number, chance: (share: number) => boolean, bell: () => number, pick: <T>(list: readonly T[]) => T, sign: () => number, fork: () => Random }} Random
 * @typedef {{ t0: number, t1: number, from: Float64Array, to: Float64Array, over: number, warp: number }} Stretch
 * @typedef {{ to: (target: ArrayLike<number>, ms: number, over?: number, warp?: number) => void, hold: (ms: number) => void, until: (t: number) => void, now: () => number, last: () => Float64Array, read: (t: number, out: Float64Array) => void }} Line
 * @typedef {{ rate: number, phase: number, x: number, y: number, z: number }} Shake
 * @typedef {{ wrist: Line, shape: Line, mirror: boolean, scale: number, person: number, hidden: [number, number][], shakes: Shake[], turnShake: Shake[], fingerShake: Shake[], blur: number }} Actor
 * @typedef {{ eye: [number, number, number], look: [number, number, number], focal: number, aspect: number, away: number, turned: number, raised: number, edge: boolean }} Scene
 * @typedef {{ fps: number, noise: number, flat: boolean, dropShare: number, missRate: number, flipShare: number, lowSure: boolean, timing: number, depthGain: number, source: string, grey: boolean, stampMs: number }} Sensor
 * @typedef {{ kind: string, t: number, t1?: number, dx?: number, dy?: number, turns?: number, zoom?: number, turn?: number, thrown?: boolean, tap?: boolean, after?: number, coast?: boolean }} Meant
 * @typedef {{ actors: Actor[], meant: Meant[], lengthMs: number, activity: string, deliberate: boolean }} Performance
 * @typedef {{ frames: HandFrame[], meant: Meant[], lengthMs: number, activity: string, deliberate: boolean, quick: boolean, scene: Scene, sensor: Sensor, handed: "left" | "right" }} Recording
 * @typedef {{ mixed?: boolean, ms?: number }} QuickAsk
 * @typedef {{ seed: number, kind?: "deliberate" | "life", activity?: string, moves?: string[], fps?: number, noise?: number, flat?: boolean, distance?: number, odd?: boolean, handed?: "left" | "right", clean?: boolean, edge?: boolean, lowSure?: boolean, alone?: boolean, lengthMs?: number, grey?: boolean, timing?: number, quick?: boolean, quickMs?: number }} RecordingAsk
 */

const DEG = Math.PI / 180;

export const handMetres = 0.095;
export const shapeSize = 20;
export const wristSize = 6;
export const deliberateMoves = Object.freeze(["aim", "tap", "pinch-hold", "twist", "grab-drop", "grab-throw", "flick", "stretch", "palm", "covered-drag"]);
export const extraMoves = Object.freeze(["stretch-apart"]);
export const quickMoves = Object.freeze(["reach-tap", "reach-grab", "coast-grab"]);
export const quickShare = 0.5;
export const quickMostMs = 300;
export const reachMs = Object.freeze([250, 450]);
export const coastSpeed = Object.freeze([0.15, 0.5]);
export const coastMs = Object.freeze([700, 1100]);
export const coastWarp = 0.5;
export const lifeActivities = Object.freeze(["drinking", "nose", "typing", "talking", "waving", "yawning", "rolling-over", "behind-head", "phone", "eating", "clapping", "passer-by", "hand-past-sensor", "chin", "pointing"]);
export const awakeActivities = Object.freeze(["second-person", "second-person-closer", "second-person-near", "awake-talking", "awake-stretch", "awake-scratch", "awake-cup"]);
export const frameRates = Object.freeze([10, 12, 15, 30, 60]);
export const noiseLevels = Object.freeze([0.5, 1, 2, 3]);
export const greyShare = 0.2;
export const seenSpanLeast = 0.04;
export const picturePx = 720;
export const shakePx = 0.5;
export const shakeOfHand = 0.004;
export const shakeMs = 110;
export const shakeHeld = 0.95;
export const depthShake = 1.3;
export const stampMs = 6;

const fingerBase = [
  [-0.0245, 0.092, 0],
  [-0.003, 0.095, 0],
  [0.016, 0.088, 0],
  [0.033, 0.078, 0],
];
const fingerBones = [
  [0.044, 0.025, 0.021],
  [0.048, 0.028, 0.022],
  [0.042, 0.024, 0.0195],
  [0.032, 0.018, 0.0165],
];
const thumbRoot = [-0.022, 0.022, 0.008];
const thumbBones = [0.042, 0.034, 0.028];
const thumbBend = [0.85, 0.1, 0.5];

/**
 * @param {number} seed
 * @returns {() => number}
 */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * @param {number} seed
 * @returns {Random}
 */
export function createRandom(seed) {
  const next = mulberry32(seed);
  /** @type {Random} */
  const random = {
    next,
    range: (low, high) => low + (high - low) * next(),
    int: (low, high) => low + Math.floor((high - low + 1) * next()),
    chance: (share) => next() < share,
    bell: () => (next() + next() + next() + next() - 2) * 1.7320508075688772,
    pick: (list) => list[Math.floor(next() * list.length)],
    sign: () => (next() < 0.5 ? -1 : 1),
    fork: () => createRandom(Math.floor(next() * 4294967296)),
  };
  return random;
}

/**
 * @param {number} u
 * @returns {number}
 */
export function smoothMove(u) {
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  return u * u * u * (10 - 15 * u + 6 * u * u);
}

/**
 * @param {ArrayLike<number>} start
 * @returns {Line}
 */
export function createLine(start) {
  /** @type {Stretch[]} */
  const parts = [];
  let now = 0;
  let last = Float64Array.from(start);
  let at = 0;
  return {
    to(target, ms, over = 0, warp = 1) {
      const to = Float64Array.from(target);
      const long = Math.max(1, ms);
      parts.push({ t0: now, t1: now + long, from: last, to, over, warp });
      now += long;
      last = to;
    },
    hold(ms) {
      if (ms > 0) now += ms;
    },
    until(t) {
      if (t > now) now = t;
    },
    now: () => now,
    last: () => last,
    read(t, out) {
      if (parts.length === 0) {
        out.set(last);
        return;
      }
      if (at >= parts.length || parts[at].t0 > t) at = 0;
      while (at + 1 < parts.length && parts[at + 1].t0 <= t) at += 1;
      const part = parts[at];
      if (t <= part.t0) {
        out.set(part.from);
        return;
      }
      if (t >= part.t1) {
        out.set(part.to);
        return;
      }
      const u = (t - part.t0) / (part.t1 - part.t0);
      const s = smoothMove(part.warp === 1 ? u : u ** part.warp);
      const share = s + part.over * Math.sin(Math.PI * u * u * u);
      for (let n = 0; n < out.length; n += 1) out[n] = part.from[n] + (part.to[n] - part.from[n]) * share;
    },
  };
}

/**
 * @param {number[][]} fingers
 * @param {number[]} spread
 * @param {number[]} thumb
 * @returns {Float64Array}
 */
function shapeFrom(fingers, spread, thumb) {
  const shape = new Float64Array(shapeSize);
  for (let finger = 0; finger < 4; finger += 1) {
    shape[finger * 4] = fingers[finger][0] * DEG;
    shape[finger * 4 + 1] = fingers[finger][1] * DEG;
    shape[finger * 4 + 2] = fingers[finger][2] * DEG;
    shape[finger * 4 + 3] = spread[finger] * DEG;
  }
  for (let n = 0; n < 4; n += 1) shape[16 + n] = thumb[n] * DEG;
  return shape;
}

/**
 * @param {Float64Array} shape
 * @param {number} scale
 * @param {Float64Array} out
 */
export function handPoints(shape, scale, out) {
  out[0] = 0;
  out[1] = 0;
  out[2] = 0;
  const a = shape[16];
  const o = shape[17];
  const d0x = -Math.sin(a) * Math.cos(o);
  const d0y = Math.cos(a) * Math.cos(o);
  const d0z = Math.sin(o);
  const dot = thumbBend[0] * d0x + thumbBend[1] * d0y + thumbBend[2] * d0z;
  let bx = thumbBend[0] - dot * d0x;
  let by = thumbBend[1] - dot * d0y;
  let bz = thumbBend[2] - dot * d0z;
  const long = Math.hypot(bx, by, bz) || 1;
  bx /= long;
  by /= long;
  bz /= long;
  let px = thumbRoot[0] * scale;
  let py = thumbRoot[1] * scale;
  let pz = thumbRoot[2] * scale;
  out[3] = px;
  out[4] = py;
  out[5] = pz;
  let bend = 0;
  for (let bone = 0; bone < 3; bone += 1) {
    if (bone === 1) bend = shape[18];
    if (bone === 2) bend = shape[18] + shape[19];
    const c = Math.cos(bend);
    const s = Math.sin(bend);
    const reach = thumbBones[bone] * scale;
    px += (d0x * c + bx * s) * reach;
    py += (d0y * c + by * s) * reach;
    pz += (d0z * c + bz * s) * reach;
    out[6 + bone * 3] = px;
    out[7 + bone * 3] = py;
    out[8 + bone * 3] = pz;
  }
  for (let finger = 0; finger < 4; finger += 1) {
    const base = 15 + finger * 12;
    const sx = Math.sin(shape[finger * 4 + 3]);
    const sy = Math.cos(shape[finger * 4 + 3]);
    px = fingerBase[finger][0] * scale;
    py = fingerBase[finger][1] * scale;
    pz = 0;
    out[base] = px;
    out[base + 1] = py;
    out[base + 2] = pz;
    let curl = 0;
    for (let bone = 0; bone < 3; bone += 1) {
      curl += shape[finger * 4 + bone];
      const c = Math.cos(curl);
      const reach = fingerBones[finger][bone] * scale;
      px += sx * c * reach;
      py += sy * c * reach;
      pz += Math.sin(curl) * reach;
      out[base + 3 + bone * 3] = px;
      out[base + 4 + bone * 3] = py;
      out[base + 5 + bone * 3] = pz;
    }
  }
}

/**
 * @param {Float64Array} shape
 * @returns {Float64Array}
 */
function thumbToIndex(shape) {
  const points = new Float64Array(63);
  const trial = Float64Array.from(shape);
  /**
   * @returns {number}
   */
  const miss = () => {
    handPoints(trial, 1, points);
    return Math.hypot(points[12] - points[24], points[13] - (points[25] - 0.01), points[14] - (points[26] - 0.004));
  };
  let best = Number.POSITIVE_INFINITY;
  const found = [0, 0, 0, 0];
  for (let a = 0; a <= 80; a += 8) {
    for (let o = 0; o <= 88; o += 8) {
      for (let f1 = 0; f1 <= 60; f1 += 10) {
        for (let f2 = 0; f2 <= 70; f2 += 10) {
          trial[16] = a * DEG;
          trial[17] = o * DEG;
          trial[18] = f1 * DEG;
          trial[19] = f2 * DEG;
          const far = miss();
          if (far < best) {
            best = far;
            found[0] = a;
            found[1] = o;
            found[2] = f1;
            found[3] = f2;
          }
        }
      }
    }
  }
  for (let step = 4; step >= 0.5; step /= 2) {
    for (let n = 0; n < 4; n += 1) {
      for (const way of [-1, 1]) {
        for (let m = 0; m < 4; m += 1) trial[16 + m] = found[m] * DEG;
        trial[16 + n] = (found[n] + way * step) * DEG;
        const far = miss();
        if (far < best) {
          best = far;
          found[n] += way * step;
        }
      }
    }
  }
  for (let m = 0; m < 4; m += 1) trial[16 + m] = found[m] * DEG;
  return trial;
}

const relaxedFingers = [
  [15, 25, 10],
  [18, 28, 12],
  [20, 30, 12],
  [22, 30, 12],
];
const fistFingers = [
  [85, 100, 60],
  [85, 100, 60],
  [85, 100, 60],
  [85, 100, 60],
];

export const handShapes = Object.freeze({
  open: shapeFrom([[3, 3, 2], [3, 3, 2], [3, 3, 2], [3, 3, 2]], [-12, -3, 6, 16], [55, 8, 3, 3]),
  flat: shapeFrom([[2, 2, 1], [2, 2, 1], [2, 2, 1], [2, 2, 1]], [-3, 0, 2, 5], [22, 5, 3, 3]),
  relaxed: shapeFrom(relaxedFingers, [-6, -1, 3, 9], [38, 18, 8, 12]),
  fist: shapeFrom(fistFingers, [-2, 0, 2, 4], [25, 40, 35, 45]),
  pinch: thumbToIndex(shapeFrom([[60, 60, 30], [22, 30, 12], [24, 32, 12], [26, 32, 12]], [-4, -1, 3, 8], [40, 40, 20, 20])),
  point: shapeFrom([[5, 5, 3], fistFingers[1], fistFingers[2], fistFingers[3]], [-2, 0, 2, 4], [20, 45, 40, 50]),
  cup: shapeFrom([[35, 45, 25], [35, 45, 25], [35, 45, 25], [38, 45, 25]], [-4, 0, 3, 7], [45, 40, 10, 15]),
  phone: shapeFrom([[50, 55, 30], [50, 55, 30], [52, 55, 30], [55, 55, 30]], [-3, 0, 2, 5], [30, 30, 15, 25]),
  typing: shapeFrom([[28, 40, 20], [28, 40, 20], [28, 40, 20], [30, 40, 20]], [-5, -1, 3, 8], [35, 15, 10, 10]),
  fork: thumbToIndex(shapeFrom([[50, 50, 25], [70, 80, 40], [72, 80, 40], [75, 80, 40]], [-3, 0, 2, 4], [30, 40, 20, 20])),
  loose: shapeFrom([[45, 60, 30], [50, 65, 32], [52, 65, 32], [55, 65, 32]], [-3, 0, 2, 5], [30, 30, 20, 25]),
});

/**
 * @param {Float64Array} shape
 * @param {Random} random
 * @param {number} wobble
 * @returns {Float64Array}
 */
export function wobbled(shape, random, wobble) {
  const made = Float64Array.from(shape);
  for (let n = 0; n < shapeSize; n += 1) {
    const spread = n < 16 && n % 4 === 3;
    made[n] += random.bell() * wobble * DEG * (spread ? 0.4 : 1);
    if (!spread && made[n] < 0) made[n] = 0;
  }
  return made;
}

/**
 * @param {Float64Array} a
 * @param {Float64Array} b
 * @param {number} share
 * @returns {Float64Array}
 */
export function blended(a, b, share) {
  const made = new Float64Array(a.length);
  for (let n = 0; n < a.length; n += 1) made[n] = a[n] + (b[n] - a[n]) * share;
  return made;
}

/**
 * @param {number} x
 * @param {number} y
 * @param {number} z
 * @param {number} yaw
 * @param {number} pitch
 * @param {number} roll
 * @returns {Float64Array}
 */
export function wristAt(x, y, z, yaw, pitch, roll) {
  return Float64Array.of(x, y, z, yaw * DEG, pitch * DEG, roll * DEG);
}

/**
 * @param {Random} random
 * @param {number} count
 * @param {number} lowRate
 * @param {number} highRate
 * @param {number} size
 * @returns {Shake[]}
 */
function shakes(random, count, lowRate, highRate, size) {
  /** @type {Shake[]} */
  const made = [];
  for (let n = 0; n < count; n += 1) made.push({ rate: random.range(lowRate, highRate), phase: random.range(0, 6.283), x: random.bell() * size, y: random.bell() * size, z: random.bell() * size });
  return made;
}

/**
 * @param {Random} random
 * @param {boolean} mirror
 * @param {ArrayLike<number>} wrist
 * @param {ArrayLike<number>} shape
 * @param {number} [scale]
 * @param {number} [person]
 * @returns {Actor}
 */
export function createActor(random, mirror, wrist, shape, scale = 1, person = 0) {
  return {
    wrist: createLine(wrist),
    shape: createLine(shape),
    mirror,
    scale,
    person,
    hidden: [],
    shakes: [...shakes(random, 3, 3, 11, 0.0009), ...shakes(random, 2, 0.15, 0.7, 0.004)],
    turnShake: shakes(random, 2, 0.4, 6, 0.9 * DEG),
    fingerShake: shakes(random, 2, 1, 7, 1.3 * DEG),
    blur: 1,
  };
}

/**
 * @param {Actor} actor
 * @returns {number}
 */
export function actorNow(actor) {
  return Math.max(actor.wrist.now(), actor.shape.now());
}

/**
 * @param {Actor} actor
 * @param {number} [ms]
 * @returns {number}
 */
export function level(actor, ms = 0) {
  const now = actorNow(actor) + ms;
  actor.wrist.until(now);
  actor.shape.until(now);
  return now;
}

/**
 * @param {Random} random
 * @param {Partial<{ distance: number, odd: boolean, edge: boolean, bed: boolean, left: boolean }>} [ask]
 * @returns {Scene}
 */
export function createScene(random, ask = {}) {
  const away = ask.distance ?? random.pick([0.6, 0.8, 1.1, 1.5, 1.9, 2.3, 2.8, 3.2]);
  const most = ask.odd ? 40 : 14;
  const least = ask.odd ? 18 : 0;
  const turned = random.sign() * random.range(least, most);
  const raised = ask.bed ? -random.range(20, 40) : random.sign() * random.range(least * 0.7, most);
  const focal = random.range(1, 1.4);
  const aspect = random.pick([4 / 3, 16 / 9, 16 / 9]);
  const hx = ask.left ? -0.2 : 0.2;
  const hy = 0.08;
  const hz = 0.35;
  const ct = Math.cos(raised * DEG);
  /** @type {[number, number, number]} */
  const eye = [hx + away * Math.sin(turned * DEG) * ct, hy + away * Math.sin(raised * DEG), hz + away * Math.cos(turned * DEG) * ct];
  const view = away / focal;
  const room = Math.max(0, 0.5 - 0.17 / (view * aspect));
  const slip = ask.edge ? room * random.range(0.8, 1) * random.sign() : room * random.range(-0.3, 0.3);
  const drop = Math.max(0, 0.5 - 0.22 / view) * random.range(-0.3, 0.3);
  /** @type {[number, number, number]} */
  const look = [hx * Math.min(1, away / 1.5) + slip * view * aspect, hy + 0.14 - 0.2 * Math.min(1, away / 2.2) + drop * view, hz];
  return { eye, look, focal, aspect, away, turned, raised, edge: ask.edge === true };
}

/**
 * @param {Random} random
 * @param {Partial<Sensor>} [ask]
 * @returns {Sensor}
 */
export function createSensor(random, ask = {}) {
  return {
    fps: ask.fps ?? random.pick([10, 12, 15, 30, 30, 30, 60]),
    noise: ask.noise ?? random.pick([0.5, 1, 1, 2, 3]),
    flat: ask.flat ?? random.chance(0.3),
    dropShare: ask.dropShare ?? random.pick([0, 0.01, 0.03, 0.08]),
    missRate: ask.missRate ?? random.pick([0, 0.1, 0.3]),
    flipShare: ask.flipShare ?? random.pick([0, 0.004, 0.02]),
    lowSure: ask.lowSure ?? random.chance(0.12),
    timing: ask.timing ?? random.pick([0, 0.15, 0.35, 0.8]),
    depthGain: ask.depthGain ?? random.range(0.4, 1.1),
    source: ask.source ?? "sim",
    grey: ask.grey ?? random.chance(greyShare),
    stampMs: ask.stampMs ?? stampMs,
  };
}

/**
 * @param {Performance} performance
 * @param {Scene} scene
 * @param {Sensor} sensor
 * @param {Random} random
 * @returns {HandFrame[]}
 */
export function renderFrames(performance, scene, sensor, random) {
  const fx = scene.look[0] - scene.eye[0];
  const fy = scene.look[1] - scene.eye[1];
  const fz = scene.look[2] - scene.eye[2];
  const fl = Math.hypot(fx, fy, fz);
  const f = [fx / fl, fy / fl, fz / fl];
  let rx = -f[2];
  let rz = f[0];
  const rl = Math.hypot(rx, rz) || 1;
  rx /= rl;
  rz /= rl;
  const r = [rx, 0, rz];
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const count = performance.actors.length;
  const wrist = new Float64Array(wristSize);
  const shape = new Float64Array(shapeSize);
  const local = new Float64Array(63);
  const seen = new Float64Array(63);
  const drift = performance.actors.map(() => new Float64Array(63));
  const lastX = new Float64Array(count).fill(Number.NaN);
  const lastY = new Float64Array(count);
  const lastT = new Float64Array(count);
  const missUntil = new Float64Array(count);
  const flipUntil = new Float64Array(count);
  const step = 1000 / sensor.fps;
  /** @type {HandFrame[]} */
  const frames = [];
  let dropUntil = -1;
  for (let n = 0; n * step <= performance.lengthMs; n += 1) {
    const t = n * step + (n === 0 ? 0 : random.range(-0.5, 0.5) * sensor.timing * step);
    if (sensor.dropShare > 0 && random.next() < sensor.dropShare) dropUntil = n + random.int(0, 2);
    if (n <= dropUntil) continue;
    const seenAt = t + random.bell() * sensor.stampMs;
    /** @type {{ hand: Hand, size: number }[]} */
    const hands = [];
    for (let who = 0; who < count; who += 1) {
      const actor = performance.actors[who];
      let hide = false;
      for (const gap of actor.hidden) {
        if (t >= gap[0] && t < gap[1]) {
          hide = true;
          break;
        }
      }
      if (hide) {
        lastX[who] = Number.NaN;
        continue;
      }
      actor.wrist.read(seenAt, wrist);
      actor.shape.read(seenAt, shape);
      const seconds = seenAt / 1000;
      for (const shake of actor.shakes) {
        const wave = Math.sin(6.283185307179586 * shake.rate * seconds + shake.phase);
        wrist[0] += shake.x * wave;
        wrist[1] += shake.y * wave;
        wrist[2] += shake.z * wave;
      }
      for (const shake of actor.turnShake) {
        const wave = Math.sin(6.283185307179586 * shake.rate * seconds + shake.phase);
        wrist[3] += shake.x * wave;
        wrist[4] += shake.y * wave;
        wrist[5] += shake.z * wave;
      }
      let curled = 0;
      for (let finger = 0; finger < 4; finger += 1) {
        const shake = actor.fingerShake[finger % actor.fingerShake.length];
        const wave = Math.sin(6.283185307179586 * shake.rate * seconds + shake.phase + finger);
        shape[finger * 4] = Math.max(0, shape[finger * 4] + shake.x * wave);
        shape[finger * 4 + 1] = Math.max(0, shape[finger * 4 + 1] + shake.y * wave);
        curled += shape[finger * 4] + shape[finger * 4 + 1];
      }
      curled = Math.min(1, curled / (4 * 150 * DEG));
      handPoints(shape, actor.scale, local);
      const cy = Math.cos(wrist[3]);
      const sy = Math.sin(wrist[3]);
      const cp = Math.cos(wrist[4]);
      const sp = Math.sin(wrist[4]);
      const cr = Math.cos(wrist[5]);
      const sr = Math.sin(wrist[5]);
      let inside = 0;
      let wristDeep = 1;
      let behind = false;
      for (let p = 0; p < 21; p += 1) {
        const lx = local[p * 3];
        const ly = local[p * 3 + 1];
        const lz = local[p * 3 + 2];
        const x1 = lx * cr - ly * sr;
        const y1 = lx * sr + ly * cr;
        const y2 = y1 * cp - lz * sp;
        const z2 = y1 * sp + lz * cp;
        let wx = x1 * cy + z2 * sy + wrist[0];
        const wy = y2 + wrist[1];
        const wz = -x1 * sy + z2 * cy + wrist[2];
        if (actor.mirror) wx = -wx;
        const dx = wx - scene.eye[0];
        const dy = wy - scene.eye[1];
        const dz = wz - scene.eye[2];
        const deep = dx * f[0] + dy * f[1] + dz * f[2];
        if (deep < 0.05) {
          behind = true;
          break;
        }
        if (p === 0) wristDeep = deep;
        const sxp = 0.5 + (scene.focal * (dx * r[0] + dy * r[1] + dz * r[2])) / deep / scene.aspect;
        const syp = 0.5 - (scene.focal * (dx * u[0] + dy * u[1] + dz * u[2])) / deep;
        seen[p * 3] = sxp;
        seen[p * 3 + 1] = syp;
        seen[p * 3 + 2] = (scene.focal * (deep - wristDeep)) / wristDeep / scene.aspect;
        if (sxp >= 0 && sxp <= 1 && syp >= 0 && syp <= 1) inside += 1;
      }
      if (behind || inside < 11) {
        lastX[who] = Number.NaN;
        continue;
      }
      const size = Math.max(Math.hypot((seen[27] - seen[0]) * scene.aspect, seen[28] - seen[1]), 1.6 * Math.hypot((seen[51] - seen[15]) * scene.aspect, seen[52] - seen[16]), 0.3 * scene.focal * handMetres * actor.scale / wristDeep);
      const span = (scene.focal * 0.19 * actor.scale) / wristDeep;
      const mx = (seen[0] + seen[27]) / 2;
      const my = (seen[1] + seen[28]) / 2;
      let fast = 0;
      const since = Number.isNaN(lastX[who]) ? Number.POSITIVE_INFINITY : t - lastT[who];
      if (!Number.isNaN(lastX[who]) && t > lastT[who]) fast = (Math.hypot((mx - lastX[who]) * scene.aspect, my - lastY[who]) / ((t - lastT[who]) / 1000)) / size;
      lastX[who] = mx;
      lastY[who] = my;
      lastT[who] = t;
      if (span < seenSpanLeast * 0.75 || (span < seenSpanLeast && random.next() < 0.6)) continue;
      if (sensor.missRate > 0 && random.next() < (sensor.missRate * step) / 1000) missUntil[who] = t + random.range(0.5, 4) * step;
      if (t < missUntil[who]) continue;
      if (fast > 20 && random.next() < Math.min(0.5, (fast - 20) / 40) * sensor.noise * actor.blur) continue;
      if (sensor.flipShare > 0 && random.next() < sensor.flipShare) flipUntil[who] = t + random.range(0.5, 2) * step;
      const loud = sensor.noise * (1 + Math.min(2, fast / 20)) * actor.blur;
      const sigma = loud * (shakePx / picturePx + shakeOfHand * size);
      const held = drift[who];
      const keep = Math.exp(-since / shakeMs);
      const fresh = Math.sqrt(1 - keep * keep);
      const white = Math.sqrt(1 - shakeHeld * shakeHeld);
      const glitch = random.next() < 0.002 * sensor.noise ? 1 + random.int(0, 3) : -1;
      /** @type {HandPoint[]} */
      const points = [];
      const cut = inside < 21;
      for (let p = 0; p < 21; p += 1) {
        const finger = p === 0 ? -1 : Math.floor((p - 1) / 4);
        const tip = p === 0 ? 0 : (p - 1) % 4;
        let noisy = sigma * (1 + (finger > 0 ? curled * 0.8 * (tip / 3) : 0));
        let px = seen[p * 3];
        let py = seen[p * 3 + 1];
        if (cut && (px < 0 || px > 1 || py < 0 || py > 1)) noisy *= 3;
        if (finger === glitch && tip > 0) noisy += size * 0.25;
        for (let axis = 0; axis < 2; axis += 1) held[p * 3 + axis] = keep * held[p * 3 + axis] + fresh * random.bell();
        px += (noisy * (shakeHeld * held[p * 3] + white * random.bell())) / scene.aspect;
        py += noisy * (shakeHeld * held[p * 3 + 1] + white * random.bell());
        const pz = sensor.flat ? 0 : seen[p * 3 + 2] * sensor.depthGain + (p === 0 ? 0 : (depthShake * noisy * random.bell()) / scene.aspect);
        points.push([Math.min(1.5, Math.max(-0.5, px)), Math.min(1.5, Math.max(-0.5, py)), pz]);
      }
      const base = sensor.lowSure ? 0.55 : 0.93;
      const small = Math.min(1, Math.max(0, (0.09 - span) / 0.05));
      const sure = Math.min(1, Math.max(0.02, base - 0.15 * small - (cut ? 0.15 : 0) + random.bell() * (sensor.lowSure ? 0.1 : 0.04)));
      const real = actor.mirror ? "left" : "right";
      const shaped = (points[5][0] - points[0][0]) * (points[17][1] - points[0][1]) - (points[5][1] - points[0][1]) * (points[17][0] - points[0][0]) > 0 ? "right" : "left";
      const side = sensor.grey ? shaped : t < flipUntil[who] ? (real === "left" ? "right" : "left") : real;
      hands.push({ hand: { side, sure, points }, size });
    }
    hands.sort((a, b) => b.size - a.size);
    frames.push({ v: 1, t: Math.round(t * 1000) / 1000, source: sensor.source, aspect: scene.aspect, hands: hands.slice(0, 2).map((one) => one.hand) });
  }
  return frames;
}

/**
 * @param {Random} random
 * @param {string} [where]
 * @returns {Float64Array}
 */
export function restWrist(random, where) {
  const kind = where ?? random.pick(["hip", "hip", "lap", "below"]);
  if (kind === "lap") return wristAt(0.15 + random.range(-0.05, 0.05), -0.32 + random.range(-0.05, 0.05), 0.22 + random.range(-0.05, 0.05), random.range(-20, 20), random.range(70, 95), random.range(-20, 20));
  if (kind === "below") return wristAt(0.25 + random.range(-0.05, 0.05), -1.6, 0.05, -90, 0, 180);
  return wristAt(0.28 + random.range(-0.04, 0.04), -0.56 + random.range(-0.05, 0.05), 0.04 + random.range(-0.05, 0.05), -90 + random.range(-20, 20), random.range(-10, 10), 180 + random.range(-15, 15));
}

/**
 * @param {Actor} actor
 * @param {ArrayLike<number>} wrist
 * @param {ArrayLike<number>} shape
 * @param {number} ms
 * @param {number} [stay]
 * @param {number} [over]
 * @returns {number}
 */
export function act(actor, wrist, shape, ms, stay = 0, over = 0) {
  level(actor);
  actor.wrist.to(wrist, ms, over);
  actor.shape.to(shape, ms);
  const done = level(actor);
  level(actor, stay);
  return done;
}

/**
 * @param {Random} random
 * @param {readonly string[]} [asked]
 * @param {{ turned: number, raised: number }} [towards]
 * @param {boolean} [alone]
 * @param {QuickAsk} [quick]
 * @returns {Performance}
 */
export function deliberateSession(random, asked, towards, alone = false, quick = {}) {
  /** @type {Meant[]} */
  const meant = [];
  const away = alone ? "below" : undefined;
  const rest = restWrist(random, away);
  const relaxed = wobbled(handShapes.relaxed, random, 5);
  const me = createActor(random, false, rest, relaxed, random.range(0.88, 1.12));
  const off = createActor(random, true, restWrist(random, away), wobbled(handShapes.relaxed, random, 6), me.scale * random.range(0.97, 1.03));
  const anchor = [0.2 + random.range(-0.05, 0.05), 0.1 + random.range(-0.08, 0.1), 0.35 + random.range(-0.08, 0.08)];
  const share = random.range(0.4, 0.9);
  const lean = [random.bell() * 6 + share * (towards?.turned ?? 0), random.bell() * 6 - share * (towards?.raised ?? 0), random.bell() * 5];
  const swing = random.range(0.3, 1);
  const aimShape = blended(wobbled(handShapes.relaxed, random, 4), handShapes.open, random.range(0, 0.35));
  const openShape = wobbled(handShapes.open, random, 2.5);
  const fistShape = wobbled(handShapes.fist, random, 5);
  const pinchShape = Float64Array.from(handShapes.pinch);
  for (let n = 4; n < 16; n += 1) if (n % 4 !== 3) pinchShape[n] = Math.max(0, pinchShape[n] + random.bell() * 5 * DEG);
  let ox = 0;
  let oy = 0;
  /**
   * @param {number} x
   * @param {number} y
   * @param {number} [roll]
   * @returns {Float64Array}
   */
  const pose = (x, y, roll = 0) => wristAt(anchor[0] + x, anchor[1] + y, anchor[2] + random.range(-0.006, 0.006), lean[0], lean[1] - (swing * (y / 0.32)) / DEG, lean[2] - (swing * (x / 0.32)) / DEG + roll);
  /**
   * @param {number} least
   * @param {number} most
   * @returns {[number, number]}
   */
  const elsewhere = (least, most) => {
    for (let tries = 0; tries < 40; tries += 1) {
      const far = random.range(least, most);
      const way = random.range(0, 6.283);
      const nx = ox + far * Math.cos(way);
      const ny = oy + far * Math.sin(way);
      if (Math.abs(nx) <= 0.17 && Math.abs(ny) <= 0.13) return [nx, ny];
    }
    return [0, 0];
  };
  /**
   * @param {Float64Array} shape
   * @returns {number}
   */
  const close = (shape) => {
    level(me);
    const ms = random.range(90, 170);
    me.shape.to(shape, ms);
    me.wrist.to(pose(ox + random.range(-0.003, 0.003), oy + random.range(-0.004, 0.002)), ms);
    return level(me);
  };
  /**
   * @returns {number}
   */
  const open = () => {
    const t = level(me);
    me.shape.to(aimShape, random.range(100, 170));
    level(me);
    return t;
  };
  /**
   * @param {number} least
   * @param {number} most
   * @returns {number}
   */
  const reach = (least, most) => {
    const [nx, ny] = elsewhere(least, most);
    const ms = random.range(reachMs[0], reachMs[1]);
    const t = level(me);
    me.wrist.to(pose(nx, ny), ms);
    meant.push({ kind: "aim", t, t1: t + ms, dx: (nx - ox) / handMetres, dy: -(ny - oy) / handMetres });
    ox = nx;
    oy = ny;
    const after = quick.ms ?? random.range(0, quickMostMs);
    level(me, after);
    return after;
  };
  const carry = () => {
    level(me, random.range(150, 300));
    const [nx, ny] = elsewhere(0.06, 0.2);
    const t = level(me);
    const ms = random.range(450, 1000);
    me.wrist.to(pose(nx, ny), ms);
    meant.push({ kind: "aim", t, t1: t + ms, dx: (nx - ox) / handMetres, dy: -(ny - oy) / handMetres });
    ox = nx;
    oy = ny;
    level(me, random.range(220, 500));
    meant.push({ kind: "let-go", t: open(), thrown: false });
    level(me, random.range(300, 700));
  };
  /** @type {Record<string, () => void>} */
  const moves = {
    aim() {
      const count = random.int(1, 3);
      for (let n = 0; n < count; n += 1) {
        const [nx, ny] = elsewhere(0.04, 0.22);
        const far = Math.hypot(nx - ox, ny - oy);
        const ms = Math.min(1200, Math.max(300, (far / random.range(0.22, 0.45)) * 1000));
        const t = level(me);
        me.wrist.to(pose(nx, ny), ms, random.range(0, 0.06));
        meant.push({ kind: "aim", t, t1: t + ms, dx: (nx - ox) / handMetres, dy: -(ny - oy) / handMetres });
        ox = nx;
        oy = ny;
        level(me, random.range(350, 800));
      }
    },
    tap() {
      meant.push({ kind: "pinch-start", t: close(pinchShape) });
      level(me, random.range(70, 180));
      const t = open();
      meant.push({ kind: "pinch-end", t, tap: true }, { kind: "tap", t });
      level(me, random.range(300, 700));
    },
    "pinch-hold"() {
      meant.push({ kind: "pinch-start", t: close(pinchShape) });
      level(me, random.range(250, 400));
      if (random.chance(0.6)) {
        const [nx, ny] = elsewhere(0.06, 0.2);
        const t = level(me);
        const ms = random.range(500, 1200);
        me.wrist.to(pose(nx, ny), ms);
        meant.push({ kind: "aim", t, t1: t + ms, dx: (nx - ox) / handMetres, dy: -(ny - oy) / handMetres });
        ox = nx;
        oy = ny;
        level(me, random.range(200, 500));
      } else level(me, random.range(500, 1600));
      meant.push({ kind: "pinch-end", t: open(), tap: false });
      level(me, random.range(300, 700));
    },
    twist() {
      meant.push({ kind: "pinch-start", t: close(pinchShape) });
      level(me, random.range(200, 350));
      const turn = random.sign() * random.range(40, 90);
      const t = level(me);
      const px = -0.03 * me.scale;
      const py = 0.08 * me.scale;
      const c = Math.cos(turn * DEG);
      const s = Math.sin(turn * DEG);
      const share = random.range(0, 1);
      const moved = pose(ox + share * (px - (px * c - py * s)), oy + share * (py - (px * s + py * c)), turn);
      me.wrist.to(moved, random.range(500, 1100));
      meant.push({ kind: "twist", t, turns: -turn / 360 });
      level(me, random.range(150, 300));
      meant.push({ kind: "pinch-end", t: open(), tap: false });
      level(me, random.range(150, 300));
      me.wrist.to(pose(ox, oy), random.range(400, 650));
      level(me, random.range(300, 600));
    },
    "grab-drop"() {
      meant.push({ kind: "grab", t: close(fistShape) });
      carry();
    },
    "reach-tap"() {
      const after = reach(0.05, 0.12);
      meant.push({ kind: "pinch-start", t: close(pinchShape), after });
      level(me, random.range(70, 180));
      const t = open();
      meant.push({ kind: "pinch-end", t, tap: true }, { kind: "tap", t });
      level(me, random.range(300, 700));
    },
    "reach-grab"() {
      const after = reach(0.05, 0.12);
      meant.push({ kind: "grab", t: close(fistShape), after });
      carry();
    },
    "coast-grab"() {
      const [nx, ny] = elsewhere(0.06, 0.14);
      const ms = random.range(coastMs[0], coastMs[1]);
      const t = level(me);
      me.wrist.to(pose(nx, ny), ms, 0, coastWarp);
      meant.push({ kind: "aim", t, t1: t + ms, dx: (nx - ox) / handMetres, dy: -(ny - oy) / handMetres });
      const crawl = (random.range(coastSpeed[0], coastSpeed[1]) * handMetres * me.scale) / (Math.hypot(nx - ox, ny - oy) / (ms / 1000));
      let u = 0.5;
      while (u < 0.99 && (smoothMove((u + 0.01) ** coastWarp) - smoothMove(u ** coastWarp)) / 0.01 > crawl) u += 0.01;
      ox = nx;
      oy = ny;
      me.shape.until(t + ms * u);
      const closing = random.range(90, 170);
      me.shape.to(fistShape, closing);
      meant.push({ kind: "grab", t: me.shape.now(), coast: true });
      level(me);
      carry();
    },
    "covered-drag"() {
      meant.push({ kind: "grab", t: close(fistShape) });
      level(me, random.range(150, 300));
      const [nx, ny] = elsewhere(0.06, 0.2);
      const t = level(me);
      const ms = random.range(700, 1200);
      me.wrist.to(pose(nx, ny), ms);
      const from = t + random.range(100, 300);
      const gone = random.range(150, 600);
      me.hidden.push([from, from + gone]);
      meant.push({ kind: "cover", t: from, t1: from + gone });
      ox = nx;
      oy = ny;
      level(me, random.range(350, 600));
      meant.push({ kind: "let-go", t: open(), thrown: false });
      level(me, random.range(300, 700));
    },
    "grab-throw"() {
      meant.push({ kind: "grab", t: close(fistShape) });
      level(me, random.range(200, 400));
      if (random.chance(0.5)) {
        const [nx, ny] = elsewhere(0.05, 0.15);
        me.wrist.to(pose(nx, ny), random.range(450, 900));
        ox = nx;
        oy = ny;
        level(me, random.range(100, 300));
      }
      const way = random.range(0, 6.283);
      const far = random.range(0.12, 0.25);
      const nx = Math.min(0.3, Math.max(-0.3, ox + far * Math.cos(way)));
      const ny = Math.min(0.24, Math.max(-0.2, oy + far * Math.sin(way)));
      const ms = random.range(170, 300);
      const t = level(me);
      me.wrist.to(pose(nx, ny), ms);
      const freed = t + ms * random.range(0.4, 0.6);
      me.shape.until(freed);
      me.shape.to(aimShape, random.range(100, 150));
      meant.push({ kind: "let-go", t: freed, thrown: true, dx: (nx - ox) / handMetres, dy: -(ny - oy) / handMetres });
      level(me, random.range(250, 450));
      ox = Math.min(0.12, Math.max(-0.12, nx * 0.4));
      oy = Math.min(0.1, Math.max(-0.1, ny * 0.4));
      me.wrist.to(pose(ox, oy), random.range(700, 1000));
      level(me, random.range(300, 600));
    },
    flick() {
      const pick = random.next();
      const way = pick < 0.4 ? 0 : pick < 0.8 ? Math.PI : pick < 0.9 ? Math.PI / 2 : -Math.PI / 2;
      const aimed = way + random.range(-0.3, 0.3);
      const far = random.range(0.2, 0.33);
      const nx = ox + far * Math.cos(aimed);
      const ny = oy + far * Math.sin(aimed) * 0.8;
      const ms = random.range(130, 220);
      const t = level(me);
      me.wrist.to(pose(nx, ny, random.range(-8, 8)), ms, random.range(0, 0.05));
      meant.push({ kind: "flick", t: t + ms / 2, dx: (nx - ox) / handMetres, dy: -(ny - oy) / handMetres });
      level(me, random.range(250, 420));
      me.wrist.to(pose(ox, oy), random.range(900, 1300));
      level(me, random.range(300, 600));
    },
    palm() {
      level(me);
      const ms = random.range(150, 260);
      me.shape.to(openShape, ms);
      me.wrist.to(pose(ox, oy), ms);
      meant.push({ kind: "palm-start", t: level(me) });
      level(me, random.range(900, 1600));
      meant.push({ kind: "palm-end", t: level(me) });
      me.shape.to(aimShape, random.range(180, 260));
      level(me, random.range(300, 600));
    },
    stretch() {
      stretchMove(false);
    },
    "stretch-apart"() {
      stretchMove(true);
    },
  };
  /**
   * @param {boolean} apart
   */
  function stretchMove(apart) {
    {
      const fists = !apart && random.chance(0.4);
      const shut = fists ? fistShape : pinchShape;
      const start = level(me);
      off.wrist.until(start);
      off.shape.until(start);
      let gap = random.range(0.3, 0.44);
      const mine = [anchor[0] + ox, anchor[1] + oy];
      let slant = random.range(-12, 12) * DEG;
      /**
       * @param {number} roll
       * @returns {Float64Array}
       */
      const theirs = (roll) => wristAt(gap * Math.cos(slant) - mine[0], mine[1] - gap * Math.sin(slant), anchor[2] + random.range(-0.03, 0.03), lean[0], lean[1], lean[2] - roll);
      act(off, theirs(0), wobbled(handShapes.relaxed, random, 5), random.range(500, 750), random.range(200, 400));
      const t0 = level(off);
      level(me);
      me.wrist.until(t0);
      me.shape.until(t0);
      const late = random.range(0, 120);
      const first = random.chance(0.5);
      if (first) off.shape.hold(late);
      else me.shape.hold(late);
      const myMs = random.range(100, 170);
      const offMs = random.range(100, 170);
      me.shape.to(shut, myMs);
      off.shape.to(shut, offMs);
      const mineAt = me.shape.now();
      const theirsAt = off.shape.now();
      meant.push({ kind: fists ? "grab" : "pinch-start", t: mineAt });
      const both = Math.max(mineAt, theirsAt);
      meant.push({ kind: "stretch-start", t: both });
      const go = both + random.range(200, 350);
      me.wrist.until(go);
      off.wrist.until(go);
      const zoom = apart ? random.range(1.75, 1.9) : random.chance(0.5) ? random.range(1.3, 1.9) : random.range(0.5, 0.78);
      const turn = !apart && random.chance(0.6) ? random.sign() * random.range(15, 45) : 0;
      const startGap = gap;
      const startMine = [mine[0], mine[1]];
      const midX = mine[0] - (gap / 2) * Math.cos(slant);
      const midY = mine[1] - (gap / 2) * Math.sin(slant);
      gap = Math.min(0.62, Math.max(0.14, gap * zoom));
      let real = gap / (2 * Math.hypot(mine[0] - midX, mine[1] - midY));
      slant -= turn * DEG;
      let ms = random.range(700, 1300);
      let mx = midX + (gap / 2) * Math.cos(slant);
      let my = midY + (gap / 2) * Math.sin(slant);
      me.wrist.to(wristAt(mx, my, anchor[2], lean[0], lean[1], lean[2] - turn * 0.6), ms);
      mine[0] = mx;
      mine[1] = my;
      off.wrist.to(theirs(-turn * 0.6), ms);
      if (apart) {
        const back = random.range(800, 1200);
        me.wrist.hold(300);
        off.wrist.hold(300);
        gap = startGap;
        mx = startMine[0];
        my = startMine[1];
        me.wrist.to(wristAt(mx, my, anchor[2], lean[0], lean[1], lean[2]), back);
        mine[0] = mx;
        mine[1] = my;
        off.wrist.to(theirs(0), back);
        ms += back + 300;
        real = 1;
      }
      const end = go + ms + random.range(200, 350);
      me.shape.until(end);
      off.shape.until(end + random.range(-80, 80));
      const mineOpen = me.shape.now();
      const theirsOpen = off.shape.now();
      meant.push({ kind: "stretch-end", t: Math.min(mineOpen, theirsOpen), zoom: real, turn: turn / 360 });
      meant.push(fists ? { kind: "let-go", t: mineOpen, thrown: false } : { kind: "pinch-end", t: mineOpen, tap: false });
      me.shape.to(aimShape, random.range(110, 170));
      off.shape.to(wobbled(handShapes.relaxed, random, 5), random.range(110, 170));
      level(off, random.range(100, 300));
      off.wrist.to(restWrist(random, away), random.range(550, 800));
      level(me, random.range(300, 500));
      ox = Math.min(0.15, Math.max(-0.15, mx - anchor[0]));
      oy = Math.min(0.12, Math.max(-0.12, my - anchor[1]));
      me.wrist.to(pose(ox, oy), random.range(500, 800));
      level(me, random.range(300, 600));
    }
  }
  level(me, random.range(600, 1500));
  act(me, pose(0, 0), openShape, random.range(450, 800), 0, random.range(0, 0.05));
  meant.push({ kind: "wake", t: level(me) });
  level(me, random.range(950, 1400));
  me.shape.to(aimShape, random.range(180, 260));
  level(me, random.range(350, 600));
  const list = asked ?? Array.from({ length: random.int(4, 7) }, () => (quick.mixed === true && random.chance(quickShare) ? random.pick(quickMoves) : random.pick(deliberateMoves)));
  for (const move of list) moves[move]?.();
  const t = level(me);
  meant.push({ kind: "sleep", t });
  act(me, restWrist(random, away), relaxed, random.range(500, 800), random.range(1600, 2400));
  const lengthMs = Math.max(actorNow(me), actorNow(off));
  return { actors: [me, off], meant, lengthMs, activity: "session", deliberate: true };
}

/**
 * @param {Random} random
 * @param {string} activity
 * @param {Scene} scene
 * @returns {Performance}
 */
export function lifePerformance(random, activity, scene) {
  const a = createActor(random, false, restWrist(random), wobbled(handShapes.relaxed, random, 7), random.range(0.88, 1.12));
  const b = createActor(random, true, restWrist(random), wobbled(handShapes.relaxed, random, 7), a.scale);
  /** @type {Actor[]} */
  const actors = [a, b];
  const long = random.range(18000, 40000);
  const names = /** @type {(keyof typeof handShapes)[]} */ (Object.keys(handShapes));
  /**
   * @param {keyof typeof handShapes} name
   * @param {number} [wobble]
   * @returns {Float64Array}
   */
  const shaped = (name, wobble = 6) => wobbled(handShapes[name], random, wobble);
  /**
   * @param {number} mid
   * @param {number} wide
   * @returns {number}
   */
  const near = (mid, wide) => mid + random.range(-wide, wide);
  /**
   * @param {Actor} actor
   */
  const home = (actor) => act(actor, restWrist(random), shaped("relaxed"), random.range(600, 900), random.range(800, 3000));
  /** @type {Meant[]} */
  const meant = [];
  const palmAt = [near(0.2, 0.05), near(0.15, 0.06), near(0.35, 0.05)];
  /**
   * @param {number} holdMs
   */
  const wakeUp = (holdMs) => {
    level(a, random.range(600, 1200));
    act(a, wristAt(palmAt[0], palmAt[1], palmAt[2], near(0, 8), near(0, 8), near(0, 8)), shaped("open", 4), random.range(500, 700));
    meant.push({ kind: "wake", t: actorNow(a) });
    level(a, holdMs);
  };
  /**
   * @param {number} until
   */
  const aimAbout = (until) => {
    const aimShape = shaped("relaxed", 4);
    while (actorNow(a) < until) act(a, wristAt(near(palmAt[0], 0.08), near(palmAt[1], 0.06), palmAt[2], near(0, 6), near(0, 6), near(0, 6)), aimShape, random.range(500, 900), random.range(200, 500));
  };
  /**
   * @param {number} from
   * @param {number} cx
   * @param {number} cy
   * @param {number} cz
   * @param {number} wide
   * @returns {Actor}
   */
  const otherPerson = (from, cx, cy, cz, wide) => {
    const c = createActor(random, random.chance(0.5), wristAt(cx, -1.6, cz, 0, 0, 0), shaped("relaxed", 4), random.range(0.9, 1.1), 1);
    const x = c.mirror ? -cx : cx;
    c.hidden.push([0, from]);
    level(c, from);
    act(c, wristAt(x, cy, cz, 0, 0, 0), shaped("open", 4), 400);
    for (let n = 0; n < 10; n += 1) act(c, wristAt(x + (n % 2 ? wide : -wide), cy, cz, 0, 0, n % 2 ? 20 : -20), shaped("open", 4), 200);
    act(c, wristAt(x + 0.1, cy - 0.1, cz, 0, 0, 0), shaped("fist", 5), 200, 500);
    act(c, wristAt(x + 0.4, cy - 0.05, cz, 0, 0, 0), shaped("fist", 5), 200, 300);
    act(c, wristAt(x + 0.2, cy - 0.1, cz, 0, 0, 0), shaped("open", 5), 150, 500);
    act(c, wristAt(x + 0.2, cy - 0.1, cz, 0, 0, 0), shaped("pinch", 3), 150, 500);
    act(c, wristAt(x, -1.6, cz, 0, 0, 0), shaped("relaxed"), 500);
    c.hidden.push([actorNow(c), Number.POSITIVE_INFINITY]);
    actors.push(c);
    return c;
  };
  level(a, random.range(500, 2000));
  level(b, random.range(500, 2000));
  if (activity === "second-person") {
    wakeUp(random.range(900, 1300));
    const c = otherPerson(actorNow(a) + random.range(500, 1500), random.range(-0.5, 0), 0.3, random.range(-0.2, 0.3), 0.06);
    aimAbout(actorNow(c));
    home(a);
  } else if (activity === "second-person-closer") {
    wakeUp(random.range(900, 1300));
    const from = actorNow(a) + random.range(500, 1500);
    const cz = palmAt[2] + random.range(0.3, 0.7);
    const c = createActor(random, false, wristAt(-0.6, palmAt[1], cz, 0, 0, 0), shaped(random.pick(["fist", "open", "relaxed"]), 4), random.range(0.9, 1.1), 1);
    c.hidden.push([0, from]);
    level(c, from);
    act(c, wristAt(0.8, palmAt[1] + random.range(-0.05, 0.05), cz, 0, 0, 0), shaped(random.pick(["fist", "open", "pinch"]), 4), random.range(700, 1500));
    act(c, wristAt(palmAt[0] + random.range(-0.1, 0.1), palmAt[1], cz, 0, 0, 0), shaped("fist", 4), random.range(500, 900), random.range(300, 800));
    act(c, wristAt(-0.6, palmAt[1], cz, 0, 0, 0), shaped("open", 4), random.range(700, 1200));
    c.hidden.push([actorNow(c), Number.POSITIVE_INFINITY]);
    actors.push(c);
    aimAbout(actorNow(c) + 500);
    home(a);
  } else if (activity === "second-person-near") {
    wakeUp(random.range(900, 1300));
    const c = otherPerson(actorNow(a) + random.range(500, 1500), palmAt[0] + random.sign() * random.range(0.06, 0.15), palmAt[1] + random.range(-0.05, 0.1), palmAt[2] + random.range(-0.05, 0.05), 0.04);
    aimAbout(actorNow(c));
    home(a);
  } else if (activity === "awake-talking") {
    wakeUp(random.range(1800, 2200));
    const until = actorNow(a) + random.range(12000, 20000);
    while (actorNow(a) < until) act(a, wristAt(near(0.15, 0.2), near(0.03, 0.22), near(0.33, 0.12), near(0, 70), random.range(-25, 75), near(0, 50)), shaped(random.pick(names), 10), random.range(350, 900), random.range(80, 700));
    home(a);
  } else if (activity === "awake-stretch") {
    const start = Math.max(level(a, random.range(500, 1000)), level(b));
    for (const who of actors) {
      who.wrist.until(start);
      who.shape.until(start);
      act(who, wristAt(0.22, near(0.35, 0.1), 0.45, near(0, 10), random.range(-20, 10), near(0, 15)), shaped("open", 4), 1200);
      if (who === a) meant.push({ kind: "wake", t: actorNow(a) });
      level(who, 3000);
      act(who, wristAt(0.3, 0.5, 0.2, near(0, 30), near(0, 30), near(0, 30)), shaped("fist", 6), 900, 1500);
      act(who, wristAt(0.35, 0.2, 0.3, near(0, 30), near(0, 30), near(0, 30)), shaped("fist", 6), 700, 500);
      home(who);
    }
  } else if (activity === "awake-scratch") {
    wakeUp(random.range(3000, 10000));
    const head = () => wristAt(near(0.06, 0.04), near(0.43, 0.035), near(0.1, 0.04), near(180, 40), random.range(-15, 35), near(0, 30));
    const shape = shaped(random.pick(["loose", "point", "cup", "relaxed"]), 8);
    act(a, head(), shape, random.range(500, 900));
    for (let n = 0; n < 8; n += 1) act(a, head(), wobbled(shape, random, 10), random.range(140, 300));
    home(a);
  } else if (activity === "awake-cup") {
    wakeUp(random.range(800, 1200));
    for (let n = random.int(2, 3); n > 0; n -= 1) {
      act(a, wristAt(0.3, near(0, 0.05), 0.36, random.range(-80, -40), random.range(0, 40), random.range(-10, 30)), shaped("cup", 4), 900, 500);
      act(a, wristAt(0.06, 0.3, 0.14, random.range(-125, -75), random.range(-40, 0), 20), shaped("cup", 3), 1000, 1200);
    }
    home(a);
  } else if (activity === "drinking") {
    while (actorNow(a) < long) {
      const table = wristAt(near(0.3, 0.06), near(-0.2, 0.06), near(0.36, 0.06), near(-60, 20), near(20, 20), near(10, 20));
      act(a, table, shaped("cup"), random.range(700, 1100), random.range(300, 800));
      const sips = random.int(1, 3);
      for (let n = 0; n < sips; n += 1) {
        act(a, wristAt(near(0.06, 0.02), near(0.3, 0.02), near(0.14, 0.02), near(-100, 25), near(-20, 20), near(20, 20)), shaped("cup", 3), random.range(800, 1200), random.range(300, 600));
        act(a, wristAt(near(0.06, 0.02), near(0.33, 0.02), near(0.13, 0.02), near(-100, 25), near(-50, 15), near(20, 20)), shaped("cup", 3), random.range(400, 700), random.range(500, 1800));
        act(a, table, shaped("cup", 3), random.range(800, 1200), random.range(400, 2500));
      }
      home(a);
    }
  } else if (activity === "nose") {
    while (actorNow(a) < long) {
      const who = random.chance(0.7) ? a : b;
      const shape = shaped(random.pick(["point", "relaxed", "loose"]));
      act(who, wristAt(near(0.03, 0.02), near(0.37, 0.02), near(0.14, 0.02), near(180, 40), near(10, 25), near(0, 30)), shape, random.range(600, 900));
      const rubs = random.int(3, 9);
      for (let n = 0; n < rubs; n += 1) act(who, wristAt(near(0.03, 0.025), near(0.37, 0.03), near(0.14, 0.02), near(180, 40), near(10, 25), near(0, 30)), wobbled(shape, random, 8), random.range(140, 300));
      home(who);
      level(a, random.range(1000, 6000));
      b.wrist.until(actorNow(a));
    }
  } else if (activity === "typing") {
    for (const who of actors) act(who, wristAt(near(0.12, 0.03), near(-0.15, 0.04), near(0.35, 0.04), near(0, 15), near(85, 10), near(0, 15)), shaped("typing"), random.range(600, 900));
    while (actorNow(a) < long) {
      const who = random.chance(0.5) ? a : b;
      const last = who.wrist.last();
      act(who, wristAt(last[0] + random.range(-0.012, 0.012), last[1] + random.range(-0.006, 0.006), last[2] + random.range(-0.012, 0.012), last[3] / DEG + random.range(-3, 3), near(85, 10), last[5] / DEG + random.range(-3, 3)), shaped("typing", 12), random.range(110, 260), random.range(0, 150));
      if (random.chance(0.03)) level(who, random.range(500, 3000));
    }
  } else if (activity === "talking") {
    while (Math.min(actorNow(a), actorNow(b)) < long) {
      const who = actorNow(a) <= actorNow(b) ? a : b;
      if (random.chance(0.1)) {
        home(who);
        continue;
      }
      const spot = [near(0.15, 0.2), near(0.03, 0.22), near(0.33, 0.12)];
      if (random.chance(0.015)) {
        const still = random.range(150, 700);
        act(who, wristAt(spot[0], spot[1], spot[2], near(0, 20), near(0, 15), near(0, 20)), shaped("open", 5), random.range(300, 600));
        if (random.chance(0.4)) level(who, still);
        else for (let n = 0; n * 220 < still; n += 1) act(who, wristAt(near(spot[0], 0.02), near(spot[1], 0.025), spot[2], near(0, 20), near(0, 15), near(0, 20)), shaped("open", 5), 220);
        continue;
      }
      const style = random.next();
      const lean = style < 0.3 ? [near(180, 30), near(-90, 25), near(0, 30)] : style < 0.6 ? [near(-90, 25), near(60, 30), near(0, 30)] : style < 0.75 ? [near(0, 30), near(90, 20), near(0, 30)] : [random.chance(0.25) ? near(180, 50) : near(-20, 70), random.range(-25, 75), near(0, 50)];
      act(who, wristAt(spot[0], spot[1], spot[2], lean[0], lean[1], lean[2]), shaped(random.pick(names), 10), random.range(350, 900), random.range(80, 700), random.range(0, 0.08));
    }
  } else if (activity === "waving") {
    while (actorNow(a) < long) {
      const who = random.chance(0.75) ? a : b;
      const shape = shaped(random.pick(["open", "open", "flat", "relaxed"]), 5);
      const mid = [near(0.3, 0.06), near(0.35, 0.08), near(0.2, 0.08)];
      const tip = [near(0, 15), near(0, 15)];
      act(who, wristAt(mid[0], mid[1], mid[2], tip[0], tip[1], 0), shape, random.range(450, 800), random.range(0, 250));
      const swings = random.int(4, 12);
      const lean = random.range(14, 30);
      const wide = random.range(0.02, 0.07);
      for (let n = 0; n < swings; n += 1) {
        const way = n % 2 === 0 ? 1 : -1;
        act(who, wristAt(mid[0] - way * wide, mid[1], mid[2], tip[0], tip[1], way * lean), shape, random.range(140, 250));
        if (random.chance(0.08)) level(who, random.range(80, 350));
      }
      home(who);
      level(a, random.range(1000, 5000));
      b.wrist.until(actorNow(a));
    }
  } else if (activity === "yawning") {
    while (actorNow(a) < long) {
      const shapes = [shaped(random.pick(["fist", "open", "relaxed", "loose"]), 8), shaped(random.pick(["fist", "open", "relaxed", "loose"]), 8)];
      const start = Math.max(level(a), level(b));
      for (const who of actors) {
        who.wrist.until(start);
        who.shape.until(start);
        const up = wristAt(near(0.36, 0.1), near(0.6, 0.12), near(0, 0.12), near(0, 45), random.range(-70, 25), near(0, 40));
        act(who, up, shapes[who === a ? 0 : 1], random.range(900, 1500));
        const drifts = random.int(1, 3);
        for (let n = 0; n < drifts; n += 1) act(who, wristAt(up[0] + random.range(-0.05, 0.05), up[1] + random.range(-0.05, 0.05), up[2] + random.range(-0.04, 0.04), up[3] / DEG + random.range(-10, 10), up[4] / DEG + random.range(-10, 10), up[5] / DEG + random.range(-10, 10)), wobbled(shapes[who === a ? 0 : 1], random, 5), random.range(700, 1500));
        if (random.chance(0.3)) act(who, wristAt(near(0.03, 0.02), near(0.31, 0.02), near(0.13, 0.02), near(180, 25), near(0, 20), near(0, 30)), shaped("flat"), random.range(500, 800), random.range(800, 2000));
        home(who);
      }
      level(a, random.range(2000, 8000));
    }
  } else if (activity === "rolling-over") {
    while (Math.min(actorNow(a), actorNow(b)) < long) {
      const who = actorNow(a) <= actorNow(b) ? a : b;
      const t0 = act(who, wristAt(random.range(-0.3, 0.5), random.range(-0.4, 0.4), random.range(-0.1, 0.5), random.range(-180, 180), random.range(-90, 90), random.range(-180, 180)), shaped(random.pick(["relaxed", "relaxed", "loose", "flat", "open", "fist"]), 10), random.range(1200, 3000), random.range(500, 3000));
      if (random.chance(0.3)) who.hidden.push([t0 + random.range(-800, 0), t0 + random.range(300, 2500)]);
    }
  } else if (activity === "behind-head") {
    while (actorNow(a) < long) {
      const start = Math.max(level(a), level(b));
      const stay = random.range(5000, 20000);
      for (const who of actors) {
        who.wrist.until(start);
        who.shape.until(start);
        const t0 = act(who, wristAt(near(0.14, 0.03), near(0.42, 0.04), near(-0.1, 0.03), near(180, 20), near(-30, 15), near(-60, 20)), shaped(random.pick(["flat", "loose", "relaxed"])), random.range(900, 1400), stay);
        who.hidden.push([t0 - random.range(0, 250), t0 + stay + random.range(0, 250)]);
        home(who);
      }
      level(a, random.range(1000, 4000));
    }
  } else if (activity === "phone") {
    const grip = shaped("phone", 5);
    const held = wristAt(near(0.08, 0.04), near(0, 0.08), near(0.35, 0.06), near(170, 20), near(-10, 15), near(0, 15));
    act(a, wristAt(near(0.2, 0.05), near(-0.3, 0.05), near(0.3, 0.05), near(0, 20), near(80, 10), near(0, 20)), shaped("loose"), random.range(600, 900), random.range(200, 500));
    act(a, held, grip, random.range(700, 1000));
    const poke = random.chance(0.35);
    if (poke) act(b, wristAt(near(0, 0.03), near(0.02, 0.05), near(0.4, 0.04), near(180, 30), near(20, 20), near(0, 20)), shaped("point", 8), random.range(700, 1000));
    while (actorNow(a) < long) {
      const stroke = Float64Array.from(grip);
      stroke[16] += random.range(-15, 15) * DEG;
      stroke[18] = Math.max(0, stroke[18] + random.range(-10, 25) * DEG);
      stroke[19] = Math.max(0, stroke[19] + random.range(-10, 25) * DEG);
      a.shape.to(stroke, random.range(130, 260));
      a.shape.to(grip, random.range(130, 260));
      if (random.chance(0.15)) a.wrist.to(wristAt(held[0] + random.range(-0.02, 0.02), held[1] + random.range(-0.02, 0.02), held[2], held[3] / DEG + random.range(-8, 8), held[4] / DEG + random.range(-8, 8), held[5] / DEG + random.range(-8, 8)), random.range(400, 900));
      level(a, random.range(300, 1500));
      if (poke && random.chance(0.6)) {
        const last = b.wrist.last();
        b.wrist.until(actorNow(a));
        b.wrist.to(wristAt(last[0] + random.range(-0.01, 0.01), last[1] + random.range(-0.04, 0.04), last[2], last[3] / DEG, last[4] / DEG, last[5] / DEG), random.range(120, 250));
        b.wrist.to(last, random.range(200, 400));
      }
    }
    home(a);
    if (poke) home(b);
  } else if (activity === "eating") {
    const grip = shaped("fork", 3);
    while (actorNow(a) < long) {
      act(a, wristAt(near(0.15, 0.05), near(-0.2, 0.04), near(0.35, 0.05), near(0, 30), near(70, 15), near(0, 20)), wobbled(grip, random, 3), random.range(600, 1000), random.range(300, 1500));
      for (let n = random.int(0, 3); n > 0; n -= 1) act(a, wristAt(near(0.15, 0.05), near(-0.2, 0.03), near(0.35, 0.05), near(0, 30), near(70, 15), near(0, 20)), wobbled(grip, random, 4), random.range(200, 450));
      act(a, wristAt(near(0.04, 0.02), near(0.3, 0.02), near(0.14, 0.02), near(150, 30), near(20, 20), near(0, 30)), wobbled(grip, random, 3), random.range(700, 1100), random.range(300, 900));
      if (random.chance(0.15)) home(a);
    }
    home(a);
  } else if (activity === "clapping") {
    while (actorNow(a) < long) {
      const start = Math.max(level(a), level(b));
      const beats = random.int(6, 22);
      const half = random.range(100, 170);
      const lean = [near(-90, 12), near(0, 18), near(0, 18)];
      const mid = [near(0.05, 0.08), near(0.36, 0.06)];
      for (const who of actors) {
        who.wrist.until(start);
        who.shape.until(start);
        const shape = shaped(random.pick(["flat", "relaxed", "open"]), 5);
        act(who, wristAt(0.1, mid[0], mid[1], lean[0], lean[1], lean[2]), shape, random.range(500, 800));
        for (let n = 0; n < beats; n += 1) {
          act(who, wristAt(near(0.015, 0.004), near(mid[0], 0.006), mid[1], lean[0], lean[1], lean[2]), shape, half);
          act(who, wristAt(near(0.1, 0.02), near(mid[0], 0.006), mid[1], lean[0], lean[1], lean[2]), shape, half);
        }
        home(who);
      }
      level(a, random.range(1500, 6000));
    }
  } else if (activity === "passer-by") {
    const way = random.sign();
    const deep = random.range(-0.6, 0.9);
    const size = random.range(0.85, 1.15);
    const high = random.range(0.25, 0.45);
    const c = createActor(random, random.chance(0.5), wristAt(-1.9, high, deep, 0, 0, 0), shaped("open", 5), size, 1);
    const d = createActor(random, !c.mirror, wristAt(-1.9, -0.5, deep, -90, 0, 180), shaped("relaxed"), size, 1);
    actors.push(c, d);
    const wait = random.range(1000, long * 0.5);
    level(c, wait);
    level(d, wait);
    const pace = random.range(0.6, 1.3);
    const lean = random.range(12, 28);
    const pauseAt = random.chance(0.4) ? random.range(-0.6, 0.6) : 9;
    let n = 0;
    for (let px = -1.9; px < 1.9; ) {
      const ms = random.range(150, 250);
      px += (pace * ms) / 1000;
      n += 1;
      const sign = (c.mirror ? -1 : 1) * way;
      act(c, wristAt(sign * px, high + 0.02 * Math.sin(n), deep, near(0, 12), near(0, 12), (n % 2 === 0 ? 1 : -1) * lean), shaped(random.pick(["open", "open", "flat"]), 4), ms);
      const other = (d.mirror ? -1 : 1) * way;
      act(d, wristAt(other * px + 0.05 * Math.sin(n * 0.8), -0.5, deep + 0.08 * Math.sin(n * 0.8), -90, 0, 180), shaped("relaxed", 3), ms);
      d.wrist.until(actorNow(c));
      d.shape.until(actorNow(c));
      if (px > pauseAt && px - (pace * ms) / 1000 <= pauseAt) {
        const stay = random.range(300, 1500);
        level(c, stay);
        level(d, stay);
      }
    }
    c.hidden.push([actorNow(c), Number.POSITIVE_INFINITY], [0, wait]);
    d.hidden.push([actorNow(d), Number.POSITIVE_INFINITY], [0, wait]);
    level(a, long);
  } else if (activity === "hand-past-sensor") {
    const fx = scene.look[0] - scene.eye[0];
    const fy = scene.look[1] - scene.eye[1];
    const fz = scene.look[2] - scene.eye[2];
    const fl = Math.hypot(fx, fy, fz);
    const rl = Math.hypot(fz, fx) || 1;
    const c = createActor(random, false, wristAt(0, 0, 0, 0, 0, 0), shaped("relaxed"), random.range(0.88, 1.12), 1);
    c.blur = 2.5;
    actors.push(c);
    let t = random.range(1000, 4000);
    c.hidden.push([0, t]);
    while (t < long) {
      const away = random.range(0.18, 0.5);
      const wide = (away / scene.focal) * scene.aspect * 0.7;
      const way = random.sign();
      const high = random.range(-0.25, 0.2) * (away / scene.focal);
      const lean = [random.range(-180, 180), random.range(-90, 90), random.range(-180, 180)];
      /**
       * @param {number} side
       * @returns {Float64Array}
       */
      const spot = (side) => wristAt(scene.eye[0] + (fx / fl) * away + (-fz / rl) * side, scene.eye[1] + (fy / fl) * away + high, scene.eye[2] + (fz / fl) * away + (fx / rl) * side, lean[0], lean[1], lean[2]);
      c.wrist.until(t);
      c.shape.until(t);
      const shape = shaped(random.pick(names), 10);
      act(c, spot(-way * wide), shape, 1);
      const ms = random.range(300, 1200);
      act(c, spot(way * wide), wobbled(shape, random, 10), ms);
      const next = t + ms + random.range(3000, 12000);
      c.hidden.push([t + ms, next]);
      t = next;
    }
    level(a, long);
  } else if (activity === "chin") {
    while (actorNow(a) < long) {
      const who = random.chance(0.6) ? a : b;
      const shape = shaped(random.pick(["loose", "cup", "fist", "relaxed"]), 8);
      const spot = wristAt(near(0.02, 0.02), near(0.27, 0.02), near(0.1, 0.02), near(170, 25), near(-10, 20), near(0, 30));
      act(who, spot, shape, random.range(700, 1000));
      const stay = random.range(5000, 20000);
      const until = actorNow(who) + stay;
      while (actorNow(who) < until) {
        if (random.chance(0.3)) act(who, wristAt(spot[0] + random.range(-0.01, 0.01), spot[1] + random.range(-0.01, 0.01), spot[2], spot[3] / DEG + random.range(-6, 6), spot[4] / DEG + random.range(-6, 6), spot[5] / DEG + random.range(-6, 6)), wobbled(shape, random, 10), random.range(200, 600));
        level(who, random.range(400, 3000));
      }
      home(who);
      level(a, random.range(500, 3000));
      b.wrist.until(actorNow(a));
    }
  } else if (activity === "pointing") {
    while (actorNow(a) < long) {
      const who = random.chance(0.75) ? a : b;
      const up = random.chance(0.25);
      const lean = up ? [near(0, 30), near(0, 25), near(0, 25)] : [near(0, 75), random.range(20, 95), near(0, 40)];
      const spot = [near(0.3, 0.1), near(0.2, 0.15), near(0.4, 0.08)];
      act(who, wristAt(spot[0], spot[1], spot[2], lean[0], lean[1], lean[2]), shaped("point", 7), random.range(450, 800), random.range(200, 800), random.range(0, 0.06));
      for (let n = random.int(0, 4); n > 0; n -= 1) act(who, wristAt(near(spot[0], 0.03), near(spot[1], 0.03), near(spot[2], 0.03), near(lean[0], 6), near(lean[1], 6), near(lean[2], 6)), shaped("point", 7), random.range(180, 400), random.range(100, 900));
      home(who);
      level(a, random.range(1000, 6000));
      b.wrist.until(actorNow(a));
    }
  }
  let lengthMs = 0;
  for (const actor of actors) if (actor.person === 0) lengthMs = Math.max(lengthMs, actorNow(actor));
  return { actors, meant, lengthMs: lengthMs + 500, activity, deliberate: false };
}

/**
 * @param {RecordingAsk} ask
 * @returns {Recording}
 */
export function makeRecording(ask) {
  const random = createRandom(ask.seed);
  const kind = ask.kind ?? (ask.activity === undefined ? "deliberate" : "life");
  const handed = ask.handed ?? (random.chance(0.3) ? "left" : "right");
  const odd = ask.odd ?? random.chance(0.2);
  const scene = createScene(random.fork(), { distance: ask.distance, odd, edge: ask.edge ?? random.chance(0.12), bed: odd && random.chance(0.3), left: handed === "left" });
  const sensor = createSensor(random.fork(), ask.clean ? { fps: ask.fps ?? 30, noise: ask.noise ?? 0.5, flat: ask.flat ?? false, dropShare: 0, missRate: 0, flipShare: 0, lowSure: false, timing: ask.timing ?? 0, depthGain: 1, grey: ask.grey ?? false, stampMs: 0 } : { fps: ask.fps, noise: ask.noise, flat: ask.flat, lowSure: ask.lowSure, grey: ask.grey, timing: ask.timing });
  const acting = random.fork();
  const performance = kind === "deliberate" ? deliberateSession(acting, ask.moves, { turned: handed === "left" ? -scene.turned : scene.turned, raised: scene.raised }, ask.alone === true, { mixed: ask.quick === true, ms: ask.quickMs }) : lifePerformance(acting, ask.activity ?? random.pick(lifeActivities), scene);
  if (handed === "left") {
    for (const actor of performance.actors) if (actor.person === 0) actor.mirror = !actor.mirror;
    for (const one of performance.meant) {
      if (one.dx !== undefined) one.dx = -one.dx;
      if (one.turns !== undefined) one.turns = -one.turns;
      if (one.turn !== undefined) one.turn = -one.turn;
    }
  }
  if (ask.lengthMs !== undefined) performance.lengthMs = Math.min(performance.lengthMs, ask.lengthMs);
  const frames = renderFrames(performance, scene, sensor, random.fork());
  return { frames, meant: performance.meant, lengthMs: performance.lengthMs, activity: performance.activity, deliberate: performance.deliberate, quick: ask.quick === true, scene, sensor, handed };
}
