// @ts-check
import { holdShape } from "../wall-look-print.js";
import { lampshade } from "./printer.js";
import { timerHome } from "../wall-look-timer.js";

holdShape("p000000c001", lampshade);

/** @param {string} id @param {string} name @param {any} body */
const tab = (id, name, body) => ({ id, name, body: { state: "ok", rows: [], ...body } });
/** @param {string} id @param {string} name @param {string} from */
const lost = (id, name, from) => tab(id, name, { state: "failed", kick: "No answer", big: `From ${from}`, sub: "It last worked at 18:05. I’ll keep trying.", tone: "stone", draw: null });

const outside = tab("outside", "Outside", { kick: "Outside", big: "4°, dry", sub: "Rain likely at nine. Frost by six.", tone: "field", rows: [["Wettest", "22:00"], ["Coldest", "−1° at 06:00"], ["Tomorrow", "dry, 5°"]], draw: { thing: "outside", label: "4°", tone: "field", cloud: 1, wet: 0, snow: false, frost: false, sun: false }, credit: "Weather by a made-up source" });
const snowy = tab("outside", "Outside", { kick: "Outside", big: "−2°, snowing", sub: "Snow now, dry again by midnight. It’s freezing now.", tone: "field", rows: [["Wettest", "20:00"]], draw: { thing: "outside", label: "−2°", tone: "field", cloud: 1, wet: 0.7, snow: true, frost: true, sun: false } });
const train = tab("train", "Train", { kick: "Next train home", big: "18:51", sub: "On time, platform 2. It’s at Lakeside.", tone: "watch", rows: [["After that", "19:06"], ["Then", "19:21, cancelled"], ["Walk", "12 minutes"]], draw: { thing: "train", label: "18:51", tone: "watch" } });
const server = tab("server", "Server", { kick: "The server", big: "2 down", sub: "Jellyfin and qBittorrent. Say “restart them”.", tone: "bad", rows: [["Stopped", "17:52"], ["Running", "12 of 14"], ["Memory", "5.5 of 8\u00a0GB"]], draw: { thing: "server", label: "2 down", tone: "bad", down: 2 } });
const well = tab("server", "Server", { kick: "The server", big: "All good", sub: "Everything’s running.", tone: "watch", rows: [["Running", "14 of 14"], ["Memory", "69%"]], draw: { thing: "server", label: "Fine", tone: "watch", down: 0 } });
const print = tab("print", "Print", { kick: "Twisted lampshade", big: "64%", sub: "Done at 20:10. Going well.", tone: "media", rows: [["Layer", "142 of 220"], ["Left", "1\u00a0h\u00a046"], ["Filament", "about 412\u00a0g"]], draw: { thing: "print", label: "64%", tone: "media", share: 0.64, shape: "p000000c001", done: false } });
const shapeless = { ...print, body: { ...print.body, draw: { ...print.body.draw, shape: null } } };
const done = tab("print", "Print", { kick: "Twisted lampshade", big: "Done", sub: "Finished at 17:10.", tone: "media", rows: [["Took", "3\u00a0h"]], draw: { thing: "print", label: "Done", tone: "media", share: 1, shape: "p000000c001", done: true } });
const next = tab("next", "Five-a-side", { kick: "Next, 19:00", big: "Leave in 16\u00a0min", sub: "It’s dry till nine.", tone: "next", rows: [["Coming", "9 of 10"], ["Ends", "20:00"], ["Last week", "won 7–5"]], draw: { thing: "football", label: "19:00", title: "Five-a-side", tone: "next" } });
const dentist = tab("next", "Dentist", { kick: "Next, 12:30", big: "In 36\u00a0min", sub: "", tone: "watch", rows: [["Ends", "13:00"]], draw: { thing: "clock", clock: "12:30", share: 0.6, label: "12:30", title: "", tone: "watch" } });
const film = tab("next", "A film about…", { kick: "Next, 20:00", big: "In 1\u00a0h\u00a036", sub: "A film about a very long railway and everybody who ever waited on it.", tone: "next", rows: [["Ends", "22:00"], ["Then", "Something else with a…, 22:30"]], draw: { thing: "clock", clock: "20:00", share: 1, label: "20:00", title: "A film about a very long railway and everybody who ever waited on it", tone: "#8e24aa" } });
const quiet = tab("next", "Today", { state: "empty", kick: "Today", big: "Nothing else today", sub: "Tomorrow: Dentist at 12:30.", tone: "civic", draw: { thing: "clock", clock: null, share: 0, label: "Clear", title: "", tone: "civic" } });

