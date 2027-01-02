// @ts-check
import { ease, lookTheme } from "./wall-look-pen.js";
import { cover, pictureOf, pieces, plainCard, tonesOf } from "./wall-look-pictures.js";

/** @typedef {import("./wall-look-pen.js").Pen} Pen */
/** @typedef {import("./wall-look-pen.js").LookFrame} LookFrame */
/** @typedef {{ letters: string, title: string, cover: string | null, progressMs: number | null, durationMs: number | null, playing: boolean }} Song */
/** @typedef {{ title: string, by: string, length: string }} Line */

const pink = "#FF8FC4";
const middle = [1250, 500];
const label = 184;
const radii = [208, 247, 286];
const bins = 1500;
const full = Math.PI * 2;
/** @type {WeakMap<object, number>} */
const firstSeen = new WeakMap();

/** @param {object} draw @param {number} t @returns {number} */
export function sinceSeen(draw, t) {
  const at = firstSeen.get(draw);
  if (at === undefined || at > t) {
    firstSeen.set(draw, t);
    return 0;
  }
  return t - at;
}

/** @param {number} ms @returns {string} */
export function clock(ms) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(seconds / 60);
  const rest = String(seconds % 60).padStart(2, "0");
  return minutes < 60 ? `${minutes}:${rest}` : `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}:${rest}`;
}

/** @param {Song} song @param {number} passed @returns {number | null} */
export function progressNow(song, passed) {
  if (song.progressMs === null) return null;
  const at = song.progressMs + (song.playing ? passed * 1000 : 0);
  return song.durationMs === null ? at : Math.min(at, song.durationMs);
}

/** @param {Pen} pen @param {number} t @param {number} a @param {boolean} playing */
function rings(pen, t, a, playing) {
  const [x, y] = middle;
  const count = Math.round(9000 * pen.grains);
  if (count === 0) {
    radii.forEach((r, i) => pen.arc(x, y, r, 0, full, i === 0 ? pink : "civic", 3, a * 0.7));
    return;
  }
  pen.buffer();
  const violet = pen.colour("civic");
  const tones = [pen.pixel(pink, 0.6), pen.pixel(pink, 1.1), pen.pixel(violet, 0.7), pen.pixel(violet, 1.15), 0xffffffff];
  const reach = 370 + pen.scatter * 200;
  pen.touch(x - reach, y - reach, x + reach, y + reach);
  const beat = playing ? 1 : 0.18;
  const ways = pen.keep("rings", () => Float32Array.from({ length: bins * 2 }, (_, i) => (i % 2 ? Math.sin : Math.cos)(((i >> 1) / bins) * full)));
  const waves = Float32Array.from({ length: bins }, (_, i) => {
    const g = (i / bins) * full;
    return Math.abs(Math.sin(g * 4 + t * 2.2) * Math.sin(g * 7 - t * 1.4)) * beat;
  });
  const swell = [0, 1, 2].map((l) => 0.5 + 0.5 * Math.sin(t * 4.2 + l));
  const skip = 9000 / count;
  for (let i = 0; i < count; i++) {
    const q = (i * skip) | 0;
    const j = q & 4095;
    const l = Math.min(2, (q / 3000) | 0);
    const way = ((q % 3000) * bins / 3000) | 0;
    const b = waves[way] * swell[l];
    const r = radii[l] + b * (60 + l * 9) * pen.v[j] + pen.scatter * 200 * pen.u[j];
    pen.dot(x + ways[way * 2] * r, y + ways[way * 2 + 1] * r, pen.w[j] > 0.8 ? 3 : 2, tones[b > 0.55 && pen.v[j] > 0.8 ? 4 : (l === 0 ? 0 : 2) + (pen.u[j] > 0.5 ? 1 : 0)]);
  }
  pen.settle(a);
}

/** @param {Pen} pen @param {LookFrame} f @param {Song} song @param {number} whole */
function record(pen, f, song, whole) {
  const [x, y] = middle;
  const { a } = f;
  const image = pictureOf(pen, song.cover);
  const tones = tonesOf(song.title);
  const k = pen.k;
  pen.lamp(x, y, 640, pink, 0.2 * a * (song.playing ? 1 : 0.5));
  rings(pen, song.playing ? f.t : 0.55, a * (song.playing ? 1 : 0.6), song.playing);
  if (whole > 0.01) {
    k.save();
    k.beginPath();
    k.arc(x, y, label, 0, 7);
    k.clip();
    k.globalAlpha = a * whole;
    if (image !== null) cover(pen, image, x - label, y - label, label * 2, label * 2);
    else {
      k.drawImage(plainCard(pen, tones), 0, 0, 1, 64, x - label, y - label, label * 2, label * 2);
      for (let r = 62; r < label; r += 22) pen.arc(x, y, r, 0, full, "#FFFFFF", 1.5, 0.16 * a * whole);
    }
    k.restore();
    k.globalAlpha = 1;
    if (image === null) pen.text(song.letters, x, y + 6, 150, "#FFFFFF", a * whole, "center", 700);
  }
  pieces(pen, image, tones, (u, v) => [x + (u - 0.5) * 300, y + (v - 0.5) * 300], 5, 1500);
  pen.settle(a);
  const at = progressNow(song, sinceSeen(song, f.t));
  if (at === null) return;
  if (song.durationMs === null) return pen.text(clock(at), x, 874, 32, lookTheme.soft, a * whole, "center", 500);
  pen.meter(900, 868, 700, 12, song.durationMs === 0 ? 0 : at / song.durationMs, pink, a * whole);
  pen.text(clock(at), 880, 874, 32, lookTheme.soft, a * whole, "right", 500);
  pen.text(clock(song.durationMs), 1620, 874, 32, lookTheme.soft, a * whole, "left", 500);
}

