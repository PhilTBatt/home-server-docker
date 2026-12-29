import type { Features, SwitchFeature } from "./config.js";

export const builtInHub = [
  "REMINDERS", "COUNTDOWNS", "MODES", "TRAINS", "COMMUTE_STATS", "FORECAST", "PHRASES", "ROUTINES", "SEARCH", "EVENTS",
  "WALL", "WALL_PREACT", "WALL_REMOTE", "WALL_MODE_LOOKS", "WALL_RETRY", "WALL_FOLDERS", "WALL_PAGE_SETS", "PAGE_REVIEW", "WALL_LOOKING", "WALL_CAST",
  "WALL_SHAPED_ORBIT", "WALL_NOTES", "WALL_MUSIC", "WALL_LOOKUPS", "WALL_WEATHER", "WALL_BUILT_PAGES", "WALL_BIG_TIMER", "WALL_REMEMBER", "WALL_MORNING_R9", "WALL_LEAVE_R9",
  "WALL_DEVICES_R9", "WALL_PROJECTS_R9", "WALL_CITY", "WALL_CITY_GROWTH", "WALL_CITY_WINDOW", "WALL_SKY", "WALL_SHOW_MUM", "WALL_GAMES_R9", "WALL_LIBRARY", "WALL_TOUCH",
  "CONNECTIONS", "DIAGNOSTICS", "FIND_PHONE", "PHONE_INBOX", "MEMORY_INBOX", "MEMORY_UPLOAD", "PLAY_TIME", "HOUSE_MAP", "ALERTS", "HEARTBEAT",
  "EXPIRY_ALERTS", "WATCHERS", "CATCH_UP", "PARTS", "LAB_NOTEBOOK", "SETTINGS", "SETTINGS_GENERAL", "BINS", "STATION_BOARDS", "LEAVE_NUDGE",
  "WATCHERS_ACT",
  "DISRUPTIONS",
  "DEVICES", "EXPLORER",
  "WALL_MAP",
  "WALL_MAP_MARKS",
  "RECAP", "GOODNIGHT", "TIMINGS", "LISTS", "WALL_GLOW_STATES", "WALL_PINS", "WALL_TRACKPAD", "FIND_PHONE_RING",
  "WAND", "CANVAS", "DECKBUILDER",
  "SPOTIFY", "LIBRARY", "MEDIA_JELLYFIN", "MEDIA_QBIT", "MEDIA_RADARR", "MEDIA_SONARR", "MEDIA_SEERR", "STEAM", "ACHIEVEMENTS",
  "NETWORK_ADGUARD", "NETWORK_TAILSCALE",
  "DEALS_PAGE", "DEALS_SEEN",
  "API_QUIET_LOGS",
  "SERVER_BESZEL", "HEALTH_KUMA",
  "SECURITY_UPDATES",
  "SPEND",
  "MEMORY_WATCH",
  "WALL_SURFACES",
  "WRAPPED",
  "DOG_LOG",
  "SHARED",
  "ROADMAP",
  "TRAIN_JOURNEYS", "TRAIN_DIAGRAM", "LEAVE_PLANNER",
  "RAIL_STATIONS", "TRAIN_MAP_LINE",
  "MEDIA_REQUESTS",
] as const;

export type BuiltInFeature = Exclude<keyof Features, SwitchFeature>;

export const featureNeeds: Readonly<Record<BuiltInFeature, readonly string[]>> = {
  alerts: ["NTFY_TOPIC"],
  heartbeat: ["HEALTHCHECK_URL"],
  memoryInbox: [],
  memoryUpload: [],
  findPhone: ["NTFY_TOPIC"],
  trains: ["RAIL_DATA_KEY"],
  expiryAlerts: ["NTFY_TOPIC"],
  watchers: ["NTFY_TOPIC"],
  catchUp: [],
  modes: [],
  reminders: ["NTFY_TOPIC"],
  spotify: ["SPOTIFY_CLIENT_ID", "SPOTIFY_REDIRECT_URI"],
  wall: ["WALL_TOKEN"],
  events: [],
};

