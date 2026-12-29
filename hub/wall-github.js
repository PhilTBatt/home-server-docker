// @ts-check

export const sourceStates = ["ok", "off", "failed"];
export const runStatuses = ["queued", "in_progress", "completed", "waiting", "requested", "pending", "other"];
export const runConclusions = ["success", "failure", "cancelled", "skipped", "timed_out", "action_required", "neutral", "stale", "startup_failure", "other"];
export const caps = { repos: 50, login: 39, name: 100, description: 100, language: 40, languages: 4, pulls: 20, title: 80, run: 60, weeks: 52, days: 7 };
export const orbitMost = 8;
export const orbit = { x: 400, y: 246, rx: 240, ry: 150, start: 200 };
export const grid = { left: 20, top: 46, step: 22.5, row: 20, cell: 18 };
export const levels = 4;
const hidden = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;
const stamp = /^\d{4}-\d{2}-\d{2}(?:T[\d:.]+(?:Z|[+-]\d{2}:\d{2}))?$/;
const failedRuns = ["failure", "timed_out", "startup_failure"];
const londonDays = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" });
const londonTime = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hour12: false });
const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const languageTones = ["accent", "mint", "purple", "yellow"];

/**
 * @typedef {{ state: "ok" | "off" | "failed", why: string | null }} SourceState
 * @typedef {{ name: string, pct: number }} Language
 * @typedef {{ number: number, title: string | null, draft: boolean, byBot: boolean }} Pull
 * @typedef {{ name: string | null, status: string, conclusion: string | null, updatedAt: string | null }} Run
 * @typedef {{ name: string | null, private: boolean, fork: boolean, archived: boolean, language: string | null, pushedAt: string | null, stars: number, openIssues: number, description: string | null, languages: Language[] | null, pulls: { count: number, more: boolean, items: Pull[] } | null, run: Run | null, detailed: boolean }} GithubRepo
 * @typedef {{ start: string, total: number, days: number[] }} Week
 * @typedef {{ weeks: Week[], total: number, longestRunDays: number, repos: number, notReady: number }} Year
 * @typedef {{ kind: "github", source: SourceState, at: string | null, guest: boolean, login: string | null, repoCount: number, more: boolean, privateCount: number, repos: GithubRepo[], languages: Language[], openPulls: number, botPulls: number, failing: number, latest: { repo: string | null, run: Run | null } | null, year: Year | null }} GithubPage
 * @typedef {{ page: GithubPage, dropped: number }} ReadPage
 * @typedef {{ key: string, name: string, note: string, x: number, y: number, d: number, tone: "public" | "private" | "fork" | "archived" | "failing", live: boolean, delay: number }} RepoView
 * @typedef {{ label: string, value: string, sub: string, tone: "plain" | "good" | "warn" | "bad" | "quiet" }} StatView
 * @typedef {{ name: string, pct: number, tone: string }} LanguageView
 * @typedef {{ x: number, y: number, level: number, today: boolean }} CellView
 * @typedef {{ x: number, label: string }} MonthView
 * @typedef {{ cells: CellView[], months: MonthView[], ready: boolean, title: string, sub: string, empty: string }} YearView
 * @typedef {{ centre: { count: string, label: string, sub: string }, repos: RepoView[], stats: StatView[], languages: LanguageView[], year: YearView, problem: string, guest: string, note: string }} GithubView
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
 * @returns {boolean}
 */
export function isText(value, most) {
  return typeof value === "string" && value.length > 0 && value.length <= most && !hidden.test(value);
}

/**
 * @param {unknown} value
 * @param {number} most
 * @returns {boolean}
 */
function isTextOrNull(value, most) {
  return value === null || isText(value, most);
}

/**
 * @param {unknown} value
 * @param {number} most
 * @returns {value is number}
 */
