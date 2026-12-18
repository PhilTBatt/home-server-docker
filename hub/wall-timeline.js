// @ts-check

export const pathStart = 96;
export const pathEnd = 1184;
export const trailDots = 120;
const tones = ["yellow", "yellow", "purple", "accent", "accent", "accent", "mint", "blue", "accent", "accent", "accent"];
const dayWords = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short" });
const londonDayWords = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short" });

/**
 * @typedef {{ title: string, note: string, date: string | null, record: string | null }} TimelineStep
 * @typedef {{ kind: "timeline", records: number | null, steps: TimelineStep[], now: { number: string, title: string, date: string | null } | null, tests: { api: number | null, jarvis: number | null, at: string } | null, repos: number | null }} TimelinePage
 * @typedef {{ when: string, title: string, note: string, x: number, y: number, d: number, tone: string, kind: "done" | "now" | "next", above: boolean }} MarkView
 * @typedef {{ marks: MarkView[], trail: { x: number, y: number, done: boolean }[], line: string, flowPath: string, pills: { text: string, tone: string }[], note: string }} TimelineView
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
 * @returns {boolean}
 */
function isCount(value) {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value < 10_000_000;
}

/**
 * @param {unknown} value
 * @param {number} most
 * @returns {boolean}
 */
function isText(value, most) {
  return typeof value === "string" && value.length > 0 && value.length <= most;
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isDay(value) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T12:00:00Z`));
}

/**
 * @param {unknown} value
 * @returns {value is TimelinePage}
 */
export function isTimelinePage(value) {
  if (!isObject(value) || value.kind !== "timeline" || !(value.records === null || isCount(value.records)) || !(value.repos === null || isCount(value.repos))) return false;
  const steps = value.steps;
  const stepsFit = Array.isArray(steps) && steps.length > 0 && steps.length <= 20 && steps.every((step) => isObject(step) && isText(step.title, 60) && isText(step.note, 80) && (step.date === null || isDay(step.date)) && (step.record === null || (typeof step.record === "string" && /^\d{4}$/.test(step.record))));
  const now = value.now;
  const nowFits = now === null || (isObject(now) && typeof now.number === "string" && /^\d{4}$/.test(now.number) && isText(now.title, 120) && (now.date === null || isDay(now.date)));
  const tests = value.tests;
  const testsFit = tests === null || (isObject(tests) && (tests.api === null || isCount(tests.api)) && (tests.jarvis === null || isCount(tests.jarvis)) && typeof tests.at === "string" && Number.isFinite(Date.parse(tests.at)));
  return stepsFit && nowFits && testsFit;
}

/**
 * @param {number} x
 * @returns {number}
 */
export function pathY(x) {
  return Math.round(360 + 64 * Math.sin(((x - pathStart) / (pathEnd - pathStart)) * Math.PI * 2.2));
}

/**
 * @param {string | null} day
 * @returns {string}
 */
export function dayOf(day) {
  return day === null ? "" : dayWords.format(new Date(`${day}T12:00:00Z`));
}

/**
 * @param {string} text
 * @param {number} most
 * @returns {string}
 */
function cut(text, most) {
  const points = [...text];
  return points.length > most ? `${points.slice(0, most - 1).join("").trimEnd()}…` : text;
}

/**
 * @param {number} count
 * @param {string} one
 * @param {string} many
 * @returns {string}
 */
function counted(count, one, many) {
  return `${count.toLocaleString("en-GB")} ${count === 1 ? one : many}`;
}

/**
 * @param {TimelinePage} page
 * @returns {TimelineView}
 */
export function timelineView(page) {
  /** @type {{ when: string, title: string, note: string, tone: string, kind: "done" | "now" | "next" }[]} */
  const items = page.steps.map((step, i) => ({ when: step.record === null ? "Before the records" : step.date === null ? `Record ${step.record}` : dayOf(step.date), title: step.title, note: step.note, tone: tones[i] ?? "accent", kind: "done" }));
  if (page.now !== null) items.push({ when: page.now.date === null ? "Now" : `Now · ${dayOf(page.now.date)}`, title: `Record ${page.now.number}`, note: cut(page.now.title, 64), tone: "accent", kind: "now" });
  else if (items.length > 0) items[items.length - 1].kind = "now";
  items.push({ when: "Next", title: "", note: "", tone: "grey", kind: "next" });
  const step = (pathEnd - pathStart) / Math.max(1, items.length - 1);
  /** @type {MarkView[]} */
  const marks = items.map((item, i) => {
    const x = Math.round(pathStart + i * step);
    return { ...item, x, y: pathY(x), d: item.kind === "now" ? 18 : item.kind === "next" ? 12 : 13, above: i % 2 === 0 };
  });
  const nowX = marks.find((mark) => mark.kind === "now")?.x ?? pathStart;
  const trail = Array.from({ length: trailDots }, (_, i) => {
    const x = Math.round(pathStart + ((pathEnd - pathStart) * i) / (trailDots - 1));
    return { x, y: pathY(x), done: x <= nowX };
  });
  const points = [];
  for (let x = pathStart; x < nowX; x += 16) points.push(`${x},${pathY(x)}`);
  points.push(`${nowX},${pathY(nowX)}`);
  /** @type {{ text: string, tone: string }[]} */
  const pills = [{ text: page.records === null ? "The records couldn't be read" : counted(page.records, "decision record", "decision records"), tone: page.records === null ? "warn" : "plain" }];
  const api = page.tests?.api ?? null;
  const jarvis = page.tests?.jarvis ?? null;
  if (api !== null) pills.push({ text: counted(api, "API test", "API tests"), tone: "plain" });
  if (jarvis !== null) pills.push({ text: counted(jarvis, "Jarvis test", "Jarvis tests"), tone: "plain" });
  if (page.tests !== null && (api !== null || jarvis !== null)) pills.push({ text: `Tests last run ${londonDayWords.format(new Date(page.tests.at))}`, tone: "plain" });
  if (page.repos !== null && page.repos > 0) pills.push({ text: counted(page.repos, "repo", "repos"), tone: "plain" });
  const note = page.records === null ? "The decision records couldn't be read, so the steps have no dates." : "The main steps so far, as one path from the first server to now. Each step after the first two is dated by its decision record. The dotted end is what comes next.";
  return { marks, trail, line: points.join(" "), flowPath: `M${points.join(" L")}`, pills, note };
}