const cards = [
  { ...outside.body.draw, name: "Outside", words: "4°, dry", tab: "outside" },
  { thing: "moon", name: "The moon", words: "Nearly full", lit: 0.93, growing: true, tone: "civic" },
  { thing: "clock", clock: "19:00", share: 0.6, label: "19:00", tone: "next", name: "Busy", words: "19:00", tab: "next" },
];
const hello = tab("outside", "Outside", { kick: "Guests are here", big: "Hello", sub: "It’s 4°, dry outside. Rain likely at nine. Private pages are hidden.", tone: "watch", rows: [["Ask Jarvis", "the weather, a song"], ["Wettest", "22:00"], ["Coldest", "−1° at 06:00"]], draw: { thing: "cards", label: "", tone: "watch", cards } });
const busy = tab("next", "Busy", { kick: "Next, 19:00", big: "In 36\u00a0min", sub: "", tone: "next", rows: [["Ends", "20:00"]], draw: { thing: "clock", clock: "19:00", share: 0.6, label: "19:00", title: "", tone: "next" } });

/** @type {any[]} */
const notes = [{ tone: "bad", what: "Jellyfin’s stopped", since: "Since 17:52", tab: "server" }, { tone: "next", what: "Bins go out tonight", since: "Green bin", tab: "bins" }];
/** @param {any[]} tabs @param {any} [more] @param {any} [page] */
const home = (tabs, more = {}, page = {}) => ({ kind: "home", home: { kind: "look", id: "home", title: "Home", under: "Tuesday evening", bar: "tabs", at: "2026-05-12T17:24:00.000Z", opens: tabs[0].id, guest: false, tabs, ...page }, notes: [], morning: null, leave: null, night: null, ...more });

export const full = home([next, outside, train, server, print], { notes });
export const plain = home([next, outside, train, server, print]);
export const printed = home([done, outside, well]);
export const unshaped = home([shapeless, outside]);
export const clock = home([dentist, snowy, well]);
export const few = home([outside]);
export const two = home([dentist, outside]);
export const four = home([film, outside, train, well]);
export const long = home([film, outside, server], { notes: [{ tone: "bad", what: "Wi‑Fi reconnected 3 times in the last 24 hours", since: "Now", tab: "alerts" }, { tone: "next", what: "Take the very big parcel back to the shop it came from", since: "At 18:50", tab: "reminder" }] });
export const guest = home([hello, busy], {}, { guest: true });
export const nothing = home([quiet, outside, well]);
export const failed = home([lost("next", "Next", "your calendar"), outside, lost("train", "Train", "the trains"), lost("server", "Server", "the server")]);
export const empty = home([tab("next", "Home", { state: "empty", kick: "Tuesday evening", big: "All quiet", sub: "Say “show me every page”.", tone: "jarvis", draw: null })]);
export const timer = timerHome(/** @type {any} */ (full), { text: "Pasta", due: "2026-05-12T17:24:42.000Z", from: "2026-05-12T17:14:42.000Z" }, Date.parse("2026-05-12T17:24:00.000Z"));
export const over = timerHome(/** @type {any} */ (full), { text: "Pasta", due: "2026-05-12T17:24:00.000Z", from: "2026-05-12T17:14:00.000Z" }, Date.parse("2026-05-12T17:24:02.000Z"));
