import { Body, Constellation, Equator, Horizon, HorizonFromVector, Illumination, MakeTime, RotateVector, Rotation_EQJ_HOR, Spherical, VectorFromSphere } from "astronomy-engine";
import type { ForecastHour, Sky as Weather } from "../forecast/types.js";
import { clockText, londonNow } from "../trains/alerts.js";
import { moonFace, moonNow, observerOf, type MoonFace, type MoonNow } from "./moon.js";
import { easyOnes, figures, namedStars, type Easy, type SkyPlace } from "./names.js";
import { directionOf, planetNames, skyCredit, skyPage, type Direction, type PlanetName, type SkyPage, type SkySettings } from "./sky.js";

export type SkyHour = Pick<ForecastHour, "at" | "sky">;
export type Spot = { az: number; alt: number };
export type SceneFigure = { id: string; name: string; known: boolean; lines: [number, number, number, number][]; middle: Spot };
export type ScenePlanet = Spot & { name: PlanetName; mag: number };
export type SkyScene = { at: string; clock: string; facing: number; stars: SkyPage["stars"]; figures: SceneFigure[]; names: (Spot & { name: string })[]; planets: ScenePlanet[]; moon: (Spot & MoonFace) | null };
export type Clouds = { state: "unknown" } | { state: "cloudy" } | { state: "clear"; from: number; to: number; now: boolean; allNight: boolean; gone: string | null };
export type Darkness = { from: number; to: number; proper: boolean };
export type SkyPick = { id: string; name: string; what: string; him: Easy["him"]; best: number; from: number; alt: number; az: number; direction: Direction; moon: { up: boolean; words: string } };
export type PlanetTonight = { name: PlanetName; mag: number; from: number; to: number; best: number; az: number; alt: number; direction: Direction; outBy: boolean };
export type PlanetsTonight = { main: PlanetTonight; where: string; others: { name: PlanetName; words: string }[]; scene: SkyScene };
export type SkyTonight = { now: string; darkNow: boolean; noon: number; dark: Darkness | null; clouds: Clouds; pick: SkyPick | null; scene: SkyScene; planets: PlanetsTonight | null; moon: MoonNow; credit: string };

export const stepMs = 15 * 60_000;
export const properDark = -12;
export const darkEnough = -6;
export const fewestProper = 8;
export const lowestPick = 20;
export const highestPick = 78;
export const planetLowest = 8;
export const nakedEye = 5.5;
export const nextToDegrees = 8;
export const lateAfterMinutes = 13.5 * 60;
const hourMs = 3_600_000;
const dayMs = 24 * hourMs;
const radians = Math.PI / 180;

export function clockAt(at: number): string {
  return clockText(londonNow(new Date(at)).minutes);
}

