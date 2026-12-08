import { cappedJson, ReplyTooBig } from "../../capped.js";

export const mostPlaneBytes = 4 * 1024 * 1024;
import { directionOf, type Direction } from "../sky/sky.js";
import { clockText, londonNow } from "../trains/alerts.js";
import type { PlanesSettings } from "./settings.js";

export const planesBase = "https://api.adsb.lol";
export const planesCredit = "Planes: adsb.lol (ODbL)";
export const planesMs = 8_000;
export const planesEveryMs = 20_000;
export const windowWaitMs = 3_000;
export const dayMs = 24 * 3_600_000;
export const readsADay = 450;
export const mostRetryMs = dayMs;
export const padKm = 8;
export const kmInNm = 1.852;
export const mostRead = 500;
export const mostPlanes = 20;
export const stalePositionSeconds = 60;
export const earthM = 6_371_000;
export const feetInM = 3.28084;
export const mphInKnot = 1.15078;

export const planeKinds = ["light", "small", "large", "heavy", "fast", "helicopter", "glider", "balloon", "drone"] as const;
export type PlaneKind = (typeof planeKinds)[number];
const kindOfCategory: Record<string, PlaneKind> = { A1: "light", A2: "small", A3: "large", A4: "large", A5: "heavy", A6: "fast", A7: "helicopter", B1: "glider", B2: "balloon", B6: "drone" };

export type SeenPlane = { callsign: string | null; type: string | null; kind: PlaneKind | null; km: number; az: number; alt: number; feet: number; mph: number | null; heading: Direction | null };
export type PlanesRead = { at: Date; planes: SeenPlane[]; inRadius: number; left: number };
export type Plane = { callsign: string | null; type: string | null; kind: PlaneKind | null; km: number; direction: Direction; az: number; alt: number; feet: number; mph: number | null; heading: Direction | null };
export type PlanesView = { at: string; radiusKm: number; count: number; planes: Plane[]; left: number; credit: string };
export type WindowPlaneShown = { az: number; alt: number; label: string };

export type Planes = { read: () => Promise<PlanesRead>; view: () => Promise<PlanesView> };

function radians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

function degrees(value: number): number {
  return (value * 180) / Math.PI;
}

function tenth(value: number): number {
  const rounded = Math.round(value * 10) / 10;
  return rounded === 0 ? 0 : rounded;
}

function whole(value: number): number {
  const rounded = Math.round(value);
  return rounded === 0 ? 0 : rounded;
}

export function sentCoordinate(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return (rounded === 0 ? 0 : rounded).toFixed(1);
}

export function askedNm(radiusKm: number): number {
  return Math.ceil((radiusKm + padKm) / kmInNm);
}

export function planesUrl(settings: Pick<PlanesSettings, "latitude" | "longitude" | "radiusKm">): string {
  return `${planesBase}/v2/point/${sentCoordinate(settings.latitude)}/${sentCoordinate(settings.longitude)}/${askedNm(settings.radiusKm)}`;
}

export function placeFrom(home: { latitude: number; longitude: number }, latitude: number, longitude: number, metres: number): { km: number; az: number; alt: number } {
  const from = radians(home.latitude);
  const to = radians(latitude);
  const across = radians(longitude - home.longitude);
  const up = radians(latitude - home.latitude);
  const half = Math.sin(up / 2) ** 2 + Math.cos(from) * Math.cos(to) * Math.sin(across / 2) ** 2;
  const ground = 2 * earthM * Math.asin(Math.min(1, Math.sqrt(half)));
  const az = (degrees(Math.atan2(Math.sin(across) * Math.cos(to), Math.cos(from) * Math.sin(to) - Math.sin(from) * Math.cos(to) * Math.cos(across))) + 360) % 360;
  const alt = ground < 1 ? 90 : degrees(Math.atan2(metres - (ground * ground) / (2 * earthM), ground));
  return { km: ground / 1000, az, alt };
}

function callsignOf(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const plain = value.trim().toUpperCase();
  return /^[A-Z0-9]{2,8}$/.test(plain) ? plain : null;
}

