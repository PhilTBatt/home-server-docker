import { randomBytes } from "node:crypto";
import { mkdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import { frameFileOf, frameIdPattern, type LastFrames } from "./frames.js";
import { mostName, mostType, printName, type PrinterView } from "./state.js";
import { shownFaults, stopped } from "./view.js";

export type PastResult = "finished" | "failed" | "stopped" | "unknown";
export type PrintFilament = { type: string | null; colour: string | null; grams: number | null };
export type PrintFault = { code: string; text: string };
export type PrintRecord = {
  id: string;
  name: string | null;
  title: string | null;
  plate: number | null;
  startedAt: string;
  endedAt: string | null;
  result: "running" | PastResult;
  minutes: number | null;
  layer: number | null;
  layers: number | null;
  percent: number | null;
  estimateMinutes: number | null;
  grams: number | null;
  filaments: PrintFilament[];
  loaded: { type: string | null; colour: string | null } | null;
  errors: PrintFault[];
  frame: boolean;
  hot: boolean;
  energyWh: number | null;
  pencePerKwh: number | null;
  filamentPence: number | null;
  joined?: true;
  unseenEnd?: true;
};
export type PrintPaid = Partial<Pick<PrintRecord, "energyWh" | "pencePerKwh" | "filamentPence">>;
export type SlicedFacts = { title: string; plate: number; minutes: number | null; grams: number | null; filaments: PrintFilament[] };
export type PrintNewsItem = { seq: number; kind: "finished" | "failed"; name: string | null; minutes: number | null; at: string };
export type PrintNews = { seq: number; quiet: boolean; news: PrintNewsItem[] };
export type Listener<T extends unknown[]> = (...args: T) => void;
export type Prints = {
  load(): Promise<void>;
  watch(view: PrinterView | null, frame?: () => Buffer | null, watching?: boolean): void;
  settled(): Promise<void>;
  current(): PrintRecord | null;
  last(): PrintRecord | null;
  list(): Promise<PrintRecord[]>;
  get(id: string): Promise<PrintRecord | null>;
  note(id: string, facts: PrintPaid): Promise<boolean>;
  onStart(listener: Listener<[PrintRecord]>): () => void;
  onLayer(listener: Listener<[PrintRecord, number]>): () => void;
  onEnd(listener: Listener<[PrintRecord]>): () => void;
  hours(): number;
  news(after: number): PrintNews;
  kept(): Promise<{ items: number; oldest: string | null }>;
  damaged(): boolean;
  forget(): Promise<void>;
};
export type HistoryOptions = { dir: string; frames: LastFrames; now?: () => number; newId?: () => string; save?: (file: string, text: string) => Promise<void>; sliced?: (name: string | null) => Promise<SlicedFacts | null>; quiet?: () => boolean; most?: number; log?: (event: string) => void };
export type HistoryFile = { v: 1; minutes: number; prints: PrintRecord[] };

export const historyName = "prints.json";
export const mostPrints = 500;
export const mostFaultsKept = 5;
export const mostFaultText = 200;
export const mostFilaments = 16;
export const newsKept = 10;
export const mostMinutes = 100_000;
export const renameMs = 10_000;
export const mostPrintWh = 1_000_000;
export const mostPrintPence = 1_000_000;
const paidKeys = ["energyWh", "pencePerKwh", "filamentPence"] as const;
const results = ["running", "finished", "failed", "stopped", "unknown"];
const colourPattern = /^#[0-9A-F]{6}$/;
const codePattern = /^[0-9A-F]{4}(-[0-9A-F]{4}){1,3}$/;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function words(value: unknown, most: number): value is string | null {
  return value === null || (typeof value === "string" && value !== "" && value.length <= most && printName(value, most) === value);
}

function count(value: unknown, most: number, whole = true): value is number | null {
  return value === null || (typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= most && (!whole || Number.isInteger(value)));
}

function time(value: unknown): value is string {
  return typeof value === "string" && value.length <= 30 && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
}

function colour(value: unknown): value is string | null {
  return value === null || (typeof value === "string" && colourPattern.test(value));
}

function paid(facts: PrintPaid): boolean {
  return count(facts.energyWh ?? null, mostPrintWh, false) && count(facts.pencePerKwh ?? null, 500, false) && count(facts.filamentPence ?? null, mostPrintPence, false);
}

export function readRecord(value: unknown): PrintRecord | null {
  if (!isObject(value) || Object.keys(value).length !== 18 + [...paidKeys, "joined", "unseenEnd"].filter((key) => Object.hasOwn(value, key)).length) return null;
  const { id, name, title, plate, startedAt, endedAt, result, minutes, layer, layers, percent, estimateMinutes, grams, filaments, loaded, errors, frame, hot } = value;
  if (!paid(value as PrintPaid)) return null;
  const { energyWh = null, pencePerKwh = null, filamentPence = null } = value as PrintPaid;
  if ((Object.hasOwn(value, "joined") && value.joined !== true) || (Object.hasOwn(value, "unseenEnd") && value.unseenEnd !== true)) return null;
  if (typeof id !== "string" || !frameIdPattern.test(id) || !words(name, mostName) || !words(title, mostName) || !count(plate, 36) || plate === 0) return null;
  if (!time(startedAt) || !(endedAt === null || time(endedAt)) || typeof result !== "string" || !results.includes(result) || (result === "running") !== (endedAt === null)) return null;
  if (!count(minutes, mostMinutes) || !count(layer, 100_000) || !count(layers, 100_000) || !count(percent, 100) || !count(estimateMinutes, mostMinutes) || !count(grams, 100_000, false)) return null;
  if (!Array.isArray(filaments) || filaments.length > mostFilaments || !Array.isArray(errors) || errors.length > mostFaultsKept || typeof frame !== "boolean" || typeof hot !== "boolean") return null;
  const spools: PrintFilament[] = [];
  for (const one of filaments) {
    if (!isObject(one) || Object.keys(one).length !== 3 || !words(one.type, mostType) || !colour(one.colour) || !count(one.grams, 100_000, false)) return null;
    spools.push({ type: one.type, colour: one.colour, grams: one.grams });
  }
  const faults: PrintFault[] = [];
  for (const one of errors) {
    if (!isObject(one) || Object.keys(one).length !== 2 || typeof one.code !== "string" || !codePattern.test(one.code) || !words(one.text, mostFaultText) || one.text === null) return null;
    faults.push({ code: one.code, text: one.text });
  }
  if (!(loaded === null || (isObject(loaded) && Object.keys(loaded).length === 2 && words(loaded.type, mostType) && colour(loaded.colour)))) return null;
  const spool = loaded === null ? null : { type: (loaded as Record<string, unknown>).type as string | null, colour: (loaded as Record<string, unknown>).colour as string | null };
  return { id, name, title, plate, startedAt, endedAt, result: result as PrintRecord["result"], minutes, layer, layers, percent, estimateMinutes, grams, filaments: spools, loaded: spool, errors: faults, frame, hot, energyWh, pencePerKwh, filamentPence, ...(value.joined === true ? { joined: true as const } : {}), ...(value.unseenEnd === true ? { unseenEnd: true as const } : {}) };
}

export function readHistory(text: string, most: number = mostPrints): HistoryFile | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(value) || Object.keys(value).length !== 3 || value.v !== 1 || !count(value.minutes, 100_000_000) || value.minutes === null || !Array.isArray(value.prints) || value.prints.length > most) return null;
  const prints: PrintRecord[] = [];
  const seen = new Set<string>();
  for (const one of value.prints) {
    const record = readRecord(one);
    if (record === null || seen.has(record.id)) return null;
    seen.add(record.id);
    prints.push(record);
  }
  return { v: 1, minutes: value.minutes, prints };
}

