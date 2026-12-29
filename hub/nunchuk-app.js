// @ts-check
import { closest, nearest, ways } from "./wall-controls.js";

/**
 * @typedef {import("./wall-controls.js").Box} Box
 * @typedef {import("./wall-controls.js").Way} Way
 * @typedef {Way | "choose" | "back" | "next" | "previous" | "more"} AppMove
 * @typedef {{ kind: string, key: string, box: Box, element: HTMLElement }} Spot
 */

export const appMoves = /** @type {const} */ ([...ways, "choose", "back", "next", "previous", "more"]);
export const pressable = "a[href], button, input, select, textarea, summary";
export const fingerOnly = "[data-finger]";
const typed = "textarea, select, input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]):not([type=range])";
const tops = "header, .page-back, .sheet-close, .find-bar";
const farthest = 0.7;
const scrollBy = 0.5;

/** @param {{ tabs: readonly string[], tab: () => string, toTab: (id: string) => void, up: () => void, wall: () => boolean, menu: () => void }} levels */
export function createAppHand(levels) {
  /** @type {HTMLElement | null} */
  let lit = null;
  /** @type {Box | null} */
  let was = null;
  let words = "";

  const top = () => /** @type {HTMLDialogElement | undefined} */ ([...document.querySelectorAll("dialog")].filter((one) => /** @type {HTMLDialogElement} */ (one).open).at(-1));

  /** @returns {Spot[]} */
  function spots() {
    const inside = top() ?? document;
    return /** @type {HTMLElement[]} */ ([...inside.querySelectorAll(pressable)]).filter((one) => !(/** @type {HTMLButtonElement} */ (one).disabled) && one.closest(`[hidden], .bottom, ${fingerOnly}`) === null && one.checkVisibility?.({ visibilityProperty: true }) !== false).map((element, at) => ({ kind: "app", key: String(at), box: element.getBoundingClientRect(), element })).filter((one) => one.box.width > 0 && one.box.height > 0);
  }

  const wordsOf = (/** @type {HTMLElement} */ one) => `${one.id}|${one.getAttribute("aria-label") ?? ""}|${(one.textContent ?? "").trim()}`;

  function unlight() {
    lit?.classList.remove("nunchuk-lit");
    lit = null;
  }

  /** @param {HTMLElement} one @param {boolean} [show] */
  function light(one, show = true) {
    unlight();
    lit = one;
    words = wordsOf(one);
    one.classList.add("nunchuk-lit");
    if (show) one.scrollIntoView({ block: "nearest" });
    was = one.getBoundingClientRect();
  }

  function drawnAgain() {
    if (lit === null || lit.isConnected) return;
    const again = spots().filter((one) => wordsOf(one.element) === words);
    const same = was === null ? null : /** @type {Spot | null} */ (closest(again, was));
    if (same === null) unlight();
    else light(same.element, false);
  }

  const onScreen = (/** @type {Box} */ box) => box.top + box.height > 0 && box.top < window.innerHeight;
  const scroll = (/** @type {Way} */ way) => (top() ?? window).scrollBy(0, (way === "down" ? 1 : -1) * window.innerHeight * scrollBy);

  /** @param {Way} way */
  function move(way) {
    drawnAgain();
    const all = spots();
    const high = window.innerHeight;
    const at = all.find((one) => one.element === lit);
    const seen = all.filter((one) => one.box.top >= 0 && one.box.top + one.box.height / 2 <= high);
    const upright = way === "up" || way === "down";
    if (at === undefined || !onScreen(at.box)) {
      if (at !== undefined && seen.length === 0 && upright) return scroll(way);
      const first = (at === undefined ? seen.find((one) => one.element.closest(tops) === null) : /** @type {Spot | null} */ (closest(seen, at.box))) ?? seen[0] ?? all[0];
      if (first !== undefined) light(first.element);
      return;
    }
    const next = /** @type {Spot | null} */ (nearest(all, at, way));
    const gap = next === null ? Infinity : way === "down" ? next.box.top + next.box.height - high : -next.box.top;
    if (upright && gap > high * farthest) return scroll(way);
    if (next !== null) light(next.element);
  }

  function choose() {
    drawnAgain();
    const at = spots().find((one) => one.element === lit);
    if (at === undefined) return unlight();
    if (!onScreen(at.box)) return light(at.element);
    if (at.element.matches(typed)) at.element.focus();
    else at.element.click();
  }

  function back() {
    const open = top();
    unlight();
    if (open !== undefined) open.close();
    else levels.up();
  }

  /** @param {number} by */
  function beside(by) {
    top()?.close();
    unlight();
    const { tabs } = levels;
    const at = tabs.indexOf(levels.tab());
    levels.toTab(tabs[(at + by + tabs.length) % tabs.length] ?? "home");
  }

  new MutationObserver(drawnAgain).observe(document.body, { childList: true, subtree: true });
  document.addEventListener("pointerdown", unlight, true);

  return {
    /** @param {unknown} moves */
    take(moves) {
      if (!Array.isArray(moves)) return;
      for (const one of moves) {
        if (/** @type {readonly unknown[]} */ (ways).includes(one)) move(one);
        else if (one === "choose") choose();
        else if (one === "back") back();
        else if (one === "next") beside(1);
        else if (one === "previous") beside(-1);
        else if (one === "more") {
          const open = top();
          open?.close();
          unlight();
          if (open?.id !== "menu-sheet") levels.menu();
        }
      }
    },
    lit: () => lit,
    unlight,
  };
}
