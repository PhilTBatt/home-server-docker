import { ConfigProblems, readConfig } from "../../config.js";
import { hubSettings } from "./registry.js";

export const notSwitches = [
  "ADGUARD_PASSWORD", "ADMIN_REACH", "ADGUARD_URL", "ADGUARD_USER", "API_TOKEN", "BACKUP_STALE_DAYS", "BEDTIME_FROM", "BEDTIME_UNTIL", "BESZEL_PASSWORD", "BESZEL_SYSTEM",
  "BESZEL_URL", "BESZEL_USER", "BINS_EVENING", "BINS_HOUSE", "BINS_JOBS_URL", "BINS_POSTCODE", "BINS_PREMISES_URL", "BINS_STREET", "CATCH_UP_GITHUB_TOKEN",
  "CATCH_UP_REPOS", "DECKBUILDER_TOKEN", "DECK_KEYS", "DISRUPTIONS_EVENING", "DISRUPTIONS_KEY", "DISRUPTIONS_MORNING", "DISRUPTIONS_URL", "EBAY_CLIENT_ID", "FILAMENT_DRY_HUMIDITY", "FILAMENT_LOW_GRAMS",
  "DOOR_OPENER", "DOOR_OPENER_PASSWORD", "DOOR_SENSOR", "DOOR_TRAVEL_SECONDS", "EBAY_CLIENT_SECRET", "EXPLAINER_FILMS_A_DAY", "EXPLAINER_FILM_USD", "FIND_PHONE_SECONDS", "FORGE_IDEAS_A_DAY", "FOOTBALL_KEY", "FOOTBALL_MOTD", "FOOTBALL_TEAM", "FOOTBALL_UNLOCK_MINUTES", "FORECAST_LATITUDE", "FORECAST_LONGITUDE",
  "GITHUB_TOKEN", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "HANDS", "HEALTHCHECK_URL", "HOME_PHONE", "HUB_HOSTNAME", "JARVIS_API_TOKEN", "JELLYFIN_API_KEY", "KUMA_STATUS_PAGE",
  "KUMA_URL", "LAB_STANDIN", "LEAVE_APP_URL", "LEAVE_PLACES", "LEAVE_SPARE_MINUTES", "LEAVE_TRAIN", "LEAVE_WALK_MINUTES", "LIBRARY_GENRES", "LIBRARY_JELLYFIN_TOKEN",
  "LIBRARY_JELLYFIN_URL", "LIBRARY_JELLYFIN_USER", "LIBRARY_YOUTUBE_CHANNELS", "LIGHTS_BULBS", "LOCATION_KEEP_DAYS", "LOCATION_LAN", "LOCATION_TOKEN", "METOFFICE_API_KEY", "MODEL_DESIGNS_A_DAY",
  "MORNING_AT", "MORNING_DAYS", "NIGHTLY_TESTS_AT", "NOTIFY_BATCH_MINUTES", "NTFY_TOPIC", "OFFICE_DAYS", "PLANES_KEY", "PLANES_RADIUS_KM", "PRINTER_ACCESS_CODE", "PRINTER_HOST", "PRINTER_PLUG_COOL_BELOW", "PRINTER_PLUG_HOST", "PRINTER_PLUG_PASSWORD", "PRINTER_PLUG_PENCE_PER_KWH", "PRINTER_SERIAL", "PRINT_WATCH_DAILY", "PRINT_WATCH_FROM_LAYER", "PRINT_WATCH_MINUTES", "PROJECTOR_HOST",
  "PROJECTOR_TVS", "PROJECTS", "PROJECTS_GITHUB_TOKEN", "QBIT_API_KEY", "RADARR_API_KEY", "RADARR_URL", "RAIL_ARRIVALS_KEY", "RAIL_DATA_KEY", "RAIL_RADAR_BOX",
  "RAIL_RADAR_EVERY_MINUTES", "RAIL_RADAR_STATIONS", "RAIL_ROUTE_BOX", "REACH_FROM", "REACH_TIME", "REACH_WORK_PLACE", "REHEARSE_CADDYFILE", "REHEARSE_HUB",
  "RTT_TOKEN", "SCREEN_PROFILES", "SEERR_API_KEY", "SEERR_URL", "SENSORS_COLD_BELOW", "SENSORS_EMPTY_MINUTES", "SHOW_MUM_STOPS", "SONARR_API_KEY", "SONARR_URL", "SPOTIFY_CLIENT_ID", "SPOTIFY_REDIRECT_URI",
  "STATION_BOARD_NAMES", "STEAM_API_KEY", "STEAM_ID", "TAILSCALE_CLIENT_ID", "TAILSCALE_CLIENT_SECRET", "TEACH_REPO", "TFGM_KEY", "THINGIVERSE_TOKEN", "TRAINS_ARRIVALS_URL", "TRAINS_BOARD_URL",
  "TRAINS_CHANGE_AT", "TRAINS_CHANGE_MINUTES", "TRAINS_FROM", "TRAINS_HOME_CHANGE_AT", "TRAINS_HOME_CHANGE_MINUTES", "TRAINS_HOME_FROM", "TRAINS_HOME_REMINDER",
  "TRAINS_HOME_TO", "TRAINS_HOME_WINDOW", "TRAINS_TO", "TRAIN_ALERT_DAYS", "TRAIN_ALERT_REMINDER", "TRAIN_ALERT_WINDOW", "TRAMS_CHANGE_MINUTES", "TRAMS_FROM",
  "TRAMS_HOME_FROM", "TRAMS_HOME_TO", "TRAMS_HOME_TOWARDS", "TRAMS_KEY_HEADER", "TRAMS_TO", "TRAMS_TOWARDS", "TRAMS_URL", "TRAM_TIMETABLE_URL", "TRIAL", "TRUSTED_PROXY", "WALL_PRIVATE_PAGES",
  "WAKE_LIGHT_MINUTES", "WALL_STANDBY", "WALL_TOKEN", "WIFI_PASSWORD", "WIFI_SSID", "WIND_DOWN_MINUTES", "WLED_STRIPS", "WLED_URL", "XBOX_API_KEY", "YOUTUBE_API_KEY",
];

