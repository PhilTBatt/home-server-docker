import type { Drawn } from "../forge/engine.js";
import type { Design } from "../forge/model.js";
import type { Answer } from "../forge/protocol.js";
import { boxOf, placed } from "../forge/pose.js";
import { restOf } from "../forge/motion.js";
import type { Loaded } from "./draw.js";
import type { Explanation, Problem, V3 } from "./format.js";
import { makeFilm, type Bounds, type Film, type Voice } from "./film.js";
import type { MovesKept } from "./moves-kept.js";
import { surfacesOf } from "./paints.js";
import { designFor, restWorked, runOf, unpacked, workedFrom, type Packed, type Worked } from "./worked.js";

export type Kept = { runs?: Record<string, Packed>; voice?: Voice; others?: readonly Packed[]; device?: MovesKept };
export type Maker = { draw(design: Design): Promise<Answer>; run(design: Design, fine?: number): Promise<Answer>; stop?: () => void };
export type Ready = { film: Film; loaded: Loaded; missing: string[]; again(explanation: Explanation, voice: Voice): Ready };

const grown = (into: Bounds | null, box: Bounds): Bounds => (into === null ? { min: [...box.min] as V3, max: [...box.max] as V3 } : { min: into.min.map((one, k) => Math.min(one, box.min[k] as number)) as V3, max: into.max.map((one, k) => Math.max(one, box.max[k] as number)) as V3 });

export async function prepare(explanation: Explanation, design: Design, maker: Maker, kept: Kept = {}, say: (words: string) => void = () => undefined): Promise<Ready | Problem> {
  say("Making the shapes.");
  const shapes = new Map<string, Drawn>();
  const missing: string[] = [];
  const drawn = await maker.draw(design);
  if (drawn.kind !== "drawn") return { problem: drawn.kind === "failed" ? drawn.words : "The shapes couldn't be made." };
  for (const part of drawn.parts) shapes.set(part.id, part);
  for (const one of drawn.problems) missing.push(one.problem);
  if (shapes.size === 0) return { problem: missing[0] ?? "There's nothing in this design to show." };
  const worked = new Map<string, Worked>();
  const used = new Set(explanation.moments.map((moment) => moment.run?.name).filter((name): name is string => name !== undefined));
  const own = new Map(design.parts.map((part) => [part.id, JSON.stringify(part.shape)]));
  for (const run of explanation.runs) {
    const made = designFor(design, runOf(explanation, run.name));
    const swapped = made.parts.filter((part) => own.get(part.id) !== JSON.stringify(part.shape));
    if (swapped.length > 0) {
      const answer = await maker.draw({ ...made, parts: swapped, joints: [], links: [], drive: [] });
      if (answer.kind !== "drawn") return { problem: answer.kind === "failed" ? answer.words : "The shapes couldn't be made." };
      for (const part of answer.parts) shapes.set(`${run.name}:${part.id}`, part);
    }
    const known = [kept.runs?.[run.name], ...(kept.others ?? [])].reduce<Worked | null>((found, one) => found ?? unpacked(made, one, run.fine), null);
    if (known !== null) {
      worked.set(run.name, known);
      continue;
    }
    if (!used.has(run.name)) {
      worked.set(run.name, restWorked(made));
      continue;
    }
    const before = (await kept.device?.find(made, run.fine)) ?? null;
    if (before !== null) {
      worked.set(run.name, before);
      continue;
    }
    say(`Working out how it moves: ${run.name}.`);
    const answer = await maker.run(made, run.fine);
    if (answer.kind !== "ran") return { problem: answer.kind === "failed" ? answer.words : `The run '${run.name}' couldn't be worked out.` };
    if (answer.tape.frames.length === 0) return { problem: answer.tape.stop?.say ?? `The run '${run.name}' has nothing in it.` };
    const now = workedFrom(made, answer.tape, run.fine);
    worked.set(run.name, now);
    if (answer.tape.notes.length === 0) void kept.device?.keep(made, now, run.fine);
  }
  const rest = restOf(design);
  let around: Bounds | null = null;
  for (const part of design.parts) {
    const found = shapes.get(part.id);
    if (found !== undefined) around = grown(around, boxOf(rest[part.id] ?? placed([0, 0, 0], [0, 0, 0]), found.min, found.max));
  }
  const settled = around ?? { min: [-1, -1, -1] as V3, max: [1, 1, 1] as V3 };
  const again = (now: Explanation, voice: Voice): Ready => {
    const film = makeFilm({
      explanation: now,
      design,
      boxOfShape: (run, part) => {
        const found = shapes.get(run === null ? part : `${run}:${part}`) ?? shapes.get(part);
        return found === undefined ? null : { min: found.min, max: found.max };
      },
      worked: (name) => worked.get(name) ?? null,
      voice,
      shellOf: (run, part) => shapes.get(run === null ? part : `${run}:${part}`) ?? shapes.get(part) ?? null,
    });
    let whole: Bounds = settled;
    for (const beat of film.beats) whole = grown(whole, film.boundsAt(beat.at));
    return { film, missing, again, loaded: { shapes, paints: surfacesOf(now, design, Object.fromEntries(now.runs.map((run) => [run.name, designFor(design, run)]))), coils: now.coils, faces: now.faces, unit: now.scale, around: settled, whole, ground: now.stage === "bench" ? settled.min[2] : null } };
  };
  return again(explanation, kept.voice ?? {});
}
