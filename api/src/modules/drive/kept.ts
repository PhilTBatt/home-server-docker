import { readFile, rename } from "node:fs/promises";
import { join } from "node:path";
import { saveAtomically, type Save } from "../auth/sessions.js";
import { dataDir } from "../modes/setup.js";
import { readSetup } from "./messages.js";
import { usualSetup, type Setup } from "./shared.js";

export const driveFile = join(dataDir, "drive.json");
export const setupMostBytes = 1024;

export type KeptSetup = { load(): Promise<Setup>; save(setup: Setup): Promise<void> };

export function readSetupFile(text: string): Setup | null {
  if (Buffer.byteLength(text) > setupMostBytes) return null;
  try {
    return readSetup(JSON.parse(text));
  } catch {
    return null;
  }
}

export function createKeptSetup(options: { file?: string; save?: Save; note?: (line: string) => void } = {}): KeptSetup {
  const file = options.file ?? driveFile;
  const save = options.save ?? saveAtomically;
  let stuck = false;
  let last: Promise<unknown> = Promise.resolve();
  return {
    async load() {
      let text: string | null = null;
      try {
        text = await readFile(file, "utf8");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return usualSetup;
      }
      const read = text === null ? null : readSetupFile(text);
      if (read !== null) return read;
      stuck = await rename(file, `${file}.bad`).then(
        () => false,
        () => true,
      );
      options.note?.(stuck ? "the robot's set-up couldn't be read or moved aside, so it's as it starts and changes to it aren't kept" : "the robot's set-up couldn't be read, so it was moved to drive.json.bad and is as it starts");
      return usualSetup;
    },
    save(setup) {
      const run = last.then(async () => {
        if (stuck) throw new Error("the old file is still there and can't be read");
        await save(file, `${JSON.stringify(setup)}\n`);
      });
      last = run.catch(() => undefined);
      return run;
    },
  };
}
