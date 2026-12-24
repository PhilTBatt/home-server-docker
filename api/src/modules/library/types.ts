export type SourceState = { state: "ok" | "off" | "failed"; why: string | null };
export type ItemKind = "film" | "series" | "episode" | "other";

export type ShelfItem = { id: string; title: string; kind: ItemKind; series: string | null; season: number | null; episode: number | null; year: number | null; poster: string | null; progress: number | null; minutesLeft: number | null; played: boolean; seriesId: string | null; lastPlayed: string | null; minutes: number | null };
export type Shelf = { id: string; name: string; kind: "continue" | "newest" | "library" | "genre" | "again" | "youtube"; total: number | null; items: ShelfItem[] };
export type Session = { id: string; device: string | null; client: string | null; obeys: boolean; ignoredLately: boolean; playing: string | null };
export type Video = { id: string; title: string; channel: string | null; publishedAt: string | null; poster: string | null; url: string };

export type LibraryShelves = {
  kind: "library";
  source: SourceState;
  counts: { films: number | null; shows: number | null };
  unwatched: number | null;
  funny: number | null;
  longest: { id: string; title: string; minutes: number } | null;
  shelves: Shelf[];
  libraries: { id: string; name: string; total: number | null }[];
  sessions: Session[];
  playOn: boolean;
  phoneOn: boolean;
  youtube: SourceState;
};

export type Episode = { id: string; title: string; season: number | null; episode: number | null; minutes: number | null; progress: number | null; played: boolean };
export type Season = { number: number | null; name: string; episodes: Episode[] };
export type Next = { id: string; title: string; season: number | null; episode: number | null; fromMinutes: number };

export type LibraryTitle = {
  kind: "title";
  id: string;
  title: string;
  type: ItemKind;
  year: number | null;
  overview: string | null;
  genres: string[];
  poster: string | null;
  minutes: number | null;
  progress: number | null;
  played: boolean;
  seasons: Season[];
  next: Next | null;
  sessions: Session[];
  playOn: boolean;
  phoneOn: boolean;
};

export type Found = { items: ShelfItem[]; dropped: number };
export type Page = { items: ShelfItem[]; total: number | null; start: number };
export type PlayOutcome = { ok: true; state: "playing"; device: string | null } | { ok: false; state: "no answer" | "refused" | "not ready" | "failed"; device: string | null; why: string };

export const libraryPosterPattern = /^(jellyfin-item-[0-9a-f]{32}|youtube-video-[0-9A-Za-z_-]{11})$/;

export function isLibraryPoster(value: unknown): value is string {
  return typeof value === "string" && libraryPosterPattern.test(value);
}

export type LibraryPosterAddress = { source: "jellyfin"; itemId: string } | { source: "youtube"; videoId: string };

export function libraryPosterAddress(id: string): LibraryPosterAddress | null {
  if (!libraryPosterPattern.test(id)) return null;
  if (id.startsWith("jellyfin-item-")) return { source: "jellyfin", itemId: id.slice("jellyfin-item-".length) };
  return { source: "youtube", videoId: id.slice("youtube-video-".length) };
}
