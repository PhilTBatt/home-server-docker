import type { FastifyPluginAsync } from "fastify";
import type { Features, WallSettings } from "../../config.js";
import { fromJarvis, type Caller } from "../../caller.js";
import { guestUsing, takesFromJarvis } from "./using.js";
import { createJarvisDesk, readReport, type JarvisDesk, type LookUp } from "./jarvis.js";
import { codePattern, createPairWindow, createPairings, pairCookie, pairIdPattern, pairOpenMs, pairingMs, refusedLoggedEvery, type PairWindow, type Pairings } from "./pairing.js";
import type { WallPicture } from "./picture.js";
import type { EventSink } from "../events/feed.js";
import { cardOnlyPages, hiddenLook, isPageBy, isPageSeconds, isPrivate, isPrivateTab, openOnlyPages, outsideTextPages, pageBys, pageIds, pageLongestSeconds, pageShortestSeconds, pageShownMs, privateIdsOf, privateNames, resolvePage, shownMsOf, tabsOf, usualShownMs, wallPages, type PageBy } from "./pages.js";
import { barTabOf, homePage, isUp, listedTabs, nameOf, nameThere, nothingLeft, oldPagesOf, openingTab, pageOf, placeHidden, readsHidden, tabThere, titleOfPlace, titleOfTab, type OpenPlace, type PageParts } from "./places.js";
import { homeTabs, phoneMoment, stationTabs } from "./tabs.js";
import { ringKeptMs, type Ringing } from "./phone-page.js";
import { answeredBodyLimit, type Answered } from "./answered.js";
import { atTheTop, beside, menuTarget, moveCallers, movePhrases, moveShape, noOtherTab, nothingBeside, nothingBesideAt, nothingOpen, readMove, sideTarget, tabMoves, titleOfTarget, trackpadOff, upTarget, type Move } from "./moves.js";
import { notSwiped } from "../wand/wand.js";
import { createJarvisSwitches, type JarvisSwitches } from "./switchboard.js";
import { volumeNames, volumesBodyLimit, volumesCallers, volumesNotTaken, type JarvisVolumes } from "./jarvis-volumes.js";
import type { Tally } from "./security.js";
import { brainBodyLimit, createBrainMaps, type BrainMaps } from "./brain.js";
import type { WeatherTop } from "./weather.js";
import { keptAsPages, keptIds, type BuiltPages } from "./built.js";
import { gapSecondsUsually, leastGapSeconds, mostGapSeconds, mostShowMinutes, mostShowPages, notShowable, readShowAsk, readShowControl, setsView, showBys, showControls, type SlideShow } from "./sets.js";
import { projectPageIds, type ProjectPages, type ProjectRef } from "./projects-r9.js";
import type { Pins } from "./pin.js";
import { folderPages, isFolderId, type FolderPick } from "./folders.js";
import type { Trail } from "./trail.js";
import { readScreen, screenShape, type WallControls } from "../controls/steps.js";

export const nextWaitMs = 20_000;
export const privacyCheckMs = 1_000;
export const wallCookie = "wall_token";
export const wallCookieDays = 365;
export const wallReads = new Set(["GET /wall", "GET /wall/jarvis", "GET /wall/pages/:id", "GET /wall/wand", "GET /wall/bench/look", "GET /events/today", "GET /events/feed", "GET /media/poster/:id", "GET /library/poster/:id", "GET /spotify/cover/:id", "GET /wall/weather", "GET /wall/voice/next", "GET /wall/voice/clip", "GET /wall/loudness", "GET /wall/sky", "GET /wall/look/:page", "GET /wall/room/:layer", "GET /wall/maze"]);
export const notebookPhotoRead = "GET /notebook/photos/:photo";

export function castTalkFor(settings: Pick<WallSettings, "castTalk">, features: Pick<Features, "wall" | "talk">, caller: Caller): boolean {
  return settings.castTalk === true && features.wall && features.talk && (caller === "login" || caller === "hub");
}
export const switchedOff = { error: "The wall is switched off" };
export const notOpenNow = { error: "That page only gives its details while it's open on the wall" };
export const noSuchCode = { error: "No screen is showing that code. Check the code on the screen and try again." };
export const tooManyWrongCodes = { error: "Too many wrong codes, so every screen that was pairing starts again with a new code." };

const bodyLimit = 4 * 1024;
export const pairBodyLimit = 256;
export const wallLogoutBodyLimit = 256;
const quiet = { logLevel: "warn" as const };

