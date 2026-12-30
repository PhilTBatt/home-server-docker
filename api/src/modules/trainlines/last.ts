import { mkdir, readFile, rm } from "node:fs/promises";
import { dirname } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import type { CommuteJourney } from "../commute/record.js";
import { bytesOn, type PersonalStore } from "../privacy/stores.js";
import { reserved } from "../rtt/client.js";
import { londonDayOf, londonLocalMs, minutesOfClock } from "../rtt/clock.js";
import type { RunView, TrainExplorer } from "../trainexplorer/explorer.js";
import type { RunAsk } from "../trainexplorer/run.js";
import type { OnBoard } from "../trains/change-watch.js";
import type { LeaveNudge } from "../trains/leave.js";
import { nightEnds, type MyTrainReader, type MyWay } from "../trains/my-train.js";
import { canRead } from "./diagram.js";
import { emptyMap, placeOf, trainOnMap, shownTone, type MapFacts, type TrainMapPage } from "./map-line.js";
import type { PlacesRead } from "./places.js";

export type SetOff = { way: MyWay; day: string; leaves: string; from: string; to: string };
export type JourneyTime = { at: string; late: number | null; seen: boolean };
export type KeptStop = { code: string | null; name: string };
export type KeptRun = { stops: KeptStop[]; left: JourneyTime | null; gotIn: JourneyTime | null };
export type KeptJourney = SetOff & { run: KeptRun | null };
export type LastFile = { on: SetOff | null; last: KeptJourney | null };
export type LastJourneyView = { way: MyWay; day: string; today: string; leaves: string; from: string; to: string; left: JourneyTime | null; gotIn: JourneyTime | null; ends: boolean; sure: boolean; changed: boolean };
export type LastPage = { kind: "lasttrain"; journey: LastJourneyView | null; on: string | null; damaged: boolean; map: TrainMapPage };
export type LastJourney = {
  note(way: MyWay, leaves: string, now: Date): Promise<void>;
  undo(now: Date): Promise<void>;
  tick(now: Date): Promise<void>;
  page(now: Date): Promise<LastPage>;
  kept(): Promise<{ journeys: number; oldest: string | null } | null>;
  forget(now: Date): Promise<void>;
};
export type LastOptions = {
  explorer: TrainExplorer;
  places: PlacesRead;
  ask: (way: MyWay, leaves: string, now: Date) => Promise<RunAsk | null>;
  changes: (way: MyWay) => boolean;
  logged?: () => Promise<CommuteJourney | null>;
  file?: string;
  log?: (facts: MapFacts) => void;
};

export const lastFile = "/data/last-train.json";
export const lastFileMostBytes = 16 * 1024;
export const lastTickMs = 60_000;
export const firstLookMinutes = 20;
export const againMinutes = 10;
export const unseenMinutes = 30;
export const giveUpMinutes = 6 * 60;
export const mostLastStops = 80;

const codePattern = /^[A-Z]{3}$/;
const dayPattern = /^\d{4}-\d\d-\d\d$/;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function keysAre(value: Record<string, unknown>, keys: string): boolean {
  return Object.keys(value).sort().join(",") === keys;
}

function isClock(value: unknown): value is string {
  return typeof value === "string" && minutesOfClock(value) !== null;
}

function isSetOff(value: Record<string, unknown>): boolean {
  return (value.way === "out" || value.way === "home") && typeof value.day === "string" && dayPattern.test(value.day) && Number.isFinite(Date.parse(`${value.day}T12:00:00Z`)) && isClock(value.leaves) && [value.from, value.to].every((code) => typeof code === "string" && codePattern.test(code));
}

function isTime(value: unknown): boolean {
  return value === null || (isObject(value) && keysAre(value, "at,late,seen") && isClock(value.at) && (value.late === null || (Number.isInteger(value.late) && Math.abs(value.late as number) < 1440)) && typeof value.seen === "boolean");
}

