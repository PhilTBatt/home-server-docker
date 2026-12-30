import { mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import { clockMinutes, londonNow } from "../trains/alerts.js";
import type { OnBoard } from "../trains/change-watch.js";
import { monthLines, monthOf, monthStats, type MonthLine, type MonthStats } from "./month.js";
import { commuteWays, freshSeen, journeyOf, lateFrom, mostMinutesLate, mostTrainsADay, noteSighting, platformOf, takenBys, type CommuteJourney, type CommuteWay, type Sighting, type TrainDay, type WaySeen, type WaySettings } from "./record.js";

export type CommuteView = { at: string; month: string; lateFrom: number; stats: MonthStats; months: MonthLine[]; journeys: CommuteJourney[]; today: { way: CommuteWay; trains: number; tapped: boolean }[]; kept: { journeys: number; from: string | null }; trams: "not counted"; damaged?: true };
export type CommuteNote = (facts: Record<string, string | number | boolean>, line: string) => void;
export type RideReader = (day: string, way: CommuteWay, leaves: string) => Promise<number | null>;
export type Commute = {
  see(way: CommuteWay, sighting: Sighting, at: Date): void;
  tap(at: Date, leaves: string | null): void;
  untap?(at: Date): void;
  tick(now: Date): Promise<number>;
  view(now: Date, month?: string): Promise<CommuteView>;
  load(): Promise<void>;
  kept(): Promise<{ journeys: number; oldest: string | null }>;
  forget(): Promise<void>;
  rides?(read: RideReader): void;
  lastTapped?(): Promise<CommuteJourney | null>;
};

export const commuteFile = "/data/commute.json";
export const keptDays = 400;
export const keptMost = 1000;
export const shownMost = 31;
export const commuteFileMostBytes = 2 * 1024 * 1024;
export const commuteTickMs = 60_000;

const dayPattern = /^\d{4}-\d\d-\d\d$/;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function keysAre(value: Record<string, unknown>, keys: string): boolean {
  return Object.keys(value).sort().join(",") === keys;
}

function isClock(value: unknown): value is string {
  return typeof value === "string" && clockMinutes(value) !== null;
}

function isMinutes(value: unknown): value is number | null {
  return value === null || (typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= mostMinutesLate);
}

function readTrainDay(value: unknown): TrainDay | null {
  if (!isObject(value) || !keysAre(value, "cancelled,due,late") || !isClock(value.due) || !isMinutes(value.late) || typeof value.cancelled !== "boolean") return null;
  return { due: value.due, late: value.late, cancelled: value.cancelled };
}

export function readJourney(value: unknown): CommuteJourney | null {
  if (!isObject(value) || (!keysAre(value, "by,cancelled,change,day,late,lost,planned,platform,ride,taken,trains,tram,way") && !keysAre(value, "by,cancelled,change,day,late,lost,planned,taken,trains,tram,way"))) return null;
  const platform = value.platform ?? null;
  const ride = value.ride ?? null;
  if ((platform !== null && platformOf(platform) === null) || !isMinutes(ride)) return null;
  const way = commuteWays.find((one) => one === value.way);
  if (way === undefined || typeof value.day !== "string" || !dayPattern.test(value.day) || !Number.isFinite(Date.parse(`${value.day}T12:00:00Z`))) return null;
  if (!(value.planned === null || isClock(value.planned)) || !(value.taken === null || isClock(value.taken))) return null;
  const by = value.by === null ? null : takenBys.find((one) => one === value.by);
  if (by === undefined || (by === null) !== (value.taken === null)) return null;
  if (!isMinutes(value.late) || !isMinutes(value.lost) || typeof value.cancelled !== "boolean" || value.tram !== null) return null;
  let change: CommuteJourney["change"] = null;
  if (value.change !== null) {
    const fields = value.change;
    if (!isObject(fields) || !keysAre(fields, "caught,late,made,planned") || !(fields.planned === null || isClock(fields.planned)) || !(fields.caught === null || isClock(fields.caught)) || !(fields.made === null || typeof fields.made === "boolean") || !isMinutes(fields.late)) return null;
    change = { planned: fields.planned, caught: fields.caught, made: fields.made, late: fields.late };
  }
  if (!Array.isArray(value.trains) || value.trains.length > mostTrainsADay) return null;
  const trains: TrainDay[] = [];
  for (const one of value.trains) {
    const train = readTrainDay(one);
    if (train === null) return null;
    trains.push(train);
  }
  return { day: value.day, way, planned: value.planned, taken: value.taken, by, late: value.late, cancelled: value.cancelled, change, lost: value.lost, platform: platformOf(platform), ride, tram: null, trains };
}

export function readCommuteFile(text: string): CommuteJourney[] | null {
  if (text.length > commuteFileMostBytes) return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(value) || Object.keys(value).join(",") !== "journeys" || !Array.isArray(value.journeys) || value.journeys.length > keptMost) return null;
  const journeys: CommuteJourney[] = [];
  for (const one of value.journeys) {
    const journey = readJourney(one);
    if (journey === null) return null;
    journeys.push(journey);
  }
  return sorted(journeys);
}

