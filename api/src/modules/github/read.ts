import { chmod, mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { githubHost, githubVersion, readCapped, readRepos, waitUntil } from "../catchup/github.js";
import { isObject } from "../network/ask.js";
import { tidyText } from "../network/network.js";
import { hasScan, keptScan, knownScan, readScanJob, readScanRun, scanMissingMs, scanWorkflow, worstScan, type RepoScan } from "./secret-scan.js";
import { githubEveryMs } from "./settings.js";
import { githubCaps, githubLimits, type Github, type GithubDetail, type GithubLanguage, type GithubPull, type GithubPulls, type GithubRead, type GithubRepo, type GithubRun, type GithubSettings, type GithubWeek, type GithubYear, type RunConclusion, type RunStatus } from "./types.js";

export type GithubFacts = Record<string, number | string>;
export type GithubOptions = { fetcher?: typeof fetch; now?: () => number; log?: (facts: GithubFacts) => void; everyMs?: number; ms?: number; folder?: string; scan?: boolean };

export const githubCallMs = 5_000;
export const githubReplyMostBytes = 4 * 1024 * 1024;
export const repoPages = 2;
export const reposPerPage = 100;
export const pullsPerRepo = 20;
export const detailsAtOnce = 4;
export const mostDayCommits = 100_000;
export const githubFolder = "/data/github";
export const lastFile = "last.json";
export const lastReadFile = "last-read.json";
export const mostKeptBytes = 4 * 1024 * 1024;
export const runStatuses: readonly RunStatus[] = ["queued", "in_progress", "completed", "waiting", "requested", "pending"];
export const runConclusions: readonly RunConclusion[] = ["success", "failure", "cancelled", "skipped", "timed_out", "action_required", "neutral", "stale", "startup_failure"];

export const githubWhys = {
  notYet: "The hub is reading GitHub for the first time",
  waiting: "GitHub asked the hub to wait, so it's waiting before asking again",
  usedUp: "GitHub's hourly limit is used up, so the hub is waiting",
  tokenRefused: "GitHub refused the token (401): check GITHUB_TOKEN hasn't expired",
  forbidden: "GitHub refused the read (403): check the token's permissions",
  tooOften: (status: number) => `GitHub refused the read (${status}) for asking too often`,
  notFound: "GitHub says there's no such thing, or the token can't see it (404)",
  replied: (status: number) => `GitHub replied ${status}`,
  oddUser: "GitHub's answer about the token's user wasn't what the hub expected",
  oddRepos: "GitHub's list of repos wasn't what the hub expected",
  oddReply: "GitHub's reply wasn't what the hub expected",
  slow: "GitHub didn't answer within 5 seconds",
  unreachable: "couldn't reach GitHub",
  tooBig: "GitHub's reply was too big",
  redirect: "GitHub answered with a redirect, which isn't followed",
  notJson: "GitHub's reply wasn't JSON",
  unknown: "couldn't read GitHub",
} as const;

export class GithubAskFailed extends Error {
  status: number | null;

  constructor(message: string, status: number | null = null) {
    super(message);
    this.name = "GithubAskFailed";
    this.status = status;
  }
}

export function refusedWhy(response: Response): string {
  const status = response.status;
  if ((status === 403 || status === 429) && response.headers.get("x-ratelimit-remaining") === "0") return githubWhys.usedUp;
  if (status === 429 || (status === 403 && response.headers.get("retry-after") !== null)) return githubWhys.tooOften(status);
  if (status === 401) return githubWhys.tokenRefused;
  if (status === 403) return githubWhys.forbidden;
  if (status === 404) return githubWhys.notFound;
  return githubWhys.replied(status);
}

function whyOf(error: unknown): string {
  return error instanceof GithubAskFailed ? error.message : githubWhys.unknown;
}

function count(value: unknown): number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= Number.MAX_SAFE_INTEGER ? value : 0;
}

function timeOf(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 40) return null;
  const time = Date.parse(value);
  return Number.isNaN(time) ? null : new Date(time).toISOString();
}

function textOf(value: unknown, most: number): string | null {
  if (typeof value !== "string") return null;
  const text = tidyText(value.slice(0, most * 8), most);
  return text === "" ? null : text;
}

