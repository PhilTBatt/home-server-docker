// @ts-check

export const notebookKinds = /** @type {const} */ (["board", "print", "simulation", "experiment"]);
/** @type {Record<NotebookKind, string>} */
export const kindWords = { board: "Board", print: "Print", simulation: "Simulation", experiment: "Experiment" };
/** @type {Record<NotebookKind, string>} */
export const kindPlurals = { board: "Boards", print: "Prints", simulation: "Simulations", experiment: "Experiments" };
export const mostTitle = 80;
export const mostNotes = 4000;
export const mostPhotos = 6;
export const photoLongSide = 1600;
export const photoQuality = 0.85;

/**
 * @typedef {typeof notebookKinds[number]} NotebookKind
 * @typedef {{ id: string, kind: NotebookKind, title: string, notes: string, at: string, photos: string[], sentAt: string | null }} NotebookEntry
 * @typedef {{ count: number, photos: number, kinds: Record<NotebookKind, number>, brain: boolean, entries: NotebookEntry[], more: number }} NotebookList
 * @typedef {{ words: string[], matches: NotebookEntry[], more: number }} NotebookFound
 * @typedef {{ id: string, kind: string, title: string, time: string, notes: string, photos: string[], sent: string }} EntryView
 * @typedef {{ day: string, label: string, entries: EntryView[] }} DayView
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
 * @returns {value is NotebookKind}
 */
export function isKind(value) {
  return typeof value === "string" && /** @type {readonly string[]} */ (notebookKinds).includes(value);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isCount(value) {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 1_000_000;
}

/**
 * @param {unknown} value
 * @returns {NotebookEntry | null}
 */
export function entryFrom(value) {
  if (!isObject(value)) return null;
  const { id, kind, title, notes, at, photos, sentAt } = value;
  if (typeof id !== "string" || !/^[0-9a-f]{12}$/.test(id) || !isKind(kind) || typeof title !== "string" || title.length > mostTitle || typeof notes !== "string" || notes.length > mostNotes) return null;
  if (typeof at !== "string" || !Number.isFinite(Date.parse(at))) return null;
  if (!Array.isArray(photos) || photos.length > mostPhotos || !photos.every((one) => typeof one === "string" && /^[0-9a-f]{16}$/.test(one))) return null;
  if (sentAt !== null && (typeof sentAt !== "string" || !Number.isFinite(Date.parse(sentAt)))) return null;
  return { id, kind, title, notes, at, photos: [...photos], sentAt };
}

/**
 * @param {unknown} value
 * @returns {NotebookEntry[] | null}
 */
function entriesFrom(value) {
  if (!Array.isArray(value) || value.length > 100) return null;
  const entries = value.map(entryFrom);
  return entries.every((one) => one !== null) ? /** @type {NotebookEntry[]} */ (entries) : null;
}

/**
 * @param {unknown} value
 * @returns {NotebookList | null}
 */
export function listFrom(value) {
  if (!isObject(value) || !isCount(value.count) || !isCount(value.photos) || !isCount(value.more) || typeof value.brain !== "boolean" || !isObject(value.kinds)) return null;
  const kinds = value.kinds;
  if (!notebookKinds.every((kind) => isCount(kinds[kind]))) return null;
  const entries = entriesFrom(value.entries);
  if (entries === null) return null;
  return { count: /** @type {number} */ (value.count), photos: /** @type {number} */ (value.photos), kinds: /** @type {Record<NotebookKind, number>} */ (Object.fromEntries(notebookKinds.map((kind) => [kind, kinds[kind]]))), brain: value.brain, entries, more: /** @type {number} */ (value.more) };
}

/**
 * @param {unknown} value
 * @returns {NotebookFound | null}
 */
export function foundFrom(value) {
  if (!isObject(value) || !isCount(value.more) || !Array.isArray(value.words) || !value.words.every((word) => typeof word === "string")) return null;
  const matches = entriesFrom(value.matches);
  if (matches === null) return null;
  return { words: /** @type {string[]} */ (value.words), matches, more: /** @type {number} */ (value.more) };
}

/**
 * @param {Date} at
 * @returns {{ day: string, time: string }}
 */
export function londonParts(at) {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(at);
  /** @param {string} type */
  const part = (type) => parts.find((one) => one.type === type)?.value ?? "";
  return { day: `${part("year")}-${part("month")}-${part("day")}`, time: `${part("hour")}:${part("minute")}` };
}

/**
 * @param {string} day
 * @param {Date} now
 * @returns {string}
 */
export function dayLabel(day, now) {
  const today = londonParts(now).day;
  const yesterday = londonParts(new Date(Date.parse(`${today}T12:00:00Z`) - 86_400_000)).day;
  if (day === today) return "Today";
  if (day === yesterday) return "Yesterday";
  const parts = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).formatToParts(new Date(`${day}T12:00:00Z`));
  /** @param {string} type */
  const part = (type) => parts.find((one) => one.type === type)?.value ?? "";
  const year = day.slice(0, 4) === today.slice(0, 4) ? "" : ` ${day.slice(0, 4)}`;
  return `${part("weekday")} ${part("day")} ${part("month")}${year}`;
}

