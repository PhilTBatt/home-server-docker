// @ts-check
import { endAsks } from "./ask-ends.js";
import { dropEarly, takeEarly } from "./first-reads.js";
import { createThinkAloud, thinkPanel } from "./think-aloud.js";
import { createPhotoIn } from "./photo-in.js";
import { createTalkType } from "./talk-type.js";
import { lookAgainMs, onArrival, playWords, slotFor, voicePieces, voiceUrl } from "./talk-voice.js";
import { answerButtons, askedWords, readTapAnswers, tapBody, tapPollMs } from "./tap-answers.js";
import { askMicrophone, canHold, createHoldTalk, holdWords, listenTo, microphoneWords, readyWorklet } from "./talk-hold.js";
import { answerBody, refusedNote, statusWith } from "./talk-yes.js";
import { castCardNote, castFound, castFoundLine, castWays } from "./cast-card.js";
import { pairOpenLine, pairOpenSeconds, pairOpenTickMs, pairRefusedCount, readPairOpen } from "./pair-open.js";
import { busyCheckMs, forgetConfirmMs, isProjectorView, powerLine, projectorLine, projectorShows } from "./projector-card.js";
import { isTvsView, openedLine, openedWords, otherTvs, tvLine, tvThing, tvTitle, waitingWords } from "./tvs-card.js";
import { isMorningView, morningShows } from "./morning-card.js";
import { isNightlyView, nightlyShows } from "./nightly-tests.js";
import { calendarCard, isCalendarReply } from "./calendar-card.js";
import { isMailReply, mailCard, mailTabNote, mailTabWords, mailUnread } from "./mail-card.js";
import { isDealPageReply, worthCard, worthFirst, worthOrder } from "./deals-worth.js";
import { hereCard, isHereReply } from "./here-card.js";
import { createDayMapCard } from "./daymap-card.js";
import { createEmailPage } from "./email-page.js";
import { emailLinkIn, hiddenWords } from "./email-view.js";
import { countWords, latestWords, todayFirst, todayRows, todayWords } from "./today.js";
import { backupLook, backupUnread, drawBackupIcon } from "./backup-card.js";
import { explainCard } from "./explain-card.js";
import { lockdownCard, securityLine } from "./lockdown-card.js";
import { drawExpiring, drawGlance, nothingSeen, sayExpiring } from "./security-look.js";
import { createHome, inLeads, lifted } from "./app-home.js";
import { createLeads } from "./app-leads.js";
import { briefOf, createPlaces } from "./app-places.js";
import { createTops } from "./app-tops.js";
import { createTurns } from "./app-turn.js";
import { createHomeTiles } from "./home-tiles.js";
import { alertsNotRead, drawHealth } from "./health-card.js";
import { londonWhen } from "./london.js";
import { createRoom } from "./room-stack.js";
import { healthFace, newRing, ringPicture, servicesWords, worstFirst } from "./ring.js";
import { loadPhrases, showPhrases } from "./phrases-card.js";
import { loadRoutines, showRoutines } from "./routines-card.js";
import { loadCountdowns, showCountdowns } from "./countdowns-card.js";
import { loadLists, showListsSection } from "./lists-section.js";
import { loadPrintList, redrawPrintList, showPrintListCard } from "./printlist-card.js";
import { lightsBusy, loadLights, setLights, showLightsCard } from "./room-lights.js";
import { loadWake, showWakeCard } from "./room-wake.js";
import { loadScenes, showScenesCard } from "./room-scenes.js";
import { loadDoor, showDoorCard } from "./room-door.js";
import { loadPrinter, openPastPrint, printerEveryMs, showPrinterCard } from "./printer-card.js";
import { foundChoices, lastModelRef, loadModels, showModelsCard } from "./models-card.js";
import { libraryModelFor, loadModelLibrary, openLibraryModel, showModelLibraryCard } from "./modellib-card.js";
import { loadSensors, showSensorsCard } from "./room-sensors.js";
import { loadGuide, showGuideCard } from "./room-guide.js";
import { loadGadgets, showGadgetsCard, stopGadgets } from "./gadgets-card.js";
import { designOn, lookDesign, openDesign, remixChips, showDesignSheet } from "./design-sheet.js";
import { offerPieces, showPiecesSheet } from "./pieces-sheet.js";
import { offerRenders, showRendersSheet } from "./renders-sheet.js";
import { loadUpkeep, showUpkeepCard, upkeepEveryMs } from "./upkeep-card.js";
import { filamentEveryMs, loadFilament, showFilamentCard } from "./filament-card.js";
import { canSendToBrain, loadWorklog, openLoggedEntry, openLoggedPrint, showNewestLogged, showWorklogCard, worklogEveryMs } from "./worklog-card.js";
import { loadMake, makeEveryMs, showMakeCard } from "./make-card.js";
import { createNunchukSlot } from "./workshop-page.js";
import { pieceKinds } from "./making.js";
import { addToProject, hushMaking, loadMaking, showMakingCard } from "./making-card.js";
import { createOpenThing } from "./open-thing.js";
import { loadChanges, showChanges } from "./changes-card.js";
import { createRecentSheet } from "./recent-sheet.js";
import { loadCantDo, showCantDo } from "./cantdo-card.js";
import { loadPatches, showPatches } from "./patches-card.js";
import { createFindBox } from "./find-box.js";
import { loadInbox as loadPhoneInbox, showInbox, whenWords } from "./phone-inbox-card.js";
import { loadShared, showSharedCard } from "./shared-card.js";
import { loadAirMoves } from "./air-moves.js";
import { showNunchuk } from "./nunchuk-card.js";
import { showRobotSign } from "./robot-sign.js";
import { showTrackpad } from "./trackpad.js";
import { loadBins, showBins } from "./bins-card.js";
import { loadDeckbuilder, showDeckbuilder } from "./deckbuilder-card.js";
import { loadParts, showParts, stopScan } from "./parts-card.js";
import { showPartsBox } from "./parts-box.js";
import { canvasMode, loadCanvasCards, showCanvasCard } from "./canvas-phone.js";
import { claudePagesMode, loadClaudePages, showClaudePages } from "./claude-pages-phone.js";
import { loadBoardNames, showBoardCard } from "./board-card.js";
import { deliveriesEveryMs, loadDeliveries, showDeliveries } from "./deliveries-card.js";
import { showTrainExplorer } from "./train-explorer-card.js";
import { showJourneysDiagram, showTrainJourneys } from "./train-journeys-card.js";
import { createHomeTrain } from "./home-train.js";
import { offerMyTrain, showTrainMap, shutTrainMap } from "./train-map-sheet.js";
import { showTrainShare } from "./train-share-card.js";
import { loadLeavePlan, showLeavePlan } from "./leave-plan-card.js";
import { trainCardShown } from "./office-day.js";
import { reminderGroups, reminderTime } from "./reminder-tags.js";
import { isLeaveView, leaveLine, onMyWayShown, onMyWayStep, wantsOnMyWay } from "./leave-card.js";
import { leaveWithTram, tramLine } from "./tram-line.js";
import { readyWords } from "./ready-words.js";
import { shortcutIn } from "./shortcuts.js";
import { isPlayTimePage, playTimeShown } from "./wall-playtime.js";
import { commuteShown, isCommutePage } from "./wall-commute.js";
import { readWrappedPage, wrappedShown } from "./wall-wrapped.js";
import { afterLogOut, loggedOutText, othersCount, seenWords, sessionsFrom, sessionWords, switchesOff } from "./devices-card.js";
import { createUndoLine } from "./undo-line.js";
import { showImageUpdates, updatesLine } from "./updates-card.js";
import { showPrivacy } from "./privacy-card.js";
import { readDevicesPage } from "./wall-devices.js";
import { createHouseCard } from "./house-card.js";
import { kindChoices, mostNameLength, nameBody, houseLine } from "./home-devices.js";
import { deviceDetail, devicesAppView } from "./home-devices-app.js";
import { lookedWords, readExplorerPage, serviceLine, useWords } from "./wall-explorer.js";
import { createProjectsTab } from "./projects-tab.js";
import { createLibraryCard } from "./library-card.js";
import { wireLogSomething } from "./notebook-tab.js";
import { featuresRetry, openGaveUp, openRetry, openRetrying } from "./open-retry.js";
import { loginGoneText, watchLogin } from "./login-watch.js";
import { asideWords, clearLoad, sayLoad, sayWrong } from "./load-line.js";
import { createHunt, huntKindName } from "./deals-hunt.js";
import { createIdeas } from "./deals-ideas.js";
import { bestDeals, byPartType, checkedWords, formatMoney, listingAddress, listingsFirst, listingView, partTypeName, searchesTitle, sellerFacts, typesFound, unreadList } from "./deals-list.js";
import { drawPictures } from "./app-picture.js";
import { createLevels } from "./levels.js";
import { letSheetsMove, rollTo } from "./motion.js";
import { createFormKey, saveKeyHeader } from "./save-key.js";
import { createSeeAll } from "./see-all.js";
import { dropSecondTaps } from "./second-tap.js";
import { keepAnswersInSight } from "./answer-in-sight.js";
import { createSheets } from "./sheets.js";
import { createSpotifySheet, takeAnswer } from "./spotify-sheet.js";
import { changeLine, laterTrains, topSaysIt, trainStateText, withBuses } from "./train-rows.js";
import { cardOn, cardRules, guestCardsOn, pageOf, tabIds, tiles } from "./sections.js";
import { forgetTile, onTileRead, tileFailed, tileRead, tileSeen } from "./tile-reads.js";
import { askingAgain, offerAgain, readAgain } from "./try-again.js";
import { createOpens, sendEveryMs } from "./app-opens.js";
import { askMostMs, backOnline, cardWaitMs, copyOpenMs, createKept, fromCopy, keptFeatures, keptNote, openWaitMs, startWorker, within } from "./kept.js";
import { createSpeedCard } from "./speed-card.js";
import { createUses } from "./uses-card.js";
import { createBenchDoor, isBusy } from "./benchcam-door.js";
import { aimFrom, centreFrom, createBackoff, createSeq, createThrottle, createWandGestures, dialAngle, dialTurns, isReading, movesPerSecond, pagesFrom, pointingHeader, pointingText, roundPoint, screenAxes, smoothPoint, starLabel, starRequest, starredRows, starsFrom, starsPath, stateEveryMs, takenFrom, toSend, wandStateFrom } from "./wand.js";
import { countsWords } from "./wall-library.js";
import { dropWifi } from "./wifi-kept.js";
/**
 * @typedef {object} Download
 * @property {string} name
 * @property {number} percent
 * @property {number} speedKBps
 * @property {number | null} etaSeconds
 * @property {string} state
 */

/**
 * @typedef {object} LibraryCounts
 * @property {number} movies
 * @property {number} series
 * @property {number} episodes
 */

/**
 * @typedef {object} Reconnect
 * @property {string} time
 * @property {string} message
 */

/**
 * @typedef {object} WifiReconnects
 * @property {number} total
 * @property {Reconnect[]} recent
 */


/**
 * @typedef {object} ServerStatus
 * @property {number} uptimeSeconds
 * @property {number} memoryTotalMB
 * @property {number} memoryAvailableMB
 * @property {number} diskTotalGB
 * @property {number} diskAvailableGB
 */

/**
 * @typedef {object} Problem
 * @property {string} code
 * @property {string} message
 */

/**
 * @typedef {object} Alerts
 * @property {boolean} ok
 * @property {Problem[]} problems
 */

/**
 * @typedef {object} DoctorCheck
 * @property {string} name
 * @property {"ok" | "warn" | "problem" | "off"} state
 * @property {string} detail
 * @property {string | null} next
 */

/**
 * @typedef {object} DoctorReport
 * @property {"ok" | "warn" | "problem"} state
 * @property {string} summary
 * @property {string} checkedAt
 * @property {DoctorCheck[]} checks
 */

/**
 * @typedef {object} Features
 * @property {boolean} alerts
 * @property {boolean} [phrases]
 * @property {boolean} [routines]
 * @property {boolean} [imageUpdates]
 * @property {boolean} heartbeat
 * @property {boolean} dailySummary
 * @property {boolean} memoryInbox
 * @property {boolean} memoryUpload
 * @property {boolean} deals
 * @property {boolean} findPhone
 * @property {boolean} trains
 * @property {boolean} trainAlerts
 * @property {boolean} expiryAlerts
 * @property {boolean} watchers
 * @property {boolean} catchUp
 * @property {boolean} modes
 * @property {boolean} [reminders]
 * @property {boolean} [chores]
 * @property {boolean} [explain]
 * @property {boolean} [sessions]
 * @property {boolean} [spotify]
 * @property {boolean} [talk]
 * @property {boolean} [wall]
 * @property {boolean} [projector]
 * @property {boolean} [events]
 * @property {boolean} [morning]
 * @property {boolean} [loginSessions]
 * @property {boolean} [deckbuilder]
 * @property {boolean} [parts]
 * @property {boolean} [tvs]
 * @property {boolean} [tvsOnly]
 * @property {boolean} [canvas]
 * @property {boolean} [canvasPages]
 * @property {boolean} [deliveries]
 * @property {boolean} [countdowns]
 * @property {boolean} [phoneInbox]
 * @property {boolean} [shared]
 * @property {boolean} [lists]
 * @property {boolean} [pageReview]
 * @property {boolean} [settings]
 * @property {boolean} [settingsGeneral]
 * @property {boolean} [trackpad]
 * @property {boolean} [driveMode]
 * @property {boolean} [jarvisDrives]
 * @property {boolean} [trainExplorer]
 * @property {boolean} [trainJourneys]
 * @property {boolean} [trainDiagram]
 * @property {boolean} [trainShare]
 * @property {boolean} [trainMap]
 * @property {boolean} [leavePlan]
 * @property {boolean} [devices]
 * @property {boolean} [explorer]
 * @property {boolean} [houseMap]
 * @property {boolean} [roomTwin]
 * @property {boolean} [playTime]
 * @property {boolean} [commute]
 * @property {boolean} [privacy]
 * @property {boolean} [projects]
 * @property {boolean} [calendar]
 * @property {boolean} [mail]
 * @property {boolean} [emailReader]
 * @property {boolean} [library]
 * @property {boolean} [libraryPlay]
 * @property {boolean} [libraryPhone]
 * @property {boolean} [libraryYoutube]
 * @property {boolean} [libraryWall]
 * @property {boolean} [bins]
 * @property {boolean} [dealsPage]
 * @property {boolean} [forecastHere]
 * @property {boolean} [dayMap]
 * @property {boolean} [wrapped]
 * @property {boolean} [labNotebook]
 * @property {boolean} [models]
 * @property {boolean} [modelDesign]
 * @property {boolean} [wand]
 * @property {boolean} [touch]
 * @property {boolean} [hands]
 * @property {boolean} [benchCamera]
 * @property {boolean} [cast]
 * @property {boolean} [pairWindow]
 * @property {boolean} [stationBoards]
 * @property {boolean} [trial]
 */

/**
 * @typedef {object} TalkView
 * @property {string} id
 * @property {"waiting" | "taken" | "heard" | "asking" | "answered" | "failed"} state
 * @property {string | null} heard
 * @property {string | null} text
 * @property {string | null} question
 * @property {number} asks
 * @property {boolean} voiceComing
 * @property {boolean} voice
 * @property {number} [voices]
 * @property {{ lesson: number, step: number }} [opens]
 */

/**
 * @typedef {object} TrainLeg
 * @property {boolean} [bus]
 * @property {string} leaves
 * @property {string} expected
 * @property {string | null} platform
 * @property {boolean} cancelled
 */

/**
 * @typedef {object} ReminderItem
 * @property {string} text
 * @property {string | null} at
 * @property {string | null} snoozedTo
 * @property {string} [kind]
 */

/**
 * @typedef {object} PlayingNow
 * @property {boolean} playing
 * @property {unknown} [progressMs]
 * @property {{ name: string, by: string[] } | null} item
 * @property {{ name: string } | null} device
 */

/**
 * @typedef {object} ModeNow
 * @property {string} mode
 * @property {string} since
 * @property {string | null} until
 * @property {string} by
 * @property {number} held
 * @property {boolean} spotify
 */

/**
 * @typedef {object} ExpiryItem
 * @property {string} name
 * @property {string} date
 * @property {string | null} note
 * @property {number} daysLeft
 * @property {boolean} overdue
 */

/**
 * @typedef {object} ExpiryList
 * @property {boolean} [guest]
 * @property {string} today
 * @property {ExpiryItem[]} items
 */

/**
 * @typedef {object} Watcher
 * @property {string} id
 * @property {string} what
 * @property {string} expiresAt
 * @property {{ at: string, ok: boolean } | null} lastCheck
 * @property {boolean} waitingToSend
 */

/**
 * @typedef {object} WatcherList
 * @property {number} most
 * @property {Watcher[]} watchers
 */

/**
 * @typedef {object} CatchUpCommit
 * @property {string} at
 * @property {string} message
 */

/**
 * @typedef {object} CatchUpRepo
 * @property {string} repo
 * @property {number} [count]
 * @property {boolean} [more]
 * @property {{ day: string, commits: CatchUpCommit[] }[]} [days]
 * @property {string} [failed]
 */

/**
 * @typedef {object} CatchUpReport
 * @property {string} summary
 * @property {CatchUpRepo[]} repos
 */

/**
 * @typedef {object} InboxCount
 * @property {number} waiting
 */

/**
 * @typedef {object} SavedNote
 * @property {string} saved
 * @property {number} [waiting]
 */

/**
 * @typedef {object} DealSearch
 * @property {string} id
 * @property {string} name
 * @property {string | null} group
 * @property {string | null} [kind]
 * @property {string | null} [why]
 * @property {boolean} on
 * @property {number | null} matches
 * @property {string | null} lastChecked
 * @property {string | null} problem
 * @property {boolean} snoozed
 * @property {string | null} snoozedUntil
 * @property {Record<string, number> | null} hidden
 * @property {{ fitted: number, unknown: number, unread: number } | null} [options]
 * @property {string[]} [notes]
 * @property {string} [source]
 * @property {number} [callsToday]
 * @property {DealHealth[]} [health]
 */

/**
 * @typedef {object} DealHealth
 * @property {"incomplete" | "mostlyHidden" | "nothingFound" | "noMatch"} kind
 * @property {string} text
 */

/**
 * @typedef {object} DealCut
 * @property {string} filter
 * @property {number} total
 * @property {{ name: string, count: number }[]} by
 */

/**
 * @typedef {object} DealCuts
 * @property {number} asWatched
 * @property {DealCut[]} without
 * @property {{ total: number, categoryId: string | null, categories: { id: string, name: string, count: number }[] }} wordsAlone
 * @property {{ at: string, total: number, read: number, complete: boolean } | null} [lastCheck]
 */

/**
 * @typedef {object} DealExplainedItem
 * @property {string} title
 * @property {number} total
 * @property {string | null} [condition]
 * @property {string | null} [country]
 * @property {string} url
 * @property {boolean | null} inStock
 * @property {string | null} [note]
 */

/**
 * @typedef {object} DealExplainReason
 * @property {"eBay" | "watcher"} by
 * @property {string} text
 */

/**
 * @typedef {object} DealExplainedSearch
 * @property {string} name
 * @property {boolean} on
 * @property {boolean} snoozed
 * @property {string | null} [option]
 * @property {string} says
 * @property {string} [alert]
 * @property {DealExplainReason[]} reasons
 */

/**
 * @typedef {object} DealExplained
 * @property {DealExplainedItem} item
 * @property {DealExplainedSearch[]} searches
 * @property {string} about
 */

/**
 * @typedef {object} DealHidden
 * @property {Record<string, number>} hidden
 * @property {Record<string, string[]>} examples
 */

/**
 * @typedef {object} DealStatus
 * @property {string | null} lastRun
 * @property {number} callsToday
 * @property {number} callsPerDay
 * @property {number} alertsToday
 * @property {number} alertsPerDay
 * @property {string | null} note
 * @property {Problem[]} problems
 * @property {{ from: string, to: string, allow: string, now: boolean } | null} [quiet]
 * @property {{ at: string, sentToday: boolean, skippedToday: boolean } | null} [digest]
 * @property {string[]} [leftOut]
 */

/**
 * @typedef {object} DealCheck
 * @property {number} checked
 * @property {number} alerts
 * @property {number} failed
 * @property {boolean} unsent
 */

/**
 * @typedef {object} ApiError
 * @property {string} [error]
 * @property {string} [message]
 */

/** @type {Record<string, string>} */
const featureLabels = { alerts: "alerts", heartbeat: "heartbeat", dailySummary: "daily summary", memoryInbox: "brain inbox", memoryUpload: "note uploads", deals: "deal watcher", findPhone: "find my phone", trains: "train times", trainAlerts: "train alerts", expiryAlerts: "expiry alerts", watchers: "watchers", catchUp: "catch-up", modes: "modes", spotify: "Spotify", talk: "talk to Jarvis", wall: "the wall", projector: "the projector", events: "the events feed", morning: "the morning", loginSessions: "a login per device", switches: "switch flipping" };

/**
 * @param {string} id
 * @returns {HTMLElement}
 */
function byId(id) {
  const element = document.getElementById(id);
  if (!element) {
    throw new Error(`No element with id "${id}"`);
  }
  return element;
}

endAsks(globalThis);
watchLogin(globalThis, loginGone);
const message = byId("message");
const loginForm = byId("login-form");
const tokenInput = /** @type {HTMLInputElement} */ (byId("token"));
const dashboard = byId("dashboard");
const logoutButton = byId("logout");
const logoutStatus = byId("logout-status");
const downloadsList = byId("downloads");
const libraryText = byId("library");
const downloadsFirst = 6;
const wifiText = byId("wifi");
const serverText = byId("server");
const backupText = byId("backup");
const alertsList = byId("alerts");
const healthParts = { mark: byId("doctor-mark"), title: byId("doctor-summary"), line: byId("doctor-line"), faults: byId("doctor-checks"), alerts: alertsList };
const explainer = explainCard({ card: byId("explain-card"), text: byId("explain-text"), when: byId("explain-when"), ask: /** @type {HTMLButtonElement} */ (byId("explain-ask")) });
byId("explain-ask").addEventListener("click", () => void explainer.ask());
const lockdown = lockdownCard({ card: byId("lockdown-card"), text: byId("lockdown-text"), lock: /** @type {HTMLButtonElement} */ (byId("lockdown-lock")), ask: byId("lockdown-ask"), askText: byId("lockdown-ask-text"), undo: /** @type {HTMLButtonElement} */ (byId("lockdown-undo")), sure: byId("lockdown-sure"), pin: /** @type {HTMLInputElement} */ (byId("lockdown-pin")), yes: /** @type {HTMLButtonElement} */ (byId("lockdown-yes")), keep: /** @type {HTMLButtonElement} */ (byId("lockdown-keep")), pinForm: byId("lockdown-pin-form"), oldBox: byId("lockdown-old"), oldPin: /** @type {HTMLInputElement} */ (byId("lockdown-old-pin")), newPin: /** @type {HTMLInputElement} */ (byId("lockdown-new-pin")), savePin: /** @type {HTMLButtonElement} */ (byId("lockdown-save-pin")), fold: /** @type {HTMLDetailsElement} */ (byId("lockdown-fold")), heading: byId("lockdown-heading"), state: byId("lockdown-state"), pinFold: /** @type {HTMLDetailsElement} */ (byId("lockdown-pin-fold")), pinName: byId("lockdown-pin-name") }, {
  seen: (locked) => {
    securitySeen.locked = locked;
    kept.lockSeen(locked);
    showSecurity();
  },
  looked: (view) => {
    if (typeof view === "object") placeLockdown(view.locked);
    glanceSeen.lock = view;
    drawGlance(securityGlance, glanceSeen);
  },
  showing: () => levels.now().page === "security",
});
for (const fold of ["lockdown-fold", "lockdown-pin-fold"]) byId(fold).addEventListener("toggle", () => lockdown.shut());
byId("lockdown-lock").addEventListener("click", () => void lockdown.askLock());
byId("lockdown-lock-yes").addEventListener("click", () => void lockdown.lock());
byId("lockdown-lock-cancel").addEventListener("click", () => lockdown.cancelLock());
byId("lockdown-undo").addEventListener("click", () => lockdown.askUndo());
byId("lockdown-keep").addEventListener("click", () => lockdown.keep());
byId("lockdown-yes").addEventListener("click", () => void lockdown.undo());
byId("lockdown-pin-form").addEventListener("submit", (event) => {
  event.preventDefault();
  void lockdown.savePin();
});
const securityGlance = byId("security-glance");
const glanceSeen = nothingSeen();

