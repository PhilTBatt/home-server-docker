import { metresBetween } from "../location/fix.js";
import { notSwitches } from "./check.js";
import type { SettingsPage } from "./page.js";

export type Spot = { lat: number; lon: number };
export type SettingSaid = { key: string; says: string; sameAs?: string[] };
export type PlaceSaid = { country: string; hint?: string; fromSavedHome?: string; trainMap?: string };
export type SwitchSaid = { key: string; name: string; value: string; given: boolean };
export type Described = { place: PlaceSaid | null; settings: SettingSaid[]; missing: string[]; switches: SwitchSaid[]; jarvis: SwitchSaid[] | null };

export const saidNotSet = "not set";
export const saidSet = "set";
export const saidExample = "set, but it looks like an example that was never filled in";
export const saidHidden = "set, but not to a plain time, number or day, so it isn't shown";
export const saidNoAddress = "set, but it doesn't read as an address";

export const shownSettings: readonly string[] = [
  "ADMIN_REACH", "BACKUP_STALE_DAYS", "BEDTIME_FROM", "BEDTIME_UNTIL", "BINS_EVENING", "DECK_KEYS", "DISRUPTIONS_EVENING", "DISRUPTIONS_MORNING", "DOOR_TRAVEL_SECONDS", "EXPLAINER_FILMS_A_DAY", "EXPLAINER_FILM_USD", "FILAMENT_DRY_HUMIDITY", "FILAMENT_LOW_GRAMS",
  "FIND_PHONE_SECONDS", "FOOTBALL_MOTD", "FOOTBALL_UNLOCK_MINUTES", "FORGE_IDEAS_A_DAY", "HANDS", "LEAVE_SPARE_MINUTES", "LEAVE_TRAIN", "LEAVE_WALK_MINUTES", "LOCATION_KEEP_DAYS", "MODEL_DESIGNS_A_DAY",
  "MORNING_AT", "MORNING_DAYS", "NIGHTLY_TESTS_AT", "NOTIFY_BATCH_MINUTES", "OFFICE_DAYS", "PLANES_RADIUS_KM", "PRINTER_PLUG_COOL_BELOW", "PRINTER_PLUG_PENCE_PER_KWH", "PRINT_WATCH_DAILY", "PRINT_WATCH_FROM_LAYER", "PRINT_WATCH_MINUTES",
  "RAIL_RADAR_EVERY_MINUTES", "REACH_TIME", "SENSORS_COLD_BELOW", "SENSORS_EMPTY_MINUTES", "TRAINS_CHANGE_MINUTES", "TRAINS_HOME_CHANGE_MINUTES", "TRAINS_HOME_REMINDER", "TRAINS_HOME_WINDOW", "TRAIN_ALERT_DAYS", "TRAIN_ALERT_REMINDER",
  "TRAIN_ALERT_WINDOW", "TRAMS_CHANGE_MINUTES", "TRIAL", "WAKE_LIGHT_MINUTES", "WALL_STANDBY", "WIND_DOWN_MINUTES",
];

export const addressSettings: readonly string[] = [
  "ADGUARD_URL", "BESZEL_URL", "BINS_JOBS_URL", "BINS_PREMISES_URL", "DISRUPTIONS_URL", "DOOR_OPENER", "DOOR_SENSOR", "HEALTHCHECK_URL", "KUMA_URL", "LAB_STANDIN", "LEAVE_APP_URL", "LIBRARY_JELLYFIN_URL", "PRINTER_HOST", "PRINTER_PLUG_HOST",
  "PROJECTOR_HOST", "RADARR_URL", "SEERR_URL", "SONARR_URL", "SPOTIFY_REDIRECT_URI", "TRAINS_ARRIVALS_URL", "TRAINS_BOARD_URL", "TRAMS_URL", "TRAM_TIMETABLE_URL", "TRUSTED_PROXY", "WLED_URL",
];

export const comparedSettings: readonly (readonly string[])[] = [
  ["TRAINS_FROM", "TRAINS_CHANGE_AT", "TRAINS_TO", "TRAINS_HOME_FROM", "TRAINS_HOME_CHANGE_AT", "TRAINS_HOME_TO"],
  ["TRAMS_FROM", "TRAMS_TO", "TRAMS_HOME_FROM", "TRAMS_HOME_TO"],
  ["DOOR_OPENER", "DOOR_SENSOR", "PRINTER_HOST", "PRINTER_PLUG_HOST", "PROJECTOR_HOST"],
];

const clock = "\\d{1,2}:\\d{2}";
const day = "(?:mon|tue|wed|thu|fri|sat|sun)";
const plainValue = new RegExp(`^(?:on|off|lan|tailnet|-?\\d{1,5}(?:\\.\\d{1,2})?|${clock}(?: ?- ?${clock})?|${day}(?: ${clock})?(?: ?, ?${day}(?: ${clock})?){0,6})$`, "i");
const leftExample = /^(?:<.*>|change[-_ ]?me.*|your[-_ ].*|x{3,}|\.{3}|todo|replace[-_ ].*)$/i;

