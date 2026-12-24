import type { LookHides } from "../look/look.js";
import { alwaysPrivate, homeTabs, phoneMoment, retiredPages, wallTabs, type HiddenPart, type RetiredPage, type WallTab } from "./tabs.js";

export type WallPage = { id: string; title: string; say: readonly string[] };

export const pageShownMs = 120_000;
export const pageShortestSeconds = 10;
export const pageLongestSeconds = 600;
export const pageHeldLongestMs = 43_200_000;
export const showOffShownMs = 160_000;

export function usualShownMs(id: string): number {
  return id === "showoff" ? showOffShownMs : pageShownMs;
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
  { id: "server", title: "The server", say: ["show me the server", "put the server on the wall"] },
  { id: "train", title: "Your trains", say: ["show me my trains", "show me the trains", "show me my journey", "show me my train", "show me the next train", "show me my next train"] },
  { id: "backup", title: "The backup", say: ["show me the backup"] },
  { id: "alerts", title: "Alerts", say: ["show me the alerts"] },
  { id: "deals", title: "Deals", say: ["show me the deals"] },
  { id: "reminder", title: "Reminders", say: ["show me my reminders", "show me the reminders"] },
  { id: "music", title: "Now playing", say: ["show me what's playing", "show me the music"] },
  { id: "switches", title: "The switches", say: ["show me the switches", "show me the switchboard"] },
  { id: "security", title: "What's protected", say: ["show me what's protected", "show me the security", "show me security"] },
  { id: "health", title: "The server's health", say: ["show me the server's health", "show me the health", "show me how the server is"] },
  { id: "code", title: "The code", say: ["show me the code", "show me the tests"] },
  { id: "how", title: "How Jarvis works", say: ["show me how you work", "show me how jarvis works", "show me how you're built"] },
  { id: "brain", title: "The brain", say: ["show me the brain", "show me my brain"] },
  { id: "timeline", title: "How far we've come", say: ["show me how far we've come", "show me how far you've come", "show me the timeline"] },
  { id: "roadmap", title: "The build list", say: ["show me the build list", "show me the roadmap", "put the build list on the wall"] },
  { id: "pages", title: "The map of maps", say: ["show me the pages", "show me all the pages", "show me the map of maps"] },
  { id: "phone", title: "Find my phone", say: ["show me the phone", "show me finding my phone"] },
  { id: "today", title: "What happened today", say: ["show me what happened today", "show me today", "show me today's events"] },
  { id: "network", title: "The network", say: ["show me the network", "show me the devices", "what's on the network"] },
  { id: "media", title: "What's new to watch", say: ["what's new to watch", "show me the media", "show me what's new to watch"] },
  { id: "weather", title: "The weather", say: ["what's the weather doing", "show me the weather", "show me the forecast"] },
  { id: "github", title: "Your GitHub", say: ["show me my github", "show me github", "show me my repos"] },
  { id: "memory", title: "What's using the memory", say: ["show me the memory", "show me what's using the memory", "show me the swap"] },
  { id: "built", title: "The page Jarvis made", say: ["show me the page you made", "show me that page again"] },
  { id: "modes", title: "The modes", say: ["show me the modes", "show me my modes", "show me the wall's modes"] },
  { id: "remember", title: "What to remember", say: ["what do i need to remember", "show me my reminders", "show me what i need to remember"] },
  { id: "wifi", title: "Join the Wi-Fi", say: ["show me the wi fi code", "show me the wifi code", "show me the wi fi", "show me the wifi", "show me the wi fi password", "show me the wifi password"] },
  { id: "sky", title: "The night sky", say: ["show me the sky", "show me the night sky", "show me the stars"] },
  { id: "devices", title: "Every device", say: ["show me every device", "show me all my devices", "what's on the wifi"] },
  { id: "explorer", title: "What's out there?", say: ["show me what's out there", "show me the explorer", "show me what you found"] },
  { id: "playtime", title: "Play time", say: ["show me my play time", "show me play time", "show me how long i've played"] },
  { id: "projects", title: "Your projects", say: ["show me my projects", "show me the projects"] },
  { id: "calendar", title: "Your calendar", say: ["show my calendar", "show me my calendar", "show me the calendar", "put my calendar on the wall"] },
  { id: "mail", title: "Your email", say: ["show me my email", "show my email", "show me my inbox", "put my email on the wall"] },
  { id: "sets", title: "The page sets", say: ["show me the page sets", "show me the sets", "show me your page sets"] },
  { id: "growth", title: "How the city was built", say: ["show me how the city was built", "show me how the city grew", "show me the city growing"] },
  { id: "window", title: "The window over the city", say: ["show me the window", "show me the city at night", "show me the window over the city", "show me the city under the stars"] },
  { id: "library", title: "The library", say: ["show me the library", "show me my films", "show me my shows", "put the library on the wall"] },
  { id: "football", title: "Football", say: ["show me the football", "show me the fixtures", "show me the league table"] },
  { id: "dealwatch", title: "The deal watcher", say: ["show me the deal watcher", "show me my deals", "show me the deals page", "put the deal watcher on the wall"] },
  { id: "connections", title: "Your connections", say: ["show me my connections", "show me the connections", "show me my accounts"] },
  { id: "commute", title: "Your commute", say: ["show me my commute", "show me the commute", "show me my commute stats"] },
  { id: "house", title: "The house map", say: ["show me the house map", "show me the house", "show me the floor plan"] },
  { id: "daymap", title: "The map of your day", say: ["show me my day", "show me the map of my day", "show me where i've been today"] },
  { id: "wrapped", title: "Your year", say: ["show me my year", "show me my year wrapped", "show me my wrapped"] },
  { id: "mum", title: "Show mum", say: ["show mum", "show mum what you can do", "show my mum what you can do", "show us what you can do", "give us the tour"] },
  { id: "showoff", title: "Show off", say: ["show off", "show them what you can do", "show him what you can do", "show her what you can do", "show everyone what you can do", "show my mates what you can do", "show my friends what you can do", "show them what you've got", "show them what i've built", "show off for me"] },
  { id: "diagnostics", title: "Diagnostics", say: ["run diagnostics", "run the diagnostics", "run a diagnostic", "run a full diagnostic", "run full diagnostics", "show me the diagnostics"] },
  { id: "mission", title: "Mission control", say: ["show me mission control", "show me what happened while i slept", "show me while i slept", "show me the lab"] },
  { id: "room", title: "Your room in 3D", say: ["show me my room", "show me the room twin", "show me the room layout"] },
  { id: "notebook", title: "Your lab notebook", say: ["show me my lab notebook", "show me the lab notebook", "show me my notebook", "show me the notebook"] },
  { id: "goodnight", title: "Goodnight", say: ["goodnight", "good night", "night night", "show me goodnight", "show me tomorrow", "show me today and tomorrow"] },
  { id: "party", title: "Party mode", say: ["party mode", "show me party mode", "show me the party", "it's party time"] },
  { id: "canvas", title: "From Claude", say: [] },
  { id: "claudepage", title: "A page from Claude", say: [] },
  { id: "departures", title: "Departures", say: ["show me the departure board", "show me the departures board", "show me the departures", "show me the station board"] },
  { id: "map", title: "The map", say: ["show me the map", "put the map on the wall", "show me the big map"] },
  { id: "trams", title: "Trams on the map", say: ["show me the trams", "show me the trams on the map", "show me the tram radar", "show me where the trams are"] },
  { id: "trainrun", title: "A train's journey", say: ["show me that train again", "show me the train again"] },
  { id: "railradar", title: "Rail radar", say: ["show me the rail radar", "show me the train radar", "show me the trains on the map"] },
  { id: "reach", title: "How far in an hour", say: ["show me how far i can get in an hour", "show me the hour map", "put the hour map on the wall"] },
  { id: "traindiagram", title: "Train diagram", say: ["show me the train diagram", "show me the diagram", "put the train diagram up"] },
  { id: "trainmap", title: "Train on the map", say: ["show me the train on the map", "show me where the train is", "show me the train route"] },
  { id: "shared", title: "Shared things", say: ["show me what i shared", "show me the shared things", "show me the things to print", "show me my things to print"] },
  { id: "circuit", title: "Your circuit", say: ["show me my circuit", "show me the circuit", "put my circuit on the wall"] },
  { id: "pc", title: "Your PC", say: ["show me my pc", "show me my computer", "put my pc on the wall", "show me the pc build"] },
  { id: "printer", title: "The 3D printer", say: ["show me the printer", "show me the print", "show me my printer", "put the printer on the wall"] },
  { id: "model", title: "A model in 3D", say: ["show me the model", "put the model on the wall", "show me my model"] },
  { id: "models", title: "Models found", say: ["show me the models", "show me the models you found", "show me the model search"] },
  { id: "sensors", title: "Sensors", say: ["show me the sensors", "show me the sensor boards", "show me my sensors", "put the sensors on the wall"] },
  { id: "timelapse", title: "The last print's timelapse", say: ["show me the timelapse", "show me the print timelapse", "show me the last timelapse", "put the timelapse on the wall"] },
];

