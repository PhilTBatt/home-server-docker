// @ts-check

import { agoWords, guestNote, noneWords, r9Most, readingWords, testsView, todosHead } from "./wall-projects.js";
import { wideOf, wrapped, wrappedNames } from "./wall-wrap.js";

/** @type {SlotPoint[]} */
export const slotPoints = [
  { x: 640, y: 122, side: "right", bottom: -13 },
  { x: 904, y: 168, side: "below" },
  { x: 376, y: 168, side: "below" },
  { x: 1090, y: 284, side: "below", from: 1022 },
  { x: 190, y: 284, side: "below", to: 258 },
  { x: 962, y: 420, side: "below", to: 1068 },
  { x: 318, y: 420, side: "below", from: 212 },
  { x: 1130, y: 530, side: "below" },
  { x: 150, y: 530, side: "below" },
  { x: 461, y: 394, side: "right" },
  { x: 834, y: 412, side: "left", top: 30 },
  { x: 243, y: 138, side: "right", bottom: -27 },
];
export const labelRoom = 224;
export const labelMostTall = 86;
const lineTall = 17;
const nameTall = 22;
const chipWide = 70;
export const jarvisPoint = { x: 640, y: 300 };
export const mostMoons = 8;
const staleMs = 75 * 60_000;
export const orbitNote = "Bright: worked on in the last 7 days. Size: days this month. Moons: open to-dos. A warm cracked ring: tests failing. Say show me and a project's name for its own page.";
const backWords = "Say show me my projects for all of them.";
export const projectNote = `Read from GitHub every 30 minutes, the brain searched for the project's name. ${backWords}`;
export const noBrainNote = `Read from GitHub every 30 minutes. ${backWords}`;
const dayWords = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short" });
const clockWords = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" });

/**
 * @typedef {import("./wall-projects.js").ProjectsPage} ProjectsPage
 * @typedef {import("./wall-projects.js").PageProject} PageProject
 * @typedef {import("./wall-projects.js").R9} R9
 * @typedef {{ x: number, y: number, side: "below" | "left" | "right", from?: number, to?: number, top?: number, bottom?: number }} SlotPoint
 * @typedef {{ text: string, warm: boolean }} LabelLine
 * @typedef {{ side: "below" | "left" | "right", left: number, top: number | null, bottom: number | null }} LabelSpot
 * @typedef {{ key: string, x: number, y: number, d: number, tone: "busy" | "month" | "quiet", tests: "good" | "bad" | "busy" | "none", moons: { x: number, y: number }[], broken: boolean, latest: boolean, name: string, nameLines: string[], small: boolean, locked: boolean, chip: boolean, lines: LabelLine[], wide: number, spot: LabelSpot, label: string, delay: number }} PlanetView
 * @typedef {{ by: string, planets: PlanetView[], count: string, busy: string, failing: string, problem: string, note: string, empty: boolean, emptyText: string, moving: number }} OrbitView
 * @typedef {{ value: string, label: string, warm: boolean }} StatView
 * @typedef {{ tone: "on" | "more" | "off" | "unknown", today: boolean }} DayView
 * @typedef {{ title: string, detail: string, when: string }} BrokenView
 * @typedef {{ by: string, name: string, locked: boolean, nameSize: number, last: string, message: string, stats: StatView[], days: DayView[], daysLabel: string, next: string, nextEmpty: boolean, broken: BrokenView[], calm: string, fine: string, commits: { when: string, message: string }[], commitsEmpty: string, todosHead: string, todos: string[], todosMore: string, todosEmpty: string, brainHead: string, notes: { path: string, text: string }[], brainEmpty: string, note: string, moving: number }} ProjectView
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
  if (extra.week === 0) return extra.recent.slice(-8).includes(null) ? "No commits seen in 7 days" : "No commits in 7 days";
  return `${extra.week}${extra.weekMore ? "+" : ""} commit${extra.week === 1 && !extra.weekMore ? "" : "s"} in 7 days`;
}

/**
 * @param {import("./wall-projects.js").R9Project} extra
 * @returns {boolean}
 */
function commitsRead(extra) {
  return extra.recent.some((day) => day !== null);
}

