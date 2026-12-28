import { randomBytes } from "node:crypto";
import { mkdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { sameBytes, sentLately } from "../../sent-again.js";
import { saveAtomically } from "../auth/sessions.js";
import { createFileStore, type FileStore, type StoredFile } from "../workshop/files.js";
import { mostFileName, sliced as slicedEnding } from "./commands.js";
import { checkPlate, mostFilaments, platePicture, readSliced, type Plate, type PlateCheck } from "./sliced.js";
import { printName } from "./state.js";

export type PrintFile = { id: string; title: string; sendAs: string; at: string; bytes: number; plates: Plate[]; own?: true };
export type Running = { id: string; plate: number; sendAs: string; at: string; picture?: boolean };
export type Taken = { ok: true; file: PrintFile } | { ok: false; line: string };
export type PrintFiles = {
  store: FileStore;
  newName(): string;
  taken(stored: StoredFile, title: unknown, own?: boolean): Promise<Taken>;
  receive(data: Buffer | AsyncIterable<Buffer | Uint8Array>, title: unknown): Promise<Taken>;
  list(): Promise<PrintFile[]>;
  damaged(): Promise<boolean>;
  get(id: string): Promise<PrintFile | null>;
  path(id: string): string;
  picture(id: string, plate: number): Promise<Buffer | null>;
  check(id: string, plate: number): Promise<PlateCheck | null>;
  remove(id: string): Promise<boolean>;
  running(): Promise<Running | null>;
  setRunning(running: Running | null): Promise<void>;
  lastRunning(): Running | null;
  keep(): ReadonlySet<string>;
  kept(): Promise<{ items: number; bytes: number; oldest: string | null }>;
  forget(): Promise<void>;
};
export type PrintFilesOptions = { dir: string; now?: () => Date; newId?: () => string; save?: (file: string, text: string) => Promise<void>; mostBytes?: number; mostFiles?: number; mostFileBytes?: number };

export const filesFolder = "files";
export const manifestName = "files.json";
export const mostFileBytes = 200 * 1024 * 1024;
export const mostBytes = 1024 * 1024 * 1024;
export const mostFiles = 20;
export const mostTitle = 80;
export const mostSendName = 40;
export const unlistedLeftMs = 60_000;
export const idPattern = /^[0-9a-f]{8}$/;
export const notKept = "The file couldn't be kept";
export const filesDamaged = "The hub can't read its list of sliced files, so none are shown, added or removed until Sliced files for the printer is forgotten on the privacy page or its file is put right";

type Manifest = { v: 1; files: PrintFile[]; running: Running | null };

export function fileNameOf(id: string): string {
  return `${id}${slicedEnding}`;
}

export function titleOf(value: unknown): string {
  const name = printName(typeof value === "string" ? value.replace(/\.gcode\.3mf$/i, "").replace(/\.3mf$/i, "") : null, mostTitle);
  return name ?? "Untitled print";
}

export function sendNameOf(title: string): string {
  const plain = title.normalize("NFKD").replace(/[^A-Za-z0-9_-]+/g, "_").replace(/_+/g, "_").replace(/^[_-]+|[_-]+$/g, "").slice(0, mostSendName).replace(/[_-]+$/g, "");
  const name = `${plain === "" ? "print" : plain}${slicedEnding}`;
  return name.length <= mostFileName ? name : `print${slicedEnding}`;
}

function isPlate(value: unknown): value is Plate {
  if (typeof value !== "object" || value === null) return false;
  const plate = value as Record<string, unknown>;
  const count = (one: unknown, most: number) => one === null || (typeof one === "number" && Number.isFinite(one) && one >= 0 && one <= most);
  if (typeof plate.plate !== "number" || !Number.isInteger(plate.plate) || plate.plate < 1 || plate.plate > 36 || !count(plate.minutes, 100_000) || !count(plate.grams, 100_000) || typeof plate.picture !== "boolean") return false;
  return Array.isArray(plate.filaments) && plate.filaments.length <= mostFilaments && plate.filaments.every((one) => typeof one === "object" && one !== null && typeof (one as Record<string, unknown>).id === "number" && ((one as Record<string, unknown>).type === null || typeof (one as Record<string, unknown>).type === "string") && ((one as Record<string, unknown>).colour === null || /^#[0-9A-F]{6}$/.test(String((one as Record<string, unknown>).colour))) && count((one as Record<string, unknown>).grams, 100_000));
}

function isFile(value: unknown): value is PrintFile {
  if (typeof value !== "object" || value === null) return false;
  const file = value as Record<string, unknown>;
  return typeof file.id === "string" && idPattern.test(file.id) && typeof file.title === "string" && file.title !== "" && file.title.length <= mostTitle * 2 && typeof file.sendAs === "string" && /^[A-Za-z0-9_-][A-Za-z0-9._-]{0,99}$/.test(file.sendAs) && typeof file.at === "string" && Number.isFinite(Date.parse(file.at)) && typeof file.bytes === "number" && file.bytes >= 0 && Array.isArray(file.plates) && file.plates.length >= 1 && file.plates.length <= 36 && file.plates.every(isPlate) && (file.own === undefined || file.own === true);
}

export function readManifest(text: string): Manifest | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null) return null;
  const manifest = value as Record<string, unknown>;
  if (manifest.v !== 1 || !Array.isArray(manifest.files) || manifest.files.length > 200 || !manifest.files.every(isFile)) return null;
  const running = manifest.running as Record<string, unknown> | null | undefined;
  const fine = running === null || running === undefined || (typeof running === "object" && typeof running.id === "string" && idPattern.test(running.id) && typeof running.plate === "number" && Number.isInteger(running.plate) && running.plate >= 1 && running.plate <= 36 && typeof running.sendAs === "string" && /^[A-Za-z0-9_-][A-Za-z0-9._-]{0,99}$/.test(running.sendAs) && typeof running.at === "string" && (running.picture === undefined || typeof running.picture === "boolean"));
  if (!fine) return null;
  return { v: 1, files: manifest.files as PrintFile[], running: (running ?? null) as Running | null };
}

export function createPrintFiles(options: PrintFilesOptions): PrintFiles {
  const now = options.now ?? (() => new Date());
  const save = options.save ?? saveAtomically;
  const folder = join(options.dir, filesFolder);
  const manifestFile = join(options.dir, manifestName);
  const store = createFileStore({ dir: folder, mostBytes: options.mostBytes ?? mostBytes, mostFiles: options.mostFiles ?? mostFiles, mostFileBytes: options.mostFileBytes ?? mostFileBytes, now });
  const newId = options.newId ?? (() => randomBytes(4).toString("hex"));
  let turn: Promise<unknown> = Promise.resolve();
  let runningName: string | null = null;
  let lastRunning: Running | null = null;
  let bad = false;

  function inTurn<T>(work: () => Promise<T>): Promise<T> {
    const next = turn.then(work, work);
    turn = next.catch(() => undefined);
    return next;
  }

  async function load(): Promise<Manifest> {
    let text: string | null = null;
    let unreadable = false;
    try {
      text = await readFile(manifestFile, "utf8");
    } catch (error) {
      unreadable = (error as NodeJS.ErrnoException).code !== "ENOENT";
    }
    const read = text === null ? null : readManifest(text);
    bad = unreadable || (text !== null && read === null);
    return read ?? { v: 1, files: [], running: null };
  }

  async function keepManifest(manifest: Manifest): Promise<void> {
    await mkdir(options.dir, { recursive: true, mode: 0o700 });
    await save(manifestFile, `${JSON.stringify(manifest)}\n`);
  }

  async function current(spare: string | null = null): Promise<Manifest> {
    const manifest = await load();
    if (bad) return manifest;
    const stored = await store.list();
    const there = new Set(stored.map((file) => file.name));
    const settled = now().getTime() - unlistedLeftMs;
    const files = manifest.files.filter((file) => there.has(fileNameOf(file.id)));
    const running = manifest.running !== null && files.some((file) => file.id === manifest.running?.id) ? manifest.running : null;
    runningName = running === null ? null : fileNameOf(running.id);
    lastRunning = running;
    for (const file of stored) if (file.name !== spare && Date.parse(file.at) <= settled && !files.some((one) => fileNameOf(one.id) === file.name)) await store.remove(file.name);
    if (files.length !== manifest.files.length || running !== manifest.running) await keepManifest({ v: 1, files, running });
    return { v: 1, files, running };
  }

  function taken(stored: StoredFile, title: unknown, own = false): Promise<Taken> {
    return inTurn(async () => {
      const id = stored.name.endsWith(slicedEnding) ? stored.name.slice(0, -slicedEnding.length) : "";
      if (!idPattern.test(id)) {
        await store.remove(stored.name).catch(() => false);
        return { ok: false, line: notKept };
      }
      const read = await readSliced(join(folder, stored.name));
      if (!read.ok) {
        await store.remove(stored.name).catch(() => false);
        return { ok: false, line: read.line };
      }
      const words = titleOf(title);
      const file: PrintFile = { id, title: words, sendAs: sendNameOf(words), at: stored.at, bytes: stored.bytes, plates: read.sliced.plates, ...(own ? { own: true as const } : {}) };
      try {
        const manifest = await current(stored.name);
        if (bad) {
          await store.remove(stored.name).catch(() => false);
          return { ok: false, line: filesDamaged };
        }
        for (const one of manifest.files) {
          if (one.id === id || one.title !== words || one.bytes !== stored.bytes || (one.own === true) !== own || !sentLately(one.at, Date.parse(stored.at))) continue;
          if (!(await sameBytes(join(folder, fileNameOf(one.id)), join(folder, stored.name)).catch(() => false))) continue;
          await store.remove(stored.name).catch(() => false);
          return { ok: true, file: one };
        }
        await keepManifest({ ...manifest, files: [file, ...manifest.files.filter((one) => one.id !== id)] });
      } catch {
        await store.remove(stored.name).catch(() => false);
        return { ok: false, line: notKept };
      }
      return { ok: true, file };
    });
  }

  const files: PrintFiles = {
    store,
    newName: () => fileNameOf(newId()),
    taken,
    async receive(data, title) {
      if (await files.damaged()) return { ok: false, line: filesDamaged };
      let stored: StoredFile;
      try {
        stored = await store.put(files.newName(), data, files.keep());
      } catch {
        return { ok: false, line: notKept };
      }
      return taken(stored, title);
    },
    list: () => inTurn(async () => (await current()).files),
    damaged: () =>
      inTurn(async () => {
        await load();
        return bad;
      }),
    get: (id) => inTurn(async () => (idPattern.test(id) ? ((await current()).files.find((file) => file.id === id) ?? null) : null)),
    path: (id) => join(folder, fileNameOf(id)),
    async picture(id, plate) {
      const file = await files.get(id);
      if (file === null || !file.plates.some((one) => one.plate === plate && one.picture)) return null;
      return platePicture(files.path(id), plate);
    },
    async check(id, plate) {
      const file = await files.get(id);
      if (file === null || !file.plates.some((one) => one.plate === plate)) return null;
      return checkPlate(files.path(id), plate);
    },
    remove: (id) =>
      inTurn(async () => {
        if (!idPattern.test(id)) return false;
        const manifest = await current();
        if (!manifest.files.some((file) => file.id === id)) return false;
        await store.remove(fileNameOf(id));
        await keepManifest({ v: 1, files: manifest.files.filter((file) => file.id !== id), running: manifest.running?.id === id ? null : manifest.running });
        if (manifest.running?.id === id) {
          runningName = null;
          lastRunning = null;
        }
        return true;
      }),
    running: () => inTurn(async () => (await current()).running),
    setRunning: (running) =>
      inTurn(async () => {
        const manifest = await current();
        runningName = running === null ? null : fileNameOf(running.id);
        lastRunning = running;
        if (!bad) await keepManifest({ ...manifest, running });
      }),
    keep: () => new Set(runningName === null ? [] : [runningName]),
    lastRunning: () => lastRunning,
    kept: () =>
      inTurn(async () => {
        const manifest = await current();
        if (bad) return { items: (await store.list()).length, bytes: await store.bytes(), oldest: null };
        const oldest = manifest.files.reduce<string | null>((least, file) => (least === null || file.at < least ? file.at : least), null);
        return { items: manifest.files.length, bytes: await store.bytes(), oldest };
      }),
    forget: () =>
      inTurn(async () => {
        for (const file of await store.list()) await store.remove(file.name);
        runningName = null;
        lastRunning = null;
        await rm(manifestFile, { force: true });
      }),
  };
  return files;
}
