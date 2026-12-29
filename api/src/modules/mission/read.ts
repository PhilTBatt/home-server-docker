import { constants } from "node:fs";
import { open, readdir } from "node:fs/promises";
import { taskResults, type LabTry, type MissionFiles, type Night, type NightTask, type Pulled, type TaskResult, type TryHostTest, type TryPages, type TryPatch, type TrySuite } from "./types.js";

export const defaultMissionFolder = "/var/lib/home-hub/mission";
export const mostReportBytes = 65_536;
export const mostPulledBytes = 1_024;
export const mostTries = 20;
export const mostNights = 14;
export const mostPatches = 60;
export const mostSuites = 20;
export const mostHostTests = 60;
export const mostPages = 30;
export const mostTasks = 40;
export const aheadAllowedMs = 5 * 60_000;
export const mostCount = 1_000_000;

export const tryNamePattern = /^(\d{8}T\d{6}Z)\.json$/;
export const nightNamePattern = /^(\d{4}-\d{2}-\d{2})\.json$/;
export const patchNamePattern = /^\d{1,4}[a-z0-9-]*\.patch$/;
const isoPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
const hashPattern = /^[0-9a-f]{7,40}$/;
const wordPattern = /^[a-z][a-z-]{0,39}$/;

export const missionWhys = {
  notFolder: "The lab's copied reports aren't in a plain folder",
  unreadable: "The hub couldn't read the lab's copied reports",
} as const;

export const pullWhys = ["no-settings", "no-key", "no-known-host", "unreachable", "timed-out", "lab-refused", "bad-export", "too-big", "no-room"] as const;

class Skip extends Error {}

type Fields = Record<string, unknown>;

function fieldsOf(value: unknown): Fields | null {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Fields) : null;
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= mostCount;
}

function isTime(value: unknown): value is string {
  return typeof value === "string" && isoPattern.test(value) && Number.isFinite(Date.parse(value));
}

function count(value: unknown): number {
  if (!isCount(value)) throw new Skip();
  return value;
}

function flag(value: unknown): boolean {
  if (typeof value !== "boolean") throw new Skip();
  return value;
}

function time(value: unknown, at: number): string {
  if (!isTime(value)) throw new Skip();
  const when = Date.parse(value);
  if (when - at > aheadAllowedMs) throw new Skip();
  return new Date(when).toISOString();
}

function matching(value: unknown, pattern: RegExp): string {
  if (typeof value !== "string" || !pattern.test(value)) throw new Skip();
  return value;
}

function listOf<T>(value: unknown, most: number, each: (fields: Fields) => T): T[] {
  if (!Array.isArray(value) || value.length > most) throw new Skip();
  return value.map((one) => {
    const fields = fieldsOf(one);
    if (fields === null) throw new Skip();
    return each(fields);
  });
}

function parsed(text: string): Fields {
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new Skip();
  }
  const fields = fieldsOf(body);
  if (fields === null) throw new Skip();
  return fields;
}

function patchOf(fields: Fields): TryPatch {
  return { name: matching(fields.name, patchNamePattern), applied: flag(fields.applied), files: count(fields.files), invisible: count(fields.invisible) };
}

function suiteOf(fields: Fields): TrySuite {
  return { name: matching(fields.name, /^[a-z0-9-]{1,40}$/), kind: matching(fields.kind, /^[a-z]{1,20}$/), ok: flag(fields.ok), tests: count(fields.tests), pass: count(fields.pass), fail: count(fields.fail), cancelled: count(fields.cancelled), skipped: count(fields.skipped), seconds: count(fields.seconds) };
}

function hostTestOf(fields: Fields): TryHostTest {
  return { name: matching(fields.name, /^[a-z0-9-]{1,60}\.test\.sh$/), ok: flag(fields.ok), passed: count(fields.passed), failed: count(fields.failed), seconds: count(fields.seconds) };
}

function pagesOf(value: unknown): TryPages {
  const fields = fieldsOf(value);
  if (fields === null) throw new Skip();
  if (fields.ran === false) return { ran: false, why: matching(fields.why, wordPattern), pages: 0, shots: 0, cspErrors: 0, scriptErrors: 0 };
  if (fields.ran !== true) throw new Skip();
  const pages = listOf(fields.pages, mostPages, (page) => ({ shot: flag(page.shot), cspErrors: count(page.cspErrors), scriptErrors: count(page.scriptErrors) }));
  return { ran: true, why: null, pages: pages.length, shots: pages.filter((page) => page.shot).length, cspErrors: pages.reduce((sum, page) => sum + page.cspErrors, 0), scriptErrors: pages.reduce((sum, page) => sum + page.scriptErrors, 0) };
}

export function parseLabTry(text: string, id: string, at: number): LabTry | null {
  try {
    const fields = parsed(text);
    if (fields.kind !== "lab-try" || fields.version !== 1 || fields.id !== id) return null;
    const stoppedAt = fields.stoppedAt === null ? null : matching(fields.stoppedAt, patchNamePattern);
    return {
      id,
      startedAt: time(fields.startedAt, at),
      finishedAt: time(fields.finishedAt, at),
      seconds: count(fields.seconds),
      ok: flag(fields.ok),
      base: matching(fields.base, hashPattern).slice(0, 7),
      head: matching(fields.head, hashPattern).slice(0, 7),
      stoppedAt,
      patches: listOf(fields.patches, mostPatches, patchOf),
      suites: listOf(fields.suites, mostSuites, suiteOf),
      hostTests: listOf(fields.hostTests, mostHostTests, hostTestOf),
      pages: pagesOf(fields.rehearsal),
    };
  } catch {
    return null;
  }
}

