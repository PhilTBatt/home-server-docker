// @ts-check

export const notebookKinds = /** @type {const} */ (["board", "print", "simulation", "experiment"]);
/** @type {Record<NotebookKind, string>} */
export const kindWords = { board: "Board", print: "Print", simulation: "Simulation", experiment: "Experiment" };
export const wallCardsMost = 8;

/**
 * @typedef {typeof notebookKinds[number]} NotebookKind
 * @typedef {{ id: string, kind: NotebookKind, title: string, notes: string, at: string, photo: string | null, photos: number }} NotebookPageEntry
 * @typedef {{ kind: "notebook", guest: boolean, count: number, photos: number, kinds: Record<NotebookKind, number>, entries: NotebookPageEntry[] }} NotebookPage
 * @typedef {{ id: string, kind: NotebookKind, kindWord: string, when: string, title: string, notes: string, photo: string | null, more: string }} NotebookCardView
 * @typedef {{ counts: string, note: string, empty: string, cards: NotebookCardView[] }} NotebookView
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
function isCount(value) {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 1_000_000;
}

/**
 * @param {unknown} value
 * @returns {value is NotebookPageEntry}
 */
export function isNotebookEntry(value) {
  if (!isObject(value)) return false;
  return (
    typeof value.id === "string" &&
    /^[0-9a-f]{12}$/.test(value.id) &&
    typeof value.kind === "string" &&
    /** @type {readonly string[]} */ (notebookKinds).includes(value.kind) &&
    typeof value.title === "string" &&
    value.title.length <= 80 &&
    typeof value.notes === "string" &&
    value.notes.length <= 140 &&
    typeof value.at === "string" &&
    Number.isFinite(Date.parse(value.at)) &&
    (value.photo === null || (typeof value.photo === "string" && /^[0-9a-f]{16}$/.test(value.photo))) &&
    typeof value.photos === "number" &&
    Number.isInteger(value.photos) &&
    value.photos >= 0 &&
    value.photos <= 6
  );
}

/**
 * @param {unknown} value
 * @returns {value is NotebookPage}
 */
export function isNotebookPage(value) {
  if (!isObject(value) || value.kind !== "notebook" || typeof value.guest !== "boolean" || !isCount(value.count) || !isCount(value.photos) || !isObject(value.kinds)) return false;
  const kinds = value.kinds;
  return notebookKinds.every((kind) => isCount(kinds[kind])) && Array.isArray(value.entries) && value.entries.length <= wallCardsMost && value.entries.every(isNotebookEntry);
}

/**
 * @param {Date} at
 * @returns {{ day: string, time: string }}
 */
function london(at) {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(at);
  /** @param {string} type */
  const part = (type) => parts.find((one) => one.type === type)?.value ?? "";
  return { day: `${part("year")}-${part("month")}-${part("day")}`, time: `${part("hour")}:${part("minute")}` };
}

/**
 * @param {string} at
 * @param {number} now
 * @returns {string}
 */
export function whenWords(at, now) {
  const then = london(new Date(at));
  const today = london(new Date(now)).day;
  const yesterday = london(new Date(Date.parse(`${today}T12:00:00Z`) - 86_400_000)).day;
  if (then.day === today) return `Today ${then.time}`;
  if (then.day === yesterday) return `Yesterday ${then.time}`;
  const parts = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).formatToParts(new Date(`${then.day}T12:00:00Z`));
  /** @param {string} type */
  const part = (type) => parts.find((one) => one.type === type)?.value ?? "";
  const year = then.day.slice(0, 4) === today.slice(0, 4) ? "" : ` ${then.day.slice(0, 4)}`;
  return `${part("weekday")} ${part("day")} ${part("month")}${year}`;
}

/**
 * @param {number} count
 * @param {string} one
 * @param {string} many
 * @returns {string}
 */
function counted(count, one, many) {
  return `${count} ${count === 1 ? one : many}`;
}

/**
 * @param {NotebookPage} page
 * @param {number} now
 * @returns {NotebookView}
 */
export function notebookView(page, now) {
  const kinds = notebookKinds.filter((kind) => page.kinds[kind] > 0).map((kind) => counted(page.kinds[kind], kindWords[kind].toLowerCase(), `${kindWords[kind].toLowerCase()}s`));
  const counts = page.count === 0 ? "Nothing logged yet" : [counted(page.count, "entry", "entries"), ...kinds, counted(page.photos, "photo", "photos")].join(" · ");
  if (page.guest) return { counts, note: "", empty: "The lab notebook is private while guests are here.", cards: [] };
  const cards = page.entries.map((entry) => ({
    id: entry.id,
    kind: entry.kind,
    kindWord: kindWords[entry.kind],
    when: whenWords(entry.at, now),
    title: entry.title,
    notes: entry.notes,
    photo: entry.photo === null ? null : `/api/notebook/photos/${entry.photo}`,
    more: entry.photos > 1 ? `+${entry.photos - 1}` : "",
  }));
  const shown = cards.length < page.count ? `The newest ${cards.length}. ` : "";
  return { counts, note: `${shown}Log from the phone's Workshop. Ask Jarvis to find anything in it.`, empty: cards.length === 0 ? "Nothing logged yet: log a board, print, simulation or experiment with Add a note, in the Log on the phone's Workshop page." : "", cards };
}
