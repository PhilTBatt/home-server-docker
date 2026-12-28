import { aheadOf, dayFrom, dayHours, frostHour, heaviest, hoursBetween, isWindy, likelyChance, minutesOf, nextHours, nightHours, shownChance, staysDry, wetSpell, type Ahead, type AheadHour } from "../../forecast/ahead.js";
import { capital, isWetSky, wetName } from "../../forecast/words.js";
import { dryDaytime, hereWords, takeWords, tomorrowWords, tonightWords, weekWords, type WeatherWords } from "../../forecast/said.js";
import type { ForecastRead, Sky } from "../../forecast/types.js";
import type { Outing } from "../../outings/outings.js";
import { londonNow } from "../../trains/alerts.js";
import { bodyOf, emptyBody, failedBody, pageOf, within } from "../parts.js";
import type { LookBody, LookReader, LookTone } from "../types.js";

export type WeatherParts = { read?: () => ForecastRead; football?: (now: Date) => Promise<{ from: Date; until: Date } | null> };
export type SkyDraw = { cloud: number; wet: number; snow: boolean; frost: boolean; sun: boolean; night: boolean };
export type HourDraw = { hour: string; temp: number | null; rain: number | null };

const wetAmount: Readonly<Partial<Record<Sky, number>>> = { drizzle: 0.35, showers: 0.6, rain: 0.7, "heavy-rain": 1, thunder: 1, sleet: 0.6, hail: 0.7, snow: 0.8 };
const cloudOf = (sky: Sky) => (sky === "clear" || sky === "unknown" ? 0 : sky === "partly" ? 0.5 : 1);
const snowy = (sky: Sky) => sky === "snow" || sky === "sleet";
const whole = (value: number | null) => (value === null ? null : Math.round(value) === 0 ? 0 : Math.round(value));

export function skyNow(hour: AheadHour): SkyDraw {
  const wet = isWetSky(hour.sky) ? (wetAmount[hour.sky] ?? 0.6) : 0;
  return { cloud: cloudOf(hour.sky), wet, snow: snowy(hour.sky), frost: hour.temp !== null && Math.round(hour.temp) <= 0, sun: hour.day === true && cloudOf(hour.sky) < 1 && hour.sky !== "unknown", night: hour.day === false };
}

export function skyTonight(hours: AheadHour[]): SkyDraw {
  const spell = wetSpell(hours);
  const worst = spell?.likely === true ? heaviest(spell.hours) : null;
  const cloudy = hours.filter((hour) => cloudOf(hour.sky) === 1).length * 2 > hours.length;
  return { cloud: worst !== null || cloudy ? 1 : hours.some((hour) => cloudOf(hour.sky) > 0) ? 0.5 : 0, wet: worst === null ? 0 : (wetAmount[worst.sky] ?? 0.6), snow: worst !== null && snowy(worst.sky), frost: frostHour(hours) !== null, sun: false, night: true };
}

export function skyOnDay(ahead: Ahead, date: string): SkyDraw | null {
  const day = ahead.days.find((one) => one.date === date);
  if (day === undefined) return null;
  const wet = !dryDaytime(ahead, date) && (day.rainChance === null ? isWetSky(day.sky) : day.rainChance >= likelyChance);
  const cloud = wet ? 1 : isWetSky(day.sky) ? 1 : cloudOf(day.sky);
  return { cloud, wet: wet ? (wetAmount[day.sky] ?? 0.6) : 0, snow: wet && snowy(day.sky), frost: day.high !== null && Math.round(day.high) <= 0, sun: !wet && cloud < 1 && day.sky !== "unknown", night: false };
}

export function hoursDraw(hours: AheadHour[]): HourDraw[] {
  return hours.map((hour) => ({ hour: hour.time.slice(0, 2), temp: whole(hour.temp), rain: hour.rainChance !== null && hour.rainChance >= shownChance ? Math.round(hour.rainChance) : null }));
}

export function gameOn(outings: readonly Pick<Outing, "football" | "startMs" | "at" | "until">[], now: Date): { from: Date; until: Date } | null {
  for (const one of outings) {
    if (!one.football) continue;
    const long = one.until === null ? 60 : (minutesOf(one.until) - minutesOf(one.at) + 1440) % 1440 || 60;
    if (one.startMs + long * 60_000 > now.getTime()) return { from: new Date(one.startMs), until: new Date(one.startMs + long * 60_000) };
  }
  return null;
}