function hostWords(host: string): string {
  const name = host.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  const four = /^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/.exec(name);
  if (four !== null) {
    const [first, second] = [Number(four[1]), Number(four[2])];
    if (first === 127) return "the container itself";
    if (first === 10 || (first === 192 && second === 168) || (first === 172 && second >= 16 && second <= 31)) return "an address on a private network";
    if (first === 100 && second >= 64 && second <= 127) return "a Tailscale address";
    return "an address on the internet";
  }
  if (name === "localhost" || name === "::1") return "the container itself";
  if (name.includes(":")) return "an IPv6 address";
  if (name.endsWith(".ts.net")) return "a Tailscale address";
  if (/(?:^|\.)(?:example\.(?:com|org|net)|example|invalid|test)$/.test(name)) return "a made-up example address";
  if (!name.includes(".")) return "a container's name";
  if (/\.(?:home|lan|local|internal)$/.test(name)) return "a name on the home network";
  return "a website";
}

export function addressWords(value: string): string {
  if (value === "none") return "set to none";
  const whole = /^https?:\/\//i.test(value);
  if (!whole && !/^[a-z0-9.:[\]-]+$/i.test(value)) return saidNoAddress;
  try {
    const url = new URL(whole ? value : `http://${value}`);
    return `${hostWords(url.hostname)}${whole ? `, over ${url.protocol.slice(0, -1)}` : ""}`;
  } catch {
    return saidNoAddress;
  }
}

export function settingSays(key: string, raw: string | undefined): string {
  const value = (raw ?? "").trim();
  if (value === "") return saidNotSet;
  if (leftExample.test(value)) return saidExample;
  if (shownSettings.includes(key)) return value.length <= 60 && plainValue.test(value) ? value : saidHidden;
  if (addressSettings.includes(key)) return addressWords(value);
  return saidSet;
}

export function describeSettings(env: Readonly<Record<string, string | undefined>>): SettingSaid[] {
  const plain = (key: string) => (env[key] ?? "").trim().toLowerCase();
  return [...notSwitches].sort().map((key) => {
    const group = plain(key) === "" ? undefined : comparedSettings.find((names) => names.includes(key));
    const sameAs = (group ?? []).filter((other) => other !== key && plain(other) === plain(key));
    return { key, says: settingSays(key, env[key]), ...(sameAs.length === 0 ? {} : { sameAs }) };
  });
}

const ukBands: readonly (readonly [south: number, north: number, west: number, east: number])[] = [
  [49.8, 50.5, -6.5, -0.9],
  [50.5, 51, -5.2, 1.1],
  [51, 51.6, -5.4, 1.5],
  [51.6, 53, -5.4, 1.9],
  [53, 53.5, -4.8, 0.5],
  [53.5, 54, -4.8, 0.2],
  [54, 54.4, -8.2, 0],
  [54.4, 55.4, -8.2, -0.5],
  [55.4, 57, -8.7, -1.5],
  [57, 58.7, -8.7, -1.7],
  [58.7, 60.9, -4.5, -0.7],
];

export function inUk({ lat, lon }: Spot): boolean {
  return ukBands.some(([south, north, west, east]) => lat >= south && lat <= north && lon >= west && lon <= east);
}

const fixes: readonly { hint: string; of: (spot: Spot) => Spot }[] = [
  { hint: "it would be in the UK if the longitude's minus sign were the other way round", of: ({ lat, lon }) => ({ lat, lon: -lon }) },
  { hint: "it would be in the UK if the latitude and longitude were swapped", of: ({ lat, lon }) => ({ lat: lon, lon: lat }) },
  { hint: "it would be in the UK if the two were swapped and the longitude's minus sign were the other way round", of: ({ lat, lon }) => ({ lat: lon, lon: -lat }) },
];

export function apartWords(metres: number): string {
  if (metres < 5_000) return "under 5 km";
  if (metres < 50_000) return "between 5 and 50 km";
  return "over 50 km";
}

export function placeSays(spot: Spot | null, savedHome: Spot | null, box: { west: number; south: number; east: number; north: number } | null): PlaceSaid | null {
  if (spot === null) return null;
  const uk = inUk(spot);
  const hint = uk ? undefined : fixes.find((one) => inUk(one.of(spot)))?.hint;
  return {
    country: uk ? "in or right beside the UK" : "outside the UK",
    ...(hint === undefined ? {} : { hint }),
    ...(savedHome === null ? {} : { fromSavedHome: apartWords(metresBetween(spot, savedHome)) }),
    ...(box === null ? {} : { trainMap: spot.lat >= box.south && spot.lat <= box.north && spot.lon >= box.west && spot.lon <= box.east ? "inside the train map's area" : "outside the train map's area" }),
  };
}

export function switchesSaid(page: SettingsPage): Pick<Described, "switches" | "jarvis"> {
  const said = (groups: SettingsPage["hub"]["groups"]) => groups.flatMap((group) => group.rows.map(({ key, name, value, given }) => ({ key, name, value, given })));
  return { switches: said(page.hub.groups), jarvis: page.jarvis === null ? null : said(page.jarvis.groups) };
}
