import { mkdir, readFile, rename, rm } from "node:fs/promises";
import { dirname } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import { bytesOn, type PersonalStore } from "../privacy/stores.js";
import { londonNow } from "../trains/alerts.js";
import { movedOpens, openIds, openPlaces } from "./ids.js";

export type OpenCounts = Record<string, number>;
export type OpenedRow = { id: string; total: number; last30: number; days: number; last: string };
export type OpensView = { today: string; since: string | null; days: number; opened: OpenedRow[]; never: string[]; titles: Record<string, string> };
export type OpensLog = (facts: Record<string, number | string>, line: string) => void;
export type Opens = {
  add(counts: OpenCounts, at: Date): Promise<void>;
  view(at: Date, wall?: WallOpens): Promise<OpensView>;
  between(from: string, to: string): Promise<OpenCounts>;
  kept(): Promise<{ items: number; oldest: string | null }>;
  forget(): Promise<void>;
};

export const opensFile = "/data/app-opens.json";
export const opensBodyLimit = 4096;
export const mostInBatch = 40;
export const mostEach = 200;
export const mostInDay = 100_000;
export const lately = 30;
const dayPattern = /^\d{4}-\d\d-\d\d$/;
const idPattern = /^[a-z0-9][a-z0-9:/-]{0,59}$/;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isCount(value: unknown, most: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= most;
}

export function readBatch(body: unknown): OpenCounts | null {
  if (!isObject(body) || Object.keys(body).length !== 1 || !isObject(body.opens)) return null;
  const counts = Object.entries(body.opens);
  if (counts.length === 0 || counts.length > mostInBatch || !counts.every(([id, count]) => openIds.has(id) && isCount(count, mostEach))) return null;
  return Object.fromEntries(counts) as OpenCounts;
}

export function readOpensFile(text: string): Map<string, OpenCounts> | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(value) || Object.keys(value).length !== 1 || !isObject(value.days)) return null;
  const days = new Map<string, OpenCounts>();
  for (const [day, counts] of Object.entries(value.days)) {
    if (!dayPattern.test(day) || !isObject(counts) || !Object.entries(counts).every(([id, count]) => idPattern.test(id) && isCount(count, mostInDay))) return null;
    days.set(day, counts as OpenCounts);
  }
  return days;
}

function daysBefore(day: string, count: number): string {
  return new Date(Date.parse(`${day}T12:00:00Z`) - count * 86_400_000).toISOString().slice(0, 10);
}

export function asNow(counts: OpenCounts): OpenCounts {
  const now: OpenCounts = {};
  for (const [id, count] of Object.entries(counts)) {
    const to = Object.hasOwn(movedOpens, id) ? movedOpens[id] : id;
    now[to] = (now[to] ?? 0) + count;
  }
  return now;
}

export type WallOpens = { there: () => readonly string[]; titles: Readonly<Record<string, string>> };

export type OpenSums = { since: string | null; days: number; rows: ReadonlyMap<string, OpenedRow> };

export function sumOpens(days: ReadonlyMap<string, OpenCounts>, today: string): OpenSums {
  const from = daysBefore(today, lately - 1);
  const rows = new Map<string, OpenedRow>();
  const inOrder = [...days.keys()].sort();
  for (const day of inOrder) {
    for (const [id, count] of Object.entries(asNow(days.get(day) ?? {}))) {
      const row = rows.get(id) ?? { id, total: 0, last30: 0, days: 0, last: day };
      rows.set(id, { id, total: row.total + count, last30: row.last30 + (day >= from ? count : 0), days: row.days + 1, last: day });
    }
  }
  return { since: inOrder[0] ?? null, days: days.size, rows };
}

