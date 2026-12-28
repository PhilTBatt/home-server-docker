// @ts-check

/** @param {string} time @param {string} to @param {string | null} plat @param {string} [state] @param {string} [tone] */
const line = (time, to, plat, state = "On time", tone = "watch") => ({ time, to, plat, state, tone });
const first = [line("18:27", "Port Example", "3"), line("18:30", "Northfield", "11"), line("18:34", "Elmfield", "6"), line("18:41", "Ashby Vale", "2", "6 min late", "next"), line("18:49", "Elmfield", "6"), line("18:52", "Castle Hill", "9", "Cancelled", "bad"), line("19:00", "Port Example", "3")];
const second = [line("18:29", "Stonebridge", "4"), line("18:33", "Castle Hill", "13"), line("18:36", "Northfield", "7", "3 min late", "next"), line("18:42", "Port Example", "13"), line("18:47", "Ashby Vale", "1"), line("18:55", "Stonebridge", "4"), line("19:02", "Castle Hill", "13")];

/** @param {string} id @param {string} name @param {any} body */
const tab = (id, name, body) => ({ id, name, body: body === null ? null : { state: "ok", rows: [], ...body } });
/** @param {any[]} tabs @param {any} [more] @returns {any} */
const page = (tabs, more = {}) => ({ kind: "look", id: "departures", title: "Departures", under: "Your favourites, or any station", bar: "tabs", at: "2026-05-12T17:24:00.000Z", opens: tabs[0].id, guest: false, tabs, ...more });

const one = tab("departures", "Millbank", { kick: "Millbank", big: "18:34 home", sub: "Platform 6, on time. Then the 18:49.", tone: "watch", rows: [["On time now", "5 of 7"], ["Cancelled", "1"], ["Last one home", "23:14"]], draw: { kind: "board", lines: first, lit: 2 } });
const two = tab("stationtwo", "Lakeside", { kick: "Lakeside", big: "Running well", sub: "One’s late, nothing’s cancelled.", tone: "civic", rows: [["On time now", "6 of 7"], ["Cancelled", "none"], ["In the next hour", "at least 7"]], draw: { kind: "board", lines: second, lit: -1 } });
const any = tab("anystation", "Another station", { kick: "Any station", big: "Say its name", sub: "Or type it on your phone.", tone: "jarvis", rows: [["Try", "“Trains from Lakeside”"], ["Favourites", "2 of 4"], ["To keep one", "star on your phone"]], draw: { kind: "ask", quote: "“Show me the board at Lakeside”", list: [{ name: "Lakeside", said: "You asked at 17:40", next: "Next: 18:25" }, { name: "Ashby Vale", said: "You asked this morning", next: null }, { name: "Northfield", said: "One of yours", next: null }] } });
const long = [line("18:27", "Millbank Parkway & Stonebridge…", "14A", "128 min late", "next"), line("18:30", "Port Example International…", null, "Delayed", "next"), line("18:34", "See the station’s board", null, "Cancelled", "bad")];

export const full = page([one, two, any]);
export const four = page([one, two, tab("stationthree", "Stonebridge", two.body), tab("stationfour", "Port Example", one.body), any]);
export const awkward = page([tab("departures", "Millbank Parkway…", { kick: "Millbank Parkway International", big: "1 cancelled", sub: "Two more are late.", tone: "bad", draw: { kind: "board", lines: long, lit: 0 } }), any]);
export const empty = page([tab("departures", "Millbank", { state: "empty", kick: "Millbank", big: "No trains", sub: "None in the next two hours. There is 1 replacement bus, though.", tone: "jarvis", draw: { kind: "board", lines: [], lit: -1 } }), any]);
export const failed = page([tab("departures", "Millbank", { state: "failed", kick: "Millbank", big: "From National Rail", sub: "It last worked at 18:05. I’ll keep trying.", tone: "stone", draw: null }), any]);
export const guest = page([tab("anystation", "Another station", { kick: "Any station", big: "Say its name", sub: "Its board comes up here.", tone: "jarvis", draw: { kind: "ask", quote: "“Show me the board at …”", list: [] } })], { guest: true, under: "Any station" });
export const phoneOnly = page([tab("anystation", "Another station", { kick: "Any station", big: "On your phone", sub: "Travel, then Boards. Under a station’s board, press Show it on the wall.", tone: "jarvis", draw: { kind: "ask", quote: null, list: [{ name: "Lakeside", said: "One of yours", next: null }] } })]);

const buses = [line("18:27", "Port Example", "3"), { ...line("18:34", "Elmfield", null), bus: true }, line("18:41", "Elmfield", "6", "Delayed", "next"), { ...line("18:50", "Millbank Parkway & Stonebridge…", null, "128 min late", "next"), bus: true }, line("18:52", "Castle Hill", "9", "No live time", "soft")];
export const withbuses = page([tab("departures", "Millbank", { kick: "Millbank", big: "18:34 home", sub: "Replacement bus, on time. Then the 18:41.", tone: "watch", rows: [["On time now", "2 of 5"], ["Cancelled", "none"], ["Last one home", "23:14"]], draw: { kind: "board", lines: buses, lit: 1 } }), any]);
