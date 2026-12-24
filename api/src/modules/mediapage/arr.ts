import { unseenCharacters } from "../../unseen.js";
import { mediaCallMs, replyMostBytes } from "./ask.js";
import { smallPosterHeight } from "./settings.js";
import type { Ask, Coming, Poster, Queued } from "./types.js";

export type { Coming } from "./types.js";

export type ArrAsk = Ask & { url: string; key: string; ms?: number };
export type CalendarAsk = ArrAsk & { from: Date; to: Date };
export type PosterAsk = ArrAsk & { kind: "series" | "movie"; id: number; size?: "small" };

export const mostComing = 14;
export const mostCalendarItems = 2000;
export const mostQueued = 200;
export const mostTitleLength = 80;
export const posterMostBytes = 2 * 1024 * 1024;
export const posterFile = "poster-500.jpg";
export const smallPosterFile = `poster-${smallPosterHeight}.jpg`;
export const posterTypes = ["image/jpeg", "image/png", "image/gif", "image/webp"] as const;
export const mostId = 999_999_999;
export const mostWindowDays = 62;

type Who = "Sonarr" | "Radarr";
const keyName: Record<Who, string> = { Sonarr: "SONARR_API_KEY", Radarr: "RADARR_API_KEY" };

export class ArrFailed extends Error {
  status: number | null;

  constructor(message: string, status: number | null = null) {
    super(message);
    this.name = "ArrFailed";
    this.status = status;
  }
}

export function arrWhys(who: Who): string[] {
  return [
    `${who} refused the hub's key: check ${keyName[who]}`,
    `${who} replied 500`,
    `${who} didn't answer within 5 seconds`,
    `couldn't reach ${who}`,
    `${who} answered with a redirect, which isn't followed`,
    `${who}'s reply was too big`,
    `${who}'s reply wasn't JSON`,
    `${who}'s calendar wasn't what the hub expected`,
    `${who}'s queue wasn't what the hub expected`,
    `${who} has no key: set ${keyName[who]}`,
    `${who}'s address isn't a web address`,
    `the hub asked ${who} for an odd time window`,
    `the hub asked ${who} for an odd poster`,
    `${who} has no poster for that`,
    `${who}'s poster wasn't a picture`,
    `${who}'s poster was too big`,
  ];
}

export function tidyText(value: unknown, most: number): string {
  if (typeof value !== "string") return "";
  const flat = value.slice(0, most * 8).replace(/[\p{Cc}\p{Zl}\p{Zp}\s]+/gu, " ").replace(unseenCharacters, "").replace(/[\p{Co}\ufffc]+/gu, "").trim();
  let cut = "";
  for (const one of flat) {
    if (cut.length + one.length > most) break;
    cut += one;
  }
  return cut.trim();
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function idOf(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 1 && value <= mostId ? value : null;
}

function numberOf(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= 9999 ? value : null;
}

function timeOf(value: unknown): number | null {
  if (typeof value !== "string" || value.length > 40 || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value)) return null;
  const at = Date.parse(value);
  return Number.isNaN(at) ? null : at;
}

function hasPoster(images: unknown): boolean {
  return Array.isArray(images) && images.slice(0, 50).some((image) => isObject(image) && image.coverType === "poster");
}

function baseOf(url: string, who: Who): string {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new ArrFailed(`${who}'s address isn't a web address`);
  }
  if ((parsed.protocol !== "http:" && parsed.protocol !== "https:") || parsed.username !== "" || parsed.password !== "" || parsed.search !== "" || parsed.hash !== "") throw new ArrFailed(`${who}'s address isn't a web address`);
  return `${parsed.origin}${parsed.pathname.replace(/\/+$/, "")}`;
}

function headersFor(key: string, who: Who, accept: string): Record<string, string> {
  if (!/^[\x21-\x7e]{1,200}$/.test(key)) throw new ArrFailed(`${who} has no key: set ${keyName[who]}`);
  return { "x-api-key": key, accept };
}

function wentWrong(error: unknown, who: Who, ms: number): ArrFailed {
  if (error instanceof ArrFailed) return error;
  const name = error instanceof Error ? error.name : "";
  if (name === "TimeoutError" || name === "AbortError") return new ArrFailed(`${who} didn't answer within ${ms / 1000} seconds`);
  const cause = error instanceof Error && error.cause instanceof Error ? error.cause.message : "";
  if (cause.includes("redirect")) return new ArrFailed(`${who} answered with a redirect, which isn't followed`);
  return new ArrFailed(`couldn't reach ${who}`);
}

