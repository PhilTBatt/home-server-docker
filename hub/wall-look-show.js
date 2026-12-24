// @ts-check
import { lookTall, lookWide, lookColours } from "./wall-look-pen.js";
import { createStage } from "./wall-look-stage.js";
import { createLookFeed } from "./wall-look-feed.js";
import { barTabs, captionNow, homeTabNow, keepStep, keptStep, lookScale, spotTargets, tabBeside, tabOf } from "./wall-look.js";

/** @typedef {import("./wall-look-pen.js").Look} Look */
/** @typedef {import("./wall-look-pen.js").LookPage} LookPage */
/** @typedef {import("./wall-look-pen.js").LookTab} LookTab */
/** @typedef {import("./wall-look-pen.js").LookBody} LookBody */
/** @typedef {import("./wall-look.js").LookNote} LookNote */
/** @typedef {import("./wall-look.js").LookTarget} LookTarget */
/** @typedef {import("./wall-look.js").Moment} Moment */
/** @typedef {{ moment: Moment, open: { id: string, tab: string | null, key: string } | null, homeTab: { tab: string, at: number } | null, said: { text: string, ageMs: number, colour: string } | null, clock: string, still: boolean, reduced: boolean, dim: boolean, awake: boolean, guest: boolean, local: LookPage | null, turn: { yaw: number, pitch: number, zoom: number } | null, spin: number }} LookNow */
/**
 * @typedef {{
 *   box: HTMLElement, canvas: HTMLCanvasElement, holder: HTMLElement,
 *   views: () => Promise<typeof import("./src/wall-look-view.tsx")>,
 *   pages: Record<string, () => Promise<{ look: Look }>>,
 *   ask: (address: string) => Promise<{ status: number, body: unknown }>,
 *   storage: Pick<Storage, "getItem" | "setItem" | "removeItem">,
 *   now: () => number, frame: (run: () => void) => number, cancel: (id: number) => void,
 *   makeCanvas: (wide: number, tall: number) => HTMLCanvasElement, visible: () => boolean,
 *   picked: (page: string, tab: string) => void, again: () => void, fonts?: () => Promise<unknown>,
 * }} ShowParts
 */

export const stopsShort = ["ringing", "leave", "talk"];

/** @param {string} id @param {string} title @param {string} under @param {Partial<LookBody>} body @returns {LookPage} */
function plainPage(id, title, under, body) {
  return { kind: "look", id, title, under, bar: "tabs", at: "", opens: id, guest: false, tabs: [{ id, name: title, body: { kick: "", big: "", sub: "", rows: [], state: "waiting", tone: "jarvis", draw: null, ...body } }] };
}

/** @param {string} id @param {boolean} failed @returns {LookPage} */
export function waitingPage(id, failed) {
  return failed ? plainPage(id, "Home Hub", "", { kick: "No answer", big: "From the hub", sub: "I’ll keep trying.", state: "failed", tone: "stone" }) : plainPage(id, "Home Hub", "", { kick: "Just opening", big: "One moment" });
}

