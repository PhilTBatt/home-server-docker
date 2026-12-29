import type { RttClient } from "../rtt/client.js";
import { londonClockOf, londonDayOf, londonLocalMs, minutesOfClock } from "../rtt/clock.js";
import { findStation, leftOf } from "../trainexplorer/explorer.js";
import { readDay, stationTextPattern } from "../trainexplorer/run.js";
import { minuteMs, optionsAfter, optionsBy, prepareTimetable, scanEarliest, type Connection, type Footpath, type Journey, type ScanRules } from "./csa.js";
import { createGatherer, seenStop, tripKey, type GatherFacts, type Gathered, type Gatherer, type SeenStop, type TrainConnection } from "./gather.js";

export const spanHours = 3;
export const optionCount = 4;
export const mostOptions = 6;
export const defaultChangeMinutes = 5;
export const leastChangeMinutes = 1;
export const mostChangeMinutes = 30;
export const tightSpareMinutes = 2;
export const soonMinutes = 90;
export const mostSoon = 12;
export const mostTrips = 2;
export const todayKeptMs = 2 * 60_000;
export const laterKeptMs = 30 * 60_000;
export const mostKeptSearches = 20;
export const journeyMisses = [
  "One change at most: journeys needing two changes aren't searched",
  "Changes only at the stations searched, which come from the trains' own stops",
  "No walks between different stations, and no trams yet",
  "The same change time at every station, whatever the platforms",
] as const;

export type JourneyAsk = { from: string; to: string; day: string; after: string | null; by: string | null; change: number | null; via: string | null };
export type SoonAsk = { station: string; after: string; day: string; change: number | null };
export type PlaceView = { code: string; name: string };
export type LegEnd = PlaceView & { booked: string | null; expected: string | null; late: number | null; platform: string | null; confirmed: boolean };
export type JourneyLeg = { identity: string; date: string; headcode: string | null; operator: string | null; origin: string; destination: string; from: LegEnd; to: LegEnd; departsMs: number; arrivesMs: number; minutes: number };
export type ChangeCheck = { at: PlaceView; arrives: string; departs: string; minutes: number; need: number; ok: boolean; spare: number; tight: boolean; bookedMinutes: number | null; bookedOk: boolean | null; platforms: { off: string | null; on: string | null } };
export type JourneyOption = { departs: string; arrives: string; departsMs: number; arrivesMs: number; minutes: number; changes: number; legs: JourneyLeg[]; checks: ChangeCheck[]; fastest: boolean; fewest: boolean; tight: boolean; gone: boolean };
export type Searched = { stations: PlaceView[]; reads: number; most: number; sampled: number; stopped: "limit" | "budget" | null; note: string };
export type JourneysView = { at: string; day: string; mode: "after" | "by"; time: string; from: PlaceView; to: PlaceView; via: PlaceView | null; changeMinutes: number; options: JourneyOption[]; searched: Searched; misses: readonly string[]; standIn: boolean; credit: string; left: { minute: number; hour: number; day: number } };
export type SoonTrain = { departs: string; expected: string | null; late: number | null; platform: string | null; confirmed: boolean; headcode: string | null; origin: string; destination: string; gap: number; ok: boolean; tight: boolean };
export type SoonView = { at: string; day: string; station: PlaceView; after: string; changeMinutes: number; trains: SoonTrain[]; standIn: boolean; credit: string; left: { minute: number; hour: number; day: number } };
export type SearchExtra = { avoidTrips?: readonly string[]; avoidStations?: readonly string[]; mostReads?: number; count?: number; footpaths?: readonly Footpath[]; mostTrips?: number };
export type JourneySearch = {
  client: RttClient;
  gatherer: Gatherer;
  changeMinutes: number;
  search(ask: JourneyAsk, extra?: SearchExtra): Promise<JourneysView>;
  soon(ask: SoonAsk): Promise<SoonView>;
  show(ask: JourneyAsk): void;
  shown(): JourneyAsk | null;
  shownAt(): number | null;
};
export type SearchOptions = { now?: () => number; changeMinutes?: number; gatherer?: Gatherer; log?: (facts: GatherFacts) => void };

