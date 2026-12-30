import { createCircuitGate, type CircuitGate } from "./circuit-tools.js";
import { looksLikeAddress } from "./hub-tools.js";
import { ownWordsTools } from "./look-up-tool.js";
import type { PcGate } from "./pc-tools.js";

export const buttonMayTools: readonly string[] = [
  "set_lights",
  "set_scene",
  "spotify_play",
  "spotify_pause",
  "spotify_next",
  "spotify_previous",
  "spotify_seek",
  "spotify_volume",
  "spotify_shuffle",
  "spotify_repeat",
  "spotify_queue_add",
  "set_reminder",
  "snooze_reminder",
  "set_countdown",
  "scan_library",
  "start_robot_run",
  "stop_robot_run",
  "open_wall_page",
  "open_wall_page_for",
  "wall_back",
  "show_library_title",
  "show_station_board",
  "show_train_run",
  "show_journeys",
  "show_train_lines",
  "show_robot_run",
  "start_slideshow",
  "control_slideshow",
];

export const buttonNever = {
  "doors, and the printer": ["open_door", "close_door", "stop_door", "pause_print", "stop_print", "set_printer_light", "design_model"],
  "restarts, updates, settings and jobs on the server": ["restart_apps", "update_container", "run_chore"],
  "deleting, removing or forgetting, and downloads": ["remove_from_list", "clear_list", "cancel_reminder", "cancel_countdown", "cancel_watcher", "remove_routine", "clear_leave_plan", "clear_map", "stop_download", "start_download"],
  "spending, orders, and anything that leaves the server": ["look_for_deals", "request_media", "send_to_phone", "look_up", "make_wall_page", "start_research", "make_film", "spotify_playlist_add", "spotify_save"],
  "what acts later by itself": ["set_later", "add_watcher", "watch_train", "accept_pattern", "offer_pattern", "save_routine", "set_leave_plan", "end_morning", "snooze_morning"],
  "changes to what he's made or keeps": ["change_circuit", "change_pc_build", "change_studio_design", "show_studio_design", "start_gadget", "open_build_guide", "save_room_layout", "add_to_project", "add_to_list", "add_to_print_list", "note_score", "set_deckbuilder_card"],
  "what other people see, hear or chose": ["party_playing", "party_skip_vote", "spotify_transfer", "stop_phone_ring", "show_cards", "show_on_wall", "show_on_map"],
  "a title he can only find by reading words from outside": ["play_library"],
  "a set phrase, which could be any of these": ["use_phrase"],
} as const;
export const buttonNeverTools: readonly string[] = Object.values(buttonNever).flat();

export const othersWordsTools: readonly string[] = ["get_spotify_search", "get_spotify_playing"];
export const houseWordsTools: readonly string[] = ["get_scenes", "get_lights", "get_robot", "get_robot_run", "get_library"];

export function buttonMay(tool: string, input: unknown): boolean {
  if (!buttonMayTools.includes(tool) || buttonNeverTools.includes(tool)) return false;
  if (tool !== "set_reminder") return true;
  const text = typeof input === "object" && input !== null ? (input as Record<string, unknown>).text : undefined;
  return typeof text === "string" && !looksLikeAddress(text);
}

export function houseWords(tool: string): boolean {
  return !othersWordsTools.includes(tool) && (buttonMayTools.includes(tool) || houseWordsTools.includes(tool) || ownWordsTools.includes(tool));
}

export function buttonGateOn(pc: PcGate): Pick<CircuitGate, "asks"> {
  const gate = createCircuitGate();
  const { spoke, saw, fresh } = pc;
  pc.spoke = (own) => {
    spoke(own);
    gate.spoke(own);
  };
  pc.saw = (tool) => {
    saw(tool);
    gate.saw(tool !== undefined && houseWords(tool) ? "get_circuit" : tool);
  };
  pc.fresh = (startOutside) => {
    fresh(startOutside);
    gate.fresh(startOutside);
  };
  return { asks: () => gate.asks() };
}
