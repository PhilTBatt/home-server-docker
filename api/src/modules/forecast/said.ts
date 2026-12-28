import { londonNow } from "../trains/alerts.js";
import { coldest, dayFrom, dayHours, dayName, dryUntil, eveningFrom, firstWet, frostHour, heaviest, hoursBetween, isWindy, minutesOf, needsCoat, needsUmbrella, nextHours, nightHours, nightOver, nightUntil, staysDry, warmest, warmFrom, wetnessOf, wetSpell, windiest, coldUnder, likelyChance, maybeChance, type Ahead, type AheadDay, type AheadHour } from "./ahead.js";
import { capital, degreesSaid, degreesWords, dryLook, hourWords, isWetSky, numberWords, wetName, wetNow } from "./words.js";

export type WeatherWords = { big: string; sub: string; rows: [string, string][] };
export const homeHours = 12;
export const umbrellaHours = 14;
export const dayOver = 22 * 60;
export const snowTalkFrom = "12-18";
export const snowTalkUntil = "12-25";

const sentences = (parts: (string | null)[]) => parts.filter((part): part is string => part !== null && part !== "").join(" ");
const keep = (rows: ([string, string] | null)[]) => rows.filter((row): row is [string, string] => row !== null);
const isEvening = (now: Date) => londonNow(now).minutes >= eveningFrom || londonNow(now).minutes < nightOver;
const hoursLeft = (now: Date) => (isEvening(now) ? homeHours : Math.max(homeHours, (dayOver - londonNow(now).minutes) / 60));

export function staleWords(ahead: Ahead): string | null {
  return ahead.from !== null && (ahead.stale || ahead.state === "failed") ? `Forecast from ${ahead.from}.` : null;
}

export function nowWords(hour: Pick<AheadHour, "temp" | "sky" | "rainMm">): string | null {
  const temp = hour.temp === null ? null : degreesWords(hour.temp);
  const wet = wetNow(hour.sky);
  const sky = wet ?? (hour.sky === "unknown" ? null : hour.rainMm === null || hour.rainMm <= 0 ? "dry" : dryLook(hour.sky));
  return temp === null && sky === null ? null : temp === null ? capital(sky as string) : sky === null ? temp : `${temp}, ${sky}`;
}

function fallingNow(ahead: Ahead, hour: AheadHour): boolean {
  return ahead.now !== null && isWetSky(ahead.now.sky) && ahead.hours[0]?.at === hour.at;
}

const mightWords = (name: string) => `might ${["rain", "snow", "hail", "thunder"].includes(name) ? name : `be ${name}`}`;

function rainLine(hours: AheadHour[], falling = false): string | null {
  const spell = wetSpell(hours);
  if (spell === null) return null;
  const name = wetName(spell.from.sky);
  const likely = wetnessOf(spell.from) === "likely";
  if (hours[0] === spell.from) {
    const start = falling ? `${capital(name)} now` : likely ? `${capital(name)} likely any time now` : `It ${mightWords(name)} any time now`;
    return spell.dryAgain === null ? `${start}.` : `${start}, dry again by ${hourWords(spell.dryAgain.time)}.`;
  }
  return likely ? `${capital(name)} likely at ${hourWords(spell.from.time)}.` : `${capital(mightWords(name))} at ${hourWords(spell.from.time)}.`;
}

function frostLine(hours: AheadHour[], now: Date): string | null {
  const frost = frostHour(hours);
  return frost === null ? null : Date.parse(frost.at) <= now.getTime() ? "It\u2019s freezing now." : `Frost by ${hourWords(frost.time)}.`;
}

export function aheadLine(ahead: Ahead, now: Date): string | null {
  const count = hoursLeft(now);
  const hours = nextHours(ahead.hours, now, count);
  if (hours.length === 0) return null;
  const said = sentences([rainLine(hours, fallingNow(ahead, hours[0])), frostLine(hours, now)]);
  if (said !== "") return said;
  if (staysDry(hours, now, new Date(now.getTime() + (count - 1) * 3_600_000)) !== true) return null;
  return isEvening(now) ? "Dry till morning." : "Dry all day.";
}

