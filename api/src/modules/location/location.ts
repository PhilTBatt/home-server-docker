import { londonNow } from "../trains/alerts.js";
import type { EventSink } from "../events/feed.js";
import { dayAfter, londonMidnight } from "../playtime/log.js";
import { decideAccuracy, emptyState, readPlaceState, readPlaces, stepPlaces, type Change, type Place, type PlacesRead, type PlaceState } from "./places.js";
import { metresBetween, readFix as readPosted, takeFixes, type Fix } from "./fix.js";
import type { LocationStore } from "./store.js";
import type { LocationSettings } from "./settings.js";
import { placesYear, type PlacesYear } from "../wrapped/year.js";

export type Visit = { place: string; from: number; to: number | null };
export type DaySummary = { points: number; metres: number; visits: Visit[] };
export type Anchor = { lat: number; lon: number; at: number };
export type Snapshot = { place: PlaceState; anchor: Anchor | null };
export type Kept = Snapshot & { starts: Record<string, Snapshot> };
export type NamedVisit = { id: string; name: string; from: string; to: string | null };
export type DayView = { day: string; points: number; metres: number; visits: NamedVisit[] };
export type LocationView = {
  at: string;
  keepDays: number;
  places: { state: PlacesRead["state"]; entry: number | null; list: Array<{ id: string; name: string; radius: number }> };
  here: { id: string; name: string; since: string | null } | null;
  lastFix: string | null;
  today: DayView;
  days: DayView[];
  trail: { days: number; oldest: string | null };
};
export type PlacesView = { at: string; here: { name: string; since: string | null } | null; lastSeen: string | null; today: Array<{ name: string; from: string; to: string | null }>; yesterday: Array<{ name: string; from: string; to: string | null }> };
export type TrailPoint = { at: number; lat: number; lon: number; acc: number; vel: number | null };
export type TakeFacts = { kept: number; ignored: number; changes: number };
export type Position = { fix: { lat: number; lon: number; at: number } | null; place: string | null; home: { lat: number; lon: number; radius: number } | null };
export type LocationFacts = { event: "taken"; kept: number; ignored: number; changes: number } | { event: "pruned"; days: number } | { event: "places"; state: "missing" | "bad" } | { event: "not saved" | "unreadable"; why: string } | { event: "damaged"; file: "state" | "days" };
export type Location = {
  load(): Promise<void>;
  take(body: unknown): Promise<TakeFacts | null>;
  view(): Promise<LocationView>;
  places(): Promise<PlacesView>;
  year(year: number): Promise<PlacesYear>;
  prune(): Promise<number>;
  kept(): Promise<{ days: number; oldest: string | null }>;
  forget(): Promise<void>;
  forgotten?(): number;
  position(): Promise<Position>;
  spots(): Promise<Place[]>;
  trail(day: string): Promise<TrailPoint[]>;
  visits(day: string): Promise<NamedVisit[]>;
  home: { arrivals: () => number; departures: () => number };
  moves(kind: Change["kind"], place: string): number;
};

export const homeId = "home";
export const freshMs = 15 * 60_000;
export const leastStep = 25;
export const fastestMetresPerSecond = 300;
export const mostDays = 3660;
export const daysShown = 14;
export const locationPruneMs = 60 * 60_000;
export const replayDays = 2;
export const keptTimeDays = 3;
export const sameChangeMs = 10 * 60_000;
export const positionAccuracy = 2_000;

function iso(at: number | null): string | null {
  return at === null ? null : new Date(at).toISOString();
}

function dayOf(at: number): string {
  return londonNow(new Date(at)).day;
}

export function trailLine(fix: Fix): string {
  return JSON.stringify({ t: new Date(fix.at).toISOString(), lat: fix.lat, lon: fix.lon, acc: fix.acc, ...(fix.alt === undefined ? {} : { alt: fix.alt }), ...(fix.vel === undefined ? {} : { vel: fix.vel }), ...(fix.bear === undefined ? {} : { bear: fix.bear }) });
}

export const mostTrailBytes = 16 * 1024 * 1024;

