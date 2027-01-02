// @ts-check
import { robotsFrame, whenItChanges } from "./robots-frame.js";
import { radians } from "./wall-turned.js";
import { lookTheme } from "./wall-look-pen.js";

/** @typedef {import("./wall-look-pen.js").Pen} Pen */
/** @typedef {import("./wall-look-pen.js").LookFrame} LookFrame */
/** @typedef {{ look: "family", gens: number, upto: number, lanes: number, nodes: number[][], scores: [number, string][] }} Family */

export const left = 790;
export const right = 1770;
export const top = 290;
export const bottom = 870;
export const growSeconds = 14;
export const holdSeconds = 6;
export const mostNodes = 240;
export const mostLanes = 12;
export const mostWalks = 12;
export const mostParts = 40;
export const familyTab = "familytree";
export const loadingWords = "Getting them ready";
export const cantWords = "This screen can’t draw them moving";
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

/** @param {Family} draw @param {number} seconds @param {boolean} still @returns {number} */
export function grownTo(draw, seconds, still) {
  if (still || draw.upto === 0) return draw.upto;
  const into = seconds % (growSeconds + holdSeconds);
  return Math.min(draw.upto, (draw.upto * into) / growSeconds);
}

/** @param {Family} draw @param {number[]} node @returns {[number, number]} */
export function placeOf(draw, node) {
  const lane = (bottom - top) / draw.lanes;
  return [left + (node[0] / draw.gens) * (right - left), top + node[1] * lane + lane * 0.88 - node[3] * lane * 0.76];
}

/** @param {Family} draw @param {number} generation @returns {string} */
export function scoreAt(draw, generation) {
  let found = "";
  for (const [at, words] of draw.scores) if (at <= generation) found = words;
  return found;
}

/** @param {unknown} value @returns {value is number} */
const whole = (value) => typeof value === "number" && Number.isInteger(value) && value >= 0;

/** @param {Pen} pen @param {number} lanes @param {number} a */
function rails(pen, lanes, a) {
  const lane = (bottom - top) / lanes;
  for (let at = 0; at < lanes; at++) pen.line([[left, top + at * lane + lane * 0.88], [right, top + at * lane + lane * 0.88]], "slab", 2, a * 0.5, { flat: true });
}

/** @param {unknown} value @returns {value is Record<string, any>} */
const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);

/** @param {unknown} robot @returns {boolean} */
const isRobot = (robot) => isObject(robot) && robot.v === 1 && Array.isArray(robot.parts) && robot.parts.length >= 1 && robot.parts.length <= mostParts && Array.isArray(robot.joints) && isObject(robot.brain);

/** @param {Record<string, any>} draw @returns {boolean} */
export function moves(draw) {
  return draw.look === "walk" || draw.look === "drive";
}

/** @param {Record<string, any>} draw @returns {boolean} */
function movesFit(draw) {
  if (draw.look === "drive") return typeof draw.key === "string" && /^[0-9a-f]{8}$/.test(draw.key) && isRobot(draw.robot) && isObject(draw.controls) && (draw.gait === null || isObject(draw.gait));
  if (typeof draw.run !== "string" || typeof draw.going !== "boolean" || !whole(draw.gens) || !whole(draw.from) || !isRobot(draw.base) || !isObject(draw.settings)) return false;
  if (!Array.isArray(draw.walks) || draw.walks.length < 1 || draw.walks.length > mostWalks || draw.from >= draw.walks.length) return false;
  return draw.walks.every((one) => isObject(one) && typeof one.id === "string" && whole(one.gen) && whole(one.until) && Array.isArray(one.brain) && Array.isArray(one.body) && typeof one.said === "string" && one.said.length <= 40 && typeof one.fell === "string" && one.fell.length <= 40 && isObject(one.out));
}

