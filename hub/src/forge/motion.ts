import { envOf, evalNum, shifted, type Design, type Joint, type Num, type Op, type RodLink } from "./model.js";
import { about, along, apply, identity, multiply, placed, translation, type Mat, type V3 } from "./pose.js";

export type Values = Record<string, number>;
export type Moves = Record<string, Mat>;

export function numbersOf(design: Design): (value: Num | null) => number {
  const env = envOf(design);
  return (value) => (value === null ? 0 : (evalNum(value, env) ?? 0));
}

export function restOf(design: Design): Moves {
  const n = numbersOf(design);
  const out: Moves = {};
  for (const part of design.parts) out[part.id] = placed([n(part.at[0]), n(part.at[1]), n(part.at[2])], [n(part.turn[0]), n(part.turn[1]), n(part.turn[2])]);
  return out;
}

export function limitsOf(design: Design, joint: Joint): { min: number; max: number } {
  const n = numbersOf(design);
  return { min: joint.min === null ? -Infinity : n(joint.min), max: joint.max === null ? Infinity : n(joint.max) };
}

export function workingWith(design: Design, id: string): string[] {
  const partOf = (joint: string | null) => design.joints.find((one) => one.id === joint)?.part ?? null;
  const ties = [...design.joints.map((joint) => [joint.part, joint.on]), ...design.links.map((link) => (link.kind === "rod" ? [link.from.part, link.to.part, link.rod] : [partOf(link.from), partOf(link.to), partOf(link.frame)]))];
  const found = new Set([id]);
  for (let before = 0; before < found.size; ) {
    before = found.size;
    for (const tie of ties) if (tie.some((one) => one !== null && found.has(one))) for (const one of tie) if (one !== null) found.add(one);
  }
  return design.parts.map((part) => part.id).filter((one) => found.has(one));
}

export function dragOps(design: Design, id: string, to: [Num, Num, Num]): Op[] {
  const n = numbersOf(design);
  const held = design.parts.find((part) => part.id === id);
  if (held === undefined) return [];
  const by = to.map((one, k) => n(one) - n(held.at[k] as Num));
  const along = workingWith(design, id);
  return design.parts.filter((part) => along.includes(part.id)).map((part) => ({ op: "move", id: part.id, at: part === held ? to : (part.at.map((one, k) => shifted(one, by[k] as number, n(one))) as [Num, Num, Num]) }));
}

