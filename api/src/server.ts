import { join } from "node:path";
import { buildApp } from "./app.js";
import { createGithub } from "./modules/github/read.js";
import { createDevices } from "./modules/devices/devices.js";
import { checkEveryMs as devicesEveryMs } from "./modules/devices/settings.js";
import { createSteam } from "./modules/steam/read.js";
import { createFootball } from "./modules/football/read.js";
import { createXbox } from "./modules/xbox/read.js";
import { readersOf } from "./modules/games/now.js";
import { createPlayTime } from "./modules/playtime/watch.js";
import { createAchievements, quietModes } from "./modules/achievements/watch.js";
import { createProjects } from "./modules/projects/read.js";
import { projectsOn } from "./modules/projects/settings.js";
import { batchWith, createCodesStore, createNotifier, holdWith, sendPastBatch } from "./modules/notify/notifier.js";
import { batchTickMs, createBatcher, createBatchStore, heldPath } from "./modules/notify/batch.js";
import { currentProblems, readStatus } from "./modules/system/routes.js";
import { sendHeartbeat } from "./modules/notify/heartbeat.js";
import { createDailySummary, createDayStore } from "./modules/notify/daily.js";
import { builtInLine, leftOffLine, unreadLine } from "./built-in.js";
import { readConfig } from "./config.js";
import { quietLogger } from "./request-logs.js";
import { countWaiting } from "./modules/memory/routes.js";
import { readBackupState } from "./modules/system/backup.js";
import { dealGuidesFor, dealStarsFor, dealWatcherFor } from "./modules/deals/setup.js";
import { boardForAlerts, createTrainAlerts, goesIn, tickMs, trainAlertSender, type AlertHooks } from "./modules/trains/alerts.js";
import { createJourneyAlerts, journeysForAlerts } from "./modules/trains/journey-alerts.js";
import { createTramsBody, tramsOfBody } from "./modules/trams/board.js";
import { checkMs as stationsCheckMs, createRailStations, firstTryMs as stationsFirstMs } from "./modules/railstations/stations.js";
import { createRouteStations } from "./modules/trainlines/wire.js";
import { checkMs as timetableCheckMs, createTramTimetable, firstTryMs as timetableFirstMs, tramsFrom } from "./modules/trams/timetable.js";
import { checkMs as binsCheckMs, createBins, firstTryMs as binsFirstMs } from "./modules/bins/collections.js";
import { eveningTramLines, morningTramLines, tramLines } from "./modules/trams/legs.js";
import { createChangeFeed } from "./modules/trains/changes.js";
import { chooseWatch, createChangeWatch, createOnBoard } from "./modules/trains/change-watch.js";
import { createChosenStore, createLeaveNudge, createLeaveStore, leaveTickMs, teeTrains, trainsOfBoard, trainsOfJourneys, withLeaveTap } from "./modules/trains/leave.js";
import { commuteTickMs, createCommute, teeCommute, withCommuteTap } from "./modules/commute/log.js";
import { sightingOfBoard, sightingOfJourneys } from "./modules/commute/record.js";
import { commuteWaysFor } from "./modules/commute/settings.js";
import { expiryCheckerFor, expiryLogOf } from "./modules/expiry/setup.js";
import { expiringLine } from "./modules/expiry/checker.js";
import { createTries } from "./modules/system/doctor.js";
import { watchersFor } from "./modules/watchers/setup.js";
import { checkEveryMs } from "./modules/watchers/watchers.js";
import { dataDir, modesFor } from "./modules/modes/setup.js";
import { tickMs as modeTickMs } from "./modules/modes/modes.js";
import { remindersFor } from "./modules/reminders/setup.js";
import { projectorFor, tvsFor } from "./modules/projector/setup.js";
import { tickMs as reminderTickMs } from "./modules/reminders/reminders.js";
import { choresDir, choresFor } from "./modules/chores/setup.js";
import { nightlyFor } from "./modules/chores/nightly-setup.js";
import { nightlyTickMs } from "./modules/chores/nightly.js";
import { createSessions } from "./modules/sessions/sessions.js";
import { createEventFeed, createEventStore } from "./modules/events/feed.js";
import { morningFor } from "./modules/morning/setup.js";
import { officeFor } from "./modules/office/setup.js";
import { looksFile } from "./modules/benchcam/looks.js";
import { createBeszel } from "./modules/beszel/read.js";
import { createDowns, downsEveryMs } from "./modules/look/downs.js";
import { createMemoryWatch, startMemoryWatch } from "./modules/memwatch/watch.js";
import { sendToNtfy } from "./modules/notify/notifier.js";
import { createKuma } from "./modules/kuma/read.js";
import { createDrill } from "./modules/drill/read.js";
import { createBackupWatch, drillAlertOf, startBackupWatch } from "./modules/system/backup-watch.js";
import { startWatching } from "./modules/events/watch.js";
import { createMonthTally, talliedFeed } from "./modules/wall/month-tally.js";
import { createForecast } from "./modules/forecast/forecast.js";
import { createDiary, diaryTickMs } from "./modules/diary/diary.js";
import { patternsFor } from "./modules/patterns/setup.js";
import { syncMs as patternSyncMs } from "./modules/patterns/service.js";
import { lightsDesk, lightsSink } from "./modules/wled/lights.js";
import { roomParts } from "./modules/lights/setup.js";
import { withJarvisLight } from "./modules/jarvislight/setup.js";
import { wakeLightFor } from "./modules/wakelight/setup.js";
import { wakeTickMs } from "./modules/wakelight/wake.js";
import { doorParts, startDoor } from "./modules/door/setup.js";
import { labWiz } from "./modules/lab/bulbs.js";
import { startLabBoards } from "./modules/lab/boards.js";
import { keepSaving, lateNotes, loadedSensors } from "./modules/sensors/setup.js";
import { keepTicking, sensorRules } from "./modules/sensors/rules.js";
import { createJarvisDesk } from "./modules/wall/jarvis.js";
import { createLockdown, lockdownPath } from "./modules/lockdown/lockdown.js";
import { gatedFetch } from "./modules/lockdown/gate.js";
import { holdWaitingChores, pauseChoresWith } from "./modules/chores/chores.js";
import { createSuggester, suggestTickMs } from "./modules/lockdown/suggest.js";
import { lockWith } from "./modules/notify/notifier.js";
import { createTally } from "./modules/wall/security.js";
import { createSwitchChanges } from "./modules/settings/switch-changes.js";
import { createConnectionStatus, watchFetches } from "./modules/connections/status.js";
import { startLab } from "./modules/lab/fetch.js";
import { createPrinterParts, heldLog } from "./modules/printer/setup.js";
import { startTrial, trialRefuses } from "./modules/trial/trial.js";
import { printDay } from "./modules/printer/day.js";
import { createLocation, locationPruneMs, pruneTrail } from "./modules/location/location.js";
import { createLocationStore } from "./modules/location/store.js";
import { defaultKeepDays } from "./modules/location/settings.js";
import { createDayTally } from "./modules/daymap/tally.js";

