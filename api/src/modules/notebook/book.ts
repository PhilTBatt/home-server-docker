import { randomBytes } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import { cleanJpeg } from "./jpeg.js";

export const notebookKinds = ["board", "print", "simulation", "experiment"] as const;
export type NotebookKind = (typeof notebookKinds)[number];
export type NotebookEntry = { id: string; kind: NotebookKind; title: string; notes: string; at: string; photos: string[]; sentAt: string | null };
export type NotebookDraft = { kind: NotebookKind; title: string; notes: string };
export type NotebookNote = (facts: Record<string, string | number>, line: string) => void;

export const notebookFolder = "/data/notebook";
export const mostEntries = 1000;
export const mostPhotosEach = 6;
export const mostTitle = 80;
export const mostNotes = 4000;
export const mostQuery = 100;
export const mostQueryWords = 8;
export const mostMatches = 20;
export const notebookFileMostBytes = 8 * 1024 * 1024;

const entryIdPattern = /^[0-9a-f]{12}$/;
const photoIdPattern = /^[0-9a-f]{16}$/;
const atPattern = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
const titleBad = /[\u0000-\u001F\u007F\u2028\u2029\u202A-\u202E\u2066-\u2069]/;
const notesBad = /[\u0000-\u0008\u000B-\u001F\u007F\u2028\u2029\u202A-\u202E\u2066-\u2069]/;

export class NotebookFileBad extends Error {
  constructor() {
    super("the lab notebook's file is bad");
  }
}

export class NotebookRefused extends Error {
  constructor(readonly why: "full" | "no entry" | "too many photos" | "not a photo") {
    super(why);
  }
}

export function isEntryId(value: unknown): value is string {
  return typeof value === "string" && entryIdPattern.test(value);
}

export function isPhotoId(value: unknown): value is string {
  return typeof value === "string" && photoIdPattern.test(value);
}

export function isNotebookKind(value: unknown): value is NotebookKind {
  return typeof value === "string" && (notebookKinds as readonly string[]).includes(value);
}

export function readTitle(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const title = value.trim();
  return title.length >= 1 && title.length <= mostTitle && !titleBad.test(title) ? title : null;
}

export function readNotes(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const notes = value.replace(/\r\n?/g, "\n").trim();
  return notes.length <= mostNotes && !notesBad.test(notes) ? notes : null;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isTime(value: unknown): value is string {
  return typeof value === "string" && atPattern.test(value) && Number.isFinite(Date.parse(value));
}

export function readEntry(value: unknown): NotebookEntry | null {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "at,id,kind,notes,photos,sentAt,title") return null;
  const title = readTitle(value.title);
  const notes = readNotes(value.notes);
  if (!isEntryId(value.id) || !isNotebookKind(value.kind) || title === null || notes === null || !isTime(value.at)) return null;
  if (!Array.isArray(value.photos) || value.photos.length > mostPhotosEach || !value.photos.every(isPhotoId)) return null;
  if (value.sentAt !== null && !isTime(value.sentAt)) return null;
  return { id: value.id, kind: value.kind, title, notes, at: value.at, photos: [...value.photos], sentAt: value.sentAt };
}

export function readNotebookFile(text: string): NotebookEntry[] | null {
  if (text.length > notebookFileMostBytes) return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(value) || Object.keys(value).join(",") !== "entries" || !Array.isArray(value.entries) || value.entries.length > mostEntries) return null;
  const entries: NotebookEntry[] = [];
  const ids = new Set<string>();
  for (const one of value.entries) {
    const entry = readEntry(one);
    if (entry === null || ids.has(entry.id)) return null;
    ids.add(entry.id);
    entries.push(entry);
  }
  return entries.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

export function searchWords(query: string): string[] {
  const words = query
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word !== "");
  return [...new Set(words)].slice(0, mostQueryWords);
}

