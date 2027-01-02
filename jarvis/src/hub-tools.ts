import { existsSync } from "node:fs";
import type { MusicYes } from "./config.js";
import { hiddenCharacters, questionCap } from "./look-up.js";
import { tidy } from "./session-notes.js";
import { deliveriesReadTools } from "./deliveries.js";
import { countdownActionTools, countdownCancelText, countdownNoYesTools, countdownReadTools } from "./countdown-tools.js";
import { trainShareReadTools } from "./train-share-tools.js";
import { looksLikeAddress, lureText } from "./lure.js";
import { phoneInboxActionTools, sendToPhoneText } from "./phone-inbox-tools.js";

export { looksLikeAddress, lureText };
import { listedAsk, clearListText, removeFromListText, listActionTools, listNoYesTools, listReadTools, type ListedAsk } from "./list-tools.js";
import { changeCircuitText, circuitNoYesTools, circuitReadTools, type CircuitGate } from "./circuit-tools.js";
import { fiveASideNoYesTools, fiveASideReadTools } from "./five-a-side-tools.js";
import { designNeverTools, designReadTools, modelsReadTools, printListNoYesTools, printListReadTools } from "./print-list-tools.js";
import { printerNoYesTools, printerReadTools, printerYesTools } from "./printer-tools.js";
import { changePcBuildText, pcNoYesTools, type PcGate } from "./pc-tools.js";
import { changeStudioDesignText, forgeNoYesTools, showStudioDesignText, type ForgeGate } from "./forge-tools.js";
import { lightNoYesTools, lightReadTools } from "./lights-tools.js";
import { sceneActionTools, sceneReadTools, setSceneText } from "./scene-tools.js";
import { restartActionTools, restartReadTools, restartText } from "./restart-tools.js";
import { doorActionTools, doorNoYesTools, doorQuestions, doorReadTools } from "./door-tools.js";
import { robotQuestions, robotsActionTools, robotsReadTools, robotsWallTools, startRobotRunText } from "./robots-tools.js";
import { sensorReadTools } from "./sensors-tools.js";
import { filamentReadTools } from "./filament-tools.js";
import { workshopLogReadTools } from "./workshop-log-tools.js";
import { trainReadTools, trainWallTools } from "./train-tools.js";
import { makingNoYesTools, makingReadTools } from "./making-tools.js";
import { trainWatchActionTools, trainWatchText } from "./train-watch-tools.js";
import { railRadarReadTools } from "./rail-radar-tools.js";
import { clearLeavePlanText, leavePlanActionTools, leavePlanReadTools, setLeavePlanText } from "./leave-plan-tools.js";
import { gadgetStudioNoYesTools, startGadgetText } from "./gadget-studio-tools.js";
import { trainLinesReadTools, trainLinesWallTools } from "./train-lines-tools.js";

export const hubServerFile = "/mcp/dist/server.js";
export const hubServerName = "hub";
export const hubToolPrefix = `mcp__${hubServerName}__`;

export const hubMusicReadTools = ["get_spotify_playing", "get_spotify_devices", "get_spotify_queue", "get_spotify_search", "get_spotify_playlists"];
export const hubMusicControls = ["spotify_play", "spotify_pause", "spotify_next", "spotify_previous", "spotify_seek", "spotify_volume", "spotify_shuffle", "spotify_repeat", "spotify_queue_add", "spotify_transfer", "party_skip_vote"];
export const hubMusicChanges = ["spotify_playlist_add", "spotify_save"];
export const hubReadTools = ["get_status", "get_build_guide", "bench_ask", "get_alerts", "get_features", "get_downloads", "get_library", "get_wifi_reconnects", "get_backup", "get_watchers", "get_expiries", "get_doctor", "get_mode", "get_held_notifications", "get_reminders", "get_chore", "get_nightly_tests", "get_sessions", "get_events", "get_network", "get_containers", "get_memory_watch", "get_monitors", "get_updates", "get_backup_drill", "get_mission", "get_spend", "get_explanation", "get_timings", "get_phrases", "get_last_patch", "get_roadmap", "get_routines", "search_hub", "get_patterns", "get_app_opens", "get_dog_log", "get_house_sounds", "get_parts", "get_tvs", "get_goodnight", "get_office_days", "get_leave_nudge", "get_media", "search_media", "get_deal_status", "get_deal_searches", "get_deal_page", "get_catch_up", "get_github", "get_devices", "get_explorer", "get_xbox", "get_projects", "get_house_map", "get_room_twin", "get_deal_matches", "get_deal_listing", "get_deal_hidden", "get_forecast", "get_forecast_compare", "get_forecast_here", "get_image_updates", "get_sky", "get_steam", "get_play_time", "get_friends_online", "get_calendar", "get_mail", ...deliveriesReadTools, ...listReadTools, ...printListReadTools, ...fiveASideReadTools, ...printerReadTools, ...circuitReadTools, "get_pc_build", "get_studio_design", "get_page_sets", "get_wall_pin", "get_lockdown", "get_trams", "get_planes", "get_bins", "get_city_growth", "get_library_shelves", "search_library", "get_library_title", "get_youtube", "search_youtube", "get_football", "get_connections", "get_personal_data", "get_commute", "get_recap", "get_wrapped", "get_diagnostics", "get_lab_notebook", "get_party", "get_station_board", ...countdownReadTools, "get_screens", "get_tram_radar", ...trainReadTools, ...trainShareReadTools, ...railRadarReadTools, ...leavePlanReadTools, ...trainLinesReadTools, ...lightReadTools, ...sceneReadTools, ...doorReadTools, ...restartReadTools, ...modelsReadTools, ...sensorReadTools, ...filamentReadTools, ...workshopLogReadTools, ...designReadTools, ...makingReadTools, ...hubMusicReadTools, ...robotsReadTools, "get_flights", "get_drives", "get_drive_mode"];
export const hubActionTools = ["scan_library", "stop_download", "start_download", "add_watcher", "cancel_watcher", "cancel_reminder", "run_chore", "request_media", "accept_pattern", "update_container", "play_library", "save_room_layout", ...countdownActionTools, ...phoneInboxActionTools, ...listActionTools, ...trainWatchActionTools, ...leavePlanActionTools, ...hubMusicControls, ...hubMusicChanges, "save_routine", "remove_routine", ...sceneActionTools, ...doorActionTools, ...restartActionTools, ...robotsActionTools, ...printerYesTools];
export const hubNoYesTools = ["set_reminder", "snooze_reminder", "offer_pattern", "party_playing", ...countdownNoYesTools, "stop_phone_ring", ...listNoYesTools, ...printListNoYesTools, ...fiveASideNoYesTools, ...printerNoYesTools, ...circuitNoYesTools, "open_build_guide", "look_for_deals", "change_pc_build", "change_studio_design", "show_studio_design", ...lightNoYesTools, ...doorNoYesTools, ...makingNoYesTools, ...gadgetStudioNoYesTools];
export const hubWallTools = ["open_wall_page", "show_library_title", "show_station_board", ...trainWallTools, ...trainLinesWallTools, ...robotsWallTools];
export const hubDeckbuilderTools = ["get_deckbuilder", "get_deckbuilder_run"];
export const hubNeverTools = ["set_deckbuilder_card", ...designNeverTools];
export const hubBuiltTools = ["show_cards"];
export const hubSlideshowTools = ["start_slideshow", "control_slideshow"];
export const hubVoiceMoreTools = ["open_wall_page_for", "wall_back"];
export const hubPlacesTools = ["get_places", "get_day_map"];
export const hubCanvasTools = ["show_on_wall", "get_wall_answers"];
export const hubMapTools = ["show_on_map", "clear_map"];
export const hubMorningTools = ["end_morning", "snooze_morning"];
export const hubLaterTools = ["set_later"];
export const defaultMusicYes: MusicYes = "changes";
export const notDoneNote = "Phil didn't say yes, so it wasn't done";
export const hubApiUrl = "http://api:3000";
export const lookupMs = 5_000;
export const nameLimit = 80;
export const noTorrentError = "No torrent with that hash";
export const typeYes = "Type yes to let him, or anything else to stop it";
export const mostPhoneQuestion = 1500;

