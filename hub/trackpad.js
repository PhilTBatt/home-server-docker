// @ts-check
import { hubDown, hubDownSays } from "./settings-view.js";

export const pressPath = "/api/controls/press";
export const tapMostPx = 12;
export const tapMostMs = 500;
export const firstStepPx = 32;
export const stepPx = 64;
export const stepGapMs = 150;
export const flickMs = 350;
export const axisRatio = 1.5;
export const twoFingerPx = 48;
export const holdMs = 600;
export const waitingMost = 4;
export const oldMs = 1500;
export const slowMs = 1000;
export const sendMostMs = 4000;
export const heldForgetMs = 400;
export const unsureSays = "That wasn't quite a swipe or a tap. Swipe a little further, or tap quickly.";
export const twoSays = "Two fingers go left or right, for the next page or the one before.";
export const slowSays = "The hub's slow to answer. Waiting for it.";
export const fullSays = "The hub's slow, so that one wasn't sent. Give it a moment.";
export const lostSays = "A move before that didn't get through, so nothing was chosen.";
export const noScreenSays = "No screen has the wall open.";

/** @typedef {"up" | "down" | "left" | "right"} Way */
/** @typedef {Way | "choose" | "back" | "more" | "all" | "menu" | "home" | "next" | "previous"} Does */
/** @typedef {{ words: string, went: boolean, stop: boolean }} Answer */

const aimed = ["choose", "more", "all"];
const oldSwipe = /: swipe (?:up|down) .*$/;

export const doneWords = /** @type {Record<Does, string>} */ ({
  up: "Up.",
  down: "Down.",
  left: "Left.",
  right: "Right.",
  choose: "Chosen.",
  back: "Back.",
  home: "Home.",
  menu: "Menu: look at the wall.",
  more: "Tell me more: look at the wall.",
  all: "What you can do: look at the wall.",
  next: "Next page.",
  previous: "Previous page.",
});

/**
 * @param {string | undefined} value
 * @returns {value is Does}
 */
export function isDoes(value) {
  return value !== undefined && Object.hasOwn(doneWords, value);
}

/**
 * @param {number} dx
 * @param {number} dy
 * @param {number} least
 * @returns {Way | null}
 */
export function wayOf(dx, dy, least) {
  const across = Math.abs(dx);
  const along = Math.abs(dy);
  if (across >= least && across > axisRatio * along) return dx < 0 ? "left" : "right";
  if (along >= least && along > axisRatio * across) return dy < 0 ? "up" : "down";
  return null;
}

/**
 * @typedef {{ x: number, y: number, fromX: number, fromY: number }} Finger
 * @typedef {{ at: number, x: number, y: number, steppedAt: number | null, upright: boolean }} Drag
 */

