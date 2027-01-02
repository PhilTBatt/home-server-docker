import { readQueue, readRadarr, readSonarr, arrPoster } from "./arr.js";
import { readQbit, readSeerrRequests } from "./downloads-requests.js";
import { jellyfinPoster, readJellyfin } from "./jellyfin.js";
import { requestSeerr, searchSeerr } from "./seerr-request.js";
import { fitWhy, isObject, mostNameLength, mostWhoLength, tidyText, whyOf } from "./ask.js";
import { createPosterCache, type PosterCache } from "./posters.js";
import type { MediaSettings } from "./settings.js";
import { posterPattern, type Ask, type Coming, type Download, type DownloadTotals, type Found, type MediaPage, type MediaSources, type NewItem, type Picture, type Playing, type Poster, type Queued, type Request, type RequestOutcome, type SourceState } from "./types.js";

export type MediaReaders = {
  readJellyfin: typeof readJellyfin;
  jellyfinPoster: typeof jellyfinPoster;
  readSonarr: typeof readSonarr;
  readRadarr: typeof readRadarr;
  readQueue: typeof readQueue;
  arrPoster: typeof arrPoster;
  readQbit: typeof readQbit;
  readSeerrRequests: typeof readSeerrRequests;
  searchSeerr: typeof searchSeerr;
  requestSeerr: typeof requestSeerr;
};

export const realReaders: MediaReaders = { readJellyfin, jellyfinPoster, readSonarr, readRadarr, readQueue, arrPoster, readQbit, readSeerrRequests, searchSeerr, requestSeerr };

export type MediaKeys = { jellyfin: string; qbit: string };
export type MediaFacts = { jellyfin: SourceState["state"]; sonarr: SourceState["state"]; radarr: SourceState["state"]; qbit: SourceState["state"]; seerr: SourceState["state"]; shown: number; dropped: number };
export type Media = {
  page: () => Promise<MediaPage>;
  quick?: () => Promise<MediaPage>;
  poster: (id: string) => Promise<Picture | null>;
  search: (query: string) => Promise<{ found: Found[]; dropped: number } | { why: string }>;
  request: (mediaId: number, kind: Found["kind"]) => Promise<RequestOutcome>;
  posters: PosterCache;
};

export const keptMs = 60_000;
export const quickMs = 4_000;
export const quickOldMs = 12_000;
export const comingDays = 7;
export const mostPlaying = 4;
export const mostNewest = 12;
export const mostComing = 14;
export const mostDownloads = 8;
export const mostRequests = 8;
export const mostFound = 10;
export const mostStatusLength = 40;
export const couldntCheck = "couldn't check";

const hourMs = 60 * 60 * 1000;
const londonParts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

function londonOf(at: number): { day: string; hour: number; minute: number } {
  const parts = Object.fromEntries(londonParts.formatToParts(new Date(at)).map((part) => [part.type, part.value]));
  return { day: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour), minute: Number(parts.minute) };
}

function londonMidnight(year: number, month: number, day: number): number {
  const utc = Date.UTC(year, month - 1, day);
  const want = new Date(utc).toISOString().slice(0, 10);
  for (const back of [hourMs, 0]) {
    const at = londonOf(utc - back);
    if (at.day === want && at.hour === 0 && at.minute === 0) return utc - back;
  }
  return utc;
}

export function comingWindow(now: Date): { from: Date; to: Date } {
  const [year, month, day] = londonOf(now.getTime()).day.split("-").map(Number);
  return { from: new Date(londonMidnight(year, month, day)), to: new Date(londonMidnight(year, month, day + comingDays)) };
}
const newKinds = ["film", "episode", "series", "other"] as const;
const comingKinds = ["episode", "film"] as const;
const downloadStates = ["downloading", "paused", "seeding", "stalled", "queued", "done", "error", "other"] as const;
const requestKinds = ["film", "series"] as const;
const requestStates = ["pending", "approved", "available", "partly available", "declined", "processing", "other"] as const;
const foundStates = ["available", "requested", "none", "other"] as const;
const activeOrder: Record<Download["state"], number> = { error: 0, downloading: 1, stalled: 2, queued: 3, paused: 4, seeding: 5, done: 6, other: 7 };

type Tally = { dropped: number };

function oneOf<T extends string>(value: unknown, choices: readonly T[]): T | null {
  return choices.find((choice) => choice === value) ?? null;
}

function wholeOrNull(value: unknown, least: number, most: number): number | null | undefined {
  if (value === null || value === undefined) return null;
  return typeof value === "number" && Number.isInteger(value) && value >= least && value <= most ? value : undefined;
}

