import { randomBytes } from "node:crypto";
import { mkdir, readdir, readFile, unlink } from "node:fs/promises";
import { join } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import { aliveCount, bestNode, fits, limits as runLimits, readRun, type Branch, type Run, type TreeNode } from "./evolve.js";
import { readName, readRobot, type Robot } from "./model.js";

export type RunStatus = "running" | "done" | "stopped" | "failed";
export type Until = { gen: number; at: string | null };
export type RunRecord = { id: string; name: string; robot: string; robotName: string; base: Robot; parent: { run: string; node: string } | null; state: RunStatus; why: string | null; until: Until; started: string; changed: string; perMinute: number | null; memory: number | null; pinged: number | null; run: Run };
export type RunSummary = { id: string; name: string; robot: string; robotName: string; parent: { run: string; node: string } | null; goal: string; kind: string; hidden: number; bodies: boolean; seed: number; size: number; state: RunStatus; why: string | null; gen: number; until: Until; best: number | null; bestNode: string | null; alive: number; nodes: number; started: string; changed: string; perMinute: number | null; memory: number | null };
export type RunView = RunSummary & { base: Robot; tree: TreeNode[]; branches: Omit<Branch, "pool" | "ranks">[] };

export const runsFolder = "/data/robots-runs";
export const mostRuns = 24;
export const runMostBytes = runLimits.bytes;
export const runIdPattern = /^[0-9a-f]{8}$/;
export const statuses: readonly RunStatus[] = ["running", "done", "stopped", "failed"];

const atPattern = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
const recordKeys = "base,changed,id,memory,name,parent,perMinute,pinged,robot,robotName,run,started,state,until,why";
const nodePattern = /^\d{1,4}-\d{1,2}$/;
const filePattern = /^([0-9a-f]{8})\.json$/;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isAt(value: unknown): value is string {
  return typeof value === "string" && atPattern.test(value) && Number.isFinite(Date.parse(value));
}

function numberOrNull(value: unknown): value is number | null {
  return value === null || (typeof value === "number" && Number.isFinite(value));
}

export function readUntil(value: unknown): Until | null {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "at,gen") return null;
  if (typeof value.gen !== "number" || !Number.isInteger(value.gen) || value.gen < 1 || value.gen > 5000) return null;
  if (value.at !== null && !isAt(value.at)) return null;
  return { gen: value.gen, at: value.at };
}

export function readRecord(value: unknown): RunRecord | null {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== recordKeys) return null;
  if (typeof value.id !== "string" || !runIdPattern.test(value.id) || typeof value.robot !== "string" || !runIdPattern.test(value.robot)) return null;
  const name = readName(value.name);
  const robotName = readName(value.robotName);
  const base = readRobot(value.base);
  const run = readRun(value.run);
  const until = readUntil(value.until);
  if (name === null || robotName === null || "problem" in base || run === null || until === null || !fits(run, base.robot)) return null;
  if (typeof value.state !== "string" || !statuses.includes(value.state as RunStatus) || !isAt(value.started) || !isAt(value.changed)) return null;
  if ((value.why !== null && (typeof value.why !== "string" || value.why.length > 200)) || !numberOrNull(value.perMinute) || !numberOrNull(value.memory) || !numberOrNull(value.pinged)) return null;
  let parent: RunRecord["parent"] = null;
  if (value.parent !== null) {
    const from = value.parent;
    if (!isObject(from) || Object.keys(from).sort().join(",") !== "node,run" || typeof from.run !== "string" || !runIdPattern.test(from.run) || typeof from.node !== "string" || !nodePattern.test(from.node)) return null;
    parent = { run: from.run, node: from.node };
  }
  return { id: value.id, name, robot: value.robot, robotName, base: base.robot, parent, state: value.state as RunStatus, why: value.why, until, started: value.started, changed: value.changed, perMinute: value.perMinute, memory: value.memory, pinged: value.pinged, run };
}

