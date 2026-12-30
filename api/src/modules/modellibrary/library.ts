import { createHash, randomBytes } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { sentLately } from "../../sent-again.js";
import { cutWhole, unseenCharacters } from "../../unseen.js";
import { saveAtomically } from "../auth/sessions.js";
import { createFileStore, type FileStore } from "../workshop/files.js";
import { openZip, ZipRefused } from "../workshop/zip.js";
import { encodeMesh, meshPlates, pngSize, stlTriangles } from "./mesh.js";
import { meshLimits, ModelRefused, readThreeMf, rootModel, type MeshLimits } from "./threemf.js";

export type LibraryKind = "3mf" | "stl";
export type LibraryOrigin = "own" | "found" | "shared" | "designed";
export type LibraryFile = { name: string; as: string; kind: LibraryKind; bytes: number; sha256: string; sliced: boolean; plates: number[] };
export type LibraryModel = { id: string; title: string; author: string | null; licence: string; source: string | null; ref: string | null; origin: LibraryOrigin; added: string; remixOf: string | null; files: LibraryFile[]; picture: "plate" | "made" | null };
export type LibraryAbout = { title?: string | null; author?: string | null; licence?: string | null; source?: string | null; ref?: string | null; origin: LibraryOrigin; remixOf?: string | null };
export type LibraryRoom = { bytes: number; mostBytes: number; models: number; mostModels: number; full: boolean };
export type LibraryNote = (facts: Record<string, string | number | boolean>, line: string) => void;
export type MeshRead = { bytes: Buffer; plate: number };
export type ModelLibrary = {
  files: FileStore;
  list(): Promise<LibraryModel[]>;
  get(id: string): Promise<LibraryModel | null>;
  find(link: string): Promise<LibraryModel | null>;
  nextName(as: string): { id: string; name: string; as: string } | null;
  adopt(taken: { id: string; name: string; as: string }, about: LibraryAbout, once?: boolean): Promise<LibraryModel>;
  add(data: Buffer | AsyncIterable<Buffer | Uint8Array>, as: string, about: LibraryAbout): Promise<LibraryModel>;
  describe(id: string, about: Partial<LibraryAbout>): Promise<LibraryModel | null>;
  remove(id: string): Promise<boolean>;
  path(id: string, index?: number): Promise<{ path: string; file: LibraryFile } | null>;
  platePicture(id: string, plate: number, small: boolean): Promise<Buffer | null>;
  thumb(id: string): Promise<Buffer | null>;
  setThumb(id: string, png: Buffer): Promise<boolean>;
  mesh(id: string, plate: number | null): Promise<MeshRead | null>;
  room(): Promise<LibraryRoom>;
  forget(): Promise<number>;
  onGone(listener: (id: string | null) => Promise<void>): void;
  kept(): Promise<{ items: number; bytes: number; oldest: string | null }>;
};

export const libraryFolder = "models";
export const libraryFileMost = 100 * 1024 * 1024;
export const libraryBytesMost = 4 * 1024 * 1024 * 1024;
export const libraryModelsMost = 500;
export const libraryTitleMost = 80;
export const libraryAuthorMost = 40;
export const libraryLicenceMost = 40;
export const libraryNameMost = 80;
export const libraryIdPattern = /^[0-9a-f]{8}$/;
export const libraryRefPattern = /^[a-z0-9-]{1,40}$/;
export const ownLicence = "Your own";
export const sharedLicence = "licence not stated";
export const platesMost = 36;
export const platePictureMost = 4 * 1024 * 1024;
export const platePictureMostSide = 2048;
export const thumbMostBytes = 600 * 1024;
export const thumbMostSide = 512;
export const meshStoreBytes = 1536 * 1024 * 1024;
export const meshFileMost = 256 * 1024 * 1024;
export const libraryFullSays = "The model library is full, so nothing more is taken until you delete some models";
export const libraryCouldNotRead = "the model library's list couldn't be read";
export const libraryBroken = "The model library's list is damaged, so no model is shown or added until it's put right or back from a backup. It's been left as it is, and your model files are still on the server";

