import { unseenCharacters } from "../../unseen.js";
import { createNetworkCollector, type NetworkFacts, type TramNetwork } from "./network.js";
import { placeWaysOf, type PlaceWay } from "./places.js";
import type { StopPair } from "./settings.js";

export type Lines = (name: string) => AsyncIterable<string> | null;

export type Service = { days: string; start: string; end: string; plus: string[]; minus: string[] };

export type TimetableWay = { from: string; to: string; found: { from: number; to: number }; trams: [string, number, string][] };

export type Timetable = { version: 1; built: string; services: Record<string, Service>; out: TimetableWay | null; home: TimetableWay | null; stops: string[]; trips: number; network?: TramNetwork; places?: PlaceWay[] };

export const mostServices = 5_000;
export const mostTramsAWay = 60_000;
export const mostStops = 400;
export const mostTramTrips = 400_000;
export const mostServiceDates = 400;

const tramRouteTypes = new Set(["0", "900", "901", "902", "903", "904", "905", "906"]);
const weekdays = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];

export function csvFields(line: string): string[] {
  if (!line.includes('"')) return line.split(",");
  const fields: string[] = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < line.length; index++) {
    const letter = line[index];
    if (quoted) {
      if (letter === '"' && line[index + 1] === '"') {
        field += '"';
        index++;
      } else if (letter === '"') quoted = false;
      else field += letter;
    } else if (letter === '"') quoted = true;
    else if (letter === ",") {
      fields.push(field);
      field = "";
    } else field += letter;
  }
  fields.push(field);
  return fields;
}

export async function* records(lines: AsyncIterable<string>, columns: string[]): AsyncGenerator<string[]> {
  let places: number[] | null = null;
  for await (const line of lines) {
    if (places === null) {
      const names = csvFields(line.replace(/^\uFEFF/, "")).map((name) => name.trim().toLowerCase());
      places = columns.map((column) => names.indexOf(column));
      continue;
    }
    if (line.trim() === "") continue;
    const fields = csvFields(line);
    yield places.map((place) => (place < 0 ? "" : (fields[place] ?? "").trim()));
  }
}