/** @param {ShowParts} parts */
export function createLookShow(parts) {
  const context = parts.canvas.getContext("2d", { alpha: false });
  const stage = context === null ? null : createStage(/** @type {CanvasRenderingContext2D} */ (context), { now: parts.now, ask: parts.frame, cancel: parts.cancel, makeCanvas: parts.makeCanvas, visible: () => shown && parts.visible(), stepped: (step) => keepStep(parts.storage, step, parts.now()), failed: () => parts.again() }, keptStep(parts.storage, parts.now()));
  const feed = createLookFeed(parts.ask, parts.now, parts.again);
  let shown = false;
  let fontsAsked = false;
  /** @type {typeof import("./src/wall-look-view.tsx") | null} */
  let views = null;
  let viewsAskedAt = -Infinity;
  /** @type {Map<string, Look | null>} */
  const drawings = new Map();
  /** @type {Map<string, number>} */
  const drawingsAsked = new Map();
  /** @type {{ key: string, tab: string, at: number } | null} */
  let mine = null;
  /** @type {{ tab: string, at: number } | null} */
  let myHome = null;
  let open = { key: "", more: false, flip: false, pick: /** @type {string | null} */ (null), tab: "", hubTab: /** @type {string | null} */ (null) };
  /** @type {{ page: LookPage, tab: LookTab, key: string } | null} */
  let up = null;
  /** @type {LookNow | null} */
  let last = null;

  const wakeViews = () => {
    const at = parts.now();
    if (views !== null || at - viewsAskedAt < 5_000) return;
    viewsAskedAt = at;
    void parts.views().then((got) => {
      views = got;
      parts.again();
    }, () => undefined);
  };

  /** @param {string} id @returns {Look | null} */
  const drawingOf = (id) => {
    const had = drawings.get(id);
    if (had !== undefined) return had;
    const at = parts.now();
    const load = parts.pages[id];
    if (load === undefined) return null;
    if (at - (drawingsAsked.get(id) ?? -Infinity) >= 5_000) {
      drawingsAsked.set(id, at);
      void load().then((got) => {
        drawings.set(id, got.look);
        parts.again();
      }, () => undefined);
    }
    return null;
  };

  /** @param {LookNow} at @returns {{ page: LookPage, picked: string | null, key: string, notes: LookNote[] } | null} */
  const chosen = (at) => {
    const home = feed.home();
    const notes = home?.notes ?? [];
    if (at.moment === "ringing" || at.moment === "talk") return at.local === null ? null : { page: at.local, picked: at.local.opens, key: at.local.id, notes: [] };
    if (at.moment === "page" && at.open !== null) {
      const got = feed.page(at.open.id);
      const key = at.open.key;
      const picked = mine !== null && mine.key === key ? mine.tab : at.open.tab;
      return { page: got.page ?? waitingPage(at.open.id, got.failed), picked, key: at.open.id, notes };
    }
    if (at.moment === "leave" && home?.leave) return { page: home.leave, picked: mine?.key === "leave" ? mine.tab : null, key: "leave", notes: [] };
    if (at.moment === "morning" && home?.morning) return { page: home.morning, picked: mine?.key === "morning" ? mine.tab : null, key: "morning", notes };
    if (at.moment === "night" && home?.night) return { page: home.night, picked: null, key: "night", notes: [] };
    if (at.local !== null) return { page: at.local, picked: null, key: "home", notes };
    if (home === null) return { page: waitingPage("home", feed.homeAsked()), picked: null, key: "home", notes: [] };
    return { page: home.home, picked: homeTabNow(myHome, at.homeTab, parts.now()), key: "home", notes };
  };

  /** @param {string} id */
  const pickTab = (id) => {
    if (up === null || last === null) return;
    const at = parts.now();
    if (up.key === "home") myHome = { tab: id, at };
    else mine = { key: last.moment === "page" && last.open !== null ? last.open.key : up.key, tab: id, at };
    if (up.key === "home" || last.moment === "page") parts.picked(up.key === "home" ? "home" : up.page.id, id);
    parts.again();
  };

  const tellMore = () => {
    if (up?.tab.body?.flip !== undefined) open.flip = !open.flip;
    else open.more = !open.more;
    parts.again();
  };

  /** @param {boolean} on */
  const setShown = (on) => {
    if (shown === on) return;
    shown = on;
    parts.box.hidden = !on;
    if (on) stage?.again();
  };

  return {
    feed,
    stage,
    /** @param {LookNow | null} at */
    update(at) {
      last = at;
      if (at === null || at.moment === "locked") {
        if (at !== null) feed.forget();
        if (shown || up !== null) {
          stage?.blank();
          views?.clearFrame(parts.holder);
        }
        up = null;
        mine = null;
        myHome = null;
        setShown(false);
        return;
      }
      feed.follow({ id: at.moment === "page" ? (at.open?.id ?? null) : null, tab: at.moment === "page" && at.open !== null ? (mine !== null && mine.key === at.open.key ? mine.tab : at.open.tab) : null, home: true });
      wakeViews();
      if (!fontsAsked) {
        fontsAsked = true;
        void parts.fonts?.().then(() => stage?.again(), () => undefined);
      }
      if (at.moment === "page" && at.open !== null && open.hubTab !== at.open.tab) {
        open.hubTab = at.open.tab;
        if (mine !== null && mine.key === at.open.key && mine.tab !== at.open.tab && parts.now() - mine.at > 1_500) mine = null;
      }
      const now = chosen(at);
      if (now === null) {
        setShown(false);
        return;
      }
      const tab = tabOf(now.page, now.picked);
      if (tab === null) {
        setShown(false);
        return;
      }
      const ready = tab.body !== null || up === null || up.key !== now.key;
      const face = ready ? tab : (now.page.tabs.find((one) => one.id === up?.tab.id && one.body !== null) ?? tab);
      const body = face.body ?? waitingPage(now.page.id, false).tabs[0].body;
      if (body === null) return;
      if (open.key !== now.key || open.tab !== face.id) open = { ...open, key: now.key, tab: face.id, more: false, flip: false, pick: null };
      if (body.flip === undefined && open.flip) open.flip = false;
      up = { page: now.page, tab: face, key: now.key };
      setShown(true);
      const look = drawingOf(now.key === "home" || now.key === now.page.id ? now.page.id : now.key);
      stage?.feel({ still: at.still, dim: at.dim, awake: at.awake, spin: at.spin, turn: at.turn });
      stage?.show({ key: now.key, page: now.page, tab: face.id, body, look, flip: open.flip, pick: open.pick });
      if (views === null) return;
      const quiet = at.still || (stage?.step() ?? 0) >= 3;
      const picked = open.pick === null ? null : (body.draw?.picks?.[open.pick] ?? null);
      views.drawFrame(parts.holder, {
        page: now.page,
        tab: ready ? tab : { ...tab, body: face.body },
        body,
        clock: at.clock,
        more: open.more,
        flip: open.flip,
        notes: now.notes.filter((note) => !(now.key === "home" && note.tab === face.id)).slice(0, 2),
        caption: at.said === null ? null : { text: captionNow(at.said.text, at.said.ageMs), colour: at.said.colour },
        moves: !quiet,
        dim: at.dim,
        bare: at.moment === "ringing" || at.moment === "talk" || now.page.tabs.length < 2,
        wordsKey: `${now.key}/${face.id}/${open.flip}/${open.pick ?? ""}`,
        picked,
      }, { tab: pickTab, more: tellMore });
    },
    /** @returns {LookTarget[]} */
    targets() {
      if (!shown || up === null) return [];
      /** @type {LookTarget[]} */
      const list = [...spotTargets(stage?.spots() ?? [])];
      for (const element of parts.holder.querySelectorAll("[data-lk]")) {
        if (!(element instanceof HTMLElement)) continue;
        const key = element.dataset.lk ?? "";
        let left = 0, top = 0;
        for (let one = /** @type {HTMLElement | null} */ (element); one !== null && !one.classList.contains("lk"); one = /** @type {HTMLElement | null} */ (one.offsetParent)) {
          left += one.offsetLeft;
          top += one.offsetTop;
        }
        list.push({ kind: key === "more" ? "more" : "tab", key: key === "more" ? "more" : key.slice(4), box: { left: left * lookScale, top: top * lookScale, width: element.offsetWidth * lookScale, height: element.offsetHeight * lookScale } });
      }
      return list;
    },
    /** @param {{ kind: string, key: string }} target @returns {boolean} */
    tap(target) {
      if (target.kind === "more") {
        tellMore();
        return true;
      }
      if (target.kind === "tab") {
        pickTab(target.key);
        return true;
      }
      const spot = target.kind === "spot" ? (stage?.spots() ?? []).find((one) => one.key === target.key) : undefined;
      if (spot === undefined) return false;
      if (spot.tab !== undefined) pickTab(spot.tab);
      else {
        open.pick = spot.pick === undefined || open.pick === spot.pick ? null : spot.pick;
        parts.again();
      }
      return true;
    },
    /** @param {1 | -1} way @returns {boolean} */
    beside(way) {
      if (!shown || up === null || last === null || last.moment === "ringing" || last.moment === "talk" || up.page.id === "bench") return false;
      const next = tabBeside(up.page, up.tab.id, way);
      if (next === null) return false;
      pickTab(next);
      return true;
    },
    shown: () => shown,
    /** @returns {{ page: string, tab: string, tabs: string[] } | null} */
    now: () => (up === null || !shown ? null : { page: up.key, tab: up.tab.id, tabs: barTabs(up.page).map((tab) => tab.id) }),
    size: [lookWide, lookTall],
    colours: lookColours,
  };
}
