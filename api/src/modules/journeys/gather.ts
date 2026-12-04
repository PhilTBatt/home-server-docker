import { RttError, type RttClient } from "../rtt/client.js";
import { londonDayOf } from "../rtt/clock.js";
import type { RttCall, RttLineUp, RttPlace, RttService, RttTimes, RttTrain } from "../rtt/shapes-from-spec.js";
import { calls } from "../trainexplorer/run.js";
import type { Connection } from "./csa.js";

export const defaultMostReads = 6;
export const mostSamples = 3;
export const mostCandidates = 4;
export const mostWeak = 2;
export const keptPatterns = 300;
export const keptLineUps = 60;
export const laterDayKeptMs = 60 * 60_000;

export type SeenStop = { trip: string; code: string; name: string; arriveMs: number | null; departMs: number | null; arriveBooked: number | null; departBooked: number | null; arriveLate: number | null; departLate: number | null; platform: string | null; confirmed: boolean; board: boolean; alight: boolean };
export type TripFacts = { trip: string; identity: string; date: string; headcode: string | null; operator: string | null; origin: string; destination: string };
export type TrainConnection = Connection & { fromStop: SeenStop; toStop: SeenStop };
export type GatherAsk = { from: string; to: string; window: { from: number; to: number }; via: string | null; mostReads?: number };
export type Gathered = {
  connections: TrainConnection[];
  trips: Map<string, TripFacts>;
  names: Map<string, string>;
  searched: string[];
  candidates: string[];
  sampled: number;
  reads: number;
  mostReads: number;
  stopped: "limit" | "budget" | null;
  direct: number;
};
export type GatherFacts = Record<string, number | string | boolean>;
export type Gatherer = { gather(ask: GatherAsk): Promise<Gathered>; lineUp(code: string, from: number, to: number): Promise<RttLineUp>; patterns(): number };

type Group = { key: string; size: number; ends: string[]; sample: { identity: string; date: string } };

export function tripKey(train: Pick<RttTrain, "identity" | "date">): string {
  return `${train.identity}|${train.date}`;
}

function expected(times: RttTimes | null): number | null {
  if (times === null || times.cancelled) return null;
  return times.actual ?? times.forecast ?? times.estimate ?? times.booked;
}

function lateOf(times: RttTimes | null): number | null {
  if (times === null || times.cancelled) return null;
  if (times.late !== null) return times.late;
  const shown = times.actual ?? times.forecast ?? times.estimate;
  return shown === null || times.booked === null ? null : Math.round((shown - times.booked) / 60_000);
}

export function seenStop(trip: string, call: RttCall, fallbackCode: string | null): SeenStop | null {
  if (!calls(call) || call.display === "CANCELLED") return null;
  const code = call.place.code ?? fallbackCode;
  if (code === null) return null;
  const arriveMs = expected(call.arrival);
  const departMs = expected(call.departure);
  if (arriveMs === null && departMs === null) return null;
  const kind = call.now ?? call.booked;
  const platform = call.platform.actual ?? call.platform.forecast ?? call.platform.planned;
  return {
    trip,
    code,
    name: call.place.name,
    arriveMs,
    departMs,
    arriveBooked: call.arrival?.booked ?? null,
    departBooked: call.departure?.booked ?? null,
    arriveLate: lateOf(call.arrival),
    departLate: lateOf(call.departure),
    platform,
    confirmed: call.platform.actual !== null,
    board: departMs !== null && kind !== "ADVERTISED_SET_DOWN",
    alight: arriveMs !== null && kind !== "ADVERTISED_PICK_UP",
  };
}

function placesText(places: readonly RttPlace[]): string {
  return places.map((one) => one.name).join(" and ") || "unknown";
}

function factsOf(train: RttTrain, origin: readonly RttPlace[], destination: readonly RttPlace[]): TripFacts {
  return { trip: tripKey(train), identity: train.identity, date: train.date, headcode: train.headcode, operator: train.operator, origin: placesText(origin), destination: placesText(destination) };
}

function timeOf(stop: SeenStop): number {
  return stop.departMs ?? stop.arriveMs ?? 0;
}

export function connectionsOf(stops: Map<string, SeenStop[]>): TrainConnection[] {
  const made: TrainConnection[] = [];
  for (const [trip, seen] of stops) {
    const unique = new Map<string, SeenStop>();
    for (const one of seen) unique.set(`${one.code}|${timeOf(one)}`, one);
    const ordered = [...unique.values()].sort((a, b) => timeOf(a) - timeOf(b));
    const filled = ordered.map((stop, i) => {
      const first = i === 0;
      const last = i === ordered.length - 1;
      return {
        ...stop,
        departMs: stop.departMs ?? (last ? null : stop.arriveMs),
        board: stop.departMs === null ? false : stop.board,
        arriveMs: stop.arriveMs ?? (first ? null : stop.departMs),
        alight: stop.arriveMs === null ? false : stop.alight,
      };
    });
    for (let i = 0; i + 1 < filled.length; i += 1) {
      const here = filled[i];
      const next = filled[i + 1];
      if (here.departMs === null || next.arriveMs === null || next.arriveMs < here.departMs || here.code === next.code) continue;
      made.push({ trip, from: here.code, to: next.code, departs: here.departMs, arrives: next.arriveMs, board: here.board, alight: next.alight, fromStop: here, toStop: next });
    }
  }
  return made;
}

