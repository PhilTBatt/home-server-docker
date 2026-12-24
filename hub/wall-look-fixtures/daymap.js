// @ts-check

/** @typedef {[string, string]} Row */

/** @param {string} id @param {string} name @param {string | undefined} chip @param {any} body */
const tab = (id, name, chip, body) => ({ id, name, ...(chip === undefined ? {} : { chip }), body: { state: "ok", rows: [], sub: "", ...body } });
/** @param {number[]} flat @returns {[number, number][]} */
const pairs = (flat) => Array.from({ length: flat.length / 2 }, (_, i) => [flat[i * 2], flat[i * 2 + 1]]);

const map = {
  pieces: [
    { k: "walk", from: 452, to: 464, p: pairs([130, 420, 160, 390, 175, 372, 200, 341, 235, 317]) },
    { k: "ride", from: 466, to: 498, p: pairs([235, 317, 320, 308, 380, 270, 460, 243, 530, 196, 610, 172, 690, 158]) },
    { k: "walk", from: 498, to: 512, p: pairs([690, 158, 715, 140, 745, 107, 790, 84]) },
    { k: "walk", from: 772, to: 776, p: pairs([790, 84, 820, 112, 850, 150, 885, 187]) },
    { k: "walk", from: 800, to: 805, p: pairs([885, 187, 850, 150, 820, 112, 790, 84]) },
    { k: "walk", from: 1052, to: 1066, p: pairs([790, 84, 745, 107, 715, 140, 690, 158]) },
    { k: "ride", from: 1071, to: 1102, p: pairs([690, 158, 610, 172, 530, 196, 460, 243, 380, 270, 320, 308, 235, 317]) },
    { k: "walk", from: 1102, to: 1114, p: pairs([235, 317, 200, 341, 175, 372, 160, 390, 130, 420]) },
    { k: "walk", from: 1120, to: 1140, p: pairs([130, 420, 170, 440, 230, 458, 255, 485, 300, 487]) },
    { k: "walk", from: 1200, to: 1224, p: pairs([300, 487, 255, 485, 230, 458, 170, 440, 130, 420]) },
  ],
  places: [{ name: "The office", home: false, x: 790, y: 84 }, { name: "Bakehouse", home: false, x: 885, y: 187 }, { name: "Millbank Pitches", home: false, x: 300, y: 487 }, { name: "Home", home: true, x: 130, y: 420 }],
};
/** @param {number | null} at @param {number} from @param {number} upto @param {any} [more] */
const on = (at, from, upto, more = {}) => ({ kind: "map", at, from, upto, on: 0, ...more });

/** @param {string} day @param {string} way @param {number | null} late */
const mark = (day, way, late) => ({ day, way, state: late === null ? "unknown" : late >= 5 ? "late" : "ok", late });
const marks = ["1", "2", "3", "8", "9", "10", "15", "16"].flatMap((day, i) => [mark(day, "morning", i === 5 ? 12 : i % 3), mark(day, "evening", i === 2 ? 26 : i === 6 ? null : 0)]);

