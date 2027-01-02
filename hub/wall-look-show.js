// @ts-check
import { turnsIt } from "./wall-turned.js";
import { lookTall, lookWide, lookColours } from "./wall-look-pen.js";
import { createStage } from "./wall-look-stage.js";
import { createLookFeed, roomLights } from "./wall-look-feed.js";
import { forgetPrinter } from "./wall-look-printer.js";
import { stepsByPhone } from "./wall-look-places.js";
import { drawThumb, thumbEveryMs, thumbSize } from "./wall-look-thumbs.js";
import { grow, hostOf, lift, onWall, orbAt, placeOf, placesView } from "./wall-look-seats.js";
import { askNow, barTabs, captionLine, captionNow, hintNow, homeTabNow, keepStep, keptStep, lookScale, notesNow, spotTargets, tabBeside, tabOf } from "./wall-look.js";

/** @typedef {import("./wall-look-pen.js").Look} Look */
/** @typedef {import("./wall-look-pen.js").LookPage} LookPage */
/** @typedef {import("./wall-look-pen.js").LookTab} LookTab */
/** @typedef {import("./wall-look-pen.js").LookBody} LookBody */
/** @typedef {import("./wall-look.js").LookNote} LookNote */
/** @typedef {import("./wall-look.js").LookTarget} LookTarget */
/** @typedef {import("./wall-look.js").Moment} Moment */
/** @typedef {{ moment: Moment, open: { id: string, tab: string | null, key: string, title?: string, old?: { failed: boolean } } | null, gone?: boolean, homeTab: { tab: string, at: number } | null, said: { text: string, ageMs: number, colour: string, quoted?: boolean, asks?: boolean, hint?: string | null } | null, clock: string, still: boolean, reduced: boolean, dim: boolean, awake: boolean, guest: boolean, local: LookPage | null, shape?: (home: import("./wall-look.js").LookHome) => import("./wall-look.js").LookHome, turn: { yaw: number, pitch: number, zoom: number } | null, spin: number }} LookNow */
/**
 * @typedef {{
 *   box: HTMLElement, canvas: HTMLCanvasElement, holder: HTMLElement,
 *   views: () => Promise<typeof import("./src/wall-look-view.tsx")>,
 *   pages: Record<string, () => Promise<{ look: Look }>>, reload?: (id: string, tries: number) => Promise<{ look: Look }>,
 *   ask: (address: string) => Promise<{ status: number, body: unknown }>,
 *   storage: Pick<Storage, "getItem" | "setItem" | "removeItem">,
 *   now: () => number, frame: (run: () => void) => number, cancel: (id: number) => void,
 *   makeCanvas: (wide: number, tall: number) => HTMLCanvasElement, visible: () => boolean, held?: () => boolean,
 *   picked: (page: string, tab: string) => void, again: () => void, fonts?: () => Promise<unknown>, opens?: (id: string) => void, failed?: (page: string, how: "not drawn" | "not read") => void,
 *   places?: boolean, goes?: (id: string, aside: boolean) => void, mail?: () => void, says?: (id: string) => void,
 *   later?: (run: () => void, ms: number) => unknown, unlater?: (timer: any) => void, screen?: () => number,
 * }} ShowParts
 */

const barEnds = 1025;
export const holdMs = 900;
export const fontsMs = 1_500;
export const viewsAgainMs = 5_000;
export const pickSettlesMs = 1_500;
export const wantMs = 6_000;
export const narrowest = 640;

/** @param {number} by @param {boolean} grown @returns {{ wide: number, tall: number, s: number, x: number, y: number }} */
export function fitFor(by, grown) {
  const wide = Math.min(lookWide, Math.max(narrowest, Math.round((lookWide * lookScale * by) / 16) * 16));
  const q = wide / lookWide;
  return { wide, tall: (wide * lookTall) / lookWide, s: grown ? q * grow : q, x: grown ? q * lift.x : 0, y: grown ? q * lift.y : 0 };
}