export type HubServer = { command: string; args: string[]; token: string; actions?: boolean; musicYes?: MusicYes; reminderYes?: boolean; wallPages?: boolean; builtPages?: boolean; pageSets?: boolean; voiceMore?: boolean; lockdown?: boolean; deckbuilder?: boolean; places?: boolean; canvas?: boolean; mapMarks?: boolean; morning?: boolean; doorClose?: boolean; later?: boolean; circuitGate?: Pick<CircuitGate, "asks" | "saw">; pcGate?: Pick<PcGate, "asks" | "saw">; forgeGate?: ForgeGate };

export function hubServerFor(token: string, actions = false, file = hubServerFile, musicYes: MusicYes = defaultMusicYes): HubServer {
  return { command: process.execPath, args: [file], token, actions, musicYes };
}

export function actionsEnv(server: HubServer): Record<string, string> {
  return { MCP_ACTIONS: server.actions === true ? "on" : "off", MCP_HIDE_OFF: "on", ...(server.lockdown === true ? { MCP_LOCKDOWN: "on" } : {}), ...(server.wallPages === true ? { MCP_WALL_PAGES: "on", ...(server.builtPages === true ? { MCP_BUILT_PAGES: "on" } : {}), ...(server.pageSets === true ? { MCP_PAGE_SETS: "on" } : {}), ...(server.voiceMore === true ? { MCP_VOICE_MORE: "on" } : {}), ...(server.mapMarks === true ? { MCP_MAP_MARKS: "on" } : {}) } : {}), ...(server.places === true ? { MCP_PLACES: "on" } : {}), ...(server.canvas === true ? { MCP_CANVAS: "jarvis" } : {}), ...(server.morning === true ? { MCP_MORNING: "on" } : {}), ...(server.actions === true && server.doorClose === true ? { MCP_DOOR_CLOSE: "on" } : {}) };
}

export function hubServerEnv(server: HubServer): Record<string, string> {
  return { API_TOKEN: server.token, ...actionsEnv(server) };
}

export function hubWallToolsFor(server: Pick<HubServer, "wallPages" | "builtPages" | "pageSets" | "voiceMore" | "mapMarks">): string[] {
  return server.wallPages === true ? [...hubWallTools, ...(server.builtPages === true ? hubBuiltTools : []), ...(server.pageSets === true ? hubSlideshowTools : []), ...(server.voiceMore === true ? hubVoiceMoreTools : []), ...(server.mapMarks === true ? hubMapTools : [])] : [];
}

export function hubSwitchedReadTools(server: Pick<HubServer, "deckbuilder" | "canvas">): string[] {
  return [...(server.deckbuilder === true ? hubDeckbuilderTools : []), ...(server.canvas === true ? hubCanvasTools : [])];
}

export function allowedHubTools(server: HubServer): string[] {
  const reads = [...hubReadTools, ...hubSwitchedReadTools(server), ...[...hubWallToolsFor(server)], ...(server.places === true ? hubPlacesTools : []), ...(server.morning === true ? hubMorningTools : [])];
  return server.actions === true ? [...reads, ...hubNoYesTools, ...hubActionTools, ...(server.later === true ? hubLaterTools : [])] : reads;
}

export const toolSearch = "ToolSearch";
export const hubFirstTools = ["get_status", "get_alerts", "get_downloads", "get_calendar", "get_forecast", "get_office_days", "get_reminders", "set_reminder", "cancel_reminder", "get_lists", "add_to_list", "open_wall_page", "wall_back", "spotify_play", "get_spotify_search", "run_chore"];

export function firstHubTools(server: HubServer): string[] {
  const allowed = allowedHubTools(server);
  return hubFirstTools.filter((tool) => allowed.includes(tool));
}

export function isHubAction(name: string): boolean {
  return hubActionTools.includes(name);
}

export function reminderLure(input: unknown): string[] {
  const fields = fieldsOf(input);
  const text = typeof fields.text === "string" ? fields.text : "";
  return [
    ...(looksLikeAddress(text) ? ["it has what looks like a web address in it"] : []),
    ...(fields.urgent === true ? ["it's urgent, so it gets through bedtime"] : []),
    ...(typeof fields.repeat === "string" ? [`it repeats ${fields.repeat}`] : []),
  ];
}

