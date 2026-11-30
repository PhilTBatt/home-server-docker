// @ts-check

export const skies = ["clear", "partly", "cloudy", "fog", "drizzle", "rain", "heavy-rain", "showers", "sleet", "hail", "snow", "thunder", "unknown"];
export const states = ["ok", "waiting", "failed", "off"];
export const sources = ["openmeteo", "metoffice"];
export const dayWords = ["Today", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const most = { hours: 12, days: 7, credit: 80, why: 80, summary: 120 };
export const temps = { low: -90, high: 60 };
export const windMost = 300;
export const pageKeys = ["credit", "days", "fetchedAt", "hours", "kind", "now", "source", "stale", "state", "summary", "sunrise", "sunset", "why"];
export const nowKeys = ["day", "feels", "gustMph", "rainChance", "sky", "temp", "windMph"];
export const hourKeys = ["day", "rainChance", "sky", "temp", "time"];
export const dayKeys = ["date", "high", "low", "name", "rainChance", "sky"];
export const chart = { left: 150, step: 90, iconTop: 92, tempTop: 186, tempBottom: 286, base: 420, barMost: 96, nowX: 104 };
export const tiles = { top: 470, height: 168, nowLeft: 40, nowWidth: 340, dayLeft: 404, dayWidth: 110, dayGap: 11 };
const wetSkies = ["drizzle", "rain", "heavy-rain", "showers", "sleet", "hail", "snow", "thunder"];
const hidden = /[\u0000-\u001f\u007f-\u009f\u00a0\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;
const clockWords = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
export const skyWords = { clear: "Clear", partly: "Partly cloudy", cloudy: "Cloudy", fog: "Fog", drizzle: "Drizzle", rain: "Rain", "heavy-rain": "Heavy rain", showers: "Showers", sleet: "Sleet", hail: "Hail", snow: "Snow", thunder: "Thunder", unknown: "Not known" };

/**
 * @typedef {"clear" | "partly" | "cloudy" | "fog" | "drizzle" | "rain" | "heavy-rain" | "showers" | "sleet" | "hail" | "snow" | "thunder" | "unknown"} Sky
 * @typedef {"ok" | "waiting" | "failed" | "off"} WeatherState
 * @typedef {{ temp: number | null, feels: number | null, sky: Sky, windMph: number | null, gustMph: number | null, rainChance: number | null, day: boolean | null }} WeatherNow
 * @typedef {{ time: string, temp: number | null, sky: Sky, rainChance: number | null, day: boolean | null }} WeatherHour
 * @typedef {{ date: string, name: string, high: number | null, low: number | null, sky: Sky, rainChance: number | null }} WeatherDay
 * @typedef {{ kind: "weather", state: WeatherState, why: string | null, source: "openmeteo" | "metoffice" | null, credit: string, fetchedAt: string | null, stale: boolean, summary: string | null, now: WeatherNow | null, hours: WeatherHour[], days: WeatherDay[], sunrise: string | null, sunset: string | null }} WeatherPage
 * @typedef {"sun" | "night" | "cloud" | "fog" | "rain" | "snow" | "thunder" | "none"} Icon
 * @typedef {{ x: number, label: string, temp: string, warmest: boolean, dotY: number, tempY: number, icon: Icon, rain: string, rainShown: boolean, barY: number, barHeight: number, barOpacity: number }} HourView
 * @typedef {{ name: string, icon: Icon, high: string, low: string, rain: string, wet: boolean, x: number }} DayView
 * @typedef {{ kicker: string, coat: boolean, title: string, lines: string[] }} NowView
 * @typedef {{ mode: "full" | "empty", state: WeatherState, failed: boolean, temp: string, headline: string, source: string, stale: boolean, hours: HourView[], line: string, now: NowView, days: DayView[], credit: string, fetched: string, empty: string }} WeatherView
 */

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {Record<string, unknown>} value
 * @param {string[]} keys
 * @returns {boolean}
 */
function hasKeys(value, keys) {
  const got = Object.keys(value).sort();
  return got.length === keys.length && got.every((key, i) => key === keys[i]);
}

/**
 * @param {unknown} value
 * @param {number} low
 * @param {number} high
 * @returns {boolean}
 */
function isWhole(value, low, high) {
  return value === null || (typeof value === "number" && Number.isInteger(value) && value >= low && value <= high);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isTemp(value) {
  return isWhole(value, temps.low, temps.high);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isChance(value) {
  return isWhole(value, 0, 100);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isWind(value) {
  return isWhole(value, 0, windMost);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isDayFlag(value) {
  return value === null || typeof value === "boolean";
}

/**
 * @param {unknown} value
 * @param {number} longest
 * @returns {boolean}
 */
function isWords(value, longest) {
  return typeof value === "string" && value.length > 0 && value.length <= longest && !hidden.test(value);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
export function isSky(value) {
  return typeof value === "string" && skies.includes(value);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isClock(value) {
  return typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isInstant(value) {
  return typeof value === "string" && value.length <= 40 && /^\d{4}-\d{2}-\d{2}T/.test(value) && !hidden.test(value) && Number.isFinite(Date.parse(value));
}

/**
 * @param {unknown} value
 * @returns {value is WeatherNow}
 */
function isNow(value) {
  return isObject(value) && hasKeys(value, nowKeys) && isTemp(value.temp) && isTemp(value.feels) && isSky(value.sky) && isWind(value.windMph) && isWind(value.gustMph) && isChance(value.rainChance) && isDayFlag(value.day);
}

/**
 * @param {unknown} value
 * @returns {value is WeatherHour}
 */
function isHour(value) {
  return isObject(value) && hasKeys(value, hourKeys) && isClock(value.time) && isTemp(value.temp) && isSky(value.sky) && isChance(value.rainChance) && isDayFlag(value.day);
}

/**
 * @param {unknown} value
 * @returns {value is WeatherDay}
 */
function isDay(value) {
  if (!isObject(value) || !hasKeys(value, dayKeys) || typeof value.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value.date)) return false;
  const noon = new Date(`${value.date}T12:00:00Z`);
  if (!Number.isFinite(noon.getTime()) || noon.toISOString().slice(0, 10) !== value.date) return false;
  return typeof value.name === "string" && dayWords.includes(value.name) && isTemp(value.high) && isTemp(value.low) && isSky(value.sky) && isChance(value.rainChance);
}

/**
 * @param {unknown} value
 * @returns {value is WeatherPage}
 */
export function isWeatherPage(value) {
  if (!isObject(value) || !hasKeys(value, pageKeys) || value.kind !== "weather" || typeof value.stale !== "boolean") return false;
  if (typeof value.state !== "string" || !states.includes(value.state)) return false;
  if (!(value.why === null || isWords(value.why, most.why)) || !(value.summary === null || isWords(value.summary, most.summary))) return false;
  if (!(value.source === null || (typeof value.source === "string" && sources.includes(value.source)))) return false;
  if (!(value.now === null || isNow(value.now))) return false;
  if (!Array.isArray(value.hours) || value.hours.length > most.hours || !value.hours.every(isHour)) return false;
  if (!Array.isArray(value.days) || value.days.length > most.days || !value.days.every(isDay)) return false;
  if (!(value.sunrise === null || isClock(value.sunrise)) || !(value.sunset === null || isClock(value.sunset)) || !(value.fetchedAt === null || isInstant(value.fetchedAt))) return false;
  return isWords(value.credit, most.credit);
}

/**
 * @param {number | null} value
 * @returns {string}
 */
function degrees(value) {
  return value === null ? "\u2013" : `${Math.round(value) === 0 ? 0 : Math.round(value)}\u00b0`;
}

/**
 * @param {string} at
 * @returns {string}
 */
function clock(at) {
  return clockWords.format(new Date(at));
}

/**
 * @param {string} time
 * @returns {number}
 */
function minutesOf(time) {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
}

/**
 * @param {Sky} sky
 * @returns {boolean}
 */
export function isWet(sky) {
  return wetSkies.includes(sky);
}

/**
 * @param {Sky} sky
 * @param {boolean} day
 * @returns {Icon}
 */
export function iconFor(sky, day) {
  if (sky === "clear") return day ? "sun" : "night";
  if (sky === "partly") return day ? "sun" : "night";
  if (sky === "cloudy") return "cloud";
  if (sky === "fog") return "fog";
  if (sky === "snow" || sky === "sleet") return "snow";
  if (sky === "thunder") return "thunder";
  if (sky === "unknown") return "none";
  return "rain";
}

/**
 * @param {string} time
 * @param {string | null} sunrise
 * @param {string | null} sunset
 * @returns {boolean}
 */
export function isDaytime(time, sunrise, sunset) {
  const here = minutesOf(time);
  if (sunrise === null || sunset === null) return here >= 7 * 60 && here < 19 * 60;
  return here >= minutesOf(sunrise) && here < minutesOf(sunset);
}

/**
 * @param {WeatherHour | WeatherNow} hour
 * @returns {boolean}
 */
function rainy(hour) {
  return isWet(hour.sky) || (hour.rainChance !== null && hour.rainChance >= 50);
}

/**
 * @param {WeatherPage} page
 * @returns {string}
 */
export function headlineOf(page) {
  if (page.hours.length === 0) return page.now === null ? "" : skyWords[page.now.sky];
  const snowy = (/** @type {WeatherHour | WeatherNow} */ hour) => hour.sky === "snow" || hour.sky === "sleet";
  const wetNow = page.now !== null ? rainy(page.now) : rainy(page.hours[0]);
  const span = `the next ${page.hours.length === 1 ? "hour" : `${page.hours.length} hours`}`;
  if (wetNow) {
    const dry = page.hours.find((hour, i) => !rainy(hour) && (i + 1 >= page.hours.length || !rainy(page.hours[i + 1])));
    return dry === undefined ? `Wet for ${span}` : `Dry from ${dry.time}`;
  }
  const wet = page.hours.find(rainy);
  if (wet === undefined) return `Dry for ${span}`;
  return `${snowy(wet) ? "Snow" : "Rain"} from ${wet.time}`;
}

/**
 * @param {string} words
 * @returns {string}
 */
function sentence(words) {
  const told = words.charAt(0).toUpperCase() + words.slice(1);
  return /[.!?]$/.test(told) ? told : `${told}.`;
}

/**
 * @param {WeatherPage} page
 * @returns {{ source: string, fetched: string, empty: string, headline: string }}
 */
export function stateWords(page) {
  const why = page.why === null ? "" : ` ${sentence(page.why)}`;
  const at = page.fetchedAt === null ? "" : clock(page.fetchedAt);
  if (page.state === "waiting") return { source: "Waiting for the first forecast", fetched: "Not fetched yet, asked every 15 minutes", empty: `Waiting for the first forecast.${why} It asks every 15 minutes.`, headline: "Waiting" };
  if (page.state === "off") return { source: "No forecast", fetched: "", empty: `No forecast to show.${why}`, headline: "No forecast" };
  if (page.state === "failed") {
    return {
      source: at === "" ? "The forecast couldn't be read" : page.stale ? `Stale: the last good forecast is from ${at}` : `The last ask failed; this is from ${at}`,
      fetched: `${page.why === null ? "The last ask failed" : sentence(page.why).slice(0, -1)}${at === "" ? "" : ` \u00b7 last fetched ${at}`}, asked every 15 minutes`,
      empty: `The forecast couldn't be read.${why} The hub asks again every 15 minutes.`,
      headline: "Not read",
    };
  }
  return {
    source: at === "" ? "" : page.stale ? `Stale: the last good forecast is from ${at}` : `Fetched ${at}`,
    fetched: at === "" ? "" : `${page.stale ? "Stale, last fetched" : "Fetched"} ${at}, asked every 15 minutes`,
    empty: "No forecast yet. The hub asks every 15 minutes.",
    headline: "",
  };
}

/**
 * @param {WeatherPage} page
 * @returns {WeatherView}
 */
export function weatherView(page) {
  const said = stateWords(page);
  const known = /** @type {number[]} */ (page.hours.map((hour) => hour.temp).filter((temp) => temp !== null));
  const coolest = known.length === 0 ? 0 : Math.min(...known);
  const warmestTemp = known.length === 0 ? 0 : Math.max(...known);
  const yOf = (/** @type {number} */ temp) => (warmestTemp === coolest ? Math.round((chart.tempTop + chart.tempBottom) / 2) : Math.round(chart.tempBottom - ((temp - coolest) / (warmestTemp - coolest)) * (chart.tempBottom - chart.tempTop)));
  const hours = page.hours.map((hour, i) => {
    const chance = hour.rainChance ?? 0;
    const barHeight = hour.rainChance === null ? 0 : Math.max(4, Math.round((chance / 100) * chart.barMost));
    const dotY = hour.temp === null ? -1 : yOf(hour.temp);
    return {
      x: chart.left + i * chart.step,
      label: hour.time,
      temp: degrees(hour.temp),
      warmest: hour.temp !== null && known.length > 1 && hour.temp === warmestTemp && warmestTemp !== coolest,
      dotY,
      tempY: dotY - 30,
      icon: iconFor(hour.sky, hour.day ?? isDaytime(hour.time, page.sunrise, page.sunset)),
      rain: hour.rainChance === null ? "" : `${hour.rainChance}%`,
      rainShown: chance >= 30,
      barY: chart.base - barHeight,
      barHeight,
      barOpacity: Math.round((0.25 + chance / 110) * 100) / 100,
    };
  });
  const line = hours.filter((hour) => hour.dotY >= 0).map((hour) => `${hour.x},${hour.dotY}`).join(" ");
  const soon = [page.now, ...page.hours.slice(0, 3)].some((hour) => hour !== null && hour.rainChance !== null && hour.rainChance >= 50);
  const now = page.now;
  /** @type {NowView} */
  const nowView = now === null
    ? { kicker: "Right now", coat: false, title: "Not known yet", lines: [] }
    : {
        kicker: soon ? "Take a coat" : "Right now",
        coat: soon,
        title: now.feels === null || now.temp === null || now.feels === now.temp ? `${skyWords[now.sky]}, ${degrees(now.temp)}` : `${skyWords[now.sky]}, feels like ${degrees(now.feels)}`,
        lines: [
          now.windMph === null ? "" : `Wind ${now.windMph} mph${now.gustMph !== null && now.gustMph > now.windMph ? `, gusts ${now.gustMph} mph` : ""}`,
          now.rainChance === null ? "" : `${now.rainChance}% chance of rain`,
          [page.sunrise === null ? "" : `Sunrise ${page.sunrise}`, page.sunset === null ? "" : `sunset ${page.sunset}`].filter((part) => part !== "").join(" \u00b7 "),
        ].filter((part) => part !== ""),
      };
  const days = page.days.map((day, i) => ({
    name: day.name,
    icon: iconFor(day.sky, true),
    high: degrees(day.high),
    low: degrees(day.low),
    rain: day.rainChance === null ? "" : `${day.rainChance}%`,
    wet: day.rainChance !== null && day.rainChance >= 30,
    x: tiles.dayLeft + i * (tiles.dayWidth + tiles.dayGap),
  }));
  const empty = now === null && page.hours.length === 0 && page.days.length === 0;
  return {
    mode: empty ? "empty" : "full",
    state: page.state,
    failed: page.state === "failed",
    temp: degrees(now?.temp ?? page.hours[0]?.temp ?? null),
    headline: empty && said.headline !== "" ? said.headline : headlineOf(page),
    source: said.source,
    stale: page.stale || page.state === "failed",
    hours,
    line,
    now: nowView,
    days,
    credit: page.credit,
    fetched: said.fetched,
    empty: empty ? said.empty : "",
  };
}

export const weatherNote = "From the hub's forecast tracker: the next 12 hours and 7 days, with the chance of rain as bars. Times and days are London's.";