export function readLogin(body: unknown): string {
  if (!isObject(body) || typeof body.login !== "string" || readRepos(`${body.login}/x`) === null) throw new GithubAskFailed(githubWhys.oddUser);
  return body.login;
}

export function readRepo(entry: unknown): GithubRepo | null {
  if (!isObject(entry) || !isObject(entry.owner) || typeof entry.owner.login !== "string" || typeof entry.name !== "string") return null;
  if (readRepos(`${entry.owner.login}/${entry.name}`) === null) return null;
  const branch = typeof entry.default_branch === "string" && entry.default_branch.length <= githubCaps.branch && tidyText(entry.default_branch, githubCaps.branch) === entry.default_branch ? entry.default_branch : "";
  return {
    owner: entry.owner.login,
    name: entry.name,
    private: entry.private === true,
    fork: entry.fork === true,
    archived: entry.archived === true,
    language: textOf(entry.language, githubCaps.language),
    pushedAt: timeOf(entry.pushed_at),
    stars: Math.min(count(entry.stargazers_count), githubLimits.count),
    openIssues: Math.min(count(entry.open_issues_count), githubLimits.count),
    defaultBranch: branch,
    description: textOf(entry.description, githubCaps.description),
    detail: null,
  };
}

export function readRepoList(body: unknown): { repos: GithubRepo[]; dropped: number } {
  if (!Array.isArray(body)) throw new GithubAskFailed(githubWhys.oddRepos);
  const repos = body.slice(0, reposPerPage).map(readRepo);
  const kept = repos.filter((repo): repo is GithubRepo => repo !== null);
  return { repos: kept, dropped: repos.length - kept.length };
}

export function newestFirst(repos: GithubRepo[]): GithubRepo[] {
  const at = (repo: GithubRepo) => (repo.pushedAt === null ? -Infinity : Date.parse(repo.pushedAt));
  return [...repos].sort((a, b) => at(b) - at(a) || a.name.localeCompare(b.name));
}

export function readLanguageBytes(body: unknown): [string, number][] {
  if (!isObject(body)) throw new GithubAskFailed(githubWhys.oddReply);
  return Object.entries(body)
    .slice(0, 200)
    .flatMap(([name, bytes]): [string, number][] => {
      const tidy = textOf(name, githubCaps.language);
      return tidy === null || count(bytes) === 0 ? [] : [[tidy, count(bytes)]];
    });
}

export function topLanguages(bytes: [string, number][]): GithubLanguage[] {
  const summed = new Map<string, number>();
  for (const [name, size] of bytes) summed.set(name, (summed.get(name) ?? 0) + size);
  const total = [...summed.values()].reduce((sum, size) => sum + size, 0);
  if (total === 0) return [];
  return [...summed.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, githubCaps.languages)
    .map(([name, size]) => ({ name, pct: Math.round((size * 100) / total) }));
}

export function readPulls(body: unknown, more: boolean): GithubPulls {
  if (!Array.isArray(body)) throw new GithubAskFailed(githubWhys.oddReply);
  const items = body.slice(0, githubCaps.pulls).flatMap((entry): GithubPull[] => {
    if (!isObject(entry) || typeof entry.number !== "number" || !Number.isInteger(entry.number) || entry.number < 1 || entry.number > githubLimits.count) return [];
    return [{ number: entry.number, title: textOf(entry.title, githubCaps.title) ?? "(no title)", draft: entry.draft === true, byBot: isObject(entry.user) && entry.user.type === "Bot" }];
  });
  return { count: items.length, more: more || body.length > githubCaps.pulls, items };
}

export function readRun(body: unknown): GithubRun | null {
  if (!isObject(body) || !Array.isArray(body.workflow_runs)) throw new GithubAskFailed(githubWhys.oddReply);
  const run = body.workflow_runs[0];
  if (run === undefined) return null;
  if (!isObject(run)) throw new GithubAskFailed(githubWhys.oddReply);
  const status = runStatuses.find((one) => one === run.status) ?? "other";
  const conclusion = run.conclusion === null || run.conclusion === undefined ? null : (runConclusions.find((one) => one === run.conclusion) ?? "other");
  return { name: textOf(run.name, githubCaps.run) ?? "(no name)", status, conclusion, updatedAt: timeOf(run.updated_at) };
}

