// @ts-check

/**
 * @typedef {{ name: string, state: "ok" | "warn" | "problem" | "off", detail: string, next: string | null }} Check
 * @typedef {{ code: string, message: string }} Alert
 * @typedef {import("./ring.js").PartState} PartState
 * @typedef {{ checks: Check[] | null, said: string, alerts: Alert[] | "unread" | null, backup: PartState }} HealthSeen
 * @typedef {{ title: string, line: string, mark: "ok" | "look" | "unknown", fine: number, bad: number }} Verdict
 * @typedef {{ used: number, line: number }} Used
 * @typedef {{ name: string, fact: string, problem: boolean, used: Used | null, advice: string | null }} Fault
 */

export const lineAt = /** @type {Readonly<Record<string, number>>} */ ({ Disk: 0.8, Memory: 0.9 });
const svgSpace = "http://www.w3.org/2000/svg";
const freePattern = /(\d+(?:\.\d+)?) of (\d+(?:\.\d+)?) (GB|MB) (?:free|available)/;
const obvious = /^Free some space [^.]*\.\s*/;

/**
 * @param {Check[] | null} checks
 * @returns {Check[]}
 */
export function badOf(checks) {
  return ["problem", "warn"].flatMap((state) => (checks ?? []).filter((check) => check.state === state));
}

/**
 * @param {HealthSeen} seen
 * @returns {Alert[]}
 */
export function alertsLeft(seen) {
  if (!Array.isArray(seen.alerts)) return [];
  const said = badOf(seen.checks).map((check) => check.detail);
  return seen.alerts.filter((alert) => !said.some((detail) => detail.includes(alert.message)));
}

/**
 * @param {HealthSeen} seen
 * @returns {Verdict}
 */
export function healthVerdict(seen) {
  if (seen.checks === null) return { title: seen.said, line: "", mark: "unknown", fine: 0, bad: 0 };
  const bad = badOf(seen.checks).length + alertsLeft(seen).length;
  const fine = seen.checks.filter((check) => check.state === "ok").length;
  const alerts = seen.alerts === null ? null : seen.alerts === "unread" ? "alerts not read" : seen.alerts.length === 0 ? "no alerts" : `${seen.alerts.length} ${seen.alerts.length === 1 ? "alert" : "alerts"}`;
  const line = [`${fine} fine`, alerts].filter((part) => part !== null).join(", ");
  const say = (/** @type {string} */ title, /** @type {Verdict["mark"]} */ mark) => ({ title, line, mark, fine, bad });
  if (bad > 0) return say(`${bad} ${bad === 1 ? "thing" : "things"} to look at`, "look");
  if (seen.backup === "problem") return say("Look at the backups", "look");
  if (seen.alerts === "unread") return say("Couldn't check the alerts", "unknown");
  if (seen.backup === "unread") return say("Couldn't check the backups", "unknown");
  if (seen.alerts === null || seen.backup === "unknown") return say("Checking", "unknown");
  return say("Everything's OK", "ok");
}

/**
 * @param {Check} check
 * @returns {Fault}
 */
export function faultOf(check) {
  const line = lineAt[check.name];
  const free = line === undefined ? null : freePattern.exec(check.detail);
  const share = free === null ? Number.NaN : 1 - Number(free[1]) / Number(free[2]);
  const used = Number.isFinite(share) ? { used: Math.min(1, Math.max(0, share)), line } : null;
  const advice = (check.name === "Disk" ? check.next?.replace(obvious, "") : check.next) ?? "";
  return { name: check.name, fact: free === null || used === null ? check.detail : `${free[1]} of ${free[2]} ${free[3]} free`, problem: check.state === "problem", used, advice: advice === "" ? null : advice };
}

/**
 * @param {string} name
 * @param {Record<string, string | number>} more
 * @returns {SVGElement}
 */
function shape(name, more) {
  const one = document.createElementNS(svgSpace, name);
  for (const [key, value] of Object.entries(more)) one.setAttribute(key, String(value));
  return /** @type {SVGElement} */ (one);
}

/**
 * @param {Used} used
 * @returns {SVGElement}
 */
export function usedBar({ used, line }) {
  const svg = shape("svg", { viewBox: "0 0 100 8", preserveAspectRatio: "none", class: `health-bar${used >= line ? " health-bar-over" : ""}`, "aria-hidden": "true" });
  svg.append(shape("rect", { x: 0, y: 0, width: 100, height: 8, class: "health-bar-all" }), shape("rect", { x: 0, y: 0, width: Math.round(used * 1000) / 10, height: 8, class: "health-bar-used" }), shape("rect", { x: line * 100 - 0.4, y: 0, width: 0.8, height: 8, class: "health-bar-line" }));
  return svg;
}

/**
 * @param {Verdict} verdict
 * @returns {SVGElement}
 */
