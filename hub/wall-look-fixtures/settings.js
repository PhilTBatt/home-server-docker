// @ts-check
import { noiseFrom } from "../wall-look-pen.js";

/** @param {string} id @param {string} name @param {any} body */
const tab = (id, name, body) => ({ id, name, body: { state: "ok", ...body } });
/** @param {any} one @param {any} body */
const but = (one, body) => ({ ...one, body: { ...one.body, ...body } });
/** @param {any[]} tabs @param {any} [more] */
const settings = (tabs, more = {}) => ({ kind: "look", id: "settings", title: "Settings", under: "What’s connected and what’s on", bar: "tabs", at: "2026-05-12T17:24:00.000Z", opens: tabs[0].id, guest: false, tabs, ...more });
/** @param {string} name @param {string} line @param {string} [state] */
const link = (name, line, state = "ok") => ({ name, line, state });

/** @param {number} size @returns {string[]} */
function notACode(size) {
  const roll = noiseFrom(7);
  const corner = (/** @type {number} */ x, /** @type {number} */ y) => [[0, 0], [size - 7, 0], [0, size - 7]].map(([u, v]) => [x - u, y - v]).find(([u, v]) => u >= -1 && u <= 7 && v >= -1 && v <= 7);
  return Array.from({ length: size }, (_, y) => Array.from({ length: size }, (_, x) => {
    const at = corner(x, y);
    if (at === undefined) return roll() > 0.52 ? "1" : "0";
    const out = Math.max(Math.abs(at[0] - 3), Math.abs(at[1] - 3));
    return out === 3 || out < 2 ? "1" : "0";
  }).join(""));
}

const ten = [link("Google", "answered 18:20"), link("Trains", "not answering", "bad"), link("Open-Meteo", "answered 18:21"), link("Spotify", "answered 18:23"), link("eBay", "answered 18:20"), link("GitHub", "answered 18:15"), link("Steam", "answered 18:05"), link("Met Office", "key ends in 12\u00a0days", "look"), link("Tailscale", "answered 17:50"), link("Football", "not asked yet", "waiting")];
const many = [...ten, link("Xbox", "limit nearly used", "look"), link("Phone alerts", "sign-in refused", "bad"), link("Train explorer", "answered 18:19"), link("HotUKDeals feed", "answered 17:19"), link("GitHub images", "yesterday"), link("Docker Hub", "answered 12:19"), link("Station places", "not asked yet", "waiting"), link("And 5 more", "all answering")];
const kinds = [["Your day", 7, 9], ["Your commute", 5, 8], ["Trains and maps", 4, 5], ["Talking to Jarvis", 6, 11], ["The wall", 9, 14], ["Pages on the wall", 12, 20], ["Maps and the city", 3, 5], ["Music and films", 5, 9], ["Games and parties", 6, 10], ["Your phone", 4, 6], ["The house", 7, 12], ["Alerts and health", 9, 13], ["Logins and privacy", 4, 9], ["Cards and pages", 3, 5], ["Building the hub", 5, 8], ["Experiments", 0, 2], ["Jarvis’s own", 21, 41]].map(([name, on, of]) => ({ name: String(name), line: `${on} of ${of} on`, share: Number(on) / Number(of) }));
const groups = [["Home", "next", [["Home", "home"]]], ["Your day", "next", [["Your day", "daymap"], ["Calendar", "calendar"], ["Weather", "weather"]]], ["Trains", "civic", [["Your trains", "train"], ["Departures", "departures"]]], ["Server", "jarvis", [["The server", "server"], ["Security", "security"]]], ["Jarvis", "jarvis", [["How Jarvis works", "how"], ["Ask Jarvis", "ask"]]], ["Watch and play", "media", [["Library", "library"], ["Games", "games"], ["Now playing", "music"]]], ["Workshop", "watch", [["The workbench", "bench"], ["The printer", "printer"]]], ["Extras", "bad", [["Night sky", "sky"], ["Deals", "dealwatch"]]], ["Settings", "stone", [["Settings", "settings"]]]].map(([name, tone, pages]) => ({ name, tone, pages: /** @type {string[][]} */ (pages).map(([one, open]) => ({ name: one, open })) }));

const links = tab("settings", "Connections", { kick: "Connections", big: "8 of 9 answering", sub: "The trains aren’t answering. 1 not asked yet.", tone: "next", rows: [["Slowest", "Google, 0.8\u00a0s"], ["Needs a look", "Met Office, 12\u00a0days"], ["Last answer", "18:23"]], draw: { kind: "links", cells: ten } });
const switches = tab("switches", "Switches", { kick: "Switches", big: "110 on", sub: "Say “turn off train alerts”. He’ll ask first.", tone: "watch", rows: [["Changed last", "gaming alerts"], ["Asks first", "every one"], ["Guests", "can’t see this"]], draw: { kind: "switches", cells: kinds } });
const pages = tab("pages", "Every page", { kick: "Every page", big: "18\u00a0pages", sub: "And four that come up by themselves.", tone: "civic", rows: [["You open most", "The server"], ["Comes up itself", "4"], ["Switched off", "1"]], draw: { kind: "pages", cells: groups } });
const wifi = tab("wifi", "Join the Wi‑Fi", { kick: "For guests", big: "Join the Wi‑Fi", sub: "Point your phone’s camera at it. The network’s called MadeUpWiFi.", tone: "next", rows: [["Network", "MadeUpWiFi"], ["Shows when", "guest mode’s on"], ["Say", "“show me the Wi‑Fi”"]], draw: { kind: "code", size: 29, rows: notACode(29) } });

export const full = settings([links, switches, pages]);
export const guest = settings([wifi], { guest: true, under: "Get on the Wi‑Fi" });
export const biggest = settings([but(wifi, { sub: "Point your phone’s camera at it. The network’s called A Rather Long Made-Up Name Here2.", draw: { kind: "code", size: 57, rows: notACode(57) } })], { guest: true, under: "Get on the Wi‑Fi" });
export const waiting = settings([but(links, { big: "Nothing asked yet", sub: "Nothing’s been asked since I restarted at 14:10.", tone: "jarvis", rows: [["Needs a look", "nothing"]], draw: { kind: "links", cells: ten.map((one) => ({ ...one, line: "not asked yet", state: "waiting" })) } }), switches, { ...wifi, body: { ...wifi.body, state: "empty", sub: "Turn on guest mode and the code shows here.", rows: [["Shows when", "guest mode’s on"]], draw: null } }, pages]);
export const long = settings([but(links, { big: "18 of 20 answering", sub: "The trains aren’t answering. 1 more isn’t right either. 2 not asked yet.", draw: { kind: "links", cells: many } }), switches, pages]);
export const few = settings([but(links, { big: "1 answering", sub: "It’s answering.", tone: "jarvis", draw: { kind: "links", cells: ten.slice(0, 1) } }), but(switches, { draw: { kind: "switches", cells: kinds.slice(0, 3) } }), but(pages, { big: "2\u00a0pages", draw: { kind: "pages", cells: groups.slice(0, 1).concat(groups.slice(8)) } })]);
export const failed = settings([but(links, { state: "failed", tone: "stone", kick: "No answer", big: "From the hub", sub: "I’ll keep trying.", rows: [], draw: null }), switches, pages]);
