// @ts-check

import { agoWords, guestNote, noneWords, r9Most, readingWords, testsView, todosHead } from "./wall-projects.js";

export const slotPoints = [
  { x: 640, y: 122 },
  { x: 904, y: 168 },
  { x: 376, y: 168 },
  { x: 1090, y: 284 },
  { x: 190, y: 284 },
  { x: 962, y: 420 },
  { x: 318, y: 420 },
  { x: 1130, y: 530 },
  { x: 150, y: 530 },
  { x: 470, y: 300 },
  { x: 810, y: 300 },
  { x: 150, y: 150 },
];
export const jarvisPoint = { x: 640, y: 300 };
export const mostMoons = 8;
export const orbitNote = "Bright: worked on this week. Size: days this month. Moons: open to-dos. A warm cracked ring: tests failing. Say show me and a project's name for its own page.";
export const projectNote = "Read from GitHub every 30 minutes, the brain searched for the project's name. Say show me my projects for all of them.";
const dayWords = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short" });
const clockWords = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" });

/**
 * @typedef {import("./wall-projects.js").ProjectsPage} ProjectsPage
 * @typedef {import("./wall-projects.js").PageProject} PageProject
 * @typedef {import("./wall-projects.js").R9} R9
 * @typedef {{ text: string, warm: boolean }} LabelLine
 * @typedef {{ key: string, x: number, y: number, d: number, tone: "busy" | "month" | "quiet", tests: "good" | "bad" | "busy" | "none", moons: { x: number, y: number }[], broken: boolean, latest: boolean, name: string, locked: boolean, lines: LabelLine[], label: string, delay: number }} PlanetView
 * @typedef {{ by: string, planets: PlanetView[], count: string, busy: string, failing: string, problem: string, note: string, empty: boolean, emptyText: string, moving: number }} OrbitView
 * @typedef {{ value: string, label: string, warm: boolean }} StatView
 * @typedef {{ tone: "on" | "more" | "off" | "unknown", today: boolean }} DayView
 * @typedef {{ title: string, detail: string, when: string }} BrokenView
 * @typedef {{ by: string, name: string, locked: boolean, last: string, message: string, stats: StatView[], days: DayView[], daysLabel: string, next: string, nextEmpty: boolean, broken: BrokenView[], fine: string, commits: { when: string, message: string }[], commitsEmpty: string, todosHead: string, todos: string[], todosMore: string, todosEmpty: string, brainHead: string, notes: { path: string, text: string }[], brainEmpty: string, note: string, moving: number }} ProjectView
 */

/**
 * @param {number} count
 * @param {string} one
 * @param {string} [many]
 * @returns {string}
 */
function plural(count, one, many = `${one}s`) {
  return `${count.toLocaleString("en-GB")} ${count === 1 ? one : many}`;
}

/**
 * @param {ProjectsPage} page
 * @param {boolean} guestNow
 * @returns {PageProject[]}
 */
function shownProjects(page, guestNow) {
  const guest = page.guest || guestNow;
  return page.projects.map((one) => {
    if (!guest) return one;
    const hide = one.private;
    return { ...one, name: hide ? null : one.name, lastMessage: hide ? null : one.lastMessage, todos: hide && one.todos !== null ? { ...one.todos, items: [] } : one.todos, next: null };
  });
}

/**
 * @param {PageProject} project
 * @param {import("./wall-projects.js").R9Project} extra
 * @returns {"busy" | "month" | "quiet"}
 */
export function activityOf(project, extra) {
  if (extra.week > 0) return "busy";
  return (project.days ?? 0) > 0 ? "month" : "quiet";
}

/**
 * @param {import("./wall-projects.js").R9Project} extra
 * @returns {string}
 */
export function weekWords(extra) {
  if (extra.week === 0) return "No commits this week";
  return `${extra.week}${extra.weekMore ? "+" : ""} commit${extra.week === 1 && !extra.weekMore ? "" : "s"} this week`;
}

/**
 * @param {PageProject} project
 * @returns {string}
 */
export function todoCount(project) {
  if (project.todos === null) return "To-dos not read yet";
  if (project.todos.from === "none" || project.todos.count === 0) return "No open to-dos";
  return plural(project.todos.count, "to-do") + (project.todos.more ? "+" : "");
}

/**
 * @param {number} d
 * @param {number} count
 * @returns {{ x: number, y: number }[]}
 */
