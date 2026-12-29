import type { RttClient } from "../rtt/client.js";
import { dayAfter, londonClockOf, londonDayOf, londonLocalMs, minutesOfClock } from "../rtt/clock.js";
import { leftOf, type RunView, type TrainExplorer } from "../trainexplorer/explorer.js";
import { mostWhy, pageRereadMs } from "../trainexplorer/page.js";
import { createKeptPage } from "../rtt/kept-page.js";
import { failure } from "../trainexplorer/routes.js";
import { runCore, type RunCore } from "../trainexplorer/run.js";
import { dayWords, journeysRereadMs, mostWallOptions, refreshJourneys } from "../journeys/page.js";
import type { JourneyOption, JourneySearch, JourneysView } from "../journeys/search.js";

export const mostRows = 14;
export const mostDiagramReads = 4;
export const runKeptTodayMs = 3 * 60_000;
export const fillMs = 60_000;
export const runKeptLaterMs = 30 * 60_000;
export const mostKeptRuns = 40;
export const edgeMs = 4 * 60_000;
export const outsideMs = 60 * 60_000;
export const tickMinutes: readonly number[] = [5, 10, 15, 20, 30, 60, 120, 180];
export const mostTicks = 8;
export const readReserve = { minute: 2, hour: 20, day: 160 } as const;

export type RideStop = { code: string | null; name: string; arriveMs: number | null; departMs: number | null };
export type Ride = { option: number; headcode: string | null; stops: RideStop[]; board: number; alight: number; full: boolean; late: number | null; cancelled: boolean };
export type RideMeet = { option: number; code: string | null; name: string; arrives: number; departs: number; minutes: number; need: number; ok: boolean; tight: boolean };
export type DiagramPoint = [number, number];
export type DiagramStation = { name: string; kind: "end" | "change" | "stop" };
export type DiagramLine = { option: number; headcode: string | null; ride: DiagramPoint[]; before: DiagramPoint[]; after: DiagramPoint[]; full: boolean; late: number | null; cancelled: boolean };
export type DiagramMeet = { option: number; row: number; arrives: number; departs: number; minutes: number; need: number; ok: boolean; tight: boolean };
export type DiagramOption = { departs: string; arrives: string; minutes: number; changes: number; tight: boolean; gone: boolean; fastest: boolean; fewest: boolean };
export type DiagramTick = { ms: number; label: string };
export type DiagramPage = {
  kind: "traindiagram";
  state: "none" | "ok" | "failed";
  why: string | null;
  standIn: boolean;
  what: "journeys" | "train" | null;
  from: string;
  to: string;
  mode: "after" | "by" | "train";
  time: string;
  day: string;
  at: number;
  startMs: number;
  endMs: number;
  ticks: DiagramTick[];
  stations: DiagramStation[];
  lines: DiagramLine[];
  meets: DiagramMeet[];
  options: DiagramOption[];
  hidden: number;
  endsOnly: number;
  credit: string | null;
  bus?: true;
};
export type DiagramFacts = Record<string, number | string | boolean>;
export type TrainDiagram = { page(guest: boolean): Promise<DiagramPage> };

function keyOf(stop: RideStop): string {
  return stop.code ?? `name:${stop.name}`;
}

export function emptyDiagram(standIn: boolean, at: number, why: string | null = null): DiagramPage {
  return { kind: "traindiagram", state: why === null ? "none" : "failed", why: why === null ? null : why.slice(0, mostWhy), standIn, what: null, from: "", to: "", mode: "train", time: "", day: "", at, startMs: at, endMs: at, ticks: [], stations: [], lines: [], meets: [], options: [], hidden: 0, endsOnly: 0, credit: null };
}