export function needsHubYes(server: Pick<HubServer, "musicYes" | "reminderYes" | "circuitGate" | "pcGate" | "forgeGate"> | undefined, name: string, input?: unknown): boolean {
  if (hubLaterTools.includes(name)) return true;
  if (circuitNoYesTools.includes(name)) return server?.circuitGate?.asks() !== false;
  if (pcNoYesTools.includes(name)) return server?.pcGate?.asks() !== false;
  if (forgeNoYesTools.includes(name)) return server?.forgeGate?.asks() !== false;
  if (gadgetStudioNoYesTools.includes(name)) return server?.forgeGate?.asks() !== false;
  if (name === "set_reminder") return server?.reminderYes === true && reminderLure(input).length > 0;
  if (sceneActionTools.includes(name)) return (server?.musicYes ?? defaultMusicYes) === "all";
  if (!isHubAction(name)) return false;
  return !hubMusicControls.includes(name) || (server?.musicYes ?? defaultMusicYes) === "all";
}

const deviceIdPattern = /^[A-Za-z0-9_-]{1,128}$/;
const musicUriPattern = /^spotify:(track|episode|album|artist|playlist|show):[A-Za-z0-9]{22}$/;
const musicKinds: Record<string, string> = { track: "the track", episode: "the episode", album: "the album", artist: "music by the artist", playlist: "the playlist", show: "the show" };

function fieldsOf(input: unknown): Record<string, unknown> {
  return typeof input === "object" && input !== null && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
}

function musicThing(uri: unknown): string | null {
  if (typeof uri !== "string" || !musicUriPattern.test(uri)) return null;
  const [, kind] = uri.split(":");
  return `${musicKinds[kind]} ${uri}`;
}

function onDevice(input: unknown): string {
  const device = fieldsOf(input).device;
  if (device === undefined) return "";
  return typeof device === "string" && deviceIdPattern.test(device) ? ` on the device whose id starts ${device.slice(0, 8)}` : " on a device the hub won't accept";
}

function minutes(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function counted(items: unknown, one: string, most: number): string | null {
  if (!Array.isArray(items) || items.length === 0 || items.length > most || !items.every((item) => typeof item === "string" && musicUriPattern.test(item))) return null;
  return items.length === 1 ? `1 ${one}` : `${items.length} ${one}s`;
}

export function musicText(name: string, input: unknown): string | null {
  const fields = fieldsOf(input);
  const where = onDevice(input);
  const whole = (value: unknown, lowest: number, highest: number) => typeof value === "number" && Number.isInteger(value) && value >= lowest && value <= highest;
  switch (name) {
    case "spotify_play":
      if (fields.uri === undefined) return `carry on playing Spotify${where}`;
      return musicThing(fields.uri) === null ? null : `play ${musicThing(fields.uri)} on Spotify${where}`;
    case "spotify_pause":
      return `pause Spotify${where}`;
    case "spotify_next":
      return `skip to the next track${where}`;
    case "spotify_previous":
      return `go back to the previous track${where}`;
    case "spotify_seek":
      return whole(fields.positionMs, 0, 86_400_000) ? `jump to ${minutes(fields.positionMs as number)} in what's playing${where}` : null;
    case "spotify_volume":
      return whole(fields.percent, 0, 100) ? `set Spotify's volume to ${String(fields.percent)}%${where}` : null;
    case "spotify_shuffle":
      return typeof fields.on === "boolean" ? `turn shuffle ${fields.on ? "on" : "off"}${where}` : null;
    case "spotify_repeat":
      return fields.mode === "off" || fields.mode === "track" || fields.mode === "context" ? `set repeat to ${fields.mode === "off" ? "off" : fields.mode === "track" ? "this track" : "the album or playlist"}${where}` : null;
    case "spotify_queue_add":
      return musicThing(fields.uri) === null ? null : `add ${musicThing(fields.uri)} to the queue${where}`;
    case "spotify_transfer": {
      const device = fields.device;
      return typeof device === "string" && deviceIdPattern.test(device) ? `move the music to the device whose id starts ${device.slice(0, 8)}${fields.play === true ? " and play it there" : ""}` : null;
    }
    case "spotify_playlist_add": {
      const what = counted(fields.uris, "track or episode", 100);
      return what === null || typeof fields.playlist !== "string" || !/^[A-Za-z0-9]{22}$/.test(fields.playlist) ? null : `add ${what} to your playlist ${fields.playlist}`;
    }
    case "spotify_save": {
      const what = counted(fields.uris, "item", 40);
      return what === null ? null : `save ${what} to your Spotify library`;
    }
    default:
      return null;
  }
}

function download(input: unknown): string {
  const hash = typeof input === "object" && input !== null ? (input as Record<string, unknown>).hash : undefined;
  if (typeof hash !== "string" || !/^[0-9a-f]+$/i.test(hash)) return "a download";
  return hash.length > 8 ? `the download whose hash starts ${hash.slice(0, 8)}` : `the download ${hash}`;
}

const watchedServices: Record<string, string> = { qbittorrent: "qBittorrent", jellyfin: "Jellyfin" };

export function watchText(input: unknown): string | null {
  const fields = typeof input === "object" && input !== null && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
  const whole = (value: unknown, lowest: number, highest: number) => typeof value === "number" && Number.isInteger(value) && value >= lowest && value <= highest;
  if (fields.hours !== undefined && !whole(fields.hours, 1, 168)) return null;
  const own: Record<string, string> = { "download-finished": "name", "disk-free-below": "percent", "service-answering": "service" };
  if (typeof fields.kind !== "string" || !Object.hasOwn(own, fields.kind) || Object.keys(fields).some((key) => key !== "kind" && key !== "hours" && key !== "then" && key !== own[fields.kind as string])) return null;
  if (fields.then !== undefined && (typeof fields.then !== "string" || fields.then.trim() === "")) return null;
  const hours = typeof fields.hours === "number" ? fields.hours : 24;
  const span = hours === 1 ? "an hour" : `${hours} hours`;
  let what: string | null = null;
  if (fields.kind === "download-finished" && typeof fields.name === "string" && /^[A-Za-z0-9'\-.,()&/+:_]+( [A-Za-z0-9'\-.,()&/+:_]+)*$/.test(fields.name) && fields.name.length >= 2 && fields.name.length <= 40) what = `a download matching "${fields.name}" to finish`;
  if (fields.kind === "disk-free-below" && whole(fields.percent, 1, 99)) what = `free disk space to fall below ${String(fields.percent)}%`;
  if (fields.kind === "service-answering" && typeof fields.service === "string" && Object.hasOwn(watchedServices, fields.service)) what = `${watchedServices[fields.service]} to answer`;
  if (what === null) return null;
  const then = typeof fields.then === "string" ? `, then do this, by asking Claude when it happens, with the usual yes rules: \u201c${[...fields.then.replace(/\s+/g, " ").trim()].slice(0, 200).join("").replace(new RegExp(hiddenCharacters.source, "gu"), "\ufffd")}\u201d${looksLikeAddress(fields.then) ? ". Asking with care: it has what looks like a web address in it" : ""}` : "";
  return `watch for ${what}, for up to ${span}, and tell your phone once when it happens${then}`;
}

