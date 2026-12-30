import { Body, HorizonFromVector, Illumination, MakeTime, MoonPhase, Observer, RotateVector, Rotation_EQJ_HOR, SearchRiseSet, Spherical, VectorFromSphere, Equator, Horizon } from "astronomy-engine";
import starList from "./stars.json" with { type: "json" };
import lineList from "./lines.json" with { type: "json" };

export type SkySettings = { latitude: number; longitude: number };
export type Dark = "night" | "twilight" | "day";
export const planetNames = ["Mercury", "Venus", "Mars", "Jupiter", "Saturn"] as const;
export type PlanetName = (typeof planetNames)[number];
export const moonPhases = ["new", "waxing crescent", "first quarter", "waxing gibbous", "full", "waning gibbous", "last quarter", "waning crescent"] as const;
export type MoonPhaseName = (typeof moonPhases)[number];
export const directions = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"] as const;
export type Direction = (typeof directions)[number];
export const faintest = 4.5;
export const mostStars = 1000;
export const mostSegments = 1000;
export const skyKeptMs = 60_000;
export const skyCredit = "Stars: Yale Bright Star Catalogue \u00b7 lines: d3-celestial \u00b7 worked out on the hub";

export type SkyMoon = { az: number; alt: number; lit: number; phase: MoonPhaseName; direction: Direction; up: boolean; rises: string | null; sets: string | null };
export type SkyPlanet = { name: PlanetName; az: number; alt: number; mag: number; direction: Direction; up: boolean };
export type SkySummary = { at: string; dark: Dark; sunAlt: number; starsUp: number; moon: SkyMoon; planets: SkyPlanet[] };
export type SkyPage = SkySummary & { kind: "sky"; stars: [number, number, number, number][]; lines: [number, number, number, number][]; credit: string };

type Star = readonly [number, number, number, number];
const stars = starList as unknown as Star[];
const lines = lineList as unknown as [number, number][][];

function tenth(value: number): number {
  const rounded = Math.round(value * 10) / 10;
  return rounded === 0 ? 0 : rounded;
}

export function azimuth(value: number): number {
  const rounded = tenth(((value % 360) + 360) % 360);
  return rounded >= 360 ? 0 : rounded;
}

export function directionOf(az: number): Direction {
  return directions[Math.round((((az % 360) + 360) % 360) / 45) % 8];
}

export function phaseOf(angle: number): MoonPhaseName {
  const a = ((angle % 360) + 360) % 360;
  if (a < 10 || a >= 350) return "new";
  if (a < 80) return "waxing crescent";
  if (a < 100) return "first quarter";
  if (a < 170) return "waxing gibbous";
  if (a < 190) return "full";
  if (a < 260) return "waning gibbous";
  if (a < 280) return "last quarter";
  return "waning crescent";
}

export function darkOf(sunAlt: number): Dark {
  if (sunAlt < -12) return "night";
  if (sunAlt < -0.833) return "twilight";
  return "day";
}

export function tintOf(hundreds: number): number {
  if (hundreds <= 0) return 3;
  if (hundreds < 37) return 0;
  if (hundreds < 52) return 1;
  if (hundreds < 60) return 2;
  if (hundreds < 75) return 3;
  return 4;
}

function nextTime(found: { date: Date } | null): string | null {
  return found === null ? null : found.date.toISOString();
}

function bodyAt(body: Body, at: Date, observer: Observer): { az: number; alt: number } {
  const place = Equator(body, at, observer, true, true);
  const sky = Horizon(at, observer, place.ra, place.dec, "normal");
  return { az: azimuth(sky.azimuth), alt: tenth(sky.altitude) };
}

export function skyPage(settings: SkySettings, at: Date = new Date()): SkyPage {
  const time = MakeTime(at);
  const observer = new Observer(Math.round(settings.latitude * 100) / 100, Math.round(settings.longitude * 100) / 100, 0);
  const turn = Rotation_EQJ_HOR(time, observer);
  const place = (ra: number, dec: number) => {
    const seen = HorizonFromVector(RotateVector(turn, VectorFromSphere(new Spherical(dec, ra, 1), time)), "normal");
    return { az: azimuth(seen.lon), alt: tenth(seen.lat) };
  };
  const shown: [number, number, number, number][] = [];
  for (const [ra, dec, mag, hundreds] of stars) {
    if (mag > faintest) continue;
    const seen = place(ra, dec);
    if (seen.alt > 0 && shown.length < mostStars) shown.push([seen.az, seen.alt, tenth(mag), tintOf(hundreds)]);
  }
  const segments: [number, number, number, number][] = [];
  for (const line of lines) {
    const points = line.map(([ra, dec]) => place(ra, dec));
    for (let i = 1; i < points.length && segments.length < mostSegments; i++) {
      const from = points[i - 1];
      const to = points[i];
      if (from.alt > 0 && to.alt > 0) segments.push([from.az, from.alt, to.az, to.alt]);
    }
  }
  const sun = bodyAt(Body.Sun, at, observer);
  const moonAt = bodyAt(Body.Moon, at, observer);
  const angle = MoonPhase(time);
  const moon: SkyMoon = {
    ...moonAt,
    lit: Math.round(Illumination(Body.Moon, time).phase_fraction * 100) / 100,
    phase: phaseOf(angle),
    direction: directionOf(moonAt.az),
    up: moonAt.alt > 0,
    rises: nextTime(SearchRiseSet(Body.Moon, observer, 1, time, 1)),
    sets: nextTime(SearchRiseSet(Body.Moon, observer, -1, time, 1)),
  };
  const planets: SkyPlanet[] = planetNames.map((name) => {
    const seen = bodyAt(Body[name], at, observer);
    return { name, ...seen, mag: tenth(Illumination(Body[name], time).mag), direction: directionOf(seen.az), up: seen.alt > 0 };
  });
  return { kind: "sky", at: at.toISOString(), dark: darkOf(sun.alt), sunAlt: sun.alt, starsUp: shown.length, moon, planets, stars: shown, lines: segments, credit: skyCredit };
}

function whole(value: number): number {
  const rounded = Math.round(value);
  return rounded === 0 ? 0 : rounded;
}

function wholeAz(value: number): number {
  const rounded = whole(value);
  return rounded >= 360 ? 0 : rounded;
}

export function skySummary(page: SkyPage): SkySummary {
  const moon = { ...page.moon, az: wholeAz(page.moon.az), alt: whole(page.moon.alt) };
  const planets = page.planets.map((planet) => ({ ...planet, az: wholeAz(planet.az), alt: whole(planet.alt) }));
  return { at: page.at, dark: page.dark, sunAlt: whole(page.sunAlt), starsUp: page.starsUp, moon, planets };
}

export type Sky = { page(): SkyPage; summary(): SkySummary };

export function createSky(settings: SkySettings, now: () => number = () => Date.now()): Sky {
  let kept: { at: number; page: SkyPage } | null = null;
  const page = () => {
    const at = now();
    if (kept === null || at - kept.at >= skyKeptMs || at < kept.at) kept = { at, page: skyPage(settings, new Date(at)) };
    return kept.page;
  };
  return { page, summary: () => skySummary(page()) };
}
