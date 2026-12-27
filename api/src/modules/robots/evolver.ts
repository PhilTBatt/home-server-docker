import { cappedJson } from "../../capped.js";
import { limits, readRun, type Run } from "./evolve.js";
import type { Robot } from "./model.js";

export const evolverUrl = "http://robots:8080";
export const evolverWaitMs = 8_000;
export const taskWaitMs = 70_000;
export const taskMostBytes = 4 * 1024 * 1024;
export const wordMostBytes = 64 * 1024;

export type JobState = { id: string; until: number; gen: number | null; done: string | null; paused: boolean; rss: number; ms: number; run: Run | null };
export type EvolverTask = { kind: "replay"; robot: Robot; goal: string; every: number } | { kind: "attempt"; robot: Robot; challenge: string } | { kind: "gait"; robot: Robot; walkers: boolean[] };
export type Evolver = {
  state(after: number): Promise<{ job: JobState | null } | null>;
  begin(id: string, base: Robot, run: Run, until: number): Promise<"started" | "busy" | "down">;
  stop(): Promise<{ job: JobState | null } | null>;
  forget(): Promise<void>;
  pause(paused: boolean): Promise<boolean>;
  task(task: EvolverTask): Promise<Record<string, unknown> | null>;
};

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function readJob(value: unknown): { job: JobState | null } | null {
  if (!isObject(value)) return null;
  if (value.job === null) return { job: null };
  const job = value.job;
  if (!isObject(job) || typeof job.id !== "string" || !/^[0-9a-f]{8}$/.test(job.id) || typeof job.until !== "number" || typeof job.paused !== "boolean") return null;
  if ((job.gen !== null && typeof job.gen !== "number") || (job.done !== null && typeof job.done !== "string") || typeof job.rss !== "number" || typeof job.ms !== "number") return null;
  let run: Run | null = null;
  if (job.run !== null) {
    run = readRun(job.run);
    if (run === null) return null;
  }
  return { job: { id: job.id, until: job.until, gen: job.gen, done: job.done === null ? null : job.done.slice(0, 120), paused: job.paused, rss: job.rss, ms: job.ms, run } };
}

export function createEvolver(options: { url?: string; fetcher?: typeof fetch } = {}): Evolver {
  const url = options.url ?? evolverUrl;
  const fetcher = options.fetcher ?? fetch;
  const call = async (method: string, path: string, body?: unknown, most = wordMostBytes, waitMs = evolverWaitMs): Promise<{ status: number; json: unknown } | null> => {
    try {
      const response = await fetcher(`${url}${path}`, { method, signal: AbortSignal.timeout(waitMs), headers: body === undefined ? {} : { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
      return { status: response.status, json: await cappedJson(response, most).catch(() => null) };
    } catch {
      return null;
    }
  };
  return {
    async state(after) {
      const got = await call("GET", `/job?after=${Math.trunc(after)}`, undefined, limits.bytes);
      return got === null || got.status !== 200 ? null : readJob(got.json);
    },
    async begin(id, base, run, until) {
      const got = await call("POST", "/job", { id, base, run, until });
      return got === null ? "down" : got.status === 202 ? "started" : got.status === 409 ? "busy" : "down";
    },
    async stop() {
      const got = await call("POST", "/job/stop", {}, limits.bytes);
      return got === null || got.status !== 200 ? null : readJob(got.json);
    },
    async forget() {
      await call("POST", "/job/forget", {});
    },
    async pause(paused) {
      const got = await call("POST", paused ? "/job/pause" : "/job/resume", {});
      return got !== null && got.status === 200 && isObject(got.json) && got.json.changed === true;
    },
    async task(task) {
      const got = await call("POST", "/task", { task }, taskMostBytes, taskWaitMs);
      return got === null || got.status !== 200 || !isObject(got.json) ? null : got.json;
    },
  };
}
