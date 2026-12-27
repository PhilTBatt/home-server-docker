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
 */
export function clearLoad(line) {
  if (said.get(line) === line.textContent) line.textContent = "";
  said.delete(line);
}
