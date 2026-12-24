export type StationPoint = { at: number; place: readonly [number, number, number]; speed: readonly [number, number, number] };
export type StationPath = { created: number; points: readonly StationPoint[] };

export const stationObject = /^ISS(?: \(ZARYA\))?$/;
export const stationObjectId = /^1998-067-?A$/;
export const stationFrames = ["EME2000", "J2000", "ICRF"] as const;
export const mostLineChars = 254;
export const mostPoints = 40_000;
export const fewestPoints = 60;
export const mostGapMs = 10 * 60_000;
const lowest = 6_500;
const highest = 7_000;
const slowest = 7;
const fastest = 8.2;
const disagrees = 0.3;

export const unverifiedShapes: readonly { what: string; why: string }[] = [
  { what: "the whole file", why: "Written from the published CCSDS OEM format and NASA's own page about it. NASA's file couldn't be reached where this was built, so the Space station tab stays away until this hub has read a real one." },
  { what: "dates by day of the year", why: "The format allows 2026-357T12:00:00.000 as well as 2026-12-23T12:00:00.000, and which one NASA writes hasn't been seen, so both are read." },
  { what: "the frame's name", why: "NASA says the path is in the mean of J2000. The file should call it EME2000; J2000 and ICRF are taken too, since they are the same to far less than a degree." },
  { what: "the size", why: "Two weeks at a point every 4 minutes should be about 1 MB; the read stops at 4 MB." },
];

export class StationFileBad extends Error {
  constructor(why: string) {
    super(`the station's file ${why}`);
    this.name = "StationFileBad";
  }
}

const numberPattern = /^[-+]?\d{1,7}(?:\.\d{1,20})?(?:[eE][-+]?\d{1,2})?$/;

export function readEpoch(text: string): number | null {
  const parts = /^(\d{4})-(?:(\d{2})-(\d{2})|(\d{3}))T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,12}))?Z?$/.exec(text);
  if (parts === null) return null;
  const [year, month, day, dayOfYear, hour, minute, second] = [1, 2, 3, 4, 5, 6, 7].map((i) => (parts[i] === undefined ? 0 : Number(parts[i])));
  if (hour > 23 || minute > 59 || second > 59) return null;
  const byDay = parts[4] !== undefined;
  const date = byDay ? new Date(Date.UTC(year, 0, dayOfYear)) : new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || (byDay ? dayOfYear < 1 : date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day)) return null;
  const parsed = parts[8] === undefined ? 0 : Math.round(Number(`0.${parts[8]}`) * 1000);
  return date.getTime() + ((hour * 60 + minute) * 60 + second) * 1000 + parsed;
}

function keyed(line: string): [string, string] | null {
  const parts = /^([A-Z][A-Z0-9_]{1,40})\s*=\s*(\S.*)$/.exec(line);
  return parts === null ? null : [parts[1], parts[2].trim()];
}

function size(v: readonly number[]): number {
  return Math.hypot(v[0], v[1], v[2]);
}

function readPoint(line: string): StationPoint {
  const words = line.split(/\s+/);
  const at = readEpoch(words[0]);
  if (at === null || (words.length !== 7 && words.length !== 10) || !words.slice(1).every((word) => numberPattern.test(word))) throw new StationFileBad("has a line that isn't a time and a place");
  const [x, y, z, vx, vy, vz] = words.slice(1, 7).map(Number);
  const place = [x, y, z] as const;
  const speed = [vx, vy, vz] as const;
  if (size(place) < lowest || size(place) > highest || size(speed) < slowest || size(speed) > fastest) throw new StationFileBad("has a place or a speed the station can't have");
  return { at, place, speed };
}

function checkMeta(meta: Map<string, string>): void {
  if (!stationObject.test(meta.get("OBJECT_NAME") ?? "") || !stationObjectId.test(meta.get("OBJECT_ID") ?? "")) throw new StationFileBad("isn't about the station");
  if (meta.get("CENTER_NAME")?.toUpperCase() !== "EARTH" || !(stationFrames as readonly string[]).includes(meta.get("REF_FRAME") ?? "") || meta.get("TIME_SYSTEM") !== "UTC") throw new StationFileBad("measures from somewhere, or in a time, this can't read");
}

function checkSteps(points: readonly StationPoint[]): void {
  for (let i = 1; i < points.length; i++) {
    const [from, to] = [points[i - 1], points[i]];
    const seconds = (to.at - from.at) / 1000;
    if (seconds > 300 || seconds < 1) continue;
    const gap = [0, 1, 2].map((n) => (to.place[n] - from.place[n]) / seconds - (from.speed[n] + to.speed[n]) / 2);
    if (size(gap) > disagrees) throw new StationFileBad("has places and speeds that don't agree");
  }
}

export function readStationFile(text: string): StationPath {
  const points: StationPoint[] = [];
  let part: "start" | "header" | "meta" | "points" | "covariance" = "start";
  let created: number | null = null;
  let meta = new Map<string, string>();
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (line.length > mostLineChars) throw new StationFileBad("has a line that's too long");
    if (line === "") continue;
    if (part === "start") {
      if (!/^CCSDS_OEM_VERS\s*=\s*[123]\.0$/.test(line)) throw new StationFileBad("isn't an orbit file");
      part = "header";
      continue;
    }
    if (part === "covariance") {
      if (line === "COVARIANCE_STOP") part = "points";
      continue;
    }
    if (line === "COMMENT" || line.startsWith("COMMENT ")) continue;
    if (line === "META_START") {
      if (part === "meta") throw new StationFileBad("has its headings in the wrong order");
      meta = new Map();
      part = "meta";
      continue;
    }
    if (part === "header" || part === "meta") {
      if (part === "meta" && line === "META_STOP") {
        checkMeta(meta);
        part = "points";
        continue;
      }
      const pair = keyed(line);
      if (pair === null) throw new StationFileBad("has a heading that can't be read");
      if (part === "meta") meta.set(pair[0], pair[1]);
      else if (pair[0] === "CREATION_DATE") created = readEpoch(pair[1]);
      continue;
    }
    if (line === "COVARIANCE_START") {
      part = "covariance";
      continue;
    }
    const point = readPoint(line);
    const last = points.at(-1);
    if (last !== undefined && point.at < last.at) throw new StationFileBad("has its times out of order");
    if (last !== undefined && point.at === last.at) points.pop();
    points.push(point);
    if (points.length > mostPoints) throw new StationFileBad("has too many places in it");
  }
  if (created === null) throw new StationFileBad("doesn't say when it was made");
  if (part === "meta" || part === "covariance" || points.length < fewestPoints) throw new StationFileBad("stops short");
  checkSteps(points);
  return { created, points };
}

export function placeAt(path: StationPath, at: number): [number, number, number] | null {
  const { points } = path;
  let low = 0;
  let high = points.length - 1;
  if (high < 1 || at < points[0].at || at > points[high].at) return null;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (points[middle].at <= at) low = middle;
    else high = middle;
  }
  const [from, to] = [points[low], points[high]];
  const span = to.at - from.at;
  if (span > mostGapMs) return null;
  const seconds = span / 1000;
  const s = (at - from.at) / span;
  const s2 = s * s;
  const s3 = s2 * s;
  const mix = [2 * s3 - 3 * s2 + 1, (s3 - 2 * s2 + s) * seconds, 3 * s2 - 2 * s3, (s3 - s2) * seconds];
  const one = (n: 0 | 1 | 2) => mix[0] * from.place[n] + mix[1] * from.speed[n] + mix[2] * to.place[n] + mix[3] * to.speed[n];
  return [one(0), one(1), one(2)];
}
