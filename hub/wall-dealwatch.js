// @ts-check

export const dealRowsShown = 5;
export const dealCaps = { rows: 30, steps: 12, name: 40, note: 120, why: 200, pence: 100_000_000, count: 100_000 };
export const dealVerdicts = ["great", "under", "over", "check", "none", "empty", "hidden"];
const hidden = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]/;
const dayPattern = /^\d{4}-\d{2}-\d{2}$/;

/**
 * @typedef {"great" | "under" | "over" | "check" | "none" | "empty" | "hidden"} DealVerdict
 * @typedef {{ pence: number, from: string }} GuideStep
 * @typedef {{ id: string, name: string, group: string | null, source: string, snoozed: boolean, problem: boolean, matches: number | null, best: number | null, under: number | null, verdict: DealVerdict, guide: number | null, history: GuideStep[], why?: string }} DealWatchRow
 * @typedef {{ kind: "dealwatch", guest: boolean, at: string | null, watching: number, worth: number, great: number, rows: DealWatchRow[], more: number, unread?: boolean, wide: { state: "none", why: string } }} DealWatchPage
 * @typedef {{ id: string, name: string, kind: string, best: string, normal: string, verdict: string, tone: "mint" | "blue" | "warm" | "grey", fill: number, tick: number | null, history: string }} DealWatchLine
 * @typedef {{ count: string, label: string, sub: string, great: string }} DealWatchBig
 * @typedef {{ guest: string, big: DealWatchBig, rows: DealWatchLine[], more: string, empty: string, wide: { title: string, text: string }, note: string }} DealWatchView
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
 * @returns {value is string}
 */
function isText(value, most) {
  return typeof value === "string" && value.length > 0 && [...value].length <= most && !hidden.test(value);
}

/**
 * @param {unknown} value
 * @param {number} most
 * @returns {boolean}
 */