export function outsideWords(ahead: Ahead, now: Date): WeatherWords | null {
  const big = ahead.now === null ? null : nowWords(ahead.now);
  if (big === null) return null;
  const hours = nextHours(ahead.hours, now, homeHours);
  const wettest = heaviest(hours);
  const low = coldest(hours);
  const tomorrow = ahead.days.find((day) => day.date === dayFrom(londonNow(now).day, 1));
  const next = tomorrow === undefined ? null : dayLine(tomorrow);
  return {
    big,
    sub: sentences([aheadLine(ahead, now), staleWords(ahead)]),
    rows: keep([wettest === null ? null : ["Wettest", wettest.time], low === null || low.temp === null ? null : ["Coldest", `${degreesWords(low.temp)} at ${low.time}`], next === null ? null : ["Tomorrow", next]]),
  };
}

export function dayLook(day: Pick<AheadDay, "sky" | "rainChance">): string | null {
  if (day.rainChance !== null && day.rainChance >= likelyChance) return wetName(day.sky) === "snow" ? "snowy" : "wet";
  if (day.rainChance !== null && day.rainChance >= maybeChance) return wetName(day.sky) === "snow" ? "maybe snow" : "maybe wet";
  if (day.rainChance === null && isWetSky(day.sky)) return wetName(day.sky) === "snow" ? "snowy" : "wet";
  return day.rainChance === null && day.sky === "unknown" ? null : "dry";
}

export function dayLine(day: Pick<AheadDay, "sky" | "rainChance" | "high">): string | null {
  const look = dayLook(day);
  if (day.high === null) return look;
  return look === null ? degreesWords(day.high) : `${look}, ${degreesWords(day.high)}`;
}

export function dryLine(ahead: Ahead, at: Date, until?: Date): string | null {
  const count = hoursLeft(at);
  const dry = dryUntil(hoursBetween(ahead.hours, at, until ?? new Date(at.getTime() + count * 3_600_000)));
  if (dry === null) return null;
  if (dry.wetNow) {
    const name = wetName(dry.last.sky);
    return fallingNow(ahead, dry.last) ? `${capital(name)} when you go.` : wetnessOf(dry.last) === "likely" ? `${capital(name)} likely when you go.` : `It ${mightWords(name)} when you go.`;
  }
  if (dry.until !== null) return `It\u2019s dry till ${hourWords(dry.until.time)}.`;
  return staysDry(ahead.hours, at, until ?? new Date(at.getTime() + (count - 1) * 3_600_000)) === true ? (isEvening(at) ? "It\u2019s dry till morning." : "It\u2019s dry all day.") : null;
}

export function dryRow(ahead: Ahead, at: Date): [string, string] | null {
  const dry = dryUntil(hoursBetween(ahead.hours, at, new Date(at.getTime() + homeHours * 3_600_000)));
  if (dry === null) return null;
  if (dry.wetNow) return [capital(wetName(dry.last.sky)), fallingNow(ahead, dry.last) ? "wet now" : `${wetnessOf(dry.last)} when you go`];
  if (dry.until !== null) return ["Dry till", dry.until.time];
  return staysDry(ahead.hours, at, new Date(at.getTime() + (homeHours - 1) * 3_600_000)) === true ? ["Dry till", isEvening(at) ? "morning" : "tonight"] : null;
}

export function takeWords(ahead: Ahead, now: Date): { coat: boolean; umbrella: boolean; words: string } | null {
  const hours = nextHours(ahead.hours, now, umbrellaHours);
  const coat = needsCoat(hours);
  const umbrella = needsUmbrella(hours);
  if (coat === null || umbrella === null) return null;
  return { coat, umbrella, words: coat && umbrella ? "Take a coat and an umbrella." : coat ? "Take a coat." : umbrella ? "Take an umbrella." : "No coat needed." };
}

export function morningLine(ahead: Ahead): string | null {
  const now = ahead.now;
  if (now === null || now.temp === null) return null;
  const sky = wetNow(now.sky) ?? (now.sky === "clear" ? "clear" : now.sky === "partly" ? "mostly clear" : dryLook(now.sky));
  return `${degreesSaid(now.temp)}${sky === null ? "" : ` and ${sky}`}.`;
}

