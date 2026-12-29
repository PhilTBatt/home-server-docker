import { notThere, featureNeeds, forecastNeeds, there, type BuiltInFeature } from "./built-in.js";
import { keysOf, type KeyState } from "./modules/settings/general.js";
import { describeSettings, type SettingSaid } from "./modules/settings/described.js";
import { seenOf, type Seen } from "./modules/settings/registry.js";
import { boardAheadMinutes, clockMinutes, dayNames, readDays, readWindow, type AlertSettings } from "./modules/trains/alerts.js";
import { safeBoardUrl, type TrainSettings } from "./modules/trains/board.js";
import { detailedBoardUrl } from "./modules/trains/journeys.js";
import { readTrainWatch, type TrainWatchSettings } from "./modules/trains/watch-settings.js";
import { readLeave, type LeaveSettings } from "./modules/trains/leave-settings.js";
import { readLeavePlan, type LeavePlanSettings } from "./modules/leaveplan/settings.js";
import { readTramTimetable, readTrams, type TimetableSettings, type TramSettings } from "./modules/trams/settings.js";
import { readPlanes, type PlanesSettings } from "./modules/planes/settings.js";
import { readStationBoards, type StationBoardSettings } from "./modules/stations/settings.js";
import { readBins, type BinsSettings } from "./modules/bins/settings.js";
import { readDeliveries } from "./modules/deliveries/settings.js";
import { readEmailReader } from "./modules/email/settings.js";
import { readTramRadar, type TramRadarSettings } from "./modules/trams/radar-settings.js";
import { readRtt, type RttSettings } from "./modules/rtt/settings.js";
import { readTrainShare, type TrainShareSettings } from "./modules/trainshare/settings.js";
import { readRail, type RailRadarSettings } from "./modules/railradar/settings.js";
import type { RailStationsSettings } from "./modules/railstations/settings.js";
import { readReach, type ReachSettings } from "./modules/reach/settings.js";
import { readDisruptions, type DisruptionSettings } from "./modules/disruptions/settings.js";
import { readTrainLines, type TrainLinesSettings } from "./modules/trainlines/settings.js";
import { mostRepos, readRepos, validToken } from "./modules/catchup/github.js";
import { latestBedtimeFrom, latestBedtimeUntil, type ModeSettings } from "./modules/modes/modes.js";
import { readRedirectUri, validClientId, type SpotifySettings } from "./modules/spotify/auth.js";
import { projectorPowers, type ProjectorSettings } from "./modules/projector/projector.js";
import { readTvs, wallUrl, type TvSettings } from "./modules/projector/tvs.js";
import { readScreens, type ScreenSettings } from "./modules/screens/settings.js";
import { readMorningAt, type MorningSettings } from "./modules/morning/morning.js";
import { privateNames, readPrivatePages, withForcedPrivate } from "./modules/wall/pages.js";
import type { SkySettings } from "./modules/sky/sky.js";
import { forecastSourceChoices, readCoordinate, sourcesOf, validMetofficeKey, type ForecastSettings } from "./modules/forecast/settings.js";
import { validGithubToken } from "./modules/github/settings.js";
import type { DevicesSettings } from "./modules/devices/settings.js";
import type { ExplorerSettings } from "./modules/explorer/settings.js";
import type { HouseMapSettings } from "./modules/housemap/settings.js";
import type { RoomTwinSettings } from "./modules/roomtwin/settings.js";
import type { GithubSettings } from "./modules/github/types.js";
import { readJarvisLight, type JarvisLightSettings } from "./modules/jarvislight/settings.js";
import { readWledUrl, type WledSettings } from "./modules/wled/settings.js";
import { readRoom, type RoomSettings } from "./modules/lights/settings.js";
import { readDoor, type DoorSettings } from "./modules/door/settings.js";
import { readPrinterSettings, type PrinterSettings } from "./modules/printer/settings.js";
import { readSensorRules, type SensorSettings } from "./modules/sensors/settings.js";
import { readPrintWatch, type WatchSettings } from "./modules/printer/watch.js";
import { plugForms, readPlugSettings, type PlugConfig } from "./modules/printer/plug-settings.js";
import { readFilamentSettings, type FilamentSettings } from "./modules/filament/settings.js";
import { validSteamId, validSteamKey } from "./modules/steam/settings.js";
import type { SteamSettings } from "./modules/steam/types.js";
import { defaultMotd, defaultUnlockMinutes, mostUnlockMinutes, readFootballTeam, readMotd, readUnlockMinutes, validFootballKey, type FootballSettings } from "./modules/football/settings.js";
import { footballCompetitions } from "./modules/football/types.js";
import { validXboxKey, type XboxSettings } from "./modules/xbox/settings.js";
import { projectsOn, readProjects } from "./modules/projects/settings.js";
import type { ProjectsSettings } from "./modules/projects/types.js";
import { googleScopesFor, validGoogleClientId, validGoogleClientSecret, type GoogleSettings } from "./modules/google/settings.js";
import { defaultXboxBase, xboxBases } from "./modules/xbox/ask.js";
import { defaultBeszelUrl, readBeszelUrl, validBeszelPassword, validBeszelSystem, validBeszelUser, type BeszelSettings } from "./modules/beszel/settings.js";
import { defaultKumaUrl, kumaSlug, readKumaUrl, type KumaSettings } from "./modules/kuma/settings.js";
import { defaultAdguardUrl, readAdguardUrl, validAdguardPassword, validAdguardUser, validTailscaleCredential, type NetworkSettings } from "./modules/network/settings.js";
import { readWhoHome, type WhoHomeSettings } from "./modules/whohome/settings.js";
import { defaultBackupStaleDays, mostBackupStaleDays, readStaleDays } from "./modules/system/backup.js";
import { defaultBatchMinutes, leastBatchMinutes, mostBatchMinutes, readBatchMinutes, type BatchSettings } from "./modules/notify/batch.js";
import { defaultNightlyAt, readNightlyAt, type NightlySettings } from "./modules/chores/nightly-settings.js";
import { validSsid, validWifiPassword, type GuestWifiSettings } from "./modules/wifi/wifi.js";
import { readDeckKeys, type DeckSettings } from "./modules/deck/deck.js";
import { readHubHostname } from "./modules/network/hostname.js";
import { readLabStandin, type LabSettings } from "./modules/lab/settings.js";
import { trialConfig } from "./modules/trial/trial.js";
import { readLocation, type LocationSettings } from "./modules/location/settings.js";
import { readDayMap, type DayMapSettings } from "./modules/daymap/settings.js";
import { defaultRadarrUrl, defaultSeerrUrl, defaultSonarrUrl, jellyfinUrl, qbitUrl, readMediaUrl, validMediaKey, type MediaSettings } from "./modules/mediapage/settings.js";
import { defaultLibraryUrl, readChannels, readGenres, validJellyfinToken, validJellyfinUser, validYoutubeKey, type LibrarySettings } from "./modules/library/settings.js";
import { defaultStops, readStops, tourStops, type TourStop } from "./modules/wall/show-mum.js";
import { glowLevels, type GlowLevel } from "./modules/wall/glow.js";
import { defaultDesignsADay, mostDesignsADay } from "./modules/design/desk.js";
import { defaultFilmsADay, defaultFilmUsd, leastFilmUsd, mostFilmsADay, mostFilmUsd } from "./modules/explainer/films.js";
import { defaultIdeasADay, mostIdeasADay } from "./modules/forge/ideas.js";

export type AdminReach = "lan" | "tailnet";

export function readAdminReach(value: string | undefined): AdminReach | null {
  return value === "lan" || value === "tailnet" ? value : null;
}

export type Features = {
  alerts: boolean;
  heartbeat: boolean;
  dailySummary: boolean;
  memoryInbox: boolean;
  memoryUpload: boolean;
  deals: boolean;
  findPhone: boolean;
  trains: boolean;
  trainAlerts: boolean;
  expiryAlerts: boolean;
  watchers: boolean;
  catchUp: boolean;
  modes: boolean;
  reminders: boolean;
  chores: boolean;
  sessions: boolean;
  spotify: boolean;
  talk: boolean;
  wall: boolean;
  projector: boolean;
  events: boolean;
  morning: boolean;
  switches: boolean;
};

export type SwitchFeature = "dailySummary" | "deals" | "trainAlerts" | "chores" | "sessions" | "spotify" | "talk" | "projector" | "morning" | "switches";

export type DealSettings = {
  seen: "memory" | "disk";
  ebayEnvironment: "production" | "sandbox";
  ebayClientId: string;
  ebayClientSecret: string;
  ai: boolean;
  page?: true;
};

export type PhoneSettings = {
  ring: "once" | "clear" | "repeat";
  seconds: number;
};

export const wallSpeakings = ["wobble", "string"] as const;
export const weatherTops = ["off", "calm", "on"] as const;
export const wallLooks = ["new", "old"] as const;

export type WallSettings = {
  token: string;
  speaking: (typeof wallSpeakings)[number];
  privatePages: string[];
  remote: boolean;
  standby: number | null;
  notes: boolean;
  music: boolean;
  lookUps: boolean;
  wand: boolean;
  weather: boolean;
  weatherTop: (typeof weatherTops)[number];
  builtPages: boolean;
  modeLooks?: boolean;
  bigTimer?: true;
  remember?: true;
  lowPower?: true;
  pageSets?: true;
  folders?: true;
  trackpad?: true;
  projectsBrain?: true;
  city?: true;
  cityStandby?: true;
  cityGrowth?: true;
  shapedOrbit?: true;
  voice?: true;
  musicBars?: true;
  sky?: SkySettings;
  cityWindow?: true;
  showMum?: { stops: TourStop[] };
  surfaces?: true;
  gameCard?: true;
  touch?: true;
  hands?: true;
  cast?: true;
  castTalk?: true;
  pairWindow?: true;
  pins?: true;
  roomTwin?: true;
  glow?: GlowLevel;
  glowStates?: true;
  map?: true;
  mapMarks?: true;
  look?: "new";
};

const builtInWall = { modeLooks: true, bigTimer: true, remember: true, pageSets: true, folders: true, city: true, cityGrowth: true, shapedOrbit: true, cast: true } as const satisfies Partial<WallSettings>;

export type CatchUpSettings = {
  repos: string[];
  token: string;
};

export type LoginSettings = {
  guard: boolean;
  sessions?: boolean;
  originCheck?: boolean;
  oldPhones?: boolean;
};