/** @type {LookNote[]} */
const noNotes = [];

/** @param {string} id @param {string} title @param {string} under @param {Partial<LookBody>} body @returns {LookPage} */
function plainPage(id, title, under, body) {
  return { kind: "look", id, title, under, bar: "tabs", at: "", opens: id, guest: false, tabs: [{ id, name: title, body: { kick: "", big: "", sub: "", rows: [], state: "waiting", tone: "jarvis", draw: null, ...body } }] };
}

/** @param {string} id @param {boolean} failed @returns {LookPage} */
export function waitingPage(id, failed) {
  return failed ? plainPage(id, "Home Hub", "", { kick: "No answer", big: "From the hub", sub: "I’ll keep trying.", state: "failed", tone: "stone" }) : plainPage(id, "Home Hub", "", { kick: "Just opening", big: "One moment" });
}

/** @param {string} id @param {string | undefined} title @param {boolean} gone @returns {LookPage} */
export function cantOpenPage(id, title, gone) {
  return gone || title === undefined ? waitingPage(id, true) : plainPage(id, "Home Hub", "", { kick: "Can’t open it yet", big: title, sub: "I’ll keep trying.", state: "failed", tone: "stone" });
}

/** @param {string} text @param {boolean} on @returns {string} */
function quoted(text, on) {
  return on && text !== "" ? `“${text}”` : text;
}

