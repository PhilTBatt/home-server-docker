// @ts-check

export const tourStops = ["hello", "weather", "house", "server", "music", "sky", "fact"];
export const mostStops = 7;
export const mostDots = 16;
export const mostSay = 3;
export const mumNote = "A tour of what the hub can do, safe for guests: counts and fixed words only, nothing private.";
export const handOverLine = "Over to you. Ask me about anything you saw.";
export const guestBadge = "No brain, no private stuff, no play time";

/**
 * @typedef {{ id: string, from: number, to: number, title: string, line: string, big: string | null, small: string | null, dots: number }} MumStop
 * @typedef {{ kind: "mum", stops: MumStop[], seconds: number, say: string[], credit: string | null }} MumPage
 * @typedef {"past" | "now" | "next"} StopState
 * @typedef {{ id: string, title: string, when: string, state: StopState }} MumChip
 * @typedef {{ id: string, title: string, line: string, big: string | null, small: string | null, dots: { x: number, y: number, delay: string }[] }} MumGlance
 * @typedef {{ index: number, done: boolean, glance: MumGlance | null, headline: string, chips: MumChip[], say: string[], total: string, credit: string | null, key: string }} MumView
 */

/**
 * @param {unknown} value
 * @param {number} most
 * @returns {value is string}
 */
export function isWords(value, most) {
  return typeof value === "string" && value.length > 0 && value.length <= most && !/[\u0000-\u001f\u007f-\u009f]/.test(value);
}

/**
 * @param {unknown} value
 * @returns {value is number}
 */
export function isSeconds(value) {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 600;
}

/**
 * @param {unknown} value
 * @returns {value is MumStop}
 */
function isStop(value) {
  if (typeof value !== "object" || value === null) return false;
  const one = /** @type {Record<string, unknown>} */ (value);
  return typeof one.id === "string" && tourStops.includes(one.id) && isSeconds(one.from) && isSeconds(one.to) && one.to > one.from && isWords(one.title, 60) && isWords(one.line, 160) && (one.big === null || isWords(one.big, 12)) && (one.small === null || isWords(one.small, 60)) && typeof one.dots === "number" && Number.isInteger(one.dots) && one.dots >= 0 && one.dots <= mostDots;
}

/**
 * @param {unknown} value
 * @returns {value is MumPage}
 */
export function isMumPage(value) {
  if (typeof value !== "object" || value === null) return false;
  const page = /** @type {Record<string, unknown>} */ (value);
  if (page.kind !== "mum" || !Array.isArray(page.stops) || page.stops.length > mostStops || !page.stops.every(isStop) || !isSeconds(page.seconds)) return false;
  if (!Array.isArray(page.say) || page.say.length > mostSay || !page.say.every((one) => isWords(one, 60))) return false;
  if (!(page.credit === null || isWords(page.credit, 80))) return false;
  const stops = /** @type {MumStop[]} */ (page.stops);
  return stops.every((stop, i) => stop.from === (i === 0 ? 0 : stops[i - 1].to)) && page.seconds === (stops.length === 0 ? 0 : stops[stops.length - 1].to);
}

/**
 * @param {number} seconds
 * @returns {string}
 */
export function clockOf(seconds) {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

/**
 * @param {number} count
 * @returns {{ x: number, y: number, delay: string }[]}
 */
export function dotsAround(count) {
  const dots = [];
  const n = Math.max(0, Math.min(mostDots, Math.floor(count)));
  for (let i = 0; i < n; i++) {
    const angle = (i / Math.max(n, 1)) * Math.PI * 2 - Math.PI / 2;
    const rx = i % 2 === 0 ? 110 : 80;
    const ry = i % 2 === 0 ? 70 : 50;
    dots.push({ x: Math.round(130 + Math.cos(angle) * rx), y: Math.round(90 + Math.sin(angle) * ry), delay: `${-((i * 0.3) % 3).toFixed(1)}s` });
  }
  return dots;
}

/**
 * @param {{ stops: { from: number, to: number }[], seconds: number }} page
 * @param {number} elapsedMs
 * @returns {{ index: number, done: boolean, into: number }}
 */
export function stopAt(page, elapsedMs) {
  const seconds = Math.max(0, elapsedMs / 1000);
  const found = page.stops.findIndex((stop) => seconds >= stop.from && seconds < stop.to);
  const done = page.stops.length === 0 || seconds >= page.seconds;
  const index = done ? page.stops.length : Math.max(0, found);
  return { index, done, into: seconds - (done ? page.seconds : (page.stops[index]?.from ?? 0)) };
}

/**
 * @param {MumPage} page
 * @param {number} elapsedMs
 * @returns {MumView}
 */
export function mumView(page, elapsedMs) {
  const { index, done } = stopAt(page, elapsedMs);
  const stop = done ? null : page.stops[index];
  const chips = page.stops.map((one, i) => ({ id: one.id, title: one.title, when: `${clockOf(one.from)} – ${clockOf(one.to)}`, state: /** @type {StopState} */ (i < index ? "past" : i === index ? "now" : "next") }));
  const glance = stop === null ? null : { id: stop.id, title: stop.title, line: stop.line, big: stop.big, small: stop.small, dots: dotsAround(stop.dots) };
  const say = page.say.slice(0, mostSay);
  const credit = page.credit !== null && page.stops.some((one) => one.id === "weather") ? page.credit : null;
  return { index, done, glance, headline: stop === null ? handOverLine : stop.line, chips, say, total: clockOf(page.seconds), credit, key: `${index} ${JSON.stringify(page)}` };
}

/**
 * @param {{ seconds: number }} page
 * @param {number} elapsedMs
 * @returns {number}
 */
export function tourLeft(page, elapsedMs) {
  if (page.seconds === 0) return 0;
  return Math.max(0, Math.min(1, 1 - elapsedMs / 1000 / page.seconds));
}