/** @param {boolean} locked */
function placeLockdown(locked) {
  const card = byId("lockdown-card");
  if (locked && card.nextElementSibling !== securityGlance) securityGlance.before(card);
  if (!locked && card.nextElementSibling !== null) byId("page-security").append(card);
}
const switchesText = byId("switches");
const switchesLink = byId("switches-link");
const settingsLink = byId("settings-link");
const pageReviewLink = byId("page-review-link");
const pairSection = byId("pair-screen");
const devicesSection = byId("devices");
const devicesList = byId("devices-list");
const devicesOthers = /** @type {HTMLButtonElement} */ (byId("devices-others"));
const devicesStatus = byId("devices-status");
const homeDevicesCard = byId("home-devices");
const namingDevice = () => levels.now().page === "house" && homeDevicesCard.querySelector("form") !== null;
const homeDevicesSummary = byId("home-devices-summary");
const homeDevicesStatus = byId("home-devices-status");
const homeExplorerCard = byId("home-explorer");
const homeExplorerSummary = byId("home-explorer-summary");
const homeExplorerList = byId("home-explorer-list");
const homeExplorerLooks = byId("home-explorer-looks");
const homeExplorerAll = byId("home-explorer-all");
/** @type {import("./wall-explorer.js").HeardDevice[]} */
let heardThere = [];
const heardAll = createSeeAll(homeExplorerAll, { most: 6, all: (total) => `See all ${total}`, redraw: () => drawHeardThere() });
const homeDevicesApp = byId("home-devices-app");
/** @type {(() => void) | null} */
let leaveDevice = null;
/** @type {{ page: import("./wall-devices.js").DevicesPage | null, heard: import("./wall-explorer.js").HeardDevice[], screen: { kind: "list" } | { kind: "detail" | "name", id: string }, later: Set<string>, more: boolean, moreAway: boolean }} */
const devicesApp = { page: null, heard: [], screen: { kind: "list" }, later: new Set(), more: false, moreAway: false };
const projectorCard = byId("projector-card");
const castCard = byId("cast-card");
const castFoundText = byId("cast-found");
const castFoundList = byId("cast-found-list");
const morningCard = byId("morning-card");
const morningLine = byId("morning-line");
const morningTests = byId("morning-tests");
const morningUp = /** @type {HTMLButtonElement} */ (byId("morning-up"));
const morningSnooze = /** @type {HTMLButtonElement} */ (byId("morning-snooze"));
const projectorState = byId("projector-state");
const projectorPower = byId("projector-power");
const projectorOn = /** @type {HTMLButtonElement} */ (byId("projector-on"));
const projectorOff = /** @type {HTMLButtonElement} */ (byId("projector-off"));
const projectorPair = /** @type {HTMLButtonElement} */ (byId("projector-pair"));
const projectorCodeForm = /** @type {HTMLFormElement} */ (byId("projector-code-form"));
const projectorCode = /** @type {HTMLInputElement} */ (byId("projector-code"));
const projectorForget = /** @type {HTMLButtonElement} */ (byId("projector-forget"));
const projectorOpenHub = /** @type {HTMLButtonElement} */ (byId("projector-open-hub"));
const tvsCard = byId("tvs-card");
const tvsState = byId("tvs-state");
const tvsList = byId("tvs-list");
/** @type {Map<string, { row: HTMLElement, state: HTMLElement, power: HTMLElement, on: HTMLButtonElement, off: HTMLButtonElement, open: HTMLButtonElement, pair: HTMLButtonElement, form: HTMLFormElement, code: HTMLInputElement, forget: HTMLButtonElement, armedAt: number, heldUntil: number }>} */
const tvRows = new Map();
/** @type {number | undefined} */
let tvsCheck;
const tvLineHeldMs = 8_000;
const controlMostMs = 15_000;
const tvMostMs = 45_000;
/** @type {number | undefined} */
let projectorCheck;
let forgetArmedAt = 0;
const pairForm = /** @type {HTMLFormElement} */ (byId("pair-form"));
const pairInput = /** @type {HTMLInputElement} */ (byId("pair-code"));
const pairButton = /** @type {HTMLButtonElement} */ (byId("pair-button"));
const pairStatus = byId("pair-status");
const pairOpenBox = byId("pair-open");
const pairOpenButton = /** @type {HTMLButtonElement} */ (byId("pair-open-button"));
const pairOpenStatus = byId("pair-open-status");
const pairOpenRefused = byId("pair-open-refused");
/** @type {{ until: number, timer: ReturnType<typeof setInterval> | null }} */
const pairOpenState = { until: 0, timer: null };
const scanButton = /** @type {HTMLButtonElement} */ (byId("scan-library"));
const brainSection = byId("brain");
const inboxText = byId("brain-inbox");
const noteForm = /** @type {HTMLFormElement} */ (byId("note-form"));
const noteTitle = /** @type {HTMLInputElement} */ (byId("note-title"));
const noteText = /** @type {HTMLTextAreaElement} */ (byId("note-text"));
const sendNoteButton = /** @type {HTMLButtonElement} */ (byId("send-note"));
const noteStatus = byId("note-status");
const noteKey = createFormKey();
const dealCards = ["deals-hunt", "deals-ideas", "deals", "deals-types", "deals-watching"];
const dealsStatus = byId("deals-status");
const dealsBest = byId("deals-best");
const dealsBestNone = byId("deals-best-none");
const dealsList = byId("deals-list");
const dealsType = byId("deals-type");
const dealsTypeNote = byId("deals-type-note");
const dealsSummary = byId("deals-summary");
const dealsSearches = byId("deals-searches");
const checkDealsButton = /** @type {HTMLButtonElement} */ (byId("check-deals"));
let worthOn = false;
const worthBox = byId("deals-worth");
const worthSummary = byId("deals-worth-summary");
const worthList = byId("deals-worth-list");
const worthSteps = byId("deals-worth-steps");
const worthWide = byId("deals-worth-wide");
const worthAll = byId("deals-worth-all");
/** @type {ReturnType<typeof worthCard>["lines"]} */
let worthLines = [];
const worthSeeAll = createSeeAll(worthAll, { most: worthFirst, all: (total) => `See all ${total}`, redraw: () => drawWorth() });
const explainForm = /** @type {HTMLFormElement} */ (byId("explain-form"));
const explainInput = /** @type {HTMLInputElement} */ (byId("explain-item"));
const explainButton = /** @type {HTMLButtonElement} */ (byId("explain-button"));
const explainResult = byId("explain-result");
const expirySection = byId("expiry");
const expiryList = byId("expiry-list");
const watchersSection = byId("watchers");
const watchersList = byId("watchers-list");
const catchUpSection = byId("catch-up");
const catchUpSummary = byId("catch-up-summary");
const catchUpRepos = byId("catch-up-repos");
const modeSection = byId("mode");
const modePill = byId("mode-pill");
const modeSheet = /** @type {HTMLDialogElement} */ (byId("mode-sheet"));
const modeNow = byId("mode-now");
const modeButtons = byId("mode-buttons");
const modeRefused = byId("mode-refused");
const loginView = byId("login-view");
const homeStatus = byId("home-status");
const switchesLate = byId("switches-late");
const trialLine = byId("trial-line");
const trialWords = "This is the trial hub on the new server. Everything that acts is off here: the printer, the door, lights, reminders, watchers, pings, music and Jarvis. Anything you change here is thrown away when the last copy is made.";
const onMyWayLate = byId("on-my-way-late");
const findPhoneButton = /** @type {HTMLButtonElement} */ (byId("find-phone"));
const openNoteButton = /** @type {HTMLButtonElement} */ (byId("open-note"));
const noteDialog = /** @type {HTMLDialogElement} */ (byId("note-dialog"));
const ringButton = byId("ring");
const healthRing = byId("health-ring");
const healthTitle = byId("health-title");
const healthLine = byId("health-line");
const healthServices = byId("health-services");
const ringTitle = byId("ring-title");
const ringArt = byId("ring-art");
const ringDots = byId("ring-dots");
const ringWords = byId("ring-words");
const trainCard = byId("train-card");
const trainNow = byId("train-now");
const trainNext = byId("train-next");
const trainTime = byId("train-time");
const trainTo = byId("train-to");
const trainState = byId("train-state");
const trainChange = byId("train-change");
const trainLater = byId("train-later");
const trainLaterList = byId("train-later-list");
const homeTrain = createHomeTrain({ box: byId("train-home"), say: byId("train-home-say"), list: byId("train-home-list"), note: byId("train-home-note"), told: (leaves, read) => offerMyTrain("home", leaves, read ? "none" : "unread") });
const trainTram = byId("train-tram");
const trainKept = byId("train-kept");
const leaveText = byId("leave-line");
const leaveGo = /** @type {HTMLButtonElement} */ (byId("leave-go"));
const leaveAsked = { onMyWay: wantsOnMyWay(location.hash) };
const shortcutAsked = { go: shortcutIn(location.hash) };
/** @type {{ id: string | null, key: string | null }} */ const emailAsked = { id: emailLinkIn(location.hash), key: null };
const remindersCard = byId("reminders-card");
const remindersList = byId("reminders-list");
const remindersFirst = 5;
const remindersFolding = ["This week", "Later", "Set for later"];
/** @type {Set<string>} */ const remindersOpened = new Set();
const remindersStatus = byId("reminders-status");
const todayCard = byId("today-card");
const playTimeCard = byId("playtime-card");
const commuteCard = byId("commute-card");
const calendarBox = byId("calendar-card");
const calendarDays = byId("calendar-days");
const castEveryMs = 300_000;
const calendarEveryMs = 120_000;
const mailBox = byId("mail-card");
const mailAccount = byId("mail-account");
const mailList = byId("mail-list");
const mailEveryMs = 120_000;
const wrappedCard = byId("wrapped-card");
const wrappedEveryMs = 600_000;
/** @type {"a" | "b" | null} */
let mailChosen = null;
/** @type {import("./mail-card.js").MailReply | null} */
let mailReply = null;
const hereBox = byId("here-card");
const hereBody = byId("here-body");
const hereEveryMs = 5 * 60_000;
const todayList = byId("today-list");
const todayStatus = byId("today-status");
const spotifyCard = byId("spotify-card");
const spotifyNow = byId("spotify-now");
const nowPlaying = byId("now-playing");
const playingTitle = byId("playing-title");
const playingDevice = byId("playing-device");
const playingPause = /** @type {HTMLButtonElement} */ (byId("playing-pause"));
const playingNext = /** @type {HTMLButtonElement} */ (byId("playing-next"));
const tabButtons = /** @type {HTMLButtonElement[]} */ ([...document.querySelectorAll("#places button[data-tab]")]);
const talkButton = /** @type {HTMLButtonElement} */ (byId("talk"));
const talkSheet = byId("talk-sheet");
const talkStatus = byId("talk-status");
const talkHeard = byId("talk-heard");
const talkAnswer = byId("talk-answer");
const talkAsking = byId("talk-asking");
const talkQuestion = byId("talk-question");
const talkYes = /** @type {HTMLButtonElement} */ (byId("talk-yes"));
const talkNo = /** @type {HTMLButtonElement} */ (byId("talk-no"));
/** @type {{ key: string | null }} */ const talkEmail = { key: null };
/** @type {{ page: string | null }} */ const talkLesson = { page: null };
const talkOpen = /** @type {HTMLButtonElement} */ (byId("talk-open"));
const talkPlay = /** @type {HTMLButtonElement} */ (byId("talk-play"));
const talkNotMe = /** @type {HTMLButtonElement} */ (byId("talk-not-me"));
const talkClose = byId("talk-close");
const talkTaps = byId("talk-taps");
const talkAsked = byId("talk-asked");
const talkThink = /** @type {HTMLButtonElement} */ (byId("talk-think"));
/** @type {{ on: boolean, key: string | null, question: string | null, timer: number | undefined, run: number }} */
const tapping = { on: false, key: null, question: null, timer: undefined, run: 0 };
const talkPollMs = 700;
const talkGiveUpMs = 7 * 60_000;
const talkMostMisses = 3;
const changesSettleMs = 1_500;
const askingWords = "Jarvis is asking:";
const gaveUpWords = "Stopped waiting: Jarvis took longer than 7 minutes.";
/** @type {{ cleared: number, quiet: boolean, asks: number, late: string, misses: number, context: AudioContext | null, id: string | null, since: number, pollTimer: number | undefined, played: boolean, voices: AudioBuffer[], wanted: number, coming: boolean, fetching: string | null, live: boolean, playAt: number, playing: AudioBufferSourceNode[], settled: string | null, again: string | null }} */
const talking = { cleared: 0, quiet: false, asks: 0, late: "", misses: 0, context: null, id: null, since: 0, pollTimer: undefined, played: false, voices: [], wanted: 0, coming: false, fetching: null, live: false, playAt: 0, playing: [], settled: null, again: null };
/** @type {[string, string][]} */
const modeChoices = [["normal", "Normal"], ["guest", "Guest"], ["bedtime", "Bedtime"], ["gaming", "Gaming"], ["coding", "Coding"], ["away", "Away"]];
/** @type {Record<string, { colour: string, paths: string }>} */
const modeIcons = {
  normal: { colour: "currentColor", paths: '<circle cx="12" cy="12" r="4"></circle><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2"></path>' },
  guest: { colour: "#5EE3B0", paths: '<circle cx="9" cy="8" r="3"></circle><path d="M3 20a6 6 0 0 1 12 0"></path><path d="M17 11v6M14 14h6"></path>' },
  bedtime: { colour: "#8FA8FF", paths: '<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5Z"></path>' },
  gaming: { colour: "#FF9F5A", paths: '<rect x="2" y="7" width="20" height="11" rx="5"></rect><path d="M7 10.5v4M5 12.5h4M16 11.5h.01M18 13.5h.01"></path>' },
  coding: { colour: "#F5D547", paths: '<path d="m8 7-5 5 5 5M16 7l5 5-5 5"></path>' },
  away: { colour: "#C9D4E0", paths: '<path d="M3 12h13M12 7l5 5-5 5"></path><path d="M20 4v16"></path>' },
};
const ringState = newRing();
/** @type {import("./ring.js").Check[]} */ let doctorsChecks = [];
/** @type {import("./health-card.js").HealthSeen} */ const healthSeen = { checks: null, said: "Checking", alerts: null, backup: "unknown" };
/** @type {{ locked: boolean | null, logins: number | null }} */ const securitySeen = { locked: null, logins: null };
/** @type {Features | null} */ let knownFeatures = null;
let modeRun = 0;
let noteLeft = false;
let loggingIn = false;
/** @type {number | undefined} */ let homeTimer;
/** @type {number | undefined} */ let opensTimer;
/** @type {{ timer: number | undefined, tries: number, run: number, read: boolean }} */ const readingFeatures = { timer: undefined, tries: 0, run: 0, read: false };
/** @type {number | undefined} */ let phoneRingingTimer;
/** @type {number | undefined} */ let homeSaidTimer;
const homeSaidMs = 2 * 60_000;
const playingSettlesMs = 3_000;
const pausedBarMs = 2 * 60 * 60_000;
const pausedAtKey = "music-paused";
/** @type {string | null} */ let pausedAt = null;
const ringingWords = "Ringing the phone. Tap the phone button again to stop it.";
/** @type {Map<string, number>} */
const loadedAt = new Map();
const leastEveryMs = 5_000;
const trainEveryMs = 120_000;
const statusEveryMs = 60_000;
const vitalsEveryMs = 5_000;
const vitalsLeastMs = 4_000;
const downloadsEveryMs = 2_000;
const downloadsLeastMs = 1_600;
const slowEveryMs = 300_000;
const modeEveryMs = 10_000;
/** @type {string | null} */ let modeSeen = null;
/** @type {string | null} */ let modeDrawn = null;
let modeMissed = false;
let hubMisses = 0;
const missesGone = 2;
const healthCards = ["doctor-card", "alerts-card", "backup-card", "status-card"];
const serverUp = document.getElementById("server-up");
const room = createRoom({
  box: byId("server-room"),
  ask: () => fetchReply("/api/system/use", "Couldn't read what uses it", { signal: within(cardWaitMs) }),
  measure: (what) => fetchReply("/api/system/use/measure", "Couldn't measure it", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ what }), signal: within(cardWaitMs) }),
  inView: () => !document.hidden && levels.now().page === "health",
  changed: () => {
    healthSeen.low = room.low();
    drawHealth(healthParts, healthSeen);
  },
});
let guestTurns = 0;
/** @type {number | undefined} */ let modeTimer;
let counting = false;
const opens = createOpens({
  guest: () => (knownFeatures === null ? null : knownFeatures.modes !== true ? false : modeSeen === null ? null : modeSeen === "guest"),
  send: sendOpens,
});
let keptOnly = false;
let openedKept = false;
const kept = createKept({
  caches: globalThis.caches,
  guest: () => (knownFeatures === null || keptOnly ? null : knownFeatures.modes !== true ? false : modeSeen === null ? null : modeSeen === "guest"),
  loggedIn: () => !dashboard.hidden,
  locked: hubLocked,
});
const homeTiles = createHomeTiles(byId("home-tiles"), (tile) => openTile(tile.id, { page: tile.page, view: tile.view }), { chips: byId("home-quiet"), today: () => home.today() });
letSheetsMove();
onTileRead(readHeard);
/** @type {ReturnType<typeof createLeads>} */
const leads = createLeads({
  fetch: (path) => fetch(path, { cache: "no-store" }),
  heard: () => {
    levels.redraw();
    readHeard();
  },
});
const levels = createLevels({ flags: () => knownFeatures, shown: pageShown, linked: linkArrived, leave: leaveFor, tiles: (shown) => {
  homeTiles.show(shown);
  home.draw();
  places.drew();
}, brief: (page) => briefOf(page, leads.now()).says, drawn: pageDrawn, lifted: () => (leads.now().asked ? [...lifted, ...inLeads] : lifted) });
const sheets = createSheets(levels, (id) => opens.count(`sheet:${id}`));
const nunchukSlot = createNunchukSlot(sheets);
const spotifySheet = createSpotifySheet({ sheets, changed: () => void loadPlaying(), elsewhere: (text) => createUndoLine(byId("undo-line")).say(text) });
const places = createPlaces({ flags: () => knownFeatures, gone: () => levels.allGone(), said: levels.said, go: goTo, open: sheets.open, now: () => levels.now() }, () => leads.now());
const turns = createTurns({ area: dashboard, levels, row: places, drawn: pageDrawn });
/** @type {import("./app-home.js").Playing | null} */
let playingNow = null;
const cardShows = (/** @type {string} */ card) => knownFeatures !== null && cardOn(card, knownFeatures, levels.allGone());
/** @type {number | null} */
let inboxCount = null;
const tops = createTops({ leads: () => leads.now(), view: () => levels.now().view, seen: tileSeen, playing: () => playingNow, messages: () => (knownFeatures?.phoneInbox === true ? inboxCount : 0), on: cardShows });
const home = createHome({
  leads: () => leads.now(),
  seen: tileSeen,
  on: cardShows,
  playing: () => playingNow,
  go: goTo,
  open: openTile,
  play: (button) => void controlPlaying(playingNow?.on === true ? "pause" : "play", button),
  light: async (id, on) => {
    const wrong = await setLights(id, { on });
    if (wrong !== "") sayHome(wrong);
  },
  well: () => healthFace(ringState).title === "All good",
  calm: homeTiles.calm,
});

/** @param {string} page */
function pageDrawn(page) {
  tops.ready(page);
  drawPictures(byId(`page-${page}`));
}

function readHeard() {
  homeTiles.draw();
  home.draw();
  tops.drew();
}
dropSecondTaps(document);
keepAnswersInSight(["page-room", "page-projects", "page-parts", "page-workshop", "page-studios"].map(byId), { bar: document.querySelector(".bottom"), tall: () => window.innerHeight });
const dayMapCard = createDayMapCard(sheets);
const recentSheet = createRecentSheet(sheets, (id, words) => followTalk(id, words));
const projectsTab = createProjectsTab({ over: levels.over, ideas: () => knownFeatures?.memoryUpload === true, wall: () => knownFeatures?.wall === true, guests: () => modeSeen === "guest", addTo: (piece, from) => void addToProject(piece, from) });
const speed = createSpeedCard(sheets);
const uses = createUses(byId("uses-card"));
const libraryCard = createLibraryCard({ features: () => knownFeatures, over: levels.over });
wireLogSomething(sheets, { brain: canSendToBrain, saved: () => showNewestLogged() });
const emailPage = createEmailPage({
  sheets,
  again: () => {
    loadedAt.delete("mail-card");
    return loadCard("mail-card", true);
  },
  showing: () => !document.hidden && !dashboard.hidden && levels.now().page === "calendar" && levels.now().view === "email",
  clearToday: clearMail,
});
/** @type {number | undefined} */ let refreshTimer;
/** @type {number | undefined} */ let vitalsTimer;
/** @type {Set<string>} */ const openDealSections = new Set();
/** @type {Map<string, "counting" | string[]>} */ const dealCuts = new Map();
/** @type {Map<string, { checked: string | null, lines: string[] }>} */ const dealHidden = new Map();
const dealsReadPerSearch = 50;
const dealsFreshMs = 6 * 60 * 60 * 1000;
const dealsFailing = "Couldn't load the deals";

/**
 * @param {boolean} loggedIn
 */
function showView(loggedIn) {
  loginForm.hidden = loggedIn;
  loginView.hidden = loggedIn;
  dashboard.hidden = !loggedIn;
  clearInterval(refreshTimer);
  clearInterval(vitalsTimer);
  clearInterval(homeTimer);
  clearInterval(opensTimer);
  clearInterval(modeTimer);
  logoutStatus.textContent = "";
  clearTimeout(readingFeatures.timer);
  readingFeatures.run += 1;
  if (!loggedIn) leaveTalk();
  if (!loggedIn) void kept.forget();
  if (!loggedIn) {
    leads.forget();
    leadsAt = -leadsEveryMs;
  }
  if (!loggedIn) levels.leaveOvers();
  if (!loggedIn) talkAway = null;
  if (!loggedIn) stopScan();
  if (!loggedIn) hunt.stop();
  if (!loggedIn) void emailPage.load(false);
  if (!loggedIn) stopGadgets();
  if (!loggedIn) wandTab(false);

  if (loggedIn) {
    loadedAt.clear();
    readingFeatures.tries = 0;
    readFeatures();
    void kept.askLock((input, init) => fetch(input, init));

    refreshTimer = setInterval(refreshDownloads, downloadsEveryMs);
    vitalsTimer = setInterval(refreshVitals, vitalsEveryMs);
    homeTimer = setInterval(refreshHome, 30_000);
    opensTimer = setInterval(sendWaiting, sendEveryMs);
    modeTimer = setInterval(watchMode, modeEveryMs);
    levels.start();
    if (!talkSheet.hidden) talkShown(true);
    backToTalk();
    if (leaveAsked.onMyWay) {
      leaveAsked.onMyWay = false;
      sayOnMyWay(onMyWayLate);
    }
  }
}

function readFeatures() {
  const run = readingFeatures.run;
  readingFeatures.read = false;
  loadSwitches().catch(() => undefined).then(() => (knownFeatures?.projects === true ? projectsTab.probe() : false)).then((on) => {
    if (run !== readingFeatures.run) return;
    if (!readingFeatures.read) {
      readingFeatures.timer = setTimeout(readFeatures, featuresRetry(readingFeatures.tries));
      readingFeatures.tries += 1;
      return;
    }
    levels.gone("projects-card", on !== true);
  });
}

function loginGone() {
  if (dashboard.hidden) return;
  noteLeft = noteDialog.open && `${noteTitle.value}${noteText.value}`.trim() !== "";
  sheets.closeAll();
  showView(false);
  message.textContent = loginGoneText;
}

function openLeftNote() {
  if (!noteLeft || openNoteButton.hidden) return;
  noteLeft = false;
  openNote();
  noteStatus.textContent = "Your login ran out before this was sent. Your note is still here.";
}

function refreshVitals() {
  if (document.hidden || levels.now().page !== "health") return;
  void loadCard("status-card");
}

function refreshDownloads() {
  if (document.hidden || levels.now().page !== "media" || levels.now().view !== "downloads") return;
  void loadCard("downloads-card");
}

/**
 * @param {string} text
 * @returns {HTMLLIElement}
 */
function listItem(text) {
  const item = document.createElement("li");
  item.textContent = text;
  return item;
}

/**
 * @param {number} seconds
 * @returns {string}
 */
function formatEta(seconds) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  if (minutes > 0) {
    return `${minutes}m`;
  }
  return `${seconds}s`;
}

/**
 * @param {Download} download
 * @returns {string}
 */
function downloadSays({ speedKBps, etaSeconds, state }) {
  if (state === "uploading" || state.endsWith("UP")) return "Finished";
  if (speedKBps === 0) return "Not moving";
  const speed = speedKBps >= 1000 ? `${Number((speedKBps / 1000).toFixed(1))} MB/s` : `${speedKBps} KB/s`;
  if (etaSeconds === null) return speed;
  const days = Math.round(etaSeconds / 86400);
  return `${speed}, ${etaSeconds < 86400 ? formatEta(etaSeconds) : `${days} day${days === 1 ? "" : "s"}`} left`;
}

/**
 * @param {Download} download
 * @returns {HTMLLIElement}
 */
function downloadRow(download) {
  const row = document.createElement("li");
  row.className = "downloads-row";
  const bar = wordsIn("span", "downloads-bar", "");
  bar.setAttribute("aria-hidden", "true");
  const done = document.createElement("span");
  done.style.width = `${download.percent}%`;
  bar.append(done);
  row.append(wordsIn("span", "downloads-name", download.name), " ", wordsIn("span", "downloads-far", `${download.percent}%`), " ", wordsIn("span", "downloads-says small", downloadSays(download)), bar);
  return row;
}

/** @type {Download[]} */
let downloadsNow = [];
const downloadsSeeAll = createSeeAll(byId("downloads-all"), { most: downloadsFirst, all: (total) => `See all ${total}`, redraw: () => drawDownloads() });

function drawDownloads() {
  downloadsList.replaceChildren(...downloadsSeeAll.shown(downloadsNow).map(downloadRow));
}

/**
 * @param {number} seconds
 * @returns {string}
 */
function formatUptime(seconds) {
  const days = Math.floor(seconds / 86400);
  return days === 0 ? formatEta(seconds) : `${days} ${days === 1 ? "day" : "days"}`;
}

async function loadDownloads() {
  const got = await fetchReply("/api/media/downloads", "Couldn't load downloads");
  if ("text" in got) {
    downloadsSeeAll.shown([]);
    downloadsList.replaceChildren(listItem(got.text));
    levels.label("media/downloads", null);
    return false;
  }
  const downloads = /** @type {Download[]} */ (got.reply);
  levels.label("media/downloads", downloads.length === 0 ? null : `Downloads ${downloads.length}`);
  downloadsNow = downloads;
  drawDownloads();
  if (downloads.length === 0) downloadsList.replaceChildren(listItem("Nothing downloading."));
}

async function loadLibrary() {
  const got = await fetchReply("/api/media/library", "Couldn't load the library");
  if ("text" in got) {
    libraryText.textContent = got.text;
    return false;
  }
  const counts = /** @type {LibraryCounts} */ (got.reply);
  const episodes = `${counts.episodes} ${counts.episodes === 1 ? "episode" : "episodes"}`;
  libraryText.textContent = knownFeatures?.library === true ? episodes : `${countsWords({ films: counts.movies, shows: counts.series })} · ${episodes}`;
}

async function loadWifi() {
  const got = await fetchReply("/api/system/wifi-reconnects", "Couldn't load Wi-Fi reconnects");
  if ("text" in got) {
    wifiText.textContent = got.text;
    return false;
  }
  const wifi = /** @type {WifiReconnects} */ (got.reply);
  const [last] = wifi.recent;
  const many = `${wifi.total} reconnect${wifi.total === 1 ? "" : "s"}`;
  wifiText.textContent = wifi.total === 0 ? "No reconnects logged." : last === undefined ? `${many}, with no times kept.` : `${many}, last ${londonWhen(Date.parse(last.time), Date.now())}`;
}


async function loadServer() {
  const got = await fetchReply("/api/system/status", "Couldn't load the server status", healthWait());
  if ("text" in got) {
    serverText.textContent = "Memory and disk couldn't be read";
    serverText.hidden = false;
    if (serverUp !== null) serverUp.textContent = "";
    room.status(null);
    ringState.diskFree = null;
    showRing();
    return false;
  }
  const status = /** @type {ServerStatus} */ (got.reply);
  serverText.hidden = true;
  if (serverUp !== null) serverUp.textContent = `Up ${formatUptime(status.uptimeSeconds)}`;
  room.status(status);
  ringState.diskFree = status.diskTotalGB > 0 ? Math.round((status.diskAvailableGB / status.diskTotalGB) * 100) : null;
  showRing();
}

async function loadBackup() {
  const got = await fetchReply("/api/system/backup", "Couldn't load the backup status", healthWait());
  const look = "text" in got ? backupUnread : backupLook(/** @type {import("./backup-card.js").BackupState} */ (got.reply), Date.now());
  drawBackupIcon(byId("backup-icon"), look);
  ringState.backupOld = look.old;
  healthSeen.backup = "text" in got ? "unread" : look.ring;
  drawHealth(healthParts, healthSeen);
  if ("text" in got) {
    backupText.textContent = got.text;
    ringState.backup = "unread";
    ringState.backupAt = null;
    showRing();
    return false;
  }
  backupText.textContent = look.words;
  ringState.backup = look.ring;
  ringState.backupAt = look.at;
  showRing();
}

async function loadAlerts() {
  const got = await fetchReply("/api/system/alerts", "Couldn't load alerts", healthWait());
  if ("text" in got) {
    healthSeen.alerts = "unread";
    alertsNotRead(alertsList, got.text);
    drawHealth(healthParts, healthSeen);
    ringState.alerts = "unread";
    ringState.alertsUp = null;
    showRing();
    return false;
  }
  const alerts = /** @type {Alerts} */ (got.reply);
  ringState.alerts = alerts.ok ? "ok" : "problem";
  ringState.alertsUp = alerts.ok ? 0 : alerts.problems.length;
  showRing();
  healthSeen.alerts = alerts.ok ? [] : alerts.problems;
  drawHealth(healthParts, healthSeen);
}

/**
 * @param {unknown} reply
 * @returns {reply is DoctorReport}
 */
function isDoctorReport(reply) {
  return isObject(reply) && typeof reply.summary === "string" && Array.isArray(reply.checks) && reply.checks.every((check) => isObject(check) && typeof check.name === "string" && typeof check.state === "string" && typeof check.detail === "string" && (check.next === null || typeof check.next === "string"));
}

/**
 * @param {"fine" | "off"} which
 * @param {string[]} names
 */
function foldNames(which, names) {
  byId(`doctor-${which}`).hidden = names.length === 0;
  byId(`doctor-${which}-count`).textContent = `${which === "fine" ? "Fine" : "Switched off"}: ${names.length}`;
  byId(`doctor-${which}-first`).textContent = names.join(", ");
  byId(`doctor-${which}-all`).textContent = `${names.join(", ")}.`;
}

/**
 * @param {string} text
 */
function doctorNotRead(text) {
  Object.assign(healthSeen, { checks: null, said: text });
  drawHealth(healthParts, healthSeen);
  doctorsChecks = [];
  foldNames("fine", []);
  foldNames("off", []);
  ringState.services = "unread";
  ringState.worst = null;
  ringState.fine = null;
  ringState.counted = null;
  showRing();
}

async function loadDoctor() {
  const got = await fetchReply("/api/system/doctor", "Couldn't check the server", healthWait());
  if ("text" in got) {
    doctorNotRead(got.text);
    return false;
  }
  if (!isDoctorReport(got.reply)) {
    doctorNotRead("Couldn't read the API's reply.");
    return false;
  }
  healthSeen.checks = got.reply.checks;
  drawHealth(healthParts, healthSeen);
  doctorsChecks = got.reply.checks;
  foldNames("fine", got.reply.checks.filter((check) => check.state === "ok").map((check) => check.name));
  foldNames("off", got.reply.checks.filter((check) => check.state === "off").map((check) => check.name));
  const counted = got.reply.checks.filter((check) => check.state !== "off");
  const bad = counted.filter((check) => check.state === "problem" || check.state === "warn");
  ringState.services = bad.length === 0 ? "ok" : "problem";
  ringState.doctor = got.reply.state;
  ringState.worst = bad.length === 0 ? null : (bad.find((check) => check.state === "problem") ?? bad[0]).name;
  ringState.fine = counted.length - bad.length;
  ringState.counted = counted.length;
  showRing();
}

async function loadSwitches() {
  const pending = takeEarly("/api/system/features");
  const early = pending === null ? null : await earlyWithin(pending, cardWaitMs).catch(() => undefined);
  const response = early === undefined ? null : early !== null && early.status !== 401 ? early : await fetch("/api/system/features", { signal: within(cardWaitMs) }).catch(() => null);
  if (response === null || !response.ok) {
    const why = response === null ? "Couldn't reach the API. Trying again." : `Couldn't load the switches: the API replied ${response.status}. Trying again.`;
    switchesText.textContent = why;
    switchesLate.textContent = why;
    return;
  }
  /** @type {Features} */
  const features = await response.json();
  readingFeatures.read = true;
  if (openedKept && shortcutAsked.go !== null) history.replaceState(history.state, "", `#${shortcutAsked.go}`);
  if (backOnline(window, openedKept)) return;
  if (kept.away) loadedAt.clear();
  keptOnly = false;
  openedKept = false;
  kept.away = false;
  if (features.modes !== true) void kept.modeRead();
  switchesLate.textContent = "";
  trialLine.textContent = features.trial === true ? trialWords : "";
  const off = switchesOff(features, featureLabels);
  switchesText.textContent = off.length === 0 ? "All on." : `Off: ${off.join(", ")}.`;
  switchesLink.hidden = features.settings !== true;
  settingsLink.hidden = features.settingsGeneral !== true;
  pageReviewLink.hidden = features.pageReview !== true;
  if (features.explain !== true) void explainer.show(false);
  showBrain(features);
  showDeals(features);
  showExpiry(features);
  showWatchers(features);
  showCatchUp(features);
  modeSection.hidden = !features.modes;
  devicesSection.hidden = features.loginSessions !== true;
  byId("room-twin-card").hidden = features.roomTwin !== true;
  pairSection.hidden = features.wall !== true;
  pairOpenBox.hidden = features.wall !== true || features.pairWindow !== true;
  showHome(features);
}

/**
 * @param {Features} features
 */
function showBrain(features) {
  brainSection.hidden = !features.memoryInbox && !features.memoryUpload;
  openNoteButton.hidden = brainSection.hidden;
  inboxText.hidden = !features.memoryInbox;
  noteForm.hidden = !features.memoryUpload;
}

/**
 * @param {import("./devices-card.js").LoginSession} session
 * @returns {HTMLLIElement}
 */
function deviceItem(session) {
  const item = document.createElement("li");
  const { name, sub } = sessionWords(session, (at) => seenWords(at, Date.now()));
  const words = wordsIn("span", "row-words", "");
  words.append(wordsIn("span", "", name), wordsIn("span", "row-sub", sub));
  item.append(words);
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = "Log out";
  button.addEventListener("click", () => logOutDevice(session, button));
  item.append(button);
  return item;
}

function devicesLoggedOut() {
  showView(false);
  message.textContent = "Logged out.";
}

/**
 * @param {string} text
 */
function devicesProblem(text) {
  devicesStatus.textContent = text;
}

/**
 * @param {string} text
 */
function devicesNotLoaded(text) {
  devicesList.replaceChildren();
  devicesOthers.hidden = true;
  securitySeen.logins = null;
  glanceSeen.logins = "unread";
  drawGlance(securityGlance, glanceSeen);
  showSecurity();
  sayLoad(devicesStatus, text);
}

/**
 * @param {string} text
 */
function homeDevicesWords(text) {
  homeDevicesSummary.textContent = text;
  homeDevicesSummary.hidden = text === "";
}

/**
 * @param {boolean} [timed]
 */
async function loadHomeDevices(timed = false) {
  if (knownFeatures?.devices !== true) return;
  /** @type {Response} */
  let response;
  /** @type {unknown} */
  let reply;
  try {
    response = await fetch("/api/devices");
    reply = await response.json().catch(() => null);
  } catch {
    homeDevicesWords("Couldn't reach the API.");
    levels.says("house", null);
    return false;
  }
  if (timed && namingDevice()) return null;
  if (response.status === 404) {
    homeDevicesCard.hidden = true;
    return;
  }
  homeDevicesCard.hidden = false;
  const read = response.ok ? readDevicesPage(reply) : null;
  if (read === null) {
    homeDevicesWords(response.ok ? "Couldn't read the API's reply." : `Couldn't load the devices: ${isObject(reply) && typeof reply.error === "string" ? reply.error : `the API replied ${response.status}`}.`);
    levels.says("house", null);
    return false;
  }
  levels.says("house", houseLine(read.page).text);
  homeDevicesWords(asideWords(reply, "your devices' names", "devices/names.json", "any name or kind you'd given one before then is gone. Name them again here"));
  devicesApp.page = read.page;
  drawDevicesApp();
}

/**
 * @param {string} id
 * @param {string} name
 * @param {string} kind
 * @param {HTMLButtonElement} button
 */