function fractionOrNull(value: unknown): number | null | undefined {
  if (value === null || value === undefined) return null;
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1 ? value : undefined;
}

function timeOrNull(value: unknown): string | null | undefined {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string" || value.length > 40) return undefined;
  const at = Date.parse(value);
  return Number.isFinite(at) ? new Date(at).toISOString() : undefined;
}

function textOrNull(value: unknown, most: number): string | null | undefined {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") return undefined;
  return tidyText(value, most) || null;
}

function posterOf(value: unknown): Poster {
  return typeof value === "string" && posterPattern.test(value) ? value : null;
}

function each<T>(items: unknown, check: (item: Record<string, unknown>) => T | null, tally: Tally): T[] {
  if (!Array.isArray(items)) return [];
  const kept: T[] = [];
  for (const item of items) {
    const checked = isObject(item) ? check(item) : null;
    if (checked === null) tally.dropped += 1;
    else kept.push(checked);
  }
  return kept;
}

export function checkNewItem(item: Record<string, unknown>): NewItem | null {
  const title = tidyText(item.title, mostNameLength);
  const kind = oneOf(item.kind, newKinds);
  const series = textOrNull(item.series, mostNameLength);
  const season = wholeOrNull(item.season, 0, 9999);
  const episode = wholeOrNull(item.episode, 0, 99999);
  const year = wholeOrNull(item.year, 1800, 2200);
  const addedAt = timeOrNull(item.addedAt);
  if (title === "" || kind === null || series === undefined || season === undefined || episode === undefined || year === undefined || addedAt === undefined) return null;
  return { title, kind, series, season, episode, year, addedAt, poster: posterOf(item.poster), minutes: wholeOrNull(item.minutes, 1, 100_000) ?? null, tmdb: wholeOrNull(item.tmdb, 1, 999_999_999) ?? null };
}

export function checkPlaying(item: Record<string, unknown>): Playing | null {
  const title = tidyText(item.title, mostNameLength);
  const series = textOrNull(item.series, mostNameLength);
  const who = textOrNull(item.who, mostWhoLength);
  const device = textOrNull(item.device, mostWhoLength);
  const progress = fractionOrNull(item.progress);
  if (title === "" || series === undefined || who === undefined || device === undefined || progress === undefined || typeof item.paused !== "boolean") return null;
  return { title, series, who, device, progress, paused: item.paused, poster: posterOf(item.poster) };
}

export function checkComing(item: Record<string, unknown>): Coming | null {
  const title = tidyText(item.title, mostNameLength);
  const kind = oneOf(item.kind, comingKinds);
  const series = textOrNull(item.series, mostNameLength);
  const season = wholeOrNull(item.season, 0, 9999);
  const episode = wholeOrNull(item.episode, 0, 99999);
  const at = timeOrNull(item.at);
  if (title === "" || kind === null || series === undefined || season === undefined || episode === undefined || at === undefined || at === null || typeof item.hasFile !== "boolean") return null;
  return { title, kind, series, season, episode, at, hasFile: item.hasFile, poster: posterOf(item.poster) };
}

export function checkDownload(item: Record<string, unknown>): Download | null {
  const name = tidyText(item.name, mostNameLength);
  const progress = fractionOrNull(item.progress);
  const state = oneOf(item.state, downloadStates);
  const etaSeconds = wholeOrNull(item.etaSeconds, 0, 100 * 365 * 24 * 3600);
  const sizeBytes = wholeOrNull(item.sizeBytes, 0, Number.MAX_SAFE_INTEGER);
  if (name === "" || progress === undefined || progress === null || state === null || etaSeconds === undefined || sizeBytes === undefined) return null;
  return {
    name,
    progress,
    state,
    etaSeconds,
    sizeBytes,
    speed: wholeOrNull(item.speed, 0, Number.MAX_SAFE_INTEGER) ?? null,
    seeds: wholeOrNull(item.seeds, 0, Number.MAX_SAFE_INTEGER) ?? null,
    doneAt: timeOrNull(item.doneAt) ?? null,
    title: textOrNull(item.title, mostNameLength) ?? null,
    season: wholeOrNull(item.season, 0, 9999) ?? null,
    episode: wholeOrNull(item.episode, 0, 99999) ?? null,
    poster: posterOf(item.poster),
  };
}

