// @ts-check

/**
 * @typedef {{ due: string, destination: string, via: string | null, platform: string | null, expected: string, cancelled: boolean }} DeparturesRow
 * @typedef {{ kind: "departures", state: "ok" | "none" | "failed" | "busy", station: string | null, name: string | null, at: string, rows: DeparturesRow[], buses: number, messages: number }} DeparturesPage
 * @typedef {{ time: string, destination: string, via: string, platform: string, status: string, late: boolean, cancelled: boolean }} BoardLine
 * @typedef {{ key: string, title: string, clock: string, lines: BoardLine[], blanks: number, empty: string | null, foot: string[] }} DeparturesView
 */

export const departuresNote = "A station's departure board, in orange dot-matrix letters on black";
export const boardLines = 7;
const timePattern = /^\d{2}:\d{2}$/;
const londonClock = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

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
function isText(value, most) {
  return typeof value === "string" && value.length <= most;
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isCount(value) {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 1000;
}

/**
 * @param {unknown} value
 * @returns {value is DeparturesRow}
 */
function isRow(value) {
  return isObject(value) && isText(value.due, 10) && timePattern.test(String(value.due)) && isText(value.destination, 80) && (value.via === null || isText(value.via, 40)) && (value.platform === null || isText(value.platform, 4)) && isText(value.expected, 20) && typeof value.cancelled === "boolean";
}

/**
 * @param {unknown} value
 * @returns {value is DeparturesPage}
 */
export function isDeparturesPage(value) {
  if (!isObject(value) || value.kind !== "departures") return false;
  if (value.state !== "ok" && value.state !== "none" && value.state !== "failed" && value.state !== "busy") return false;
  if (!(value.station === null || (typeof value.station === "string" && /^[A-Z]{3}$/.test(value.station)))) return false;
  if (!(value.name === null || isText(value.name, 40))) return false;
  if (typeof value.at !== "string" || Number.isNaN(Date.parse(value.at))) return false;
  return Array.isArray(value.rows) && value.rows.length <= 10 && value.rows.every(isRow) && isCount(value.buses) && isCount(value.messages);
}

/**
 * @param {string} words
 * @returns {string}
 */
function plain(words) {
  return words.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]/g, "").trim();
}

/**
 * @param {DeparturesRow} row
 * @returns {{ status: string, late: boolean }}
 */
function statusOf(row) {
  if (row.cancelled || /^cancel/i.test(row.expected)) return { status: "Cancelled", late: true };
  if (timePattern.test(row.expected)) return { status: row.expected === row.due ? "On time" : `Exp ${row.expected}`, late: row.expected !== row.due };
  if (/^on ?time$/i.test(row.expected)) return { status: "On time", late: false };
  if (/^delayed$/i.test(row.expected)) return { status: "Delayed", late: true };
  return { status: plain(row.expected).slice(0, 9), late: false };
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
 * @param {DeparturesPage} page
 * @param {number} now
 * @returns {DeparturesView}
 */
export function departuresView(page, now) {
  const clock = londonClock.format(new Date(now));
  const lines = page.state === "ok" ? page.rows.slice(0, boardLines).map((row) => ({ time: row.due, destination: plain(row.destination), via: row.via === null ? "" : plain(row.via), platform: row.platform === null ? "" : plain(row.platform), ...statusOf(row), cancelled: row.cancelled || /^cancel/i.test(row.expected) })) : [];
  const title = plain(page.name ?? page.station ?? "No station chosen");
  const empty =
    page.state === "none"
      ? "Say show me the board for a station"
      : page.state === "failed"
        ? "No answer from National Rail"
        : page.state === "busy"
          ? "Asked too often: back shortly"
          : lines.length === 0
            ? "No trains in the next two hours"
            : null;
  const foot = page.state !== "ok" ? [] : [...(page.messages === 0 ? [] : [`${counted(page.messages, "notice", "notices")} on the board`]), ...(page.buses === 0 ? [] : [counted(page.buses, "replacement bus", "replacement buses")])];
  const view = { title, clock, lines, blanks: Math.max(0, boardLines - Math.max(lines.length, empty === null ? 0 : 1)), empty, foot };
  return { ...view, key: JSON.stringify(view) };
}
