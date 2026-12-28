// @ts-check

/** @type {WeakMap<HTMLElement, string>} */
const said = new WeakMap();

/**
 * @param {HTMLElement} line
 * @param {string} text
 */
export function sayLoad(line, text) {
  line.textContent = text;
  said.set(line, text);
  for (const one of line.closest("section")?.querySelectorAll("p") ?? []) if (one.id.endsWith("-guest")) one.hidden = true;
}

/**
 * @param {HTMLElement} line
 * @param {string} text
 */
export function sayWrong(line, text) {
  line.textContent = text;
  line.scrollIntoView?.({ block: "nearest" });
}

/**
 * @param {HTMLElement} line
 */
export function clearLoad(line) {
  if (said.get(line) === line.textContent) line.textContent = "";
  said.delete(line);
}

export const actedForMs = 8_000;

/** @type {WeakMap<HTMLElement, { text: string, at: number }>} */
const acted = new WeakMap();

/**
 * @param {HTMLElement} line
 * @param {string} text
 */
export function sayActed(line, text) {
  line.textContent = text;
  acted.set(line, { text, at: Date.now() });
}

/**
 * @param {HTMLElement} line
 */
export function clearActed(line) {
  const was = acted.get(line);
  if (was === undefined || Date.now() - was.at < actedForMs) return;
  if (line.textContent === was.text) line.textContent = "";
  acted.delete(line);
}

/**
 * @param {number} at
 * @param {number} [now]
 * @returns {string}
 */
export function clockAt(at, now = Date.now()) {
  const clock = new Date(at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
  const day = (/** @type {number} */ ms) => new Date(ms).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/London" });
  return day(at) === day(now) ? clock : `${clock} on ${day(at)}`;
}
