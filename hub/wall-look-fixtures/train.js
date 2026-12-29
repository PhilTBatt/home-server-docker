// @ts-check

/** @param {string} name @param {string | null} time @param {any} [more] */
const stop = (name, time, more = {}) => ({ name, time, gone: false, off: false, me: null, you: false, ...more });
const gone = { gone: true };
const on = { me: "on", you: true };
const off = { me: "off" };
/** @param {any[]} stops @param {number | null} [at] @param {[string, string] | null} [mark] */
const line = (stops, at = null, mark = null) => ({ stops, at, mark: mark === null ? null : { head: mark[0], under: mark[1] } });
/** @param {any} given */
const byBus = (given) => ({ ...given, bus: true });
/** @param {any[]} lines */
const lines = (...lines) => ({ kind: "line", lines });
/** @param {string | null} station @param {[string, string, string, string | null][]} trains */
const queue = (station, trains) => ({ kind: "queue", station, trains: trains.map(([time, word, tone, under]) => ({ time, word, tone, cancelled: word === "cancelled", under, ...(under !== null && /\bbus\b/.test(under) ? { bus: true } : {}) })) });

/** @param {any} yours @param {any} after @param {any} [more] */
const page = (yours, after, more = {}) => ({ kind: "look", id: "train", title: "Your trains", under: "Elmfield to City station", bar: "tabs", at: "2026-05-12T17:24:00.000Z", opens: "train", guest: false, tabs: [{ id: "train", name: "Your train", body: { state: "ok", tone: "watch", ...yours } }, { id: "nexttrains", name: "After that", body: { state: "ok", tone: "media", ...after } }], ...more });

const yours = { kick: "Next train", big: "18:51", sub: "On time, platform 2. It’s at Lakeside now, one stop away.", rows: [["Leave by", "18:39"], ["Gets in", "19:23"], ["Last reported", "18:24, 1 min early"]], credit: "Train times from Realtime Trains", draw: lines(line([stop("Stonebridge", "18:05", gone), stop("Millbank", "18:14", gone), stop("Lakeside", "18:25"), stop("Elmfield", "18:51", on), stop("City", "19:23", off)], 2, ["It’s here now", "One stop away"])) };
const after = { kick: "If you miss it", big: "19:06", sub: "The 19:21’s cancelled, so then it’s 19:36.", rows: [["Leave by", "18:54"], ["On time now", "3 of 4"], ["Last train", "23:14"]], draw: queue("Elmfield", [["19:06", "on time", "watch", "gets in 19:38"], ["19:21", "cancelled", "bad", null], ["19:36", "on time", "watch", "gets in 20:08"]]) };

export const full = page(yours, after);

export const change = page(
  { kick: "Next train", big: "18:51", sub: "4 min late, expected 18:55, platform 5. It’s between Lakeside and Elmfield, one stop away. Change at Millbank for the 19:12, and it’s tight.", tone: "next", rows: [["Leave by", "18:43"], ["Gets in", "19:31"], ["Time to change", "3 min"]], credit: "Train times from Realtime Trains", draw: lines(line([stop("Stonebridge", "18:12", gone), stop("Lakeside", "18:40", gone), stop("Elmfield", "18:55", on), stop("Millbank", "19:09", off)], 1.6, ["It’s here now", "One stop away"]), line([stop("Millbank", "19:12", { me: "on" }), stop("Riverside", "19:21"), stop("City", "19:31", off)], 0)) },
  { ...after, sub: "Then the 19:36.", rows: [["On time now", "2 of 2"]], draw: queue("Elmfield", [["19:06", "12 min late", "next", "gets in 19:50"], ["19:36", "no live time", "soft", null]]) },
);