/**
 * @param {PageProject} project
 * @returns {boolean}
 */
function testsRead(project) {
  return project.actions !== null || project.tests !== null;
}

/**
 * @param {PageProject} project
 * @param {import("./wall-projects.js").R9Project} extra
 * @returns {boolean}
 */
function neverRead(project, extra) {
  return project.state !== "ok" && !commitsRead(extra) && project.lastAt === null && project.todos === null && !testsRead(project);
}

/**
 * @param {import("./wall-projects.js").ProjectTodos} todos
 * @returns {string}
 */
function moreMark(todos) {
  return todos.more && todos.from === "issues" ? "+" : "";
}

/**
 * @param {PageProject} project
 * @returns {string}
 */
export function todoCount(project) {
  if (project.todos === null) return "To-dos not read yet";
  if (project.todos.from === "none" || project.todos.count === 0) return "No open to-dos";
  return `${project.todos.count.toLocaleString("en-GB")}${moreMark(project.todos)} ${project.todos.count === 1 && moreMark(project.todos) === "" ? "to-do" : "to-dos"}`;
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
 * @param {PageProject} project
 * @param {import("./wall-projects.js").R9Project} extra
 * @param {{ nameLines: number, inWords: boolean }} name
 * @returns {LabelLine[]}
 */
function labelLines(project, extra, { nameLines, inWords }) {
  const tests = testsView(project).tone;
  const failing = tests === "bad";
  const own = inWords ? "Private \u00b7 " : "";
  if (neverRead(project, extra)) return [{ text: project.state === "failed" ? "Couldn\u2019t be read" : "Not read yet", warm: project.state === "failed" }];
  const week = { text: `${own}${commitsRead(extra) ? weekWords(extra) : inWords ? "commits not read" : "Commits not read yet"}`, warm: false };
  const missed = project.state === "failed" ? "Not all read just now" : project.state === "reading" ? "Not read yet" : "";
  if (missed !== "" && nameLines > 2) return [week, { text: failing ? "Not all read \u00b7 tests failing" : missed, warm: failing || project.state === "failed" }];
  const second = { text: `${todoCount(project)}${failing ? " \u00b7 tests failing" : tests === "good" ? " \u00b7 tests pass" : ""}`, warm: failing };
  return missed === "" ? [week, second] : [week, second, { text: missed, warm: project.state === "failed" }];
}

/**
 * @param {SlotPoint} point
 * @param {number} half
 * @param {number} wide
 * @returns {LabelSpot}
 */
function labelSpot(point, half, wide) {
  if (point.side !== "below") return { side: point.side, left: point.side === "right" ? half + 20 : -half - 20 - labelRoom, top: point.top ?? null, bottom: point.bottom === undefined ? null : -point.bottom };
  const middle = point.from !== undefined ? Math.max(point.x, point.from + wide / 2) : point.to !== undefined ? Math.min(point.x, point.to - wide / 2) : point.x;
  return { side: "below", left: Math.round(middle - point.x - labelRoom / 2), top: half + 16, bottom: null };
}

/**
 * @param {ProjectsPage} page
 * @param {PageProject[]} projects
 * @param {number} now
 * @returns {string}
 */
function problemWords(page, projects, now) {
  const read = page.at === null ? "" : `last read ${agoWords(page.at, now)}`;
  if (page.source.state !== "failed") return page.at !== null && now - Date.parse(page.at) > staleMs ? `L${read.slice(1)}` : "";
  const why = page.source.why ?? "GitHub couldn\u2019t be read";
  const missed = projects.filter((one) => one.state === "failed").length;
  if (missed > 0 && missed < projects.length) return `${missed} of ${projects.length} not all read: ${why}`;
  return `${why[0].toUpperCase()}${why.slice(1)}${read === "" ? "" : ` \u00b7 ${read}`}`;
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
  const guest = page.guest || also.guestNow === true;
  const newest = projects.reduce((best, one, i) => (one.lastAt !== null && (best === -1 || Date.parse(one.lastAt) > Date.parse(/** @type {string} */ (projects[best].lastAt))) ? i : best), -1);
  const names = projects.map((project) => project.name ?? "A private project");
  const shorts = wrappedNames(names, { px: 15, room: labelRoom, most: 3 });
  const planets = projects.map((project, i) => {
    const extra = r9.projects[i];
    const point = slotPoints[extra.slot];
    const tests = testsView(project).tone;
    const name = names[i];
    const locked = project.private && (guest || !neverRead(project, extra));
    const big = wideOf(name, 18) <= labelRoom;
    const chip = locked && project.name !== null && big && wideOf(name, 18) + chipWide <= labelRoom;
    const nameLines = big ? [name] : shorts[i];
    const lines = labelLines(project, extra, { nameLines: nameLines.length, inWords: locked && !chip && project.name !== null });
    const d = Math.round(30 + 1.5 * (project.days ?? 0));
    const wide = Math.min(labelRoom, Math.max(...nameLines.map((line) => wideOf(line, big ? 18 : 15) + (chip ? chipWide : 0)), ...lines.map((line) => wideOf(line.text, 15))));
    return {
      key: String(i),
      x: point.x,
      y: point.y,
      d,
      tone: activityOf(project, extra),
      tests,
      moons: moonsAround(d, Math.min(project.todos?.count ?? 0, mostMoons)),
      broken: tests === "bad" || project.state === "failed",
      latest: i === newest && extra.week > 0,
      name,
      nameLines,
      small: !big,
      locked,
      chip,
      lines,
      wide: Math.ceil(wide),
      spot: labelSpot(point, d / 2, wide),
      label: `${name}: ${lines.map((one) => one.text).join(", ")}`,
      delay: -i * 2.3,
    };
  });
  const busy = planets.filter((one) => one.tone === "busy").length;
  const unread = r9.projects.filter((one) => !commitsRead(one)).length;
  const failing = planets.filter((one) => one.tests === "bad").length;
  const tested = projects.filter(testsRead).length;
  const moving = 2 + planets.filter((one) => one.moons.length > 0).length + planets.filter((one) => one.tests === "bad").length + planets.filter((one) => one.latest).length;
  return {
    by: also.by ?? "On the wall",
    planets,
    count: plural(planets.length, "project"),
    busy: unread === planets.length ? "" : `${busy} busy in the last 7 days${unread === 0 ? "" : `, ${unread} not read`}`,
    failing: failing > 0 ? `${plural(failing, "project")} with tests failing` : tested === 0 ? "" : tested < planets.length ? `No tests failing in the ${tested} read` : "No tests failing",
    problem: problemWords(page, projects, now),
    note: guest ? guestNote : orbitNote,
    empty: planets.length === 0,
    emptyText: page.source.state === "reading" ? readingWords : noneWords,
    moving,
  };
}

/** @param {PlanetView} planet @returns {number} */
export function labelTall(planet) {
  return (planet.small ? planet.nameLines.length * lineTall : nameTall) + planet.lines.length * lineTall;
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

const rowsTall = 144;
const rowLine = 19;
const rowGap = 6;
const nameSizes = [34, 28, 24, 20];
const nameRoom = 1140;

const rowMostLines = 3;

/**
 * @param {string[]} rows
 * @param {number} room
 * @param {boolean} more
 * @returns {number}
 */
function rowsThatFit(rows, room, more) {
  let left = rowsTall + rowGap - (more ? rowLine + rowGap : 0);
  let fit = 0;
  for (const row of rows) {
    left -= Math.min(rowMostLines, wrapped(row, { px: 15, room, most: rowMostLines }).length) * rowLine + rowGap;
    if (left < 0) break;
    fit += 1;
  }
  return fit;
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
  const never = neverRead(project, extra);
  const worked = extra.recent.filter((day) => day !== null && day > 0).length;
  /** @type {BrokenView[]} */
  const broken = [];
  if (tests.tone === "bad") broken.push({ title: "Tests failing", detail: hide || open.run === null ? "The latest run on the main branch failed" : `The latest \u201c${open.run}\u201d run on the main branch failed`, when: project.tests?.at === null || project.tests === null ? "" : `Last run ${agoWords(project.tests.at, now)}` });
  const allFailed = page.projects.every((one) => one.state === "failed");
  if (project.state === "failed") broken.push({ title: never ? "Couldn\u2019t be read from GitHub" : "Couldn\u2019t all be read from GitHub", detail: never ? "Nothing about it has been read yet" : "What\u2019s here is what was read last", when: page.at === null || !allFailed || never ? "" : `Last read ${agoWords(page.at, now)}` });
  const name = project.name ?? "A private project";
  const commits = open.commits.slice(0, 5).map((commit) => ({ when: commitWhen(commit.at, now), message: commit.message ?? "(no message)" }));
  const allTodos = project.todos === null ? 0 : project.todos.count;
  const wholeTodos = rowsThatFit(open.todos, 442, false);
  const items = open.todos.slice(0, wholeTodos >= allTodos ? wholeTodos : rowsThatFit(open.todos, 442, true));
  const left = open.todos.length === 0 ? 0 : allTodos - items.length;
  const brainHead = open.brain.state === "ok" ? "From the brain" : "The brain";
  const brainEmpty = open.brain.state === "guest" ? "Not shown while guests are here" : open.brain.state === "off" ? "Not on the wall: it needs WALL_PROJECTS_BRAIN and PROJECTS_BRAIN" : open.brain.state === "failed" ? "Couldn\u2019t be searched just now" : open.brain.notes.length === 0 ? "Nothing in the brain mentions it yet" : "";
  const moving = 1 + (broken.length > 0 ? 1 : 0);
  return {
    by: also.by ?? "On the wall",
    name,
    nameSize: nameSizes.find((size) => wideOf(name, size) <= nameRoom) ?? 17,
    locked: project.private && (guest || !never),
    last: project.lastAt !== null ? `Last commit ${agoWords(project.lastAt, now)}` : known === 0 ? "Not read from GitHub yet" : "No commits yet",
    message: project.lastMessage ?? "",
    stats: [
      { value: project.days === null ? "\u2013" : String(project.days), label: project.days === 1 ? "day this month" : "days this month", warm: false },
      { value: project.monthCommits === null ? "\u2013" : project.monthCommits.toLocaleString("en-GB"), label: project.monthCommits === 1 ? "commit this month" : "commits this month", warm: false },
      { value: known === 0 ? "\u2013" : `${extra.week}${extra.weekMore ? "+" : ""}`, label: "in 7 days", warm: false },
      { value: project.todos === null || project.todos.from === "none" ? "\u2013" : `${project.todos.count.toLocaleString("en-GB")}${moreMark(project.todos)}`, label: "open to-dos", warm: false },
      { value: tests.tone === "good" ? "Passing" : tests.tone === "bad" ? "Failing" : tests.tone === "busy" ? "Running" : "\u2013", label: tests.tone === "none" ? tests.words : "tests", warm: tests.tone === "bad" },
    ],
    days: daysView(extra.recent),
    daysLabel: known === 0 ? "Days not read yet" : known < extra.recent.length ? `Worked ${worked} of the last ${known} days read` : `Worked ${worked} of the last ${extra.recent.length} days`,
    next: project.next ?? (guest ? "Hidden while guests are here" : "No next step yet: type one in the hub app"),
    nextEmpty: project.next === null,
    broken,
    calm: testsRead(project) ? "Nothing broken" : "Not known yet",
    fine: tests.tone === "good" && project.tests !== null && project.tests.at !== null ? `The latest test run passed ${agoWords(project.tests.at, now)}` : tests.tone === "good" ? "The latest test run passed" : tests.words,
    commits: commits.slice(0, rowsThatFit(commits.map((one) => one.message), 210, false)),
    commitsEmpty: hide ? "Hidden while guests are here" : known === 0 ? "No commits read yet" : "No commits yet",
    todosHead: todosHead(project.todos),
    todos: items,
    todosEmpty: items.length > 0 || project.todos === null || project.todos.count === 0 ? "" : hide ? "Hidden while guests are here" : "",
    todosMore: left > 0 && project.todos !== null ? `and ${left.toLocaleString("en-GB")}${moreMark(project.todos)} more` : "",
    brainHead,
    notes: open.brain.notes.slice(0, r9Most.notes),
    brainEmpty,
    note: guest ? guestNote : open.brain.state === "ok" ? projectNote : noBrainNote,
    moving,
  };
}
