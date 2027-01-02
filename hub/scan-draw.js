// @ts-check
import { lensAt as benchLens, seenAt } from "./bench-light-draw.js";
import { dice } from "./benchcam-draw.js";

/** @typedef {import("./bench-light-draw.js").Lens} Lens */
/** @typedef {[number, number, number]} Three */
/** @typedef {{ low: Three, high: Three, colour: (x: number, y: number, z: number) => Three }} Block */
/** @typedef {{ blocks: Block[], ink: (x: number, y: number) => boolean }} Scene */
/** @typedef {{ kind: string, x?: number, y?: number, r?: number }} Show */

export { seenAt };

/** @param {Three} at @param {Three} to @param {number} turn @param {number} long @param {number} width @param {number} height @returns {Lens} */
export function lensAt(at, to, turn, long, width, height) {
  const lens = benchLens(at, to, turn, long, width, height);
  return { ...lens, down: [-lens.down[0], -lens.down[1], -lens.down[2]] };
}

/** @param {Block[]} blocks @param {Three} eye @param {Three} way */
export function hitBlocks(blocks, eye, way) {
  let best = Infinity;
  let which = -1;
  let side = 2;
  for (let n = 0; n < blocks.length; n += 1) {
    const { low, high } = blocks[n];
    let near = -Infinity;
    let far = Infinity;
    let face = 2;
    for (let k = 0; k < 3; k += 1) {
      const a = (low[k] - eye[k]) / way[k];
      const b = (high[k] - eye[k]) / way[k];
      if (Math.min(a, b) > near) {
        near = Math.min(a, b);
        face = k;
      }
      far = Math.min(far, Math.max(a, b));
    }
    if (near <= far && near > 1e-6 && near < best) {
      best = near;
      which = n;
      side = face;
    }
  }
  const floor = way[2] < 0 ? -eye[2] / way[2] : Infinity;
  return floor < best ? { far: floor, which: -1, side: 2 } : { far: best, which, side };
}

/** @param {Scene} scene @param {Lens} camera @param {Lens | null} [lamp] @param {number} [noise] */
export function filmed(scene, camera, lamp = null, noise = 1) {
  const { width, height, at: eye, right, down, ahead, long, middle } = camera;
  const over = 2;
  const count = width * height * over * over;
  const colours = new Float32Array(count * 3);
  const fromLamp = new Float32Array(count * 2).fill(-1e9);
  const roll = dice(7);
  for (let y = 0, i = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      for (let s = 0; s < over * over; s += 1, i += 1) {
        const u = (x + ((s % over) - 0.5) / over - middle.x) / long;
        const v = (y + (Math.floor(s / over) - 0.5) / over - middle.y) / long;
        const way = /** @type {Three} */ ([right[0] * u + down[0] * v + ahead[0], right[1] * u + down[1] * v + ahead[1], right[2] * u + down[2] * v + ahead[2]]);
        const { far, which, side } = hitBlocks(scene.blocks, eye, way);
        if (!Number.isFinite(far)) {
          colours.set([150, 150, 150], i * 3);
          continue;
        }
        const point = /** @type {Three} */ ([eye[0] + way[0] * far, eye[1] + way[1] * far, eye[2] + way[2] * far]);
        const onSheet = Math.abs(point[0]) < 148.5 && Math.abs(point[1]) < 105;
        const plain = which >= 0 ? scene.blocks[which].colour(...point) : onSheet ? (scene.ink(point[0], point[1]) ? [32, 32, 34] : [215, 215, 212]) : [140, 105, 75];
        const shade = [0.72, 0.84, 1][side];
        for (let c = 0; c < 3; c += 1) colours[i * 3 + c] = plain[c] * shade;
        if (lamp === null) continue;
        const spot = seenAt(lamp, point);
        if (spot === null) continue;
        const from = /** @type {Three} */ ([point[0] - lamp.at[0], point[1] - lamp.at[1], point[2] - lamp.at[2]]);
        if (hitBlocks(scene.blocks, lamp.at, from).far < 0.999) continue;
        fromLamp[i * 2] = spot.x;
        fromLamp[i * 2 + 1] = spot.y;
      }
    }
  }
  /** @param {Show} show */
  return (show = { kind: "dark" }) => {
    const data = new Uint8ClampedArray(width * height * 4).fill(255);
    const lit = show.kind === "dot" && lamp !== null ? { x: (show.x ?? 0) * lamp.width, y: (show.y ?? 0) * lamp.height, r: (show.r ?? 0) * lamp.height } : null;
    for (let p = 0, i = 0; p < width * height; p += 1) {
      const sum = [0, 0, 0];
      for (let s = 0; s < over * over; s += 1, i += 1) {
        const on = lit !== null && Math.hypot(fromLamp[i * 2] - lit.x, fromLamp[i * 2 + 1] - lit.y) < lit.r ? 1.7 : 0.75;
        for (let c = 0; c < 3; c += 1) sum[c] += colours[i * 3 + c] * on;
      }
      const grain = (roll() - 0.5) * 2 * noise * 2;
      for (let c = 0; c < 3; c += 1) data[p * 4 + c] = sum[c] / (over * over) + grain;
    }
    return { width, height, data };
  };
}

/** @param {Lens} lens */
export function viewOf(lens) {
  const turn = [...lens.right, ...lens.down, ...lens.ahead];
  const move = [0, 1, 2].map((r) => -(turn[r * 3] * lens.at[0] + turn[r * 3 + 1] * lens.at[1] + turn[r * 3 + 2] * lens.at[2]));
  return { lens: { f: lens.long, cx: lens.middle.x, cy: lens.middle.y, k1: 0, k2: 0 }, place: { turn, move } };
}

/** @param {Block[]} blocks */
export function solidOf(blocks) {
  /** @type {number[]} */
  const positions = [];
  /** @type {number[]} */
  const indices = [];
  for (const { low, high } of blocks) {
    const first = positions.length / 3;
    for (let n = 0; n < 8; n += 1) positions.push(n & 1 ? high[0] : low[0], n & 2 ? high[1] : low[1], n & 4 ? high[2] : low[2]);
    for (const [a, b, c, d] of [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]]) indices.push(first + a, first + b, first + c, first + a, first + c, first + d);
  }
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) };
}

/** @param {{ positions: Float32Array, indices: Uint32Array }} solid @param {number} times */
export function finer({ positions, indices }, times) {
  let at = [...positions];
  let faces = [...indices];
  for (let round = 0; round < times; round += 1) {
    /** @type {number[]} */
    const next = [];
    for (let i = 0; i < faces.length; i += 3) {
      const [a, b, c] = faces.slice(i, i + 3);
      const half = (/** @type {number} */ m, /** @type {number} */ n) => at.push((at[m * 3] + at[n * 3]) / 2, (at[m * 3 + 1] + at[n * 3 + 1]) / 2, (at[m * 3 + 2] + at[n * 3 + 2]) / 2) / 3 - 1;
      const [ab, bc, ca] = [half(a, b), half(b, c), half(c, a)];
      next.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
    }
    faces = next;
  }
  return { positions: Float32Array.from(at), indices: Uint32Array.from(faces) };
}
