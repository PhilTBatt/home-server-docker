import { appendFile, chmod, mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { isObject, SourceFailed } from "../network/ask.js";
import { londonNow } from "../trains/alerts.js";
import { fetchMetOffice, metOfficeBase, metOfficeWhy, nowFrom } from "./metoffice.js";
import { fetchOpenMeteo, oneDecimal, openMeteoBase, openMeteoWhy } from "./openmeteo.js";
import { sourcesOf, type ForecastSettings } from "./settings.js";
import { skyWords } from "./sky.js";
import type { Fetched, Forecast, ForecastCompare, ForecastDay, ForecastHour, ForecastRead, ForecastSourceName, LeadGap, SourceForecast } from "./types.js";
import { sinceWords } from "./ahead.js";
import { createPastWeather } from "./past.js";
import { cutWhole } from "../../unseen.js";

export type ForecastFacts = Record<string, number | string>;
export type ForecastOptions = {
  fetcher?: typeof fetch;
  now?: () => number;
  log?: (facts: ForecastFacts) => void;
  folder?: string;
  openMeteoBase?: string;
  metOfficeBase?: string;
};

export const everyMs = 15 * 60_000;
export const staleAfterMs = 60 * 60_000;
export const hoursShown = 48;
export const daysShown = 7;
export const leads = [1, 3, 6, 12, 24] as const;
export const keepDays = 30;
export const mostSummary = 120;
export const mostFileBytes = 4 * 1024 * 1024;
export const trackerFolder = "/data/forecast";
export const rainLikely = 60;
export const rainUnlikely = 20;
export const leadSlackMs = 15 * 60_000;
export const pauseAfterRefusalMs = 60 * 60_000;
export const lastFile = "last.json";
const hourMs = 3_600_000;

export const credits: Readonly<Record<ForecastSourceName, string>> = {
  openmeteo: "Weather data by Open-Meteo.com",
  metoffice: "Contains Met Office data",
};

export const compareNote = "How far apart the two forecasts were for hours that have passed. This shows how much they disagree, not which is right.";

export const forecastWhys = {
  waiting: "The hub hasn't asked yet",
} as const;

export type Kept = { fetched: Fetched; at: number } | null;
export type Slot = { state: "ok" | "failed" | "waiting"; why: string | null; kept: Kept };

function hourStart(at: number): number {
  return Math.floor(at / hourMs) * hourMs;
}

function shownNow(fetched: Fetched, at: number): ForecastHour | null {
  if (fetched.now !== null && at - Date.parse(fetched.now.at) < hourMs && Date.parse(fetched.now.at) <= at + hourMs) return fetched.now;
  return nowFrom(fetched.hours, at);
}

export function viewOf(source: ForecastSourceName, slot: Slot, at: number): SourceForecast {
  const kept = slot.kept;
  if (kept === null) return { source, state: slot.state, why: slot.why, fetchedAt: null, stale: false, now: null, hours: [], days: [] };
  const from = hourStart(at);
  const today = londonNow(new Date(at)).day;
  return {
    source,
    state: slot.state,
    why: slot.why,
    fetchedAt: new Date(kept.at).toISOString(),
    stale: at - kept.at > staleAfterMs,
    now: shownNow(kept.fetched, at),
    hours: kept.fetched.hours.filter((hour) => Date.parse(hour.at) >= from).slice(0, hoursShown),
    days: kept.fetched.days.filter((day) => day.date >= today).slice(0, daysShown),
  };
}

function clock(at: string): string {
  const minutes = londonNow(new Date(at)).minutes;
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

function degrees(value: number): string {
  return `${Math.round(value) === 0 ? 0 : Math.round(value)}\u00b0C`;
}

export function summaryOf(view: SourceForecast, at = Date.now()): string | null {
  if (view.now === null && view.days.length === 0) return null;
  const parts: string[] = [];
  if (view.now !== null) {
    const sky = view.now.sky === "unknown" ? null : skyWords[view.now.sky];
    if (view.now.temp !== null) parts.push(sky === null ? `${degrees(view.now.temp)} now` : `${degrees(view.now.temp)} and ${sky} now`);
    else if (sky !== null) parts.push(`${sky} now`);
  }
  const next = view.hours.slice(0, 12);
  const wet = next.find((hour) => hour.rainChance !== null && hour.rainChance >= rainLikely);
  if (wet !== undefined) parts.push(next.indexOf(wet) === 0 ? `rain likely now (${wet.rainChance}%)` : `rain likely from ${clock(wet.at)} (${wet.rainChance}%)`);
  else if (next.length >= 6 && next.every((hour) => hour.rainChance !== null && hour.rainChance < rainUnlikely)) parts.push("dry for the next few hours");
  const today: ForecastDay | undefined = view.days[0];
  if (today !== undefined && (today.high !== null || today.low !== null)) parts.push([today.high === null ? "" : `high ${degrees(today.high)}`, today.low === null ? "" : `low ${degrees(today.low)}`].filter((one) => one !== "").join(", "));
  if (view.stale && view.fetchedAt !== null) parts.push(`forecast from ${sinceWords(view.fetchedAt, new Date(at))}`);
  if (parts.length === 0) return null;
  let line = parts.join("; ");
  line = line.charAt(0).toUpperCase() + line.slice(1);
  return line.length <= mostSummary ? line : `${cutWhole(line, mostSummary - 1).trimEnd()}\u2026`;
}

export function chosenOf(names: ForecastSourceName[], views: SourceForecast[]): ForecastSourceName {
  if (names.length === 1) return names[0];
  const first = views.find((view) => view.source === "openmeteo");
  const other = views.find((view) => view.source === "metoffice");
  if (first !== undefined && first.state === "failed" && other !== undefined && other.state === "ok") return "metoffice";
  if (first !== undefined && first.state === "waiting" && first.fetchedAt === null && other !== undefined && other.fetchedAt !== null) return "metoffice";
  return "openmeteo";
}

export function creditOf(names: ForecastSourceName[]): string {
  return names.map((name) => credits[name]).join(" \u00b7 ");
}

type Pair = { temp: number | null; rain: number | null };
type Line = { t: "f"; made: string; hour: string; lead: number; openmeteo: Pair; metoffice: Pair };

const isoPattern = /^\d{4}-\d\d-\d\dT\d\d:00:00\.000Z$/;
const dayFile = /^(\d{4}-\d\d-\d\d)\.jsonl$/;

function numberOrNull(value: unknown, low: number, high: number): number | null | undefined {
  if (value === null) return null;
  return typeof value === "number" && Number.isFinite(value) && value >= low && value <= high ? value : undefined;
}

function pairOf(value: unknown): Pair | null {
  if (!isObject(value)) return null;
  const temp = numberOrNull(value.temp, -90, 60);
  const rain = numberOrNull(value.rain, 0, 100);
  return temp === undefined || rain === undefined ? null : { temp, rain };
}

export function readLine(text: string): Line | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(value) || typeof value.hour !== "string" || !isoPattern.test(value.hour)) return null;
  if (value.t !== "f" || typeof value.made !== "string" || !Number.isFinite(Date.parse(value.made)) || !leads.some((lead) => lead === value.lead)) return null;
  const openmeteo = pairOf(value.openmeteo);
  const metoffice = pairOf(value.metoffice);
  return openmeteo === null || metoffice === null ? null : { t: "f", made: value.made, hour: value.hour, lead: value.lead as number, openmeteo, metoffice };
}

