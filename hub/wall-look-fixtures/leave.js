// @ts-check

/** @param {string} id @param {string} name @param {any} body */
const tab = (id, name, body) => ({ id, name, body: { state: "ok", rows: [], ...body } });
/** @param {any[]} tabs */
const page = (...tabs) => ({ kind: "look", id: "leave", title: "Leave now", under: "Comes up by itself when it’s nearly time", bar: "tabs", at: "2026-01-13T18:24:00.000Z", opens: "howlong", guest: false, tabs });
const weather = { night: false, up: 1, cloud: 1, wet: 0, snow: false, frost: false };
const shape = [[48, 120], [120, 96], [210, 150], [260, 260], [380, 268], [470, 210], [560, 260], [600, 380], [720, 410], [800, 380], [900, 470], [952, 512]];

const howlong = tab("howlong", "How long", { kick: "Five-a-side at 19:00", big: "Leave at 18:40", sub: "It’s a 20 minute walk. You’ve got time for a drink.", tone: "next", rows: [["Walk", "20 minutes"], ["Dry till", "21:00"], ["Coming", "9 of 10"]], draw: { kind: "ring", minutes: 16, share: 16 / 30 } });
const theway = tab("theway", "The way", { kick: "1.6 km", big: "20 minutes", sub: "The way you went last Tuesday.", tone: "jarvis", rows: [["Dark", "since 15:44"], ["Path", "might be icy"], ["Back by", "about 20:20"]], draw: { kind: "way", end: "football", name: "Pitch", time: "19:00", walk: "20 min", shape, weather } });

export const full = page(howlong, theway);
export const dentist = page(
  tab("howlong", "How long", { kick: "Dentist at 12:30", big: "Leave at 12:19", sub: "It’s about an 11 minute walk. Shoes on.", tone: "next", rows: [["Walk", "about 11 minutes"], ["Rain", "wet now"]], draw: { kind: "ring", minutes: 4, share: 4 / 30 } }),
  tab("theway", "The way", { kick: "About 900 m", big: "About 11 minutes", sub: "I haven’t seen you walk it yet.", tone: "jarvis", rows: [["Dark by", "15:44"], ["Back by", "about 13:11"]], draw: { kind: "way", end: "marker", name: "Dentist", time: "12:30", walk: "about 11 min", shape: null, weather: { ...weather, wet: 0.7 } } }),
);
export const train = page(
  tab("howlong", "How long", { kick: "The 07:44, expected 07:53", big: "Leave now", sub: "It’s a 10 minute walk. Time to go. The 07:14’s cancelled.", tone: "next", rows: [["Walk", "10 minutes"], ["Platform", "1"]], draw: { kind: "ring", minutes: 0, share: 0 } }),
  tab("theway", "The way", { kick: "To Elmfield", big: "10 minutes", sub: "For the 07:44, platform 1.", tone: "jarvis", rows: [["Dark", "until 08:12"], ["Last call", "07:34"]], draw: { kind: "way", end: "train", name: "Elmfield", time: "07:44", walk: "10 min", shape: null, weather: { ...weather, snow: true, wet: 0.7, frost: true } } }),
);
export const longnames = page(
  tab("howlong", "How long", { kick: "Everybody round to Millb… at 19:00", big: "Leave at 18:40", sub: "It’s about a 48 minute walk. You’ll be 12 min late.", tone: "bad", rows: [["Walk", "about 48 minutes"], ["Dry till", "morning"], ["Coming", "19 of 22"]], draw: { kind: "ring", minutes: 1, share: 1 / 30 } }),
  tab("theway", "The way", { kick: "About 3.8 km", big: "About 48 minutes", sub: "The way you went on 30 September.", tone: "jarvis", rows: [["Dark", "since 15:44"], ["Path", "might be icy"], ["Back by", "about 23:48"]], draw: { kind: "way", end: "marker", name: "Everybody round to…", time: "19:00", walk: "about 48 min", shape: [[500, 520], [420, 300], [300, 120], [560, 48], [800, 200], [740, 330], [610, 300], [560, 420]], weather } }),
);
