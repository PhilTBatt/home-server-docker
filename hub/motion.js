// @ts-check

export const longestMs = 350;

/**
 * @returns {boolean}
 */
export function moves() {
  return typeof document.startViewTransition === "function" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: no-preference)").matches;
}

export function letSheetsMove() {
  document.documentElement.classList.toggle("moves", typeof document.startViewTransition === "function");
}

/** @type {Map<HTMLElement, ReturnType<typeof setTimeout>>} */
const moving = new Map();

/**
 * @param {HTMLElement} element
 * @param {string} how
 * @param {() => void} [after]
 */
function briefly(element, how, after) {
  clearTimeout(moving.get(element));
  element.classList.remove("slid", "from-left", "from-right", "rolled");
  void element.offsetWidth;
  element.classList.add(how);
  moving.set(element, setTimeout(() => {
    moving.delete(element);
    element.classList.remove(how);
    after?.();
  }, longestMs));
}

/** @type {ViewTransition | null} */
let running = null;

function settle() {
  delete document.documentElement.dataset.move;
  for (const one of document.querySelectorAll(".grows")) one.classList.remove("grows");
}

/**
 * @param {{ move: "tab" | "down" | "up", page: HTMLElement | null, tile: () => HTMLElement | null }} how
 * @param {() => void} draw
 */
export function swapPage(how, draw) {
  if (!moves()) {
    draw();
    return;
  }
  settle();
  const { move, page } = how;
  const tile = move === "down" ? how.tile() : null;
  document.documentElement.dataset.move = move === "down" && tile === null ? "tab" : move;
  if (tile !== null) tile.classList.add("grows");
  if (move === "up") page?.classList.add("grows");
  const swap = document.startViewTransition(() => {
    for (const one of document.querySelectorAll(".grows")) one.classList.remove("grows");
    draw();
    if (tile !== null) page?.classList.add("grows");
    if (move !== "up") return;
    const back = how.tile();
    if (back === null) document.documentElement.dataset.move = "tab";
    else back.classList.add("grows");
  });
  running = swap;
  swap.ready.catch(() => {});
  swap.updateCallbackDone.catch(() => {});
  swap.finished.catch(() => {}).then(() => {
    if (running !== swap) return;
    running = null;
    settle();
  });
}

/**
 * @param {{ was: HTMLElement | null, now: HTMLElement | null, view: HTMLElement, right: boolean }} how
 */
export function slideView({ was, now, view, right }) {
  if (!moves()) return;
  briefly(view, right ? "from-right" : "from-left");
  if (was === null || now === null) return;
  now.style.setProperty("--from-left", `${was.offsetLeft - now.offsetLeft}px`);
  now.style.setProperty("--from-right", `${now.offsetLeft + now.offsetWidth - was.offsetLeft - was.offsetWidth}px`);
  briefly(now, "slid", () => {
    now.style.removeProperty("--from-left");
    now.style.removeProperty("--from-right");
  });
}

/**
 * @param {HTMLElement} element
 */
export function rollIn(element) {
  if (moves()) briefly(element, "rolled");
}

/**
 * @param {HTMLElement} element
 * @param {string} text
 */
export function rollTo(element, text) {
  const was = element.textContent;
  if (was === text) return;
  element.textContent = text;
  if (was !== "" && was !== "-" && text !== "" && text !== "-") rollIn(element);
}
