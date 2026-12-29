// @ts-check
import { ease, lookTheme } from "./wall-look-pen.js";
import { quietZone, sizes } from "./wall-wifi.js";

/** @typedef {import("./wall-look-pen.js").Pen} Pen */
/** @typedef {{ name: string, line: string, state: "ok" | "bad" | "look" | "waiting" }} Link */
/** @typedef {{ name: string, line: string, share: number }} Switches */
/** @typedef {{ name: string, tone: string, pages: { name: string, open: string, star?: true }[] }} Group */

export const mostCells = 18;
export const mostGroups = 9;
export const mostInGroup = 5;
export const codeTop = 184;
export const codeRoom = 712;
/** @type {Record<Link["state"], string>} */
const linkTones = { ok: "watch", bad: "bad", look: "next", waiting: "soft" };

/** @param {unknown} value @returns {value is Record<string, any>} */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** @param {unknown} cells @param {number} most @param {(cell: Record<string, any>) => boolean} each @returns {boolean} */
function areCells(cells, most, each) {
  return Array.isArray(cells) && cells.length > 0 && cells.length <= most && cells.every((cell) => isObject(cell) && typeof cell.name === "string" && each(cell));
}

/** @param {Record<string, any>} draw @returns {boolean} */
export function isCode(draw) {
  return draw.kind === "code" && sizes.includes(draw.size) && Array.isArray(draw.rows) && draw.rows.length === draw.size && draw.rows.every((row) => typeof row === "string" && row.length === draw.size && /^[01]+$/.test(row));
}

/** @param {number} n @returns {{ x: number, y: number, w: number, h: number, small: boolean }[]} */
export function gridOf(n) {
  const small = n > 10;
  const across = small ? 3 : 2;
  const down = small ? 6 : 5;
  const w = small ? 362 : 552, h = small ? 108 : 126;
  const stepX = small ? 381 : 572, stepY = small ? 120 : 144;
  return Array.from({ length: Math.min(n, across * down) }, (_, j) => ({ x: 700 + (j % across) * stepX, y: 190 + Math.floor(j / across) * stepY, w, h, small }));
}

/** @param {Pen} pen @param {Link[]} cells @param {number} a */
function links(pen, cells, a) {
  gridOf(cells.length).forEach((at, j) => {
    const cell = cells[j];
    const g = ease(a * 1.6 - j * 0.05);
    const pad = at.small ? 22 : 36;
    const mark = at.small ? 34 : 58;
    pen.card(at.x, at.y, at.w, at.h, g, { on: cell.state === "bad", c: "bad" });
    const room = at.w - pad - mark * 2 + 6;
    pen.text(pen.clip(cell.name, room, at.small ? 32 : 38, 700), at.x + pad, at.y + at.h * 0.34, at.small ? 32 : 38, lookTheme.ink, g, "left", 700);
    pen.text(pen.clip(cell.line, room, at.small ? 28 : 31, 500, true), at.x + pad, at.y + at.h * 0.7, at.small ? 28 : 31, cell.state === "ok" || cell.state === "waiting" ? lookTheme.soft : linkTones[cell.state], g, "left", 500, true);
    const x = at.x + at.w - mark, y = at.y + at.h / 2, r = at.small ? 10 : 14;
    const tone = linkTones[cell.state];
    if (cell.state !== "waiting") pen.lamp(x, y, r * 2.2, tone, 0.6 * g);
    pen.arc(x, y, r, 0, cell.state === "waiting" ? 3.14 : 6.3, tone, at.small ? 5 : 6, g);
    if (cell.state === "bad") pen.line([[x - r * 0.5, y - r * 0.5], [x + r * 0.5, y + r * 0.5]], tone, 4, g);
  });
}

/** @param {Pen} pen @param {Switches[]} cells @param {number} a */
function switches(pen, cells, a) {
  gridOf(cells.length).forEach((at, j) => {
    const cell = cells[j];
    const g = ease(a * 1.6 - j * 0.04);
    const pad = at.small ? 22 : 36;
    const size = at.small ? 29 : 38;
    pen.card(at.x, at.y, at.w, at.h, g);
    const lineSize = at.small ? 28 : 31;
    const lines = at.small ? pen.wrap(cell.name, at.w - pad * 2, size, 1, 700) : [pen.clip(cell.name, at.w - pad * 2, size, 700)];
    pen.text(lines[0] ?? "", at.x + pad, at.y + at.h * 0.32, size, lookTheme.ink, g, "left", 700);
    pen.text(cell.line, at.x + pad, at.y + at.h * 0.7, lineSize, cell.share > 0 ? "watch" : lookTheme.soft, g, "left", 500, true);
    const long = at.small ? 92 : 170;
    pen.meter(at.x + at.w - pad - long, at.y + at.h * 0.7 - 7, long, 14, cell.share * g, "watch", g);
  });
}

