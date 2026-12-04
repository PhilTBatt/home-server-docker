import { RttError, type RttClient } from "../rtt/client.js";
import type { RttLineUp, RttService } from "../rtt/shapes-from-spec.js";
import { connectionsOf, seenStop, tripKey, type SeenStop, type TrainConnection } from "../journeys/gather.js";
import { leftOf } from "../trainexplorer/explorer.js";
import { calls } from "../trainexplorer/run.js";

export const mostReachReads = 10;
export const mostStartStations = 2;
export const mostFirstRuns = 5;
export const mostChangeRuns = 2;
export const changeSpareMinutes = 15;
export const reachReserve = { minute: 2, hour: 20, day: 160 } as const;
export const waitStepMs = 15_000;
export const mostWaitMs = 150_000;

export type RailStopped = "limit" | "held" | "failed" | "budget" | null;
export type RailStart = { code: string; walkMs: number };
export type RailGathered = { connections: TrainConnection[]; names: Map<string, string>; searched: string[]; sampled: number; reads: number; stopped: RailStopped; waitedMs: number };
export type RailOptions = { now: () => number; wait: (ms: number) => Promise<void>; changeMs: number; mostReads?: number; progress?: (reads: number) => void };

type Group = { key: string; size: number; first: { identity: string; date: string; departs: number } };

function groupsAt(lineUp: RttLineUp, code: string, after: number, known: ReadonlySet<string>): Group[] {
  const groups = new Map<string, Group>();
  for (const service of lineUp.services) {
    if (service.train.passenger === false) continue;
    const trip = tripKey(service.train);
    if (known.has(trip)) continue;
    const stop = seenStop(trip, service.here, code);
    if (stop === null || !stop.board || stop.departMs === null || stop.departMs < after) continue;
    const key = service.destination.map((one) => one.code ?? one.name).join("+") || "unknown";
    const group = groups.get(key);
    if (group === undefined) groups.set(key, { key, size: 1, first: { identity: service.train.identity, date: service.train.date, departs: stop.departMs } });
    else {
      group.size += 1;
      if (stop.departMs < group.first.departs) group.first = { identity: service.train.identity, date: service.train.date, departs: stop.departMs };
    }
  }
  return [...groups.values()].sort((a, b) => b.size - a.size || a.first.departs - b.first.departs || a.key.localeCompare(b.key));
}

function endsOf(lineUp: RttLineUp): Map<string, number> {
  const ends = new Map<string, number>();
  for (const service of lineUp.services) for (const place of [...service.origin, ...service.destination]) if (place.code !== null) ends.set(place.code, (ends.get(place.code) ?? 0) + 1);
  return ends;
}

export function changeStation(runs: readonly RttService[], starts: readonly string[], ends: ReadonlyMap<string, number>, latest: number): string | null {
  const seen = new Map<string, { runs: number; arrives: number }>();
  for (const service of runs) {
    const stopping = service.calls.filter(calls);
    const at = stopping.findIndex((call) => call.place.code !== null && starts.includes(call.place.code));
    if (at < 0) continue;
    for (const call of stopping.slice(at + 1)) {
      const code = call.place.code;
      const stop = code === null ? null : seenStop(tripKey(service.train), call, code);
      if (code === null || stop === null || stop.arriveMs === null || starts.includes(code) || stop.arriveMs > latest) continue;
      const held = seen.get(code);
      seen.set(code, { runs: (held?.runs ?? 0) + 1, arrives: Math.min(held?.arrives ?? Number.POSITIVE_INFINITY, stop.arriveMs) });
    }
  }
  const score = (code: string) => (seen.get(code)?.runs ?? 0) + 2 * (ends.get(code) ?? 0);
  const ranked = [...seen.keys()].sort((a, b) => score(b) - score(a) || (seen.get(a)?.arrives ?? 0) - (seen.get(b)?.arrives ?? 0) || a.localeCompare(b));
  return ranked[0] ?? null;
}

