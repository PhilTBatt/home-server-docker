// @ts-check

export const countdownKeys = ["name", "date", "days"];
export const countdownsMost = 3;
export const countdownNameMost = 40;

/**
 * @typedef {{ name: string, date: string, days: number }} WallCountdown
 * @typedef {{ name: string, left: string, unit: string, when: string, today: boolean }} CountdownRow
 */

/**
 * @param {unknown} value
 * @returns {value is WallCountdown}
 */
function isCountdown(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const one = /** @type {Record<string, unknown>} */ (value);
  if (Object.keys(one).length !== countdownKeys.length || !countdownKeys.every((key) => key in one)) return false;
  const { name, date, days } = one;
  return (
    typeof name === "string" &&
    name.trim() !== "" &&
    [...name].length <= countdownNameMost &&
    !/[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/.test(name) &&
    typeof date === "string" &&
    /^\d{4}-\d\d-\d\d$/.test(date) &&
    Number.isFinite(Date.parse(`${date}T00:00:00Z`)) &&
    typeof days === "number" &&
    Number.isInteger(days) &&
    days >= 0 &&
    days <= 1100
  );
}

/**
 * @param {unknown} value
 * @returns {value is WallCountdown[]}
 */
export function isWallCountdowns(value) {
  return Array.isArray(value) && value.length <= countdownsMost && value.every(isCountdown);
}

/**
 * @param {{ countdowns: unknown, opened: boolean, resting: boolean, bedtime: boolean, busy: boolean }} input
 * @returns {boolean}
 */
export function countdownsShown(input) {
  return isWallCountdowns(input.countdowns) && input.countdowns.length > 0 && !input.opened && !input.resting && !input.bedtime && !input.busy;
}

/**
 * @param {string} date
 * @returns {string}
 */
function dayWords(date) {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }).format(new Date(`${date}T12:00:00Z`));
}

/**
 * @param {WallCountdown} one
 * @returns {CountdownRow}
 */
export function countdownRow(one) {
  if (one.days === 0) return { name: one.name, left: "Today", unit: "", when: dayWords(one.date), today: true };
  if (one.days === 1) return { name: one.name, left: "1", unit: "day", when: "tomorrow", today: false };
  return { name: one.name, left: String(one.days), unit: "days", when: dayWords(one.date), today: false };
}

/**
 * @param {WallCountdown[]} list
 * @returns {CountdownRow[]}
 */
export function countdownRows(list) {
  return list.slice(0, countdownsMost).map(countdownRow);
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
 * @param {unknown} countdowns
 * @param {boolean} on
 */
export function drawCountdowns(box, countdowns, on) {
  if (box.hidden !== !on) box.hidden = !on;
  if (!on || !isWallCountdowns(countdowns)) return;
  const rows = countdownRows(countdowns);
  const key = JSON.stringify(rows);
  if (box.dataset.shown === key) return;
  box.dataset.shown = key;
  box.replaceChildren(
    ...rows.map((row) => {
      const line = document.createElement("div");
      line.className = row.today ? "cdw-row cdw-today" : "cdw-row";
      line.setAttribute("aria-label", `${row.name}: ${row.unit === "" ? row.left : `${row.left} ${row.unit}`}, ${row.when}`);
      const count = part("span", "cdw-left", row.left);
      if (row.unit !== "") count.append(part("span", "cdw-unit", ` ${row.unit}`));
      line.append(count, part("span", "cdw-name", row.name));
      return line;
    }),
  );
}