export function between(from: V3, to: V3): Mat {
  const a = Math.hypot(from[0], from[1], from[2]);
  const b = Math.hypot(to[0], to[1], to[2]);
  if (a < 1e-9 || b < 1e-9) return identity;
  const u: V3 = [from[0] / a, from[1] / a, from[2] / a];
  const v: V3 = [to[0] / b, to[1] / b, to[2] / b];
  const cross: V3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const dot = u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const sin = Math.hypot(cross[0], cross[1], cross[2]);
  if (sin < 1e-9) return dot > 0 ? identity : [-1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const k: V3 = [cross[0] / sin, cross[1] / sin, cross[2] / sin];
  const c = dot;
  const t = 1 - c;
  return [t * k[0] * k[0] + c, t * k[0] * k[1] + sin * k[2], t * k[0] * k[2] - sin * k[1], 0, t * k[0] * k[1] - sin * k[2], t * k[1] * k[1] + c, t * k[1] * k[2] + sin * k[0], 0, t * k[0] * k[2] + sin * k[1], t * k[1] * k[2] - sin * k[0], t * k[2] * k[2] + c, 0, 0, 0, 0, 1];
}

export function movesOf(design: Design, values: Values): Moves {
  const n = numbersOf(design);
  const byPart = new Map(design.joints.map((joint) => [joint.part, joint]));
  const done: Moves = {};
  const rods = new Map(design.links.filter((link): link is RodLink => link.kind === "rod" && link.rod !== null).map((link) => [link.rod as string, link]));
  const moveOf = (id: string, depth: number): Mat => {
    const known = done[id];
    if (known !== undefined) return known;
    const joint = byPart.get(id);
    let move: Mat = identity;
    if (joint !== undefined && depth < 64) {
      const base = joint.on === null ? identity : moveOf(joint.on, depth + 1);
      const value = values[joint.id] ?? 0;
      const at: V3 = [n(joint.at[0]), n(joint.at[1]), n(joint.at[2])];
      const own = joint.kind === "turn" ? about(at, joint.axis, value) : joint.kind === "slide" ? along(joint.axis, value) : identity;
      move = multiply(base, own);
    }
    done[id] = move;
    return move;
  };
  for (const part of design.parts) if (!rods.has(part.id)) moveOf(part.id, 0);
  for (const [id, link] of rods) {
    const fromRest: V3 = [n(link.from.at[0]), n(link.from.at[1]), n(link.from.at[2])];
    const toRest: V3 = [n(link.to.at[0]), n(link.to.at[1]), n(link.to.at[2])];
    const fromNow = apply(moveOf(link.from.part, 0), fromRest);
    const toNow = apply(moveOf(link.to.part, 0), toRest);
    const turn = between([toRest[0] - fromRest[0], toRest[1] - fromRest[1], toRest[2] - fromRest[2]], [toNow[0] - fromNow[0], toNow[1] - fromNow[1], toNow[2] - fromNow[2]]);
    done[id] = multiply(translation(fromNow), multiply(turn, translation([-fromRest[0], -fromRest[1], -fromRest[2]])));
  }
  return done;
}

export function posesOf(design: Design, values: Values, rest: Moves = restOf(design)): Moves {
  const moves = movesOf(design, values);
  const out: Moves = {};
  for (const part of design.parts) out[part.id] = multiply(moves[part.id] ?? identity, rest[part.id] ?? identity);
  return out;
}

export function rodGap(design: Design, link: RodLink, values: Values): number {
  const n = numbersOf(design);
  const fromRest: V3 = [n(link.from.at[0]), n(link.from.at[1]), n(link.from.at[2])];
  const toRest: V3 = [n(link.to.at[0]), n(link.to.at[1]), n(link.to.at[2])];
  const long = Math.hypot(toRest[0] - fromRest[0], toRest[1] - fromRest[1], toRest[2] - fromRest[2]);
  const moves = movesOf({ ...design, links: design.links.filter((one) => one.kind !== "rod") }, values);
  const a = apply(moves[link.from.part] ?? identity, fromRest);
  const b = apply(moves[link.to.part] ?? identity, toRest);
  return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) - long;
}

export type Linked = { values: Values; problem: string | null };

export function linked(design: Design, start: Values, held: ReadonlySet<string>): Linked {
  const n = numbersOf(design);
  const values: Values = { ...start };
  for (let pass = 0; pass < Math.max(2, design.links.length + 1); pass += 1) {
    let changed = false;
    for (const link of design.links) {
      if (link.kind !== "ratio" || held.has(link.to)) continue;
      const next = n(link.ratio) * ((values[link.from] ?? 0) - (link.frame === null ? 0 : (values[link.frame] ?? 0)));
      if (Math.abs(next - (values[link.to] ?? 0)) > 1e-9) {
        values[link.to] = next;
        changed = true;
      }
    }
    if (!changed) break;
  }
  for (const link of design.links) {
    if (link.kind !== "rod" || held.has(link.solve)) continue;
    const joint = design.joints.find((one) => one.id === link.solve);
    if (joint === undefined) continue;
    const range = limitsOf(design, joint);
    const step = joint.kind === "turn" ? 2 : 0.5;
    const from = values[link.solve] ?? 0;
    const within = (value: number) => Math.max(range.min, Math.min(range.max, value));
    const gapAt = (value: number) => rodGap(design, link, { ...values, [link.solve]: value });
    const here = gapAt(from);
    if (Math.abs(here) < 1e-6) continue;
    let found: number | null = null;
    for (let k = 1; k <= 120 && found === null; k += 1) {
      for (const side of [1, -1]) {
        const a = within(from + side * (k - 1) * step);
        const b = within(from + side * k * step);
        if (a === b) continue;
        const fa = gapAt(a);
        const fb = gapAt(b);
        if (fa === 0 || fa * fb > 0) continue;
        let lo = a;
        let hi = b;
        let flo = fa;
        for (let turn = 0; turn < 30; turn += 1) {
          const mid = (lo + hi) / 2;
          const fm = gapAt(mid);
          if (flo * fm <= 0) hi = mid;
          else {
            lo = mid;
            flo = fm;
          }
        }
        found = (lo + hi) / 2;
        break;
      }
    }
    if (found === null) return { values, problem: `The rod between ${link.from.part} and ${link.to.part} can't reach any further.` };
    values[link.solve] = found;
  }
  return { values, problem: null };
}