export type LibraryRefusal = "kind" | "full" | "not a model" | "too big" | "broken" | "unreadable";
export class LibraryRefused extends Error {
  constructor(
    readonly why: LibraryRefusal,
    words: string,
  ) {
    super(words);
    this.name = "LibraryRefused";
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function libraryWords(value: unknown, most: number): string | null {
  if (typeof value !== "string") return null;
  const flat = value.slice(0, 4000).replace(unseenCharacters, " ").replace(/\s+/g, " ").trim();
  const cut = cutWhole(flat, most).trim();
  return cut === "" ? null : cut;
}

export function librarySource(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 400 || /[\s<>"'\\]/.test(value)) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.username === "" && url.password === "" ? url.href : null;
  } catch {
    return null;
  }
}

export function kindOf(as: string): { kind: LibraryKind; sliced: boolean; ext: string } | null {
  const lower = as.toLowerCase();
  if (lower.endsWith(".gcode.3mf")) return { kind: "3mf", sliced: true, ext: "3mf" };
  if (lower.endsWith(".3mf")) return { kind: "3mf", sliced: false, ext: "3mf" };
  if (lower.endsWith(".stl")) return { kind: "stl", sliced: false, ext: "stl" };
  return null;
}

export const zipSign = Buffer.from([0x50, 0x4b, 0x03, 0x04]);

export function kindInside(head: Buffer, bytes: number): LibraryKind | null {
  if (head.subarray(0, 4).equals(zipSign)) return "3mf";
  return stlTriangles(head, bytes) === null ? null : "stl";
}

export function fileLabel(as: unknown): string | null {
  if (typeof as !== "string") return null;
  const whole = libraryWords(as.slice(-600).replace(/^.*[\\/]/, ""), 600);
  if (whole === null || whole.length <= libraryNameMost) return whole;
  const ending = /(\.gcode)?\.(3mf|stl)$/i.exec(whole)?.[0] ?? "";
  return `${cutWhole(whole.slice(0, whole.length - ending.length), libraryNameMost - ending.length).trim()}${ending}`;
}

function titleFrom(as: string): string {
  return libraryWords(as.replace(/(\.gcode)?\.(3mf|stl)$/i, "").replace(/[_]+/g, " "), libraryTitleMost) ?? "A model";
}

function readFileEntry(value: unknown): LibraryFile | null {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "as,bytes,kind,name,plates,sha256,sliced") return null;
  if (typeof value.name !== "string" || !/^[0-9a-f]{8}-[1-9]\.(3mf|stl)$/.test(value.name)) return null;
  if (libraryWords(value.as, libraryNameMost) !== value.as || (value.kind !== "3mf" && value.kind !== "stl")) return null;
  if (typeof value.bytes !== "number" || !Number.isSafeInteger(value.bytes) || value.bytes < 1 || typeof value.sha256 !== "string" || !/^[0-9a-f]{64}$/.test(value.sha256) || typeof value.sliced !== "boolean") return null;
  if (!Array.isArray(value.plates) || value.plates.length > platesMost || !value.plates.every((one) => Number.isInteger(one) && one >= 1 && one <= 999)) return null;
  return { name: value.name, as: value.as as string, kind: value.kind, bytes: value.bytes, sha256: value.sha256, sliced: value.sliced, plates: value.plates as number[] };
}

export function readLibraryModel(value: unknown): LibraryModel | null {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "added,author,files,id,licence,origin,picture,ref,remixOf,source,title") return null;
  if (typeof value.id !== "string" || !libraryIdPattern.test(value.id) || libraryWords(value.title, libraryTitleMost) !== value.title) return null;
  if (value.author !== null && libraryWords(value.author, libraryAuthorMost) !== value.author) return null;
  if (libraryWords(value.licence, libraryLicenceMost) !== value.licence) return null;
  if (value.source !== null && librarySource(value.source) !== value.source) return null;
  if (value.ref !== null && (typeof value.ref !== "string" || !libraryRefPattern.test(value.ref))) return null;
  if (!["own", "found", "shared", "designed"].includes(value.origin as string) || typeof value.added !== "string" || !Number.isFinite(Date.parse(value.added))) return null;
  if (value.remixOf !== null && (typeof value.remixOf !== "string" || !libraryIdPattern.test(value.remixOf))) return null;
  if (value.picture !== null && value.picture !== "plate" && value.picture !== "made") return null;
  if (!Array.isArray(value.files) || value.files.length < 1 || value.files.length > 9) return null;
  const files = value.files.map(readFileEntry);
  if (files.some((one) => one === null || !one.name.startsWith(`${value.id as string}-`))) return null;
  return { id: value.id, title: value.title as string, author: value.author as string | null, licence: value.licence as string, source: value.source as string | null, ref: value.ref as string | null, origin: value.origin as LibraryOrigin, added: value.added, remixOf: value.remixOf as string | null, files: files as LibraryFile[], picture: value.picture as LibraryModel["picture"] };
}