function isRun(value: unknown): boolean {
  return value === null || (isObject(value) && keysAre(value, "gotIn,left,stops") && isTime(value.left) && isTime(value.gotIn) && Array.isArray(value.stops) && value.stops.length >= 2 && value.stops.length <= mostLastStops && value.stops.every((stop) => isObject(stop) && keysAre(stop, "code,name") && (stop.code === null || (typeof stop.code === "string" && stop.code.length <= 8)) && typeof stop.name === "string" && stop.name.length <= 60));
}

export function readLastFile(words: string): LastFile | null {
  if (Buffer.byteLength(words) > lastFileMostBytes) return null;
  let value: unknown;
  try {
    value = JSON.parse(words);
  } catch {
    return null;
  }
  if (!isObject(value) || !keysAre(value, "last,on")) return null;
  const { on, last } = value;
  if (!(on === null || (isObject(on) && keysAre(on, "day,from,leaves,to,way") && isSetOff(on)))) return null;
  if (!(last === null || (isObject(last) && keysAre(last, "day,from,leaves,run,to,way") && isSetOff(last) && isRun(last.run)))) return null;
  return value as LastFile;
}

function timeOf(times: { booked: string | null; expected: string | null; actual: boolean; late: number | null } | null): JourneyTime | null {
  const at = times === null ? null : (times.expected ?? times.booked);
  return times === null || at === null ? null : { at, late: times.late, seen: times.actual };
}

export function runKept(view: RunView): KeptRun | "cancelled" | null {
  const from = view.stops.findIndex((stop) => stop.asked === "from");
  const to = view.stops.findIndex((stop) => stop.asked === "to");
  if (from === -1 || to <= from) return null;
  if (view.train.cancelled || view.stops[from].cancelled || view.stops[to].cancelled) return "cancelled";
  const stops = view.stops.slice(from, to + 1).filter((stop) => !stop.cancelled).map((stop) => ({ code: stop.code, name: stop.name.slice(0, 60) }));
  if (stops.length > mostLastStops) return null;
  return { stops, left: timeOf(view.stops[from].depart), gotIn: timeOf(view.stops[to].arrive ?? view.stops[to].depart) };
}

export const forgottenFile = (file: string) => `${file.replace(/\.json$/, "")}-forgotten.json`;

export async function forgetLast(file: string, now: Date): Promise<void> {
  await rm(file, { force: true });
  await mkdir(dirname(file), { recursive: true, mode: 0o700 });
  await saveAtomically(forgottenFile(file), `${JSON.stringify({ at: now.getTime() })}\n`);
}

async function forgottenAt(file: string): Promise<number> {
  try {
    const value: unknown = JSON.parse(await readFile(forgottenFile(file), "utf8"));
    return isObject(value) && Number.isSafeInteger(value.at) ? (value.at as number) : Infinity;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ENOENT" ? -Infinity : Infinity;
  }
}

const eveningOf = (ms: number) => londonDayOf(ms - nightEnds * 60_000);