export type Frame = { phase: number; value: number };

export const turnStep = 3;
export const slideStep = 1;
export const mostFrames = 480;

export function framesOf(design: Design, fine = 1): Frame[] {
  const n = numbersOf(design);
  const out: Frame[] = [];
  const total = design.drive.reduce((sum, phase) => {
    const joint = design.joints.find((one) => one.id === phase.joint);
    return sum + Math.abs(n(phase.to) - n(phase.from)) / (joint?.kind === "slide" ? slideStep : turnStep);
  }, 0);
  const thin = Math.max(1, total / (design.back ? mostFrames / 2 : mostFrames)) / fine;
  design.drive.forEach((phase, at) => {
    const joint = design.joints.find((one) => one.id === phase.joint);
    const from = n(phase.from);
    const to = n(phase.to);
    const step = (joint?.kind === "slide" ? slideStep : turnStep) * thin;
    const count = Math.max(1, Math.ceil(Math.abs(to - from) / step));
    for (let k = at === 0 ? 0 : 1; k <= count; k += 1) out.push({ phase: at, value: from + ((to - from) * k) / count });
  });
  return out;
}

export function secondsOf(design: Design, frames: readonly Frame[]): number[] {
  const n = numbersOf(design);
  const out: number[] = [];
  frames.forEach((frame, at) => {
    const before = frames[at - 1];
    const phase = design.drive[frame.phase];
    if (before === undefined || phase === undefined || before.phase !== frame.phase) {
      out.push(at === 0 ? 0 : 0.03);
      return;
    }
    const joint = design.joints.find((one) => one.id === phase.joint);
    const rpm = Math.max(0.01, n(phase.rpm));
    const travel = Math.abs(frame.value - before.value);
    out.push(joint?.kind === "slide" ? travel / (rpm * (20 / 60)) : travel / (rpm * 6));
  });
  return out;
}

function times(value: number): string {
  const rounded = Number(value.toFixed(2));
  if (Math.abs(rounded - 1) < 1e-9) return "once";
  if (Math.abs(rounded - 2) < 1e-9) return "twice";
  if (Math.abs(rounded - 0.5) < 1e-9) return "half a turn";
  return `${rounded} times`;
}

export function ratioWords(design: Design): string[] {
  const n = numbersOf(design);
  const out: string[] = [];
  const partOf = (jointId: string) => {
    const joint = design.joints.find((one) => one.id === jointId);
    return { joint, name: design.parts.find((one) => one.id === joint?.part)?.name ?? jointId };
  };
  const driven = design.drive[0];
  const rpm = driven === undefined ? null : n(driven.rpm);
  for (const link of design.links) {
    if (link.kind !== "ratio") continue;
    const from = partOf(link.from);
    const to = partOf(link.to);
    if (from.joint === undefined || to.joint === undefined) continue;
    const ratio = n(link.ratio);
    if (from.joint.kind === "turn" && to.joint.kind === "turn") {
      const carried = link.frame === null ? "" : `, measured from ${partOf(link.frame).name}`;
      const rate = link.frame === null ? ratio : (linked({ ...design, links: design.links.filter((one) => one.kind === "ratio") }, { [link.from]: 1 }, new Set([link.from])).values[link.to] ?? 0);
      const speed = rpm !== null && driven?.joint === link.from && driven.by === "motor" ? ` At ${Number(rpm.toFixed(1))} turns a minute, ${to.name} does ${Number(Math.abs(rpm * rate).toFixed(1))}${carried}.` : "";
      out.push(`For each turn of ${from.name}, ${to.name} turns ${times(Math.abs(ratio))}${ratio < 0 ? " the other way" : " the same way"}${carried === "" ? "" : `, both${carried.slice(1)}`}.${speed}`);
    } else if (from.joint.kind === "turn" && to.joint.kind === "slide") out.push(`Each turn of ${from.name} moves ${to.name} ${Number(Math.abs(ratio * 360).toFixed(1))} mm.`);
    else if (from.joint.kind === "slide" && to.joint.kind === "turn") out.push(`Each millimetre ${from.name} moves turns ${to.name} ${Number(Math.abs(ratio).toFixed(1))} degrees.`);
  }
  return out;
}
