import { apply, boxOf, identity, multiply, rigidInverse, type Mat } from "../forge/pose.js";
import { movesOf, restOf, type Moves } from "../forge/motion.js";
import type { Design } from "../forge/model.js";
import { guessSeconds, lead, tail, weigh, type Arrow, type Axis3, type Cut, type Explanation, type Label, type Mark, type Moment, type Place, type Showing, type Tone, type V3 } from "./format.js";
import { between, framed, basisOf, swing, type Frame, type Pose } from "./lens.js";
import { facingSpot, type Shell, type Standing } from "./spots.js";
import { designFor, reachOf, restWorked, runOf, valuesAt, type Worked } from "./worked.js";

export type Bounds = { min: V3; max: V3 };
export type Voice = Readonly<Record<string, number>>;
export type Line = { text: string; from: number; to: number };
export type Beat = { moment: Moment; at: number; from: number; seconds: number; settled: number; speaks: number; spoken: number; act: [number, number]; still: number; lines: Line[]; run: { name: string | null; from: number; to: number; reach: number } };
export type PlacedPart = { id: string; shape: string; pose: Mat; seen: number; glass: number; lit: number };
export type PlacedCoil = { id: string; from: V3; to: V3; seen: number; glass: number; lit: number };
export type Slice = { axis: 0 | 1 | 2; at: number; keep: 1 | -1; whole: ReadonlySet<string> };
export type Look = { from: 0 | 1; to: 0 | 1; swept: number };
export type Tag = { key: string; text: string; point: V3; shown: number; moment: number; side?: Place };
export type Pointer = { key: string; path: V3[]; shown: number; tone: Tone };
export type Drawing = { mark: Mark; points: V3[]; shown: number; tone: Tone; was: Tone; turned: number };
export type Travel = { id: string; shown: number; at: number; share: number };
export type State = { t: number; beat: Beat; into: number; pose: Pose; look: Look; slice: Slice | null; parts: PlacedPart[]; coils: PlacedCoil[]; tags: Tag[]; pointers: Pointer[]; drawings: Drawing[]; travels: Travel[]; faces: Record<string, { from: Showing; to: Showing; swept: number }>; line: Line | null; fade: number; bounds: Bounds };
export type Film = ReturnType<typeof makeFilm>;

export const everything = "everything";
const fades = { seen: 0.7, tag: 0.35, look: 2.6, first: 0.9, last: 1.1 };
const swingMost = 26;
const none: readonly string[] = [];

export const smooth = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * t * (t * (t * 6 - 15) + 10));
export const glide = (t: number): number => {
  const ramp = 0.22;
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const top = 1 / (1 - ramp);
  if (t < ramp) return (top * t * t) / (2 * ramp);
  if (t > 1 - ramp) return 1 - (top * (1 - t) * (1 - t)) / (2 * ramp);
  return top * (t - ramp / 2);
};
const share = (t: number, from: number, to: number): number => (to <= from ? (t >= to ? 1 : 0) : Math.max(0, Math.min(1, (t - from) / (to - from))));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export { guessSeconds, lead, tail, weigh } from "./format.js";

export const captionMost = 84;

