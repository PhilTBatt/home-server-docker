import type { LookHides } from "../look/look.js";
import { alwaysPrivate, homeTabs, phoneMoment, retiredPages, wallTabs, type HiddenPart, type RetiredPage, type WallTab } from "./tabs.js";

export type WallPage = { id: string; title: string; say: readonly string[]; listed?: false };

export const pageShownMs = 120_000;
export const pageShortestSeconds = 10;
export const pageLongestSeconds = 600;
export const pageHeldLongestMs = 43_200_000;
export const showOffShownMs = 160_000;
export const tinyShownMs = 300_000;
export const driveShownMs = 600_000;
export const mazeShownMs = 180_000;

export function usualShownMs(id: string): number {
  return id === "showoff" ? showOffShownMs : id === "tiny" ? tinyShownMs : id === "drive" ? driveShownMs : id === "maze" ? mazeShownMs : pageShownMs;
}

export function isPageSeconds(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= pageShortestSeconds && value <= pageLongestSeconds;
}

export function shownMsOf(page: { shownMs?: number }): number {
  return page.shownMs ?? pageShownMs;
}
export const pageBys = ["words", "jarvis", "wand"] as const;
export type PageBy = (typeof pageBys)[number];

export const wallPages: readonly WallPage[] = [
  { id: "daymap", title: "Your day", say: ["show me my day", "show me the map of my day", "show me where i've been today"] },
  { id: "calendar", title: "Calendar", say: ["show my calendar", "show me my calendar", "show me the calendar", "put my calendar on the wall", "show me the week", "show me this week"] },
  { id: "weather", title: "Weather", say: ["what's the weather doing", "show me the weather", "show me the forecast"] },
  { id: "sky", title: "Night sky", say: ["show me the sky", "show me the night sky", "show me the stars"] },
  { id: "train", title: "Your trains", say: ["show me my trains", "show me the trains", "show me my journey", "show me my train", "show me the next train", "show me my next train"] },
  { id: "departures", title: "Departures", say: ["show me the departure board", "show me the departures board", "show me the departures", "show me the station board"] },
  { id: "myroom", title: "Your room", say: ["show me how my room is", "show me my bedroom"] },
  { id: "inbox", title: "Inbox", say: ["show me what needs me", "show me what needs doing", "show me the inbox"] },
  { id: "dealwatch", title: "Deals", say: ["show me the deals", "show me my deals", "show me the deal watcher", "show me the deals page", "put the deal watcher on the wall"] },
  { id: "music", title: "Now playing", say: ["show me what's playing", "show me the music"] },
  { id: "library", title: "Library", say: ["show me the library", "put the library on the wall", "show me my library"] },
  { id: "games", title: "Games", say: ["show me my games", "show me the games", "show me my play time", "show me play time", "show me how long i've played"] },
  { id: "maze", title: "Marble maze", say: ["show me the marble maze", "play the marble maze", "put the marble maze on the wall"] },
  { id: "printer", title: "The printer", say: ["show me the printer", "show me the print", "show me my printer", "put the printer on the wall"] },
  { id: "bench", title: "The workbench", say: ["show me the workbench", "show me my workbench", "put the workbench on the wall", "take me to the workshop", "show me the workshop"] },
  { id: "robots", title: "Robot evolution", say: ["show me the robots", "show me my robots", "show me the evolution"] },
  { id: "server", title: "The server", say: ["show me the server", "put the server on the wall", "show me the city"] },
  { id: "security", title: "Security", say: ["show me what's protected", "show me the security", "show me security"] },
  { id: "ask", title: "Ask Jarvis", say: ["show mum", "show mum what you can do", "show my mum what you can do", "show us what you can do", "give us the tour", "show me what you can do", "show me what i can ask", "show me what to say"] },
  { id: "how", title: "How Jarvis works", say: ["show me how you work", "show me how jarvis works", "show me how you're built"] },
  { id: "settings", title: "Settings", say: ["show me the settings", "show me my settings", "show me my connections", "show me the connections", "show me my accounts"] },
  { id: "football", title: "Football", say: ["show me the football", "show me the fixtures", "show me the league table"], listed: false },
  { id: "mission", title: "Mission control", say: ["show me mission control", "show me the lab"], listed: false },
  { id: "mail", title: "Your email", say: ["show me my email", "show my email", "show me my inbox", "put my email on the wall"], listed: false },
  { id: "window", title: "The window over the city", say: ["show me the window", "show me the city at night", "show me the window over the city", "show me the city under the stars"], listed: false },
  { id: "room", title: "Your room in 3D", say: ["show me my room", "show me the room twin", "show me the room layout"], listed: false },
  { id: "map", title: "The map", say: ["show me the map", "put the map on the wall", "show me the big map"], listed: false },
  { id: "traindiagram", title: "Train diagram", say: ["show me the train diagram", "show me the diagram", "put the train diagram up"], listed: false },
  { id: "trainmap", title: "Train on the map", say: ["show me the train on the map", "show me where the train is", "show me the train route"], listed: false },
  { id: "showoff", title: "Show off", say: ["show off", "show them what you can do", "show him what you can do", "show her what you can do", "show everyone what you can do", "show my mates what you can do", "show my friends what you can do", "show them what you've got", "show them what i've built", "show off for me"], listed: false },
  { id: "diagnostics", title: "Diagnostics", say: ["run diagnostics", "run the diagnostics", "run a diagnostic", "run a full diagnostic", "run full diagnostics", "show me the diagnostics"], listed: false },
  { id: "explorer", title: "What's out there?", say: ["show me what's out there", "show me the explorer", "show me what you found"], listed: false },
  { id: "projects", title: "Your projects", say: ["show me my projects", "show me the projects"], listed: false },
  { id: "roadmap", title: "The build list", say: ["show me the build list", "show me the roadmap", "put the build list on the wall"], listed: false },
  { id: "shared", title: "Shared things", say: ["show me what i shared", "show me the shared things", "show me the things to print", "show me my things to print"], listed: false },
  { id: "sensors", title: "Sensors", say: ["show me the sensors", "show me the sensor boards", "show me my sensors", "put the sensors on the wall"], listed: false },
  { id: "built", title: "The page Jarvis made", say: ["show me the page you made", "show me that page again"], listed: false },
  { id: "canvas", title: "From Claude", say: [], listed: false },
  { id: "claudepage", title: "A page from Claude", say: [], listed: false },
  { id: "overnight", title: "While you slept", say: ["while i slept", "show me while i slept", "show me what happened while i slept"], listed: false },
  { id: "drive", title: "Drive mode", say: ["show me the drive page", "show me what the robot sees"], listed: false },
];

