import { askJson, isObject, SourceFailed } from "../mediapage/ask.js";
import { itemIdOf, jellyfinPoster, posterOf, tidy } from "../mediapage/jellyfin.js";
import type { Ask, Picture } from "../mediapage/types.js";
import type { Episode, Found, ItemKind, LibraryTitle, Next, Page, Season, Session, Shelf, ShelfItem } from "./types.js";

export type LibraryAsk = Ask & { url: string; user: string; token: string };

export const shelfMost = 16;
export const continueMost = 6;
export const viewsMost = 6;
export const browseMost = 48;
export const searchMost = 24;
export const sessionsMost = 8;
export const seasonsMost = 30;
export const episodesMost = 60;
export const overviewMost = 400;
export const genreNameMost = 30;
export const nameMost = 80;
export const deviceMost = 40;
export const activeSeconds = 960;
export const hubClient = "Home Hub";
export const ticksPerMinute = 600_000_000;
export const directContainers = ["mp4", "m4v", "webm"];
export const shelfTypes = "Movie,Series";
export const funnyGenre = "Comedy";
export const browsedCollections = ["movies", "tvshows", "boxsets", "homevideos", "mixed"];

export function libraryRefused(status: number): string {
  if (status === 401 || status === 403) return `Jellyfin refused the hub's user (${status}): check LIBRARY_JELLYFIN_TOKEN`;
  if (status === 404) return "Jellyfin has no such item for the hub's user";
  return `Jellyfin replied ${status}`;
}

function usableToken(token: string): string {
  if (typeof token !== "string" || !/^[A-Za-z0-9]{16,64}$/.test(token)) throw new SourceFailed("LIBRARY_JELLYFIN_TOKEN isn't a usable token");
  return token;
}

function usableUser(user: string): string {
  if (typeof user !== "string" || !/^[0-9a-f]{32}$/.test(user)) throw new SourceFailed("LIBRARY_JELLYFIN_USER isn't a Jellyfin user id");
  return user;
}

export const adminRefused = "the hub's Jellyfin user is an administrator: run host/jellyfin-user.sh";
export const policyUnknown = "couldn't tell if the hub's Jellyfin user is an administrator";

export function headersOf(token: string, accept = "application/json"): Record<string, string> {
  return { authorization: `MediaBrowser Token="${usableToken(token)}"`, accept };
}

function baseOf(url: string): string {
  return url.replace(/\/+$/, "");
}

export function addressOf(o: LibraryAsk, path: string, query: Record<string, string>): string {
  return `${baseOf(o.url)}${path}?${new URLSearchParams({ userId: usableUser(o.user), ...query }).toString()}`;
}

async function ask(o: LibraryAsk, path: string, query: Record<string, string>): Promise<unknown> {
  return askJson(addressOf(o, path, query), { headers: headersOf(o.token) }, "Jellyfin", libraryRefused, o);
}

export async function checkNotAdmin(o: LibraryAsk): Promise<void> {
  const value = await ask(o, "/Users/Me", {});
  const policy = isObject(value) && isObject(value.Policy) ? value.Policy : null;
  if (policy === null || typeof policy.IsAdministrator !== "boolean") throw new SourceFailed(policyUnknown);
  if (policy.IsAdministrator) throw new SourceFailed(adminRefused);
}

function count(value: unknown, most: number): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= most ? value : null;
}

function yearOf(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 1870 && value <= 2200 ? value : null;
}

function kindOf(value: unknown): ItemKind {
  if (value === "Movie") return "film";
  if (value === "Episode") return "episode";
  if (value === "Series") return "series";
  return "other";
}

function minutesOf(ticks: unknown): number | null {
  return typeof ticks === "number" && Number.isFinite(ticks) && ticks > 0 && ticks < 1e15 ? Math.max(1, Math.round(ticks / ticksPerMinute)) : null;
}

