import { mkdir, readFile, rename, rm } from "node:fs/promises";
import { dirname } from "node:path";
import { asideAt } from "../../aside.js";
import { saveAtomically } from "../auth/sessions.js";
import { readCircuit, type Circuit } from "../circuits/model.js";
import { readName } from "../parts/drawer.js";
import { bytesOn, type PersonalStore } from "../privacy/stores.js";
import { mostWrong, wrongMost, type Walk } from "./walk.js";

export type Build = { id: string; title: string; step: string; index: number; of: number; at: string; circuit: Circuit | null; coded: boolean; order: string[] | null; wrong: string[] };
export type BuildsNote = (facts: Record<string, string | number>, line: string) => void;
export type BuildStore = {
  list(): Promise<Build[]>;
  keep(build: Build): Promise<boolean>;
  drop(id: string): Promise<void>;
  forget(): Promise<void>;
  damaged(): Promise<boolean>;
  aside?(): Promise<string | null>;
};

export const buildsFile = "/data/bench-builds.json";
export const mostBuilds = 5;
export const mostSteps = 240;
export const buildsFileMostBytes = 1024 * 1024;

const buildKeys = "at,circuit,coded,id,index,of,order,step,title,wrong";
const guideIdPattern = /^[a-z][a-z0-9-]{0,59}$/;
const stepIdPattern = /^[a-z][a-z0-9-]{0,39}$/;
const atPattern = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
const unseen = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function wholeIn(value: unknown, least: number, most: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= least && value <= most;
}

function strings(value: unknown, most: number, fits: (one: string) => boolean): value is string[] {
  return Array.isArray(value) && value.length <= most && value.every((one) => typeof one === "string" && fits(one));
}

export function readBuild(value: unknown): Build | null {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== buildKeys) return null;
  const { id, title, step, index, of, at, circuit, coded, order, wrong } = value;
  if (typeof id !== "string" || !guideIdPattern.test(id) || readName(title) !== title || typeof title !== "string") return null;
  if (typeof step !== "string" || !stepIdPattern.test(step) || !wholeIn(of, 1, mostSteps) || !wholeIn(index, 0, of - 1)) return null;
  if (typeof at !== "string" || !atPattern.test(at) || !Number.isFinite(Date.parse(at)) || typeof coded !== "boolean") return null;
  if (order !== null && (!strings(order, mostSteps, (one) => stepIdPattern.test(one)) || new Set(order).size !== order.length)) return null;
  if (!strings(wrong, mostWrong, (one) => one.length >= 1 && one.length <= wrongMost && !unseen.test(one))) return null;
  if (circuit === null) return { id, title, step, index, of, at, circuit: null, coded, order, wrong };
  const read = readCircuit(circuit);
  return "problem" in read || read.circuit.code !== "" ? null : { id, title, step, index, of, at, circuit: read.circuit, coded, order, wrong };
}

export function readBuildsFile(text: string): Build[] | null {
  if (Buffer.byteLength(text) > buildsFileMostBytes) return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(value) || Object.keys(value).join(",") !== "builds" || !Array.isArray(value.builds) || value.builds.length > mostBuilds) return null;
  const builds = value.builds.map(readBuild);
  if (builds.some((one) => one === null)) return null;
  const read = builds as Build[];
  return new Set(read.map((one) => one.id)).size === read.length ? read : null;
}

export function createBuildStore(options: { file?: string; note?: BuildsNote; save?: (file: string, text: string) => Promise<void> } = {}): BuildStore {
  const file = options.file ?? buildsFile;
  const save =
    options.save ??
    (async (path: string, text: string) => {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      await saveAtomically(path, text);
    });
  let held: Build[] | null = null;
  let bad = false;
  let queue: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };
  const unread = (event: string): Build[] => {
    if (!bad) options.note?.({ event }, "the half-done builds' file couldn't be read, so none can be carried on and nothing is saved over it");
    bad = true;
    return [];
  };
  const loaded = async (): Promise<Build[]> => {
    if (held !== null) return held;
    let text: string | null = null;
    try {
      text = await readFile(file, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") return unread("unreadable");
    }
    const read = text === null ? [] : readBuildsFile(text);
    if (read === null) {
      try {
        await rename(file, `${file}.bad`);
      } catch {
        return unread("bad file");
      }
      options.note?.({ event: "bad file" }, "the half-done builds' file wasn't the right shape, so it's kept as .bad and they start again");
    }
    bad = false;
    held = read ?? [];
    return held;
  };
  const put = async (builds: Build[]): Promise<boolean> => {
    if (bad) return false;
    await save(file, `${JSON.stringify({ builds })}\n`);
    held = builds;
    return true;
  };
  return {
    list: () => inTurn(async () => [...(await loaded())].sort((a, b) => b.at.localeCompare(a.at))),
    keep: (build) =>
      inTurn(async () => {
        const now = await loaded();
        const kept = readBuild(JSON.parse(JSON.stringify(build)));
        if (kept === null) return false;
        return put([kept, ...now.filter((one) => one.id !== kept.id)].sort((a, b) => b.at.localeCompare(a.at)).slice(0, mostBuilds));
      }),
    drop: (id) =>
      inTurn(async () => {
        const now = await loaded();
        if (now.some((one) => one.id === id)) await put(now.filter((one) => one.id !== id));
      }),
    forget: () =>
      inTurn(async () => {
        await save(file, `${JSON.stringify({ builds: [] })}\n`);
        await rm(`${file}.bad`, { force: true });
        held = [];
        bad = false;
        options.note?.({ event: "forgotten" }, "every half-done build was forgotten");
      }),
    aside: () => asideAt(file),
    damaged: () =>
      inTurn(async () => {
        await loaded();
        return bad;
      }),
  };
}

export function buildsStore(store: BuildStore, walk: Pick<Walk, "drop">, file = buildsFile): PersonalStore {
  return {
    id: "bench-builds",
    title: "Builds you've started",
    holds: "Each build walk-through you've begun and not finished: its name, the step you're on, the circuit as it was when you started and what you've had to put right so far. Never a picture",
    kept: `Until you finish it or forget them here, the last ${mostBuilds} (bench-builds.json). Forgetting closes the one that's open too`,
    place: "disk",
    async count() {
      const builds = await store.list().catch(() => null);
      return { items: builds === null || (await store.damaged()) ? null : builds.length, unit: "builds", bytes: await bytesOn([file, `${file}.bad`]), oldest: builds?.[builds.length - 1]?.at ?? null };
    },
    async forget() {
      walk.drop();
      await store.forget();
      return "forgot";
    },
  };
}
