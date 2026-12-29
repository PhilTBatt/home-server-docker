// @ts-check

/** @typedef {{ id: string, tab?: string | null }} Place */

/** @type {Record<string, Record<string, string>>} */
export const oldPlaces = {
  daymap: { daymap: "daymap", stopa: "daymap", stopb: "daymap", stopc: "daymap", stopd: "daymap", today: "today", goodnight: "goodnight" },
  calendar: { calendar: "calendar", reminder: "remember" },
  weather: { weather: "weather" },
  train: { train: "train", commute: "commute" },
  departures: { departures: "departures" },
  server: { server: "server", health: "health", memory: "memory", network: "network", growth: "growth", code: "code" },
  security: { security: "security", backup: "backup" },
  how: { how: "how", brain: "brain" },
  ask: {},
  library: { library: "library", media: "media" },
  games: { games: "playtime" },
  music: { music: "music" },
  bench: {},
  printer: { printer: "printer", frame: "timelapse", models: "models" },
  sky: { sky: "sky" },
  dealwatch: { dealwatch: "dealwatch" },
  settings: { settings: "connections", switches: "switches", wifi: "wifi", pages: "pages" },
  overnight: {},
  robots: {},
  drive: {},
  inbox: {},
  myroom: {},
  maze: {},
};
export const oldWhats = ["trainrun", "circuit", "pc", "model"];
export const stepsByPhone = ["bench"];

/** @param {readonly string[]} tabs @param {string} tab @returns {number} */
export function stepPicked(tabs, tab) {
  const first = tabs[0] ?? "";
  const at = tabs.indexOf(tab);
  return at < 0 ? -1 : at + (/^step[a-z]{2}$/.test(first) ? (first.charCodeAt(4) - 97) * 26 + first.charCodeAt(5) - 97 : 0);
}

/** @param {string} id @returns {boolean} */
export function isLookPlace(id) {
  return Object.hasOwn(oldPlaces, id);
}

/**
 * @param {{ id: string, tab?: string | null, what?: string | null }} page
 * @returns {string | null}
 */
export function oldPageFor(page) {
  if (typeof page.what === "string" && oldWhats.includes(page.what)) return page.what;
  if (!isLookPlace(page.id)) return page.id;
  return oldPlaces[page.id][page.tab ?? page.id] ?? null;
}

/**
 * @param {{ id: string, tab?: string | null, what?: string | null }} page
 * @param {{ look: "old" | "new", none: boolean }} now
 * @returns {{ look: boolean, id: string }}
 */
export function facing(page, now) {
  const old = oldPageFor(page);
  if (now.look === "old") return old === null ? { look: true, id: page.id } : { look: false, id: old };
  if (!isLookPlace(page.id) || (now.none && old !== null)) return { look: false, id: old ?? page.id };
  return { look: true, id: page.id };
}
