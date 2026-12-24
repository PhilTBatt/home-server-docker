// @ts-check

const clear = { night: false, up: 0.85, cloud: 0.4, wet: 0, snow: false, frost: true };
/** @param {string} time @param {string} name @param {string} tone @param {boolean} [on] */
const bead = (time, name, tone, on = false) => ({ time, name, tone, on });
/** @param {string} id @param {string} name @param {any} body */
const tab = (id, name, body) => ({ id, name, body: { state: "ok", rows: [], ...body } });
/** @param {any[]} tabs */
const page = (tabs) => ({ kind: "look", id: "morning", title: "Good morning", under: "Comes up by itself when you wake up", bar: "tabs", at: "2026-01-13T07:10:00.000Z", opens: tabs[0].id, guest: false, tabs });
const credit = "Weather data by Open-Meteo.com";

const today = tab("today", "Today", { kick: "Good morning", big: "Office day", sub: "Zero degrees and mostly clear. Your train’s on time.", tone: "next", rows: [["Leave by", "07:32"], ["Warmest", "6° at 13:00"], ["Rain", "likely at nine"]], credit, draw: { kind: "hills", ...clear, beads: [bead("07:44", "Train in", "watch", true), bead("09:30", "Stand-up", "jarvis"), bead("13:00", "Lunch", "next"), bead("17:51", "Train, usually", "civic"), bead("19:00", "Five-a-side", "next")] } });
const yourtrain = tab("yourtrain", "Your train", { kick: "Leave in 22 min", big: "07:44", sub: "Platform 1. It’s two stops away.", tone: "watch", rows: [["If you miss it", "07:59"], ["Tram", "08:21, by the timetable"], ["Gets in", "08:16"]], draw: { kind: "hills", ...clear, beads: [bead("07:32", "Leave", "next", true), bead("07:44", "Elmfield", "watch"), bead("07:58", "Lakeside", "watch"), bead("08:16", "City", "watch")] } });
const slept = tab("slept", "While you slept", { kick: "While you slept", big: "All quiet", sub: "Jellyfin was down 03:36 to 03:40. Twisted lampshade finished at 05:15.", tone: "civic", rows: [["I held back", "2 alerts"], ["Parcels today", "1"], ["Tests", "passed at 04:00"]], draw: { kind: "hills", ...clear, night: true, up: null, frost: false, beads: [bead("23:12", "Bedtime", "civic"), bead("02:21", "Updated", "watch"), bead("03:36", "Jellyfin back up", "watch"), bead("05:15", "Print done", "media"), bead("07:10", "You’re up", "next")] } });

export const full = page([today, yourtrain, slept]);
export const dark = page([{ ...today, body: { ...today.body, sub: "Minus three degrees and snowing. Your train’s 9 min late.", draw: { ...today.body.draw, up: 0, cloud: 1, wet: 0.7, snow: true, frost: true } } }]);
export const wet = page([{ ...today, body: { ...today.body, big: "Home day", sub: "Eleven degrees and pouring. Take an umbrella.", draw: { ...today.body.draw, up: 1, cloud: 1, wet: 1, frost: false, beads: [bead("09:30", "Stand-up", "jarvis", true)] } } }]);
export const plain = page([tab("today", "Today", { kick: "Good morning", big: "Tuesday", sub: "", tone: "next", draw: { kind: "hills", night: false, up: null, cloud: 0, wet: 0, snow: false, frost: false, beads: [] } })]);
export const failed = page([today, tab("yourtrain", "Your train", { state: "failed", kick: "No answer", big: "From the trains", sub: "It last worked at 06:51. I’ll keep trying.", tone: "stone", draw: null }), slept]);
export const longnames = page([
  { ...today, body: { ...today.body, big: "Office day", sub: "Minus twelve degrees and mostly clear. The 07:14’s cancelled, so it’s the 07:44. Take an umbrella. Forecast from 05:20. I couldn’t read your calendar.", draw: { ...today.body.draw, beads: [bead("07:44", "Train in", "watch", true), bead("09:30", "Everybody round…", "jarvis"), bead("11:00", "Quarterly revie…", "jarvis"), bead("13:00", "Millbank Commun…", "next"), bead("17:51", "Train, usually", "civic"), bead("19:00", "Stonebridge cli…", "next")] } } },
  { ...yourtrain, body: { ...yourtrain.body, kick: "Leave in 22 min", sub: "Platform 12a. 26 min late, so 08:10. Engineering works between Elmfield and Stonebridge Works…. Change at Millbank Central for the 08:31.", draw: { ...yourtrain.body.draw, beads: [bead("07:32", "Leave", "next", true), bead("07:44", "Millbank Centra…", "watch"), bead("08:21", "Stonebridge Wor…", "watch"), bead("09:58", "Lakeside Parkwa…", "watch")] } } },
  { ...slept, body: { ...slept.body, big: "3 things to look at", sub: "qBittorrent stopped at 02:10 and isn’t back. The backup failed at 03:00.", tone: "bad", draw: { ...slept.body.draw, beads: [bead("23:12", "Bedtime", "civic"), bead("02:10", "qBittorren… down", "bad", true), bead("03:00", "Backup failed", "bad", true), bead("04:00", "Tests failed", "bad", true), bead("05:15", "Print failed", "bad", true), bead("07:10", "You’re up", "next")] } } },
]);
