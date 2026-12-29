import { chmod, mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { firstLine, githubHost, githubVersion, readCapped, readRepos, waitUntil } from "../catchup/github.js";
import { londonDaysStart } from "../catchup/catchup.js";
import { GithubAskFailed, githubWhys, readRun, refusedWhy, runConclusions, runStatuses } from "../github/read.js";
import type { GithubRun } from "../github/types.js";
import { isObject } from "../network/ask.js";
import { tidyText } from "../network/network.js";
import { londonTime } from "../notify/daily.js";
import { projectKey, projectsEveryMs, projectsListEveryMs } from "./settings.js";
import { projectsCaps, projectsLimits, type ProjectCommit, type ProjectMonth, type ProjectRead, type Projects, type ProjectsRead, type ProjectsSettings, type ProjectTodo, type ProjectTodos } from "./types.js";

export type ProjectsFacts = Record<string, number | string>;
export type ProjectsOptions = { fetcher?: typeof fetch; now?: () => number; log?: (facts: ProjectsFacts) => void; everyMs?: number; listEveryMs?: number; ms?: number; folder?: string };

export const projectsCallMs = 5_000;
export const projectsReplyMostBytes = 2 * 1024 * 1024;
export const projectsAtOnce = 2;
export const projectsFolder = "/data/projects";
export const lastFile = "last.json";
export const lastReadFile = "last-read.json";
export const mostKeptBytes = 2 * 1024 * 1024;
export const todoFile = "TODO.md";
export const rawType = "application/vnd.github.raw+json";

export const projectsWhys = {
  ...githubWhys,
  notYet: "The hub is reading the projects for the first time",
  tokenRefused: "GitHub refused the token (401): check PROJECTS_GITHUB_TOKEN hasn't expired",
  oddRepo: "GitHub's answer about the repo wasn't what the hub expected",
  oddList: "GitHub's list of the repos the token can read wasn't what the hub expected",
  noneListed: "PROJECTS_GITHUB_TOKEN can't read any repos: give it some in GitHub's token settings, or list them in PROJECTS",
  oddCommits: "GitHub's list of commits wasn't what the hub expected",
  oddIssues: "GitHub's list of issues wasn't what the hub expected",
  tooBigTodo: "The repo's TODO.md is bigger than 64 KB, so it isn't read",
} as const;

const shaPattern = /^[0-9a-f]{40}$/;
const checkbox = /^\s*(?:[-*+]|\d+[.)])\s+\[([ xX])\]\s+(.*)$/;
const bullet = /^\s*(?:[-*+]|\d+[.)])\s+(.*)$/;
const fence = /^\s*(```|~~~)/;

function count(value: unknown, most: number): number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? Math.min(value, most) : 0;
}

function timeOf(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 40) return null;
  const time = Date.parse(value);
  return Number.isNaN(time) ? null : new Date(time).toISOString();
}

function whyOf(error: unknown): string {
  return error instanceof GithubAskFailed ? error.message : projectsWhys.unknown;
}

export function monthStartOf(now: Date): Date {
  return londonDaysStart(now, Number(londonTime(now).day.slice(8, 10)));
}

export type RepoFacts = { private: boolean; pushedAt: string | null; defaultBranch: string; hasIssues: boolean };

export function readRepoFacts(body: unknown, owner: string, name: string): RepoFacts {
  if (!isObject(body) || typeof body.name !== "string" || !isObject(body.owner) || typeof body.owner.login !== "string") throw new GithubAskFailed(projectsWhys.oddRepo);
  if (projectKey(body.owner.login, body.name) !== projectKey(owner, name)) throw new GithubAskFailed(projectsWhys.oddRepo);
  const branch = typeof body.default_branch === "string" && body.default_branch.length <= 100 && tidyText(body.default_branch, 100) === body.default_branch ? body.default_branch : "";
  return { private: body.private === true, pushedAt: timeOf(body.pushed_at), defaultBranch: branch, hasIssues: body.has_issues !== false };
}

function byName(a: string, b: string): number {
  const left = a.toLowerCase();
  const right = b.toLowerCase();
  return left < right ? -1 : left > right ? 1 : 0;
}

export type ListedRepo = { repo: string; private: boolean };

export function readRepoList(body: unknown): ListedRepo[] {
  if (!Array.isArray(body)) throw new GithubAskFailed(projectsWhys.oddList);
  const seen = new Set<string>();
  const found = body.slice(0, projectsCaps.listed).flatMap((entry): (ListedRepo & { pushed: number })[] => {
    if (!isObject(entry) || typeof entry.name !== "string" || !isObject(entry.owner) || typeof entry.owner.login !== "string") return [];
    const repo = `${entry.owner.login}/${entry.name}`;
    if (readRepos(repo) === null || seen.has(repo.toLowerCase())) return [];
    seen.add(repo.toLowerCase());
    const pushed = timeOf(entry.pushed_at);
    return [{ repo, private: entry.private === true, pushed: pushed === null ? 0 : Date.parse(pushed) }];
  });
  return found.sort((a, b) => b.pushed - a.pushed || byName(a.repo, b.repo)).map((one) => ({ repo: one.repo, private: one.private }));
}

export function readCommitList(body: unknown): ProjectCommit[] {
  if (!Array.isArray(body)) throw new GithubAskFailed(projectsWhys.oddCommits);
  return body.slice(0, projectsCaps.perPage).flatMap((entry): ProjectCommit[] => {
    if (!isObject(entry) || typeof entry.sha !== "string" || !shaPattern.test(entry.sha) || !isObject(entry.commit)) return [];
    const inner = entry.commit;
    const at = timeOf(isObject(inner.author) ? inner.author.date : undefined) ?? timeOf(isObject(inner.committer) ? inner.committer.date : undefined);
    return at === null ? [] : [{ sha: entry.sha.slice(0, 7), at, message: tidyText(firstLine(inner.message), projectsCaps.message) || "(no message)" }];
  });
}

export function newestCommitsFirst(commits: ProjectCommit[]): ProjectCommit[] {
  return [...commits].sort((a, b) => b.at.localeCompare(a.at) || a.sha.localeCompare(b.sha));
}

export function monthOf(commits: ProjectCommit[], now: Date, more: boolean): ProjectMonth {
  const start = monthStartOf(now).getTime();
  const month = londonTime(now).day.slice(0, 7);
  const inMonth = commits.filter((commit) => Date.parse(commit.at) >= start && Date.parse(commit.at) <= now.getTime() + 60_000);
  const days = new Set(inMonth.map((commit) => londonTime(new Date(commit.at)).day).filter((day) => day.startsWith(month)));
  return { month, days: days.size, commits: Math.min(inMonth.length, projectsLimits.commits), more };
}

export function tidyTodo(text: string): string {
  const plain = text.replace(/`([^`]*)`/g, "$1").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/(\*\*|__)(.*?)\1/g, "$2");
  return tidyText(plain.slice(0, projectsCaps.todo * 8), projectsCaps.todo);
}

