import { mkdir, readFile, rename, rm } from "node:fs/promises";
import { dirname } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import type { Bins } from "../bins/collections.js";
import type { EventFeed } from "../events/feed.js";
import { bytesOn, type PersonalStore } from "../privacy/stores.js";
import { londonNow } from "../trains/alerts.js";

export const monthKinds = ["mornings", "trains", "reminders", "bins"] as const;
export type MonthKind = (typeof monthKinds)[number];
export type MonthCounts = Record<MonthKind, number>;
export type MonthView = { since: string; whole: boolean; counts: MonthCounts };
export type KeptMonth = { since: string; days: Map<string, Partial<MonthCounts>> };
export type MonthTally = {
  add(kind: MonthKind, count: number, at: Date): Promise<void>;
  view(at: Date): Promise<MonthView>;
  kept(): Promise<{ items: number; oldest: string | null }>;
  forget(at: Date): Promise<void>;
};

export const monthTallyFile = "/data/month-tally.json";
export const monthDays = 30;
export const mostInMonthDay = 10_000;
const dayPattern = /^\d{4}-\d\d-\d\d$/;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function readMonthTally(text: string): KeptMonth | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(value) || Object.keys(value).length !== 2 || typeof value.since !== "string" || !dayPattern.test(value.since) || !isObject(value.days)) return null;
  const days = new Map<string, Partial<MonthCounts>>();
  for (const [day, counts] of Object.entries(value.days)) {
    if (!dayPattern.test(day) || !isObject(counts) || !Object.entries(counts).every(([kind, count]) => (monthKinds as readonly string[]).includes(kind) && Number.isSafeInteger(count) && (count as number) > 0 && (count as number) <= mostInMonthDay)) return null;
    days.set(day, counts as Partial<MonthCounts>);
  }
  return { since: value.since, days };
}

export function firstDayOf(today: string): string {
  return new Date(Date.parse(`${today}T12:00:00Z`) - (monthDays - 1) * 86_400_000).toISOString().slice(0, 10);
}

export function createMonthTally(options: { file?: string; now?: () => Date; log?: (facts: Record<string, string>, line: string) => void; save?: (file: string, text: string) => Promise<void> } = {}): MonthTally {
  const file = options.file ?? monthTallyFile;
  const now = options.now ?? (() => new Date());
  const save =
    options.save ??
    (async (path: string, text: string) => {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      await saveAtomically(path, text);
    });
  let month: KeptMonth | null = null;
  let queue: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };
  const write = (kept: KeptMonth) => save(file, `${JSON.stringify({ since: kept.since, days: Object.fromEntries([...kept.days].sort(([a], [b]) => (a < b ? -1 : 1))) })}\n`);
  const loaded = async (): Promise<KeptMonth> => {
    if (month !== null) return month;
    let text: string;
    const fresh = { since: londonNow(now()).day, days: new Map() };
    try {
      text = await readFile(file, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw new Error("The month's counts couldn't be read");
      await write(fresh);
      month = fresh;
      return month;
    }
    const read = readMonthTally(text);
    if (read === null) {
      await rename(file, `${file}.bad`);
      options.log?.({ event: "bad file" }, "the month's counts weren't the right shape, so that file is kept as .bad and they start again");
      await write(fresh);
    }
    month = read ?? fresh;
    return month;
  };
  return {
    add: (kind, count, at) =>
      inTurn(async () => {
        if (!Number.isSafeInteger(count) || count < 1) return;
        const held = await loaded();
        const day = londonNow(at).day;
        const was = held.days.get(day)?.[kind] ?? 0;
        const next = kind === "mornings" ? 1 : Math.min(mostInMonthDay, was + count);
        if (next === was) return;
        const first = firstDayOf(day);
        const days = new Map([...held.days].filter(([one]) => one >= first)).set(day, { ...held.days.get(day), [kind]: next });
        const after = { since: held.since, days };
        await write(after);
        month = after;
      }).catch(() => options.log?.({ event: "not saved" }, "one of the month's counts couldn't be saved, so it isn't counted")),
    view: (at) =>
      inTurn(async () => {
        const held = await loaded();
        const today = londonNow(at).day;
        const first = firstDayOf(today);
        const inside = [...held.days].filter(([day]) => day >= first && day <= today);
        const counts = Object.fromEntries(monthKinds.map((kind) => [kind, inside.reduce((sum, [, one]) => sum + (one[kind] ?? 0), 0)])) as MonthCounts;
        return { since: held.since > first ? held.since : first, whole: held.since <= first, counts };
      }),
    kept: () =>
      inTurn(async () => {
        const held = await loaded();
        const oldest = [...held.days.keys()].sort()[0];
        return { items: held.days.size, oldest: oldest === undefined ? null : `${oldest}T00:00:00.000Z` };
      }),
    forget: (at) =>
      inTurn(async () => {
        const fresh = { since: londonNow(at).day, days: new Map() };
        await write(fresh);
        month = fresh;
        await rm(`${file}.bad`, { force: true });
      }),
  };
}

export function talliedFeed(feed: EventFeed, tally: MonthTally): EventFeed {
  return {
    ...feed,
    post(kind, facts, at) {
      const made = feed.post(kind, facts, at);
      const when = at ?? new Date();
      if (kind === "morning.up") void tally.add("mornings", 1, when);
      else if (kind === "reminder.due") void tally.add("reminders", 1, when);
      else if (kind === "trains.changed") void tally.add("trains", typeof facts?.count === "number" ? facts.count : 1, when);
      return made;
    },
  };
}

export function talliedBins(bins: Bins, tally: MonthTally, now: () => Date = () => new Date()): Bins {
  return {
    ...bins,
    async said(key, mode) {
      const took = await bins.said(key, mode);
      if (took) void tally.add("bins", 1, now());
      return took;
    },
  };
}

export function monthTallyStore(tally: MonthTally, file = monthTallyFile): PersonalStore {
  return {
    id: "month-tally",
    title: "What Jarvis did this month",
    holds: "How many mornings he started, train changes he told you about, reminders that went off and bin nights, as four numbers a day for the show-off tour; never what any of them said",
    kept: `${monthDays} days, a count a day (month-tally.json)`,
    place: "disk",
    async count() {
      const held = await tally.kept().catch(() => null);
      return { items: held?.items ?? null, unit: "days", bytes: await bytesOn([file]), oldest: held?.oldest ?? null };
    },
    async forget(at) {
      await tally.forget(at);
      return "forgot";
    },
  };
}
