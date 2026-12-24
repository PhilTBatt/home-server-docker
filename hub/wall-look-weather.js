// @ts-check
import { ease, lookTheme } from "./wall-look-pen.js";
import { outside } from "./wall-look-things.js";

/** @typedef {import("./wall-look-pen.js").Pen} Pen */
/** @typedef {{ hour: string, temp: number | null, rain: number | null }} Hour */
/** @typedef {{ name: string, low: number | null, high: number | null, rain: number | null, wet: string | null }} Day */

export const mostHours = 15;
const left = 756;
const right = 1770;
const lineTop = 726;
const lineFoot = 800;
const columnTop = 338;
const columnFoot = 668;

/** @param {unknown} value */
const numberOrNone = (value) => value === null || (typeof value === "number" && Number.isFinite(value));

/** @param {number} value @returns {string} */
export function degrees(value) {
  return `${value < 0 ? "−" : ""}${Math.abs(value)}°`;
}

/** @param {(number | null)[]} temps @param {number} top @param {number} foot @param {number} most @returns {(temp: number) => number} */
export function scaleFor(temps, top, foot, most) {
  const real = /** @type {number[]} */ (temps.filter((one) => one !== null));
  const low = Math.min(...real);
  const high = Math.max(...real);
  const step = Math.min(most, (foot - top) / Math.max(1, high - low));
  const start = foot - ((foot - top) - (high - low) * step) / 2;
  return (temp) => start - (temp - low) * step;
}

/** @param {Pen} pen @param {Hour[]} hours @param {number} a */
function hourLine(pen, hours, a) {
  const gap = hours.length < 2 ? 0 : (right - left) / (hours.length - 1);
  const size = hours.length > 12 ? 28 : 30;
  const yOf = scaleFor(hours.map((hour) => hour.temp), lineTop, lineFoot, 14);
  hours.forEach((hour, j) => {
    const g = ease(a * 1.6 - j * 0.04);
    const x = left + j * gap;
    const next = hours[j + 1];
    if (hour.temp !== null) {
      const y = yOf(hour.temp);
      if (next !== undefined && next.temp !== null) pen.line([[x, y], [x + gap, yOf(next.temp)]], lookTheme.ink, 4, g, { flat: 1 });
      pen.arc(x, y, 6, 0, 6.3, "#FFFFFF", 3, g);
      pen.text(degrees(hour.temp), x, y - 38, 34, lookTheme.ink, g, "center", 700);
    }
    if (hour.rain !== null) pen.text(`${hour.rain}%`, x, 852, size, "jarvis", g, "center", 700);
    pen.text(hour.hour, x, 890, 30, lookTheme.soft, g, "center", 500);
  });
}

/** @param {Pen} pen @param {number} t @param {Record<string, any>} draw @param {number} a */
function sky(pen, t, draw, a) {
  if (draw.night && draw.cloud < 1) {
    for (let i = 0; i < 46; i++) {
      const x = 760 + pen.u[i * 5 + 1] * 1010;
      const y = 192 + pen.v[i * 5 + 1] * 250;
      if (Math.abs(x - 1250) < 235 && y > 250) continue;
      pen.k.globalAlpha = a * (0.35 + 0.5 * pen.w[i]) * (0.8 + 0.2 * Math.sin(t * 0.9 + i));
      pen.k.fillStyle = lookTheme.ink;
      const r = i % 6 === 0 ? 5 : 3;
      pen.k.fillRect(x, y, r, r);
      pen.k.globalAlpha = 1;
    }
  }
}

