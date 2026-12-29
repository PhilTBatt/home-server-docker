// @ts-check
import { lookTheme } from "./wall-look-pen.js";

/** @typedef {import("./wall-look-pen.js").Pen} Pen */

export const marksMost = 40;

/** @param {Record<string, any>} mark @returns {string} */
function markTone(mark) {
  return mark.state === "late" ? "next" : mark.state === "ok" ? "watch" : "slab";
}

/** @param {Pen} pen @param {number} t @param {Record<string, any>} draw @param {number} a */
export function daysScene(pen, t, draw, a) {
  /** @type {Record<string, any>[]} */
  const marks = draw.marks;
  const days = [...new Set(marks.map((mark) => mark.day))];
  const ways = ["morning", "evening"].filter((way) => marks.some((mark) => mark.way === way));
  const rails = ways.length === 0 ? ["morning"] : ways;
  rails.forEach((way, row) => {
    const y = rails.length === 1 ? 560 : 410 + row * 270;
    pen.lamp(1262, y, 420, "civic", a * 0.1);
    for (let x = 712; x <= 1824; x += 38) pen.line([[x, y - 14], [x, y + 14]], "slab", 3, a * 0.35, { flat: 1 });
    for (const o of [-8, 8]) pen.line([[700, y + o], [1824, y + o]], "civic", 3, a * 0.8);
    pen.text(way === "morning" ? "Going in" : "Coming home", 700, y - 112, 34, lookTheme.soft, a, "left", 500, true);
    const run = ((t * 0.05 + row * 0.5) % 1) * 1240 + 640;
    if (run > 700 && run < 1800) pen.line([[run - 60, y], [run, y]], "#FFFFFF", 9, a * 0.7);
    marks.filter((mark) => mark.way === way).forEach((mark) => {
      const gap = Math.min(150, 1060 / Math.max(1, days.length - 1));
      const x = 732 + (days.length === 1 ? 530 : days.indexOf(mark.day) * gap);
      const c = markTone(mark);
      const late = mark.state === "late";
      pen.lamp(x, y, late ? 62 : 40, c, a);
      pen.arc(x, y, late ? 16 : 12, 0, 6.3, "#FFFFFF", 4, a);
      pen.arc(x, y, late ? 9 : 6, 0, 6.3, c, late ? 9 : 7, a);
      if (gap >= 46 || days.indexOf(mark.day) % 2 === 0) pen.text(mark.day, x, y + 56, 30, lookTheme.soft, a, "center", 500);
      if (late && mark.late !== null) pen.text(`${mark.late} min`, x, y - 52, 30, "next", a, "center", 700);
    });
  });
}