const many = ["Stonebridge", "Upper Stonebridge", "Mill Lane", "Fernhill", "Lakeside", "Lakeside North", "Harrow Green", "Priory Road", "Elmfield", "Quarry Bank", "Ashdown", "Ferry Wharf", "Kingsmead", "Oldbrook", "Thornley", "Westgate", "Millbank", "Riverside", "Canal Street", "City"];
export const manystops = page({ ...yours, kick: "You’re on it", big: "07:44", sub: "On time, platform 1. It’s between Quarry Bank and Ashdown.", rows: [["Gets in", "08:41"]], draw: lines(line(many.map((name, i) => stop(name, `0${7 + Math.floor((i * 3) / 60)}:${String((i * 3) % 60).padStart(2, "0")}`, { gone: i < 10, me: i === 8 ? "on" : i === 19 ? "off" : null })), 9.4, ["You’re on it", "Ten stops to go"])) }, after);
export const manychange = page({ ...yours, draw: lines(line([...many.slice(0, 9).map((name, i) => stop(name, "07:10", i < 4 ? gone : i === 6 ? on : {})), stop("Millbank", "07:52", off)], 4, ["It’s here now", "Two stops away"]), line([stop("Millbank", "08:01", { me: "on" }), ...many.slice(9, 18).map((name) => stop(name, "08:20")), stop("City", "08:41", off)], null)) }, after);

const long = "Stonebridge Victoria and Exch…";
export const longnames = page({ ...yours, kick: "Your way home", sub: "On time, no platform yet. By the timetable it’s at Upper Lakeside International now, one stop away.", draw: lines(line([stop("Great Stonebridge Junction", "18:05", gone), stop(long, "18:14", gone), stop("Upper Lakeside International", "18:25"), stop("Elmfield Parkway and Airport", "18:51", on), stop("City Stonebridge Low Level", "19:23", off)], 2, ["About here by now", "One stop away"])) }, { ...after, draw: queue("Elmfield Parkway and Airport", [["19:06", "118 min late", "next", "gets in 21:38"], ["19:21", "no live time", "soft", "platform 13B"], ["19:36", "delayed", "next", "gets in 20:08"]]) }, { under: "The way home, City Stonebridge Low Level to Elmfield Parkway and Airport" });
export const cantsee = page({ ...yours, sub: "On time, platform 2. Can’t see where it is just now.", rows: [["Leave by", "18:39"], ["Gets in", "19:23"], ["Takes", "32 min"]], credit: undefined, draw: lines(line([stop("Elmfield", "18:51", on), stop("Riverside", null, { off: true }), stop("City", "19:23", off)])) }, after);
export const ends = page({ ...yours, sub: "On time, platform 2. Can’t see where it is just now.", rows: [["Leave by", "18:39"]], credit: undefined, draw: lines(line([stop("Elmfield", "18:51", on), stop("City", null, off)])) }, after);
export const leaving = page({ ...yours, sub: "On time, platform 2. It hasn’t left Elmfield yet.", draw: lines(line([stop("Elmfield", "18:51", on), stop("Riverside", "19:05"), stop("City", "19:23", off)], 0, ["Not left yet", "Starts at Elmfield"])) }, after);
export const asked = page(full.tabs[0].body, after);
asked.tabs = full.tabs.map((tab) => (tab.id === "train" ? { ...tab, name: "That train", body: { ...tab.body, kick: "Millbank to City", big: "18:14", sub: "On time, platform 1. It’s at Lakeside now. This is a made-up train.", rows: [["Gets in", "19:23"], ["Coaches", "4"]], credit: "Made-up trains", draw: lines(line([stop("Millbank", "18:14", { me: "on", gone: true }), stop("Lakeside", "18:25"), stop("Elmfield", "18:51"), stop("City", "19:23", off)], 1, ["It’s here now", "Two stops to go"])) } } : tab));
const nothing = lines(line([stop("Elmfield", null, on), stop("City", null, off)]));
export const empty = page({ kick: "Your train", big: "Nothing yet", sub: "No trains to City on the board right now.", tone: "jarvis", state: "empty", rows: [["Last train", "23:14"]], draw: nothing }, { kick: "Your train", big: "Nothing yet", sub: "No trains to City on the board right now.", state: "empty", rows: [], draw: queue("Elmfield", []) });
export const cancelled = page({ kick: "Your train", big: "All cancelled", sub: "The 18:51, 19:06 and 19:21 are cancelled, and there’s nothing after on the board yet.", tone: "bad", state: "empty", rows: [["Last train", "23:14"]], draw: nothing }, { ...after, big: "Nothing yet", sub: "The 19:06, 19:21 and 19:36 are cancelled.", state: "empty", draw: queue("Elmfield", [["19:06", "cancelled", "bad", null], ["19:21", "cancelled", "bad", null], ["19:36", "cancelled", "bad", null]]) });
const failing = { kick: "No answer", big: "From the trains", sub: "It last worked at 18:05. I’ll keep trying.", tone: "stone", state: "failed", rows: [], draw: null };
export const failed = page(failing, failing, { under: "" });