function pairAt(fetched: Fetched, hour: string): Pair | null {
  const found = fetched.hours.find((one) => one.at === hour);
  return found === undefined ? null : { temp: found.temp, rain: found.rainChance };
}

export function trackerLines(openmeteo: Fetched, metoffice: Fetched, at: number): Line[] {
  const made = new Date(at).toISOString();
  const lines: Line[] = [];
  for (const lead of leads) {
    const target = at + lead * hourMs;
    const mark = Math.round(target / hourMs) * hourMs;
    if (Math.abs(target - mark) > leadSlackMs) continue;
    const hour = new Date(mark).toISOString();
    const first = pairAt(openmeteo, hour);
    const second = pairAt(metoffice, hour);
    if (first !== null && second !== null) lines.push({ t: "f", made, hour, lead, openmeteo: first, metoffice: second });
  }
  return lines;
}

function mean(gaps: number[]): number | null {
  return gaps.length === 0 ? null : oneDecimal(gaps.reduce((sum, one) => sum + one, 0) / gaps.length);
}

export function compareOf(lines: Line[], at: number): ForecastCompare {
  const forecasts = new Map<string, Line>();
  for (const line of lines) {
    if (Date.parse(line.hour) + hourMs <= at && !forecasts.has(`${line.lead} ${line.hour}`)) forecasts.set(`${line.lead} ${line.hour}`, line);
  }
  const hours = new Set<string>();
  let since: string | null = null;
  const gaps: LeadGap[] = leads.map((lead) => {
    const temps: number[] = [];
    const rains: number[] = [];
    for (const line of forecasts.values()) {
      if (line.lead !== lead) continue;
      if (line.openmeteo.temp !== null && line.metoffice.temp !== null) {
        temps.push(Math.abs(line.openmeteo.temp - line.metoffice.temp));
        hours.add(line.hour);
        if (since === null || line.hour < since) since = line.hour;
      }
      if (line.openmeteo.rain !== null && line.metoffice.rain !== null) rains.push(Math.abs(line.openmeteo.rain - line.metoffice.rain));
    }
    return { hoursAhead: lead, tempGap: mean(temps), tempN: temps.length, rainGap: mean(rains), rainN: rains.length };
  });
  return { note: compareNote, since, hoursCompared: hours.size, leads: gaps };
}