function typeOf(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const plain = value.trim().toUpperCase();
  return /^[A-Z0-9]{2,4}$/.test(plain) ? plain : null;
}

function kindOf(value: unknown): PlaneKind | null {
  return typeof value === "string" ? (kindOfCategory[value] ?? null) : null;
}

function numberIn(value: unknown, low: number, high: number): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= low && value <= high ? value : null;
}

export function aircraftOf(body: unknown): Record<string, unknown>[] {
  if (typeof body !== "object" || body === null || Array.isArray(body)) throw new Error("adsb.lol's reply wasn't a list of planes");
  const list = (body as Record<string, unknown>).ac;
  if (!Array.isArray(list)) throw new Error("adsb.lol's reply wasn't a list of planes");
  return list.slice(0, mostRead).flatMap((one) => (typeof one === "object" && one !== null && !Array.isArray(one) ? [one as Record<string, unknown>] : []));
}

export function seenPlane(one: Record<string, unknown>, settings: Pick<PlanesSettings, "latitude" | "longitude" | "radiusKm">): SeenPlane | null {
  if (one.alt_baro === "ground") return null;
  const latitude = numberIn(one.lat, -90, 90);
  const longitude = numberIn(one.lon, -180, 180);
  const feet = numberIn(one.alt_geom, -1_000, 60_000) ?? numberIn(one.alt_baro, -1_000, 60_000);
  const seen = one.seen_pos === undefined ? 0 : numberIn(one.seen_pos, 0, 86_400);
  if (latitude === null || longitude === null || feet === null || seen === null || seen > stalePositionSeconds) return null;
  const place = placeFrom(settings, latitude, longitude, feet / feetInM);
  if (place.km > settings.radiusKm) return null;
  const knots = numberIn(one.gs, 0, 2_000);
  const track = numberIn(one.track, 0, 360);
  return { callsign: callsignOf(one.flight), type: typeOf(one.t), kind: kindOf(one.category), km: place.km, az: place.az, alt: place.alt, feet, mph: knots === null ? null : whole(knots * mphInKnot), heading: track === null ? null : directionOf(track) };
}

export function seenPlanes(body: unknown, settings: Pick<PlanesSettings, "latitude" | "longitude" | "radiusKm">): { planes: SeenPlane[]; inRadius: number } {
  const planes = aircraftOf(body).flatMap((one) => {
    const plane = seenPlane(one, settings);
    return plane === null ? [] : [plane];
  });
  planes.sort((a, b) => a.km - b.km);
  return { planes, inRadius: planes.length };
}

export function planeOf(plane: SeenPlane): Plane {
  const az = whole(plane.az) >= 360 ? 0 : whole(plane.az);
  return { callsign: plane.callsign, type: plane.type, kind: plane.kind, km: Math.max(0, whole(plane.km)), direction: directionOf(plane.az), az, alt: whole(plane.alt), feet: Math.round(plane.feet / 100) * 100, mph: plane.mph, heading: plane.heading };
}

export function planesView(read: PlanesRead, radiusKm: number): PlanesView {
  return { at: read.at.toISOString(), radiusKm, count: read.inRadius, planes: read.planes.slice(0, mostPlanes).map(planeOf), left: read.left, credit: planesCredit };
}

export function feetText(feet: number): string {
  return `${(Math.round(feet / 100) * 100).toLocaleString("en-GB")} ft`;
}

export function planeLabel(plane: SeenPlane): string {
  return `${plane.callsign ?? plane.type ?? "Plane"} · ${feetText(plane.feet)}`;
}

export function windowPlanes(read: PlanesRead, shown: (az: number, alt: number) => boolean, most: number): WindowPlaneShown[] {
  return read.planes
    .filter((plane) => shown(plane.az, plane.alt))
    .slice(0, most)
    .map((plane) => ({ az: tenth(plane.az) >= 360 ? 0 : tenth(plane.az), alt: tenth(plane.alt), label: planeLabel(plane) }));
}

function untilText(at: number): string {
  return clockText(londonNow(new Date(at)).minutes);
}

