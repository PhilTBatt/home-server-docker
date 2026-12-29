// @ts-check
import { penOn } from "./app-thumbs.js";
import { endOf, gap, start } from "./train-line.js";

/** @typedef {import("./train-line.js").Line} Line */

const [green, violet, amber, soft] = ["#5CE8A4", "#A48BFF", "#FFC857", "#B3BBCB"];
const [yaw, tip] = [-0.82, 0.75];
const mix = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ t) => a + (b - a) * t;

/**
 * @param {CanvasRenderingContext2D} k
 * @param {string} words
 * @param {number} x
 * @param {number} y
 * @param {{ size: number, colour: string, align: CanvasTextAlign, a: number, body?: boolean }} how
 */
function word(k, words, x, y, { size, colour, align, a, body = false }) {
  k.font = body ? `600 ${size}px "Sora", sans-serif` : `700 ${size}px "Chakra Petch", sans-serif`;
  Object.assign(k, { textAlign: align, textBaseline: "middle", globalAlpha: a, lineJoin: "round", lineWidth: 5, strokeStyle: "rgba(9,10,18,.9)", fillStyle: colour });
  k.strokeText(words, x, y);
  k.fillText(words, x, y);
  k.globalAlpha = 1;
}

/**
 * @param {HTMLCanvasElement} canvas
 * @param {Line} line
 * @param {{ wide: number, tall: number, low: number, high: number, sharp: number, p: number, x: number, held: boolean }} at
 * @returns {{ x: number, y: number, ux: number, uy: number } | null}
 */
export function drawTrack(canvas, line, { wide, tall, low, high, sharp, p, x, held }) {
  const k = canvas.getContext("2d");
  if (k === null) return null;
  const [w, h] = [Math.round(wide * sharp), Math.round(tall * sharp)];
  if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
  const pen = penOn(k, (a, b) => Object.assign(document.createElement("canvas"), { width: a, height: b }));
  const { stops, off } = line;
  const last = endOf(line);
  const tone = off ? soft : line.late ? amber : green;
  const join = stops.findIndex((one) => one.then !== null);
  const big = Math.min(wide / (last + 5.2), (high - 60) / (last + 3));
  const S = mix(low / 7.6, big, p);
  const fine = mix(0.62, 0.8, p);
  k.setTransform(sharp * fine, 0, 0, sharp * fine, 0, 0);
  k.clearRect(0, 0, wide / fine, tall / fine);
  pen.camera(yaw, tip, S / fine, 0, 0);
  const [mx, my] = pen.project([mix(x + 0.6, (start + last) / 2 + 0.22, p), 0, mix(0.8, 0, p)]);
  pen.view.ox = mix(wide * 0.75, wide * 0.5, p) / fine - mx;
  pen.view.oy = mix(low * 0.55, high * 0.6, p) / fine - my;
  const glow = pen.project([x, 0, 0.6]);
  pen.lamp(glow[0], glow[1], (S * 5) / fine, tone, 0.24);
  pen.begin();
  const [left, right] = [start - 1.3, last + 1.3];
  const long = right - left;
  pen.box(left, -0.95, -0.35, long, 2.9, 0.35, "slab", { L: -2, fl: 0.7 });
  for (let i = 0; i <= long / 0.62; i++) pen.wire([[left + 0.2 + i * 0.62, -0.62, 0.02], [left + 0.2 + i * 0.62, 0.62, 0.02]], "post", 2, { L: -1, plain: 1, a: 0.8 });
  for (const y of [-0.42, 0.42]) pen.wire([[left, y, 0.05], [right, y, 0.05]], "line", 2, { L: -1, plain: 1, a: 0.8 });
  const turn = join === -1 ? last : join * gap;
  if (!off) {
    pen.wire([[start - 1, 0, 0.08], [Math.min(x, turn), 0, 0.08]], tone, 6, { L: -0.5 });
    if (x > turn) pen.wire([[turn, 0, 0.08], [x, 0, 0.08]], violet, 6, { L: -0.5 });
  }
  const second = (/** @type {number} */ i) => join !== -1 && i > join;
  stops.forEach((_, i) => {
    const X = i * gap;
    const here = Math.abs(x - X) < 0.5;
    pen.box(X - 0.78, 0.95, 0, 1.56, 0.85, 0.3, off ? "slab" : i === join ? "next" : second(i) ? violet : tone, { L: 1, fl: here ? 1.9 : 1 });
    pen.wire([[X + 0.6, 1.6, 0.3], [X + 0.6, 1.6, 1.7]], "post", 2.4, { L: 2, plain: 1 });
    pen.ball([X + 0.6, 1.6, 1.75], 0.12, "next", { L: 2, glow: here ? 9 : 5 });
  });
  const body = off ? "bad" : join !== -1 && x > turn + 0.3 ? violet : tone;
  for (const [from, win] of [[-1.72, 5], [0.04, 6]]) pen.box(x + from, -0.5, 0.2, 1.68, 1, 1.15, body, { win, L: 3, fl: held ? 1.9 : 1.4, a: off ? 0.5 : 1 });
  pen.ball([x + 1.74, 0, 0.5], 0.1, "#FFF0C4", { L: 4, glow: 7 });
  pen.end(1);
  const seen = Math.max(0, Math.min(1, (p - 0.5) / 0.5));
  if (seen > 0) stops.forEach((one, i) => {
    const X = i * gap;
    const size = (Math.abs(x - X) < 0.9 ? 16 : 14.5) / fine;
    const colour = off ? soft : i === join ? amber : second(i) ? violet : green;
    const pad = 9 / fine;
    const [ax, ay] = pen.project([X, 2.15, 0]);
    k.font = `700 ${size}px "Chakra Petch", sans-serif`;
    const time = k.measureText(one.time).width;
    k.font = `600 ${size * 0.95}px "Sora", sans-serif`;
    const over = Math.max(0, ax + pad * 1.7 + time + k.measureText(one.name).width - (wide - 7) / fine);
    word(k, one.time, ax + pad - over, ay + 4 / fine, { size, colour, align: "left", a: seen });
    word(k, one.name, ax + pad * 1.7 + time - over, ay + 4 / fine, { size: size * 0.95, colour: "#F6F4F0", align: "left", a: seen, body: true });
  });
  const c = pen.project([x, 0, 0.7]);
  const d = pen.project([x + 1, 0, 0.7]);
  return { x: c[0] * fine, y: c[1] * fine, ux: (d[0] - c[0]) * fine, uy: (d[1] - c[1]) * fine };
}