const train = tab("stopa", "Train in", "07:44", { kick: "This morning", big: "32 min", sub: "Elmfield to City station, on time.", tone: "civic", rows: [["Left home", "07:32"], ["Platform", "1"], ["Got in", "about 08:16"]], draw: on(null, 464, 498, { map }) });
const office = tab("stopb", "The office", "08:32", { kick: "The office", big: "9 hours", sub: "Two things in your calendar. Longest gap was two hours.", tone: "jarvis", rows: [["Got there", "08:32"], ["Left", "17:32"], ["In your calendar", "2"]], draw: on(0, 512, 1052) });
const lunch = tab("stopc", "Lunch", "12:52", { kick: "Bakehouse", big: "33 min out", sub: "The only time you left the office.", tone: "watch", rows: [["Walked", "1.1 km"], ["Back by", "13:25"], ["Weather", "dry, 6°"]], draw: on(1, 772, 800) });
const football = tab("stopd", "Five-a-side", "19:00", { kick: "Five-a-side", big: "Won 6–4", sub: "Home by 20:24.", tone: "next", rows: [["At the pitch", "58 minutes"], ["Walked there", "1.6 km"], ["Rain", "missed it"]], draw: on(2, 1140, 1200) });
const commute = tab("commute", "My commute", "Dec", { kick: "Your commute this month", big: "14 of 16", sub: "On time, of the ones I saw.", tone: "civic", rows: [["Lost to delays", "38 min"], ["Best train", "the 07:44"], ["Worst", "the 17:51"]], draw: { kind: "days", marks, rail: true } });
const today = tab("today", "What happened", "All day", { kick: "Around the hub", big: "6 things", sub: "The server needed you once.", tone: "jarvis", rows: [["From the server", "3"], ["From Jarvis", "2"], ["Deals", "1"]], draw: { kind: "beads", beads: [{ time: "02:21", name: "Backed up", tone: "watch", on: false }, { time: "08:16", name: "Looked it up", tone: "jarvis", on: false }, { time: "14:05", name: "A deal", tone: "next", on: false }, { time: "17:52", name: "2 apps down", tone: "bad", on: true }, { time: "18:40", name: "You got in", tone: "jarvis", on: false }, { time: "20:10", name: "Print done", tone: "media", on: false }] } });
const goodnight = tab("goodnight", "Goodnight", "23:00", { kick: "Goodnight", big: "Sleep well", sub: "Tomorrow’s a home day. I’ll wake you at 07:45.", tone: "civic", rows: [["Sleep", "8 h 45 if you go now"], ["Lights", "fading down"], ["Held back", "3 alerts"]], draw: { kind: "night", out: [{ time: "09:30", name: "Stand-up", tone: "jarvis" }, { time: "13:00", name: "Lunch", tone: "watch" }, { time: "19:00", name: "Football", tone: "next" }], in: [{ time: "09:30", name: "Stand-up", tone: "jarvis" }, { time: "12:30", name: "Dentist", tone: "watch" }, { time: "15:00", name: "Review", tone: "civic" }] } });

/** @param {any[]} tabs @param {string} [opens] */
const page = (tabs, opens) => ({ kind: "look", id: "daymap", title: "Your day", under: "Tuesday 22 December", bar: "steps", at: "2026-05-12T20:40:00.000Z", opens: opens ?? tabs[0].id, guest: false, tabs });