export type FolderSection = { name: string; say: readonly string[]; ids: readonly string[] };
export type WallFolder = { id: string; title: string; say: readonly string[]; sections: readonly FolderSection[] };

export const wallFolders: readonly WallFolder[] = [
  {
    id: "folderday",
    title: "Your day",
    say: ["show me the your day folder", "open the your day folder", "show me the day pages"],
    sections: [
      { name: "Trains", say: ["show me the train pages", "show me the travel pages"], ids: ["train", "departures", "traindiagram", "trainmap", "map"] },
      { name: "Weather", say: ["show me the weather pages"], ids: ["weather", "sky"] },
      { name: "Plans", say: ["show me the plans pages"], ids: ["daymap", "calendar", "overnight"] },
      { name: "Mail", say: ["show me the mail pages"], ids: ["mail"] },
      { name: "Me", say: [], ids: ["games", "bench", "projects"] },
      { name: "Fun", say: ["show me the fun pages"], ids: ["music", "maze"] },
    ],
  },
  {
    id: "folderserver",
    title: "Server",
    say: ["show me the server folder", "open the server folder", "show me the server pages"],
    sections: [
      { name: "Health", say: ["show me the health pages"], ids: ["server", "diagnostics", "window"] },
      { name: "Security", say: ["show me the security pages"], ids: ["security"] },
      { name: "Code", say: ["show me the code pages"], ids: ["mission", "roadmap"] },
    ],
  },
  {
    id: "folderjarvis",
    title: "Jarvis",
    say: ["show me the jarvis folder", "open the jarvis folder", "show me the jarvis pages", "show me your pages"],
    sections: [{ name: "Jarvis", say: [], ids: ["how", "ask", "showoff", "built", "canvas", "claudepage"] }],
  },
  {
    id: "folderhouse",
    title: "Around the house",
    say: ["show me the around the house folder", "open the house folder", "show me the house folder", "show me the house pages"],
    sections: [
      { name: "Devices", say: ["show me the device pages", "show me the devices pages"], ids: ["explorer"] },
      { name: "House", say: [], ids: ["myroom", "inbox", "room", "sensors"] },
      { name: "Media", say: ["show me the media pages"], ids: ["library"] },
      { name: "Extras", say: ["show me the extras pages"], ids: ["dealwatch", "football", "shared"] },
      { name: "Workshop", say: ["show me the workshop pages"], ids: ["printer", "robots", "drive"] },
    ],
  },
  {
    id: "foldersettings",
    title: "Settings",
    say: ["show me the settings folder", "open the settings folder", "show me the settings pages"],
    sections: [
      { name: "Switches", say: [], ids: ["settings"] },
      { name: "Volumes", say: [], ids: [] },
      { name: "Routines", say: [], ids: [] },
      { name: "Scheduled", say: [], ids: [] },
      { name: "What the hub knows", say: [], ids: [] },
    ],
  },
];