export function warmRow(ahead: Ahead, date: string, name = "Warmest"): [string, string] | null {
  const top = warmest(dayHours(ahead.hours, date));
  return top === null || top.temp === null ? null : [name, `${degreesWords(top.temp)} at ${top.time}`];
}

export function windRow(ahead: Ahead, now: Date): [string, string] | null {
  const hours = nextHours(ahead.hours, now, homeHours);
  if (hours.length === 0 || hours.every((hour) => hour.windMph === null)) return null;
  const first = hours.find(isWindy);
  if (first === undefined) return ["Wind", `${Math.round(windiest(hours)?.windMph ?? 0)} mph at most`];
  return ["Wind", first === hours[0] ? "strong now" : `picks up at ${hourWords(first.time)}`];
}

export function rainRow(ahead: Ahead, now: Date): [string, string] | null {
  const hours = nextHours(ahead.hours, now, homeHours);
  const wet = firstWet(hours);
  if (wet !== null) return [capital(wetName(wet.sky)), wet === hours[0] ? (fallingNow(ahead, wet) ? "now" : `${wetnessOf(wet)} any time now`) : `${wetnessOf(wet)} ${wetnessOf(wet) === "likely" ? "at" : "at about"} ${hourWords(wet.time)}`];
  return staysDry(hours, now, new Date(now.getTime() + (homeHours - 1) * 3_600_000)) === true ? ["Rain", "none"] : null;
}

function unbroken(hours: AheadHour[], until: number): boolean {
  const last = hours[hours.length - 1];
  return last !== undefined && minutesOf(last.time) === until - 60 && Date.parse(last.at) - Date.parse(hours[0].at) === (hours.length - 1) * 3_600_000;
}

function lasting(count: number): string {
  return count === 1 ? "An hour" : `${capital(numberWords(count))} hours`;
}

export function tonightWords(ahead: Ahead, now: Date): WeatherWords | null {
  const hours = nightHours(ahead.hours, now).filter((hour) => Date.parse(hour.at) + 3_600_000 > now.getTime());
  if (hours.length === 0) return null;
  const spell = wetSpell(hours);
  const frost = frostHour(hours);
  const low = coldest(hours);
  const cold: [string, string] | null = low === null || low.temp === null ? null : ["Coldest", `${degreesWords(low.temp)} at ${low.time}`];
  if (spell === null) {
    if (hours.some((hour) => wetnessOf(hour) === "unknown") || !unbroken(hours, nightUntil)) return null;
    const windy = windiest(hours);
    return {
      big: frost === null ? "Dry all night" : "Dry and frosty",
      sub: sentences([frost !== null ? (frostLine(hours, now) as string) : low === null || low.temp === null ? null : `No colder than ${degreesWords(low.temp)}.`, staleWords(ahead)]),
      rows: keep([cold, windy === null || windy.windMph === null ? null : ["Wind", `${Math.round(windy.windMph)} mph at ${windy.time}`]]),
    };
  }
  const name = capital(wetName(spell.from.sky));
  const started = spell.from === hours[0] && Date.parse(spell.from.at) <= now.getTime();
  const falling = started && fallingNow(ahead, spell.from);
  const sure = wetnessOf(spell.from) === "likely";
  const word = started ? (sure ? `${name} likely soon` : `Maybe ${wetName(spell.from.sky)} soon`) : sure ? `${name} at ${hourWords(spell.from.time)}` : `Maybe ${wetName(spell.from.sky)} at ${hourWords(spell.from.time)}`;
  const frostAfter = frost !== null && spell.dryAgain !== null && Date.parse(frost.at) >= Date.parse(spell.dryAgain.at);
  const length = spell.dryAgain === null ? "It could last till morning" : started ? `Dry again by ${hourWords(spell.dryAgain.time)}` : `${lasting(spell.hours.length)} of it`;
  const worst = heaviest(hours);
  return {
    big: falling ? `${name} now` : word,
    sub: sentences([frost === null ? `${length}.` : frostAfter ? `${length}, then frost by ${hourWords(frost.time)}.` : `${length}. ${frostLine(hours, now) as string}`, staleWords(ahead)]),
    rows: keep([worst === null ? null : ["Heaviest", worst.time], spell.dryAgain === null ? null : ["Dry again", spell.dryAgain.time], cold]),
  };
}

