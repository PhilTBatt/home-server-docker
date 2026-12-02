import { alertRows, clockMinutes, inWindow, londonNow, type AlertSettings } from "../trains/alerts.js";
import type { Board } from "../trains/board.js";
import { firstOf } from "../trains/journey-alerts.js";
import { journeysFrom, offset, type Journey, type JourneyBoards, type Journeys } from "../trains/journeys.js";
import type { Tram, TramBoard, TramsView } from "./board.js";

export type TramLeg = { leaves: string; inMinutes: number; destination: string; platform: string | null; catch: number; tight: boolean; scheduled?: true };

export type WithTram<T> = T & { tram: TramLeg | null; tramScheduled?: true };

function minutes(count: number): string {
  return `${count} minute${count === 1 ? "" : "s"}`;
}

export function arrivalOf(journey: Pick<Journey, "cancelled" | "best" | "tight">): string | null {
  const connection = journey.best ?? journey.tight;
  if (journey.cancelled || connection === null) return null;
  const { arrives, arrivesExpected } = connection;
  if (/^\d\d:\d\d$/.test(arrivesExpected)) return arrivesExpected;
  return arrivesExpected === "On time" ? arrives : null;
}

export function tramAfter(arrives: string | null, board: TramBoard, change: number, now: number): TramLeg | null {
  if (arrives === null || clockMinutes(arrives) === null || board.stale) return null;
  const reach = offset(now, arrives);
  if (reach === null) return null;
  const options = board.trams.flatMap((tram: Tram) => {
    const leaving = offset(now, tram.leaves);
    return leaving === null ? [] : [{ tram, catch: leaving - reach }];
  });
  const best = options.find((option) => option.catch >= change);
  const tight = options.find((option) => option.catch >= 1 && option.catch < change);
  const chosen = best ?? tight;
  if (chosen === undefined) return null;
  const { tram } = chosen;
  return { leaves: tram.leaves, inMinutes: tram.inMinutes, destination: tram.destination, platform: tram.platform, catch: chosen.catch, tight: best === undefined, ...(board.scheduled === true ? { scheduled: true as const } : {}) };
}

export function withTramLegs(journeys: Journeys, view: TramsView | null, now: Date, scheduledOnly = false): Omit<Journeys, "journeys"> & { journeys: WithTram<Journey>[] } {
  const minutes = londonNow(now).minutes;
  const scheduled = view === null ? scheduledOnly : view.out.scheduled === true;
  return {
    ...journeys,
    journeys: journeys.journeys.map((journey) => {
      const tram = view === null ? null : tramAfter(arrivalOf(journey), view.out, view.change, minutes);
      return { ...journey, tram, ...(tram === null && scheduled ? { tramScheduled: true as const } : {}) };
    }),
  };
}

export function isJourneys(value: Board | Journeys): value is Journeys {
  return Array.isArray((value as Journeys).journeys);
}

export const tramWaitMs = 2_000;

export function within<T>(read: Promise<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), ms);
  });
  return Promise.race([read.catch(() => null), late]).finally(() => clearTimeout(timer));
}

export function withTrams(board: () => Promise<Board | Journeys>, trams: () => Promise<TramsView>, now: () => Date = () => new Date(), waitMs = tramWaitMs, scheduledOnly = false): () => Promise<Board | Journeys> {
  return async () => {
    const tramRead = within(Promise.resolve().then(trams), waitMs);
    const read = await board();
    if (!isJourneys(read)) return read;
    return withTramLegs(read, await tramRead, now(), scheduledOnly);
  };
}

export function tramOfTrain(read: unknown, train: string | null): TramLeg | null {
  if (train === null || typeof read !== "object" || read === null || !Array.isArray((read as Journeys).journeys)) return null;
  const row = (read as Journeys).journeys.find((journey) => journey.leaves === train) as Partial<WithTram<Journey>> | undefined;
  return row?.tram ?? null;
}

export function tramWords(tram: TramLeg): string {
  const platform = tram.platform === null ? "" : `, platform ${tram.platform}`;
  return `the ${tram.scheduled === true ? "scheduled " : ""}${tram.leaves} tram${platform}, ${minutes(tram.catch)} to change${tram.tight ? ", tight, so only if you hurry" : ""}`;
}

export function isJourneyBoards(seen: unknown): seen is JourneyBoards {
  if (typeof seen !== "object" || seen === null) return false;
  const fields = seen as Record<string, unknown>;
  return typeof fields.arrivals === "object" && fields.arrivals !== null && typeof fields.departures === "object" && fields.departures !== null;
}

export function morningTramLines(seen: unknown, view: TramsView, settings: Pick<AlertSettings, "start" | "end">, walk: number, now: number): string[] {
  if (!isJourneyBoards(seen)) return [];
  const journeys = journeysFrom(seen, walk, now, alertRows).journeys.filter((journey) => inWindow(firstOf(journey), settings));
  return journeys.flatMap((journey) => {
    const tram = tramAfter(arrivalOf(journey), view.out, view.change, now);
    return tram === null ? [] : [`The ${journey.leaves}: then ${tramWords(tram)}.`];
  });
}

export function eveningTramLines(view: TramsView, most = 3): string[] {
  const times = view.home.stale ? [] : view.home.trams.slice(0, most).map((tram) => tram.leaves);
  if (times.length === 0) return [];
  const listed = times.length === 1 ? times[0] : `${times.slice(0, -1).join(", ")} and ${times[times.length - 1]}`;
  return [`${view.home.scheduled === true ? "Scheduled trams" : "Trams"} to the station: ${listed}.`];
}

export function tramLines(view: () => Promise<TramsView>, lines: (view: TramsView, seen: unknown, now: number) => string[]): (seen: unknown, now: number) => Promise<string[]> {
  return async (seen, now) => {
    const read = await view().catch(() => null);
    return read === null ? [] : lines(read, seen, now);
  };
}
