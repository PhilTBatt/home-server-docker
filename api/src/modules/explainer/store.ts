import { randomBytes } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { nameOrder } from "../../name-order.js";
import { cutWhole } from "../../unseen.js";
import { saveAtomically } from "../auth/sessions.js";
import { most, readExplanation, type Explanation, type Problem } from "./format.js";

export type Saved = { id: string; name: string; rev: number; changed: string; by: "phone"; explanation: Explanation };
export type Summary = { id: string; name: string; rev: number; changed: string; moments: number };
export type ExplanationsFile = { v: 1; explanations: Saved[] };
export type ExplainerNote = (facts: Record<string, string | number>, line: string) => void;

export const explainerFile = "/data/explainer.json";
export const mostExplanations = 30;
export const explainerFileMostBytes = 6 * 1024 * 1024;
export const explanationIdPattern = /^[0-9a-f]{8}$/;
export const designNeeded = "The hub doesn't hold the ready-made ones, so an explanation is saved with its whole design in it: 'from' has to be { design }.";

const atPattern = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
const savedKeys = "by,changed,explanation,id,name,rev";
const fileKeys = "explanations,v";

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function readHeld(value: unknown): { explanation: Explanation } | Problem {
  if (isObject(value) && isObject(value.from) && Object.hasOwn(value.from, "ready")) return { problem: designNeeded };
  const read = readExplanation(value);
  if ("problem" in read) return read;
  const again = readExplanation(read.explanation);
  return "problem" in again ? again : { explanation: read.explanation };
}

export function readSaved(value: unknown): Saved | null {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== savedKeys) return null;
  if (typeof value.id !== "string" || !explanationIdPattern.test(value.id) || value.by !== "phone") return null;
  if (typeof value.rev !== "number" || !Number.isSafeInteger(value.rev) || value.rev < 1) return null;
  if (typeof value.changed !== "string" || !atPattern.test(value.changed) || !Number.isFinite(Date.parse(value.changed))) return null;
  if (isObject(value.explanation) && isObject(value.explanation.from) && Object.hasOwn(value.explanation.from, "ready")) return null;
  const read = readExplanation(value.explanation);
  if ("problem" in read || value.name !== read.explanation.name) return null;
  return { id: value.id, name: read.explanation.name, rev: value.rev, changed: value.changed, by: "phone", explanation: read.explanation };
}

export function readExplanationsFile(text: string): ExplanationsFile | null {
  if (Buffer.byteLength(text) > explainerFileMostBytes) return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(value) || Object.keys(value).sort().join(",") !== fileKeys || value.v !== 1 || !Array.isArray(value.explanations) || value.explanations.length > mostExplanations) return null;
  const explanations: Saved[] = [];
  const ids = new Set<string>();
  for (const one of value.explanations as unknown[]) {
    const saved = readSaved(one);
    if (saved === null || ids.has(saved.id)) return null;
    ids.add(saved.id);
    explanations.push(saved);
  }
  return { v: 1, explanations };
}

export function summaryOf(saved: Saved): Summary {
  return { id: saved.id, name: saved.name, rev: saved.rev, changed: saved.changed, moments: saved.explanation.moments.length };
}

export function copyName(name: string, taken: readonly string[]): string {
  const base = cutWhole(`Copy of ${name}`, most.name).trimEnd();
  if (!taken.includes(base)) return base;
  for (let n = 2; ; n += 1) {
    const end = ` ${n}`;
    const next = `${cutWhole(base, most.name - end.length).trimEnd()}${end}`;
    if (!taken.includes(next)) return next;
  }
}

export class ExplainerFileBad extends Error {
  constructor() {
    super("the saved explanations' file is bad");
  }
}

export class ExplainerFull extends Error {
  constructor() {
    super("the saved explanations are full");
  }
}

export class Stale extends Error {
  readonly current: Saved;
  constructor(current: Saved) {
    super("that explanation has changed since it was read");
    this.current = current;
  }
}

export type ExplanationStore = {
  list(): Promise<Summary[]>;
  get(id: string): Promise<Saved | null>;
  add(explanation: Explanation, at: Date, own?: string): Promise<Saved>;
  save(id: string, explanation: Explanation, rev: number, at: Date): Promise<Saved | null>;
  copy(id: string, at: Date, first?: (made: string) => Promise<void>): Promise<Saved | null>;
  remove(id: string): Promise<boolean>;
  all(): Promise<readonly Saved[]>;
  forget(): Promise<number>;
  whenChanged(listener: (gone: readonly string[]) => Promise<void>): void;
};