function isCount(value, most) {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= most;
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isStep(value) {
  return isObject(value) && isCount(value.pence, dealCaps.pence) && value.pence !== 0 && typeof value.from === "string" && dayPattern.test(value.from);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isRow(value) {
  if (!isObject(value) || !isText(value.id, dealCaps.name) || !isText(value.name, dealCaps.name) || !isText(value.source, 20)) return false;
  if (value.group !== null && !isText(value.group, 20)) return false;
  if (typeof value.snoozed !== "boolean" || typeof value.problem !== "boolean") return false;
  if (value.why !== undefined && !isText(value.why, dealCaps.note)) return false;
  if (value.matches !== null && !isCount(value.matches, dealCaps.count)) return false;
  if (value.best !== null && !isCount(value.best, dealCaps.pence)) return false;
  if (value.guide !== null && !isCount(value.guide, dealCaps.pence)) return false;
  if (value.under !== null && (typeof value.under !== "number" || !Number.isInteger(value.under) || Math.abs(value.under) > 100_000)) return false;
  if (typeof value.verdict !== "string" || !dealVerdicts.includes(value.verdict)) return false;
  return Array.isArray(value.history) && value.history.length <= dealCaps.steps && value.history.every(isStep);
}

/**
 * @param {unknown} value
 * @returns {value is DealWatchPage}
 */
export function isDealWatchPage(value) {
  if (!isObject(value) || value.kind !== "dealwatch" || typeof value.guest !== "boolean") return false;
  if (value.at !== null && (typeof value.at !== "string" || Number.isNaN(Date.parse(value.at)))) return false;
  if (!isCount(value.watching, 1000) || !isCount(value.worth, 1000) || !isCount(value.great, 1000) || !isCount(value.more, 1000)) return false;
  if (!isObject(value.wide) || value.wide.state !== "none" || !isText(value.wide.why, dealCaps.why)) return false;
  if (!Array.isArray(value.rows) || value.rows.length > dealCaps.rows || !value.rows.every(isRow)) return false;
  return !value.guest || value.rows.length === 0;
}

/**
 * @param {unknown} value
 * @returns {DealWatchPage | null}
 */
export function readDealWatchPage(value) {
  return isDealWatchPage(value) ? value : null;
}

/**
 * @param {number} pence
 * @returns {string}
 */
export function money(pence) {
  const pounds = pence / 100;
  return `£${pence % 100 === 0 ? pounds.toLocaleString("en-GB") : pounds.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/**
 * @param {string} day
 * @returns {string}
 */
function shortDay(day) {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short" }).format(new Date(`${day}T12:00:00Z`));
}

/**
 * @param {GuideStep[]} steps
 * @returns {string}
 */
export function historyText(steps) {
  const now = steps.at(-1);
  if (now === undefined) return "";
  const before = steps.at(-2);
  return before === undefined ? `Normal since ${shortDay(now.from)}` : `Normal since ${shortDay(now.from)}, was ${money(before.pence)}`;
}

export const unreadWords = "The list of searches can't be read just now";

/** @type {Record<DealVerdict, string>} */
export const verdictWords = { great: "Great deal", under: "Worth it", over: "Over normal", check: "Check options", none: "No normal price", empty: "Nothing now", hidden: "" };
/** @type {Record<DealVerdict, "mint" | "blue" | "warm" | "grey">} */
const verdictTones = { great: "mint", under: "blue", over: "warm", check: "grey", none: "grey", empty: "grey", hidden: "grey" };

/**
 * @param {DealWatchRow} row
 * @returns {DealWatchLine}
 */
function lineOf(row) {
  const top = Math.max(row.guide === null ? 0 : row.guide * 1.5, row.best ?? 0, 1);
  const kind = [row.group ?? "", row.source === "hotukdeals" ? "HotUKDeals" : "", row.snoozed ? "snoozed" : "", row.problem ? "has a problem" : ""].filter((one) => one !== "").join(" · ");
  return {
    id: row.id,
    name: row.name,
    kind,
    best: row.best === null ? "–" : money(row.best),
    normal: row.guide === null ? "No normal price set" : `Normal ${money(row.guide)}`,
    verdict: row.verdict === "under" && row.under !== null && row.under > 0 ? `${row.under}% under` : row.verdict === "over" && row.under !== null ? `${-row.under}% over` : verdictWords[row.verdict],
    tone: verdictTones[row.verdict],
    fill: row.best === null || row.guide === null ? 0 : Math.round((row.best / top) * 1000) / 10,
    tick: row.guide === null ? null : Math.round((row.guide / top) * 1000) / 10,
    history: historyText(row.history),
  };
}

/**
 * @param {DealWatchPage} page
 * @returns {DealWatchView}
 */
export function dealWatchView(page) {
  const wide = { title: "Wider UK deals", text: `${page.wide.why}.` };
  const at = page.at === null ? "" : new Date(page.at).toLocaleTimeString("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const note = `Best price now is the cheapest match with postage${at === "" ? "" : `, from the check at ${at}`}. Normal prices are your own. It only reads: nothing is bought.`;
  if (page.guest) return { guest: "Private while guests are here", big: { count: "", label: "", sub: "", great: "" }, rows: [], more: "", empty: "", wide, note: "" };
  const shown = page.rows.slice(0, dealRowsShown);
  const left = page.rows.length - shown.length + page.more;
  return {
    guest: "",
    big: {
      count: String(page.worth),
      label: "worth a look now",
      sub: `of ${page.watching} search${page.watching === 1 ? "" : "es"} watched`,
      great: page.great === 0 ? "" : `${page.great} great deal${page.great === 1 ? "" : "s"}`,
    },
    rows: shown.map(lineOf),
    more: left > 0 ? `+ ${left} more on the phone` : "",
    empty: page.rows.length > 0 ? "" : page.unread === true ? unreadWords : "No searches are switched on yet",
    wide,
    note,
  };
}