function nullable<T>(value: unknown, read: (value: unknown) => T): T | null {
  return value === null || value === undefined ? null : read(value);
}

function costOf(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 1000) throw new Skip();
  return Math.round(value * 100) / 100;
}

function taskOf(fields: Fields): NightTask {
  if (typeof fields.result !== "string" || !(taskResults as readonly string[]).includes(fields.result)) throw new Skip();
  return {
    task: matching(fields.task, /^\d{1,4}$/),
    result: fields.result as TaskResult,
    base: fields.base === "" ? "" : matching(fields.base, hashPattern).slice(0, 7),
    commits: count(fields.commits),
    files: count(fields.files),
    loose: count(fields.loose),
    invisible: nullable(fields.invisible, count),
    minutes: count(fields.minutes),
    turns: nullable(fields.turns, count),
    costUsd: nullable(fields.costUsd, costOf),
  };
}

export function parseNight(text: string, day: string, at: number): Night | null {
  try {
    const fields = parsed(text);
    if (fields.night !== day) return null;
    if (fields.result === "refused") return { night: day, startedAt: time(fields.started, at), endedAt: null, result: "refused", why: matching(fields.why, wordPattern), waiting: 0, tasks: [] };
    if (fields.result !== "ran") return null;
    return { night: day, startedAt: time(fields.started, at), endedAt: time(fields.ended, at), result: "ran", why: null, waiting: count(fields.waiting), tasks: listOf(fields.tasks, mostTasks, taskOf) };
  } catch {
    return null;
  }
}

export function parsePulled(text: string, at: number): Pulled | null {
  try {
    const fields = parsed(text);
    const pulledAt = time(fields.at, at);
    if (fields.ok === true) return { at: pulledAt, ok: true, why: null, tries: count(fields.tries), nights: count(fields.nights) };
    if (fields.ok !== false || typeof fields.why !== "string" || !(pullWhys as readonly string[]).includes(fields.why)) return null;
    return { at: pulledAt, ok: false, why: fields.why, tries: 0, nights: 0 };
  } catch {
    return null;
  }
}

async function readSmall(path: string, most: number): Promise<string | null> {
  let handle;
  try {
    handle = await open(path, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW);
  } catch {
    return null;
  }
  try {
    const facts = await handle.stat();
    if (!facts.isFile() || facts.size > most) return null;
    const buffer = Buffer.alloc(most + 1);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    if (bytesRead > most) return null;
    return buffer.subarray(0, bytesRead).toString("utf8");
  } catch {
    return null;
  } finally {
    await handle.close().catch(() => undefined);
  }
}

async function namesIn(folder: string, pattern: RegExp, most: number): Promise<{ names: string[]; skipped: number } | null> {
  let entries;
  try {
    entries = await readdir(folder, { withFileTypes: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
  const names = entries
    .filter((entry) => pattern.test(entry.name))
    .map((entry) => entry.name)
    .sort()
    .reverse();
  return { names: names.slice(0, most), skipped: entries.filter((entry) => !pattern.test(entry.name) && !entry.name.startsWith(".")).length };
}

export async function readMissionFiles(folder: string, at: number): Promise<MissionFiles> {
  const empty: MissionFiles = { source: { state: "empty", why: null }, pulled: null, tries: [], nights: [], skipped: 0 };
  let top;
  try {
    top = await readdir(folder, { withFileTypes: true });
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT") return empty;
    if (code === "ENOTDIR") return { ...empty, source: { state: "failed", why: missionWhys.notFolder } };
    return { ...empty, source: { state: "failed", why: missionWhys.unreadable } };
  }
  try {
    const pulledText = top.some((entry) => entry.name === "pulled.json") ? await readSmall(`${folder}/pulled.json`, mostPulledBytes) : null;
    const pulled = pulledText === null ? null : parsePulled(pulledText, at);
    let skipped = pulledText !== null && pulled === null ? 1 : 0;
    const tries: LabTry[] = [];
    const tryNames = await namesIn(`${folder}/lab-try`, tryNamePattern, mostTries);
    skipped += tryNames?.skipped ?? 0;
    for (const name of tryNames?.names ?? []) {
      const text = await readSmall(`${folder}/lab-try/${name}`, mostReportBytes);
      const one = text === null ? null : parseLabTry(text, name.slice(0, -5), at);
      if (one === null) skipped++;
      else tries.push(one);
    }
    const nights: Night[] = [];
    const nightNames = await namesIn(`${folder}/overnight`, nightNamePattern, mostNights);
    skipped += nightNames?.skipped ?? 0;
    for (const name of nightNames?.names ?? []) {
      const text = await readSmall(`${folder}/overnight/${name}`, mostReportBytes);
      const one = text === null ? null : parseNight(text, name.slice(0, -5), at);
      if (one === null) skipped++;
      else nights.push(one);
    }
    const nothing = pulled === null && tries.length === 0 && nights.length === 0 && skipped === 0;
    return { source: nothing ? { state: "empty", why: null } : { state: "ok", why: null }, pulled, tries, nights, skipped };
  } catch {
    return { ...empty, source: { state: "failed", why: missionWhys.unreadable } };
  }
}