export type Config = {
  apiToken: string;
  jarvisToken?: string;
  qbitApiKey: string;
  jellyfinApiKey: string;
  ntfyTopic: string;
  healthcheckUrl: string;
  deals: DealSettings;
  trains: TrainSettings;
  trainAlerts: AlertSettings;
  catchUp: CatchUpSettings;
  modes: ModeSettings;
  phone: PhoneSettings;
  spotify: SpotifySettings;
  wall: WallSettings;
  login: LoginSettings;
  projector: ProjectorSettings;
  projectorTvs?: TvSettings;
  screens?: ScreenSettings;
  morning: MorningSettings;
  network: NetworkSettings;
  media: MediaSettings;
  beszel: BeszelSettings;
  kuma: KumaSettings;
  updates: { on: boolean };
  drill: { on: boolean };
  backupExpected?: { staleDays: number };
  forecast: ForecastSettings;
  github: GithubSettings;
  devices: DevicesSettings;
  explorer: ExplorerSettings;
  projects: ProjectsSettings;
  spend: { on: boolean };
  diary?: { on: true };
  notifyBatch?: BatchSettings;
  nightly?: NightlySettings;
  explain?: { on: boolean };
  timings?: { on: true };
  quietLogs?: { on: true };
  gadgetsTalk?: true;
  trustedProxy?: string;
  phrases?: { on: true };
  teach?: { repo: string };
  patterns?: { on: true };
  whoHome?: WhoHomeSettings;
  memoryWatch?: { on: true };
  mission?: { on: true };
  updateWatch?: { on: true };
  guestWifi?: GuestWifiSettings;
  deck?: DeckSettings;
  nfc?: { on: true };
  connections?: { on: true };
  goodnight?: { on: true };
  diagnostics?: { on: true };
  wled?: WledSettings;
  jarvisLight?: JarvisLightSettings;
  room?: RoomSettings;
  door?: DoorSettings;
  sensors?: SensorSettings;
  dogLog?: { on: true };
  picoGadgets?: { on: true };
  driveMode?: { on: true };
  jarvisDrives?: { on: true };
  deckbuilder?: { on: true; token: string };
  houseSounds?: { on: true };
  labNotebook?: { on: true };
  parts?: { deals: boolean };
  party?: { on: true; lights: boolean };
  canvas?: { on: true; pictures?: true; pages?: true; jarvisPages?: true };
  countdowns?: { on: true };
  phoneInbox?: { on: true };
  shared?: { on: true };
  lists?: { on: true };
  pageReview?: { on: true };
  circuitsPhotoCheck?: { on: true };
  benchCamera?: { on: true };
  pcPhotoCheck?: { on: true };
  printer?: { on: true; settings: PrinterSettings | null; waiting: readonly string[]; plug?: PlugConfig };
  filament?: FilamentSettings;
  models?: { on: true; thingiverseToken: string | null };
  modelDesign?: { on: true; most: number };
  forgeIdeas?: { on: true; most: number };
  forgePhoto?: { on: true };
  explainerFilms?: { on: true; most: number; usd: number };
  printWatch?: { on: true; settings: WatchSettings };
  talkPhoto?: { on: true };
  settings?: { on: true; missing?: readonly string[]; described?: readonly SettingSaid[]; seen: Record<string, Seen>; flip: boolean; startEnv?: Record<string, string> };
  settingsGeneral?: { on: true; keys: Record<string, KeyState>; lines: { tramChange: boolean; walk: boolean } };
  remindersLater?: { on: true };
  watchersAct?: true;
  search?: { on: true };
  routines?: { on: true };
  officeDays?: { days: string[] };
  trainWatch?: TrainWatchSettings;
  leave?: LeaveSettings;
  trams?: TramSettings;
  tramTimetable?: TimetableSettings;
  tramRadar?: TramRadarSettings;
  planes?: PlanesSettings;
  stationBoards?: StationBoardSettings;
  bins?: BinsSettings;
  deliveries?: { on: true };
  trainExplorer?: RttSettings;
  watchTrains?: true;
  trainShare?: TrainShareSettings;
  railStations?: RailStationsSettings;
  railRadar?: RailRadarSettings;
  reach?: ReachSettings;
  leavePlan?: LeavePlanSettings;
  disruptions?: DisruptionSettings;
  trainLines?: TrainLinesSettings;
  steam?: SteamSettings;
  xbox?: XboxSettings;
  football?: FootballSettings;
  playTime?: { on: true };
  commute?: { on: true };
  wrapped?: { on: true };
  achievements?: { on: true };
  gamesFriends?: { on: true };
  projectsBrain?: { on: true };
  roadmap?: { on: true };
  google?: GoogleSettings;
  library?: LibrarySettings;
  houseMap?: HouseMapSettings;
  roomTwin?: RoomTwinSettings;
  hubHostname?: string;
  lockdown?: { on: true; suggest: boolean; confirm?: true };
  privacy?: { on: true; forget: boolean };
  trial?: { on: true };
  adminReach?: AdminReach;
  lab?: LabSettings;
  location?: LocationSettings;
  locationKeepDays?: number;
  forecastHere?: { on: true };
  dayMap?: DayMapSettings;
  recap?: { on: true; sunday: boolean };
  features: Features;
};

export const switchKeys: Record<SwitchFeature, string> = {
  dailySummary: "DAILY_SUMMARY",
  deals: "DEALS",
  trainAlerts: "TRAIN_ALERTS",
  chores: "CHORES",
  sessions: "SESSIONS",
  spotify: "SPOTIFY",
  talk: "TALK",
  projector: "PROJECTOR",
  morning: "MORNING",
  switches: "SWITCHES",
};

export function isSwitch(feature: keyof Features): feature is SwitchFeature {
  return feature in switchKeys;
}

export function waitsFor(feature: keyof Features): readonly string[] {
  return isSwitch(feature) ? [switchKeys[feature]] : featureNeeds[feature as BuiltInFeature];
}

export const featureLabels: Record<keyof Features, string> = {
  alerts: "alerts",
  heartbeat: "heartbeat",
  dailySummary: "daily summary",
  memoryInbox: "brain inbox",
  memoryUpload: "note uploads",
  deals: "deal watcher",
  findPhone: "find my phone",
  trains: "train times",
  trainAlerts: "train alerts",
  expiryAlerts: "expiry alerts",
  watchers: "watchers",
  catchUp: "catch-up",
  modes: "modes",
  reminders: "reminders",
  chores: "dev chores",
  sessions: "sessions",
  spotify: "Spotify",
  talk: "talk to Jarvis",
  wall: "the wall",
  projector: "the projector",
  events: "the events feed",
  morning: "the morning",
  switches: "switch flipping",
};

