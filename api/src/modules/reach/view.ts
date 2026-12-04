import { londonClockOf } from "../rtt/clock.js";
import { mostReachReads } from "./rail.js";
import { mostRides, type ReachRead, type ReachState } from "./reach.js";
import type { ReachFrom } from "./settings.js";
import { bandMinutes, bandOf, mostEndWalkMinutes, mostStartWalkMinutes, streetsOverStraight, walkMetresAMinute } from "./walk.js";

export const mostListed = 60;
export const mostDrawn = 300;
export const mostLabelled = 24;

export const walkingWords = `Walking at ${walkMetresAMinute} metres a minute (4.8 km/h) along a way ${streetsOverStraight} times the straight line: at most ${mostStartWalkMinutes} minutes to the first stop, and at most ${mostEndWalkMinutes} minutes from the last one`;
export const costWords = `One map costs at most ${mostReachReads} of Realtime Trains' reads, paced so the hub's other train features keep their share, and is kept until midnight (half an hour if it was cut short); nothing is asked unless the map is asked for or its page is open`;
export const missWords = `It can miss quicker ways: only the first train each way out of the nearest stations and the trains out of one change station are read, at most ${mostRides} trains and trams a journey, and buses and bikes aren't counted. Times are the timetable's, so a delay on the day changes them`;

export type ReachSummary = {
  at: string;
  state: ReachState;
  why: string | null;
  from: ReachFrom;
  day: string;
  leaves: string;
  standIn: boolean;
  bands: { upTo: number; stations: number }[];
  stations: { name: string; kind: "train" | "tram"; minutes: number; changes: number; band: number }[];
  more: number;
  starts: { name: string; kind: "train" | "tram"; walk: number }[];
  rail: { reads: number; mostReads: number; searched: string[]; cutShort: string | null } | null;
  trams: "timetable" | "none" | null;
  working: { reads: number } | null;
  computedAt: string | null;
  keptUntil: string | null;
  left: { minute: number; hour: number; day: number };
  walking: string;
  cost: string;
  note: string;
  credit: string | null;
};

export type ReachPagePoint = [number, number, number, 0 | 1, string | null];
export type ReachPage =
  | { kind: "reach"; guest: true }
  | {
      kind: "reach";
      guest: false;
      state: ReachState;
      why: string | null;
      standIn: boolean;
      from: ReachFrom;
      day: string;
      leaves: string;
      at: number;
      origin: [number, number] | null;
      points: ReachPagePoint[];
      unplaced: number;
      bands: number[];
      endMetresAMinute: number;
      endMinutes: number;
      counts: number[];
      reads: number | null;
      note: string;
      credit: string;
    };

const cutWords = { limit: "the hub's share of Realtime Trains' limit stopped it early", held: "the hub's share of Realtime Trains' reads is nearly used up, so it stopped asking", failed: "Realtime Trains couldn't be asked, so some trains are missing", budget: null } as const;

function changesOf(rides: number): number {
  return Math.max(0, rides - 1);
}

export function weekdayWords(day: string): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).format(new Date(Date.parse(`${day}T12:00:00Z`)));
}

export function reachNote(read: Pick<ReachRead, "from" | "day" | "time">): string {
  return `How far in an hour from ${read.from}, leaving at ${read.time} on ${weekdayWords(read.day)}, by train, tram and walking. ${missWords}`;
}

export function reachSummary(read: ReachRead): ReachSummary {
  const map = read.map;
  const points = map?.points ?? [];
  return {
    at: new Date(read.at).toISOString(),
    state: read.state,
    why: read.why,
    from: read.from,
    day: read.day,
    leaves: read.time,
    standIn: read.standIn,
    bands: bandMinutes.map((upTo) => ({ upTo, stations: points.filter((one) => bandOf(one.minutes) === upTo).length })),
    stations: points.slice(0, mostListed).map((one) => ({ name: one.name, kind: one.kind, minutes: one.minutes, changes: changesOf(one.rides), band: bandOf(one.minutes) ?? 60 })),
    more: Math.max(0, points.length - mostListed),
    starts: map?.starts.map((one) => ({ name: one.name, kind: one.kind, walk: one.walk })) ?? [],
    rail: map === null ? null : { reads: map.rail.reads, mostReads: map.rail.mostReads, searched: map.rail.searched, cutShort: map.rail.stopped === null ? null : cutWords[map.rail.stopped] },
    trams: map === null ? null : map.trams.on ? "timetable" : "none",
    working: read.state === "working" ? { reads: read.reads ?? 0 } : null,
    computedAt: map === null ? null : new Date(map.computedAt).toISOString(),
    keptUntil: map === null ? null : new Date(map.keptUntil).toISOString(),
    left: read.left,
    walking: walkingWords,
    cost: costWords,
    note: reachNote(read),
    credit: map?.credit ?? null,
  };
}

function labelOf(name: string, minutes: number): string {
  const short = [...name].slice(0, 30).join("");
  return `${short} ${minutes}`;
}

export function reachPage(read: ReachRead | null, credit: string): ReachPage {
  if (read === null) return { kind: "reach", guest: true };
  const map = read.map;
  const placed = (map?.points ?? []).filter((one) => one.at !== null);
  const trains = placed.filter((one) => one.kind === "train").sort((a, b) => a.minutes - b.minutes).slice(0, mostLabelled).map((one) => one.code);
  const points: ReachPagePoint[] = placed.slice(0, mostDrawn).map((one) => {
    const at = one.at as [number, number];
    return [at[0], at[1], one.minutes, one.kind === "tram" ? 1 : 0, trains.includes(one.code) ? labelOf(one.name, one.minutes) : null];
  });
  return {
    kind: "reach",
    guest: false,
    state: read.state,
    why: read.why,
    standIn: read.standIn,
    from: read.from,
    day: read.day,
    leaves: read.time,
    at: read.at,
    origin: map?.origin ?? null,
    points,
    unplaced: (map?.points.length ?? 0) - points.length,
    bands: [...bandMinutes],
    endMetresAMinute: Number((walkMetresAMinute / streetsOverStraight).toFixed(2)),
    endMinutes: mostEndWalkMinutes,
    counts: bandMinutes.map((upTo) => points.filter((one) => bandOf(one[2]) === upTo).length),
    reads: read.reads,
    note: reachNote(read),
    credit: map?.credit ?? credit,
  };
}

export function leavesClock(ms: number): string {
  return londonClockOf(ms);
}
