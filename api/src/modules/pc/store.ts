import { randomBytes } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { nameOrder } from "../../name-order.js";
import { saveAtomically } from "../auth/sessions.js";
import { applyOps, limits, readBuild, readName, type Build, type Op } from "./model.js";
import { cutWhole } from "../../unseen.js";

export type By = "phone" | "jarvis" | "claude";
export type Saved = { id: string; name: string; rev: number; changed: string; by: By; build: Build };
export type Summary = { id: string; name: string; rev: number; changed: string; by: By; parts: number; plugs: number };
export type PcState = { builds: Saved[]; open: string | null; lessons: string[] };
export type PcView = { builds: Summary[]; open: string | null; lessons: string[]; most: number };
export type PcNote = (facts: Record<string, string | number>, line: string) => void;
export type OpsDone = { saved: Saved; made: string[]; before: Build } | { problem: string };

export const pcFile = "/data/pc.json";
export const mostBuilds = 30;
export const mostLessons = 40;
export const pcFileMostBytes = 2 * 1024 * 1024;
export const buildIdPattern = /^[0-9a-f]{8}$/;
export const lessonPattern = /^[a-z0-9-]{1,32}$/;

const atPattern = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
const savedKeys = "build,by,changed,id,name,rev";
const fileKeys = "builds,lessons,open";
const writers: readonly string[] = ["phone", "jarvis", "claude"];

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function readLessons(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length > mostLessons) return null;
  const lessons: string[] = [];
  for (const one of value as unknown[]) {
    if (typeof one !== "string" || !lessonPattern.test(one) || lessons.includes(one)) return null;
    lessons.push(one);
  }
  return lessons;
}

export function readSaved(value: unknown): Saved | null {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== savedKeys) return null;
  if (typeof value.id !== "string" || !buildIdPattern.test(value.id)) return null;
  const name = readName(value.name, limits.buildName);
  if (name === null || name !== value.name) return null;
  if (typeof value.rev !== "number" || !Number.isSafeInteger(value.rev) || value.rev < 1) return null;
  if (typeof value.changed !== "string" || !atPattern.test(value.changed) || !Number.isFinite(Date.parse(value.changed))) return null;
  if (typeof value.by !== "string" || !writers.includes(value.by)) return null;
  const read = readBuild(value.build);
  if ("problem" in read) return null;
  return { id: value.id, name, rev: value.rev, changed: value.changed, by: value.by as By, build: read.build };
}

export function readPcFile(text: string): PcState | null {
  if (Buffer.byteLength(text) > pcFileMostBytes) return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(value) || Object.keys(value).sort().join(",") !== fileKeys || !Array.isArray(value.builds) || value.builds.length > mostBuilds) return null;
  const builds: Saved[] = [];
  const ids = new Set<string>();
  for (const one of value.builds as unknown[]) {
    const saved = readSaved(one);
    if (saved === null || ids.has(saved.id)) return null;
    ids.add(saved.id);
    builds.push(saved);
  }
  if (value.open !== null && (typeof value.open !== "string" || !ids.has(value.open))) return null;
  const lessons = readLessons(value.lessons);
  if (lessons === null) return null;
  return { builds, open: value.open, lessons };
}

export function summaryOf(saved: Saved): Summary {
  return { id: saved.id, name: saved.name, rev: saved.rev, changed: saved.changed, by: saved.by, parts: saved.build.parts.length, plugs: saved.build.plugs.length };
}

export function pcView(state: PcState): PcView {
  const builds = [...state.builds].sort((a, b) => nameOrder(a.name, b.name) || a.id.localeCompare(b.id)).map(summaryOf);
  return { builds, open: state.open, lessons: [...state.lessons], most: mostBuilds };
}

export function copyName(name: string, taken: readonly string[]): string {
  const base = cutWhole(`Copy of ${name}`, limits.buildName).trimEnd();
  if (!taken.includes(base)) return base;
  for (let n = 2; ; n += 1) {
    const end = ` ${n}`;
    const next = `${cutWhole(base, limits.buildName - end.length).trimEnd()}${end}`;
    if (!taken.includes(next)) return next;
  }
}

export const pcFileBad = { error: "The saved PC builds' file can't be read, so nothing changes until /data/pc.json is fixed or removed", damaged: true };

export class PcFileBad extends Error {
  constructor() {
    super("the saved builds' file is bad");
  }
}

export class PcFull extends Error {
  constructor() {
    super("the saved builds are full");
  }
}

export class Stale extends Error {
  constructor(readonly current: Saved) {
    super("that build has changed since it was read");
  }
}

export type PcStore = {
  list(): Promise<PcView>;
  things(): Promise<Summary[]>;
  get(id: string): Promise<Saved | null>;
  opened(): Promise<Saved | null>;
  damaged(): Promise<boolean>;
  add(name: string, build: Build, by: By, at: Date, own?: string): Promise<Saved>;
  save(id: string, fields: { name?: string; build?: Build }, rev: number, by: By, at: Date): Promise<Saved | null>;
  copy(id: string, at: Date): Promise<Saved | null>;
  remove(id: string): Promise<boolean>;
  setOpen(id: string | null): Promise<boolean>;
  ops(id: string, ops: readonly Op[], by: By, at: Date): Promise<OpsDone | null>;
  setLessons(ids: readonly string[]): Promise<string[]>;
  kept(): Promise<{ items: number; oldest: string | null }>;
  forget(): Promise<number>;
};

