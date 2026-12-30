import type { ForecastRead } from "../forecast/types.js";
import type { RttClient } from "../rtt/client.js";
import { londonDayOf } from "../rtt/clock.js";
import type { BudgetView } from "../rtt/limits.js";
import type { RttLineUpService, RttStop } from "../rtt/shapes-from-spec.js";
import { createPlatformMemory, type PlatformMemory } from "./platforms.js";
import { arrivalMs, codeMatches, isCode, lookWindow, pickTrain, plainName, runCore, whereNow, type Nearest, type RunAsk, type RunStop, type RunWhere } from "./run.js";
import { arrivalWeather, type ArrivalWeather } from "./weather.js";

export const mostResolved = 200;
export const mostChoices = 6;
export const mostSameMinute = 3;

export type RunTrain = { headcode: string | null; operator: string | null; departs: string; from: string; fromCode: string | null; to: string; toCode: string | null; origin: string; destination: string; cancelled: boolean; late: number | null; bus?: true };
export type RunView = { at: string; day: string; standIn: boolean; train: RunTrain; stops: RunStop[]; where: RunWhere; weather: ArrivalWeather | null; reasons: string[]; credit: string; left: { minute: number; hour: number; day: number } };
export type ExplorerProblem = "station-unknown" | "station-ambiguous" | "no-train" | "not-calling";

export class ExplorerError extends Error {
  constructor(
    readonly problem: ExplorerProblem,
    message: string,
    readonly choices: string[] = [],
    readonly nearest: Nearest[] = [],
  ) {
    super(message);
  }
}

export type ExplorerFacts = Record<string, number | string | boolean>;
export type TrainExplorer = {
  client: RttClient;
  platforms: PlatformMemory;
  run(ask: RunAsk, guest: boolean, reading?: RttClient): Promise<RunView>;
  stations(text: string): Promise<RttStop[]>;
  show(ask: RunAsk): void;
  shown(): RunAsk | null;
  shownAt(): number | null;
};
export type ExplorerOptions = { now?: () => number; forecast?: () => ForecastRead | null; platforms?: PlatformMemory; log?: (facts: ExplorerFacts) => void };

export function leftOf(budget: BudgetView): RunView["left"] {
  return { minute: Math.min(budget.left.minute, budget.told.minute ?? budget.left.minute), hour: Math.min(budget.left.hour, budget.told.hour ?? budget.left.hour), day: Math.min(budget.left.day, budget.told.day ?? budget.left.day) };
}

export function matchStations(stops: readonly RttStop[], text: string): RttStop[] {
  const wanted = plainName(text);
  if (wanted === "") return [];
  const exact = stops.filter((one) => plainName(one.name) === wanted);
  if (exact.length > 0) return exact;
  const starts = stops.filter((one) => plainName(one.name).startsWith(wanted));
  if (starts.length > 0) return starts;
  return stops.filter((one) => plainName(one.name).includes(wanted));
}

export async function findStation(client: RttClient, text: string): Promise<{ code: string; name: string | null }> {
  if (isCode(text)) return { code: text.toUpperCase(), name: null };
  const found = matchStations(await client.stops(), text);
  if (found.length === 0) throw new ExplorerError("station-unknown", "Realtime Trains has no station by that name");
  if (found.length > 1) throw new ExplorerError("station-ambiguous", "More than one station has that name: say which", found.slice(0, mostChoices).map((one) => one.name));
  return found[0];
}

export async function trainGoing(client: Pick<RttClient, "service">, same: readonly RttLineUpService[], from: string, to: string): Promise<RttLineUpService | null> {
  const ends = (one: RttLineUpService) => one.destination.some((place) => codeMatches(place.code, to));
  for (const one of [...same.filter(ends), ...same.filter((each) => !ends(each))].slice(0, mostSameMinute)) {
    const core = runCore(await client.service(one.train.identity, one.train.date), from, to, one.here.departure?.booked ?? 0);
    if (core?.legs[core.toIndex]?.stop.asked === "to") return one;
  }
  return null;
}

