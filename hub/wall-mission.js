// @ts-check

export const missionNeedKinds = ["pull-failed", "lab-try-failed", "patch-not-applied", "invisible", "suite-failed", "host-test-failed", "page-errors", "patch-to-review", "loose-files", "task-failed", "night-refused", "tasks-waiting"];
export const missionTaskResults = ["patch", "patch-commits", "no-commit", "timed-out", "claude-failed", "no-base", "too-long", "clone-failed"];
export const mostNeedsShown = 6;
export const mostSuitesShown = 8;
export const mostTasksShown = 6;
export const mostTriesShown = 5;

/**
 * @typedef {{ from: string, to: string, tries: number, patchesTested: number, patchesApplied: number, suites: number, suitesPassed: number, nights: number, tasks: number, patchesMade: number, needsYou: number }} MissionSlept
 * @typedef {{ id: string, startedAt: string, ok: boolean, base: string, head: string, stoppedAt: string | null, patches: number, applied: number, suites: { name: string, ok: boolean, pass: number, tests: number }[], pages: { ran: boolean, pages: number, errors: number } }} MissionTry
 * @typedef {{ night: string, result: "ran" | "refused", tasks: { task: string, result: string }[], waiting: number }} MissionNight
 * @typedef {{ kind: "mission", guest: boolean, source: { state: "ok" | "empty" | "failed", why: string | null }, pulled: { at: string, ok: boolean } | null, slept: MissionSlept, needsYou: { kind: string, words: string }[], moreNeeds: number, latest: MissionTry | null, tries: { id: string, startedAt: string, ok: boolean, patches: number }[], night: MissionNight | null, at: string }} MissionPage
 * @typedef {{ label: string, value: string, sub: string, tone: string }} MissionTile
 * @typedef {{ name: string, value: string, tone: string }} MissionChip
 * @typedef {{ title: string, line: string, chips: MissionChip[], tone: string }} MissionCard
 * @typedef {{ empty: string, emptySub: string, window: string, tiles: MissionTile[], needs: { tone: string, words: string }[], more: string, calm: string, latest: MissionCard | null, night: MissionCard | null, note: string }} MissionShown
 */

const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const dayAndClock = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const shortDay = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" });
const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" });
const plainText = /^[\x20-\x7e]{1,160}$/;

const needTones = /** @type {Record<string, string>} */ ({
  "pull-failed": "warn",
  "lab-try-failed": "bad",
  "patch-not-applied": "bad",
  invisible: "bad",
  "suite-failed": "bad",
  "host-test-failed": "bad",
  "page-errors": "warn",
  "patch-to-review": "review",
  "loose-files": "warn",
  "task-failed": "warn",
  "night-refused": "bad",
  "tasks-waiting": "calm",
});

const taskWords = /** @type {Record<string, [string, string]>} */ ({
  patch: ["patch made", "ok"],
  "patch-commits": ["patch made", "ok"],
  "no-commit": ["no commit", "warn"],
  "timed-out": ["out of time", "warn"],
  "claude-failed": ["stopped", "bad"],
  "no-base": ["no base", "bad"],
  "too-long": ["task too long", "bad"],
  "clone-failed": ["copy failed", "bad"],
});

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
  const own = Object.keys(value);
  return own.length === keys.length && keys.every((key) => own.includes(key));
}

/**
 * @param {unknown} value
 * @returns {value is number}
 */
function isCount(value) {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 1_000_000;
}

/**
 * @param {unknown} value
 * @returns {value is string}
 */
function isInstant(value) {
  return typeof value === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value) && Number.isFinite(Date.parse(value));
}

/**
 * @param {unknown} value
 * @param {RegExp} pattern
 * @returns {value is string}
 */