/** @param {number} j @param {number} count @returns {{ x: number, y: number, w: number, h: number }} */
export function cardAt(j, count) {
  const w = 960 - j * 52;
  const step = Math.min(118, 500 / Math.max(1, count - 1));
  return { x: 1250 - w / 2, y: 700 - j * step, w, h: 190 };
}

/** @param {Pen} pen @param {LookFrame} f @param {Line[]} songs @param {number} whole */
function queue(pen, f, songs, whole) {
  const shown = songs.slice(0, 6);
  for (let j = shown.length - 1; j >= 0; j--) {
    const { title, by, length } = shown[j];
    const { x, y: rest, w, h } = cardAt(j, shown.length);
    const y = rest + (1 - f.a) * 60;
    const a = f.a * (1 - j * 0.1) * whole;
    const front = j === 0;
    const size = front ? 46 : 38 - j;
    const under = front ? 36 : 29;
    const inside = front ? 40 : 32;
    pen.card(x, y, w, h, Math.min(1, a * 1.1), { f: 0.97, bg: front ? "#1A1E2B" : "#121520", on: front, c: "media" });
    const right = length === "" ? 0 : pen.wide(length, front ? 34 : 30, 500, true) + 30;
    pen.text(pen.clip(title, w - inside * 2 - right, size, 700), x + inside, y + (front ? 68 : 32), size, front ? "media" : lookTheme.ink, a, "left", 700);
    pen.text(pen.clip(by, w - inside * 2, under, 500, true), x + inside, y + (front ? 133 : 72), under, front ? lookTheme.ink : lookTheme.soft, a, "left", 500, true);
    pen.text(length, x + w - inside, y + (front ? 68 : 32), front ? 34 : 30, lookTheme.soft, a, "right", 500, true);
    if (pen.scatter > 0.02) pen.grain([[x, y], [x + w, y], [x + w, y + (front ? h : 100)], [x, y + (front ? h : 100)]], pen.colour(front ? "media" : "slab"), j * 611, front ? 900 : 420, pen.scatter);
  }
  pen.settle(f.a);
}

/** @param {unknown} value @returns {boolean} */
const isTime = (value) => value === null || (typeof value === "number" && Number.isFinite(value) && value >= 0);

/** @type {import("./wall-look-pen.js").Look} */
export const look = {
  cont: 0,
  fits(_tab, draw) {
    if (draw.look === "queue") return Array.isArray(draw.songs) && draw.songs.length > 0 && draw.songs.every((one) => [one?.title, one?.by, one?.length].every((words) => typeof words === "string"));
    return draw.look === "record" && typeof draw.title === "string" && typeof draw.letters === "string" && typeof draw.playing === "boolean" && isTime(draw.progressMs) && isTime(draw.durationMs) && (draw.cover === null || typeof draw.cover === "string");
  },
  paint(pen, f) {
    const whole = pen.scatter > 0.02 ? 1 - ease(pen.scatter * 1.5) : 1;
    if (f.draws.music) sinceSeen(f.draws.music, f.t);
    const draw = /** @type {any} */ (f.draw);
    if (draw.look === "queue") queue(pen, f, draw.songs, whole);
    else record(pen, f, draw, whole);
  },
  bare(pen, f) {
    if (f.tab === "upnext") {
      for (let j = 4; j >= 0; j--) {
        const { x, y, w, h } = cardAt(j, 5);
        pen.card(x, y, w, h, f.a, { f: 0.95, c: "slab" });
      }
      return;
    }
    for (const r of [label, ...radii]) pen.arc(middle[0], middle[1], r, 0, full, "slab", 2, f.a * 0.6);
  },
  moves(f) {
    const draw = /** @type {any} */ (f.draw);
    if (draw?.look === "queue" || draw?.playing === false) return [0, 0, 0, 0];
    if (draw?.look !== "record") return null;
    if (draw.progressMs === null) return [868, 118, 1632, 882];
    if (draw.durationMs === null) return [868, 118, 1632, 904];
    return [Math.max(0, 868 - clock(draw.durationMs).length * 32), 118, 1632, 904];
  },
  rests: (f) => f.draw?.look === "queue" || f.draw?.playing === false,
};
