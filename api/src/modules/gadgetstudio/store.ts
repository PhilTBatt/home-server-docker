import { randomBytes } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { nameOrder } from "../../name-order.js";
import { saveAtomically } from "../auth/sessions.js";
import { readGadget, type Gadget, type Problem } from "./format.js";

export type Saved = { id: string; name: string; rev: number; changed: string; by: "phone"; gadget: Gadget };
export type Summary = { id: string; name: string; rev: number; changed: string; parts: number };
export type GadgetsFile = { v: 1; gadgets: Saved[] };
export type GadgetsNote = (facts: Record<string, string | number>, line: string) => void;

export const gadgetStudioFile = "/data/gadget-studio.json";
export const gadgetRobotsName = "gadget-robots.json";
export const mostGadgets = 30;
export const gadgetsFileMostBytes = 512 * 1024;
export const gadgetIdPattern = /^[0-9a-f]{8}$/;

const atPattern = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
const savedKeys = "by,changed,gadget,id,name,rev";
const fileKeys = "gadgets,v";

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function readSaved(value: unknown): Saved | null {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== savedKeys) return null;
  if (typeof value.id !== "string" || !gadgetIdPattern.test(value.id) || value.by !== "phone") return null;
  if (typeof value.rev !== "number" || !Number.isSafeInteger(value.rev) || value.rev < 1) return null;
  if (typeof value.changed !== "string" || !atPattern.test(value.changed) || !Number.isFinite(Date.parse(value.changed))) return null;
  const read = readGadget(value.gadget);
  if ("problem" in read || value.name !== read.gadget.name) return null;
  return { id: value.id, name: read.gadget.name, rev: value.rev, changed: value.changed, by: "phone", gadget: read.gadget };
}

export function readGadgetsFile(text: string): GadgetsFile | null {
  if (Buffer.byteLength(text) > gadgetsFileMostBytes) return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(value) || Object.keys(value).sort().join(",") !== fileKeys || value.v !== 1 || !Array.isArray(value.gadgets) || value.gadgets.length > mostGadgets) return null;
  const gadgets: Saved[] = [];
  const ids = new Set<string>();
  for (const one of value.gadgets as unknown[]) {
    const saved = readSaved(one);
    if (saved === null || ids.has(saved.id)) return null;
    ids.add(saved.id);
    gadgets.push(saved);
  }
  return { v: 1, gadgets };
}

export function robotsFileOf(file: string): string {
  return join(dirname(file), gadgetRobotsName);
}

const robotParts = ["wheels", "phone"] as const;

function namesRobotParts({ gadget }: Saved): boolean {
  return robotParts.some((id) => gadget.parts.includes(id) || gadget.sizes[id] !== undefined);
}

function joined(lists: readonly (readonly Saved[])[]): Saved[] {
  const newest = new Map<string, Saved>();
  for (const saved of lists.flat()) if (saved.rev > (newest.get(saved.id)?.rev ?? 0)) newest.set(saved.id, saved);
  return [...newest.values()];
}

export function summaryOf(saved: Saved): Summary {
  return { id: saved.id, name: saved.name, rev: saved.rev, changed: saved.changed, parts: saved.gadget.parts.length };
}

export class GadgetsFileBad extends Error {
  constructor() {
    super("the saved gadgets' file is bad");
  }
}

export class GadgetsFull extends Error {
  constructor() {
    super("the saved gadgets are full");
  }
}

export class Stale extends Error {
  constructor(readonly current: Saved) {
    super("that gadget has changed since it was read");
  }
}

export type GadgetStudioStore = {
  list(): Promise<Summary[]>;
  get(id: string): Promise<Saved | null>;
  add(gadget: Gadget, at: Date, own?: string): Promise<Saved>;
  start(gadget: Gadget, at: Date): Promise<Saved | null>;
  save(id: string, gadget: Gadget, rev: number, at: Date): Promise<Saved | null>;
  remove(id: string): Promise<boolean>;
  all(): Promise<readonly Saved[]>;
  forget(): Promise<number>;
};