const config = readConfig(process.env);
const inLab = startLab(config.lab);
const onTrial = startTrial(config);
const lockdown = config.lockdown?.on === true
  ? createLockdown({
      file: lockdownPath(dataDir),
      send: config.ntfyTopic === "" ? undefined : (notification) => sendToNtfy(config.ntfyTopic, notification),
      log: (facts, line) => (appReady ? app.log.warn({ lockdown: facts }, line) : early.push({ facts, line })),
      onLock: config.features.chores ? () => holdWaitingChores(choresDir) : undefined,
    })
  : undefined;
let appReady = false;
const early: { facts: Record<string, string | number | boolean>; line: string }[] = [];
await lockdown?.load();
const shut = () => lockdown?.locked() === true;
if (lockdown !== undefined) {
  globalThis.fetch = gatedFetch(globalThis.fetch.bind(globalThis), shut, ["https://ntfy.sh", ...(config.features.heartbeat ? [config.healthcheckUrl] : [])]);
  lockWith(shut);
  pauseChoresWith(shut);
}
const connections = config.connections?.on === true ? createConnectionStatus() : undefined;
if (connections !== undefined) watchFetches(connections);
const monthTally = config.features.wall && config.wall.showMum !== undefined ? createMonthTally({ log: (facts, line) => app.log.warn({ monthTally: facts }, line) }) : undefined;
const plainEvents = config.features.events
  ? createEventFeed({
      store: createEventStore(undefined, { keepYesterday: config.diary?.on === true || config.features.wall }),
      log: {
        info: (fields, message) => app.log.info(fields, message),
        warn: (fields, message) => app.log.warn(fields, message),
      },
    })
  : undefined;
