import type { ApiGet } from "./api.js";

export const switchboardFeatures = ["expiryAlerts", "watchers", "modes", "reminders", "chores", "sessions", "events", "catchUp", "spotify", "morning", "deals", "trainAlerts", "wall", "findPhone"] as const;
export type SwitchboardFeature = (typeof switchboardFeatures)[number];

export const listedWhileOn = ["countdowns", "dogLog", "parts", "deckbuilder", "deck", "explain", "devices", "explorer", "houseMap", "roomTwin", "football", "playTime", "projects", "deliveries", "library", "libraryPlay", "libraryYoutube", "connections", "goodnight", "recap", "wrapped", "diagnostics", "labNotebook", "bins", "stationBoards", "trainExplorer", "trainJourneys", "disruptions", "trainShare", "railRadar", "reach", "party", "imageUpdates", "houseSounds", "commute", "search", "routines", "lists", "lights", "scenes", "door", "sensors", "pageReview", "calendar", "mail", "forecastHere", "location", "dayMap", "tvs", "canvas", "canvasPages", "libraryWall", "stationBoardsWall", "trainDiagram", "leavePlan", "phoneInbox", "phrases", "privacy", "remindersLater", "timings", "spend", "patterns", "teach", "models", "printer", "modelDesign", "picoGadgets", "benchCamera", "driveMode"] as const;
export type ListedWhileOn = (typeof listedWhileOn)[number];

export type ToolFeature = SwitchboardFeature | ListedWhileOn;

export const toolFeatures: Readonly<Record<string, ToolFeature>> = {
  get_expiries: "expiryAlerts",
  get_watchers: "watchers",
  add_watcher: "watchers",
  cancel_watcher: "watchers",
  watch_train: "watchers",
  get_mode: "modes",
  get_reminders: "reminders",
  search_hub: "search",
  get_routines: "routines",
  save_routine: "routines",
  remove_routine: "routines",
  set_reminder: "reminders",
  set_later: "remindersLater",
  cancel_reminder: "reminders",
  snooze_reminder: "reminders",
  get_chore: "chores",
  run_chore: "chores",
  get_restarts: "chores",
  restart_apps: "chores",
  get_nightly_tests: "chores",
  get_sessions: "sessions",
  get_events: "events",
  get_catch_up: "catchUp",
  get_last_patch: "teach",
  end_morning: "morning",
  snooze_morning: "morning",
  get_deal_status: "deals",
  get_deal_searches: "deals",
  get_deal_page: "deals",
  get_deal_matches: "deals",
  get_deal_listing: "deals",
  get_deal_search_cuts: "deals",
  lookup_deal_categories: "deals",
  lookup_deal_details: "deals",
  get_deal_hidden: "deals",
  explain_deal_listing: "deals",
  look_for_deals: "deals",
  get_spotify_playing: "spotify",
  get_spotify_devices: "spotify",
  get_spotify_queue: "spotify",
  get_spotify_search: "spotify",
  get_spotify_playlists: "spotify",
  spotify_play: "spotify",
  spotify_pause: "spotify",
  spotify_next: "spotify",
  spotify_previous: "spotify",
  spotify_seek: "spotify",
  spotify_volume: "spotify",
  spotify_shuffle: "spotify",
  spotify_repeat: "spotify",
  spotify_queue_add: "spotify",
  spotify_transfer: "spotify",
  spotify_playlist_add: "spotify",
  spotify_save: "spotify",
  get_leave_nudge: "trainAlerts",
  get_commute: "commute",
  open_wall_page: "wall",
  open_wall_page_for: "wall",
  wall_back: "wall",
  get_wall_pin: "wall",
  pin_wall_page: "wall",
  let_go_wall_page: "wall",
  pace_slideshow: "wall",
  start_slideshow: "wall",
  control_slideshow: "wall",
  get_page_sets: "wall",
  show_on_map: "wall",
  clear_map: "wall",
  get_city_growth: "wall",
  get_sky: "wall",
  get_countdowns: "countdowns",
  set_countdown: "countdowns",
  cancel_countdown: "countdowns",
  get_drive_mode: "driveMode",
  get_drives: "driveMode",
  stop_drive_mode: "driveMode",
  get_printer: "printer",
  get_prints: "printer",
  pause_print: "printer",
  stop_print: "printer",
  set_printer_light: "printer",
  get_lists: "lists",
  get_page_review: "pageReview",
  add_to_list: "lists",
  remove_from_list: "lists",
  clear_list: "lists",
  get_dog_log: "dogLog",
  get_lights: "lights",
  get_wake_light: "lights",
  get_scenes: "scenes",
  set_scene: "scenes",
  get_sensors: "sensors",
  get_filament: "printer",
  set_lights: "lights",
  get_door: "door",
  open_door: "door",
  close_door: "door",
  stop_door: "door",
  get_parts: "parts",
  get_deckbuilder: "deckbuilder",
  get_deckbuilder_run: "deckbuilder",
  set_deckbuilder_card: "deckbuilder",
  get_deck: "deck",
  get_explanation: "explain",
  get_devices: "devices",
  get_explorer: "explorer",
  get_house_map: "houseMap",
  get_room_twin: "roomTwin",
  save_room_layout: "roomTwin",
  get_football: "football",
  get_play_time: "playTime",
  get_projects: "projects",
  get_deliveries: "deliveries",
  get_library_shelves: "library",
  search_library: "library",
  search_models: "models",
  get_design: "modelDesign",
  design_model: "modelDesign",
  get_library_title: "library",
  play_library: "libraryPlay",
  get_youtube: "libraryYoutube",
  search_youtube: "libraryYoutube",
  get_connections: "connections",
  get_goodnight: "goodnight",
  get_recap: "recap",
  get_wrapped: "wrapped",
  get_diagnostics: "diagnostics",
  get_lab_notebook: "labNotebook",
  get_bins: "bins",
  get_station_board: "stationBoards",
  get_train_run: "trainExplorer",
  get_journeys: "trainJourneys",
  get_disruptions: "disruptions",
  get_train_share_link: "trainShare",
  get_rail_radar: "railRadar",
  get_reach_map: "reach",
  get_party: "party",
  party_playing: "party",
  party_skip_vote: "party",
  get_image_updates: "imageUpdates",
  update_container: "imageUpdates",
  get_house_sounds: "houseSounds",
  stop_phone_ring: "findPhone",
  get_calendar: "calendar",
  get_mail: "mail",
  get_forecast_here: "forecastHere",
  get_places: "location",
  get_day_map: "dayMap",
  get_tvs: "tvs",
  show_on_wall: "canvas",
  get_wall_answers: "canvas",
  show_page_on_wall: "canvasPages",
  save_research_report: "canvasPages",
  show_library_title: "libraryWall",
  show_station_board: "stationBoardsWall",
  show_train_run: "trainExplorer",
  show_journeys: "trainJourneys",
  show_train_lines: "trainDiagram",
  get_leave_plan: "leavePlan",
  set_leave_plan: "leavePlan",
  clear_leave_plan: "leavePlan",
  send_to_phone: "phoneInbox",
  get_phrases: "phrases",
  get_personal_data: "privacy",
  get_timings: "timings",
  get_spend: "spend",
  get_patterns: "patterns",
  offer_pattern: "patterns",
  accept_pattern: "patterns",
  bench_ask: "benchCamera",
};