export function createTrainExplorer(client: RttClient, options: ExplorerOptions = {}): TrainExplorer {
  const now = options.now ?? Date.now;
  const platforms = options.platforms ?? createPlatformMemory({ log: (facts) => options.log?.(facts) });
  const resolved = new Map<string, { identity: string; date: string; departsMs: number }>();
  let shownAsk: { ask: RunAsk; day: string; at: number } | null = null;

  return {
    client,
    platforms,
    async run(ask, guest, reading = client) {
      const started = now();
      const from = await findStation(reading, ask.from);
      const to = ask.to === null ? null : await findStation(reading, ask.to);
      const key = `${from.code}|${ask.day}|${ask.at}|${to?.code ?? ""}`;
      let train = resolved.get(key);
      if (train === undefined) {
        const window = lookWindow(ask.day, ask.at);
        const lineUp = await reading.lineUp(from.code, window.from, window.to);
        const picked = pickTrain(lineUp.services, ask.day, ask.at);
        if (picked.found === null) {
          options.log?.({ asked: "run", outcome: "no train", nearest: picked.nearest.length, ms: now() - started });
          throw new ExplorerError("no-train", `No train leaves there at ${ask.at}`, [], picked.nearest);
        }
        const found = (picked.same.length > 1 && to !== null ? await trainGoing(reading, picked.same, from.code, to.code) : null) ?? picked.found;
        train = { identity: found.train.identity, date: found.train.date, departsMs: found.here.departure?.booked ?? window.ms };
        if (resolved.size >= mostResolved) resolved.clear();
        resolved.set(key, train);
      }
      const service = await reading.service(train.identity, train.date);
      const core = runCore(service, from.code, to?.code ?? null, train.departsMs);
      if (core === null) throw new ExplorerError("not-calling", "That train doesn't call at that station");
      const at = now();
      const today = londonDayOf(at);
      await platforms.load();
      const stops = core.legs.map((leg) => {
        const stop = leg.stop;
        const booked = stop.depart?.booked ?? stop.arrive?.booked ?? null;
        if (stop.code !== null && booked !== null && stop.platform.confirmed && stop.platform.now !== null && ask.day === today) platforms.note(stop.code, booked, stop.platform.now, today);
        const usual = guest || stop.code === null || booked === null || stop.platform.confirmed ? null : platforms.usual(stop.code, booked);
        return { ...stop, platform: { ...stop.platform, usual } };
      });
      const legs = core.legs.map((leg, i) => ({ ...leg, stop: stops[i] }));
      const where = whereNow(legs, at);
      const weather = arrivalWeather(options.forecast?.() ?? null, arrivalMs(core));
      const fromStop = stops[core.fromIndex];
      const toStop = stops[core.toIndex];
      options.log?.({ asked: "run", outcome: "ok", stops: stops.length, where: where.kind, reported: where.reported, weather: weather !== null, usual: stops.filter((one) => one.platform.usual !== null).length, ms: now() - started, standIn: client.standIn });
      return {
        at: new Date(at).toISOString(),
        day: ask.day,
        standIn: client.standIn,
        train: { headcode: core.headcode, operator: core.operator, departs: core.departs, from: fromStop.name, fromCode: fromStop.code, to: toStop.name, toCode: toStop.code, origin: core.origin, destination: core.destination, cancelled: core.cancelled, late: core.late, ...(core.bus === true ? { bus: true as const } : {}) },
        stops,
        where,
        weather,
        reasons: core.reasons,
        credit: client.credit,
        left: leftOf(client.budget()),
      };
    },
    async stations(text) {
      return matchStations(await client.stops(), text).slice(0, mostChoices * 2);
    },
    show(ask) {
      shownAsk = { ask, day: londonDayOf(now()), at: now() };
    },
    shown() {
      if (shownAsk === null || shownAsk.day !== londonDayOf(now())) return null;
      return shownAsk.ask;
    },
    shownAt() {
      return shownAsk === null || shownAsk.day !== londonDayOf(now()) ? null : shownAsk.at;
    },
  };
}
