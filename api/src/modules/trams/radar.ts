import { text } from "../trains/board.js";
import { goneAfterMs, rowsOf, staleMs, statusOf, unknownDestinations, updatedOf, wholeWait, mostSlots } from "./board.js";
import type { Timetable } from "./gtfs.js";
import { plainStop } from "./gtfs.js";
import { metresBetween, type LonLat, type NetworkPattern, type TramNetwork } from "./network.js";
import type { RadarFrom } from "./radar-settings.js";
import { runs, serviceDayStart, type TramTimetable } from "./timetable.js";
import { londonNow } from "../trains/alerts.js";

export type RadarDot = { pattern: number; t: number; end: number; wait: number | null };

export type RadarTram = { to: string; from: string; next: string; inMinutes: number; at: LonLat };

export type TramRadarView = { at: string; estimated: true; from: RadarFrom; fellBack: boolean; count: number; trams: RadarTram[]; stations: number; lines: number; shaped: boolean; updated: string | null; built: string; unplaced: number; stale: number; credit: string; note: string };

export type TrackPoint = [number, number, number];

export type RadarWallTram = { to: string; track: TrackPoint[] };

export type TramRadarPage = { kind: "trams"; at: string; estimated: true; from: RadarFrom; fellBack: boolean; count: number; trams: RadarWallTram[]; lines: LonLat[][]; linesKey: string; updated: string | null; credit: string; note: string };

export type RadarLog = (facts: Record<string, number | string>, line: string) => void;

export type TramRadar = { view(now?: Date): Promise<TramRadarView>; page(now?: Date): Promise<TramRadarPage>; compare(now?: Date): Promise<{ live: TramRadarView; timetable: TramRadarView }> };

export const radarCredit = "Trams: Transport for Greater Manchester's open data (timetable under the ODbL)";
export const liveNote = "Estimated: TfGM gives each stop's next trams and their waits, not where trams are, so each dot is worked out from the waits at the stops ahead of it and the timetable's minutes between stops.";
export const timetableNote = "Estimated: each dot is where TfGM's timetable says a tram should be now, not where it is.";
export const sameTramMinutes = 2;
export const sameTramMetres = 1_500;
export const scheduledAheadMinutes = 2;
export const liveAheadMinutes = 5;
export const mostRadarTrams = 120;
export const mostTrackPoints = 40;
export const mostLines = 400;

type Prepared = { pointMinutes: number[]; length: number };

const prepared = new WeakMap<NetworkPattern, Prepared>();
const drawnLines = new WeakMap<TramNetwork, { lines: LonLat[][]; key: string }>();

export function prepare(pattern: NetworkPattern): Prepared {
  const known = prepared.get(pattern);
  if (known !== undefined) return known;
  const pointMinutes = new Array<number>(pattern.path.length).fill(pattern.minutes[0]);
  for (let hop = 0; hop < pattern.stops.length - 1; hop++) {
    const from = pattern.at[hop];
    const to = pattern.at[hop + 1];
    const start = pattern.minutes[hop];
    const span = pattern.minutes[hop + 1] - start;
    let total = 0;
    for (let index = from; index < to; index++) total += metresBetween(pattern.path[index], pattern.path[index + 1]);
    let gone = 0;
    for (let index = from; index <= to; index++) {
      if (index > from) gone += metresBetween(pattern.path[index - 1], pattern.path[index]);
      pointMinutes[index] = total === 0 ? (index === to ? start + span : start) : start + (span * gone) / total;
    }
  }
  const last = pattern.at[pattern.at.length - 1];
  for (let index = last + 1; index < pattern.path.length; index++) pointMinutes[index] = pattern.minutes[pattern.minutes.length - 1];
  const made = { pointMinutes, length: pattern.minutes[pattern.minutes.length - 1] };
  prepared.set(pattern, made);
  return made;
}

function lerp(a: LonLat, b: LonLat, share: number): LonLat {
  return [a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share];
}

