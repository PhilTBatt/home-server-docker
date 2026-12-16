// @ts-check
import { icon } from "./icons.js";

/** @type {WeakMap<HTMLElement, HTMLButtonElement>} */
const buttons = new WeakMap();

/**
 * @param {HTMLElement} card
 * @param {() => Promise<unknown>} ask
 */
export function offerAgain(card, ask) {
  let button = buttons.get(card);
  if (button === undefined) {
    const made = document.createElement("button");
    made.type = "button";
    made.className = "try-again";
    made.append(icon("warning"), "Try again");
    made.addEventListener("click", () => void ask());
    buttons.set(card, made);
    button = made;
  }
  if (button.parentElement !== card) card.append(button);
  card.classList.add("unread");
}

/**
 * @param {HTMLElement} card
 * @param {boolean} asking
 */
export function askingAgain(card, asking) {
  const button = buttons.get(card);
  if (button !== undefined) button.disabled = asking;
}

/**
 * @param {HTMLElement} card
 */
export function readAgain(card) {
  buttons.get(card)?.remove();
  card.classList.remove("unread");
}
