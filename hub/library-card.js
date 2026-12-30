// @ts-check

import { within } from "./kept.js";
import { continueSub, countsWords, minutesWords, posterUrl, readLibraryPage, tileSub } from "./wall-library.js";
import { episodeTag } from "./wall-media.js";

export const libraryEveryMs = 60_000;
export const queryMost = 100;
export const askMostMs = 15_000;
export const playMostMs = 30_000;
export const slowSays = "The hub took too long to answer. Try again.";
export const playSlowSays = "The hub took too long to answer. Look at the screen before you try again.";
export const guestShelvesSays = "What you've been watching is hidden while guests are here.";
const hidden = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]/;

/**
 * @typedef {import("./wall-library.js").ShelfItem} ShelfItem
 * @typedef {import("./wall-library.js").Session} Session
 * @typedef {import("./wall-library.js").Shelves} Shelves
 * @typedef {import("./wall-library.js").Title} Title
 * @typedef {{ key: string, id: string, title: string, sub: string, url: string | null, youtube: boolean }} CardTile
 * @typedef {{ key: string, name: string, tiles: CardTile[] }} CardShelf
 * @typedef {{ id: string, name: string, word: string, ready: boolean }} CardApp
 * @typedef {{ id: string, label: string, played: boolean, chosen: boolean }} CardEpisode
 * @typedef {{ title: string, meta: string, overview: string, url: string | null, playing: { id: string, label: string, fromMinutes: number } | null, apps: CardApp[], seasons: { name: string, episodes: CardEpisode[] }[] }} TitleSheet
 * @typedef {{ id: string, title: string, channel: string, url: string, poster: string | null }} CardVideo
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
 * @returns {Shelves | null}
 */
export function readShelves(value) {
  if (!isObject(value) || value.kind !== "library") return null;
  const page = readLibraryPage({ kind: "library", look: "shelves", shelves: value });
  return page !== null && page.look === "shelves" ? page.shelves : null;
}

/**
 * @param {unknown} value
 * @returns {Title | null}
 */
export function readTitle(value) {
  const page = readLibraryPage({ kind: "library", look: "title", title: value, counts: null });
  return page !== null && page.look === "title" ? page.title : null;
}

/**
 * @param {unknown} value
 * @returns {ShelfItem[]}
 */
export function readItems(value) {
  const shelves = readShelves({ kind: "library", source: { state: "ok", why: null }, counts: null, shelves: [{ id: "found", name: "Found", kind: "genre", total: null, items: isObject(value) ? value.items : [] }], sessions: [], youtube: { state: "off", why: null } });
  return shelves?.shelves[0]?.items ?? [];
}

/**
 * @param {Shelves} shelves
 * @returns {CardShelf[]}
 */
export function cardShelves(shelves) {
  return shelves.shelves.filter((shelf) => shelf.items.length > 0).map((shelf) => ({
    key: shelf.id,
    name: shelf.name,
    tiles: shelf.items.map((item) => ({ key: `${shelf.id}-${item.id}`, id: item.id, title: shelf.kind === "continue" && item.kind === "episode" && item.series !== null ? item.series : item.title, sub: shelf.kind === "continue" ? continueSub(item) : tileSub(item, shelf.kind), url: posterUrl(item.poster), youtube: shelf.kind === "youtube" })),
  }));
}

/**
 * @param {Session[]} sessions
 * @returns {CardApp[]}
 */
export function cardApps(sessions) {
  return sessions.map((session) => ({
    id: session.id,
    name: session.device ?? session.client ?? "A Jellyfin app",
    word: !session.obeys ? "Doesn't take remote play" : session.ignoredLately ? "Didn't start last time: try again or check the app" : session.playing === null ? "Open and ready" : `Playing ${session.playing}`,
    ready: session.obeys,
  }));
}

/**
 * @param {Title["seasons"][number]["episodes"][number]} episode
 * @param {Title["next"]} next
 * @returns {number}
 */
