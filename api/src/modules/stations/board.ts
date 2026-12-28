import { clockMinutes, londonNow } from "../trains/alerts.js";
import { askBoard, boardMs, isBus, messagesOf, onTime, text, trainsAndBuses } from "../trains/board.js";
import { crsPattern, plainStationName, type StationBoardSettings, type StationName } from "./settings.js";

export type StationDeparture = { due: string; expected: string; platform: string | null; destination: string | null; via: string | null; operator: string | null; cancelled: boolean; reason: string | null; bus?: true };

export type StationBoard = { station: string; name: string; at: string; departures: StationDeparture[]; busDepartures?: StationDeparture[]; buses: number; messages: string[]; platforms: boolean | null };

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
  whole: (crs: string) => Promise<BoardRead>;
  towards: (crs: string, to: string) => Promise<BoardRead>;
  nameOf: (crs: string) => string | null;
  worked: (crs: string) => number | null;
  back: () => number | null;
  recent: () => AskedStation[];
};

export type AskedStation = { crs: string; name: string; at: number | null; next: string | null };

export const stationBoardRows = 10;
export const stationKeptMs = 30_000;
export const mostStationsKept = 8;
export const mostAsksAnHour = 240;
export const shownKeptMs = 15 * 60_000;
export const wholeBoardRows = 60;
export const wholeRestMs = 3_600_000;
export const failedRestMs = 5 * 60_000;
export const towardsKeptMs = 2 * 60_000;
export const mostRecent = 3;
export const mostNamesKept = 60;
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

function stationDepartureOf(value: unknown, bus: boolean): StationDeparture | null {
  if (typeof value !== "object" || value === null) return null;
  const fields = value as Record<string, unknown>;
  const due = text(fields.std, 10);
  const shown = text(fields.etd, 20);
  if (due === null || shown === null || !/^\d{2}:\d{2}$/.test(due)) return null;
  const expected = onTime(shown);
  const cancelled = fields.isCancelled === true || expected.toLowerCase() === "cancelled";
  return { due, expected, platform: bus ? null : text(fields.platform, 4), ...destinationsOf(fields.destination), operator: text(fields.operator, 40), cancelled, reason: text(cancelled ? fields.cancelReason : (fields.delayReason ?? null), 200), ...(bus ? { bus: true as const } : {}) };
}

export function readStationBoard(body: unknown, crs: string, at: Date, rows = stationBoardRows): StationBoard {
  if (typeof body !== "object" || body === null || Array.isArray(body)) throw new Error("the reply wasn't a departure board");
  const fields = body as Record<string, unknown>;
  if (fields.crs !== crs) throw new Error("the reply wasn't that station's departure board");
  const list = trainsAndBuses(fields);
  if (list === null) throw new Error("the reply's trains weren't a list");
  const departuresOf = (services: unknown[], bus: boolean) => services.flatMap((item) => {
    const departure = stationDepartureOf(item, bus || isBus(item));
    return departure === null ? [] : [departure];
  }).slice(0, rows);
  const busDepartures = departuresOf(list.buses, true);
  const generated = typeof fields.generatedAt === "string" && !Number.isNaN(Date.parse(fields.generatedAt)) ? new Date(fields.generatedAt) : at;
  return {
    station: crs,
    name: text(fields.locationName, 40) ?? crs,
    at: generated.toISOString(),
    departures: departuresOf(list.trains, false),
    ...(busDepartures.length === 0 ? {} : { busDepartures }),
    buses: list.buses.length,
    messages: messagesOf(fields.nrccMessages),
    platforms: typeof fields.platformAvailable === "boolean" ? fields.platformAvailable : null,
  };
}

export function stationBoardUrl(boardUrl: string, crs: string, rows = stationBoardRows): string {
  if (!crsPattern.test(crs)) throw new Error("a station code is three capital letters");
  return `${boardUrl}/${crs}?numRows=${rows}`;
}

export function stationTowardsUrl(boardUrl: string, crs: string, to: string): string {
  if (!crsPattern.test(to)) throw new Error("a station code is three capital letters");
  return `${stationBoardUrl(boardUrl, crs)}&filterCrs=${to}&filterType=to`;
}