/** @param {Pen} pen @param {number} t @param {Record<string, any>} draw @param {number} a */
function falling(pen, t, draw, a) {
  const count = Math.round(60 + 110 * draw.wet);
  for (let q = 0; q < count; q++) {
    const f = (pen.u[q] + t * (draw.snow ? 0.13 + pen.v[q] * 0.08 : 1.1 + pen.v[q] * 0.5)) % 1;
    const show = a * Math.sin(f * 3.14);
    const y = 270 + f * 300;
    if (draw.snow) {
      const x = 1020 + pen.w[q] * 460 + 16 * Math.sin(t * 0.8 + q);
      pen.arc(x, y, 1.6 + 1.6 * pen.v[q], 0, 6.3, "#FFFFFF", 3, show * 0.55);
    } else {
      const x = 1020 + pen.w[q] * 460 - f * 40;
      pen.line([[x, y], [x - 4, y + 22]], "#9FD4FF", 2, show * 0.6, { flat: 1 });
    }
  }
}

/** @param {Pen} pen @param {Day[]} days @param {number | null} on @param {number} a @param {boolean} bare */
function week(pen, days, on, a, bare) {
  const gap = 158;
  const start = 1264 - ((days.length - 1) * gap) / 2;
  const temps = days.flatMap((day) => [day.low, day.high]);
  const yOf = temps.some((one) => one !== null) ? scaleFor(temps, columnTop, columnFoot, 31) : () => columnFoot;
  days.forEach((day, j) => {
    const g = ease(a * 1.6 - j * 0.07);
    const x = start + j * gap;
    const mine = j === on;
    pen.card(x - 68, 184, 136, 700, g, { on: mine, c: "civic" });
    if (bare) return;
    pen.text(day.name, x, 230, 38, lookTheme.ink, g, "center", 700);
    const top = day.high ?? day.low;
    const foot = day.low ?? day.high;
    if (top !== null && foot !== null) pen.line([[x, yOf(foot)], [x, yOf(top) - (top === foot ? 1 : 0)]], mine ? "civic" : "field", 22, g, { flat: 1 });
    if (day.high !== null) pen.text(degrees(day.high), x, yOf(day.high) - 44, 40, lookTheme.ink, g, "center", 700);
    if (day.low !== null) pen.text(degrees(day.low), x, yOf(day.low) + 44, 34, lookTheme.soft, g, "center", 500);
    if (day.rain !== null) {
      pen.meter(x - 44, 800, 88, 12, day.rain / 100, "jarvis", g);
      pen.text(`${day.rain}%`, x, 844, 30, lookTheme.soft, g, "center", 500);
    } else if (day.wet !== null) pen.text(day.wet, x, 844, 30, "jarvis", g, "center", 700);
  });
}

/** @type {import("./wall-look-pen.js").Look} */
export const look = {
  cont: 0,
  fits(tab, draw) {
    if (tab === "week") return Array.isArray(draw.days) && draw.days.length > 0 && draw.days.length <= 7 && numberOrNone(draw.on) && draw.days.every((/** @type {any} */ day) => typeof day.name === "string" && [day.low, day.high, day.rain].every(numberOrNone));
    return Array.isArray(draw.hours) && draw.hours.length <= mostHours && typeof draw.cloud === "number" && typeof draw.wet === "number" && draw.hours.every((/** @type {any} */ hour) => typeof hour.hour === "string" && numberOrNone(hour.temp) && numberOrNone(hour.rain));
  },
  rests: (f) => f.tab === "week",
  paint(pen, f) {
    const draw = /** @type {Record<string, any>} */ (f.draw);
    if (f.tab === "week") return week(pen, draw.days, draw.on, f.a, false);
    sky(pen, f.t, draw, f.a);
    pen.model(outside({ ...draw, wet: 0 }), f.t, 1250, 455, 37, f.a, { c: f.body.tone, spin: f.spin });
    if (draw.wet > 0) falling(pen, f.t, draw, f.a);
    hourLine(pen, draw.hours, f.a);
  },
  bare(pen, f) {
    if (f.tab === "week") return week(pen, Array.from({ length: 7 }, () => ({ name: "", low: null, high: null, rain: null, wet: null })), null, f.a, true);
    pen.model(outside({ cloud: 0 }), 0, 1250, 610, 37, f.a, { flat: true });
  },
};