/**
 * @param {NotebookEntry} entry
 * @returns {EntryView}
 */
export function entryView(entry) {
  const sent = entry.sentAt === null ? "" : "In the brain's inbox";
  return { id: entry.id, kind: kindWords[entry.kind], title: entry.title, time: londonParts(new Date(entry.at)).time, notes: entry.notes, photos: entry.photos.map((photo) => `/api/notebook/photos/${photo}`), sent };
}

/**
 * @param {NotebookEntry[]} newestFirst
 * @param {Date} now
 * @returns {DayView[]}
 */
export function timeline(newestFirst, now) {
  /** @type {DayView[]} */
  const days = [];
  for (const entry of newestFirst) {
    const day = londonParts(new Date(entry.at)).day;
    const last = days.at(-1);
    if (last !== undefined && last.day === day) last.entries.push(entryView(entry));
    else days.push({ day, label: dayLabel(day, now), entries: [entryView(entry)] });
  }
  return days;
}

/**
 * @param {unknown} kind
 * @param {string} title
 * @param {string} notes
 * @returns {{ body: { kind: NotebookKind, title: string, notes: string } } | { problem: string }}
 */
export function draftFrom(kind, title, notes) {
  if (!isKind(kind)) return { problem: "Pick what it is: a board, a print, a simulation or an experiment." };
  const cleanTitle = title.trim();
  if (cleanTitle === "") return { problem: "Give it a title." };
  if (cleanTitle.length > mostTitle) return { problem: `Keep the title to ${mostTitle} characters.` };
  const cleanNotes = notes.replace(/\r\n?/g, "\n").trim();
  if (cleanNotes.length > mostNotes) return { problem: `Keep the notes to ${mostNotes} characters.` };
  return { body: { kind, title: cleanTitle, notes: cleanNotes } };
}

/**
 * @param {number} width
 * @param {number} height
 * @param {number} [most]
 * @returns {{ width: number, height: number }}
 */
export function photoSize(width, height, most = photoLongSide) {
  if (!(width > 0) || !(height > 0)) return { width: 0, height: 0 };
  const scale = Math.min(1, most / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/**
 * @param {NotebookList} list
 * @returns {string}
 */
export function countsLine(list) {
  if (list.count === 0) return "Nothing logged yet.";
  const kinds = notebookKinds.filter((kind) => list.kinds[kind] > 0).map((kind) => `${list.kinds[kind]} ${list.kinds[kind] === 1 ? kindWords[kind].toLowerCase() : kindPlurals[kind].toLowerCase()}`);
  return `${list.count} ${list.count === 1 ? "entry" : "entries"}: ${kinds.join(", ")}. ${list.photos} ${list.photos === 1 ? "photo" : "photos"}.`;
}
