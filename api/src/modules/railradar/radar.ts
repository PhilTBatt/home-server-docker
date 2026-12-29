import { RttError, type RttClient } from "../rtt/client.js";
import { londonClockOf } from "../rtt/clock.js";
import type { RttLineUpService } from "../rtt/shapes-from-spec.js";
import { leftOf } from "../trainexplorer/explorer.js";
import { standInPlaces, standInRadarCodes } from "../railstations/stand-in.js";
import type { StationPlaces } from "../railstations/stations.js";
import { lastSeen, mostTrains, trainsFrom, whereAt, type RadarTrain } from "./estimate.js";
import { readsAnHour, type RailRadarSettings } from "./settings.js";

export const lookBackMs = 40 * 60_000;
export const lookAheadMs = 40 * 60_000;
export const failureRetryMs = 2 * 60_000;
export const reserve = { minute: 2, hour: 20, day: 160 } as const;
export const forgetAfterMs = 3 * 3_600_000;

export type RadarState = "ok" | "waiting" | "held" | "failed";
export type RadarSnapshot = {
  at: number;
  state: RadarState;
  why: string | null;
  standIn: boolean;
  places: StationPlaces | null;
  codes: string[];
  unplaced: string[];
  askedAt: number | null;
  nextAt: number | null;
  everyMs: number;
  trains: RadarTrain[];
  left: { minute: number; hour: number; day: number };
};
export type RadarFacts = Record<string, number | string | boolean>;
export type RailRadar = { standIn: boolean; settings: RailRadarSettings; credit: string; read(): Promise<RadarSnapshot> };
export type RadarOptions = { now?: () => number; places?: () => Promise<StationPlaces | null>; log?: (facts: RadarFacts) => void };

type StationRead = { askedAt: number; services: readonly RttLineUpService[] };

export const heldWords = "The hub's share of Realtime Trains' free reads is nearly used up, so the radar has stopped asking. The dots are the last known estimates, fading. It asks again once reads are back";
export const noPlacesWords = "The radar is waiting for the stations' places: the hub downloads them from NaPTAN a minute after it starts";
export const failedWords = "Realtime Trains couldn't be asked just now, so the radar shows what it last knew";
export const noneWords = "None of RAIL_RADAR_STATIONS is in RAIL_RADAR_BOX's station places, so the radar has nothing to follow";

export function radarCodes(settings: RailRadarSettings, standIn: boolean): string[] {
  return standIn ? standInRadarCodes.slice(0, settings.stations.length) : [...settings.stations];
}

export function createRailRadar(client: RttClient, settings: RailRadarSettings, options: RadarOptions = {}): RailRadar {
  const now = options.now ?? Date.now;
  const everyMs = settings.everyMinutes * 60_000;
  const placesOf = client.standIn ? async () => standInPlaces() : (options.places ?? (async () => null));
  const reads = new Map<string, StationRead>();
  const failedAt = new Map<string, number>();
  let held = false;
  let failedLast = false;
  let running: Promise<void> | null = null;

  const shortOf = (): "minute" | "held" | null => {
    const budget = client.budget();
    const left = leftOf(budget);
    if (budget.holdUntil !== null || left.hour <= Math.max(reserve.hour, client.reserve?.() ?? 0) || left.day <= reserve.day) return "held";
    if (left.minute <= reserve.minute) return "minute";
    return null;
  };

  const refresh = async (codes: readonly string[]): Promise<void> => {
    const started = now();
    let asked = 0;
    let failed = 0;
    let stopped: "minute" | "held" | null = null;
    for (const code of codes) {
      const at = now();
      const last = reads.get(code);
      if (last !== undefined && at - last.askedAt < everyMs) continue;
      if (at - (failedAt.get(code) ?? Number.NEGATIVE_INFINITY) < failureRetryMs) continue;
      stopped = shortOf();
      if (stopped !== null) break;
      asked += 1;
      try {
        const lineUp = await client.lineUp(code, at - lookBackMs, at + everyMs + lookAheadMs);
        reads.set(code, { askedAt: at, services: lineUp.services });
        failedAt.delete(code);
      } catch (error) {
        failed += 1;
        failedAt.set(code, at);
        if (error instanceof RttError && error.problem === "limited") {
          stopped = "held";
          break;
        }
      }
    }
    held = stopped === "held";
    failedLast = codes.some((code) => failedAt.has(code));
    if (asked > 0 || stopped !== null) options.log?.({ asked, failed, held, waitedMinute: stopped === "minute", ms: now() - started, standIn: client.standIn });
  };

  return {
    standIn: client.standIn,
    settings,
    credit: client.credit,
    async read() {
      const places = await placesOf();
      const codes = radarCodes(settings, client.standIn);
      const placed = places === null ? [] : codes.filter((code) => places.positionOf(code) !== null);
      const unplaced = places === null ? [] : codes.filter((code) => places.positionOf(code) === null);
      if (places !== null && placed.length > 0) {
        if (running === null) {
          running = refresh(placed).finally(() => {
            running = null;
          });
        }
        await running;
      }
      const at = now();
      for (const [code, one] of reads) if (!placed.includes(code) || at - one.askedAt > forgetAfterMs) reads.delete(code);
      const lineUps = placed.flatMap((code) => {
        const one = reads.get(code);
        return one === undefined ? [] : [{ code, services: one.services }];
      });
      const trains = trainsFrom(lineUps)
        .filter((train) => lastSeen(train) >= at)
        .slice(0, mostTrains);
      const asked = placed.map((code) => reads.get(code)?.askedAt).filter((one): one is number => one !== undefined);
      const askedAt = asked.length === 0 ? null : Math.min(...asked);
      const state: RadarState = places === null || placed.length === 0 ? "waiting" : held ? "held" : asked.length === 0 ? (failedLast ? "failed" : "waiting") : "ok";
      const why = places === null ? noPlacesWords : placed.length === 0 ? noneWords : held ? heldWords : failedLast ? failedWords : null;
      return {
        at,
        state,
        why,
        standIn: client.standIn,
        places,
        codes,
        unplaced,
        askedAt,
        nextAt: askedAt === null ? null : askedAt + everyMs,
        everyMs,
        trains,
        left: leftOf(client.budget()),
      };
    },
  };
}

export function whereWords(train: RadarTrain, at: number, nameOf: (code: string) => string): string | null {
  const where = whereAt(train, at);
  if (where === null) return null;
  return where.kind === "at" ? `at ${nameOf(where.code)}` : `between ${nameOf(where.from)} and ${nameOf(where.to)}`;
}

export function budgetWords(stations: number, everyMinutes: number): string {
  return `${stations} station${stations === 1 ? "" : "s"} every ${everyMinutes} minutes: at most ${readsAnHour(stations, everyMinutes)} of Realtime Trains' reads an hour while the radar is read, none while it isn't`;
}

export function clockOrNull(ms: number | null): string | null {
  return ms === null ? null : londonClockOf(ms);
}
