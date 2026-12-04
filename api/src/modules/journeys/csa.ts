export type Connection = { trip: string; from: string; to: string; departs: number; arrives: number; board?: boolean; alight?: boolean };
export type Footpath = { from: string; to: string; ms: number };
export type ScanRules = {
  changeMs: number | ((station: string) => number);
  mostTrips?: number;
  footpaths?: readonly Footpath[];
  avoidTrips?: ReadonlySet<string>;
  avoidStations?: ReadonlySet<string>;
};
export type Ride<C extends Connection> = { kind: "ride"; enter: C; exit: C };
export type Walk = { kind: "walk"; from: string; to: string; departs: number; arrives: number };
export type Step<C extends Connection> = Ride<C> | Walk;
export type Journey<C extends Connection> = { from: string; to: string; departs: number; arrives: number; trips: number; steps: Step<C>[] };
export type Timetable<C extends Connection> = { byDeparture: readonly C[]; byArrival: readonly C[] };
export type Reached = { arrives: number; trips: number };
export type EarliestScan<C extends Connection> = { arrival(station: string, mostTrips?: number): Reached | null; journeyTo(station: string, mostTrips?: number): Journey<C> | null; reached(mostTrips?: number): Map<string, Reached> };
export type LatestScan<C extends Connection> = { departure(station: string, mostTrips?: number): Reached | null; journeyFrom(station: string, mostTrips?: number): Journey<C> | null };

export const defaultMostTrips = 2;
export const mostTripsAllowed = 4;
export const minuteMs = 60_000;

type Trail<C extends Connection> = { step: Step<C>; link: Trail<C> | null };
type Label<C extends Connection> = { at: number; trail: Trail<C> | null };

export function prepareTimetable<C extends Connection>(connections: readonly C[]): Timetable<C> {
  const usable = connections.filter((one) => Number.isFinite(one.departs) && Number.isFinite(one.arrives) && one.arrives >= one.departs && one.from !== one.to);
  const byDeparture = [...usable].sort((a, b) => a.departs - b.departs || a.arrives - b.arrives);
  const byArrival = [...usable].sort((a, b) => b.arrives - a.arrives || b.departs - a.departs);
  return { byDeparture, byArrival };
}

function tripsOf(rules: ScanRules): number {
  const wanted = rules.mostTrips ?? defaultMostTrips;
  return Math.min(Math.max(Math.floor(wanted), 1), mostTripsAllowed);
}

function changeOf(rules: ScanRules): (station: string) => number {
  const change = rules.changeMs;
  return typeof change === "number" ? () => change : change;
}

function levels<C extends Connection>(count: number): Map<string, Label<C>>[] {
  return Array.from({ length: count + 1 }, () => new Map<string, Label<C>>());
}

function stepsForward<C extends Connection>(trail: Trail<C> | null): Step<C>[] {
  const steps: Step<C>[] = [];
  for (let one = trail; one !== null; one = one.link) steps.push(one.step);
  return steps.reverse();
}

function stepsOnward<C extends Connection>(trail: Trail<C> | null): Step<C>[] {
  const steps: Step<C>[] = [];
  for (let one = trail; one !== null; one = one.link) steps.push(one.step);
  return steps;
}

export function departsOf<C extends Connection>(step: Step<C>): number {
  return step.kind === "ride" ? step.enter.departs : step.departs;
}

export function arrivesOf<C extends Connection>(step: Step<C>): number {
  return step.kind === "ride" ? step.exit.arrives : step.arrives;
}

function journeyOf<C extends Connection>(from: string, to: string, steps: Step<C>[], fallback: number): Journey<C> {
  const first = steps[0];
  const last = steps[steps.length - 1];
  return { from, to, departs: first === undefined ? fallback : departsOf(first), arrives: last === undefined ? fallback : arrivesOf(last), trips: steps.filter((one) => one.kind === "ride").length, steps };
}

