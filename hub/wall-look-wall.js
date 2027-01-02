// @ts-check
import { heldTurn, keptLook, leaveKeyOf, lookFor, momentOf, standbyPage, talkingNow } from "./wall-look.js";
import { londonDayOf } from "./wall-fireflies.js";
import { lookFiles, lookPages } from "./wall-look-pages.js";
import { facing, stepPicked, stepsByPhone } from "./wall-look-places.js";
import { keptAnswerMs } from "./wall-look-feed.js";
import { createLookShow } from "./wall-look-show.js";
import { ringPage } from "./wall-look-phone.js";
import { askingNow, talkPage } from "./wall-look-talk.js";
import { timerHome } from "./wall-look-timer.js";
import { createBenchTurn } from "./wall-bench-turn.js";
import { tellTab } from "./wall-opened.js";
import { isLowPower } from "./wall-low-power.js";
import { isLookDrawer } from "./wall-preact.js";
import { showTiny, tinyUp } from "./wall-tiny.js";
import { driveUp, showDrive } from "./wall-drive.js";
import { mazePage, mazeUp, showMaze } from "./wall-maze.js";

/** @typedef {import("./wall-cards.js").Opened} Opened */
/** @typedef {import("./wall-logic.js").WallPicture} WallPicture */
/** @typedef {import("./wall-logic.js").JarvisView} JarvisView */
/**
 * @typedef {{
 *   picture: WallPicture | null, pictureAt: number, jarvis: JarvisView | null, jarvisAt: number, connected: boolean, opened: Opened | null,
 *   locked: boolean, resting: boolean, bedtime: boolean, reduced: boolean, clock: string,
 *   timer: { text: string, due: string, from: string } | null, hubNow: number,
 *   said: { who: string, text: string, colour: string } | null, hint: string | null, under?: "up" | "coming" | "failed" | null,
 * }} WallNow
 * @typedef {{
 *   touching: boolean, search: string,
 *   views: () => unknown,
 *   fetch: (address: string) => Promise<{ status: number, body: unknown }>,
 *   post: (address: string, body: Record<string, unknown>) => void,
 *   goes?: (id: string, aside: boolean) => void, mail?: () => void, says?: (id: string) => void,
 *   again: () => void, now: () => number, missing?: () => boolean, held?: () => boolean, menu?: () => boolean, failed?: (page: string, how: "not drawn" | "not read") => void,
 * }} WallLookParts
 */

const fullTurn = Math.PI * 2;
const turnedPages = ["robots", "printer"];
export const pageAskPath = "/api/wall/page";
export const stepPath = "/api/guides/open/move";

/** @param {string} id @param {Opened | null} opened @returns {string} */
const keyOf = (id, opened) => `${id}@${opened?.seenAt ?? 0}`;

/** @param {string} id @returns {HTMLElement} */
function part(id) {
  return /** @type {HTMLElement} */ (document.getElementById(id));
}

/** @returns {Promise<unknown>} */
function fontsIn() {
  if (document.fonts === undefined) return Promise.resolve();
  return Promise.all([500, 600, 700].flatMap((weight) => [document.fonts.load(`${weight} 40px "Chakra Petch"`), document.fonts.load(`${weight} 40px "Sora"`)]));
}

/** @returns {Storage} */
function stored() {
  return window.localStorage;
}

/** @returns {Pick<Storage, "getItem" | "setItem" | "removeItem">} */
function storage() {
  try {
    return stored();
  } catch {
    return { getItem: () => null, setItem: () => undefined, removeItem: () => undefined };
  }
}

/** @param {unknown} jarvis @returns {{ tab: string, ageMs: number } | null} */
function homeTabOf(jarvis) {
  const one = /** @type {{ homeTab?: { tab?: unknown, ageMs?: unknown } | null } | null} */ (jarvis)?.homeTab;
  return one !== null && one !== undefined && typeof one.tab === "string" && typeof one.ageMs === "number" ? { tab: one.tab, ageMs: one.ageMs } : null;
}

