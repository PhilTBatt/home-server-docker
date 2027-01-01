// @ts-check
import { fitKey, letterbox, matrixFor, moveCorner, readFit, stageAt, writeFit } from "./wall-fit.js";
import { byFitButton, calmPicture, flatTransform, overlayZoom, profileFor, screenClasses, screenIdFrom, screenKey, usesCorners } from "./wall-screen.js";
import { bubbleAround, bubbleFor, byLine, cardFor, cornerStep, detailPages, detailsDue, detailsShown, fitChip, guestUnseen, framesASecond, fromHub, heldOpen, isPageView, lookFitChip, isTrainDetails, itemBox, movePointer, nextCorner, nextDetails, openHere, openKey, readCounts, readStarted, reopenedFor, pageLeftMs, pageLengthMs, pointerIdleMs, pointerShown, privateOf, stillOpen, trailMs, trailOf, trainView, wordsRoom } from "./wall-cards.js";
import { morningPage, morningView } from "./wall-morning.js";
import { isServerMap } from "./wall-map.js";
import { flipShownMs, isSwitchboard, switchboardView } from "./wall-switches.js";
import { isSecurityPage, securityNote, securityView } from "./wall-security.js";
import { healthNoteFor, healthView, isHealthPage } from "./wall-health.js";
import { codeNote, codeView, isCodePage, skylineBase } from "./wall-code.js";
import { groupsShown, groupsTurn, howCentre, howView, isHowPage, lineY, listingNow } from "./wall-how.js";
import { brainView, isBrainPage } from "./wall-brain.js";
import { isTimelinePage, timelineView } from "./wall-timeline.js";
import { isRoadmapPage, numberAbove, roadmapView } from "./wall-roadmap.js";
import { isSharedPage, sharedView } from "./wall-shared.js";
import { cameraPlan, isPrinterPage, platePictureAddress, printerWallView } from "./wall-printer.js";
import { isModelsPage, modelsView } from "./wall-models.js";
import { isModelPage, modelView } from "./wall-model.js";
import { createFlipbook, isLapse, lapseEveryMs as flipEveryMs } from "./lapse.js";
import { isLapsePage, lapseWallView } from "./wall-lapse.js";
import { isPageMap, pageMapView } from "./wall-pages.js";
import { createPreactPages, isDevicesMapDrawer, isGamingDrawer, isMorningDrawer, isCityDrawer, isGrowthDrawer, isLibraryDrawer, isFootballDrawer, isDealWatchDrawer, isConnectionsDrawer, isHouseMapDrawer, isMumDrawer, isGoodnightDrawer, isTrainRunDrawer, isDeparturesDrawer, isDiagnosticsDrawer, isNotebookDrawer, isCircuitDrawer, isPcDrawer, isModelDrawer, isPartyDrawer, isCanvasDrawer, isPageMapDrawer, isProjectDrawer, isProjectsDrawer, isSetsDrawer, isSweepDrawer, isTrainDrawer, isWindowDrawer, isRingTagDrawer, isRoomDrawer, isGeoDrawer, isTramRadarDrawer, isRailRadarDrawer, isTrainLinesDrawer } from "./wall-preact.js";
import { isSetsPage, leftShare, placeOf, setChooserView, setShowView, showOf, stillsKey } from "./wall-sets.js";
import { isTrainMore, isWallLeave, leavePageView, leaveSpot, leaveWanted, trainPageView } from "./wall-train.js";
import { orbitView, projectView } from "./wall-projects-r9.js";
import { cityView, isCityMap } from "./wall-city.js";
import { growthView, isGrowthPage } from "./wall-growth.js";
import { libraryView, readLibraryPage } from "./wall-library.js";
import { isFootballPage } from "./football.js";
import { footballPageView } from "./wall-football.js";
import { dealWatchView, readDealWatchPage } from "./wall-dealwatch.js";
import { anglesFor, boardSlots, isShapedWall, outwardOf, ringOf, ringTagView } from "./wall-orbit.js";
import { roomDoorTitles } from "./room-live.js";
import { readRoomWallPage, roomWallView } from "./room-twin.js";
import { geoPageView, readGeoPage } from "./wall-geo.js";
import { marksHead } from "./wall-geo-marks.js";
import { readTramRadarPage, tramRadarView } from "./wall-tram-radar.js";
import { readRadarPage } from "./wall-railradar.js";
import { diagramNote, diagramTitle, mapTitle, readDiagramPage, readTrainMapPage } from "./wall-trainlines.js";
import { isTodayPage, todayView } from "./wall-today.js";
import { isPhonePage, phoneView } from "./wall-phone.js";
import { networkNote, networkView, readNetworkPage } from "./wall-network.js";
import { mediaView, readMediaPage } from "./wall-media.js";
import { githubView, readGithubPage } from "./wall-github.js";
import { readDevicesPage } from "./wall-devices.js";
import { houseView, readHouseMap } from "./wall-house.js";
import { readExplorerPage } from "./wall-explorer.js";
import { devicesMapView } from "./wall-devices-map.js";
import { sweepView } from "./wall-explorer-sweep.js";
import { busy, restingLine, restingNow, signKey, wakingMs } from "./wall-standby.js";
import { presenceSigns } from "./wall-presence.js";
import { lockdownHint, lockdownTitle, lockedDown, lockedTargets, restsLocked } from "./wall-lockdown.js";
import { arrivedNow, arrivedOf, wakeLook } from "./wall-home.js";
import { fireflyView, isWallNotes, londonDayOf } from "./wall-fireflies.js";
import { barRadius, bars, isWallMusic, musicShown, musicView } from "./wall-music.js";
import { barShare, barsLimitMs, barsLive, createBars } from "./wall-bars.js";
import { isWallLookUp, lookUpShown, lookUpView } from "./wall-lookup.js";
import { teachShown, teachView } from "./wall-teach.js";
import { binColour, binsShown, binsView } from "./wall-bins.js";
import { showDeliveriesCard } from "./wall-deliveries.js";
import { countdownsShown, drawCountdowns } from "./wall-countdowns.js";
import { drawTrainWatch, trainWatchShown } from "./wall-trainwatch.js";
import { showDisruption } from "./wall-disruption.js";
import { bigTimerShown, bigTimerView, clockOffset, needsLine, offsetsAfter, rememberTimers, ticks as timerTicks, timerSoonSign } from "./wall-timer.js";
import { isWeatherPage, weatherNote, weatherView } from "./wall-weather.js";
import { builtNote, builtView, isBuiltPage } from "./wall-built.js";
import { backDome, backEveryMs, backShown, backWakes, compassMarks, isSkyPage, nameSpots, pageDome, paintCanvas, skyNote, skyPlan, skyView } from "./wall-sky.js";
import { applyLook, isModesPage, lookChanged, lookNote, lookedPicture, modeLook, modesView, restMinutes, restsNow } from "./wall-modes.js";
import { isRememberPage, rememberView } from "./wall-remember.js";
import { mazeKey, mazeLetGo } from "./wall-maze.js";
import { isLowPower, lowPowerClass, stillNow, topEvery } from "./wall-low-power.js";
import { afterDetail, carriedOn, detailGaveUp, detailReopened, detailRetryDue, gettingNote, isPicture, noDetailRetry, notBuiltNote, retryNote } from "./wall-retry.js";
import { createGlow, followGlow, glowLayerId, glowLevelOf, glowLimitMs, glowStateOf, glowStatesOf } from "./wall-glow.js";
import { isWindowPage, windowNote, windowView } from "./wall-window.js";
import { isMumPage, mumNote, mumView, tourLeft } from "./wall-mum.js";
import { isOffPage, offKey, offNote, offView, ownLine } from "./wall-show-off.js";
import { goodnightNote, goodnightView, isGoodnightPage } from "./wall-goodnight.js";
import { departuresNote, departuresView, isDeparturesPage } from "./wall-departures.js";
import { isTrainRunPage, trainRunNote, trainRunView } from "./wall-trainrun.js";
import { isMemoryPage, memoryView } from "./wall-memory.js";
import { forgetsCode, isWifiPage, wifiView } from "./wall-wifi.js";
import { isPlayTimePage } from "./wall-playtime.js";
import { commuteShown, isCommutePage } from "./wall-commute.js";
import { isMissionPage, missionView } from "./wall-mission.js";
import { isWallSparks, sparkStart, sparkStep, sparksArrived, sparksBlocked } from "./wall-achievements.js";
import { friendsShown, gamingView, isWallFriends, playTimeR9View, sparkR9View } from "./wall-gaming.js";
import { isProjectsPage } from "./wall-projects.js";
import { isNotebookPage, notebookView } from "./wall-notebook.js";
import { circuitHeldUntil, circuitView, heldAfterQuietMs, isCircuitPage } from "./wall-circuit.js";
import { isPcPage, pcView } from "./wall-pc.js";
import { isSensorsPage, sensorsView } from "./wall-sensors.js";
import { isPartyPage, partyView } from "./wall-party.js";
import { applyTap, captionRoom, cardMostHeight, cardView as canvasView, fitClasses, fitFor, frameMostHeight, guestDrops, isShownCard, newCardState, sentNote, shrunkUnderCaption, tapTargets, valueSize, wallSizes } from "./canvas-card.js";
import { calendarView, readCalendarPage } from "./wall-calendar.js";
import { mailView, readMailPage } from "./wall-mail.js";
import { connectionsFitFive, connectionsView, readConnectionsPage } from "./wall-connections.js";
import { anchorOf, bandsView, labelSides, clockText, dayLine, doingAt, endOf, hoursView, introAt, introMs, positionAt, readDayMap, smoothPath, splitTrail, statsOf, ticksView, xOf } from "./wall-daymap.js";
import { readWrappedPage, wrappedShown } from "./wall-wrapped.js";
import { diagnosticsView, readDiagnosticsPage } from "./wall-diagnostics.js";
import { layoutSettleMs, readWeatherTop, settledLook, shownBy, strip, topAddress, topEveryMs, topLook, topPlan, topShows, topSwitch } from "./wall-weather-top.js";
import { backoffMs, dropBox, dropMs, dropPath, flingState, freshGestures, holdLit, holdMostMs, landMs, nextPollMs, offGapMs, pointable, pointingOf, readWand, seenSince, settleMs, spinNow, spunSlots, stageSpot, twistSpin, wandAddress, wandLimitMs, wandOn } from "./wall-wand.js";
import { followVoice, voiceLimitMs, voiceNextAddress, voiceOn } from "./wall-voice.js";
import { mirrorAddress, touchMode, zoomFor, zoomPages, zoomTransform } from "./wall-touch.js";
import { tellOpened } from "./wall-opened.js";
import { moreQuery, moreWord, refusedFrom } from "./wall-menu.js";
import { glyphs, isBy, litQuery, newScreenId, remoteCodes, remoteKeys, screenQuery } from "./wall-controls.js";
import { createWallControls } from "./wall-controls-show.js";
import { startTouch } from "./wall-touch-show.js";
import { startHands } from "./wall-hands-show.js";
import { server3dOn } from "./wall-server3d.js";
import { isServer3dDrawer } from "./wall-preact.js";
import { addSurface, cardView, clearMain, clockView, freeSpot, placeSurface, removeSurface, surfaceHeight, surfaceShown, surfacesOn, surfaceWidth } from "./wall-surfaces.js";
import { answerFor, createPageFrame, framesHere, frameView, hiddenFromGuests, isShownPage, keptNote, notHereWords } from "./claude-page.js";
import { isClaudePageDrawer } from "./wall-preact.js";
import { pageViews, preactFolder } from "./wall-preact.js";
import { castAsked, castHeading, castNote, castNoteMs, castOn, castShadeShown, castSteps, castVoiceReady, keepAwake, startCast } from "./wall-cast.js";
import { createDriving, createPadHand, padSays } from "./wall-cast-pad.js";
import { robotDriven, sticksRestWhile } from "./robots-frame.js";
import { passNunchuk } from "./nunchuk-pass.js";
import { padHere } from "./pad-sticks.js";
import { browserTalkSound, startCastTalk, talkOffered, talkOver, talkStep, talkSupported } from "./wall-cast-talk.js";
import { dropSurfaces, hideSurfaceBar, keepSurfaces, savedSurfaces, showSurfaceBar, showSurfaces } from "./wall-surfaces-show.js";
import { showPin } from "./wall-pin-show.js";
import { showRobotSign } from "./wall-robot-sign.js";
import { watchZoom } from "./wall-hands-show.js";
import { sayHint } from "./tap-answers.js";
import { askingNow } from "./wall-look-talk.js";
import { createWallLook } from "./wall-look-wall.js";
import { createWallPicture, pictureOf, wallPicturePath } from "./wall-picture.js";
import { arrivedAt, createWallSpeed, padsSeen, straightAfter, wallSpeedPath, watchStalls } from "./wall-speed.js";
import { askNow, keepLook, lastLook, lookScale, soonTimer } from "./wall-look.js";
import { lookPages, readAhead } from "./wall-look-pages.js";
import { arcState, arrivalShownMs, arrivalsBetween, pairingLine, pairRefusedLine, pairRetryMs, pairClosedRetryMs, spacedCode, bedtimeLine, captionFor, countdownOf, countdownText, itemColour, leavesText, londonClock, middleFor, middleKey, modeColour, orbitSlots, poseFor, poseLabels, trainState } from "./wall-logic.js";

/**
 * @typedef {import("./wall-logic.js").WallPicture} WallPicture
 * @typedef {import("./wall-logic.js").JarvisView} JarvisView
 * @typedef {import("./wall-logic.js").WallItem} WallItem
 * @typedef {import("./wall-logic.js").Pose} Pose
 */

export const pictureEveryMs = 30_000;
export const retryMs = 3_000;
export const tickMs = 1_000;
export const failuresBeforeLost = 2;
export const pictureLimitMs = 10_000;
export const jarvisLimitMs = 30_000;
export const width = 1280;
export const height = 720;
export const orbit = { cx: 640, cy: 375, rx: 440, ry: 245 };
export const turnRing = { cx: 833, cy: 360, rx: 230, ry: 230, count: 24 };
export const centre = { x: 640, y: 375 };
export const aside = { x: 400, y: 375 };
export const bedtimeSpot = { x: 640, y: 360, scale: 0.45 };
export const bigTimerSpot = { x: 1060, y: 590, scale: 0.5 };
export const circumference = 2 * Math.PI * 118;
export const fitButtonMs = 5_000;
export const fullPages = ["rem-shown", "pt-shown", "fb-shown", "cm-shown", "pj-shown", "nbw-shown", "cal-shown", "gm-shown", "cn-shown", "dy-shown", "yw-shown", "dg-shown", "mapped", "switched", "secured", "healthy", "coded", "explained", "starry", "traced", "listed", "dv-shown", "ex-shown", "flowing", "hunting", "built-shown", "moded", "mem-shown", "gh-shown", "networked", "watching-media", "weathered"];
fullPages.push("ns-shown");
fullPages.push("rm-shown");
fullPages.push("sh-shown");
fullPages.push("mdl-shown");
fullPages.push("wmd-shown");
fullPages.push("ccw-shown");
fullPages.push("wpc-shown");
fullPages.push("prw-shown");
fullPages.push("wsn-shown");
fullPages.push("lps-shown");
fullPages.push("ps-shown", "ps-on");
fullPages.push("tn-shown");
fullPages.push("cg-shown");
fullPages.push("cw-shown");
fullPages.push("lb-shown");
fullPages.push("dw-shown");
fullPages.push("hm-shown");
fullPages.push("sm-shown");
fullPages.push("sbd-shown");
fullPages.push("gn-shown");
fullPages.push("tx-shown");
fullPages.push("msn-shown");
fullPages.push("rt-shown");
fullPages.push("geo-shown");
fullPages.push("tmr-shown");
fullPages.push("rr-shown");
fullPages.push("tln-shown");
fullPages.push("pz-shown");
fullPages.push("cv-shown");
fullPages.push("cp-shown");
fullPages.push("wf-shown");
fullPages.push("lk-on");
export const keepOutMs = 1_000;
export const renderSoonMs = 120;

/**
 * @param {string} id
 * @returns {HTMLElement}
 */
function byId(id) {
  const found = document.getElementById(id);
  if (found === null) throw new Error(`No #${id} on the page`);
  return found;
}

const stage = byId("stage");
const items = byId("items");
const jarvisBox = byId("jarvis");
const poseBox = byId("pose");
const label = byId("label");
const sun = byId("sun");
const countdown = byId("countdown");
const countdownLeft = byId("countdown-left");
const sparks = byId("sparks");
const middle = byId("middle");
const caption = byId("caption");
const login = byId("login");
const castShade = byId("wcast");
const castNoteLine = byId("wcast-note");
/** @type {{ asked: boolean, started: boolean, lock: import("./wall-cast.js").AwakeLock | null, noteTimer: number | undefined }} */
const casting = { asked: castAsked(location.search), started: false, lock: null, noteTimer: undefined };
const castTap = { tapped: false };
/** @type {{ jarvis: JarvisView | null, at: number }} */
const told = { jarvis: null, at: 0 };
const castTalkStep = document.createElement("li");
castTalkStep.textContent = talkStep;
castTalkStep.hidden = true;
const castTalk = startCastTalk({
  offered: () => talkOffered(location.search, state.picture) && talkSupported(),
  on: () => talkOffered(location.search, state.picture) && talkSupported() && document.fullscreenElement !== null && login.hidden === true && setup.hidden === true,
  sound: browserTalkSound(),
  ask: (address, init) => fetch(address, init),
  later: (run, ms) => {
    const timer = setTimeout(run, ms);
    return () => clearTimeout(timer);
  },
  now: () => Date.now(),
  changed: () => {
    showTold();
    carriedOn(render);
  },
  buzz: () => void navigator.vibrate?.(15),
  button: () => castPad.here,
});
const pairCode = byId("pair-code");
const pairMessage = byId("login-message");
const setup = byId("setup");
const fitOpen = byId("fit-open");
const handles = /** @type {HTMLElement[]} */ ([...document.querySelectorAll(".handle")]);
const card = byId("card");
const pointer = byId("pointer");
const trail = byId("trail");
const bubble = byId("bubble");
const fitChipBox = byId("fit-chip");
const fps = byId("fps");
const wandListen = byId("wd-listen");
const wandDrop = byId("wd-drop");
const wandLand = byId("wd-land");
const glow = createGlow(byId(glowLayerId));

/** @type {{ picture: WallPicture | null, pictureAt: number, jarvis: JarvisView | null, jarvisAt: number, speakingAt: number, seq: number, pictureFailures: number, jarvisFailures: number, arrival: string | null, arrivalUntil: number, lastItems: WallItem[] | null, pose: string | null, loggedOut: boolean, running: AbortController | null, signKey: string, signAt: number, resting: boolean, wokeAt: number, arrivedSeen: number | null, arrivedAt: number, flies: import("./wall-fireflies.js").FireflyView[], fliesKey: string, nextKey: string, lookUpKey: string }} */
const state = { picture: null, pictureAt: 0, jarvis: null, jarvisAt: 0, speakingAt: -Infinity, seq: -1, pictureFailures: 0, jarvisFailures: 0, arrival: null, arrivalUntil: 0, lastItems: null, pose: null, loggedOut: false, running: null, signKey: "", signAt: Date.now(), resting: false, wokeAt: -Infinity, arrivedSeen: null, arrivedAt: -Infinity, flies: [], fliesKey: "", nextKey: "", lookUpKey: "" };
/** @typedef {{ box: HTMLElement, ring: HTMLElement, head: HTMLElement }} TimerParts */
/** @type {{ known: import("./wall-logic.js").WallTimer[], on: boolean, gone: number, done: boolean, othersKey: string, mainKey: string, offsets: number[], parts: TimerParts | null }} */
const bigTimer = { known: [], on: false, gone: -1, done: false, othersKey: "", mainKey: "", offsets: [], parts: null };
const leaving = { wanted: false, on: false };

/** @type {Map<string, HTMLElement>} */
const shown = new Map();
/** @type {Map<string, import("./wall-logic.js").Slot>} */
const ringSlots = new Map();

/**
 * @typedef {{ kind: "item" | "card" | "fit" | "firefly" | "canvas" | "claudepage" | "tab" | "spot" | "more" | "place" | "page" | "mail", key: string, box: import("./wall-cards.js").Box }} Target
 */

/** @type {{ opened: import("./wall-cards.js").Opened | null, seen: import("./wall-cards.js").Seen, privateNow: string[], point: import("./wall-cards.js").Spot, movedAt: number, points: import("./wall-cards.js").Point[], boxes: Array<{ key: string, box: import("./wall-cards.js").Box }>, reached: Target | null, closeTimer: ReturnType<typeof setTimeout> | null, facts: string }} */
const pages = { opened: null, seen: { opens: null, backs: null }, privateNow: [], point: { x: 640, y: 375 }, movedAt: -Infinity, points: [], boxes: [], reached: null, closeTimer: null, facts: "" };

const touching = touchMode(window.location.search);
/** @type {import("./wall-touch.js").PageZoom | null} */
let zoomed = null;
/** @type {{ show: () => void, resetZoom: () => void, refuse: () => void } | null} */
let touchControl = null;
/** @type {{ seq: number, seen: string[], first: boolean, failures: number, sent: string, asking: AbortController | null, spin: number, spinning: import("./wall-wand.js").Spinning | null, frame: number, orbitAway: string | null, orbitAccent: string, orbitRing: WallPicture | null, ringSet: import("./wall-orbit.js").RingSet | null, hold: { at: number, kind: string, key: string, box: import("./wall-cards.js").Box } | null, fling: import("./wall-wand.js").Fling | null, dropTimer: ReturnType<typeof setTimeout> | null, landTimer: ReturnType<typeof setTimeout> | null, trailTimer: ReturnType<typeof setTimeout> | null, idleTimer: ReturnType<typeof setTimeout> | null, holdTimer: ReturnType<typeof setTimeout> | null }} */
const wand = { seq: -1, seen: [], first: true, failures: 0, sent: "", asking: null, spin: 0, spinning: null, frame: 0, orbitAway: null, orbitAccent: "", orbitRing: null, ringSet: null, hold: null, fling: null, dropTimer: null, landTimer: null, trailTimer: null, idleTimer: null, holdTimer: null };

/** @type {import("./wall-cards.js").HeldDetails & { fetchedAt: number, asking: boolean, shown: string, mode: string | null, madeIn: string | null, openFor: string, askingFor: string, reads: number }} */
const detail = { id: null, details: null, at: "", goodAt: -Infinity, fetchedAt: -Infinity, asking: false, shown: "", mode: null, madeIn: null, openFor: "", askingFor: "", reads: 0 };
const pictureWait = { wake: new AbortController(), again: false };
const retrying = { detail: noDetailRetry, opened: /** @type {import("./wall-cards.js").Opened | null} */ (null) };

/**
 * @param {string} id
 * @param {string | null} mode
 * @param {string} want
 */
async function readDetails(id, mode, want) {
  Object.assign(detail, readStarted(detail, want));
  const read = detail.reads;
  const openFor = openKey(pages.opened);
  detail.mode = mode;
  try {
    const response = await fetch(`/api/wall/pages/${id}`, { cache: "no-store", signal: limited(state.running?.signal ?? new AbortController().signal, pictureLimitMs) });
    if (!readCounts(detail, read)) return;
    if (refused(response)) return;
    const body = response.ok ? await response.json() : null;
    if (!readCounts(detail, read)) return;
    detail.openFor = openFor;
    const got = response.ok ? { details: body?.details ?? null, at: typeof body?.at === "string" ? body.at : "" } : response.status === 403 || response.status === 404 ? null : undefined;
    Object.assign(detail, nextDetails(detail, id, got, Date.now()), { fetchedAt: Date.now(), madeIn: got === undefined ? detail.madeIn : mode });
    if (id === "circuit" && got !== undefined && got !== null && pages.opened?.page.id === "circuit") pages.opened = heldOpen(pages.opened, circuitHeldUntil(got.details, Date.now()), Date.now());
    retrying.detail = afterDetail(retrying.detail, id, got === undefined ? "failed" : got === null ? "refused" : "ok", Date.now());
  } catch {
    if (!readCounts(detail, read)) return;
    Object.assign(detail, nextDetails(detail, id, undefined, Date.now()), { fetchedAt: Date.now(), openFor });
    retrying.detail = afterDetail(retrying.detail, id, "failed", Date.now());
  } finally {
    if (readCounts(detail, read)) detail.asking = false;
  }
  if (readCounts(detail, read)) render();
}

/**
 * @param {number} now
 */
function followDetails(now) {
  const mode = state.picture?.mode ?? null;
  Object.assign(detail, guestUnseen(detail, mode));
  const id = pages.opened?.page.id ?? (leaving.wanted || (document.body.classList.contains("morning-on") && state.picture?.homeDay === undefined) ? "train" : null);
  if (id === null || !detailPages.includes(id)) return;
  for (const name of pageViews[id] ?? []) preactPages.early(name);
  const want = `${id}|${openKey(pages.opened)}`;
  if (detail.asking && detail.askingFor === want) return;
  if (reopenedFor(detail, id, pages.opened)) return void readDetails(id, mode, want);
  if (!detailsDue(detail, id, now, mode) && !detailRetryDue(retrying.detail, id, now)) return;
  void readDetails(id, mode, want);
}

/**
 * @param {number} now
 */
function followRetry(now) {
  if (pages.opened !== null && pages.opened !== retrying.opened) retrying.detail = detailReopened(retrying.detail, now);
  retrying.opened = pages.opened;
  preactPages.watch(pages.opened);
}

/**
 * @returns {string[]}
 */
function mainViews() {
  const body = document.body.classList;
  return [
    ...(newLook.waiting() ? ["wall-look-view"] : []),
    ...(body.contains("morning-on") && !body.contains("morning-r9") ? ["wall-morning-view"] : []),
    ...(leaving.wanted && !leaving.on ? ["wall-train-view"] : []),
    ...(body.contains("friends-on") && !body.contains("g9-on") ? ["wall-gaming-view"] : []),
  ];
}

/**
 * @param {number} now
 */
function showRetryNote(now) {
  const open = pages.opened;
  const waits = oldWall.under === "coming" || oldWall.under === "failed";
  const names = open === null || (newLook.covers() && !waits) ? mainViews() : undefined;
  const failed = open !== null && detailGaveUp(retrying.detail, open.page.id) && detailsShown(detail, open.page.id, now) === null;
  const words = preactPages.gaveUp(names) ? notBuiltNote : preactPages.waiting(names) ? gettingNote : failed ? retryNote : "";
  const says = waits && words !== notBuiltNote ? "" : words;
  const note = byId("wr-note");
  setText(note, says);
  if (note.hidden !== (says === "")) note.hidden = says === "";
}

/**
 * @param {WallPicture | null} picture
 * @param {string} clockNow
 */
function showMorning(picture, clockNow) {
  const box = byId("morning");
  const [hours, minutes] = clockNow.split(":");
  const snoozed = picture?.morning?.snoozedUntil ?? null;
  const view = picture === null ? null : morningView(picture.morning ?? null, Number(hours) * 60 + Number(minutes) + new Date().getSeconds() / 60);
  document.body.classList.toggle("morning-on", view !== null);
  box.hidden = view === null;
  const page = view === null || picture === null ? null : showMorningR9(picture, hours ?? "", minutes ?? "", snoozed === null ? "" : londonClock(new Date(snoozed)));
  const r9 = page !== null;
  document.body.classList.toggle("morning-r9", r9);
  box.classList.toggle("mr-on", r9);
  box.classList.toggle("mr-home", page !== null && !page.office);
  if (!r9) forgetMorningR9();
  if (view === null || picture === null) return;
  setText(byId("morning-wake"), view.wake);
  setText(byId("morning-hours"), hours ?? "");
  setText(byId("morning-minutes"), minutes ?? "");
  const glow = byId("morning-glow");
  glow.style.opacity = String(view.glow);
  glow.style.transform = `translateY(${Math.round((1 - view.glow) * 130)}px)`;
}

/**
 * @param {WallPicture} picture
 * @param {string} hours
 * @param {string} minutes
 * @param {string} snoozedClock
 * @returns {import("./wall-morning.js").MorningPageView | null}
 */
function showMorningR9(picture, hours, minutes, snoozedClock) {
  if (picture.morningDay === undefined) return null;
  const views = preactPages.viewsFor("wall-morning-view");
  if (!isMorningDrawer(views)) return null;
  const shownDetails = detailsShown(detail, "train", Date.now());
  const page = morningPage({ morning: picture.morning ?? null, day: picture.morningDay, picturedDay: picture.day, mode: picture.mode, timers: picture.timers, train: picture.train, details: isTrainDetails(shownDetails) ? shownDetails : null, hours, minutes, snoozedClock, now: Date.now() });
  if (page === null) return null;
  const into = byId("mr-box");
  const key = JSON.stringify(page);
  if (into.dataset.shown !== key) {
    into.dataset.shown = key;
    views.drawMorning(into, page);
  }
  return page;
}

function forgetMorningR9() {
  const into = byId("mr-box");
  if (into.dataset.shown === undefined) return;
  delete into.dataset.shown;
  const loaded = preactPages.loaded("wall-morning-view");
  if (isMorningDrawer(loaded)) loaded.forgetMorning(into);
}

/**
 * @param {import("./wall-cards.js").TrainRowView} view
 * @returns {HTMLElement}
 */
function trainRowElement(view) {
  const line = document.createElement("div");
  line.className = `train-row ${view.tone}`;
  line.setAttribute("role", "row");
  const main = document.createElement("div");
  main.className = "train-main";
  /**
   * @param {string} name
   * @param {string} text
   * @param {string | null} was
   */
  const cell = (name, text, was) => {
    const one = document.createElement("span");
    one.className = name;
    one.setAttribute("role", "cell");
    if (was !== null) {
      const struck = document.createElement("s");
      struck.textContent = was;
      one.append(struck);
    }
    one.append(text);
    return one;
  };
  const status = cell(`train-status ${view.tone}`, view.status, null);
  main.append(cell("train-time", view.leaves, view.leavesWas), cell("train-arrives", view.arrives, view.arrivesWas), cell("train-platform", view.platform, null), status);
  const second = document.createElement("span");
  second.className = "train-change";
  second.textContent = view.second;
  line.append(main, second);
  if (view.tram !== undefined) {
    const tram = document.createElement("span");
    tram.className = "train-tram";
    tram.textContent = view.tram;
    line.append(tram);
  }
  return line;
}

/**
 * @param {string} id
 * @returns {boolean}
 */
function showDetails(id) {
  const rows = byId("card-rows");
  const sub = byId("card-sub");
  const facts = byId("card-facts");
  const details = detailsShown(detail, id, Date.now());
  const rich = isTrainDetails(details);
  card.classList.toggle("rich", rich);
  rows.hidden = !rich;
  sub.hidden = !rich;
  facts.hidden = rich;
  if (!rich) return false;
  const view = trainView(details, detail.at === "" ? "" : londonClock(new Date(detail.at)));
  setText(byId("card-kind"), "Trains");
  setText(byId("card-title"), view.title);
  setText(sub, view.sub);
  const key = JSON.stringify(view);
  if (detail.shown !== key) {
    detail.shown = key;
    if (view.empty !== null) {
      const empty = document.createElement("p");
      empty.className = "train-change";
      empty.textContent = view.empty;
      rows.replaceChildren(empty);
    } else rows.replaceChildren(...view.rows.map(trainRowElement));
  }
  return true;
}

/**
 * @param {HTMLElement} element
 * @param {string} text
 */
function setText(element, text) {
  if (element.textContent !== text) element.textContent = text;
}

/**
 * @param {AbortSignal} signal
 * @param {number} ms
 * @returns {AbortSignal}
 */
function limited(signal, ms) {
  const both = new AbortController();
  const timer = setTimeout(() => stop(), ms);
  const stop = () => {
    clearTimeout(timer);
    signal.removeEventListener("abort", stop);
    both.abort();
  };
  if (signal.aborted) stop();
  else signal.addEventListener("abort", stop, { once: true });
  return both.signal;
}

/**
 * @param {number} ms
 * @param {AbortSignal} signal
 * @returns {Promise<void>}
 */
function pause(ms, signal) {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener("abort", done, { once: true });
  });
}

/** @type {string | null} */
let unsaved = null;

const screenId = touching ? null : keptScreen();

/**
 * @returns {string | null}
 */
function keptScreen() {
  let saved = null;
  try {
    saved = window.localStorage.getItem(screenKey);
  } catch {
    saved = null;
  }
  const found = screenIdFrom(window.location.search, saved);
  try {
    if (found.save === null) window.localStorage.removeItem(screenKey);
    else if (found.save !== undefined) window.localStorage.setItem(screenKey, found.save);
  } catch {
    return found.id;
  }
  return found.id;
}

/**
 * @returns {import("./wall-screen.js").ScreenProfile | null}
 */
function profileNow() {
  return profileFor(state.picture, screenId);
}

function showScreen() {
  for (const [name, on] of Object.entries(screenClasses(screenId, profileNow()))) document.body.classList.toggle(name, on);
  if (screenId !== null) document.body.style.setProperty("--sp-zoom", String(overlayZoom(window.innerWidth, window.innerHeight)));
}

/**
 * @returns {string | null}
 */
function savedFit() {
  try {
    return window.localStorage.getItem(fitKey);
  } catch {
    return null;
  }
}

/**
 * @returns {import("./wall-fit.js").Corners}
 */
function cornersNow() {
  if (touching) return letterbox(window.innerWidth, window.innerHeight, width, height);
  return readFit(savedFit(), window.innerWidth, window.innerHeight) ?? readFit(unsaved, window.innerWidth, window.innerHeight) ?? letterbox(window.innerWidth, window.innerHeight, width, height);
}

/**
 * @param {import("./wall-fit.js").Corners} corners
 * @returns {boolean}
 */
function showFit(corners) {
  const matrix = matrixFor(corners, width, height);
  if (matrix === null) return false;
  stage.style.transform = matrix;
  return true;
}

export function fitStage() {
  if (!setup.hidden) return;
  showScreen();
  if (usesCorners(profileNow())) showFit(cornersNow());
  else stage.style.transform = flatTransform(window.innerWidth, window.innerHeight);
}

function buildRays() {
  for (let i = 0; i < 24; i++) {
    const ray = document.createElement("div");
    ray.className = "ray";
    ray.style.transform = `rotate(${i * 15}deg)`;
    const bar = document.createElement("span");
    bar.style.animationDelay = `${-((i * 0.23) % 0.6).toFixed(2)}s`;
    ray.append(bar);
    sun.append(ray);
  }
  for (let i = 0; i < 12; i++) {
    const spark = document.createElement("div");
    spark.className = "spark";
    spark.style.transform = `rotate(${i * 30}deg)`;
    const dot = document.createElement("span");
    dot.style.animationDelay = `${(i % 3) * 0.08}s`;
    spark.append(dot);
    sparks.append(spark);
  }
  countdownLeft.setAttribute("stroke-dasharray", String(circumference));
}

function burst() {
  sparks.classList.remove("burst");
  void sparks.offsetWidth;
  sparks.classList.add("burst");
}

/**
 * @param {string} pose
 */
function showPose(pose) {
  if (state.pose === pose) return;
  state.pose = pose;
  const template = /** @type {HTMLTemplateElement | null} */ (document.getElementById(`pose-${pose}`));
  poseBox.replaceChildren(...(template === null ? [] : [template.content.cloneNode(true)]));
}

/**
 * @param {WallItem} item
 * @param {{ x: number, y: number }} [start]
 * @returns {HTMLElement}
 */
function itemElement(item, start = jarvisSpot()) {
  const known = shown.get(item.key);
  if (known !== undefined) {
    known.classList.remove("gone");
    return known;
  }
  const element = document.createElement("div");
  element.className = "item hidden";
  element.dataset.key = item.key;
  const dot = document.createElement("span");
  dot.className = "dot";
  const words = document.createElement("div");
  words.className = "words";
  for (const part of ["label", "value", "note"]) {
    const line = document.createElement("span");
    line.className = `item-${part}`;
    words.append(line);
  }
  element.append(dot, words);
  element.style.transform = `translate(${start.x}px, ${start.y}px)`;
  items.append(element);
  shown.set(item.key, element);
  return element;
}

/**
 * @param {HTMLElement} element
 * @param {WallItem} item
 * @param {string} accent
 */
function fillItem(element, item, accent) {
  const [labelLine, valueLine, noteLine] = /** @type {HTMLElement[]} */ ([...element.querySelectorAll(".words span")]);
  setText(labelLine, item.label);
  setText(valueLine, item.value);
  setText(noteLine, item.note);
  noteLine.classList.toggle("good", item.note === "all good" || item.note.startsWith("on time"));
  noteLine.classList.toggle("bad", item.colour === "warm");
  const dot = /** @type {HTMLElement} */ (element.querySelector(".dot"));
  dot.style.setProperty("--dot", itemColour(item.colour, accent));
  dot.classList.toggle("hollow", item.key === "alerts" && !item.needs);
}

/**
 * @returns {{ x: number, y: number }}
 */
function jarvisSpot() {
  const picture = state.picture;
  if (picture?.phase === "bedtime" || state.resting) return bedtimeSpot;
  if (bigTimer.on) return bigTimerSpot;
  if (stage.classList.contains("ps-shown")) return centre;
  if (leaving.on) return leaveSpot;
  if (document.body.classList.contains("g9-on")) return centre;
  return pages.opened === null && currentMiddle() === null ? centre : aside;
}

/**
 * @returns {import("./wall-logic.js").Middle}
 */
function currentMiddle() {
  const picture = state.picture === null ? null : lookedPicture(state.picture, modeLook(state.picture), pages.privateNow);
  if (picture === null || picture.phase === "bedtime") return null;
  const now = Date.now();
  if (state.arrival !== null && now >= state.arrivalUntil) state.arrival = null;
  return middleFor({ items: picture.items, phase: picture.phase, train: picture.train, timers: picture.timers, arrival: state.arrival, now });
}

/**
 * @param {import("./wall-logic.js").Middle} chosen
 * @param {WallPicture} picture
 */