export function checkRequest(item: Record<string, unknown>): Request | null {
  const title = tidyText(item.title, mostNameLength);
  const kind = oneOf(item.kind, requestKinds);
  const status = oneOf(item.status, requestStates);
  const requestedAt = timeOrNull(item.requestedAt);
  const by = textOrNull(item.by, mostWhoLength);
  const tmdb = wholeOrNull(item.tmdb, 1, 999_999_999);
  if (title === "" || kind === null || status === null || requestedAt === undefined || by === undefined || tmdb === undefined || tmdb === null) return null;
  return { title, kind, status, requestedAt, by, tmdb, owner: item.owner === true };
}

export function checkFound(item: Record<string, unknown>): Found | null {
  const mediaId = wholeOrNull(item.mediaId, 1, 999_999_999);
  const kind = oneOf(item.kind, requestKinds);
  const title = tidyText(item.title, mostNameLength);
  const year = wholeOrNull(item.year, 1800, 2200);
  const status = oneOf(item.status, foundStates);
  if (mediaId === undefined || mediaId === null || kind === null || title === "" || year === undefined || status === null) return null;
  return { mediaId, kind, title, year, status };
}

function newestFirst(a: string | null, b: string | null): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a < b ? 1 : -1;
}

function soonerFirst(a: Pick<Download, "etaSeconds">, b: Pick<Download, "etaSeconds">): number {
  return (a.etaSeconds ?? Number.MAX_SAFE_INTEGER) - (b.etaSeconds ?? Number.MAX_SAFE_INTEGER);
}

export type Outcome<T> = { state: "off" } | { state: "failed"; why: string } | { state: "ok"; value: T };
export type MediaReads = {
  jellyfin: Outcome<{ newest: unknown; playing: unknown }>;
  sonarr: Outcome<unknown>;
  radarr: Outcome<unknown>;
  qbit: Outcome<unknown>;
  seerr: Outcome<unknown>;
  queued?: readonly Queued[];
};

export function safeWhy(why: unknown, secrets: readonly string[]): string {
  if (typeof why !== "string") return couldntCheck;
  const fitted = fitWhy(why);
  return why === "" || secrets.some((secret) => secret !== "" && fitted.includes(secret)) ? couldntCheck : fitted;
}

function stateOf(outcome: Outcome<unknown>, secrets: readonly string[]): SourceState {
  if (outcome.state === "ok") return { state: "ok", why: null };
  if (outcome.state === "off") return { state: "off", why: null };
  return { state: "failed", why: safeWhy(outcome.why, secrets) };
}

function valueOf(outcome: Outcome<unknown>): unknown {
  return outcome.state === "ok" ? outcome.value : undefined;
}

export function comingDown(download: Pick<Download, "state" | "progress">): boolean {
  return download.progress < 1 && download.state !== "seeding" && download.state !== "done" && download.state !== "other";
}

export function stuckDown(download: Pick<Download, "state">): boolean {
  return download.state === "stalled" || download.state === "error";
}

export function totalsOf(downloads: readonly Download[]): DownloadTotals {
  const speeds = downloads.filter((one) => one.state === "downloading").map((one) => one.speed);
  return { coming: downloads.filter(comingDown).length, stuck: downloads.filter((one) => comingDown(one) && stuckDown(one)).length, speed: speeds.length === 0 || speeds.includes(null) ? null : speeds.reduce<number>((sum, speed) => sum + (speed ?? 0), 0) };
}

function named(torrents: unknown, queued: readonly Queued[]): unknown {
  if (!Array.isArray(torrents)) return torrents;
  const byHash = new Map(queued.map((one) => [one.hash, one]));
  return torrents.map((torrent: unknown) => {
    if (!isObject(torrent)) return torrent;
    const known = typeof torrent.hash === "string" ? byHash.get(torrent.hash) : undefined;
    return { ...torrent, title: known?.title ?? null, season: known?.season ?? null, episode: known?.episode ?? null, poster: known?.poster ?? null };
  });
}

