import type { Config } from "./config.js";
import { errorOf, hubAsk } from "./code-words.js";
import { hubApiUrl } from "./hub-tools.js";

export type AbilityConfig = Pick<Config, "hubActions" | "web" | "pages" | "officeDays" | "dayOff" | "later" | "wallPages" | "teach" | "brainQuestions" | "research" | "phone">;
type Ability = { says: string; hub?: readonly string[]; not?: string; needs?: (config: AbilityConfig) => boolean };

const abilities: readonly Ability[] = [
  { says: "how the server's doing: its health, alerts, backups, updates and what's running" },
  { says: "the weather" },
  { says: "downloads, and asking for films and shows", needs: (config) => config.hubActions },
  { says: "finding something in his library and playing it on the TV", hub: ["library"] },
  { says: "his trains", hub: ["trains"] },
  { says: "any station's departures", hub: ["stationBoards"] },
  { says: "planning a journey and when to leave for it", hub: ["trainJourneys", "leavePlan"] },
  { says: "disruption on his commute and a way round it", hub: ["disruptions"] },
  { says: "his calendar", hub: ["calendar"] },
  { says: "his newest emails, by who sent them and the subject", hub: ["mail"], not: "emailReader" },
  { says: "what matters in his email, searching it and replies he sends himself", hub: ["emailReader"] },
  { says: "deliveries on their way", hub: ["deliveries"] },
  { says: "reminders and timers", hub: ["reminders"] },
  { says: "doing something for him later, at a time or when he's home", hub: ["reminders"], needs: (config) => config.later === true && config.hubActions },
  { says: "telling him when something happens, like a download finishing", hub: ["watchers"], needs: (config) => config.hubActions },
  { says: "shopping and other lists", hub: ["lists"] },
  { says: "bin days", hub: ["bins"] },
  { says: "countdowns", hub: ["countdowns"] },
  { says: "music on Spotify", hub: ["spotify"] },
  { says: "putting pages up on the wall", hub: ["wall"], needs: (config) => config.wallPages !== "off" },
  { says: "a two-minute tour of himself on the wall for visitors, when he says show off", hub: ["showMum"], needs: (config) => config.wallPages !== "off" },
  { says: "making a new page for the wall when he describes one", hub: ["wall"], needs: (config) => config.pages === true },
  { says: "the projector and the TVs", hub: ["projector"] },
  { says: "the lights in his room", hub: ["lights"] },
  { says: "room scenes, one word for the lights, a TV and the music", hub: ["scenes"] },
  { says: "the door of his room, for the dogs", hub: ["door"] },
  { says: "how warm his room is and whether its door or window is open, from his own sensor boards", hub: ["sensors"] },
  { says: "what his test board is reading", hub: ["picoGadgets"] },
  { says: "modes for gaming, coding, bedtime and being away", hub: ["modes"] },
  { says: "office days and days off", needs: (config) => config.officeDays === true || config.dayOff === true },
  { says: "ringing his phone when he's lost it", hub: ["findPhone"] },
  { says: "sending things to his phone", hub: ["phoneInbox"] },
  { says: "routines, several things done by one name, which can start at a time he sets on his phone", hub: ["routines"] },
  { says: "what the deal watcher has found", hub: ["deals"] },
  { says: "his projects and what he was last working on", hub: ["projects", "catchUp"] },
  { says: "his games and who's online", hub: ["playTime"] },
  { says: "the football, without spoilers", hub: ["football"] },
  { says: "party games and the party's playlist", hub: ["party"] },
  { says: "every device on the home network", hub: ["devices"] },
  { says: "searching everything the hub keeps", hub: ["search"] },
  { says: "what the hub knows about him", hub: ["privacy"] },
  { says: "a look back over his day or week", hub: ["recap"] },
  { says: "running the server's own jobs, like its tests", hub: ["chores"], needs: (config) => config.hubActions },
  { says: "which patches are waiting and what went in last, and putting things on his build list" },
  { says: "his print list: things to 3D print, adding to it, reading it and ticking them off as made" },
  { says: "finding a 3D model to print on Printables and showing what he found on the wall and the phone", hub: ["models"] },
  { says: "showing his 3D models on the wall, turning them, and helping him put one together", hub: ["wall"] },
  { says: "a realistic picture or turning film of a model" },
  { says: "walking him through building a board, light strips, the door opener or whatever he's drawn, step by step", not: "benchCamera" },
  { says: "walking him through building a board, light strips or what he's drawn, watching through his phone's camera", hub: ["benchCamera"] },
  { says: "his 3D printer: how a print is doing and when it will be done, its light, and pausing or stopping a print once he's said yes", hub: ["printer"] },
  { says: "driving his robot", hub: ["jarvisDrives"] },
  { says: "how much filament he has left, spool by spool, and which spools are out of the dry box", hub: ["printer"] },
  { says: "his workshop log: what settings and filament he used for a print or a board he built, whether it worked, and which filament has worked best" },
  { says: "watching a print through the camera and pausing it if it has plainly failed", hub: ["printWatch"] },
  { says: "making a film of how something works", hub: ["explainerFilms"] },
  { says: "making a 3D model of a part he knows, like a spacer, free, and changing it" },
  { says: "having Claude design other parts", hub: ["modelDesign"] },
  { says: "teaching him the last patch", needs: (config) => config.teach === true },
  { says: "saving a note to his brain", hub: ["memoryUpload"] },
  { says: "looking at a photo he sends from his phone and answering about it", hub: ["talkPhoto"], needs: (config) => config.phone },
  { says: "listening to him think out loud on his phone for up to ten minutes and sorting it for him", hub: ["talk"], needs: (config) => config.phone },
  { says: "explaining or changing the circuit open on his phone", needs: (config) => config.hubActions },
  { says: "looking something up on the web", needs: (config) => config.web === "auto" },
  { says: "researching something properly in the background", needs: (config) => config.research === true },
];

export function whatHeCanDo(config: AbilityConfig, hub: ReadonlySet<string> | null): string[] {
  return abilities.filter((one) => (one.needs?.(config) ?? true) && (one.hub === undefined || (hub !== null && one.hub.some((name) => hub.has(name)))) && (one.not === undefined || hub?.has(one.not) !== true)).map((one) => one.says);
}

export function abilitiesFact(can: readonly string[]): string {
  return `What you can do for him in this chat, as well as reading his notes and talking about anything at all: ${can.join("; ")}. When he asks what you can do, name three or four that suit the moment, in plain words, and offer more; never read the whole list out. Never say the name of a tool, a setting or a file out loud unless he asks for it.`;
}

export const hubAbilityNames: readonly string[] = [...new Set(abilities.flatMap((one) => one.hub ?? []))];

export async function hubSwitchedOn(token: string, signal: AbortSignal, url = hubApiUrl): Promise<ReadonlySet<string> | null> {
  try {
    const { status, fields } = await hubAsk("/system/features", { headers: { Authorization: `Bearer ${token}` } }, signal, url);
    if (status !== 200) throw new Error(errorOf(fields, status));
    return new Set(hubAbilityNames.filter((name) => fields[name] === true));
  } catch {
    return null;
  }
}
