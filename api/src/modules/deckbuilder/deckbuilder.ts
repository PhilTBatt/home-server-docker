import { appendFile, mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import { readCardsFile, tweaked, type Card, type Tweak } from "./cards.js";
import { readStoredRun, type Run, type StoredRun } from "./run.js";
import { summarise, type Summary } from "./stats.js";

export type TableState = { state: "ok" | "none" | "bad"; why: string | null; cards: number };
export type DeckbuilderView = Summary & { table: TableState; skipped: number; unread?: true };
export type Posted = { stored: boolean; runs: number };
export type Tweaked = { card: Card } | { refused: string } | { missing: true } | { bad: string };
export type DeckbuilderNote = (facts: Record<string, string | number>, line: string) => void;
export type Deckbuilder = {
  post(run: Run, at: Date): Promise<Posted>;
  view(element: string | null): Promise<DeckbuilderView>;
  run(id: string): Promise<StoredRun | null>;
  table(): Promise<{ table: TableState; cards: Card[] }>;
  tweak(id: string, change: Tweak, at: Date): Promise<Tweaked>;
  kept(): Promise<{ runs: number; oldest: string | null }>;
  forget(): Promise<void>;
};

export class RunsUnreadable extends Error {
  constructor() {
    super("the deckbuilder's runs can't be read");
  }
}

export const deckbuilderDir = "/data/deckbuilder";
export const mostRuns = 1000;
export const trimSlack = 50;
export const runsFileMostBytes = 48 * 1024 * 1024;

type Table = { table: TableState; cards: Card[] };

export function createDeckbuilder(options: { dir?: string; note?: DeckbuilderNote; save?: (file: string, text: string) => Promise<void>; append?: (file: string, text: string) => Promise<void> } = {}): Deckbuilder {
  const dir = options.dir ?? deckbuilderDir;
  const runsFile = join(dir, "runs.jsonl");
  const cardsFile = join(dir, "cards.json");
  const save = options.save ?? saveAtomically;
  const append = options.append ?? ((file: string, text: string) => appendFile(file, text, { mode: 0o600 }));
  let runs: StoredRun[] | null = null;
  let ids = new Set<string>();
  let inFile = 0;
  let skipped = 0;
  let unreadable = false;
  let queue: Promise<unknown> = Promise.resolve();

  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };

  const loaded = async (): Promise<StoredRun[]> => {
    if (runs !== null) return runs;
    let text = "";
    try {
      text = await readFile(runsFile, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        if (!unreadable) options.note?.({ event: "unreadable" }, "the deckbuilder's runs couldn't be read, so they show empty and new runs are refused");
        unreadable = true;
        return [];
      }
    }
    if (text.length > runsFileMostBytes) {
      if (!unreadable) options.note?.({ event: "too big", bytes: text.length }, "the deckbuilder's runs file is too big to read, so new runs are refused");
      unreadable = true;
      return [];
    }
    unreadable = false;
    const read: StoredRun[] = [];
    const seen = new Set<string>();
    skipped = 0;
    for (const line of text.split("\n")) {
      if (line.trim() === "") continue;
      let value: unknown;
      try {
        value = JSON.parse(line);
      } catch {
        value = null;
      }
      const run = readStoredRun(value);
      if (run === null || seen.has(run.id)) skipped += 1;
      else {
        seen.add(run.id);
        read.push(run);
      }
    }
    if (skipped > 0) options.note?.({ event: "skipped", lines: skipped }, "lines of the deckbuilder's runs file weren't runs, so they're left out");
    runs = read.slice(-mostRuns);
    inFile = read.length;
    ids = new Set(runs.map((run) => run.id));
    return runs;
  };

  const readTable = async (): Promise<Table> => {
    let text: string;
    try {
      text = await readFile(cardsFile, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return { table: { state: "none", why: null, cards: 0 }, cards: [] };
      return { table: { state: "bad", why: "the card table's file can't be read", cards: 0 }, cards: [] };
    }
    const read = readCardsFile(text);
    if (!read.ok) return { table: { state: "bad", why: read.why, cards: 0 }, cards: [] };
    return { table: { state: "ok", why: null, cards: read.cards.length }, cards: read.cards };
  };

  return {
    post(run, at) {
      return inTurn(async () => {
        const before = await loaded();
        if (unreadable) throw new RunsUnreadable();
        if (ids.has(run.id)) return { stored: false, runs: before.length };
        const stored: StoredRun = { ...run, receivedAt: at.toISOString() };
        await mkdir(dir, { recursive: true, mode: 0o700 });
        await append(runsFile, `${JSON.stringify(stored)}\n`);
        before.push(stored);
        ids.add(stored.id);
        inFile += 1;
        if (inFile > mostRuns + trimSlack) {
          const kept = before.slice(-mostRuns);
          try {
            await save(runsFile, kept.map((one) => `${JSON.stringify(one)}\n`).join(""));
            runs = kept;
            inFile = kept.length;
            ids = new Set(kept.map((one) => one.id));
          } catch {
            options.note?.({ event: "trim not saved" }, "the deckbuilder's oldest runs couldn't be trimmed from its file");
          }
        }
        return { stored: true, runs: (runs ?? before).length };
      });
    },
    view(element) {
      return inTurn(async () => {
        const all = await loaded();
        const { table, cards } = await readTable();
        return { ...summarise(all.slice(-mostRuns), cards, element), table, skipped, ...(unreadable ? { unread: true as const } : {}) };
      });
    },
    run(id) {
      return inTurn(async () => (await loaded()).find((one) => one.id === id) ?? null);
    },
    kept() {
      return inTurn(async () => {
        const all = await loaded();
        return { runs: all.length, oldest: all.map((one) => one.startedAt).sort()[0] ?? null };
      });
    },
    forget() {
      return inTurn(async () => {
        await mkdir(dir, { recursive: true, mode: 0o700 });
        await save(runsFile, "");
        runs = [];
        inFile = 0;
        ids = new Set();
        skipped = 0;
        unreadable = false;
      });
    },
    table() {
      return inTurn(readTable);
    },
    tweak(id, change, at) {
      return inTurn(async () => {
        const { table, cards } = await readTable();
        if (table.state === "bad") return { bad: table.why ?? "the card table's file is bad" };
        const index = cards.findIndex((card) => card.id === id);
        if (index < 0) return { missing: true as const };
        const next = tweaked(cards[index], change, at);
        if ("refused" in next) return next;
        const all = cards.map((card, at) => (at === index ? next : card));
        await mkdir(dir, { recursive: true, mode: 0o700 });
        await save(cardsFile, `${JSON.stringify({ cards: all }, null, 2)}\n`);
        return { card: next };
      });
    },
  };
}