export type FolderSection = { name: string; say: readonly string[]; ids: readonly string[] };
export type WallFolder = { id: string; title: string; say: readonly string[]; sections: readonly FolderSection[] };

export const wallFolders: readonly WallFolder[] = [
  {
    id: "folderday",
    title: "Your day",
    say: ["show me the your day folder", "open the your day folder", "show me the day pages"],
    sections: [
      { name: "Trains", say: ["show me the train pages", "show me the travel pages"], ids: ["train", "commute", "departures", "trainrun", "traindiagram", "trainmap", "railradar", "trams", "map", "reach"] },
      { name: "Weather", say: ["show me the weather pages"], ids: ["weather", "sky"] },
      { name: "Plans", say: ["show me the plans pages"], ids: ["calendar", "reminder", "daymap", "goodnight"] },
      { name: "Mail", say: ["show me the mail pages"], ids: ["mail"] },
      { name: "Me", say: [], ids: ["remember", "wrapped", "playtime", "projects", "notebook", "circuit", "pc"] },
      { name: "Fun", say: ["show me the fun pages"], ids: ["music", "party"] },
    ],
  },
  {
    id: "folderserver",
    title: "Server",
    say: ["show me the server folder", "open the server folder", "show me the server pages"],
    sections: [
      { name: "Health", say: ["show me the health pages"], ids: ["server", "health", "memory", "diagnostics", "alerts", "window"] },
      { name: "Security", say: ["show me the security pages"], ids: ["security", "connections", "backup"] },
      { name: "Code", say: ["show me the code pages"], ids: ["code", "github", "growth", "mission", "roadmap"] },
    ],
  },
  {
    id: "folderjarvis",
    title: "Jarvis",
    say: ["show me the jarvis folder", "open the jarvis folder", "show me the jarvis pages", "show me your pages"],
    sections: [{ name: "Jarvis", say: [], ids: ["how", "brain", "timeline", "today", "modes", "mum", "showoff", "pages", "sets", "built", "canvas", "claudepage"] }],
  },
  {
    id: "folderhouse",
    title: "Around the house",
    say: ["show me the around the house folder", "open the house folder", "show me the house folder", "show me the house pages"],
    sections: [
      { name: "Devices", say: ["show me the device pages", "show me the devices pages"], ids: ["phone", "network", "devices", "explorer", "wifi"] },
      { name: "House", say: [], ids: ["house", "room", "sensors"] },
      { name: "Media", say: ["show me the media pages"], ids: ["media", "library"] },
      { name: "Extras", say: ["show me the extras pages"], ids: ["football", "deals", "dealwatch", "shared"] },
      { name: "Workshop", say: ["show me the workshop pages"], ids: ["printer", "models", "model", "timelapse"] },
    ],
  },
  {
    id: "foldersettings",
    title: "Settings",
    say: ["show me the settings folder", "open the settings folder", "show me the settings pages", "show me the settings"],
    sections: [
      { name: "Switches", say: [], ids: ["switches"] },
      { name: "Volumes", say: [], ids: [] },
      { name: "Routines", say: [], ids: [] },
      { name: "Scheduled", say: [], ids: [] },
      { name: "What the hub knows", say: [], ids: [] },
    ],
  },
];