const events = plainEvents === undefined || monthTally === undefined ? plainEvents : talliedFeed(plainEvents, monthTally);
const { lights, room, shows } = roomParts(config, {
  wiz: labWiz(config.lab),
  log: {
    info: (fields, message) => app.log.info(fields, message),
    warn: (fields, message) => app.log.warn(fields, message),
  },
});
const door = doorParts(config, { dir: dataDir, locked: shut, events, send: config.ntfyTopic === "" ? undefined : (notification) => sendToNtfy(config.ntfyTopic, notification), log: (facts, line) => app.log.info({ door: facts }, line) });
const lit = lightsSink(events, lights, (id) => reminders?.list().some((one) => one.id === id && one.timer === true) === true);
const jarvisDesk = withJarvisLight(config, lights === undefined ? undefined : lightsDesk(createJarvisDesk(), lights), { shows, mode: () => modes?.view().mode ?? "normal", locked: shut });
const dealGuides = dealGuidesFor(config, undefined, (facts, line) => app.log.warn({ dealGuides: facts }, line));
const dealStars = dealStarsFor(config, undefined, (facts, line) => app.log.warn({ dealStars: facts }, line));
const dealWatcher = config.features.deals ? dealWatcherFor(config, undefined, events, dealGuides) : undefined;

const tramTimetable = config.tramTimetable === undefined
  ? undefined
  : createTramTimetable({
      settings: config.tramTimetable,
      dir: dataDir,
      log: {
        info: (facts, line) => app.log.info({ tramTimetable: facts }, line),
        warn: (facts, line) => app.log.warn({ tramTimetable: facts }, line),
      },
    });
const bins = config.bins === undefined
  ? undefined
  : createBins({
      settings: config.bins,
      dir: dataDir,
      log: {
        info: (facts, line) => app.log.info({ bins: facts }, line),
        warn: (facts, line) => app.log.warn({ bins: facts }, line),
      },
    });
const tramsBody = config.trams === undefined ? undefined : createTramsBody(config.trams);
const railStations = config.railStations === undefined ? undefined : createRailStations({ settings: config.railStations, log: { info: (facts, line) => app.log.info({ railStations: facts }, line), warn: (facts, line) => app.log.warn({ railStations: facts }, line) } });
const routeStations = createRouteStations(config.trainLines, { log: { info: (facts, line) => app.log.info({ routeStations: facts }, line), warn: (facts, line) => app.log.warn({ routeStations: facts }, line) } });
const trams = tramsFrom(config.trams === undefined || tramsBody === undefined ? undefined : tramsOfBody(tramsBody, config.trams), tramTimetable);
const trainChanges = config.features.trainAlerts ? createChangeFeed() : undefined;
const leaveSettings = config.features.trainAlerts && config.leave?.nudge === true ? config.leave : undefined;
const leaveNudge = leaveSettings === undefined
  ? undefined
  : createLeaveNudge(leaveSettings, {
      days: config.trainAlerts.days,
      officeDay: (now) => goesIn(office?.officeToday, now),
      mode: () => modes?.view().mode ?? null,
      send: trainAlertSender(config.ntfyTopic),
      board: config.trains.journey === undefined ? async () => trainsOfBoard(await boardForAlerts(config.trains)()) : async () => trainsOfJourneys(await journeysForAlerts(config.trains)()),
      warn: (message) => app.log.warn(message),
      store: createLeaveStore(join(dataDir, "leave-nudge.json")),
      ...(config.leavePlan === undefined ? {} : { chosenStore: createChosenStore(join(dataDir, "leave-plan.json")) }),
    });
const commute = config.features.trainAlerts && config.commute?.on === true ? createCommute(commuteWaysFor({ trains: config.trains, alerts: config.trainAlerts, leave: config.leave, home: config.trainWatch?.home ?? null }), { note: (facts, line) => app.log.warn({ commute: facts }, line) }) : undefined;
const onBoard = config.features.trainAlerts && (config.trainWatch?.change === true || leaveNudge !== undefined) ? withLeaveTap(withCommuteTap(createOnBoard(), commute), leaveNudge) : undefined;

const expiryChecker = config.features.expiryAlerts
  ? expiryCheckerFor(config, expiryLogOf({
      info: (line) => app.log.info(line),
      warn: (line) => app.log.warn(line),
      error: (facts, line) => app.log.error(facts, line),
    }))
  : undefined;

const tries = { heartbeat: createTries(), alerts: createTries() };

const watchers = config.features.watchers ? watchersFor(config, events) : undefined;

const modes = config.features.modes
  ? modesFor(config, {
      info: (fields, message) => app.log.info({ modes: fields }, message),
      warn: (fields, message) => app.log.warn({ modes: fields }, message),
    }, undefined, lit)
  : undefined;

const reminders = config.features.reminders
  ? remindersFor(config, modes, {
      info: (fields, message) => app.log.info({ reminders: fields }, message),
      warn: (fields, message) => app.log.warn({ reminders: fields }, message),
    }, undefined, lit)
  : undefined;

const chores = config.features.chores
  ? choresFor(config.features.sessions, {
      info: (fields, message) => app.log.info({ chores: fields }, message),
      warn: (fields, message) => app.log.warn({ chores: fields }, message),
    }, undefined, config.features.switches, config.settings?.flip === true)
  : undefined;