export function readWeeks(body: unknown): GithubWeek[] {
  if (!Array.isArray(body)) throw new GithubAskFailed(githubWhys.oddReply);
  const weeks = body.slice(-githubCaps.weeks).flatMap((entry): GithubWeek[] => {
    if (!isObject(entry) || typeof entry.week !== "number" || !Number.isInteger(entry.week) || entry.week <= 0 || entry.week > 1e11 || !Array.isArray(entry.days) || entry.days.length !== githubCaps.days) return [];
    const days = entry.days.map((day) => (typeof day === "number" && Number.isInteger(day) && day >= 0 && day <= mostDayCommits ? day : -1));
    if (days.includes(-1)) return [];
    return [{ start: new Date(entry.week * 1000).toISOString().slice(0, 10), total: Math.min(days.reduce((sum, day) => sum + day, 0), githubLimits.week), days }];
  });
  return weeks.sort((a, b) => a.start.localeCompare(b.start));
}

export function yearOf(detailed: GithubRepo[]): GithubYear | null {
  const sets = detailed.map((repo) => repo.detail?.weeks ?? null);
  const ready = sets.filter((weeks): weeks is GithubWeek[] => weeks !== null);
  if (ready.length === 0) return null;
  const byStart = new Map<string, number[]>();
  for (const weeks of ready) {
    for (const week of weeks) {
      const days = byStart.get(week.start) ?? new Array<number>(githubCaps.days).fill(0);
      byStart.set(week.start, days.map((day, at) => Math.min(day + week.days[at], githubLimits.day)));
    }
  }
  const weeks = [...byStart.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-githubCaps.weeks)
    .map(([start, days]) => ({ start, total: Math.min(days.reduce((sum, day) => sum + day, 0), githubLimits.week), days }));
  let longest = 0;
  let run = 0;
  for (const day of weeks.flatMap((week) => week.days)) {
    run = day > 0 ? run + 1 : 0;
    longest = Math.max(longest, run);
  }
  return { weeks, total: Math.min(weeks.reduce((sum, week) => sum + week.total, 0), githubLimits.year), longestRunDays: longest, repos: ready.length, notReady: sets.length - ready.length };
}

function isWhole(value: unknown, most: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= most;
}

function isTidy(value: unknown, most: number): value is string {
  return typeof value === "string" && value !== "" && value.length <= most && tidyText(value, most) === value;
}

function isTime(value: unknown): value is string | null {
  return value === null || (typeof value === "string" && timeOf(value) === value);
}

function keptLanguages(value: unknown): GithubLanguage[] | null {
  if (!Array.isArray(value) || value.length > githubCaps.languages) return null;
  const languages = value.flatMap((one): GithubLanguage[] => (isObject(one) && isTidy(one.name, githubCaps.language) && isWhole(one.pct, 100) ? [{ name: one.name, pct: one.pct }] : []));
  return languages.length === value.length ? languages : null;
}

function keptWeeks(value: unknown): GithubWeek[] | null {
  if (!Array.isArray(value) || value.length > githubCaps.weeks) return null;
  const weeks = value.flatMap((one): GithubWeek[] => {
    if (!isObject(one) || typeof one.start !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(one.start) || !Array.isArray(one.days) || one.days.length !== githubCaps.days) return [];
    const days = one.days.filter((day): day is number => isWhole(day, githubLimits.day));
    return days.length === githubCaps.days && isWhole(one.total, githubLimits.week) ? [{ start: one.start, total: one.total, days }] : [];
  });
  return weeks.length === value.length ? weeks : null;
}

function keptPulls(value: unknown): GithubPulls | null | undefined {
  if (value === null) return null;
  if (!isObject(value) || !isWhole(value.count, githubCaps.pulls) || typeof value.more !== "boolean" || !Array.isArray(value.items) || value.items.length !== value.count) return undefined;
  const items = value.items.flatMap((one): GithubPull[] => (isObject(one) && isWhole(one.number, githubLimits.count) && one.number > 0 && isTidy(one.title, githubCaps.title) && typeof one.draft === "boolean" && typeof one.byBot === "boolean" ? [{ number: one.number, title: one.title, draft: one.draft, byBot: one.byBot }] : []));
  return items.length === value.items.length ? { count: value.count, more: value.more, items } : undefined;
}

