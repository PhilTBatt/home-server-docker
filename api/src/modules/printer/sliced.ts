import { createHash } from "node:crypto";
import { openZip, ZipRefused, type Zip } from "../workshop/zip.js";
import { mostPlate } from "./commands.js";
import { printName } from "./state.js";

export type PlateFilament = { id: number; type: string | null; colour: string | null; grams: number | null };
export type Plate = { plate: number; minutes: number | null; grams: number | null; filaments: PlateFilament[]; picture: boolean };
export type Sliced = { model: string; plates: Plate[] };
export type SlicedWhy = "not a zip" | "not sliced" | "no printer" | "other printer" | "too big";
export type SlicedRead = { ok: true; sliced: Sliced } | { ok: false; why: SlicedWhy; line: string };

export const a1Models: readonly string[] = ["N2S"];
export const sliceInfoName = "Metadata/slice_info.config";
export const sliceInfoMost = 512 * 1024;
export const pictureMost = 4 * 1024 * 1024;
export const gcodeMost = 128 * 1024 * 1024;
export const mostFilaments = 16;
export const pngStart = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
export const mostPictureSide = 4096;
export const lines: Record<SlicedWhy, string> = {
  "not a zip": "That isn't a 3MF file the hub can read",
  "not sliced": "That file hasn't been sliced: in Bambu Studio, slice it and export the plate as a sliced file (.gcode.3mf)",
  "no printer": "That file doesn't say which printer it was sliced for, so the hub won't send it",
  "other printer": "That file was sliced for another printer, not an A1: slice it again with the A1 chosen",
  "too big": `One plate's instructions are bigger than the hub will check (${gcodeMost / (1024 * 1024)} MB)`,
};

export function gcodeName(plate: number): string {
  return `Metadata/plate_${plate}.gcode`;
}

export function pictureName(plate: number): string {
  return `Metadata/plate_${plate}.png`;
}

function refused(why: SlicedWhy): SlicedRead {
  return { ok: false, why, line: lines[why] };
}