export const switchesOnByHand = ["CHORES", "SESSIONS", "TALK", "PROJECTOR", "SWITCHES"];

export function deskOnly(name: string, input: unknown): string | null {
  const job = name === "run_chore" && typeof input === "object" && input !== null ? (input as Record<string, unknown>).job : undefined;
  const flip = typeof job === "string" ? /^switch-on-([a-z-]{2,30})$/.exec(job) : null;
  const key = flip === null ? "" : flip[1].toUpperCase().replace(/-/g, "_");
  return switchesOnByHand.includes(key) ? `Phil wasn't asked and nothing changed: the hub never switches ${key} on from a chore, so a yes would only be refused. Tell him it has to be done at the desk: ${key} is only switched on in api/.env on the server` : null;
}

const choreText: Record<string, string> = {
  "rebuild-api": "rebuild the API and restart it",
  "run-tests": "run the hub's tests in throwaway containers",
  "pull-images": "download newer images for the services, without restarting anything",
};

function chore(input: unknown): string {
  const job = typeof input === "object" && input !== null ? (input as Record<string, unknown>).job : undefined;
  if (typeof job === "string" && Object.hasOwn(choreText, job)) return `${choreText[job]} (the ${job} chore)`;
  const session = typeof job === "string" ? /^session-(start|stop)-([a-z0-9-]{1,20})$/.exec(job) : null;
  if (session !== null) return `${session[1]} the Claude Code session ${session[2]}`;
  const flip = typeof job === "string" ? /^switch-(on|off)-([a-z-]{2,30})$/.exec(job) : null;
  const key = flip === null ? "" : flip[2].toUpperCase().replace(/-/g, "_");
  if (flip !== null && flip[1] === "on" && switchesOnByHand.includes(key)) return `switch the hub's ${key} on, but the hub will refuse: ${key} is only switched on in api/.env on the server`;
  if (flip !== null) return `switch the hub's ${key} ${flip[1]}, editing api/.env and restarting the API`;
  return "run a chore the runner won't accept";
}

export const imageServices = ["adguard", "homepage", "jellyfin", "qbittorrent", "prowlarr", "sonarr", "radarr", "byparr", "seerr"];

function container(input: unknown, pinned = false): string {
  const service = fieldsOf(input).service;
  if (typeof service !== "string" || !imageServices.includes(service)) return "update a container the hub won't accept";
  if (pinned) return `update the ${service} container, but its image is pinned by digest, so the hub will refuse and nothing changes: the pin has to be moved by hand to update it (README, "Pinned images")`;
  return `update the ${service} container to its newest image, which restarts it (the update-${service} chore)`;
}

export type PinnedLookup = (service: string, signal: AbortSignal) => Promise<boolean | null>;

export async function lookUpPinned(service: string, token: string, signal: AbortSignal, url = hubApiUrl): Promise<boolean | null> {
  const response = await fetch(`${url}/image-updates`, { headers: { Authorization: `Bearer ${token}` }, redirect: "error", signal });
  if (!response.ok) return null;
  const images = fieldsOf(await response.json().catch(() => null)).images;
  const row = Array.isArray(images) ? images.map(fieldsOf).find((one) => one.service === service) : undefined;
  return typeof row?.pinned === "boolean" ? row.pinned : null;
}

function reminderId(input: unknown): string {
  const id = typeof input === "object" && input !== null ? (input as Record<string, unknown>).id : undefined;
  return typeof id === "string" && /^[0-9a-f]{8}$/.test(id) ? `the reminder ${id}` : "a reminder";
}

export function patternText(input: unknown): string {
  const key = fieldsOf(input).key;
  if (key === "bedtime") return "do what he offered: switch to bedtime every night by itself, at the time the hub found, on a timer you can cancel";
  if (key === "trains") return "do what he offered: set a reminder on your train days, 10 minutes before your train reminder, to leave a bit earlier";
  if (key === "backup") return "do what he offered: set a reminder for 10:00 to look at the backup";
  const snooze = typeof key === "string" ? /^snooze-([0-9a-f]{8})$/.exec(key) : null;
  if (snooze !== null) return `do what he offered: move the reminder ${snooze[1]} you keep snoozing to tomorrow, or a repeating one to its next time`;
  return "do something for a pattern the hub won't accept";
}

export function roomLayoutText(input: unknown): string {
  const { name, replace } = fieldsOf(input);
  const called = typeof name === "string" && name.trim() !== "" && name.length <= 32 ? ` called "${shownName(name)}"` : "";
  const which = typeof replace === "string" && /^[0-9a-f]{8}$/.test(replace) ? `change his draft ${replace} in the 3D room into a draft layout${called}` : `save a draft layout${called} in the 3D room`;
  return `${which}, which only you see in the hub app and doesn't change how the room is now`;
}

function watcherId(input: unknown): string {
  const id = typeof input === "object" && input !== null ? (input as Record<string, unknown>).id : undefined;
  return typeof id === "string" && /^[0-9a-f]{8}$/.test(id) ? `the watcher ${id}` : "a watcher";
}

