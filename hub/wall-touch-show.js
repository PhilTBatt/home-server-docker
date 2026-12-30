// @ts-check

import { newScreenId } from "./wall-controls.js";
import { isTouchDrawer } from "./wall-preact.js";
import { backPage, backRequest, backWords } from "./wall-touch-back.js";
import { createTouchReader, feltMs, feltOf, gestureGapMs, holdMs, noteWords, queued, requestsFor, stagePoint, touchOn, touchView } from "./wall-touch.js";

/**
 * @typedef {import("./wall-touch.js").Touch} Touch
 * @typedef {import("./wall-touch.js").Room} Room
 * @typedef {(path: string, body: Record<string, unknown>) => Promise<number>} Post
 * @typedef {{ room: () => Room, picture: () => unknown, views: () => unknown, loaded: () => unknown, open: () => string | null, box: HTMLElement, back: HTMLElement, note: HTMLElement, felt: HTMLElement, post?: Post, wait?: (ms: number) => Promise<void> }} TouchOptions
 */

const sendMostMs = 8_000;

/** @type {Post} */
async function postJson(path, body) {
  try {
    const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), cache: "no-store", signal: AbortSignal.timeout(sendMostMs) });
    return response.status;
  } catch {
    return 0;
  }
}

/**
 * @param {number} ms
 * @returns {Promise<void>}
 */
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * @param {number} status
 * @returns {"ok" | "refused" | "off" | "failed"}
 */
export function statusOf(status) {
  if (status === 401) return "refused";
  if (status === 404) return "off";
  if ((status >= 200 && status < 300) || status === 409 || status === 403) return "ok";
  return "failed";
}

/**
 * @param {TouchOptions} options
 */
export function startTouch(options) {
  const post = options.post ?? postJson;
  const wait = options.wait ?? sleep;
  const reader = createTouchReader();
  /** @type {Touch[]} */
  let queue = [];
  let draining = false;
  let last = 0;
  /** @type {import("./wall-touch.js").Felt | null} */
  let felt = null;
  let feltAt = -Infinity;
  let refused = false;
  let touched = false;
  let failed = false;
  let going = false;
  let denied = false;
  const screen = newScreenId();
  /** @type {ReturnType<typeof setTimeout> | null} */
  let holdTimer = null;
  /** @type {ReturnType<typeof setTimeout> | null} */
  let fadeTimer = null;
  const seq = () => (last = Math.max(last + 1, Math.floor(Date.now())));

  const show = () => {
    const room = options.room();
    const view = touchView({ on: touchOn(options.picture()), refused: refused || denied, failed, felt: Date.now() - feltAt < feltMs ? felt : null, zoomable: room.zoomable, touched, look: room.look, turns: room.ring !== null });
    options.note.textContent = noteWords(view.note);
    options.note.hidden = view.note === "";
    const words = refused ? "" : backWords(options.open());
    if (options.back.textContent !== words) options.back.textContent = words;
    options.back.hidden = words === "";
    const views = options.views();
    if (isTouchDrawer(views)) views.drawTouch(options.felt, view);
    else {
      const loaded = options.loaded();
      if (isTouchDrawer(loaded)) loaded.forgetTouch(options.felt);
    }
  };

  const drain = async () => {
    if (draining) return;
    draining = true;
    while (queue.length > 0) {
      const touch = /** @type {Touch} */ (queue.shift());
      for (const sent of requestsFor(touch, seq)) {
        const answer = statusOf(await post(sent.path, sent.body));
        refused = answer === "refused";
        denied = false;
        failed = answer === "failed";
        if (answer !== "ok") {
          queue = [];
          break;
        }
      }
      show();
      await wait(gestureGapMs);
    }
    draining = false;
  };

  const goBack = async () => {
    const open = options.open();
    if (going || open === null) return;
    going = true;
    const sent = backRequest(open, screen);
    let status = await post(sent.path, sent.body);
    if (status === 404 && open === "drive") {
      const page = backPage(screen);
      status = await post(page.path, page.body);
    }
    going = false;
    refused = status === 401;
    denied = status === 403;
    failed = !refused && !denied && status !== 200;
    show();
  };
  options.back.addEventListener("click", () => void goBack());

  /**
   * @param {Touch[]} touches
   */
  const take = (touches) => {
    if (touches.length === 0) return;
    touched = true;
    for (const touch of touches) {
      queue = queued(queue, touch);
      felt = feltOf(touch);
    }
    feltAt = Date.now();
    show();
    if (fadeTimer !== null) clearTimeout(fadeTimer);
    fadeTimer = setTimeout(show, feltMs + 30);
    void drain();
  };

  const stopHold = () => {
    if (holdTimer !== null) clearTimeout(holdTimer);
    holdTimer = null;
  };

  /**
   * @param {PointerEvent} event
   * @param {boolean} held
   */
  const spotOf = (event, held) => stagePoint(event.clientX, event.clientY, window.innerWidth, window.innerHeight, held);

  window.addEventListener("pointerdown", (event) => {
    if (event.target instanceof Element && options.box.contains(event.target)) return;
    if (!touchOn(options.picture()) || refused) {
      show();
      return;
    }
    const spot = spotOf(event, false);
    if (spot === null) return;
    event.preventDefault();
    take(reader.down(event.pointerId, spot, Date.now(), options.room()));
    stopHold();
    holdTimer = setTimeout(() => {
      holdTimer = null;
      take(reader.held(Date.now()));
    }, holdMs + 10);
  });
  window.addEventListener("pointermove", (event) => {
    const spot = spotOf(event, true);
    if (spot === null) return;
    take(reader.move(event.pointerId, spot, Date.now(), options.room()));
  });
  window.addEventListener("pointerup", (event) => {
    stopHold();
    const spot = spotOf(event, true);
    if (spot === null) return;
    take(reader.up(event.pointerId, spot, Date.now()));
  });
  window.addEventListener("pointercancel", (event) => {
    stopHold();
    take(reader.cancel(event.pointerId));
  });
  options.box.hidden = false;
  show();

  return {
    show,
    resetZoom: () => reader.resetZoom(),
    refuse: () => {
      refused = true;
      show();
    },
  };
}
