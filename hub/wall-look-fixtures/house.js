// @ts-check

/** @param {string} id @param {string} title @param {any[]} tabs */
const page = (id, title, tabs) => ({ kind: "look", id, title, under: "", bar: "tabs", at: "2026-12-29T18:24:00.000Z", opens: id, guest: false, tabs });
/** @param {any[]} rows @param {any} [more] */
const list = (rows, more = {}) => ({ state: "ok", kick: "Needs you", big: `${rows.length} things`, sub: "Jellyfin’s stopped. Bins go out tonight. Then 1 more.", rows: [["Gone wrong", "1"]], tone: "bad", draw: { kind: "inbox", rows }, ...more });
const rows = [
  { tone: "bad", name: "Jellyfin’s stopped", line: "Since 17:52", open: "server", act: "The server" },
  { tone: "next", name: "Bins go out tonight", line: "Green and brown" },
  { tone: "next", name: "Ring the dentist", line: "At 19:00", open: "reminder", act: "Reminders" },
];
const know = [{ tone: "next", name: "Your 18:51 train", line: "On time, platform 2", open: "train", act: "Your trains" }, { tone: "next", name: "2 parcels due today", line: "From Made-up Shop" }];
const known = { id: "goodtoknow", name: "Good to know", body: list(know, { kick: "Good to know", big: "2 things", sub: "Your 18:51 train. 2 parcels due today.", tone: "field" }) };
export const inbox = page("inbox", "Inbox", [{ id: "inbox", name: "Needs you", body: list(rows) }, known]);
export const inboxfull = page("inbox", "Inbox", [{ id: "inbox", name: "Needs you", body: list(Array.from({ length: 6 }, (_, i) => ({ ...rows[i % 3], name: "The very long name of something that needs a look at today, and more", line: "Since quarter past five yesterday afternoon, and it has not come back by itself since then" })), { big: "9 things" }) }, known]);
export const inboxempty = page("inbox", "Inbox", [{ id: "inbox", name: "Needs you", body: list([], { state: "empty", big: "All clear", sub: "Nothing needs you just now.", rows: [], tone: "field" }) }, known]);

/** @param {any} draw @param {any} [more] */
const room = (draw, more = {}) => page("myroom", "Your room", [{ id: "myroom", name: "Right now", body: { state: "ok", kick: "Your room", big: "20.5°", sub: "Lamp’s on and the window’s shut.", rows: [["Damp in the air", "48%"], ["Lights on", "1 of 2"]], tone: "field", draw: { kind: "room", lamp: 0.4, big: 0, open: false, cards: [["Warm enough", "20.5°", "next"], ["Window", "Shut", "field"], ["Lamp", "40%", "next"], ["Big light", "Off", "soft"]], ...draw }, ...more } }]);
export const myroom = room({});
export const myroomopen = room({ lamp: 1, big: 1, open: true, cards: [["A bit cool", "18°", "next"], ["Window", "Open", "field"], ["Bedside lamp 2", "No answer", "soft"], ["Big light", "100%", "next"]] });
export const myroompicked = room({ lamp: 0.4, picked: { lamp: 2, big: null }, cards: [["Warm enough", "20.5°", "next"], ["Window", "Shut", "field"], ["Desk lamp by the window", "40%", "next"], ["Big light", "Off", "soft"]] });
export const myroomall = room({ lamp: 0.4, big: 1, picked: { lamp: 0, big: 1 }, cards: [["Desk lamp", "40%", "next"], ["Big light", "100%", "next"]] });
export const myroomempty = room({ lamp: 0, big: 0, cards: [] }, { state: "empty", big: "Nothing heard yet", sub: "A light or a sensor board shows here once it answers.", rows: [] });