function codesAfter(service: RttService, code: string): string[] {
  const stopping = service.calls.filter(calls);
  const at = stopping.findIndex((call) => call.place.code === code);
  return at < 0 ? [] : stopping.slice(at + 1).flatMap((call) => (call.place.code === null ? [] : [call.place.code]));
}

function codesBefore(service: RttService, code: string): string[] {
  const stopping = service.calls.filter(calls);
  const at = stopping.findIndex((call) => call.place.code === code);
  return at < 0 ? [] : stopping.slice(0, at).flatMap((call) => (call.place.code === null ? [] : [call.place.code]));
}

export function createGatherer(client: RttClient, options: { now?: () => number; log?: (facts: GatherFacts) => void } = {}): Gatherer {
  const now = options.now ?? Date.now;
  const patterns = new Map<string, string[]>();
  const lineUps = new Map<string, { until: number; answer: Promise<RttLineUp> }>();
  let patternDay = "";

  const freshDay = () => {
    const today = londonDayOf(now());
    if (today !== patternDay) {
      patterns.clear();
      patternDay = today;
    }
  };

  const lineUp = (code: string, from: number, to: number): Promise<RttLineUp> => {
    const at = now();
    if (londonDayOf(from) <= londonDayOf(at)) return client.lineUp(code, from, to);
    const key = `${code}|${from}|${to}`;
    const held = lineUps.get(key);
    if (held !== undefined && at < held.until) return held.answer;
    for (const [old, one] of lineUps) if (one.until <= at) lineUps.delete(old);
    while (lineUps.size >= keptLineUps) lineUps.delete(lineUps.keys().next().value as string);
    const answer = client.lineUp(code, from, to);
    const slot = { until: at + laterDayKeptMs, answer };
    lineUps.set(key, slot);
    answer.catch(() => lineUps.delete(key));
    return answer;
  };

  const remember = (key: string, codes: string[]) => {
    while (patterns.size >= keptPatterns) patterns.delete(patterns.keys().next().value as string);
    patterns.set(key, codes);
  };

  return {
    lineUp,
    patterns: () => patterns.size,
    async gather(ask) {
      freshDay();
      const started = now();
      const mostReads = Math.max(2, ask.mostReads ?? defaultMostReads);
      const startLeft = client.budget().left.day;
      const spent = () => Math.max(0, startLeft - client.budget().left.day);
      const stops = new Map<string, SeenStop[]>();
      const trips = new Map<string, TripFacts>();
      const names = new Map<string, string>();
      const searched: string[] = [];
      let stopped: Gathered["stopped"] = null;
      let sampled = 0;

      const addStop = (stop: SeenStop) => {
        stops.set(stop.trip, [...(stops.get(stop.trip) ?? []), stop]);
        names.set(stop.code, stop.name);
      };
      const board = async (code: string): Promise<RttLineUp | null> => {
        const got = await lineUp(code, ask.window.from, ask.window.to);
        searched.push(code);
        if (got.place !== null) names.set(code, got.place.name);
        for (const service of got.services) {
          if (service.train.passenger === false) continue;
          const trip = tripKey(service.train);
          const stop = seenStop(trip, service.here, code);
          if (stop === null) continue;
          if (!trips.has(trip)) trips.set(trip, factsOf(service.train, service.origin, service.destination));
          addStop({ ...stop, code });
        }
        return got;
      };
      const quietly = async (code: string): Promise<RttLineUp | null> => {
        try {
          return await board(code);
        } catch (error) {
          if (error instanceof RttError && error.problem === "limited") stopped = "limit";
          else if (!(error instanceof RttError && error.problem === "not-found")) throw error;
          return null;
        }
      };

      const origin = await board(ask.from);
      const destination = await board(ask.to);
      const atOrigin = new Map((origin?.services ?? []).filter((one) => one.train.passenger !== false).map((one) => [tripKey(one.train), one]));
      const atDestination = new Map((destination?.services ?? []).filter((one) => one.train.passenger !== false).map((one) => [tripKey(one.train), one]));
      const directTrips = new Set([...atOrigin.keys()].filter((trip) => {
        const leaving = seenStop(trip, atOrigin.get(trip)!.here, ask.from);
        const arriving = atDestination.has(trip) ? seenStop(trip, atDestination.get(trip)!.here, ask.to) : null;
        return leaving !== null && arriving !== null && leaving.board && arriving.alight && (leaving.departMs ?? 0) < (arriving.arriveMs ?? 0);
      }));

      const groupsOf = (side: "down" | "up"): Group[] => {
        const services = side === "down" ? [...atOrigin.values()] : [...atDestination.values()];
        const groups = new Map<string, Group>();
        for (const service of services) {
          const trip = tripKey(service.train);
          if (directTrips.has(trip)) continue;
          const stop = seenStop(trip, service.here, side === "down" ? ask.from : ask.to);
          if (stop === null || (side === "down" ? !stop.board : !stop.alight)) continue;
          const ends = side === "down" ? service.destination : service.origin;
          const key = `${side === "down" ? `${ask.from}>` : `${ask.to}<`}${placesText(ends)}`;
          const group = groups.get(key);
          if (group === undefined) groups.set(key, { key, size: 1, ends: ends.flatMap((one) => (one.code === null ? [] : [one.code])), sample: { identity: service.train.identity, date: service.train.date } });
          else group.size += 1;
        }
        return [...groups.values()].sort((a, b) => b.size - a.size || a.key.localeCompare(b.key));
      };
      const down = groupsOf("down");
      const up = groupsOf("up");

      const scored = () => {
        const downScore = new Map<string, number>();
        const upScore = new Map<string, number>();
        const add = (store: Map<string, number>, codes: readonly string[], weight: number) => {
          for (const code of new Set(codes)) if (code !== ask.from && code !== ask.to) store.set(code, (store.get(code) ?? 0) + weight);
        };
        for (const group of down) add(downScore, [...(patterns.get(group.key) ?? []), ...group.ends], group.size);
        for (const group of up) add(upScore, [...(patterns.get(group.key) ?? []), ...group.ends], group.size);
        const strong = [...downScore.keys()].filter((code) => upScore.has(code)).sort((a, b) => (downScore.get(b) ?? 0) + (upScore.get(b) ?? 0) - (downScore.get(a) ?? 0) - (upScore.get(a) ?? 0) || a.localeCompare(b));
        const weak = [...new Set([...downScore.keys(), ...upScore.keys()])].filter((code) => !strong.includes(code)).sort((a, b) => (downScore.get(b) ?? 0) + (upScore.get(b) ?? 0) - (downScore.get(a) ?? 0) - (upScore.get(a) ?? 0) || a.localeCompare(b));
        return { strong, weak };
      };

      const sample = async (group: Group, side: "down" | "up"): Promise<boolean> => {
        if (patterns.has(group.key)) return false;
        try {
          const service = await client.service(group.sample.identity, group.sample.date);
          sampled += 1;
          const trip = tripKey(service.train);
          for (const call of service.calls) {
            const stop = seenStop(trip, call, null);
            if (stop !== null) addStop(stop);
          }
          remember(group.key, side === "down" ? codesAfter(service, ask.from) : codesBefore(service, ask.to));
          return true;
        } catch (error) {
          if (error instanceof RttError && error.problem === "limited") stopped = "limit";
          else if (!(error instanceof RttError && error.problem === "not-found")) throw error;
          return false;
        }
      };

      const candidates: string[] = [];
      if (ask.via !== null && ask.via !== ask.from && ask.via !== ask.to) candidates.push(ask.via);
      else {
        const queue: { group: Group; side: "down" | "up" }[] = [];
        for (let i = 0; i < Math.max(down.length, up.length); i += 1) {
          if (down[i] !== undefined) queue.push({ group: down[i], side: "down" });
          if (up[i] !== undefined) queue.push({ group: up[i], side: "up" });
        }
        for (const next of queue) {
          if (stopped !== null || directTrips.size > 0 || scored().strong.length >= 2 || sampled >= mostSamples || spent() + 2 > mostReads) break;
          await sample(next.group, next.side);
        }
        const { strong, weak } = scored();
        candidates.push(...(strong.length > 0 ? strong : directTrips.size > 0 ? [] : weak.slice(0, mostWeak)));
      }

      const tried: string[] = [];
      for (const code of candidates) {
        if (tried.length >= mostCandidates) break;
        if (stopped !== null) break;
        if (spent() >= mostReads) {
          stopped = "budget";
          break;
        }
        tried.push(code);
        await quietly(code);
      }
      if (stopped === null && candidates.length > tried.length) stopped = "budget";

      const connections = connectionsOf(stops);
      options.log?.({ asked: "gather", searched: searched.length, candidates: candidates.length, tried: tried.length, sampled, reads: spent(), mostReads, connections: connections.length, trips: stops.size, direct: directTrips.size, stopped: stopped ?? "no", ms: now() - started, standIn: client.standIn });
      return { connections, trips, names, searched, candidates, sampled, reads: spent(), mostReads, stopped, direct: directTrips.size };
    },
  };
}