function isWhole(value, most) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= most;
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
export function isWhen(value) {
  return typeof value === "string" && value.length <= 40 && stamp.test(value) && Number.isFinite(Date.parse(value));
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isWhenOrNull(value) {
  return value === null || isWhen(value);
}

/**
 * @param {unknown} value
 * @returns {SourceState | null}
 */
function sourceOf(value) {
  if (!isObject(value) || !sourceStates.includes(String(value.state))) return null;
  if (!(value.why === null || isText(value.why, 80))) return null;
  return { state: /** @type {SourceState["state"]} */ (value.state), why: /** @type {string | null} */ (value.why) };
}

/**
 * @param {unknown} value
 * @returns {value is Language[]}
 */
export function isLanguages(value) {
  if (!Array.isArray(value) || value.length > caps.languages) return false;
  if (!value.every((one) => isObject(one) && isText(one.name, caps.language) && typeof one.pct === "number" && Number.isFinite(one.pct) && one.pct >= 0 && one.pct <= 100)) return false;
  return value.reduce((sum, one) => sum + one.pct, 0) <= 100 + value.length / 2;
}

/**
 * @param {unknown} value
 * @returns {value is Run}
 */
export function isRun(value) {
  return isObject(value) && isTextOrNull(value.name, caps.run) && runStatuses.includes(String(value.status)) && (value.conclusion === null || runConclusions.includes(String(value.conclusion))) && isWhenOrNull(value.updatedAt);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isPulls(value) {
  if (value === null) return true;
  if (!isObject(value) || !isWhole(value.count, 100_000) || typeof value.more !== "boolean" || !Array.isArray(value.items) || value.items.length > caps.pulls || value.items.length > value.count) return false;
  return value.items.every((one) => isObject(one) && isWhole(one.number, 1e9) && one.number > 0 && isTextOrNull(one.title, caps.title) && typeof one.draft === "boolean" && typeof one.byBot === "boolean");
}

/**
 * @param {unknown} value
 * @returns {value is GithubRepo}
 */
export function isGithubRepo(value) {
  if (!isObject(value) || !isTextOrNull(value.name, caps.name) || typeof value.private !== "boolean" || typeof value.fork !== "boolean" || typeof value.archived !== "boolean" || typeof value.detailed !== "boolean") return false;
  if (value.name === null && !value.private) return false;
  if (!isTextOrNull(value.language, caps.language) || !isWhenOrNull(value.pushedAt) || !isWhole(value.stars, 1e9) || !isWhole(value.openIssues, 1e9) || !isTextOrNull(value.description, caps.description)) return false;
  if (!(value.languages === null || isLanguages(value.languages)) || !isPulls(value.pulls) || !(value.run === null || isRun(value.run))) return false;
  return true;
}

/**
 * @param {unknown} value
 * @returns {value is Week}
 */
export function isWeek(value) {
  return isObject(value) && isWhen(value.start) && isWhole(value.total, 1e6) && Array.isArray(value.days) && value.days.length === caps.days && value.days.every((one) => isWhole(one, 1e6));
}

/**
 * @param {unknown} value
 * @returns {value is Year}
 */
export function isYear(value) {
  if (!isObject(value) || !Array.isArray(value.weeks) || value.weeks.length > caps.weeks || !value.weeks.every(isWeek)) return false;
  return isWhole(value.total, 1e8) && isWhole(value.longestRunDays, 366) && isWhole(value.repos, 50) && isWhole(value.notReady, 50);
}

/**
 * @param {unknown} value
 * @returns {ReadPage | null}
 */
export function readGithubPage(value) {
  if (!isObject(value) || value.kind !== "github") return null;
  const source = sourceOf(value.source);
  if (source === null || !isWhenOrNull(value.at) || typeof value.guest !== "boolean" || !isTextOrNull(value.login, caps.login) || (value.guest && value.login !== null)) return null;
  if (!isWhole(value.repoCount, 100_000) || typeof value.more !== "boolean" || !isWhole(value.privateCount, 100_000) || !Array.isArray(value.repos) || value.repos.length > caps.repos) return null;
  if (!isLanguages(value.languages) || !isWhole(value.openPulls, 1e6) || !isWhole(value.botPulls, 1e6) || value.botPulls > value.openPulls || !isWhole(value.failing, caps.repos)) return null;
  const latest = value.latest;
  if (!(latest === null || (isObject(latest) && isTextOrNull(latest.repo, caps.name) && (latest.run === null || isRun(latest.run))))) return null;
  if (!(value.year === null || isYear(value.year))) return null;
  const repos = value.repos.filter(isGithubRepo);
  const page = /** @type {GithubPage} */ ({ kind: "github", source, at: value.at, guest: value.guest, login: value.login, repoCount: value.repoCount, more: value.more, privateCount: value.privateCount, repos, languages: value.languages, openPulls: value.openPulls, botPulls: value.botPulls, failing: value.failing, latest, year: value.year });
  return { page, dropped: value.repos.length - repos.length };
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
export function isGithubPage(value) {
  return readGithubPage(value) !== null;
}

/**
 * @param {number} value
 * @returns {string}
 */
export function countWords(value) {
  return value.toLocaleString("en-GB");
}

/**
 * @param {number} count
 * @param {string} one
 * @param {string} many
 * @returns {string}
 */
function counted(count, one, many) {
  return `${countWords(count)} ${count === 1 ? one : many}`;
}

/**
 * @param {string} iso
 * @returns {number}
 */
function dayNumber(iso) {
  return Math.round(Date.parse(`${londonDays.format(new Date(iso))}T12:00:00Z`) / 86_400_000);
}

/**
 * @param {string | null} iso
 * @param {number} now
 * @returns {string}
 */
export function pushedWords(iso, now) {
  if (iso === null) return "never pushed";
  const days = dayNumber(new Date(now).toISOString()) - dayNumber(iso);
  if (days <= 0) return "pushed today";
  if (days === 1) return "pushed yesterday";
  if (days < 14) return `pushed ${days} days ago`;
  if (days < 60) return `pushed ${Math.floor(days / 7)} weeks ago`;
  const date = new Date(iso);
  return `pushed ${monthNames[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

/**
 * @param {Run | null} run
 * @returns {{ value: string, tone: StatView["tone"] }}
 */
export function runWords(run) {
  if (run === null) return { value: "No checks", tone: "quiet" };
  if (run.status !== "completed") return { value: "Running", tone: "plain" };
  if (run.conclusion === "success") return { value: "Passing", tone: "good" };
  if (run.conclusion !== null && failedRuns.includes(run.conclusion)) return { value: "Failing", tone: "bad" };
  if (run.conclusion === "action_required") return { value: "Waiting for you", tone: "warn" };
  if (run.conclusion === "cancelled") return { value: "Cancelled", tone: "quiet" };
  return { value: "Done", tone: "plain" };
}

/**
 * @param {GithubRepo} repo
 * @returns {boolean}
 */
export function isFailing(repo) {
  return repo.run !== null && repo.run.status === "completed" && repo.run.conclusion !== null && failedRuns.includes(repo.run.conclusion);
}

/**
 * @param {GithubRepo} repo
 * @param {boolean} guest
 * @returns {string}
 */
export function repoName(repo, guest) {
  return repo.name === null || (guest && repo.private) ? "A private repo" : repo.name;
}

/**
 * @param {GithubRepo} repo
 * @param {number} now
 * @returns {string}
 */
export function repoNote(repo, now) {
  const kind = repo.archived ? "archived" : repo.fork ? "fork" : repo.private ? "private" : "public";
  const parts = [kind];
  if (isFailing(repo)) parts.push("checks failing");
  else if (repo.pulls !== null && repo.pulls.count > 0) parts.push(counted(repo.pulls.count, "pull request", "pull requests"));
  else parts.push(pushedWords(repo.pushedAt, now));
  return parts.join(" \u00b7 ");
}

/**
 * @param {number} count
 * @param {number} i
 * @returns {{ x: number, y: number }}
 */
export function orbitSpot(count, i) {
  const angle = ((orbit.start + (i * 360) / Math.max(1, count)) * Math.PI) / 180;
  return { x: Math.round(orbit.x + orbit.rx * Math.cos(angle)), y: Math.round(orbit.y + orbit.ry * Math.sin(angle)) };
}

/**
 * @param {number} value
 * @param {number} most
 * @returns {number}
 */
export function levelOf(value, most) {
  if (value <= 0 || most <= 0) return 0;
  return Math.max(1, Math.min(levels, Math.ceil((value / most) * levels)));
}

/**
 * @param {Year | null} year
 * @param {number} now
 * @returns {YearView}
 */
export function yearView(year, now) {
  const weeks = year?.weeks ?? [];
  const offset = caps.weeks - weeks.length;
  const most = Math.max(0, ...weeks.flatMap((week) => week.days));
  const today = dayNumber(new Date(now).toISOString());
  /** @type {CellView[]} */
  const cells = [];
  /** @type {MonthView[]} */
  const months = [];
  let lastMonth = -1;
  let lastX = -100;
  let todayAt = -1;
  for (let w = 0; w < caps.weeks; w++) {
    const week = w >= offset ? weeks[w - offset] : undefined;
    const x = Math.round(grid.left + w * grid.step);
    if (week !== undefined) {
      const start = new Date(week.start);
      const month = start.getUTCMonth();
      if (month !== lastMonth && x - lastX >= 60) {
        if (lastMonth !== -1 || start.getUTCDate() <= 7) {
          months.push({ x, label: monthNames[month] });
          lastX = x;
        }
      }
      lastMonth = month;
    }
    for (let d = 0; d < caps.days; d++) {
      const value = week?.days[d] ?? 0;
      if (week !== undefined && dayNumber(week.start) + d === today) todayAt = cells.length;
      cells.push({ x, y: Math.round(grid.top + d * grid.row), level: levelOf(value, most), today: false });
    }
  }
  const ready = year !== null;
  if (ready && todayAt >= 0) cells[todayAt] = { ...cells[todayAt], today: true };
  const sub = !ready ? "" : [`${counted(year.total, "commit", "commits")} in your ${counted(year.repos, "most recently pushed repo", "most recently pushed repos")}, not every commit`, year.notReady > 0 ? `${countWords(year.notReady)} still being counted by GitHub` : ""].filter((one) => one !== "").join(" \u00b7 ");
  return { cells, months, ready, title: "Your year", sub, empty: ready ? "" : "GitHub is still counting your year. It shows after a later read, within the hour." };
}

/**
 * @param {Language[]} languages
 * @returns {LanguageView[]}
 */
export function languageViews(languages) {
  const shown = languages.slice(0, caps.languages).map((one, i) => ({ name: one.name, pct: Math.round(one.pct), tone: languageTones[i] }));
  const rest = Math.max(0, 100 - shown.reduce((sum, one) => sum + one.pct, 0));
  if (shown.length > 0 && rest > 0) shown.push({ name: "Other", pct: rest, tone: "grey" });
  return shown;
}

/**
 * @param {string | null} iso
 * @returns {string}
 */
export function readAt(iso) {
  return iso === null ? "" : londonTime.format(new Date(iso));
}

/**
 * @param {GithubPage} page
 * @param {{ now?: number, guestNow?: boolean, dropped?: number }} [also]
 * @returns {GithubView}
 */
export function githubView(page, also = {}) {
  const now = also.now ?? Date.now();
  const guest = page.guest || also.guestNow === true;
  const dropped = also.dropped ?? 0;
  const onOrbit = page.repos.slice(0, orbitMost);
  /** @type {RepoView[]} */
  const repos = onOrbit.map((repo, i) => {
    const spot = orbitSpot(onOrbit.length, i);
    const tone = isFailing(repo) ? "failing" : repo.archived ? "archived" : repo.fork ? "fork" : repo.private ? "private" : "public";
    return { key: `${i}`, name: repoName(repo, guest), note: repoNote(repo, now), x: spot.x, y: spot.y, d: Math.round(88 - (48 * i) / Math.max(1, orbitMost - 1)), tone: /** @type {RepoView["tone"]} */ (tone), live: i === 0 && pushedWords(repo.pushedAt, now) === "pushed today", delay: -Math.round(i * 11) / 10 };
  });
  const run = runWords(page.latest?.run ?? null);
  const unsure = guest && !page.guest;
  const latestRepo = page.latest === null ? "" : page.latest.repo === null ? "a private repo" : unsure ? "" : page.latest.repo;
  const runName = unsure || page.latest?.run?.name == null ? "" : page.latest.run.name;
  const pullsMore = page.repos.some((repo) => repo.detailed && repo.pulls !== null && repo.pulls.more);
  const pulls = `${countWords(page.openPulls)}${pullsMore ? "+" : ""}`;
  /** @type {StatView[]} */
  const stats = [
    { label: "Commits this year", value: page.year === null ? "Still counting" : countWords(page.year.total), sub: page.year === null ? "" : `in ${counted(page.year.repos, "repo", "repos")}`, tone: page.year === null ? "quiet" : "plain" },
    { label: "Open pull requests", value: page.openPulls === 0 ? "None" : page.botPulls === 0 ? pulls : page.botPulls === page.openPulls && !pullsMore ? `${pulls} from bots` : `${pulls}, ${countWords(page.botPulls)} from bots`, sub: "", tone: page.openPulls === 0 ? "quiet" : "warn" },
    { label: "Checks on the last push", value: run.value, sub: [latestRepo, runName].filter((one) => one !== "").join(" \u00b7 "), tone: run.tone },
    { label: "Repos with failing checks", value: page.failing === 0 ? "None" : countWords(page.failing), sub: "", tone: page.failing === 0 ? "good" : "bad" },
    { label: "Longest run of days", value: page.year === null ? "Still counting" : counted(page.year.longestRunDays, "day", "days"), sub: "", tone: page.year === null ? "quiet" : "plain" },
  ];
  const at = readAt(page.at);
  const problem = page.source.state === "ok" ? "" : page.source.state === "off" ? "The GitHub page is switched off." : `GitHub couldn't be read${page.source.why === null ? "" : `: ${page.source.why}`}${at === "" ? "" : `. Last read at ${at}`}`;
  const guestLine = guest && page.privateCount > 0 ? "Guest mode: private repos are shown without their names." : "";
  const droppedLine = dropped === 0 ? "" : `${counted(dropped, "repo", "repos")} couldn't be shown.`;
  return {
    centre: { count: `${countWords(page.repoCount)}${page.more ? "+" : ""}`, label: page.repoCount === 1 ? "repo" : "repos", sub: page.privateCount === 0 ? "" : `${countWords(page.privateCount)} private` },
    repos,
    stats,
    languages: languageViews(page.languages),
    year: yearView(page.year, now),
    problem,
    guest: [guestLine, droppedLine].filter((one) => one !== "").join(" "),
    note: `Your own repos, newest push first, read from GitHub every 30 minutes with a read-only token${at === "" ? "" : `, last at ${at}`}. The year counts commits in the most recently pushed repos only.`,
  };
}
