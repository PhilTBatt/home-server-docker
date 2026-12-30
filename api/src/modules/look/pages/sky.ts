import type { ForecastRead } from "../../forecast/types.js";
import type { StationPass } from "../../sky/passes.js";
import { skyTonight, clockAt, hourWord, londonNoon, type SkyHour, type SkyTonight } from "../../sky/tonight.js";
import { directionOf, type SkySettings } from "../../sky/sky.js";
import { stationCredit, type SpaceStation } from "../../sky/station.js";
import { londonNow } from "../../trains/alerts.js";
import { bodyOf, emptyBody, failedBody, pageOf, within } from "../parts.js";
import type { LookBody, LookReader } from "../types.js";

export type SkyParts = { settings?: SkySettings; hours?: () => ForecastRead; station?: SpaceStation; reminders?: boolean };

export const stationWaitMs = 3_000;
const hourMs = 3_600_000;
const dayMs = 24 * hourMs;
const longDay = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "long" });
const shortDay = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "short" });
const dayAndMonth = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", day: "numeric", month: "long" });

export function hoursOf(read: ForecastRead | null): SkyHour[] | null {
  if (read === null || !read.on) return null;
  const chosen = read.sources.find((one) => one.source === read.chosen) ?? read.sources[0];
  if (chosen === undefined || chosen.state !== "ok" || chosen.stale || chosen.hours.length === 0) return null;
  return chosen.hours.map(({ at, sky }) => ({ at, sky }));
}

function days(from: number, to: number): number {
  const noon = (at: number) => londonNoon(londonNow(new Date(at)).day);
  return Math.round((noon(to) - noon(from)) / dayMs);
}

export function whenWords(at: number, now: number): string {
  const ahead = days(now, at);
  if (ahead === 0) return clockAt(at);
  if (ahead === 1) return `${clockAt(at)} tomorrow`;
  return ahead === -1 ? `${clockAt(at)} yesterday` : `${clockAt(at)} on ${shortDay.format(new Date(at))}`;
}

const reflexive: Record<string, string> = { him: "He’s", her: "She’s", them: "They’re", it: "It’s" };

export function cloudWords(sky: SkyTonight, now: number): string | null {
  const { clouds } = sky;
  if (clouds.state === "unknown") return null;
  if (clouds.state === "cloudy") return "cloudy all night";
  if (clouds.allNight) return "clear all night";
  return clouds.now || clouds.gone === null ? `clear until ${hourWord(clouds.to)}` : `clear by ${hourWord(clouds.from)}`;
}

function brightWords(mag: number): string {
  if (mag < -1.5) return "the very bright one";
  return mag < 0.6 ? "the bright, steady one" : "the steady one that isn’t twinkling";
}

export function planetWords(sky: SkyTonight): string {
  if (sky.planets === null) return "";
  const { main, others } = sky.planets;
  const at = Date.parse(sky.scene.at);
  const away = (one: { from: number; to: number }) => at < one.from || at > one.to;
  const shown = sky.scene.planets.find((one) => one.name === main.name);
  const first = shown !== undefined && !away(main) ? `${main.name} is ${brightWords(main.mag)} in the ${directionOf(shown.az)}` : at < main.from ? `${main.name} is up after ${hourWord(main.from)}` : `${main.name} is up until ${hourWord(main.to)}`;
  return ` ${[first, ...others.filter(away).map((one) => `${one.name} is ${one.words}`)].join(", ")}.`;
}

export type StationNext = { pass: StationPass | null };

function stationRow(station: StationNext | null, now: number): [string, string | null] {
  if (station === null) return ["Space station", null];
  return ["Space station", station.pass === null ? "none in the next few days" : `${whenWords(Date.parse(station.pass.starts), now)}, ${station.pass.from}`];
}

function pictureOf(sky: SkyTonight): Record<string, unknown> {
  const { station, pick } = sky;
  const pass = station === null ? {} : { pass: { path: station.pass.path, starts: clockAt(Date.parse(station.pass.starts)), ends: clockAt(Date.parse(station.pass.ends)), leads: station.leads } };
  return { kind: "sky", ...sky.scene, ...(pick === null ? {} : { main: pick.id }), ...pass };
}

