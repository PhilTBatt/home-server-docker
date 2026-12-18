import { askBoard, boardMs, messagesOf, onTime, text } from "../trains/board.js";
import { crsPattern, plainStationName, type StationBoardSettings, type StationName } from "./settings.js";

export type StationDeparture = { due: string; expected: string; platform: string | null; destination: string | null; via: string | null; operator: string | null; cancelled: boolean; reason: string | null };

export type StationBoard = { station: string; name: string; at: string; departures: StationDeparture[]; buses: number; messages: string[]; platforms: boolean | null };

export type StationAsk = { crs: string } | { why: "unknown"; names: string[] };

export type BoardRead = { board: StationBoard } | { why: "busy" | "failed"; error: string };

export type StationBoardsLog = (facts: Record<string, number | string | boolean>, line: string) => void;

export type StationBoards = {
  names: () => StationName[];
  resolve: (asked: string) => StationAsk;
  read: (crs: string) => Promise<BoardRead>;
  show: (crs: string) => void;
  shown: (guest: boolean) => string | null;
  hold: () => (() => void) | null;
  home: () => string | null;
};

export const stationBoardRows = 10;
export const stationKeptMs = 30_000;
export const mostStationsKept = 8;
export const mostAsksAnHour = 240;
export const shownKeptMs = 15 * 60_000;
export const mostAskedChars = 60;

export function resolveStation(asked: string, names: readonly StationName[]): StationAsk {
  const plain = plainStationName(asked.slice(0, mostAskedChars + 1));
  const known = names.map((one) => one.name);
  if (asked.length > mostAskedChars) return { why: "unknown", names: known };
  const named = names.find((one) => plainStationName(one.name) === plain || plainStationName(one.name) === plain.replace(/ station$/, ""));
  if (named !== undefined) return { crs: named.crs };
  const code = asked.trim().toUpperCase();
  if (/^[A-Za-z]{3}$/.test(asked.trim()) && crsPattern.test(code)) return { crs: code };
  return { why: "unknown", names: known };
}

function destinationsOf(value: unknown): { destination: string | null; via: string | null } {
  const list = Array.isArray(value) ? value : typeof value === "object" && value !== null && Array.isArray((value as Record<string, unknown>).location) ? ((value as Record<string, unknown>).location as unknown[]) : [];
  const places = list.flatMap((item) => (typeof item === "object" && item !== null ? [item as Record<string, unknown>] : [])).slice(0, 3);
  const names = places.flatMap((place) => {
    const name = text(place.locationName, 40);
    return name === null ? [] : [name];
  });
  const via = places.map((place) => text(place.via, 40)).find((one) => one !== null) ?? null;
  return { destination: names.length === 0 ? null : names.join(" & ").slice(0, 80), via };
}

function stationDepartureOf(value: unknown): StationDeparture | null {
  if (typeof value !== "object" || value === null) return null;
  const fields = value as Record<string, unknown>;
  const due = text(fields.std, 10);
  const shown = text(fields.etd, 20);
  if (due === null || shown === null || !/^\d{2}:\d{2}$/.test(due)) return null;
  const expected = onTime(shown);
  const cancelled = fields.isCancelled === true || expected.toLowerCase() === "cancelled";
  return { due, expected, platform: text(fields.platform, 4), ...destinationsOf(fields.destination), operator: text(fields.operator, 40), cancelled, reason: text(cancelled ? fields.cancelReason : (fields.delayReason ?? null), 200) };
}