async function saveDeviceName(id, name, kind, button) {
  const body = nameBody(name, kind);
  if (body === null) {
    homeDevicesStatus.textContent = `A name is up to ${mostNameLength} characters.`;
    return;
  }
  button.disabled = true;
  homeDevicesStatus.textContent = "";
  try {
    const response = await fetch(`/api/devices/${encodeURIComponent(id)}/name`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (!response.ok) {
      homeDevicesStatus.textContent = `Couldn't save the name: ${await apiError(response)}.`;
      button.disabled = false;
      return;
    }
    homeDevicesStatus.textContent = body.name === "" ? "Name cleared." : "Saved.";
    const saved = devicesApp.page?.devices.find((one) => one.id === id);
    if (saved !== undefined) Object.assign(saved, { named: body.name !== "", kind: body.kind }, body.name === "" ? {} : { name: body.name });
    drawDevicesApp();
    await loadHomeDevices();
  } catch {
    homeDevicesStatus.textContent = "Couldn't reach the API.";
    button.disabled = false;
  }
}

/**
 * @param {string} tag
 * @param {string} className
 * @param {string} [text]
 * @returns {HTMLElement}
 */
function dvaMade(tag, className, text) {
  const one = document.createElement(tag);
  one.className = className;
  if (text !== undefined) one.textContent = text;
  return one;
}

/**
 * @param {import("./wall-devices-map.js").Span[]} spans
 * @param {number | null} nowPct
 * @param {string} label
 * @param {boolean} warm
 * @returns {HTMLElement}
 */
function dvaStrip(spans, nowPct, label, warm) {
  const strip = dvaMade("div", `dva-strip${warm ? " dva-warm" : ""}`);
  strip.setAttribute("role", "img");
  strip.setAttribute("aria-label", label);
  for (const span of spans) {
    const seg = dvaMade("span", "dva-seg");
    seg.style.left = `${span.l}%`;
    seg.style.width = `${span.w}%`;
    strip.append(seg);
  }
  if (nowPct !== null) {
    const tick = dvaMade("span", "dva-tick");
    tick.setAttribute("aria-hidden", "true");
    tick.style.left = `${nowPct}%`;
    strip.append(tick);
  }
  return strip;
}

/**
 * @param {{ kind: "list" } | { kind: "detail" | "name", id: string }} screen
 */
function devicesAppGo(screen) {
  if (screen.kind !== "list") leaveDevice ??= levels.over(() => {
    leaveDevice = null;
    devicesAppGo({ kind: "list" });
  });
  else {
    leaveDevice?.();
    leaveDevice = null;
  }
  devicesApp.screen = screen;
  homeDevicesStatus.textContent = "";
  drawDevicesApp();
  homeDevicesCard.scrollIntoView({ block: "start" });
}

function drawDevicesApp() {
  const page = devicesApp.page;
  if (page === null) return;
  homeDevicesApp.hidden = false;
  const now = Date.now();
  const screen = devicesApp.screen;
  const device = screen.kind === "list" ? undefined : page.devices.find((one) => one.id === screen.id);
  if (screen.kind !== "list" && device !== undefined) {
    homeDevicesApp.replaceChildren(...(screen.kind === "detail" ? devicesAppDetail(device, page, now) : devicesAppName(device, page, now)));
    return;
  }
  leaveDevice?.();
  leaveDevice = null;
  devicesApp.screen = { kind: "list" };
  const view = devicesAppView(page, { now, later: devicesApp.later });
  /** @type {HTMLElement[]} */
  const parts = view.counts === "" ? [] : [dvaMade("p", "dva-counts", view.counts)];
  for (const fresh of view.fresh) {
    const card = dvaMade("article", "dva-new");
    card.setAttribute("aria-label", "New device");
    const top = dvaMade("div", "dva-new-top");
    const dot = dvaMade("span", "dva-new-dot");
    dot.setAttribute("aria-hidden", "true");
    top.append(dot, dvaMade("strong", "dva-new-name", fresh.name));
    card.append(dvaMade("span", "dva-kicker dva-k-warm", "New on the network"), top, dvaMade("span", "dva-new-line", fresh.line));
    if (fresh.spans !== null) card.append(dvaStrip(fresh.spans, fresh.nowPct, fresh.dayLabel, true));
    const buttons = dvaMade("div", "dva-buttons");
    const name = dvaMade("button", "dva-main", "Name it");
    name.setAttribute("type", "button");
    name.addEventListener("click", () => devicesAppGo({ kind: "name", id: fresh.id }));
    const later = dvaMade("button", "dva-later", "Later");
    later.setAttribute("type", "button");
    later.addEventListener("click", () => {
      devicesApp.later.add(fresh.id);
      drawDevicesApp();
    });
    buttons.append(name, later);
    card.append(buttons);
    parts.push(card);
  }
  /**
   * @param {string} title
   * @param {string} tone
   * @param {import("./home-devices-app.js").AppRow[]} rows
   * @returns {HTMLElement}
   */
  const group = (title, tone, rows) => {
    const box = dvaMade("article", "dva-group");
    box.setAttribute("aria-label", title);
    box.append(dvaMade("span", `dva-kicker dva-k-${tone}`, title));
    for (const row of rows) {
      const one = dvaMade("button", `dva-row dva-${row.online}`);
      one.setAttribute("type", "button");
      const dot = dvaMade("span", "dva-dot");
      dot.setAttribute("aria-hidden", "true");
      const go = dvaMade("span", "dva-go", "›");
      go.setAttribute("aria-hidden", "true");
      one.append(dot, dvaMade("span", "dva-row-name", row.name), dvaMade("span", "dva-row-seen", row.seen), go);
      one.addEventListener("click", () => devicesAppGo({ kind: "detail", id: row.id }));
      box.append(one);
    }
    return box;
  };
  if (view.here.length > 0) {
    const here = group("Here now", "mint", devicesApp.more ? [...view.here, ...view.hereMore] : view.here);
    if (view.moreLabel !== "" && !devicesApp.more) {
      const more = dvaMade("button", "dva-more", view.moreLabel);
      more.setAttribute("type", "button");
      more.addEventListener("click", () => {
        devicesApp.more = true;
        drawDevicesApp();
      });
      here.append(more);
    }
    parts.push(here);
  }
  if (view.unknown.length > 0) parts.push(group("Can't tell if they're here", "muted", view.unknown));
  if (view.away.length > 0) {
    const away = group("Away", "muted", devicesApp.moreAway ? [...view.away, ...view.awayMore] : view.away);
    if (view.awayLabel !== "" && !devicesApp.moreAway) {
      const more = dvaMade("button", "dva-more", view.awayLabel);
      more.setAttribute("type", "button");
      more.addEventListener("click", () => {
        devicesApp.moreAway = true;
        drawDevicesApp();
      });
      away.append(more);
    }
    parts.push(away);
  }
  if (view.empty !== "") parts.push(dvaMade("p", "small", view.empty));
  homeDevicesApp.replaceChildren(...parts);
}

/**
 * @returns {HTMLElement}
 */
function devicesAppBack() {
  const back = dvaMade("button", "dva-back", "‹ Devices");
  back.setAttribute("type", "button");
  back.addEventListener("click", () => devicesAppGo({ kind: "list" }));
  return back;
}

/**
 * @param {import("./wall-devices.js").Device} device
 * @param {import("./wall-devices.js").DevicesPage} page
 * @param {number} now
 * @returns {HTMLElement[]}
 */
function devicesAppDetail(device, page, now) {
  const detail = deviceDetail(device, page, devicesApp.heard, now);
  const head = dvaMade("div", "dva-head");
  const icon = dvaMade("span", `dva-icon dva-k-${device.kind}`);
  icon.setAttribute("aria-hidden", "true");
  const words = dvaMade("div", "dva-head-words");
  words.append(dvaMade("h3", "dva-title", detail.name), dvaMade("span", "dva-sub", detail.kindLine));
  head.append(icon, words);
  const day = dvaMade("article", "dva-group dva-day");
  day.setAttribute("aria-label", "Its day");
  const seen = dvaMade("div", "dva-seen");
  seen.append(dvaMade("span", "dva-kicker dva-k-muted", "Last seen"), dvaMade("span", `dva-seen-text${detail.online ? " dva-k-mint" : ""}`, detail.seenText));
  day.append(seen);
  if (detail.spans !== null) {
    day.append(dvaStrip(detail.spans, detail.nowPct, detail.dayLabel, false));
    const hours = dvaMade("div", "dva-hours");
    hours.setAttribute("aria-hidden", "true");
    for (const [at, text] of /** @type {[number, string][]} */ ([[0, "00"], [25, "06"], [50, "12"], [75, "18"]])) {
      const mark = dvaMade("span", "dva-hour", text);
      mark.style.left = `${at}%`;
      hours.append(mark);
    }
    day.append(hours);
  }
  for (const text of [detail.yesterday, detail.firstSeen, detail.address]) if (text !== "") day.append(dvaMade("span", "dva-line", text));
  const offers = dvaMade("article", "dva-group dva-offers");
  offers.setAttribute("aria-label", "What it offers");
  offers.append(dvaMade("span", "dva-kicker dva-k-muted", "What it offers"));
  if (detail.offers.length > 0) {
    const grid = dvaMade("div", "dva-offer-grid");
    for (const offer of detail.offers) {
      const one = dvaMade("span", "dva-offer");
      one.append(dvaMade("span", "dva-offer-word", offer.word), dvaMade("span", "dva-could", offer.note));
      grid.append(one);
    }
    offers.append(grid);
  }
  offers.append(dvaMade("span", "dva-line", detail.offersNote));
  /** @type {HTMLElement[]} */
  const parts = [devicesAppBack(), head, day, offers];
  if (!page.guest) {
    const rename = dvaMade("button", "dva-wide", device.named ? "Rename" : "Name it");
    rename.setAttribute("type", "button");
    rename.addEventListener("click", () => devicesAppGo({ kind: "name", id: device.id }));
    parts.push(rename);
  }
  return parts;
}

/**
 * @param {import("./wall-devices.js").Device} device
 * @param {import("./wall-devices.js").DevicesPage} page
 * @param {number} now
 * @returns {HTMLElement[]}
 */
function devicesAppName(device, page, now) {
  const detail = deviceDetail(device, page, devicesApp.heard, now);
  const about = dvaMade("article", `dva-group${device.named ? "" : " dva-about-new"}`);
  about.setAttribute("aria-label", device.named ? "The device" : "The new device");
  about.append(dvaMade("span", `dva-kicker ${device.named ? "dva-k-muted" : "dva-k-warm"}`, detail.name), dvaMade("span", "dva-about", detail.kindLine));
  const facts = [detail.firstSeen, detail.offers.length > 0 ? `offers: ${detail.offers.map((offer) => offer.word).join(", ")}` : ""].filter((one) => one !== "");
  if (facts.length > 0) about.append(dvaMade("span", "dva-line", facts.join(" · ")));
  const form = document.createElement("form");
  form.className = "dva-form";
  const label = dvaMade("label", "dva-kicker dva-k-muted", "What do you call it?");
  label.setAttribute("for", "dva-name");
  const input = document.createElement("input");
  input.id = "dva-name";
  input.maxLength = mostNameLength;
  input.value = device.named ? device.name : "";
  input.placeholder = "Name, like Xbox";
  input.autocomplete = "off";
  form.append(label, input);
  if (detail.suggestions.length > 0) {
    const chips = dvaMade("div", "dva-chips");
    chips.setAttribute("aria-label", "Suggestions");
    for (const suggestion of detail.suggestions) {
      const chip = dvaMade("button", "dva-chip", suggestion);
      chip.setAttribute("type", "button");
      chip.addEventListener("click", () => {
        input.value = suggestion;
        input.focus();
      });
      chips.append(chip);
    }
    form.append(dvaMade("span", "dva-kicker dva-k-muted", "Suggestions"), chips);
  }
  const kindLabel = dvaMade("label", "dva-kicker dva-k-muted", "What kind is it?");
  kindLabel.setAttribute("for", "dva-kind");
  const kind = document.createElement("select");
  kind.id = "dva-kind";
  kind.append(...kindChoices.map((choice) => {
    const option = document.createElement("option");
    option.value = choice.value;
    option.textContent = choice.label;
    option.selected = choice.value === device.kind;
    return option;
  }));
  const save = dvaMade("button", "dva-save", "Save");
  save.setAttribute("type", "submit");
  const cancel = dvaMade("button", "plain", "Cancel");
  cancel.setAttribute("type", "button");
  cancel.addEventListener("click", () => devicesAppGo({ kind: device.named ? "detail" : "list", id: device.id }));
  form.append(kindLabel, kind, save, cancel);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    devicesApp.screen = { kind: "detail", id: device.id };
    void saveDeviceName(device.id, input.value, kind.value, /** @type {HTMLButtonElement} */ (save));
  });
  return [devicesAppBack(), dvaMade("h3", "dva-title", device.named ? "Rename it" : "Name the new device"), about, form];
}

/** @type {import("./house-card.js").HouseCard | null} */ let houseCard = null;

async function loadHouseMap() {
  if (knownFeatures?.houseMap !== true) return;
  houseCard ??= createHouseCard();
  return houseCard.load();
}

function showCastWays() {
  byId("cast-ways").replaceChildren(...castWays(location.host).map((way) => {
    const fold = document.createElement("details");
    fold.className = "fold";
    const summary = document.createElement("summary");
    const words = wordsIn("span", "fold-words", "");
    words.append(wordsIn("span", "fold-name", way.title), wordsIn("span", "fold-sub", way.short));
    summary.append(words);
    fold.append(summary, wordsIn("p", "small", way.how));
    if (way.open !== null) {
      const open = document.createElement("a");
      open.className = "cast-open";
      open.href = way.open;
      open.textContent = "Open the wall for casting";
      fold.append(open);
    }
    return fold;
  }));
  byId("cast-note").textContent = castCardNote;
}

async function loadCastFound() {
  if (knownFeatures?.explorer !== true) {
    castFoundText.hidden = true;
    castFoundList.hidden = true;
    return;
  }
  /** @type {unknown} */
  let reply = null;
  try {
    const response = await fetch("/api/explorer");
    reply = response.ok ? await response.json().catch(() => null) : null;
  } catch {
    reply = null;
  }
  const read = readExplorerPage(reply);
  castFoundText.hidden = false;
  if (read === null) {
    castFoundText.textContent = "Couldn't read what the explorer heard.";
    castFoundList.hidden = true;
    return false;
  }
  const found = castFound(read.page.devices);
  castFoundText.textContent = castFoundLine(found);
  castFoundList.hidden = found.targets.length === 0;
  castFoundList.replaceChildren(...found.targets.map((target) => {
    const item = document.createElement("li");
    const name = document.createElement("strong");
    name.textContent = target.name;
    const how = document.createElement("span");
    how.className = "small";
    how.textContent = ` ${target.how}`;
    item.append(name, how);
    return item;
  }));
}

async function loadHomeExplorer() {
  if (knownFeatures?.explorer !== true) return;
  /** @type {Response} */
  let response;
  /** @type {unknown} */
  let reply;
  try {
    response = await fetch("/api/explorer");
    reply = await response.json().catch(() => null);
  } catch {
    homeExplorerSummary.textContent = "Couldn't reach the API.";
    return false;
  }
  if (namingDevice()) return null;
  if (response.status === 404) {
    homeExplorerCard.hidden = true;
    return;
  }
  homeExplorerCard.hidden = false;
  const read = response.ok ? readExplorerPage(reply) : null;
  if (read === null) {
    homeExplorerList.replaceChildren();
    homeExplorerAll.hidden = true;
    homeExplorerLooks.textContent = "";
    homeExplorerSummary.textContent = response.ok ? "Couldn't read the API's reply." : `Couldn't load what's out there: ${isObject(reply) && typeof reply.error === "string" ? reply.error : `the API replied ${response.status}`}.`;
    return false;
  }
  const page = read.page;
  devicesApp.heard = page.devices;
  if (devicesApp.page !== null) drawDevicesApp();
  const found = page.lastLooked === null ? "" : `${page.counts.devices} ${page.counts.devices === 1 ? "device" : "devices"} answered, ${page.counts.couldUse} the hub could use. `;
  const looked = lookedWords(page, Date.now());
  const calm = page.lastLooked !== null && Object.values(page.looks).every((look) => look.state === "ok" && !look.cut);
  const lead = calm ? looked.indexOf(".") + 1 : looked.length;
  homeExplorerLooks.textContent = looked.slice(lead).trim();
  homeExplorerSummary.textContent = `${found}${looked.slice(0, lead)}${page.guest ? " Guest mode: no addresses." : ""}${page.more > 0 ? ` ${page.more} more not listed.` : ""}`;
  heardThere = page.devices;
  drawHeardThere();
}

function drawHeardThere() {
  const shown = heardAll.shown(heardThere);
  homeExplorerList.replaceChildren(...(shown.length === 0 ? [listItem("Nothing heard yet.")] : shown.map(homeExplorerItem)));
}

/**
 * @param {import("./wall-explorer.js").HeardDevice} device
 * @returns {HTMLLIElement}
 */
function homeExplorerItem(device) {
  const item = document.createElement("li");
  item.className = device.uses[0] === "other" ? "home-heard" : "home-heard useful";
  const name = document.createElement("strong");
  name.textContent = device.name;
  const uses = document.createElement("span");
  uses.className = "small";
  uses.textContent = ` ${device.uses.map((use) => useWords[use]).join(", ")}`;
  const note = document.createElement("p");
  note.className = "small";
  note.textContent = device.ip === null ? device.note : `${device.note} \u00b7 ${device.ip}`;
  const services = document.createElement("ul");
  services.className = "home-heard-services small";
  services.append(...device.services.map((service) => listItem(serviceLine(service))));
  item.append(name, uses, note, services);
  return item;
}

async function loadDevices() {
  /** @type {Response} */
  let response;
  /** @type {unknown} */
  let reply;
  try {
    response = await fetch("/api/auth/sessions");
    reply = await response.json().catch(() => null);
  } catch {
    devicesNotLoaded("Couldn't reach the API.");
    return false;
  }
  if (response.status === 401) {
    devicesLoggedOut();
    return;
  }
  if (!response.ok) {
    devicesNotLoaded(`Couldn't load the devices logged in: ${isObject(reply) && typeof reply.error === "string" ? reply.error : `the API replied ${response.status}`}.`);
    return false;
  }
  const sessions = sessionsFrom(reply);
  if (sessions === null) {
    devicesNotLoaded("Couldn't read the API's reply.");
    return false;
  }
  clearLoad(devicesStatus);
  securitySeen.logins = sessions.length;
  glanceSeen.logins = sessions.length;
  drawGlance(securityGlance, glanceSeen);
  showSecurity();
  devicesList.replaceChildren(...(sessions.length === 0 ? [listItem("No devices are logged in.")] : sessions.map(deviceItem)));
  devicesOthers.hidden = othersCount(sessions) === 0;
}

/**
 * @param {Response} response
 * @returns {Promise<string>}
 */
async function apiError(response) {
  /** @type {unknown} */
  const body = await response.json().catch(() => null);
  return isObject(body) && typeof body.error === "string" ? body.error : `the API replied ${response.status}`;
}

/**
 * @param {import("./devices-card.js").LoginSession} session
 * @param {HTMLButtonElement} button
 */
async function logOutDevice(session, button) {
  button.disabled = true;
  devicesStatus.textContent = "";
  try {
    const response = await fetch(`/api/auth/sessions/${encodeURIComponent(session.id)}`, { method: "DELETE" });
    const next = afterLogOut(response.status, session.current);
    if (next === "login") {
      devicesLoggedOut();
      if (session.current) {
        closeTalk();
        typeBox.forget();
        emailPage.forget();
        dropWifi();
      }
      return;
    }
    if (next === "reload") {
      await loadDevices();
      return;
    }
    devicesProblem(`Couldn't log it out: ${await apiError(response)}.`);
  } catch {
    devicesProblem("Couldn't reach the API.");
  }
  button.disabled = false;
}

async function logOutOthers() {
  devicesOthers.disabled = true;
  devicesStatus.textContent = "";
  try {
    const response = await fetch("/api/auth/sessions/others", { method: "POST" });
    if (response.status === 401) {
      devicesOthers.disabled = false;
      devicesLoggedOut();
      return;
    }
    if (response.ok) {
      /** @type {unknown} */
      const body = await response.json().catch(() => null);
      const count = isObject(body) && typeof body.count === "number" ? body.count : 0;
      devicesStatus.textContent = loggedOutText(count);
      await loadDevices();
    } else {
      devicesProblem(`Couldn't log the other devices out: ${await apiError(response)}.`);
    }
  } catch {
    devicesProblem("Couldn't reach the API.");
  }
  devicesOthers.disabled = false;
}

/**
 * @param {number} waiting
 * @returns {string}
 */
function waitingText(waiting) {
  if (waiting === 0) return "No notes waiting.";
  return `${waiting} note${waiting === 1 ? "" : "s"} waiting.`;
}

async function loadInbox() {
  const got = await fetchReply("/api/memory/inbox", "Couldn't load the inbox");
  if ("text" in got) {
    inboxText.textContent = got.text;
    return;
  }
  const count = /** @type {InboxCount} */ (got.reply);
  inboxText.textContent = waitingText(count.waiting);
}

/**
 * @param {Features} features
 */
function showExpiry(features) {
  expirySection.hidden = !features.expiryAlerts;
  if (!features.expiryAlerts) glanceSeen.expiring = "off";
  if (features.loginSessions !== true) glanceSeen.logins = "off";
}

async function loadExpiry() {
  const got = await fetchReply("/api/expiry", "Couldn't load the list");
  const list = "text" in got ? null : /** @type {ExpiryList} */ (got.reply);
  glanceSeen.expiring = list === null ? "unread" : list.guest === true || modeSeen === "guest" ? "guest" : list.items;
  drawGlance(securityGlance, glanceSeen);
  if ("text" in got) {
    sayExpiring(expiryList, got.text);
    return false;
  }
  if (list === null || list.items.length === 0) sayExpiring(expiryList, list?.guest === true ? hiddenWords.guest : "Nothing on the list.");
  else drawExpiring(expiryList, list.items);
}

/**
 * @param {Features} features
 */
function showWatchers(features) {
  watchersSection.hidden = !features.watchers;
}

/**
 * @param {Watcher} watcher
 * @returns {HTMLElement}
 */
function watcherItem(watcher) {
  const what = `${watcher.what[0].toUpperCase()}${watcher.what.slice(1)}`;
  const state = watcher.waitingToSend ? "; it happened, and the notification will be tried again" : watcher.lastCheck?.ok === false ? "; the last check couldn't read it" : "";
  const item = wordsIn("li", "row", "");
  const words = wordsIn("span", "row-words", "");
  words.append(wordsIn("span", "door-name", what), wordsIn("span", "row-sub", `until ${reminderTime(new Date(watcher.expiresAt), new Date())}${state}`));
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = "Cancel";
  button.setAttribute("aria-label", `Cancel: ${what}`);
  button.addEventListener("click", () => cancelWatcher(watcher, button));
  item.append(words, button);
  return item;
}

async function loadWatchers() {
  const got = await fetchReply("/api/watchers", "Couldn't load what's being watched");
  if ("text" in got) {
    watchersList.replaceChildren(wordsIn("li", "row", got.text));
    return false;
  }
  const list = /** @type {WatcherList} */ (got.reply);
  watchersList.replaceChildren(...(list.watchers.length === 0 ? [wordsIn("li", "row", "Nothing. Ask Claude or Jarvis to tell you when something happens.")] : list.watchers.map(watcherItem)));
}

/**
 * @param {string} text
 */
function watcherWrong(text) {
  watchersList.querySelector(".watchers-wrong")?.remove();
  const line = listItem("");
  line.className = "row watchers-wrong";
  watchersList.prepend(line);
  sayWrong(line, text);
}

/**
 * @param {Watcher} watcher
 * @param {HTMLButtonElement} button
 */
async function cancelWatcher(watcher, button) {
  button.disabled = true;
  try {
    const response = await fetch(`/api/watchers/${encodeURIComponent(watcher.id)}`, { method: "DELETE" });
    if (response.ok || response.status === 404) {
      await loadWatchers();
      return;
    }
    /** @type {ApiError | null} */
    const body = await response.json().catch(() => null);
    watcherWrong(`Couldn't cancel it: ${body?.error ?? `the API replied ${response.status}`}.`);
  } catch {
    watcherWrong("Couldn't reach the API.");
  }
  button.disabled = false;
}

/**
 * @param {Features} features
 */
function showCatchUp(features) {
  catchUpSection.hidden = !features.catchUp;
}

/**
 * @param {unknown} reply
 * @returns {reply is CatchUpReport}
 */
function isCatchUpReport(reply) {
  return isObject(reply) && typeof reply.summary === "string" && Array.isArray(reply.repos) && reply.repos.every((repo) => isObject(repo) && typeof repo.repo === "string" && (typeof repo.failed === "string" || (typeof repo.count === "number" && Array.isArray(repo.days))));
}

/**
 * @param {CatchUpRepo} repo
 * @returns {string}
 */
function catchUpText(repo) {
  if (repo.failed !== undefined) return `${repo.repo}: couldn't read it: ${repo.failed}.`;
  const latest = repo.days?.[0]?.commits[0];
  if (latest === undefined) return `${repo.repo}: no commits.`;
  const count = `${repo.more ? "at least " : ""}${repo.count} commit${repo.count === 1 ? "" : "s"}`;
  return `${repo.repo}: ${count}, the latest ${new Date(latest.at).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}: ${latest.message}`;
}

async function loadCatchUp() {
  const got = await fetchReply("/api/catch-up", "Couldn't catch up");
  if ("text" in got) {
    catchUpSummary.textContent = got.text;
    catchUpRepos.replaceChildren();
    return false;
  }
  if (isObject(got.reply) && got.reply.guest === true) {
    catchUpSummary.textContent = hiddenWords.guest;
    catchUpRepos.replaceChildren();
    return true;
  }
  if (!isCatchUpReport(got.reply)) {
    catchUpSummary.textContent = "Couldn't read the API's reply.";
    catchUpRepos.replaceChildren();
    return false;
  }
  catchUpSummary.textContent = got.reply.summary;
  catchUpRepos.replaceChildren(...got.reply.repos.map((repo) => listItem(catchUpText(repo))));
}

/**
 * @param {unknown} reply
 * @returns {reply is ModeNow}
 */
function isModeNow(reply) {
  return isObject(reply) && typeof reply.mode === "string" && typeof reply.since === "string" && (reply.until === null || typeof reply.until === "string") && typeof reply.by === "string" && typeof reply.held === "number";
}

/**
 * @param {ModeNow} now
 * @returns {string}
 */
function modeText(now) {
  const time = (/** @type {string} */ iso) => new Date(iso).toLocaleString(undefined, { weekday: "short", hour: "2-digit", minute: "2-digit" });
  const by = now.by === "start" ? "since the API started" : now.by === "schedule" ? "set on a timer" : `set by ${now.by}`;
  const until = now.until === null ? "" : `, until ${time(now.until)}`;
  const held = now.held === 0 ? "" : ` ${now.held} phone alert${now.held === 1 ? " is" : "s are"} held until bedtime ends.`;
  return `${now.mode[0].toUpperCase()}${now.mode.slice(1)} since ${time(now.since)}${until} (${by}).${held}`;
}

/**
 * @param {string} mode
 * @param {string} label
 * @param {boolean} current
 * @returns {HTMLButtonElement}
 */
function modeButton(mode, label, current) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "option";
  button.setAttribute("aria-pressed", String(current));
  const icon = modeIcons[mode];
  if (icon !== undefined) {
    const holder = document.createElement("span");
    holder.setAttribute("aria-hidden", "true");
    holder.innerHTML = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="${icon.colour}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${icon.paths}</svg>`;
    button.append(holder.firstElementChild ?? holder);
  }
  button.append(wordsIn("span", "option-name", label));
  button.disabled = current;
  button.addEventListener("click", () => setMode(mode));
  return button;
}

/**
 * @param {ModeNow} now
 */
function showModeNow(now) {
  const guests = (modeSeen ?? (modeMissed ? null : now.mode)) === "guest";
  modeSeen = now.mode;
  modeNow.textContent = modeText(now);
  modePill.textContent = modeChoices.find(([mode]) => mode === now.mode)?.[1] ?? now.mode;
  modePill.classList.toggle("look", now.mode === "guest");
  if (modeDrawn !== now.mode) modeButtons.replaceChildren(...modeChoices.map(([mode, label]) => modeButton(mode, label, now.mode === mode)));
  modeDrawn = now.mode;
  if (guests !== (now.mode === "guest")) guestsChanged();
  void kept.modeRead();
  finishSpotify();
}

function hushClaude() {
  canvasMode(modeSeen ?? "");
  claudePagesMode(modeSeen ?? "");
}

/** @type {Record<string, string[]>} */
const sheetsBeside = { "modellib-card": ["modellib-sheet", "design-sheet", "pieces-sheet"], "printer-card": ["printer-past-sheet"] };

/**
 * @param {string} card
 */
function hush(card) {
  if (card === "canvas-card") return hushClaude();
  if (card === "studios-card") levels.says("workshop", null);
  if (card === "printer-card") byId("print-says").hidden = true;
  if (card === "making-card") hushMaking();
  const own = /** @type {HTMLDialogElement[]} */ ([...byId(card).querySelectorAll("dialog"), ...(sheetsBeside[card] ?? []).map(byId)]);
  for (const sheet of own) if (sheet.open) sheet.close();
  byId(card).classList.add("hushed");
  forgetTile(card);
}

function readAllAgain() {
  for (const card of [...loadedAt.keys()]) if (card !== "mode") loadedAt.delete(card);
}

function guestsChanged() {
  guestTurns += 1;
  inboxCount = null;
  leads.forget();
  room.forget();
  leadsAt = -leadsEveryMs;
  if (modeSeen === "guest") {
    homeTrain.forget();
    shutTrainMap();
    void kept.forget();
    sheets.closeRead();
    /** @type {HTMLDialogElement} */ (byId("routines-sheet")).close();
    projectsTab.close();
    if (!wandTaken.hidden) wandTakenClose.click();
    if (knownFeatures?.emailReader === true) emailPage.hide("guest");
    if (Array.isArray(glanceSeen.expiring)) glanceSeen.expiring = "guest";
    drawGlance(securityGlance, glanceSeen);
    for (const card of guestCardsOn(knownFeatures ?? {})) if (cardLoads[card].busy?.() !== true) hush(card);
  }
  readAllAgain();
  libraryCard.guestsChanged(modeSeen === "guest");
  dayMapCard.again();
  findBox.again();
  think.guests(modeSeen === "guest");
  recentSheet.guests(modeSeen === "guest");
  if (modeSeen === "guest") hushTalk("guest");
  else unhushTalk("guest");
  refreshHome();
}

const benchDoor = createBenchDoor({ says: (line) => levels.says("benchcam", line, line !== null), ask: (path) => fetch(path), go: () => levels.down({ page: "benchcam", view: null }), busy: () => isBusy(document), now: () => Date.now(), kept: () => window.sessionStorage ?? null });

/** @returns {RequestInit | undefined} */
function healthWait() {
  return hubMisses >= missesGone ? { signal: within(cardWaitMs) } : undefined;
}

/** @param {boolean} answered */
function hubHeard(answered) {
  const before = hubMisses;
  hubMisses = answered || document.hidden ? 0 : before + 1;
  if (document.hidden || (answered ? before < missesGone : hubMisses !== missesGone)) return;
  for (const card of ["ring", ...healthCards]) loadedAt.delete(card);
  if (!answered) leads.serverUnsure();
  leadsAt = -leadsEveryMs;
  refreshHome();
}

/**
 * @param {string} input
 * @param {RequestInit} [init]
 */
async function askHub(input, init) {
  const response = await fetch(input, init).catch(() => null);
  hubHeard(response !== null && response.status < 500);
  if (response === null) throw new Error("the hub didn't answer");
  return response;
}

function watchMode() {
  if (document.hidden) return;
  void kept.askLock(askHub);
  void benchDoor.look();
  loadedAt.delete("mode");
  void loadCard("mode");
}

/**
 * @param {string} text
 */
function noMode(text) {
  modeNow.textContent = text;
  modePill.textContent = "Mode";
  modePill.classList.remove("look");
  modeMissed = true;
}

async function loadMode() {
  const run = modeRun;
  const got = await fetchReply("/api/mode", "Couldn't load the mode");
  if (run !== modeRun) return;
  if ("text" in got) {
    noMode(got.text);
    modeButtons.replaceChildren();
    modeDrawn = null;
    return false;
  }
  if (!isModeNow(got.reply)) {
    noMode("Couldn't read the API's reply.");
    return false;
  }
  showModeNow(got.reply);
}