export function createLastJourney(options: LastOptions): LastJourney {
  const { explorer } = options;
  const file = options.file ?? lastFile;
  let held: LastFile | null = null;
  let told = false;
  let next = -Infinity;
  let missed = 0;
  let logged: { key: string; run: KeptRun | "cancelled" | null; until: number } | null = null;
  let queue: Promise<unknown> = Promise.resolve();
  const inTurn = <Value>(work: () => Promise<Value>): Promise<Value> => {
    const made = queue.then(work, work);
    queue = made.catch(() => undefined);
    return made;
  };

  const loaded = async (): Promise<LastFile | null> => {
    if (held !== null) return held;
    let words: string | null = null;
    try {
      words = await readFile(file, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return (held = { on: null, last: null });
    }
    held = words === null ? null : readLastFile(words);
    if (held === null && !told) options.log?.({ last: "bad file" });
    told = held === null;
    return held;
  };

  const save = async (kept: LastFile) => {
    held = kept;
    try {
      await mkdir(dirname(file), { recursive: true, mode: 0o700 });
      await saveAtomically(file, `${JSON.stringify(kept)}\n`);
    } catch {
      options.log?.({ last: "not saved" });
    }
  };

  const leftAt = (off: SetOff) => londonLocalMs(off.day, minutesOfClock(off.leaves) ?? 0);
  const minutesTo = (off: SetOff, clock: string, now: Date) => {
    const ride = ((minutesOfClock(clock) ?? 0) - (minutesOfClock(off.leaves) ?? 0) + 1440) % 1440;
    return Math.round((leftAt(off) - now.getTime()) / 60_000) + ride;
  };

  const read = async (off: SetOff): Promise<KeptRun | "cancelled" | null> => runKept(await explorer.run({ from: off.from, at: off.leaves, day: off.day, to: off.to }, false, reserved(explorer.client, "page")));

  const settle = async (now: Date): Promise<void> => {
    const kept = await loaded();
    if (kept === null || kept.on === null) return;
    const off = kept.on;
    const since = -minutesTo(off, off.leaves, now);
    if (since < firstLookMinutes || (now.getTime() < next && since < giveUpMinutes)) return;
    const later = (minutes: number) => {
      next = now.getTime() + minutes * 60_000;
    };
    const over = since >= giveUpMinutes;
    let run: KeptRun | "cancelled" | null = null;
    if (canRead(explorer.client)) {
      run = await read(off).catch(() => null);
      if (run === null) missed += 1;
    }
    if (run === "cancelled") {
      options.log?.({ last: "cancelled" });
      return save({ on: null, last: kept.last });
    }
    const left = run?.gotIn === null || run === null ? null : minutesTo(off, run.gotIn.at, now);
    if (run !== null && (run.gotIn?.seen === true || over || (left !== null && left <= -unseenMinutes))) {
      options.log?.({ last: "kept", stops: run.stops.length, seen: run.gotIn?.seen === true });
      return save({ on: null, last: { ...off, run } });
    }
    if (over) {
      options.log?.({ last: "ends only" });
      return save({ on: null, last: { ...off, run: null } });
    }
    later(run === null ? againMinutes * 2 ** Math.min(missed, 4) : left !== null && left > 0 ? left + 2 : againMinutes);
  };

  const fromLog = async (now: Date): Promise<KeptJourney | null> => {
    const journey = (await options.logged?.().catch(() => null)) ?? null;
    if (journey === null || journey.taken === null) return null;
    const way: MyWay = journey.way === "morning" ? "out" : "home";
    const ask = await options.ask(way, journey.taken, now);
    if (ask === null || ask.to === null) return null;
    const off: SetOff = { way, day: journey.day, leaves: journey.taken, from: ask.from, to: ask.to };
    if (leftAt(off) <= (await forgottenAt(file))) return null;
    const key = JSON.stringify(off);
    if (logged?.key !== key || now.getTime() >= logged.until) {
      const run = canRead(explorer.client) ? await read(off).catch(() => null) : null;
      logged = { key, run, until: run === null ? now.getTime() + 60 * 60_000 : Infinity };
    }
    return logged.run === "cancelled" ? null : { ...off, run: logged.run };
  };

  return {
    note: (way, leaves, now) =>
      inTurn(async () => {
        const ask = await options.ask(way, leaves, now);
        const kept = await loaded();
        if (kept === null || ask === null || ask.to === null) return;
        const on: SetOff = { way, day: ask.day, leaves, from: ask.from, to: ask.to };
        if (JSON.stringify(kept.on) === JSON.stringify(on)) return;
        const before = kept.on !== null && (kept.on.way !== way || eveningOf(leftAt(kept.on)) !== eveningOf(leftAt(on))) ? { ...kept.on, run: null } : kept.last;
        next = -Infinity;
        missed = 0;
        await save({ on, last: before });
      }),
    undo: (now) =>
      inTurn(async () => {
        const kept = await loaded();
        if (kept === null) return;
        const wrong = (one: SetOff | null) => one?.way === "home" && eveningOf(leftAt(one)) === eveningOf(now.getTime());
        const riding = kept.on?.way === "home";
        if (!riding && !wrong(kept.last)) return;
        await save(riding ? { on: null, last: kept.last } : { on: kept.on, last: null });
      }),
    tick: (now) => inTurn(() => settle(now)),
    page: (now) =>
      inTurn(async () => {
        await settle(now);
        const kept = await loaded();
        const at = now.getTime();
        const known = await options.places();
        const { client } = explorer;
        const credit = [client.credit, ...known.credits].join(". ");
        const journey = kept?.last ?? (kept === null ? null : await fromLog(now));
        const page = { kind: "lasttrain" as const, on: kept?.on?.leaves ?? null, damaged: kept === null };
        if (journey === null) return { ...page, journey: null, map: emptyMap(client.standIn, at, credit, null, known.kept) };
        const nameOf = (code: string) => known.positionOf(code)?.name ?? code;
        const stops = journey.run?.stops ?? [{ code: journey.from, name: nameOf(journey.from) }, { code: journey.to, name: nameOf(journey.to) }];
        const from = stops[0].name;
        const drawn = trainOnMap(known, "shown", `${journey.leaves} from ${from}`, shownTone, stops, [0, stops.length - 1], null);
        const ends = [placeOf(known, stops[0]), placeOf(known, stops[stops.length - 1])].filter((one) => one !== null);
        const train = journey.run !== null ? drawn : { ...drawn, path: [], gaps: ends.length === 2 ? [ends] : [] };
        options.log?.({ last: "looked", stops: train.total, placed: train.known, sure: kept?.last !== null });
        return {
          ...page,
          journey: { way: journey.way, day: journey.day, today: londonDayOf(at), leaves: journey.leaves, from, to: stops[stops.length - 1].name, left: journey.run?.left ?? null, gotIn: journey.run?.gotIn ?? null, ends: journey.run === null, sure: kept?.last !== null, changed: options.changes(journey.way) },
          map: { kind: "trainmap", state: "ok", why: null, standIn: client.standIn, at, trains: [train], places: known.kept, credit },
        };
      }),
    kept: () =>
      inTurn(async () => {
        const kept = await loaded();
        if (kept === null) return null;
        const days = [kept.last?.day, kept.on?.day].filter((day) => day !== undefined).sort();
        return { journeys: days.length, oldest: days[0] === undefined ? null : `${days[0]}T00:00:00.000Z` };
      }),
    forget: (now) =>
      inTurn(async () => {
        await forgetLast(file, now);
        held = { on: null, last: null };
        logged = null;
        told = false;
      }),
  };
}

export function withLastTap(onBoard: OnBoard | undefined, last: Pick<LastJourney, "note"> | undefined, way: (at: Date) => MyWay, nudge?: Pick<LeaveNudge, "view">): OnBoard | undefined {
  if (onBoard === undefined || last === undefined) return onBoard;
  return {
    ...onBoard,
    tap(at, leaves) {
      const view = leaves == null ? nudge?.view(at) : undefined;
      const named = view !== undefined && (view.state === "waiting" || view.state === "sent") ? view.train : null;
      onBoard.tap(at, leaves);
      const train = leaves ?? named;
      if (train !== null) void last.note(leaves == null ? "out" : way(at), train, at).catch(() => undefined);
    },
  };
}

export function withLastTake(train: Pick<MyTrainReader, "home" | "take">, last: () => Pick<LastJourney, "note" | "undo"> | undefined): Pick<MyTrainReader, "home" | "take"> {
  return {
    home: (now) => train.home(now),
    async take(now, leaves) {
      if (!(await train.take(now, leaves))) return false;
      await (leaves === null ? last()?.undo(now) : last()?.note("home", leaves, now))?.catch(() => undefined);
      return true;
    },
  };
}

export function lastStore(last: LastJourney, file = lastFile): PersonalStore {
  return {
    id: "last-train",
    title: "Your last train journey",
    holds: "The last train you told the hub you were on, and the one you're on now: the day, its stations, when it left and got in and how late, for Travel's map. After Forget, only when you forgot it, so the commute log's isn't offered instead",
    kept: "One journey, until the next one or you forget it",
    place: "disk",
    async count() {
      const held = await last.kept();
      return { items: held?.journeys ?? null, unit: "journeys", bytes: await bytesOn([file]), oldest: held?.oldest ?? null };
    },
    async forget(now) {
      await last.forget(now);
      return "forgot";
    },
  };
}
