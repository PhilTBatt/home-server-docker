// @ts-check

/** @typedef {{ x: number, y: number }} Spot */
/** @typedef {[number, number, number]} Rgb */
/** @typedef {{ line: Spot[], thick: number, colour: Rgb }} Stroke */
/** @typedef {{ x0: number, y0: number, x1: number, y1: number, colour: Rgb }} Slab */
/** @typedef {{ columns: number, face?: Rgb, hole?: Rgb, desk?: Rgb, group?: boolean, rails?: { top: Spot, bottom: Spot }, strokes?: Stroke[], slabs?: Slab[], print?: Rgb | null }} Drawing */

const heights = [0, 1, 3, 4, 5, 6, 7, 10, 11, 12, 13, 14, 16, 17];
const holeHalf = 0.22;

/** @param {number} seed */
export function dice(seed) {
  let at = seed >>> 0;
  return () => {
    at = (Math.imul(at, 1664525) + 1013904223) >>> 0;
    return at / 4294967296;
  };
}

/** @param {Drawing} drawing @param {string} hole @returns {Spot} */
export function spotIn(drawing, hole) {
  const names = ["bn", "bp", "j", "i", "h", "g", "f", "e", "d", "c", "b", "a", "tn", "tp"];
  const row = names.indexOf(hole.replace(/\d+$/, ""));
  const off = row < 2 ? drawing.rails?.top : row > 11 ? drawing.rails?.bottom : undefined;
  return { x: Number(/\d+$/.exec(hole)?.[0]) - 1 + (off?.x ?? 0), y: /** @type {number} */ (heights[row]) + (off?.y ?? 0) };
}

/** @param {Stroke} stroke */
function boxOf(stroke) {
  const xs = stroke.line.map((spot) => spot.x);
  const ys = stroke.line.map((spot) => spot.y);
  return { x0: Math.min(...xs) - stroke.thick, y0: Math.min(...ys) - stroke.thick, x1: Math.max(...xs) + stroke.thick, y1: Math.max(...ys) + stroke.thick };
}

/** @param {Stroke} stroke @param {number} x @param {number} y */
function onStroke(stroke, x, y) {
  let best = Infinity;
  for (let index = 1; index < stroke.line.length; index += 1) {
    const a = /** @type {Spot} */ (stroke.line[index - 1]);
    const b = /** @type {Spot} */ (stroke.line[index]);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const by = Math.min(1, Math.max(0, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(x - a.x - dx * by, y - a.y - dy * by));
  }
  return best / stroke.thick;
}

/** @param {Drawing} drawing @returns {(x: number, y: number, into: Rgb) => void} */
export function boardOf(drawing) {
  const face = drawing.face ?? [236, 238, 240];
  const hole = drawing.hole ?? [38, 40, 46];
  const desk = drawing.desk ?? [120, 92, 66];
  const { columns } = drawing;
  const strokes = (drawing.strokes ?? []).map((stroke) => ({ stroke, box: boxOf(stroke) }));
  const top = drawing.rails?.top ?? { x: 0, y: 0 };
  const bottom = drawing.rails?.bottom ?? { x: 0, y: 0 };
  /** @param {Rgb} into @param {Rgb} colour @param {number} by */
  const put = (into, colour, by) => {
    into[0] = colour[0] * by;
    into[1] = colour[1] * by;
    into[2] = colour[2] * by;
  };
  return (x, y, into) => {
    for (let index = strokes.length - 1; index >= 0; index -= 1) {
      const { stroke, box } = /** @type {{ stroke: Stroke, box: { x0: number, y0: number, x1: number, y1: number } }} */ (strokes[index]);
      if (x < box.x0 || x > box.x1 || y < box.y0 || y > box.y1) continue;
      const by = onStroke(stroke, x, y);
      if (by <= 1) return put(into, stroke.colour, 1 - 0.35 * by * by);
    }
    for (const slab of drawing.slabs ?? []) if (x >= slab.x0 && x <= slab.x1 && y >= slab.y0 && y <= slab.y1) return put(into, slab.colour, 1);
    if (x < -1.8 || y < -1.5 || x > columns + 0.8 || y > 18.5) return put(into, desk, 1);
    if (Math.abs(y - 8.5) < 0.6) return put(into, face, 0.86);
    const row = Math.round(y);
    const main = (row >= 3 && row <= 7) || (row >= 10 && row <= 14);
    if (main && drawing.print !== null && (Math.abs(x + 1.05) < 0.14 || Math.abs(x - columns - 0.05) < 0.14) && Math.abs(Math.abs(y - row) - 0.1) < 0.06) return put(into, drawing.print ?? [120, 122, 126], 1);
    const off = main ? null : y < 2.5 ? top : bottom;
    const height = off === null ? row : Math.round(y - off.y);
    if (off !== null && height !== 0 && height !== 1 && height !== 16 && height !== 17) return put(into, face, 1);
    const column = Math.round(x - (off?.x ?? 0));
    if (column >= 0 && column < columns && !(off !== null && drawing.group === true && column % 6 === 5) && Math.abs(y - height - (off?.y ?? 0)) <= holeHalf && Math.abs(x - (off?.x ?? 0) - column) <= holeHalf) return put(into, hole, 1);
    return put(into, face, 1);
  };
}

/** @param {number[]} h @param {number} x @param {number} y @returns {Spot} */
export function throughView(h, x, y) {
  const w = /** @type {number} */ (h[6]) * x + /** @type {number} */ (h[7]) * y + 1;
  return { x: (/** @type {number} */ (h[0]) * x + /** @type {number} */ (h[1]) * y + /** @type {number} */ (h[2])) / w, y: (/** @type {number} */ (h[3]) * x + /** @type {number} */ (h[4]) * y + /** @type {number} */ (h[5])) / w };
}

/** @param {number} pitch @param {Spot} at @param {number} turn @param {number} [lean] @returns {number[]} */
export function viewOf(pitch, at, turn, lean = 0) {
  const c = Math.cos(turn) * pitch;
  const s = Math.sin(turn) * pitch;
  return [c + at.x * lean, -s, at.x, s + at.y * lean, c, at.y, lean, 0, 1];
}

/**
 * @param {Drawing} drawing @param {number[]} view @param {number} width @param {number} height
 * @param {{ light?: number, slope?: number, noise?: number, seed?: number, soft?: number }} [how]
 */
export function photograph(drawing, view, width, height, how = {}) {
  const paint = boardOf(drawing);
  const [a, b, c, d, e, f, g, i] = /** @type {[number, number, number, number, number, number, number, number]} */ (view);
  const back = [e - f * i, c * i - b, b * f - c * e, f * g - d, a - c * g, c * d - a * f, d * i - e * g, b * g - a * i, a * e - b * d];
  const [p, q, r, s, t, u, v, w, z] = /** @type {[number, number, number, number, number, number, number, number, number]} */ (back);
  const data = new Uint8ClampedArray(width * height * 4);
  const throws = dice(how.seed ?? 1);
  const light = how.light ?? 1;
  const slope = how.slope ?? 0;
  const noise = how.noise ?? 0;
  const soft = how.soft ?? 0.25;
  /** @type {Rgb} */
  const one = [0, 0, 0];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let red = 0;
      let green = 0;
      let blue = 0;
      for (let k = 0; k < 2; k += 1) {
        const px = x + (k === 0 ? soft : -soft);
        const py = y + (k === 0 ? -soft : soft);
        const by = 1 / (v * px + w * py + z);
        paint((p * px + q * py + r) * by, (s * px + t * py + u) * by, one);
        red += one[0];
        green += one[1];
        blue += one[2];
      }
      const lit = (light * (1 + slope * (x / width - 0.5))) / 2;
      const off = noise === 0 ? 0 : (throws() - 0.5) * 2 * noise;
      const at = (y * width + x) * 4;
      data[at] = red * lit + off;
      data[at + 1] = green * lit + off;
      data[at + 2] = blue * lit + off;
      data[at + 3] = 255;
    }
  }
  return data;
}