export function positionAt(pattern: NetworkPattern, t: number): LonLat {
  const { pointMinutes } = prepare(pattern);
  const path = pattern.path;
  if (t <= pointMinutes[0]) return path[0];
  if (t >= pointMinutes[pointMinutes.length - 1]) return path[path.length - 1];
  let low = 0;
  let high = pointMinutes.length - 1;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (pointMinutes[middle] <= t) low = middle;
    else high = middle;
  }
  const span = pointMinutes[high] - pointMinutes[low];
  return lerp(path[low], path[high], span <= 0 ? 0 : (t - pointMinutes[low]) / span);
}

function fixed(point: LonLat): LonLat {
  return [Math.round(point[0] * 1e5) / 1e5, Math.round(point[1] * 1e5) / 1e5];
}

export function trackOf(pattern: NetworkPattern, t: number, end: number): TrackPoint[] {
  const { pointMinutes } = prepare(pattern);
  const stop = Math.max(t, Math.min(end, pointMinutes[pointMinutes.length - 1]));
  const start = positionAt(pattern, t);
  const middle: TrackPoint[] = [];
  for (let index = 0; index < pointMinutes.length; index++) {
    if (pointMinutes[index] > t && pointMinutes[index] < stop) middle.push([...fixed(pattern.path[index]), Math.round((pointMinutes[index] - t) * 60)]);
  }
  const step = Math.ceil(middle.length / (mostTrackPoints - 2));
  const thinned = step <= 1 ? middle : middle.filter((_, index) => index % step === 0);
  const track: TrackPoint[] = [[...fixed(start), 0], ...thinned];
  if (stop > t) track.push([...fixed(positionAt(pattern, stop)), Math.round((stop - t) * 60)]);
  return track;
}

export function nextStopOf(pattern: NetworkPattern, t: number): number {
  const index = pattern.minutes.findIndex((minutes) => minutes > t);
  return index < 0 ? pattern.minutes.length - 1 : Math.max(1, index);
}

export function destinationKey(name: string): string {
  return plainStop(name.replace(/\s+via\s+.*$/i, "")).toLowerCase();
}

