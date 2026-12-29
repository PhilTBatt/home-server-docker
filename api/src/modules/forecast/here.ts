import { SourceFailed } from "../network/ask.js";
import { metresBetween } from "../location/fix.js";
import { homeId, type Position } from "../location/location.js";
import { londonNow } from "../trains/alerts.js";
import { credits, everyMs, pauseAfterRefusalMs, summaryOf, viewOf, type ForecastOptions, type Slot } from "./forecast.js";
import { fetchMetOffice, metOfficeBase, metOfficeWhy } from "./metoffice.js";
import { fetchOpenMeteo, openMeteoBase, openMeteoWhy } from "./openmeteo.js";
import type { ForecastSettings } from "./settings.js";
import type { Fetched, Forecast, ForecastSourceName, SourceForecast } from "./types.js";

export type HereWhere = "home" | "away" | "unknown" | "guest";
export type ForecastHereRead = { on: true; where: HereWhere; forecastFor: "here" | "home"; why: string | null; lastSeen: string | null; forecast: SourceForecast | null; summary: string | null; home: string | null; credit: string };
export type ForecastHere = { read(): Promise<ForecastHereRead> };
export type Cell = { lat: number; lon: number };
export type HereDecision = { where: "home"; why: string } | { where: "unknown"; why: string } | { where: "away"; cell: Cell };
export type HereFacts = { here: "asked"; source: ForecastSourceName; state: "ok" | "failed"; ms: number } | { here: "not asked"; why: "gap" | "day" | "paused" };

export const cellStep = 0.01;
export const mostCellTimes = 50;
export const leastCellMetres = 1_000;
export const metresPerDegree = 111_195;
export const homeNearMetres = 2_000;
export const freshPositionMs = 2 * 60 * 60_000;
export const leastAskGapMs = 2 * 60_000;
export const mostAsksPerDay = 60;

export const hereWhys = {
  home: "You're at home, so this is home's forecast and nothing was sent",
  nearHome: "You're near home, so this is home's forecast and nothing was sent",
  noPosition: "The hub hasn't had a position from your phone yet, so this is home's forecast",
  unread: "The hub can't read where your phone last was, so this is home's forecast",
  stale: "Your phone's last position is over 2 hours old, so this is home's forecast",
  guest: "Guest mode: home's forecast only",
  gap: "The hub asks for where you are at most once every 2 minutes, so this is home's forecast for now",
  day: `The hub has asked for where you are ${mostAsksPerDay} times today, the most it does, so this is home's forecast`,
  paused: "The forecast refused the hub for asking too often, so this is home's forecast for the next hour",
  failed: (why: string) => `${why}, so this is home's forecast`,
} as const;

function tidy(value: number): number {
  const rounded = Math.round(value * 100) / 100;
  return rounded === 0 ? 0 : rounded;
}

export function cellOf(lat: number, lon: number): Cell {
  const cellLat = tidy(Math.min(90, Math.max(-90, Math.round(lat / cellStep) * cellStep)));
  const times = Math.min(mostCellTimes, Math.max(1, Math.ceil(leastCellMetres / (cellStep * metresPerDegree * Math.cos((cellLat * Math.PI) / 180)) - 1e-9)));
  const step = cellStep * times;
  let cellLon = tidy(Math.round(lon / step) * step);
  if (cellLon > 180) cellLon = tidy(cellLon - 360);
  if (cellLon < -180) cellLon = tidy(cellLon + 360);
  return { lat: cellLat, lon: cellLon };
}

export function cellKey(cell: Cell): string {
  return `${cell.lat.toFixed(2)} ${cell.lon.toFixed(2)}`;
}

export function decideHere(position: Position, home: { lat: number; lon: number }, at: number): HereDecision {
  if (position.place === homeId) return { where: "home", why: hereWhys.home };
  const fix = position.fix;
  if (fix === null) return { where: "unknown", why: hereWhys.noPosition };
  if (at - fix.at > freshPositionMs) return { where: "unknown", why: hereWhys.stale };
  if (metresBetween(fix, home) <= homeNearMetres) return { where: "home", why: hereWhys.nearHome };
  if (position.home !== null && metresBetween(fix, position.home) <= position.home.radius + homeNearMetres) return { where: "home", why: hereWhys.nearHome };
  const cell = cellOf(fix.lat, fix.lon);
  if (metresBetween(cell, home) <= homeNearMetres || (position.home !== null && metresBetween(cell, position.home) <= position.home.radius + homeNearMetres)) return { where: "home", why: hereWhys.nearHome };
  return { where: "away", cell };
}

