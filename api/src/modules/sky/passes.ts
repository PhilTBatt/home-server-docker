import { Body, Equator, GeoVector, HorizonFromVector, Horizon, KM_PER_AU, MakeTime, Observer, ObserverVector, RotateVector, Rotation_EQJ_HOR, Vector } from "astronomy-engine";
import { directionOf, type Direction, type SkySettings } from "./sky.js";
import { placeAt, type StationPath } from "./station-file.js";

export type Brightness = "very" | "bright enough" | "low and faint";
export type StationPass = { starts: string; ends: string; minutes: number; from: Direction; to: Direction; highest: number; facing: number; bright: Brightness; path: [number, number][] };

export const passLowest = 10;
export const passSun = -6;
export const passDaysAhead = 5;
export const shortestPassMs = 60_000;
const earthKm = 6_378;
const coarseMs = 30_000;
const fineMs = 5_000;
const sunKeptMs = 60_000;

export function brightness(highest: number): Brightness {
  if (highest > 40) return "very";
  return highest < 20 ? "low and faint" : "bright enough";
}

export function sunlit(place: readonly number[], sun: readonly number[]): boolean {
  const far = Math.hypot(sun[0], sun[1], sun[2]);
  const along = (place[0] * sun[0] + place[1] * sun[1] + place[2] * sun[2]) / far;
  if (along >= 0) return true;
  return Math.hypot(...[0, 1, 2].map((n) => place[n] - (along * sun[n]) / far)) > earthKm;
}

export type StationEye = { sunAlt(at: number): number; look(place: readonly number[], at: number): { az: number; alt: number }; near(place: readonly number[], at: number): number; lit(place: readonly number[], at: number): boolean };

export function stationEye(settings: SkySettings): StationEye {
  const observer = new Observer(Math.round(settings.latitude * 100) / 100, Math.round(settings.longitude * 100) / 100, 0);
  let sun: { step: number; alt: number; place: number[] } | null = null;
  const sunOf = (at: number) => {
    const step = Math.floor(at / sunKeptMs);
    if (sun === null || sun.step !== step) {
      const time = MakeTime(new Date(step * sunKeptMs));
      const seen = Equator(Body.Sun, time, observer, true, true);
      const place = GeoVector(Body.Sun, time, true);
      sun = { step, alt: Horizon(time, observer, seen.ra, seen.dec).altitude, place: [place.x, place.y, place.z] };
    }
    return sun;
  };
  const here = (at: number) => {
    const own = ObserverVector(new Date(at), observer, false);
    return [own.x * KM_PER_AU, own.y * KM_PER_AU, own.z * KM_PER_AU];
  };
  return {
    sunAlt: (at) => sunOf(at).alt,
    lit: (place, at) => sunlit(place, sunOf(at).place),
    near: (place, at) => {
      const own = here(at);
      const away = [0, 1, 2].map((n) => place[n] - own[n]);
      const up = away[0] * own[0] + away[1] * own[1] + away[2] * own[2];
      return (Math.asin(Math.min(1, up / (Math.hypot(away[0], away[1], away[2]) * Math.hypot(own[0], own[1], own[2])))) * 180) / Math.PI;
    },
    look: (place, at) => {
      const own = here(at);
      const time = MakeTime(new Date(at));
      const seen = HorizonFromVector(RotateVector(Rotation_EQJ_HOR(time, observer), new Vector(place[0] - own[0], place[1] - own[1], place[2] - own[2], time)), "");
      return { az: seen.lon, alt: seen.lat };
    },
  };
}

type Seen = { at: number; az: number; alt: number };

function wholeAz(value: number): number {
  return ((Math.round(value) % 360) + 360) % 360;
}

function minuteOf(at: number): string {
  return new Date(Math.round(at / 60_000) * 60_000).toISOString();
}

export function passOf(seen: readonly Seen[]): StationPass | null {
  if (seen.length < 2) return null;
  const [first, last] = [seen[0], seen[seen.length - 1]];
  if (last.at - first.at < shortestPassMs) return null;
  const top = seen.reduce((best, one) => (one.alt > best.alt ? one : best), first);
  const every = Math.max(1, Math.floor((seen.length - 1) / 40));
  const path = seen.filter((_, i) => i % every === 0 || i === seen.length - 1).map((one): [number, number] => [wholeAz(one.az), Math.round(one.alt)]);
  const highest = Math.round(top.alt);
  return { starts: minuteOf(first.at), ends: minuteOf(last.at), minutes: Math.max(1, Math.round((last.at - first.at) / 60_000)), from: directionOf(first.az), to: directionOf(last.az), highest, facing: wholeAz(top.az), bright: brightness(highest), path };
}

export function nextPass(path: StationPath, eye: StationEye, now: number): StationPass | null {
  const end = Math.min(path.points[path.points.length - 1].at, now + passDaysAhead * 86_400_000);
  const from = now - 10 * 60_000;
  const visible = (at: number): Seen | null => {
    if (eye.sunAlt(at) >= passSun) return null;
    const place = placeAt(path, at);
    if (place === null || !eye.lit(place, at)) return null;
    const seen = eye.look(place, at);
    return seen.alt >= passLowest ? { at, ...seen } : null;
  };
  for (let at = from; at <= end; at += coarseMs) {
    if (eye.sunAlt(at) >= passSun) continue;
    const place = placeAt(path, at);
    if (place === null || eye.near(place, at) < passLowest - 2) continue;
    const seen: Seen[] = [];
    let fine = at - coarseMs;
    let missed = 0;
    for (; missed < coarseMs * 2; fine += fineMs) {
      const one = visible(fine);
      if (one !== null) seen.push(one);
      else if (seen.length > 0) break;
      else missed += fineMs;
    }
    const pass = passOf(seen);
    if (pass !== null && seen[seen.length - 1].at > now) return pass;
    at = Math.max(at, fine);
  }
  return null;
}
