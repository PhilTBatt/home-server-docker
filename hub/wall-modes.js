// @ts-check
import { modeColours } from "./wall-logic.js";

export const lookModes = ["normal", "bedtime", "away", "gaming", "coding", "guest"];
export const mostHeld = 9999;
export const mostSessions = 10;
export const cycleSeconds = 18;
export const pageKeys = ["held", "kind", "mode", "since", "until"];
export const itemKeys = ["server", "train", "backup", "deals", "reminder", "alerts", "music"];

/**
 * @typedef {"normal" | "bedtime" | "away" | "gaming" | "coding" | "guest"} LookMode
 * @typedef {{ held: number, sessions: { working: number, waiting: number } | null }} ModeLooks
 * @typedef {{ mode: LookMode, on: boolean, keep: string[] | null, fireflies: boolean, rest: boolean, note: "held" | "away" | "sessions" | null, hidePrivate: boolean }} ModeLook
 * @typedef {{ text: string, warm: boolean }} LookNote
 * @typedef {{ kind: "modes", mode: LookMode, since: string, until: string | null, held: number }} ModesPage
 * @typedef {{ mode: LookMode, name: string, colour: string, rule: string, wall: string, now: boolean, delay: number, glow: number }} ModeCard
 * @typedef {{ cards: ModeCard[], name: string, colour: string, line: string, title: string }} ModesView
 */

/** @type {Record<LookMode, { keep: string[] | null, fireflies: boolean, rest: boolean, note: ModeLook["note"], hidePrivate: boolean }>} */
const plans = {
  normal: { keep: null, fireflies: true, rest: false, note: null, hidePrivate: false },
  bedtime: { keep: null, fireflies: true, rest: false, note: "held", hidePrivate: false },
  away: { keep: null, fireflies: false, rest: true, note: "away", hidePrivate: false },
  gaming: { keep: ["reminder", "music"], fireflies: false, rest: false, note: null, hidePrivate: false },
  coding: { keep: null, fireflies: true, rest: false, note: null, hidePrivate: false },
  guest: { keep: ["server", "train", "backup", "alerts", "music"], fireflies: false, rest: false, note: null, hidePrivate: true },
};

/** @type {Record<LookMode, number>} */
export const glowOf = { normal: 1, bedtime: 0.5, away: 0.25, gaming: 0.8, coding: 1, guest: 1 };

/** @type {Record<LookMode, { name: string, rule: string, wall: string }>} */
export const modeWords = {
  normal: { name: "Normal", rule: "Everything on, as normal.", wall: "Every page and card, the orbit at full brightness." },
  bedtime: { name: "Bedtime", rule: "Any time after 12, or when you say. Alerts that aren't urgent wait for the morning.", wall: "Dimmed right down, the clock too, held alerts counted in a corner." },
  away: { name: "Away", rule: "Skips everything, and asks when you're coming back.", wall: "Standby: just Jarvis, dim, until you're back." },
  gaming: { name: "Gaming", rule: "Reminders are still spoken.", wall: "Low and quiet so it doesn't pull your eye; reminders still pop up." },
  coding: { name: "Coding", rule: "Not decided yet: Phil's call, so for now it's normal.", wall: "The same as normal for now." },
  guest: { name: "Guest", rule: "Guests can try him; look-ups stay on. Private pages stay hidden.", wall: "No fireflies, deals or reminders on the orbit: the safe cards only." },
};

const clockWords = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const dayWords = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "long" });
const dateWords = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short" });
const londonDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" });

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @param {number} most
 * @returns {value is number}
 */
function isCount(value, most) {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= most;
}

/**
 * @param {unknown} value
 * @returns {value is string}
 */
function isInstant(value) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value) && Number.isFinite(Date.parse(value));
}

/**
 * @param {unknown} value
 * @returns {value is LookMode}
 */
export function isLookMode(value) {
  return typeof value === "string" && lookModes.includes(value);
}

/**
 * @param {unknown} value
 * @returns {ModeLooks | null}
 */
export function readModeLooks(value) {
  if (!isObject(value) || Object.keys(value).sort().join() !== "held,sessions" || !isCount(value.held, mostHeld)) return null;
  const sessions = value.sessions;
  if (sessions === null) return { held: value.held, sessions: null };
  if (!isObject(sessions) || Object.keys(sessions).sort().join() !== "waiting,working" || !isCount(sessions.working, mostSessions) || !isCount(sessions.waiting, mostSessions)) return null;
  return { held: value.held, sessions: { working: sessions.working, waiting: sessions.waiting } };
}

/**
 * @param {{ mode: string | null, modeLooks?: unknown } | null} picture
 * @returns {ModeLook}
 */
export function modeLook(picture) {
  const looks = picture === null ? null : readModeLooks(picture.modeLooks);
  const mode = looks !== null && isLookMode(picture?.mode) ? picture.mode : "normal";
  return { mode, on: looks !== null, ...plans[mode] };
}

/**
 * @template {{ items: { key: string, needs: boolean }[], notes?: unknown }} P
 * @param {P} picture
 * @param {ModeLook} look
 * @param {readonly string[]} [privateNow]
 * @returns {P}
 */
