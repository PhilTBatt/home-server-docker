import type { RttClient } from "../rtt/client.js";
import { londonDayOf, londonLocalMs } from "../rtt/clock.js";
import type { Footpath } from "../journeys/csa.js";
import { reachFrom } from "../journeys/search.js";
import { leftOf } from "../trainexplorer/explorer.js";
import type { Place } from "../location/places.js";
import { standInPlaces } from "../railstations/stand-in.js";
import type { StationPlaces } from "../railstations/stations.js";
import { gatherRail, mostReachReads, type RailStopped } from "./rail.js";
import { homePlace, type ReachFrom, type ReachSettings } from "./settings.js";
import { standInHome, standInTrams, standInWork } from "./stand-in.js";
import { tramConnections, tramIndex, tramSpots, type TramLegs } from "./trams.js";
import { hourMinutes, minuteMs, mostStartWalkMinutes, nearby, nextWeekdayAt, swapPaths, type LonLat, type Spot } from "./walk.js";

export const originCode = "@from";
export const mostRides = 3;
export const mostTramStarts = 3;
export const answerWaitMs = 20_000;
export const partKeptMs = 30 * 60_000;
export const failedKeptMs = 2 * 60_000;
export const shownForMs = 15 * 60_000;
export const pageWaitMs = 250;

export type ReachState = "ready" | "working" | "waiting" | "failed";
export type ReachPoint = { code: string; name: string; kind: "train" | "tram"; minutes: number; rides: number; at: LonLat | null };
export type ReachStart = { code: string; name: string; kind: "train" | "tram"; walk: number };
export type ReachMap = {
  from: ReachFrom;
  day: string;
  time: string;
  leaves: number;
  origin: LonLat;
  points: ReachPoint[];
  starts: ReachStart[];
  rail: { reads: number; mostReads: number; searched: string[]; sampled: number; stopped: RailStopped; waitedMs: number; connections: number };
  trams: { on: boolean; connections: number };
  standIn: boolean;
  computedAt: number;
  keptUntil: number;
  credit: string;
};
export type ReachRead = { at: number; state: ReachState; why: string | null; from: ReachFrom; day: string; time: string; map: ReachMap | null; reads: number | null; left: { minute: number; hour: number; day: number }; standIn: boolean };
export type ReachFacts = Record<string, number | string | boolean>;
export type Reach = { settings: ReachSettings; standIn: boolean; credit: string; read(from?: ReachFrom, mark?: boolean, waitMs?: number): Promise<ReachRead>; shownFrom(): ReachFrom; hold(): (() => void) | null };
export type ReachOptions = {
  now?: () => number;
  wait?: (ms: number) => Promise<void>;
  answerMs?: number;
  changeMinutes?: number;
  places?: () => Promise<StationPlaces | null>;
  trams?: () => Promise<TramLegs | null>;
  spots?: () => Promise<Place[]>;
  log?: (facts: ReachFacts) => void;
};

export const reachWhys = {
  noWork: "There's no work place to start from: set REACH_WORK_PLACE in api/.env to your work place's id in places.json",
  noPlace: "That place isn't in your places yet, so the map has nowhere to start from",
  noStations: "The stations' places haven't been downloaded yet: the hub fetches them from NaPTAN a minute after it starts",
  nothingNear: `No station or tram stop is within ${mostStartWalkMinutes} minutes' walk of where the map starts (only stations inside RAIL_RADAR_BOX are known)`,
  failed: "The map couldn't be worked out just now; it tries again when asked in a couple of minutes",
  working: "Working it out: Realtime Trains is asked a few times, paced so the hub's other train features keep their share",
} as const;

type Kept = { key: string; until: number; read: Omit<ReachRead, "at" | "left"> };

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function round(value: number, places: number): number {
  return Number(value.toFixed(places));
}

export function originOf(spots: readonly Place[], id: string): LonLat | null {
  const place = spots.find((one) => one.id === id);
  return place === undefined ? null : [round(place.lon, 3), round(place.lat, 3)];
}

export function endOfLondonDay(now: number): number {
  const today = londonDayOf(now);
  const [year, month, date] = today.split("-").map(Number);
  return londonLocalMs(new Date(Date.UTC(year, month - 1, date + 1)).toISOString().slice(0, 10), 0);
}