export function orderRows(sequences: readonly (readonly string[])[]): string[] {
  const where = new Map<string, number[]>();
  const after = new Map<string, Set<string>>();
  const before = new Map<string, number>();
  for (const sequence of sequences) {
    sequence.forEach((key, i) => {
      where.set(key, [...(where.get(key) ?? []), sequence.length <= 1 ? 0 : i / (sequence.length - 1)]);
      if (!after.has(key)) after.set(key, new Set());
      if (!before.has(key)) before.set(key, 0);
    });
    for (let i = 1; i < sequence.length; i += 1) {
      const from = sequence[i - 1];
      const to = sequence[i];
      if (from === to || after.get(from)?.has(to)) continue;
      after.get(from)?.add(to);
      before.set(to, (before.get(to) ?? 0) + 1);
    }
  }
  const rank = (key: string) => {
    const spots = where.get(key) ?? [0];
    return spots.reduce((sum, one) => sum + one, 0) / spots.length;
  };
  const left = new Set(where.keys());
  const order: string[] = [];
  while (left.size > 0) {
    const ready = [...left].filter((key) => (before.get(key) ?? 0) === 0);
    const pool = ready.length > 0 ? ready : [...left];
    const next = pool.reduce((best, key) => (rank(key) < rank(best) ? key : best));
    left.delete(next);
    order.push(next);
    for (const to of after.get(next) ?? []) before.set(to, (before.get(to) ?? 0) - 1);
    if (ready.length === 0) before.set(next, 0);
  }
  return order;
}

export function keptRows(order: readonly string[], wanted: ReadonlySet<string>, most = mostRows, must: ReadonlySet<string> = new Set()): string[] {
  if (order.length <= most) return [...order];
  const spread = (from: readonly string[], room: number) => (from.length <= room ? [...from] : Array.from({ length: Math.max(0, room) }, (_, i) => from[Math.floor(((i + 0.5) * from.length) / room)]));
  const kept = new Set<string>();
  for (const level of [must, wanted, new Set(order)]) for (const key of spread(order.filter((one) => level.has(one) && !kept.has(one)), most - kept.size)) kept.add(key);
  return order.filter((key) => kept.has(key));
}

function pointsOf(stops: readonly RideStop[], from: number, to: number, rowOf: (stop: RideStop) => number | undefined, firstArrive: boolean, lastDepart: boolean): DiagramPoint[] {
  const points: DiagramPoint[] = [];
  for (let i = Math.max(0, from); i <= Math.min(to, stops.length - 1); i += 1) {
    const stop = stops[i];
    const row = rowOf(stop);
    if (row === undefined) continue;
    const arrive = i === from && !firstArrive ? null : stop.arriveMs;
    const depart = i === to && !lastDepart ? null : stop.departMs;
    if (arrive !== null) points.push([row, arrive]);
    if (depart !== null && depart !== arrive) points.push([row, depart]);
    if (arrive === null && depart === null && (i === from || i === to)) {
      const only = stop.departMs ?? stop.arriveMs;
      if (only !== null) points.push([row, only]);
    }
  }
  return points;
}

export function ticksFor(startMs: number, endMs: number): DiagramTick[] {
  const span = Math.max(1, (endMs - startMs) / 60_000);
  const step = (tickMinutes.find((one) => span / one <= mostTicks) ?? tickMinutes[tickMinutes.length - 1]) * 60_000;
  const ticks: DiagramTick[] = [];
  for (let ms = Math.ceil(startMs / step) * step; ms <= endMs; ms += step) ticks.push({ ms, label: londonClockOf(ms) });
  return ticks;
}

export type DiagramParts = { rides: Ride[]; meets: RideMeet[]; whole: boolean };