export function createPcStore(options: { file?: string; note?: PcNote; save?: (file: string, text: string) => Promise<void>; newId?: () => string } = {}): PcStore {
  const file = options.file ?? pcFile;
  const newId = options.newId ?? (() => randomBytes(4).toString("hex"));
  const save =
    options.save ??
    (async (path: string, text: string) => {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      await saveAtomically(path, text);
    });
  const nothing: PcState = { builds: [], open: null, lessons: [] };
  let state: PcState | null = null;
  let bad = false;
  let queue: Promise<unknown> = Promise.resolve();
  const loaded = async (): Promise<PcState> => {
    if (state !== null) return state;
    let text: string | null = null;
    let unreadable = false;
    try {
      text = await readFile(file, "utf8");
    } catch (error) {
      unreadable = (error as NodeJS.ErrnoException).code !== "ENOENT";
    }
    const read = text === null ? nothing : readPcFile(text);
    if (unreadable || read === null) {
      if (!bad) options.note?.({ event: unreadable ? "unreadable" : "bad file" }, "the saved builds' file couldn't be read, so it shows empty and changes nothing until it's fixed");
      bad = true;
      return nothing;
    }
    bad = false;
    state = read;
    return state;
  };
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };
  const writable = async (): Promise<PcState> => {
    const now = await loaded();
    if (bad) throw new PcFileBad();
    return now;
  };
  const keep = async (next: PcState): Promise<void> => {
    await save(file, `${JSON.stringify(next)}\n`);
    state = next;
  };
  const swapped = (before: PcState, saved: Saved): PcState => ({ ...before, builds: before.builds.map((one) => (one.id === saved.id ? saved : one)) });
  const fresh = (before: PcState): string => {
    let id = newId();
    while (before.builds.some((one) => one.id === id)) id = newId();
    return id;
  };
  return {
    list() {
      return inTurn(async () => pcView(await loaded()));
    },
    things() {
      return inTurn(async () => pcView(await writable()).builds);
    },
    get(id) {
      return inTurn(async () => (await loaded()).builds.find((one) => one.id === id) ?? null);
    },
    opened() {
      return inTurn(async () => {
        const now = await loaded();
        return now.builds.find((one) => one.id === now.open) ?? null;
      });
    },
    damaged() {
      return inTurn(async () => {
        await loaded();
        return bad;
      });
    },
    add(name, build, by, at, own) {
      return inTurn(async () => {
        const before = await writable();
        const mine = own === undefined ? undefined : before.builds.find((one) => one.id === own);
        if (mine !== undefined) {
          if (mine.name === name && isDeepStrictEqual(mine.build, build)) return mine;
          if (mine.rev !== 1) throw new Stale(mine);
          const again: Saved = { ...mine, name, rev: mine.rev + 1, changed: at.toISOString(), by, build };
          await keep(swapped(before, again));
          return again;
        }
        if (before.builds.length >= mostBuilds) throw new PcFull();
        const saved: Saved = { id: own ?? fresh(before), name, rev: 1, changed: at.toISOString(), by, build };
        await keep({ ...before, builds: [...before.builds, saved] });
        return saved;
      });
    },
    save(id, fields, rev, by, at) {
      return inTurn(async () => {
        const before = await writable();
        const old = before.builds.find((one) => one.id === id);
        if (old === undefined) return null;
        if (old.rev !== rev) throw new Stale(old);
        const saved: Saved = { id, name: fields.name ?? old.name, rev: old.rev + 1, changed: at.toISOString(), by, build: fields.build ?? old.build };
        await keep(swapped(before, saved));
        return saved;
      });
    },
    copy(id, at) {
      return inTurn(async () => {
        const before = await writable();
        const old = before.builds.find((one) => one.id === id);
        if (old === undefined) return null;
        if (before.builds.length >= mostBuilds) throw new PcFull();
        const saved: Saved = { id: fresh(before), name: copyName(old.name, before.builds.map((one) => one.name)), rev: 1, changed: at.toISOString(), by: "phone", build: old.build };
        await keep({ ...before, builds: [...before.builds, saved] });
        return saved;
      });
    },
    remove(id) {
      return inTurn(async () => {
        const before = await writable();
        if (!before.builds.some((one) => one.id === id)) return false;
        await keep({ ...before, builds: before.builds.filter((one) => one.id !== id), open: before.open === id ? null : before.open });
        return true;
      });
    },
    setOpen(id) {
      return inTurn(async () => {
        const before = await writable();
        if (id !== null && !before.builds.some((one) => one.id === id)) return false;
        if (before.open !== id) await keep({ ...before, open: id });
        return true;
      });
    },
    ops(id, ops, by, at) {
      return inTurn(async () => {
        const before = await writable();
        const old = before.builds.find((one) => one.id === id);
        if (old === undefined) return null;
        const done = applyOps(old.build, ops);
        if ("problem" in done) return done;
        const saved: Saved = { ...old, rev: old.rev + 1, changed: at.toISOString(), by, build: done.build };
        await keep(swapped(before, saved));
        return { saved, made: done.made, before: old.build };
      });
    },
    setLessons(ids) {
      return inTurn(async () => {
        const before = await writable();
        const lessons = readLessons([...ids]);
        if (lessons === null) throw new RangeError("lessons out of shape");
        await keep({ ...before, lessons });
        return lessons;
      });
    },
    kept() {
      return inTurn(async () => {
        const now = await writable();
        return { items: now.builds.length, oldest: now.builds.length === 0 ? null : (now.builds.map((one) => one.changed).sort()[0] ?? null) };
      });
    },
    forget() {
      return inTurn(async () => {
        const gone = (await loaded()).builds.length;
        await save(file, `${JSON.stringify(nothing)}\n`);
        state = { builds: [], open: null, lessons: [] };
        bad = false;
        options.note?.({ event: "forgotten", gone }, "every saved build was forgotten");
        return gone;
      });
    },
  };
}
