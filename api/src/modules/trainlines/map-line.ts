import { reserved, RttError, type RttClient } from "../rtt/client.js";
import { londonClockOf, londonDayOf } from "../rtt/clock.js";
import type { RunView, TrainExplorer } from "../trainexplorer/explorer.js";
import { mostWhy } from "../trainexplorer/page.js";
import { failure } from "../trainexplorer/routes.js";
import { calls, type RunAsk, type WhereKind } from "../trainexplorer/run.js";
import type { TrainDot, TrainWatch } from "../watchers/train.js";
import type { WatcherView } from "../watchers/watchers.js";
import { canRead } from "./diagram.js";
import { createKeptPage, type KeptPage } from "../rtt/kept-page.js";
import { pageRereadMs } from "../trainexplorer/page.js";
import type { LinePlaces, PlacesRead } from "./places.js";

export const mostMapTrains = 4;
export const mostRouteReads = 2;
export const mostKeptRoutes = 20;
export const mostRouteStops = 80;
export const mostLooks = 4;
export const missedAgainMs = 20_000;
export const watchTones = ["mint", "blue", "warm"] as const;
export const shownTone = "accent";
export const placeDecimals = 4;

export type LngLat = [number, number];
export type RoutePoint = { code: string | null; name: string };
export type MapDot = { at: LngLat; kind: WhereKind; reported: boolean; asOf: string };
export type MapTrain = { source: "shown" | "watch"; label: string; tone: string; path: LngLat[][]; gaps: LngLat[][]; stops: { at: LngLat; name: string; end: boolean }[]; dot: MapDot | null; known: number; total: number };
export type TrainMapPage = { kind: "trainmap"; state: "none" | "ok" | "failed"; why: string | null; standIn: boolean; at: number; trains: MapTrain[]; places: number; credit: string };
export type TrainMapSummary = { at: string; state: TrainMapPage["state"]; why: string | null; standIn: boolean; trains: { source: MapTrain["source"]; label: string; stops: number; placed: number; dot: "placed" | "not placed" | "not known"; asOf: string | null }[]; places: number; note: string; credit: string };
export type MapFacts = Record<string, number | string | boolean>;
export type TrainMap = { page(guest: boolean): Promise<TrainMapPage>; summary(guest: boolean): Promise<TrainMapSummary>; look(ask: RunAsk | null, guest: boolean): Promise<TrainMapPage> };
export type MapOptions = { now?: () => number; watched?: () => WatcherView[]; log?: (facts: MapFacts) => void };

export const mapNote = "Lines join each train's stops in order; the dot is where the train is by the railway's reports, or by the timetable where there are none. Stops whose place the hub doesn't keep are left out, and the line then jumps straight past them.";

function rounded(value: number): number {
  return Number(value.toFixed(placeDecimals));
}

export function placeOf(places: LinePlaces, point: RoutePoint): LngLat | null {
  if (point.code === null) return null;
  const found = places.positionOf(point.code);
  return found === null ? null : [rounded(found.lon), rounded(found.lat)];
}

export function routeLines(places: LinePlaces, route: readonly RoutePoint[]): { path: LngLat[][]; gaps: LngLat[][]; known: number } {
  const path: LngLat[][] = [];
  const gaps: LngLat[][] = [];
  let run: LngLat[] = [];
  let last: LngLat | null = null;
  let skipped = false;
  let known = 0;
  for (const point of route) {
    const at = placeOf(places, point);
    if (at === null) {
      if (last !== null) skipped = true;
      continue;
    }
    known += 1;
    if (last !== null && skipped) {
      if (run.length > 1) path.push(run);
      gaps.push([last, at]);
      run = [at];
    } else run.push(at);
    last = at;
    skipped = false;
  }
  if (run.length > 1) path.push(run);
  return { path, gaps, known };
}

export function dotOf(places: LinePlaces, route: readonly RoutePoint[], dot: { kind: WhereKind; stop: number | null; next: number | null; fraction: number; reported: boolean }, asOf: number): MapDot | null {
  if (dot.kind === "unknown" || dot.stop === null) return null;
  const here = route[dot.stop] === undefined ? null : placeOf(places, route[dot.stop]);
  if (here === null) return null;
  const made = (at: LngLat): MapDot => ({ at, kind: dot.kind, reported: dot.reported, asOf: londonClockOf(asOf) });
  if (dot.kind !== "between") return made(here);
  const there = dot.next === null || route[dot.next] === undefined ? null : placeOf(places, route[dot.next]);
  if (there === null) return null;
  const part = Math.min(Math.max(dot.fraction, 0), 1);
  return made([rounded(here[0] + (there[0] - here[0]) * part), rounded(here[1] + (there[1] - here[1]) * part)]);
}