export type TrackerStore = { append(day: string, lines: string[]): Promise<void>; load(): Promise<string[]>; prune(oldest: string): Promise<number> };

export function createTrackerStore(folder = trackerFolder): TrackerStore {
  const names = async (): Promise<string[]> => {
    try {
      return (await readdir(folder)).filter((name) => dayFile.test(name)).sort();
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    }
  };
  return {
    async append(day, lines) {
      if (lines.length === 0) return;
      const file = join(folder, `${day}.jsonl`);
      await mkdir(folder, { recursive: true, mode: 0o700 });
      await appendFile(file, lines.map((line) => `${line}\n`).join(""), { mode: 0o600 });
      await chmod(file, 0o600);
    },
    async load() {
      const lines: string[] = [];
      for (const name of (await names()).slice(-(keepDays + 1))) {
        const file = join(folder, name);
        if ((await stat(file)).size > mostFileBytes) continue;
        lines.push(...(await readFile(file, "utf8")).split("\n").filter((line) => line !== ""));
      }
      return lines;
    },
    async prune(oldest) {
      const old = (await names()).filter((name) => name.slice(0, 10) < oldest);
      for (const name of old) await rm(join(folder, name), { force: true });
      return old.length;
    },
  };
}

export type LastFetched = Partial<Record<ForecastSourceName, number>>;
export type LastStore = { load(): Promise<LastFetched>; save(last: LastFetched): Promise<void> };

export function createLastStore(folder = trackerFolder): LastStore {
  const file = join(folder, lastFile);
  let saves = 0;
  return {
    async load() {
      let value: unknown;
      try {
        value = JSON.parse(await readFile(file, "utf8"));
      } catch {
        return {};
      }
      const last: LastFetched = {};
      if (!isObject(value)) return last;
      for (const name of ["openmeteo", "metoffice"] as const) {
        const at = typeof value[name] === "string" ? Date.parse(value[name] as string) : Number.NaN;
        if (Number.isFinite(at)) last[name] = at;
      }
      return last;
    },
    async save(last) {
      const text = JSON.stringify(Object.fromEntries(Object.entries(last).map(([name, at]) => [name, new Date(at as number).toISOString()])));
      const temporary = `${file}.${process.pid}.${(saves += 1)}.tmp`;
      await mkdir(folder, { recursive: true, mode: 0o700 });
      await writeFile(temporary, `${text}\n`, { mode: 0o600 });
      await chmod(temporary, 0o600);
      await rename(temporary, file);
    },
  };
}

function daysBefore(day: string, count: number): string {
  return new Date(Date.parse(`${day}T12:00:00Z`) - count * 86_400_000).toISOString().slice(0, 10);
}

