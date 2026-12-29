// @ts-check
import { drawPictures } from "./app-picture.js";
import { moves } from "./motion.js";
import { picTile, sayOn } from "./pic-tile.js";
import { awayOn, briefs, colours, firstBit, pagesIn, pictures, toneOf } from "./place-map.js";
import { pageOf, tabIds, viewsOn } from "./sections.js";

/**
 * @typedef {import("./sections.js").TabId} TabId
 * @typedef {import("./sections.js").Route} Route
 * @typedef {import("./app-leads.js").Leads} Leads
 * @typedef {{ flags: () => import("./sections.js").Flags | null, gone: () => ReadonlySet<string>, said: (page: string) => { text: string, look: boolean } | null, go: (route: Route) => void, open: (sheet: HTMLDialogElement, from: HTMLElement) => void, now: () => Route }} Deps
 */

/** @param {string} id @returns {HTMLElement} */
const byId = (id) => /** @type {HTMLElement} */ (document.getElementById(id));

/**
 * @param {string} tag
 * @param {string} name
 * @param {string} [text]
 * @returns {HTMLElement}
 */
function made(tag, name, text = "") {
  const element = document.createElement(tag);
  element.className = name;
  element.textContent = text;
  if (tag === "button") /** @type {HTMLButtonElement} */ (element).type = "button";
  return element;
}

/**
 * @param {string} page
 * @param {Leads} leads
 * @param {{ text: string, look: boolean } | null} [said]
 * @returns {{ says: string, bad: boolean }}
 */
export function briefOf(page, leads, said = null) {
  const lead = leads.leads.get(page);
  if (page === "home") {
    const head = leads.heads.get(leads.opens);
    if (head !== undefined) return { says: /^\d/.test(head.big) ? `${head.kick} ${head.big}` : head.big, bad: false };
  }
  const next = page === "day" || page === "calendar" ? leads.heads.get("next") : undefined;
  if (next !== undefined && next.name !== "") return { says: `${next.kick.replace(",", "")}`, bad: false };
  if (said !== null && lead?.bad !== true) return { says: firstBit(said.text), bad: said.look };
  if (lead !== undefined && lead.says !== "") return { says: firstBit(lead.says), bad: lead.bad };
  return { says: briefs[page] ?? "", bad: false };
}

/** @param {number} count @param {boolean} [asked] */
export const countWords = (count, asked = true) => (!asked ? "Inbox" : count === 0 ? "Inbox, nothing needs you" : `Inbox, ${count} for you`);

/**
 * @param {Deps} deps
 * @param {() => Leads} leads
 */
