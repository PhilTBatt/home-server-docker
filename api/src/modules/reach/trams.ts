import type { Connection } from "../journeys/csa.js";
import type { Timetable } from "../trams/gtfs.js";
import type { TramNetwork } from "../trams/network.js";
import { runs, serviceDayStart } from "../trams/timetable.js";
import { minuteMs, type Spot } from "./walk.js";

export type TramLegs = { network: TramNetwork; runs: (service: string, day: string) => boolean; credit: string };

export const tramCredit = "Trams from Transport for Greater Manchester's timetable (open data under the ODbL)";
export const mostTramConnections = 40_000;

export function tramCode(index: number): string {
  return `T${index}`;
}

export function tramIndex(code: string): number | null {
  return /^T\d{1,3}$/.test(code) ? Number(code.slice(1)) : null;
}

export function tramLegsOf(timetable: Timetable | null): TramLegs | null {
  if (timetable === null || timetable.network === undefined) return null;
  return { network: timetable.network, runs: (service, day) => runs(timetable.services[service], day), credit: tramCredit };
}

export function tramSpots(network: TramNetwork): Spot[] {
  return network.stations.map((station, index) => ({ code: tramCode(index), at: station.at }));
}

export function tramConnections(legs: TramLegs, day: string, from: number, to: number): Connection[] {
  const start = serviceDayStart(day);
  const made: Connection[] = [];
  legs.network.patterns.forEach((pattern, index) => {
    const length = pattern.minutes[pattern.minutes.length - 1] ?? 0;
    for (const [service, first] of pattern.trips) {
      const leaves = start + first * minuteMs;
      if (leaves > to || leaves + length * minuteMs < from || !legs.runs(service, day)) continue;
      for (let i = 0; i + 1 < pattern.stops.length; i += 1) {
        const departs = leaves + pattern.minutes[i] * minuteMs;
        const arrives = leaves + pattern.minutes[i + 1] * minuteMs;
        if (departs < from || departs > to || made.length >= mostTramConnections) continue;
        made.push({ trip: `tram:${index}:${service}:${first}`, from: tramCode(pattern.stops[i]), to: tramCode(pattern.stops[i + 1]), departs, arrives });
      }
    }
  });
  return made;
}