function windLine(hours: AheadHour[]): string | null {
  const windy = hours.filter(isWindy);
  if (windy.length === 0) return null;
  if (windy.length >= hours.length - 2) return "Windy all day.";
  if (windy[0] !== hours[0]) return `Windy after ${hourWords(windy[0].time)}.`;
  const calm = hours.find((hour) => !isWindy(hour)) as AheadHour;
  return `Windy till ${hourWords(calm.time)}.`;
}

export function dryDaytime(ahead: Ahead, date: string): boolean {
  const hours = dayHours(ahead.hours, date, 7 * 60, dayOver);
  return hours[0]?.time === "07:00" && unbroken(hours, dayOver) && hours.every((hour) => wetnessOf(hour) === "dry");
}

export function tomorrowWords(ahead: Ahead, now: Date): WeatherWords | null {
  const date = dayFrom(londonNow(now).day, 1);
  const day = ahead.days.find((one) => one.date === date);
  if (day === undefined || (day.high === null && day.sky === "unknown")) return null;
  const hours = dayHours(ahead.hours, date, 7 * 60, dayOver);
  const allDry = dryDaytime(ahead, date);
  const look = allDry || dayLook(day) === "dry" ? (dryLook(day.sky) ?? "dry") : dayLook(day);
  const wet = wetSpell(hours);
  const wind = windiest(hours);
  const rain = wet === null ? null : wet.from === hours[0] ? `${wetnessOf(wet.from) === "likely" ? capital(wetName(wet.from.sky)) : `It ${mightWords(wetName(wet.from.sky))}`} first thing${wet.dryAgain === null ? "" : `, dry by ${hourWords(wet.dryAgain.time)}`}.` : rainLine(hours);
  const said = sentences([rain, windLine(hours)]);
  return {
    big: day.high === null ? capital(look ?? "") : look === null ? degreesWords(day.high) : `${degreesWords(day.high)} and ${look}`,
    sub: sentences([said === "" ? (allDry ? "Dry all day." : null) : said, staleWords(ahead)]),
    rows: keep([warmRow(ahead, date), wind === null || wind.windMph === null ? null : ["Wind", `${Math.round(wind.windMph)} mph at ${wind.time}`], day.sunset === null ? null : ["Sunset", day.sunset]]),
  };
}

export function warmthWord(temp: number): "cold" | "mild" | "warm" {
  const whole = Math.round(temp);
  return whole < coldUnder ? "cold" : whole >= warmFrom ? "warm" : "mild";
}

export function weekLook(days: AheadDay[]): string | null {
  const highs = days.flatMap((day) => day.high ?? []);
  const looks = days.flatMap((day) => dayLook(day) ?? []);
  if (highs.length === 0 || looks.length < days.length) return null;
  const wet = looks.filter((look) => look === "wet" || look === "snowy").length;
  const word = capital(warmthWord(highs.reduce((sum, one) => sum + one, 0) / highs.length));
  return wet * 2 >= days.length ? `${word} and wet` : wet <= 1 ? `${word} and dry` : `${word}, some rain`;
}

export function christmasWords(ahead: Ahead, now: Date): string | null {
  const { day } = londonNow(now);
  const date = day.slice(5);
  if (date < snowTalkFrom || date > snowTalkUntil) return null;
  const christmas = ahead.days.find((one) => one.date === `${day.slice(0, 4)}-${snowTalkUntil}`);
  if (christmas === undefined || (christmas.sky === "unknown" && christmas.rainChance === null)) return null;
  const snow = christmas.sky === "snow" || dayHours(ahead.hours, christmas.date).some((hour) => hour.sky === "snow");
  return snow ? "Snow\u2019s forecast for Christmas." : "No snow forecast for Christmas.";
}