export function mediaPage(reads: MediaReads, requestsOn: boolean, now: Date, secrets: readonly string[] = []): { page: MediaPage; dropped: number } {
  const tally: Tally = { dropped: 0 };
  const jellyfin = valueOf(reads.jellyfin);
  const fromJellyfin = isObject(jellyfin) ? jellyfin : {};
  const playing = each(fromJellyfin.playing, checkPlaying, tally).slice(0, mostPlaying);
  const newest = each(fromJellyfin.newest, checkNewItem, tally).sort((a, b) => newestFirst(a.addedAt, b.addedAt)).slice(0, mostNewest);
  const window = comingWindow(now);
  const from = window.from.getTime();
  const to = window.to.getTime();
  const coming = [...each(valueOf(reads.sonarr), checkComing, tally), ...each(valueOf(reads.radarr), checkComing, tally)]
    .filter((item) => {
      const at = Date.parse(item.at);
      return at >= from && at < to;
    })
    .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0))
    .slice(0, mostComing);
  const everyDownload = each(named(valueOf(reads.qbit), reads.queued ?? []), checkDownload, tally);
  const downloads = everyDownload
    .map((item, place) => ({ item, place }))
    .sort((a, b) => activeOrder[a.item.state] - activeOrder[b.item.state] || soonerFirst(a.item, b.item) || newestFirst(a.item.doneAt, b.item.doneAt) || a.place - b.place)
    .map(({ item }) => item)
    .slice(0, mostDownloads);
  const requests = each(valueOf(reads.seerr), checkRequest, tally).sort((a, b) => newestFirst(a.requestedAt, b.requestedAt)).slice(0, mostRequests);
  const sources: MediaSources = {
    jellyfin: stateOf(reads.jellyfin, secrets),
    sonarr: stateOf(reads.sonarr, secrets),
    radarr: stateOf(reads.radarr, secrets),
    qbit: stateOf(reads.qbit, secrets),
    seerr: stateOf(reads.seerr, secrets),
  };
  return { page: { kind: "media", sources, playing, newest, coming, downloads, downloadTotals: totalsOf(everyDownload), requests, requestsOn }, dropped: tally.dropped };
}

export function requestAnswer(answer: unknown, secrets: readonly string[]): RequestOutcome {
  if (!isObject(answer)) return { ok: false, why: couldntCheck };
  if (answer.ok === true) return { ok: true, status: tidyText(answer.status, mostStatusLength) || "requested" };
  if (answer.ok === false) return { ok: false, why: safeWhy(answer.why, secrets) };
  return { ok: false, why: couldntCheck };
}

async function outcome<T>(read: (() => Promise<T>) | null, who: string): Promise<Outcome<T>> {
  if (read === null) return { state: "off" };
  try {
    return { state: "ok", value: await read() };
  } catch (error) {
    return { state: "failed", why: whyOf(error, who) };
  }
}

export function secretsOf(settings: MediaSettings, keys: MediaKeys): string[] {
  return [keys.jellyfin, keys.qbit, settings.sonarrKey, settings.radarrKey, settings.seerrKey].filter((key) => key !== "");
}

