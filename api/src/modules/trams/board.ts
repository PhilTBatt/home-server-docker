import { cappedJson, ReplyTooBig } from "../../capped.js";

export const mostTramBytes = 4 * 1024 * 1024;
import { kept } from "../system/doctor.js";
import { clockText, londonNow } from "../trains/alerts.js";
import { text } from "../trains/board.js";
import type { TramSettings, TramStops } from "./settings.js";

export type TramStatus = "due" | "arrived" | "departing" | null;

export type Tram = { leaves: string; inMinutes: number; destination: string; platform: string | null; status: TramStatus; carriages: string | null };

export type TramBoard = { from: string; to: string; trams: Tram[]; message: string | null; updated: string | null; stale: boolean; scheduled?: true };

export type TramsView = { at: string; change: number; out: TramBoard; home: TramBoard; scheduled?: true; timetable?: { built: string; runsUntil: string | null; tried: string | null; failed: string | null } };

export const tramsMs = 8_000;
export const tramsKeepMs = 60_000;
export const tramRows = 6;
export const mostWait = 90;
export const staleMs = 10 * 60_000;
export const goneAfterMs = 60_000;
export const mostRowsRead = 5_000;
export const mostSlots = 4;

export const unknownDestinations = ["see tram front", "terminates here", "not in service", "not in use"];

export function wholeWait(value: unknown): number | null {
  const wait = typeof value === "number" ? value : typeof value === "string" && /^\s*\d{1,3}\s*$/.test(value) ? Number(value) : null;
  return wait !== null && Number.isInteger(wait) && wait >= 0 && wait <= mostWait ? wait : null;
}

export function statusOf(value: unknown): TramStatus {
  const word = typeof value === "string" ? value.trim().toLowerCase() : "";
  return word === "due" || word === "arrived" || word === "departing" ? word : null;
}

export function updatedOf(value: unknown, now: number): number | null {
  if (typeof value !== "string" || value.length > 40 || !/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(value)) return null;
  const at = Date.parse(value);
  return Number.isFinite(at) && at <= now + 60_000 ? at : null;
}

export function messageOf(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const plain = text(value, 300);
  return plain === null || /^<?\s*no message\s*>?$/i.test(plain) ? null : plain;
}

export function towardsMatch(destination: string, towards: string[]): boolean {
  const said = destination.toLowerCase();
  return towards.some((name) => {
    const wanted = name.toLowerCase();
    return said === wanted || said.startsWith(`${wanted} via `);
  });
}

export function rowsOf(body: unknown): Record<string, unknown>[] {
  if (typeof body !== "object" || body === null || Array.isArray(body)) throw new Error("TfGM's reply wasn't a list of stops");
  const fields = body as Record<string, unknown>;
  const list = fields.value ?? fields.Value;
  if (!Array.isArray(list)) throw new Error("TfGM's reply wasn't a list of stops");
  return list.slice(0, mostRowsRead).flatMap((row) => (typeof row === "object" && row !== null && !Array.isArray(row) ? [row as Record<string, unknown>] : []));
}

export function boardOf(rows: Record<string, unknown>[], stops: TramStops, now: Date, most = tramRows): TramBoard {
  const at = now.getTime();
  const here = rows.filter((row) => typeof row.StationLocation === "string" && row.StationLocation.trim().toLowerCase() === stops.from.toLowerCase());
  const seen = new Map<string, { tram: Tram; order: number }>();
  let newest: number | null = null;
  let message: string | null = null;
  for (const row of here) {
    const updated = updatedOf(row.LastUpdated, at);
    if (updated !== null && (newest === null || updated > newest)) newest = updated;
    message ??= messageOf(row.MessageBoard);
    const base = updated !== null && at - updated <= staleMs ? updated : at;
    for (let slot = 0; slot < mostSlots; slot++) {
      const destination = text(row[`Dest${slot}`], 60);
      const wait = wholeWait(row[`Wait${slot}`]);
      if (destination === null || wait === null || unknownDestinations.includes(destination.toLowerCase()) || !towardsMatch(destination, stops.towards)) continue;
      const leavesAt = base + wait * 60_000;
      if (leavesAt < at - goneAfterMs) continue;
      const inMinutes = Math.max(0, Math.round((leavesAt - at) / 60_000));
      const leaves = clockText(londonNow(new Date(leavesAt)).minutes);
      const key = `${destination.toLowerCase()} ${leaves}`;
      if (seen.has(key)) continue;
      seen.set(key, { tram: { leaves, inMinutes, destination, platform: text(row.Platform, 10), status: statusOf(row[`Status${slot}`]), carriages: text(row[`Carriages${slot}`], 10) }, order: inMinutes * 10 + slot });
    }
  }
  const trams = [...seen.values()].sort((a, b) => a.order - b.order).slice(0, most).map((one) => one.tram);
  return { from: stops.from, to: stops.to, trams, message, updated: newest === null ? null : new Date(newest).toISOString(), stale: here.length > 0 && (newest === null || at - newest > staleMs) };
}