export function moonsAround(d, count) {
  const r = d / 2 + 14;
  return Array.from({ length: count }, (_, k) => {
    const turn = (k / count) * Math.PI * 2 - Math.PI / 2;
    return { x: Math.round(r * Math.cos(turn) - 3.5), y: Math.round(r * Math.sin(turn) - 3.5) };
  });
}

/**
 * @param {ProjectsPage} page
 * @param {number} now
 * @param {{ guestNow?: boolean, by?: string }} [also]
 * @returns {OrbitView | null}
 */
export function orbitView(page, now, also = {}) {
  const r9 = page.r9;
  if (r9 === undefined) return null;
  const projects = shownProjects(page, also.guestNow === true);
  const newest = projects.reduce((best, one, i) => (one.lastAt !== null && (best === -1 || Date.parse(one.lastAt) > Date.parse(/** @type {string} */ (projects[best].lastAt))) ? i : best), -1);
  const planets = projects.map((project, i) => {
    const extra = r9.projects[i];
    const point = slotPoints[extra.slot];
    const tests = testsView(project).tone;
    const broken = tests === "bad" || project.state === "failed";
    const name = project.name ?? "A private project";
    const failing = tests === "bad";
    const second = `${todoCount(project)}${failing ? " \u00b7 tests failing" : tests === "good" ? " \u00b7 tests pass" : ""}`;
    /** @type {LabelLine[]} */
    const lines = [{ text: weekWords(extra), warm: false }, { text: second, warm: failing }];
    if (project.state === "failed") lines.push({ text: "Not read just now", warm: true });
    if (project.state === "reading") lines.push({ text: "Not read yet", warm: false });
    return {
      key: String(i),
      x: point.x,
      y: point.y,
      d: Math.round(30 + 1.5 * (project.days ?? 0)),
      tone: activityOf(project, extra),
      tests,
      moons: moonsAround(Math.round(30 + 1.5 * (project.days ?? 0)), Math.min(project.todos?.count ?? 0, mostMoons)),
      broken,
      latest: i === newest && extra.week > 0,
      name,
      locked: project.private,
      lines,
      label: `${name}: ${lines.map((one) => one.text).join(", ")}`,
      delay: -i * 2.3,
    };
  });
  const busy = planets.filter((one) => one.tone === "busy").length;
  const failing = planets.filter((one) => one.tests === "bad").length;
  const moving = 2 + planets.filter((one) => one.moons.length > 0).length + planets.filter((one) => one.tests === "bad").length + planets.filter((one) => one.latest).length;
  const problem = page.source.state === "failed" ? `${page.source.why ?? "GitHub couldn\u2019t be read"}${page.at === null ? "" : ` \u00b7 last read ${agoWords(page.at, now)}`}` : "";
  return { by: also.by ?? "On the wall", planets, count: plural(planets.length, "project"), busy: `${busy} busy this week`, failing: failing === 0 ? "No tests failing" : `${plural(failing, "project")} with tests failing`, problem, note: page.guest || also.guestNow === true ? guestNote : orbitNote, empty: planets.length === 0, emptyText: page.source.state === "reading" ? readingWords : noneWords, moving };
}

/**
 * @param {(number | null)[]} recent
 * @returns {DayView[]}
 */
export function daysView(recent) {
  return recent.map((count, i) => ({ tone: count === null ? "unknown" : count === 0 ? "off" : count >= 3 ? "more" : "on", today: i === recent.length - 1 }));
}

/**
 * @param {string} at
 * @param {number} now
 * @returns {string}
 */
