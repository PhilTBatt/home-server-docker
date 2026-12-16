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
}

/**
 * @param {HTMLElement} line
 */
export function clearLoad(line) {
  if (said.get(line) === line.textContent) line.textContent = "";
  said.delete(line);
}
