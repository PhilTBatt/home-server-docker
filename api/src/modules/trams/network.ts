import { plainStop, records, type Lines } from "./gtfs.js";

export type LonLat = [number, number];

export type NetworkStation = { name: string; at: LonLat };

export type NetworkPattern = { to: string; stops: number[]; minutes: number[]; path: LonLat[]; at: number[]; shaped: boolean; trips: [string, number][] };

export type TramNetwork = { stations: NetworkStation[]; codes: Record<string, number>; patterns: NetworkPattern[]; shapes: boolean };

export type NetworkFacts = { stations: number; patterns: number; shaped: number; points: number; trips: number; dropped: number };

export const mostNetworkStations = 400;
export const mostCodes = 3_000;
export const mostPatterns = 200;
export const mostPatternStops = 120;
export const mostPathPoints = 2_000;
export const mostShapeRead = 20_000;
export const mostShapeReadAll = 600_000;
export const mostNetworkTrips = 150_000;
export const mostCalls = 3_000_000;
export const offShapeMetres = 400;
export const keepEveryMetres = 20;
export const hopFloorMinutes = 0.5;

export function metresBetween(a: LonLat, b: LonLat): number {
  const across = (b[0] - a[0]) * Math.cos((((a[1] + b[1]) / 2) * Math.PI) / 180) * 111_320;
  const up = (b[1] - a[1]) * 110_540;
  return Math.hypot(across, up);
}

function coordinate(latText: string, lonText: string): LonLat | null {
  if (latText === "" || lonText === "") return null;
  const lat = Number(latText);
  const lon = Number(lonText);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -85 || lat > 85 || lon < -180 || lon > 180 || (lat === 0 && lon === 0)) return null;
  return [lon, lat];
}

function rounded(point: LonLat): LonLat {
  return [Math.round(point[0] * 1e5) / 1e5, Math.round(point[1] * 1e5) / 1e5];
}

function tenth(value: number): number {
  return Math.round(value * 10) / 10;
}

type Accumulated = { stops: number[]; to: string; count: number; hopSum: number[]; hopCount: number[]; shape: string; trips: [string, number][] };

export type NetworkCollector = {
  stop(id: string, name: string, parent: string, lat: string, lon: string): void;
  trip(id: string, service: string, headsign: string, shape: string): void;
  call(trip: string, stop: string, sequence: number, minutes: number): void;
  finish(lines: Lines): Promise<{ network: TramNetwork; services: Set<string>; facts: NetworkFacts }>;
};

export function projectStops(shape: LonLat[], stops: LonLat[]): number[] | null {
  const found: number[] = [];
  let from = 0;
  for (const stop of stops) {
    let best = -1;
    let bestMetres = Infinity;
    for (let index = from; index < shape.length; index++) {
      const metres = metresBetween(shape[index], stop);
      if (metres < bestMetres) {
        bestMetres = metres;
        best = index;
      }
    }
    if (best < 0 || bestMetres > offShapeMetres) return null;
    found.push(best);
    from = best;
  }
  return found;
}

export function thinPath(path: LonLat[], at: number[], everyMetres = keepEveryMetres): { path: LonLat[]; at: number[] } {
  const marked = new Set(at);
  const kept: LonLat[] = [];
  const moved = new Map<number, number>();
  let last: LonLat | null = null;
  for (let index = 0; index < path.length; index++) {
    const point = path[index];
    if (marked.has(index) || last === null || metresBetween(last, point) >= everyMetres || index === path.length - 1) {
      if (!marked.has(index) && kept.length > 0 && index === path.length - 1 && last !== null && metresBetween(last, point) < 1) continue;
      moved.set(index, kept.length);
      kept.push(rounded(point));
      last = point;
    }
  }
  return { path: kept, at: at.map((index) => moved.get(index) ?? 0) };
}

export function fittedPath(path: LonLat[], at: number[]): { path: LonLat[]; at: number[] } {
  let every = keepEveryMetres;
  let thinned = thinPath(path, at, every);
  while (thinned.path.length > mostPathPoints && every < 5_000) {
    every *= 2;
    thinned = thinPath(path, at, every);
  }
  return thinned;
}