export function createFingers() {
  /** @type {Map<number, Finger>} */
  const on = new Map();
  /** @type {Drag | null} */
  let drag = null;
  /** @type {"no" | "waiting" | "turned"} */
  let pair = "no";

  /**
   * @returns {Does | null}
   */
  function pairMoved() {
    if (pair !== "waiting" || on.size !== 2) return null;
    const both = [...on.values()];
    const way = wayOf(both.reduce((sum, one) => sum + one.x - one.fromX, 0) / 2, both.reduce((sum, one) => sum + one.y - one.fromY, 0) / 2, twoFingerPx);
    if (way !== "left" && way !== "right") return null;
    pair = "turned";
    return way === "left" ? "next" : "previous";
  }

  /**
   * @param {number} x
   * @param {number} y
   * @param {number} at
   * @param {boolean} ready
   * @returns {Way | null}
   */
  function dragMoved(x, y, at, ready) {
    if (drag === null) return null;
    if (drag.steppedAt === null) {
      const way = wayOf(x - drag.x, y - drag.y, firstStepPx);
      if (way !== null) drag = { ...drag, x, y, steppedAt: at, upright: way === "up" || way === "down" };
      return way;
    }
    if (at - drag.at < flickMs) {
      drag = { ...drag, x, y };
      return null;
    }
    if (!ready || at - drag.steppedAt < stepGapMs) return null;
    const way = drag.upright ? wayOf(0, y - drag.y, stepPx) : wayOf(x - drag.x, 0, stepPx);
    if (way !== null) drag = { ...drag, x, y, steppedAt: at };
    return way;
  }

  return {
    /**
     * @param {number} id
     * @param {number} x
     * @param {number} y
     * @param {number} at
     * @param {boolean} first
     */
    down(id, x, y, at, first) {
      if (first) this.forget();
      if (on.size >= 2 || pair !== "no") return false;
      on.set(id, { x, y, fromX: x, fromY: y });
      if (on.size === 1) {
        drag = { at, x, y, steppedAt: null, upright: false };
        return true;
      }
      pair = "waiting";
      for (const one of on.values()) Object.assign(one, { fromX: one.x, fromY: one.y });
      return true;
    },
    /**
     * @param {number} id
     * @param {number} x
     * @param {number} y
     * @param {number} at
     * @param {boolean} [ready]
     * @returns {Does | null}
     */
    move(id, x, y, at, ready = true) {
      const finger = on.get(id);
      if (finger === undefined) return null;
      Object.assign(finger, { x, y });
      return pair === "no" ? dragMoved(x, y, at, ready) : pairMoved();
    },
    /**
     * @param {number} id
     * @param {number} x
     * @param {number} y
     * @param {number} at
     * @param {boolean} [ready]
     * @returns {Does | "unsure" | "two" | null}
     */
    up(id, x, y, at, ready = true) {
      const finger = on.get(id);
      if (finger === undefined) return null;
      const moved = this.move(id, x, y, at, ready);
      on.delete(id);
      if (pair !== "no") {
        const unsure = pair === "waiting" && on.size === 0;
        if (on.size === 0) pair = "no";
        drag = null;
        return moved ?? (unsure ? "two" : null);
      }
      const ended = drag;
      drag = null;
      if (moved !== null || ended === null || ended.steppedAt !== null) return moved;
      const still = Math.max(Math.abs(x - ended.x), Math.abs(y - ended.y)) <= tapMostPx;
      return still && at - ended.at <= tapMostMs ? "choose" : "unsure";
    },
    forget() {
      on.clear();
      drag = null;
      pair = "no";
    },
  };
}

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {Does} does
 * @param {number} status
 * @param {unknown} reply
 * @returns {Answer}
 */
export function answerTo(does, status, reply) {
  const fields = isObject(reply) ? reply : {};
  if (status === 200 && fields.ok === true) return { words: doneWords[does], went: true, stop: false };
  const refused = { went: false, stop: true };
  if (status === 401) return { words: "You're logged out. Log in on the hub page again.", ...refused };
  if (status === 403) return { words: "That's private while the hub is in guest mode.", ...refused };
  if (status === 404) return { words: "The hub needs its update first: it doesn't know the trackpad's new moves yet.", ...refused };
  if (status === 423) return { words: "The hub's locked down, so nothing moves the wall.", ...refused };
  if (status === 409) return { words: typeof fields.error === "string" && fields.error !== "" ? `${fields.error.slice(0, 120).replace(oldSwipe, "").replace(/[.!?]$/, "")}.` : noScreenSays, went: false, stop: false };
  return { words: status === 200 ? "Couldn't read the hub's reply." : hubDown(status) ? hubDownSays : `The hub replied ${status}.`, went: false, stop: false };
}

/**
 * @param {number} count
 * @returns {string}
 */
export function lateWords(count) {
  return count === 0 ? "" : ` The hub was slow, so ${count === 1 ? "1 move was" : `${count} moves were`} too old to send.`;
}

/**
 * @param {{ post: (does: Does) => Promise<Answer>, say: (words: string) => void }} how
 */
