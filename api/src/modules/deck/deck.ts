import { mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { saveAtomically } from "../auth/sessions.js";

export const deckModels = [
  { keys: 6, name: "Mini", columns: 3, rows: 2 },
  { keys: 8, name: "Neo", columns: 4, rows: 2 },
  { keys: 15, name: "MK.2", columns: 5, rows: 3 },
  { keys: 32, name: "XL", columns: 8, rows: 4 },
] as const;
export type DeckModel = (typeof deckModels)[number];
export type DeckKeys = DeckModel["keys"];
export const defaultDeckKeys: DeckKeys = 15;

export const deckButtons = [
  "back",
  "find-phone",
  "projector-on",
  "projector-off",
  "music-play-pause",
  "music-next",
  "timer-5",
  "timer-25",
  "mode-normal",
  "mode-bedtime",
  "mode-coding",
  "mode-gaming",
  "mode-guest",
  "mode-away",
  "page-today",
  "page-weather",
  "page-server",
  "page-music",
  "page-remember",
] as const;
export type DeckButton = (typeof deckButtons)[number];
export type DeckSettings = { on: true; keys: DeckKeys };
export type DeckPresses = Record<DeckButton, number>;
export type DeckView = { keys: DeckKeys; model: string; columns: number; rows: number; buttons: readonly DeckButton[]; presses: DeckPresses; total: number; most: { button: DeckButton; presses: number }[]; since: string | null };
export type DeckLog = (facts: Record<string, number | string>, line: string) => void;
export type Deck = { view(): Promise<DeckView>; press(button: DeckButton, at: Date): Promise<{ button: DeckButton; presses: number; saved: boolean }> };

export const deckFile = "/data/deck/presses.json";
export const deckBodyLimit = 1024;
export const mostPresses = 1_000_000_000;
export const mostShown = 5;
export const mostFileBytes = 4096;
export const deckShape = `Send {"button": one of ${deckButtons.join(", ")}}`;

const isoPattern = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;

export function readDeckKeys(text: string): DeckKeys | null {
  if (text === "") return defaultDeckKeys;
  const model = deckModels.find((one) => String(one.keys) === text);
  return model === undefined ? null : model.keys;
}

export function modelOf(keys: DeckKeys): DeckModel {
  return deckModels.find((one) => one.keys === keys) ?? deckModels[2];
}

export function isDeckButton(value: unknown): value is DeckButton {
  return typeof value === "string" && (deckButtons as readonly string[]).includes(value);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function readPress(body: unknown): DeckButton | null {
  if (!isObject(body) || Object.keys(body).length !== 1 || !isDeckButton(body.button)) return null;
  return body.button;
}

export function noPresses(): DeckPresses {
  return Object.fromEntries(deckButtons.map((one) => [one, 0])) as DeckPresses;
}

export function readDeckFile(text: string): { presses: DeckPresses; since: string } | null {
  if (Buffer.byteLength(text, "utf8") > mostFileBytes) return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(value) || Object.keys(value).length !== 2 || typeof value.since !== "string" || !isoPattern.test(value.since) || !Number.isFinite(Date.parse(value.since)) || !isObject(value.presses)) return null;
  const presses = noPresses();
  for (const [key, count] of Object.entries(value.presses)) {
    if (typeof count !== "number" || !Number.isInteger(count) || count < 0 || count > mostPresses) return null;
    if (isDeckButton(key)) presses[key] = count;
  }
  return { presses, since: value.since };
}

export function mostPressed(presses: DeckPresses): { button: DeckButton; presses: number }[] {
  return deckButtons
    .map((button, index) => ({ button, presses: presses[button], index }))
    .filter((one) => one.presses > 0)
    .sort((a, b) => b.presses - a.presses || a.index - b.index)
    .slice(0, mostShown)
    .map(({ button, presses: count }) => ({ button, presses: count }));
}

export function createDeck(options: { keys: DeckKeys; file?: string; log?: DeckLog; save?: (file: string, text: string) => Promise<void> }): Deck {
  const file = options.file ?? deckFile;
  const model = modelOf(options.keys);
  const save =
    options.save ??
    (async (path: string, text: string) => {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      await saveAtomically(path, text);
    });
  let state: { presses: DeckPresses; since: string | null } | null = null;
  let queue: Promise<unknown> = Promise.resolve();
  const loaded = async () => {
    if (state !== null) return state;
    let text: string | null = null;
    try {
      text = await readFile(file, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") options.log?.({ event: "unreadable" }, "the deck's press counts couldn't be read, so they start again from 0");
    }
    const read = text === null ? null : readDeckFile(text);
    if (text !== null && read === null) options.log?.({ event: "bad file" }, "the deck's press counts file wasn't the right shape, so they start again from 0");
    state = read ?? { presses: noPresses(), since: null };
    return state;
  };
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };
  return {
    view() {
      return inTurn(async () => {
        const now = await loaded();
        const total = deckButtons.reduce((sum, one) => sum + now.presses[one], 0);
        return { keys: model.keys, model: model.name, columns: model.columns, rows: model.rows, buttons: deckButtons, presses: { ...now.presses }, total, most: mostPressed(now.presses), since: now.since };
      });
    },
    press(button, at) {
      return inTurn(async () => {
        const now = await loaded();
        now.presses[button] = Math.min(mostPresses, now.presses[button] + 1);
        now.since ??= at.toISOString();
        let saved = true;
        try {
          await save(file, `${JSON.stringify({ since: now.since, presses: now.presses })}\n`);
        } catch {
          saved = false;
          options.log?.({ event: "not saved" }, "the deck's press counts couldn't be saved, so a restart may lose the latest");
        }
        return { button, presses: now.presses[button], saved };
      });
    },
  };
}
