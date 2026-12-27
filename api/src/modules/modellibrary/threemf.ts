import { cutWhole, unseenCharacters } from "../../unseen.js";
import { ZipRefused, zipNameFits, type Zip } from "../workshop/zip.js";
import { tagAttr, tagCloses, tagEnds, tagName, tagNumber, XmlRefused, xmlTags } from "./xml.js";

export type ModelRefusal = "not a model" | "too big" | "broken";
export class ModelRefused extends Error {
  constructor(
    readonly why: ModelRefusal,
    words: string,
  ) {
    super(words);
    this.name = "ModelRefused";
  }
}

export type MeshLimits = { vertices: number; triangles: number; xmlBytes: number; unpackedBytes: number; instances: number; depth: number; files: number };
export const meshLimits: MeshLimits = { vertices: 3_000_000, triangles: 6_000_000, xmlBytes: 192 * 1024 * 1024, unpackedBytes: 384 * 1024 * 1024, instances: 4000, depth: 12, files: 400 };
export const settingsMostBytes = 8 * 1024 * 1024;
export const defaultColour = "#8c97a3";
export const rootModel = "3D/3dmodel.model";
export const settingsFile = "Metadata/model_settings.config";
export const projectFile = "Metadata/project_settings.config";
export const meshNameMost = 60;
export const placementsPerInstance = 4;
export const droppedSubtypes: readonly string[] = ["negative_part", "modifier_part", "support_blocker", "support_enforcer"];
export const tooBigSays = (limits: MeshLimits) => `That model is bigger than the hub draws: more than ${limits.vertices.toLocaleString("en-GB")} points or ${limits.triangles.toLocaleString("en-GB")} triangles`;

export type Matrix = readonly [number, number, number, number, number, number, number, number, number, number, number, number];
export type PlatePart = { name: string | null; colour: string; first: number; count: number };
export type PlateBit = { item: number; whole: string | null; name: string | null; colour: string; first: number; count: number };
export type PlateMesh = { plate: number; name: string | null; positions: Float32Array; indices: Uint32Array; parts: PlatePart[]; min: [number, number, number]; max: [number, number, number]; bits?: PlateBit[] };
export type ThreeMf = { plates: PlateMesh[]; dropped: number; project: boolean };

type Solid = { kind: "mesh"; positions: Float32Array; indices: Uint32Array; name: string | null };
type Parts = { kind: "parts"; parts: { file: string; id: string; matrix: Matrix }[]; name: string | null };
type Item = { id: string; matrix: Matrix; printable: boolean };
type ModelFile = { objects: Map<string, Solid | Parts>; others: Set<string>; items: Item[] };
type PartSetting = { subtype: string; name: string | null; extruder: number | null };
type ObjectSetting = { name: string | null; extruder: number | null; parts: Map<string, PartSetting> };
type Settings = { objects: Map<string, ObjectSetting>; plates: { id: number; name: string | null; instances: { object: string; instance: number }[] }[] };

const identity: Matrix = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
const units: Readonly<Record<string, number>> = { micron: 0.001, millimeter: 1, centimeter: 10, inch: 25.4, foot: 304.8, meter: 1000 };

export function matrixOf(text: string | null, scale: number): Matrix {
  if (text === null || text.trim() === "") return identity;
  const parts = text.trim().split(/\s+/);
  if (parts.length !== 12 || text.length > 600) throw new ModelRefused("broken", "a position in the model isn't twelve numbers");
  const numbers = parts.map(Number);
  if (!numbers.every(Number.isFinite)) throw new ModelRefused("broken", "a position in the model isn't twelve numbers");
  return [numbers[0], numbers[1], numbers[2], numbers[3], numbers[4], numbers[5], numbers[6], numbers[7], numbers[8], numbers[9] * scale, numbers[10] * scale, numbers[11] * scale];
}

export function times(first: Matrix, then: Matrix): Matrix {
  const out = new Array<number>(12);
  for (let row = 0; row < 4; row++) {
    for (let column = 0; column < 3; column++) {
      out[row * 3 + column] = first[row * 3] * then[column] + first[row * 3 + 1] * then[3 + column] + first[row * 3 + 2] * then[6 + column] + (row === 3 ? then[9 + column] : 0);
    }
  }
  return out as unknown as Matrix;
}

export function mirrored(matrix: Matrix): boolean {
  const [a, b, c, d, e, f, g, h, i] = matrix;
  return a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g) < 0;
}

function words(value: string | null): string | null {
  if (value === null) return null;
  const flat = value.slice(0, 400).replace(unseenCharacters, " ").replace(/\s+/g, " ").trim();
  const cut = cutWhole(flat, meshNameMost).trim();
  return cut === "" ? null : cut;
}