/**
 * @param {Drawing} drawing @param {number} scale @param {number} width @param {number} height
 * @param {{ strokes?: Stroke[], slabs?: Slab[], under?: Float32Array, light?: number, slope?: number, noise?: number, seed?: number }} [how]
 */
export function laidFlat(drawing, scale, width, height, how = {}) {
  const base = how.under ?? new Float32Array(width * height * 3);
  /** @type {Rgb} */
  const one = [0, 0, 0];
  /** @param {Float32Array} into @param {(x: number, y: number, into: Rgb) => void} paint @param {number} x0 @param {number} y0 @param {number} x1 @param {number} y1 */
  const fill = (into, paint, x0, y0, x1, y1) => {
    for (let y = Math.max(0, y0); y < Math.min(height, y1); y += 1) {
      for (let x = Math.max(0, x0); x < Math.min(width, x1); x += 1) {
        const at = (y * width + x) * 3;
        for (let c = 0; c < 3; c += 1) into[at + c] = 0;
        for (const off of [-0.25, 0.25]) {
          paint((x + 0.5 + off) / scale - 2, (y + 0.5 - off) / scale - 2, one);
          for (let c = 0; c < 3; c += 1) into[at + c] += /** @type {number} */ (one[c]) / 2;
        }
      }
    }
  };
  if (how.under === undefined) fill(base, boardOf(drawing), 0, 0, width, height);
  const strokes = how.strokes ?? [];
  const slabs = how.slabs ?? [];
  const shown = strokes.length + slabs.length === 0 ? base : base.slice();
  const paint = boardOf({ ...drawing, strokes: [...(drawing.strokes ?? []), ...strokes], slabs: [...slabs, ...(drawing.slabs ?? [])] });
  for (const box of [...strokes.map(boxOf), ...slabs]) {
    fill(shown, paint, Math.floor((box.x0 + 2) * scale) - 1, Math.floor((box.y0 + 2) * scale) - 1, Math.ceil((box.x1 + 2) * scale) + 1, Math.ceil((box.y1 + 2) * scale) + 1);
  }
  const data = new Uint8ClampedArray(width * height * 4);
  const throws = dice(how.seed ?? 1);
  const noise = how.noise ?? 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const lit = (how.light ?? 1) * (1 + (how.slope ?? 0) * (x / width - 0.5));
      const off = noise === 0 ? 0 : (throws() - 0.5) * 2 * noise;
      const at = y * width + x;
      for (let c = 0; c < 3; c += 1) data[at * 4 + c] = /** @type {number} */ (shown[at * 3 + c]) * lit + off;
      data[at * 4 + 3] = 255;
    }
  }
  return { data, base };
}