export function tonightBody(sky: SkyTonight, station: StationNext | null = null): LookBody {
  const now = Date.parse(sky.now);
  const { pick, clouds, dark } = sky;
  const draw = pictureOf(sky);
  const credit = station === null ? sky.credit : `${stationCredit} · ${sky.credit}`;
  const away = sky.scene.moon?.away;
  const rest: [string, string | null][] = [stationRow(station, now), ["Clouds", cloudWords(sky, now)]];
  if (dark === null || pick === null) {
    return { ...emptyBody({ kick: "Tonight", big: dark === null ? "Too light for stars" : "Nothing easy up", sub: dark === null ? "It doesn’t get dark at all tonight." : `None of the easy ones are high enough tonight.${planetWords(sky)}`, rows: [["The moon", away ?? null], ...rest], tone: "civic", draw }), credit };
  }
  const cloudy = clouds.state === "cloudy";
  const looking = pick.direction.includes("-") ? pick.direction : `looking ${pick.direction}`;
  const when = cloudy ? "Tonight" : pick.best <= now ? "Best now" : `Tonight at ${clockAt(pick.best)}`;
  const start = dark.from > now ? `Dark from about ${clockAt(dark.from)}. ` : "";
  const barely = dark.proper ? "" : " It won’t get properly dark.";
  const sub = cloudy
    ? `Cloudy all night, so nothing to see. Here’s what’s behind it at ${clockAt(Math.max(pick.best, now))}.`
    : clouds.state === "clear" && !clouds.now && clouds.gone !== null
      ? `You’ll see ${pick.him} after ${hourWord(clouds.from)}, once ${clouds.gone}.${planetWords(sky)}${barely}`
      : `${start}${reflexive[pick.him]} ${pick.what}.${planetWords(sky)}${barely}`;
  return bodyOf({ kick: `${when}, ${looking}`, big: pick.name, sub, tone: "civic", rows: [["The moon", away ?? pick.moon.words], ...rest], credit, draw });
}

export function moonBody(sky: SkyTonight): LookBody {
  const now = Date.parse(sky.now);
  const { moon, noon } = sky;
  const percent = Math.round(moon.lit * 100);
  const nightDay = (night: number) => (night === 0 ? "tonight" : night === 1 && days(noon, now) === 0 ? "tomorrow night" : night < 7 ? `on ${longDay.format(new Date(noon + night * dayMs))} night` : `on ${dayAndMonth.format(new Date(noon + night * dayMs))}`);
  const closest = moon.full?.closest === true ? ", and the closest of the year" : "";
  const full = moon.full === null ? "" : `Full ${nightDay(moon.full.night)}${closest}.`;
  const sub = moon.full?.night === 0 ? full : `${moon.angle < 180 ? "Getting bigger" : "Getting smaller"}. ${full}`.trim();
  const time = (at: string | null) => (at === null ? null : whenWords(Date.parse(at), now));
  const rows: [string, string | null][] = moon.up ? [["Up since", time(moon.since)], ["Sets", time(moon.sets)], ["Highest", time(moon.highest)]] : [["Rises", time(moon.rises)], ["Highest", time(moon.highest)], ["Sets", time(moon.sets)]];
  const nights = moon.nights.map((one, i) => ({ day: i === 0 ? "Tonight" : shortDay.format(new Date(one.at)), lit: one.lit, growing: one.growing, full: one.full }));
  const { lit, tilt, face, middleLat, middleLon } = moon;
  return bodyOf({ kick: "Tonight’s moon", big: percent < 1 ? "New moon" : `${percent}% lit`, sub: percent < 1 ? `Nothing to see of it tonight. ${full}`.trim() : sub, tone: "soft", rows, credit: sky.credit, draw: { kind: "moon", lit, tilt, face, middleLat, middleLon, nights } });
}

