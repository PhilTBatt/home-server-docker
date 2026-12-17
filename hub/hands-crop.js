// @ts-check

/**
 * @typedef {[number, number, number]} Point
 * @typedef {{ x: number, y: number, w: number, h: number }} Box
 * @typedef {{ cx: number, cy: number, size: number }} Measure
 * @typedef {{ width: number, height: number }} Picture
 */

export const cropHands = 4;
export const cropLeast = 96;
export const outSides = [192, 256, 384, 512];
export const wholeMost = 640;
export const tileOverlap = 1 / 3;
export const tileShares = [1 / 2, 1 / 4];
export const tileHands = 8;
export const palmToHand = 2.1;
export const knucklesToHand = 2.9;
export const sameWithin = 0.6;
export const heatWide = 64;
export const heatHigh = 36;
export const heatStep = 14;
export const heatLeast = 2;
export const wrist = 0;
export const indexKnuckle = 5;
export const middleKnuckle = 9;
export const middleTip = 12;
export const littleKnuckle = 17;

/**
 * @param {number} value
 * @param {number} low
 * @param {number} high
 * @returns {number}
 */
export function clamp(value, low, high) {
  return Math.min(high, Math.max(low, value));
}

/**
 * @param {Picture} picture
 * @returns {Box}
 */
export function wholeBox(picture) {
  return { x: 0, y: 0, w: picture.width, h: picture.height };
}

/**
 * @param {number} cx
 * @param {number} cy
 * @param {number} side
 * @param {Picture} picture
 * @returns {Box}
 */
export function squareAround(cx, cy, side, picture) {
  const most = Math.min(picture.width, picture.height);
  const size = Math.round(clamp(side, Math.min(cropLeast, most), most));
  const x = Math.round(clamp(cx - size / 2, 0, picture.width - size));
  const y = Math.round(clamp(cy - size / 2, 0, picture.height - size));
  return { x, y, w: size, h: size };
}

/**
 * @param {Measure} hand
 * @param {Picture} picture
 * @param {number} [grow]
 * @returns {Box}
 */
export function cropFor(hand, picture, grow = 1) {
  return squareAround(hand.cx, hand.cy, hand.size * cropHands * grow, picture);
}

/**
 * @param {Point[]} points
 * @param {Picture} picture
 * @returns {Measure}
 */
export function measureHand(points, picture) {
  let left = Infinity;
  let right = -Infinity;
  let top = Infinity;
  let bottom = -Infinity;
  for (const [x, y] of points) {
    left = Math.min(left, x * picture.width);
    right = Math.max(right, x * picture.width);
    top = Math.min(top, y * picture.height);
    bottom = Math.max(bottom, y * picture.height);
  }
  const palm = Math.hypot((points[middleKnuckle][0] - points[wrist][0]) * picture.width, (points[middleKnuckle][1] - points[wrist][1]) * picture.height);
  return { cx: (left + right) / 2, cy: (top + bottom) / 2, size: Math.max(right - left, bottom - top, palm * palmToHand) };
}

/**
 * @param {Point[]} points
 * @param {Picture} picture
 * @returns {number}
 */
export function spanPixels(points, picture) {
  return Math.hypot((points[middleTip][0] - points[wrist][0]) * picture.width, (points[middleTip][1] - points[wrist][1]) * picture.height);
}

/**
 * @param {Point[]} points
 * @param {Picture} picture
 * @returns {number}
 */
export function handPixels(points, picture) {
  const palm = Math.hypot((points[middleKnuckle][0] - points[wrist][0]) * picture.width, (points[middleKnuckle][1] - points[wrist][1]) * picture.height);
  const knuckles = Math.hypot((points[littleKnuckle][0] - points[indexKnuckle][0]) * picture.width, (points[littleKnuckle][1] - points[indexKnuckle][1]) * picture.height);
  return Math.max(spanPixels(points, picture), palm * palmToHand, knuckles * knucklesToHand);
}

/**
 * @param {Box} box
 * @returns {{ width: number, height: number }}
 */
export function outSize(box) {
  if (box.w !== box.h) {
    const scale = Math.min(1, wholeMost / Math.max(box.w, box.h));
    return { width: Math.max(1, Math.round(box.w * scale)), height: Math.max(1, Math.round(box.h * scale)) };
  }
  const side = outSides.find((one) => one >= box.w) ?? outSides[outSides.length - 1];
  return { width: side, height: side };
}

/**
 * @param {Point} point
 * @param {Box} box
 * @param {Picture} picture
 * @returns {Point}
 */