function keptRun(value: unknown): GithubRun | null | undefined {
  if (value === null) return null;
  if (!isObject(value) || !isTidy(value.name, githubCaps.run) || !isTime(value.updatedAt)) return undefined;
  const status = [...runStatuses, "other" as const].find((one) => one === value.status);
  const conclusion = value.conclusion === null ? null : [...runConclusions, "other" as const].find((one) => one === value.conclusion);
  return status === undefined || conclusion === undefined ? undefined : { name: value.name, status, conclusion, updatedAt: value.updatedAt };
}

function keptDetail(value: unknown): GithubDetail | null | undefined {
  if (value === null) return null;
  if (!isObject(value) || typeof value.runKnown !== "boolean") return undefined;
  const languages = value.languages === null ? null : keptLanguages(value.languages);
  const weeks = value.weeks === null ? null : keptWeeks(value.weeks);
  const pulls = keptPulls(value.pulls);
  const run = keptRun(value.run);
  if ((languages === null && value.languages !== null) || (weeks === null && value.weeks !== null) || pulls === undefined || run === undefined) return undefined;
  return { languages, pulls, run, runKnown: value.runKnown, weeks };
}

function keptRepo(value: unknown): GithubRepo | null {
  if (!isObject(value) || typeof value.owner !== "string" || typeof value.name !== "string" || readRepos(`${value.owner}/${value.name}`) === null) return null;
  if (typeof value.private !== "boolean" || typeof value.fork !== "boolean" || typeof value.archived !== "boolean" || !isWhole(value.stars, githubLimits.count) || !isWhole(value.openIssues, githubLimits.count) || !isTime(value.pushedAt)) return null;
  if (!(value.language === null || isTidy(value.language, githubCaps.language)) || !(value.description === null || isTidy(value.description, githubCaps.description))) return null;
  if (!(value.defaultBranch === "" || isTidy(value.defaultBranch, githubCaps.branch))) return null;
  const detail = keptDetail(value.detail);
  if (detail === undefined) return null;
  return { owner: value.owner, name: value.name, private: value.private, fork: value.fork, archived: value.archived, language: value.language, pushedAt: value.pushedAt, stars: value.stars, openIssues: value.openIssues, defaultBranch: value.defaultBranch, description: value.description, detail };
}

function keptYear(value: unknown): GithubYear | null | undefined {
  if (value === null) return null;
  if (!isObject(value) || !isWhole(value.total, githubLimits.year) || !isWhole(value.longestRunDays, githubCaps.weeks * githubCaps.days) || !isWhole(value.repos, githubCaps.detailed) || !isWhole(value.notReady, githubCaps.detailed)) return undefined;
  const weeks = keptWeeks(value.weeks);
  return weeks === null ? undefined : { weeks, total: value.total, longestRunDays: value.longestRunDays, repos: value.repos, notReady: value.notReady };
}

export function keptRead(value: unknown): GithubRead | null {
  if (!isObject(value) || !isTime(value.at) || value.at === null || typeof value.login !== "string" || typeof value.more !== "boolean" || !Array.isArray(value.repos) || value.repos.length > githubCaps.repos) return null;
  try {
    readLogin({ login: value.login });
  } catch {
    return null;
  }
  const repos = value.repos.map(keptRepo);
  const languages = keptLanguages(value.languages);
  const year = keptYear(value.year);
  if (repos.includes(null) || languages === null || year === undefined) return null;
  const scan = value.scan === undefined ? null : keptScan(value.scan);
  return { source: { state: "ok", why: null }, at: value.at, login: value.login, repos: repos as GithubRepo[], more: value.more, languages, year, ...(scan === null ? {} : { scan }) };
}

export type GithubKept = { at: number | null; pausedUntil: number | null };
export type GithubStore = { load(): Promise<{ kept: GithubKept; read: GithubRead | null }>; save(kept: GithubKept, read: GithubRead | null): Promise<void> };

async function readKept(file: string): Promise<unknown> {
  try {
    if ((await stat(file)).size > mostKeptBytes) return null;
    return JSON.parse(await readFile(file, "utf8"));
  } catch {
    return null;
  }
}

