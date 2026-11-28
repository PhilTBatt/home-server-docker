// @ts-check

export const radarX = 400;
export const radarY = 392;
export const radarRings = [160, 300, 440];

/**
 * @typedef {{ kind: "phone", ring: "once" | "clear" | "repeat", limit: number, ringing: { ms: number, sends: number, failed: number } | null, last: { how: "found" | "time" | "once", seconds: number | null, minutesAgo: number } | null }} PhonePage
 * @typedef {{ text: string, state: "done" | "now" | "todo" | "warn" }} PhoneStep
 * @typedef {{ title: string, big: string, sub: string, steps: PhoneStep[], hint: string | null, last: string | null, ringing: boolean, note: string }} PhoneView
 */

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @param {number} least
 * @param {number} most
 * @returns {boolean}
 */
function isWhole(value, least, most) {
  return typeof value === "number" && Number.isInteger(value) && value >= least && value <= most;
}

/**
 * @param {unknown} value
 * @returns {value is PhonePage}
 */
export function isPhonePage(value) {
  if (!isObject(value) || value.kind !== "phone" || !["once", "clear", "repeat"].includes(/** @type {string} */ (value.ring)) || !isWhole(value.limit, 1, 600)) return false;
  const limit = /** @type {number} */ (value.limit);
  const ringing = value.ringing;
  const ringingFits = ringing === null || (isObject(ringing) && isWhole(ringing.ms, 0, limit * 1000) && isWhole(ringing.sends, 0, 1000) && isWhole(ringing.failed, 0, 1000));
  const last = value.last;
  const lastFits = last === null || (isObject(last) && ["found", "time", "once"].includes(/** @type {string} */ (last.how)) && (last.seconds === null || isWhole(last.seconds, 0, 100_000)) && isWhole(last.minutesAgo, 0, 10_000_000));
  return ringingFits && lastFits;
}

/**
 * @param {number} seconds
 * @returns {string}
 */
export function clockOf(seconds) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/**
 * @param {number} minutes
 * @returns {string}
 */
export function agoOf(minutes) {
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  const hours = Math.floor(minutes / 60);
  return `${hours} hour${hours === 1 ? "" : "s"} ago`;
}

/**
 * @param {NonNullable<PhonePage["last"]>} last
 * @returns {string}
 */
function lastWords(last) {
  if (last.how === "once") return "sent once";
  const took = clockOf(last.seconds ?? 0);
  return last.how === "found" ? `found in ${took}` : `not found in ${took}`;
}

const note = "The hub can\u2019t hear your phone, so there\u2019s no distance to it yet: how it could be measured is in the plan. The API forgets the last ring when it restarts.";

/**
 * @param {PhonePage} page
 * @param {number} sinceRead
 * @returns {PhoneView}
 */
export function phoneView(page, sinceRead) {
  const sent = /** @type {PhoneStep} */ ({ text: "Sent to your phone", state: "done" });
  if (page.ringing !== null) {
    const seconds = Math.min(page.limit, Math.floor((page.ringing.ms + Math.max(0, sinceRead)) / 1000));
    const sends = page.ringing.sends;
    /** @type {PhoneStep[]} */
    const steps = [sent, page.ring === "repeat" ? { text: `Sent ${sends === 1 ? "once" : `${sends} times`}, again every 5 seconds`, state: "now" } : { text: "Waiting for \u201cfound it\u201d, or its time", state: "now" }];
    if (page.ringing.failed > 0) steps.push({ text: `${page.ringing.failed} didn\u2019t get through`, state: "warn" });
    return { title: page.ring === "repeat" ? "Ringing your phone" : "Finding your phone", big: clockOf(seconds), sub: `so far, of ${clockOf(page.limit)}`, steps, hint: "Say \u201cfound it\u201d to stop", last: page.last === null ? null : `Last time: ${lastWords(page.last)}, ${agoOf(page.last.minutesAgo)}`, ringing: true, note };
  }
  if (page.last === null) return { title: "Your phone hasn\u2019t been rung", big: "", sub: "since the API last started", steps: [], hint: "Say \u201cfind my phone\u201d to ring it", last: null, ringing: false, note };
  const when = agoOf(page.last.minutesAgo);
  if (page.last.how === "found") return { title: "Found it", big: clockOf(page.last.seconds ?? 0), sub: `to find it, ${when}`, steps: [sent, { text: "Found", state: "done" }], hint: null, last: null, ringing: false, note };
  if (page.last.how === "time") return { title: "Time\u2019s up, not found", big: clockOf(page.last.seconds ?? 0), sub: `and it wasn\u2019t found, ${when}`, steps: [sent, { text: "Its time ran out", state: "todo" }], hint: "Say \u201cfind my phone\u201d to ring it again", last: null, ringing: false, note };
  return { title: "Sent to your phone", big: "Once", sub: `it rings once, ${when}`, steps: [sent], hint: null, last: null, ringing: false, note };
}
