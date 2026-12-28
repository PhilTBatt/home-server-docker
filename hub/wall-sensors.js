// @ts-check

export const hidden = /[\u0000-\u001f\u007f-\u009f\u00a0\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]/;
const stamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" });
const day = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short" });
const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/**
 * @typedef {{ name: string, temp: number | null, humidity: number | null, quiet: boolean }} AirPart
 * @typedef {{ name: string, open: boolean | null, since: string | null, quiet: boolean }} OpenPart
 * @typedef {{ kind: "sensors", boards: number, room: AirPart | null, filament: (AirPart & { damp?: number }) | null, door: OpenPart | null, window: OpenPart | null, silent?: number, guest?: true }} SensorsPage
 * @typedef {{ label: string, value: string, sub: string, tone: "ok" | "warm" | "quiet" }} Tile
 * @typedef {{ headline: string, sub: string, tone: "ok" | "quiet", big: { temp: string, humidity: string, label: string, quiet: boolean } | null, tiles: Tile[] }} SensorsView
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
 * @returns {boolean}
 */
function isName(value) {
  return typeof value === "string" && value.length > 0 && [...value].length <= 40 && !hidden.test(value);
}

/**
 * @param {unknown} value
 * @param {number} least
 * @param {number} most
 * @returns {boolean}
 */
function numberOrNone(value, least, most) {
  return value === null || (typeof value === "number" && Number.isFinite(value) && value >= least && value <= most);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isAir(value) {
  if (value === null) return true;
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "humidity,name,quiet,temp") return false;
  if (!isName(value.name) || typeof value.quiet !== "boolean" || !numberOrNone(value.temp, -40, 85) || !numberOrNone(value.humidity, 0, 100)) return false;
  return !value.quiet || (value.temp === null && value.humidity === null);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isBox(value) {
  if (!isObject(value) || !("damp" in value)) return isAir(value);
  const { damp, ...air } = value;
  return numberOrNone(damp, 0, 100) && isAir(air) && typeof air.humidity === "number" && air.humidity > Number(damp);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isOpening(value) {
  if (value === null) return true;
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "name,open,quiet,since") return false;
  if (!isName(value.name) || typeof value.quiet !== "boolean" || !(value.open === null || typeof value.open === "boolean")) return false;
  if (!(value.since === null || (typeof value.since === "string" && stamp.test(value.since) && Number.isFinite(Date.parse(value.since))))) return false;
  if (value.quiet) return value.open === null && value.since === null;
  return (value.open === null) === (value.since === null);
}

/**
 * @param {unknown} value
 * @returns {value is SensorsPage}
 */
export function isSensorsPage(value) {
  if (!isObject(value) || value.kind !== "sensors" || Object.keys(value).filter((key) => key !== "silent" && key !== "guest").sort().join(",") !== "boards,door,filament,kind,room,window") return false;
  if ("guest" in value && (value.guest !== true || value.boards !== 0)) return false;
  if (typeof value.boards !== "number" || !Number.isInteger(value.boards) || value.boards < 0 || value.boards > 16) return false;
  if ("silent" in value && !(typeof value.silent === "number" && Number.isInteger(value.silent) && value.silent > 0 && value.silent <= value.boards)) return false;
  return isAir(value.room) && isBox(value.filament) && isOpening(value.door) && isOpening(value.window);
}

/**
 * @param {string} at
 * @param {number} now
 * @returns {string}
 */
export function sensorsWhen(at, now) {
  const then = new Date(at);
  return dayKey.format(then) === dayKey.format(new Date(now)) ? clock.format(then) : `${day.format(then)}, ${clock.format(then)}`;
}

/**
 * @param {string} label
 * @param {OpenPart} part
 * @param {number} now
 * @returns {Tile}
 */
function openTile(label, part, now) {
  if (part.quiet || part.open === null || part.since === null) return { label, value: part.quiet ? "Not heard from" : "No reading", sub: part.name, tone: "quiet" };
  return { label, value: part.open ? "Open" : "Shut", sub: `since ${sensorsWhen(part.since, now)}`, tone: part.open ? "warm" : "ok" };
}

/**
 * @param {AirPart & { damp?: number }} part
 * @returns {Tile}
 */
function boxTile(part) {
  if (part.quiet || part.humidity === null) return { label: "Filament box", value: part.quiet ? "Not heard from" : "No reading", sub: part.name, tone: "quiet" };
  const words = part.damp === undefined ? "humidity" : `damp: over ${part.damp}%`;
  return { label: "Filament box", value: `${Math.round(part.humidity)}%`, sub: part.temp === null ? words : `${words} \u00b7 ${part.temp.toFixed(1)}\u00b0`, tone: part.damp === undefined ? "ok" : "warm" };
}

/**
 * @param {SensorsPage} page
 * @param {number} now
 * @returns {SensorsView}
 */
export function sensorsView(page, now) {
  if (page.guest === true) return { headline: "Not shown to guests", sub: "What the sensors say is private while guests are here", tone: "quiet", big: null, tiles: [] };
  if (page.boards === 0) return { headline: "No boards yet", sub: "Build one in the circuit studio, then add it on your phone under More, My room", tone: "quiet", big: null, tiles: [] };
  const room = page.room;
  const big = room === null ? null : { temp: room.temp === null ? "\u2013" : `${room.temp.toFixed(1)}\u00b0`, humidity: room.humidity === null ? "" : `${Math.round(room.humidity)}% humidity`, label: room.quiet ? `${room.name} \u00b7 not heard from` : room.name, quiet: room.quiet };
  /** @type {Tile[]} */
  const tiles = [];
  if (page.door !== null) tiles.push(openTile("Door", page.door, now));
  if (page.window !== null) tiles.push(openTile("Window", page.window, now));
  if (page.filament !== null) tiles.push(boxTile(page.filament));
  const quiet = page.silent ?? [room, page.door, page.window, page.filament].filter((part) => part !== null && part.quiet).length;
  return { headline: big === null ? "The sensors" : "Your room", sub: quiet === 0 ? `${page.boards} ${page.boards === 1 ? "board" : "boards"}, all heard from` : page.boards === 1 ? "Not heard from in the last 5 minutes" : `${quiet} of ${page.boards} not heard from in the last 5 minutes`, tone: "ok", big, tiles };
}