export async function gatherRail(client: RttClient, starts: readonly RailStart[], window: { from: number; to: number }, options: RailOptions): Promise<RailGathered> {
  const most = Math.min(options.mostReads ?? mostReachReads, mostReachReads);
  const stops = new Map<string, SeenStop[]>();
  const names = new Map<string, string>();
  const searched: string[] = [];
  const runs: RttService[] = [];
  const known = new Set<string>();
  let reads = 0;
  let waitedMs = 0;
  let stopped: RailStopped = null;

  const ready = async (): Promise<boolean> => {
    if (reads >= most) {
      stopped = "budget";
      return false;
    }
    let waited = 0;
    for (;;) {
      const budget = client.budget();
      const left = leftOf(budget);
      if (budget.holdUntil !== null || left.hour <= Math.max(reachReserve.hour, client.reserve?.() ?? 0) || left.day <= reachReserve.day) {
        stopped = "held";
        return false;
      }
      if (left.minute > reachReserve.minute) return true;
      if (waited >= mostWaitMs) {
        stopped = "held";
        return false;
      }
      await options.wait(waitStepMs);
      waited += waitStepMs;
      waitedMs += waitStepMs;
    }
  };
  const failed = (error: unknown) => {
    if (error instanceof RttError && error.problem === "not-found") return;
    stopped = error instanceof RttError && error.problem === "limited" ? "limit" : "failed";
  };
  const lineUpAt = async (code: string, from: number): Promise<RttLineUp | null> => {
    if (stopped !== null || !(await ready())) return null;
    reads += 1;
    options.progress?.(reads);
    try {
      const got = await client.lineUp(code, from, window.to);
      searched.push(code);
      if (got.place !== null) names.set(code, got.place.name);
      return got;
    } catch (error) {
      failed(error);
      return null;
    }
  };
  const runOf = async (identity: string, date: string): Promise<void> => {
    if (stopped !== null || !(await ready())) return;
    reads += 1;
    options.progress?.(reads);
    try {
      const service = await client.service(identity, date);
      const trip = tripKey(service.train);
      known.add(trip);
      runs.push(service);
      for (const call of service.calls) {
        const stop = seenStop(trip, call, null);
        if (stop === null) continue;
        stops.set(trip, [...(stops.get(trip) ?? []), stop]);
        names.set(stop.code, stop.name);
      }
    } catch (error) {
      failed(error);
    }
  };

  const ends = new Map<string, number>();
  const firsts: { group: Group }[] = [];
  for (const start of starts.slice(0, mostStartStations)) {
    const from = window.from + start.walkMs;
    const got = await lineUpAt(start.code, from);
    if (got === null) continue;
    for (const [code, count] of endsOf(got)) ends.set(code, (ends.get(code) ?? 0) + count);
    for (const group of groupsAt(got, start.code, from, known)) firsts.push({ group });
  }
  firsts.sort((a, b) => b.group.size - a.group.size || a.group.first.departs - b.group.first.departs);
  const taken = new Set<string>();
  for (const { group } of firsts) {
    if (runs.length >= mostFirstRuns || stopped !== null) break;
    const key = `${group.first.identity}|${group.first.date}`;
    if (taken.has(key)) continue;
    taken.add(key);
    await runOf(group.first.identity, group.first.date);
  }
  const startCodes = starts.map((one) => one.code);
  const change = stopped === null ? changeStation(runs, startCodes, ends, window.to - changeSpareMinutes * 60_000) : null;
  if (change !== null) {
    const arrives = Math.min(...runs.flatMap((service) => service.calls.filter((call) => call.place.code === change).map((call) => seenStop(tripKey(service.train), call, change)?.arriveMs ?? Number.POSITIVE_INFINITY)));
    const after = (Number.isFinite(arrives) ? arrives : window.from) + options.changeMs;
    const got = await lineUpAt(change, after);
    if (got !== null) {
      let more = 0;
      const covered = new Set(runs.map((service) => service.destination.map((one) => one.code ?? one.name).join("+") || "unknown"));
      for (const group of groupsAt(got, change, after, known)) {
        if (more >= mostChangeRuns || stopped !== null) break;
        if (covered.has(group.key) || group.key.split("+").some((code) => startCodes.includes(code))) continue;
        more += 1;
        await runOf(group.first.identity, group.first.date);
      }
    }
  }
  return { connections: connectionsOf(stops), names, searched, sampled: runs.length, reads, stopped, waitedMs };
}
