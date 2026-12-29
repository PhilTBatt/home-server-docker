import { randomBytes } from "node:crypto";
import { mkdir, readFile, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import { cleanJpeg } from "../notebook/jpeg.js";
import type { PrintCost } from "../printer/cost.js";
import { createFileStore, type FileStore } from "../workshop/files.js";
import { unseenCharacters } from "../../unseen.js";
import { isSettings, type PrintSettings } from "./sliced-file.js";

export type Worked = "yes" | "partly" | "no";
export type LogResult = "finished" | "failed" | "stopped" | "unknown";
export type LogFilament = { type: string | null; colour: string | null; hex: string | null; brand: string | null; spool: string | null };
export type LogPrint = { id: string; name: string | null; plate: number | null; result: LogResult; minutes: number | null; grams: number | null; filament: LogFilament; settings: PrintSettings | null; cost: PrintCost | null };
export type PrintLater = { filament?: LogFilament; cost?: PrintCost };
export type LogModel = { kind: "library" | "list"; id: string; title: string; by: "name" | "hand" };
export type LogEntry = { id: string; kind: "print" | "build"; at: string; title: string; own: boolean; print: LogPrint | null; guide: string | null; model: LogModel | null; tag: string | null; notes: string; worked: Worked | null; wrong: string[]; photos: string[] };
export type LogFile = { v: 1; entries: LogEntry[] };
export type LogEdit = { title?: string; tag?: string | null; notes?: string; worked?: Worked | null; wrong?: string[]; model?: LogModel | null };
export type LogResultOf<T> = { ok: true; value: T } | { ok: false; why: "damaged" | "full" | "none" | "not kept" | "not a photo" | "too many photos" };
export type WorkshopLog = {
  load(): Promise<void>;
  damaged(): boolean;
  entries(): LogEntry[];
  get(id: string): LogEntry | null;
  addPrint(print: LogPrint, title: string | null, model: LogModel | null, at: string): Promise<LogResultOf<LogEntry>>;
  settle(print: string, later: PrintLater): Promise<LogResultOf<LogEntry>>;
  addBuild(title: string, guide: string | null, at: string): Promise<LogResultOf<LogEntry>>;
  edit(id: string, edit: LogEdit): Promise<LogResultOf<LogEntry>>;
  remove(id: string): Promise<LogResultOf<true>>;
  addPhoto(id: string, jpeg: Buffer, own?: string): Promise<LogResultOf<{ photo: string; entry: LogEntry }>>;
  photo(photo: string): Promise<Buffer | null>;
  removePhoto(id: string, photo: string): Promise<LogResultOf<LogEntry>>;
  kept(): Promise<{ items: number; photos: number; bytes: number; oldest: string | null }>;
  forget(): Promise<void>;
  settled(): Promise<void>;
};
export type LogOptions = { dir: string; now?: () => number; newId?: () => string; save?: (file: string, text: string) => Promise<void>; log?: (event: string) => void };

export const logFileName = "workshop-log.json";
export const photosFolder = "workshop-log-photos";
export const mostEntries = 1000;
export const mostEntryPhotos = 6;
export const mostPhotoBytes = 2 * 1024 * 1024;
export const mostPhotosBytes = 1024 * 1024 * 1024;
export const mostTitle = 80;
export const mostTag = 30;
export const mostNotes = 600;
export const entryPattern = /^[0-9a-f]{12}$/;
export const photoPattern = /^[0-9a-f]{12}-[0-9a-f]{8}$/;
export const tagPattern = /^[a-z0-9][a-z0-9 -]{0,29}$/;
export const wrongChoices: readonly string[] = ["didn't stick", "warped", "stringing", "layer shift", "supports", "spaghetti", "blobs", "weak", "wrong size", "ran out", "clogged", "wiring", "code", "a part", "other"];
const results: readonly string[] = ["finished", "failed", "stopped", "unknown"];
const workedWords: readonly string[] = ["yes", "partly", "no"];

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function time(value: unknown): value is string {
  return typeof value === "string" && value.length <= 30 && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
}

export function tidied(value: unknown, most: number, lines = false): string | null {
  if (typeof value !== "string" || value.length > 4000) return null;
  const one = (text: string): string => text.replace(unseenCharacters, " ").replace(/\s+/g, " ").trim();
  const flat = lines ? value.replace(/\r\n?/g, "\n").split("\n").map(one).join("\n").replace(/\n{3,}/g, "\n\n").trim() : one(value);
  return [...flat].slice(0, most).join("").trim();
}

function words(value: unknown, most: number): value is string {
  return typeof value === "string" && value !== "" && tidied(value, most) === value;
}

function wordsOrNone(value: unknown, most: number): value is string | null {
  return value === null || words(value, most);
}

function count(value: unknown, most: number, whole: boolean): value is number | null {
  return value === null || (typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= most && (!whole || Number.isInteger(value)));
}

export function tagOf(value: unknown): string | null {
  const flat = tidied(value, 200);
  if (flat === null) return null;
  const plain = flat.toLowerCase().replace(/[^a-z0-9 -]+/g, " ").replace(/\s+/g, " ").trim().slice(0, mostTag).trim();
  return tagPattern.test(plain) ? plain : null;
}

export function suggestTag(title: string): string | null {
  const plain = title.toLowerCase().replace(/\.(gcode\.)?3mf$|\.stl$|\.gcode$/g, "").replace(/[_.]+/g, " ").replace(/[^a-z0-9 -]+/g, " ");
  const kept = plain.split(/[ -]+/).filter((word) => word !== "" && !/^(v?\d+([a-z])?|final|copy|new|plate|remix|the|a|an|for|of|my)$/.test(word));
  return tagOf(kept.slice(0, 3).join(" "));
}

export function readModel(value: unknown): LogModel | null {
  if (!isObject(value) || Object.keys(value).length !== 4 || (value.kind !== "library" && value.kind !== "list") || typeof value.id !== "string" || !/^[0-9a-f]{8}$/.test(value.id) || !words(value.title, mostTitle) || (value.by !== "name" && value.by !== "hand")) return null;
  return { kind: value.kind, id: value.id, title: value.title, by: value.by };
}

function isCost(value: unknown): value is PrintCost {
  return isObject(value) && Object.keys(value).length === 5 && count(value.energyWh, 1_000_000, false) && count(value.pencePerKwh, 500, false) && count(value.electricityPence, 1_000_000, false) && count(value.filamentPence, 1_000_000, false) && count(value.totalPence, 2_000_000, false);
}

function readPrint(value: unknown): LogPrint | null {
  if (!isObject(value) || Object.keys(value).length !== 9 || typeof value.id !== "string" || !entryPattern.test(value.id) || !wordsOrNone(value.name, 100) || !count(value.plate, 36, true) || typeof value.result !== "string" || !results.includes(value.result)) return null;
  const filament = value.filament;
  if (!count(value.minutes, 100_000, true) || !count(value.grams, 100_000, false) || !isObject(filament) || Object.keys(filament).length !== 5 || !(value.settings === null || isSettings(value.settings)) || !(value.cost === null || isCost(value.cost))) return null;
  if (!wordsOrNone(filament.type, 24) || !wordsOrNone(filament.colour, 40) || !(filament.hex === null || (typeof filament.hex === "string" && /^#[0-9A-F]{6}$/.test(filament.hex))) || !wordsOrNone(filament.brand, 40) || !(filament.spool === null || (typeof filament.spool === "string" && /^[0-9a-f]{8}$/.test(filament.spool)))) return null;
  return { id: value.id, name: value.name, plate: value.plate, result: value.result as LogResult, minutes: value.minutes, grams: value.grams, filament: { type: filament.type, colour: filament.colour, hex: filament.hex, brand: filament.brand, spool: filament.spool }, settings: value.settings === null ? null : { ...(value.settings as PrintSettings) }, cost: value.cost === null ? null : { ...value.cost } };
}

export function readEntry(value: unknown): LogEntry | null {
  if (!isObject(value) || Object.keys(value).length !== 13) return null;
  const { id, kind, at, title, own, guide, tag, notes, worked, wrong, photos } = value;
  if (typeof id !== "string" || !entryPattern.test(id) || (kind !== "print" && kind !== "build") || !time(at) || !words(title, mostTitle) || typeof own !== "boolean") return null;
  const print = value.print === null ? null : readPrint(value.print);
  const model = value.model === null ? null : readModel(value.model);
  if ((value.print !== null && print === null) || (value.model !== null && model === null) || (kind === "print") !== (print !== null)) return null;
  if (!(guide === null || (typeof guide === "string" && /^[a-z0-9-]{1,40}$/.test(guide))) || !(tag === null || (typeof tag === "string" && tagPattern.test(tag))) || typeof notes !== "string" || tidied(notes, mostNotes, true) !== notes) return null;
  if (!(worked === null || (typeof worked === "string" && workedWords.includes(worked))) || !Array.isArray(wrong) || wrong.length > wrongChoices.length || !wrong.every((one) => typeof one === "string" && wrongChoices.includes(one)) || new Set(wrong).size !== wrong.length) return null;
  if (!Array.isArray(photos) || photos.length > mostEntryPhotos || !photos.every((one) => typeof one === "string" && photoPattern.test(one) && one.startsWith(`${id}-`)) || new Set(photos).size !== photos.length) return null;
  return { id, kind, at, title, own, print, guide, model, tag, notes, worked: worked as Worked | null, wrong: [...(wrong as string[])], photos: [...(photos as string[])] };
}

export function readLog(text: string): LogFile | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(value) || Object.keys(value).length !== 2 || value.v !== 1 || !Array.isArray(value.entries) || value.entries.length > mostEntries) return null;
  const entries: LogEntry[] = [];
  const ids = new Set<string>();
  for (const one of value.entries) {
    const entry = readEntry(one);
    if (entry === null || ids.has(entry.id)) return null;
    ids.add(entry.id);
    entries.push(entry);
  }
  return { v: 1, entries };
}

export function readEdit(value: unknown): LogEdit | null {
  if (!isObject(value) || Object.keys(value).length === 0 || Object.keys(value).some((key) => !["title", "tag", "notes", "worked", "wrong", "model"].includes(key))) return null;
  const edit: LogEdit = {};
  if (value.title !== undefined) {
    const title = tidied(value.title, mostTitle);
    if (title === null || title === "") return null;
    edit.title = title;
  }
  if (value.tag !== undefined) {
    if (value.tag === null || value.tag === "") edit.tag = null;
    else {
      const tag = tagOf(value.tag);
      if (tag === null) return null;
      edit.tag = tag;
    }
  }
  if (value.notes !== undefined) {
    const notes = tidied(value.notes, mostNotes, true);
    if (notes === null || (typeof value.notes === "string" && [...value.notes].length > mostNotes * 2)) return null;
    edit.notes = notes;
  }
  if (value.worked !== undefined) {
    if (!(value.worked === null || (typeof value.worked === "string" && workedWords.includes(value.worked)))) return null;
    edit.worked = value.worked as Worked | null;
  }
  if (value.wrong !== undefined) {
    if (!Array.isArray(value.wrong) || value.wrong.length > wrongChoices.length || !value.wrong.every((one) => typeof one === "string" && wrongChoices.includes(one))) return null;
    edit.wrong = wrongChoices.filter((one) => (value.wrong as string[]).includes(one));
  }
  if (value.model !== undefined) {
    if (value.model === null) edit.model = null;
    else {
      const sent = isObject(value.model) ? readModel({ ...value.model, title: tidied(value.model.title, mostTitle), by: "hand" }) : null;
      if (sent === null) return null;
      edit.model = sent;
    }
  }
  return edit;
}

export function createWorkshopLog(options: LogOptions): WorkshopLog {
  const now = options.now ?? (() => Date.now());
  const save = options.save ?? saveAtomically;
  const file = join(options.dir, logFileName);
  const photos: FileStore = createFileStore({ dir: join(options.dir, photosFolder), mostBytes: mostPhotosBytes, mostFiles: mostEntries * mostEntryPhotos, mostFileBytes: mostPhotoBytes, now: () => new Date(now()) });
  let kept: LogFile = { v: 1, entries: [] };
  let loaded = false;
  let bad = false;
  let turn: Promise<unknown> = Promise.resolve();

  function inTurn<T>(work: () => Promise<T>): Promise<T> {
    const next = turn.then(work, work);
    turn = next.catch(() => undefined);
    return next;
  }

  function copy(entry: LogEntry): LogEntry {
    return { ...entry, print: entry.print === null ? null : { ...entry.print, filament: { ...entry.print.filament }, settings: entry.print.settings === null ? null : { ...entry.print.settings }, cost: entry.print.cost === null ? null : { ...entry.print.cost } }, model: entry.model === null ? null : { ...entry.model }, wrong: [...entry.wrong], photos: [...entry.photos] };
  }

  function newId(taken: (id: string) => boolean, bytes: number): string {
    let id = bytes === 6 && options.newId !== undefined ? options.newId() : randomBytes(bytes).toString("hex");
    while (id.length !== bytes * 2 || !/^[0-9a-f]+$/.test(id) || taken(id)) id = randomBytes(bytes).toString("hex");
    return id;
  }

  async function persist(next: LogFile): Promise<boolean> {
    try {
      await mkdir(dirname(file), { recursive: true, mode: 0o700 });
      await save(file, `${JSON.stringify(next)}\n`);
    } catch {
      options.log?.("not kept");
      return false;
    }
    kept = next;
    return true;
  }

  function change<T>(work: (entries: LogEntry[]) => Promise<{ entries: LogEntry[]; value: T; after?: () => Promise<unknown> } | Exclude<LogResultOf<T>, { ok: true }>["why"]>): Promise<LogResultOf<T>> {
    return inTurn(async () => {
      if (!loaded || bad) return { ok: false, why: "damaged" };
      const made = await work(kept.entries.map(copy));
      if (typeof made === "string") return { ok: false, why: made };
      if (!(await persist({ v: 1, entries: made.entries }))) return { ok: false, why: "not kept" };
      await made.after?.().catch(() => undefined);
      return { ok: true, value: made.value };
    });
  }

  function added(entries: LogEntry[], entry: LogEntry): { entries: LogEntry[]; value: LogEntry; after: () => Promise<unknown> } {
    const all = [entry, ...entries];
    const dropped = all.slice(mostEntries);
    return { entries: all.slice(0, mostEntries), value: copy(entry), after: async () => Promise.all(dropped.flatMap((one) => one.photos.map((photo) => photos.remove(`${photo}.jpg`).catch(() => false)))) };
  }

  return {
    async load() {
      await inTurn(async () => {
        let text: string | null = null;
        try {
          text = await readFile(file, "utf8");
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== "ENOENT") bad = true;
        }
        const read = text === null ? null : readLog(text);
        if (text !== null && read === null) bad = true;
        if (bad) options.log?.("unreadable");
        if (read !== null) kept = read;
        loaded = true;
      });
    },
    damaged: () => bad,
    entries: () => kept.entries.map(copy),
    get: (id) => {
      const found = entryPattern.test(id) ? kept.entries.find((one) => one.id === id) : undefined;
      return found === undefined ? null : copy(found);
    },
    addPrint: (print, title, model, at) =>
      change(async (entries) => {
        if (entries.some((one) => one.print?.id === print.id)) return "none";
        const shown = tidied(title ?? print.name ?? "", mostTitle);
        const entry = readEntry({ id: newId((id) => entries.some((one) => one.id === id), 6), kind: "print", at, title: shown === null || shown === "" ? "A print" : shown, own: shown === null || shown === "", print, guide: null, model, tag: null, notes: "", worked: null, wrong: [], photos: [] });
        return entry === null ? "none" : added(entries, entry);
      }),
    settle: (print, later) =>
      change(async (entries) => {
        const entry = entries.find((one) => one.print?.id === print);
        if (entry === undefined || entry.print === null) return "none";
        entry.print = { ...entry.print, ...later };
        return readEntry(entry) === null ? "none" : { entries, value: copy(entry) };
      }),
    addBuild: (title, guide, at) =>
      change(async (entries) => {
        const shown = tidied(title, mostTitle);
        const entry = readEntry({ id: newId((id) => entries.some((one) => one.id === id), 6), kind: "build", at, title: shown, own: true, print: null, guide, model: null, tag: null, notes: "", worked: null, wrong: [], photos: [] });
        return entry === null ? "none" : added(entries, entry);
      }),
    edit: (id, edit) =>
      change(async (entries) => {
        const entry = entries.find((one) => one.id === id);
        if (entry === undefined) return "none";
        if (edit.title !== undefined && edit.title !== entry.title) Object.assign(entry, { title: edit.title, own: true });
        if (edit.tag !== undefined) entry.tag = edit.tag;
        if (edit.notes !== undefined) entry.notes = edit.notes;
        if (edit.worked !== undefined) entry.worked = edit.worked;
        if (edit.wrong !== undefined) entry.wrong = edit.wrong;
        if (edit.model !== undefined) entry.model = edit.model;
        if (entry.worked === "yes" || entry.worked === null) entry.wrong = [];
        return readEntry(entry) === null ? "none" : { entries, value: copy(entry) };
      }),
    remove: (id) =>
      change(async (entries) => {
        const entry = entries.find((one) => one.id === id);
        if (entry === undefined) return "none";
        return { entries: entries.filter((one) => one.id !== id), value: true as const, after: async () => Promise.all(entry.photos.map((photo) => photos.remove(`${photo}.jpg`).catch(() => false))) };
      }),
    addPhoto: (id, jpeg, own) =>
      change(async (entries) => {
        const entry = entries.find((one) => one.id === id);
        if (entry === undefined) return "none";
        const mine = own === undefined ? undefined : `${id}-${own}`;
        if (mine !== undefined && entry.photos.includes(mine)) return { entries, value: { photo: mine, entry: copy(entry) } };
        if (entry.photos.length >= mostEntryPhotos) return "too many photos";
        const clean = jpeg.length > mostPhotoBytes ? null : cleanJpeg(jpeg);
        if (clean === null) return "not a photo";
        if ((await photos.bytes().catch(() => mostPhotosBytes)) + clean.bytes.length > mostPhotosBytes) return "full";
        const photo = mine ?? `${id}-${newId((part) => entry.photos.includes(`${id}-${part}`), 4)}`;
        try {
          await photos.put(`${photo}.jpg`, clean.bytes, new Set(entries.flatMap((one) => one.photos.map((each) => `${each}.jpg`))));
        } catch {
          return "not kept";
        }
        entry.photos = [...entry.photos, photo];
        return { entries, value: { photo, entry: copy(entry) } };
      }),
    photo: async (photo) => (photoPattern.test(photo) && kept.entries.some((one) => one.photos.includes(photo)) ? photos.read(`${photo}.jpg`).catch(() => null) : null),
    removePhoto: (id, photo) =>
      change(async (entries) => {
        const entry = entries.find((one) => one.id === id);
        if (entry === undefined || !entry.photos.includes(photo)) return "none";
        entry.photos = entry.photos.filter((one) => one !== photo);
        return { entries, value: copy(entry), after: () => photos.remove(`${photo}.jpg`) };
      }),
    kept: async () => ({ items: kept.entries.length, photos: kept.entries.reduce((sum, one) => sum + one.photos.length, 0), bytes: await photos.bytes().catch(() => 0), oldest: kept.entries.reduce<string | null>((least, one) => (least === null || one.at < least ? one.at : least), null) }),
    forget: () =>
      inTurn(async () => {
        const problems: unknown[] = [];
        const listed = await photos.list().catch((error: unknown) => {
          problems.push(error);
          return [];
        });
        for (const one of listed) await photos.remove(one.name).catch((error: unknown) => problems.push(error));
        await rm(file, { force: true });
        kept = { v: 1, entries: [] };
        bad = false;
        loaded = true;
        if (problems.length > 0) throw new Error("some of the workshop log's photos couldn't be deleted");
      }),
    settled: () => inTurn(async () => undefined),
  };
}
