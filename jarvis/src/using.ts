import { hubWallTools } from "./hub-tools.js";

export const usingIds = ["calendar", "reminders", "lists", "weather", "sky", "trains", "departures", "server", "network", "backup", "code", "connections", "library", "downloads", "music", "games", "deals", "printer", "models", "circuit", "pc", "robots", "parts", "day", "house", "lights", "door", "mail", "notes", "web", "hub"] as const;
export type UsingId = (typeof usingIds)[number];
export type UsingState = "looking" | "done" | "failed";
export type Using = { id: UsingId; state: UsingState };
export const mostUsing = 4;

const table: Readonly<Record<Exclude<UsingId, "hub">, readonly string[]>> = {
  calendar: ["get_calendar", "get_countdowns", "get_bins"],
  reminders: ["get_reminders", "set_reminder", "snooze_reminder", "cancel_reminder", "set_later", "set_countdown", "cancel_countdown"],
  lists: ["get_lists", "add_to_list", "remove_from_list", "clear_list", "get_print_list", "add_to_print_list"],
  weather: ["get_forecast", "get_forecast_compare", "get_forecast_here"],
  sky: ["get_sky", "get_planes"],
  trains: ["get_train_run", "get_journeys", "get_disruptions", "get_train_share_link", "get_rail_radar", "get_rail_stations", "get_reach_map", "get_leave_plan", "get_train_lines", "get_office_days", "get_leave_nudge", "get_trams", "get_tram_radar", "watch_train", "set_leave_plan", "clear_leave_plan"],
  departures: ["get_station_board"],
  server: ["get_status", "get_doctor", "get_containers", "get_memory_watch", "get_monitors", "get_updates", "get_image_updates", "get_restarts", "restart_apps", "update_container", "get_diagnostics", "get_alerts"],
  network: ["get_network", "get_devices", "get_explorer", "get_wifi_reconnects"],
  backup: ["get_backup", "get_backup_drill"],
  code: ["get_github", "get_catch_up", "get_last_patch", "get_roadmap", "get_nightly_tests", "get_projects", "get_sessions", "get_city_growth"],
  connections: ["get_connections", "get_expiries"],
  library: ["get_library", "get_media", "search_media", "get_library_shelves", "search_library", "get_library_title", "play_library", "get_youtube", "search_youtube", "scan_library", "request_media"],
  downloads: ["get_downloads", "stop_download", "start_download"],
  music: ["get_spotify_playing", "get_spotify_devices", "get_spotify_queue", "get_spotify_search", "get_spotify_playlists", "spotify_play", "spotify_pause", "spotify_next", "spotify_previous", "spotify_seek", "spotify_volume", "spotify_shuffle", "spotify_repeat", "spotify_queue_add", "spotify_transfer", "spotify_playlist_add", "spotify_save", "party_skip_vote"],
  games: ["get_steam", "get_xbox", "get_play_time", "get_friends_online", "get_football", "get_party", "party_playing", "get_deckbuilder", "get_deckbuilder_run"],
  deals: ["get_deal_status", "get_deal_searches", "get_deal_page", "get_deal_matches", "get_deal_listing", "get_deal_hidden", "look_for_deals"],
  printer: ["get_printer", "get_prints", "get_filament", "get_workshop_log", "pause_print", "stop_print", "set_printer_light"],
  models: ["search_models", "get_design", "get_making", "add_to_project", "get_studio_design", "change_studio_design", "show_studio_design", "start_gadget"],
  circuit: ["get_circuit", "change_circuit", "open_build_guide", "bench_ask"],
  pc: ["get_pc_build", "change_pc_build", "get_build_guide"],
  robots: ["get_drive_mode", "get_drives", "get_robot", "get_robot_run", "start_robot_run", "stop_robot_run"],
  parts: ["get_parts"],
  day: ["get_day_map", "get_places", "get_commute", "get_goodnight", "get_recap", "get_five_a_side", "note_score"],
  house: ["get_tvs", "get_screens", "get_sensors", "get_house_map", "get_room_twin", "save_room_layout", "get_house_sounds", "get_dog_log"],
  lights: ["get_lights", "set_lights", "get_wake_light", "get_scenes", "set_scene"],
  door: ["get_door", "open_door", "close_door", "stop_door"],
  mail: ["get_mail", "get_deliveries"],
  notes: ["Read", "Grep", "Glob", "read_file", "list_folder", "search_files", "find_files", "get_lab_notebook"],
  web: ["look_up", "start_research"],
};

const byTool = new Map<string, UsingId>(Object.entries(table).flatMap(([id, tools]) => tools.map((tool) => [tool, id as UsingId] as const)));
const screenTools: readonly string[] = [...hubWallTools, "open_wall_page_for", "wall_back", "show_cards", "start_slideshow", "control_slideshow", "show_on_wall", "show_on_map", "clear_map", "make_wall_page"];
export const notLooking: readonly string[] = ["ToolSearch", "use_phrase", ...screenTools];

export function usingOf(tool: string): UsingId | null {
  return notLooking.includes(tool) ? null : (byTool.get(tool) ?? "hub");
}

export type UsingBook = { looking(tool: string): boolean; done(tool: string, ok: boolean): boolean; dropped(tool: string): boolean; finish(): boolean; list(): Using[] };

export function usingBook(most = mostUsing): UsingBook {
  let rows: { id: UsingId; open: number; state: UsingState }[] = [];
  const change = (work: () => void): boolean => {
    const was = JSON.stringify(list());
    work();
    return JSON.stringify(list()) !== was;
  };
  const list = (): Using[] => rows.map(({ id, state }) => ({ id, state }));
  const close = (tool: string, end: (row: { id: UsingId; open: number; state: UsingState }) => void) =>
    change(() => {
      const row = rows.find((one) => one.id === usingOf(tool));
      if (row === undefined || row.open === 0) return;
      row.open--;
      end(row);
    });
  return {
    looking: (tool) =>
      change(() => {
        const id = usingOf(tool);
        if (id === null) return;
        const had = rows.find((one) => one.id === id);
        if (had !== undefined) {
          had.open++;
          had.state = "looking";
          return;
        }
        if (rows.length >= most) {
          const old = rows.find((one) => one.state !== "looking");
          if (old === undefined) return;
          rows = rows.filter((one) => one !== old);
        }
        rows.push({ id, open: 1, state: "looking" });
      }),
    done: (tool, ok) =>
      close(tool, (row) => {
        if (row.open === 0) row.state = ok ? "done" : "failed";
      }),
    dropped: (tool) =>
      close(tool, (row) => {
        if (row.open === 0) rows = rows.filter((one) => one !== row);
      }),
    finish: () => change(() => (rows = rows.filter((one) => one.state !== "looking"))),
    list,
  };
}
