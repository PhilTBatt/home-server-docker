import { isObject } from "../network/ask.js";

export const scanWorkflow = "safety.yaml";
export const scanJob = "secrets";
export const scanMissingMs = 24 * 60 * 60_000;
export const mostScanJobs = 100;

export type ScanState = "passed" | "failed" | "other";
export type RepoScan = { state: ScanState; at: string | null };
export type SecretScan = RepoScan & { repos: number };

function timeOf(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 40) return null;
  const at = Date.parse(value);
  return Number.isNaN(at) ? null : new Date(at).toISOString();
}

export function hasScan(body: unknown): boolean {
  return isObject(body) && Array.isArray(body.workflows) && body.workflows.some((one: unknown) => isObject(one) && one.path === `.github/workflows/${scanWorkflow}`);
}

export function readScanRun(body: unknown): number | null {
  if (!isObject(body) || !Array.isArray(body.workflow_runs)) return null;
  const run: unknown = body.workflow_runs[0];
  return isObject(run) && typeof run.id === "number" && Number.isSafeInteger(run.id) && run.id > 0 ? run.id : null;
}

export function readScanJob(body: unknown): RepoScan | null {
  if (!isObject(body) || !Array.isArray(body.jobs)) return null;
  const job = body.jobs.slice(0, mostScanJobs).find((one: unknown) => isObject(one) && one.name === scanJob);
  if (!isObject(job) || job.status !== "completed") return null;
  return { state: job.conclusion === "success" ? "passed" : job.conclusion === "failure" ? "failed" : "other", at: timeOf(job.completed_at) };
}

export function worstScan(scans: readonly RepoScan[]): SecretScan | null {
  for (const state of ["failed", "other", "passed"] as const) {
    const found = scans.filter((one) => one.state === state).sort((a, b) => (b.at ?? "").localeCompare(a.at ?? ""));
    if (found.length > 0) return { ...found[0], repos: scans.length };
  }
  return null;
}

export function knownScan(worst: SecretScan | null, unread: number, before: SecretScan | null): SecretScan | null {
  if (unread === 0 || worst?.state === "failed") return worst;
  if (before?.state === "failed" || worst === null) return before;
  return { ...worst, state: "other" };
}

export function keptScan(value: unknown): SecretScan | null {
  if (!isObject(value) || (value.state !== "passed" && value.state !== "failed" && value.state !== "other")) return null;
  if (value.at !== null && timeOf(value.at) !== value.at) return null;
  return typeof value.repos === "number" && Number.isInteger(value.repos) && value.repos > 0 && value.repos <= 100 ? { state: value.state, at: value.at as string | null, repos: value.repos } : null;
}
