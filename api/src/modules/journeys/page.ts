import { dayAfter, londonClockOf, londonDayOf } from "../rtt/clock.js";
import type { TrainExplorer } from "../trainexplorer/explorer.js";
import type { RttClient } from "../rtt/client.js";
import { createKeptPage } from "../rtt/kept-page.js";
import { createExplorerPage, explorerPage, mostWhy, trainRunPage, type PageReader, type TrainRunPage } from "../trainexplorer/page.js";
import { seenStop, tripKey, type SeenStop } from "./gather.js";
import { failure } from "../trainexplorer/routes.js";
import { changeCheck, endOf, marked, type JourneyOption, type JourneySearch, type JourneysView } from "./search.js";

export const mostWallOptions = 3;
export const mostWallNote = 240;
export const journeysRereadMs = 10 * 60_000;

export type WallLeg = { headcode: string | null; from: string; to: string; departs: string; arrives: string; expectedDeparts: string | null; expectedArrives: string | null; platform: string | null; destination: string };
export type WallCheck = { at: string; minutes: number; need: number; ok: boolean; tight: boolean };
export type WallOption = { departs: string; arrives: string; minutes: number; changes: number; legs: WallLeg[]; checks: WallCheck[]; fastest: boolean; fewest: boolean; tight: boolean; gone: boolean };
export type JourneysWall = { mode: "after" | "by"; time: string; day: string; from: string; to: string; changeMinutes: number; options: WallOption[]; more: number; searched: string };

export function dayWords(day: string, now: number): string {
  const today = londonDayOf(now);
  if (day === today) return "today";
  if (day === dayAfter(today, 1)) return "tomorrow";
  return day;
}

export function wallPicks(view: JourneysView): JourneyOption[] {
  const shown = view.options.filter((one) => !one.gone);
  const pool = shown.length > 0 ? shown : view.options;
  return view.mode === "by" ? pool.slice(-mostWallOptions) : pool.slice(0, mostWallOptions);
}

export function journeysWall(view: JourneysView, now: number): JourneysWall {
  const picked = wallPicks(view);
  return {
    mode: view.mode,
    time: view.time,
    day: dayWords(view.day, now),
    from: view.from.name,
    to: view.to.name,
    changeMinutes: view.changeMinutes,
    options: picked.map((one) => ({
      departs: one.departs,
      arrives: one.arrives,
      minutes: one.minutes,
      changes: one.changes,
      legs: one.legs.map((leg) => ({ headcode: leg.headcode, from: leg.from.name, to: leg.to.name, departs: leg.from.booked ?? leg.from.expected ?? one.departs, arrives: leg.to.booked ?? leg.to.expected ?? one.arrives, expectedDeparts: leg.from.expected, expectedArrives: leg.to.expected, platform: leg.from.platform, destination: leg.destination })),
      checks: one.checks.map((check) => ({ at: check.at.name, minutes: check.minutes, need: check.need, ok: check.ok, tight: check.tight })),
      fastest: one.fastest,
      fewest: one.fewest,
      tight: one.tight,
      gone: one.gone,
    })),
    more: Math.max(0, view.options.length - picked.length),
    searched: view.searched.note.slice(0, mostWallNote),
  };
}

export function journeysPage(view: JourneysView, now: number): TrainRunPage {
  return { ...trainRunPage(null, view.standIn), state: "ok", credit: view.credit, journeys: journeysWall(view, now) };
}

export async function trainPageDetails(explorer: TrainExplorer, search: JourneySearch | undefined, guest: boolean, now: () => number = Date.now): Promise<TrainRunPage> {
  const ask = search?.shown() ?? null;
  const journeysAt = search?.shownAt() ?? null;
  const runAt = explorer.shownAt();
  if (search === undefined || ask === null || journeysAt === null || (runAt !== null && runAt > journeysAt)) return explorerPage(explorer, guest);
  try {
    return journeysPage(await search.search(ask), now());
  } catch (error) {
    const why = failure(error).body.error;
    return { ...trainRunPage(null, search.client.standIn, typeof why === "string" ? why.slice(0, mostWhy) : "Couldn't search for journeys") };
  }
}

