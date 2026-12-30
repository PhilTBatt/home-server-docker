import { readFile, rename, writeFile } from "node:fs/promises";
import { dayBefore } from "../events/feed.js";
import { codeSuites, readSuites } from "../wall/code.js";
import { clockText, londonNow } from "../trains/alerts.js";
import type { Notification } from "../notify/notifier.js";
import { choresLockedWhy, pickUpMs, runningSlackMs, type ChoreResult, type Chores } from "./chores.js";
import type { NightlySettings } from "./nightly-settings.js";

export { defaultNightlyAt, readNightlyAt, type NightlySettings } from "./nightly-settings.js";

export const nightlyJob = "run-tests";
export const nightlyTickMs = 30_000;
export const startWindowMinutes = 60;
const dayMinutes = 24 * 60;
export const waitingMostMs = pickUpMs + runningSlackMs;
export const nightlyStates = ["waiting", "running", "passed", "failed", "missed"] as const;
export const missedWhys = ["busy", "runner", "refused", "unwritten", "stopped", "lost"] as const;

export type NightlyState = (typeof nightlyStates)[number];
export type MissedWhy = (typeof missedWhys)[number];
export type SuiteId = (typeof codeSuites)[number]["id"];
export type NightlyRun = { day: string; id: string | null; state: NightlyState; askedAt: string; endedAt: string | null; failed: SuiteId[]; timedOut: boolean; missed: MissedWhy | null; told: boolean };
export type NightlyView = { at: string; day: string | null; fresh: boolean; state: NightlyState | "none"; endedAt: string | null; failed: SuiteId[]; timedOut: boolean; missed: MissedWhy | null };
export type NightlyStore = { load(): Promise<NightlyRun | "missing" | null>; save(run: NightlyRun): Promise<void> };
export type NightlyLog = { info?: (fields: Record<string, unknown>, message: string) => void; warn?: (fields: Record<string, unknown>, message: string) => void };
export type Nightly = { load(now: Date): Promise<void>; tick(now: Date): Promise<void>; view(now: Date): NightlyView };

const suiteIds: readonly string[] = codeSuites.map((suite) => suite.id);
const finished: readonly NightlyState[] = ["passed", "failed", "missed"];

function isTime(value: unknown): value is string {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}

export function readRun(text: string): NightlyRun | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
  const fields = parsed as Record<string, unknown>;
  const state = nightlyStates.find((one) => one === fields.state);
  const missed = fields.missed === null ? null : missedWhys.find((one) => one === fields.missed);
  if (typeof fields.day !== "string" || !/^\d{4}-\d\d-\d\d$/.test(fields.day) || state === undefined || missed === undefined) return null;
  if (!(fields.id === null || (typeof fields.id === "string" && /^[0-9a-f]{16}$/.test(fields.id)))) return null;
  if (!isTime(fields.askedAt) || !(fields.endedAt === null || isTime(fields.endedAt)) || typeof fields.timedOut !== "boolean" || typeof fields.told !== "boolean") return null;
  if (!Array.isArray(fields.failed) || !fields.failed.every((id) => typeof id === "string" && suiteIds.includes(id))) return null;
  return { day: fields.day, id: fields.id, state, askedAt: fields.askedAt, endedAt: fields.endedAt, failed: fields.failed as SuiteId[], timedOut: fields.timedOut, missed, told: fields.told };
}

export function createNightlyStore(path: string): NightlyStore {
  return {
    async load() {
      let text: string;
      try {
        text = await readFile(path, "utf8");
      } catch (error) {
        return (error as NodeJS.ErrnoException).code === "ENOENT" ? "missing" : null;
      }
      return readRun(text);
    },
    async save(run) {
      const temporary = `${path}.tmp`;
      try {
        await writeFile(temporary, JSON.stringify(run), { mode: 0o600 });
        await rename(temporary, path);
      } catch {
        throw new Error("Couldn't save the nightly tests");
      }
    },
  };
}

export function failedSuites(result: ChoreResult): SuiteId[] {
  const suites = readSuites(result.output);
  const failing = suites.filter((suite) => suite.fail > 0).map((suite) => suite.id as SuiteId);
  if (failing.length > 0 || result.exit === 0) return failing;
  return codeSuites.filter((suite) => {
    const found = suites.find((one) => one.id === suite.id);
    return found === undefined || found.tests === 0;
  }).map((suite) => suite.id);
}