export const plainHttpPairing = { error: "Pair at https://hub.home: with LOGIN_GUARD on, pairing over plain http is refused" };
export const jarvisTells = { error: "Only Jarvis, or the hub's token he uses without his own, tells the wall what he's doing, his switches and the brain's summary: the phone's login and the wall's token never do" };
export const pairConfirmers = { error: "A screen is let in from the phone or with the hub's token, never with Jarvis's" };
export const pairingClosed = { error: "Pairing is closed. On your phone, open the hub app, go to Wall, then Screens, and tap Pair a screen." };
export const pairOpeners = { error: "Pairing is opened from the phone or with the hub's token, never with Jarvis's or a screen's" };
export const pairOpenGuest = { error: "Pairing isn't opened while the hub is in guest mode" };
export const pairOpenLocked = { error: "The hub is locked down, so pairing isn't opened" };
export const pairNeedsJson = { error: "Ask for a code with a JSON body, application/json" };
export const noSuchPage = { error: `page must be one of the wall's pages, or one of their tabs: ${pageIds.join(", ")}` };
export const pageGone = { error: "That page isn't on the wall any more" };
export const notRinging = { error: "It isn't ringing. Say find my phone" };
export const noSuchTab = { error: `tab must be one of Home's: ${homeTabs.map((tab) => tab.id).join(", ")}` };
export const dealPattern = /^[a-z0-9-]{1,40}$/;
export const pickWrong = { error: "pick is only for onedeal: one of your searches' ids, from GET /deals/page" };
export const anotherPage = { error: "Another page is up now, so it was left alone" };
export const pageByWrong = { error: `by must be ${pageBys.join(", ")}` };
export const pageSecondsWrong = { error: `seconds must be a whole number from ${pageShortestSeconds} to ${pageLongestSeconds}` };
export const privateInGuest = { error: "That page is private, so it isn't shown while the hub is in guest mode" };
export const noPageDetails = { error: "That page has nothing more than its card on the wall yet, or what it shows is switched off" };
export const answeredOff = { error: "How many questions Jarvis answered isn't taken while the show-off tour is off: it needs WALL_TOKEN in api/.env" };
export const noSuchStation = { error: "You haven't picked that many stations: press the star under a station's board on your phone" };
export const pageSwitchedOff = { error: "That page is switched off, so it isn't opened on the wall" };
export const pageBinned = { error: "That page is binned in page review, so it isn't opened on the wall. Un-bin it from the phone's page review." };
export const pageByCardOnly = { error: "That page opens only when Claude Code or Jarvis sends a card, never by its name" };
export const pageDetailsFailed = { error: "The hub couldn't read that page's details just now" };
export const setsOff = { error: "Page sets are switched off: they need WALL_TOKEN in api/.env" };
export const noShowRunning = { error: "No slideshow is running" };
export const showControlWrong = { error: `do must be ${showControls.join(", ")}, and by ${showBys.join(", ")}` };
export const wallLocked = { error: "The hub is locked down, so the wall stays blank until that's undone" };
export const notAProject = { error: "That isn't one of the projects in PROJECTS, so it has no page" };
export const weatherTopOff = { error: "The weather along the top is switched off: set WALL_WEATHER_TOP to calm or on, with FORECAST_LATITUDE and FORECAST_LONGITUDE set, in api/.env" };

export type PageDetailsAsk = { caller: string | undefined; hidden: (id: string) => boolean; desk: JarvisDesk; now: () => number; pageDetails?: PageParts; warn: (facts: object, line: string) => void };

export const notForJarvis = { error: "That page holds words from outside the house, so its details go to the wall and the phone, never to Jarvis's token" };

export async function readPageDetails(id: string, ask: PageDetailsAsk): Promise<{ code: number; body: unknown }> {
  const place = resolvePage(id);
  if (place === null && id !== phoneMoment) return { code: 404, body: noSuchPage };
  const from = oldPagesOf(id);
  if (ask.caller === "jarvis" && [id, ...from].some((one) => outsideTextPages.includes(one))) return { code: 403, body: notForJarvis };
  if (readsHidden(id, ask.hidden)) return { code: 403, body: privateInGuest };
  if (place !== null && (from.length === 0 || from.some((one) => openOnlyPages.includes(one)))) {
    const open = ask.desk.view(ask.now()).page;
    if (open === null || open.id !== place.page || open.ageMs >= shownMsOf(open)) return { code: 404, body: notOpenNow };
  }
  const read = from.map((one) => ask.pageDetails?.[one]).find((one) => one !== undefined);
  if (read === undefined) return { code: 404, body: noPageDetails };
  try {
    const details = await read();
    return { code: 200, body: { id, at: new Date(ask.now()).toISOString(), details } };
  } catch (error) {
    ask.warn({ page: { id, why: error instanceof Error ? error.message.slice(0, 120) : "no reason given" } }, "a page's details couldn't be read");
    return { code: 502, body: pageDetailsFailed };
  }
}

export const moreShape = { error: "more is yes or no: whether the page this screen has up draws a Tell me more button" };

export type WallDoes = {
  move(move: Move, by: PageBy): Promise<{ code: number; body: object }>;
  open(body: Record<string, unknown>): Promise<{ code: number; body: object }>;
  home(by: PageBy): Promise<{ code: number; body: object }>;
  back(by: PageBy): Promise<{ code: number; body: object }>;
  at(): { open: string | null; tab: string | null; folder: string | null; since?: number | null; more?: boolean | null };
};

