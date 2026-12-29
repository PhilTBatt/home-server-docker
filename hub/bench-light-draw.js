// @ts-check
import { boardOf, dice, throughView } from "./benchcam-draw.js";

/** @typedef {[number, number, number]} Three */
/** @typedef {{ x: number, y: number }} Spot */
/** @typedef {{ at: Three, right: Three, down: Three, ahead: Three, long: number, width: number, height: number, middle: Spot, bend: number }} Lens */
/** @typedef {{ kind: string, x?: number, y?: number, r?: number, points?: Spot[] }} Show */

/** @param {Three} a @param {Three} b */
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** @param {Three} a @returns {Three} */
const unit = (a) => {
  const long = Math.hypot(...a);
  return [a[0] / long, a[1] / long, a[2] / long];
};
/** @param {Three} a @param {Three} b @returns {Three} */
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** @param {Three} at @param {Three} to @param {number} turn @param {number} long @param {number} width @param {number} height @param {number} [bend] @returns {Lens} */
export function lensAt(at, to, turn, long, width, height, bend = 0) {
  const ahead = unit([to[0] - at[0], to[1] - at[1], to[2] - at[2]]);
  /** @type {Three} */
  const level = [Math.cos(turn), Math.sin(turn), 0];
  const by = dot(level, ahead);
  const right = unit([level[0] - ahead[0] * by, level[1] - ahead[1] * by, level[2] - ahead[2] * by]);
  return { at, right, down: cross(right, ahead), ahead, long: long * width, width, height, middle: { x: width / 2, y: height / 2 }, bend };
}

/** @param {Lens} lens @param {Three} point @returns {Spot | null} */
export function seenAt(lens, point) {
  /** @type {Three} */
  const from = [point[0] - lens.at[0], point[1] - lens.at[1], point[2] - lens.at[2]];
  const far = dot(from, lens.ahead);
  if (far <= 0) return null;
  const x = (dot(from, lens.right) / far) * lens.long;
  const y = (dot(from, lens.down) / far) * lens.long;
  const by = 1 + (lens.bend * (x * x + y * y)) / (lens.middle.x ** 2 + lens.middle.y ** 2);
  return { x: lens.middle.x + x * by, y: lens.middle.y + y * by };
}

/** @param {Lens} lens @param {number} px @param {number} py @param {number} high @returns {Spot} */
export function meets(lens, px, py, high) {
  const dx = px - lens.middle.x;
  const dy = py - lens.middle.y;
  const far = lens.middle.x ** 2 + lens.middle.y ** 2;
  let by = 1;
  if (lens.bend !== 0) for (let round = 0; round < 6; round += 1) by = 1 / (1 + (lens.bend * by * by * (dx * dx + dy * dy)) / far);
  const x = (dx * by) / lens.long;
  const y = (dy * by) / lens.long;
  const way = [0, 1, 2].map((i) => /** @type {number} */ (lens.right[i]) * x + /** @type {number} */ (lens.down[i]) * y + /** @type {number} */ (lens.ahead[i]));
  const along = (high - lens.at[2]) / /** @type {number} */ (way[2]);
  return { x: lens.at[0] + /** @type {number} */ (way[0]) * along, y: lens.at[1] + /** @type {number} */ (way[1]) * along };
}

/**
 * @param {{ camera: Lens, light: Lens, board?: { columns: number, view: number[], back: number[], high: number, strokes?: any[], slabs?: any[] } | null, room?: number, strength?: number, noise?: number, desk?: [number, number, number], blur?: number }} scene
 */
export function benchOf(scene) {
  const { camera, light, board = null, room = 0.6, strength = 0.7, noise = 3, desk = [120, 92, 66], blur = 0.12 } = scene;
  const { width, height } = camera;
  const count = width * height;
  const tone = new Float32Array(count);
  const lx = new Float32Array(count);
  const ly = new Float32Array(count);
  const paint = board === null ? null : boardOf({ columns: board.columns, desk, strokes: board.strokes ?? [], slabs: board.slabs ?? [] });
  /** @param {Spot} at */
  const over = (at) => {
    if (board === null) return null;
    const on = throughView(board.back, at.x, at.y);
    return on.x > -1.6 && on.x < board.columns + 0.6 && on.y > -1.6 && on.y < 18.6 ? on : null;
  };
  /** @type {[number, number, number]} */
  const one = [0, 0, 0];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const at = y * width + x;
      const top = board === null ? null : meets(camera, x, y, board.high);
      const on = top === null ? null : over(top);
      const point = on !== null && top !== null ? top : meets(camera, x, y, 0);
      const high = on === null || board === null ? 0 : board.high;
      if (on !== null && paint !== null) paint(on.x, on.y, one);
      else for (let c = 0; c < 3; c += 1) one[c] = /** @type {number} */ (desk[c]);
      tone[at] = (one[0] * 77 + one[1] * 150 + one[2] * 29) / 256;
      const spot = seenAt(light, [point.x, point.y, high]);
      const hidden = high === 0 && board !== null && spot !== null && over(meets(light, spot.x, spot.y, board.high)) !== null;
      lx[at] = spot === null || hidden ? -1 : spot.x / light.width;
      ly[at] = spot === null || hidden ? -1 : spot.y / light.height;
    }
  }
  let seed = 1;
  const wide = light.width / light.height;
  return {
    /** @param {Show} show @param {{ drift?: number, dx?: number }} [how] */
    photo(show, how = {}) {
      const throws = dice((seed += 7));
      const grey = new Uint8Array(count);
      for (let at = 0; at < count; at += 1) {
        const [u, v] = [/** @type {number} */ (lx[at]), /** @type {number} */ (ly[at])];
        let lit = 0;
        if (u >= 0 && v >= 0 && u <= 1 && v <= 1) {
          lit = 0.02;
          if (show.kind === "dot") {
            const r = /** @type {number} */ (show.r);
            const far = Math.hypot((u - /** @type {number} */ (show.x)) * wide, v - /** @type {number} */ (show.y)) / r;
            lit += Math.min(1, Math.max(0, (1 + blur - far) / (2 * blur)));
          }
        }
        const by = (room + strength * lit) * (how.drift ?? 1);
        grey[at] = Math.min(255, Math.max(0, /** @type {number} */ (tone[at]) * by + (throws() - 0.5) * 2 * noise));
      }
      return { grey, width, height };
    },
  };
}
