// @ts-check
import { episodeTag, isText, lettersOf, toneOf } from "./wall-media.js";

export const libraryPosterPattern = /^(jellyfin-item-[0-9a-f]{32}|youtube-video-[0-9A-Za-z_-]{11})$/;
export const itemKinds = ["film", "series", "episode", "other"];
export const shelfKinds = ["continue", "newest", "library", "genre", "again", "youtube"];
export const sourceStates = ["ok", "off", "failed"];
export const most = { continued: 3, wide: 12, half: 6, episodes: 8, apps: 4, shelves: 30, items: 60, sessions: 8, seasons: 30 };
export const rowOrder = ["newest", "genre", "library", "youtube", "again"];

/**
 * @typedef {{ id: string, title: string, kind: string, series: string | null, season: number | null, episode: number | null, year: number | null, poster: string | null, progress: number | null, minutesLeft: number | null, played: boolean }} ShelfItem
 * @typedef {{ id: string, name: string, kind: string, total: number | null, items: ShelfItem[] }} Shelf
 * @typedef {{ id: string, device: string | null, client: string | null, obeys: boolean, ignoredLately: boolean, playing: string | null }} Session
 * @typedef {{ state: string, why: string | null }} SourceState
 * @typedef {{ kind: "library", source: SourceState, counts: { films: number | null, shows: number | null }, shelves: Shelf[], sessions: Session[], youtube: SourceState }} Shelves
 * @typedef {{ id: string, title: string, season: number | null, episode: number | null, minutes: number | null, progress: number | null, played: boolean }} Episode
 * @typedef {{ number: number | null, name: string, episodes: Episode[] }} Season
 * @typedef {{ id: string, title: string, season: number | null, episode: number | null, fromMinutes: number }} Next
 * @typedef {{ id: string, title: string, type: string, year: number | null, overview: string | null, genres: string[], poster: string | null, minutes: number | null, progress: number | null, played: boolean, seasons: Season[], next: Next | null, sessions: Session[] }} Title
 * @typedef {{ look: "shelves", shelves: Shelves } | { look: "title", title: Title, counts: { films: number | null, shows: number | null } }} LibraryPage
 * @typedef {{ url: string | null, tone: string, letters: string }} Picture
 * @typedef {{ key: string, title: string, sub: string, picture: Picture, progress: number | null, played: boolean }} Tile
 * @typedef {{ key: string, name: string, aside: string, width: "wide" | "half", tiles: Tile[] }} Row
 * @typedef {{ name: string, word: string, ready: boolean }} App
 * @typedef {{ key: string, n: string, title: string, meta: string, played: boolean, next: boolean }} EpisodeRow
 * @typedef {{ look: "shelves", counts: string, continued: Tile[], rows: Row[], problem: string, note: string, empty: string }} ShelvesView
 * @typedef {{ look: "title", counts: string, kicker: string, title: string, meta: string, overview: string, picture: Picture, nextLine: string, apps: App[], season: { name: string, watched: string, episodes: EpisodeRow[] } | null, note: string }} TitleView
 * @typedef {ShelvesView | TitleView} LibraryView
 */

const hiddenMarks = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]/;

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @param {number} longest
 * @returns {string | null}
 */
function textOrNull(value, longest) {
  return isText(value, longest) && !hiddenMarks.test(value) ? value : null;
}

/**
 * @param {unknown} value
 * @param {number} highest
 * @returns {number | null}
 */
function wholeOrNull(value, highest) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= highest ? value : null;
}

/**
 * @param {unknown} value
 * @returns {number | null}
 */
function shareOrNull(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1 ? value : null;
}

/**
 * @param {unknown} value
 * @returns {ShelfItem | null}
 */
export function itemOf(value) {
  if (!isObject(value)) return null;
  const title = textOrNull(value.title, 100);
  if (typeof value.id !== "string" || !/^[0-9A-Za-z_-]{11,32}$/.test(value.id) || title === null || typeof value.kind !== "string" || !itemKinds.includes(value.kind)) return null;
  return {
    id: value.id,
    title,
    kind: value.kind,
    series: textOrNull(value.series, 100),
    season: wholeOrNull(value.season, 9999),
    episode: wholeOrNull(value.episode, 99999),
    year: wholeOrNull(value.year, 2200),
    poster: typeof value.poster === "string" && libraryPosterPattern.test(value.poster) ? value.poster : null,
    progress: shareOrNull(value.progress),
    minutesLeft: wholeOrNull(value.minutesLeft, 100_000),
    played: value.played === true,
  };
}

