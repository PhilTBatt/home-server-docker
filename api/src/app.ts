import { totalmem } from "node:os";
import { join } from "node:path";
import Fastify, { type FastifyRequest } from "fastify";
import { health } from "./modules/health/routes.js";
import { downloading, libraryCounts, media } from "./modules/media/routes.js";
import cookie from "@fastify/cookie";
import { isAuthorized, tokenFromHeader } from "./token.js";
import { bearerCaller } from "./caller.js";
import { strictChecks } from "./validation.js";
import { auth, clearCookieFlags, loginCookieFlags } from "./modules/auth/routes.js";
import { elsewhereFacts, loginElsewhere, loginFromElsewhere } from "./modules/auth/origin.js";
import { createLoginSessions, sessionCookie, type LoginSessions } from "./modules/auth/sessions.js";
import { createProxyTrust, forwardedHeaders, type ProxyLookup } from "./proxy.js";
import { doctorReads, readStatus, system } from "./modules/system/routes.js";
import { countWaiting, inboxDays, memory, notesWaiting, saveNote } from "./modules/memory/routes.js";
import type { Config } from "./config.js";
import { phraseSwitchesOff } from "./built-in.js";
import { deals } from "./modules/deals/routes.js";
import { phone } from "./modules/phone/routes.js";
import { createPhoneWatch } from "./modules/phone/watch.js";
import { phonePage, ringingNow } from "./modules/wall/phone-page.js";
import { internetAnswer } from "./modules/connections/answer-times.js";
import type { Downs } from "./modules/look/downs.js";
import { namedDays, serverLooks } from "./modules/look/pages/server.js";
import { guestSight, loginsOf } from "./modules/look/pages/security.js";
import { lightToSay, type HisNeed, type HubNeed } from "./modules/look/asks.js";
import { keepLights } from "./modules/wallpages/lights-kept.js";
import { createLeads } from "./modules/wallpages/leads.js";
import { createRoomPicture, roomPictureRoutes, roomPictureStore } from "./modules/wallpages/room-picture.js";
import { listedNow, mostOpened, placeIdOf } from "./modules/look/listed.js";
import { setUpPageFavourites } from "./modules/wall/favourite-routes.js";
import { starredMap, type PageFavourites } from "./modules/wall/favourites.js";
import { createLook, type HomeReader } from "./modules/look/look.js";
import { hisNeeds, sayable } from "./modules/look/pages/ask.js";
import { drivePageId } from "./modules/look/pages/drive.js";
import { benchBody } from "./modules/look/pages/bench.js";
import { lookHome, lookPages, type LookParts } from "./modules/look/pages/index.js";
import { keepHome } from "./modules/wallpages/inbox.js";
import { printerPartsOf } from "./modules/look/pages/printer.js";
import { openedFor } from "./modules/look/pages/train.js";
import { gameOn } from "./modules/look/pages/weather.js";
import { answeringDesk } from "./modules/look/answer.js";
import { answerReaders } from "./modules/look/answer-rows.js";
import { appsFrom } from "./modules/look/apps.js";
import { answerRows, type AnswerReaders } from "./modules/wall/using.js";
import { lookRoutes } from "./modules/look/routes.js";
import { widget } from "./modules/widget/routes.js";
import { createWidget } from "./modules/widget/widget.js";
import { startKey } from "./modules/look/pages/daymap.js";
import { aheadOf } from "./modules/forecast/ahead.js";
import { leaveLook, trainAlone } from "./modules/look/pages/leave.js";
import { createUpHold, morningLook, type MorningParts } from "./modules/look/pages/morning.js";
import { wakesTomorrow } from "./modules/look/day-night.js";
import { modelShapeFor } from "./modules/look/pages/printer.js";
import { printerFacts } from "./modules/printer/look-facts.js";
import { boardFor, trains } from "./modules/trains/routes.js";
import { createMyTrain, hisTrain, type MyTrainReader } from "./modules/trains/my-train.js";
import type { GuideBook } from "./modules/deals/guides.js";
import type { StarBook } from "./modules/deals/stars.js";
import { dealPage, dealWallPage } from "./modules/deals/page.js";
import type { DealWatcher } from "./modules/deals/watcher.js";
import type { ChangeFeed } from "./modules/trains/changes.js";
import type { OnBoard } from "./modules/trains/change-watch.js";
import { homeRide } from "./modules/trains/home-ride-routes.js";
import { onBoardRoute } from "./modules/trains/on-board-routes.js";
import { withLeave, type LeaveNudge } from "./modules/trains/leave.js";
import { wallLeave, withLeavePage } from "./modules/trains/leave-page.js";
import { clockMinutes, goesIn, londonNow } from "./modules/trains/alerts.js";
import { monthsBefore } from "./modules/commute/month.js";
import { leaveRoute } from "./modules/trains/leave-routes.js";
import { createTramsBody, tramsOfBody, type TramsView } from "./modules/trams/board.js";
import { radarFor, type TramRadar } from "./modules/trams/radar.js";
import { tramOfTrain, withTrams } from "./modules/trams/legs.js";
import { tramsRoute } from "./modules/trams/routes.js";
import { createTramTimetable, tramsFrom, type TramTimetable } from "./modules/trams/timetable.js";
import { createPlanes, within, type Planes } from "./modules/planes/feed.js";
import { planesRoute } from "./modules/planes/routes.js";
import { createStationBoards, type StationBoards } from "./modules/stations/board.js";
import { departuresWallPage } from "./modules/stations/page.js";
import { createStationFavourites, favouritesNow, type StationFavourites } from "./modules/stations/favourites.js";
import { stationFavouritesStore } from "./modules/stations/privacy.js";
import { stationRoutes } from "./modules/stations/routes.js";
import { createBins, type Bins } from "./modules/bins/collections.js";
import { binsRoutes, withBinsCard } from "./modules/bins/routes.js";
import { createDeliveries, type Deliveries } from "./modules/deliveries/deliveries.js";
import { deliveriesRoute, wordsFor } from "./modules/deliveries/routes.js";
import { withDeliveriesCard } from "./modules/deliveries/card.js";
import { deliveriesStore } from "./modules/deliveries/privacy.js";
import { setUpEmail, type EmailWiring } from "./modules/email/setup.js";
import { pairedFrom, pictureScreens, screensPage } from "./modules/screens/screens.js";
import { screensRoute } from "./modules/screens/routes.js";
import { explorerClientFor } from "./modules/rtt/source.js";
import { createTrainExplorer, type TrainExplorer } from "./modules/trainexplorer/explorer.js";
import { createPlatformMemory, platformStore } from "./modules/trainexplorer/platforms.js";
import { trainExplorerRoutes, type OpenWall } from "./modules/trainexplorer/routes.js";
import { createJourneySearch, type JourneySearch } from "./modules/journeys/search.js";
import { journeyRoutes } from "./modules/journeys/routes.js";
import { createTrainPage } from "./modules/journeys/page.js";
import { trainShareRoutes } from "./modules/trainshare/routes.js";
import { createTrainShare } from "./modules/trainshare/share.js";
import { boardWaysFor, createShareTaps, withShareTap } from "./modules/trainshare/taps.js";
import { createRailStations, type RailStations } from "./modules/railstations/stations.js";
import { createRailRadar, type RailRadar } from "./modules/railradar/radar.js";
import { railRadarRoutes } from "./modules/railradar/routes.js";
import { radarPage } from "./modules/railradar/view.js";
import { leavePlanRoutes } from "./modules/leaveplan/routes.js";
import { leavePlannerFor } from "./modules/leaveplan/wire.js";
import type { Disruptions } from "./modules/disruptions/disruptions.js";
import { disruptionRoutes } from "./modules/disruptions/routes.js";
import { disruptionsFor, startDisruptions } from "./modules/disruptions/setup.js";
import { withDisruptionCard, withDisruptionLine } from "./modules/disruptions/wire.js";
import { lastStore, lastTickMs, withLastTake, withLastTap, type LastJourney } from "./modules/trainlines/last.js";
import { createRouteStations, trainLinesFor } from "./modules/trainlines/wire.js";
import { trainLinesRoutes } from "./modules/trainlines/routes.js";
import { expiry } from "./modules/expiry/routes.js";
import type { ExpiryChecker } from "./modules/expiry/checker.js";
import { kept, runDoctor, type DoctorSources, type Tries } from "./modules/system/doctor.js";
import { featuresShown } from "./modules/system/shown.js";
import { watchers } from "./modules/watchers/routes.js";
import { createTrainFollow, watchReserve, watcherClient } from "./modules/watchers/train.js";
import { wallTrainWatches, withTrainWatchCard } from "./modules/watchers/train-card.js";
import type { Watchers } from "./modules/watchers/watchers.js";
import { catchUpDoctorMs, createCatchUp, type CatchUp } from "./modules/catchup/catchup.js";
import { catchUp } from "./modules/catchup/routes.js";
import { modes } from "./modules/modes/routes.js";
import type { Modes } from "./modules/modes/modes.js";
import { reminders } from "./modules/reminders/routes.js";
import { talk } from "./modules/talk/routes.js";
import { mostLater, type Reminders } from "./modules/reminders/reminders.js";
import { chores } from "./modules/chores/routes.js";
import { createChores, type Chores } from "./modules/chores/chores.js";
import type { Nightly } from "./modules/chores/nightly.js";
import { nightlyRoutes } from "./modules/chores/nightly-routes.js";
import { sessions } from "./modules/sessions/routes.js";
import type { Sessions } from "./modules/sessions/sessions.js";
import { spotify, type SpotifyParts } from "./modules/spotify/routes.js";
import { spotifyFor } from "./modules/spotify/setup.js";
import { notebookPhotoRead, wall, wallCookie, wallReads } from "./modules/wall/routes.js";
import { projector, type TvRemote } from "./modules/projector/routes.js";
import type { Projector } from "./modules/projector/projector.js";
import { morning } from "./modules/morning/routes.js";
import { looking } from "./modules/wall/looking.js";
import { search, settingItems, type SearchReaders } from "./modules/search/search.js";
import { createRoutines, mostRoutines, routineRoutes, type Routines } from "./modules/routines/routines.js";
import { heldFor, movesFor, officeFrom } from "./modules/routines/starts.js";
import type { Morning, MorningView } from "./modules/morning/morning.js";
import { events, wallReach } from "./modules/events/routes.js";
import { updateJobOf, watchedServices } from "./modules/imagewatch/images.js";
import { createLastNight } from "./modules/morning/last-night.js";
import { mostPerDay, type EventFeed } from "./modules/events/feed.js";
import { createJarvisDesk, runningMs, type JarvisDesk } from "./modules/wall/jarvis.js";
import { wand } from "./modules/wand/routes.js";
import { wallVoice } from "./modules/wall/voice-routes.js";
import type { WallVoice } from "./modules/wall/voice.js";
import { loudness } from "./modules/wall/loudness-routes.js";
import type { LoudnessStore } from "./modules/wall/loudness.js";
import { createWand, type Wand } from "./modules/wand/wand.js";
import { createAirMoves } from "./modules/airmoves/moves.js";
import { airMovesRoutes } from "./modules/airmoves/routes.js";
import { createKeptBest } from "./modules/maze/kept.js";
import { createMaze, type Maze } from "./modules/maze/maze.js";
import { mazeRoutes } from "./modules/maze/routes.js";
import { gamePage } from "./modules/nunchuk/hand.js";
import { setUpNunchuk } from "./modules/nunchuk/setup.js";
import { createTurning } from "./modules/nunchuk/turning.js";
import { createTrainSeen, trainPageMore } from "./modules/wall/page-data.js";
import { guestServerMap, serverMapPage } from "./modules/wall/server-map.js";
import { createJarvisSwitches, switchboardPage } from "./modules/wall/switchboard.js";
import { createJarvisVolumes } from "./modules/wall/jarvis-volumes.js";
import { createTally, readBootTime, securityPage, type Tally } from "./modules/wall/security.js";
import { healthPage, type HealthPage } from "./modules/wall/health.js";
import { codePage, commitsOf, heatDays, testsOf } from "./modules/wall/code.js";
import { howPage } from "./modules/wall/how.js";
import { brainPage, createBrainMaps } from "./modules/wall/brain.js";
import { readRecords, timelinePage, type DecisionRecord } from "./modules/wall/timeline.js";
import { growthPage } from "./modules/wall/growth.js";
import { growthRoutes } from "./modules/wall/growth-routes.js";
import { pageMap } from "./modules/wall/page-map.js";
import { createFolderPick, folderMap, guessHome } from "./modules/wall/folders.js";
import { mostToday, todayPage } from "./modules/wall/today.js";
import { cardOnlyPages, hiddenLook, hiddenNow, isPrivate, pageShownMs, resolvePage, wallPages, shownMsOf } from "./modules/wall/pages.js";
import { fullPages, homePage, nameThere, nothingLeft, pageOf, placeHidden, titleOfPlace } from "./modules/wall/places.js";
import { rememberPage } from "./modules/wall/remember.js";
import { weatherPage, weatherTop } from "./modules/wall/weather.js";
import { showMumPage, type TourStop } from "./modules/wall/show-mum.js";
import { keptShowOff, showOffPage } from "./modules/wall/show-off.js";
import { codeCounts, type CodeCounts } from "./modules/wall/code-counts.js";
import { createAnswered } from "./modules/wall/answered.js";
import { createMonthTally, monthTallyStore, talliedBins, type MonthTally } from "./modules/wall/month-tally.js";
import { wifiPage, type GuestWifiSettings } from "./modules/wifi/wifi.js";
import { modesPage } from "./modules/wall/modes-page.js";
import { createSky, type Sky } from "./modules/sky/sky.js";
import { sky as skyRoutes, skyWall } from "./modules/sky/routes.js";
import { createSpaceStation, type SpaceStation } from "./modules/sky/station.js";
import { cityWindowPage } from "./modules/wall/city-window.js";
import type { Status } from "./modules/system/alerts.js";
import { createNetwork, type Network } from "./modules/network/network.js";
import { network } from "./modules/network/routes.js";
import { networkOn } from "./modules/network/settings.js";
import { createWhoHome, homeSources, withArrivals, type WhoHome } from "./modules/whohome/home.js";
import { reminderWatch } from "./modules/reminders/waits.js";
import { laterStore } from "./modules/reminders/later.js";
import { createMedia, type Media } from "./modules/mediapage/page.js";
import { mediaPageRoutes, type LookUp } from "./modules/mediapage/routes.js";
import { lookUpSeerr } from "./modules/mediapage/seerr-request.js";
import { mediaOn } from "./modules/mediapage/settings.js";
import { createLibrary, type Library } from "./modules/library/library.js";
import { libraryWallPage } from "./modules/library/page.js";
import { libraryRoutes } from "./modules/library/routes.js";
import { createBeszel } from "./modules/beszel/read.js";
import { containers } from "./modules/beszel/routes.js";
import type { Beszel } from "./modules/beszel/types.js";
import { createKuma } from "./modules/kuma/read.js";
import { monitors } from "./modules/kuma/routes.js";
import type { Kuma } from "./modules/kuma/types.js";
import { createUpdates } from "./modules/updates/read.js";
import { updates as updatesRoutes } from "./modules/updates/routes.js";
import type { Updates } from "./modules/updates/types.js";
import { createDrill } from "./modules/drill/read.js";
import { backupDrill } from "./modules/drill/routes.js";
import type { Drill } from "./modules/drill/types.js";
import { withDrill } from "./modules/wall/security-drill.js";
import { createMission } from "./modules/mission/mission.js";
import { mission } from "./modules/mission/routes.js";
import type { Mission } from "./modules/mission/types.js";
import { missionPage } from "./modules/wall/mission.js";
import { createForecast } from "./modules/forecast/forecast.js";
import { forecast as forecastRoutes } from "./modules/forecast/routes.js";
import type { Forecast } from "./modules/forecast/types.js";
import { createForecastHere, type ForecastHere } from "./modules/forecast/here.js";
import { createGithub } from "./modules/github/read.js";
import { github } from "./modules/github/routes.js";
import type { Github } from "./modules/github/types.js";
import { githubPage } from "./modules/wall/github.js";
import { memoryWatch } from "./modules/memwatch/routes.js";
import { memoryUse } from "./modules/memwatch/use.js";
import { memoryPage } from "./modules/wall/memory.js";
import { createDevices, type Devices } from "./modules/devices/devices.js";
import { devices as devicesRoutes } from "./modules/devices/routes.js";
import { createExplorer, type Explorer } from "./modules/explorer/explorer.js";
import { explorer as explorerRoutes } from "./modules/explorer/routes.js";
import { createHouseMap, type HouseMap } from "./modules/housemap/housemap.js";
import { houseMapRoutes } from "./modules/housemap/routes.js";
import { houseMapStore } from "./modules/housemap/privacy.js";
import { createRoomGadgets } from "./modules/roomtwin/gadgets.js";
import { askedAgain, createRoomLive, doctorAgainMs, remembered } from "./modules/roomtwin/live.js";
import { createRoomTwin, type RoomTwin } from "./modules/roomtwin/roomtwin.js";
import { roomTwinRoutes } from "./modules/roomtwin/routes.js";
import { mapPage } from "./modules/wall/map-page.js";
import { createMapMarks } from "./modules/wall/map-marks.js";
import { mapMarksRoutes } from "./modules/wall/map-marks-routes.js";
import { createSteam } from "./modules/steam/read.js";
import { steam } from "./modules/steam/routes.js";
import type { Steam } from "./modules/steam/types.js";
import { createXbox } from "./modules/xbox/read.js";
import { xbox } from "./modules/xbox/routes.js";
import { createFootball } from "./modules/football/read.js";
import { football as footballRoutes, type FootballParts } from "./modules/football/routes.js";
import { footballView } from "./modules/football/spoilers.js";
import type { Football } from "./modules/football/types.js";
import { createWatchedStore, type WatchedStore } from "./modules/football/watched.js";
import { footballPage } from "./modules/wall/football.js";
import type { Xbox } from "./modules/xbox/types.js";
import { gameNow, readersOf } from "./modules/games/now.js";
import { createPlayTime, type PlayTime } from "./modules/playtime/watch.js";
import { playTime } from "./modules/playtime/routes.js";
import { playTimePage } from "./modules/wall/playtime.js";
import { createCommute, type Commute } from "./modules/commute/log.js";
import { commuteRoutes } from "./modules/commute/routes.js";
import { commuteWaysFor } from "./modules/commute/settings.js";
import { commutePage } from "./modules/wall/commute.js";
import { createAchievements, quietModes, type Achievements } from "./modules/achievements/watch.js";
import { achievements } from "./modules/achievements/routes.js";
import { createFriends } from "./modules/friends/read.js";
import { friends as friendsRoutes } from "./modules/friends/routes.js";
import type { Friends } from "./modules/friends/types.js";
import { createProjects } from "./modules/projects/read.js";
import { createNextStore } from "./modules/projects/next.js";
import { projects as projectsRoutes } from "./modules/projects/routes.js";
import type { NextStore, Projects } from "./modules/projects/types.js";
import { projectsPage } from "./modules/wall/projects.js";
import { createProjectPages, projectsR9 } from "./modules/wall/projects-r9.js";
import { projectKey, projectsOn } from "./modules/projects/settings.js";
import { createBrainSearch, type BrainSearch } from "./modules/projects/brain.js";
import { projectBrain } from "./modules/projects/brain-routes.js";
import { lastRoutes, printThing, type ThingReads } from "./modules/projects/things.js";
import { createMakingStore, makingPersonalStore, type MakingStore } from "./modules/projects/making.js";
import { makingRoutes } from "./modules/projects/making-routes.js";
import { changesStore, createChanges } from "./modules/changes/changes.js";
import { changesRoutes } from "./modules/changes/routes.js";
import { createRecent } from "./modules/recent/recent.js";
import { recentRoutes } from "./modules/recent/routes.js";
import { recentStore } from "./modules/recent/privacy.js";
import { createTalkDesk } from "./modules/talk/desk.js";
import { createThinking } from "./modules/talk/thinking.js";
import { thinkingStore } from "./modules/talk/privacy.js";
import { createPatches, noPatches, type Patches } from "./modules/roadmap/patches.js";
import { createRoadmap, emptyRoadmap, roadmapNotRead, roadmapPage, roadmapWhy, type RoadmapReader } from "./modules/roadmap/roadmap.js";
import { sharedPage } from "./modules/shared/page.js";
import { sharedStore } from "./modules/shared/privacy.js";
import { sharedRoutes } from "./modules/shared/routes.js";
import { startCheck } from "./modules/settings/check.js";
import { ownOrigins } from "./modules/settings/flip.js";
import { generalNames, hiddenPagesOf, laterWaiting, trainChangeOf, tramChangeOf, walkOf } from "./modules/settings/general.js";
import { settingsPage } from "./modules/settings/page.js";
import { settingsRoutes } from "./modules/settings/routes.js";
import { placeSays } from "./modules/settings/described.js";
import { waitingGroup } from "./modules/settings/waiting.js";
import { createShared, type Shared } from "./modules/shared/shared.js";
import { createLists, type Lists } from "./modules/lists/lists.js";
import { listsStore } from "./modules/lists/privacy.js";
import { listsRoutes } from "./modules/lists/routes.js";
import { createPrintList, type PrintList } from "./modules/printlist/printlist.js";
import { setUpPrinter, type PrinterParts } from "./modules/printer/setup.js";
import { printerWallReads } from "./modules/printer/routes.js";
import { printListStore } from "./modules/printlist/privacy.js";
import { fiveASideStore } from "./modules/fiveaside/privacy.js";
import { fiveASideRoutes } from "./modules/fiveaside/routes.js";
import { createFiveASide, type FiveASide } from "./modules/fiveaside/scores.js";
import { setUpFilament } from "./modules/filament/setup.js";
import { setUpWorkshopLog } from "./modules/workshoplog/setup.js";
import { printListRoutes } from "./modules/printlist/routes.js";
import { lightsRoutes } from "./modules/lights/routes.js";
import type { Room } from "./modules/lights/room.js";
import { roomParts } from "./modules/lights/setup.js";
import { wakeRoutes } from "./modules/wakelight/routes.js";
import { scenesRoutes } from "./modules/scenes/routes.js";
import { scenesStore } from "./modules/scenes/privacy.js";
import { createSceneStore, type SceneStore } from "./modules/scenes/scenes.js";
import { scenesOn } from "./modules/scenes/setup.js";
import type { WakeLight } from "./modules/wakelight/wake.js";
import { doorRoutes } from "./modules/door/routes.js";
import type { DoorParts } from "./modules/door/setup.js";
import { sensorsRoutes, boardRefused } from "./modules/sensors/routes.js";
import { sensorsStore } from "./modules/sensors/privacy.js";
import { guestSensorsPage, sensorsWallPage } from "./modules/sensors/page.js";
import { boardAllowed, boardPostRoute, loadedSensors, type SensorParts } from "./modules/sensors/setup.js";
import type { WallPresence } from "./modules/sensors/presence.js";
import { isPatchesJob } from "./modules/roadmap/apply-jobs.js";
import { applyRoutes } from "./modules/roadmap/apply-routes.js";
import { createPhoneApply } from "./modules/roadmap/apply.js";
import { setUpBluetooth } from "./modules/gadgets/bluetooth-routes.js";
import { setUpGadgets, type GadgetParts } from "./modules/gadgets/setup.js";
import { faceOf } from "./modules/gadgets/face.js";
import { lampOf } from "./modules/gadgets/lamp.js";
import { doorRefused, throughDoor } from "./modules/gadgets/reach.js";
import { createTv, menuList } from "./modules/gadgets/tv-moves.js";
import { setUpJarvisMoves } from "./modules/gadgets/jarvis-moves.js";
import { createPadAsks } from "./modules/controls/asks.js";
import { controllerScreen, followScreen } from "./modules/gadgets/screen.js";
import { binnedDesk, createPageReview, type PageReview } from "./modules/pagereview/review.js";
import { pageReviewStore } from "./modules/pagereview/privacy.js";
import { pageReviewRoutes } from "./modules/pagereview/routes.js";
import { roadmapRoutes } from "./modules/roadmap/routes.js";
import { calendar as calendarRoutes, google as googleRoutes } from "./modules/google/routes.js";
import { googleFor, type GoogleParts } from "./modules/google/setup.js";
import { calendarPage, wallCalendarDays } from "./modules/wall/calendar.js";
import { mail as mailRoutes } from "./modules/google/mail-routes.js";
import { mailPage } from "./modules/wall/mail.js";
import { createSlideShow, setsPage } from "./modules/wall/sets.js";
import { createPins, type HoldOpen } from "./modules/wall/pin.js";
import { pinRoutes } from "./modules/wall/pin-routes.js";
import { builtPage, createBuiltPages, keptAsPages, type BuiltCard, type BuiltPages } from "./modules/wall/built.js";
import { builtRoutes } from "./modules/wall/built-routes.js";
import { createSpend, type Spend } from "./modules/spend/spend.js";
import { spendRoutes } from "./modules/spend/routes.js";
import { createTimings, type Timings } from "./modules/timings/timings.js";
import { timingsRoutes } from "./modules/timings/routes.js";
import { createPhrases, type Phrases } from "./modules/phrases/phrases.js";
import { phrasesRoutes } from "./modules/phrases/routes.js";
import { patternRoutes } from "./modules/patterns/routes.js";
import type { Patterns } from "./modules/patterns/service.js";
import { imageUpdates } from "./modules/imagewatch/routes.js";
import { createRestarts, isRestartJob, restartApps, restartJobOf, type Restarts } from "./modules/chores/restart.js";
import { slowestConnection } from "./modules/connections/answer-times.js";
import type { SwitchChanges } from "./modules/settings/switch-changes.js";
import { restartRoutes } from "./modules/chores/restart-routes.js";
import { isUseJob } from "./modules/use/jobs.js";
import { useRoutes } from "./modules/use/routes.js";
import { createServerUse } from "./modules/use/use.js";
import { createDogLog, type DogLog } from "./modules/dogs/log.js";
import { dogRoutes } from "./modules/dogs/routes.js";
import { createPrivacyStores, type PersonalStore } from "./modules/privacy/stores.js";
import { createJarvisLogDesk, type JarvisLogDesk } from "./modules/privacy/jarvis.js";
import { personalStores, type StoreParts } from "./modules/privacy/setup.js";
import { privacy } from "./modules/privacy/routes.js";
import { leftoverStores, type LeftoverFiles } from "./modules/privacy/leftover.js";
import { createDeckbuilder, type Deckbuilder } from "./modules/deckbuilder/deckbuilder.js";
import { deckbuilderGameRoutes, deckbuilderRoutes, plainHttpGame } from "./modules/deckbuilder/routes.js";
import { soundRoutes } from "./modules/sounds/routes.js";
import type { SoundStore } from "./modules/sounds/store.js";
import { createNotebook, type Notebook } from "./modules/notebook/book.js";
import { notebookRoutes } from "./modules/notebook/routes.js";
import { notebookPage } from "./modules/wall/notebook.js";
import { inboxPath } from "./modules/diary/diary.js";
import { createDrawer, type Drawer } from "./modules/parts/drawer.js";
import { createSizeBook } from "./modules/parts/sizes.js";
import { dealsHook } from "./modules/parts/deals-hook.js";
import { partRoutes } from "./modules/parts/routes.js";
import { boxRoutes } from "./modules/parts/box-routes.js";
import { boxDayFile } from "./modules/parts/box-day.js";
import { createParty, partyEveryMs, type Party } from "./modules/party/party.js";
import { partyPage, partyRoutes } from "./modules/party/routes.js";
import { createCountdowns, type Countdowns } from "./modules/countdowns/countdowns.js";
import { countdownRoutes } from "./modules/countdowns/routes.js";
import { createInbox, type Inbox } from "./modules/inbox/inbox.js";
import { inboxStore } from "./modules/inbox/privacy.js";
import { inboxRoutes } from "./modules/inbox/routes.js";
import { createCantDoCopy, type CantDoCopy } from "./modules/cantdo/cantdo.js";
import { createFaults, faultsTidyMs, withoutGuest, faultCaps, type Faults, type FaultScene } from "./modules/faults/faults.js";
import { faultsStore } from "./modules/faults/privacy.js";
import { faultsRoutes } from "./modules/faults/routes.js";
import { cantDoStore } from "./modules/cantdo/privacy.js";
import { cantDoRoutes } from "./modules/cantdo/routes.js";
import { withCountdowns } from "./modules/countdowns/wall.js";
import { partyWallPage } from "./modules/wall/party.js";
import { sendToNtfy, type Notification } from "./modules/notify/notifier.js";
import { notify } from "./modules/notify/routes.js";
import type { Batcher } from "./modules/notify/batch.js";
import { createExplainer, explainFacts, type Explainer } from "./modules/explain/explain.js";
import { explainRoutes } from "./modules/explain/routes.js";
import { choresDir } from "./modules/chores/setup.js";
import { createTeach, withTeachCard, type Teach } from "./modules/teach/teach.js";
import { teachRoutes } from "./modules/teach/routes.js";
import { openPageNames } from "./modules/opens/ids.js";
import { createOpens, opensStore, type Opens } from "./modules/opens/opens.js";
import { opensRoutes } from "./modules/opens/routes.js";
import { missedStore } from "./modules/controls/privacy.js";
import { controlsWallRoutes } from "./modules/controls/routes.js";
import { setUpControls } from "./modules/controls/setup.js";
import { createTrail, trailDesk } from "./modules/wall/trail.js";
import { countedDesk, wallOpenId, wallOpenedRoute, wallOpenedRoutes, wallOpens, wallTitles } from "./modules/opens/wall.js";
import { usedLine } from "./modules/opens/used.js";
import { createLive } from "./modules/circuits/live.js";
import { circuitRoutes } from "./modules/circuits/routes.js";
import { circuitsStore } from "./modules/circuits/privacy.js";
import { createCircuitStore, type CircuitStore } from "./modules/circuits/store.js";
import { pcStore } from "./modules/pc/privacy.js";
import { pcRoutes } from "./modules/pc/routes.js";
import { driveWallReads } from "./modules/robots/drive-routes.js";
import { setUpRobots, type RobotParts } from "./modules/robots/setup.js";
import { createFilmStore, filmsFolder } from "./modules/drive/film.js";
import { createLogStore, drivesPersonal, logsFolder } from "./modules/drive/log-store.js";
import { createRaceStore, raceFile } from "./modules/drive/race-store.js";
import { setUpDriveMode } from "./modules/drive/setup.js";
import { driveModeKeys, driveModeWallReads, notYourKey } from "./modules/drive/who.js";
import { modelPictureRead, modelsRoutes } from "./modules/models/routes.js";
import { createModelParts, type ModelParts } from "./modules/models/setup.js";
import { dataDir } from "./modules/modes/setup.js";
import { modelSearchStore } from "./modules/models/privacy.js";
import { modelsWallPage } from "./modules/models/wall-page.js";
import { createModelLibrary, type ModelLibrary } from "./modules/modellibrary/library.js";
import { modelLibraryStore } from "./modules/modellibrary/privacy.js";
import { libraryWallReads, modelLibraryRoutes } from "./modules/modellibrary/routes.js";
import { handSliced, type TakesSliced } from "./modules/modellibrary/to-printer.js";
import { shapeWallReads } from "./modules/shapes/routes.js";
import { setUpShapes } from "./modules/shapes/setup.js";
import { foundBy } from "./modules/modellibrary/setup.js";
import { createModelViews } from "./modules/modellibrary/view.js";
import { modelWallPage } from "./modules/modellibrary/wall-page.js";
import { rendersWallRead } from "./modules/renders/routes.js";
import { setUpRenders, type RenderSet } from "./modules/renders/setup.js";
import type { Blender } from "./modules/renders/blender.js";
import { designStore } from "./modules/design/privacy.js";
import { designRoutes } from "./modules/design/routes.js";
import { createDesignParts, type DesignParts } from "./modules/design/setup.js";
import { voiceRoutes } from "./modules/voice/routes.js";
import { createPcStore, type PcStore } from "./modules/pc/store.js";
import { pcPhotoRoutes } from "./modules/pc/photo-routes.js";
import { createIdeasDesk, type IdeasDesk } from "./modules/forge/ideas.js";
import { ideasRoutes } from "./modules/forge/ideas-routes.js";
import { forgeStore } from "./modules/forge/privacy.js";
import { forgeRoutes } from "./modules/forge/routes.js";
import { createForgeStore, type ForgeStore } from "./modules/forge/store.js";
import { filmsRoutes } from "./modules/explainer/films-routes.js";
import { createFilmsDesk, defaultFilmsADay } from "./modules/explainer/films.js";
import { explainerPersonal } from "./modules/explainer/privacy.js";
import { explainerRoutes } from "./modules/explainer/routes.js";
import { createExplanationStore, type ExplanationStore } from "./modules/explainer/store.js";
import { gadgetStudioPersonal } from "./modules/gadgetstudio/privacy.js";
import { gadgetStudioRoutes } from "./modules/gadgetstudio/routes.js";
import { gadgetStartRoutes } from "./modules/gadgetstudio/start-routes.js";
import { createGadgetStudioStore, type GadgetStudioStore } from "./modules/gadgetstudio/store.js";
import { flightsPersonal } from "./modules/flights/privacy.js";
import { flightsRoutes } from "./modules/flights/routes.js";
import { createFlightStore } from "./modules/flights/store.js";
import { filmVoiceRoutes } from "./modules/explainer/voice-routes.js";
import { createFilmVoice } from "./modules/explainer/voice.js";
import { circuitPage, keepCircuitUp } from "./modules/wall/circuit.js";
import { piecesRoutes } from "./modules/pieces/routes.js";
import { benchPieces, createPieceParts, modelForWalk } from "./modules/pieces/setup.js";
import { setUpGuides, type GuideSet } from "./modules/guides/setup.js";
import { benchFrameRead, setUpBenchCamera } from "./modules/benchcam/setup.js";
import { lightRoutes } from "./modules/benchlight/routes.js";
import { droneRoutes } from "./modules/drone/routes.js";
import { guidePage } from "./modules/guides/wall.js";
import { createBench, heardFrom, oldBenchPages } from "./modules/bench/bench.js";
import { benchedDesk } from "./modules/bench/desk.js";
import { createBenchLook, type BenchLook } from "./modules/bench/look.js";
import { createBuildOnWall, type BuildOnWall } from "./modules/bench/on-wall.js";
import { benchLookRoute, benchRoutes, type Opened as BenchOpened } from "./modules/bench/routes.js";
import { noPrices, pcPrices, pcWallPage, totalOf } from "./modules/wall/pc.js";
import type { OfficeDays } from "./modules/office/days.js";
import { officeRoutes } from "./modules/office/routes.js";
import { lockdownRoutes } from "./modules/lockdown/routes.js";
import type { Lockdown } from "./modules/lockdown/lockdown.js";
import { lockedWallReads, wallLockedOut, withLockdown } from "./modules/lockdown/gate.js";
import { connections as connectionsRoutes } from "./modules/connections/routes.js";
import { goodnightPage } from "./modules/goodnight/goodnight.js";
import { goodnightRoutes } from "./modules/goodnight/routes.js";
import { createConnectionStatus, type ConnectionStatus } from "./modules/connections/status.js";
import { connectionsView, type ConnectionsView } from "./modules/connections/view.js";
import { connectionsPage } from "./modules/wall/connections.js";
import { homeId, type Location } from "./modules/location/location.js";
import { locationRoutes, positionsPath } from "./modules/location/routes.js";
import { joinedHome } from "./modules/location/home.js";
import { createDayMap, type DayMap } from "./modules/daymap/daymap.js";
import { rideAround } from "./modules/daymap/draw.js";
import { createDayTally, type DayTally } from "./modules/daymap/tally.js";
import { dayMapRoutes } from "./modules/daymap/routes.js";
import { pastWay } from "./modules/daymap/way.js";
import { createOutings, isFootball } from "./modules/outings/outings.js";
import { busyActivities, talliedDesk } from "./modules/daymap/desk.js";
import { createRecaps, type RecapSources } from "./modules/recap/recap.js";
import { createSunday, type SaidStore } from "./modules/recap/sunday.js";
import { recapRoutes } from "./modules/recap/routes.js";
import { createWrapped, type Wrapped } from "./modules/wrapped/wrapped.js";
import { wrappedRoutes } from "./modules/wrapped/routes.js";
import { shownYear } from "./modules/wrapped/year.js";
import { guestWrappedPage, wrappedPage } from "./modules/wall/wrapped.js";
import { backupResult, connectionsResult, doctorResult, securityResult, suitesResult } from "./modules/diagnostics/checks.js";
import { createDiagnostics, type Diagnostics } from "./modules/diagnostics/run.js";
import { diagnosticsRoutes } from "./modules/diagnostics/routes.js";
import { createSpeedChecks, createSpeedStore, speedPersonalStore } from "./modules/diagnostics/speed.js";
import { createPictureAsk, pictureRoutes, wallPictureRoute } from "./modules/wall/picture-ask.js";
import { answerName, createAnswerTimes } from "./modules/diagnostics/answer-times.js";
import { gadgetPressPath, pressAgo, speedRoutes, wallSpeedRoute, wallSpeedRoutes } from "./modules/diagnostics/speed-routes.js";
import { diagnosticsPage } from "./modules/wall/diagnostics.js";
import { canvasPictureRead, canvasRoutes, canvasWallReads, canvasWallRoutes } from "./modules/canvas/routes.js";
import { createCanvas, type Canvas } from "./modules/canvas/store.js";
import { guestDesk } from "./modules/canvas/guest.js";
import { createClaudePages, type ClaudePages } from "./modules/canvas/claude-pages.js";
import { claudePageId, claudePageRoutes, claudePageWallReach, claudePageWallRoutes, guestPagesDesk, pageBoxRoutes, pageServeRoute } from "./modules/canvas/page-routes.js";
import { createMusicNow, forgetting, type MusicReader } from "./modules/spotify/now-playing.js";
import { buildPicture, deviceWord, keptPicture, wallDoctorMs, wallTrainsMs, type WallNotes, type WallSources } from "./modules/wall/picture.js";
import { quietLogger, type QuietLogger } from "./request-logs.js";
import { zipsRoutes } from "./modules/zips/routes.js";

