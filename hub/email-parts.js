// @ts-check
import { saysWhy } from "./email-view.js";
import { askMostMs, within } from "./kept.js";

/**
 * @typedef {{ ok: true, status: number, reply: unknown } | { ok: false, status: number, says: string }} Told
 * @typedef {(path: string, failing: string, body?: Record<string, unknown>) => Promise<Told>} AskEmail
 */

/**
 * @param {string} id
 * @returns {HTMLElement}
 */
export function byId(id) {
  const found = document.getElementById(id);
  if (found === null) throw new Error(`missing #${id}`);
  return found;
}

/**
 * @param {string} tag
 * @param {string} [className]
 * @param {string} [text]
 * @returns {HTMLElement}
 */
export function made(tag, className = "", text = "") {
  const element = document.createElement(tag);
  if (className !== "") element.className = className;
  element.textContent = text;
  return element;
}

/**
 * @param {string} text
 * @param {(button: HTMLButtonElement) => unknown} pressed
 * @param {string} [className]
 * @returns {HTMLButtonElement}
 */
export function press(text, pressed, className = "") {
  const button = /** @type {HTMLButtonElement} */ (made("button", className, text));
  button.type = "button";
  button.addEventListener("click", () => void pressed(button));
  return button;
}

/**
 * @param {string} text
 * @param {string} address
 * @returns {HTMLAnchorElement}
 */
export function wayOut(text, address) {
  const link = /** @type {HTMLAnchorElement} */ (made("a", "button-link email-way-out", text));
  link.href = address;
  link.target = "_blank";
  link.rel = "noreferrer noopener";
  return link;
}

/**
 * @param {HTMLElement} line
 * @param {string} text
 */
export function says(line, text) {
  line.textContent = text;
  line.hidden = text === "";
}

/**
 * @param {{ locked: () => void, doubt: () => void }} given
 * @returns {AskEmail}
 */
export function createEmailAsk(given) {
  return async (path, failing, body) => {
    /** @type {Response} */
    let response;
    try {
      response = await fetch(`/api/email${path}`, body === undefined ? { cache: "no-store", ...(path === "" ? {} : { signal: within(askMostMs) }) } : { method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    } catch {
      return { ok: false, status: 0, says: saysWhy(failing, 0, null) };
    }
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (response.ok) return { ok: true, status: response.status, reply };
    if (path !== "" && response.status === 423) given.locked();
    if (path !== "" && response.status === 409) given.doubt();
    return { ok: false, status: response.status, says: saysWhy(failing, response.status, reply) };
  };
}