export const full = page([train, office, lunch, football, commute, today, goodnight], "stopd");
export const one = page([{ ...office, id: "stopa", body: { ...office.body, big: "2 h 10 so far", sub: "You’re still there. One thing in your calendar.", draw: on(0, 512, 642, { map: { pieces: map.pieces.slice(0, 3), places: [map.places[0], map.places[3]] } }) } }, { ...commute, body: { ...commute.body, draw: { kind: "days", marks: marks.slice(0, 5), rail: true } } }, today, goodnight]);
const beads = [{ time: "09:30", name: "Stand-up", tone: "jarvis" }, { time: "12:30", name: "Dentist", tone: "watch" }, { time: "15:00", name: "Review", tone: "jarvis" }, { time: "19:00", name: "Five-a-side", tone: "next" }];
/** @param {number} i */
const line = (i) => ({ kind: "line", at: null, from: 0, upto: 0, on: i, beads });
export const nomap = page([
  tab("stopa", "Stand-up", "09:30", { kick: "09:30 to 09:45", big: "Stand-up", tone: "jarvis", draw: line(0) }),
  tab("stopb", "Dentist", "12:30", { kick: "12:30 to 13:00", big: "Dentist", tone: "watch", draw: line(1) }),
  tab("stopc", "Review", "15:00", { kick: "On now", big: "Review", sub: "Till 16:00.", tone: "jarvis", draw: line(2) }),
  tab("stopd", "Five-a-side", "19:00", { kick: "Today at 19:00", big: "Five-a-side", sub: "Leave by 18:40.", tone: "next", rows: [["Ends", "20:00"], ["Coming", "9 of 10"]], draw: line(3) }),
  { ...commute, body: { ...commute.body, draw: { kind: "days", marks, rail: false } } }, today, goodnight,
], "stopc");
export const empty = page([
  tab("stopa", "Today", "So far", { state: "empty", kick: "Today", big: "Just starting", sub: "Nothing’s happened yet. Your day fills in as it goes.", tone: "field", draw: on(0, 0, 0, { at: 0, map: { pieces: [], places: [map.places[3]] } }) }),
  tab("commute", "My commute", "Dec", { state: "empty", kick: "Your commute this month", big: "No trains yet", sub: "The first office day this month starts the count.", tone: "civic", draw: { kind: "days", marks: [], rail: false } }),
  tab("today", "What happened", "All day", { state: "empty", kick: "Around the hub", big: "All quiet", sub: "Nothing to tell you yet. Prints, deals and anything that breaks will show here.", tone: "jarvis", draw: { kind: "beads", beads: [] } }),
  tab("goodnight", "Goodnight", "Night", { kick: "Tomorrow", big: "Home day", sub: "Nothing in the calendar.", tone: "civic", draw: { kind: "night", out: [], in: [] } }),
]);
/** @param {string} id @param {string} name @param {string} chip @param {string} big @param {string} sub */
const gone = (id, name, chip, big, sub) => tab(id, name, chip, { state: "failed", kick: "No answer", big, sub, tone: "stone", draw: null });
export const failed = page([gone("stopa", "Today", "So far", "From your map", "I can’t see where you’ve been today. I’ll keep trying."), gone("commute", "My commute", "Dec", "From your commute", "I’ll keep trying."), gone("today", "What happened", "All day", "From the hub’s day", "I’ll keep trying."), gone("goodnight", "Goodnight", "Night", "From your evening", "I’ll keep trying.")]);
const long = { pieces: map.pieces.slice(0, 4), places: [{ name: "Stonebridge Works…", home: false, x: 790, y: 84 }, { name: "Millbank Community…", home: false, x: 885, y: 187 }, { name: "Lakeside Climbing…", home: false, x: 820, y: 240 }, { name: "Elmfield Allotment…", home: false, x: 200, y: 500 }, { name: "Home", home: true, x: 130, y: 420 }, { name: "The Old Mill Yard", home: false, x: 180, y: 330 }] };
export const longnames = page([
  tab("stopa", "Train in", "07:44", { kick: "This morning", big: "1 h 46", sub: "Millbank Community Hospital to Stonebridge Works Junction, 26 min late. The 07:14 was cancelled. Your usual train.", tone: "civic", rows: [["Left home", "07:32"], ["Platform", "12a"], ["Got in", "about 09:58"]], draw: on(null, 464, 498, { map: long }) }),
  tab("stopb", "Stonebridge W…", "08:32", { kick: "Stonebridge Works and Engineering…", big: "11 h 12 so far", sub: "You’re still there. Fourteen things in your calendar.", tone: "jarvis", rows: [["Got there", "08:32"], ["In your calendar", "14"]], draw: on(0, 512, 900) }),
  tab("stopc", "Lunch", "12:52", { kick: "Millbank Community Garden and Ca…", big: "1 h 10 out", sub: "You were out four times today.", tone: "watch", draw: on(1, 772, 776) }),
  tab("stopd", "Everybody rou…", "19:00", { kick: "Today at 19:00", big: "Everybody round to Elmfield…", sub: "Leave by 18:40.", tone: "next", rows: [["Ends", "23:30"], ["Coming", "19 of 22"]], draw: on(3, 1140, 1140) }),
  commute,
  { ...today, body: { ...today.body, draw: { kind: "beads", beads: Array.from({ length: 6 }, (_, i) => ({ time: `${10 + i}:4${i}`, name: ["qBittorren… down", "12 achievements", "Print failed", "14 checks failed", "Spotted for you", "Rang your phone"][i], tone: ["bad", "media", "bad", "bad", "next", "jarvis"][i], on: i === 3 })) } } },
  { ...goodnight, body: { ...goodnight.body, draw: { kind: "night", out: [{ time: "09:30", name: "Everybody rou…", tone: "jarvis" }, { time: "13:00", name: "Community gar…", tone: "watch" }, { time: "19:00", name: "Millbank lates…", tone: "next" }], in: [{ time: "09:30", name: "Everybody rou…", tone: "jarvis" }, { time: "12:30", name: "Dentist and th…", tone: "watch" }, { time: "15:00", name: "Quarterly revi…", tone: "civic" }] } } },
]);