/** @param {Pen} pen @param {number} size @param {string[]} rows @param {number} a */
function code(pen, size, rows, a) {
  const whole = size + quietZone * 2;
  const step = Math.floor(codeRoom / whole);
  const wide = step * whole;
  const left = Math.round(1250 - wide / 2);
  const top = Math.round(codeTop + (codeRoom - wide) / 2);
  const k = pen.k;
  k.globalAlpha = Math.min(1, a);
  k.fillStyle = "#FFFFFF";
  k.fillRect(left, top, wide, wide);
  k.fillStyle = "#000000";
  rows.forEach((row, y) => {
    for (let x = 0; x < size; ) {
      if (row[x] !== "1") {
        x++;
        continue;
      }
      let end = x;
      while (end < size && row[end] === "1") end++;
      k.fillRect(left + (x + quietZone) * step, top + (y + quietZone) * step, (end - x) * step, step);
      x = end;
    }
  });
  k.globalAlpha = 1;
}

/** @param {number} j @returns {[number, number]} */
function groupAt(j) {
  return [700 + (j % 3) * 382, 184 + Math.floor(j / 3) * 244];
}

/** @param {number} count @returns {{ step: number, size: number }} */
export function rowsIn(count) {
  return count <= 3 ? { step: 44, size: 30 } : count === 4 ? { step: 36, size: 28 } : { step: 28, size: 25 };
}

/** @param {{ star?: unknown }} page @param {{ tone: string }} cell @returns {string} */
export function starTone(page, cell) {
  return page.star === true ? cell.tone : lookTheme.ink;
}

/** @param {Pen} pen @param {Group[]} cells @param {number} a */
function pages(pen, cells, a) {
  cells.forEach((cell, j) => {
    const g = ease(a * 1.6 - j * 0.05);
    const [x, y] = groupAt(j);
    pen.card(x, y, 362, 226, g);
    pen.text(pen.clip(cell.name, 312, 36, 700), x + 26, y + 40, 36, cell.tone, g, "left", 700);
    const { step, size } = rowsIn(cell.pages.length);
    cell.pages.forEach((page, q) => pen.text(pen.clip(page.name, 316, size, 500, true), x + 26, y + 90 + q * step, size, starTone(page, cell), g, "left", 500, true));
  });
}

/** @type {import("./wall-look-pen.js").Look} */
export const look = {
  cont: 0,
  fits(_tab, draw) {
    if (draw.kind === "links") return areCells(draw.cells, mostCells, (cell) => typeof cell.line === "string" && Object.hasOwn(linkTones, cell.state));
    if (draw.kind === "switches") return areCells(draw.cells, mostCells, (cell) => typeof cell.line === "string" && typeof cell.share === "number" && cell.share >= 0 && cell.share <= 1);
    if (draw.kind === "pages") return areCells(draw.cells, mostGroups, (cell) => typeof cell.tone === "string" && Array.isArray(cell.pages) && cell.pages.length <= mostInGroup && cell.pages.every((page) => isObject(page) && typeof page.name === "string" && typeof page.open === "string" && (page.star === undefined || page.star === true)));
    return isCode(draw);
  },
  paint(pen, f) {
    const draw = /** @type {Record<string, any>} */ (f.draw);
    if (draw.kind === "links") links(pen, draw.cells, f.a);
    else if (draw.kind === "switches") switches(pen, draw.cells, f.a);
    else if (draw.kind === "pages") pages(pen, draw.cells, f.a);
    else code(pen, draw.size, draw.rows, f.a);
  },
  bare(pen, f) {
    for (const at of gridOf(10)) pen.card(at.x, at.y, at.w, at.h, f.a, { f: 0.4 });
  },
  rests: () => true,
  spots(f) {
    const draw = /** @type {Record<string, any> | null} */ (f.draw);
    if (draw === null || draw.kind !== "pages") return [];
    return /** @type {Group[]} */ (draw.cells).flatMap((cell, j) => {
      const [x, y] = groupAt(j);
      const { step } = rowsIn(cell.pages.length);
      return cell.pages.map((page, q) => ({ key: `page-${page.open}`, open: page.open, box: /** @type {[number, number, number, number]} */ ([x + 6, y + 91 - step / 2 + q * step, x + 356, y + 89 + step / 2 + q * step]) }));
    });
  },
};
