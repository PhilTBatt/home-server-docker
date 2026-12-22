// @ts-check

/**
 * @typedef {{ startAt: string, startClock: string, doneAt: string, doneClock: string, why: "up" | "home", line: string }} Suggestion
 * @typedef {{ minutes: number, doneAt: string, doneClock: string, lands: "up" | "asleep" | "out", line: string, overnight: boolean, suggest: Suggestion | null, quiet: { later: boolean, line: string, suggest: Suggestion | null } | null }} Timing
 * @typedef {{ on: boolean, chosen: boolean, can: boolean, why: string | null, holding: boolean }} Quiet
 * @typedef {{ sheet: boolean, title: string, line: string, suggest: string, remind: { label: string, at: string, text: string } | null, quiet: { shown: boolean, on: boolean, off: boolean, why: string }, done: string }} TimingView
 */

export const startNowLabel = "Start now";
export const quietTonightLabel = "Quiet tonight";
export const quietCardLabel = "Quiet at bedtime";
export const quietAbout = "Silent speed from bedtime, then back to the speed it was";
export const reminderTextMost = 200;
const clock = /^\d{2}:\d{2}$/;
const hiddenCharacters = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]/;

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @returns {value is string}
 */
function words(value) {
  return typeof value === "string" && value !== "" && value.length <= 200 && !hiddenCharacters.test(value);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function when(value) {
  return typeof value === "string" && value.length <= 30 && Number.isFinite(Date.parse(value));
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isSuggestion(value) {
  if (value === null) return true;
  return isObject(value) && when(value.startAt) && when(value.doneAt) && typeof value.startClock === "string" && clock.test(value.startClock) && typeof value.doneClock === "string" && clock.test(value.doneClock) && (value.why === "up" || value.why === "home") && words(value.line);
}

/**
 * @param {unknown} reply
 * @returns {reply is Timing}
 */
export function isTiming(reply) {
  if (!isObject(reply) || typeof reply.minutes !== "number" || !Number.isInteger(reply.minutes) || reply.minutes < 1 || reply.minutes > 100_000) return false;
  if (!when(reply.doneAt) || typeof reply.doneClock !== "string" || !clock.test(reply.doneClock) || !words(reply.line) || typeof reply.overnight !== "boolean") return false;
  if (reply.lands !== "up" && reply.lands !== "asleep" && reply.lands !== "out") return false;
  const quiet = reply.quiet;
  return isSuggestion(reply.suggest) && (quiet === null || (isObject(quiet) && typeof quiet.later === "boolean" && words(quiet.line) && isSuggestion(quiet.suggest)));
}

/**
 * @param {unknown} value
 * @returns {value is Quiet | null | undefined}
 */
export function isQuiet(value) {
  if (value === null || value === undefined) return true;
  return isObject(value) && typeof value.on === "boolean" && typeof value.chosen === "boolean" && typeof value.can === "boolean" && typeof value.holding === "boolean" && (value.why === null || words(value.why));
}

/**
 * @param {string} title
 * @returns {string}
 */
export function reminderText(title) {
  const plain = [...title.replace(/\s+/g, " ")].filter((one) => !hiddenCharacters.test(one)).join("").trim();
  return `Start the print: ${plain === "" ? "the sliced file on the hub" : plain}`.slice(0, reminderTextMost);
}

/**
 * @param {Quiet | null | undefined} quiet
 * @returns {{ shown: boolean, on: boolean, off: boolean, why: string }}
 */
export function quietView(quiet) {
  if (quiet === null || quiet === undefined) return { shown: false, on: false, off: true, why: "" };
  return { shown: true, on: quiet.on && quiet.can, off: !quiet.can, why: quiet.can ? (quiet.holding ? "Silent for bedtime: the hub puts the speed back when bedtime ends" : quietAbout) : (quiet.why ?? "The printer refused it") };
}

/**
 * @param {Timing} timing
 * @param {{ title: string, reminders: boolean, quiet: Quiet | null | undefined, now: number }} more
 * @returns {TimingView}
 */
export function timingView(timing, more) {
  const quiet = quietView(more.quiet);
  const slowed = quiet.on ? timing.quiet : null;
  const suggest = slowed === null ? timing.suggest : slowed.suggest;
  const remindable = suggest !== null && Date.parse(suggest.startAt) > more.now;
  return {
    sheet: suggest !== null || timing.overnight,
    title: slowed === null ? timing.line : slowed.line,
    line: suggest === null ? (timing.lands === "up" ? (timing.overnight ? "It runs through the night." : "") : "The hub can't see a start time that ends it while you're up.") : `${suggest.line}.`,
    suggest: suggest === null ? "" : suggest.line,
    remind: suggest !== null && remindable && more.reminders ? { label: `Remind me at ${suggest.startClock}`, at: suggest.startAt, text: reminderText(more.title) } : null,
    quiet: { ...quiet, shown: quiet.shown && (timing.overnight || slowed !== null) },
    done: slowed?.later === true ? slowed.line : `Done about ${timing.doneClock}`,
  };
}