export function lookedPicture(picture, look, privateNow = []) {
  const hiding = look.hidePrivate && picture.items.some((item) => privateNow.includes(item.key));
  if (look.keep === null && look.fireflies && !hiding) return picture;
  const keep = look.keep;
  const items = keep === null ? picture.items : picture.items.filter((item) => item.needs || keep.includes(item.key));
  return { ...picture, items: look.hidePrivate ? items.filter((item) => !privateNow.includes(item.key)) : items, notes: look.fireflies ? picture.notes : null };
}

/**
 * @param {{ toggle(name: string, on: boolean): unknown }} classes
 * @param {ModeLook} look
 */
export function applyLook(classes, look) {
  for (const mode of lookModes) classes.toggle(`ml-${mode}`, look.on && look.mode === mode);
}

/**
 * @param {ModeLook} before
 * @param {ModeLook} after
 * @returns {boolean}
 */
export function lookChanged(before, after) {
  return JSON.stringify(before.keep) !== JSON.stringify(after.keep);
}

/**
 * @param {number | null} standby
 * @param {ModeLook} look
 * @returns {number | null}
 */
export function restMinutes(standby, look) {
  return look.rest ? 0 : standby;
}

/**
 * @param {boolean} resting
 * @param {ModeLook} look
 * @param {boolean} captioned
 * @returns {boolean}
 */
export function restsNow(resting, look, captioned) {
  return resting && !(look.rest && captioned);
}

/**
 * @param {number} count
 * @param {string} one
 * @returns {string}
 */
function counted(count, one) {
  return `${count} ${one}${count === 1 ? "" : "s"}`;
}

/**
 * @param {string} at
 * @param {number} now
 * @returns {string}
 */
export function whenWords(at, now) {
  const time = new Date(Date.parse(at));
  const clock = clockWords.format(time);
  if (londonDay.format(time) === londonDay.format(new Date(now))) return clock;
  if (londonDay.format(time) === new Date(Date.parse(`${londonDay.format(new Date(now))}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10)) return `tomorrow ${clock}`;
  const days = Math.round(Math.abs(Date.parse(londonDay.format(time)) - Date.parse(londonDay.format(new Date(now)))) / 86_400_000);
  return `${(days < 7 ? dayWords : dateWords).format(time)} ${clock}`;
}

/**
 * @param {{ mode: string | null, modeUntil: string | null, modeLooks?: unknown } | null} picture
 * @param {ModeLook} look
 * @param {number} now
 * @returns {LookNote}
 */
export function lookNote(picture, look, now) {
  const looks = picture === null ? null : readModeLooks(picture.modeLooks);
  if (looks === null || look.note === null) return { text: "", warm: false };
  if (look.note === "held") return { text: looks.held === 0 ? "Alerts that aren't urgent wait for the morning" : `${counted(looks.held, "alert")} held for the morning`, warm: false };
  if (look.note === "away") {
    const until = picture?.modeUntil ?? null;
    return { text: until !== null && isInstant(until) && Date.parse(until) > now ? `Away until ${whenWords(until, now)}` : "Away until you're back", warm: false };
  }
  const sessions = looks.sessions;
  if (sessions === null) return { text: "", warm: false };
  const parts = [sessions.working > 0 ? `${counted(sessions.working, "session")} working` : "", sessions.waiting > 0 ? `${sessions.waiting} waiting for you` : ""].filter((part) => part !== "");
  return { text: parts.length === 0 ? "No Claude Code sessions running" : parts.join(" \u00b7 "), warm: sessions.waiting > 0 };
}

/**
 * @param {unknown} value
 * @returns {value is ModesPage}
 */
export function isModesPage(value) {
  if (!isObject(value) || Object.keys(value).sort().join() !== pageKeys.join()) return false;
  if (value.kind !== "modes" || !isLookMode(value.mode) || !isInstant(value.since) || !isCount(value.held, mostHeld)) return false;
  return value.until === null || isInstant(value.until);
}

/**
 * @param {ModesPage} page
 * @param {number} now
 * @returns {ModesView}
 */
export function modesView(page, now) {
  const step = cycleSeconds / lookModes.length;
  const cards = lookModes.map((mode, i) => {
    const one = /** @type {LookMode} */ (mode);
    return { mode: one, ...modeWords[one], colour: modeColours[one], now: one === page.mode, delay: -(cycleSeconds - i * step), glow: glowOf[one] };
  });
  const words = modeWords[page.mode];
  const parts = [Date.parse(page.since) > 0 ? `Since ${whenWords(page.since, now)}` : ""];
  if (page.until !== null && Date.parse(page.until) > now) parts.push(`until ${whenWords(page.until, now)}`);
  if (page.held > 0) parts.push(`${counted(page.held, "alert")} held for the morning`);
  return { cards, name: words.name, colour: modeColours[page.mode], line: parts.filter((part) => part !== "").join(" \u00b7 "), title: `${words.name} mode` };
}