/**
 * @param {unknown} value
 * @returns {Session | null}
 */
export function sessionOf(value) {
  if (!isObject(value) || typeof value.id !== "string" || !/^[0-9A-Za-z-]{8,64}$/.test(value.id)) return null;
  return { id: value.id, device: textOrNull(value.device, 40), client: textOrNull(value.client, 40), obeys: value.obeys === true, ignoredLately: value.ignoredLately === true, playing: textOrNull(value.playing, 100) };
}

/**
 * @param {unknown} value
 * @returns {SourceState}
 */
function sourceOf(value) {
  if (!isObject(value) || typeof value.state !== "string" || !sourceStates.includes(value.state)) return { state: "failed", why: null };
  return { state: value.state, why: textOrNull(value.why, 80) };
}

/**
 * @param {unknown} value
 * @returns {{ films: number | null, shows: number | null }}
 */
function countsOf(value) {
  return isObject(value) ? { films: wholeOrNull(value.films, 9_999_999), shows: wholeOrNull(value.shows, 9_999_999) } : { films: null, shows: null };
}

/**
 * @template T
 * @param {unknown} value
 * @param {(one: unknown) => T | null} read
 * @param {number} longest
 * @returns {T[]}
 */
function listOf(value, read, longest) {
  return Array.isArray(value) ? value.slice(0, longest).map(read).filter(/** @returns {one is T} */ (one) => one !== null) : [];
}

/**
 * @param {unknown} value
 * @returns {Shelf | null}
 */
function shelfOf(value) {
  if (!isObject(value) || typeof value.id !== "string" || !/^[a-z0-9-]{1,60}$/.test(value.id) || typeof value.kind !== "string" || !shelfKinds.includes(value.kind)) return null;
  const name = textOrNull(value.name, 40);
  if (name === null) return null;
  return { id: value.id, name, kind: value.kind, total: wholeOrNull(value.total, 9_999_999), items: listOf(value.items, itemOf, most.items) };
}

/**
 * @param {unknown} value
 * @returns {Episode | null}
 */
function episodeOf(value) {
  const item = itemOf(isObject(value) ? { ...value, kind: "episode" } : value);
  if (item === null || !isObject(value)) return null;
  return { id: item.id, title: item.title, season: item.season, episode: item.episode, minutes: wholeOrNull(value.minutes, 100_000), progress: item.progress, played: item.played };
}

/**
 * @param {unknown} value
 * @returns {Season | null}
 */
function seasonOf(value) {
  if (!isObject(value)) return null;
  const name = textOrNull(value.name, 40);
  return name === null ? null : { number: wholeOrNull(value.number, 9999), name, episodes: listOf(value.episodes, episodeOf, 60) };
}

/**
 * @param {unknown} value
 * @returns {Next | null}
 */
function nextOf(value) {
  if (!isObject(value)) return null;
  const title = textOrNull(value.title, 100);
  if (typeof value.id !== "string" || !/^[0-9a-f]{32}$/.test(value.id) || title === null) return null;
  return { id: value.id, title, season: wholeOrNull(value.season, 9999), episode: wholeOrNull(value.episode, 99999), fromMinutes: wholeOrNull(value.fromMinutes, 100_000) ?? 0 };
}

/**
 * @param {unknown} value
 * @returns {Title | null}
 */
function titleOf(value) {
  if (!isObject(value) || value.kind !== "title") return null;
  const item = itemOf({ ...value, kind: value.type });
  if (item === null) return null;
  return {
    id: item.id,
    title: item.title,
    type: item.kind,
    year: item.year,
    overview: textOrNull(value.overview, 400),
    genres: listOf(value.genres, (one) => textOrNull(one, 30), 6),
    poster: item.poster,
    minutes: wholeOrNull(value.minutes, 100_000),
    progress: item.progress,
    played: item.played,
    seasons: listOf(value.seasons, seasonOf, most.seasons),
    next: nextOf(value.next),
    sessions: listOf(value.sessions, sessionOf, most.sessions),
  };
}

/**
 * @param {unknown} value
 * @returns {LibraryPage | null}
 */