/**
 * @param {string} mode
 */
async function setMode(mode) {
  modeRun += 1;
  modeDrawn = null;
  modeRefused.hidden = true;
  for (const button of modeButtons.querySelectorAll("button")) button.disabled = true;
  try {
    const response = await fetch("/api/mode", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode, by: "phone" }) });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (response.ok && isModeNow(reply)) {
      modeRun += 1;
      showModeNow(reply);
      if (/** @type {Record<string, unknown>} */ (reply).saved === false) {
        modeRefused.textContent = "It's switched, but the hub couldn't save it, so a restart would forget it.";
        modeRefused.hidden = false;
      } else modeSheet.close();
      return;
    }
    const error = isObject(reply) && typeof reply.error === "string" ? reply.error : `the API replied ${response.status}`;
    modeRefused.textContent = `Couldn't switch the mode: ${error}.`;
  } catch {
    const read = await loadMode();
    if (modeSeen === mode) return modeSheet.close();
    modeRefused.textContent = read === false ? "Couldn't reach the API, so the mode may not have changed." : "Couldn't reach the API, so the mode didn't change.";
    modeRefused.hidden = false;
    return;
  }
  modeRefused.hidden = false;
  await loadMode();
}

/**
 * @param {Features} features
 */
function showDeals(features) {
  for (const id of dealCards) byId(id).hidden = features.deals !== true;
  worthOn = features.dealsPage === true;
  worthBox.hidden = !worthOn;
}

async function loadWorth() {
  if (!worthOn) return;
  /** @type {unknown} */
  let reply;
  try {
    const response = await fetch("/api/deals/page");
    reply = response.ok ? await response.json() : null;
  } catch {
    reply = null;
  }
  if (!isDealPageReply(reply)) {
    worthSummary.textContent = "Couldn't load the deal watcher's page.";
    worthList.replaceChildren();
    worthAll.hidden = true;
    worthSteps.replaceChildren();
    worthWide.textContent = "";
    return false;
  }
  const view = worthCard(reply);
  worthSummary.textContent = view.summary;
  worthLines = worthOrder(view.lines);
  drawWorth();
  worthSteps.replaceChildren(
    ...view.steps.map((one) => {
      const item = document.createElement("li");
      item.textContent = `${one.name}: ${one.text}`;
      return item;
    }),
  );
  worthWide.textContent = view.wide;
}

function drawWorth() {
  worthList.replaceChildren(
    ...worthSeeAll.shown(worthLines).map((one) => {
      const item = document.createElement("li");
      item.className = `worth-line worth-${one.tone}`;
      const name = document.createElement("strong");
      name.textContent = one.name;
      const verdict = document.createElement("span");
      verdict.className = "worth-verdict";
      verdict.textContent = one.verdict;
      const words = document.createElement("span");
      words.className = "worth-words";
      words.textContent = [one.line, one.history, one.why].filter((part) => part !== "").join(" \u00b7 ");
      item.append(name, verdict, words);
      return item;
    }),
  );
}

/**
 * @param {number} count
 * @returns {string}
 */
function formatCount(count) {
  return count.toLocaleString("en-GB");
}

/**
 * @param {string} title
 * @param {string} url
 * @returns {HTMLAnchorElement | string}
 */
function listingLink(title, url) {
  const address = listingAddress(url);
  if (address === null) return title;
  const link = document.createElement("a");
  link.href = address;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.textContent = title;
  return link;
}

/**
 * @param {string} key
 * @param {string} summaryText
 * @param {Node[]} contents
 * @returns {HTMLDetailsElement}
 */
function dealSection(key, summaryText, contents) {
  const section = document.createElement("details");
  section.className = "fold";
  section.open = openDealSections.has(key);
  section.addEventListener("toggle", () => {
    if (section.open) openDealSections.add(key);
    else openDealSections.delete(key);
  });
  const summary = document.createElement("summary");
  summary.textContent = summaryText;
  section.append(summary, ...contents);
  return section;
}

/**
 * @param {Record<string, number> | null} hidden
 * @returns {string}
 */
function hiddenText(hidden) {
  const reasons = Object.entries(hidden ?? {}).filter(([, count]) => count > 0);
  if (reasons.length === 0) return "";
  return `hidden: ${reasons.map(([reason, count]) => `${count} by ${reason}`).join(", ")}`;
}

/**
 * @param {DealSearch} search
 * @returns {HTMLButtonElement}
 */
function lookButton(search) {
  const look = document.createElement("button");
  look.type = "button";
  look.textContent = "Have a look";
  look.setAttribute("aria-label", `Have a look for ${search.name}`);
  look.addEventListener("click", () => {
    levels.view("hunt");
    void hunt.start({ searches: [search.id] });
  });
  return look;
}

/**
 * @param {DealSearch} search
 * @returns {HTMLLIElement}
 */
function dealSearchItem(search) {
  const until = search.snoozedUntil === null ? "until woken" : `until ${new Date(search.snoozedUntil).toLocaleString()}`;
  const parts = [search.snoozed ? `snoozed ${until}` : search.matches === null ? "not checked yet" : `${search.matches} matching`];
  const hidden = hiddenText(search.hidden);
  if (!search.snoozed && hidden !== "") parts.push(hidden);
  if (search.options) parts.push(`options: ${search.options.fitted} fitted, ${search.options.unknown} couldn't tell, ${search.options.unread} not read yet`);
  if (search.problem) parts.push(`problem: ${search.problem}`);
  for (const note of search.notes ?? []) parts.push(`note: ${note}`);
  for (const note of search.health ?? []) parts.push(note.text.replace(/\.$/, ""));
  if (search.callsToday) parts.push(`${search.callsToday} eBay call${search.callsToday === 1 ? "" : "s"} today`);
  const item = listItem(`${search.name}: ${parts.join("; ")}. ${search.why ? `Worth it for: ${search.why}. ` : ""}`);
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = search.snoozed ? "Wake" : "Snooze for a day";
  button.addEventListener("click", () => snoozeDealSearch(search, button));
  item.append(button, " ", lookButton(search));
  /** @type {HTMLUListElement[]} */
  const lists = [];
  const recent = search.lastChecked !== null && Date.now() - Date.parse(search.lastChecked) <= dealsFreshMs;
  if (!search.snoozed && hidden !== "" && recent) {
    const show = document.createElement("button");
    show.type = "button";
    show.textContent = "What was hidden";
    const examples = document.createElement("ul");
    const kept = dealHidden.get(search.id);
    if (kept !== undefined && kept.checked === search.lastChecked) {
      examples.replaceChildren(...kept.lines.map(listItem));
      show.hidden = true;
    }
    show.addEventListener("click", () => showHiddenExamples(search, show, examples));
    item.append(" ", show);
    lists.push(examples);
  }
  if (search.source === "ebay") {
    const count = document.createElement("button");
    count.type = "button";
    count.textContent = "What cuts it";
    count.setAttribute("aria-label", `What cuts ${search.name}`);
    count.dataset.cuts = search.id;
    const cuts = document.createElement("ul");
    cuts.setAttribute("aria-live", "polite");
    cuts.dataset.cuts = search.id;
    count.addEventListener("click", () => showCuts(search.id));
    showCutsState(search.id, count, cuts);
    item.append(" ", count);
    lists.push(cuts);
  }
  item.append(...lists);
  return item;
}

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {string} path
 * @param {string} failing
 * @param {RequestInit} [init]
 * @returns {Promise<{ reply: unknown } | { text: string, status: number }>}
 */
async function fetchReply(path, failing, init = undefined) {
  /** @type {Response} */
  let response;
  /** @type {unknown} */
  let reply;
  try {
    response = await fetch(path, init);
    reply = response.ok ? await response.json() : await response.json().catch(() => null);
  } catch {
    return { text: "Couldn't reach the API.", status: 0 };
  }
  if (response.ok) return { reply };
  const error = isObject(reply) && typeof reply.error === "string" ? reply.error : `the API replied ${response.status}`;
  return { text: `${failing}: ${error}.`, status: response.status };
}

/**
 * @param {string} path
 * @param {string} failing
 * @param {(reply: unknown) => boolean} valid
 * @param {boolean} [reachable]
 * @returns {Promise<{ reply: unknown, at?: string } | { text: string, status: number }>}
 */
async function keptReply(path, failing, valid, reachable = true) {
  const got = reachable && !kept.away ? await fetchReply(path, failing, { signal: within(cardWaitMs) }) : { text: "Couldn't reach the API.", status: 0 };
  if ("reply" in got) {
    if (valid(got.reply)) void kept.keep(path, got.reply);
    return got;
  }
  const old = got.status === 0 ? await kept.read(path) : null;
  return old === null || !valid(old.reply) ? got : old;
}

/**
 * @param {unknown} part
 * @returns {boolean}
 */
function isNamedCount(part) {
  return isObject(part) && typeof part.name === "string" && typeof part.count === "number";
}

/**
 * @param {unknown} reply
 * @returns {reply is DealCuts}
 */
function isDealCuts(reply) {
  if (!isObject(reply) || typeof reply.asWatched !== "number" || !Array.isArray(reply.without) || !isObject(reply.wordsAlone)) return false;
  const alone = reply.wordsAlone;
  const cutsOk = reply.without.every((cut) => isObject(cut) && typeof cut.filter === "string" && typeof cut.total === "number" && Array.isArray(cut.by) && cut.by.every(isNamedCount));
  const last = reply.lastCheck;
  const lastOk = last === undefined || last === null || (isObject(last) && typeof last.at === "string" && typeof last.total === "number" && typeof last.read === "number" && typeof last.complete === "boolean");
  return cutsOk && lastOk && typeof alone.total === "number" && (alone.categoryId === null || typeof alone.categoryId === "string") && Array.isArray(alone.categories) && alone.categories.every(isNamedCount);
}

/**
 * @param {DealCuts} cuts
 * @returns {string[]}
 */
function cutLines(cuts) {
  const lines = [`As it's set: ${formatCount(cuts.asWatched)} listing${cuts.asWatched === 1 ? "" : "s"}`];
  const last = cuts.lastCheck;
  if (last !== undefined && last !== null) lines.push(`At its last check, ${new Date(last.at).toLocaleString()}: ${formatCount(last.total)}`);
  for (const cut of cuts.without) {
    const by = cut.by.length === 0 ? "" : ` (${cut.by.map((part) => `${part.name} ${formatCount(part.count)}`).join(", ")})`;
    lines.push(`Without ${cut.filter}: ${formatCount(cut.total)}${by}`);
  }
  const alone = cuts.wordsAlone;
  const categories = alone.categories.slice(0, 5).map((category) => `${category.name} ${formatCount(category.count)}`).join(", ");
  const where = [alone.categoryId === null ? "" : `mostly in category ${alone.categoryId}`, categories].filter((part) => part !== "");
  lines.push(`Words alone: ${formatCount(alone.total)}${where.length === 0 ? "" : ` (${where.join("; ")})`}`);
  return lines;
}

/**
 * @param {string} id
 * @param {HTMLButtonElement} button
 * @param {HTMLUListElement} list
 */
function showCutsState(id, button, list) {
  const state = dealCuts.get(id);
  button.disabled = state === "counting";
  button.hidden = Array.isArray(state);
  list.replaceChildren(...(state === undefined ? [] : state === "counting" ? [listItem("Counting, which can take half a minute...")] : state.map(listItem)));
}

/**
 * @param {string} id
 * @returns {{ button: HTMLButtonElement, list: HTMLUListElement } | null}
 */
function cutsRow(id) {
  const button = [...dealsSearches.querySelectorAll("button")].find((element) => element.dataset.cuts === id);
  const list = [...dealsSearches.querySelectorAll("ul")].find((element) => element.dataset.cuts === id);
  return button === undefined || list === undefined ? null : { button, list };
}

/**
 * @param {string} id
 */
async function showCuts(id) {
  dealCuts.set(id, "counting");
  const counting = cutsRow(id);
  if (counting !== null) showCutsState(id, counting.button, counting.list);
  const got = await fetchReply(`/api/deals/searches/${encodeURIComponent(id)}/cuts`, "Couldn't count them", { signal: within(askMostMs) });
  const lines = "text" in got ? got.text : isDealCuts(got.reply) ? cutLines(got.reply) : "Couldn't read the API's reply.";
  if (Array.isArray(lines)) dealCuts.set(id, lines);
  else dealCuts.delete(id);
  const row = cutsRow(id);
  if (row === null) return;
  showCutsState(id, row.button, row.list);
  if (!Array.isArray(lines)) row.list.replaceChildren(listItem(lines));
}

/**
 * @param {DealSearch} search
 * @param {HTMLButtonElement} button
 * @param {HTMLUListElement} examples
 */
async function showHiddenExamples(search, button, examples) {
  button.disabled = true;
  try {
    const response = await fetch(`/api/deals/searches/${encodeURIComponent(search.id)}/hidden`);
    if (!response.ok) {
      /** @type {ApiError | null} */
      const body = await response.json().catch(() => null);
      examples.replaceChildren(listItem(`Couldn't load them: ${body?.error ?? `the API replied ${response.status}`}.`));
      button.disabled = false;
      return;
    }
    /** @type {DealHidden} */
    const found = await response.json();
    const reasons = Object.entries(found.examples);
    const lines = reasons.length === 0 ? ["Nothing hidden at the last check."] : reasons.map(([reason, titles]) => `By ${reason} (${found.hidden[reason] ?? titles.length}): ${titles.join(" | ")}`);
    dealHidden.set(search.id, { checked: search.lastChecked, lines });
    examples.replaceChildren(...lines.map(listItem));
    button.hidden = true;
  } catch {
    examples.replaceChildren(listItem("Couldn't reach the API."));
    button.disabled = false;
  }
}

/**
 * @param {DealSearch} search
 * @param {HTMLButtonElement} button
 */
async function snoozeDealSearch(search, button) {
  button.disabled = true;
  const path = `/api/deals/searches/${encodeURIComponent(search.id)}/${search.snoozed ? "wake" : "snooze"}`;
  try {
    const response = search.snoozed
      ? await fetch(path, { method: "POST" })
      : await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ hours: 24 }) });
    if (response.ok) {
      await loadDeals();
      return;
    }
    /** @type {ApiError | null} */
    const body = await response.json().catch(() => null);
    dealsStatus.textContent = `Couldn't ${search.snoozed ? "wake" : "snooze"} ${search.name}: ${body?.error ?? `the API replied ${response.status}`}.`;
  } catch {
    dealsStatus.textContent = "Couldn't reach the API.";
  }
  button.disabled = false;
}

/**
 * @param {string[]} names
 * @returns {HTMLElement[]}
 */
function leftOutSection(names) {
  if (names.length === 0) return [];
  const list = document.createElement("ul");
  list.replaceChildren(...names.map(listItem));
  return [dealSection("left-out", `Left out: ${names.length} search${names.length === 1 ? "" : "es"} over the most there can be`, [list])];
}

/**
 * @param {DealSearch[]} searches
 * @param {boolean} unread
 * @returns {HTMLElement[]}
 */
function searchSections(searches, unread) {
  const on = searches.filter((search) => search.on);
  const sections = byPartType(on).map(([type, found]) => {
    const list = document.createElement("ul");
    list.replaceChildren(...found.map(dealSearchItem));
    const trouble = found.filter((search) => search.problem || (search.notes ?? []).length > 0 || (search.health ?? []).length > 0).length;
    return dealSection(`searches:${type}`, `${partTypeName(type)}: ${found.length} search${found.length === 1 ? "" : "es"}${trouble > 0 ? `, ${trouble} with a problem or note` : ""}`, [list]);
  });
  const all = dealSection("searches", searchesTitle(on.length, unread), sections);
  const needing = on.filter((search) => !search.snoozed).map((search) => ({ search, notes: (search.health ?? []).filter((note) => note.kind !== "nothingFound") })).filter(({ notes }) => notes.length > 0);
  if (needing.length === 0) return [all];
  const list = document.createElement("ul");
  list.replaceChildren(...needing.map(({ search, notes }) => listItem(`${search.name}: ${notes.map((note) => note.text).join(" ")}`)));
  return [dealSection("health", `Needs a look: ${needing.length} search${needing.length === 1 ? "" : "es"}`, [list]), all];
}

/**
 * @param {DealSearch[]} searches
 * @returns {HTMLElement[]}
 */
function offSections(searches) {
  const off = searches.filter((search) => !search.on);
  if (off.length === 0) return [];
  /** @type {Map<string, DealSearch[]>} */
  const kinds = new Map();
  for (const [group, found] of byPartType(off)) for (const search of found) {
    const name = group === null ? partTypeName(null) : huntKindName(group, search.kind);
    kinds.set(name, [...(kinds.get(name) ?? []), search]);
  }
  const sections = [...kinds].map(([name, found]) => {
    const list = document.createElement("ul");
    list.replaceChildren(...found.map((search) => {
      const item = listItem(`${search.name}. ${search.why ? `Worth it for: ${search.why}. ` : ""}`);
      item.append(lookButton(search));
      return item;
    }));
    return dealSection(`off:${name}`, `${name}: ${found.length} search${found.length === 1 ? "" : "es"}`, [list]);
  });
  return [dealSection("off", `Switched off: ${off.length} search${off.length === 1 ? "" : "es"}, looked at when you ask`, sections)];
}

/**
 * @param {DealStatus} status
 * @returns {string}
 */
function dealSummary(status) {
  const ran = status.lastRun === null ? "Not checked yet." : `Last checked ${checkedWords(status.lastRun, Date.now())}.`;
  const used = `Today: ${status.callsToday} of ${status.callsPerDay} calls, ${status.alertsToday} of ${status.alertsPerDay} alerts.`;
  const parts = [ran, used];
  if (status.quiet?.now) parts.push(`Quiet hours until ${status.quiet.to}: ${status.quiet.allow === "great" ? "only great deals and ending-soon alerts come through" : "alerts are held"}.`);
  if (status.digest) parts.push(status.digest.sentToday ? `Today's digest has gone; the next is at ${status.digest.at} tomorrow.` : status.digest.skippedToday ? `Today's digest didn't go (quiet hours, or no check in its three hours); the next is at ${status.digest.at} tomorrow.` : `Digest at ${status.digest.at}.`);
  if (status.note !== null) parts.push(status.note);
  return parts.join(" ");
}

/** @type {import("./deals-list.js").DealGroup[]} */
let dealGroups = [];
let dealType = "";
const dealsSeeAll = createSeeAll(byId("deals-all"), { most: listingsFirst, all: (total) => `See all ${total} listings`, redraw: () => drawDealType() });

let sellerAsked = 0;

/**
 * @param {import("./deals-list.js").FoundListing} found
 */
async function readSeller({ source, listing }) {
  sellerAsked += 1;
  const asked = sellerAsked;
  const more = byId("deal-more");
  more.hidden = source !== "ebay" || typeof listing.id !== "string";
  if (more.hidden) return;
  more.textContent = "Reading what the seller wrote...";
  const got = await fetchReply(`/api/deals/listing/${encodeURIComponent(/** @type {string} */ (listing.id))}`, "Couldn't read what the seller wrote");
  if (asked !== sellerAsked) return;
  const facts = "text" in got ? null : sellerFacts(got.reply);
  more.textContent = "text" in got ? got.text : facts === null ? "Couldn't read what the seller wrote: the API's reply was odd." : facts.length === 0 ? "The seller wrote nothing more." : "";
  more.hidden = more.textContent === "";
  if (facts !== null) byId("deal-facts").append(...facts.map(listItem));
}

/**
 * @param {{ title: string, facts: { words: string, link: string | null }[], link: string | null }} view
 * @param {HTMLElement} from
 * @param {string} opens
 */
function showDeal(view, from, opens) {
  sellerAsked += 1;
  byId("deal-more").hidden = true;
  byId("deal-title").textContent = view.title;
  byId("deal-facts").replaceChildren(...view.facts.map(({ words, link }) => {
    const fact = listItem(link === null ? words : "");
    if (link !== null) fact.append(Object.assign(document.createElement("a"), { href: link, target: "_blank", rel: "noopener noreferrer", textContent: words }));
    return fact;
  }));
  const open = /** @type {HTMLAnchorElement} */ (byId("deal-open"));
  open.textContent = opens;
  open.hidden = view.link === null;
  if (view.link !== null) open.href = view.link;
  byId("deal-no-link").hidden = view.link !== null;
  sheets.open(/** @type {HTMLDialogElement} */ (byId("deal-sheet")), from);
}

/**
 * @param {import("./deals-list.js").FoundListing} found
 * @returns {HTMLLIElement}
 */
function listingRow(found) {
  const view = listingView(found);
  const item = document.createElement("li");
  const button = document.createElement("button");
  button.type = "button";
  button.className = "row door";
  const words = wordsIn("span", "row-words", "");
  words.append(wordsIn("span", "door-name", view.title), wordsIn("span", "row-sub", view.sub));
  const side = wordsIn("span", "row-side", "");
  side.append(wordsIn("span", "row-price", view.price));
  if (view.pill !== null) side.append(wordsIn("span", view.pill.quiet ? "pill quiet-pill" : "pill", view.pill.text));
  button.append(words, side);
  button.addEventListener("click", () => {
    showDeal({ ...view, facts: view.facts.map((words) => ({ words, link: null })) }, button, "Open the listing");
    void readSeller(found);
  });
  item.append(button);
  return item;
}

function drawDealType() {
  const types = typesFound(dealGroups);
  const chosen = types.find((type) => type.id === dealType) ?? types[0];
  dealsType.hidden = types.length === 0;
  dealsType.textContent = chosen === undefined ? "" : `Part type: ${chosen.name}`;
  const shown = chosen === undefined ? [] : dealsSeeAll.shown(chosen.read);
  if (chosen === undefined) dealsSeeAll.shown([]);
  dealsList.replaceChildren(...shown.map(listingRow));
  const more = chosen === undefined ? 0 : chosen.count - chosen.read.length;
  const count = chosen === undefined ? "" : `${chosen.count} ${chosen.count === 1 ? "listing" : "listings"}${more > 0 ? `, and the hub sends the first ${chosen.read.length}` : ""}.`;
  const none = dealGroups.filter((group) => group.count === 0).map((group) => group.name);
  dealsTypeNote.textContent = dealGroups.length === 0 ? "Nothing checked in the last six hours." : [count, none.length === 0 ? "" : `No matches: ${none.join(", ")}.`].filter((part) => part !== "").join(" ");
}

dealsType.addEventListener("click", () => {
  const types = typesFound(dealGroups);
  sheets.pick(dealsType, {
    title: "Part type",
    options: types.map((type) => ({ id: type.id, name: type.name, note: String(type.count) })),
    chosen: types.find((type) => type.id === dealType)?.id ?? types[0]?.id ?? null,
    picked: (id) => {
      dealType = id;
      dealsSeeAll.fewer();
      drawDealType();
    },
  });
});

async function loadDeals() {
  const [statusGot, matchesGot, searchesGot] = await Promise.all([fetchReply("/api/deals/status", dealsFailing), fetchReply(`/api/deals/matches?most=${dealsReadPerSearch}`, dealsFailing), fetchReply("/api/deals/searches", dealsFailing)]);
  const failed = "text" in statusGot ? statusGot.text : "text" in matchesGot ? matchesGot.text : null;
  dealsStatus.textContent = failed ?? "";
  if (failed !== null || "text" in statusGot || "text" in matchesGot) {
    dealGroups = [];
    for (const box of [dealsBest, dealsList, dealsSearches]) box.replaceChildren();
    dealsSeeAll.shown([]);
    dealsType.hidden = true;
    dealsBestNone.hidden = true;
    dealsTypeNote.textContent = "";
    dealsSummary.textContent = "";
    return false;
  }
  dealGroups = /** @type {import("./deals-list.js").DealGroup[]} */ (matchesGot.reply);
  const status = /** @type {DealStatus} */ (statusGot.reply);
  const searches = "text" in searchesGot || !Array.isArray(searchesGot.reply) ? null : /** @type {DealSearch[]} */ (searchesGot.reply);
  dealsSearches.replaceChildren(...leftOutSection(status.leftOut ?? []), ...searchSections(searches ?? [], searches === null || unreadList(status.problems)), ...offSections(searches ?? []));
  if (searches !== null) hunt.searches(searches);
  else loadedAt.delete("deals");
  dealsStatus.textContent = status.problems.map((problem) => problem.message).join(" ");
  dealsSummary.textContent = dealSummary(status);
  const best = bestDeals(dealGroups);
  dealsBest.replaceChildren(...best.map(listingRow));
  dealsBestNone.hidden = best.length > 0;
  dealsBestNone.textContent = dealGroups.length === 0 ? "Nothing checked in the last six hours." : "Nothing under its guide price right now.";
  drawDealType();
}

const ideas = createIdeas({ fetchReply, pick: sheets.pick, show: (idea, from) => showDeal(idea, from, "Search eBay for it") });
const hunt = createHunt({ fetchReply, row: listingRow, fold: dealSection, pick: sheets.pick, showing: () => !document.hidden && !dashboard.hidden && levels.now().page === "deals" && levels.now().view === "hunt" });

byId("deals-why").addEventListener("click", () => sheets.open(/** @type {HTMLDialogElement} */ (byId("explain-sheet")), byId("deals-why")));

checkDealsButton.addEventListener("click", async () => {
  checkDealsButton.disabled = true;
  dealsStatus.textContent = "Checking...";
  try {
    const response = await fetch("/api/deals/check", { method: "POST" });
    if (response.ok) {
      /** @type {DealCheck} */
      const result = await response.json();
      await loadDeals();
      const trouble = dealsStatus.textContent;
      void loadWorth();
      const failed = result.failed === 0 ? "" : `, ${result.failed} failed`;
      const unsent = result.unsent ? " Some alerts couldn't be sent and will be tried again." : "";
      dealsStatus.textContent = `Checked ${result.checked} search${result.checked === 1 ? "" : "es"}${failed}, ${result.alerts} alert${result.alerts === 1 ? "" : "s"} sent.${unsent}${trouble === "" ? "" : ` ${trouble}`}`;
    } else {
      /** @type {ApiError | null} */
      const body = await response.json().catch(() => null);
      dealsStatus.textContent = `Couldn't check: ${body?.error ?? `the API replied ${response.status}`}.`;
    }
  } catch {
    dealsStatus.textContent = "Couldn't reach the API.";
  }
  checkDealsButton.disabled = false;
});

/**
 * @param {unknown} reply
 * @returns {reply is DealExplained}
 */
function isDealExplained(reply) {
  if (!isObject(reply) || !isObject(reply.item) || !Array.isArray(reply.searches)) return false;
  const item = reply.item;
  const searchesOk = reply.searches.every((search) => isObject(search) && typeof search.name === "string" && typeof search.says === "string" && Array.isArray(search.reasons) && search.reasons.every((reason) => isObject(reason) && typeof reason.text === "string"));
  return searchesOk && typeof item.title === "string" && typeof item.url === "string" && typeof item.total === "number";
}

/**
 * @param {DealExplained} explained
 * @returns {HTMLLIElement[]}
 */
function explainedItems(explained) {
  const listing = explained.item;
  const first = document.createElement("li");
  first.append(listingLink(listing.title, listing.url));
  const details = [formatMoney(listing.total)];
  if (listing.condition) details.push(listing.condition);
  if (listing.inStock === false) details.push("sold out");
  if (listing.country && listing.country !== "GB") details.push(`in ${listing.country}`);
  first.append(`: ${details.join(", ")}`);
  const items = [first];
  if (typeof listing.note === "string" && listing.note !== "") items.push(listItem(listing.note));
  for (const search of explained.searches) {
    const option = typeof search.option === "string" ? ` (at option: ${search.option})` : "";
    const state = search.on === false ? " (switched off)" : search.snoozed === true ? " (snoozed)" : "";
    const alert = typeof search.alert === "string" && search.alert !== "" ? ` ${search.alert}` : "";
    const item = listItem(`${search.name}${option}${state}: ${search.says}${alert}`);
    if (search.reasons.length > 0) {
      const reasons = document.createElement("ul");
      reasons.replaceChildren(...search.reasons.map((reason) => listItem(`${reason.by === "eBay" ? "eBay" : "Watcher"}: ${reason.text}`)));
      item.append(reasons);
    }
    items.push(item);
  }
  if (explained.searches.length === 0) items.push(listItem("None of the searches have words from its title."));
  const about = document.createElement("small");
  about.textContent = explained.about;
  const last = document.createElement("li");
  last.append(about);
  items.push(last);
  return items;
}

/**
 * @param {string} typed
 * @returns {string | null}
 */
function pairingCode(typed) {
  const code = typed.replace(/\s+/g, "");
  return /^\d{6}$/.test(code) ? code : null;
}

function tickPairOpen() {
  const seconds = pairOpenSeconds(pairOpenState.until, Date.now());
  pairOpenStatus.textContent = pairOpenLine(seconds);
  if (seconds > 0 || pairOpenState.timer === null) return;
  clearInterval(pairOpenState.timer);
  pairOpenState.timer = null;
}

/**
 * @param {unknown} body
 * @returns {boolean}
 */
function showPairOpen(body) {
  const view = readPairOpen(body);
  if (view === null) return false;
  pairOpenState.until = view.open ? Date.now() + view.seconds * 1000 : 0;
  if (view.open && pairOpenState.timer === null) pairOpenState.timer = setInterval(tickPairOpen, pairOpenTickMs);
  tickPairOpen();
  pairOpenRefused.textContent = pairRefusedCount(view.refused);
  pairOpenRefused.hidden = view.refused <= 0;
  return true;
}

/**
 * @param {"GET" | "POST"} [method]
 */
async function loadPairOpen(method = "GET") {
  try {
    const response = await fetch("/api/wall/pair/open", { method, cache: "no-store", signal: within(controlMostMs) });
    /** @type {unknown} */
    const body = await response.json().catch(() => null);
    if (response.ok && showPairOpen(body)) return;
    pairOpenStatus.textContent = isObject(body) && typeof body.error === "string" ? body.error : `The API replied ${response.status}.`;
    return response.status === 403;
  } catch {
    pairOpenStatus.textContent = "Couldn't reach the API.";
    return false;
  }
}

pairOpenButton.addEventListener("click", async () => {
  pairOpenButton.disabled = true;
  await loadPairOpen("POST");
  pairOpenButton.disabled = false;
});

pairForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const code = pairingCode(pairInput.value);
  if (code === null) {
    pairStatus.textContent = "The code is the 6 digits on the screen.";
    return;
  }
  pairButton.disabled = true;
  pairStatus.textContent = "Pairing...";
  try {
    const response = await fetch("/api/wall/pair/confirm", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }), signal: within(controlMostMs) });
    /** @type {unknown} */
    const body = await response.json().catch(() => null);
    const said = isObject(body) && typeof body.error === "string" ? body.error : `The API replied ${response.status}.`;
    if (response.ok) {
      pairForm.reset();
      pairStatus.textContent = "Paired. The screen shows the wall in a moment.";
    } else pairStatus.textContent = said;
    if (!pairOpenBox.hidden) void loadPairOpen();
  } catch {
    pairStatus.textContent = "Couldn't reach the API.";
  }
  pairButton.disabled = false;
});

explainForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  explainButton.disabled = true;
  explainResult.replaceChildren(listItem("Reading the listing..."));
  const got = await fetchReply(`/api/deals/explain?item=${encodeURIComponent(explainInput.value)}`, "Couldn't explain it");
  explainResult.replaceChildren(...("text" in got ? [listItem(got.text)] : isDealExplained(got.reply) ? explainedItems(got.reply) : [listItem("Couldn't read the API's reply.")]));
  explainButton.disabled = false;
});

