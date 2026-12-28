import { clockMinutes } from "./alerts.js";
import { askBoard, isBus, onTime, text, trainsAndBuses, type TrainSettings } from "./board.js";
import { detailedBoardUrl } from "./journeys.js";

export type StopAhead = { name: string; code: string | null; booked: string; expected: string | null; cancelled: boolean };
export type RunAhead = { leaves: string; platform: string | null; bus?: true; stops: StopAhead[] };

export const mostStopsAhead = 60;
export const detailRows = 10;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function listOf(value: unknown): unknown[] {
  return Array.isArray(value) ? value : value === undefined || value === null ? [] : [value];
}

function clockOf(shown: string | null, booked: string): string | null {
  if (shown === null) return null;
  return onTime(shown) === "On time" ? booked : clockMinutes(shown) === null ? null : shown;
}

function pointOf(value: unknown): StopAhead | null {
  if (!isObject(value)) return null;
  const name = text(value.locationName, 40);
  const booked = text(value.st, 10);
  if (name === null || booked === null || clockMinutes(booked) === null) return null;
  const actual = text(value.at, 20);
  const shown = actual !== null && actual.toLowerCase() !== "no report" ? actual : text(value.et, 20);
  const cancelled = value.isCancelled === true || shown?.toLowerCase() === "cancelled";
  return { name, code: typeof value.crs === "string" && /^[A-Z]{3}$/.test(value.crs) ? value.crs : null, booked, expected: cancelled ? null : clockOf(shown, booked), cancelled };
}

export function readRunsAhead(body: unknown, from: string, to: string): RunAhead[] {
  if (!isObject(body) || (body.crs !== from && typeof body.generatedAt !== "string")) throw new Error("the detailed departure board's reply wasn't a departure board");
  const station = text(body.locationName, 40) ?? from;
  const found = trainsAndBuses(body);
  const services = found === null ? [] : [...found.trains.map((service) => ({ service, bus: isBus(service) })), ...found.buses.map((service) => ({ service, bus: true }))];
  return services.flatMap(({ service, bus }): RunAhead[] => {
    if (!isObject(service)) return [];
    const leaves = text(service.std, 10);
    if (leaves === null || clockMinutes(leaves) === null) return [];
    const cancelled = service.isCancelled === true || text(service.etd, 20)?.toLowerCase() === "cancelled";
    const first: StopAhead = { name: station, code: from, booked: leaves, expected: cancelled ? null : clockOf(text(service.etd, 20), leaves), cancelled };
    for (const group of listOf(service.subsequentCallingPoints)) {
      const points = listOf(isObject(group) ? group.callingPoint : null).flatMap((point) => pointOf(point) ?? []);
      const end = points.findIndex((point) => point.code === to);
      if (end !== -1 && end < mostStopsAhead) return [{ leaves, platform: bus ? null : text(service.platform, 10), ...(bus ? { bus: true as const } : {}), stops: [first, ...points.slice(0, end + 1)] }];
    }
    return [];
  });
}

export async function fetchRunsAhead(settings: Pick<TrainSettings, "key" | "boardUrl">, from: string, to: string, fetcher: typeof fetch = fetch): Promise<RunAhead[]> {
  const url = detailedBoardUrl(settings.boardUrl);
  if (url === null || !/^[A-Z]{3}$/.test(from) || !/^[A-Z]{3}$/.test(to)) return [];
  const body = await askBoard({ url: `${url}/${from}?numRows=${detailRows}&filterCrs=${to}&filterType=to`, key: settings.key, name: "the detailed departure board", setting: "TRAINS_BOARD_URL" }, undefined, fetcher);
  return readRunsAhead(body, from, to);
}
