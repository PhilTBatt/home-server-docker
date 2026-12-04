import { naptanCredit } from "../railstations/naptan.js";
import { lastSeen, pairsOf, visitEnd, visitStart, whereAt } from "./estimate.js";
import { budgetWords, type RadarSnapshot, type RadarState } from "./radar.js";

export const radarNote = "Positions are estimated from the trains' times at the stations, not GPS: each dot moves in a straight line between two stations by its times, not along the track";
export const mostOtherStations = 60;
export const mostListed = 20;
export const lateMinutes = 5;

export type RadarPageStation = { code: string; name: string; lon: number; lat: number; radar: boolean };
export type RadarPageTrain = { late: number | null; v: [number, number | null, number | null][] };
export type RailRadarPage = {
  kind: "railradar";
  state: RadarState;
  why: string | null;
  standIn: boolean;
  at: number;
  askedAt: number | null;
  everyMs: number;
  box: [number, number, number, number] | null;
  stations: RadarPageStation[];
  pairs: [number, number][];
  trains: RadarPageTrain[];
  note: string;
  credit: string;
};

export type RailRadarSummary = {
  at: string;
  standIn: boolean;
  state: RadarState;
  why: string | null;
  stations: { code: string; name: string | null; placed: boolean }[];
  everyMinutes: number;
  budget: string;
  askedAt: string | null;
  nextAskAt: string | null;
  left: { minute: number; hour: number; day: number };
  trains: { known: number; moving: number; atStations: number; late: number };
  between: { from: string; to: string; trains: number }[];
  list: { headcode: string | null; destination: string; where: string; late: number | null }[];
  note: string;
  credit: string;
};

function round(value: number): number {
  return Number(value.toFixed(5));
}

export function creditOf(snapshot: RadarSnapshot, rttCredit: string): string {
  return `${rttCredit}. ${snapshot.standIn ? (snapshot.places?.credit ?? "") : naptanCredit}`;
}

export function radarPage(snapshot: RadarSnapshot, rttCredit: string): RailRadarPage {
  const places = snapshot.places;
  const radarStations = places === null ? [] : snapshot.codes.flatMap((code) => {
    const place = places.positionOf(code);
    return place === null ? [] : [{ ...place, lon: round(place.lon), lat: round(place.lat), radar: true }];
  });
  const others = places === null ? [] : places.all().filter((one) => !snapshot.codes.includes(one.code)).slice(0, mostOtherStations).map((one) => ({ ...one, lon: round(one.lon), lat: round(one.lat), radar: false }));
  const stations = [...radarStations, ...others];
  const index = new Map(stations.map((one, i) => [one.code, i]));
  const trains = snapshot.trains.map((train) => ({ late: train.late, v: train.visits.flatMap((visit) => (index.has(visit.code) ? [[index.get(visit.code) as number, visit.arrive, visit.depart] as [number, number | null, number | null]] : [])) })).filter((train) => train.v.length > 0);
  const pairs = pairsOf(snapshot.trains).flatMap(([from, to]) => (index.has(from) && index.has(to) ? [[index.get(from) as number, index.get(to) as number] as [number, number]] : []));
  const box = places === null ? null : ([places.box.west, places.box.south, places.box.east, places.box.north] as [number, number, number, number]);
  return { kind: "railradar", state: snapshot.state, why: snapshot.why, standIn: snapshot.standIn, at: snapshot.at, askedAt: snapshot.askedAt, everyMs: snapshot.everyMs, box, stations, pairs, trains, note: radarNote, credit: creditOf(snapshot, rttCredit) };
}

export function radarSummary(snapshot: RadarSnapshot, rttCredit: string, everyMinutes: number): RailRadarSummary {
  const places = snapshot.places;
  const nameOf = (code: string) => places?.positionOf(code)?.name ?? code;
  const at = snapshot.at;
  const wheres = snapshot.trains.map((train) => ({ train, where: whereAt(train, at) }));
  const between = new Map<string, { from: string; to: string; trains: number }>();
  for (const { where } of wheres) {
    if (where === null || where.kind !== "between") continue;
    const key = `${where.from}|${where.to}`;
    const one = between.get(key) ?? { from: nameOf(where.from), to: nameOf(where.to), trains: 0 };
    one.trains += 1;
    between.set(key, one);
  }
  const shown = wheres.filter((one) => one.where !== null);
  return {
    at: new Date(at).toISOString(),
    standIn: snapshot.standIn,
    state: snapshot.state,
    why: snapshot.why,
    stations: snapshot.codes.map((code) => ({ code, name: places?.positionOf(code)?.name ?? null, placed: places?.positionOf(code) !== null && places !== null })),
    everyMinutes,
    budget: budgetWords(snapshot.codes.length - snapshot.unplaced.length, everyMinutes),
    askedAt: snapshot.askedAt === null ? null : new Date(snapshot.askedAt).toISOString(),
    nextAskAt: snapshot.askedAt === null ? null : new Date(snapshot.askedAt + snapshot.everyMs).toISOString(),
    left: snapshot.left,
    trains: { known: snapshot.trains.filter((train) => lastSeen(train) >= at && visitStart(train.visits[0]) <= at + snapshot.everyMs).length, moving: shown.filter((one) => one.where?.kind === "between").length, atStations: shown.filter((one) => one.where?.kind === "at").length, late: shown.filter((one) => (one.train.late ?? 0) >= lateMinutes).length },
    between: [...between.values()].sort((a, b) => b.trains - a.trains || a.from.localeCompare(b.from)),
    list: shown.slice(0, mostListed).map(({ train, where }) => ({ headcode: train.headcode, destination: train.destination, where: where?.kind === "at" ? `at ${nameOf(where.code)}` : where?.kind === "between" ? `between ${nameOf(where.from)} and ${nameOf(where.to)}` : "", late: train.late })),
    note: radarNote,
    credit: creditOf(snapshot, rttCredit),
  };
}

export function visitSpan(snapshot: RadarSnapshot): { first: number | null; last: number | null } {
  const ends = snapshot.trains.flatMap((train) => train.visits.flatMap((visit) => [visitStart(visit), visitEnd(visit)]));
  return ends.length === 0 ? { first: null, last: null } : { first: Math.min(...ends), last: Math.max(...ends) };
}