export function layDiagram(parts: DiagramParts, at: number): Pick<DiagramPage, "startMs" | "endMs" | "ticks" | "stations" | "lines" | "meets" | "hidden" | "endsOnly"> {
  const sequences = parts.rides.map((ride) => (parts.whole ? ride.stops : ride.stops.slice(ride.board, ride.alight + 1)).map(keyOf));
  const order = orderRows(sequences);
  const ends = new Set<string>();
  const changes = new Set<string>();
  for (const ride of parts.rides) {
    const board = ride.stops[ride.board];
    const alight = ride.stops[ride.alight];
    if (board !== undefined) ends.add(keyOf(board));
    if (alight !== undefined) ends.add(keyOf(alight));
  }
  for (const meet of parts.meets) changes.add(meet.code ?? `name:${meet.name}`);
  const counts = new Map<string, number>();
  for (const sequence of sequences) for (const key of new Set(sequence)) counts.set(key, (counts.get(key) ?? 0) + 1);
  const wanted = new Set([...ends, ...changes, ...[...counts].filter(([, count]) => count > 1).map(([key]) => key)]);
  const rows = keptRows(order, wanted, mostRows, new Set([...ends, ...changes]));
  const rowIndex = new Map(rows.map((key, i) => [key, i]));
  const names = new Map<string, string>();
  for (const ride of parts.rides) for (const stop of ride.stops) if (!names.has(keyOf(stop))) names.set(keyOf(stop), stop.name);
  const firstEnd = parts.rides.length === 0 ? null : keyOf(parts.rides[0].stops[parts.rides[0].board]);
  const lastRides = parts.rides.filter((ride) => ride.option === parts.rides[0]?.option);
  const lastEnd = lastRides.length === 0 ? null : keyOf(lastRides[lastRides.length - 1].stops[lastRides[lastRides.length - 1].alight]);
  const stations: DiagramStation[] = rows.map((key) => ({ name: names.get(key) ?? "", kind: key === firstEnd || key === lastEnd ? "end" : changes.has(key) ? "change" : "stop" }));
  const rowOf = (stop: RideStop) => rowIndex.get(keyOf(stop));
  const lines: DiagramLine[] = parts.rides.map((ride) => ({
    option: ride.option,
    headcode: ride.headcode,
    ride: pointsOf(ride.stops, ride.board, ride.alight, rowOf, false, false),
    before: pointsOf(ride.stops, 0, ride.board, rowOf, true, true),
    after: pointsOf(ride.stops, ride.alight, ride.stops.length - 1, rowOf, true, true),
    full: ride.full,
    late: ride.late,
    cancelled: ride.cancelled,
  }));
  const times = lines.flatMap((line) => line.ride.map((point) => point[1]));
  const startMs = times.length === 0 ? at : Math.floor((Math.min(...times) - edgeMs) / 60_000) * 60_000;
  const endMs = times.length === 0 ? at : Math.ceil((Math.max(...times) + edgeMs) / 60_000) * 60_000;
  const near = (point: DiagramPoint) => point[1] >= startMs - outsideMs && point[1] <= endMs + outsideMs;
  for (const line of lines) {
    line.before = line.before.filter(near);
    line.after = line.after.filter(near);
  }
  const meets: DiagramMeet[] = parts.meets.flatMap((meet) => {
    const row = rowIndex.get(meet.code ?? `name:${meet.name}`);
    return row === undefined ? [] : [{ option: meet.option, row, arrives: meet.arrives, departs: meet.departs, minutes: meet.minutes, need: meet.need, ok: meet.ok, tight: meet.tight }];
  });
  return { startMs, endMs, ticks: ticksFor(startMs, endMs), stations, lines, meets, hidden: Math.max(0, order.length - rows.length), endsOnly: parts.rides.filter((ride) => !ride.full).length };
}

function clockMs(text: string | null, near: number): number | null {
  if (text === null) return null;
  const minutes = minutesOfClock(text);
  if (minutes === null) return null;
  const day = londonDayOf(near);
  return [-1, 0, 1].map((days) => londonLocalMs(dayAfter(day, days), minutes)).reduce((best, ms) => (Math.abs(ms - near) < Math.abs(best - near) ? ms : best));
}

export function trainParts(view: RunView): DiagramParts {
  const board = Math.max(0, view.stops.findIndex((stop) => stop.asked === "from"));
  const boarding = view.stops[board]?.depart?.booked ?? view.stops[board]?.arrive?.booked ?? "";
  const boardMs = londonLocalMs(view.day, minutesOfClock(boarding) ?? 12 * 60);
  const stops: RideStop[] = view.stops.map((stop) => ({ code: stop.code, name: stop.name, arriveMs: null, departMs: null }));
  const place = (i: number, side: "arrive" | "depart", near: number): number => {
    const times = view.stops[i][side];
    const ms = view.stops[i].cancelled || times === null ? null : clockMs(times.expected ?? times.booked, near);
    stops[i][side === "arrive" ? "arriveMs" : "departMs"] = ms;
    return ms ?? near;
  };
  let near = boardMs;
  for (let i = board; i < stops.length; i += 1) near = place(i, "depart", place(i, "arrive", near));
  near = boardMs;
  for (let i = board - 1; i >= 0; i -= 1) near = place(i, "arrive", place(i, "depart", near));
  const asked = view.stops.findIndex((stop) => stop.asked === "to");
  return { rides: [{ option: 0, headcode: view.train.headcode, stops, board, alight: asked > board ? asked : stops.length - 1, full: true, late: view.train.late, cancelled: view.train.cancelled }], meets: [], whole: true };
}