function showMiddle(chosen, picture) {
  const parts = { label: byId("middle-label"), value: byId("middle-value"), note: byId("middle-note"), state: byId("middle-state"), extra: byId("middle-extra") };
  middle.hidden = chosen === null;
  middle.classList.toggle("warm", chosen?.kind === "needs");
  if (chosen === null) return;
  const since = Date.now() - state.pictureAt;
  /** @type {{ label: string, value: string, note: string, state: string, extra: string, bad: boolean }} */
  let words = { label: "", value: "", note: "", state: "", extra: "", bad: false };
  if (chosen.kind === "train" && picture.train !== null) {
    const train = picture.train;
    words = { label: "Your train", value: train.leaves, note: [train.to === "" ? "" : `to ${train.to}`, train.platform === null ? "" : `platform ${train.platform}`].filter((part) => part !== "").join(" · "), state: trainState(train), extra: leavesText(train.inMinutes, since), bad: train.late };
  } else if (chosen.kind === "timer") {
    const counting = countdownOf([chosen.timer], Date.now());
    words = { label: "Timer", value: countdownText(counting?.remainingMs ?? 0), note: chosen.timer.text, state: "", extra: "", bad: false };
  } else if (chosen.kind === "needs" || chosen.kind === "arrival") {
    const item = picture.items.find((one) => one.key === chosen.key);
    if (item !== undefined) words = { label: item.label, value: item.value, note: item.note, state: chosen.kind === "needs" ? "Needs a look" : "", extra: "", bad: chosen.kind === "needs" };
  }
  setText(parts.label, words.label);
  setText(parts.value, words.value);
  setText(parts.note, words.note);
  setText(parts.state, words.state);
  setText(parts.extra, words.extra);
  parts.state.classList.toggle("bad", words.bad);
}

/**
 * @param {WallPicture} picture
 * @param {string | null} away
 * @param {string} accent
 */
function showOrbit(picture, away, accent) {
  const circling = picture.items.filter((item) => item.key !== away);
  wand.orbitAway = away;
  wand.orbitAccent = accent;
  const spinning = wand.spinning !== null;
  items.classList.toggle("wd-spinning", spinning);
  const shaped = isShapedWall(picture);
  const slots = wand.spin === 0 && !spinning ? ((shaped ? boardSlots(circling.length, orbit, anglesFor(wand.ringSet)) : null) ?? orbitSlots(circling.length, orbit)) : spunSlots(circling.length, orbit, spinNow(wand.spinning, wand.spin, Date.now()).spin);
  const keys = new Set(circling.map((item) => item.key));
  pages.boxes = circling.map((item, i) => ({ key: item.key, box: itemBox(slots[i].x, slots[i].y, slots[i].side) }));
  circling.forEach((item, i) => {
    if (shaped) ringSlots.set(item.key, slots[i]);
    const element = itemElement(item, shaped ? outwardOf(slots[i], orbit) : jarvisSpot());
    fillItem(element, item, accent);
    const slot = slots[i];
    element.classList.remove("left", "right", "top-side", "bottom-side");
    element.classList.add(slot.side === "top" ? "top-side" : slot.side === "bottom" ? "bottom-side" : slot.side);
    element.style.setProperty("--words-room", `${wordsRoom(slot.x, slot.side)}px`);
    const target = `translate(${slot.x}px, ${slot.y}px)`;
    if (element.classList.contains("hidden")) {
      void element.offsetWidth;
      element.classList.remove("hidden");
    }
    if (element.style.transform !== target) element.style.transform = target;
  });
  for (const [key, element] of shown) {
    if (keys.has(key)) continue;
    const inMiddle = key === away;
    if (inMiddle) {
      const spot = jarvisSpot();
      element.classList.add("gone");
      element.style.transform = `translate(${spot.x}px, ${spot.y}px)`;
      continue;
    }
    if (!picture.items.some((item) => item.key === key)) {
      element.classList.add("gone");
      const last = shaped ? ringSlots.get(key) : undefined;
      if (last !== undefined) {
        const out = outwardOf(last, orbit);
        element.style.transform = `translate(${out.x}px, ${out.y}px)`;
      }
      ringSlots.delete(key);
      shown.delete(key);
      setTimeout(() => element.remove(), 1000);
    }
  }
}

/**
 * @param {WallPicture} picture
 */
function showArcs(picture) {
  const bad = (/** @type {string} */ key) => arcState(picture.items, key) === "bad";
  byId("arc-server").classList.toggle("bad", bad("server"));
  byId("arc-backup").classList.toggle("bad", bad("backup"));
  byId("arc-backup").classList.toggle("arc-look", arcState(picture.items, "backup") === "look");
  byId("arc-alerts").classList.toggle("bad", bad("alerts"));
}

/**
 * @param {number} now
 * @param {boolean} [plain]
 * @returns {boolean}
 */
function showCard(now, plain = true) {
  const open = pages.opened;
  stage.classList.toggle("opened", open !== null);
  const mapShown = showMap(open, now);
  const boardShown = showSwitches(open, now);
  const securityShown = showSecurity(open, now);
  const healthShown = showHealth(open, now);
  const codeShown = showCode(open, now);
  const howShown = showHow(open, now);
  const brainShown = showBrain(open, now);
  const timelineShown = showTimeline(open, now);
  const roadmapShown = showRoadmap(open, now);
  const sharedShown = showShared(open, now);
  const printerShown = showPrinter(open, now);
  const modelsShown = showModels(open, now);
  const modelShown = showModel(open, now);
  const lapseShown = showLapse(open, now);
  const pagesShown = showPageMap(open, now);
  const trainsShown = showTrains(open, now);
  const todayShown = showToday(open, now);
  const phoneShown = showPhone(open, now);
  const networkShown = showNetwork(open, now);
  const mediaShown = showMedia(open, now);
  const weatherShown = showWeather(open, now);
  const githubShown = showGithub(open, now);
  const devicesShown = showDevices(open, now);
  const explorerShown = showExplorer(open, now);
  const houseShown = showHouse(open, now);
  const roomShown = showRoom(open, now);
  const geoShown = showGeo(open, now);
  const tramsShown = showTramRadar(open, now);
  const radarShown = showRailRadar(open, now);
  const linesShown = showTrainLines(open, now);
  const builtShown = showBuilt(open, now);
  const modesShown = showModes(open, now);
  const rememberShown = showRemember(open, now);
  const memoryShown = showMemory(open, now);
  const wifiShown = showWifi(open, now);
  const skyShown = showSky(open, now);
  const windowShown = showWindow(open, now);
  const mumShown = showMum(open, now);
  const goodnightShown = showGoodnight(open, now);
  const departuresShown = showDepartures(open, now);
  const trainrunShown = showTrainRun(open);
  const playtimeShown = showPlaytime(open, now);
  const projectsShown = showProjects(open, now);
  const calendarShown = showCalendar(open, now);
  const mailShown = showMail(open, now);
  const setsShown = showSets(open, now);
  const growthShown = showGrowth(open, now);
  const libraryShown = showLibrary(open, now);
  const footballShown = showFootball(open, now);
  const dealsShown = showDealWatch(open, now);
  const connectionsShown = showConnections(open, now);
  const commuteOn = showCommute(open, now);
  const dayMapShown = showDayMap(open, now);
  const wrappedShownNow = showWrapped(open, now);
  const diagnosticsShown = showDiagnostics(open, now);
  const missionShown = showMission(open, now);
  const notebookShown = showNotebook(open, now);
  const circuitShown = showCircuit(open, now);
  const pcShown = showPc(open, now);
  const sensorsShown = showSensors(open, now);
  const partyShown = showParty(open, now);
  const claudePageShown = showClaudePage(open, now);
  const canvasShown = showCanvas(open, now);
  if (setsShown || trainsShown || memoryShown || notebookShown || partyShown || canvasShown || claudePageShown || circuitShown || pcShown || sensorsShown || dayMapShown || missionShown || libraryShown || footballShown || dealsShown || diagnosticsShown || connectionsShown || radarShown || linesShown || commuteOn || wrappedShownNow || playtimeShown || mapShown || tramsShown || boardShown || securityShown || healthShown || codeShown || howShown || brainShown || timelineShown || roadmapShown || sharedShown || printerShown || lapseShown || modelsShown || modelShown || pagesShown || todayShown || phoneShown || networkShown || mediaShown || weatherShown || githubShown || devicesShown || explorerShown || houseShown || roomShown || geoShown || builtShown || modesShown || wifiShown || skyShown || windowShown || mumShown || goodnightShown || departuresShown || trainrunShown || projectsShown || calendarShown || mailShown || growthShown || rememberShown) {
    card.hidden = true;
    card.classList.add("shut");
    return true;
  }
  if (open !== null && !plain) {
    card.hidden = true;
    card.classList.add("shut");
    return false;
  }
  if (open === null) {
    if (card.hidden || card.classList.contains("shut")) return false;
    card.classList.add("shut");
    if (pages.closeTimer !== null) clearTimeout(pages.closeTimer);
    pages.closeTimer = setTimeout(() => {
      pages.closeTimer = null;
      if (pages.opened === null) card.hidden = true;
    }, 1200);
    return false;
  }
  const shownCard = cardFor(open.page, state.picture, Date.now() - state.pictureAt);
  setText(byId("card-kind"), shownCard.kind);
  setText(byId("card-by"), shownCard.by);
  setText(byId("card-title"), shownCard.title);
  const facts = JSON.stringify(shownCard.facts);
  if (pages.facts !== facts) {
    pages.facts = facts;
    byId("card-facts").replaceChildren(
      ...shownCard.facts.map((fact) => {
        const line = document.createElement("li");
        line.textContent = fact;
        return line;
      }),
    );
  }
  card.classList.toggle("empty", shownCard.empty);
  card.classList.toggle("warm", shownCard.colour === "warm");
  showDetails(open.page.id);
  byId("card-left").style.transform = `scaleX(${pageLeftMs(open, now) / pageLengthMs(open)})`;
  if (!card.hidden && !card.classList.contains("shut")) return false;
  if (pages.closeTimer !== null) clearTimeout(pages.closeTimer);
  pages.closeTimer = null;
  card.hidden = false;
  void card.offsetWidth;
  card.classList.remove("shut");
  return false;
}

/**
 * @param {number} now
 * @returns {"up" | "coming" | "failed"}
 */
function oldPageNow(now) {
  const open = pages.opened;
  const drawn = showCard(now, false);
  const id = open?.page.id ?? "";
  const got = id === "canvas" ? canvasNow.got : id === "claudepage" ? claudeNow.got : null;
  if (got === "waiting") return "coming";
  if (got === "failed" || preactPages.failing()) return "failed";
  const loaded = preactPages.allIn();
  if (drawn && loaded) return "up";
  const answered = got === null && detail.id === id && detail.openFor === openKey(open);
  return answered && (loaded || detailsShown(detail, id, now) === null) ? "failed" : "coming";
}

/**
 * @param {string} tag
 * @param {string} className
 * @returns {HTMLElement}
 */
