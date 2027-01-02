// @ts-check

export const waitMs = 1_500;
export const againMs = 60_000;
export const keptMost = 12;

/** @typedef {"ready" | "waiting" | "missing"} State */
/** @typedef {{ naturalWidth: number, naturalHeight: number, src: string, onload: (() => void) | null, onerror: (() => void) | null }} Shot */
/** @typedef {{ shot: Shot | null, state: State, at: number, heard: Set<() => void> }} Kept */

const ownShot = () => (typeof Image === "undefined" ? null : /** @type {any} */ (new Image()));
const ownClock = () => Date.now();
/** @type {() => Shot | null} */
let makeShot = ownShot;
let clockNow = ownClock;
/** @type {(run: () => void, ms: number) => unknown} */
let later = (run, ms) => setTimeout(run, ms);
/** @type {Map<string, Kept>} */
const kept = new Map();

/** @param {{ shot?: () => Shot | null, now?: () => number, later?: (run: () => void, ms: number) => unknown }} [parts] */
export function finishedSeams(parts = {}) {
  makeShot = parts.shot ?? ownShot;
  clockNow = parts.now ?? ownClock;
  later = parts.later ?? ((run, ms) => setTimeout(run, ms));
  kept.clear();
}

/** @param {string} address @param {() => void} again @returns {Kept} */
function askFor(address, again) {
  const known = kept.get(address);
  if (known !== undefined) {
    kept.delete(address);
    kept.set(address, known);
    if (known.state === "ready") return known;
    known.heard.add(again);
    if (known.shot !== null || clockNow() - known.at < againMs) return known;
  }
  const one = known ?? { shot: null, state: /** @type {State} */ ("waiting"), at: 0, heard: new Set([again]) };
  one.at = clockNow();
  one.shot = makeShot();
  kept.set(address, one);
  for (const old of kept.keys()) {
    if (kept.size <= keptMost) break;
    kept.delete(old);
  }
  if (one.shot === null) {
    one.state = "missing";
    return one;
  }
  const tell = () => {
    const waiting = [...one.heard];
    one.heard.clear();
    for (const run of waiting) run();
  };
  one.shot.onload = () => {
    one.state = "ready";
    tell();
  };
  one.shot.onerror = () => {
    one.state = "missing";
    one.shot = null;
    one.at = clockNow();
    tell();
  };
  one.shot.src = address;
  if (one.state === "waiting") later(() => {
    if (one.state === "waiting") for (const run of [...one.heard]) run();
  }, waitMs);
  return one;
}

/** @param {readonly string[]} addresses @param {() => void} again @returns {{ state: State, shots: Shot[] }} */
export function finished(addresses, again) {
  const all = addresses.map((address) => askFor(address, again));
  if (all.every((one) => one.state === "ready")) return { state: "ready", shots: all.map((one) => /** @type {Shot} */ (one.shot)) };
  const late = all.some((one) => one.state === "missing" || (one.state === "waiting" && clockNow() - one.at >= waitMs));
  return { state: late ? "missing" : "waiting", shots: [] };
}

/** @param {Shot} shot @param {number} x @param {number} y @param {number} w @param {number} h @returns {{ x: number, y: number, w: number, h: number }} */
export function within(shot, x, y, w, h) {
  const by = Math.min(w / shot.naturalWidth, h / shot.naturalHeight);
  const [wide, tall] = [shot.naturalWidth * by, shot.naturalHeight * by];
  return { x: x + (w - wide) / 2, y: y + (h - tall) / 2, w: wide, h: tall };
}