export function readTodoFile(text: string): ProjectTodos {
  const lines = text.split(/\r\n|\r|\n/).slice(0, projectsCaps.todoLines);
  const boxes: string[] = [];
  const bullets: string[] = [];
  let boxed = false;
  let inFence = false;
  for (const line of lines) {
    if (fence.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const box = checkbox.exec(line);
    if (box !== null) {
      boxed = true;
      if (box[1] === " ") boxes.push(box[2]);
      continue;
    }
    const item = bullet.exec(line);
    if (item !== null) bullets.push(item[1]);
  }
  const open = (boxed ? boxes : bullets).map(tidyTodo).filter((one) => one !== "");
  const items: ProjectTodo[] = open.slice(0, projectsCaps.todos).map((one) => ({ text: one, number: null }));
  return { from: "file", count: Math.min(open.length, projectsLimits.count), more: open.length > items.length, items };
}

export function readIssues(body: unknown, next: boolean): ProjectTodos {
  if (!Array.isArray(body)) throw new GithubAskFailed(projectsWhys.oddIssues);
  const issues = body.slice(0, projectsCaps.issues).flatMap((entry): ProjectTodo[] => {
    if (!isObject(entry) || "pull_request" in entry || typeof entry.number !== "number" || !Number.isInteger(entry.number) || entry.number < 1 || entry.number > projectsLimits.count) return [];
    const title = typeof entry.title === "string" ? tidyTodo(entry.title) : "";
    return [{ text: title === "" ? "(no title)" : title, number: entry.number }];
  });
  const items = issues.slice(0, projectsCaps.todos);
  return { from: "issues", count: issues.length, more: next || issues.length > items.length || body.length > projectsCaps.issues, items };
}

export function readTests(body: unknown): { actions: boolean; tests: GithubRun | null } {
  if (!isObject(body)) throw new GithubAskFailed(projectsWhys.oddReply);
  const latest = readRun(body);
  return { actions: latest !== null || count(body.total_count, projectsLimits.count) > 0, tests: latest };
}

function isWhole(value: unknown, most: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= most;
}

function isTidy(value: unknown, most: number): value is string {
  return typeof value === "string" && value !== "" && value.length <= most && tidyText(value, most) === value;
}

function isTime(value: unknown): value is string {
  return typeof value === "string" && timeOf(value) === value;
}

function keptCommit(value: unknown): ProjectCommit | null {
  if (!isObject(value) || typeof value.sha !== "string" || !/^[0-9a-f]{7}$/.test(value.sha) || !isTime(value.at) || !isTidy(value.message, projectsCaps.message)) return null;
  return { sha: value.sha, at: value.at, message: value.message };
}

function keptTodos(value: unknown): ProjectTodos | null | undefined {
  if (value === null) return null;
  if (!isObject(value) || !["file", "issues", "none"].includes(String(value.from)) || !isWhole(value.count, projectsLimits.count) || typeof value.more !== "boolean" || !Array.isArray(value.items) || value.items.length > projectsCaps.todos) return undefined;
  const items = value.items.flatMap((one): ProjectTodo[] => (isObject(one) && isTidy(one.text, projectsCaps.todo) && (one.number === null || (isWhole(one.number, projectsLimits.count) && one.number > 0)) ? [{ text: one.text, number: one.number }] : []));
  return items.length === value.items.length ? { from: value.from as ProjectTodos["from"], count: value.count, more: value.more, items } : undefined;
}

function keptRun(value: unknown): GithubRun | null | undefined {
  if (value === null) return null;
  if (!isObject(value) || !isTidy(value.name, 60) || !(value.updatedAt === null || isTime(value.updatedAt))) return undefined;
  const status = [...runStatuses, "other" as const].find((one) => one === value.status);
  const conclusion = value.conclusion === null ? null : [...runConclusions, "other" as const].find((one) => one === value.conclusion);
  return status === undefined || conclusion === undefined ? undefined : { name: value.name, status, conclusion, updatedAt: value.updatedAt };
}

function keptMonth(value: unknown): ProjectMonth | null | undefined {
  if (value === null) return null;
  if (!isObject(value) || typeof value.month !== "string" || !/^\d{4}-\d{2}$/.test(value.month) || !isWhole(value.days, 31) || !isWhole(value.commits, projectsLimits.commits) || typeof value.more !== "boolean") return undefined;
  return { month: value.month, days: value.days, commits: value.commits, more: value.more };
}

function keptSource(value: unknown): ProjectRead["source"] {
  if (!isObject(value) || (value.state !== "failed" && value.state !== "reading")) return { state: "ok", why: null };
  return { state: value.state, why: (typeof value.why === "string" && tidyText(value.why, 200)) || projectsWhys.notYet };
}

export function keptProject(value: unknown): ProjectRead | null {
  if (!isObject(value) || typeof value.owner !== "string" || typeof value.name !== "string" || readRepos(`${value.owner}/${value.name}`) === null) return null;
  if (!(value.at === null || isTime(value.at)) || !(value.private === null || typeof value.private === "boolean") || !(value.pushedAt === null || isTime(value.pushedAt))) return null;
  if (!(value.defaultBranch === "" || isTidy(value.defaultBranch, 100)) || !(value.actions === null || typeof value.actions === "boolean")) return null;
  if (!Array.isArray(value.commits) || value.commits.length > projectsCaps.commits) return null;
  const commits = value.commits.map(keptCommit);
  const last = value.lastCommit === null ? null : keptCommit(value.lastCommit);
  const month = keptMonth(value.month);
  const todos = keptTodos(value.todos);
  const tests = keptRun(value.tests);
  if (commits.includes(null) || (last === null && value.lastCommit !== null) || month === undefined || todos === undefined || tests === undefined) return null;
  return { owner: value.owner, name: value.name, source: keptSource(value.source), at: value.at, private: value.private, pushedAt: value.pushedAt, defaultBranch: value.defaultBranch, lastCommit: last, commits: commits as ProjectCommit[], month, todos, actions: value.actions, tests };
}

export function keptProjects(value: unknown): ProjectsRead | null {
  if (!isObject(value) || !isTime(value.at) || !Array.isArray(value.projects) || value.projects.length > projectsCaps.projects) return null;
  const projects = value.projects.map(keptProject);
  if (projects.includes(null)) return null;
  return { source: keptSource(value.source), at: value.at, projects: projects as ProjectRead[] };
}

export type ProjectsKept = { at: number | null; pausedUntil: number | null; repos: string[]; listedAt: number | null };
export type ProjectsStore = { load(): Promise<{ kept: ProjectsKept; read: ProjectsRead | null }>; save(kept: ProjectsKept, read: ProjectsRead | null): Promise<void> };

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

export function createProjectsStore(folder = projectsFolder): ProjectsStore {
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
      const repos = isObject(last) && Array.isArray(last.repos) && last.repos.every((one) => typeof one === "string") ? (last.repos as string[]) : [];
      const kept: ProjectsKept = isObject(last) ? { at: instantOf(last.at), pausedUntil: instantOf(last.pausedUntil), repos, listedAt: instantOf(last.listedAt) } : { at: null, pausedUntil: null, repos: [], listedAt: null };
      return { kept, read: keptProjects(await readKept(join(folder, lastReadFile))) };
    },
    async save(kept, read) {
      if (read !== null) await write(lastReadFile, JSON.stringify(read));
      await write(lastFile, JSON.stringify({ at: kept.at === null ? null : new Date(kept.at).toISOString(), pausedUntil: kept.pausedUntil === null ? null : new Date(kept.pausedUntil).toISOString(), repos: kept.repos, ...(kept.listedAt === null ? {} : { listedAt: new Date(kept.listedAt).toISOString() }) }));
    },
  };
}