const mediaFields = ["mediaId", "kind", "title", "year"];
export const mediaStraightAway = "Seerr approves it itself, so it starts downloading straight away.";

export type MediaAsk = { mediaId: number; kind: "film" | "series"; title?: string; year?: number };
export type MediaFound = { kind: "film" | "series"; mediaId: number; title: string; year: number | null; status: string };
export type MediaLookup = (kind: MediaAsk["kind"], mediaId: number, signal: AbortSignal) => Promise<MediaFound>;

export function mediaAsk(input: unknown): MediaAsk | null {
  const fields = fieldsOf(input);
  if (Object.keys(fields).some((key) => !mediaFields.includes(key))) return null;
  const { mediaId, kind, title, year } = fields;
  if (typeof mediaId !== "number" || !Number.isInteger(mediaId) || mediaId < 1 || mediaId > 999_999_999) return null;
  if (kind !== "film" && kind !== "series") return null;
  if (title !== undefined && (typeof title !== "string" || title.length < 1 || title.length > 80)) return null;
  if (year !== undefined && (typeof year !== "number" || !Number.isInteger(year) || year < 1870 || year > 2100)) return null;
  return { mediaId, kind, ...(typeof title === "string" ? { title } : {}), ...(typeof year === "number" ? { year } : {}) };
}

function sameName(one: string, other: string): boolean {
  return shownName(one).toLowerCase() === shownName(other).toLowerCase();
}

export function mediaQuestion(asked: MediaAsk, found: MediaFound | null): string {
  const seasons = asked.kind === "series" ? "every season of " : "";
  const given = asked.title === undefined ? "" : shownName(asked.title);
  let what: string;
  let called = "";
  if (found === null) {
    what = `${seasons}Seerr's item ${String(asked.mediaId)}, a ${asked.kind} (its title couldn't be checked)`;
    if (given !== "") called = ` Jarvis called it "${given}", but that couldn't be checked.`;
  } else {
    const when = found.year === null ? " (no year listed)" : ` (${String(found.year)})`;
    what = `${seasons}the ${asked.kind} "${shownName(found.title)}"${when}`;
    if (given !== "" && !sameName(given, found.title)) called = ` Jarvis called it "${given}".`;
  }
  return `Jarvis wants Seerr to get ${what}. ${mediaStraightAway}${called} ${typeYes}`;
}

export function mediaText(input: unknown): string | null {
  const asked = mediaAsk(input);
  return asked === null ? null : mediaQuestion(asked, null);
}

export function actionQuestion(name: string, input: unknown): string {
  const what: Record<string, string> = {
    scan_library: "scan the library",
    pause_print: "pause the print",
    stop_print: "stop the print for good, which can't be undone",
    stop_download: `stop ${download(input)}`,
    start_download: `start ${download(input)} again`,
    add_watcher: watchText(input) ?? "add a watcher with details the hub won't accept",
    cancel_watcher: `cancel ${watcherId(input)}`,
    watch_train: trainWatchText(input) ?? "watch a train with details the hub won't accept",
    cancel_reminder: `cancel ${reminderId(input)}`,
    run_chore: chore(input),
    request_media: "ask Seerr for a film or series with details the hub won't accept",
    accept_pattern: patternText(input),
    update_container: container(input),
    restart_apps: restartText(input),
    play_library: libraryPlayText(input),
    save_room_layout: roomLayoutText(input),
    set_scene: setSceneText(input),
    set_leave_plan: setLeavePlanText(input) ?? "set the leave-now nudge with details the hub won't accept",
    clear_leave_plan: clearLeavePlanText(input) ?? "put the leave-now nudge back with details the hub won't accept",
    party_skip_vote: "vote to skip the song playing at the party (once enough votes are in, it skips)",
    make_wall_page: pageAfterOutsideText(input),
    look_up: lookUpAfterOutsideText(input),
    use_phrase: phraseDoesText(input),
    set_reminder: reminderText(input),
    set_later: laterText(input),
    cancel_countdown: countdownCancelText(input),
    save_routine: routineText(input),
    remove_routine: `remove the routine ${routineIdText(input)}`,
    send_to_phone: sendToPhoneText(input),
    remove_from_list: removeFromListText(input),
    clear_list: clearListText(input),
    change_circuit: changeCircuitText(input),
    change_pc_build: changePcBuildText(input),
    change_studio_design: changeStudioDesignText(input),
    show_studio_design: showStudioDesignText,
    start_gadget: startGadgetText(input),
    ...doorQuestions,
    start_robot_run: startRobotRunText(input),
    ...robotQuestions,
  };
  if (name === "request_media") {
    const question = mediaText(input);
    if (question !== null) return question;
  }
  const music = name.startsWith("spotify_") ? (musicText(name, input) ?? "change Spotify with details the hub won't accept") : undefined;
  return `Jarvis wants to ${what[name] ?? music ?? `use ${name}`}. ${typeYes}`;
}

export const phraseDoesMost = 400;

export function phraseDoesText(input: unknown): string {
  const does = fieldsOf(input).does;
  return typeof does === "string" ? [...does.replace(/\s+/g, " ").trim()].slice(0, phraseDoesMost).join("").replace(new RegExp(hiddenCharacters.source, "gu"), "\ufffd") : "do something it won't say";
}

export function reminderText(input: unknown): string {
  const fields = fieldsOf(input);
  const text = typeof fields.text === "string" ? `\u201c${[...fields.text.replace(/\s+/g, " ").trim()].slice(0, 200).join("").replace(new RegExp(hiddenCharacters.source, "gu"), "\ufffd")}\u201d` : "with no words";
  const why = reminderLure(input);
  const when = fields.wait === "office" ? " for your next office day" : fields.wait === "home" ? " for when you get home" : typeof fields.at === "string" && Number.isFinite(Date.parse(fields.at)) ? ` for ${laterClock(new Date(Date.parse(fields.at)))}` : "";
  return `set a reminder${when} that will reach your phone as ${text}${why.length === 0 ? "" : `. Asking because ${why.join(", and ")}`}`;
}

