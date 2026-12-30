import type { Config, Features } from "../../config.js";

type Optional = { [Key in keyof Config]-?: undefined extends Config[Key] ? Key : never }[keyof Config];

export const trialFeatures: Readonly<Record<keyof Features, "kept" | "off">> = {
  alerts: "off",
  heartbeat: "off",
  dailySummary: "off",
  memoryInbox: "kept",
  memoryUpload: "kept",
  deals: "off",
  findPhone: "off",
  trains: "kept",
  trainAlerts: "off",
  expiryAlerts: "off",
  watchers: "off",
  catchUp: "kept",
  modes: "kept",
  reminders: "off",
  chores: "off",
  sessions: "kept",
  spotify: "off",
  talk: "off",
  wall: "kept",
  projector: "off",
  events: "kept",
  morning: "off",
  switches: "off",
};

export const trialParts: Readonly<Record<Optional, "kept" | "off">> = {
  jarvisToken: "off",
  projectorTvs: "off",
  screens: "off",
  backupExpected: "off",
  diary: "off",
  notifyBatch: "off",
  nightly: "off",
  explain: "off",
  timings: "kept",
  unread: "kept",
  leftOff: "kept",
  gadgetsTalk: "off",
  trustedProxy: "kept",
  adminReach: "kept",
  phrases: "kept",
  teach: "kept",
  patterns: "off",
  whoHome: "off",
  memoryWatch: "off",
  mission: "kept",
  updateWatch: "off",
  guestWifi: "kept",
  deck: "off",
  nfc: "off",
  connections: "kept",
  goodnight: "off",
  diagnostics: "kept",
  wled: "off",
  jarvisLight: "off",
  room: "off",
  door: "off",
  sensors: "off", picoGadgets: "off", driveMode: "off", jarvisDrives: "off",
  dogLog: "kept",
  deckbuilder: "kept",
  houseSounds: "off",
  labNotebook: "kept",
  parts: "kept",
  party: "off",
  canvas: "kept",
  countdowns: "kept",
  phoneInbox: "kept",
  shared: "kept",
  lists: "kept",
  pageReview: "kept",
  circuitsPhotoCheck: "off",
  benchCamera: "off",
  pcPhotoCheck: "off",
  printer: "off",
  filament: "off",
  models: "kept",
  modelDesign: "kept",
  forgeIdeas: "off",
  forgePhoto: "off",
  explainerFilms: "off",
  printWatch: "off",
  talkPhoto: "off",
  settings: "kept",
  settingsGeneral: "kept",
  remindersLater: "off",
  watchersAct: "off",
  search: "kept",
  routines: "off",
  officeDays: "kept",
  trainWatch: "kept",
  leave: "kept",
  trams: "kept",
  tramTimetable: "kept",
  tramRadar: "kept",
  planes: "kept",
  stationBoards: "kept",
  bins: "kept",
  deliveries: "off",
  trainExplorer: "kept",
  watchTrains: "off",
  trainShare: "kept",
  railStations: "kept",
  railRadar: "kept",
  reach: "kept",
  leavePlan: "kept",
  disruptions: "off",
  trainLines: "kept",
  steam: "kept",
  xbox: "kept",
  football: "kept",
  playTime: "kept",
  commute: "kept",
  wrapped: "kept",
  achievements: "kept",
  gamesFriends: "kept",
  projectsBrain: "kept",
  roadmap: "kept",
  google: "off",
  library: "kept",
  houseMap: "kept",
  roomTwin: "kept",
  hubHostname: "kept",
  lockdown: "kept",
  privacy: "kept",
  trial: "kept",
  lab: "kept",
  location: "kept",
  locationKeepDays: "kept",
  forecastHere: "kept",
  dayMap: "kept",
  recap: "kept",
};

export function trialConfig(config: Config): Config {
  const kept = Object.fromEntries(Object.entries(config).filter(([key]) => (trialParts as Record<string, "kept" | "off" | undefined>)[key] !== "off")) as Config;
  const { voice: _voice, castTalk: _castTalk, ...wall } = config.wall;
  return {
    ...kept,
    trial: { on: true },
    ntfyTopic: "",
    healthcheckUrl: "",
    features: Object.fromEntries(Object.entries(config.features).map(([key, on]) => [key, on && trialFeatures[key as keyof Features] === "kept"])) as Features,
    media: { ...config.media, requests: false },
    wall,
    ...(config.parts === undefined ? {} : { parts: { deals: false } }),
    ...(config.settings === undefined ? {} : { settings: { ...config.settings, flip: false, startEnv: undefined } }),
    ...(config.library === undefined ? {} : { library: { ...config.library, play: false, youtube: config.library.youtube === null || (config.library.youtube.key === null) ? null : { ...config.library.youtube, subscriptions: false } } }),
    ...(config.dayMap === undefined ? {} : { dayMap: { ...config.dayMap, music: false } }),
    spotify: { clientId: "", redirectUri: "" },
  };
}

export const trialRefuses = "this is the trial hub on the new server, so it sends nothing out and touches nothing in the house";

export class TrialRefused extends Error {}

const pingHosts = new Set(["ntfy.sh", "hc-ping.com"]);

function onThisMachine(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return host === "127.0.0.1" || host === "[::1]" || /^[a-z0-9_-]+$/.test(host);
}

function inTheHouse(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  return host.startsWith("[") || /^[0-9.]+$/.test(host) || /\.(home|local|internal|lan|home\.arpa)$/.test(host);
}

export function trialFetch(inner: typeof fetch): typeof fetch {
  return (input, init) => {
    const asked = input instanceof Request ? input : null;
    const text = asked === null ? String(input) : asked.url;
    const method = (init?.method ?? asked?.method ?? "GET").toUpperCase();
    const url = URL.canParse(text) ? new URL(text) : null;
    if (url !== null && onThisMachine(url.hostname)) return inner(input, init);
    if (url === null || (method !== "GET" && method !== "HEAD") || inTheHouse(url.hostname) || pingHosts.has(url.hostname)) return Promise.reject(new TrialRefused(trialRefuses));
    return inner(input, init);
  };
}

export function startTrial(config: Pick<Config, "trial">, target: { fetch: typeof fetch } = globalThis): boolean {
  if (config.trial === undefined) return false;
  target.fetch = trialFetch(target.fetch.bind(globalThis));
  return true;
}