function userDataOf(item: Record<string, unknown>): Record<string, unknown> {
  return isObject(item.UserData) ? item.UserData : {};
}

function lastPlayedOf(item: Record<string, unknown>): string | null {
  const text = userDataOf(item).LastPlayedDate;
  if (typeof text !== "string" || text.length > 40 || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(text)) return null;
  const at = Date.parse(text);
  return Number.isFinite(at) && at > 0 ? new Date(at).toISOString() : null;
}

function progressOf(item: Record<string, unknown>): number | null {
  const at = userDataOf(item).PlaybackPositionTicks;
  const length = item.RunTimeTicks;
  if (typeof at !== "number" || typeof length !== "number" || !Number.isFinite(at) || !Number.isFinite(length) || at <= 0 || length <= 0) return null;
  return Math.min(1, Math.round((at / length) * 1000) / 1000);
}

function minutesLeftOf(item: Record<string, unknown>): number | null {
  const at = userDataOf(item).PlaybackPositionTicks;
  const length = item.RunTimeTicks;
  if (typeof at !== "number" || typeof length !== "number" || !Number.isFinite(at) || !Number.isFinite(length) || at <= 0 || length <= at) return null;
  return minutesOf(length - at);
}

export function itemOf(value: unknown): ShelfItem | null {
  if (!isObject(value)) return null;
  const id = itemIdOf(value.Id);
  const title = tidy(value.Name, nameMost);
  if (id === null || title === null) return null;
  const kind = kindOf(value.Type);
  const episodic = kind === "episode";
  return {
    id,
    title,
    kind,
    series: episodic ? tidy(value.SeriesName, nameMost) : null,
    season: episodic ? count(value.ParentIndexNumber, 9999) : null,
    episode: episodic ? count(value.IndexNumber, 99999) : null,
    year: yearOf(value.ProductionYear),
    poster: posterOf(value),
    progress: progressOf(value),
    minutesLeft: minutesLeftOf(value),
    played: userDataOf(value).Played === true,
    seriesId: episodic ? itemIdOf(value.SeriesId) : null,
    lastPlayed: lastPlayedOf(value),
    minutes: minutesOf(value.RunTimeTicks),
  };
}

function itemsOf(value: unknown, what: string): { items: ShelfItem[]; total: number | null; dropped: number } {
  const list = Array.isArray(value) ? value : isObject(value) && Array.isArray(value.Items) ? value.Items : null;
  if (list === null) throw new SourceFailed(`Jellyfin's ${what} weren't what the hub expected`);
  const items = list.slice(0, 500).map(itemOf);
  const kept = items.filter((one): one is ShelfItem => one !== null);
  return { items: kept, total: isObject(value) ? count(value.TotalRecordCount, 9_999_999) : null, dropped: items.length - kept.length };
}

export function sessionOf(value: unknown, ignored: (id: string) => boolean): Session | null {
  if (!isObject(value) || typeof value.Id !== "string" || !/^[0-9A-Za-z-]{8,64}$/.test(value.Id)) return null;
  if (value.Client === hubClient) return null;
  const media = Array.isArray(value.PlayableMediaTypes) ? value.PlayableMediaTypes : [];
  const playing = isObject(value.NowPlayingItem) ? tidy(value.NowPlayingItem.Name, nameMost) : null;
  return {
    id: value.Id,
    device: tidy(value.DeviceName, deviceMost),
    client: tidy(value.Client, deviceMost),
    obeys: value.SupportsRemoteControl === true && media.includes("Video"),
    ignoredLately: ignored(value.Id),
    playing,
  };
}