export function routineText(input: unknown): string {
  const fields = fieldsOf(input);
  const clean = (text: string) => `\u201c${[...text.replace(/\s+/g, " ").trim()].slice(0, 100).join("").replace(new RegExp(hiddenCharacters.source, "gu"), "\ufffd")}\u201d`;
  const steps = Array.isArray(fields.steps) && fields.steps.length >= 1 && fields.steps.length <= 5 && fields.steps.every((step) => typeof step === "string") ? (fields.steps as string[]) : null;
  if (typeof fields.name !== "string" || steps === null) return "save a routine with details the hub won't accept";
  return `save the routine ${clean(fields.name)}: when you say it in the room, I do each of these in turn, as if you'd said it: ${steps.map(clean).join(", then ")}`;
}

function routineIdText(input: unknown): string {
  const id = fieldsOf(input).id;
  return typeof id === "string" && /^[0-9a-f]{8}$/.test(id) ? `with the id ${id} (from get_routines)` : "with an id the hub won't accept";
}

export function laterText(input: unknown): string {
  const fields = fieldsOf(input);
  const words = typeof fields.request === "string" ? `\u201c${[...fields.request.replace(/\s+/g, " ").trim()].slice(0, 200).join("").replace(new RegExp(hiddenCharacters.source, "gu"), "\ufffd")}\u201d` : "with no words";
  const when = fields.home === true && fields.at === undefined ? "when you get home" : typeof fields.at === "string" && fields.home === undefined && Number.isFinite(Date.parse(fields.at)) ? `at ${laterClock(new Date(Date.parse(fields.at)))}` : "at a time the hub won't accept";
  const lure = typeof fields.request === "string" && looksLikeAddress(fields.request) ? ". Asking with care: it has what looks like a web address in it" : "";
  return `do this later, ${when}, without asking you again unless it needs your yes then: ${words}${lure}`;
}

function laterClock(at: Date): string {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(at).map((part) => [part.type, part.value]));
  return `${parts.hour}:${parts.minute} on ${parts.weekday} ${parts.day} ${parts.month}`;
}

export function lookUpAfterOutsideText(input: unknown): string {
  const question = typeof input === "object" && input !== null ? (input as { question?: unknown }).question : null;
  const shown = typeof question === "string" ? `\u201c${question.replace(/\s+/g, " ").trim().slice(0, questionCap).replace(new RegExp(hiddenCharacters.source, "gu"), "\ufffd")}\u201d` : "with no question";
  return `look this up on the web${fieldsOf(input).quality === "better" ? ", a better look-up on Opus that can take up to a minute and a half" : ""}, after reading something from outside the house in this chat: ${shown}. Those words leave the server`;
}

export type ListedLookup = (asked: ListedAsk, signal: AbortSignal) => Promise<string>;

export async function lookUpListed(asked: ListedAsk, token: string, signal: AbortSignal, url = hubApiUrl): Promise<string> {
  const response = await fetch(`${url}/lists`, { headers: { Authorization: `Bearer ${token}` }, redirect: "error", signal });
  const lists = fieldsOf(await response.json().catch(() => null)).lists;
  if (!response.ok || !Array.isArray(lists)) throw new Error(`The hub replied ${response.status}`);
  const items = lists.map(fieldsOf).find((one) => one.name === asked.list)?.items;
  const text = (Array.isArray(items) ? items : []).map(fieldsOf).find((one) => one.id === asked.id)?.text;
  if (typeof text !== "string" || text.trim() === "") throw new Error("That isn't on the list");
  return text;
}

export type NamedKind = "reminder" | "countdown" | "watcher";
export type Named = { name: string; at: string | null; repeat: string | null; timedSwitch: boolean };
export type NamedLookup = (kind: NamedKind, id: string, signal: AbortSignal) => Promise<Named>;

const namedActions: Readonly<Record<string, NamedKind>> = { cancel_reminder: "reminder", cancel_countdown: "countdown", cancel_watcher: "watcher" };
const namedPaths: Readonly<Record<NamedKind, string>> = { reminder: "reminders", countdown: "countdowns", watcher: "watchers" };
const namedRepeats: Readonly<Record<string, string>> = { daily: "daily", weekdays: "weekday", weekly: "weekly" };
const namedWords: Readonly<Record<NamedKind, string>> = { reminder: "text", countdown: "name", watcher: "what" };

export async function lookUpNamed(kind: NamedKind, id: string, token: string, signal: AbortSignal, url = hubApiUrl): Promise<Named> {
  const response = await fetch(`${url}/${namedPaths[kind]}`, { headers: { Authorization: `Bearer ${token}` }, redirect: "error", signal });
  const all = fieldsOf(await response.json().catch(() => null))[namedPaths[kind]];
  if (!response.ok || !Array.isArray(all)) throw new Error(`The hub replied ${response.status}`);
  const found = all.map(fieldsOf).find((one) => one.id === id);
  const name = found?.[namedWords[kind]];
  if (typeof name !== "string" || name.trim() === "") throw new Error(`The hub has no ${kind} like that`);
  const at = kind === "reminder" ? (found?.snoozedTo ?? found?.at) : null;
  const repeat = kind === "reminder" && typeof found?.repeat === "string" && Object.hasOwn(namedRepeats, found.repeat) ? found.repeat : null;
  return { name, at: typeof at === "string" && Number.isFinite(Date.parse(at)) ? at : null, repeat, timedSwitch: kind === "reminder" && found?.kind === "mode" };
}

function namedText(kind: NamedKind, found: Named): string {
  const clock = found.at === null ? null : laterClock(new Date(Date.parse(found.at)));
  const every = found.repeat === null ? "" : `, every ${namedRepeats[found.repeat]} one for good`;
  const when = clock === null ? every : `${every}, ${every === "" ? "" : "the next "}set for ${clock}`;
  return `cancel the ${found.timedSwitch ? "timed switch" : kind} \u201c${shownName(found.name)}\u201d${when}${kind === "countdown" ? ", so it's gone from the wall and your phone" : ""}`;
}

export type PlayAsk = { itemId: string; sessionId: string; fromStart: boolean };

