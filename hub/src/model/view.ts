export type Vec = [number, number, number];
export type MeshPart = { name: string | null; colour: string; first: number; count: number };
export type MeshHeader = { v: 1; plate: number; plates: number[]; name: string | null; vertices: number; triangles: number; min: Vec; max: Vec; parts: MeshPart[] };
export type PlateMesh = { header: MeshHeader; positions: Float32Array; indices: Uint32Array };
export type Orbit = { yaw: number; pitch: number; zoom: number };
export type Bounds = { min: Vec; max: Vec };

export const meshMagic = "HHM1";
export const mostVertices = 3_000_000;
export const mostTriangles = 6_000_000;
export const mostParts = 200;
export const homeOrbit: Orbit = { yaw: 35, pitch: 25, zoom: 1 };
export const pitchLimits: readonly [number, number] = [-10, 85];
export const zoomLimits: readonly [number, number] = [0.4, 4];
export const fov = 32;
export const fallbackColour = "#8c97a3";
export const darkestShown = 0x44;
export const brightestShown = 0xea;
export const no3dLine = "This screen can't draw 3D, so here's the model's picture instead.";
export const noPictureLine = "This screen can't draw 3D, and this model has no picture yet.";
export const notReadLine = "The hub couldn't read this model for drawing.";

function isVec(value: unknown): value is Vec {
  return Array.isArray(value) && value.length === 3 && value.every((one) => typeof one === "number" && Number.isFinite(one));
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function readMesh(buffer: ArrayBuffer): PlateMesh | null {
  if (buffer.byteLength < 8) return null;
  const lead = new DataView(buffer);
  if (String.fromCharCode(lead.getUint8(0), lead.getUint8(1), lead.getUint8(2), lead.getUint8(3)) !== meshMagic) return null;
  const length = lead.getUint32(4, true);
  if (length % 4 !== 0 || length > 256 * 1024 || 8 + length > buffer.byteLength) return null;
  let header: unknown;
  try {
    header = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(new Uint8Array(buffer, 8, length)));
  } catch {
    return null;
  }
  if (!isObject(header) || header.v !== 1 || !Number.isInteger(header.plate) || !isVec(header.min) || !isVec(header.max)) return null;
  const { vertices, triangles, plates, parts, name } = header;
  if (typeof vertices !== "number" || !Number.isInteger(vertices) || vertices < 1 || vertices > mostVertices) return null;
  if (typeof triangles !== "number" || !Number.isInteger(triangles) || triangles < 1 || triangles > mostTriangles) return null;
  if (!Array.isArray(plates) || plates.length > 200 || !plates.every((one) => Number.isInteger(one) && one >= 1)) return null;
  if (!(name === null || (typeof name === "string" && name.length <= 120))) return null;
  if (!Array.isArray(parts) || parts.length < 1 || parts.length > mostParts) return null;
  let at = 0;
  for (const part of parts) {
    if (!isObject(part) || !(part.name === null || (typeof part.name === "string" && part.name.length <= 120)) || typeof part.colour !== "string" || !/^#[0-9a-f]{6}$/.test(part.colour)) return null;
    if (part.first !== at || typeof part.count !== "number" || !Number.isInteger(part.count) || part.count < 3 || part.count % 3 !== 0) return null;
    at += part.count;
  }
  if (at !== triangles * 3) return null;
  const start = 8 + length;
  if (start + vertices * 12 + triangles * 12 !== buffer.byteLength) return null;
  const positions = new Float32Array(buffer, start, vertices * 3);
  const indices = new Uint32Array(buffer, start + vertices * 12, triangles * 3);
  for (let i = 0; i < indices.length; i++) if (indices[i] >= vertices) return null;
  return { header: header as unknown as MeshHeader, positions, indices };
}

export function clampOrbit(orbit: Orbit, least: number = zoomLimits[0]): Orbit {
  const yaw = ((orbit.yaw % 360) + 360) % 360;
  return { yaw, pitch: Math.min(pitchLimits[1], Math.max(pitchLimits[0], orbit.pitch)), zoom: Math.min(zoomLimits[1], Math.max(Math.min(zoomLimits[0], least), orbit.zoom)) };
}

export function readOrbit(value: unknown): Orbit | null {
  if (!isObject(value) || typeof value.yaw !== "number" || typeof value.pitch !== "number" || typeof value.zoom !== "number") return null;
  if (![value.yaw, value.pitch, value.zoom].every(Number.isFinite) || value.zoom <= 0) return null;
  return clampOrbit({ yaw: value.yaw, pitch: value.pitch, zoom: value.zoom });
}

export function sameOrbit(a: Orbit, b: Orbit): boolean {
  return Math.abs(a.yaw - b.yaw) < 0.01 && Math.abs(a.pitch - b.pitch) < 0.01 && Math.abs(a.zoom - b.zoom) < 0.0001;
}

export function turned(orbit: Orbit, dx: number, dy: number, least?: number): Orbit {
  return clampOrbit({ yaw: orbit.yaw - dx * 0.4, pitch: orbit.pitch + dy * 0.4, zoom: orbit.zoom }, least);
}

export function zoomed(orbit: Orbit, factor: number, least?: number): Orbit {
  return clampOrbit({ ...orbit, zoom: orbit.zoom * (Number.isFinite(factor) && factor > 0 ? factor : 1) }, least);
}

export function shownColour(hex: string): string {
  const rgb = [1, 3, 5].map((from) => parseInt(hex.slice(from, from + 2), 16));
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return fallbackColour;
  const by = Math.max(0, darkestShown - Math.max(...rgb)) - Math.max(0, Math.min(...rgb) - brightestShown);
  return `#${rgb.map((one) => (one + by).toString(16).padStart(2, "0")).join("")}`;
}

export function paintOf<Part extends { colour: string }>(parts: readonly Part[], colour: string | null | undefined): Part[] {
  const own = new Set(parts.map((part) => part.colour)).size > 1;
  return parts.map((part) => ({ ...part, colour: shownColour(own ? part.colour : (colour ?? fallbackColour)) }));
}

export function centreOf(bounds: Bounds): Vec {
  return [(bounds.min[0] + bounds.max[0]) / 2, (bounds.min[1] + bounds.max[1]) / 2, (bounds.min[2] + bounds.max[2]) / 2];
}

export function reachOf(bounds: Bounds): number {
  const size = [bounds.max[0] - bounds.min[0], bounds.max[1] - bounds.min[1], bounds.max[2] - bounds.min[2]];
  return Math.max(0.5, Math.hypot(size[0], size[1], size[2]) / 2);
}

export function homeDistance(bounds: Bounds, aspect: number): number {
  const half = (fov * Math.PI) / 360;
  const tightest = Math.min(Math.tan(half), Math.tan(half) * Math.max(0.2, aspect));
  return (reachOf(bounds) / Math.sin(Math.atan(tightest))) * 1.08;
}

export function eyeOf(orbit: Orbit, bounds: Bounds, aspect: number): Vec {
  const centre = centreOf(bounds);
  const distance = homeDistance(bounds, aspect) / orbit.zoom;
  const yaw = (orbit.yaw * Math.PI) / 180;
  const pitch = (orbit.pitch * Math.PI) / 180;
  return [centre[0] + distance * Math.cos(pitch) * Math.sin(yaw), centre[1] - distance * Math.cos(pitch) * Math.cos(yaw), centre[2] + distance * Math.sin(pitch)];
}

function away(from: Vec, to: Vec): Vec {
  const by: Vec = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  const long = Math.hypot(by[0], by[1], by[2]) || 1;
  return [by[0] / long, by[1] / long, by[2] / long];
}

function facing(orbit: Orbit, bounds: Bounds, aspect: number): { eye: Vec; ahead: Vec; right: Vec; up: Vec } {
  const eye = eyeOf(orbit, bounds, aspect);
  const ahead = away(eye, centreOf(bounds));
  const flat = Math.hypot(ahead[0], ahead[1]) || 1;
  const right: Vec = [ahead[1] / flat, -ahead[0] / flat, 0];
  const up: Vec = [right[1] * ahead[2], -right[0] * ahead[2], right[0] * ahead[1] - right[1] * ahead[0]];
  return { eye, ahead, right, up };
}

export function rayAt(orbit: Orbit, bounds: Bounds, aspect: number, x: number, y: number): { eye: Vec; way: Vec } {
  const { eye, ahead, right, up } = facing(orbit, bounds, aspect);
  const tall = Math.tan((fov * Math.PI) / 360);
  const wide = tall * aspect;
  const way = [0, 1, 2].map((axis) => ahead[axis] + right[axis] * x * wide + up[axis] * y * tall) as Vec;
  return { eye, way: away([0, 0, 0], way) };
}

export function screenOf(orbit: Orbit, bounds: Bounds, aspect: number): (x: number, y: number, z: number) => Vec {
  const { eye, ahead, right, up } = facing(orbit, bounds, aspect);
  const tall = Math.tan((fov * Math.PI) / 360);
  const wide = tall * aspect;
  return (x, y, z) => {
    const dx = x - eye[0];
    const dy = y - eye[1];
    const dz = z - eye[2];
    const deep = dx * ahead[0] + dy * ahead[1] + dz * ahead[2];
    if (deep <= 0) return [Infinity, Infinity, deep];
    return [(dx * right[0] + dy * right[1] + dz * right[2]) / (deep * wide), (dx * up[0] + dy * up[1] + dz * up[2]) / (deep * tall), deep];
  };
}

export function clipPlanes(orbit: Orbit, bounds: Bounds, aspect: number, around = 0): { near: number; far: number } {
  const distance = homeDistance(bounds, aspect) / orbit.zoom;
  const reach = reachOf(bounds);
  return { near: Math.max(reach / 500, distance - Math.max(reach * 1.5, around + reach)), far: distance + Math.max(reach * 2, around + reach) };
}

export function boundsOf(positions: ArrayLike<number>): Bounds | null {
  if (positions.length < 9) return null;
  const min: Vec = [Infinity, Infinity, Infinity];
  const max: Vec = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i + 2 < positions.length; i += 3) {
    for (let axis = 0; axis < 3; axis++) {
      const value = positions[i + axis];
      if (!Number.isFinite(value)) return null;
      if (value < min[axis]) min[axis] = value;
      if (value > max[axis]) max[axis] = value;
    }
  }
  return { min, max };
}