export function readTrail(text: string | "missing", day: string): TrailPoint[] {
  if (text === "missing" || text.length > mostTrailBytes) return [];
  const points: TrailPoint[] = [];
  for (const line of text.split("\n")) {
    if (line === "") continue;
    let value: unknown;
    try {
      value = JSON.parse(line);
    } catch {
      continue;
    }
    if (typeof value !== "object" || value === null || Array.isArray(value)) continue;
    const { t, lat, lon, acc, vel } = value as Record<string, unknown>;
    const at = typeof t === "string" ? Date.parse(t) : Number.NaN;
    if (!Number.isFinite(at) || dayOf(at) !== day) continue;
    if (typeof lat !== "number" || typeof lon !== "number" || !Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) continue;
    if (typeof acc !== "number" || !Number.isFinite(acc) || acc < 0) continue;
    points.push({ at, lat, lon, acc, vel: typeof vel === "number" && Number.isFinite(vel) && vel >= 0 ? vel : null });
  }
  return points.sort((a, b) => a.at - b.at);
}

export function oldestDay(now: number, keepDays: number): string {
  return dayAfter(dayOf(now), -(keepDays - 1));
}

function readVisits(value: unknown): Visit[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((one) => {
    if (typeof one !== "object" || one === null) return [];
    const { place, from, to } = one as Record<string, unknown>;
    if (typeof place !== "string" || !/^[a-z0-9][a-z0-9-]{0,39}$/.test(place) || !Number.isSafeInteger(from) || !(to === null || Number.isSafeInteger(to))) return [];
    return [{ place, from: from as number, to: to as number | null }];
  });
}

export function readDays(text: string | "missing"): Map<string, DaySummary> {
  const days = new Map<string, DaySummary>();
  if (text === "missing") return days;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return days;
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return days;
  for (const [day, one] of Object.entries(value as Record<string, unknown>)) {
    if (!/^\d{4}-\d\d-\d\d$/.test(day) || typeof one !== "object" || one === null) continue;
    const { points, metres, visits } = one as Record<string, unknown>;
    if (!Number.isSafeInteger(points) || !Number.isSafeInteger(metres) || (points as number) < 0 || (metres as number) < 0) continue;
    days.set(day, { points: points as number, metres: metres as number, visits: readVisits(visits) });
  }
  return days;
}

function readAnchor(anchor: unknown): Anchor | null {
  if (typeof anchor !== "object" || anchor === null) return null;
  const { lat, lon, at } = anchor as Record<string, unknown>;
  return typeof lat === "number" && typeof lon === "number" && Number.isFinite(lat) && Number.isFinite(lon) && Number.isSafeInteger(at) ? { lat, lon, at: at as number } : null;
}

function readSnapshot(value: unknown): Snapshot {
  if (typeof value !== "object" || value === null) return { place: emptyState, anchor: null };
  const { place, anchor } = value as Record<string, unknown>;
  return { place: readPlaceState(place), anchor: readAnchor(anchor) };
}

export function readKept(text: string | "missing"): Kept {
  const empty: Kept = { place: emptyState, anchor: null, starts: {} };
  if (text === "missing") return empty;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return empty;
  }
  if (typeof value !== "object" || value === null) return empty;
  const { starts } = value as Record<string, unknown>;
  const kept: Record<string, Snapshot> = {};
  if (typeof starts === "object" && starts !== null && !Array.isArray(starts)) {
    for (const [day, one] of Object.entries(starts as Record<string, unknown>)) if (/^\d{4}-\d\d-\d\d$/.test(day)) kept[day] = readSnapshot(one);
  }
  return { ...readSnapshot(value), starts: kept };
}

export function readTrailLine(line: string): Fix | null {
  let value: unknown;
  try {
    value = JSON.parse(line);
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null) return null;
  const { t, ...rest } = value as Record<string, unknown>;
  const at = typeof t === "string" ? Date.parse(t) : NaN;
  if (!Number.isFinite(at) || at % 1000 !== 0) return null;
  return readPosted({ ...rest, tst: at / 1000 });
}

