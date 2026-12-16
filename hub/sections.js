// @ts-check

/**
 * @typedef {Record<string, unknown>} Flags
 * @typedef {"home" | "media" | "wall" | "more"} TabId
 * @typedef {{ id: string, name: string, cards: string[] }} View
 * @typedef {{ id: string, tab: TabId, name: string, views: View[] }} Page
 * @typedef {{ page: string, view: string | null }} Route
 */

const always = () => true;

/** @type {Record<string, (on: Flags) => boolean>} */
export const cardRules = {
  "ring": always,
  "morning-card": (on) => on.morning === true,
  "nfc-card": (on) => on.nfc === true,
  "mode": (on) => on.modes === true,
  "train-card": (on) => on.trains === true,
  "reminders-card": (on) => on.reminders === true || on.lists === true,
  "here-card": (on) => on.forecastHere === true,
  "board-card": (on) => on.stationBoards === true,
  "calendar-card": (on) => on.calendar === true,
  "mail-card": (on) => on.mail === true,
  "deliveries-card": (on) => on.deliveries === true,
  "daymap-card": (on) => on.dayMap === true,
  "today-card": (on) => on.events === true,
  "playtime-card": (on) => on.playTime === true,
  "commute-card": (on) => on.commute === true,
  "wrapped-card": (on) => on.wrapped === true,
  "projector-card": (on) => on.projector === true,
  "tvs-card": (on) => on.tvs === true,
  "cast-card": (on) => on.cast === true,
  "phrases-card": (on) => on.phrases === true,
  "routines-card": (on) => on.routines === true,
  "dogs-card": (on) => on.dogLog === true,
  "bins-card": (on) => on.bins === true,
  "countdowns-card": (on) => on.countdowns === true,
  "inbox-card": (on) => on.phoneInbox === true,
  "shared-card": (on) => on.shared === true,
  "trackpad-card": (on) => on.trackpad === true,
  "football-card": (on) => on.football === true,
  "deckbuilder-card": (on) => on.deckbuilder === true,
  "txc-card": (on) => on.trainExplorer === true,
  "jny-card": (on) => on.trainJourneys === true,
  "tsh-card": (on) => on.trainShare === true,
  "lpl-card": (on) => on.leavePlan === true,
  "party-card": (on) => on.party === true,
  "canvas-card": (on) => on.canvas === true,
  "parts-card": (on) => on.parts === true,
  "spotify-card": (on) => on.spotify === true,
  "downloads-card": always,
  "lib-card": (on) => on.library === true,
  "library-card": always,
  "wand-card": always,
  "lockdown-card": always,
  "doctor-card": always,
  "explain-card": (on) => on.explain === true,
  "alerts-card": always,
  "status-card": always,
  "backup-card": always,
  "wifi-card": always,
  "home-devices": (on) => on.devices === true,
  "home-explorer": (on) => on.explorer === true,
  "house-map": (on) => on.houseMap === true,
  "room-twin-card": (on) => on.roomTwin === true,
  "expiry": (on) => on.expiryAlerts === true,
  "catch-up": (on) => on.catchUp === true,
  "pair-screen": (on) => on.wall === true,
  "devices": (on) => on.loginSessions === true,
  "image-updates": (on) => on.imageUpdates === true,
  "privacy": (on) => on.privacy === true,
  "switches-card": always,
  "deals": (on) => on.deals === true,
  "deals-worth": (on) => on.dealsPage === true,
  "watchers": (on) => on.watchers === true,
  "projects-card": (on) => on.projects === true,
  "notebook-card": (on) => on.labNotebook === true,
};