export const wallTokenRoutes = new Set([...wallReads, notebookPhotoRead, wallOpenedRoute, wallSpeedRoute, wallPictureRoute, ...controlsWallRoutes, ...printerWallReads, modelPictureRead, ...libraryWallReads, ...shapeWallReads, ...driveWallReads, ...driveModeWallReads, benchFrameRead, rendersWallRead]);

export async function buildApp(options: { logger: boolean | QuietLogger; config: Config; routines?: Routines; routinesFile?: string; planes?: Planes; stationBoards?: StationBoards; stationFavourites?: StationFavourites; stationFavouritesFile?: string; lastTrainFile?: string; pageFavourites?: PageFavourites; pageFavouritesFile?: string; wallMenuFile?: string; wallMissedFile?: string; bins?: Bins; emailParts?: EmailWiring["parts"]; emailDir?: string; deliveries?: Deliveries; deliveriesFile?: string; trainExplorer?: TrainExplorer; journeySearch?: JourneySearch; railStations?: RailStations; railRadar?: RailRadar; disruptions?: Disruptions; routeStations?: RailStations; parts?: Drawer; partsBoxDayFile?: string; dealWatcher?: DealWatcher; dealGuides?: GuideBook; dealStars?: StarBook; trainChanges?: ChangeFeed; onBoard?: OnBoard; expiryChecker?: ExpiryChecker; tries?: { heartbeat: Tries; alerts: Tries }; watchers?: Watchers; doctor?: Partial<DoctorSources>; modes?: Modes; reminders?: Reminders; chores?: Chores; switchChanges?: SwitchChanges; restarts?: Restarts; downs?: Downs; restartDir?: string; sessions?: Sessions; spotify?: SpotifyParts; jarvisDesk?: JarvisDesk; wallSources?: Partial<WallSources>; projector?: Projector; tvs?: TvRemote[]; events?: EventFeed; morning?: Morning; tally?: Tally; bootTime?: (now: Date) => Promise<Date | null>; startedAt?: Date; status?: () => Promise<Status>; catchUp?: CatchUp; decisions?: () => Promise<DecisionRecord[] | null>; codeCounts?: () => Promise<CodeCounts | null>; monthTally?: MonthTally; inboxDays?: () => Promise<WallNotes>; network?: Network; media?: Media; mediaLookUp?: LookUp; wand?: Wand; beszel?: Beszel; kuma?: Kuma; updates?: Updates; drill?: Drill; mission?: Mission; loginSessions?: LoginSessions; sessionsFile?: string; proxyLookup?: ProxyLookup; proxyNow?: () => number; wallNow?: () => number; forecast?: Forecast; github?: Github; devices?: Devices; explorer?: Explorer; houseMap?: HouseMap; houseMapFile?: string; roomTwin?: RoomTwin; roomTwinFile?: string; roomGadgetsFile?: string; projects?: Projects; projectsNext?: NextStore; projectsBrain?: BrainSearch; making?: MakingStore; makingFile?: string; roadmap?: RoadmapReader; patches?: Patches; brainInbox?: string; patchesKeep?: string; patchesBuzz?: (notification: Notification) => Promise<unknown>; google?: GoogleParts; builtPages?: BuiltPages; builtPagesFile?: string; spend?: Spend; spendFile?: string; spendSend?: (notification: Notification) => Promise<void>; patterns?: Patterns; batcher?: Batcher; wallVoice?: WallVoice; nightly?: Nightly; explainer?: Explainer; explainDir?: string; timings?: Timings; phrases?: Phrases; teach?: Teach; whoHome?: WhoHome; opens?: Opens; opensFile?: string; speedFile?: string; circuits?: CircuitStore; circuitsFile?: string; jarvisWaitMs?: number; benchBuildsFile?: string; benchLooksFile?: string; pc?: PcStore; pcFile?: string; explanations?: ExplanationStore; gadgetStudio?: GadgetStudioStore; gadgetStudioFile?: string; explanationsFile?: string; explainerClipsFolder?: string; forge?: ForgeStore; forgeFile?: string; forgeIdeas?: IdeasDesk; forgeIdeasFile?: string; explainerFilmsFile?: string; robots?: RobotParts; driveFile?: string; driveHimselfFile?: string; nunchukFile?: string; airMovesFile?: string; mazeFile?: string; driveLogsFolder?: string; driveFilmsFolder?: string; driveRaceFile?: string; deckbuilder?: Deckbuilder; deckbuilderDir?: string; loudness?: LoudnessStore; sky?: Sky; spaceStation?: SpaceStation; office?: OfficeDays; leave?: LeaveNudge; steam?: Steam; xbox?: Xbox; football?: Football; footballWatched?: WatchedStore; playTime?: PlayTime; achievements?: Achievements; friends?: Friends; lockdown?: Lockdown; trams?: () => Promise<TramsView>; tramsBody?: () => Promise<unknown>; tramRadar?: TramRadar; tramTimetable?: TramTimetable; library?: Library; connections?: ConnectionStatus; dogLog?: DogLog; privacyJarvis?: JarvisLogDesk; privacyFiles?: LeftoverFiles; personalStores?: PersonalStore[]; location?: Location; forecastHere?: ForecastHere; commute?: Commute; dayMap?: DayMap; dayTally?: DayTally; recapStore?: SaidStore; recapNow?: () => Date; wrapped?: Wrapped; wrappedNow?: () => number; diagnostics?: Diagnostics; sounds?: SoundStore; notebook?: Notebook; notebookInbox?: string; party?: Party; partyEveryMs?: number; partyFile?: string; partyLights?: (on: boolean) => void; room?: Room; wakeLight?: WakeLight; scenes?: SceneStore; scenesFile?: string; door?: DoorParts; sensors?: SensorParts; wallPresence?: Pick<WallPresence, "view">; sensorsFiles?: { boards: string; readings: string | null }; gadgets?: GadgetParts; canvas?: Canvas; claudePages?: ClaudePages; claudePagesFolder?: string; countdowns?: Countdowns; phoneInbox?: Inbox; shared?: Shared; sharedFile?: string; lists?: Lists; listsFile?: string; printList?: PrintList; printListFile?: string; fiveASide?: FiveASide; fiveASideFile?: string; printer?: PrinterParts; printerDir?: string; filamentDir?: string; workshopLogDir?: string; filamentDealsDir?: string | null; modelParts?: ModelParts; modelsDir?: string; modelLibrary?: ModelLibrary; designParts?: DesignParts; blender?: Blender; pageReview?: PageReview; pageReviewFile?: string; phoneInboxFile?: string; phoneInboxBuzz?: (notification: Notification) => Promise<void>; reportPing?: (notification: Notification) => Promise<void>; cantDo?: CantDoCopy; cantDoFile?: string; faultsFolder?: string }) {
  const proxy = options.config.trustedProxy === undefined ? undefined : createProxyTrust({ name: options.config.trustedProxy, lookup: options.proxyLookup, now: options.proxyNow, log: (level, facts, message) => app.log[level]({ proxy: facts }, message) });
  const app = Fastify({ logger: options.logger, trustProxy: proxy === undefined ? true : (address: string) => proxy.trusts(address), ajv: strictChecks });
  if (proxy !== undefined) {
    app.addHook("onRequest", async (request) => {
      const headers = request.raw.headers;
      if (!forwardedHeaders.some((name) => headers[name] !== undefined)) return;
      await proxy.fresh();
      if (proxy.trusts(request.raw.socket.remoteAddress)) return;
      for (const name of forwardedHeaders) delete headers[name];
      proxy.ignored();
    });
  }
  if (typeof options.logger === "object" && options.logger.serializers?.req === quietLogger.serializers.req) {
    app.setNotFoundHandler((request, reply) => reply.code(404).send({ message: `Route ${request.raw.method}:${request.raw.url} not found`, error: "Not Found", statusCode: 404 }));
  }
  const startedAt = options.startedAt ?? new Date();
  const tally = options.tally ?? createTally(startedAt);
  const dealWatcher = options.config.features.deals ? options.dealWatcher : undefined;
  const dealsPage = dealWatcher !== undefined && options.config.deals.page === true;
  const expiryChecker = options.config.features.expiryAlerts ? options.expiryChecker : undefined;
  const watching = options.watchers;

  await app.register(cookie);
  app.decorateRequest("caller", "none");
  const loginSessions = options.config.login.sessions === true ? (options.loginSessions ?? createLoginSessions({ file: options.sessionsFile, token: options.config.apiToken, log: (facts, message) => (facts.event === "bad store" || facts.event === "not saved" || facts.event === "token changed" ? app.log.warn({ session: facts }, message) : app.log.info({ session: facts }, message)) })) : undefined;

  const guarded = options.config.login.guard;
  const canvasStore = options.config.canvas?.on === true ? (options.canvas ?? createCanvas()) : undefined;
  const claudePagesStore = canvasStore !== undefined && options.config.canvas?.pages === true ? (options.claudePages ?? createClaudePages({ folder: options.claudePagesFolder, log: (facts, line) => (facts.event === "unreadable" || facts.event === "skipped" || facts.event === "not saved" || facts.event === "not removed" ? app.log.warn({ claudePages: facts }, line) : app.log.info({ claudePages: facts }, line)) })) : undefined;
  const lockdownStore = options.config.lockdown?.on === true ? options.lockdown : undefined;
  const fullTokens = { hub: options.config.apiToken, jarvis: options.config.jarvisToken };
  const sensorsKept = options.config.sensors?.on === true ? (options.sensors ?? (await loadedSensors(options.config, { files: options.sensorsFiles, note: (facts, line) => app.log.warn({ sensors: facts }, line) }))) : undefined;
  const gadgetSet = await setUpGadgets(app, { prefix: "/gadgets", parts: options.gadgets, origins: ownOrigins(options.config.hubHostname), guest: () => guestNow(), locked: () => lockdownStore?.locked() === true , tabs: () => options.config.wall.look === "new", as: () => options.config.jarvisToken ?? options.config.apiToken, pico: { on: options.config.picoGadgets?.on === true, oldPhones: options.config.login.oldPhones === true, server: options.config.hubHostname ?? "", sensors: sensorsKept, lights: options.config.room?.lights != null } });
  const jarvisMoves = setUpJarvisMoves(app, { prefix: "/gadgets", talkOn: options.config.gadgetsTalk === true, guest: () => guestNow(), locked: () => lockdownStore?.locked() === true, still: (id) => gadgetSet.gadgets.find(id) !== null, parts: options.gadgets });
  gadgetSet.register("jarvis", jarvisMoves);
  gadgetSet.lamp(lampOf(options.config));
  gadgetSet.face(faceOf(options.config));
  const guestOnPhone = (request: FastifyRequest): boolean => request.caller === "login" && guestNow();
  const ownerOf = async (request: FastifyRequest): Promise<boolean> => {
    const bearer = tokenFromHeader(request.headers.authorization);
    if (bearer !== undefined) return bearerCaller(bearer, fullTokens) !== null;
    if (loginSessions === undefined) return isAuthorized(request.cookies.hub_token ?? "", options.config.apiToken);
    return (await loginSessions.keyOf(request.cookies[sessionCookie])) !== null;
  };

  const loginOrigins = options.config.login.originCheck === true ? ownOrigins(options.config.hubHostname) : null;
  let refusedElsewhere = 0;
  const elsewhere = (request: FastifyRequest): boolean => {
    if (loginOrigins === null || !loginFromElsewhere(request.method, request.routeOptions.url, request.headers, loginOrigins)) return false;
    refusedElsewhere++;
    request.log.warn({ originCheck: { ...elsewhereFacts(request.method, request.routeOptions.url, request.headers), refused: refusedElsewhere } }, "the phone's login was refused: the request didn't come from one of the hub's own pages");
    return true;
  };

  const faultsNow: { faults?: Faults; keep?: () => boolean } = {};
  const answerTimes = createAnswerTimes(new Date());
  const answerPages = new Set([homePage, ...wallPages.map((page) => page.id)]);
  app.addHook("onResponse", async (request, reply) => {
    const { url } = request.routeOptions;
    if (url !== undefined && reply.statusCode >= 500 && faultsNow.keep?.() === true) faultsNow.faults?.failure({ method: request.method, route: url, status: reply.statusCode, ms: Math.round(reply.elapsedTime) }, new Date());
    if (url !== undefined) answerTimes.took(answerName(request.method, url, request.params, (id) => answerPages.has(id)), reply.elapsedTime);
  });
  app.addHook("onRequest", async (request, reply) => {
    if (request.routeOptions.url === "/auth/login" || request.routeOptions.url === "/auth/logout" || request.routeOptions.url === "/wall/pair" || request.routeOptions.url === "/wall/logout" || request.routeOptions.url === "/gadgets/join") return;
    if (claudePagesStore !== undefined && `${request.method} ${request.routeOptions.url}` === pageServeRoute) return;

    const bearer = tokenFromHeader(request.headers.authorization);
    const held = request.cookies[sessionCookie];
    const fullReach = bearer === undefined ? null : bearerCaller(bearer, fullTokens);
    if (fullReach !== null) {
      request.caller = fullReach;
      return;
    }
    if (bearer === undefined && loginSessions === undefined) {
      if (isAuthorized(request.cookies.hub_token ?? "", options.config.apiToken)) {
        if (elsewhere(request)) return reply.code(403).send(loginElsewhere);
        request.caller = "login";
        return;
      }
    } else if (bearer === undefined && loginSessions !== undefined) {
      const found = await loginSessions.check(held);
      if (found !== null) {
        if (elsewhere(request)) return reply.code(403).send(loginElsewhere);
        if (found.renew && held !== undefined) reply.setCookie(sessionCookie, held, loginCookieFlags(guarded));
        request.caller = "login";
        return;
      }
    }
    const shown = bearer ?? request.cookies[wallCookie] ?? "";
    const routeKey = `${request.method} ${request.routeOptions.url}`;
    const canvasRead = canvasStore !== undefined && (canvasWallReads.has(routeKey) || (options.config.canvas?.pictures === true && routeKey === canvasPictureRead) || (claudePagesStore !== undefined && claudePageWallReach.has(routeKey)));
    if (options.config.features.wall && lockdownStore?.locked() === true && !lockedWallReads.has(routeKey) && (wallTokenRoutes.has(routeKey) || canvasRead) && isAuthorized(shown, options.config.wall.token)) return reply.code(423).send(wallLockedOut);
    const wallRead = wallReads.has(routeKey) || (options.config.labNotebook?.on === true && routeKey === notebookPhotoRead) || routeKey === wallOpenedRoute || routeKey === wallSpeedRoute || routeKey === wallPictureRoute || controlsWallRoutes.has(routeKey) || printerWallReads.has(routeKey) || (options.config.models?.on === true && routeKey === modelPictureRead) || (libraryWallReads as readonly string[]).includes(routeKey) || shapeWallReads.has(routeKey) || driveWallReads.includes(routeKey) || driveModeWallReads.includes(routeKey) || routeKey === benchFrameRead || routeKey === rendersWallRead || canvasRead;
    if (options.config.features.wall && wallRead && isAuthorized(shown, options.config.wall.token)) {
      request.caller = "wall";
      return;
    }
    if (options.config.deckbuilder !== undefined && bearer !== undefined && deckbuilderGameRoutes.has(routeKey) && isAuthorized(bearer, options.config.deckbuilder.token)) {
      if (request.protocol !== "https") return reply.code(403).send(plainHttpGame);
      request.caller = "deckbuilder";
      return;
    }
    const gadgetSeen = throughDoor(gadgetSet.seen(routeKey, bearer, request), request);
    if (gadgetSeen !== null) {
      if (gadgetSeen === "refused" || "door" in gadgetSeen) return reply.code(401).send(gadgetSeen === "refused" ? doorRefused : gadgetSeen);
      request.caller = "gadget";
      return;
    }
    if (sensorsKept !== undefined && routeKey === boardPostRoute) {
      if (!boardAllowed(sensorsKept, bearer, request.protocol)) return reply.code(401).send(boardRefused);
      request.caller = "board";
      return;
    }
    if (options.config.location !== undefined && routeKey === `POST ${positionsPath}` && bearer !== undefined && isAuthorized(bearer, options.config.location.token)) {
      request.caller = "location";
      return;
    }
    if (options.config.features.wall && driveModeKeys.includes(routeKey) && isAuthorized(shown, options.config.wall.token)) return reply.code(403).send(notYourKey);
    if (request.headers.authorization !== undefined || request.cookies.hub_token !== undefined || request.cookies[wallCookie] !== undefined || (loginSessions !== undefined && held !== undefined)) tally.add("token", new Date());
    if (loginSessions !== undefined) {
      if (request.cookies.hub_token !== undefined) reply.clearCookie("hub_token", clearCookieFlags(guarded));
      if (held !== undefined && !(await loginSessions.live(held))) reply.clearCookie(sessionCookie, clearCookieFlags(guarded));
    }
    return reply.code(401).send({ error: "Unauthorized" });
  });

  app.register(health);
      app.register(media, {
      prefix: "/media",
      qbitApiKey: options.config.qbitApiKey,
      jellyfinApiKey: options.config.jellyfinApiKey,
    });
  app.register(auth, { prefix: "/auth", apiToken: options.config.apiToken, guard: options.config.login.guard, tally, sessions: loginSessions });
  const tramSettings = options.config.trams;
  const timetableSettings = options.config.tramTimetable;
  const tramTimetable = timetableSettings === undefined ? undefined : (options.tramTimetable ?? createTramTimetable({ settings: timetableSettings }));
  const tramsBody = tramSettings === undefined ? undefined : (options.tramsBody ?? createTramsBody(tramSettings));
  const tramsRead = tramSettings === undefined && tramTimetable === undefined ? undefined : (options.trams ?? tramsFrom(tramSettings === undefined || tramsBody === undefined ? undefined : tramsOfBody(tramsBody, tramSettings), tramTimetable));
  const tramRadar = radarFor(options.config.tramRadar, tramTimetable, tramsBody, (facts, line) => app.log.info({ tramRadar: facts }, line), options.tramRadar);
  const trainBoard = tramsRead === undefined ? boardFor(options.config.trains) : withTrams(boardFor(options.config.trains), tramsRead, undefined, undefined, tramSettings === undefined);
  const asked: DoctorSources = {
    heartbeat: options.tries?.heartbeat,
    alerts: options.tries?.alerts,
    downloads: (signal) => downloading(options.config.qbitApiKey, signal),
    library: (signal) => libraryCounts(options.config.jellyfinApiKey, signal),
    inbox: () => countWaiting(),
    trains: trainBoard,
    expiries: expiryChecker === undefined ? undefined : (now) => expiryChecker.list(now),
    watchers: watching === undefined ? undefined : () => watching.list(),
    backupExpected: options.config.backupExpected?.staleDays,
    locked: () => lockdownStore?.locked() === true,
    ...options.doctor,
  };
  const doctor: DoctorSources = { ...asked, downloads: kept(asked.downloads), library: kept(asked.library), trains: kept(() => asked.trains()) };
  const drillReader = options.config.drill.on ? (options.drill ?? createDrill({ log: (facts) => app.log.info({ drill: facts }, "read the restore drill") })) : undefined;
  const moreProblems = () => [...(dealWatcher?.problems() ?? []), ...(expiryChecker?.problems() ?? []), ...(drillReader?.problems() ?? [])];
  const listed = featuresShown(options.config, loginSessions !== undefined);
  const withPhrases = options.config.phrases?.on === true ? { ...listed, phrases: true } : listed;
  const withDogs = options.config.dogLog?.on === true ? { ...withPhrases, dogLog: true } : withPhrases;
  const withDeckbuilder = options.config.deckbuilder === undefined ? withDogs : { ...withDogs, deckbuilder: true };
  const withSounds = options.config.houseSounds?.on === true ? { ...withDeckbuilder, houseSounds: true } : withDeckbuilder;
  const withParts = options.config.parts === undefined ? withSounds : { ...withSounds, parts: true };
  const withTvs = options.config.projectorTvs === undefined || !options.config.features.projector ? withParts : { ...withParts, tvs: true };
  const shownFeatures = withTvs === withParts || options.config.projector.host !== "" ? withTvs : { ...withTvs, tvsOnly: true };
  app.register(system, { prefix: "/system", guest: guestOnPhone, features: shownFeatures, moreProblems, doctor, backupStaleDays: options.config.backupExpected?.staleDays });
  const features = options.config.features;
  const catchingUp = options.catchUp ?? createCatchUp({
    repos: options.config.catchUp.repos,
    token: options.config.catchUp.token,
    hub: {
      server: () => runDoctor(features, { ...doctor, waitMs: catchUpDoctorMs }, doctorReads(undefined, moreProblems), new Date()),
      problems: () => doctorReads(undefined, moreProblems).problems(),
      backup: () => doctorReads().backup(),
      inbox: doctor.inbox,
      expiries: doctor.expiries,
      watchers: features.watchers ? doctor.watchers : undefined,
    },
  });
  app.register(catchUp, { prefix: "/catch-up", guest: guestOnPhone, features, catchUp: catchingUp });
  const teaching = features.catchUp && options.config.teach !== undefined ? (options.teach ?? createTeach({ repo: options.config.teach.repo, commits: (days, now) => catchingUp.commits(days, now) })) : undefined;
  app.register(teachRoutes, { prefix: "/teach", teach: teaching });
  app.register(memory, { prefix: "/memory", features: options.config.features });
  const feed = options.config.features.events ? options.events : undefined;
  const phoneWatch = createPhoneWatch();
  app.register(zipsRoutes, { prefix: "/zips", ntfyTopic: options.config.ntfyTopic });
  app.register(phone, { prefix: "/phone", features: options.config.features, ntfyTopic: options.config.ntfyTopic, ring: options.config.phone, events: feed, watch: phoneWatch });
  app.register(trains, { prefix: "/trains", locked: () => lockdownStore?.locked() === true, features: options.config.features, settings: options.config.trains, changes: options.config.features.trainAlerts ? options.trainChanges : undefined, ...(tramsRead === undefined ? {} : { board: trainBoard }) });
  const shareTaps = options.config.trainShare !== undefined && options.config.trainExplorer !== undefined ? createShareTaps() : undefined;
  const onBoard = options.config.features.trainAlerts && (options.config.trainWatch?.change === true || options.config.leave?.nudge === true) ? withShareTap(options.onBoard, shareTaps, options.leave) : undefined;
  const leaveNudge = options.config.features.trainAlerts && options.config.leave?.nudge === true ? options.leave : undefined;
  const lastTrain: { of?: LastJourney } = {};
  app.register(onBoardRoute, { prefix: "/trains/on-board", onBoard: withLastTap(onBoard, { note: async (way, leaves, at) => lastTrain.of?.note(way, leaves, at) }, (at) => myTrain?.way(at) ?? "out", leaveNudge) });
  app.register(leaveRoute, { prefix: "/trains/leave", nudge: leaveNudge, ...(tramsRead === undefined || !options.config.features.trains ? {} : { tram: async (train: string | null) => tramOfTrain(await doctor.trains?.(), train) }) });
  app.register(tramsRoute, { prefix: "/trams", trams: tramsRead, radar: tramRadar, compare: options.config.tramRadar?.from === "live", ...(tramTimetable === undefined ? {} : { stops: () => tramTimetable.stops() }) });
  const planesReader = options.config.planes === undefined ? undefined : (options.planes ?? createPlanes(options.config.planes));
  app.register(planesRoute, { prefix: "/planes", planes: planesReader?.view });
  const stationBoards = options.config.stationBoards === undefined ? undefined : (options.stationBoards ?? createStationBoards(options.config.stationBoards, { log: (facts, line) => app.log.info({ stations: facts }, line) }));
  const stationWall = stationBoards !== undefined && features.wall;
  const stationFavourites = stationBoards === undefined ? undefined : (options.stationFavourites ?? createStationFavourites({ file: options.stationFavouritesFile, note: (facts, line) => app.log.info({ stations: facts }, line) }));
  const ownStations = { from: options.config.trains.from, change: options.config.trains.journey?.at ?? null, to: options.config.trains.to };
  app.register(stationRoutes, { prefix: "/stations", favourites: stationFavourites, own: ownStations, boards: stationBoards, openWall: stationWall ? (by, tab) => (binnedPage("departures") ? "binned" : hiddenNow(options.config.wall.privatePages, wallMode?.() ?? null)("departures") ? "private" : (desk.openPage(guestNow() ? "anystation" : tab, by, Date.now()), "opened")) : undefined });
  const monthTally = features.wall && options.config.wall.showMum !== undefined ? (options.monthTally ?? createMonthTally({ log: (facts, line) => app.log.warn({ monthTally: facts }, line) })) : undefined;
  const answered = monthTally === undefined ? undefined : createAnswered();
  const plainBins = options.config.bins === undefined ? undefined : (options.bins ?? createBins({ settings: options.config.bins }));
  const binsReader = plainBins === undefined || monthTally === undefined ? plainBins : talliedBins(plainBins, monthTally);
  app.register(binsRoutes, { prefix: "/bins", bins: binsReader, mode: () => (options.config.features.modes && options.modes !== undefined ? options.modes.view().mode : null) });
  app.register(expiry, { prefix: "/expiry", guest: guestOnPhone, features: options.config.features, checker: expiryChecker });
  app.register(watchers, { prefix: "/watchers", features: options.config.features, watchers: watching, act: options.config.watchersAct === true });
  app.register(modes, { prefix: "/mode", features: options.config.features, modes: options.config.features.modes ? options.modes : undefined });
  app.register(reminders, { prefix: "/reminders", features: options.config.features, reminders: options.config.features.reminders ? options.reminders : undefined });
  const nightly = options.config.nightly?.on === true && options.config.features.chores ? options.nightly : undefined;
  app.register(nightlyRoutes, { prefix: "/chores", nightly });
  app.register(morning, { prefix: "/morning", features: options.config.features, morning: options.config.features.morning ? options.morning : undefined, nightly: nightly === undefined ? undefined : (now) => nightly.view(now) });
  app.register(projector, { prefix: "/projector", features: options.config.features, projector: options.config.features.projector ? options.projector : undefined, tvs: options.config.projectorTvs === undefined ? undefined : { list: options.tvs ?? [], open: options.config.projectorTvs.open } });
  for (const tv of options.tvs ?? []) tv.gate?.use(() => (lockdownStore?.locked() === true ? "locked" : guestNow() ? "guest" : null));
  const screenSettings = features.projector ? options.config.screens : undefined;
  app.register(screensRoute, { prefix: "/screens", page: screenSettings === undefined ? undefined : () => screensPage(screenSettings, options.config.projectorTvs?.list ?? [], pairedFrom(options.projector, options.tvs)) });
  app.register(chores, { prefix: "/chores", features: options.config.features, chores: options.config.features.chores ? options.chores : undefined, phoneFlipsByPage: options.config.settings?.flip === true });
  app.register(sessions, { prefix: "/sessions", features: options.config.features, sessions: options.config.features.sessions ? options.sessions : undefined });
  const signInSession = async (request: FastifyRequest) => (loginSessions === undefined || tokenFromHeader(request.headers.authorization) !== undefined ? (request.caller === "jarvis" ? "token jarvis" : "token") : `login ${(await loginSessions.keyOf(request.cookies[sessionCookie])) ?? "none"}`);
  const spotifyMade = options.config.features.spotify ? (options.spotify ?? spotifyFor(options.config.spotify, (line) => app.log.info(line), () => lockdownStore?.locked() === true)) : undefined;
  const spotifyParts = spotifyMade === undefined ? undefined : { ...spotifyMade, client: forgetting(spotifyMade.client, () => musicNow?.forget()) };
  const musicNow: MusicReader | undefined = spotifyMade === undefined ? undefined : createMusicNow({ client: spotifyMade.client, dip: spotifyMade.dip, covers: spotifyMade.covers, deviceWord });
  app.register(spotify, { prefix: "/spotify", features: options.config.features, spotify: spotifyParts, guest: () => guestNow(), sessionOf: signInSession });
  const talkDesk = createTalkDesk();
  const thinking = createThinking();
  app.register(talk, { prefix: "/talk", features: options.config.features, wand: options.config.features.wall && options.config.wall.wand, desk: talkDesk, thinking, photo: { on: options.config.talkPhoto?.on === true, origins: ownOrigins(options.config.hubHostname), ownerOf: signInSession }, guest: () => guestNow(), shut: () => (lockdownStore?.locked() === true ? "locked" : guestNow() ? "guest" : null), ...(options.config.features.memoryUpload ? { saveNote: (note: { title: string; text: string }) => saveNote(options.notebookInbox ?? inboxPath, note, new Date()) } : {}) });
  const jarvisChanges = createChanges();
  app.register(changesRoutes, { prefix: "/changes", changes: jarvisChanges, desk: options.config.features.talk ? talkDesk : undefined, guestNow: () => guestNow() });
  const recentSaid = features.talk ? createRecent({ locked: () => lockdownStore?.locked() === true }) : undefined;
  if (recentSaid !== undefined) lockdownStore?.whenLocked?.(() => void recentSaid.clear());
  app.register(recentRoutes, { prefix: "/recent", recent: recentSaid, changes: jarvisChanges, desk: features.talk ? talkDesk : undefined, shut: () => (lockdownStore?.locked() === true ? "locked" : guestNow() ? "guest" : null) });
  const officeDays = options.config.officeDays === undefined ? undefined : options.office;
  app.register(officeRoutes, { prefix: "/office-days", office: officeDays, trainDays: options.config.features.trainAlerts ? options.config.trainAlerts.days : undefined });
  const shown: WallSources = {
    mode: features.modes && options.modes !== undefined ? () => (options.modes as Modes).view() : undefined,
    doctor: kept(() => runDoctor(features, { ...doctor, waitMs: catchUpDoctorMs }, doctorReads(undefined, moreProblems), new Date()), () => (Date.now() - startedAt.getTime() < wallDoctorMs ? wallTrainsMs : wallDoctorMs)),
    problems: () => doctorReads(undefined, moreProblems).problems(),
    backup: () => doctorReads().backup(),
    trains: features.trains ? kept(() => doctor.trains(), wallTrainsMs) : undefined,
    reminders: features.reminders && options.reminders !== undefined ? () => (options.reminders as Reminders).list() : undefined,
    deals: dealWatcher === undefined ? undefined : (now) => dealWatcher.status(now),
    playing: spotifyParts === undefined ? undefined : () => (musicNow as MusicReader).playing(),
    morning: features.morning && options.morning !== undefined ? (now) => (options.morning as Morning).view(now) : undefined,
    notes: features.memoryInbox && options.config.wall.notes ? () => (options.inboxDays ?? inboxDays)() : undefined,
    queue: spotifyParts === undefined || !options.config.wall.music ? undefined : () => (musicNow as MusicReader).queue(),
    sessions: features.sessions && options.sessions !== undefined ? () => (options.sessions as Sessions).list() : undefined,
    ...(officeDays === undefined ? {} : { officeDay: (now: Date) => officeDays.officeToday(now), weather: options.config.forecast.on ? () => forecastReader?.read().summary ?? null : undefined }),
    ...options.wallSources,
  };
  const playingSeen = shown.playing === undefined ? undefined : remembered(shown.playing, options.wallNow);
  const doctorSeen = shown.doctor === undefined ? undefined : remembered(shown.doctor, options.wallNow);
  if (playingSeen !== undefined) shown.playing = playingSeen.read;
  if (doctorSeen !== undefined) shown.doctor = doctorSeen.read;
  const skyReader = features.wall && options.config.wall.sky !== undefined ? (options.sky ?? createSky(options.config.wall.sky)) : undefined;
  const spaceStation = features.wall && options.config.wall.sky !== undefined ? (options.spaceStation ?? createSpaceStation(options.config.wall.sky, { log: (facts, words) => app.log.info({ spaceStation: facts }, words) })) : undefined;
  const picture = keptPicture(withBinsCard(withTeachCard(() => withLeavePage(withLeave(withArrivals(buildPicture(shown, { speaking: options.config.wall.speaking, remote: options.config.wall.remote, wand: features.wall && options.config.wall.wand, weatherTop: options.config.forecast.on ? options.config.wall.weatherTop : "off", standby: options.config.wall.standby, music: options.config.wall.music, bigTimer: features.reminders && options.config.wall.bigTimer === true, trainAlerts: features.trainAlerts ? options.config.trainAlerts : null, modeLooks: features.modes && options.config.wall.modeLooks === true, lowPower: options.config.wall.lowPower === true, screens: pictureScreens(options.config.screens), cityStandby: options.config.wall.cityStandby === true, shapedOrbit: options.config.wall.shapedOrbit === true, voice: features.wall && options.config.wall.voice === true, musicBars: features.wall && options.config.wall.music && options.config.wall.musicBars === true, jarvisDrives: options.config.jarvisDrives?.on === true, sky: skyReader !== undefined, surfaces: options.config.wall.surfaces === true, cast: features.wall && options.config.wall.cast === true, sparks: options.config.achievements?.on === true, backupStaleDays: options.config.backupExpected?.staleDays, touch: features.wall && options.config.wall.wand && options.config.wall.touch === true, hands: features.wall && options.config.wall.wand && options.config.wall.hands === true, glow: features.wall ? options.config.wall.glow : undefined, glowStates: features.wall && options.config.wall.glowStates === true, look: options.config.wall.look }, new Date()), homeSeen), leaveNudge), leaveNudge, options.config.leave), teaching), binsReader), undefined, undefined, () => wallMode?.() ?? null);
  const deliveredPicture = withDeliveriesCard(picture, () => (deliveriesReader === undefined ? undefined : wordsFor(deliveriesReader, options.config.google?.reader === true)), () => guestNow());
  const countdownStore = options.config.countdowns?.on === true ? (options.countdowns ?? createCountdowns({ note: (facts, line) => app.log.info({ countdowns: facts }, line) })) : undefined;
  app.register(countdownRoutes, { prefix: "/countdowns", countdowns: countdownStore });
  const phoneInbox = options.config.phoneInbox?.on === true ? (options.phoneInbox ?? createInbox({ file: options.phoneInboxFile, note: (facts, line) => app.log.info({ phoneInbox: facts }, line) })) : undefined;
  app.register(inboxRoutes, { prefix: "/inbox", inbox: phoneInbox, guest: () => guestNow(), buzz: options.config.ntfyTopic === "" ? undefined : (options.phoneInboxBuzz ?? ((notification) => sendToNtfy(options.config.ntfyTopic, notification))) });
  const sharedThings = options.config.shared?.on === true ? (options.shared ?? createShared({ file: options.sharedFile, note: (facts, line) => app.log.info({ shared: facts }, line) })) : undefined;
  app.register(sharedRoutes, { prefix: "/shared", shared: sharedThings, guest: () => guestNow() });
  const keptLists = options.config.lists?.on === true ? (options.lists ?? createLists({ file: options.listsFile, note: (facts, line) => app.log.info({ lists: facts }, line) })) : undefined;
  app.register(listsRoutes, { prefix: "/lists", lists: keptLists, guest: () => guestNow() });
  const printList = options.printList ?? createPrintList({ file: options.printListFile, note: (facts, line) => app.log.info({ printList: facts }, line) });
  const modelParts = options.config.models?.on === true ? (options.modelParts ?? createModelParts({ dataDir: options.modelsDir ?? dataDir, thingiverseToken: options.config.models.thingiverseToken, log: (facts, line) => app.log.info({ models: facts }, line) })) : undefined;
  app.register(modelsRoutes, { prefix: "/models", on: modelParts !== undefined, models: modelParts?.models, pictures: modelParts?.pictures, thingiverse: options.config.models?.thingiverseToken != null, guest: () => guestNow(), locked: () => lockdownStore?.locked() === true });
  const modelLibrary = options.modelLibrary ?? createModelLibrary({ dir: options.modelsDir ?? dataDir, note: (facts, line) => app.log.info({ modelLibrary: facts }, line) });
  const modelViews = createModelViews((id) => bench.picked("model", id));
  const pieceParts = createPieceParts({ dir: options.modelsDir ?? dataDir, library: modelLibrary, views: modelViews, walk: () => guideWalk, note: (facts, line) => app.log.info({ pieces: facts }, line) });
  modelLibrary.onGone((id) => pieceParts.gone(id, guideSet.desk));
  const slicedTaker: { take?: TakesSliced } = {};
  app.register(modelLibraryRoutes, { prefix: "/model-library", library: modelLibrary, views: modelViews, guest: () => guestNow(), locked: () => lockdownStore?.locked() === true, sliced: (model) => handSliced(modelLibrary, model, slicedTaker.take, (facts, line) => app.log.info({ modelLibrary: facts }, line)), found: modelParts === undefined ? undefined : foundBy(modelParts.models), pageOpen: () => desk.view(Date.now()).page?.id === "bench", colours: () => workshopLogSet.parts.colours() });
  const designParts = options.designParts ?? createDesignParts({ dir: options.modelsDir ?? dataDir, most: options.config.modelDesign?.most });
  app.register(designRoutes, { prefix: "/design", on: options.config.modelDesign?.on === true, waitMs: options.jarvisWaitMs, ...designParts, sizes: async () => (await sizeBook?.view())?.sizes ?? [], library: modelLibrary, views: modelViews, guest: () => guestNow(), locked: () => lockdownStore?.locked() === true, pageOpen: () => desk.view(Date.now()).page?.id === "bench" });
  app.register(printListRoutes, { prefix: "/print-list", list: printList, guest: () => guestNow(), locked: () => lockdownStore?.locked() === true });
  const fiveASide = options.fiveASide ?? createFiveASide({ file: options.fiveASideFile, note: (facts, line) => app.log.info({ fiveASide: facts }, line) });
  app.register(fiveASideRoutes, { prefix: "/five-a-side", scores: fiveASide, guest: () => guestNow(), locked: () => lockdownStore?.locked() === true });
  app.register(voiceRoutes, { prefix: "/voice", token: options.config.jarvisToken !== undefined, guest: () => guestNow(), locked: () => lockdownStore?.locked() === true, origins: ownOrigins(options.config.hubHostname), whenLocked: (listener) => lockdownStore?.whenLocked?.(listener) });
  const counted = withCountdowns(deliveredPicture, countdownStore);
  const trainCarded = withTrainWatchCard(counted, options.config.watchTrains === true ? watching : undefined, () => guestNow());
  const carded = withDisruptionCard(trainCarded, () => disruptionWatch);
  const wallPicture = lockdownStore === undefined ? carded : withLockdown(carded, () => lockdownStore.locked());
  const phoneLogin = async (request: FastifyRequest): Promise<string | null> => {
    if (request.headers.authorization !== undefined || loginSessions === undefined) return null;
    const key = await loginSessions.keyOf(request.cookies[sessionCookie]);
    return key === null ? null : `login ${key}`;
  };
  app.register(lockdownRoutes, { prefix: "/lockdown", lockdown: lockdownStore, phoneLogin, sessions: loginSessions !== undefined, confirm: options.config.lockdown?.confirm === true });
  const trainsShown = shown.trains;
  const doctorShown = shown.doctor;
  const remindersShown = shown.reminders;
  const notesShown = shown.notes;
  const jarvisSwitches = createJarvisSwitches();
  const jarvisVolumes = options.config.settingsGeneral?.on === true ? createJarvisVolumes() : undefined;
  const timingsStore = options.config.timings?.on === true ? (options.timings ?? createTimings()) : undefined;
  const phrasesStore = options.config.phrases?.on === true ? (options.phrases ?? createPhrases()) : undefined;
  const brainMaps = createBrainMaps();
  const byHand = { dealsAi: options.config.deals.ai, loginGuard: options.config.login.guard, loginSessions: options.config.login.sessions === true };
  const guestNow = () => features.modes && options.modes !== undefined && options.modes.view().mode === "guest";
  const wallMode = features.modes && options.modes !== undefined ? () => (options.modes as Modes).view().mode : undefined;
  const networkReader = networkOn(options.config.network) ? (options.network ?? createNetwork(options.config.network, { log: (facts) => app.log.info({ network: facts }, "read the network"), server: options.config.hubHostname })) : undefined;
  app.register(network, { prefix: "/network", guest: guestOnPhone, network: networkReader });
  const whoHome = options.config.whoHome === undefined || networkReader === undefined ? undefined : (options.whoHome ?? createWhoHome(options.config.whoHome, homeSources(() => networkReader.page(false), options.config.network), { log: (facts) => app.log.info({ whoHome: facts }, "who's home"), mode: wallMode, server: options.config.hubHostname }));
  const locationReader = options.config.location === undefined ? undefined : options.location;
  app.register(locationRoutes, { location: locationReader, lan: options.config.location?.lan, refused: () => app.log.warn({ location: { refused: "not-tailnet" } }, "a position came from outside the tailnet") });
  const placesHome = options.config.location?.home === true ? locationReader?.home : undefined;
  const homeSeen = joinedHome(whoHome, placesHome);
  const homeLeaving = homeSeen?.departures ?? placesHome?.departures;
  if (leaveNudge !== undefined && homeLeaving !== undefined) leaveNudge.watchHome(homeLeaving);
  if (features.reminders) options.reminders?.watch?.(reminderWatch({ office: officeDays, leave: leaveNudge, alerts: features.trainAlerts ? options.config.trainAlerts : undefined, arrivals: whoHome?.arrivals }));
  const mediaReader = mediaOn(options.config.media) ? (options.media ?? createMedia(options.config.media, { jellyfin: options.config.jellyfinApiKey, qbit: options.config.qbitApiKey }, { log: (facts) => app.log.info({ media: facts }, "read the media page") })) : undefined;
  const mediaSettings = options.config.media;
  const mediaLookUp: LookUp = options.mediaLookUp ?? ((kind, mediaId) => lookUpSeerr({ url: mediaSettings.seerrUrl, key: mediaSettings.seerrKey, kind, mediaId }));
  app.register(mediaPageRoutes, { prefix: "/media", media: mediaReader, requests: options.config.media.requests, lookUp: mediaLookUp });
  const googleParts = options.config.google === undefined ? undefined : (options.google ?? googleFor(options.config.google, (line) => app.log.info(line)));
  const librarySettings = options.config.library;
  const libraryReader = librarySettings === undefined ? undefined : (options.library ?? createLibrary(librarySettings, { log: (facts, line) => app.log.info({ library: facts }, line), subscriptions: googleParts?.youtube }));
  const libraryWall = libraryReader !== undefined && options.config.features.wall;
  app.register(libraryRoutes, { prefix: "/library", guest: () => guestNow(), library: libraryReader, play: librarySettings?.play === true, phone: librarySettings?.phone === true, youtube: librarySettings?.youtube !== null && librarySettings?.youtube !== undefined, openWall: libraryWall ? (by) => {
    if (binnedPage("library")) return "binned";
    if (hiddenNow(options.config.wall.privatePages, wallMode?.() ?? null)("library")) return "private";
    desk.openPage("library", by, Date.now());
    return "opened";
  } : undefined });
  const beszelReader = options.config.beszel.on ? (options.beszel ?? createBeszel(options.config.beszel, { log: (facts) => app.log.info({ beszel: facts }, "read beszel"), swap: options.config.memoryWatch?.on === true })) : undefined;
  app.register(containers, { prefix: "/containers", beszel: beszelReader });
  const githubReader = options.config.github.on ? (options.github ?? createGithub(options.config.github, { scan: true, log: (facts) => app.log.info({ github: facts }, "read github") })) : undefined;
  app.register(github, { prefix: "/github", github: githubReader });
  const devicesTracker = options.config.devices.on ? (options.devices ?? createDevices({ log: (facts, line) => app.log.info({ devices: facts }, line) })) : undefined;
  const devicesNetwork = networkReader === undefined ? undefined : () => networkReader.page(false);
  app.register(devicesRoutes, { prefix: "/devices", devices: devicesTracker, guest: () => guestNow(), network: devicesNetwork });
  const explorerReader = options.config.explorer.on && devicesTracker !== undefined ? (options.explorer ?? createExplorer({ devices: devicesTracker })) : undefined;
  app.register(explorerRoutes, { prefix: "/explorer", explorer: explorerReader, guest: () => guestNow() });
  const houseMap = options.config.houseMap?.on === true && devicesTracker !== undefined ? (options.houseMap ?? createHouseMap({ file: options.houseMapFile, devices: { page: (guest) => devicesTracker.page(guest, devicesNetwork) }, explorer: explorerReader, mode: wallMode, log: (facts, line) => app.log.info({ houseMap: facts }, line) })) : undefined;
  app.register(houseMapRoutes, { prefix: "/house-map", houseMap, guest: () => guestNow() });
  const roomTwin = options.config.roomTwin?.on === true ? (options.roomTwin ?? createRoomTwin({ file: options.roomTwinFile, devices: devicesTracker === undefined ? undefined : { page: (guest) => devicesTracker.page(guest, devicesNetwork) }, log: (facts, line) => app.log.info({ roomTwin: facts }, line) })) : undefined;
  const roomGadgets = roomTwin === undefined ? undefined : createRoomGadgets({ file: options.roomGadgetsFile, live: gadgetSet.live, readable: () => gadgetSet.gadgets.whole?.() !== false, boards: sensorsKept === undefined ? undefined : () => sensorsKept.sensors.view(options.gadgets?.now?.() ?? new Date()), log: (facts, line) => app.log.info({ roomTwin: facts }, line) });
  if (roomGadgets !== undefined) gadgetSet.gadgets.watch((id) => void roomGadgets.forget(id));
  const wallDrawn: { at: number | null } = { at: null };
  const roomSky = skyReader ?? (roomTwin !== undefined && options.config.forecast.on ? createSky(options.config.forecast) : undefined);
  const roomLive = roomTwin === undefined ? undefined : createRoomLive({
    sky: roomSky === undefined ? undefined : () => roomSky.page(),
    weather: options.config.forecast.on ? () => weatherTop(forecastReader?.read() ?? null, false).sky : undefined,
    tvs: features.projector ? () => (options.tvs ?? []).map((tv) => tv.remote.status()) : undefined,
    projector: features.projector && options.projector !== undefined ? () => (options.projector as Projector).status() : undefined,
    wall: !features.wall ? undefined : () => {
      const { page } = desk.view(options.wallNow?.() ?? Date.now());
      return { title: page === null ? "Home" : titleOfPlace(page.id), drawnAt: wallDrawn.at };
    },
    playing: playingSeen?.last,
    doctor: doctorSeen === undefined ? undefined : askedAgain(doctorSeen, doctorAgainMs, options.wallNow),
    problems: shown.problems,
    printer: options.config.printer === undefined ? undefined : () => (printerSet.parts as PrinterParts).watch.facts(),
  }, { now: options.wallNow, log: (facts, line) => app.log.warn({ roomTwin: facts }, line) });
  app.register(roomTwinRoutes, { prefix: "/room-twin", roomTwin, live: roomLive, gadgets: roomGadgets, guest: () => guestNow(), locked: () => lockdownStore?.locked() === true });
  const steamSettings = options.config.steam;
  const steamReader = steamSettings?.on === true ? (options.steam ?? createSteam(steamSettings, { log: (facts) => app.log.info({ steam: facts }, "read steam") })) : undefined;
  app.register(steam, { prefix: "/steam", steam: steamReader });
  const xboxReader = options.config.xbox?.on === true ? (options.xbox ?? createXbox(options.config.xbox, { log: (facts) => app.log.info({ xbox: facts }, "read xbox") })) : undefined;
  app.register(xbox, { prefix: "/xbox", xbox: xboxReader });
  const footballSettings = options.config.football;
  const footballParts: FootballParts | undefined = footballSettings?.on === true ? { settings: footballSettings, reader: options.football ?? createFootball(footballSettings, { log: (facts) => app.log.info({ football: facts }, "read football") }), watched: options.footballWatched ?? createWatchedStore({ note: (facts, line) => app.log.warn({ football: facts }, line) }) } : undefined;
  app.register(footballRoutes, { prefix: "/football", football: footballParts });
  const consoleOn = devicesTracker?.consoleOn === undefined ? undefined : () => devicesTracker.consoleOn?.() ?? null;
  const gameReaders = readersOf({ steam: steamReader, xbox: xboxReader, console: consoleOn, now: Date.now });
  const playTimeReader = options.config.playTime?.on === true && (steamReader !== undefined || xboxReader !== undefined) ? (options.playTime ?? createPlayTime({ readers: readersOf({ steam: steamReader, xbox: xboxReader, now: Date.now }), log: (facts) => app.log.info({ playTime: facts }, "note play time") })) : undefined;
  app.register(playTime, { prefix: "/playtime", guest: guestOnPhone, playTime: playTimeReader });
  const rideOf = async (day: string, leaves: string): Promise<number | null> => {
    const whole = await dayMapReader?.whole?.(day === londonNow(new Date()).day ? "today" : "yesterday");
    const ride = whole === undefined || whole.view.day !== day ? null : rideAround(whole.legs, clockMinutes(leaves) ?? 0);
    return ride === null ? null : Math.round(ride.to - ride.from);
  };
  const commuteLog = options.config.commute?.on === true && features.trainAlerts ? (options.commute ?? createCommute(commuteWaysFor({ trains: options.config.trains, alerts: options.config.trainAlerts, leave: options.config.leave, home: options.config.trainWatch?.home ?? null }), { note: (facts, line) => app.log.warn({ commute: facts }, line) })) : undefined;
  commuteLog?.rides?.((day, _way, leaves) => rideOf(day, leaves));
  app.register(commuteRoutes, { prefix: "/commute", commute: commuteLog });
  const wrappedReader = options.config.wrapped?.on === true ? (options.wrapped ?? createWrapped({ playTime: playTimeReader, location: locationReader, github: githubReader })) : undefined;
  app.register(wrappedRoutes, { prefix: "/wrapped", wrapped: wrappedReader, guest: () => guestNow(), now: options.wrappedNow });
  const achievementsReader = options.config.achievements?.on === true && (steamReader !== undefined || xboxReader !== undefined) ? (options.achievements ?? createAchievements({ readers: gameReaders, feed, quiet: () => quietModes.includes(features.modes && options.modes !== undefined ? options.modes.view().mode : "normal"), log: (facts) => app.log.info({ achievements: facts }, "check achievements") })) : undefined;
  app.register(achievements, { prefix: "/achievements", achievements: achievementsReader });
  const recapSources: RecapSources = {
    ...(locationReader === undefined ? {} : { days: async () => {
      const view = await locationReader.view();
      return [view.today, ...view.days].map((day) => ({ day: day.day, visits: day.visits }));
    } }),
    ...(feed === undefined ? {} : { events: (day: string) => {
      const today = feed.answer(0, "owner", mostPerDay);
      if (today.day === day) return today.events;
      const earlier = feed.previous(0, "owner").filter((event) => londonNow(new Date(event.at)).day === day);
      return earlier.length === 0 ? null : earlier;
    } }),
    ...(playTimeReader?.played === undefined ? {} : { played: async (from: number, to: number) => {
      await playTimeReader.load();
      return (playTimeReader.played as (from: number, to: number) => number)(from, to);
    }, week: async () => {
      await playTimeReader.load();
      const view = playTimeReader.view();
      return { minutes: view.week.minutes, lastWeek: view.lastWeek.minutes };
    } }),
    ...(features.catchUp && options.config.catchUp.repos.length > 0 ? { commits: async (days: number, now: Date) => {
      const counts = new Map<string, number>();
      const reports = await catchingUp.commits(days, now);
      if (!reports.some((repo) => "days" in repo)) throw new Error("no repo's commits could be read");
      for (const repo of reports) if ("days" in repo) for (const day of repo.days) counts.set(day.day, (counts.get(day.day) ?? 0) + day.commits.length);
      return counts;
    } } : {}),
  };
  const recaps = options.config.recap?.on === true ? createRecaps(recapSources, { now: options.recapNow }) : undefined;
  const sunday = recaps !== undefined && options.config.recap?.sunday === true ? createSunday({ recaps, store: options.recapStore, mode: wallMode ?? (() => null), now: options.recapNow, log: (facts) => app.log.info({ recap: facts }, "the sunday recap"), used: async (from, to) => usedLine(await appOpens.between(from, to), wallTitles) }) : undefined;
  app.register(recapRoutes, { recaps, sunday, guest: () => guestNow() });
  if (achievementsReader !== undefined && shown.sparks === undefined) shown.sparks = () => achievementsReader.sparks();
  const friendsReader = options.config.gamesFriends?.on === true && (steamReader !== undefined || xboxReader !== undefined) ? (options.friends ?? createFriends({ steam: steamReader === undefined ? undefined : steamSettings, xbox: xboxReader, mine: () => gameNow(gameReaders), log: (facts) => app.log.info({ friends: facts }, "read friends") })) : undefined;
  app.register(friendsRoutes, { prefix: "/friends", friends: friendsReader });
  if (friendsReader !== undefined && features.wall && shown.friends === undefined)
    shown.friends = () => friendsReader.fresh();
  const projectsReader = projectsOn(options.config.projects) ? (options.projects ?? createProjects(options.config.projects, { log: (facts) => app.log.info({ projects: facts }, "read the projects") })) : undefined;
  const projectsNext = projectsReader === undefined ? undefined : (options.projectsNext ?? createNextStore());
  const dayTally = options.config.dayMap !== undefined && locationReader !== undefined ? (options.dayTally ?? createDayTally({ folder: null })) : undefined;
  const recentSongs = options.config.dayMap?.music === true ? spotifyParts?.client.recent?.bind(spotifyParts.client) : undefined;
  const dayMapReader = dayTally === undefined || locationReader === undefined ? undefined : (options.dayMap ?? createDayMap({ location: locationReader, tally: dayTally, games: playTimeReader === undefined ? undefined : () => playTimeReader.sessions(), commits: projectsReader === undefined ? undefined : () => projectsReader.read(), events: feed === undefined ? undefined : () => feed.answer(0, "owner"), recent: recentSongs }, { music: recentSongs !== undefined, log: (facts) => app.log.info({ dayMap: facts }, "the day map") }));
  app.register(dayMapRoutes, { dayMap: dayMapReader, guest: () => guestNow() });
  if (dayMapReader !== undefined) {
    dayMapReader.start();
    app.addHook("onClose", async () => dayMapReader.stop());
  }
  app.register(projectsRoutes, { prefix: "/projects", projects: projectsReader, next: projectsNext, guestNow: () => guestNow(), log: (facts) => app.log.info({ projectNext: facts }, "saved a project's next step") });
  const projectsBrain = projectsReader !== undefined && options.config.projectsBrain?.on === true ? (options.projectsBrain ?? createBrainSearch()) : undefined;
  app.register(projectBrain, { prefix: "/projects", projects: projectsReader, brain: projectsBrain, guestNow: () => guestNow(), log: (facts) => app.log.info({ projectBrain: facts }, "searched the brain for a project") });
  const roadmapReader = options.config.roadmap?.on === true ? (options.roadmap ?? createRoadmap()) : roadmapNotRead;
  const patchesIn = options.patches ?? createPatches();
  app.register(roadmapRoutes, { prefix: "/roadmap", roadmap: roadmapReader, patches: patchesIn, notes: () => notesWaiting(options.brainInbox), locked: () => lockdownStore?.locked() === true, guestNow: () => guestNow() });
  const projectPages = projectsReader !== undefined && features.wall ? createProjectPages(() => projectsReader.read().projects, wallPages.flatMap((page) => page.say)) : undefined;
  app.register(googleRoutes, { prefix: "/google", auth: googleParts?.auth, origins: ownOrigins(options.config.hubHostname), guest: guestNow, sessionOf: signInSession });
  app.register(calendarRoutes, { prefix: "/calendar", calendar: googleParts?.calendar });
  const calendarReader = googleParts?.calendar;
  const morningDay = features.morning && features.wall;
  const outings = calendarReader === undefined || locationReader === undefined ? undefined : createOutings({ calendar: calendarReader, location: locationReader, way: (from, to, left, arrived) => pastWay(locationReader, from, to, left, arrived), mode: () => wallMode?.() ?? null, log: (facts) => app.log.info({ outings: facts }, "worked out a walk") });
  if (calendarReader !== undefined && (officeDays !== undefined || morningDay) && shown.calendar === undefined) shown.calendar = () => calendarReader.read(2);
  app.register(mailRoutes, { prefix: "/mail", mail: googleParts?.mail, ...(options.config.google?.reader === true ? { reader: { guest: () => guestNow(), locked: () => lockdownStore?.locked() === true } } : {}) });
  const mailReader = googleParts?.mail;
  const deliveriesReader = options.config.deliveries?.on === true && mailReader !== undefined ? (options.deliveries ?? createDeliveries({ mail: mailReader, file: options.deliveriesFile, log: (line) => app.log.info(line) })) : undefined;
  app.register(deliveriesRoute, { prefix: "/deliveries", deliveries: deliveriesReader, guest: () => guestNow(), locked: () => lockdownStore?.locked() === true, reader: options.config.google?.reader === true });
  const emailSet = setUpEmail(app, { prefix: "/email", on: options.config.google?.reader === true, auth: googleParts?.auth, mail: googleParts?.mail, parts: options.emailParts, dir: options.emailDir, guest: () => guestNow(), locked: () => lockdownStore?.locked() === true, whenLocked: (listener) => lockdownStore?.whenLocked?.(listener), mode: wallMode, reminders: features.reminders ? options.reminders : undefined, send: options.config.ntfyTopic === "" ? undefined : (notification) => sendToNtfy(options.config.ntfyTopic, notification), origins: ownOrigins(options.config.hubHostname) });
  const beszelRead = beszelReader === undefined ? undefined : () => beszelReader.read();
  const memoryRead = beszelRead === undefined || options.config.memoryWatch?.on !== true ? undefined : beszelRead;
  app.register(memoryWatch, { prefix: "/memory-watch", read: memoryRead });
  const kumaReader = options.config.kuma.on ? (options.kuma ?? createKuma(options.config.kuma, { log: (facts) => app.log.info({ kuma: facts }, "read kuma") })) : undefined;
  app.register(monitors, { prefix: "/monitors", kuma: kumaReader });
  const kumaRead = kumaReader === undefined ? undefined : () => kumaReader.read();
  const updatesReader = options.config.updates.on ? (options.updates ?? createUpdates({ log: (facts) => app.log.info({ updates: facts }, "read the update count") })) : undefined;
  app.register(updatesRoutes, { prefix: "/updates", updates: updatesReader });
  app.register(backupDrill, { prefix: "/backup-drill", drill: drillReader });
  const missionReader = options.config.mission?.on === true ? (options.mission ?? createMission({ log: (facts) => app.log.info({ mission: facts }, "read the lab's reports") })) : undefined;
  app.register(mission, { prefix: "/mission", mission: missionReader });
  app.register(notify, { prefix: "/notify", batcher: options.config.notifyBatch?.on === true ? options.batcher : undefined });
  const updatesRead = updatesReader === undefined ? undefined : () => updatesReader.read();
  const mapMarks = features.wall && options.config.wall.map === true && options.config.wall.mapMarks === true ? createMapMarks() : undefined;
  const folderPick = features.wall && options.config.wall.folders === true ? createFolderPick() : undefined;
  const builtStore = features.wall && options.config.wall.builtPages ? (options.builtPages ?? createBuiltPages({ file: options.builtPagesFile, log: (facts, line) => (facts.event === "kept" || facts.event === "forgot" ? app.log.info({ builtPages: facts }, line) : app.log.warn({ builtPages: facts }, line)) })) : undefined;
  const builtShelf = (): BuiltCard[] => {
    const on: Record<BuiltCard, boolean> = { train: shown.trains !== undefined, weather: forecastReader !== undefined && options.config.wall.weather, reminder: shown.reminders !== undefined, morning: shown.morning !== undefined, music: shown.playing !== undefined, deals: shown.deals !== undefined, server: shown.doctor !== undefined, backup: true, alerts: true, notes: shown.notes !== undefined };
    return (Object.keys(on) as BuiltCard[]).filter((card) => on[card]);
  };
  const forecastReader = options.config.forecast.on ? (options.forecast ?? createForecast(options.config.forecast, { log: (facts) => app.log.info({ forecast: facts }, "read the forecast") })) : undefined;
  const hereReader = forecastReader === undefined || options.config.forecastHere === undefined || locationReader === undefined ? undefined : (options.forecastHere ?? createForecastHere(options.config.forecast, { forecast: forecastReader, position: () => locationReader.position(), guest: () => guestNow(), hereLog: (facts) => app.log.info({ forecastHere: facts }, "the forecast where you are") }));
  app.register(forecastRoutes, { prefix: "/forecast", forecast: forecastReader, compare: options.config.forecast.source === "both", here: hereReader });
  if (forecastReader !== undefined && morningDay && shown.forecast === undefined) shown.forecast = () => forecastReader.read();
  app.register(skyRoutes, { prefix: "/sky", sky: skyReader, station: spaceStation });
  app.register(skyWall, { prefix: "/wall/sky", sky: skyReader });
  const trainSeen = createTrainSeen();
  const growthRead = features.wall && options.config.wall.cityGrowth === true ? async () => growthPage(await (options.decisions ?? readRecords)().catch(() => null), new Date()) : undefined;
  app.register(growthRoutes, { prefix: "/city/growth", growth: growthRead });
  const connectionStatus = options.config.connections?.on === true ? (options.connections ?? createConnectionStatus()) : undefined;
  const connectionsRead = connectionStatus === undefined ? undefined : async (): Promise<ConnectionsView> => {
    const now = new Date();
    const expiries = expiryChecker === undefined ? null : await expiryChecker.list(now).catch(() => "failed" as const);
    return connectionsView(connectionStatus, options.config, Array.isArray(expiries) ? expiries : null, expiries === null ? "off" : expiries === "failed" ? "failed" : "ok", now.getTime());
  };
  app.register(connectionsRoutes, { prefix: "/connections", read: connectionsRead });
  const goodnightRead = options.config.goodnight?.on === true ? (now: Date) => goodnightPage({ calendar: calendarReader === undefined ? undefined : () => calendarReader.read(2), office: officeDays === undefined ? undefined : (at) => officeDays.view(at), reminders: features.reminders && options.reminders !== undefined ? () => (options.reminders as Reminders).list() : undefined, leave: options.config.leave, chosen: leaveNudge?.chosen, commute: commuteLog === undefined ? undefined : (at) => commuteLog.view(at), bedtimeUntil: features.modes ? options.config.modes.bedtimeUntil : undefined }, guestNow(), now) : undefined;
  app.register(goodnightRoutes, { prefix: "/goodnight", read: goodnightRead });
  const securityRead = async () => {
    const now = new Date();
    const [backup, bootAt, updates] = await Promise.all([shown.backup().catch(() => null), (options.bootTime ?? readBootTime)(now).catch(() => null), updatesRead === undefined ? undefined : updatesRead().catch(() => null)]);
    const page = securityPage({ guard: options.config.login.guard, wallOn: features.wall, tally: tally.view(now), backup, bootAt, apiAt: startedAt, now, updates, backupStaleDays: options.config.backupExpected?.staleDays, jarvisToken: options.config.jarvisToken !== undefined });
    return drillReader === undefined ? page : withDrill(page, await drillReader.read().catch(() => null));
  };
  const notebook = options.config.labNotebook?.on === true ? (options.notebook ?? createNotebook({ note: (facts, line) => app.log.warn({ notebook: facts }, line) })) : undefined;
  const party = options.config.party?.on === true ? (options.party ?? createParty({ file: options.partyFile, note: (facts, line) => app.log.info({ party: facts }, line), lights: options.config.party.lights ? options.partyLights : undefined })) : undefined;
  const partyClient = spotifyParts?.client;
  if (party !== undefined) {
    const partyTimer = setInterval(() => {
      if (!party.on()) return;
      void party.watch(gameNow(gameReaders), new Date()).catch(() => undefined);
      if (partyClient !== undefined) void partyClient.playing().then((playing) => party.heard(playing), () => undefined);
    }, options.partyEveryMs ?? partyEveryMs);
    partyTimer.unref?.();
    app.addHook("onClose", async () => clearInterval(partyTimer));
  }
  app.register(partyRoutes, { prefix: "/party", party, spotify: partyClient });
  const notebookToBrain = features.memoryUpload ? (note: { title: string; text: string }) => saveNote(options.notebookInbox ?? inboxPath, note, new Date(), undefined, true) : undefined;
  app.register(notebookRoutes, { prefix: "/notebook", notebook, brain: notebookToBrain, guestNow: () => guestNow() });
  const restartsDir = options.restartDir ?? choresDir;
  const restarts = !features.chores || options.chores === undefined ? undefined : (options.restarts ?? createRestarts({
    chores: createChores({ dir: restartsDir, jobs: isRestartJob, log: { info: (fields, message) => app.log.info({ restarts: fields }, message), warn: (fields, message) => app.log.warn({ restarts: fields }, message) } }),
    canPath: join(restartsDir, "results", "runner-can.json"),
    actsOn: () => jarvisSwitches.view(Date.now())?.switches.some(([name, value]) => name === "JARVIS_HUB_ACTIONS" && value === "on") === true,
    guest: guestNow,
    locked: () => lockdownStore?.locked() === true,
    tiles: async () => ((await pageDetails.health?.()) as HealthPage | undefined)?.groups.flatMap((group) => group.tiles) ?? null,
    log: { info: (fields, message) => app.log.info({ restarts: fields }, message), warn: (fields, message) => app.log.warn({ restarts: fields }, message) },
  }));
  const useLog = { info: (fields: Record<string, unknown>, message: string) => app.log.info({ use: fields }, message), warn: (fields: Record<string, unknown>, message: string) => app.log.warn({ use: fields }, message) };
  const serverUse = !features.chores || options.chores === undefined ? undefined : createServerUse({
    chores: createChores({ dir: restartsDir, jobs: isUseJob, log: useLog }),
    results: join(restartsDir, "results"),
    status: options.status ?? readStatus,
    guest: () => guestNow(),
    locked: () => lockdownStore?.locked() === true,
    log: useLog,
  });
  setUpBluetooth(app, { prefix: "/gadgets", dir: features.chores && options.chores !== undefined ? restartsDir : null, origins: ownOrigins(options.config.hubHostname), guest: guestNow, locked: () => lockdownStore?.locked() === true, heard: gadgetSet.padsHeard, service: gadgetSet.padService, now: options.gadgets?.now });
  const patchesLog = { info: (fields: Record<string, unknown>, message: string) => app.log.info({ patches: fields }, message), warn: (fields: Record<string, unknown>, message: string) => app.log.warn({ patches: fields }, message) };
  const phoneApply = !features.chores || options.chores === undefined ? undefined : createPhoneApply({ dir: restartsDir, keep: options.patchesKeep, chores: createChores({ dir: restartsDir, jobs: isPatchesJob, log: patchesLog }), buzz: options.config.ntfyTopic === "" ? undefined : (options.patchesBuzz ?? ((notification) => sendToNtfy(options.config.ntfyTopic, notification))), log: patchesLog.info });
  app.register(applyRoutes, { prefix: "/roadmap/apply", apply: phoneApply, origins: ownOrigins(options.config.hubHostname), guest: () => guestNow(), locked: () => lockdownStore?.locked() === true });
  const pageDetails: Partial<Record<string, () => Promise<unknown>>> = {
    sets: features.wall && options.config.wall.pageSets === true ? async () => setsPage(pageDetails, options.config.wall.privatePages, guestNow(), binnedPage) : undefined,
    train: trainsShown === undefined ? undefined : async () => trainPageMore(await trainsShown(), trainSeen, londonNow(new Date()).day),
    server: doctorShown === undefined ? undefined : async () => guestNow() ? guestServerMap(options.config.hubHostname, options.config.wall.city === true) : serverMapPage(await doctorShown().catch(() => null), beszelRead === undefined ? undefined : await beszelRead().catch(() => null), options.config.hubHostname, options.config.wall.city === true),
    switches: async () => switchboardPage(features, byHand, jarvisSwitches.view(Date.now()), options.config.settings === undefined || guestNow() ? undefined : settingsPage(options.config.settings.seen, features, null), options.config.settings?.flip === true),
    how: async () => howPage(features, jarvisSwitches.view(Date.now()), timingsStore?.summary(new Date())),
    brain: async () => brainPage(brainMaps.view(Date.now()), new Date()),
    roadmap: async () => roadmapPage(await roadmapReader.read().catch(() => emptyRoadmap("failed", roadmapWhy.unread)), await patchesIn.view().catch(() => noPatches)),
    shared: sharedThings === undefined ? undefined : async () => sharedPage(await sharedThings.view()),
    timeline: async () => {
      const choresOn = features.chores && options.chores !== undefined;
      const [records, result] = await Promise.all([(options.decisions ?? readRecords)().catch(() => null), choresOn ? (options.chores as Chores).latest("run-tests").catch(() => null) : null]);
      return timelinePage(records, testsOf(result, choresOn), features.catchUp ? options.config.catchUp.repos.length : null);
    },
    today: feed === undefined ? undefined : async () => {
      const reach = wallReach(wallMode);
      return todayPage(feed.answer(-1, reach, mostToday), reach, new Date());
    },
    phone: features.findPhone ? async () => phonePage(phoneWatch.view(), options.config.phone) : undefined,
    pages: async () => {
      const keptList = builtStore === undefined ? [] : await builtStore.list();
      const kept = keptAsPages(keptList);
      const map = pageMap([...wallPages.filter((page) => (page.id !== "built" || builtStore !== undefined) && !cardOnlyPages.includes(page.id) && !binnedPage(page.id)), ...(binnedPage("built") ? [] : kept)], [...fullPages(pageDetails), ...kept.map((page) => page.id)], options.config.wall.privatePages, guestNow(), kept.map((page) => page.id));
      return starredMap(map, pageFavourites.favourites.list(), pageFavourites.shown, folderPick === undefined ? undefined : (flat) => folderMap(flat, folderPick.opened(desk.view(Date.now()).opens), Object.fromEntries(keptList.map((page) => [page.id, guessHome(page.title, ...page.cards)]))));
    },
    health: doctorShown === undefined ? undefined : async () => {
      const [report, status, beszel, kuma] = await Promise.all([doctorShown().catch(() => null), (options.status ?? readStatus)().catch(() => null), beszelRead === undefined ? undefined : beszelRead().catch(() => null), kumaRead === undefined ? undefined : kumaRead().catch(() => null)]);
      return healthPage(report, status, beszel, kuma);
    },
    code: async () => {
      const now = new Date();
      const choresOn = features.chores && options.chores !== undefined;
      const [result, reports] = await Promise.all([choresOn ? (options.chores as Chores).latest("run-tests").catch(() => null) : null, features.catchUp ? catchingUp.commits(heatDays, now) : null]);
      return codePage(testsOf(result, choresOn), commitsOf(reports, now), nightly?.view(now));
    },
    network: networkReader === undefined ? undefined : async () => networkReader.page(guestNow()),
    media: mediaReader === undefined ? undefined : async () => mediaReader.page(),
    weather: forecastReader === undefined || !options.config.wall.weather ? undefined : async () => weatherPage(forecastReader.read()),
    github: githubReader === undefined ? undefined : async () => githubPage(githubReader.read(), guestNow()),
    connections: connectionsRead === undefined ? undefined : async () => connectionsPage(await connectionsRead(), guestNow()),
    memory: memoryRead === undefined ? undefined : async () => memoryPage(memoryUse(await memoryRead().catch(() => null))),
    devices: devicesTracker === undefined ? undefined : async () => devicesTracker.page(guestNow(), devicesNetwork),
    explorer: explorerReader === undefined ? undefined : async () => explorerReader.page(guestNow()),
    house: houseMap === undefined ? undefined : async () => houseMap.page(guestNow()),
    room: roomTwin === undefined || options.config.wall.roomTwin !== true ? undefined : async () => ({ ...(await roomTwin.wallPage(guestNow())), gadgets: (await roomGadgets?.placed(guestNow() || lockdownStore?.locked() === true).catch(() => [])) ?? [], live: (await roomLive?.read({ guest: guestNow(), locked: lockdownStore?.locked() === true })) ?? null }),
    projects: projectsReader === undefined || projectsNext === undefined || projectPages === undefined ? undefined : async () => {
      const read = projectsReader.read();
      const at = new Date();
      const page = projectsPage(read, await projectsNext.read(), guestNow(), at);
      const opened = projectPages.opened();
      const project = opened === null ? undefined : read.projects.find((one) => projectKey(one.owner, one.name) === opened);
      const brain = project === undefined || guestNow() || projectsBrain === undefined || options.config.wall.projectsBrain !== true ? ("off" as const) : await projectsBrain.find(project.name).catch(() => "failed" as const);
      return { ...page, r9: projectsR9(read.projects, opened, guestNow(), brain, at) };
    },
    calendar: calendarReader === undefined ? undefined : async () => calendarPage(await calendarReader.read(wallCalendarDays), guestNow()),
    mail: mailReader === undefined ? undefined : async () => mailPage(await mailReader.read(), guestNow()),
    library: libraryWall && libraryReader !== undefined ? async () => libraryWallPage(libraryReader, guestNow()) : undefined,
    dealwatch: !dealsPage || dealWatcher === undefined ? undefined : async () => (guestNow() ? dealWallPage(null, true) : dealWallPage(dealPage(dealWatcher, (await options.dealGuides?.read()) ?? {}, new Date()), false)),
    daymap: dayMapReader === undefined || options.config.dayMap?.wall !== true || !features.wall ? undefined : async () => (guestNow() ? { kind: "daymap", guest: true, day: "today" } : dayMapReader.read("today")),
    mum: features.wall && options.config.wall.showMum !== undefined ? async () => showMumPage((options.config.wall.showMum as { stops: TourStop[] }).stops, { weather: forecastReader === undefined ? undefined : () => weatherPage(forecastReader.read()), devices: devicesTracker === undefined ? undefined : () => devicesTracker.page(true, devicesNetwork), network: networkReader === undefined ? undefined : () => networkReader.page(true), containers: beszelRead, sky: skyReader === undefined ? undefined : () => skyReader.summary(), music: shown.playing !== undefined, pagesOn: (id) => !isPrivate(options.config.wall.privatePages, id) && nameThere(id, pageDetails) && !binnedPage(id) }) : undefined,
    showoff: !features.wall || options.config.wall.showMum === undefined ? undefined : keptShowOff(() => showOffPage({ brain: () => brainMaps.view(Date.now()), sky: skyReader === undefined ? undefined : () => skyReader.page(), containers: beszelRead, records: options.decisions ?? readRecords, code: options.codeCounts ?? codeCounts, month: monthTally === undefined ? undefined : () => monthTally.view(new Date()), answers: answered === undefined ? undefined : () => answered.view(Date.now()), network: networkReader === undefined ? undefined : () => networkReader.page(true), boards: stationBoards, pagesOn: (id) => !isPrivate(options.config.wall.privatePages, id) && nameThere(id, pageDetails) && !binnedPage(id) }, new Date()), () => {
      const view = desk.view(Date.now());
      return { opens: view.opens, ageMs: view.page?.ageMs ?? 0 };
    }),
    party: party === undefined ? undefined : async () => {
      const at = new Date();
      return partyWallPage(await partyPage(party, partyClient, at), at);
    },
    notebook: notebook === undefined ? undefined : async () => notebookPage(await notebook.list(), guestNow()),
    circuit: async () => guidePage(guideWalk, desk, options.wallNow?.() ?? Date.now(), guestNow()) ?? keepCircuitUp(desk, guestNow() ? circuitPage(null, null, true) : circuitPage(await circuitStore.opened(), circuitLive.get(), false, circuitLive.age()), options.wallNow?.() ?? Date.now()),
    model: features.wall ? async () => modelWallPage(modelLibrary, modelViews, guestNow(), () => workshopLogSet.parts.colours()) : undefined,
    models: features.wall && modelParts !== undefined ? async () => modelsWallPage(modelParts.models.last(), guestNow()) : undefined,
    sensors: sensorsKept === undefined ? undefined : async () => (guestNow() ? guestSensorsPage() : sensorsWallPage(sensorsKept.sensors.view(new Date()), options.config.filament?.dryHumidity)),
    pc: async () => (guestNow() ? pcWallPage(await pcBuilds.opened(), true, noPrices) : pcWallPage(await pcBuilds.opened(), false, dealsPage ? await pcPrices({ watcher: dealWatcher, drawer: partsDrawer, now: new Date() }) : noPrices)),
    built: builtStore === undefined ? undefined : async () => {
      const showing = builtStore.showing();
      const weather = showing?.cards.includes("weather") === true && forecastReader !== undefined && options.config.wall.weather ? weatherPage(forecastReader.read()) : null;
      return builtPage(showing, builtShelf(), (id) => hiddenNow(options.config.wall.privatePages, wallMode?.() ?? null)(id), weather);
    },
    modes: features.modes && options.modes !== undefined && options.config.wall.modeLooks === true ? async () => modesPage((options.modes as Modes).view()) : undefined,
    commute: commuteLog === undefined ? undefined : async () => commutePage(await commuteLog.view(new Date())),
    wrapped: wrappedReader === undefined ? undefined : async () => (guestNow() ? guestWrappedPage(shownYear(Date.now())) : wrappedPage(await wrappedReader.view(shownYear(Date.now()), true))),
    playtime: playTimeReader === undefined ? undefined : async () => {
      await playTimeReader.load();
      return playTimePage(playTimeReader.view());
    },
    football: footballParts === undefined ? undefined : async () => footballPage(footballView(footballParts.reader.read(), footballParts.settings, await footballParts.watched.load(), Date.now())),
    remember: !options.config.wall.remember || remindersShown === undefined ? undefined : async () => rememberPage(remindersShown(), notesShown === undefined ? undefined : await notesShown().catch(() => "failed" as const), guestNow(), new Date()),
    wifi: options.config.guestWifi === undefined || !features.modes || options.modes === undefined ? undefined : async () => wifiPage(options.config.guestWifi as GuestWifiSettings, guestNow()),
    sky: skyReader === undefined ? undefined : async () => skyReader.page(),
    mission: missionReader === undefined ? undefined : async () => missionPage(await missionReader.read(), guestNow()),
    growth: growthRead,
    window: skyReader === undefined || options.config.wall.cityWindow !== true ? undefined : async () => {
      const now = new Date();
      const [beszel, planes] = await Promise.all([beszelRead === undefined ? undefined : beszelRead().catch(() => null), planesReader === undefined ? undefined : within(planesReader.read())]);
      return cityWindowPage(skyReader.page(), beszel, forecastReader === undefined ? undefined : weatherPage(forecastReader.read(), now), now, planes);
    },
    goodnight: goodnightRead === undefined ? undefined : async () => goodnightRead(new Date()),
    departures: stationWall && stationBoards !== undefined ? async () => departuresWallPage(stationBoards, guestNow(), new Date()) : undefined,
    map: features.wall && options.config.wall.map === true ? async () => mapPage(mapMarks?.details(Date.now(), guestNow())) : undefined,
    trams: features.wall && options.config.wall.map === true && tramRadar !== undefined ? async () => tramRadar.page() : undefined,
    security: async () => securityRead(),
  };
  const pageReview = options.config.pageReview?.on === true && features.wall ? (options.pageReview ?? createPageReview({ file: options.pageReviewFile, note: (facts, line) => app.log.info({ pageReview: facts }, line) })) : undefined;
  if (pageReview !== undefined) await pageReview.kept().catch(() => undefined);
  const binnedPage = (id: string) => pageReview?.binned(pageOf(id)) === true;
  const plainDesk = guestPagesDesk(guestDesk(dayTally === undefined ? (options.jarvisDesk ?? createJarvisDesk()) : talliedDesk(options.jarvisDesk ?? createJarvisDesk(), dayTally), canvasStore, guestNow), claudePagesStore, guestNow);
  const bareDesk = benchedDesk(plainDesk, (what) => void bench.showOnBench(what, null).catch(() => undefined));
  const shownDesk = pageReview === undefined ? bareDesk : binnedDesk(bareDesk, binnedPage, (id) => app.log.info({ page: { id, refused: "binned" } }, "a binned page wasn't opened on the wall"));
  const appOpens = options.opens ?? createOpens({ file: options.opensFile, log: (facts, line) => app.log.warn({ opens: facts }, line) });
  const answerParts: AnswerReaders = {};
  const trail = createTrail();
  const desk = trailDesk(answeringDesk(countedDesk(shownDesk, (id, at) => void appOpens.add({ [wallOpenId(id)]: 1 }, new Date(at)).catch(() => app.log.warn({ opens: { event: "not counted", ids: 1 } }, "a page opened on the wall couldn't be counted")), () => guestNow() || lockdownStore?.locked() === true), {
    open: (place, at, forMs) => void shownDesk.openPage(place.tab, "jarvis", at, forMs),
    there: (place) => wallLook.has(pageOf(place.tab)) && nameThere(place.tab, pageDetails) && !binnedPage(place.tab),
    quiet: () => guestNow() || lockdownStore?.locked() === true || wallMode?.() === "bedtime" || options.config.wall.look !== "new",
    rows: (using) => answerRows(using, answerParts),
  }), trail);
  const dealPick = createFolderPick();
  const slideShow = features.wall && options.config.wall.pageSets === true ? createSlideShow(shownDesk, Math.random, (facts, line) => app.log.info(facts, line)) : undefined;
  const padAsks = createPadAsks({ asking: (at) => desk.asking?.(at) ?? null, tell: jarvisMoves.tell, guest: () => guestNow(), locked: () => lockdownStore?.locked() === true, now: options.wallNow });
  options.gadgets?.asks?.(padAsks);
  const holds: Partial<Record<string, HoldOpen>> = {
    pages: () => folderPick?.hold(() => desk.view(Date.now()).opens) ?? null,
    departures: () => stationBoards?.hold() ?? null,
    library: () => libraryReader?.hold() ?? null,
    map: (_id, at) => mapMarks?.hold(at) ?? null,
    canvas: (_id, at) => canvasStore?.hold(at, (next) => desk.view(next).page?.id === "canvas") ?? null,
    [claudePageId]: (_id, at) => claudePagesStore?.hold(at) ?? null,
  };
  const wallPins = features.wall && options.config.wall.pins === true ? createPins({ desk, hold: (open, at) => (holds[open.tab ?? open.id] ?? holds[open.id])?.(open, at) ?? null, mode: wallMode, leave: leaveNudge === undefined ? undefined : (at) => leaveNudge.view(at), show: slideShow, hidden: (open) => placeHidden(options.config.wall.privatePages, wallMode?.() ?? null).open(open) || binnedPage(open.id), hiddenInShow: (id) => hiddenNow(options.config.wall.privatePages, wallMode?.() ?? null)(id) || binnedPage(id), log: (facts, line) => app.log.info(facts, line) }) : undefined;
  const choresOn = features.chores && options.chores !== undefined;
  let speedPages = (): string[] => [];
  const diagnostics = options.config.diagnostics?.on === true ? (options.diagnostics ?? createDiagnostics({
    offer: choresOn,
    checks: [
      { id: "doctor", run: async () => doctorResult(await runDoctor(features, doctor, doctorReads(undefined, moreProblems), new Date())) },
      { id: "connections", run: async () => connectionsResult(connectionsRead === undefined ? null : await connectionsRead()) },
      { id: "backup", run: async () => backupResult(await shown.backup(), new Date(), options.config.backupExpected?.staleDays) },
      { id: "security", run: async () => securityResult(await securityRead()) },
      {
        id: "suites",
        run: async () => {
          const latest = choresOn ? await (options.chores as Chores).latest("run-tests") : null;
          const now = new Date();
          return suitesResult({ chores: choresOn, latest, tests: testsOf(latest, choresOn), nightly: nightly?.view(now) ?? null }, now);
        },
      },
    ],
    log: (facts) => app.log.info({ diagnostics: facts }, "ran the diagnostics"),
  })) : undefined;
  const speedStore = createSpeedStore({ file: options.speedFile, log: (facts, line) => app.log.warn({ speed: facts }, line) });
  const speedChecks = createSpeedChecks({
    store: speedStore,
    desk: features.wall ? shownDesk : undefined,
    pages: () => (features.wall ? speedPages() : []),
    allowed: () => !guestNow() && lockdownStore?.locked() !== true,
    before: () => slideShow?.takenOver(Date.now()),
    log: (facts, line) => app.log.info({ speed: facts }, line),
    warn: (facts, line) => app.log.warn({ speed: facts }, line),
  });
  const speedParts = { checks: speedChecks, origins: ownOrigins(options.config.hubHostname), locked: () => lockdownStore?.locked() === true };
  app.addHook("preHandler", async (request) => {
    if (request.caller === "gadget" && request.routeOptions.url === gadgetPressPath) speedChecks.padPressed(pressAgo(request.body));
  });
  app.register(speedRoutes, { prefix: "/diagnostics/speed", ...speedParts, guest: () => guestNow(), titles: { [homePage]: "Home", ...Object.fromEntries(wallPages.map((page) => [page.id, page.title])) } });
  if (features.wall) app.register(wallSpeedRoutes, { prefix: "/wall/speed", ...speedParts, guest: () => guestNow(), isPage: (id) => id === homePage || wallPages.some((page) => page.id === id) });
  const pictureAsk = createPictureAsk({ stir: () => desk.stir(), refused: () => (lockdownStore?.locked() === true ? "locked" : guestNow() ? "guest" : null) });
  if (features.wall) app.register(pictureRoutes, { prefix: "/wall/picture", picture: pictureAsk, origins: speedParts.origins });
  app.register(diagnosticsRoutes, { prefix: "/diagnostics", diagnostics, speed: speedChecks.runs, answers: answerTimes });
  if (diagnostics !== undefined) {
    pageDetails.diagnostics = async () => {
      if (guestNow()) return diagnosticsPage(null, true);
      const now = Date.now();
      const open = desk.view(now).page;
      return diagnosticsPage(diagnostics.since(open === null ? now : now - open.ageMs), false);
    };
  }
  const explorerSettings = options.config.trainExplorer;
  const trainExplorer = explorerSettings === undefined ? undefined : (options.trainExplorer ?? createTrainExplorer(explorerClientFor(explorerSettings, { log: (facts) => app.log.info({ rtt: facts }, "asked realtime trains") }), { forecast: forecastReader === undefined ? undefined : () => forecastReader.read(), platforms: createPlatformMemory({ memoryOnly: explorerSettings.standIn, log: (facts) => app.log.warn({ trainExplorer: facts }, "the usual platforms") }), log: (facts) => app.log.info({ trainExplorer: facts }, "the train explorer") }));
  if (watching !== undefined && trainExplorer !== undefined && options.config.watchTrains === true) {
    watching.useTrains(createTrainFollow(watcherClient(trainExplorer.client), { log: (facts) => app.log.info({ watchTrain: facts }, "watching a train") }));
    trainExplorer.client.addReserve?.(watchReserve(() => watching.list()));
  }
  const explorerWall = trainExplorer !== undefined && features.wall;
  const openTrainPage: OpenWall | undefined = explorerWall ? (by) => {
    if (binnedPage("trainrun")) return "binned";
    if (hiddenNow(options.config.wall.privatePages, wallMode?.() ?? null)("trainrun")) return "private";
    desk.openPage("trainrun", by, Date.now());
    return "opened";
  } : undefined;
  app.register(trainExplorerRoutes, { prefix: "/train-explorer", explorer: trainExplorer, guest: () => guestNow(), openWall: openTrainPage });
  const journeySearch = trainExplorer === undefined || explorerSettings?.journeys !== true ? undefined : (options.journeySearch ?? createJourneySearch(trainExplorer.client, { changeMinutes: options.config.trains.journey?.walk, log: (facts) => app.log.info({ trainJourneys: facts }, "the journey search") }));
  const myTrain = features.trains ? createMyTrain({ out: { settings: options.config.trains, walk: options.config.leave?.nudge === true ? options.config.leave.walk : 0, spare: options.config.leave?.nudge === true ? options.config.leave.spare : 0 }, home: options.config.trainWatch?.home?.trains ?? null, morningEnds: options.config.trainAlerts.end, his: (now) => hisTrain(leaveNudge, now), explorer: trainExplorer, search: journeySearch, log: (facts) => app.log.info({ myTrain: facts }, "his next train") }) : undefined;
  const homeTrain: Pick<MyTrainReader, "home" | "take"> | undefined = options.config.trainWatch?.home == null || myTrain === undefined ? undefined : withLastTake(myTrain, () => lastTrain.of);
  app.register(homeRide, { prefix: "/trains/home", train: homeTrain, guest: () => guestNow(), locked: () => lockdownStore?.locked() === true, onBoard });
  const disruptionWatch = options.config.disruptions === undefined ? undefined : (options.disruptions ?? disruptionsFor(options.config, { board: features.trains ? doctor.trains : undefined, trams: tramSettings === undefined ? undefined : tramsRead, timetable: tramTimetable !== undefined, search: journeySearch, office: officeDays, mode: wallMode, send: (notification) => sendToNtfy(options.config.ntfyTopic, notification), log: (facts, line) => app.log.info({ disruptions: facts }, line) }));
  if (disruptionWatch !== undefined && options.disruptions === undefined) startDisruptions(disruptionWatch, (stop) => app.addHook("onClose", async () => stop()));
  app.register(disruptionRoutes, { prefix: "/disruptions", disruptions: disruptionWatch });
  app.register(journeyRoutes, { prefix: "/train-explorer/journeys", search: journeySearch === undefined || disruptionWatch === undefined ? journeySearch : withDisruptionLine(journeySearch, () => disruptionWatch), openWall: openTrainPage });
  const explorerWallPage = trainExplorer === undefined ? undefined : createTrainPage(trainExplorer, journeySearch);
  app.register(leavePlanRoutes, { prefix: "/leave-plan", planner: leavePlannerFor(options.config, journeySearch, tramTimetable, leaveNudge, (facts) => app.log.info({ leavePlan: facts }, "when to leave")) });
  if (explorerWall && explorerWallPage !== undefined) pageDetails.trainrun = async () => explorerWallPage(guestNow());
  const printerSet = setUpPrinter(app, { prefix: "/printer", config: options.config, parts: options.printer, dir: options.printerDir, guest: () => guestNow(), locked: () => lockdownStore?.locked() === true, phoneLogin });
  pageDetails.printer = printerSet.wallPage;
  const lastNight = feed === undefined ? undefined : createLastNight({
    events: feed,
    watchingApps: beszelRead !== undefined,
    nightly: nightly === undefined ? undefined : (now) => nightly.view(now),
    updates: !features.chores || options.chores === undefined ? undefined : async () => (await Promise.all(watchedServices.map(async (service) => ({ service, result: await (options.chores as Chores).latest(updateJobOf(service)) })))).flatMap(({ service, result }) => (result === null ? [] : [{ service, result }])),
    restarts: !features.chores || options.chores === undefined ? undefined : async () => (await Promise.all(restartApps.map(async ({ service }) => ({ service, result: await (options.chores as Chores).latest(restartJobOf(service)) })))).flatMap(({ service, result }) => (result === null ? [] : [{ service, result }])),
    batches: async () => (await patchesIn.view()).went,
    prints: printerSet.parts === undefined ? undefined : () => printerSet.parts?.prints.news(0).news ?? [],
    released: features.modes && options.modes !== undefined ? () => (options.modes as Modes).released?.() ?? null : undefined,
    holding: features.modes && options.modes !== undefined ? () => (options.modes as Modes).view().held : undefined,
    claude: missionReader === undefined ? undefined : async () => (await missionReader.read()).slept,
    parcels: deliveriesReader === undefined ? undefined : async () => (await deliveriesReader.view(false)).todayCount,
    past: () => forecastReader?.past?.() ?? [],
  });
  slicedTaker.take = printerSet.receiveSliced;
  pageDetails.timelapse = printerSet.lapsePage;
  const shapeSet = setUpShapes(app, { prefix: "/shapes", dir: options.modelsDir ?? dataDir, library: modelLibrary, printer: printerSet.parts, guest: () => guestNow(), locked: () => lockdownStore?.locked() === true });
  const filamentSet = setUpFilament(app, { prefix: "/filament", config: options.config, printer: printerSet.parts, sensors: sensorsKept, guest: () => guestNow(), locked: () => lockdownStore?.locked() === true, send: options.config.ntfyTopic === "" ? undefined : (notification) => sendToNtfy(options.config.ntfyTopic, notification), dir: options.filamentDir, dealsDir: options.filamentDealsDir });
  const trainShare = trainExplorer === undefined || options.config.trainShare === undefined ? undefined : createTrainShare(trainExplorer, { view: options.config.trainShare.view, taps: shareTaps, ways: boardWaysFor({ trains: options.config.trains, alerts: options.config.trainAlerts, home: options.config.trainWatch?.home ?? null }), log: (facts) => app.log.info({ trainShare: facts }, "share my train") });
  app.register(trainShareRoutes, { prefix: "/train-share", share: trainShare, guest: () => guestNow() });
  const railStations = options.config.railStations === undefined ? undefined : (options.railStations ?? createRailStations({ settings: options.config.railStations }));
  const railRadar = options.config.railRadar === undefined || trainExplorer === undefined ? undefined : (options.railRadar ?? createRailRadar(trainExplorer.client, options.config.railRadar, { places: () => railStations?.places() ?? Promise.resolve(null), log: (facts) => app.log.info({ railRadar: facts }, "the rail radar") }));
  app.register(railRadarRoutes, { radar: railRadar, stations: railStations });
  if (railRadar !== undefined && explorerWall && options.config.wall.map === true) pageDetails.railradar = async () => radarPage(await railRadar.read(), railRadar.credit);
  const trainLines = trainLinesFor({ settings: options.config.trainLines, explorer: trainExplorer, search: journeySearch, wall: explorerWall, wallMap: options.config.wall.map === true, stations: railStations, routeStations: options.routeStations ?? createRouteStations(options.config.trainLines), watched: options.config.watchTrains === true && watching !== undefined ? () => watching.list() : undefined, mine: myTrain === undefined ? undefined : (way, at, guest) => myTrain.mapped(new Date(options.wallNow?.() ?? Date.now()), way, at, guest), last: myTrain === undefined ? undefined : { file: options.lastTrainFile, ask: (way, leaves, now) => myTrain.mapped(now, way, leaves, true), changes: (way) => (way === "home" ? options.config.trainWatch?.home?.trains : options.config.trains)?.journey !== undefined, logged: options.commute?.lastTapped }, open: (page, by) => {
    if (binnedPage(page)) return "binned";
    if (hiddenNow(options.config.wall.privatePages, wallMode?.() ?? null)(page)) return "private";
    desk.openPage(page, by, Date.now());
    return "opened";
  }, log: (facts) => app.log.info({ trainLines: facts }, "the train lines") });
  app.register(trainLinesRoutes, { prefix: "/train-lines", ...trainLines.routes, guest: () => guestNow(), locked: () => lockdownStore?.locked() === true });
  lastTrain.of = trainLines.last;
  if (trainLines.last !== undefined) {
    const { last } = trainLines;
    const lastTimer = setInterval(() => void last.tick(new Date()).catch(() => undefined), lastTickMs);
    lastTimer.unref();
    app.addHook("onClose", async () => clearInterval(lastTimer));
  }
  if (trainLines.diagram !== undefined) pageDetails.traindiagram = async () => (trainLines.diagram as NonNullable<typeof trainLines.diagram>).page(guestNow());
  if (trainLines.map !== undefined) pageDetails.trainmap = async () => (trainLines.map as NonNullable<typeof trainLines.map>).page(guestNow());
  const routinesStore = options.config.routines?.on === true ? (options.routines ?? createRoutines({ file: options.routinesFile, note: (facts, line) => app.log.info({ routines: facts }, line), office: officeDays === undefined ? undefined : (now) => officeFrom(officeDays.view(now)), held: (now) => heldFor({ mode: wallMode?.() ?? null, morning: features.morning ? (options.morning?.view(now).phase ?? null) : null, locked: lockdownStore?.locked() === true }), ...movesFor(whoHome?.arrivals ?? placesHome?.arrivals, locationReader) })) : undefined;
  app.register(routineRoutes, { prefix: "/routines", routines: routinesStore, guest: () => guestNow() });
  app.register(looking, { prefix: "/wall", features: options.config.features, desk, guest: () => guestNow(), privatePages: options.config.wall.privatePages });
  const generalKeys = options.config.settingsGeneral?.keys;
  const generalLines = options.config.settingsGeneral?.lines ?? { tramChange: false, walk: false };
  const generalFacts =
    generalKeys === undefined
      ? undefined
      : async () => ({
          officeDays: options.config.officeDays?.days ?? null,
          walk: walkOf(options.config.leave, generalLines.walk),
          trainChange: trainChangeOf(features.trains, options.config.trains.journey),
          tramChange: tramChangeOf(options.config.trams, options.config.tramTimetable, generalLines.tramChange),
          routines: routinesStore === undefined ? null : { saved: (await routinesStore.view()).routines.length, most: mostRoutines },
          later: options.config.remindersLater?.on === true && features.reminders && options.reminders !== undefined ? { waiting: laterWaiting(options.reminders.list()), most: mostLater } : null,
          hiddenPages: hiddenPagesOf(features.wall, features.modes, wallPages.filter((page) => isPrivate(options.config.wall.privatePages, page.id)).length),
          privacy: options.config.privacy?.on === true,
          keys: generalKeys,
        });
  const searchReaders: SearchReaders = {
    ...(features.reminders && options.reminders !== undefined ? { reminders: async () => (options.reminders as Reminders).list().map((one) => ({ id: one.id, title: one.text, when: one.snoozedTo ?? one.at, words: "" })) } : {}),
    ...(deliveriesReader === undefined ? {} : { deliveries: async () => (await wordsFor(deliveriesReader, options.config.google?.reader === true).view(false)).deliveries.map((one) => ({ id: one.id, title: one.said, when: one.day ?? one.at, words: [one.shop, one.item, one.ref].filter((part) => part !== null).join(" ") })) }),
    ...(countdownStore === undefined ? {} : { countdowns: async (at: Date) => (await countdownStore.view(at)).countdowns.map((one) => ({ id: one.id, title: one.name, when: one.date, words: "" })) }),
    ...(phrasesStore === undefined ? {} : { phrases: async (at: Date) => phrasesStore.view(at).phrases.map((one) => ({ id: one.id, title: one.does, when: null, words: one.says.join(" ") })) }),
    ...(options.config.settings?.seen === undefined ? {} : { settings: async () => settingItems(generalFacts === undefined ? [] : generalNames(await generalFacts())) }),
  };
  app.register(search, { prefix: "/search", on: options.config.search?.on === true, readers: searchReaders, guest: () => guestNow() });
  const startEnv = options.config.settings?.startEnv;
  const settingsSaid = options.config.settings?.described;
  const described =
    settingsSaid === undefined
      ? undefined
      : async () => {
          const { on, latitude, longitude } = options.config.forecast;
          const spots = (await locationReader?.spots().catch(() => [])) ?? [];
          return {
            place: placeSays(on ? { lat: latitude, lon: longitude } : null, spots.find((spot) => spot.id === homeId) ?? null, (options.config.railStations ?? options.config.railRadar)?.box ?? null),
            settings: [...settingsSaid],
            missing: [...(options.config.settings?.missing ?? [])],
          };
        };
  app.register(settingsRoutes, { prefix: "/settings", general: generalFacts, described, waiting: waitingGroup(options.config), jarvisVolumes, seen: options.config.settings?.seen, flip: options.config.settings?.flip === true, check: startEnv === undefined ? undefined : (changes) => startCheck(startEnv, changes), origins: ownOrigins(options.config.hubHostname), chores: options.config.features.chores ? options.chores : undefined, features: options.config.features, jarvisSwitches, guest: () => guestNow(), startedAt: Date.now() });
  const tvSet = createTv({ wall: gadgetSet.wallNow, stir: () => desk.stir(), newLook: () => options.config.wall.look === "new", guest: () => guestNow(), list: async () => menuList(options.config.wall.look === "new" ? lookListed(guestNow()) : await pageDetails.pages?.()), refused: gadgetSet.refusedWords.view, drawn: () => controlsSet.drawn() });
  gadgetSet.refusedWords.tell(() => desk.stir());
  gadgetSet.register("tv", tvSet.runner);
  const controlsSet = setUpControls(app, {
    prefix: "/controls",
    on: features.wall,
    gadgets: gadgetSet,
    desk,
    tvUp: tvSet.up,
    aside: async (id, work) => {
      const was = desk.view(Date.now()).page?.id ?? homePage;
      const done = await trail.sideways(work);
      if (done.code === 200 && placeIdOf(was) !== placeIdOf(pageOf(id))) trail.forget();
      return done;
    },
    asks: padAsks,
    says: { tapped: (at) => wallWand?.claimTap(at) ?? "no", words: (id) => sayable(lookParts.ask, id, new Date(options.wallNow?.() ?? Date.now()), guestNow()), tell: jarvisMoves.say },
    menu: {
      pages: async (guest) => (options.config.wall.look === "new" ? lookListed(guest).groups : [{ name: "Home", tone: "next" as const, pages: [{ id: "home", title: "Home" }] }, ...pageFavourites.menu().folders.map((folder) => ({ name: folder.title, tone: "civic" as const, pages: folder.pages }))]),
      favourites: () => pageFavourites.menu().favourites,
      music: () => spotifyParts !== undefined,
      lights: () => options.config.room?.lights != null,
      scenes: async () => (await sceneStore?.list()) ?? [],
      timer: () => features.reminders && options.reminders !== undefined,
      nunchuk: () => (nunchukSet.heard() ? { pin: nunchukSet.kept.now().pin, music: spotifyParts !== undefined, lights: nunchukSet.lights(), pointer: wallWand !== undefined } : null),
      jarvis: () => {
        const view = desk.view(Date.now());
        return view.running ? { muted: view.muted } : null;
      },
    },
    pageThere: (id) => id === "home" || nameThere(id, pageDetails),
    favourites: () => ({ can: (id) => pageFavourites.shown(id), set: (id, on) => pageFavourites.favourites.set(id, on) }),
    origins: ownOrigins(options.config.hubHostname),
    guest: () => guestNow(),
    locked: () => lockdownStore?.locked() === true,
    now: options.wallNow,
    orderFile: options.wallMenuFile,
    missedFile: options.wallMissedFile,
    polled: () => robotSet.drive.look(),
  });
  const wallWand = features.wall && options.config.wall.wand ? (options.wand ?? createWand()) : undefined;
  const thingLook = createBenchLook(() => 0);
  const turning: ReturnType<typeof createTurning> = createTurning({
    open: () => {
      const { page, opens } = desk.view(Date.now());
      return page === null || page.ageMs >= shownMsOf(page) ? null : { id: page.id, tab: page.tab ?? null, opening: opens };
    },
    bench: { view: () => benchLook.view(), hold: (look) => benchLook.hold(look), reset: () => benchLook.reset() },
    thing: thingLook,
    keep: (page, at, until) => void desk.keepPage?.(page, at, until),
  });
  const mazeBest = createKeptBest({ file: options.mazeFile, note: (line) => app.log.warn({ maze: { event: "best time" } }, line) });
  const maze: Maze | undefined = !features.wall || options.config.wall.look !== "new" ? undefined : createMaze({
    best: mazeBest,
    guest: () => guestNow(),
    keep: (at, until) => void desk.keepPage?.(gamePage, at, until),
    open(at) {
      const open = desk.view(at).page;
      return lockdownStore?.locked() === true || open === null || open.id !== gamePage || open.ageMs >= shownMsOf(open) ? null : at - open.ageMs;
    },
  });
  if (maze !== undefined) {
    app.addHook("onReady", () => mazeBest.load());
    app.addHook("onClose", () => mazeBest.settled());
    pageDetails[gamePage] = async () => ({ kind: gamePage });
  }
  app.register(mazeRoutes, { maze, locked: () => lockdownStore?.locked() === true });
  const nunchukSet = setUpNunchuk(app, { game: maze, file: options.nunchukFile, gadgets: gadgetSet, controls: () => controlsSet, desk, music: spotifyParts?.client, room: () => room, wand: wallWand, turn: turning, guest: () => guestNow(), locked: () => lockdownStore?.locked() === true });
  const airMoves = createAirMoves({ file: options.airMovesFile, run: nunchukSet.runFor, driving: nunchukSet.driving, tell: (words) => controlsSet.told(words, false), title: titleOfPlace, note: (line) => app.log.warn({ airMoves: { event: "file" } }, line) });
  app.addHook("onReady", () => airMoves.load());
  app.register(airMovesRoutes, { prefix: "/air-moves", air: airMoves, gadgets: gadgetSet.gadgets, origins: ownOrigins(options.config.hubHostname), guest: () => guestNow(), locked: () => lockdownStore?.locked() === true });
  tvSet.looking(jarvisMoves);
  gadgetSet.screen(controllerScreen({ shown: tvSet.shown, muted: () => desk.view(Date.now()).muted === true, guest: () => guestNow(), locked: () => lockdownStore?.locked() === true }));
  gadgetSet.follow(followScreen({ shown: tvSet.shown, controls: controlsSet.controls, pressedAt: gadgetSet.pressedAt, playing: spotifyParts === undefined ? undefined : () => (musicNow as MusicReader).playing(), jarvis: () => desk.view(Date.now()), guest: () => guestNow(), locked: () => lockdownStore?.locked() === true, wallNow: options.wallNow, now: options.gadgets?.now }));
  app.register(wall, { prefix: "/wall", features: options.config.features, presence: sensorsKept === undefined || options.wallPresence === undefined ? undefined : () => (options.wallPresence as Pick<WallPresence, "view">).view(new Date()), settings: options.config.wall, guard: options.config.login.guard, desk, picture: wallPicture, pictureDrawn: (at) => void (wallDrawn.at = at), events: feed, pageDetails, jarvisSwitches, jarvisVolumes, answered, brainMaps, tally, ...(options.wallNow === undefined ? {} : { now: options.wallNow }), locked: () => lockdownStore?.locked() === true, weatherTop: forecastReader === undefined || options.config.wall.weatherTop === "off" ? undefined : () => weatherTop(forecastReader.read(), options.config.wall.weatherTop === "on"), built: builtStore, projectPages, show: slideShow, pins: wallPins, folders: folderPick, binned: binnedPage, mode: features.modes && options.modes !== undefined ? () => (options.modes as Modes).view().mode : undefined, claudePages: claudePagesStore !== undefined, ringing: features.findPhone ? () => ringingNow(phoneWatch.view(), options.config.phone) : undefined, tabsThere: (page) => wallLook.tabsThere(page), stationsPicked: stationBoards === undefined ? undefined : async () => (await favouritesNow(stationBoards, stationFavourites, ownStations)).list.length, tabAt: (page) => wallLook.opensAt(page), picksTab: (page) => wallLook.has(page), dealPick, oldBench: () => oldBenchPages[bench.up()], handed: gadgetSet.wall, pad: tvSet.view, trail, controls: controlsSet.wall, speed: speedChecks.relay, pictureAsked: pictureAsk.relay, ...(options.config.wall.look === "new" ? { menuPages: () => lookListed(guestNow()).groups.flatMap((group) => group.pages.map((page) => page.id)) } : {}) });
  phoneWatch.onChange(() => desk.stir());
  const canvasOptions = { canvas: canvasStore, pictures: options.config.canvas?.pictures === true, wallOn: features.wall, guest: () => guestNow(), pageHidden: () => hiddenNow(options.config.wall.privatePages, wallMode?.() ?? null)("canvas"), desk, takenOver: slideShow === undefined ? undefined : (at: number) => slideShow.takenOver(at) };
  const pageFavourites = setUpPageFavourites(app, { prefix: "/wall/favourites", on: features.wall, favourites: options.pageFavourites, file: options.pageFavouritesFile, parts: pageDetails, privatePages: options.config.wall.privatePages, mode: () => wallMode?.() ?? null, binned: binnedPage, desk, guest: () => guestNow(), locked: () => lockdownStore?.locked() === true });
  const pagesWiring = claudePagesStore === undefined ? undefined : { store: claudePagesStore, hidden: () => hiddenNow(options.config.wall.privatePages, wallMode?.() ?? null)(claudePageId), ...(options.config.canvas?.jarvisPages === true ? { fromJarvis: true as const, locked: () => lockdownStore?.locked() === true } : {}), ...(folderPick === undefined ? {} : { folders: true as const }), reportsLocked: () => lockdownStore?.locked() === true, ...(options.config.ntfyTopic === "" && options.reportPing === undefined ? {} : { reportPing: options.reportPing ?? ((notification: Notification) => sendToNtfy(options.config.ntfyTopic, notification)) }) };
  app.register(canvasRoutes, { prefix: "/canvas", ...canvasOptions, pages: pagesWiring });
  app.register(claudePageRoutes, { prefix: "/canvas/pages", pages: pagesWiring, desk, guest: () => guestNow(), takenOver: canvasOptions.takenOver });
  app.register(claudePageWallRoutes, { prefix: "/wall/claudepage", pages: pagesWiring, desk, guest: () => guestNow(), hidden: (id) => hiddenNow(options.config.wall.privatePages, wallMode?.() ?? null)(id) });
  if (claudePagesStore !== undefined) app.register(pageBoxRoutes, { store: claudePagesStore, guest: () => guestNow(), locked: () => lockdownStore?.locked() === true });
  app.register(canvasWallRoutes, { prefix: "/wall/canvas", ...canvasOptions, hidden: (id) => hiddenNow(options.config.wall.privatePages, wallMode?.() ?? null)(id) });
  const openForReview = (id: string, at: number, ms: number) => {
    slideShow?.takenOver(at);
    if (id === "projects") projectPages?.shut();
    bareDesk.openPage(id, "wand", at, ms);
    if (id === "settings") folderPick?.shut();
  };
  app.register(pageReviewRoutes, { prefix: "/page-review", review: pageReview, guest: () => guestNow(), locked: () => lockdownStore?.locked() === true, off: (id) => !nameThere(id, pageDetails), open: openForReview, openNow: (at) => {
    const open = bareDesk.view(at).page;
    return open === null || open.ageMs >= shownMsOf(open) ? null : open.id;
  } });
  app.register(pinRoutes, { prefix: "/wall/pin", binned: binnedPage, pins: wallPins, privatePages: options.config.wall.privatePages, mode: wallMode, pageDetails });
  app.register(builtRoutes, { prefix: "/wall/built", features: options.config.features, built: builtStore, desk, shelf: builtShelf, hidden: (id) => hiddenNow(options.config.wall.privatePages, wallMode?.() ?? null)(id), binned: binnedPage });
  app.register(mapMarksRoutes, { prefix: "/wall/map/marks", features: options.config.features, marks: mapMarks, desk, own: locationReader === undefined ? undefined : () => locationReader.spots(), hidden: (id) => hiddenNow(options.config.wall.privatePages, wallMode?.() ?? null)(id), guest: guestNow, books: trainLines.books, binned: binnedPage });
  app.register(wand, { binned: binnedPage, locked: () => lockdownStore?.locked() === true, on: features.wall && options.config.wall.wand, touch: features.wall && options.config.wall.wand && options.config.wall.touch === true, hands: features.wall && options.config.wall.wand && options.config.wall.hands === true, desk, privatePages: options.config.wall.privatePages, mode: wallMode, pageDetails, wand: wallWand ?? options.wand, now: options.wallNow, wall: gadgetSet.wallNow, menu: options.config.wall.look === "new" });
  app.register(wallVoice, { prefix: "/wall/voice", on: features.wall && options.config.wall.voice === true, mode: wallMode, voice: options.wallVoice });
  app.register(loudness, { on: features.wall && options.config.wall.music && options.config.wall.musicBars === true, desk, store: options.loudness });
  const spendStore = options.config.spend.on ? (options.spend ?? createSpend({ file: options.spendFile, log: (facts, line) => app.log.warn({ spend: facts }, line) })) : undefined;
  const explainer = options.config.explain?.on === true && features.chores ? (options.explainer ?? createExplainer({
    dir: options.explainDir ?? choresDir,
    facts: async () => {
      const [report, status, beszel, kuma] = await Promise.all([(doctorShown?.() ?? Promise.resolve(null)).catch(() => null), (options.status ?? readStatus)().catch(() => null), beszelRead === undefined ? undefined : beszelRead().catch(() => null), kumaRead === undefined ? undefined : kumaRead().catch(() => null)]);
      return explainFacts(report, report === null ? null : healthPage(report, status, beszel, kuma), features);
    },
    log: { info: (fields, message) => app.log.info({ explain: fields }, message), warn: (fields, message) => app.log.warn({ explain: fields }, message) },
  })) : undefined;
  app.register(explainRoutes, { prefix: "/explain", explainer });
  app.register(timingsRoutes, { prefix: "/timings", timings: timingsStore });
  app.register(phrasesRoutes, { prefix: "/phrases", phrases: phrasesStore });
  app.register(spendRoutes, { prefix: "/spend", spend: spendStore, send: options.spendSend ?? (options.config.ntfyTopic === "" ? undefined : (notification) => sendToNtfy(options.config.ntfyTopic, notification)), events: feed });
  app.register(patternRoutes, { prefix: "/patterns", patterns: options.config.patterns?.on === true && feed !== undefined ? options.patterns : undefined });
  app.register(useRoutes, { prefix: "/system/use", use: serverUse, guest: () => guestNow(), locked: () => lockdownStore?.locked() === true });
  app.register(restartRoutes, { prefix: "/restart", restarts, guest: guestNow, locked: () => lockdownStore?.locked() === true });
  app.register(imageUpdates, { prefix: "/image-updates", on: options.config.updateWatch?.on === true, send: (notification) => sendToNtfy(options.config.ntfyTopic, notification) });
  const wallThere = (id: string) => features.wall && nameThere(id, pageDetails) && !binnedPage(id);
  app.register(opensRoutes, { prefix: "/opens", opens: appOpens, origins: ownOrigins(options.config.hubHostname), guest: () => guestNow(), wall: features.wall ? wallOpens(wallThere) : undefined });
  if (features.wall) app.register(wallOpenedRoutes, { prefix: "/wall/opened", tabs: { desk, hides: () => hiddenLook(options.config.wall.privatePages, wallMode?.() ?? null, binnedPage), picked: (at) => slideShow?.takenOver(at) }, opens: appOpens, there: wallThere, guest: () => guestNow(), failed: () => app.log.warn({ opens: { event: "not counted", ids: 1 } }, "a page opened on the wall couldn't be counted") });
  const circuitStore = options.circuits ?? createCircuitStore({ file: options.circuitsFile, note: (facts, line) => app.log.warn({ circuits: facts }, line) });
  const circuitLive = createLive();
  app.register(circuitRoutes, { prefix: "/circuits", store: circuitStore, live: circuitLive, photo: { on: options.config.circuitsPhotoCheck?.on === true, waitMs: options.jarvisWaitMs, origins: ownOrigins(options.config.hubHostname), guest: () => guestNow(), locked: () => lockdownStore?.locked() === true } });
  const pcBuilds = options.pc ?? createPcStore({ file: options.pcFile, note: (facts, line) => app.log.warn({ pc: facts }, line) });
  app.register(pcRoutes, { prefix: "/pc", store: pcBuilds });
  const forgeDesigns = options.forge ?? createForgeStore({ file: options.forgeFile, note: (facts, line) => app.log.warn({ forge: facts }, line) });
  app.register(forgeRoutes, { prefix: "/forge", store: forgeDesigns, library: modelLibrary, guest: () => guestNow() });
  const forgeIdeas = options.forgeIdeas ?? createIdeasDesk({ most: options.config.forgeIdeas?.most, file: options.forgeIdeasFile, note: (line) => app.log.warn({ forgeIdeas: { event: "bad file" } }, line) });
  app.register(ideasRoutes, { prefix: "/forge/ideas", desk: forgeIdeas, store: forgeDesigns, on: options.config.forgeIdeas?.on === true, photoOn: options.config.forgePhoto?.on === true, origins: ownOrigins(options.config.hubHostname), guest: () => guestNow(), locked: () => lockdownStore?.locked() === true });
  const explanations = options.explanations ?? createExplanationStore({ file: options.explanationsFile, note: (facts, line) => app.log.warn({ explainer: facts }, line) });
  const filmsDesk = createFilmsDesk({
    store: explanations,
    designs: forgeDesigns,
    most: options.config.explainerFilms?.most,
    usd: options.config.explainerFilms?.usd,
    file: options.explainerFilmsFile,
    closed: () => (lockdownStore?.locked() === true ? "locked" : guestNow() ? "guest" : null),
    quiet: () => quietModes.includes(wallMode?.() ?? "normal"),
    note: (facts, line) => app.log[facts.event === "ended" ? "info" : "warn"]({ explainerFilms: facts }, line),
  });
  app.register(filmsRoutes, { prefix: "/explainer/films", desk: filmsDesk, on: options.config.explainerFilms !== undefined, most: options.config.explainerFilms?.most ?? defaultFilmsADay, origins: ownOrigins(options.config.hubHostname), guest: () => guestNow(), locked: () => lockdownStore?.locked() === true, whenLocked: (listener) => lockdownStore?.whenLocked?.(listener) });
  app.register(explainerRoutes, { prefix: "/explainer", store: explanations, origins: ownOrigins(options.config.hubHostname), guest: () => guestNow(), locked: () => lockdownStore?.locked() === true, films: filmsDesk, filmsOn: options.config.explainerFilms !== undefined });
  const gadgetStudio = options.gadgetStudio ?? createGadgetStudioStore({ file: options.gadgetStudioFile, note: (facts, line) => app.log.warn({ gadgetStudio: facts }, line) });
  app.register(gadgetStudioRoutes, { prefix: "/gadget-studio", store: gadgetStudio, origins: ownOrigins(options.config.hubHostname), guest: () => guestNow(), locked: () => lockdownStore?.locked() === true });
  app.register(gadgetStartRoutes, { prefix: "/gadget-studio", store: gadgetStudio, guest: () => guestNow(), locked: () => lockdownStore?.locked() === true });
  const flights = createFlightStore({ folder: options.config.flights?.folder, note: (facts, line) => app.log.warn({ flights: facts }, line) });
  app.register(flightsRoutes, { prefix: "/flights", store: flights, origins: ownOrigins(options.config.hubHostname), guest: () => guestNow(), locked: () => lockdownStore?.locked() === true });
  const filmVoice = createFilmVoice({ store: explanations, folder: options.explainerClipsFolder, silence: filmsDesk.silence });
  app.register(filmVoiceRoutes, { prefix: "/explainer", voice: filmVoice, origins: ownOrigins(options.config.hubHostname), guest: () => guestNow(), locked: () => lockdownStore?.locked() === true, whenLocked: (listener) => lockdownStore?.whenLocked?.(listener) });
  const robotSet = setUpRobots(app, { prefix: "/robots", held: () => controlsSet.over(), parts: options.robots, guest: () => guestNow(), locked: () => lockdownStore?.locked() === true, busy: () => { const seen = desk.view(Date.now()); return seen.running && (busyActivities.includes(seen.activity) || seen.activity === "listening"); }, ping: options.config.ntfyTopic === "" ? undefined : (title, message) => void sendToNtfy(options.config.ntfyTopic, { title, message, tags: "robot" }).catch(() => undefined) , openWall: features.wall ? (by, forMs) => (binnedPage("robots") ? "binned" : hiddenNow(options.config.wall.privatePages, wallMode?.() ?? null)("robots") ? "private" : (desk.openPage("robots", by, Date.now(), forMs), "opened")) : undefined, pad: gadgetSet });
  const driveFilms = createFilmStore({ folder: options.driveFilmsFolder, note: (event) => app.log.warn({ drive: { event } }, "a drive's video wasn't kept") });
  const driveLogs = createLogStore({ folder: options.driveLogsFolder, held: () => driveFilms.list(), note: (count) => app.log.warn({ drive: { event: "bad logs", count } }, "some saved drives couldn't be read, so they're left out") });
  const driveRaces = createRaceStore({ file: options.driveRaceFile, note: (line) => app.log.warn({ drive: { event: "race" } }, line) });
  setUpDriveMode(app, { prefix: "/drive", on: options.config.driveMode?.on === true, file: options.driveFile, logs: driveLogs, films: driveFilms, races: driveRaces, origins: ownOrigins(options.config.hubHostname), guest: () => guestNow(), locked: () => lockdownStore?.locked() === true, held: () => controlsSet.over(), gadgets: gadgetSet, studio: robotSet.drive, wall: features.wall ? desk : undefined, wallDoes: gadgetSet.wallNow, hand: nunchukSet.hand, choose: (next) => nunchukSet.kept.set(next), himself: { on: options.config.jarvisDrives?.on === true, bedtime: () => wallMode?.() === "bedtime", partying: () => party?.on() === true, file: options.driveHimselfFile }, chooseExtras: (next) => nunchukSet.extras.set(next) });
  const workshopLogSet = setUpWorkshopLog(app, { prefix: "/workshop-log", config: options.config, printer: printerSet.parts, filament: filamentSet.parts, library: modelLibrary, printList, notebook, brain: notebookToBrain, guest: () => guestNow(), locked: () => lockdownStore?.locked() === true, dir: options.workshopLogDir });
  const printsKept = printerSet.parts?.prints;
  const thingReads: ThingReads = {
    circuit: () => circuitStore.things(),
    pc: () => pcBuilds.things(),
    design: () => forgeDesigns.things(),
    robot: () => robotSet.store.things(),
    model: async () => (await modelLibrary.list()).map((one) => ({ id: one.id, name: one.title, changed: one.added })),
    print: async () => {
      await workshopLogSet.parts.ready();
      if (printsKept?.damaged() === true || workshopLogSet.parts.log.damaged()) throw new Error("the past prints or the workshop log can't be read");
      const logged = new Map(workshopLogSet.parts.log.entries().flatMap((one) => (one.print === null ? [] : [[one.print.id, one] as const])));
      const kept = ((await printsKept?.list()) ?? []).map(printThing).map((one) => ({ ...one, name: logged.get(one.id)?.own === true ? (logged.get(one.id)?.title ?? one.name) : one.name }));
      return [...kept, ...[...logged].filter(([id]) => !kept.some((one) => one.id === id)).map(([id, one]) => ({ id, name: one.title, changed: one.at }))];
    },
    "to-print": async () => (await printList.view()).items.map((one) => ({ id: one.id, name: one.text, changed: one.done ?? one.at })),
    log: async () => {
      await workshopLogSet.parts.ready();
      if (workshopLogSet.parts.log.damaged() || (await notebook?.damaged()) === true) throw new Error("one of the Log's two books can't be read");
      return [...workshopLogSet.parts.log.entries().filter((one) => one.print === null).map((one) => ({ id: `log/${one.id}`, name: one.title, changed: one.at })), ...((await notebook?.list()) ?? []).map((one) => ({ id: `notebook/${one.id}`, name: one.title, changed: one.at }))];
    },
    ...(projectsReader === undefined ? {} : { repo: async () => {
      const { source, projects } = projectsReader.read();
      if (source.state !== "ok" && projects.length === 0) throw new Error("the projects haven't been read yet");
      return projects.map((one) => ({ id: projectKey(one.owner, one.name), name: one.name, changed: one.lastCommit?.at ?? one.pushedAt ?? new Date(0).toISOString() }));
    } }),
  };
  app.register(lastRoutes, { prefix: "/projects", reads: thingReads, guest: () => guestNow(), locked: () => lockdownStore?.locked() === true });
  const guideSet: GuideSet = setUpGuides(app, { prefix: "/guides", circuits: circuitStore, drawer: () => partsDrawer, file: options.benchBuildsFile, model: modelForWalk(pieceParts.builds, () => guestNow()), guest: () => guestNow(), locked: () => lockdownStore?.locked() === true, finished: (guide) => void workshopLogSet.parts.built(guide).catch(() => undefined), changed: () => benchLook.stir(), others: (name) => bench.start(name), elsewhere: async (asked, caller) => (caller === "login" || benchUp() ? bench.move(asked, guestNow()) : null), openWall: (caller) => openBench?.(caller) ?? "off" });
  const guideWalk = guideSet.walk;
  const benchCamera = setUpBenchCamera(app, { prefix: "/benchcam", looksFile: options.benchLooksFile, on: options.config.benchCamera?.on === true, walk: guideWalk, guest: () => guestNow(), locked: () => lockdownStore?.locked() === true, whenLocked: lockdownStore?.whenLocked, looksOn: options.config.circuitsPhotoCheck?.on === true, jarvisToken: options.config.jarvisToken !== undefined, origins: ownOrigins(options.config.hubHostname), ownerOf: signInSession, pieces: benchPieces(pieceParts.builds), send: options.config.ntfyTopic === "" ? undefined : (notification) => sendToNtfy(options.config.ntfyTopic, notification), changed: () => benchBuild.look(), showWall: () => void (benchUp() || openBench?.("phone")), wallShows: () => benchUp() });
  app.register(lightRoutes, { prefix: "/benchlight", on: options.config.benchCamera?.on === true, origins: ownOrigins(options.config.hubHostname), guest: () => guestNow(), locked: () => lockdownStore?.locked() === true, whenLocked: lockdownStore?.whenLocked });
  app.register(droneRoutes, { prefix: "/drone", origins: ownOrigins(options.config.hubHostname), guest: () => guestNow(), locked: () => lockdownStore?.locked() === true, whenLocked: lockdownStore?.whenLocked });
  app.register(piecesRoutes, { prefix: "/pieces", on: options.config.circuitsPhotoCheck?.on === true, origins: ownOrigins(options.config.hubHostname), ...pieceParts, looks: benchCamera.looks, library: modelLibrary, views: modelViews, walk: () => guideWalk, guides: guideSet.desk, guest: () => guestNow(), locked: () => lockdownStore?.locked() === true, openWall: (caller) => openBench?.(caller) ?? "off" });
  const benchBuild: BuildOnWall = createBuildOnWall({ walk: guideWalk, glance: (wanted) => benchCamera.desk.glance(wanted), changed: () => benchLook.stir() });
  guideWalk.onChange(() => benchBuild.look());
  const bench = createBench({
    walk: guideWalk,
    circuits: circuitStore,
    live: circuitLive,
    pcs: pcBuilds,
    total: async (build) => totalOf(build, dealsPage ? await pcPrices({ watcher: dealWatcher, drawer: partsDrawer, now: new Date() }) : noPrices),
    library: modelLibrary,
    views: modelViews,
    colours: () => workshopLogSet.parts.colours(),
    outline: (model) => pieceParts.outlines.of(model),
    pictures: { get: (id) => renderSet.store.get(id), newest: async () => (await renderSet.store.list())[0] ?? null },
    heard: heardFrom({ sensors: sensorsKept === undefined ? undefined : (now) => sensorsKept.sensors.view(now), door: options.config.door === undefined || options.door === undefined ? undefined : () => options.door?.door.view().doorway.at ?? null }),
    changed: () => benchLook.stir(),
  });
  const renderSet: RenderSet = setUpRenders(app, {
    prefix: "/renders", guest: () => guestNow(),
    dir: options.modelsDir ?? dataDir,
    library: modelLibrary,
    blender: options.blender,
    lab: options.config.lab !== undefined,
    modelUp: () => bench.modelUp(),
    colours: () => workshopLogSet.parts.colours(),
    show: (id) => void (guideWalk.place() === null && bench.showOnBench("picture", id).then(() => benchLook.reset()).catch(() => undefined)),
    quiet: () => quietModes.includes(wallMode?.() ?? "normal"),
    locked: () => lockdownStore?.locked() === true,
    whenLocked: (listener) => lockdownStore?.whenLocked?.(listener),
  });
  const benchLook: BenchLook = createBenchLook(() => bench.key(), () => benchBuild.moves());
  const openBench = features.wall ? (by: string): Exclude<BenchOpened, "off"> => {
    if (binnedPage("bench")) return "binned";
    if (hiddenNow(options.config.wall.privatePages, wallMode?.() ?? null)("bench")) return "private";
    desk.openPage("bench", by === "jarvis" ? "jarvis" : "wand", Date.now());
    return "opened";
  } : undefined;
  const benchUp = () => desk.view(Date.now()).page?.id === "bench";
  const making = options.making ?? createMakingStore({ file: options.makingFile, note: (event) => app.log.warn({ making: { event } }, "what he's making") });
  app.register(makingRoutes, { prefix: "/projects/making", store: making, reads: thingReads, guest: () => guestNow(), locked: () => lockdownStore?.locked() === true, origins: ownOrigins(options.config.hubHostname), log: (facts) => app.log.info({ making: facts }, "changed a project"), onBench: async () => {
    if (!benchUp()) return null;
    const up = await bench.view(guestNow());
    return (up.what === "circuit" || up.what === "pc" || up.what === "model") && up.id !== null ? { kind: up.what, id: up.id, name: up.title } : null;
  } });
  const benchTurned: BenchLook = {
    ...benchLook,
    turn(asked, at) {
      turning.settle();
      return benchLook.turn(asked, at);
    },
    step(step) {
      turning.settle();
      benchLook.step(step);
    },
  };
  app.register(benchRoutes, { prefix: "/bench", bench, look: benchTurned, guest: () => guestNow(), locked: () => lockdownStore?.locked() === true, origins: ownOrigins(options.config.hubHostname), openWall: openBench, pageUp: benchUp, turnModel: async (step) => {
    const plates = await bench.modelPlates();
    modelViews.step(step, plates);
    return plates.length;
  } });
  if (features.wall) app.register(benchLookRoute, { prefix: "/wall/bench/look", look: benchLook, thing: thingLook, locked: () => lockdownStore?.locked() === true });
  const room = options.config.room?.lights === undefined || options.config.room.lights === null ? undefined : (options.room ?? roomParts(options.config).room);
  app.register(lightsRoutes, { prefix: "/lights", room });
  app.register(wakeRoutes, { prefix: "/wake-light", lights: room !== undefined, wake: options.config.room?.wake === undefined || options.config.room.wake === null ? undefined : options.wakeLight, guest: () => guestNow(), locked: () => lockdownStore?.locked() === true });
  const sceneStore = scenesOn(options.config) ? (options.scenes ?? createSceneStore({ file: options.scenesFile, note: (facts, line) => app.log.warn({ scenes: facts }, line) })) : undefined;
  app.register(scenesRoutes, { prefix: "/scenes", store: sceneStore, deps: () => ({ room, projector: options.config.features.projector ? options.projector : undefined, tvs: options.config.features.projector ? options.tvs : undefined, tvsOn: options.config.features.projector, spotify: spotifyParts === undefined ? undefined : { client: spotifyParts.client, signedIn: async () => (await spotifyParts.auth.status()).signedIn }, spotifyOn: options.config.features.spotify }), tvNames: () => (options.config.features.projector ? [...(options.projector === undefined ? [] : [{ id: "projector", name: "projector" }]), ...(options.tvs ?? []).map((tv) => ({ id: tv.id, name: tv.name }))] : []), guest: () => guestNow(), locked: () => lockdownStore?.locked() === true });
  app.register(doorRoutes, { prefix: "/door", door: options.config.door === undefined ? undefined : options.door?.door, homeNet: options.door?.homeNet, guest: () => guestNow(), locked: () => lockdownStore?.locked() === true, awayMode: () => wallMode?.() === "away", phoneLogin, origins: ownOrigins(options.config.hubHostname) });
  app.register(sensorsRoutes, { prefix: "/sensors", parts: sensorsKept, testBoard: options.config.picoGadgets?.on === true ? (minutes) => gadgetSet.testReadings(minutes) : undefined, rules: options.config.sensors, origins: ownOrigins(options.config.hubHostname), guest: () => guestNow(), locked: () => lockdownStore?.locked() === true });
  app.register(pcPhotoRoutes, { prefix: "/pc/photo-check", store: pcBuilds, on: options.config.pcPhotoCheck?.on === true, waitMs: options.jarvisWaitMs, origins: ownOrigins(options.config.hubHostname), guest: () => guestNow(), locked: () => lockdownStore?.locked() === true });
  const dogLog = options.config.dogLog?.on === true ? (options.dogLog ?? createDogLog({ note: (facts, line) => app.log.warn({ dogs: facts }, line) })) : undefined;
  app.register(soundRoutes, { prefix: "/sounds", on: options.config.houseSounds?.on === true, store: options.sounds, events: feed, mode: wallMode, muted: () => desk.view(Date.now()).muted });
  app.register(dogRoutes, { prefix: "/dogs", log: dogLog, events: feed });
  const deckbuilderStore = options.config.deckbuilder === undefined ? undefined : (options.deckbuilder ?? createDeckbuilder({ dir: options.deckbuilderDir, note: (facts, line) => app.log.warn({ deckbuilder: facts }, line) }));
  app.register(deckbuilderRoutes, { prefix: "/deckbuilder", store: deckbuilderStore });
  const partsNote = (facts: Record<string, string | number>, line: string) => app.log.warn({ parts: facts }, line);
  const partsDrawer = options.config.parts === undefined ? undefined : (options.parts ?? createDrawer({ note: partsNote, changed: options.config.parts.deals ? dealsHook({ note: partsNote }) : undefined }));
  if (options.config.parts?.deals === true) void partsDrawer?.start();
  const sizeBook = partsDrawer === undefined ? undefined : (options.parts?.sizes ?? createSizeBook({ note: partsNote }));
  app.register(partRoutes, { prefix: "/parts", drawer: partsDrawer, sizes: sizeBook });
  app.register(boxRoutes, { prefix: "/parts/box", drawer: partsDrawer, on: options.config.talkPhoto?.on === true, origins: ownOrigins(options.config.hubHostname), guest: () => guestNow(), locked: () => lockdownStore?.locked() === true, dayFile: options.partsBoxDayFile ?? (options.parts === undefined ? boxDayFile : undefined) });
  app.register(events, { prefix: "/events", guest: guestOnPhone, features: options.config.features, feed, owner: ownerOf, mode: features.modes && options.modes !== undefined ? () => (options.modes as Modes).view().mode : undefined });
  app.register(deals, {
    prefix: "/deals",
    features: options.config.features,
    watcher: dealWatcher,
    seen: options.config.deals.seen,
    environment: options.config.deals.ebayEnvironment,
    ai: options.config.deals.ai,
    page: dealsPage,
    guides: options.dealGuides,
    stars: options.dealStars,
  });
  const privacyOn = options.config.privacy?.on === true;
  const privacyDesk = privacyOn ? (options.privacyJarvis ?? createJarvisLogDesk()) : undefined;
  const privacyStores = privacyOn ? createPrivacyStores({ forgetOn: options.config.privacy?.forget === true }) : undefined;
  const cantDoForgetting = () => privacyDesk?.asked("cant-do") === true;
  const cantDoCopy = options.cantDo ?? createCantDoCopy({ file: options.cantDoFile, note: (facts, line) => app.log.info({ cantDo: facts }, line), forgetting: cantDoForgetting });
  app.register(cantDoRoutes, { prefix: "/cant-do", copy: cantDoCopy, patches: patchesIn, guest: () => guestNow(), locked: () => lockdownStore?.locked() === true, forgetting: cantDoForgetting });
  const faults = options.config.faultReports?.on === true ? createFaults({ folder: options.faultsFolder, shot: features.wall ? () => pictureAsk.forReport() : undefined, note: (facts, line) => app.log.info({ faults: facts }, line) }) : undefined;
  faultsNow.faults = faults;
  faultsNow.keep = () => !guestNow() && lockdownStore?.locked() !== true;
  const faultScene = async (at: Date): Promise<FaultScene> => {
    const open = desk.view(at.getTime()).page;
    const up = open === null || open.ageMs >= shownMsOf(open) ? null : open;
    const newest = (await patchesIn.view().catch(() => noPatches)).went[0];
    const since = at.getTime() - faultCaps.windowMs;
    const happened = feed === undefined ? [] : withoutGuest([...feed.previous(0, "home"), ...feed.answer(-1, "home").events]).filter((one) => Date.parse(one.at) >= since);
    return { wall: features.wall ? { page: up?.id ?? homePage, tab: up?.tab ?? null } : null, patch: newest === undefined ? null : { number: newest.last, at: newest.at }, events: happened.slice(-faultCaps.events).map((one) => ({ at: one.at, title: one.title })) };
  };
  app.register(faultsRoutes, { prefix: "/faults", faults, scene: faultScene, isPage: (id) => Object.hasOwn(openPageNames, id), guest: () => guestNow(), locked: () => lockdownStore?.locked() === true });
  if (faults !== undefined) lockdownStore?.whenLocked?.(() => faults.settle());
  const tidyFaults = async () => void (await (faults ?? createFaults({ folder: options.faultsFolder })).list(new Date()).catch(() => undefined));
  const faultsTimer = setInterval(() => void tidyFaults(), faultsTidyMs);
  faultsTimer.unref();
  app.addHook("onReady", tidyFaults);
  app.addHook("onClose", async () => clearInterval(faultsTimer));
  if (privacyStores !== undefined) {
    const pagesOffWall = (at: number) => {
      if (desk.view(at).page?.id === claudePageId) desk.closePage(at);
    };
    const parts: StoreParts = { football: footballParts?.watched, dealGuides: dealsPage ? options.dealGuides : undefined, events: feed, diary: options.config.diary?.on === true && feed !== undefined, wallKeepsYesterday: features.wall && feed !== undefined, patterns: options.config.patterns?.on === true && feed !== undefined ? options.patterns : undefined, playTime: playTimeReader, devices: devicesTracker, dogs: dogLog, mail: mailReader, calendar: calendarReader, jarvis: privacyDesk, deckbuilder: deckbuilderStore, location: locationReader === undefined || options.config.location === undefined ? undefined : { reader: locationReader, keepDays: options.config.location.keepDays }, commute: commuteLog, dayTally, notebook, party, claudePages: claudePagesStore === undefined ? undefined : { pages: claudePagesStore, offWall: pagesOffWall }, files: options.privacyFiles };
    for (const store of [...personalStores(parts), ...(deliveriesReader === undefined ? [] : [deliveriesStore(deliveriesReader, options.deliveriesFile)]), ...emailSet.stores, ...(phoneInbox === undefined ? [] : [inboxStore(phoneInbox, options.phoneInboxFile)]), ...(sharedThings === undefined ? [] : [sharedStore(sharedThings, options.sharedFile)]), ...(trainLines.last === undefined ? [] : [lastStore(trainLines.last, options.lastTrainFile)]), opensStore(appOpens, options.opensFile), robotSet.personal, drivesPersonal(driveLogs, driveFilms, driveRaces, [options.driveLogsFolder ?? logsFolder, options.driveFilmsFolder ?? filmsFolder, options.driveRaceFile ?? raceFile], options.config.driveMode?.on === true), ...(monthTally === undefined ? [] : [monthTallyStore(monthTally)]), circuitsStore(circuitStore, options.circuitsFile), ...guideSet.stores, pcStore(pcBuilds, options.pcFile), makingPersonalStore(making, options.makingFile), forgeStore(forgeDesigns, options.forgeFile, forgeIdeas, options.forgeIdeasFile), explainerPersonal(explanations, options.explanationsFile, filmVoice, filmsDesk, options.explainerFilmsFile), gadgetStudioPersonal(gadgetStudio, options.gadgetStudioFile), flightsPersonal(flights, options.config.flights?.folder), ...(sceneStore === undefined ? [] : [scenesStore(sceneStore, options.scenesFile)]), ...(modelParts === undefined ? [] : [modelSearchStore(modelParts.models, modelParts.pictures)]), modelLibraryStore(modelLibrary, modelViews), pieceParts.personal, designStore(designParts.store, designParts.desk), renderSet.personal, ...(sensorsKept === undefined ? [] : [sensorsStore(sensorsKept, options.sensorsFiles, gadgetSet.forgetPrinted)]), ...(keptLists === undefined ? [] : [listsStore(keptLists, options.listsFile)]), printListStore(printList, options.printListFile), fiveASideStore(fiveASide, options.fiveASideFile), ...(stationFavourites === undefined ? [] : [stationFavouritesStore(stationFavourites, options.stationFavouritesFile)]), ...printerSet.stores, ...gadgetSet.stores, ...shapeSet.stores, ...filamentSet.stores, ...workshopLogSet.stores, ...(pageReview === undefined ? [] : [pageReviewStore(pageReview, options.pageReviewFile)]), speedPersonalStore(speedStore, options.speedFile), ...(houseMap === undefined ? [] : [houseMapStore(houseMap, options.houseMapFile)]), ...(options.personalStores ?? [])]) privacyStores.add(store);
    if (trainExplorer !== undefined && !trainExplorer.client.standIn) privacyStores.add(platformStore(trainExplorer.platforms));
    if (options.config.remindersLater?.on === true && features.reminders && options.reminders !== undefined) privacyStores.add(laterStore(options.reminders));
    if (features.talk) privacyStores.add(changesStore(jarvisChanges));
    if (features.talk) privacyStores.add(thinkingStore(thinking));
    if (recentSaid !== undefined) privacyStores.add(recentStore(recentSaid));
    if (faults !== undefined) privacyStores.add(faultsStore(faults, options.faultsFolder));
    privacyStores.add(cantDoStore(cantDoCopy, privacyDesk, options.cantDoFile));
    privacyStores.add(roomPictureStore());
    if (features.wall) privacyStores.add(missedStore(controlsSet.missed, options.wallMissedFile));
    for (const store of leftoverStores({ party: options.partyFile, deliveries: options.deliveriesFile, email: options.emailDir, phoneInbox: options.phoneInboxFile, faults: options.faultsFolder, shared: options.sharedFile, lists: options.listsFile, pageReview: options.pageReviewFile, houseMap: options.houseMapFile, claudePages: options.claudePagesFolder, stationFavourites: options.stationFavouritesFile, lastTrain: options.lastTrainFile, ...options.privacyFiles })) if (!privacyStores.has(store.id)) privacyStores.add(store);
  }
  app.register(privacy, { prefix: "/privacy", stores: privacyStores, forget: options.config.privacy?.forget === true, jarvis: privacyDesk, guest: () => guestNow() });
  const jarvisHas = (key: string) => (jarvisSwitches.view(Date.now())?.switches ?? []).some(([name, value]) => name === key && value === "on");
  const lookThere = (id: string) => wallLook.has(id) && !binnedPage(id) && (id !== drivePageId || options.config.driveMode?.on === true);
  const guestHides = hiddenLook(options.config.wall.privatePages, "guest");
  const lookListed = (guest: boolean) => listedNow(lookThere, guest ? (id) => guestHides.page(id) || nothingLeft(id, pageDetails, guestHides) : () => false, pageFavourites.favourites.list());
  const lookMost = async (at: Date) => mostOpened((await appOpens.view(at)).opened, (id) => resolvePage(id)?.page ?? null, lookThere);
  const lookAhead = forecastReader === undefined ? undefined : (now: Date) => aheadOf(forecastReader.read(), now);
  const lookPast = forecastReader?.past === undefined ? undefined : () => (forecastReader.past as NonNullable<Forecast["past"]>)();
  const lookLeaving = leaveLook({
    train: leaveNudge === undefined || options.config.leave === undefined ? undefined : (now) => wallLeave(leaveNudge, options.config.leave as NonNullable<Config["leave"]>, now),
    station: myTrain === undefined ? undefined : async (now) => {
      const my = await myTrain.read(now, { live: false });
      return my.way === "out" ? my.from : null;
    },
    outings,
    ahead: lookAhead,
    past: lookPast,
    mode: wallMode,
  });
  const lookMorningParts: MorningParts = {
    morning: shown.morning,
    office: officeDays === undefined ? undefined : (now) => officeDays.officeToday(now),
    dropped: createUpHold(() => desk.view(Date.now()), (now) => leaveNudge !== undefined && options.config.leave !== undefined && trainAlone(wallLeave(leaveNudge, options.config.leave, now), now) !== null),
    leave: leaveNudge === undefined ? undefined : (now) => leaveNudge.view(now),
    train: myTrain === undefined ? undefined : (now) => myTrain.read(now),
    tram: tramsRead === undefined || !features.trains ? undefined : async (train) => {
      const tram = tramOfTrain(await doctor.trains?.(), train);
      return tram === null ? null : { leaves: tram.leaves, scheduled: tram.scheduled === true };
    },
    disruption: disruptionWatch === undefined ? undefined : (now) => disruptionWatch.card(now, guestNow()),
    ahead: lookAhead,
    calendar: calendarReader === undefined ? undefined : async () => {
      const read = await calendarReader.read(1);
      return read.source.state === "ok" ? (read.days.find((one) => one.date === read.today) ?? null) : null;
    },
    reminders: features.reminders && options.reminders !== undefined ? () => (options.reminders as Reminders).list() : undefined,
    commute: commuteLog === undefined ? undefined : async (now) => {
      const month = londonNow(now).day.slice(0, 7);
      const [mine, before] = await Promise.all([commuteLog.view(now, month), commuteLog.view(now, monthsBefore(month, 2)[0])]);
      return { journeys: [...mine.journeys, ...before.journeys] };
    },
    slept: lastNight === undefined ? undefined : (now) => lastNight(now, wallReach(wallMode)),
  };
  const lookMorning = morningLook(lookMorningParts);
  Object.assign(answerParts, answerReaders({
    ahead: lookAhead,
    today: lookMorningParts.calendar,
    train: myTrain === undefined ? undefined : (now) => myTrain.read(now, { live: false }),
    apps: beszelRead === undefined ? undefined : async () => appsFrom(await doctorShown?.().catch(() => null) ?? null, await beszelRead().catch(() => null)),
  }));
  const homePrinter = printerSet.parts;
  const lookWakes = shown.morning === undefined ? undefined : (now: Date) => wakesTomorrow((shown.morning as (now: Date) => MorningView)(now), options.config.morning.days, now);
  const jarvisUp = (): boolean | null => (desk.view(Date.now()).running ? true : Date.now() - startedAt.getTime() < runningMs ? null : false);
  const healthReads = {
    doctor: doctorShown,
    status: options.status ?? readStatus,
    beszel: beszelRead,
    kuma: kumaRead,
    drill: drillReader === undefined ? undefined : () => drillReader.read(),
    answers: connectionStatus === undefined ? undefined : () => internetAnswer(connectionStatus, Date.now()),
  };
  const roomLights = room === undefined ? undefined : keepLights(() => room.list());
  const roomPicture = createRoomPicture();
  const lookParts: LookParts = {
    home: {
      calendar: calendarReader === undefined ? undefined : () => calendarReader.read(2),
      calendarLast: calendarReader?.last === undefined ? undefined : async () => (await calendarReader.last?.()) ?? null,
      outing: outings === undefined ? undefined : (now) => outings.next(now),
      score: (now) => fiveASide.before(londonNow(now).day),
      forecast: forecastReader === undefined ? undefined : () => forecastReader.read(),
      moon: skyReader === undefined ? undefined : () => skyReader.summary().moon,
      train: myTrain === undefined ? undefined : (now) => myTrain.read(now),
      officeDay: officeDays === undefined ? undefined : (now) => officeDays.officeToday(now),
      isIn: homeSeen?.home,
      containers: beszelRead,
      events: feed === undefined ? undefined : () => feed.answer(0, "owner").events,
      memoryBytes: totalmem,
      canRestart: restarts === undefined ? undefined : (down) => restarts.canRestart(down),
      problems: shown.problems,
      looks: serverLooks(healthReads),
      backup: shown.backup,
      backupDays: options.config.backupExpected?.staleDays,
      printer: homePrinter === undefined ? undefined : () => printerFacts({ printer: homePrinter, stock: filamentSet.parts?.stock, shapes: shapeSet.shapes, model: (names) => modelShapeFor(names, modelLibrary) }),
      reminders: shown.reminders,
      sessions: shown.sessions,
      bins: binsReader === undefined ? undefined : (now, guest) => binsReader.card(guest ? "guest" : (wallMode?.() ?? null), now),
      patches: async () => (await patchesIn.view()).waiting,
      parcels: deliveriesReader === undefined ? undefined : (guest) => wordsFor(deliveriesReader, options.config.google?.reader === true).card(guest),
      countdowns: countdownStore === undefined ? undefined : async (now) => (await countdownStore.view(now)).countdowns,
      disruption: disruptionWatch === undefined ? undefined : (now, guest) => disruptionWatch.card(now, guest),
      watched: options.config.watchTrains === true && watching !== undefined ? (now, guest) => wallTrainWatches(watching, guest, now) : undefined,
      jarvis: () => ({ running: jarvisUp() !== false }),
      goodnight: goodnightRead,
      wakeAt: lookWakes,
      morning: lookMorning,
      leave: lookLeaving,
    },
    daymap: {
      map: dayMapReader?.whole === undefined || options.config.dayMap?.wall !== true ? undefined : (choice) => (dayMapReader.whole as NonNullable<DayMap["whole"]>)(choice),
      calendar: calendarReader === undefined ? undefined : async (day, now) => {
        if (day !== londonNow(now).day) return (await calendarReader.yesterday?.()) ?? null;
        const read = await calendarReader.read(1);
        return read.source.state === "ok" ? (read.days.find((one) => one.date === day) ?? null) : null;
      },
      commute: commuteLog === undefined ? undefined : (now, month) => commuteLog.view(now, month),
      leave: leaveNudge === undefined ? undefined : (now) => leaveNudge.view(now),
      stations: myTrain === undefined ? undefined : async (now) => {
        const my = await myTrain.read(now, { live: false });
        return my.from === null || my.to === null ? null : my.way === "out" ? { from: my.from, to: my.to } : { from: my.to, to: my.from };
      },
      events: feed === undefined ? undefined : (day) => {
        const reach = wallReach(wallMode);
        const today = feed.answer(0, reach, mostPerDay);
        return today.day === day ? today.events : feed.previous(0, reach).filter((event) => londonNow(new Date(event.at)).day === day);
      },
      changed: (day) => jarvisChanges.view(false, Date.now()).changes.filter((one) => londonNow(new Date(one.at)).day === day).map((one) => one.at),
      football: (event) => isFootball(event.title),
      score: (day) => fiveASide.on(day),
      leaveBy: outings === undefined ? undefined : async (day) => new Map((await outings.forDay(day)).map((one) => [startKey({ title: one.title, start: new Date(one.startMs).toISOString() }), one.leaveAt])),
      goodnight: goodnightRead,
      wakeAt: lookWakes,
      lights: options.wakeLight === undefined ? undefined : (now) => (options.wakeLight as WakeLight).view(now),
      mode: wallMode,
      held: features.modes && options.modes !== undefined ? () => (options.modes as Modes).view().held : undefined,
      bedtimeFrom: features.modes ? options.config.modes.bedtimeFrom : null,
      past: lookPast,
    },
    calendar: {
      calendar: calendarReader,
      reminders: options.config.wall.remember ? remindersShown : undefined,
      office: officeDays === undefined ? undefined : (day) => officeDays.officeToday(new Date(`${day}T12:00:00Z`)),
      outings: outings === undefined ? undefined : (day) => outings.forDay(day),
      ahead: forecastReader === undefined ? undefined : (now) => aheadOf(forecastReader.read(), now),
      parcels: deliveriesReader === undefined ? undefined : async () => (await deliveriesReader.view(false)).deliveries,
      bins: binsReader === undefined ? undefined : (now) => binsReader.view(false, now),
    },
    weather: {
      read: forecastReader === undefined || !options.config.wall.weather ? undefined : () => forecastReader.read(),
      football: outings === undefined ? undefined : async (now) => gameOn(await outings.forDay(londonNow(now).day), now),
    },
    train: {
      read: myTrain === undefined ? undefined : (now, ask) => myTrain.read(now, ask),
      asked: myTrain === undefined || trainExplorer === undefined ? undefined : (now) => myTrain.asked(now),
      wanted: (ask) => ask.picked === "trainrun" || openedFor(desk.view(ask.now.getTime()).page?.ageMs ?? null, trainExplorer?.shownAt() ?? null, ask.now),
      commute: commuteLog === undefined ? undefined : (now, month) => commuteLog.view(now, month),
      journeys: journeySearch === undefined ? undefined : () => journeySearch.shown() !== null && (journeySearch.shownAt() ?? 0) >= (trainExplorer?.shownAt() ?? 0),
    },
    departures: {
      boards: stationWall ? stationBoards : undefined,
      favourites: stationBoards === undefined ? undefined : () => favouritesNow(stationBoards, stationFavourites, ownStations),
      own: ownStations,
      search: journeySearch === undefined ? undefined : (asked) => journeySearch.search(asked),
      asks: (at) => hisNeeds(jarvisSwitches.view(at.getTime()))?.has("tools") ?? null,
    },
    server: {
      ...healthReads,
      backupExpected: options.config.backupExpected !== undefined,
      updates: updatesRead,
      restarts,
      memoryUse: serverUse === undefined ? undefined : () => serverUse.apps(),
      since: options.downs === undefined ? undefined : (id) => (options.downs as Downs).since(id),
      network: networkReader === undefined ? undefined : () => networkReader.page(false),
      kinds: networkReader?.lookups === undefined ? undefined : async () => (await networkReader.lookups?.())?.kinds ?? null,
      memoryDay: beszelReader?.memoryHistory === undefined ? undefined : async () => (await beszelReader.memoryHistory?.()) ?? null,
      devices: devicesTracker === undefined ? undefined : () => devicesTracker.page(false, devicesNetwork),
      growth: async () => growthPage(await (options.decisions ?? readRecords)().catch(() => null), new Date()),
      code: options.codeCounts ?? codeCounts,
      github: githubReader === undefined ? undefined : () => githubReader.read().year,
      nightly: nightly === undefined ? undefined : () => nightly.view(new Date()),
      named: async () => namedDays(await (options.decisions ?? readRecords)().catch(() => null)),
    },
    security: {
      guard: options.config.login.guard,
      sessions: options.config.login.sessions === true,
      tally: () => tally.view(new Date()),
      logins: loginSessions === undefined ? undefined : async () => loginsOf(await loginSessions.list(null)),
      adminReach: () => options.config.adminReach ?? null,
      scan: githubReader === undefined ? undefined : () => githubReader.read().scan ?? null,
      expiries: expiryChecker === undefined ? undefined : () => expiryChecker.list(new Date()),
      guests: !features.modes || options.modes === undefined ? undefined : () => guestSight(lookThere, guestNow(), options.config.wall.privatePages),
      devices: devicesTracker === undefined ? undefined : () => devicesTracker.page(false),
      backup: shown.backup,
      backupDays: options.config.backupExpected?.staleDays,
      drill: drillReader === undefined ? undefined : () => drillReader.read(),
      updates: updatesRead,
    },
    how: {
      how: (at) => howPage(features, jarvisSwitches.view(at.getTime()), timingsStore?.summary(at)),
      switches: (at) => jarvisSwitches.view(at.getTime()),
      running: jarvisUp,
      timed: timingsStore !== undefined,
      brain: (at) => brainPage(brainMaps.view(at.getTime()), at),
      whisperMb: beszelRead === undefined ? undefined : async () => (await beszelRead()).containers.find((one) => one.name === "whisper")?.memoryMB ?? null,
      talk: features.talk,
      music: spotifyParts === undefined ? undefined : async () => (await spotifyParts.auth.status()).signedIn,
    },
    ask: {
      phrases: phrasesStore === undefined ? undefined : (at) => phrasesStore.view(at),
      switches: (at) => jarvisSwitches.view(at.getTime()),
      running: jarvisUp,
      pages: (guest) => lookListed(guest).groups.flatMap((group) => group.pages),
      hub: async () => {
        const has: [HubNeed, boolean][] = [
          ["lights", room !== undefined && room.lights().length > 0],
          ["spotify", spotifyParts !== undefined && (await spotifyParts.auth.status().catch(() => null))?.signedIn === true],
          ["reminders", features.reminders && options.reminders !== undefined],
          ["printer", options.config.printer !== undefined && options.config.printer.settings !== null],
          ["restart", restarts?.canRestart() === true],
          ["tvs", features.projector && (options.config.projectorTvs?.open ?? null) !== null],
          ["commute", commuteLog !== undefined],
          ["calendar", calendarReader !== undefined],
          ["lists", options.config.lists !== undefined],
          ["design", true],
          ["parts", partsDrawer !== undefined],
          ["backup", true],
          ["canvas", options.config.canvas !== undefined],
          ["pages", options.config.canvas?.jarvisPages === true],
        ];
        return new Set(has.filter(([, on]) => on).map(([need]) => need));
      },
      off: () => phraseSwitchesOff({ ...features, builtPages: builtStore !== undefined || claudePagesStore !== undefined }),
      names: () => ({ light: lightToSay(room?.lights().map((one) => one.name) ?? []), tv: options.config.projectorTvs?.list[0]?.name ?? null, app: "Jellyfin" }),
      most: lookMost,
      made: async (at) => {
        const written = claudePagesStore?.list(false, at.getTime()) ?? [];
        const cards = builtStore === undefined ? 0 : (await builtStore.list()).length;
        return { waiting: written.filter((one) => one.state === "draft").length, kept: written.filter((one) => one.state === "kept").length + cards };
      },
    },
    library: {
      library: libraryReader,
      media: mediaReader,
      sources: { newest: options.config.media.jellyfin, coming: options.config.media.sonarr || options.config.media.radarr, downloads: options.config.media.qbit },
      spaceGB: async () => (await (options.status ?? readStatus)()).diskAvailableGB,
      help: () => ({ finds: jarvisSwitches.view(Date.now()) !== null, plays: jarvisHas("JARVIS_HUB_ACTIONS") }),
    },
    games: {
      sessions: playTimeReader === undefined ? undefined : async () => {
        await playTimeReader.load();
        return { sessions: playTimeReader.sessions(), playing: gameNow(gameReaders) };
      },
      steam: steamReader === undefined ? undefined : () => steamReader.read(),
      xbox: xboxReader === undefined ? undefined : () => xboxReader.read(),
      bedtimeFrom: options.config.modes.bedtimeFrom,
      alertsHeld: options.config.notifyBatch?.on === true && options.batcher !== undefined ? () => (options.batcher as Batcher).view().count : undefined,
    },
    music: { music: musicNow, says: () => ({ moves: jarvisHas("JARVIS_HUB_ACTIONS"), adds: jarvisHas("JARVIS_HUB_ACTIONS") }) },
    bench: {
      read: (guest) => bench.view(guest),
      phoneTurns: () => benchLook.phoneTurns(Date.now()),
      walks: () => guideWalk.list(),
      build: (guest, shows) => benchBuild.read(guest, shows),
      shown: (up) => {
        const at = Date.now();
        const until = up.heard !== null ? at - up.heard + pageShownMs : up.at > 0 && up.steps.length > 0 ? at + pageShownMs : null;
        if (until !== null) desk.keepPage?.("bench", at, until);
      },
    },
    printer: printerPartsOf({ printer: printerSet.parts, stock: filamentSet.parts?.stock, shapes: shapeSet.shapes, library: modelLibrary, models: modelParts?.models }),
    sky: {
      settings: features.wall ? options.config.wall.sky : undefined,
      hours: forecastReader === undefined ? undefined : () => forecastReader.read(),
      station: spaceStation,
      reminders: features.reminders,
    },
    dealwatch: {
      page: !dealsPage || dealWatcher === undefined ? undefined : async () => dealPage(dealWatcher, (await options.dealGuides?.read()) ?? {}, new Date()),
      alertsToday: dealWatcher === undefined ? undefined : () => dealWatcher.status().alertsToday,
    },
    settings: {
      connections: connectionsRead === undefined ? undefined : async () => connectionsPage(await connectionsRead(), false),
      switches: (at) => (options.config.settings === undefined ? null : settingsPage(options.config.settings.seen, features, jarvisSwitches.view(at.getTime()))),
      wifi: options.config.guestWifi === undefined || !features.modes || options.modes === undefined ? undefined : (guest) => wifiPage(options.config.guestWifi as GuestWifiSettings, guest && guestNow()),
      slowest: connectionStatus === undefined ? undefined : () => slowestConnection(connectionStatus),
      changed: () => options.switchChanges?.last() ?? null,
      listed: lookListed,
      most: lookMost,
      asks: (at) => ["tools", "actions"].every((need) => hisNeeds(jarvisSwitches.view(at.getTime()))?.has(need as HisNeed) === true),
    },
    overnight: lookMorningParts,
    inbox: { notes: async (at) => (await homeKept.read({ guest: false, now: at })).notes, there: (id) => lookThere(resolvePage(id)?.page ?? id) },
    myroom: { lights: roomLights === undefined ? undefined : () => roomLights.now(), boards: sensorsKept === undefined ? undefined : (at) => sensorsKept.sensors.view(at), picked: nunchukSet.pickedLight, picture: roomPicture.now },
    maze: { best: maze === undefined ? undefined : mazeBest.now },
  };
  if (features.wall && options.config.wall.look === "new") {
    pageDetails.inbox = async () => ({ kind: "inbox" });
    if (room !== undefined || sensorsKept !== undefined) pageDetails.myroom = async () => ({ kind: "myroom" });
  }
  const homeRead = lookHome(lookParts) as HomeReader;
  const homeKept = keepHome(({ guest, now }) => homeRead({ tab: null, guest, now, picked: null }));
  const lookReaders = { ...lookPages(lookParts), robots: robotSet.look };
  const wallLook = createLook(lookReaders, async (ask) => {
    const home = await homeRead(ask);
    homeKept.heard(ask.guest, home, ask.now.getTime());
    return home;
  }, (facts, line) => app.log.warn(facts, line), (page, ask) => {
    turning.heard(page);
    const body = page.tabs.find((tab) => tab.id === page.opens)?.body;
    if (body !== undefined && body !== null) leads.heard(page.id, ask.guest, body, ask.now.getTime());
  });
  const leads = createLeads({
    pages: lookReaders,
    title: titleOfPlace,
    there: (id) => lookThere(id) && wallThere(id),
    home: (ask) => homeKept.read(ask),
    departures: stationBoards === undefined ? undefined : async () => (await favouritesNow(stationBoards, stationFavourites, ownStations)).list.map((one) => one.name),
    lights: roomLights === undefined ? undefined : () => roomLights.lately(),
    bench: async (guest) => benchBody(await bench.view(guest), guideWalk.list()),
  });
  lockdownStore?.whenLocked?.(() => {
    gadgetSet.forgetCodes();
    leads.forget();
    homeKept.forget();
    roomLights?.forget();
  });
  speedPages = () => {
    const shut = placeHidden(options.config.wall.privatePages, wallMode?.() ?? null, () => false);
    return wallPages.map((page) => page.id).filter((id) => wallLook.has(id) && wallThere(id) && !shut.name(id));
  };
  app.register(widget, {
    prefix: "/widget",
    read: createWidget({
      guest: () => guestNow(),
      locked: () => lockdownStore?.locked() === true,
      talk: features.talk,
      office: (now) => myTrain?.going(now) != null || goesIn(officeDays === undefined ? undefined : (day) => officeDays.officeToday(day), now),
      isIn: homeSeen?.home,
      going: (now) => {
        const his = hisTrain(leaveNudge, now);
        return myTrain?.going(now) ?? (his?.going === true ? his.train : null);
      },
      train: myTrain === undefined ? undefined : (now, ask) => myTrain.read(now, ask),
      changeWalk: options.config.trains.journey?.walk,
      calendar: calendarReader === undefined ? undefined : () => calendarReader.read(2),
      reminders: features.reminders && options.reminders !== undefined ? () => (options.reminders as Reminders).list() : undefined,
    }),
  });
  if (features.wall) app.register(roomPictureRoutes, { prefix: "/wall/room", picture: roomPicture, guest: () => guestNow(), locked: () => lockdownStore?.locked() === true });
  app.register(lookRoutes, { prefix: "/wall/look", look: wallLook, on: features.wall, guest: () => guestNow(), locked: () => lockdownStore?.locked() === true, hides: () => hiddenLook(options.config.wall.privatePages, wallMode?.() ?? null, binnedPage), open: () => {
    const open = desk.view(Date.now()).page;
    return open === null || open.ageMs >= shownMsOf(open) ? null : open.id;
  }, picked: () => {
    const { page, opens } = desk.view(Date.now());
    return page?.what ?? (page?.tab === "onedeal" ? dealPick.opened(opens) : null);
  }, places: options.config.wall.look === "new" ? leads.read : undefined });
  return app;
}