const nightly = chores !== undefined && config.nightly?.on === true
  ? nightlyFor(config.nightly, chores, config.ntfyTopic, {
      info: (fields, message) => app.log.info(fields, message),
      warn: (fields, message) => app.log.warn(fields, message),
    })
  : undefined;

const sessions = config.features.sessions
  ? createSessions({
      log: {
        info: (fields, message) => app.log.info({ sessions: fields }, message),
        warn: (fields, message) => app.log.warn({ sessions: fields }, message),
      },
      events: lit,
    })
  : undefined;

const projector = config.features.projector && config.projector.host !== ""
  ? projectorFor(config.projector, {
      info: (fields, message) => app.log.info(fields, message),
      warn: (fields, message) => app.log.warn(fields, message),
    }, events)
  : undefined;

const tvs = config.projectorTvs !== undefined
  ? tvsFor(config.projectorTvs, {
      info: (fields, message) => app.log.info(fields, message),
      warn: (fields, message) => app.log.warn(fields, message),
    })
  : undefined;

const office = officeFor(config, {
  info: (fields, message) => app.log.info(fields, message),
  warn: (fields, message) => app.log.warn(fields, message),
});
const morning = config.features.morning
  ? morningFor(config, modes === undefined ? undefined : () => modes.view().mode, {
      info: (fields, message) => app.log.info(fields, message),
      warn: (fields, message) => app.log.warn(fields, message),
    }, events, dataDir, office === undefined ? undefined : (day) => office.officeToday(new Date(`${day}T12:00:00Z`)))
  : undefined;

const wakeLight = wakeLightFor(config, { room, morning, mode: () => modes?.view().mode ?? null, locked: () => shut(), log: { info: (fields, message) => app.log.info(fields, message) } });
const beszel = config.beszel.on ? createBeszel(config.beszel, { log: (facts) => app.log.info({ beszel: facts }, "read beszel"), swap: config.memoryWatch?.on === true }) : undefined;
const kuma = config.kuma.on ? createKuma(config.kuma, { log: (facts) => app.log.info({ kuma: facts }, "read kuma") }) : undefined;
const drill = config.drill.on ? createDrill({ log: (facts) => app.log.info({ drill: facts }, "read the restore drill") }) : undefined;

const forecast = config.forecast.on ? createForecast(config.forecast, { log: (facts) => app.log.info({ forecast: facts }, "read the forecast") }) : undefined;

const github = config.github.on ? createGithub(config.github, { scan: true, log: (facts) => app.log.info({ github: facts }, "read github") }) : undefined;
const devices = config.devices.on ? createDevices({ send: config.ntfyTopic === "" ? undefined : (notification) => sendToNtfy(config.ntfyTopic, notification), joined: () => suggester?.newDevice(modes?.view().mode === "away"), log: (facts, line) => app.log.info({ devices: facts }, line) }) : undefined;

const steam = config.steam?.on === true ? createSteam(config.steam, { log: (facts) => app.log.info({ steam: facts }, "read steam") }) : undefined;

const xbox = config.xbox?.on === true ? createXbox(config.xbox, { log: (facts) => app.log.info({ xbox: facts }, "read xbox") }) : undefined;
const football = config.football?.on === true ? createFootball(config.football, { log: (facts) => app.log.info({ football: facts }, "read football") }) : undefined;
const playTime = config.playTime?.on === true && (steam !== undefined || xbox !== undefined) ? createPlayTime({ readers: readersOf({ steam, xbox, now: Date.now }), log: (facts) => app.log.info({ playTime: facts }, "note play time") }) : undefined;
const achievements = config.achievements?.on === true && (steam !== undefined || xbox !== undefined) ? createAchievements({ readers: readersOf({ steam, xbox }), feed: events, quiet: () => quietModes.includes(modes?.view().mode ?? "normal"), log: (facts) => app.log.info({ achievements: facts }, "check achievements") }) : undefined;
const projects = projectsOn(config.projects) ? createProjects(config.projects, { log: (facts) => app.log.info({ projects: facts }, "read the projects") }) : undefined;

const batcher = config.notifyBatch?.on === true
  ? createBatcher({
      store: createBatchStore(heldPath),
      settings: config.notifyBatch,
      topic: config.ntfyTopic,
      send: (topic, notification) => sendPastBatch(topic, notification),
      holding: () => modes?.view().mode === "bedtime",
      log: {
        info: (fields, message) => app.log.info({ batch: fields }, message),
        warn: (fields, message) => app.log.warn({ batch: fields }, message),
      },
    })
  : undefined;

