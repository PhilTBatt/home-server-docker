// @ts-check

export const setPlaces = {
  visual: { left: 490, top: 62 },
  data: { left: 950, top: 256 },
  network: { left: 900, top: 500 },
  projects: { left: 80, top: 500 },
  plans: { left: 30, top: 256 },
};
export const setCardWidth = 300;
export const setCardHeight = 168;
export const jarvisCentre = { x: 640, y: 375 };
export const spokeGap = 130;
export const stillKickers = ["Next", "Then", "After that"];
export const stillEveryMs = 60_000;
export const showHint = "Say next, back, pause, stay on this one, carry on or stop";
export const chooserHint = "Say a set\u2019s words, with a gap if you like";

/**
 * @typedef {{ id: string, title: string, private: boolean }} SetPage
 * @typedef {{ id: string, name: string, say: string[], pages: SetPage[], skipped: number }} SetEntry
 * @typedef {{ kind: "sets", sets: SetEntry[], guest: boolean, gapSeconds: number }} SetsPage
 * @typedef {{ id: string, name: string, tone: string, count: string, list: string, say: string, left: number, top: number, empty: boolean, dots: { id: string, private: boolean }[] }} SetCardView
 * @typedef {{ x1: number, y1: number, x2: number, y2: number, tone: string }} SpokeView
 * @typedef {{ cards: SetCardView[], spokes: SpokeView[], summary: string, hint: string }} SetChooserView
 * @typedef {{ id: string, title: string }} ShowPage
 * @typedef {{ id: string, title: string, position?: number }} UpNextPage
 * @typedef {{ name: string, sets: string[], page: ShowPage, position: number, count: number, upNext: UpNextPage[], gapSeconds: number, order: "in order" | "shuffled", held: "paused" | "stay" | null, leftSeconds: number | null, minutesLeft: number, by: "words" | "jarvis" | "claude" }} ShowState
 * @typedef {{ id: string, kicker: string, title: string, line: string }} StillView
 * @typedef {{ heading: string, place: string, live: string, headline: string, stills: StillView[], hint: string, held: boolean }} SetShowView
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
 * @param {number} most
 * @returns {value is string}
 */
function isText(value, most) {
  return typeof value === "string" && value.length > 0 && value.length <= most;
}

/**
 * @param {unknown} value
 * @returns {value is ShowPage}
 */
function isShowPage(value) {
  return isObject(value) && typeof value.id === "string" && /^[a-z]{1,20}$/.test(value.id) && isText(value.title, 60);
}

/**
 * @param {unknown} value
 * @returns {value is SetsPage}
 */
export function isSetsPage(value) {
  return (
    isObject(value) &&
    value.kind === "sets" &&
    typeof value.guest === "boolean" &&
    typeof value.gapSeconds === "number" &&
    Array.isArray(value.sets) &&
    value.sets.length <= 5 &&
    value.sets.every((set) => isObject(set) && typeof set.id === "string" && Object.prototype.hasOwnProperty.call(setPlaces, set.id) && isText(set.name, 30) && Array.isArray(set.say) && set.say.length <= 4 && set.say.every((words) => isText(words, 60)) && typeof set.skipped === "number" && Array.isArray(set.pages) && set.pages.length <= 12 && set.pages.every((page) => isShowPage(page) && typeof (/** @type {Record<string, unknown>} */ (page).private) === "boolean"))
  );
}

/**
 * @param {unknown} value
 * @returns {value is ShowState}
 */
export function isShowState(value) {
  return (
    isObject(value) &&
    isText(value.name, 80) &&
    Array.isArray(value.sets) &&
    value.sets.every((id) => typeof id === "string" && Object.prototype.hasOwnProperty.call(setPlaces, id)) &&
    isShowPage(value.page) &&
    typeof value.position === "number" &&
    typeof value.count === "number" &&
    Array.isArray(value.upNext) &&
    value.upNext.length <= 3 &&
    value.upNext.every((page) => isShowPage(page) && (/** @type {Record<string, unknown>} */ (page).position === undefined || (typeof (/** @type {Record<string, unknown>} */ (page).position) === "number" && Number.isInteger((/** @type {Record<string, unknown>} */ (page).position))))) &&
    typeof value.gapSeconds === "number" &&
    (value.held === null || value.held === "paused" || value.held === "stay") &&
    (value.leftSeconds === null || typeof value.leftSeconds === "number") &&
    typeof value.minutesLeft === "number"
  );
}