function isMatch(value, pattern) {
  return typeof value === "string" && pattern.test(value);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isSlept(value) {
  const keys = ["from", "to", "tries", "patchesTested", "patchesApplied", "suites", "suitesPassed", "nights", "tasks", "patchesMade", "needsYou"];
  if (!isObject(value) || !hasKeys(value, keys) || !isInstant(value.from) || !isInstant(value.to)) return false;
  return keys.slice(2).every((key) => isCount(value[key])) && Number(value.patchesApplied) <= Number(value.patchesTested) && Number(value.suitesPassed) <= Number(value.suites);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isTry(value) {
  if (!isObject(value) || !hasKeys(value, ["id", "startedAt", "ok", "base", "head", "stoppedAt", "patches", "applied", "suites", "pages"])) return false;
  if (!isMatch(value.id, /^\d{8}T\d{6}Z$/) || !isInstant(value.startedAt) || typeof value.ok !== "boolean" || !isMatch(value.base, /^[0-9a-f]{7}$/) || !isMatch(value.head, /^[0-9a-f]{7}$/)) return false;
  if (value.stoppedAt !== null && !isMatch(value.stoppedAt, /^\d{1,4}[a-z0-9-]*\.patch$/)) return false;
  if (!isCount(value.patches) || !isCount(value.applied) || value.applied > value.patches) return false;
  if (!Array.isArray(value.suites) || value.suites.length > mostSuitesShown) return false;
  if (!value.suites.every((suite) => isObject(suite) && hasKeys(suite, ["name", "ok", "pass", "tests"]) && isMatch(suite.name, /^[a-z0-9-]{1,40}$/) && typeof suite.ok === "boolean" && isCount(suite.pass) && isCount(suite.tests))) return false;
  const pages = value.pages;
  return isObject(pages) && hasKeys(pages, ["ran", "pages", "errors"]) && typeof pages.ran === "boolean" && isCount(pages.pages) && isCount(pages.errors);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isNight(value) {
  if (!isObject(value) || !hasKeys(value, ["night", "result", "tasks", "waiting"])) return false;
  if (!isMatch(value.night, /^\d{4}-\d\d-\d\d$/) || (value.result !== "ran" && value.result !== "refused") || !isCount(value.waiting)) return false;
  return Array.isArray(value.tasks) && value.tasks.length <= mostTasksShown && value.tasks.every((task) => isObject(task) && hasKeys(task, ["task", "result"]) && isMatch(task.task, /^\d{1,4}$/) && typeof task.result === "string" && missionTaskResults.includes(task.result));
}

/**
 * @param {unknown} value
 * @returns {value is MissionPage}
 */
export function isMissionPage(value) {
  if (!isObject(value) || value.kind !== "mission" || !hasKeys(value, ["kind", "guest", "source", "pulled", "slept", "needsYou", "moreNeeds", "latest", "tries", "night", "at"])) return false;
  const { guest, source, pulled, slept, needsYou, moreNeeds, latest, tries, night, at } = value;
  if (typeof guest !== "boolean" || !isInstant(at) || !isSlept(slept) || !isCount(moreNeeds)) return false;
  if (!isObject(source) || !hasKeys(source, ["state", "why"]) || !["ok", "empty", "failed"].includes(String(source.state)) || !(source.why === null || isMatch(source.why, /^[\x20-\x7e]{1,80}$/))) return false;
  if (pulled !== null && !(isObject(pulled) && hasKeys(pulled, ["at", "ok"]) && isInstant(pulled.at) && typeof pulled.ok === "boolean")) return false;
  if (!Array.isArray(needsYou) || needsYou.length > mostNeedsShown || !needsYou.every((need) => isObject(need) && hasKeys(need, ["kind", "words"]) && typeof need.kind === "string" && missionNeedKinds.includes(need.kind) && isMatch(need.words, plainText))) return false;
  if (latest !== null && !isTry(latest)) return false;
  if (!Array.isArray(tries) || tries.length > mostTriesShown || !tries.every((one) => isObject(one) && hasKeys(one, ["id", "startedAt", "ok", "patches"]) && isMatch(one.id, /^\d{8}T\d{6}Z$/) && isInstant(one.startedAt) && typeof one.ok === "boolean" && isCount(one.patches))) return false;
  return night === null || isNight(night);
}

/**
 * @param {number} count
 * @param {string} one
 * @param {string} [many]
 * @returns {string}
 */
function plural(count, one, many = `${one}s`) {
  return `${count} ${count === 1 ? one : many}`;
}

/**
 * @param {string} words
 * @returns {string}
 */
export function shortPatch(words) {
  return words.replace(/\b(\d{1,4}[a-z0-9-]{20})[a-z0-9-]{4,}\.patch\b/g, "$1\u2026.patch");
}

/**
 * @param {string} at
 * @param {string} now
 * @returns {string}
 */
function copiedAt(at, now) {
  const then = new Date(at);
  return dayKey.format(then) === dayKey.format(new Date(now)) ? `at ${clock.format(then)}` : `on ${dayAndClock.format(then)}`;
}

/**
 * @param {MissionTry} one
 * @returns {MissionCard}
 */
function tryCard(one) {
  const patches = one.stoppedAt === null ? `${one.applied}/${one.patches} applied` : `stopped at ${shortPatch(one.stoppedAt)}`;
  const pages = one.pages.ran ? ` \u00b7 ${plural(one.pages.pages, "page")}${one.pages.errors === 0 ? "" : `, ${plural(one.pages.errors, "error")}`}` : "";
  return {
    title: `Lab try \u00b7 ${dayAndClock.format(new Date(one.startedAt))}`,
    line: `${one.base} \u2192 ${one.head} \u00b7 ${patches}${pages}`,
    chips: one.suites.map((suite) => ({ name: suite.name, value: suite.tests === 0 ? (suite.ok ? "ok" : "failed") : `${suite.pass}/${suite.tests}`, tone: suite.ok ? "ok" : "bad" })),
    tone: one.ok ? "ok" : "bad",
  };
}

/**
 * @param {MissionNight} night
 * @returns {MissionCard}
 */
function nightCard(night) {
  const day = shortDay.format(new Date(`${night.night}T12:00:00Z`));
  if (night.result === "refused") return { title: `Overnight \u00b7 ${day}`, line: "Refused to start: see what needs you", chips: [], tone: "bad" };
  const made = night.tasks.filter((task) => task.result === "patch" || task.result === "patch-commits").length;
  const waiting = night.waiting === 0 ? "" : ` \u00b7 ${night.waiting} waiting`;
  return {
    title: `Overnight \u00b7 ${day}`,
    line: night.tasks.length === 0 ? `${night.waiting === 0 ? "Nothing was queued" : "Nothing was started"}${waiting}` : `${plural(night.tasks.length, "task")}, ${plural(made, "patch", "patches")} made${waiting}`,
    chips: night.tasks.map((task) => {
      const [word, tone] = taskWords[task.result] ?? ["", "warn"];
      return { name: task.task, value: word, tone };
    }),
    tone: made === night.tasks.length ? "ok" : "warn",
  };
}

/**
 * @param {MissionPage} page
 * @returns {MissionShown}
 */
export function missionView(page) {
  const window = `While you slept \u00b7 since ${dayAndClock.format(new Date(page.slept.from))}`;
  const blank = { window, tiles: [], needs: [], more: "", calm: "", latest: null, night: null };
  if (page.guest) return { ...blank, empty: "Hidden while guests are here", emptySub: "Mission control shows what the lab built, so it waits until guest mode ends.", note: "" };
  if (page.source.state === "failed") return { ...blank, empty: "The lab's reports couldn't be read", emptySub: page.source.why ?? "", note: "" };
  const pulled = page.pulled === null ? "" : `${page.pulled.ok ? "Copied from the lab" : "The last copy from the lab failed"} ${copiedAt(page.pulled.at, page.at)}`;
  if (page.latest === null && page.night === null) return { ...blank, empty: "Nothing from the lab yet", emptySub: "Once the lab tries a batch of patches or runs an overnight build, and the server copies its reports, they show here.", needs: page.needsYou.map((need) => ({ tone: needTones[need.kind] ?? "warn", words: shortPatch(need.words) })), note: pulled };
  const slept = page.slept;
  const tiles = [
    { label: "Patches tested", value: String(slept.patchesTested), sub: slept.tries === 0 ? "no lab try" : `${slept.patchesApplied} applied \u00b7 ${plural(slept.tries, "try", "tries")}`, tone: slept.patchesApplied < slept.patchesTested ? "bad" : "ok" },
    { label: "Suites passed", value: slept.suites === 0 ? "\u2013" : `${slept.suitesPassed}/${slept.suites}`, sub: slept.suites === 0 ? "none ran" : slept.suitesPassed === slept.suites ? "all green" : `${slept.suites - slept.suitesPassed} failed`, tone: slept.suitesPassed < slept.suites ? "bad" : "ok" },
    { label: "Patches made", value: String(slept.patchesMade), sub: slept.nights === 0 ? "no overnight build" : `${plural(slept.tasks, "task")} overnight`, tone: "review" },
    { label: "Needs you", value: String(page.needsYou.length + page.moreNeeds), sub: page.needsYou.length + page.moreNeeds === 0 ? "nothing" : "listed here", tone: page.needsYou.length + page.moreNeeds === 0 ? "ok" : "warn" },
  ];
  return {
    empty: "",
    emptySub: "",
    window,
    tiles,
    needs: page.needsYou.map((need) => ({ tone: needTones[need.kind] ?? "warn", words: shortPatch(need.words) })),
    more: page.moreNeeds === 0 ? "" : `and ${page.moreNeeds} more: ask Jarvis`,
    calm: page.needsYou.length === 0 ? "Nothing needs you from the lab." : "",
    latest: page.latest === null ? null : tryCard(page.latest),
    night: page.night === null ? null : nightCard(page.night),
    note: pulled,
  };
}