const patterns = config.patterns?.on === true && events !== undefined
  ? patternsFor(config, events, modes, reminders, {
      info: (fields, message) => app.log.info({ patterns: fields }, message),
      warn: (fields, message) => app.log.warn({ patterns: fields }, message),
    })
  : undefined;

const printerLog = heldLog();
const printer = config.printer === undefined ? undefined : createPrinterParts({ settings: config.printer, watch: config.printWatch?.settings, shut, lab: inLab, events, mode: () => modes?.view().mode ?? "normal", day: () => printDay(config, office), send: config.ntfyTopic === "" ? undefined : (notification) => sendToNtfy(config.ntfyTopic, notification), quiet: () => quietModes.includes(modes?.view().mode ?? "normal"), log: printerLog });
const tally = config.lockdown?.suggest === true ? createTally(new Date()) : undefined;
const suggester = lockdown !== undefined && tally !== undefined ? createSuggester({ lockdown, tally: (now) => tally.view(now), send: (notification) => sendToNtfy(config.ntfyTopic, notification), log: (facts, line) => app.log.warn({ lockdown: facts }, line) }) : undefined;

const location = config.location === undefined ? undefined : createLocation(config.location, { store: createLocationStore(), feed: events, mode: () => modes?.view().mode ?? null, log: (facts) => app.log.info({ location: facts }, "where you are") });

const dayTally = config.dayMap === undefined || location === undefined ? undefined : createDayTally({ log: (facts) => app.log.warn({ dayMap: facts }, "the day map's counts") });

const sensorNotes = lateNotes();
const sensors = await loadedSensors(config, { note: sensorNotes.note });
const sensorAutomations = sensorRules(config, { parts: sensors, room, forecast, mode: () => modes?.view().mode ?? null, locked: shut, send: config.ntfyTopic === "" ? undefined : (notification) => sendToNtfy(config.ntfyTopic, notification), events, log: (facts) => app.log.info({ sensorRules: facts }, "a sensor automation acted") });
const downs = beszel === undefined ? undefined : createDowns({ read: () => beszel.read(), log: (facts, line) => app.log.warn({ downs: facts }, line) });
const switchChanges = config.settings === undefined ? undefined : createSwitchChanges({ seen: config.settings.seen, log: (facts, line) => app.log.warn({ switchChanges: facts }, line) });
const app = await buildApp({ downs, switchChanges, commute, logger: quietLogger, config, benchLooksFile: looksFile, driveHimselfFile: join(dataDir, "drive-himself.json"), printer, sensors, wallPresence: sensorAutomations?.presence, bins, location, dayTally, monthTally, dealWatcher, dealGuides, dealStars, trainChanges, onBoard, expiryChecker, tries, watchers, modes, reminders, chores, sessions, projector, tvs, events, morning, beszel, kuma, drill, forecast, github, devices, projects, batcher, nightly, patterns, jarvisDesk, room, wakeLight, door, partyLights: lights === undefined ? undefined : (on) => lights.party(on), office, leave: leaveNudge, steam, xbox, football, playTime, achievements, lockdown, tally, trams, tramsBody, tramTimetable, railStations, routeStations, connections });
if (inLab) app.log.warn({ lab: 1, commute }, "lab mode: every outside address goes to the stand-in");
if (onTrial) app.log.warn({ trial: 1 }, trialRefuses);
await switchChanges?.note();
sensorNotes.to((facts, line) => app.log.warn({ sensors: facts }, line));
keepSaving(sensors);
keepTicking(sensorAutomations);
await startLabBoards(config.lab, sensors, async (headers, payload) => (await app.inject({ method: "POST", url: "/sensors/readings", headers, payload: payload as object })).statusCode, { log: (facts) => app.log.info({ labBoards: facts }, "the lab's pretend boards posted") });
app.log.info({ features: config.features }, "feature switches");
const builtIn = builtInLine(process.env);
if (builtIn !== null) app.log.info(builtIn);
const leftOff = leftOffLine(config.leftOff);
if (leftOff !== null) app.log.warn(leftOff);
const unread = unreadLine(config.unread ?? []);
if (unread !== null) app.log.warn(unread);
appReady = true;
printerLog.to({ info: (fields, message) => app.log.info(fields, message), warn: (fields, message) => app.log.warn(fields, message) });
for (const one of early.splice(0)) app.log.warn({ lockdown: one.facts }, one.line);

if (events !== undefined) await events.load();
if (door !== undefined) await startDoor(door.door, (facts, line) => app.log.warn({ door: facts }, line));
printer?.start();

