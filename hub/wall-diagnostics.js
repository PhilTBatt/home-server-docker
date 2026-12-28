// @ts-check

export const diagnosticCaps = { steps: 8, id: 20, name: 60, words: 200, needs: 12, needCount: 100, ms: 600_000 };
export const needsShown = 5;
export const diagnosticsEveryMs = 1_000;
export const ringRadius = 118;
export const ringLength = 2 * Math.PI * ringRadius;
export const stepStates = ["waiting", "running", "ok", "warn", "problem", "off", "failed"];
export const overallStates = ["running", "ok", "warn", "problem"];
const hidden = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]/;
const stateWords = { waiting: "Waiting", running: "Running", ok: "Passed", warn: "Needs a look", problem: "Problem", off: "Switched off", failed: "Couldn't run" };
const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const marks = { waiting: "wait", running: "spin", ok: "tick", warn: "bang", problem: "cross", off: "dash", failed: "cross" };

/**
 * @typedef {"waiting" | "running" | "ok" | "warn" | "problem" | "off" | "failed"} StepState
 * @typedef {"running" | "ok" | "warn" | "problem"} OverallState
 * @typedef {{ id: string, name: string, doing: string, state: StepState, detail: string, ms: number | null }} DiagnosticsStep
 * @typedef {{ kind: "diagnostics", guest: boolean, startedAt: string | null, endedAt: string | null, running: boolean, state: OverallState | null, summary: string, needCount: number, needs: string[], offer: string | null, steps: DiagnosticsStep[] }} DiagnosticsPage
 * @typedef {"wait" | "spin" | "tick" | "bang" | "cross" | "dash"} StepMark
 * @typedef {{ id: string, name: string, state: StepState, mark: StepMark, stateWords: string, detail: string, time: string, index: string }} DiagnosticsRow
 * @typedef {{ rows: DiagnosticsRow[], running: boolean, tone: "running" | "ok" | "warn" | "problem" | "off", count: string, countLabel: string, summary: string, needsTitle: string, needs: string[], more: string, offer: string, dash: string, guest: string, note: string }} DiagnosticsView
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
 * @param {number} most
 * @returns {value is string}
 */
function isWords(value, most) {
  return typeof value === "string" && [...value].length <= most && !hidden.test(value);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isTimeOrNull(value) {
  return value === null || (typeof value === "string" && !Number.isNaN(Date.parse(value)));
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isStep(value) {
  if (!isObject(value) || !isWords(value.id, diagnosticCaps.id) || !/^[a-z]+$/.test(value.id)) return false;
  if (!isWords(value.name, diagnosticCaps.name) || value.name === "" || !isWords(value.doing, diagnosticCaps.name) || !isWords(value.detail, diagnosticCaps.words)) return false;
  if (typeof value.state !== "string" || !stepStates.includes(value.state)) return false;
  return value.ms === null || (typeof value.ms === "number" && Number.isInteger(value.ms) && value.ms >= 0 && value.ms <= diagnosticCaps.ms);
}

/**
 * @param {unknown} value
 * @returns {value is DiagnosticsPage}
 */
export function isDiagnosticsPage(value) {
  if (!isObject(value) || value.kind !== "diagnostics" || typeof value.guest !== "boolean" || typeof value.running !== "boolean") return false;
  if (!isTimeOrNull(value.startedAt) || !isTimeOrNull(value.endedAt) || !isWords(value.summary, diagnosticCaps.words)) return false;
  if (!(value.offer === null || isWords(value.offer, diagnosticCaps.words))) return false;
  if (!Array.isArray(value.needs) || value.needs.length > diagnosticCaps.needs || !value.needs.every((one) => isWords(one, diagnosticCaps.words))) return false;
  if (typeof value.needCount !== "number" || !Number.isInteger(value.needCount) || value.needCount < value.needs.length || value.needCount > diagnosticCaps.needCount) return false;
  if (!Array.isArray(value.steps) || value.steps.length > diagnosticCaps.steps || !value.steps.every(isStep)) return false;
  if (new Set(value.steps.map((one) => one.id)).size !== value.steps.length) return false;
  if (value.guest) return value.steps.length === 0 && value.state === null && value.needCount === 0;
  return typeof value.state === "string" && overallStates.includes(value.state) && value.steps.length > 0;
}

/**
 * @param {unknown} value
 * @returns {DiagnosticsPage | null}
 */
export function readDiagnosticsPage(value) {
  return isDiagnosticsPage(value) ? value : null;
}

/**
 * @param {unknown} details
 * @returns {boolean}
 */
export function diagnosticsRunning(details) {
  return isDiagnosticsPage(details) && details.running;
}

/**
 * @param {number | null} ms
 * @returns {string}
 */
export function timeText(ms) {
  if (ms === null) return "";
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toFixed(1)} s`;
}

/**
 * @param {number} done
 * @param {number} total
 * @returns {string}
 */
export function ringDash(done, total) {
  const share = total === 0 ? 0 : Math.min(1, done / total);
  return `${(ringLength * share).toFixed(1)} ${ringLength.toFixed(1)}`;
}

/**
 * @param {DiagnosticsPage} page
 * @returns {DiagnosticsView}
 */
export function diagnosticsView(page) {
  if (page.guest) return { rows: [], running: false, tone: "off", count: "", countLabel: "", summary: "", needsTitle: "", needs: [], more: "", offer: "", dash: ringDash(0, 1), guest: "Private while guests are here", note: "" };
  const done = page.steps.filter((step) => step.state !== "waiting" && step.state !== "running").length;
  const total = page.steps.length;
  const rows = page.steps.map((step, i) => ({
    id: step.id,
    name: step.name,
    state: step.state,
    mark: /** @type {StepMark} */ (marks[step.state]),
    stateWords: step.state === "running" ? step.doing : stateWords[step.state],
    detail: step.detail,
    time: timeText(step.ms),
    index: String(i + 1).padStart(2, "0"),
  }));
  const tone = page.running || page.state === null ? "running" : page.state;
  const needsTitle = page.running ? (page.needCount === 0 ? "Nothing needs you so far" : "Needs you so far") : page.needCount === 0 ? "Nothing needs you" : page.needCount === 1 ? "One thing needs you" : `${page.needCount} things need you`;
  const needs = page.needs.slice(0, needsShown);
  const more = page.needCount > needs.length ? `And ${page.needCount - needs.length} more: ask me what needs you for the rest.` : "";
  const took = page.startedAt !== null && page.endedAt !== null ? Math.max(0, Date.parse(page.endedAt) - Date.parse(page.startedAt)) : null;
  const note = page.running ? "Every tick is a real answer, as it arrives." : `Finished${page.endedAt === null ? "" : ` at ${clock.format(new Date(page.endedAt))}`}${took === null ? "" : `, in ${timeText(took)}`}. Nothing was changed.`;
  return { rows, running: page.running, tone, count: `${done}/${total}`, countLabel: page.running ? "checked" : "done", summary: page.summary, needsTitle, needs, more, offer: page.offer ?? "", dash: ringDash(done, total), guest: "", note };
}
