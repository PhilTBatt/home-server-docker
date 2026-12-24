import type { SecretScan } from "./secret-scan.js";
import type { SourceState } from "../beszel/types.js";

export type { SourceState };
export type GithubSettings = { on: boolean; token: string };

export type GithubLanguage = { name: string; pct: number };
export type GithubPull = { number: number; title: string; draft: boolean; byBot: boolean };
export type GithubPulls = { count: number; more: boolean; items: GithubPull[] };
export type RunStatus = "queued" | "in_progress" | "completed" | "waiting" | "requested" | "pending" | "other";
export type RunConclusion = "success" | "failure" | "cancelled" | "skipped" | "timed_out" | "action_required" | "neutral" | "stale" | "startup_failure" | "other";
export type GithubRun = { name: string; status: RunStatus; conclusion: RunConclusion | null; updatedAt: string | null };
export type GithubWeek = { start: string; total: number; days: number[] };
export type GithubDetail = { languages: GithubLanguage[] | null; pulls: GithubPulls | null; run: GithubRun | null; runKnown: boolean; weeks: GithubWeek[] | null };
export type GithubRepo = { owner: string; name: string; private: boolean; fork: boolean; archived: boolean; language: string | null; pushedAt: string | null; stars: number; openIssues: number; defaultBranch: string; description: string | null; detail: GithubDetail | null };
export type GithubYear = { weeks: GithubWeek[]; total: number; longestRunDays: number; repos: number; notReady: number };
export type GithubRead = { source: SourceState; at: string | null; login: string | null; repos: GithubRepo[]; more: boolean; languages: GithubLanguage[]; year: GithubYear | null; scan?: SecretScan };
export type Github = { read(): GithubRead; refresh(): Promise<GithubRead>; start(): void; stop(): void };

export type GithubPageRepo = { name: string | null; private: boolean; fork: boolean; archived: boolean; language: string | null; pushedAt: string | null; stars: number; openIssues: number; description: string | null; languages: GithubLanguage[] | null; pulls: { count: number; more: boolean; items: { number: number; title: string | null; draft: boolean; byBot: boolean }[] } | null; run: { name: string | null; status: RunStatus; conclusion: RunConclusion | null; updatedAt: string | null } | null; detailed: boolean };
export type GithubPage = { kind: "github"; source: SourceState; at: string | null; guest: boolean; login: string | null; repoCount: number; more: boolean; privateCount: number; repos: GithubPageRepo[]; languages: GithubLanguage[]; openPulls: number; botPulls: number; failing: number; latest: { repo: string | null; run: GithubPageRepo["run"] } | null; year: GithubYear | null };

export const githubCaps = { repos: 50, detailed: 12, owner: 39, name: 100, branch: 100, description: 100, language: 40, languages: 4, pulls: 20, title: 80, run: 60, weeks: 52, days: 7 } as const;
export const githubLimits = { day: 1_000_000, week: 1_000_000, year: 100_000_000, count: 1_000_000_000 } as const;