function resumeMinutes(episode, next) {
  if (next !== null && next.id === episode.id) return next.fromMinutes;
  return episode.played || episode.progress === null || episode.minutes === null ? 0 : Math.floor(episode.progress * episode.minutes);
}

/**
 * @param {Title} title
 * @param {string | null} chosen
 * @returns {TitleSheet}
 */
export function titleSheet(title, chosen) {
  const episodes = title.seasons.flatMap((season) => season.episodes);
  const picked = chosen === null ? null : (episodes.find((one) => one.id === chosen) ?? null);
  const next = title.next;
  const playing = picked !== null ? { id: picked.id, label: `${episodeTag(picked.season, picked.episode) || picked.title}: ${picked.title}`, fromMinutes: resumeMinutes(picked, next) } : next === null ? null : { id: next.id, label: title.type === "series" ? `${episodeTag(next.season, next.episode) || next.title}: ${next.title}` : next.title, fromMinutes: next.fromMinutes };
  const length = title.type === "series" ? `${title.seasons.length} ${title.seasons.length === 1 ? "season" : "seasons"}` : title.minutes === null ? "" : minutesWords(title.minutes);
  return {
    title: title.title,
    meta: [title.year === null ? "" : String(title.year), length, title.genres.slice(0, 3).join(", ")].filter((part) => part !== "").join(" · "),
    overview: title.overview ?? "",
    url: posterUrl(title.poster),
    playing,
    apps: cardApps(title.sessions),
    seasons: title.seasons.map((season) => ({ name: season.name, episodes: season.episodes.map((one) => ({ id: one.id, label: `${one.episode === null ? "" : `${one.episode}. `}${one.title}${one.minutes === null ? "" : ` · ${minutesWords(one.minutes)}`}`, played: one.played, chosen: playing !== null && one.id === playing.id })) })),
  };
}

/**
 * @param {Title} title
 * @returns {Title}
 */
export function guestTitle(title) {
  return { ...title, progress: null, played: false, seasons: title.seasons.map((season) => ({ ...season, episodes: season.episodes.map((one) => ({ ...one, progress: null, played: false })) })) };
}

/**
 * @param {{ fromMinutes: number }} playing
 * @param {boolean} fromStart
 * @returns {string}
 */
export function fromWords(playing, fromStart) {
  return fromStart || playing.fromMinutes === 0 ? "from the start" : `from ${minutesWords(playing.fromMinutes)} in`;
}

/**
 * @param {unknown} reply
 * @param {string} name
 * @returns {string}
 */
export function playAnswer(reply, name) {
  if (!isObject(reply) || typeof reply.state !== "string") return "Couldn't read the hub's answer.";
  if (reply.ok === true && reply.state === "playing") return `Playing on ${name}.`;
  const why = typeof reply.why === "string" && reply.why.length <= 120 && !hidden.test(reply.why) ? reply.why : "";
  if (reply.state === "no answer") return `${name} was asked but didn't start: its Jellyfin app may not take remote play.`;
  if (reply.state === "refused") return `${name} doesn't take remote play.`;
  if (reply.state === "not ready") return `${name} isn't open any more.`;
  return why === "" ? `Couldn't play on ${name}.` : `Couldn't play on ${name}: ${why}.`;
}

/**
 * @param {unknown} value
 * @returns {CardVideo[]}
 */
