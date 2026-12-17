import { switchKeys, type Features } from "../../config.js";
import type { JarvisSwitchesView } from "./switchboard.js";
import type { TimingsSummary } from "../timings/timings.js";

export type PartState = "on" | "off" | "blocked" | "untold";
export type Part = { id: string; state: PartState; value: string | null; blockedBy: string[] };
export type GroupPart = { id: string; name: string; says: string; state: "on" | "off" | "untold" };
export type HowPage = { kind: "how"; told: boolean; ageMs: number | null; steps: Part[]; reach: Part[]; words: Part[]; groups: GroupPart[]; timings?: TimingsSummary | null };
export type HowGroup = { id: string; name: string; says: string; always?: true; switches: readonly string[]; tools: readonly string[] };

type Rule = { id: string; when?: [string, readonly string[]]; value?: [string, readonly string[]]; needs?: string[]; hub?: (keyof Features)[] };

const listening = ["push", "wake"] as const;
const voices = ["kokoro", "piper"] as const;
const onOnly = ["on"] as const;
const onOff = ["on", "off"] as const;

export const stepRules: readonly Rule[] = [
  { id: "mic", when: ["JARVIS_EARS", listening], value: ["JARVIS_EARS", listening] },
  { id: "wake", when: ["JARVIS_EARS", ["wake"]] },
  { id: "stop", when: ["JARVIS_EARS", listening], value: ["JARVIS_TURN_CHECK", onOff] },
  { id: "whisper", when: ["JARVIS_EARS", listening] },
  { id: "words", when: ["JARVIS_EARS", listening] },
  { id: "claude", value: ["JARVIS_ENGINE", ["sdk", "api"]] },
  { id: "sentences", when: ["JARVIS_VOICE", voices], value: ["JARVIS_SPEECH_BUNDLE", onOff] },
  { id: "voice", when: ["JARVIS_VOICE", voices], value: ["JARVIS_VOICE", voices] },
  { id: "speakers", when: ["JARVIS_VOICE", voices], value: ["JARVIS_SPEAKS_ON", ["wall", "both"]] },
];

export const reachRules: readonly Rule[] = [
  { id: "tools", when: ["JARVIS_HUB_TOOLS", onOnly], value: ["JARVIS_HUB_ACTIONS", onOff] },
  { id: "brain" },
  { id: "notes", when: ["JARVIS_SESSION_NOTES", onOnly] },
  { id: "lookups", when: ["JARVIS_WEB", ["ask", "auto"]], value: ["JARVIS_WEB", ["ask", "auto"]] },
  { id: "wall", when: ["JARVIS_WALL", onOnly], needs: ["JARVIS_HUB_TOOLS"], hub: ["wall"] },
  { id: "phone", when: ["JARVIS_PHONE", onOnly], needs: ["JARVIS_HUB_TOOLS", "JARVIS_EARS"], hub: ["talk"] },
  { id: "modes", when: ["JARVIS_MODES", onOnly], needs: ["JARVIS_HUB_TOOLS"], hub: ["modes"] },
  { id: "trains", when: ["JARVIS_TRAIN_ALERTS", onOnly], needs: ["JARVIS_HUB_TOOLS"], hub: ["trainAlerts"] },
  { id: "reminders", when: ["JARVIS_REMINDERS", onOnly], needs: ["JARVIS_HUB_TOOLS"], hub: ["reminders"] },
  { id: "morning", when: ["JARVIS_MORNING", onOnly], needs: ["JARVIS_HUB_TOOLS"], hub: ["morning"] },
  { id: "sessions", when: ["JARVIS_SESSIONS", onOnly], needs: ["JARVIS_HUB_TOOLS"], hub: ["sessions"] },
  { id: "opens", when: ["JARVIS_WALL_PAGES", onOnly], needs: ["JARVIS_HUB_TOOLS"], hub: ["wall"] },
];

export const wordRules: readonly Rule[] = [
  { id: "notes", when: ["JARVIS_HUB_TOOLS", onOnly], needs: ["JARVIS_EARS"], hub: ["memoryUpload"] },
  { id: "phone", when: ["JARVIS_HUB_TOOLS", onOnly], needs: ["JARVIS_EARS"], hub: ["findPhone"] },
  { id: "trains", when: ["JARVIS_HUB_TOOLS", onOnly], needs: ["JARVIS_EARS"], hub: ["trains"] },
  { id: "server", when: ["JARVIS_HUB_TOOLS", onOnly], needs: ["JARVIS_EARS"] },
  { id: "clock", when: ["JARVIS_CLOCK", onOnly], needs: ["JARVIS_EARS"] },
  { id: "lookup", when: ["JARVIS_WEB", ["ask", "auto"]], needs: ["JARVIS_EARS"] },
  { id: "projector", when: ["JARVIS_PROJECTOR", onOnly], needs: ["JARVIS_HUB_TOOLS", "JARVIS_EARS"], hub: ["projector"] },
  { id: "pages", when: ["JARVIS_WALL_PAGES", ["words", "on"]], needs: ["JARVIS_HUB_TOOLS", "JARVIS_EARS"], hub: ["wall"] },
  { id: "modes", when: ["JARVIS_MODES", onOnly], needs: ["JARVIS_HUB_TOOLS", "JARVIS_EARS"], hub: ["modes"] },
  { id: "guest", when: ["JARVIS_GUEST", onOnly], needs: ["JARVIS_EARS"] },
];