export async function readSessions(o: LibraryAsk, ignored: (id: string) => boolean = () => false): Promise<Session[]> {
  const sessions = await askJson(`${baseOf(o.url)}/Sessions?${new URLSearchParams({ controllableByUserId: usableUser(o.user), activeWithinSeconds: String(activeSeconds) }).toString()}`, { headers: headersOf(o.token) }, "Jellyfin", libraryRefused, o);
  if (!Array.isArray(sessions)) throw new SourceFailed("Jellyfin's sessions weren't what the hub expected");
  const read = sessions.slice(0, 100).map((one) => sessionOf(one, ignored)).filter((one): one is Session => one !== null);
  read.sort((a, b) => Number(b.obeys) - Number(a.obeys));
  return read.slice(0, sessionsMost);
}

export async function sessionPlaying(o: LibraryAsk, sessionId: string): Promise<string | null | undefined> {
  const sessions = await askJson(`${baseOf(o.url)}/Sessions?${new URLSearchParams({ controllableByUserId: usableUser(o.user) }).toString()}`, { headers: headersOf(o.token) }, "Jellyfin", libraryRefused, o);
  if (!Array.isArray(sessions)) throw new SourceFailed("Jellyfin's sessions weren't what the hub expected");
  const one = sessions.find((session) => isObject(session) && session.Id === sessionId);
  if (!isObject(one)) return undefined;
  return isObject(one.NowPlayingItem) ? itemIdOf(one.NowPlayingItem.Id) : null;
}

const itemFields = { Fields: "UserData", EnableImageTypes: "Primary", ImageTypeLimit: "1" };

export function shelfQueries(genres: readonly string[]): { id: string; kind: Shelf["kind"]; name: string; path: string; query: Record<string, string> }[] {
  return [
    { id: "continue", kind: "continue", name: "Continue watching", path: "/UserItems/Resume", query: { ...itemFields, MediaTypes: "Video", Limit: String(continueMost), EnableTotalRecordCount: "false" } },
    { id: "newest", kind: "newest", name: "New in the library", path: "/Items/Latest", query: { ...itemFields, IncludeItemTypes: "Movie,Episode", GroupItems: "true", Limit: String(shelfMost) } },
    ...genres.map((genre, i) => ({ id: `genre-${i + 1}`, kind: "genre" as const, name: genre, path: "/Items", query: { ...itemFields, Recursive: "true", IncludeItemTypes: shelfTypes, Genres: genre, SortBy: "CommunityRating,SortName", SortOrder: "Descending", Limit: String(shelfMost), EnableTotalRecordCount: "true" } })),
    { id: "again", kind: "again", name: "Watch again", path: "/Items", query: { ...itemFields, Recursive: "true", IncludeItemTypes: shelfTypes, Filters: "IsPlayed", SortBy: "DatePlayed", SortOrder: "Descending", Limit: String(shelfMost), EnableTotalRecordCount: "false" } },
  ];
}

function viewOf(value: unknown): { id: string; name: string; collection: string } | null {
  if (!isObject(value)) return null;
  const id = itemIdOf(value.Id);
  const name = tidy(value.Name, genreNameMost);
  const collection = typeof value.CollectionType === "string" ? value.CollectionType : "mixed";
  return id === null || name === null || !browsedCollections.includes(collection) ? null : { id, name, collection };
}

export function longestOf(value: unknown): { id: string; title: string; minutes: number } | null {
  const first = isObject(value) && Array.isArray(value.Items) ? itemOf(value.Items[0]) : null;
  return first === null || first.kind !== "film" || first.minutes === null ? null : { id: first.id, title: first.title, minutes: first.minutes };
}

