// @ts-check

export const nightlySuiteNames = { api: "the API", mcp: "the hub's tools", jarvis: "Jarvis", ears: "ears" };
export const nightlyStates = ["none", "waiting", "running", "passed", "failed", "missed"];
export const nightlyMissed = ["busy", "runner", "refused", "unwritten", "stopped", "lost"];

/**
 * @typedef {object} NightlyView
 * @property {string} at
 * @property {string | null} day
 * @property {boolean} fresh
 * @property {string} state
 * @property {string | null} endedAt
 * @property {string[]} failed
 * @property {boolean} timedOut
 * @property {string | null} missed
 */

/**
 * @param {unknown} value
 * @returns {value is NightlyView}
 */
export function isNightlyView(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const fields = /** @type {Record<string, unknown>} */ (value);
  const ids = Object.keys(nightlySuiteNames);
  return (
    typeof fields.at === "string" && /^\d\d:\d\d$/.test(fields.at) &&
    (fields.day === null || (typeof fields.day === "string" && /^\d{4}-\d\d-\d\d$/.test(fields.day))) &&
    typeof fields.fresh === "boolean" &&
    typeof fields.state === "string" && nightlyStates.includes(fields.state) &&
    (fields.endedAt === null || (typeof fields.endedAt === "string" && Number.isFinite(Date.parse(fields.endedAt)))) &&
    Array.isArray(fields.failed) && fields.failed.length <= ids.length && fields.failed.every((id) => typeof id === "string" && ids.includes(id)) &&
    typeof fields.timedOut === "boolean" &&
    (fields.missed === null || (typeof fields.missed === "string" && nightlyMissed.includes(fields.missed)))
  );
}

/**
 * @param {string[]} ids
 * @returns {string}
 */
function namesOf(ids) {
  const names = ids.map((id) => /** @type {Record<string, string>} */ (nightlySuiteNames)[id] ?? id);
  const joined = names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
  return joined.charAt(0).toUpperCase() + joined.slice(1);
}

/** @type {Record<string, string>} */
const missedWords = {
  busy: "another chore had the runner",
  runner: "the chores runner didn't pick them up",
  refused: "the runner refused them",
  unwritten: "the request couldn't be written",
  stopped: "they stopped part-way",
  lost: "their result went missing",
};

/**
 * @param {NightlyView} view
 * @returns {{ text: string, tone: "good" | "warn" | "plain" }}
 */
export function nightlyShows(view) {
  if (view.state === "none") return { text: `The ${view.at} tests haven't run yet.`, tone: "plain" };
  if (!view.fresh) return { text: `The ${view.at} tests didn't run last night.`, tone: "warn" };
  if (view.state === "waiting" || view.state === "running") return { text: `The ${view.at} tests are running.`, tone: "plain" };
  if (view.state === "passed") return { text: `The ${view.at} tests: every suite passed.`, tone: "good" };
  if (view.state === "failed") {
    if (view.failed.length > 0) return { text: `The ${view.at} tests: ${namesOf(view.failed)} failed${view.timedOut ? ", out of time" : ""}.`, tone: "warn" };
    return { text: `The ${view.at} tests ${view.timedOut ? "ran out of time" : "didn't pass"}.`, tone: "warn" };
  }
  return { text: `The ${view.at} tests didn't run: ${missedWords[view.missed ?? ""] ?? "they were missed"}.`, tone: "warn" };
}
