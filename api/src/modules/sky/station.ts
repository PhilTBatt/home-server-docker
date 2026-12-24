import { cappedText } from "../../capped.js";
import type { SkySettings } from "./sky.js";
import { nextPass, stationEye, type StationPass } from "./passes.js";
import { readStationFile, StationFileBad, type StationPath } from "./station-file.js";

export const stationFileUrl = "https://nasa-public-data.s3.amazonaws.com/iss-coords/current/ISS_OEM/ISS.OEM_J2K_EPH.txt";
export const mostStationBytes = 4 * 1024 * 1024;
export const stationMs = 20_000;
export const stationEveryMs = 24 * 3_600_000;
export const stationRetryMs = 3_600_000;
export const stationStaleMs = 3 * 24 * 3_600_000;
export const passKeptMs = 6 * 3_600_000;
export const stationCredit = "Space station: NASA";

export type StationView = { pass: StationPass | null; fileFrom: string };
export type SpaceStation = { view(now: number): StationView | null; ready(now: number): Promise<StationView | null> };
export type StationLog = (facts: Record<string, string | number>, line: string) => void;

export async function fetchStationPath(fetcher: typeof fetch = fetch, ms = stationMs): Promise<StationPath> {
  const response = await fetcher(stationFileUrl, { headers: { accept: "text/plain" }, redirect: "error", signal: AbortSignal.timeout(ms) });
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    throw new Error(`the station's file answered ${response.status}`);
  }
  return readStationFile(await cappedText(response, mostStationBytes));
}

export function fileIsFresh(path: StationPath, now: number): boolean {
  return now - path.created <= stationStaleMs && path.created - now <= 24 * 3_600_000 && path.points[path.points.length - 1].at > now;
}

export function createSpaceStation(settings: SkySettings, deps: { fetcher?: typeof fetch; log?: StationLog; ms?: number } = {}): SpaceStation {
  const log = deps.log ?? (() => {});
  const eye = stationEye(settings);
  let path: StationPath | null = null;
  let nextRead = 0;
  let lastRead = 0;
  let going: Promise<void> | null = null;
  let kept: { pass: StationPass | null; until: number; from: number } | null = null;

  const read = async (now: number) => {
    const started = performance.now();
    const took = () => Math.round(performance.now() - started);
    try {
      path = await fetchStationPath(deps.fetcher ?? fetch, deps.ms);
      kept = null;
      nextRead = now + stationEveryMs;
      log({ outcome: "ok", ms: took(), points: path.points.length }, "read the space station's path");
    } catch (error) {
      const bad = error instanceof StationFileBad;
      if (bad) {
        path = null;
        kept = null;
      }
      nextRead = now + stationRetryMs;
      log({ outcome: bad ? "unreadable" : "failed", why: bad ? error.message : "no answer", ms: took() }, "couldn't read the space station's path");
    }
  };

  const refresh = (now: number): Promise<void> => {
    if (going !== null) return going;
    if (now < nextRead && now >= lastRead) return Promise.resolve();
    lastRead = now;
    going = read(now).finally(() => {
      going = null;
    });
    return going;
  };

  const seen = (now: number): StationView | null => {
    if (path === null || !fileIsFresh(path, now)) return null;
    if (kept === null || now >= kept.until || now < kept.from) {
      const pass = nextPass(path, eye, now);
      kept = { pass, from: now, until: pass === null ? now + passKeptMs : Date.parse(pass.ends) + 60_000 };
    }
    return { pass: kept.pass, fileFrom: new Date(path.created).toISOString() };
  };

  return {
    view: (now) => {
      void refresh(now);
      return seen(now);
    },
    ready: async (now) => {
      await refresh(now);
      return seen(now);
    },
  };
}
