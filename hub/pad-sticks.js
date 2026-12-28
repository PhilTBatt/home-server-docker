// @ts-check

/**
 * @typedef {{ x: number, y: number }} Push
 * @typedef {{ left: Push, right: Push, lt: number, rt: number }} Sticks
 * @typedef {{ mapping?: string, axes: readonly number[], buttons: readonly { pressed: boolean, value: number }[] }} PadSample
 */

export const restingPush = 0.14;
const none = Object.freeze({ x: 0, y: 0 });

/** @param {string | undefined} id @returns {boolean} */
export const isNunchuk = (id) => /nunchuk/i.test(id ?? "");

/** @param {unknown} value @returns {number} */
function held(value) {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(-1, Math.min(1, value)) : 0;
}

/** @param {unknown} x @param {unknown} y @returns {Push} */
function push(x, y) {
  const across = held(x), down = held(y);
  const far = Math.hypot(across, down);
  if (far <= restingPush) return none;
  const scale = Math.min(1, (far - restingPush) / (1 - restingPush)) / far;
  return { x: across * scale, y: down * scale };
}

/**
 * @param {PadSample | null | undefined} pad
 * @returns {Sticks}
 */
export function sticksOf(pad) {
  if (pad === null || pad === undefined || pad.mapping !== "standard") return { left: none, right: none, lt: 0, rt: 0 };
  return { left: push(pad.axes[0], pad.axes[1]), right: push(pad.axes[2], pad.axes[3]), lt: Math.max(0, held(pad.buttons[6]?.value)), rt: Math.max(0, held(pad.buttons[7]?.value)) };
}

/**
 * @param {{ getGamepads?: () => readonly (Gamepad | null)[] }} [browser]
 * @returns {Gamepad | null}
 */
export function padHere(browser = navigator) {
  if (typeof browser.getGamepads !== "function") return null;
  const pads = [...browser.getGamepads()].filter((pad) => pad !== null && pad.connected !== false && !isNunchuk(pad.id));
  return pads.sort((a, b) => Number(b?.mapping === "standard") - Number(a?.mapping === "standard") || (b?.timestamp ?? 0) - (a?.timestamp ?? 0))[0] ?? null;
}
