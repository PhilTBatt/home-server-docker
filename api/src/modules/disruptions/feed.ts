import { idOf, isCrs, mostItems, mostStations, untrusted, type DisruptionItem } from "./items.js";
import type { DisruptionSettings } from "./settings.js";

export const feedMs = 8_000;
export const feedMostBytes = 1_000_000;
export const feedKeptMs = 5 * 60_000;
export const feedFailedKeptMs = 60_000;
export const feedPerDay = 150;
export const feedPerHour = 30;
export const mostPerStation = 50;
export const feedAgent = "home-hub";
export const feedCredit = "Disruption information from National Rail Enquiries";

export const unverifiedFeedShapes = [
  "the Rail Data Marketplace's address for the station incidents endpoint, and that it takes the key in an x-apikey header like the Live Departure Board",
  "crsCode as one comma-separated query value of up to 10 codes",
  "the reply as a list of { crsCode, disruptions[] }",
  "each disruption's id, summary, description, isPlanned, isCleared, status, startDateTime, expiryDateTime, transportModes and affectedStation",
  "affectedStation as one object or a list (the specification shows both)",
  "whether planned works for tomorrow are already in the reply the evening before",
] as const;

export class FeedError extends Error {
  constructor(readonly problem: "refused" | "limited" | "unreachable" | "shape" | "failed" | "budget", message: string) {
    super(message);
  }
}

export type FeedFacts = Record<string, number | string>;
export type Feed = { read(codes: string[]): Promise<DisruptionItem[]>; asked(): { hour: number; day: number } };

function fieldError(where: string): FeedError {
  return new FeedError("shape", `the Disruptions API's reply had ${where} of the wrong type, so the hub didn't use it`);
}

function optional<T>(value: unknown, check: (one: unknown) => one is T, where: string): T | undefined {
  if (value === undefined || value === null) return undefined;
  if (!check(value)) throw fieldError(where);
  return value;
}

const isString = (value: unknown): value is string => typeof value === "string";
const isBoolean = (value: unknown): value is boolean => typeof value === "boolean";
const isArray = (value: unknown): value is unknown[] => Array.isArray(value);
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

function stampOf(value: string | undefined): string | null {
  if (value === undefined || value.length > 40) return null;
  const at = Date.parse(value);
  return Number.isFinite(at) ? new Date(at).toISOString() : null;
}

function affectedCodes(value: unknown): string[] {
  const list = optional(value, (one): one is unknown => isObject(one) || isArray(one), "an affectedStation");
  if (list === undefined) return [];
  const stations = Array.isArray(list) ? list : [list];
  return stations.flatMap((one, index) => {
    if (!isObject(one)) throw fieldError(`affectedStation ${index + 1}`);
    const code = optional(one.crsCode, isString, `affectedStation ${index + 1}'s crsCode`);
    return code !== undefined && isCrs(code) ? [code] : [];
  });
}

function readDisruption(value: unknown, station: string, index: number): DisruptionItem | null {
  if (!isObject(value)) throw fieldError(`disruption ${index + 1}`);
  const id = optional(value.id, isString, `disruption ${index + 1}'s id`);
  const summary = optional(value.summary, isString, `disruption ${index + 1}'s summary`);
  const description = optional(value.description, isString, `disruption ${index + 1}'s description`);
  const planned = optional(value.isPlanned, isBoolean, `disruption ${index + 1}'s isPlanned`);
  const cleared = optional(value.isCleared, isBoolean, `disruption ${index + 1}'s isCleared`);
  const status = optional(value.status, isString, `disruption ${index + 1}'s status`);
  const starts = optional(value.startDateTime, isString, `disruption ${index + 1}'s startDateTime`);
  const ends = optional(value.expiryDateTime, isString, `disruption ${index + 1}'s expiryDateTime`);
  const modes = optional(value.transportModes, isArray, `disruption ${index + 1}'s transportModes`);
  if (modes !== undefined && !modes.every(isString)) throw fieldError(`disruption ${index + 1}'s transportModes`);
  const codes = affectedCodes(value.affectedStation);
  if (cleared === true || status?.toLowerCase() === "cleared") return null;
  const words = untrusted(summary ?? "") || untrusted(description ?? "");
  if (words === "") return null;
  const plainId = id !== undefined && /^[A-Za-z0-9_-]{1,64}$/.test(id) ? `f${id}` : idOf("f", words);
  const bus = (modes ?? []).some((mode) => /^bus$/i.test(mode)) || /replacement bus|bus replacement|buses replace|rail replacement/i.test(`${words} ${untrusted(description ?? "", 400)}`);
  return { id: plainId, mode: "train", source: "feed", kind: planned === true ? "planned" : "unplanned", summary: words, stations: [...new Set([station, ...codes])].slice(0, mostStations), startsAt: stampOf(starts), endsAt: stampOf(ends), bus };
}

export function readFeed(body: unknown): DisruptionItem[] {
  if (!Array.isArray(body)) throw new FeedError("shape", "the Disruptions API's reply wasn't a list of stations, so the hub didn't use it");
  if (body.length > mostStations) throw new FeedError("shape", "the Disruptions API's reply had more stations than were asked for, so the hub didn't use it");
  const found = new Map<string, DisruptionItem>();
  body.forEach((entry, stationIndex) => {
    if (!isObject(entry)) throw fieldError(`station ${stationIndex + 1}`);
    const code = optional(entry.crsCode, isString, `station ${stationIndex + 1}'s crsCode`);
    if (code === undefined || !/^[A-Z0-9]{3}$/.test(code)) throw fieldError(`station ${stationIndex + 1}'s crsCode`);
    const list = optional(entry.disruptions, isArray, `station ${stationIndex + 1}'s disruptions`) ?? [];
    if (list.length > mostPerStation) throw new FeedError("shape", `the Disruptions API's reply had more than ${mostPerStation} disruptions at one station, so the hub didn't use it`);
    list.forEach((one, index) => {
      const item = readDisruption(one, code, index);
      if (item === null) return;
      const seen = found.get(item.id);
      if (seen === undefined) found.set(item.id, item);
      else seen.stations = [...new Set([...seen.stations, ...item.stations])].slice(0, mostStations);
    });
  });
  return [...found.values()].sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "unplanned" ? -1 : 1)).slice(0, mostItems * 2);
}