export const mostHowGroups = 24;
export const mostGroupName = 24;
export const mostGroupSays = 120;

export const howGroups: readonly HowGroup[] = [
  {
    id: "talking",
    name: "Talking to him",
    says: "Hey Jarvis or the talk button, listening on after an answer, chatting without the wake word, “Jarvis, stop”, your voice",
    switches: ["JARVIS_EARS", "JARVIS_FOLLOW_UP", "JARVIS_NO_FOLLOW_AFTER_FULL", "JARVIS_CONVERSATION", "JARVIS_TURN_CHECK", "JARVIS_INTERRUPT", "JARVIS_VOICES", "JARVIS_CAREFUL_HEARING", "JARVIS_WAKE_WHY", "JARVIS_SPOKEN_YES"],
    tools: [],
  },
  {
    id: "voice",
    name: "His voice",
    says: "Kokoro or Piper, the wall's speaker, a filler while tools run, instant short lines, done sounds, a volume for each sound",
    switches: ["JARVIS_VOICE", "JARVIS_SPEECH_BUNDLE", "JARVIS_SPEAKS_ON", "JARVIS_FILLER", "JARVIS_INSTANT_LINES", "JARVIS_DONE_SOUNDS", "JARVIS_VOLUMES", "JARVIS_VOLUMES_SHOWN"],
    tools: [],
  },
  {
    id: "thinking",
    name: "How he thinks",
    says: "The Agent SDK or the plain API, how hard he works, thinking or not, the cache, a persona, and answers for the ear",
    switches: ["JARVIS_ENGINE", "JARVIS_EFFORT", "JARVIS_SKIP_THINKING", "JARVIS_CACHE", "JARVIS_FRESH_CHAT", "JARVIS_PERSONA", "JARVIS_SPOKEN_STYLE", "JARVIS_SHORT_SPOKEN"],
    tools: [],
  },
  {
    id: "knows",
    name: "What he knows",
    says: "The time, what's on, his intro, your Claude Code notes and digest, what his code said aloud, and what you missed",
    switches: ["JARVIS_CLOCK", "JARVIS_LIVE_FACTS", "JARVIS_INTRO", "JARVIS_SESSION_NOTES", "JARVIS_DIGEST", "JARVIS_SAID_ALOUD", "JARVIS_MISSED"],
    tools: [],
  },
  {
    id: "answers",
    name: "How he answers",
    says: "Asks when you're unclear, says what changed, why he said that, say that again, undo that, and the can't-do list",
    switches: ["JARVIS_ASK_FIRST", "JARVIS_CLOSE_LOOP", "JARVIS_WHY", "JARVIS_SAY_AGAIN", "JARVIS_JOURNAL", "JARVIS_CANT_DO"],
    tools: [],
  },
  {
    id: "brain",
    name: "The brain",
    says: "Always reads your notes; asks you questions to file, and draws the brain on the wall",
    always: true,
    switches: ["JARVIS_BRAIN_QUESTIONS", "JARVIS_WALL_BRAIN"],
    tools: [],
  },
  {
    id: "lookups",
    name: "Looking things up",
    says: "A guarded web helper, asked or by himself, found pages only, quick, better or research, never steered by outside text",
    switches: ["JARVIS_WEB", "JARVIS_WEB_FOUND_ONLY", "JARVIS_BETTER", "JARVIS_WEB_AFTER_OUTSIDE", "JARVIS_RESEARCH"],
    tools: [],
  },
  {
    id: "server",
    name: "The server",
    says: "Health, alerts, downloads, backups, containers, updates, the network and watchers; anything that changes asks your yes",
    switches: ["JARVIS_HUB_TOOLS", "JARVIS_HUB_ACTIONS"],
    tools: ["get_status", "get_alerts", "get_features", "get_downloads", "get_wifi_reconnects", "get_backup", "get_watchers", "get_expiries", "get_doctor", "get_held_notifications", "get_chore", "get_nightly_tests", "get_network", "get_containers", "get_memory_watch", "get_monitors", "get_updates", "get_backup_drill", "get_image_updates", "get_diagnostics", "get_explorer", "get_screens", "get_connections", "get_parts", "get_app_opens", "stop_download", "start_download", "add_watcher", "cancel_watcher", "run_chore", "update_container"],
  },
  {
    id: "time",
    name: "Reminders and later",
    says: "Reminders, countdowns, lists, routines, do it later (always asks first), snooze anything he said, and habits he spots",
    switches: ["JARVIS_REMINDERS", "JARVIS_REMINDER_YES", "JARVIS_LATER", "JARVIS_SNOOZE", "JARVIS_PATTERNS", "JARVIS_ROUTINES", "JARVIS_LISTS"],
    tools: ["get_reminders", "set_reminder", "snooze_reminder", "cancel_reminder", "get_countdowns", "set_countdown", "cancel_countdown", "get_routines", "save_routine", "remove_routine", "set_later", "get_patterns", "offer_pattern", "accept_pattern", "get_lists", "add_to_list", "remove_from_list", "clear_list"],
  },
  {
    id: "day",
    name: "Mornings and the day",
    says: "The morning wake-up, how's my day, the calendar, mail, deliveries, weather and sky, bins, the Sunday recap and goodnight",
    switches: ["JARVIS_MORNING", "JARVIS_MORNING_LISTEN", "JARVIS_DAY_SUMMARY", "JARVIS_BINS", "JARVIS_RECAP_SUNDAY"],
    tools: ["end_morning", "snooze_morning", "get_calendar", "get_mail", "get_deliveries", "get_events", "get_catch_up", "get_forecast", "get_forecast_compare", "get_forecast_here", "get_sky", "get_planes", "get_bins", "get_recap", "get_wrapped", "get_goodnight", "get_football"],
  },
  {
    id: "trains",
    name: "Trains and getting about",
    says: "Train changes, journeys, runs, lines, the radar, disruptions, watching a train, trams, office days, days off and leaving",
    switches: ["JARVIS_TRAIN_ALERTS", "JARVIS_DISRUPTIONS", "JARVIS_OFFICE_DAYS", "JARVIS_DAY_OFF"],
    tools: ["get_train_run", "get_journeys", "get_disruptions", "get_train_share_link", "get_rail_radar", "get_rail_stations", "get_train_lines", "get_station_board", "show_train_run", "show_journeys", "show_train_lines", "show_station_board", "watch_train", "get_trams", "get_tram_radar", "get_commute", "get_office_days", "get_leave_nudge", "get_leave_plan", "set_leave_plan", "clear_leave_plan"],
  },
  {
    id: "map",
    name: "The map and places",
    says: "Places on the wall's map and clearing it, your day's places, how far you can get, the house map and the room",
    switches: ["JARVIS_PLACES"],
    tools: ["show_on_map", "clear_map", "get_places", "get_day_map", "get_reach_map", "get_house_map", "get_room_twin", "save_room_layout"],
  },
  {
    id: "wall",
    name: "The wall",
    says: "What he's doing, live; pages by voice or for a while, slideshows, cards, keeping pages up, music bars, what's showing",
    switches: ["JARVIS_WALL", "JARVIS_WALL_PAGES", "JARVIS_VOICE_MORE", "JARVIS_PAGE_SETS", "JARVIS_PAGE_MOVES", "JARVIS_WALL_PINS", "JARVIS_MUSIC_BARS", "JARVIS_LOOKING_AT", "JARVIS_PAGE_REVIEW"],
    tools: ["open_wall_page", "open_wall_page_for", "wall_back", "show_cards", "start_slideshow", "control_slideshow", "get_page_sets", "get_wall_pin"],
  },
  {
    id: "making",
    name: "Cards and pages",
    says: "Cards you can tap, pages Claude Code writes (web too, like another page), page-making mode, make ideas, your circuits",
    switches: ["JARVIS_CANVAS", "JARVIS_PAGES", "JARVIS_PAGES_WEB", "JARVIS_PAGE_LIKE", "JARVIS_PAGE_MODE", "JARVIS_MAKE_IDEAS"],
    tools: ["show_on_wall", "get_wall_answers", "get_circuit", "change_circuit"],
  },
  {
    id: "phone",
    name: "Your phone",
    says: "Hold to talk, code words after a yes, tap to answer, and “that”: his last answer to the phone, wall or brain",
    switches: ["JARVIS_PHONE", "JARVIS_PHONE_WORDS", "JARVIS_TAP_ANSWERS", "JARVIS_THAT"],
    tools: ["send_to_phone", "stop_phone_ring"],
  },
  {
    id: "house",
    name: "The house",
    says: "Modes, guest mode, lockdown, the projector and TVs, sounds the house hears, the dog log and devices",
    switches: ["JARVIS_MODES", "JARVIS_GUEST", "JARVIS_LOCKDOWN", "JARVIS_PROJECTOR", "JARVIS_TVS", "JARVIS_HOUSE_SOUNDS", "JARVIS_DOG_LOG"],
    tools: ["get_mode", "get_lockdown", "get_tvs", "get_house_sounds", "get_dog_log", "get_devices"],
  },
  {
    id: "music",
    name: "Music and watching",
    says: "Spotify: playing, the queue, playlists and speakers, party votes; the film library, requests and YouTube",
    switches: [],
    tools: ["get_spotify_playing", "get_spotify_devices", "get_spotify_queue", "get_spotify_search", "get_spotify_playlists", "spotify_play", "spotify_pause", "spotify_next", "spotify_previous", "spotify_seek", "spotify_volume", "spotify_shuffle", "spotify_repeat", "spotify_queue_add", "spotify_transfer", "spotify_playlist_add", "spotify_save", "get_party", "party_playing", "party_skip_vote", "get_library", "get_library_shelves", "search_library", "get_library_title", "show_library_title", "scan_library", "play_library", "get_media", "search_media", "request_media", "get_youtube", "search_youtube"],
  },
  {
    id: "games",
    name: "Games and deals",
    says: "Achievements, the deckbuilder, Steam and Xbox, play time, friends online, the city game, and deals he's watching",
    switches: ["JARVIS_ACHIEVEMENTS", "JARVIS_DECKBUILDER"],
    tools: ["get_deckbuilder", "get_deckbuilder_run", "get_deck", "get_steam", "get_xbox", "get_play_time", "get_friends_online", "get_city_growth", "get_deal_status", "get_deal_searches", "get_deal_page", "get_deal_matches", "get_deal_listing", "get_deal_hidden"],
  },
  {
    id: "build",
    name: "Claude Code",
    says: "Waiting sessions, what's new, explaining and teaching a patch, the roadmap, projects, GitHub and what you can say",
    switches: ["JARVIS_SESSIONS", "JARVIS_WHATS_NEW", "JARVIS_EXPLAIN", "JARVIS_TEACH", "JARVIS_PHRASES"],
    tools: ["get_sessions", "get_explanation", "get_last_patch", "get_roadmap", "get_projects", "get_github", "get_lab_notebook", "get_mission", "get_phrases", "search_hub"],
  },
  {
    id: "logs",
    name: "His logs and costs",
    says: "His answer and look-up logs, what he spends, his timings, and what the hub knows about you, each one forgettable",
    switches: ["JARVIS_LOG", "JARVIS_WEB_LOG", "JARVIS_SPEND", "JARVIS_TIMINGS", "JARVIS_PRIVACY", "JARVIS_STAMPS"],
    tools: ["get_spend", "get_timings", "get_personal_data"],
  },
];