export const pageIds: readonly string[] = wallPages.map((page) => page.id);
export const openOnlyPages: readonly string[] = ["brain", "roadmap", "network", "media", "weather", "github", "built", "modes", "remember", "memory", "wifi", "sky", "devices", "explorer", "playtime", "projects", "calendar", "mail", "sets", "growth", "window", "library", "football", "dealwatch", "connections", "commute", "house", "daymap", "wrapped", "mum", "showoff", "diagnostics", "mission", "room", "notebook", "goodnight", "party", "canvas", "claudepage", "departures", "map", "trams", "trainrun", "railradar", "reach", "traindiagram", "trainmap", "shared", "circuit", "pc", "printer", "models", "sensors", "timelapse", "myroom", "inbox", "maze"];
export const outsideTextPages: readonly string[] = ["shared", "printer", "models", "model", "timelapse"];
export const cardOnlyPages: readonly string[] = ["canvas", "claudepage"];
export function isPageId(value: unknown): value is string {
  return typeof value === "string" && pageIds.includes(value);
}

export function isPageBy(value: unknown): value is PageBy {
  return typeof value === "string" && (pageBys as readonly string[]).includes(value);
}

export type PagePlace = { page: string; tab: string | null; what?: string };

function pageKnown(id: string): boolean {
  return pageIds.includes(id) || wallTabs.some((tab) => tab.page === id);
}

export function tabsOf(page: string): WallTab[] {
  return wallTabs.filter((tab) => tab.page === page && tab.of === undefined);
}

export function tabNamed(id: string): WallTab | undefined {
  return wallTabs.find((tab) => tab.id === id);
}

function retiredNamed(id: string): RetiredPage | undefined {
  return retiredPages.find((one) => one.id === id);
}

export function resolvePage(id: unknown): PagePlace | null {
  if (typeof id !== "string" || id === phoneMoment) return null;
  const tab = tabNamed(id);
  if (tab !== undefined) return { page: tab.page, tab: id };
  const gone = retiredNamed(id);
  if (gone === undefined) return pageKnown(id) ? { page: id, tab: null } : null;
  return gone.page === null ? null : { page: gone.page, tab: gone.tab ?? null, ...(gone.what === true ? { what: gone.id } : {}) };
}

export const privateNames: readonly string[] = [...new Set([...pageIds, ...wallTabs.flatMap((tab) => [tab.page, tab.id]), ...retiredPages.map((one) => one.id), phoneMoment])];