export async function readShelves(o: LibraryAsk & { genres: readonly string[] }): Promise<{ shelves: Shelf[]; libraries: { id: string; name: string; total: number | null }[]; counts: { films: number | null; shows: number | null }; unwatched: number | null; funny: number | null; longest: { id: string; title: string; minutes: number } | null; dropped: number }> {
  const views = await ask(o, "/UserViews", {});
  if (!isObject(views) || !Array.isArray(views.Items)) throw new SourceFailed("Jellyfin's libraries weren't what the hub expected");
  const libraries = views.Items.slice(0, 50).map(viewOf).filter((one): one is NonNullable<ReturnType<typeof viewOf>> => one !== null).slice(0, viewsMost);
  const queries = shelfQueries(o.genres);
  const [read, perLibrary, films, shows, unwatched, funny, longest] = await Promise.all([
    Promise.all(queries.map((one) => ask(o, one.path, one.query))),
    Promise.all(libraries.map((view) => ask(o, "/Items", { ...itemFields, ParentId: view.id, Recursive: "true", IncludeItemTypes: shelfTypes, SortBy: "CommunityRating,SortName", SortOrder: "Descending", Limit: String(shelfMost), EnableTotalRecordCount: "true" }))),
    ask(o, "/Items", { Recursive: "true", IncludeItemTypes: "Movie", Limit: "0", EnableTotalRecordCount: "true" }),
    ask(o, "/Items", { Recursive: "true", IncludeItemTypes: "Series", Limit: "0", EnableTotalRecordCount: "true" }),
    ask(o, "/Items", { Recursive: "true", IncludeItemTypes: shelfTypes, Filters: "IsUnplayed", Limit: "0", EnableTotalRecordCount: "true" }).catch(() => null),
    ask(o, "/Items", { Recursive: "true", IncludeItemTypes: shelfTypes, Genres: funnyGenre, Limit: "0", EnableTotalRecordCount: "true" }).catch(() => null),
    ask(o, "/Items", { ...itemFields, Recursive: "true", IncludeItemTypes: "Movie", SortBy: "Runtime,SortName", SortOrder: "Descending", Limit: "1", EnableTotalRecordCount: "false" }).catch(() => null),
  ]);
  let dropped = 0;
  const shelves: Shelf[] = queries.map((one, i) => {
    const got = itemsOf(read[i], "shelves");
    dropped += got.dropped;
    return { id: one.id, name: one.name, kind: one.kind, total: got.total, items: got.items.slice(0, one.kind === "continue" ? continueMost : shelfMost) };
  });
  const libraryShelves: Shelf[] = libraries.map((view, i) => {
    const got = itemsOf(perLibrary[i], "library items");
    dropped += got.dropped;
    return { id: `library-${view.id}`, name: view.name, kind: "library", total: got.total, items: got.items.slice(0, shelfMost) };
  });
  const totalOf = (value: unknown) => (isObject(value) ? count(value.TotalRecordCount, 9_999_999) : null);
  const again = shelves.findIndex((one) => one.kind === "again");
  const ordered = [...shelves.slice(0, again), ...libraryShelves, ...shelves.slice(again)];
  return { shelves: ordered, libraries: libraries.map((view, i) => ({ id: view.id, name: view.name, total: libraryShelves[i].total })), counts: { films: totalOf(films), shows: totalOf(shows) }, unwatched: totalOf(unwatched), funny: totalOf(funny), longest: longestOf(longest), dropped };
}

export async function browse(o: LibraryAsk & { viewId: string; start: number }): Promise<Page> {
  if (!/^[0-9a-f]{32}$/.test(o.viewId)) throw new SourceFailed("that isn't a library", 404);
  const start = Number.isSafeInteger(o.start) && o.start >= 0 && o.start <= 100_000 ? o.start : 0;
  const got = itemsOf(await ask(o, "/Items", { ...itemFields, ParentId: o.viewId, Recursive: "true", IncludeItemTypes: shelfTypes, SortBy: "SortName", SortOrder: "Ascending", StartIndex: String(start), Limit: String(browseMost), EnableTotalRecordCount: "true" }), "library items");
  return { items: got.items.slice(0, browseMost), total: got.total, start };
}

export async function search(o: LibraryAsk & { query: string }): Promise<Found> {
  const got = itemsOf(await ask(o, "/Items", { ...itemFields, searchTerm: o.query, Recursive: "true", IncludeItemTypes: "Movie,Series,Episode", Limit: String(searchMost), EnableTotalRecordCount: "false" }), "search results");
  return { items: got.items.slice(0, searchMost), dropped: got.dropped };
}