export function playAsk(input: unknown): PlayAsk | null {
  const fields = fieldsOf(input);
  const item = typeof fields.itemId === "string" && /^[0-9a-f]{32}$/.test(fields.itemId) ? fields.itemId : null;
  const session = typeof fields.sessionId === "string" && /^[0-9A-Za-z-]{8,64}$/.test(fields.sessionId) ? fields.sessionId : null;
  if (item === null || session === null || (fields.fromStart !== undefined && typeof fields.fromStart !== "boolean")) return null;
  return { itemId: item, sessionId: session, fromStart: fields.fromStart === true };
}

export type PlayFound = { title: string | null; year: number | null; device: string | null };

export function playQuestion(asked: PlayAsk, found: PlayFound | null): string {
  const title = found?.title === null || found?.title === undefined || shownName(found.title) === "" ? null : shownName(found.title);
  const device = found?.device === null || found?.device === undefined || shownName(found.device) === "" ? null : shownName(found.device);
  const what = title === null ? `the Jellyfin item whose id starts ${asked.itemId.slice(0, 8)}${found === null ? "" : " (couldn't look up its title)"}` : `"${title}"${found?.year === null || found?.year === undefined ? "" : ` (${String(found.year)})`}`;
  const where = device === null ? `the open Jellyfin app whose id starts ${asked.sessionId.slice(0, 8)}${found === null ? "" : " (couldn't look up its name)"}` : `the Jellyfin app on "${device}"`;
  return `play on ${where}${asked.fromStart ? ", from the start" : ""}: ${what}`;
}

export function libraryPlayText(input: unknown): string {
  const asked = playAsk(input);
  return asked === null ? "play something from your Jellyfin library with details the hub won't accept" : playQuestion(asked, null);
}

export type PlayLookup = (asked: PlayAsk, signal: AbortSignal) => Promise<PlayFound>;

export async function lookUpPlay(asked: PlayAsk, token: string, signal: AbortSignal, url = hubApiUrl): Promise<PlayFound> {
  const headers = { Authorization: `Bearer ${token}` };
  const [titleAnswer, sessionsAnswer] = await Promise.all([
    fetch(`${url}/library/titles/${asked.itemId}`, { headers, redirect: "error", signal }).then(async (response) => (response.ok ? fieldsOf(await response.json().catch(() => null)) : {})).catch(() => ({}) as Record<string, unknown>),
    fetch(`${url}/library/sessions`, { headers, redirect: "error", signal }).then(async (response) => (response.ok ? fieldsOf(await response.json().catch(() => null)) : {})).catch(() => ({}) as Record<string, unknown>),
  ]);
  const title = titleAnswer.id === asked.itemId && typeof titleAnswer.title === "string" && titleAnswer.title.length <= 400 ? titleAnswer.title : null;
  const year = title !== null && typeof titleAnswer.year === "number" && Number.isInteger(titleAnswer.year) && titleAnswer.year >= 1870 && titleAnswer.year <= 2200 ? titleAnswer.year : null;
  const sessions = Array.isArray(sessionsAnswer.sessions) ? sessionsAnswer.sessions : [];
  const session = sessions.map(fieldsOf).find((one) => one.id === asked.sessionId);
  const device = session !== undefined && typeof session.device === "string" && session.device.length <= 400 ? session.device : null;
  return { title, year, device };
}

export type Download = { name: string; percent: number };
export type Lookup = (hash: string, signal: AbortSignal) => Promise<Download | null>;

export function fullHash(input: unknown): string | null {
  const hash = typeof input === "object" && input !== null ? (input as Record<string, unknown>).hash : undefined;
  return typeof hash === "string" && /^[0-9a-f]{40}$/.test(hash) ? hash : null;
}

