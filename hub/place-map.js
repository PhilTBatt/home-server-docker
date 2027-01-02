// @ts-check
import { isTab, pageOf, sectionsOn, viewsOn } from "./sections.js";

/**
 * @typedef {import("./sections.js").Flags} Flags
 * @typedef {import("./sections.js").Route} Route
 * @typedef {import("./sections.js").TabId} TabId
 * @typedef {{ says: string, bad: boolean }} Lead
 * @typedef {{ route: Route, name: string, art: string, brief: string }} Away
 */

/** @type {Readonly<Record<TabId, string>>} */
export const colours = { home: "#F6F4F0", day: "#FFC857", travel: "#5CE8A4", room: "#6FB7FF", media: "#FF8FC2", workshop: "#FF9E4A", more: "#A48BFF", jarvis: "#5FD8F0", settings: "#B8AFA2" };

/** @type {Readonly<Record<string, string>>} */
export const wallPages = { day: "calendar", travel: "train", room: "myroom", media: "music", workshop: "printer", more: "server", calendar: "calendar", weather: "weather", deals: "dealwatch", robots: "robots", security: "security" };

/** @type {Readonly<Record<string, string>>} */
export const pictures = {
  home: "home", day: "calendar", travel: "train", room: "myroom", media: "music", workshop: "printer", more: "server", jarvis: "ask", settings: "settings",
  wall: "screen", lists: "folder", calendar: "calendar", weather: "weather", bins: "kerb", deliveries: "van", deals: "dealwatch", projects: "models", parts: "plug", studios: "bench", nunchuk: "nunchuk",
  circuits: "bench", pc: "rack", forge: "shapes", robots: "robots", explainer: "how", gadgetstudio: "pads", benchcam: "steps", flights: "glider", benchlight: "benchlight", drive: "rover", gadgets: "games", health: "health",
  house: "network", security: "security", privacy: "key", updates: "updates", uses: "bars", inbox: "inbox", library: "library",
};

/** @type {Readonly<Record<string, string>>} */
export const briefs = {
  home: "Your front page", day: "What's on", travel: "Trains and boards", room: "Lights and more", media: "Films and music", workshop: "Make things", more: "How it's doing", jarvis: "Ask anything", settings: "Switches and keys",
  wall: "Wand and screens", lists: "Reminders too", calendar: "And your mail", weather: "Where you are", bins: "Which, and when", deliveries: "On their way", deals: "What's cheap", projects: "Your builds", parts: "Your parts", studios: "All six", nunchuk: "What it works",
  circuits: "Wire and test", pc: "Plan a PC", forge: "Shape a part", robots: "Make it move", explainer: "Short films", gadgetstudio: "Cases that fit", benchcam: "Step by step", flights: "Measure a throw", benchlight: "Find a hole", drive: "Your robot", gadgets: "Pads and boards",
  health: "Alerts, backups", house: "Who's on", security: "Who's logged in", privacy: "What it knows", updates: "What's newer", uses: "Most opened", inbox: "What needs you",
};

/** @type {Readonly<Record<string, string>>} */
export const shortNames = { circuits: "Circuits", forge: "Design", robots: "Robots", pc: "PCs", gadgetstudio: "Gadgets", explainer: "Explainers" };

/** @type {Readonly<Partial<Record<TabId, Away>>>} */
export const aways = {
  day: { route: { page: "travel", view: "now" }, name: "Your train", art: "train", brief: "The next one" },
  travel: { route: { page: "weather", view: null }, name: "Weather", art: "weather", brief: "Where you are" },
  room: { route: { page: "media", view: "listen" }, name: "Now playing", art: "music", brief: "Films and music" },
  media: { route: { page: "room", view: "lights" }, name: "Your room", art: "myroom", brief: "Lights" },
  jarvis: { route: { page: "jarvis", view: "inbox" }, name: "Inbox", art: "inbox", brief: "What needs you" },
};

/**
 * @param {string} page
 * @returns {string}
 */
export function toneOf(page) {
  return colours[pageOf(page)?.tab ?? "home"];
}

/**
 * @param {TabId} tab
 * @param {Flags} on
 * @param {ReadonlySet<string>} [gone]
 * @returns {Away | null}
 */
export function awayOn(tab, on, gone) {
  const away = aways[tab];
  if (away === undefined) return null;
  const page = pageOf(away.route.page);
  if (page === null || (!isTab(page.id) && !sectionsOn(on, gone).includes(page))) return null;
  return away.route.view === null || viewsOn(page, on, gone).some((view) => view.id === away.route.view) ? away : null;
}

/**
 * @param {TabId} tab
 * @param {Flags} on
 * @param {ReadonlySet<string>} [gone]
 * @returns {import("./sections.js").Page[]}
 */
export function pagesIn(tab, on, gone) {
  return sectionsOn(on, gone).filter((page) => page.place === tab);
}

/**
 * @param {string} text
 * @returns {string}
 */
export function firstBit(text) {
  return text.split(" \u00b7 ")[0].replace(/\.$/, "");
}