/** @type {Page[]} */
export const pages = [
  { id: "home", tab: "home", name: "Home", views: [{ id: "all", name: "Home", cards: ["ring", "morning-card", "nfc-card", "mode", "reminders-card", "here-card", "calendar-card", "mail-card", "deliveries-card", "daymap-card", "today-card", "playtime-card", "wrapped-card", "projector-card", "tvs-card", "cast-card", "phrases-card", "routines-card", "dogs-card", "bins-card", "countdowns-card", "inbox-card", "shared-card", "trackpad-card", "football-card", "deckbuilder-card", "party-card", "canvas-card", "parts-card"] }] },
  { id: "media", tab: "media", name: "Media", views: [{ id: "all", name: "Media", cards: ["spotify-card", "downloads-card", "lib-card", "library-card"] }] },
  { id: "wall", tab: "wall", name: "Wall", views: [{ id: "wand", name: "Wand", cards: ["wand-card"] }] },
  { id: "more", tab: "more", name: "More", views: [{ id: "all", name: "More", cards: ["lockdown-card", "doctor-card", "explain-card", "alerts-card", "status-card", "backup-card", "wifi-card", "home-devices", "home-explorer", "house-map", "room-twin-card", "expiry", "catch-up", "pair-screen", "devices", "image-updates", "privacy", "switches-card"] }] },
  { id: "travel", tab: "home", name: "Travel", views: [{ id: "now", name: "Now", cards: ["train-card", "tsh-card"] }, { id: "boards", name: "Boards", cards: ["board-card"] }, { id: "plan", name: "Plan", cards: ["txc-card", "jny-card", "lpl-card"] }, { id: "stats", name: "Stats", cards: ["commute-card"] }] },
  { id: "deals", tab: "home", name: "Deals", views: [{ id: "all", name: "Deals", cards: ["deals", "deals-worth", "watchers"] }] },
  { id: "projects", tab: "home", name: "Projects", views: [{ id: "all", name: "Projects", cards: ["projects-card"] }] },
  { id: "notebook", tab: "home", name: "Lab notebook", views: [{ id: "all", name: "Lab notebook", cards: ["notebook-card"] }] },
];

/** @type {TabId[]} */
export const tabIds = ["home", "media", "wall", "more"];

/** @type {Record<string, string>} */
export const movedHashes = { server: "more", wand: "wall", deck: "wall" };

/**
 * @param {string} id
 * @returns {Page | null}
 */
export function pageOf(id) {
  return pages.find((page) => page.id === id) ?? null;
}

/**
 * @param {string} id
 * @returns {id is TabId}
 */
export function isTab(id) {
  return /** @type {string[]} */ (tabIds).includes(id);
}

/**
 * @param {string} id
 * @param {Flags} on
 * @param {ReadonlySet<string>} [gone]
 * @returns {boolean}
 */
export function cardOn(id, on, gone = new Set()) {
  return !gone.has(id) && cardRules[id]?.(on) === true;
}

/**
 * @param {Page} page
 * @param {Flags} on
 * @param {ReadonlySet<string>} [gone]
 * @returns {View[]}
 */
export function viewsOn(page, on, gone) {
  return page.views.filter((view) => view.cards.some((card) => cardOn(card, on, gone)));
}

/**
 * @param {Flags} on
 * @param {ReadonlySet<string>} [gone]
 * @returns {Page[]}
 */
export function sectionsOn(on, gone) {
  return pages.filter((page) => !isTab(page.id) && viewsOn(page, on, gone).length > 0);
}

/**
 * @param {string} hash
 * @returns {Route}
 */
export function routeFrom(hash) {
  const [first, second] = hash.replace(/^#/, "").split("/");
  const page = pageOf(movedHashes[first] ?? first);
  if (page === null) return { page: "home", view: null };
  return { page: page.id, view: page.views.find((view) => view.id === second)?.id ?? null };
}

/**
 * @param {Route} route
 * @param {Flags} on
 * @param {ReadonlySet<string>} [gone]
 * @returns {Route}
 */
export function settled(route, on, gone) {
  const page = pageOf(route.page);
  if (page === null) return { page: "home", view: null };
  const views = viewsOn(page, on, gone);
  if (views.length === 0 && !isTab(page.id)) return { page: page.tab, view: null };
  const view = views.find((one) => one.id === route.view) ?? views[0];
  return { page: page.id, view: view?.id ?? null };
}

/**
 * @param {Route} route
 * @param {Flags} on
 * @param {ReadonlySet<string>} [gone]
 * @returns {string}
 */
export function hashOf(route, on, gone) {
  const page = pageOf(route.page);
  if (page === null) return "";
  const first = viewsOn(page, on, gone)[0]?.id ?? null;
  if (route.view === null || route.view === first) return page.id === "home" ? "" : `#${page.id}`;
  return `#${page.id}/${route.view}`;
}