export function weekWords(ahead: Ahead, now: Date): WeatherWords | null {
  const today = londonNow(now).day;
  const known = ahead.days.filter((day) => day.high !== null && dayLook(day) !== null);
  const big = known.length < 3 ? null : weekLook(known);
  if (big === null) return null;
  const pick = (score: (day: AheadDay) => number | null) => known.reduce<{ day: AheadDay; score: number } | null>((best, day) => {
    const value = score(day);
    return value !== null && (best === null || value > best.score) ? { day, score: value } : best;
  }, null)?.day;
  const wettest = pick((day) => (day.rainMm !== null && day.rainMm >= 0.2 ? day.rainMm : null)) ?? pick((day) => (day.rainChance !== null && day.rainChance >= maybeChance ? day.rainChance : null));
  const low = pick((day) => (day.low === null ? null : -Math.round(day.low)));
  const high = pick((day) => (day.high === null ? null : Math.round(day.high)));
  const wets = known.filter((day) => ["wet", "snowy"].includes(dayLook(day) ?? ""));
  const names = wets.map((day) => dayName(day.date, today));
  const snowy = wets.filter((day) => dayLook(day) === "snowy").length;
  const falls = snowy === 0 ? "Rain" : snowy === wets.length ? "Snow" : "Rain or snow";
  const wetLine = wets.length === 0 ? (known.length < ahead.days.length ? null : "No rain likely.") : wets.length === 1 ? `${names[0] === "today" ? "Today\u2019s" : `${names[0]}\u2019s`} the ${snowy === 1 ? "snowy" : "wet"} one.` : `${falls} likely on ${numberWords(wets.length)} of the ${numberWords(known.length)} days${known.length < ahead.days.length ? " I know about" : ""}.`;
  return {
    big,
    sub: sentences([christmasWords(ahead, now) ?? wetLine, staleWords(ahead)]),
    rows: keep([
      wettest === undefined ? null : ["Wettest", capital(dayName(wettest.date, today))],
      low === undefined || low.low === null ? null : ["Coldest", `${capital(dayName(low.date, today))}, ${degreesWords(low.low)}`],
      high === undefined || high.high === null ? null : ["Warmest", `${capital(dayName(high.date, today))}, ${degreesWords(high.high)}`],
    ]),
  };
}

export function sunRow(ahead: Ahead, now: Date): [string, string] | null {
  const { day, minutes } = londonNow(now);
  const today = ahead.days.find((one) => one.date === day);
  if (today === undefined) return null;
  if (today.sunrise !== null && minutes < minutesOf(today.sunrise)) return ["Sunrise", today.sunrise];
  if (today.sunset !== null && minutes < minutesOf(today.sunset)) return ["Sunset", today.sunset];
  const next = ahead.days.find((one) => one.date === dayFrom(day, 1));
  return next === undefined || next.sunrise === null ? null : ["Sunrise", next.sunrise];
}

export function hereWords(ahead: Ahead, now: Date): WeatherWords | null {
  const hour = ahead.now;
  const big = hour === null ? null : nowWords(hour);
  if (hour === null || big === null) return null;
  const take = takeWords(ahead, now);
  return {
    big,
    sub: sentences([hour.feels === null ? null : `Feels like ${degreesWords(hour.feels)}.`, take === null ? null : take.words, staleWords(ahead)]),
    rows: keep([hour.windMph === null ? null : ["Wind", `${Math.round(hour.windMph)} mph`], sunRow(ahead, now), hour.gustMph === null ? null : ["Gusts", `${Math.round(hour.gustMph)} mph`]]),
  };
}

export function darkRow(ahead: Ahead, at: Date): [string, string] | null {
  const { day, minutes } = londonNow(at);
  const today = ahead.days.find((one) => one.date === day);
  if (today === undefined || today.sunset === null || today.sunrise === null) return null;
  if (minutes < minutesOf(today.sunrise)) return ["Dark", `until ${today.sunrise}`];
  return minutes >= minutesOf(today.sunset) ? ["Dark", `since ${today.sunset}`] : ["Dark by", today.sunset];
}
