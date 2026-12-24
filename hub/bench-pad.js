// @ts-check

export const sendEveryMs = 50;
export const syncAfterMs = 10_000;
export const degreesPerPx = 0.5;
export const homeLook = { yaw: 0, pitch: 32, zoom: 1 };
export const pitchLimits = /** @type {const} */ ([5, 85]);
export const zoomLimits = /** @type {const} */ ([0.5, 3]);
export const lookPath = "/api/bench/look";
export const notHeard = "Couldn't reach the hub.";

/** @typedef {{ yaw: number, pitch: number, zoom: number }} Look */
/** @typedef {{ ask?: (path: string, body?: unknown) => Promise<{ status: number, reply: unknown }>, now?: () => number, wait?: (run: () => void, ms: number) => void }} PadDeps */

/**
 * @param {number} value
 * @param {readonly [number, number]} limits
 * @returns {number}
 */
function clamp(value, [least, most]) {
  return Math.min(most, Math.max(least, value));
}

/**
 * @param {Look} look
 * @param {number} dx
 * @param {number} dy
 * @returns {Look}
 */
export function dragged(look, dx, dy) {
  return { yaw: (((look.yaw + dx * degreesPerPx) % 360) + 360) % 360, pitch: clamp(look.pitch + dy * degreesPerPx, pitchLimits), zoom: look.zoom };
}

/**
 * @param {Look} look
 * @param {number} ratio
 * @returns {Look}
 */
export function pinched(look, ratio) {
  return Number.isFinite(ratio) && ratio > 0 ? { ...look, zoom: clamp(look.zoom * ratio, zoomLimits) } : look;
}

/**
 * @param {unknown} value
 * @returns {Look | null}
 */
export function readLook(value) {
  const look = typeof value === "object" && value !== null ? /** @type {Record<string, unknown>} */ (value).look : null;
  if (typeof look !== "object" || look === null) return null;
  const { yaw, pitch, zoom } = /** @type {Record<string, unknown>} */ (look);
  if (![yaw, pitch, zoom].every((one) => typeof one === "number" && Number.isFinite(one))) return null;
  return dragged({ yaw: /** @type {number} */ (yaw), pitch: /** @type {number} */ (pitch), zoom: clamp(/** @type {number} */ (zoom), zoomLimits) }, 0, 0);
}

/**
 * @param {number} status
 * @param {unknown} reply
 * @returns {string}
 */
export function padWords(status, reply) {
  if (status === 200 || status === 429) return "";
  const error = typeof reply === "object" && reply !== null ? /** @type {Record<string, unknown>} */ (reply).error : null;
  return typeof error === "string" && error !== "" ? `${error.slice(0, 160)}.`.replace(/\.\.$/, ".") : `The hub replied ${status}.`;
}

/**
 * @param {string} path
 * @param {unknown} [body]
 */
export async function askHub(path, body) {
  const response = await fetch(path, body === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  /** @type {unknown} */
  const reply = await response.json().catch(() => null);
  return { status: response.status, reply };
}

let seq = 0;

/**
 * @param {HTMLElement} pad
 * @param {(words: string) => void} say
 * @param {PadDeps} [deps]
 * @returns {{ straighten(): Promise<void>, close(): void }}
 */
export function wirePad(pad, say, deps = {}) {
  const ask = deps.ask ?? askHub;
  const now = deps.now ?? (() => Date.now());
  const wait = deps.wait ?? ((run, ms) => void setTimeout(run, ms));
  /** @type {Map<number, { x: number, y: number }>} */
  const fingers = new Map();
  /** @type {Look} */
  let look = { ...homeLook };
  let knownAt = -Infinity;
  let reading = false;
  let closed = false;
  let busy = false;
  let changed = false;
  let sentAt = -Infinity;
  /** @type {((look: Look) => Look)[]} */
  let held = [];

  async function flush() {
    if (closed || busy || reading || !changed) return;
    const early = sentAt + sendEveryMs - now();
    busy = true;
    if (early > 0) await new Promise((resolve) => wait(() => resolve(undefined), early));
    changed = false;
    sentAt = now();
    knownAt = sentAt;
    seq = Math.max(seq + 1, Math.floor(sentAt));
    try {
      const { status, reply } = await ask(lookPath, { seq, yaw: look.yaw, pitch: look.pitch, zoom: look.zoom });
      say(padWords(status, reply));
    } catch {
      say(notHeard);
    } finally {
      busy = false;
    }
    void flush();
  }

  async function sync() {
    if (reading || now() - knownAt < syncAfterMs) return;
    reading = true;
    const found = await ask("/api/bench").then(({ reply }) => readLook(reply)).catch(() => null);
    look = found ?? look;
    for (const change of held) look = change(look);
    changed = changed || held.length > 0;
    held = [];
    knownAt = now();
    reading = false;
    void flush();
  }

  /** @param {(look: Look) => Look} change */
  function apply(change) {
    if (reading) {
      held.push(change);
      return;
    }
    look = change(look);
    changed = true;
    void flush();
  }

  /** @returns {number} */
  function spread() {
    const [a, b] = [...fingers.values()];
    return a === undefined || b === undefined ? 0 : Math.hypot(a.x - b.x, a.y - b.y);
  }

  /** @param {PointerEvent} event */
  function down(event) {
    if (fingers.size >= 2) return;
    fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    pad.setPointerCapture?.(event.pointerId);
    void sync();
  }

  /** @param {PointerEvent} event */
  function move(event) {
    const was = fingers.get(event.pointerId);
    if (was === undefined) return;
    const before = spread();
    const dx = event.clientX - was.x;
    const dy = event.clientY - was.y;
    fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (fingers.size === 2) {
      const after = spread();
      if (before > 8 && after > 8) apply((one) => pinched(one, after / before));
    } else if (dx !== 0 || dy !== 0) apply((one) => dragged(one, dx, dy));
  }

  /** @param {PointerEvent} event */
  function up(event) {
    fingers.delete(event.pointerId);
  }

  pad.addEventListener("pointerdown", down);
  pad.addEventListener("pointermove", move);
  pad.addEventListener("pointerup", up);
  pad.addEventListener("pointercancel", up);

  return {
    async straighten() {
      changed = false;
      held = [];
      look = { ...homeLook };
      knownAt = now();
      try {
        const { status, reply } = await ask(lookPath, { reset: true });
        say(padWords(status, reply));
      } catch {
        say(notHeard);
      }
    },
    close() {
      closed = true;
      pad.removeEventListener("pointerdown", down);
      pad.removeEventListener("pointermove", move);
      pad.removeEventListener("pointerup", up);
      pad.removeEventListener("pointercancel", up);
    },
  };
}
