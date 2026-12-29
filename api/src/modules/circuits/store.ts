import { randomBytes } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { nameOrder } from "../../name-order.js";
import { saveAtomically } from "../auth/sessions.js";
import { readName } from "../parts/drawer.js";
import { applyOps, readCircuit, type Circuit, type Op } from "./model.js";
import { cutWhole } from "../../unseen.js";

export type By = "phone" | "jarvis" | "claude";
export type Saved = { id: string; name: string; rev: number; changed: string; by: By; circuit: Circuit };
export type Summary = { id: string; name: string; rev: number; changed: string; by: By; parts: number; wires: number };
export type CircuitsState = { circuits: Saved[]; open: string | null; lessons: string[] };
export type CircuitsView = { circuits: Summary[]; open: string | null; lessons: string[]; most: number };
export type CircuitsNote = (facts: Record<string, string | number>, line: string) => void;
export type OpsDone = { saved: Saved; made: string[]; before: Circuit } | { problem: string };

export const circuitsFile = "/data/circuits.json";
export const mostCircuits = 30;
export const mostLessons = 100;
export const circuitsFileMostBytes = 2 * 1024 * 1024;
export const circuitIdPattern = /^[0-9a-f]{8}$/;
export const lessonPattern = /^[a-z0-9-]{1,32}$/;

const atPattern = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
const savedKeys = "by,changed,circuit,id,name,rev";
const fileKeys = "circuits,lessons,open";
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
  if (typeof value.id !== "string" || !circuitIdPattern.test(value.id)) return null;
  const name = readName(value.name);
  if (name === null || name !== value.name) return null;
  if (typeof value.rev !== "number" || !Number.isSafeInteger(value.rev) || value.rev < 1) return null;
  if (typeof value.changed !== "string" || !atPattern.test(value.changed) || !Number.isFinite(Date.parse(value.changed))) return null;
  if (typeof value.by !== "string" || !writers.includes(value.by)) return null;
  const read = readCircuit(value.circuit);
  if ("problem" in read) return null;
  return { id: value.id, name, rev: value.rev, changed: value.changed, by: value.by as By, circuit: read.circuit };
}

export function readCircuitsFile(text: string): CircuitsState | null {
  if (Buffer.byteLength(text) > circuitsFileMostBytes) return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(value) || Object.keys(value).sort().join(",") !== fileKeys || !Array.isArray(value.circuits) || value.circuits.length > mostCircuits) return null;
  const circuits: Saved[] = [];
  const ids = new Set<string>();
  for (const one of value.circuits as unknown[]) {
    const saved = readSaved(one);
    if (saved === null || ids.has(saved.id)) return null;
    ids.add(saved.id);
    circuits.push(saved);
  }
  if (value.open !== null && (typeof value.open !== "string" || !ids.has(value.open))) return null;
  const lessons = readLessons(value.lessons);
  if (lessons === null) return null;
  return { circuits, open: value.open, lessons };
}

export function summaryOf(saved: Saved): Summary {
  return { id: saved.id, name: saved.name, rev: saved.rev, changed: saved.changed, by: saved.by, parts: saved.circuit.parts.length, wires: saved.circuit.wires.length };
}

export function circuitsView(state: CircuitsState): CircuitsView {
  const circuits = [...state.circuits].sort((a, b) => nameOrder(a.name, b.name) || a.id.localeCompare(b.id)).map(summaryOf);
  return { circuits, open: state.open, lessons: [...state.lessons], most: mostCircuits };
}

export function copyName(name: string, taken: readonly string[]): string {
  const base = cutWhole(`Copy of ${name}`, 40).trimEnd();
  if (!taken.includes(base)) return base;
  for (let n = 2; ; n += 1) {
    const end = ` ${n}`;
    const next = `${cutWhole(base, 40 - end.length).trimEnd()}${end}`;
    if (!taken.includes(next)) return next;
  }
}

export const circuitsFileBad = { error: "The saved circuits' file can't be read, so nothing changes until /data/circuits.json is fixed or removed", damaged: true };

export class CircuitsFileBad extends Error {
  constructor() {
    super("the saved circuits' file is bad");
  }
}

export class CircuitsFull extends Error {
  constructor() {
    super("the saved circuits are full");
  }
}

export class Stale extends Error {
  constructor(readonly current: Saved) {
    super("that circuit has changed since it was read");
  }
}

export type CircuitStore = {
  list(): Promise<CircuitsView>;
  things(): Promise<{ id: string; name: string; changed: string }[]>;
  get(id: string): Promise<Saved | null>;
  opened(): Promise<Saved | null>;
  damaged(): Promise<boolean>;
  add(name: string, circuit: Circuit, by: By, at: Date, own?: string): Promise<Saved>;
  save(id: string, fields: { name?: string; circuit?: Circuit }, rev: number, by: By, at: Date): Promise<Saved | null>;
  copy(id: string, at: Date): Promise<Saved | null>;
  remove(id: string): Promise<boolean>;
  setOpen(id: string | null): Promise<boolean>;
  ops(id: string, ops: readonly Op[], by: By, at: Date): Promise<OpsDone | null>;
  setLessons(ids: readonly string[]): Promise<string[]>;
  kept(): Promise<{ items: number; oldest: string | null }>;
  forget(): Promise<number>;
};

