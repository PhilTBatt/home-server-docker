// @ts-check

export const pageKeys = ["at", "guest", "kind", "projects", "source"];
export const sourceKeys = ["state", "why"];
export const projectKeys = ["actions", "days", "lastAt", "lastMessage", "monthCommits", "name", "next", "private", "state", "tests", "todos"];
export const todoKeys = ["count", "from", "items", "more"];
export const testKeys = ["at", "state"];
export const todoSources = ["file", "issues", "none"];
export const testStates = ["passing", "failing", "running", "other"];
export const most = { projects: 12, name: 100, message: 80, why: 200, todos: 3, todo: 100, next: 200, count: 1_000_000_000, days: 31, commits: 1_000_000 };
export const r9Keys = ["open", "projects"];
export const r9ProjectKeys = ["recent", "slot", "week", "weekMore"];
export const r9OpenKeys = ["brain", "commits", "index", "run", "todos"];
export const r9Most = { slots: 12, week: 30, recentDays: 28, commits: 10, message: 80, todos: 8, todo: 100, run: 60, notes: 2, note: 140, path: 80 };
export const brainStates = ["off", "guest", "ok", "failed"];
export const projectsNote = "Each project's last commit, the days with a commit this month, its open to-dos (its TODO.md, or else its open GitHub issues) and its tests when it runs GitHub Actions, read from GitHub every 30 minutes. The next step is the one you typed in the hub app.";
export const sourceStates = ["ok", "reading", "failed", "off"];
export const projectStates = ["ok", "reading", "failed"];
export const fewCards = 6;
export const readingWords = "Reading your projects from GitHub for the first time";
export const noneWords = "No projects to show: give PROJECTS_GITHUB_TOKEN some repos, or list them in PROJECTS in api/.env";
export const guestNote = "Guest mode: private projects show counts only, and next steps stay hidden.";
const hidden = /[\u0000-\u001f\u007f-\u009f\u00a0\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;
const dateWords = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short" });

/**
 * @typedef {{ state: "ok" | "reading" | "failed" | "off", why: string | null }} ProjectsSource
 * @typedef {{ from: "file" | "issues" | "none", count: number, more: boolean, items: string[] }} ProjectTodos
 * @typedef {{ state: "passing" | "failing" | "running" | "other", at: string | null }} ProjectTests
 * @typedef {{ name: string | null, private: boolean, state: "ok" | "reading" | "failed", lastAt: string | null, lastMessage: string | null, days: number | null, monthCommits: number | null, todos: ProjectTodos | null, actions: boolean | null, tests: ProjectTests | null, next: string | null }} PageProject
 * @typedef {{ slot: number, week: number, weekMore: boolean, recent: (number | null)[] }} R9Project
 * @typedef {{ state: "off" | "guest" | "ok" | "failed", notes: { path: string, text: string }[] }} R9Brain
 * @typedef {{ index: number, commits: { at: string, message: string | null }[], todos: string[], run: string | null, brain: R9Brain }} R9Open
 * @typedef {{ projects: R9Project[], open: R9Open | null }} R9
 * @typedef {{ kind: "projects", source: ProjectsSource, at: string | null, guest: boolean, projects: PageProject[], r9?: R9 }} ProjectsPage
 * @typedef {{ tone: "good" | "bad" | "busy" | "none", words: string }} TestsView
 * @typedef {{ name: string, locked: boolean, last: string, message: string, days: string, daysLabel: string, commits: string, tests: TestsView, todosHead: string, todos: string[], todosMore: string, next: string, nextEmpty: boolean, stale: boolean }} CardView
 * @typedef {{ cards: CardView[], wide: boolean, many: boolean, problem: string, note: string, empty: boolean, emptyText: string }} ProjectsView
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
 * @returns {boolean}
 */
function hasKeys(value, keys) {
  const got = Object.keys(value).sort();
  return got.length === keys.length && got.every((key, i) => key === keys[i]);
}

/**
 * @param {unknown} value
 * @param {number} high
 * @returns {value is number}
 */
function isCount(value, high) {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= high;
}

/**
 * @param {unknown} value
 * @param {number} high
 * @returns {value is string}
 */
function isWords(value, high) {
  return typeof value === "string" && value.length > 0 && [...value].length <= high && value.trim() === value && !hidden.test(value);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isInstant(value) {
  return typeof value === "string" && value.length <= 40 && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/.test(value) && Number.isFinite(Date.parse(value));
}

/**
 * @param {unknown} value
 * @param {boolean} guest
 * @returns {boolean}
 */
function isTodos(value, guest) {
  if (value === null) return true;
  if (!isObject(value) || !hasKeys(value, todoKeys) || typeof value.from !== "string" || !todoSources.includes(value.from) || !isCount(value.count, most.count) || typeof value.more !== "boolean" || !Array.isArray(value.items)) return false;
  const items = value.items;
  return items.length <= most.todos && items.length <= value.count && items.every((item) => isWords(item, most.todo)) && !(value.from === "none" && value.count !== 0);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isTests(value) {
  return value === null || (isObject(value) && hasKeys(value, testKeys) && typeof value.state === "string" && testStates.includes(value.state) && (value.at === null || isInstant(value.at)));
}

/**
 * @param {unknown} value
 * @param {boolean} guest
 * @returns {boolean}
 */
function isProject(value, guest) {
  if (!isObject(value) || !hasKeys(value, projectKeys)) return false;
  if (!(value.name === null || isWords(value.name, most.name)) || typeof value.private !== "boolean" || !projectStates.includes(String(value.state))) return false;
  if (!(value.lastAt === null || isInstant(value.lastAt)) || !(value.lastMessage === null || isWords(value.lastMessage, most.message))) return false;
  if (!(value.days === null || isCount(value.days, most.days)) || !(value.monthCommits === null || isCount(value.monthCommits, most.commits))) return false;
  if (!isTodos(value.todos, guest) || !(value.actions === null || typeof value.actions === "boolean") || !isTests(value.tests) || !(value.next === null || isWords(value.next, most.next))) return false;
  if (guest && (value.next !== null || (value.private && (value.name !== null || value.lastMessage !== null || (isObject(value.todos) && Array.isArray(value.todos.items) && value.todos.items.length > 0))))) return false;
  return true;
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isR9Project(value) {
  return isObject(value) && hasKeys(value, r9ProjectKeys) && isCount(value.slot, r9Most.slots - 1) && isCount(value.week, r9Most.week) && typeof value.weekMore === "boolean" && Array.isArray(value.recent) && value.recent.length === r9Most.recentDays && value.recent.every((day) => day === null || isCount(day, r9Most.week));
}

/**
 * @param {unknown} value
 * @param {PageProject[]} projects
 * @param {boolean} guest
 * @returns {boolean}
 */
function isR9Open(value, projects, guest) {
  if (value === null) return true;
  if (!isObject(value) || !hasKeys(value, r9OpenKeys) || !isCount(value.index, projects.length - 1) || projects.length === 0) return false;
  if (!Array.isArray(value.commits) || value.commits.length > r9Most.commits || !value.commits.every((one) => isObject(one) && hasKeys(one, ["at", "message"]) && isInstant(one.at) && (one.message === null || isWords(one.message, r9Most.message)))) return false;
  if (!Array.isArray(value.todos) || value.todos.length > r9Most.todos || !value.todos.every((one) => isWords(one, r9Most.todo)) || !(value.run === null || isWords(value.run, r9Most.run))) return false;
  const brain = value.brain;
  if (!isObject(brain) || !hasKeys(brain, ["notes", "state"]) || typeof brain.state !== "string" || !brainStates.includes(brain.state) || !Array.isArray(brain.notes) || brain.notes.length > r9Most.notes) return false;
  if (!brain.notes.every((one) => isObject(one) && hasKeys(one, ["path", "text"]) && isWords(one.path, r9Most.path) && isWords(one.text, r9Most.note)) || (brain.state !== "ok" && brain.notes.length > 0)) return false;
  if (guest && (brain.state !== "guest" || (projects[value.index].private && (value.commits.length > 0 || value.todos.length > 0 || value.run !== null)))) return false;
  return true;
}

/**
 * @param {unknown} value
 * @param {PageProject[]} projects
 * @param {boolean} guest
 * @returns {boolean}
 */
function isR9(value, projects, guest) {
  if (!isObject(value) || !hasKeys(value, r9Keys) || !Array.isArray(value.projects) || value.projects.length !== projects.length || !value.projects.every(isR9Project)) return false;
  const slots = value.projects.map((one) => one.slot);
  return new Set(slots).size === slots.length && isR9Open(value.open, projects, guest);
}

/**
 * @param {unknown} value
 * @returns {value is ProjectsPage}
 */
export function isProjectsPage(value) {
  if (!isObject(value) || !(hasKeys(value, pageKeys) || hasKeys(value, [...pageKeys, "r9"].sort())) || value.kind !== "projects" || typeof value.guest !== "boolean" || !(value.at === null || isInstant(value.at))) return false;
  const source = value.source;
  if (!isObject(source) || !hasKeys(source, sourceKeys) || !sourceStates.includes(String(source.state)) || !(source.why === null || isWords(source.why, most.why))) return false;
  const guest = value.guest;
  if (!Array.isArray(value.projects) || value.projects.length > most.projects || !value.projects.every((project) => isProject(project, guest))) return false;
  return !("r9" in value) || isR9(value.r9, /** @type {PageProject[]} */ (value.projects), guest);
}

/**
 * @param {string | null} iso
 * @param {number} now
 * @returns {string}
 */
export function agoWords(iso, now) {
  if (iso === null) return "No commits yet";
  const minutes = Math.floor((now - Date.parse(iso)) / 60_000);
  if (minutes < 2) return "just now";
  if (minutes < 60) return `${minutes} minutes ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours === 1 ? "an hour ago" : `${hours} hours ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "yesterday";
  if (days < 14) return `${days} days ago`;
  return `on ${dateWords.format(new Date(iso))}`;
}

/**
 * @param {PageProject} project
 * @returns {TestsView}
 */
export function testsView(project) {
  if (project.actions === false) return { tone: "none", words: "No GitHub Actions" };
  if (project.tests === null) return { tone: "none", words: project.actions === null ? "Tests not read yet" : "No runs yet" };
  if (project.tests.state === "passing") return { tone: "good", words: "Tests passing" };
  if (project.tests.state === "failing") return { tone: "bad", words: "Tests failing" };
  if (project.tests.state === "running") return { tone: "busy", words: "Tests running" };
  return { tone: "none", words: "Last run didn\u2019t finish" };
}

/**
 * @param {ProjectTodos | null} todos
 * @returns {string}
 */
export function todosHead(todos) {
  if (todos === null) return "To-dos not read yet";
  if (todos.from === "none") return "No TODO.md or issues";
  const where = todos.from === "file" ? "in TODO.md" : todos.count === 1 ? "open issue" : "open issues";
  if (todos.count === 0) return todos.from === "file" ? "Nothing open in TODO.md" : "No open issues";
  const shown = `${todos.count.toLocaleString("en-GB")}${todos.more && todos.from === "issues" ? "+" : ""}`;
  return todos.from === "file" ? `${shown} open ${where}` : `${shown} ${where}`;
}

/**
 * @param {ProjectsPage} page
 * @param {number} now
 * @param {{ guestNow?: boolean }} [also]
 * @returns {ProjectsView}
 */
export function projectsView(page, now, also = {}) {
  const guest = page.guest || also.guestNow === true;
  const cards = page.projects.map((one) => {
    const hide = guest && one.private;
    const project = guest ? { ...one, name: hide ? null : one.name, lastMessage: hide ? null : one.lastMessage, todos: hide && one.todos !== null ? { ...one.todos, items: [] } : one.todos, next: null } : one;
    const shownTodos = project.todos?.items ?? [];
    const left = project.todos === null ? 0 : project.todos.count - shownTodos.length;
    return {
      name: project.name ?? "A private project",
      locked: project.private,
      last: project.lastAt !== null ? `Last commit ${agoWords(project.lastAt, now)}` : project.state === "reading" ? "Not read from GitHub yet" : "No commits yet",
      message: project.lastMessage ?? "",
      days: project.days === null ? "\u2013" : `${project.days}`,
      daysLabel: project.days === 1 ? "day this month" : "days this month",
      commits: project.monthCommits === null ? "" : `${project.monthCommits.toLocaleString("en-GB")} commit${project.monthCommits === 1 ? "" : "s"}`,
      tests: testsView(project),
      todosHead: todosHead(project.todos),
      todos: shownTodos,
      todosMore: left > 0 && shownTodos.length > 0 ? `and ${left.toLocaleString("en-GB")} more` : "",
      next: project.next ?? (guest ? "" : "No next step yet: type one in the hub app"),
      nextEmpty: project.next === null,
      stale: project.state === "failed",
    };
  });
  const problem = page.source.state === "failed" ? `${page.source.why ?? "GitHub couldn\u2019t be read"}${page.at === null ? "" : ` \u00b7 last read ${agoWords(page.at, now)}`}` : "";
  return { cards, wide: cards.length <= 3, many: cards.length > fewCards, problem, note: guest ? guestNote : projectsNote, empty: cards.length === 0, emptyText: page.source.state === "reading" ? readingWords : noneWords };
}