export function readVideos(value) {
  const found = isObject(value) && Array.isArray(value.channels) ? value.channels.flatMap((channel) => (isObject(channel) && Array.isArray(channel.videos) ? channel.videos : [])) : isObject(value) && Array.isArray(value.videos) ? value.videos : [];
  const newestFirst = isObject(value) && isObject(value.subscriptions) && value.subscriptions.state !== "off";
  const list = newestFirst ? found.slice(0, 400).map((one) => ({ one, at: isObject(one) && typeof one.publishedAt === "string" ? Date.parse(one.publishedAt) || 0 : 0 })).sort((a, b) => b.at - a.at).map((entry) => entry.one) : found;
  return list.slice(0, 80).flatMap((one) => {
    if (!isObject(one) || typeof one.id !== "string" || !/^[0-9A-Za-z_-]{11}$/.test(one.id) || typeof one.title !== "string" || one.title.length === 0 || one.title.length > 100 || hidden.test(one.title)) return [];
    const channel = typeof one.channel === "string" && one.channel.length <= 40 && !hidden.test(one.channel) ? one.channel : "";
    return [{ id: one.id, title: one.title, channel, url: `https://www.youtube.com/watch?v=${one.id}`, poster: posterUrl(`youtube-video-${one.id}`) }];
  });
}

/**
 * @param {unknown} body
 * @returns {string}
 */
export function youtubeLine(body) {
  const source = isObject(body) && isObject(body.source) ? body.source : {};
  const subscriptions = isObject(body) && isObject(body.subscriptions) ? body.subscriptions : { state: "off" };
  /** @param {unknown} why */
  const plain = (why) => (typeof why === "string" && why.length > 0 && why.length <= 160 && !hidden.test(why) ? why.replace(/[.]$/, "") : "couldn't check");
  if (source.state === "failed") return `YouTube couldn't be read: ${plain(source.why)}.`;
  if (subscriptions.state === "failed") return `Newest from your channels. Your subscriptions couldn't be read: ${plain(subscriptions.why)}. Videos open in YouTube.`;
  if (subscriptions.state !== "ok") return "Newest from your channels. Videos open in YouTube.";
  const count = typeof subscriptions.channels === "number" && Number.isInteger(subscriptions.channels) && subscriptions.channels >= 0 ? subscriptions.channels : 0;
  const also = typeof subscriptions.why === "string" ? ` ${plain(subscriptions.why)}.` : "";
  return `Newest from your channels and ${count === 1 ? "1 subscription" : `${count} subscriptions`}, newest first. Videos open in YouTube.${also}`;
}

/**
 * @param {string} text
 * @returns {string | null}
 */
export function queryOf(text) {
  const query = text.replace(/\s+/g, " ").trim();
  return query.length >= 1 && query.length <= queryMost && !hidden.test(query) ? query : null;
}

/**
 * @param {string} id
 * @returns {HTMLElement}
 */
function byId(id) {
  const element = document.getElementById(id);
  if (element === null) throw new Error(`Missing #${id}`);
  return element;
}

/**
 * @param {string} tag
 * @param {string} className
 * @param {string} [text]
 * @returns {HTMLElement}
 */