export const pageIds: readonly string[] = wallPages.map((page) => page.id);
export const openOnlyPages: readonly string[] = ["brain", "roadmap", "network", "media", "weather", "github", "built", "modes", "remember", "memory", "wifi", "sky", "devices", "explorer", "playtime", "projects", "calendar", "mail", "sets", "growth", "window", "library", "football", "dealwatch", "connections", "commute", "house", "daymap", "wrapped", "mum", "showoff", "diagnostics", "mission", "room", "notebook", "goodnight", "party", "canvas", "claudepage", "departures", "map", "trams", "trainrun", "railradar", "reach", "traindiagram", "trainmap", "shared", "circuit", "pc", "printer", "models", "sensors", "timelapse"];
export const outsideTextPages: readonly string[] = ["shared", "printer", "models", "model", "timelapse"];
export const cardOnlyPages: readonly string[] = ["canvas", "claudepage"];
export const takesWordsFrom: Readonly<Record<string, string>> = { remember: "reminder" };

export function wordsNow(pages: readonly WallPage[], off: (id: string) => boolean): WallPage[] {
  return pages.map((page) => {
    const takers = pages.filter((one) => takesWordsFrom[one.id] === page.id && !off(one.id));
    return takers.length === 0 ? page : { ...page, say: page.say.filter((words) => !takers.some((one) => one.say.includes(words))) };
  });
}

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
