import { randomBytes } from "node:crypto";
import { readdir, readFile, rename, stat, unlink, utimes, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { switchKeys } from "../../config.js";
import { isBluetoothJob } from "../gadgets/bluetooth.js";
import { isImageJob } from "../imagewatch/images.js";
import { isUseJob, useLimitSeconds } from "../use/jobs.js";
import { isRestartJob } from "./restart.js";
import { isPatchesJob, proofJob, proofLine } from "../roadmap/apply-jobs.js";

export const choreJobs = ["rebuild-api", "run-tests", "pull-images"] as const;
export const idPattern = /^[0-9a-f]{16}$/;
export const sessionJobPattern = /^session-(?:start|stop)-[a-z0-9-]{1,20}$/;

export const switchJobPattern = /^switch-(on|off)-([a-z-]{2,30})$/;

export function switchOfJob(job: string): { key: string; on: boolean } | null {
  const match = switchJobPattern.exec(job);
  if (match === null) return null;
  const key = match[2].toUpperCase().replace(/-/g, "_");
  return (Object.values(switchKeys) as string[]).includes(key) ? { key, on: match[1] === "on" } : null;
}

export function switchJobOf(key: string, on: boolean): string {
  return `switch-${on ? "on" : "off"}-${key.toLowerCase().replace(/_/g, "-")}`;
}

export const applyJob = "switches-apply";
export const applyMost = 20;
export const applyLine = /^[A-Z][A-Z0-9_]{1,40}=(?:on|off)$/;

export function applyLines(changes: readonly { key: string; on: boolean }[]): string[] | null {
  const lines = changes.map((change) => `${change.key}=${change.on ? "on" : "off"}`);
  const keys = changes.map((change) => change.key);
  if (lines.length < 1 || lines.length > applyMost || lines.some((line) => !applyLine.test(line)) || keys.some((key, at) => keys.indexOf(key) !== at)) return null;
  return lines;
}

export function choreJobFor(sessions: boolean, switches = false): (job: string) => boolean {
  return (job) => (choreJobs as readonly string[]).includes(job) || (sessions && sessionJobPattern.test(job)) || (switches && switchOfJob(job) !== null);
}
export const pickUpMs = 2 * 60 * 1000;
export const runningSlackMs = 2 * 60 * 1000;
const takenMs = 10 * 1000;
export const outputMostBytes = 4_000;
export const steppedAside = "another chore came first";

export type ChoreState = "waiting" | "running" | "done" | "refused" | "dropped";
export type ChoreResult = {
  id: string;
  state: ChoreState;
  job: string | null;
  exit: number | null;
  timedOut: boolean | null;
  seconds: number | null;
  startedAt: string | null;
  endedAt: string | null;
  limitSeconds: number | null;
  why: string | null;
  output: string[];
};
export type Requested = { id: string; job: string; requestedAt: string };
export type ChoreLog = {
  info?: (fields: Record<string, unknown>, message: string) => void;
  warn?: (fields: Record<string, unknown>, message: string) => void;
};
export type Chores = {
  request(job: string, now: Date): Promise<Requested | { refused: string; status: 409 | 500 }>;
  apply?(changes: readonly { key: string; on: boolean }[], now: Date): Promise<Requested | { refused: string; status: 409 | 500 }>;
  prove?(lines: readonly string[], now: Date): Promise<Requested | { refused: string; status: 409 | 500 }>;
  result(id: string, now?: Date): Promise<ChoreResult | null>;
  latest(job: string): Promise<ChoreResult | null>;
};

let paused: (() => boolean) | undefined;

export const choresLockedWhy = "the hub is locked down, so chores are paused until it's undone from the phone";

export function pauseChoresWith(next: (() => boolean) | undefined): void {
  paused = next;
}

export async function holdWaitingChores(dir: string): Promise<number> {
  const requests = join(dir, "requests");
  const names = await readdir(requests).catch(() => [] as string[]);
  let held = 0;
  for (const name of names) {
    const found = /^([0-9a-f]{16})\.job$/.exec(name);
    if (found === null) continue;
    await rename(join(requests, name), join(requests, `.held-${found[1]}`)).then(() => held++, () => undefined);
  }
  return held;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isTime(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(value) && Number.isFinite(Date.parse(value));
}

function count(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

export function readResult(id: string, text: string): Omit<ChoreResult, "output"> | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(parsed) || parsed.id !== id) return null;
  const state = (["running", "done", "refused"] as const).find((one) => one === parsed.state);
  if (state === undefined) return null;
  const job = typeof parsed.job === "string" && (choreJobFor(true, true)(parsed.job) || parsed.job === applyJob || parsed.job === "explain" || isImageJob(parsed.job) || isRestartJob(parsed.job) || isBluetoothJob(parsed.job) || isUseJob(parsed.job) || isPatchesJob(parsed.job)) ? parsed.job : null;
  return {
    id,
    state,
    job,
    exit: count(parsed.exit),
    timedOut: typeof parsed.timedOut === "boolean" ? parsed.timedOut : null,
    seconds: count(parsed.seconds),
    startedAt: isTime(parsed.startedAt) ? parsed.startedAt : null,
    endedAt: isTime(parsed.endedAt) ? parsed.endedAt : null,
    limitSeconds: count(parsed.limitSeconds),
    why: typeof parsed.why === "string" ? parsed.why.replace(/[^\x20-\x7E]/g, "").slice(0, 100) : null,
  };
}

export function outputLines(text: string): string[] {
  return Buffer.from(text, "utf8")
    .subarray(-outputMostBytes)
    .toString("utf8")
    .replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "")
    .replace(/[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u2028\u2029\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF]/g, "")
    .split("\n")
    .filter((line) => line.trim() !== "")
    .slice(-40);
}