type Answer = { status: number; body: unknown; text: string; next: boolean };
type Round = { calls: number; failedParts: number };

function emptyProject(repo: string, state: "reading" | "failed", why: string): ProjectRead {
  const [owner, name] = repo.split("/");
  return { owner, name, source: { state, why }, at: null, private: null, pushedAt: null, defaultBranch: "", lastCommit: null, commits: [], month: null, todos: null, actions: null, tests: null };
}

export function createProjects(settings: ProjectsSettings, options: ProjectsOptions = {}): Projects {
  const fetcher = options.fetcher ?? fetch;
  const now = options.now ?? (() => Date.now());
  const ms = options.ms ?? projectsCallMs;
  const everyMs = options.everyMs ?? projectsEveryMs;
  const store = createProjectsStore(options.folder ?? projectsFolder);
  const listEveryMs = options.listEveryMs ?? projectsListEveryMs;
  const listing = settings.repos.length === 0;
  let repos = settings.repos.slice(0, projectsCaps.projects);
  let listedAt: number | null = null;
  const nothingYet = (state: "reading" | "failed", why: string): ProjectsRead => ({ source: { state, why }, at: null, projects: repos.map((repo) => emptyProject(repo, state, why)) });
  let current: ProjectsRead = nothingYet("reading", projectsWhys.notYet);
  let lastGoodAt: number | null = null;
  let pausedUntil: number | null = null;
  let inFlight: Promise<ProjectsRead> | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;

  const ask = async (path: string, query: Record<string, string>, round: Round, how: { raw?: boolean; allow?: number[]; most?: number } = {}): Promise<Answer> => {
    if (pausedUntil !== null && now() < pausedUntil) throw new GithubAskFailed(projectsWhys.waiting);
    round.calls++;
    const search = new URLSearchParams(query).toString();
    const url = `https://${githubHost}${path}${search === "" ? "" : `?${search}`}`;
    const headers = { accept: how.raw === true ? rawType : "application/vnd.github+json", "x-github-api-version": githubVersion, "user-agent": "home-hub", authorization: `Bearer ${settings.token}` };
    let response: Response;
    try {
      response = await fetcher(url, { headers, redirect: "error", signal: AbortSignal.timeout(ms) });
    } catch (error) {
      const cause = error instanceof Error && error.cause instanceof Error ? error.cause.message : "";
      if (cause.includes("redirect")) throw new GithubAskFailed(projectsWhys.redirect);
      const name = error instanceof Error ? error.name : "";
      throw new GithubAskFailed(name === "TimeoutError" || name === "AbortError" ? projectsWhys.slow : projectsWhys.unreachable);
    }
    if (response.status === 204 || how.allow?.includes(response.status) === true) {
      await response.body?.cancel().catch(() => undefined);
      return { status: response.status, body: null, text: "", next: false };
    }
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      const until = waitUntil(response, now());
      if (until !== null) pausedUntil = until;
      throw new GithubAskFailed(response.status === 401 ? projectsWhys.tokenRefused : refusedWhy(response), response.status);
    }
    let text: string;
    try {
      text = await readCapped(response, ms, how.most ?? projectsReplyMostBytes);
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      throw new GithubAskFailed(message === projectsWhys.tooBig ? (how.raw === true ? projectsWhys.tooBigTodo : projectsWhys.tooBig) : message.startsWith("GitHub didn't answer") ? projectsWhys.slow : projectsWhys.unreachable);
    }
    const next = /rel="next"/.test(response.headers.get("link") ?? "");
    if (how.raw === true) return { status: response.status, body: null, text, next };
    try {
      return { status: response.status, body: JSON.parse(text), text: "", next };
    } catch {
      throw new GithubAskFailed(projectsWhys.notJson);
    }
  };

  const readProject = async (repo: string, prior: ProjectRead | null, round: Round): Promise<ProjectRead> => {
    const [owner, name] = repo.split("/");
    const base = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;
    const keep = prior ?? emptyProject(repo, "reading", projectsWhys.notYet);
    let facts: RepoFacts;
    try {
      facts = readRepoFacts((await ask(base, {}, round)).body, owner, name);
    } catch (error) {
      round.failedParts++;
      return { ...keep, source: { state: "failed", why: whyOf(error) } };
    }
    const failures: string[] = [];
    const part = async <Value>(kept: Value, read: () => Promise<Value>): Promise<Value> => {
      try {
        return await read();
      } catch (error) {
        round.failedParts++;
        failures.push(whyOf(error));
        return kept;
      }
    };
    const at = new Date(now());
    const history = await part({ lastCommit: keep.lastCommit, commits: keep.commits, month: keep.month }, async () => {
      const found: ProjectCommit[] = [];
      let more = false;
      for (let page = 1; page <= projectsCaps.monthPages; page++) {
        const answer = await ask(`${base}/commits`, { since: monthStartOf(at).toISOString(), per_page: String(projectsCaps.perPage), page: String(page) }, round, { allow: [409] });
        if (answer.status === 409) break;
        found.push(...readCommitList(answer.body));
        more = answer.next;
        if (!answer.next) break;
      }
      let recent = newestCommitsFirst(found);
      if (recent.length < projectsCaps.commits && !more) {
        const answer = await ask(`${base}/commits`, { per_page: String(projectsCaps.commits) }, round, { allow: [409] });
        if (answer.status !== 409) recent = newestCommitsFirst(readCommitList(answer.body));
      }
      return { lastCommit: recent[0] ?? null, commits: recent.slice(0, projectsCaps.commits), month: monthOf(found, at, more) };
    });
    const todos = await part(keep.todos, async () => {
      const file = await ask(`${base}/contents/${todoFile}`, {}, round, { raw: true, allow: [404], most: projectsCaps.todoFileBytes });
      if (file.status !== 404) return readTodoFile(file.text);
      if (!facts.hasIssues) return { from: "none", count: 0, more: false, items: [] } satisfies ProjectTodos;
      const answer = await ask(`${base}/issues`, { state: "open", per_page: String(projectsCaps.issues) }, round);
      return readIssues(answer.body, answer.next);
    });
    const checks = facts.defaultBranch === "" ? { actions: null, tests: null } : await part({ actions: keep.actions, tests: keep.tests }, async () => {
      const answer = await ask(`${base}/actions/runs`, { per_page: "1", branch: facts.defaultBranch }, round, { allow: [404] });
      return answer.status === 404 ? { actions: false, tests: null } : readTests(answer.body);
    });
    const ok = failures.length === 0;
    return { owner, name, source: ok ? { state: "ok", why: null } : { state: "failed", why: failures[0] }, at: ok ? at.toISOString() : keep.at, private: facts.private, pushedAt: facts.pushedAt, defaultBranch: facts.defaultBranch, ...history, todos, ...checks };
  };

  const keep = async (read: ProjectsRead | null) => {
    try {
      await store.save({ at: lastGoodAt, pausedUntil, repos, listedAt }, read);
    } catch {
      return;
    }
  };

  const listFresh = (at: number): boolean => !listing || (listedAt !== null && at - listedAt >= 0 && at - listedAt < listEveryMs);

  const granted = async (repo: string, round: Round): Promise<boolean> => {
    const [owner, name] = repo.split("/");
    try {
      await ask(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/collaborators`, { per_page: "1" }, round, { allow: [200] });
      return true;
    } catch (error) {
      if (error instanceof GithubAskFailed && ((error.status === 403 && error.message === githubWhys.forbidden) || (error.status === 404 && error.message === githubWhys.notFound))) return false;
      throw error;
    }
  };

  const list = async (round: Round, started: number): Promise<string | null> => {
    if (listFresh(started)) return null;
    try {
      const listed = readRepoList((await ask("/user/repos", { sort: "pushed", per_page: String(projectsCaps.listed) }, round)).body);
      const found: string[] = [];
      for (const one of listed) {
        if (found.length >= projectsCaps.projects) break;
        if (one.private || (await granted(one.repo, round))) found.push(one.repo);
      }
      listedAt = found.length === 0 ? null : started;
      repos = found.sort(byName);
      return found.length === 0 ? projectsWhys.noneListed : null;
    } catch (error) {
      round.failedParts++;
      return whyOf(error);
    }
  };

  const readOnce = async (): Promise<ProjectsRead> => {
    const started = now();
    const pausedBefore = pausedUntil;
    const listedBefore = listedAt;
    const round: Round = { calls: 0, failedParts: 0 };
    const listWhy = await list(round, started);
    const priorOf = new Map(current.projects.map((project) => [projectKey(project.owner, project.name), project.at === null && project.lastCommit === null && project.todos === null ? null : project]));
    const read = new Array<ProjectRead>(repos.length);
    let next = 0;
    const worker = async () => {
      while (next < repos.length) {
        const at = next++;
        const [owner, name] = repos[at].split("/");
        read[at] = await readProject(repos[at], priorOf.get(projectKey(owner, name)) ?? null, round);
      }
    };
    await Promise.all(Array.from({ length: Math.min(projectsAtOnce, repos.length) }, worker));
    const failed = read.filter((project) => project.source.state === "failed");
    const anyRead = read.some((project) => project.private !== null && project.source.state === "ok");
    if (anyRead) lastGoodAt = now();
    const why = listWhy ?? failed[0]?.source.why ?? null;
    current = { source: listWhy === null && failed.length === 0 ? { state: "ok", why: null } : { state: "failed", why }, at: anyRead ? new Date(now()).toISOString() : current.at, projects: read };
    if (anyRead || pausedUntil !== pausedBefore || listedAt !== listedBefore) await keep(anyRead ? current : null);
    options.log?.({ projects: read.length, failed: failed.length, calls: round.calls, failedParts: round.failedParts, ms: Math.max(0, now() - started), state: current.source.state, ...(listing ? { listed: listWhy === null ? 1 : 0 } : {}) });
    return current;
  };

  const begin = (work: () => Promise<ProjectsRead>): Promise<ProjectsRead> => {
    if (inFlight !== null) return inFlight;
    inFlight = work().finally(() => {
      inFlight = null;
    });
    return inFlight;
  };

  const refresh = (): Promise<ProjectsRead> => begin(readOnce);

  const firstRound = async (): Promise<ProjectsRead> => {
    const { kept, read } = await store.load().catch(() => ({ kept: { at: null, pausedUntil: null, repos: [] as string[], listedAt: null }, read: null }));
    const at = now();
    if (listing && kept.listedAt !== null && kept.repos.length <= projectsCaps.projects && kept.repos.every((repo) => readRepos(repo) !== null)) {
      repos = kept.repos;
      listedAt = kept.listedAt;
      if (current.at === null) current = nothingYet("reading", projectsWhys.notYet);
    }
    const sameRepos = kept.repos.length === repos.length && kept.repos.every((repo, index) => repo.toLowerCase() === repos[index].toLowerCase());
    if (read !== null && sameRepos && read.projects.length === repos.length && read.projects.every((project, index) => projectKey(project.owner, project.name) === repos[index].toLowerCase())) current = read;
    if (lastGoodAt === null) lastGoodAt = kept.at;
    if (kept.pausedUntil !== null && kept.pausedUntil > at && (pausedUntil === null || kept.pausedUntil > pausedUntil)) pausedUntil = kept.pausedUntil;
    const fresh = read !== null && read.source.state === "ok" && read.projects.every((one) => one.source.state === "ok") && sameRepos && kept.at !== null && at - kept.at >= 0 && at - kept.at < everyMs && listFresh(at);
    const paused = pausedUntil !== null && at < pausedUntil;
    if (!fresh && !paused) return readOnce();
    if (paused && current.at === null) current = nothingYet("failed", projectsWhys.waiting);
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
