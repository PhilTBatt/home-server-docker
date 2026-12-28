import { mkdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { saveAtomically, type Save } from "../auth/sessions.js";
import { dataDir } from "../modes/setup.js";
import { readChoice, usualChoice, type Choice } from "./sets.js";

export const nunchukFile = join(dataDir, "nunchuk.json");
export const choiceMostBytes = 256;

export type KeptChoice = { load(): Promise<void>; now(): Choice; set(next: Choice): Promise<"saved" | "not saved"> };

export function createKeptChoice(options: { file?: string; save?: Save; note?: (line: string) => void } = {}): KeptChoice {
  const file = options.file ?? nunchukFile;
  const save = options.save ?? saveAtomically;
  let held: Choice = { ...usualChoice };
  let turn: Promise<unknown> = Promise.resolve();
  return {
    async load() {
      let read: Choice | null = null;
      try {
        const text = await readFile(file, "utf8");
        read = Buffer.byteLength(text) > choiceMostBytes ? null : readChoice(JSON.parse(text));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
      }
      if (read === null) options.note?.("the Nunchuk's choices couldn't be read, so it follows the screen and steers by tilt");
      else held = read;
    },
    now: () => ({ ...held }),
    set(next) {
      const saved = turn.then(async (): Promise<"saved" | "not saved"> => {
        try {
          await mkdir(dirname(file), { recursive: true, mode: 0o700 });
          await save(file, `${JSON.stringify(next)}\n`);
        } catch {
          options.note?.("the Nunchuk's choices couldn't be saved, so nothing was changed");
          return "not saved";
        }
        held = { ...next };
        return "saved";
      });
      turn = saved.catch(() => undefined);
      return saved;
    },
  };
}
