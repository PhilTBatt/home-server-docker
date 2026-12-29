import { clockMinutes, lateMinutes } from "../trains/alerts.js";
import type { Board } from "../trains/board.js";
import type { JourneyBoards } from "../trains/journeys.js";
import { pickUsual } from "../trains/leave.js";

export const commuteWays = ["morning", "evening"] as const;
export type CommuteWay = (typeof commuteWays)[number];
export const takenBys = ["tap", "usual"] as const;
export type TakenBy = (typeof takenBys)[number];

export type SeenTrain = { leaves: string; expected: string; cancelled: boolean; arrives: string | null; arrivesExpected: string | null; platform: string | null };
export type SeenConnection = { leaves: string; expected: string; cancelled: boolean; arrives: string; arrivesExpected: string };
export type Sighting = { trains: SeenTrain[]; connections: SeenConnection[] | null };
export type WaySettings = { way: CommuteWay; start: number; end: number; from: number; until: number; walk: number | null; planned: string | null; walkTo: number };
export type Tapped = { minutes: number; leaves: string | null };

export type TrainDay = { due: string; late: number | null; cancelled: boolean };
export type ChangeDay = { planned: string | null; caught: string | null; made: boolean | null; late: number | null };
export type CommuteJourney = { day: string; way: CommuteWay; planned: string | null; taken: string | null; by: TakenBy | null; late: number | null; cancelled: boolean; change: ChangeDay | null; lost: number | null; platform: string | null; ride: number | null; tram: null; trains: TrainDay[] };
export type WaySeen = { trains: Map<string, SeenTrain>; connections: Map<string, SeenConnection> | null; tap: Tapped | null };

export const lateFrom = lateMinutes;
export const mostTrainsADay = 12;
export const mostMinutesLate = 600;

export function platformOf(value: unknown): string | null {
  return typeof value === "string" && /^[A-Za-z0-9]{1,4}$/.test(value) && value.toLowerCase() !== "bus" ? value : null;
}

export function sightingOfBoard(board: Board): Sighting {
  return { trains: board.departures.map((one) => ({ leaves: one.due, expected: one.expected, cancelled: one.cancelled, arrives: null, arrivesExpected: null, platform: platformOf(one.platform) })), connections: null };
}

export function sightingOfJourneys(boards: JourneyBoards): Sighting {
  return {
    trains: boards.arrivals.legs.map((leg) => ({ leaves: leg.leaves, expected: leg.expected, cancelled: leg.cancelled, arrives: leg.arrives, arrivesExpected: leg.arrivesExpected, platform: null })),
    connections: boards.departures.legs.map((leg) => ({ leaves: leg.leaves, expected: leg.expected, cancelled: leg.cancelled, arrives: leg.arrives, arrivesExpected: leg.arrivesExpected })),
  };
}

export function after(base: string, value: string): number | null {
  const from = clockMinutes(base);
  const at = clockMinutes(value);
  if (from === null || at === null) return null;
  const gap = at - from;
  return gap <= -720 ? gap + 1440 : gap > 720 ? gap - 1440 : gap;
}

export function shownAfter(base: string, scheduled: string, shown: string): number | null {
  if (/^on ?time$/i.test(shown.trim())) return after(base, scheduled);
  return /^\d\d:\d\d$/.test(shown) ? after(base, shown) : null;
}

export function lateOf(scheduled: string, shown: string): number | null {
  const gap = shownAfter(scheduled, scheduled, shown);
  return gap === null ? null : Math.min(Math.max(gap, 0), mostMinutesLate);
}

export function inWay(leaves: string, settings: Pick<WaySettings, "start" | "end">): boolean {
  const at = clockMinutes(leaves);
  return at !== null && at >= settings.start && at <= settings.end;
}

export function freshSeen(settings: Pick<WaySettings, "walk">): WaySeen {
  return { trains: new Map(), connections: settings.walk === null ? null : new Map(), tap: null };
}

export function noteSighting(seen: WaySeen, sighting: Sighting, settings: Pick<WaySettings, "start" | "end">): void {
  for (const train of sighting.trains) if (inWay(train.leaves, settings) && clockMinutes(train.leaves) !== null) seen.trains.set(train.leaves, { ...train, platform: train.platform ?? seen.trains.get(train.leaves)?.platform ?? null });
  if (seen.connections !== null && sighting.connections !== null) for (const leg of sighting.connections) if (clockMinutes(leg.leaves) !== null && clockMinutes(leg.arrives) !== null) seen.connections.set(leg.leaves, { ...leg });
}

export function trainLate(train: SeenTrain): number | null {
  if (train.cancelled) return null;
  if (train.arrives !== null && train.arrivesExpected !== null) {
    const atChange = lateOf(train.arrives, train.arrivesExpected);
    if (atChange !== null) return atChange;
  }
  return lateOf(train.leaves, train.expected);
}

export function rideOf(train: SeenTrain, caught: SeenConnection | null): number | null {
  if (caught === null || train.cancelled) return null;
  const left = shownAfter(train.leaves, train.leaves, train.expected);
  const there = shownAfter(train.leaves, caught.arrives, caught.arrivesExpected);
  return left === null || there === null || there <= left ? null : there - left;
}

function leavingAfter(base: string, train: SeenTrain): number | null {
  return shownAfter(base, train.leaves, train.expected) ?? after(base, train.leaves);
}

