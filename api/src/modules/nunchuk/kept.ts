import { mkdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { saveAtomically, type Save } from "../auth/sessions.js";
import { dataDir } from "../modes/setup.js";
import { noExtras, readChoice, readExtras, usualChoice, type Choice, type ExtraDo } from "./sets.js";

export const nunchukFile = join(dataDir, "nunchuk.json");
export const extrasFile = "nunchuk-extras.json";
export const choiceMostBytes = 256;

export type Saved = "saved" | "not saved";
export type Kept<What> = { load(): Promise<void>; now(): What; set(next: What): Promise<Saved> };
export type KeptChoice = Kept<Choice>;
export type KeptExtras = Kept<readonly ExtraDo[]>;
type Options = { file?: string; save?: Save; note?: (line: string) => void };

function keep<What>(file: string, usual: What, readIt: (value: unknown) => What | null, said: { unread: string; unsaved: string }, options: Options): Kept<What> {
  const save = options.save ?? saveAtomically;
  let held = structuredClone(usual);
  let turn: Promise<unknown> = Promise.resolve();
  return {
    async load() {
      let read: What | null = null;
      try {
        const text = await readFile(file, "utf8");
        read = Buffer.byteLength(text) > choiceMostBytes ? null : readIt(JSON.parse(text));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
      }
      if (read === null) options.note?.(said.unread);
      else held = read;
    },
    now: () => structuredClone(held),
    set(next) {
      const saved = turn.then(async (): Promise<Saved> => {
        try {
          await mkdir(dirname(file), { recursive: true, mode: 0o700 });
          await save(file, `${JSON.stringify(next)}\n`);
        } catch {
          options.note?.(said.unsaved);
          return "not saved";
        }
        held = structuredClone(next);
        return "saved";
      });
      turn = saved.catch(() => undefined);
      return saved;
    },
  };
}

export function createKeptChoice(options: Options = {}): KeptChoice {
  return keep<Choice>(options.file ?? nunchukFile, usualChoice, readChoice, { unread: "the Nunchuk's choices couldn't be read, so it follows the screen and steers by tilt", unsaved: "the Nunchuk's choices couldn't be saved, so nothing was changed" }, options);
}

export function createKeptExtras(options: Options = {}): KeptExtras {
  return keep<readonly ExtraDo[]>(join(dirname(options.file ?? nunchukFile), extrasFile), noExtras, readExtras, { unread: "what the Nunchuk's extra buttons do couldn't be read, so they do nothing", unsaved: "what the Nunchuk's extra buttons do couldn't be saved, so nothing was changed" }, options);
}
