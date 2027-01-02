import { randomBytes } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { nameOrder } from "../../name-order.js";
import { sentLately } from "../../sent-again.js";
import { saveAtomically } from "../auth/sessions.js";
import { loadTaps, mostTaps, tapsFileName, tapsText, type Tap } from "./taps.js";
import type { SizeBook } from "./sizes.js";

export type PartDeal = { words: string; most: number | null };
export type Part = { id: string; name: string; code: string | null; count: number; want: number | null; place: string | null; deal: PartDeal | null; added: string; changed: string };
export type ShownPart = Part & { missing: boolean };
export type PartsView = { parts: ShownPart[]; kinds: number; missing: number; most: number; damaged?: true };
export type PartFields = { name?: string; code?: string | null; count?: number; want?: number | null; place?: string | null; deal?: PartDeal | null };
export type PartsNote = (facts: Record<string, string | number>, line: string) => void;
export type PartsChanged = (parts: readonly Part[]) => Promise<void>;

export const partsFile = "/data/parts.json";
export const mostParts = 500;
export const mostCount = 99_999;
export const mostChange = 100;
export const mostPounds = 100_000;
export const partsFileMostBytes = 512 * 1024;

const idPattern = /^[0-9a-f]{8}$/;
export const namePattern = /^[A-Za-z0-9][A-Za-z0-9 .,:+&()'/_-]*$/;
export const codePattern = /^[A-Za-z0-9][A-Za-z0-9._/:+-]*$/;
const placePattern = /^[A-Za-z0-9][A-Za-z0-9 .:/_-]*$/;
const wordsPattern = /^[A-Za-z0-9][A-Za-z0-9 .+/-]*$/;
const atPattern = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
const partKeys = "added,changed,code,count,deal,id,name,place,want";
const fieldKeys = ["name", "code", "count", "want", "place", "deal"];

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function tidy(value: unknown, most: number, pattern: RegExp): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim().replace(/ {2,}/g, " ");
  return text.length >= 1 && text.length <= most && pattern.test(text) ? text : null;
}

export function readName(value: unknown): string | null {
  return tidy(value, 40, namePattern);
}

export function readCode(value: unknown): string | null {
  return tidy(value, 48, codePattern);
}

function wholeIn(value: unknown, least: number, most: number): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= least && value <= most ? value : null;
}

function readPounds(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value > 0 && value <= mostPounds && Math.abs(value * 100 - Math.round(value * 100)) < 1e-6 ? value : null;
}

export function readDeal(value: unknown): PartDeal | null {
  if (!isObject(value) || ![["words"], ["most", "words"]].some((keys) => Object.keys(value).sort().join(",") === keys.join(","))) return null;
  const words = tidy(value.words, 100, wordsPattern);
  const most = value.most === undefined || value.most === null ? null : readPounds(value.most);
  if (words === null || (value.most !== undefined && value.most !== null && most === null)) return null;
  return { words: words.toLowerCase(), most };
}

export type FieldsRead = { fields: PartFields } | { problem: string };

export function readFields(body: unknown, adding: boolean): FieldsRead {
  if (!isObject(body)) return { problem: "Send the part as { name, code, count, want, place, deal }" };
  const keys = Object.keys(body);
  if (keys.length === 0 || keys.some((key) => !fieldKeys.includes(key))) return { problem: "A part takes only name, code, count, want, place and deal" };
  if (adding && body.name === undefined) return { problem: "A new part needs a name" };
  const fields: PartFields = {};
  if (body.name !== undefined) {
    const name = readName(body.name);
    if (name === null) return { problem: "name must be 1 to 40 plain letters, digits, spaces or . , : + & ( ) ' / _ - and start with a letter or digit" };
    fields.name = name;
  }
  if (body.code !== undefined) {
    const code = body.code === null ? null : readCode(body.code);
    if (body.code !== null && code === null) return { problem: "code must be 1 to 48 letters, digits or . _ / : + - with no spaces, like a barcode's number" };
    fields.code = code;
  }
  if (body.count !== undefined) {
    const count = wholeIn(body.count, 0, mostCount);
    if (count === null) return { problem: `count must be a whole number from 0 to ${mostCount}` };
    fields.count = count;
  }
  if (body.want !== undefined) {
    const want = body.want === null ? null : wholeIn(body.want, 1, mostCount);
    if (body.want !== null && want === null) return { problem: `want must be a whole number from 1 to ${mostCount}, or null for no aim` };
    fields.want = want;
  }
  if (body.place !== undefined) {
    const place = body.place === null ? null : tidy(body.place, 20, placePattern);
    if (body.place !== null && place === null) return { problem: "place must be 1 to 20 letters, digits, spaces or . : / _ -, like A3 or Box 2" };
    fields.place = place;
  }
  if (body.deal !== undefined) {
    const deal = body.deal === null ? null : readDeal(body.deal);
    if (body.deal !== null && deal === null) return { problem: "deal must be { words, most }: words 1 to 100 letters, digits, spaces or . + / -, and most an amount in pounds above 0 or null" };
    fields.deal = deal;
  }
  return { fields };
}