export function createStationBoards(settings: StationBoardSettings, deps: { fetcher?: typeof fetch; clock?: () => number; log?: StationBoardsLog; ms?: number } = {}): StationBoards {
  const clock = deps.clock ?? (() => Date.now());
  const log = deps.log ?? (() => {});
  const kept = new Map<string, { at: number; answer: Promise<BoardRead> }>();
  const wholeKept = new Map<string, { at: number; answer: Promise<BoardRead> }>();
  const towardsKept = new Map<string, { at: number; answer: Promise<BoardRead> }>();
  const learnt = new Map<string, { name: string; at: number; next: string | null }>();
  const recent = new Map<string, { at: number; day: string }>();
  let asks: number[] = [];
  let shownStation: { crs: string; at: number } | null = null;
  let wholeRests = 0;

  const learn = (crs: string, board: StationBoard, at: number, everything: boolean) => {
    const before = learnt.get(crs);
    learnt.delete(crs);
    learnt.set(crs, { name: board.name, at, next: everything ? (board.departures.find((one) => !one.cancelled)?.due ?? null) : (before?.next ?? null) });
    while (learnt.size > mostNamesKept) learnt.delete(learnt.keys().next().value as string);
  };

  async function ask(crs: string, at: number, url: string, rows: number, everything: boolean): Promise<BoardRead> {
    const started = performance.now();
    try {
      const body = await askBoard({ url, key: settings.key, name: "the board", setting: "TRAINS_BOARD_URL" }, undefined, deps.fetcher ?? fetch, deps.ms ?? boardMs);
      const board = readStationBoard(body, crs, new Date(at), rows);
      learn(crs, board, at, everything);
      log({ outcome: "ok", ms: Math.round(performance.now() - started), trains: board.departures.length, messages: board.messages.length, kept: kept.size, asksThisHour: asks.length }, "read a station's departure board");
      return { board };
    } catch (error) {
      log({ outcome: "failed", ms: Math.round(performance.now() - started), kept: kept.size, asksThisHour: asks.length }, "read a station's departure board");
      return { why: "failed", error: error instanceof Error ? error.message : "no reason given" };
    }
  }

  const asksNow = (at: number) => (asks = asks.filter((one) => one <= at && at - one < 3_600_000));

  const keptRead = (store: typeof kept, key: string, keptMs: number, fresh: (at: number) => Promise<BoardRead>): Promise<BoardRead> => {
    const at = clock();
    const held = store.get(key);
    if (held !== undefined && at >= held.at && at - held.at < keptMs) return held.answer;
    if (asksNow(at).length >= mostAsksAnHour) {
      log({ outcome: "busy", asksThisHour: asks.length }, "read a station's departure board");
      return Promise.resolve({ why: "busy", error: `the hub has already asked for ${mostAsksAnHour} boards in the last hour, so try again later` });
    }
    asks.push(at);
    const answer = fresh(at);
    store.delete(key);
    store.set(key, { at, answer });
    for (const [code, one] of store) if (store.size > mostStationsKept || at < one.at || at - one.at >= keptMs) if (code !== key) store.delete(code);
    return answer;
  };

  const notACode = (): Promise<BoardRead> => Promise.resolve({ why: "failed", error: "a station code is three capital letters" });
  const read = (crs: string) => (crsPattern.test(crs) ? keptRead(kept, crs, stationKeptMs, (at) => ask(crs, at, stationBoardUrl(settings.boardUrl, crs), stationBoardRows, true)) : notACode());

  const shownNow = () => {
    const at = clock();
    if (shownStation !== null && (at < shownStation.at || at - shownStation.at >= shownKeptMs)) shownStation = null;
    return shownStation;
  };

  return {
    names: () => settings.names.map((one) => ({ ...one })),
    resolve: (asked) => resolveStation(asked, settings.names),
    read,
    whole: async (crs) => {
      if (!crsPattern.test(crs)) return notACode();
      if (clock() < wholeRests) return read(crs);
      const found = await keptRead(wholeKept, crs, stationKeptMs, (at) => ask(crs, at, stationBoardUrl(settings.boardUrl, crs, wholeBoardRows), wholeBoardRows, true));
      if ("board" in found || found.why === "busy") return found;
      const plain = await read(crs);
      if ("board" in plain || plain.why === "failed") wholeRests = clock() + ("board" in plain ? wholeRestMs : failedRestMs);
      return plain;
    },
    towards: (crs, to) => (crsPattern.test(crs) && crsPattern.test(to) ? keptRead(towardsKept, `${crs} ${to}`, towardsKeptMs, (at) => ask(crs, at, stationTowardsUrl(settings.boardUrl, crs, to), stationBoardRows, false)) : notACode()),
    nameOf: (crs) => learnt.get(crs)?.name ?? settings.names.find((one) => one.crs === crs)?.name ?? null,
    worked: (crs) => learnt.get(crs)?.at ?? null,
    back: () => (asksNow(clock()).length < mostAsksAnHour ? null : asks[0] + 3_600_000),
    recent: () => {
      const { day, minutes } = londonNow(new Date(clock()));
      for (const [crs, one] of recent) if (one.day !== day) recent.delete(crs);
      const asked = [...recent].sort((a, b) => b[1].at - a[1].at).map(([crs, one]) => ({ crs, at: one.at as number | null }));
      const others = settings.names.filter((one) => !asked.some((each) => each.crs === one.crs)).map((one) => ({ crs: one.crs, at: null }));
      return [...asked, ...others].slice(0, mostRecent).map(({ crs, at }) => {
        const known = learnt.get(crs);
        const next = known?.next ?? null;
        const ahead = next === null ? -1 : ((clockMinutes(next) ?? 0) - minutes + 1440) % 1440;
        return { crs, name: settings.names.find((one) => one.crs === crs)?.name ?? known?.name ?? crs, at, next: known !== undefined && clock() - known.at < shownKeptMs && ahead >= 0 && ahead <= 120 ? next : null };
      });
    },
    show: (crs) => {
      if (!crsPattern.test(crs)) return;
      const at = clock();
      shownStation = { crs, at };
      recent.set(crs, { at, day: londonNow(new Date(at)).day });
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
