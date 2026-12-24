// @ts-check
import { lookTheme } from "./wall-look-pen.js";
import { fullMoon } from "./wall-look-things.js";

/** @typedef {import("./wall-look-pen.js").Pen} Pen */

const stars = 160;

/** @param {Pen} pen @param {number} x @param {number} y @param {number} r @param {number} a @param {number | null} [lit] @param {boolean | null} [growing] */
export function moonAt(pen, x, y, r, a, lit = null, growing = null) {
  fullMoon(pen, x, y, r, a);
  if (lit === null || lit > 0.985 || a <= 0.01) return;
  const k = pen.k;
  const across = Math.max(0.5, r * Math.abs(1 - 2 * lit));
  k.save();
  k.translate(x, y);
  if (growing === false) k.scale(-1, 1);
  k.beginPath();
  k.arc(0, 0, r + 1, -Math.PI / 2, Math.PI / 2, true);
  k.ellipse(0, 0, across, r + 1, 0, Math.PI / 2, lit > 0.5 ? Math.PI * 1.5 : -Math.PI / 2, lit <= 0.5);
  k.closePath();
  k.globalAlpha = Math.min(1, a) * 0.9;
  k.fillStyle = "#0E1120";
  k.fill();
  k.restore();
  k.globalAlpha = 1;
}

/** @type {import("./wall-look-pen.js").Look} */
export const look = {
  cont: 0,
  fits: (_tab, draw) => typeof draw.words === "string" && (draw.lit === null || typeof draw.lit === "number"),
  paint(pen, f) {
    const draw = /** @type {Record<string, any>} */ (f.draw);
    const k = pen.k;
    k.fillStyle = "#FFFFFF";
    for (let q = 0; q < stars; q++) {
      k.globalAlpha = f.a * (0.2 + 0.8 * pen.w[q]);
      k.fillRect(700 + pen.u[q] * 1124, 180 + pen.v[q] * 600, 2.4, 2.4);
    }
    k.globalAlpha = 1;
    moonAt(pen, 1255, 400, 120, f.a, draw.lit, draw.growing);
    pen.text(draw.words, 1255, 660, 110, "#E4E0FF", f.a, "center", 600);
    if (f.body.big === "Sleep well") return;
    pen.text("Sleep well", 1255, 760, 40, lookTheme.ink, f.a, "center", 500, true);
  },
  rests: () => true,
};
