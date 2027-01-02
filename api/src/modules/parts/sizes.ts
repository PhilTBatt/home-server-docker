import { randomBytes } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { nameOrder } from "../../name-order.js";
import { saveAtomically } from "../auth/sessions.js";
import { stemOf } from "../design/known-words.js";
import { readName, type PartsNote } from "./drawer.js";

export const sides = ["long", "wide", "thick", "across"] as const;
export type Side = (typeof sides)[number];
export type Sides = Record<Side, number | null>;
export type Sized = Sides & { id: string; name: string; changed: string };
export type SizesView = { sizes: Sized[]; damaged?: true };
export type Found = { found: Sized } | { several: Sized[] } | null;

export const sizesFile = "/data/part-sizes.json";
export const mostSizes = 300;
export const leastMm = 0.1;
export const mostMm = 3000;
export const sizesFileMostBytes = 128 * 1024;
export const noSides: Sides = { long: null, wide: null, thick: null, across: null };

const idPattern = /^[0-9a-f]{8}$/;
const atPattern = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
const sizedKeys = "across,changed,id,long,name,thick,wide";

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

export function readMm(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const mm = Math.round(value * 10) / 10;
  return mm >= leastMm && mm <= mostMm ? mm : null;
}

export function readSides(value: Record<string, unknown>): Sides | null {
  const read: Sides = { ...noSides };
  for (const side of sides) {
    const given = value[side];
    if (given === undefined || given === null) continue;
    const mm = readMm(given);
    if (mm === null) return null;
    read[side] = mm;
  }
  if (sides.every((side) => read[side] === null) || (read.across !== null && (read.wide !== null || read.thick !== null))) return null;
  return read;
}

function readSized(value: unknown): Sized | null {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== sizedKeys) return null;
  const name = readName(value.name);
  const read = readSides(value);
  if (typeof value.id !== "string" || !idPattern.test(value.id) || name === null || name !== value.name || read === null) return null;
  if (typeof value.changed !== "string" || !atPattern.test(value.changed) || sides.some((side) => read[side] !== value[side])) return null;
  return { id: value.id, name, ...read, changed: value.changed };
}

export function readSizesFile(text: string): Sized[] | null {
  if (text.length > sizesFileMostBytes) return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(value) || Object.keys(value).join(",") !== "sizes" || !Array.isArray(value.sizes) || value.sizes.length > mostSizes) return null;
  const sizes: Sized[] = [];
  for (const one of value.sizes) {
    const read = readSized(one);
    if (read === null || sizes.some((other) => other.id === read.id || sameName(other.name, read.name))) return null;
    sizes.push(read);
  }
  return sizes;
}

