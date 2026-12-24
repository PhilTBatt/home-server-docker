import { createHash } from "node:crypto";
import { setImmediate as nextTurn } from "node:timers/promises";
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
export const mostInfoTag = 4096;
export const mostInfoFacts = 400;
export const mostObjects = 200;
export const objectsChecked = false;
export const pngStart = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
export const mostPictureSide = 4096;
export const a1MostNozzle = 300;
export const a1MostBed = 100;
export const checkedAtOnce = 256 * 1024;
export const mostHeatLine = 256;
export const lines: Record<SlicedWhy, string> = {
  "not a zip": "That isn't a 3MF file the hub can read",
  "not sliced": "That file hasn't been sliced: in Bambu Studio, slice it and export the plate as a sliced file (.gcode.3mf)",
  "no printer": "That file doesn't say which printer it was sliced for, so the hub won't send it",
  "other printer": "That file was sliced for another printer, not an A1: slice it again with the A1 chosen",
  "too big": `One plate's instructions are bigger than the hub will check (${gcodeMost / (1024 * 1024)} MB)`,
};

export type PlateCheck = { md5: string; refusal: string | null };
export const heatUnread = "One of that plate's heating instructions can't be read, so the hub won't start it: slice it again for the A1";

export const heatTuning = "That plate asks the printer to tune a heater (M303), which the hub won't start: slice it again for the A1";
const heatCommand = /^(?:N[ \t]*(?:\d+[ \t]*)?)?M[ \t]*0*(?:(104|109|140|190|303)|620[ \t]*\.[ \t]*0*(?:1|10))(?!\d)/i;
const onlyOpening = /^(?:N[ \t]*(?:\d+[ \t]*)?)?(?:M[ \t]*\d*[ \t]*(?:\.[ \t]*\d*)?)?$/i;
const ordinaryHeat = /[SR]([^A-Z]*)([EX][+-]?\d)?/gi;
const bambuHeat = /T([^A-Z]*)([EX][+-]?\d)?/gi;

export function tooHot(what: "nozzle" | "bed", degrees: number): string {
  return `That plate heats the ${what} to ${degrees}°, above the A1's limit of ${what === "nozzle" ? a1MostNozzle : a1MostBed}°, so the hub won't start it: slice it again for the A1 with your filament's own settings`;
}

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

export function* infoTags(text: string): Generator<string> {
  let at = 0;
  for (;;) {
    const open = text.indexOf("<", at);
    if (open < 0) return;
    const close = text.indexOf(">", open + 1);
    if (close < 0) return;
    if (close - open <= mostInfoTag) yield text.slice(open + 1, close);
    at = close + 1;
  }
}

function infoPlate(metadata: readonly string[], spools: readonly string[], taken: readonly InfoPlate[]): InfoPlate | null {
  const facts: Record<string, string> = Object.create(null) as Record<string, string>;
  for (const tag of metadata) {
    const { key, value } = attributes(tag);
    if (key !== undefined && value !== undefined && !(key in facts)) facts[key] = value;
  }
  const plate = amount(facts.index, mostPlate);
  if (plate === null || !Number.isInteger(plate) || plate < 1 || taken.some((one) => one.plate === plate)) return null;
  const filaments: PlateFilament[] = [];
  for (const tag of spools) {
    if (filaments.length >= mostFilaments) break;
    const found = attributes(tag);
    const id = amount(found.id, mostFilaments);
    if (id === null || !Number.isInteger(id) || id < 1 || filaments.some((one) => one.id === id)) continue;
    const grams = amount(found.used_g, 100_000);
    filaments.push({ id, type: typeOf(found.type), colour: colourOf(found.color), grams: grams === null ? null : Math.round(grams * 10) / 10 });
  }
  const seconds = amount(facts.prediction, 6_000_000);
  const grams = amount(facts.weight, 100_000);
  const model = facts.printer_model_id !== undefined && /^[A-Za-z0-9_-]{1,16}$/.test(facts.printer_model_id) ? facts.printer_model_id : null;
  return { plate, model, minutes: seconds === null ? null : Math.max(1, Math.round(seconds / 60)), grams: grams === null ? null : Math.round(grams * 10) / 10, filaments: filaments.sort((a, b) => a.id - b.id) };
}