/** @param {unknown} jarvis @returns {Record<string, unknown> | null} */
function ringingOf(jarvis) {
  const one = /** @type {{ ringing?: unknown } | null} */ (jarvis)?.ringing;
  return typeof one === "object" && one !== null && !Array.isArray(one) ? /** @type {Record<string, unknown>} */ (one) : null;
}

/** @param {string} search @returns {boolean} */
export function fitAsked(search) {
  return new URLSearchParams(search).get("fit") === "on";
}

/** @param {WallLookParts} parts */
export function createWallLook(parts) {
  const box = part("look");
  const stage = part("stage");
  const kept = keptLook(parts.search, storage());
  const wake = () => parts.again();
  const show = createLookShow({
    box,
    canvas: /** @type {HTMLCanvasElement} */ (part("look-canvas")),
    holder: part("look-frame"),
    views: () => {
      const views = parts.views();
      return isLookDrawer(views) ? Promise.resolve(views) : Promise.reject(new Error("not here yet"));
    },
    pages: lookPages,
    reload: (id, tries) => import(`${lookFiles[id]}?r=${tries}`),
    ask: parts.fetch,
    storage: storage(),
    now: parts.now,
    frame: (run) => requestAnimationFrame(run),
    cancel: (id) => cancelAnimationFrame(id),
    makeCanvas: (wide, tall) => Object.assign(document.createElement("canvas"), { width: wide, height: tall }),
    visible: () => !document.hidden && !tinyUp(show.now()) && !driveUp(show.now()),
    held: () => parts.held?.() === true,
    picked: (page, tab) => {
      if (!stepsByPhone.includes(page)) return void tellTab(page, tab, { touching: parts.touching });
      const step = stepPicked(show.now()?.tabs ?? [], tab);
      if (parts.touching && step >= 0) parts.post(stepPath, { to: "step", step });
    },
    again: wake,
    fonts: fontsIn,
    failed: (page, how) => parts.failed?.(page, how),
    later: (run, ms) => setTimeout(run, ms),
    unlater: (timer) => clearTimeout(timer),
    places: true,
    screen: () => (fitAsked(parts.search) ? Math.min(window.innerWidth / 1280, window.innerHeight / 720) * (window.devicePixelRatio || 1) : 0),
    goes: parts.touching ? (id) => parts.post(pageAskPath, { page: id, by: "wand" }) : parts.goes,
    mail: parts.mail,
    says: parts.says,
    ...(parts.touching ? { opens: (/** @type {string} */ id) => parts.post(pageAskPath, { page: id, by: "wand" }) } : {}),
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) show.stage?.again();
  });
  window.addEventListener("resize", wake);
  if (!parts.touching) {
    box.addEventListener("click", (event) => {
      if (!covering || !tinyUp(show.now())) return;
      event.stopPropagation();
      if (event.detail < 2) show.beside(-1);
    }, true);
  }

  /** @type {"old" | "new"} */
  let look = lookFor({ picture: null, asked: parts.search, kept });
  let wantedAt = -Infinity;
  let covering = false;
  let spin = 0;
  let zoom = 1;
  /** @type {{ yaw: number, pitch: number, zoom: number } | null} */
  let turned = null;
  let turnedFor = "";
  const benchTurn = createBenchTurn({
    ask: (address) => parts.fetch(address),
    wait: (run, ms) => void setTimeout(run, ms),
    turned: wake,
    stepped: () => {
      show.feed.again();
      wake();
    },
  });
  const thingTurn = createBenchTurn({ ask: (address) => parts.fetch(address), wait: (run, ms) => void setTimeout(run, ms), turned: wake, stepped: () => undefined, of: "thing" });
  let putAway = "";
  let morningWas = "";
  let backs = -1;
  let leaveUp = "";
  let leavePut = "";

  /** @param {number} turns @returns {boolean} */
  const spinTo = (turns) => {
    if (!covering) return false;
    spin = turns * fullTurn;
    turned = heldTurn({ yaw: spin, pitch: 0, zoom });
    wake();
    return true;
  };

  let mazeCalm = false;
  let mazeGuest = false;
  const mazeParts = { fetch: parts.fetch, calm: () => mazeCalm, guest: () => mazeGuest, watching: parts.touching, saved: () => {
    show.feed.again();
    wake();
  }, busy: () => parts.menu?.() === true };

  /** @returns {"old" | "new"} */
  const lookNow = () => (show.feed.homeNone() ? "old" : look);

  const supposed = () => lookFor({ picture: { look: "new" }, asked: parts.search, kept });

  const worn = () => lookNow() === "new" && (show.ready() || parts.missing?.() !== true);

  /** @param {Opened} opened @returns {{ id: string, tab?: string | null, what?: string | null }} */
  const asked = (opened) => opened.page.asked ?? opened.page;

  return {
    /** @param {WallPicture} picture */
    took(picture) {
      look = lookFor({ picture, asked: parts.search, kept });
      if (lookNow() === "new") Object.assign(picture, { weatherTop: "off", sky: false });
    },
    look: lookNow,
    asked: supposed,
    suppose() {
      look = supposed();
    },
    worn,
    /** @param {Opened | null} opened @returns {boolean} */
    under(opened) {
      return opened !== null && worn() && !facing(asked(opened), { look: "new", none: show.none(asked(opened).id, keyOf(asked(opened).id, opened)) }).look;
    },
    /**
     * @param {Opened | null} opened
     * @param {unknown} [view]
     * @returns {Opened | null}
     */
    placed(opened, view) {
      if (opened === null) return null;
      let page = asked(opened);
      const sent = /** @type {{ page?: { id: string, ageMs: number, tab?: unknown, what?: unknown } | null } | undefined} */ (view)?.page;
      let base = opened;
      if (!opened.here && sent !== undefined && sent !== null && sent.id === page.id && (sent.tab ?? null) !== (page.tab ?? null)) {
        page = { ...page, tab: typeof sent.tab === "string" ? sent.tab : null };
        base = { ...opened, page: { ...opened.page, ageMs: sent.ageMs - Math.max(0, parts.now() - opened.seenAt), ...(opened.page.asked === undefined ? { tab: page.tab } : {}) } };
      }
      const face = facing(page, { look: lookNow(), none: show.none(page.id, keyOf(page.id, opened)) });
      if (face.id === opened.page.id && base === opened) return opened;
      const { asked: _was, ...plain } = base.page;
      return { ...base, page: face.id === page.id ? { ...plain, id: page.id, tab: page.tab } : { ...plain, id: face.id, asked: page } };
    },
    /** @param {WallNow} at @returns {boolean} */
    render(at) {
      const now = parts.now();
      const page = at.opened === null ? null : asked(at.opened);
      const under = at.under ?? null;
      const ringing = at.connected ? ringingOf(at.jarvis) : null;
      const ring = ringing === null ? null : ringPage({ ...ringing, sinceMs: now - at.jarvisAt }, now);
      const ours = page !== null && (facing(page, { look: lookNow(), none: show.none(page.id, keyOf(page.id, at.opened)) }).look || (under !== null && (under !== "up" || ring !== null)));
      document.body.classList.toggle("lk-behind", under !== null);
      const wanted = !at.locked && (page === null ? lookNow() === "new" : ours);
      if (!wanted) {
        wantedAt = -Infinity;
        covering = false;
        benchTurn.open(false);
        thingTurn.open(false);
        show.update(at.locked ? lockedNow : null);
        if (!at.locked && look === "new") show.feed.follow({ id: null, tab: null, home: true });
        stage.classList.toggle("lk-on", false);
        showTiny(box, false);
        showDrive(box, false);
        showMaze(box, false, mazeParts);
        return false;
      }
      if (wantedAt === -Infinity) wantedAt = now;
      const guest = at.picture?.mode === "guest";
      const stale = now - at.pictureAt >= keptAnswerMs;
      const bedtime = at.bedtime && !(stale && daylight(at.clock));
      const home = show.feed.home();
      const activity = at.connected ? (at.jarvis?.activity ?? null) : null;
      const talk = talkingNow(activity) && at.jarvis?.running === true ? talkPage({ ...at.jarvis, sinceMs: now - at.jarvisAt }, now) : null;
      const date = at.picture === null ? "" : londonDayOf(at.picture.at);
      const phase = at.picture?.morning?.phase === "over" ? "up" : (at.picture?.morning?.phase ?? "");
      const morningKey = home?.morning === null || home === null ? "" : `${date}/${phase}`;
      const upNow = phase === "up";
      if (morningKey !== "") morningWas = morningKey;
      const seenBacks = Number(/** @type {any} */ (at.jarvis)?.backs ?? -1);
      const backed = backs !== -1 && seenBacks > backs;
      if (upNow && morningKey !== "" && (page !== null || home?.leave || backed)) putAway = morningKey;
      leaveUp = home?.leave ? `${date}/${leaveKeyOf(home.leave)}` : "";
      if (leaveUp !== "" && covering && show.now()?.page === "leave" && backed) leavePut = leaveUp;
      backs = seenBacks;
      const moment = momentOf({ locked: false, ringing: ring !== null, opened: page !== null, activity: talk === null ? null : activity, showing: false, morning: morningKey !== "" && putAway !== morningKey, leave: leaveUp !== "" && leaveUp !== leavePut, resting: at.resting, bedtime, guest });
      const asleep = moment === "standby" || (moment === "night" && !home?.night);
      const city = at.picture?.cityStandby === true && !guest;
      const local = moment === "ringing" ? ring : moment === "talk" ? talk : asleep ? standbyPage(home, { day: stale ? "" : (at.picture?.day ?? ""), clock: at.clock, city, night: moment === "night" }) : null;
      const tab = homeTabOf(at.jarvis);
      const key = page === null ? moment : `page/${page.id}/${at.opened?.seenAt ?? 0}`;
      if (key !== turnedFor) {
        turnedFor = key;
        spin = 0;
        zoom = 1;
        turned = null;
      }
      benchTurn.open(moment === "page" && page?.id === "bench");
      thingTurn.open(moment === "page" && page !== null && turnedPages.includes(page.id));
      const dim = bedtime || moment === "standby" || moment === "night";
      const asks = at.connected && moment !== "talk" ? askingNow(at.jarvis) : null;
      show.update({
        moment,
        open: page === null || moment !== "page" ? null : { id: page.id, tab: page.tab ?? null, key: keyOf(page.id, at.opened), title: at.opened?.page.title, ...(under === null ? {} : { old: { failed: under === "failed" } }) },
        gone: !at.connected || at.picture === null,
        homeTab: tab === null ? null : { tab: tab.tab, at: at.jarvisAt - tab.ageMs },
        said: asks !== null ? { text: asks.text, ageMs: (at.jarvis?.saidAgeMs ?? 0) + Math.max(0, now - at.jarvisAt), colour: at.said?.who === "him" ? at.said.colour : "", asks: true, hint: asks.hint ?? saysOf(at.hint) } : at.said === null && at.hint === null ? null : moment === "talk" ? (at.hint === null ? null : { text: "", ageMs: 0, colour: at.said?.colour ?? "", hint: saysOf(at.hint) }) : { ...saidNow(at, now), hint: saysOf(at.hint) },
        clock: asleep && !city && show.drawn("standby") ? "" : at.clock,
        still: at.reduced || isLowPower(at.picture) || bedtime || at.resting,
        reduced: at.reduced,
        dim,
        awake: at.connected && at.jarvis?.running === true && at.jarvis.muted !== true,
        guest,
        local,
        shape: (one) => timerHome(one, at.timer, at.hubNow),
        turn: page?.id === "bench" ? { ...(benchTurn.turn() ?? { yaw: 0, pitch: 32 }), zoom: Math.min(3, (benchTurn.turn()?.zoom ?? 1) * zoom) } : page !== null && turnedPages.includes(page.id) ? thingTurn.turn() : turned,
        spin,
      });
      show.sharp(Math.min(2, Math.max(1, Math.round((globalThis.devicePixelRatio || 1) * 2) / 2)));
      covering = show.shown() && (show.ready() || parts.missing?.() !== true);
      box.hidden = !covering;
      stage.classList.toggle("lk-on", covering);
      showTiny(box, covering && tinyUp(show.now()));
      mazeCalm = at.reduced || isLowPower(at.picture);
      showDrive(box, covering && !guest && driveUp(show.now()), mazeCalm);
      mazeGuest = guest;
      showMaze(box, covering && mazeUp(show.now()), mazeParts, page?.id === mazePage);
      return covering;
    },
    covers: () => covering,
    placesUp: () => (covering && !driveUp(show.now()) ? show.placed() : null),
    waiting: () => wantedAt !== -Infinity && !show.ready(),
    morning: () => covering && show.now()?.page === "morning",
    /** @param {boolean} [all] */
    targets: (all) => (covering && !tinyUp(show.now()) && !driveUp(show.now()) ? show.targets(all) : []),
    /** @param {{ kind: string, key: string }} target @returns {boolean} */
    tap: (target) => covering && show.tap(target),
    held: () => covering && show.turnsIt(),
    turns: () => covering && show.can("turns"),
    zooms: () => covering && show.can("zooms"),
    turned: () => ({ spin: spin / fullTurn, zoom: zoom === 1 ? null : { zoom, x: 0, y: 0 } }),
    /** @param {number} turns */
    twist: (turns) => spinTo(spin / fullTurn + turns),
    spinTo,
    /** @param {number | null} to */
    pinch(to) {
      if (!covering) return false;
      zoom = to === null ? 1 : to;
      turned = heldTurn({ yaw: spin, pitch: 0, zoom });
      wake();
      return true;
    },
    /** @returns {boolean} */
    putsBack: () => covering && (show.putsBack() || show.now()?.page === "morning" || (show.now()?.page === "leave" && leaveUp !== "")),
    /** @returns {boolean} */
    back() {
      if (!covering) return false;
      if (show.now()?.page === "morning") {
        putAway = morningWas;
        wake();
        return true;
      }
      if (show.now()?.page === "leave" && leaveUp !== "") {
        leavePut = leaveUp;
        wake();
        return true;
      }
      return show.back();
    },
    show,
  };
}

/** @type {import("./wall-look-show.js").LookNow} */
const lockedNow = { moment: "locked", open: null, homeTab: null, said: null, clock: "", still: true, reduced: false, dim: true, awake: false, guest: false, local: null, turn: null, spin: 0 };

/** @param {string} clock @returns {boolean} */
function daylight(clock) {
  const hour = Number(clock.slice(0, 2));
  return hour >= 12 && hour < 20;
}

/** @param {string | null} hint @returns {string | null} */
function saysOf(hint) {
  return hint === null ? null : hint.replace(/^say: /, "Say ");
}

/** @param {WallNow} at @param {number} now @returns {{ text: string, ageMs: number, colour: string, quoted: boolean }} */
function saidNow(at, now) {
  const said = at.said;
  if (said === null) return { text: "", ageMs: 0, colour: "", quoted: false };
  const since = now - at.jarvisAt;
  const own = said.who === "him";
  const age = own ? (at.jarvis?.saidAgeMs ?? 0) : (at.jarvis?.heard?.ageMs ?? 0);
  return { text: own && at.jarvis?.activity === "speaking" ? (at.jarvis.said ?? said.text) : said.text, ageMs: age + since, colour: said.colour, quoted: !own };
}