function readMinutes(value: unknown): number | null | string {
  if (value === undefined || value === "") return null;
  if (typeof value === "number" && Number.isInteger(value) && value >= leastChangeMinutes && value <= mostChangeMinutes) return value;
  if (typeof value === "string" && /^\d{1,2}$/.test(value) && Number(value) >= leastChangeMinutes && Number(value) <= mostChangeMinutes) return Number(value);
  return `change, when given, must be the minutes you need to change trains, a whole number from ${leastChangeMinutes} to ${mostChangeMinutes}`;
}

function textOf(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export function readJourneyAsk(query: Record<string, unknown>, now: number): JourneyAsk | string {
  const from = textOf(query.from);
  const to = textOf(query.to);
  const via = textOf(query.via);
  const after = textOf(query.leave);
  const by = textOf(query.arrive);
  if (!stationTextPattern.test(from)) return "from must be a station's three-letter code or its name, 2 to 60 letters, digits and spaces";
  if (!stationTextPattern.test(to)) return "to must be a station's three-letter code or its name, 2 to 60 letters, digits and spaces";
  if (from.toLowerCase() === to.toLowerCase()) return "from and to must be different stations";
  if (via !== "" && !stationTextPattern.test(via)) return "via, when given, must be a station's three-letter code or its name, 2 to 60 letters, digits and spaces";
  if (after !== "" && by !== "") return "give leave (leaving after HH:MM) or arrive (arriving by HH:MM), not both";
  if (after !== "" && minutesOfClock(after) === null) return "leave must be a time as HH:MM like 08:30";
  if (by !== "" && minutesOfClock(by) === null) return "arrive must be a time as HH:MM like 07:00";
  const day = readDay(textOf(query.day) === "" ? undefined : textOf(query.day), now);
  if (day === null) return "day must be today, tomorrow or a date as YYYY-MM-DD up to 6 days ahead";
  const change = readMinutes(query.change);
  if (typeof change === "string") return change;
  if (after === "" && by === "" && day !== londonDayOf(now)) return "for another day, give leave (leaving after HH:MM) or arrive (arriving by HH:MM)";
  return { from, to, day, after: after === "" && by === "" ? londonClockOf(now) : after === "" ? null : after, by: by === "" ? null : by, change, via: via === "" ? null : via };
}

export function readSoonAsk(query: Record<string, unknown>, now: number): SoonAsk | string {
  const station = textOf(query.station);
  const after = textOf(query.after);
  if (!stationTextPattern.test(station)) return "station must be a station's three-letter code or its name, 2 to 60 letters, digits and spaces";
  if (after !== "" && minutesOfClock(after) === null) return "after must be when you get there, as HH:MM like 08:42";
  const day = readDay(textOf(query.day) === "" ? undefined : textOf(query.day), now);
  if (day === null) return "day must be today, tomorrow or a date as YYYY-MM-DD up to 6 days ahead";
  const change = readMinutes(query.change);
  if (typeof change === "string") return change;
  if (after === "" && day !== londonDayOf(now)) return "for another day, give after: when you get there, as HH:MM";
  return { station, after: after === "" ? londonClockOf(now) : after, day, change };
}

export function windowOf(ask: Pick<JourneyAsk, "day" | "after" | "by">): { from: number; to: number; at: number; mode: "after" | "by" } {
  const span = spanHours * 3_600_000;
  if (ask.by !== null) {
    const at = londonLocalMs(ask.day, minutesOfClock(ask.by) ?? 0);
    return { from: at - span, to: at, at, mode: "by" };
  }
  const at = londonLocalMs(ask.day, minutesOfClock(ask.after ?? "00:00") ?? 0);
  return { from: at, to: at + span, at, mode: "after" };
}

function clock(ms: number | null): string | null {
  return ms === null ? null : londonClockOf(ms);
}

export function endOf(stop: SeenStop, side: "from" | "to", names: Map<string, string>): LegEnd {
  const booked = side === "from" ? stop.departBooked : stop.arriveBooked;
  const shown = side === "from" ? stop.departMs : stop.arriveMs;
  return { code: stop.code, name: names.get(stop.code) ?? stop.name, booked: clock(booked), expected: clock(shown), late: side === "from" ? stop.departLate : stop.arriveLate, platform: stop.platform, confirmed: stop.confirmed };
}

export function changeCheck(off: SeenStop, on: SeenStop, need: number, names: Map<string, string>): ChangeCheck {
  const arrives = off.arriveMs ?? 0;
  const departs = on.departMs ?? 0;
  const minutes = Math.floor((departs - arrives) / minuteMs);
  const bookedMinutes = off.arriveBooked === null || on.departBooked === null ? null : Math.floor((on.departBooked - off.arriveBooked) / minuteMs);
  return {
    at: { code: on.code, name: names.get(on.code) ?? on.name },
    arrives: londonClockOf(arrives),
    departs: londonClockOf(departs),
    minutes,
    need,
    ok: minutes >= need,
    spare: minutes - need,
    tight: minutes >= need && minutes - need <= tightSpareMinutes,
    bookedMinutes,
    bookedOk: bookedMinutes === null ? null : bookedMinutes >= need,
    platforms: { off: off.platform, on: on.platform },
  };
}

export function optionOf(journey: Journey<TrainConnection>, gathered: Pick<Gathered, "trips" | "names">, need: number, now: number): JourneyOption {
  const legs: JourneyLeg[] = [];
  const boarded: SeenStop[] = [];
  const left: SeenStop[] = [];
  for (const step of journey.steps) {
    if (step.kind !== "ride") continue;
    const facts = gathered.trips.get(step.enter.trip);
    const [identity, date] = step.enter.trip.split("|");
    boarded.push(step.enter.fromStop);
    left.push(step.exit.toStop);
    legs.push({
      identity: facts?.identity ?? identity,
      date: facts?.date ?? date ?? "",
      headcode: facts?.headcode ?? null,
      operator: facts?.operator ?? null,
      origin: facts?.origin ?? "unknown",
      destination: facts?.destination ?? "unknown",
      from: endOf(step.enter.fromStop, "from", gathered.names),
      to: endOf(step.exit.toStop, "to", gathered.names),
      departsMs: step.enter.departs,
      arrivesMs: step.exit.arrives,
      minutes: Math.round((step.exit.arrives - step.enter.departs) / minuteMs),
    });
  }
  const checks = legs.slice(1).map((_leg, i) => changeCheck(left[i], boarded[i + 1], need, gathered.names));
  return {
    departs: londonClockOf(journey.departs),
    arrives: londonClockOf(journey.arrives),
    departsMs: journey.departs,
    arrivesMs: journey.arrives,
    minutes: Math.round((journey.arrives - journey.departs) / minuteMs),
    changes: Math.max(0, legs.length - 1),
    legs,
    checks,
    fastest: false,
    fewest: false,
    tight: checks.some((one) => one.tight),
    gone: journey.departs < now,
  };
}

export function marked(options: JourneyOption[]): JourneyOption[] {
  if (options.length < 2) return options;
  const quickest = Math.min(...options.map((one) => one.minutes));
  const fewest = Math.min(...options.map((one) => one.changes));
  const mixed = options.some((one) => one.changes !== fewest);
  const spread = options.some((one) => one.minutes !== quickest);
  return options.map((one) => ({ ...one, fastest: spread && one.minutes === quickest, fewest: mixed && one.changes === fewest }));
}

function goesBy(connections: readonly TrainConnection[], journey: Journey<TrainConnection>, via: string): boolean {
  return journey.steps.some((step) => step.kind === "ride" && connections.some((one) => one.trip === step.enter.trip && one.departs >= step.enter.departs && one.arrives <= step.exit.arrives && (one.from === via || one.to === via)));
}

export function planJourneysVia(gathered: Pick<Gathered, "connections">, from: string, to: string, via: string, mode: "after" | "by", at: number, changeMinutes: number, extra: SearchExtra = {}): Journey<TrainConnection>[] {
  const avoid = new Set(extra.avoidTrips ?? []);
  const found: Journey<TrainConnection>[] = [];
  const count = Math.min(Math.max(extra.count ?? optionCount, 1), mostOptions);
  for (let round = 0; round < mostViaRounds && found.length < count; round += 1) {
    const planned = planJourneys(gathered, from, to, mode, at, changeMinutes, { ...extra, avoidTrips: [...avoid] });
    const missing = planned.filter((one) => !goesBy(gathered.connections, one, via));
    for (const one of planned) if (!missing.includes(one) && !found.some((other) => other.departs === one.departs && other.arrives === one.arrives && other.trips === one.trips)) found.push(one);
    const before = avoid.size;
    for (const one of missing) for (const step of one.steps) if (step.kind === "ride" && (one.trips === 1 || step === one.steps.at(-1))) avoid.add(step.enter.trip);
    if (avoid.size === before) break;
  }
  return found.sort((a, b) => a.departs - b.departs || a.arrives - b.arrives).slice(0, count);
}

export const mostViaRounds = 8;

export function planJourneys(gathered: Pick<Gathered, "connections">, from: string, to: string, mode: "after" | "by", at: number, changeMinutes: number, extra: SearchExtra = {}): Journey<TrainConnection>[] {
  const table = prepareTimetable(gathered.connections);
  const rules: ScanRules = { changeMs: changeMinutes * minuteMs, mostTrips, avoidTrips: new Set(extra.avoidTrips ?? []), avoidStations: new Set(extra.avoidStations ?? []) };
  const count = Math.min(Math.max(extra.count ?? optionCount, 1), mostOptions);
  const found = mode === "after" ? optionsAfter(table, from, to, at, rules, count) : optionsBy(table, from, to, at, rules, count);
  return found.slice(0, mostOptions);
}

export function reachFrom(gathered: { connections: readonly Connection[]; names: ReadonlyMap<string, string> }, from: string, at: number, changeMinutes: number, extra: SearchExtra = {}): Map<string, { name: string; arrives: number; trips: number }> {
  const scan = scanEarliest(prepareTimetable(gathered.connections), from, at, { changeMs: changeMinutes * minuteMs, mostTrips: extra.mostTrips ?? mostTrips, footpaths: extra.footpaths, avoidTrips: new Set(extra.avoidTrips ?? []), avoidStations: new Set(extra.avoidStations ?? []) });
  const all = new Map<string, { name: string; arrives: number; trips: number }>();
  for (const [code, reached] of scan.reached()) if (code !== from) all.set(code, { name: gathered.names.get(code) ?? code, ...reached });
  return all;
}

export function searchedNote(gathered: Pick<Gathered, "searched" | "reads" | "mostReads" | "stopped" | "names">): string {
  const names = gathered.searched.map((code) => gathered.names.get(code) ?? code);
  const stations = names.length === 1 ? "1 station" : `${names.length} stations`;
  const head = `Searched ${stations} (${names.join(", ")}) with ${gathered.reads === 1 ? "1 read" : `${gathered.reads} reads`} of Realtime Trains, at most ${gathered.mostReads} a search`;
  if (gathered.stopped === "limit") return `${head}; the hub's share of Realtime Trains' limit stopped it early`;
  if (gathered.stopped === "budget") return `${head}; other change stations were possible but this search's reads ran out`;
  return head;
}

export function createJourneySearch(client: RttClient, options: SearchOptions = {}): JourneySearch {
  const now = options.now ?? Date.now;
  const changeMinutes = options.changeMinutes ?? defaultChangeMinutes;
  const gatherer = options.gatherer ?? createGatherer(client, { now, log: options.log });
  let shownAsk: { ask: JourneyAsk; day: string; at: number } | null = null;
  const kept = new Map<string, { until: number; answer: Promise<JourneysView> }>();

  const place = async (text: string): Promise<PlaceView> => {
    const found = await findStation(client, text);
    return { code: found.code, name: found.name ?? found.code };
  };

  const fresh = async (ask: JourneyAsk, extra: SearchExtra): Promise<JourneysView> => {
    const started = now();
    const from = await place(ask.from);
    const to = await place(ask.to);
    const via = ask.via === null ? null : await place(ask.via);
    const need = ask.change ?? changeMinutes;
    const window = windowOf(ask);
    const gathered = await gatherer.gather({ from: from.code, to: to.code, window: { from: window.from, to: window.to }, via: via?.code ?? null, mostReads: extra.mostReads });
    const named = (one: PlaceView): PlaceView => ({ code: one.code, name: gathered.names.get(one.code) ?? one.name });
    const at = now();
    const planned = via === null || via.code === from.code || via.code === to.code ? planJourneys(gathered, from.code, to.code, window.mode, window.at, need, extra) : planJourneysVia(gathered, from.code, to.code, via.code, window.mode, window.at, need, extra);
    const found = marked(planned.map((journey) => optionOf(journey, gathered, need, at)));
    options.log?.({ asked: "journeys", mode: window.mode, options: found.length, changes: found.filter((one) => one.changes > 0).length, tight: found.filter((one) => one.tight).length, reads: gathered.reads, searched: gathered.searched.length, via: via !== null, ms: now() - started, standIn: client.standIn });
    return {
      at: new Date(at).toISOString(),
      day: ask.day,
      mode: window.mode,
      time: londonClockOf(window.at),
      from: named(from),
      to: named(to),
      via: via === null ? null : named(via),
      changeMinutes: need,
      options: found,
      searched: { stations: gathered.searched.map((code) => ({ code, name: gathered.names.get(code) ?? code })), reads: gathered.reads, most: gathered.mostReads, sampled: gathered.sampled, stopped: gathered.stopped, note: searchedNote(gathered) },
      misses: journeyMisses,
      standIn: client.standIn,
      credit: client.credit,
      left: leftOf(client.budget()),
    };
  };

  return {
    client,
    gatherer,
    changeMinutes,
    search(ask, extra = {}) {
      const plain = Object.keys(extra).length === 0;
      const key = JSON.stringify(ask);
      const at = now();
      const held = plain ? kept.get(key) : undefined;
      if (held !== undefined && at < held.until) return held.answer;
      for (const [old, one] of kept) if (one.until <= at) kept.delete(old);
      while (kept.size >= mostKeptSearches) kept.delete(kept.keys().next().value as string);
      const answer = fresh(ask, extra);
      if (plain) {
        kept.set(key, { until: at + (ask.day === londonDayOf(at) ? todayKeptMs : laterKeptMs), answer });
        answer.catch(() => kept.delete(key));
      }
      return answer;
    },
    async soon(ask) {
      const station = await place(ask.station);
      const need = ask.change ?? changeMinutes;
      const after = londonLocalMs(ask.day, minutesOfClock(ask.after) ?? 0);
      const got = await gatherer.lineUp(station.code, after, after + soonMinutes * minuteMs);
      const trains: SoonTrain[] = [];
      for (const service of got.services) {
        if (service.train.passenger === false) continue;
        const stop = seenStop(tripKey(service.train), service.here, station.code);
        if (stop === null || !stop.board || stop.departMs === null || stop.departMs < after) continue;
        const gap = Math.floor((stop.departMs - after) / minuteMs);
        trains.push({ departs: clock(stop.departBooked) ?? londonClockOf(stop.departMs), expected: londonClockOf(stop.departMs), late: stop.departLate, platform: stop.platform, confirmed: stop.confirmed, headcode: service.train.headcode, origin: service.origin.map((one) => one.name).join(" and ") || "unknown", destination: service.destination.map((one) => one.name).join(" and ") || "unknown", gap, ok: gap >= need, tight: gap >= need && gap - need <= tightSpareMinutes });
      }
      trains.sort((a, b) => a.gap - b.gap);
      return { at: new Date(now()).toISOString(), day: ask.day, station: { code: station.code, name: got.place?.name ?? station.name }, after: ask.after, changeMinutes: need, trains: trains.slice(0, mostSoon), standIn: client.standIn, credit: client.credit, left: leftOf(client.budget()) };
    },
    show(ask) {
      shownAsk = { ask, day: londonDayOf(now()), at: now() };
    },
    shown() {
      return shownAsk === null || shownAsk.day !== londonDayOf(now()) ? null : shownAsk.ask;
    },
    shownAt() {
      return shownAsk === null || shownAsk.day !== londonDayOf(now()) ? null : shownAsk.at;
    },
  };
}