export function readStationBoard(body: unknown, crs: string, at: Date, rows = stationBoardRows): StationBoard {
  if (typeof body !== "object" || body === null || Array.isArray(body)) throw new Error("the reply wasn't a departure board");
  const fields = body as Record<string, unknown>;
  if (fields.crs !== crs) throw new Error("the reply wasn't that station's departure board");
  const services = fields.trainServices ?? null;
  const list = Array.isArray(services) ? services : typeof services === "object" && services !== null && Array.isArray((services as Record<string, unknown>).service) ? ((services as Record<string, unknown>).service as unknown[]) : services === null ? [] : null;
  if (list === null) throw new Error("the reply's trains weren't a list");
  const generated = typeof fields.generatedAt === "string" && !Number.isNaN(Date.parse(fields.generatedAt)) ? new Date(fields.generatedAt) : at;
  return {
    station: crs,
    name: text(fields.locationName, 40) ?? crs,
    at: generated.toISOString(),
    departures: list.flatMap((item) => {
      const departure = stationDepartureOf(item);
      return departure === null ? [] : [departure];
    }).slice(0, rows),
    buses: Array.isArray(fields.busServices) ? fields.busServices.length : 0,
    messages: messagesOf(fields.nrccMessages),
    platforms: typeof fields.platformAvailable === "boolean" ? fields.platformAvailable : null,
  };
}

export function stationBoardUrl(boardUrl: string, crs: string, rows = stationBoardRows): string {
  if (!crsPattern.test(crs)) throw new Error("a station code is three capital letters");
  return `${boardUrl}/${crs}?numRows=${rows}`;
}

export function createStationBoards(settings: StationBoardSettings, deps: { fetcher?: typeof fetch; clock?: () => number; log?: StationBoardsLog; ms?: number } = {}): StationBoards {
  const clock = deps.clock ?? (() => Date.now());
  const log = deps.log ?? (() => {});
  const kept = new Map<string, { at: number; answer: Promise<BoardRead> }>();
  let asks: number[] = [];
  let shownStation: { crs: string; at: number } | null = null;

  async function ask(crs: string, at: number): Promise<BoardRead> {
    const started = performance.now();
    try {
      const body = await askBoard({ url: stationBoardUrl(settings.boardUrl, crs), key: settings.key, name: "the board", setting: "TRAINS_BOARD_URL" }, undefined, deps.fetcher ?? fetch, deps.ms ?? boardMs);
      const board = readStationBoard(body, crs, new Date(at));
      log({ outcome: "ok", ms: Math.round(performance.now() - started), trains: board.departures.length, messages: board.messages.length, kept: kept.size, asksThisHour: asks.length }, "read a station's departure board");
      return { board };
    } catch (error) {
      log({ outcome: "failed", ms: Math.round(performance.now() - started), kept: kept.size, asksThisHour: asks.length }, "read a station's departure board");
      return { why: "failed", error: error instanceof Error ? error.message : "no reason given" };
    }
  }

  const shownNow = () => {
    const at = clock();
    if (shownStation !== null && (at < shownStation.at || at - shownStation.at >= shownKeptMs)) shownStation = null;
    return shownStation;
  };

  return {
    names: () => settings.names.map((one) => ({ ...one })),
    resolve: (asked) => resolveStation(asked, settings.names),
    read: (crs) => {
      if (!crsPattern.test(crs)) return Promise.resolve({ why: "failed", error: "a station code is three capital letters" });
      const at = clock();
      const held = kept.get(crs);
      if (held !== undefined && at >= held.at && at - held.at < stationKeptMs) return held.answer;
      asks = asks.filter((one) => one <= at && at - one < 3_600_000);
      if (asks.length >= mostAsksAnHour) {
        log({ outcome: "busy", asksThisHour: asks.length }, "read a station's departure board");
        return Promise.resolve({ why: "busy", error: `the hub has already asked for ${mostAsksAnHour} boards in the last hour, so try again later` });
      }
      asks.push(at);
      const answer = ask(crs, at);
      kept.delete(crs);
      kept.set(crs, { at, answer });
      for (const [code, one] of kept) if (kept.size > mostStationsKept || at < one.at || at - one.at >= stationKeptMs) if (code !== crs) kept.delete(code);
      return answer;
    },
    show: (crs) => {
      if (crsPattern.test(crs)) shownStation = { crs, at: clock() };
    },
    shown: (guest) => shownNow()?.crs ?? (guest || settings.home === "" ? null : settings.home),
    hold: () => {
      let held = shownNow();
      if (held === null) return null;
      return () => {
        held = shownNow() ?? held;
        if (held !== null) shownStation = { crs: held.crs, at: clock() };
      };
    },
    home: () => (settings.home === "" ? null : settings.home),
  };
}
