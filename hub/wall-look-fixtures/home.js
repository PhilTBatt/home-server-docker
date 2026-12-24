// @ts-check

/** @param {string} id @param {string} name @param {any} body */
const tab = (id, name, body) => ({ id, name, body: { state: "ok", ...body } });

const outside = tab("outside", "Outside", { kick: "Outside", big: "4°, dry", sub: "Rain likely at nine. Frost by six.", tone: "field", rows: [["Wettest", "22:00"], ["Coldest", "−1° at 06:00"], ["Tomorrow", "dry, 5°"]], draw: { thing: "outside", label: "4°", tone: "field", cloud: 1, wet: 0, snow: false, frost: false, sun: false } });
const train = tab("train", "Train", { kick: "Next train", big: "18:51", sub: "On time, platform 2. It’s at Lakeside.", tone: "watch", rows: [["After that", "19:06"], ["Then", "19:21, cancelled"], ["Walk", "12 minutes"]], draw: { thing: "train", label: "18:51", tone: "watch" } });
const server = tab("server", "Server", { kick: "The server", big: "2 down", sub: "Jellyfin and qBittorrent. Say “restart them”.", tone: "bad", rows: [["Stopped", "17:52"], ["Running", "19 of 21"], ["Memory", "5.5 of 8 GB"]], draw: { thing: "server", label: "2 down", tone: "bad", down: 2 } });
const print = tab("print", "Print", { kick: "Twisted lampshade", big: "64%", sub: "Done at 20:10. Going well.", tone: "media", rows: [["Layer", "142 of 220"], ["Left", "1 h 46"], ["Filament", "about 412 g"]], draw: { thing: "print", label: "64%", tone: "media", share: 0.64 } });
const next = tab("next", "Five-a-side", { kick: "Next, 19:00", big: "Leave in 16 min", sub: "It’s dry till nine.", tone: "next", rows: [["Coming", "9 of 10"], ["Ends", "20:00"], ["Last week", "won 7–5"]], draw: { thing: "football", label: "19:00", tone: "next" } });
const plain = tab("next", "Dentist", { kick: "Next, 12:30", big: "In 36 min", sub: "It’s dry till nine.", tone: "civic", rows: [["Ends", "13:00"]], draw: { thing: "clock", clock: "12:30", share: 0.4, label: "12:30", tone: "civic" } });

/** @param {any[]} tabs @param {any} [more] */
const home = (tabs, more = {}) => ({ kind: "home", home: { kind: "look", id: "home", title: "Home", under: "Tuesday evening", bar: "tabs", at: "2026-05-12T17:24:00.000Z", opens: tabs[0].id, guest: false, tabs }, notes: [], morning: null, leave: null, night: null, ...more });

export const full = home([next, outside, train, server, print], { notes: [{ tone: "bad", what: "Jellyfin’s stopped", since: "Since 17:52", tab: "server" }, { tone: "next", what: "Bins go out tonight", since: "Green one" }] });
export const clock = home([plain, outside, train, server]);
export const few = home([outside]);
