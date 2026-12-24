import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { saveAtomically, type Save } from "../auth/sessions.js";
import { dataDir } from "../modes/setup.js";
import type { ButtonSet } from "./defaults.js";
import { gadgetIdPattern, mostGadgets } from "./gadgets.js";
import type { MoveRef } from "./moves.js";

export const buttonsFile = join(dataDir, "gadget-buttons.json");
export const buttonPattern = /^[a-z0-9-]{1,24}$/;
export const mostChanged = 64;
const movePattern = /^[a-z0-9-]{1,32}$/;

export type Changed = Record<string, ButtonSet>;
export type SavedButtons = {
  load(): Promise<void>;
  of(id: string): Changed;
  set(id: string, button: string, set: ButtonSet): Promise<"saved" | "full" | "not saved">;
  clear(id: string, button?: string): Promise<"cleared" | "not saved">;
  count(): number;
  readable(): boolean;
};

function isRef(value: unknown): value is MoveRef {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const one = value as Record<string, unknown>;
  if (Object.keys(one).some((key) => key !== "move" && key !== "with") || typeof one.move !== "string" || !movePattern.test(one.move)) return false;
  return one.with === undefined || (typeof one.with === "string" && one.with.length <= 64) || (typeof one.with === "number" && Number.isInteger(one.with));
}

function isSet(value: unknown): value is ButtonSet {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  return Object.entries(value).every(([key, ref]) => (key === "press" || key === "hold" || key === "turn") && isRef(ref));
}

export function isChanged(value: unknown): value is Changed {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const each = Object.entries(value);
  return each.length <= mostChanged && each.every(([button, set]) => buttonPattern.test(button) && isSet(set));
}

export function readButtons(text: string): Record<string, Changed> | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
  const file = parsed as Record<string, unknown>;
  if (Object.keys(file).sort().join(",") !== "gadgets,v" || file.v !== 1 || typeof file.gadgets !== "object" || file.gadgets === null || Array.isArray(file.gadgets)) return null;
  const all = Object.entries(file.gadgets as Record<string, unknown>);
  if (all.length > mostGadgets) return null;
  if (!all.every(([id, changed]) => gadgetIdPattern.test(id) && isChanged(changed))) return null;
  return Object.fromEntries(all) as Record<string, Changed>;
}

export function createSavedButtons(options: { file?: string; save?: Save; read?: (file: string) => Promise<string>; note?: (line: string) => void } = {}): SavedButtons {
  const file = options.file ?? buttonsFile;
  const save = options.save ?? saveAtomically;
  const read = options.read ?? ((path: string) => readFile(path, "utf8"));
  let held: Record<string, Changed> = {};
  let damaged = false;
  let turn: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = turn.then(work, work);
    turn = next.catch(() => undefined);
    return next;
  };
  const keep = async (next: Record<string, Changed>): Promise<boolean> => {
    if (damaged) return false;
    try {
      await save(file, `${JSON.stringify({ v: 1, gadgets: next })}\n`);
    } catch {
      options.note?.("the gadgets' button changes couldn't be saved, so nothing was changed");
      return false;
    }
    held = next;
    return true;
  };
  return {
    async load() {
      let text: string;
      try {
        text = await read(file);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
        damaged = true;
        options.note?.("the gadgets' button changes couldn't be read, so every button does its default and none can be changed until the file is mended or removed");
        return;
      }
      const found = readButtons(text);
      if (found === null) {
        damaged = true;
        options.note?.("the gadgets' button changes couldn't be read, so every button does its default and none can be changed until the file is mended or removed");
        return;
      }
      held = found;
    },
    of: (id) => held[id] ?? {},
    set: (id, button, set) => inTurn(async () => {
      const now = held[id] ?? {};
      if (!(button in now) && Object.keys(now).length >= mostChanged) return "full";
      return (await keep({ ...held, [id]: { ...now, [button]: set } })) ? "saved" : "not saved";
    }),
    clear: (id, button) => inTurn(async () => {
      if (!(id in held) || (button !== undefined && !(button in held[id]))) return damaged ? "not saved" : "cleared";
      const rest = Object.fromEntries(Object.entries(held[id]).filter(([name]) => button !== undefined && name !== button));
      const next = Object.fromEntries(Object.entries(held).filter(([one]) => one !== id).concat(Object.keys(rest).length === 0 ? [] : [[id, rest]]));
      return (await keep(next)) ? "cleared" : "not saved";
    }),
    count: () => Object.values(held).reduce((sum, changed) => sum + Object.keys(changed).length, 0),
    readable: () => !damaged,
  };
}