export function readSliceInfo(text: string): InfoPlate[] {
  const plates: InfoPlate[] = [];
  let metadata: string[] | null = null;
  let spools: string[] = [];
  for (const tag of infoTags(text)) {
    if (plates.length >= mostPlate) break;
    if (metadata === null) {
      if (/^plate\b/.test(tag)) {
        metadata = [];
        spools = [];
      }
      continue;
    }
    if (/^\/plate$/.test(tag)) {
      const plate = infoPlate(metadata, spools, plates);
      if (plate !== null) plates.push(plate);
      metadata = null;
    } else if (/^metadata\b/.test(tag) && metadata.length < mostInfoFacts) metadata.push(tag.slice(8));
    else if (/^filament\b/.test(tag) && spools.length < mostInfoFacts) spools.push(tag.slice(8));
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

export function heatRefusal(line: string): string | null {
  const command = heatCommand.exec(line);
  const full = line.length >= mostHeatLine;
  if (command === null) return full && onlyOpening.test(line) ? heatUnread : null;
  if (command[1] === "303") return heatTuning;
  const end = /[;\r\n]/.exec(line);
  if (end === null && full) return heatUnread;
  const bambu = command[1] === undefined;
  const what = command[1] === "140" || command[1] === "190" ? "bed" : "nozzle";
  for (const [, value, power] of line.slice(command[0].length, end?.index).matchAll(bambu ? bambuHeat : ordinaryHeat)) {
    const words = value.split("*")[0].trim();
    if (!/^\d{1,5}(\.\d{0,6})?$/.test(words) || (power !== undefined && !/\s$/.test(value))) return heatUnread;
    if (Number(words) > (what === "nozzle" ? a1MostNozzle : a1MostBed)) return tooHot(what, Number(words));
  }
  return null;
}

export async function checkGcode(bytes: Buffer): Promise<PlateCheck> {
  const hash = createHash("md5");
  let refusal: string | null = null;
  let fresh = true;
  for (let from = 0; from < bytes.length; from += checkedAtOnce) {
    if (from > 0) await nextTurn();
    const to = Math.min(bytes.length, from + checkedAtOnce);
    hash.update(bytes.subarray(from, to));
    for (let at = from; at < to && refusal === null; at++) {
      const byte = bytes[at];
      if (byte === 10 || byte === 13) fresh = true;
      else if (fresh && byte > 32 && byte < 127) {
        fresh = false;
        if (byte === 77 || byte === 109 || byte === 78 || byte === 110) refusal = heatRefusal(bytes.toString("latin1", at, Math.min(bytes.length, at + mostHeatLine)));
      }
    }
  }
  return { md5: hash.digest("hex").toUpperCase(), refusal };
}

export async function plateGcode(path: string, plate: number): Promise<Buffer | null> {
  if (!Number.isInteger(plate) || plate < 1 || plate > mostPlate) return null;
  try {
    return await opened(path, (zip) => zip.read(gcodeName(plate), gcodeMost));
  } catch (error) {
    if (error instanceof ZipRefused) return null;
    throw error;
  }
}

export function objectsOn(text: string, plate: number): number | null {
  let index: string | null = null;
  let found = 0;
  for (const tag of infoTags(text)) {
    if (/^plate\b/.test(tag)) {
      index = null;
      found = 0;
    } else if (/^\/plate$/.test(tag)) {
      if (index === String(plate)) return found >= 1 && found <= mostObjects ? found : null;
    } else if (/^metadata\b/.test(tag)) {
      const { key, value } = attributes(tag.slice(8));
      if (key === "index" && value !== undefined) index ??= value;
    } else if (/^object\b/.test(tag) && attributes(tag.slice(6)).skipped !== "true") found += 1;
  }
  return null;
}

export async function plateObjects(path: string, plate: number): Promise<number | null> {
  try {
    return objectsOn((await opened(path, (zip) => zip.read(sliceInfoName, sliceInfoMost))).toString("utf8"), plate);
  } catch (error) {
    if (error instanceof ZipRefused) return null;
    throw error;
  }
}

export async function checkPlate(path: string, plate: number): Promise<PlateCheck | null> {
  if (!Number.isInteger(plate) || plate < 1 || plate > mostPlate) return null;
  try {
    return await checkGcode(await opened(path, (zip) => zip.read(gcodeName(plate), gcodeMost)));
  } catch (error) {
    if (error instanceof ZipRefused) return null;
    throw error;
  }
}