export function createPlaces(deps, leads) {
  const nav = byId("places");
  const row = /** @type {HTMLElement} */ (nav.querySelector(".places-row"));
  const tabs = tabIds.map((id) => byId(`tab-button-${id}`));
  const sheet = /** @type {HTMLDialogElement} */ (byId("menu-sheet"));
  const all = byId("menu-places");
  const inside = byId("menu-inside");
  const count = byId("bar-count");
  for (const tab of tabs) tab.style.setProperty("--tone", colours[/** @type {TabId} */ (tab.dataset.tab)]);

  const edges = () => {
    nav.classList.toggle("more-left", row.scrollLeft > 6);
    nav.classList.toggle("more-right", row.scrollWidth - row.clientWidth - row.scrollLeft > 6);
  };
  const middle = (/** @type {HTMLElement} */ tab) => tab.offsetLeft + tab.offsetWidth / 2 - row.clientWidth / 2;
  row.addEventListener("scroll", edges, { passive: true });
  if (typeof ResizeObserver === "function") new ResizeObserver(edges).observe(row);

  /** @type {{ id: number, x: number, from: number, on: boolean } | null} */
  let held = null;
  row.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "mouse" && event.button === 0) held = { id: event.pointerId, x: event.clientX, from: row.scrollLeft, on: false };
  });
  row.addEventListener("pointermove", (event) => {
    if (held === null || held.id !== event.pointerId) return;
    if (event.buttons === 0) return void (held = null);
    if (!held.on && Math.abs(event.clientX - held.x) < 6) return;
    if (!held.on) row.setPointerCapture(event.pointerId);
    held.on = true;
    row.scrollLeft = held.from - (event.clientX - held.x);
  });
  row.addEventListener("click", (event) => {
    if (held?.on === true) event.stopPropagation();
    held = null;
  }, true);

  /** @param {string} id @returns {string} */
  const artOf = (id) => (id === "more" && leads().leads.get("more")?.bad === true ? "serverbad" : (pictures[id] ?? "folder"));

  const cells = tabIds.map((id) => {
    const name = pageOf(id)?.name ?? id;
    const cell = made("div", "menu-cell");
    const tile = picTile({ page: id, name, art: pictures[id], tone: colours[id], press: () => deps.go({ page: id, view: null }) });
    const more = made("button", "menu-more");
    more.setAttribute("aria-label", `Pages in ${name}`);
    more.addEventListener("click", () => into(id));
    cell.style.setProperty("--tone", colours[id]);
    cell.append(tile, more);
    return { id, cell, tile, more };
  });
  all.replaceChildren(...cells.map((one) => one.cell));

  /** @param {TabId} id */
  function choices(id) {
    const on = deps.flags() ?? {};
    const page = pageOf(id);
    const views = page === null ? [] : viewsOn(page, on, deps.gone());
    return { views: views.length < 2 ? [] : views, pages: pagesIn(id, on, deps.gone()) };
  }

  /** @param {TabId} id */
  function into(id) {
    const { views, pages: under } = choices(id);
    byId("menu-title").textContent = pageOf(id)?.name ?? "";
    inside.style.setProperty("--tone", colours[id]);
    byId("menu-views").replaceChildren(...views.map((view) => {
      const chip = made("button", "menu-chip", view.name);
      chip.addEventListener("click", () => deps.go({ page: id, view: view.id }));
      return chip;
    }));
    byId("menu-pages").replaceChildren(...under.map((page) => picTile({ page: page.id, name: page.name, art: artOf(page.id), tone: toneOf(page.id), line: briefOf(page.id, leads(), deps.said(page.id)).says, press: () => deps.go({ page: page.id, view: null }) })));
    all.hidden = true;
    inside.hidden = false;
    byId("menu-back").focus();
    drawPictures(inside);
  }

  function out() {
    const was = cells.find((one) => one.tile.textContent?.startsWith(byId("menu-title").textContent ?? " ") === true);
    byId("menu-title").textContent = "Menu";
    all.hidden = false;
    inside.hidden = true;
    was?.more.focus();
  }
  byId("menu-back").addEventListener("click", out);

  function drawMenu() {
    const at = pageOf(deps.now().page)?.tab ?? "home";
    for (const { id, tile, more } of cells) {
      const { says, bad } = briefOf(id, leads(), deps.said(id));
      sayOn(tile, says, bad);
      const canvas = /** @type {HTMLCanvasElement} */ (tile.querySelector("canvas"));
      canvas.dataset.art = artOf(id);
      tile.classList.toggle("is-picked", id === at);
      const { views, pages: under } = choices(id);
      more.hidden = views.length + under.length === 0;
    }
  }

  /** @type {Map<string, HTMLElement>} */
  const awayTiles = new Map();
  function drawAways() {
    const on = deps.flags();
    if (on === null) return;
    const at = deps.now();
    for (const box of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll(".pic-tiles[data-doors]"))) {
      const id = /** @type {TabId} */ (box.dataset.doors);
      const away = awayOn(id, on, deps.gone());
      const had = awayTiles.get(id);
      if (away === null || (away.route.page === id && at.page === id && at.view === away.route.view)) {
        had?.remove();
        if (box.childElementCount === 0) box.hidden = true;
        continue;
      }
      const tile = had ?? picTile({ page: away.route.page, name: away.name, art: away.art, tone: colours[id], away: toneOf(away.route.page), press: () => deps.go(away.route) });
      awayTiles.set(id, tile);
      if (away.route.view === "inbox") sayOn(tile, leads().needs.length === 0 ? away.brief : `${leads().needs.length} for you`);
      else sayOn(tile, leads().leads.has(away.route.page) ? briefOf(away.route.page, leads()).says : away.brief);
      if (box.lastElementChild !== tile) box.append(tile);
      box.hidden = false;
    }
  }

  const drawCount = () => {
    const { needs, asked } = leads();
    const text = String(needs.length);
    count.hidden = needs.length === 0;
    if (count.textContent !== text) count.textContent = text;
    count.classList.toggle("is-bad", needs.some((one) => one.bad));
    byId("bar-inbox").setAttribute("aria-label", countWords(needs.length, asked));
  };

  return {
    /** @param {boolean} [still] */
    shown(still = false) {
      const { page, view } = deps.now();
      const tab = pageOf(page)?.tab ?? "home";
      document.documentElement.style.setProperty("--tone", colours[tab]);
      const at = tabs[tabIds.indexOf(tab)];
      row.scrollTo?.({ left: middle(at), behavior: still || !moves() ? "auto" : "smooth" });
      edges();
      const mark = (/** @type {string} */ id, /** @type {boolean} */ on) => (on ? byId(id).setAttribute("aria-current", "page") : byId(id).removeAttribute("aria-current"));
      mark("bar-home", page === "home");
      mark("bar-inbox", page === "jarvis" && view === "inbox");
      drawAways();
    },
    drew() {
      drawAways();
      drawCount();
      if (sheet.open) {
        drawMenu();
        drawPictures(sheet);
      } else {
        const here = document.getElementById(`page-${deps.now().page}`);
        if (here !== null) drawPictures(here);
      }
    },
    /** @param {HTMLElement} from */
    menu(from) {
      if (sheet.open) return sheet.close();
      out();
      drawMenu();
      deps.open(sheet, from);
      drawPictures(sheet);
    },
    /**
     * @param {number} from
     * @param {number} to
     * @param {number} share
     */
    between(from, to, share) {
      tabs.forEach((tab, i) => tab.style.setProperty("--fill", String(i === from ? 1 - share : i === to ? share : 0)));
      if (tabs[to] === undefined) return;
      row.scrollLeft = middle(tabs[from]) + (middle(tabs[to]) - middle(tabs[from])) * share;
    },
    rested() {
      for (const tab of tabs) tab.style.removeProperty("--fill");
    },
  };
}