export function pickedOptions(view: JourneysView): JourneyOption[] {
  const shown = view.options.filter((one) => !one.gone);
  const pool = shown.length > 0 ? shown : view.options;
  return view.mode === "by" ? pool.slice(-mostWallOptions) : pool.slice(0, mostWallOptions);
}

export function runKey(identity: string, date: string): string {
  return `${identity}|${date}`;
}

export function journeyParts(options: readonly JourneyOption[], runs: ReadonlyMap<string, RunCore | null>): DiagramParts {
  const rides: Ride[] = [];
  const meets: RideMeet[] = [];
  options.forEach((option, index) => {
    option.legs.forEach((leg, i) => {
      const core = runs.get(runKey(leg.identity, leg.date)) ?? null;
      const ends: RideStop[] = [
        { code: leg.from.code, name: leg.from.name, arriveMs: null, departMs: leg.departsMs },
        { code: leg.to.code, name: leg.to.name, arriveMs: leg.arrivesMs, departMs: null },
      ];
      const fitting = core !== null && core.legs[core.fromIndex]?.stop.code === leg.from.code && core.legs[core.toIndex]?.stop.code === leg.to.code;
      const stops: RideStop[] = fitting ? core.legs.map((one) => ({ code: one.stop.code, name: one.stop.name, arriveMs: one.stop.cancelled ? null : one.arriveMs, departMs: one.stop.cancelled ? null : one.departMs })) : ends;
      rides.push({ option: index, headcode: leg.headcode, stops, board: fitting ? core.fromIndex : 0, alight: fitting ? core.toIndex : 1, full: fitting, late: leg.from.late, cancelled: fitting ? core.cancelled : false });
      const next = option.legs[i + 1];
      const check = option.checks[i];
      if (next !== undefined && check !== undefined) meets.push({ option: index, code: check.at.code, name: check.at.name, arrives: leg.arrivesMs, departs: next.departsMs, minutes: check.minutes, need: check.need, ok: check.ok, tight: check.tight });
    });
  });
  return { rides, meets, whole: false };
}

export function canRead(client: RttClient): boolean {
  const budget = client.budget();
  const left = leftOf(budget);
  return budget.holdUntil === null && left.minute > readReserve.minute && left.hour > Math.max(readReserve.hour, client.reserve?.() ?? 0) && left.day > readReserve.day;
}