export function viewOf(body: unknown, settings: Pick<TramSettings, "out" | "home" | "change">, now: Date): TramsView {
  const rows = rowsOf(body);
  return { at: now.toISOString(), change: settings.change, out: boardOf(rows, settings.out, now), home: boardOf(rows, settings.home, now) };
}

export async function askTrams(settings: Pick<TramSettings, "url" | "key" | "header">, signal?: AbortSignal, fetcher: typeof fetch = fetch, ms = tramsMs): Promise<unknown> {
  let response: Response;
  try {
    response = await fetcher(settings.url, { headers: { [settings.header]: settings.key, accept: "application/json" }, redirect: "error", signal: signal === undefined ? AbortSignal.timeout(ms) : AbortSignal.any([signal, AbortSignal.timeout(ms)]) });
  } catch (error) {
    const cause = error instanceof Error && error.cause instanceof Error ? error.cause.message : "";
    if (cause.includes("redirect")) throw new Error("TfGM's address redirected somewhere else, so check TRAMS_URL");
    throw new Error(`TfGM couldn't be reached (${error instanceof Error && error.name === "TimeoutError" ? `no answer within ${ms / 1000} seconds` : "no connection"})`);
  }
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(response.status === 401 || response.status === 403 ? `TfGM refused the key (${response.status}), so check TFGM_KEY and TRAMS_KEY_HEADER` : response.status === 404 ? "TfGM replied 404, so check TRAMS_URL" : response.status === 429 ? "TfGM refused the read (429) for asking too often" : `TfGM replied ${response.status}`);
  }
  return await cappedJson(response, mostTramBytes).catch((error: unknown) => {
    if (error instanceof ReplyTooBig) throw new Error("TfGM's reply was too big to read");
    throw new Error(error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError") ? `TfGM couldn't be reached (no answer within ${ms / 1000} seconds)` : "TfGM's reply wasn't JSON");
  });
}

export async function fetchTrams(settings: TramSettings, signal?: AbortSignal, fetcher: typeof fetch = fetch, now: () => Date = () => new Date(), ms = tramsMs): Promise<TramsView> {
  return viewOf(await askTrams(settings, signal, fetcher, ms), settings, now());
}

export function createTramsBody(settings: Pick<TramSettings, "url" | "key" | "header">, fetcher: typeof fetch = fetch, keepMs = tramsKeepMs, clock?: () => number): () => Promise<unknown> {
  return kept((signal) => askTrams(settings, signal, fetcher), keepMs, clock);
}

export function tramsOfBody(body: () => Promise<unknown>, settings: Pick<TramSettings, "out" | "home" | "change">, now: () => Date = () => new Date()): () => Promise<TramsView> {
  return async () => viewOf(await body(), settings, now());
}

export function createTrams(settings: TramSettings, fetcher: typeof fetch = fetch, now: () => Date = () => new Date(), keepMs = tramsKeepMs, clock?: () => number): () => Promise<TramsView> {
  return tramsOfBody(createTramsBody(settings, fetcher, keepMs, clock), settings, now);
}