export function hereSourceOf(settings: ForecastSettings): ForecastSourceName {
  return settings.source === "metoffice" ? "metoffice" : "openmeteo";
}

export function createForecastHere(settings: ForecastSettings, options: ForecastOptions & { forecast: Forecast; position: () => Promise<Position>; guest?: () => boolean; hereLog?: (facts: HereFacts) => void }): ForecastHere {
  const now = options.now ?? Date.now;
  const source = hereSourceOf(settings);
  let kept: { key: string; slot: Slot } | null = null;
  let lastAsk: number | null = null;
  let pausedUntil = 0;
  let askDay = "";
  let asksToday = 0;
  let running: Promise<ForecastHereRead> | null = null;

  const log = (facts: HereFacts) => {
    try {
      options.hereLog?.(facts);
    } catch {
      return;
    }
  };

  const homeRead = (where: HereWhere, why: string | null, lastSeen: string | null): ForecastHereRead => {
    const read = options.forecast.read();
    const view = read.sources.find((one) => one.source === read.chosen) ?? null;
    return { on: true, where, forecastFor: "home", why, lastSeen, forecast: view, summary: read.summary, home: read.summary, credit: read.credit };
  };

  const ask = (cell: Cell): Promise<Fetched> =>
    source === "openmeteo"
      ? fetchOpenMeteo(cell.lat, cell.lon, { base: options.openMeteoBase ?? openMeteoBase, fetcher: options.fetcher })
      : fetchMetOffice(cell.lat, cell.lon, settings.metofficeKey, { base: options.metOfficeBase ?? metOfficeBase, fetcher: options.fetcher, now });

  const away = async (cell: Cell, lastSeen: string): Promise<ForecastHereRead> => {
    const key = cellKey(cell);
    const at = now();
    const fresh = kept !== null && kept.key === key && kept.slot.kept !== null && at - kept.slot.kept.at < everyMs;
    if (!fresh) {
      const day = londonNow(new Date(at)).day;
      if (day !== askDay) {
        askDay = day;
        asksToday = 0;
      }
      const blocked = pausedUntil > at ? "paused" : lastAsk !== null && at - lastAsk < leastAskGapMs ? "gap" : asksToday >= mostAsksPerDay ? "day" : null;
      if (blocked !== null) {
        log({ here: "not asked", why: blocked });
        if (kept === null || kept.key !== key || kept.slot.kept === null) return homeRead("away", hereWhys[blocked], lastSeen);
      } else {
        lastAsk = at;
        asksToday++;
        const slot: Slot = kept !== null && kept.key === key ? kept.slot : { state: "waiting", why: null, kept: null };
        try {
          const fetched = await ask(cell);
          slot.state = "ok";
          slot.why = null;
          slot.kept = { fetched, at: now() };
          log({ here: "asked", source, state: "ok", ms: Math.max(0, now() - at) });
        } catch (error) {
          slot.state = "failed";
          slot.why = source === "openmeteo" ? openMeteoWhy(error) : metOfficeWhy(error);
          if (error instanceof SourceFailed && error.status === 429) pausedUntil = now() + pauseAfterRefusalMs;
          log({ here: "asked", source, state: "failed", ms: Math.max(0, now() - at) });
        }
        kept = { key, slot };
        if (slot.kept === null) return homeRead("away", hereWhys.failed(slot.why ?? "The forecast couldn't be read"), lastSeen);
      }
    }
    const view = viewOf(source, (kept as { key: string; slot: Slot }).slot, now());
    return { on: true, where: "away", forecastFor: "here", why: view.state === "failed" ? view.why : null, lastSeen, forecast: view, summary: summaryOf(view, now()), home: options.forecast.read().summary, credit: credits[source] };
  };

  const readNow = async (): Promise<ForecastHereRead> => {
    if (options.guest?.() === true) return homeRead("guest", hereWhys.guest, null);
    const position = await options.position().catch(() => null);
    if (position === null) return homeRead("unknown", hereWhys.unread, null);
    const lastSeen = position.fix === null ? null : new Date(position.fix.at).toISOString();
    const decision = decideHere(position, { lat: settings.latitude, lon: settings.longitude }, now());
    if (decision.where !== "away") return homeRead(decision.where, decision.why, lastSeen);
    return away(decision.cell, lastSeen as string);
  };

  return {
    read() {
      running ??= readNow().finally(() => (running = null));
      return running;
    },
  };
}