export function createTrainDiagram(explorer: TrainExplorer, search: JourneySearch | undefined, options: { now?: () => number; log?: (facts: DiagramFacts) => void } = {}): TrainDiagram {
  const now = options.now ?? Date.now;
  const client = explorer.client;
  const kept = new Map<string, { at: number; keepMs: number; core: RunCore | null }>();

  const runsFor = async (picked: readonly JourneyOption[]): Promise<{ runs: Map<string, RunCore | null>; read: number; skipped: number }> => {
    const runs = new Map<string, RunCore | null>();
    let read = 0;
    let skipped = 0;
    const today = londonDayOf(now());
    for (const leg of picked.flatMap((one) => one.legs)) {
      const key = runKey(leg.identity, leg.date);
      if (runs.has(key)) continue;
      const held = kept.get(key);
      if (held !== undefined && now() - held.at < held.keepMs) {
        runs.set(key, held.core);
        continue;
      }
      if (read >= mostDiagramReads || !canRead(client)) {
        skipped += 1;
        runs.set(key, held?.core ?? null);
        continue;
      }
      read += 1;
      let core: RunCore | null = null;
      try {
        core = runCore(await client.service(leg.identity, leg.date), leg.from.code, leg.to.code, leg.departsMs);
      } catch {
        core = held?.core ?? null;
      }
      if (kept.size >= mostKeptRuns) kept.clear();
      kept.set(key, { at: now(), keepMs: leg.date === today ? runKeptTodayMs : runKeptLaterMs, core });
      runs.set(key, core);
    }
    return { runs, read, skipped };
  };

  const journeysPage = async (view: JourneysView, at: number): Promise<DiagramPage> => {
    const picked = pickedOptions(view);
    const { runs, read, skipped } = await runsFor(picked);
    const laid = layDiagram(journeyParts(picked, runs), at);
    options.log?.({ what: "journeys", options: picked.length, rows: laid.stations.length, lines: laid.lines.length, meets: laid.meets.length, read, skipped, endsOnly: laid.endsOnly, hidden: laid.hidden, ms: now() - at, standIn: view.standIn });
    return {
      kind: "traindiagram",
      state: "ok",
      why: null,
      standIn: view.standIn,
      what: "journeys",
      from: view.from.name,
      to: view.to.name,
      mode: view.mode,
      time: view.time,
      day: dayWords(view.day, at),
      at,
      ...laid,
      options: picked.map((one) => ({ departs: one.departs, arrives: one.arrives, minutes: one.minutes, changes: one.changes, tight: one.tight, gone: one.gone, fastest: one.fastest, fewest: one.fewest })),
      credit: view.credit,
    };
  };

  const trainPage = (view: RunView, at: number): DiagramPage => {
    const laid = layDiagram(trainParts(view), at);
    options.log?.({ what: "train", rows: laid.stations.length, hidden: laid.hidden, ms: now() - at, standIn: view.standIn });
    return { kind: "traindiagram", state: "ok", why: null, standIn: view.standIn, what: "train", from: view.train.from, to: view.train.to, mode: "train", time: view.train.departs, day: dayWords(view.day, at), at, ...laid, options: [], credit: view.credit, ...(view.train.bus === true ? { bus: true as const } : {}) };
  };

  const failed = (error: unknown, at: number): DiagramPage => {
    const why = failure(error).body.error;
    options.log?.({ what: "failed", ms: now() - at });
    return emptyDiagram(client.standIn, at, typeof why === "string" ? why : "Couldn't draw the diagram");
  };
  const good = (page: DiagramPage) => page.state === "ok";
  const keptRun = createKeptPage<DiagramPage>(pageRereadMs, now);
  const keptJourneys = createKeptPage<DiagramPage>((page) => (page.endsOnly > 0 ? fillMs : journeysRereadMs), now);
  let shownView: JourneysView | null = null;
  let refreshedAt = 0;

  return {
    async page(guest) {
      const at = now();
      const journeyAsk = search?.shown() ?? null;
      const journeysAt = search?.shownAt() ?? null;
      const runAt = explorer.shownAt();
      const runAsk = explorer.shown();
      if (search !== undefined && journeyAsk !== null && journeysAt !== null && (runAt === null || journeysAt >= runAt)) {
        keptRun.forget();
        const fresh = async (): Promise<DiagramPage> => {
          try {
            shownView = await search.search(journeyAsk);
            refreshedAt = now();
            return await journeysPage(shownView, now());
          } catch (error) {
            return failed(error, at);
          }
        };
        const again = async (last: DiagramPage): Promise<DiagramPage> => {
          if (shownView === null) return fresh();
          if (last.endsOnly === 0 || now() - refreshedAt >= journeysRereadMs) {
            const newer = await refreshJourneys(shownView, client, now());
            if (newer === null) return fresh();
            shownView = newer;
            refreshedAt = now();
          }
          return journeysPage(shownView, now());
        };
        return keptJourneys.read(`${journeysAt}|${JSON.stringify(journeyAsk)}`, fresh, good, again);
      }
      keptJourneys.forget();
      if (runAsk === null) {
        keptRun.forget();
        return emptyDiagram(client.standIn, at);
      }
      return keptRun.read(`${runAt ?? 0}|${guest}|${JSON.stringify(runAsk)}`, async () => {
        try {
          return trainPage(await explorer.run(runAsk, guest), now());
        } catch (error) {
          return failed(error, at);
        }
      }, good);
    },
  };
}
