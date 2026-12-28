// @ts-check

/** @typedef {[from: number | null, long: number, title: string, tone: string, lane?: number, lanes?: number]} Thing */
const names = ["Tue", "Wed", "Thu", "Fri", "Sat", "Sun", "Mon"];
const ids = ["tuesday", "wednesday", "thursday", "friday", "saturday", "sunday", "monday"];
const full4 = [["Work", "jarvis"], ["Out", "watch"], ["Fun", "next"], ["Home", "media"]];

/** @param {number} hour */
const clock = (hour) => `${String(Math.floor(hour)).padStart(2, "0")}:${String(Math.round((hour % 1) * 60)).padStart(2, "0")}`;
/** @param {Thing[]} things */
const listOf = (things) => {
  const room = things.length > 6 ? 5 : 6;
  return { list: things.slice(0, room).map(([from, , title, tone]) => ({ time: from === null ? (title === "One due" ? "Parcel" : "All day") : clock(from), title, tone, from: from === null ? null : from * 60 })), extra: Math.max(0, things.length - room) };
};
/** @param {number} i @param {Thing[]} things */
const dayOf = (i, things) => {
  const { list, extra } = listOf(things);
  return { id: ids[i], name: names[i], date: String(22 + i), today: i === 0, off: i > 2, blocks: things.filter(([from]) => from !== null).map(([from, long, , tone, lane = 0, lanes = 1]) => ({ from, to: /** @type {number} */ (from) + long, lane, lanes, tone })), allDay: things.filter(([from]) => from === null).map(([, , , tone]) => tone).slice(0, 2), list, more: extra };
};

/** @type {Thing[][]} */
const week = [
  [[9.5, 0.5, "Stand-up", "jarvis"], [13, 1, "Lunch", "watch"], [19, 1, "Five-a-side", "next"]],
  [[null, 0, "One due", "media"], [9.5, 0.5, "Stand-up", "jarvis"], [12.5, 0.75, "Dentist", "watch"], [15, 1, "Sprint review", "jarvis"]],
  [[9.5, 0.5, "Stand-up", "jarvis"], [13, 0.4, "Finish work", "jarvis"], [19, 2, "Film", "next"]],
  [[9, 1, "Presents", "next"], [14, 2, "Dinner", "media"]],
  [[12, 2.5, "Boxing Day walk", "watch"]],
  [],
  [[11, 1, "Tidy up", "media"]],
];
/** @type {[string, string, string, string, [string, string][]][]} */
const said = [
  ["Today, home day", "3 things", "Five-a-side at 19:00. Leave by 18:40.", "next", [["First", "09:30"], ["Longest gap", "14:00 to 18:00"], ["Done by", "20:00"]]],
  ["Tomorrow, home day", "3 things", "Dentist at 12:30. Leave by 12:05.", "watch", [["First", "09:30"], ["Longest gap", "10:00 to 12:30"], ["Done by", "16:00"]]],
  ["Christmas Eve", "3 things", "Film at 19:00.", "next", [["First", "09:30"], ["Longest gap", "13:24 to 18:00"], ["Done by", "21:00"]]],
  ["Christmas Day", "2 things", "Presents at 09:00.", "next", [["First", "09:00"], ["Longest gap", "10:00 to 14:00"], ["Done by", "16:00"]]],
  ["Boxing Day", "1 thing", "Boxing Day walk at 12:00.", "watch", [["First", "12:00"], ["Done by", "14:30"], ["Weather", "dry, 4°"]]],
  ["Sunday", "Nothing booked", "Nothing in the calendar.", "civic", [["Weather", "wet, 6°"]]],
  ["Boxing Day (bank holiday)", "1 thing", "Tidy up at 11:00.", "media", [["First", "11:00"], ["Done by", "12:00"], ["Weather", "maybe wet, 8°"]]],
];

