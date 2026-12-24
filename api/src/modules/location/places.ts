import { metresBetween, type Fix } from "./fix.js";

export type Place = { id: string; name: string; lat: number; lon: number; radius: number; words?: string[] };
export type PlacesRead = { state: "ok"; places: Place[] } | { state: "missing" } | { state: "bad"; entry: number | null };
export type Candidate = { place: string | null; from: number; fixes: number };
export type PlaceState = { at: string | null; since: number | null; candidate: Candidate | null; last: number | null };
export type Change = { kind: "arrived" | "left"; place: string; at: number };

export const defaultRadius = 150;
export const leastRadius = 25;
export const mostRadius = 5_000;
export const mostPlaces = 50;
export const mostNameLength = 40;
export const mostWords = 12;
export const mostWordLength = 40;
export const decideAccuracy = 100;
export const confirmFixes = 2;
export const confirmMs = 60_000;
export const leastMargin = 50;
export const placeId = /^[a-z0-9][a-z0-9-]{0,39}$/;

export const emptyState: PlaceState = { at: null, since: null, candidate: null, last: null };

function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

const strangeCharacters = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u;

export function readWords(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length > mostWords) return null;
  const words = value.map((one) => (typeof one === "string" && one === one.trim() && [...one].length >= 2 && [...one].length <= mostWordLength && /[\p{L}\p{N}]/u.test(one) && !strangeCharacters.test(one) ? one : null));
  return words.some((one) => one === null) ? null : (words as string[]);
}

export function readPlace(value: unknown): Place | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const { id, name, lat, lon, radius, words, ...rest } = value as Record<string, unknown>;
  if (Object.keys(rest).length > 0) return null;
  if (typeof id !== "string" || !placeId.test(id)) return null;
  if (typeof name !== "string" || name.trim() === "" || name !== name.trim() || [...name].length > mostNameLength || strangeCharacters.test(name)) return null;
  if (!finite(lat) || !finite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  if (radius !== undefined && (!Number.isSafeInteger(radius) || (radius as number) < leastRadius || (radius as number) > mostRadius)) return null;
  const read = words === undefined ? undefined : readWords(words);
  if (read === null) return null;
  return { id, name, lat, lon, radius: (radius as number | undefined) ?? defaultRadius, ...(read === undefined || read.length === 0 ? {} : { words: read }) };
}

export function readPlaces(text: string): PlacesRead {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { state: "bad", entry: null };
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return { state: "bad", entry: null };
  const { places, ...rest } = value as Record<string, unknown>;
  if (Object.keys(rest).length > 0 || !Array.isArray(places) || places.length > mostPlaces) return { state: "bad", entry: null };
  const read: Place[] = [];
  for (const [index, one] of places.entries()) {
    const place = readPlace(one);
    if (place === null || read.some((other) => other.id === place.id)) return { state: "bad", entry: index + 1 };
    read.push(place);
  }
  return { state: "ok", places: read };
}

export function marginOf(place: Place): number {
  return Math.max(leastMargin, Math.round(place.radius / 2));
}

export function insideOf(places: readonly Place[], fix: Fix): Place | null {
  if (fix.acc > decideAccuracy) return null;
  let best: { place: Place; metres: number } | null = null;
  for (const place of places) {
    const metres = metresBetween(place, fix);
    if (metres <= place.radius && (best === null || metres < best.metres)) best = { place, metres };
  }
  return best?.place ?? null;
}

export function clearlyOutside(place: Place, fix: Fix): boolean {
  return fix.acc <= decideAccuracy && metresBetween(place, fix) - fix.acc > place.radius + marginOf(place);
}

function confirmed(candidate: Candidate, at: number): boolean {
  return candidate.fixes >= confirmFixes && at - candidate.from >= confirmMs;
}

export function stepPlaces(state: PlaceState, places: readonly Place[], fix: Fix): { state: PlaceState; changes: Change[] } {
  if (state.last !== null && fix.at <= state.last) return { state, changes: [] };
  const changes: Change[] = [];
  let next: PlaceState = { ...state, last: fix.at };
  const current = next.at === null ? null : (places.find((place) => place.id === next.at) ?? null);
  if (next.at !== null && current === null) next = { ...next, at: null, since: null, candidate: null };
  if (fix.acc > decideAccuracy) return { state: next, changes };
  if (current !== null) {
    if (!clearlyOutside(current, fix)) return { state: { ...next, candidate: null }, changes };
    const candidate: Candidate = next.candidate?.place === null ? { ...next.candidate, fixes: next.candidate.fixes + 1 } : { place: null, from: fix.at, fixes: 1 };
    if (!confirmed(candidate, fix.at)) return { state: { ...next, candidate }, changes };
    changes.push({ kind: "left", place: current.id, at: candidate.from });
    next = { ...next, at: null, since: null, candidate: null };
  }
  const inside = insideOf(places, fix);
  if (inside === null) return { state: { ...next, candidate: null }, changes };
  const candidate: Candidate = next.candidate !== null && next.candidate.place === inside.id ? { ...next.candidate, fixes: next.candidate.fixes + 1 } : { place: inside.id, from: fix.at, fixes: 1 };
  if (!confirmed(candidate, fix.at)) return { state: { ...next, candidate }, changes };
  changes.push({ kind: "arrived", place: inside.id, at: candidate.from });
  return { state: { ...next, at: inside.id, since: candidate.from, candidate: null }, changes };
}

export function readPlaceState(value: unknown): PlaceState {
  if (typeof value !== "object" || value === null) return emptyState;
  const { at, since, candidate, last } = value as Record<string, unknown>;
  const time = (one: unknown): number | null => (Number.isSafeInteger(one) && (one as number) > 0 ? (one as number) : null);
  const placeOk = (one: unknown) => typeof one === "string" && placeId.test(one);
  let kept: Candidate | null = null;
  if (typeof candidate === "object" && candidate !== null) {
    const { place, from, fixes } = candidate as Record<string, unknown>;
    if ((place === null || placeOk(place)) && time(from) !== null && Number.isSafeInteger(fixes) && (fixes as number) > 0) kept = { place: place as string | null, from: from as number, fixes: fixes as number };
  }
  const where = placeOk(at) ? (at as string) : null;
  return { at: where, since: where === null ? null : time(since), candidate: kept, last: time(last) };
}