function loadedOf(view: PrinterView): PrintRecord["loaded"] {
  if (view.external?.active === true) return { type: view.external.type, colour: view.external.colour };
  for (const unit of view.ams) for (const tray of unit.trays) if (tray.active && !tray.empty) return { type: tray.type, colour: tray.colour };
  return null;
}

function partWay(view: PrinterView): boolean {
  return view.state !== "preparing" && ((view.layer ?? 0) > 1 || (view.percent ?? 0) > 1);
}

export function printedMinutes(record: Pick<PrintRecord, "result" | "minutes" | "estimateMinutes" | "percent">): number {
  if (record.minutes !== null) return record.minutes;
  if (record.estimateMinutes === null) return 0;
  return record.result === "finished" ? record.estimateMinutes : Math.round((record.estimateMinutes * (record.percent ?? 0)) / 100);
}

function busyState(state: PrinterView["state"]): boolean {
  return state === "preparing" || state === "printing" || state === "paused";
}

export function createPrintHistory(options: HistoryOptions): Prints {
  const now = options.now ?? (() => Date.now());
  const save = options.save ?? saveAtomically;
  const file = join(options.dir, historyName);
  const most = options.most ?? mostPrints;
  const starts = new Set<Listener<[PrintRecord]>>();
  const layerSteps = new Set<Listener<[PrintRecord, number]>>();
  const ends = new Set<Listener<[PrintRecord]>>();
  let prints: PrintRecord[] = [];
  let minutes = 0;
  let running: PrintRecord | null = null;
  let ended: PrintRecord | null = null;
  let loaded = false;
  let bad = false;
  let preparing = false;
  let openedAt: number | null = null;
  let first = true;
  let seq = Math.floor(now() / 1000);
  let news: PrintNewsItem[] = [];
  let turn: Promise<unknown> = Promise.resolve();

  function inTurn<T>(work: () => Promise<T>): Promise<T> {
    const next = turn.then(work, work);
    turn = next.catch(() => undefined);
    return next;
  }

  function tell<T extends unknown[]>(listeners: Set<Listener<T>>, ...args: T): void {
    for (const listener of [...listeners]) {
      try {
        listener(...args);
      } catch {
        options.log?.("a listener failed");
      }
    }
  }

  async function write(next: HistoryFile): Promise<void> {
    await mkdir(options.dir, { recursive: true, mode: 0o700 });
    await save(file, `${JSON.stringify(next)}\n`);
  }

  async function persist(): Promise<void> {
    if (bad) return;
    const dropped = prints.length > most ? prints.slice(most) : [];
    prints = prints.slice(0, most);
    try {
      await write({ v: 1, minutes, prints });
    } catch {
      options.log?.("not kept");
    }
    for (const one of dropped) await options.frames.remove(one.id).catch(() => false);
  }

  function open(view: PrinterView, at: number): void {
    const record: PrintRecord = { id: (options.newId ?? (() => randomBytes(6).toString("hex")))(), name: view.name ?? view.file, title: null, plate: null, startedAt: new Date(at).toISOString(), endedAt: null, result: "running", minutes: null, layer: view.layer, layers: view.layers, percent: view.percent, estimateMinutes: null, grams: null, filaments: [], loaded: loadedOf(view), errors: [], frame: false, hot: false, energyWh: null, pencePerKwh: null, filamentPence: null, ...(partWay(view) ? { joined: true as const } : {}) };
    if (!frameIdPattern.test(record.id)) return;
    running = record;
    preparing = view.state === "preparing";
    openedAt = at;
    ended = null;
    prints = [record, ...prints];
    void describe(record).finally(() => tell(starts, { ...record }));
  }

  function describe(record: PrintRecord): Promise<void> {
    return inTurn(async () => {
      const facts = await options.sliced?.(record.name).catch(() => null);
      Object.assign(record, { title: facts?.title ?? null, plate: facts?.plate ?? null, estimateMinutes: facts?.minutes ?? null, grams: facts?.grams ?? null, filaments: facts?.filaments.slice(0, mostFilaments) ?? [] });
      await persist();
    });
  }

  function close(record: PrintRecord, result: PastResult, view: PrinterView | null, at: number, sure: boolean, jpeg: Buffer | null): void {
    record.result = result;
    record.endedAt = new Date(at).toISOString();
    if (!sure) record.unseenEnd = true;
    record.minutes = sure && record.joined !== true ? Math.min(mostMinutes, Math.max(0, Math.round((at - Date.parse(record.startedAt)) / 60_000))) : null;
    if (view !== null) {
      record.layer = view.layer ?? record.layer;
      record.layers = view.layers ?? record.layers;
      record.percent = view.percent ?? record.percent;
      record.errors = shownFaults(view.errors).filter((fault) => fault.level !== "info").slice(0, mostFaultsKept).map((fault) => ({ code: fault.code, text: fault.text.slice(0, mostFaultText) }));
      record.hot = (view.nozzle.target ?? 0) > 0 || (view.bed.target ?? 0) > 0;
    }
    running = null;
    ended = record;
    minutes += printedMinutes(record);
    if (sure && (result === "finished" || result === "failed")) news = [...news, { seq: ++seq, kind: result, name: record.name, minutes: record.minutes, at: record.endedAt }].slice(-newsKept);
    void inTurn(async () => {
      if (jpeg !== null) record.frame = (await options.frames.keep(record.id, jpeg, at).catch(() => null)) !== null;
      await persist();
    }).finally(() => tell(ends, { ...record }));
  }

  return {
    async load() {
      await inTurn(async () => {
        try {
          let text: string | null = null;
          let unreadable = false;
          try {
            text = await readFile(file, "utf8");
          } catch (error) {
            unreadable = (error as NodeJS.ErrnoException).code !== "ENOENT";
          }
          const read = text === null ? null : readHistory(text, most);
          prints = read?.prints ?? [];
          minutes = read?.minutes ?? 0;
          const open = prints.filter((one) => one.result === "running");
          running = open[0] ?? null;
          for (const stale of open.slice(1)) Object.assign(stale, { result: "unknown", endedAt: new Date(now()).toISOString(), unseenEnd: true });
          ended = running === null ? (prints.find((one) => one.result !== "running") ?? null) : null;
          bad = unreadable || (text !== null && read === null);
          if (bad) options.log?.("unreadable");
        } finally {
          loaded = true;
        }
      });
    },
    watch(view, frame, watching = true) {
      if (!loaded || view === null || view.state === "unknown") return;
      const at = now();
      const busy = busyState(view.state);
      const done = view.state === "finished" || view.state === "failed";
      const name = view.name ?? view.file;
      const sure = !first && watching;
      first = false;
      if (running !== null) {
        const renamed = busy && name !== null && running.name !== null && name !== running.name && openedAt !== null && (preparing || at - openedAt < renameMs);
        if (renamed) {
          running.name = name;
          void describe(running);
        }
        const back = (was: number | null, is: number | null) => was !== null && is !== null && is < was;
        const again = busy && !sure && (back(running.percent, view.percent) || back(running.layer, view.layer));
        const same = !again && (renamed || name === null || running.name === null || name === running.name);
        if (busy && same) {
          preparing = preparing && view.state === "preparing";
          const before = running.layer;
          running.layers = view.layers ?? running.layers;
          running.percent = view.percent ?? running.percent;
          running.loaded = loadedOf(view) ?? running.loaded;
          if (view.layer !== null && view.layer !== before) {
            running.layer = view.layer;
            if (before === null || view.layer > before) tell(layerSteps, { ...running }, view.layer);
          }
          return;
        }
        if (done && same) return close(running, view.state === "finished" ? "finished" : stopped(view) ? "stopped" : "failed", view, at, sure, sure ? (frame?.() ?? null) : null);
        close(running, "unknown", null, at, false, null);
      }
      if (running === null) openedAt = null;
      if (busy && running === null) open(view, at);
    },
    settled: () => inTurn(async () => undefined),
    current: () => (running === null ? null : { ...running }),
    last: () => (ended === null ? null : { ...ended }),
    list: () =>
      inTurn(async () => {
        const have = await options.frames.ids().catch(() => new Set<string>());
        return prints.map((one) => ({ ...one, frame: one.frame && have.has(one.id) }));
      }),
    get: (id) =>
      inTurn(async () => {
        const found = frameIdPattern.test(id) ? prints.find((one) => one.id === id) : undefined;
        return found === undefined ? null : { ...found, frame: found.frame && (await options.frames.has(id)) !== null };
      }),
    note: (id, facts) =>
      inTurn(async () => {
        const found = frameIdPattern.test(id) ? prints.find((one) => one.id === id) : undefined;
        if (found === undefined || !paid(facts)) return false;
        for (const key of paidKeys) if (facts[key] !== undefined) found[key] = facts[key];
        await persist();
        return true;
      }),
    onStart(listener) {
      starts.add(listener);
      return () => void starts.delete(listener);
    },
    onLayer(listener) {
      layerSteps.add(listener);
      return () => void layerSteps.delete(listener);
    },
    onEnd(listener) {
      ends.add(listener);
      return () => void ends.delete(listener);
    },
    hours: () => Math.round((minutes / 60) * 10) / 10,
    news: (after) => {
      let quiet = false;
      try {
        quiet = options.quiet?.() === true;
      } catch {
        quiet = false;
      }
      return { seq, quiet, news: news.filter((one) => one.seq > after) };
    },
    kept: () => inTurn(async () => ({ items: prints.length, oldest: prints.reduce<string | null>((least, one) => (least === null || one.startedAt < least ? one.startedAt : least), null) })),
    damaged: () => bad,
    forget: () =>
      inTurn(async () => {
        const gone = new Set(prints.filter((one) => one !== running));
        const left = prints.filter((one) => !gone.has(one));
        if (left.length === 0) await rm(file, { force: true });
        else await write({ v: 1, minutes: 0, prints: left });
        bad = false;
        prints = prints.filter((one) => !gone.has(one));
        minutes = 0;
        ended = null;
        news = [];
        const problems: unknown[] = [];
        for (const id of await options.frames.ids()) if (!prints.some((one) => one.id === id)) await options.frames.store.remove(frameFileOf(id)).catch((error: unknown) => problems.push(error));
        if (problems.length > 0) throw new Error("some of the past prints' pictures couldn't be deleted");
      }),
  };
}