function pathOf(path: string | null, here: string): string {
  if (path === null) return here;
  const name = path.replace(/^\/+/, "");
  if (name.length > 300 || !zipNameFits(name) || !/\.model$/i.test(name)) throw new ModelRefused("broken", "the model points at a part file with a name that isn't allowed");
  return name;
}

function otherPath(tag: string): string | null {
  const found = /\s(?:[\w.-]+:)?path\s*=\s*(?:"([^"]*)"|'([^']*)')/.exec(tag);
  return found === null ? null : (found[1] ?? found[2] ?? null);
}

class Grow {
  floats = new Float32Array(3 * 4096);
  count = 0;
  push(x: number, y: number, z: number): void {
    if (this.count + 3 > this.floats.length) {
      const next = new Float32Array(this.floats.length * 2);
      next.set(this.floats);
      this.floats = next;
    }
    this.floats[this.count] = x;
    this.floats[this.count + 1] = y;
    this.floats[this.count + 2] = z;
    this.count += 3;
  }
}

class GrowInts {
  ints = new Uint32Array(3 * 4096);
  count = 0;
  push(a: number, b: number, c: number): void {
    if (this.count + 3 > this.ints.length) {
      const next = new Uint32Array(this.ints.length * 2);
      next.set(this.ints);
      this.ints = next;
    }
    this.ints[this.count] = a;
    this.ints[this.count + 1] = b;
    this.ints[this.count + 2] = c;
    this.count += 3;
  }
}

function whole(tag: string, name: string): number {
  const value = tagNumber(tag, name);
  if (!Number.isInteger(value) || value < 0 || value > 0xfffffffe) throw new ModelRefused("broken", "a triangle in the model points at a corner that isn't a whole number");
  return value;
}

function idOf(tag: string, name: string): string {
  const id = tagAttr(tag, name);
  if (id === null || !/^\d{1,10}$/.test(id)) throw new ModelRefused("broken", "an object in the model has no number of its own");
  return String(Number(id));
}

export async function readSettings(bytes: Buffer, pause?: () => Promise<void>): Promise<Settings> {
  const settings: Settings = { objects: new Map(), plates: [] };
  let object: ObjectSetting | null = null;
  let part: PartSetting | null = null;
  let plate: Settings["plates"][number] | null = null;
  let instance: { object: string | null; instance: number } | null = null;
  let seen = 0;
  for (const tag of xmlTags(bytes)) {
    if (++seen > 400_000) throw new ModelRefused("too big", "the model's settings list is far longer than a model's ever is");
    if (pause !== undefined && seen % 20_000 === 0) await pause();
    const name = tagName(tag);
    if (tagCloses(tag)) {
      if (name === "part") part = null;
      else if (name === "object") object = null;
      else if (name === "model_instance") {
        if (plate !== null && instance !== null && instance.object !== null) plate.instances.push({ object: instance.object, instance: instance.instance });
        instance = null;
      } else if (name === "plate") plate = null;
      continue;
    }
    if (name === "object" && plate === null) {
      const id = tagAttr(tag, "id");
      object = { name: null, extruder: null, parts: new Map() };
      if (id !== null && /^\d{1,10}$/.test(id)) settings.objects.set(String(Number(id)), object);
      if (tagEnds(tag)) object = null;
    } else if (name === "part" && object !== null) {
      const id = tagAttr(tag, "id");
      part = { subtype: (tagAttr(tag, "subtype") ?? "normal_part").slice(0, 40), name: null, extruder: null };
      if (id !== null && /^\d{1,10}$/.test(id)) object.parts.set(String(Number(id)), part);
      if (tagEnds(tag)) part = null;
    } else if (name === "plate") {
      plate = { id: settings.plates.length + 1, name: null, instances: [] };
      settings.plates.push(plate);
      if (settings.plates.length > 200) throw new ModelRefused("too big", "the model has more plates than the hub shows");
    } else if (name === "model_instance" && plate !== null) {
      instance = { object: null, instance: 0 };
    } else if (name === "metadata") {
      const key = tagAttr(tag, "key");
      const value = tagAttr(tag, "value");
      if (key === null || value === null) continue;
      const number = /^\d{1,6}$/.test(value) ? Number(value) : null;
      if (instance !== null) {
        if (key === "object_id" && number !== null) instance.object = String(number);
        else if (key === "instance_id" && number !== null) instance.instance = number;
      } else if (plate !== null) {
        if (key === "plater_id" && number !== null && number >= 1) plate.id = number;
        else if (key === "plater_name") plate.name = words(value);
      } else if (part !== null) {
        if (key === "name") part.name = words(value);
        else if (key === "extruder" && number !== null) part.extruder = number;
      } else if (object !== null) {
        if (key === "name") object.name = words(value);
        else if (key === "extruder" && number !== null) object.extruder = number;
      }
    }
  }
  return settings;
}

