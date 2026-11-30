import { frameMs } from "./levels.js";

export const freshMs = 500;
export const quietestDb = -60;
export const loudestDb = -12;
export const fullScale = 32_768;

export type Loudness = { push(levels: readonly number[]): void; read(): number | null; clear(): void };

export function loudnessOf(level: number): number {
  if (!Number.isFinite(level) || level <= 0) return 0;
  const db = 20 * Math.log10(Math.min(level, fullScale) / fullScale);
  const share = (db - quietestDb) / (loudestDb - quietestDb);
  return Math.round(Math.min(1, Math.max(0, share)) * 100);
}

export function readLoudnessSetting(value: string | undefined, wake: boolean): boolean {
  const setting = value?.trim() ?? "";
  if (setting === "" || setting === "off") return false;
  if (setting !== "on") throw new Error(`EARS_LOUDNESS must be on or off, not "${setting}"`);
  if (!wake) throw new Error("EARS_LOUDNESS is on, but ears only hears the room while it listens for the wake word, so it needs EARS_WAKE=on too. Set that, or set EARS_LOUDNESS=off");
  return true;
}

export function createLoudness(now: () => number = () => performance.now(), keepMs = freshMs): Loudness {
  let recent: { at: number; value: number }[] = [];
  const keep = (at: number) => {
    recent = recent.filter((one) => one.at > at - keepMs);
  };
  return {
    push(levels) {
      const at = now();
      levels.forEach((level, index) => recent.push({ at: at - (levels.length - 1 - index) * frameMs, value: loudnessOf(level) }));
      keep(at);
    },
    read() {
      const at = now();
      keep(at);
      if (recent.length === 0) return null;
      const last = recent.slice(-3);
      return Math.round(last.reduce((sum, one) => sum + one.value, 0) / last.length);
    },
    clear() {
      recent = [];
    },
  };
}
