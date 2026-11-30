import { defaultMissionFolder, readMissionFiles } from "./read.js";
import { missionOf } from "./summary.js";
import type { Mission, MissionRead } from "./types.js";

export type MissionFacts = Record<string, number | string>;
export const missionKeptMs = 60_000;

export function createMission(options: { folder?: string; now?: () => number; log?: (facts: MissionFacts) => void } = {}): Mission {
  const folder = options.folder ?? defaultMissionFolder;
  const now = options.now ?? Date.now;
  let kept: { at: number; read: Promise<MissionRead> } | null = null;

  const fresh = async (): Promise<MissionRead> => {
    const started = now();
    const read = missionOf(await readMissionFiles(folder, started), new Date(started));
    try {
      options.log?.({ state: read.source.state, tries: read.tries.length, nights: read.nights.length, skipped: read.skipped, needs: read.needsYou.length, ms: Math.max(0, now() - started) });
    } catch {
      return read;
    }
    return read;
  };

  return {
    read: () => {
      const at = now();
      if (kept === null || at - kept.at >= missionKeptMs || at < kept.at) kept = { at, read: fresh() };
      return kept.read;
    },
  };
}