export type Wanted = { genre: string | null; surprise: boolean };

export async function pick(o: LibraryAsk & Wanted): Promise<Found> {
  const query = { ...itemFields, Recursive: "true", IncludeItemTypes: shelfTypes, SortBy: "Random", EnableTotalRecordCount: "false", ...(o.genre === null ? {} : { Genres: o.genre }), ...(o.surprise ? { Filters: "IsUnplayed", Limit: "1" } : { Limit: String(searchMost) }) };
  const got = itemsOf(await ask(o, "/Items", query), "picks");
  return { items: got.items.slice(0, o.surprise ? 1 : searchMost), dropped: got.dropped };
}

function episodeOf(value: unknown): Episode | null {
  const item = itemOf(value);
  if (item === null || !isObject(value)) return null;
  return { id: item.id, title: item.title, season: count(value.ParentIndexNumber, 9999), episode: count(value.IndexNumber, 99999), minutes: minutesOf(value.RunTimeTicks), progress: item.progress, played: item.played };
}

export function seasonsOf(episodes: unknown, seasons: unknown): Season[] {
  const list = isObject(episodes) && Array.isArray(episodes.Items) ? episodes.Items : [];
  const named = new Map<number, string>();
  if (isObject(seasons) && Array.isArray(seasons.Items)) {
    for (const one of seasons.Items.slice(0, 200)) {
      if (!isObject(one)) continue;
      const number = count(one.IndexNumber, 9999);
      const name = tidy(one.Name, genreNameMost);
      if (number !== null && name !== null) named.set(number, name);
    }
  }
  const grouped = new Map<string, Season>();
  for (const value of list.slice(0, 2000)) {
    const one = episodeOf(value);
    if (one === null) continue;
    const key = one.season === null ? "none" : String(one.season);
    let season = grouped.get(key);
    if (season === undefined) {
      if (grouped.size >= seasonsMost) continue;
      season = { number: one.season, name: one.season === null ? "Specials" : (named.get(one.season) ?? `Season ${one.season}`), episodes: [] };
      grouped.set(key, season);
    }
    if (season.episodes.length < episodesMost) season.episodes.push(one);
  }
  return [...grouped.values()].sort((a, b) => (a.number ?? 99999) - (b.number ?? 99999));
}

function fromMinutes(value: Record<string, unknown>): number {
  const at = userDataOf(value).PlaybackPositionTicks;
  return typeof at === "number" && Number.isFinite(at) && at > 0 ? Math.floor(at / ticksPerMinute) : 0;
}

export function nextOf(value: unknown): Next | null {
  const list = isObject(value) && Array.isArray(value.Items) ? value.Items : [];
  const first = list[0];
  const item = itemOf(first);
  if (item === null || !isObject(first)) return null;
  return { id: item.id, title: item.title, season: item.season, episode: item.episode, fromMinutes: fromMinutes(first) };
}