const minuteWords = ["", "One minute", "Two minutes", "Three minutes", "Four minutes", "Five minutes", "Six minutes", "Seven minutes"];

export function clearAt(hours: readonly SkyHour[] | null, at: number): string {
  const hour = hours?.find((one) => at >= Date.parse(one.at) && at < Date.parse(one.at) + hourMs)?.sky;
  if (hour === undefined || hour === "unknown") return "";
  if (hour === "clear") return " It’ll be clear.";
  return hour === "partly" ? " Some cloud about." : " It’ll probably be cloudy.";
}

export function passKick(pass: StationPass, now: number): string {
  const starts = Date.parse(pass.starts);
  if (starts <= now) return `Now, until ${clockAt(Date.parse(pass.ends))}`;
  const ahead = days(now, starts);
  const { minutes } = londonNow(new Date(starts));
  const day = ahead === 0 ? (minutes >= 17 * 60 ? "Tonight" : minutes < 12 * 60 ? "This morning" : "Today") : ahead === 1 ? "Tomorrow" : longDay.format(new Date(starts));
  return `${day}, ${clockAt(starts)}`;
}

export function passBody(sky: SkyTonight, pass: StationPass, hours: readonly SkyHour[] | null, reminders = false): LookBody {
  const now = Date.parse(sky.now);
  const starts = Date.parse(pass.starts);
  const up = starts <= now;
  const across = pass.from === pass.to ? `in the ${pass.from}` : `${pass.from} to ${pass.to}`;
  const remind = starts - 2 * 60_000;
  return bodyOf({
    kick: passKick(pass, now),
    big: up ? "Look up now" : `Look up at\u00a0${clockAt(starts)}`,
    sub: `The space station’s ${up ? "going" : "coming"} over. ${minuteWords[pass.minutes] ?? `${pass.minutes} minutes`}, ${across}.${clearAt(hours, starts)}`,
    tone: "jarvis",
    rows: [["Bright", pass.bright], ["Highest", `${pass.highest}°, ${directionOf(pass.facing)}`], ["Remind you", !reminders || up || remind <= now ? null : `${clockAt(remind)}? Just ask`]],
    credit: `${stationCredit} · ${sky.credit}`,
    draw: pictureOf(sky),
  });
}

export function skyLook(parts: SkyParts): LookReader | undefined {
  const { settings } = parts;
  if (settings === undefined) return undefined;
  let kept: { key: string; sky: SkyTonight } | null = null;
  const tonight = (now: Date, hours: readonly SkyHour[] | null, pass: StationPass | null): SkyTonight => {
    const key = `${Math.floor(now.getTime() / 60_000)} ${hours === null ? "" : hours.map((one) => one.at + one.sky).join()} ${pass?.starts ?? ""}`;
    if (kept?.key !== key) kept = { key, sky: skyTonight(settings, now, hours, pass) };
    return kept.sky;
  };
  return async (ask) => {
    let read: ForecastRead | null = null;
    try {
      read = parts.hours?.() ?? null;
    } catch {
      read = null;
    }
    const hours = hoursOf(read);
    const station = await within(parts.station?.ready(ask.now.getTime()), stationWaitMs);
    const safely = <T>(work: () => T): T | null => {
      try {
        return work();
      } catch {
        return null;
      }
    };
    const sky = safely(() => tonight(ask.now, hours, station?.pass ?? null));
    const body = (make: (sky: SkyTonight) => LookBody) => (sky === null ? null : safely(() => make(sky))) ?? failedBody("the sky");
    return pageOf({
      id: "sky",
      title: "Night sky",
      under: "Over your house",
      now: ask.now,
      guest: ask.guest,
      tabs: [
        { id: "sky", name: "Tonight", body: body((all) => (all.station?.leads === true ? passBody(all, all.station.pass, hours, parts.reminders) : tonightBody(all, station))) },
        { id: "moon", name: "The moon", body: body(moonBody) },
      ],
    });
  };
}