export const bus = page({ kick: "Replacement bus", big: "18:51", sub: "It’s a replacement bus. On time.", rows: [["Leave by", "18:39"], ["Gets in", "19:50"]], draw: lines(byBus(line([stop("Elmfield", "18:51", on), stop("Riverside", "19:20"), stop("City", "19:50", off)]))) }, { ...after, sub: "It’s a replacement bus. The 19:21’s cancelled, so then it’s 19:36.", draw: queue("Elmfield", [["19:06", "118 min late", "next", "bus, in 21:58"], ["19:21", "cancelled", "bad", "a bus"], ["19:36", "on time", "watch", "bus, in 20:38"]]) });
export const buschange = page({ ...yours, sub: "On time. It’s at Lakeside now, one stop away. Change at Millbank for the 19:12, a replacement bus.", draw: lines(line([stop("Lakeside", "18:40"), stop("Elmfield", "18:51", on), stop("Millbank", "19:05", off)], 0, ["It’s here now", "One stop away"]), byBus(line([stop("Millbank", "19:12", { me: "on" }), stop("City", "19:50", off)]))) }, after);
export const askedbus = page({ kick: "Millbank to City", big: "18:14", sub: "It’s a replacement bus. On time. It’s between Millbank and Lakeside.", rows: [], draw: lines(byBus(line([stop("Millbank", "18:14", { me: "on", gone: true }), stop("Lakeside", "18:25"), stop("City", "19:23", off)], 0.4, ["It’s here now", "Two stops to go"]))) }, after);

/** @param {string} day @param {string} way @param {number | null} late */
const mark = (day, way, late) => ({ day, way, state: late === null ? "unknown" : late >= 5 ? "late" : "ok", late });
const marks = ["1", "2", "3", "8", "9", "10", "15", "16"].flatMap((day, i) => [mark(day, "morning", i === 5 ? 12 : i % 3), mark(day, "evening", i === 2 ? 26 : i === 6 ? null : 0)]);

const month = { id: "commute", name: "This month", body: { state: "ok", kick: "Your commute this month", big: "14 of 16", sub: "On time, of the ones I saw.", tone: "civic", rows: [["Lost to delays", "38 min"], ["Best train", "the 07:44"], ["Worst", "the 17:51"]], draw: { kind: "days", marks } } };
export const monthtab = { ...full, opens: "commute", tabs: [...full.tabs, month] };
export const monthone = { ...monthtab, tabs: [...full.tabs, { ...month, body: { ...month.body, draw: { kind: "days", marks: marks.slice(0, 1) } } }] };
export const monthfull = { ...monthtab, tabs: [...full.tabs, { ...month, body: { ...month.body, draw: { kind: "days", marks: Array.from({ length: 20 }, (_, i) => [mark(String(i + 1), "morning", i % 4 ? 0 : 7), mark(String(i + 1), "evening", 0)]).flat() } } }] };
export const monthempty = { ...monthtab, tabs: [...full.tabs, { ...month, body: { ...month.body, state: "empty", big: "No trains yet", sub: "Your next office day starts the count.", rows: [], draw: { kind: "days", marks: [] } } }] };
