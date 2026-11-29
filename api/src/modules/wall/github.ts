import { githubCaps, githubLimits, type GithubPage, type GithubPageRepo, type GithubRead, type GithubRepo, type GithubYear } from "../github/types.js";

export const failingConclusions: readonly string[] = ["failure", "timed_out", "startup_failure"];

export function githubPageRepo(repo: GithubRepo, guest: boolean): GithubPageRepo {
  const hide = guest && repo.private;
  const detail = repo.detail;
  return {
    name: hide ? null : repo.name,
    private: repo.private,
    fork: repo.fork,
    archived: repo.archived,
    language: repo.language,
    pushedAt: repo.pushedAt,
    stars: Math.min(repo.stars, githubLimits.count),
    openIssues: Math.min(repo.openIssues, githubLimits.count),
    description: hide ? null : repo.description,
    languages: detail?.languages ?? null,
    pulls: detail?.pulls == null ? null : { count: detail.pulls.count, more: detail.pulls.more, items: detail.pulls.items.slice(0, githubCaps.pulls).map((pull) => ({ number: pull.number, title: hide ? null : pull.title, draft: pull.draft, byBot: pull.byBot })) },
    run: detail?.run == null ? null : { name: hide ? null : detail.run.name, status: detail.run.status, conclusion: detail.run.conclusion, updatedAt: detail.run.updatedAt },
    detailed: detail !== null,
  };
}

export function isFailingRun(run: GithubPageRepo["run"]): boolean {
  return run !== null && run.status === "completed" && run.conclusion !== null && failingConclusions.includes(run.conclusion);
}

export function cappedYear(year: GithubYear | null): GithubYear | null {
  if (year === null) return null;
  const weeks = year.weeks.slice(-githubCaps.weeks).map((week) => ({ start: week.start, total: Math.min(week.total, githubLimits.week), days: week.days.map((day) => Math.min(day, githubLimits.day)) }));
  return { weeks, total: Math.min(year.total, githubLimits.year), longestRunDays: year.longestRunDays, repos: year.repos, notReady: year.notReady };
}

export function githubPage(read: GithubRead, guest: boolean): GithubPage {
  const repos = read.repos.slice(0, githubCaps.repos).map((repo) => githubPageRepo(repo, guest));
  const detailed = repos.filter((repo) => repo.detailed);
  const newest = detailed.find((repo) => repo.run !== null) ?? null;
  return {
    kind: "github",
    source: read.source,
    at: read.at,
    guest,
    login: guest ? null : read.login,
    repoCount: repos.length,
    more: read.more,
    privateCount: repos.filter((repo) => repo.private).length,
    repos,
    languages: read.languages.slice(0, githubCaps.languages),
    openPulls: detailed.reduce((sum, repo) => sum + (repo.pulls?.count ?? 0), 0),
    botPulls: detailed.reduce((sum, repo) => sum + (repo.pulls?.items.filter((pull) => pull.byBot).length ?? 0), 0),
    failing: detailed.filter((repo) => isFailingRun(repo.run)).length,
    latest: newest === null ? null : { repo: newest.name, run: newest.run },
    year: cappedYear(read.year),
  };
}
