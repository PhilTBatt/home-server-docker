// @ts-check

export const trainWatchKeys = ["from", "at", "to", "stop", "side", "minutes", "expected", "left", "late", "platform", "state", "standIn"];
export const trainWatchMost = 3;
export const trainWatchNameMost = 60;
export const trainWatchStates = ["watching", "due", "gone", "cancelled"];

/**
 * @typedef {{ from: string, at: string, to: string | null, stop: string, side: "leave" | "arrive", minutes: number, expected: string | null, left: number | null, late: number | null, platform: string | null, state: "watching" | "due" | "gone" | "cancelled", standIn: boolean }} WallTrainWatch
 * @typedef {{ big: string, unit: string, title: string, line: string, state: WallTrainWatch["state"], standIn: boolean, label: string }} TrainWatchRow
 */

const hidden = /[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/;
const clockPattern = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * @param {unknown} value
 * @returns {value is string}
 */
function isName(value) {
  return typeof value === "string" && value.trim() !== "" && [...value].length <= trainWatchNameMost && !hidden.test(value);
}

/**
 * @param {unknown} value
 * @param {number} lowest
 * @param {number} highest
 * @returns {value is number}
 */
function isWhole(value, lowest, highest) {
  return typeof value === "number" && Number.isInteger(value) && value >= lowest && value <= highest;
}

/**
 * @param {unknown} value
 * @returns {value is WallTrainWatch}
 */
function isTrainWatch(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const one = /** @type {Record<string, unknown>} */ (value);
  if (Object.keys(one).length !== trainWatchKeys.length || !trainWatchKeys.every((key) => key in one)) return false;
  return (
    isName(one.from) &&
    typeof one.at === "string" &&
    clockPattern.test(one.at) &&
    (one.to === null || isName(one.to)) &&
    isName(one.stop) &&
    (one.side === "leave" || one.side === "arrive") &&
    isWhole(one.minutes, 1, 120) &&
    (one.expected === null || (typeof one.expected === "string" && clockPattern.test(one.expected))) &&
    (one.left === null || isWhole(one.left, 0, 14_400)) &&
    (one.late === null || isWhole(one.late, -999, 999)) &&
    (one.platform === null || (typeof one.platform === "string" && /^[A-Za-z0-9 -]{1,8}$/.test(one.platform))) &&
    typeof one.state === "string" &&
    trainWatchStates.includes(one.state) &&
    typeof one.standIn === "boolean"
  );
}

/**
 * @param {unknown} value
 * @returns {value is WallTrainWatch[]}
 */
export function isWallTrainWatches(value) {
  return Array.isArray(value) && value.length <= trainWatchMost && value.every(isTrainWatch);
}

/**
 * @param {{ trainWatch: unknown, opened: boolean, resting: boolean, bedtime: boolean, busy: boolean }} input
 * @returns {boolean}
 */
export function trainWatchShown(input) {
  return isWallTrainWatches(input.trainWatch) && input.trainWatch.length > 0 && !input.opened && !input.resting && !input.bedtime && !input.busy;
}

/**
 * @param {number | null} late
 * @returns {string}
 */
function lateWords(late) {
  if (late === null) return "";
  if (late === 0) return " · on time";
  return late > 0 ? ` · ${late} late` : ` · ${-late} early`;
}

/**
 * @param {WallTrainWatch} one
 * @returns {TrainWatchRow}
 */
export function trainWatchRow(one) {
  const title = `${one.at} from ${one.from}`;
  const where = one.side === "leave" ? "leaves" : `gets in to ${one.stop}`;
  const platform = one.platform === null ? "" : ` · platform ${one.platform}`;
  const base = { title, state: one.state, standIn: one.standIn };
  if (one.state === "cancelled") return { ...base, big: "Off", unit: "", line: one.side === "leave" ? "Cancelled" : `Cancelled, won't get in to ${one.stop}`, label: `The ${title} is cancelled` };
  if (one.state === "gone") return { ...base, big: "Gone", unit: "", line: one.side === "leave" ? `Left ${one.expected ?? ""}`.trim() : `Got in to ${one.stop} ${one.expected ?? ""}`.trim(), label: `The ${title} has gone` };
  const big = one.left === null ? "--" : String(one.left);
  const unit = one.left === null ? "" : "min";
  const line = `${where[0].toUpperCase()}${where.slice(1)} ${one.expected ?? "?"}${lateWords(one.late)}${platform}`;
  const warn = one.state === "due" ? `, ${one.minutes} minute warning sent` : `, warns at ${one.minutes} minutes`;
  return { ...base, big, unit, line, label: `The ${title}: ${one.left === null ? "time not known" : `${one.left} minutes`}${warn}` };
}

/**
 * @param {WallTrainWatch[]} list
 * @returns {TrainWatchRow[]}
 */
export function trainWatchRows(list) {
  return list.slice(0, trainWatchMost).map(trainWatchRow);
}

/**
 * @param {TrainWatchRow} row
 * @returns {string}
 */
export function moreWords(row) {
  const short = row.title.replace(" from ", " ");
  if (row.state === "cancelled") return `${short} off`;
  if (row.state === "gone") return `${short} gone`;
  return row.unit === "" ? `${short} ${row.big}` : `${short} ${row.big} min`;
}

/**
 * @param {string} tag
 * @param {string} className
 * @param {string} text
 * @returns {HTMLElement}
 */
function part(tag, className, text) {
  const made = document.createElement(tag);
  made.className = className;
  made.textContent = text;
  return made;
}

/**
 * @param {HTMLElement} box
 * @param {unknown} trainWatch
 * @param {boolean} on
 */
export function drawTrainWatch(box, trainWatch, on) {
  if (box.hidden !== !on) box.hidden = !on;
  document.body.classList.toggle("twc-on", on);
  if (!on || !isWallTrainWatches(trainWatch)) return;
  const rows = trainWatchRows(trainWatch);
  const key = JSON.stringify(rows);
  if (box.dataset.shown === key) return;
  box.dataset.shown = key;
  const [first, ...more] = rows;
  const line = document.createElement("div");
  line.className = `twc-row twc-${first.state}`;
  line.setAttribute("aria-label", first.label);
  const count = part("span", "twc-big", first.big);
  if (first.unit !== "") count.append(part("span", "twc-unit", ` ${first.unit}`));
  const words = document.createElement("span");
  words.className = "twc-words";
  words.append(part("span", "twc-title", first.title), part("span", "twc-line", first.standIn ? `${first.line} \u00b7 stand-in` : first.line));
  line.append(count, words);
  const extra = more.length === 0 ? [] : [part("div", "twc-more", `Also ${more.map(moreWords).join(" \u00b7 ")}`)];
  for (const one of extra) one.setAttribute("aria-label", more.map((row) => row.label).join(". "));
  box.replaceChildren(line, ...extra);
}