export function verdictMark(verdict) {
  const around = 2 * Math.PI * 17;
  const svg = shape("svg", { width: 40, height: 40, viewBox: "0 0 40 40", class: `health-mark health-mark-${verdict.mark}`, "aria-hidden": "true" });
  const all = verdict.fine + verdict.bad;
  const long = all === 0 ? 0 : (around * verdict.bad) / all;
  svg.append(shape("circle", { cx: 20, cy: 20, r: 17, class: "health-mark-ring" }));
  if (long > 0) svg.append(shape("circle", { cx: 20, cy: 20, r: 17, transform: "rotate(-90 20 20)", "stroke-dasharray": `${Math.max(4, long).toFixed(1)} ${around.toFixed(1)}`, class: "health-mark-bad" }));
  svg.append(shape("path", { d: verdict.mark === "ok" ? "m13 20.5 5 5 9.5-11" : verdict.mark === "look" ? "M20 12v10M20 27v.5" : "M14 20h12", class: "health-mark-sign" }));
  return svg;
}

/**
 * @param {string} tag
 * @param {string} name
 * @param {string} [text]
 * @returns {HTMLElement}
 */
function made(tag, name, text = "") {
  const one = document.createElement(tag);
  one.className = name;
  if (text !== "") one.textContent = text;
  return one;
}

/**
 * @param {Fault} fault
 * @param {boolean} open
 * @returns {HTMLLIElement}
 */
function faultRow(fault, open) {
  const item = document.createElement("li");
  item.className = fault.problem ? "doctor-problem" : "doctor-warn";
  const words = made("span", "health-words");
  const top = made("span", "health-top-line");
  top.append(made("strong", "health-name", fault.name));
  const side = [fault.problem ? "Problem" : "", fault.used === null ? "" : `${Math.round(fault.used.used * 100)}% full`].filter((one) => one !== "").join(" \u00b7 ");
  if (side !== "") top.append(made("span", "health-side", side));
  words.append(top);
  if (fault.used !== null) words.append(usedBar(fault.used));
  words.append(made("span", "health-fact", fault.fact));
  if (fault.advice === null) {
    const plain = made("div", "health-fault");
    plain.append(words);
    item.append(plain);
    return item;
  }
  const fold = /** @type {HTMLDetailsElement} */ (made("details", "fold health-fault"));
  fold.open = open;
  const summary = document.createElement("summary");
  summary.append(words);
  fold.append(summary, made("p", "small", fault.advice));
  if (fault.used !== null) fold.append(made("p", "small", "The mark on the bar is where it starts to warn."));
  item.append(fold);
  return item;
}

/** @type {WeakMap<HTMLElement, string>} */
const drawn = new WeakMap();

/**
 * @param {HTMLElement} list
 * @param {Fault[]} faults
 */
export function drawFaults(list, faults) {
  const key = JSON.stringify(faults);
  if (drawn.get(list) === key) return;
  drawn.set(list, key);
  const open = new Set([...list.querySelectorAll("details")].filter((one) => one.open).map((one) => one.querySelector(".health-name")?.textContent));
  list.replaceChildren(...faults.map((fault) => faultRow(fault, open.has(fault.name))));
}

/**
 * @param {{ memoryAvailableMB: number, memoryTotalMB: number, diskAvailableGB: number, diskTotalGB: number }} status
 * @returns {{ name: string, words: string, used: Used | null }[]}
 */
export function roomLeft(status) {
  const gb = (/** @type {number} */ mb) => (mb / 1024).toFixed(1);
  const used = (/** @type {number} */ free, /** @type {number} */ all, /** @type {number} */ line) => (all > 0 ? { used: Math.min(1, Math.max(0, 1 - free / all)), line } : null);
  return [
    { name: "Memory", words: `${gb(status.memoryAvailableMB)} of ${gb(status.memoryTotalMB)} GB free`, used: used(status.memoryAvailableMB, status.memoryTotalMB, lineAt.Memory) },
    { name: "Disk", words: `${status.diskAvailableGB} of ${status.diskTotalGB} GB free`, used: used(status.diskAvailableGB, status.diskTotalGB, lineAt.Disk) },
  ];
}

/**
 * @param {HTMLElement} box
 * @param {ReturnType<typeof roomLeft>} rows
 */
export function drawRoomLeft(box, rows) {
  box.replaceChildren(...rows.flatMap((row) => [made("span", "health-room-name", row.name), row.used === null ? made("span", "") : usedBar(row.used), made("span", "health-room-words", row.words)]));
  box.hidden = rows.length === 0;
}

/**
 * @param {{ mark: HTMLElement, title: HTMLElement, line: HTMLElement, faults: HTMLElement, alerts: HTMLElement }} parts
 * @param {HealthSeen} seen
 */
export function drawHealth(parts, seen) {
  const verdict = healthVerdict(seen);
  parts.mark.replaceChildren(verdictMark(verdict));
  parts.title.textContent = verdict.title;
  parts.line.textContent = verdict.line;
  drawFaults(parts.faults, badOf(seen.checks).map(faultOf));
  if (seen.alerts !== null && seen.alerts !== "unread") drawFaults(parts.alerts, alertsLeft(seen).map((alert) => ({ name: "Alert", fact: alert.message, problem: false, used: null, advice: null })));
}

/**
 * @param {HTMLElement} box
 * @param {string} text
 */
export function alertsNotRead(box, text) {
  drawFaults(box, [{ name: "Alerts", fact: text, problem: false, used: null, advice: null }]);
}