export function scanEarliest<C extends Connection>(table: Timetable<C>, origin: string, departAfter: number, rules: ScanRules): EarliestScan<C> {
  const most = tripsOf(rules);
  const change = changeOf(rules);
  const walksFrom = new Map<string, Footpath[]>();
  for (const path of rules.footpaths ?? []) walksFrom.set(path.from, [...(walksFrom.get(path.from) ?? []), path]);
  const best = levels<C>(most);
  const ready = levels<C>(most);
  const onTrip = new Map<string, { trips: number; enter: C; link: Trail<C> | null }>();
  const improve = (store: Map<string, Label<C>>, station: string, at: number, trail: Trail<C> | null) => {
    const held = store.get(station);
    if (held === undefined || at < held.at) store.set(station, { at, trail });
  };
  const walkOn = (trips: number, station: string, at: number, trail: Trail<C> | null) => {
    for (const path of walksFrom.get(station) ?? []) {
      if (rules.avoidStations?.has(path.to) === true) continue;
      const walk: Trail<C> = { step: { kind: "walk", from: station, to: path.to, departs: at, arrives: at + path.ms }, link: trail };
      improve(best[trips], path.to, at + path.ms, walk);
      improve(ready[trips], path.to, at + path.ms, walk);
    }
  };
  best[0].set(origin, { at: departAfter, trail: null });
  ready[0].set(origin, { at: departAfter, trail: null });
  walkOn(0, origin, departAfter, null);
  for (const connection of table.byDeparture) {
    if (connection.departs < departAfter) continue;
    if (rules.avoidTrips?.has(connection.trip) === true) continue;
    const riding = onTrip.get(connection.trip);
    if (connection.board !== false && rules.avoidStations?.has(connection.from) !== true) {
      for (let trips = 1; trips <= most && (riding === undefined || trips < riding.trips); trips += 1) {
        const waiting = ready[trips - 1].get(connection.from);
        if (waiting !== undefined && waiting.at <= connection.departs) {
          onTrip.set(connection.trip, { trips, enter: connection, link: waiting.trail });
          break;
        }
      }
    }
    const on = onTrip.get(connection.trip);
    if (on === undefined || connection.alight === false || rules.avoidStations?.has(connection.to) === true) continue;
    const trail: Trail<C> = { step: { kind: "ride", enter: on.enter, exit: connection }, link: on.link };
    improve(best[on.trips], connection.to, connection.arrives, trail);
    improve(ready[on.trips], connection.to, connection.arrives + change(connection.to), trail);
    walkOn(on.trips, connection.to, connection.arrives, trail);
  }
  const pick = (station: string, cap: number | undefined): { label: Label<C>; trips: number } | null => {
    let found: { label: Label<C>; trips: number } | null = null;
    const top = Math.min(cap ?? most, most);
    for (let trips = 0; trips <= top; trips += 1) {
      const label = best[trips].get(station);
      if (label !== undefined && (found === null || label.at < found.label.at)) found = { label, trips };
    }
    return found;
  };
  return {
    arrival(station, cap) {
      const found = pick(station, cap);
      return found === null ? null : { arrives: found.label.at, trips: found.trips };
    },
    journeyTo(station, cap) {
      const found = pick(station, cap);
      if (found === null || station === origin) return null;
      return journeyOf(origin, station, stepsForward(found.label.trail), departAfter);
    },
    reached(cap) {
      const all = new Map<string, Reached>();
      for (const station of new Set(best.flatMap((store) => [...store.keys()]))) {
        const found = pick(station, cap);
        if (found !== null) all.set(station, { arrives: found.label.at, trips: found.trips });
      }
      return all;
    },
  };
}