export function trainOnMap(places: LinePlaces, source: MapTrain["source"], label: string, tone: string, route: readonly RoutePoint[], ends: readonly number[], dot: MapDot | null): MapTrain {
  const kept = route.slice(0, mostRouteStops);
  const lines = routeLines(places, kept);
  const stops = kept.flatMap((point, i) => {
    const at = placeOf(places, point);
    return at === null ? [] : [{ at, name: point.name, end: ends.includes(i) }];
  });
  return { source, label, tone, path: lines.path, gaps: lines.gaps, stops, dot, known: lines.known, total: kept.length };
}

function watchDot(route: readonly RoutePoint[], dot: TrainDot): { kind: WhereKind; stop: number | null; next: number | null; fraction: number; reported: boolean } {
  const indexOf = (code: string | null, from: number) => (code === null ? -1 : route.findIndex((point, i) => i >= from && point.code === code));
  const stop = indexOf(dot.stop, 0);
  const next = stop < 0 ? -1 : indexOf(dot.next, stop + 1);
  return { kind: dot.kind, stop: stop < 0 ? null : stop, next: next < 0 ? null : next, fraction: dot.fraction, reported: dot.reported };
}

export function guessedRoute(watch: Pick<TrainWatch, "fromCode" | "from" | "stopCode" | "stop">, dot: TrainDot | null): RoutePoint[] {
  const points: RoutePoint[] = [{ code: watch.fromCode, name: watch.from }];
  for (const code of [dot?.stop ?? null, dot?.next ?? null]) if (code !== null && !points.some((one) => one.code === code)) points.push({ code, name: code });
  if (!points.some((one) => one.code === watch.stopCode)) points.push({ code: watch.stopCode, name: watch.stop });
  return points;
}

export const heldBack = "The hub is keeping its last Realtime Trains reads for now, so it can't fetch this train. Try again in a few minutes.";

function whyNot(error: unknown): string {
  const words = failure(error).body.error;
  return (typeof words === "string" ? words : "Couldn't get the train").slice(0, mostWhy);
}

function runOnMap(places: LinePlaces, view: RunView, at: number): MapTrain {
  const route = view.stops.map((stop) => ({ code: stop.code, name: stop.name }));
  const ends = view.stops.flatMap((stop, i) => (stop.asked !== null || (i === view.stops.length - 1 && !view.stops.some((one) => one.asked === "to")) ? [i] : []));
  return trainOnMap(places, "shown", `${view.train.departs}${view.train.bus === true ? " bus" : ""} from ${view.train.from}${view.train.cancelled ? ", cancelled" : ""}`, shownTone, route, ends, dotOf(places, route, view.where, at));
}

function isTrainWatch(view: WatcherView): view is WatcherView & TrainWatch {
  return view.kind === "train-due";
}

export function emptyMap(standIn: boolean, at: number, credit: string, why: string | null = null, places = 0): TrainMapPage {
  return { kind: "trainmap", state: why === null ? "none" : "failed", why: why === null ? null : why.slice(0, mostWhy), standIn, at, trains: [], places, credit };
}

export function summaryOf(page: TrainMapPage): TrainMapSummary {
  return {
    at: new Date(page.at).toISOString(),
    state: page.state,
    why: page.why,
    standIn: page.standIn,
    trains: page.trains.map((one) => ({ source: one.source, label: one.label, stops: one.total, placed: one.known, dot: one.dot !== null ? "placed" : "not placed", asOf: one.dot?.asOf ?? null })),
    places: page.places,
    note: mapNote,
    credit: page.credit,
  };
}

