import type { Drawn } from "../forge/engine.js";
import type { Axis, Design, Joint } from "../forge/model.js";
import { ratioWords } from "../forge/motion.js";
import type { Answer } from "../forge/protocol.js";
import { boxOf, multiply } from "../forge/pose.js";
import { movesOf, restOf, type Values } from "../forge/motion.js";
import { guessSeconds, lead, most, tail, type Apart, type Explanation, type Moment, type V3 } from "./format.js";

export type Boxed3 = { id: string; min: V3; max: V3 };
export type Tried = (design: Design) => Promise<Answer>;
export type Plan = { steps: Apart[]; together: string[] };

const compass: readonly { axis: Axis; k: 0 | 1 | 2; way: 1 | -1 }[] = [
  { axis: "z", k: 2, way: 1 },
  { axis: "x", k: 0, way: 1 },
  { axis: "x", k: 0, way: -1 },
  { axis: "y", k: 1, way: -1 },
  { axis: "y", k: 1, way: 1 },
];
const round = (value: number) => Math.round(value * 10) / 10;

export function boxesOf(design: Design, drawn: readonly Drawn[]): Boxed3[] {
  const rest = restOf(design);
  return drawn.map((part) => ({ id: part.id, ...boxOf(rest[part.id] as number[], part.min, part.max) }));
}

export function standingAt(design: Design, values: Values): Design {
  if (Object.values(values).every((one) => one === 0)) return design;
  const rest = restOf(design);
  const moves = movesOf(design, values);
  const degrees = (value: number) => (value * 180) / Math.PI;
  return {
    ...design,
    parts: design.parts.map((part) => {
      const move = moves[part.id];
      if (move === undefined) return part;
      const m = multiply(move, rest[part.id] as number[]) as [number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number];
      const upright = Math.abs(m[2]) > 0.999999;
      const turn: V3 = [upright ? 0 : degrees(Math.atan2(m[6], m[10])), degrees(Math.asin(Math.max(-1, Math.min(1, -m[2])))), degrees(upright ? Math.atan2(-m[4], m[5]) : Math.atan2(m[1], m[0]))];
      return { ...part, at: [m[12], m[13], m[14]], turn };
    }),
  };
}

export function slideOut(design: Design, part: string, staying: readonly string[], axis: Axis, far: number): Design {
  const joint: Joint = { id: "out", part, on: null, kind: "slide", at: [0, 0, 0], axis, min: null, max: null, spring: "none", free: false };
  return { ...design, parts: design.parts.filter((one) => one.id === part || staying.includes(one.id)), joints: [joint], links: [], drive: [{ joint: "out", by: "hand", from: 0, to: round(far), rpm: 10 }], back: false, ends: "runs" };
}

export async function planApart(design: Design, boxes: readonly Boxed3[], tried: Tried, clock: () => number = () => Date.now(), mostMs = 15000): Promise<Plan> {
  const began = clock();
  const box = new Map(boxes.map((one) => [one.id, one]));
  let left = boxes.map((one) => one.id);
  const span = Math.max(...boxes.flatMap((one) => [0, 1, 2].map((k) => (one.max[k] as number) - (one.min[k] as number))), 1);
  const gap = Math.max(6, span * 0.12);
  const out: { id: string; k: 0 | 1 | 2; way: 1 | -1; far: number }[] = [];
  for (let going = true; going && left.length > 1; ) {
    going = false;
    const order = [...left].sort((a, b) => (box.get(b) as Boxed3).max[2] - (box.get(a) as Boxed3).max[2]);
    for (const id of order) {
      const own = box.get(id) as Boxed3;
      const others = left.filter((one) => one !== id);
      let found: (typeof out)[number] | null = null;
      for (const { axis, k, way } of compass) {
        const edge = way === 1 ? Math.max(...others.map((one) => (box.get(one) as Boxed3).max[k])) - own.min[k] : own.max[k] - Math.min(...others.map((one) => (box.get(one) as Boxed3).min[k]));
        const far = Math.max(gap, edge + gap);
        const answer = await tried(slideOut(design, id, others, axis, way * Math.max(1, edge)));
        if (clock() - began > mostMs) return { steps: stepsFor(out, box, gap), together: left };
        if (answer.kind === "ran" && answer.tape.stop === null && answer.tape.frames.length > 0) {
          found = { id, k, way, far };
          break;
        }
      }
      if (found === null) continue;
      out.push(found);
      left = others;
      going = true;
      break;
    }
  }
  return { steps: stepsFor(out, box, gap), together: left };
}