/** @type {Record<number, string[]>} */
const busy = { 1: ["jarvis", "watch", "next"], 2: ["jarvis", "jarvis", "media"], 3: ["jarvis", "watch"], 4: ["jarvis", "next"], 5: ["next"], 7: ["jarvis"], 8: ["jarvis", "next"], 9: ["jarvis", "media"], 11: ["jarvis", "next", "next"], 12: ["watch"], 14: ["jarvis"], 15: ["jarvis", "next"], 16: ["jarvis", "jarvis"], 18: ["jarvis", "media"], 19: ["next", "next"], 21: ["jarvis"], 22: ["jarvis", "watch", "next"], 23: ["jarvis", "watch", "jarvis", "media", "media"], 24: ["jarvis", "jarvis", "next"], 25: ["next", "media"], 26: ["watch"], 28: ["media"], 31: ["next", "next"] };
/** @param {number} weeks @param {number} start @param {number} last @param {number} today @param {Record<number, string[]>} things @param {any} [words] */
const monthOf = (weeks, start, last, today, things, words) => {
  const cells = Array.from({ length: weeks * 7 }, (_, i) => {
    const date = i - start + 1;
    const inside = date >= 1 && date <= last;
    const tones = inside ? (things[date] ?? []) : [];
    const { list, extra } = listOf(tones.map((tone, j) => /** @type {Thing} */ ([9.5 + j * 2, 1, ["Stand-up", "Lunch", "Film", "Dentist", "Tidy up"][j % 5], tone])));
    return { key: `2026-12-${String(date).padStart(2, "0")}`, date: String(date), inside, today: date === today, past: date < today, off: i % 7 > 4, blocks: tones.slice(0, 3), more: Math.max(0, tones.length - 3), list, extra };
  });
  return { weeks, cells, kinds: full4, picks: Object.fromEntries(cells.filter((cell) => cell.inside).map((cell) => [cell.key, words?.(cell) ?? { kick: `${cell.date} December`, big: cell.list.length === 0 ? "Nothing booked" : `${cell.list.length + cell.extra} things`, sub: cell.list.length === 0 ? "Nothing in the calendar." : "Stand-up at 09:30.", rows: [] }])) };
};

/** @param {string} id @param {string} name @param {any} body @param {any} [more] */
const tab = (id, name, body, more = {}) => ({ id, name, ...more, body: body === null ? null : { state: "ok", tone: "jarvis", rows: [], ...body } });
const cards = [["Bins out", "Every week", "Tonight, 21:00"], ["A parcel’s due", "By the shop’s email", "Tomorrow"], ["Take the parcel in", "Just the once", "Tomorrow, 12:00"], ["Wrap the last presents", "Just the once", "Thursday, 18:00"], ["Renew the railcard", "Just the once", "4 January, 09:00"]];
const reminders = tab("reminder", "Reminders", { kick: "Tonight, 21:00", big: "Bins out", sub: "Every week.", tone: "next", rows: [["Today", "2 left"], ["Next 7 days", "5"], ["To add one", "just tell me"]], draw: { cards } });
const weekBody = { kick: "The next seven days", big: "Quiet one", sub: "Three working days, then Christmas.", rows: [["Busiest", "Wednesday"], ["Next", "Five-a-side, 19:00"], ["Free", "Sunday"]] };
const monthBody = { kick: "December", big: "44 things", sub: "Your busiest week was the first one.", tone: "civic", rows: [["Football", "4 times"], ["Days off", "9"], ["Next month", "Dentist, the 14th"]], draw: monthOf(5, 1, 31, 22, busy) };

/** @param {Thing[][]} days @param {any} [more] @param {any} [body] @param {any[]} [rest] @param {any[]} [kinds] */
const page = (days, more = {}, body = weekBody, rest = [tab("month", "Month", monthBody), reminders], kinds = full4) => ({
  kind: "look", id: "calendar", title: "Calendar", under: "Point at a day to lift it out", bar: "toggle", at: "2026-05-12T17:24:00.000Z", opens: "calendar", guest: false, ...more,
  tabs: [tab("calendar", "Week", { ...body, draw: { days: days.map((things, i) => dayOf(i, things)), kinds } }), ...rest, ...days.map((things, i) => tab(ids[i], names[i], { kick: more.guest ? ids[i][0].toUpperCase() + ids[i].slice(1) : said[i][0], big: things.length === 0 ? "Nothing booked" : things.length === 1 ? "1 thing" : `${things.length} things`, sub: things.length === 0 ? "Nothing in the calendar." : more.guest ? `Busy at ${clock(things[0][0] ?? 9)}.` : said[i][2], tone: more.guest ? "jarvis" : said[i][3], rows: said[i][4], draw: { on: i } }, { of: "calendar" }))],
});