export async function readTitle(o: LibraryAsk & { itemId: string }): Promise<Omit<LibraryTitle, "sessions" | "playOn" | "phoneOn">> {
  if (!/^[0-9a-f]{32}$/.test(o.itemId)) throw new SourceFailed("that isn't a Jellyfin item", 404);
  const value = await ask(o, `/Items/${o.itemId}`, { Fields: "Overview,Genres,UserData" });
  const item = itemOf(value);
  if (item === null || !isObject(value)) throw new SourceFailed("Jellyfin's item wasn't what the hub expected");
  const genres = Array.isArray(value.Genres) ? value.Genres.slice(0, 6).map((one) => tidy(one, genreNameMost)).filter((one): one is string => one !== null) : [];
  let seasons: Season[] = [];
  let next: Next | null = null;
  if (item.kind === "series") {
    const [episodes, seasonList, nextUp] = await Promise.all([
      ask(o, `/Shows/${item.id}/Episodes`, { Fields: "UserData", Limit: "2000" }),
      ask(o, `/Shows/${item.id}/Seasons`, {}),
      ask(o, "/Shows/NextUp", { seriesId: item.id, Limit: "1", Fields: "UserData", EnableResumable: "true" }),
    ]);
    seasons = seasonsOf(episodes, seasonList);
    const start = (seasons.find((one) => one.number !== null && one.number > 0 && one.episodes.length > 0) ?? seasons[0])?.episodes[0];
    next = nextOf(nextUp) ?? (start === undefined ? null : { id: start.id, title: start.title, season: start.season, episode: start.episode, fromMinutes: 0 });
  } else if (item.kind === "film" || item.kind === "episode") {
    next = { id: item.id, title: item.title, season: item.season, episode: item.episode, fromMinutes: item.played ? 0 : fromMinutes(value) };
  }
  return {
    kind: "title",
    id: item.id,
    title: item.kind === "episode" && item.series !== null ? item.series : item.title,
    type: item.kind,
    year: item.year,
    overview: tidy(value.Overview, overviewMost),
    genres,
    poster: item.poster,
    minutes: minutesOf(value.RunTimeTicks),
    progress: item.progress,
    played: item.played,
    seasons,
    next,
  };
}

export async function play(o: LibraryAsk & { sessionId: string; itemId: string; fromMinutes: number }): Promise<void> {
  if (!/^[0-9A-Za-z-]{8,64}$/.test(o.sessionId) || !/^[0-9a-f]{32}$/.test(o.itemId)) throw new SourceFailed("that can't be played", 404);
  const minutes = Number.isSafeInteger(o.fromMinutes) && o.fromMinutes > 0 && o.fromMinutes < 100_000 ? o.fromMinutes : 0;
  const query = new URLSearchParams({ playCommand: "PlayNow", itemIds: o.itemId, ...(minutes > 0 ? { startPositionTicks: String(minutes * ticksPerMinute) } : {}) });
  await askJson(`${baseOf(o.url)}/Sessions/${encodeURIComponent(o.sessionId)}/Playing?${query.toString()}`, { method: "POST", headers: headersOf(o.token) }, "Jellyfin", libraryRefused, o).catch((error: unknown) => {
    if (error instanceof SourceFailed && error.message === "Jellyfin's reply wasn't JSON") return null;
    throw error;
  });
}

export async function libraryPoster(o: LibraryAsk & { itemId: string }): Promise<Picture> {
  return jellyfinPoster({ url: o.url, key: usableToken(o.token), itemId: o.itemId, fetcher: o.fetcher });
}

export type StreamPlan = { path: string; query: Record<string, string>; direct: boolean };

export function streamPlan(itemId: string, container: unknown): StreamPlan {
  const kinds = typeof container === "string" ? container.toLowerCase().split(",").map((one) => one.trim()) : [];
  const direct = kinds.some((one) => directContainers.includes(one));
  if (direct) return { path: `/Videos/${itemId}/stream`, query: { static: "true" }, direct };
  return { path: `/Videos/${itemId}/stream.mp4`, query: { container: "mp4", videoCodec: "h264", audioCodec: "aac", maxWidth: "1920", videoBitRate: "8000000", audioBitRate: "192000", audioChannels: "2", deviceId: "home-hub-phone" }, direct };
}

export async function streamItem(o: LibraryAsk & { itemId: string }): Promise<StreamPlan> {
  if (!/^[0-9a-f]{32}$/.test(o.itemId)) throw new SourceFailed("that isn't a Jellyfin item", 404);
  const value = await ask(o, `/Items/${o.itemId}`, { Fields: "MediaSources" });
  if (!isObject(value) || value.MediaType !== "Video" || (value.Type !== "Movie" && value.Type !== "Episode" && value.Type !== "Video")) throw new SourceFailed("that isn't a film or an episode", 404);
  return streamPlan(o.itemId, value.Container);
}