export function createGadgetStudioStore(options: { file?: string; note?: GadgetsNote; save?: (file: string, text: string) => Promise<void>; newId?: () => string } = {}): GadgetStudioStore {
  const file = options.file ?? gadgetStudioFile;
  const files = [
    { path: file, holds: (saved: Saved) => !namesRobotParts(saved) },
    { path: robotsFileOf(file), holds: namesRobotParts },
  ];
  const onDisk = new Map<string, string | null>();
  const newId = options.newId ?? (() => randomBytes(4).toString("hex"));
  const save =
    options.save ??
    (async (path: string, text: string) => {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      await saveAtomically(path, text);
    });
  let kept: readonly Saved[] | null = null;
  let bad = false;
  let queue: Promise<unknown> = Promise.resolve();
  const loaded = async (): Promise<readonly Saved[]> => {
    if (kept !== null) return kept;
    const lists: (readonly Saved[])[] = [];
    for (const { path } of files) {
      let text: string | null = null;
      let unreadable = false;
      try {
        text = await readFile(path, "utf8");
      } catch (error) {
        unreadable = (error as NodeJS.ErrnoException).code !== "ENOENT";
      }
      const read = text === null ? { gadgets: [] } : readGadgetsFile(text);
      if (unreadable || read === null) {
        if (!bad) options.note?.({ event: unreadable ? "unreadable" : "bad file", file: basename(path) }, "the Gadget studio's file couldn't be read, so it shows empty and changes nothing until it's fixed");
        bad = true;
        return [];
      }
      onDisk.set(path, text);
      lists.push(read.gadgets);
    }
    bad = false;
    kept = joined(lists);
    return kept;
  };
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };
  const writable = async (): Promise<readonly Saved[]> => {
    const now = await loaded();
    if (bad) throw new GadgetsFileBad();
    return now;
  };
  const keep = async (next: readonly Saved[], newest?: Saved): Promise<void> => {
    const texts = files.map(({ path, holds }) => {
      const gadgets = next.filter(holds);
      return { path, held: gadgets.length, first: newest !== undefined && holds(newest), text: `${JSON.stringify({ v: 1, gadgets })}\n` };
    });
    if (newest !== undefined && texts.some(({ held, first }) => first && held > mostGadgets)) throw new GadgetsFull();
    const changedFiles = texts.filter(({ path, held, text }) => onDisk.get(path) !== text && (held > 0 || onDisk.get(path) !== null));
    for (const { path, text } of changedFiles.sort((a, b) => Number(b.first) - Number(a.first))) {
      onDisk.delete(path);
      await save(path, text);
      onDisk.set(path, text);
    }
    kept = next;
  };
  const fresh = (before: readonly Saved[]): string => {
    let id = newId();
    while (before.some((one) => one.id === id)) id = newId();
    return id;
  };
  const added = async (before: readonly Saved[], id: string, gadget: Gadget, at: Date): Promise<Saved> => {
    if (before.length >= mostGadgets) throw new GadgetsFull();
    const saved: Saved = { id, name: gadget.name, rev: 1, changed: at.toISOString(), by: "phone", gadget };
    await keep([...before, saved], saved);
    return saved;
  };
  const changed = async (before: readonly Saved[], old: Saved, gadget: Gadget, at: Date): Promise<Saved> => {
    const saved: Saved = { id: old.id, name: gadget.name, rev: old.rev + 1, changed: at.toISOString(), by: "phone", gadget };
    await keep(before.map((one) => (one.id === saved.id ? saved : one)), saved);
    return saved;
  };
  return {
    list() {
      return inTurn(async () => [...(await loaded())].sort((a, b) => nameOrder(a.name, b.name) || a.id.localeCompare(b.id)).map(summaryOf));
    },
    get(id) {
      return inTurn(async () => (await loaded()).find((one) => one.id === id) ?? null);
    },
    add(gadget, at, own) {
      return inTurn(async () => {
        const before = await writable();
        const sent = own === undefined ? undefined : before.find((one) => one.id === own);
        if (sent === undefined) return added(before, own ?? fresh(before), gadget, at);
        return sent.rev > 1 || JSON.stringify(sent.gadget) === JSON.stringify(gadget) ? sent : changed(before, sent, gadget, at);
      });
    },
    start(gadget, at) {
      return inTurn(async () => {
        const before = await writable();
        if (before.some((one) => one.name.toLowerCase() === gadget.name.toLowerCase())) return null;
        return added(before, fresh(before), gadget, at);
      });
    },
    save(id, gadget, rev, at) {
      return inTurn(async () => {
        const before = await writable();
        const old = before.find((one) => one.id === id);
        if (old === undefined) return null;
        if (old.rev !== rev) throw new Stale(old);
        return changed(before, old, gadget, at);
      });
    },
    remove(id) {
      return inTurn(async () => {
        const before = await writable();
        if (!before.some((one) => one.id === id)) return false;
        await keep(before.filter((one) => one.id !== id));
        return true;
      });
    },
    all() {
      return inTurn(writable);
    },
    forget() {
      return inTurn(async () => {
        const gone = (await loaded()).length;
        await keep([]);
        bad = false;
        options.note?.({ event: "forgotten", gone }, "every gadget designed in the Gadget studio was forgotten");
        return gone;
      });
    },
  };
}
