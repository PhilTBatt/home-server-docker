import { BufferAttribute, BufferGeometry, Group, Mesh, MeshStandardMaterial, type Material } from "three";
import { creased, mostCreased } from "./crease.js";
import { shownColour, type PlateMesh, type Vec } from "./view.js";

export type PlacingLook = "done" | "now" | "later" | "clear" | "hidden";
export type Placing = { id: string; look: PlacingLook; at: Vec; tilt: { axis: "x" | "y"; quarters: number }; yaw: number; middle: Vec };
export type Pieces3d = { group: Group; materials: Material[]; place(placings: readonly Placing[]): void; dispose(): void };

export const doneShades: readonly string[] = ["#b3becb", "#8fa0b4", "#cfd6de"];
export const nowColour = "#ffb545";
export const laterOpacity = 0.2;
export const clearOpacity = 0.28;
export const nearNow = 120;
export const darkUnder = 0x70;

const right = Math.PI / 2;
const channels = (hex: string): number[] => [1, 3, 5].map((from) => parseInt(hex.slice(from, from + 2), 16));

export function shadesOf(colour: string | null | undefined): readonly string[] {
  if (colour === null || colour === undefined || !/^#[0-9a-f]{6}$/i.test(colour)) return doneShades;
  const shown = channels(shownColour(colour));
  if (Math.hypot(...channels(nowColour).map((one, index) => one - shown[index])) < nearNow) return doneShades;
  return (Math.max(...shown) < darkUnder ? [0, 0.12, 0.24] : [0, -0.2, 0.22]).map((by) => `#${shown.map((one) => Math.round(by < 0 ? one * (1 + by) : one + (255 - one) * by).toString(16).padStart(2, "0")).join("")}`);
}

export function pieceShape(mesh: PlateMesh, first: number, count: number): { positions: Float32Array; indices: Uint32Array } {
  const corners = mesh.indices.subarray(first, first + count);
  let low = Infinity;
  let high = -1;
  for (const corner of corners) {
    if (corner < low) low = corner;
    if (corner > high) high = corner;
  }
  const seen = new Int32Array(Math.max(0, high - low + 1)).fill(-1);
  const points = new Float32Array(Math.min(count, seen.length) * 3);
  const indices = new Uint32Array(count);
  let made = 0;
  for (let i = 0; i < count; i++) {
    const at = corners[i] - low;
    if (seen[at] < 0) {
      for (let axis = 0; axis < 3; axis++) points[made * 3 + axis] = mesh.positions[corners[i] * 3 + axis];
      seen[at] = made;
      made += 1;
    }
    indices[i] = seen[at];
  }
  return { positions: points.slice(0, made * 3), indices };
}

export function createPieces3d(mesh: PlateMesh, ids: readonly string[], colour?: string | null): Pieces3d {
  const flatShading = mesh.indices.length / 3 > mostCreased;
  const solid = (paint: string, more: Record<string, unknown> = {}): MeshStandardMaterial => new MeshStandardMaterial({ color: paint, roughness: 0.72, metalness: 0.04, flatShading, ...more });
  const faint = (opacity: number): Record<string, unknown> => ({ transparent: true, opacity, depthWrite: false });
  const shades = shadesOf(colour);
  const done = shades.map((shade) => solid(shade));
  const clear = shades.map((shade) => solid(shade, faint(clearOpacity)));
  const now = solid(nowColour, { emissive: nowColour, emissiveIntensity: 0.28 });
  const later = solid("#c8d2de", faint(laterOpacity));
  const group = new Group();
  const geometries: BufferGeometry[] = [];
  const pieces = new Map(
    ids.map((id, index) => {
      const part = mesh.header.parts[index];
      const { positions, indices } = pieceShape(mesh, part.first, part.count);
      const faced = flatShading ? null : creased(positions, indices);
      const geometry = new BufferGeometry();
      geometry.setAttribute("position", new BufferAttribute(faced?.positions ?? positions, 3));
      if (faced !== null) geometry.setAttribute("normal", new BufferAttribute(faced.normals, 3));
      geometry.setIndex(new BufferAttribute(faced?.indices ?? indices, 1));
      geometries.push(geometry);
      const shape = new Mesh(geometry, done[index % done.length]);
      shape.frustumCulled = false;
      const lying = new Group();
      lying.add(shape);
      const standing = new Group();
      standing.add(lying);
      group.add(standing);
      return [id, { shape, lying, standing, index }] as const;
    }),
  );
  return {
    group,
    materials: [...done, ...clear, now, later],
    place(placings) {
      for (const one of placings) {
        const piece = pieces.get(one.id);
        if (piece === undefined) continue;
        const { shape, lying, standing, index } = piece;
        standing.visible = one.look !== "hidden";
        standing.position.set(one.at[0], one.at[1], one.at[2]);
        standing.rotation.x = one.tilt.axis === "x" ? one.tilt.quarters * right : 0;
        standing.rotation.y = one.tilt.axis === "y" ? one.tilt.quarters * right : 0;
        lying.rotation.z = (-one.yaw * Math.PI) / 180;
        shape.position.set(-one.middle[0], -one.middle[1], -one.middle[2]);
        shape.material = one.look === "now" ? now : one.look === "later" ? later : one.look === "clear" ? clear[index % clear.length] : done[index % done.length];
        shape.renderOrder = one.look === "later" ? 2 : one.look === "clear" ? 1 : 0;
      }
    },
    dispose() {
      for (const geometry of geometries) geometry.dispose();
    },
  };
}