const droppedByDir = new Map<string, Map<string, string>>();
const askedByDir = new Map<string, Map<string, number>>();
const turnByDir = new Map<string, Promise<unknown>>();
const measuredByDir = new Map<string, { id: string; job: string; at: number }>();

export function createChores(options: { dir: string; jobs?: (job: string) => boolean; apply?: boolean; makeId?: () => string; log?: ChoreLog }): Chores {
  const requests = join(options.dir, "requests");
  const results = join(options.dir, "results");
  const isJob = options.jobs ?? choreJobFor(false);
  const makeId = options.makeId ?? (() => randomBytes(8).toString("hex"));
  const dir = resolve(options.dir);
  const dropped = droppedByDir.get(dir) ?? new Map<string, string>();
  droppedByDir.set(dir, dropped);
  const asked = askedByDir.get(dir) ?? new Map<string, number>();
  askedByDir.set(dir, asked);
  const { log } = options;

  function inTurn<T>(run: () => Promise<T>): Promise<T> {
    const mine = (turnByDir.get(dir) ?? Promise.resolve()).then(run, run);
    turnByDir.set(dir, mine.catch(() => undefined));
    return mine;
  }

  async function stillWaiting(id: string, now: Date): Promise<boolean> {
    const path = join(requests, `${id}.job`);
    const made = await stat(path).then((info) => info.mtimeMs).catch(() => null);
    if (made === null) return false;
    if (now.getTime() - made < pickUpMs) return true;
    const removed = await unlink(path).then(() => true).catch(() => false);
    if (!removed) return false;
    dropped.set(id, "the runner didn't pick it up within 2 minutes: is home-hub-runner@<user>.path enabled?");
    log?.warn?.({ id, waitedSeconds: Math.round((now.getTime() - made) / 1000) }, "a chore request the runner never picked up was removed");
    return false;
  }

  async function stepAside(id: string): Promise<boolean> {
    const path = join(requests, `${id}.job`);
    const job = measuredByDir.get(dir)?.id === id ? measuredByDir.get(dir)?.job : (await readFile(path, "utf8").catch(() => "")).trim();
    if (job === undefined || !isUseJob(job)) return false;
    if (!(await unlink(path).then(() => true, () => false))) return !(await stat(path).then(() => true, () => false));
    measuredByDir.delete(dir);
    dropped.set(id, steppedAside);
    log?.info?.({ id, job }, "a measurement that was waiting made way for a chore");
    return true;
  }

  async function justTaken(now: Date): Promise<number> {
    const last = measuredByDir.get(dir);
    if (last === undefined || now.getTime() - last.at >= takenMs) return 0;
    const begun = await stat(join(results, `${last.id}.json`)).then(() => true, () => false);
    return begun ? 0 : now.getTime() + (useLimitSeconds[last.job] ?? 0) * 1000;
  }

  async function waiting(now: Date): Promise<string | null> {
    const names = (await readdir(requests).catch(() => [] as string[])).filter((name) => /^[0-9a-f]{16}\.job$/.test(name));
    for (const name of names) if (await stillWaiting(name.slice(0, 16), now)) return name.slice(0, 16);
    return null;
  }

  async function running(now: Date): Promise<Omit<ChoreResult, "output"> | null> {
    const names = (await readdir(results).catch(() => [] as string[])).filter((name) => /^[0-9a-f]{16}\.json$/.test(name));
    for (const name of names) {
      const text = await readFile(join(results, name), "utf8").catch(() => null);
      const found = text === null ? null : readResult(name.slice(0, 16), text);
      if (found === null || found.state !== "running" || found.startedAt === null) continue;
      const until = Date.parse(found.startedAt) + (found.limitSeconds ?? 0) * 1000 + runningSlackMs;
      if (until > now.getTime()) return found;
    }
    return null;
  }

  async function readFinished(): Promise<Omit<ChoreResult, "output">[]> {
    const names = (await readdir(results).catch(() => [] as string[])).filter((name) => /^[0-9a-f]{16}\.json$/.test(name));
    const read: Omit<ChoreResult, "output">[] = [];
    for (const name of names) {
      const text = await readFile(join(results, name), "utf8").catch(() => null);
      const found = text === null ? null : readResult(name.slice(0, 16), text);
      if (found !== null && found.state === "done" && found.endedAt !== null) read.push(found);
    }
    return read;
  }

  let notBegun: Promise<Omit<ChoreResult, "output">[]> | null = null;
  function finished(): Promise<Omit<ChoreResult, "output">[]> {
    notBegun ??= Promise.resolve().then(() => {
      notBegun = null;
      return readFinished();
    });
    return notBegun;
  }

  async function queue(job: string, lines: readonly string[] | null, now: Date): Promise<Requested | { refused: string; status: 409 | 500 }> {
    if (paused?.() === true) {
      log?.info?.({ job }, "chore refused: the hub is locked down");
      return { refused: choresLockedWhy, status: 409 };
    }
    if (lines === null) return { refused: "That isn't a chore", status: 409 };
    const measures = isUseJob(job);
    const pending = await waiting(now);
    if (pending !== null && (measures || !(await stepAside(pending)))) {
      log?.info?.({ job, waiting: pending }, "chore refused: one is waiting for the runner");
      return { refused: "A chore is already waiting for the runner to pick it up", status: 409 };
    }
    const busy = await running(now);
    const after = measures ? 0 : busy === null ? await justTaken(now) : busy.job !== null && isUseJob(busy.job) ? Date.parse(busy.startedAt ?? "") + (busy.limitSeconds ?? 0) * 1000 : 0;
    if (busy !== null && after === 0) {
      log?.info?.({ job, running: busy.id, runningJob: busy.job }, "chore refused: one is running");
      return { refused: `${busy.job ?? "A chore"} is already running, since ${busy.startedAt}: one at a time`, status: 409 };
    }
    const id = makeId();
    if (!idPattern.test(id)) return { refused: "That isn't a chore", status: 409 };
    const writing = join(requests, `.${id}.tmp`);
    try {
      await writeFile(writing, [job, ...lines, ""].join("\n"), { mode: 0o600, flag: "wx" });
      if (after > now.getTime()) await utimes(writing, new Date(after), new Date(after));
      await rename(writing, join(requests, `${id}.job`));
    } catch {
      await unlink(writing).catch(() => {});
      log?.warn?.({ job }, "a chore request couldn't be written");
      return { refused: "Couldn't write the request: is chores/requests there and mounted?", status: 500 };
    }
    if (measures) measuredByDir.set(dir, { id, job, at: now.getTime() });
    asked.set(id, Math.max(now.getTime(), after));
    log?.info?.({ id, job }, "chore requested");
    return { id, job, requestedAt: now.toISOString() };
  }

  return {
    request: (job, now) => inTurn(() => queue(job, isJob(job) && job !== proofJob ? [] : null, now)),
    apply: (changes, now) => inTurn(() => queue(applyJob, options.apply === true ? applyLines(changes) : null, now)),
    prove: (lines, now) => inTurn(() => queue(proofJob, isJob(proofJob) && lines.length === 3 && lines.every((line) => proofLine.test(line)) ? lines : null, now)),
    async latest(job) {
      let best: Omit<ChoreResult, "output"> | null = null;
      for (const found of await finished()) if (found.job === job && (best === null || Date.parse(found.endedAt ?? "") > Date.parse(best.endedAt ?? ""))) best = found;
      if (best === null) return null;
      const output = await readFile(join(results, `${best.id}.out`), "utf8").catch(() => "");
      return { ...best, output: outputLines(output) };
    },
    async result(id, now = new Date()) {
      if (!idPattern.test(id)) return null;
      const empty = { job: null, exit: null, timedOut: null, seconds: null, startedAt: null, endedAt: null, limitSeconds: null, why: null, output: [] };
      const text = await readFile(join(results, `${id}.json`), "utf8").catch(() => null);
      if (text !== null) {
        const found = readResult(id, text);
        if (found === null) return { ...empty, id, state: "refused", why: "the result file couldn't be read" };
        const output = await readFile(join(results, `${id}.out`), "utf8").catch(() => "");
        return { ...found, output: outputLines(output) };
      }
      if (await stillWaiting(id, now)) return { ...empty, id, state: "waiting" };
      const why = dropped.get(id);
      if (why !== undefined) return { ...empty, id, state: "dropped", why };
      const askedAt = asked.get(id);
      return askedAt !== undefined && now.getTime() - askedAt < pickUpMs + takenMs ? { ...empty, id, state: "waiting" } : null;
    },
  };
}