function stepsFor(out: readonly { id: string; k: 0 | 1 | 2; way: 1 | -1; far: number }[], box: ReadonlyMap<string, Boxed3>, gap: number): Apart[] {
  const far = out.map((one) => one.far);
  for (let at = out.length - 2; at >= 0; at -= 1) {
    const one = out[at] as (typeof out)[number];
    const own = box.get(one.id) as Boxed3;
    for (let later = at + 1; later < out.length; later += 1) {
      const next = out[later] as (typeof out)[number];
      if (next.k !== one.k || next.way !== one.way) continue;
      const theirs = box.get(next.id) as Boxed3;
      const edge = one.way === 1 ? theirs.max[one.k] + (far[later] as number) + gap * 0.6 - own.min[one.k] : own.max[one.k] - (theirs.min[one.k] - (far[later] as number) - gap * 0.6);
      far[at] = Math.max(far[at] as number, edge);
    }
  }
  return out.map((one, at) => {
    const by: V3 = [0, 0, 0];
    by[one.k] = round(one.way * (far[at] as number));
    return { parts: [one.id], by };
  });
}

const safe = (text: string, limit: number): string => {
  const clean = text.replace(/[^\p{L}\p{N} .,:;'()/%+°×?!&-]/gu, " ").replace(/\s+/g, " ").trim();
  if (clean.length <= limit) return clean;
  const cut = clean.slice(0, limit);
  const stop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("; "));
  return stop > limit * 0.4 ? cut.slice(0, stop + 1) : `${cut.slice(0, cut.lastIndexOf(" "))}.`;
};

const counted = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
const plural = (count: number, one: string) => `${counted[count] ?? String(count)} ${one}${count === 1 ? "" : "s"}`;
const lower = (name: string) => (/^[A-Z][a-z]/.test(name) ? name.charAt(0).toLowerCase() + name.slice(1) : name);

export type Alike = { ids: string[]; name: string; does: string };

export function alike(design: Design): Alike[] {
  const out = new Map<string, Alike>();
  for (const part of design.parts) {
    const stem = part.name.replace(/[ ]+([A-Z]|\d{1,2}|one|two|three|four|five|six)$/i, "");
    const key = `${JSON.stringify(part.shape)}|${stem}`;
    const had = out.get(key);
    if (had === undefined) out.set(key, { ids: [part.id], name: part.name, does: part.does });
    else {
      had.ids.push(part.id);
      had.name = stem;
    }
  }
  return [...out.values()];
}

export type Given = { name: string; design: Design; plan: Plan | null; stops: string | null; model?: string; plate?: boolean };

export function firstGo({ name, design, plan, stops, model, plate = false }: Given): Explanation {
  const title = safe(name, most.name) || "My design";
  const kinds = alike(design);
  const phases = design.drive.length;
  const moments: Moment[] = [];
  const add = (moment: Moment) => moments.push(moment);
  const all = ["everything"];
  add({ id: "whole", title: "The whole thing", say: safe(`${title}, in ${plural(design.parts.length, plate ? "piece" : "part")}.`, most.say), look: "real", view: { on: all, from: [-64, 28] }, seconds: 5 });
  add({ id: "round", title: "From the other side", say: "", look: "real", view: { on: all, from: [22, 24] }, seconds: 7 });
  const apart = plan === null || plan.steps.length === 0 ? null : plan.steps.slice(0, most.steps * 2);
  if (apart !== null) add({ id: "apart", title: "What it's made of", say: apart.length < (plan?.steps.length ?? 0) ? "Here it is coming apart, as far as there's room to show." : plan !== null && plan.together.length > 1 ? "Here it is pulled apart, as far as it comes apart in straight lines." : "Here's everything it's made of.", look: "technical", view: { on: all, from: [-52, 22] }, apart, seconds: Math.min(most.seconds, Math.max(6, apart.length * 1.3 + 3)) });
  const room = Math.min(kinds.length, most.moments - 8);
  const time = kinds.slice(0, room).reduce((sum, kind) => sum + Math.max(4, lead + guessSeconds(`The ${kind.name}. ${kind.does}`) + tail), 0);
  const brief = time > most.film - 110;
  kinds.slice(0, room).forEach((kind, at) => {
    const label = safe(kind.name, most.label);
    const told = brief ? kind.does.replace(/([.?!]) .*$/s, "$1") : kind.does;
    const does = told === "" || (brief && guessSeconds(told) > 3.5) ? "" : ` ${told}`;
    const many = kind.ids.length > 1 ? `${plural(kind.ids.length, lower(label))}.` : `The ${lower(label)}.`;
    add({ id: `part-${at + 1}`, title: safe(kind.name, most.title), say: safe(`${many.charAt(0).toUpperCase()}${many.slice(1)}${does}`, most.say), look: "technical", view: { on: kind.ids, from: [-60 + (at % 3) * 14, 26], fill: 0.5 }, ...(apart === null ? {} : { apart }), light: kind.ids, labels: [{ on: kind.ids[0] as string, text: label }], seconds: 4 });
  });
  const rest = kinds.slice(room);
  if (rest.length > 0) add({ id: "rest", title: "And the rest", say: `And ${plural(rest.length, "more part")}, which there isn't room to name.`, look: "technical", view: { on: all, from: [-46, 24] }, ...(apart === null ? {} : { apart }), light: rest.flatMap((kind) => kind.ids), seconds: 4 });
  if (apart !== null) add({ id: "together", title: "Back together", say: "And back together again, the way it came apart.", look: "technical", view: { on: all, from: [-58, 24] }, seconds: Math.min(most.seconds, Math.max(6, apart.length * 1.1 + 3)) });
  if (phases > 0) {
    const ratio = ratioWords(design)[0]?.replace(/ At [\d.]+ turns a minute.*$/, "");
    add({ id: "moves", title: "How it moves", say: safe(stops !== null ? `This is how it moves. ${stops}` : `This is how it moves. ${ratio ?? ""}`, most.say), look: "technical", view: { on: all, from: [-72, 34] }, run: { name: "run", from: 0, to: phases }, seconds: 8 });
  }
  add({ id: "end", title: title.slice(0, most.title), say: plate ? "How the pieces fit together isn't in this file, so it isn't in this film." : "", look: "real", view: { on: all, from: [-56, 24] }, ...(phases > 0 && stops === null ? { run: { name: "run", from: 0, to: phases } } : {}), seconds: 6 });
  const notes: string[] = [];
  if (plate) notes.push("This is a print plate: the pieces are laid out flat for printing. The file doesn't say how they go together, so nothing here is about that.");
  if (plan !== null && plan.together.length > 1) notes.push(safe(`These wouldn't slide apart in a straight line without going through each other, so they're shown together: ${plan.together.map((id) => design.parts.find((one) => one.id === id)?.name ?? id).join(", ")}.`, most.note));
  if (design.sure === "guess") notes.push("The design says it's a best guess at the insides, not something that was checked.");
  if (design.note !== "") notes.push(safe(design.note, most.note));
  return { v: 1, name: title, about: "", scale: 1, stage: "bench", from: model === undefined ? { design } : { design, model }, surfaces: {}, coils: [], marks: [], trails: [], faces: [], runs: phases > 0 ? [{ name: "run", ops: [] }] : [], moments, notes, sources: [] };
}