export function createExplanationStore(options: { file?: string; note?: ExplainerNote; save?: (file: string, text: string) => Promise<void>; newId?: () => string } = {}): ExplanationStore {
  const file = options.file ?? explainerFile;
  const newId = options.newId ?? (() => randomBytes(4).toString("hex"));
  const save =
    options.save ??
    (async (path: string, text: string) => {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      await saveAtomically(path, text);
    });
  const listeners: ((gone: readonly string[]) => Promise<void>)[] = [];
  const gone: string[] = [];
  let kept: readonly Saved[] | null = null;
  let bad = false;
  let queue: Promise<unknown> = Promise.resolve();
  const loaded = async (): Promise<readonly Saved[]> => {
    if (kept !== null) return kept;
    let text: string | null = null;
    let unreadable = false;
    try {
      text = await readFile(file, "utf8");
    } catch (error) {
      unreadable = (error as NodeJS.ErrnoException).code !== "ENOENT";
    }
    const read = text === null ? { explanations: [] } : readExplanationsFile(text);
    if (unreadable || read === null) {
      if (!bad) options.note?.({ event: unreadable ? "unreadable" : "bad file" }, "the saved explanations' file couldn't be read, so it shows empty and changes nothing until it's fixed");
      bad = true;
      return [];
    }
    bad = false;
    kept = read.explanations;
    return kept;
  };
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };
  const writable = async (): Promise<readonly Saved[]> => {
    const now = await loaded();
    if (bad) throw new ExplainerFileBad();
    return now;
  };
  const keep = async (next: readonly Saved[]): Promise<void> => {
    const text = `${JSON.stringify({ v: 1, explanations: next })}\n`;
    if (Buffer.byteLength(text) > explainerFileMostBytes) throw new ExplainerFull();
    await save(file, text);
    gone.push(...(kept ?? []).filter((one) => !next.some((other) => other.id === one.id)).map((one) => one.id));
    kept = next;
  };
  const changing = async <T>(work: () => Promise<T>): Promise<T> => {
    const done = await inTurn(work);
    const left = gone.splice(0);
    for (const listener of listeners) await listener(left).catch(() => undefined);
    return done;
  };
  const fresh = (before: readonly Saved[]): string => {
    let id = newId();
    while (before.some((one) => one.id === id)) id = newId();
    return id;
  };
  const added = async (before: readonly Saved[], id: string, explanation: Explanation, at: Date): Promise<Saved> => {
    if (before.length >= mostExplanations) throw new ExplainerFull();
    const saved: Saved = { id, name: explanation.name, rev: 1, changed: at.toISOString(), by: "phone", explanation };
    await keep([...before, saved]);
    return saved;
  };
  const changed = async (before: readonly Saved[], old: Saved, explanation: Explanation, at: Date): Promise<Saved> => {
    const saved: Saved = { id: old.id, name: explanation.name, rev: old.rev + 1, changed: at.toISOString(), by: "phone", explanation };
    await keep(before.map((one) => (one.id === saved.id ? saved : one)));
    return saved;
  };
  return {
    list() {
      return inTurn(async () => [...(await loaded())].sort((a, b) => nameOrder(a.name, b.name) || a.id.localeCompare(b.id)).map(summaryOf));
    },
    get(id) {
      return inTurn(async () => (await loaded()).find((one) => one.id === id) ?? null);
    },
    add(explanation, at, own) {
      return changing(async () => {
        const before = await writable();
        const sent = own === undefined ? undefined : before.find((one) => one.id === own);
        if (sent === undefined) return added(before, own ?? fresh(before), explanation, at);
        return sent.rev > 1 || JSON.stringify(sent.explanation) === JSON.stringify(explanation) ? sent : changed(before, sent, explanation, at);
      });
    },
    save(id, explanation, rev, at) {
      return changing(async () => {
        const before = await writable();
        const old = before.find((one) => one.id === id);
        if (old === undefined) return null;
        if (old.rev !== rev) throw new Stale(old);
        return changed(before, old, explanation, at);
      });
    },
    copy(id, at, first) {
      return changing(async () => {
        const before = await writable();
        const old = before.find((one) => one.id === id);
        if (old === undefined) return null;
        const named = readHeld({ ...old.explanation, name: copyName(old.name, before.map((one) => one.name)) });
        const made = fresh(before);
        await first?.(made);
        return added(before, made, "problem" in named ? old.explanation : named.explanation, at);
      });
    },
    remove(id) {
      return changing(async () => {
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
      return changing(async () => {
        const gone = (await loaded()).length;
        await keep([]);
        bad = false;
        options.note?.({ event: "forgotten", gone }, "every saved explanation was forgotten");
        return gone;
      });
    },
    whenChanged(listener) {
      listeners.push(listener);
    },
  };
}
