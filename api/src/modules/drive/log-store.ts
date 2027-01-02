import { mkdir, open, readdir, readFile, unlink } from "node:fs/promises";
import { join } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import { dataDir } from "../modes/setup.js";
import { bytesOn, leftOn, type PersonalStore } from "../privacy/stores.js";
import { filmsFolder, type FilmStore } from "./film.js";
import { raceFile, type RaceStore } from "./race-store.js";
import type { DriveLog, LogBody, LogHead } from "./log.js";

export const logsFolder = join(dataDir, "drive-logs");
export const mostLogs = 100;
export const headMostBytes = 4 * 1024;
export const logMostBytes = 4 * 1024 * 1024;
export const logIdPattern = /^[0-9a-f]{8}$/;

export type LogStore = {
  list(): Promise<LogHead[]>;
  get(id: string): Promise<DriveLog | null>;
  add(log: DriveLog): Promise<void>;
  remove(id: string): Promise<boolean>;
  forget(): Promise<void>;
  settled(): Promise<void>;
};

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const headKeys = "guessed,id,lengthMs,measured,pretend,robot,started,top,v,wall,wheels,why";
const measuredKeys = "back,batteryLeast,echoesHeard,gapMs,heldMs,lateMs,lost,movingMs,nearStops,nearestMm,picturesASecond,reportsASecond,sight,starting,stopping";
const guessedKeys = "distanceMm,meanMmS,topMmS,turned";
const bodyKeys = "echoes,events,eventsLeftOut,everyMs,rows";
const keysOf = (value: object): string => Object.keys(value).sort().join(",");

function measuredReads({ himselfMs = 0, ...always }: Record<string, unknown>): boolean {
  return typeof himselfMs === "number" && keysOf(always) === measuredKeys;
}

export function readHead(value: unknown): LogHead | null {
  if (!isObject(value) || keysOf(value) !== headKeys || value.v !== 1) return null;
  if (typeof value.id !== "string" || !logIdPattern.test(value.id) || typeof value.started !== "string" || !Number.isFinite(Date.parse(value.started))) return null;
  if (typeof value.lengthMs !== "number" || typeof value.robot !== "string" || typeof value.pretend !== "boolean" || typeof value.why !== "string") return null;
  if (!isObject(value.measured) || !measuredReads(value.measured) || !isObject(value.guessed) || keysOf(value.guessed) !== guessedKeys) return null;
  return value as unknown as LogHead;
}

export function readBody(value: unknown): LogBody | null {
  if (!isObject(value) || keysOf(value) !== bodyKeys) return null;
  return Array.isArray(value.rows) && Array.isArray(value.echoes) && Array.isArray(value.events) ? (value as unknown as LogBody) : null;
}

function parsed(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function firstLine(file: string): Promise<string> {
  const handle = await open(file, "r");
  try {
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(headMostBytes), 0, headMostBytes, 0);
    const end = buffer.subarray(0, bytesRead).indexOf(10);
    return end === -1 ? "" : buffer.toString("utf8", 0, end);
  } finally {
    await handle.close();
  }
}

const newestFirst = (a: LogHead, b: LogHead): number => b.started.localeCompare(a.started) || a.id.localeCompare(b.id);

export function createLogStore(options: { folder?: string; note?: (bad: number) => void; held?: () => Promise<{ has(id: string): boolean }> } = {}): LogStore {
  const folder = options.folder ?? logsFolder;
  const fileOf = (id: string): string => join(folder, `${id}.json`);
  let loading: Promise<Map<string, LogHead>> | undefined;
  let queue: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };
  const load = async (): Promise<Map<string, LogHead>> => {
    const found = new Map<string, LogHead>();
    const names = await readdir(folder).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return [];
      throw error;
    });
    let bad = 0;
    for (const name of names) {
      const id = /^([0-9a-f]{8})\.json$/.exec(name)?.[1];
      if (id === undefined) continue;
      const head = readHead(parsed(await firstLine(fileOf(id)).catch(() => "")));
      if (head === null || head.id !== id) bad += 1;
      else found.set(id, head);
    }
    if (bad > 0) options.note?.(bad);
    return found;
  };
  const loaded = (): Promise<Map<string, LogHead>> => {
    loading ??= load().catch((error: unknown) => {
      loading = undefined;
      throw error;
    });
    return loading;
  };
  const drop = async (id: string): Promise<void> => {
    await unlink(fileOf(id)).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
    });
    (await loaded()).delete(id);
  };
  return {
    async list() {
      await queue;
      return [...(await loaded()).values()].sort(newestFirst);
    },
    async get(id) {
      const head = (await loaded()).get(id);
      if (head === undefined) return null;
      const text = await readFile(fileOf(id), "utf8").catch(() => "");
      const body = readBody(parsed(text.slice(text.indexOf("\n") + 1)));
      return body === null ? null : { head, body };
    },
    add: (log) =>
      inTurn(async () => {
        const all = await loaded();
        const text = `${JSON.stringify(log.head)}\n${JSON.stringify(log.body)}\n`;
        if (Buffer.byteLength(text) > logMostBytes) throw new Error("that drive's log is too big to keep");
        await mkdir(folder, { recursive: true, mode: 0o700 });
        await saveAtomically(fileOf(log.head.id), text);
        all.set(log.head.id, log.head);
        const held = options.held === undefined ? { has: () => false } : await options.held().catch(() => ({ has: () => true }));
        for (const old of [...all.values()].filter((one) => one.pretend === log.head.pretend && one.id !== log.head.id && !held.has(one.id)).sort(newestFirst).slice(mostLogs - 1)) await drop(old.id);
      }),
    remove: (id) =>
      inTurn(async () => {
        if (!(await loaded()).has(id)) return false;
        await drop(id);
        return true;
      }),
    forget: () =>
      inTurn(async () => {
        const names = await readdir(folder).catch(() => [] as string[]);
        for (const name of names) if (/^[0-9a-f]{8}\.json/.test(name)) await unlink(join(folder, name));
        loading = undefined;
      }),
    settled: async () => {
      await queue;
    },
  };
}

export function drivesPersonal(store: LogStore, films: Pick<FilmStore, "forget">, races: Pick<RaceStore, "forget">, folders: readonly string[] = [logsFolder, filmsFolder, raceFile], on = false): PersonalStore {
  return {
    id: "drives",
    title: "Your drives with the robot",
    holds: "Each drive in drive mode: when it was, where the robot thought it was, what the controller and the distance sensor said, its delays and why it stopped. Video too, if you pressed Record, and your best laps",
    kept: `The newest ${mostLogs} with each robot, real and pretend, every one with video, until you delete them on Past drives, and a best lap with each. Forgetting here deletes it all (drive-logs, drive-films, drive-race.json)`,
    place: "disk",
    shown: () => on || leftOn(folders).length > 0,
    async count() {
      const heads = await store.list().catch(() => null);
      return { items: heads?.length ?? null, unit: "drives", bytes: await bytesOn(folders), oldest: heads?.at(-1)?.started ?? null };
    },
    async forget() {
      await films.forget();
      await races.forget();
      await store.forget();
      return "forgot";
    },
  };
}