const grid = 1e4;

export function weld(positions: ArrayLike<number>): { positions: Float32Array; indices: Uint32Array } {
  const corners = Math.floor(positions.length / 3);
  const indices = new Uint32Array(corners);
  let kept = new Float32Array(Math.max(12, Math.ceil(corners / 4) * 3));
  let slots = new Int32Array(1 << Math.max(4, Math.ceil(Math.log2(corners / 2 + 1)))).fill(-1);
  let made = 0;
  const near = (value: number) => Math.round(Math.fround(value) * grid);
  const slotFor = (x: number, y: number, z: number): number => {
    let at = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) >>> 0;
    at = (at ^ (at >>> 15)) & (slots.length - 1);
    for (;;) {
      const held = slots[at] * 3;
      if (held < 0 || (near(kept[held]) === x && near(kept[held + 1]) === y && near(kept[held + 2]) === z)) return at;
      at = (at + 1) & (slots.length - 1);
    }
  };
  for (let i = 0; i < corners; i++) {
    const x = near(positions[i * 3]);
    const y = near(positions[i * 3 + 1]);
    const z = near(positions[i * 3 + 2]);
    let slot = slotFor(x, y, z);
    if (slots[slot] < 0) {
      if ((made + 1) * 3 > kept.length) {
        const wider = new Float32Array(kept.length * 2);
        wider.set(kept);
        kept = wider;
      }
      kept[made * 3] = positions[i * 3];
      kept[made * 3 + 1] = positions[i * 3 + 1];
      kept[made * 3 + 2] = positions[i * 3 + 2];
      slots[slot] = made;
      made++;
      if (made * 2 > slots.length) {
        slots = new Int32Array(slots.length * 2).fill(-1);
        for (let one = 0; one < made; one++) slots[slotFor(near(kept[one * 3]), near(kept[one * 3 + 1]), near(kept[one * 3 + 2]))] = one;
      }
      slot = slotFor(x, y, z);
    }
    indices[i] = slots[slot];
  }
  return { positions: kept.slice(0, made * 3), indices };
}

export function pixelRatioFor(ratio: number | undefined, still: boolean): number {
  if (still) return 1;
  return Math.min(2, Math.max(1, Number.isFinite(ratio) && (ratio as number) > 0 ? (ratio as number) : 1));
}

export function meshPath(id: string, plate: number | null): string {
  return `/api/model-library/${id}/mesh/${plate === null ? "first" : plate}`;
}

export function filePath(id: string): string {
  return `/api/model-library/${id}/file`;
}

export function nextPlate(plates: readonly number[], now: number): number | null {
  if (plates.length < 2) return null;
  const at = plates.indexOf(now);
  return plates[(at + 1) % plates.length];
}