export function createNetworkCollector(): NetworkCollector {
  const stops = new Map<string, { name: string; parent: string; at: LonLat | null }>();
  const trips = new Map<string, { service: string; headsign: string; shape: string }>();
  const stopNumbers = new Map<string, number>();
  const stopIds: string[] = [];
  const calls = new Map<string, number[]>();
  let callCount = 0;
  return {
    stop(id, name, parent, lat, lon) {
      if (id !== "") stops.set(id, { name, parent, at: coordinate(lat, lon) });
    },
    trip(id, service, headsign, shape) {
      trips.set(id, { service, headsign, shape });
    },
    call(trip, stop, sequence, minutes) {
      if (callCount >= mostCalls) throw new Error("the timetable has more tram stop times than the hub reads");
      let number = stopNumbers.get(stop);
      if (number === undefined) {
        number = stopIds.length;
        stopNumbers.set(stop, number);
        stopIds.push(stop);
      }
      const list = calls.get(trip);
      if (list === undefined) calls.set(trip, [sequence, number, minutes]);
      else list.push(sequence, number, minutes);
      callCount++;
    },
    async finish(lines) {
      const stationIdOf = (stopId: string): string => {
        const stop = stops.get(stopId);
        return stop !== undefined && stop.parent !== "" && stops.has(stop.parent) ? stop.parent : stopId;
      };
      const stationIndex = new Map<string, number>();
      const stationIds: string[] = [];
      const indexOf = (stationId: string): number | null => {
        const known = stationIndex.get(stationId);
        if (known !== undefined) return known;
        if (stationIds.length >= mostNetworkStations) return null;
        stationIndex.set(stationId, stationIds.length);
        stationIds.push(stationId);
        return stationIds.length - 1;
      };
      const stationOfNumber = stopIds.map((id) => indexOf(stationIdOf(id)));
      const childPlaces = new Map<number, LonLat[]>();
      stopIds.forEach((id, number) => {
        const station = stationOfNumber[number];
        const at = stops.get(id)?.at ?? null;
        if (station === null || at === null) return;
        const list = childPlaces.get(station);
        if (list === undefined) childPlaces.set(station, [at]);
        else list.push(at);
      });
      const stationPlaces: (LonLat | null)[] = stationIds.map((id, index) => {
        const own = stops.get(id)?.at ?? null;
        if (own !== null) return own;
        const children = childPlaces.get(index) ?? [];
        if (children.length === 0) return null;
        return [children.reduce((sum, one) => sum + one[0], 0) / children.length, children.reduce((sum, one) => sum + one[1], 0) / children.length];
      });
      const stationNames = stationIds.map((id) => plainStop(stops.get(id)?.name ?? "").slice(0, 60));
      const patterns = new Map<string, Accumulated>();
      let keptTrips = 0;
      for (const [trip, flat] of calls) {
        const facts = trips.get(trip);
        if (facts === undefined) continue;
        const ordered: { sequence: number; station: number; minutes: number }[] = [];
        for (let index = 0; index < flat.length; index += 3) {
          const station = stationOfNumber[flat[index + 1]];
          if (station !== null) ordered.push({ sequence: flat[index], station, minutes: flat[index + 2] });
        }
        ordered.sort((a, b) => a.sequence - b.sequence);
        const visits = ordered.filter((one, index) => index === 0 || one.station !== ordered[index - 1].station);
        if (visits.length < 2 || visits.length > mostPatternStops) continue;
        const headsign = facts.headsign === "" ? "" : plainStop(facts.headsign).slice(0, 60);
        const to = headsign !== "" ? headsign : stationNames[visits[visits.length - 1].station];
        const key = `${visits.map((one) => one.station).join(",")}|${to.toLowerCase()}`;
        let pattern = patterns.get(key);
        if (pattern === undefined) {
          pattern = { stops: visits.map((one) => one.station), to, count: 0, hopSum: new Array(visits.length - 1).fill(0), hopCount: new Array(visits.length - 1).fill(0), shape: facts.shape, trips: [] };
          patterns.set(key, pattern);
        }
        pattern.count++;
        if (pattern.shape === "" && facts.shape !== "") pattern.shape = facts.shape;
        for (let hop = 0; hop < visits.length - 1; hop++) {
          const minutes = visits[hop + 1].minutes - visits[hop].minutes;
          if (minutes < 0 || minutes > 60) continue;
          pattern.hopSum[hop] += minutes;
          pattern.hopCount[hop]++;
        }
        if (keptTrips < mostNetworkTrips) {
          pattern.trips.push([facts.service, visits[0].minutes]);
          keptTrips++;
        }
      }
      calls.clear();
      let dropped = 0;
      const chosen = [...patterns.values()]
        .filter((one) => {
          const placed = one.stops.every((station) => stationPlaces[station] !== null);
          if (!placed) dropped++;
          return placed;
        })
        .sort((a, b) => b.count - a.count || a.to.localeCompare(b.to))
        .slice(0, mostPatterns);
      dropped += Math.max(0, patterns.size - dropped - mostPatterns);
      const wantedShapes = new Set(chosen.map((one) => one.shape).filter((shape) => shape !== ""));
      const shapePoints = new Map<string, { sequence: number; at: LonLat }[]>();
      const shapesFile = wantedShapes.size === 0 ? null : lines("shapes.txt");
      if (shapesFile !== null) {
        let read = 0;
        for await (const [id, lat, lon, sequenceText] of records(shapesFile, ["shape_id", "shape_pt_lat", "shape_pt_lon", "shape_pt_sequence"])) {
          if (!wantedShapes.has(id)) continue;
          const at = coordinate(lat, lon);
          const sequence = Number(sequenceText);
          if (at === null || !Number.isFinite(sequence)) continue;
          const list = shapePoints.get(id) ?? [];
          if (list.length >= mostShapeRead || read >= mostShapeReadAll) continue;
          list.push({ sequence, at });
          shapePoints.set(id, list);
          read++;
        }
      }
      const usedStations = new Map<number, number>();
      const stationsOut: NetworkStation[] = [];
      const renumber = (station: number): number => {
        const known = usedStations.get(station);
        if (known !== undefined) return known;
        usedStations.set(station, stationsOut.length);
        stationsOut.push({ name: stationNames[station], at: rounded(stationPlaces[station] as LonLat) });
        return stationsOut.length - 1;
      };
      const services = new Set<string>();
      let shaped = 0;
      let points = 0;
      const patternsOut: NetworkPattern[] = chosen.map((one) => {
        const places = one.stops.map((station) => stationPlaces[station] as LonLat);
        const minutes = [0];
        for (let hop = 0; hop < one.hopSum.length; hop++) {
          const average = one.hopCount[hop] === 0 ? 0 : one.hopSum[hop] / one.hopCount[hop];
          minutes.push(tenth(minutes[hop] + Math.max(hopFloorMinutes, average)));
        }
        const shapeList = shapePoints.get(one.shape);
        const shape = shapeList === undefined ? null : shapeList.sort((a, b) => a.sequence - b.sequence).map((point) => point.at);
        const projected = shape === null || shape.length < 2 ? null : projectStops(shape, places);
        const fitted = projected === null || shape === null ? { path: places.map(rounded), at: places.map((_, index) => index) } : fittedPath(shape, projected);
        if (projected !== null) shaped++;
        points += fitted.path.length;
        for (const [service] of one.trips) services.add(service);
        return { to: one.to, stops: one.stops.map(renumber), minutes, path: fitted.path, at: fitted.at, shaped: projected !== null, trips: one.trips.sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0])) };
      });
      const codes: Record<string, number> = {};
      let codeCount = 0;
      for (const [id] of stops) {
        if (codeCount >= mostCodes) break;
        const station = stationIndex.get(stationIdOf(id));
        const renumbered = station === undefined ? undefined : usedStations.get(station);
        if (renumbered === undefined) continue;
        codes[id] = renumbered;
        codeCount++;
      }
      const tripCount = patternsOut.reduce((sum, one) => sum + one.trips.length, 0);
      return { network: { stations: stationsOut, codes, patterns: patternsOut, shapes: shapesFile !== null }, services, facts: { stations: stationsOut.length, patterns: patternsOut.length, shaped, points, trips: tripCount, dropped } };
    },
  };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isLonLat(value: unknown): value is LonLat {
  return Array.isArray(value) && value.length === 2 && typeof value[0] === "number" && typeof value[1] === "number" && Number.isFinite(value[0]) && Number.isFinite(value[1]) && value[0] >= -180 && value[0] <= 180 && value[1] >= -85 && value[1] <= 85;
}

