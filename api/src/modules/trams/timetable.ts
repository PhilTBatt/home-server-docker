import { londonShiftMs } from "../../london.js";
import { chmod, mkdir, open, readFile, rename, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { dataDir } from "../modes/setup.js";
import { clockText, londonNow } from "../trains/alerts.js";
import type { Tram, TramBoard, TramsView } from "./board.js";
import { buildTimetable, mostServiceDates, type Service, type Timetable, type TimetableWay } from "./gtfs.js";
import { isNetwork, type NetworkFacts } from "./network.js";
import { isPlaceWays, samePlaces } from "./places.js";
import type { StopPair, TimetableSettings } from "./settings.js";
import { entryLines, entryNamed, zipEntries } from "./zip.js";

export type TimetableLog = { info?: (facts: Record<string, number | string>, line: string) => void; warn?: (facts: Record<string, number | string>, line: string) => void };

export type TramTimetable = { refresh(now?: Date): Promise<boolean>; view(now?: Date): Promise<TramsView>; stops(): Promise<string[]>; timetable?(): Promise<Timetable> };

export const timetableFolder = "tram-timetable";
export const timetableFile = "timetable.json";
export const downloadFile = "download.zip.part";
export const everyMs = 7 * 86_400_000;
export const retryMs = 6 * 3_600_000;
export const staleTimetableMs = 15 * 86_400_000;
export const downloadMs = 10 * 60_000;
export const mostDownloadBytes = 500_000_000;
export const mostFileBytes = 20_000_000;
export const aheadMinutes = 180;
export const timetableRows = 20;
export const firstTryMs = 60_000;
export const checkMs = 3_600_000;

export const noStops = "Set TRAMS_FROM and TRAMS_TO in api/.env to two of the names GET /trams/stops lists";

export const notYet = "The tram timetable hasn't been downloaded yet: the hub fetches it from TfGM a minute after it starts and every week after that";

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isDates(value: unknown): value is string[] {
  return Array.isArray(value) && value.length <= mostServiceDates && value.every((one) => typeof one === "string" && /^\d{8}$/.test(one));
}

function isService(value: unknown): value is Service {
  return isObject(value) && typeof value.days === "string" && /^[01]{7}$/.test(value.days) && typeof value.start === "string" && /^\d{8}$/.test(value.start) && typeof value.end === "string" && /^\d{8}$/.test(value.end) && isDates(value.plus) && isDates(value.minus);
}

function isWay(value: unknown): value is TimetableWay | null {
  if (value === null) return true;
  if (!isObject(value) || typeof value.from !== "string" || typeof value.to !== "string" || !isObject(value.found) || typeof value.found.from !== "number" || typeof value.found.to !== "number" || !Array.isArray(value.trams)) return false;
  return value.trams.every((tram) => Array.isArray(tram) && tram.length === 3 && typeof tram[0] === "string" && Number.isInteger(tram[1]) && tram[1] >= 0 && tram[1] < 2880 && typeof tram[2] === "string" && tram[2].length <= 60);
}

export function isTimetable(value: unknown): value is Timetable {
  if (!isObject(value) || value.version !== 1 || typeof value.built !== "string" || !Number.isFinite(Date.parse(value.built)) || !isObject(value.services) || !Array.isArray(value.stops) || typeof value.trips !== "number") return false;
  return Object.values(value.services).every(isService) && isWay(value.out) && isWay(value.home) && value.stops.every((one) => typeof one === "string") && (value.network === undefined || isNetwork(value.network)) && (value.places === undefined || isPlaceWays(value.places));
}

function samePair(way: TimetableWay | null, pair: StopPair | null): boolean {
  if (way === null || pair === null) return way === pair;
  return way.from.toLowerCase() === pair.from.toLowerCase() && way.to.toLowerCase() === pair.to.toLowerCase();
}

export function matches(timetable: Timetable, settings: Pick<TimetableSettings, "out" | "home" | "network" | "places">): boolean {
  return samePair(timetable.out, settings.out) && samePair(timetable.home, settings.home) && (timetable.network !== undefined) === (settings.network === true) && samePlaces(timetable.places, settings.places);
}

function compact(day: string): string {
  return day.replaceAll("-", "");
}

function dayFrom(day: string, days: number): string {
  return new Date(Date.parse(`${day}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

const londonSeconds = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });

export function londonOffsetMs(at: number): number {
  const shift = londonShiftMs(at);
  if (shift !== null) return shift;
  const parts = londonSeconds.formatToParts(new Date(at));
  const part = (type: string) => Number(parts.find((one) => one.type === type)?.value ?? "0");
  return Date.UTC(part("year"), part("month") - 1, part("day"), part("hour"), part("minute"), part("second")) - Math.floor(at / 1000) * 1000;
}

export function serviceDayStart(day: string): number {
  const noon = Date.parse(`${day}T12:00:00Z`);
  return noon - londonOffsetMs(noon) - 12 * 3_600_000;
}

function weekdayOf(day: string): number {
  return (new Date(Date.parse(`${day}T12:00:00Z`)).getUTCDay() + 6) % 7;
}

export function runs(service: Service | undefined, day: string): boolean {
  if (service === undefined) return false;
  const date = compact(day);
  if (service.plus.includes(date)) return true;
  if (service.minus.includes(date)) return false;
  return date >= service.start && date <= service.end && service.days[weekdayOf(day)] === "1";
}

export function nextTrams(timetable: Timetable, way: TimetableWay, now: Date, most = timetableRows, ahead = aheadMinutes): Tram[] {
  const { day } = londonNow(now);
  const minuteNow = Math.floor(now.getTime() / 60_000) * 60_000;
  const starts = [-1, 0, 1].map((days) => dayFrom(day, days)).map((runDay) => ({ runDay, start: serviceDayStart(runDay) }));
  const seen = new Set<string>();
  const found: { tram: Tram; wait: number }[] = [];
  for (const [service, at, destination] of way.trams) {
    const facts = timetable.services[service];
    for (const { runDay, start } of starts) {
      const leavesAt = start + at * 60_000;
      const wait = Math.round((leavesAt - minuteNow) / 60_000);
      if (wait < 0 || wait > ahead || !runs(facts, runDay)) continue;
      const leaves = clockText(londonNow(new Date(leavesAt)).minutes);
      const key = `${destination.toLowerCase()} ${leavesAt}`;
      if (seen.has(key)) continue;
      seen.add(key);
      found.push({ tram: { leaves, inMinutes: wait, destination, platform: null, status: null, carriages: null }, wait });
    }
  }
  return found.sort((a, b) => a.wait - b.wait || a.tram.destination.localeCompare(b.tram.destination)).slice(0, most).map((one) => one.tram);
}

function messageOf(way: TimetableWay, setting: { from: string; to: string }): string | null {
  const missing = [way.found.from === 0 ? setting.from : null, way.found.to === 0 ? setting.to : null].filter((one) => one !== null);
  if (missing.length === 0) return null;
  return `${missing.join(" and ")} ${missing.length === 1 ? "isn't a tram stop" : "aren't tram stops"} in TfGM's timetable: GET /trams/stops lists the names it uses`;
}

export function boardOfTimetable(timetable: Timetable, way: TimetableWay, names: { from: string; to: string }, now: Date): TramBoard {
  const stale = now.getTime() - Date.parse(timetable.built) > staleTimetableMs;
  return { from: way.from, to: way.to, trams: nextTrams(timetable, way, now), message: messageOf(way, names), updated: timetable.built, stale, scheduled: true };
}

export function lastServiceDay(timetable: Timetable): string | null {
  const days = Object.values(timetable.services).flatMap((service) => [service.days.includes("1") ? service.end : "", ...service.plus]);
  const last = days.reduce((latest, one) => (one > latest ? one : latest), "");
  return last === "" ? null : `${last.slice(0, 4)}-${last.slice(4, 6)}-${last.slice(6, 8)}`;
}

export function viewOfTimetable(timetable: Timetable, change: number, now: Date, tried: { at: string | null; failed: string | null } = { at: null, failed: null }): TramsView {
  if (timetable.out === null || timetable.home === null) throw new Error(noStops);
  const out = boardOfTimetable(timetable, timetable.out, { from: "TRAMS_FROM", to: "TRAMS_TO" }, now);
  const home = boardOfTimetable(timetable, timetable.home, { from: "TRAMS_HOME_FROM", to: "TRAMS_HOME_TO" }, now);
  return { at: now.toISOString(), change, out, home, scheduled: true, timetable: { built: timetable.built, runsUntil: lastServiceDay(timetable), tried: tried.at, failed: tried.failed } };
}

function reasonOf(error: unknown): string {
  const message = error instanceof Error ? error.message : "";
  return /^(the timetable|TfGM|the download)/.test(message) ? message : "the timetable couldn't be read";
}

export async function download(settings: Pick<TimetableSettings, "url">, file: string, fetcher: typeof fetch = fetch, ms = downloadMs, most = mostDownloadBytes): Promise<number> {
  let response: Response;
  const signal = AbortSignal.timeout(ms);
  try {
    response = await fetcher(settings.url, { headers: { accept: "application/zip" }, redirect: "error", signal });
  } catch (error) {
    const cause = error instanceof Error && error.cause instanceof Error ? error.cause.message : "";
    if (cause.includes("redirect")) throw new Error("TfGM's timetable address redirected somewhere else, so check TRAM_TIMETABLE_URL");
    throw new Error(`TfGM couldn't be reached (${error instanceof Error && error.name === "TimeoutError" ? `no answer within ${ms / 60_000} minutes` : "no connection"})`);
  }
  if (!response.ok || response.body === null) {
    await response.body?.cancel();
    throw new Error(response.status === 404 ? "TfGM replied 404, so check TRAM_TIMETABLE_URL" : `TfGM replied ${response.status}`);
  }
  const length = Number(response.headers.get("content-length") ?? "0");
  if (length > most) {
    await response.body.cancel();
    throw new Error(`the download is over ${most / 1_000_000} MB`);
  }
  const handle = await open(file, "w", 0o600);
  let bytes = 0;
  try {
    for await (const chunk of response.body) {
      bytes += chunk.length;
      if (bytes > most) throw new Error(`the download is over ${most / 1_000_000} MB`);
      await handle.write(chunk);
    }
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("the download")) throw error;
    throw new Error(`TfGM couldn't be reached (${error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError") ? `the download took over ${ms / 60_000} minutes` : "the download was cut off"})`);
  } finally {
    await handle.close();
  }
  return bytes;
}

export async function readZip(file: string, settings: Pick<TimetableSettings, "out" | "home" | "network" | "places">, now: Date, told?: (facts: NetworkFacts) => void): Promise<Timetable> {
  const entries = await zipEntries(file);
  return buildTimetable(
    (name) => {
      const entry = entryNamed(entries, name);
      return entry === null ? null : entryLines(file, entry);
    },
    settings,
    now,
    settings.network === true,
    told,
  );
}

export function createTramTimetable(options: { settings: TimetableSettings; dir?: string; fetcher?: typeof fetch; log?: TimetableLog; clock?: () => number }): TramTimetable {
  const folder = join(options.dir ?? dataDir, timetableFolder);
  const file = join(folder, timetableFile);
  const part = join(folder, downloadFile);
  const clock = options.clock ?? Date.now;
  let loaded: { at: number; timetable: Timetable } | null = null;
  let tried: { at: number; failed: string | null } | null = null;
  let running: Promise<boolean> | null = null;
  const load = async (): Promise<Timetable | null> => {
    let changed: number;
    try {
      const facts = await stat(file);
      if (facts.size > mostFileBytes) return null;
      changed = facts.mtimeMs;
    } catch {
      return null;
    }
    if (loaded !== null && loaded.at === changed) return loaded.timetable;
    let value: unknown;
    try {
      value = JSON.parse(await readFile(file, "utf8"));
    } catch {
      return null;
    }
    if (!isTimetable(value) || !matches(value, options.settings)) return null;
    loaded = { at: changed, timetable: value };
    return value;
  };
  const due = async (now: number): Promise<boolean> => {
    if (tried !== null && tried.failed !== null && now - tried.at < retryMs) return false;
    const timetable = await load();
    return timetable === null || now - Date.parse(timetable.built) >= everyMs;
  };
  const fetchNow = async (now: Date): Promise<boolean> => {
    const started = clock();
    await mkdir(folder, { recursive: true, mode: 0o700 });
    try {
      const bytes = await download(options.settings, part, options.fetcher);
      const timetable = await readZip(part, options.settings, now, (facts) => options.log?.info?.({ step: "network", ...facts }, "tram network kept"));
      const temporary = `${file}.${process.pid}.tmp`;
      const handle = await open(temporary, "w", 0o600);
      try {
        await handle.writeFile(`${JSON.stringify(timetable)}\n`);
      } finally {
        await handle.close();
      }
      await chmod(temporary, 0o600);
      await rename(temporary, file);
      tried = { at: now.getTime(), failed: null };
      options.log?.info?.({ step: "downloaded", bytes, trips: timetable.trips, out: timetable.out?.trams.length ?? 0, home: timetable.home?.trams.length ?? 0, ...(timetable.places === undefined ? {} : { places: timetable.places.length }), ms: Math.round(clock() - started) }, "tram timetable downloaded");
      return true;
    } catch (error) {
      tried = { at: now.getTime(), failed: reasonOf(error) };
      options.log?.warn?.({ step: "failed", ms: Math.round(clock() - started) }, "tram timetable download failed");
      return false;
    } finally {
      await rm(part, { force: true });
    }
  };
  return {
    async refresh(now = new Date()) {
      if (running !== null) return running;
      running = due(now.getTime())
        .then((go) => (go ? fetchNow(now) : false))
        .finally(() => {
          running = null;
        });
      return running;
    },
    async view(now = new Date()) {
      const timetable = await load();
      if (timetable === null) throw new Error(tried?.failed === null || tried === null ? notYet : `${notYet}. The last try failed: ${tried.failed}`);
      return viewOfTimetable(timetable, options.settings.change, now, { at: tried === null ? null : new Date(tried.at).toISOString(), failed: tried?.failed ?? null });
    },
    async timetable() {
      const timetable = await load();
      if (timetable === null) throw new Error(tried?.failed === null || tried === null ? notYet : `${notYet}. The last try failed: ${tried.failed}`);
      return timetable;
    },
    async stops() {
      const timetable = await load();
      if (timetable === null) throw new Error(tried?.failed === null || tried === null ? notYet : `${notYet}. The last try failed: ${tried.failed}`);
      return timetable.stops;
    },
  };
}

export function tramsFrom(live: (() => Promise<TramsView>) | undefined, timetable: TramTimetable | undefined): (() => Promise<TramsView>) | undefined {
  if (timetable === undefined) return live;
  if (live === undefined) return () => timetable.view();
  return () => live().catch(() => timetable.view());
}