const findBox = createFindBox({
  flags: () => knownFeatures,
  gone: () => levels.allGone(),
  searching: () => knownFeatures?.search === true,
  sheets,
  go: (route) => {
    levels.down(route);
    if (route.view !== null) levels.view(route.view);
  },
  leave: (link) => location.assign(link),
  clock: whenWords,
  fetchReply,
});

const menuNeeds = ["studios-card", "lockdown-card", "home-devices", "image-updates"];

function openMenu() {
  places.menu(byId("bar-menu"));
  void loadCards(menuNeeds);
}

/** @param {import("./sections.js").Route} route */
function goTo(route) {
  if (levels.now().page !== route.page) return levels.down(route);
  levels.leaveOvers();
  if (route.view !== null) levels.view(route.view);
}

/**
 * @param {string} tile
 * @param {import("./sections.js").Route} route
 */
function openTile(tile, route) {
  opens.count(`tile:${tile}`);
  levels.down(route, tile);
}

/**
 * @param {import("./sections.js").Route} route
 * @param {import("./levels.js").Move} move
 */
function countShown(route, move) {
  if (move !== "view") opens.count(route.page);
  if (route.view !== null) opens.count(`${route.page}/${route.view}`);
}

async function sendWaiting() {
  if (document.hidden || !opens.waiting()) return;
  await loadCard("mode");
  await opens.flush();
}

/**
 * @param {Record<string, number>} counts
 * @returns {Promise<number | null>}
 */
async function sendOpens(counts) {
  const response = await fetch("/api/opens", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ opens: counts }) }).catch(() => null);
  return response?.status ?? null;
}

/**
 * @param {import("./sections.js").Route} route
 * @param {import("./levels.js").Move} move
 */
function pageShown(route, move) {
  if (counting && move !== "up" && move !== "still") countShown(route, move);
  if (route.page !== "parts") stopScan();
  byId("workshop-said").hidden = true;
  if (route.page !== "gadgets") stopGadgets();
  if (route.page === "media" && route.view === "watch" && libraryCard.arrived()) loadedAt.delete("lib-card");
  if (route.page === "media" && route.view === "listen") loadedAt.delete("spotify-card");
  wandTab(route.page === "wall" && route.view === "wand");
  turns.rest();
  places.shown(!counting);
  home.draw();
  tops.shown(route.page);
  refreshHome();
}

/** @type {{ page: string, id: string } | null} */
let opening = null;

/**
 * @param {string} page
 * @returns {Promise<boolean>}
 */
async function pageVisible(page) {
  for (let tries = 0; byId(`page-${page}`).hidden && tries < 40; tries += 1) await new Promise((done) => setTimeout(done, 25));
  return levels.now().page === page && !byId(`page-${page}`).hidden;
}

const openThing = createOpenThing({
  go: (route) => levels.down(route),
  studio: (page, id) => {
    opening = { page, id };
    levels.down({ page, view: null });
  },
  ask: async (url, body) => (await fetch(url, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null))?.status ?? null,
  visible: pageVisible,
  says: (view, words) => {
    const line = byId(view !== "list" ? "workshop-said" : levels.now().view === "list" ? "projects-status" : "making-status");
    line.textContent = words;
    line.hidden = false;
  },
  model: async (id) => {
    await loadCard("modellib-card");
    const read = libraryModelFor(id) !== null || (await loadModelLibrary());
    const model = libraryModelFor(id);
    if (model === null) return read ? "gone" : "unread";
    openLibraryModel(model, null);
    return "open";
  },
  entry: (id) => openLoggedEntry(id),
  repo: (key) => projectsTab.open(key),
  print: async (id) => {
    const logged = await openLoggedPrint(id);
    if (logged === "open") return logged;
    const past = await openPastPrint(id, byId("worklog-card"));
    return past === "gone" ? logged : past;
  },
});

/**
 * @param {string} page
 * @param {string} file
 * @param {boolean} instead
 */
function leaveFor(page, file, instead) {
  opens.count(page);
  const address = `${file}?from=app${opening?.page === page ? `&open=${encodeURIComponent(opening.id)}` : ""}`;
  opening = null;
  if (instead) location.replace(address);
  else location.assign(address);
}

/**
 * @param {string} hash
 */
function linkArrived(hash) {
  const step = onMyWayStep(hash, !dashboard.hidden);
  if (step === "send") sayOnMyWay(onMyWayLate);
  if (step === "later") leaveAsked.onMyWay = true;
  emailAsked.id = emailLinkIn(hash) ?? emailAsked.id;
  if (emailAsked.id !== null) setTimeout(() => void openAskedEmail(), 0);
  const go = shortcutIn(hash);
  if (go === null) return;
  shortcutAsked.go = go;
  if (!dashboard.hidden && knownFeatures !== null) setTimeout(takeShortcut, 0);
}

async function openAskedEmail() {
  const { id, key } = emailAsked;
  if ((id === null && key === null) || dashboard.hidden || knownFeatures?.emailReader !== true || !emailPage.there()) return;
  emailAsked.id = null;
  emailAsked.key = null;
  mailBox.hidden = false;
  if (key !== null) await emailPage.open(key);
  else if (id !== null) await emailPage.reminded(id);
}

/**
 * @param {{ id: string } | { key: string }} asked
 */
function toEmail(asked) {
  Object.assign(emailAsked, { id: null, key: null, ...asked });
  levels.down({ page: "calendar", view: "email" });
  void openAskedEmail();
}

function takeShortcut() {
  const go = shortcutAsked.go;
  shortcutAsked.go = null;
  if (go === "talk" && !talkButton.hidden && talkSheet.hidden) {
    clearTalk();
    const ready = () => readyWords(talkButton.classList.contains("asleep"), !byId("talk-type").hidden);
    const first = ready();
    openTalk(first);
    void loadTalkStatus().then(() => {
      if (talkStatus.textContent === first) talkStatus.textContent = ready();
    });
  }
  if (go === "note" && !openNoteButton.hidden) openNote();
  if (go === "find") findBox.open();
}


function showRing() {
  const face = healthFace(ringState);
  ringArt.replaceChildren(ringPicture(ringState, { size: 46, thick: 23, words: null }));
  ringTitle.textContent = face.title;
  const services = worstFirst(doctorsChecks);
  ringDots.hidden = services.length === 0;
  ringDots.replaceChildren(...services.map((check) => wordsIn("span", `status-dot service-${check.state}`, "")));
  ringWords.textContent = services.length === 0 ? "Tap for details" : servicesWords(services);
  home.clear();
  showHealthCard();
}

function showHealthCard() {
  const face = healthFace(ringState);
  healthRing.replaceChildren(ringPicture(ringState, { size: 96, thick: 12, words: face.count }));
  healthTitle.textContent = face.title;
  healthLine.textContent = face.line;
  const services = worstFirst(doctorsChecks);
  healthServices.hidden = services.length === 0;
  healthServices.replaceChildren(...services.map((check) => {
    const one = document.createElement("span");
    one.className = `service service-${check.state}`;
    one.textContent = check.name;
    return one;
  }));
}

const inboxBoxes = [{ id: "inbox-jarvis", name: "Jarvis and Claude" }, { id: "inbox-shared", name: "Shared things" }];
const inboxPick = byId("inbox-from");
let inboxFrom = "everyone";

function showInboxFrom() {
  const both = knownFeatures?.phoneInbox === true && knownFeatures.shared === true;
  const from = both ? inboxFrom : "everyone";
  inboxPick.hidden = !both;
  inboxPick.textContent = `From: ${inboxBoxes.find((box) => box.id === from)?.name ?? "everyone"}`;
  for (const { id } of inboxBoxes) byId(id).hidden = from !== "everyone" && from !== id;
}

inboxPick.addEventListener("click", () => sheets.pick(inboxPick, {
  title: "Who it's from",
  options: [{ id: "everyone", name: "Everyone" }, ...inboxBoxes],
  chosen: inboxFrom,
  picked: (id) => {
    inboxFrom = id;
    showInboxFrom();
  },
}));

function showSecurity() {
  const line = securityLine(securitySeen);
  levels.says("security", line?.text ?? null, line?.look ?? false);
}

/**
 * @param {Features} features
 */
function showHome(features) {
  knownFeatures = features;
  findPhoneButton.hidden = !features.findPhone;
  trainCard.hidden = !features.trains;
  remindersCard.hidden = features.reminders !== true;
  showListsSection(features.lists === true);
  showPrintListCard((link) => libraryModelFor(link), (model, from) => openLibraryModel(/** @type {any} */ (model), from));
  showDesignSheet(features.modelDesign === true, sheets, { saved: () => loadModelLibrary() });
  showModelLibraryCard(sheets, { found: foundChoices, cameFrom: lastModelRef, printListChanged: () => loadPrintList(), modelsChanged: () => redrawPrintList(), pieces: offerPieces, renders: offerRenders, design: { on: designOn, look: lookDesign, chips: remixChips, open: openDesign } });
  showPiecesSheet(sheets);
  showRendersSheet();
  showLightsCard(features.lights === true);
  showWakeCard(features.lights === true);
  showScenesCard(features.scenes === true, sheets);
  showDoorCard(features.door === true);
  showPrinterCard(features.printer === true, sheets, features.reminders === true);
  showModelsCard(features.models === true, sheets, () => loadPrintList(), { on: designOn, open: (request, button) => openDesign({ request, button }) });
  showSensorsCard(features.sensors === true);
  showGuideCard();
  showGadgetsCard(sheets, () => loadCard("gadgets-card"), features.sensors === true);
  showUpkeepCard(features.printer === true, sheets);
  showFilamentCard(features.printer === true, sheets);
  showWorklogCard(sheets, openPastPrint);
  showMakeCard({ open: openThing, says: (line) => levels.says("workshop", line) });
  showMakingCard({ sheets, open: openThing, kinds: () => pieceKinds.filter((kind) => (kind === "design" ? pageOf("forge") !== null : kind === "robot" ? pageOf("robots") !== null : kind !== "repo" || knownFeatures?.projects === true)) });
  spotifyCard.hidden = features.spotify !== true;
  projectorCard.hidden = features.projector !== true || features.tvsOnly === true;
  tvsCard.hidden = features.tvs !== true;
  if (features.tvs !== true) projectorOpenHub.hidden = true;
  castCard.hidden = features.cast !== true;
  if (features.cast === true) showCastWays();
  showPhrases(features.phrases === true, sheets);
  showRoutines(features.routines === true, sheets);
  showCountdowns(features.countdowns === true, sheets);
  showChanges(features.talk === true, followTalk);
  byId("talk-recent").hidden = features.talk !== true;
  showCantDo(features.phoneInbox === true);
  showPatches(true);
  showInbox(features.phoneInbox === true, sheets, (count) => {
    inboxCount = count;
    levels.label("jarvis/inbox", count === 0 ? null : `Inbox ${count}`);
  });
  showInboxFrom();
  showSharedCard(features.shared === true);
  showTrackpad(features.trackpad === true);
  showNunchuk(features.driveMode === true, { tabs: tabIds, tab: () => pageOf(levels.now().page)?.tab ?? "home", toTab: levels.tab, up: levels.up, wall: () => levels.now().page === "wall", menu: openMenu });
  nunchukSlot.show(cardOn("nunchuk-card", features));
  showRobotSign(features.jarvisDrives === true, () => goTo({ page: "drive", view: null }));
  showBins(features.bins === true);
  showDeckbuilder(features.deckbuilder === true, sheets);
  showParts(features.parts === true, sheets);
  showPartsBox(features.parts === true && features.talkPhoto === true, () => void loadParts());
  showCanvasCard(features.canvas === true);
  showClaudePages(features.canvasPages === true, levels.over);
  showBoardCard(features.stationBoards === true, sheets, (read) => cardRead("board-card", read));
  showDeliveries(features.deliveries === true);
  showTrainExplorer(features.trainExplorer === true);
  showTrainJourneys(features.trainJourneys === true);
  showJourneysDiagram(features.trainJourneys === true && features.trainDiagram === true);
  showTrainShare(features.trainShare === true);
  showTrainMap(features.trainMap === true, sheets);
  showLeavePlan(features.leavePlan === true);
  todayCard.hidden = features.events !== true;
  commuteCard.hidden = features.commute !== true;
  if (features.morning !== true) morningCard.hidden = true;
  talkButton.hidden = features.talk !== true;
  wandAsk.hidden = features.talk !== true;
  byId("touch-wall").hidden = features.touch !== true;
  byId("hands-link").hidden = features.hands !== true;
  benchDoor.show(features);
  void benchDoor.look();
  if (features.spotify !== true) nowPlaying.hidden = true;
  const moved = levels.refresh();
  if (!counting) countShown(levels.now(), "tab");
  counting = true;
  if (!keptOnly) takeShortcut();
  if (!keptOnly) openLeftNote();
  finishSpotify();
  if (wand.shown) loadWandState();
  if (!moved) refreshHome();
}

async function loadImageUpdates() {
  const read = await showImageUpdates(byId("image-updates"), true);
  const line = read === null || read === false ? null : updatesLine(read);
  levels.says("updates", line?.text ?? null, line?.look ?? false);
  return read !== false;
}

/** @type {Record<string, string[]>} */
const alsoNeeds = {
  home: [...tiles.flatMap((tile) => tile.cards), "lights-card"],
  day: ["calendar-card"],
  room: ["home-devices"],
  media: ["downloads-card"],
  calendar: ["mail-card"],
  workshop: ["modellib-card"],
  more: ["doctor-card", "alerts-card", "backup-card", "status-card", "lockdown-card", "devices", "image-updates"],
};

/** @typedef {{ every: number, least?: number, load: (tapped: boolean) => unknown, busy?: () => boolean, host?: string }} CardLoad */

/** @type {Record<string, CardLoad>} */
const cardLoads = {
  "ring": { every: 0, load: () => loadCards(healthCards) },
  "morning-card": { every: 0, load: () => loadMorning() },
  "mode": { every: 0, load: () => loadMode(), host: "mode-sheet" },
  "train-card": { every: trainEveryMs, load: () => loadTrain() },
  "board-card": { every: slowEveryMs, load: async () => (await loadCard("mode"), loadBoardNames(modeSeen === "guest")) },
  "lpl-card": { every: slowEveryMs, load: () => loadLeavePlan() },
  "reminders-card": { every: 0, load: () => loadReminders() },
  "lists-section": { every: 0, load: () => loadLists() },
  "lights-card": { every: 0, load: () => loadLights(), busy: lightsBusy },
  "wake-card": { every: 0, load: () => loadWake() },
  "scenes-card": { every: 0, load: () => loadScenes() },
  "door-card": { every: leastEveryMs, load: () => loadDoor() },
  "sensors-card": { every: 60_000, load: () => loadSensors() },
  "guide-card": { every: leastEveryMs, load: () => loadGuide() },
  "gadgets-card": { every: leastEveryMs, load: () => loadGadgets() },
  "nunchuk-card": { every: leastEveryMs, load: () => loadAirMoves() },
  "here-card": { every: hereEveryMs, load: () => loadHere() },
  "calendar-card": { every: calendarEveryMs, load: () => loadCalendar() },
  "mail-card": { every: mailEveryMs, load: () => loadMail() },
  "deliveries-card": { every: deliveriesEveryMs, load: () => loadDeliveries() },
  "daymap-card": { every: 0, load: () => loadDayMap() },
  "today-card": { every: 0, load: () => loadToday() },
  "playtime-card": { every: 0, load: () => loadPlayTime() },
  "commute-card": { every: 0, load: () => loadCommute() },
  "wrapped-card": { every: wrappedEveryMs, load: () => loadWrapped() },
  "projector-card": { every: 0, load: () => loadProjector() },
  "tvs-card": { every: 0, load: () => loadTvs() },
  "cast-card": { every: castEveryMs, load: () => loadCastFound() },
  "phrases-card": { every: 0, load: () => loadPhrases() },
  "routines-card": { every: 0, load: () => loadRoutines() },
  "changes-card": { every: 0, load: () => loadChanges() },
  "bins-card": { every: 0, load: () => loadBins(kept) },
  "countdowns-card": { every: 0, load: () => loadCountdowns() },
  "needs-card": { every: Number.POSITIVE_INFINITY, load: async () => true },
  "inbox-card": { every: 0, load: () => loadPhoneInbox() },
  "shared-card": { every: 0, load: () => loadShared() },
  "cantdo-card": { every: 0, load: () => loadCantDo() },
  "patches-card": { every: 0, load: () => loadPatches() },
  "deckbuilder-card": { every: 0, load: () => loadDeckbuilder() },
  "parts-card": { every: 0, load: () => loadParts() },
  "canvas-card": { every: 0, load: async () => !(await Promise.all([loadCanvasCards(), knownFeatures?.canvasPages === true ? loadClaudePages() : null])).includes(false) },
  "downloads-card": { every: 0, least: downloadsLeastMs, load: () => loadDownloads() },
  "spotify-card": { every: 0, load: () => loadSpotify() },
  "lib-card": { every: 0, load: () => libraryCard.refresh() },
  "library-card": { every: slowEveryMs, load: () => loadLibrary() },
  "doctor-card": { every: statusEveryMs, load: () => loadDoctor() },
  "alerts-card": { every: statusEveryMs, load: () => loadAlerts() },
  "backup-card": { every: statusEveryMs, load: () => loadBackup() },
  "status-card": { every: vitalsLeastMs, least: vitalsLeastMs, load: () => loadServer() },
  "wifi-card": { every: statusEveryMs, load: () => loadWifi() },
  "speed-card": { every: slowEveryMs, load: () => speed.load(), busy: () => speed.busy() },
  "explain-card": { every: statusEveryMs, load: (tapped) => explainer.load(tapped), busy: () => explainer.busy() },
  "lockdown-card": { every: 0, load: () => lockdown.load(), busy: () => lockdown.busy() },
  "devices": { every: statusEveryMs, load: () => loadDevices() },
  "home-devices": { every: statusEveryMs, load: () => loadHomeDevices(true), busy: namingDevice },
  "home-explorer": { every: slowEveryMs, load: () => loadHomeExplorer(), busy: namingDevice },
  "house-map": { every: statusEveryMs, load: () => loadHouseMap(), busy: () => houseCard !== null && houseCard.busy() },
  "expiry": { every: slowEveryMs, load: () => loadExpiry() },
  "catch-up": { every: slowEveryMs, load: () => loadCatchUp() },
  "pair-screen": { every: 0, load: () => (pairOpenBox.hidden ? undefined : loadPairOpen()) },
  "image-updates": { every: slowEveryMs, load: () => loadImageUpdates() },
  "privacy": { every: slowEveryMs, load: () => showPrivacy(byId("privacy"), true, { forgotten: (id) => (id === "app-opens" ? opens.forget() : undefined), phone: kept }) },
  "deals": { every: slowEveryMs, load: () => loadDeals() },
  "deals-hunt": { every: 0, load: async () => (await Promise.all([loadCard("deals"), hunt.load()]))[1] && hunt.known() },
  "deals-ideas": { every: slowEveryMs, load: () => ideas.load() },
  "deals-types": { every: 0, load: () => loadCard("deals") },
  "deals-watching": { every: 0, load: () => loadCard("deals") },
  "deals-worth": { every: slowEveryMs, load: () => loadWorth() },
  "watchers": { every: 0, load: () => loadWatchers() },
  "projects-card": { every: slowEveryMs, load: () => projectsTab.shown(), busy: () => projectsTab.busy() },
  "printlist-card": { every: 0, load: () => loadPrintList() },
  "printer-card": { every: printerEveryMs, load: () => loadPrinter() },
  "models-card": { every: 0, load: () => loadModels() },
  "modellib-card": { every: 0, load: () => loadModelLibrary() },
  "upkeep-card": { every: upkeepEveryMs, load: () => loadUpkeep() },
  "filament-card": { every: filamentEveryMs, load: () => loadFilament() },
  "worklog-card": { every: worklogEveryMs, load: () => loadWorklog() },
  "make-card": { every: makeEveryMs, load: () => loadMaking() },
  "studios-card": { every: makeEveryMs, load: () => loadMake() },
  "making-card": { every: makeEveryMs, load: () => loadMaking() },
  "uses-card": { every: slowEveryMs, load: () => uses.load(knownFeatures ?? {}, levels.allGone()) },
};

/** @type {Set<string>} */
const cardsRead = new Set();

/** @type {WeakMap<HTMLElement, HTMLElement>} */
const loadingLines = new WeakMap();

/**
 * @param {HTMLElement} card
 * @returns {boolean}
 */
function saysNothingYet(card) {
  if (card.closest("#page-home") !== null) return false;
  if (card.hidden) return true;
  return !card.classList.contains("card") && ![...card.querySelectorAll("p, li, span")].some((one) => one.textContent === "Loading..." && one.closest("[hidden]") === null);
}

/**
 * @param {HTMLElement} card
 * @param {boolean} on
 */
function waiting(card, on) {
  card.classList.toggle("waiting", on);
  if (on) card.setAttribute("aria-busy", "true");
  else card.removeAttribute("aria-busy");
  loadingLines.get(card)?.remove();
  if (!on || !saysNothingYet(card)) return;
  const line = wordsIn("p", "small card-loading", "Loading...");
  loadingLines.set(card, line);
  card.after(line);
}

/**
 * @param {string} id
 * @param {boolean} read
 */
function cardRead(id, read) {
  const host = byId(cardLoads[id].host ?? id);
  if (read) {
    readAgain(host);
    return;
  }
  loadedAt.delete(id);
  offerAgain(host, () => {
    opens.count(`again:${id}`);
    return loadCard(id, true);
  });
}

/** @type {Map<string, Promise<unknown>>} */
const loading = new Map();
/** @type {Map<string, number>} */
const reads = new Map();

/**
 * @param {string} id
 * @param {boolean} [tapped]
 * @returns {Promise<unknown>}
 */
async function loadCard(id, tapped = false) {
  const one = cardLoads[id];
  if (one === undefined || knownFeatures === null || cardRules[id]?.(knownFeatures) !== true) return;
  if (!tapped && one.busy?.() === true) return;
  const last = loadedAt.get(id);
  if (last !== undefined && (loading.has(id) || Date.now() - last < Math.max(one.every, one.least ?? leastEveryMs))) return loading.get(id);
  loadedAt.set(id, Date.now());
  const read = readCard(id, one, tapped);
  loading.set(id, read);
  try {
    return await read;
  } finally {
    if (loading.get(id) === read) loading.delete(id);
  }
}

/**
 * @param {string} id
 * @param {CardLoad} one
 * @param {boolean} tapped
 * @returns {Promise<unknown>}
 */
async function readCard(id, one, tapped) {
  const card = byId(id);
  if (!cardsRead.has(id)) waiting(card, true);
  const host = byId(one.host ?? id);
  askingAgain(host, true);
  const turn = guestTurns;
  const mine = (reads.get(id) ?? 0) + 1;
  reads.set(id, mine);
  const read = await one.load(tapped);
  askingAgain(host, false);
  cardsRead.add(id);
  waiting(card, false);
  if (turn !== guestTurns && guestCardsOn(knownFeatures ?? {}).includes(id)) {
    if (modeSeen === "guest") hush(id);
    loadedAt.delete(id);
    return loadCard(id, tapped);
  }
  if (read === null) {
    loadedAt.delete(id);
    return;
  }
  cardRead(id, read !== false);
  if (reads.get(id) === mine && (read !== false || (modeSeen !== null && modeSeen !== "guest" && !modeMissed))) card.classList.remove("hushed");
  if (read === false) {
    if (!levels.isGone(id)) card.hidden = false;
    tileFailed(id);
    return false;
  }
  levels.gone(id, card.hidden === true);
}

/**
 * @param {string[]} ids
 */
async function loadCards(ids) {
  await Promise.all(ids.map((id) => loadCard(id)));
}

const leadsEveryMs = 25_000;
let leadsAt = -leadsEveryMs;

function refreshHome() {
  if (document.hidden || knownFeatures === null || dashboard.hidden) return;
  void loadCard("spotify-card");
  if (knownFeatures.wall === true && Date.now() - leadsAt >= leadsEveryMs) {
    leadsAt = Date.now();
    void leads.read();
  }
  if (knownFeatures.talk === true) loadTalkStatus();
  const { page, view } = levels.now();
  readHeard();
  if (page === "travel" && view === "now" && knownFeatures.trains === true) void homeTrain.load();
  if (page === "workshop" && view === "models") void lookDesign(false);
  if (page === "health") room.look();
  void loadCards(["mode", ...(pageOf(page)?.views.find((one) => one.id === view)?.cards ?? []), ...(alsoNeeds[page] ?? [])]);
}

/**
 * @param {unknown} leg
 * @returns {leg is TrainLeg}
 */
function isTrainLeg(leg) {
  return isObject(leg) && typeof leg.expected === "string" && typeof leg.cancelled === "boolean" && (leg.platform === null || typeof leg.platform === "string") && (typeof leg.leaves === "string" || typeof leg.due === "string");
}

/**
 * @param {unknown} reply
 * @returns {{ to: string, via: unknown, legs: TrainLeg[] } | null}
 */
function trainLegs(reply) {
  if (!isObject(reply) || typeof reply.to !== "string") return null;
  if (Array.isArray(reply.journeys)) return reply.journeys.every(isTrainLeg) ? { to: reply.to, via: reply.via, legs: reply.journeys } : null;
  if (!Array.isArray(reply.departures)) return null;
  const legs = withBuses(reply.departures, reply.busDepartures).map((departure) => (isObject(departure) ? { ...departure, leaves: departure.due } : departure));
  return legs.every(isTrainLeg) ? { to: reply.to, via: null, legs } : null;
}

/** @type {{ to: string, via: unknown, legs: TrainLeg[] } | null} */ let lastTrains = null;
/** @type {import("./leave-card.js").LeaveView | null} */ let lastLeave = null;

async function loadTrain() {
  const office = kept.away ? { status: 0, reply: null } : await fetch("/api/office-days", { cache: "no-store", signal: within(cardWaitMs) }).then(async (response) => ({ status: response.status, reply: /** @type {unknown} */ (await response.json().catch(() => null)) })).catch(() => ({ status: 0, reply: null }));
  trainCard.hidden = !trainCardShown(office.status, office.reply);
  if (trainCard.hidden) {
    offerMyTrain("out", null, "day off");
    onMyWayLate.textContent = "";
    return;
  }
  const leaving = office.status === 0 ? Promise.resolve() : loadLeave();
  const got = await keptReply("/api/trains", "Couldn't load the trains", (reply) => trainLegs(reply) !== null, office.status !== 0);
  const read = "text" in got ? null : trainLegs(got.reply);
  const leg = read?.legs[0];
  const at = "at" in got ? got.at : null;
  trainKept.textContent = at === null ? "" : keptNote(at, Date.now());
  trainKept.hidden = at === null;
  trainTram.hidden = true;
  trainChange.hidden = true;
  trainLater.hidden = true;
  offerMyTrain("out", at === null ? (leg?.leaves ?? null) : null, read === null || at !== null ? "unread" : "none");
  if (read === null || leg === undefined) {
    trainTime.textContent = "-";
    trainTo.textContent = "text" in got ? got.text : read === null ? "Couldn't read the API's reply." : `No trains to ${read.to} listed right now.`;
    trainState.textContent = "";
    if (read === null) lastTrains = null;
    trimTrain();
    if ("text" in got && got.status === 423) {
      tileRead("train-card", { locked: true });
      return;
    }
    if (read === null) return false;
    showTrainTile(read, at);
    return;
  }
  const state = trainStateText(leg);
  rollTo(trainTime, leg.leaves);
  trainTo.textContent = leg.bus === true ? `To ${read.to}, by replacement bus` : leg.platform === null ? `To ${read.to}` : `To ${read.to}, platform ${leg.platform}`;
  rollTo(trainState, state.text);
  trainState.classList.toggle("late", state.late);
  const tram = tramLine(leg);
  trainTram.textContent = tram ?? "";
  trainTram.hidden = tram === null;
  const change = changeLine(read.via, leg);
  trainChange.textContent = change ?? "";
  trainChange.hidden = change === null;
  const later = laterTrains(read.via, read.legs);
  trainLater.hidden = later.length === 0;
  trainLaterList.replaceChildren(...later.map(trainRow));
  await leaving;
  showTrainTile(read, at);
}

/**
 * @param {{ to: string, via: unknown, legs: TrainLeg[] }} read
 * @param {string | null} [at]
 */
function showTrainTile(read, at = null) {
  lastTrains = read;
  trimTrain();
  tileRead("train-card", { ...read, leave: lastLeave }, at);
}

function trimTrain() {
  trainNext.hidden = lastTrains !== null && topSaysIt(lastTrains.legs, lastLeave);
  trainNow.hidden = [trainNext, trainChange, trainTram, trainKept, leaveText, leaveGo].every((one) => one.hidden);
}

/**
 * @param {import("./train-rows.js").TrainRow} one
 * @returns {HTMLLIElement}
 */
function trainRow(one) {
  const item = document.createElement("li");
  item.className = "row train-after";
  const time = document.createElement("span");
  time.className = "row-time";
  time.textContent = one.time;
  const words = document.createElement("span");
  words.className = "row-words";
  words.append(one.where);
  const state = document.createElement("span");
  state.className = one.late ? "pill late" : "pill";
  state.textContent = one.state;
  item.append(time, words, state);
  if (one.change !== null) {
    const change = document.createElement("span");
    change.className = "row-sub";
    change.textContent = one.change;
    item.append(change);
  }
  return item;
}

async function loadLeave() {
  const got = await fetch("/api/trains/leave", { cache: "no-store", signal: within(cardWaitMs) }).then(async (response) => (response.ok ? /** @type {unknown} */ (await response.json().catch(() => null)) : null)).catch(() => null);
  lastLeave = isLeaveView(got) ? got : null;
  if (lastLeave?.state === "stopped" || lastLeave?.state === "done") onMyWayLate.textContent = "";
  const line = lastLeave === null ? null : leaveWithTram(leaveLine(lastLeave), got);
  leaveText.textContent = line ?? "";
  leaveText.hidden = line === null;
  leaveGo.hidden = lastLeave === null || !onMyWayShown(lastLeave);
  trimTrain();
}

/**
 * @param {HTMLElement} [line]
 */
async function sayOnMyWay(line = leaveText) {
  leaveGo.disabled = true;
  const response = await fetch("/api/trains/on-board", { method: "POST" }).catch(() => null);
  leaveGo.disabled = false;
  if (response === null || !response.ok) {
    line.textContent = `Couldn't say you're on your way: ${response === null ? "couldn't reach the API" : `the API replied ${response.status}`}.`;
    line.hidden = false;
    trimTrain();
    return;
  }
  onMyWayLate.textContent = "";
  await loadLeave();
  if (lastTrains !== null) showTrainTile(lastTrains);
}

/**
 * @param {unknown} reminder
 * @returns {reminder is ReminderItem}
 */
function isReminderItem(reminder) {
  return isObject(reminder) && typeof reminder.text === "string" && (reminder.at === null || typeof reminder.at === "string") && (reminder.snoozedTo === null || typeof reminder.snoozedTo === "string");
}