export function summaryOfRun(record: RunRecord): RunSummary {
  const best = bestNode(record.run);
  const { goal, kind, hidden, bodies, seed, size } = record.run.settings;
  return { id: record.id, name: record.name, robot: record.robot, robotName: record.robotName, parent: record.parent, goal, kind, hidden, bodies, seed, size, state: record.state, why: record.why, gen: record.run.gen, until: record.until, best: best?.score ?? null, bestNode: best?.id ?? null, alive: aliveCount(record.run), nodes: record.run.nodes.length, started: record.started, changed: record.changed, perMinute: record.perMinute, memory: record.memory };
}

export function viewOfRun(record: RunRecord): RunView {
  return { ...summaryOfRun(record), base: record.base, tree: record.run.nodes, branches: record.run.branches.map((branch) => ({ id: branch.id, alive: branch.alive, born: branch.born, from: branch.from, best: branch.best, scores: branch.scores })) };
}

export class RunsFull extends Error {
  constructor() {
    super("the saved runs are full");
  }
}

export type RunStore = {
  list(): Promise<RunRecord[]>;
  get(id: string): Promise<RunRecord | null>;
  put(record: RunRecord): Promise<void>;
  newId(): Promise<string>;
  remove(id: string): Promise<boolean>;
  kept(): Promise<{ items: number; oldest: string | null }>;
  forget(): Promise<number>;
};

export function createRunStore(options: { folder?: string; note?: (facts: Record<string, string | number>, line: string) => void; newId?: () => string } = {}): RunStore {
  const folder = options.folder ?? runsFolder;
  const make = options.newId ?? (() => randomBytes(4).toString("hex"));
  let held: Map<string, RunRecord> | null = null;
  let queue: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };
  const gone = (name: string): Promise<void> =>
    unlink(join(folder, name)).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
    });
  const loaded = async (): Promise<Map<string, RunRecord>> => {
    if (held !== null) return held;
    const found = new Map<string, RunRecord>();
    let names: string[] = [];
    try {
      names = await readdir(folder);
    } catch {
      names = [];
    }
    let bad = 0;
    for (const name of names.sort()) {
      const id = filePattern.exec(name)?.[1];
      if (id === undefined || found.size >= mostRuns) continue;
      try {
        const text = await readFile(join(folder, name), "utf8");
        const record = Buffer.byteLength(text) > runMostBytes ? null : readRecord(JSON.parse(text));
        if (record === null || record.id !== id) bad += 1;
        else found.set(id, record);
      } catch {
        bad += 1;
      }
    }
    if (bad > 0) options.note?.({ event: "bad files", count: bad }, "some saved robot runs couldn't be read, so they're left out");
    held = found;
    return found;
  };
  return {
    async list() {
      return [...(await loaded()).values()].sort((a, b) => b.started.localeCompare(a.started) || a.id.localeCompare(b.id));
    },
    async get(id) {
      return (await loaded()).get(id) ?? null;
    },
    put: (record) =>
      inTurn(async () => {
        const all = await loaded();
        if (!all.has(record.id) && all.size >= mostRuns) throw new RunsFull();
        await mkdir(folder, { recursive: true, mode: 0o700 });
        await saveAtomically(join(folder, `${record.id}.json`), `${JSON.stringify(record)}\n`);
        all.set(record.id, record);
      }),
    async newId() {
      const all = await loaded();
      for (;;) {
        const id = make();
        if (!all.has(id)) return id;
      }
    },
    remove: (id) =>
      inTurn(async () => {
        const all = await loaded();
        if (!all.has(id)) return false;
        await gone(`${id}.json`);
        all.delete(id);
        return true;
      }),
    async kept() {
      const all = [...(await loaded()).values()];
      return { items: all.length, oldest: all.map((one) => one.started).sort()[0] ?? null };
    },
    forget: () =>
      inTurn(async () => {
        const all = await loaded();
        const count = all.size;
        const names = await readdir(folder).catch((error: NodeJS.ErrnoException) => {
          if (error.code === "ENOENT") return [];
          throw error;
        });
        for (const name of names) {
          const id = filePattern.exec(name)?.[1];
          if (id === undefined) continue;
          await gone(name);
          all.delete(id);
        }
        all.clear();
        return count;
      }),
  };
}