const numbers = ["twelve", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven"];

export function hourWord(at: number): string {
  const minutes = londonNow(new Date(at)).minutes;
  const hour = Math.round(minutes / 60) % 24;
  if (hour === 0) return "midnight";
  return hour === 12 ? "noon" : numbers[hour % 12];
}

export function halfHourWord(at: number): string {
  const half = Math.round(londonNow(new Date(at)).minutes / 30) % 48;
  if (half === 0) return "midnight";
  if (half === 24) return "noon";
  return half % 2 === 0 ? numbers[(half / 2) % 12] : `half ${numbers[((half - 1) / 2) % 12]}`;
}

export function londonNoon(day: string): number {
  const guess = Date.parse(`${day}T12:00:00Z`);
  return guess - (londonNow(new Date(guess)).minutes - 720) * 60_000;
}

export function nightOf(now: Date, sunAlt: (at: number) => number): { noon: number; dark: Darkness | null } {
  const at = now.getTime();
  const today = londonNoon(londonNow(now).day);
  if (at < today) {
    const noon = londonNoon(londonNow(new Date(today - dayMs)).day);
    const dark = darknessOf(noon, sunAlt);
    if (dark !== null && at <= dark.to) return { noon, dark };
  }
  return { noon: today, dark: darknessOf(today, sunAlt) };
}

type Eye = { sunAlt(at: number): number; place(ra: number, dec: number, at: number): Spot; body(body: Body, at: number): Spot };

export function skyEye(settings: SkySettings): Eye {
  const observer = observerOf(settings);
  const turns = new Map<number, ReturnType<typeof Rotation_EQJ_HOR>>();
  const body = (one: Body, at: number) => {
    const date = new Date(at);
    const place = Equator(one, date, observer, true, true);
    const seen = Horizon(date, observer, place.ra, place.dec, "normal");
    return { az: seen.azimuth, alt: seen.altitude };
  };
  return {
    body,
    sunAlt: (at) => body(Body.Sun, at).alt,
    place: (ra, dec, at) => {
      const time = MakeTime(new Date(at));
      const turn = turns.get(at) ?? Rotation_EQJ_HOR(time, observer);
      turns.set(at, turn);
      const seen = HorizonFromVector(RotateVector(turn, VectorFromSphere(new Spherical(dec, ra, 1), time)), "normal");
      return { az: seen.lon, alt: seen.lat };
    },
  };
}

export function darknessOf(noon: number, sunAlt: (at: number) => number): Darkness | null {
  const steps = Array.from({ length: dayMs / stepMs }, (_, i) => noon + i * stepMs).map((at) => ({ at, alt: sunAlt(at) }));
  const under = (most: number) => steps.filter((one) => one.alt < most);
  const proper = under(properDark);
  const shown = proper.length >= fewestProper ? proper : under(darkEnough);
  if (shown.length === 0) return null;
  return { from: shown[0].at, to: shown[shown.length - 1].at, proper: proper.length >= fewestProper };
}

const clearSkies: readonly Weather[] = ["clear", "partly"];
const wentBy: Partial<Record<Weather, string>> = { cloudy: "the cloud’s gone", fog: "the fog’s lifted", snow: "the snow’s gone", sleet: "the sleet’s gone", hail: "the hail’s gone", thunder: "the storm’s gone" };

export function cloudsOf(hours: readonly SkyHour[] | null, dark: Darkness | null, now: number): Clouds {
  if (hours === null || dark === null) return { state: "unknown" };
  const first = Math.max(dark.from, now);
  const last = dark.to + stepMs;
  const inDark = hours.map((one) => ({ at: Date.parse(one.at), sky: one.sky })).filter((one) => one.at + hourMs > first && one.at < last).sort((a, b) => a.at - b.at);
  const known = inDark.filter((one) => one.sky !== "unknown");
  if (known.length === 0 || known.length * hourMs < (last - first) * 0.6) return { state: "unknown" };
  const least = last - first < 2 * hourMs ? 1 : 2;
  for (let i = 0; i < inDark.length; i++) {
    let end = i;
    while (end < inDark.length && clearSkies.includes(inDark[end].sky) && (end === i || inDark[end].at - inDark[end - 1].at === hourMs)) end++;
    if (end - i < least) continue;
    const before = i === 0 ? null : inDark[i - 1].sky;
    const from = Math.max(first, inDark[i].at);
    const to = Math.min(last, inDark[end - 1].at + hourMs);
    return { state: "clear", from, to, now: first === now && from === now, allNight: i === 0 && end === inDark.length, gone: before === null ? null : (wentBy[before] ?? "the rain’s gone") };
  }
  return { state: "cloudy" };
}

function turned(from: number, to: number): number {
  return ((to - from + 540) % 360) - 180;
}

export function sideWords(from: Spot, to: Spot): string {
  const across = turned(from.az, to.az) * Math.cos(((from.alt + to.alt) / 2) * radians);
  const up = to.alt - from.alt;
  const side = Math.abs(across) < nextToDegrees ? "" : across > 0 ? "right" : "left";
  const height = Math.abs(up) < nextToDegrees ? "" : up > 0 ? "above" : "below";
  if (height !== "" && side !== "") return `${height} ${side}`;
  if (side !== "") return `to the ${side}`;
  return height === "" ? "right beside it" : `just ${height}`;
}

export function spotsApart(a: Spot, b: Spot): number {
  const cos = Math.sin(a.alt * radians) * Math.sin(b.alt * radians) + Math.cos(a.alt * radians) * Math.cos(b.alt * radians) * Math.cos((a.az - b.az) * radians);
  return Math.acos(Math.max(-1, Math.min(1, cos))) / radians;
}

function whole(spot: Spot): Spot {
  return { az: ((Math.round(spot.az) % 360) + 360) % 360, alt: Math.round(spot.alt) || 0 };
}

export function sceneOf(settings: SkySettings, eye: Eye, at: number, facing: number): SkyScene {
  const date = new Date(at);
  const page = skyPage(settings, date);
  const ahead = (az: number) => Math.abs(turned(facing, az)) <= 110;
  const near = ([ra, dec]: SkyPlace) => eye.place(ra, dec, at);
  const tenth = (value: number) => Math.round(value * 10) / 10 || 0;
  const shown = figures().flatMap((one): SceneFigure[] => {
    const middle = near(one.middle);
    if (middle.alt < -10 || !ahead(middle.az)) return [];
    const lines = one.lines.flatMap((line) => {
      const spots = line.map(near);
      return spots.slice(1).flatMap((to, i): [number, number, number, number][] => (spots[i].alt > 0 && to.alt > 0 ? [[tenth(spots[i].az), tenth(spots[i].alt), tenth(to.az), tenth(to.alt)]] : []));
    });
    if (lines.length === 0) return [];
    const entire = lines.length === one.lines.reduce((sum, line) => sum + line.length - 1, 0);
    return [{ id: one.id, name: one.name, known: entire && easyOnes.some((easy) => easy.id === one.id), lines, middle: { az: tenth(middle.az), alt: tenth(middle.alt) } }];
  });
  return {
    at: date.toISOString(),
    clock: clockAt(at),
    facing: whole({ az: facing, alt: 0 }).az,
    stars: page.stars.filter(([az]) => ahead(az)),
    figures: shown,
    names: namedStars().map(({ name, at: star }) => ({ name, ...near(star) })).filter((one) => one.alt > 3 && ahead(one.az)).map((one) => ({ name: one.name, az: tenth(one.az), alt: tenth(one.alt) })),
    planets: page.planets.filter((one) => one.up && one.mag < nakedEye && ahead(one.az)).map(({ name, az, alt, mag }) => ({ name, az, alt, mag })),
    moon: page.moon.up ? { az: page.moon.az, alt: page.moon.alt, ...moonFace(settings, date) } : null,
  };
}

function steps(from: number, to: number): number[] {
  const list = [from];
  for (let at = (Math.floor(from / stepMs) + 1) * stepMs; at <= to; at += stepMs) list.push(at);
  return list;
}

export function pickOf(settings: SkySettings, eye: Eye, noon: number, dark: Darkness, clouds: Clouds, now: number): SkyPick | null {
  const spots = new Map(figures().map((one) => [one.id, one.middle]));
  const topOf = (dec: number) => 90 - Math.abs(settings.latitude - dec);
  const bestIn = (id: string, times: readonly number[]) => {
    const [ra, dec] = spots.get(id) as SkyPlace;
    return times.map((at) => ({ at, ...eye.place(ra, dec, at) })).reduce((top, one) => (one.alt > top.alt ? one : top));
  };
  const choose = (times: readonly number[]) =>
    easyOnes
      .filter((one) => spots.has(one.id))
      .map((one) => {
        const best = bestIn(one.id, times);
        const top = topOf((spots.get(one.id) as SkyPlace)[1]);
        const late = best.at - noon > lateAfterMinutes * 60_000 ? 0.8 : 1;
        return { one, best, score: best.alt < lowestPick || top < lowestPick + 5 ? 0 : (Math.min(1, best.alt / top) * one.weight * late * (best.alt > highestPick ? 0.85 : 1)) };
      })
      .reduce((top, next) => (next.score > top.score ? next : top));
  const left = steps(Math.max(dark.from, Math.min(now, dark.to)), dark.to);
  const clear = clouds.state === "clear" ? left.filter((at) => at >= clouds.from && at <= clouds.to) : [];
  const times = clear.length > 0 ? clear : left;
  const night = choose(steps(dark.from, dark.to));
  const still = night.score > 0 && bestIn(night.one.id, times).alt >= lowestPick ? night : choose(times);
  if (still.score === 0) return null;
  const { one } = still;
  const best = bestIn(one.id, times);
  const [ra, dec] = spots.get(one.id) as SkyPlace;
  const from = times.find((at) => eye.place(ra, dec, at).alt >= lowestPick) ?? best.at;
  const moon = eye.body(Body.Moon, best.at);
  const lit = Math.round(Illumination(Body.Moon, new Date(best.at)).phase_fraction * 100);
  const where = moon.alt <= 0 ? "not up then" : Math.abs(turned(best.az, moon.az)) <= 75 ? `${sideWords(best, moon)}, ${lit}%` : `in the ${directionOf(moon.az)}, ${lit}%`;
  return { id: one.id, name: one.name, what: one.what, him: one.him, best: best.at, from, ...whole(best), direction: directionOf(best.az), moon: { up: moon.alt > 0, words: where } };
}

export function planetsOf(settings: SkySettings, eye: Eye, noon: number, dark: Darkness, clouds: Clouds, now: number): PlanetsTonight | null {
  const from = Math.max(now, dark.from, clouds.state === "clear" ? clouds.from : 0);
  const times = steps(Math.min(from, dark.to), dark.to);
  const until = clouds.state === "clear" ? clouds.to : dark.to;
  const all = planetNames.flatMap((name): PlanetTonight[] => {
    const up = times.map((at) => ({ at, ...eye.body(Body[name], at) })).filter((one) => one.alt >= planetLowest);
    if (up.length === 0) return [];
    const mag = Math.round(Illumination(Body[name], new Date(up[0].at)).mag * 10) / 10;
    if (mag >= nakedEye) return [];
    const clear = up.filter((one) => one.at <= until);
    const best = (clear.length > 0 ? clear : up).reduce((top, one) => (one.alt > top.alt ? one : top));
    return [{ name, mag, from: up[0].at, to: up[up.length - 1].at, best: best.at, ...whole(best), direction: directionOf(best.az), outBy: up[0].at === times[0] }];
  });
  const bright = [...all].sort((a, b) => a.mag - b.mag);
  const seen = bright.filter((one) => one.from <= until);
  const worth = seen.length > 0 ? seen : bright;
  const main = worth.find((one) => one.from - noon <= lateAfterMinutes * 60_000) ?? worth[0];
  if (main === undefined) return null;
  const at = main.best;
  const spot = eye.body(Body[main.name], at);
  const inside = (() => {
    const place = Equator(Body[main.name], new Date(at), observerOf(settings), false, true);
    return Constellation(place.ra, place.dec).name;
  })();
  const easy = easyOnes.find((one) => one.id === inside);
  const beside = figures()
    .filter((one) => easyOnes.some((known) => known.id === one.id))
    .map((one) => ({ name: one.name, spot: eye.place(one.middle[0], one.middle[1], at) }))
    .filter((one) => one.spot.alt > 10 && Math.abs(turned(spot.az, one.spot.az)) < 60 && spotsApart(spot, one.spot) < 50)
    .sort((a, b) => spotsApart(spot, a.spot) - spotsApart(spot, b.spot))[0];
  const where = easy !== undefined ? `in ${easy.name}` : beside !== undefined && Math.abs(turned(spot.az, beside.spot.az)) >= nextToDegrees ? `${turned(beside.spot.az, spot.az) > 0 ? "right" : "left"} of ${beside.name}` : `in the ${main.direction}`;
  const others = bright
    .filter((one) => one !== main)
    .map((one) => {
      const theirs = eye.body(Body[one.name], at);
      if (theirs.alt >= planetLowest && spotsApart(spot, theirs) < nextToDegrees) return { name: one.name, words: "next to it" };
      if (!one.outBy) return { name: one.name, words: `up after ${hourWord(one.from)}` };
      if (one.to < dark.to - hourMs) return { name: one.name, words: `gone by ${hourWord(one.to + hourMs / 2)}` };
      return { name: one.name, words: `in the ${one.direction}` };
    });
  return { main, where, others, scene: sceneOf(settings, eye, at, spot.az) };
}

export function skyTonight(settings: SkySettings, now: Date, hours: readonly SkyHour[] | null): SkyTonight {
  const eye = skyEye(settings);
  const at = now.getTime();
  const { noon, dark } = nightOf(now, eye.sunAlt);
  const clouds = cloudsOf(hours, dark, at);
  const pick = dark === null ? null : pickOf(settings, eye, noon, dark, clouds, at);
  return {
    now: now.toISOString(),
    darkNow: dark !== null && at >= dark.from,
    noon,
    dark,
    clouds,
    pick,
    scene: sceneOf(settings, eye, pick?.best ?? at, pick?.az ?? 180),
    planets: dark === null ? null : planetsOf(settings, eye, noon, dark, clouds, at),
    moon: moonNow(settings, now, noon),
    credit: skyCredit,
  };
}
