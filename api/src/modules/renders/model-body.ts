import type { Readable } from "node:stream";
import type { LibraryModel, ModelLibrary } from "../modellibrary/library.js";
import { stlTriangles } from "../modellibrary/mesh.js";
import { ModelRefused } from "../modellibrary/threemf.js";
import { mostModelBytes, mostModelTriangles, mostTextBytes, type BlenderFailure, type ModelBody } from "./blender.js";

const mostLine = 4096;

export async function stlFromText(pieces: AsyncIterable<Buffer | Uint8Array>, most = mostModelTriangles): Promise<Buffer | "too detailed" | null> {
  let numbers = new Float32Array(9 * 1024);
  let held = 0;
  let left = "";
  const read = (text: string): boolean => {
    for (const [, x, y, z] of text.matchAll(/\bvertex\s+(\S+)\s+(\S+)\s+(\S+)/g)) {
      if (held + 3 > numbers.length) {
        const wider = new Float32Array(numbers.length * 2);
        wider.set(numbers);
        numbers = wider;
      }
      for (const one of [x, y, z]) numbers[held++] = Number(one);
      if (held > most * 9) return false;
    }
    return true;
  };
  for await (const piece of pieces) {
    const text = left + Buffer.from(piece).toString("latin1");
    const end = text.lastIndexOf("\n") + 1;
    left = text.slice(end);
    if (left.length > mostLine) return null;
    if (!read(text.slice(0, end))) return "too detailed";
  }
  if (!read(left)) return "too detailed";
  if (held === 0 || held % 9 !== 0 || !numbers.subarray(0, held).every(Number.isFinite)) return null;
  const count = held / 9;
  const out = Buffer.alloc(84 + count * 50);
  out.writeUInt32LE(count, 80);
  for (let i = 0; i < count; i += 1) for (let one = 0; one < 9; one += 1) out.writeFloatLE(numbers[i * 9 + one] as number, 84 + i * 50 + 12 + one * 4);
  return out;
}

async function headOf(stream: Readable): Promise<Buffer> {
  let head = Buffer.alloc(0);
  for await (const piece of stream) {
    head = Buffer.concat([head, piece as Buffer]).subarray(0, 84);
    if (head.length === 84) break;
  }
  return head;
}

export async function modelBody(library: Pick<ModelLibrary, "files" | "mesh">, model: LibraryModel): Promise<ModelBody | { failed: BlenderFailure }> {
  const file = model.files[0];
  if (file === undefined) return { failed: "bad model" };
  if (file.kind === "3mf") {
    try {
      const mesh = await library.mesh(model.id, null);
      if (mesh === null) return { failed: "bad model" };
      return mesh.bytes.length > mostModelBytes ? { failed: "too big" } : { data: mesh.bytes, bytes: mesh.bytes.length };
    } catch (error) {
      if (error instanceof ModelRefused) return { failed: error.why === "too big" ? "too big" : "bad model" };
      throw error;
    }
  }
  const first = await library.files.stream(file.name);
  if (first === null) return { failed: "bad model" };
  const triangles = stlTriangles(await headOf(first.stream), first.bytes);
  if (triangles === null) return { failed: "bad model" };
  if (first.bytes > (triangles > 0 ? mostModelBytes : mostTextBytes)) return { failed: "too big" };
  if (triangles > mostModelTriangles) return { failed: "too detailed" };
  const whole = await library.files.stream(file.name);
  if (whole === null) return { failed: "bad model" };
  if (triangles > 0) return { data: whole.stream, bytes: whole.bytes };
  const made = await stlFromText(whole.stream);
  return made === null ? { failed: "bad model" } : made === "too detailed" ? { failed: made } : { data: made, bytes: made.length };
}