/**
 * @param {unknown} view
 * @returns {ShowState | null}
 */
export function showOf(view) {
  return isObject(view) && isShowState(view.show) ? view.show : null;
}

/**
 * @param {string} say
 * @returns {string}
 */
function quoted(say) {
  return `“${say.charAt(0).toUpperCase()}${say.slice(1)}”`;
}

/**
 * @param {SetsPage} page
 * @returns {SetChooserView}
 */
export function setChooserView(page) {
  const cards = page.sets.map((set) => {
    const place = setPlaces[/** @type {keyof typeof setPlaces} */ (set.id)];
    const empty = set.pages.length === 0;
    return {
      id: set.id,
      name: set.name,
      tone: set.id,
      count: empty ? "Nothing to show now" : set.pages.length === 1 ? "1 page" : `${set.pages.length} pages`,
      list: empty ? (page.guest ? "Its pages are private while guests are here, or switched off" : "Its pages are switched off or not built yet") : set.pages.map((one) => one.title).join(" · "),
      say: set.say.length === 0 ? "" : quoted(set.say[0]),
      left: place.left,
      top: place.top,
      empty,
      dots: set.pages.map((one) => ({ id: one.id, private: one.private })),
    };
  });
  const spokes = cards.map((card) => {
    const x2 = card.left + setCardWidth / 2;
    const y2 = card.top + setCardHeight / 2;
    const length = Math.hypot(x2 - jarvisCentre.x, y2 - jarvisCentre.y);
    return { x1: Math.round(jarvisCentre.x + ((x2 - jarvisCentre.x) / length) * spokeGap), y1: Math.round(jarvisCentre.y + ((y2 - jarvisCentre.y) / length) * spokeGap), x2, y2, tone: card.tone };
  });
  const pageCount = new Set(page.sets.flatMap((set) => set.pages.map((one) => one.id))).size;
  return { cards, spokes, summary: `${cards.length} sets · ${pageCount} ${pageCount === 1 ? "page" : "pages"}${page.guest ? " · guest mode: private pages left out" : ""}`, hint: chooserHint };
}

/**
 * @param {ShowState} show
 * @param {number} sinceMs
 * @returns {string}
 */
export function placeOf(show, sinceMs) {
  if (show.held === "paused") return "Paused";
  if (show.held === "stay") return "Staying on this one";
  if (show.leftSeconds === null) return "";
  const left = Math.max(0, Math.ceil(show.leftSeconds - sinceMs / 1000));
  const when = left >= 120 ? `${Math.ceil(left / 60)} min` : `${left} s`;
  return show.position >= show.count ? `Ends in ${when}` : `Next in ${when}`;
}

/**
 * @param {ShowState} show
 * @param {number} sinceMs
 * @returns {number}
 */
export function leftShare(show, sinceMs) {
  if (show.leftSeconds === null || show.gapSeconds <= 0) return 1;
  return Math.min(1, Math.max(0, (show.leftSeconds * 1000 - sinceMs) / (show.gapSeconds * 1000)));
}

/**
 * @param {ShowState} show
 * @param {{ items: { key: string, value: string, note: string }[] } | null} picture
 * @returns {SetShowView}
 */
export function setShowView(show, picture) {
  const heading = show.sets.length === 0 ? show.name : `${show.name} ${show.sets.length === 1 ? "set" : "sets"}`;
  const stills = show.upNext.map((page, i) => {
    const item = picture?.items.find((one) => one.key === page.id);
    const line = item === undefined ? `Page ${page.position ?? show.position + i + 1} of ${show.count}` : [item.value, item.note].filter((one) => one !== "").join(" · ");
    return { id: page.id, kicker: stillKickers[i] ?? "Later", title: page.title, line };
  });
  const card = picture?.items.find((one) => one.key === show.page.id);
  const facts = card === undefined ? "" : [card.value, card.note].filter((one) => one !== "").join(" · ");
  return { heading, place: `${show.position} of ${show.count}`, live: `${show.page.title} · live`, headline: facts === "" ? show.page.title : `${show.page.title}: ${facts}`, stills, hint: showHint, held: show.held !== null };
}

/**
 * @param {ShowState} show
 * @param {number} now
 * @returns {string}
 */
export function stillsKey(show, now) {
  return `${show.name}|${show.position}|${show.count}|${show.upNext.map((page) => page.id).join(",")}|${Math.floor(now / stillEveryMs)}`;
}
