import { unseenCharacters } from "../../unseen.js";
import { askReply, isObject, SourceFailed } from "./ask.js";
import { seerrTitleUrl, tidy } from "./downloads-requests.js";
import type { Ask, Found, RequestOutcome } from "./types.js";

export type { Found } from "./types.js";

export type Requested = RequestOutcome;
export type SeerrAsk = Ask & { url: string; key: string };

export const mostQueryLength = 100;
export const mostFound = 10;
export const mostTitleLength = 80;
export const mostMediaId = 999_999_999;

export const searchWhys = {
  empty: "there's nothing to search for",
  long: `a search is at most ${mostQueryLength} characters`,
  key: "Seerr refused the hub's key: check SEERR_API_KEY",
  refused: "Seerr couldn't search just now",
  odd: "Seerr's search reply wasn't as expected",
} as const;

export const requestWhys = {
  mediaId: "that isn't a title Seerr can request",
  kind: "only a film or a series can be requested",
  key: "Seerr refused the hub's key: check SEERR_API_KEY",
  notAllowed: "Seerr said no: no permission, over quota or blocklisted",
  already: "Seerr already has a request for this",
  noSeasons: "Seerr had no seasons left to request: all requested or available",
  notFound: "Seerr couldn't find that title",
  bad: "Seerr didn't accept the request",
  broke: "Seerr couldn't make the request just now",
  other: "Seerr refused the request",
  timeout: "Seerr didn't answer in 5 seconds: the request may or may not have gone in",
  redirect: "Seerr answered with a redirect, which isn't followed",
  unreachable: "couldn't reach Seerr",
} as const;

export const requestStatuses: Record<number, string> = { 1: "pending", 2: "approved", 3: "declined", 4: "failed", 5: "completed" };

export function tidyText(text: string, most: number): string {
  const flat = text.replace(unseenCharacters, " ").replace(/\s+/g, " ").trim();
  let cut = "";
  for (const one of flat) {
    if (cut.length + one.length > most) break;
    cut += one;
  }
  return cut.trim();
}