export function commitWhen(at, now) {
  const when = new Date(at);
  const key = dayKey.format(when);
  if (key === dayKey.format(new Date(now))) return `Today ${clockWords.format(when)}`;
  if (key === new Date(Date.parse(`${dayKey.format(new Date(now))}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10)) return `Yest. ${clockWords.format(when)}`;
  return dayWords.format(when);
}

/**
 * @param {ProjectsPage} page
 * @param {number} now
 * @param {{ guestNow?: boolean, by?: string }} [also]
 * @returns {ProjectView | null}
 */
export function projectView(page, now, also = {}) {
  const open = page.r9?.open ?? null;
  if (page.r9 === undefined || open === null) return null;
  const guest = page.guest || also.guestNow === true;
  const project = shownProjects(page, also.guestNow === true)[open.index];
  const extra = page.r9.projects[open.index];
  const hide = guest && project.private;
  const tests = testsView(project);
  const known = extra.recent.filter((day) => day !== null).length;
  const worked = extra.recent.filter((day) => day !== null && day > 0).length;
  /** @type {BrokenView[]} */
  const broken = [];
  if (tests.tone === "bad") broken.push({ title: "Tests failing", detail: hide || open.run === null ? "The latest run on the main branch failed" : `The latest \u201c${open.run}\u201d run on the main branch failed`, when: project.tests?.at === null || project.tests === null ? "" : `Since ${agoWords(project.tests.at, now)}` });
  if (project.state === "failed") broken.push({ title: "Couldn\u2019t be read from GitHub", detail: "What\u2019s here is from the last good read", when: page.at === null ? "" : `Last read ${agoWords(page.at, now)}` });
  if (page.source.state === "failed" && project.state !== "failed") broken.push({ title: "GitHub couldn\u2019t be read", detail: page.source.why ?? "The last read failed", when: page.at === null ? "" : `Last read ${agoWords(page.at, now)}` });
  const items = open.todos;
  const left = project.todos === null ? 0 : project.todos.count - items.length;
  const brainHead = open.brain.state === "ok" ? "From the brain" : "The brain";
  const brainEmpty = open.brain.state === "guest" ? "Not shown while guests are here" : open.brain.state === "off" ? "Not on the wall: it needs WALL_PROJECTS_BRAIN and PROJECTS_BRAIN" : open.brain.state === "failed" ? "Couldn\u2019t be searched just now" : open.brain.notes.length === 0 ? "Nothing in the brain mentions it yet" : "";
  const moving = 1 + (broken.length > 0 ? 1 : 0);
  return {
    by: also.by ?? "On the wall",
    name: project.name ?? "A private project",
    locked: project.private,
    last: project.lastAt !== null ? `Last commit ${agoWords(project.lastAt, now)}` : project.state === "reading" ? "Not read from GitHub yet" : "No commits yet",
    message: project.lastMessage ?? "",
    stats: [
      { value: project.days === null ? "\u2013" : String(project.days), label: project.days === 1 ? "day this month" : "days this month", warm: false },
      { value: project.monthCommits === null ? "\u2013" : project.monthCommits.toLocaleString("en-GB"), label: project.monthCommits === 1 ? "commit this month" : "commits this month", warm: false },
      { value: `${extra.week}${extra.weekMore ? "+" : ""}`, label: "this week", warm: false },
      { value: project.todos === null || project.todos.from === "none" ? "\u2013" : `${project.todos.count.toLocaleString("en-GB")}${project.todos.more ? "+" : ""}`, label: "open to-dos", warm: false },
      { value: tests.tone === "good" ? "Passing" : tests.tone === "bad" ? "Failing" : tests.tone === "busy" ? "Running" : "\u2013", label: tests.tone === "none" ? tests.words : "tests", warm: tests.tone === "bad" },
    ],
    days: daysView(extra.recent),
    daysLabel: known < extra.recent.length ? `Worked ${worked} of the last ${known} days read` : `Worked ${worked} of the last ${extra.recent.length} days`,
    next: project.next ?? (guest ? "Hidden while guests are here" : "No next step yet: type one in the hub app"),
    nextEmpty: project.next === null,
    broken,
    fine: tests.tone === "good" && project.tests !== null && project.tests.at !== null ? `The latest test run passed ${agoWords(project.tests.at, now)}` : tests.tone === "good" ? "The latest test run passed" : tests.words,
    commits: open.commits.slice(0, 5).map((commit) => ({ when: commitWhen(commit.at, now), message: commit.message ?? "(no message)" })),
    commitsEmpty: hide ? "Hidden while guests are here" : "No commits read yet",
    todosHead: todosHead(project.todos),
    todos: items.slice(0, 5),
    todosEmpty: items.length > 0 || project.todos === null || project.todos.count === 0 ? "" : hide ? "Hidden while guests are here" : "",
    todosMore: left + Math.max(0, items.length - 5) > 0 && items.length > 0 ? `and ${(left + Math.max(0, items.length - 5)).toLocaleString("en-GB")} more` : "",
    brainHead,
    notes: open.brain.notes.slice(0, r9Most.notes),
    brainEmpty,
    note: guest ? guestNote : projectNote,
    moving,
  };
}
