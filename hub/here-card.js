// @ts-check
import { skies, skyWords } from "./wall-weather.js";

export const hereHoursShown = 6;
const hidden = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]/;
const wheres = ["home", "away", "unknown", "guest"];

/**
 * @typedef {{ at: string, temp: number | null, rainChance: number | null }} HereHour
 * @typedef {{ source: string, state: string, why: string | null, fetchedAt: string | null, stale: boolean, now?: unknown, hours: HereHour[] }} HereForecast
 * @typedef {{ on: true, where: "home" | "away" | "unknown" | "guest", forecastFor: "here" | "home", why: string | null, lastSeen: string | null, forecast: HereForecast | null, summary: string | null, home: string | null, credit: string }} HereReply
 * @typedef {{ time: string, temp: string, rain: string }} HereHourLine
 * @typedef {{ where: string, summary: string, hours: HereHourLine[], why: string, home: string, credit: string, away: boolean }} HereCardView
 */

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
 * @returns {boolean}
 */
function isTextOrNull(value, most) {
  return value === null || (typeof value === "string" && value.length > 0 && [...value].length <= most && !hidden.test(value));
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isTimeOrNull(value) {
  return value === null || (typeof value === "string" && !Number.isNaN(Date.parse(value)));
}

/**
 * @param {unknown} value
 * @param {number} low
 * @param {number} high
 * @returns {boolean}
 */
function isNumberOrNull(value, low, high) {
  return value === null || (typeof value === "number" && Number.isFinite(value) && value >= low && value <= high);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isHour(value) {
  return isObject(value) && typeof value.at === "string" && !Number.isNaN(Date.parse(value.at)) && isNumberOrNull(value.temp, -90, 60) && isNumberOrNull(value.rainChance, 0, 100);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isForecast(value) {
  return isObject(value) && typeof value.source === "string" && typeof value.state === "string" && isTextOrNull(value.why, 200) && isTimeOrNull(value.fetchedAt) && typeof value.stale === "boolean" && Array.isArray(value.hours) && value.hours.length <= 400 && value.hours.every(isHour);
}

/**
 * @param {unknown} value
 * @returns {value is HereReply}
 */
export function isHereReply(value) {
  if (!isObject(value) || value.on !== true || typeof value.where !== "string" || !wheres.includes(value.where)) return false;
  if (value.forecastFor !== "here" && value.forecastFor !== "home") return false;
  if (!isTextOrNull(value.why, 200) || !isTimeOrNull(value.lastSeen) || !isTextOrNull(value.summary, 200) || !isTextOrNull(value.home, 200)) return false;
  if (typeof value.credit !== "string" || value.credit.length > 120 || hidden.test(value.credit)) return false;
  return value.forecast === null || isForecast(value.forecast);
}

/**
 * @param {string} at
 * @returns {string}
 */
export function hereClock(at) {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(at));
}

/**
 * @param {number | null} value
 * @returns {string}
 */
function degrees(value) {
  return value === null ? "-" : `${Math.round(value) === 0 ? 0 : Math.round(value)}\u00b0`;
}

/**
 * @param {HereReply} reply
 * @param {number} now
 * @returns {HereCardView}
 */
export function hereCard(reply, now) {
  const away = reply.forecastFor === "here";
  const seen = reply.lastSeen === null ? "" : ` (your phone's position from ${hereClock(reply.lastSeen)})`;
  const where =
    reply.where === "guest"
      ? "Guest mode: home's forecast"
      : reply.where === "home"
        ? "At home: home's forecast"
        : reply.where === "unknown"
          ? "Where you are isn't known: home's forecast"
          : away
            ? `Away: the forecast for where you are${seen}`
            : `Away: home's forecast for now${seen}`;
  const from = Math.floor(now / 3_600_000) * 3_600_000;
  const hours = (reply.forecast?.hours ?? [])
    .filter((hour) => Date.parse(hour.at) >= from)
    .slice(0, hereHoursShown)
    .map((hour) => ({ time: hereClock(hour.at), temp: degrees(hour.temp), rain: hour.rainChance === null ? "-" : `${hour.rainChance}%` }));
  return {
    where,
    summary: reply.summary ?? "No forecast just now",
    hours,
    why: reply.where === "home" || reply.where === "guest" ? "" : (reply.why ?? ""),
    home: away && reply.home !== null ? `At home: ${reply.home}` : "",
    credit: reply.credit,
    away,
  };
}

/**
 * @param {HereReply} reply
 * @param {number} now
 * @returns {import("./home-tiles.js").Part[]}
 */
export function weatherTile(reply, now) {
  const from = Math.floor(now / 3_600_000) * 3_600_000;
  const hours = (reply.forecast?.hours ?? []).filter((hour) => Date.parse(hour.at) >= from).slice(0, 8);
  const seen = reply.forecast?.now;
  const sky = isObject(seen) && typeof seen.sky === "string" && skies.includes(seen.sky) && seen.sky !== "unknown" ? /** @type {Record<string, string>} */ (skyWords)[seen.sky].toLowerCase() : "";
  const temp = isObject(seen) && isNumberOrNull(seen.temp, -90, 60) && typeof seen.temp === "number" ? seen.temp : (hours[0]?.temp ?? null);
  if (hours.length === 0 && temp === null) return [{ is: "line", text: "No forecast just now" }];
  return [
    { is: "big", text: degrees(temp), unit: sky },
    ...(hours.some((hour) => hour.rainChance !== null) ? [/** @type {import("./home-tiles.js").Part} */ ({ is: "picture", picture: { draw: "rain", chances: hours.map((hour) => hour.rainChance) } }), /** @type {import("./home-tiles.js").Part} */ ({ is: "line", text: `Chance of rain, next ${hours.length} ${hours.length === 1 ? "hour" : "hours"}` })] : []),
    ...(reply.forecastFor === "here" ? [/** @type {import("./home-tiles.js").Part} */ ({ is: "line", text: "Where you are" })] : []),
  ];
}