async function refreshOption(option: JourneyOption, client: RttClient, need: number, now: number): Promise<JourneyOption | null> {
  const ends: { on: SeenStop; off: SeenStop }[] = [];
  const legs = [];
  for (const leg of option.legs) {
    const service = await client.service(leg.identity, leg.date);
    const trip = tripKey({ identity: leg.identity, date: leg.date });
    const fromAt = service.calls.findIndex((call) => call.place.code === leg.from.code);
    const toAt = service.calls.findIndex((call, i) => i > fromAt && call.place.code === leg.to.code);
    const on = fromAt < 0 ? null : seenStop(trip, service.calls[fromAt], leg.from.code);
    const off = toAt < 0 ? null : seenStop(trip, service.calls[toAt], leg.to.code);
    if (on === null || off === null || on.departMs === null || off.arriveMs === null) return null;
    const names = new Map([[leg.from.code, leg.from.name], [leg.to.code, leg.to.name]]);
    ends.push({ on, off });
    legs.push({ ...leg, from: endOf(on, "from", names), to: endOf(off, "to", names), departsMs: on.departMs, arrivesMs: off.arriveMs, minutes: Math.round((off.arriveMs - on.departMs) / 60_000) });
  }
  const names = new Map(option.checks.map((check) => [check.at.code, check.at.name]));
  const checks = legs.slice(1).map((_leg, i) => changeCheck(ends[i].off, ends[i + 1].on, need, names));
  const departsMs = legs[0]?.departsMs ?? option.departsMs;
  const arrivesMs = legs.at(-1)?.arrivesMs ?? option.arrivesMs;
  return { ...option, departs: londonClockOf(departsMs), arrives: londonClockOf(arrivesMs), departsMs, arrivesMs, minutes: Math.round((arrivesMs - departsMs) / 60_000), legs, checks, tight: checks.some((one) => one.tight), gone: departsMs < now };
}

export async function refreshJourneys(view: JourneysView, client: RttClient, now: number): Promise<JourneysView | null> {
  const picked = new Set(wallPicks(view));
  const options: JourneyOption[] = [];
  let stopped = false;
  for (const option of view.options) {
    if (stopped || !picked.has(option)) {
      options.push(option);
      continue;
    }
    try {
      const again = await refreshOption(option, client, view.changeMinutes, now);
      if (again === null) return null;
      options.push(again);
    } catch {
      stopped = true;
      options.push(option);
    }
  }
  return { ...view, options: marked(options) };
}

export function createTrainPage(explorer: TrainExplorer, search: JourneySearch | undefined, now: () => number = Date.now): PageReader {
  const runPage = createExplorerPage(explorer, now);
  const kept = createKeptPage<JourneysView | string>(journeysRereadMs, now);
  return async (guest) => {
    const ask = search?.shown() ?? null;
    const journeysAt = search?.shownAt() ?? null;
    const runAt = explorer.shownAt();
    if (search === undefined || ask === null || journeysAt === null || (runAt !== null && runAt > journeysAt)) {
      kept.forget();
      return runPage(guest);
    }
    const fresh = async (): Promise<JourneysView | string> => {
      try {
        return await search.search(ask);
      } catch (error) {
        const why = failure(error).body.error;
        return typeof why === "string" ? why.slice(0, mostWhy) : "Couldn't search for journeys";
      }
    };
    const again = async (last: JourneysView | string) => (typeof last === "string" ? fresh() : ((await refreshJourneys(last, search.client, now())) ?? fresh()));
    const view = await kept.read(`${journeysAt}|${JSON.stringify(ask)}`, fresh, (one) => typeof one !== "string", again);
    return typeof view === "string" ? trainRunPage(null, search.client.standIn, view) : journeysPage(view, now());
  };
}
