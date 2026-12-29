// @ts-check

export const startsAt = 8;
export const flat = 1.25;
export const turnsAt = 0.3;
export const quickBy = 0.25;
export const clickWithin = 400;
const keeps = "input, textarea, select, dialog, .bottom, .places, [data-keep], #house-map-tray, [contenteditable]";
const eases = new Set(["", "auto", "manipulation"]);

/**
 * @typedef {{ x: number, y: number, at: number, last: number, id: number, speed: number, on: boolean }} Held
 * @typedef {{ begin: (way: 1 | -1) => boolean, move: (by: number) => void, end: (by: number, speed: number) => void }} Hands
 */

/**
 * @param {Element | null} target
 * @param {Element} area
 * @returns {boolean}
 */
export function ownsDrags(target, area) {
  if (target === null || target.closest(keeps) !== null) return true;
  for (let at = /** @type {Element | null} */ (target); at !== null && at !== area; at = at.parentElement) {
    const style = window.getComputedStyle(at);
    if (!eases.has(style.touchAction ?? "")) return true;
    if (/auto|scroll/.test(style.overflowX ?? "") && at.scrollWidth > at.clientWidth + 1) return true;
  }
  return false;
}

/**
 * @param {number} share
 * @param {number} speed
 * @returns {-1 | 0 | 1}
 */
export function stepFrom(share, speed) {
  const step = Math.abs(speed) > quickBy ? (speed < 0 ? 1 : -1) : share > turnsAt ? 1 : share < -turnsAt ? -1 : 0;
  return step !== 0 && Math.sign(share) !== step ? 0 : step;
}

export const zoomedFrom = 1.01;

/**
 * @param {HTMLElement} area
 * @param {Hands} hands
 */
export function sideways(area, hands) {
  /** @type {Held | null} */
  let held = null;
  let blocked = -clickWithin;
  window.visualViewport?.addEventListener("resize", () => area.classList.toggle("is-zoomed", (window.visualViewport?.scale ?? 1) > zoomedFrom));
  const drop = () => {
    held = null;
  };
  window.addEventListener("pointerdown", () => {
    blocked = -clickWithin;
  }, { capture: true, passive: true });
  window.addEventListener("click", (event) => {
    const drag = held?.on === true || event.timeStamp - blocked < clickWithin;
    blocked = -clickWithin;
    if (!drag) return;
    event.stopPropagation();
    event.preventDefault();
  }, true);
  area.addEventListener("dragstart", (event) => {
    if (held !== null) event.preventDefault();
  });
  area.addEventListener("pointerdown", (event) => {
    if (held?.on === true) return;
    drop();
    if (event.isPrimary === false || event.button > 0 || (window.visualViewport?.scale ?? 1) > zoomedFrom || ownsDrags(/** @type {Element | null} */ (event.target), area)) return;
    held = { id: event.pointerId, x: event.clientX, y: event.clientY, at: event.timeStamp, last: event.clientX, speed: 0, on: false };
  });
  area.addEventListener("pointermove", (event) => {
    if (held === null || held.id !== event.pointerId) return;
    if (event.pointerType === "mouse" && event.buttons === 0) return finish(event, true);
    const [dx, dy] = [event.clientX - held.x, event.clientY - held.y];
    if (!held.on) {
      if (Math.hypot(dx, dy) < startsAt) return;
      const chosen = String(window.getSelection?.() ?? "") !== "" && event.pointerType === "mouse";
      if (Math.abs(dx) < Math.abs(dy) * flat || chosen || !hands.begin(dx < 0 ? 1 : -1)) return drop();
      held.on = true;
      held.x = event.clientX;
      try {
        area.setPointerCapture(event.pointerId);
      } catch {}
    }
    held.speed = held.speed * 0.4 + ((event.clientX - held.last) / Math.max(1, event.timeStamp - held.at)) * 0.6;
    held.last = event.clientX;
    held.at = event.timeStamp;
    hands.move(event.clientX - held.x);
  });
  /**
   * @param {PointerEvent} event
   * @param {boolean} gone
   */
  function finish(event, gone) {
    if (held === null || held.id !== event.pointerId) return;
    const was = held;
    drop();
    if (!was.on) return;
    blocked = event.timeStamp;
    hands.end(gone ? 0 : event.clientX - was.x, gone || event.timeStamp - was.at > 120 ? 0 : was.speed);
  }
  area.addEventListener("pointerup", (event) => finish(event, false));
  area.addEventListener("pointercancel", (event) => finish(event, true));
}