function instantOf(value: unknown): number | null {
  const at = typeof value === "string" && value.length <= 40 ? Date.parse(value) : Number.NaN;
  return Number.isFinite(at) ? at : null;
}

export function createGithubStore(folder = githubFolder): GithubStore {
  let saves = 0;
  const write = async (name: string, text: string) => {
    const file = join(folder, name);
    const temporary = `${file}.${process.pid}.${(saves += 1)}.tmp`;
    await mkdir(folder, { recursive: true, mode: 0o700 });
    await chmod(folder, 0o700);
    await writeFile(temporary, `${text}\n`, { mode: 0o600 });
    await chmod(temporary, 0o600);
    await rename(temporary, file);
  };
  return {
    async load() {
      const last = await readKept(join(folder, lastFile));
      const kept: GithubKept = isObject(last) ? { at: instantOf(last.at), pausedUntil: instantOf(last.pausedUntil) } : { at: null, pausedUntil: null };
      return { kept, read: keptRead(await readKept(join(folder, lastReadFile))) };
    },
    async save(kept, read) {
      if (read !== null) await write(lastReadFile, JSON.stringify(read));
      await write(lastFile, JSON.stringify({ at: kept.at === null ? null : new Date(kept.at).toISOString(), pausedUntil: kept.pausedUntil === null ? null : new Date(kept.pausedUntil).toISOString() }));
    },
  };
}

type Answer = { status: number; body: unknown; next: boolean };
type Round = { calls: number; failedParts: number };

const nothingYet: GithubRead = { source: { state: "failed", why: githubWhys.notYet }, at: null, login: null, repos: [], more: false, languages: [], year: null };