function folded(text: string): string {
  return text.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

export function entryMatches(entry: NotebookEntry, words: readonly string[]): boolean {
  const text = folded(`${entry.kind} ${entry.title} ${entry.notes}`);
  return words.every((word) => text.includes(word));
}

export function searchEntries(entries: readonly NotebookEntry[], query: string, kind?: NotebookKind): { matches: NotebookEntry[]; more: number } {
  const words = searchWords(query);
  const found = [...entries]
    .reverse()
    .filter((entry) => kind === undefined || entry.kind === kind)
    .filter((entry) => entryMatches(entry, words));
  return { matches: found.slice(0, mostMatches), more: Math.max(0, found.length - mostMatches) };
}

export type Notebook = {
  list(): Promise<NotebookEntry[]>;
  get(id: string): Promise<NotebookEntry | null>;
  add(draft: NotebookDraft, at: Date, own?: string): Promise<NotebookEntry>;
  addPhoto(id: string, bytes: Buffer, own?: string): Promise<{ photo: string; entry: NotebookEntry; dropped: number }>;
  photo(photo: string): Promise<Buffer | null>;
  sent(id: string, at: Date): Promise<NotebookEntry>;
  edit(id: string, words: { title?: string; notes?: string }): Promise<NotebookEntry>;
  removePhoto(id: string, photo: string): Promise<NotebookEntry>;
  remove(id: string): Promise<boolean>;
  damaged(): Promise<boolean>;
};

export function createNotebook(options: { folder?: string; note?: NotebookNote; makeId?: (bytes: number) => string } = {}): Notebook {
  const folder = options.folder ?? notebookFolder;
  const file = join(folder, "entries.json");
  const photos = join(folder, "photos");
  const makeId = options.makeId ?? ((bytes: number) => randomBytes(bytes).toString("hex"));
  let entries: NotebookEntry[] | null = null;
  let bad = false;
  let queue: Promise<unknown> = Promise.resolve();
  const loaded = async (): Promise<NotebookEntry[]> => {
    if (entries !== null) return entries;
    let text: string | null = null;
    let unreadable = false;
    try {
      text = await readFile(file, "utf8");
    } catch (error) {
      unreadable = (error as NodeJS.ErrnoException).code !== "ENOENT";
    }
    const read = text === null ? [] : readNotebookFile(text);
    if (unreadable || read === null) {
      if (!bad) options.note?.({ event: unreadable ? "unreadable" : "bad file" }, "the lab notebook's file couldn't be read, so it shows empty and saves nothing until it's fixed");
      bad = true;
      return [];
    }
    bad = false;
    entries = read;
    return entries;
  };
  const writable = async (): Promise<NotebookEntry[]> => {
    const now = await loaded();
    if (bad) throw new NotebookFileBad();
    return now;
  };
  const save = async (next: NotebookEntry[]) => {
    await mkdir(folder, { recursive: true, mode: 0o700 });
    await saveAtomically(file, `${JSON.stringify({ entries: next })}\n`);
    entries = next;
  };
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };
  return {
    list: () => inTurn(async () => [...(await loaded())].reverse()),
    get: (id) => inTurn(async () => (await loaded()).find((entry) => entry.id === id) ?? null),
    add: (draft, at, own) =>
      inTurn(async () => {
        const before = await writable();
        const mine = own === undefined ? undefined : before.find((entry) => entry.id === own);
        if (mine !== undefined) {
          const again: NotebookEntry = { ...mine, kind: draft.kind, title: draft.title, notes: draft.notes };
          await save(before.map((entry) => (entry.id === own ? again : entry)));
          return again;
        }
        if (before.length >= mostEntries) throw new NotebookRefused("full");
        let id = own ?? makeId(6);
        while (before.some((entry) => entry.id === id)) id = makeId(6);
        const entry: NotebookEntry = { id, kind: draft.kind, title: draft.title, notes: draft.notes, at: at.toISOString(), photos: [], sentAt: null };
        await save([...before, entry]);
        return entry;
      }),
    addPhoto: (id, bytes, own) =>
      inTurn(async () => {
        const before = await writable();
        const entry = before.find((one) => one.id === id);
        if (entry === undefined) throw new NotebookRefused("no entry");
        if (own !== undefined && entry.photos.includes(own)) return { photo: own, entry, dropped: 0 };
        if (entry.photos.length >= mostPhotosEach) throw new NotebookRefused("too many photos");
        const clean = cleanJpeg(bytes);
        if (clean === null) throw new NotebookRefused("not a photo");
        const photo = own === undefined || before.some((one) => one.photos.includes(own)) ? makeId(8) : own;
        await mkdir(photos, { recursive: true, mode: 0o700 });
        if (photo === own) await rm(join(photos, `${photo}.jpg`), { force: true });
        await writeFile(join(photos, `${photo}.jpg`), clean.bytes, { flag: "wx", mode: 0o600 });
        const changed: NotebookEntry = { ...entry, photos: [...entry.photos, photo] };
        try {
          await save(before.map((one) => (one.id === id ? changed : one)));
        } catch (error) {
          await rm(join(photos, `${photo}.jpg`), { force: true });
          throw error;
        }
        return { photo, entry: changed, dropped: clean.dropped };
      }),
    photo: (photo) =>
      inTurn(async () => {
        if (!isPhotoId(photo) || !(await loaded()).some((entry) => entry.photos.includes(photo))) return null;
        return readFile(join(photos, `${photo}.jpg`)).catch(() => null);
      }),
    sent: (id, at) =>
      inTurn(async () => {
        const before = await writable();
        const entry = before.find((one) => one.id === id);
        if (entry === undefined) throw new NotebookRefused("no entry");
        const changed: NotebookEntry = { ...entry, sentAt: at.toISOString() };
        await save(before.map((one) => (one.id === id ? changed : one)));
        return changed;
      }),
    edit: (id, words) =>
      inTurn(async () => {
        const before = await writable();
        const entry = before.find((one) => one.id === id);
        if (entry === undefined) throw new NotebookRefused("no entry");
        const changed: NotebookEntry = { ...entry, ...words };
        await save(before.map((one) => (one.id === id ? changed : one)));
        return changed;
      }),
    removePhoto: (id, photo) =>
      inTurn(async () => {
        const before = await writable();
        const entry = before.find((one) => one.id === id);
        if (entry === undefined || !entry.photos.includes(photo)) throw new NotebookRefused("no entry");
        const changed: NotebookEntry = { ...entry, photos: entry.photos.filter((one) => one !== photo) };
        await save(before.map((one) => (one.id === id ? changed : one)));
        await rm(join(photos, `${photo}.jpg`), { force: true });
        return changed;
      }),
    damaged: () =>
      inTurn(async () => {
        await loaded();
        return bad;
      }),
    remove: (id) =>
      inTurn(async () => {
        const before = await writable();
        const entry = before.find((one) => one.id === id);
        if (entry === undefined) return false;
        await save(before.filter((one) => one.id !== id));
        for (const photo of entry.photos) await rm(join(photos, `${photo}.jpg`), { force: true });
        return true;
      }),
  };
}