function make(tag, className, text) {
  const element = document.createElement(tag);
  if (className !== "") element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

/**
 * @param {Response} response
 * @returns {Promise<unknown>}
 */
async function bodyOf(response) {
  return response.json().catch(() => null);
}

/**
 * @param {number} left
 * @returns {string}
 */
export function searchesWords(left) {
  return `From YouTube · ${left} ${left === 1 ? "search" : "searches"} left today.`;
}

/**
 * @param {AbortSignal} signal
 * @param {string} [slow]
 * @returns {string}
 */
function notReached(signal, slow = slowSays) {
  return signal.aborted ? slow : "Couldn't reach the API.";
}

/**
 * @param {unknown} body
 * @param {number} status
 * @returns {string}
 */
function reasonOf(body, status) {
  return isObject(body) && typeof body.error === "string" && body.error.length <= 200 ? body.error.replace(/\.$/, "") : `the API replied ${status}`;
}

/**
 * @param {string | null} url
 * @param {() => void} [failed]
 * @returns {HTMLElement}
 */
function poster(url, failed = () => {}) {
  const box = make("span", "lib-poster");
  box.setAttribute("aria-hidden", "true");
  if (url !== null) {
    const image = /** @type {HTMLImageElement} */ (make("img", "lib-image"));
    image.alt = "";
    image.loading = "lazy";
    image.decoding = "async";
    image.referrerPolicy = "no-referrer";
    image.src = url;
    image.addEventListener("error", () => {
      image.remove();
      failed();
    }, { once: true });
    box.append(image);
  }
  return box;
}

/**
 * @param {{ features: () => { library?: boolean, libraryPlay?: boolean, libraryPhone?: boolean, libraryYoutube?: boolean, libraryWall?: boolean } | null, over: (close: () => void) => () => void }} options
 */
export function createLibraryCard(options) {
  /** @type {(() => void) | null} */
  let leave = null;
  /** @type {(() => void) | null} */
  let leaveSearch = null;
  const card = byId("lib-card");
  const status = byId("lib-status");
  const shelvesBox = byId("lib-shelves");
  const searchForm = /** @type {HTMLFormElement} */ (byId("lib-search-form"));
  const searchText = /** @type {HTMLInputElement} */ (byId("lib-search-text"));
  const searchBack = byId("lib-search-back");
  const sheet = byId("lib-sheet");
  const back = /** @type {HTMLButtonElement} */ (byId("lib-back"));
  const sheetPoster = byId("lib-sheet-poster");
  const sheetTitle = byId("lib-sheet-title");
  const sheetMeta = byId("lib-sheet-meta");
  const sheetOverview = byId("lib-sheet-overview");
  const sheetNext = byId("lib-sheet-next");
  const fromStart = /** @type {HTMLInputElement} */ (byId("lib-from-start"));
  const fromStartRow = byId("lib-from-start-row");
  const apps = byId("lib-apps");
  const wallButton = /** @type {HTMLButtonElement} */ (byId("lib-show-wall"));
  const phoneButton = /** @type {HTMLButtonElement} */ (byId("lib-play-phone"));
  const video = /** @type {HTMLVideoElement} */ (byId("lib-video"));
  const answer = byId("lib-answer");
  const episodes = byId("lib-episodes");
  const youtubeBox = byId("lib-youtube");
  const youtubeForm = /** @type {HTMLFormElement} */ (byId("lib-youtube-form"));
  const youtubeText = /** @type {HTMLInputElement} */ (byId("lib-youtube-text"));
  const youtubeBack = byId("lib-youtube-back");
  const youtubeList = byId("lib-youtube-list");
  const youtubeStatus = byId("lib-youtube-status");
  /** @type {{ at: number, title: Title | null, chosen: string | null, asked: number, searching: number, searches: number, found: boolean, videosFound: boolean, videoSearches: number, searchedAt: number, guests: number, shelves: string, videos: string, own: { shelves: CardShelf[], line: string } | null, ownVideos: { videos: CardVideo[], line: string } | null }} */
  const state = { at: 0, title: null, chosen: null, asked: 0, searching: 0, searches: 0, found: false, videosFound: false, videoSearches: 0, searchedAt: 0, guests: 0, shelves: "", videos: "", own: null, ownVideos: null };

  const features = () => options.features() ?? {};

  /**
   * @param {CardShelf[]} shelves
   */
  function drawShelves(shelves) {
    const failed = () => (state.shelves = "");
    const print = JSON.stringify(shelves);
    if (print === state.shelves) return;
    state.shelves = print;
    const across = new Map([...shelvesBox.children].map((box) => [box.getAttribute("aria-label"), box.querySelector(".lib-row")?.scrollLeft ?? 0]));
    shelvesBox.replaceChildren(
      ...shelves.map((shelf) => {
        const box = make("section", "lib-shelf");
        box.setAttribute("aria-label", shelf.name);
        box.append(make("h3", "lib-shelf-name", shelf.name));
        const row = make("div", "lib-row");
        row.append(
          ...shelf.tiles.map((tile) => {
            if (tile.youtube) {
              const link = /** @type {HTMLAnchorElement} */ (make("a", "lib-tile lib-youtube-tile"));
              link.href = `https://www.youtube.com/watch?v=${tile.id}`;
              link.target = "_blank";
              link.rel = "noopener noreferrer";
              link.append(poster(tile.url, failed), make("span", "lib-tile-title", tile.title), make("span", "lib-tile-sub", tile.sub));
              return link;
            }
            const button = /** @type {HTMLButtonElement} */ (make("button", "lib-tile"));
            button.type = "button";
            button.setAttribute("aria-label", tile.title);
            button.append(poster(tile.url, failed), make("span", "lib-tile-title", tile.title), make("span", "lib-tile-sub", tile.sub));
            button.addEventListener("click", () => void openTitle(tile.id));
            return button;
          }),
        );
        box.append(row);
        return box;
      }),
    );
    for (const box of shelvesBox.children) {
      const row = box.querySelector(".lib-row");
      if (row !== null) row.scrollLeft = across.get(box.getAttribute("aria-label")) ?? 0;
    }
  }

  async function loadShelves() {
    if (features().library !== true) {
      card.hidden = true;
      return;
    }
    card.hidden = false;
    state.at = Date.now();
    const guests = state.guests;
    try {
      const response = await fetch("/api/library", { cache: "no-store" });
      const body = await bodyOf(response);
      if (state.guests !== guests) return;
      const shelves = response.ok ? readShelves(body) : null;
      if (shelves !== null) {
        const counts = shelves.source.state === "ok" ? countsWords(shelves.counts) : `Jellyfin couldn't be read: ${shelves.source.why ?? "couldn't check"}.`;
        state.own = { shelves: cardShelves(shelves), line: [counts, isObject(body) && body.guest === true ? guestShelvesSays : ""].filter((part) => part !== "").join(" · ") };
      }
      if (state.found || state.searching !== 0) return;
      if (shelves === null || state.own === null) {
        status.textContent = `Couldn't load the library: ${reasonOf(body, response.status)}.`;
        state.at = 0;
        return false;
      }
      status.textContent = state.own.line;
      drawShelves(state.own.shelves);
    } catch {
      if (state.found || state.searching !== 0) return;
      status.textContent = "Couldn't reach the API.";
      state.at = 0;
      return false;
    }
  }

  /**
   * @param {string} id
   */
  async function openTitle(id) {
    if (state.searching !== 0 && !state.found) dropSearch();
    const asked = ++state.asked;
    leave ??= options.over(() => {
      leave = null;
      closeSheet();
    });
    sheet.hidden = false;
    shelvesBox.hidden = true;
    searchForm.hidden = true;
    searchBack.hidden = true;
    sheetTitle.textContent = "Loading...";
    for (const part of [fromStartRow, wallButton, phoneButton]) part.hidden = true;
    fromStart.checked = false;
    for (const box of [sheetMeta, sheetOverview, sheetNext, answer]) box.textContent = "";
    apps.replaceChildren();
    episodes.replaceChildren();
    sheetPoster.replaceChildren();
    stopVideo();
    state.chosen = null;
    const signal = within(askMostMs);
    try {
      const response = await fetch(`/api/library/titles/${encodeURIComponent(id)}`, { cache: "no-store", signal });
      const body = await bodyOf(response);
      if (asked !== state.asked) return;
      const title = response.ok ? readTitle(body) : null;
      if (title === null) {
        sheetTitle.textContent = `Couldn't open it: ${reasonOf(body, response.status)}.`;
        return;
      }
      state.title = title;
      drawSheet();
    } catch {
      if (asked === state.asked) sheetTitle.textContent = notReached(signal);
    }
  }

  function drawSheet() {
    const title = state.title;
    if (title === null) return;
    const view = titleSheet(title, state.chosen);
    const on = features();
    sheetPoster.replaceChildren(poster(view.url));
    sheetTitle.textContent = view.title;
    sheetMeta.textContent = view.meta;
    sheetOverview.textContent = view.overview;
    sheetNext.textContent = view.playing === null ? "Nothing in this to play yet." : `${view.playing.label}, ${fromWords(view.playing, fromStart.checked)}`;
    apps.replaceChildren(
      ...(on.libraryPlay === true
        ? view.apps.length === 0
          ? [make("li", "lib-app-none", "No Jellyfin app is open. Open Jellyfin on the projector or another device, then try again.")]
          : view.apps.map((app) => {
              const line = make("li", `lib-app${app.ready ? "" : " lib-app-off"}`);
              const button = /** @type {HTMLButtonElement} */ (make("button", "lib-play", `Play on ${app.name}`));
              button.type = "button";
              button.disabled = !app.ready || view.playing === null;
              button.addEventListener("click", () => void play(app));
              line.append(button, make("span", "lib-app-word", app.word));
              return line;
            })
        : []),
    );
    fromStartRow.hidden = view.playing === null;
    wallButton.hidden = on.libraryWall !== true;
    phoneButton.hidden = on.libraryPhone !== true || view.playing === null;
    episodes.replaceChildren(
      ...view.seasons.map((season) => {
        const box = make("details", "lib-season");
        if (season.episodes.some((one) => one.chosen)) box.setAttribute("open", "");
        box.append(make("summary", "lib-season-name", season.name));
        const list = make("ol", "lib-episode-list");
        list.append(
          ...season.episodes.map((one) => {
            const item = make("li", `lib-episode${one.played ? " lib-watched" : ""}${one.chosen ? " lib-chosen" : ""}`);
            const pick = /** @type {HTMLButtonElement} */ (make("button", "lib-episode-pick", one.label));
            pick.type = "button";
            pick.addEventListener("click", () => {
              state.chosen = one.id;
              drawSheet();
            });
            item.append(pick);
            return item;
          }),
        );
        box.append(list);
        return box;
      }),
    );
  }

  /**
   * @param {number} asked
   * @param {string} words
   */
  function say(asked, words) {
    if (asked !== state.asked) return;
    answer.textContent = words;
    answer.scrollIntoView({ block: "nearest" });
  }

  /**
   * @param {CardApp} app
   */
  async function play(app) {
    const title = state.title;
    if (title === null) return;
    const view = titleSheet(title, state.chosen);
    if (view.playing === null) return;
    const asked = state.asked;
    say(asked, `Asking ${app.name}...`);
    for (const button of apps.querySelectorAll("button")) /** @type {HTMLButtonElement} */ (button).disabled = true;
    const signal = within(playMostMs);
    try {
      const response = await fetch("/api/library/play", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ itemId: view.playing.id, sessionId: app.id, ...(fromStart.checked ? { fromStart: true } : {}) }), signal });
      say(asked, playAnswer(await bodyOf(response), app.name));
    } catch {
      say(asked, notReached(signal, playSlowSays));
    }
    const fresh = asked !== state.asked ? null : readTitle(await fetch(`/api/library/titles/${encodeURIComponent(title.id)}`, { cache: "no-store", signal: within(askMostMs) }).then(bodyOf).catch(() => null));
    if (asked !== state.asked) return;
    if (fresh !== null && fresh.id === title.id) state.title = fresh;
    drawSheet();
  }

  let startAt = 0;

  function stopVideo() {
    startAt = 0;
    video.pause();
    video.removeAttribute("src");
    video.load();
    video.hidden = true;
  }

  function closeSheet() {
    state.asked += 1;
    state.title = null;
    stopVideo();
    sheet.hidden = true;
    shelvesBox.hidden = false;
    searchForm.hidden = false;
    searchBack.hidden = !state.found;
    if (state.own === null && !state.found) void loadShelves();
  }

  function showOwn() {
    status.textContent = state.own?.line ?? "Loading...";
    drawShelves(state.own?.shelves ?? []);
  }

  /**
   * @param {string} words
   */
  function searchFailed(words) {
    status.textContent = words;
    if (!state.found && state.own !== null) drawShelves(state.own.shelves);
  }

  function dropSearch() {
    state.searches += 1;
    state.searching = 0;
    state.found = false;
    searchText.value = "";
    searchBack.hidden = true;
    state.at = 0;
    showOwn();
    if (state.own === null) void loadShelves();
  }

  function closeSearch() {
    leaveSearch?.();
    leaveSearch = null;
    dropSearch();
  }

  function closeVideos() {
    state.videoSearches += 1;
    state.videosFound = false;
    youtubeText.value = "";
    youtubeBack.hidden = true;
    youtubeStatus.textContent = state.ownVideos?.line ?? "Loading...";
    drawVideos(state.ownVideos?.videos ?? []);
    state.at = 0;
    if (state.ownVideos === null) void loadYoutube();
  }

  searchBack.addEventListener("click", closeSearch);
  youtubeBack.addEventListener("click", closeVideos);

  back.addEventListener("click", () => {
    leave?.();
    leave = null;
    closeSheet();
  });
  fromStart.addEventListener("change", drawSheet);

  wallButton.addEventListener("click", async () => {
    const title = state.title;
    if (title === null) return;
    const asked = state.asked;
    say(asked, "Putting it on the wall...");
    const signal = within(askMostMs);
    try {
      const response = await fetch("/api/library/show", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ itemId: title.id }), signal });
      const body = await bodyOf(response);
      say(asked, response.ok ? "Put on the wall for two minutes." : `Couldn't put it on the wall: ${reasonOf(body, response.status)}.`);
    } catch {
      say(asked, notReached(signal));
    }
  });

  phoneButton.addEventListener("click", () => {
    const title = state.title;
    if (title === null) return;
    const view = titleSheet(title, state.chosen);
    if (view.playing === null) return;
    video.hidden = false;
    video.src = `/api/library/stream/${encodeURIComponent(view.playing.id)}`;
    startAt = fromStart.checked ? 0 : view.playing.fromMinutes * 60;
    void video.play().catch(() => undefined);
    answer.textContent = "Playing on this phone. Files Jellyfin has to convert can't be skipped through.";
  });

  video.addEventListener("loadedmetadata", () => {
    if (startAt > 0 && video.seekable.length > 0 && video.seekable.end(0) > startAt) video.currentTime = startAt;
    startAt = 0;
  });

  video.addEventListener("error", () => {
    if (!video.hidden) answer.textContent = "This phone couldn't play it.";
  });

  searchForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const query = queryOf(searchText.value);
    if (query === null) {
      if (state.found) closeSearch();
      return;
    }
    if (state.searching !== 0) return;
    state.searches += 1;
    const mine = state.searches;
    state.searching = mine;
    status.textContent = "Searching...";
    const signal = within(askMostMs);
    try {
      const response = await fetch(`/api/library/search?${new URLSearchParams({ q: query }).toString()}`, { cache: "no-store", signal });
      const body = await bodyOf(response);
      if (mine !== state.searches) return;
      if (card.closest("[hidden]") !== null) return dropSearch();
      if (!response.ok) {
        searchFailed(`Couldn't search: ${reasonOf(body, response.status)}.`);
        return;
      }
      const items = readItems(body);
      status.textContent = items.length === 0 ? "Nothing in the library matches that." : `${items.length} found`;
      drawShelves(cardShelves({ kind: "library", source: { state: "ok", why: null }, counts: { films: null, shows: null }, shelves: [{ id: "found", name: `Found for “${query}”`, kind: "genre", total: null, items }], sessions: [], youtube: { state: "off", why: null } }));
      state.at = Date.now();
      state.searchedAt = state.at;
      state.found = true;
      searchBack.hidden = !sheet.hidden;
      searchText.blur();
      leaveSearch ??= options.over(() => {
        leaveSearch = null;
        dropSearch();
      });
    } catch {
      if (mine === state.searches) searchFailed(notReached(signal));
    } finally {
      if (state.searching === mine) state.searching = 0;
    }
  });

  /**
   * @param {CardVideo[]} videos
   */
  function drawVideos(videos) {
    const failed = () => (state.videos = "");
    const print = JSON.stringify(videos);
    if (print === state.videos) return;
    state.videos = print;
    youtubeList.replaceChildren(
      ...videos.map((one) => {
        const item = make("li", "lib-video-line");
        const link = /** @type {HTMLAnchorElement} */ (make("a", "lib-video-link"));
        link.href = one.url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.append(poster(one.poster, failed), make("span", "lib-video-title", one.title), make("span", "lib-video-channel", one.channel));
        item.append(link);
        return item;
      }),
    );
  }

  async function loadYoutube() {
    youtubeBox.hidden = features().libraryYoutube !== true;
    if (youtubeBox.hidden) return;
    const guests = state.guests;
    try {
      const response = await fetch("/api/library/youtube", { cache: "no-store" });
      const body = await bodyOf(response);
      if (state.guests !== guests) return;
      if (response.ok) state.ownVideos = { videos: readVideos(body), line: youtubeLine(body) };
      if (state.videosFound) return;
      if (!response.ok || state.ownVideos === null) {
        youtubeStatus.textContent = `Couldn't load YouTube: ${reasonOf(body, response.status)}.`;
        state.at = 0;
        return false;
      }
      youtubeStatus.textContent = state.ownVideos.line;
      drawVideos(state.ownVideos.videos);
    } catch {
      if (state.videosFound) return;
      youtubeStatus.textContent = "Couldn't reach the API.";
      state.at = 0;
      return false;
    }
  }

  youtubeForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const query = queryOf(youtubeText.value);
    if (query === null) {
      if (state.videosFound) closeVideos();
      return;
    }
    state.videoSearches += 1;
    const mine = state.videoSearches;
    youtubeStatus.textContent = "Searching YouTube...";
    const signal = within(askMostMs);
    try {
      const response = await fetch(`/api/library/youtube/search?${new URLSearchParams({ q: query }).toString()}`, { cache: "no-store", signal });
      const body = await bodyOf(response);
      if (mine !== state.videoSearches) return;
      if (!response.ok) {
        youtubeStatus.textContent = `Couldn't search YouTube: ${reasonOf(body, response.status)}.`;
        return;
      }
      const left = isObject(body) && typeof body.searchesLeft === "number" ? body.searchesLeft : null;
      youtubeStatus.textContent = left === null ? "From YouTube." : searchesWords(left);
      state.searchedAt = Date.now();
      state.videosFound = true;
      youtubeBack.hidden = false;
      youtubeText.blur();
      drawVideos(readVideos(body));
    } catch {
      if (mine === state.videoSearches) youtubeStatus.textContent = notReached(signal);
    }
  });

  return {
    async refresh() {
      if (features().library !== true) {
        card.hidden = true;
        return;
      }
      if (!sheet.hidden || Date.now() - state.at < libraryEveryMs) return;
      state.at = Date.now();
      const read = await Promise.all([state.found ? null : loadShelves(), state.videosFound ? null : loadYoutube()]);
      return !read.includes(false);
    },
    arrived() {
      if (!state.videosFound || Date.now() - state.searchedAt < libraryEveryMs) return false;
      state.videosFound = false;
      youtubeBack.hidden = true;
      state.at = 0;
      return true;
    },
    /**
     * @param {boolean} guests
     */
    guestsChanged(guests) {
      state.guests += 1;
      if (guests && state.title !== null) {
        state.title = guestTitle(state.title);
        drawSheet();
      }
      state.own = null;
      state.at = 0;
      if (!state.found) drawShelves([]);
      state.ownVideos = null;
      if (!state.videosFound) drawVideos([]);
    },
  };
}