export function createGithub(settings: GithubSettings, options: GithubOptions = {}): Github {
  const fetcher = options.fetcher ?? fetch;
  const now = options.now ?? (() => Date.now());
  const ms = options.ms ?? githubCallMs;
  const everyMs = options.everyMs ?? githubEveryMs;
  const store = createGithubStore(options.folder ?? githubFolder);
  let current: GithubRead = nothingYet;
  let lastGood: GithubRead | null = null;
  let lastGoodAt: number | null = null;
  let pausedUntil: number | null = null;
  let inFlight: Promise<GithubRead> | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  const bytesOf = new Map<string, [string, number][]>();
  const noScan = new Map<string, number>();
  const scans = new Map<string, RepoScan>();
  const scanning = new Set<string>();

  const ask = async (path: string, query: Record<string, string>, round: Round): Promise<Answer> => {
    if (pausedUntil !== null && now() < pausedUntil) throw new GithubAskFailed(githubWhys.waiting);
    round.calls++;
    const search = new URLSearchParams(query).toString();
    const url = `https://${githubHost}${path}${search === "" ? "" : `?${search}`}`;
    const headers = { accept: "application/vnd.github+json", "x-github-api-version": githubVersion, "user-agent": "home-hub", authorization: `Bearer ${settings.token}` };
    let response: Response;
    try {
      response = await fetcher(url, { headers, redirect: "error", signal: AbortSignal.timeout(ms) });
    } catch (error) {
      const cause = error instanceof Error && error.cause instanceof Error ? error.cause.message : "";
      if (cause.includes("redirect")) throw new GithubAskFailed(githubWhys.redirect);
      const name = error instanceof Error ? error.name : "";
      throw new GithubAskFailed(name === "TimeoutError" || name === "AbortError" ? githubWhys.slow : githubWhys.unreachable);
    }
    if (response.status === 202 || response.status === 204) {
      await response.body?.cancel().catch(() => undefined);
      return { status: response.status, body: null, next: false };
    }
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      const until = waitUntil(response, now());
      if (until !== null) pausedUntil = until;
      throw new GithubAskFailed(refusedWhy(response), response.status);
    }
    let text: string;
    try {
      text = await readCapped(response, ms, githubReplyMostBytes);
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      throw new GithubAskFailed(message === githubWhys.tooBig ? githubWhys.tooBig : message.startsWith("GitHub didn't answer") ? githubWhys.slow : githubWhys.unreachable);
    }
    try {
      return { status: response.status, body: JSON.parse(text), next: /rel="next"/.test(response.headers.get("link") ?? "") };
    } catch {
      throw new GithubAskFailed(githubWhys.notJson);
    }
  };

  const part = async <Value>(round: Round, kept: Value | null, read: () => Promise<Value | undefined>): Promise<Value | null> => {
    try {
      const value = await read();
      return value === undefined ? kept : value;
    } catch {
      round.failedParts++;
      return kept;
    }
  };

  const detailOf = async (repo: GithubRepo, prior: GithubDetail | null, round: Round): Promise<GithubDetail> => {
    const key = `${repo.owner}/${repo.name}`.toLowerCase();
    const base = `/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.name)}`;
    const languages = await part(round, prior?.languages ?? null, async () => {
      const answer = await ask(`${base}/languages`, {}, round);
      if (answer.status !== 200) return undefined;
      const bytes = readLanguageBytes(answer.body);
      bytesOf.set(key, bytes);
      return topLanguages(bytes);
    });
    if (languages === null) bytesOf.delete(key);
    const pulls = await part(round, prior?.pulls ?? null, async () => {
      const answer = await ask(`${base}/pulls`, { state: "open", per_page: String(pullsPerRepo) }, round);
      return answer.status === 204 ? { count: 0, more: false, items: [] } : answer.status === 200 ? readPulls(answer.body, answer.next) : undefined;
    });
    let runKnown = prior?.runKnown ?? false;
    const run = repo.defaultBranch === "" ? null : await part(round, prior?.run ?? null, async () => {
      const answer = await ask(`${base}/actions/runs`, { per_page: "1", branch: repo.defaultBranch }, round);
      if (answer.status !== 200) return undefined;
      const latest = readRun(answer.body);
      runKnown = true;
      return latest;
    });
    if (repo.defaultBranch === "") runKnown = false;
    const weeks = await part(round, prior?.weeks ?? null, async () => {
      const answer = await ask(`${base}/stats/commit_activity`, {}, round);
      return answer.status === 204 ? [] : answer.status === 200 ? readWeeks(answer.body) : undefined;
    });
    return { languages, pulls, run, runKnown, weeks };
  };

  const scanOf = async (repo: GithubRepo, round: Round): Promise<RepoScan | "unread" | null> => {
    const key = `${repo.owner}/${repo.name}`.toLowerCase();
    const missing = noScan.get(key);
    if (repo.defaultBranch === "" || (missing !== undefined && now() - missing < scanMissingMs && now() >= missing)) return null;
    noScan.delete(key);
    const base = `/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.name)}/actions`;
    try {
      if (!scanning.has(key)) {
        if (!hasScan((await ask(`${base}/workflows`, { per_page: "100" }, round)).body)) {
          noScan.set(key, now());
          scans.delete(key);
          return null;
        }
        scanning.add(key);
      }
      const run = readScanRun((await ask(`${base}/workflows/${scanWorkflow}/runs`, { per_page: "1", status: "completed", branch: repo.defaultBranch }, round)).body);
      const scan = run === null ? null : readScanJob((await ask(`${base}/runs/${run}/jobs`, { per_page: "100" }, round)).body);
      if (scan === null) scans.delete(key);
      else scans.set(key, scan);
      return scan;
    } catch (error) {
      if (error instanceof GithubAskFailed && error.status === 404) {
        noScan.set(key, now());
        scanning.delete(key);
        scans.delete(key);
        return null;
      }
      round.failedParts++;
      return scans.get(key) ?? "unread";
    }
  };

  const keep = async (read: GithubRead | null) => {
    try {
      await store.save({ at: lastGoodAt, pausedUntil }, read);
    } catch {
      return;
    }
  };

  const readOnce = async (): Promise<GithubRead> => {
    const started = now();
    const pausedBefore = pausedUntil;
    let good = false;
    const round: Round = { calls: 0, failedParts: 0 };
    let dropped = 0;
    try {
      const login = readLogin((await ask("/user", {}, round)).body);
      const found: GithubRepo[] = [];
      let more = false;
      for (let page = 1; page <= repoPages; page++) {
        const answer = await ask("/user/repos", { per_page: String(reposPerPage), sort: "pushed", affiliation: "owner", page: String(page) }, round);
        if (answer.status !== 200) throw new GithubAskFailed(githubWhys.oddRepos);
        const list = readRepoList(answer.body);
        found.push(...list.repos);
        dropped += list.dropped;
        more = answer.next;
        if (!answer.next) break;
      }
      const sorted = newestFirst(found);
      const kept = sorted.slice(0, githubCaps.repos);
      more = more || sorted.length > githubCaps.repos;
      const priorOf = new Map((lastGood?.repos ?? []).map((repo) => [`${repo.owner}/${repo.name}`.toLowerCase(), repo.detail]));
      const chosen = kept.slice(0, githubCaps.detailed);
      const keys = new Set(chosen.map((repo) => `${repo.owner}/${repo.name}`.toLowerCase()));
      for (const key of [...bytesOf.keys()]) if (!keys.has(key)) bytesOf.delete(key);
      const details = new Array<GithubDetail>(chosen.length);
      let next = 0;
      const worker = async () => {
        while (next < chosen.length) {
          const at = next++;
          const repo = chosen[at];
          details[at] = await detailOf(repo, priorOf.get(`${repo.owner}/${repo.name}`.toLowerCase()) ?? null, round);
        }
      };
      await Promise.all(Array.from({ length: Math.min(detailsAtOnce, chosen.length) }, worker));
      const repos = kept.map((repo, at) => (at < chosen.length ? { ...repo, detail: details[at] } : repo));
      const detailed = repos.slice(0, chosen.length);
      const year = yearOf(detailed);
      const scanned: RepoScan[] = [];
      let scanUnread = 0;
      if (options.scan === true) {
        for (const repo of chosen) {
          const one = await scanOf(repo, round);
          if (one === "unread") scanUnread += 1;
          else if (one !== null) scanned.push(one);
        }
      }
      const scan = knownScan(worstScan(scanned), scanUnread, lastGood?.scan ?? null);
      lastGood = { source: { state: "ok", why: null }, at: new Date(now()).toISOString(), login, repos, more, languages: topLanguages([...bytesOf.values()].flat()), year, ...(scan === null ? {} : { scan }) };
      lastGoodAt = now();
      current = lastGood;
      good = true;
    } catch (error) {
      const why = whyOf(error);
      current = lastGood === null ? { ...nothingYet, source: { state: "failed", why } } : { ...lastGood, source: { state: "failed", why } };
    }
    if (good || pausedUntil !== pausedBefore) await keep(good ? lastGood : null);
    options.log?.({ repos: current.repos.length, detailed: current.repos.filter((repo) => repo.detail !== null).length, dropped, calls: round.calls, failedParts: round.failedParts, notReady: current.year?.notReady ?? 0, ms: Math.max(0, now() - started), state: current.source.state });
    return current;
  };

  const begin = (work: () => Promise<GithubRead>): Promise<GithubRead> => {
    if (inFlight !== null) return inFlight;
    inFlight = work().finally(() => {
      inFlight = null;
    });
    return inFlight;
  };

  const refresh = (): Promise<GithubRead> => begin(readOnce);

  const firstRound = async (): Promise<GithubRead> => {
    const { kept, read } = await store.load().catch(() => ({ kept: { at: null, pausedUntil: null }, read: null }));
    const at = now();
    if (lastGood === null && read !== null) {
      lastGood = read;
      current = read;
    }
    if (lastGoodAt === null) lastGoodAt = kept.at;
    if (kept.pausedUntil !== null && kept.pausedUntil > at && (pausedUntil === null || kept.pausedUntil > pausedUntil)) pausedUntil = kept.pausedUntil;
    const fresh = lastGood !== null && kept.at !== null && at - kept.at >= 0 && at - kept.at < everyMs;
    const paused = pausedUntil !== null && at < pausedUntil;
    if (!fresh && !paused) return readOnce();
    if (paused && lastGood === null) current = { ...nothingYet, source: { state: "failed", why: githubWhys.waiting } };
    return current;
  };

  return {
    read: () => current,
    refresh,
    start() {
      if (timer !== null) return;
      void begin(firstRound);
      timer = setInterval(() => void refresh(), everyMs);
      timer.unref?.();
    },
    stop() {
      if (timer !== null) clearInterval(timer);
      timer = null;
    },
  };
}