export function createCircuitStore(options: { file?: string; note?: CircuitsNote; save?: (file: string, text: string) => Promise<void>; newId?: () => string } = {}): CircuitStore {
  const file = options.file ?? circuitsFile;
  const newId = options.newId ?? (() => randomBytes(4).toString("hex"));
  const save =
    options.save ??
    (async (path: string, text: string) => {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      await saveAtomically(path, text);
    });
  const nothing: CircuitsState = { circuits: [], open: null, lessons: [] };
  let state: CircuitsState | null = null;
  let bad = false;
  let queue: Promise<unknown> = Promise.resolve();
  const loaded = async (): Promise<CircuitsState> => {
    if (state !== null) return state;
    let text: string | null = null;
    let unreadable = false;
    try {
      text = await readFile(file, "utf8");
    } catch (error) {
      unreadable = (error as NodeJS.ErrnoException).code !== "ENOENT";
    }
    const read = text === null ? nothing : readCircuitsFile(text);
    if (unreadable || read === null) {
      if (!bad) options.note?.({ event: unreadable ? "unreadable" : "bad file" }, "the saved circuits' file couldn't be read, so it shows empty and changes nothing until it's fixed");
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
  const writable = async (): Promise<CircuitsState> => {
    const now = await loaded();
    if (bad) throw new CircuitsFileBad();
    return now;
  };
  const keep = async (next: CircuitsState): Promise<void> => {
    await save(file, `${JSON.stringify(next)}\n`);
    state = next;
  };
  const swapped = (before: CircuitsState, saved: Saved): CircuitsState => ({ ...before, circuits: before.circuits.map((one) => (one.id === saved.id ? saved : one)) });
  const fresh = (before: CircuitsState): string => {
    let id = newId();
    while (before.circuits.some((one) => one.id === id)) id = newId();
    return id;
  };
  return {
    list() {
      return inTurn(async () => circuitsView(await loaded()));
    },
    things() {
      return inTurn(async () => (await writable()).circuits.map((one) => ({ id: one.id, name: one.name, changed: one.changed })));
    },
    get(id) {
      return inTurn(async () => (await loaded()).circuits.find((one) => one.id === id) ?? null);
    },
    opened() {
      return inTurn(async () => {
        const now = await loaded();
        return now.circuits.find((one) => one.id === now.open) ?? null;
      });
    },
    damaged() {
      return inTurn(async () => {
        await loaded();
        return bad;
      });
    },
    add(name, circuit, by, at, own) {
      return inTurn(async () => {
        const before = await writable();
        const mine = own === undefined ? undefined : before.circuits.find((one) => one.id === own);
        if (mine !== undefined) {
          if (mine.name === name && isDeepStrictEqual(mine.circuit, circuit)) return mine;
          if (mine.rev !== 1) throw new Stale(mine);
          const again: Saved = { ...mine, name, rev: mine.rev + 1, changed: at.toISOString(), by, circuit };
          await keep(swapped(before, again));
          return again;
        }
        if (before.circuits.length >= mostCircuits) throw new CircuitsFull();
        const saved: Saved = { id: own ?? fresh(before), name, rev: 1, changed: at.toISOString(), by, circuit };
        await keep({ ...before, circuits: [...before.circuits, saved] });
        return saved;
      });
    },
    save(id, fields, rev, by, at) {
      return inTurn(async () => {
        const before = await writable();
        const old = before.circuits.find((one) => one.id === id);
        if (old === undefined) return null;
        if (old.rev !== rev) throw new Stale(old);
        const saved: Saved = { id, name: fields.name ?? old.name, rev: old.rev + 1, changed: at.toISOString(), by, circuit: fields.circuit ?? old.circuit };
        await keep(swapped(before, saved));
        return saved;
      });
    },
    copy(id, at) {
      return inTurn(async () => {
        const before = await writable();
        const old = before.circuits.find((one) => one.id === id);
        if (old === undefined) return null;
        if (before.circuits.length >= mostCircuits) throw new CircuitsFull();
        const saved: Saved = { id: fresh(before), name: copyName(old.name, before.circuits.map((one) => one.name)), rev: 1, changed: at.toISOString(), by: "phone", circuit: old.circuit };
        await keep({ ...before, circuits: [...before.circuits, saved] });
        return saved;
      });
    },
    remove(id) {
      return inTurn(async () => {
        const before = await writable();
        if (!before.circuits.some((one) => one.id === id)) return false;
        await keep({ ...before, circuits: before.circuits.filter((one) => one.id !== id), open: before.open === id ? null : before.open });
        return true;
      });
    },
    setOpen(id) {
      return inTurn(async () => {
        const before = await writable();
        if (id !== null && !before.circuits.some((one) => one.id === id)) return false;
        if (before.open !== id) await keep({ ...before, open: id });
        return true;
      });
    },
    ops(id, ops, by, at) {
      return inTurn(async () => {
        const before = await writable();
        const old = before.circuits.find((one) => one.id === id);
        if (old === undefined) return null;
        const done = applyOps(old.circuit, ops);
        if ("problem" in done) return done;
        const saved: Saved = { ...old, rev: old.rev + 1, changed: at.toISOString(), by, circuit: done.circuit };
        await keep(swapped(before, saved));
        return { saved, made: done.made, before: old.circuit };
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
        return { items: now.circuits.length, oldest: now.circuits.length === 0 ? null : (now.circuits.map((one) => one.changed).sort()[0] ?? null) };
      });
    },
    forget() {
      return inTurn(async () => {
        const gone = (await loaded()).circuits.length;
        await save(file, `${JSON.stringify(nothing)}\n`);
        state = { circuits: [], open: null, lessons: [] };
        bad = false;
        options.note?.({ event: "forgotten", gone }, "every saved circuit was forgotten");
        return gone;
      });
    },
  };
}