async function loadCommute() {
  if (knownFeatures?.commute !== true) return;
  /** @type {Response} */
  let response;
  try {
    response = await fetch("/api/commute", { cache: "no-store" });
  } catch {
    byId("commute-note").textContent = "Couldn't reach the API.";
    return false;
  }
  if (response.status === 404) {
    commuteCard.hidden = true;
    return;
  }
  const reply = response.ok ? await response.json().catch(() => null) : null;
  const page = isObject(reply) ? { kind: "commute", ...reply } : null;
  if (!isCommutePage(page)) {
    byId("commute-note").textContent = response.ok ? "Couldn't read the API's reply." : `Couldn't load the commute: the API replied ${response.status}.`;
    return false;
  }
  commuteCard.hidden = false;
  const view = commuteShown(page);
  byId("commute-late").textContent = `${view.late} late`;
  byId("commute-summary").textContent = [view.lateOf.replace(/ were late$/, ""), `${view.lost} lost`, view.changes === "" ? "" : `${view.changes} ${view.changesOf}`, view.cancelled].filter((part) => part !== "").join(" \u00b7 ");
  byId("commute-list").replaceChildren(
    ...(view.empty ? [listItem(reply?.damaged === true ? "The hub's file of your journeys is damaged, so none show and none are recorded. It's been left as it is until api/data/commute.json is put right or back from a backup." : "No journeys recorded this month yet.")] : []),
    ...view.rows.slice(0, 5).map((row) => {
      const item = document.createElement("li");
      item.className = `commute-row commute-${row.tone}`;
      const when = document.createElement("span");
      when.className = "commute-when";
      when.textContent = `${row.day}, ${row.way.toLowerCase()}`;
      const state = document.createElement("span");
      state.className = "commute-state";
      state.textContent = row.late;
      const what = document.createElement("span");
      what.className = "commute-what";
      what.textContent = [row.trains, row.change, row.lost].filter((part) => part !== "").join(" \u00b7 ");
      item.append(when, state, what);
      return item;
    }),
  );
  byId("commute-note").textContent = `${page.journeys.length > 5 ? `The list is the last 5 of ${page.journeys.length} journeys. ` : ""}${view.reliable} ${view.note}`;
}

/**
 * @param {{ name: string, now: string }[]} rows
 * @param {number} [count]
 */
function foldPlayed(rows, count = rows.length) {
  byId("playtime-fold").hidden = rows.length === 0;
  byId("playtime-count").textContent = rows.length === 0 ? "" : count === 1 ? "1 game" : `${count} games`;
  byId("playtime-most").textContent = rows.length === 0 ? "" : `${rows[0].name}, ${rows[0].now}`;
}

async function loadPlayTime() {
  if (knownFeatures?.playTime !== true) return;
  /** @type {Response} */
  let response;
  try {
    response = await fetch("/api/playtime", { cache: "no-store" });
  } catch {
    byId("playtime-note").textContent = "Couldn't reach the API.";
    return false;
  }
  if (response.status === 404) {
    playTimeCard.hidden = true;
    return;
  }
  const reply = response.ok ? await response.json().catch(() => null) : null;
  if (isObject(reply) && reply.guest === true) {
    playTimeCard.hidden = false;
    for (const id of ["playtime-total", "playtime-last"]) byId(id).textContent = "";
    byId("playtime-list").replaceChildren();
    foldPlayed([]);
    byId("playtime-note").textContent = hiddenWords.guest;
    tileRead("playtime-card", null);
    return true;
  }
  const page = isObject(reply) ? { kind: "playtime", ...reply } : null;
  if (!isPlayTimePage(page)) {
    byId("playtime-note").textContent = response.ok ? "Couldn't read the API's reply." : `Couldn't load the play time: the API replied ${response.status}.`;
    return false;
  }
  playTimeCard.hidden = false;
  const view = playTimeShown(page);
  tileRead("playtime-card", view.empty ? null : view.total);
  byId("playtime-total").textContent = view.total;
  byId("playtime-last").textContent = [view.lastTotal, view.playing].filter((part) => part !== "").join(" \u00b7 ");
  byId("playtime-list").replaceChildren(
    ...view.rows.map((row) => {
      const item = document.createElement("li");
      item.className = `playtime-row playtime-${row.tone}`;
      const name = document.createElement("span");
      name.className = "playtime-name";
      name.textContent = row.name;
      const minutes = document.createElement("span");
      minutes.className = "playtime-minutes";
      minutes.textContent = row.now;
      const track = document.createElement("span");
      track.className = "playtime-track";
      const last = document.createElement("span");
      last.className = "playtime-bar-last";
      last.style.width = `${row.lastPct}%`;
      const now = document.createElement("span");
      now.className = "playtime-bar-now";
      now.style.width = `${row.nowPct}%`;
      track.append(last, now);
      item.append(name, minutes, track);
      return item;
    }),
    ...(view.more === "" ? [] : [listItem(view.more)]),
  );
  foldPlayed(view.rows, page.week.games.length);
  byId("playtime-note").textContent = [view.empty ? "Nothing played this week or last." : "", view.check].filter((part) => part !== "").join(" ");
}

async function loadCalendar() {
  if (knownFeatures?.calendar !== true) return;
  /** @type {Response} */
  let response;
  /** @type {unknown} */
  let reply;
  try {
    response = await fetch("/api/calendar?days=3");
    reply = await response.json().catch(() => null);
  } catch {
    calendarDays.replaceChildren(calendarLine("Couldn't reach the API."));
    return false;
  }
  if (response.status === 404) {
    calendarBox.hidden = true;
    return;
  }
  calendarBox.hidden = false;
  if (!response.ok || !isCalendarReply(reply)) {
    calendarDays.replaceChildren(calendarLine(isObject(reply) && typeof reply.error === "string" ? `Couldn't load the calendar: ${reply.error}.` : response.ok ? "Couldn't read the API's reply." : `Couldn't load the calendar: the API replied ${response.status}.`));
    return false;
  }
  tileRead("calendar-card", reply);
  const view = calendarCard(reply, Date.now());
  calendarDays.replaceChildren(
    ...view.problems.map((problem) => calendarLine(problem, "calendar-problem")),
    ...(view.empty === "" ? [] : [calendarLine(view.empty)]),
    ...view.days.map((day) => {
      const block = document.createElement("section");
      block.className = "calendar-day";
      const head = wordsIn("h3", "quiet-label", [day.name, day.sub].filter((part) => part !== "").join(" \u00b7 "));
      const list = document.createElement("ul");
      list.className = "rows";
      list.append(...(day.events.length === 0 ? [wordsIn("li", "row", view.none)] : day.events.map(calendarRow)));
      if (day.more !== "") list.append(wordsIn("li", "row small", day.more));
      block.append(head, list);
      return block;
    }),
  );
}

/**
 * @param {import("./calendar-card.js").CardEvent} event
 * @returns {HTMLElement}
 */
function calendarRow(event) {
  const [from, until] = event.when.split(" \u2013 ");
  const item = wordsIn("li", event.past ? "row calendar-past" : "row", "");
  const words = wordsIn("span", "row-words", "");
  words.append(wordsIn("span", "door-name", event.title));
  const sub = [until === undefined ? "" : `until ${until}`, event.where, event.tentative ? "maybe" : ""].filter((part) => part !== "").join(" \u00b7 ");
  if (sub !== "") words.append(wordsIn("span", "row-sub", sub));
  item.append(wordsIn("span", "row-time", from), words);
  if (event.account !== "") item.append(wordsIn("span", "pill plain-pill", event.account));
  return item;
}

/**
 * @param {string} text
 * @param {string} [className]
 * @returns {HTMLElement}
 */
function calendarLine(text, className) {
  const line = document.createElement("p");
  line.className = className ?? "small";
  line.textContent = text;
  return line;
}

async function loadDayMap() {
  if (knownFeatures?.dayMap !== true || dayMapCard.on() === false) return;
  return dayMapCard.load();
}

async function loadWrapped() {
  if (knownFeatures?.wrapped !== true) return;
  if (byId("wrapped-tiles").children.length === 0) {
    wrappedCard.hidden = false;
    byId("wrapped-note").textContent = "Loading...";
  }
  /** @type {Response} */
  let response;
  try {
    response = await fetch("/api/wrapped?places=on", { cache: "no-store" });
  } catch {
    byId("wrapped-note").textContent = "Couldn't reach the API.";
    return false;
  }
  if (response.status === 404) {
    wrappedCard.hidden = true;
    return;
  }
  const reply = response.ok ? await response.json().catch(() => null) : null;
  const page = readWrappedPage(isObject(reply) ? { kind: "wrapped", guest: false, ...reply } : null);
  if (page === null) {
    byId("wrapped-note").textContent = "Couldn't load this card.";
    return false;
  }
  wrappedCard.hidden = false;
  const view = wrappedShown(page);
  byId("wrapped-heading").textContent = view.title;
  byId("wrapped-tiles").replaceChildren(
    ...view.tiles.map((tile) => {
      const item = document.createElement("li");
      item.className = `wrapped-tile wrapped-${tile.id}${tile.off ? " wrapped-off" : ""}`;
      const value = document.createElement("span");
      value.className = "wrapped-value";
      value.textContent = tile.off ? "-" : tile.value;
      const unit = document.createElement("span");
      unit.className = "wrapped-unit";
      unit.textContent = tile.off ? `${tile.unit}: ${tile.words.toLowerCase()}` : tile.unit;
      item.append(value, unit);
      return item;
    }),
  );
  const tops = [view.games[0] === undefined ? "" : `Most played: ${view.games[0].name}, ${view.games[0].value}`, view.places[0] === undefined ? "" : `Most visited: ${view.places[0].name}, ${view.places[0].value}`].filter((one) => one !== "");
  byId("wrapped-tops").replaceChildren(...[...tops, ...view.highlights.slice(0, 1)].map((one) => listItem(one)));
  byId("wrapped-note").textContent = view.waiting;
}

/**
 * @param {string | null} hidden
 */
function clearMail(hidden) {
  mailReply = null;
  mailAccount.hidden = true;
  mailAccount.textContent = "";
  mailList.replaceChildren();
  levels.label("calendar/email", null);
  if (hidden !== null) tileRead("mail-card", { hidden });
}

/**
 * @param {boolean} locked
 */
function hubLocked(locked) {
  if (locked && knownFeatures?.deliveries === true && knownFeatures.emailReader === true) forgetTile("deliveries-card");
  if (locked) for (const card of [...guestCardsOn(knownFeatures ?? {}), "upkeep-card"]) loadedAt.delete(card);
  else readAllAgain();
  emailLocked(locked);
  if (locked) {
    leads.forget();
    recentSheet.hide();
    hushTalk("locked");
  } else unhushTalk("locked");
  refreshHome();
}

/**
 * @param {boolean} locked
 */
function emailLocked(locked) {
  if (knownFeatures?.mail !== true || knownFeatures.emailReader !== true) return;
  if (locked) return emailPage.hide("locked");
  loadedAt.delete("mail-card");
  refreshHome();
}

async function loadMail() {
  if (knownFeatures?.mail !== true) return;
  const may = await emailPage.load(knownFeatures.emailReader === true);
  if (may === "open") void openAskedEmail();
  if (may !== "open") {
    mailBox.hidden = false;
    return may === "hidden" ? undefined : false;
  }
  /** @type {Response} */
  let response;
  /** @type {unknown} */
  let reply;
  try {
    response = await fetch("/api/mail");
    reply = await response.json().catch(() => null);
  } catch {
    mailList.replaceChildren(calendarLine("Couldn't reach the API."));
    return false;
  }
  if (response.status === 404) {
    mailBox.hidden = true;
    return;
  }
  mailBox.hidden = false;
  if (!response.ok || !isMailReply(reply)) {
    mailAccount.hidden = true;
    levels.label("calendar/email", null);
    mailList.replaceChildren(calendarLine(isObject(reply) && typeof reply.error === "string" ? `Couldn't load the email: ${reply.error}.` : "Couldn't read the API's reply."));
    return false;
  }
  mailReply = reply;
  drawMail();
  tileRead("mail-card", reply);
}

function drawMail() {
  if (mailReply === null) return;
  const view = mailCard(mailReply, mailChosen, Date.now());
  const chosen = view.tabs.find((tab) => tab.chosen);
  mailAccount.hidden = view.tabs.length < 2;
  mailAccount.textContent = chosen === undefined ? "" : mailTabWords(chosen);
  const unread = mailUnread(mailReply);
  levels.label("calendar/email", unread === null || unread === 0 ? null : `Email ${unread}`);
  const list = document.createElement("ul");
  list.className = "rows";
  list.append(
    ...view.lines.map((one) => {
      const item = wordsIn("li", "row", "");
      const what = document.createElement("span");
      what.className = "row-words";
      const from = document.createElement("span");
      from.className = "mail-from";
      from.textContent = one.from;
      const subject = document.createElement("span");
      subject.className = "mail-subject";
      subject.textContent = one.subject;
      what.append(from, subject);
      const when = document.createElement("span");
      when.className = "row-sub";
      when.textContent = one.when;
      item.append(what, when);
      return emailPage.doorTo(view.chosen, one.id, item);
    }),
  );
  if (view.more !== "") list.append(wordsIn("li", "row small", view.more));
  const said = chosen?.badge === "!" && emailPage.askedFor(view.chosen);
  mailList.replaceChildren(
    ...(view.problem === "" || said ? [] : [calendarLine(view.addGmail ? "The hub hasn't been let into this account's Gmail: sign out, then sign in again and tick every box." : view.problem, "calendar-problem")]),
    ...(view.empty === "" ? [] : [calendarLine(view.empty)]),
    ...(view.lines.length === 0 && view.more === "" ? [] : [list]),
  );
  emailPage.foot();
}

async function loadHere() {
  if (knownFeatures?.forecastHere !== true) return;
  /** @type {Response | null} */
  let response = null;
  /** @type {unknown} */
  let reply;
  /** @type {string | null} */
  let at = null;
  try {
    if (kept.away) throw new Error("the hub can't be reached");
    response = await fetch("/api/forecast/here", { signal: within(cardWaitMs) });
    reply = await response.json().catch(() => null);
  } catch {
    const old = await kept.read("/api/forecast/here");
    if (old === null || !isHereReply(old.reply)) {
      hereBody.replaceChildren(calendarLine("Couldn't reach the API."));
      return false;
    }
    ({ reply, at } = old);
  }
  if (response?.status === 404) {
    hereBox.hidden = true;
    return;
  }
  hereBox.hidden = false;
  if (response?.ok === false || !isHereReply(reply)) {
    hereBody.replaceChildren(calendarLine(isObject(reply) && typeof reply.error === "string" ? `Couldn't load the forecast: ${reply.error}.` : "Couldn't read the API's reply."));
    return false;
  }
  if (at === null) void kept.keep("/api/forecast/here", reply);
  tileRead("here-card", reply, at);
  const view = hereCard(reply, Date.now());
  const list = document.createElement("ul");
  list.className = "here-hours";
  list.append(
    ...view.hours.map((one) => {
      const item = document.createElement("li");
      const time = document.createElement("span");
      time.className = "here-time";
      time.textContent = one.time;
      const temp = document.createElement("span");
      temp.className = "here-temp";
      temp.textContent = one.temp;
      const rain = document.createElement("span");
      rain.className = "here-rain";
      rain.textContent = one.rain;
      item.append(time, temp, rain);
      return item;
    }),
  );
  const summary = calendarLine(view.summary, "here-summary");
  hereBody.replaceChildren(
    ...(at === null ? [] : [calendarLine(keptNote(at, Date.now()), "small")]),
    calendarLine(view.where, view.away ? "small here-where here-away" : "small here-where"),
    summary,
    ...(view.hours.length === 0 ? [] : [list]),
    ...(view.why === "" ? [] : [calendarLine(view.why, "small here-why")]),
    ...(view.home === "" ? [] : [calendarLine(view.home, "small")]),
    calendarLine(view.credit, "small here-credit"),
  );
}

/** @type {import("./today.js").TodayView | null} */
let todayView = null;
const todaySeeAll = createSeeAll(byId("today-all"), { most: todayFirst, all: (total) => `See all ${total}`, redraw: () => drawToday() });

function drawToday() {
  if (todayView === null) return;
  todayList.replaceChildren(...todaySeeAll.shown(todayView.rows).map((one) => {
    const item = wordsIn("li", "row", "");
    item.append(wordsIn("span", "row-time row-when", one.time), wordsIn("span", "row-words", one.title));
    return item;
  }));
}

/**
 * @param {string} count
 * @param {string} latest
 * @param {string} earlier
 * @param {boolean} [guest]
 */
function foldToday(count, latest, earlier, guest = false) {
  byId("today-fold").hidden = latest === "";
  todayStatus.hidden = latest !== "" && !guest;
  byId("today-count").textContent = count;
  byId("today-latest").textContent = latest;
  byId("today-earlier").textContent = earlier;
  byId("today-earlier").hidden = earlier === "";
}

async function loadToday() {
  const got = await fetchReply("/api/events/today?most=20", "Couldn't load today");
  const view = "text" in got ? null : todayRows(got.reply, (at) => new Date(at).toLocaleTimeString("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit" }));
  if (view === null) {
    todayStatus.textContent = "text" in got ? got.text : "Couldn't read the API's reply.";
    todayView = null;
    foldToday("", "", "");
    todayList.replaceChildren();
    todaySeeAll.shown([]);
    return false;
  }
  todayStatus.textContent = todayWords(view);
  foldToday(countWords(view), latestWords(view), view.earlier === 0 ? "" : `The last ${view.rows.length} of them.`, view.guest === true);
  todayView = view;
  drawToday();
  tileRead("today-card", "text" in got ? null : got.reply);
}

/**
 * @param {import("./projector-card.js").ProjectorView} view
 */
function showProjector(view) {
  const shows = projectorShows(view);
  projectorState.textContent = projectorLine(view, (at) => new Date(at).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }));
  projectorPower.hidden = !shows.power;
  projectorOn.disabled = view.busy !== null;
  projectorOff.disabled = view.busy !== null;
  projectorPair.hidden = !shows.pair;
  projectorPair.textContent = shows.pairWords;
  projectorCodeForm.hidden = !shows.code;
  projectorForget.hidden = !shows.forget;
  clearTimeout(projectorCheck);
  if (shows.checkAgain) projectorCheck = setTimeout(loadProjector, busyCheckMs);
}

async function loadProjector() {
  const got = await fetchReply("/api/projector", "Couldn't check on the projector");
  if ("text" in got) {
    projectorState.textContent = got.text;
    return false;
  }
  if (!isProjectorView(got.reply)) {
    projectorState.textContent = "Couldn't read the API's reply.";
    return false;
  }
  showProjector(got.reply);
}

/**
 * @param {string} path
 * @param {unknown} body
 * @param {string} failed
 * @returns {Promise<Record<string, unknown> | null>}
 */
async function projectorPost(path, body, failed) {
  const signal = within(tvMostMs);
  try {
    const response = await fetch(`/api/projector${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (!response.ok) {
      projectorState.textContent = `${failed}: ${isObject(reply) && typeof reply.error === "string" ? reply.error : `the API replied ${response.status}`}.`;
      return null;
    }
    return isObject(reply) ? reply : {};
  } catch {
    projectorState.textContent = `${failed}: ${signal.aborted ? "the hub took too long to answer" : "the hub couldn't be reached"}.`;
    return null;
  }
}

/**
 * @param {boolean} on
 */
async function projectorTo(on) {
  projectorOn.disabled = true;
  projectorOff.disabled = true;
  const reply = await projectorPost("/power", { on }, on ? "Couldn't switch it on" : "Couldn't switch it off");
  projectorOn.disabled = false;
  projectorOff.disabled = false;
  if (reply === null) return;
  await loadProjector();
  projectorState.textContent = powerLine(on, reply);
}

/**
 * @param {string} path
 * @param {unknown} body
 * @param {string} failed
 * @param {HTMLElement} state
 * @returns {Promise<Record<string, unknown> | null>}
 */
async function tvPost(path, body, failed, state) {
  const signal = within(tvMostMs);
  try {
    const response = await fetch(`/api/projector/tvs/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (!response.ok) {
      state.textContent = `${failed}: ${isObject(reply) && typeof reply.error === "string" ? reply.error : `the API replied ${response.status}`}.`;
      return null;
    }
    return isObject(reply) ? reply : {};
  } catch {
    state.textContent = `${failed}: ${signal.aborted ? "the hub took too long to answer" : "the hub couldn't be reached"}.`;
    return null;
  }
}

/**
 * @param {string} id
 * @param {string} name
 * @param {"lg" | undefined} kind
 */
function tvRow(id, name, kind) {
  const known = tvRows.get(id);
  if (known !== undefined) return known;
  const row = document.createElement("div");
  row.className = "tvs-row";
  const title = document.createElement("h3");
  title.textContent = tvTitle(name);
  const state = document.createElement("p");
  state.className = "small";
  state.setAttribute("aria-live", "polite");
  const power = document.createElement("div");
  power.className = "projector-buttons";
  const on = document.createElement("button");
  on.type = "button";
  on.textContent = "On";
  const off = document.createElement("button");
  off.type = "button";
  off.textContent = "Off";
  power.append(on, off);
  const open = document.createElement("button");
  open.type = "button";
  open.textContent = "Open the hub";
  const pair = document.createElement("button");
  pair.type = "button";
  const form = document.createElement("form");
  const label = document.createElement("label");
  label.htmlFor = `tvs-code-${id}`;
  label.textContent = `Code on the ${name} TV`;
  const code = document.createElement("input");
  code.id = `tvs-code-${id}`;
  code.maxLength = 6;
  code.autocomplete = "off";
  code.setAttribute("autocapitalize", "characters");
  code.spellcheck = false;
  code.required = true;
  const send = document.createElement("button");
  send.type = "submit";
  send.textContent = "Send";
  form.append(label, code, send);
  const forget = document.createElement("button");
  forget.type = "button";
  forget.className = "plain";
  forget.textContent = "Forget the pairing";
  row.append(title, state, power, open, pair, form, forget);
  tvsList.append(row);
  const parts = { row, state, power, on, off, open, pair, form, code, forget, armedAt: 0, heldUntil: 0 };
  const say = (/** @type {string} */ line) => {
    state.textContent = line;
    parts.heldUntil = Date.now() + tvLineHeldMs;
  };
  const thing = tvThing(name);
  const powerTo = async (/** @type {boolean} */ want) => {
    on.disabled = true;
    off.disabled = true;
    state.textContent = waitingWords(kind, thing, want ? "on" : "off") ?? state.textContent;
    const reply = await tvPost(`${id}/power`, { on: want }, want ? "Couldn't switch it on" : "Couldn't switch it off", state);
    on.disabled = false;
    off.disabled = false;
    if (reply === null) return;
    await loadTvs();
    say(powerLine(want, reply, thing));
  };
  on.addEventListener("click", () => powerTo(true));
  off.addEventListener("click", () => powerTo(false));
  open.addEventListener("click", async () => {
    open.disabled = true;
    state.textContent = waitingWords(kind, thing, "open") ?? state.textContent;
    const reply = await tvPost(`${id}/open`, {}, "Couldn't open the hub", state);
    open.disabled = false;
    if (reply !== null) say(openedWords(reply));
  });
  pair.addEventListener("click", async () => {
    pair.disabled = true;
    if ((await tvPost(`${id}/pair`, {}, "Couldn't start pairing", state)) !== null) await loadTvs();
    pair.disabled = false;
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const typed = code.value.trim();
    state.textContent = "Pairing...";
    const paired = (await tvPost(`${id}/pair/code`, { code: typed }, "Couldn't pair", state)) !== null;
    code.value = "";
    if (paired) {
      await loadTvs();
      say("Paired.");
    }
  });
  forget.addEventListener("click", async () => {
    if (Date.now() - parts.armedAt > forgetConfirmMs) {
      parts.armedAt = Date.now();
      forget.textContent = "Tap again to forget";
      setTimeout(() => (forget.textContent = "Forget the pairing"), forgetConfirmMs);
      return;
    }
    parts.armedAt = 0;
    forget.textContent = "Forget the pairing";
    if ((await tvPost(`${id}/forget`, {}, "Couldn't forget the pairing", state)) !== null) loadTvs();
  });
  tvRows.set(id, parts);
  return parts;
}

async function loadTvs() {
  const got = await fetchReply("/api/projector/tvs", "Couldn't check on the TVs");
  if ("text" in got) {
    tvsState.hidden = false;
    tvsState.textContent = got.text;
    return false;
  }
  if (!isTvsView(got.reply)) {
    tvsState.hidden = false;
    tvsState.textContent = "Couldn't read the API's reply.";
    return false;
  }
  const view = got.reply;
  projectorOpenHub.hidden = !view.openHub;
  const others = otherTvs(view);
  tvsCard.hidden = others.length === 0;
  tvsState.textContent = "";
  tvsState.hidden = true;
  for (const [id, parts] of tvRows) {
    if (!others.some((tv) => tv.id === id)) {
      parts.row.remove();
      tvRows.delete(id);
    }
  }
  let checkAgain = false;
  for (const tv of others) {
    const parts = tvRow(tv.id, tv.name, tv.kind);
    const shows = projectorShows(tv);
    if (tv.busy !== null || Date.now() >= parts.heldUntil) parts.state.textContent = tvLine(tv, (at) => new Date(at).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }));
    parts.power.hidden = !shows.power;
    parts.on.disabled = tv.busy !== null;
    parts.off.disabled = tv.busy !== null;
    parts.open.hidden = !view.openHub || !shows.power;
    parts.open.disabled = tv.busy !== null;
    parts.pair.hidden = !shows.pair;
    parts.pair.textContent = shows.pairWords;
    parts.form.hidden = !shows.code;
    parts.forget.hidden = !shows.forget;
    checkAgain ||= shows.checkAgain;
  }
  clearTimeout(tvsCheck);
  if (checkAgain) tvsCheck = setTimeout(loadTvs, busyCheckMs);
}

/**
 * @param {import("./morning-card.js").MorningView} view
 */