function sorted(journeys: CommuteJourney[]): CommuteJourney[] {
  return journeys.sort((a, b) => a.day.localeCompare(b.day) || commuteWays.indexOf(a.way) - commuteWays.indexOf(b.way));
}

export function keptJourneys(journeys: readonly CommuteJourney[], at: Date): CommuteJourney[] {
  const since = new Date(at.getTime() - keptDays * 86_400_000).toISOString().slice(0, 10);
  return journeys.filter((journey) => journey.day >= since).slice(-keptMost);
}

export function withJourney(journeys: readonly CommuteJourney[], journey: CommuteJourney, at: Date): CommuteJourney[] {
  return keptJourneys(sorted([...journeys.filter((one) => one.day !== journey.day || one.way !== journey.way), journey]), at);
}

export function readMonth(value: unknown): string | null | undefined {
  if (value === undefined || value === "") return null;
  return typeof value === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(value) ? value : undefined;
}

export function createCommute(ways: WaySettings[], options: { file?: string; note?: CommuteNote; ride?: RideReader; save?: (file: string, text: string) => Promise<void> } = {}): Commute {
  const file = options.file ?? commuteFile;
  let rideRead = options.ride;
  const save =
    options.save ??
    (async (path: string, text: string) => {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      await saveAtomically(path, text);
    });
  const settingsOf = new Map(ways.map((one) => [one.way, one]));
  let day = "";
  const seen = new Map<CommuteWay, WaySeen>();
  const done = new Set<CommuteWay>();
  const unsaved = new Map<CommuteWay, CommuteJourney>();
  let journeys: CommuteJourney[] | null = null;
  let bad = false;
  let queue: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };
  const loaded = async (): Promise<CommuteJourney[]> => {
    if (journeys !== null) return journeys;
    let text: string | null = null;
    let unreadable = false;
    try {
      text = await readFile(file, "utf8");
    } catch (error) {
      unreadable = (error as NodeJS.ErrnoException).code !== "ENOENT";
    }
    const read = text === null ? null : readCommuteFile(text);
    if (unreadable || (text !== null && read === null)) {
      if (!bad) options.note?.({ event: unreadable ? "unreadable" : "bad file" }, unreadable ? "the commute log couldn't be read, so it shows empty and records nothing until it's fixed" : "the commute log's file wasn't the right shape, so it shows empty and records nothing until it's fixed");
      bad = true;
      return [];
    }
    bad = false;
    journeys = read ?? [];
    return journeys;
  };
  const record = (journey: CommuteJourney, at: Date, again: boolean) =>
    inTurn(async () => {
      const before = await loaded();
      if (bad) return false;
      const next = withJourney(before, journey, at);
      try {
        await save(file, `${JSON.stringify({ journeys: next })}\n`);
      } catch {
        if (!again) options.note?.({ event: "not saved", way: journey.way }, "the commute log couldn't save a journey, so it tries again each minute until the day ends");
        return false;
      }
      journeys = next;
      options.note?.({ event: "recorded", way: journey.way, trains: journey.trains.length, known: journey.taken !== null, late: journey.late ?? -1, lost: journey.lost ?? -1 }, "recorded a commute");
      return true;
    });
  const finish = async (way: CommuteWay, on: string, at: Date): Promise<boolean> => {
    const over = () => {
      done.add(way);
      seen.delete(way);
      unsaved.delete(way);
    };
    const before = unsaved.get(way);
    let journey = before ?? null;
    if (journey === null) {
      const settings = settingsOf.get(way);
      const kept = seen.get(way);
      const made = settings === undefined || kept === undefined ? null : journeyOf(on, kept, settings);
      if (made === null) {
        over();
        return false;
      }
      const ride = made.ride ?? (made.taken === null || rideRead === undefined ? null : await rideRead(on, way, made.taken).catch(() => null));
      journey = { ...made, ride: isMinutes(ride) ? ride : null };
    }
    if (!(await record(journey, at, before !== undefined))) {
      unsaved.set(way, journey);
      return false;
    }
    over();
    return true;
  };
  const dayOf = async (at: Date) => {
    const time = londonNow(at);
    if (time.day !== day) {
      const before = day;
      for (const way of [...seen.keys()]) if (!done.has(way)) await finish(way, before, at);
      day = time.day;
      seen.clear();
      done.clear();
      unsaved.clear();
    }
    return time;
  };
  let rolling: Promise<unknown> = Promise.resolve();
  return {
    see(way, sighting, at) {
      const settings = settingsOf.get(way);
      if (settings === undefined) return;
      rolling = rolling.then(async () => {
        const time = await dayOf(at);
        if (done.has(way) || time.minutes > settings.until) return;
        const kept = seen.get(way) ?? freshSeen(settings);
        noteSighting(kept, sighting, settings);
        seen.set(way, kept);
      }).catch(() => undefined);
    },
    tap(at, leaves) {
      rolling = rolling.then(async () => {
        const time = await dayOf(at);
        const settings = ways.find((one) => time.minutes >= one.from && time.minutes <= one.until);
        if (settings === undefined || done.has(settings.way)) return;
        const kept = seen.get(settings.way) ?? freshSeen(settings);
        kept.tap = { minutes: time.minutes, leaves };
        seen.set(settings.way, kept);
      }).catch(() => undefined);
    },
    untap(at) {
      rolling = rolling.then(async () => {
        const time = await dayOf(at);
        const settings = ways.find((one) => time.minutes >= one.from && time.minutes <= one.until);
        const kept = settings === undefined ? undefined : seen.get(settings.way);
        if (kept !== undefined) kept.tap = null;
      }).catch(() => undefined);
    },
    async tick(now) {
      let recorded = 0;
      const work = rolling.then(async () => {
        const time = await dayOf(now);
        for (const settings of ways) if (!done.has(settings.way) && seen.has(settings.way) && time.minutes > settings.until && (await finish(settings.way, day, now))) recorded++;
      });
      rolling = work.catch(() => undefined);
      await work;
      return recorded;
    },
    async view(now, asked) {
      await rolling;
      const at = londonNow(now);
      const month = asked ?? monthOf(at.day);
      const all = await inTurn(loaded);
      const today = at.day === day ? ways.flatMap((one) => {
        const kept = seen.get(one.way);
        return kept === undefined ? [] : [{ way: one.way, trains: kept.trains.size, tapped: kept.tap !== null }];
      }) : [];
      return {
        at: now.toISOString(),
        month,
        lateFrom,
        stats: monthStats(month, all),
        months: monthLines(month, all),
        journeys: all.filter((journey) => monthOf(journey.day) === month).slice(-shownMost * 2).reverse(),
        today,
        kept: { journeys: all.length, from: all[0]?.day ?? null },
        trams: "not counted",
        ...(bad ? { damaged: true as const } : {}),
      };
    },
    async load() {
      await inTurn(loaded);
    },
    kept() {
      return inTurn(async () => {
        const all = await loaded();
        const first = all.map((one) => one.day).sort()[0];
        return { journeys: all.length, oldest: first === undefined ? null : `${first}T00:00:00.000Z` };
      });
    },
    async forget() {
      await rolling;
      await inTurn(async () => {
        await save(file, `${JSON.stringify({ journeys: [] })}\n`);
        journeys = [];
        bad = false;
        seen.clear();
        unsaved.clear();
      });
    },
    rides(read) {
      rideRead = read;
    },
    lastTapped: () => inTurn(async () => (await loaded()).findLast((one) => one.by === "tap" && one.taken !== null && !one.trains.some((train) => train.due === one.taken && train.cancelled)) ?? null),
  };
}

export function withCommuteTap(onBoard: OnBoard, commute: Commute | undefined): OnBoard {
  if (commute === undefined) return onBoard;
  return {
    ...onBoard,
    tap(at, leaves) {
      onBoard.tap(at, leaves);
      commute.tap(at, leaves ?? null);
    },
    untap(at) {
      onBoard.untap?.(at);
      commute.untap?.(at);
    },
  };
}

export function teeCommute<Seen>(get: () => Promise<Seen>, commute: Commute | undefined, way: CommuteWay, sightingOf: (seen: Seen) => Sighting, clock: () => Date = () => new Date()): () => Promise<Seen> {
  if (commute === undefined) return get;
  return async () => {
    const seen = await get();
    commute.see(way, sightingOf(seen), clock());
    return seen;
  };
}