if (modes !== undefined) {
  await modes.load(new Date());
  holdWith((topic, notification) => modes.take(topic, notification, new Date()));
  app.log.info({ modes: { bedtimeFrom: config.modes.bedtimeFrom, bedtimeUntil: config.modes.bedtimeUntil, tickMs: modeTickMs } }, "modes are on: bedtime holds phone alerts that aren't urgent");
  setInterval(() => {
    modes.tick(new Date()).catch((error: unknown) => {
      app.log.error(error, "mode check failed");
    });
  }, modeTickMs);
}

if (batcher !== undefined) {
  await batcher.load(new Date());
  batchWith((topic, notification) => batcher.take(topic, notification, new Date()));
  app.log.info({ batch: { minutes: config.notifyBatch?.minutes ?? null, tickMs: batchTickMs } }, "batching is on: phone alerts that aren't urgent are sent together");
  setInterval(() => {
    batcher.tick(new Date()).catch((error: unknown) => {
      app.log.error(error, "held phone alert check failed");
    });
  }, batchTickMs);
}

if (reminders !== undefined) {
  await reminders.load(new Date());
  setInterval(() => {
    reminders.tick(new Date()).catch((error: unknown) => {
      app.log.error(error, "reminder check failed");
    });
  }, reminderTickMs);
}

if (projector !== undefined) await projector.start();
for (const tv of tvs ?? []) await tv.remote.start();

if (morning !== undefined) await morning.load(new Date());
if (office !== undefined) await office.load(new Date());
if (leaveNudge !== undefined) await leaveNudge.load(new Date());

if (location === undefined) {
  const keepDays = config.locationKeepDays ?? defaultKeepDays;
  const leftover = createLocationStore();
  const pruneLeftover = () => {
    pruneTrail(leftover, keepDays, Date.now())
      .then((days) => {
        if (days > 0) app.log.info({ location: { event: "pruned", days } }, "where you are");
      })
      .catch((error: unknown) => {
        app.log.warn({ location: { why: (error as NodeJS.ErrnoException | undefined)?.code ?? "unknown" } }, "the old trail couldn't be removed");
      });
  };
  pruneLeftover();
  setInterval(pruneLeftover, locationPruneMs);
}

if (dayTally !== undefined) await dayTally.load();

if (location !== undefined) {
  await location.load();
  setInterval(() => {
    location.prune().catch((error: unknown) => {
      app.log.warn({ location: { why: (error as NodeJS.ErrnoException | undefined)?.code ?? "unknown" } }, "the old trail couldn't be removed");
    });
  }, locationPruneMs);
}

if (nightly !== undefined) {
  await nightly.load(new Date());
  setInterval(() => {
    nightly.tick(new Date()).catch((error: unknown) => {
      app.log.error(error, "nightly tests check failed");
    });
  }, nightlyTickMs);
}

if (patterns !== undefined) {
  await patterns.load(new Date());
  setInterval(() => {
    patterns.sync(new Date()).catch((error: unknown) => {
      app.log.error(error, "pattern count failed");
    });
  }, patternSyncMs);
}

lights?.mode(modes?.view().mode ?? "normal");
if (wakeLight !== undefined) {
  await wakeLight.load(new Date());
  setInterval(() => {
    wakeLight.tick(new Date()).catch((error: unknown) => {
      app.log.error(error, "light fade check failed");
    });
  }, wakeTickMs);
}

await app.listen({ port: 3000, host: "0.0.0.0" });
events?.post("hub.started");
forecast?.start();
github?.start();
if (tramTimetable !== undefined) {
  const refreshTimetable = () => void (shut() ? undefined : tramTimetable.refresh().catch(() => undefined));
  setTimeout(refreshTimetable, timetableFirstMs);
  setInterval(refreshTimetable, timetableCheckMs);
}
if (bins !== undefined) {
  const refreshBins = () => void (shut() ? undefined : bins.refresh().catch(() => undefined));
  setTimeout(refreshBins, binsFirstMs);
  setInterval(refreshBins, binsCheckMs);
}
if (railStations !== undefined) {
  const refreshStations = () => void (shut() ? undefined : railStations.refresh().catch(() => undefined));
  setTimeout(refreshStations, stationsFirstMs);
  setInterval(refreshStations, stationsCheckMs);
}
if (routeStations !== undefined) {
  const refreshRoutes = () => void (shut() ? undefined : routeStations.refresh().catch(() => undefined));
  setTimeout(refreshRoutes, 2 * stationsFirstMs);
  setInterval(refreshRoutes, stationsCheckMs);
}
if (devices !== undefined) setInterval(() => void (shut() ? undefined : devices.check().catch(() => undefined)), devicesEveryMs);
if (suggester !== undefined) setInterval(() => void suggester.check(new Date()).catch(() => undefined), suggestTickMs);
if (downs !== undefined) {
  void downs.look();
  setInterval(() => void downs.look(), downsEveryMs);
}
steam?.start();
xbox?.start();
football?.start();
playTime?.start();
achievements?.start();
projects?.start();