function showMorning(view) {
  const shows = morningShows(view, (at) => at.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" }));
  morningCard.hidden = !shows.shown;
  morningLine.textContent = shows.line;
  morningUp.hidden = !shows.up;
  morningSnooze.hidden = !shows.snooze;
  const nightly = /** @type {{ nightly?: unknown }} */ (view).nightly;
  morningTests.hidden = !isNightlyView(nightly);
  morningTests.textContent = isNightlyView(nightly) ? nightlyShows(nightly).text : "";
}

async function loadMorning() {
  const got = await fetchReply("/api/morning", "Couldn't check the morning");
  if ("text" in got || !isMorningView(got.reply)) {
    morningCard.hidden = true;
    return;
  }
  showMorning(got.reply);
}

/**
 * @param {"up" | "snooze"} action
 */
async function morningSay(action) {
  morningUp.disabled = true;
  morningSnooze.disabled = true;
  try {
    const response = await fetch(`/api/morning/${action}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ by: "phone" }) });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (response.ok && isMorningView(reply)) showMorning(reply);
    else morningLine.textContent = `Couldn't tell the hub: ${isObject(reply) && typeof reply.error === "string" ? reply.error : `the API replied ${response.status}`}.`;
  } catch {
    morningLine.textContent = "Couldn't reach the API.";
  } finally {
    morningUp.disabled = false;
    morningSnooze.disabled = false;
  }
}

/**
 * @param {string} tag
 * @param {string} name
 * @param {string} text
 * @returns {HTMLElement}
 */
function wordsIn(tag, name, text) {
  const element = document.createElement(tag);
  element.className = name;
  element.textContent = text;
  return element;
}

async function loadReminders() {
  const got = await fetchReply("/api/reminders", "Couldn't load the reminders");
  const reply = "text" in got ? null : got.reply;
  const known = isObject(reply) && Array.isArray(reply.reminders) && reply.reminders.every(isReminderItem);
  if ("text" in got || !known) {
    remindersStatus.textContent = "text" in got ? got.text : "Couldn't read the API's reply.";
    remindersList.replaceChildren();
    return false;
  }
  const { reminders } = /** @type {{ reminders: ReminderItem[] }} */ (reply);
  const groups = reminderGroups(reminders, new Date());
  remindersStatus.textContent = [asideWords(reply, "your reminders", "reminders.json", "any you'd set before then are gone and won't go off. New ones work as usual"), groups.length === 0 ? "Nothing coming up." : ""].filter((one) => one !== "").join(" ");
  remindersList.replaceChildren(
    ...groups.map((group) => {
      const box = wordsIn("div", "reminders-group", "");
      const rows = wordsIn("div", "rows", "");
      const list = wordsIn("ul", "rows-in", "");
      list.append(...group.rows.map(reminderRow));
      rows.append(list);
      if (remindersFolding.includes(group.title) && group.rows.length > remindersFirst + 1) rows.append(remindersMore(group.title, list));
      box.append(wordsIn("h3", "quiet-label", group.title), rows);
      return box;
    }),
  );
  tileRead("reminders-card", { reminders, aside: reply.aside });
}

/**
 * @param {string} title
 * @param {HTMLElement} list
 * @returns {HTMLElement}
 */
function remindersMore(title, list) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "see-all";
  const show = () => {
    const open = remindersOpened.has(title);
    [...list.children].forEach((row, index) => (/** @type {HTMLElement} */ (row).hidden = !open && index >= remindersFirst));
    button.textContent = open ? "Show fewer" : `See all ${list.children.length}`;
    button.setAttribute("aria-expanded", String(open));
  };
  button.addEventListener("click", () => {
    if (!remindersOpened.delete(title)) remindersOpened.add(title);
    show();
  });
  show();
  return button;
}

/**
 * @param {import("./reminder-tags.js").ReminderRow} one
 * @returns {HTMLLIElement}
 */
function reminderRow(one) {
  const item = document.createElement("li");
  item.className = "row";
  if (one.time !== "") item.append(wordsIn("span", one.soon ? "row-time row-when soon" : "row-time row-when", one.time));
  const words = wordsIn("span", "row-words", "");
  words.append(wordsIn("span", "door-name", one.text));
  const sub = [one.sub, one.more ?? ""].filter((part) => part !== "").join(" \u00b7 ");
  if (sub !== "") words.append(wordsIn("span", "row-sub", sub));
  if (one.tag !== "") words.append(wordsIn("span", `reminder-tag reminder-tag-${one.tone}`, one.tag));
  item.append(words);
  const { email } = one;
  if (email !== undefined && knownFeatures?.emailReader === true) {
    const open = document.createElement("button");
    open.type = "button";
    open.textContent = "Open";
    open.setAttribute("aria-label", `Open: ${one.text}`);
    open.addEventListener("click", () => toEmail({ id: email }));
    item.append(open);
  }
  const id = one.cancel;
  if (id !== null) {
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.textContent = "Cancel";
    cancel.setAttribute("aria-label", `Cancel: ${one.text}`);
    cancel.addEventListener("click", () => void cancelLater(id, cancel));
    item.append(cancel);
  }
  return item;
}

/**
 * @param {string} id
 * @param {HTMLButtonElement} button
 */
async function cancelLater(id, button) {
  button.disabled = true;
  try {
    const response = await fetch(`/api/reminders/${encodeURIComponent(id)}`, { method: "DELETE" });
    if (response.ok || response.status === 404) {
      await loadReminders();
      return;
    }
    /** @type {ApiError | null} */
    const body = await response.json().catch(() => null);
    sayWrong(remindersStatus, `Couldn't cancel it: ${body?.error ?? `the API replied ${response.status}`}.`);
  } catch {
    sayWrong(remindersStatus, "Couldn't reach the API.");
  }
  button.disabled = false;
}

/**
 * @param {unknown} reply
 * @returns {reply is PlayingNow}
 */
function isPlayingNow(reply) {
  if (!isObject(reply) || typeof reply.playing !== "boolean") return false;
  const item = reply.item;
  const device = reply.device;
  const itemOk = item === null || (isObject(item) && typeof item.name === "string" && Array.isArray(item.by) && item.by.every((name) => typeof name === "string"));
  const deviceOk = device === null || (isObject(device) && typeof device.name === "string");
  return itemOk && deviceOk;
}

/**
 * @param {boolean} paused
 * @param {unknown} progressMs
 * @returns {boolean}
 */
function pausedTooLong(paused, progressMs) {
  try {
    pausedAt = window.localStorage.getItem(pausedAtKey) ?? pausedAt;
  } catch {}
  const place = typeof progressMs === "number" ? String(progressMs) : "";
  const [since, where] = (pausedAt ?? "").split(" ");
  const passed = Date.now() - Number(since);
  if (paused && pausedAt !== null && where === place && passed >= 0) return passed >= pausedBarMs;
  pausedAt = paused ? `${Date.now()} ${place}` : null;
  try {
    if (pausedAt === null) window.localStorage.removeItem(pausedAtKey);
    else window.localStorage.setItem(pausedAtKey, pausedAt);
  } catch {}
  return false;
}

const onListen = () => levels.now().page === "media" && levels.now().view === "listen";

let playingRefused = false;

async function loadSpotify() {
  const [played, read] = await Promise.all([loadPlaying(), onListen() ? spotifySheet.read() : true]);
  if (!read) return false;
  if (playingRefused && onListen() && !spotifySheet.signedOut() && !(await spotifySheet.read())) return false;
  return onListen() && spotifySheet.signedOut() ? undefined : played;
}

function finishSpotify() {
  if (keptOnly || dashboard.hidden || knownFeatures === null) return;
  if (knownFeatures.modes === true && (modeSeen === null || modeSeen === "guest")) return;
  const answer = takeAnswer();
  if (answer === null || knownFeatures.spotify !== true) return;
  if (!onListen()) goTo({ page: "media", view: "listen" });
  void spotifySheet.finish(answer);
}

async function loadPlaying() {
  const got = await fetchReply("/api/spotify/playing", "Couldn't check Spotify");
  playingRefused = "text" in got && got.status === 409;
  if ("text" in got || !isPlayingNow(got.reply)) {
    nowPlaying.hidden = true;
    playingNow = null;
    readHeard();
    spotifyNow.textContent = !("text" in got) ? "Couldn't read what's playing." : got.status === 409 ? "" : got.text;
    return false;
  }
  const playing = got.reply;
  const item = playing.item;
  const words = item === null ? "" : item.by.length === 0 ? item.name : `${item.name} - ${item.by.join(", ")}`;
  nowPlaying.hidden = pausedTooLong(item !== null && !playing.playing, playing.progressMs) || item === null;
  spotifyNow.textContent = item !== null && nowPlaying.hidden ? `Paused: ${words}` : "";
  nowPlaying.classList.toggle("paused", !playing.playing);
  playingPause.setAttribute("aria-label", playing.playing ? "Pause" : "Play");
  playingTitle.textContent = words;
  playingDevice.textContent = playing.device === null ? "" : `On ${playing.device.name}`;
  playingNow = item === null || nowPlaying.hidden ? null : { name: item.name, by: item.by.join(", "), on: playing.playing };
  readHeard();
}

/**
 * @param {"pause" | "play" | "next"} action
 * @param {HTMLButtonElement} button
 */
async function controlPlaying(action, button) {
  button.disabled = true;
  const failed = (/** @type {string} */ why) => createUndoLine(byId("undo-line")).say(`Couldn't ${action === "next" ? "skip" : action}: ${why}.`);
  try {
    const response = await fetch(`/api/spotify/${action}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}", signal: within(controlMostMs) });
    if (!response.ok) {
      /** @type {unknown} */
      const reply = await response.json().catch(() => null);
      failed(isObject(reply) && typeof reply.error === "string" ? reply.error : `the API replied ${response.status}`);
    }
  } catch {
    failed("the hub couldn't be reached");
  }
  button.disabled = false;
  setTimeout(loadPlaying, 600);
}

/**
 * @param {string} text
 */
function sayHome(text) {
  homeStatus.textContent = text;
  clearTimeout(homeSaidTimer);
  homeSaidTimer = setTimeout(() => {
    if (homeStatus.textContent === text) homeStatus.textContent = "";
  }, homeSaidMs);
}

async function findPhone() {
  findPhoneButton.disabled = true;
  const ringing = phoneRingingTimer !== undefined;
  try {
    const response = await fetch(ringing ? "/api/phone/found" : "/api/phone/find", { method: "POST" });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (!response.ok) {
      const error = isObject(reply) && typeof reply.error === "string" ? reply.error : `the API replied ${response.status}`;
      sayHome(`Couldn't ${ringing ? "stop it" : "find the phone"}: ${error}.`);
    } else if (ringing) {
      clearTimeout(phoneRingingTimer);
      phoneRingingTimer = undefined;
      findPhoneButton.setAttribute("aria-label", "Find my phone");
      sayHome("Stopped ringing.");
    } else if (isObject(reply) && typeof reply.seconds === "number") {
      homeStatus.textContent = ringingWords;
      findPhoneButton.setAttribute("aria-label", "Stop ringing");
      phoneRingingTimer = setTimeout(() => {
        phoneRingingTimer = undefined;
        findPhoneButton.setAttribute("aria-label", "Find my phone");
        if (homeStatus.textContent === ringingWords) sayHome("It's stopped ringing.");
      }, reply.seconds * 1000);
    } else {
      sayHome("Sent to the phone.");
    }
  } catch {
    sayHome("Couldn't reach the API.");
  }
  findPhoneButton.disabled = false;
}

for (const button of tabButtons) button.addEventListener("click", () => levels.tab(button.dataset.tab ?? "home"));
byId("bar-home").addEventListener("click", () => levels.tab("home"));
byId("bar-inbox").addEventListener("click", () => goTo({ page: "jarvis", view: "inbox" }));
byId("bar-menu").addEventListener("click", openMenu);
for (const button of document.querySelectorAll(".page-back")) button.addEventListener("click", () => levels.up());

async function loadTalkStatus() {
  const got = await fetchReply("/api/talk/status", "Couldn't check on Jarvis");
  const running = !("text" in got) && isObject(got.reply) && got.reply.jarvis === true;
  talkButton.classList.toggle("asleep", !running);
  talkButton.setAttribute("aria-label", running ? "Hold to talk to Jarvis" : "Hold to talk to Jarvis, who isn't running right now");
  talkNotMe.hidden = !(running && isObject(got.reply) && got.reply.notMe === true);
  thinks = running && isObject(got.reply) && got.reply.thinks === true;
  showThinkButton();
  if (!("text" in got) && isObject(got.reply) && got.reply.thinking === true) think.found();
  if (!("text" in got) && (running || !photoIn.has())) photoIn.offer(running && isObject(got.reply) && got.reply.photos === true);
  if (!("text" in got)) typeBox.offer(running && isObject(got.reply) && got.reply.types === true);
  if (running && isObject(got.reply) && got.reply.taps === true) startTaps();
}

async function sendNotMe() {
  talkNotMe.disabled = true;
  try {
    const response = await fetch("/api/talk/not-me", { method: "POST" });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (response.status !== 202 || !isObject(reply) || typeof reply.id !== "string") {
      talkStatus.textContent = `Couldn't send it: ${isObject(reply) && typeof reply.error === "string" ? reply.error : `the API replied ${response.status}`}.`;
    } else {
      clearTalk();
      talking.id = reply.id;
      talking.since = Date.now();
      talkStatus.textContent = "Waiting for Jarvis to pick it up...";
      talking.pollTimer = setTimeout(pollTalk, talkPollMs);
    }
  } catch {
    talkStatus.textContent = "Couldn't reach the API.";
  }
  talkNotMe.disabled = false;
}

function leaveTalk() {
  talking.again = talking.pollTimer === undefined ? null : talking.id;
  stopTaps();
  stopVoice();
  showPlay();
  if (hold.holding()) talkStatus.textContent = holdWords.loggedOut;
  hold.drop();
  think.away();
}

function backToTalk() {
  think.back();
  if (talking.again === null) return;
  talking.id = talking.again;
  talking.again = null;
  talking.since = Date.now();
  talking.misses = 0;
  talking.pollTimer = setTimeout(pollTalk, talkPollMs);
}

/**
 * @param {"guest" | "locked"} why
 */
function hushTalk(why) {
  typeBox.offer(false);
  if (think.stage() === "sorting" || (talking.id === null && talkHeard.hidden && talkAnswer.hidden && (why === "locked" || talkAsked.hidden))) return;
  clearTalk();
  if (why === "guest") {
    talkTaps.replaceChildren();
    talkTaps.hidden = true;
    drawAsked();
  }
  talkStatus.textContent = hiddenWords[why];
}

/**
 * @param {"guest" | "locked"} why
 */
function unhushTalk(why) {
  if (talkStatus.textContent === hiddenWords[why]) talkStatus.textContent = "";
}

function startTaps() {
  if (tapping.on) return;
  tapping.on = true;
  tapping.run += 1;
  pollTaps();
}

function stopTaps() {
  tapping.on = false;
  clearTimeout(tapping.timer);
  stopTalkPolling();
}

async function pollTaps() {
  const run = tapping.run;
  if (!tapping.on) return;
  if (!document.hidden) {
    const got = await fetchReply("/api/talk/answers", "Couldn't check what Jarvis is asking");
    if (!tapping.on || run !== tapping.run) return;
    const read = "text" in got ? null : readTapAnswers(got.reply);
    if (read !== null) showTaps(read.key, read.answers, read.question ?? null);
    if (read !== null && !read.taps) {
      tapping.on = false;
      return;
    }
  }
  tapping.timer = setTimeout(pollTaps, tapPollMs);
}

function drawAsked() {
  const words = talkTaps.hidden ? "" : askedWords(tapping.question, talkAnswer.hidden ? null : talkAnswer.textContent);
  if (talkAsked.textContent !== words) talkAsked.textContent = words;
  talkAsked.hidden = words === "";
}

/**
 * @param {string | null} key
 * @param {string[]} answers
 * @param {string | null} question
 */
function showTaps(key, answers, question) {
  if (key === tapping.key) return;
  tapping.key = key;
  tapping.question = question;
  if (key !== null && answers.length > 0 && talkSheet.hidden) {
    clearTalk();
    openTalk(askingWords);
  }
  if (key === null && talkStatus.textContent === askingWords) talkShown(false);
  talkTaps.replaceChildren(...(key === null ? [] : answerButtons(document, answers, (answer) => sendTap(key, answer))));
  talkTaps.hidden = key === null || answers.length === 0;
  drawAsked();
}

/**
 * @param {string} id
 * @param {string} [words]
 */
function followTalk(id, words = "Waiting for Jarvis to pick it up...") {
  clearTalk();
  talkTaps.replaceChildren();
  talkTaps.hidden = true;
  drawAsked();
  talking.id = id;
  talking.since = Date.now();
  talkShown(true);
  talkStatus.textContent = words;
  talking.pollTimer = setTimeout(pollTalk, talkPollMs);
}

/**
 * @param {string} key
 * @param {string} answer
 */
async function sendTap(key, answer) {
  for (const button of talkTaps.querySelectorAll("button")) button.disabled = true;
  try {
    const response = await fetch("/api/talk/tap", { method: "POST", headers: { "Content-Type": "application/json" }, body: tapBody(key, answer) });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (response.status !== 202 || !isObject(reply) || typeof reply.id !== "string") {
      talkStatus.textContent = `Couldn't send it: ${isObject(reply) && typeof reply.error === "string" ? reply.error : `the API replied ${response.status}`}.`;
      for (const button of talkTaps.querySelectorAll("button")) button.disabled = false;
      return;
    }
    followTalk(reply.id);
  } catch {
    talkStatus.textContent = "Couldn't reach the API.";
    for (const button of talkTaps.querySelectorAll("button")) button.disabled = false;
  }
}

/**
 * @param {unknown} reply
 * @returns {reply is TalkView}
 */
function isTalkView(reply) {
  const text = (/** @type {unknown} */ value) => value === null || typeof value === "string";
  return isObject(reply) && typeof reply.id === "string" && ["waiting", "taken", "heard", "asking", "answered", "failed"].includes(String(reply.state)) && text(reply.heard) && text(reply.text) && text(reply.question) && typeof reply.asks === "number" && typeof reply.voiceComing === "boolean" && typeof reply.voice === "boolean" && (reply.voices === undefined || (typeof reply.voices === "number" && Number.isInteger(reply.voices) && reply.voices >= 0));
}

function stopTalkPolling() {
  clearTimeout(talking.pollTimer);
  talking.pollTimer = undefined;
  talking.id = null;
  talking.coming = false;
  if (talking.live) showPlay();
  talkAsking.hidden = true;
}

function stopVoice() {
  for (const source of talking.playing) {
    try {
      source.stop();
    } catch {}
  }
  talking.playing = [];
  talking.live = false;
}

/** @type {(() => void) | null} */
let talkAway = null;

/**
 * @param {boolean} on
 */
function talkShown(on) {
  talkSheet.hidden = !on;
  if (on) {
    talkAway ??= levels.beside(closeTalk);
    return;
  }
  const away = talkAway;
  talkAway = null;
  away?.();
}

/**
 * @param {string} status
 */
function openTalk(status) {
  talkShown(true);
  talkStatus.textContent = status;
}

function clearTalk() {
  talking.cleared += 1;
  stopTalkPolling();
  stopVoice();
  talking.voices = [];
  talking.wanted = 0;
  talking.coming = false;
  talking.fetching = null;
  talking.played = false;
  talking.quiet = false;
  talking.asks = 0;
  talking.late = "";
  talking.misses = 0;
  talkQuestion.textContent = "";
  talkHeard.hidden = true;
  talkAnswer.hidden = true;
  drawAsked();
  talkAsking.hidden = true;
  talkPlay.hidden = true;
  talkOpen.hidden = true;
  talkEmail.key = null;
  talkLesson.page = null;
}

function wakeSound() {
  if (talkButton.hidden || typeof AudioContext === "undefined") return;
  talking.context ??= new AudioContext();
  talking.context.resume().catch(() => {});
}

let thinks = false;

function showThinkButton() {
  talkThink.hidden = !thinks || !["off", "sent", "gone"].includes(think.stage());
}

/**
 * @param {(sound: Float32Array) => void} onSound
 * @param {() => void} onEnded
 * @returns {Promise<import("./think-aloud.js").Microphone>}
 */
async function thinkMicrophone(onSound, onEnded) {
  if (!canHold()) throw new Error(holdWords.insecure);
  wakeSound();
  const context = /** @type {AudioContext} */ (talking.context);
  await readyWorklet(context);
  const stream = await askMicrophone().catch((error) => {
    throw new Error(microphoneWords(error));
  });
  const microphone = listenTo(context, stream, onSound);
  for (const track of microphone.tracks) track.addEventListener("ended", onEnded);
  talkButton.classList.add("recording");
  navigator.vibrate?.(15);
  return {
    rate: microphone.rate,
    stop() {
      microphone.stop();
      talkButton.classList.remove("recording");
    },
    wake: wakeSound,
  };
}

const drawThink = thinkPanel(document, { box: byId("think"), time: byId("think-time"), line: byId("think-line"), pieces: byId("think-pieces"), counts: byId("think-counts"), words: byId("think-words"), note: byId("think-note"), safe: byId("think-safe"), buttons: byId("think-buttons") }, (act) => think.act(act));
const think = createThinkAloud({
  draw(view, full, open) {
    drawThink(view);
    talkSheet.classList.toggle("thinks", full);
    talkSheet.classList.toggle("think-over", ["sent", "gone"].includes(think.stage()));
    if (open) talkShown(true);
    showThinkButton();
  },
  follow: (id, words) => followTalk(id, words),
  clear: clearTalk,
  say: (words) => void (talkStatus.textContent = words),
  microphone: thinkMicrophone,
  keepAwake: async () => navigator.wakeLock?.request("screen") ?? null,
  now: () => Date.now(),
  hidden: () => document.hidden,
});

const photoIn = createPhotoIn({
  box: byId("photo-in"),
  canvas: /** @type {HTMLCanvasElement} */ (byId("photo-in-picture")),
  ways: [
    { button: byId("talk-photo-take"), input: /** @type {HTMLInputElement} */ (byId("photo-in-take")) },
    { button: byId("talk-photo-pick"), input: /** @type {HTMLInputElement} */ (byId("photo-in-pick")) },
  ],
  add: byId("talk-photo"),
  remove: byId("photo-in-remove"),
  note: byId("photo-in-note"),
  text: /** @type {HTMLInputElement} */ (byId("photo-in-text")),
  form: /** @type {HTMLFormElement} */ (byId("photo-in-form")),
  say: (words) => void (talkStatus.textContent = words),
  shown: clearTalk,
  typed: (text) => void askTyped(text),
});

/**
 * @param {string} text
 */
async function askTyped(text) {
  const button = /** @type {HTMLButtonElement} */ (byId("photo-in-ask"));
  if (button.disabled) return;
  button.disabled = true;
  clearTalk();
  talkStatus.textContent = "Sending the photo...";
  try {
    const photo = await photoIn.key();
    if ("why" in photo) {
      talkStatus.textContent = photo.why;
      return;
    }
    const response = await fetch("/api/talk/typed", { method: "POST", headers: { "Content-Type": "application/json", "talk-photo": photo.key }, body: JSON.stringify({ text }) });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (response.status !== 202 || !isObject(reply) || typeof reply.id !== "string") {
      talkStatus.textContent = `Couldn't send it: ${isObject(reply) && typeof reply.error === "string" ? reply.error : `the API replied ${response.status}`}.`;
      return;
    }
    photoIn.forget();
    followTalk(reply.id);
  } catch {
    talkStatus.textContent = "Couldn't reach the API.";
  } finally {
    button.disabled = false;
  }
}

const typeBox = createTalkType({
  form: byId("talk-type"),
  text: /** @type {HTMLTextAreaElement} */ (byId("talk-type-text")),
  button: /** @type {HTMLButtonElement} */ (byId("talk-type-send")),
  asking: () => !talkAsking.hidden,
  answer: (yes) => void answerTalk(yes),
  send: sendTyped,
});

/**
 * @param {string} text
 * @returns {Promise<boolean>}
 */
async function sendTyped(text) {
  wakeSound();
  think.aside();
  const { cleared } = talking;
  talking.late = "";
  talkStatus.textContent = holdWords.sending;
  const unsent = (/** @type {string} */ why) => {
    if (cleared === talking.cleared) talkStatus.textContent = talking.late = why;
    return false;
  };
  try {
    const response = await fetch("/api/talk/typed", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (response.status !== 202 || !isObject(reply) || typeof reply.id !== "string") {
      return unsent(`Couldn't send it: ${isObject(reply) && typeof reply.error === "string" ? reply.error : `the API replied ${response.status}`}.`);
    }
    if (cleared === talking.cleared) {
      followTalk(reply.id);
      talking.quiet = true;
    }
    return true;
  } catch {
    return unsent(holdWords.unreachable);
  }
}

const hold = createHoldTalk({
  context() {
    wakeSound();
    return /** @type {AudioContext} */ (talking.context);
  },
  asleep: () => talkButton.classList.contains("asleep"),
  lookAgain: () => void loadTalkStatus(),
  open: openTalk,
  say: (words) => void (talkStatus.textContent = words),
  recording: (on) => {
    for (const button of [talkButton, byId("talk-hold")]) button.classList.toggle("recording", on);
  },
  async extra(pointing) {
    /** @type {Record<string, string>} */
    const headers = pointing === null ? {} : { "talk-pointing": pointing };
    if (!photoIn.has()) return { headers };
    const photo = await photoIn.key();
    return "why" in photo ? photo : { headers: { ...headers, "talk-photo": photo.key }, sent: () => photoIn.forget() };
  },
  sent(id) {
    talkButton.classList.remove("asleep");
    talking.id = id;
    talking.since = Date.now();
    talkStatus.textContent = "Waiting for Jarvis to pick it up...";
    talking.pollTimer = setTimeout(pollTalk, talkPollMs);
  },
  unsent(status) {
    if (status === 503) talkButton.classList.add("asleep");
  },
});

/**
 * @param {string | null} [pointing]
 */
async function startTalking(pointing = null) {
  if (hold.holding()) return;
  clearTalk();
  await hold.start(pointing);
}

/**
 * @param {TalkView} view
 */
function showTalkView(view) {
  talkHeard.hidden = view.heard === null;
  talkHeard.textContent = view.heard ?? "";
  talkAnswer.hidden = view.text === null;
  talkAnswer.textContent = view.text ?? "";
  talkAsking.hidden = view.state !== "asking";
  if (view.state === "asking" && view.asks !== talking.asks) {
    talking.asks = view.asks;
    talkQuestion.textContent = view.question ?? "";
    talkYes.disabled = false;
    talkNo.disabled = false;
  }
  const words = {
    waiting: "Waiting for Jarvis to pick it up...",
    taken: talking.quiet ? "Jarvis is reading it..." : "Jarvis is listening to it...",
    heard: "Jarvis is thinking...",
    asking: "Jarvis needs a yes or no first:",
    answered: view.voiceComing && !talking.quiet && voicePieces(view) === 0 ? "His voice is on its way..." : "",
    failed: "Jarvis couldn't answer.",
  };
  talkStatus.textContent = statusWith(talking.late, view.state, words[view.state]);
  const lesson = view.opens?.lesson;
  const step = view.opens?.step;
  if (!Number.isInteger(lesson) || !Number.isInteger(step)) return;
  talkLesson.page = `circuits.html?from=app#lesson/${lesson}/${step}`;
  talkOpen.hidden = false;
}

/**
 * @param {string} id
 * @param {string} answer
 */
async function offerEmail(id, answer) {
  if (knownFeatures?.emailReader !== true) return;
  const key = await emailPage.answerKey(answer);
  if (key === null || talking.id !== id || talkSheet.hidden) return;
  talkEmail.key = key;
  talkOpen.hidden = false;
}

function readChangesAgain() {
  if (levels.now().page !== "jarvis") return;
  loadedAt.delete("changes-card");
  void loadCard("changes-card");
}

async function pollTalk() {
  const id = talking.id;
  if (id === null) return;
  const got = await fetchReply(`/api/talk/${id}`, "Couldn't check on Jarvis");
  if (talking.id !== id) return;
  if ("text" in got || !isTalkView(got.reply)) {
    talking.misses += 1;
    const said = "text" in got ? got.text : "Couldn't read the API's reply.";
    if ("text" in got && got.status === 404) {
      talkStatus.textContent = said;
      stopTalkPolling();
      return;
    }
    if (Date.now() - talking.since > talkGiveUpMs) {
      talkStatus.textContent = gaveUpWords;
      stopTalkPolling();
      return;
    }
    if (talking.misses >= talkMostMisses) talkStatus.textContent = `${said} Still trying...`;
    talking.pollTimer = setTimeout(pollTalk, lookAgainMs(talking.misses, talkPollMs));
    return;
  }
  talking.misses = 0;
  const view = got.reply;
  showTalkView(view);
  drawAsked();
  think.told(view);
  if ((view.state === "answered" || view.state === "failed") && talking.settled !== id) {
    talking.settled = id;
    setTimeout(readChangesAgain, changesSettleMs);
    if (view.state === "answered" && view.text !== null) void offerEmail(id, view.text);
  }
  talking.coming = view.voiceComing;
  if (talking.live) showPlay();
  if (voicePieces(view) > talking.voices.length) fetchVoices(id, voicePieces(view));
  const over = view.state === "failed" || (view.state === "answered" && !view.voiceComing);
  if (over) {
    talking.pollTimer = undefined;
    return;
  }
  if (Date.now() - talking.since > talkGiveUpMs) {
    talkStatus.textContent = gaveUpWords;
    stopTalkPolling();
    return;
  }
  talking.pollTimer = setTimeout(pollTalk, talkPollMs);
}

function showPlay() {
  talkPlay.textContent = playWords({ live: talking.live, playing: talking.playing.length, coming: talking.coming || talking.voices.length < talking.wanted });
}

/**
 * @param {AudioBuffer} buffer
 */
function playPiece(buffer) {
  const context = talking.context;
  if (context === null) return;
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.connect(context.destination);
  const { at, next } = slotFor(context.currentTime, talking.playAt, buffer.duration);
  source.addEventListener("ended", () => {
    talking.playing = talking.playing.filter((one) => one !== source);
    if (talking.live) showPlay();
  });
  source.start(at);
  talking.playAt = next;
  talking.playing.push(source);
}

function playAll() {
  const context = talking.context;
  if (context === null) return;
  stopVoice();
  talking.live = true;
  talking.playAt = context.currentTime;
  for (const buffer of talking.voices) playPiece(buffer);
  showPlay();
}

/**
 * @param {AudioContext} context
 */
async function startVoice(context) {
  talking.played = true;
  talkPlay.hidden = false;
  if (talking.quiet) {
    talkPlay.textContent = "Play";
    return;
  }
  await context.resume();
  if (context.state !== "running") {
    talkPlay.textContent = "Play";
    return;
  }
  playAll();
}

/**
 * @param {string} id
 * @param {number} pieces
 */
async function fetchVoices(id, pieces) {
  const context = talking.context;
  if (context === null) return;
  if (pieces > talking.wanted) talking.since = Date.now();
  talking.wanted = Math.max(talking.wanted, pieces);
  if (talking.fetching === id) return;
  talking.fetching = id;
  try {
    while (talking.id === id && talking.voices.length < talking.wanted) {
      const part = talking.voices.length;
      const response = await fetch(voiceUrl(id, part));
      if (!response.ok) throw new Error(`the API replied ${response.status}`);
      const buffer = await context.decodeAudioData(await response.arrayBuffer());
      if (talking.id !== id) return;
      talking.voices.push(buffer);
      const next = onArrival(talking.played, talking.live);
      if (next === "start") await startVoice(context);
      else if (next === "play") playPiece(buffer);
    }
  } catch (error) {
    if (talking.id === id) {
      talkStatus.textContent = `Couldn't play his voice: ${error instanceof Error ? error.message : String(error)}.`;
      talking.wanted = talking.voices.length;
      if (talking.live) showPlay();
    }
  } finally {
    if (talking.fetching === id) talking.fetching = null;
  }
}

/**
 * @param {boolean} yes
 */
async function answerTalk(yes) {
  const id = talking.id;
  const asks = talking.asks;
  if (id === null) return;
  talkYes.disabled = true;
  talkNo.disabled = true;
  try {
    const response = await fetch(`/api/talk/${id}/answer`, { method: "POST", headers: { "Content-Type": "application/json" }, body: answerBody(yes, asks) });
    if (!response.ok) {
      /** @type {unknown} */
      const reply = await response.json().catch(() => null);
      if (talking.id !== id) return;
      talking.late = refusedNote(response.status, reply);
      talkStatus.textContent = talking.late;
      talking.asks = 0;
      return;
    }
    talking.late = "";
    talkAsking.hidden = true;
    talkStatus.textContent = yes ? "Told him yes." : "Told him no.";
  } catch {
    if (talking.id !== id) return;
    talking.late = "Couldn't reach the API, so your answer may not have got there.";
    talkStatus.textContent = talking.late;
    talking.asks = 0;
  }
}

function holdTalk() {
  if (!think.hold()) startTalking(null);
}

function letTalkGo() {
  if (!think.letGo()) void hold.finish();
}

for (const button of [talkButton, /** @type {HTMLButtonElement} */ (byId("talk-hold"))]) {
  button.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    holdTalk();
  });
  button.addEventListener("pointerup", letTalkGo);
  button.addEventListener("pointercancel", letTalkGo);
  button.addEventListener("lostpointercapture", letTalkGo);
  button.addEventListener("contextmenu", (event) => event.preventDefault());
  button.addEventListener("keydown", (event) => {
    if (event.key !== " " && event.key !== "Enter") return;
    event.preventDefault();
    if (!event.repeat) holdTalk();
  });
  button.addEventListener("keyup", (event) => {
    if (event.key !== " " && event.key !== "Enter") return;
    event.preventDefault();
    letTalkGo();
  });
}
morningUp.addEventListener("click", () => morningSay("up"));
leaveGo.addEventListener("click", () => sayOnMyWay());
morningSnooze.addEventListener("click", () => morningSay("snooze"));
projectorOn.addEventListener("click", () => projectorTo(true));
projectorOff.addEventListener("click", () => projectorTo(false));
projectorPair.addEventListener("click", async () => {
  projectorPair.disabled = true;
  if ((await projectorPost("/pair", {}, "Couldn't start pairing")) !== null) await loadProjector();
  projectorPair.disabled = false;
});
projectorCodeForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const code = projectorCode.value.trim();
  projectorState.textContent = "Pairing...";
  const paired = (await projectorPost("/pair/code", { code }, "Couldn't pair")) !== null;
  projectorCode.value = "";
  if (paired) {
    await loadProjector();
    projectorState.textContent = "Paired.";
  }
});
projectorOpenHub.addEventListener("click", async () => {
  projectorOpenHub.disabled = true;
  if ((await tvPost("projector/open", {}, "Couldn't open the hub", projectorState)) !== null) projectorState.textContent = openedLine;
  projectorOpenHub.disabled = false;
});
projectorForget.addEventListener("click", async () => {
  if (Date.now() - forgetArmedAt > forgetConfirmMs) {
    forgetArmedAt = Date.now();
    projectorForget.textContent = "Tap again to forget";
    setTimeout(() => (projectorForget.textContent = "Forget the pairing"), forgetConfirmMs);
    return;
  }
  forgetArmedAt = 0;
  projectorForget.textContent = "Forget the pairing";
  if ((await projectorPost("/forget", {}, "Couldn't forget the pairing")) !== null) loadProjector();
});
talkYes.addEventListener("click", () => answerTalk(true));
talkNo.addEventListener("click", () => answerTalk(false));
talkPlay.addEventListener("click", async () => {
  if (talking.live && talkPlay.textContent === "Stop") {
    stopVoice();
    showPlay();
    return;
  }
  await talking.context?.resume();
  playAll();
});
talkNotMe.addEventListener("click", sendNotMe);
talkThink.addEventListener("click", () => think.start());
for (const id of ["talk-recent", "recent-open"]) byId(id).addEventListener("click", () => recentSheet.open(byId(id)));
function closeTalk() {
  think.close();
  photoIn.forget();
  clearTalk();
  talking.again = null;
  talkShown(false);
}
talkClose.addEventListener("click", closeTalk);
talkOpen.addEventListener("click", () => {
  const { key } = talkEmail;
  const { page } = talkLesson;
  if (page !== null) {
    closeTalk();
    opens.count("circuits");
    location.assign(page);
    return;
  }
  if (key === null) return;
  closeTalk();
  toEmail({ key });
});

mailAccount.addEventListener("click", () => {
  if (mailReply === null) return;
  const tabs = mailCard(mailReply, mailChosen, Date.now()).tabs;
  sheets.pick(mailAccount, {
    title: "Which account",
    options: tabs.map((tab) => ({ id: tab.id, name: tab.name, note: mailTabNote(tab) })),
    chosen: tabs.find((tab) => tab.chosen)?.id ?? null,
    picked: (id) => {
      mailChosen = id === "b" ? "b" : "a";
      drawMail();
    },
  });
});
ringButton.addEventListener("click", () => openTile("status", { page: "health", view: null }));
byId("health-card").addEventListener("click", () => openTile("health", { page: "health", view: null }));
findPhoneButton.addEventListener("click", findPhone);
openNoteButton.addEventListener("click", openNote);

