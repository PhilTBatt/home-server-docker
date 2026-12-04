import type { RttLineUpService, RttTimes } from "../rtt/shapes-from-spec.js";

export const dwellMs = 2 * 60_000;
export const longestLegMs = 45 * 60_000;
export const mostTrains = 120;

export type Visit = { code: string; arrive: number | null; depart: number | null };
export type RadarTrain = { key: string; headcode: string | null; destination: string; late: number | null; visits: Visit[] };
export type Where = { kind: "at"; code: string } | { kind: "between"; from: string; to: string; fraction: number } | null;
export type StationLineUp = { code: string; services: readonly RttLineUpService[] };

export function bestTime(times: RttTimes | null): number | null {
  if (times === null) return null;
  return times.actual ?? times.forecast ?? times.estimate ?? times.booked;
}

export function visitStart(visit: Visit): number {
  return visit.arrive ?? (visit.depart as number) - dwellMs;
}

export function visitEnd(visit: Visit): number {
  return visit.depart ?? (visit.arrive as number) + dwellMs;
}

function lateOf(service: RttLineUpService): number | null {
  return service.here.departure?.late ?? service.here.arrival?.late ?? null;
}

export function trainsFrom(lineUps: readonly StationLineUp[]): RadarTrain[] {
  const trains = new Map<string, RadarTrain>();
  for (const { code, services } of lineUps) {
    for (const service of services) {
      const call = service.here;
      if (call.display === "PASS" || call.display === "CANCELLED") continue;
      if (call.arrival?.cancelled === true || call.departure?.cancelled === true) continue;
      const arrive = bestTime(call.arrival);
      const departTime = bestTime(call.departure);
      if (arrive === null && departTime === null) continue;
      const depart = arrive !== null && departTime !== null ? Math.max(arrive, departTime) : departTime;
      const key = `${service.train.identity}|${service.train.date}`;
      const train = trains.get(key) ?? { key, headcode: service.train.headcode, destination: service.destination[0]?.name ?? "", late: null, visits: [] };
      if (train.visits.some((one) => one.code === code)) continue;
      train.visits.push({ code, arrive, depart });
      const late = lateOf(service);
      if (late !== null) train.late = Math.max(train.late ?? late, late);
      trains.set(key, train);
    }
  }
  return [...trains.values()]
    .map((train) => ({ ...train, visits: [...train.visits].sort((a, b) => visitStart(a) - visitStart(b)) }))
    .sort((a, b) => visitStart(a.visits[0]) - visitStart(b.visits[0]) || a.key.localeCompare(b.key));
}

export function legOk(from: Visit, to: Visit): boolean {
  const gap = visitStart(to) - visitEnd(from);
  return gap > 0 && gap <= longestLegMs;
}

export function whereAt(train: RadarTrain, at: number): Where {
  const visits = train.visits;
  for (let i = 0; i < visits.length; i += 1) {
    const visit = visits[i];
    if (at >= visitStart(visit) && at <= visitEnd(visit)) return { kind: "at", code: visit.code };
    const next = visits[i + 1];
    if (next === undefined) continue;
    const left = visitEnd(visit);
    const reaches = visitStart(next);
    if (at > left && at < reaches && legOk(visit, next)) return { kind: "between", from: visit.code, to: next.code, fraction: (at - left) / (reaches - left) };
  }
  return null;
}

export function lastSeen(train: RadarTrain): number {
  return Math.max(...train.visits.map(visitEnd));
}

export function pairsOf(trains: readonly RadarTrain[]): [string, string][] {
  const seen = new Map<string, [string, string]>();
  for (const train of trains) {
    for (let i = 0; i + 1 < train.visits.length; i += 1) {
      const from = train.visits[i];
      const to = train.visits[i + 1];
      if (!legOk(from, to)) continue;
      const pair: [string, string] = from.code < to.code ? [from.code, to.code] : [to.code, from.code];
      seen.set(pair.join("|"), pair);
    }
  }
  return [...seen.values()].sort((a, b) => a.join("|").localeCompare(b.join("|")));
}