export function createMedia(settings: MediaSettings, keys: MediaKeys, options: { readers?: Partial<MediaReaders>; fetcher?: typeof fetch; ms?: number; now?: () => Date; log?: (facts: MediaFacts) => void } = {}): Media {
  const readers: MediaReaders = { ...realReaders, ...options.readers };
  const now = options.now ?? (() => new Date());
  const ask: Ask = { fetcher: options.fetcher, ms: options.ms, now: () => now().getTime() };
  const secrets = secretsOf(settings, keys);
  let kept: { at: number; page: Promise<MediaPage> } | null = null;
  let shownPosters = new Set<string>();
  let held: { rest: Omit<Parameters<typeof mediaPage>[0], "qbit">; at: number } | null = null;
  let quickly: { at: number; page: Promise<MediaPage>; done: MediaPage | null } | null = null;

  const readAll = async (): Promise<MediaPage> => {
    const at = now();
    const { from: since, to: until } = comingWindow(at);
    const naming = (on: boolean, url: string, key: string, who: "Sonarr" | "Radarr") => (settings.qbit && on ? readers.readQueue({ ...ask, url, key }, who).catch(() => []) : Promise.resolve([]));
    const [jellyfin, sonarr, radarr, qbit, seerr, fromSonarr, fromRadarr] = await Promise.all([
      outcome(settings.jellyfin ? () => readers.readJellyfin({ ...ask, url: settings.jellyfinUrl, key: keys.jellyfin }) : null, "Jellyfin"),
      outcome(settings.sonarr ? () => readers.readSonarr({ ...ask, url: settings.sonarrUrl, key: settings.sonarrKey, from: since, to: until }) : null, "Sonarr"),
      outcome(settings.radarr ? () => readers.readRadarr({ ...ask, url: settings.radarrUrl, key: settings.radarrKey, from: since, to: until }) : null, "Radarr"),
      outcome(settings.qbit ? () => readers.readQbit({ ...ask, url: settings.qbitUrl, key: keys.qbit }) : null, "qBittorrent"),
      outcome(settings.seerr ? () => readers.readSeerrRequests({ ...ask, url: settings.seerrUrl, key: settings.seerrKey }) : null, "Seerr"),
      naming(settings.sonarr, settings.sonarrUrl, settings.sonarrKey, "Sonarr"),
      naming(settings.radarr, settings.radarrUrl, settings.radarrKey, "Radarr"),
    ]);
    const rest = { jellyfin, sonarr, radarr, seerr, queued: [...fromSonarr, ...fromRadarr] };
    held = { rest, at: at.getTime() };
    return built({ ...rest, qbit }, at);
  };

  const built = (read: Parameters<typeof mediaPage>[0], at: Date, quiet = false): MediaPage => {
    const { page, dropped } = mediaPage(read, settings.requests, at, secrets);
    const shown = page.playing.length + page.newest.length + page.coming.length + page.downloads.length + page.requests.length;
    shownPosters = new Set([...page.playing, ...page.newest, ...page.coming, ...page.downloads].flatMap((item) => (item.poster === null ? [] : [item.poster])));
    if (!quiet) options.log?.({ jellyfin: page.sources.jellyfin.state, sonarr: page.sources.sonarr.state, radarr: page.sources.radarr.state, qbit: page.sources.qbit.state, seerr: page.sources.seerr.state, shown, dropped });
    return page;
  };

  const whole = (): Promise<MediaPage> => {
    const at = now().getTime();
    if (kept === null || at - kept.at >= keptMs || at < kept.at) {
      const one = { at, page: readAll() };
      kept = one;
      quickly = null;
      one.page.catch(() => {
        if (kept === one) kept = null;
      });
    }
    return kept.page;
  };

  const quick = async (): Promise<MediaPage> => {
    const page = await whole();
    const at = now();
    const stamp = at.getTime();
    const from = kept;
    if (!settings.qbit || held === null || from === null || stamp - from.at < quickMs || stamp < from.at) return page;
    const before = quickly;
    let going = before;
    if (before === null || stamp - before.at >= quickMs || stamp < before.at) {
      const rest = held.rest;
      const one: { at: number; page: Promise<MediaPage>; done: MediaPage | null } = { at: stamp, done: null, page: outcome(() => readers.readQbit({ ...ask, url: settings.qbitUrl, key: keys.qbit }), "qBittorrent").then((qbit) => (kept === from && qbit.state === "ok" ? built({ ...rest, qbit }, at, true) : page)) };
      quickly = one;
      going = one;
      one.page.then((made) => (one.done = made), () => {
        if (quickly === one) quickly = null;
      });
      if (before !== null && before.done !== null && stamp - before.at < quickOldMs && stamp >= before.at) return before.done;
    }
    return going === null ? page : going.page.catch(() => page);
  };

  const small = settings.posterSize === "small" ? { size: "small" as const } : {};
  const posters = createPosterCache((address) => {
    if (address.source === "jellyfin") return settings.jellyfin ? readers.jellyfinPoster({ ...ask, url: settings.jellyfinUrl, key: keys.jellyfin, itemId: address.itemId, ...small }) : null;
    if (address.source === "sonarr") return settings.sonarr ? readers.arrPoster({ ...ask, url: settings.sonarrUrl, key: settings.sonarrKey, kind: "series", id: address.id, ...small }) : null;
    return settings.radarr ? readers.arrPoster({ ...ask, url: settings.radarrUrl, key: settings.radarrKey, kind: "movie", id: address.id, ...small }) : null;
  }, () => now().getTime());

  return {
    posters,
    poster: async (id) => (shownPosters.has(id) ? posters.get(id) : null),
    search: async (query) => {
      const tally: Tally = { dropped: 0 };
      let answer: unknown;
      try {
        answer = await readers.searchSeerr({ ...ask, url: settings.seerrUrl, key: settings.seerrKey, query });
      } catch (error) {
        return { why: safeWhy(whyOf(error, "Seerr"), secrets) };
      }
      if (!Array.isArray(answer)) return { why: couldntCheck };
      const found = each(answer, checkFound, tally);
      return { found: found.slice(0, mostFound), dropped: tally.dropped };
    },
    request: async (mediaId, kind) => {
      let answer: unknown;
      try {
        answer = await readers.requestSeerr({ ...ask, url: settings.seerrUrl, key: settings.seerrKey, mediaId, kind });
      } catch (error) {
        return { ok: false, why: safeWhy(whyOf(error, "Seerr"), secrets) };
      } finally {
        kept = null;
      }
      return requestAnswer(answer, secrets);
    },
    page: async () => whole(),
    quick,
  };
}