export function pickTaken(trains: SeenTrain[], settings: Pick<WaySettings, "planned" | "walkTo">, tap: Tapped | null): { train: SeenTrain; by: TakenBy } | null {
  const sorted = [...trains].sort((a, b) => (clockMinutes(a.leaves) ?? 0) - (clockMinutes(b.leaves) ?? 0));
  if (tap !== null) {
    if (tap.leaves !== null) {
      const named = sorted.find((train) => train.leaves === tap.leaves);
      if (named !== undefined) return { train: named, by: "tap" };
    }
    const base = sorted[0]?.leaves;
    if (base === undefined) return null;
    const since = tap.minutes - (clockMinutes(base) ?? 0) + settings.walkTo;
    const reachable = sorted.filter((train) => !train.cancelled && (leavingAfter(base, train) ?? -Infinity) >= since);
    return reachable[0] === undefined ? null : { train: reachable[0], by: "tap" };
  }
  if (settings.planned === null) return null;
  const usual = pickUsual(sorted, settings.planned, (train) => train.leaves, (train) => train.cancelled);
  return usual === null ? null : { train: usual, by: "usual" };
}

export function timetabledLink(train: SeenTrain, connections: SeenConnection[], walk: number): SeenConnection | null {
  if (train.arrives === null) return null;
  const into = train.arrives;
  return connections
    .map((leg) => ({ leg, leaving: after(into, leg.leaves), arriving: after(into, leg.arrives) }))
    .filter((one): one is { leg: SeenConnection; leaving: number; arriving: number } => one.leaving !== null && one.arriving !== null && one.leaving >= walk)
    .sort((a, b) => a.arriving - b.arriving || a.leaving - b.leaving)[0]?.leg ?? null;
}

export function caughtLink(train: SeenTrain, connections: SeenConnection[], walk: number): SeenConnection | null {
  if (train.cancelled || train.arrives === null || train.arrivesExpected === null) return null;
  const into = train.arrives;
  const reach = shownAfter(into, train.arrives, train.arrivesExpected);
  if (reach === null) return null;
  return connections
    .filter((leg) => !leg.cancelled)
    .map((leg) => {
      const due = after(into, leg.leaves);
      const leaving = shownAfter(into, leg.leaves, leg.expected) ?? due;
      const dueIn = after(into, leg.arrives);
      const arriving = shownAfter(into, leg.arrives, leg.arrivesExpected) ?? (dueIn === null || due === null || leaving === null ? null : dueIn + Math.max(0, leaving - due));
      return { leg, leaving, arriving };
    })
    .filter((one): one is { leg: SeenConnection; leaving: number; arriving: number } => one.leaving !== null && one.arriving !== null && one.leaving - reach >= walk)
    .sort((a, b) => a.arriving - b.arriving || a.leaving - b.leaving)[0]?.leg ?? null;
}

export function journeyOf(day: string, seen: WaySeen, settings: WaySettings): CommuteJourney | null {
  const trains = [...seen.trains.values()].sort((a, b) => (clockMinutes(a.leaves) ?? 0) - (clockMinutes(b.leaves) ?? 0));
  if (trains.length === 0) return null;
  const days: TrainDay[] = trains.slice(0, mostTrainsADay).map((train) => ({ due: train.leaves, late: trainLate(train), cancelled: train.cancelled }));
  const plannedTrain = settings.planned === null ? null : (trains.find((train) => train.leaves === settings.planned) ?? null);
  const picked = pickTaken(trains, settings, seen.tap);
  const taken = picked?.train ?? null;
  const cancelled = plannedTrain?.cancelled === true;
  const late = taken === null ? null : trainLate(taken);
  let change: ChangeDay | null = null;
  let ride: number | null = null;
  let lost: number | null = taken === null ? null : lateOf(taken.leaves, taken.expected);
  if (seen.connections !== null && settings.walk !== null) {
    const connections = [...seen.connections.values()];
    const link = taken === null ? null : timetabledLink(taken, connections, settings.walk);
    const caught = taken === null ? null : caughtLink(taken, connections, settings.walk);
    const caughtLate = caught === null ? null : lateOf(caught.arrives, caught.arrivesExpected);
    const reached = taken !== null && !taken.cancelled && taken.arrives !== null && taken.arrivesExpected !== null && shownAfter(taken.arrives, taken.arrives, taken.arrivesExpected) !== null;
    const sooner = taken !== null && link !== null && caught !== null && (after(link.leaves, caught.leaves) ?? 0) < 0 && caughtLink(taken, [link], settings.walk) !== null;
    const made = link === null || !reached ? null : caught !== null && (caught.leaves === link.leaves || sooner);
    ride = taken === null ? null : rideOf(taken, caught);
    change = { planned: link?.leaves ?? null, caught: caught?.leaves ?? null, made, late: caughtLate };
    lost = null;
    if (link !== null && caught !== null) {
      const plannedIn = after(link.arrives, link.arrives);
      const caughtIn = shownAfter(link.arrives, caught.arrives, caught.arrivesExpected) ?? after(link.arrives, caught.arrives);
      if (plannedIn !== null && caughtIn !== null) lost = Math.min(Math.max(caughtIn - plannedIn, 0), mostMinutesLate);
    }
  }
  return { day, way: settings.way, planned: settings.planned, taken: taken?.leaves ?? null, by: picked?.by ?? null, late, cancelled, change, lost, platform: taken?.platform ?? null, ride, tram: null, trains: days };
}

export function isLate(minutes: number | null): boolean {
  return minutes !== null && minutes >= lateFrom;
}
