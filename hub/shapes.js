// @ts-check

const svgSpace = "http://www.w3.org/2000/svg";

/**
 * @param {string} name
 * @param {Record<string, string | number>} more
 * @returns {SVGElement}
 */
export function shape(name, more) {
  const one = document.createElementNS(svgSpace, name);
  for (const [key, value] of Object.entries(more)) one.setAttribute(key, String(value));
  return /** @type {SVGElement} */ (one);
}

/**
 * @param {string} tag
 * @param {string} name
 * @param {string} [text]
 * @returns {HTMLElement}
 */
export function made(tag, name, text = "") {
  const one = document.createElement(tag);
  one.className = name;
  if (text !== "") one.textContent = text;
  return one;
}
