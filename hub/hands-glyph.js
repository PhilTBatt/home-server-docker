// @ts-check

/**
 * @typedef {[number, number, number]} Point
 * @typedef {[number, number][]} Pose
 * @typedef {{ pose: Pose, x: number, y: number, at: number }} Key
 * @typedef {{ hands: Point[][], mode: "asleep" | "waking" | "aim" | "pinch" | "grab" | "stretch", waking: number }} GlyphFrame
 * @typedef {import("./hands-practice.js").StepId} StepId
 */

/** @type {Pose} */
export const openPose = [
  [0.5, 0.95],
  [0.36, 0.86], [0.25, 0.74], [0.17, 0.62], [0.1, 0.52],
  [0.38, 0.55], [0.35, 0.38], [0.33, 0.27], [0.32, 0.17],
  [0.5, 0.52], [0.5, 0.34], [0.5, 0.22], [0.5, 0.11],
  [0.61, 0.55], [0.64, 0.39], [0.65, 0.28], [0.66, 0.19],
  [0.71, 0.62], [0.77, 0.5], [0.8, 0.42], [0.83, 0.34],
];
/** @type {Pose} */
export const pinchPose = [
  [0.5, 0.95],
  [0.36, 0.86], [0.27, 0.74], [0.24, 0.6], [0.27, 0.47],
  [0.38, 0.55], [0.33, 0.42], [0.29, 0.4], [0.28, 0.46],
  [0.5, 0.52], [0.5, 0.34], [0.5, 0.22], [0.5, 0.11],
  [0.61, 0.55], [0.64, 0.39], [0.65, 0.28], [0.66, 0.19],
  [0.71, 0.62], [0.77, 0.5], [0.8, 0.42], [0.83, 0.34],
];
/** @type {Pose} */
export const fistPose = [
  [0.5, 0.95],
  [0.36, 0.86], [0.3, 0.74], [0.36, 0.64], [0.46, 0.62],
  [0.38, 0.55], [0.37, 0.45], [0.39, 0.52], [0.4, 0.6],
  [0.5, 0.52], [0.5, 0.42], [0.51, 0.5], [0.51, 0.59],
  [0.61, 0.55], [0.62, 0.45], [0.62, 0.53], [0.61, 0.61],
  [0.71, 0.62], [0.73, 0.53], [0.72, 0.6], [0.7, 0.66],
];
export const glyphScale = 0.6;
export const pairScale = 0.4;
export const glyphLoopMs = 2_400;