export function stepMetres(anchor: Anchor | null, fix: Fix): { anchor: Anchor | null; metres: number } {
  if (fix.acc > decideAccuracy) return { anchor, metres: 0 };
  const here = { lat: fix.lat, lon: fix.lon, at: fix.at };
  if (anchor === null || fix.at <= anchor.at) return { anchor: anchor === null ? here : anchor, metres: 0 };
  const metres = metresBetween(anchor, fix);
  if (metres <= Math.max(leastStep, fix.acc)) return { anchor, metres: 0 };
  const seconds = (fix.at - anchor.at) / 1000;
  return { anchor: here, metres: metres / seconds > fastestMetresPerSecond ? 0 : metres };
}

export async function pruneTrail(store: Pick<LocationStore, "trailDays" | "remove">, keepDays: number, now: number): Promise<number> {
  const oldest = oldestDay(now, keepDays);
  const old = (await store.trailDays()).filter((day) => day < oldest);
  for (const day of old) await store.remove(day);
  return old.length;
}

function isDamaged(text: string | "missing"): boolean {
  if (text === "missing") return false;
  try {
    const value: unknown = JSON.parse(text);
    return typeof value !== "object" || value === null || Array.isArray(value);
  } catch {
    return true;
  }
}

function reasonOf(error: unknown): string {
  const code = (error as NodeJS.ErrnoException | undefined)?.code;
  return typeof code === "string" && /^[A-Z0-9_]{1,30}$/.test(code) ? code : "unknown";
}