if (events !== undefined) {
  startWatching({
    feed: events,
    readBackup: () => readBackupState(),
    readBeszel: beszel === undefined ? undefined : () => beszel.read(),
    readKuma: kuma === undefined ? undefined : () => kuma.read(),
    countNotes: config.features.memoryInbox ? () => countWaiting() : undefined,
    log: (level, fields, message) => app.log[level]({ watch: fields }, message),
  });
}

if (config.diary?.on === true) {
  const diary = createDiary({
    events: createEventStore(),
    log: {
      info: (fields, message) => app.log.info({ diary: fields }, message),
      warn: (fields, message) => app.log.warn({ diary: fields }, message),
    },
  });
  const runDiary = () => {
    diary.tick(new Date()).catch((error: unknown) => {
      app.log.error(error, "diary check failed");
    });
  };
  runDiary();
  setInterval(runDiary, diaryTickMs);
}

if (beszel !== undefined && config.memoryWatch?.on === true && config.ntfyTopic !== "") {
  const log = (facts: Record<string, number | string>, line: string) => app.log.warn({ memoryWatch: facts }, line);
  startMemoryWatch({ watch: createMemoryWatch({ send: (notification) => sendToNtfy(config.ntfyTopic, notification), log }), read: () => beszel.read(), log });
}


const allProblems = () => currentProblems(undefined, [...(dealWatcher?.problems() ?? []), ...(expiryChecker?.problems() ?? []), ...(drill?.problems() ?? [])]);
await drill?.read();
const checkAndNotify = createNotifier(config.ntfyTopic, allProblems, { store: createCodesStore(join(dataDir, "alert-codes.json")), stillHeld: () => (modes?.view().held ?? 0) > 0, warn: (message) => app.log.warn(message) });
if (config.backupExpected !== undefined) {
  const log = (facts: Record<string, number | string>, line: string) => app.log.warn({ backupWatch: facts }, line);
  startBackupWatch({ watch: createBackupWatch({ staleDays: config.backupExpected.staleDays, send: (notification) => sendToNtfy(config.ntfyTopic, notification), log }), read: () => readBackupState(), drill: async () => (drill === undefined ? null : drillAlertOf(await drill.read())), log });
}
const countDeals = () => {
  const searches = dealWatcher?.searches() ?? [];
  return { on: searches.filter((search) => search.on).length, off: searches.filter((search) => !search.on).length };
};
const sendDailySummary = createDailySummary(config.ntfyTopic, readStatus, allProblems, 8, config.features, countWaiting, readBackupState, dealWatcher === undefined ? undefined : countDeals, expiryChecker === undefined ? undefined : (now) => expiryChecker.list(now).then(expiringLine), config.backupExpected?.staleDays, { store: createDayStore(join(dataDir, "daily-summary.json")), warn: (message) => app.log.warn(message) });

function runCheck() {
  if (config.features.alerts) {
    checkAndNotify()
      .then(() => tries.alerts.ok(new Date()))
      .catch((error: unknown) => {
        tries.alerts.failed(new Date());
        app.log.error(error, "notification check failed");
      });
  }

  if (config.features.heartbeat) {
    sendHeartbeat(config.healthcheckUrl)
      .then(() => tries.heartbeat.ok(new Date()))
      .catch((error: unknown) => {
        tries.heartbeat.failed(new Date());
        app.log.error(error, "heartbeat failed");
      });
  }

  if (config.features.dailySummary) {
    sendDailySummary(new Date()).catch((error: unknown) => {
      app.log.error(error, "daily summary failed");
    });
  }

  if (dealWatcher !== undefined && !shut()) {
    dealWatcher
      .run(new Date())
      .then((summary) => {
        if (summary.unsent) app.log.warn("some deal alerts couldn't be sent and will be tried again");
      })
      .catch((error: unknown) => {
        app.log.error(error, "deal check failed");
      });
  }

  if (expiryChecker !== undefined) {
    expiryChecker
      .run(new Date())
      .then((result) => {
        if (result === "unsent") app.log.warn("the expiry warnings couldn't be sent and will be tried again");
      })
      .catch((error: unknown) => {
        app.log.error(error, "expiry check failed");
      });
  }
}

runCheck();
setInterval(runCheck, 5 * 60 * 1000);