export function scanLatest<C extends Connection>(table: Timetable<C>, target: string, arriveBy: number, rules: ScanRules): LatestScan<C> {
  const most = tripsOf(rules);
  const change = changeOf(rules);
  const walksInto = new Map<string, Footpath[]>();
  for (const path of rules.footpaths ?? []) walksInto.set(path.to, [...(walksInto.get(path.to) ?? []), path]);
  const leave = levels<C>(most);
  const need = levels<C>(most);
  const offTrip = new Map<string, { trips: number; exit: C; link: Trail<C> | null }>();
  const improve = (store: Map<string, Label<C>>, station: string, at: number, trail: Trail<C> | null) => {
    const held = store.get(station);
    if (held === undefined || at > held.at) store.set(station, { at, trail });
  };
  const walkBack = (trips: number, station: string, at: number, trail: Trail<C> | null) => {
    for (const path of walksInto.get(station) ?? []) {
      if (rules.avoidStations?.has(path.from) === true) continue;
      const walk: Trail<C> = { step: { kind: "walk", from: path.from, to: station, departs: at - path.ms, arrives: at }, link: trail };
      improve(leave[trips], path.from, at - path.ms, walk);
      improve(need[trips], path.from, at - path.ms, walk);
    }
  };
  leave[0].set(target, { at: arriveBy, trail: null });
  need[0].set(target, { at: arriveBy, trail: null });
  walkBack(0, target, arriveBy, null);
  for (const connection of table.byArrival) {
    if (connection.arrives > arriveBy) continue;
    if (rules.avoidTrips?.has(connection.trip) === true) continue;
    const riding = offTrip.get(connection.trip);
    if (connection.alight !== false && rules.avoidStations?.has(connection.to) !== true) {
      for (let trips = 1; trips <= most && (riding === undefined || trips < riding.trips); trips += 1) {
        const onward = need[trips - 1].get(connection.to);
        if (onward !== undefined && connection.arrives <= onward.at) {
          offTrip.set(connection.trip, { trips, exit: connection, link: onward.trail });
          break;
        }
      }
    }
    const off = offTrip.get(connection.trip);
    if (off === undefined || connection.board === false || rules.avoidStations?.has(connection.from) === true) continue;
    const trail: Trail<C> = { step: { kind: "ride", enter: connection, exit: off.exit }, link: off.link };
    improve(leave[off.trips], connection.from, connection.departs, trail);
    improve(need[off.trips], connection.from, connection.departs - change(connection.from), trail);
    walkBack(off.trips, connection.from, connection.departs, trail);
  }
  const pick = (station: string, cap: number | undefined): { label: Label<C>; trips: number } | null => {
    let found: { label: Label<C>; trips: number } | null = null;
    const top = Math.min(cap ?? most, most);
    for (let trips = 0; trips <= top; trips += 1) {
      const label = leave[trips].get(station);
      if (label !== undefined && (found === null || label.at > found.label.at)) found = { label, trips };
    }
    return found;
  };
  return {
    departure(station, cap) {
      const found = pick(station, cap);
      return found === null ? null : { arrives: found.label.at, trips: found.trips };
    },
    journeyFrom(station, cap) {
      const found = pick(station, cap);
      if (found === null || station === target) return null;
      return journeyOf(station, target, stepsOnward(found.label.trail), arriveBy);
    },
  };
}

export function journeyKey<C extends Connection>(journey: Journey<C>): string {
  return journey.steps.map((step) => (step.kind === "ride" ? `${step.enter.trip}@${step.enter.from}>${step.exit.to}` : `walk@${step.from}>${step.to}@${step.departs}`)).join("|");
}

export function dominates<C extends Connection>(a: Journey<C>, b: Journey<C>): boolean {
  const noWorse = a.departs >= b.departs && a.arrives <= b.arrives && a.trips <= b.trips;
  const better = a.departs > b.departs || a.arrives < b.arrives || a.trips < b.trips;
  return noWorse && better;
}

export function keepBest<C extends Connection>(journeys: readonly Journey<C>[]): Journey<C>[] {
  const unique = new Map<string, Journey<C>>();
  for (const one of journeys) if (!unique.has(journeyKey(one))) unique.set(journeyKey(one), one);
  const all = [...unique.values()];
  return all.filter((one) => !all.some((other) => other !== one && dominates(other, one))).sort((a, b) => a.departs - b.departs || a.arrives - b.arrives || a.trips - b.trips);
}

export function optionsAfter<C extends Connection>(table: Timetable<C>, from: string, to: string, departAfter: number, rules: ScanRules, count: number): Journey<C>[] {
  const found: Journey<C>[] = [];
  for (const cap of [tripsOf(rules), 1]) {
    let after = departAfter;
    for (let round = 0; round < count; round += 1) {
      const quickest = scanEarliest(table, from, after, { ...rules, mostTrips: cap }).journeyTo(to);
      if (quickest === null) break;
      const latest = scanLatest(table, to, quickest.arrives, { ...rules, mostTrips: cap }).journeyFrom(from);
      const chosen = latest !== null && latest.departs >= quickest.departs && latest.departs >= after ? latest : quickest;
      found.push(chosen);
      after = chosen.departs + minuteMs;
    }
    if (cap === 1) break;
  }
  return keepBest(found);
}

export function optionsBy<C extends Connection>(table: Timetable<C>, from: string, to: string, arriveBy: number, rules: ScanRules, count: number): Journey<C>[] {
  const found: Journey<C>[] = [];
  for (const cap of [tripsOf(rules), 1]) {
    let by = arriveBy;
    for (let round = 0; round < count; round += 1) {
      const latest = scanLatest(table, to, by, { ...rules, mostTrips: cap }).journeyFrom(from);
      if (latest === null) break;
      const quickest = scanEarliest(table, from, latest.departs, { ...rules, mostTrips: cap }).journeyTo(to);
      const chosen = quickest !== null && quickest.arrives <= latest.arrives && quickest.arrives <= by ? quickest : latest;
      found.push(chosen);
      by = chosen.arrives - minuteMs;
    }
    if (cap === 1) break;
  }
  return keepBest(found);
}