function unescaped(value: string): string {
  return value.replace(/&(amp|lt|gt|quot|apos);/g, (_all, name: string) => ({ amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" })[name] ?? "");
}

export function attributes(tag: string): Record<string, string> {
  const found: Record<string, string> = Object.create(null) as Record<string, string>;
  for (const match of tag.matchAll(/([A-Za-z_][\w.-]{0,40})\s*=\s*"([^"]{0,300})"/g)) if (!(match[1] in found)) found[match[1]] = unescaped(match[2]);
  return found;
}

function amount(value: string | undefined, most: number): number | null {
  if (value === undefined || !/^\d{1,7}(\.\d{1,6})?$/.test(value)) return null;
  const read = Number(value);
  return read <= most ? read : null;
}

function colourOf(value: string | undefined): string | null {
  return value !== undefined && /^#[0-9A-Fa-f]{6}([0-9A-Fa-f]{2})?$/.test(value) ? value.slice(0, 7).toUpperCase() : null;
}

function typeOf(value: string | undefined): string | null {
  const name = printName(value, 24);
  return name !== null && /^[A-Za-z0-9 +_.-]+$/.test(name) ? name : null;
}

export type InfoPlate = { plate: number; model: string | null; minutes: number | null; grams: number | null; filaments: PlateFilament[] };

export function readSliceInfo(text: string): InfoPlate[] {
  const plates: InfoPlate[] = [];
  for (const block of text.matchAll(/<plate\b[^>]*>([\s\S]*?)<\/plate>/g)) {
    if (plates.length >= mostPlate) break;
    const facts: Record<string, string> = Object.create(null) as Record<string, string>;
    for (const tag of block[1].matchAll(/<metadata\b([^>]*)>/g)) {
      const { key, value } = attributes(tag[1]);
      if (key !== undefined && value !== undefined && !(key in facts)) facts[key] = value;
    }
    const plate = amount(facts.index, mostPlate);
    if (plate === null || !Number.isInteger(plate) || plate < 1 || plates.some((one) => one.plate === plate)) continue;
    const filaments: PlateFilament[] = [];
    for (const tag of block[1].matchAll(/<filament\b([^>]*)>/g)) {
      if (filaments.length >= mostFilaments) break;
      const found = attributes(tag[1]);
      const id = amount(found.id, mostFilaments);
      if (id === null || !Number.isInteger(id) || id < 1 || filaments.some((one) => one.id === id)) continue;
      const grams = amount(found.used_g, 100_000);
      filaments.push({ id, type: typeOf(found.type), colour: colourOf(found.color), grams: grams === null ? null : Math.round(grams * 10) / 10 });
    }
    const seconds = amount(facts.prediction, 6_000_000);
    const grams = amount(facts.weight, 100_000);
    const model = facts.printer_model_id !== undefined && /^[A-Za-z0-9_-]{1,16}$/.test(facts.printer_model_id) ? facts.printer_model_id : null;
    plates.push({ plate, model, minutes: seconds === null ? null : Math.max(1, Math.round(seconds / 60)), grams: grams === null ? null : Math.round(grams * 10) / 10, filaments: filaments.sort((a, b) => a.id - b.id) });
  }
  return plates.sort((a, b) => a.plate - b.plate);
}

async function opened<T>(path: string, use: (zip: Zip) => Promise<T>): Promise<T> {
  const zip = await openZip(path);
  try {
    return await use(zip);
  } finally {
    await zip.close();
  }
}

export async function readSliced(path: string): Promise<SlicedRead> {
  try {
    return await opened(path, async (zip) => {
      const entries = new Map(zip.entries().map((entry) => [entry.name, entry]));
      const sliced: number[] = [];
      for (let plate = 1; plate <= mostPlate; plate++) if (entries.has(gcodeName(plate))) sliced.push(plate);
      if (sliced.length === 0) return refused("not sliced");
      if (sliced.some((plate) => (entries.get(gcodeName(plate))?.bytes ?? 0) > gcodeMost)) return refused("too big");
      if (!entries.has(sliceInfoName)) return refused("no printer");
      const info = readSliceInfo((await zip.read(sliceInfoName, sliceInfoMost)).toString("utf8"));
      const models = new Set(info.filter((one) => sliced.includes(one.plate)).map((one) => one.model));
      if (models.size === 0 || models.has(null)) return refused("no printer");
      if (models.size > 1 || ![...models].every((model) => model !== null && a1Models.includes(model))) return refused("other printer");
      const plates = sliced.map((plate) => {
        const found = info.find((one) => one.plate === plate);
        return { plate, minutes: found?.minutes ?? null, grams: found?.grams ?? null, filaments: found?.filaments ?? [], picture: entries.has(pictureName(plate)) && (entries.get(pictureName(plate))?.bytes ?? 0) <= pictureMost };
      });
      if (plates.some((plate) => !info.some((one) => one.plate === plate.plate))) return refused("no printer");
      return { ok: true, sliced: { model: [...models][0] as string, plates } };
    });
  } catch (error) {
    if (error instanceof ZipRefused) return refused(error.why === "big" ? "too big" : "not a zip");
    throw error;
  }
}

export function isPng(bytes: Buffer): boolean {
  if (bytes.length < 33 || !bytes.subarray(0, 8).equals(pngStart) || bytes.subarray(12, 16).toString("latin1") !== "IHDR") return false;
  const wide = bytes.readUInt32BE(16);
  const high = bytes.readUInt32BE(20);
  return wide >= 1 && high >= 1 && wide <= mostPictureSide && high <= mostPictureSide;
}

export async function platePicture(path: string, plate: number): Promise<Buffer | null> {
  if (!Number.isInteger(plate) || plate < 1 || plate > mostPlate) return null;
  try {
    const bytes = await opened(path, (zip) => zip.read(pictureName(plate), pictureMost));
    return isPng(bytes) ? bytes : null;
  } catch (error) {
    if (error instanceof ZipRefused) return null;
    throw error;
  }
}

export async function plateMd5(path: string, plate: number): Promise<string | null> {
  if (!Number.isInteger(plate) || plate < 1 || plate > mostPlate) return null;
  try {
    return createHash("md5").update(await opened(path, (zip) => zip.read(gcodeName(plate), gcodeMost))).digest("hex").toUpperCase();
  } catch (error) {
    if (error instanceof ZipRefused) return null;
    throw error;
  }
}
