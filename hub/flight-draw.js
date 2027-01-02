// @ts-check
/** @typedef {[number, number, number]} Three */
/** @typedef {{ eye: Three, turn: number, tip: number, f: number, width: number, height: number }} Camera */
/** @typedef {{ at: Three, nose: number, facing: number }} Glider */

const rad = Math.PI / 180;

/** @param {number} a @param {number} b */
function speck(a, b) {
  let t = (Math.imul(a, 374761393) + Math.imul(b, 668265263)) | 0;
  t = Math.imul(t ^ (t >>> 13), 1274126177);
  return ((t ^ (t >>> 16)) >>> 0) / 4294967296;
}

/** @param {number} a @param {number} b */
function soft(a, b) {
  const x = Math.floor(a);
  const y = Math.floor(b);
  const u = a - x;
  const v = b - y;
  return (speck(x, y) * (1 - u) + speck(x + 1, y) * u) * (1 - v) + (speck(x, y + 1) * (1 - u) + speck(x + 1, y + 1) * u) * v;
}

/** @param {Camera} camera @returns {{ right: Three, down: Three, ahead: Three }} */
function facing({ turn, tip }) {
  const t = turn * rad;
  const p = tip * rad;
  return { ahead: [Math.cos(t) * Math.cos(p), Math.sin(t) * Math.cos(p), Math.sin(p)], right: [Math.sin(t), -Math.cos(t), 0], down: [Math.cos(t) * Math.sin(p), Math.sin(t) * Math.sin(p), -Math.cos(p)] };
}

/** @param {Camera} camera @param {Three} spot */
export function shownAt(camera, spot) {
  const { right, down, ahead } = facing(camera);
  const d = [spot[0] - camera.eye[0], spot[1] - camera.eye[1], spot[2] - camera.eye[2]];
  const on = (/** @type {Three} */ way) => d[0] * way[0] + d[1] * way[1] + d[2] * way[2];
  const z = on(ahead);
  return { x: (camera.width - 1) / 2 + (camera.f * on(right)) / z, y: (camera.height - 1) / 2 + (camera.f * on(down)) / z, z };
}

/** @param {Glider} glider @returns {Three[][]} */
function shapes({ at, nose, facing: way }) {
  const c = Math.cos(way * rad);
  const s = Math.sin(way * rad);
  const u = Math.cos(nose * rad);
  const v = Math.sin(nose * rad);
  const put = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => /** @type {Three} */ ([at[0] + (x * u - z * v) * c - y * s, at[1] + (x * u - z * v) * s + y * c, at[2] + x * v + z * u]);
  return [
    [put(0.11, 0, 0.012), put(0.11, 0, -0.012), put(-0.11, 0, -0.012), put(-0.11, 0, 0.012)],
    [put(0.03, 0, 0), put(0.03, 0.137, 0.03), put(-0.05, 0.137, 0.03), put(-0.05, 0, 0)],
    [put(0.03, 0, 0), put(0.03, -0.137, 0.03), put(-0.05, -0.137, 0.03), put(-0.05, 0, 0)],
    [put(-0.08, 0, 0), put(-0.11, 0, 0.05), put(-0.11, 0, 0)],
  ];
}

/** @param {Camera} camera @param {Glider | null} glider */
export function drawn(camera, glider) {
  const { width, height, f, eye } = camera;
  const { right, down, ahead } = facing(camera);
  const data = new Uint8Array(width * height);
  const walls = [[2, 0, 0], [2, 2.6, 1], [1, 1.6, 3], [1, -1.6, 2], [0, 7, 5], [0, -3, 4]];
  const way = [0, 0, 0];
  const grain = Math.round(eye[0] * 9999);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const u = (x - (width - 1) / 2) / f;
    const v = (y - (height - 1) / 2) / f;
    for (let n = 0; n < 3; n += 1) way[n] = ahead[n] + right[n] * u + down[n] * v;
    let far = Infinity;
    let wall = 0;
    for (let n = 0; n < 6; n += 1) {
      const t = (walls[n][1] - eye[walls[n][0]]) / way[walls[n][0]];
      if (t > 0.01 && t < far) {
        far = t;
        wall = walls[n][2];
      }
    }
    const a = wall >= 4 ? eye[1] + way[1] * far : eye[0] + way[0] * far;
    const b = wall < 2 ? eye[1] + way[1] * far : eye[2] + way[2] * far;
    const tile = (Math.floor(a * 3) + Math.floor(b * 3) + wall) & 1;
    data[y * width + x] = 60 + tile * 30 + soft(a * 14, b * 14) * 50 + speck(x + grain, y * 3) * 4;
  }
  if (glider === null) return data;
  for (const shape of shapes(glider)) {
    const spots = shape.map((spot) => shownAt(camera, spot));
    if (spots.some(({ z }) => z < 0.1)) continue;
    const top = Math.max(0, Math.floor(Math.min(...spots.map((s) => s.y))));
    const bottom = Math.min(height - 1, Math.ceil(Math.max(...spots.map((s) => s.y))));
    const left = Math.max(0, Math.floor(Math.min(...spots.map((s) => s.x))));
    const end = Math.min(width - 1, Math.ceil(Math.max(...spots.map((s) => s.x))));
    for (let y = top; y <= bottom; y += 1) for (let x = left; x <= end; x += 1) {
      const sides = spots.map((p, n) => {
        const q = spots[(n + 1) % spots.length];
        return (q.x - p.x) * (y - p.y) - (q.y - p.y) * (x - p.x);
      });
      if (sides.every((s) => s >= 0) || sides.every((s) => s <= 0)) data[y * width + x] = 235;
    }
  }
  return data;
}

/** @param {{ speed: number, angle: number, release: number, glide?: number, droops?: number }} how */
export function flown({ speed, angle, release, glide = 0.35, droops = 9 }) {
  /** @type {{ t: number, x: number, h: number, nose: number }[]} */
  const out = [];
  let x = 0;
  let h = release;
  let vx = speed * Math.cos(angle * rad);
  let vy = speed * Math.sin(angle * rad);
  const dt = 1 / 600;
  for (let n = 0; n < 3000; n += 1) {
    if (n % 20 === 0) out.push({ t: n * dt, x, h, nose: (Math.atan2(vy, vx) / rad) });
    if (h <= 0.02) break;
    const lift = n * dt < droops ? 9.81 * (1 - glide) * Math.min(1.4, (vx / speed) ** 2) : 0;
    vx -= 0.25 * vx * dt;
    vy += (lift - 9.81) * dt;
    x += vx * dt;
    h += vy * dt;
  }
  out.push({ ...out[out.length - 1], h: 0.02 });
  return out;
}