export function shownName(name: string): string {
  const characters = [...tidy(name).replace(/\s+/g, " ").replace(/["\u201c-\u201f\u2033\u2036\u301d-\u301f\uff02]/g, "'")];
  return characters.length > nameLimit ? `${characters.slice(0, nameLimit - 1).join("").trimEnd()}…` : characters.join("");
}

export async function lookUpDownload(hash: string, token: string, signal: AbortSignal, url = hubApiUrl): Promise<Download | null> {
  const response = await fetch(`${url}/media/downloads/${hash}`, { headers: { Authorization: `Bearer ${token}` }, redirect: "error", signal });
  const body: unknown = await response.json().catch(() => null);
  const fields = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
  if (response.status === 404 && fields.error === noTorrentError) return null;
  if (!response.ok) throw new Error(`The hub replied ${response.status}`);
  if (typeof fields.name !== "string" || typeof fields.percent !== "number" || fields.hash !== hash) throw new Error("The hub's reply wasn't that download");
  return { name: fields.name, percent: fields.percent };
}

function untilStopped<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(signal.reason);
  return Promise.race([promise, new Promise<never>((_resolve, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true }))]);
}

export async function lookUpMedia(kind: MediaAsk["kind"], mediaId: number, token: string, signal: AbortSignal, url = hubApiUrl): Promise<MediaFound> {
  const response = await fetch(`${url}/media/found/${kind}/${String(mediaId)}`, { headers: { Authorization: `Bearer ${token}` }, redirect: "error", signal });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new Error(`The hub replied ${response.status}`);
  const fields = fieldsOf(body);
  const { title, year, status } = fields;
  if (fields.kind !== kind || fields.mediaId !== mediaId) throw new Error("The hub's reply wasn't that title");
  if (typeof title !== "string" || title.trim() === "" || title.length > nameLimit) throw new Error("The hub's reply had no title");
  if (year !== null && (typeof year !== "number" || !Number.isInteger(year) || year < 1870 || year > 2200)) throw new Error("The hub's reply had an odd year");
  if (typeof status !== "string") throw new Error("The hub's reply had no state");
  return { kind, mediaId, title, year, status };
}

async function withLimit<T>(ask: (signal: AbortSignal) => Promise<T>, signal: AbortSignal | undefined, ms: number): Promise<T | undefined> {
  const limit = new AbortController();
  const timer = setTimeout(() => limit.abort(new Error("The hub didn't answer in time")), ms);
  const stop = signal === undefined ? limit.signal : AbortSignal.any([signal, limit.signal]);
  return untilStopped(ask(stop), stop)
    .catch(() => undefined)
    .finally(() => clearTimeout(timer));
}

export async function describeAction(name: string, input: unknown, lookup: Lookup, signal?: AbortSignal, ms = lookupMs, findMedia?: MediaLookup, findPlay?: PlayLookup, findPinned?: PinnedLookup, findListed?: ListedLookup, findNamed?: NamedLookup): Promise<string> {
  const kind = Object.hasOwn(namedActions, name) ? namedActions[name] : undefined;
  if (kind !== undefined) {
    const id = fieldsOf(input).id;
    if (typeof id !== "string" || !/^[0-9a-f]{8}$/.test(id) || findNamed === undefined) return actionQuestion(name, input);
    const found = await withLimit((stop) => findNamed(kind, id, stop), signal, ms);
    return found === undefined || shownName(found.name) === "" ? actionQuestion(name, input) : `Jarvis wants to ${namedText(kind, found)}. ${typeYes}`;
  }
  if (name === "remove_from_list") {
    const asked = listedAsk(input);
    if (asked === null || findListed === undefined) return actionQuestion(name, input);
    const found = await withLimit((stop) => findListed(asked, stop), signal, ms);
    return `Jarvis wants to ${removeFromListText(input, found === undefined ? null : shownName(found))}. ${typeYes}`;
  }
  if (name === "update_container") {
    const service = fieldsOf(input).service;
    if (typeof service !== "string" || !imageServices.includes(service) || findPinned === undefined) return actionQuestion(name, input);
    const pinned = await withLimit((stop) => findPinned(service, stop), signal, ms);
    return `Jarvis wants to ${container(input, pinned === true)}. ${typeYes}`;
  }
  if (name === "play_library") {
    const asked = playAsk(input);
    if (asked === null || findPlay === undefined) return actionQuestion(name, input);
    const found = await withLimit((stop) => findPlay(asked, stop), signal, ms);
    return `Jarvis wants to ${playQuestion(asked, found ?? { title: null, year: null, device: null })}. ${typeYes}`;
  }
  if (name === "request_media") {
    const asked = mediaAsk(input);
    if (asked === null || findMedia === undefined) return actionQuestion(name, input);
    const found = await withLimit((stop) => findMedia(asked.kind, asked.mediaId, stop), signal, ms);
    const fits = found !== undefined && found.kind === asked.kind && found.mediaId === asked.mediaId && typeof found.title === "string" && shownName(found.title) !== "";
    return mediaQuestion(asked, fits ? found : null);
  }
  if (name !== "stop_download" && name !== "start_download") return actionQuestion(name, input);
  const verb = name === "stop_download" ? "stop" : "start";
  const again = name === "start_download" ? " again" : "";
  const hash = fullHash(input);
  if (hash === null) return `Jarvis wants to ${verb} ${download(input)}${again} (not a full hash, so it can't be looked up). ${typeYes}`;
  const start = hash.slice(0, 8);
  const limit = new AbortController();
  const timer = setTimeout(() => limit.abort(new Error("The hub didn't answer in time")), ms);
  const stop = signal === undefined ? limit.signal : AbortSignal.any([signal, limit.signal]);
  const found = await untilStopped(lookup(hash, stop), stop)
    .catch(() => undefined)
    .finally(() => clearTimeout(timer));
  const what =
    found === undefined
      ? `${verb} the download whose hash starts ${start}${again} (couldn't look up its name)`
      : found === null
        ? `${verb} a download the hub doesn't have (hash starts ${start})`
        : `${verb} the download whose hash starts ${start}${again} (${found.percent}% done), named "${shownName(found.name)}"`;
  return `Jarvis wants to ${what}. ${typeYes}`;
}

export function describeWithHub(token: string): (tool: string, input: unknown, signal: AbortSignal) => Promise<string> {
  return (tool, input, signal) => describeAction(tool, input, (hash, lookupSignal) => lookUpDownload(hash, token, lookupSignal), signal, lookupMs, (kind, mediaId, lookupSignal) => lookUpMedia(kind, mediaId, token, lookupSignal), (asked, lookupSignal) => lookUpPlay(asked, token, lookupSignal), (service, lookupSignal) => lookUpPinned(service, token, lookupSignal), (asked, lookupSignal) => lookUpListed(asked, token, lookupSignal), (kind, id, lookupSignal) => lookUpNamed(kind, id, token, lookupSignal));
}

export function withHubToken(env: Record<string, string | undefined>, hub: HubServer | undefined): Record<string, string | undefined> {
  const { API_TOKEN: _, EARS_TOKEN: _ears, JARVIS_ELEVENLABS_KEY: _voice, ...rest } = env;
  return hub === undefined ? rest : { ...rest, API_TOKEN: hub.token };
}

export function hubNotBuilt(file: string): string {
  return `He has a login for the hub, but the MCP server isn't built: there's no ${file}. Build it with npm ci and npm test in mcp/, as the README says`;
}

export function checkHubServer(file: string, exists: (path: string) => boolean = existsSync): void {
  if (!exists(file)) throw new Error(hubNotBuilt(file));
}

export function hubProblemNote(status: string): string {
  return `The hub's tools didn't load (${status}), so in this chat Jarvis can only read the brain`;
}

export const briefShown = 200;

export function shownStart(text: string): string {
  let start = "";
  for (const character of text) {
    if (start.length + character.length > briefShown) break;
    start += character;
  }
  return start;
}

export function pageAfterOutsideText(input: unknown): string {
  const brief = fieldsOf(input).brief;
  if (typeof brief !== "string") return "have Claude Code make a page for the wall, searching the web, with no brief";
  const whole = brief.replace(/\s+/g, " ").trim();
  const start = shownStart(whole);
  const more = start.length < whole.length;
  return `have Claude Code make a page for the wall${fieldsOf(input).quality === "better" ? ", a better page on Opus that can take up to fifteen minutes" : ""}, searching the web with words from its brief, after reading something from outside the house in this chat. The brief${more ? ` is ${whole.length} characters, and starts` : " is"} \u201c${start.replace(new RegExp(hiddenCharacters.source, "gu"), "\ufffd")}${more ? "\u2026" : ""}\u201d. Those words leave the server`;
}