export function fineFor(ahead: Ahead, from: Date, until: Date): boolean {
  const hours = hoursBetween(ahead.hours, from, until);
  return staysDry(ahead.hours, from, until) === true && hours.every((hour) => hour.windMph !== null && !isWindy(hour) && hour.sky !== "fog" && !isWetSky(hour.sky));
}

const shortDay = (date: string) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short" }).format(new Date(`${date}T12:00:00Z`));

export function weekDraw(ahead: Ahead): Record<string, unknown> {
  const lows = ahead.days.flatMap((day) => whole(day.low) ?? []);
  const lowest = lows.length === 0 ? null : Math.min(...lows);
  return {
    days: ahead.days.slice(0, 7).map((day) => ({ name: shortDay(day.date), low: whole(day.low), high: whole(day.high), rain: day.rainChance === null ? null : Math.round(day.rainChance), wet: day.rainChance === null && isWetSky(day.sky) ? capital(wetName(day.sky)) : null })),
    on: lowest === null ? null : ahead.days.findIndex((day) => whole(day.low) === lowest),
  };
}

function notKnown(kick: string, credit: string, ahead: Ahead): LookBody {
  if (ahead.state === "waiting") return bodyOf({ state: "waiting", tone: "jarvis", kick, big: "Not yet", sub: "The hub hasn\u2019t had a forecast yet. It\u2019s asking now.", credit });
  if (ahead.state === "ok" && !ahead.stale) return { ...emptyBody({ kick, big: "Can\u2019t say yet", sub: "The forecast came with gaps in it, so I won\u2019t guess." }), credit };
  return { ...failedBody("the forecast"), kick: "No answer", sub: ahead.from === null ? "I\u2019ll keep trying." : `It last worked at ${ahead.from}. I\u2019ll keep trying.`, credit };
}

function saidBody(kick: string, words: WeatherWords | null, tone: LookTone, draw: Record<string, unknown> | null, ahead: Ahead): LookBody {
  if (words === null || draw === null) return notKnown(kick, ahead.credit, ahead);
  return bodyOf({ kick, big: words.big, sub: words.sub, rows: words.rows, tone, draw, credit: ahead.credit });
}

export function weatherLook(parts: WeatherParts): LookReader | undefined {
  const { read } = parts;
  if (read === undefined) return undefined;
  return async ({ now, guest }) => {
    const all = aheadOf(read(), now);
    const today = londonNow(now).day;
    const page = (tabs: Parameters<typeof pageOf>[0]["tabs"]) => pageOf({ id: "weather", title: "Weather", under: "At home", now, guest, tabs });
    if (all === null) return page([{ id: "weather", name: "Now", body: failedBody("the forecast") }]);
    const ahead: Ahead = { ...all, days: all.days.filter((day) => day.date >= today) };
    const game = guest || parts.football === undefined ? null : await within(parts.football(now));
    const here = hereWords(ahead, now);
    const take = takeWords(ahead, now);
    const fine = here !== null && take !== null && game !== null && game.until.getTime() > now.getTime() && fineFor(ahead, game.from, game.until);
    const nights = nightHours(ahead.hours, now).filter((hour) => Date.parse(hour.at) + 3_600_000 > now.getTime());
    const tomorrow = dayFrom(today, 1);
    const tomorrowSky = skyOnDay(ahead, tomorrow);
    return page([
      { id: "weather", name: "Now", body: saidBody("Now", here !== null && fine ? { ...here, sub: here.sub.replace(take.words, "Fine for football.") } : here, "field", ahead.now === null ? null : { ...skyNow(ahead.now), hours: hoursDraw(nextHours(ahead.hours, now, 12).slice(0, 12)) }, ahead) },
      { id: "tonight", name: "Tonight", body: saidBody("Tonight", tonightWords(ahead, now), "jarvis", nights.length === 0 ? null : { ...skyTonight(nights), hours: hoursDraw(nights) }, ahead) },
      { id: "tomorrow", name: "Tomorrow", body: saidBody("Tomorrow", tomorrowWords(ahead, now), "next", tomorrowSky === null ? null : { ...tomorrowSky, hours: hoursDraw(dayHours(ahead.hours, tomorrow, 7 * 60, 22 * 60)) }, ahead) },
      { id: "week", name: "The week", body: saidBody("The week", weekWords(ahead, now), "civic", ahead.days.length === 0 ? null : weekDraw(ahead), ahead) },
    ]);
  };
}
