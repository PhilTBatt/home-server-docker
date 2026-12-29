// @ts-check
import { ease, lookTheme } from "./wall-look-pen.js";

/** @typedef {import("./wall-look-pen.js").Pen} Pen */
/** @typedef {{ tone: string, name: string, line: string, act?: string, open?: string }} Row */

export const rowsMost = 6;
const left = 700;
const wide = 1124;
const top = 196;

/** @param {number} at @param {number} count @returns {{ y: number, high: number }} */
export function rowAt(at, count) {
  const step = count <= 3 ? 234 : Math.min(150, 700 / count);
  return { y: top + at * step, high: step - 16 };
}

/** @param {unknown} row */
function isRow(row) {
  const one = /** @type {Partial<Row> | null} */ (row);
  return typeof one?.tone === "string" && typeof one.name === "string" && typeof one.line === "string" && [one.act, one.open].every((words) => words === undefined || typeof words === "string");
}

/** @type {import("./wall-look-pen.js").Look} */
export const look = {
  cont: 0,
  fits: (_tab, draw) => draw.kind === "inbox" && Array.isArray(draw.rows) && draw.rows.length <= rowsMost && draw.rows.every(isRow),
  paint(pen, f) {
    /** @type {Row[]} */
    const rows = f.draw?.rows ?? [];
    if (rows.length === 0) {
      pen.lamp(1262, 540, 260, "watch", 0.5 * f.a);
      pen.arc(1262, 540, 96, 0, 6.3, "watch", 7, f.a);
      pen.line([[1220, 542], [1250, 574], [1308, 506]], "watch", 9, f.a);
      return;
    }
    rows.forEach((row, at) => {
      const { y, high } = rowAt(at, rows.length);
      const g = ease(f.a * 1.6 - at * 0.08);
      const mid = y + high / 2;
      pen.card(left, y, wide, high, g, { c: row.tone });
      pen.lamp(left + 66, mid, 70, row.tone, 0.25 * g);
      pen.arc(left + 66, mid, 15, 0, 6.3, row.tone, 5, g);
      const act = row.act === undefined ? 0 : pen.wide(row.act, 34, 600) + 56;
      const room = wide - 126 - (act === 0 ? 30 : act + 56);
      pen.text(pen.clip(row.name, room, 42, 700), left + 126, mid - 24, 42, lookTheme.ink, g, "left", 700);
      pen.text(pen.clip(row.line, room, 30, 500, true), left + 126, mid + 26, 30, lookTheme.soft, g, "left", 500, true);
      if (row.act === undefined) return;
      const x = left + wide - act - 26;
      pen.card(x, mid - 36, act, 72, g, { on: true, c: row.tone, r: 16, f: 0.95 });
      pen.text(row.act, x + act / 2, mid + 1, 34, row.tone, g, "center", 600);
    });
  },
  bare(pen, f) {
    for (let at = 0; at < 3; at++) {
      const { y, high } = rowAt(at, 3);
      pen.card(left, y, wide, high, f.a, { f: 0.4 });
    }
  },
  spots(f) {
    /** @type {Row[]} */
    const rows = f.draw?.rows ?? [];
    return rows.flatMap((row, at) => {
      if (row.open === undefined) return [];
      const { y, high } = rowAt(at, rows.length);
      return [{ key: `inbox-${at}`, open: row.open, box: /** @type {[number, number, number, number]} */ ([left, y, left + wide, y + high]) }];
    });
  },
  rests: () => true,
};