function made(tag, className) {
  const one = document.createElement(tag);
  one.className = className;
  return one;
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showMap(open, now) {
  const box = byId("map");
  const details = open?.page.id === "server" ? detailsShown(detail, "server", Date.now()) : null;
  const views = isCityMap(details) ? preactPages.viewsFor("wall-city-view") : null;
  const drawer = isCityDrawer(views) ? views : null;
  const mapped = open !== null && drawer !== null;
  stage.classList.toggle("mapped", mapped);
  box.hidden = !mapped;
  if (open === null || drawer === null || !isCityMap(details)) return false;
  setText(byId("map-by"), byLine(open.page.by) || "On the wall");
  byId("map-left").style.transform = `scaleX(${pageLeftMs(open, now) / pageLengthMs(open)})`;
  const speaking = state.pose === "speaking";
  const captioned = document.body.classList.contains("captioned");
  const key = `${speaking} ${captioned} ${JSON.stringify(details)}`;
  if (box.dataset.shown === key) return true;
  box.dataset.shown = key;
  drawer.drawCity(byId("map-city"), cityView(details, { speaking, captioned, standby: false }));
  return true;
}

/**
 * @param {WallPicture | null} picture
 * @param {boolean} resting
 */
function showStandbyCity(picture, resting) {
  const box = byId("standby-city");
  const views = picture?.cityStandby === true && resting ? preactPages.viewsFor("wall-city-view") : null;
  const drawer = isCityDrawer(views) ? views : null;
  const key = drawer === null ? "" : "city";
  if (box.dataset.shown === key) return;
  box.dataset.shown = key;
  box.hidden = drawer === null;
  if (drawer !== null) {
    drawer.drawCity(box, cityView(null, { speaking: false, standby: true }));
    return;
  }
  const loaded = preactPages.loaded("wall-city-view");
  if (isCityDrawer(loaded)) loaded.forgetCity(box);
}

/** @type {import("./wall-switches.js").SeenSwitches} */
let seenSwitches = {};
let switchesSettleAt = Infinity;

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showSwitches(open, now) {
  const box = byId("switches");
  const details = open?.page.id === "switches" ? detailsShown(detail, "switches", Date.now()) : null;
  const shown = open !== null && isSwitchboard(details);
  stage.classList.toggle("switched", shown);
  box.hidden = !shown;
  if (!shown || open === null || !isSwitchboard(details)) return false;
  setText(byId("sw-by"), byLine(open.page.by) || "On the wall");
  byId("sw-left").style.transform = `scaleX(${pageLeftMs(open, now) / pageLengthMs(open)})`;
  const key = JSON.stringify(details);
  if (box.dataset.shown === key && Date.now() < switchesSettleAt) return true;
  box.dataset.shown = key;
  const built = switchboardView(details, seenSwitches, Date.now());
  seenSwitches = built.seen;
  setText(byId("sw-said"), built.view.said);
  setText(byId("sw-how"), built.view.how);
  const blocks = built.view.blocks;
  box.classList.toggle("cats", blocks !== undefined);
  switchesSettleAt = blocks?.some((block) => block.dots.some((dot) => dot.flipped)) === true ? Date.now() + flipShownMs : Infinity;
  if (blocks !== undefined) {
    byId("sw-panels").style.setProperty("--rows", String(built.view.rows));
    byId("sw-panels").replaceChildren(
      ...blocks.map((block) => {
        const one = made("section", `sw-cat${block.his ? " his" : ""}${block.small ? " small" : ""}`);
        one.style.setProperty("--span", String(block.span));
        one.setAttribute("aria-label", `${block.title}: ${block.count}`);
        const name = made("h2", "sw-name");
        name.textContent = block.title;
        const count = made("span", "sw-count");
        count.textContent = block.count;
        const dots = made("div", "sw-dots");
        dots.setAttribute("aria-hidden", "true");
        dots.append(...block.dots.map((dot) => made("span", `sw-dot${dot.on ? " on" : ""}${dot.flipped ? " flipped" : ""}`)));
        const names = made("div", "sw-names");
        names.style.setProperty("--lines", String(block.lines));
        names.append(
          ...block.names.map((named) => {
            const line = made("span", `sw-named${named.flipped ? " flipped" : ""}`);
            line.textContent = named.text;
            return line;
          }),
        );
        if (block.more !== "") {
          const more = made("span", "sw-more");
          more.textContent = block.more;
          names.append(more);
        }
        const note = made("p", "sw-note");
        note.textContent = block.note;
        one.append(name, count, dots, names, note);
        return one;
      }),
    );
    return true;
  }
  byId("sw-panels").replaceChildren(
    ...built.view.panels.map((panel) => {
      const one = made("section", `sw-panel p-${panel.id}`);
      one.setAttribute("aria-label", `${panel.title} switches`);
      const head = made("div", "sw-head");
      const name = made("h2", "sw-name");
      name.textContent = panel.title;
      const count = made("span", "sw-count");
      count.textContent = panel.count;
      head.append(name, count);
      one.append(head);
      if (panel.empty !== "") {
        const empty = made("p", "sw-empty");
        empty.textContent = panel.empty;
        one.append(empty);
        return one;
      }
      const grid = made("div", "sw-grid");
      grid.append(
        ...panel.rows.map((row) => {
          const line = made("div", `sw-row${row.on ? " on" : ""}${row.hand ? " hand" : ""}${row.flipped ? " flipped" : ""}`);
          const pill = made("span", "sw-pill");
          pill.setAttribute("role", "img");
          pill.setAttribute("aria-label", `${row.label}: ${row.on ? "on" : "off"}`);
          pill.append(made("span", "sw-knob"));
          const words = made("div", "sw-words");
          const label = made("span", "sw-label");
          label.textContent = row.label;
          const sub = made("span", "sw-key");
          sub.textContent = row.sub;
          words.append(label, sub);
          line.append(pill, words);
          return line;
        }),
      );
      if (panel.more !== "") {
        const rest = made("div", "sw-row sw-rest");
        rest.textContent = panel.more;
        grid.append(rest);
      }
      one.append(grid);
      return one;
    }),
  );
  return true;
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showSecurity(open, now) {
  const box = byId("security");
  const details = open?.page.id === "security" ? detailsShown(detail, "security", Date.now()) : null;
  const shown = open !== null && isSecurityPage(details);
  stage.classList.toggle("secured", shown);
  box.hidden = !shown;
  if (!shown || open === null || !isSecurityPage(details)) return false;
  setText(byId("sec-by"), byLine(open.page.by) || "On the wall");
  byId("sec-left").style.transform = `scaleX(${pageLeftMs(open, now) / pageLengthMs(open)})`;
  const key = JSON.stringify(details);
  if (box.dataset.shown === key) return true;
  box.dataset.shown = key;
  const view = securityView(details);
  setText(byId("sec-quiet"), view.quiet);
  setText(byId("sec-look"), view.look);
  byId("sec-look").classList.toggle("warm", view.lookTone === "warm");
  byId("sec-dot").classList.toggle("warm", !details.quiet);
  setText(byId("sec-note"), securityNote);
  byId("sec-rings").replaceChildren(
    ...view.rings.flatMap((ring) => {
      const circle = made("span", `sec-ring r-${ring.id}${ring.warn ? " warn" : ""}`);
      circle.setAttribute("aria-hidden", "true");
      Object.assign(circle.style, { left: `${ring.left}px`, top: `${ring.top}px`, width: `${ring.size}px`, height: `${ring.size}px` });
      const label = made("span", `sec-ring-label r-${ring.id}${ring.warn ? " warn" : ""}`);
      Object.assign(label.style, { left: `${ring.labelLeft}px`, top: `${ring.labelTop}px` });
      const words = document.createElement("span");
      words.textContent = ring.label;
      label.append(words);
      return [circle, label];
    }),
  );
  byId("sec-knocks").replaceChildren(
    ...view.knocks.map((knock) => {
      const arm = made("div", "sec-arm");
      arm.style.transform = `rotate(${knock.angle}deg)`;
      const dot = made("span", "sec-knock");
      dot.style.animationDelay = `${knock.delay}s`;
      arm.append(dot);
      return arm;
    }),
  );
  byId("sec-cards").classList.toggle("sec-more", view.more);
  byId("sec-cards").replaceChildren(
    ...view.cards.map((card) => {
      const one = made("section", `sec-card c-${card.id}${card.look ? " look" : ""}`);
      one.setAttribute("aria-label", card.title);
      const title = made("h2", "sec-card-title");
      title.textContent = card.title;
      one.append(
        title,
        ...card.rows.map((row) => {
          const line = made("div", "sec-row");
          const k = made("span", "sec-k");
          k.textContent = row.k;
          const v = made("span", `sec-v t-${row.tone}`);
          v.textContent = row.v;
          line.append(k, v);
          return line;
        }),
      );
      return one;
    }),
  );
  return true;
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showHealth(open, now) {
  const box = byId("health");
  const details = open?.page.id === "health" ? detailsShown(detail, "health", Date.now()) : null;
  const shown = open !== null && isHealthPage(details);
  stage.classList.toggle("healthy", shown);
  box.hidden = !shown;
  if (!shown || open === null || !isHealthPage(details)) return false;
  setText(byId("hl-by"), byLine(open.page.by) || "On the wall");
  byId("hl-left").style.transform = `scaleX(${pageLeftMs(open, now) / pageLengthMs(open)})`;
  const key = JSON.stringify(details);
  if (box.dataset.shown === key) return true;
  box.dataset.shown = key;
  const view = healthView(details);
  setText(byId("hl-headline"), view.headline);
  setText(byId("hl-sub"), view.sub);
  byId("hl-dot").className = `hl-dot d-${view.dot}`;
  setText(byId("hl-up"), view.up);
  setText(byId("hl-note"), healthNoteFor(details));
  byId("hl-points").setAttribute("points", view.points);
  byId("hl-line").classList.toggle("hl-flat", !view.beat);
  byId("hl-groups").replaceChildren(
    ...view.groups.map((group) => {
      const row = made("div", `hl-group g-${group.id}`);
      const name = made("div", "hl-group-name");
      const title = made("span", "hl-group-title");
      title.textContent = group.title;
      const note = made("span", "hl-group-note");
      note.textContent = group.note;
      name.append(title, note);
      row.append(
        name,
        ...group.tiles.map((tile) => {
          const one = made("div", `hl-tile s-${tile.state}`);
          const head = made("div", "hl-tile-head");
          const dot = made("span", "hl-tile-dot");
          dot.setAttribute("aria-hidden", "true");
          const label = made("span", "hl-tile-name");
          label.textContent = tile.id;
          head.append(dot, label);
          const line = made("span", "hl-tile-line");
          line.textContent = tile.line;
          one.append(head, line);
          if (tile.note !== "") {
            const extra = made("span", "hl-tile-note");
            extra.textContent = tile.note;
            one.append(extra);
          }
          return one;
        }),
      );
      return row;
    }),
  );
  byId("hl-cards").replaceChildren(
    ...view.cards.map((card) => {
      const one = made("section", `hl-card c-${card.id} s-${card.state}`);
      one.setAttribute("aria-label", card.title);
      const title = made("span", "hl-card-title");
      title.textContent = card.title;
      const value = made("span", "hl-card-value");
      value.textContent = card.value;
      const note = made("span", "hl-card-note");
      note.textContent = card.note;
      one.append(title, value, note);
      return one;
    }),
  );
  byId("hl-others").replaceChildren(
    ...view.others.map((other) => {
      const one = made("span", `hl-other s-${other.state}`);
      const dot = made("span", "hl-other-dot");
      dot.setAttribute("aria-hidden", "true");
      one.append(dot, other.name);
      return one;
    }),
  );
  byId("hl-rows").classList.toggle("hl-more", view.vitals.length > 2);
  byId("hl-rows").replaceChildren(
    ...view.vitals.map((vital) => {
      const row = made("div", `hl-row r-${vital.label.toLowerCase()} s-${vital.state}`);
      const head = made("div", "hl-row-head");
      const label = made("span", "hl-row-label");
      label.textContent = vital.label;
      const value = made("span", "hl-row-value");
      value.textContent = vital.value;
      head.append(label, value);
      row.append(head);
      if (vital.pct !== null) {
        const bar = made("div", "hl-bar");
        const fill = made("span", "hl-bar-fill");
        fill.style.transform = `scaleX(${vital.pct / 100})`;
        bar.append(fill);
        row.append(bar);
      }
      return row;
    }),
  );
  return true;
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showCode(open, now) {
  const box = byId("code");
  const details = open?.page.id === "code" ? detailsShown(detail, "code", Date.now()) : null;
  const shown = open !== null && isCodePage(details);
  stage.classList.toggle("coded", shown);
  box.hidden = !shown;
  if (!shown || open === null || !isCodePage(details)) return false;
  setText(byId("cd-by"), byLine(open.page.by) || "On the wall");
  byId("cd-left").style.transform = `scaleX(${pageLeftMs(open, now) / pageLengthMs(open)})`;
  const key = JSON.stringify(details);
  if (box.dataset.shown === key) return true;
  box.dataset.shown = key;
  const view = codeView(details, new Date());
  setText(byId("cd-tests-title"), view.testsTitle);
  setText(byId("cd-tests-empty"), view.testsEmpty);
  setText(byId("cd-heat-title"), view.heatTitle);
  setText(byId("cd-heat-empty"), view.heatEmpty);
  setText(byId("cd-latest-empty"), view.latestEmpty);
  setText(byId("cd-note"), codeNote);
  byId("cd-pills").replaceChildren(
    ...view.pills.map((pill) => {
      const one = made("span", `cd-pill t-${pill.tone}`);
      one.textContent = pill.text;
      return one;
    }),
  );
  byId("cd-bars").replaceChildren(
    ...view.bars.map((bar) => {
      const one = made("div", `cd-bar${bar.failing ? " failing" : ""}`);
      Object.assign(one.style, { left: `${bar.left}px`, top: `${skylineBase - 88 - bar.height}px`, height: `${bar.height}px` });
      const shape = made("span", "cd-bar-shape");
      shape.setAttribute("aria-hidden", "true");
      const count = made("span", "cd-bar-count");
      count.textContent = bar.count;
      const name = made("span", "cd-bar-name");
      name.textContent = bar.name;
      one.append(shape, count, name);
      return one;
    }),
  );
  const width = view.cols === 0 ? 0 : Math.floor((445 - (view.cols - 1) * 6) / view.cols);
  byId("cd-cells").replaceChildren(
    ...view.cells.map((cell) => {
      const one = made("span", `cd-cell l-${cell.level}${cell.today ? " today" : ""}${cell.unknown ? " unknown" : ""}`);
      Object.assign(one.style, { left: `${cell.col * (width + 6)}px`, top: `${cell.row * 29}px`, width: `${width}px` });
      return one;
    }),
  );
  byId("cd-commits").replaceChildren(
    ...view.latest.map((commit) => {
      const one = made("div", "cd-commit");
      const sha = made("span", "cd-sha");
      sha.textContent = commit.sha;
      const what = made("span", "cd-what");
      what.textContent = commit.what;
      const where = made("span", "cd-where");
      where.textContent = commit.where;
      one.append(sha, what, where);
      return one;
    }),
  );
  return true;
}

/**
 * @param {import("./wall-how.js").SpotView} spot
 * @param {"step" | "sat"} kind
 * @returns {HTMLElement}
 */
function howSpot(spot, kind) {
  const one = made("div", `hw-${kind} p-${spot.id} s-${spot.state} t-${spot.tone}${spot.lit ? " lit" : ""}${spot.muted ? " muted" : ""}${kind === "sat" && spot.y < lineY ? " above" : ""}`);
  Object.assign(one.style, { left: `${spot.x - spot.size / 2}px`, top: `${spot.y - spot.size / 2}px`, width: `${spot.size}px`, height: `${spot.size}px` });
  const extras = spot.id === "claude" ? ["hw-orbit", "hw-glow"] : spot.id === "voice" ? ["hw-wave", "hw-wave late"] : [];
  for (const name of [...extras, "hw-ring"]) {
    const shape = made("span", name);
    shape.setAttribute("aria-hidden", "true");
    one.append(shape);
  }
  if (spot.id === "whisper") {
    const dots = made("span", "hw-dots");
    dots.setAttribute("aria-hidden", "true");
    dots.append(made("span", "hw-dot"), made("span", "hw-dot"), made("span", "hw-dot"));
    one.append(dots);
  }
  const text = made("div", "hw-text");
  const name = made("span", "hw-name");
  name.textContent = spot.name;
  const note = made("span", "hw-note-line");
  note.textContent = spot.note;
  text.append(name, note);
  one.append(text);
  if (spot.secs !== undefined) {
    const secs = made("span", "hw-secs");
    secs.textContent = spot.secs;
    one.append(secs);
  }
  return one;
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showHow(open, now) {
  const box = byId("how");
  const details = open?.page.id === "how" ? detailsShown(detail, "how", Date.now()) : null;
  const shown = open !== null && isHowPage(details);
  stage.classList.toggle("explained", shown);
  box.hidden = !shown;
  if (!shown || open === null || !isHowPage(details)) return false;
  setText(byId("hw-by"), byLine(open.page.by) || "On the wall");
  byId("hw-left").style.transform = `scaleX(${pageLeftMs(open, now) / pageLengthMs(open)})`;
  const shownMs = open.page.ageMs + Math.max(0, now - open.seenAt);
  box.classList.toggle("listing", listingNow(details.groups?.length ?? 0, shownMs));
  const turn = groupsTurn(details.groups?.length ?? 0, shownMs);
  const connected = state.pictureFailures < failuresBeforeLost && state.jarvisFailures < failuresBeforeLost;
  const mode = state.picture?.mode ?? null;
  const pose = poseFor({ jarvis: state.jarvis, connected, mode, phase: state.picture?.phase ?? "daytime" });
  const key = JSON.stringify([details, pose, mode, turn]);
  if (box.dataset.shown === key) return true;
  box.dataset.shown = key;
  const view = howView(details, pose, mode);
  for (const flow of ["demo", "ask", "think", "reply", "still"]) box.classList.toggle(`flow-${flow}`, view.flow === flow);
  setText(byId("hw-note"), view.note);
  byId("hw-pills").replaceChildren(
    ...view.pills.map((pill) => {
      const one = made("span", `hw-pill t-${pill.tone}`);
      one.textContent = pill.text;
      return one;
    }),
  );
  byId("hw-links").replaceChildren(
    ...view.sats.map((sat) => {
      const dx = sat.x - howCentre.x;
      const dy = sat.y - howCentre.y;
      const one = made("span", `hw-link s-${sat.state}${sat.lit ? " lit" : ""}`);
      Object.assign(one.style, { left: `${howCentre.x}px`, top: `${howCentre.y}px`, width: `${Math.round(Math.hypot(dx, dy))}px`, transform: `rotate(${((Math.atan2(dy, dx) * 180) / Math.PI).toFixed(1)}deg)` });
      return one;
    }),
  );
  byId("hw-steps").replaceChildren(...view.steps.map((spot) => howSpot(spot, "step")));
  byId("hw-sats").replaceChildren(...view.sats.map((spot) => howSpot(spot, "sat")));
  byId("hw-groups").replaceChildren(
    ...groupsShown(view.groups, turn).map((group) => {
      const one = made("div", `hw-group s-${group.state}`);
      const name = made("span", "hw-group-name");
      name.textContent = group.name;
      const says = made("span", "hw-group-says");
      says.textContent = group.says;
      one.append(name, says);
      return one;
    }),
  );
  return true;
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showBrain(open, now) {
  const box = byId("brain");
  const details = open?.page.id === "brain" ? detailsShown(detail, "brain", Date.now()) : null;
  const shown = open !== null && isBrainPage(details);
  stage.classList.toggle("starry", shown);
  box.hidden = !shown;
  if (!shown || open === null || !isBrainPage(details)) return false;
  setText(byId("br-by"), byLine(open.page.by) || "On the wall");
  byId("br-left").style.transform = `scaleX(${pageLeftMs(open, now) / pageLengthMs(open)})`;
  const key = JSON.stringify(details);
  if (box.dataset.shown === key) return true;
  box.dataset.shown = key;
  const view = brainView(details, new Date());
  box.classList.toggle("has-comet", view.comet);
  setText(byId("br-empty"), view.empty);
  setText(byId("br-note"), view.note);
  byId("br-links").replaceChildren(
    ...view.links.map((link) => {
      const one = made("span", `br-link s-${link.strength}`);
      Object.assign(one.style, { left: `${link.x}px`, top: `${link.y}px`, width: `${link.len}px`, transform: `rotate(${link.deg}deg)` });
      return one;
    }),
  );
  byId("br-clusters").replaceChildren(
    ...view.clusters.map((cluster) => {
      const one = made("div", `br-cluster t-${cluster.tone}`);
      Object.assign(one.style, { left: `${cluster.x}px`, top: `${cluster.y}px` });
      const haze = made("span", "br-haze");
      haze.setAttribute("aria-hidden", "true");
      Object.assign(haze.style, { left: `${-cluster.radius * 1.6}px`, top: `${-cluster.radius * 1.6}px`, width: `${cluster.radius * 3.2}px`, height: `${cluster.radius * 3.2}px` });
      const spin = made("div", "br-spin");
      spin.setAttribute("aria-hidden", "true");
      spin.style.animationDuration = `${cluster.spin}s`;
      spin.append(
        ...cluster.stars.map((star) => {
          const dot = made("span", `br-star${star.bright ? " bright" : ""}`);
          Object.assign(dot.style, { left: `${star.x}px`, top: `${star.y}px`, width: `${star.d}px`, height: `${star.d}px`, animationDuration: `${star.twinkle}s`, animationDelay: `${star.delay}s` });
          return dot;
        }),
      );
      const text = made("div", "br-text");
      text.style.top = `${cluster.radius + 12}px`;
      const label = made("span", "br-label");
      label.textContent = cluster.label;
      const note = made("span", "br-cluster-note");
      note.textContent = cluster.note;
      text.append(label, note);
      one.append(haze, spin, text);
      return one;
    }),
  );
  byId("br-rows").replaceChildren(
    ...view.rows.map((row) => {
      const one = made("div", "br-row");
      const label = made("span", "br-row-label");
      label.textContent = row.label;
      const value = made("span", `br-row-value t-${row.tone}`);
      value.textContent = row.value;
      one.append(label, value);
      return one;
    }),
  );
  byId("br-waiting").replaceChildren(
    ...view.inbox.map((title) => {
      const one = made("span", "br-waiting-note");
      one.textContent = title;
      return one;
    }),
  );
  byId("br-notes").replaceChildren(
    ...view.latest.map((note) => {
      const one = made("div", "br-latest-note");
      const title = made("span", "br-latest-title");
      title.textContent = note.title;
      const about = made("span", "br-latest-about");
      about.textContent = note.about;
      const where = made("span", "br-latest-where");
      where.textContent = note.where;
      one.append(title, about, where);
      return one;
    }),
  );
  return true;
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showTimeline(open, now) {
  const box = byId("timeline");
  const details = open?.page.id === "timeline" ? detailsShown(detail, "timeline", Date.now()) : null;
  const shown = open !== null && isTimelinePage(details);
  stage.classList.toggle("traced", shown);
  box.hidden = !shown;
  if (!shown || open === null || !isTimelinePage(details)) return false;
  setText(byId("tl-by"), byLine(open.page.by) || "On the wall");
  byId("tl-left").style.transform = `scaleX(${pageLeftMs(open, now) / pageLengthMs(open)})`;
  const key = JSON.stringify(details);
  if (box.dataset.shown === key) return true;
  box.dataset.shown = key;
  const view = timelineView(details);
  setText(byId("tl-note"), view.note);
  byId("tl-line").setAttribute("points", view.line);
  byId("tl-pills").replaceChildren(
    ...view.pills.map((pill) => {
      const one = made("span", `tl-pill t-${pill.tone}`);
      one.textContent = pill.text;
      return one;
    }),
  );
  byId("tl-trail").replaceChildren(
    ...view.trail.map((dot) => {
      const one = made("span", `tl-dot${dot.done ? " done" : ""}`);
      Object.assign(one.style, { left: `${dot.x - 1}px`, top: `${dot.y - 1}px` });
      return one;
    }),
  );
  byId("tl-flows").replaceChildren(
    ...Array.from({ length: 6 }, (_, i) => {
      const one = made("span", "tl-flow");
      Object.assign(one.style, { offsetPath: `path("${view.flowPath}")`, animationDelay: `${-i * 1.5}s` });
      return one;
    }),
  );
  byId("tl-marks").replaceChildren(
    ...view.marks.map((mark) => {
      const one = made("div", `tl-mark k-${mark.kind} t-${mark.tone}${mark.above ? " above" : ""}`);
      Object.assign(one.style, { left: `${mark.x}px`, top: `${mark.y}px` });
      const dot = made("span", "tl-spot");
      dot.setAttribute("aria-hidden", "true");
      Object.assign(dot.style, { width: `${mark.d}px`, height: `${mark.d}px`, left: `${-mark.d / 2}px`, top: `${-mark.d / 2}px` });
      const text = made("div", "tl-text");
      const when = made("span", "tl-when");
      when.textContent = mark.when;
      const title = made("span", "tl-name");
      title.textContent = mark.title;
      const note = made("span", "tl-note-line");
      note.textContent = mark.note;
      text.append(when, title, note);
      one.append(dot, text);
      return one;
    }),
  );
  return true;
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showSensors(open, now) {
  const box = byId("sensors");
  const got = open?.page.id === "sensors" ? detailsShown(detail, "sensors", Date.now()) : null;
  const shown = open !== null && isSensorsPage(got);
  stage.classList.toggle("wsn-shown", shown);
  box.hidden = !shown;
  if (open === null || !isSensorsPage(got)) return false;
  setText(byId("wsn-by"), byLine(open.page.by) || "On the wall");
  byId("wsn-left").style.transform = `scaleX(${pageLeftMs(open, now) / pageLengthMs(open)})`;
  const view = sensorsView(got, now);
  const key = JSON.stringify(view);
  if (box.dataset.shown === key) return true;
  box.dataset.shown = key;
  box.classList.toggle("wsn-quiet", view.tone === "quiet");
  setText(byId("wsn-headline"), view.headline);
  setText(byId("wsn-sub"), view.sub);
  const big = byId("wsn-big");
  big.hidden = view.big === null;
  big.classList.toggle("wsn-silent", view.big?.quiet === true);
  setText(byId("wsn-temp"), view.big?.temp ?? "");
  setText(byId("wsn-humidity"), view.big?.humidity ?? "");
  setText(byId("wsn-label"), view.big?.label ?? "");
  byId("wsn-tiles").replaceChildren(
    ...view.tiles.map((tile) => {
      const one = made("li", `wsn-tile${tile.tone === "warm" ? " wsn-warm" : tile.tone === "quiet" ? " wsn-silent" : ""}`);
      one.append(line("wsn-tile-label", tile.label), line("wsn-tile-value", tile.value), line("wsn-tile-sub", tile.sub));
      return one;
    }),
  );
  return true;
}

/**
 * @param {import("./wall-shared.js").SharedRowView} row
 * @returns {HTMLElement}
 */
function sharedRow(row) {
  const one = made("li", `sh-item${row.print ? " sh-print" : ""}`);
  one.append(line("sh-item-title", row.title));
  if (row.words !== "") one.append(line("sh-item-words", row.words));
  one.append(line("sh-item-meta", row.meta));
  return one;
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showModel(open, now) {
  const box = byId("model");
  const got = open?.page.id === "model" ? detailsShown(detail, "model", Date.now()) : null;
  const page = isModelPage(got) ? got : null;
  const shown = open !== null && page !== null;
  stage.classList.toggle("wmd-shown", shown);
  box.hidden = !shown;
  const body = byId("wmd-body");
  if (open === null || page === null) {
    if (box.dataset.shown !== undefined) {
      delete box.dataset.shown;
      const loaded = preactPages.loaded("wall-model-view");
      if (isModelDrawer(loaded)) loaded.forgetModel(body);
      body.replaceChildren();
    }
    return false;
  }
  setText(byId("wmd-by"), byLine(open.page.by) || "On the wall");
  byId("wmd-left").style.transform = `scaleX(${Math.min(1, pageLeftMs(open, now) / pageLengthMs(open))})`;
  const views = preactPages.viewsFor("wall-model-view");
  const drawer = isModelDrawer(views) ? views : null;
  if (drawer === null) return true;
  const view = modelView(page);
  const key = JSON.stringify(view);
  if (box.dataset.shown === key) return true;
  box.dataset.shown = key;
  setText(byId("wmd-title"), view.title);
  setText(byId("wmd-author"), view.by);
  setText(byId("wmd-licence"), view.licence);
  setText(byId("wmd-plate"), view.plateWords);
  setText(byId("wmd-hint"), view.hint);
  drawer.drawModel(body, view);
  return true;
}

/**
 * @param {import("./wall-models.js").ModelsCardView} card
 * @returns {HTMLElement}
 */
function modelsCard(card) {
  const one = made("li", "mdl-card");
  if (card.picture === null) one.append(line("mdl-picture mdl-letter", card.letter));
  else {
    const picture = /** @type {HTMLImageElement} */ (made("img", "mdl-picture"));
    picture.alt = "";
    picture.src = card.picture;
    one.append(picture);
  }
  const words = made("div", "mdl-words");
  const chips = made("div", "mdl-chips");
  chips.append(line("mdl-licence", card.licence), line("mdl-source", card.source));
  words.append(line("mdl-name", card.title), line("mdl-author", card.by), chips, line("mdl-facts", card.facts));
  one.append(words);
  return one;
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showModels(open, now) {
  const box = byId("models");
  const got = open?.page.id === "models" ? detailsShown(detail, "models", Date.now()) : null;
  const shown = open !== null && isModelsPage(got);
  stage.classList.toggle("mdl-shown", shown);
  box.hidden = !shown;
  if (open === null || !isModelsPage(got)) return false;
  setText(byId("mdl-by"), byLine(open.page.by) || "On the wall");
  byId("mdl-left").style.transform = `scaleX(${pageLeftMs(open, now) / pageLengthMs(open)})`;
  const view = modelsView(got);
  const key = JSON.stringify(view);
  if (box.dataset.shown === key) return true;
  box.dataset.shown = key;
  box.classList.toggle("mdl-quiet", view.tone === "quiet");
  setText(byId("mdl-headline"), view.headline);
  setText(byId("mdl-sub"), view.sub);
  byId("mdl-cards").replaceChildren(...view.cards.map(modelsCard));
  setText(byId("mdl-note"), view.note);
  return true;
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showShared(open, now) {
  const box = byId("shared");
  const got = open?.page.id === "shared" ? detailsShown(detail, "shared", Date.now()) : null;
  const shown = open !== null && isSharedPage(got);
  stage.classList.toggle("sh-shown", shown);
  box.hidden = !shown;
  if (open === null || !isSharedPage(got)) return false;
  setText(byId("sh-by"), byLine(open.page.by) || "On the wall");
  byId("sh-left").style.transform = `scaleX(${pageLeftMs(open, now) / pageLengthMs(open)})`;
  const view = sharedView(got, now);
  const key = JSON.stringify(view);
  if (box.dataset.shown === key) return true;
  box.dataset.shown = key;
  box.classList.toggle("sh-quiet", view.tone === "quiet");
  setText(byId("sh-headline"), view.headline);
  setText(byId("sh-sub"), view.sub);
  byId("sh-latest").replaceChildren(...view.latest.map(sharedRow));
  setText(byId("sh-latest-none"), view.latestNone);
  setText(byId("sh-latest-more"), view.latestMore);
  setText(byId("sh-print-title"), view.printTitle);
  byId("sh-print").replaceChildren(...view.print.map(sharedRow));
  setText(byId("sh-print-none"), view.printNone);
  setText(byId("sh-print-more"), view.printMore);
  return true;
}

const wallLapse = { key: "", book: /** @type {import("./lapse.js").Flipbook | null} */ (null), asked: "", found: /** @type {import("./lapse.js").Lapse | null} */ (null) };

/**
 * @param {HTMLElement | null} holder
 * @param {{ id: string, frames: number[], fps: number } | null} play
 * @param {string} className
 */
function playWallLapse(holder, play, className) {
  const key = holder === null || play === null ? "" : `${holder.id} ${play.id} ${play.frames.length}`;
  if (key === wallLapse.key) return;
  wallLapse.book?.stop();
  wallLapse.book = null;
  wallLapse.key = key;
  if (holder === null || play === null) return;
  wallLapse.book = createFlipbook({
    id: play.id,
    frames: play.frames,
    everyMs: () => flipEveryMs(play.fps, document.body.classList.contains("low-power")),
    loop: true,
    makeImage: () => {
      const picture = document.createElement("img");
      picture.className = className;
      picture.alt = "";
      return picture;
    },
    show: (picture) => {
      if (wallLapse.key !== key) return;
      holder.replaceChildren(picture);
      holder.hidden = false;
    },
    later: (run, ms) => setTimeout(run, ms),
    cancel: (timer) => clearTimeout(timer),
  });
  wallLapse.book.play();
}

/**
 * @param {string | null} last
 */
function followPrinterLapse(last) {
  if (last === null) {
    wallLapse.asked = "";
    wallLapse.found = null;
    if (wallLapse.key.startsWith("prw-")) playWallLapse(null, null, "");
    return;
  }
  if (wallLapse.found !== null && wallLapse.found.id === last) return playWallLapse(byId("prw-camera-picture"), wallLapse.found, "prw-picture");
  if (wallLapse.asked === last) return;
  wallLapse.asked = last;
  void fetch("/api/printer/lapse", { cache: "no-store" })
    .then(async (response) => (response.ok ? (await response.json())?.lapse : null))
    .then((lapse) => {
      if (wallLapse.asked === last && isLapse(lapse) && lapse.id === last) wallLapse.found = lapse;
    })
    .catch(() => undefined);
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showLapse(open, now) {
  const box = byId("timelapse");
  const got = open?.page.id === "timelapse" ? detailsShown(detail, "timelapse", Date.now()) : null;
  const shown = open !== null && isLapsePage(got);
  stage.classList.toggle("lps-shown", shown);
  box.hidden = !shown;
  if (open === null || !isLapsePage(got)) {
    if (wallLapse.key.startsWith("lps-")) playWallLapse(null, null, "");
    return false;
  }
  setText(byId("lps-by"), byLine(open.page.by) || "On the wall");
  byId("lps-left").style.transform = `scaleX(${pageLeftMs(open, now) / pageLengthMs(open)})`;
  const view = lapseWallView(got);
  box.classList.toggle("lps-none", view.play === null);
  setText(byId("lps-name"), view.title);
  setText(byId("lps-sub"), view.sub);
  if (view.play === null) byId("lps-picture").hidden = true;
  playWallLapse(view.play === null ? null : byId("lps-picture"), view.play, "lps-frame");
  return true;
}

/**
 * @param {import("./wall-printer.js").WallFault} fault
 * @returns {HTMLElement}
 */
function printerFault(fault) {
  const row = document.createElement("li");
  row.className = "prw-fault";
  const text = document.createElement("span");
  text.className = "prw-fault-text";
  text.textContent = fault.text;
  const code = document.createElement("span");
  code.className = "prw-fault-code";
  code.textContent = fault.code;
  row.append(text, code);
  return row;
}

let printerCameraAsked = "";
let printerCameraShown = "";
let printerCameraWaiting = false;
let printerCameraAt = 0;

/**
 * @param {import("./wall-printer.js").CameraPlan} plan
 * @param {boolean} pictured
 */
function showPrinterCamera(plan, pictured) {
  const slot = byId("prw-camera");
  const holder = byId("prw-camera-picture");
  if (plan.kind === "none") {
    printerCameraAsked = "";
    printerCameraShown = "";
    holder.replaceChildren();
    setText(byId("prw-camera-words"), "");
    slot.hidden = true;
    byId("printer").classList.toggle("prw-pictured", pictured);
    return;
  }
  setText(byId("prw-camera-words"), plan.words);
  const kind = plan.kind;
  if (printerCameraShown !== "" && !printerCameraShown.startsWith(kind)) {
    printerCameraShown = "";
    holder.replaceChildren();
  }
  slot.hidden = printerCameraShown === "" && plan.words === "";
  byId("printer").classList.toggle("prw-pictured", pictured || !slot.hidden);
  if (plan.address === printerCameraAsked || printerCameraWaiting) return;
  printerCameraAsked = plan.address;
  printerCameraWaiting = true;
  const next = document.createElement("img");
  next.className = "prw-picture";
  next.alt = "";
  next.onload = () => {
    printerCameraWaiting = false;
    if (kind === "live") printerCameraAt = Date.now();
    if (!printerCameraAsked.startsWith(`/api/printer/camera${kind === "last" ? "/last" : "?"}`)) return;
    printerCameraShown = `${kind} ${plan.address}`;
    holder.replaceChildren(next);
    slot.hidden = false;
    byId("printer").classList.add("prw-pictured");
  };
  next.onerror = () => {
    printerCameraWaiting = false;
    if (kind === "live" && printerCameraShown.startsWith("live") && Date.now() - printerCameraAt > 15_000) {
      printerCameraShown = "";
      holder.replaceChildren();
    }
  };
  next.src = plan.address;
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showPrinter(open, now) {
  const box = byId("printer");
  const got = open?.page.id === "printer" ? detailsShown(detail, "printer", Date.now()) : null;
  const shown = open !== null && isPrinterPage(got);
  stage.classList.toggle("prw-shown", shown);
  box.hidden = !shown;
  if (!shown && printerCameraAsked !== "") showPrinterCamera({ kind: "none" }, false);
  followPrinterLapse(open !== null && isPrinterPage(got) && cameraPlan(got, Date.now()).kind === "last" ? (got.camera?.last ?? null) : null);
  if (open === null || !isPrinterPage(got)) return false;
  setText(byId("prw-by"), byLine(open.page.by) || "On the wall");
  byId("prw-left").style.transform = `scaleX(${pageLeftMs(open, now) / pageLengthMs(open)})`;
  const view = printerWallView(got);
  showPrinterCamera(cameraPlan(got, Date.now()), platePictureAddress(view.plate) !== null);
  const key = JSON.stringify(view);
  if (box.dataset.shown === key) return true;
  box.dataset.shown = key;
  for (const tone of ["ok", "quiet", "amber", "red"]) box.classList.toggle(`prw-${tone}`, view.tone === tone);
  setText(byId("prw-word"), view.word);
  setText(byId("prw-percent"), view.percent);
  setText(byId("prw-done"), view.done);
  setText(byId("prw-sub"), view.sub);
  setText(byId("prw-layers"), view.layers);
  byId("prw-bar").hidden = view.bar === null;
  byId("prw-fill").style.transform = `scaleX(${view.bar ?? 0})`;
  setText(byId("prw-temps"), view.temps.join(" · "));
  setText(byId("prw-name"), view.name);
  const picture = /** @type {HTMLImageElement} */ (byId("prw-plate-picture"));
  const address = platePictureAddress(view.plate);
  byId("prw-plate").hidden = address === null;
  box.classList.toggle("prw-pictured", address !== null || !byId("prw-camera").hidden);
  if (address === null) picture.removeAttribute("src");
  else if (picture.getAttribute("src") !== address) picture.src = address;
  byId("prw-faults").replaceChildren(...view.errors.map(printerFault));
  return true;
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showRoadmap(open, now) {
  const box = byId("roadmap");
  const got = open?.page.id === "roadmap" ? detailsShown(detail, "roadmap", Date.now()) : null;
  const shown = open !== null && isRoadmapPage(got);
  stage.classList.toggle("rm-shown", shown);
  box.hidden = !shown;
  if (open === null || !isRoadmapPage(got)) return false;
  setText(byId("rm-by"), byLine(open.page.by) || "On the wall");
  byId("rm-left").style.transform = `scaleX(${pageLeftMs(open, now) / pageLengthMs(open)})`;
  const view = roadmapView(got);
  const key = JSON.stringify(view);
  if (box.dataset.shown === key) return true;
  box.dataset.shown = key;
  box.classList.toggle("rm-warn", view.tone === "warn");
  box.classList.toggle("rm-quiet", view.tone === "quiet");
  box.classList.toggle("rm-long", view.long);
  setText(byId("rm-headline"), view.headline);
  setText(byId("rm-sub"), view.sub);
  setText(byId("rm-note"), view.note);
  byId("rm-columns").replaceChildren(
    ...view.columns.map((column) => {
      const one = made("section", `rm-column rm-c-${column.id}${column.empty ? " rm-none" : ""}`);
      const head = made("div", "rm-column-head");
      head.append(line("rm-column-title", column.title), line("rm-column-count", column.count));
      const list = made("ol", "rm-items");
      list.append(
        ...column.items.map((item) => {
          const row = made("li", `rm-item${numberAbove(item.number, view.columns.length) ? " rm-stack" : ""}`);
          if (item.number !== "") row.append(line("rm-number", item.number));
          row.append(line("rm-item-title", item.title));
          if (item.note !== "") row.append(line("rm-item-note", item.note));
          return row;
        }),
      );
      one.append(head, list);
      if (column.more !== "") one.append(line("rm-more", column.more));
      return one;
    }),
  );
  return true;
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showToday(open, now) {
  const box = byId("today");
  const details = open?.page.id === "today" ? detailsShown(detail, "today", Date.now()) : null;
  const shown = open !== null && isTodayPage(details);
  stage.classList.toggle("flowing", shown);
  box.hidden = !shown;
  if (!shown || open === null || !isTodayPage(details)) return false;
  setText(byId("td-by"), byLine(open.page.by) || "On the wall");
  byId("td-left").style.transform = `scaleX(${pageLeftMs(open, now) / pageLengthMs(open)})`;
  const key = JSON.stringify(details);
  if (box.dataset.shown === key) return true;
  box.dataset.shown = key;
  const view = todayView(details);
  setText(byId("td-note"), view.note);
  byId("td-bed").setAttribute("points", view.river);
  byId("td-line").setAttribute("points", view.river);
  byId("td-empty").hidden = !view.empty;
  byId("td-pills").replaceChildren(
    ...view.pills.map((pill) => {
      const one = made("span", `td-pill t-${pill.tone}`);
      one.textContent = pill.text;
      return one;
    }),
  );
  byId("td-flows").replaceChildren(
    ...Array.from({ length: 8 }, (_, i) => {
      const one = made("span", "td-flow");
      Object.assign(one.style, { offsetPath: `path("${view.flowPath}")`, animationDelay: `${-i * 1.5}s` });
      return one;
    }),
  );
  byId("td-ticks").replaceChildren(
    ...view.ticks.map((tick) => {
      const one = made("span", `td-tick${tick.now ? " now" : ""}`);
      one.textContent = tick.text;
      one.style.left = `${tick.x}px`;
      return one;
    }),
  );
  byId("td-drops").replaceChildren(
    ...view.drops.map((drop) => {
      const one = made("div", `td-drop t-${drop.tone}${drop.newest ? " newest" : ""}`);
      Object.assign(one.style, { left: `${drop.x}px`, top: `${drop.y}px` });
      const spot = made("span", "td-spot");
      spot.setAttribute("aria-hidden", "true");
      one.append(spot);
      if (drop.label !== null) {
        const side = `${drop.label.above ? "above" : "below"}${drop.label.far ? " far" : ""}`;
        const stem = made("span", `td-stem ${side}`);
        stem.setAttribute("aria-hidden", "true");
        const reach = Math.abs(drop.label.edge - drop.y) - 10;
        Object.assign(stem.style, { top: drop.label.above ? `${drop.label.edge - drop.y + 2}px` : "8px", height: `${reach}px` });
        const label = made("div", `td-label ${side}`);
        Object.assign(label.style, drop.label.above ? { left: `${drop.label.x - drop.x}px`, bottom: `${drop.y - drop.label.edge}px` } : { left: `${drop.label.x - drop.x}px`, top: `${drop.label.edge - drop.y}px` });
        const when = made("span", "td-when");
        when.textContent = drop.label.time;
        const name = made("span", "td-name");
        name.textContent = drop.label.title;
        label.append(when, name);
        one.append(stem, label);
      }
      return one;
    }),
  );
  byId("td-key").replaceChildren(
    ...view.sources.map((source) => {
      const one = made("span", `td-key-item t-${source.tone}`);
      const dot = made("span", "td-key-dot");
      dot.setAttribute("aria-hidden", "true");
      const name = made("span", "td-key-name");
      name.textContent = source.name;
      const count = made("span", "td-key-count");
      count.textContent = String(source.count);
      one.append(dot, name, count);
      return one;
    }),
  );
  return true;
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showPhone(open, now) {
  const box = byId("phone");
  const details = open?.page.id === "phone" ? detailsShown(detail, "phone", Date.now()) : null;
  const shown = open !== null && isPhonePage(details);
  stage.classList.toggle("hunting", shown);
  box.hidden = !shown;
  if (!shown || open === null || !isPhonePage(details)) return false;
  setText(byId("ph-by"), byLine(open.page.by) || "On the wall");
  byId("ph-left").style.transform = `scaleX(${pageLeftMs(open, now) / pageLengthMs(open)})`;
  const view = phoneView(details, Date.now() - detail.goodAt);
  box.classList.toggle("ringing", view.ringing);
  setText(byId("ph-head"), view.title);
  setText(byId("ph-big"), view.big);
  setText(byId("ph-sub"), view.sub);
  setText(byId("ph-hint"), view.hint ?? "");
  setText(byId("ph-last"), view.last ?? "");
  setText(byId("ph-note"), view.note);
  const key = JSON.stringify(view.steps);
  const list = byId("ph-steps");
  if (list.dataset.shown !== key) {
    list.dataset.shown = key;
    list.replaceChildren(
      ...view.steps.map((step) => {
        const one = made("li", `ph-step s-${step.state}`);
        const mark = made("span", "ph-mark");
        mark.setAttribute("aria-hidden", "true");
        const text = made("span", "ph-step-text");
        text.textContent = step.text;
        one.append(mark, text);
        return one;
      }),
    );
  }
  return true;
}

const preactPages = createPreactPages((url) => import(url));

/**
 * @param {WallPicture | null} picture
 * @param {number} now
 * @param {boolean} lookingUp
 * @returns {boolean}
 */
function showLeave(picture, now, lookingUp) {
  const box = byId("ln");
  const into = byId("ln-box");
  const got = picture === null ? null : /** @type {{ leave?: unknown }} */ (picture).leave;
  const leave = isWallLeave(got) ? got : null;
  leaving.wanted = leaveWanted({ leave, now, opened: pages.opened !== null, lookingUp, bedtime: picture?.phase === "bedtime", guest: picture?.mode === "guest" });
  const views = leaving.wanted ? preactPages.viewsFor("wall-train-view") : null;
  const drawer = isTrainDrawer(views) ? views : null;
  const on = leave !== null && leaving.wanted && drawer !== null;
  document.body.classList.toggle("ln-on", on);
  box.hidden = !on;
  box.setAttribute("aria-hidden", String(!on));
  if (leave === null || drawer === null || !on) {
    if (into.dataset.shown !== undefined) {
      delete into.dataset.shown;
      const loaded = preactPages.loaded("wall-train-view");
      if (isTrainDrawer(loaded)) loaded.forgetLeave(into);
    }
    return false;
  }
  const shownDetails = detailsShown(detail, "train", Date.now());
  const view = leavePageView(leave, isTrainMore(shownDetails) ? shownDetails : null, { now, clock: londonClock(new Date(now)) });
  const key = JSON.stringify(view);
  if (into.dataset.shown !== key) {
    into.dataset.shown = key;
    drawer.drawLeave(into, view);
  }
  return true;
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showTrains(open, now) {
  const box = byId("tn");
  const into = byId("tn-box");
  const got = open?.page.id === "train" ? detailsShown(detail, "train", Date.now()) : null;
  const details = isTrainMore(got) ? got : null;
  const views = details === null ? null : preactPages.viewsFor("wall-train-view");
  const drawer = isTrainDrawer(views) ? views : null;
  const shown = open !== null && details !== null && drawer !== null;
  stage.classList.toggle("tn-shown", shown);
  box.hidden = !shown;
  if (open === null || details === null || drawer === null) {
    if (into.dataset.shown !== undefined) {
      delete into.dataset.shown;
      const loaded = preactPages.loaded("wall-train-view");
      if (isTrainDrawer(loaded)) loaded.forgetTrains(into);
    }
    return false;
  }
  byId("tn-left").style.transform = `scaleX(${pageLeftMs(open, now) / pageLengthMs(open)})`;
  const leave = /** @type {{ leave?: unknown }} */ (state.picture ?? {}).leave;
  const focus = isWallLeave(leave) ? leave.train : (state.picture?.train?.leaves ?? null);
  const view = trainPageView(details, { checkedAt: detail.at === "" ? "" : londonClock(new Date(detail.at)), focus, guest: state.picture?.mode === "guest" });
  const by = byLine(open.page.by) || "On the wall";
  const key = JSON.stringify([by, view]);
  if (into.dataset.shown !== key) {
    into.dataset.shown = key;
    drawer.drawTrains(into, view, by);
  }
  return true;
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showSets(open, now) {
  const box = byId("sets");
  const details = open?.page.id === "sets" ? detailsShown(detail, "sets", Date.now()) : null;
  const views = open?.page.id === "sets" ? preactPages.viewsFor("wall-sets-view") : null;
  const drawer = isSetsDrawer(views) ? views : null;
  const shown = open !== null && drawer !== null && isSetsPage(details);
  stage.classList.toggle("ps-shown", shown);
  box.hidden = !shown;
  if (!shown || open === null || drawer === null || !isSetsPage(details)) {
    const loaded = preactPages.loaded("wall-sets-view");
    if (isSetsDrawer(loaded) && box.dataset.shown !== undefined) {
      loaded.forgetSetChooser(byId("ps-cards"));
      delete box.dataset.shown;
    }
    return false;
  }
  setText(byId("ps-by"), byLine(open.page.by) || "On the wall");
  byId("ps-time-left").style.transform = `scaleX(${pageLeftMs(open, now) / pageLengthMs(open)})`;
  const key = JSON.stringify(details);
  if (box.dataset.shown === key) return true;
  box.dataset.shown = key;
  const view = setChooserView(details);
  setText(byId("ps-summary"), view.summary);
  setText(byId("ps-chooser-hint"), view.hint);
  drawer.drawSetChooser(byId("ps-cards"), view);
  return true;
}

/**
 * @param {number} now
 */
function showSetShow(now) {
  const box = byId("ps-show");
  const show = showOf(state.jarvis);
  const views = show === null ? null : preactPages.viewsFor("wall-sets-view");
  const drawer = isSetsDrawer(views) ? views : null;
  const on = show !== null && show.held !== "stay" && drawer !== null && pages.opened !== null && pages.opened.page.id === show.page.id;
  stage.classList.toggle("ps-on", on);
  box.hidden = !on;
  if (!on || show === null || drawer === null) {
    const loaded = preactPages.loaded("wall-sets-view");
    if (isSetsDrawer(loaded) && box.dataset.shown !== undefined) {
      loaded.forgetSetShow(byId("ps-show-box"));
      delete box.dataset.shown;
    }
    return;
  }
  const since = Math.max(0, now - state.jarvisAt);
  setText(byId("ps-when"), placeOf(show, since));
  byId("ps-left").style.transform = `scaleX(${leftShare(show, since)})`;
  const key = `${stillsKey(show, now)}|${show.page.id}|${show.held ?? ""}`;
  if (box.dataset.shown === key) return;
  box.dataset.shown = key;
  drawer.drawSetShow(byId("ps-show-box"), setShowView(show, state.picture));
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showGrowth(open, now) {
  const box = byId("growth");
  const details = open?.page.id === "growth" ? detailsShown(detail, "growth", Date.now()) : null;
  const views = open !== null && isGrowthPage(details) ? preactPages.viewsFor("wall-growth-view") : null;
  const drawer = isGrowthDrawer(views) ? views : null;
  const shown = open !== null && isGrowthPage(details) && drawer !== null;
  stage.classList.toggle("cg-shown", shown);
  box.hidden = !shown;
  if (!shown || open === null || drawer === null || !isGrowthPage(details)) return false;
  setText(byId("cg-by"), byLine(open.page.by) || "On the wall");
  byId("cg-bar").style.transform = `scaleX(${pageLeftMs(open, now) / pageLengthMs(open)})`;
  const key = JSON.stringify(details);
  if (box.dataset.shown === key) return true;
  box.dataset.shown = key;
  const view = growthView(details);
  setText(byId("cg-sub"), view.sub);
  setText(byId("cg-note"), view.note);
  drawer.drawGrowth(byId("cg-stage"), view);
  return true;
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showFootball(open, now) {
  const box = byId("football");
  const into = byId("fb-box");
  const got = open?.page.id === "football" ? detailsShown(detail, "football", Date.now()) : null;
  const page = isFootballPage(got) ? got : null;
  const views = page === null ? null : preactPages.viewsFor("wall-football-view");
  const drawer = isFootballDrawer(views) ? views : null;
  const on = open !== null && page !== null && drawer !== null;
  stage.classList.toggle("fb-shown", on);
  box.hidden = !on;
  if (open === null || page === null || drawer === null) {
    if (into.dataset.shown !== undefined) {
      delete into.dataset.shown;
      const loaded = preactPages.loaded("wall-football-view");
      if (isFootballDrawer(loaded)) loaded.forgetFootball(into);
    }
    return false;
  }
  setText(byId("fb-by"), byLine(open.page.by) || "On the wall");
  byId("fb-left").style.transform = `scaleX(${pageLeftMs(open, now) / pageLengthMs(open)})`;
  const view = footballPageView(page);
  const key = JSON.stringify(view);
  if (into.dataset.shown === key) return true;
  into.dataset.shown = key;
  drawer.drawFootball(into, view);
  return true;
}

/**
 * @param {import("./wall-orbit.js").RingSet | null} set
 */
function showRingTag(set) {
  const box = byId("so-tag");
  const views = set === null ? null : preactPages.viewsFor("wall-orbit-view");
  const drawer = isRingTagDrawer(views) ? views : null;
  const key = drawer === null || set === null ? "" : set;
  box.hidden = key === "";
  if (box.dataset.shown === key) return;
  box.dataset.shown = key;
  if (drawer !== null && set !== null) {
    drawer.drawRingTag(box, ringTagView(set));
    return;
  }
  const loaded = preactPages.loaded("wall-orbit-view");
  if (isRingTagDrawer(loaded)) loaded.forgetRingTag(box);
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showPageMap(open, now) {
  const box = byId("pages");
  const details = open?.page.id === "pages" ? detailsShown(detail, "pages", Date.now()) : null;
  const views = isPageMap(details) ? preactPages.viewsFor("wall-pages-view") : null;
  const drawer = isPageMapDrawer(views) ? views : null;
  const shown = open !== null && drawer !== null;
  stage.classList.toggle("listed", shown);
  box.hidden = !shown;
  if (open === null || drawer === null || !isPageMap(details)) return false;
  setText(byId("pm-by"), byLine(open.page.by) || "On the wall");
  byId("pm-left").style.transform = `scaleX(${pageLeftMs(open, now) / pageLengthMs(open)})`;
  const key = JSON.stringify(details);
  if (box.dataset.shown === key) return true;
  box.dataset.shown = key;
  const view = pageMapView(details);
  setText(byId("pm-summary"), view.summary);
  setText(byId("pm-note"), view.note);
  drawer.drawPageMap(byId("pm-panels"), view);
  return true;
}

const svgSpace = "http://www.w3.org/2000/svg";

/**
 * @param {string} tag
 * @param {string} className
 * @param {Record<string, string | number>} attributes
 * @returns {SVGElement}
 */
function drawn(tag, className, attributes) {
  const one = /** @type {SVGElement} */ (document.createElementNS(svgSpace, tag));
  if (className !== "") one.setAttribute("class", className);
  for (const [name, value] of Object.entries(attributes)) one.setAttribute(name, String(value));
  return one;
}

/**
 * @param {string} kind
 * @returns {SVGElement}
 */
function kindIcon(kind) {
  const icon = drawn("svg", "nw-icon", { viewBox: "-10 -10 20 20" });
  if (kind === "phone") icon.append(drawn("rect", "", { x: -3.5, y: -6.5, width: 7, height: 13, rx: 1.6 }), drawn("line", "", { x1: -1.2, y1: 4, x2: 1.2, y2: 4 }));
  else if (kind === "computer") icon.append(drawn("rect", "", { x: -5.5, y: -5, width: 11, height: 7.5, rx: 1 }), drawn("line", "", { x1: -7.5, y1: 5, x2: 7.5, y2: 5 }));
  else if (kind === "tv") icon.append(drawn("rect", "", { x: -7, y: -5.5, width: 14, height: 9, rx: 1 }), drawn("line", "", { x1: -3, y1: 6, x2: 3, y2: 6 }));
  else if (kind === "server") icon.append(drawn("rect", "", { x: -5, y: -6.5, width: 10, height: 5.5, rx: 1 }), drawn("rect", "", { x: -5, y: 1, width: 10, height: 5.5, rx: 1 }));
  else icon.append(drawn("circle", "", { cx: 0, cy: 0, r: 3.2 }));
  return icon;
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showNetwork(open, now) {
  const box = byId("network");
  const read = open?.page.id === "network" ? readNetworkPage(detailsShown(detail, "network", Date.now())) : null;
  const shown = open !== null && read !== null;
  stage.classList.toggle("networked", shown);
  box.hidden = !shown;
  if (open === null || read === null) return false;
  const details = read.page;
  const guestNow = state.picture?.mode === "guest";
  setText(byId("nw-by"), byLine(open.page.by) || "On the wall");
  byId("nw-left").style.transform = `scaleX(${pageLeftMs(open, now) / pageLengthMs(open)})`;
  const key = JSON.stringify([read, guestNow]);
  if (box.dataset.shown === key) return true;
  box.dataset.shown = key;
  const view = networkView(details, { guestNow, dropped: read.dropped });
  box.classList.toggle("nw-compact", view.mode === "compact");
  setText(byId("nw-core-sub"), view.centreSub);
  const core = /** @type {HTMLElement} */ (box.querySelector(".nw-core"));
  core.style.transform = `translate(${view.centre.x - view.centre.r}px, ${view.centre.y - view.centre.r}px)`;
  core.classList.toggle("nw-core-off", details.adguard.state !== "ok");
  setText(byId("nw-empty"), view.empty);
  byId("nw-empty").hidden = view.empty === "";
  setText(byId("nw-guest"), [view.guest, view.dropped].filter((line) => line !== "").join(" "));
  setText(byId("nw-note"), networkNote);
  byId("nw-totals").replaceChildren(
    ...view.totals.map((total) => {
      const one = made("div", "nw-total");
      const value = made("span", "nw-total-value");
      value.textContent = total.value;
      const label = made("span", "nw-total-label");
      label.textContent = total.label;
      one.append(value, label);
      return one;
    }),
  );
  byId("nw-sources").replaceChildren(
    ...view.sources.map((source) => {
      const one = made("div", `nw-source nw-s-${source.state}`);
      const dot = made("span", "nw-source-dot");
      dot.setAttribute("aria-hidden", "true");
      const name = made("span", "nw-source-name");
      name.textContent = source.name;
      const word = made("span", "nw-source-word");
      word.textContent = source.word;
      one.append(dot, name, word);
      if (source.why !== "") {
        const why = made("span", "nw-source-why");
        why.textContent = source.why;
        one.append(why);
      }
      return one;
    }),
  );
  byId("nw-lines").replaceChildren(
    ...view.trunks.map((line) => drawn("line", "nw-trunk", line)),
    ...view.links.map((link) => drawn("line", `nw-link${link.tailscale ? " nw-link-ts" : ""}${link.online ? "" : " nw-link-off"}`, { x1: link.x1, y1: link.y1, x2: link.x2, y2: link.y2 })),
  );
  byId("nw-devices").replaceChildren(
    ...view.devices.flatMap((device) => {
      const node = made("div", `nw-node nw-k-${device.kind} nw-${device.online}${device.adguard ? " nw-ag" : ""}${device.tailscale ? " nw-ts" : ""}`);
      node.style.transform = `translate(${device.x - device.r}px, ${device.y - device.r}px)`;
      node.style.width = `${device.r * 2}px`;
      node.style.height = `${device.r * 2}px`;
      if (device.adguard) {
        const ring = made("span", "nw-ring");
        ring.setAttribute("aria-hidden", "true");
        node.append(ring);
      }
      const dot = made("span", "nw-dot");
      dot.setAttribute("aria-hidden", "true");
      dot.append(kindIcon(device.kind));
      node.append(dot);
      const label = made("div", `nw-label nw-${device.online}${device.label.align === "right" ? " nw-label-right" : ""}`);
      label.style.transform = `translate(${device.label.left}px, ${device.label.top}px)`;
      label.style.width = `${device.label.width}px`;
      label.style.height = `${device.label.height}px`;
      const name = made("span", "nw-name");
      name.textContent = device.name;
      const address = made("span", "nw-address");
      address.textContent = device.address;
      const counts = made("span", "nw-counts");
      counts.textContent = device.counts;
      label.append(name, address, counts);
      if (device.sites.length > 0 && device.joined) {
        const sites = made("span", "nw-site");
        sites.textContent = device.sitesLine;
        label.append(sites);
      } else
        label.append(
          ...device.sites.map((site) => {
            const one = made("span", "nw-site");
            one.textContent = site;
            return one;
          }),
        );
      return [node, label];
    }),
  );
  return true;
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showMemory(open, now) {
  const box = byId("memory");
  const got = open?.page.id === "memory" ? detailsShown(detail, "memory", Date.now()) : null;
  const shown = open !== null && isMemoryPage(got);
  stage.classList.toggle("mem-shown", shown);
  box.hidden = !shown;
  if (open === null || !isMemoryPage(got)) return false;
  setText(byId("mem-by"), byLine(open.page.by) || "On the wall");
  byId("mem-left").style.transform = `scaleX(${pageLeftMs(open, now) / pageLengthMs(open)})`;
  const view = memoryView(got);
  const key = JSON.stringify(view);
  if (box.dataset.shown === key) return true;
  box.dataset.shown = key;
  box.classList.toggle("mem-warn", view.tone === "warn");
  box.classList.toggle("mem-quiet", view.tone === "quiet");
  setText(byId("mem-headline"), view.headline);
  setText(byId("mem-sub"), view.sub);
  setText(byId("mem-note"), view.note);
  setText(byId("mem-empty"), view.empty);
  byId("mem-empty").hidden = view.empty === "";
  byId("mem-meters").replaceChildren(
    ...view.meters.map((meter) => {
      const one = made("div", `mem-meter mem-t-${meter.tone}`);
      const track = made("span", "mem-meter-track");
      track.setAttribute("aria-hidden", "true");
      const fill = made("span", "mem-meter-fill");
      fill.style.width = `${meter.pct ?? 0}%`;
      track.append(fill);
      one.append(line("mem-meter-label", meter.label), line("mem-meter-value", meter.value), line("mem-meter-sub", meter.sub), track);
      return one;
    }),
  );
  byId("mem-rows").replaceChildren(
    ...view.rows.map((row) => {
      const one = made("li", `mem-row${row.top ? " mem-first" : ""}`);
      const track = made("span", "mem-row-track");
      track.setAttribute("aria-hidden", "true");
      const bar = made("span", "mem-row-bar");
      bar.style.width = `${row.width}%`;
      track.append(bar);
      const value = line("mem-row-value", row.value);
      value.append(line("mem-row-share", row.share));
      one.append(line("mem-row-name", row.name), track, value);
      return one;
    }),
  );
  return true;
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showGithub(open, now) {
  const box = byId("github");
  const read = open?.page.id === "github" ? readGithubPage(detailsShown(detail, "github", Date.now())) : null;
  const shown = open !== null && read !== null;
  stage.classList.toggle("gh-shown", shown);
  box.hidden = !shown;
  if (open === null || read === null) return false;
  setText(byId("gh-by"), byLine(open.page.by) || "On the wall");
  byId("gh-left").style.transform = `scaleX(${pageLeftMs(open, now) / pageLengthMs(open)})`;
  const view = githubView(read.page, { now: Date.now(), guestNow: state.picture?.mode === "guest", dropped: read.dropped });
  const key = JSON.stringify(view);
  if (box.dataset.shown === key) return true;
  box.dataset.shown = key;
  setText(byId("gh-count"), view.centre.count);
  setText(byId("gh-count-label"), view.centre.label);
  setText(byId("gh-count-sub"), view.centre.sub);
  setText(byId("gh-problem"), view.problem);
  byId("gh-problem").hidden = view.problem === "";
  setText(byId("gh-guest"), view.guest);
  setText(byId("gh-note"), view.note);
  byId("gh-repos").replaceChildren(
    ...view.repos.map((repo) => {
      const one = made("div", `gh-repo gh-t-${repo.tone}${repo.live ? " gh-live" : ""}`);
      one.style.transform = `translate(${repo.x}px, ${repo.y}px)`;
      one.style.setProperty("--gh-delay", `${repo.delay}s`);
      const world = made("span", "gh-world");
      world.setAttribute("aria-hidden", "true");
      world.style.width = `${repo.d}px`;
      world.style.height = `${repo.d}px`;
      world.style.left = `${-repo.d / 2}px`;
      world.style.top = `${-repo.d / 2}px`;
      const words = made("div", "gh-repo-words");
      words.style.top = `${repo.d / 2 + 6}px`;
      words.append(line("gh-repo-name", repo.name), line("gh-repo-note", repo.note));
      one.append(world, words);
      return one;
    }),
  );
  byId("gh-stats").replaceChildren(
    ...view.stats.map((stat) => {
      const one = made("div", `gh-stat gh-v-${stat.tone}`);
      const words = made("span", "gh-stat-words");
      words.append(line("gh-stat-label", stat.label));
      if (stat.sub !== "") words.append(line("gh-stat-sub", stat.sub));
      one.append(words, line("gh-stat-value", stat.value));
      return one;
    }),
  );
  byId("gh-bar").replaceChildren(
    ...view.languages.map((language) => {
      const one = made("span", `gh-bar-part gh-l-${language.tone}`);
      one.style.width = `${language.pct}%`;
      return one;
    }),
  );
  byId("gh-langs").replaceChildren(
    ...view.languages.map((language) => {
      const one = made("span", "gh-lang");
      const dot = made("span", `gh-lang-dot gh-l-${language.tone}`);
      dot.setAttribute("aria-hidden", "true");
      one.append(dot, line("gh-lang-name", `${language.name} ${language.pct}%`));
      return one;
    }),
  );
  byId("gh-langs").hidden = view.languages.length === 0;
  setText(byId("gh-year-sub"), view.year.sub);
  setText(byId("gh-year-empty"), view.year.empty);
  byId("gh-year-empty").hidden = view.year.empty === "";
  byId("gh-year").classList.toggle("gh-not-ready", !view.year.ready);
  byId("gh-months").replaceChildren(
    ...view.year.months.map((month) => {
      const one = line("gh-month", month.label);
      one.style.left = `${month.x}px`;
      return one;
    }),
  );
  byId("gh-cells").replaceChildren(
    ...view.year.cells.map((cell) => {
      const one = made("span", `gh-cell gh-c${cell.level}${cell.today ? " gh-today" : ""}`);
      one.style.transform = `translate(${cell.x}px, ${cell.y}px)`;
      return one;
    }),
  );
  return true;
}

/**
 * @param {import("./wall-media.js").PosterView} view
 * @param {string} className
 * @returns {HTMLElement}
 */
function posterTile(view, className) {
  const tile = made("div", `md-poster ${className}`);
  tile.setAttribute("aria-hidden", "true");
  tile.style.setProperty("--md-tone", view.tone);
  const letters = made("span", "md-letters");
  letters.textContent = view.letters;
  tile.append(letters);
  if (view.url === null) {
    tile.classList.add("md-no-poster");
    return tile;
  }
  const image = /** @type {HTMLImageElement} */ (made("img", "md-image"));
  image.alt = "";
  image.decoding = "async";
  image.referrerPolicy = "no-referrer";
  image.addEventListener("load", () => tile.classList.add("md-has-poster"), { once: true });
  image.addEventListener(
    "error",
    () => {
      image.remove();
      tile.classList.add("md-no-poster");
    },
    { once: true },
  );
  image.src = view.url;
  tile.append(image);
  return tile;
}

/**
 * @param {string} className
 * @param {string} text
 * @returns {HTMLElement}
 */
function line(className, text) {
  const one = made("span", className);
  one.textContent = text;
  return one;
}

/**
 * @param {import("./wall-media.js").Section} section
 * @param {string} name
 * @returns {HTMLElement}
 */
function mediaSection(section, name) {
  const box = made("section", `md-section md-${name}`);
  box.style.transform = `translate(${section.box.left}px, ${section.box.top}px)`;
  box.style.width = `${section.box.width}px`;
  box.style.height = `${section.box.height}px`;
  const head = made("div", "md-head");
  head.append(line("md-label", section.label));
  if (section.aside !== "") head.append(line("md-aside", section.aside));
  box.append(head);
  if (section.message !== "") box.append(line("md-message", section.message));
  return box;
}

/**
 * @param {number} share
 * @param {string} className
 * @returns {HTMLElement}
 */
function mediaBar(share, className) {
  const bar = made("span", `md-bar ${className}`);
  bar.setAttribute("aria-hidden", "true");
  const fill = made("span", "md-fill");
  fill.style.width = `${Math.max(0, Math.min(1, share)) * 100}%`;
  bar.append(fill);
  return bar;
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showMedia(open, now) {
  const box = byId("media");
  const read = open?.page.id === "media" ? readMediaPage(detailsShown(detail, "media", Date.now())) : null;
  const shown = open !== null && read !== null;
  stage.classList.toggle("watching-media", shown);
  box.hidden = !shown;
  if (open === null || read === null) return false;
  setText(byId("md-by"), byLine(open.page.by) || "On the wall");
  byId("md-left").style.transform = `scaleX(${pageLeftMs(open, now) / pageLengthMs(open)})`;
  const view = mediaView(read.page, { now: Date.now(), dropped: read.dropped });
  const key = JSON.stringify(view);
  if (box.dataset.shown === key) return true;
  box.dataset.shown = key;
  box.classList.toggle("md-all-out", view.mode === "empty");
  setText(byId("md-empty"), view.empty);
  byId("md-empty").hidden = view.empty === "";
  setText(byId("md-whys"), [view.whys, view.dropped].filter((part) => part !== "").join(" \u00b7 "));
  setText(byId("md-note"), view.note);
  byId("md-sources").replaceChildren(
    ...view.sources.map((source) => {
      const one = made("span", `md-source md-s-${source.state}`);
      const dot = made("span", "md-source-dot");
      dot.setAttribute("aria-hidden", "true");
      one.append(dot, line("md-source-name", source.name), line("md-source-word", source.word));
      return one;
    }),
  );
  if (view.mode === "empty") {
    byId("md-sections").replaceChildren();
    return true;
  }
  const playing = mediaSection(view.playing, "playing");
  const hero = view.playing.hero;
  if (hero !== null) {
    const card = made("div", `md-hero${hero.paused ? " md-paused" : ""}`);
    const words = made("div", "md-hero-words");
    words.append(line("md-hero-title", hero.title));
    if (hero.sub !== "") words.append(line("md-hero-sub", hero.sub));
    if (hero.where !== "") words.append(line("md-hero-where", hero.where));
    const state = made("div", "md-hero-state");
    if (hero.paused) state.append(line("md-pill md-pill-paused", "Paused"));
    if (hero.progress !== null) state.append(mediaBar(hero.progress, "md-hero-bar"), line("md-percent", hero.percent));
    words.append(state);
    card.append(posterTile(hero.poster, "md-hero-poster"), words);
    playing.append(card);
    if (view.playing.others.length > 0) {
      const others = made("div", "md-others");
      others.append(
        ...view.playing.others.map((other) => {
          const one = made("div", `md-other${other.paused ? " md-paused" : ""}`);
          const top = made("div", "md-other-top");
          top.append(line("md-other-title", other.sub === "" ? other.title : `${other.title} \u00b7 ${other.sub}`), line("md-other-state", other.paused ? "Paused" : other.percent));
          one.append(top);
          if (other.where !== "") one.append(line("md-other-where", other.where));
          if (other.progress !== null) one.append(mediaBar(other.progress, "md-other-bar"));
          return one;
        }),
      );
      playing.append(others);
    }
  }
  const newest = mediaSection(view.newest, "newest");
  if (view.newest.items.length > 0) {
    const row = made("div", "md-row");
    row.append(
      ...view.newest.items.map((item) => {
        const one = made("div", `md-new${item.newest ? " md-latest" : ""}`);
        one.append(posterTile(item.poster, "md-new-poster"), line("md-new-title", item.title), line("md-new-sub", item.sub), line("md-new-sub md-new-when", item.when));
        return one;
      }),
    );
    newest.append(row);
  }
  const coming = mediaSection(view.coming, "coming");
  if (view.coming.days.length > 0) {
    const strip = made("div", "md-strip");
    strip.append(
      ...view.coming.days.map((day) => {
        const one = made("div", `md-day${day.today ? " md-today" : ""}${day.chips.length === 0 ? " md-day-empty" : ""}`);
        one.style.width = `${day.width}px`;
        const head = made("div", "md-day-head");
        head.append(line("md-day-name", day.name), line("md-day-date", day.date));
        one.append(head);
        one.append(
          ...day.chips.map((chip) => {
            const item = made("div", `md-chip${chip.got ? " md-got" : ""}${chip.film ? " md-film" : ""}`);
            item.append(line("md-chip-title", chip.title), line("md-chip-sub", chip.got ? `\u2713 ${chip.sub}` : chip.sub));
            return item;
          }),
        );
        if (day.more !== "") one.append(line("md-day-more", day.more));
        return one;
      }),
    );
    coming.append(strip);
  }
  const downloads = mediaSection(view.downloads, "downloads");
  downloads.append(
    ...view.downloads.rows.map((row) => {
      const one = made("div", `md-download md-d-${row.state}`);
      const top = made("div", "md-download-top");
      top.append(line("md-download-name", row.name), line("md-download-word", row.word));
      one.append(top, mediaBar(row.progress, "md-download-bar"), line("md-download-meta", row.meta));
      return one;
    }),
  );
  const requests = mediaSection(view.requests, "requests");
  requests.append(
    ...view.requests.rows.map((row) => {
      const one = made("div", `md-request md-r-${row.status}`);
      const glyph = made("span", `md-glyph md-glyph-${row.kind}`);
      glyph.setAttribute("aria-hidden", "true");
      const words = made("div", "md-request-words");
      words.append(line("md-request-title", row.title), line("md-request-sub", row.sub));
      one.append(glyph, words, line("md-pill", row.pill));
      return one;
    }),
  );
  if (view.requests.hint !== "") requests.append(line("md-hint", view.requests.hint));
  byId("md-sections").replaceChildren(playing, newest, coming, downloads, requests);
  return true;
}

/**
 * @returns {Target[]}
 */
function targets() {
  /** @type {Target[]} */
  const list = [];
  if (!castShade.hidden) return list;
  if (newLook.covers()) {
    list.push(...newLook.targets());
    if (!fitChipBox.hidden) list.push({ kind: "fit", key: "fit", box: lookFitChip });
    return lockedTargets(list, state.picture, state.jarvis);
  }
  if (pages.opened !== null && !card.hidden) list.push({ kind: "card", key: pages.opened.page.id, box: { left: card.offsetLeft, top: card.offsetTop, width: card.offsetWidth, height: card.offsetHeight } });
  else if (!document.body.classList.contains("music-on") && !document.body.classList.contains("looking-up") && !document.body.classList.contains("big-timer") && !document.body.classList.contains("ln-on") && !document.body.classList.contains("g9-on") && !fullPages.some((name) => stage.classList.contains(name))) {
    list.push(...pointable(pages.boxes.filter((one) => !one.key.startsWith("so-")), pages.privateNow).map((one) => /** @type {Target} */ ({ kind: "item", key: one.key, box: one.box })));
    if (!state.resting) list.push(...state.flies.map((fly, i) => /** @type {Target} */ ({ kind: "firefly", key: String(i), box: fly.box })));
  }
  list.push(...tapTargets(stage.classList.contains("cv-shown") && !byId("canvas").hidden, shrunkUnderCaption(document.body.classList.contains("captioned"), fitClasses.find((fit) => byId("cv-box").classList.contains(fit)) ?? ""), [...byId("cv-box").querySelectorAll("[data-cv-tap]")].flatMap((element) => (element instanceof HTMLElement ? [{ key: element.dataset.cvTap ?? "", box: boxInStage(element) }] : []))));
  if (!fitChipBox.hidden) list.push({ kind: "fit", key: "fit", box: fitChip });
  list.push(...roomTargets());
  list.push(...claudePageTargets());
  return lockedTargets(list, state.picture, state.jarvis);
}

const screenName = touching ? null : newScreenId();
const copyName = newScreenId();
/** @type {{ word: "yes" | "no" | null, urgent: string, lit: string, places: boolean, again: AbortController, at: number }} */
const moreTold = { word: null, urgent: "", lit: "", places: false, again: new AbortController(), at: -Infinity };

/**
 * @returns {Target[]}
 */
function controlTargets() {
  if (!login.hidden || !setup.hidden) return [];
  if (newLook.covers()) return castShade.hidden ? lockedTargets(newLook.targets(true), state.picture, state.jarvis) : [];
  return targets().filter((one) => one.kind !== "fit" && one.kind !== "firefly");
}

/**
 * @returns {import("./wall-controls-show.js").Place}
 */
function controlPlace() {
  const opened = pages.opened;
  const up = newLook.covers() ? newLook.show.now() : null;
  const id = opened === null ? (up?.page ?? "home") : (opened.page.asked ?? opened.page).id;
  return { page: id, title: up?.title ?? opened?.page.title ?? "Home", ...(opened === null ? {} : { name: opened.page.title }), tab: up?.tab ?? null, tabs: up?.tabs.length ?? 0, opening: up !== null && newLook.show.opening(), open: opened !== null, ...(up !== null && newLook.show.lights() ? { lights: true } : {}) };
}

/**
 * @param {import("./wall-controls.js").Target} target
 * @returns {{ title: string, choose: string, now?: string, page?: string, say?: string }}
 */
function controlWords(target) {
  if (newLook.covers()) return newLook.show.words(target);
  if (target.kind === "card") return { title: pages.opened?.page.title ?? "This card", choose: "Close" };
  if (target.kind === "item") return { title: state.picture?.items.find((one) => one.key === target.key)?.label ?? "This", choose: "Open" };
  if (target.kind === "page") return { title: roomDoorTitles[target.key] ?? "This", choose: "Open", page: target.key };
  return { title: pages.opened?.page.title ?? "This", choose: "Choose" };
}

/**
 * @param {import("./wall-controls.js").Target} target
 * @returns {string | null}
 */
function controlTap(target) {
  if (newLook.covers()) {
    const opens = target.kind === "spot" && !touching ? newLook.show.opensAt(target.key) : null;
    if (opens === null) newLook.tap(target);
    return opens;
  }
  if (target.kind === "page") return target.key;
  pages.reached = /** @type {Target} */ (target);
  openReached(Date.now());
  pages.movedAt = -Infinity;
  return null;
}

/**
 * @returns {boolean}
 */
function controlPutBack() {
  if (newLook.covers() && newLook.show.putBack()) return true;
  if (pages.opened?.here === true) {
    pages.opened = null;
    render();
    return true;
  }
  return pages.opened === null && newLook.back();
}

/**
 * @param {string} path
 * @param {RequestInit} [init]
 * @returns {Promise<{ status: number, body: unknown }>}
 */
async function askControls(path, init = {}) {
  const response = await fetch(`/api/controls/${path}`, { cache: "no-store", signal: limited(state.running?.signal ?? new AbortController().signal, pictureLimitMs), ...init });
  if (!path.startsWith("pad") && refused(response)) return { status: 401, body: null };
  return { status: response.status, body: await response.json().catch(() => null) };
}

const controls = createWallControls({
  box: byId("controls"),
  targets: controlTargets,
  place: controlPlace,
  words: controlWords,
  tap: controlTap,
  more: () => (newLook.covers() ? newLook.show.more() : null),
  beside: (way) => newLook.covers() && newLook.show.beside(way),
  places: {
    now: () => newLook.placesUp(),
    go: (id, how) => newLook.show.go(id, how),
    refused: () => newLook.show.unwant(),
    draw: (within) => newLook.show.pictures(within),
  },
  driven: robotDriven,
  turnsIt: () => newLook.held(),
  tellMore: () => void newLook.tap({ kind: "more", key: "more" }),
  putBack: controlPutBack,
  putsBack: () => newLook.putsBack(),
  guest: () => state.picture?.mode === "guest",
  pageRun: () => (controlPlace().page === "music" ? musicRuns : []),
  ask: (body) => askControls("do", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ screen: screenName ?? copyName, press: null, ...body }) }),
  menu: () => askControls("menu"),
  missed: tellMissed,
  changed: (what) => {
    if (what === "now") tellNow();
    newLook.show.stage?.again();
  },
  used: () => {
    const now = Date.now();
    pages.movedAt = -Infinity;
    pages.opened = heldOpen(pages.opened, now + pageKeptMs, now);
    newLook.show.feed.roomAgain();
    drawPointer(now);
    tellNow();
  },
  lit: () => tellNow(),
  now: () => Date.now(),
  later: (run, ms) => void setTimeout(run, ms),
  still: () => stillNow(stillMotion.matches, state.picture),
  locked: () => lockedDown(state.picture, state.jarvis),
  ...(casting.asked ? { answer: (/** @type {string} */ id, /** @type {boolean} */ yes) => (id === talkQuestion()?.id ? castTalk.answer(yes) : askPad({ answer: id, yes })) } : {}),
});

const musicRuns = [{ title: "Play or pause", run: "music-play-pause" }, { title: "Next song", run: "music-next" }, { title: "Previous song", run: "music-previous" }];
const pageKeptMs = 120_000;
const deafMs = 25_000;

const padButtonsEveryMs = 60_000;
const padButtonsAgainMs = 3_000;
/** @type {{ buttons: import("./wall-cast-pad.js").Buttons | null, askedAt: number, name: string, seen: boolean, here: boolean, login: boolean }} */
const castPad = { buttons: null, askedAt: -Infinity, name: "", seen: false, here: false, login: false };

/**
 * @param {Record<string, unknown>} body
 * @returns {Promise<{ status: number, body: unknown }>}
 */
function askPad(body) {
  return askControls("pad", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ago: 0, ...body }) });
}

/** @returns {{ id: string, can: boolean } | null} */
function talkQuestion() {
  const question = castTalk.shown().question;
  return question === null || !castPad.here ? null : { id: `${question.id}/${question.asks}`, can: question.can && state.picture?.mode !== "guest" };
}

/** @param {{ status: number, body: unknown }} got */
function padRefused(got) {
  if (got.status >= 200 && got.status < 300) return;
  if (got.status === 401) return controls.say(padLogin);
  const error = /** @type {{ error?: unknown } | null} */ (got.body)?.error;
  controls.say(typeof error === "string" ? error : got.status === 404 ? "The hub needs its update for that" : "The hub couldn't do that just now");
}

const padLogin = "Log in to the hub app on this phone, then a controller can do that";
const padAway = () => controls.say("The hub isn't answering");

const padHand = createPadHand({
  buttons: () => castPad.buttons ?? {},
  now: () => Date.now(),
  step: (what) => controls.press(what, { press: null, device: "pad", here: true }),
  tab: (way) => {
    if (!newLook.covers()) return false;
    if (newLook.placesUp() === null) return newLook.show.beside(way);
    controls.press(way === 1 ? "rb" : "lb", { press: null, device: "pad", here: true });
    return true;
  },
  nothing: (button) => controls.say(castPad.buttons === null ? (castPad.login ? padLogin : "One moment: the hub hasn't said what your buttons do yet") : `${glyphs[button] ?? "That button"} does nothing yet: the Gadgets page sets it`),
  run: (ref) => {
    if (ref.move === "stop-talking") castTalk.quiet();
    const move = ref.move === "next-tab" ? "next-page" : ref.move === "previous-tab" ? "previous-page" : ref.move;
    askPad({ run: move, ...(ref.with === undefined ? {} : { with: ref.with }) }).then(padRefused, padAway);
  },
  talk: {
    down: () => {
      if (!castTalk.hold()) return controls.say(talkOffered(location.search, state.picture) ? "This browser can't hear you here" : "Talking through the phone is switched off");
      askPad({ talk: true }).then((got) => {
        if (/** @type {{ twice?: unknown } | null} */ (got.body)?.twice === true) castTalk.cancel();
      }, () => undefined);
    },
    up: () => castTalk.up(),
    drop: () => castTalk.cancel(),
  },
});

/** @param {string} name */
function readPadButtons(name) {
  castPad.askedAt = Date.now();
  castPad.name = name;
  askControls(`pad?name=${encodeURIComponent(name)}`).then((got) => {
    const read = /** @type {{ buttons?: unknown, by?: unknown } | null} */ (got.body);
    castPad.login = got.status === 401;
    if (got.status !== 200 || typeof read?.buttons !== "object" || read.buttons === null) return;
    castPad.buttons = /** @type {import("./wall-cast-pad.js").Buttons} */ (read.buttons);
    if (isBy(read.by)) controls.own(read.by);
  }, () => undefined);
}

function castPadTick() {
  requestAnimationFrame(castPadTick);
  if (document.hidden || state.picture === null || !castShade.hidden || !login.hidden || !setup.hidden) return padHand.drop();
  const pad = padHere();
  const here = pad !== null && pad.mapping === "standard";
  if (here !== castPad.here || (pad !== null && !castPad.seen)) {
    const says = padSays({ supported: "getGamepads" in navigator, pad, before: castPad.seen });
    castPad.here = here;
    castPad.seen ||= pad !== null;
    if (says !== null) controls.say(says);
  }
  controls.asks(talkQuestion());
  if (!here) return padHand.drop();
  const name = pad.id.replace(/\s*\(.*$/, "").slice(0, 60);
  if (name !== castPad.name || Date.now() - castPad.askedAt > (castPad.buttons === null && !castPad.login ? padButtonsAgainMs : padButtonsEveryMs)) readPadButtons(name);
  padHand.see(padDriving(pad));
}

const padIsTheWalls = () => controls.drawn() || controls.asking() !== null;
const padDriving = createDriving({ driven: () => robotDriven() && !padIsTheWalls(), drop: () => padHand.drop() });
sticksRestWhile(padIsTheWalls);

const missedRunMs = 2_000;
const missedLast = { page: "", why: "", at: -Infinity };

/**
 * @param {string} page
 * @param {string} why
 */
function tellMissed(page, why) {
  if (touching) return;
  const now = Date.now();
  const same = missedLast.page === page && missedLast.why === why && now - missedLast.at < missedRunMs;
  Object.assign(missedLast, { page, why, at: now });
  if (same) return;
  void fetch("/api/controls/missed", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ page, why }) }).catch(() => undefined);
}

const tellAgainMs = 1_000;
const keepToldMs = 20_000;
/** @type {ReturnType<typeof setTimeout> | null} */
let tellSoon = null;

function tellNow() {
  const tells = controls.tells();
  const since = Date.now() - moreTold.at;
  const used = tells.usedMs !== null && tells.usedMs < tellAgainMs;
  const wants = (used && (!controls.told() || (pages.opened !== null && since > keepToldMs))) || (screenName !== null && (litQuery(tells.lit) !== moreTold.lit || tells.places !== moreTold.places));
  if (since > deafMs || controls.urgent() !== moreTold.urgent || (wants && since >= tellAgainMs)) return moreTold.again.abort();
  if (!wants || tellSoon !== null) return;
  const at = moreTold.at;
  tellSoon = setTimeout(() => {
    tellSoon = null;
    if (moreTold.at === at) moreTold.again.abort();
    else tellNow();
  }, tellAgainMs - since);
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showBuilt(open, now) {
  const box = byId("built");
  const got = open?.page.id === "built" ? detailsShown(detail, "built", Date.now()) : null;
  const page = isBuiltPage(got) ? got : null;
  const shown = open !== null && page !== null;
  stage.classList.toggle("built-shown", shown);
  box.hidden = !shown;
  if (open === null || page === null) {
    delete box.dataset.layout;
    return false;
  }
  byId("bp-left").style.transform = `scaleX(${pageLeftMs(open, now) / pageLengthMs(open)})`;
  const view = builtView(page, state.picture, pages.privateNow, Date.now() - state.pictureAt);
  const layout = JSON.stringify([open.seenAt, page.title, page.cards, view.shelf.map((row) => row.id)]);
  if (box.dataset.layout !== layout) {
    box.dataset.layout = layout;
    delete box.dataset.shown;
    box.classList.toggle("bp-empty-page", page.title === null);
    byId("bp-rows").replaceChildren(
      ...view.shelf.map((row) => {
        const one = line(`bp-row bp-tone-${row.tone}${row.picked ? " bp-picked" : ""}`, row.name);
        one.style.top = `${row.y - 96}px`;
        if (row.picked) one.style.animationDelay = `${row.delay}s`;
        return one;
      }),
    );
    byId("bp-cards").replaceChildren(
      ...view.cards.map((card) => {
        const one = made("section", "bp-card");
        one.style.left = `${card.box.left}px`;
        one.style.top = `${card.box.top}px`;
        one.style.width = `${card.box.width}px`;
        one.style.height = `${card.box.height}px`;
        one.style.setProperty("--bp-fx", `${Math.round(card.fx)}px`);
        one.style.setProperty("--bp-fy", `${Math.round(card.fy)}px`);
        one.style.animationDelay = `${card.delay}s`;
        one.append(line("bp-card-kicker", ""), line("bp-card-main", ""), line("bp-card-sub", ""), line("bp-card-foot", ""));
        return one;
      }),
    );
  }
  const shownKey = JSON.stringify(view);
  if (box.dataset.shown === shownKey) return true;
  box.dataset.shown = shownKey;
  setText(byId("bp-kicker"), view.kicker);
  setText(byId("bp-title"), view.title);
  setText(byId("bp-label"), view.label);
  setText(byId("bp-empty"), view.empty);
  byId("bp-empty").hidden = view.empty === "";
  [...byId("bp-cards").children].forEach((one, i) => {
    const card = view.cards[i];
    if (card === undefined || !(one instanceof HTMLElement)) return;
    one.className = `bp-card bp-tone-${card.tone} bp-size-${card.size}${card.empty ? " bp-blank" : ""}`;
    one.setAttribute("aria-label", card.kicker);
    const [kicker, main, sub, foot] = /** @type {HTMLElement[]} */ ([...one.children]);
    setText(kicker, card.kicker);
    setText(main, card.main);
    setText(sub, card.sub);
    setText(foot, card.foot);
    sub.hidden = card.sub === "";
    foot.hidden = card.foot === "";
  });
  byId("bp-hints").replaceChildren(...view.hints.map((hint) => line(`bp-hint${hint.tone === "mint" ? " bp-mint" : ""}`, hint.text)));
  box.setAttribute("aria-description", builtNote);
  return true;
}

/**
 * @param {string} icon
 * @returns {HTMLElement}
 */
function weatherIcon(icon) {
  const box = made("span", `wx-icon wx-i-${icon}`);
  box.setAttribute("aria-hidden", "true");
  if (icon === "sun") box.append(made("span", "wx-sun"));
  else if (icon === "night") box.append(made("span", "wx-moon"));
  else if (icon === "fog") box.append(made("span", "wx-fog wx-fog1"), made("span", "wx-fog wx-fog2"));
  else if (icon !== "none") box.append(made("span", "wx-cloud"));
  if (icon === "rain") box.append(made("span", "wx-drop wx-d1"), made("span", "wx-drop wx-d2"), made("span", "wx-drop wx-d3"));
  if (icon === "snow") box.append(made("span", "wx-flake wx-d1"), made("span", "wx-flake wx-d2"), made("span", "wx-flake wx-d3"));
  if (icon === "thunder") box.append(made("span", "wx-bolt"));
  return box;
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showWeather(open, now) {
  const box = byId("weather");
  const got = open?.page.id === "weather" ? detailsShown(detail, "weather", Date.now()) : null;
  const page = isWeatherPage(got) ? got : null;
  const shown = open !== null && page !== null;
  stage.classList.toggle("weathered", shown);
  box.hidden = !shown;
  if (open === null || page === null) return false;
  setText(byId("wx-by"), byLine(open.page.by) || "On the wall");
  byId("wx-left").style.transform = `scaleX(${pageLeftMs(open, now) / pageLengthMs(open)})`;
  const view = weatherView(page);
  const key = JSON.stringify(view);
  if (box.dataset.shown === key) return true;
  box.dataset.shown = key;
  box.classList.toggle("wx-empty-page", view.mode === "empty");
  box.classList.toggle("wx-is-stale", view.stale);
  box.classList.toggle("wx-failed", view.failed);
  setText(byId("wx-temp"), view.temp);
  setText(byId("wx-headline"), view.headline);
  setText(byId("wx-source"), view.source);
  byId("wx-source").hidden = view.source === "";
  setText(byId("wx-empty"), view.empty);
  byId("wx-empty").hidden = view.empty === "";
  setText(byId("wx-credit"), view.credit);
  setText(byId("wx-fetched"), view.fetched);
  setText(byId("wx-kicker"), view.now.kicker);
  setText(byId("wx-card-title"), view.now.title);
  byId("wx-card").classList.toggle("wx-coat", view.now.coat);
  byId("wx-card-lines").replaceChildren(...view.now.lines.map((words) => line("wx-card-line", words)));
  byId("wx-chart").replaceChildren(
    ...(view.hours.length === 0 ? [] : [drawn("line", "wx-base", { x1: view.hours[0].x - 40, y1: 420.5, x2: view.hours[view.hours.length - 1].x + 40, y2: 420.5 })]),
    ...view.hours.map((hour) => drawn("rect", "wx-bar", { x: hour.x - 16, y: hour.barY, width: 32, height: hour.barHeight, rx: 4, opacity: hour.barOpacity })),
    ...(view.line === "" ? [] : [drawn("polyline", "wx-line", { points: view.line })]),
    ...view.hours.filter((hour) => hour.dotY >= 0).map((hour) => drawn("circle", "wx-dot", { cx: hour.x, cy: hour.dotY, r: 5 })),
  );
  byId("wx-hours").replaceChildren(
    ...view.hours.map((hour) => {
      const one = made("div", "wx-hour");
      one.style.transform = `translateX(${hour.x}px)`;
      const icon = weatherIcon(hour.icon);
      const temp = line(`wx-hour-temp${hour.warmest ? " wx-warmest" : ""}`, hour.temp);
      temp.style.transform = `translateY(${hour.tempY}px)`;
      temp.hidden = hour.dotY < 0;
      const rain = line("wx-hour-rain", hour.rain);
      rain.style.transform = `translateY(${hour.barY - 18}px)`;
      rain.hidden = !hour.rainShown;
      one.append(icon, temp, rain, line("wx-hour-label", hour.label));
      return one;
    }),
  );
  byId("wx-days").replaceChildren(
    ...view.days.map((day) => {
      const one = made("div", "wx-day");
      one.style.transform = `translateX(${day.x}px)`;
      const range = made("span", "wx-day-temps");
      range.append(line("wx-day-high", day.high), line("wx-day-low", day.low));
      one.append(line("wx-day-name", day.name), weatherIcon(day.icon), range, line(`wx-day-rain${day.wet ? " wx-wet" : ""}`, day.rain));
      return one;
    }),
  );
  box.setAttribute("aria-description", weatherNote);
  return true;
}

/**
 * @param {number} now
 */
function drawPointer(now) {
  const showing = pointerShown(pages.movedAt, now) && login.hidden && setup.hidden;
  pointer.hidden = !showing;
  fitChipBox.hidden = !showing || state.picture?.remote !== true || !usesCorners(profileNow());
  pointer.style.transform = `translate(${pages.point.x}px, ${pages.point.y}px)`;
  const dots = showing ? trailOf(pages.points, now) : [];
  trail.replaceChildren(
    ...dots.map((one, i) => {
      const dot = document.createElement("span");
      dot.style.left = `${one.x}px`;
      dot.style.top = `${one.y}px`;
      dot.style.opacity = String(((i + 1) / (dots.length + 1)) * 0.4);
      return dot;
    }),
  );
  const list = showing ? targets() : [];
  const reached = bubbleFor(pages.point, list.map((one) => one.box));
  pages.reached = reached === null ? null : list[reached];
  const box = reached === null ? { left: pages.point.x - 18, top: pages.point.y - 18, width: 36, height: 36 } : bubbleAround(list[reached].box);
  bubble.style.left = `${box.left}px`;
  bubble.style.top = `${box.top}px`;
  bubble.style.width = `${box.width}px`;
  bubble.style.height = `${box.height}px`;
  bubble.classList.toggle("on", reached !== null);
  const near = pages.reached?.kind === "firefly" ? Number(pages.reached.key) : -1;
  const fly = state.flies[near] ?? null;
  const whisper = byId("whisper");
  whisper.hidden = fly === null;
  for (const [i, one] of [...byId("fireflies").children].entries()) one.classList.toggle("near", i === near);
  if (fly !== null) {
    setText(whisper, fly.whisper);
    whisper.classList.toggle("left", fly.x > 640);
    Object.assign(whisper.style, { left: `${fly.x > 640 ? fly.x - 36 : fly.x + 36}px`, top: `${fly.y}px` });
  }
  showListening(list, now);
  const pointing = pointingOf(pages.reached);
  if (!touching && wand.asking !== null && pointing !== wand.sent) wand.asking.abort();
}

/**
 * @param {HTMLElement} box
 */
function clearWifi(box) {
  delete box.dataset.shown;
  byId("wf-path").setAttribute("d", "");
  byId("wf-code").setAttribute("viewBox", "0 0 1 1");
  box.classList.remove("wf-off");
  for (const id of ["wf-network", "wf-note", "wf-by"]) setText(byId(id), "");
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showWifi(open, now) {
  const box = byId("wifi");
  if (forgetsCode(detail, open?.page.id ?? null)) Object.assign(detail, { id: null, details: null, at: "", goodAt: -Infinity, fetchedAt: -Infinity });
  const got = open?.page.id === "wifi" ? detailsShown(detail, "wifi", Date.now()) : null;
  const page = isWifiPage(got) ? got : null;
  const shown = open !== null && page !== null;
  stage.classList.toggle("wf-shown", shown);
  box.hidden = !shown;
  if (open === null || page === null) {
    if (box.dataset.shown !== undefined) clearWifi(box);
    return false;
  }
  setText(byId("wf-by"), byLine(open.page.by) || "On the wall");
  byId("wf-left").style.transform = `scaleX(${pageLeftMs(open, now) / pageLengthMs(open)})`;
  const view = wifiView(page, state.picture?.mode ?? null);
  const key = JSON.stringify(view);
  if (box.dataset.shown === key) return true;
  box.dataset.shown = key;
  box.classList.toggle("wf-off", !view.showing);
  byId("wf-code").setAttribute("viewBox", view.showing ? `0 0 ${view.box} ${view.box}` : "0 0 1 1");
  byId("wf-path").setAttribute("d", view.path);
  setText(byId("wf-network"), view.network);
  setText(byId("wf-note"), view.note);
  return true;
}

/**
 * @param {"none" | "orbit" | "project"} path
 */
function projectsDrawn(path) {
  const orbitBox = byId("pjr-orbit");
  const projectBox = byId("pjr-project");
  orbitBox.hidden = path !== "orbit";
  projectBox.hidden = path !== "project";
  const orbitViews = preactPages.loaded("wall-projects-view");
  if (path !== "orbit" && isProjectsDrawer(orbitViews)) orbitViews.forgetProjects(orbitBox);
  const focusViews = preactPages.loaded("wall-project-view");
  if (path !== "project" && isProjectDrawer(focusViews)) focusViews.forgetProject(projectBox);
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showProjects(open, now) {
  const box = byId("projects");
  const got = open?.page.id === "projects" ? detailsShown(detail, "projects", Date.now()) : null;
  const page = isProjectsPage(got) ? got : null;
  const guestNow = state.picture?.mode === "guest";
  const also = { guestNow, by: open === null ? "" : byLine(open.page.by) || "On the wall" };
  const orbit = page === null ? null : orbitView(page, Date.now(), also);
  const focus = page === null ? null : projectView(page, Date.now(), also);
  const orbitViews = orbit === null ? null : preactPages.viewsFor("wall-projects-view");
  const focusViews = focus === null ? null : preactPages.viewsFor("wall-project-view");
  const path = focus !== null && isProjectDrawer(focusViews) ? "project" : orbit !== null && isProjectsDrawer(orbitViews) ? "orbit" : "none";
  const shown = open !== null && path !== "none";
  stage.classList.toggle("pj-shown", shown);
  box.hidden = !shown;
  if (open === null || path === "none") {
    if (box.dataset.shown !== undefined) {
      delete box.dataset.shown;
      projectsDrawn("none");
    }
    return false;
  }
  byId("pj-left").style.transform = `scaleX(${pageLeftMs(open, now) / pageLengthMs(open)})`;
  const key = `${path} ${JSON.stringify(path === "project" ? focus : orbit)}`;
  if (box.dataset.shown === key) return true;
  box.dataset.shown = key;
  projectsDrawn(path);
  if (focus !== null && isProjectDrawer(focusViews)) focusViews.drawProject(byId("pjr-project"), focus);
  else if (orbit !== null && isProjectsDrawer(orbitViews)) orbitViews.drawProjects(byId("pjr-orbit"), orbit);
  return true;
}

export const dayMapScrub = { x0: 150, x1: 1240 };
export const dayMapFrameMs = 66;
const dayMap = { seenAt: -1, frame: 0, key: "", drawnAt: -1 };

function stopDayMapFrames() {
  if (dayMap.frame !== 0) cancelAnimationFrame(dayMap.frame);
  dayMap.frame = 0;
}

/**
 * @param {import("./wall-daymap.js").DayMapPage} page
 * @param {number} t
 */
function drawDayMapAt(page, t) {
  const split = splitTrail(page.drawing, t);
  /**
   * @param {string} id
   * @param {import("./wall-daymap.js").Spot[][]} runs
   * @param {string} className
   */
  const paths = (id, runs, className) => byId(id).replaceChildren(...runs.map((spots) => drawn("path", className, { d: smoothPath(spots) })));
  paths("dy-ghost", split.ghost, "dy-ghost-line");
  paths("dy-walk", split.walk, "dy-walk-line");
  paths("dy-sleepers", split.ride, "dy-sleeper-line");
  paths("dy-ride", split.ride, "dy-ride-line");
  const spot = positionAt(page.drawing, t);
  const dot = byId("dy-dot");
  dot.classList.toggle("dy-dot-off", spot === null);
  if (spot !== null) dot.setAttribute("transform", `translate(${Math.round(spot.x)} ${Math.round(spot.y)})`);
  for (const one of byId("dy-stops").children) one.classList.toggle("dy-stop-lit", Number(one.getAttribute("data-from")) <= t);
  for (const one of [...byId("dy-where").children, ...byId("dy-did").children]) one.classList.toggle("dy-band-lit", Number(one.getAttribute("data-from")) <= t);
  const x = xOf(t, page.length, dayMapScrub.x0, dayMapScrub.x1);
  byId("dy-lit").style.width = `${Math.max(0, x - dayMapScrub.x0)}px`;
  byId("dy-playhead").style.transform = `translateX(${x - dayMapScrub.x0}px)`;
  setText(byId("dy-playhead"), clockText(t, page.length));
  setText(byId("dy-doing"), doingAt(page, t).text);
}

/**
 * @param {import("./wall-daymap.js").DayMapPage} page
 * @param {boolean} intro
 */
function showDayMapSpeed(page, intro) {
  for (const one of byId("dy-speeds").children) one.classList.toggle("dy-speed-on", intro ? one.getAttribute("data-speed") === "rewind" : one.getAttribute("data-speed") === "1" && page.today);
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showDayMap(open, now) {
  const box = byId("daymap");
  const page = open?.page.id === "daymap" ? readDayMap(detailsShown(detail, "daymap", Date.now())) : null;
  const shown = open !== null && page !== null;
  stage.classList.toggle("dy-shown", shown);
  box.hidden = !shown;
  if (open === null || page === null) {
    stopDayMapFrames();
    dayMap.seenAt = -1;
    if (box.dataset.shown !== undefined) {
      delete box.dataset.shown;
      for (const id of ["dy-ghost", "dy-walk", "dy-sleepers", "dy-ride", "dy-stops", "dy-stats", "dy-where", "dy-did", "dy-ticks", "dy-hours"]) byId(id).replaceChildren();
      for (const id of ["dy-day", "dy-doing", "dy-guest", "dy-note", "dy-empty"]) setText(byId(id), "");
    }
    return false;
  }
  setText(byId("dy-by"), byLine(open.page.by) || "On the wall");
  byId("dy-left").style.transform = `scaleX(${pageLeftMs(open, now) / pageLengthMs(open)})`;
  box.classList.toggle("dy-guest-on", page.guest);
  if (page.guest) {
    stopDayMapFrames();
    box.dataset.shown = "guest";
    setText(byId("dy-guest"), "Private while guests are here");
    for (const id of ["dy-ghost", "dy-walk", "dy-sleepers", "dy-ride", "dy-stops", "dy-stats", "dy-where", "dy-did", "dy-ticks", "dy-hours"]) byId(id).replaceChildren();
    for (const id of ["dy-day", "dy-doing", "dy-note", "dy-empty"]) setText(byId(id), "");
    return true;
  }
  const key = JSON.stringify([page.day, page.now, page.drawing.length, page.stops, page.strip, page.hours, page.totals]);
  if (box.dataset.shown !== key) {
    box.dataset.shown = key;
    setText(byId("dy-guest"), "");
    setText(byId("dy-day"), dayLine(page));
    byId("dy-stats").replaceChildren(...statsOf(page).map((text) => line("dy-stat", text)));
    const sides = labelSides(page.stops);
    byId("dy-stops").replaceChildren(
      ...page.stops.flatMap((stop, index) => {
        if (stop.x === null || stop.y === null) return [];
        const below = sides[index] === "below";
        const group = drawn("g", `dy-stop${stop.home ? " dy-stop-home" : ""}`, { transform: `translate(${stop.x} ${stop.y})`, "data-from": stop.from });
        const mark = stop.home ? drawn("path", "dy-house", { d: "M-13 10 L-13 -3 L0 -14 L13 -3 L13 10 Z" }) : drawn("circle", "dy-pin", { r: 9 });
        const name = drawn("text", "dy-stop-name", { x: 0, y: below ? 38 : stop.home ? -44 : -40, "text-anchor": anchorOf(stop.x) });
        name.textContent = stop.name;
        const when = drawn("text", "dy-stop-when", { x: 0, y: below ? 60 : stop.home ? -22 : -18, "text-anchor": anchorOf(stop.x) });
        when.textContent = stop.to === null ? `${clockText(stop.from, page.length)} on` : `${clockText(stop.from, page.length)} to ${clockText(stop.to, page.length)}`;
        group.append(mark, name, when);
        return [group];
      }),
    );
    const bands = bandsView(page, endOf(page), dayMapScrub.x0, dayMapScrub.x1);
    /**
     * @param {"where" | "doing"} row
     * @returns {HTMLElement[]}
     */
    const rowOf = (row) =>
      bands.flatMap((band, index) => {
        if (band.row !== row) return [];
        const one = line(`dy-band dy-band-${band.kind}`, band.label);
        one.style.left = `${band.x - dayMapScrub.x0}px`;
        one.style.width = `${band.w}px`;
        one.setAttribute("data-from", String(page.strip[index].from));
        return [one];
      });
    byId("dy-where").replaceChildren(...rowOf("where"));
    byId("dy-did").replaceChildren(...rowOf("doing"));
    byId("dy-ticks").replaceChildren(
      ...ticksView(page, dayMapScrub.x0, dayMapScrub.x1).map((tick) => {
        const one = made("span", `dy-tick dy-tick-${tick.kind} dy-size-${tick.size}`);
        one.style.left = `${tick.x - dayMapScrub.x0}px`;
        return one;
      }),
    );
    byId("dy-hours").replaceChildren(
      ...hoursView(page, dayMapScrub.x0, dayMapScrub.x1).map((hour) => {
        const one = line("dy-hour", hour.label);
        one.style.left = `${hour.x - dayMapScrub.x0}px`;
        return one;
      }),
    );
    const empty = page.drawing.length === 0;
    byId("dy-empty").hidden = !empty;
    setText(byId("dy-empty"), empty ? (page.today ? "No trail from the phone yet today" : "No trail kept for this day") : "");
    setText(byId("dy-note"), "Drawn from your phone's trail, kept on the server. Jarvis gets names and times only.");
    dayMap.drawnAt = -1;
  }
  const still = stillNow(stillMotion.matches, state.picture);
  if (dayMap.seenAt !== open.seenAt) {
    dayMap.seenAt = open.seenAt;
    dayMap.drawnAt = -1;
  }
  const elapsed = Date.now() - open.seenAt;
  const intro = !still && elapsed < introMs && document.visibilityState === "visible";
  showDayMapSpeed(page, intro);
  if (!intro) {
    stopDayMapFrames();
    const t = endOf(page);
    if (dayMap.drawnAt !== t) {
      dayMap.drawnAt = t;
      drawDayMapAt(page, t);
    }
    return true;
  }
  if (dayMap.frame === 0) {
    let last = 0;
    /**
     * @param {number} at
     */
    const frame = (at) => {
      dayMap.frame = 0;
      const current = readDayMap(detailsShown(detail, "daymap", Date.now()));
      if (byId("daymap").hidden || current === null || current.guest) return;
      const gone = Date.now() - open.seenAt;
      if (at - last >= dayMapFrameMs) {
        last = at;
        drawDayMapAt(current, introAt(current, gone, false));
      }
      if (gone < introMs && document.visibilityState === "visible") dayMap.frame = requestAnimationFrame(frame);
    };
    dayMap.frame = requestAnimationFrame(frame);
  }
  return true;
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showWrapped(open, now) {
  const box = byId("wrapped");
  const page = open?.page.id === "wrapped" ? readWrappedPage(detailsShown(detail, "wrapped", Date.now())) : null;
  const shown = open !== null && page !== null;
  stage.classList.toggle("yw-shown", shown);
  box.hidden = !shown;
  if (open === null || page === null) {
    if (box.dataset.shown !== undefined) {
      delete box.dataset.shown;
      for (const id of ["yw-tiles", "yw-legend", "yw-bars", "yw-games", "yw-places", "yw-highlights"]) byId(id).replaceChildren();
      for (const id of ["yw-title", "yw-games-note", "yw-places-note", "yw-guest", "yw-note"]) setText(byId(id), "");
    }
    return false;
  }
  setText(byId("yw-by"), byLine(open.page.by) || "On the wall");
  byId("yw-left").style.transform = `scaleX(${pageLeftMs(open, now) / pageLengthMs(open)})`;
  const view = wrappedShown(page);
  const key = JSON.stringify(view);
  if (box.dataset.shown === key) return true;
  box.dataset.shown = key;
  box.classList.toggle("yw-private", view.guest !== "");
  setText(byId("yw-title"), view.title);
  setText(byId("yw-guest"), view.guest);
  byId("yw-tiles").replaceChildren(
    ...view.tiles.map((tile) => {
      const item = made("section", `yw-tile yw-tile-${tile.id}${tile.off ? " yw-off" : ""}`);
      item.setAttribute("aria-label", tile.unit);
      item.append(line("yw-value", tile.value), line("yw-unit", tile.unit), line("yw-words", tile.words));
      return item;
    }),
  );
  const series = /** @type {const} */ ([["play", "Games"], ["km", "Travelled"], ["commits", "Commits"]]).filter(([id]) => view.series[id]);
  byId("yw-legend").replaceChildren(...series.map(([id, words]) => line(`yw-key yw-key-${id}`, words)));
  byId("yw-bars").replaceChildren(
    ...(view.tiles.length === 0
      ? []
      : view.months.map((month) => {
          const one = made("div", "yw-month");
          const column = made("div", "yw-column");
          for (const [id] of series) {
            const bar = made("span", `yw-bar yw-bar-${id}`);
            const pct = month[id];
            bar.style.height = `${pct === 0 ? 0 : Math.max(pct, 3)}%`;
            column.append(bar);
          }
          one.append(column, line("yw-letter", month.letter));
          return one;
        })),
  );
  /** @param {import("./wall-wrapped.js").WrappedRow[]} rows */
  const rowsOf = (rows) =>
    rows.map((row) => {
      const item = made("li", `yw-row yw-${row.tone}`);
      item.append(line("yw-name", row.name), line("yw-amount", row.value));
      return item;
    });
  byId("yw-games").replaceChildren(...rowsOf(view.games));
  byId("yw-places").replaceChildren(...rowsOf(view.places));
  setText(byId("yw-games-note"), view.gamesNote);
  setText(byId("yw-places-note"), view.placesNote);
  byId("yw-highlights").replaceChildren(...view.highlights.map((words) => line("yw-highlight", words)));
  setText(byId("yw-note"), [view.waiting, view.note].filter((one) => one !== "").join(" "));
  return true;
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showLibrary(open, now) {
  const box = byId("library");
  const page = open?.page.id === "library" ? readLibraryPage(detailsShown(detail, "library", Date.now())) : null;
  const shown = open !== null && page !== null;
  stage.classList.toggle("lb-shown", shown);
  box.hidden = !shown;
  const views = shown ? preactPages.viewsFor("wall-library-view") : preactPages.loaded("wall-library-view");
  const drawer = isLibraryDrawer(views) ? views : null;
  if (open === null || page === null) {
    if (box.dataset.shown !== undefined) {
      delete box.dataset.shown;
      if (drawer !== null) drawer.forgetLibrary(byId("lb-box"));
      for (const id of ["lb-counts", "lb-problem", "lb-note"]) setText(byId(id), "");
    }
    return false;
  }
  setText(byId("lb-by"), byLine(open.page.by) || "On the wall");
  byId("lb-left").style.transform = `scaleX(${pageLeftMs(open, now) / pageLengthMs(open)})`;
  const view = libraryView(page);
  if (drawer === null) return true;
  const key = JSON.stringify(view);
  if (box.dataset.shown === key) return true;
  box.dataset.shown = key;
  box.classList.toggle("lb-on-title", view.look === "title");
  setText(byId("lb-counts"), view.counts);
  setText(byId("lb-problem"), view.look === "shelves" ? view.problem : "");
  byId("lb-problem").hidden = view.look !== "shelves" || view.problem === "";
  setText(byId("lb-note"), view.note);
  drawer.drawLibrary(byId("lb-box"), view);
  return true;
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showDealWatch(open, now) {
  const box = byId("dealwatch");
  const page = open?.page.id === "dealwatch" ? readDealWatchPage(detailsShown(detail, "dealwatch", Date.now())) : null;
  const views = page === null ? null : preactPages.viewsFor("wall-dealwatch-view");
  const drawer = isDealWatchDrawer(views) ? views : null;
  const shown = open !== null && page !== null && drawer !== null;
  stage.classList.toggle("dw-shown", shown);
  box.hidden = !shown;
  if (open === null || page === null || drawer === null) {
    if (box.dataset.shown !== undefined) {
      delete box.dataset.shown;
      const loaded = preactPages.loaded("wall-dealwatch-view");
      if (isDealWatchDrawer(loaded)) loaded.forgetDealWatch(byId("dw-rows"));
    }
    return false;
  }
  setText(byId("dw-by"), byLine(open.page.by) || "On the wall");
  byId("dw-left").style.transform = `scaleX(${pageLeftMs(open, now) / pageLengthMs(open)})`;
  const view = dealWatchView(page);
  const key = `preact ${JSON.stringify(view)}`;
  if (box.dataset.shown === key) return true;
  box.dataset.shown = key;
  setText(byId("dw-count"), view.big.count);
  setText(byId("dw-label"), view.big.label);
  setText(byId("dw-sub"), view.big.sub);
  setText(byId("dw-great"), view.big.great);
  setText(byId("dw-wide-title"), view.wide.title);
  setText(byId("dw-wide-text"), view.wide.text);
  setText(byId("dw-more"), view.more);
  setText(byId("dw-empty"), view.empty);
  byId("dw-empty").hidden = view.empty === "";
  setText(byId("dw-guest"), view.guest);
  setText(byId("dw-note"), view.note);
  box.classList.toggle("dw-private", view.guest !== "");
  drawer.drawDealWatch(byId("dw-rows"), view);
  return true;
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showConnections(open, now) {
  const box = byId("connections");
  const page = open?.page.id === "connections" ? readConnectionsPage(detailsShown(detail, "connections", Date.now())) : null;
  const shown = open !== null && page !== null;
  stage.classList.toggle("cn-shown", shown);
  box.hidden = !shown;
  const loaded = preactPages.loaded("wall-connections-view");
  if (open === null || page === null) {
    if (box.dataset.shown !== undefined) {
      delete box.dataset.shown;
      if (isConnectionsDrawer(loaded)) loaded.forgetConnections(byId("cn-tiles"));
      byId("cn-tiles").replaceChildren();
      for (const id of ["cn-summary", "cn-guest", "cn-note"]) setText(byId(id), "");
    }
    return false;
  }
  setText(byId("cn-by"), byLine(open.page.by) || "On the wall");
  byId("cn-left").style.transform = `scaleX(${pageLeftMs(open, now) / pageLengthMs(open)})`;
  const views = preactPages.viewsFor("wall-connections-view");
  const drawer = isConnectionsDrawer(views) ? views : null;
  const view = connectionsView(page);
  if (drawer === null) return true;
  const key = JSON.stringify(view);
  if (box.dataset.shown === key) return true;
  box.dataset.shown = key;
  setText(byId("cn-summary"), view.summary);
  byId("cn-summary").className = `cn-summary cn-tone-${view.tone}`;
  setText(byId("cn-guest"), view.guest);
  setText(byId("cn-note"), view.note);
  byId("cn-tiles").classList.toggle("cn-many", view.tiles.length > connectionsFitFive);
  drawer.drawConnections(byId("cn-tiles"), view);
  return true;
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showDiagnostics(open, now) {
  const box = byId("diagnostics");
  const page = open?.page.id === "diagnostics" ? readDiagnosticsPage(detailsShown(detail, "diagnostics", Date.now())) : null;
  const shown = open !== null && page !== null;
  stage.classList.toggle("dg-shown", shown);
  box.hidden = !shown;
  const loaded = preactPages.loaded("wall-diagnostics-view");
  if (open === null || page === null) {
    if (box.dataset.shown !== undefined) {
      delete box.dataset.shown;
      if (isDiagnosticsDrawer(loaded)) loaded.forgetDiagnostics(byId("dg-body"));
      byId("dg-body").replaceChildren();
      for (const id of ["dg-guest", "dg-note"]) setText(byId(id), "");
    }
    return false;
  }
  setText(byId("dg-by"), byLine(open.page.by) || "On the wall");
  byId("dg-left").style.transform = `scaleX(${pageLeftMs(open, now) / pageLengthMs(open)})`;
  const views = preactPages.viewsFor("wall-diagnostics-view");
  const drawer = isDiagnosticsDrawer(views) ? views : null;
  const view = diagnosticsView(page);
  if (drawer === null) return true;
  const key = JSON.stringify(view);
  if (box.dataset.shown === key) return true;
  box.dataset.shown = key;
  box.classList.toggle("dg-live", view.running);
  setText(byId("dg-guest"), view.guest);
  setText(byId("dg-note"), view.note);
  drawer.drawDiagnostics(byId("dg-body"), view);
  return true;
}

/** @type {{ opened: import("./wall-cards.js").Opened | null, page: import("./claude-page.js").ShownPage | null, got: "waiting" | "page" | "none" | "failed", fetchedAt: number, asking: boolean, note: string, kept: boolean }} */
const claudeNow = { opened: null, page: null, got: "waiting", fetchedAt: -Infinity, asking: false, note: "", kept: false };

/** @type {import("./claude-page.js").PageFrame | null} */
let pageFrame = null;

/**
 * @returns {import("./claude-page.js").PageFrame}
 */
function frameHere() {
  if (pageFrame !== null) return pageFrame;
  pageFrame = createPageFrame({
    holder: byId("cp-box"),
    doc: document,
    win: window,
    focusBack: true,
    send: (page, message) => void sendPageMessage(page, message),
    closed: (page) => {
      if (claudeNow.page !== page) return;
      pages.opened = null;
      render();
    },
    now: () => Date.now(),
    later: (work, ms) => setTimeout(work, ms),
    cancel: (timer) => clearTimeout(/** @type {number} */ (timer)),
  });
  return pageFrame;
}

/**
 * @param {import("./wall-cards.js").Opened} opened
 */
async function readClaudePage(opened) {
  claudeNow.asking = true;
  try {
    const response = await fetch("/api/wall/claudepage", { cache: "no-store", signal: limited(state.running?.signal ?? new AbortController().signal, pictureLimitMs) });
    if (refused(response) || claudeNow.opened !== opened) return;
    const body = response.ok ? await response.json() : null;
    const page = isShownPage(body?.details) ? body.details : null;
    if (claudeNow.opened !== opened) return;
    Object.assign(claudeNow, { page, got: page === null ? (response.ok || response.status === 404 || response.status === 403 ? "none" : "failed") : "page", fetchedAt: Date.now() });
  } catch {
    if (claudeNow.opened === opened) Object.assign(claudeNow, { got: "failed", fetchedAt: Date.now() });
  } finally {
    claudeNow.asking = false;
  }
  render();
}

/**
 * @param {import("./claude-page.js").ShownPage} page
 * @param {import("./claude-page.js").PageMessage} message
 */
async function sendPageMessage(page, message) {
  try {
    const response = await fetch("/api/canvas/answer", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(answerFor(page, message)), cache: "no-store", signal: limited(state.running?.signal ?? new AbortController().signal, pictureLimitMs) });
    refused(response);
  } catch {}
}

async function keepClaudePage() {
  const page = claudeNow.page;
  if (page === null) return;
  let status = 0;
  /** @type {{ already?: unknown } | null} */
  let body = null;
  try {
    const response = await fetch("/api/canvas/pages/keep", { method: "POST", headers: { "content-type": "application/json" }, body: "{}", cache: "no-store", signal: limited(state.running?.signal ?? new AbortController().signal, pictureLimitMs) });
    if (refused(response)) return;
    status = response.status;
    body = response.ok ? await response.json() : null;
  } catch {
    status = 0;
  }
  if (claudeNow.page !== page) return;
  Object.assign(claudeNow, { note: keptNote(status, body), kept: claudeNow.kept || status === 200 });
  render();
}

/**
 * @param {"keep" | "back"} what
 */
function actOnClaudePage(what) {
  if (what === "keep") {
    void keepClaudePage();
    return;
  }
  pageFrame?.close();
  pages.opened = null;
  render();
}

/**
 * @param {string} key
 */
function tapClaudePageKey(key) {
  const found = [...byId("cp-view").querySelectorAll("[data-cp-tap]")].find((element) => element instanceof HTMLElement && element.dataset.cpTap === key);
  if (found instanceof HTMLElement) found.click();
}

/**
 * @returns {Target[]}
 */
function roomTargets() {
  if (!stage.classList.contains("rt-shown") || byId("room-page").hidden) return [];
  return [...byId("rt-body").querySelectorAll("[data-rt-page]")].flatMap((element) => (element instanceof HTMLElement && !pages.privateNow.includes(element.dataset.rtPage ?? "") ? [/** @type {Target} */ ({ kind: "page", key: element.dataset.rtPage ?? "", box: boxInStage(element) })] : []));
}

/**
 * @returns {Target[]}
 */
function claudePageTargets() {
  if (!stage.classList.contains("cp-shown") || byId("claudepage").hidden) return [];
  return [...byId("cp-view").querySelectorAll("[data-cp-tap]")].flatMap((element) => (element instanceof HTMLElement && (element.dataset.cpTap === "keep" || element.dataset.cpTap === "back") && element.offsetWidth > 0 ? [/** @type {Target} */ ({ kind: "claudepage", key: element.dataset.cpTap, box: boxInStage(element) })] : []));
}

function forgetClaudePageDrawing() {
  const loaded = preactPages.loaded("wall-claude-page-view");
  if (isClaudePageDrawer(loaded)) loaded.forgetClaudePage(byId("cp-view"));
}

/**
 * @param {string} words
 */
function claudePageWords(words) {
  const box = byId("claudepage");
  if (box.dataset.shown === `empty ${words}`) return;
  box.dataset.shown = `empty ${words}`;
  forgetClaudePageDrawing();
  byId("cp-view").replaceChildren(line("cp-empty", words));
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showClaudePage(open, now) {
  const box = byId("claudepage");
  if (open === null || open.page.id !== "claudepage") {
    pageFrame?.close();
    Object.assign(claudeNow, { opened: null, page: null, got: "waiting", note: "", kept: false });
    stage.classList.remove("cp-shown");
    box.hidden = true;
    if (box.dataset.shown !== undefined) {
      delete box.dataset.shown;
      forgetClaudePageDrawing();
      byId("cp-view").replaceChildren();
    }
    return false;
  }
  if (claudeNow.opened !== open) {
    pageFrame?.close();
    Object.assign(claudeNow, { opened: open, page: null, got: "waiting", fetchedAt: -Infinity, note: "", kept: false });
    void readClaudePage(open);
  } else if (claudeNow.got === "failed" && !claudeNow.asking && now - claudeNow.fetchedAt >= canvasRetryMs) void readClaudePage(open);
  stage.classList.add("cp-shown");
  box.hidden = false;
  const page = claudeNow.page;
  if (hiddenFromGuests(page, state.picture?.mode)) {
    pageFrame?.close();
    Object.assign(claudeNow, { page: null, got: "none" });
    pages.opened = null;
    claudePageWords("That page is private while guests are here.");
    return true;
  }
  if (page === null) {
    pageFrame?.close();
    claudePageWords(claudeNow.got === "failed" ? "The page couldn't be read from the hub just now." : claudeNow.got === "none" ? "That page isn't on the wall any more." : "");
    return true;
  }
  if (!framesHere(location.origin)) {
    pageFrame?.close();
    claudePageWords(notHereWords);
    return true;
  }
  const views = preactPages.viewsFor("wall-claude-page-view");
  const drawer = isClaudePageDrawer(views) ? views : null;
  if (drawer === null) {
    pageFrame?.close();
    claudePageWords("");
    return true;
  }
  const frame = frameHere();
  frame.open(page, claudeNow.fetchedAt);
  frame.tick(Date.now());
  const watch = frame.watch();
  if (watch === null) return true;
  const view = frameView(page, watch, { note: claudeNow.note, kept: claudeNow.kept }, Date.now());
  const key = JSON.stringify({ ...view, leftShare: 0 });
  if (box.dataset.shown === key) return true;
  box.dataset.shown = key;
  drawer.drawClaudePage(byId("cp-view"), view, actOnClaudePage);
  return true;
}

export const canvasRetryMs = 5_000;

/** @type {{ opened: import("./wall-cards.js").Opened | null, card: import("./canvas-card.js").ShownCard | null, cardState: import("./canvas-card.js").CardState | null, got: "waiting" | "card" | "none" | "failed", fetchedAt: number, asking: boolean, fittedCaptioned: boolean }} */
const canvasNow = { opened: null, card: null, cardState: null, got: "waiting", fetchedAt: -Infinity, asking: false, fittedCaptioned: false };

/**
 * @param {import("./wall-cards.js").Opened} opened
 */
async function readCanvas(opened) {
  canvasNow.asking = true;
  try {
    const response = await fetch("/api/wall/canvas", { cache: "no-store", signal: limited(state.running?.signal ?? new AbortController().signal, pictureLimitMs) });
    if (refused(response) || canvasNow.opened !== opened) return;
    const body = response.ok ? await response.json() : null;
    const card = isShownCard(body?.details) && !guestDrops(body.details, state.picture?.mode) ? body.details : null;
    if (canvasNow.opened !== opened) return;
    Object.assign(canvasNow, { card, cardState: card === null ? null : newCardState(card), got: card === null ? (response.ok || response.status === 404 || response.status === 403 ? "none" : "failed") : "card", fetchedAt: Date.now() });
  } catch {
    if (canvasNow.opened === opened) Object.assign(canvasNow, { got: "failed", fetchedAt: Date.now() });
  } finally {
    canvasNow.asking = false;
  }
  render();
}

function dropCanvasCard() {
  const opened = canvasNow.opened;
  Object.assign(canvasNow, { card: null, cardState: null, got: "waiting", fetchedAt: -Infinity });
  if (opened !== null && !canvasNow.asking) void readCanvas(opened);
}

/**
 * @param {import("./canvas-card.js").ShownCard} card
 * @param {import("./canvas-card.js").AnswerBody} answer
 */
async function sendCanvasAnswer(card, answer) {
  let status = 0;
  try {
    const response = await fetch("/api/canvas/answer", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(answer), cache: "no-store", signal: limited(state.running?.signal ?? new AbortController().signal, pictureLimitMs) });
    if (refused(response)) return;
    status = response.status;
  } catch {
    status = 0;
  }
  if (canvasNow.card === card && canvasNow.cardState !== null) canvasNow.cardState = { ...canvasNow.cardState, note: sentNote(status) };
  render();
}

/**
 * @param {import("./canvas-card.js").Tap} tap
 */
function tapCanvas(tap) {
  const card = canvasNow.card;
  const before = canvasNow.cardState;
  if (card === null || before === null) return;
  const done = applyTap(card, before, tap);
  canvasNow.cardState = done.state;
  if (done.answer !== null) void sendCanvasAnswer(card, done.answer);
  render();
}

/**
 * @param {string} key
 */
function tapCanvasKey(key) {
  const found = [...byId("cv-box").querySelectorAll("[data-cv-tap]")].find((element) => element instanceof HTMLElement && element.dataset.cvTap === key);
  if (found instanceof HTMLElement) found.click();
}

/**
 * @param {HTMLElement} element
 * @returns {import("./wall-cards.js").Box}
 */
function boxInStage(element) {
  let left = 0;
  let top = 0;
  /** @type {Element | null} */
  let at = element;
  while (at instanceof HTMLElement && at !== stage) {
    left += at.offsetLeft;
    top += at.offsetTop;
    at = at.offsetParent;
  }
  return { left, top, width: element.offsetWidth, height: element.offsetHeight };
}

/**
 * @param {HTMLElement} holder
 * @param {boolean} captioned
 */
function fitCanvas(holder, captioned) {
  canvasNow.fittedCaptioned = captioned;
  for (const value of holder.querySelectorAll(".cv-value")) {
    value.classList.remove("cv-value-1", "cv-value-2", "cv-value-3");
    const size = valueSize(value.textContent ?? "");
    if (size !== "") value.classList.add(size);
  }
  const fit = fitFor((one, underCaption) => {
    holder.classList.remove(...fitClasses);
    if (one !== "") holder.classList.add(one);
    const card = holder.querySelector(".cv-card");
    const frame = holder.querySelector(".cv-frame");
    return card instanceof HTMLElement && frame instanceof HTMLElement && (underCaption ? frame.offsetHeight > captionRoom : card.offsetHeight > cardMostHeight || frame.offsetHeight > frameMostHeight);
  }, captioned);
  holder.classList.remove(...fitClasses);
  if (fit !== "") holder.classList.add(fit);
}

function forgetCanvasDrawing() {
  const loaded = preactPages.loaded("wall-canvas-view");
  if (isCanvasDrawer(loaded)) loaded.forgetCanvas(byId("cv-box"));
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showCanvas(open, now) {
  const box = byId("canvas");
  const holder = byId("cv-box");
  if (open === null || open.page.id !== "canvas") {
    Object.assign(canvasNow, { opened: null, card: null, cardState: null, got: "waiting" });
    stage.classList.remove("cv-shown");
    box.hidden = true;
    if (box.dataset.shown !== undefined) {
      delete box.dataset.shown;
      forgetCanvasDrawing();
      holder.replaceChildren();
    }
    return false;
  }
  if (canvasNow.opened !== open) {
    Object.assign(canvasNow, { opened: open, card: null, cardState: null, got: "waiting", fetchedAt: -Infinity });
    void readCanvas(open);
  } else if (canvasNow.got === "failed" && !canvasNow.asking && now - canvasNow.fetchedAt >= canvasRetryMs) void readCanvas(open);
  stage.classList.add("cv-shown");
  box.hidden = false;
  const card = canvasNow.card;
  const cardState = canvasNow.cardState;
  if (card === null || cardState === null) {
    const words = canvasNow.got === "failed" ? "The card couldn't be read from the hub just now." : canvasNow.got === "none" ? "That card isn't on the wall any more." : "";
    if (box.dataset.shown !== `empty ${words}`) {
      box.dataset.shown = `empty ${words}`;
      forgetCanvasDrawing();
      holder.replaceChildren(line("cv-empty", words));
    }
    return true;
  }
  const views = preactPages.viewsFor("wall-canvas-view");
  const drawer = isCanvasDrawer(views) ? views : null;
  const view = canvasView(card, cardState, { startedAt: canvasNow.fetchedAt - card.ageMs, now: Date.now() }, wallSizes);
  if (drawer === null) return true;
  const key = JSON.stringify(view);
  if (box.dataset.shown === key) return true;
  box.dataset.shown = key;
  drawer.drawCanvas(holder, view, tapCanvas);
  fitCanvas(holder, document.body.classList.contains("captioned"));
  return true;
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showParty(open, now) {
  const box = byId("party");
  const got = open?.page.id === "party" ? detailsShown(detail, "party", Date.now()) : null;
  const page = isPartyPage(got) ? got : null;
  const shown = open !== null && page !== null;
  stage.classList.toggle("pz-shown", shown);
  box.hidden = !shown;
  const scene = byId("pz-scene");
  if (open === null || page === null) {
    if (box.dataset.shown !== undefined) {
      delete box.dataset.shown;
      const loaded = preactPages.loaded("wall-party-view");
      if (isPartyDrawer(loaded)) loaded.forgetParty(scene);
      scene.replaceChildren();
    }
    return false;
  }
  setText(byId("pz-by"), byLine(open.page.by) || "On the wall");
  byId("pz-left").style.transform = `scaleX(${pageLeftMs(open, now) / pageLengthMs(open)})`;
  const views = preactPages.viewsFor("wall-party-view");
  const drawer = isPartyDrawer(views) ? views : null;
  const view = partyView(page, Date.now());
  if (drawer === null) return true;
  const key = JSON.stringify(view);
  if (box.dataset.shown === key) return true;
  box.dataset.shown = key;
  drawer.drawParty(scene, view);
  return true;
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showNotebook(open, now) {
  const box = byId("notebook");
  const got = open?.page.id === "notebook" ? detailsShown(detail, "notebook", Date.now()) : null;
  const page = isNotebookPage(got) ? got : null;
  const shown = open !== null && page !== null;
  stage.classList.toggle("nbw-shown", shown);
  box.hidden = !shown;
  const cards = byId("nbw-cards");
  if (open === null || page === null) {
    if (box.dataset.shown !== undefined) {
      delete box.dataset.shown;
      const loaded = preactPages.loaded("wall-notebook-view");
      if (isNotebookDrawer(loaded)) loaded.forgetNotebook(cards);
      cards.replaceChildren();
    }
    return false;
  }
  setText(byId("nbw-by"), byLine(open.page.by) || "On the wall");
  byId("nbw-left").style.transform = `scaleX(${pageLeftMs(open, now) / pageLengthMs(open)})`;
  const views = preactPages.viewsFor("wall-notebook-view");
  const drawer = isNotebookDrawer(views) ? views : null;
  const view = notebookView(page, Date.now());
  if (drawer === null) return true;
  const key = JSON.stringify(view);
  if (box.dataset.shown === key) return true;
  box.dataset.shown = key;
  setText(byId("nbw-counts"), view.counts);
  setText(byId("nbw-note"), view.note);
  drawer.drawNotebook(cards, view);
  return true;
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showCircuit(open, now) {
  const box = byId("circuit");
  const got = open?.page.id === "circuit" ? detailsShown(detail, "circuit", Date.now()) : null;
  const page = isCircuitPage(got) ? got : null;
  const shown = open !== null && page !== null;
  stage.classList.toggle("ccw-shown", shown);
  box.hidden = !shown;
  const body = byId("ccw-body");
  if (open === null || page === null) {
    if (box.dataset.shown !== undefined) {
      delete box.dataset.shown;
      const loaded = preactPages.loaded("wall-circuit-view");
      if (isCircuitDrawer(loaded)) loaded.forgetCircuit(body);
      body.replaceChildren();
    }
    return false;
  }
  setText(byId("ccw-by"), byLine(open.page.by) || "On the wall");
  byId("ccw-left").style.transform = `scaleX(${Math.min(1, pageLeftMs(open, now) / Math.min(pageLengthMs(open), heldAfterQuietMs))})`;
  const views = preactPages.viewsFor("wall-circuit-view");
  const drawer = isCircuitDrawer(views) ? views : null;
  const still = stillNow(stillMotion.matches, state.picture);
  if (drawer === null) return true;
  const key = `${still ? "still" : "moving"} ${detail.at}`;
  if (box.dataset.shown === key) return true;
  box.dataset.shown = key;
  const view = circuitView(page, { still });
  box.classList.toggle("ccw-quiet", view.state !== "shown");
  setText(byId("ccw-title"), view.title);
  setText(byId("ccw-line"), view.state === "shown" ? view.line : "");
  drawer.drawCircuit(body, view);
  return true;
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showPc(open, now) {
  const box = byId("pc");
  const got = open?.page.id === "pc" ? detailsShown(detail, "pc", Date.now()) : null;
  const page = isPcPage(got) ? got : null;
  const shown = open !== null && page !== null;
  stage.classList.toggle("wpc-shown", shown);
  box.hidden = !shown;
  const body = byId("wpc-body");
  if (open === null || page === null) {
    if (box.dataset.shown !== undefined) {
      delete box.dataset.shown;
      const loaded = preactPages.loaded("wall-pc-view");
      if (isPcDrawer(loaded)) loaded.forgetPc(body);
      body.replaceChildren();
    }
    return false;
  }
  setText(byId("wpc-by"), byLine(open.page.by) || "On the wall");
  byId("wpc-left").style.transform = `scaleX(${Math.min(1, pageLeftMs(open, now) / pageLengthMs(open))})`;
  const views = preactPages.viewsFor("wall-pc-view");
  const drawer = isPcDrawer(views) ? views : null;
  if (drawer === null) return true;
  const key = String(detail.at);
  if (box.dataset.shown === key) return true;
  box.dataset.shown = key;
  const view = pcView(page);
  setText(byId("wpc-title"), view.title);
  drawer.drawPc(body, view);
  return true;
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showMail(open, now) {
  const box = byId("mail");
  const page = open?.page.id === "mail" ? readMailPage(detailsShown(detail, "mail", Date.now())) : null;
  const shown = open !== null && page !== null;
  stage.classList.toggle("gm-shown", shown);
  box.hidden = !shown;
  if (open === null || page === null) {
    if (box.dataset.shown !== undefined) {
      delete box.dataset.shown;
      byId("gm-tiles").replaceChildren();
      for (const id of ["gm-total", "gm-problem", "gm-guest", "gm-note"]) setText(byId(id), "");
    }
    return false;
  }
  setText(byId("gm-by"), byLine(open.page.by) || "On the wall");
  byId("gm-left").style.transform = `scaleX(${pageLeftMs(open, now) / pageLengthMs(open)})`;
  const view = mailView(page);
  const key = JSON.stringify(view);
  if (box.dataset.shown === key) return true;
  box.dataset.shown = key;
  byId("gm-tiles").replaceChildren(
    ...view.tiles.map((tile) => {
      const item = made("section", `gm-tile gm-acc-${tile.id}${tile.state === "ok" ? "" : " gm-off"}`);
      item.setAttribute("aria-label", tile.name);
      item.append(line("gm-name", tile.name), line("gm-count", tile.count), line("gm-words", tile.words));
      return item;
    }),
  );
  setText(byId("gm-total"), view.total);
  setText(byId("gm-problem"), view.problem);
  byId("gm-problem").hidden = view.problem === "";
  setText(byId("gm-guest"), view.guest);
  setText(byId("gm-note"), view.note);
  return true;
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showCalendar(open, now) {
  const box = byId("calendar");
  const page = open?.page.id === "calendar" ? readCalendarPage(detailsShown(detail, "calendar", Date.now())) : null;
  const shown = open !== null && page !== null;
  stage.classList.toggle("cal-shown", shown);
  box.hidden = !shown;
  if (open === null || page === null) return false;
  setText(byId("cal-by"), byLine(open.page.by) || "On the wall");
  byId("cal-left").style.transform = `scaleX(${pageLeftMs(open, now) / pageLengthMs(open)})`;
  const view = calendarView(page);
  const key = JSON.stringify(view);
  if (box.dataset.shown === key) return true;
  box.dataset.shown = key;
  byId("cal-accounts").replaceChildren(
    ...(view.two ? view.accounts : []).map((one) => {
      const item = made("span", `cal-account cal-acc-${one.id}${one.state === "ok" ? "" : " cal-acc-off"}`);
      item.append(made("span", "cal-dot"), line("cal-account-name", one.name));
      return item;
    }),
  );
  byId("cal-days").replaceChildren(
    ...view.days.map((day) => {
      const column = made("section", `cal-day${day.today ? " cal-today" : ""}`);
      column.setAttribute("aria-label", day.name);
      const head = made("div", "cal-day-head");
      head.append(line("cal-day-name", day.name), line("cal-day-sub", day.sub));
      column.append(head);
      if (day.empty) column.append(line("cal-empty", "Nothing planned"));
      for (const event of day.events) {
        const item = made("div", `cal-event cal-acc-${event.account}${event.allDay ? " cal-all-day" : ""}${event.tentative ? " cal-maybe" : ""}`);
        item.append(line("cal-when", event.when), line("cal-what", event.title));
        column.append(item);
      }
      if (day.more !== "") column.append(line("cal-more", day.more));
      return column;
    }),
  );
  setText(byId("cal-problem"), view.problem);
  byId("cal-problem").hidden = view.problem === "";
  setText(byId("cal-guest"), view.guest);
  setText(byId("cal-note"), view.note);
  return true;
}

/**
 * @param {import("./wall-remember.js").FlyView} fly
 * @returns {HTMLElement}
 */
function remFly(fly) {
  const one = made("div", `rem-fly ${fly.path}`);
  Object.assign(one.style, { left: `${fly.x}px`, top: `${fly.y}px`, animationDuration: `${fly.seconds}s`, animationDelay: `${fly.delay}s` });
  const light = made("span", "rem-glow");
  light.setAttribute("aria-hidden", "true");
  light.style.animationDelay = `${fly.delay}s`;
  one.append(light, line("rem-fly-text", fly.text));
  return one;
}

/**
 * @param {HTMLElement} box
 */
function clearRemember(box) {
  delete box.dataset.shown;
  delete box.dataset.flies;
  box.classList.remove("rem-guest");
  for (const id of ["rem-columns", "rem-flies", "rem-hints"]) byId(id).replaceChildren();
  for (const id of ["rem-notes-line", "rem-note", "rem-by"]) setText(byId(id), "");
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showRemember(open, now) {
  const box = byId("remember");
  const got = open?.page.id === "remember" ? detailsShown(detail, "remember", Date.now()) : null;
  const page = isRememberPage(got) ? got : null;
  const shown = open !== null && page !== null;
  stage.classList.toggle("rem-shown", shown);
  box.hidden = !shown;
  if (open === null || page === null) {
    if (box.dataset.shown !== undefined) clearRemember(box);
    return false;
  }
  setText(byId("rem-by"), byLine(open.page.by) || "On the wall");
  byId("rem-left").style.transform = `scaleX(${pageLeftMs(open, now) / pageLengthMs(open)})`;
  const view = rememberView(page, Date.now());
  const key = JSON.stringify(view);
  if (box.dataset.shown === key) return true;
  box.dataset.shown = key;
  box.classList.toggle("rem-guest", view.guest);
  byId("rem-columns").replaceChildren(
    ...view.columns.map((column) => {
      const one = made("section", `rem-col rem-c-${column.day}`);
      one.setAttribute("aria-label", column.name);
      const head = made("div", "rem-col-head");
      head.append(line("rem-col-name", column.name), line("rem-col-count", column.count));
      one.append(head);
      if (column.empty) one.append(line("rem-empty", "Nothing"));
      for (const shownCard of column.cards) {
        const item = made("div", `rem-card${shownCard.due ? " rem-due" : ""}${shownCard.went ? " rem-went" : ""}`);
        item.append(line("rem-what", shownCard.what), line("rem-when", shownCard.when));
        one.append(item);
      }
      if (column.more !== "") one.append(line("rem-more", column.more));
      return one;
    }),
  );
  const fliesKey = JSON.stringify(view.flies);
  if (box.dataset.flies !== fliesKey) {
    box.dataset.flies = fliesKey;
    byId("rem-flies").replaceChildren(...view.flies.map(remFly));
  }
  setText(byId("rem-notes-line"), view.notesLine);
  byId("rem-notes-line").classList.toggle("rem-notes-off", view.notesState !== "ok");
  byId("rem-hints").replaceChildren(...view.hints.map((hint) => line("rem-hint", hint)));
  setText(byId("rem-note"), view.note);
  return true;
}

/**
 * @param {Target[]} list
 * @param {number} now
 */
function showListening(list, now) {
  const hold = wand.hold;
  const lit = holdLit(hold, now) && login.hidden && setup.hidden;
  wandListen.hidden = !lit;
  if (!lit || hold === null) {
    if (hold !== null && !holdLit(hold, now)) wand.hold = null;
    return;
  }
  const found = list.find((one) => one.kind === hold.kind && one.key === hold.key);
  if (found !== undefined) hold.box = found.box;
  const box = bubbleAround(hold.box, 22);
  Object.assign(wandListen.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px` });
}

/**
 * @param {{ title: string, by: string }} playing
 * @param {import("./wall-music.js").WallMusic} music
 * @param {number} sinceBuilt
 */
function showMusic(playing, music, sinceBuilt) {
  const view = musicView(playing, music, sinceBuilt);
  setText(byId("music-title"), view.title);
  setText(byId("music-line"), view.line);
  setText(byId("music-elapsed"), view.elapsed);
  setText(byId("music-total"), view.total);
  byId("music-fill").style.transform = `scaleX(${view.fraction})`;
  const key = JSON.stringify(view.next);
  if (key === state.nextKey) return;
  state.nextKey = key;
  byId("music-next-title").hidden = view.next.length === 0;
  byId("music-next").replaceChildren(
    ...view.next.map((one) => {
      const row = made("div", "music-next-row");
      const title = made("span", "music-next-name");
      title.textContent = one.title;
      const by = made("span", "music-next-by");
      by.textContent = one.by;
      row.append(title, by);
      return row;
    }),
  );
}

/**
 * @param {WallPicture} picture
 */
function showFireflies(picture) {
  const notes = isWallNotes(picture.notes) ? picture.notes : null;
  const today = londonDayOf(picture.at);
  const key = JSON.stringify([notes, today]);
  if (key === state.fliesKey) return;
  state.fliesKey = key;
  state.flies = notes === null ? [] : fireflyView(notes, today);
  byId("fireflies").replaceChildren(
    ...state.flies.map((fly) => {
      const one = made("span", "firefly");
      Object.assign(one.style, { left: `${fly.x}px`, top: `${fly.y}px`, animationDuration: `${fly.seconds}s, 3.2s`, animationDelay: `${fly.delay}s, ${fly.delay / 2}s` });
      one.style.setProperty("--fly-dx", `${fly.dx}px`);
      one.style.setProperty("--fly-dy", `${fly.dy}px`);
      return one;
    }),
  );
}

/**
 * @param {unknown} view
 */
function takePages(view) {
  pages.privateNow = privateOf(view, pages.privateNow);
  if (!isPageView(view)) return;
  const next = fromHub(pages.opened, view, pages.seen, Date.now());
  if (next.opened !== null && next.opened !== pages.opened && next.opened.page.id === "built") Object.assign(detail, { id: null, details: null, fetchedAt: -Infinity });
  pages.opened = newLook.placed(next.opened, view);
  pages.seen = next.seen;
}

/**
 * @param {KeyboardEvent} event
 * @returns {boolean}
 */
function pointerKey(event) {
  if (state.picture?.remote !== true) return false;
  if (newLook.look() === "new") return remoteKey(event);
  const now = Date.now();
  const showing = pointerShown(pages.movedAt, now);
  if (["Escape", "Backspace", "GoBack", "BrowserBack"].includes(event.key) && pages.opened !== null) {
    event.preventDefault();
    pages.opened = null;
    render();
    return true;
  }
  if (["Escape", "Backspace", "GoBack", "BrowserBack"].includes(event.key) && newLook.back()) {
    event.preventDefault();
    return true;
  }
  const moved = movePointer(pages.point, event.key, { repeat: event.repeat, shift: event.shiftKey });
  if (moved !== null) {
    event.preventDefault();
    if (showing) {
      pages.points = trailOf([...pages.points, { ...pages.point, at: now }], now);
      pages.point = moved;
    } else pages.points = [];
    pages.movedAt = now;
    drawPointer(now);
    setTimeout(() => drawPointer(Date.now()), trailMs + 30);
    fadeLater();
    return true;
  }
  if (event.key !== "Enter" || !showing) return false;
  event.preventDefault();
  openReached(now);
  return true;
}

/**
 * @param {KeyboardEvent} event
 * @returns {boolean}
 */
function remoteKey(event) {
  const what = remoteKeys[event.key] ?? remoteCodes[event.keyCode];
  if (what === undefined || event.ctrlKey || event.altKey || event.metaKey) return false;
  event.preventDefault();
  const steers = what === "up" || what === "down" || what === "left" || what === "right";
  if (steers || !event.repeat) controls.press(what, { press: null, device: "remote" });
  return true;
}

/**
 * @param {NonNullable<ReturnType<typeof openHere>>} next
 */
function openedHere(next) {
  tellOpened(next.page.id, { touching, guest: state.picture?.mode === "guest" });
  pages.opened = next;
}

/**
 * @param {number} now
 */
function openReached(now) {
  pages.movedAt = now;
  const reached = pages.reached;
  if (reached?.kind === "fit") {
    openSetup();
    return;
  }
  if (reached !== null && newLook.tap(reached)) return;
  if (reached?.kind === "card") pages.opened = null;
  if (reached?.kind === "canvas") tapCanvasKey(reached.key);
  if (reached?.kind === "claudepage") tapClaudePageKey(reached.key);
  if (reached?.kind === "page") void askControls("do", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ screen: screenName ?? copyName, press: null, open: reached.key }) }).catch(() => null);
  if (reached?.kind === "item") {
    const item = state.picture?.items.find((one) => one.key === reached.key);
    const next = item === undefined ? null : openHere(item, pages.privateNow, now);
    if (next !== null) openedHere(next);
  }
  render();
}

function fadeLater() {
  if (wand.idleTimer !== null) clearTimeout(wand.idleTimer);
  wand.idleTimer = setTimeout(() => {
    wand.idleTimer = null;
    drawPointer(Date.now());
  }, pointerIdleMs + settleMs);
}

/**
 * @param {import("./wall-cards.js").Spot} spot
 * @param {number} now
 */
function aimWand(spot, now) {
  if (pointerShown(pages.movedAt, now) && (spot.x !== pages.point.x || spot.y !== pages.point.y)) pages.points = trailOf([...pages.points, { ...pages.point, at: now }], now);
  else if (!pointerShown(pages.movedAt, now)) pages.points = [];
  pages.point = spot;
  pages.movedAt = now;
  drawPointer(now);
  if (wand.trailTimer !== null) clearTimeout(wand.trailTimer);
  wand.trailTimer = setTimeout(() => {
    wand.trailTimer = null;
    drawPointer(Date.now());
  }, trailMs + 30);
  fadeLater();
}

function showZoom() {
  const open = pages.opened?.page.id ?? null;
  const kept = zoomFor(zoomed, open);
  if (kept === null && zoomed !== null) {
    zoomed = null;
    touchControl?.resetZoom();
  }
  for (const [page, id] of [["network", "nw-zoom"], ["server", "map-zoom"]]) {
    const layer = byId(id);
    const want = kept?.page === page ? zoomTransform(kept) : "";
    if (layer.style.transform !== want) layer.style.transform = want;
  }
}

/**
 * @returns {import("./wall-touch.js").Room}
 */
function touchRoom() {
  if (newLook.covers()) return { ring: newLook.turns() ? turnRing : null, count: turnRing.count, zoomable: newLook.zooms(), look: true };
  const open = pages.opened?.page.id ?? null;
  const full = fullPages.some((name) => stage.classList.contains(name));
  const ringShown = pages.opened === null && !full && !document.body.classList.contains("music-on") && !document.body.classList.contains("looking-up") && !document.body.classList.contains("big-timer") && !state.resting;
  return { ring: ringShown ? orbit : null, count: pages.boxes.length, zoomable: open !== null && zoomPages.includes(open) && full };
}

function spinFrame() {
  wand.frame = 0;
  const picture = state.picture;
  const now = Date.now();
  const at = spinNow(wand.spinning, wand.spin, now);
  if (at.done) {
    wand.spin = at.spin;
    wand.spinning = null;
  }
  if (picture !== null) showOrbit(wand.orbitRing ?? picture, wand.orbitAway, wand.orbitAccent);
  drawPointer(now);
  if (wand.spinning !== null) wand.frame = requestAnimationFrame(spinFrame);
}

/**
 * @param {number} turns
 * @param {number} now
 */
function spinOrbit(turns, now) {
  const count = pages.boxes.length;
  const from = spinNow(wand.spinning, wand.spin, now).spin;
  const to = twistSpin(wand.spinning?.to ?? wand.spin, turns, count);
  if (to === from) return;
  wand.spinning = { from, to, at: now };
  wand.spin = to;
  if (wand.frame === 0) wand.frame = requestAnimationFrame(spinFrame);
}

/**
 * @param {HTMLElement} element
 * @param {string} name
 */
function replay(element, name) {
  element.classList.remove(name);
  element.hidden = false;
  void element.offsetWidth;
  element.classList.add(name);
}

/**
 * @returns {import("./wall-cards.js").Box | null}
 */
function cardBoxNow() {
  return pages.opened !== null && !card.hidden ? { left: card.offsetLeft, top: card.offsetTop, width: card.offsetWidth, height: card.offsetHeight } : null;
}

function dropToPhone() {
  const reached = pages.reached !== null && pages.reached.kind !== "fit" && pointerShown(pages.movedAt, Date.now()) ? pages.reached.box : null;
  const box = dropBox(reached, cardBoxNow(), pages.opened !== null);
  if (box === null) return;
  const path = dropPath(box);
  const ghost = /** @type {HTMLElement} */ (wandDrop.querySelector(".wd-ghost"));
  const phone = /** @type {HTMLElement} */ (wandDrop.querySelector(".wd-phone"));
  Object.assign(ghost.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px` });
  ghost.style.setProperty("--wd-dx", `${path.dx}px`);
  ghost.style.setProperty("--wd-dy", `${path.dy}px`);
  Object.assign(phone.style, { left: `${path.phone.x}px`, top: `${path.phone.y}px` });
  replay(wandDrop, "wd-dropping");
  if (wand.dropTimer !== null) clearTimeout(wand.dropTimer);
  wand.dropTimer = setTimeout(() => {
    wand.dropTimer = null;
    wandDrop.classList.remove("wd-dropping");
    wandDrop.hidden = true;
  }, dropMs);
}

function landFling() {
  const box = cardBoxNow() ?? { left: 440, top: 200, width: 400, height: 260 };
  Object.assign(wandLand.style, { left: `${box.left + box.width / 2}px`, top: `${box.top + box.height / 2}px` });
  replay(wandLand, "wd-landing");
  burst();
  if (wand.landTimer !== null) clearTimeout(wand.landTimer);
  wand.landTimer = setTimeout(() => {
    wand.landTimer = null;
    wandLand.classList.remove("wd-landing");
    wandLand.hidden = true;
  }, landMs);
}

/**
 * @param {number} now
 */
function followFling(now) {
  const landing = flingState(wand.fling, pages.opened?.page.id ?? null, now);
  if (landing === "waiting") return;
  if (landing === "landed") landFling();
  wand.fling = null;
}

/**
 * @param {import("./wall-wand.js").Gesture} gesture
 * @param {number} now
 */
function actOn(gesture, now) {
  const showing = pointerShown(pages.movedAt, now) && login.hidden && setup.hidden;
  if (gesture.kind === "tap" && showing) openReached(now);
  else if (gesture.kind === "twist") {
    if (!newLook.twist(gesture.turns)) spinOrbit(gesture.turns, now);
  } else if (gesture.kind === "pinch" && newLook.pinch(gesture.zoom ?? 1)) return;
  else if (gesture.kind === "pinch") {
    const open = pages.opened?.page.id ?? null;
    zoomed = open !== null && zoomPages.includes(open) ? { page: open, zoom: gesture.zoom ?? 1, x: gesture.x ?? 0, y: gesture.y ?? 0 } : null;
    showZoom();
  }
  else if (gesture.kind === "flick-up" && gesture.page !== null) {
    wand.fling = { page: gesture.page, at: now };
    followFling(now);
  } else if (gesture.kind === "flick-down") dropToPhone();
  else if (gesture.kind === "hold-start") {
    const reached = showing && pages.reached !== null && pages.reached.kind !== "fit" ? pages.reached : null;
    wand.hold = { at: now, kind: reached?.kind ?? "spot", key: reached?.key ?? "", box: reached?.box ?? { left: pages.point.x - 18, top: pages.point.y - 18, width: 36, height: 36 } };
    if (wand.holdTimer !== null) clearTimeout(wand.holdTimer);
    wand.holdTimer = setTimeout(() => {
      wand.holdTimer = null;
      drawPointer(Date.now());
    }, holdMostMs + settleMs);
    drawPointer(now);
  } else if (gesture.kind === "hold-end") {
    wand.hold = null;
    if (wand.holdTimer !== null) clearTimeout(wand.holdTimer);
    wand.holdTimer = null;
    drawPointer(now);
  }
}

/**
 * @param {number} after
 * @param {string} pointing
 * @param {AbortSignal} signal
 * @returns {Promise<unknown>}
 */
async function wandAnswer(after, pointing, signal) {
  const response = await fetch(touching ? mirrorAddress(after) : wandAddress(after, pointing), { cache: "no-store", signal });
  if (refused(response)) return "refused";
  if (response.status === 404) return "off";
  if (!response.ok) throw new Error(`the hub answered ${response.status}`);
  return response.json();
}

/**
 * @param {AbortSignal} signal
 */
async function followWand(signal) {
  while (!signal.aborted) {
    if (!wandOn(state.picture)) {
      wand.first = true;
      wand.hold = null;
      wand.spin = 0;
      await pause(retryMs, signal);
      continue;
    }
    const asking = new AbortController();
    const stop = () => asking.abort();
    const timer = setTimeout(stop, wandLimitMs);
    signal.addEventListener("abort", stop, { once: true });
    wand.asking = asking;
    wand.sent = pointingOf(pages.reached);
    let gap = 0;
    try {
      const answer = await wandAnswer(wand.seq, wand.sent, asking.signal);
      if (answer === "refused") return;
      if (answer === "off") gap = offGapMs;
      else {
        const read = readWand(answer);
        if (read === null) throw new Error("the hub's answer was odd");
        const now = Date.now();
        const before = wand.seq;
        wand.seq = read.view.seq;
        wand.seen = seenSince(wand.seen, before, read.view.seq);
        wand.failures = 0;
        if (read.view.active && read.view.seq !== before) aimWand(stageSpot(read.view.x, read.view.y), now);
        const gestures = freshGestures(read.view.gestures, wand.seen, wand.first);
        wand.seen = gestures.seen;
        wand.first = false;
        for (const gesture of gestures.fresh) actOn(gesture, now);
        handsControl?.take(answer, now);
        gap = nextPollMs(before, read.view);
      }
    } catch {
      if (signal.aborted) return;
      if (!asking.signal.aborted || pointingOf(pages.reached) === wand.sent) {
        wand.failures++;
        gap = backoffMs(wand.failures);
      }
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", stop);
      if (wand.asking === asking) wand.asking = null;
    }
    if (gap > 0) await pause(gap, signal);
  }
}

byId("visualiser").replaceChildren(
  ...bars.map((bar, index) => {
    const one = made("span", `bar t-${bar.tone}`);
    one.style.transform = `rotate(${bar.angle}deg) translateY(-${barRadius}px)`;
    one.style.setProperty("--mb-share", String(barShare(index)));
    const beat = made("span", "beat");
    Object.assign(beat.style, { animationDuration: `${bar.seconds}s`, animationDelay: `${bar.delay}s` });
    one.append(beat);
    return one;
  }),
);

const musicBars = createBars({
  read: async (signal) => {
    const response = await fetch("/api/wall/loudness", { cache: "no-store", signal: limited(signal, barsLimitMs) });
    if (response.status === 404) return "off";
    if (!response.ok) throw new Error(`the hub answered ${response.status}`);
    return response.json();
  },
  apply: (loud) => {
    const box = byId("visualiser");
    box.classList.toggle("mb-live", loud !== null);
    if (loud !== null) box.style.setProperty("--mb-loud", String(loud));
  },
  pause,
});

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showSky(open, now) {
  const box = byId("sky");
  const got = open?.page.id === "sky" ? detailsShown(detail, "sky", Date.now()) : null;
  const page = isSkyPage(got) ? got : null;
  const shown = open !== null && page !== null;
  stage.classList.toggle("ns-shown", shown);
  box.hidden = !shown;
  if (open === null || page === null) return false;
  setText(byId("ns-by"), byLine(open.page.by) || "On the wall");
  byId("ns-left").style.transform = `scaleX(${pageLeftMs(open, now) / pageLengthMs(open)})`;
  if (box.dataset.shown === page.at) return true;
  box.dataset.shown = page.at;
  const view = skyView(page);
  const plan = skyPlan(page, pageDome);
  box.classList.toggle("ns-light", view.light);
  setText(byId("ns-state"), view.state);
  setText(byId("ns-moon-phase"), view.moon);
  setText(byId("ns-moon-when"), view.moonWhen);
  setText(byId("ns-stars"), view.stars);
  setText(byId("ns-credit"), view.credit);
  byId("ns-planet-list").replaceChildren(...view.planets.map((words) => line("ns-planet", words)));
  /** @param {string} className @param {string} words @param {number} x @param {number} y */
  const placed = (className, words, x, y) => {
    const one = line(className, words);
    one.style.transform = `translate(${x}px, ${y}px)`;
    return one;
  };
  byId("ns-marks").replaceChildren(...compassMarks(plan).map((mark) => placed("ns-mark", mark.word, mark.x, mark.y)), ...nameSpots(plan).map((spot) => placed("ns-name", spot.name, spot.x, spot.y)));
  paintCanvas(/** @type {HTMLCanvasElement} */ (byId("ns-dome")), plan, true);
  box.setAttribute("aria-description", skyNote);
  return true;
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showWindow(open, now) {
  const box = byId("window");
  const got = open?.page.id === "window" ? detailsShown(detail, "window", Date.now()) : null;
  const page = isWindowPage(got) ? got : null;
  const views = page === null ? null : preactPages.viewsFor("wall-window-view");
  const drawer = isWindowDrawer(views) ? views : null;
  const shown = open !== null && page !== null && drawer !== null;
  stage.classList.toggle("cw-shown", shown);
  box.hidden = !shown;
  if (!shown || open === null || page === null || drawer === null) {
    const loaded = preactPages.loaded("wall-window-view");
    if (box.dataset.shown !== undefined && isWindowDrawer(loaded)) loaded.forgetWindow(byId("cw-scene"));
    delete box.dataset.shown;
    return false;
  }
  setText(byId("cw-by"), byLine(open.page.by) || "On the wall");
  byId("cw-left").style.transform = `scaleX(${pageLeftMs(open, now) / pageLengthMs(open)})`;
  const key = `preact ${page.at}`;
  if (box.dataset.shown === key) return true;
  box.dataset.shown = key;
  drawer.drawWindow(byId("cw-scene"), windowView(page));
  box.setAttribute("aria-description", windowNote);
  return true;
}

/** @type {{ openFor: string, page: import("./wall-show-off.js").OffPage | null }} */
const showingOff = { openFor: "", page: null };

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @returns {import("./wall-show-off.js").OffPage | null}
 */
function offPageNow(open) {
  if (open?.page.id !== "showoff") return (showingOff.page = null);
  if (showingOff.openFor !== openKey(open)) Object.assign(showingOff, { openFor: openKey(open), page: null });
  const got = detailsShown(detail, "showoff", Date.now());
  if (isOffPage(got)) showingOff.page = got;
  return showingOff.page;
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showMum(open, now) {
  const box = byId("mum");
  const got = open?.page.id === "mum" ? detailsShown(detail, "mum", Date.now()) : null;
  const page = isMumPage(got) ? got : null;
  const off = offPageNow(open);
  const views = page === null && off === null ? null : preactPages.viewsFor("wall-mum-view");
  const drawer = isMumDrawer(views) ? views : null;
  const shown = open !== null && (page !== null || off !== null) && drawer !== null;
  stage.classList.toggle("sm-shown", shown);
  box.classList.toggle("shw-on", shown && off !== null);
  stage.classList.toggle("shw-up", shown && off !== null);
  box.hidden = !shown;
  if (!shown || open === null || drawer === null) {
    const loaded = preactPages.loaded("wall-mum-view");
    if (box.dataset.shown !== undefined && isMumDrawer(loaded)) loaded.forgetMum(byId("sm-scene"));
    delete box.dataset.shown;
    stage.classList.remove("shw-said");
    return false;
  }
  const elapsed = pageLengthMs(open) - pageLeftMs(open, now);
  setText(byId("sm-by"), byLine(open.page.by) || "On the wall");
  byId("sm-left").style.transform = `scaleX(${pageLeftMs(open, now) / pageLengthMs(open)})`;
  if (off !== null) {
    byId("sm-run").style.transform = `scaleX(${1 - tourLeft(off, elapsed)})`;
    const key = `show off ${offKey(off, elapsed)}`;
    stage.classList.toggle("shw-said", ownLine(off, state.jarvis?.said ?? null));
    if (box.dataset.shown === key) return true;
    box.dataset.shown = key;
    drawer.drawMum(byId("sm-scene"), offView(off, elapsed, Date.now()));
    box.setAttribute("aria-description", offNote);
    return true;
  }
  if (page === null) return false;
  byId("sm-run").style.transform = `scaleX(${tourLeft(page, elapsed)})`;
  const view = mumView(page, elapsed);
  const key = `preact ${view.key}`;
  if (box.dataset.shown === key) return true;
  box.dataset.shown = key;
  drawer.drawMum(byId("sm-scene"), view);
  box.setAttribute("aria-description", mumNote);
  return true;
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showGoodnight(open, now) {
  const box = byId("goodnight");
  const got = open?.page.id === "goodnight" ? detailsShown(detail, "goodnight", Date.now()) : null;
  const page = isGoodnightPage(got) ? got : null;
  const views = page === null ? null : preactPages.viewsFor("wall-goodnight-view");
  const drawer = isGoodnightDrawer(views) ? views : null;
  const shown = open !== null && page !== null && drawer !== null;
  stage.classList.toggle("gn-shown", shown);
  box.hidden = !shown;
  if (!shown || open === null || page === null || drawer === null) {
    const loaded = preactPages.loaded("wall-goodnight-view");
    if (box.dataset.shown !== undefined && isGoodnightDrawer(loaded)) loaded.forgetGoodnight(byId("gn-scene"));
    delete box.dataset.shown;
    return false;
  }
  setText(byId("gn-by"), open.page.by === "words" ? "You said" : byLine(open.page.by) || "On the wall");
  const view = goodnightView(page, now);
  const key = `preact ${view.key}`;
  if (box.dataset.shown === key) return true;
  box.dataset.shown = key;
  drawer.drawGoodnight(byId("gn-scene"), view);
  box.setAttribute("aria-description", goodnightNote);
  return true;
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showDepartures(open, now) {
  const box = byId("departures");
  const got = open?.page.id === "departures" ? detailsShown(detail, "departures", Date.now()) : null;
  const page = isDeparturesPage(got) ? got : null;
  const views = page === null ? null : preactPages.viewsFor("wall-departures-view");
  const drawer = isDeparturesDrawer(views) ? views : null;
  const shown = open !== null && page !== null && drawer !== null;
  stage.classList.toggle("sbd-shown", shown);
  box.hidden = !shown;
  if (!shown || open === null || page === null || drawer === null) {
    const loaded = preactPages.loaded("wall-departures-view");
    if (box.dataset.shown !== undefined && isDeparturesDrawer(loaded)) loaded.forgetDepartures(byId("sbd-scene"));
    delete box.dataset.shown;
    return false;
  }
  setText(byId("sbd-by"), open.page.by === "words" ? "You said" : byLine(open.page.by) || "On the wall");
  const view = departuresView(page, now);
  const key = `preact ${view.key}`;
  if (box.dataset.shown === key) return true;
  box.dataset.shown = key;
  drawer.drawDepartures(byId("sbd-scene"), view);
  box.setAttribute("aria-description", departuresNote);
  return true;
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @returns {boolean}
 */
function showTrainRun(open) {
  const box = byId("trainrun");
  const got = open?.page.id === "trainrun" ? detailsShown(detail, "trainrun", Date.now()) : null;
  const page = isTrainRunPage(got) ? got : null;
  const views = page === null ? null : preactPages.viewsFor("wall-trainrun-view");
  const drawer = isTrainRunDrawer(views) ? views : null;
  const shown = open !== null && page !== null && drawer !== null;
  stage.classList.toggle("tx-shown", shown);
  box.hidden = !shown;
  if (!shown || open === null || page === null || drawer === null) {
    const loaded = preactPages.loaded("wall-trainrun-view");
    if (box.dataset.shown !== undefined && isTrainRunDrawer(loaded)) loaded.forgetTrainRun(byId("tx-scene"));
    delete box.dataset.shown;
    return false;
  }
  setText(byId("tx-by"), open.page.by === "words" ? "You said" : byLine(open.page.by) || "On the wall");
  const view = trainRunView(page);
  const key = `preact ${view.key}`;
  if (box.dataset.shown === key) return true;
  box.dataset.shown = key;
  drawer.drawTrainRun(byId("tx-scene"), view);
  box.setAttribute("aria-description", trainRunNote);
  return true;
}

/**
 * @param {import("./wall-modes.js").ModeLook} look
 * @param {WallPicture | null} picture
 * @param {number} now
 */
function showLook(look, picture, now) {
  applyLook(document.body.classList, look);
  const note = lookNote(picture, look, now);
  const box = byId("ml-note");
  setText(box, note.text);
  box.hidden = note.text === "" || pages.opened !== null;
  box.classList.toggle("ml-warm", note.warm);
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showModes(open, now) {
  const box = byId("modes");
  const got = open?.page.id === "modes" ? detailsShown(detail, "modes", Date.now()) : null;
  const page = isModesPage(got) ? got : null;
  const shown = open !== null && page !== null;
  stage.classList.toggle("moded", shown);
  box.hidden = !shown;
  if (open === null || page === null) return false;
  setText(byId("mo-by"), byLine(open.page.by) || "On the wall");
  byId("mo-left").style.transform = `scaleX(${pageLeftMs(open, now) / pageLengthMs(open)})`;
  const view = modesView(page, now);
  const key = JSON.stringify(view);
  if (box.dataset.shown === key) return true;
  box.dataset.shown = key;
  box.style.setProperty("--mo-now", view.colour);
  setText(byId("mo-title"), view.title);
  setText(byId("mo-line"), view.line);
  /** @param {string} tag @param {string} className @param {string} text */
  const worded = (tag, className, text) => {
    const one = made(tag, className);
    one.textContent = text;
    return one;
  };
  byId("mo-cards").replaceChildren(
    ...view.cards.map((card) => {
      const one = made("section", `mo-card${card.now ? " mo-here" : ""}`);
      one.setAttribute("aria-label", card.now ? `${card.name}, the mode now` : card.name);
      one.style.setProperty("--mo-c", card.colour);
      one.style.setProperty("--mo-d", `${card.delay}s`);
      const dot = made("span", "mo-dot");
      dot.setAttribute("aria-hidden", "true");
      const top = made("span", "mo-card-top");
      top.append(dot, worded("span", "mo-name", card.name));
      if (card.now) top.append(worded("span", "mo-tag", "Now"));
      one.append(top, worded("span", "mo-rule", card.rule));
      return one;
    }),
  );
  byId("mo-says").replaceChildren(
    ...view.cards.map((card) => {
      const one = made("div", `mo-say${card.now ? " mo-here" : ""}`);
      one.style.setProperty("--mo-d", `${card.delay}s`);
      const name = worded("span", "mo-say-name", card.name);
      name.style.color = card.colour;
      one.append(name, worded("span", "mo-say-wall", card.wall));
      return one;
    }),
  );
  /** @param {string} className */
  const layers = (className) =>
    view.cards.map((card) => {
      const one = made("span", `${className}${card.now ? " mo-here" : ""}`);
      one.style.setProperty("--mo-c", card.colour);
      one.style.setProperty("--mo-d", `${card.delay}s`);
      one.style.setProperty("--mo-o", String(card.glow));
      return one;
    });
  byId("mo-rings").replaceChildren(...layers("mo-ring"));
  byId("mo-glows").replaceChildren(...layers("mo-glow"));
  return true;
}

/**
 * @param {string} tag
 * @param {string} className
 * @param {string} id
 * @returns {HTMLElement}
 */
function madeWithId(tag, className, id) {
  const one = made(tag, className);
  one.id = id;
  return one;
}

/**
 * @returns {TimerParts}
 */
function timerParts() {
  if (bigTimer.parts !== null) return bigTimer.parts;
  const box = madeWithId("section", "bt", "bt");
  box.setAttribute("aria-label", "Timers");
  box.setAttribute("aria-hidden", "true");
  const dial = madeWithId("div", "bt-dial", "bt-dial");
  const ring = madeWithId("div", "bt-ring", "bt-ring");
  ring.setAttribute("aria-hidden", "true");
  ring.append(
    ...timerTicks.map((tick) => {
      const arm = made("div", "bt-arm");
      arm.style.transform = `rotate(${tick.angle}deg)`;
      arm.append(made("span", tick.long ? "bt-tick bt-long" : "bt-tick"));
      return arm;
    }),
  );
  const head = madeWithId("div", "bt-arm bt-head-arm", "bt-head");
  head.setAttribute("aria-hidden", "true");
  head.append(made("span", "bt-head"));
  const main = made("div", "bt-main");
  main.append(madeWithId("span", "bt-left", "bt-left"), madeWithId("span", "bt-label", "bt-label"), madeWithId("span", "bt-note", "bt-note"));
  dial.append(ring, head, main);
  const side = made("section", "bt-side");
  side.setAttribute("aria-label", "Also running");
  const needs = madeWithId("span", "bt-needs", "bt-needs");
  needs.hidden = true;
  const also = madeWithId("span", "bt-kicker", "bt-also");
  also.textContent = "Also running";
  const sayTitle = madeWithId("span", "bt-kicker bt-say-title", "bt-say-title");
  sayTitle.textContent = "Just say";
  side.append(needs, also, madeWithId("div", "bt-others", "bt-others"), sayTitle, madeWithId("div", "bt-says", "bt-says"));
  box.append(dial, side);
  byId("lu").before(box);
  bigTimer.parts = { box, ring, head };
  return bigTimer.parts;
}

/**
 * @param {import("./wall-timer.js").BigTimerView} view
 * @param {string} needs
 */
function showBigTimer(view, needs) {
  const { main } = view;
  const { ring: timerRing, head: timerHead } = timerParts();
  const needing = byId("bt-needs");
  needing.hidden = needs === "";
  setText(needing, needs);
  if (main.gone !== bigTimer.gone || main.finished !== bigTimer.done) {
    bigTimer.gone = main.gone;
    bigTimer.done = main.finished;
    timerRing.classList.toggle("bt-done", main.finished);
    timerRing.querySelectorAll(".bt-tick").forEach((tick, i) => tick.classList.toggle("bt-lit", !main.finished && i >= main.gone));
  }
  timerHead.hidden = main.finished;
  timerHead.classList.toggle("bt-jump", main.key !== bigTimer.mainKey);
  bigTimer.mainKey = main.key;
  timerHead.style.transform = `rotate(${main.head}deg)`;
  setText(byId("bt-left"), main.left);
  setText(byId("bt-label"), main.label);
  setText(byId("bt-note"), main.note);
  byId("bt-also").hidden = view.others.length === 0;
  const others = byId("bt-others");
  const key = JSON.stringify(view.others.map((one) => [one.name, one.soon]));
  if (key !== bigTimer.othersKey) {
    bigTimer.othersKey = key;
    others.replaceChildren(
      ...view.others.map((one) => {
        const row = made("div", one.soon ? "bt-other bt-soon" : "bt-other");
        const words = made("div", "bt-other-words");
        words.append(made("span", "bt-other-name"), made("span", "bt-other-note"));
        row.append(made("span", "bt-mini"), words, made("span", "bt-other-left"));
        return row;
      }),
    );
  }
  view.others.forEach((one, i) => {
    const row = /** @type {HTMLElement | undefined} */ (others.children[i]);
    if (row === undefined) return;
    /** @type {HTMLElement} */ (row.querySelector(".bt-mini")).style.setProperty("--bt-done", `${one.done}deg`);
    setText(/** @type {HTMLElement} */ (row.querySelector(".bt-other-name")), one.name);
    setText(/** @type {HTMLElement} */ (row.querySelector(".bt-other-note")), one.note);
    setText(/** @type {HTMLElement} */ (row.querySelector(".bt-other-left")), one.left);
  });
  byId("bt-say-title").hidden = view.says.length === 0;
  const says = byId("bt-says");
  const sayKey = JSON.stringify(view.says);
  if (says.dataset.said !== sayKey) {
    says.dataset.said = sayKey;
    says.replaceChildren(
      ...view.says.map((words) => {
        const chip = made("span", "bt-say");
        chip.textContent = words;
        return chip;
      }),
    );
  }
}

/**
 * @param {unknown} card
 * @param {boolean} on
 */
function showTeach(card, on) {
  const box = byId("teach");
  if (box.hidden !== !on) box.hidden = !on;
  if (!on) return;
  const view = teachView(/** @type {import("./wall-teach.js").TeachCard} */ (card));
  setText(byId("teach-title"), view.title);
  setText(byId("teach-what"), view.what);
  setText(byId("teach-say"), view.say);
}

/**
 * @param {unknown} card
 * @param {boolean} on
 */
function showBinsCard(card, on) {
  const box = byId("bins-card");
  if (box.hidden !== !on) box.hidden = !on;
  if (!on) return;
  const view = binsView(/** @type {import("./wall-bins.js").BinsCard} */ (card));
  setText(byId("bins-card-title"), view.title);
  const list = byId("bins-card-list");
  const key = view.bins.join("|");
  if (list.dataset.key !== key) {
    list.dataset.key = key;
    list.replaceChildren(
      ...view.bins.map((name) => {
        const chip = document.createElement("span");
        chip.className = `bins-card-bin bins-card-${binColour(name)}`;
        chip.textContent = name;
        return chip;
      }),
    );
  }
  const note = byId("bins-card-note");
  setText(note, view.note);
  if (note.hidden !== (view.note === "")) note.hidden = view.note === "";
}

let menuFor = "";

export function render() {
  if (!login.hidden) return showPairing();
  const picture = state.picture;
  const now = Date.now();
  const locked = lockedDown(picture, state.jarvis);
  pages.opened = locked ? null : newLook.placed(stillOpen(pages.opened, now));
  const accent = modeColour(picture?.mode ?? null);
  document.documentElement.style.setProperty("--accent", accent);
  for (const phase of ["morning", "daytime", "bedtime"]) document.body.classList.toggle(`phase-${phase}`, (picture?.phase ?? "daytime") === phase);
  const clockNow = londonClock(new Date());
  setText(byId("clock"), clockNow);
  setText(byId("day"), picture?.day ?? "");
  if (newLook.worn() && !locked) document.body.classList.toggle("morning-on", newLook.morning());
  else showMorning(picture, clockNow);
  const soonest = picture === null ? null : countdownOf(picture.timers, now);
  const bigView = picture?.bigTimer === true ? bigTimerView(bigTimer.known, now + clockOffset(bigTimer.offsets), { hidden: pages.privateNow.includes("reminder") }) : null;
  const signs = { jarvisSeq: state.jarvis?.seq ?? null, activity: state.jarvis?.activity ?? null, opened: pages.opened?.page.id ?? null, movedAt: Math.max(pages.movedAt, controls.usedAt()), mode: picture?.mode ?? null, playing: picture?.playing?.title ?? null, morningOn: document.body.classList.contains("morning-on"), timerSoon: timerSoonSign(soonest, bigTimer.on), fitting: document.body.classList.contains("fitting"), arrived: arrivedOf(picture), ...presenceSigns(told.jarvis) };
  const key = signKey(signs);
  if (key !== state.signKey || busy(signs.activity)) {
    state.signKey = key;
    state.signAt = now;
  }
  if (arrivedNow(state.arrivedSeen, signs.arrived)) state.arrivedAt = now;
  state.arrivedSeen = signs.arrived;
  const look = modeLook(picture);
  showLook(look, picture, now);
  showSkyBack(look);
  const restLook = wakeLook(look, state.arrivedAt, now);
  const resting = restsLocked(restsNow(restingNow({ minutes: restMinutes(picture?.standby ?? null, restLook), lastSignAt: state.signAt, now, signs }), restLook, document.body.classList.contains("captioned")), picture, state.jarvis);
  document.body.classList.toggle("ld-on", locked);
  setText(byId("ld-title"), locked ? lockdownTitle : "");
  setText(byId("ld-hint"), locked ? lockdownHint : "");
  showLockedLook(locked && newLook.worn(), clockNow, picture?.phase === "bedtime");
  if (state.resting && !resting) state.wokeAt = now;
  state.resting = resting;
  document.body.classList.toggle("resting", resting);
  document.body.classList.toggle("waking", now - state.wokeAt < wakingMs);
  setText(byId("standby-clock"), clockNow);
  setText(byId("standby-words"), restingLine(picture));
  showStandbyCity(picture, resting);
  const connected = state.pictureFailures < failuresBeforeLost && state.jarvisFailures < failuresBeforeLost;
  if (state.jarvis?.activity === "speaking") state.speakingAt = now;
  const said = connected ? captionFor(state.jarvis, now - state.jarvisAt, accent, now - state.speakingAt) : null;
  const hint = connected ? sayHint(state.jarvis) : null;
  const hubNow = now + clockOffset(bigTimer.offsets);
  const old = !locked && newLook.under(pages.opened);
  if (old) {
    followRetry(now);
    followDetails(now);
  }
  const oldNow = old ? oldPageNow(now) : null;
  const under = pages.opened === null ? null : oldNow;
  const asks = under === null || !connected ? null : askingNow(state.jarvis);
  const says = asks?.hint ?? hint;
  const words = asks !== null ? { who: "him", text: askNow(asks.text, (state.jarvis?.saidAgeMs ?? 0) + Math.max(0, now - state.jarvisAt), says), colour: accent } : (said ?? (hint === null ? null : { who: "him", text: "", colour: accent }));
  const covered = newLook.render({ under, picture, pictureAt: state.pictureAt, jarvis: state.jarvis, jarvisAt: state.jarvisAt, connected, opened: pages.opened, locked, resting, bedtime: picture?.phase === "bedtime" || bedtimeLook(look), reduced: stillMotion.matches, clock: clockNow, timer: soonTimer(bigTimer.known, hubNow, pages.privateNow.includes("reminder")), hubNow, said, hint });
  if (!covered && under === null) showOldWall(picture, look, now, accent, connected, bigView);
  else if (oldWall.home) restOldHome(picture);
  if (covered && under === null && oldWall.page) restOldPage(now);
  Object.assign(oldWall, { home: !covered && under === null, page: !covered || under !== null, under });
  if (covered) stage.classList.toggle("opened", pages.opened !== null);
  showExtraSurfaces(picture, look, now, clockNow);
  showCastShade(picture);
  if (!old) followRetry(now);
  if (!covered && under === null) {
    followDetails(now);
    showCard(now);
  }
  showRetryNote(now);
  showSetShow(now);
  showPin(state.jarvis, pages.opened, now);
  followFling(now);
  showZoom();
  touchControl?.show();
  if (moreWord(newLook.covers(), targets()) !== moreTold.word) moreTold.again.abort();
  else if (controls.tells().places !== moreTold.places) tellNow();
  drawPointer(now);
  const seenBy = locked ? "locked" : picture?.mode === "guest" ? "guest" : "him";
  if (menuFor !== seenBy) {
    if (menuFor !== "") controls.forget();
    menuFor = seenBy;
  }
  controls.paint();
  caption.hidden = covered || words === null;
  document.body.classList.toggle("captioned", words !== null);
  if (canvasNow.card !== null && !byId("canvas").hidden && canvasNow.fittedCaptioned !== (words !== null)) fitCanvas(byId("cv-box"), words !== null);
  if (words !== null) {
    setText(byId("caption-who"), words.who === "you" ? "You said" : words.who === "them" ? "Heard" : "Jarvis");
    setText(byId("caption-text"), words.who === "him" ? words.text : `“${words.text}”`);
    caption.style.setProperty("--voice", words.colour);
  }
  if (locked) setText(byId("caption-text"), "");
  setText(byId("caption-say"), says ?? "");
  byId("caption-say").hidden = says === null;
  seeGlow(picture, connected);
  topTick();
}

/**
 * @param {boolean} on
 * @param {string} clock
 * @param {boolean} dim
 */
function showLockedLook(on, clock, dim) {
  const box = byId("lk-locked");
  box.hidden = !on;
  box.classList.toggle("lk-dim", on && dim);
  setText(byId("lk-locked-title"), on ? lockdownTitle : "");
  setText(byId("lk-locked-hint"), on ? lockdownHint : "");
  setText(byId("lk-locked-clock"), on ? clock : "");
}

/**
 * @param {WallPicture | null} picture
 * @param {import("./wall-modes.js").ModeLook} look
 * @param {number} now
 * @param {string} accent
 * @param {boolean} connected
 * @param {import("./wall-timer.js").BigTimerView | null} bigView
 */
function showOldWall(picture, look, now, accent, connected, bigView) {
  const pose = poseFor({ jarvis: state.jarvis, connected, mode: picture?.mode ?? null, phase: picture?.phase ?? "daytime" });
  showPose(pose === "speaking" && picture?.speaking === "string" ? "string" : pose);
  setText(label, poseLabels[pose]);
  poseBox.setAttribute("aria-label", `Jarvis: ${poseLabels[pose]}`);
  const wanted = pages.opened === null ? currentMiddle() : null;
  const lookUp = connected && isWallLookUp(state.jarvis?.lookUp) ? state.jarvis.lookUp : null;
  const lookUpOn = lookUpShown({ lookUp, opened: pages.opened !== null, resting: state.resting, morningOn: document.body.classList.contains("morning-on"), bedtime: picture?.phase === "bedtime" });
  document.body.classList.toggle("looking-up", lookUpOn);
  byId("lu").setAttribute("aria-hidden", String(!lookUpOn));
  if (lookUpOn && lookUp !== null) showLookUp(lookUp);
  leaving.on = showLeave(picture, now, lookUpOn);
  bigTimer.on = !leaving.on && bigTimerShown({ on: picture?.bigTimer === true, view: bigView, opened: pages.opened !== null, morningOn: document.body.classList.contains("morning-on"), bedtime: picture?.phase === "bedtime", lookingUp: lookUpOn });
  document.body.classList.toggle("big-timer", bigTimer.on);
  if (bigTimer.on || bigTimer.parts !== null) timerParts().box.setAttribute("aria-hidden", String(!bigTimer.on));
  if (bigTimer.on && bigView !== null) showBigTimer(bigView, needsLine(picture?.items ?? []));
  const chosen = bigTimer.on || leaving.on ? null : wanted;
  const music = isWallMusic(picture?.music) ? picture.music : null;
  const musicOn = musicShown({ music, playing: picture?.playing ?? null, opened: pages.opened !== null, middle: chosen !== null || bigTimer.on || leaving.on, resting: state.resting, morningOn: document.body.classList.contains("morning-on"), bedtime: picture?.phase === "bedtime", lookingUp: lookUpOn });
  document.body.classList.toggle("music-on", musicOn);
  musicBars.set(barsLive({ on: picture?.musicBars === true, musicOn, muted: state.jarvis?.muted ?? null, still: stillNow(stillMotion.matches, picture), hidden: document.hidden }));
  if (musicOn && music !== null && picture?.playing) showMusic(picture.playing, music, now - Date.parse(picture.at));
  showTeach(picture?.teach, teachShown({ teach: picture?.teach, opened: pages.opened !== null, resting: state.resting, bedtime: picture?.phase === "bedtime", busy: musicOn || lookUpOn || bigTimer.on || leaving.on || document.body.classList.contains("morning-on") || document.body.classList.contains("fitting") }));
  showBinsCard(picture?.bins, binsShown({ bins: picture?.bins, opened: pages.opened !== null, resting: state.resting, bedtime: picture?.phase === "bedtime", busy: musicOn || lookUpOn || bigTimer.on || leaving.on || document.body.classList.contains("morning-on") || document.body.classList.contains("fitting") }));
  showDeliveriesCard(picture, { opened: pages.opened !== null, resting: state.resting, busy: musicOn || lookUpOn || bigTimer.on || leaving.on || document.body.classList.contains("morning-on") || document.body.classList.contains("fitting") });
  drawCountdowns(byId("cdw"), picture?.countdowns, countdownsShown({ countdowns: picture?.countdowns, opened: pages.opened !== null, resting: state.resting, bedtime: picture?.phase === "bedtime", busy: musicOn || lookUpOn || bigTimer.on || leaving.on || document.body.classList.contains("morning-on") || document.body.classList.contains("fitting") }));
  drawTrainWatch(byId("twc"), picture?.trainWatch, trainWatchShown({ trainWatch: picture?.trainWatch, opened: pages.opened !== null, resting: state.resting, bedtime: picture?.phase === "bedtime", busy: musicOn || lookUpOn || bigTimer.on || leaving.on || document.body.classList.contains("morning-on") || document.body.classList.contains("fitting") }));
  showDisruption(picture, { opened: pages.opened !== null, resting: state.resting, morningOn: document.body.classList.contains("morning-on") });
  showFriends(picture, lookUpOn);
  showSpark(picture, now);
  const spot = jarvisSpot();
  const scale = picture?.phase === "bedtime" || state.resting ? bedtimeSpot.scale : bigTimer.on ? bigTimerSpot.scale : leaving.on ? leaveSpot.scale : 1;
  jarvisBox.style.transform = `translate(${spot.x - 120}px, ${spot.y - 120}px) scale(${scale})`;
  jarvisBox.classList.toggle("centred-off", chosen !== null || bigTimer.on || leaving.on || pages.opened !== null || picture?.phase !== "daytime" || state.resting);
  const quietPoses = ["waiting", "guest", "done", "sleepy", "muted"];
  sun.hidden = (picture?.playing ?? null) === null || !quietPoses.includes(pose);
  const counting = picture === null ? null : countdownOf(picture.timers, now);
  countdown.toggleAttribute("hidden", counting === null || picture?.phase === "bedtime" || bigTimer.on);
  if (counting !== null) countdownLeft.setAttribute("stroke-dashoffset", String(-(1 - counting.fraction) * circumference));
  if (picture !== null) {
    const looked = lookedPicture(picture, look, pages.privateNow);
    showMiddle(chosen, looked);
    const ring = isShapedWall(picture) ? ringOf(looked, pages.privateNow) : null;
    wand.orbitRing = ring === null ? null : { ...looked, items: ring.entries };
    wand.ringSet = ring === null ? null : ring.set;
    showOrbit(wand.orbitRing ?? looked, pages.opened !== null ? pages.opened.page.id : middleKey(chosen), accent);
    showRingTag(ring === null ? null : ring.set);
    showFireflies(looked);
    showArcs(picture);
    setText(byId("quiet-clock"), londonClock(new Date()));
    setText(byId("quiet-words"), bedtimeLine(picture));
  }
}

/**
 * @param {WallPicture | null} picture
 * @param {boolean} connected
 */
function seeGlow(picture, connected) {
  glow.see({ level: touching ? null : glowLevelOf(picture), speaking: state.jarvis?.activity === "speaking", page: pages.opened?.page.id ?? null, mode: picture?.mode ?? null, hidden: document.hidden, bedtime: picture?.phase === "bedtime", fitting: document.body.classList.contains("fitting"), still: stillNow(stillMotion.matches, picture), state: glowStateOf(glowStatesOf(picture), connected ? state.jarvis : null) });
}

/** @type {{ home: boolean, page: boolean, under: "up" | "coming" | "failed" | null }} */
const oldWall = { home: true, page: true, under: null };

/**
 * @param {number} now
 */
function restOldPage(now) {
  const open = pages.opened;
  pages.opened = null;
  showCard(now);
  pages.opened = open;
  card.hidden = true;
}

/**
 * @param {WallPicture | null} picture
 */
function restOldHome(picture) {
  caption.hidden = true;
  forgetMorningR9();
  showStandbyCity(picture, false);
  for (const name of ["morning-r9", "looking-up", "ln-on", "big-timer", "music-on", "friends-on", "g9-on", "twc-on"]) document.body.classList.remove(name);
  for (const id of ["bins-card", "dlv-card", "cdw", "twc", "dsr-card", "teach"]) byId(id).hidden = true;
  leaving.wanted = false;
  leaving.on = false;
  bigTimer.on = false;
  musicBars.set(false);
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showCommute(open, now) {
  const box = byId("commute");
  const got = open?.page.id === "commute" ? detailsShown(detail, "commute", Date.now()) : null;
  const page = isCommutePage(got) ? got : null;
  const on = open !== null && page !== null;
  stage.classList.toggle("cm-shown", on);
  box.hidden = !on;
  if (open === null || page === null) {
    if (box.dataset.shown !== undefined) {
      delete box.dataset.shown;
      byId("cm-rows").replaceChildren();
      byId("cm-bars").replaceChildren();
    }
    return false;
  }
  setText(byId("cm-by"), byLine(open.page.by) || "On the wall");
  byId("cm-left").style.transform = `scaleX(${pageLeftMs(open, now) / pageLengthMs(open)})`;
  const view = commuteShown(page);
  const key = JSON.stringify(view);
  if (box.dataset.shown === key) return true;
  box.dataset.shown = key;
  setText(byId("cm-month"), view.month);
  setText(byId("cm-late"), view.late);
  setText(byId("cm-late-of"), view.lateOf);
  setText(byId("cm-lost"), view.lost);
  setText(byId("cm-changes"), view.changes);
  setText(byId("cm-changes-of"), view.changesOf);
  byId("cm-change-stat").hidden = view.changes === "";
  setText(byId("cm-cancelled"), view.cancelled);
  setText(byId("cm-reliable"), view.reliable);
  byId("cm-rows").replaceChildren(
    ...(view.empty ? [line("cm-empty", "No journeys recorded this month yet. One is kept after each office morning's train checks.")] : []),
    ...view.rows.map((row) => {
      const one = made("div", `cm-row cm-${row.tone}`);
      const head = made("div", "cm-row-head");
      head.append(line("cm-day", row.day), line("cm-way", row.way), line("cm-trains", row.trains), line("cm-state", row.late));
      one.append(head);
      const extra = [row.change, row.lost].filter((part) => part !== "").join(" \u00b7 ");
      if (extra !== "") one.append(line("cm-extra", extra));
      return one;
    }),
    ...(view.more === "" ? [] : [line("cm-more", view.more)]),
  );
  byId("cm-bars").replaceChildren(
    ...view.bars.map((bar) => {
      const one = made("div", `cm-month-bar${bar.now ? " cm-month-now" : ""}`);
      const column = made("span", "cm-column");
      const fill = made("span", "cm-fill");
      fill.style.height = `${Math.max(bar.pct, bar.lost === "" ? 0 : 4)}%`;
      column.append(fill);
      one.append(line("cm-bar-lost", bar.lost), column, line("cm-bar-label", bar.label));
      return one;
    }),
  );
  setText(byId("cm-note"), view.note);
  return true;
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showPlaytime(open, now) {
  const box = byId("g9-pt");
  const got = open?.page.id === "playtime" ? detailsShown(detail, "playtime", Date.now()) : null;
  const page = isPlayTimePage(got) ? got : null;
  const drawer = open === null || page === null ? null : gamingDrawer();
  stage.classList.toggle("pt-shown", drawer !== null);
  box.hidden = drawer === null;
  if (open === null || page === null || drawer === null) {
    if (box.dataset.shown !== undefined) {
      delete box.dataset.shown;
      const loaded = preactPages.loaded("wall-gaming-view");
      if (isGamingDrawer(loaded)) loaded.forgetPlayTime(byId("g9-pt-body"));
    }
    return false;
  }
  byId("g9-pt-left").style.transform = `scaleX(${pageLeftMs(open, now) / pageLengthMs(open)})`;
  const view = playTimeR9View(page, byLine(open.page.by) || "On the wall");
  const key = JSON.stringify(view);
  if (box.dataset.shown !== key) {
    box.dataset.shown = key;
    drawer.drawPlayTime(byId("g9-pt-body"), view);
  }
  return true;
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showMission(open, now) {
  const box = byId("mission");
  const got = open?.page.id === "mission" ? detailsShown(detail, "mission", Date.now()) : null;
  const page = isMissionPage(got) ? got : null;
  const on = open !== null && page !== null;
  stage.classList.toggle("msn-shown", on);
  box.hidden = !on;
  if (open === null || page === null) {
    if (box.dataset.shown !== undefined) {
      delete box.dataset.shown;
      byId("msn-tiles").replaceChildren();
      byId("msn-needs").replaceChildren();
      byId("msn-cards").replaceChildren();
    }
    return false;
  }
  setText(byId("msn-by"), byLine(open.page.by) || "On the wall");
  byId("msn-left").style.transform = `scaleX(${pageLeftMs(open, now) / pageLengthMs(open)})`;
  const view = missionView(page);
  const key = JSON.stringify(view);
  if (box.dataset.shown === key) return true;
  box.dataset.shown = key;
  setText(byId("msn-window"), view.window);
  byId("msn-empty").hidden = view.empty === "";
  setText(byId("msn-empty-title"), view.empty);
  setText(byId("msn-empty-sub"), view.emptySub);
  byId("msn-needs-box").hidden = view.empty !== "" && view.needs.length === 0;
  byId("msn-needs-box").classList.toggle("msn-needs-low", view.empty !== "");
  byId("msn-tiles").replaceChildren(
    ...view.tiles.map((tile) => {
      const one = made("div", `msn-tile msn-${tile.tone}`);
      one.append(line("msn-tile-label", tile.label), line("msn-tile-value", tile.value), line("msn-tile-sub", tile.sub));
      return one;
    }),
  );
  byId("msn-needs").replaceChildren(
    ...view.needs.map((need) => {
      const one = made("div", `msn-need msn-${need.tone}`);
      one.append(line("msn-need-words", need.words));
      return one;
    }),
    ...(view.more === "" ? [] : [line("msn-more", view.more)]),
    ...(view.calm === "" ? [] : [line("msn-calm-line", view.calm)]),
  );
  byId("msn-cards").replaceChildren(
    ...[view.latest, view.night].flatMap((card, at) => {
      if (view.empty !== "") return [];
      const one = made("div", `msn-card msn-${card?.tone ?? "calm"}`);
      if (card === null) {
        one.append(line("msn-card-title", at === 0 ? "Lab try" : "Overnight"), line("msn-card-none", at === 0 ? "No lab try yet." : "No overnight build yet."));
        return [one];
      }
      const chips = made("div", "msn-chips");
      chips.append(
        ...card.chips.map((chip) => {
          const pill = made("span", `msn-chip msn-${chip.tone}`);
          pill.append(line("msn-chip-name", chip.name), line("msn-chip-value", chip.value));
          return pill;
        }),
      );
      one.append(line("msn-card-title", card.title), line("msn-card-line", card.line), chips);
      return [one];
    }),
  );
  setText(byId("msn-note"), view.note);
  return true;
}

/** @type {import("./wall-achievements.js").SparkState} */
let achievements = sparkStart();

/**
 * @param {WallPicture | null} picture
 * @param {number} now
 */
function showSpark(picture, now) {
  const box = byId("g9-sk");
  const drawer = gamingDrawer();
  const step = sparkStep(achievements, { blocked: sparksBlocked({ phase: picture?.phase ?? null, mode: picture?.mode ?? null, resting: state.resting }), held: drawer === null || pages.opened !== null || document.body.classList.contains("morning-on") }, now);
  achievements = step.state;
  if (step.started !== null && drawer !== null) {
    drawer.drawSpark(byId("g9-sk-body"), sparkR9View(step.started, { guestNow: picture?.mode === "guest" }));
    box.hidden = false;
    box.classList.remove("g9-go");
    void box.offsetWidth;
    box.classList.add("g9-go");
    burst();
  }
  if (achievements.showing === null && !box.hidden) {
    box.hidden = true;
    box.classList.remove("g9-go");
    const loaded = preactPages.loaded("wall-gaming-view");
    if (isGamingDrawer(loaded)) loaded.forgetSpark(byId("g9-sk-body"));
  }
}

/**
 * @returns {import("./wall-preact.js").GamingDrawer | null}
 */
function gamingDrawer() {
  const views = preactPages.viewsFor("wall-gaming-view");
  return isGamingDrawer(views) ? views : null;
}

/**
 * @param {import("./wall-preact.js").GamingDrawer | null} drawer
 * @param {import("./wall-gaming.js").WallFriends | null} friends
 * @param {WallPicture | null} picture
 */
function showGaming(drawer, friends, picture) {
  const layer = byId("g9");
  if (drawer === null || friends === null) {
    if (layer.dataset.shown !== undefined) {
      delete layer.dataset.shown;
      const loaded = preactPages.loaded("wall-gaming-view");
      if (isGamingDrawer(loaded)) loaded.forgetGaming(layer);
    }
    layer.hidden = true;
    return;
  }
  layer.hidden = false;
  const view = gamingView(friends, stillNow(stillMotion.matches, picture));
  const key = JSON.stringify(view);
  if (layer.dataset.shown === key) return;
  layer.dataset.shown = key;
  drawer.drawGaming(layer, view);
}

/**
 * @param {WallPicture | null} picture
 * @param {boolean} lookingUp
 */
function showFriends(picture, lookingUp) {
  const friends = isWallFriends(picture?.friends) ? picture.friends : null;
  const on = friendsShown({ friends, mode: picture?.mode ?? null, opened: pages.opened !== null, resting: state.resting, bedtime: picture?.phase === "bedtime", morningOn: document.body.classList.contains("morning-on"), lookingUp, bigTimer: bigTimer.on });
  const drawer = on ? gamingDrawer() : null;
  document.body.classList.toggle("friends-on", on);
  document.body.classList.toggle("g9-on", drawer !== null);
  showGaming(drawer, friends, picture);
}

/**
 * @param {import("./wall-lookup.js").WallLookUp} lookUp
 */
function showLookUp(lookUp) {
  const view = lookUpView(lookUp);
  const key = JSON.stringify(view);
  if (key === state.lookUpKey) return;
  state.lookUpKey = key;
  /** @param {string} tag @param {string} className @param {string} text */
  const worded = (tag, className, text) => {
    const one = made(tag, className);
    one.textContent = text;
    return one;
  };
  byId("lu-steps").replaceChildren(...view.steps.map((step) => worded("span", `lu-step lu-${step.lit}`, step.label)));
  const box = byId("lu-cards");
  const wanted = view.cards.map((card) => card.site);
  for (const one of [...box.children]) if (!wanted.includes(one.getAttribute("data-site") ?? "")) one.remove();
  view.cards.forEach((card, i) => {
    let one = /** @type {HTMLElement | undefined} */ ([...box.children].find((child) => child.getAttribute("data-site") === card.site));
    if (one === undefined) {
      one = made("section", "lu-card");
      one.setAttribute("data-site", card.site);
      one.append(made("span", "lu-scan"), worded("span", "lu-site", card.site), made("span", "lu-word"), made("span", "lu-mark"), made("span", "lu-line lu-l1"), made("span", "lu-line lu-l2"), made("span", "lu-line lu-l3"), made("span", "lu-beam"));
    }
    if (box.children[i] !== one) box.insertBefore(one, box.children[i] ?? null);
    const kind = `lu-card lu-${card.state.replace(" ", "-")}`;
    if (one.className !== kind) one.className = kind;
    one.setAttribute("aria-label", `${card.site}: ${card.word}`);
    setText(/** @type {HTMLElement} */ (one.querySelector(".lu-word")), card.word);
  });
}

/**
 * @param {Response} response
 * @returns {boolean}
 */
function refused(response) {
  if (response.status !== 401) return false;
  letGo();
  if (touchControl !== null) touchControl.refuse();
  else if (login.hidden) showLogin();
  return true;
}

/**
 * @param {AbortSignal} signal
 */
async function followPicture(signal) {
  while (!signal.aborted) {
    pictureWait.again = false;
    try {
      const response = await fetch("/api/wall", { cache: "no-store", signal: limited(signal, pictureLimitMs) });
      if (refused(response)) return;
      if (!response.ok) throw new Error(`the hub answered ${response.status}`);
      /** @type {WallPicture} */
      const sent = await response.json();
      if (!isPicture(sent)) throw new Error("the hub's reply wasn't a picture");
      const picture = calmPicture(sent, profileFor(sent, screenId));
      newLook.took(picture);
      showRobotSign(picture);
      keepLook(() => window.localStorage, picture);
      const look = modeLook(picture);
      const shownItems = lookedPicture(picture, look, pages.privateNow).items;
      const arrived = state.picture !== null && lookChanged(modeLook(state.picture), look) ? [] : arrivalsBetween(state.lastItems, shownItems);
      state.lastItems = shownItems;
      const lowBefore = isLowPower(state.picture);
      const profileBefore = JSON.stringify(profileNow());
      const backBefore = { sky: state.picture?.sky === true, bedtime: state.picture !== null && bedtimeLook(modeLook(state.picture)) };
      state.picture = picture;
      Object.assign(detail, guestUnseen(detail, picture.mode));
      if (guestDrops(canvasNow.card, picture.mode)) dropCanvasCard();
      if (backWakes(backBefore, { sky: picture.sky === true, bedtime: bedtimeLook(look) })) nightBack.wake.abort();
      if (isLowPower(picture) !== lowBefore) lowPowerChanged();
      if (JSON.stringify(profileNow()) !== profileBefore) fitStage();
      achievements = sparksArrived(achievements, isWallSparks(picture.sparks) ? picture.sparks : null);
      bigTimer.known = picture.bigTimer === true ? rememberTimers(bigTimer.known, picture) : [];
      bigTimer.offsets = picture.bigTimer === true ? offsetsAfter(bigTimer.offsets, picture, Date.now()) : [];
      state.pictureAt = Date.now();
      state.pictureFailures = 0;
      if (arrived.length > 0) {
        state.arrival = arrived[0];
        state.arrivalUntil = Date.now() + arrivalShownMs;
        burst();
      }
    } catch {
      if (signal.aborted) return;
      state.pictureFailures++;
    }
    begun();
    carriedOn(render);
    if (!pictureWait.again) await wakeablePause(pictureWait, state.pictureFailures > 0 ? retryMs * 2 : lockedDown(state.picture) !== lockedDown(state.jarvis) ? retryMs : pictureEveryMs, signal);
  }
}

/** @type {ReturnType<typeof setTimeout> | null} */
let rendersSoon = null;

function renderSoon() {
  if (rendersSoon !== null) return;
  rendersSoon = setTimeout(() => {
    rendersSoon = null;
    carriedOn(render);
  }, renderSoonMs);
}

/**
 * @param {JarvisView | null} was
 * @param {JarvisView} now
 * @returns {boolean}
 */
function jarvisSame(was, now) {
  return was !== null && was.activity === now.activity && was.running === now.running && was.muted === now.muted && was.said === now.said && was.heard?.text === now.heard?.text && JSON.stringify([was.lookUp, /** @type {any} */ (was).ringing ?? null, /** @type {any} */ (was).homeTab?.tab ?? null, /** @type {any} */ (was).yes?.say ?? null]) === JSON.stringify([now.lookUp, /** @type {any} */ (now).ringing ?? null, /** @type {any} */ (now).homeTab?.tab ?? null, /** @type {any} */ (now).yes?.say ?? null]);
}

function lookAgain() {
  pictureWait.again = true;
  pictureWait.wake.abort();
}

/**
 * @param {AbortSignal} signal
 */
async function followJarvis(signal) {
  while (!signal.aborted) {
    const again = new AbortController();
    const stop = () => again.abort();
    signal.addEventListener("abort", stop);
    try {
      moreTold.word = moreWord(newLook.covers(), targets());
      moreTold.urgent = controls.urgent();
      moreTold.lit = litQuery(controls.tells().lit);
      moreTold.places = controls.tells().places;
      moreTold.again = again;
      moreTold.at = Date.now();
      const response = await fetch(`/api/wall/jarvis?after=${state.seq}&private=${encodeURIComponent(pages.privateNow.join(","))}${moreQuery(moreTold.word)}${screenName === null ? "" : screenQuery(screenName, controls.tells(), document.hidden)}`, { cache: "no-store", signal: limited(again.signal, jarvisLimitMs) });
      if (refused(response)) return;
      if (!response.ok) throw new Error(`the hub answered ${response.status}`);
      /** @type {JarvisView} */
      const jarvis = await response.json();
      told.jarvis = jarvis;
      told.at = Date.now();
      wallSpeed?.heard(jarvis);
      showTold();
      const privateBefore = pages.privateNow.join(",");
      const before = jarvisSame(state.jarvis, jarvis) && lockedDown(jarvis) === lockedDown(state.picture) ? pages.opened : undefined;
      takePages(jarvis);
      const acted = controls.take(/** @type {{ controls?: unknown }} */ (jarvis).controls, refusedFrom(/** @type {{ pad?: unknown }} */ (jarvis).pad));
      if (lockedDown(jarvis) !== lockedDown(state.picture) || pages.privateNow.join(",") !== privateBefore) lookAgain();
      state.seq = jarvis.seq;
      state.jarvisFailures = 0;
      if (acted && before === pages.opened) renderSoon();
      else carriedOn(render);
      wallSpeed?.rendered();
      wallPicture?.heard(jarvis);
    } catch {
      if (signal.aborted) return;
      if (again.signal.aborted) continue;
      state.jarvisFailures++;
      state.seq = -1;
      pages.seen = { opens: null, backs: null };
      carriedOn(render);
      await pause(retryMs, signal);
    } finally {
      signal.removeEventListener("abort", stop);
    }
  }
}

const builtAgainMs = 30_000;
const lookFile = { missing: false, askedAt: -Infinity };

/** @returns {boolean} */
function lookNeverBuilt() {
  if (!preactPages.gaveUp(["wall-look-view"])) return false;
  const now = Date.now();
  if (now - lookFile.askedAt >= builtAgainMs) {
    lookFile.askedAt = now;
    fetch(`${preactFolder}wall-look-view.js`, { method: "HEAD", cache: "no-store" }).then(
      (response) => {
        const missing = response.status === 404;
        if (missing === lookFile.missing) return;
        lookFile.missing = missing;
        carriedOn(render);
      },
      () => undefined,
    );
  }
  return lookFile.missing;
}

const newLook = createWallLook({
  touching,
  search: window.location.search,
  views: () => preactPages.viewsFor("wall-look-view"),
  missing: lookNeverBuilt,
  held: () => controls.holding(),
  menu: () => controls.drawn(),
  failed: tellMissed,
  goes: (id, aside) => controls.goes(id, aside),
  mail: () => void newLook.show.go("inbox"),
  says: (id) => controls.asksHim(id),
  fetch: async (address) => {
    const response = await fetch(address, { cache: "no-store", signal: limited(state.running?.signal ?? new AbortController().signal, pictureLimitMs) });
    if (refused(response)) return { status: 401, body: null };
    return { status: response.status, body: await response.json().catch(() => null) };
  },
  post: (address, body) => void fetch(address, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => undefined),
  again: () => carriedOn(render),
  now: () => Date.now(),
});

/** @returns {import("./wall-speed.js").UpNow} */
function upNow() {
  const page = pages.opened?.page.asked ?? pages.opened?.page ?? null;
  if (!newLook.covers()) return { page: page?.id ?? "home", ready: true };
  return { page: newLook.show.now()?.page ?? null, ready: page === null || newLook.show.feed.page(page.id).page !== null };
}

/** @param {(ms: number) => void} seen */
function observeStalls(seen) {
  if (typeof PerformanceObserver === "undefined" || PerformanceObserver.supportedEntryTypes?.includes("longtask") !== true) return;
  new PerformanceObserver((list) => {
    for (const one of list.getEntries()) seen(one.duration);
  }).observe({ type: "longtask" });
}

const wallSpeed = touching
  ? null
  : createWallSpeed({
      now: () => performance.now(),
      frame: (run) => requestAnimationFrame(run),
      after: straightAfter,
      arrived: () => arrivedAt(/** @type {PerformanceResourceTiming[]} */ (performance.getEntriesByType("resource")), "/api/wall/jarvis?", performance.now()),
      fresh: () => performance.clearResourceTimings(),
      up: upNow,
      cost: () => newLook.show.stage?.cost() ?? 0,
      step: () => newLook.show.stage?.step() ?? 0,
      pads: () => padsSeen(navigator),
      secure: () => window.isSecureContext === true,
      size: () => ({ wide: window.innerWidth, tall: window.innerHeight }),
      send: (body) => void fetch(wallSpeedPath, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => undefined),
      note: (words) => {
        setText(byId("sp-note"), words);
        byId("sp-note").hidden = words === "";
      },
      screen: 1 + Math.floor(Math.random() * 9_999),
    }, watchStalls({ now: () => performance.now(), up: () => upNow().page, observe: observeStalls }));

const wallPicture = touching
  ? null
  : createWallPicture({
      now: () => performance.now(),
      later: (run, ms) => void setTimeout(run, ms),
      asleep: () => document.hidden,
      up: () => (newLook.covers() ? newLook.show.pictured() : null),
      settled: () => newLook.show.stage?.settled() ?? false,
      take: () => pictureOf(byId("look")),
      send: (query, body) => void fetch(`${wallPicturePath}${query}`, { method: "POST", ...(body instanceof Blob ? { body } : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }) }).catch(() => undefined),
    });

const topCanvas = /** @type {HTMLCanvasElement} */ (byId("wx-top"));
/** @type {CanvasRenderingContext2D | null} */
let topPen = null;
/** @type {Map<string, CanvasGradient>} */
const topShades = new Map();
const stillMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
/** @type {{ top: import("./wall-weather-top.js").WeatherTop | null, look: import("./wall-weather-top.js").Look, timer: ReturnType<typeof setTimeout> | null, frame: number, keepOut: import("./wall-weather-top.js").Box[], keptAt: number, still: string, layout: string, layoutAt: number }} */
const sky = { top: null, look: topLook(null, { still: false }), timer: null, frame: 0, keepOut: [], keptAt: -Infinity, still: "", layout: "", layoutAt: -Infinity };

/**
 * @returns {CanvasRenderingContext2D | null}
 */
function topPenNow() {
  if (topPen === null) topPen = topCanvas.getContext("2d");
  return topPen;
}

/**
 * @param {string} key
 * @param {() => CanvasGradient} make
 * @returns {CanvasGradient}
 */
function topShade(key, make) {
  const kept = topShades.get(key);
  if (kept !== undefined) return kept;
  const made = make();
  topShades.set(key, made);
  return made;
}

/**
 * @param {HTMLElement} one
 * @returns {boolean}
 */
function seenOnStage(one) {
  return shownBy(one, null, (node) => getComputedStyle(/** @type {Element} */ (/** @type {unknown} */ (node))));
}

/**
 * @param {HTMLElement} one
 * @returns {import("./wall-weather-top.js").Box}
 */
function stageBox(one) {
  let left = 0;
  let top = 0;
  /** @type {Element | null} */
  let at = one;
  while (at instanceof HTMLElement && at !== stage) {
    left += at.offsetLeft;
    top += at.offsetTop;
    at = at.offsetParent;
  }
  return { left, top, width: one.offsetWidth, height: one.offsetHeight };
}

/**
 * @returns {import("./wall-weather-top.js").Box[]}
 */
function keepOutNow() {
  const words = /** @type {HTMLElement[]} */ ([...stage.querySelectorAll(".top, #clock, #lu-steps, #lu-cards > *, #card, #middle, #music, .music-side, #fit-chip, #caption, .morning")]);
  return [...words.filter((one) => !one.hidden && one.offsetWidth > 0 && one.offsetHeight > 0 && seenOnStage(one)).map(stageBox), ...pages.boxes.map((one) => one.box)].filter((box) => box.top < strip.height);
}

/**
 * @param {number} at
 */
function drawTop(at) {
  const pen = topPenNow();
  if (pen === null) return;
  const settling = at - sky.layoutAt < layoutSettleMs;
  if (!settling && (at - sky.keptAt >= keepOutMs || sky.keptAt < sky.layoutAt + layoutSettleMs)) {
    sky.keepOut = keepOutNow();
    sky.keptAt = at;
  }
  const plan = topPlan(settledLook(sky.look, at, sky.layoutAt), at, sky.keepOut);
  pen.clearRect(0, 0, strip.width, strip.height);
  pen.globalAlpha = 1;
  if (plan.glow !== null) {
    const glow = plan.glow;
    pen.save();
    pen.translate(glow.x, glow.y);
    pen.scale(1, glow.squash);
    pen.globalAlpha = glow.alpha;
    pen.fillStyle = topShade(`glow ${glow.r}`, () => {
      const warm = pen.createRadialGradient(0, 0, 0, 0, 0, glow.r);
      warm.addColorStop(0, "rgba(255, 210, 120, 1)");
      warm.addColorStop(1, "rgba(255, 210, 120, 0)");
      return warm;
    });
    pen.fillRect(-glow.r, -glow.r, glow.r * 2, glow.r * 2);
    pen.restore();
    pen.lineWidth = 1;
    for (const ray of glow.rays) {
      const long = Math.round(Math.hypot(ray.x2 - ray.x1, ray.y2 - ray.y1));
      pen.save();
      pen.translate(ray.x1, ray.y1);
      pen.rotate(Math.atan2(ray.y2 - ray.y1, ray.x2 - ray.x1));
      pen.globalAlpha = ray.alpha;
      pen.strokeStyle = topShade(`ray ${long}`, () => {
        const fade = pen.createLinearGradient(0, 0, long, 0);
        fade.addColorStop(0, "rgba(255, 210, 120, 1)");
        fade.addColorStop(1, "rgba(255, 210, 120, 0)");
        return fade;
      });
      pen.beginPath();
      pen.moveTo(0, 0);
      pen.lineTo(long, 0);
      pen.stroke();
      pen.restore();
    }
  }
  pen.fillStyle = "#e4ecf5";
  for (const star of plan.stars) {
    pen.globalAlpha = star.alpha;
    pen.fillRect(star.x - star.r, star.y - star.r, star.r * 2, star.r * 2);
  }
  for (const streak of plan.streaks) {
    const long = Math.round(streak.dx);
    pen.save();
    pen.translate(streak.x, streak.y);
    pen.globalAlpha = streak.alpha;
    pen.fillStyle = topShade(`streak ${long}`, () => {
      const gust = pen.createLinearGradient(0, 0, long, 0);
      gust.addColorStop(0, "rgba(201, 212, 224, 0)");
      gust.addColorStop(0.5, "rgba(201, 212, 224, 1)");
      gust.addColorStop(1, "rgba(201, 212, 224, 0)");
      return gust;
    });
    pen.fillRect(0, 0, long, 1);
    pen.restore();
  }
  pen.strokeStyle = "#8fa8ff";
  pen.lineWidth = 1.5;
  pen.lineCap = "round";
  for (const drop of plan.drops) {
    pen.globalAlpha = drop.alpha;
    pen.beginPath();
    pen.moveTo(drop.x, drop.y);
    pen.lineTo(drop.x + drop.dx, drop.y + drop.dy);
    pen.stroke();
  }
  pen.fillStyle = "#e4ecf5";
  for (const flake of plan.flakes) {
    pen.globalAlpha = flake.alpha;
    pen.beginPath();
    pen.arc(flake.x, flake.y, flake.r, 0, Math.PI * 2);
    pen.fill();
  }
  pen.lineWidth = 1;
  for (const ring of plan.ripples) {
    pen.globalAlpha = ring.alpha;
    pen.beginPath();
    pen.ellipse(ring.x, ring.y, ring.rx, ring.ry, 0, 0, Math.PI * 2);
    pen.stroke();
  }
  pen.globalAlpha = 1;
}

function stopTop() {
  if (sky.timer !== null) clearTimeout(sky.timer);
  if (sky.frame !== 0) cancelAnimationFrame(sky.frame);
  sky.timer = null;
  sky.frame = 0;
}

/**
 * @param {number} at
 */
function topFrame(at) {
  sky.frame = 0;
  drawTop(at);
  sky.timer = setTimeout(() => {
    sky.timer = null;
    sky.frame = requestAnimationFrame(topFrame);
  }, Math.max(0, sky.look.everyMs - 17));
}

function topTick() {
  const showing = topShows({ hidden: document.hidden, resting: state.resting, fullPage: fullPages.some((name) => stage.classList.contains(name)) || document.body.classList.contains("ln-on"), paired: login.hidden === true }, topSwitch(state.picture) === "off" ? null : sky.top, sky.look);
  const layout = `${stage.className}|${document.body.className}|${card.hidden}|${pages.opened?.page.id ?? ""}`;
  if (layout !== sky.layout) {
    sky.layout = layout;
    sky.layoutAt = performance.now();
  }
  topCanvas.hidden = !showing;
  if (!showing) {
    stopTop();
    sky.still = "";
    return;
  }
  if (stillNow(stillMotion.matches, state.picture)) {
    stopTop();
    const key = JSON.stringify(sky.top);
    if (sky.still !== key) {
      sky.still = key;
      sky.keptAt = -Infinity;
      drawTop(700);
    }
    return;
  }
  if (sky.timer === null && sky.frame === 0) sky.frame = requestAnimationFrame(topFrame);
}

/**
 * @param {AbortSignal} signal
 */
async function followWeatherTop(signal) {
  while (!signal.aborted) {
    if (topSwitch(state.picture) === "off") {
      if (sky.top !== null) showTop(null);
      await pause(retryMs, signal);
      continue;
    }
    /** @type {import("./wall-weather-top.js").WeatherTop | null} */
    let top = null;
    try {
      const response = await fetch(topAddress, { cache: "no-store", signal: limited(signal, pictureLimitMs) });
      if (refused(response)) return;
      top = response.ok ? readWeatherTop(await response.json()) : null;
    } catch {
      if (signal.aborted) return;
    }
    showTop(top);
    await pause(topEvery(state.picture, topEveryMs), signal);
  }
}

export const skyAddress = "/api/wall/sky";
/** @type {{ page: import("./wall-sky.js").SkyPage | null, drawn: string, wake: AbortController }} */
const nightBack = { page: null, drawn: "", wake: new AbortController() };

/**
 * @param {import("./wall-modes.js").ModeLook} look
 * @returns {boolean}
 */
function bedtimeLook(look) {
  return look.on && look.mode === "bedtime";
}

/**
 * @param {import("./wall-modes.js").ModeLook} look
 */
function showSkyBack(look) {
  const canvas = /** @type {HTMLCanvasElement} */ (byId("ns-back"));
  const page = nightBack.page;
  const on = page !== null && backShown({ sky: state.picture?.sky === true, bedtime: bedtimeLook(look), opened: pages.opened !== null, hidden: document.hidden, resting: state.resting });
  if (canvas.hidden === on) canvas.hidden = !on;
  if (!on || page === null || nightBack.drawn === page.at) return;
  nightBack.drawn = page.at;
  paintCanvas(canvas, skyPlan(page, backDome), false);
}

/**
 * @param {number} ms
 * @param {AbortSignal} signal
 */
async function skyPause(ms, signal) {
  await wakeablePause(nightBack, ms, signal);
}

/**
 * @param {{ wake: AbortController }} waiting
 * @param {number} ms
 * @param {AbortSignal} signal
 */
async function wakeablePause(waiting, ms, signal) {
  const wake = new AbortController();
  waiting.wake = wake;
  const stop = () => wake.abort();
  signal.addEventListener("abort", stop, { once: true });
  await pause(ms, wake.signal);
  signal.removeEventListener("abort", stop);
}

/**
 * @param {AbortSignal} signal
 */
async function followSkyBack(signal) {
  while (!signal.aborted) {
    if (state.picture?.sky !== true || !bedtimeLook(modeLook(state.picture))) {
      nightBack.page = null;
      await skyPause(retryMs * 10, signal);
      continue;
    }
    try {
      const response = await fetch(skyAddress, { cache: "no-store", signal: limited(signal, pictureLimitMs) });
      if (refused(response)) return;
      const got = response.ok ? await response.json() : null;
      nightBack.page = isSkyPage(got) ? got : null;
    } catch {
      if (signal.aborted) return;
    }
    await skyPause(backEveryMs, signal);
  }
}

/**
 * @param {import("./wall-weather-top.js").WeatherTop | null} top
 */
function showTop(top) {
  sky.top = top;
  sky.look = topLook(sky.top, { still: stillNow(stillMotion.matches, state.picture) });
  sky.still = "";
  topTick();
}

function lowPowerChanged() {
  document.body.classList.toggle(lowPowerClass, isLowPower(state.picture));
  sky.look = topLook(sky.top, { still: stillNow(stillMotion.matches, state.picture) });
  sky.still = "";
  stopTop();
  topTick();
}

document.addEventListener("visibilitychange", topTick);
document.addEventListener("visibilitychange", () => {
  byId("devices-page").classList.toggle("dm-paused", document.hidden);
  byId("explorer-page").classList.toggle("es-paused", document.hidden);
});
document.addEventListener("visibilitychange", () => void castAwakeAgain());
byId("cv-box").addEventListener("load", () => {
  if (canvasNow.card !== null) fitCanvas(byId("cv-box"), document.body.classList.contains("captioned"));
}, true);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) glow.hush();
});
document.addEventListener("fullscreenchange", () => {
  if (document.fullscreenElement === null) void stopCast();
});
document.addEventListener("fullscreenchange", () => {
  if (document.fullscreenElement === null) castTalk.cancel();
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) castTalk.cancel();
});
window.addEventListener("blur", () => castTalk.cancel());
window.addEventListener("pointerdown", (event) => {
  if (event.isPrimary) castTalk.down({ x: event.clientX, y: event.clientY });
  else castTalk.cancel();
});
window.addEventListener("pointermove", (event) => castTalk.move({ x: event.clientX, y: event.clientY }));
window.addEventListener("pointerup", () => castTalk.up());
if (casting.asked) castPadTick();
passNunchuk({ came: (set) => set === "robot" && controls.say("Drive mode is on, so the Nunchuk works the robot. Turn drive mode off to use it here"), refused: (status) => controls.say(status === 401 || status === 403 ? "Log in to the hub app on this device, then the Nunchuk can work this" : "The hub isn't taking the Nunchuk just now") });
window.addEventListener("pointercancel", () => castTalk.cancel());
window.addEventListener("contextmenu", (event) => {
  if (document.body.classList.contains("wcast-talk")) event.preventDefault();
});
setText(byId("wcast-heading"), castHeading);
byId("wcast-steps").replaceChildren(...castSteps.map((step) => {
  const item = document.createElement("li");
  item.textContent = step;
  return item;
}));
byId("wcast-steps").append(castTalkStep);
byId("wcast-start").addEventListener("click", () => void (castTap.tapped = true));
byId("wcast-start").addEventListener("click", () => castTalk.wake());
byId("wcast-start").addEventListener("click", () => void beginCast());
stillMotion.addEventListener("change", () => {
  sky.look = topLook(sky.top, { still: stillNow(stillMotion.matches, state.picture) });
  sky.still = "";
  stopTop();
  topTick();
});

function start() {
  state.running?.abort();
  const running = new AbortController();
  state.running = running;
  pages.seen = { opens: null, backs: null };
  login.hidden = true;
  document.body.classList.remove("pairing");
  void followPicture(running.signal);
  void followJarvis(running.signal);
  void followWand(running.signal);
  void followWeatherTop(running.signal);
  if (!touching) void followVoice({ signal: running.signal, on: () => voiceOn(state.picture) && castVoiceReady({ asked: casting.asked, on: castOn(state.picture), tapped: castTap.tapped }), ask: (after, signal) => fetch(voiceNextAddress(after), { cache: "no-store", signal: limited(signal, voiceLimitMs) }), refused, pause, player: () => /** @type {HTMLAudioElement} */ (byId("jarvis-voice")) });
  void followSkyBack(running.signal);
  if (!touching) void followGlow({ signal: running.signal, on: () => glowLevelOf(state.picture) !== null && !document.hidden, ask: (address, signal) => fetch(address, { cache: "no-store", signal: limited(signal, glowLimitMs) }), refused, pause, take: glow.take });
}

function begun() {
  if (state.picture === null) newLook.suppose();
  document.body.classList.remove("starting");
}

function showTold() {
  const now = Date.now();
  const over = talkOver(told.jarvis, now - told.at, castTalk.shown(), now);
  state.jarvis = over ?? told.jarvis;
  state.jarvisAt = over === null ? told.at : now;
}

function letGo() {
  if ((state.picture === null && told.jarvis === null) || document.body.classList.contains("lg-on")) return;
  document.body.classList.add("lg-on");
  window.location.reload();
}

function showLogin() {
  state.running?.abort();
  const pairing = new AbortController();
  state.running = pairing;
  login.classList.toggle("lk-login", newLook.asked() !== "old");
  login.hidden = false;
  document.body.classList.add("pairing");
  if (!document.body.classList.contains("lg-on")) void pairScreen(pairing.signal);
}

const noHubYet = "Couldn't reach the hub. Trying again in a moment.";
const pairingNow = { until: -Infinity, trouble: "" };

function showPairing() {
  if (pairingNow.until === -Infinity) return;
  const seconds = Math.ceil((pairingNow.until - Date.now()) / 1000);
  if (seconds <= 0) setPairCode("");
  setText(pairMessage, pairingNow.trouble !== "" ? pairingNow.trouble : seconds <= 0 ? askingWords : pairingLine(seconds));
}

const askingWords = "Asking the hub for a code...";

/**
 * @param {string} code
 */
function setPairCode(code) {
  setText(pairCode, code);
  byId("login-how").hidden = code === "";
}

/**
 * @param {AbortSignal} signal
 */
async function pairScreen(signal) {
  while (!signal.aborted) {
    Object.assign(pairingNow, { until: -Infinity, trouble: "" });
    setPairCode("");
    setText(pairMessage, askingWords);
    /** @type {{ code: string, seconds: number } | null} */
    let started = null;
    try {
      const response = await fetch("/api/wall/pair", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}", cache: "no-store", signal: limited(signal, pictureLimitMs) });
      if (response.ok) started = await response.json();
      else {
        setText(pairMessage, pairRefusedLine(response.status));
        await pause(response.status === 429 ? pairRetryMs : response.status === 409 ? pairClosedRetryMs : retryMs * 3, signal);
        continue;
      }
    } catch {
      if (signal.aborted) return;
      setText(pairMessage, noHubYet);
      await pause(retryMs, signal);
      continue;
    }
    if (started === null) {
      await pause(retryMs, signal);
      continue;
    }
    setPairCode(spacedCode(started.code));
    pairingNow.until = Date.now() + started.seconds * 1000;
    showPairing();
    for (;;) {
      if (signal.aborted) return;
      try {
        const response = await fetch("/api/wall/pair", { cache: "no-store", signal: limited(signal, jarvisLimitMs) });
        pairingNow.trouble = response.ok ? "" : pairRefusedLine(response.status);
        if (!response.ok) throw new Error(`the hub answered ${response.status}`);
        /** @type {{ state: "waiting" | "paired" | "gone", seconds: number }} */
        const looked = await response.json();
        if (looked.state === "paired") {
          setPairCode("");
          setText(pairMessage, "");
          start();
          return;
        }
        if (looked.state === "gone") break;
        pairingNow.until = Date.now() + looked.seconds * 1000;
        showPairing();
      } catch {
        if (signal.aborted) return;
        if (pairingNow.trouble === "") pairingNow.trouble = noHubYet;
        showPairing();
        await pause(retryMs, signal);
      }
    }
  }
}

/** @type {{ corners: import("./wall-fit.js").Corners, before: import("./wall-fit.js").Corners, picked: number | null, dragging: number | null, buttonTimer: ReturnType<typeof setTimeout> | null }} */
const fitting = { corners: cornersNow(), before: cornersNow(), picked: null, dragging: null, buttonTimer: null };

/** @type {{ draft: import("./wall-surfaces.js").Surface[] | null, target: number, main: import("./wall-fit.js").Corners }} */
const surfacing = { draft: null, target: -1, main: fitting.corners };

/**
 * @param {WallPicture | null} picture
 */
function showCastShade(picture) {
  const shown = castShadeShown({ asked: casting.asked, on: castOn(picture), paired: login.hidden === true, full: document.fullscreenElement !== null });
  if (castShade.hidden === shown) castShade.hidden = !shown;
  const talks = talkOffered(location.search, picture) && talkSupported();
  if (castTalkStep.hidden === talks) castTalkStep.hidden = !talks;
  document.body.classList.toggle("wcast-talk", talks && document.fullscreenElement !== null);
}

/** @returns {import("./wall-cast.js").AwakeAsk | null} */
function awakeAsk() {
  return "wakeLock" in navigator ? /** @type {import("./wall-cast.js").AwakeAsk} */ (/** @type {unknown} */ (navigator.wakeLock)) : null;
}

async function beginCast() {
  const turn = /** @type {import("./wall-cast.js").TurnAsk | null} */ (/** @type {unknown} */ (screen.orientation ?? null));
  const { started, lock } = await startCast(document.documentElement, turn, casting.lock === null ? awakeAsk() : null);
  casting.started = started.full;
  if (lock !== null) casting.lock = lock;
  const note = castNote({ ...started, awake: started.awake || casting.lock !== null }, window.innerHeight > window.innerWidth);
  clearTimeout(casting.noteTimer);
  setText(castNoteLine, note);
  castNoteLine.hidden = note === "";
  casting.noteTimer = window.setTimeout(() => {
    castNoteLine.hidden = true;
  }, castNoteMs);
  showCastShade(state.picture);
}

async function touchAwake() {
  if (!document.hidden) await keepAwake(awakeAsk());
}

async function castAwakeAgain() {
  if (!casting.started || document.hidden || document.fullscreenElement === null) return;
  const before = casting.lock;
  casting.lock = await keepAwake(awakeAsk());
  if (before !== null) await before.release().catch(() => undefined);
}

async function stopCast() {
  casting.started = false;
  const lock = casting.lock;
  casting.lock = null;
  if (lock !== null) await lock.release().catch(() => undefined);
}

/**
 * @param {WallPicture | null} picture
 * @param {import("./wall-modes.js").ModeLook} look
 * @param {number} now
 * @param {string} clockNow
 */
function showExtraSurfaces(picture, look, now, clockNow) {
  if (picture === null || !surfacesOn(picture) || !usesCorners(profileNow())) return dropSurfaces();
  const list = surfacing.draft ?? savedSurfaces();
  const fittingNow = !setup.hidden;
  const looked = lookedPicture(picture, look, pages.privateNow);
  const views = list.map((surface) => (surfaceShown(surface.kind, { phase: picture.phase, resting: state.resting, fitting: fittingNow }) ? (surface.kind === "clock" ? clockView(clockNow, picture.day) : cardView(looked, now, pages.privateNow)) : null));
  showSurfaces(stage, list, views, fittingNow ? surfacing.target : -1);
}

function showBarNow() {
  if (surfacing.draft === null) return;
  showSurfaceBar(byId("setup-message"), surfacing.draft, surfacing.target, { pick: pickSurface, add: (kind) => {
    if (surfacing.draft === null) return;
    commitSurface();
    surfacing.draft = addSurface(surfacing.draft, kind, window.innerWidth, window.innerHeight);
    surfacing.main = clearMain(surfacing.main, surfacing.draft, window.innerWidth, window.innerHeight, width, height);
    if (surfacing.target < 0) fitting.corners = surfacing.main;
    showFit(surfacing.main);
    pickSurface(surfacing.draft.length - 1);
  }, remove: () => {
    if (surfacing.draft === null || surfacing.target < 0) return;
    surfacing.draft = removeSurface(surfacing.draft, surfacing.target);
    surfacing.target = -1;
    fitting.corners = surfacing.main;
    fitting.picked = null;
    placeHandles();
    showBarNow();
    render();
  } });
}

function commitSurface() {
  if (surfacing.target < 0) surfacing.main = fitting.corners;
  else if (surfacing.draft !== null) surfacing.draft = placeSurface(surfacing.draft, surfacing.target, fitting.corners);
}

/**
 * @param {number} target
 */
function pickSurface(target) {
  if (surfacing.draft === null) return;
  commitSurface();
  surfacing.target = target;
  fitting.corners = target < 0 ? surfacing.main : surfacing.draft[target]?.corners ?? surfacing.main;
  fitting.picked = null;
  setText(byId("setup-message"), "");
  placeHandles();
  showBarNow();
  render();
}

function placeHandles() {
  handles.forEach((handle, i) => {
    const [x, y] = fitting.corners[i];
    handle.style.left = `${x}px`;
    handle.style.top = `${y}px`;
    handle.classList.toggle("picked", fitting.picked === i);
  });
}

/**
 * @param {import("./wall-fit.js").Corners} corners
 */
function tryCorners(corners) {
  const message = byId("setup-message");
  fitting.corners = corners;
  placeHandles();
  if (surfacing.target >= 0 && surfacing.draft !== null) {
    surfacing.draft = placeSurface(surfacing.draft, surfacing.target, corners);
    render();
    setText(message, matrixFor(corners, surfaceWidth, surfaceHeight) !== null ? "" : "That shape folds over itself or is too small, so it isn't used: move a corner back.");
    return;
  }
  setText(message, showFit(corners) ? "" : "That shape folds over itself or is too small, so it isn't used: move a corner back.");
}

function openSetup() {
  if (touching) return;
  if (!usesCorners(profileNow())) return;
  fitting.corners = cornersNow();
  fitting.before = fitting.corners;
  fitting.picked = null;
  setup.hidden = false;
  byId("setup-remote").hidden = state.picture?.remote !== true;
  fitOpen.hidden = true;
  document.body.classList.add("fitting");
  setText(byId("setup-message"), "");
  placeHandles();
  surfacing.target = -1;
  surfacing.main = fitting.corners;
  surfacing.draft = surfacesOn(state.picture) ? savedSurfaces() : null;
  showBarNow();
}

function closeSetup() {
  setup.hidden = true;
  document.body.classList.remove("fitting");
  surfacing.draft = null;
  surfacing.target = -1;
  hideSurfaceBar();
  fitStage();
  render();
}

function offerSetup() {
  if (touching || !setup.hidden || !login.hidden) return;
  if (!usesCorners(profileNow())) return;
  if (document.body.classList.contains("wcast-talk")) return;
  fitOpen.hidden = false;
  if (fitting.buttonTimer !== null) clearTimeout(fitting.buttonTimer);
  fitting.buttonTimer = setTimeout(() => (fitOpen.hidden = true), fitButtonMs);
}

handles.forEach((handle, i) => {
  handle.addEventListener("pointerdown", (event) => {
    fitting.picked = i;
    fitting.dragging = i;
    handle.setPointerCapture(event.pointerId);
    placeHandles();
  });
  handle.addEventListener("pointermove", (event) => {
    if (fitting.dragging !== i) return;
    tryCorners(moveCorner(fitting.corners, i, [event.clientX, event.clientY], window.innerWidth, window.innerHeight));
  });
  const letGo = () => {
    if (fitting.dragging === i) fitting.dragging = null;
  };
  handle.addEventListener("pointerup", letGo);
  handle.addEventListener("pointercancel", letGo);
  handle.addEventListener("click", () => {
    fitting.picked = i;
    placeHandles();
  });
});

/** @type {Record<string, [number, number]>} */
const nudges = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

window.addEventListener("keydown", (event) => {
  if (touching || !login.hidden) return;
  if (setup.hidden) {
    if (mazeKey(event) || pointerKey(event)) return;
    if (event.key === "f" || event.key === "F") openSetup();
    else offerSetup();
    return;
  }
  if (event.key === "Enter" && state.picture?.remote === true) {
    const active = document.activeElement;
    if (active instanceof HTMLButtonElement && setup.contains(active) && !active.classList.contains("handle")) return;
    event.preventDefault();
    const next = nextCorner(fitting.picked);
    fitting.picked = next === "save" ? null : next;
    placeHandles();
    if (next === "save") byId("fit-save").focus();
    else if (active instanceof HTMLElement) active.blur();
    return;
  }
  if (event.key === "Escape") {
    showFit(fitting.before);
    closeSetup();
    return;
  }
  const step = nudges[event.key];
  if (step === undefined || fitting.picked === null) return;
  event.preventDefault();
  const by = cornerStep(event.repeat && state.picture?.remote === true, event.shiftKey);
  const [x, y] = fitting.corners[fitting.picked];
  tryCorners(moveCorner(fitting.corners, fitting.picked, [x + step[0] * by, y + step[1] * by], window.innerWidth, window.innerHeight));
});

window.addEventListener("keyup", mazeKey);
window.addEventListener("blur", mazeLetGo);
document.addEventListener("visibilitychange", () => moreTold.again.abort());
window.addEventListener("online", () => moreTold.again.abort());
window.addEventListener("pointermove", (event) => {
  if (byFitButton(event.clientX, event.clientY, window.innerWidth, window.innerHeight)) offerSetup();
});
fitOpen.addEventListener("click", openSetup);
byId("look").addEventListener("click", (event) => {
  if (touching || document.body.classList.contains("wcast-talk")) return;
  if (!(event.target instanceof Element) || event.target.closest("button") !== null) return;
  const corners = usesCorners(profileNow()) ? cornersNow() : letterbox(window.innerWidth, window.innerHeight, width, height);
  const at = stageAt(corners, [event.clientX, event.clientY], width, height);
  if (at === null) return;
  const { x, y } = new DOMMatrix(getComputedStyle(byId("look")).transform).inverse().transformPoint({ x: at[0], y: at[1] });
  controls.click({ x, y });
});
byId("fit-save").addEventListener("click", () => {
  commitSurface();
  if (matrixFor(surfacing.main, width, height) === null) return setText(byId("setup-message"), "The main wall's shape folds over itself or is too small, so nothing's saved: move its corners back.");
  if (surfacing.draft !== null && surfacing.draft.some((surface) => matrixFor(surface.corners, surfaceWidth, surfaceHeight) === null)) return setText(byId("setup-message"), "One of the extra surfaces folds over itself or is too small: pick it and move a corner back.");
  if (surfacing.draft !== null) keepSurfaces(surfacing.draft);
  const fit = writeFit(surfacing.main, window.innerWidth, window.innerHeight);
  try {
    window.localStorage.setItem(fitKey, fit);
    unsaved = null;
  } catch {
    unsaved = fit;
  }
  closeSetup();
});
byId("fit-reset").addEventListener("click", () => {
  fitting.picked = null;
  tryCorners(surfacing.target >= 0 ? freeSpot(surfacing.draft ?? [], surfacing.target, window.innerWidth, window.innerHeight) : letterbox(window.innerWidth, window.innerHeight, width, height));
});
byId("fit-cancel").addEventListener("click", () => {
  showFit(fitting.before);
  closeSetup();
});

window.addEventListener("resize", fitStage);
if (touching) {
  document.body.classList.add("tw-touch");
  void touchAwake();
  document.addEventListener("visibilitychange", () => void touchAwake());
  touchControl = startTouch({ back: byId("tw-back"), open: () => (pages.opened === null ? null : (pages.opened.page.asked ?? pages.opened.page).id), room: touchRoom, picture: () => state.picture, views: () => preactPages.viewsFor("wall-touch-view"), loaded: () => preactPages.loaded("wall-touch-view"), box: byId("tw-touch"), note: byId("tw-note"), felt: byId("tw-felt") });
}
watchZoom(stage);
const handsControl = touching
  ? null
  : startHands({
      layer: byId("hd-layer"),
      stage,
      items,
      card,
      picture: () => state.picture,
      views: () => preactPages.viewsFor("wall-hands-view"),
      loaded: () => preactPages.loaded("wall-hands-view"),
      still: () => stillNow(stillMotion.matches, state.picture),
      shown: () => !pointer.hidden,
      reached: () => pages.reached,
      boxes: () => targets(),
      opened: () => pages.opened?.page.id ?? null,
      room: touchRoom,
      privateNow: () => pages.privateNow,
      spin: () => (newLook.covers() ? { spin: newLook.turned().spin, busy: false } : { spin: wand.spin, busy: wand.spinning !== null }),
      zoom: () => (newLook.covers() ? newLook.turned().zoom : zoomFor(zoomed, pages.opened?.page.id ?? null)),
      openItem: (key) => {
        const item = state.picture?.items.find((one) => one.key === key);
        const next = item === undefined ? null : openHere(item, pages.privateNow, Date.now());
        if (next !== null) openedHere(next);
        render();
      },
      closePage: () => {
        pages.opened = null;
        render();
      },
      setSpin: (spin) => {
        if (newLook.spinTo(spin)) return;
        wand.spin = spin;
        if (state.picture !== null) showOrbit(wand.orbitRing ?? state.picture, wand.orbitAway, wand.orbitAccent);
        drawPointer(Date.now());
      },
      setZoom: (zoom) => {
        if (newLook.pinch(zoom === null ? null : zoom.zoom)) return;
        const open = pages.opened?.page.id ?? null;
        zoomed = zoom === null || open === null ? null : { page: open, zoom: zoom.zoom, x: zoom.x, y: zoom.y };
        showZoom();
      },
    });
if (server3dOn) {
  handsControl?.divert((signal, now) => {
    const map = pages.opened?.page.id === "server" ? detailsShown(detail, "server", now) : null;
    const views = isServerMap(map) ? preactPages.viewsFor("wall-server3d-view") : null;
    if (isServer3dDrawer(views) && isServerMap(map)) return views.drawServer3d(byId("s3-box"), map, signal, { now, still: () => stillNow(stillMotion.matches, state.picture), open: () => pages.opened?.page.id === "server" });
    const loaded = preactPages.loaded("wall-server3d-view");
    if (isServer3dDrawer(loaded)) loaded.forgetServer3d(byId("s3-box"));
    return false;
  });
}
buildRays();
const lookBefore = lastLook(() => window.localStorage);
newLook.took(/** @type {WallPicture} */ (/** @type {unknown} */ (lookBefore)));
fitStage();
carriedOn(render);
start();
if (lookBefore.look === undefined) setTimeout(begun, 4_000);
else begun();
setInterval(render, tickMs);
if (!touching) readAhead({ pages: Object.values(lookPages), later: (run, ms) => setTimeout(run, ms), may: () => newLook.covers() && !document.hidden && newLook.show.stage?.changing() !== true });

if (new URLSearchParams(window.location.search).get("debug") === "1") {
  fps.hidden = false;
  /** @type {number[]} */
  const frames = [];
  let shownAt = 0;
  /**
   * @param {number} at
   */
  const frame = (at) => {
    frames.push(at);
    while (frames.length > 0 && at - frames[0] > 2000) frames.shift();
    if (at - shownAt > 500) {
      shownAt = at;
      setText(fps, `${framesASecond(frames, at)} fps`);
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showExplorer(open, now) {
  const box = byId("explorer-page");
  const read = open?.page.id === "explorer" ? readExplorerPage(detailsShown(detail, "explorer", Date.now())) : null;
  const views = read === null ? null : preactPages.viewsFor("wall-explorer-view");
  const drawer = isSweepDrawer(views) ? views : null;
  const shown = open !== null && read !== null && drawer !== null;
  stage.classList.toggle("ex-shown", shown);
  box.hidden = !shown;
  if (open === null || read === null || drawer === null) return false;
  setText(byId("ex-by"), byLine(open.page.by) || "On the wall");
  byId("ex-left").style.transform = `scaleX(${pageLeftMs(open, now) / pageLengthMs(open)})`;
  box.classList.toggle("es-paused", document.hidden);
  const view = sweepView(read.page, { now: Date.now(), guestNow: state.picture?.mode === "guest", dropped: read.dropped, still: stillNow(stillMotion.matches, state.picture) });
  const key = JSON.stringify(view);
  if (box.dataset.shown === key) return true;
  box.dataset.shown = key;
  drawer.drawSweep(byId("ex-sweep"), view);
  return true;
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showHouse(open, now) {
  const box = byId("house-page");
  const read = open?.page.id === "house" ? readHouseMap(detailsShown(detail, "house", Date.now())) : null;
  const shown = open !== null && read !== null;
  stage.classList.toggle("hm-shown", shown);
  box.hidden = !shown;
  if (open === null || read === null) return false;
  setText(byId("hm-by"), byLine(open.page.by) || "On the wall");
  byId("hm-left").style.transform = `scaleX(${pageLeftMs(open, now) / pageLengthMs(open)})`;
  const views = preactPages.viewsFor("wall-house-view");
  const drawer = isHouseMapDrawer(views) ? views : null;
  const view = houseView(read.page, { guestNow: state.picture?.mode === "guest", dropped: read.dropped });
  if (drawer === null) return true;
  const key = JSON.stringify(view);
  if (box.dataset.shown === key) return true;
  box.dataset.shown = key;
  drawer.drawHouseMap(byId("hm-body"), view);
  return true;
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showRoom(open, now) {
  const box = byId("room-page");
  const read = open?.page.id === "room" ? readRoomWallPage(detailsShown(detail, "room", Date.now())) : null;
  const shown = open !== null && read !== null;
  stage.classList.toggle("rt-shown", shown);
  box.hidden = !shown;
  const loaded = preactPages.loaded("wall-room-view");
  if (open === null || read === null) {
    if (box.dataset.shown !== undefined && isRoomDrawer(loaded)) loaded.forgetRoomTwin(byId("rt-body"));
    delete box.dataset.shown;
    return false;
  }
  setText(byId("rt-by"), byLine(open.page.by) || "On the wall");
  byId("rt-left").style.transform = `scaleX(${pageLeftMs(open, now) / pageLengthMs(open)})`;
  const views = preactPages.viewsFor("wall-room-view");
  const drawer = isRoomDrawer(views) ? views : null;
  const view = roomWallView(read, { guestNow: state.picture?.mode === "guest" });
  if (drawer === null) return true;
  const key = JSON.stringify(view);
  if (box.dataset.shown === key) return true;
  box.dataset.shown = key;
  drawer.drawRoomTwin(byId("rt-body"), view);
  return true;
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showTramRadar(open, now) {
  const box = byId("tmr-page");
  const read = open?.page.id === "trams" ? readTramRadarPage(detailsShown(detail, "trams", Date.now())) : null;
  const shown = open !== null && read !== null;
  stage.classList.toggle("tmr-shown", shown);
  box.hidden = !shown;
  const loaded = preactPages.loaded("wall-tram-radar-view");
  if (open === null || read === null) {
    if (box.dataset.shown !== undefined && isTramRadarDrawer(loaded)) loaded.forgetTramRadar(byId("tmr-body"));
    delete box.dataset.shown;
    return false;
  }
  setText(byId("tmr-by"), byLine(open.page.by) || "On the wall");
  byId("tmr-left").style.transform = `scaleX(${pageLeftMs(open, now) / pageLengthMs(open)})`;
  const views = preactPages.viewsFor("wall-tram-radar-view");
  const drawer = isTramRadarDrawer(views) ? views : null;
  if (drawer === null) return true;
  const key = `${read.at} ${read.linesKey}`;
  if (box.dataset.shown === key) return true;
  box.dataset.shown = key;
  drawer.drawTramRadar(byId("tmr-body"), tramRadarView(read));
  return true;
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showTrainLines(open, now) {
  const box = byId("tln-page");
  const id = open?.page.id ?? null;
  const got = id === "traindiagram" || id === "trainmap" ? detailsShown(detail, id, Date.now()) : null;
  const diagram = id === "traindiagram" ? readDiagramPage(got) : null;
  const map = id === "trainmap" ? readTrainMapPage(got) : null;
  const shown = open !== null && (diagram !== null || map !== null);
  stage.classList.toggle("tln-shown", shown);
  box.hidden = !shown;
  const loaded = preactPages.loaded("wall-trainlines-view");
  if (open === null || !shown) {
    if (box.dataset.shown !== undefined && isTrainLinesDrawer(loaded)) loaded.forgetTrainLines(byId("tln-body"));
    delete box.dataset.shown;
    return false;
  }
  setText(byId("tln-by"), open.page.by === "words" ? "You said" : byLine(open.page.by) || "On the wall");
  setText(byId("tln-title"), map !== null ? mapTitle : diagramTitle);
  byId("tln-left").style.transform = `scaleX(${pageLeftMs(open, now) / pageLengthMs(open)})`;
  const views = preactPages.viewsFor("wall-trainlines-view");
  const drawer = isTrainLinesDrawer(views) ? views : null;
  const at = map?.at ?? diagram?.at ?? 0;
  if (drawer === null) return true;
  const time = Date.now();
  const key = `${id} ${at}${diagram === null ? "" : ` ${Math.floor(time / 60_000)}`}`;
  if (box.dataset.shown === key) return true;
  box.dataset.shown = key;
  box.setAttribute("aria-description", diagram !== null ? diagramNote : "");
  if (diagram !== null) drawer.drawTrainDiagram(byId("tln-body"), diagram, time);
  if (map !== null) drawer.drawTrainMap(byId("tln-body"), map);
  return true;
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showRailRadar(open, now) {
  const box = byId("rr-page");
  const read = open?.page.id === "railradar" ? readRadarPage(detailsShown(detail, "railradar", Date.now())) : null;
  const shown = open !== null && read !== null;
  stage.classList.toggle("rr-shown", shown);
  box.hidden = !shown;
  const loaded = preactPages.loaded("wall-railradar-view");
  if (open === null || read === null) {
    if (box.dataset.shown !== undefined && isRailRadarDrawer(loaded)) loaded.forgetRailRadar(byId("rr-body"));
    delete box.dataset.shown;
    return false;
  }
  setText(byId("rr-by"), byLine(open.page.by) || "On the wall");
  byId("rr-left").style.transform = `scaleX(${pageLeftMs(open, now) / pageLengthMs(open)})`;
  const views = preactPages.viewsFor("wall-railradar-view");
  const drawer = isRailRadarDrawer(views) ? views : null;
  if (drawer === null) return true;
  const key = `${read.at} ${read.state}`;
  if (box.dataset.shown === key) return true;
  box.dataset.shown = key;
  drawer.drawRailRadar(byId("rr-body"), read);
  return true;
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showGeo(open, now) {
  const box = byId("geo-page");
  const read = open?.page.id === "map" ? readGeoPage(detailsShown(detail, "map", Date.now())) : null;
  const shown = open !== null && read !== null;
  stage.classList.toggle("geo-shown", shown);
  box.hidden = !shown;
  const loaded = preactPages.loaded("wall-geo-view");
  if (open === null || read === null) {
    if (box.dataset.shown !== undefined && isGeoDrawer(loaded)) loaded.forgetGeo(byId("geo-body"));
    delete box.dataset.shown;
    return false;
  }
  const head = marksHead(read.marks ?? null);
  setText(byId("geo-by"), head?.by ?? (byLine(open.page.by) || "On the wall"));
  setText(byId("geo-title"), head?.title ?? "The map");
  byId("geo-left").style.transform = `scaleX(${pageLeftMs(open, now) / pageLengthMs(open)})`;
  const views = preactPages.viewsFor("wall-geo-view");
  const drawer = isGeoDrawer(views) ? views : null;
  const view = geoPageView(read);
  if (drawer === null) return true;
  const key = JSON.stringify(view);
  if (box.dataset.shown === key) return true;
  box.dataset.shown = key;
  drawer.drawGeo(byId("geo-body"), view);
  return true;
}

/**
 * @param {import("./wall-cards.js").Opened | null} open
 * @param {number} now
 * @returns {boolean}
 */
function showDevices(open, now) {
  const box = byId("devices-page");
  const read = open?.page.id === "devices" ? readDevicesPage(detailsShown(detail, "devices", Date.now())) : null;
  const views = read === null ? null : preactPages.viewsFor("wall-devices-view");
  const drawer = isDevicesMapDrawer(views) ? views : null;
  const shown = open !== null && read !== null && drawer !== null;
  stage.classList.toggle("dv-shown", shown);
  box.hidden = !shown;
  if (open === null || read === null || drawer === null) return false;
  setText(byId("dv-by"), byLine(open.page.by) || "On the wall");
  byId("dv-left").style.transform = `scaleX(${pageLeftMs(open, now) / pageLengthMs(open)})`;
  box.classList.toggle("dm-paused", document.hidden);
  const view = devicesMapView(read.page, { now: Date.now(), guestNow: state.picture?.mode === "guest", dropped: read.dropped, still: stillNow(stillMotion.matches, state.picture) });
  const key = JSON.stringify(view);
  if (box.dataset.shown === key) return true;
  box.dataset.shown = key;
  drawer.drawDevicesMap(byId("dv-map"), view);
  return true;
}