function isPattern(value: unknown, stations: number): value is NetworkPattern {
  if (!isObject(value) || typeof value.to !== "string" || value.to.length > 60 || typeof value.shaped !== "boolean") return false;
  const { stops, minutes, path, at, trips } = value;
  if (!Array.isArray(stops) || stops.length < 2 || stops.length > mostPatternStops || !stops.every((one) => Number.isInteger(one) && one >= 0 && one < stations)) return false;
  if (!Array.isArray(minutes) || minutes.length !== stops.length || !minutes.every((one, index) => typeof one === "number" && Number.isFinite(one) && one >= 0 && one <= 2880 && (index === 0 || one >= minutes[index - 1]))) return false;
  if (!Array.isArray(path) || path.length < 2 || path.length > mostPathPoints || !path.every(isLonLat)) return false;
  if (!Array.isArray(at) || at.length !== stops.length || !at.every((one, index) => Number.isInteger(one) && one >= 0 && one < path.length && (index === 0 || one >= at[index - 1]))) return false;
  return Array.isArray(trips) && trips.length <= mostNetworkTrips && trips.every((trip) => Array.isArray(trip) && trip.length === 2 && typeof trip[0] === "string" && Number.isInteger(trip[1]) && trip[1] >= 0 && trip[1] < 2880);
}

export function isNetwork(value: unknown): value is TramNetwork {
  if (!isObject(value) || typeof value.shapes !== "boolean" || !Array.isArray(value.stations) || value.stations.length > mostNetworkStations || !Array.isArray(value.patterns) || value.patterns.length > mostPatterns || !isObject(value.codes)) return false;
  const count = value.stations.length;
  if (!value.stations.every((one) => isObject(one) && typeof one.name === "string" && one.name.length <= 60 && isLonLat(one.at))) return false;
  const codes = Object.values(value.codes);
  if (codes.length > mostCodes || !codes.every((one) => Number.isInteger(one) && (one as number) >= 0 && (one as number) < count)) return false;
  return value.patterns.every((one) => isPattern(one, count));
}