const numbers: Readonly<Record<string, string>> = { one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9", ten: "10" };

export function cellWords(text: string): string {
  return text
    .replace(/\bdouble[ -]?a(?:'?s)?\b/gi, "AA")
    .replace(/\btriple[ -]?a(?:'?s)?\b/gi, "AAA")
    .replace(/\b(\d+|one|two|three|four|five|six|eight|ten)(?:\s*[x×]\s*|\s+by\s+|\s+times\s+|\s+)?(aaa?)(?:'?s)?\b/gi, (_, count: string, cell: string) => `${numbers[count.toLowerCase()] ?? count}x${cell.toUpperCase()}`);
}

export function thingWords(name: string): string[] {
  return cellWords(name)
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9.]+/g, " ")
    .split(" ")
    .filter((word) => word !== "")
    .map((word) => (Object.hasOwn(numbers, word) ? numbers[word] : stemOf(word)));
}

export function sameName(one: string, other: string): boolean {
  return thingWords(one).join(" ") === thingWords(other).join(" ");
}

const bareNumber = /^(?:[\d.]+(?:mm|cm|m)?|m\d[\d.]*|mm|cm|inch|inches|zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|fifty|half|point|a|and)$/;

function onlyWords(words: string): boolean {
  return !/\d|\b(?:on|in|under|from|next|behind|by|of|with|for|and|to)\b/.test(words) && !words.trim().split(" ").some((word) => bareNumber.test(word));
}

export function findSized(sizes: readonly Sized[], said: string): Found {
  const words = thingWords(said);
  if (words.every((word) => bareNumber.test(word))) return null;
  const text = words.join(" ");
  const named = sizes.map((one) => ({ one, name: thingWords(one.name).join(" ") }));
  const exact = named.find(({ name }) => name === text);
  if (exact !== undefined) return { found: exact.one };
  const held = named.filter(({ name }) => name.startsWith(`${text} `) || name.endsWith(` ${text}`) || (name.includes(" ") && text.endsWith(` ${name}`) && onlyWords(text.slice(0, -name.length)))).map(({ one }) => one);
  return held.length === 0 ? null : held.length === 1 ? { found: held[0] } : { several: held };
}

const shown = (mm: number): string => String(Math.round(mm * 10) / 10);

export function sizeSays(size: Sides): string {
  if (size.long !== null && size.wide !== null && size.thick !== null) return `${shown(size.long)} by ${shown(size.wide)} by ${shown(size.thick)} mm`;
  const bits = ([["long", "long"], ["wide", "wide"], ["thick", "thick"], ["across", "in diameter"]] as const).flatMap(([side, word]) => (size[side] === null ? [] : [`${shown(size[side])} mm ${word}`]));
  return bits.length < 2 ? bits.join("") : `${bits.slice(0, -1).join(", ")} and ${bits[bits.length - 1]}`;
}

export function joinedSides(old: Sides | null, given: Sides): Sides {
  const flat = (size: Sides): boolean => size.wide !== null || size.thick !== null;
  if (old === null || (given.across !== null && flat(old)) || (old.across !== null && flat(given))) return { ...given };
  return { long: given.long ?? old.long, wide: given.wide ?? old.wide, thick: given.thick ?? old.thick, across: given.across ?? old.across };
}

export class SizesFileBad extends Error {
  constructor() {
    super("the saved sizes' file is bad");
  }
}

export class SizesFull extends Error {
  constructor() {
    super("no room for another size");
  }
}

export type SizeBook = {
  view(): Promise<SizesView>;
  save(name: string, given: Sides, at: Date, whole?: boolean): Promise<{ now: Sized; was: Sized | null }>;
  rename(from: string, to: string, at: Date): Promise<boolean>;
  remove(id: string): Promise<Sized | null>;
};

export function createSizeBook(options: { file?: string; note?: PartsNote; save?: (file: string, text: string) => Promise<void> } = {}): SizeBook {
  const file = options.file ?? sizesFile;
  const save =
    options.save ??
    (async (path: string, text: string) => {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      await saveAtomically(path, text);
    });
  let sizes: Sized[] | null = null;
  let bad = false;
  let queue: Promise<unknown> = Promise.resolve();
  const loaded = async (): Promise<Sized[]> => {
    if (sizes !== null) return sizes;
    let text: string | null = null;
    let unreadable = false;
    try {
      text = await readFile(file, "utf8");
    } catch (error) {
      unreadable = (error as NodeJS.ErrnoException).code !== "ENOENT";
    }
    const read = text === null ? [] : readSizesFile(text);
    if (unreadable || read === null) {
      if (!bad) options.note?.({ event: unreadable ? "unreadable sizes" : "bad sizes file" }, "the saved sizes couldn't be read, so none show and none are changed until the file's fixed");
      bad = true;
      return [];
    }
    bad = false;
    if (text !== null) sizes = read;
    return read;
  };
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };
  const writable = async (): Promise<Sized[]> => {
    const now = await loaded();
    if (bad) throw new SizesFileBad();
    return now;
  };
  const keep = async (next: Sized[]): Promise<void> => {
    await save(file, `${JSON.stringify({ sizes: next })}\n`);
    sizes = next;
  };
  return {
    view() {
      return inTurn(async () => {
        const now = [...(await loaded())].sort((a, b) => nameOrder(a.name, b.name) || a.id.localeCompare(b.id));
        return bad ? { sizes: now, damaged: true } : { sizes: now };
      });
    },
    save(name, given, at, whole = false) {
      return inTurn(async () => {
        const before = await writable();
        const was = before.find((one) => sameName(one.name, name)) ?? null;
        if (was === null && before.length >= mostSizes) throw new SizesFull();
        let id = was?.id ?? randomBytes(4).toString("hex");
        while (was === null && before.some((one) => one.id === id)) id = randomBytes(4).toString("hex");
        const now: Sized = { id, name: was?.name ?? name, ...(whole ? given : joinedSides(was, given)), changed: at.toISOString() };
        await keep(was === null ? [...before, now] : before.map((one) => (one.id === id ? now : one)));
        return { now, was };
      });
    },
    rename(from, to, at) {
      return inTurn(async () => {
        const before = await writable();
        const held = before.find((one) => sameName(one.name, from));
        if (held === undefined || held.name === to || before.some((one) => one !== held && sameName(one.name, to))) return false;
        await keep(before.map((one) => (one === held ? { ...one, name: to, changed: at.toISOString() } : one)));
        return true;
      });
    },
    remove(id) {
      return inTurn(async () => {
        const before = await writable();
        const gone = before.find((one) => one.id === id) ?? null;
        if (gone !== null) await keep(before.filter((one) => one !== gone));
        return gone;
      });
    },
  };
}
