// @ts-check

export const sharedLatestMost = 6;
export const sharedPrintMost = 10;
export const hidden = /[\u0000-\u001f\u007f-\u009f\u00a0\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]/;
const stamp = /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/;
export const hostPattern = /^[a-z0-9]([a-z0-9.-]{0,251}[a-z0-9])?$/i;
const day = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short" });
const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" });
const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/**
 * @typedef {{ title: string | null, text: string | null, host: string | null, print: boolean, at: string }} SharedRow
 * @typedef {{ kind: "shared", total: number, printTotal: number, latest: SharedRow[], print: SharedRow[] }} SharedPage
 * @typedef {{ title: string, words: string, meta: string, print: boolean }} SharedRowView
 * @typedef {{ headline: string, sub: string, tone: "ok" | "quiet", latest: SharedRowView[], latestNone: string, latestMore: string, printTitle: string, print: SharedRowView[], printNone: string, printMore: string }} SharedView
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
function isWordsOrNone(value, most) {
  return value === null || (typeof value === "string" && value.length > 0 && [...value].length <= most && !hidden.test(value));
}

/**
 * @param {unknown} value
 * @returns {value is SharedRow}
 */
function isRow(value) {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "at,host,print,text,title") return false;
  if (typeof value.print !== "boolean" || typeof value.at !== "string" || !stamp.test(value.at) || !Number.isFinite(Date.parse(value.at))) return false;
  if (!isWordsOrNone(value.title, 120) || !isWordsOrNone(value.text, 500)) return false;
  if (!(value.host === null || (typeof value.host === "string" && hostPattern.test(value.host)))) return false;
  return value.title !== null || value.text !== null || value.host !== null;
}

/**
 * @param {unknown} value
 * @returns {value is SharedPage}
 */
export function isSharedPage(value) {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "kind,latest,print,printTotal,total" || value.kind !== "shared") return false;
  const counts = [value.total, value.printTotal];
  if (!counts.every((count) => typeof count === "number" && Number.isInteger(count) && count >= 0 && count <= 1000)) return false;
  const { latest, print } = value;
  if (!Array.isArray(latest) || !Array.isArray(print) || latest.length > sharedLatestMost || print.length > sharedPrintMost) return false;
  if (!latest.every(isRow) || !print.every((row) => isRow(row) && row.print)) return false;
  return latest.length <= Number(value.total) && print.length <= Number(value.printTotal) && Number(value.printTotal) <= Number(value.total);
}

/**
 * @param {string} at
 * @param {number} now
 * @returns {string}
 */
export function sharedWhen(at, now) {
  const then = new Date(at);
  return dayKey.format(then) === dayKey.format(new Date(now)) ? `today ${clock.format(then)}` : day.format(then);
}

/**
 * @param {SharedRow} row
 * @param {number} now
 * @returns {SharedRowView}
 */
function rowView(row, now) {
  const title = row.title ?? row.text ?? row.host ?? "";
  return { title, words: row.title === null ? "" : (row.text ?? ""), meta: [row.host !== null && row.host !== title ? row.host : "", sharedWhen(row.at, now)].filter((part) => part !== "").join(" · "), print: row.print };
}

/**
 * @param {number} rest
 * @returns {string}
 */
function more(rest) {
  return rest > 0 ? `and ${rest} more on your phone` : "";
}

/**
 * @param {SharedPage} page
 * @param {number} now
 * @returns {SharedView}
 */
export function sharedView(page, now) {
  const how = "Use any app's share button and pick Home Hub";
  return {
    headline: page.total === 0 ? "Nothing shared yet" : `${page.total} ${page.total === 1 ? "thing" : "things"} shared`,
    sub: page.total === 0 ? how : `${page.printTotal} to print · ${how.charAt(0).toLowerCase()}${how.slice(1)} to add more`,
    tone: page.total === 0 ? "quiet" : "ok",
    latest: page.latest.map((row) => rowView(row, now)),
    latestNone: page.latest.length === 0 ? "Nothing here yet" : "",
    latestMore: more(page.total - page.latest.length),
    printTitle: page.printTotal === 0 ? "Things to print" : `Things to print · ${page.printTotal}`,
    print: page.print.map((row) => ({ ...rowView(row, now), words: "" })),
    printNone: page.print.length === 0 ? "Tick “to print” on your phone when you share something for the printer" : "",
    printMore: more(page.printTotal - page.print.length),
  };
}
