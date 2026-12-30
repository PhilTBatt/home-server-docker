import type { Built, Made, Solid3 } from "./engine.js";
import type { Design, Joint } from "./model.js";
import { framesOf, limitsOf, linked, posesOf, restOf, secondsOf, type Moves, type Values } from "./motion.js";
import { boxOf as placedBox, type Mat, type V3 } from "./pose.js";
import type { Box3 } from "./snap.js";

export type Stop = { frame: number; a: string; b: string; at: Box3 | null; say: string };
export type Tape = { joints: string[]; frames: number[][]; seconds: number[]; stop: Stop | null; notes: string[]; ms: number };

export const touch = 0.03;
export const steps = { turn: 1.5, slide: 0.4 } as const;
export const pushMost = { turn: 6, slide: 0.8 } as const;
export const reach = { turn: 24, slide: 12 } as const;
export const mostMs = 45000;

type Local = { made: Made; min: V3; max: V3 };

export function runDesign(built: Built, design: Design, clock: () => number = () => Date.now(), fine = 1): Tape {
  const began = clock();
  const joints = design.joints.map((joint) => joint.id);
  const frames = framesOf(design, fine);
  const seconds = secondsOf(design, frames);
  const notes: string[] = [];
  const name = (id: string) => design.parts.find((one) => one.id === id)?.name ?? id;
  const locals = new Map<string, Local>();
  for (const made of built.parts) {
    const box = made.local.boundingBox();
    locals.set(made.id, { made, min: box.min, max: box.max });
  }
  const rest = restOf(design);
  const byPart = new Map(design.joints.map((joint) => [joint.part, joint]));
  const moving = new Set<string>();
  const ridersOf = new Map<string, string[]>();
  for (const part of design.parts) {
    const chain: string[] = [];
    let moves = false;
    let at: string | null = part.id;
    for (let depth = 0; at !== null && depth < 64; depth += 1) {
      const joint = byPart.get(at);
      if (joint === undefined) break;
      chain.push(joint.id);
      moves ||= joint.kind !== "fixed";
      at = joint.on;
    }
    if (moves) moving.add(part.id);
    for (const id of chain) ridersOf.set(id, [...(ridersOf.get(id) ?? []), part.id]);
  }
  for (const link of design.links) if (link.kind === "rod" && link.rod !== null) moving.add(link.rod);

  const cache = new Map<string, { key: string; solid: Solid3 }>();
  const bin: Solid3[] = [];
  const solidAt = (id: string, pose: Mat): Solid3 | null => {
    const local = locals.get(id);
    if (local === undefined) return null;
    if (!moving.has(id)) return local.made.world;
    const key = pose.map((one) => one.toFixed(4)).join(",");
    const held = cache.get(id);
    if (held !== undefined && held.key === key) return held.solid;
    if (held !== undefined) held.solid.delete();
    const solid = local.made.local.transform(pose);
    cache.set(id, { key, solid });
    return solid;
  };
  const boxAt = (id: string, pose: Mat): Box3 | null => {
    const local = locals.get(id);
    return local === undefined ? null : placedBox(pose, local.min, local.max);
  };
  const apart = (a: Box3, b: Box3): boolean => {
    for (let k = 0; k < 3; k += 1) if ((a.min[k] as number) > (b.max[k] as number) || (a.max[k] as number) < (b.min[k] as number)) return true;
    return false;
  };
  type Hit = { a: string; b: string; volume: number; at: Box3 };
  const met = new Map<string, Map<string, { solidA: Solid3; solidB: Solid3; hit: Hit | null }>>();
  const hitBetween = (a: string, b: string, poses: Moves): Hit | null => {
    const poseA = poses[a];
    const poseB = poses[b];
    if (poseA === undefined || poseB === undefined) return null;
    const boxA = boxAt(a, poseA);
    const boxB = boxAt(b, poseB);
    if (boxA === null || boxB === null || apart(boxA, boxB)) return null;
    const solidA = solidAt(a, poseA);
    const solidB = solidAt(b, poseB);
    if (solidA === null || solidB === null) return null;
    const others = met.get(a) ?? new Map<string, { solidA: Solid3; solidB: Solid3; hit: Hit | null }>();
    const before = others.get(b);
    if (before !== undefined && before.solidA === solidA && before.solidB === solidB) return before.hit;
    const both = solidA.intersect(solidB);
    const volume = both.isEmpty() ? 0 : both.volume();
    const at = volume > touch ? both.boundingBox() : null;
    both.delete();
    const hit = at === null ? null : { a, b, volume, at };
    met.set(a, others.set(b, { solidA, solidB, hit }));
    return hit;
  };
  const all = [...locals.keys()];
  const hitsFor = (ids: readonly string[], values: Values, giving: ReadonlySet<string> | null = null): Hit | null => {
    const poses = posesOf(design, values, rest);
    const mine = new Set(ids);
    for (const id of ids) {
      for (const other of all) {
        if (mine.has(other) || giving?.has(other) === true) continue;
        const hit = hitBetween(id, other, poses);
        if (hit !== null) return hit;
      }
    }
    return null;
  };
  const anyHit = (values: Values): Hit | null => {
    const poses = posesOf(design, values, rest);
    for (let i = 0; i < all.length; i += 1) {
      for (let j = i + 1; j < all.length; j += 1) {
        const a = all[i] as string;
        const b = all[j] as string;
        if (!moving.has(a) && !moving.has(b)) continue;
        const hit = hitBetween(a, b, poses);
        if (hit !== null) return hit;
      }
    }
    return null;
  };

  const values: Values = {};
  for (const joint of design.joints) values[joint.id] = 0;
  const first = design.drive[0];
  const startValues = (): Values => {
    const start = { ...values };
    if (first !== undefined && frames[0] !== undefined) start[first.joint] = frames[0].value;
    return start;
  };
  const held = new Set<string>([...design.drive.map((phase) => phase.joint), ...design.joints.filter((joint) => joint.free || joint.spring !== "none").map((joint) => joint.id)]);
  const clamp = (design1: Design, joint: Joint, value: number): number => {
    const range = limitsOf(design1, joint);
    return Math.max(range.min, Math.min(range.max, value));
  };
  const settle = (joint: Joint, current: Values): Values => {
    const riders = ridersOf.get(joint.id) ?? [joint.part];
    const kind = joint.kind === "slide" ? "slide" : "turn";
    const step = steps[kind];
    const from = current[joint.id] ?? 0;
    const hit = (value: number, giving: ReadonlySet<string> | null = null) => hitsFor(riders, linked(design, { ...current, [joint.id]: value }, held).values, giving) !== null;
    const others = new Set(gives.filter((id) => !riders.includes(id)));
    const edge = (clear: number, blocked: number, giving: ReadonlySet<string> | null = null): number => {
      let lo = clear;
      let hi = blocked;
      for (let turn = 0; turn < 7; turn += 1) {
        const mid = (lo + hi) / 2;
        if (hit(mid, giving)) hi = mid;
        else lo = mid;
      }
      return lo;
    };
    const escapeFrom = (dir: 1 | -1, giving: ReadonlySet<string> | null): number | null => {
      const most = Math.ceil(pushMost[kind] / step);
      for (let k = 1; k <= most; k += 1) {
        const value = clamp(design, joint, from + dir * k * step);
        if (!hit(value, giving)) return edge(value, value - dir * step, giving);
        if (value !== from + dir * k * step) return null;
      }
      return null;
    };
    const escape = (dir: 1 | -1): number | null => escapeFrom(dir, null) ?? (others.size > 0 && hit(from, others) ? escapeFrom(dir, others) : null);
    const blocked = hit(from);
    if (joint.free) {
      if (!blocked) return current;
      const ways: (1 | -1)[] = joint.spring === "more" ? [1] : joint.spring === "less" ? [-1] : [1, -1];
      const found = ways.map(escape).filter((one): one is number => one !== null).sort((a, b) => Math.abs(a - from) - Math.abs(b - from))[0];
      return found === undefined ? current : { ...current, [joint.id]: found };
    }
    const dir: 1 | -1 = joint.spring === "more" ? 1 : -1;
    if (blocked) {
      const found = escape(dir === 1 ? -1 : 1);
      return found === null ? current : { ...current, [joint.id]: found };
    }
    let at = from;
    const most = Math.ceil(reach[kind] / step);
    for (let k = 1; k <= most; k += 1) {
      const next = clamp(design, joint, from + dir * k * step);
      if (next === at) break;
      if (hit(next)) return { ...current, [joint.id]: edge(at, next) };
      at = next;
    }
    return { ...current, [joint.id]: at };
  };

  const gives = design.joints.filter((joint) => joint.spring !== "none" || joint.free).map((joint) => joint.part);
  const loose = [...design.joints.filter((joint) => joint.free), ...design.joints.filter((joint) => !joint.free && joint.spring !== "none")];
  const taped: number[][] = [];
  let stop: Stop | null = null;
  let now = startValues();
  for (let at = 0; at < frames.length; at += 1) {
    const frame = frames[at] as (typeof frames)[number];
    const phase = design.drive[frame.phase];
    if (phase === undefined) break;
    const joint = design.joints.find((one) => one.id === phase.joint);
    if (joint === undefined) break;
    const range = limitsOf(design, joint);
    if (frame.value < range.min - 1e-6 || frame.value > range.max + 1e-6) {
      stop = { frame: at, a: joint.part, b: joint.part, at: null, say: `${name(joint.part)} reaches the end of its travel here.` };
      break;
    }
    const before = now;
    const joined = linked(design, { ...now, [phase.joint]: frame.value }, held);
    if (joined.problem !== null) {
      stop = { frame: at, a: joint.part, b: joint.part, at: null, say: joined.problem };
      break;
    }
    now = joined.values;
    for (let round = 0; round < 3 && loose.length > 0; round += 1) {
      let changed = false;
      for (const one of loose) {
        const next = settle(one, now);
        if (next !== now && Math.abs((next[one.id] ?? 0) - (now[one.id] ?? 0)) > 1e-4) changed = true;
        now = linked(design, next, held).values;
      }
      if (!changed) break;
    }
    const hit = anyHit(now);
    if (hit !== null) {
      taped.push(joints.map((id) => now[id] ?? 0));
      stop = { frame: taped.length - 1, a: hit.a, b: hit.b, at: hit.at, say: at === 0 ? `${name(hit.a)} and ${name(hit.b)} are in each other's way before it starts.` : `It stops here: ${name(hit.a)} hits ${name(hit.b)}.` };
      now = before;
      break;
    }
    taped.push(joints.map((id) => now[id] ?? 0));
    if (clock() - began > mostMs) {
      notes.push("It was taking too long to work out, so this is as far as it got.");
      break;
    }
  }
  for (const one of cache.values()) one.solid.delete();
  for (const one of bin) one.delete();
  return { joints, frames: taped, seconds: seconds.slice(0, taped.length), stop, notes, ms: clock() - began };
}
