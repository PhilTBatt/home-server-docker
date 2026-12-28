import type { Block, Scene } from "./goals.js";

export type Room = { name: string; left: number; back: number; wide: number; deep: number; free: boolean[] };
export type Thing = { x: number; z: number; w: number; d: number; h: number; up: number };
export type Plan = { name: string; start: [number, number]; things: Thing[] };
export type Cover = { mark: (x: number, z: number, step: number) => void; share: () => number; first: number[]; hits: number[] };

export const roomWide = 2400;
export const roomDeep = 1800;
export const cell = 100;
export const across = roomWide / cell;
export const along = roomDeep / cell;
export const sweep = 150;
export const wallHigh = 300;
export const wallThick = 50;
export const headroom = 250;
export const cutAt = 160;
export const wallCut = 60;

const box = (x: number, z: number, w: number, d: number, h: number, up = 0): Thing => ({ x, z, w, d, h, up });

function table(x: number, z: number, w: number, d: number, h: number, leg: number): Thing[] {
  const legs = [[x, z], [x + w - leg, z], [x, z + d - leg], [x + w - leg, z + d - leg]].map(([a, b]) => box(a as number, b as number, leg, leg, h - 30));
  return [...legs, box(x, z, w, d, 30, h - 30)];
}

export const plans: readonly Plan[] = [
  { name: "Bedroom", start: [500, 1300], things: [box(1500, 0, 900, 900, 350), box(1100, 0, 300, 300, 450), box(100, 100, 400, 300, 700), box(2050, 1450, 220, 220, 280)] },
  { name: "Study", start: [350, 500], things: [...table(1300, 1150, 1000, 550, 720, 50), ...table(1000, 500, 380, 380, 440, 40), box(0, 1000, 250, 800, 1500), box(1900, 0, 500, 300, 600)] },
  { name: "Lounge", start: [400, 400], things: [box(500, 1350, 1300, 450, 700), ...table(1000, 600, 700, 400, 400, 50), box(2100, 100, 200, 200, 500), box(0, 900, 200, 450, 500)] },
  { name: "Hall", start: [300, 1400], things: [box(1000, 0, 100, 1000, 1000), box(1750, 800, 100, 1000, 1000), box(300, 150, 350, 250, 200), box(2050, 350, 200, 300, 150)] },
];

export function sceneOf(plan: Plan): Scene {
  const [sx, sz] = plan.start;
  const blocks: Block[] = [
    [-wallThick, -wallThick, roomWide + wallThick * 2, wallThick],
    [-wallThick, roomDeep, roomWide + wallThick * 2, wallThick],
    [-wallThick, 0, wallThick, roomDeep],
    [roomWide, 0, wallThick, roomDeep],
  ].map(([x, z, w, d]) => blockOf(box(x as number, z as number, w as number, d as number, wallHigh), sx, sz));
  for (const thing of plan.things) blocks.push(blockOf(thing, sx, sz));
  const free: boolean[] = [];
  for (let row = 0; row < along; row += 1) {
    for (let col = 0; col < across; col += 1) {
      const x = (col + 0.5) * cell;
      const z = (row + 0.5) * cell;
      free.push(!plan.things.some((one) => one.up < headroom && x > one.x && x < one.x + one.w && z > one.z && z < one.z + one.d));
    }
  }
  return { floor: null, blocks, pushes: [], load: 0, target: null, room: { name: plan.name, left: -sx, back: -sz, wide: roomWide, deep: roomDeep, free } };
}

export function cutDown(scene: Scene): Block[] {
  if (scene.room === null) return scene.blocks;
  const { left, back, wide, deep } = scene.room;
  return scene.blocks.flatMap((block): Block[] => {
    const low = block.at[1] - block.size[1] / 2;
    const outside = block.at[0] < left || block.at[0] > left + wide || block.at[2] < back || block.at[2] > back + deep;
    const high = Math.min(block.at[1] + block.size[1] / 2, outside ? wallCut : cutAt);
    return high <= low ? [] : [{ at: [block.at[0], (low + high) / 2, block.at[2]], size: [block.size[0], high - low, block.size[2]] }];
  });
}

export function covered(cover: { readonly first: readonly number[] }, room: Room, step: number): number {
  let done = 0;
  let all = 0;
  room.free.forEach((free, at) => {
    if (!free) return;
    all += 1;
    const first = cover.first[at] as number;
    if (first !== -1 && first <= step) done += 1;
  });
  return done / all;
}

export function middleOf(room: Room, at: number): [number, number] {
  return [room.left + ((at % across) + 0.5) * cell, room.back + (Math.floor(at / across) + 0.5) * cell];
}

function blockOf(thing: Thing, sx: number, sz: number): Block {
  return { at: [thing.x + thing.w / 2 - sx, thing.up + thing.h / 2, thing.z + thing.d / 2 - sz], size: [thing.w, thing.h, thing.d] };
}

export function coverOf(room: Room): Cover {
  const first = new Array<number>(room.free.length).fill(-1);
  const all = room.free.reduce((sum, one) => sum + (one ? 1 : 0), 0);
  let done = 0;
  return {
    first,
    hits: [],
    share: () => done / all,
    mark(x, z, step) {
      const px = x - room.left;
      const pz = z - room.back;
      const low = Math.max(0, Math.ceil((px - sweep) / cell - 0.5));
      const high = Math.min(across - 1, Math.floor((px + sweep) / cell - 0.5));
      const top = Math.max(0, Math.ceil((pz - sweep) / cell - 0.5));
      const bottom = Math.min(along - 1, Math.floor((pz + sweep) / cell - 0.5));
      for (let row = top; row <= bottom; row += 1) {
        for (let col = low; col <= high; col += 1) {
          const at = row * across + col;
          if (first[at] !== -1 || room.free[at] !== true) continue;
          const dx = (col + 0.5) * cell - px;
          const dz = (row + 0.5) * cell - pz;
          if (dx * dx + dz * dz > sweep * sweep) continue;
          first[at] = step;
          done += 1;
        }
      }
    },
  };
}

export const rooms: readonly Scene[] = plans.map(sceneOf);