export function toPicture(point, box, picture) {
  return [(box.x + point[0] * box.w) / picture.width, (box.y + point[1] * box.h) / picture.height, (point[2] * box.w) / picture.width];
}

/**
 * @param {number} length
 * @param {number} side
 * @param {number} overlap
 * @returns {number[]}
 */
export function tileStarts(length, side, overlap = tileOverlap) {
  if (side >= length) return [0];
  const count = Math.ceil((length - side) / (side * (1 - overlap))) + 1;
  const starts = [];
  for (let index = 0; index < count; index += 1) starts.push(Math.round(((length - side) * index) / (count - 1)));
  return starts;
}

/**
 * @param {Picture} picture
 * @param {number} side
 * @param {number} [overlap]
 * @returns {Box[]}
 */
export function tilesOf(picture, side, overlap = tileOverlap) {
  const size = Math.round(clamp(side, 1, Math.min(picture.width, picture.height)));
  const tiles = [];
  for (const y of tileStarts(picture.height, size, overlap)) for (const x of tileStarts(picture.width, size, overlap)) tiles.push({ x, y, w: size, h: size });
  return tiles;
}

/**
 * @param {Picture} picture
 * @returns {Box[][]}
 */
export function tileLevels(picture) {
  const short = Math.min(picture.width, picture.height);
  return tileShares.map((share) => tilesOf(picture, Math.max(cropLeast, short * share)));
}

/**
 * @param {Picture} picture
 * @param {number} expectHand
 * @returns {number}
 */
export function levelFor(picture, expectHand) {
  if (!(expectHand > 0)) return -1;
  const short = Math.min(picture.width, picture.height);
  const wanted = expectHand * tileHands;
  if (wanted >= short * 0.75) return -1;
  let best = 0;
  for (let index = 1; index < tileShares.length; index += 1) if (Math.abs(short * tileShares[index] - wanted) < Math.abs(short * tileShares[best] - wanted)) best = index;
  return best;
}

/**
 * @param {Measure} a
 * @param {Measure} b
 * @returns {boolean}
 */
export function sameHand(a, b) {
  return Math.hypot(a.cx - b.cx, a.cy - b.cy) < Math.max(a.size, b.size) * sameWithin;
}

/**
 * @param {Point[]} points
 * @returns {boolean}
 */
export function cutOff(points) {
  return points.some(([x, y]) => x < 0 || x > 1 || y < 0 || y > 1);
}

/**
 * @param {ArrayLike<number>} pixels
 * @returns {Uint8Array}
 */
export function greyOf(pixels) {
  const grey = new Uint8Array(Math.floor(pixels.length / 4));
  for (let index = 0; index < grey.length; index += 1) grey[index] = (pixels[index * 4] * 2 + pixels[index * 4 + 1] * 5 + pixels[index * 4 + 2]) >> 3;
  return grey;
}

/**
 * @param {Uint8Array | null} before
 * @param {Uint8Array} next
 * @param {number} [step]
 * @returns {Uint8Array}
 */
export function heatOf(before, next, step = heatStep) {
  const heat = new Uint8Array(next.length);
  if (before === null || before.length !== next.length) return heat;
  for (let index = 0; index < next.length; index += 1) heat[index] = Math.abs(next[index] - before[index]) >= step ? 1 : 0;
  return heat;
}

/**
 * @param {Box[]} tiles
 * @param {Uint8Array} heat
 * @param {Picture} picture
 * @param {(index: number) => boolean} [skip]
 * @param {number} [wide]
 * @param {number} [high]
 * @returns {number}
 */
export function hottest(tiles, heat, picture, skip = () => false, wide = heatWide, high = heatHigh) {
  let best = -1;
  let bestShare = 0;
  for (let index = 0; index < tiles.length; index += 1) {
    const tile = tiles[index];
    if (skip(index) || (tile.w >= picture.width && tile.h >= picture.height)) continue;
    const left = Math.floor((tile.x / picture.width) * wide);
    const right = Math.min(wide, Math.ceil(((tile.x + tile.w) / picture.width) * wide));
    const top = Math.floor((tile.y / picture.height) * high);
    const bottom = Math.min(high, Math.ceil(((tile.y + tile.h) / picture.height) * high));
    let hot = 0;
    for (let y = top; y < bottom; y += 1) for (let x = left; x < right; x += 1) hot += heat[y * wide + x];
    const cells = Math.max(1, (right - left) * (bottom - top));
    if (hot >= heatLeast && hot / cells > bestShare) {
      best = index;
      bestShare = hot / cells;
    }
  }
  return best;
}
