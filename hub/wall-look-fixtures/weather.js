// @ts-check

const credit = "Weather data by Open-Meteo.com";

/** @param {number} from @param {(number | null)[]} temps @param {number[]} rains */
const hours = (from, temps, rains) => temps.map((temp, i) => ({ hour: String((from + i) % 24).padStart(2, "0"), temp, rain: rains[i] >= 20 ? rains[i] : null }));
/** @param {[string, number | null, number | null, number | null][]} list @param {number | null} on */
const days = (list, on) => ({ on, days: list.map(([name, low, high, rain]) => ({ name, low, high, rain, wet: null })) });
const dry = { cloud: 1, wet: 0, snow: false, frost: false, sun: false, night: false };

/** @param {string} id @param {string} name @param {any} body */
const tab = (id, name, body) => ({ id, name, body: { state: "ok", credit, ...body } });
/** @param {any[]} tabs @param {any} [more] */
const page = (tabs, more = {}) => ({ kind: "look", id: "weather", title: "Weather", under: "At home", bar: "tabs", at: "2026-05-12T17:24:00.000Z", opens: "weather", guest: false, tabs, ...more });

const now = tab("weather", "Now", { kick: "Now", big: "4°, dry", sub: "Feels like 1°. Fine for football.", tone: "field", rows: [["Wind", "6 mph"], ["Sunrise", "08:22"], ["Gusts", "14 mph"]], draw: { ...dry, night: true, hours: hours(18, [4, 4, 4, 3, 3, 2, 2, 1, 1, 0, 0, -1], [3, 3, 8, 70, 88, 62, 26, 10, 5, 4, 3, 3]) } });
const tonight = tab("tonight", "Tonight", { kick: "Tonight", big: "Rain at nine", sub: "Four hours of it, then frost by six.", tone: "jarvis", rows: [["Heaviest", "22:00"], ["Dry again", "01:00"], ["Coldest", "−1° at 06:00"]], draw: { ...dry, night: true, wet: 0.7, frost: true, hours: hours(18, [4, 4, 4, 3, 3, 2, 2, 1, 1, 0, 0, -1, -1, 0], [3, 8, 8, 70, 88, 62, 32, 10, 5, 4, 3, 3, 2, 2]) } });
const tomorrow = tab("tomorrow", "Tomorrow", { kick: "Tomorrow", big: "5° and bright", sub: "Windy after three.", tone: "next", rows: [["Warmest", "5° at 13:00"], ["Wind", "18 mph at 15:00"], ["Sunset", "15:45"]], draw: { ...dry, cloud: 0.5, sun: true, hours: hours(7, [0, 0, 1, 2, 3, 4, 5, 5, 4, 4, 3, 2, 2, 1, 1], [2, 2, 2, 2, 3, 3, 4, 4, 5, 6, 8, 6, 5, 5, 5]) } });
const week = tab("week", "The week", { kick: "The week", big: "Cold and dry", sub: "No snow forecast for Christmas.", tone: "civic", rows: [["Wettest", "Today"], ["Coldest", "Friday, −3°"], ["Warmest", "Monday, 8°"]], draw: days([["Tue", 2, 6, 80], ["Wed", -1, 5, 10], ["Thu", -2, 3, 5], ["Fri", -3, 2, 5], ["Sat", -1, 4, 20], ["Sun", 2, 6, 40], ["Mon", 3, 8, 35]], 3) });

export const full = page([now, tonight, tomorrow, week]);
export const guest = page([tab("weather", "Now", { ...now.body, sub: "Feels like 1°. Take a coat." }), tonight, tomorrow, week], { guest: true });
const failing = { kick: "No answer", big: "From the forecast", sub: "It last worked at 14:20. I’ll keep trying.", tone: "stone", rows: [], draw: null, state: "failed" };
export const failed = page([tab("weather", "Now", failing), tab("tonight", "Tonight", failing), tab("tomorrow", "Tomorrow", failing), tab("week", "The week", failing)]);
const wait = { kick: "Now", big: "Not yet", sub: "The hub hasn’t had a forecast yet. It’s asking now.", tone: "jarvis", rows: [], draw: null, state: "waiting" };
export const empty = page([tab("weather", "Now", wait), tab("tonight", "Tonight", { ...wait, kick: "Tonight" }), tab("tomorrow", "Tomorrow", { ...wait, kick: "Tomorrow" }), tab("week", "The week", { ...wait, kick: "The week" })]);
export const snowy = page([
  tab("weather", "Now", { kick: "Now", big: "−12°, snowing", sub: "Feels like −19°. Take a coat. Forecast from 14:20.", tone: "field", rows: [["Wind", "31 mph"], ["Sunset", "15:45"], ["Gusts", "52 mph"]], draw: { ...dry, wet: 0.8, snow: true, frost: true, hours: hours(9, [-12, -12, -11, -10, -9, -9, -10, -11, -13, -14, -15, -16], [100, 100, 100, 100, 90, 80, 70, 60, 50, 40, 30, 20]) } }),
  tab("tonight", "Tonight", { kick: "Tonight", big: "Dry and frosty", sub: "Frost by six.", tone: "jarvis", rows: [["Coldest", "−1° at 06:00"]], draw: { ...dry, cloud: 0, night: true, frost: true, hours: hours(20, [4, null, 3, 2, 2, 1, 1, 0, 0, -1, -1, 0], []) } }),
  tab("tomorrow", "Tomorrow", { kick: "Tomorrow", big: "33° and bright", sub: "Dry all day.", tone: "next", rows: [["Warmest", "33° at 16:00"]], draw: { ...dry, cloud: 0, sun: true, hours: hours(7, [14, 16, 19, 22, 25, 28, 30, 32, 33, 33, 32, 30, 27, 24, 21], []) } }),
  tab("week", "The week", { kick: "The week", big: "Mild, some rain", sub: "Rain likely on two of the seven days.", tone: "civic", rows: [["Warmest", "Monday, 33°"]], draw: { on: 2, days: [{ name: "Tue", low: 12, high: 33, rain: 100, wet: null }, { name: "Wed", low: null, high: 5, rain: null, wet: "Rain" }, { name: "Thu", low: -12, high: null, rain: 0, wet: null }, { name: "Fri", low: null, high: null, rain: null, wet: null }, { name: "Sat", low: 4, high: 4, rain: 20, wet: null }] } }),
]);
