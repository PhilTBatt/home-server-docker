import { randomBytes } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { nameOrder } from "../../name-order.js";
import { saveAtomically } from "../auth/sessions.js";
import { applyOps, limits, readDesign, readName, type Design, type Op } from "./model.js";
import { cutWhole } from "../../unseen.js";

export type By = "phone" | "jarvis" | "claude";
export type Saved = { id: string; name: string; rev: number; changed: string; by: By; design: Design };
export type Summary = { id: string; name: string; rev: number; changed: string; by: By; parts: number; joints: number };
export type ForgeState = { designs: Saved[]; open: string | null };
export type ForgeView = { designs: Summary[]; open: string | null; most: number };
export type ForgeNote = (facts: Record<string, string | number>, line: string) => void;
export type OpsDone = { saved: Saved; made: string[]; words: string[] } | { problem: string };

export const forgeFile = "/data/forge.json";
export const mostDesigns = 40;
export const forgeFileMostBytes = 5 * 1024 * 1024;
export const designIdPattern = /^[0-9a-f]{8}$/;

const atPattern = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
const savedKeys = "by,changed,design,id,name,rev";
const fileKeys = "designs,open";
const writers: readonly string[] = ["phone", "jarvis", "claude"];

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function readSaved(value: unknown): Saved | null {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== savedKeys) return null;
  if (typeof value.id !== "string" || !designIdPattern.test(value.id)) return null;
  const name = readName(value.name, limits.name);
  if (name === null || name !== value.name) return null;
  if (typeof value.rev !== "number" || !Number.isSafeInteger(value.rev) || value.rev < 1) return null;
  if (typeof value.changed !== "string" || !atPattern.test(value.changed) || !Number.isFinite(Date.parse(value.changed))) return null;
  if (typeof value.by !== "string" || !writers.includes(value.by)) return null;
  const read = readDesign(value.design);
  if ("problem" in read) return null;
  return { id: value.id, name, rev: value.rev, changed: value.changed, by: value.by as By, design: read.design };
}

export function readForgeFile(text: string): ForgeState | null {
  if (Buffer.byteLength(text) > forgeFileMostBytes) return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(value) || Object.keys(value).sort().join(",") !== fileKeys || !Array.isArray(value.designs) || value.designs.length > mostDesigns) return null;
  const designs: Saved[] = [];
  const ids = new Set<string>();
  for (const one of value.designs as unknown[]) {
    const saved = readSaved(one);
    if (saved === null || ids.has(saved.id)) return null;
    ids.add(saved.id);
    designs.push(saved);
  }
  if (value.open !== null && (typeof value.open !== "string" || !ids.has(value.open))) return null;
  return { designs, open: value.open };
}

export function summaryOf(saved: Saved): Summary {
  return { id: saved.id, name: saved.name, rev: saved.rev, changed: saved.changed, by: saved.by, parts: saved.design.parts.length, joints: saved.design.joints.length };
}

export function forgeView(state: ForgeState): ForgeView {
  const designs = [...state.designs].sort((a, b) => nameOrder(a.name, b.name) || a.id.localeCompare(b.id)).map(summaryOf);
  return { designs, open: state.open, most: mostDesigns };
}

export function copyName(name: string, taken: readonly string[]): string {
  const base = cutWhole(`Copy of ${name}`, limits.name).trimEnd();
  if (!taken.includes(base)) return base;
  for (let n = 2; ; n += 1) {
    const end = ` ${n}`;
    const next = `${cutWhole(base, limits.name - end.length).trimEnd()}${end}`;
    if (!taken.includes(next)) return next;
  }
}

export const forgeFileBad = { error: "The saved designs' file can't be read, so nothing changes until /data/forge.json is fixed or removed", damaged: true };

export class ForgeFileBad extends Error {
  constructor() {
    super("the saved designs' file is bad");
  }
}

export class ForgeFull extends Error {
  constructor() {
    super("the saved designs are full");
  }
}

export class Stale extends Error {
  constructor(readonly current: Saved) {
    super("that design has changed since it was read");
  }
}

export type ForgeStore = {
  list(): Promise<ForgeView>;
  get(id: string): Promise<Saved | null>;
  opened(): Promise<Saved | null>;
  damaged(): Promise<boolean>;
  add(name: string, design: Design, by: By, at: Date, own?: string): Promise<Saved>;
  save(id: string, fields: { name?: string; design?: Design }, rev: number, by: By, at: Date): Promise<Saved | null>;
  copy(id: string, at: Date): Promise<Saved | null>;
  remove(id: string): Promise<boolean>;
  setOpen(id: string | null): Promise<boolean>;
  ops(id: string, ops: readonly Op[], by: By, at: Date): Promise<OpsDone | null>;
  things(): Promise<{ id: string; name: string; changed: string }[]>;
  kept(): Promise<{ items: number; oldest: string | null }>;
  forget(): Promise<number>;
};

