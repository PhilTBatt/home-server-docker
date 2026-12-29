import type { Calendar, CalendarDay, CalendarEvent, EventGuests } from "../google/calendar.js";
import { clockIn } from "../google/day-facts.js";
import { londonDay } from "../google/calendar.js";
import type { PastWay } from "../daymap/way.js";
import { homeId, type Location } from "../location/location.js";
import type { Place } from "../location/places.js";
import { dayAfter } from "../playtime/log.js";

export type Walk = { minutes: number; about: boolean; metres: number; last: { day: string; shape: [number, number][] } | null };
export type Outing = { title: string; date: string; at: string; startMs: number; until: string | null; leaveAt: string; leaveMs: number; walk: Walk; backBy: string | null; place: string; football: boolean; guests: EventGuests | null };
export type TrainLeave = { due: string; leaveAt: string };
export type LeaveNow<Train extends TrainLeave> = { kind: "outing"; outing: Outing; minutes: number } | { kind: "train"; train: Train; minutes: number };
export type Outings = {
  forEvent(event: CalendarEvent): Promise<Outing | null>;
  forDay(day: string): Promise<Outing[]>;
  next(now: Date): Promise<Outing | null>;
  leaveNow<Train extends TrainLeave = never>(now: Date, train?: Train | null): Promise<LeaveNow<Train> | null>;
};
export type OutingsOptions = {
  calendar: Pick<Calendar, "read">;
  location: Pick<Location, "spots" | "visits" | "position" | "forgotten">;
  way: (from: Place, to: Place, left: number, arrived: number) => Promise<PastWay | null>;
  mode?: () => string | null;
  now?: () => Date;
  log?: (facts: Record<string, number | string>) => void;
};

export const ringMinutes = 20;
export const walksCounted = 5;
export const leastWalks = 2;
export const longestGapMinutes = 90;
export const longestWalkMinutes = 60;
export const daysLookedBack = 90;
const minuteMs = 60_000;
const walkMetresAMinute = 80;
const streetsOverStraight = 1.3;

function walkMinutes(from: Place, to: Place): number {
  const across = (to.lon - from.lon) * Math.cos((((from.lat + to.lat) / 2) * Math.PI) / 180) * 111_320;
  const up = (to.lat - from.lat) * 110_540;
  return (Math.hypot(across, up) * streetsOverStraight) / walkMetresAMinute;
}

