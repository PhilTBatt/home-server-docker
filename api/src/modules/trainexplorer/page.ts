import { createKeptPage } from "../rtt/kept-page.js";
import type { JourneysWall } from "../journeys/page.js";
import type { RunView, TrainExplorer } from "./explorer.js";
import { failure } from "./routes.js";
import type { RunStop, RunWhere } from "./run.js";

export const mostPageStops = 60;
export const mostWhy = 120;
export const pageRereadMs = 3 * 60_000;

export type PageStop = { name: string; arrive: string | null; depart: string | null; expected: string | null; late: number | null; actual: boolean; platform: string | null; confirmed: boolean; changed: boolean; usual: string | null; cancelled: boolean; asked: RunStop["asked"] };
export type TrainRunPage = {
  kind: "trainrun";
  state: "none" | "ok" | "failed";
  why: string | null;
  standIn: boolean;
  train: { headcode: string | null; departs: string; from: string; to: string; destination: string; cancelled: boolean; late: number | null } | null;
  stops: PageStop[];
  where: RunWhere | null;
  weather: { text: string; note: string; wet: boolean; credit: string } | null;
  reasons: number;
  credit: string | null;
  journeys: JourneysWall | null;
};

export function pageStop(stop: RunStop): PageStop {
  const leaving = stop.depart ?? stop.arrive;
  return {
    name: stop.name,
    arrive: stop.arrive?.booked ?? null,
    depart: stop.depart?.booked ?? null,
    expected: stop.asked === "to" ? (stop.arrive?.expected ?? null) : (leaving?.expected ?? null),
    late: stop.asked === "to" ? (stop.arrive?.late ?? null) : (leaving?.late ?? null),
    actual: (stop.depart?.actual ?? false) || (stop.arrive?.actual ?? false),
    platform: stop.platform.now,
    confirmed: stop.platform.confirmed,
    changed: stop.platform.changed,
    usual: stop.platform.usual,
    cancelled: stop.cancelled,
    asked: stop.asked,
  };
}

export function trainRunPage(view: RunView | null, standIn: boolean, why: string | null = null): TrainRunPage {
  if (view === null) return { kind: "trainrun", state: why === null ? "none" : "failed", why: why === null ? null : why.slice(0, mostWhy), standIn, train: null, stops: [], where: null, weather: null, reasons: 0, credit: null, journeys: null };
  return {
    kind: "trainrun",
    state: "ok",
    why: null,
    standIn: view.standIn,
    train: { headcode: view.train.headcode, departs: view.train.departs, from: view.train.from, to: view.train.to, destination: view.train.destination, cancelled: view.train.cancelled, late: view.train.late },
    stops: view.stops.slice(0, mostPageStops).map(pageStop),
    where: view.where,
    weather: view.weather === null ? null : { text: view.weather.text, note: view.weather.note, wet: view.weather.wet, credit: view.weather.credit },
    reasons: view.reasons.length,
    credit: view.credit,
    journeys: null,
  };
}

export async function explorerPage(explorer: TrainExplorer, guest: boolean): Promise<TrainRunPage> {
  const ask = explorer.shown();
  if (ask === null) return trainRunPage(null, explorer.client.standIn);
  try {
    return trainRunPage(await explorer.run(ask, guest), explorer.client.standIn);
  } catch (error) {
    const why = failure(error).body.error;
    return trainRunPage(null, explorer.client.standIn, typeof why === "string" ? why : "Couldn't get the train");
  }
}

export type PageReader = (guest: boolean) => Promise<TrainRunPage>;

export function createExplorerPage(explorer: TrainExplorer, now: () => number = Date.now): PageReader {
  const kept = createKeptPage<TrainRunPage>(pageRereadMs, now);
  return async (guest) => {
    const ask = explorer.shown();
    if (ask === null) {
      kept.forget();
      return trainRunPage(null, explorer.client.standIn);
    }
    return kept.read(`${guest}|${JSON.stringify(ask)}`, () => explorerPage(explorer, guest), (page) => page.state === "ok");
  };
}
