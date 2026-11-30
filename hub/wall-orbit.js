// @ts-check
import { isHomeDay } from "./wall-home-day.js";

export const ringOrder = ["morning", "home", "everyday", "gaming", "guests"];
export const ringMost = 5;
export const ringLaterSlots = ["projects", "network", "goodnight"];
export const mostRingValueChars = 14;
export const mostRingNoteChars = 32;
export const outwardX = 0.3;
export const outwardY = 0.9;
export const boardAngles = [265, 335, 25, 115, 195];
export const gamingAngles = [265, 195, 115];

/**
 * @typedef {import("./wall-logic.js").WallItem} WallItem
 * @typedef {import("./wall-logic.js").Slot} Slot
 * @typedef {"morning" | "home" | "everyday" | "gaming" | "guests"} RingSet
 * @typedef {{ set: RingSet, entries: WallItem[] }} Ring
 * @typedef {{ name: string, on: boolean }} RingStop
 * @typedef {{ set: RingSet, name: string, line: string, stops: RingStop[] }} RingTagView
 */

/** @type {Record<RingSet, { name: string, keeps: string[] }>} */
const sets = {
  morning: { name: "Morning", keeps: ["train", "reminder", "music"] },
  home: { name: "Home day", keeps: ["so-weather", "so-today", "so-next", "music", "reminder", "deals"] },
  everyday: { name: "Everyday", keeps: [] },
  gaming: { name: "Gaming", keeps: ["reminder", "music"] },
  guests: { name: "Guests", keeps: ["music", "so-weather", "server", "train", "backup"] },
};

/** @type {Record<string, string>} */
export const entryPages = { "so-weather": "weather", "so-today": "remember", "so-next": "calendar" };

/**
 * @param {string} key
 * @returns {string}
 */
export function pageOf(key) {
  return Object.hasOwn(entryPages, key) ? entryPages[key] : key;
}

/**
 * @param {unknown} picture
 * @returns {boolean}
 */
export function isShapedWall(picture) {
  return typeof picture === "object" && picture !== null && !Array.isArray(picture) && /** @type {{ shapedOrbit?: unknown }} */ (picture).shapedOrbit === true;
}

/**
 * @param {string} text
 * @param {number} most
 * @returns {string}
 */
export function cutRing(text, most) {
  const flat = text.replace(/[\u0000-\u001f\u007f-\u009f]+/g, " ").replace(/\s+/g, " ").trim();
  const points = [...flat];
  return points.length <= most ? flat : `${points.slice(0, most - 1).join("").trimEnd()}…`;
}

/**
 * @param {{ phase: string, mode: string | null, homeDay?: unknown }} picture
 * @returns {RingSet}
 */
export function ringSetFor(picture) {
  if (picture.mode === "guest") return "guests";
  if (picture.mode === "gaming") return "gaming";
  if (picture.phase === "morning") return "morning";
  if (picture.homeDay !== undefined && isHomeDay(picture.homeDay)) return "home";
  return "everyday";
}

/**
 * @param {string | null} weather
 * @returns {WallItem | null}
 */
export function weatherEntry(weather) {
  if (weather === null || weather.trim() === "") return null;
  const [first, ...rest] = weather.split(",");
  const short = rest.length > 0 && [...first.trim()].length <= mostRingValueChars;
  return { key: "so-weather", label: "Weather", value: short ? first.trim() : "Today", note: cutRing(short ? rest.join(",") : weather, mostRingNoteChars), colour: "blue", needs: false };
}

/**
 * @param {{ items: WallItem[], mode: string | null, homeDay?: unknown }} picture
 * @returns {WallItem[]}
 */
export function extraEntries(picture) {
  /** @type {WallItem[]} */
  const extra = [];
  const home = picture.homeDay !== undefined && isHomeDay(picture.homeDay) ? picture.homeDay : null;
  const guest = picture.mode === "guest";
  if (home !== null) {
    const weather = weatherEntry(home.weather);
    if (weather !== null) extra.push(weather);
    const first = home.reminders[0];
    if (first !== undefined && !guest) extra.push({ key: "so-today", label: "Today", value: first.at, note: cutRing(first.text, mostRingNoteChars), colour: "yellow", needs: false });
    const next = home.calendar?.state === "ok" ? home.calendar.events.find((event) => event.time !== null) : undefined;
    if (next !== undefined && !guest && home.calendar?.guest !== true) extra.push({ key: "so-next", label: next.now ? "On now" : "Next", value: next.time ?? "", note: next.title === null ? "busy" : cutRing(next.title, mostRingNoteChars), colour: "accent", needs: false });
  }
  return extra;
}

/**
 * @param {{ items: WallItem[], phase: string, mode: string | null, homeDay?: unknown }} picture
 * @param {readonly string[]} privateNow
 * @returns {Ring}
 */
export function ringOf(picture, privateNow) {
  const set = ringSetFor(picture);
  if (set === "everyday") return { set, entries: picture.items };
  const extra = extraEntries(picture);
  const all = [...picture.items, ...extra];
  const needs = picture.items.filter((item) => item.needs);
  /** @type {WallItem[]} */
  const kept = [];
  for (const key of sets[set].keeps) {
    const one = all.find((entry) => entry.key === key);
    if (one === undefined || one.needs || (key === "reminder" && kept.some((entry) => entry.key === "so-today"))) continue;
    kept.push(one);
  }
  const entries = [...needs, ...kept].filter((one) => !privateNow.includes(pageOf(one.key))).slice(0, Math.max(ringMost, needs.length));
  return { set, entries };
}

/**
 * @param {RingSet | null} set
 * @returns {number[]}
 */
export function anglesFor(set) {
  return set === "gaming" ? gamingAngles : boardAngles;
}

/**
 * @param {number} count
 * @param {{ cx: number, cy: number, rx: number, ry: number }} orbit
 * @param {number[]} [angles]
 * @returns {Slot[] | null}
 */
export function boardSlots(count, orbit, angles = boardAngles) {
  if (count > angles.length) return null;
  return angles.slice(0, count).map((degrees) => {
    const cos = Math.cos((degrees * Math.PI) / 180);
    const sin = Math.sin((degrees * Math.PI) / 180);
    /** @type {Slot["side"]} */
    const side = cos > 0.3 ? "right" : cos < -0.3 ? "left" : sin < 0 ? "top" : "bottom";
    return { x: Math.round(orbit.cx + orbit.rx * cos), y: Math.round(orbit.cy + orbit.ry * sin), side };
  });
}

/**
 * @param {Slot} slot
 * @param {{ cx: number, cy: number }} orbit
 * @returns {{ x: number, y: number }}
 */
export function outwardOf(slot, orbit) {
  return { x: Math.round(slot.x + (slot.x - orbit.cx) * outwardX), y: Math.round(slot.y + (slot.y - orbit.cy) * outwardY) };
}

/**
 * @param {RingSet} set
 * @returns {RingTagView}
 */
export function ringTagView(set) {
  return { set, name: sets[set].name, line: `${sets[set].name} on the ring`, stops: ringOrder.map((one) => ({ name: sets[/** @type {RingSet} */ (one)].name, on: one === set })) };
}
