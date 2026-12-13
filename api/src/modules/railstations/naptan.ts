import { createReadStream } from "node:fs";
import { open } from "node:fs/promises";
import { cleanText } from "../google/calendar.js";
import { inBox, type Box } from "./settings.js";

export const naptanUrl = "https://naptan.api.dft.gov.uk/v1/access-nodes?dataFormat=xml&atcoAreaCodes=910";
export const naptanCredit = "Station places from NaPTAN (Department for Transport): contains public sector information licensed under the Open Government Licence v3.0";
export const downloadMs = 3 * 60_000;
export const mostDownloadBytes = 64 * 1024 * 1024;
export const mostBlockChars = 64 * 1024;
export const mostStopPoints = 20_000;
export const mostKept = 400;
export const mostName = 60;
export const placeDecimals = 5;

export type StationPlace = { code: string; name: string; lon: number; lat: number };
export type StationsFile = { version: 1; source: "naptan"; built: string; box: Box; read: number; rail: number; inactive: number; outside: number; kept: number; stations: StationPlace[] };

const entities: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'" };

export function decodeXml(text: string): string {
  return text.replace(/&(#x[0-9A-Fa-f]{1,6}|#\d{1,7}|amp|lt|gt|quot|apos);/g, (_whole, name: string) => {
    if (name.startsWith("#x")) return String.fromCodePoint(Math.min(Number.parseInt(name.slice(2), 16), 0x10ffff));
    if (name.startsWith("#")) return String.fromCodePoint(Math.min(Number(name.slice(1)), 0x10ffff));
    return entities[name];
  });
}

function element(block: string, name: string): string | null {
  const match = new RegExp(`<(?:[A-Za-z][\\w.-]*:)?${name}(?:\\s[^>]*)?>([^<]*)</(?:[A-Za-z][\\w.-]*:)?${name}>`).exec(block);
  return match === null ? null : decodeXml(match[1]).trim();
}

function attribute(tag: string, name: string): string | null {
  const match = new RegExp(`\\s${name}="([^"]*)"`).exec(tag);
  return match === null ? null : match[1];
}

export function stationName(value: string | null): string | null {
  if (value === null) return null;
  return cleanText(value.replace(/(?<!\s)\s+(Rail|Railway|Train)\s+Station$/i, ""), mostName);
}

function degrees(value: string | null, most: number): number | null {
  if (value === null || !/^-?\d{1,3}(\.\d{1,12})?$/.test(value)) return null;
  const number = Number(value);
  return Number.isFinite(number) && Math.abs(number) <= most ? Number(number.toFixed(placeDecimals)) : null;
}

export type BlockRead = { kind: "station"; place: StationPlace } | { kind: "inactive" } | { kind: "other" } | { kind: "outside" };

export function readStopPoint(block: string, box: Box): BlockRead {
  const tag = /^<StopPoint(?:\s[^>]*)?>/.exec(block)?.[0] ?? "";
  const status = attribute(tag, "Status");
  if (element(block, "StopType") !== "RLY") return { kind: "other" };
  if (status !== null && status !== "active") return { kind: "inactive" };
  const code = element(block, "CrsRef");
  const lon = degrees(element(block, "Longitude"), 180);
  const lat = degrees(element(block, "Latitude"), 90);
  const name = stationName(element(block, "StationName") ?? element(block, "CommonName"));
  if (code === null || !/^[A-Z]{3}$/.test(code) || lon === null || lat === null || name === null) return { kind: "other" };
  if (!inBox(box, lon, lat)) return { kind: "outside" };
  return { kind: "station", place: { code, name, lon, lat } };
}

export class StationsError extends Error {}

export async function* stopPointsOf(chunks: AsyncIterable<string>): AsyncGenerator<string> {
  let held = "";
  let count = 0;
  for await (const chunk of chunks) {
    held += chunk;
    for (;;) {
      const start = held.search(/<StopPoint[\s>]/);
      if (start < 0) {
        held = held.slice(Math.max(0, held.length - 16));
        break;
      }
      const end = held.indexOf("</StopPoint>", start);
      if (end < 0) {
        if (held.length - start > mostBlockChars) throw new StationsError("the station file had a stop over 64 KB, so it isn't NaPTAN's shape");
        held = held.slice(start);
        break;
      }
      count += 1;
      if (count > mostStopPoints) throw new StationsError(`the station file had over ${mostStopPoints} stops`);
      yield held.slice(start, end + "</StopPoint>".length);
      held = held.slice(end + "</StopPoint>".length);
    }
  }
}

export async function readStations(chunks: AsyncIterable<string>, box: Box, built: Date, most = mostKept, setting = "RAIL_RADAR_BOX"): Promise<StationsFile> {
  const kept = new Map<string, StationPlace>();
  let read = 0;
  let rail = 0;
  let inactive = 0;
  let outside = 0;
  for await (const block of stopPointsOf(chunks)) {
    read += 1;
    const one = readStopPoint(block, box);
    if (one.kind === "inactive") inactive += 1;
    if (one.kind === "outside") {
      rail += 1;
      outside += 1;
    }
    if (one.kind !== "station") continue;
    rail += 1;
    if (kept.has(one.place.code)) continue;
    if (kept.size >= most) throw new StationsError(`over ${most} stations are in ${setting}, so make it smaller`);
    kept.set(one.place.code, one.place);
  }
  if (rail === 0) throw new StationsError("the station file had no stations, so it isn't NaPTAN's shape");
  const stations = [...kept.values()].sort((a, b) => a.name.localeCompare(b.name) || a.code.localeCompare(b.code));
  return { version: 1, source: "naptan", built: built.toISOString(), box, read, rail, inactive, outside, kept: stations.length, stations };
}

export function fileChunks(file: string): AsyncIterable<string> {
  return createReadStream(file, { encoding: "utf8", highWaterMark: 64 * 1024 });
}

export async function download(file: string, fetcher: typeof fetch = fetch, ms = downloadMs, most = mostDownloadBytes): Promise<number> {
  let response: Response;
  try {
    response = await fetcher(naptanUrl, { headers: { accept: "application/xml" }, redirect: "error", signal: AbortSignal.timeout(ms) });
  } catch (error) {
    const cause = error instanceof Error && error.cause instanceof Error ? error.cause.message : "";
    if (cause.includes("redirect")) throw new StationsError("NaPTAN's address redirected somewhere else, so the hub didn't follow it");
    throw new StationsError(`NaPTAN couldn't be reached (${error instanceof Error && error.name === "TimeoutError" ? `no answer within ${ms / 60_000} minutes` : "no connection"})`);
  }
  if (!response.ok || response.body === null) {
    await response.body?.cancel();
    throw new StationsError(`NaPTAN replied ${response.status}`);
  }
  const length = Number(response.headers.get("content-length") ?? "0");
  if (length > most) {
    await response.body.cancel();
    throw new StationsError(`the station file is over ${most / 1024 / 1024} MB`);
  }
  const handle = await open(file, "w", 0o600);
  let bytes = 0;
  try {
    for await (const chunk of response.body) {
      bytes += chunk.length;
      if (bytes > most) throw new StationsError(`the station file is over ${most / 1024 / 1024} MB`);
      await handle.write(chunk);
    }
  } catch (error) {
    if (error instanceof StationsError) throw error;
    throw new StationsError(`NaPTAN couldn't be reached (${error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError") ? `the download took over ${ms / 60_000} minutes` : "the download was cut off"})`);
  } finally {
    await handle.close();
  }
  return bytes;
}
