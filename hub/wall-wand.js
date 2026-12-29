// @ts-check

/**
 * @typedef {"tap" | "flick-up" | "flick-down" | "twist" | "hold-start" | "hold-end" | "swipe" | "pinch"} GestureKind
 * @typedef {{ seq: number, kind: GestureKind, page: string | null, turns: number, zoom?: number, x?: number, y?: number }} Gesture
 * @typedef {{ seq: number, at: string | null, x: number, y: number, active: boolean, gestures: Gesture[] }} WandView
 * @typedef {{ x: number, y: number }} Spot
 * @typedef {{ left: number, top: number, width: number, height: number }} Box
 * @typedef {{ cx: number, cy: number, rx: number, ry: number }} Orbit
 * @typedef {{ x: number, y: number, side: "left" | "right" | "top" | "bottom", angle: number }} SpunSlot
 * @typedef {{ from: number, to: number, at: number }} Spinning
 * @typedef {{ page: string, at: number }} Fling
 */

export const gestureKinds = ["tap", "flick-up", "flick-down", "twist", "hold-start", "hold-end", "swipe", "pinch"];
export const zoomMost = 3;
export const pointingKinds = ["item", "card", "firefly", "tab", "spot", "more", "place", "page", "mail"];
export const stage = { width: 1280, height: 720 };
export const wandLimitMs = 30_000;
export const spinMs = 900;
export const flingMs = 6_000;
export const holdMostMs = 35_000;
export const settleMs = 30;
export const dropMs = 1_100;
export const landMs = 1_200;
export const seenMost = 40;
export const keyMost = 64;
export const pageMost = 40;
export const unchangedGapMs = 250;
export const backoffFirstMs = 1_000;
export const backoffMostMs = 30_000;
export const offGapMs = 30_000;
export const pageBox = { left: 440, top: 200, width: 400, height: 260 };

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} picture
 * @returns {boolean}
 */
export function wandOn(picture) {
  return isObject(picture) && picture.wand === true;
}

/**
 * @param {number} value
 * @returns {number}
 */
function unit(value) {
  return Math.min(1, Math.max(-1, value));
}

/**
 * @param {number} x
 * @param {number} y
 * @returns {Spot}
 */
export function stageSpot(x, y) {
  return { x: Math.round(((unit(x) + 1) / 2) * stage.width), y: Math.round(((unit(y) + 1) / 2) * stage.height) };
}

/**
 * @param {unknown} value
 * @returns {value is string}
 */
function isPageId(value) {
  return typeof value === "string" && value.length > 0 && value.length <= pageMost && /^[a-z0-9-]+$/.test(value);
}

/**
 * @param {unknown} one
 * @returns {Gesture | null}
 */
export function readGesture(one) {
  if (!isObject(one) || !Number.isSafeInteger(one.seq) || typeof one.kind !== "string" || !gestureKinds.includes(one.kind)) return null;
  const kind = /** @type {GestureKind} */ (one.kind);
  const seq = /** @type {number} */ (one.seq);
  if (kind === "twist") {
    if (typeof one.turns !== "number" || !Number.isFinite(one.turns)) return null;
    return { seq, kind, page: null, turns: unit(one.turns) };
  }
  if (kind === "flick-up") {
    if (!isPageId(one.page)) return null;
    return { seq, kind, page: one.page, turns: 0 };
  }
  if (kind === "pinch") {
    if (typeof one.zoom !== "number" || !Number.isFinite(one.zoom) || typeof one.x !== "number" || !Number.isFinite(one.x) || typeof one.y !== "number" || !Number.isFinite(one.y)) return null;
    return { seq, kind, page: null, turns: 0, zoom: Math.min(zoomMost, Math.max(1, one.zoom)), x: unit(one.x), y: unit(one.y) };
  }
  if (kind === "swipe") return { seq, kind, page: isPageId(one.page) ? one.page : null, turns: 0 };
  return { seq, kind, page: null, turns: 0 };
}

/**
 * @param {unknown} value
 * @returns {{ view: WandView, dropped: number } | null}
 */
export function readWand(value) {
  if (!isObject(value) || !Number.isSafeInteger(value.seq) || (typeof value.at !== "string" && value.at !== null) || typeof value.active !== "boolean" || !Array.isArray(value.gestures)) return null;
  const finite = typeof value.x === "number" && Number.isFinite(value.x) && typeof value.y === "number" && Number.isFinite(value.y);
  /** @type {Gesture[]} */
  const gestures = [];
  let dropped = 0;
  for (const one of value.gestures) {
    const gesture = readGesture(one);
    if (gesture === null) dropped++;
    else gestures.push(gesture);
  }
  gestures.sort((a, b) => a.seq - b.seq);
  const view = { seq: /** @type {number} */ (value.seq), at: value.at, x: finite ? unit(/** @type {number} */ (value.x)) : 0, y: finite ? unit(/** @type {number} */ (value.y)) : 0, active: value.active && finite, gestures };
  return { view, dropped };
}

/**
 * @param {Gesture} gesture
 * @returns {string}
 */
function gestureId(gesture) {
  return `${gesture.seq}:${gesture.kind}`;
}

/**
 * @param {Gesture[]} gestures
 * @param {string[]} seen
 * @param {boolean} first
 * @returns {{ fresh: Gesture[], seen: string[] }}
 */
