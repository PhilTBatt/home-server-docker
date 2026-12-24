// @ts-check

const longName = "The Extraordinarily Long Quest of the Lighthouse Keeper: Second Edition";
const names = [{ name: "Star Hollow", tone: "media" }, { name: "Kart Clash", tone: "jarvis" }, { name: "Deep Dungeon", tone: "civic" }, { name: "The rest", tone: "stone" }];
const days = [["Mon", "1 h", [0, 1, 0, 0]], ["Tue", "2 h", [1, 0, 1, 0]], ["Wed", "", [0, 0, 0, 0]], ["Thu", "3 h", [2, 1, 0, 0]], ["Fri", "4½ h", [2, 1.5, 0.5, 0.5]], ["Sat", "2 h", [0, 0.5, 1, 0.5]], ["Sun", "2 h", [1.5, 0, 0, 0.5]]];
/** @param {string} id @param {string} name @param {any} body */
const tab = (id, name, body) => ({ id, name, body: { state: "ok", kick: "", sub: "", rows: [], draw: null, ...body } });
/** @param {any[]} tabs @param {any} [more] */
const page = (tabs, more = {}) => ({ kind: "look", id: "games", title: "Games", under: "How you’ve played", bar: "tabs", at: "2026-05-12T19:32:00.000Z", opens: "games", guest: false, tabs, ...more });
/** @param {any[][]} list @param {string} best @param {number} [ahead] */
const dayRows = (list, best, ahead = 7) => list.map(([name, label, parts], i) => ({ name, label, parts, best: name === best, ahead: i >= ahead }));

const week = tab("games", "This week", { kick: "This week", big: "14½ hours", sub: "Two hours less than by now last week.", tone: "civic", rows: [["Best day", "Friday, 4½ h"], ["None at all", "Wednesday"], ["Usually", "after nine"]], draw: { look: "days", games: names, days: dayRows(days, "Fri") } });
const which = tab("whichgames", "Which games", { kick: "Where it went", big: "Star Hollow", sub: "Nearly half your week.", tone: "media", rows: [["Total so far", "41 hours"], ["First seen", "30 November"], ["Achievements", "12 of 40"]], draw: { look: "split", total: "14½ h", rows: [{ ...names[0], share: 390, label: "6½ hours" }, { ...names[1], share: 240, label: "4 hours" }, { ...names[2], share: 150, label: "2½ hours" }, { ...names[3], share: 90, label: "1½ hours" }] } });
const playing = tab("gamenow", "Playing now", { kick: "On the Xbox", big: "Star Hollow", sub: "Playing for 48 minutes.", tone: "jarvis", rows: [["Bed in", "2 h 28"], ["Today", "1 h 20"], ["Achievements", "3 tonight"]], draw: { look: "now", value: "48", unit: "minutes", share: 0.24, label: "Bed in 2 h 28" } });

export const full = page([week, which, playing]);
export const monday = page([
  { ...week, body: { ...week.body, big: "11 hours", sub: "11 hours more than by now last week.", draw: { look: "days", games: names, days: dayRows([["Mon", "11 h", [6, 3, 1, 1]], ...days.slice(1).map(([name]) => [name, "", [0, 0, 0, 0]])], "Mon", 1) } } },
  { ...which, body: { ...which.body, sub: "The only one this week.", draw: { look: "split", total: "20 min", rows: [{ ...names[0], share: 20, label: "20 min" }] } } },
]);
export const long = page([
  { ...week, body: { ...week.body, sub: "I’ve only been counting since Monday. Mostly Friday. Steam and Xbox aren’t answering, so today may be short.", rows: [["Best day", "Wednesday, 14½ h"], ["None at all", "Wednesday and Thursday"], ["Usually", "after two in the afternoon"]], draw: { look: "days", games: names.map((one) => ({ ...one, name: longName })), days: dayRows(days.map(([name]) => [name, "14½ h", [6, 5, 3, 0.5]]), "Wed") } } },
  { ...which, body: { ...which.body, big: "The Extraordinarily Long…", rows: [["Total so far", "1,241 hours since 30 November"], ["First seen", "30 November 2025"], ["Achievements", "1,012 of 4,000"]], draw: { look: "split", total: "101½ h", rows: names.map((one, i) => ({ ...one, name: longName, share: [6000, 60, 20, 5][i], label: "100 hours" })) } } },
  { ...playing, body: { ...playing.body, kick: "Playing now", big: "Something on the Xbox", sub: "It’s been on for 10 h 48. I can’t see which game. 12 alerts saved for the next summary.", rows: [["Bed", "it’s past bedtime"], ["Today", "10 h 48"]], draw: { look: "now", value: "10:48", unit: "hours", share: 1, label: "Past bedtime" } } },
]);
export const nobed = page([week, which, { ...playing, body: { ...playing.body, rows: [["Today", "1 h 20"]], draw: { look: "now", value: "0", unit: "minutes", share: null, label: "" } } }]);
export const empty = page([tab("games", "This week", { state: "empty", kick: "This week", big: "Nothing played yet", sub: "Last was Star Hollow, on Friday.", tone: "civic" })]);
export const failed = page([tab("games", "This week", { state: "failed", kick: "No answer", big: "From the play log", sub: "It last worked at 20:05. I’ll keep trying.", tone: "stone" })]);
