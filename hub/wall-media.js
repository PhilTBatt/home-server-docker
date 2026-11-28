// @ts-check

export const posterPattern = /^(jellyfin-item-[0-9a-f]{32}|sonarr-series-\d{1,9}|radarr-movie-\d{1,9})$/;
export const sourceIds = /** @type {const} */ (["jellyfin", "sonarr", "radarr", "qbit", "seerr"]);
export const sourceNames = { jellyfin: "Jellyfin", sonarr: "Sonarr", radarr: "Radarr", qbit: "qBittorrent", seerr: "Seerr" };
export const sourceStates = ["ok", "off", "failed"];
export const most = { playing: 4, newest: 12, coming: 14, downloads: 8, requests: 8 };
export const newKinds = ["film", "episode", "series", "other"];
export const comingKinds = ["episode", "film"];
export const downloadStates = ["downloading", "paused", "seeding", "stalled", "queued", "done", "error", "other"];
export const requestKinds = ["film", "series"];
export const requestStatuses = ["pending", "approved", "available", "partly available", "declined", "processing", "other"];
export const stage = { width: 1280, height: 720 };
export const columns = { left: { left: 32, width: 760 }, right: { left: 824, width: 424 }, top: 84, bottom: 636 };
export const sizes = { head: 30, gap: 14, message: 24, hero: 124, poster: { width: 84, height: 124, gap: 12, words: 50 }, playingRow: 40, day: { head: 34, chip: 34, gap: 4, columnGap: 8 }, downloadRow: 44, requestRow: 44, hint: 34 };
export const tones = ["#ff9f5a", "#5fd4f4", "#b794f6", "#5ee3b0", "#f5d547", "#8fa8ff"];
export const maxEtaSeconds = 8_640_000;
const hidden = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;
const londonDays = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" });
const londonClock = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const dayNames = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short" });
const dayDates = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short" });

/**
 * @typedef {{ state: "ok" | "off" | "failed", why: string | null }} SourceState
 * @typedef {string | null} Poster
 * @typedef {{ title: string, kind: "film" | "episode" | "series" | "other", series: string | null, season: number | null, episode: number | null, year: number | null, addedAt: string | null, poster: Poster }} NewItem
 * @typedef {{ title: string, series: string | null, who: string | null, device: string | null, progress: number | null, paused: boolean, poster: Poster }} Playing
 * @typedef {{ title: string, kind: "episode" | "film", series: string | null, season: number | null, episode: number | null, at: string, hasFile: boolean, poster: Poster }} Coming
 * @typedef {{ name: string, progress: number, state: "downloading" | "paused" | "seeding" | "stalled" | "queued" | "done" | "error" | "other", etaSeconds: number | null, sizeBytes: number | null }} Download
 * @typedef {{ title: string, kind: "film" | "series", status: "pending" | "approved" | "available" | "partly available" | "declined" | "processing" | "other", requestedAt: string | null, by: string | null }} Request
 * @typedef {{ jellyfin: SourceState, sonarr: SourceState, radarr: SourceState, qbit: SourceState, seerr: SourceState }} Sources
 * @typedef {{ kind: "media", sources: Sources, playing: Playing[], newest: NewItem[], coming: Coming[], downloads: Download[], requests: Request[], requestsOn: boolean }} MediaPage
 * @typedef {{ page: MediaPage, dropped: number }} ReadPage
 * @typedef {{ left: number, top: number, width: number, height: number }} Box
 * @typedef {{ url: string | null, tone: string, letters: string }} PosterView
 * @typedef {{ title: string, sub: string, where: string, progress: number | null, percent: string, paused: boolean, poster: PosterView }} PlayingView
 * @typedef {{ title: string, sub: string, when: string, poster: PosterView, newest: boolean }} NewView
 * @typedef {{ title: string, sub: string, got: boolean, film: boolean }} ChipView
 * @typedef {{ key: string, name: string, date: string, today: boolean, chips: ChipView[], more: string, left: number, width: number }} DayView
 * @typedef {{ name: string, word: string, meta: string, progress: number, percent: string, state: string }} DownloadView
 * @typedef {{ title: string, sub: string, pill: string, status: string, kind: string }} RequestView
 * @typedef {{ id: string, name: string, state: string, word: string, why: string }} SourceView
 * @typedef {{ box: Box, label: string, aside: string, message: string }} Section
 * @typedef {{ mode: "full" | "empty", playing: Section & { hero: PlayingView | null, others: PlayingView[] }, newest: Section & { items: NewView[] }, coming: Section & { days: DayView[] }, downloads: Section & { rows: DownloadView[] }, requests: Section & { rows: RequestView[], hint: string }, sources: SourceView[], whys: string, dropped: string, empty: string, note: string }} MediaView
 */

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
 * @returns {value is string}
 */