export function scheduledDots(timetable: Timetable, network: TramNetwork, now: Date, ahead = scheduledAheadMinutes): RadarDot[] {
  const { day } = londonNow(now);
  const days = [-1, 0].map((offset) => new Date(Date.parse(`${day}T12:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10));
  const starts = days.map((runDay) => ({ runDay, start: serviceDayStart(runDay) }));
  const at = now.getTime();
  const dots: RadarDot[] = [];
  network.patterns.forEach((pattern, index) => {
    const length = pattern.minutes[pattern.minutes.length - 1];
    for (const [service, first] of pattern.trips) {
      for (const { runDay, start } of starts) {
        const t = (at - (start + first * 60_000)) / 60_000;
        if (t < 0 || t > length || !runs(timetable.services[service], runDay)) continue;
        dots.push({ pattern: index, t, end: Math.min(length, t + ahead), wait: null });
      }
    }
  });
  return dots;
}

export type LiveFacts = { rows: number; predictions: number; unplaced: number; stale: number };

export function liveDots(body: unknown, network: TramNetwork, now: Date): { dots: RadarDot[]; facts: LiveFacts; updated: string | null } {
  const rows = rowsOf(body);
  const at = now.getTime();
  const byName = new Map<string, number>();
  network.stations.forEach((station, index) => {
    const key = station.name.toLowerCase();
    if (!byName.has(key)) byName.set(key, index);
  });
  const weight = network.patterns.map((pattern) => pattern.trips.length);
  const byDestination = new Map<string, number[]>();
  network.patterns.forEach((pattern, index) => {
    const key = destinationKey(pattern.to);
    byDestination.set(key, [...(byDestination.get(key) ?? []), index]);
  });
  type Guess = { pattern: number; t: number; end: number; wait: number; left: number; key: string; at: LonLat };
  const guesses: Guess[] = [];
  let unplaced = 0;
  let stale = 0;
  let newest: number | null = null;
  for (const row of rows) {
    const code = typeof row.AtcoCode === "string" ? row.AtcoCode.trim() : "";
    const named = typeof row.StationLocation === "string" ? byName.get(plainStop(row.StationLocation).toLowerCase()) : undefined;
    const station = code !== "" && Object.hasOwn(network.codes, code) ? network.codes[code] : named;
    const updated = updatedOf(row.LastUpdated, at);
    if (updated === null || at - updated > staleMs) {
      stale++;
      continue;
    }
    if (newest === null || updated > newest) newest = updated;
    for (let slot = 0; slot < mostSlots; slot++) {
      const destination = text(row[`Dest${slot}`], 60);
      const waitRead = wholeWait(row[`Wait${slot}`]);
      if (destination === null || waitRead === null || unknownDestinations.includes(destination.toLowerCase())) continue;
      if (station === undefined) {
        unplaced++;
        continue;
      }
      if (updated + waitRead * 60_000 < at - goneAfterMs) continue;
      const status = statusOf(row[`Status${slot}`]);
      const wait = status === "arrived" || status === "departing" ? 0 : Math.max(0, (updated + waitRead * 60_000 - at) / 60_000);
      const key = destinationKey(destination);
      let best: { pattern: number; index: number } | null = null;
      for (const candidate of byDestination.get(key) ?? []) {
        const index = network.patterns[candidate].stops.indexOf(station);
        if (index < 0 || network.patterns[candidate].minutes[index] < wait) continue;
        if (best === null || weight[candidate] > weight[best.pattern]) best = { pattern: candidate, index };
      }
      if (best === null) {
        unplaced++;
        continue;
      }
      const pattern = network.patterns[best.pattern];
      const t = pattern.minutes[best.index] - wait;
      if (t < 0) {
        unplaced++;
        continue;
      }
      const end = Math.min(pattern.minutes[best.index], t + liveAheadMinutes);
      guesses.push({ pattern: best.pattern, t, end, wait, left: pattern.minutes[pattern.minutes.length - 1] - t, key, at: positionAt(pattern, t) });
    }
  }
  guesses.sort((a, b) => a.wait - b.wait || a.pattern - b.pattern || a.t - b.t);
  const kept: Guess[] = [];
  for (const guess of guesses) {
    const same = kept.some((one) => one.key === guess.key && Math.abs(one.left - guess.left) < sameTramMinutes && metresBetween(one.at, guess.at) < sameTramMetres);
    if (!same) kept.push(guess);
  }
  return { dots: kept.map((one) => ({ pattern: one.pattern, t: one.t, end: one.end, wait: one.wait })), facts: { rows: rows.length, predictions: guesses.length, unplaced, stale }, updated: newest === null ? null : new Date(newest).toISOString() };
}

export function linesOf(network: TramNetwork): { lines: LonLat[][]; key: string } {
  const known = drawnLines.get(network);
  if (known !== undefined) return known;
  const seen = new Set<string>();
  const lines: LonLat[][] = [];
  for (const pattern of network.patterns) {
    for (let hop = 0; hop < pattern.stops.length - 1 && lines.length < mostLines; hop++) {
      const a = pattern.stops[hop];
      const b = pattern.stops[hop + 1];
      const key = a < b ? `${a}-${b}` : `${b}-${a}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const slice = pattern.path.slice(pattern.at[hop], pattern.at[hop + 1] + 1);
      lines.push(slice.length >= 2 ? slice : [network.stations[a].at, network.stations[b].at]);
    }
  }
  const made = { lines, key: `${network.stations.length}-${lines.length}-${lines.reduce((sum, one) => sum + one.length, 0)}` };
  drawnLines.set(network, made);
  return made;
}

export function tramsOf(network: TramNetwork, dots: RadarDot[]): RadarTram[] {
  return dots
    .map((dot) => {
      const pattern = network.patterns[dot.pattern];
      const next = nextStopOf(pattern, dot.t);
      const inMinutes = Math.max(0, Math.round(pattern.minutes[next] - dot.t));
      const at = positionAt(pattern, dot.t);
      return { to: pattern.to, from: network.stations[pattern.stops[next - 1]].name, next: network.stations[pattern.stops[next]].name, inMinutes, at: [Math.round(at[0] * 1e4) / 1e4, Math.round(at[1] * 1e4) / 1e4] as LonLat };
    })
    .sort((a, b) => a.to.localeCompare(b.to) || a.inMinutes - b.inMinutes || a.next.localeCompare(b.next))
    .slice(0, mostRadarTrams);
}

export function wallTramsOf(network: TramNetwork, dots: RadarDot[]): RadarWallTram[] {
  return dots.slice(0, mostRadarTrams).map((dot) => {
    const pattern = network.patterns[dot.pattern];
    return { to: pattern.to, track: trackOf(pattern, dot.t, dot.end) };
  });
}

export const noNetwork = "The tram network isn't in the timetable yet: the hub keeps it from the next download (a minute after it starts with TRAM_RADAR on, then weekly)";

export function createTramRadar(options: { from: RadarFrom; timetable: () => Promise<Timetable>; body?: () => Promise<unknown>; log?: RadarLog; clock?: () => number }): TramRadar {
  const clock = options.clock ?? (() => performance.now());
  const networkOf = async (): Promise<{ timetable: Timetable; network: TramNetwork }> => {
    const timetable = await options.timetable();
    if (timetable.network === undefined) throw new Error(noNetwork);
    return { timetable, network: timetable.network };
  };
  const scheduled = (timetable: Timetable, network: TramNetwork, now: Date) => ({ dots: scheduledDots(timetable, network, now), facts: { rows: 0, predictions: 0, unplaced: 0, stale: 0 }, updated: null as string | null });
  const read = async (now: Date, want: RadarFrom = options.from) => {
    const started = clock();
    const { timetable, network } = await networkOf();
    let from: RadarFrom = want;
    let fellBack = false;
    let got: ReturnType<typeof liveDots>;
    if (want === "live" && options.body !== undefined) {
      try {
        got = liveDots(await options.body(), network, now);
      } catch {
        got = scheduled(timetable, network, now);
        from = "timetable";
        fellBack = true;
      }
    } else {
      got = scheduled(timetable, network, now);
      from = "timetable";
    }
    options.log?.({ step: "radar", from, fellBack: fellBack ? 1 : 0, rows: got.facts.rows, predictions: got.facts.predictions, trams: got.dots.length, unplaced: got.facts.unplaced, stale: got.facts.stale, ms: Math.round(clock() - started) }, "tram radar worked out");
    return { timetable, network, from, fellBack, ...got };
  };
  const viewOf = (made: Awaited<ReturnType<typeof read>>, now: Date): TramRadarView => {
    const trams = tramsOf(made.network, made.dots);
    return { at: now.toISOString(), estimated: true, from: made.from, fellBack: made.fellBack, count: made.dots.length, trams, stations: made.network.stations.length, lines: linesOf(made.network).lines.length, shaped: made.network.patterns.some((one) => one.shaped), updated: made.updated, built: made.timetable.built, unplaced: made.facts.unplaced, stale: made.facts.stale, credit: radarCredit, note: made.from === "live" ? liveNote : timetableNote };
  };
  return {
    async view(now = new Date()) {
      return viewOf(await read(now), now);
    },
    async page(now = new Date()) {
      const made = await read(now);
      const { lines, key } = linesOf(made.network);
      return { kind: "trams", at: now.toISOString(), estimated: true, from: made.from, fellBack: made.fellBack, count: made.dots.length, trams: wallTramsOf(made.network, made.dots), lines, linesKey: key, updated: made.updated, credit: radarCredit, note: made.from === "live" ? liveNote : timetableNote };
    },
    async compare(now = new Date()) {
      const [live, timetable] = await Promise.all([read(now, "live"), read(now, "timetable")]);
      return { live: viewOf(live, now), timetable: viewOf(timetable, now) };
    },
  };
}

export function radarFor(settings: { from: RadarFrom } | undefined, timetable: TramTimetable | undefined, body: (() => Promise<unknown>) | undefined, log: RadarLog, given?: TramRadar): TramRadar | undefined {
  if (settings === undefined) return undefined;
  if (given !== undefined) return given;
  if (timetable?.timetable === undefined) return undefined;
  return createTramRadar({ from: settings.from, timetable: () => (timetable.timetable as () => Promise<Timetable>)(), body, log });
}
