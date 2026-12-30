// @ts-check
import { bubbleFor } from "./wall-cards.js";
import { lookColours } from "./wall-look-pen.js";
import { panelBeside, panelRows } from "./wall-panel.js";
import { buttonFor, buttonLines, canPick, closest, createHeardTwice, firstSpot, freshSteps, hintsFor, isControls, isMenu, litMs, litQuery, menuRows, mostRemembered, nearest, rememberMs, rowBeside, sameSpot, saidShort, sayMs, scrolledTo, stripMs, targetOf, usualBy, ways } from "./wall-controls.js";

/** @typedef {import("./wall-controls.js").Target} Target */
/** @typedef {import("./wall-controls.js").Spot} Spot */
/** @typedef {import("./wall-controls.js").Way} Way */
/** @typedef {import("./wall-controls.js").StepDo} StepDo */
/** @typedef {import("./wall-controls.js").By} By */
/** @typedef {import("./wall-controls.js").Menu} Menu */
/** @typedef {import("./wall-controls.js").Row} Row */
/** @typedef {import("./wall-controls.js").MenuDo} MenuDo */
/** @typedef {"pad" | "remote" | "touch"} Device */
/** @typedef {{ at: string, pages: { id: string, first: string }[], tiles: { key: string, out: boolean, here: boolean }[], low: { now: boolean }[], mails: import("./wall-look-seats.js").PlacesNow["mail"] | null, asks: boolean }} PlacesUp */
/** @typedef {"nothing that way" | "nothing to choose" | "still opening" | "hub said no" | "not drawn" | "not read" | "too late"} Why */
/** @typedef {{ page: string, title: string, name?: string, tab: string | null, tabs: number, opening: boolean, open: boolean, starred?: boolean, lights?: boolean }} Place */
/**
 * @typedef {{
 *   box: HTMLElement,
 *   targets: () => Target[],
 *   place: () => Place,
 *   words: (target: Target) => { title: string, choose: string, now?: string, page?: string, say?: string },
 *   tap: (target: Target) => string | null,
 *   more: () => string | null, beside?: (way: 1 | -1) => boolean, driven?: () => boolean, turnsIt?: () => boolean,
 *   tellMore: () => void,
 *   putBack: () => boolean, putsBack?: () => boolean, guest?: () => boolean,
 *   pageRun?: () => { title: string, run: string }[],
 *   places?: { now: () => PlacesUp | null, go: (id: string, how: { aside?: boolean, restMs?: number }) => boolean, refused: () => void, draw?: (within: HTMLElement) => void },
 *   ask: (body: Record<string, unknown>) => Promise<{ status: number, body: unknown }>,
 *   menu: () => Promise<{ status: number, body: unknown }>,
 *   missed: (page: string, why: Why) => void,
 *   changed: (what: "quiet" | "now") => void,
 *   used: () => void,
 *   lit?: () => void,
 *   now: () => number,
 *   later: (run: () => void, ms: number) => void,
 *   still: () => boolean,
 *   locked?: () => boolean,
 *   answer?: (id: string, yes: boolean) => Promise<{ status: number, body: unknown }>,
 * }} ControlParts
 */

export const menuEveryMs = 60_000;
export const nudgeMs = 160;
export const longSaid = 34;
export const longSayMs = 4_000;
export const askGraceMs = 500;
export const tappedTwiceMs = 1_500;
export const mostBeside = 44;
export const ownLeadMs = 3_000;
export const lookAgainMs = 2_000;
export const holdDrawMs = 900;
export const placeRestMs = 180;
export const tileRestMs = 230;
export const neverStarred = ["canvas", "claudepage"];
const ringPad = 5;

/** @param {string} tag @param {string} className @param {string} [text] @returns {HTMLElement} */
function made(tag, className, text) {
  const one = document.createElement(tag);
  one.className = className;
  if (text !== undefined) one.textContent = text;
  return one;
}

/** @param {unknown} body @returns {string | null} */
function errorOf(body) {
  const error = /** @type {{ error?: unknown } | null} */ (body)?.error;
  return typeof error === "string" && error !== "" ? error : null;
}