export function createLocation(settings: LocationSettings, options: { store: LocationStore; feed?: EventSink; log?: (facts: LocationFacts) => void; now?: () => number; mode?: () => string | null }): Location {
  const { store, feed, log } = options;
  const now = options.now ?? Date.now;
  let kept: Kept = { place: emptyState, anchor: null, starts: {} };
  const timesOf = new Map<string, Set<number>>();
  let days = new Map<string, DaySummary>();
  let loaded: Promise<void> | null = null;
  let unreadable = false;
  let queue: Promise<unknown> = Promise.resolve();
  let pruned = "";
  let arrivals = 0;
  let departures = 0;
  const changesSeen = new Map<string, number>();
  let placesSeen: PlacesRead["state"] | null = null;
  let latest: Fix | null = null;
  let forgets = 0;
  let owed: string | null = null;

  const serial = <Value>(work: () => Promise<Value>): Promise<Value> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };

  const loadFile = async (name: "state" | "days"): Promise<string | "missing"> => {
    const text = await store.load(name);
    if (!isDamaged(text)) return text;
    await store.aside?.(name);
    log?.({ event: "damaged", file: name });
    return "missing";
  };

  const ensure = () => {
    loaded ??= (async () => {
      const state = await loadFile("state");
      const summaries = await loadFile("days");
      kept = readKept(state);
      days = readDays(summaries);
    })().catch((error: unknown) => {
      loaded = null;
      if (!unreadable) log?.({ event: "unreadable", why: reasonOf(error) });
      unreadable = true;
      throw error;
    });
    return loaded;
  };

  const readPlacesNow = async (): Promise<PlacesRead> => {
    const text = await store.places().catch(() => null);
    const read: PlacesRead = text === null ? { state: "bad", entry: null } : text === "missing" ? { state: "missing" } : readPlaces(text);
    if (read.state !== "ok" && read.state !== placesSeen) log?.({ event: "places", state: read.state });
    placesSeen = read.state;
    return read;
  };

  const summaryOf = (day: string): DaySummary => {
    const found = days.get(day);
    if (found !== undefined) return found;
    const made: DaySummary = { points: 0, metres: 0, visits: [] };
    days.set(day, made);
    return made;
  };

  const record = (change: Change, post: boolean) => {
    if (change.kind === "arrived") summaryOf(dayOf(change.at)).visits.push({ place: change.place, from: change.at, to: null });
    else {
      const open = [...days.values()].flatMap((summary) => summary.visits).filter((visit) => visit.place === change.place && visit.to === null);
      for (const visit of open) visit.to = Math.max(visit.from, change.at);
    }
    if (!post) return;
    const at = now();
    const fresh = at - change.at <= freshMs;
    if (fresh) changesSeen.set(`${change.kind} ${change.place}`, (changesSeen.get(`${change.kind} ${change.place}`) ?? 0) + 1);
    if (feed !== undefined && dayOf(change.at) === dayOf(at)) feed.post(change.kind === "arrived" ? "place.arrived" : "place.left", {}, new Date(change.at));
    if (change.place === homeId && fresh && settings.home) {
      const mode = options.mode?.() ?? null;
      if (change.kind === "arrived" && mode !== "guest" && mode !== "bedtime") arrivals++;
      if (change.kind === "left") departures++;
    }
  };

  const trimDays = () => {
    if (days.size <= mostDays) return;
    for (const day of [...days.keys()].sort().slice(0, days.size - mostDays)) days.delete(day);
  };

  const pruneNow = async (): Promise<number> => {
    const removed = await pruneTrail(store, settings.keepDays, now());
    pruned = dayOf(now());
    if (removed > 0) log?.({ event: "pruned", days: removed });
    return removed;
  };

  const save = async () => {
    trimDays();
    await store.save("state", JSON.stringify(kept));
    await store.save("days", JSON.stringify(Object.fromEntries([...days.entries()].sort(([a], [b]) => (a < b ? -1 : 1)))));
  };

  const seenOn = async (day: string): Promise<Set<number>> => {
    const found = timesOf.get(day);
    if (found !== undefined) return found;
    const lines = await store.read(day);
    const times = new Set(lines === "missing" ? [] : lines.flatMap((line) => readTrailLine(line)?.at ?? []));
    timesOf.set(day, times);
    if (timesOf.size > keptTimeDays) timesOf.delete([...timesOf.keys()].sort()[0]);
    return times;
  };

  const advance = (fix: Fix, places: Place[] | null, known?: Change[]): number => {
    const day = dayOf(fix.at);
    if (!Object.hasOwn(kept.starts, day)) kept.starts[day] = { place: kept.place, anchor: kept.anchor };
    const summary = summaryOf(day);
    summary.points++;
    const moved = stepMetres(kept.anchor, fix);
    summary.metres += Math.round(moved.metres);
    const gone = kept.place.at;
    if (places !== null && gone !== null && !places.some((place) => place.id === gone)) record({ kind: "left", place: gone, at: kept.place.last ?? fix.at }, false);
    const stepped = places !== null ? stepPlaces(kept.place, places, fix) : { state: { ...kept.place, last: fix.at }, changes: [] };
    kept = { ...kept, place: stepped.state, anchor: moved.anchor };
    for (const change of stepped.changes) {
      const same = known?.findIndex((old) => old.kind === change.kind && old.place === change.place && Math.abs(old.at - change.at) <= sameChangeMs) ?? -1;
      if (same >= 0) known?.splice(same, 1);
      record(change, known === undefined || same < 0);
    }
    return stepped.changes.length;
  };

  const replay = async (from: string, places: Place[] | null): Promise<number> => {
    const start = kept.starts[from];
    const waiting = start.place.candidate;
    const arrivedSince = (day: string, visit: Visit) => day >= from || (waiting !== null && visit.place === waiting.place && visit.from === waiting.from);
    const leftSince = (visit: Visit) => visit.to !== null && (dayOf(visit.to) >= from || (waiting !== null && waiting.place === null && visit.place === start.place.at && visit.to === waiting.from));
    const known: Change[] = [...days.entries()].flatMap(([day, summary]) => summary.visits.flatMap((visit) => [...(arrivedSince(day, visit) ? [{ kind: "arrived" as const, place: visit.place, at: visit.from }] : []), ...(visit.to !== null && leftSince(visit) ? [{ kind: "left" as const, place: visit.place, at: visit.to }] : [])]));
    const replayed = Object.keys(kept.starts).filter((day) => day >= from);
    const trailDays = (await store.trailDays()).filter((day) => day >= from);
    const all = [...new Set([...replayed, ...trailDays])].sort();
    const trails = new Map<string, string[] | "missing">();
    for (const day of all) trails.set(day, await store.read(day));
    if (start.place.at !== null) {
      for (const [day, summary] of days) if (day < from) for (const visit of summary.visits) if (visit.place === start.place.at && leftSince(visit)) visit.to = null;
    }
    for (const [day, summary] of days) if (day < from) summary.visits = summary.visits.filter((visit) => !arrivedSince(day, visit));
    for (const day of all) {
      days.set(day, { points: 0, metres: 0, visits: [] });
      delete kept.starts[day];
    }
    kept = { ...kept, place: start.place, anchor: start.anchor };
    let changes = 0;
    for (const lines of trails.values()) {
      const fixes = (lines === "missing" ? [] : lines.flatMap((line) => readTrailLine(line) ?? [])).sort((a, b) => a.at - b.at);
      let last = -1;
      for (const fix of fixes) {
        if (fix.at === last) continue;
        last = fix.at;
        changes += advance(fix, places, known);
      }
    }
    return changes;
  };

  const trimStarts = (at: number) => {
    const oldest = dayAfter(dayOf(at), -(replayDays - 1));
    for (const day of Object.keys(kept.starts)) if (day < oldest) delete kept.starts[day];
  };

  const named = (places: Place[], id: string) => places.find((place) => place.id === id)?.name ?? id;

  const dayView = (places: Place[], day: string): DayView => {
    const summary = days.get(day) ?? { points: 0, metres: 0, visits: [] };
    return { day, points: summary.points, metres: summary.metres, visits: summary.visits.map((visit) => ({ id: visit.place, name: named(places, visit.place), from: iso(visit.from) as string, to: iso(visit.to) })) };
  };

  return {
    async load() {
      if (!(await ensure().then(() => true, () => false))) return;
      await serial(() => pruneNow()).catch((error: unknown) => log?.({ event: "not saved", why: reasonOf(error) }));
    },
    take(body) {
      return serial(async () => {
        await ensure();
        const at = now();
        const taken = takeFixes(body, at, londonMidnight(oldestDay(at, settings.keepDays)));
        if (taken === null) return null;
        const read = await readPlacesNow();
        const places = read.state === "ok" ? read.places : [];
        const byDay = new Map<string, Fix[]>();
        const posted = new Set<number>();
        let repeated = 0;
        for (const fix of taken.fixes) {
          const day = dayOf(fix.at);
          if (posted.has(fix.at) || (await seenOn(day)).has(fix.at)) repeated++;
          else {
            posted.add(fix.at);
            byDay.set(day, [...(byDay.get(day) ?? []), fix]);
          }
        }
        const fresh: Fix[] = [];
        let failed: { error: unknown } | null = null;
        for (const [day, fixes] of byDay) {
          try {
            const seen = await seenOn(day);
            await store.append(day, fixes.map(trailLine));
            for (const fix of fixes) seen.add(fix.at);
            fresh.push(...fixes);
          } catch (error) {
            failed = { error };
            break;
          }
        }
        for (const fix of fresh) if (fix.acc <= positionAccuracy && (latest === null || fix.at > latest.at)) latest = fix;
        const lastBefore = kept.place.last;
        const late = fresh.filter((fix) => lastBefore !== null && fix.at <= lastBefore);
        const replayFrom = read.state !== "ok" ? undefined : [...late.map((fix) => dayOf(fix.at)), ...(owed === null ? [] : [owed])].filter((day) => Object.hasOwn(kept.starts, day)).sort()[0];
        let changes = 0;
        try {
          for (const fix of late) if (replayFrom === undefined || dayOf(fix.at) < replayFrom) summaryOf(dayOf(fix.at)).points++;
          if (replayFrom !== undefined) {
            owed = replayFrom;
            try {
              changes = await replay(replayFrom, places);
              owed = null;
            } catch (error) {
              if (late.length > 0) throw error;
              log?.({ event: "not saved", why: reasonOf(error) });
            }
          }
          if (owed !== null || replayFrom === undefined) {
            for (const fix of fresh.filter((one) => !late.includes(one))) changes += advance(fix, read.state === "ok" ? places : null);
          }
          trimStarts(at);
          if (fresh.length > 0 || failed === null) await save();
          if (failed !== null) throw failed.error;
        } catch (error) {
          log?.({ event: "not saved", why: reasonOf(error) });
          throw error;
        }
        if (pruned !== dayOf(at)) await pruneNow().catch((error: unknown) => log?.({ event: "not saved", why: reasonOf(error) }));
        const facts = { kept: fresh.length, ignored: taken.ignored + repeated, changes };
        if (changes > 0 || taken.ignored > 0) log?.({ event: "taken", ...facts });
        return facts;
      });
    },
    async view() {
      await ensure();
      const at = now();
      const read = await readPlacesNow();
      const places = read.state === "ok" ? read.places : [];
      const trail = await store.trailDays().catch(() => []);
      const today = dayOf(at);
      const here = kept.place.at === null ? null : { id: kept.place.at, name: named(places, kept.place.at), since: iso(kept.place.since) };
      const shownDays = [...days.keys()].filter((day) => day !== today).sort().reverse().slice(0, daysShown);
      return {
        at: new Date(at).toISOString(),
        keepDays: settings.keepDays,
        places: { state: read.state, entry: read.state === "bad" ? read.entry : null, list: places.map(({ id, name, radius }) => ({ id, name, radius })) },
        here,
        lastFix: iso(kept.place.last),
        today: dayView(places, today),
        days: shownDays.map((day) => dayView(places, day)),
        trail: { days: trail.length, oldest: trail[0] ?? null },
      };
    },
    async places() {
      await ensure();
      const at = now();
      const read = await readPlacesNow();
      const places = read.state === "ok" ? read.places : [];
      const names = (day: string) => {
        const [from, to] = [londonMidnight(day), londonMidnight(dayAfter(day, 1))];
        const visits = [...days.values()].flatMap((summary) => summary.visits).filter((visit) => visit.from < to && (visit.to === null || visit.to > from));
        return visits.sort((a, b) => a.from - b.from).map((visit) => ({ name: named(places, visit.place), from: iso(visit.from) as string, to: iso(visit.to) }));
      };
      const today = dayOf(at);
      return {
        at: new Date(at).toISOString(),
        here: kept.place.at === null ? null : { name: named(places, kept.place.at), since: iso(kept.place.since) },
        lastSeen: iso(kept.place.last),
        today: names(today),
        yesterday: names(dayAfter(today, -1)),
      };
    },
    async year(year) {
      await ensure();
      const read = await readPlacesNow();
      const places = read.state === "ok" ? read.places : [];
      return placesYear(days, (id) => named(places, id), year, now(), homeId);
    },
    prune: () => serial(() => pruneNow()),
    kept() {
      return serial(async () => {
        await ensure();
        const all = [...new Set([...(await store.trailDays()), ...days.keys()])].sort();
        return { days: all.length, oldest: all.length === 0 ? null : new Date(londonMidnight(all[0])).toISOString() };
      });
    },
    forgotten: () => forgets,
    forget() {
      forgets++;
      return serial(async () => {
        await ensure();
        for (const day of await store.trailDays()) await store.remove(day);
        days = new Map();
        timesOf.clear();
        latest = null;
        kept = { place: kept.place, anchor: null, starts: {} };
        await save();
        await store.removeAsides?.();
      });
    },
    async position() {
      await ensure();
      const read = await readPlacesNow();
      const home = read.state === "ok" ? read.places.find((place) => place.id === homeId) : undefined;
      const known = latest ?? kept.anchor;
      return { fix: known === null ? null : { lat: known.lat, lon: known.lon, at: known.at }, place: kept.place.at, home: home === undefined ? null : { lat: home.lat, lon: home.lon, radius: home.radius } };
    },
    async spots() {
      const read = await readPlacesNow();
      return read.state === "ok" ? read.places.map((place) => ({ ...place })) : [];
    },
    async trail(day) {
      if (!/^\d{4}-\d\d-\d\d$/.test(day)) return [];
      const lines = await store.read(day);
      return readTrail(lines === "missing" ? lines : lines.join("\n"), day);
    },
    async visits(day) {
      await ensure();
      const read = await readPlacesNow();
      return dayView(read.state === "ok" ? read.places : [], day).visits;
    },
    home: { arrivals: () => arrivals, departures: () => departures },
    moves: (kind, place) => changesSeen.get(`${kind} ${place}`) ?? 0,
  };
}