export const full = page(week);
const blank = week.map(() => /** @type {Thing[]} */ ([]));
export const empty = page(blank, {}, { kick: "The next seven days", big: "Nothing booked", sub: "Three working days, then Christmas.", rows: [] }, [tab("month", "Month", { ...monthBody, big: "Nothing booked", sub: "", rows: [], draw: { ...monthOf(4, 0, 28, 10, {}), kinds: [] } }), tab("reminder", "Reminders", { kick: "Reminders", big: "Nothing to do", sub: "Say “remind me to…” with a time, and it’ll be here.", state: "empty", tone: "next", draw: null })], []);

const longTitle = "Quarterly planning with everybody in the…";
/** @type {Thing[]} */
const twelve = [[null, 0, "Somebody’s birthday", "next"], [null, 0, "Annual leave", "soft"], [6.5, 1, longTitle, "jarvis"], [8, 2, longTitle, "jarvis", 0, 3], [8.5, 1.5, "Overlapping one", "watch", 1, 3], [9, 3, "Another on top", "#8e24aa", 2, 3], [12, 1, "Lunch", "next"], [13, 0, "A moment", "soft"], [14, 2, "Workshop", "jarvis", 0, 2], [15, 2, "Catch up", "jarvis", 1, 2], [18, 1, "Football", "next"], [22, 2, "A late one", "next"]];
const allBusy = Object.fromEntries(Array.from({ length: 31 }, (_, i) => [i + 1, ["jarvis", "watch", "next", "media", "soft", "jarvis", "jarvis", "watch", "next", "media", "soft", "jarvis"]]));
export const packed = page(week.map(() => twelve), {}, { kick: "The next seven days", big: "Busy one", sub: "One calendar couldn’t be read, so there may be more.", rows: [["Busiest", "Today"], ["Next", "Quarterly planning…, 06:30"]] }, [tab("month", "Month", { ...monthBody, big: "372 things", draw: monthOf(6, 5, 31, 31, allBusy) }), tab("reminder", "Reminders", { kick: "Wednesday, 21:00", big: "Ring the people about the…", sub: "Every weekday.", tone: "next", rows: [["Today", "none left"], ["Late", "3"]], draw: { cards: Array.from({ length: 5 }, () => ["Ring the people about the thing that they said they’d ring about", "Every weekday", "Wednesday, 21:00"]) } })]);

/** @param {Thing[]} things */
const hidden = (things) => things.filter(([, , title]) => title !== "One due").map(([from, long]) => /** @type {Thing} */ ([from, long, "Busy", "soft"]));
export const guest = page(week.map(hidden), { guest: true, under: "Only the times, while guests are here" }, { ...weekBody, sub: "Only the times show while guests are here.", rows: [["Busiest", "Wednesday"], ["Next", "19:00"], ["Free", "Sunday"]] }, [tab("month", "Month", { ...monthBody, sub: "Only the times show while guests are here.", rows: [], draw: { ...monthOf(5, 1, 31, 22, Object.fromEntries(Object.entries(busy).map(([day, tones]) => [day, tones.map(() => "soft")]))), kinds: [] } })], []);

const failing = { kick: "No answer", big: "From Google", sub: "Sign in again on the hub.", tone: "stone", state: "failed", draw: null };
export const failed = { ...full, tabs: [tab("calendar", "Week", failing), tab("month", "Month", failing), reminders] };
export const alone = { ...full, bar: "tabs", under: "Your reminders", opens: "reminder", tabs: [reminders] };
