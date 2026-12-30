import { Body, Equator, HorizonFromVector, Horizon, Illumination, Libration, MakeTime, MoonPhase, Observer, RotateVector, Rotation_EQJ_HOR, RotationAxis, SearchHourAngle, SearchMoonPhase, SearchRiseSet, Vector } from "astronomy-engine";
import { directionOf, phaseOf, type Direction, type MoonPhaseName, type SkySettings } from "./sky.js";

export type MoonFace = { lit: number; angle: number; phase: MoonPhaseName; tilt: number; face: number; middleLat: number; middleLon: number };
export type MoonNight = { at: string; lit: number; growing: boolean; full: boolean };
export type MoonNow = MoonFace & {
  at: string;
  az: number;
  alt: number;
  up: boolean;
  direction: Direction;
  since: string | null;
  rises: string | null;
  highest: string | null;
  sets: string | null;
  full: { at: string; night: number; closest: boolean } | null;
  nights: MoonNight[];
};

const hourMs = 3_600_000;
const dayMs = 24 * hourMs;
const radians = Math.PI / 180;

export function observerOf(settings: SkySettings): Observer {
  return new Observer(Math.round(settings.latitude * 100) / 100, Math.round(settings.longitude * 100) / 100, 0);
}

export function screenAngle(from: { az: number; alt: number }, to: { az: number; alt: number }): number {
  const across = (to.az - from.az) * radians;
  const [here, there] = [from.alt * radians, to.alt * radians];
  const angle = Math.atan2(Math.sin(across) * Math.cos(there), Math.cos(here) * Math.sin(there) - Math.sin(here) * Math.cos(there) * Math.cos(across)) / radians;
  return (Math.round(angle) + 360) % 360;
}

function seen(body: Body, at: Date, observer: Observer): { az: number; alt: number } {
  const place = Equator(body, at, observer, true, true);
  const sky = Horizon(at, observer, place.ra, place.dec, "normal");
  return { az: sky.azimuth, alt: sky.altitude };
}

export function moonFace(settings: SkySettings, at: Date): MoonFace {
  const observer = observerOf(settings);
  const time = MakeTime(at);
  const place = Equator(Body.Moon, at, observer, false, true).vec;
  const north = RotationAxis(Body.Moon, at).north;
  const far = place.Length();
  const nudged = new Vector(place.x + north.x * far * 0.01, place.y + north.y * far * 0.01, place.z + north.z * far * 0.01, time);
  const turn = Rotation_EQJ_HOR(time, observer);
  const spot = (vector: Vector) => {
    const found = HorizonFromVector(RotateVector(turn, vector), "");
    return { az: found.lon, alt: found.lat };
  };
  const moon = spot(place);
  const sun = spot(Equator(Body.Sun, at, observer, false, true).vec);
  const nod = Libration(at);
  const angle = MoonPhase(time);
  return {
    lit: Math.round(Illumination(Body.Moon, time).phase_fraction * 1000) / 1000,
    angle: Math.round(angle),
    phase: phaseOf(angle),
    tilt: screenAngle(moon, sun),
    face: screenAngle(moon, spot(nudged)),
    middleLat: Math.round(nod.elat),
    middleLon: Math.round(nod.elon),
  };
}

export function closestOfItsYear(full: Date): boolean {
  const year = full.getUTCFullYear();
  let closest = { at: 0, km: Infinity };
  let from = new Date(Date.UTC(year, 0, 1));
  for (let i = 0; i < 14; i++) {
    const found = SearchMoonPhase(180, from, 40);
    if (found === null || found.date.getUTCFullYear() !== year) break;
    const km = Libration(found.date).dist_km;
    if (km < closest.km) closest = { at: found.date.getTime(), km };
    from = new Date(found.date.getTime() + dayMs);
  }
  return Math.abs(closest.at - full.getTime()) < dayMs / 2;
}

const edgeSlackMs = 15 * 60_000;

export type MoonEdge = { at: number; way: "up" | "gone" };

export function moonEdge(settings: SkySettings, at: number, night: { from: number; to: number } | null): MoonEdge | null {
  const observer = observerOf(settings);
  const find = (way: 1 | -1, days: number) => SearchRiseSet(Body.Moon, observer, way, new Date(at - Math.sign(days) * edgeSlackMs), days)?.date.getTime() ?? null;
  const rises = find(1, 2);
  const went = find(-1, -2);
  if (went !== null && night !== null && went >= night.from && (rises === null || rises > night.to)) return { at: went, way: "gone" };
  return rises === null ? null : { at: rises, way: "up" };
}

export function moonNow(settings: SkySettings, now: Date, noon: number): MoonNow {
  const observer = observerOf(settings);
  const place = seen(Body.Moon, now, observer);
  const up = place.alt > 0;
  const riseSet = (way: 1 | -1, from: Date, days: number) => SearchRiseSet(Body.Moon, observer, way, from, days)?.date ?? null;
  const since = up ? riseSet(1, now, -2) : null;
  const rises = up ? null : riseSet(1, now, 2);
  const start = up ? since : rises;
  const sets = up ? riseSet(-1, now, 2) : rises === null ? null : riseSet(-1, rises, 2);
  const top = start === null ? null : SearchHourAngle(Body.Moon, observer, 0, start, 1).time.date;
  const full = SearchMoonPhase(180, new Date(noon - 2 * hourMs), 40)?.date ?? null;
  const fullNight = full === null ? null : Math.max(0, Math.round((full.getTime() - noon - 10 * hourMs) / dayMs));
  const nights: MoonNight[] = Array.from({ length: 7 }, (_, i) => {
    const at = new Date(noon + i * dayMs + 10 * hourMs);
    const time = MakeTime(at);
    return { at: at.toISOString(), lit: Math.round(Illumination(Body.Moon, time).phase_fraction * 1000) / 1000, growing: MoonPhase(time) < 180, full: fullNight === i };
  });
  return {
    ...moonFace(settings, now),
    at: now.toISOString(),
    az: Math.round(place.az) % 360,
    alt: Math.round(place.alt),
    up,
    direction: directionOf(place.az),
    since: since?.toISOString() ?? null,
    rises: rises?.toISOString() ?? null,
    highest: top?.toISOString() ?? null,
    sets: sets?.toISOString() ?? null,
    full: full === null || fullNight === null ? null : { at: full.toISOString(), night: fullNight, closest: closestOfItsYear(full) },
    nights,
  };
}