function partOf(rule: Rule, switches: Map<string, string> | null, features: Features): Part {
  const raw = rule.value === undefined || switches === null ? undefined : switches.get(rule.value[0]);
  const value = raw !== undefined && rule.value !== undefined && rule.value[1].includes(raw) ? raw : null;
  if (rule.when === undefined) return { id: rule.id, state: "on", value, blockedBy: [] };
  if (switches === null) return { id: rule.id, state: "untold", value: null, blockedBy: [] };
  const own = switches.get(rule.when[0]);
  if (own === undefined || !rule.when[1].includes(own)) return { id: rule.id, state: "off", value, blockedBy: [] };
  const blockedBy = [
    ...(rule.needs ?? []).filter((key) => {
      const needed = switches.get(key);
      return needed === undefined || needed === "off";
    }),
    ...(rule.hub ?? []).filter((name) => features[name] !== true).map((name) => switchKeys[name]),
  ];
  return { id: rule.id, state: blockedBy.length > 0 ? "blocked" : "on", value, blockedBy };
}

function groupOf(group: HowGroup, switches: Map<string, string> | null): GroupPart {
  const shown = { id: group.id, name: group.name, says: group.says };
  if (group.always === true) return { ...shown, state: "on" };
  if (switches === null) return { ...shown, state: "untold" };
  const keys = group.switches.length > 0 ? group.switches : ["JARVIS_HUB_TOOLS"];
  return { ...shown, state: keys.some((key) => (switches.get(key) ?? "off") !== "off") ? "on" : "off" };
}

export function howPage(features: Features, jarvis: JarvisSwitchesView | null, timings?: TimingsSummary | null): HowPage {
  const switches = jarvis === null ? null : new Map(jarvis.switches);
  const parts = (rules: readonly Rule[]) => rules.map((rule) => partOf(rule, switches, features));
  return { kind: "how", told: jarvis !== null, ageMs: jarvis?.ageMs ?? null, steps: parts(stepRules), reach: parts(reachRules), words: parts(wordRules), groups: howGroups.map((group) => groupOf(group, switches)), ...(timings === undefined ? {} : { timings }) };
}