export function readPart(value: unknown): Part | null {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== partKeys) return null;
  if (typeof value.id !== "string" || !idPattern.test(value.id)) return null;
  const name = readName(value.name);
  const code = value.code === null ? null : readCode(value.code);
  const count = wholeIn(value.count, 0, mostCount);
  const want = value.want === null ? null : wholeIn(value.want, 1, mostCount);
  const place = value.place === null ? null : tidy(value.place, 20, placePattern);
  const deal = value.deal === null ? null : readDeal(value.deal);
  const times = [value.added, value.changed].every((at) => typeof at === "string" && atPattern.test(at) && Number.isFinite(Date.parse(at)));
  if (name === null || name !== value.name || count === null || !times) return null;
  if ((value.code !== null && code !== value.code) || (value.want !== null && want === null) || (value.place !== null && place !== value.place) || (value.deal !== null && deal === null)) return null;
  return { id: value.id, name, code, count, want, place, deal, added: value.added as string, changed: value.changed as string };
}

export function readPartsFile(text: string): Part[] | null {
  if (text.length > partsFileMostBytes) return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(value) || Object.keys(value).join(",") !== "parts" || !Array.isArray(value.parts) || value.parts.length > mostParts) return null;
  const parts: Part[] = [];
  const ids = new Set<string>();
  const codes = new Set<string>();
  for (const one of value.parts) {
    const part = readPart(one);
    if (part === null || ids.has(part.id) || (part.code !== null && codes.has(part.code.toLowerCase()))) return null;
    ids.add(part.id);
    if (part.code !== null) codes.add(part.code.toLowerCase());
    parts.push(part);
  }
  return parts;
}

export function isMissing(part: Part): boolean {
  return part.want !== null && part.count < part.want;
}

export function shownPart(part: Part): ShownPart {
  return { ...part, missing: isMissing(part) };
}

export function partsView(parts: readonly Part[]): PartsView {
  const shown = [...parts].sort((a, b) => nameOrder(a.name, b.name) || a.id.localeCompare(b.id)).map(shownPart);
  return { parts: shown, kinds: shown.length, missing: shown.filter((part) => part.missing).length, most: mostParts };
}

export class PartsFileBad extends Error {
  constructor() {
    super("the parts drawer's file is bad");
  }
}

export class PartsFull extends Error {
  constructor() {
    super("the parts drawer is full");
  }
}

export class CodeTaken extends Error {
  constructor(readonly part: Part) {
    super("that code is another part's");
  }
}

export type Drawer = {
  view(): Promise<PartsView>;
  lookup(code: string): Promise<Part | null>;
  add(fields: PartFields, at: Date, own?: string): Promise<Part>;
  change(id: string, fields: PartFields, at: Date): Promise<Part | null>;
  count(id: string, by: number, at: Date, tap?: string): Promise<Part | null>;
  remove(id: string): Promise<boolean>;
  start(): Promise<void>;
  sizes?: SizeBook;
};