export function createTrainMap(explorer: TrainExplorer, places: PlacesRead, options: MapOptions = {}): TrainMap {
  const now = options.now ?? Date.now;
  const client: RttClient = explorer.client;
  const routes = new Map<string, { day: string; route: RoutePoint[] }>();
  let lastShown: { ask: string; train: MapTrain } | null = null;

  const watchedNow = () => (options.watched?.() ?? []).filter(isTrainWatch);

  const routeOf = async (watch: TrainWatch, budget: { left: number }): Promise<RoutePoint[] | null> => {
    const key = `${watch.identity}|${watch.date}`;
    const today = londonDayOf(now());
    const held = routes.get(key);
    if (held !== undefined && held.day === today) return held.route;
    if (budget.left <= 0 || !canRead(client)) return null;
    budget.left -= 1;
    try {
      const service = await client.service(watch.identity, watch.date);
      const route = service.calls.filter(calls).map((call) => ({ code: call.place.code, name: call.place.name }));
      if (routes.size >= mostKeptRoutes) routes.clear();
      routes.set(key, { day: today, route });
      return route;
    } catch {
      return null;
    }
  };

  const watchedOnMap = async (known: LinePlaces, guest: boolean, most: number, budget: { left: number }, but: RunView | null = null): Promise<MapTrain[]> => {
    if (guest) return [];
    const same = (watch: TrainWatch) => but !== null && watch.at === but.train.departs && watch.fromCode === but.train.fromCode && watch.day === but.day;
    const trains: MapTrain[] = [];
    for (const [i, watch] of watchedNow().filter((one) => !same(one)).slice(0, most).entries()) {
      const reading = watch.now?.dot ?? null;
      const route = (await routeOf(watch, budget)) ?? guessedRoute(watch, reading);
      const from = route.findIndex((point) => point.code === watch.fromCode);
      const stop = route.findIndex((point, k) => k >= Math.max(0, from) && point.code === watch.stopCode);
      const dot = reading === null ? null : dotOf(known, route, watchDot(route, reading), Date.parse(reading.at));
      const ends = [...new Set([from, stop].filter((one) => one >= 0))];
      trains.push(trainOnMap(known, "watch", `${watch.at} from ${watch.from}${watch.now?.state === "cancelled" ? ", cancelled" : ""}`, watchTones[i % watchTones.length], route, ends, dot));
    }
    return trains;
  };

  const build = async (guest: boolean): Promise<{ page: TrainMapPage; read: number }> => {
    const at = now();
    const known = await places();
    const credit = [client.credit, ...known.credits].join(". ");
    const trains: MapTrain[] = [];
    let why: string | null = null;
    const ask = explorer.shown();
    if (ask !== null) {
      try {
        lastShown = { ask: JSON.stringify(ask), train: runOnMap(known, await explorer.run(ask, guest), at) };
        trains.push(lastShown.train);
      } catch (error) {
        why = whyNot(error);
        if (lastShown?.ask === JSON.stringify(ask)) trains.push(lastShown.train);
      }
    }
    const budget = { left: mostRouteReads };
    trains.push(...(await watchedOnMap(known, guest, mostMapTrains - trains.length, budget)));
    const page: TrainMapPage = trains.length === 0 ? emptyMap(client.standIn, at, credit, why, known.kept) : { kind: "trainmap", state: "ok", why, standIn: client.standIn, at, trains, places: known.kept, credit };
    return { page, read: mostRouteReads - budget.left };
  };

  const watchedKeys = (guest: boolean) => (guest ? [] : watchedNow().map((one) => `${one.identity}|${one.date}`));

  type Look = { kept: KeptPage<TrainMapPage>; why: string | null };
  const looks = new Map<string, Look>();
  const lookFor = (key: string): Look => {
    const held = looks.get(key) ?? { kept: createKeptPage<TrainMapPage>((page) => (page.why === null ? pageRereadMs : missedAgainMs), now), why: null };
    looks.delete(key);
    looks.set(key, held);
    if (looks.size > mostLooks) looks.delete(looks.keys().next().value as string);
    return held;
  };

  const lookAgain = async (ask: RunAsk | null, guest: boolean): Promise<TrainMapPage> => {
    const at = now();
    const known = await places();
    const credit = [client.credit, ...known.credits].join(". ");
    const trains: MapTrain[] = [];
    let why: string | null = null;
    let run: RunView | null = null;
    if (ask !== null) {
      try {
        run = await explorer.run(ask, guest, reserved(client, canRead(client) ? "page" : Infinity));
        trains.push(runOnMap(known, run, at));
      } catch (error) {
        why = error instanceof RttError && error.reserve ? heldBack : whyNot(error);
      }
    }
    const budget = { left: mostRouteReads };
    trains.push(...(await watchedOnMap(known, guest, mostMapTrains - trains.length, budget, run)));
    options.log?.({ phone: true, trains: trains.length, placed: trains.reduce((sum, one) => sum + one.known, 0), dots: trains.filter((one) => one.dot !== null).length, read: mostRouteReads - budget.left, ms: now() - at, standIn: client.standIn });
    return trains.length === 0 ? emptyMap(client.standIn, at, credit, why, known.kept) : { kind: "trainmap", state: "ok", why, standIn: client.standIn, at, trains, places: known.kept, credit };
  };

  const kept = createKeptPage<{ page: TrainMapPage; read: number }>(pageRereadMs, now);

  return {
    async page(guest) {
      const started = now();
      const watched = watchedKeys(guest);
      const { page, read } = await kept.read(`${guest}|${JSON.stringify(explorer.shown())}|${watched.join(",")}`, () => build(guest), (one) => one.page.why === null || one.page.trains.length > 0);
      options.log?.({ trains: page.trains.length, placed: page.trains.reduce((sum, one) => sum + one.known, 0), stops: page.trains.reduce((sum, one) => sum + one.total, 0), dots: page.trains.filter((one) => one.dot !== null).length, read, places: page.places, ms: now() - started, standIn: page.standIn });
      return page;
    },
    async summary(guest) {
      return summaryOf((await build(guest)).page);
    },
    async look(ask, guest) {
      const key = `${guest}|${JSON.stringify(ask)}|${watchedKeys(guest).join(",")}`;
      const held = lookFor(key);
      const page = await held.kept.read(key, async () => {
        const fresh = await lookAgain(ask, guest);
        held.why = fresh.why;
        return fresh;
      }, (one) => one.why === null);
      return held.why === null ? page : { ...page, why: held.why };
    },
  };
}