export function encodeQuery(query: string): string {
  return encodeURIComponent(query).replace(/[!'()*]/g, (one) => `%${one.charCodeAt(0).toString(16).toUpperCase()}`);
}

function base(url: string): string {
  return url.replace(/\/+$/, "");
}

function headers(key: string, body: boolean): Record<string, string> {
  return body ? { "x-api-key": key, accept: "application/json", "content-type": "application/json" } : { "x-api-key": key, accept: "application/json" };
}

export function searchQuery(query: string): string {
  const tidy = tidyText(typeof query === "string" ? query : "", Number.MAX_SAFE_INTEGER);
  if (tidy === "") throw new SourceFailed(searchWhys.empty);
  if (tidy.length > mostQueryLength) throw new SourceFailed(searchWhys.long);
  return tidy;
}

export function validMediaId(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0 && value <= mostMediaId;
}

function yearOf(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const match = /^(\d{4})-\d{2}-\d{2}$/.exec(value);
  if (match === null) return null;
  const year = Number(match[1]);
  return year >= 1870 && year <= 2200 ? year : null;
}

function foundStatus(mediaInfo: unknown): Found["status"] {
  if (mediaInfo === undefined || mediaInfo === null) return "none";
  if (!isObject(mediaInfo)) return "other";
  const status = mediaInfo.status;
  if (status === undefined || status === 1 || status === 7) return "none";
  if (status === 2 || status === 3) return "requested";
  if (status === 5) return "available";
  return "other";
}

export function foundOf(results: unknown[]): { found: Found[]; dropped: number } {
  const found: Found[] = [];
  let dropped = 0;
  for (const one of results) {
    if (isObject(one) && one.mediaType !== "movie" && one.mediaType !== "tv") continue;
    if (!isObject(one) || !validMediaId(one.id)) {
      dropped += 1;
      continue;
    }
    const film = one.mediaType === "movie";
    const name = film ? one.title : one.name;
    const title = typeof name === "string" ? tidyText(name, mostTitleLength) : "";
    if (title === "") {
      dropped += 1;
      continue;
    }
    if (found.length < mostFound) found.push({ mediaId: one.id, kind: film ? "film" : "series", title, year: yearOf(film ? one.releaseDate : one.firstAirDate), status: foundStatus(one.mediaInfo) });
  }
  return { found, dropped };
}

export async function searchSeerr(o: SeerrAsk & { query: string }): Promise<Found[]> {
  const query = searchQuery(o.query);
  const reply = await askReply(`${base(o.url)}/api/v1/search?query=${encodeQuery(query)}`, { headers: headers(o.key, false) }, "Seerr", o);
  if (reply.status === 401 || reply.status === 403) throw new SourceFailed(searchWhys.key, reply.status);
  if (reply.status !== 200) throw new SourceFailed(searchWhys.refused, reply.status);
  if (!isObject(reply.body) || !Array.isArray(reply.body.results)) throw new SourceFailed(searchWhys.odd, reply.status);
  return foundOf(reply.body.results).found;
}

function refusedWhy(status: number): string {
  if (status === 401) return requestWhys.key;
  if (status === 403) return requestWhys.notAllowed;
  if (status === 409) return requestWhys.already;
  if (status === 404) return requestWhys.notFound;
  if (status === 400 || status === 422) return requestWhys.bad;
  if (status >= 500) return requestWhys.broke;
  return requestWhys.other;
}

function failedWhy(error: unknown): string {
  if (!(error instanceof SourceFailed)) return requestWhys.unreachable;
  if (error.message.includes("redirect")) return requestWhys.redirect;
  if (error.message.includes("didn't answer")) return requestWhys.timeout;
  return requestWhys.unreachable;
}

export async function requestSeerr(o: SeerrAsk & { mediaId: number; kind: "film" | "series" }): Promise<Requested> {
  if (!validMediaId(o.mediaId)) return { ok: false, why: requestWhys.mediaId };
  if (o.kind !== "film" && o.kind !== "series") return { ok: false, why: requestWhys.kind };
  const body = o.kind === "film" ? { mediaType: "movie", mediaId: o.mediaId } : { mediaType: "tv", mediaId: o.mediaId, seasons: "all" };
  let reply: { status: number; body: unknown };
  try {
    reply = await askReply(`${base(o.url)}/api/v1/request`, { method: "POST", headers: headers(o.key, true), body: JSON.stringify(body) }, "Seerr", o);
  } catch (error) {
    if (error instanceof SourceFailed && error.status !== null) return answered(error.status, undefined);
    return { ok: false, why: failedWhy(error) };
  }
  return answered(reply.status, reply.body);
}

function answered(status: number, body: unknown): Requested {
  if (status === 202) return { ok: false, why: requestWhys.noSeasons };
  if (status === 200 || status === 201) {
    const made = isObject(body) && typeof body.status === "number" ? requestStatuses[body.status] : undefined;
    return { ok: true, status: made ?? "other" };
  }
  if (status >= 200 && status <= 299) return { ok: false, why: requestWhys.other };
  return { ok: false, why: refusedWhy(status) };
}

export type Looked = { kind: Found["kind"]; mediaId: number; title: string; year: number | null; status: Found["status"] };

export const lookUpWhys = {
  mediaId: "that isn't a title Seerr can look up",
  key: "Seerr refused the hub's key: check SEERR_API_KEY",
  notFound: "Seerr has no such title",
  refused: "Seerr couldn't look the title up just now",
  odd: "Seerr's reply about the title wasn't as expected",
  timeout: "Seerr didn't answer in 5 seconds",
  redirect: requestWhys.redirect,
  unreachable: requestWhys.unreachable,
} as const;

// Seerr's own title for one id, for the question Phil hears before a request: GET /api/v1/movie/:id or /api/v1/tv/:id,
// the same address the requests list reads titles from (seerrTitleUrl). Never throws: every failure is a fixed why.
export async function lookUpSeerr(o: SeerrAsk & { mediaId: number; kind: Found["kind"] }): Promise<Looked | { why: string }> {
  if (!validMediaId(o.mediaId) || (o.kind !== "film" && o.kind !== "series")) return { why: lookUpWhys.mediaId };
  let reply: { status: number; body: unknown };
  try {
    reply = await askReply(seerrTitleUrl(o.url, o.kind, o.mediaId), { headers: headers(o.key, false) }, "Seerr", o);
  } catch (error) {
    const why = failedWhy(error);
    if (why === requestWhys.timeout) return { why: lookUpWhys.timeout };
    if (why === requestWhys.unreachable && error instanceof SourceFailed && error.status !== null) return { why: lookUpWhys.odd };
    return { why };
  }
  if (reply.status === 401 || reply.status === 403) return { why: lookUpWhys.key };
  if (reply.status === 404) return { why: lookUpWhys.notFound };
  if (reply.status !== 200) return { why: lookUpWhys.refused };
  const body = reply.body;
  if (!isObject(body) || body.id !== o.mediaId) return { why: lookUpWhys.odd };
  const title = tidy(o.kind === "film" ? body.title : body.name, mostTitleLength);
  if (title === null) return { why: lookUpWhys.odd };
  return { kind: o.kind, mediaId: o.mediaId, title, year: yearOf(o.kind === "film" ? body.releaseDate : body.firstAirDate), status: foundStatus(body.mediaInfo) };
}