export function readLibraryPage(value) {
  if (!isObject(value) || value.kind !== "library") return null;
  if (value.look === "title") {
    const title = titleOf(value.title);
    return title === null ? null : { look: "title", title, counts: countsOf(value.counts) };
  }
  if (value.look !== "shelves" || !isObject(value.shelves)) return null;
  const shelves = value.shelves;
  return { look: "shelves", shelves: { kind: "library", source: sourceOf(shelves.source), counts: countsOf(shelves.counts), shelves: listOf(shelves.shelves, shelfOf, most.shelves), sessions: listOf(shelves.sessions, sessionOf, most.sessions), youtube: sourceOf(shelves.youtube) } };
}

/**
 * @param {unknown} poster
 * @returns {string | null}
 */
export function posterUrl(poster) {
  return typeof poster === "string" && libraryPosterPattern.test(poster) ? `/api/library/poster/${poster}` : null;
}

/**
 * @param {string} title
 * @param {string | null} poster
 * @returns {Picture}
 */
export function pictureOf(title, poster) {
  return { url: posterUrl(poster), tone: toneOf(title), letters: lettersOf(title) };
}

/**
 * @param {number} minutes
 * @returns {string}
 */
export function minutesWords(minutes) {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const left = minutes % 60;
  return left === 0 ? `${hours} h` : `${hours} h ${String(left).padStart(2, "0")}`;
}

/**
 * @param {{ films: number | null, shows: number | null }} counts
 * @returns {string}
 */
export function countsWords(counts) {
  const parts = [];
  if (counts.films !== null) parts.push(`${counts.films} ${counts.films === 1 ? "film" : "films"}`);
  if (counts.shows !== null) parts.push(`${counts.shows} ${counts.shows === 1 ? "show" : "shows"}`);
  return parts.join(" · ");
}

/**
 * @param {ShelfItem} item
 * @returns {string}
 */
export function continueSub(item) {
  const left = item.minutesLeft === null ? "" : `${minutesWords(item.minutesLeft)} left`;
  const what = item.kind === "episode" ? episodeTag(item.season, item.episode) : item.kind === "film" ? "Film" : "";
  return [what, left].filter((part) => part !== "").join(" · ");
}

/**
 * @param {ShelfItem} item
 * @param {string} kind
 * @returns {string}
 */
export function tileSub(item, kind) {
  if (kind === "youtube") return item.series ?? "YouTube";
  if (item.kind === "episode") return [item.series, episodeTag(item.season, item.episode)].filter((part) => part !== null && part !== "").join(" · ");
  if (item.kind === "series") return "Series";
  return item.year === null ? "" : String(item.year);
}

/**
 * @param {ShelfItem} item
 * @param {string} kind
 * @returns {Tile}
 */
function tileOf(item, kind) {
  const title = kind === "continue" && item.kind === "episode" && item.series !== null ? item.series : item.title;
  return { key: `${kind}-${item.id}`, title, sub: kind === "continue" ? continueSub(item) : tileSub(item, kind), picture: pictureOf(title, item.poster), progress: kind === "continue" ? item.progress : null, played: item.played };
}

/**
 * @param {Shelf} shelf
 * @returns {string}
 */
export function shelfAside(shelf) {
  if (shelf.kind === "youtube") return "from YouTube";
  if (shelf.kind === "newest") return "added to Jellyfin";
  if (shelf.total !== null && (shelf.kind === "genre" || shelf.kind === "library")) return `${shelf.total} in the library`;
  return "";
}

/**
 * @param {Shelf[]} shelves
 * @returns {Shelf[]}
 */
export function rowShelves(shelves) {
  const usable = shelves.filter((shelf) => shelf.kind !== "continue" && shelf.items.length > 0);
  return [...usable].sort((a, b) => rowOrder.indexOf(a.kind) - rowOrder.indexOf(b.kind)).slice(0, 3);
}

/**
 * @param {Session[]} sessions
 * @returns {App[]}
 */
export function appsOf(sessions) {
  return sessions.slice(0, most.apps).map((session) => ({
    name: session.device ?? session.client ?? "A Jellyfin app",
    word: !session.obeys ? "doesn't take remote play" : session.ignoredLately ? "didn't start last time" : session.playing === null ? "ready" : "playing something now",
    ready: session.obeys && !session.ignoredLately,
  }));
}