async function ask(url: string, headers: Record<string, string>, who: Who, o: ArrAsk, notFound: string | null): Promise<Response> {
  const fetcher = o.fetcher ?? fetch;
  const ms = o.ms ?? mediaCallMs;
  let response: Response;
  try {
    response = await fetcher(url, { method: "GET", headers, redirect: "error", signal: AbortSignal.timeout(ms) });
  } catch (error) {
    throw wentWrong(error, who, ms);
  }
  if (response.ok && response.status === 200) return response;
  await response.body?.cancel().catch(() => undefined);
  if (response.status === 401 || response.status === 403) throw new ArrFailed(`${who} refused the hub's key: check ${keyName[who]}`, response.status);
  if (response.status >= 300 && response.status < 400) throw new ArrFailed(`${who} answered with a redirect, which isn't followed`, response.status);
  if (response.status === 404 && notFound !== null) throw new ArrFailed(notFound, 404);
  throw new ArrFailed(`${who} replied ${response.status}`, response.status);
}

async function readCapped(response: Response, who: Who, o: ArrAsk, most: number, tooBig: string): Promise<Uint8Array> {
  const ms = o.ms ?? mediaCallMs;
  const length = Number(response.headers.get("content-length") ?? "0");
  if (!Number.isFinite(length) || length > most) {
    await response.body?.cancel().catch(() => undefined);
    throw new ArrFailed(tooBig);
  }
  if (response.body === null) return new Uint8Array(0);
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    let step: ReadableStreamReadResult<Uint8Array>;
    try {
      step = await reader.read();
    } catch (error) {
      throw wentWrong(error, who, ms);
    }
    if (step.done) break;
    size += step.value.byteLength;
    if (size > most) {
      await reader.cancel().catch(() => undefined);
      throw new ArrFailed(tooBig);
    }
    chunks.push(step.value);
  }
  return new Uint8Array(Buffer.concat(chunks));
}

function windowOf(from: Date, to: Date, who: Who): { from: number; to: number } {
  const start = from instanceof Date ? from.getTime() : Number.NaN;
  const end = to instanceof Date ? to.getTime() : Number.NaN;
  if (Number.isNaN(start) || Number.isNaN(end) || start > end || end - start > mostWindowDays * 24 * 60 * 60 * 1000) throw new ArrFailed(`the hub asked ${who} for an odd time window`);
  return { from: start, to: end };
}

async function readCalendar(o: CalendarAsk, who: Who, query: Record<string, string>): Promise<{ items: unknown[]; from: number; to: number }> {
  const span = windowOf(o.from, o.to, who);
  const base = baseOf(o.url, who);
  const headers = headersFor(o.key, who, "application/json");
  const params = new URLSearchParams({ start: new Date(span.from).toISOString(), end: new Date(span.to).toISOString(), ...query });
  const response = await ask(`${base}/api/v3/calendar?${params.toString()}`, headers, who, o, null);
  const bytes = await readCapped(response, who, o, replyMostBytes, `${who}'s reply was too big`);
  let body: unknown;
  try {
    body = JSON.parse(Buffer.from(bytes).toString("utf8"));
  } catch {
    throw new ArrFailed(`${who}'s reply wasn't JSON`);
  }
  if (!Array.isArray(body)) throw new ArrFailed(`${who}'s calendar wasn't what the hub expected`);
  return { items: body.slice(0, mostCalendarItems), ...span };
}

export async function readQueue(o: ArrAsk, who: Who): Promise<Queued[]> {
  const base = baseOf(o.url, who);
  const headers = headersFor(o.key, who, "application/json");
  const more: Record<string, string> = who === "Sonarr" ? { includeUnknownSeriesItems: "false", includeSeries: "true", includeEpisode: "true" } : { includeUnknownMovieItems: "false", includeMovie: "true" };
  const response = await ask(`${base}/api/v3/queue?${new URLSearchParams({ page: "1", pageSize: String(mostQueued), ...more }).toString()}`, headers, who, o, null);
  const bytes = await readCapped(response, who, o, replyMostBytes, `${who}'s reply was too big`);
  let body: unknown;
  try {
    body = JSON.parse(Buffer.from(bytes).toString("utf8"));
  } catch {
    throw new ArrFailed(`${who}'s reply wasn't JSON`);
  }
  if (!isObject(body) || !Array.isArray(body.records)) throw new ArrFailed(`${who}'s queue wasn't what the hub expected`);
  const byHash = new Map<string, Queued>();
  for (const record of body.records.slice(0, mostQueued)) {
    const one = queuedOf(record, who);
    if (one === null) continue;
    const before = byHash.get(one.hash);
    byHash.set(one.hash, before === undefined ? one : { ...before, season: before.season === one.season ? before.season : null, episode: before.season === one.season && before.episode === one.episode ? before.episode : null });
  }
  return [...byHash.values()];
}