export function isText(value, longest) {
  return typeof value === "string" && value.trim().length > 0 && value.length <= longest && !hidden.test(value);
}

/**
 * @param {unknown} value
 * @param {number} longest
 * @returns {boolean}
 */
function isTextOrNull(value, longest) {
  return value === null || isText(value, longest);
}

/**
 * @param {unknown} value
 * @param {number} least
 * @param {number} highest
 * @returns {boolean}
 */
function isWhole(value, least, highest) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= least && value <= highest;
}

/**
 * @param {unknown} value
 * @param {number} least
 * @param {number} highest
 * @returns {boolean}
 */
function isWholeOrNull(value, least, highest) {
  return value === null || isWhole(value, least, highest);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isShare(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1;
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
export function isWhen(value) {
  return typeof value === "string" && value.length >= 10 && value.length <= 40 && /^\d{4}-\d{2}-\d{2}/.test(value) && Number.isFinite(Date.parse(value));
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isWhenOrNull(value) {
  return value === null || isWhen(value);
}

/**
 * @param {unknown} value
 * @returns {value is string}
 */
export function isPoster(value) {
  return typeof value === "string" && posterPattern.test(value);
}

/**
 * @param {unknown} value
 * @returns {Poster}
 */
function posterOf(value) {
  return isPoster(value) ? value : null;
}

/**
 * @param {unknown} value
 * @returns {string | null}
 */
export function posterUrl(value) {
  return isPoster(value) ? `/api/media/poster/${value}` : null;
}

/**
 * @param {unknown} value
 * @returns {SourceState | null}
 */
export function sourceOf(value) {
  if (!isObject(value) || !sourceStates.includes(String(value.state))) return null;
  const state = /** @type {SourceState["state"]} */ (value.state);
  if (value.why === null || value.why === undefined) return { state, why: null };
  if (!isText(value.why, 80)) return { state, why: null };
  return { state, why: value.why };
}

/**
 * @param {unknown} value
 * @returns {Playing | null}
 */
export function playingOf(value) {
  if (!isObject(value) || !isText(value.title, 80) || !isTextOrNull(value.series, 80) || !isTextOrNull(value.who, 40) || !isTextOrNull(value.device, 40)) return null;
  if (!(value.progress === null || isShare(value.progress)) || typeof value.paused !== "boolean") return null;
  return { title: value.title, series: /** @type {string | null} */ (value.series), who: /** @type {string | null} */ (value.who), device: /** @type {string | null} */ (value.device), progress: /** @type {number | null} */ (value.progress), paused: value.paused, poster: posterOf(value.poster) };
}

/**
 * @param {unknown} value
 * @returns {NewItem | null}
 */
export function newItemOf(value) {
  if (!isObject(value) || !isText(value.title, 80) || !newKinds.includes(String(value.kind)) || !isTextOrNull(value.series, 80)) return null;
  if (!isWholeOrNull(value.season, 0, 9999) || !isWholeOrNull(value.episode, 0, 99999) || !isWholeOrNull(value.year, 1800, 2200) || !isWhenOrNull(value.addedAt)) return null;
  return { title: value.title, kind: /** @type {NewItem["kind"]} */ (value.kind), series: /** @type {string | null} */ (value.series), season: /** @type {number | null} */ (value.season), episode: /** @type {number | null} */ (value.episode), year: /** @type {number | null} */ (value.year), addedAt: /** @type {string | null} */ (value.addedAt), poster: posterOf(value.poster) };
}

/**
 * @param {unknown} value
 * @returns {Coming | null}
 */
export function comingOf(value) {
  if (!isObject(value) || !isText(value.title, 80) || !comingKinds.includes(String(value.kind)) || !isTextOrNull(value.series, 80)) return null;
  if (!isWholeOrNull(value.season, 0, 9999) || !isWholeOrNull(value.episode, 0, 99999) || !isWhen(value.at) || typeof value.hasFile !== "boolean") return null;
  return { title: value.title, kind: /** @type {Coming["kind"]} */ (value.kind), series: /** @type {string | null} */ (value.series), season: /** @type {number | null} */ (value.season), episode: /** @type {number | null} */ (value.episode), at: /** @type {string} */ (value.at), hasFile: value.hasFile, poster: posterOf(value.poster) };
}

/**
 * @param {unknown} value
 * @returns {Download | null}
 */
export function downloadOf(value) {
  if (!isObject(value) || !isText(value.name, 80) || !isShare(value.progress) || !downloadStates.includes(String(value.state))) return null;
  if (!isWholeOrNull(value.etaSeconds, 0, Number.MAX_SAFE_INTEGER) || !isWholeOrNull(value.sizeBytes, 0, Number.MAX_SAFE_INTEGER)) return null;
  return { name: value.name, progress: /** @type {number} */ (value.progress), state: /** @type {Download["state"]} */ (value.state), etaSeconds: /** @type {number | null} */ (value.etaSeconds), sizeBytes: /** @type {number | null} */ (value.sizeBytes) };
}

/**
 * @param {unknown} value
 * @returns {Request | null}
 */
export function requestOf(value) {
  if (!isObject(value) || !isText(value.title, 80) || !requestKinds.includes(String(value.kind)) || !requestStatuses.includes(String(value.status))) return null;
  if (!isWhenOrNull(value.requestedAt) || !isTextOrNull(value.by, 40)) return null;
  return { title: value.title, kind: /** @type {Request["kind"]} */ (value.kind), status: /** @type {Request["status"]} */ (value.status), requestedAt: /** @type {string | null} */ (value.requestedAt), by: /** @type {string | null} */ (value.by) };
}

/**
 * @template T
 * @param {unknown[]} list
 * @param {(one: unknown) => T | null} read
 * @param {number} longest
 * @returns {{ kept: T[], dropped: number }}
 */
function keepGood(list, read, longest) {
  /** @type {T[]} */
  const kept = [];
  let dropped = Math.max(0, list.length - longest);
  for (const one of list.slice(0, longest)) {
    const good = read(one);
    if (good === null) dropped++;
    else kept.push(good);
  }
  return { kept, dropped };
}

/**
 * @param {unknown} value
 * @returns {ReadPage | null}
 */
export function readMediaPage(value) {
  if (!isObject(value) || value.kind !== "media" || !isObject(value.sources) || typeof value.requestsOn !== "boolean") return null;
  const lists = /** @type {const} */ (["playing", "newest", "coming", "downloads", "requests"]);
  if (!lists.every((name) => Array.isArray(value[name]))) return null;
  /** @type {Record<string, SourceState>} */
  const sources = {};
  for (const id of sourceIds) {
    const one = sourceOf(value.sources[id]);
    if (one === null) return null;
    sources[id] = one;
  }
  const playing = keepGood(/** @type {unknown[]} */ (value.playing), playingOf, most.playing);
  const newest = keepGood(/** @type {unknown[]} */ (value.newest), newItemOf, most.newest);
  const coming = keepGood(/** @type {unknown[]} */ (value.coming), comingOf, most.coming);
  const downloads = keepGood(/** @type {unknown[]} */ (value.downloads), downloadOf, most.downloads);
  const requests = keepGood(/** @type {unknown[]} */ (value.requests), requestOf, most.requests);
  return {
    page: { kind: "media", sources: /** @type {Sources} */ (sources), playing: playing.kept, newest: newest.kept, coming: coming.kept, downloads: downloads.kept, requests: requests.kept, requestsOn: value.requestsOn },
    dropped: playing.dropped + newest.dropped + coming.dropped + downloads.dropped + requests.dropped,
  };
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
export function isMediaPage(value) {
  return readMediaPage(value) !== null;
}

/**
 * @param {number} ms
 * @returns {string}
 */
export function londonDay(ms) {
  return londonDays.format(new Date(ms));
}

/**
 * @param {string} iso
 * @returns {string}
 */
export function londonClockOf(iso) {
  return londonClock.format(new Date(iso));
}

/**
 * @param {string} day
 * @param {number} add
 * @returns {string}
 */
export function dayAfter(day, add) {
  return new Date(Date.parse(`${day}T12:00:00Z`) + add * 86_400_000).toISOString().slice(0, 10);
}

/**
 * @param {number} now
 * @returns {Array<{ key: string, name: string, date: string, today: boolean }>}
 */
export function weekStrip(now) {
  const today = londonDay(now);
  return Array.from({ length: 7 }, (_, i) => {
    const key = dayAfter(today, i);
    const noon = new Date(`${key}T12:00:00Z`);
    return { key, name: i === 0 ? "Today" : dayNames.format(noon), date: dayDates.format(noon), today: i === 0 };
  });
}

/**
 * @param {number | null} season
 * @param {number | null} episode
 * @returns {string}
 */
export function episodeTag(season, episode) {
  if (season !== null && episode !== null) return `S${season} E${episode}`;
  if (season !== null) return `Season ${season}`;
  if (episode !== null) return `Episode ${episode}`;
  return "";
}

/**
 * @param {string | null} iso
 * @param {number} now
 * @returns {string}
 */
export function agoWords(iso, now) {
  if (iso === null) return "";
  const seconds = (now - Date.parse(iso)) / 1000;
  if (!Number.isFinite(seconds) || seconds < -60) return "";
  if (seconds < 60) return "just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)} h ago`;
  const days = Math.floor(seconds / 86_400);
  return `${days} ${days === 1 ? "day" : "days"} ago`;
}

/**
 * @param {number | null} seconds
 * @returns {string}
 */
export function etaWords(seconds) {
  if (seconds === null || seconds >= maxEtaSeconds) return "";
  if (seconds < 60) return "under a minute left";
  if (seconds < 3600) return `${Math.round(seconds / 60)} min left`;
  if (seconds < 86_400) {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.round((seconds % 3600) / 60);
    return minutes === 0 || minutes === 60 ? `${hours + (minutes === 60 ? 1 : 0)} h left` : `${hours} h ${minutes} min left`;
  }
  const days = Math.round(seconds / 86_400);
  return `${days} ${days === 1 ? "day" : "days"} left`;
}

/**
 * @param {number | null} bytes
 * @returns {string}
 */
export function sizeWords(bytes) {
  if (bytes === null) return "";
  if (bytes >= 1e12) return `${(bytes / 1e12).toFixed(1)} TB`;
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`;
  if (bytes >= 1e6) return `${Math.round(bytes / 1e6)} MB`;
  return `${Math.max(1, Math.round(bytes / 1e3))} KB`;
}

/**
 * @param {number} share
 * @returns {string}
 */
export function percentOf(share) {
  const whole = Math.floor(share * 100);
  return `${share > 0 && whole === 0 ? "<1" : whole}%`;
}

/**
 * @param {string} title
 * @returns {string}
 */
export function toneOf(title) {
  let hash = 0;
  for (let i = 0; i < title.length; i++) hash = (hash * 31 + title.charCodeAt(i)) >>> 0;
  return tones[hash % tones.length];
}

/**
 * @param {string} title
 * @returns {string}
 */
export function lettersOf(title) {
  const words = title.replace(/^(the|a|an)\s+/i, "").split(/\s+/).filter((word) => /^[\p{L}\p{N}]/u.test(word));
  const letters = words.slice(0, 2).map((word) => String.fromCodePoint(/** @type {number} */ (word.codePointAt(0))).toUpperCase());
  return letters.join("") || "?";
}

/**
 * @param {string} title
 * @param {Poster} poster
 * @returns {PosterView}
 */
export function posterView(title, poster) {
  return { url: posterUrl(poster), tone: toneOf(title), letters: lettersOf(title) };
}

/**
 * @param {SourceState} source
 * @returns {string}
 */
export function sourceWord(source) {
  return source.state === "ok" ? "ok" : source.state === "off" ? "off" : "couldn't check";
}

/** @type {Record<Download["state"], string>} */
export const downloadWords = { downloading: "Downloading", paused: "Paused", seeding: "Seeding", stalled: "Stalled", queued: "Queued", done: "Done", error: "Error", other: "Other" };
/** @type {Record<Download["state"], number>} the order downloads are shown in: active ones first, finished ones last */
export const downloadOrder = { downloading: 0, stalled: 1, error: 2, queued: 3, paused: 4, seeding: 5, done: 6, other: 7 };

/**
 * @param {Download[]} list
 * @returns {Download[]}
 */
export function activeFirst(list) {
  return [...list].sort((a, b) => downloadOrder[a.state] - downloadOrder[b.state]);
}
/** @type {Record<Request["status"], string>} */
export const requestWords = { pending: "Waiting for a yes", approved: "Approved", processing: "On its way", available: "Ready to watch", "partly available": "Partly ready", declined: "Declined", other: "Unknown" };

/**
 * @param {Playing} one
 * @returns {PlayingView}
 */
export function playingView(one) {
  const title = one.series ?? one.title;
  const sub = one.series !== null ? one.title : "";
  const where = [one.who, one.device === null ? null : `on ${one.device}`].filter((part) => part !== null).join(" ");
  return { title, sub, where, progress: one.progress, percent: one.progress === null ? "" : percentOf(one.progress), paused: one.paused, poster: posterView(title, one.poster) };
}

/**
 * @param {NewItem} one
 * @param {number} now
 * @param {boolean} newest
 * @returns {NewView}
 */
export function newView(one, now, newest) {
  const title = one.kind === "episode" && one.series !== null ? one.series : one.title;
  const tag = episodeTag(one.season, one.episode);
  const sub = one.kind === "film" ? (one.year === null ? "Film" : `Film \u00b7 ${one.year}`) : one.kind === "episode" ? tag || "Episode" : one.kind === "series" ? (tag === "" ? "Series" : `Series \u00b7 ${tag}`) : one.year === null ? "" : String(one.year);
  const when = agoWords(one.addedAt, now);
  return { title, sub, when: when === "" ? "" : `added ${when}`, poster: posterView(title, one.poster), newest };
}

/**
 * @param {Coming} one
 * @returns {ChipView}
 */
export function chipView(one) {
  const title = one.kind === "episode" && one.series !== null ? one.series : one.title;
  const tag = episodeTag(one.season, one.episode);
  const sub = one.kind === "film" ? "Film" : [tag, londonClockOf(one.at)].filter((part) => part !== "").join(" \u00b7 ");
  return { title, sub, got: one.hasFile, film: one.kind === "film" };
}

/**
 * @param {Download} one
 * @returns {DownloadView}
 */
export function downloadView(one) {
  const meta = [percentOf(one.progress), one.state === "downloading" ? etaWords(one.etaSeconds) : "", sizeWords(one.sizeBytes)].filter((part) => part !== "").join(" \u00b7 ");
  return { name: one.name, word: downloadWords[one.state], meta, progress: one.progress, percent: percentOf(one.progress), state: one.state };
}

/**
 * @param {Request} one
 * @param {number} now
 * @returns {RequestView}
 */
export function requestView(one, now) {
  const when = agoWords(one.requestedAt, now);
  const sub = [one.kind === "film" ? "Film" : "Series", when === "" ? "" : `asked ${when}`, one.by === null ? "" : `by ${one.by}`].filter((part) => part !== "").join(" \u00b7 ");
  return { title: one.title, sub, pill: requestWords[one.status], status: one.status.replace(" ", "-"), kind: one.kind };
}

/**
 * @param {number} wantA
 * @param {number} wantB
 * @param {number} room
 * @param {number} rowA
 * @param {number} rowB
 * @returns {[number, number]}
 */
export function shareRows(wantA, wantB, room, rowA, rowB) {
  let a = 0;
  let b = 0;
  for (;;) {
    const canA = a < wantA && (a + 1) * rowA + b * rowB <= room;
    const canB = b < wantB && a * rowA + (b + 1) * rowB <= room;
    if (!canA && !canB) return [a, b];
    if (canA && (!canB || a <= b)) a++;
    else b++;
  }
}

/**
 * @param {number} count
 * @param {number} shown
 * @returns {string}
 */
export function moreWords(count, shown) {
  return count > shown ? `+${count - shown} more not shown` : "";
}

/**
 * @param {string} what
 * @param {SourceState} source
 * @param {string} nothing
 * @returns {string}
 */
function messageFor(what, source, nothing) {
  if (source.state === "off") return `${what} isn't switched on for this page.`;
  if (source.state === "failed") return `Couldn't check ${what}.`;
  return nothing;
}

/**
 * @param {Sources} sources
 * @returns {string}
 */
function comingAside(sources) {
  return (/** @type {const} */ (["sonarr", "radarr"]))
    .filter((id) => sources[id].state !== "ok")
    .map((id) => `${sourceNames[id]} ${sources[id].state === "off" ? "off" : "couldn't check"}`)
    .join(" \u00b7 ");
}

/**
 * @param {MediaPage} page
 * @param {{ now: number, dropped?: number }} also
 * @returns {MediaView}
 */
export function mediaView(page, also) {
  const { now } = also;
  const dropped = also.dropped ?? 0;
  const { sources } = page;
  const left = columns.left;
  const right = columns.right;
  const anyOk = sourceIds.some((id) => sources[id].state === "ok");

  const playingItems = sources.jellyfin.state === "ok" ? page.playing.slice(0, most.playing) : [];
  const playingHeight = sizes.head + (playingItems.length > 0 ? sizes.hero : sizes.message);
  const playingBox = { left: left.left, top: columns.top, width: left.width, height: playingHeight };
  const views = playingItems.map(playingView);

  const newestTop = playingBox.top + playingBox.height + sizes.gap;
  const across = Math.floor((left.width + sizes.poster.gap) / (sizes.poster.width + sizes.poster.gap));
  const newestItems = sources.jellyfin.state === "ok" ? page.newest : [];
  const newestShown = newestItems.slice(0, across);
  const newestHeight = sizes.head + (newestShown.length > 0 ? sizes.poster.height + 6 + sizes.poster.words : sizes.message);
  const newestBox = { left: left.left, top: newestTop, width: left.width, height: newestHeight };

  const comingTop = newestBox.top + newestBox.height + sizes.gap;
  const comingBox = { left: left.left, top: comingTop, width: left.width, height: columns.bottom - comingTop };
  const comingRead = sources.sonarr.state === "ok" || sources.radarr.state === "ok";
  const columnWidth = Math.floor((left.width - 6 * sizes.day.columnGap) / 7);
  const chipRoom = comingBox.height - sizes.head - sizes.day.head;
  const chipsFit = Math.max(0, Math.floor((chipRoom + sizes.day.gap) / (sizes.day.chip + sizes.day.gap)));
  const sorted = [...page.coming].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const days = comingRead
    ? weekStrip(now).map((day, i) => {
        const due = sorted.filter((one) => londonDay(Date.parse(one.at)) === day.key);
        const shown = due.length <= chipsFit ? due.length : Math.max(0, chipsFit - 1);
        return { ...day, chips: due.slice(0, shown).map(chipView), more: due.length > shown ? `+${due.length - shown} more` : "", left: left.left + i * (columnWidth + sizes.day.columnGap), width: columnWidth };
      })
    : [];
  const placed = days.reduce((sum, day) => sum + day.chips.length, 0);
  const inWeek = comingRead ? sorted.filter((one) => days.some((day) => day.key === londonDay(Date.parse(one.at)))).length : 0;
  const comingMessage = !comingRead
    ? sources.sonarr.state === "off" && sources.radarr.state === "off"
      ? "Sonarr and Radarr aren't switched on for this page."
      : sources.sonarr.state === "failed" && sources.radarr.state === "failed"
        ? "Couldn't check Sonarr or Radarr."
        : `Couldn't check ${sources.sonarr.state === "failed" ? "Sonarr" : "Radarr"}, and ${sources.sonarr.state === "off" ? "Sonarr" : "Radarr"} is off.`
    : inWeek === 0
      ? "Nothing due in the next 7 days."
      : "";

  const downloadsRead = sources.qbit.state === "ok";
  const requestsRead = sources.seerr.state === "ok";
  const hint = requestsRead && page.requestsOn ? "Just say \u201cask for\u201d and a title: Jarvis checks with you first." : "";
  const downloadItems = downloadsRead ? activeFirst(page.downloads) : [];
  const requestItems = requestsRead ? page.requests : [];
  const fixed = 2 * sizes.head + sizes.gap + (downloadItems.length === 0 ? sizes.message : 0) + (requestItems.length === 0 ? sizes.message : 0) + (hint === "" ? 0 : sizes.hint);
  const [downloadRows, requestRows] = shareRows(downloadItems.length, requestItems.length, columns.bottom - columns.top - fixed, sizes.downloadRow, sizes.requestRow);
  const downloadsBox = { left: right.left, top: columns.top, width: right.width, height: sizes.head + (downloadItems.length === 0 ? sizes.message : downloadRows * sizes.downloadRow) };
  const requestsTop = downloadsBox.top + downloadsBox.height + sizes.gap;
  const requestsBox = { left: right.left, top: requestsTop, width: right.width, height: sizes.head + (requestItems.length === 0 ? sizes.message : requestRows * sizes.requestRow) + (hint === "" ? 0 : sizes.hint) };

  /** @type {SourceView[]} */
  const sourceViews = sourceIds.map((id) => ({ id, name: sourceNames[id], state: sources[id].state, word: sourceWord(sources[id]), why: sources[id].state === "ok" ? "" : (sources[id].why ?? "") }));
  const whys = sourceViews
    .filter((one) => one.state === "failed")
    .map((one) => `${one.name}: ${one.why === "" ? "couldn't check" : one.why}`)
    .join(" \u00b7 ");

  return {
    mode: anyOk ? "full" : "empty",
    playing: { box: playingBox, label: "Playing now", aside: playingItems.length > 1 ? `${playingItems.length} screens` : "", message: playingItems.length > 0 ? "" : messageFor("Jellyfin", sources.jellyfin, "Nothing's playing on Jellyfin right now."), hero: views[0] ?? null, others: views.slice(1) },
    newest: { box: newestBox, label: "Newest in Jellyfin", aside: newestShown.length > 0 ? ["newest first", moreWords(newestItems.length, newestShown.length)].filter((part) => part !== "").join(" \u00b7 ") : "", message: newestShown.length > 0 ? "" : messageFor("Jellyfin", sources.jellyfin, "Nothing new in Jellyfin yet."), items: newestShown.map((one, i) => newView(one, now, i === 0)) },
    coming: { box: comingBox, label: "Coming up \u00b7 next 7 days, London time", aside: [comingRead ? comingAside(sources) : "", comingRead && inWeek > placed ? `${inWeek - placed} more not shown` : ""].filter((part) => part !== "").join(" \u00b7 "), message: comingMessage, days },
    downloads: { box: downloadsBox, label: "Downloads", aside: moreWords(downloadItems.length, downloadRows), message: downloadItems.length > 0 ? "" : messageFor("qBittorrent", sources.qbit, "Nothing downloading."), rows: downloadItems.slice(0, downloadRows).map(downloadView) },
    requests: { box: requestsBox, label: "Asked for, in Seerr", aside: moreWords(requestItems.length, requestRows), message: requestItems.length > 0 ? "" : messageFor("Seerr", sources.seerr, "Nothing asked for yet."), rows: requestItems.slice(0, requestRows).map((one) => requestView(one, now)), hint },
    sources: sourceViews,
    whys,
    dropped: dropped === 0 ? "" : `${dropped} ${dropped === 1 ? "item" : "items"} couldn't be shown.`,
    empty: anyOk ? "" : sourceIds.every((id) => sources[id].state === "off") ? "Nothing to show: every media source is switched off." : "Nothing to show: none of the media sources could be read.",
    note: mediaNote,
  };
}

export const mediaNote = "Only what Jellyfin, Sonarr, Radarr, qBittorrent and Seerr tell the hub, read at most once a minute. Posters come through the hub; a plain tile means there wasn't one.";
