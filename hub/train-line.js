// @ts-check
import { clockMinutes } from "./london.js";

/**
 * @typedef {{ name: string, time: string, minute: number, then: { time: string, minute: number, where: string } | null }} Stop
 * @typedef {{ stops: Stop[], from: number, off: boolean, late: boolean }} Line
 * @typedef {{ kick: string, big: string, sub: string }} Said
 */

export const gap = 2.6;
export const start = -2.5;
const clock = /^\d\d:\d\d$/;
const whole = 24 * 60;

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
/** @param {unknown} due @param {unknown} expected @returns {string | null} */
const comes = (due, expected) => (typeof expected === "string" && clock.test(expected) ? expected : typeof due === "string" && clock.test(due) ? due : null);
/** @param {number} minute */
export const clockAt = (minute) => {
  const at = ((Math.round(minute) % whole) + whole) % whole;
  return `${String(Math.floor(at / 60)).padStart(2, "0")}:${String(at % 60).padStart(2, "0")}`;
};
/** @param {number} minutes */
const mins = (minutes) => `${minutes} min`;

/**
 * @param {unknown} read
 * @param {number} now
 * @returns {Line | null}
 */
export function lineFrom(read, now) {
  if (!isObject(read) || typeof read.to !== "string" || !Array.isArray(read.legs)) return null;
  const leg = read.legs.find((one) => isObject(one) && one.cancelled !== true) ?? read.legs[0];
  if (!isObject(leg)) return null;
  const leaves = comes(leg.leaves, leg.expected);
  if (leaves === null) return null;
  /** @type {Stop[]} */
  const stops = [];
  let last = now;
  const after = (/** @type {string} */ time) => {
    const minute = clockMinutes(time);
    last = last + (((minute - last) % whole) + whole) % whole;
    return last;
  };
  last = now - 30;
  const add = (/** @type {string} */ name, /** @type {string} */ time, /** @type {Stop["then"]} */ then = null) => stops.push({ name, time, minute: after(time), then });
  add(leg.bus === true ? "Get on the bus" : typeof leg.platform === "string" ? `Platform ${leg.platform}` : "Get on", leaves);
  const next = isObject(leg.best) ? leg.best : isObject(leg.tight) ? leg.tight : null;
  const arrives = comes(leg.arrives, leg.arrivesExpected);
  if (typeof read.via === "string" && read.via !== "" && next !== null) {
    const again = comes(next.leaves, next.expected);
    if (arrives === null || again === null) return null;
    add(read.via, arrives);
    stops[1].then = { time: again, minute: after(again), where: next.bus === true ? "a replacement bus" : typeof next.platform === "string" ? `platform ${next.platform}` : "" };
    const end = comes(next.arrives, next.arrivesExpected);
    if (end === null) return null;
    add(read.to, end);
  } else {
    if (arrives === null) return null;
    add(read.to, arrives);
  }
  return { stops, from: Math.min(now, stops[0].minute), off: leg.cancelled === true, late: typeof leg.expected === "string" && clock.test(leg.expected) && leg.expected !== leg.leaves };
}

/** @param {Line} line */
export const endOf = (line) => gap * (line.stops.length - 1);

/**
 * @param {Line} line
 * @param {number} x
 * @returns {number}
 */
export function minuteAt(line, x) {
  const { stops } = line;
  if (x <= 0) return line.from + ((x - start) / -start) * (stops[0].minute - line.from);
  const at = Math.min(stops.length - 2, Math.floor(x / gap));
  const from = stops[at].then?.minute ?? stops[at].minute;
  return from + (x / gap - at) * (stops[at + 1].minute - from);
}

/**
 * @param {Line} line
 * @param {number} x
 * @returns {Said}
 */
export function tripAt(line, x) {
  const { stops } = line;
  const minute = Math.round(minuteAt(line, x));
  const nearest = Math.max(0, Math.min(stops.length - 1, Math.round(x / gap)));
  const stop = stops[nearest];
  const near = x > -0.3 && Math.abs(x / gap - nearest) < 0.12;
  if (!near && x < 0) return { kick: clockAt(minute), big: `In ${mins(Math.max(0, stops[0].minute - minute))}`, sub: `Then the ${stops[0].time} comes in.` };
  if (near && nearest === stops.length - 1) return { kick: stop.time, big: stop.name, sub: "You're there." };
  if (near && stop.then !== null) return { kick: stop.time, big: "Change here", sub: `${stop.name}, ${mins(stop.then.minute - stop.minute)}. Then the ${stop.then.time}${stop.then.where === "" ? "" : `, ${stop.then.where}`}.` };
  if (near) return { kick: stop.time, big: stop.name, sub: `You're in at ${stops[stops.length - 1].time}.` };
  const next = stops[Math.min(stops.length - 1, Math.floor(x / gap) + 1)];
  return { kick: clockAt(minute), big: next.name, sub: `Next, in ${mins(Math.max(1, next.minute - minute))}.` };
}
