// @ts-check

export const commuteWays = ["morning", "evening"];
export const commuteBys = ["tap", "usual"];
export const mostJourneysShown = 8;
export const mostLate = 600;
export const monthsShown = 6;

/**
 * @typedef {{ due: string, late: number | null, cancelled: boolean }} CommuteTrain
 * @typedef {{ planned: string | null, caught: string | null, made: boolean | null, late: number | null }} CommuteChange
 * @typedef {{ day: string, way: string, planned: string | null, taken: string | null, by: string | null, late: number | null, cancelled: boolean, change: CommuteChange | null, lost: number | null, tram: null, trains: CommuteTrain[] }} CommuteJourney
 * @typedef {{ way: string, train: string, days: number, onTime: number, averageLate: number }} CommuteReliable
 * @typedef {{ month: string, journeys: number, known: number, trains: number, late: number, cancelled: number, lost: number, changes: { made: number, missed: number } | null, reliable: CommuteReliable | null }} CommuteStats
 * @typedef {{ month: string, journeys: number, late: number, lost: number }} CommuteMonth
 * @typedef {{ kind: "commute", at: string, month: string, lateFrom: number, stats: CommuteStats, months: CommuteMonth[], journeys: CommuteJourney[], today: { way: string, trains: number, tapped: boolean }[], kept: { journeys: number, from: string | null }, trams: "not counted" }} CommutePage
 * @typedef {{ day: string, way: string, trains: string, late: string, tone: string, change: string, lost: string }} CommuteRow
 * @typedef {{ label: string, lost: string, pct: number, now: boolean }} CommuteBar
 * @typedef {{ month: string, late: string, lateOf: string, lost: string, changes: string, changesOf: string, cancelled: string, reliable: string, rows: CommuteRow[], more: string, bars: CommuteBar[], note: string, empty: boolean }} CommuteShown
 */

const dayWords = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric" });
const monthWords = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", month: "long", year: "numeric" });
const shortMonth = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", month: "short" });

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
 * @returns {boolean}
 */