export function readColours(bytes: Buffer): string[] {
  let value: unknown;
  try {
    value = JSON.parse(bytes.toString("utf8"));
  } catch {
    return [];
  }
  const list = typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>).filament_colour : null;
  if (!Array.isArray(list)) return [];
  return list.slice(0, 64).map((one) => (typeof one === "string" && /^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(one) ? one.slice(0, 7).toLowerCase() : defaultColour));
}

export async function readThreeMf(zip: Zip, options: { limits?: MeshLimits; pause?: () => Promise<void>; bits?: boolean } = {}): Promise<ThreeMf> {
  const limits = options.limits ?? meshLimits;
  const pause = options.pause ?? (() => new Promise<void>((done) => setImmediate(done)));
  const entries = new Map(zip.entries().map((entry) => [entry.name.toLowerCase(), entry]));
  const files = new Map<string, ModelFile>();
  const totals = { vertices: 0, triangles: 0, unpacked: 0, tags: 0 };
  const tooBig = () => new ModelRefused("too big", tooBigSays(limits));

  const bytesOf = async (name: string, most: number): Promise<Buffer | null> => {
    const entry = entries.get(name.toLowerCase());
    if (entry === undefined) return null;
    if (entry.bytes > most || totals.unpacked + entry.bytes > limits.unpackedBytes) throw tooBig();
    totals.unpacked += entry.bytes;
    return zip.read(entry.name, most);
  };

  const load = async (name: string): Promise<ModelFile> => {
    const held = files.get(name.toLowerCase());
    if (held !== undefined) return held;
    if (files.size >= limits.files) throw new ModelRefused("too big", "the model is in more part files than the hub reads");
    const bytes = await bytesOf(name, limits.xmlBytes);
    if (bytes === null) throw new ModelRefused(name === rootModel ? "not a model" : "broken", name === rootModel ? "That isn't a 3MF model: it has no 3D/3dmodel.model inside" : "the model points at a part file that isn't in it");
    const file: ModelFile = { objects: new Map(), others: new Set(), items: [] };
    files.set(name.toLowerCase(), file);
    let scale = 1;
    let id: string | null = null;
    let type = "model";
    let label: string | null = null;
    let points: Grow | null = null;
    let corners: GrowInts | null = null;
    let parts: Parts["parts"] | null = null;
    let inBuild = false;
    for (const tag of xmlTags(bytes)) {
      if (++totals.tags % 20_000 === 0) await pause();
      const what = tagName(tag);
      if (what === "vertex" && points !== null && !tagCloses(tag)) {
        if (++totals.vertices > limits.vertices) throw tooBig();
        points.push(tagNumber(tag, "x") * scale, tagNumber(tag, "y") * scale, tagNumber(tag, "z") * scale);
        continue;
      }
      if (what === "triangle" && corners !== null && !tagCloses(tag)) {
        if (++totals.triangles > limits.triangles) throw tooBig();
        corners.push(whole(tag, "v1"), whole(tag, "v2"), whole(tag, "v3"));
        continue;
      }
      if (tagCloses(tag)) {
        if (what === "object" && id !== null) {
          if (type === "model") {
            if (points !== null && corners !== null) {
              const positions = points.floats.slice(0, points.count);
              const indices = corners.ints.slice(0, corners.count);
              const most = positions.length / 3;
              for (let i = 0; i < indices.length; i++) if (indices[i] >= most) throw new ModelRefused("broken", "a triangle in the model points at a corner that isn't there");
              file.objects.set(id, { kind: "mesh", positions, indices, name: label });
            } else if (parts !== null) file.objects.set(id, { kind: "parts", parts, name: label });
          }
          if (!file.objects.has(id)) file.others.add(id);
          id = null;
          points = null;
          corners = null;
          parts = null;
        } else if (what === "build") inBuild = false;
        continue;
      }
      if (what === "model") {
        const unit = tagAttr(tag, "unit") ?? "millimeter";
        if (!Object.hasOwn(units, unit)) throw new ModelRefused("broken", "the model is in a unit the hub doesn't know");
        scale = units[unit];
      } else if (what === "object" && !inBuild) {
        id = idOf(tag, "id");
        if (file.objects.has(id) || file.others.has(id)) throw new ModelRefused("broken", "two objects in one file of the model share a number");
        if (file.objects.size >= 20_000) throw new ModelRefused("too big", "the model has more objects than the hub reads");
        type = tagAttr(tag, "type") ?? "model";
        label = words(tagAttr(tag, "name"));
        points = null;
        corners = null;
        parts = null;
        if (tagEnds(tag)) {
          file.others.add(id);
          id = null;
        }
      } else if (what === "mesh" && id !== null && parts === null) {
        points = new Grow();
        corners = new GrowInts();
      } else if (what === "components" && id !== null && points === null) {
        parts = [];
      } else if (what === "component" && parts !== null) {
        if (parts.length >= limits.instances) throw new ModelRefused("too big", "an object in the model is made of more parts than the hub reads");
        parts.push({ file: pathOf(tagAttr(tag, "p:path") ?? otherPath(tag), name), id: idOf(tag, "objectid"), matrix: matrixOf(tagAttr(tag, "transform"), scale) });
      } else if (what === "build") {
        inBuild = true;
      } else if (what === "item" && inBuild) {
        if (file.items.length >= limits.instances) throw new ModelRefused("too big", "the model has more things on its plates than the hub reads");
        file.items.push({ id: idOf(tag, "objectid"), matrix: matrixOf(tagAttr(tag, "transform"), scale), printable: tagAttr(tag, "printable") !== "0" });
      }
    }
    return file;
  };

  try {
    const root = await load(rootModel);
    const settingsBytes = await bytesOf(settingsFile, settingsMostBytes);
    const settings = settingsBytes === null ? null : await readSettings(settingsBytes, pause);
    const projectBytes = entries.has(projectFile.toLowerCase()) && (entries.get(projectFile.toLowerCase())?.bytes ?? 0) <= settingsMostBytes ? await bytesOf(projectFile, settingsMostBytes) : null;
    const colours = projectBytes === null ? [] : readColours(projectBytes);
    const colourOf = (extruder: number | null) => colours[(extruder ?? 1) - 1] ?? colours[0] ?? defaultColour;

    type Placed = { solid: Solid; matrix: Matrix; name: string | null; colour: string; item: number; whole: string | null };
    const byPlate = new Map<number, Placed[]>();
    const plateNames = new Map<number, string | null>();
    for (const plate of settings?.plates ?? []) plateNames.set(plate.id, plate.name);
    const spare = settings === null || settings.plates.length === 0 ? 1 : Math.max(...settings.plates.map((plate) => plate.id)) + 1;
    const seenOf = new Map<string, number>();
    const plateOf = new Map<string, number>();
    const firstPlateOf = new Map<string, number>();
    for (const plate of settings?.plates ?? []) {
      for (const one of plate.instances) {
        const key = `${one.object}:${one.instance}`;
        if (!plateOf.has(key)) plateOf.set(key, plate.id);
        if (!firstPlateOf.has(one.object)) firstPlateOf.set(one.object, plate.id);
      }
    }
    let placed = 0;
    let visits = 0;
    let dropped = 0;

    const place = async (fileName: string, id: string, matrix: Matrix, depth: number, into: Placed[], about: { name: string | null; colour: string; item: number; whole: string | null }, setting: ObjectSetting | null): Promise<void> => {
      if (depth > limits.depth) throw new ModelRefused("broken", "the model's parts are nested deeper than a model's ever are");
      if (++visits > limits.instances * placementsPerInstance) throw new ModelRefused("too big", "the model places more parts inside parts than the hub reads");
      if (visits % 500 === 0) await pause();
      const file = await load(fileName);
      const found = file.objects.get(id);
      if (found === undefined) {
        if (file.others.has(id)) return;
        throw new ModelRefused("broken", "the model places an object that isn't in it");
      }
      if (found.kind === "mesh") {
        if (++placed > limits.instances) throw new ModelRefused("too big", "the model has more things on its plates than the hub reads");
        into.push({ solid: found, matrix, name: about.name ?? found.name, colour: about.colour, item: about.item, whole: about.whole });
        return;
      }
      for (const part of found.parts) {
        const own = depth === 0 ? (setting?.parts.get(part.id) ?? null) : null;
        if (own !== null && droppedSubtypes.includes(own.subtype)) {
          dropped += 1;
          continue;
        }
        await place(part.file, part.id, times(part.matrix, matrix), depth + 1, into, own === null ? about : { ...about, name: own.name ?? about.name, colour: own.extruder === null ? about.colour : colourOf(own.extruder) }, null);
      }
    };

    for (const [index, item] of root.items.entries()) {
      const nth = seenOf.get(item.id) ?? 0;
      seenOf.set(item.id, nth + 1);
      if (!item.printable && settings === null) continue;
      const setting = settings?.objects.get(item.id) ?? null;
      const plate = plateOf.get(`${item.id}:${nth}`) ?? firstPlateOf.get(item.id) ?? spare;
      const into = byPlate.get(plate) ?? [];
      byPlate.set(plate, into);
      const single = setting !== null && setting.parts.size === 1 ? [...setting.parts.values()][0] : null;
      await place(rootModel, item.id, item.matrix, 0, into, { name: setting?.name ?? null, colour: colourOf(single?.extruder ?? setting?.extruder ?? null), item: index, whole: setting?.name ?? root.objects.get(item.id)?.name ?? null }, setting);
    }

    const plates: PlateMesh[] = [];
    let outVertices = 0;
    let outTriangles = 0;
    for (const plate of [...byPlate.keys()].sort((a, b) => a - b)) {
      const list = byPlate.get(plate) ?? [];
      if (list.length === 0) continue;
      const vertexCount = list.reduce((sum, one) => sum + one.solid.positions.length / 3, 0);
      const indexCount = list.reduce((sum, one) => sum + one.solid.indices.length, 0);
      outVertices += vertexCount;
      outTriangles += indexCount / 3;
      if (outVertices > limits.vertices || outTriangles > limits.triangles) throw tooBig();
      const positions = new Float32Array(vertexCount * 3);
      const indices = new Uint32Array(indexCount);
      const parts: PlatePart[] = [];
      const bits: PlateBit[] = [];
      const min: [number, number, number] = [Infinity, Infinity, Infinity];
      const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
      let vertexAt = 0;
      let indexAt = 0;
      for (const one of list) {
        await pause();
        const m = one.matrix;
        const from = one.solid.positions;
        for (let i = 0; i < from.length; i += 3) {
          const x = from[i] * m[0] + from[i + 1] * m[3] + from[i + 2] * m[6] + m[9];
          const y = from[i] * m[1] + from[i + 1] * m[4] + from[i + 2] * m[7] + m[10];
          const z = from[i] * m[2] + from[i + 1] * m[5] + from[i + 2] * m[8] + m[11];
          if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) throw new ModelRefused("broken", "a point in the model is nowhere a number can say");
          const to = vertexAt * 3 + i;
          positions[to] = x;
          positions[to + 1] = y;
          positions[to + 2] = z;
          if (x < min[0]) min[0] = x;
          if (y < min[1]) min[1] = y;
          if (z < min[2]) min[2] = z;
          if (x > max[0]) max[0] = x;
          if (y > max[1]) max[1] = y;
          if (z > max[2]) max[2] = z;
        }
        const flip = mirrored(m);
        const corners = one.solid.indices;
        for (let i = 0; i < corners.length; i += 3) {
          indices[indexAt + i] = corners[i] + vertexAt;
          indices[indexAt + i + 1] = corners[flip ? i + 2 : i + 1] + vertexAt;
          indices[indexAt + i + 2] = corners[flip ? i + 1 : i + 2] + vertexAt;
        }
        const last = parts[parts.length - 1];
        if (last !== undefined && (parts.length >= 200 || (last.name === one.name && last.colour === one.colour))) last.count += corners.length;
        else parts.push({ name: one.name, colour: one.colour, first: indexAt, count: corners.length });
        if (options.bits === true && corners.length > 0) bits.push({ item: one.item, whole: one.whole, name: one.name, colour: one.colour, first: indexAt, count: corners.length });
        vertexAt += from.length / 3;
        indexAt += corners.length;
      }
      if (vertexCount === 0) continue;
      plates.push({ plate, name: plateNames.get(plate) ?? null, positions, indices, parts, min, max, ...(options.bits === true ? { bits } : {}) });
    }
    if (plates.length === 0) throw new ModelRefused("broken", "That model has nothing in it to draw");
    return { plates, dropped, project: settings !== null };
  } catch (error) {
    if (error instanceof ModelRefused) throw error;
    if (error instanceof XmlRefused) throw new ModelRefused("broken", `That model can't be read: ${error.message}`);
    if (error instanceof ZipRefused) throw new ModelRefused(error.why === "big" || error.why === "size" ? "too big" : "broken", error.why === "big" || error.why === "size" ? tooBigSays(limits) : `That model can't be read: ${error.message}`);
    if (error instanceof RangeError) throw tooBig();
    throw error;
  }
}