/**
 * @param {LibraryPage} page
 * @returns {LibraryView}
 */
export function libraryView(page) {
  if (page.look === "title") return titleView(page.title, page.counts);
  const { shelves } = page;
  const continued = (shelves.shelves.find((shelf) => shelf.kind === "continue")?.items ?? []).slice(0, most.continued).map((item) => tileOf(item, "continue"));
  const rows = rowShelves(shelves.shelves).map((shelf, i) => ({ key: shelf.id, name: shelf.name, aside: shelfAside(shelf), width: /** @type {"wide" | "half"} */ (i === 0 ? "wide" : "half"), tiles: shelf.items.slice(0, i === 0 ? most.wide : most.half).map((item) => tileOf(item, shelf.kind)) }));
  const failed = shelves.source.state === "failed";
  const ready = appsOf(shelves.sessions).find((app) => app.ready);
  const waiting = continued[0];
  const note = waiting === undefined ? "Ask for a title by name to open it." : `${waiting.title} is waiting${ready === undefined ? "." : `, ready to play on ${ready.name}.`}`;
  return {
    look: "shelves",
    counts: countsWords(shelves.counts),
    continued,
    rows,
    problem: failed ? `Jellyfin couldn't be read: ${shelves.source.why ?? "couldn't check"}` : shelves.youtube.state === "failed" ? `YouTube couldn't be read: ${shelves.youtube.why ?? "couldn't check"}` : "",
    note,
    empty: !failed && continued.length === 0 && rows.length === 0 ? "Nothing in the library yet." : "",
  };
}

/**
 * @param {Title} title
 * @param {{ films: number | null, shows: number | null }} counts
 * @returns {TitleView}
 */
export function titleView(title, counts) {
  const episodes = title.seasons.reduce((sum, season) => sum + season.episodes.length, 0);
  const meta = [title.year === null ? "" : String(title.year), title.type === "series" ? `${title.seasons.length} ${title.seasons.length === 1 ? "season" : "seasons"} · ${episodes} ${episodes === 1 ? "episode" : "episodes"}` : title.minutes === null ? "" : minutesWords(title.minutes)].filter((part) => part !== "").join(" · ");
  const next = title.next;
  const nextSeason = next === null ? null : (title.seasons.find((season) => season.number === next.season) ?? null);
  const season = nextSeason ?? title.seasons[0] ?? null;
  const nextTag = next === null ? "" : title.type === "series" ? episodeTag(next.season, next.episode) : title.type === "film" ? "Film" : episodeTag(next.season, next.episode);
  const from = next === null ? "" : next.fromMinutes > 0 ? `from ${minutesWords(next.fromMinutes)} in` : "from the start";
  const apps = appsOf(title.sessions);
  const ready = apps.find((app) => app.ready);
  const nextIndex = season === null || next === null ? -1 : season.episodes.findIndex((one) => one.id === next.id);
  const start = Math.max(0, Math.min(nextIndex - 2, (season?.episodes.length ?? 0) - most.episodes));
  return {
    look: "title",
    counts: countsWords(counts),
    kicker: [...title.genres.slice(0, 2), "in your library"].join(" · "),
    title: title.title,
    meta,
    overview: title.overview ?? "",
    picture: pictureOf(title.title, title.poster),
    nextLine: next === null ? "" : [title.type === "series" && nextTag !== "" ? `${nextTag} \u00b7 ${next.title}` : nextTag, from].filter((part) => part !== "").join(", "),
    apps,
    season: season === null || title.type !== "series" ? null : {
      name: season.name,
      watched: `${season.episodes.filter((one) => one.played).length} of ${season.episodes.length} watched`,
      episodes: season.episodes.slice(start, start + most.episodes).map((one) => ({ key: one.id, n: one.episode === null ? "•" : String(one.episode), title: one.title, meta: one.minutes === null ? "" : minutesWords(one.minutes), played: one.played, next: next !== null && one.id === next.id })),
    },
    note: next === null ? "Nothing in this to play yet." : `${title.type === "series" ? `${episodeTag(next.season, next.episode) || next.title}, ` : ""}${from}. ${ready === undefined ? "No open Jellyfin app can take it right now." : `Say “play it on ${ready.name}” and it starts there.`}`,
  };
}