/** @param {Pen} pen @param {LookFrame} f */
function paintMoving(pen, f) {
  const draw = /** @type {Record<string, any>} */ (f.draw);
  const frame = robotsFrame();
  whenItChanges(pen.again);
  const state = frame?.show(draw, f.a) ?? "loading";
  frame?.turn(radians(f.look), f.still);
  if (state === "ready") return;
  const tree = f.draws[familyTab];
  if (state === "cant" && tree !== undefined && tree !== null && look.fits(familyTab, tree)) {
    look.paint(pen, { ...f, draw: tree, still: true });
    pen.text(cantWords, left, bottom + 24, 28, lookTheme.soft, f.a, "left", 600);
    return;
  }
  pen.text(state === "cant" ? cantWords : loadingWords, (left + right) / 2, (top + bottom) / 2, 34, lookTheme.soft, f.a, "center", 600);
}

/** @type {import("./wall-look-pen.js").Look} */
export const look = {
  cont: 0,
  fits(_tab, draw) {
    if (moves(draw)) return movesFit(draw);
    if (draw.look !== "family" || !whole(draw.gens) || draw.gens < 1 || draw.gens > 9999 || !whole(draw.upto) || draw.upto > draw.gens || !whole(draw.lanes) || draw.lanes < 1 || draw.lanes > mostLanes) return false;
    if (!Array.isArray(draw.nodes) || draw.nodes.length < 1 || draw.nodes.length > mostNodes || !Array.isArray(draw.scores) || draw.scores.length > 80) return false;
    if (!draw.scores.every((/** @type {unknown} */ one) => Array.isArray(one) && one.length === 2 && whole(one[0]) && typeof one[1] === "string" && one[1].length <= 24)) return false;
    return draw.nodes.every((/** @type {unknown} */ node, /** @type {number} */ index) => Array.isArray(node) && node.length === 5 && whole(node[0]) && node[0] <= draw.gens && whole(node[1]) && node[1] < draw.lanes && Number.isInteger(node[2]) && node[2] >= -1 && node[2] < index && typeof node[3] === "number" && node[3] >= 0 && node[3] <= 1 && (node[4] === 0 || node[4] === 1));
  },
  left: () => robotsFrame()?.left(),
  paint(pen, f) {
    if (f.draw !== null && moves(f.draw)) return paintMoving(pen, f);
    if (f.a >= 1) robotsFrame()?.left();
    const draw = /** @type {Family} */ (/** @type {unknown} */ (f.draw));
    const a = f.a;
    const grown = grownTo(draw, sinceSeen(draw, f.t), f.still);
    rails(pen, draw.lanes, a);
    const places = draw.nodes.map((node) => placeOf(draw, node));
    for (const best of [0, 1]) {
      draw.nodes.forEach((node, index) => {
        if (node[4] !== best || node[0] > grown || node[2] < 0) return;
        pen.line([places[node[2]], places[index]], best === 1 ? lookTheme.on : "civic", best === 1 ? 5 : 2.5, a * (best === 1 ? 1 : 0.7), { flat: best === 0 });
      });
    }
    const k = pen.k;
    draw.nodes.forEach((node, index) => {
      if (node[0] > grown) return;
      const [x, y] = places[index];
      const fresh = Math.max(0, 1 - (grown - node[0]) * 0.5);
      k.beginPath();
      k.arc(x, y, (node[4] === 1 ? 9 : 6) + fresh * 6, 0, full);
      k.globalAlpha = Math.min(1, a);
      k.fillStyle = node[4] === 1 ? lookTheme.on : pen.colour("civic");
      k.fill();
      k.globalAlpha = 1;
    });
    const at = Math.floor(grown);
    pen.line([[left + (grown / draw.gens) * (right - left), top - 20], [left + (grown / draw.gens) * (right - left), bottom]], "soft", 2, a * 0.35, { flat: true });
    pen.text(`Generation ${at}`, left, 222, 40, lookTheme.ink, a, "left", 700);
    pen.text(scoreAt(draw, at), right, 222, 40, lookTheme.on, a, "right", 700);
  },
  bare(pen, f) {
    rails(pen, 3, f.a);
  },
  rests: (f) => f.still || f.draw?.upto === 0 || (f.draw !== null && moves(f.draw)),
  moves: (f) => (f.draw === null || f.draw.upto === 0 || moves(f.draw) ? [0, 0, 0, 0] : [760, 180, 1800, 895]),
};