function isLate(value) {
  return value === null || (typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= mostLate);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isClock(value) {
  return typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isMonth(value) {
  return typeof value === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isDay(value) {
  return typeof value === "string" && /^\d{4}-\d\d-\d\d$/.test(value);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isJourney(value) {
  if (!isObject(value) || !isDay(value.day) || typeof value.way !== "string" || !commuteWays.includes(value.way)) return false;
  if (!(value.planned === null || isClock(value.planned)) || !(value.taken === null || isClock(value.taken))) return false;
  if (!(value.by === null || (typeof value.by === "string" && commuteBys.includes(value.by)))) return false;
  if (!isLate(value.late) || !isLate(value.lost) || typeof value.cancelled !== "boolean" || value.tram !== null) return false;
  const change = value.change;
  if (change !== null && !(isObject(change) && (change.planned === null || isClock(change.planned)) && (change.caught === null || isClock(change.caught)) && (change.made === null || typeof change.made === "boolean") && isLate(change.late))) return false;
  return Array.isArray(value.trains) && value.trains.length <= 12 && value.trains.every((one) => isObject(one) && isClock(one.due) && isLate(one.late) && typeof one.cancelled === "boolean");
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isStats(value) {
  if (!isObject(value) || !isMonth(value.month)) return false;
  if (![value.journeys, value.known, value.trains, value.late, value.cancelled, value.lost].every(isCount)) return false;
  if (value.changes !== null && !(isObject(value.changes) && isCount(value.changes.made) && isCount(value.changes.missed))) return false;
  const reliable = value.reliable;
  return reliable === null || (isObject(reliable) && typeof reliable.way === "string" && commuteWays.includes(reliable.way) && isClock(reliable.train) && isCount(reliable.days) && isCount(reliable.onTime) && typeof reliable.averageLate === "number" && reliable.averageLate >= 0 && reliable.averageLate <= mostLate);
}

/**
 * @param {unknown} value
 * @returns {value is CommutePage}
 */
export function isCommutePage(value) {
  if (!isObject(value) || value.kind !== "commute" || typeof value.at !== "string" || !Number.isFinite(Date.parse(value.at)) || !isMonth(value.month) || value.lateFrom !== 5 || value.trams !== "not counted") return false;
  if (!isStats(value.stats)) return false;
  if (!Array.isArray(value.months) || value.months.length > 12 || !value.months.every((one) => isObject(one) && isMonth(one.month) && isCount(one.journeys) && isCount(one.late) && isCount(one.lost))) return false;
  if (!Array.isArray(value.journeys) || value.journeys.length > 62 || !value.journeys.every(isJourney)) return false;
  if (!Array.isArray(value.today) || value.today.length > 2 || !value.today.every((one) => isObject(one) && typeof one.way === "string" && commuteWays.includes(one.way) && isCount(one.trains) && typeof one.tapped === "boolean")) return false;
  return isObject(value.kept) && isCount(value.kept.journeys) && (value.kept.from === null || isDay(value.kept.from));
}

/**
 * @param {number} count
 * @param {string} one
 * @param {string} [many]
 * @returns {string}
 */
function counted(count, one, many = `${one}s`) {
  return `${count} ${count === 1 ? one : many}`;
}

/**
 * @param {number} minutes
 * @returns {string}
 */
export function minutesText(minutes) {
  const whole = Math.max(0, Math.round(minutes));
  if (whole < 60) return `${whole} min`;
  const rest = whole % 60;
  return rest === 0 ? `${whole / 60} h` : `${Math.floor(whole / 60)} h ${String(rest).padStart(2, "0")}`;
}

/**
 * @param {CommuteJourney} journey
 * @param {number} lateFrom
 * @returns {CommuteRow}
 */
export function journeyRow(journey, lateFrom) {
  const day = dayWords.format(new Date(`${journey.day}T12:00:00Z`));
  const way = journey.way === "morning" ? "Morning" : "Evening";
  const taken = journey.taken === null ? "train not known" : journey.planned !== null && journey.planned !== journey.taken ? `the ${journey.taken}, not the ${journey.planned}` : `the ${journey.taken}`;
  const trains = journey.cancelled ? `${taken}, usual cancelled` : taken;
  const late = journey.taken === null ? "" : journey.late === null ? "time not known" : journey.late === 0 ? "on time" : `${journey.late} min late`;
  const tone = journey.taken === null ? "unknown" : journey.cancelled ? "cancelled" : journey.late !== null && journey.late >= lateFrom ? "late" : (journey.change?.made === false ? "late" : "ok");
  const change = journey.change === null || journey.change.made === null ? "" : journey.change.made ? "change made" : journey.change.caught === null ? "change missed" : `change missed, took the ${journey.change.caught}`;
  const lost = journey.lost === null || journey.lost === 0 ? "" : `${minutesText(journey.lost)} lost`;
  return { day, way, trains, late, tone, change, lost };
}

/**
 * @param {CommutePage} page
 * @returns {CommuteShown}
 */
export function commuteShown(page) {
  const { stats } = page;
  const most = Math.max(1, ...page.months.map((one) => one.lost));
  const reliable = stats.reliable === null ? "Not enough days yet to say which train is most reliable." : `Most reliable: the ${stats.reliable.train} ${stats.reliable.way === "morning" ? "in the morning" : "home"}, on time ${stats.reliable.onTime} of ${counted(stats.reliable.days, "day")}.`;
  return {
    month: monthWords.format(new Date(`${page.month}-15T12:00:00Z`)),
    late: String(stats.late),
    lateOf: `of ${counted(stats.trains, "train")} taken were late`,
    lost: minutesText(stats.lost),
    changes: stats.changes === null ? "" : String(stats.changes.missed),
    changesOf: stats.changes === null ? "" : `of ${counted(stats.changes.made + stats.changes.missed, "change")} missed`,
    cancelled: stats.cancelled === 0 ? "" : `${counted(stats.cancelled, "usual train")} cancelled`,
    reliable,
    rows: page.journeys.slice(0, mostJourneysShown).map((journey) => journeyRow(journey, page.lateFrom)),
    more: page.journeys.length > mostJourneysShown ? `and ${counted(page.journeys.length - mostJourneysShown, "more journey")} this month` : "",
    bars: page.months.slice(-monthsShown).map((one, at, all) => ({ label: shortMonth.format(new Date(`${one.month}-15T12:00:00Z`)), lost: one.lost === 0 ? "" : minutesText(one.lost), pct: Math.round((one.lost / most) * 100), now: at === all.length - 1 })),
    note: `Late means ${page.lateFrom} minutes or more. Trams aren't counted.${stats.journeys > stats.known ? ` ${counted(stats.journeys - stats.known, "journey")} with the train not known.` : ""}`,
    empty: page.journeys.length === 0,
  };
}
