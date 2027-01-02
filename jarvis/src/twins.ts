import type { Config } from "./config.js";
import type { HubFeature, HubFeatures } from "./hub-features.js";
import type { HubServer } from "./hub-tools.js";
import { switchesOf } from "./switches.js";

export const hubThere = "HUB";

type Need = "actions" | "ears" | "log";
export type Twin = { hub: string; was?: string; key: HubFeature; field: keyof Config; needs?: Need; builtIn?: true };

export const twins: readonly Twin[] = [
  { hub: "MORNING", was: "JARVIS_MORNING", key: "morning", field: "morning" },
  { hub: "TRAIN_ALERTS", was: "JARVIS_TRAIN_ALERTS", key: "trainAlerts", field: "trainAlerts" },
  { hub: "REMINDERS_LATER", was: "JARVIS_LATER", key: "remindersLater", field: "later", needs: "actions" },
  { hub: "TALK", was: "JARVIS_PHONE", key: "talk", field: "phone", needs: "ears" },
  { hub: "SESSIONS", was: "JARVIS_SESSIONS", key: "sessions", field: "sessions" },
  { hub: "LOCKDOWN", was: "JARVIS_LOCKDOWN", key: "lockdown", field: "lockdown" },
  { hub: "LISTS", was: "JARVIS_LISTS", key: "lists", field: "lists", builtIn: true },
  { hub: "WALL_TRACKPAD", was: "JARVIS_PAGE_MOVES", key: "trackpad", field: "pageMoves", builtIn: true },
  { hub: "WALL_PINS", was: "JARVIS_WALL_PINS", key: "wallPins", field: "wallPins", builtIn: true },
  { hub: "ACHIEVEMENTS", was: "JARVIS_ACHIEVEMENTS", key: "achievements", field: "achievements", builtIn: true },
  { hub: "DECKBUILDER", was: "JARVIS_DECKBUILDER", key: "deckbuilder", field: "deckbuilder", builtIn: true },
  { hub: "TIMINGS", was: "JARVIS_TIMINGS", key: "timings", field: "timings", builtIn: true, needs: "log" },
  { hub: "PRIVACY", was: "JARVIS_PRIVACY", key: "privacy", field: "privacy" },
  { hub: "SPEND", was: "JARVIS_SPEND", key: "spend", field: "spend", needs: "log", builtIn: true },
  { hub: "DISRUPTIONS", was: "JARVIS_DISRUPTIONS", key: "disruptions", field: "disruptions", builtIn: true },
  { hub: "RECAP_SUNDAY", was: "JARVIS_RECAP_SUNDAY", key: "recapSunday", field: "recapSunday" },
  { hub: "PATTERNS", was: "JARVIS_PATTERNS", key: "patterns", field: "patterns", needs: "actions" },
  { hub: "DOG_LOG", was: "JARVIS_DOG_LOG", key: "dogLog", field: "dogLog", builtIn: true },
  { hub: "LIGHTS", was: "JARVIS_LIGHTS", key: "lights", field: "lights" },
  { hub: "PRINTER", was: "JARVIS_PRINTER", key: "printer", field: "printer" },
  { hub: "EMAIL_READER", key: "emailReader", field: "emailReader" },
  { hub: "DRIVE_MODE", key: "driveMode", field: "driveMode" },
  { hub: "JARVIS_DRIVES", key: "jarvisDrives", field: "jarvisDrives" },
  { hub: "EXPLAINER_FILMS", key: "explainerFilms", field: "explainerFilms" },
  { hub: "FAULT_REPORTS", key: "faultReports", field: "faultReports" },
];

type Needed = Pick<Config, "hubToken" | "hubActions" | "ears" | "log">;

const met: Record<Need, (config: Needed) => boolean> = {
  actions: (config) => config.hubActions,
  ears: (config) => config.ears !== "off",
  log: (config) => config.log,
};

export function canFollow(config: Needed): HubFeature[] {
  return config.hubToken === null ? [] : twins.filter((twin) => twin.needs === undefined || met[twin.needs](config)).map((twin) => twin.key);
}

export function withHub(config: Config, hub: HubFeatures | null): Config {
  const follows = canFollow(config);
  const has = (key: HubFeature): boolean => follows.includes(key) && (hub === null ? key === "lockdown" : hub[key] === true);
  const on = (key: HubFeature): true | undefined => (has(key) ? true : undefined);
  return {
    ...config,
    morning: has("morning"),
    trainAlerts: has("trainAlerts"),
    later: on("remindersLater"),
    phone: has("talk"),
    sessions: has("sessions"),
    lockdown: on("lockdown"),
    lists: on("lists"),
    pageMoves: on("trackpad"),
    wallPins: on("wallPins"),
    achievements: on("achievements"),
    deckbuilder: on("deckbuilder"),
    timings: on("timings"),
    privacy: on("privacy"),
    spend: has("spend") ? (config.spendLimits ?? { day: null, month: null }) : null,
    disruptions: on("disruptions"),
    recapSunday: on("recapSunday"),
    patterns: on("patterns"),
    dogLog: on("dogLog"),
    lights: on("lights"),
    printer: on("printer"),
    emailReader: on("emailReader"),
    driveMode: on("driveMode"),
    jarvisDrives: on("jarvisDrives"),
    explainerFilms: on("explainerFilms"),
    faultReports: on("faultReports"),
  };
}

export function hubWith(hub: HubServer, his: Pick<Config, "morning" | "later" | "deckbuilder">): HubServer {
  return { ...hub, lockdown: true, ...(his.morning ? { morning: true } : {}), ...(his.later === true ? { later: true } : {}), ...(his.deckbuilder === true ? { deckbuilder: true } : {}) };
}

export function followedSwitches(his: Config): Record<string, string> {
  return Object.fromEntries(twins.map((twin) => [twin.hub, his[twin.field] ? "on" : "off"]));
}

export function offeredBy(his: Config): Record<string, string> {
  return { [hubThere]: his.hubToken === null ? "off" : "on", ...switchesOf(his), ...followedSwitches(his) };
}

export function emailOff(his: Pick<Config, "emailReader" | "jarvisDrives">): readonly string[] {
  return [...(his.emailReader === true ? [] : ["EMAIL_READER"]), ...(his.jarvisDrives === true ? [] : ["JARVIS_DRIVES"])];
}

export function hubSwitchOf(key: HubFeature): string {
  return twins.find((twin) => twin.key === key)?.hub ?? "";
}

export const followedNames: readonly string[] = twins.map((twin) => twin.hub);

export function followedLine(env: Record<string, string | undefined>): string | null {
  const left = twins.filter((twin) => twin.was !== undefined && (env[twin.was]?.trim() ?? "") !== "");
  if (left.length === 0) return null;
  return `${left.length === 1 ? "This goes by the hub now, so this line in jarvis/.env does nothing. It" : "These go by the hub now, so these lines in jarvis/.env do nothing. They"} can go once you're sure you won't undo this: ${left.map((twin) => `${twin.was} (${twin.builtIn === true ? "built in there" : `its ${twin.hub}`})`).join(", ")}`;
}