export function createReach(client: RttClient, settings: ReachSettings, options: ReachOptions = {}): Reach {
  const now = options.now ?? Date.now;
  const wait = options.wait ?? sleep;
  const answerMs = options.answerMs ?? answerWaitMs;
  const changeMinutes = options.changeMinutes ?? 5;
  const standIn = client.standIn;
  const kept = new Map<ReachFrom, Kept>();
  const running = new Map<ReachFrom, { key: string; job: Promise<Kept>; progress: { reads: number } }>();
  let shown: { from: ReachFrom; at: number } | null = null;
  const shownNow = () => (shown !== null && now() - shown.at < shownForMs ? shown : null);

  const tramsNow = async (): Promise<TramLegs | null> => (await options.trams?.()) ?? null;
  const tramsCame = async (map: ReachMap | null): Promise<boolean> => map !== null && !map.trams.on && (await tramsNow().catch(() => null)) !== null;

  const compute = async (from: ReachFrom, key: string, moment: { day: string; leaves: number }, progress: (reads: number) => void): Promise<Kept> => {
    const started = now();
    const base = { from, day: moment.day, time: settings.time, standIn };
    const waiting = (why: string, keptMs = failedKeptMs): Kept => ({ key, until: now() + keptMs, read: { ...base, state: "waiting", why, map: null, reads: null } });
    const origin = standIn ? (from === "home" ? standInHome : standInWork) : originOf(await (options.spots?.() ?? Promise.resolve([])), from === "home" ? homePlace : (settings.work ?? ""));
    if (origin === null) return waiting(reachWhys.noPlace);
    const places = standIn ? standInPlaces() : await (options.places?.() ?? Promise.resolve(null));
    if (places === null) return waiting(reachWhys.noStations);
    const trams = standIn ? standInTrams() : await tramsNow();
    const railSpots: Spot[] = places.all().map((one) => ({ code: one.code, at: [one.lon, one.lat] }));
    const tramList = trams === null ? [] : tramSpots(trams.network);
    const railStarts = nearby(origin, railSpots, mostStartWalkMinutes, 2);
    const tramStarts = nearby(origin, tramList, mostStartWalkMinutes, mostTramStarts);
    if (railStarts.length === 0 && tramStarts.length === 0) return waiting(reachWhys.nothingNear, partKeptMs);
    const window = { from: moment.leaves, to: moment.leaves + hourMinutes * minuteMs };
    const walkMs = (minutes: number) => Math.max(1, Math.round(minutes)) * minuteMs;
    const rail = railStarts.length === 0
      ? { connections: [], names: new Map<string, string>(), searched: [], sampled: 0, reads: 0, stopped: null, waitedMs: 0 }
      : await gatherRail(client, railStarts.map((one) => ({ code: one.code, walkMs: walkMs(one.minutes) })), window, { now, wait, changeMs: changeMinutes * minuteMs, progress });
    const tramLinks = trams === null ? [] : tramConnections(trams, moment.day, window.from, window.to);
    const names = new Map<string, string>(rail.names);
    for (const one of railSpots) if (!names.has(one.code)) names.set(one.code, places.positionOf(one.code)?.name ?? one.code);
    trams?.network.stations.forEach((station, index) => names.set(`T${index}`, station.name));
    const footpaths: Footpath[] = [...railStarts, ...tramStarts].map((one) => ({ from: originCode, to: one.code, ms: walkMs(one.minutes) }));
    if (trams !== null) footpaths.push(...swapPaths(railSpots, tramList));
    const reached = reachFrom({ connections: [...rail.connections, ...tramLinks], names }, originCode, window.from, changeMinutes, { footpaths, mostTrips: mostRides });
    const points: ReachPoint[] = [];
    for (const [code, one] of reached) {
      const minutes = Math.ceil((one.arrives - window.from) / minuteMs);
      if (minutes > hourMinutes) continue;
      const tram = tramIndex(code);
      const at: LonLat | null = tram !== null ? (trams?.network.stations[tram]?.at ?? null) : (() => {
        const place = places.positionOf(code);
        return place === null ? null : [round(place.lon, 5), round(place.lat, 5)];
      })();
      points.push({ code, name: one.name, kind: tram === null ? "train" : "tram", minutes, rides: one.trips, at });
    }
    points.sort((a, b) => a.minutes - b.minutes || a.name.localeCompare(b.name));
    const starts: ReachStart[] = [...railStarts.map((one) => ({ ...one, kind: "train" as const })), ...tramStarts.map((one) => ({ ...one, kind: "tram" as const }))].map((one) => ({ code: one.code, name: names.get(one.code) ?? one.code, kind: one.kind, walk: Math.round(one.minutes) }));
    const whole = rail.stopped === null || rail.stopped === "budget";
    const at = now();
    const map: ReachMap = {
      from,
      day: moment.day,
      time: settings.time,
      leaves: moment.leaves,
      origin,
      points,
      starts,
      rail: { reads: rail.reads, mostReads: mostReachReads, searched: rail.searched.map((code) => names.get(code) ?? code), sampled: rail.sampled, stopped: rail.stopped, waitedMs: rail.waitedMs, connections: rail.connections.length },
      trams: { on: trams !== null, connections: tramLinks.length },
      standIn,
      computedAt: at,
      keptUntil: whole ? endOfLondonDay(at) : at + partKeptMs,
      credit: [client.credit, standIn ? places.credit : null, trams?.credit ?? null].filter((one) => one !== null).join(". "),
    };
    options.log?.({ asked: "reach", work: from === "work" ? 1 : 0, reads: rail.reads, sampled: rail.sampled, railConnections: rail.connections.length, tramConnections: tramLinks.length, points: points.length, placed: points.filter((one) => one.at !== null).length, starts: starts.length, stopped: rail.stopped ?? "no", waitedMs: rail.waitedMs, ms: now() - started, standIn });
    return { key, until: map.keptUntil, read: { ...base, state: "ready", why: null, map, reads: rail.reads } };
  };

  const finish = (one: Omit<ReachRead, "at" | "left">): ReachRead => ({ ...one, at: now(), left: leftOf(client.budget()) });

  return {
    settings,
    standIn,
    credit: client.credit,
    shownFrom() {
      return shownNow()?.from ?? settings.from;
    },
    hold() {
      let held = shownNow();
      if (held === null) return null;
      return () => {
        held = shownNow() ?? held;
        if (held !== null) shown = { from: held.from, at: now() };
      };
    },
    async read(asked, mark = true, waitMs = answerMs) {
      const from = asked ?? settings.from;
      if (asked !== undefined && mark) shown = { from, at: now() };
      const moment = nextWeekdayAt(now(), settings.time);
      const key = `${moment.day}|${settings.time}`;
      const base = { from, day: moment.day, time: settings.time, standIn };
      if (from === "work" && !standIn && settings.work === null) return finish({ ...base, state: "waiting", why: reachWhys.noWork, map: null, reads: null });
      const held = kept.get(from);
      if (held !== undefined && held.key === key && now() < held.until && !(await tramsCame(held.read.map))) return finish(held.read);
      let slot = running.get(from);
      if (slot === undefined || slot.key !== key) {
        const progress = { reads: 0 };
        const job: Promise<Kept> = compute(from, key, moment, (reads) => {
          progress.reads = reads;
        })
          .catch((): Kept => {
            options.log?.({ asked: "reach", work: from === "work" ? 1 : 0, failed: true, standIn });
            return { key, until: now() + failedKeptMs, read: { ...base, state: "failed", why: reachWhys.failed, map: null, reads: null } };
          })
          .then((done) => {
            kept.set(from, done);
            if (running.get(from)?.job === job) running.delete(from);
            return done;
          });
        slot = { key, job, progress };
        running.set(from, slot);
      }
      let timer: ReturnType<typeof setTimeout> | undefined;
      const late = new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), waitMs);
      });
      const done = await Promise.race([slot.job, late]);
      clearTimeout(timer);
      if (done !== null) return finish(done.read);
      return finish({ ...base, state: "working", why: reachWhys.working, map: null, reads: slot.progress.reads });
    },
  };
}