export function retryMsOf(value: string | null, now: number): number | null {
  if (value === null) return null;
  const text = value.trim();
  if (/^\d{1,9}$/.test(text)) return Math.min(Number(text) * 1000, mostRetryMs);
  const at = Date.parse(text);
  return Number.isFinite(at) ? Math.min(Math.max(0, at - now), mostRetryMs) : null;
}

export async function askPlanes(settings: PlanesSettings, signal: AbortSignal | undefined, fetcher: typeof fetch = fetch, now: () => number = Date.now, ms = planesMs, hold: (untilMs: number) => void = () => {}): Promise<unknown> {
  let response: Response;
  const headers: Record<string, string> = settings.key === "" ? { accept: "application/json" } : { accept: "application/json", "x-api-key": settings.key };
  try {
    response = await fetcher(planesUrl(settings), { headers, redirect: "error", signal: signal === undefined ? AbortSignal.timeout(ms) : AbortSignal.any([signal, AbortSignal.timeout(ms)]) });
  } catch (error) {
    const cause = error instanceof Error && error.cause instanceof Error ? error.cause.message : "";
    if (cause.includes("redirect")) throw new Error("adsb.lol's address redirected somewhere else, so the hub didn't follow it");
    throw new Error(`adsb.lol couldn't be reached (${error instanceof Error && error.name === "TimeoutError" ? `no answer within ${ms / 1000} seconds` : "no connection"})`);
  }
  if (!response.ok) {
    await response.body?.cancel();
    if (response.status === 429) {
      const until = now() + (retryMsOf(response.headers.get("retry-after"), now()) ?? 3_600_000);
      hold(until);
      throw new Error(`adsb.lol said the hub asked too often (429), so it asks again after ${untilText(until)}`);
    }
    throw new Error(response.status === 401 || response.status === 403 ? `adsb.lol refused the read (${response.status})${settings.key === "" ? "" : ", so check PLANES_KEY"}` : `adsb.lol replied ${response.status}`);
  }
  return await cappedJson(response, mostPlaneBytes).catch((error: unknown) => {
    if (error instanceof ReplyTooBig) throw new Error("adsb.lol's reply was too big to read");
    throw new Error(error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError") ? `adsb.lol couldn't be reached (no answer within ${ms / 1000} seconds)` : "adsb.lol's reply wasn't JSON");
  });
}

export function createPlanes(settings: PlanesSettings, fetcher: typeof fetch = fetch, now: () => number = Date.now): Planes {
  const most = readsADay;
  const stamps: number[] = [];
  let blockedUntil = 0;
  let last: { at: number; answer: Promise<PlanesRead> } | null = null;
  const ask = async (at: number): Promise<PlanesRead> => {
    if (at < blockedUntil) throw new Error(`adsb.lol said the hub asked too often, so it asks again after ${untilText(blockedUntil)}`);
    while (stamps.length > 0 && stamps[0] <= at - dayMs) stamps.shift();
    if (stamps.length >= most) throw new Error(`the hub's ${most} reads a day from adsb.lol are used up until ${untilText(stamps[0] + dayMs)}`);
    stamps.push(at);
    const seen = seenPlanes(await askPlanes(settings, undefined, fetcher, now, planesMs, (until) => (blockedUntil = until)), settings);
    return { at: new Date(now()), planes: seen.planes, inRadius: seen.inRadius, left: Math.max(0, most - stamps.length) };
  };
  const read = () => {
    const at = now();
    if (last !== null && at - last.at < planesEveryMs && at >= last.at) return last.answer;
    const asked = { at, answer: ask(at) };
    asked.answer.catch(() => {});
    last = asked;
    return asked.answer;
  };
  return { read, view: async () => planesView(await read(), settings.radiusKm) };
}

export async function within<Value>(answer: Promise<Value>, ms = windowWaitMs): Promise<Value | null> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), ms);
  });
  try {
    return await Promise.race([answer.catch(() => null), late]);
  } finally {
    clearTimeout(timer);
  }
}