export function feedUrl(settings: Pick<DisruptionSettings, "url">, codes: string[]): string {
  if (codes.length === 0 || codes.length > mostStations || !codes.every(isCrs)) throw new FeedError("failed", "the hub only asks the Disruptions API for 1 to 10 three-letter station codes");
  return `${settings.url}?crsCode=${codes.join(",")}`;
}

export async function readCappedText(response: Response, most: number): Promise<string> {
  const stated = Number(response.headers.get("content-length") ?? "");
  if (Number.isFinite(stated) && stated > most) {
    await response.body?.cancel();
    throw new FeedError("failed", "the Disruptions API's reply was over 1 MB, so the hub didn't read it");
  }
  if (response.body === null) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > most) {
      await reader.cancel();
      throw new FeedError("failed", "the Disruptions API's reply was over 1 MB, so the hub didn't read it");
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

export async function askFeed(settings: Pick<DisruptionSettings, "url" | "key">, codes: string[], fetcher: typeof fetch = fetch, ms = feedMs): Promise<DisruptionItem[]> {
  const url = feedUrl(settings, codes);
  let response: Response;
  try {
    response = await fetcher(url, { headers: { "x-apikey": settings.key, accept: "application/json", "user-agent": feedAgent }, redirect: "error", signal: AbortSignal.timeout(ms) });
  } catch (error) {
    const cause = error instanceof Error && error.cause instanceof Error ? error.cause.message : "";
    if (cause.includes("redirect")) throw new FeedError("failed", "the Disruptions API's address redirected somewhere else, so check DISRUPTIONS_URL");
    throw new FeedError("unreachable", `the Disruptions API couldn't be reached (${error instanceof Error && error.name === "TimeoutError" ? `no answer within ${ms / 1000} seconds` : "no connection"})`);
  }
  if (response.status === 204) {
    await response.body?.cancel();
    return [];
  }
  if (!response.ok) {
    await response.body?.cancel();
    if (response.status === 401 || response.status === 403) throw new FeedError("refused", `the Disruptions API refused the key, or DISRUPTIONS_URL isn't the product the key is for (${response.status})`);
    if (response.status === 429) throw new FeedError("limited", "the Disruptions API asked the hub to slow down (429)");
    if (response.status === 404) throw new FeedError("failed", "the Disruptions API replied 404, so check DISRUPTIONS_URL is the station incidents address");
    throw new FeedError("failed", `the Disruptions API replied ${response.status}`);
  }
  const body = await readCappedText(response, feedMostBytes);
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    throw new FeedError("shape", "the Disruptions API's reply wasn't JSON");
  }
  return readFeed(parsed);
}

export function createFeed(settings: Pick<DisruptionSettings, "url" | "key">, options: { fetcher?: typeof fetch; now?: () => number; log?: (facts: FeedFacts) => void } = {}): Feed {
  const now = options.now ?? Date.now;
  const kept = new Map<string, { until: number; answer: Promise<DisruptionItem[]> }>();
  const stamps: number[] = [];
  let holdUntil = 0;
  return {
    asked() {
      const at = now();
      return { hour: stamps.filter((one) => one > at - 3_600_000).length, day: stamps.filter((one) => one > at - 86_400_000).length };
    },
    read(codes) {
      const at = now();
      const key = [...new Set(codes)].sort().join(",");
      for (const [old, one] of kept) if (one.until <= at) kept.delete(old);
      const held = kept.get(key);
      if (held !== undefined) return held.answer;
      while (stamps.length > 0 && stamps[0] <= at - 86_400_000) stamps.shift();
      if (at < holdUntil) return Promise.reject(new FeedError("limited", "the Disruptions API asked the hub to wait, so it isn't asked again yet"));
      if (stamps.length >= feedPerDay || stamps.filter((one) => one > at - 3_600_000).length >= feedPerHour) return Promise.reject(new FeedError("budget", `the hub's own limit for the Disruptions API (${feedPerHour} an hour, ${feedPerDay} a day) is used up for now`));
      stamps.push(at);
      const started = performance.now();
      const answer = askFeed(settings, key.split(","), options.fetcher).then(
        (items) => {
          options.log?.({ outcome: "ok", stations: key.split(",").length, items: items.length, ms: Math.round(performance.now() - started) });
          return items;
        },
        (error: unknown) => {
          const problem = error instanceof FeedError ? error.problem : "failed";
          if (problem === "limited") holdUntil = now() + 15 * 60_000;
          options.log?.({ outcome: problem, stations: key.split(",").length, ms: Math.round(performance.now() - started) });
          kept.set(key, { until: now() + feedFailedKeptMs, answer: Promise.reject(error) });
          kept.get(key)?.answer.catch(() => undefined);
          throw error;
        },
      );
      kept.set(key, { until: at + feedKeptMs, answer });
      answer.catch(() => undefined);
      return answer;
    },
  };
}
