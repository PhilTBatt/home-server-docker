// @ts-check

export const answerKeys = ["at", "nextState", "projects", "source"];
export const projectKeys = ["actions", "at", "commits", "defaultBranch", "lastCommit", "month", "name", "next", "owner", "private", "pushedAt", "source", "tests", "todos"];
export const commitKeys = ["at", "message", "sha"];
export const monthKeys = ["commits", "days", "month", "more"];
export const todosKeys = ["count", "from", "items", "more"];
export const todoKeys = ["number", "text"];
export const runKeys = ["conclusion", "name", "status", "updatedAt"];
export const nextKeys = ["at", "text"];
export const brainKeys = ["files", "more", "state", "stopped", "words"];
export const brainFileKeys = ["lines", "more", "path"];
export const brainLineKeys = ["line", "text"];
export const most = { projects: 12, part: 100, why: 200, commits: 30, message: 120, todos: 20, todo: 100, next: 200, count: 1_000_000_000, days: 31, monthCommits: 1_000_000, words: 3, word: 200, files: 8, lines: 3, line: 200, path: 200, ideaTitle: 80, idea: 4000 };
export const failingConclusions = ["failure", "timed_out", "startup_failure"];
const runStatuses = ["queued", "in_progress", "completed", "waiting", "requested", "pending", "other"];
const hidden = /[\u0000-\u001f\u007f-\u009f\u00a0\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;
const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" });
const dayWords = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short" });
export const stripDays = 28;
const clockWords = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/**
 * @typedef {{ state: "ok" | "reading" | "failed" | "off", why: string | null }} Source
 * @typedef {{ sha: string, at: string, message: string }} Commit
 * @typedef {{ month: string, days: number, commits: number, more: boolean }} Month
 * @typedef {{ text: string, number: number | null }} Todo
 * @typedef {{ from: "file" | "issues" | "none", count: number, more: boolean, items: Todo[] }} Todos
 * @typedef {{ name: string, status: string, conclusion: string | null, updatedAt: string | null }} Run
 * @typedef {{ text: string, at: string }} Next
 * @typedef {{ owner: string, name: string, source: Source, at: string | null, private: boolean | null, pushedAt: string | null, defaultBranch: string, lastCommit: Commit | null, commits: Commit[], month: Month | null, todos: Todos | null, actions: boolean | null, tests: Run | null, next: Next | null }} Project
 * @typedef {{ source: Source, at: string | null, nextState: "ok" | "failed", projects: Project[] }} Answer
 * @typedef {{ line: number, text: string }} BrainLine
 * @typedef {{ path: string, lines: BrainLine[], more: boolean }} BrainFile
 * @typedef {{ state: "ok", words: string[], files: BrainFile[], more: boolean, stopped: boolean }} BrainFind
 * @typedef {{ tone: "good" | "bad" | "busy" | "none", words: string }} TestsView
 * @typedef {{ key: string, name: string, owner: string, locked: boolean, last: string, message: string, days: string, tests: TestsView, next: string, nextEmpty: boolean, stale: string }} CardView
 * @typedef {{ day: string, commits: { sha: string, time: string, message: string }[] }} TimelineDay
 */

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {Record<string, unknown>} value
 * @param {string[]} keys
 */
function hasKeys(value, keys) {
  const own = Object.keys(value).sort();
  return own.length === keys.length && own.every((key, index) => key === keys[index]);
}

/**
 * @param {unknown} value
 * @param {number} longest
 * @param {boolean} [empty]
 * @returns {value is string}
 */
function isText(value, longest, empty = false) {
  return typeof value === "string" && (empty || value.length > 0) && [...value].length <= longest && !hidden.test(value);
}

/**
 * @param {unknown} value
 * @returns {value is string}
 */
function isTime(value) {
  return typeof value === "string" && value.length <= 40 && Number.isFinite(Date.parse(value));
}

/**
 * @param {unknown} value
 * @param {number} largest
 * @returns {value is number}
 */
function isCount(value, largest) {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= largest;
}

/**
 * @param {unknown} value
 * @returns {value is Source}
 */
function isSource(value) {
  return isObject(value) && hasKeys(value, ["state", "why"]) && (value.state === "ok" || value.state === "reading" || value.state === "failed" || value.state === "off") && (value.why === null || isText(value.why, most.why));
}

/**
 * @param {unknown} value
 * @returns {value is Commit}
 */
function isCommit(value) {
  return isObject(value) && hasKeys(value, commitKeys) && typeof value.sha === "string" && /^[0-9a-f]{7,40}$/.test(value.sha) && isTime(value.at) && isText(value.message, most.message, true);
}

/**
 * @param {unknown} value
 * @returns {value is Month}
 */
function isMonth(value) {
  return isObject(value) && hasKeys(value, monthKeys) && typeof value.month === "string" && /^\d{4}-\d{2}$/.test(value.month) && isCount(value.days, most.days) && isCount(value.commits, most.monthCommits) && typeof value.more === "boolean";
}

/**
 * @param {unknown} value
 * @returns {value is Todos}
 */
function isTodos(value) {
  if (!isObject(value) || !hasKeys(value, todosKeys)) return false;
  if (value.from !== "file" && value.from !== "issues" && value.from !== "none") return false;
  if (!isCount(value.count, most.count) || typeof value.more !== "boolean" || !Array.isArray(value.items) || value.items.length > most.todos) return false;
  return value.items.every((item) => isObject(item) && hasKeys(item, todoKeys) && isText(item.text, most.todo) && (item.number === null || isCount(item.number, most.count)));
}

/**
 * @param {unknown} value
 * @returns {value is Run}
 */
function isRun(value) {
  return isObject(value) && hasKeys(value, runKeys) && isText(value.name, most.part, true) && typeof value.status === "string" && runStatuses.includes(value.status) && (value.conclusion === null || isText(value.conclusion, 40)) && (value.updatedAt === null || isTime(value.updatedAt));
}

/**
 * @param {unknown} value
 * @returns {value is Next}
 */
function isNext(value) {
  return isObject(value) && hasKeys(value, nextKeys) && isText(value.text, most.next) && isTime(value.at);
}

/**
 * @param {unknown} value
 * @returns {value is Project}
 */
export function isProject(value) {
  if (!isObject(value) || !hasKeys(value, projectKeys)) return false;
  if (!isText(value.owner, most.part) || !isText(value.name, most.part) || !isSource(value.source) || !(value.at === null || isTime(value.at))) return false;
  if (!(value.private === null || typeof value.private === "boolean") || !(value.pushedAt === null || isTime(value.pushedAt)) || !isText(value.defaultBranch, 255, true)) return false;
  if (!(value.lastCommit === null || isCommit(value.lastCommit)) || !Array.isArray(value.commits) || value.commits.length > most.commits || !value.commits.every(isCommit)) return false;
  if (!(value.month === null || isMonth(value.month)) || !(value.todos === null || isTodos(value.todos))) return false;
  return (value.actions === null || typeof value.actions === "boolean") && (value.tests === null || isRun(value.tests)) && (value.next === null || isNext(value.next));
}

/**
 * @param {unknown} value
 * @returns {Answer | null}
 */
export function answerFrom(value) {
  if (!isObject(value) || !hasKeys(value, answerKeys) || !isSource(value.source) || !(value.at === null || isTime(value.at))) return null;
  if ((value.nextState !== "ok" && value.nextState !== "failed") || !Array.isArray(value.projects) || value.projects.length > most.projects || !value.projects.every(isProject)) return null;
  return /** @type {Answer} */ (value);
}

/**
 * @param {unknown} value
 * @returns {Project | null}
 */
export function projectFrom(value) {
  return isProject(value) ? value : null;
}

/**
 * @param {unknown} value
 * @returns {BrainFind | null}
 */
export function brainFrom(value) {
  if (!isObject(value) || !hasKeys(value, brainKeys) || value.state !== "ok" || typeof value.more !== "boolean" || typeof value.stopped !== "boolean") return null;
  if (!Array.isArray(value.words) || value.words.length > most.words || !value.words.every((word) => isText(word, most.word))) return null;
  if (!Array.isArray(value.files) || value.files.length > most.files) return null;
  const good = value.files.every((file) => isObject(file) && hasKeys(file, brainFileKeys) && isText(file.path, most.path) && typeof file.more === "boolean" && Array.isArray(file.lines) && file.lines.length <= most.lines && file.lines.every((line) => isObject(line) && hasKeys(line, brainLineKeys) && isCount(line.line, most.count) && isText(line.text, most.line)));
  return good ? /** @type {BrainFind} */ (value) : null;
}

/**
 * @param {unknown} value
 * @returns {Next | null | undefined}
 */
export function savedNextFrom(value) {
  if (!isObject(value) || !hasKeys(value, ["next"])) return undefined;
  if (value.next === null) return null;
  return isNext(value.next) ? value.next : undefined;
}

/**
 * @param {Project} project
 * @returns {string}
 */
export function projectKey(project) {
  return `${project.owner}/${project.name}`.toLowerCase();
}

/**
 * @param {string} at
 * @param {number} now
 * @returns {string}
 */
export function agoText(at, now) {
  const minutes = Math.floor((now - Date.parse(at)) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.floor(hours / 24);
  if (days < 14) return `${days} day${days === 1 ? "" : "s"} ago`;
  const weeks = Math.floor(days / 7);
  if (days < 60) return `${weeks} weeks ago`;
  return `${Math.floor(days / 30)} months ago`;
}

/**
 * @param {Run | null} run
 * @param {boolean | null} actions
 * @returns {TestsView}
 */
export function testsView(run, actions) {
  if (actions === false) return { tone: "none", words: "No GitHub Actions" };
  if (run === null) return { tone: "none", words: actions === null ? "Tests not read yet" : "No test runs yet" };
  if (run.status !== "completed") return run.status === "other" ? { tone: "none", words: "Tests: unclear" } : { tone: "busy", words: "Tests running" };
  if (run.conclusion === "success") return { tone: "good", words: "Tests passing" };
  if (run.conclusion !== null && failingConclusions.includes(run.conclusion)) return { tone: "bad", words: "Tests failing" };
  return { tone: "none", words: "Tests: unclear" };
}

/**
 * @param {Todos | null} todos
 * @returns {string}
 */
export function todosText(todos) {
  if (todos === null) return "To-dos not read yet";
  if (todos.from === "none" || todos.count === 0) return "No open to-dos";
  const where = todos.from === "file" ? "in TODO.md" : "open issues";
  return todos.from === "file" ? `${todos.count}${todos.more ? "+" : ""} to-do${todos.count === 1 ? "" : "s"} ${where}` : `${todos.count}${todos.more ? "+" : ""} ${todos.count === 1 ? "open issue" : where}`;
}

/**
 * @param {Project} project
 * @param {number} now
 * @param {boolean} [guests]
 * @returns {CardView}
 */
export function cardView(project, now, guests = false) {
  const days = project.month === null ? "Days not read yet" : `${project.month.days} day${project.month.days === 1 ? "" : "s"} this month`;
  return {
    key: projectKey(project),
    name: project.name,
    owner: project.owner,
    locked: project.private !== false,
    last: project.lastCommit !== null ? `Last worked ${agoText(project.lastCommit.at, now)}` : project.source.state === "reading" ? "Not read from GitHub yet" : "No commits yet",
    message: project.lastCommit?.message ?? "",
    days,
    tests: testsView(project.tests, project.actions),
    next: project.next?.text ?? (guests ? "Next step hidden while guests are here" : "No next step yet: tap to add one"),
    nextEmpty: project.next === null,
    stale: project.source.state !== "failed" ? "" : (project.source.why ?? "Couldn't be read just now"),
  };
}

/**
 * @param {Commit[]} commits
 * @param {number} now
 * @returns {TimelineDay[]}
 */
export function timeline(commits, now) {
  const today = dayKey.format(new Date(now));
  const yesterday = new Date(Date.parse(`${today}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  /** @type {TimelineDay[]} */
  const days = [];
  /** @type {string | null} */
  let current = null;
  const sorted = [...commits].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  for (const commit of sorted) {
    const at = new Date(commit.at);
    const key = dayKey.format(at);
    if (key !== current) {
      current = key;
      days.push({ day: key === today ? "Today" : key === yesterday ? "Yesterday" : dayWords.format(at), commits: [] });
    }
    days[days.length - 1].commits.push({ sha: commit.sha.slice(0, 7), time: clockWords.format(at), message: commit.message === "" ? "(no message)" : commit.message });
  }
  return days;
}

/**
 * @param {Todo} todo
 * @returns {string}
 */
export function todoLine(todo) {
  return todo.number === null ? todo.text : `#${todo.number} ${todo.text}`;
}

/**
 * @param {Project} project
 * @param {string} title
 * @param {string} text
 * @returns {{ title: string, text: string } | null}
 */
export function ideaNote(project, title, text) {
  const body = text.trim();
  if (body === "" || [...body].length > most.idea) return null;
  const heading = title.trim() === "" ? `Idea for ${project.name}` : title.trim();
  const cut = [...heading].slice(0, most.ideaTitle).join("");
  return { title: cut, text: `Project: ${project.owner}/${project.name}\n\n${body}\n` };
}

/**
 * @param {string} text
 * @returns {string | null | undefined}
 */
export function nextToSend(text) {
  const tidy = text.replace(/\s+/g, " ").trim();
  if (tidy === "") return null;
  return [...tidy].length > most.next ? undefined : tidy;
}

/**
 * @param {Commit[]} commits
 * @param {number} now
 * @returns {("on" | "off" | "unknown")[]}
 */
export function activityStrip(commits, now) {
  const noon = Date.parse(`${dayKey.format(new Date(now))}T12:00:00Z`);
  const days = [];
  for (let back = stripDays - 1; back >= 0; back--) days.push(new Date(noon - back * 86_400_000).toISOString().slice(0, 10));
  const worked = new Set(commits.map((commit) => dayKey.format(new Date(commit.at))));
  const oldest = commits.reduce((low, commit) => {
    const key = dayKey.format(new Date(commit.at));
    return low === "" || key < low ? key : low;
  }, "");
  const full = commits.length >= most.commits;
  return days.map((day) => (full && day < oldest ? "unknown" : worked.has(day) ? "on" : "off"));
}

/**
 * @param {Project} project
 * @param {number} now
 * @returns {string}
 */
export function stripLabel(project, now) {
  const strip = activityStrip(project.commits, now);
  const known = strip.filter((day) => day !== "unknown").length;
  const on = strip.filter((day) => day === "on").length;
  return known < strip.length ? `Commits on ${on} of the last ${known} days read` : `Commits on ${on} of the last ${strip.length} days`;
}

/**
 * @param {Project} project
 * @returns {{ value: string, label: string, tone: "good" | "bad" | "busy" | "none" }[]}
 */
export function cardCounts(project) {
  const tests = testsView(project.tests, project.actions);
  const todos = project.todos === null || project.todos.from === "none" ? "\u2013" : `${project.todos.count}${project.todos.more ? "+" : ""}`;
  return [
    { value: project.month === null ? "\u2013" : String(project.month.days), label: project.month?.days === 1 ? "day this month" : "days this month", tone: "none" },
    { value: todos, label: project.todos?.from === "issues" ? "open issues" : "open to-dos", tone: "none" },
    { value: tests.tone === "good" ? "Passing" : tests.tone === "bad" ? "Failing" : tests.tone === "busy" ? "Running" : "\u2013", label: tests.tone === "none" ? tests.words : "tests", tone: tests.tone },
  ];
}

/**
 * @param {Project[]} projects
 * @param {number} now
 * @returns {string}
 */
export function projectsSummary(projects, now) {
  if (projects.length === 0) return "";
  const latest = projects.reduce((best, one) => (one.lastCommit !== null && (best === null || Date.parse(one.lastCommit.at) > Date.parse(best)) ? one.lastCommit.at : best), /** @type {string | null} */ (null));
  const busy = projects.filter((one) => one.commits.some((commit) => now - Date.parse(commit.at) < 7 * 86_400_000)).length;
  const head = `${projects.length} project${projects.length === 1 ? "" : "s"} \u00b7 ${busy} busy this week`;
  return latest === null ? head : `${head} \u00b7 last commit ${agoText(latest, now)}`;
}

/**
 * @param {Project | null} project
 * @returns {string}
 */
export function wallBody(project) {
  return JSON.stringify(project === null ? { page: "projects", by: "wand" } : { page: "projects", project: `${project.owner}/${project.name}`, by: "wand" });
}