export const wall: FastifyPluginAsync<{ features: Features; settings: WallSettings; guard?: boolean; desk?: JarvisDesk; pairings?: Pairings; pairWindow?: PairWindow; locked?: () => boolean; presence?: () => { moved: number; empty: boolean } | null; picture?: () => Promise<WallPicture>; pictureDrawn?: (at: number) => void; now?: () => number; waitMs?: number; events?: EventSink; mode?: () => string | null; pageDetails?: PageParts; jarvisSwitches?: JarvisSwitches; jarvisVolumes?: JarvisVolumes; answered?: Answered; brainMaps?: BrainMaps; tally?: Tally; weatherTop?: () => WeatherTop; built?: BuiltPages; projectPages?: ProjectPages; show?: SlideShow; claudePages?: boolean; pins?: Pins; folders?: FolderPick; binned?: (id: string) => boolean; ringing?: () => Ringing | null; tabsThere?: (page: string) => readonly string[] | undefined; stationsPicked?: () => Promise<number>; tabAt?: (page: string) => string | undefined; picksTab?: (page: string) => boolean; dealPick?: FolderPick; oldBench?: () => string | undefined; handed?: (does: WallDoes) => void; pad?: () => object; trail?: Trail; controls?: WallControls; speed?: () => object | null; pictureAsked?: () => object | null; menuPages?: () => readonly string[] }> = async (app, options) => {
  const desk = options.desk ?? createJarvisDesk();
  const jarvisSwitches = options.jarvisSwitches ?? createJarvisSwitches();
  const brainMaps = options.brainMaps ?? createBrainMaps();
  const pairings = options.pairings ?? createPairings();
  const pairWindow = options.settings.pairWindow === true ? (options.pairWindow ?? createPairWindow()) : undefined;
  const now = options.now ?? (() => Date.now());
  const waitMs = options.waitMs ?? nextWaitMs;
  const shut = () => placeHidden(options.settings.privatePages, options.mode?.() ?? null, (id) => desk.hides?.(id, now()) === true);
  const hidden = (id: string) => shut().name(id);
  const binned = (id: string) => options.binned?.(pageOf(id)) === true;
  const gone = (id: string) => hidden(id) || binned(id) || nothingLeft(pageOf(id), options.pageDetails, shut());
  const privateIds = desk.hides === undefined ? privateIdsOf(options.settings.privatePages) : [...new Set([...privateIdsOf(options.settings.privatePages), ...cardOnlyPages])];
  const show = options.show;
  const lockedNow = () => options.locked?.() === true;
  let wasLocked = lockedNow();
  const deskNow = () => {
    if (lockedNow() !== wasLocked) {
      wasLocked = !wasLocked;
      show?.takenOver(now());
      desk.closePage(now());
      app.log.info({ page: { closed: true, why: wasLocked ? "locked down" : "lockdown undone" } }, "the wall's page was closed: lockdown changed");
    }
    show?.tick(gone, now());
    options.pins?.tick(now());
    return desk.view(now());
  };
  const presenceNow = () => (wasLocked ? null : (options.presence?.() ?? null));
  const presenceKey = () => JSON.stringify(presenceNow());
  const ringing = () => (lockedNow() || hidden(phoneMoment) ? null : (options.ringing?.() ?? null));
  const ringKey = () => ringing()?.state ?? "";
  const homeTabShown = <T extends { homeTab: { tab: string } | null }>(view: T) => (view.homeTab === null || wasLocked || hiddenLook(options.settings.privatePages, options.mode?.() ?? null).homeTab(view.homeTab.tab) ? null : view.homeTab);
  const withShow = <T extends { homeTab: { tab: string; ageMs: number } | null }>(view: T) => ({ ...view, homeTab: homeTabShown(view), ringing: ringing(), ...(show === undefined ? {} : { show: show.view(gone, now()) }), ...(options.pins === undefined ? {} : { pin: options.pins.view(now()) }), ...(presenceNow() === null ? {} : { presence: presenceNow() }), ...(options.pad === undefined || wasLocked ? {} : { pad: options.pad() }) });
  const withSpeed = <T extends object>(view: T) => {
    const speed = options.speed?.() ?? null;
    const picture = options.pictureAsked?.() ?? null;
    return { ...view, ...(speed === null ? {} : { speed }), ...(picture === null ? {} : { picture }) };
  };
  const oldOf = (open: OpenPlace): { old?: string } => {
    const old = (open.id === "bench" && open.what === undefined ? [options.oldBench?.() ?? "circuit"] : oldPagesOf(nameOf(open))).find((one) => !openOnlyPages.includes(one) || options.pageDetails?.[one] !== undefined);
    return old === undefined ? {} : { old };
  };
  const shownView = (caller?: string) => {
    const { using, rows, ...rest } = deskNow();
    const guest = options.mode?.() === "guest";
    const view = wasLocked ? rest : { ...rest, ...(using === undefined ? {} : { using: guest ? guestUsing(using) : using }), ...(rows === undefined || guest || caller === "jarvis" ? {} : { rows }) };
    const privateNow = privateIds.filter(hidden);
    if (wasLocked) return withShow({ ...view, page: null, privateNow, lockdown: true as const });
    if (view.page === null || shut().open(view.page)) return withShow({ ...view, page: null, privateNow });
    const id = view.page.id;
    return withShow({ ...view, page: { ...view.page, title: titleOfPlace(id), ...oldOf(view.page) }, privateNow });
  };
  const switchedOffPage = (id: string) => !nameThere(id, options.pageDetails);
  const notForShow = (id: string) => notShowable(id, options.pageDetails);
  const privateKey = () => privateIds.filter(hidden).join(",");
  const closing = new AbortController();
  let moreSeen: { open: string | null; tab: string | null; more: boolean } | null = null;
  let upNowAt: () => { open: string | null; tab: string | null } = () => ({ open: null, tab: null });
  app.addHook("onClose", async () => closing.abort());

  app.addHook("preHandler", async (_request, reply) => {
    if (!options.features.wall) return reply.code(404).send(switchedOff);
  });

  app.get("/", async (request, reply) => {
    if (options.picture === undefined) return reply.code(503).send({ error: "The wall has nothing to show yet" });
    try {
      const picture = await options.picture();
      if (request.caller === "wall" || request.caller === "login") options.pictureDrawn?.(now());
      return reply.header("cache-control", "no-store").send(castTalkFor(options.settings, options.features, request.caller) ? { ...picture, castTalk: true } : picture);
    } catch {
      return reply.code(502).send({ error: "Couldn't put the wall's picture together" });
    }
  });

  const plainRefused = (protocol: string) => options.guard === true && protocol !== "https";
  const windowNow = (window: PairWindow) => {
    const why = options.mode?.() === "guest" ? "guest mode" : options.locked?.() === true ? "locked down" : undefined;
    if (why !== undefined && window.close(now())) app.log.info({ pairing: { closed: true, why } }, "pairing closed again: guest mode or lockdown started");
    return window.view(now());
  };
  const pairOf = (cookies: Record<string, string | undefined>): string | undefined => {
    const id = cookies[pairCookie];
    return id !== undefined && pairIdPattern.test(id) ? id : undefined;
  };

  app.post("/pair", { bodyLimit: pairBodyLimit }, async (request, reply) => {
    if (plainRefused(request.protocol)) return reply.code(403).send(plainHttpPairing);
    if (!/^application\/json(;|$)/.test(request.headers["content-type"] ?? "")) return reply.code(415).send(pairNeedsJson);
    if (pairWindow !== undefined && !windowNow(pairWindow).open) {
      const refused = pairWindow.refuse();
      if (refused === 1 || refused % refusedLoggedEvery === 0) app.log.warn({ pairing: { refused: "closed", count: refused } }, "a screen asked for a pairing code while pairing was closed");
      return reply.code(409).header("cache-control", "no-store").send(pairingClosed);
    }
    const started = pairings.start(now(), pairOf(request.cookies));
    if ("refused" in started) {
      app.log.warn({ pairing: { refused: "too many", live: pairings.live(now()) } }, "a screen couldn't start pairing: too many are pairing");
      return reply.code(429).send({ error: started.refused });
    }
    reply.setCookie(pairCookie, started.id, { httpOnly: true, secure: "auto", sameSite: "strict", path: "/", maxAge: Math.round(pairingMs / 1000) });
    app.log.info({ pairing: { started: true, replaced: started.replaced, live: pairings.live(now()) } }, "a screen started pairing, showing a code");
    return reply.header("cache-control", "no-store").send({ code: started.code, seconds: Math.round(pairingMs / 1000) });
  });

  app.get("/pair", quiet, async (request, reply) => {
    if (plainRefused(request.protocol)) return reply.code(403).send(plainHttpPairing);
    const id = pairOf(request.cookies);
    reply.header("cache-control", "no-store");
    if (id === undefined) return { state: "gone", seconds: 0 };
    const gone = new AbortController();
    reply.raw.once("close", () => gone.abort());
    const seen = await pairings.wait(id, waitMs, AbortSignal.any([gone.signal, closing.signal]), now);
    if (gone.signal.aborted) return seen;
    if (seen.state === "paired" && pairings.collect(id, now())) {
      reply.setCookie(wallCookie, options.settings.token, { httpOnly: true, secure: "auto", sameSite: "strict", path: "/", maxAge: 60 * 60 * 24 * wallCookieDays });
      reply.clearCookie(pairCookie, { path: "/", secure: "auto" });
      app.log.info({ pairing: { collected: true } }, "a paired screen took its login and can show the wall");
      return { state: "paired", seconds: 0 };
    }
    if (seen.state === "gone") reply.clearCookie(pairCookie, { path: "/", secure: "auto" });
    return seen;
  });

  app.post("/pair/confirm", { bodyLimit }, async (request, reply) => {
    if (request.caller !== "hub" && request.caller !== "login") return reply.code(403).send(pairConfirmers);
    const code = typeof request.body === "object" && request.body !== null ? (request.body as Record<string, unknown>).code : undefined;
    if (typeof code !== "string" || !codePattern.test(code)) return reply.code(400).send({ error: "code must be the 6 digits the screen shows" });
    const result = pairings.confirm(code, now());
    if (result === "paired") {
      app.log.info({ pairing: { confirmed: true } }, "a screen was paired from the phone");
      if (pairWindow?.close(now()) === true) app.log.info({ pairing: { closed: true, why: "paired" } }, "pairing closed again: a screen was paired");
      options.events?.post("screen.paired");
      return { paired: true };
    }
    if (result === "dropped") {
      options.tally?.add("pairing", new Date(now()));
      app.log.warn({ pairing: { refused: "too many wrong codes", dropped: true } }, "every pairing was dropped after too many wrong codes");
      return reply.code(429).send(tooManyWrongCodes);
    }
    options.tally?.add("pairing", new Date(now()));
    app.log.warn({ pairing: { refused: "wrong code" } }, "a pairing code was wrong");
    return reply.code(404).send(noSuchCode);
  });

  if (pairWindow !== undefined) {
    app.get("/pair/open", quiet, async (request, reply) => {
      if (request.caller !== "hub" && request.caller !== "login") return reply.code(403).send(pairOpeners);
      return reply.header("cache-control", "no-store").send(windowNow(pairWindow));
    });

    app.post("/pair/open", { bodyLimit }, async (request, reply) => {
      if (request.caller !== "hub" && request.caller !== "login") return reply.code(403).send(pairOpeners);
      if (options.mode?.() === "guest") return reply.code(403).send(pairOpenGuest);
      if (options.locked?.() === true) return reply.code(423).send(pairOpenLocked);
      const view = pairWindow.open(now());
      app.log.info({ pairing: { opened: true, by: request.caller, seconds: Math.round(pairOpenMs / 1000), refused: view.refused } }, "pairing was opened for 5 minutes");
      return reply.header("cache-control", "no-store").send(view);
    });
  }

  app.post("/logout", { bodyLimit: wallLogoutBodyLimit }, async (_request, reply) => {
    reply.clearCookie(wallCookie, { path: "/", secure: "auto" });
    return { status: "logged out" };
  });

  let lookUpShown: { since: number; last: LookUp } | null = null;
  const tellLookUp = (at: number) => {
    const showing = desk.view(at).lookUp;
    if (showing !== null) {
      if (lookUpShown === null) app.log.info({ wall: { lookUp: { started: true, step: showing.step } } }, "a look-up went up on the wall");
      lookUpShown = { since: lookUpShown?.since ?? at, last: showing };
      return;
    }
    if (lookUpShown === null) return;
    const { since, last } = lookUpShown;
    lookUpShown = null;
    const count = (state: string) => last.cards.filter((card) => card.state === state).length;
    options.events?.post("lookup.finished", { sites: Math.min(count("read"), 1000) }, new Date(at));
    app.log.info({ wall: { lookUp: { ended: true, lastStep: last.step, shownMs: Math.max(0, at - since), searches: last.searches, cards: last.cards.length, found: count("found"), read: count("read"), notRead: count("not read"), stillReading: count("reading") } } }, "a look-up came off the wall");
  };

  app.post("/jarvis", { ...quiet, bodyLimit }, async (request, reply) => {
    if (!fromJarvis(request.caller)) return reply.code(403).send(jarvisTells);
    const report = readReport(request.body);
    if ("refused" in report) return reply.code(400).send({ error: report.refused });
    const at = now();
    const seq = desk.report(options.settings.lookUps ? report : { ...report, lookUp: null }, at);
    tellLookUp(at);
    return { seq, takes: takesFromJarvis };
  });

  app.post("/jarvis/switches", { ...quiet, bodyLimit }, async (request, reply) => {
    if (!fromJarvis(request.caller)) return reply.code(403).send(jarvisTells);
    const told = jarvisSwitches.tell(request.body, now());
    if ("refused" in told) return reply.code(400).send({ error: told.refused });
    if (told.changed) app.log.info({ jarvisSwitches: { count: told.count, on: told.on } }, "Jarvis told the wall his switches, and they had changed");
    return { count: told.count };
  });

  app.post("/jarvis/volumes", { ...quiet, bodyLimit: volumesBodyLimit }, async (request, reply) => {
    if (options.jarvisVolumes === undefined) return reply.code(404).send(volumesNotTaken);
    if (request.caller !== "jarvis") return reply.code(403).send(volumesCallers);
    const told = options.jarvisVolumes.tell(request.body, now());
    if ("refused" in told) return reply.code(400).send({ error: told.refused });
    if (told.changed) app.log.info({ jarvisVolumes: { count: volumeNames.length, defaults: told.defaults } }, "Jarvis told the hub his volumes, and they had changed");
    return { count: volumeNames.length };
  });

  app.post("/jarvis/answered", { ...quiet, bodyLimit: answeredBodyLimit }, async (request, reply) => {
    if (options.answered === undefined) return reply.code(404).send(answeredOff);
    if (!fromJarvis(request.caller)) return reply.code(403).send(jarvisTells);
    const told = options.answered.tell(request.body, now());
    return "refused" in told ? reply.code(400).send({ error: told.refused }) : told;
  });

  app.post("/jarvis/brain", { ...quiet, bodyLimit: brainBodyLimit }, async (request, reply) => {
    if (!fromJarvis(request.caller)) return reply.code(403).send(jarvisTells);
    const told = brainMaps.tell(request.body, now());
    if ("refused" in told) return reply.code(400).send({ error: told.refused });
    if (told.changed) app.log.info({ brainMap: { notes: told.notes, inbox: told.inbox } }, "Jarvis gave the wall the brain's summary, and it had changed");
    return { notes: told.notes, inbox: told.inbox };
  });

  app.get<{ Querystring: { after?: string; private?: string; more?: string } & Record<string, unknown> }>("/jarvis", quiet, async (request, reply) => {
    const after = request.query.after ?? "-1";
    if (!/^(-1|\d{1,15})$/.test(after)) return reply.code(400).send({ error: "after must be -1 or a whole number, the seq of the last answer" });
    const more = request.query.more;
    if (more !== undefined && more !== "yes" && more !== "no") return reply.code(400).send(moreShape);
    const screen = options.controls === undefined || (request.caller !== "wall" && request.caller !== "login") ? null : readScreen(request.query);
    if (screen === "wrong") return reply.code(400).send(screenShape);
    if (more !== undefined && (request.caller === "wall" || screen !== null) && deskNow().seq === Number(after)) moreSeen = { ...upNowAt(), more: more === "yes" };
    const held = request.query.private;
    if (held !== undefined && (typeof held !== "string" || !/^([a-z]{1,20}(,[a-z]{1,20}){0,149})?$/.test(held))) return reply.code(400).send({ error: "private must be the page names the screen was last told are private, with commas between" });
    const gone = new AbortController();
    reply.raw.once("close", () => gone.abort());
    const signal = AbortSignal.any([gone.signal, closing.signal]);
    const privateBefore = held === undefined ? privateKey() : privateIds.filter((id) => held.split(",").includes(id)).join(",");
    const started = Date.now();
    const presenceBefore = presenceKey();
    const ringBefore = ringKey();
    const left = screen === null ? undefined : options.controls?.polled(screen, now());
    while (!signal.aborted && deskNow().seq === Number(after) && privateKey() === privateBefore && presenceKey() === presenceBefore && ringKey() === ringBefore && Date.now() - started < waitMs) {
      await desk.waitForChange(Number(after), Math.min(privacyCheckMs, waitMs - (Date.now() - started)), signal);
    }
    left?.(now());
    const view = withSpeed(shownView(request.caller));
    return reply.header("cache-control", "no-store").send(screen === null || options.controls === undefined || wasLocked ? view : { ...view, controls: options.controls.view(screen.id, now()) });
  });

  app.get("/weather", quiet, async (_request, reply) => {
    if (options.weatherTop === undefined) return reply.code(404).send(weatherTopOff);
    return reply.header("cache-control", "no-store").send(options.weatherTop());
  });

  app.get("/pages", quiet, async (_request, reply) => {
    const menu = options.menuPages?.();
    const sent = (id: string, can = true) => (can && !lockedNow() && !gone(id) && !cardOnlyPages.includes(id) ? {} : { send: false as const });
    const kept = options.built === undefined || binned("built") ? [] : keptAsPages(await options.built.list()).map((page) => ({ ...page, private: isPrivate(options.settings.privatePages, "built"), listed: false, ...sent("built") }));
    const projectsListed = options.projectPages === undefined || switchedOffPage("projects") || binned("projects") ? [] : options.projectPages.list().map((page) => ({ ...page, private: isPrivate(options.settings.privatePages, "projects"), listed: false, ...sent("projects") }));
    const listed = wallPages
      .filter((page) => !switchedOffPage(page.id) && !binned(page.id))
      .map((page) => ({
        id: page.id,
        title: page.title,
        say: page.say,
        private: isPrivate(options.settings.privatePages, page.id),
        listed: page.listed !== false,
        ...sent(page.id, menu === undefined || page.listed === false || menu.includes(page.id)),
        tabs: listedTabs(page.id, options.pageDetails, (of, tab, name) => isPrivateTab(options.settings.privatePages, of, tab) || (name !== of && isPrivate(options.settings.privatePages, name))),
      }));
    const phoneListed = options.pageDetails?.[phoneMoment] === undefined ? [] : [{ id: phoneMoment, title: "Where's my phone?", say: ["show me the phone"], private: isPrivate(options.settings.privatePages, phoneMoment), listed: false, send: false as const, tabs: [] }];
    return reply.header("cache-control", "no-store").send({ pages: [...listed, ...phoneListed, ...kept, ...projectsListed, ...(options.folders === undefined ? [] : folderPages().map((page) => ({ ...page, private: isPrivate(options.settings.privatePages, "pages"), listed: false, ...sent("pages", menu === undefined) })))], seconds: pageShownMs / 1000, ...(options.claudePages === true ? { claudePages: true } : {}) });
  });

  app.get<{ Params: { id: string } }>("/pages/:id", quiet, async (request, reply) => {
    const answer = await readPageDetails(request.params.id, { caller: request.caller, hidden, desk, now, pageDetails: options.pageDetails, warn: (facts, line) => app.log.warn(facts, line) });
    if (answer.code === 200) reply.header("cache-control", "no-store");
    return reply.code(answer.code).send(answer.body);
  });

  const openHome = (tab: unknown, by: PageBy): { code: number; body: { error: string } | { open: string; seconds: number; tab?: string } } => {
    const at = now();
    if (tab !== undefined && !homeTabs.some((one) => one.id === tab)) return { code: 400, body: noSuchTab };
    if (typeof tab === "string" && hiddenLook(options.settings.privatePages, options.mode?.() ?? null).homeTab(tab)) return { code: 403, body: privateInGuest };
    const open = desk.view(at).page;
    if (open !== null && open.ageMs < shownMsOf(open)) {
      if (tab !== undefined) return { code: 409, body: anotherPage };
      goHome(by);
      return { code: 200, body: { open: homePage, seconds: pageShownMs / 1000 } };
    }
    if (typeof tab === "string") desk.pickHomeTab(tab, at);
    app.log.info({ page: { id: homePage, by, ...(typeof tab === "string" ? { tab } : {}) } }, "one of Home's tabs was opened on the wall");
    return { code: 200, body: { open: homePage, seconds: pageShownMs / 1000, ...(typeof tab === "string" ? { tab } : {}) } };
  };

  const openAsked = async (body: Record<string, unknown>): Promise<{ code: number; body: { error: string } | { open: string; seconds: number; tab?: string } }> => {
    const keptId = options.built !== undefined && typeof body.page === "string" && (keptIds as readonly string[]).includes(body.page) ? body.page : null;
    const projectRef: ProjectRef | null = options.projectPages === undefined ? null : typeof body.page === "string" && (projectPageIds as readonly string[]).includes(body.page) ? { id: body.page } : body.page === "projects" && typeof body.project === "string" ? { name: body.project } : null;
    const folder = options.folders !== undefined && isFolderId(body.page) ? body.page : null;
    const asked = keptId !== null ? "built" : projectRef !== null ? "projects" : folder !== null ? "pages" : body.page;
    const place = resolvePage(asked);
    if (place === null && asked !== homePage && !(privateNames as readonly unknown[]).includes(asked)) return { code: 400, body: noSuchPage };
    if (!isPageBy(body.by)) return { code: 400, body: pageByWrong };
    if (body.seconds !== undefined && !isPageSeconds(body.seconds)) return { code: 400, body: pageSecondsWrong };
    if (body.pick !== undefined && (asked !== "onedeal" || typeof body.pick !== "string" || !dealPattern.test(body.pick))) return { code: 400, body: pickWrong };
    deskNow();
    if (lockedNow()) return { code: 423, body: wallLocked };
    if (asked === homePage) return openHome(body.tab, body.by);
    if (asked === phoneMoment) return ringing() === null ? { code: 409, body: notRinging } : { code: 200, body: { open: phoneMoment, seconds: Math.ceil(ringKeptMs.once / 1000) } };
    if (place === null) return { code: 404, body: pageGone };
    const name = asked as string;
    const page = place.page;
    const seconds = body.seconds === undefined ? usualShownMs(name) / 1000 : (body.seconds as number);
    if (cardOnlyPages.includes(page)) {
      app.log.info({ page: { id: page, by: body.by, refused: "card only" } }, "a page that only a card opens wasn't opened by name");
      return { code: 409, body: pageByCardOnly };
    }
    if (switchedOffPage(name)) {
      app.log.info({ page: { id: name, by: body.by, refused: "switched off" } }, "a switched-off page wasn't opened on the wall");
      return { code: 404, body: pageSwitchedOff };
    }
    if (binned(page)) {
      app.log.info({ page: { id: name, by: body.by, refused: "binned" } }, "a binned page wasn't opened on the wall");
      return { code: 409, body: pageBinned };
    }
    if (hidden(name) || nothingLeft(page, options.pageDetails, shut())) {
      app.log.info({ page: { id: name, by: body.by, refused: "private in guest mode" } }, "a private page wasn't opened on the wall, in guest mode");
      return { code: 403, body: privateInGuest };
    }
    const nth = (stationTabs as readonly string[]).indexOf(name);
    if (nth > 0 && options.stationsPicked !== undefined && nth >= (options.mode?.() === "guest" ? 0 : await options.stationsPicked())) {
      app.log.info({ page: { id: name, by: body.by, refused: "not picked" } }, "a station that hasn't been picked wasn't opened on the wall");
      return { code: 404, body: noSuchStation };
    }
    if (keptId !== null && !(await (options.built as BuiltPages).openKept(keptId))) return { code: 400, body: noSuchPage };
    if (projectRef !== null && !(options.projectPages as ProjectPages).open(projectRef)) {
      app.log.info({ page: { id: page, by: body.by, refused: "not a project" } }, "a project's page wasn't opened on the wall");
      return { code: 400, body: notAProject };
    }
    if (projectRef === null && page === "projects") options.projectPages?.shut();
    show?.takenOver(now());
    desk.openPage(page, body.by, now(), seconds * 1000, openingTab(place, name, options.pageDetails, shut(), options.settings.look === "new" && options.picksTab?.(page) === true));
    if (typeof body.pick === "string") options.dealPick?.open(body.pick, desk.view(now()).opens);
    if (folder !== null) options.folders?.open(folder, desk.view(now()).opens);
    else if (page === "settings") options.folders?.shut();
    const open = keptId ?? folder ?? name;
    app.log.info({ page: { id: open, by: body.by, ...(body.seconds === undefined ? {} : { seconds }), ...(projectRef === null ? {} : { project: true }) } }, "a page was opened on the wall");
    return { code: 200, body: { open, seconds } };
  };

  const tabsNow = (page: string): string[] => {
    const usable = page === homePage ? homeTabs.map((tab) => tab.id) : tabsOf(page).map((tab) => tab.id).filter((id) => tabThere(id, options.pageDetails));
    const hides = hiddenLook(options.settings.privatePages, options.mode?.() ?? null);
    return (options.tabsThere?.(page) ?? usable).filter((id) => !(page === homePage ? hides.homeTab(id) : hides.tab(page, id)));
  };

  const moveTab = (move: Move, by: PageBy): { code: number; body: object } => {
    const at = now();
    const view = desk.view(at);
    const open = view.page === null || view.page.ageMs >= shownMsOf(view.page) || shut().open(view.page) ? null : view.page;
    const page = open?.id ?? homePage;
    const tabs = tabsNow(page);
    const up = open === null ? view.homeTab?.tab : open.tab === undefined ? undefined : barTabOf(open.tab);
    const target = beside(tabs, up ?? options.tabAt?.(page) ?? tabs[0] ?? null, move === "nexttab" ? "next" : "previous");
    if (target === null || !(open === null ? desk.pickHomeTab(target, at) : desk.pickTab(target, at))) return { code: 409, body: noOtherTab };
    if (open !== null) show?.takenOver(at);
    app.log.info({ move: { do: move, by, phrase: movePhrases[move], open: page, tab: target } }, "the wall's page was moved");
    const title = open === null ? homeTabs.find((tab) => tab.id === target)?.title : titleOfTab(target);
    return { code: 200, body: { move, phrase: movePhrases[move], open: page, tab: target, seconds: usualShownMs(target) / 1000, title: title ?? target } };
  };

  const upNow = (name: string): boolean => {
    const { page, opens } = desk.view(now());
    return name === phoneMoment ? false : isFolderId(name) ? page?.tab === "pages" && options.folders?.opened(opens) === name : (projectPageIds as readonly string[]).includes(name) ? page?.id === "projects" : (keptIds as readonly string[]).includes(name) ? page?.id === "built" : isUp(page, name);
  };

  const goBack = (by: PageBy) => {
    show?.takenOver(now());
    const was = desk.closePage(now());
    app.log.info({ page: { by, wasOpen: was } }, "the wall was sent back to its main page");
    return was;
  };

  const goHome = (by: PageBy): { code: number; body: { open: string; seconds?: number } } => {
    goBack(by);
    const first = tabsNow(homePage)[0];
    if (first !== undefined) desk.pickHomeTab(first, now());
    return { code: 200, body: { open: homePage } };
  };

  app.post("/page", { bodyLimit }, async (request, reply) => {
    const answer = await openAsked(typeof request.body === "object" && request.body !== null ? (request.body as Record<string, unknown>) : {});
    return reply.code(answer.code).send(answer.body);
  });

  app.post("/page/back", { bodyLimit }, async (request, reply) => {
    const body = typeof request.body === "object" && request.body !== null ? (request.body as Record<string, unknown>) : {};
    if (!isPageBy(body.by)) return reply.code(400).send(pageByWrong);
    if (body.only !== undefined && (typeof body.only !== "string" || !upNow(body.only))) return reply.code(409).send(anotherPage);
    return { back: goBack(body.by) };
  });

  const openNow = (at: number): { view: ReturnType<typeof desk.view>; open: string | null; tab: string | null; folder: string | null } => {
    const view = desk.view(at);
    const page = view.page === null || view.page.ageMs >= shownMsOf(view.page) || shut().open(view.page) ? null : view.page;
    const open = page === null ? null : page.tab === "pages" ? "pages" : page.id;
    return { view, open, tab: page === null ? (view.homeTab?.tab ?? null) : (page.tab ?? null), folder: open === "pages" ? (options.folders?.opened(view.opens) ?? null) : null };
  };

  const movePage = async (asked: { move: Move; by: PageBy }): Promise<{ code: number; body: object }> => {
    if (tabMoves.includes(asked.move)) return moveTab(asked.move, asked.by);
    const phrase = movePhrases[asked.move];
    if (asked.move === "close") {
      const was = goBack(asked.by);
      app.log.info({ move: { do: asked.move, by: asked.by, phrase } }, "the wall's page was moved");
      return { code: 200, body: { move: asked.move, phrase, back: was } };
    }
    const at = now();
    if (asked.move !== "up") {
      const stepped = show?.control(asked.move === "next" ? "next" : "back", gone, at) ?? null;
      if (stepped !== null) {
        app.log.info({ move: { do: asked.move, by: asked.by, phrase, show: true } }, "the wall's page was moved");
        return { code: 200, body: stepped === "ended" ? { move: asked.move, phrase, ended: true } : { move: asked.move, phrase, show: stepped } };
      }
    }
    const { open, folder } = openNow(at);
    const level = { open, folder };
    const canShow = (id: string) => !notSwiped.includes(id) && !cardOnlyPages.includes(id) && !switchedOffPage(id) && !gone(id);
    const way = asked.move === "previous" ? "previous" : "next";
    const menu = options.menuPages?.();
    const target = asked.move === "up" ? (menu === undefined || open === null ? upTarget(level) : open === "pages" ? "top" : "pages") : menu === undefined ? sideTarget(level, way, canShow) : menuTarget(menu, open, way, canShow);
    if (target === "nothing") return { code: 409, body: nothingOpen };
    if (target === "top") return { code: 409, body: atTheTop };
    if (target === null) return { code: 409, body: menu === undefined ? nothingBesideAt(level) : nothingBeside };
    const opening = async () => (target === homePage ? goHome(asked.by) : openAsked({ page: target, by: asked.by }));
    const answer = await (asked.move === "up" || options.trail === undefined ? opening() : options.trail.sideways(opening));
    if (!("open" in answer.body)) return answer;
    app.log.info({ move: { do: asked.move, by: asked.by, phrase, open: answer.body.open } }, "the wall's page was moved");
    return { code: 200, body: { move: asked.move, phrase, open: answer.body.open, seconds: answer.body.seconds, title: titleOfTarget(answer.body.open) } };
  };

  upNowAt = () => {
    const { open, tab } = openNow(now());
    return { open, tab };
  };

  const stepBack = async (by: PageBy): Promise<{ code: number; body: object }> => {
    const { trail } = options;
    while (trail !== undefined) {
      const { view, open, folder } = openNow(now());
      if (open === null) break;
      if (folder !== null && options.settings.look !== "new") return movePage({ move: "up", by });
      const last = trail.back(view.opens);
      if (last === null) break;
      if (isUp(view.page, last)) continue;
      const answer = await trail.sideways(() => openAsked({ page: last, by }));
      if (answer.code !== 200) continue;
      return { code: 200, body: { move: "close", phrase: movePhrases.close, back: true, open: last, title: titleOfPlace(last) } };
    }
    return movePage({ move: "close", by });
  };

  options.handed?.({
    back: stepBack,
    move: (move, by) => movePage({ move, by }),
    open: (body) => openAsked(body),
    home: async (by) => goHome(by),
    at: () => {
      const at = now();
      const { view, open, tab, folder } = openNow(at);
      return { open, tab, folder, since: open === null || view.page === null ? null : at - view.page.ageMs, more: moreSeen !== null && moreSeen.open === open && moreSeen.tab === tab ? moreSeen.more : null };
    },
  });

  app.post("/page/move", { bodyLimit }, async (request, reply) => {
    const asked = readMove(request.body);
    const tabMove = asked !== null && tabMoves.includes(asked.move);
    if (options.settings.trackpad !== true && !tabMove) return reply.code(404).send(trackpadOff);
    if (request.caller !== "login" && request.caller !== "hub" && request.caller !== "jarvis") return reply.code(403).send(moveCallers);
    if (asked === null) return reply.code(400).send(moveShape);
    const moved = await movePage(asked);
    return reply.code(moved.code).send(moved.body);
  });


  app.get("/sets", quiet, async (_request, reply) => {
    if (show === undefined) return reply.code(404).send(setsOff);
    const at = now();
    return reply.header("cache-control", "no-store").send({ sets: setsView((id) => notForShow(id) || gone(id), options.settings.privatePages), show: show.view(gone, at), lastEnd: show.lastEnd(), gapSeconds: { least: leastGapSeconds, most: mostGapSeconds, usually: gapSecondsUsually }, most: { pages: mostShowPages, minutes: mostShowMinutes } });
  });

  app.post("/show", { bodyLimit }, async (request, reply) => {
    if (show === undefined) return reply.code(404).send(setsOff);
    const ask = readShowAsk(request.body);
    if ("refused" in ask) return reply.code(400).send({ error: ask.refused });
    const started = show.start(ask, (id) => !notForShow(id) && !gone(id), now());
    if ("refused" in started) {
      app.log.info({ show: { refused: "nothing to show", by: ask.by } }, "a slideshow had nothing it could show");
      return reply.code(409).send({ error: started.refused });
    }
    return { show: started.started };
  });

  app.post("/show/control", { bodyLimit }, async (request, reply) => {
    if (show === undefined) return reply.code(404).send(setsOff);
    const what = readShowControl(request.body);
    if (what === null) return reply.code(400).send(showControlWrong);
    const done = show.control(what, gone, now());
    if (done === null) return reply.code(409).send(noShowRunning);
    return done === "ended" ? { ended: true } : { show: done };
  });
};
