// @ts-check
import { hashOf, isTab, pageOf, pages, routeFrom, sectionsOn, settled, tabIds } from "./sections.js";

/**
 * @typedef {import("./sections.js").Route} Route
 * @typedef {import("./sections.js").Flags} Flags
 * @typedef {"tab" | "down" | "up" | "still"} Move
 */

const slowBackMs = 600;

/**
 * @param {{ flags: () => Flags | null, shown: (route: Route, move: Move) => void, linked: (hash: string) => void }} deps
 */
export function createLevels(deps) {
  /** @type {Set<string>} */
  const gone = new Set();
  /** @type {Route} */
  let now = { page: "home", view: null };
  let level = 0;
  /** @type {{ tab: Route, then: Route | null, timer: ReturnType<typeof setTimeout> } | null} */
  let leaving = null;
  /** @type {Map<string, number>} */
  const scrolled = new Map();

  /**
   * @param {string} id
   * @returns {HTMLElement}
   */
  const byId = (id) => {
    const found = document.getElementById(id);
    if (found === null) throw new Error(`No element with id "${id}"`);
    return found;
  };

  /**
   * @param {Route} route
   * @returns {Route}
   */
  const settle = (route) => {
    const on = deps.flags();
    return on === null ? route : settled(route, on, gone);
  };

  /**
   * @param {Route} route
   * @returns {string}
   */
  const addressOf = (route) => `${location.pathname}${location.search}${hashOf(route, deps.flags() ?? {}, gone)}`;

  const draw = () => {
    for (const page of pages) byId(`page-${page.id}`).hidden = page.id !== now.page;
    const tab = pageOf(now.page)?.tab ?? "home";
    for (const id of tabIds) {
      const button = byId(`tab-button-${id}`);
      if (id === tab) button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
    }
  };

  const drawTiles = () => {
    const on = deps.flags();
    byId("section-tiles").replaceChildren(...(on === null ? [] : sectionsOn(on, gone)).map((page) => {
      const tile = document.createElement("button");
      tile.type = "button";
      tile.className = "section-tile";
      tile.dataset.page = page.id;
      tile.textContent = page.name;
      tile.addEventListener("click", () => down({ page: page.id, view: null }));
      return tile;
    }));
  };

  /**
   * @param {Route} route
   * @param {Move} move
   */
  const show = (route, move) => {
    if (move !== "still") scrolled.set(now.page, window.scrollY);
    now = route;
    draw();
    if (move !== "still") window.scrollTo(0, move === "up" ? (scrolled.get(route.page) ?? 0) : 0);
    deps.shown(route, move);
  };

  /**
   * @param {Route} route
   * @param {number} at
   */
  const put = (route, at) => {
    level = at;
    history.replaceState({ level }, "", addressOf(route));
  };

  const left = () => {
    if (leaving === null) return;
    const { tab, then, timer } = leaving;
    clearTimeout(timer);
    leaving = null;
    put(tab, 0);
    if (then === null) return;
    level = 1;
    history.pushState({ level }, "", addressOf(then));
  };

  /** @param {string} id */
  const toTab = (id) => {
    const route = settle({ page: id, view: null });
    if (leaving !== null) {
      leaving.tab = route;
      leaving.then = null;
    } else if (level > 0) {
      leaving = { tab: route, then: null, timer: setTimeout(left, slowBackMs) };
      history.go(-level);
    } else put(route, 0);
    show(route, "tab");
  };

  /** @param {Route} asked */
  const down = (asked) => {
    const route = settle(asked);
    if (isTab(route.page)) return toTab(route.page);
    if (leaving !== null) leaving.then = route;
    else {
      level += 1;
      history.pushState({ level }, "", addressOf(route));
    }
    show(route, "down");
  };

  const up = () => {
    if (level > 0 && leaving === null) history.back();
    else toTab(pageOf(now.page)?.tab ?? "home");
  };

  const refresh = () => {
    drawTiles();
    const route = settle(now);
    if (route.page === now.page && route.view === now.view) return;
    if (route.page !== now.page) return toTab(route.page);
    if (leaving === null) put(route, level);
    show(route, "still");
  };

  window.addEventListener("popstate", () => {
    if (leaving !== null) return left();
    const state = /** @type {{ level?: unknown } | null} */ (history.state);
    if (typeof state?.level !== "number") deps.linked(location.hash);
    const route = settle(routeFrom(location.hash));
    if (typeof state?.level !== "number") {
      put(route, level + 1);
      show(route, "tab");
      return;
    }
    const was = level;
    level = state.level;
    show(route, level < was ? "up" : "down");
  });

  return {
    down,
    tab: toTab,
    up,
    refresh,
    start() {
      const route = settle(routeFrom(location.hash));
      const state = /** @type {{ level?: unknown } | null} */ (history.state);
      if (isTab(route.page)) put(route, 0);
      else if (typeof state?.level === "number" && state.level > 0) level = state.level;
      else {
        put({ page: pageOf(route.page)?.tab ?? "home", view: null }, 0);
        level = 1;
        history.pushState({ level }, "", addressOf(route));
      }
      drawTiles();
      show(route, "tab");
    },
    /**
     * @param {string} card
     * @param {boolean} isGone
     */
    gone(card, isGone) {
      if (gone.has(card) === isGone) return;
      if (isGone) gone.add(card);
      else gone.delete(card);
      refresh();
    },
    /** @param {string} card */
    isGone: (card) => gone.has(card),
    now: () => now,
  };
}