export function createDrawer(options: { file?: string; note?: PartsNote; save?: (file: string, text: string) => Promise<void>; newId?: () => string; changed?: PartsChanged } = {}): Drawer {
  const file = options.file ?? partsFile;
  const newId = options.newId ?? (() => randomBytes(4).toString("hex"));
  const save =
    options.save ??
    (async (path: string, text: string) => {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      await saveAtomically(path, text);
    });
  const tapsFile = join(dirname(file), tapsFileName);
  let parts: Part[] | null = null;
  let taps: Tap[] = [];
  let bad = false;
  let queue: Promise<unknown> = Promise.resolve();
  const loaded = async (): Promise<Part[]> => {
    if (parts !== null) return parts;
    let text: string | null = null;
    let unreadable = false;
    try {
      text = await readFile(file, "utf8");
    } catch (error) {
      unreadable = (error as NodeJS.ErrnoException).code !== "ENOENT";
    }
    const read = text === null ? [] : readPartsFile(text);
    if (unreadable || read === null) {
      if (!bad) options.note?.({ event: unreadable ? "unreadable" : "bad file" }, "the parts drawer's file couldn't be read, so it shows empty and changes nothing until it's fixed");
      bad = true;
      return [];
    }
    bad = false;
    const kept = await loadTaps(tapsFile);
    if (kept.bad) options.note?.({ event: "bad taps file" }, "the taps the parts drawer has counted couldn't be read, so that list starts empty");
    taps = kept.taps.filter((one) => read.some((part) => part.id === one.id && part.changed >= one.at));
    parts = read;
    return parts;
  };
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };
  const writable = async (): Promise<Part[]> => {
    const now = await loaded();
    if (bad) throw new PartsFileBad();
    return now;
  };
  const keep = async (next: Part[]): Promise<void> => {
    await save(file, `${JSON.stringify({ parts: next })}\n`);
    parts = next;
    await options.changed?.(next).catch(() => options.note?.({ event: "hook failed" }, "the missing parts couldn't be handed to the deal watcher"));
  };
  const codeOwner = (list: readonly Part[], code: string, not: string | null) => list.find((part) => part.id !== not && part.code !== null && part.code.toLowerCase() === code.toLowerCase());
  return {
    view() {
      return inTurn(async () => {
        const view = partsView(await loaded());
        return bad ? { ...view, damaged: true } : view;
      });
    },
    lookup(code) {
      return inTurn(async () => codeOwner(await writable(), code, null) ?? null);
    },
    add(fields, at, own) {
      return inTurn(async () => {
        const before = await writable();
        const mine = own === undefined ? undefined : before.find((part) => part.id === own);
        if (mine === undefined && before.length >= mostParts) throw new PartsFull();
        const taken = fields.code === undefined || fields.code === null ? undefined : codeOwner(before, fields.code, mine?.id ?? null);
        if (taken !== undefined) throw new CodeTaken(taken);
        let id = own ?? newId();
        while (mine === undefined && before.some((part) => part.id === id)) id = newId();
        const stamp = at.toISOString();
        const part: Part = { id, name: fields.name ?? "Part", code: fields.code ?? null, count: fields.count ?? 1, want: fields.want ?? null, place: fields.place ?? null, deal: fields.deal ?? null, added: mine?.added ?? stamp, changed: stamp };
        await keep(mine === undefined ? [...before, part] : before.map((one) => (one.id === id ? part : one)));
        return part;
      });
    },
    change(id, fields, at) {
      return inTurn(async () => {
        const before = await writable();
        const old = before.find((part) => part.id === id);
        if (old === undefined) return null;
        const taken = fields.code === undefined || fields.code === null ? undefined : codeOwner(before, fields.code, id);
        if (taken !== undefined) throw new CodeTaken(taken);
        const part: Part = { ...old, ...fields, changed: at.toISOString() };
        await keep(before.map((one) => (one.id === id ? part : one)));
        return part;
      });
    },
    count(id, by, at, tap) {
      return inTurn(async () => {
        const before = await writable();
        const old = before.find((part) => part.id === id);
        if (old === undefined || taps.some((one) => one.tap === tap && one.id === id)) return old ?? null;
        const changed = tap === undefined ? at.toISOString() : new Date(Math.max(at.getTime(), Date.parse(old.changed) + 1)).toISOString();
        const counted = tap === undefined ? taps : [{ tap, id, at: changed }, ...taps.filter((one) => sentLately(one.at, at.getTime()))].slice(0, mostTaps);
        if (counted !== taps) await save(tapsFile, tapsText(counted));
        const part: Part = { ...old, count: Math.min(mostCount, Math.max(0, old.count + by)), changed };
        await keep(before.map((one) => (one.id === id ? part : one)));
        taps = counted;
        return part;
      });
    },
    remove(id) {
      return inTurn(async () => {
        const before = await writable();
        if (!before.some((part) => part.id === id)) return false;
        await keep(before.filter((part) => part.id !== id));
        return true;
      });
    },
    start() {
      return inTurn(async () => {
        const now = await loaded();
        if (!bad) await options.changed?.(now).catch(() => options.note?.({ event: "hook failed" }, "the missing parts couldn't be handed to the deal watcher"));
      });
    },
  };
}
