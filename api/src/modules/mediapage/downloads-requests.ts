import { cutUnits, unseenCharacters } from "../../unseen.js";
import { askJson as askSourceJson, isObject, SourceFailed } from "./ask.js";
import type { Ask, Download, Request, Torrent } from "./types.js";

export type { Download, Request } from "./types.js";

function askJson(url: string, headers: Record<string, string>, who: string, refused: (status: number) => string, ask: Ask): Promise<unknown> {
  return askSourceJson(url, { headers: { accept: "application/json", ...headers } }, who, refused, ask);
}


export const qbitNoEta = 8_640_000;
export const mostTorrents = 500;
export const requestsTaken = 8;
export const nameMost = 80;
export const byMost = 40;
export const titlesAtOnce = 4;
export const seerrOwner = 1;

export const qbitStates: Record<string, Download["state"]> = {
  downloading: "downloading",
  forcedDL: "downloading",
  metaDL: "downloading",
  forcedMetaDL: "downloading",
  allocating: "downloading",
  stoppedDL: "paused",
  pausedDL: "paused",
  stalledDL: "stalled",
  queuedDL: "queued",
  uploading: "seeding",
  forcedUP: "seeding",
  stalledUP: "seeding",
  stoppedUP: "done",
  pausedUP: "done",
  queuedUP: "done",
  checkingDL: "queued",
  checkingUP: "queued",
  checkingResumeData: "queued",
  moving: "other",
  error: "error",
  missingFiles: "error",
};

export function tidy(value: unknown, most: number): string | null {
  if (typeof value !== "string") return null;
  const text = value.slice(0, 4096).replace(unseenCharacters, " ").replace(/\s+/g, " ").trim();
  return text === "" ? null : cutUnits(text, most).trimEnd();
}

function baseOf(url: string): string {
  return url.replace(/\/+$/, "");
}

function wholeAtLeast(value: unknown, least: number): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= least ? value : null;
}

export function qbitRefused(status: number): string {
  if (status === 401 || status === 403) return `qBittorrent refused the hub's key (${status}): check QBIT_API_KEY`;
  return `qBittorrent replied ${status}`;
}

export function seerrRefused(status: number): string {
  if (status === 401 || status === 403) return `Seerr refused the hub's key (${status}): check SEERR_API_KEY`;
  return `Seerr replied ${status}`;
}

function sharingOf(value: Record<string, unknown>): number | null {
  const connected = wholeAtLeast(value.num_seeds, 0);
  const everyone = wholeAtLeast(value.num_complete, 0);
  return connected === null || everyone === null ? null : Math.max(connected, everyone);
}

function doneAtOf(value: unknown): string | null {
  const seconds = wholeAtLeast(value, 1);
  return seconds === null || seconds > 10_000_000_000 ? null : new Date(seconds * 1000).toISOString();
}

export function downloadOf(value: unknown): Torrent | null {
  if (!isObject(value)) return null;
  const name = tidy(value.name, nameMost);
  const progress = typeof value.progress === "number" && Number.isFinite(value.progress) ? Math.min(1, Math.max(0, value.progress)) : null;
  if (name === null || progress === null) return null;
  const state = typeof value.state === "string" && Object.hasOwn(qbitStates, value.state) ? qbitStates[value.state] : "other";
  const eta = wholeAtLeast(value.eta, 0);
  return {
    name,
    progress,
    state,
    etaSeconds: eta === null || eta >= qbitNoEta || progress >= 1 ? null : eta,
    sizeBytes: wholeAtLeast(value.size, 0),
    speed: wholeAtLeast(value.dlspeed, 0),
    seeds: sharingOf(value),
    doneAt: progress >= 1 ? doneAtOf(value.completion_on) : null,
    hash: typeof value.hash === "string" && /^[0-9a-f]{40,64}$/i.test(value.hash) ? value.hash.toLowerCase() : null,
  };
}

export function qbitUrl(url: string): string {
  return `${baseOf(url)}/api/v2/torrents/info?filter=all&sort=added_on&reverse=true`;
}

