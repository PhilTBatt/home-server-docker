// @ts-check
import { lookTheme } from "./wall-look-pen.js";
import { city } from "./wall-look-things.js";

/** @typedef {import("./wall-look-pen.js").Pen} Pen */
/** @typedef {import("./wall-look-pen.js").Point} Point */
/** @typedef {import("./wall-look-pen.js").LookFrame} LookFrame */
/** @typedef {{ id: string, name: string, says: string, state: "up" | "look" | "down" | "unknown" }} Wall */

const middle = [1130, 590];
const flat = 0.54;
/** @type {Readonly<Record<string, string>>} */
export const wallTones = { up: "watch", look: "next", down: "bad", unknown: "stone" };
const turn = Math.PI * 2;

/** @param {number} place @returns {{ r: number, bricks: number }} */
export function wallSize(place) {
  return { r: 420 - place * 100, bricks: 44 - place * 8 };
}

/** @param {number} g @param {number} r @param {number} up @returns {Point} */
function at(g, r, up) {
  return [middle[0] + Math.cos(g) * r, middle[1] + Math.sin(g) * r * flat - up];
}

/** @param {string} state @param {number} brick @returns {boolean} */
export function standing(state, brick) {
  if (state === "down") return (brick * 7) % 5 >= 3;
  if (state === "look") return (brick * 5) % 9 !== 4;
  return true;
}

/** @param {Pen} pen @param {Wall} wall @param {number} place @param {boolean} back @param {string | null} on @param {number} a */
function drawWall(pen, wall, place, back, on, a) {
  const { r, bricks } = wallSize(place);
  const lit = on === null || on === wall.id;
  const tall = 30 + (on === wall.id ? 20 * a : 0);
  const tone = wallTones[wall.state] ?? "stone";
  const A = a * (lit ? 1 : 0.22);
  const whole = pen.scatter > 0.02 ? A * Math.max(0, 1 - pen.scatter * 1.5) : A;
  /** @type {Point[][]} */
  const solid = [];
  /** @type {Point[][]} */
  const missing = [];
  for (let q = 0; q < bricks; q++) {
    const g0 = (q / bricks) * turn, g1 = ((q + 0.86) / bricks) * turn, m = (g0 + g1) / 2;
    if (Math.sin(m) < 0 !== back) continue;
    const brick = [at(g0, r, tall), at(m, r, tall), at(g1, r, tall), at(g1, r, 0), at(m, r, 0), at(g0, r, 0)];
    if (wall.state === "unknown" || !standing(wall.state, q)) missing.push(brick);
    else {
      solid.push(brick);
      if (lit && pen.scatter > 0.02) pen.grain([brick[0], brick[2], brick[3], brick[5]], pen.colour(tone), place * 900 + q * 61, 44, pen.scatter);
    }
  }
  stroke(pen, missing, tone, 1.4, whole * (wall.state === "unknown" ? 0.6 : 0.35), wall.state === "unknown" ? whole * 0.07 : 0, false);
  if (solid.length > 0) {
    stroke(pen, solid, lookTheme.deep, 0, 0, whole * 0.7, false);
    stroke(pen, solid, tone, 2, whole, whole * (back ? 0.16 : 0.3), lit);
  }
}

/** @param {Pen} pen @param {Point[][]} bricks @param {string} c @param {number} width @param {number} edge @param {number} fill @param {boolean} glow */
function stroke(pen, bricks, c, width, edge, fill, glow) {
  if (bricks.length === 0) return;
  const k = pen.k;
  k.beginPath();
  for (const brick of bricks) {
    brick.forEach(([x, y], i) => (i === 0 ? k.moveTo(x, y) : k.lineTo(x, y)));
    k.closePath();
  }
  k.fillStyle = k.strokeStyle = pen.colour(c);
  k.lineJoin = "round";
  if (fill > 0.004) {
    k.globalAlpha = Math.min(1, fill);
    k.fill();
  }
  if (edge > 0.004) {
    if (glow && !pen.bare) {
      k.globalAlpha = Math.min(1, edge) * 0.13;
      k.lineWidth = width * 6;
      k.stroke();
    }
    k.globalAlpha = Math.min(1, edge);
    k.lineWidth = width;
    k.stroke();
  }
  k.globalAlpha = 1;
}

/** @param {any} one */
function isWall(one) {
  return typeof one === "object" && one !== null && typeof one.id === "string" && typeof one.name === "string" && typeof one.says === "string" && typeof one.state === "string";
}

const outlines = ["frontdoor", "keys", "guests", "backup"].map((id) => /** @type {Wall} */ ({ id, name: "", says: "", state: "unknown" }));

/** @type {import("./wall-look-pen.js").Look} */
export const look = {
  cont: 0,
  fits: (_tab, draw) => Array.isArray(draw.walls) && draw.walls.length === 4 && draw.walls.every(isWall) && (draw.on === null || typeof draw.on === "string"),
  paint(pen, f) {
    const { walls, on } = /** @type {{ walls: Wall[], on: string | null }} */ (f.draw);
    const { a } = f;
    pen.lamp(middle[0], middle[1], 560, f.body.tone, 0.16 * a);
    walls.forEach((wall, i) => drawWall(pen, wall, i, true, on, a));
    pen.settle(a);
    pen.model(city(0), 0, middle[0], middle[1] - 4, 11, a, { flat: true, sway: 0, thin: true, spin: f.spin });
    [...walls].reverse().forEach((wall, i) => drawWall(pen, wall, walls.length - 1 - i, false, on, a));
    pen.settle(a);
    walls.forEach((wall, i) => {
      const lit = on === null || on === wall.id;
      const A = a * (lit ? 1 : 0.45);
      const y = 250 + i * 150;
      const tone = wallTones[wall.state] ?? "stone";
      const lift = on === wall.id ? 70 : 44;
      pen.line([at(-0.62 + i * 0.16, wallSize(i).r, lift), [1550, y], [1580, y]], tone, 2.4, A * 0.9);
      pen.text(pen.clip(wall.name, 230, 38, 700), 1594, y - 20, 38, lookTheme.ink, A, "left", 700);
      pen.text(pen.clip(wall.says, 230, 34, 700), 1594, y + 24, 34, tone, A, "left", 700);
    });
  },
  rests: () => true,
  bare(pen, f) {
    outlines.forEach((wall, i) => drawWall(pen, wall, i, true, null, f.a));
    [...outlines].reverse().forEach((wall, i) => drawWall(pen, wall, 3 - i, false, null, f.a));
  },
};