/** @type {Record<StepId, { mode: GlyphFrame["mode"], keys: Key[], mirror: boolean }>} */
export const glyphs = {
  wake: { mode: "waking", mirror: false, keys: [{ pose: openPose, x: 0.5, y: 0.5, at: 0 }, { pose: openPose, x: 0.5, y: 0.5, at: 1 }] },
  corners: {
    mode: "aim",
    mirror: false,
    keys: [
      { pose: openPose, x: 0.3, y: 0.32, at: 0 }, { pose: openPose, x: 0.7, y: 0.32, at: 0.25 }, { pose: openPose, x: 0.7, y: 0.68, at: 0.5 }, { pose: openPose, x: 0.3, y: 0.68, at: 0.75 }, { pose: openPose, x: 0.3, y: 0.32, at: 1 },
    ],
  },
  tap: { mode: "pinch", mirror: false, keys: [{ pose: openPose, x: 0.5, y: 0.5, at: 0 }, { pose: openPose, x: 0.5, y: 0.5, at: 0.3 }, { pose: pinchPose, x: 0.5, y: 0.5, at: 0.45 }, { pose: openPose, x: 0.5, y: 0.5, at: 0.6 }, { pose: openPose, x: 0.5, y: 0.5, at: 1 }] },
  hold: { mode: "pinch", mirror: false, keys: [{ pose: openPose, x: 0.5, y: 0.5, at: 0 }, { pose: pinchPose, x: 0.5, y: 0.5, at: 0.15 }, { pose: pinchPose, x: 0.5, y: 0.5, at: 0.8 }, { pose: openPose, x: 0.5, y: 0.5, at: 0.95 }, { pose: openPose, x: 0.5, y: 0.5, at: 1 }] },
  grab: { mode: "grab", mirror: false, keys: [{ pose: openPose, x: 0.3, y: 0.5, at: 0 }, { pose: fistPose, x: 0.3, y: 0.5, at: 0.2 }, { pose: fistPose, x: 0.7, y: 0.5, at: 0.7 }, { pose: openPose, x: 0.7, y: 0.5, at: 0.85 }, { pose: openPose, x: 0.7, y: 0.5, at: 1 }] },
  throw: { mode: "grab", mirror: false, keys: [{ pose: fistPose, x: 0.28, y: 0.5, at: 0 }, { pose: fistPose, x: 0.28, y: 0.5, at: 0.3 }, { pose: fistPose, x: 0.55, y: 0.5, at: 0.5 }, { pose: openPose, x: 0.74, y: 0.5, at: 0.62 }, { pose: openPose, x: 0.76, y: 0.5, at: 1 }] },
  flick: { mode: "aim", mirror: false, keys: [{ pose: openPose, x: 0.3, y: 0.5, at: 0 }, { pose: openPose, x: 0.3, y: 0.5, at: 0.4 }, { pose: openPose, x: 0.72, y: 0.5, at: 0.55 }, { pose: openPose, x: 0.72, y: 0.5, at: 1 }] },
  stretch: { mode: "stretch", mirror: true, keys: [{ pose: openPose, x: 0.36, y: 0.5, at: 0 }, { pose: pinchPose, x: 0.36, y: 0.5, at: 0.2 }, { pose: pinchPose, x: 0.2, y: 0.5, at: 0.75 }, { pose: openPose, x: 0.2, y: 0.5, at: 0.9 }, { pose: openPose, x: 0.2, y: 0.5, at: 1 }] },
  sleep: { mode: "asleep", mirror: false, keys: [{ pose: openPose, x: 0.5, y: 0.45, at: 0 }, { pose: openPose, x: 0.5, y: 0.45, at: 0.25 }, { pose: openPose, x: 0.5, y: 1.3, at: 0.7 }, { pose: openPose, x: 0.5, y: 1.3, at: 1 }] },
};

/**
 * @param {Pose} from
 * @param {Pose} to
 * @param {number} share
 * @returns {Pose}
 */
export function blend(from, to, share) {
  return from.map(([x, y], at) => [x + (to[at][0] - x) * share, y + (to[at][1] - y) * share]);
}

/**
 * @param {Pose} pose
 * @param {number} x
 * @param {number} y
 * @param {boolean} flipped
 * @param {number} [scale]
 * @returns {Point[]}
 */
export function placed(pose, x, y, flipped, scale = glyphScale) {
  return pose.map(([px, py]) => [x + (flipped ? 0.5 - px : px - 0.5) * scale, y + (py - 0.5) * scale, 0]);
}

/**
 * @param {StepId} id
 * @param {number} ms
 * @returns {GlyphFrame}
 */
export function glyphFrame(id, ms) {
  const glyph = glyphs[id];
  const at = (((ms % glyphLoopMs) + glyphLoopMs) % glyphLoopMs) / glyphLoopMs;
  let before = glyph.keys[0];
  let after = glyph.keys[glyph.keys.length - 1];
  for (let index = 0; index + 1 < glyph.keys.length; index += 1) {
    if (at >= glyph.keys[index].at && at <= glyph.keys[index + 1].at) {
      before = glyph.keys[index];
      after = glyph.keys[index + 1];
      break;
    }
  }
  const gap = after.at - before.at;
  const raw = gap > 0 ? (at - before.at) / gap : 0;
  const share = raw * raw * (3 - 2 * raw);
  const pose = blend(before.pose, after.pose, share);
  const x = before.x + (after.x - before.x) * share;
  const y = before.y + (after.y - before.y) * share;
  const scale = glyph.mirror ? pairScale : glyphScale;
  const hands = [placed(pose, x, y, false, scale)];
  if (glyph.mirror) hands.push(placed(pose, 1 - x, y, true, scale));
  return { hands, mode: glyph.mode, waking: id === "wake" ? at : 0 };
}