export function suiteNames(ids: readonly string[]): string {
  const names = ids.map((id) => codeSuites.find((suite) => suite.id === id)?.name ?? id);
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

const missedWords: Record<MissedWhy, string> = {
  busy: "another chore was running the whole hour",
  runner: "the chores runner didn't pick them up (is home-hub-runner@<user>.path enabled?)",
  refused: "the chores runner refused them",
  unwritten: "the request couldn't be written (is chores/requests mounted?)",
  stopped: "they stopped part-way, past their time limit",
  lost: "their result went missing",
};

export function nightlyNotification(run: NightlyRun): Notification | null {
  if (run.state === "failed") {
    const what = run.failed.length > 0 ? `${suiteNames(run.failed)} failed${run.timedOut ? ", out of time" : ""}.` : run.timedOut ? "The tests ran out of time." : "The tests didn't pass.";
    return { title: "Home Hub: last night's tests failed", message: `${what} The code page and get_nightly_tests have the counts.`, tags: "test_tube" };
  }
  if (run.state === "missed") return { title: "Home Hub: last night's tests didn't run", message: `The tests didn't run: ${run.missed === null ? "the hub was locked down" : missedWords[run.missed]}.`, tags: "test_tube" };
  return null;
}

export function createNightly(options: { settings: NightlySettings; chores: Chores; store: NightlyStore; send: (notification: Notification) => Promise<void>; log?: NightlyLog }): Nightly {
  const { settings, chores, store, send, log } = options;
  let run: NightlyRun | null = null;
  let busyDay: string | null = null;
  let locked = false;
  let ticking = false;

  const keep = async (next: NightlyRun) => {
    run = next;
    try {
      await store.save(next);
    } catch {
      log?.warn?.({ nightly: { day: next.day } }, "the nightly tests couldn't be saved");
    }
  };

  const end = async (from: NightlyRun, change: Partial<NightlyRun>, now: Date) => {
    const next = { ...from, endedAt: now.toISOString(), ...change };
    await keep(next);
    log?.info?.({ nightly: { id: next.id, state: next.state, failed: next.failed.length, timedOut: next.timedOut, missed: next.missed } }, "the nightly tests ended");
  };

  const follow = async (current: NightlyRun, now: Date) => {
    if (current.id === null) return;
    const result = await chores.result(current.id).catch(() => undefined);
    if (result === undefined) return;
    if (result === null) return end(current, { state: "missed", missed: "lost" }, now);
    if (result.state === "waiting") {
      if (now.getTime() - Date.parse(current.askedAt) > waitingMostMs) await end(current, { state: "missed", missed: "runner" }, now);
      return;
    }
    if (result.state === "dropped") return end(current, { state: "missed", missed: "runner" }, now);
    if (result.state === "refused") return end(current, { state: "missed", missed: "refused" }, now);
    if (result.state === "running") {
      const started = result.startedAt === null ? Date.parse(current.askedAt) : Date.parse(result.startedAt);
      if (now.getTime() > started + (result.limitSeconds ?? 0) * 1000 + runningSlackMs) await end(current, { state: "missed", missed: "stopped" }, now);
      else if (current.state !== "running") await keep({ ...current, state: "running" });
      return;
    }
    const passed = result.exit === 0 && result.timedOut !== true;
    await end(current, { state: passed ? "passed" : "failed", failed: passed ? [] : failedSuites(result), timedOut: result.timedOut === true, endedAt: result.endedAt ?? now.toISOString() }, now);
  };

  const tell = async (current: NightlyRun) => {
    if (current.told || !finished.includes(current.state)) return;
    const notification = nightlyNotification(current);
    if (notification !== null) {
      try {
        await send(notification);
      } catch {
        log?.warn?.({ nightly: { id: current.id, state: current.state } }, "the nightly tests' phone alert couldn't be sent, so it'll be tried again");
        return;
      }
    }
    await keep({ ...current, told: true });
    if (notification !== null) log?.info?.({ nightly: { id: current.id, state: current.state } }, "the nightly tests' phone alert was sent");
  };

  const start = async (day: string, now: Date) => {
    const asked = await chores.request(nightlyJob, now);
    const fresh: NightlyRun = { day, id: null, state: "waiting", askedAt: now.toISOString(), endedAt: null, failed: [], timedOut: false, missed: null, told: false };
    if (!("refused" in asked)) {
      busyDay = null;
      await keep({ ...fresh, id: asked.id });
      log?.info?.({ nightly: { id: asked.id, day } }, "the nightly tests were asked for");
      return;
    }
    if (asked.status === 409) {
      const lockedNow = asked.refused === choresLockedWhy;
      if (busyDay !== day || locked !== lockedNow) log?.info?.({ nightly: { day } }, lockedNow ? "the nightly tests wait: the hub is locked down" : "the nightly tests wait: another chore is going");
      busyDay = day;
      locked = lockedNow;
      return;
    }
    await end(fresh, { state: "missed", missed: "unwritten" }, now);
  };

  const expectedDay = (now: Date): string => {
    const london = londonNow(now);
    return london.minutes >= settings.at ? london.day : dayBefore(london.day);
  };

  return {
    async load(now) {
      const saved = await store.load().catch(() => null);
      if (saved === null) log?.warn?.({}, "the saved nightly tests couldn't be read, so they start fresh");
      run = saved === null || saved === "missing" ? null : saved;
      log?.info?.({ nightly: { at: clockText(settings.at), day: run?.day ?? null, state: run?.state ?? null, fresh: run !== null && run.day === expectedDay(now) } }, "the nightly tests at start");
    },
    async tick(now) {
      if (ticking) return;
      ticking = true;
      try {
        if (run !== null && !finished.includes(run.state)) await follow(run, now);
        if (run !== null) await tell(run);
        const day = expectedDay(now);
        if (run !== null && run.day === day) return;
        if ((londonNow(now).minutes - settings.at + dayMinutes) % dayMinutes >= startWindowMinutes) {
          if (busyDay === day) {
            busyDay = null;
            await end({ day, id: null, state: "missed", askedAt: now.toISOString(), endedAt: null, failed: [], timedOut: false, missed: locked ? null : "busy", told: false }, {}, now);
            if (run !== null) await tell(run);
          }
          return;
        }
        await start(day, now);
      } finally {
        ticking = false;
      }
    },
    view(now) {
      const at = clockText(settings.at);
      if (run === null) return { at, day: null, fresh: false, state: "none", endedAt: null, failed: [], timedOut: false, missed: null };
      return { at, day: run.day, fresh: run.day === expectedDay(now), state: run.state, endedAt: run.endedAt, failed: [...run.failed], timedOut: run.timedOut, missed: run.missed };
    },
  };
}