export function queuedOf(record: unknown, who: Who): Queued | null {
  if (!isObject(record) || typeof record.downloadId !== "string" || !/^[0-9a-f]{40,64}$/i.test(record.downloadId)) return null;
  const thing = who === "Sonarr" ? record.series : record.movie;
  if (!isObject(thing)) return null;
  const title = tidyText(thing.title, mostTitleLength);
  if (title === "") return null;
  const id = idOf(thing.id);
  const poster = id === null || !hasPoster(thing.images) ? null : who === "Sonarr" ? `sonarr-series-${id}` : `radarr-movie-${id}`;
  const part = who === "Sonarr" && isObject(record.episode) ? record.episode : {};
  return { hash: record.downloadId.toLowerCase(), title, season: who === "Sonarr" ? (numberOf(record.seasonNumber) ?? numberOf(part.seasonNumber)) : null, episode: numberOf(part.episodeNumber), poster };
}

function soonestFirst(list: (Coming & { time: number })[]): Coming[] {
  return list
    .sort((a, b) => a.time - b.time || (a.title < b.title ? -1 : a.title > b.title ? 1 : 0))
    .slice(0, mostComing)
    .map(({ time: _time, ...coming }) => coming);
}

export async function readSonarr(o: CalendarAsk): Promise<Coming[]> {
  const { items, from, to } = await readCalendar(o, "Sonarr", { includeSeries: "true" });
  const list: (Coming & { time: number })[] = [];
  for (const item of items) {
    if (!isObject(item)) continue;
    const time = timeOf(item.airDateUtc);
    if (time === null || time < from || time >= to) continue;
    const show = isObject(item.series) ? item.series : null;
    const series = tidyText(show?.title, mostTitleLength) || null;
    const title = tidyText(item.title, mostTitleLength) || series;
    if (title === null) continue;
    const seriesId = idOf(item.seriesId) ?? idOf(show?.id);
    list.push({
      title,
      kind: "episode",
      series,
      season: numberOf(item.seasonNumber),
      episode: numberOf(item.episodeNumber),
      at: new Date(time).toISOString(),
      hasFile: item.hasFile === true,
      poster: seriesId !== null && hasPoster(show?.images) ? `sonarr-series-${seriesId}` : null,
      time,
    });
  }
  return soonestFirst(list);
}

export async function readRadarr(o: CalendarAsk): Promise<Coming[]> {
  const { items, from, to } = await readCalendar(o, "Radarr", {});
  const list: (Coming & { time: number })[] = [];
  for (const item of items) {
    if (!isObject(item)) continue;
    const times = [item.inCinemas, item.digitalRelease, item.physicalRelease].map(timeOf).filter((time): time is number => time !== null && time >= from && time < to);
    if (times.length === 0) continue;
    const time = Math.min(...times);
    const title = tidyText(item.title, mostTitleLength);
    if (title === "") continue;
    const movieId = idOf(item.id);
    list.push({
      title,
      kind: "film",
      series: null,
      season: null,
      episode: null,
      at: new Date(time).toISOString(),
      hasFile: item.hasFile === true,
      poster: movieId !== null && hasPoster(item.images) ? `radarr-movie-${movieId}` : null,
      time,
    });
  }
  return soonestFirst(list);
}

export async function arrPoster(o: PosterAsk): Promise<{ type: string; body: Uint8Array }> {
  const who: Who = o.kind === "movie" ? "Radarr" : "Sonarr";
  if ((o.kind !== "series" && o.kind !== "movie") || idOf(o.id) === null) throw new ArrFailed(`the hub asked ${who} for an odd poster`);
  const base = baseOf(o.url, who);
  const headers = headersFor(o.key, who, "image/jpeg, image/png, image/gif, image/webp");
  const response = await ask(`${base}/api/v3/mediacover/${o.id}/${o.size === "small" ? smallPosterFile : posterFile}`, headers, who, o, `${who} has no poster for that`);
  const type = (response.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (!(posterTypes as readonly string[]).includes(type)) {
    await response.body?.cancel().catch(() => undefined);
    throw new ArrFailed(`${who}'s poster wasn't a picture`);
  }
  const body = await readCapped(response, who, o, posterMostBytes, `${who}'s poster was too big`);
  if (body.byteLength === 0) throw new ArrFailed(`${who}'s poster wasn't a picture`);
  return { type, body };
}