export function privateIPv4(text: string): boolean {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(text);
  if (match === null) return false;
  const parts = match.slice(1).map(Number);
  if (parts.some((part, i) => part > 255 || String(part) !== match[i + 1])) return false;
  const [a, b] = parts;
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

export function switchedOff(features: Features): string[] {
  return Object.entries(featureLabels)
    .filter(([key]) => !features[key as keyof Features])
    .map(([, label]) => label);
}

export class ConfigProblems extends Error {
  readonly missing: readonly string[];
  readonly notOnOrOff: readonly string[];
  readonly notAllowed: readonly string[];

  constructor(message: string, missing: readonly string[], notOnOrOff: readonly string[], notAllowed: readonly string[]) {
    super(message);
    this.missing = missing;
    this.notOnOrOff = notOnOrOff;
    this.notAllowed = notAllowed;
  }
}

export const proxyNamePattern = /^[a-z0-9][a-z0-9.-]{0,62}$/;
export const notProxyNames: readonly string[] = ["on", "off", "true", "false", "yes", "no", "all", "none"];

export function readConfig(env: Record<string, string | undefined>): Config {
  const config = readSettings(env);
  return env.TRIAL === "on" ? trialConfig(config) : config;
}

function readSettings(env: Record<string, string | undefined>): Config {
  const missing: string[] = [];
  const notOnOrOff: string[] = [];
  const notAllowed: string[] = [];

  const read = (name: string, needed = true): string => {
    const value = env[name] ?? "";
    if (value === "" && needed) missing.push(name);
    return value;
  };
  const picked: Record<string, string> = {};
  const readSwitch = (name: string, needed = true): boolean => {
    const value = read(name, needed);
    if (value !== "" && value !== "on" && value !== "off") notOnOrOff.push(name);
    picked[name] = value === "on" ? "on" : "off";
    return value === "on";
  };
  const readChoice = <Choice extends string>(name: string, choices: readonly Choice[], needed: boolean): Choice => {
    const value = read(name, needed);
    const chosen = choices.find((choice) => choice === value);
    if (value !== "" && chosen === undefined) notAllowed.push(`${name} (${choices.join(" or ")})`);
    picked[name] = chosen ?? choices[0];
    return chosen ?? choices[0];
  };

  const apiToken = read("API_TOKEN");
  if (apiToken !== "" && apiToken.length < 32) notAllowed.push("API_TOKEN (32 characters or more, like what openssl rand -hex 32 prints)");
  const qbitApiKey = read("QBIT_API_KEY");
  const jellyfinApiKey = read("JELLYFIN_API_KEY");
  const builtIn = (feature: BuiltInFeature): boolean => there(env, ...featureNeeds[feature]);
  const features = {
    alerts: builtIn("alerts"),
    heartbeat: builtIn("heartbeat"),
    dailySummary: readSwitch(switchKeys.dailySummary),
    memoryInbox: builtIn("memoryInbox"),
    memoryUpload: builtIn("memoryUpload"),
    deals: readSwitch(switchKeys.deals),
    findPhone: builtIn("findPhone"),
    trains: builtIn("trains"),
    trainAlerts: readSwitch(switchKeys.trainAlerts),
    expiryAlerts: builtIn("expiryAlerts"),
    watchers: builtIn("watchers"),
    catchUp: builtIn("catchUp"),
    modes: builtIn("modes"),
    reminders: builtIn("reminders"),
    chores: readSwitch(switchKeys.chores),
    sessions: readSwitch(switchKeys.sessions),
    spotify: readSwitch(switchKeys.spotify),
    talk: readSwitch(switchKeys.talk),
    wall: builtIn("wall"),
    projector: readSwitch(switchKeys.projector),
    events: builtIn("events"),
    morning: readSwitch(switchKeys.morning),
    switches: readSwitch(switchKeys.switches),
  };
  const spend = { on: readChoice("SPEND", ["off", "on"] as const, false) === "on" };
  const nightlyOn = readChoice("NIGHTLY_TESTS", ["off", "on"] as const, false) === "on";
  const diaryOn = readChoice("DIARY", ["off", "on"] as const, false) === "on";
  const backupExpectedOn = readChoice("BACKUP_EXPECTED", ["off", "on"] as const, false) === "on";
  const backupStaleDays = readStaleDays(backupExpectedOn ? read("BACKUP_STALE_DAYS", false) : "");
  if (backupStaleDays === null) notAllowed.push(`BACKUP_STALE_DAYS (how many days without a good backup before the hub warns, a whole number from 1 to ${mostBackupStaleDays}, like ${defaultBackupStaleDays})`);
  const ntfyTopic = read("NTFY_TOPIC", backupExpectedOn || nightlyOn || spend.on || features.dailySummary || features.deals || features.trainAlerts);
  const healthcheckUrl = read("HEALTHCHECK_URL", false);
  const deals: DealSettings = {
    seen: readChoice("DEALS_SEEN", ["memory", "disk"], features.deals),
    ebayEnvironment: readChoice("EBAY_ENVIRONMENT", ["production", "sandbox"], features.deals),
    ebayClientId: read("EBAY_CLIENT_ID", features.deals),
    ebayClientSecret: read("EBAY_CLIENT_SECRET", features.deals),
    ai: readSwitch("DEALS_AI", features.deals),
  };
  if (readChoice("DEALS_PAGE", ["off", "on"] as const, false) === "on") {
    if (features.deals) deals.page = true;
    else notAllowed.push("DEALS_PAGE (on needs DEALS=on too)");
  }
  const readStation = (name: string): string => {
    const value = read(name, features.trains);
    if (value !== "" && !/^[A-Z]{3}$/.test(value)) notAllowed.push(`${name} (a station's three-letter code in capitals, like KGX)`);
    return value;
  };
  const railKey = read("RAIL_DATA_KEY", features.trains);
  if (railKey !== "" && !/^[\x21-\x7E]{1,200}$/.test(railKey)) notAllowed.push("RAIL_DATA_KEY (printable characters with no spaces)");
  const from = readStation("TRAINS_FROM");
  const to = readStation("TRAINS_TO");
  if (to !== "" && to === from) notAllowed.push("TRAINS_TO (a different station from TRAINS_FROM)");
  const boardUrl = read("TRAINS_BOARD_URL", features.trains);
  if (boardUrl !== "" && safeBoardUrl(boardUrl) === null) notAllowed.push("TRAINS_BOARD_URL (an https address on raildata.org.uk ending just before the station code, with no ?, # or {crs} part)");
  const changeAt = read("TRAINS_CHANGE_AT", false);
  if (changeAt !== "" && !/^[A-Z]{3}$/.test(changeAt)) notAllowed.push("TRAINS_CHANGE_AT (a station's three-letter code in capitals, like KGX)");
  else if (changeAt !== "" && (changeAt === from || changeAt === to)) notAllowed.push("TRAINS_CHANGE_AT (a different station from TRAINS_FROM and TRAINS_TO)");
  const journeyNeeded = features.trains && changeAt !== "";
  const walkText = read("TRAINS_CHANGE_MINUTES", journeyNeeded);
  const walk = /^\d{1,2}$/.test(walkText) && Number(walkText) >= 1 && Number(walkText) <= 30 ? Number(walkText) : null;
  if (walkText !== "" && walk === null) notAllowed.push("TRAINS_CHANGE_MINUTES (a whole number of minutes from 1 to 30, like 3)");
  const arrivalsKey = read("RAIL_ARRIVALS_KEY", journeyNeeded);
  if (arrivalsKey !== "" && !/^[\x21-\x7E]{1,200}$/.test(arrivalsKey)) notAllowed.push("RAIL_ARRIVALS_KEY (printable characters with no spaces)");
  const arrivalsText = read("TRAINS_ARRIVALS_URL", journeyNeeded);
  const arrivalsUrl = arrivalsText === "" ? null : safeBoardUrl(arrivalsText);
  if (arrivalsText !== "" && (arrivalsUrl === null || !arrivalsUrl.endsWith("/GetArrBoardWithDetails"))) notAllowed.push("TRAINS_ARRIVALS_URL (the Live Arrival Board's https address on raildata.org.uk, ending in GetArrBoardWithDetails, with no ?, # or {crs} part)");
  const detailsUrl = detailedBoardUrl(safeBoardUrl(boardUrl) ?? "");
  if (changeAt !== "" && safeBoardUrl(boardUrl) !== null && detailsUrl === null) notAllowed.push("TRAINS_BOARD_URL (with TRAINS_CHANGE_AT set, an address ending in GetDepartureBoard or GetDepBoardWithDetails)");
  const journey = changeAt !== "" && walk !== null && arrivalsUrl !== null && detailsUrl !== null ? { at: changeAt, walk, arrivalsKey, arrivalsUrl, detailsUrl } : undefined;
  const trains: TrainSettings = { key: railKey, from, to, boardUrl: safeBoardUrl(boardUrl) ?? "", ...(journey === undefined ? {} : { journey }) };
  if (features.trainAlerts && !features.trains) notAllowed.push("TRAIN_ALERTS (on needs RAIL_DATA_KEY set too, for the departure board)");
  const stationsRead = readStationBoards(env, { key: /^[\x21-\x7E]{1,200}$/.test(railKey) ? railKey : "", boardUrl: safeBoardUrl(boardUrl) ?? "", home: from });
  notAllowed.push(...stationsRead.notAllowed);
  const officeText = read("OFFICE_DAYS", false);
  const officeDays = officeText === "" ? [] : readDays(officeText);
  if (officeDays === null || (officeText !== "" && officeDays.length === 0)) notAllowed.push("OFFICE_DAYS (empty, or days from mon, tue, wed, thu, fri, sat and sun, with commas between, like tue,thu)");
  const officeOn = officeDays !== null && officeDays.length > 0;
  const daysText = read("TRAIN_ALERT_DAYS", features.trainAlerts && !officeOn);
  const days = daysText === "" ? (officeOn ? [...dayNames] : []) : readDays(daysText);
  if (days === null) notAllowed.push("TRAIN_ALERT_DAYS (days from mon, tue, wed, thu, fri, sat and sun, with commas between, like mon,wed)");
  const windowText = read("TRAIN_ALERT_WINDOW", features.trainAlerts);
  const alertWindow = windowText === "" ? null : readWindow(windowText);
  if (windowText !== "" && alertWindow === null) notAllowed.push("TRAIN_ALERT_WINDOW (two 24-hour times with a dash between, the first earlier and the second no later than 22:59, like 07:00-08:30)");
  const reminderText = read("TRAIN_ALERT_REMINDER", features.trainAlerts);
  const reminder = reminderText === "" ? null : clockMinutes(reminderText);
  if (reminderText !== "" && reminder === null) notAllowed.push("TRAIN_ALERT_REMINDER (a 24-hour time, like 06:45)");
  if (reminder !== null && alertWindow !== null && reminder >= alertWindow.end) notAllowed.push("TRAIN_ALERT_REMINDER (a time before TRAIN_ALERT_WINDOW ends)");
  if (reminder !== null && alertWindow !== null && reminder < alertWindow.end - boardAheadMinutes) notAllowed.push(`TRAIN_ALERT_REMINDER (no more than ${boardAheadMinutes / 60} hours before TRAIN_ALERT_WINDOW ends, since the board only looks about that far ahead)`);
  const trainAlerts: AlertSettings = { days: days ?? [], start: alertWindow?.start ?? 0, end: alertWindow?.end ?? 0, reminder: reminder ?? 0 };
  const watched = readTrainWatch(env, { trainAlerts: features.trainAlerts, trains, alerts: trainAlerts });
  missing.push(...watched.missing);
  notOnOrOff.push(...watched.notOnOrOff);
  notAllowed.push(...watched.notAllowed);
  const leave = readLeave(env, { trainAlerts: features.trainAlerts, alerts: trainAlerts });
  notAllowed.push(...leave.notAllowed);
  const tramsRead = readTrams(env);
  missing.push(...tramsRead.missing);
  notOnOrOff.push(...tramsRead.notOnOrOff);
  notAllowed.push(...tramsRead.notAllowed);
  const timetableRead = readTramTimetable(env, tramsRead.settings);
  missing.push(...timetableRead.missing);
  notOnOrOff.push(...timetableRead.notOnOrOff);
  notAllowed.push(...timetableRead.notAllowed);
  const radarRead = readTramRadar(env, tramsRead.settings, timetableRead.settings);
  notAllowed.push(...radarRead.notAllowed);
  if (radarRead.settings !== null && timetableRead.settings !== null) timetableRead.settings.network = true;
  const reposText = read("CATCH_UP_REPOS", false);
  const repos = reposText === "" ? [] : readRepos(reposText);
  if (repos === null) notAllowed.push(`CATCH_UP_REPOS (up to ${mostRepos} GitHub repos as owner/repo, each once, with commas and no spaces between, like alpha/one,beta/two)`);
  const githubToken = read("CATCH_UP_GITHUB_TOKEN", false);
  if (githubToken !== "" && !validToken(githubToken)) notAllowed.push("CATCH_UP_GITHUB_TOKEN (a fine-grained GitHub token, starting github_pat_)");
  const catchUp: CatchUpSettings = { repos: repos ?? [], token: githubToken };
  const fromText = read("BEDTIME_FROM", false);
  const from24 = fromText === "" || fromText === "off" ? null : clockMinutes(fromText);
  if (fromText !== "" && fromText !== "off" && (from24 === null || from24 > latestBedtimeFrom)) notAllowed.push("BEDTIME_FROM (off, or a 24-hour time from 00:00 to 05:59, like 00:30)");
  const bedtimeFrom = from24 !== null && from24 <= latestBedtimeFrom ? from24 : null;
  const untilText = read("BEDTIME_UNTIL", features.modes && bedtimeFrom !== null);
  const until24 = untilText === "" ? null : clockMinutes(untilText);
  if (untilText !== "" && (until24 === null || until24 > latestBedtimeUntil)) notAllowed.push("BEDTIME_UNTIL (a 24-hour time before midday, like 07:30)");
  else if (until24 !== null && bedtimeFrom !== null && until24 <= bedtimeFrom) notAllowed.push("BEDTIME_UNTIL (a time later than BEDTIME_FROM)");
  const modes: ModeSettings = { bedtimeFrom, bedtimeUntil: until24 !== null && until24 <= latestBedtimeUntil && (bedtimeFrom === null || until24 > bedtimeFrom) ? until24 : null };
  const ring = readChoice("FIND_PHONE_RING", ["once", "clear", "repeat"], false);
  const secondsText = read("FIND_PHONE_SECONDS", false);
  const seconds = /^[1-9]\d{1,2}$/.test(secondsText) && Number(secondsText) >= 10 && Number(secondsText) <= 120 ? Number(secondsText) : null;
  if (secondsText !== "" && seconds === null) notAllowed.push("FIND_PHONE_SECONDS (a whole number of seconds from 10 to 120, like 30)");
  const phone: PhoneSettings = { ring, seconds: seconds ?? 30 };
  const spotifyClientId = read("SPOTIFY_CLIENT_ID", features.spotify);
  if (spotifyClientId !== "" && !validClientId(spotifyClientId)) notAllowed.push("SPOTIFY_CLIENT_ID (your app's Client ID from Spotify's developer dashboard: 32 characters, 0 to 9 and a to f)");
  const redirectText = read("SPOTIFY_REDIRECT_URI", features.spotify);
  const redirectUri = redirectText === "" ? "" : readRedirectUri(redirectText);
  if (redirectUri === null) notAllowed.push("SPOTIFY_REDIRECT_URI (exactly the Redirect URI in your app's settings: an https address, or http on 127.0.0.1 or [::1] with a port, with a path and no ?, # or spaces, like https://hub.home/spotify.html)");
  const spotify: SpotifySettings = { clientId: spotifyClientId, redirectUri: redirectUri ?? "" };
  const wallToken = read("WALL_TOKEN", false);
  if (wallToken !== "" && !/^[\x21-\x7E]{32,200}$/.test(wallToken)) notAllowed.push("WALL_TOKEN (32 to 200 printable characters with no spaces, like what openssl rand -hex 24 prints)");
  else if (wallToken !== "" && wallToken === apiToken) notAllowed.push("WALL_TOKEN (a different token from API_TOKEN, since it only lets a screen show the wall)");
  const jarvisToken = read("JARVIS_API_TOKEN", false);
  if (jarvisToken !== "" && !/^[\x21-\x7E]{32,200}$/.test(jarvisToken)) notAllowed.push("JARVIS_API_TOKEN (32 to 200 printable characters with no spaces, like what openssl rand -hex 24 prints)");
  else if (jarvisToken !== "" && [apiToken, wallToken, env.DECKBUILDER_TOKEN, env.LOCATION_TOKEN].includes(jarvisToken)) notAllowed.push("JARVIS_API_TOKEN (a different token from API_TOKEN, WALL_TOKEN, DECKBUILDER_TOKEN and LOCATION_TOKEN, since it tells the hub a request is Jarvis's)");
  const privatePages = readPrivatePages(read("WALL_PRIVATE_PAGES", false));
  if (privatePages === null) notAllowed.push(`WALL_PRIVATE_PAGES (the wall's pages to hide in guest mode, by name, with commas between: ${privateNames.join(", ")})`);
  const standbyText = read("WALL_STANDBY", false);
  const standby = standbyText === "" || standbyText === "off" ? null : /^[1-9]\d{0,2}$/.test(standbyText) && Number(standbyText) >= 5 && Number(standbyText) <= 120 ? Number(standbyText) : undefined;
  if (standby === undefined) notAllowed.push("WALL_STANDBY (off, or how many quiet minutes before the wall rests, from 5 to 120, like 20)");
  const wall: WallSettings = { token: wallToken, speaking: readChoice("WALL_SPEAKING", wallSpeakings, false), privatePages: privatePages ?? [], remote: features.wall, standby: standby ?? null, notes: features.wall, music: features.wall, lookUps: features.wall, wand: readChoice("WAND", ["off", "on"] as const, false) === "on", weather: features.wall, weatherTop: readChoice("WALL_WEATHER_TOP", weatherTops, false), builtPages: features.wall, ...(features.wall ? builtInWall : {}) };
  if (wall.wand && !features.wall) notAllowed.push("WAND (on needs WALL_TOKEN set too)");
  if (features.wall && wall.wand) wall.touch = true;
  if (readChoice("WALL_LOOK", wallLooks, false) === "new" && features.wall) wall.look = "new";
  if (readChoice("WALL_LOW_POWER", ["off", "on"] as const, false) === "on") wall.lowPower = true;
  const glow = readChoice("WALL_GLOW", glowLevels, false);
  if (glow !== "off") wall.glow = glow;
  if (wall.glow !== undefined && !features.wall) notAllowed.push("WALL_GLOW (dim or on needs WALL_TOKEN set too)");
  if (readChoice("WALL_GLOW_STATES", ["off", "on"] as const, false) === "on") wall.glowStates = true;
  if (wall.glowStates === true && wall.glow === undefined) notAllowed.push("WALL_GLOW_STATES (on needs WALL_GLOW set to dim or on too)");
  if (readChoice("WALL_TRACKPAD", ["off", "on"] as const, false) === "on") wall.trackpad = true;
  if (wall.trackpad === true && !features.wall) notAllowed.push("WALL_TRACKPAD (on needs WALL_TOKEN set too)");
  if (readChoice("WALL_PROJECTS_BRAIN", ["off", "on"] as const, false) === "on") wall.projectsBrain = true;
  if (readChoice("WALL_CITY_STANDBY", ["off", "on"] as const, false) === "on") wall.cityStandby = true;
  if (wall.cityStandby === true && wall.standby === null) notAllowed.push("WALL_CITY_STANDBY (on needs WALL_STANDBY set to minutes too)");
  if (readChoice("WALL_VOICE", ["off", "on"] as const, false) === "on") wall.voice = true;
  if (wall.voice === true && !features.wall) notAllowed.push("WALL_VOICE (on needs WALL_TOKEN set too)");
  const handsText = read("HANDS", false);
  picked.HANDS = handsText === "on" ? "on" : "off";
  if (handsText !== "" && handsText !== "off" && handsText !== "on") notAllowed.push("HANDS (in the top-level .env: off or on)");
  if (handsText === "on") wall.hands = true;
  if (wall.hands === true && !(features.wall && wall.wand)) notAllowed.push("HANDS (in the top-level .env: on needs WALL_TOKEN set and WAND=on in api/.env too)");
  if (readChoice("MUSIC_BARS", ["off", "on"] as const, false) === "on") wall.musicBars = true;
  if (wall.musicBars === true && !features.wall) notAllowed.push("MUSIC_BARS (on needs WALL_TOKEN set too)");
  if (readChoice("WALL_SURFACES", ["off", "on"] as const, false) === "on") wall.surfaces = true;
  const roomTwinOn = readChoice("ROOM_TWIN", ["off", "on"] as const, false) === "on";
  if (readChoice("WALL_ROOM_TWIN", ["off", "on"] as const, false) === "on") {
    if (!roomTwinOn || !features.wall) notAllowed.push("WALL_ROOM_TWIN (on needs ROOM_TWIN=on and WALL_TOKEN set too)");
    else wall.roomTwin = true;
  }
  if (readChoice("WALL_MAP", ["off", "on"] as const, false) === "on") {
    if (!features.wall) notAllowed.push("WALL_MAP (on needs WALL_TOKEN set too)");
    else wall.map = true;
  }
  if (readChoice("WALL_MAP_MARKS", ["off", "on"] as const, false) === "on") {
    if (wall.map !== true) notAllowed.push("WALL_MAP_MARKS (on needs WALL_MAP=on too)");
    else wall.mapMarks = true;
  }
  if (readChoice("WALL_GAME_CARD", ["off", "on"] as const, false) === "on") wall.gameCard = true;
  if (readChoice("WALL_CAST_TALK", ["off", "on"] as const, false) === "on") {
    if (!features.wall || !features.talk) notAllowed.push("WALL_CAST_TALK (on needs WALL_TOKEN set and TALK=on too)");
    else wall.castTalk = true;
  }
  if (readChoice("WALL_PAIR_WINDOW", ["off", "on"] as const, false) === "on") wall.pairWindow = true;
  if (wall.pairWindow === true && !features.wall) notAllowed.push("WALL_PAIR_WINDOW (on needs WALL_TOKEN set too)");
  if (readChoice("WALL_PINS", ["off", "on"] as const, false) === "on") wall.pins = true;
  if (wall.pins === true && !features.wall) notAllowed.push("WALL_PINS (on needs WALL_TOKEN set too)");
  const loginOriginCheck = readChoice("LOGIN_ORIGIN_CHECK", ["off", "on"] as const, false) === "on";
  const login: LoginSettings = { guard: readSwitch("LOGIN_GUARD"), sessions: readChoice("LOGIN_SESSIONS", ["off", "on"] as const, false) === "on", ...(loginOriginCheck ? { originCheck: true } : {}) };
  const projectorHost = read("PROJECTOR_HOST", features.projector && read("PROJECTOR_TVS", false).trim() === "");
  if (projectorHost !== "" && !privateIPv4(projectorHost)) notAllowed.push("PROJECTOR_HOST (the projector's own address on your home network, like 192.168.1.23: an IPv4 address in 10.x, 172.16.x to 172.31.x or 192.168.x)");
  const projector: ProjectorSettings = { host: projectorHost, power: readChoice("PROJECTOR_POWER", projectorPowers, false) };
  const morningAtText = read("MORNING_AT", features.morning);
  const morningAt = morningAtText === "" ? null : readMorningAt(morningAtText);
  if (morningAtText !== "" && morningAt === null) notAllowed.push("MORNING_AT (when Jarvis first says morning, from 04:00 to 11:00, like 06:45; the wall starts brightening 15 minutes before)");
  const morningDaysText = read("MORNING_DAYS", false);
  const morningDays = morningDaysText === "" ? ["mon", "tue", "wed", "thu", "fri"] : readDays(morningDaysText);
  if (morningDays === null) notAllowed.push("MORNING_DAYS (days from mon, tue, wed, thu, fri, sat and sun, with commas between, like mon,tue,wed,thu,fri)");
  const morning: MorningSettings = { at: morningAt ?? 6 * 60 + 45, days: morningDays ?? [] };
  const adguardOn = readChoice("NETWORK_ADGUARD", ["off", "on"] as const, false) === "on";
  const adguardText = adguardOn ? read("ADGUARD_URL", false) : "";
  const adguardUrl = adguardText === "" ? defaultAdguardUrl : readAdguardUrl(adguardText);
  if (adguardUrl === null) notAllowed.push("ADGUARD_URL (AdGuard Home's own address, http or https, with no user, password, ?, # or spaces, like http://adguard:3000)");
  const adguardUser = read("ADGUARD_USER", adguardOn);
  if (adguardUser !== "" && !validAdguardUser(adguardUser)) notAllowed.push("ADGUARD_USER (the hub's own AdGuard user name: up to 100 printable characters with no spaces or colons)");
  const adguardPassword = read("ADGUARD_PASSWORD", adguardOn);
  if (adguardPassword !== "" && !validAdguardPassword(adguardPassword)) notAllowed.push("ADGUARD_PASSWORD (up to 200 characters with no control characters)");
  const tailscaleOn = readChoice("NETWORK_TAILSCALE", ["off", "on"] as const, false) === "on";
  const tailscaleClientId = read("TAILSCALE_CLIENT_ID", tailscaleOn);
  if (tailscaleClientId !== "" && !validTailscaleCredential(tailscaleClientId)) notAllowed.push("TAILSCALE_CLIENT_ID (the trust credential's client ID: up to 200 printable characters with no spaces)");
  const tailscaleClientSecret = read("TAILSCALE_CLIENT_SECRET", tailscaleOn);
  if (tailscaleClientSecret !== "" && !validTailscaleCredential(tailscaleClientSecret)) notAllowed.push("TAILSCALE_CLIENT_SECRET (the trust credential's secret: up to 200 printable characters with no spaces)");
  const network: NetworkSettings = { adguard: adguardOn, adguardUrl: adguardUrl ?? defaultAdguardUrl, adguardUser, adguardPassword, tailscale: tailscaleOn, tailscaleClientId, tailscaleClientSecret };
  const hubHostname = readHubHostname(env.HUB_HOSTNAME);
  if (hubHostname === "bad") notAllowed.push("HUB_HOSTNAME (your server's short hostname as `hostname -s` prints it, the short name before any dot: 1 to 63 of a to z, 0 to 9 and -, not starting or ending with -)");
  const tvList = readTvs(read("PROJECTOR_TVS", false), privateIPv4);
  if (tvList === null) notAllowed.push("PROJECTOR_TVS (up to 4 TVs as name@address separated by commas, like bedroom@192.168.1.31, or lg:bedroom@192.168.1.31 for an LG TV: a name of 1 to 4 words of a to z and 0 to 9, up to 24 characters, not projector, not starting with the and not ending in tv, then each TV's own private IPv4 address, each name and address once)");
  else if (tvList.length > 0 && !features.projector) notAllowed.push("PROJECTOR_TVS (needs PROJECTOR=on too)");
  else if (tvList.some((tv) => tv.host === projectorHost)) notAllowed.push("PROJECTOR_TVS (a TV can't have the projector's own address, PROJECTOR_HOST)");
  const openHubOn = readChoice("PROJECTOR_OPEN_HUB", ["off", "on"] as const, false) === "on";
  if (openHubOn && !features.projector) notAllowed.push("PROJECTOR_OPEN_HUB (on needs PROJECTOR=on too)");
  const screensRead = readScreens(read("SCREEN_PROFILES", false), features.projector, tvList ?? [], wallUrl(hubHostname === null || hubHostname === "bad" ? undefined : hubHostname));
  notAllowed.push(...screensRead.notAllowed);
  const screens = screensRead.settings;
  const projectorTvs: TvSettings | null = features.projector && tvList !== null && (tvList.length > 0 || openHubOn) ? { list: tvList, open: openHubOn ? { url: wallUrl(hubHostname === null || hubHostname === "bad" ? undefined : hubHostname), ...(screens === null ? {} : { screens: screens.list.map((one) => one.id) }) } : null } : null;
  const whoHome = readWhoHome(env, adguardOn || tailscaleOn);
  missing.push(...whoHome.missing);
  notAllowed.push(...whoHome.notAllowed);
  const mediaSwitch = (name: string) => readChoice(name, ["off", "on"] as const, false) === "on";
  const mediaUrl = (on: boolean, name: string, fallback: string, what: string): string => {
    const text = on ? read(name, false) : "";
    if (text === "") return fallback;
    const url = readMediaUrl(text);
    if (url === null) notAllowed.push(`${name} (${what}'s own address, http or https, with no user, password, ?, # or spaces, like ${fallback})`);
    return url ?? fallback;
  };
  const mediaKey = (on: boolean, name: string, what: string): string => {
    const key = on ? read(name, true) : "";
    if (key !== "" && !validMediaKey(key)) notAllowed.push(`${name} (${what}'s API key: 8 to 200 printable characters with no spaces)`);
    return key;
  };
  const sonarrOn = mediaSwitch("MEDIA_SONARR");
  const radarrOn = mediaSwitch("MEDIA_RADARR");
  const seerrOn = mediaSwitch("MEDIA_SEERR");
  const requestsOn = mediaSwitch("MEDIA_REQUESTS");
  if (requestsOn && !seerrOn) notAllowed.push("MEDIA_REQUESTS (on only with MEDIA_SEERR=on too)");
  const posterSmall = readChoice("MEDIA_POSTER_SIZE", ["off", "small"] as const, false) === "small";
  const media: MediaSettings = {
    jellyfin: mediaSwitch("MEDIA_JELLYFIN"),
    jellyfinUrl,
    sonarr: sonarrOn,
    sonarrUrl: mediaUrl(sonarrOn, "SONARR_URL", defaultSonarrUrl, "Sonarr"),
    sonarrKey: mediaKey(sonarrOn, "SONARR_API_KEY", "Sonarr"),
    radarr: radarrOn,
    radarrUrl: mediaUrl(radarrOn, "RADARR_URL", defaultRadarrUrl, "Radarr"),
    radarrKey: mediaKey(radarrOn, "RADARR_API_KEY", "Radarr"),
    qbit: mediaSwitch("MEDIA_QBIT"),
    qbitUrl,
    seerr: seerrOn,
    seerrUrl: mediaUrl(seerrOn, "SEERR_URL", defaultSeerrUrl, "Seerr"),
    seerrKey: mediaKey(seerrOn, "SEERR_API_KEY", "Seerr"),
    requests: requestsOn && seerrOn,
    ...(posterSmall ? { posterSize: "small" as const } : {}),
  };
  const beszelOn = readChoice("SERVER_BESZEL", ["off", "on"] as const, false) === "on";
  const beszelText = beszelOn ? read("BESZEL_URL", false) : "";
  const beszelUrl = beszelText === "" ? defaultBeszelUrl : readBeszelUrl(beszelText);
  if (beszelUrl === null) notAllowed.push("BESZEL_URL (Beszel's own address, http or https, with no user, password, ?, # or spaces, like http://beszel:8090)");
  const beszelUser = beszelOn ? read("BESZEL_USER", true) : "";
  if (beszelUser !== "" && !validBeszelUser(beszelUser)) notAllowed.push("BESZEL_USER (the email of the hub's read-only Beszel user: 3 to 200 printable characters with one @ and no spaces)");
  const beszelPassword = beszelOn ? read("BESZEL_PASSWORD", true) : "";
  if (beszelPassword !== "" && !validBeszelPassword(beszelPassword)) notAllowed.push("BESZEL_PASSWORD (up to 200 characters with no control characters)");
  const beszelSystem = beszelOn ? read("BESZEL_SYSTEM", false) : "";
  if (beszelSystem !== "" && !validBeszelSystem(beszelSystem)) notAllowed.push("BESZEL_SYSTEM (the system's name in Beszel: up to 80 characters with no control characters)");
  const beszel: BeszelSettings = { on: beszelOn, url: beszelUrl ?? defaultBeszelUrl, user: beszelUser, password: beszelPassword, system: beszelSystem };
  const kumaOn = readChoice("HEALTH_KUMA", ["off", "on"] as const, false) === "on";
  const kumaText = kumaOn ? read("KUMA_URL", false) : "";
  const kumaUrl = kumaText === "" ? defaultKumaUrl : readKumaUrl(kumaText);
  if (kumaUrl === null) notAllowed.push("KUMA_URL (Uptime Kuma's own address, http or https, with no user, password, ?, # or spaces, like http://kuma:3001)");
  const slugText = kumaOn ? read("KUMA_STATUS_PAGE", true) : "";
  const kumaPage = slugText === "" ? "" : kumaSlug(slugText);
  if (kumaPage === null) notAllowed.push("KUMA_STATUS_PAGE (the slug of Kuma's status page, the part after /status/ in its address: up to 64 letters and digits, with single dashes between, like home)");
  const kuma: KumaSettings = { on: kumaOn, url: kumaUrl ?? defaultKumaUrl, slug: kumaPage ?? "" };
  const updates = { on: readChoice("SECURITY_UPDATES", ["off", "on"] as const, false) === "on" };
  const drill = { on: readChoice("BACKUP_DRILL", ["off", "on"] as const, false) === "on" };
  const forecastOn = forecastNeeds.some((name) => there(env, name));
  const forecastSource = forecastOn ? readChoice("FORECAST_SOURCE", forecastSourceChoices, false) : "openmeteo";
  const latitudeText = forecastOn ? read("FORECAST_LATITUDE", true) : "";
  const latitude = latitudeText === "" ? 0 : readCoordinate(latitudeText, 90);
  if (latitude === null) notAllowed.push("FORECAST_LATITUDE (a latitude in decimal degrees from -90 to 90, like 10.00)");
  const longitudeText = forecastOn ? read("FORECAST_LONGITUDE", true) : "";
  const longitude = longitudeText === "" ? 0 : readCoordinate(longitudeText, 180);
  if (longitude === null) notAllowed.push("FORECAST_LONGITUDE (a longitude in decimal degrees from -180 to 180, like 20.00)");
  const metofficeKey = forecastOn && sourcesOf(forecastSource).includes("metoffice") ? read("METOFFICE_API_KEY", true) : "";
  if (metofficeKey !== "" && !validMetofficeKey(metofficeKey)) notAllowed.push("METOFFICE_API_KEY (the Met Office DataHub key: 10 to 400 printable characters with no spaces)");
  const forecast: ForecastSettings = { on: forecastOn, source: forecastSource, latitude: latitude ?? 0, longitude: longitude ?? 0, metofficeKey };
  if (features.wall && forecastOn) wall.sky = { latitude: forecast.latitude, longitude: forecast.longitude };
  const planesRead = readPlanes(env, forecastOn ? { latitude: latitude ?? 0, longitude: longitude ?? 0 } : null);
  missing.push(...planesRead.missing);
  notAllowed.push(...planesRead.notAllowed);
  const binsRead = readBins(env);
  missing.push(...binsRead.missing);
  notAllowed.push(...binsRead.notAllowed);
  const rttRead = readRtt(env);
  missing.push(...rttRead.missing);
  notAllowed.push(...rttRead.notAllowed);
  const watchTrainsOn = readChoice("WATCHERS_TRAINS", ["off", "on"] as const, false) === "on";
  if (watchTrainsOn && (!features.watchers || env.TRAIN_EXPLORER !== "on")) notAllowed.push("WATCHERS_TRAINS (on needs NTFY_TOPIC set and TRAIN_EXPLORER=on too)");
  const shareRead = readTrainShare(env, env.TRAIN_EXPLORER === "on");
  notAllowed.push(...shareRead.notAllowed);
  const railRead = readRail(env, rttRead.settings);
  missing.push(...railRead.missing);
  notAllowed.push(...railRead.notAllowed);
  const reachRead = readReach(env, rttRead.settings);
  missing.push(...reachRead.missing);
  notAllowed.push(...reachRead.notAllowed);
  if (reachRead.settings !== null && timetableRead.settings !== null) timetableRead.settings.network = true;
  const leavePlanRead = readLeavePlan(env, { leave: leave.settings, journeys: rttRead.settings?.journeys === true, timetable: timetableRead.settings });
  missing.push(...leavePlanRead.missing);
  notOnOrOff.push(...leavePlanRead.notOnOrOff);
  notAllowed.push(...leavePlanRead.notAllowed);
  if (leavePlanRead.settings !== null && timetableRead.settings !== null) timetableRead.settings.places = leavePlanRead.settings.places.map((place) => place.stop);
  const disruptionsRead = readDisruptions(env, { trains: features.trains });
  missing.push(...disruptionsRead.missing);
  notAllowed.push(...disruptionsRead.notAllowed);
  const linesRead = readTrainLines(env, rttRead.settings);
  missing.push(...linesRead.missing);
  notAllowed.push(...linesRead.notAllowed);
  if (wall.sky !== undefined) wall.cityWindow = true;
  if (features.wall) {
    const stops = readStops(read("SHOW_MUM_STOPS", false));
    if (stops === null) notAllowed.push(`SHOW_MUM_STOPS (the tour's stops in order, with commas between: ${tourStops.join(", ")})`);
    wall.showMum = { stops: stops ?? [...defaultStops] };
  }
  const githubOn = readChoice("GITHUB", ["off", "on"] as const, false) === "on";
  const pageToken = githubOn ? read("GITHUB_TOKEN", true) : "";
  if (pageToken !== "" && !validGithubToken(pageToken)) notAllowed.push("GITHUB_TOKEN (a fine-grained, read-only GitHub token, starting github_pat_)");
  const github: GithubSettings = { on: githubOn, token: pageToken };
  const timingsOn = readChoice("TIMINGS", ["off", "on"] as const, false) === "on";
  const quietLogsOn = readChoice("API_QUIET_LOGS", ["off", "on"] as const, false) === "on";
  const gadgetsTalkOn = readChoice("GADGETS_TALK_BUTTON", ["off", "on"] as const, false) === "on";
  const trustedProxy = read("TRUSTED_PROXY", false);
  if (trustedProxy !== "" && (!proxyNamePattern.test(trustedProxy) || notProxyNames.includes(trustedProxy))) notAllowed.push("TRUSTED_PROXY (the proxy's name on Docker's network, which is caddy, or left empty)");
  const nfcOn = readChoice("NFC", ["off", "on"] as const, false) === "on";
  const goodnightOn = readChoice("GOODNIGHT", ["off", "on"] as const, false) === "on";
  const devicesOn = readChoice("DEVICES", ["off", "on"] as const, false) === "on";
  const devices: DevicesSettings = { on: devicesOn, ping: readChoice("DEVICES_PING", ["off", "on"] as const, false) === "on" };
  const explorer: ExplorerSettings = { on: readChoice("EXPLORER", ["off", "on"] as const, false) === "on" };
  if (explorer.on && !devicesOn) notAllowed.push("EXPLORER (on needs DEVICES=on too)");
  const xboxOn = readChoice("XBOX", ["off", "on"] as const, false) === "on";
  const xboxKey = xboxOn ? read("XBOX_API_KEY", true) : "";
  if (xboxKey !== "" && !validXboxKey(xboxKey)) notAllowed.push("XBOX_API_KEY (the OpenXBL key from xbl.io: 16 to 200 printable characters with no spaces)");
  const xboxBase = xboxOn ? readChoice("XBOX_API_BASE", xboxBases, false) : defaultXboxBase;
  const steamOn = readChoice("STEAM", ["off", "on"] as const, false) === "on";
  const playTimeOn = steamOn || xboxOn;
  if (playTimeOn && !wall.privatePages.includes("playtime")) wall.privatePages.push("playtime");
  const commuteOn = features.trainAlerts;
  if (commuteOn && !wall.privatePages.includes("commute")) wall.privatePages.push("commute");
  const wrappedOn = readChoice("WRAPPED", ["off", "on"] as const, false) === "on";
  if (wrappedOn && !wall.privatePages.includes("wrapped")) wall.privatePages.push("wrapped");
  const achievementsOn = readChoice("ACHIEVEMENTS", ["off", "on"] as const, false) === "on";
  const gamesFriendsOn = readChoice("GAMES_FRIENDS", ["off", "on"] as const, false) === "on";
  const recapOn = readChoice("RECAP", ["off", "on"] as const, false) === "on";
  const recapSunday = readChoice("RECAP_SUNDAY", ["off", "on"] as const, false) === "on";
  if (recapSunday && !recapOn) notAllowed.push("RECAP_SUNDAY (on needs RECAP=on too)");
  const projectRepos = readProjects(read("PROJECTS", false));
  if (projectRepos === null) notAllowed.push("PROJECTS (empty for every repo the token can read, or up to 12 GitHub repos as owner/repo, each once, with commas and no spaces between, like alpha/one,beta/two)");
  const projectsToken = read("PROJECTS_GITHUB_TOKEN", (projectRepos ?? []).length > 0);
  if (projectsToken !== "" && !validToken(projectsToken)) notAllowed.push("PROJECTS_GITHUB_TOKEN (a fine-grained, read-only GitHub token for the project repos, starting github_pat_)");
  const projects: ProjectsSettings = { repos: projectsToken === "" ? [] : (projectRepos ?? []), token: projectsToken };
  const projectsBrainOn = readChoice("PROJECTS_BRAIN", ["off", "on"] as const, false) === "on" && projectsOn(projects);
  const roadmapOn = readChoice("ROADMAP", ["off", "on"] as const, false) === "on";
  if (!wall.privatePages.includes("roadmap")) wall.privatePages.push("roadmap");
  const googleCalendar = readChoice("GOOGLE_CALENDAR", ["off", "on"] as const, false) === "on";
  const gmailOn = readChoice("GMAIL", ["off", "on"] as const, false) === "on";
  const youtubeSubsOn = readChoice("LIBRARY_YOUTUBE_SUBS", ["off", "on"] as const, false) === "on";
  const googleOn = googleCalendar || gmailOn || youtubeSubsOn;
  if (gmailOn && !wall.privatePages.includes("mail")) wall.privatePages.push("mail");
  const deliveriesRead = readDeliveries(env, gmailOn);
  notAllowed.push(...deliveriesRead.notAllowed);
  const emailReaderRead = readEmailReader(env, gmailOn);
  notAllowed.push(...emailReaderRead.notAllowed);
  const googleClientId = googleOn ? read("GOOGLE_CLIENT_ID", true) : "";
  if (googleClientId !== "" && !validGoogleClientId(googleClientId)) notAllowed.push("GOOGLE_CLIENT_ID (the Desktop app client's ID from your Google Cloud project, ending .apps.googleusercontent.com)");
  const googleClientSecret = googleOn ? read("GOOGLE_CLIENT_SECRET", true) : "";
  if (googleClientSecret !== "" && !validGoogleClientSecret(googleClientSecret)) notAllowed.push("GOOGLE_CLIENT_SECRET (the Desktop app client's secret: 10 to 100 letters, digits, dashes or underscores, usually starting GOCSPX-)");
  const batchOn = readChoice("NOTIFY_BATCH", ["off", "on"] as const, false) === "on";
  const batchText = batchOn ? read("NOTIFY_BATCH_MINUTES", false) : "";
  const batchMinutes = readBatchMinutes(batchText);
  if (batchMinutes === null) notAllowed.push(`NOTIFY_BATCH_MINUTES (how many minutes the phone alerts that aren't urgent are held for before they're sent together, a whole number from ${leastBatchMinutes} to ${mostBatchMinutes}, like 30)`);
  if (nightlyOn && !features.chores) notAllowed.push("NIGHTLY_TESTS (on needs CHORES=on too)");
  const nightlyText = nightlyOn ? read("NIGHTLY_TESTS_AT", false) : "";
  const nightlyAt = nightlyText === "" ? defaultNightlyAt : readNightlyAt(nightlyText);
  if (nightlyAt === null) notAllowed.push("NIGHTLY_TESTS_AT (the London time the tests run each night, a 24-hour time like 04:00)");
  const explainOn = readChoice("EXPLAIN", ["off", "on"] as const, false) === "on";
  if (explainOn && !features.chores) notAllowed.push("EXPLAIN (on needs CHORES=on too, since the runner gathers the facts and asks claude -p)");
  const teachOn = readChoice("TEACH", ["off", "on"] as const, false) === "on";
  const teachRepo = teachOn ? read("TEACH_REPO", true) : "";
  if (teachRepo !== "" && !catchUp.repos.includes(teachRepo)) notAllowed.push("TEACH_REPO (the Home Hub repo as owner/repo, written exactly as it is in CATCH_UP_REPOS)");
  const patternsOn = readChoice("PATTERNS", ["off", "on"] as const, false) === "on";
  const memoryWatchOn = readChoice("MEMORY_WATCH", ["off", "on"] as const, false) === "on";
  const missionOn = readChoice("MISSION", ["off", "on"] as const, false) === "on";
  if (missionOn && !wall.privatePages.includes("mission")) wall.privatePages.push("mission");
  if (memoryWatchOn && !beszelOn) notAllowed.push("MEMORY_WATCH (on needs SERVER_BESZEL=on too)");
  const updateWatchOn = readChoice("UPDATE_WATCH", ["off", "on"] as const, false) === "on";
  if (updateWatchOn && !features.chores) notAllowed.push("UPDATE_WATCH (on needs CHORES=on too)");
  const guestWifiOn = readChoice("GUEST_WIFI", ["off", "on"] as const, false) === "on";
  const wifiSsid = guestWifiOn ? read("WIFI_SSID", true) : "";
  if (wifiSsid !== "" && !validSsid(wifiSsid)) notAllowed.push("WIFI_SSID (the main network's name as phones see it: 1 to 32 bytes, no control characters or spaces at either end)");
  const wifiPassword = guestWifiOn ? read("WIFI_PASSWORD", true) : "";
  if (wifiPassword !== "" && !validWifiPassword(wifiPassword)) notAllowed.push("WIFI_PASSWORD (the main network's WPA password: 8 to 63 printable characters)");
  if (guestWifiOn && !features.wall) notAllowed.push("GUEST_WIFI (on needs WALL_TOKEN set too, since the code shows on the wall)");
  const deckOn = readChoice("DECK", ["off", "on"] as const, false) === "on";
  const deckKeys = readDeckKeys(deckOn ? read("DECK_KEYS", false) : "");
  if (deckKeys === null) notAllowed.push("DECK_KEYS (how many keys the deck has, like a real Stream Deck: 6, 8, 15 or 32)");
  const wledOn = readChoice("WLED", ["off", "on"] as const, false) === "on";
  const wledText = wledOn ? read("WLED_URL", true) : "";
  const wledUrl = wledText === "" ? "" : readWledUrl(wledText);
  if (wledUrl === null) notAllowed.push("WLED_URL (the WLED controller's own address on your home network, http with an IPv4 address in 10.x, 172.16.x to 172.31.x or 192.168.x and an optional port, like http://192.168.1.40)");
  const jarvisLight = readJarvisLight(readChoice("JARVIS_LIGHT", ["off", "on"] as const, false) === "on", { strip: wledOn, lamp: env.PICO_GADGETS === "on" });
  notAllowed.push(...jarvisLight.notAllowed);
  const roomRead = readRoom(env, { lightsOn: readChoice("LIGHTS", ["off", "on"] as const, false) === "on", wledUrl: wledOn ? wledUrl : null, wakeOn: readChoice("WAKE_LIGHT", ["off", "on"] as const, false) === "on" }, privateIPv4);
  notAllowed.push(...roomRead.notAllowed);
  const doorRead = readDoor(env, readChoice("DOOR", ["off", "on"] as const, false) === "on", privateIPv4);
  if (readChoice("DOOR", ["off", "on"] as const, false) === "on" && !login.sessions) notAllowed.push("DOOR (on needs LOGIN_SESSIONS=on too)");
  missing.push(...doorRead.missing);
  notAllowed.push(...doorRead.notAllowed);
  const sensorsOn = readChoice("SENSORS", ["off", "on"] as const, false) === "on";
  if (sensorsOn && !login.sessions) notAllowed.push("SENSORS (on needs LOGIN_SESSIONS=on too)");
  if (sensorsOn && !wall.privatePages.includes("sensors")) wall.privatePages.push("sensors");
  const sensorRules = readSensorRules(env, { sensors: sensorsOn, wall: features.wall, lights: roomRead.settings !== null && roomRead.settings.lights !== null, place: forecastOn, topic: ntfyTopic !== "" });
  notAllowed.push(...sensorRules.notAllowed);
  const dogLogOn = readChoice("DOG_LOG", ["off", "on"] as const, false) === "on";
  const picoGadgetsOn = readChoice("PICO_GADGETS", ["off", "on"] as const, false) === "on";
  if (picoGadgetsOn && !login.sessions) notAllowed.push("PICO_GADGETS (on needs LOGIN_SESSIONS=on too)");
  if (readChoice("OLD_PHONES", ["off", "on"] as const, false) === "on") login.oldPhones = true;
  if (login.oldPhones === true && !picoGadgetsOn) notAllowed.push("OLD_PHONES (on needs PICO_GADGETS=on too)");
  const driveModeOn = readChoice("DRIVE_MODE", ["off", "on"] as const, false) === "on";
  const jarvisDrivesOn = readChoice("JARVIS_DRIVES", ["off", "on"] as const, false) === "on";
  if (jarvisDrivesOn && (!driveModeOn || !login.sessions || jarvisToken === "")) notAllowed.push("JARVIS_DRIVES (on needs DRIVE_MODE=on, LOGIN_SESSIONS=on and Jarvis's own token, JARVIS_API_TOKEN, too)");
  const privacyOn = readChoice("PRIVACY", ["off", "on"] as const, false) === "on";
  const privacyForget = readChoice("PRIVACY_FORGET", ["off", "on"] as const, false) === "on";
  if (privacyForget && !privacyOn) notAllowed.push("PRIVACY_FORGET (on needs PRIVACY=on too)");
  const deckbuilderOn = readChoice("DECKBUILDER", ["off", "on"] as const, false) === "on";
  const deckbuilderToken = deckbuilderOn ? read("DECKBUILDER_TOKEN", true) : "";
  if (deckbuilderToken !== "" && !/^[\x21-\x7E]{32,200}$/.test(deckbuilderToken)) notAllowed.push("DECKBUILDER_TOKEN (32 to 200 printable characters with no spaces, like what openssl rand -hex 24 prints)");
  else if (deckbuilderToken !== "" && (deckbuilderToken === apiToken || deckbuilderToken === wallToken)) notAllowed.push("DECKBUILDER_TOKEN (a different token from API_TOKEN and WALL_TOKEN, since it only lets the game send its runs)");
  const houseSoundsOn = readChoice("HOUSE_SOUNDS", ["off", "on"] as const, false) === "on";
  const partsDealsOn = readChoice("PARTS_DEALS", ["off", "on"] as const, false) === "on";
  if (partsDealsOn && !features.deals) notAllowed.push("PARTS_DEALS (on needs DEALS=on too)");
  const partyOn = readChoice("PARTY", ["off", "on"] as const, false) === "on";
  const partyLightsOn = readChoice("PARTY_LIGHTS", ["off", "on"] as const, false) === "on";
  if (partyLightsOn && (!partyOn || !wledOn)) notAllowed.push("PARTY_LIGHTS (on needs PARTY=on and WLED=on too)");
  const canvasOn = readChoice("CANVAS", ["off", "on"] as const, false) === "on";
  if (readChoice("MCP_CANVAS", ["off", "on"] as const, false) === "on" && !canvasOn) notAllowed.push("MCP_CANVAS (on needs CANVAS=on too)");
  const canvasPicturesOn = readChoice("CANVAS_PICTURES", ["off", "on"] as const, false) === "on";
  if (canvasPicturesOn && !canvasOn) notAllowed.push("CANVAS_PICTURES (on needs CANVAS=on too)");
  const canvasPagesOn = readChoice("CANVAS_PAGES", ["off", "on"] as const, false) === "on";
  if (canvasPagesOn && (!canvasOn || !features.wall)) notAllowed.push("CANVAS_PAGES (on needs CANVAS=on and WALL_TOKEN set too)");
  const canvasJarvisPagesOn = readChoice("CANVAS_JARVIS_PAGES", ["off", "on"] as const, false) === "on";
  if (canvasJarvisPagesOn && (!canvasPagesOn || jarvisToken === "")) notAllowed.push("CANVAS_JARVIS_PAGES (on needs CANVAS_PAGES=on and Jarvis's own token, JARVIS_API_TOKEN, too)");
  const sharedOn = readChoice("SHARED", ["off", "on"] as const, false) === "on";
  const listsOn = readChoice("LISTS", ["off", "on"] as const, false) === "on";
  const circuitsPhotoCheckOn = readChoice("CIRCUITS_PHOTO_CHECK", ["off", "on"] as const, false) === "on";
  if (circuitsPhotoCheckOn && (jarvisToken === "" || !login.sessions)) notAllowed.push("CIRCUITS_PHOTO_CHECK (on needs LOGIN_SESSIONS=on and Jarvis's own token, JARVIS_API_TOKEN, too)");
  const benchCameraOn = readChoice("BENCH_CAMERA", ["off", "on"] as const, false) === "on";
  const pcPhotoCheckOn = readChoice("PC_PHOTO_CHECK", ["off", "on"] as const, false) === "on";
  if (pcPhotoCheckOn && (jarvisToken === "" || !login.sessions)) notAllowed.push("PC_PHOTO_CHECK (on needs LOGIN_SESSIONS=on and Jarvis's own token, JARVIS_API_TOKEN, too)");
  const talkPhotoOn = readChoice("TALK_PHOTO", ["off", "on"] as const, false) === "on";
  if (talkPhotoOn && (!features.talk || jarvisToken === "" || !login.sessions)) notAllowed.push("TALK_PHOTO (on needs TALK=on, LOGIN_SESSIONS=on and Jarvis's own token, JARVIS_API_TOKEN, too)");
  const modelsOn = readChoice("MODELS", ["off", "on"] as const, false) === "on";
  const thingiverseToken = read("THINGIVERSE_TOKEN", false);
  if (thingiverseToken !== "" && !/^[A-Za-z0-9._-]{16,200}$/.test(thingiverseToken)) notAllowed.push("THINGIVERSE_TOKEN (the app token from Thingiverse's developer page: 16 to 200 letters, digits, dots, dashes or underscores)");
  if (modelsOn && !wall.privatePages.includes("models")) wall.privatePages.push("models");
  if (!wall.privatePages.includes("model")) wall.privatePages.push("model");
  const modelDesignOn = readChoice("MODEL_DESIGN", ["off", "on"] as const, false) === "on";
  const designsText = read("MODEL_DESIGNS_A_DAY", false);
  const designsADay = /^[1-9]\d{0,2}$/.test(designsText) && Number(designsText) <= mostDesignsADay ? Number(designsText) : null;
  if (designsText !== "" && designsADay === null) notAllowed.push(`MODEL_DESIGNS_A_DAY (how many designs a day may be asked of Claude, a whole number from 1 to ${mostDesignsADay}, like ${defaultDesignsADay})`);
  const forgeIdeasOn = readChoice("FORGE_IDEAS", ["off", "on"] as const, false) === "on";
  if (forgeIdeasOn && (jarvisToken === "" || !login.sessions)) notAllowed.push("FORGE_IDEAS (on needs LOGIN_SESSIONS=on and Jarvis's own token, JARVIS_API_TOKEN, too)");
  const forgePhotoOn = readChoice("FORGE_PHOTO", ["off", "on"] as const, false) === "on";
  if (forgePhotoOn && !forgeIdeasOn) notAllowed.push("FORGE_PHOTO (on needs FORGE_IDEAS=on too)");
  const ideasText = read("FORGE_IDEAS_A_DAY", false);
  const ideasADay = /^[1-9]\d{0,2}$/.test(ideasText) && Number(ideasText) <= mostIdeasADay ? Number(ideasText) : null;
  if (ideasText !== "" && ideasADay === null) notAllowed.push(`FORGE_IDEAS_A_DAY (how many times a day the Design studio may ask Claude, a whole number from 1 to ${mostIdeasADay}, like ${defaultIdeasADay})`);
  const filmsOn = readChoice("EXPLAINER_FILMS", ["off", "on"] as const, false) === "on";
  if (filmsOn && (jarvisToken === "" || !login.sessions)) notAllowed.push("EXPLAINER_FILMS (on needs LOGIN_SESSIONS=on and Jarvis's own token, JARVIS_API_TOKEN, too)");
  const filmsText = read("EXPLAINER_FILMS_A_DAY", false);
  const filmsADay = /^[1-9]\d?$/.test(filmsText) && Number(filmsText) <= mostFilmsADay ? Number(filmsText) : null;
  if (filmsText !== "" && filmsADay === null) notAllowed.push(`EXPLAINER_FILMS_A_DAY (how many films a day Jarvis may make, a whole number from 1 to ${mostFilmsADay}, like ${defaultFilmsADay})`);
  const filmUsdText = read("EXPLAINER_FILM_USD", false);
  const filmUsd = /^\d{1,2}(\.\d{1,2})?$/.test(filmUsdText) && Number(filmUsdText) >= leastFilmUsd && Number(filmUsdText) <= mostFilmUsd ? Number(filmUsdText) : null;
  if (filmUsdText !== "" && filmUsd === null) notAllowed.push(`EXPLAINER_FILM_USD (the most one film may cost on Jarvis's Claude key, in dollars, from ${leastFilmUsd} to ${mostFilmUsd} with at most two decimals, like ${defaultFilmUsd})`);
  const settingsFlipOn = readChoice("SETTINGS_FLIP", ["off", "on"] as const, false) === "on";
  if (sharedOn && !wall.privatePages.includes("shared")) wall.privatePages.push("shared");
  const printerRead = readChoice("PRINTER", ["off", "on"] as const, false) === "on" ? readPrinterSettings(env) : null;
  if (printerRead !== null) notAllowed.push(...printerRead.notAllowed);
  if (printerRead !== null && !login.sessions) notAllowed.push("PRINTER (on needs LOGIN_SESSIONS=on too)");
  if (printerRead !== null && !wall.privatePages.includes("printer")) wall.privatePages.push("printer");
  if (printerRead !== null && !wall.privatePages.includes("timelapse")) wall.privatePages.push("timelapse");
  const printWatchRead = readPrintWatch(env, { on: readChoice("PRINT_WATCH", ["off", "on"] as const, false) === "on", printer: printerRead !== null, jarvisToken: jarvisToken !== "" });
  notAllowed.push(...printWatchRead.notAllowed);
  const plugRead = readChoice("PRINTER_PLUG", ["off", "on"] as const, false) === "on" ? readPlugSettings(env) : null;
  if (plugRead !== null && printerRead === null) notAllowed.push(plugForms.PRINTER_PLUG);
  if (plugRead !== null) notAllowed.push(...plugRead.notAllowed);
  const filamentRead = readFilamentSettings(env);
  notAllowed.push(...filamentRead.notAllowed);
  const remindersLaterOn = readChoice("REMINDERS_LATER", ["off", "on"] as const, false) === "on";
  if (remindersLaterOn && !features.reminders) notAllowed.push("REMINDERS_LATER (on needs NTFY_TOPIC set too, for reminders)");
  const watchersActOn = readChoice("WATCHERS_ACT", ["off", "on"] as const, false) === "on";
  if (watchersActOn && !remindersLaterOn) notAllowed.push("WATCHERS_ACT (on needs REMINDERS_LATER=on too)");
  const steamKey = steamOn ? read("STEAM_API_KEY", true) : "";
  if (steamKey !== "" && !validSteamKey(steamKey)) notAllowed.push("STEAM_API_KEY (the Steam Web API key from steamcommunity.com/dev/apikey: 32 letters and digits, 0 to 9 and A to F)");
  const steamId = steamOn ? read("STEAM_ID", true) : "";
  if (steamId !== "" && !validSteamId(steamId)) notAllowed.push("STEAM_ID (your 17-digit Steam ID, starting 7656119)");
  const lockdownOn = readChoice("LOCKDOWN", ["off", "on"] as const, false) === "on";
  const lockdownSuggest = readChoice("LOCKDOWN_SUGGEST", ["off", "on"] as const, false) === "on";
  if (lockdownSuggest && !lockdownOn) notAllowed.push("LOCKDOWN_SUGGEST (on needs LOCKDOWN=on too)");
  if (lockdownSuggest && ntfyTopic === "" && !missing.includes("NTFY_TOPIC")) missing.push("NTFY_TOPIC");
  const lockdownConfirm = readChoice("LOCKDOWN_CONFIRM", ["off", "on"] as const, false) === "on";
  if (lockdownConfirm && !lockdownOn) notAllowed.push("LOCKDOWN_CONFIRM (on needs LOCKDOWN=on too)");
  const libraryOn = readChoice("LIBRARY", ["off", "on"] as const, false) === "on";
  const libraryUrlText = libraryOn ? read("LIBRARY_JELLYFIN_URL", false) : "";
  const libraryUrl = libraryUrlText === "" ? defaultLibraryUrl : readMediaUrl(libraryUrlText);
  if (libraryUrl === null) notAllowed.push("LIBRARY_JELLYFIN_URL (Jellyfin's own address, http or https, with no user, password, ?, # or spaces, like http://jellyfin:8096)");
  const libraryUser = libraryOn ? read("LIBRARY_JELLYFIN_USER", true) : "";
  if (libraryUser !== "" && !validJellyfinUser(libraryUser)) notAllowed.push("LIBRARY_JELLYFIN_USER (the hub's own Jellyfin user's id: 32 characters, 0 to 9 and a to f, as host/jellyfin-user.sh saves it)");
  const libraryToken = libraryOn ? read("LIBRARY_JELLYFIN_TOKEN", true) : "";
  if (libraryToken !== "" && !validJellyfinToken(libraryToken)) notAllowed.push("LIBRARY_JELLYFIN_TOKEN (the hub's own Jellyfin user's token: 16 to 64 letters and digits, as host/jellyfin-user.sh saves it)");
  const libraryGenres = readGenres(libraryOn ? read("LIBRARY_GENRES", false) : "");
  if (libraryGenres === null) notAllowed.push("LIBRARY_GENRES (up to 4 of Jellyfin's genre names for shelves of their own, each 2 to 30 letters, spaces, & or -, with commas between, like Fantasy,Anime)");
  const libraryPlay = readChoice("LIBRARY_PLAY", ["off", "on"] as const, false) === "on";
  const libraryPhone = readChoice("LIBRARY_PHONE", ["off", "on"] as const, false) === "on";
  const youtubeOn = readChoice("LIBRARY_YOUTUBE", ["off", "on"] as const, false) === "on";
  if (libraryPlay && !libraryOn) notAllowed.push("LIBRARY_PLAY (on needs LIBRARY=on too)");
  if (libraryPhone && !libraryOn) notAllowed.push("LIBRARY_PHONE (on needs LIBRARY=on too)");
  if (youtubeOn && !libraryOn) notAllowed.push("LIBRARY_YOUTUBE (on needs LIBRARY=on too)");
  if (youtubeSubsOn && !youtubeOn) notAllowed.push("LIBRARY_YOUTUBE_SUBS (on needs LIBRARY_YOUTUBE=on and LIBRARY=on too)");
  const youtubeKey = youtubeOn ? read("YOUTUBE_API_KEY", !youtubeSubsOn) : "";
  if (youtubeKey !== "" && !validYoutubeKey(youtubeKey)) notAllowed.push("YOUTUBE_API_KEY (the YouTube Data API key from your Google Cloud project: 39 characters starting AIza)");
  const youtubeChannelsText = youtubeOn ? read("LIBRARY_YOUTUBE_CHANNELS", !youtubeSubsOn) : "";
  const youtubeChannels = youtubeChannelsText === "" ? [] : readChannels(youtubeChannelsText);
  if (youtubeChannels === null) notAllowed.push("LIBRARY_YOUTUBE_CHANNELS (1 to 10 YouTube channel ids, each 24 characters starting UC, with commas between)");
  const footballOn = readChoice("FOOTBALL", ["off", "on"] as const, false) === "on";
  const footballKey = footballOn ? read("FOOTBALL_KEY", true) : "";
  if (footballKey !== "" && !validFootballKey(footballKey)) notAllowed.push("FOOTBALL_KEY (the API token football-data.org emailed you: 20 to 64 letters and digits)");
  const footballTeamText = footballOn ? read("FOOTBALL_TEAM", true) : "";
  const footballTeam = footballTeamText === "" ? null : readFootballTeam(footballTeamText);
  if (footballTeamText !== "" && footballTeam === null) notAllowed.push("FOOTBALL_TEAM (your team's number on football-data.org, digits only, like 1234)");
  const footballCompetition = footballOn ? readChoice("FOOTBALL_COMPETITION", footballCompetitions, false) : footballCompetitions[0];
  const motdText = footballOn ? read("FOOTBALL_MOTD", false) : "";
  const footballMotd = readMotd(motdText === "" ? defaultMotd : motdText);
  if (footballMotd === null) notAllowed.push("FOOTBALL_MOTD (when Match of the Day starts, London time: up to 7 days and times with commas between, like sat 22:30,sun 22:30)");
  const unlockText = footballOn ? read("FOOTBALL_UNLOCK_MINUTES", false) : "";
  const footballUnlock = unlockText === "" ? defaultUnlockMinutes : readUnlockMinutes(unlockText);
  if (footballUnlock === null) notAllowed.push(`FOOTBALL_UNLOCK_MINUTES (how many minutes after Match of the Day starts the scores and table unlock, a whole number from 0 to ${mostUnlockMinutes}, like 90)`);
  readChoice("TRIAL", ["off", "on"] as const, false);
  const adminReach = readAdminReach(env.ADMIN_REACH);
  const labOn = readChoice("LAB", ["off", "on"] as const, false) === "on";
  const labText = read("LAB_STANDIN", labOn);
  const labStandin = labText === "" ? "" : readLabStandin(labText);
  if (!labOn && labText !== "") notAllowed.push("LAB_STANDIN (only with LAB=on, on the lab and never on the real server)");
  else if (labStandin === null) notAllowed.push("LAB_STANDIN (the lab stand-in's own address and nothing else, like http://lab-standin.invalid:8080)");
  const location = readLocation(env, { apiToken, wallToken });
  missing.push(...location.missing);
  notAllowed.push(...location.notAllowed);
  if (deckbuilderToken !== "" && location.settings !== null && deckbuilderToken === location.settings.token) notAllowed.push("DECKBUILDER_TOKEN (a different token from LOCATION_TOKEN, since the game's token must never post where you are, nor the phone's location app send game runs)");
  const forecastHereOn = readChoice("FORECAST_HERE", ["off", "on"] as const, false) === "on";
  if (forecastHereOn && !forecastOn) notAllowed.push("FORECAST_HERE (on needs FORECAST_LATITUDE and FORECAST_LONGITUDE set too)");
  if (forecastHereOn && location.settings === null) notAllowed.push("FORECAST_HERE (on needs LOCATION=on too)");
  const dayMap = readDayMap(env, { location: location.settings !== null, wall: features.wall, spotify: features.spotify });
  notAllowed.push(...dayMap.notAllowed);
  if (dayMap.settings?.wall === true && !wall.privatePages.includes("daymap")) wall.privatePages.push("daymap");
  wall.privatePages = withForcedPrivate(wall.privatePages);
  if (dayMap.settings?.music === true) spotify.recent = true;
  const problems: string[] = [];

  if (missing.length > 0) problems.push(`Missing settings in api/.env: ${missing.join(", ")}`);
  if (notOnOrOff.length > 0) problems.push(`Settings in api/.env that must be on or off: ${notOnOrOff.join(", ")}`);
  if (notAllowed.length > 0) problems.push(`Settings in api/.env with a value that isn't allowed: ${notAllowed.join(", ")}`);
  if (problems.length > 0) throw new ConfigProblems(problems.join(". "), missing, notOnOrOff, notAllowed);

  return { apiToken, ...(adminReach === null ? {} : { adminReach }), ...(jarvisToken === "" ? {} : { jarvisToken }), qbitApiKey, jellyfinApiKey, ntfyTopic, healthcheckUrl, deals, trains, trainAlerts, catchUp, modes, phone, spotify, wall, login, projector, morning, network, media, beszel, kuma, updates, drill, ...(backupExpectedOn ? { backupExpected: { staleDays: backupStaleDays ?? defaultBackupStaleDays } } : {}), forecast, github, devices, explorer, projects, spend, ...(diaryOn ? { diary: { on: true as const } } : {}), ...(batchOn ? { notifyBatch: { on: true, minutes: batchMinutes ?? defaultBatchMinutes } } : {}), ...(nightlyOn ? { nightly: { on: true as const, at: nightlyAt ?? defaultNightlyAt } } : {}), ...(explainOn ? { explain: { on: true } } : {}), ...(timingsOn ? { timings: { on: true as const } } : {}), ...(quietLogsOn ? { quietLogs: { on: true as const } } : {}), ...(gadgetsTalkOn ? { gadgetsTalk: true as const } : {}), ...(trustedProxy === "" ? {} : { trustedProxy }), phrases: { on: true as const }, ...(teachOn ? { teach: { repo: teachRepo } } : {}), ...(patternsOn ? { patterns: { on: true as const } } : {}), ...(whoHome.settings === null ? {} : { whoHome: whoHome.settings }), ...(memoryWatchOn ? { memoryWatch: { on: true as const } } : {}), ...(missionOn ? { mission: { on: true as const } } : {}), ...(updateWatchOn ? { updateWatch: { on: true as const } } : {}), ...(guestWifiOn ? { guestWifi: { ssid: wifiSsid, password: wifiPassword } } : {}), ...(deckOn && deckKeys !== null ? { deck: { on: true, keys: deckKeys } } : {}), ...(nfcOn ? { nfc: { on: true } as const } : {}), connections: { on: true as const }, ...(goodnightOn ? { goodnight: { on: true } as const } : {}), diagnostics: { on: true as const }, ...(wledOn ? { wled: { url: wledUrl ?? "" } } : {}), ...(jarvisLight.settings === null ? {} : { jarvisLight: jarvisLight.settings }), ...(roomRead.settings === null ? {} : { room: roomRead.settings }), ...(doorRead.settings === null ? {} : { door: doorRead.settings }), ...(sensorsOn ? { sensors: { on: true as const, ...sensorRules.settings } } : {}), ...(dogLogOn ? { dogLog: { on: true as const } } : {}), ...(picoGadgetsOn ? { picoGadgets: { on: true as const } } : {}), ...(driveModeOn ? { driveMode: { on: true as const } } : {}), ...(jarvisDrivesOn ? { jarvisDrives: { on: true as const } } : {}), ...(deckbuilderOn ? { deckbuilder: { on: true as const, token: deckbuilderToken } } : {}), ...(houseSoundsOn ? { houseSounds: { on: true as const } } : {}), labNotebook: { on: true as const }, parts: { deals: partsDealsOn }, ...(canvasOn ? { canvas: { on: true as const, ...(canvasPicturesOn ? { pictures: true as const } : {}), ...(canvasPagesOn ? { pages: true as const } : {}), ...(canvasJarvisPagesOn ? { jarvisPages: true as const } : {}) } } : {}), ...(partyOn ? { party: { on: true as const, lights: partyLightsOn } } : {}), countdowns: { on: true as const }, phoneInbox: { on: true as const }, ...(sharedOn ? { shared: { on: true as const } } : {}), ...(listsOn ? { lists: { on: true as const } } : {}), ...(features.wall ? { pageReview: { on: true as const } } : {}), ...(circuitsPhotoCheckOn ? { circuitsPhotoCheck: { on: true as const } } : {}), ...(benchCameraOn ? { benchCamera: { on: true as const } } : {}), ...(pcPhotoCheckOn ? { pcPhotoCheck: { on: true as const } } : {}), ...(modelsOn ? { models: { on: true as const, thingiverseToken: thingiverseToken === "" ? null : thingiverseToken } } : {}), ...(modelDesignOn ? { modelDesign: { on: true as const, most: designsADay ?? defaultDesignsADay } } : {}), ...(forgeIdeasOn ? { forgeIdeas: { on: true as const, most: ideasADay ?? defaultIdeasADay } } : {}), ...(forgePhotoOn ? { forgePhoto: { on: true as const } } : {}), ...(filmsOn ? { explainerFilms: { on: true as const, most: filmsADay ?? defaultFilmsADay, usd: filmUsd ?? defaultFilmUsd } } : {}), ...(talkPhotoOn ? { talkPhoto: { on: true as const } } : {}), settings: { on: true as const, missing: notThere(env), described: describeSettings(env), seen: seenOf(env, picked), flip: settingsFlipOn, ...(settingsFlipOn ? { startEnv: Object.fromEntries(Object.entries(env).filter((pair): pair is [string, string] => typeof pair[1] === "string")) } : {}) }, settingsGeneral: { on: true as const, keys: keysOf(env), lines: { tramChange: (env.TRAMS_CHANGE_MINUTES ?? "").trim() !== "", walk: (env.LEAVE_WALK_MINUTES ?? "").trim() !== "" } }, ...(remindersLaterOn ? { remindersLater: { on: true as const } } : {}), ...(watchersActOn ? { watchersAct: true as const } : {}), search: { on: true as const }, routines: { on: true as const }, ...(leave.settings === null ? {} : { leave: leave.settings }), ...(tramsRead.settings === null ? {} : { trams: tramsRead.settings }), ...(timetableRead.settings === null ? {} : { tramTimetable: timetableRead.settings }), ...(radarRead.settings === null ? {} : { tramRadar: radarRead.settings }), ...(planesRead.settings === null ? {} : { planes: planesRead.settings }), ...(rttRead.settings === null ? {} : { trainExplorer: rttRead.settings }), ...(disruptionsRead.settings === null ? {} : { disruptions: disruptionsRead.settings }), ...(leavePlanRead.settings === null ? {} : { leavePlan: leavePlanRead.settings }), ...(railRead.stations === null ? {} : { railStations: railRead.stations }), ...(railRead.radar === null ? {} : { railRadar: railRead.radar }), ...(reachRead.settings === null ? {} : { reach: reachRead.settings }), ...(linesRead.settings === null ? {} : { trainLines: linesRead.settings }), ...(rttRead.settings === null || shareRead.settings === null ? {} : { trainShare: shareRead.settings }), ...(stationsRead.settings === null ? {} : { stationBoards: stationsRead.settings }), ...(binsRead.settings === null ? {} : { bins: binsRead.settings }), ...(deliveriesRead.on ? { deliveries: { on: true as const } } : {}), ...(watchTrainsOn && rttRead.settings !== null ? { watchTrains: true as const } : {}), ...(officeOn ? { officeDays: { days: officeDays } } : {}), ...(watched.settings.change || watched.settings.home !== null ? { trainWatch: watched.settings } : {}), ...(steamOn ? { steam: { on: true, key: steamKey, id: steamId } } : {}), ...(xboxOn ? { xbox: { on: true, key: xboxKey, base: xboxBase } } : {}), ...(footballOn && footballTeam !== null && footballMotd !== null && footballUnlock !== null ? { football: { on: true as const, key: footballKey, team: footballTeam, competition: footballCompetition, motd: footballMotd, unlockMinutes: footballUnlock } } : {}), ...(playTimeOn ? { playTime: { on: true as const } } : {}), ...(commuteOn ? { commute: { on: true as const } } : {}), ...(wrappedOn ? { wrapped: { on: true as const } } : {}), ...(achievementsOn ? { achievements: { on: true as const } } : {}), ...(gamesFriendsOn ? { gamesFriends: { on: true as const } } : {}), ...(projectsBrainOn ? { projectsBrain: { on: true as const } } : {}), ...(roadmapOn ? { roadmap: { on: true as const } } : {}), ...(libraryOn ? { library: { on: true as const, url: libraryUrl ?? defaultLibraryUrl, user: libraryUser, token: libraryToken, genres: libraryGenres ?? [], play: libraryPlay, phone: libraryPhone, youtube: youtubeOn ? { key: youtubeKey === "" ? null : youtubeKey, channels: youtubeChannels ?? [], subscriptions: youtubeSubsOn } : null } } : {}), ...(googleOn ? { google: { on: true as const, clientId: googleClientId, clientSecret: googleClientSecret, scopes: googleScopesFor(googleCalendar, gmailOn, youtubeSubsOn, emailReaderRead.on), calendar: googleCalendar, gmail: gmailOn, youtube: youtubeSubsOn, ...(emailReaderRead.on ? { reader: true } : {}) } } : {}), ...(devicesOn ? { houseMap: { on: true as const } } : {}), ...(roomTwinOn ? { roomTwin: { on: true as const } } : {}), ...(hubHostname === null || hubHostname === "bad" ? {} : { hubHostname }), ...(projectorTvs === null ? {} : { projectorTvs }), ...(screens === null ? {} : { screens }), ...(lockdownOn ? { lockdown: { on: true as const, suggest: lockdownSuggest, ...(lockdownConfirm ? { confirm: true as const } : {}) } } : {}), ...(privacyOn ? { privacy: { on: true as const, forget: privacyForget } } : {}), ...(labOn && labStandin !== null && labStandin !== "" ? { lab: { standin: labStandin } } : {}), ...(location.settings !== null ? { location: location.settings } : read("LOCATION_KEEP_DAYS", false) === "" ? {} : { locationKeepDays: location.keepDays }), ...(forecastHereOn && forecastOn && location.settings !== null ? { forecastHere: { on: true as const } } : {}), ...(dayMap.settings === null ? {} : { dayMap: dayMap.settings }), ...(recapOn ? { recap: { on: true as const, sunday: recapSunday } } : {}), ...(printerRead === null ? {} : { printer: { on: true as const, settings: printerRead.settings, waiting: printerRead.missing, ...(plugRead === null ? {} : { plug: plugRead.plug }) } }), ...(printWatchRead.on && printerRead !== null ? { printWatch: { on: true as const, settings: printWatchRead.settings } } : {}), ...(filamentRead.set ? { filament: filamentRead.settings } : {}), features };
}