export function captions(text: string, most = captionMost): string[] {
  const out: string[] = [];
  for (const sentence of text.match(/[\s\S]+?(?:[.?!]+["'’”]*(?:\s+|$)|$)/g) ?? []) {
    const last = out[out.length - 1];
    if (last !== undefined && last.length + sentence.length <= most * 0.55) out[out.length - 1] = last + sentence;
    else out.push(...split(sentence, most));
  }
  return out;
}

function split(sentence: string, most: number): string[] {
  const out: string[] = [];
  let rest = sentence;
  while (rest.trimEnd().length > most) {
    const room = rest.slice(0, most + 1);
    const ends = [...room.matchAll(/[;:,]["'’”]* /g)].map((one) => (one.index ?? 0) + one[0].length).filter((one) => one >= most * 0.3 && rest.length - one >= most * 0.18);
    let at = ends[ends.length - 1] ?? room.lastIndexOf(" ") + 1;
    if (at <= 0) at = most;
    if (rest.length - at < most * 0.18) at = Math.max(1, rest.lastIndexOf(" ", Math.ceil(rest.length / 2)) + 1);
    out.push(rest.slice(0, at));
    rest = rest.slice(at);
  }
  if (rest !== "") out.push(rest);
  return out;
}

function linesOf(text: string, from: number, seconds: number): Line[] {
  const all = weigh(text);
  let done = 0;
  return captions(text).map((one) => {
    const start = from + (done / all) * seconds;
    done += weigh(one);
    return { text: one.trim(), from: start, to: from + (done / all) * seconds };
  });
}

const letter = /[\p{L}\p{N}]/u;

function saidAt(beat: { speaks: number; spoken: number }, text: string, words: string): number | null {
  const low = text.toLowerCase();
  const wanted = words.toLowerCase();
  let at = low.indexOf(wanted);
  if (at < 0 || text === "") return null;
  for (let next = at; next >= 0; next = low.indexOf(wanted, next + 1)) {
    if (letter.test(low[next - 1] ?? " ") || letter.test(low[next + wanted.length] ?? " ")) continue;
    at = next;
    break;
  }
  return beat.speaks + (weigh(text.slice(0, at)) / weigh(text)) * beat.spoken;
}

const ways: readonly V3[] = [-1, 0, 1].flatMap((x) => [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((z) => [x, y, z] as V3))).filter((one) => one.some((value) => value !== 0));

export function supports(positions: Float32Array): V3[] {
  const best = ways.map(() => ({ far: -Infinity, at: 0 }));
  for (let at = 0; at < positions.length; at += 3) ways.forEach((way, k) => {
    const far = (way[0] * (positions[at] as number) + way[1] * (positions[at + 1] as number) + way[2] * (positions[at + 2] as number)) / Math.hypot(...way);
    const one = best[k] as { far: number; at: number };
    if (far > one.far) {
      one.far = far;
      one.at = at;
    }
  });
  return [...new Set(best.map((one) => one.at))].map((at) => [positions[at], positions[at + 1], positions[at + 2]] as V3);
}

const corners = (box: Bounds): V3[] => Array.from({ length: 8 }, (_, k) => [k & 1 ? box.max[0] : box.min[0], k & 2 ? box.max[1] : box.min[1], k & 4 ? box.max[2] : box.min[2]] as V3);
const centre = (box: Bounds): V3 => [(box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2, (box.min[2] + box.max[2]) / 2];
const joined = (boxes: readonly Bounds[]): Bounds => {
  const min: V3 = [Infinity, Infinity, Infinity];
  const max: V3 = [-Infinity, -Infinity, -Infinity];
  for (const box of boxes) for (const k of [0, 1, 2] as const) {
    min[k] = Math.min(min[k], box.min[k]);
    max[k] = Math.max(max[k], box.max[k]);
  }
  return boxes.length === 0 ? { min: [-1, -1, -1], max: [1, 1, 1] } : { min, max };
};
const axisNumber = (axis: Axis3): 0 | 1 | 2 => (axis === "x" ? 0 : axis === "y" ? 1 : 2);
const moved = (pose: Mat, by: V3): Mat => (by[0] === 0 && by[1] === 0 && by[2] === 0 ? pose : [...pose.slice(0, 12), (pose[12] as number) + by[0], (pose[13] as number) + by[1], (pose[14] as number) + by[2], 1]);

function kept(box: Bounds, slice: Slice | null, id: string): Bounds {
  if (slice === null || slice.whole.has(id)) return box;
  const k = slice.axis;
  const out: Bounds = { min: [...box.min] as V3, max: [...box.max] as V3 };
  if (slice.keep === 1) out.min[k] = Math.min(box.max[k], Math.max(box.min[k], slice.at));
  else out.max[k] = Math.max(box.min[k], Math.min(box.max[k], slice.at));
  return out;
}

export function turnPath(at: V3, about: Axis3, by: number, r: number, mid = 90): V3[] {
  const k = axisNumber(about);
  const a = ((k + 1) % 3) as 0 | 1 | 2;
  const b = ((k + 2) % 3) as 0 | 1 | 2;
  const count = Math.max(8, Math.ceil(Math.abs(by) / 6));
  const start = ((mid - by / 2) * Math.PI) / 180;
  return Array.from({ length: count + 1 }, (_, one) => {
    const angle = start + ((by * Math.PI) / 180) * (one / count);
    const out: V3 = [...at];
    out[a] += r * Math.cos(angle);
    out[b] += r * Math.sin(angle);
    return out;
  });
}

export function markPoints(mark: Mark): V3[] {
  if (mark.kind === "line") return [mark.from, mark.to];
  const k = axisNumber(mark.across);
  const a = ((k + 1) % 3) as 0 | 1 | 2;
  const b = ((k + 2) % 3) as 0 | 1 | 2;
  return Array.from({ length: 73 }, (_, one) => {
    const angle = (one / 72) * Math.PI * 2;
    const out: V3 = [...mark.at];
    out[a] += mark.r * Math.cos(angle);
    out[b] += mark.r * Math.sin(angle);
    return out;
  });
}

export type Making = { explanation: Explanation; design: Design; boxOfShape: (run: string | null, part: string) => Bounds | null; worked: (run: string) => Worked | null; voice?: Voice; shellOf?: (run: string | null, part: string) => Shell | null };

export function makeFilm({ explanation, design, boxOfShape, worked, voice = {}, shellOf }: Making) {
  type Staged = { name: string | null; design: Design; worked: Worked; rest: Moves; back: Moves; swapped: ReadonlySet<string> };
  const staged = new Map<string | null, Staged>();
  const partShape = new Map(design.parts.map((part) => [part.id, JSON.stringify(part.shape)]));
  const stage = (name: string | null): Staged => {
    const known = staged.get(name);
    if (known !== undefined) return known;
    const own = designFor(design, runOf(explanation, name));
    const rest = restOf(own);
    const made: Staged = { name, design: own, worked: (name === null ? null : worked(name)) ?? restWorked(own), rest, back: Object.fromEntries(Object.entries(rest).map(([id, pose]) => [id, rigidInverse(pose)])), swapped: new Set(own.parts.filter((part) => partShape.get(part.id) !== JSON.stringify(part.shape)).map((part) => part.id)) };
    staged.set(name, made);
    return made;
  };
  const shapeKey = (on: Staged, id: string): string => (on.swapped.has(id) ? `${on.name}:${id}` : id);
  const ids = design.parts.map((part) => part.id);
  const coils = explanation.coils;
  const partsOf = (from: readonly string[]): string[] => (from.includes(everything) ? ids : [...from]);
  const posesFor = (name: string | null, progress: number): { on: Staged; moves: Moves } => {
    const on = stage(name);
    return { on, moves: movesOf(on.design, valuesAt(on.worked, progress)) };
  };

  type Off = Record<string, V3>;
  const zero: V3 = [0, 0, 0];
  const offs: Off[] = explanation.moments.map((moment) => {
    const out: Off = {};
    for (const step of moment.apart ?? []) for (const part of step.parts) {
      const had = out[part] ?? zero;
      out[part] = [had[0] + step.by[0], had[1] + step.by[1], had[2] + step.by[2]];
    }
    return out;
  });
  type Slide = { parts: string[]; from: Off; to: Off };
  const slidesFor = (at: number): Slide[] => {
    const now = explanation.moments[at]?.apart ?? [];
    const before = explanation.moments[at - 1]?.apart ?? [];
    const same = (a: { parts: string[]; by: V3 } | undefined, b: { parts: string[]; by: V3 } | undefined) => a !== undefined && b !== undefined && a.by.every((one, k) => one === b.by[k]) && a.parts.join() === b.parts.join();
    let common = 0;
    while (common < now.length && common < before.length && same(now[common], before[common])) common += 1;
    const current: Off = { ...(offs[at - 1] ?? {}) };
    const out: Slide[] = [];
    const push = (step: { parts: string[]; by: V3 }, way: 1 | -1) => {
      const from: Off = {};
      const to: Off = {};
      for (const part of step.parts) {
        const had = current[part] ?? zero;
        from[part] = had;
        to[part] = [had[0] + way * step.by[0], had[1] + way * step.by[1], had[2] + way * step.by[2]];
        current[part] = to[part];
      }
      out.push({ parts: step.parts, from, to });
    };
    for (const step of before.slice(common).reverse()) push(step, -1);
    for (const step of now.slice(common)) push(step, 1);
    return out;
  };

  const shapesAt = (name: string | null, progress: number, off: Off): { on: Staged; poses: Record<string, Mat>; moves: Moves } => {
    const { on, moves } = posesFor(name, progress);
    const poses: Record<string, Mat> = {};
    for (const id of ids) poses[id] = moved(multiply(moves[id] ?? identity, on.rest[id] ?? identity), off[id] ?? zero);
    return { on, poses, moves };
  };
  const pointOn = (part: string, at: V3, on: { moves: Moves }, off: Off): V3 => {
    const spot = apply(on.moves[part] ?? identity, at);
    const by = off[part] ?? zero;
    return [spot[0] + by[0], spot[1] + by[1], spot[2] + by[2]];
  };
  const worldBox = (on: Staged, poses: Record<string, Mat>, id: string): Bounds | null => {
    const local = boxOfShape(on.swapped.has(id) ? on.name : null, id);
    return local === null ? null : boxOf(poses[id] ?? identity, local.min, local.max);
  };

  const edges = new Map<string, V3[]>();
  const outline = (on: Staged, poses: Record<string, Mat>, id: string, slice: Slice | null): V3[] => {
    const run = on.swapped.has(id) ? on.name : null;
    const key = `${run ?? ""}|${id}`;
    let points = edges.get(key);
    if (points === undefined) {
      const shell = shellOf?.(run, id) ?? null;
      const local = boxOfShape(run, id);
      points = shell !== null ? supports(shell.positions) : local === null ? [] : corners(local);
      edges.set(key, points);
    }
    const pose = poses[id] ?? identity;
    const cut = slice === null || slice.whole.has(id) ? null : slice;
    return points.map((point) => {
      const spot = apply(pose, point);
      if (cut !== null) spot[cut.axis] = cut.keep === 1 ? Math.max(cut.at, spot[cut.axis]) : Math.min(cut.at, spot[cut.axis]);
      return spot;
    });
  };

  const runs: { name: string | null; from: number; to: number; reach: number }[] = [];
  for (const moment of explanation.moments) {
    const before = runs[runs.length - 1];
    const first = explanation.runs[0]?.name ?? null;
    const had = before ?? { name: first, from: 0, to: 0, reach: 0 };
    const name = moment.run?.name ?? had.name;
    const reach = name === null ? 0 : reachOf(stage(name).worked);
    const from = moment.run?.from ?? (name === had.name ? had.to : 0);
    runs.push({ name, from: Math.min(from, reach), to: Math.min(moment.run?.to ?? from, reach), reach });
  }

  const allBounds: Bounds[] = explanation.moments.map((moment, at) => {
    const run = runs[at] as (typeof runs)[number];
    const hidden = new Set(moment.hide ?? none);
    return joined(
      [run.from, run.to].flatMap((progress) => [offs[at], offs[at - 1]].filter((one): one is Off => one !== undefined).flatMap((off) => {
        const placed = shapesAt(run.name, progress, off);
        return ids.filter((id) => !hidden.has(id)).map((id) => worldBox(placed.on, placed.poses, id)).filter((one): one is Bounds => one !== null);
      })),
    );
  });

  const sliceOf = (moment: Moment | undefined): Slice | null => {
    const cut = moment?.cut;
    return cut === undefined ? null : { axis: axisNumber(cut.across), at: cut.at, keep: cut.keep === "more" ? 1 : -1, whole: new Set(cut.whole) };
  };
  const edgeOf = (cut: Cut | Slice, box: Bounds): number => {
    const k = "across" in cut ? axisNumber(cut.across) : cut.axis;
    const pad = (box.max[k] - box.min[k]) * 0.02 + 0.01;
    return cut.keep === "more" || cut.keep === 1 ? box.min[k] - pad : box.max[k] + pad;
  };

  const restPose = (at: number, frame: Frame): Pose => {
    const moment = explanation.moments[at] as Moment;
    const run = runs[at] as (typeof runs)[number];
    const slice = sliceOf(moment);
    const points: V3[] = [];
    const looked = new Set(partsOf(moment.view.on));
    for (const progress of run.from === run.to ? [run.to] : [run.from, (run.from + run.to) / 2, run.to]) {
      const placed = shapesAt(run.name, progress, offs[at] as Off);
      for (const id of ids) {
        if (!looked.has(id)) continue;
        points.push(...outline(placed.on, placed.poses, id, slice));
      }
      for (const mark of explanation.marks) if (looked.has(mark.id)) points.push(...markPoints(mark));
      for (const coil of coils) if (looked.has(coil.id)) points.push(pointOn(coil.from.part, coil.from.at, placed, offs[at] as Off), pointOn(coil.to.part, coil.to.at, placed, offs[at] as Off));
    }
    const labelled = (moment.labels?.length ?? 0) > 0;
    return framed(points, moment.view.from, moment.view.fill ?? 0.78, frame, labelled ? (frame.aspect > 1.2 ? 0.13 : 0.08) : 0, moment.view.shift);
  };

  const wide: Frame = { aspect: 2 };
  const beats: Beat[] = [];
  let clock = 0;
  explanation.moments.forEach((moment, at) => {
    const run = runs[at] as (typeof runs)[number];
    const pose = restPose(at, wide);
    const before = at === 0 ? pose : restPose(at - 1, wide);
    const turn = at === 0 ? 0 : swing(before, pose);
    const move = at === 0 ? 0 : turn < 0.5 ? 0.4 : Math.max(1.3, (turn * 1.875) / swingMost);
    const slides = slidesFor(at).length;
    const acts = run.from !== run.to || slides > 0;
    const spoken = moment.say === "" ? 0 : (voice[moment.id] ?? guessSeconds(moment.say));
    const needs = Math.max(moment.seconds ?? 0, spoken === 0 ? 0 : lead + spoken + tail, move + (acts ? Math.max(1.6, slides * 0.8) + 0.9 : 0.8), 2);
    const seconds = Math.round(needs * 1000) / 1000;
    const settled = Math.min(move, seconds);
    const hold = Math.min(1.1, seconds * 0.16);
    const when = moment.run?.when;
    const act: [number, number] = when === undefined ? [Math.min(settled * 0.8, seconds * 0.6), seconds - hold] : [when[0] * seconds, when[1] * seconds];
    beats.push({ moment, at, from: clock, seconds, settled, speaks: lead, spoken, act, still: Math.max(settled, Math.min(seconds - 0.3, act[1])), lines: linesOf(moment.say, clock + lead, spoken), run });
    clock += seconds;
  });
  const total = Math.round(clock * 1000) / 1000;

  const rests = new Map<string, Pose[]>();
  const posesOn = (frame: Frame): Pose[] => {
    const key = frame.aspect.toFixed(4);
    const known = rests.get(key);
    if (known !== undefined) return known;
    const made = explanation.moments.map((_, at) => restPose(at, frame));
    if (rests.size > 24) rests.clear();
    rests.set(key, made);
    return made;
  };

  const spots = new Map<string, V3 | null>();
  const spotFor = (k: number, on: string): V3 | null => {
    const key = `${k}|${on}`;
    const known = spots.get(key);
    if (known !== undefined) return known;
    const moment = explanation.moments[k] as Moment;
    const run = runs[k] as (typeof runs)[number];
    const placed = shapesAt(run.name, run.to, offs[k] as Off);
    const slice = sliceOf(moment);
    const box = worldBox(placed.on, placed.poses, on);
    if (shellOf === undefined || box === null) {
      spots.set(key, null);
      return null;
    }
    const out = new Set([...(moment.hide ?? []), ...(moment.glass ?? [])].filter((id) => id !== on));
    const standing: Standing[] = [];
    for (const id of ids) {
      const shell = out.has(id) ? null : shellOf(placed.on.swapped.has(id) ? placed.on.name : null, id);
      if (shell !== null) standing.push({ id, shell, pose: placed.poses[id] as Mat, cut: slice === null || slice.whole.has(id) ? null : slice });
    }
    const left = kept(box, slice, on);
    const spot = facingSpot(on, centre(left), basisOf(restPose(k, wide)).eye, standing, [(left.max[0] - left.min[0]) / 2, (left.max[1] - left.min[1]) / 2, (left.max[2] - left.min[2]) / 2]);
    const by = (offs[k] as Off)[on] ?? zero;
    const start = apply(rigidInverse(placed.moves[on] ?? identity), [spot[0] - by[0], spot[1] - by[1], spot[2] - by[2]]);
    spots.set(key, start);
    return start;
  };

  const beatAt = (t: number): Beat => {
    let found = beats[0] as Beat;
    for (const beat of beats) if (t >= beat.from) found = beat;
    return found;
  };

  const sliceAt = (at: number, into: number): Slice | null => {
    const beat = beats[at] as Beat;
    const now = sliceOf(beat.moment);
    const before = sliceOf(explanation.moments[at - 1]);
    const box = allBounds[at] as Bounds;
    if (now === null && before === null) return null;
    const start = Math.min(0.3, beat.seconds * 0.1);
    const across = now !== null && before !== null && (now.axis !== before.axis || now.keep !== before.keep);
    const usual: [number, number] = across ? [beat.settled * 0.32, beat.settled * 0.8] : [start, Math.min(beat.seconds * 0.6, start + 1.7)];
    const window: [number, number] = beat.moment.cut?.when === undefined ? usual : [beat.moment.cut.when[0] * beat.seconds, beat.moment.cut.when[1] * beat.seconds];
    const p = share(into, window[0], window[1]);
    if (now !== null && beat.moment.cut?.from !== undefined) return { ...now, at: lerp(beat.moment.cut.from, now.at, smooth(p)) };
    if (now !== null && before !== null && now.axis === before.axis && now.keep === before.keep) return { ...now, at: lerp(before.at, now.at, smooth(p)) };
    if (before === null && now !== null) return p <= 0 ? null : { ...now, at: lerp(edgeOf(now, box), now.at, smooth(p)) };
    if (now === null && before !== null) return p >= 1 ? null : { ...before, at: lerp(before.at, edgeOf(before, box), smooth(p)) };
    if (now === null || before === null) return null;
    return p < 0.5 ? { ...before, at: lerp(before.at, edgeOf(before, box), smooth(p * 2)) } : { ...now, at: lerp(edgeOf(now, box), now.at, smooth(p * 2 - 1)) };
  };

  const has = (list: readonly string[] | undefined, id: string): number => (list?.includes(id) === true ? 1 : 0);
  const eased = (at: number, into: number, pick: (moment: Moment) => number, over = fades.seen): number => {
    const now = pick(explanation.moments[at] as Moment);
    const moment = explanation.moments[at - 1];
    if (moment === undefined) return now;
    const before = pick(moment);
    return before === now ? now : lerp(before, now, smooth(share(into, 0.05, 0.05 + over)));
  };

  function at(time: number, frame: Frame): State {
    const t = Math.max(0, Math.min(total, time));
    const beat = beatAt(t);
    const into = t - beat.from;
    const k = beat.at;
    const moment = beat.moment;
    const poses = posesOn(frame);
    const settle = smooth(share(into, 0, beat.settled));
    const base = between(poses[Math.max(0, k - 1)] as Pose, poses[k] as Pose, k === 0 ? 1 : settle);
    const drift = 1 - 0.022 * smooth(share(into, 0, beat.seconds)) + 0.022 * (k === 0 ? 0 : 1 - settle) * -1;
    const pose: Pose = { ...base, yaw: base.yaw + 1.5 * Math.sin((t * 2 * Math.PI) / 23), pitch: base.pitch + 0.5 * Math.sin((t * 2 * Math.PI) / 17), dist: base.dist * drift };

    const progress = lerp(beat.run.from, beat.run.to, glide(share(into, beat.act[0], beat.act[1])));
    const off: Off = { ...(offs[k] as Off) };
    const slides = slidesFor(k);
    if (slides.length > 0) {
      const room = beat.act[1] - beat.act[0];
      const each = Math.min(2, room / slides.length);
      for (const id of new Set(slides.flatMap((one) => one.parts))) {
        for (let one = 0; one < slides.length; one += 1) {
          const slide = slides[one] as Slide;
          if (!slide.parts.includes(id)) continue;
          const begins = beat.act[0] + one * each;
          const p = smooth(share(into, begins, begins + each));
          const from = slide.from[id] ?? zero;
          const to = slide.to[id] ?? zero;
          const later = slides.slice(one + 1).some((next) => next.parts.includes(id) && into >= begins + each);
          if (later) continue;
          off[id] = [lerp(from[0], to[0], p), lerp(from[1], to[1], p), lerp(from[2], to[2], p)];
          if (into < begins + each) break;
        }
      }
    }
    const placed = shapesAt(beat.run.name, progress, off);
    const mates = k === 0 ? null : (runs[k - 1] as (typeof runs)[number]);
    const swap = mates !== null && mates.name !== beat.run.name && into < 0.9 ? { on: shapesAt(mates.name, mates.to, off), share: smooth(share(into, 0.1, 0.9)) } : null;
    const changed = swap === null ? [] : ids.filter((id) => shapeKey(swap.on.on, id) !== shapeKey(placed.on, id));
    const parts: PlacedPart[] = ids.map((id) => ({ id, shape: shapeKey(placed.on, id), pose: placed.poses[id] as Mat, seen: eased(k, into, (one) => 1 - has(one.hide, id)), glass: eased(k, into, (one) => has(one.glass, id)), lit: eased(k, into, (one) => has(one.light, id), 0.45) }));
    if (swap !== null) for (const id of changed) {
      const now = parts.find((one) => one.id === id);
      if (now === undefined) continue;
      parts.push({ ...now, shape: shapeKey(swap.on.on, id), pose: swap.on.poses[id] as Mat, seen: now.seen * (1 - swap.share) });
      now.seen *= swap.share;
    }
    const coilsNow: PlacedCoil[] = coils.map((coil) => ({ id: coil.id, from: pointOn(coil.from.part, coil.from.at, placed, off), to: pointOn(coil.to.part, coil.to.at, placed, off), seen: eased(k, into, (one) => 1 - has(one.hide, coil.id)), glass: eased(k, into, (one) => has(one.glass, coil.id)), lit: eased(k, into, (one) => has(one.light, coil.id), 0.45) }));
    const slice = sliceAt(k, into);

    const anchor = (on: string, given: V3 | undefined): V3 => {
      const part = ids.includes(on);
      const chosen = part ? (given ?? spotFor(k, on)) : undefined;
      if (chosen !== undefined && chosen !== null) return pointOn(on, chosen, placed, off);
      if (part) {
        const box = worldBox(placed.on, placed.poses, on);
        return box === null ? [0, 0, 0] : centre(kept(box, slice, on));
      }
      if (given !== undefined) return given;
      const coil = coilsNow.find((one) => one.id === on);
      if (coil !== undefined) return [(coil.from[0] + coil.to[0]) / 2, (coil.from[1] + coil.to[1]) / 2, (coil.from[2] + coil.to[2]) / 2];
      const mark = explanation.marks.find((one) => one.id === on);
      if (mark !== undefined) return mark.kind === "line" ? [(mark.from[0] + mark.to[0]) / 2, (mark.from[1] + mark.to[1]) / 2, (mark.from[2] + mark.to[2]) / 2] : (markPoints(mark)[14] as V3);
      const trail = explanation.trails.find((one) => one.id === on);
      return trail?.through[Math.floor(trail.through.length / 2)] ?? [0, 0, 0];
    };
    const cueOf = (one: { say?: string; text?: string }, which: number, floor: number): number => {
      const heard = saidAt(beat, moment.say, one.say ?? one.text ?? "");
      return Math.max(floor, heard === null ? beat.settled * 0.85 + which * 0.28 : heard - 0.2);
    };
    const leaving = 1 - share(into, beat.seconds - 0.22, beat.seconds - 0.02);
    const labelKey = (label: Label) => `${label.on}|${label.text}`;
    const next = explanation.moments[k + 1];
    const previous = explanation.moments[k - 1];
    const tags: Tag[] = (moment.labels ?? []).map((label, which) => {
      const stays = next?.labels?.some((one) => labelKey(one) === labelKey(label)) === true;
      const was = previous?.labels?.some((one) => labelKey(one) === labelKey(label)) === true;
      const cue = cueOf(label, which, beat.settled * 0.7);
      return { key: labelKey(label), text: label.text, point: anchor(label.on, label.at), shown: Math.min(was ? 1 : smooth(share(into, cue, cue + fades.tag)), stays ? 1 : leaving), moment: k, ...(label.side === undefined ? {} : { side: label.side }) };
    });
    const arrowPath = (arrow: Arrow): V3[] => {
      const from = anchor(arrow.on, arrow.at);
      if (arrow.push !== undefined) return [from, [from[0] + arrow.push[0], from[1] + arrow.push[1], from[2] + arrow.push[2]]];
      return arrow.turn === undefined ? [from] : turnPath(from, arrow.turn.about, arrow.turn.by, arrow.turn.r, arrow.turn.mid);
    };
    const pointers: Pointer[] = (moment.arrows ?? []).map((arrow, which) => {
      const cue = cueOf(arrow, which, beat.settled * 0.7);
      return { key: `${k}:${which}`, path: arrowPath(arrow), shown: Math.min(smooth(share(into, cue, cue + 0.6)), leaving), tone: arrow.tone ?? "plain" };
    });
    const drawings: Drawing[] = explanation.marks.map((mark) => {
      const here = moment.marks?.find((one) => one.id === mark.id);
      const there = previous?.marks?.find((one) => one.id === mark.id);
      const now = here === undefined ? 0 : 1;
      const before = there === undefined ? 0 : 1;
      const cue = Math.max(beat.settled * 0.72, (saidAt(beat, moment.say, mark.name) ?? 0) - 0.3);
      const shown = now === 1 ? (before === 1 ? 1 : smooth(share(into, cue, cue + 0.8))) : before === 1 ? 1 - smooth(share(into, 0, 0.4)) : 0;
      const tone = here?.tone ?? there?.tone ?? "plain";
      return { mark, points: shown > 0 ? markPoints(mark) : [], shown, tone, was: there?.tone ?? tone, turned: smooth(share(into, cue, cue + 0.5)) };
    }).filter((one) => one.shown > 0);
    const travels: Travel[] = explanation.trails.map((trail) => {
      const now = moment.trails?.find((one) => one.id === trail.id);
      const had = previous?.trails?.find((one) => one.id === trail.id);
      const stayed = had !== undefined && (had.when === undefined || trail.kind === "words");
      if (now === undefined) return { id: trail.id, shown: stayed ? 1 - smooth(share(into, 0, 0.5)) : 0, at: into + 1000, share: 1 };
      const [from, to] = now.when === undefined ? [beat.settled * 0.6, null] : [now.when[0] * beat.seconds, now.when[1] * beat.seconds];
      const there = stayed && now.when === undefined ? 1 : smooth(share(into, from, from + (to === null ? 0.6 : Math.min(0.35, (to - from) / 3))));
      const gone = to === null || trail.kind === "words" ? 0 : smooth(share(into, to - Math.min(0.35, (to - from) / 3), to));
      return { id: trail.id, shown: there * (1 - gone), at: into - from, share: glide(to === null ? share(into, beat.act[0], beat.act[1]) : share(into, from, to)) };
    }).filter((one) => one.shown > 0);
    const looks = moment.look === "technical" ? 1 : 0;
    const looked = (previous?.look ?? moment.look) === "technical" ? 1 : 0;
    const look: Look = { from: looked, to: looks, swept: looked === looks ? 1 : smooth(share(into, 0.15, Math.min(beat.seconds * 0.85, 0.15 + fades.look))) };
    const faces = Object.fromEntries(explanation.faces.map((face) => {
      const pictureIn = (upTo: number): Showing => {
        for (let one = upTo; one >= 0; one -= 1) {
          const found = explanation.moments[one]?.faces?.[face.id];
          if (found !== undefined) return found;
        }
        return "off";
      };
      return [face.id, { from: pictureIn(k - 1), to: pictureIn(k), swept: smooth(share(into, 0.3, 0.9)) }];
    }));
    return { t, beat, into, pose, look, slice, parts, coils: coilsNow, tags, pointers, drawings, travels, faces, line: beat.lines.find((line) => t >= line.from - 0.05 && t < line.to + 0.3) ?? null, fade: Math.min(k === 0 ? 0.25 + 0.75 * smooth(into / fades.first) : 1, k === beats.length - 1 ? 1 - 0.75 * smooth(share(into, beat.seconds - fades.last, beat.seconds)) : 1), bounds: allBounds[k] as Bounds };
  }

  const boxAt = (state: State, id: string): Bounds | null => {
    const part = state.parts.find((one) => one.id === id);
    if (part !== undefined) {
      const on = stage(state.beat.run.name);
      const local = boxOfShape(on.swapped.has(id) ? on.name : null, id);
      return local === null || part.seen < 0.5 ? null : kept(boxOf(part.pose, local.min, local.max), state.slice, id);
    }
    const coil = state.coils.find((one) => one.id === id);
    const r = coils.find((one) => one.id === id)?.r ?? 0;
    return coil === undefined ? null : { min: [0, 1, 2].map((k) => Math.min(coil.from[k] as number, coil.to[k] as number) - r) as V3, max: [0, 1, 2].map((k) => Math.max(coil.from[k] as number, coil.to[k] as number) + r) as V3 };
  };

  return { explanation, design, beats, total, at, boxAt, boundsAt: (k: number) => allBounds[k] as Bounds, stage: (name: string | null) => ({ design: stage(name).design, swapped: stage(name).swapped, worked: stage(name).worked }), runs: [...new Set(runs.map((one) => one.name))], restPose: (k: number, frame: Frame) => posesOn(frame)[k] as Pose };
}