export function freshGestures(gestures, seen, first) {
  const known = new Set(seen);
  const fresh = first ? [] : gestures.filter((one) => !known.has(gestureId(one)));
  const kept = [...seen, ...gestures.map(gestureId).filter((id) => !known.has(id))];
  return { fresh, seen: [...new Set(kept)].slice(-seenMost) };
}

/**
 * @param {string[]} seen
 * @param {number} before
 * @param {number} seq
 * @returns {string[]}
 */
export function seenSince(seen, before, seq) {
  return seq < before ? [] : seen;
}

/**
 * @template {{ key: string }} T
 * @param {T[]} boxes
 * @param {string[]} privateNow
 * @returns {T[]}
 */
export function pointable(boxes, privateNow) {
  return boxes.filter((one) => !privateNow.includes(one.key));
}

/**
 * @param {{ kind: string, key: string } | null} reached
 * @returns {string}
 */
export function pointingOf(reached) {
  if (reached === null || !pointingKinds.includes(reached.kind)) return "none:";
  if (reached.kind === "spot" || reached.kind === "more" || reached.kind === "mail") return `${reached.kind}:${reached.kind}`;
  const key = reached.key.length > keyMost || !/^[A-Za-z0-9_-]+$/.test(reached.key) ? "" : reached.key;
  return key === "" ? "none:" : `${reached.kind}:${key}`;
}

/**
 * @param {number} after
 * @param {string} pointing
 * @returns {string}
 */
export function wandAddress(after, pointing) {
  return `/api/wall/wand?after=${after}&pointing=${encodeURIComponent(pointing)}`;
}

/**
 * @param {number} failures
 * @returns {number}
 */
export function backoffMs(failures) {
  if (failures <= 0) return 0;
  return Math.min(backoffMostMs, backoffFirstMs * 2 ** Math.min(failures - 1, 10));
}

/**
 * @param {number} before
 * @param {WandView} view
 * @returns {number}
 */
export function nextPollMs(before, view) {
  return view.seq !== before ? 0 : unchangedGapMs;
}

/**
 * @param {number} spin
 * @param {number} turns
 * @param {number} count
 * @returns {number}
 */
export function twistSpin(spin, turns, count) {
  if (count <= 0 || !Number.isFinite(turns) || turns === 0) return spin;
  const by = unit(turns);
  const snapped = Math.round((spin + by) * count) / count;
  if (Math.abs(snapped - spin) > 1e-9) return snapped;
  return Math.round((spin + Math.sign(by) / count) * count) / count;
}

/**
 * @param {number} count
 * @param {number} spin
 * @returns {number[]}
 */
export function orbitAngles(count, spin) {
  /** @type {number[]} */
  const angles = [];
  for (let i = 0; i < count; i++) angles.push(-Math.PI / 2 + spin * 2 * Math.PI + (i * 2 * Math.PI) / count);
  return angles;
}

/**
 * @param {number} count
 * @param {Orbit} orbit
 * @param {number} spin
 * @returns {SpunSlot[]}
 */
export function spunSlots(count, orbit, spin) {
  return orbitAngles(count, spin).map((angle) => {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const side = cos > 0.3 ? "right" : cos < -0.3 ? "left" : sin < 0 ? "top" : "bottom";
    return { x: Math.round(orbit.cx + orbit.rx * cos), y: Math.round(orbit.cy + orbit.ry * sin), side, angle };
  });
}

/**
 * @param {number} t
 * @returns {number}
 */
export function ease(t) {
  const clamped = Math.min(1, Math.max(0, t));
  return clamped < 0.5 ? 4 * clamped ** 3 : 1 - (-2 * clamped + 2) ** 3 / 2;
}

/**
 * @param {Spinning | null} spinning
 * @param {number} spin
 * @param {number} now
 * @returns {{ spin: number, done: boolean }}
 */
export function spinNow(spinning, spin, now) {
  if (spinning === null) return { spin, done: true };
  const t = (now - spinning.at) / spinMs;
  if (t >= 1) return { spin: spinning.to, done: true };
  return { spin: spinning.from + (spinning.to - spinning.from) * ease(t), done: false };
}

/**
 * @param {Fling | null} fling
 * @param {string | null} opened
 * @param {number} now
 * @returns {"landed" | "waiting" | "gone"}
 */
export function flingState(fling, opened, now) {
  if (fling === null || now - fling.at > flingMs) return "gone";
  return opened === fling.page ? "landed" : "waiting";
}

/**
 * @param {{ at: number } | null} hold
 * @param {number} now
 * @returns {boolean}
 */
export function holdLit(hold, now) {
  return hold !== null && now - hold.at >= 0 && now - hold.at < holdMostMs;
}

/**
 * @param {Box | null} reached
 * @param {Box | null} card
 * @param {boolean} pageOpen
 * @returns {Box | null}
 */
export function dropBox(reached, card, pageOpen) {
  if (reached !== null) return reached;
  if (card !== null) return card;
  return pageOpen ? pageBox : null;
}

/**
 * @param {Box} box
 * @returns {{ phone: Spot, dx: number, dy: number }}
 */
export function dropPath(box) {
  const x = box.left + box.width / 2;
  const y = box.top + box.height / 2;
  const phone = { x: Math.round(Math.min(stage.width - 40, Math.max(40, x))), y: Math.round(Math.min(stage.height - 50, box.top + box.height + 110)) };
  return { phone, dx: Math.round(phone.x - x), dy: Math.round(phone.y - y) };
}