if (config.features.trainAlerts) {
  const hooks: AlertHooks = {
    settings: config.trainAlerts,
    send: trainAlertSender(config.ntfyTopic),
    ...(office === undefined ? {} : { officeDay: (now: Date) => office.officeToday(now) }),
    changed: (lines, at) => {
      trainChanges?.add(lines, at);
      if (lines.length > 0) events?.post("trains.changed", { count: Math.min(lines.length, 1000) }, at);
    },
    warn: (message) => app.log.warn(message),
    info: (message) => app.log.info(message),
  };
  const journey = config.trains.journey;
  const morningBoard = teeCommute(teeTrains(boardForAlerts(config.trains), leaveNudge, trainsOfBoard), commute, "morning", sightingOfBoard);
  const morningJourneys = teeCommute(teeTrains(journeysForAlerts(config.trains), leaveNudge, trainsOfJourneys), commute, "morning", sightingOfJourneys);
  const change = config.trainWatch?.change === true;
  const walk = journey?.walk ?? 0;
  const morningHooks: AlertHooks = trams === undefined ? hooks : { ...hooks, more: tramLines(trams, (view, seen, now) => morningTramLines(seen, view, config.trainAlerts, walk, now)) };
  const checkTrains = chooseWatch({ journey: journey !== undefined, change, onBoard }, { board: () => createTrainAlerts({ ...morningHooks, board: morningBoard }), change: (tap) => createChangeWatch({ ...morningHooks, boards: morningJourneys, walk, onBoard: tap, ...(config.leave === undefined ? {} : { usual: leaveNudge === undefined ? config.leave.train : () => leaveNudge.view(new Date()).usual, walkTo: config.leave.walk }) }), journeys: () => createJourneyAlerts({ ...morningHooks, boards: morningJourneys, walk }) });
  const home = config.trainWatch?.home ?? null;
  const homeJourney = home?.trains.journey;
  const homeHooks: AlertHooks = { ...hooks, settings: home?.alerts ?? config.trainAlerts, ...(trams === undefined ? {} : { more: tramLines(trams, (view) => eveningTramLines(view)) }) };
  const homeWalk = homeJourney?.walk ?? 0;
  const homeBoard = home === null ? null : teeCommute(boardForAlerts(home.trains), commute, "evening", sightingOfBoard);
  const homeJourneys = home === null ? null : teeCommute(journeysForAlerts(home.trains), commute, "evening", sightingOfJourneys);
  const checkHome = home === null || homeBoard === null || homeJourneys === null ? null : chooseWatch({ journey: homeJourney !== undefined, change, onBoard }, { board: () => createTrainAlerts({ ...homeHooks, board: homeBoard }), change: (tap) => createChangeWatch({ ...homeHooks, boards: homeJourneys, walk: homeWalk, onBoard: tap }), journeys: () => createJourneyAlerts({ ...homeHooks, boards: homeJourneys, walk: homeWalk }) });
  const runTrainCheck = () => {
    if (shut()) return;
    checkTrains(new Date()).catch((error: unknown) => {
      app.log.error(error, "train check failed");
    });
    checkHome?.(new Date()).catch((error: unknown) => {
      app.log.error(error, "evening train check failed");
    });
  };
  runTrainCheck();
  setInterval(runTrainCheck, tickMs);
  if (leaveNudge !== undefined) {
    const runLeave = () => {
      if (shut()) return;
      leaveNudge.tick(new Date()).catch((error: unknown) => {
        app.log.error(error, "leave nudge failed");
      });
    };
    runLeave();
    setInterval(runLeave, leaveTickMs);
  }
  if (commute !== undefined) {
    const runCommute = () => {
      commute.tick(new Date()).catch((error: unknown) => {
        app.log.error(error, "commute stats failed");
      });
    };
    setInterval(runCommute, commuteTickMs);
  }
}

if (watchers !== undefined) {
  if (config.watchersAct === true && reminders !== undefined) {
    watchers.useAct(async (text, now, because) => {
      const made = await reminders.add({ text, at: now, repeat: null, urgent: false, kind: "ask", mode: null, because }, now);
      app.log.info({ watcher: { acted: "refused" in made ? "refused" : "set" } }, "a watcher that acts fired");
      return "refused" in made ? made.refused : null;
    });
  }
  const runWatchers = () => {
    watchers
      .run(new Date())
      .then((summary) => {
        if (typeof summary === "string") return;
        if (summary.fired > 0) app.log.info(`${summary.fired} watcher${summary.fired === 1 ? "" : "s"} fired`);
        if (summary.expired > 0) app.log.info(`${summary.expired} watcher${summary.expired === 1 ? "" : "s"} expired`);
        if (summary.unsent > 0) app.log.warn("a watcher's notification couldn't be sent");
        if (summary.dropped > 0) app.log.warn("a watcher expired before its notification could be sent");
      })
      .catch((error: unknown) => {
        app.log.error(error, "watcher check failed");
      });
  };
  setInterval(runWatchers, checkEveryMs);
}