export function createForecast(settings: ForecastSettings, options: ForecastOptions = {}): Forecast {
  const now = options.now ?? Date.now;
  const names = sourcesOf(settings.source);
  const slots = new Map<ForecastSourceName, Slot>(names.map((name) => [name, { state: "waiting", why: forecastWhys.waiting, kept: null }]));
  const store = names.length === 2 ? createTrackerStore(options.folder ?? trackerFolder) : null;
  const lastStore = createLastStore(options.folder ?? trackerFolder);
  const past = createPastWeather(options.folder ?? trackerFolder);
  const last: LastFetched = {};
  let saving: Promise<void> = Promise.resolve();
  const pausedUntil = new Map<ForecastSourceName, number>();
  const written = new Set<string>();
  let running: Promise<void> | null = null;

  const log = (facts: ForecastFacts) => {
    try {
      options.log?.(facts);
    } catch {
      return;
    }
  };

  const ask = (name: ForecastSourceName): Promise<Fetched> =>
    name === "openmeteo"
      ? fetchOpenMeteo(settings.latitude, settings.longitude, { base: options.openMeteoBase ?? openMeteoBase, fetcher: options.fetcher })
      : fetchMetOffice(settings.latitude, settings.longitude, settings.metofficeKey, { base: options.metOfficeBase ?? metOfficeBase, fetcher: options.fetcher, now });

  const one = async (name: ForecastSourceName): Promise<Fetched | null> => {
    const started = now();
    const slot = slots.get(name) as Slot;
    try {
      const fetched = await ask(name);
      slot.state = "ok";
      slot.why = null;
      slot.kept = { fetched, at: now() };
      last[name] = slot.kept.at;
      saving = saving.then(() => lastStore.save({ ...last })).catch(() => undefined);
      await saving;
      log({ source: name, state: "ok", ms: Math.max(0, now() - started), hours: fetched.hours.length, days: fetched.days.length });
      return fetched;
    } catch (error) {
      slot.state = "failed";
      slot.why = name === "openmeteo" ? openMeteoWhy(error) : metOfficeWhy(error);
      if (error instanceof SourceFailed && error.status === 429) pausedUntil.set(name, now() + pauseAfterRefusalMs);
      log({ source: name, state: "failed", ms: Math.max(0, now() - started), hours: 0, days: 0 });
      return null;
    }
  };

  const track = async (first: Fetched, second: Fetched) => {
    if (store === null) return;
    const at = now();
    const fresh = trackerLines(first, second, at).filter((line) => {
      const key = `${line.lead} ${line.hour}`;
      if (written.has(key)) return false;
      written.add(key);
      return true;
    });
    if (written.size > 5000) written.clear();
    const day = londonNow(new Date(at)).day;
    try {
      await store.append(day, fresh.map((line) => JSON.stringify(line)));
      const removed = await store.prune(daysBefore(day, keepDays - 1));
      log({ tracker: "saved", lines: fresh.length, removed });
    } catch {
      log({ tracker: "not saved", lines: fresh.length, removed: 0 });
    }
  };

  const read = (): ForecastRead => {
    const at = now();
    const views = names.map((name) => viewOf(name, slots.get(name) as Slot, at));
    const chosen = chosenOf(names, views);
    const view = views.find((one) => one.source === chosen);
    return { on: true, chosen, sources: views, summary: view === undefined ? null : summaryOf(view, at), credit: creditOf(names) };
  };

  const round = async (skip: ReadonlySet<ForecastSourceName> = new Set()) => {
    const at = now();
    const results = await Promise.all(names.map((name) => (skip.has(name) || (pausedUntil.get(name) ?? 0) > at ? null : one(name))));
    if (results.length === 2 && results[0] !== null && results[1] !== null) await track(results[0], results[1]);
    const hour = results.some((fetched) => fetched !== null) ? read().sources.find((view) => view.source === read().chosen)?.now : undefined;
    if (hour !== undefined && hour !== null) await past.note(hour, now());
  };

  const begin = (work: () => Promise<void>): Promise<void> => {
    if (running === null) running = work().finally(() => (running = null));
    return running;
  };

  const refresh = (): Promise<void> => begin(() => round());

  const waitFor = (name: ForecastSourceName): number => {
    const ago = now() - (last[name] ?? 0);
    return ago >= 0 && ago < everyMs ? everyMs - ago : 0;
  };

  const dueRound = () => round(new Set(names.filter((name) => waitFor(name) > 0)));

  const firstRound = async () => {
    await past.load();
    const kept = await lastStore.load().catch((): LastFetched => ({}));
    for (const name of names) if (last[name] === undefined && kept[name] !== undefined) last[name] = kept[name];
    await dueRound();
  };

  return {
    refresh,
    read,
    past: () => past.read(now()),
    async compare(): Promise<ForecastCompare> {
      const lines = store === null ? [] : await store.load().catch(() => []);
      return compareOf(lines.flatMap((text) => readLine(text) ?? []), now());
    },
    start() {
      let stopped = false;
      let timer = setInterval(() => void refresh(), everyMs);
      timer.unref();
      let first: ReturnType<typeof setTimeout> | undefined;
      void begin(firstRound).then(() => {
        const waits = names.filter((name) => (slots.get(name) as Slot).kept === null).map(waitFor);
        const wait = Math.max(0, ...waits);
        if (stopped || wait === 0) return;
        clearInterval(timer);
        first = setTimeout(() => {
          void begin(dueRound);
          timer = setInterval(() => void refresh(), everyMs);
          timer.unref();
        }, wait + 1_000);
        first.unref();
      });
      return () => {
        stopped = true;
        clearInterval(timer);
        clearTimeout(first);
      };
    },
  };
}