export function plainWords(text: string): string {
  return ` ${text.normalize("NFKD").toLowerCase().replace(/\p{M}/gu, "").replace(/['\u2019]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;
}

export function placeOf(event: Pick<CalendarEvent, "title" | "location">, places: readonly Place[]): Place | null {
  let best: { place: Place; score: number } | null = null;
  for (const place of places) {
    if (place.id === homeId) continue;
    for (const [text, weight] of [[event.location, 1_000], [event.title, 0]] as const) {
      if (text === null) continue;
      const said = plainWords(text);
      for (const word of [place.name, ...(place.words ?? [])]) {
        const wanted = plainWords(word);
        if (wanted.trim() === "" || !said.includes(wanted)) continue;
        if (best === null || weight + wanted.length > best.score) best = { place, score: weight + wanted.length };
      }
    }
  }
  return best?.place ?? null;
}

export function isFootball(title: string | null): boolean {
  return title !== null && / (foot(y|ball)|(5|five) a side|futsal) /.test(plainWords(title));
}

export function middle(values: readonly number[]): number {
  const sorted = [...values].sort((one, two) => one - two);
  const half = Math.floor(sorted.length / 2);
  return Math.round(sorted.length % 2 === 1 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2);
}

export type Stay = { id: string; from: number; to: number | null };

export function tripsTo(stays: readonly Stay[], place: string): { left: number; arrived: number }[] {
  const sorted = [...stays].sort((one, two) => one.from - two.from);
  return sorted.flatMap((stay, index) => {
    const before = sorted[index - 1];
    if (stay.id !== place || before === undefined || before.id !== homeId || before.to === null) return [];
    const gap = stay.from - before.to;
    return gap > 0 && gap < longestGapMinutes * minuteMs ? [{ left: before.to, arrived: stay.from }] : [];
  }).reverse();
}

export function straightWalk(home: Place, place: Place): Walk {
  const minutes = Math.max(1, Math.round(walkMinutes(home, place)));
  return { minutes, about: true, metres: Math.round(minutes * walkMetresAMinute), last: null };
}

export function createOutings(options: OutingsOptions): Outings {
  const now = options.now ?? (() => new Date());
  let stays: { key: string; read: Promise<Stay[]> } | null = null;
  const walks = new Map<string, Promise<Walk | null>>();
  let walksKey = "";

  const stampNow = () => `${londonDay(now())} ${options.location.forgotten?.() ?? 0}`;

  const staysRead = (key: string): Promise<Stay[]> => {
    if (stays !== null && stays.key === key) return stays.read;
    const today = londonDay(now());
    const read = (async () => {
      const found: Stay[] = [];
      for (let back = daysLookedBack; back >= 0; back -= 1) {
        for (const visit of await options.location.visits(dayAfter(today, -back))) found.push({ id: visit.id, from: Date.parse(visit.from), to: visit.to === null ? null : Date.parse(visit.to) });
      }
      return found;
    })();
    stays = { key, read };
    read.catch(() => {
      if (stays?.read === read) stays = null;
    });
    return read;
  };

  const learn = async (home: Place, place: Place, key: string): Promise<Walk | null> => {
    const trips = tripsTo(await staysRead(key), place.id);
    const found: { left: number; way: PastWay }[] = [];
    let rides = 0;
    for (const trip of trips) {
      if (found.length >= walksCounted || rides >= walksCounted) break;
      const way = await options.way(home, place, trip.left, trip.arrived);
      if (way === null) continue;
      if (way.walked) found.push({ left: trip.left, way });
      else rides += 1;
    }
    options.log?.({ walks: found.length, rides });
    const latest = found[0];
    const last = latest === undefined ? null : { day: londonDay(new Date(latest.left)), shape: latest.way.shape };
    if (found.length >= leastWalks) return { minutes: Math.max(1, middle(found.map((one) => one.way.minutes))), about: false, metres: latest.way.metres, last };
    if (rides > found.length) return null;
    const guess = straightWalk(home, place);
    if (guess.minutes > longestWalkMinutes) return null;
    return { ...guess, ...(latest === undefined ? {} : { metres: latest.way.metres }), last };
  };

  const walkTo = async (home: Place, place: Place): Promise<Walk | null> => {
    const stamp = stampNow();
    if (stamp !== walksKey) {
      walks.clear();
      walksKey = stamp;
    }
    const key = `${place.id} ${place.lat} ${place.lon} ${home.lat} ${home.lon}`;
    const kept = walks.get(key);
    if (kept !== undefined) return kept;
    const read = learn(home, place, stamp);
    walks.set(key, read);
    read.catch(() => walks.delete(key));
    return read;
  };

  const guests = () => options.mode?.() === "guest";

  const outingOf = async (event: CalendarEvent, places: readonly Place[]): Promise<Outing | null> => {
    if (event.allDay || event.title === null) return null;
    const home = places.find((place) => place.id === homeId);
    const place = placeOf(event, places);
    if (home === undefined || place === null) return null;
    const walk = await walkTo(home, place);
    if (walk === null) return null;
    const startMs = Date.parse(event.start);
    const endMs = Date.parse(event.end);
    const leaveMs = startMs - walk.minutes * minuteMs;
    const clockAt = (ms: number) => clockIn(new Date(ms).toISOString());
    return { title: event.title, date: londonDay(new Date(startMs)), at: clockAt(startMs), startMs, until: endMs > startMs ? clockAt(endMs) : null, leaveAt: clockAt(leaveMs), leaveMs, walk, backBy: endMs > startMs ? clockAt(endMs + walk.minutes * minuteMs) : null, place: place.name, football: isFootball(event.title), guests: event.guests ?? null };
  };

  const dayOf = async (day: string): Promise<CalendarDay | null> => {
    const read = await options.calendar.read();
    return read.source.state === "ok" ? (read.days.find((one) => one.date === day) ?? null) : null;
  };

  const forDay = async (day: string): Promise<Outing[]> => {
    if (guests()) return [];
    const found = await dayOf(day);
    if (found === null) return [];
    const places = await options.location.spots();
    const outings: Outing[] = [];
    for (const event of found.events) {
      const outing = londonDay(new Date(event.start)) === day ? await outingOf(event, places) : null;
      if (outing !== null) outings.push(outing);
    }
    return outings.sort((one, two) => one.leaveMs - two.leaveMs);
  };

  const next = async (at: Date): Promise<Outing | null> => {
    const mode = options.mode?.() ?? null;
    if (mode === "guest" || mode === "bedtime") return null;
    if ((await options.location.position().catch(() => null))?.place !== homeId) return null;
    const today = londonDay(at);
    const coming = [...(await forDay(today)), ...(await forDay(dayAfter(today, 1)))].filter((one) => one.startMs > at.getTime());
    return coming.reduce<Outing | null>((best, one) => (best === null || one.leaveMs < best.leaveMs ? one : best), null);
  };

  return {
    forEvent: async (event) => (guests() ? null : outingOf(event, await options.location.spots())),
    forDay,
    next,
    async leaveNow<Train extends TrainLeave>(at: Date, train: Train | null = null): Promise<LeaveNow<Train> | null> {
      const mode = options.mode?.() ?? null;
      if (mode === "guest" || mode === "bedtime") return null;
      const left = (ms: number) => Math.ceil((ms - at.getTime()) / minuteMs);
      const trainMs = train === null ? NaN : Date.parse(train.due);
      const wanted = train !== null && trainMs > at.getTime() && trainMs - at.getTime() <= ringMinutes * minuteMs ? { kind: "train" as const, train, minutes: left(trainMs) } : null;
      const outing = await next(at).catch(() => null);
      if (outing === null || at.getTime() < outing.leaveMs - ringMinutes * minuteMs) return wanted;
      if (wanted !== null && trainMs <= outing.leaveMs) return wanted;
      return { kind: "outing", outing, minutes: left(outing.leaveMs) };
    },
  };
}