/** @param {ControlParts} parts */
export function createWallControls(parts) {
  const ring = made("div", "ct-ring");
  const shade = made("div", "ct-shade");
  const inner = made("div", "ct-in");
  const drawer = made("section", "ct-drawer");
  const drawerTitle = made("h2", "ct-title");
  const drawerCount = made("span", "ct-count");
  const drawerRoom = made("div", "ct-room");
  const drawerList = made("div", "ct-list");
  const strip = made("div", "ct-strip");
  const stripSaid = made("span", "ct-said");
  const stripHints = made("span", "ct-hints");
  drawer.setAttribute("aria-label", "The wall's menu");
  strip.setAttribute("role", "status");
  drawerRoom.append(drawerList);
  drawer.append(drawerTitle, drawerCount, drawerRoom);
  strip.append(stripSaid, stripHints);
  inner.append(drawer, strip);
  parts.box.replaceChildren(shade, ring, inner);
  drawer.hidden = true;
  shade.hidden = true;
  ring.hidden = true;
  strip.hidden = true;

  /** @type {{ boot: string, n: number } | null} */
  let seen = null;
  let lead = false;
  /** @type {By | null} */
  let by = null;
  /** @type {By | null} */
  let ownBy = null;
  let padAt = -Infinity;
  const heardTwice = createHeardTwice(parts.now);
  /** @type {{ id: string, can: boolean } | null} */
  let asked = null;
  let askShown = "";
  let askShownAt = -Infinity;
  /** @type {{ id: string, can: boolean } | null} */
  let ownAsk = null;
  const askNowIs = () => ownAsk ?? asked;
  /** @type {Device} */
  let device = "pad";
  let usedAt = -Infinity;
  let remoteAt = -Infinity;
  let goingBackAt = -Infinity;
  /** @type {Spot | null} */
  let spot = null;
  let guessed = false;
  let guessedAt = -Infinity;
  let lookingAgain = false;
  /** @type {import("./wall-controls.js").Box | null} */
  let lastBox = null;
  let placeKey = "";
  /** @type {Map<string, { spot: Spot, at: number }>} */
  const remembered = new Map();
  /** @type {{ text: string, until: number, tone: "no" | "yes" } | null} */
  let said = null;
  /** @type {Menu | null} */
  let menu = null;
  let menuAskedAt = -Infinity;
  let menuAsking = false;
  let menuFailed = false;
  /** @type {{ kind: "menu" | "sheet" | "buttons", section: string | null, at: string | null, rows: Row[], title: string, scroll: number, from: string | null, key: string, over: string } | null} */
  let open = null;
  let ringShown = "";
  let stripShown = "";
  let waiting = false;
  /** @type {{ id: string, at: number } | null} */
  let tapped = null;
  let litShown = "";

  const lit = (/** @type {number} */ now) => now - usedAt < litMs;

  /** @param {string} text @param {"no" | "yes"} [tone] @param {number} [ms] */
  const say = (text, tone = "no", ms = sayMs) => {
    said = text === "" ? null : { text: saidShort(text), until: parts.now() + ms, tone };
  };

  /** @param {Why} why @param {string} text */
  const nothing = (why, text) => {
    say(text);
    parts.missed(parts.place().page, why);
  };

  const askMenuAgain = () => {
    menuAskedAt = -Infinity;
    askMenu();
  };

  const askMenu = () => {
    const now = parts.now();
    if (menuAsking || now - menuAskedAt < (menu === null ? 2_000 : 1_000)) return;
    menuAsking = true;
    menuAskedAt = now;
    void parts.menu().then(
      (got) => {
        menuAsking = false;
        menuFailed = got.status !== 200 || !isMenu(got.body);
        if (got.status === 200 && isMenu(got.body)) menu = got.body;
        else if (got.status === 401 || got.status === 423) menu = null;
        if (open?.kind === "menu") {
          fill();
          paint();
        }
      },
      () => {
        menuAsking = false;
        menuFailed = true;
        if (open?.kind === "menu") {
          fill();
          paint();
        }
      },
    );
  };

  /** @returns {{ mails: import("./wall-look-seats.js").PlacesNow["mail"], asks: boolean } | null} */
  const inPanel = () => {
    const up = placesUp();
    return up === null || up.mails === null ? null : { mails: up.mails, asks: up.asks };
  };

  const fill = () => {
    if (open === null) return;
    const mail = open.kind === "menu" && open.section === null ? inPanel() : null;
    if (mail !== null) {
      open.title = guests() ? "Menu" : "Needs you";
      open.rows = panelRows(menu, mail.mails, { guest: guests(), asks: mail.asks, failed: menuFailed });
    } else if (open.kind === "menu") {
      const rows = menu === null ? [] : menuRows(menu, open.section);
      open.title = open.section === null ? "Menu" : (menu?.sections.find((one) => one.id === open?.section)?.title ?? "Menu");
      const star = buttonFor(byNow() ?? usualBy, ["all-of-it"]);
      const none = open.section === null && menu !== null && !menu.sections.some((one) => one.id === "favourites") && star !== null && device === "pad" && !guests();
      open.rows = menu === null ? [{ kind: "note", id: "wait", title: menuFailed ? "The hub isn't answering just now" : "One moment" }] : rows.length === 0 ? [{ kind: "note", id: "none", title: "Nothing is in here just now" }] : none ? [...rows, { kind: "note", id: "stars", title: `Press ${star} on a page in that list to keep it here` }] : rows;
    }
    if (!open.rows.some((row) => row.id === open?.at && canPick(row))) open.at = open.rows.find(canPick)?.id ?? null;
  };

  /** @param {NonNullable<typeof open>["kind"]} kind @param {string} title @param {Row[]} rows @param {string | null} [at] */
  const openDrawer = (kind, title, rows, at = null) => {
    open = { kind, section: null, at, rows, title, scroll: 0, from: null, key: "", over: parts.place().page };
    fill();
    parts.changed("now");
  };

  const shut = () => {
    if (open === null) return;
    open = null;
    parts.changed("now");
  };

  const openMenu = () => {
    openDrawer("menu", "Menu", []);
    askMenu();
  };

  /** @returns {Target | null} */
  const current = () => targetOf(parts.targets(), spot);

  /** @param {Target | null} target */
  const put = (target) => {
    spot = target === null ? null : { kind: target.kind, key: target.key };
    guessed = false;
    if (spot === null || target === null) return;
    lastBox = target.box;
    remembered.delete(placeKey);
    remembered.set(placeKey, { spot, at: parts.now() });
    if (remembered.size > mostRemembered) remembered.delete([...remembered.keys()][0]);
  };

  const keepLit = () => {
    usedAt = parts.now();
  };

  /** @returns {PlacesUp | null} */
  const placesUp = () => parts.places?.now() ?? null;

  /** @param {PlacesUp} up */
  const settlePlaces = (up) => {
    const page = parts.place().page;
    guessed = false;
    if (page !== placeKey) {
      placeKey = page;
      if (spot?.kind === "spot") spot = null;
    }
    if (spot === null) return;
    if (spot.kind === "place") {
      spot = { kind: "place", key: up.at };
      return;
    }
    const there = targetOf(parts.targets(), spot);
    if (there !== null) lastBox = there.box;
    else spot = spot.kind !== "spot" || lastBox === null ? null : (closest(inPicture(), lastBox) ?? null);
  };

  const inPicture = () => parts.targets().filter((one) => one.kind === "spot");

  const settle = () => {
    const up = placesUp();
    if (up !== null) return settlePlaces(up);
    const place = parts.place();
    const list = parts.targets();
    if (place.page !== placeKey) {
      placeKey = place.page;
      spot = null;
      guessed = false;
      lastBox = null;
    }
    const now = parts.now();
    const there = targetOf(list, spot);
    if (there !== null && !guessed) {
      lastBox = there.box;
      return;
    }
    if (list.length === 0) return;
    const kept = remembered.get(placeKey);
    const back = kept !== undefined && (now - goingBackAt < sayMs || now - kept.at < rememberMs) ? targetOf(list, kept.spot) : null;
    if (there !== null && back === null) return;
    const next = back ?? (lastBox === null ? firstSpot(list, place) : closest(list, lastBox));
    if (back === null && !guessed) guessedAt = now;
    guessed = back === null;
    spot = next === null ? null : { kind: next.kind, key: next.key };
  };

  /** @param {Way} way */
  const move = (way) => {
    settle();
    const list = parts.targets();
    const at = current();
    if (at === null) return void (parts.place().opening ? nothing("still opening", "Still opening") : noList(way));
    const next = nearest(list, at, way);
    if (next !== null) {
      return put(next);
    }
    if (device === "remote" && way === "left") return openMenu();
    nudge(way);
    nothing("nothing that way", "Nothing that way");
  };

  /** @returns {boolean} */
  const stepIn = () => {
    const [first] = inPicture();
    if (first === undefined) return false;
    put(first);
    return true;
  };

  /** @param {PlacesUp} up @param {number} i */
  const toTile = (up, i) => {
    const tile = up.tiles[i];
    if (tile === undefined) return;
    spot = { kind: "page", key: tile.key };
    if (!tile.out && !tile.here) parts.places?.go(tile.key, { aside: true, restMs: tileRestMs });
  };

  /** @param {PlacesUp} up @param {1 | -1} way @param {boolean} [round] @returns {boolean} */
  const besidePlace = (up, way, round = true) => {
    const at = up.pages.findIndex((one) => one.id === up.at);
    const next = round ? up.pages[(at + way + up.pages.length) % up.pages.length] : up.pages[at + way];
    if (next === undefined) return false;
    parts.places?.go(next.first, { aside: true, restMs: placeRestMs });
    return true;
  };

  /** @param {Way} way */
  const stuck = (way) => {
    nudge(way);
    parts.missed(parts.place().page, "nothing that way");
  };

  /** @param {PlacesUp} up @param {Way} way @returns {void} */
  const moveInPlaces = (up, way) => {
    settle();
    const turn = way === "left" || way === "up" ? -1 : 1;
    if (spot === null) {
      if (way === "left" || way === "right") return parts.beside?.(turn) === true ? undefined : stuck(way);
      if (way === "down") return stuck(way);
      const here = up.tiles.findIndex((one) => one.here);
      if (up.tiles.length === 0) spot = { kind: "place", key: up.at };
      else toTile(up, here !== -1 ? here : up.tiles.length > 2 ? 2 : 0);
      return;
    }
    if (spot.kind === "mail") {
      if (way === "left") spot = { kind: "place", key: up.at };
      else if (way === "down") spot = null;
      else stuck(way);
      return;
    }
    if (spot.kind === "place") {
      if (way === "up") return stuck(way);
      if (way === "down") {
        if (up.tiles.length === 0) spot = null;
        else toTile(up, Math.max(0, up.tiles.findIndex((one) => one.here)));
        return;
      }
      if (besidePlace(up, turn, false)) return;
      if (way === "right") spot = { kind: "mail", key: "mail" };
      else stuck(way);
      return;
    }
    if (spot.kind === "page") {
      const i = up.tiles.findIndex((one) => one.key === spot?.key);
      if (way === "up") {
        if (i < 2) spot = { kind: "place", key: up.at };
        else toTile(up, i - 2);
      } else if (way === "down") {
        if (up.tiles[i + 2] === undefined) spot = null;
        else toTile(up, i + 2);
      } else if (way === "left") {
        if (i % 2 === 1) toTile(up, i - 1);
        else stuck(way);
      } else if (i % 2 === 0 && up.tiles[i + 1] !== undefined) toTile(up, i + 1);
      else if (!stepIn()) stuck(way);
      return;
    }
    const at = current();
    const next = at === null ? null : nearest(inPicture(), at, way);
    if (next !== null) return put(next);
    if (way === "left" && up.tiles.length > 0) return toTile(up, Math.max(0, up.tiles.findIndex((one) => one.here)));
    stuck(way);
  };

  /** @param {PlacesUp} up @param {number | null} press @returns {void} */
  const chooseInPlaces = (up, press) => {
    settle();
    if (parts.place().opening && spot?.kind !== "mail") return;
    if (spot?.kind === "mail") return openMenu();
    if (spot?.kind === "place") {
      spot = null;
      return;
    }
    const tile = spot?.kind === "page" ? up.tiles.find((one) => one.key === spot?.key) : undefined;
    if (tile?.out === true) {
      spot = null;
      parts.places?.go(tile.key, {});
      return;
    }
    if (byNunchuk() && tile?.here === true && (parts.place().page === "music" || parts.place().lights === true || parts.turnsIt?.() === true)) {
      spot = null;
      return;
    }
    if (spot === null || spot.kind !== "spot") {
      if (!stepIn() && parts.more() !== null) parts.tellMore();
      return;
    }
    const at = current();
    if (at === null) return;
    const { now: already, say: line } = parts.words(at);
    if (already !== undefined) return say(already);
    put(at);
    if (line !== undefined) return askHim(line, press);
    const page = parts.tap(at);
    if (page !== null) {
      spot = null;
      askHub({ press, open: page }, "");
    }
  };

  /** @param {number | null} press */
  const backInPlaces = (press) => {
    if (parts.putBack()) return;
    if (spot !== null) {
      spot = null;
      return;
    }
    if (parts.place().open) askHub({ press, back: true }, "");
  };

  /** @param {Way} way */
  const noList = (way) => {
    if ((way === "left" || way === "right") && parts.beside?.(way === "left" ? -1 : 1) === true) return;
    if (device === "remote" && way === "left") return openMenu();
    nothing("nothing to choose", "There's nothing to choose on this page");
  };

  /** @param {Way} way */
  const nudge = (way) => {
    if (parts.still()) return;
    ring.dataset.nudge = way;
    parts.later(() => {
      if (ring.dataset.nudge === way) delete ring.dataset.nudge;
    }, nudgeMs);
  };

  /** @param {Record<string, unknown>} body @param {string} doing @param {string} [did] @param {() => void} [then] @param {() => void} [failed] */
  const askHub = (body, doing, did = "", then = undefined, failed = undefined) => {
    if (doing !== "") say(doing, "yes", 10_000);
    waiting = true;
    const mine = said;
    void parts.ask(body).then(
      (got) => {
        waiting = false;
        if (got.status >= 200 && got.status < 300) {
          if (did !== "") say(did, "yes");
          else if (said === mine) say("");
          then?.();
          return void paint();
        }
        failed?.();
        if (got.status === 404 && errorOf(got.body) === null) nothing("hub said no", "The hub needs its update for that");
        else nothing("hub said no", got.status === 401 ? "This screen needs pairing again" : (errorOf(got.body) ?? "The hub couldn't do that just now"));
        paint();
      },
      () => {
        waiting = false;
        failed?.();
        nothing("hub said no", "The hub isn't answering");
        paint();
      },
    );
  };

  /** @param {string} id @param {number | null} press */
  const askHim = (id, press) => askHub({ press, say: id }, "Asking him");

  /** @param {string} id @param {() => void} ask */
  const onceTapped = (id, ask) => {
    const at = parts.now();
    if (tapped !== null && tapped.id === id && at - tapped.at < tappedTwiceMs) return;
    tapped = { id, at };
    ask();
  };

  /** @param {MenuDo} what @param {string} title @param {number | null} press */
  const doIt = (what, title, press) => {
    if ("open" in what) {
      shut();
      if (byNunchuk()) spot = null;
      askHub({ press, open: what.open }, `Opening ${title}`);
    } else if ("home" in what) {
      shut();
      askHub({ press, home: true }, "");
    } else askHub({ press, run: what.run, ...(what.with === undefined ? {} : { with: what.with }) }, title, `Done: ${title}`, what.run === "nunchuk-set" ? askMenuAgain : undefined);
  };

  /** @param {number | null} press */
  const choose = (press) => {
    settle();
    const at = current();
    if (parts.place().opening) return nothing("still opening", "Still opening");
    if (at === null) return nothing("nothing to choose", "There's nothing to choose on this page");
    const { now: already, say: line } = parts.words(at);
    if (already !== undefined) return say(already);
    put(at);
    if (line !== undefined) return askHim(line, press);
    const page = parts.tap(at);
    if (page !== null) askHub({ press, open: page }, "Opening");
  };

  /** @param {number | null} press */
  const back = (press) => {
    if (parts.putBack()) return;
    const place = parts.place();
    if (!place.open) return say(place.page === "home" ? "You're on Home" : "There's nothing to go back to");
    goingBackAt = parts.now();
    askHub({ press, back: true }, "");
  };

  const more = () => {
    if (parts.more() === null) return nothing("nothing to choose", "There's no more to tell on this page");
    parts.tellMore();
  };

  /** @returns {{ id: string, title: string, starred: boolean } | null} */
  const pageHere = () => {
    const place = parts.place();
    return !place.open ? null : { id: place.page, title: place.name ?? place.title, starred: menu?.sections.some((one) => one.items.some((item) => "open" in item.do && item.do.open === place.page && item.star === true)) === true };
  };

  const canAsk = () => device === "pad" || device === "touch";
  const guests = () => parts.guest?.() === true;
  const goesBack = () => parts.place().open || (parts.putsBack?.() ?? parts.more() === "That’ll do");
  const padIsHere = () => ownBy !== null && padAt >= remoteAt && parts.now() - padAt < litMs;
  const byNow = () => (padIsHere() ? ownBy : by);
  const byNunchuk = () => device === "pad" && byNow()?.kind === "nunchuk";
  const cIsBack = () => !byNunchuk() || (parts.driven?.() !== true && (parts.place().page !== "music" || (placesUp() !== null && current() !== null)));
  const padUsed = () => device === "pad" && (padIsHere() || by?.kind === "pad" || by?.kind === "clipon" || by?.kind === "controller" || by?.kind === "nunchuk");

  /** @param {{ id: string, title: string, starred: boolean } | null} page @returns {Row[]} */
  const starRows = (page) => (page === null || !canAsk() || guests() || neverStarred.includes(page.id) ? [] : [{ kind: "act", id: `star-${page.id}`, title: page.starred ? `Take ${page.title} out of favourites` : `Keep ${page.title} in favourites`, tone: "next", act: page.starred ? "unstar" : "star" }]);

  const openSheet = () => {
    askMenu();
    settle();
    const at = current();
    const words = at === null ? null : parts.words(at);
    const hasMore = parts.more();
    /** @type {Row[]} */
    const rows = [
      ...(words === null || words.now !== undefined ? [] : [/** @type {Row} */ ({ kind: "act", id: "choose", title: words.choose, tone: "next", act: "choose" })]),
      ...(hasMore === null || at?.kind === "more" ? [] : [/** @type {Row} */ ({ kind: "act", id: "more", title: hasMore, tone: "jarvis", act: "more" })]),
      ...(canAsk() ? (parts.pageRun?.() ?? []).map((one) => /** @type {Row} */ ({ kind: "act", id: `run-${one.run}`, title: one.title, tone: "media", act: `run:${one.run}` })) : []),
      ...starRows(pageHere()),
      { kind: "act", id: "menu", title: "The menu", tone: "civic", act: "menu" },
      ...(parts.place().open ? [/** @type {Row} */ ({ kind: "act", id: "home", title: "Go Home", tone: "civic", act: "home" })] : []),
      ...(device !== "pad" ? [] : [/** @type {Row} */ ({ kind: "act", id: "buttons", title: "What every button does", tone: "stone", act: "buttons" })]),
    ];
    openDrawer("sheet", words?.title ?? parts.place().title, rows);
  };

  /** @param {string} id */
  const openPageSheet = (id) => {
    const item = menu?.sections.flatMap((one) => one.items).find((one) => "open" in one.do && one.do.open === id);
    if (item === undefined || open === null) return;
    const from = open.section;
    openDrawer("sheet", item.title, [{ kind: "act", id: `open-${id}`, title: "Open it", tone: "next", act: `open:${id}` }, ...starRows({ id, title: item.title, starred: item.star === true })]);
    if (open !== null) /** @type {NonNullable<typeof open>} */ (open).from = from ?? "";
  };

  const openButtons = () => {
    const place = parts.place();
    const at = current();
    const words = at === null ? null : parts.words(at);
    const placed = placesUp() !== null;
    /** @type {Record<string, string>} */
    const here = { pick: words === null || words.now !== undefined ? "Choose what's highlighted" : words.choose, close: goesBack() ? "Back" : place.page === "home" ? "Nothing: you're on Home" : "Nothing just now", home: "Go Home", "tell-me-more": parts.more() ?? "Ask Jarvis what this page is", "all-of-it": placed ? "Your inbox, and everything else" : "Everything you can do with it", "what-buttons-do": "This list", menu: "The menu", "next-page": "Next page", "previous-page": "Previous page", "next-tab": placed ? "The next place" : place.tabs > 1 ? "Next tab" : "Next page", "previous-tab": placed ? "The place before" : place.tabs > 1 ? "Previous tab" : "Previous page", talk: "Hold to talk to Jarvis", "stop-talking": "Stop Jarvis talking" };
    const driving = device === "pad" && parts.driven?.() === true ? [{ glyph: "While you drive", says: "A, the sticks and the triggers are the robot's. B or Y leaves" }] : [];
    const lines = [...driving, ...buttonLines(byNow() ?? usualBy, (move) => here[move] ?? null)];
    openDrawer("buttons", "What the buttons do here", lines.map((line, i) => ({ kind: "heading", id: `line-${i}`, title: `${line.glyph}\t${line.says}` })));
  };

  /** @param {number | null} press */
  const pickRow = (press) => {
    if (open === null) return;
    if (open.kind === "buttons") return shut();
    const row = open.rows.find((one) => one.id === open?.at);
    if (row === undefined || !canPick(row)) return nothing("nothing to choose", "There's nothing to choose here yet");
    if (row.kind === "section") {
      Object.assign(open, { section: row.id, at: null, scroll: 0 });
      fill();
      return;
    }
    if (row.kind === "item") return doIt(row.item.do, row.title, press);
    if (row.kind !== "act") return;
    const page = row.id.replace(/^(?:star|open)-/, "");
    if (row.act === "star" || row.act === "unstar") {
      askHub({ press, star: page, on: row.act === "star" }, "", row.act === "star" ? "Kept in favourites" : "Out of favourites", askMenuAgain);
      return backInDrawer();
    }
    if (row.act.startsWith("open:")) return doIt({ open: page }, open.title, press);
    if (row.act.startsWith("run:")) return doIt({ run: row.act.slice(4) }, row.title, press);
    if (row.act === "menu") return openMenu();
    if (row.act === "here") return openSheet();
    if (row.act === "buttons") return openButtons();
    shut();
    if (row.act === "choose") choose(press);
    else if (row.act === "more") parts.tellMore();
    else if (row.act === "home") askHub({ press, home: true }, "");
  };

  const backInDrawer = () => {
    if (open === null) return;
    if (open.kind === "sheet" && open.from !== null) {
      const section = open.from === "" ? null : open.from;
      const at = open.rows[0]?.id.replace(/^open-/, "") ?? "";
      openMenu();
      if (open !== null) Object.assign(open, { section, at: `${section === null ? "fav" : "page"}-${at}` });
      return fill();
    }
    if (open.kind === "menu" && open.section !== null) {
      Object.assign(open, { at: open.section, section: null, scroll: 0 });
      return fill();
    }
    shut();
  };

  /** @returns {string} */
  const chooses = () => (device === "remote" ? "OK" : device === "touch" ? "A tap" : (buttonFor(byNow() ?? usualBy, ["pick"]) ?? "Choose"));

  /** @param {StepDo} what @param {number | null} press */
  const inDrawer = (what, press) => {
    if (open === null) return;
    if (open.kind === "menu" && open.section === null && inPanel() !== null) {
      if (what === "up" || what === "down" || what === "left" || what === "right") open.at = panelBeside(open.rows, open.at, what);
      else if (what === "choose") pickRow(press);
      else if (what === "buttons") openButtons();
      else if (what !== "more") shut();
      return;
    }
    if (["up", "down", "right", "all"].includes(what) && open.kind !== "buttons" && !open.rows.some(canPick)) return nothing("nothing to choose", "There's nothing to choose here yet");
    if (what === "up" || what === "down") {
      const was = open.at;
      open.at = rowBeside(open.rows, open.at, what === "down" ? 1 : -1);
      if (open.kind !== "buttons" && open.at === was) return say("That's the only one here");
      if (open.kind === "buttons") open.scroll += what === "down" ? 80 : -80;
      return;
    }
    if (what === "right") return void (open.rows.find((one) => one.id === open?.at)?.kind === "section" ? pickRow(press) : open.kind === "buttons" ? undefined : say(`${chooses()} chooses it`));
    if (what === "left") return void (open.kind === "menu" && open.section !== null ? backInDrawer() : device === "remote" ? say("Back puts this away") : shut());
    if (what === "choose") return pickRow(press);
    if (what === "back") return backInDrawer();
    if (what === "menu") return open.kind === "menu" ? shut() : openMenu();
    if (what === "buttons") return open.kind === "buttons" ? shut() : openButtons();
    if (what === "all") {
      if (open.kind !== "menu") return shut();
      const row = open.rows.find((one) => one.id === open?.at);
      if (row?.kind === "item" && "open" in row.item.do) return openPageSheet(row.item.do.open);
      return say(`${chooses()} chooses it`);
    }
    if (what === "more") say("That's for a page: put the menu away first");
  };

  /** @param {string} id @param {boolean} yes */
  const answer = (id, yes) => {
    if (yes && askNowIs()?.can !== true) return;
    if (yes && parts.now() - askShownAt < askGraceMs) return say("Press it again for yes: that one came too soon");
    waiting = true;
    void parts.answer?.(id, yes).then(
      (got) => {
        waiting = false;
        const words = /** @type {{ said?: unknown } | null} */ (got.body)?.said;
        if (got.status >= 200 && got.status < 300) say(typeof words === "string" ? words : yes ? "Told him yes" : "Told him no", "yes");
        else nothing("hub said no", errorOf(got.body) ?? "The hub couldn't tell him just now");
        paint();
      },
      () => {
        waiting = false;
        nothing("hub said no", "The hub isn't answering");
        paint();
      },
    );
  };

  /** @param {StepDo} what @param {number | null} press @returns {boolean} */
  const inPlaces = (what, press) => {
    const up = placesUp();
    if (up === null) return false;
    if (/** @type {readonly string[]} */ (ways).includes(what)) moveInPlaces(up, /** @type {Way} */ (what));
    else if (what === "choose") chooseInPlaces(up, press);
    else if (what === "back") backInPlaces(press);
    else if (what === "all") openMenu();
    else return false;
    return true;
  };

  /** @param {StepDo} what @param {{ press: number | null, device: Device, name?: string, away?: boolean, here?: boolean }} from */
  const press = (what, from) => {
    const now = parts.now();
    if (from.here === true && heardTwice("pad", what)) return;
    if (from.device === "remote" && heardTwice("remote", what)) return;
    if (parts.locked?.() === true) return;
    const wasLit = lit(now);
    device = from.device;
    usedAt = now;
    if (from.device === "remote") remoteAt = now;
    if (from.here === true) padAt = now;
    said = said !== null && waiting ? said : null;
    if (now - menuAskedAt > menuEveryMs) askMenu();
    if (from.here === true && parts.answer !== undefined && askShown !== "" && askShown === askNowIs()?.id && (what === "choose" || what === "back")) answer(askShown, what === "choose");
    else if (what === "used") {
      if (from.away === true) shut();
      if (from.name !== undefined) say(from.name, "yes", from.name.length > longSaid ? longSayMs : 1_800);
    } else if (what === "lb" || what === "rb") {
      shut();
      const up = placesUp();
      spot = up !== null && byNunchuk() ? { kind: "place", key: up.at } : null;
      if (up !== null) besidePlace(up, what === "lb" ? -1 : 1);
    } else if (open !== null) {
      inDrawer(what, from.press);
      const up = placesUp();
      if (open === null && up !== null && spot === null && byNunchuk() && (what === "back" || what === "menu")) spot = { kind: "place", key: up.at };
    }
    else if (inPlaces(what, from.press)) keepLit();
    else if (/** @type {readonly string[]} */ (ways).includes(what)) move(/** @type {Way} */ (what));
    else if (what === "choose") {
      if (wasLit) choose(from.press);
      else settle();
    } else if (what === "back") back(from.press);
    else if (what === "more") more();
    else if (what === "all") openSheet();
    else if (what === "menu") openMenu();
    else if (what === "buttons") openButtons();
    parts.used();
    paint();
  };

  const paintDrawer = () => {
    const on = open !== null;
    if (drawer.hidden === on) drawer.hidden = !on;
    if (shade.hidden === on) shade.hidden = !on;
    parts.box.classList.toggle("ct-open", on);
    if (open === null) return;
    const now = open;
    const key = `${now.kind}/${now.section ?? ""}/${now.title}/${placesUp()?.mails?.count ?? ""}/${JSON.stringify(now.rows.map((row) => [row.id, row.title, row.line, row.go, row.kind === "item" && row.item.star === true]))}`;
    if (drawer.dataset.shown !== key) {
      drawer.dataset.shown = key;
      drawer.classList.toggle("ct-wide", now.kind === "buttons");
      drawer.classList.toggle("ct-panel", placesUp() !== null);
      parts.box.classList.toggle("ct-placed", placesUp() !== null);
      const needs = now.rows.filter((row) => row.id.startsWith("need-")).length;
      const count = now.section === null && needs > 0 ? (placesUp()?.mails?.count ?? needs) : 0;
      drawerCount.textContent = count === 0 ? "" : `${count} thing${count === 1 ? "" : "s"}`;
      drawer.setAttribute("aria-label", placesUp() === null ? "The wall's menu" : "Inbox, lights, music and the rest of the menu");
      drawerTitle.textContent = now.title;
      drawerList.replaceChildren(
        ...now.rows.map((row) => {
          const [glyph, words] = now.kind === "buttons" ? row.title.split("\t") : ["", row.title];
          const one = made("div", `ct-row ct-${row.kind}`);
          one.dataset.row = row.id;
          if (now.kind === "buttons") one.append(made("span", "ct-glyph", glyph), made("span", "ct-name", words));
          else {
            if (row.tone !== undefined) one.style.setProperty("--ct-tint", lookColours[row.tone] ?? lookColours.soft);
            if (row.need === true) one.classList.add("ct-need");
            if (row.tail === true) one.classList.add("ct-tail");
            if (row.band !== undefined) one.classList.add(`ct-band-${row.band}`);
            if (row.thumb === "clock") one.append(made("span", "ct-clock"));
            else if (row.thumb !== undefined) {
              const canvas = made("canvas", "ct-thumb");
              canvas.dataset.thumb = row.thumb;
              one.append(canvas);
            }
            if (row.line === undefined) one.append(made("span", "ct-name", words));
            else {
              const both = made("span", "ct-name");
              both.append(made("span", "ct-what", words), made("span", "ct-line", row.line));
              one.append(both);
            }
            if (row.go !== undefined) one.append(made("span", "ct-go", row.go));
            if (row.kind === "section" && row.band === undefined) one.append(made("span", "ct-in-mark", "›"));
            if (row.kind === "item" && row.item.star === true && now.section !== null) one.append(made("span", "ct-star", "★"));
          }
          return one;
        }),
      );
      parts.places?.draw?.(drawerList);
    }
    for (const child of drawerList.children) child.classList.toggle("ct-on", /** @type {HTMLElement} */ (child).dataset.row === now.at && now.kind !== "buttons");
    const at = /** @type {HTMLElement | undefined} */ ([...drawerList.children].find((child) => child.classList.contains("ct-on")));
    const room = drawerRoom.offsetHeight;
    const all = drawerList.offsetHeight;
    now.scroll = at === undefined ? Math.max(0, Math.min(Math.max(0, all - room), now.scroll)) : scrolledTo(at.offsetTop, at.offsetHeight, room, all, now.scroll);
    const want = `translateY(${-Math.round(now.scroll)}px)`;
    if (drawerList.style.transform !== want) drawerList.style.transform = want;
    drawerRoom.classList.toggle("ct-above", now.scroll > 4);
    drawerRoom.classList.toggle("ct-below", now.scroll < all - room - 4);
  };

  const paintRing = () => {
    const now = parts.now();
    const target = open === null && leads() && lit(now) ? current() : null;
    if (target === null) {
      if (!ring.hidden) ring.hidden = true;
      ringShown = "";
      return;
    }
    const { left, top, width, height } = target.box;
    const key = `${Math.round(left)} ${Math.round(top)} ${Math.round(width)} ${Math.round(height)}`;
    const first = ring.hidden;
    if (key === ringShown && !first) return;
    ringShown = key;
    if (first) ring.classList.add("ct-jump");
    ring.style.transform = `translate(${Math.round(left - ringPad)}px, ${Math.round(top - ringPad)}px)`;
    ring.style.width = `${Math.round(width + ringPad * 2)}px`;
    ring.style.height = `${Math.round(height + ringPad * 2)}px`;
    if (first) {
      ring.hidden = false;
      void ring.offsetWidth;
      ring.classList.remove("ct-jump");
    }
  };

  const leads = () => lead || parts.now() - Math.max(remoteAt, padAt) < litMs;

  /** @returns {import("./wall-controls.js").Lit | null} */
  const litNow = () => {
    if (!leads() || !lit(parts.now()) || parts.locked?.() === true) return null;
    const row = open?.rows.find((one) => one.id === open?.at);
    if (open !== null) return row === undefined || !canPick(row) ? null : { words: row.title };
    const at = current();
    if (at === null || (parts.place().opening && at.kind !== "place" && at.kind !== "page")) return null;
    const { title, page } = parts.words(at);
    return page !== undefined ? { page } : title === "" ? null : { words: title };
  };

  const hideStrip = () => {
    if (!strip.hidden) strip.hidden = true;
    stripShown = "";
  };

  const paintStrip = () => {
    const now = parts.now();
    if (said !== null && now >= said.until) said = null;
    const question = askNowIs();
    const askNow = question !== null && leads() && padUsed();
    if (askNow && question?.id !== askShown) said = null;
    const on = askNow || said !== null || (placesUp() === null && ((leads() && now - usedAt < stripMs) || (open !== null && lit(now))));
    if (!on) return hideStrip();
    const at = open === null ? current() : null;
    const words = at === null ? null : parts.words(at);
    const row = open?.rows.find((one) => one.id === open?.at);
    const place = parts.place();
    const robots = device === "pad" && parts.driven?.() === true;
    const hints = askNow
      ? hintsFor({ device: "pad", by: byNow(), choose: question?.can === true ? "Yes" : null, back: "No", more: null, all: false, menu: false })
      : open !== null
        ? hintsFor({ device, by: byNow(), choose: open.kind === "buttons" ? "Done" : row === undefined || !canPick(row) ? null : row.kind === "section" ? "Open" : row.kind === "item" && "run" in row.item.do ? "Do it" : row.kind === "act" && !row.act.startsWith("open:") ? "Do it" : "Open", back: (open.kind === "menu" && open.section !== null) || (open.kind === "sheet" && open.from !== null) ? "Back" : "Close", more: null, all: open.kind === "menu" && row?.kind === "item" && "open" in row.item.do, menu: false })
        : hintsFor({ device, by: byNow(), choose: robots || words === null || words.now !== undefined ? null : words.choose, back: goesBack() && cIsBack() ? "Back" : null, more: at?.kind === "more" && !robots ? null : parts.more(), all: !robots, menu: true });
    const text = askNow && question?.can !== true ? "A button can’t say yes to this one" : (said?.text ?? "");
    if (text === "" && hints.length === 0) return hideStrip();
    const key = JSON.stringify([text, said?.tone, hints]);
    if (key !== stripShown) {
      stripShown = key;
      stripSaid.textContent = text;
      stripSaid.hidden = text === "";
      strip.classList.toggle("ct-no", text !== "" && said?.tone === "no");
      stripHints.replaceChildren(...(text.length > mostBeside && !askNow ? [] : hints).map((hint) => {
        const one = made("span", "ct-hint");
        one.append(made("span", "ct-key", hint.glyph), made("span", "ct-label", hint.label));
        return one;
      }));
    }
    strip.classList.toggle("ct-ask", askNow);
    if (strip.hidden) strip.hidden = false;
  };

  const paint = () => {
    if (open !== null && (open.over !== parts.place().page || !leads() || !lit(parts.now()))) shut();
    if (lit(parts.now())) settle();
    else if (placesUp() !== null) spot = null;
    paintDrawer();
    paintRing();
    paintStrip();
    if (guessed && !lookingAgain && lit(parts.now()) && parts.now() - guessedAt < lookAgainMs) {
      lookingAgain = true;
      parts.later(() => {
        lookingAgain = false;
        paint();
      }, 40);
    }
    const question = askNowIs();
    const shown = question !== null && leads() && padUsed() && !strip.hidden ? question.id : "";
    if (shown !== askShown) {
      askShown = shown;
      askShownAt = parts.now();
      parts.changed("now");
    }
    const litIs = litQuery(litNow());
    if (litIs !== litShown) {
      litShown = litIs;
      parts.lit?.();
    }
  };

  return {
    /** @param {unknown} view @param {{ said: string, leftMs: number } | null} [refused] @returns {boolean} */
    take(view, refused = null) {
      if (!isControls(view)) {
        lead = false;
        asked = null;
        return false;
      }
      const steps = freshSteps(seen, view);
      lead = view.lead;
      if (!lead && parts.now() - Math.max(remoteAt, padAt) > ownLeadMs) remoteAt = padAt = -Infinity;
      if (view.by !== undefined) by = view.by;
      asked = view.ask ?? null;
      const last = steps.at(-1)?.n ?? (seen !== null && seen.boot === view.boot && view.lead ? Math.max(seen.n, view.n) : view.n);
      seen = { boot: view.boot, n: last };
      if (view.lead && menu === null && menuAskedAt === -Infinity && by !== null) askMenu();
      for (const step of steps) if (step.do === "used" || by?.kind === "touch" || !heardTwice("hub", step.do)) press(step.do, { press: step.n, device: by?.kind === "touch" ? "touch" : "pad", name: step.name, away: step.away });
      if (refused !== null && leads()) say(refused.said, "no", refused.leftMs);
      return steps.length > 0;
    },
    press,
    /** @param {{ x: number, y: number }} point @returns {boolean} */
    click(point) {
      if (open !== null || parts.locked?.() === true || parts.place().opening) return false;
      const spots = inPicture();
      const under = bubbleFor(point, spots.map((one) => one.box), 0);
      if (under === null) return false;
      const { now: already, say: line } = parts.words(spots[under]);
      const page = already === undefined && line === undefined ? parts.tap(spots[under]) : null;
      if (already !== undefined) say(already);
      else if (line !== undefined) onceTapped(line, () => askHim(line, null));
      else if (page !== null) askHub({ press: null, open: page }, placesUp() === null ? "Opening" : "");
      parts.used();
      paint();
      return true;
    },
    /** @param {string} id @param {boolean} aside */
    goes(id, aside) {
      const failed = () => parts.places?.refused();
      if (id === "home") askHub({ press: null, home: true }, "", "", undefined, failed);
      else askHub({ press: null, open: id, ...(aside ? { aside: true } : {}) }, "", "", undefined, failed);
    },
    /** @param {string} id */
    asksHim(id) {
      onceTapped(id, () => askHub({ press: null, say: id, tap: true }, "Asking him"));
      paint();
    },
    paint,
    shut,
    /** @param {string} text */
    say(text) {
      say(text);
      usedAt = parts.now();
      paint();
    },
    /** @returns {{ step: number | null, usedMs: number | null, drawer: string | null, on: string | null, ask: string | null, lit: import("./wall-controls.js").Lit | null, places: boolean }} */
    tells: () => ({ step: seen?.n ?? null, usedMs: Math.max(remoteAt, padAt) === -Infinity ? null : Math.max(0, Math.round(parts.now() - Math.max(remoteAt, padAt))), drawer: open === null ? null : open.kind, on: open?.kind === "menu" ? open.at : null, ask: askShown === "" || askShown !== asked?.id ? null : askShown, lit: litNow(), places: placesUp() !== null }),
    /** @returns {string} */
    urgent: () => `${open?.kind ?? ""}/${askShown}`,
    holding: () => open !== null || parts.now() - usedAt < holdDrawMs,
    leading: leads,
    told: () => lead,
    drawn: () => open !== null,
    usedAt: () => usedAt,
    spot: () => spot,
    asking: askNowIs,
    /** @param {{ id: string, can: boolean } | null} question */
    asks(question) {
      if (question?.id === ownAsk?.id && question?.can === ownAsk?.can) return;
      ownAsk = question;
      paint();
    },
    /** @param {By | null} next */
    own(next) {
      ownBy = next;
    },
    /** @param {Spot | null} other */
    on: (other) => sameSpot(spot, other),
    forget() {
      menu = null;
      menuAskedAt = -Infinity;
      shut();
      drawerList.replaceChildren();
      delete drawer.dataset.shown;
      asked = null;
      spot = null;
      lastBox = null;
      said = null;
      remembered.clear();
      usedAt = -Infinity;
      paint();
    },
  };
}