/** @param {ShowParts} parts */
export function createLookShow(parts) {
  const context = parts.canvas.getContext("2d", { alpha: false });
  const stage = context === null ? null : createStage(/** @type {CanvasRenderingContext2D} */ (context), { now: parts.now, ask: parts.frame, cancel: parts.cancel, makeCanvas: parts.makeCanvas, visible: () => shown && parts.visible(), held: () => parts.held?.() === true, stepped: (step) => keepStep(parts.storage, step, parts.now()), failed: (key) => {
    parts.failed?.(key, "not drawn");
    parts.again();
  }, later: parts.later, unlater: parts.unlater }, keptStep(parts.storage, parts.now()));
  /** @param {boolean} grown */
  const fitTo = (grown) => {
    const by = parts.screen?.() ?? 0;
    if (stage === null || !(by > 0)) return;
    const { wide, tall, s, x, y } = fitFor(by, grown);
    if (parts.canvas.width !== wide || parts.canvas.height !== tall) {
      Object.assign(parts.canvas, { width: wide, height: tall });
      stage.again();
    }
    parts.box.classList?.toggle("lk-fit", true);
    stage.fit(s, x, y);
  };
  const feed = createLookFeed(parts.ask, parts.now, parts.again);
  let shown = false;
  let fontsAskedAt = Infinity;
  let fontsReady = false;
  /** @type {boolean | null} */
  let guest = null;
  let homeOpens = "";
  let homeMovedAt = -Infinity;
  /** @type {{ key: string, at: number } | null} */
  let held = null;
  /** @type {typeof import("./src/wall-look-view.tsx") | null} */
  let views = null;
  let viewsAskedAt = -Infinity;
  /** @type {Map<string, Look | null>} */
  const drawings = new Map();
  /** @type {Map<string, number>} */
  const drawingsAsked = new Map();
  /** @type {Map<string, number>} */
  const drawingsTried = new Map();
  /** @type {{ key: string, tab: string, at: number } | null} */
  let mine = null;
  /** @type {{ tab: string, at: number } | null} */
  let myHome = null;
  let open = { key: "", more: false, flip: false, pick: /** @type {string | null} */ (null), tab: "", hubTab: /** @type {string | null} */ (null) };
  /** @type {{ page: LookPage, tab: LookTab, key: string } | null} */
  let up = null;
  /** @type {LookNow | null} */
  let last = null;
  let unread = "";
  /** @type {{ view: import("./wall-look-seats.js").PlacesView, key: string } | null} */
  let placed = null;
  /** @type {{ id: string, tab: string | null, at: number, from: string, sent: boolean } | null} */
  let want = null;
  /** @type {unknown} */
  let wantTimer = null;
  /** @type {unknown} */
  let thumbTimer = null;
  /** @type {WeakMap<Element, string>} */
  const thumbed = new WeakMap();
  let small = 1;
  /** @type {LookNote[]} */
  let notesUp = [];

  /** @param {LookNote[]} notes @param {Parameters<typeof notesNow>[1]} panel @returns {LookNote[]} */
  const notesFor = (notes, panel) => {
    notesUp = notesNow(notes, panel, parts.now()).map((note, i) => (notesUp[i]?.what === note.what && notesUp[i].since === note.since && notesUp[i].tone === note.tone ? notesUp[i] : note));
    return notesUp;
  };

  const wakeViews = () => {
    const at = parts.now();
    if (views !== null || at - viewsAskedAt < viewsAgainMs) return;
    viewsAskedAt = at;
    void parts.views().then((got) => {
      views = got;
      parts.again();
    }, () => {
      viewsAskedAt = -Infinity;
    });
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
      const tries = drawingsTried.get(id) ?? 0;
      drawingsTried.set(id, tries + 1);
      void (tries > 0 && parts.reload !== undefined ? parts.reload(id, tries) : load()).then((got) => {
        drawings.set(id, got.look);
        parts.again();
      }, () => undefined);
    }
    return null;
  };

  /** @param {LookNow} at @returns {{ page: LookPage, picked: string | null, key: string, notes: LookNote[] } | null} */
  const chosen = (at) => {
    const read = feed.home();
    const home = read === null || at.shape === undefined ? read : at.shape(read);
    const notes = home?.notes ?? [];
    if (at.moment === "ringing" || at.moment === "talk") return at.local === null ? null : { page: at.local, picked: at.local.opens, key: at.local.id, notes: [] };
    const gone = at.gone === true;
    if (at.moment === "page" && at.open?.old !== undefined) return { page: at.open.old.failed ? cantOpenPage(at.open.id, at.open.title, gone) : waitingPage(at.open.id, false), picked: null, key: at.open.id, notes };
    if (at.moment === "page" && at.open !== null) {
      const got = feed.page(at.open.id, at.open.key);
      const key = at.open.key;
      const picked = mine !== null && mine.key === key ? mine.tab : at.open.tab;
      return { page: got.page ?? (got.failed ? cantOpenPage(at.open.id, at.open.title, gone) : waitingPage(at.open.id, false)), picked, key: at.open.id, notes };
    }
    if (at.moment === "leave" && home?.leave) return { page: home.leave, picked: mine?.key === "leave" ? mine.tab : null, key: "leave", notes: [] };
    if (at.moment === "morning" && home?.morning) return { page: home.morning, picked: mine?.key === "morning" ? mine.tab : null, key: "morning", notes };
    if (at.moment === "night" && home?.night) return { page: home.night, picked: null, key: "night", notes: [] };
    if (at.local !== null) return { page: at.local, picked: null, key: at.local.id, notes: [] };
    if (home === null) return { page: feed.homeAsked() ? cantOpenPage("home", "Home", gone) : waitingPage("home", false), picked: null, key: "home", notes: [] };
    if (home.home.opens !== homeOpens) {
      if (home.home.opens === "timer") myHome = null;
      homeOpens = home.home.opens;
      homeMovedAt = parts.now();
    }
    if (home.home.opens === "timer" && myHome === null && (at.homeTab?.at ?? -Infinity) < homeMovedAt) return { page: home.home, picked: null, key: "home", notes };
    return { page: home.home, picked: homeTabNow(myHome, at.homeTab, parts.now()), key: "home", notes };
  };

  /** @param {LookNow} at @returns {{ here: boolean, failed: boolean } | null} */
  const readOf = (at) => {
    if (at.moment !== "page" || at.open === null) return null;
    if (at.open.old !== undefined) return { here: false, failed: at.open.old.failed };
    const { page, failed } = feed.page(at.open.id);
    return { here: page !== null, failed };
  };

  /** @param {string} id */
  const pickTab = (id) => {
    if (up === null || last === null) return;
    if (last.moment === "page" && stepsByPhone.includes(up.page.id)) {
      parts.picked(up.page.id, id);
      return;
    }
    const at = parts.now();
    if (up.key === "home") myHome = { tab: id, at };
    else mine = { key: last.moment === "page" && last.open !== null ? last.open.key : up.key, tab: id, at };
    if ((up.key === "home" && id !== "timer") || last.moment === "page") parts.picked(up.key === "home" ? "home" : up.page.id, id);
    parts.again();
  };

  const tellMore = () => {
    if (up?.tab.body?.flip !== undefined) open.flip = !open.flip;
    else open.more = !open.more;
    parts.again();
  };

  /** @returns {string | null} */
  const moreNow = () => {
    const body = up?.tab.body ?? null;
    if (body === null || last === null || last.moment === "ringing" || last.moment === "talk") return null;
    if (body.flip !== undefined) return open.flip ? body.flip.off : body.flip.on;
    return body.rows.length === 0 ? null : placed !== null ? "More about this" : open.more ? "That’ll do" : "Tell me more";
  };

  /** @returns {boolean} */
  const homeTurned = () => myHome !== null && up?.key === "home" && (homeTabNow(null, last?.homeTab ?? null, parts.now()) ?? homeOpens) !== up.tab.id;

  /** @param {string} openKey @returns {string | null} */
  const wantNow = (openKey) => {
    if (want !== null && ((want.sent && openKey !== want.from) || parts.now() - want.at >= wantMs)) want = null;
    return want?.id ?? null;
  };

  /** @param {LookNow} at @param {string} key @param {LookPage} page @param {LookTab} tab @param {LookBody} body @returns {import("./wall-look-seats.js").PlacesView | null} */
  const placesFor = (at, key, page, tab, body) => {
    const places = parts.places === true && (at.moment === "home" ? key === "home" : at.moment === "page") ? feed.places() : null;
    if (places === null || places.guest !== at.guest) return null;
    const openId = at.moment === "page" ? (at.open?.id ?? "home") : "home";
    const wants = wantNow(at.moment === "page" ? (at.open?.key ?? "") : "home");
    const id = wants === null || placeOf(places, wants) === null ? openId : wants;
    const host = hostOf(places, id);
    const own = host === page.id ? page : feed.page(host).page;
    const view = placesView(places, { id, tabs: own === null ? [{ id: host, name: placeOf(places, id)?.pages.find((one) => one.id === host)?.name ?? "" }] : barTabs(own), tab: (id === wants ? want?.tab : null) ?? tab.of ?? tab.id, steps: own?.bar === "steps", tone: id === page.id ? body.tone : "" });
    if (view === null) return null;
    const written = JSON.stringify(view);
    if (placed === null || placed.key !== written) placed = { view, key: written };
    return placed.view;
  };

  /** @param {string} id @param {boolean} aside */
  const send = (id, aside) => {
    if (want !== null) want.sent = true;
    parts.goes?.(id, aside);
  };

  /** @param {string} id @param {{ aside?: boolean, restMs?: number, tab?: string | null }} [how] @returns {boolean} */
  const go = (id, { aside = false, restMs = 0, tab = null } = {}) => {
    if (last === null || placed === null || parts.goes === undefined) return false;
    want = { id, tab, at: parts.now(), from: last.moment === "page" ? (last.open?.key ?? "") : "home", sent: false };
    if (wantTimer !== null) parts.unlater?.(wantTimer);
    wantTimer = null;
    if (restMs === 0 || parts.later === undefined) send(tab ?? id, aside);
    else wantTimer = parts.later(() => {
      wantTimer = null;
      send(tab ?? id, aside);
    }, restMs);
    parts.again();
    return true;
  };

  /** @param {string} id */
  const openPlace = (id) => {
    const page = feed.places()?.places.find((one) => one.id === id)?.pages[0];
    if (page !== undefined) go(page.id, { aside: true });
  };
  const openPage = (/** @type {string} */ id) => void go(id, { aside: placed?.view.tiles.find((one) => one.key === id)?.out !== true });
  const hostPage = (/** @type {string} */ id) => {
    const places = feed.places();
    return places === null ? id : hostOf(places, id);
  };
  const openMail = () => parts.mail?.();

  /** @param {ParentNode} within @param {boolean} calm @returns {boolean} */
  const drawThumbs = (within, calm) => {
    const at = parts.now();
    let lives = false;
    for (const canvas of within.querySelectorAll("canvas[data-thumb]")) {
      if (!(canvas instanceof HTMLCanvasElement)) continue;
      const id = canvas.dataset.thumb ?? "";
      const tiny = canvas.dataset.small === "yes";
      const [wide, tall] = tiny ? [62, 62] : [canvas.offsetWidth, canvas.offsetHeight];
      const moves = canvas.dataset.lives === "yes" && !calm;
      const key = `${id}/${moves}/${wide}/${small}`;
      lives ||= moves;
      if (wide === 0 || (!moves && thumbed.get(canvas) === key)) continue;
      if (drawThumb(canvas, id, { t: moves ? (at / 1000) % 86_400 : 3, wide, tall, sharp: small, size: tiny ? 6 : thumbSize, makeCanvas: parts.makeCanvas })) thumbed.set(canvas, key);
    }
    return lives;
  };

  const thumbs = () => {
    thumbTimer = null;
    if (!shown || placed === null || !parts.visible()) return;
    const lives = drawThumbs(parts.holder, last?.still === true || (stage?.step() ?? 0) >= 2);
    if (lives && parts.later !== undefined && parts.held?.() !== true) thumbTimer = parts.later(() => void parts.frame(thumbs), thumbEveryMs);
  };
  const wakeThumbs = () => {
    if (thumbTimer === null) thumbs();
  };

  const acts = { tab: pickTab, more: tellMore, open: (/** @type {string} */ id) => (feed.places()?.places.some((one) => one.id === id && !one.pages.some((page) => page.id === id)) ? openPlace(id) : openPage(id)), mail: openMail };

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
      if (at !== null && guest !== null && at.guest !== guest) {
        feed.forget();
        forgetPrinter();
        notesUp = [];
        mine = null;
        myHome = null;
        held = null;
        placed = null;
        want = null;
      }
      if (at !== null) guest = at.guest;
      if (at === null || at.moment === "locked") {
        if (at !== null) {
          feed.forget();
          forgetPrinter();
          notesUp = [];
        }
        if (shown || up !== null) {
          stage?.blank();
          views?.forgetFrame(parts.holder);
        }
        up = null;
        held = null;
        placed = null;
        want = null;
        parts.box.classList?.toggle("lk-on-places", false);
        if (at !== null) {
          mine = null;
          myHome = null;
        }
        setShown(false);
        return;
      }
      feed.follow({ id: at.moment === "page" && at.open?.old === undefined ? (at.open?.id ?? null) : null, tab: at.moment === "page" && at.open !== null ? (mine !== null && mine.key === at.open.key ? mine.tab : at.open.tab) : null, home: true, places: parts.places === true, resting: at.moment !== "home" && at.moment !== "page", key: at.open?.key });
      wakeViews();
      if (fontsAskedAt === Infinity) {
        fontsAskedAt = parts.now();
        const ready = () => {
          fontsReady = true;
          stage?.fresh();
          parts.again();
        };
        if (parts.fonts === undefined) fontsReady = true;
        else void parts.fonts().then(ready, ready);
      }
      if (at.moment === "page" && at.open !== null && open.hubTab !== at.open.tab) {
        open.hubTab = at.open.tab;
        if (mine !== null && mine.key === at.open.key && mine.tab !== at.open.tab && parts.now() - mine.at > pickSettlesMs) mine = null;
      }
      if ((!fontsReady || (parts.places === true && !feed.placesAsked())) && parts.now() - fontsAskedAt < fontsMs) {
        setShown(true);
        return;
      }
      let now = chosen(at);
      if (now === null) {
        setShown(false);
        return;
      }
      const read = readOf(at);
      const opening = read !== null && !read.here && !read.failed;
      if (at.open !== null && read?.failed === true && unread !== at.open.key) {
        unread = at.open.key;
        parts.failed?.(at.open.id, "not read");
      }
      if (!opening) held = null;
      else if (up !== null && up.key !== now.key) {
        if (held === null || held.key !== now.key) {
          held = { key: now.key, at: parts.now() };
          parts.later?.(parts.again, holdMs + 20);
        }
        if (parts.later !== undefined && parts.now() - held.at < holdMs) now = { page: up.page, picked: up.tab.id, key: up.key, notes: [] };
      }
      if (mine !== null && (mine.key === "leave" || mine.key === "morning") && mine.key !== now.key) mine = null;
      if (now.page.tabs.length === 0) now = { ...now, page: waitingPage(now.page.id, false), picked: "" };
      const tab = tabOf(now.page, now.picked);
      if (tab === null) {
        setShown(false);
        return;
      }
      const ready = tab.body !== null || up === null || up.key !== now.key;
      const face = ready ? tab : (now.page.tabs.find((one) => one.id === up?.tab.id && one.body !== null) ?? tab);
      const body = face.body ?? waitingPage(now.page.id, false).tabs[0].body;
      if (body === null) return;
      if (open.key !== now.key || open.tab !== face.id) open = { ...open, key: now.key, tab: face.id, more: false, flip: face.of !== undefined, pick: null };
      if (body.flip === undefined && open.flip) open.flip = false;
      if (open.pick !== null && body.draw !== null && body.draw.picks?.[open.pick] === undefined) open.pick = null;
      up = { page: now.page, tab: face, key: now.key };
      setShown(true);
      const bare = at.moment === "ringing" || at.moment === "talk";
      const places = bare ? null : placesFor(at, now.key, now.page, face, body);
      if (places === null) placed = null;
      parts.box.classList?.toggle("lk-on-places", places !== null);
      parts.box.classList?.toggle("lk-on-code", body.draw?.kind === "code");
      fitTo(places !== null && body.draw?.kind !== "code");
      const look = drawingOf(now.key === "home" || now.key === now.page.id ? now.page.id : now.key);
      stage?.feel({ still: at.still, dim: at.dim, awake: at.awake, spin: at.spin, turn: at.turn, ...(places === null ? {} : { orb: orbAt }) });
      stage?.show({ key: now.key, page: now.page, tab: face.id, body, look, flip: open.flip, pick: open.pick });
      if (views === null) return;
      const quiet = at.still || (stage?.step() ?? 0) >= 3;
      const picked = open.pick === null ? null : (body.draw?.picks?.[open.pick] ?? null);
      const words = picked ?? (open.flip && body.flip !== undefined ? body.flip.words : body);
      const steps = now.page.bar === "steps";
      views.drawFrame(parts.holder, {
        page: now.page,
        tab: ready ? tab : { ...tab, body: face.body },
        body,
        clock: at.clock,
        more: open.more,
        flip: open.flip,
        places,
        notes: places !== null ? noNotes : notesFor(now.notes.filter((note) => !(now.key === "home" && note.tab === face.id)).slice(0, 2), { words, rows: (open.more || bare || open.flip) && words.rows.length > 0 ? words.rows : null, steps, button: steps && !bare }),
        caption: at.said === null || (at.said.text === "" && !at.said.hint) ? null : at.said.asks === true ? { text: askNow(at.said.text, at.said.ageMs, at.said.hint), colour: at.said.colour, hint: at.said.hint ?? null, asks: true } : { text: quoted(captionNow(at.said.text, at.said.ageMs, at.said.hint ? captionLine : undefined, at.said.quoted), at.said.quoted === true), colour: at.said.colour, hint: at.said.hint ? hintNow(at.said.hint, at.said.text === "") : null },
        moves: !quiet,
        dim: at.dim,
        bare,
        wordsKey: `${now.key}/${face.id}/${open.flip}/${open.pick ?? ""}`,
        picked,
      }, acts);
      if (places !== null) wakeThumbs();
    },
    /** @param {boolean} [all] @returns {LookTarget[]} */
    targets(all = false) {
      if (!shown || up === null) return [];
      /** @type {LookTarget[]} */
      const list = spotTargets((stage?.spots() ?? []).filter((spot) => spot.open === undefined || all || parts.opens !== undefined || placed !== null)).map((one) => (placed === null ? one : { ...one, box: onWall(one.box) }));
      for (const element of parts.holder.querySelectorAll("[data-lk]")) {
        if (!(element instanceof HTMLElement)) continue;
        const key = element.dataset.lk ?? "";
        let left = 0, top = 0;
        for (let one = /** @type {HTMLElement | null} */ (element); one !== null && !one.classList.contains("lk"); one = /** @type {HTMLElement | null} */ (one.offsetParent)) {
          left += one.offsetLeft;
          top += one.offsetTop;
        }
        const kind = key.split(":")[0];
        list.push({ kind: /** @type {LookTarget["kind"]} */ (kind), key: key.slice(kind.length + 1) || kind, box: { left: left * lookScale, top: top * lookScale, width: element.offsetWidth * lookScale, height: Math.min(element.offsetHeight, (placed === null ? barEnds : lookTall) - top) * lookScale } });
      }
      return list;
    },
    /** @param {{ kind: string, key: string }} target @returns {{ title: string, choose: string, now?: string, page?: string, say?: string }} */
    words(target) {
      const nothing = { title: up?.page.title ?? "", choose: "Choose" };
      if (up === null) return nothing;
      const spot = target.kind === "spot" ? (stage?.spots() ?? []).find((one) => one.key === target.key) : undefined;
      if (target.kind === "mail") return { title: "Inbox", choose: "Open" };
      if (target.kind === "place") {
        const place = feed.places()?.places.find((one) => one.id === target.key);
        return { title: place?.name ?? up.page.title, choose: "Open", page: place?.pages[0]?.id };
      }
      if (target.kind === "page") return { title: placed?.view.tiles.find((one) => one.key === target.key)?.name ?? up.page.title, choose: "Open", page: target.key };
      if (target.kind === "more") return { title: up.page.title, choose: moreNow() ?? "Tell me more" };
      const id = target.kind === "tab" ? target.key : spot?.tab;
      if (id !== undefined) {
        const tab = up.page.tabs.find((one) => one.id === id);
        const title = tab?.name ?? up.page.title;
        if (id === (up.tab.of ?? up.tab.id)) return { title, choose: "Open", now: "That's the one showing" };
        return stepsByPhone.includes(up.page.id) ? { title, choose: "Open", now: "Your phone moves the steps" } : { title, choose: "Open" };
      }
      if (spot === undefined) return nothing;
      if (spot.open !== undefined) return { title: up.page.title, choose: "Open", page: spot.open };
      if (spot.say !== undefined) return { title: spot.say.words, choose: "Ask him", say: spot.say.id };
      const picked = spot.pick === undefined ? undefined : up.tab.body?.draw?.picks?.[spot.pick];
      return { title: picked?.kick || picked?.big || up.page.title, choose: spot.pick !== undefined && open.pick === spot.pick ? "Put it back" : "Look closer" };
    },
    more: () => (shown ? moreNow() : null),
    pictures: (/** @type {ParentNode} */ within) => void drawThumbs(within, true),
    placed: () => (shown && placed !== null ? { ...placed.view, pages: (feed.places()?.places ?? []).map((one) => ({ id: one.id, first: one.pages[0].id })), mails: feed.places()?.mail ?? null, asks: feed.places()?.places.some((one) => one.id === "jarvis") === true } : null),
    go,
    /** @param {number} sharp */
    sharp(sharp) {
      if (sharp === small) return;
      small = sharp;
      wakeThumbs();
    },
    unwant() {
      want = null;
      parts.again();
    },
    /** @param {string} key @returns {string | null} */
    opensAt: (key) => (stage?.spots() ?? []).find((one) => one.key === key)?.open ?? null,
    /** @returns {boolean} */
    opening: () => {
      const read = last === null ? null : readOf(last);
      return shown && read !== null && !read.failed && (!read.here || up?.key !== last?.open?.id);
    },
    /** @returns {boolean} */
    turnsIt: () => shown && up !== null && turnsIt(up.page.id, up.tab.id, up.tab.body?.draw),
    /** @returns {boolean} */
    putsBack: () => shown && up !== null && (open.pick !== null || open.more || (open.flip && up.tab.of === undefined) || homeTurned()),
    /** @returns {boolean} */
    putBack() {
      if (!shown || up === null) return false;
      if (open.pick !== null) open.pick = null;
      else if (open.more) open.more = false;
      else if (open.flip && up.tab.of === undefined) open.flip = false;
      else return false;
      parts.again();
      return true;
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
      if (target.kind === "place") return openPlace(target.key), true;
      if (target.kind === "page") return openPage(target.key), true;
      if (target.kind === "mail") return openMail(), true;
      const spot = target.kind === "spot" ? (stage?.spots() ?? []).find((one) => one.key === target.key) : undefined;
      if (spot === undefined) return false;
      if (spot.say !== undefined) {
        parts.says?.(spot.say.id);
        return true;
      }
      if (spot.open !== undefined) {
        if (placed !== null && parts.opens === undefined) go(spot.open);
        else parts.opens?.(spot.open);
      }
      else if (spot.tab !== undefined) pickTab(spot.tab);
      else {
        open.pick = spot.pick === undefined || open.pick === spot.pick ? null : spot.pick;
        parts.again();
      }
      return true;
    },
    /** @param {1 | -1} way @returns {boolean} */
    beside(way) {
      if (!shown || up === null || last === null || last.moment === "ringing" || last.moment === "talk" || up.page.id === "bench") return false;
      if (placed !== null) {
        const { low } = placed.view;
        const next = low[low.findIndex((one) => one.now) + way];
        if (next === undefined) return false;
        if (next.key.startsWith("page:")) return go(next.id, { aside: true });
        const host = hostPage(up.page.id);
        if (host !== up.page.id) return go(host, { aside: true, tab: next.id });
        pickTab(next.id);
        return true;
      }
      const next = tabBeside(up.page, up.tab.id, way);
      if (next === null) return false;
      pickTab(next);
      return true;
    },
    /** @param {string} id @param {string} [key] @returns {boolean} */
    none: (id, key) => feed.page(id, key).none,
    ready: () => views !== null,
    /** @param {string} id @returns {boolean} */
    drawn: (id) => drawings.has(id),
    /** @param {"turns" | "zooms"} how @returns {boolean} */
    can: (how) => shown && up !== null && drawings.get(up.page.id)?.[how] === true,
    /** @returns {boolean} */
    back() {
      if (!homeTurned()) return false;
      myHome = null;
      parts.again();
      return true;
    },
    shown: () => shown,
    /** @returns {{ page: string, title: string, tab: string, tabs: string[] } | null} */
    lights: () => shown && up !== null && roomLights(up.page) !== null,
    now: () => (up === null || !shown ? null : { page: up.key, title: up.page.title, tab: up.tab.id, tabs: barTabs(up.page).map((tab) => tab.id) }),
    /** @returns {import("./wall-picture.js").OnShow | null} */
    pictured: () => (up === null || !shown || last === null ? null : { page: up.key, talking: last.moment === "talk", guest: last.guest, draw: up.tab.body?.draw ?? null }),
    size: [lookWide, lookTall],
    colours: lookColours,
  };
}