export function createPresses({ post, say }) {
  /** @type {{ does: Does, at: number }[]} */
  let waiting = [];
  let busy = false;
  let late = 0;

  async function sendAll() {
    busy = true;
    let words = "";
    let failed = "";
    let lost = false;
    while (waiting.length > 0) {
      const fresh = waiting.filter((one) => Date.now() - one.at <= oldMs);
      late += waiting.length - fresh.length;
      lost ||= fresh.length < waiting.length;
      waiting = fresh;
      const next = waiting.shift();
      if (next !== undefined && lost && aimed.includes(next.does)) words = `${failed} ${lostSays}`.trim();
      else if (next !== undefined) {
        const slow = setTimeout(() => say(slowSays), slowMs);
        const answer = await post(next.does);
        clearTimeout(slow);
        words = answer.words;
        lost ||= !answer.went;
        if (!answer.went) failed = answer.words;
        if (answer.stop) waiting = [];
      }
      say(`${words}${lateWords(late)}`.trim());
    }
    busy = false;
  }

  return {
    ready: () => waiting.length === 0,
    /**
     * @param {Does} does
     * @returns {Promise<void>}
     */
    async ask(does) {
      if (waiting.length >= waitingMost) {
        say(fullSays);
        return;
      }
      waiting.push({ does, at: Date.now() });
      if (busy) return;
      late = 0;
      await sendAll();
    },
  };
}

/**
 * @param {Does} does
 * @returns {Promise<Answer>}
 */
async function postPress(does) {
  try {
    const response = await fetch(pressPath, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ do: does }), ...(typeof AbortSignal.timeout === "function" ? { signal: AbortSignal.timeout(sendMostMs) } : {}) });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    return answerTo(does, response.status, reply);
  } catch (error) {
    return { words: error instanceof Error && error.name === "TimeoutError" ? "The hub didn't answer in time. Look at the wall to see whether it moved." : "Couldn't reach the hub. Is the phone on the Wi-Fi, or on Tailscale?", went: false, stop: false };
  }
}

/**
 * @param {string} id
 * @returns {HTMLElement}
 */
function part(id) {
  const element = document.getElementById(id);
  if (element === null) throw new Error(`Missing #${id}`);
  return element;
}

/**
 * @param {HTMLElement} button
 * @param {(does: Does) => void} ask
 */
function wireBack(button, ask) {
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;
  let pressed = false;
  let spent = false;
  const off = () => {
    clearTimeout(timer);
    pressed = false;
  };
  button.addEventListener("pointerdown", (event) => {
    off();
    if (!event.isPrimary || event.button !== 0) return;
    button.releasePointerCapture(event.pointerId);
    pressed = true;
    timer = setTimeout(() => {
      off();
      spent = true;
      ask("home");
    }, holdMs);
  });
  button.addEventListener("pointerup", () => {
    if (pressed) ask("back");
    spent ||= pressed;
    off();
    setTimeout(() => void (spent = false), heldForgetMs);
  });
  for (const name of ["pointercancel", "pointerleave"]) button.addEventListener(name, () => {
    off();
    setTimeout(() => void (spent = false), heldForgetMs);
  });
  button.addEventListener("contextmenu", (event) => event.preventDefault());
  button.addEventListener("click", () => {
    if (!spent) ask("back");
  });
}

let wired = false;

/**
 * @param {boolean} on
 */
export function showTrackpad(on) {
  part("trackpad-card").hidden = !on;
  if (!on || wired) return;
  wired = true;
  const pad = part("trackpad-pad");
  const status = part("trackpad-status");
  const say = (/** @type {string} */ words) => void (status.textContent = words);
  const presses = createPresses({ post: postPress, say });
  const fingers = createFingers();
  const ask = (/** @type {Does} */ does) => void presses.ask(does);
  const took = (/** @type {Does | "unsure" | "two" | null} */ found) => {
    if (found === "unsure") say(unsureSays);
    else if (found === "two") say(twoSays);
    else if (found !== null) ask(found);
  };
  pad.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || !fingers.down(event.pointerId, event.clientX, event.clientY, event.timeStamp, event.isPrimary)) return;
    pad.setPointerCapture(event.pointerId);
  });
  pad.addEventListener("pointermove", (event) => took(fingers.move(event.pointerId, event.clientX, event.clientY, event.timeStamp, presses.ready())));
  pad.addEventListener("pointerup", (event) => took(fingers.up(event.pointerId, event.clientX, event.clientY, event.timeStamp, presses.ready())));
  pad.addEventListener("pointercancel", () => fingers.forget());
  pad.addEventListener("contextmenu", (event) => event.preventDefault());
  wireBack(part("trackpad-back"), ask);
  for (const button of part("trackpad-card").querySelectorAll("button[data-do]")) {
    const does = button instanceof HTMLElement ? button.dataset.do : undefined;
    if (isDoes(does)) button.addEventListener("click", () => ask(does));
  }
}