function openNote() {
  noteStatus.textContent = "";
  if (knownFeatures?.memoryInbox === true) loadInbox();
  sheets.open(noteDialog, openNoteButton);
}
modePill.addEventListener("click", () => {
  modeRefused.hidden = true;
  sheets.open(modeSheet, modePill);
});
playingPause.addEventListener("click", async () => {
  await controlPlaying(nowPlaying.classList.contains("paused") ? "play" : "pause", playingPause);
  setTimeout(loadPlaying, playingSettlesMs);
});
playingNext.addEventListener("click", () => controlPlaying("next", playingNext));
document.addEventListener("visibilitychange", () => {
  hubMisses = 0;
  if (document.hidden) return kept.asleep();
  void kept.askLock((input, init) => fetch(input, init));
  if (knownFeatures !== null && !keptOnly && knownFeatures.modes !== true) void kept.modeRead();
});
document.addEventListener("visibilitychange", refreshHome);
document.addEventListener("visibilitychange", () => think.seen());
document.addEventListener("visibilitychange", () => {
  if (document.hidden) void opens.flush();
});
document.addEventListener("visibilitychange", () => wandTab(levels.now().page === "wall" && levels.now().view === "wand"));
document.addEventListener("pointerup", wakeSound, { passive: true });

const wandOff = byId("wand-off");
const wandOn = byId("wand-on");
const wandDot = byId("wand-dot");
const wandJoined = byId("wand-joined");
const wandMotion = byId("wand-motion");
const wandMotionText = byId("wand-motion-text");
const wandAllow = /** @type {HTMLButtonElement} */ (byId("wand-allow"));
const wandAim = /** @type {HTMLButtonElement} */ (byId("wand-aim"));
const wandSpot = byId("wand-spot");
const wandCentre = /** @type {HTMLButtonElement} */ (byId("wand-centre"));
const wandPointing = byId("wand-pointing");
const wandOpen = /** @type {HTMLButtonElement} */ (byId("wand-open"));
const wandBack = /** @type {HTMLButtonElement} */ (byId("wand-back"));
const wandTake = /** @type {HTMLButtonElement} */ (byId("wand-take"));
const wandAsk = /** @type {HTMLButtonElement} */ (byId("wand-ask"));
const wandStatus = byId("wand-status");
const wandTaken = byId("wand-taken");
const wandTakenTitle = byId("wand-taken-title");
const wandTakenLines = byId("wand-taken-lines");
const wandTakenClose = /** @type {HTMLButtonElement} */ (byId("wand-taken-close"));
const wandDial = byId("wand-dial");
const wandDialMark = byId("wand-dial-mark");
const wandPages = byId("wand-pages");
const wandSend = /** @type {HTMLButtonElement} */ (byId("wand-send"));
const wandSendStatus = byId("wand-send-status");
const wandHint = "Flick up to send it, down to pull it here.";
const wandNoTiltMs = 1500;
const wandWaitMs = 4_000;
const wandLostForMs = 8_000;
const wandAgainMs = 5_000;
const wandLostSays = "Couldn't reach the hub.";
const wandSlowSays = "The hub didn't answer in time. Look at the wall to see whether it moved.";
const wandDialLeast = 0.02;
const wandDialStep = 0.125;
/** @typedef {{ requestPermission?: () => Promise<string> }} AskingSensor */
/** @type {{ shown: boolean, on: boolean | null, allowed: boolean, listening: boolean, aiming: boolean, asking: boolean, centre: import("./wand.js").Centre | null, raw: import("./wand.js").Point | null, smooth: import("./wand.js").Point | null, smoothAt: number, sent: import("./wand.js").Point | null, twisting: boolean, flicking: boolean, moving: boolean, centreOnce: ((event: DeviceOrientationEvent) => void) | null, stateTimer: number | undefined, moveTimer: number | undefined, tiltTimer: number | undefined, tilted: boolean, state: import("./wand.js").WandState | null, pages: import("./wand.js").WallPageChoice[], stars: { starred: string[], can: string[], read: boolean } | null, dropped: number, starring: boolean, lostAt: number | null, pagesFailedAt: number | null, chosen: string | null, dial: number, dialFrom: number | null, gestures: ReturnType<typeof createWandGestures>, backoff: ReturnType<typeof createBackoff>, throttle: ReturnType<typeof createThrottle>, seq: ReturnType<typeof createSeq> }} */
const wand = { shown: false, on: null, allowed: false, listening: false, aiming: false, asking: false, centre: null, raw: null, smooth: null, smoothAt: 0, sent: null, twisting: false, flicking: false, moving: false, centreOnce: null, stateTimer: undefined, moveTimer: undefined, tiltTimer: undefined, tilted: false, state: null, pages: [], stars: null, dropped: 0, starring: false, lostAt: null, pagesFailedAt: null, chosen: null, dial: 0, dialFrom: null, gestures: createWandGestures(), backoff: createBackoff(), throttle: createThrottle(movesPerSecond), seq: createSeq() };

/**
 * @returns {number}
 */
function screenAngle() {
  return typeof screen !== "undefined" && screen.orientation !== undefined ? screen.orientation.angle : 0;
}

/**
 * @param {boolean} shown
 */
function wandTab(shown) {
  const now = shown && !document.hidden && !dashboard.hidden;
  if (now === wand.shown) return;
  wand.shown = now;
  if (!now) {
    clearTimeout(wand.stateTimer);
    wand.stateTimer = undefined;
    stopAiming();
    stopSensors();
    return;
  }
  wandAsk.hidden = knownFeatures?.talk !== true;
  if (wand.on === true) loadWandPages();
  loadWandState();
}

/**
 * @param {boolean} on
 */
function showWandOn(on) {
  const was = wand.on;
  wand.on = on;
  wandOff.hidden = on || keptOnly;
  wandOn.hidden = !on;
  wandDot.classList.toggle("on", on);
  wandJoined.textContent = on ? "Wand \u00b7 joined to the wall" : keptOnly ? "Wand \u00b7 can't reach the hub" : "Wand \u00b7 switched off";
  if (!on) {
    stopAiming();
    stopSensors();
    return;
  }
  if (was !== true || (wand.pagesFailedAt !== null && Date.now() - wand.pagesFailedAt >= wandAgainMs)) loadWandPages();
  if (!wand.listening) prepareSensors();
}

async function loadWandState() {
  clearTimeout(wand.stateTimer);
  wand.stateTimer = undefined;
  if (!wand.shown || knownFeatures === null) return;
  if (knownFeatures.wand !== true) {
    showWandOn(false);
    return;
  }
  /** @type {Response | null} */
  let response = null;
  try {
    response = await fetch("/api/wand/state", { cache: "no-store", signal: within(wandWaitMs) });
  } catch {
    response = null;
  }
  if (!wand.shown) return;
  if (response !== null && response.status === 404) {
    showWandOn(false);
    return;
  }
  if (response === null || !response.ok) {
    wandJoined.textContent = response === null ? "Wand \u00b7 can't reach the hub" : response.status === 401 ? "Wand \u00b7 log in again" : `Wand \u00b7 the hub replied ${response.status}`;
    wandDot.classList.remove("on");
    wand.state = null;
    wandPointing.textContent = pointingText(null, wand.pages);
  } else {
    const state = wandStateFrom(await response.json().catch(() => null));
    showWandOn(true);
    if (wand.lostAt !== null && Date.now() - wand.lostAt >= wandLostForMs) {
      wandSay(wandHint);
      wandSendStatus.textContent = "";
    }
    if (state !== null) wand.state = state;
    wandPointing.textContent = pointingText(state === null ? wand.state : state, wand.pages);
  }
  if (wand.shown) wand.stateTimer = setTimeout(loadWandState, stateEveryMs);
}

async function loadWandPages() {
  wand.pagesFailedAt = null;
  const [got, stars] = await Promise.all([fetchReply("/api/wall/pages", "Couldn't get the wall's pages"), fetchReply(starsPath, "Couldn't get your favourites")]);
  wandPages.replaceChildren();
  if ("text" in got) {
    wand.pagesFailedAt = Date.now();
    wandPages.append(Object.assign(document.createElement("p"), { className: "small", textContent: got.text }));
    return;
  }
  const read = pagesFrom(got.reply);
  if (read === null) {
    wand.pagesFailedAt = Date.now();
    wandPages.append(Object.assign(document.createElement("p"), { className: "small", textContent: "Couldn't read the wall's pages." }));
    return;
  }
  wand.pages = read.pages;
  wand.stars = "reply" in stars ? starsFrom(stars.reply) : null;
  if (wand.chosen !== null && !toSend(read.pages).some((page) => page.id === wand.chosen)) wand.chosen = null;
  wand.dropped = read.dropped;
  drawWandPages();
  wandSend.disabled = wand.chosen === null;
}

function drawWandPages() {
  const stars = wand.stars;
  const rows = starredRows(toSend(wand.pages), stars === null ? [] : stars.starred).map((page) => {
    const row = Object.assign(document.createElement("span"), { className: "wand-row" });
    const button = document.createElement("button");
    button.type = "button";
    button.className = "wand-page";
    button.dataset.page = page.id;
    button.setAttribute("aria-pressed", String(page.id === wand.chosen));
    button.textContent = page.title;
    if (page.private) button.append(Object.assign(document.createElement("span"), { className: "wand-private", textContent: "private" }));
    button.addEventListener("click", () => chooseWandPage(page.id));
    row.append(button);
    if (stars !== null && stars.read && stars.can.includes(page.id)) {
      const starred = stars.starred.includes(page.id);
      const star = document.createElement("button");
      star.type = "button";
      star.className = "wand-star";
      star.dataset.star = page.id;
      star.setAttribute("aria-pressed", String(starred));
      star.setAttribute("aria-label", starLabel(page.title, starred));
      star.textContent = starred ? "\u2605" : "\u2606";
      star.addEventListener("click", () => void starWandPage(page.id, !starred));
      row.append(star);
    }
    return row;
  });
  wandPages.replaceChildren(...(rows.length > 0 ? rows : [Object.assign(document.createElement("p"), { className: "small", textContent: "Nothing can go on the wall just now." })]));
  if (wand.dropped > 0) wandPages.append(Object.assign(document.createElement("p"), { className: "small", textContent: `${wand.dropped} couldn't be read.` }));
  if (stars !== null && !stars.read) wandPages.append(Object.assign(document.createElement("p"), { className: "small", textContent: "Your favourites couldn't be read, so none can be picked just now." }));
}

/**
 * @param {string} id
 * @param {boolean} on
 */
async function starWandPage(id, on) {
  if (wand.starring || wand.stars === null) return;
  wand.starring = true;
  const ask = starRequest(id, on);
  const got = await fetchReply(ask.path, on ? "Couldn't make it a favourite" : "Couldn't take it off your favourites", ask.init);
  wand.starring = false;
  if ("text" in got) {
    wandSendStatus.textContent = got.text;
    return;
  }
  wandSendStatus.textContent = "";
  const before = wand.stars.starred.filter((one) => one !== id);
  wand.stars = { ...wand.stars, starred: on ? [...before, id] : before };
  drawWandPages();
}

/**
 * @param {string} id
 */
function chooseWandPage(id) {
  wand.chosen = wand.chosen === id ? null : id;
  for (const button of wandPages.querySelectorAll("button[data-page]")) button.setAttribute("aria-pressed", String(button instanceof HTMLElement && button.dataset.page === wand.chosen));
  wandSend.disabled = wand.chosen === null;
  wandSendStatus.textContent = "";
}

/**
 * @param {string} text
 */
function wandSay(text) {
  wand.lostAt = null;
  wandStatus.textContent = text;
}

/**
 * @param {AbortSignal} signal
 * @param {(text: string) => void} [say]
 */
function wandLost(signal, say = wandSay) {
  say(signal.aborted ? wandSlowSays : wandLostSays);
  wand.lostAt = Date.now();
}

/**
 * @param {Response} response
 * @returns {Promise<string>}
 */
async function wandError(response) {
  /** @type {unknown} */
  const reply = await response.json().catch(() => null);
  return isObject(reply) && typeof reply.error === "string" ? reply.error : `the hub replied ${response.status}`;
}

/**
 * @param {string} text
 */
function wandSayNearList(text) {
  wandSay(text);
  wandSendStatus.textContent = text;
}

/**
 * @param {"tap" | "flick-up" | "flick-down" | "twist" | "hold-start" | "hold-end"} kind
 * @param {{ page?: string, turns?: number }} [extra]
 * @param {(text: string) => void} [say]
 * @returns {Promise<boolean>}
 */
async function wandGesture(kind, extra = {}, say = wandSay) {
  const signal = within(wandWaitMs);
  try {
    const response = await fetch("/api/wand/gesture", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ seq: wand.seq.next(Date.now()), kind, ...extra }), signal });
    if (response.status === 404) {
      showWandOn(false);
      return false;
    }
    if (!response.ok) {
      say(response.status === 403 ? `${await wandError(response)}.` : `Couldn't send that: ${await wandError(response)}.`);
      return false;
    }
    return true;
  } catch {
    wandLost(signal, say);
    return false;
  }
}

function buzz() {
  if (typeof navigator.vibrate === "function") navigator.vibrate(25);
}

async function wandFling() {
  const page = wand.pages.find((one) => one.id === wand.chosen);
  if (page === undefined) {
    wandSayNearList("Pick a page under Send to the wall first, then flick up.");
    return;
  }
  buzz();
  wandSendStatus.textContent = `Sending ${page.title}...`;
  if (await wandGesture("flick-up", { page: page.id }, wandSayNearList)) wandSayNearList(`Sent ${page.title} to the wall.`);
  else if (wand.on === true) loadWandPages();
}

async function wandTakeIt() {
  buzz();
  if (!(await wandGesture("flick-down"))) return;
  wandSay("Taking it...");
  const signal = within(wandWaitMs);
  try {
    const response = await fetch("/api/wand/take", { cache: "no-store", signal });
    if (!response.ok) {
      wandSay(response.status === 404 ? "Nothing on the wall to take: point at something, or open a page, first." : response.status === 403 ? "That page is private while guests are here." : `Couldn't take it: ${await wandError(response)}.`);
      return;
    }
    const taken = takenFrom(await response.json().catch(() => null), wand.pages);
    if (taken === null) {
      wandSay("Couldn't read what the hub sent.");
      return;
    }
    wandTakenTitle.textContent = taken.title;
    wandTakenLines.replaceChildren(...(taken.lines.length > 0 ? taken.lines : ["Nothing more to show on the phone."]).map((line) => listItem(line)));
    wandTaken.hidden = false;
    wandTaken.scrollIntoView({ block: "nearest" });
    wandSay(`${taken.title} is on your phone.`);
  } catch {
    wandLost(signal);
  }
}

/**
 * @param {number} turns
 */
async function wandSpin(turns) {
  if (Math.abs(turns) < wandDialLeast) return;
  if (await wandGesture("twist", { turns })) wandSay(`Spun the orbit ${turns > 0 ? "round" : "back"}.`);
}

function needsAsking() {
  const orientation = /** @type {AskingSensor | undefined} */ (/** @type {unknown} */ (globalThis.DeviceOrientationEvent));
  return typeof orientation?.requestPermission === "function";
}

function prepareSensors() {
  if (!window.isSecureContext || typeof DeviceOrientationEvent === "undefined") {
    wandMotion.hidden = false;
    wandAllow.hidden = true;
    wandMotionText.textContent = window.isSecureContext ? "This browser doesn't share the phone's tilt: use the buttons instead." : "The phone only shares its tilt with the secure address: open https://hub.home on this phone. The buttons still work.";
    return;
  }
  startSensors();
}

function noTiltYet() {
  if (!wand.listening || wand.tilted) return;
  wandMotion.hidden = false;
  const ask = needsAsking() && !wand.allowed;
  wandAllow.hidden = !ask;
  wandMotionText.textContent = ask ? "To aim, the wand reads this phone's tilt, only while this tab is open." : "No tilt from this phone yet: use the buttons instead.";
}

async function allowSensors() {
  const orientation = /** @type {AskingSensor | undefined} */ (/** @type {unknown} */ (globalThis.DeviceOrientationEvent));
  const motion = /** @type {AskingSensor | undefined} */ (/** @type {unknown} */ (globalThis.DeviceMotionEvent));
  try {
    const answers = await Promise.all([orientation?.requestPermission?.() ?? "granted", motion?.requestPermission?.() ?? "granted"]);
    if (answers[0] !== "granted") {
      wandMotionText.textContent = "The phone said no: allow Motion & Orientation for hub.home in the browser's settings, then try again. The buttons still work.";
      return;
    }
    wand.allowed = true;
    wandAllow.hidden = true;
    wandMotionText.textContent = "Waiting for the phone's tilt...";
    clearTimeout(wand.tiltTimer);
    wand.tiltTimer = setTimeout(noTiltYet, wandNoTiltMs);
  } catch {
    wandMotionText.textContent = "Couldn't ask the phone for its tilt. The buttons still work.";
  }
}

function startSensors() {
  if (wand.listening || !wand.shown || wand.on !== true) return;
  wand.listening = true;
  wand.tilted = false;
  wand.gestures.reset();
  window.addEventListener("deviceorientation", onWandTilt);
  window.addEventListener("devicemotion", onWandMotion);
  if (typeof screen !== "undefined" && screen.orientation !== undefined) screen.orientation.addEventListener("change", onWandTurned);
  clearTimeout(wand.tiltTimer);
  wand.tiltTimer = setTimeout(noTiltYet, wandNoTiltMs);
}

function stopSensors() {
  if (!wand.listening) return;
  wand.listening = false;
  clearTimeout(wand.tiltTimer);
  window.removeEventListener("deviceorientation", onWandTilt);
  window.removeEventListener("devicemotion", onWandMotion);
  if (typeof screen !== "undefined" && screen.orientation !== undefined) screen.orientation.removeEventListener("change", onWandTurned);
  dropCentreOnce();
  wand.raw = null;
  wand.smooth = null;
}

function onWandTurned() {
  wand.gestures.reset();
  wand.twisting = false;
  wand.flicking = false;
}

/**
 * @returns {boolean}
 */
function wandGesturing() {
  return wand.aiming || wand.asking;
}

/**
 * @param {DeviceOrientationEvent} event
 */
function onWandTilt(event) {
  const reading = { alpha: event.alpha, beta: event.beta, gamma: event.gamma };
  if (!isReading(reading)) return;
  if (!wand.tilted) {
    wand.tilted = true;
    wandMotion.hidden = true;
  }
  const now = performance.now();
  const angle = screenAngle();
  const twist = wand.gestures.tilt({ t: now, roll: screenAxes(reading.beta, reading.gamma, angle).roll, angle }, wandGesturing());
  if (twist.twist !== null) {
    buzz();
    wandSpin(twist.twist);
  }
  wand.twisting = twist.still;
  if (wand.centre === null) {
    if (!wand.aiming) return;
    wand.centre = centreFrom(reading, angle);
    wandSay("Centred where you started: point at the middle of the wall and tap Centre to set it again.");
  }
  const point = aimFrom(reading, wand.centre, angle);
  wand.raw = { x: point.x, y: point.y };
  wand.smooth = smoothPoint(wand.smooth, point, now - wand.smoothAt);
  wand.smoothAt = now;
  wandSpot.style.setProperty("--x", String(wand.smooth.x));
  wandSpot.style.setProperty("--y", String(wand.smooth.y));
}

/**
 * @param {DeviceMotionEvent} event
 */
function onWandMotion(event) {
  const rate = event.rotationRate;
  if (rate === null || typeof rate.beta !== "number" || typeof rate.gamma !== "number") return;
  const angle = screenAngle();
  const step = wand.gestures.motion({ t: performance.now(), pitchRate: screenAxes(rate.beta, rate.gamma, angle).pitch, angle }, wandGesturing());
  wand.flicking = step.still;
  if (step.flick === "flick-up") wandFling();
  if (step.flick === "flick-down") wandTakeIt();
}

function startAiming() {
  if (wand.aiming || wand.on !== true) return;
  wand.aiming = true;
  wandAim.classList.add("aiming");
  if (!wand.listening) prepareSensors();
  clearInterval(wand.moveTimer);
  wand.moveTimer = setInterval(sendWandMove, Math.ceil(1000 / movesPerSecond));
}

function stopAiming() {
  wand.aiming = false;
  wandAim.classList.remove("aiming");
  clearInterval(wand.moveTimer);
  wand.moveTimer = undefined;
}

async function sendWandMove() {
  if (!wand.aiming || wand.moving || wand.smooth === null || wand.twisting || wand.flicking) return;
  const point = roundPoint(wand.smooth);
  if (wand.sent !== null && wand.sent.x === point.x && wand.sent.y === point.y) return;
  const now = performance.now();
  if (!wand.backoff.ready(now) || !wand.throttle.ready(now)) return;
  wand.moving = true;
  wand.sent = point;
  try {
    const response = await fetch("/api/wand/move", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ seq: wand.seq.next(Date.now()), x: point.x, y: point.y }), signal: within(wandWaitMs) });
    if (response.ok) {
      wand.backoff.succeeded();
    } else {
      wand.sent = null;
      wand.backoff.failed(performance.now());
      if (response.status === 404) showWandOn(false);
    }
  } catch {
    wand.sent = null;
    wand.backoff.failed(performance.now());
  }
  wand.moving = false;
}

function dropCentreOnce() {
  if (wand.centreOnce === null) return;
  window.removeEventListener("deviceorientation", wand.centreOnce);
  wand.centreOnce = null;
}

function centreWand() {
  if (!wand.listening || (wand.raw === null && wand.smooth === null && !wand.tilted)) {
    wandSay("No tilt from this phone yet, so there's nothing to centre.");
    return;
  }
  wand.centre = null;
  wand.smooth = null;
  wand.sent = null;
  dropCentreOnce();
  /** @param {DeviceOrientationEvent} event */
  const once = (event) => {
    const reading = { alpha: event.alpha, beta: event.beta, gamma: event.gamma };
    if (!isReading(reading)) return;
    dropCentreOnce();
    wand.centre = centreFrom(reading, screenAngle());
    wandSpot.style.setProperty("--x", "0");
    wandSpot.style.setProperty("--y", "0");
    wandSay("Centred. Hold to aim.");
  };
  wand.centreOnce = once;
  window.addEventListener("deviceorientation", once);
}

async function startWandAsk() {
  if (wand.asking || !think.aside()) return;
  wand.asking = true;
  wandAsk.classList.add("recording");
  const pointing = pointingHeader(wand.state?.pointing ?? null);
  wandGesture("hold-start");
  await startTalking(pointing);
}

function finishWandAsk() {
  if (!wand.asking) return;
  wand.asking = false;
  wandAsk.classList.remove("recording");
  void hold.finish();
  wandGesture("hold-end");
}

/**
 * @param {number} turns
 */
function showDial(turns) {
  wand.dial = turns;
  wandDialMark.style.setProperty("--turn", String(turns));
  wandDial.setAttribute("aria-valuenow", String(Math.round(turns * 100) / 100));
  wandDial.setAttribute("aria-valuetext", turns === 0 ? "no turn" : `${Math.abs(Math.round(turns * 100))} hundredths of a turn ${turns > 0 ? "round" : "back"}`);
}

/**
 * @param {PointerEvent} event
 * @returns {number}
 */
function dialPointerAngle(event) {
  const box = wandDial.getBoundingClientRect();
  return dialAngle(box.left + box.width / 2, box.top + box.height / 2, event.clientX, event.clientY);
}

/**
 * @param {HTMLElement} element
 * @param {() => void} start
 * @param {() => void} finish
 */
function holdButton(element, start, finish) {
  element.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    element.setPointerCapture(event.pointerId);
    start();
  });
  for (const name of ["pointerup", "pointercancel", "lostpointercapture"]) element.addEventListener(name, finish);
  element.addEventListener("contextmenu", (event) => event.preventDefault());
  element.addEventListener("keydown", (event) => {
    if (event.key !== " " && event.key !== "Enter") return;
    event.preventDefault();
    if (!event.repeat) start();
  });
  element.addEventListener("keyup", (event) => {
    if (event.key !== " " && event.key !== "Enter") return;
    event.preventDefault();
    finish();
  });
}

holdButton(wandAim, startAiming, stopAiming);
holdButton(wandAsk, startWandAsk, finishWandAsk);
wandAllow.addEventListener("click", allowSensors);
wandCentre.addEventListener("click", centreWand);
wandOpen.addEventListener("click", async () => {
  buzz();
  if (await wandGesture("tap")) wandSay(wand.state?.pointing ? `Opening ${wand.state.pointing.title}.` : "Sent Open to the wall.");
});
wandBack.addEventListener("click", async () => {
  const signal = within(wandWaitMs);
  try {
    const response = await fetch("/api/wall/page/back", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ by: "wand" }), signal });
    wandSay(response.ok ? "Sent the wall back to its main page." : `Couldn't go back: ${await wandError(response)}.`);
  } catch {
    wandLost(signal);
  }
});
wandTake.addEventListener("click", wandTakeIt);
wandSend.addEventListener("click", wandFling);
wandTakenClose.addEventListener("click", () => {
  wandTaken.hidden = true;
  wandTakenLines.replaceChildren();
  wandSay(wandHint);
});
wandDial.addEventListener("pointerdown", (event) => {
  event.preventDefault();
  wandDial.setPointerCapture(event.pointerId);
  wand.dialFrom = dialPointerAngle(event);
  showDial(0);
});
wandDial.addEventListener("pointermove", (event) => {
  if (wand.dialFrom === null) return;
  const at = dialPointerAngle(event);
  showDial(dialTurns(wand.dial, wand.dialFrom, at));
  wand.dialFrom = at;
});
for (const name of ["pointerup", "pointercancel"]) {
  wandDial.addEventListener(name, () => {
    if (wand.dialFrom === null) return;
    wand.dialFrom = null;
    const turns = Math.round(wand.dial * 100) / 100;
    showDial(0);
    wandSpin(turns);
  });
}
wandDial.addEventListener("keydown", (event) => {
  const step = event.key === "ArrowRight" || event.key === "ArrowUp" ? wandDialStep : event.key === "ArrowLeft" || event.key === "ArrowDown" ? -wandDialStep : 0;
  if (step === 0) return;
  event.preventDefault();
  wandSpin(step);
});

/**
 * @param {Promise<Response | null>} pending
 * @param {number} ms
 * @returns {Promise<Response | null>}
 */
function earlyWithin(pending, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("no answer")), ms);
    void pending.then((got) => {
      clearTimeout(timer);
      resolve(got);
    });
  });
}

function openAgain() {
  if (document.hidden || message.textContent !== openGaveUp) return;
  message.textContent = openRetrying;
  void checkLogin();
}

async function checkLogin(tries = 0) {
  /** @type {Response} */
  let response;
  try {
    const early = takeEarly("/api/health");
    response = early === null ? await fetch("/api/health", { signal: within(openWaitMs) }) : await earlyWithin(early, fromCopy(window) ? copyOpenMs : openWaitMs).then((got) => got ?? Promise.reject(new Error("no answer")));
    if (response.status === 502 || response.status === 504) throw new Error("the hub is away");
  } catch {
    dropEarly();
    if (await openKept()) return;
    const again = openRetry(tries);
    message.textContent = again.says;
    if (again.wait !== null) setTimeout(() => void checkLogin(tries + 1), again.wait);
    return;
  }
  if (!response.ok) dropEarly();
  if (response.ok) {
    showView(true);
    message.textContent = "Logged in.";
  } else if (response.status === 401) {
    showView(false);
    message.textContent = "Enter your token to log in.";
  } else {
    message.textContent = `The API replied ${response.status}.`;
  }
}

async function openKept() {
  const held = await kept.held();
  if (held.routes.length === 0 || !dashboard.hidden) return false;
  keptOnly = true;
  openedKept = true;
  kept.away = true;
  showView(true);
  showHome(/** @type {Features} */ (keptFeatures(held.routes)));
  return true;
}

document.addEventListener("visibilitychange", openAgain);
window.addEventListener("online", () => {
  if (dashboard.hidden) return void checkLogin();
  loadedAt.clear();
  if (!readingFeatures.read) {
    clearTimeout(readingFeatures.timer);
    readFeatures();
  }
  refreshHome();
});

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (loggingIn) return;
  loggingIn = true;
  message.textContent = "Logging in...";
  const response = await fetch("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token: tokenInput.value }),
    signal: within(controlMostMs),
  }).catch(() => null);
  loggingIn = false;
  if (response === null) {
    message.textContent = "Couldn't reach the hub. Try again.";
  } else if (response.ok) {
    tokenInput.value = "";
    showView(true);
    message.textContent = "Logged in.";
  } else if (response.status === 401) {
    message.textContent = "Wrong token.";
  } else if (response.status === 403 || response.status === 429) {
    /** @type {unknown} */
    const body = await response.json().catch(() => null);
    const said = body !== null && typeof body === "object" && "error" in body && typeof body.error === "string" ? body.error : "";
    message.textContent = said === "" ? `The API replied ${response.status}.` : said;
  } else {
    message.textContent = `The API replied ${response.status}.`;
  }
});

logoutButton.addEventListener("click", async () => {
  const response = await fetch("/api/auth/logout", { method: "POST" }).catch(() => null);
  if (response !== null && (response.ok || response.status === 401)) {
    if ("caches" in window) void window.caches.delete("hub-shared-file").catch(() => false);
    showView(false);
    closeTalk();
    typeBox.forget();
    emailPage.forget();
    dropWifi();
    message.textContent = "Logged out.";
    return;
  }
  logoutStatus.textContent = response === null ? "Couldn't reach the API, so you may still be logged in. Try again." : `Couldn't log out: the API replied ${response.status}.`;
});

devicesOthers.addEventListener("click", logOutOthers);

scanButton.addEventListener("click", async () => {
  scanButton.disabled = true;
  libraryText.textContent = "Starting scan...";
  const response = await fetch("/api/media/library/scan", { method: "POST" }).catch(() => null);
  if (response === null) {
    libraryText.textContent = "Couldn't reach the API to start a scan.";
  } else if (response.ok) {
    libraryText.textContent = "Scan started. Refresh in a minute for new counts.";
  } else {
    const said = await response.json().catch(() => null);
    libraryText.textContent = `Couldn't start a scan: ${isObject(said) && typeof said.error === "string" ? said.error : `the API replied ${response.status}`}.`;
  }
  scanButton.disabled = false;
});

noteForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (noteText.value.trim() === "") {
    noteStatus.textContent = "Write something first.";
    return;
  }
  sendNoteButton.disabled = true;
  noteStatus.textContent = "Sending...";
  const [title, text] = [noteTitle.value, noteText.value];
  const words = JSON.stringify({ title, text });
  try {
    const response = await fetch("/api/memory/inbox", {
      method: "POST",
      headers: { "Content-Type": "application/json", [saveKeyHeader]: noteKey.keyFor(words) },
      body: words,
    });
    if (response.ok) {
      noteKey.answered();
      /** @type {SavedNote} */
      const result = await response.json();
      if (noteTitle.value === title && noteText.value === text) noteForm.reset();
      noteStatus.textContent = `Saved as ${result.saved}.`;
      if (result.waiting !== undefined) inboxText.textContent = waitingText(result.waiting);
    } else {
      /** @type {ApiError | null} */
      const body = await response.json().catch(() => null);
      const reason = body?.message ?? body?.error ?? `the API replied ${response.status}`;
      noteStatus.textContent = `Couldn't save the note${reason === "Couldn't save the note" ? "" : `: ${reason}`}. Your note is still here.`;
    }
  } catch {
    noteStatus.textContent = "Couldn't reach the API. Your note is still here.";
  }
  sendNoteButton.disabled = false;
});

noteDialog.addEventListener("close", () => noteKey.closed());

startWorker(window);
void checkLogin();
