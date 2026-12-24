export type SourceState = { state: "ok" | "off" | "failed"; why: string | null };
export type Poster = string | null;
export type Ask = { fetcher?: typeof fetch; now?: () => number; ms?: number };

export type NewItem = { title: string; kind: "film" | "episode" | "series" | "other"; series: string | null; season: number | null; episode: number | null; year: number | null; addedAt: string | null; poster: Poster; minutes: number | null; tmdb: number | null };
export type Playing = { title: string; series: string | null; who: string | null; device: string | null; progress: number | null; paused: boolean; poster: Poster };
export type Coming = { title: string; kind: "episode" | "film"; series: string | null; season: number | null; episode: number | null; at: string; hasFile: boolean; poster: Poster };
export type Download = { name: string; progress: number; state: "downloading" | "paused" | "seeding" | "stalled" | "queued" | "done" | "error" | "other"; etaSeconds: number | null; sizeBytes: number | null; speed: number | null; seeds: number | null; doneAt: string | null; title: string | null; season: number | null; episode: number | null; poster: Poster };
export type Torrent = Omit<Download, "title" | "season" | "episode" | "poster"> & { hash: string | null };
export type Queued = { hash: string; title: string; season: number | null; episode: number | null; poster: Poster };
export type DownloadTotals = { coming: number; stuck: number; speed: number | null };
export type Request = { title: string; kind: "film" | "series"; status: "pending" | "approved" | "available" | "partly available" | "declined" | "processing" | "other"; requestedAt: string | null; by: string | null; tmdb: number; owner: boolean };
export type Found = { mediaId: number; kind: "film" | "series"; title: string; year: number | null; status: "available" | "requested" | "none" | "other" };
export type Picture = { type: string; body: Uint8Array };
export type RequestOutcome = { ok: true; status: string } | { ok: false; why: string };

export type MediaSources = { jellyfin: SourceState; sonarr: SourceState; radarr: SourceState; qbit: SourceState; seerr: SourceState };
export type MediaPage = {
  kind: "media";
  sources: MediaSources;
  playing: Playing[];
  newest: NewItem[];
  coming: Coming[];
  downloads: Download[];
  downloadTotals: DownloadTotals;
  requests: Request[];
  requestsOn: boolean;
};

export const posterPattern = /^(jellyfin-item-[0-9a-f]{32}|sonarr-series-\d{1,9}|radarr-movie-\d{1,9})$/;

export function isPoster(value: unknown): value is string {
  return typeof value === "string" && posterPattern.test(value);
}

export function jellyfinPosterId(itemId: string): Poster {
  const id = `jellyfin-item-${itemId.toLowerCase()}`;
  return posterPattern.test(id) ? id : null;
}

export function sonarrPosterId(seriesId: number): Poster {
  return Number.isSafeInteger(seriesId) && seriesId >= 0 && seriesId <= 999_999_999 ? `sonarr-series-${seriesId}` : null;
}

export function radarrPosterId(movieId: number): Poster {
  return Number.isSafeInteger(movieId) && movieId >= 0 && movieId <= 999_999_999 ? `radarr-movie-${movieId}` : null;
}

export type PosterAddress = { source: "jellyfin"; itemId: string } | { source: "sonarr"; id: number } | { source: "radarr"; id: number };

export function posterAddress(id: string): PosterAddress | null {
  if (!posterPattern.test(id)) return null;
  if (id.startsWith("jellyfin-item-")) return { source: "jellyfin", itemId: id.slice("jellyfin-item-".length) };
  if (id.startsWith("sonarr-series-")) return { source: "sonarr", id: Number(id.slice("sonarr-series-".length)) };
  return { source: "radarr", id: Number(id.slice("radarr-movie-".length)) };
}