export const alsoWhile: Readonly<Record<string, ToolFeature>> = { get_sensors: "picoGadgets" };

export const featuresPath = "/system/features";
export const featuresWaitMs = 2_000;
export const unreachableLine = "hide-off: couldn't read the API's switches, so every tool is offered";

export function hiddenLine(count: number): string {
  return `hide-off: ${count} tools hidden for switched-off features`;
}

export function offFeatures(answer: unknown): ReadonlySet<ToolFeature> | null {
  if (typeof answer !== "object" || answer === null || Array.isArray(answer)) return null;
  const fields = answer as Record<string, unknown>;
  const off = new Set<ToolFeature>();
  for (const name of switchboardFeatures) {
    if (typeof fields[name] !== "boolean") return null;
    if (fields[name] === false) off.add(name);
  }
  for (const name of listedWhileOn) {
    if (fields[name] !== undefined && fields[name] !== true) return null;
    if (fields[name] !== true) off.add(name);
  }
  return off;
}

export function toolsHiddenBy(off: ReadonlySet<ToolFeature>): ReadonlySet<string> {
  return new Set(Object.entries(toolFeatures).filter(([tool, feature]) => off.has(feature) && (alsoWhile[tool] === undefined || off.has(alsoWhile[tool]))).map(([tool]) => tool));
}

export async function hiddenTools(get: ApiGet, log: (line: string) => void): Promise<ReadonlySet<string>> {
  const off = offFeatures(await get(featuresPath).catch(() => null));
  if (off === null) {
    log(unreachableLine);
    return new Set();
  }
  const hidden = toolsHiddenBy(off);
  log(hiddenLine(hidden.size));
  return hidden;
}