export function isPrivateName(value: unknown): value is string {
  return typeof value === "string" && privateNames.includes(value);
}

export function readPrivatePages(text: string): string[] | null {
  const ids = text
    .split(",")
    .map((one) => one.trim())
    .filter((one) => one !== "");
  if (!ids.every(isPrivateName)) return null;
  return [...new Set(ids)];
}

export function withForcedPrivate(privatePages: readonly string[]): string[] {
  return [...new Set([...privatePages, ...alwaysPrivate])];
}

type Shut = { page(id: string): boolean; tab(page: string, tab: string): boolean; name(id: string): boolean };

function partsHiddenBy(name: string): readonly HiddenPart[] {
  return [...ownParts(name), ...wallTabs.filter((tab) => tab.was?.includes(name) === true).map((tab) => ({ page: tab.page, tab: tab.id }))];
}

function ownParts(name: string): readonly HiddenPart[] {
  const tab = tabNamed(name);
  if (tab !== undefined) return [tab.page === name ? { page: name } : { page: tab.page, tab: name }];
  const gone = retiredNamed(name);
  if (gone === undefined) return pageKnown(name) ? [{ page: name }] : [];
  return gone.hides ?? (gone.page === null ? [] : [{ page: gone.page, ...(gone.tab === undefined ? {} : { tab: gone.tab }) }]);
}

function shutBy(privatePages: readonly string[]): Shut {
  const parts = privatePages.flatMap(partsHiddenBy);
  const whole = new Set(parts.filter((part) => part.tab === undefined).map((part) => part.page));
  const single = new Set(parts.filter((part) => part.tab !== undefined).map((part) => `${part.page} ${part.tab}`));
  const tab = (page: string, id: string): boolean => {
    if (whole.has(page) || single.has(`${page} ${id}`)) return true;
    const above = wallTabs.find((one) => one.page === page && one.id === id)?.of;
    return above !== undefined && tab(page, above);
  };
  const page = (id: string): boolean => whole.has(id) || (tabsOf(id).length > 0 && tabsOf(id).every((one) => tab(id, one.id)));
  const name = (id: string): boolean => {
    if (privatePages.includes(id)) return true;
    const place = resolvePage(id);
    if (place === null) return false;
    return place.tab === null || place.page === id ? page(place.page) : tab(place.page, place.tab);
  };
  return { page, tab, name };
}

const shutKept = new Map<string, Shut>();
const mostShutKept = 20;

function shutOf(privatePages: readonly string[]): Shut {
  const key = privatePages.join(",");
  const kept = shutKept.get(key);
  if (kept !== undefined) return kept;
  if (shutKept.size >= mostShutKept) shutKept.clear();
  const made = shutBy(privatePages);
  shutKept.set(key, made);
  return made;
}

export function isPrivate(privatePages: readonly string[], id: string): boolean {
  return shutOf(privatePages).name(id);
}

export function isPrivateTab(privatePages: readonly string[], page: string, tab: string): boolean {
  return shutOf(privatePages).tab(page, tab);
}

export function privateIdsOf(privatePages: readonly string[]): string[] {
  return privateNames.filter((id) => isPrivate(privatePages, id));
}

export function hiddenNow(privatePages: readonly string[], mode: string | null): (id: string) => boolean {
  return (id) => mode === "guest" && isPrivate(privatePages, id);
}

export function hiddenLook(privatePages: readonly string[], mode: string | null, also: (id: string) => boolean = () => false): LookHides {
  const guest = mode === "guest";
  const shut = shutOf(privatePages);
  return {
    page: (id) => also(id) || (guest && shut.name(id)),
    tab: (page, tab) => also(page) || (guest && shut.tab(page, tab)),
    homeTab(id) {
      const from = homeTabs.find((one) => one.id === id)?.hides;
      return from === undefined ? guest : from.some((one) => also(one) || (guest && shut.name(one)));
    },
    note: () => guest,
  };
}