export const forecastNeeds = ["FORECAST_LATITUDE", "FORECAST_LONGITUDE"] as const;
export const binsNeeds = ["BINS_HOUSE", "BINS_STREET", "BINS_POSTCODE"] as const;
export const stationBoardNeeds = ["RAIL_DATA_KEY", "TRAINS_BOARD_URL"] as const;
export const disruptionNeeds = ["RAIL_DATA_KEY", "NTFY_TOPIC"] as const;
export const adguardNeeds = ["ADGUARD_USER", "ADGUARD_PASSWORD"] as const;
export const tailscaleNeeds = ["TAILSCALE_CLIENT_ID", "TAILSCALE_CLIENT_SECRET"] as const;
export const steamNeeds = ["STEAM_API_KEY", "STEAM_ID"] as const;
export const libraryNeeds = ["LIBRARY_JELLYFIN_USER", "LIBRARY_JELLYFIN_TOKEN"] as const;
export const leaveNudgeNeeds = ["LEAVE_TRAIN", "LEAVE_WALK_MINUTES"] as const;
export const beszelNeeds = ["BESZEL_USER", "BESZEL_PASSWORD"] as const;
export const kumaNeeds = ["KUMA_STATUS_PAGE"] as const;

export function notThere(env: Readonly<Record<string, string | undefined>>): string[] {
  const needed = [...Object.values(featureNeeds).flat(), ...forecastNeeds, ...binsNeeds, ...leaveNudgeNeeds, ...beszelNeeds, ...kumaNeeds];
  return [...new Set(needed)].filter((name) => !there(env, name));
}

export function there(env: Readonly<Record<string, string | undefined>>, ...names: readonly string[]): boolean {
  return names.every((name) => (env[name] ?? "") !== "");
}

const scoutRead: readonly string[] = ["DEVICES", "EXPLORER"];

export function builtInLine(env: Readonly<Record<string, string | undefined>>): string | null {
  const left = builtInHub.filter((name) => (env[name]?.trim() ?? "") !== "");
  const scouts = left.filter((name) => scoutRead.includes(name));
  const keep = scouts.length === 0 ? "" : `. Keep ${scouts.join(" and ")} until the new home-hub-scout is installed, since the one from before still reads ${scouts.length === 1 ? "it" : "them"}: bash host/hub-update.sh offers it`;
  return left.length === 0 ? null : `Built in now, so ${left.length === 1 ? "this line in api/.env does nothing. It" : "these lines in api/.env do nothing. They"} can go once you're sure you won't undo this: ${left.join(", ")}${keep}`;
}

export function unreadLine(names: readonly string[]): string | null {
  const once = [...new Set(names)];
  return once.length === 0 ? null : `${once.length === 1 ? "This line in api/.env can't be used, so what needs it" : "These lines in api/.env can't be used, so what needs them"} is off until it's put right: ${once.join(", ")}`;
}

export function leftOffLine(names: readonly string[] | undefined): string | null {
  return names === undefined || names.length === 0 ? null : `Left off for now, since ${names.length === 1 ? "this line in api/.env is missing or can't" : "these lines in api/.env are missing or can't"} be used: ${names.join(", ")}`;
}

const phraseSwitches = { findPhone: "FIND_PHONE", modes: "MODES", trains: "TRAINS", memoryUpload: "MEMORY_UPLOAD", builtPages: "WALL_BUILT_PAGES", spotify: "SPOTIFY" } as const;

export function phraseSwitchesOff(on: Record<keyof typeof phraseSwitches, boolean>): string[] {
  return (Object.keys(phraseSwitches) as (keyof typeof phraseSwitches)[]).filter((part) => !on[part]).map((part) => phraseSwitches[part]);
}