export function readLibraryFile(text: string): LibraryModel[] | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(value) || Object.keys(value).join(",") !== "models" || !Array.isArray(value.models) || value.models.length > libraryModelsMost) return null;
  const kept: LibraryModel[] = [];
  for (const one of value.models) {
    const model = readLibraryModel(one);
    if (model === null || kept.some((other) => other.id === model.id)) return null;
    kept.push(model);
  }
  return kept;
}

export function createModelLibrary(options: { dir: string; now?: () => Date; makeId?: () => string; note?: LibraryNote; limits?: MeshLimits; mostBytes?: number; pause?: () => Promise<void> }): ModelLibrary {
  const dir = join(options.dir, libraryFolder);
  const listFile = join(dir, "library.json");
  const filesDir = join(dir, "files");
  const now = options.now ?? (() => new Date());
  const makeId = options.makeId ?? (() => randomBytes(4).toString("hex"));
  const mostBytes = options.mostBytes ?? libraryBytesMost;
  const limits = options.limits ?? meshLimits;
  const files = createFileStore({ dir: filesDir, mostBytes: mostBytes + 2 * libraryFileMost, mostFiles: libraryModelsMost * 9 + 10, mostFileBytes: libraryFileMost });
  const meshes = createFileStore({ dir: join(dir, "meshes"), mostBytes: meshStoreBytes, mostFiles: 800, mostFileBytes: meshFileMost });
  const thumbs = createFileStore({ dir: join(dir, "pictures"), mostBytes: libraryModelsMost * thumbMostBytes, mostFiles: libraryModelsMost + 10, mostFileBytes: thumbMostBytes });
  let held: LibraryModel[] | null = null;
  let queue: Promise<unknown> = Promise.resolve();
  let converting: Promise<unknown> = Promise.resolve();
  const refusedMeshes = new Map<string, ModelRefused>();
  const taken = new Map<string, number>();
  const takenForMs = 60 * 60_000;
  const whenGone: ((id: string | null) => Promise<void>)[] = [];
  const tellGone = async (id: string | null): Promise<void> => {
    for (const listener of whenGone) await listener(id).catch(() => undefined);
  };

  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };
  const loaded = async (): Promise<LibraryModel[]> => {
    if (held !== null) return held;
    let text: string | null = null;
    try {
      text = await readFile(listFile, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw new LibraryRefused("unreadable", libraryCouldNotRead);
    }
    const kept = text === null ? [] : readLibraryFile(text);
    if (kept === null) {
      options.note?.({ event: "bad file" }, "the model library's list wasn't the right shape, so nothing is shown or changed until it's put right");
      throw new LibraryRefused("unreadable", libraryBroken);
    }
    held = kept;
    return held;
  };
  const write = async (next: LibraryModel[]): Promise<void> => {
    await mkdir(dir, { recursive: true, mode: 0o700 });
    await saveAtomically(listFile, `${JSON.stringify({ models: next })}\n`);
    held = next;
  };
  const keepNames = (models: readonly LibraryModel[]) => new Set([...models.flatMap((model) => model.files.map((file) => file.name)), ...taken.keys()]);
  const about = (given: Partial<LibraryAbout>, before: LibraryModel): LibraryModel => {
    const next = { ...before };
    if (given.title !== undefined) next.title = libraryWords(given.title, libraryTitleMost) ?? before.title;
    if (given.author !== undefined) next.author = libraryWords(given.author, libraryAuthorMost);
    if (given.licence !== undefined) next.licence = libraryWords(given.licence, libraryLicenceMost) ?? ownLicence;
    if (given.source !== undefined) next.source = librarySource(given.source);
    if (given.ref !== undefined) next.ref = typeof given.ref === "string" && libraryRefPattern.test(given.ref) ? given.ref : null;
    if (given.origin !== undefined) next.origin = given.origin;
    if (given.remixOf !== undefined) next.remixOf = typeof given.remixOf === "string" && libraryIdPattern.test(given.remixOf) ? given.remixOf : null;
    return next;
  };
  const checked = async (name: string, kind: LibraryKind): Promise<{ bytes: number; sha256: string; sliced: boolean; plates: number[] }> => {
    const opened = await files.stream(name);
    if (opened === null) throw new LibraryRefused("broken", "The file didn't arrive whole, so it wasn't kept");
    const hash = createHash("sha256");
    let head = Buffer.alloc(0);
    for await (const piece of opened.stream) {
      const part = piece as Buffer;
      if (head.length < 84) head = Buffer.concat([head, part.subarray(0, 84 - head.length)]);
      hash.update(part);
    }
    const sha256 = hash.digest("hex");
    const inside = kindInside(head, opened.bytes);
    if (inside !== null && inside !== kind) throw new LibraryRefused("not a model", `That file is named as ${kind === "stl" ? "an STL" : "a 3MF"} but it's ${inside === "stl" ? "an STL" : "a 3MF"} inside, so it wasn't kept: send it with its right name`);
    if (kind === "3mf" && inside === null) throw new LibraryRefused("not a model", "That isn't a 3MF model: it doesn't start as one");
    if (kind === "stl") {
      if (stlTriangles(head, opened.bytes) === null) throw new LibraryRefused("not a model", "That isn't an STL model the hub can read");
      return { bytes: opened.bytes, sha256, sliced: false, plates: [] };
    }
    let zip;
    try {
      zip = await openZip(join(filesDir, name));
    } catch (error) {
      throw new LibraryRefused("not a model", error instanceof ZipRefused ? `That isn't a 3MF model: ${error.message}` : "That isn't a 3MF model");
    }
    try {
      const names = zip.entries().map((entry) => entry.name);
      if (!names.some((one) => one.toLowerCase() === rootModel.toLowerCase())) throw new LibraryRefused("not a model", "That isn't a 3MF model: it has no 3D/3dmodel.model inside");
      const plates = [...new Set(names.flatMap((one) => /^Metadata\/plate_([1-9]\d{0,2})\.png$/.exec(one)?.[1] ?? []).map(Number))].sort((a, b) => a - b).slice(0, platesMost);
      return { bytes: opened.bytes, sha256, sliced: names.some((one) => /^Metadata\/plate_\d+\.gcode$/.test(one)), plates };
    } finally {
      await zip.close();
    }
  };
  const roomOf = async (models: readonly LibraryModel[]): Promise<LibraryRoom> => {
    const bytes = models.reduce((sum, model) => sum + model.files.reduce((each, file) => each + file.bytes, 0), 0);
    return { bytes, mostBytes, models: models.length, mostModels: libraryModelsMost, full: bytes >= mostBytes || models.length >= libraryModelsMost };
  };
  const dropCached = async (id: string): Promise<void> => {
    refusedMeshes.delete(id);
    for (const file of await meshes.list().catch(() => [])) if (file.name.startsWith(`${id}-`)) await meshes.remove(file.name).catch(() => false);
    await thumbs.remove(`${id}.png`).catch(() => false);
  };

  const library: ModelLibrary = {
    files,
    list: () => inTurn(async () => (await loaded()).map((model) => ({ ...model, files: model.files.map((file) => ({ ...file })) }))),
    get: (id) => inTurn(async () => (libraryIdPattern.test(id) ? ((await loaded()).find((model) => model.id === id) ?? null) : null)),
    find: (link) => inTurn(async () => (await loaded()).find((model) => model.id === link) ?? (await loaded()).find((model) => model.ref === link) ?? null),
    nextName(as) {
      const label = fileLabel(as);
      const kind = label === null ? null : kindOf(label);
      if (label === null || kind === null) return null;
      for (const [name, at] of taken) if (now().getTime() - at > takenForMs) taken.delete(name);
      let id = makeId();
      while (!libraryIdPattern.test(id) || taken.has(`${id}-1.${kind.ext}`) || held?.some((model) => model.id === id) === true) id = randomBytes(4).toString("hex");
      const name = `${id}-1.${kind.ext}`;
      taken.set(name, now().getTime());
      return { id, name, as: label };
    },
    adopt(given, told, once = false) {
      return inTurn(async () => {
        try {
          const kind = kindOf(given.as);
          if (kind === null) throw new LibraryRefused("kind", "The hub keeps 3MF and STL models, and that file is neither");
          const before = await loaded();
          if (before.some((model) => model.id === given.id)) throw new LibraryRefused("broken", "That model is already in the library");
          if ((await roomOf(before)).full) throw new LibraryRefused("full", libraryFullSays);
          const facts = await checked(given.name, kind.kind);
          const again = once ? before.find((model) => model.files.length === 1 && model.files[0].as === given.as && model.files[0].sha256 === facts.sha256 && sentLately(model.added, now().getTime())) : undefined;
          if (again !== undefined && (await files.has(again.files[0].name))) {
            await files.remove(given.name).catch(() => false);
            options.note?.({ event: "sent again", id: again.id }, "a model that was already kept was sent again, so it wasn't kept twice");
            return again;
          }
          const blank: LibraryModel = { id: given.id, title: titleFrom(given.as), author: null, licence: told.origin === "shared" ? sharedLicence : ownLicence, source: null, ref: null, origin: told.origin, added: now().toISOString(), remixOf: null, files: [{ name: given.name, as: given.as, kind: kind.kind, bytes: facts.bytes, sha256: facts.sha256, sliced: kind.sliced || facts.sliced, plates: facts.plates }], picture: facts.plates.length > 0 ? "plate" : null };
          const model = about(told, blank);
          await write([...before, model]);
          options.note?.({ event: "added", id: model.id, kind: kind.kind, bytes: facts.bytes, origin: model.origin, sliced: model.files[0].sliced }, "a model was added to the library");
          return model;
        } catch (error) {
          await files.remove(given.name).catch(() => false);
          throw error;
        } finally {
          taken.delete(given.name);
        }
      });
    },
    async add(data, as, told) {
      const given = library.nextName(as);
      if (given === null) throw new LibraryRefused("kind", "The hub keeps 3MF and STL models, and that file is neither");
      try {
        await files.put(given.name, data, keepNames(held ?? []));
      } catch (error) {
        taken.delete(given.name);
        throw new LibraryRefused("too big", error instanceof Error && /big|hold/.test(error.message) ? `A model can be at most ${libraryFileMost / 1024 / 1024} MB` : "The file couldn't be kept");
      }
      return library.adopt(given, told);
    },
    describe(id, told) {
      return inTurn(async () => {
        const before = await loaded();
        const found = before.find((model) => model.id === id);
        if (found === undefined) return null;
        const model = about(told, found);
        await write(before.map((one) => (one.id === id ? model : one)));
        options.note?.({ event: "described", id, origin: model.origin }, "a model's details were changed");
        return model;
      });
    },
    remove(id) {
      return inTurn(async () => {
        const before = await loaded();
        const found = before.find((model) => model.id === id);
        if (found === undefined) return false;
        await write(before.filter((model) => model.id !== id));
        try {
          for (const file of found.files) await files.remove(file.name);
        } catch (error) {
          await write(before);
          throw error;
        }
        await dropCached(id);
        await tellGone(id);
        options.note?.({ event: "removed", id }, "a model was deleted from the library");
        return true;
      });
    },
    async path(id, index = 0) {
      const model = await library.get(id);
      const file = model?.files[index];
      if (file === undefined || !(await files.has(file.name))) return null;
      return { path: join(filesDir, file.name), file };
    },
    async platePicture(id, plate, small) {
      const found = await library.path(id);
      if (found === null || found.file.kind !== "3mf" || !Number.isInteger(plate) || !found.file.plates.includes(plate)) return null;
      let zip;
      try {
        zip = await openZip(found.path);
      } catch {
        return null;
      }
      try {
        const names = zip.entries().map((entry) => entry.name);
        const wanted = [small ? `Metadata/plate_${plate}_small.png` : null, `Metadata/plate_${plate}.png`].filter((one): one is string => one !== null && names.includes(one));
        for (const name of wanted) {
          const bytes = await zip.read(name, platePictureMost).catch(() => null);
          const size = bytes === null ? null : pngSize(bytes);
          if (bytes !== null && size !== null && size.width <= platePictureMostSide && size.height <= platePictureMostSide) return bytes;
        }
        return null;
      } finally {
        await zip.close();
      }
    },
    async thumb(id) {
      const model = await library.get(id);
      if (model === null || model.picture !== "made") return null;
      const bytes = await thumbs.read(`${id}.png`).catch(() => null);
      return bytes !== null && pngSize(bytes) !== null ? bytes : null;
    },
    async setThumb(id, png) {
      const size = pngSize(png);
      if (png.length > thumbMostBytes || size === null || size.width > thumbMostSide || size.height > thumbMostSide) return false;
      return inTurn(async () => {
        const before = await loaded();
        const found = before.find((model) => model.id === id);
        if (found === undefined || found.picture === "plate") return false;
        await thumbs.put(`${id}.png`, png, new Set(before.map((model) => `${model.id}.png`)));
        if (found.picture !== "made") await write(before.map((one) => (one.id === id ? { ...one, picture: "made" as const } : one)));
        return true;
      });
    },
    async mesh(id, plate) {
      const found = await library.path(id);
      if (found === null || found.file.kind !== "3mf") return null;
      const nameOf = (one: number) => `${id}-p${one}.hhm`;
      const cached = async (): Promise<MeshRead | "no plate" | null> => {
        const names = (await meshes.list()).map((file) => file.name).filter((name) => name.startsWith(`${id}-p`));
        const plates = names.map((name) => Number(/-p(\d+)\.hhm$/.exec(name)?.[1])).filter(Number.isInteger).sort((a, b) => a - b);
        if (plates.length === 0) return null;
        const probed = plate !== null && plate !== undefined && plates.includes(plate) ? plate : plates[0];
        const probe = await meshes.read(nameOf(probed));
        const all = probe === null ? null : meshPlates(probe);
        if (all === null) return null;
        const want = plate ?? all[0];
        if (!all.includes(want)) return "no plate";
        if (!plates.includes(want)) return null;
        const bytes = want === probed ? probe : await meshes.read(nameOf(want));
        return bytes === null ? null : { bytes, plate: want };
      };
      const first = await cached();
      if (first !== null) return first === "no plate" ? null : first;
      const refused = refusedMeshes.get(id);
      if (refused !== undefined) throw refused;
      const work = converting.then(async () => {
        const again = await cached();
        if (again !== null) return;
        let zip;
        try {
          zip = await openZip(found.path);
        } catch {
          throw new ModelRefused("broken", "That model's file can't be opened");
        }
        try {
          const read = await readThreeMf(zip, { limits, pause: options.pause });
          const plates = read.plates.map((one) => one.plate);
          const keep = new Set(plates.map(nameOf));
          for (const one of read.plates) await meshes.put(nameOf(one.plate), encodeMesh(one, plates), keep);
          if ((await library.get(id)) === null) return await dropCached(id);
          options.note?.({ event: "drawn", id, plates: plates.length, dropped: read.dropped }, "a model was read for drawing in 3D");
        } catch (error) {
          if (error instanceof ModelRefused) refusedMeshes.set(id, error);
          throw error;
        } finally {
          await zip.close();
        }
      });
      converting = work.catch(() => undefined);
      await work;
      const made = await cached();
      return made === "no plate" ? null : made;
    },
    room: () => inTurn(async () => roomOf(await loaded())),
    forget() {
      return inTurn(async () => {
        const before = await loaded().catch(() => [] as LibraryModel[]);
        await write([]);
        const problems: unknown[] = [];
        for (const store of [files, meshes, thumbs]) {
          const listed = await store.list().catch((error: unknown) => {
            problems.push(error);
            return [];
          });
          for (const file of listed) await store.remove(file.name).catch((error: unknown) => problems.push(error));
        }
        refusedMeshes.clear();
        await tellGone(null);
        if (problems.length > 0) throw new Error("some of the model library's files couldn't be deleted");
        options.note?.({ event: "forgotten", gone: before.length }, "the model library was forgotten");
        return before.length;
      });
    },
    onGone: (listener) => void whenGone.push(listener),
    kept() {
      return inTurn(async () => {
        const models = await loaded();
        const room = await roomOf(models);
        return { items: models.length, bytes: room.bytes + (await meshes.bytes().catch(() => 0)) + (await thumbs.bytes().catch(() => 0)), oldest: models.length === 0 ? null : (models.map((model) => model.added).sort()[0] ?? null) };
      });
    },
  };
  return library;
}
