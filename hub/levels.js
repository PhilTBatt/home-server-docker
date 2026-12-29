// @ts-check
import { drawDoors } from "./doors.js";
import { slideView, swapPage } from "./motion.js";
import { cardOn, hashOf, isTab, pageOf, pages, routeFrom, sectionsOn, settled, tabIds, tilesOn, viewsOn, wayTo } from "./sections.js";

/**
 * @typedef {import("./sections.js").Route} Route
 * @typedef {import("./sections.js").Flags} Flags
 * @typedef {"tab" | "down" | "up" | "view" | "still"} Move
 * @typedef {{ level: number, close: () => void, stays: boolean }} Over
 */

const slowBackMs = 600;

/**
 * @param {{ flags: () => Flags | null, shown: (route: Route, move: Move) => void, linked: (hash: string) => void, leave: (page: string, file: string, instead: boolean) => void, brief?: (page: string) => string, lifted?: () => readonly string[], drawn?: (page: string) => void, tiles: (tiles: import("./sections.js").Tile[]) => void }} deps
 */
export function createLevels(deps) {
  /** @type {Set<string>} */
  const gone = new Set();
  /** @type {Route} */
  let now = { page: "home", view: null };
  let level = 0;
  /** @type {Over[]} */
  const overs = [];
  /** @type {Over[]} */
  let returning = [];
  /** @type {(() => void)[]} */
  const steps = [];
  /** @type {ReturnType<typeof setTimeout> | null} */
  let goingBack = null;
  /** @type {Map<string, number>} */
  const scrolled = new Map();
  /** @type {Map<string, { text: string, look: boolean }>} */
  const lines = new Map();
  /** @type {Map<string, string>} */
  const labels = new Map();
  /** @type {Map<string, string>} */
  const tapped = new Map();
  let opened = false;
  let plain = false;
  /** @type {Map<number, Route>} */
  const under = new Map();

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

  const run = () => {
    while (goingBack === null && steps.length > 0) steps.shift()?.();
  };

  /** @param {() => void} step */
  const next = (step) => {
    steps.push(step);
    run();
  };

  const wentBack = () => {
    if (goingBack !== null) clearTimeout(goingBack);
    goingBack = null;
    run();
  };

  /** @param {number} by */
  const goBack = (by) => next(() => {
    goingBack = setTimeout(wentBack, slowBackMs);
    history.go(-by);
  });

  const belowNow = () => {
    const told = /** @type {{ below?: unknown } | null} */ (history.state)?.below;
    return typeof told === "string" ? told : undefined;
  };

  /**
   * @param {Route} route
   * @param {number} at
   */
  const put = (route, at) => {
    const below = at === level ? belowNow() : undefined;
    level = at;
    under.set(at, route);
    next(() => history.replaceState({ level: at, ...(below === undefined ? {} : { below }) }, "", addressOf(route)));
  };

  /**
   * @param {Route} route
   * @param {boolean} over
   */
  const push = (route, over) => {
    level += 1;
    under.set(level, route);
    const below = under.get(level - 1);
    const state = over ? { level, over } : { level, ...(below === undefined ? {} : { below: hashOf(below, deps.flags() ?? {}, gone) }) };
    next(() => history.pushState(state, "", addressOf(route)));
  };

  /**
   * @param {number} down
   * @returns {boolean}
   */
  const closeOvers = (down) => {
    let closed = false;
    for (let last = overs.at(-1); last !== undefined && last.level > down; last = overs.at(-1)) {
      overs.pop();
      closed = true;
      last.close();
    }
    return closed;
  };

  /**
   * @param {import("./sections.js").Page} page
   * @param {string | null} [shown]
   */
  const drawViews = (page, shown = now.view) => {
    const on = deps.flags();
    for (const action of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll(`#page-${page.id} .page-action`))) {
      const { view, card } = action.dataset;
      action.hidden = (view !== undefined && view !== shown) || (card !== undefined && (on === null || !cardOn(card, on, gone)));
    }
    if (page.views.length < 2) return;
    const views = on === null ? [] : viewsOn(page, on, gone);
    for (const view of page.views) byId(`view-${page.id}-${view.id}`).hidden = view.id !== shown;
    const box = byId(`segments-${page.id}`);
    box.hidden = views.length < 2;
    const drawn = [...box.children].map((one) => /** @type {HTMLElement} */ (one).dataset.view).join(" ");
    if (drawn !== views.map((view) => view.id).join(" ")) {
      box.replaceChildren(...views.map((view) => {
        const segment = document.createElement("button");
        segment.type = "button";
        segment.className = "segment";
        segment.dataset.view = view.id;
        segment.addEventListener("click", () => toView(view.id));
        return segment;
      }));
    }
    for (const one of /** @type {HTMLElement[]} */ ([...box.children])) {
      one.textContent = labels.get(`${page.id}/${one.dataset.view}`) ?? views.find((view) => view.id === one.dataset.view)?.name ?? "";
      one.setAttribute("aria-pressed", String(one.dataset.view === shown));
    }
  };

  const draw = () => {
    for (const page of pages) if (page.file === undefined) byId(`page-${page.id}`).hidden = page.id !== now.page;
    const page = pageOf(now.page);
    if (page !== null) drawViews(page);
    const tab = page?.tab ?? "home";
    for (const id of tabIds) {
      const button = byId(`tab-button-${id}`);
      if (id === tab) button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
    }
  };

  const doors = /** @type {HTMLElement[]} */ ([...document.querySelectorAll("[data-doors]")]);

  /** @param {import("./sections.js").Page} page */
  const lineOf = (page) => {
    const on = deps.flags();
    const views = on === null || page.views.length < 2 ? [] : viewsOn(page, on, gone).map((view) => view.name);
    const said = lines.get(page.id);
    return said !== undefined ? { ...said, live: true } : { text: views.length === 0 ? page.about : views.join(" \u00b7 "), look: false, live: false };
  };

  const drawTiles = () => {
    const on = deps.flags();
    const open = on === null ? [] : sectionsOn(on, gone);
    for (const box of doors) drawDoors(box, open.filter((page) => page.place === box.dataset.doors).sort((a, b) => Number(b.file !== undefined) - Number(a.file !== undefined)), { open: (page) => down({ page, view: null }), line: lineOf, brief: deps.brief ?? ((page) => page) });
    deps.tiles(on === null ? [] : tilesOn(on, gone, deps.lifted?.()));
  };

  /**
   * @param {string} inside
   * @param {string} opens
   * @returns {HTMLElement | null}
   */
  const tileOf = (inside, opens) => {
    const box = byId(`page-${inside}`);
    const tile = tapped.get(opens);
    return (tile === undefined ? null : /** @type {HTMLElement | null} */ (box.querySelector(`[data-tile="${tile}"]`))) ?? /** @type {HTMLElement | null} */ (box.querySelector(`[data-page="${opens}"]`));
  };

  /**
   * @param {Route} was
   */
  const slide = (was) => {
    const page = pageOf(now.page);
    const view = document.getElementById(`view-${now.page}-${now.view}`);
    if (page === null || view === null) return;
    const places = page.views.map((one) => one.id);
    const segment = (/** @type {string | null} */ id) => /** @type {HTMLElement | null} */ (byId(`segments-${page.id}`).querySelector(`[data-view="${id}"]`));
    slideView({ was: segment(was.view), now: segment(now.view), view, right: places.indexOf(now.view ?? "") > places.indexOf(was.view ?? "") });
  };

  /**
   * @param {Route} route
   * @param {Move} move
   */
  const show = (route, move) => {
    if (move !== "still") scrolled.set(now.page, window.scrollY);
    const was = now;
    const still = plain;
    plain = false;
    now = route;
    const swap = () => {
      draw();
      if (move !== "still") window.scrollTo(0, move === "up" ? (scrolled.get(route.page) ?? 0) : 0);
      deps.drawn?.(route.page);
    };
    if (!opened || still || move === "still" || move === "view" || was.page === route.page) swap();
    else if (move === "down") swapPage({ move, page: byId(`page-${route.page}`), tile: () => tileOf(was.page, route.page) }, swap);
    else swapPage({ move, page: byId(`page-${was.page}`), tile: () => tileOf(route.page, was.page) }, swap);
    if (opened && move === "view") slide(was);
    deps.shown(route, move);
  };

  /** @returns {Over[]} */
  const takeStaying = () => {
    const staying = overs.filter((one) => one.stays);
    overs.splice(0, overs.length, ...overs.filter((one) => !one.stays));
    return staying;
  };

  /** @param {Over[]} staying */
  const putStaying = (staying) => {
    for (const one of staying) {
      push(now, true);
      one.level = level;
      overs.push(one);
    }
  };

  /**
   * @param {string} id
   * @param {boolean} [carried]
   */
  const toTab = (id, carried = false) => {
    plain = carried;
    const route = settle({ page: id, view: null });
    const staying = takeStaying();
    closeOvers(0);
    if (level > 0) goBack(level);
    put(route, 0);
    show(route, "tab");
    putStaying(staying);
  };

  /** @returns {Over[]} */
  const leaveOvers = () => {
    const lowest = overs[0]?.level;
    if (lowest === undefined) return [];
    const staying = takeStaying();
    closeOvers(lowest - 1);
    goBack(level - lowest + 1);
    level = lowest - 1;
    return staying;
  };

  /**
   * @param {Route} route
   * @param {boolean} instead
   * @returns {boolean}
   */
  const leaves = (route, instead) => {
    const file = pageOf(route.page)?.file;
    if (file === undefined) return false;
    leaveOvers();
    next(() => deps.leave(route.page, file, instead));
    return true;
  };

  /**
   * @param {Route} asked
   * @param {string} [tile]
   */
  const down = (asked, tile) => {
    const route = settle(asked);
    if (isTab(route.page) && asked.view === null) return toTab(route.page);
    if (leaves(route, false)) return;
    if (tile === undefined) tapped.delete(route.page);
    else tapped.set(route.page, tile);
    const staying = leaveOvers();
    push(route, false);
    show(route, "down");
    putStaying(staying);
  };

  /** @param {string} id */
  const toView = (id) => {
    const route = settle({ page: now.page, view: id });
    if (route.view === now.view) return;
    const staying = leaveOvers();
    put(route, level);
    show(route, "view");
    putStaying(staying);
  };

  /** @param {boolean} [carried] */
  const up = (carried = false) => {
    plain = carried;
    returning = leaveOvers();
    if (level > 0) return next(() => history.back());
    toTab(pageOf(now.page)?.tab ?? "home", carried);
    putStaying(returning.splice(0));
  };

  /** @returns {boolean} */
  const refresh = () => {
    drawTiles();
    const route = settle(now);
    if (route.page === now.page && route.view === now.view) {
      drawViews(/** @type {import("./sections.js").Page} */ (pageOf(now.page)));
      return false;
    }
    if (route.page !== now.page) toTab(route.page);
    else {
      put(route, level);
      show(route, "still");
    }
    return true;
  };

  window.addEventListener("popstate", () => {
    if (goingBack !== null) return wentBack();
    const staying = returning.splice(0);
    const state = /** @type {{ level?: unknown, over?: unknown } | null} */ (history.state);
    const at = typeof state?.level === "number" ? state.level : null;
    if (at === null) deps.linked(location.hash);
    const route = settle(routeFrom(location.hash));
    if (at === null || pageOf(route.page)?.file !== undefined) {
      closeOvers(0);
      for (const one of staying) one.close();
    }
    if (leaves(route, true)) return;
    if (at === null) {
      put(route, level + 1);
      show(route, "tab");
      return;
    }
    if (at > level && state?.over === true) return goBack(1);
    const was = level;
    level = at;
    if (state?.over === true && !overs.some((one) => one.level === at)) {
      closeOvers(at);
      returning = staying;
      return next(() => history.back());
    }
    if (!closeOvers(at) || route.page !== now.page || route.view !== now.view) show(route, at < was ? "up" : "down");
    putStaying(staying);
  });

  return {
    down,
    leaveOvers: () => void leaveOvers(),
    tab: toTab,
    view: toView,
    up,
    refresh,
    redraw: drawTiles,
    /** @returns {Route} */
    below() {
      const page = pageOf(now.page);
      const told = belowNow();
      const known = level > 0 ? (under.get(level - 1) ?? (told === undefined ? undefined : routeFrom(told))) : undefined;
      return known ?? { page: (page === null ? undefined : wayTo(page).at(-1)) ?? "home", view: null };
    },
    covered: () => overs.some((one) => !one.stays),
    /**
     * @param {Route} route
     * @returns {number}
     */
    ready(route) {
      const page = pageOf(route.page);
      if (page === null) return 0;
      drawViews(page, settle(route).view);
      return scrolled.get(route.page) ?? 0;
    },
    start() {
      const asked = settle(routeFrom(location.hash));
      const page = pageOf(asked.page);
      const way = page === null || isTab(page.id) ? [] : wayTo(page);
      const route = page?.file === undefined ? asked : settle({ page: way.pop() ?? page.tab, view: null });
      const state = /** @type {{ level?: unknown, over?: unknown } | null} */ (history.state);
      const at = typeof state?.level === "number" ? state.level : 0;
      if (state?.over === true && at > 0) {
        goBack(1);
        level = at - 1;
      } else if (isTab(route.page)) put(route, 0);
      else if (at > 0) level = at;
      else {
        put({ page: way[0] ?? "home", view: null }, 0);
        for (const over of way.slice(1)) push(settle({ page: over, view: null }), false);
        push(route, false);
      }
      drawTiles();
      opened = false;
      show(route, "tab");
      opened = true;
      leaves(asked, at > 0);
    },
    /**
     * @param {() => void} close
     * @returns {() => void}
     */
    over(close) {
      push(now, true);
      const one = { level, close, stays: false };
      overs.push(one);
      return () => {
        if (!overs.includes(one)) return;
        closeOvers(one.level);
        overs.pop();
        goBack(level - one.level + 1);
        level = one.level - 1;
      };
    },
    /**
     * @param {() => void} close
     * @returns {() => void}
     */
    beside(close) {
      const lowest = overs[0]?.level ?? level + 1;
      push(now, true);
      for (const one of overs) one.level += 1;
      const one = { level: lowest, close, stays: true };
      overs.unshift(one);
      return () => {
        const at = overs.indexOf(one);
        if (at === -1) return;
        overs.splice(at, 1);
        for (const above of overs.slice(at)) above.level -= 1;
        goBack(1);
        level -= 1;
      };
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
    /**
     * @param {string} page
     * @returns {{ text: string, look: boolean } | null}
     */
    said: (page) => lines.get(page) ?? null,
    /**
     * @param {string} page
     * @param {string | null} text
     * @param {boolean} [look]
     */
    says(page, text, look = false) {
      if (text === null) lines.delete(page);
      else lines.set(page, { text, look });
      drawTiles();
    },
    /**
     * @param {string} where
     * @param {string | null} text
     */
    label(where, text) {
      if (text === null) labels.delete(where);
      else labels.set(where, text);
      const page = pageOf(now.page);
      if (page !== null) drawViews(page);
    },
    /** @param {string} card */
    isGone: (card) => gone.has(card),
    /** @returns {ReadonlySet<string>} */
    allGone: () => gone,
    now: () => now,
  };
}