export function createForgeStore(options: { file?: string; note?: ForgeNote; save?: (file: string, text: string) => Promise<void>; newId?: () => string } = {}): ForgeStore {
  const file = options.file ?? forgeFile;
  const newId = options.newId ?? (() => randomBytes(4).toString("hex"));
  const save =
    options.save ??
    (async (path: string, text: string) => {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      await saveAtomically(path, text);
    });
  const nothing: ForgeState = { designs: [], open: null };
  let state: ForgeState | null = null;
  let bad = false;
  let queue: Promise<unknown> = Promise.resolve();
  const loaded = async (): Promise<ForgeState> => {
    if (state !== null) return state;
    let text: string | null = null;
    let unreadable = false;
    try {
      text = await readFile(file, "utf8");
    } catch (error) {
      unreadable = (error as NodeJS.ErrnoException).code !== "ENOENT";
    }
    const read = text === null ? nothing : readForgeFile(text);
    if (unreadable || read === null) {
      if (!bad) options.note?.({ event: unreadable ? "unreadable" : "bad file" }, "the saved designs' file couldn't be read, so it shows empty and changes nothing until it's fixed");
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
  const writable = async (): Promise<ForgeState> => {
    const now = await loaded();
    if (bad) throw new ForgeFileBad();
    return now;
  };
  const keep = async (next: ForgeState): Promise<void> => {
    await save(file, `${JSON.stringify(next)}\n`);
    state = next;
  };
  const swapped = (before: ForgeState, saved: Saved): ForgeState => ({ ...before, designs: before.designs.map((one) => (one.id === saved.id ? saved : one)) });
  const fresh = (before: ForgeState): string => {
    let id = newId();
    while (before.designs.some((one) => one.id === id)) id = newId();
    return id;
  };
  return {
    list() {
      return inTurn(async () => forgeView(await loaded()));
    },
    get(id) {
      return inTurn(async () => (await loaded()).designs.find((one) => one.id === id) ?? null);
    },
    opened() {
      return inTurn(async () => {
        const now = await loaded();
        return now.designs.find((one) => one.id === now.open) ?? null;
      });
    },
    damaged() {
      return inTurn(async () => {
        await loaded();
        return bad;
      });
    },
    add(name, design, by, at, own) {
      return inTurn(async () => {
        const before = await writable();
        const mine = own === undefined ? undefined : before.designs.find((one) => one.id === own);
        if (mine !== undefined) {
          if (mine.name === name && isDeepStrictEqual(mine.design, design)) return mine;
          if (mine.rev !== 1) throw new Stale(mine);
          const again: Saved = { ...mine, name, rev: mine.rev + 1, changed: at.toISOString(), by, design };
          await keep(swapped(before, again));
          return again;
        }
        if (before.designs.length >= mostDesigns) throw new ForgeFull();
        const saved: Saved = { id: own ?? fresh(before), name, rev: 1, changed: at.toISOString(), by, design };
        await keep({ ...before, designs: [...before.designs, saved] });
        return saved;
      });
    },
    save(id, fields, rev, by, at) {
      return inTurn(async () => {
        const before = await writable();
        const old = before.designs.find((one) => one.id === id);
        if (old === undefined) return null;
        if (old.rev !== rev) throw new Stale(old);
        const saved: Saved = { id, name: fields.name ?? old.name, rev: old.rev + 1, changed: at.toISOString(), by, design: fields.design ?? old.design };
        await keep(swapped(before, saved));
        return saved;
      });
    },
    copy(id, at) {
      return inTurn(async () => {
        const before = await writable();
        const old = before.designs.find((one) => one.id === id);
        if (old === undefined) return null;
        if (before.designs.length >= mostDesigns) throw new ForgeFull();
        const saved: Saved = { id: fresh(before), name: copyName(old.name, before.designs.map((one) => one.name)), rev: 1, changed: at.toISOString(), by: "phone", design: old.design };
        await keep({ ...before, designs: [...before.designs, saved] });
        return saved;
      });
    },
    remove(id) {
      return inTurn(async () => {
        const before = await writable();
        if (!before.designs.some((one) => one.id === id)) return false;
        await keep({ ...before, designs: before.designs.filter((one) => one.id !== id), open: before.open === id ? null : before.open });
        return true;
      });
    },
    setOpen(id) {
      return inTurn(async () => {
        const before = await writable();
        if (id !== null && !before.designs.some((one) => one.id === id)) return false;
        if (before.open !== id) await keep({ ...before, open: id });
        return true;
      });
    },
    ops(id, ops, by, at) {
      return inTurn(async () => {
        const before = await writable();
        const old = before.designs.find((one) => one.id === id);
        if (old === undefined) return null;
        const done = applyOps(old.design, ops);
        if ("problem" in done) return done;
        const saved: Saved = { ...old, rev: old.rev + 1, changed: at.toISOString(), by, design: done.design };
        await keep(swapped(before, saved));
        return { saved, made: done.made, words: done.words };
      });
    },
    things() {
      return inTurn(async () => (await writable()).designs.map((one) => ({ id: one.id, name: one.name, changed: one.changed })));
    },
    kept() {
      return inTurn(async () => {
        const now = await writable();
        return { items: now.designs.length, oldest: now.designs.length === 0 ? null : (now.designs.map((one) => one.changed).sort()[0] ?? null) };
      });
    },
    forget() {
      return inTurn(async () => {
        const gone = (await loaded()).designs.length;
        await save(file, `${JSON.stringify(nothing)}\n`);
        state = { designs: [], open: null };
        bad = false;
        options.note?.({ event: "forgotten", gone }, "every saved design was forgotten");
        return gone;
      });
    },
  };
}
