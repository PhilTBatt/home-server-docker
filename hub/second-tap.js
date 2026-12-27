// @ts-check

const within = 500;
const near = 24;

/**
 * @param {EventTarget | null} target
 * @returns {string | null}
 */
function pressedOn(target) {
  const one = target instanceof Element ? target.closest("a, button, input, label, select, summary, textarea") : null;
  return one === null ? null : one.id !== "" ? `#${one.id}` : (one.getAttribute("aria-label") ?? one.textContent ?? "");
}

/**
 * @param {Document} page
 */
export function dropSecondTaps(page) {
  /** @type {{ x: number, y: number, at: number, on: string | null } | null} */
  let last = null;
  let dropping = false;
  page.addEventListener("pointerdown", (event) => {
    const tap = { x: event.clientX, y: event.clientY, at: event.timeStamp, on: pressedOn(event.target) };
    dropping = last !== null && tap.at - last.at < within && Math.hypot(tap.x - last.x, tap.y - last.y) <= near && tap.on !== null && last.on !== null && tap.on !== last.on;
    if (dropping) event.stopPropagation();
    else last = tap;
  }, true);
  page.addEventListener("click", (event) => {
    if (!dropping) return;
    dropping = false;
    event.preventDefault();
    event.stopPropagation();
  }, true);
}