export function plainStop(name: string): string {
  return name
    .replace(unseenCharacters, " ")
    .replace(/(?<!\s)\s*\((?=[^()]*\)\s*$)[^()]*(metrolink|tram)[^()]*\)\s*$/i, "")
    .replace(/(?<!\s)\s+(metrolink( stop| station)?|tram stop)$/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function sameStop(name: string, wanted: string): boolean {
  return plainStop(name).toLowerCase() === wanted.trim().toLowerCase();
}

export function minutesOf(value: string): number | null {
  const match = /^(\d{1,2}):([0-5]\d)(?::[0-5]\d)?$/.exec(value);
  if (match === null) return null;
  const minutes = Number(match[1]) * 60 + Number(match[2]);
  return minutes < 48 * 60 ? minutes : null;
}

function need(lines: Lines, name: string): AsyncIterable<string> {
  const found = lines(name);
  if (found === null) throw new Error(`the timetable has no ${name}`);
  return found;
}

function dateOf(value: string): string | null {
  return /^\d{8}$/.test(value) ? value : null;
}

type Call = { trip: string; stop: string; sequence: number; minutes: number; arrives: number };

export async function buildTimetable(lines: Lines, stops: { out: StopPair | null; home: StopPair | null; places?: readonly string[] }, now: Date, network = false, told?: (facts: NetworkFacts) => void): Promise<Timetable> {
  const collector = network ? createNetworkCollector() : null;
  const tramRoutes = new Set<string>();
  for await (const [route, type] of records(need(lines, "routes.txt"), ["route_id", "route_type"])) {
    if (tramRouteTypes.has(type)) tramRoutes.add(route);
  }
  if (tramRoutes.size === 0) throw new Error("the timetable has no tram routes");
  const trips = new Map<string, { service: string; headsign: string }>();
  for await (const [route, service, trip, headsign, shape] of records(need(lines, "trips.txt"), ["route_id", "service_id", "trip_id", "trip_headsign", "shape_id"])) {
    if (!tramRoutes.has(route) || trip === "") continue;
    if (trips.size >= mostTramTrips) throw new Error("the timetable has more tram trips than the hub reads");
    trips.set(trip, { service, headsign });
    collector?.trip(trip, service, headsign, shape);
  }
  const names = new Map<string, { name: string; parent: string }>();
  for await (const [id, name, parent, lat, lon] of records(need(lines, "stops.txt"), ["stop_id", "stop_name", "parent_station", "stop_lat", "stop_lon"])) {
    if (id !== "") names.set(id, { name, parent });
    collector?.stop(id, name, parent, lat, lon);
  }
  const wanted = [...[stops.out, stops.home].flatMap((pair) => (pair === null ? [] : [pair.from, pair.to])), ...(stops.out === null ? [] : (stops.places ?? []))].map((name) => name.toLowerCase());
  const keyOf = (id: string): string | null => {
    const stop = names.get(id);
    if (stop === undefined) return null;
    const own = plainStop(stop.name).toLowerCase();
    if (wanted.includes(own)) return own;
    const parent = stop.parent === "" ? undefined : names.get(stop.parent);
    if (parent === undefined) return null;
    const above = plainStop(parent.name).toLowerCase();
    return wanted.includes(above) ? above : null;
  };
  const keys = new Map<string, string | null>();
  const calls: Call[] = [];
  const last = new Map<string, { sequence: number; stop: string }>();
  const tramStops = new Set<string>();
  for await (const [trip, stop, sequenceText, departure, arrival] of records(need(lines, "stop_times.txt"), ["trip_id", "stop_id", "stop_sequence", "departure_time", "arrival_time"])) {
    if (!trips.has(trip)) continue;
    const sequence = Number(sequenceText);
    if (!Number.isInteger(sequence)) continue;
    const end = last.get(trip);
    if (end === undefined || sequence > end.sequence) last.set(trip, { sequence, stop });
    if (tramStops.size < mostStops * 4) tramStops.add(stop);
    if (!keys.has(stop)) keys.set(stop, keyOf(stop));
    const key = keys.get(stop);
    const minutes = minutesOf(departure) ?? minutesOf(arrival);
    if (collector !== null && minutes !== null) collector.call(trip, stop, sequence, minutes);
    if (key === null || key === undefined) continue;
    if (minutes !== null) calls.push({ trip, stop: key, sequence, minutes, arrives: minutesOf(arrival) ?? minutes });
  }
  const byTrip = new Map<string, Call[]>();
  for (const call of calls) {
    const list = byTrip.get(call.trip);
    if (list === undefined) byTrip.set(call.trip, [call]);
    else list.push(call);
  }
  const stationName = (id: string): string => {
    const stop = names.get(id);
    if (stop === undefined) return "";
    const parent = stop.parent === "" ? undefined : names.get(stop.parent);
    return plainStop((parent ?? stop).name).slice(0, 60);
  };
  const used = new Set<string>();
  const destinationOf = (trip: string): string => {
    const headsign = trips.get(trip)?.headsign ?? "";
    if (headsign !== "") return plainStop(headsign).slice(0, 60);
    const end = last.get(trip);
    return end === undefined ? "" : stationName(end.stop);
  };
  const wayOf = (pair: StopPair | null): TimetableWay | null => {
    if (pair === null) return null;
    const from = pair.from.toLowerCase();
    const to = pair.to.toLowerCase();
    const trams: [string, number, string][] = [];
    for (const [trip, list] of byTrip) {
      const leaving = list.filter((call) => call.stop === from).sort((a, b) => a.sequence - b.sequence);
      const reaching = list.filter((call) => call.stop === to);
      const leg = leaving.find((call) => reaching.some((other) => other.sequence > call.sequence));
      if (leg === undefined) continue;
      if (trams.length >= mostTramsAWay) throw new Error("the timetable has more trams at the stop than the hub keeps");
      const service = trips.get(trip)?.service ?? "";
      used.add(service);
      trams.push([service, leg.minutes, destinationOf(trip)]);
    }
    trams.sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]) || a[2].localeCompare(b[2]));
    const count = (name: string) => [...keys].filter(([, key]) => key === name).length;
    return { from: pair.from, to: pair.to, found: { from: count(from), to: count(to) }, trams };
  };
  const out = wayOf(stops.out);
  const home = wayOf(stops.home);
  const mapped = collector === null ? null : await collector.finish(lines);
  if (mapped !== null) {
    for (const service of mapped.services) used.add(service);
    told?.(mapped.facts);
  }
  const places = stops.out === null || stops.places === undefined ? undefined : placeWaysOf(byTrip, stops.out.from, stops.places, (trip) => trips.get(trip)?.service ?? "", destinationOf, (name) => [...keys].filter(([, key]) => key === name).length, used);
  if (used.size > mostServices) throw new Error("the timetable has more services than the hub keeps");
  const services: Record<string, Service> = {};
  const calendar = lines("calendar.txt");
  if (calendar !== null) {
    for await (const [id, start, end, ...days] of records(calendar, ["service_id", "start_date", "end_date", ...weekdays])) {
      const from = dateOf(start);
      const until = dateOf(end);
      if (!used.has(id) || from === null || until === null) continue;
      services[id] = { days: days.map((day) => (day === "1" ? "1" : "0")).join(""), start: from, end: until, plus: [], minus: [] };
    }
  }
  const dates = lines("calendar_dates.txt");
  if (dates !== null) {
    for await (const [id, date, kind] of records(dates, ["service_id", "date", "exception_type"])) {
      const day = dateOf(date);
      if (!used.has(id) || day === null || (kind !== "1" && kind !== "2")) continue;
      services[id] ??= { days: "0000000", start: day, end: day, plus: [], minus: [] };
      const list = kind === "1" ? services[id].plus : services[id].minus;
      if (list.length < mostServiceDates) list.push(day);
    }
  }
  if (calendar === null && dates === null) throw new Error("the timetable has no calendar");
  const stopNames = [...new Set([...tramStops].map(stationName))].filter((name) => name !== "").sort((a, b) => a.localeCompare(b)).slice(0, mostStops);
  return { version: 1, built: now.toISOString(), services, out, home, stops: stopNames, trips: trips.size, ...(mapped === null ? {} : { network: mapped.network }), ...(places === undefined ? {} : { places }) };
}
