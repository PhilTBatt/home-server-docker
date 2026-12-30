import { mkdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { saveAtomically, type Save } from "../auth/sessions.js";
import { dataDir } from "../modes/setup.js";
import { isBest } from "./maze.js";

export const mazeFile = join(dataDir, "maze.json");
export const bestMostBytes = 128;

export type KeptBest = { load(): Promise<void>; now(): number | null; beat(ms: number): boolean; settled(): Promise<void> };

export function readBest(value: unknown): number | null {
  if (typeof value !== "object" || value === null || Array.isArray(value) || Object.keys(value).join(",") !== "bestMs") return null;
  const { bestMs } = value as { bestMs: unknown };
  return isBest(bestMs) ? bestMs : null;
}

export function createKeptBest(options: { file?: string; save?: Save; note?: (line: string) => void } = {}): KeptBest {
  const file = options.file ?? mazeFile;
  const save = options.save ?? saveAtomically;
  let held: number | null = null;
  let turn: Promise<void> = Promise.resolve();
  return {
    async load() {
      let read: number | null = null;
      try {
        const text = await readFile(file, "utf8");
        read = Buffer.byteLength(text) > bestMostBytes ? null : readBest(JSON.parse(text));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
      }
      if (read === null) options.note?.("the marble maze's best time couldn't be read, so it starts again with none");
      else held = read;
    },
    now: () => held,
    beat(ms) {
      if (!isBest(ms) || (held !== null && ms >= held)) return false;
      held = ms;
      turn = turn.then(async () => {
        try {
          await mkdir(dirname(file), { recursive: true, mode: 0o700 });
          await save(file, `${JSON.stringify({ bestMs: ms })}\n`);
        } catch {
          options.note?.("the marble maze's best time couldn't be saved, so it's only kept until the hub restarts");
        }
      });
      return true;
    },
    settled: () => turn,
  };
}