export async function readQbit(o: Ask & { url: string; key: string }): Promise<Torrent[]> {
  const body = await askJson(qbitUrl(o.url), { authorization: `Bearer ${o.key}` }, "qBittorrent", qbitRefused, o);
  if (!Array.isArray(body)) throw new SourceFailed("qBittorrent's torrent list wasn't what the hub expected");
  return body.slice(0, mostTorrents).flatMap((one) => downloadOf(one) ?? []);
}

export function requestStatusOf(request: number | null, media: number | null): Request["status"] {
  if (request === 1) return "pending";
  if (request === 3) return "declined";
  if (request !== 2 && request !== 5) return "other";
  if (media === 5) return "available";
  if (media === 4) return "partly available";
  if (media === 3) return "processing";
  return request === 2 ? "approved" : "other";
}

function personOf(value: unknown): string | null {
  if (!isObject(value)) return null;
  for (const field of ["displayName", "username", "jellyfinUsername", "plexUsername"]) {
    const name = tidy(value[field], byMost);
    if (name !== null && !name.includes("@")) return name;
  }
  return null;
}

function whenOf(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 40) return null;
  const at = Date.parse(value);
  return Number.isNaN(at) ? null : new Date(at).toISOString();
}

type Asked = { kind: Request["kind"]; tmdbId: number; status: Request["status"]; requestedAt: string | null; by: string | null; owner: boolean };

export function askedOf(value: unknown): Asked | null {
  if (!isObject(value)) return null;
  const media = isObject(value.media) ? value.media : null;
  if (media === null) return null;
  const type = typeof value.type === "string" ? value.type : media.mediaType;
  const kind = type === "movie" ? "film" : type === "tv" ? "series" : null;
  const tmdbId = wholeAtLeast(media.tmdbId, 1);
  if (kind === null || tmdbId === null || tmdbId > 999_999_999) return null;
  const mediaStatus = wholeAtLeast(value.is4k === true ? media.status4k : media.status, 0);
  return { kind, tmdbId, status: requestStatusOf(wholeAtLeast(value.status, 0), mediaStatus), requestedAt: whenOf(value.createdAt), by: personOf(value.requestedBy), owner: isObject(value.requestedBy) && value.requestedBy.id === seerrOwner };
}

export function seerrRequestsUrl(url: string): string {
  return `${baseOf(url)}/api/v1/request?take=${requestsTaken}&skip=0&filter=all&sort=added&sortDirection=desc`;
}

export function seerrTitleUrl(url: string, kind: Request["kind"], tmdbId: number): string {
  return `${baseOf(url)}/api/v1/${kind === "film" ? "movie" : "tv"}/${tmdbId}`;
}

export const unknownTitle: Record<Request["kind"], string> = { film: "A film whose title couldn't be read", series: "A series whose title couldn't be read" };

export async function readSeerrRequests(o: Ask & { url: string; key: string }): Promise<Request[]> {
  const headers = { "x-api-key": o.key };
  const body = await askJson(seerrRequestsUrl(o.url), headers, "Seerr", seerrRefused, o);
  if (!isObject(body) || !Array.isArray(body.results)) throw new SourceFailed("Seerr's request list wasn't what the hub expected");
  const asked = body.results.slice(0, requestsTaken).flatMap((one) => askedOf(one) ?? []);
  const wanted = [...new Map(asked.map((one) => [`${one.kind}-${one.tmdbId}`, one])).entries()];
  const titles = new Map<string, string | null>();
  let next = 0;
  const worker = async () => {
    while (next < wanted.length) {
      const [id, one] = wanted[next];
      next += 1;
      const details = await askJson(seerrTitleUrl(o.url, one.kind, one.tmdbId), headers, "Seerr", seerrRefused, o).catch(() => null);
      titles.set(id, isObject(details) ? tidy(one.kind === "film" ? details.title : details.name, nameMost) : null);
    }
  };
  await Promise.all(Array.from({ length: Math.min(titlesAtOnce, wanted.length) }, worker));
  return asked.map((one) => ({
    title: titles.get(`${one.kind}-${one.tmdbId}`) ?? unknownTitle[one.kind],
    kind: one.kind,
    status: one.status,
    requestedAt: one.requestedAt,
    by: one.by,
    tmdb: one.tmdbId,
    owner: one.owner,
  }));
}
