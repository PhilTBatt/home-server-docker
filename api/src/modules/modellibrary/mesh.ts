import type { PlateMesh } from "./threemf.js";

export const meshMagic = "HHM1";
export type MeshHeader = { v: 1; plate: number; plates: number[]; name: string | null; vertices: number; triangles: number; min: [number, number, number]; max: [number, number, number]; parts: { name: string | null; colour: string; first: number; count: number }[] };

export function encodeMesh(mesh: PlateMesh, plates: readonly number[]): Buffer {
  const header: MeshHeader = { v: 1, plate: mesh.plate, plates: [...plates], name: mesh.name, vertices: mesh.positions.length / 3, triangles: mesh.indices.length / 3, min: mesh.min, max: mesh.max, parts: mesh.parts };
  const words = Buffer.from(JSON.stringify(header), "utf8");
  const padded = Buffer.alloc(Math.ceil(words.length / 4) * 4, 0x20);
  words.copy(padded);
  const lead = Buffer.alloc(8);
  lead.write(meshMagic, 0, "latin1");
  lead.writeUInt32LE(padded.length, 4);
  return Buffer.concat([lead, padded, Buffer.from(mesh.positions.buffer, mesh.positions.byteOffset, mesh.positions.byteLength), Buffer.from(mesh.indices.buffer, mesh.indices.byteOffset, mesh.indices.byteLength)]);
}

export function decodeMesh(bytes: Buffer): { header: MeshHeader; positions: Float32Array; indices: Uint32Array } | null {
  if (bytes.length < 8 || bytes.toString("latin1", 0, 4) !== meshMagic) return null;
  const length = bytes.readUInt32LE(4);
  if (length % 4 !== 0 || 8 + length > bytes.length) return null;
  let header: MeshHeader;
  try {
    header = JSON.parse(bytes.toString("utf8", 8, 8 + length)) as MeshHeader;
  } catch {
    return null;
  }
  const at = 8 + length;
  if (at + header.vertices * 12 + header.triangles * 12 !== bytes.length) return null;
  const copy = bytes.subarray(at);
  const whole = new Uint8Array(copy.length);
  whole.set(copy);
  return { header, positions: new Float32Array(whole.buffer, 0, header.vertices * 3), indices: new Uint32Array(whole.buffer, header.vertices * 12, header.triangles * 3) };
}

export function meshPlates(bytes: Buffer): number[] | null {
  if (bytes.length < 8 || bytes.toString("latin1", 0, 4) !== meshMagic) return null;
  const length = bytes.readUInt32LE(4);
  if (length % 4 !== 0 || 8 + length > bytes.length) return null;
  try {
    const plates: unknown = (JSON.parse(bytes.toString("utf8", 8, 8 + length)) as { plates?: unknown }).plates;
    return Array.isArray(plates) && plates.length > 0 && plates.every((one) => Number.isInteger(one)) ? (plates as number[]) : null;
  } catch {
    return null;
  }
}

export const pngSign = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export function pngSize(bytes: Buffer): { width: number; height: number } | null {
  if (bytes.length < 33 || !bytes.subarray(0, 8).equals(pngSign) || bytes.readUInt32BE(8) !== 13 || bytes.toString("latin1", 12, 16) !== "IHDR") return null;
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  return width >= 1 && height >= 1 && width <= 16_384 && height <= 16_384 ? { width, height } : null;
}

export function stlTriangles(head: Buffer, bytes: number): number | null {
  if (bytes < 84) return /^\s*solid\b/.test(head.toString("latin1", 0, Math.min(head.length, 80))) && bytes >= 15 ? 0 : null;
  if (head.length < 84) return null;
  const count = head.readUInt32LE(80);
  if (84 + count * 50 === bytes) return count;
  return /^\s*solid\b/.test(head.toString("latin1", 0, 80)) ? 0 : null;
}