export type Change = { key: string; on: boolean };
export type CheckFound = { missing: string[]; wrong: string[]; with: string[]; other: boolean };
export type CheckRow = CheckFound & { key: string };
export type CheckAnswer = { ok: boolean; rows: CheckRow[]; general: CheckFound | null };

export const settingNames: ReadonlySet<string> = new Set([...hubSettings.map((entry) => entry.key), ...notSwitches]);

type Problem = { kind: "missing" | "wrong" | "other"; name: string; with: string[] };

export function problemOf(kind: "missing" | "wrong", text: string): Problem {
  const lead = /^[A-Z][A-Z0-9_]*/.exec(text)?.[0] ?? "";
  if (!settingNames.has(lead)) return { kind: "other", name: "", with: [] };
  const others = [...text.slice(lead.length).matchAll(/\b[A-Z][A-Z0-9_]*\b/g)].map(([name]) => name).filter((name) => name !== lead && settingNames.has(name));
  return { kind, name: lead, with: [...new Set(others)] };
}

export function startProblems(env: Readonly<Record<string, string | undefined>>): Problem[] {
  try {
    readConfig(env);
    return [];
  } catch (error) {
    if (!(error instanceof ConfigProblems)) return [{ kind: "other", name: "", with: [] }];
    return [...error.missing.map((text) => problemOf("missing", text)), ...error.notOnOrOff.map((text) => problemOf("wrong", text)), ...error.notAllowed.map((text) => problemOf("wrong", text))];
  }
}

function idOf(problem: Problem): string {
  return `${problem.kind} ${problem.name} ${problem.with.join(",")}`;
}

function foundOf(problems: readonly Problem[], own: string | null): CheckFound {
  const names = (kind: Problem["kind"]) => [...new Set(problems.filter((one) => one.kind === kind).map((one) => one.name))].sort();
  const missing = names("missing");
  const wrong = names("wrong");
  const beside = [...new Set(problems.flatMap((one) => one.with))].filter((name) => name !== own && !missing.includes(name) && !wrong.includes(name)).sort();
  return { missing, wrong, with: beside, other: problems.some((one) => one.kind === "other") };
}

export function withChanges(env: Readonly<Record<string, string | undefined>>, changes: readonly Change[]): Record<string, string | undefined> {
  return { ...env, ...Object.fromEntries(changes.map((change) => [change.key, change.on ? "on" : "off"])) };
}

export function startCheck(env: Readonly<Record<string, string | undefined>>, changes: readonly Change[]): CheckAnswer {
  const all = startProblems(withChanges(env, changes));
  if (all.length === 0) return { ok: true, rows: [], general: null };
  const blamed = new Set<string>();
  const rows: CheckRow[] = [];
  for (const change of changes) {
    const without = new Set(startProblems(withChanges(env, changes.filter((one) => one !== change))).map(idOf));
    const mine = all.filter((problem) => !without.has(idOf(problem)));
    if (mine.length === 0) continue;
    for (const problem of mine) blamed.add(idOf(problem));
    rows.push({ key: change.key, ...foundOf(mine, change.key) });
  }
  const rest = all.filter((problem) => !blamed.has(idOf(problem)));
  return { ok: false, rows, general: rest.length === 0 ? null : foundOf(rest, null) };
}