export function opensView(days: ReadonlyMap<string, OpenCounts>, today: string, wall: { there: readonly string[]; titles: Readonly<Record<string, string>> } = { there: [], titles: {} }, sums: OpenSums = sumOpens(days, today)): OpensView {
  const { rows } = sums;
  const opened = [...rows.values()].map((row) => ({ ...row })).sort((a, b) => b.last30 - a.last30 || b.total - a.total || (a.id < b.id ? -1 : 1));
  const never = [...openPlaces, ...wall.there].filter((id) => !rows.has(id));
  const titles = Object.fromEntries([...rows.keys(), ...never].flatMap((id) => (Object.hasOwn(wall.titles, id) ? [[id, wall.titles[id]]] : [])));
  return { today, since: sums.since, days: sums.days, opened, never, titles };
}

export function createOpens(options: { file?: string; log?: OpensLog; save?: (file: string, text: string) => Promise<void> } = {}): Opens {
  const file = options.file ?? opensFile;
  const save =
    options.save ??
    (async (path: string, text: string) => {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      await saveAtomically(path, text);
    });
  let days: Map<string, OpenCounts> | null = null;
  let summed: { of: ReadonlyMap<string, OpenCounts>; today: string; sums: OpenSums } | null = null;
  const sumsOf = (held: ReadonlyMap<string, OpenCounts>, today: string): OpenSums => {
    if (summed === null || summed.of !== held || summed.today !== today) summed = { of: held, today, sums: sumOpens(held, today) };
    return summed.sums;
  };
  let queue: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };
  const textOf = (kept: ReadonlyMap<string, OpenCounts>) => `${JSON.stringify({ days: Object.fromEntries(kept) })}\n`;
  const loaded = async (): Promise<Map<string, OpenCounts>> => {
    if (days !== null) return days;
    let text: string;
    try {
      text = await readFile(file, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw new Error("The counts of what's opened in the app couldn't be read");
      days = new Map();
      return days;
    }
    const read = readOpensFile(text);
    if (read === null) {
      await rename(file, `${file}.bad`);
      options.log?.({ event: "bad file" }, "the counts of what's opened in the app weren't the right shape, so that file is kept as .bad and they start again");
    }
    days = read ?? new Map();
    return days;
  };
  return {
    add: (counts, at) =>
      inTurn(async () => {
        const kept = await loaded();
        const day = londonNow(at).day;
        const next: OpenCounts = { ...kept.get(day) };
        for (const [id, count] of Object.entries(counts)) next[id] = Math.min(mostInDay, (next[id] ?? 0) + count);
        const after = new Map(kept).set(day, next);
        await save(file, textOf(after));
        days = after;
      }),
    view: (at, wall) =>
      inTurn(async () => {
        const held = await loaded();
        const today = londonNow(at).day;
        return opensView(held, today, wall === undefined ? undefined : { there: wall.there(), titles: wall.titles }, sumsOf(held, today));
      }),
    between: (from, to) =>
      inTurn(async () => {
        const totals: OpenCounts = {};
        for (const [day, counts] of await loaded()) if (day >= from && day <= to) for (const [id, count] of Object.entries(asNow(counts))) totals[id] = (totals[id] ?? 0) + count;
        return totals;
      }),
    kept: () =>
      inTurn(async () => {
        const held = await loaded();
        const first = [...held.keys()].sort()[0];
        return { items: held.size, oldest: first === undefined ? null : `${first}T00:00:00.000Z` };
      }),
    forget: () =>
      inTurn(async () => {
        await save(file, textOf(new Map()));
        days = new Map();
        await rm(`${file}.bad`, { force: true });
      }),
  };
}

export function opensStore(opens: Opens, file = opensFile): PersonalStore {
  return {
    id: "app-opens",
    title: "What you open in the app and on the wall",
    holds: "How many times a day you open each tab, tile, page, view and sheet of the phone app, tap Try again, and open a page on the wall yourself, by its short name; never what it showed, what you typed or the time, and nothing in guest mode",
    kept: "For good, a count a day, until it's forgotten (app-opens.json)",
    place: "disk",
    async count() {
      const held = await opens.kept().catch(() => null);
      return { items: held?.items ?? null, unit: "days", bytes: await bytesOn([file]), oldest: held?.oldest ?? null };
    },
    async forget() {
      await opens.forget();
      return "forgot";
    },
  };
}
