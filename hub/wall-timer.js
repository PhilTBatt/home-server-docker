// @ts-check
import { countdownMostMs, countdownText, londonClock, timerMiddleMs } from "./wall-logic.js";

export const tickCount = 60;
export const ringRadius = 256;
export const finishShownMs = 30_000;
export const soonMs = 60_000;
export const othersMost = 2;
export const keptMost = 6;
export const offsetSamples = 4;

/**
 * @typedef {import("./wall-logic.js").WallTimer} WallTimer
 * @typedef {{ key: string, left: string, label: string, note: string, gone: number, head: number, finished: boolean }} BigMain
 * @typedef {{ name: string, note: string, left: string, done: number, soon: boolean }} BigOther
 * @typedef {{ main: BigMain, others: BigOther[], says: string[] }} BigTimerView
 */

/** @type {{ angle: number, long: boolean }[]} */
export const ticks = Array.from({ length: tickCount }, (_, i) => ({ angle: (i * 360) / tickCount, long: i % 5 === 0 }));

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isTime(value) {
  return typeof value === "string" && value.length <= 40 && /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d{1,3})?)?(Z|[+-]\d\d:\d\d)$/.test(value) && Number.isFinite(Date.parse(value));
}

/**
 * @param {unknown} value
 * @returns {value is WallTimer}
 */
export function isWallTimer(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const timer = /** @type {Record<string, unknown>} */ (value);
  const keys = Object.keys(timer).sort().join();
  if (keys !== "due,from,text" && !(keys === "due,from,oneOff,text" && typeof timer.oneOff === "boolean")) return false;
  return typeof timer.text === "string" && timer.text.length <= 28 && isTime(timer.due) && isTime(timer.from);
}

/**
 * @param {unknown} value
 * @returns {WallTimer[]}
 */
export function timersFrom(value) {
  return Array.isArray(value) && value.length <= 3 ? value.filter(isWallTimer) : [];
}

/**
 * @param {WallTimer} timer
 * @param {number} now
 * @returns {boolean}
 */
export function isTimerRun(timer, now) {
  const left = Date.parse(timer.due) - now;
  return timer.oneOff === true && left > 0 && left <= countdownMostMs;
}

/**
 * @param {WallTimer} a
 * @param {WallTimer} b
 * @returns {boolean}
 */
function same(a, b) {
  return a.text === b.text && a.due === b.due && a.from === b.from;
}

/**
 * @param {WallTimer[]} known
 * @param {{ at: string, timers: unknown }} picture
 * @returns {WallTimer[]}
 */
export function rememberTimers(known, picture) {
  const at = Date.parse(picture.at);
  if (!Number.isFinite(at)) return [];
  const fresh = timersFrom(picture.timers).filter((one) => isTimerRun(one, at));
  const wentOff = known.filter((old) => {
    const due = Date.parse(old.due);
    if (fresh.some((one) => same(one, old) || (one.text === old.text && one.from === old.from))) return false;
    if (fresh.some((one) => one.text === old.text && Date.parse(one.from) >= due)) return false;
    return due <= at && at - due <= 10 * 60_000;
  });
  return [...fresh, ...wentOff].slice(0, keptMost);
}

/**
 * @param {WallTimer} timer
 * @param {number} now
 * @returns {{ remainingMs: number, elapsedDeg: number }}
 */
function sweep(timer, now) {
  const due = Date.parse(timer.due);
  const started = Date.parse(timer.from);
  const total = Math.max(1, Math.min(countdownMostMs, Number.isFinite(started) && started < due ? due - started : countdownMostMs));
  const remainingMs = Math.max(0, due - now);
  const fraction = Math.max(0, Math.min(1, remainingMs / Math.max(total, remainingMs)));
  return { remainingMs, elapsedDeg: (1 - fraction) * 360 };
}

/**
 * @param {WallTimer[]} timers
 * @param {number} now
 * @param {{ hidden: boolean }} options
 * @returns {BigTimerView | null}
 */
export function bigTimerView(timers, now, options) {
  const runs = timers.filter((one) => one.oneOff === true);
  const finished = runs.filter((one) => Date.parse(one.due) <= now && now - Date.parse(one.due) < finishShownMs).sort((a, b) => Date.parse(b.due) - Date.parse(a.due));
  const running = runs.filter((one) => isTimerRun(one, now)).sort((a, b) => Date.parse(a.from) - Date.parse(b.from) || Date.parse(a.due) - Date.parse(b.due));
  const first = finished[0] ?? running[running.length - 1];
  if (first === undefined) return null;
  const done = finished[0] !== undefined;
  const label = (/** @type {WallTimer} */ one) => (options.hidden || one.text.trim() === "" ? "Timer" : one.text);
  const { remainingMs, elapsedDeg } = sweep(first, now);
  const main = {
    key: `${first.text}|${first.due}|${first.from}`,
    left: countdownText(remainingMs),
    label: label(first),
    note: done ? "Done" : `done at ${londonClock(new Date(first.due))}`,
    gone: done ? 0 : Math.max(0, Math.min(tickCount, Math.ceil(elapsedDeg / (360 / tickCount) - 1e-9))),
    head: done ? 0 : Math.round(elapsedDeg * 10) / 10,
    finished: done,
  };
  const others = running
    .filter((one) => one !== first)
    .slice(0, othersMost)
    .map((one) => {
      const ring = sweep(one, now);
      const soon = ring.remainingMs <= soonMs;
      return { name: label(one), note: soon ? "almost done" : `done at ${londonClock(new Date(one.due))}`, left: countdownText(ring.remainingMs), done: Math.round(ring.elapsedDeg), soon };
    });
  const says = done ? [] : ["\u201cHow long left?\u201d"];
  return { main, others, says };
}

/**
 * @param {{ on: boolean, view: BigTimerView | null, opened: boolean, morningOn: boolean, bedtime: boolean, lookingUp: boolean }} state
 * @returns {boolean}
 */
export function bigTimerShown(state) {
  return state.on && state.view !== null && !state.opened && !state.morningOn && !state.bedtime && !state.lookingUp;
}

/**
 * @param {{ label: string, needs: boolean }[]} items
 * @returns {string}
 */
export function needsLine(items) {
  const needing = items.filter((item) => item.needs);
  const first = needing[0];
  if (first === undefined) return "";
  return needing.length === 1 ? `${first.label} needs a look` : `${first.label} and ${needing.length - 1} more need a look`;
}

/**
 * @param {number[]} offsets
 * @param {{ at: string }} picture
 * @param {number} receivedAt
 * @returns {number[]}
 */
export function offsetsAfter(offsets, picture, receivedAt) {
  const at = Date.parse(picture.at);
  return Number.isFinite(at) ? [...offsets, at - receivedAt].slice(-offsetSamples) : offsets;
}

/**
 * @param {number[]} offsets
 * @returns {number}
 */
export function clockOffset(offsets) {
  return offsets.length === 0 ? 0 : Math.max(...offsets);
}

/**
 * @param {{ remainingMs: number } | null} soonest
 * @param {boolean} bigOn
 * @returns {boolean}
 */
export function timerSoonSign(soonest, bigOn) {
  return (soonest !== null && soonest.remainingMs <= timerMiddleMs) || bigOn;
}
