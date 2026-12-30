import { hiddenIn } from "./explainer-stills.mjs";

export async function look(tools, raw, kept = {}, say = () => {}) {
  const read = tools.readExplanation(raw, tools.readyMade);
  if ("problem" in read) return { problem: read.problem };
  const { explanation, design } = read;
  const solids = new Map();
  const maker = {
    async draw(asked) {
      const built = tools.engine.build(asked);
      for (const part of built.parts) solids.set(part.key, part.local.translate([0, 0, 0]));
      const parts = built.parts.map((part) => tools.engine.draw(part));
      const problems = built.problems;
      const keys = new Map(built.parts.map((part) => [part.id, part.key]));
      built.free();
      drawn.push(keys);
      return { kind: "drawn", parts, stats: [], problems };
    },
    async run(asked, fine) {
      const built = tools.engine.build(asked);
      const tape = tools.runDesign(built, asked, () => 0, fine);
      built.free();
      return { kind: "ran", tape };
    },
  };
  const drawn = [];
  const runs = {};
  for (const run of explanation.runs) {
    const made = tools.designFor(design, run);
    const known = [kept.runs?.[run.name], ...(kept.others ?? [])].find((one) => tools.unpacked(made, one, run.fine) !== null);
    if (known !== undefined) {
      runs[run.name] = known;
      continue;
    }
    say(`Working out '${run.name}' from the shapes.`);
    const { tape } = await maker.run(made, run.fine);
    if (tape.frames.length === 0) return { problem: tape.stop?.say ?? `'${run.name}' has nothing in it.` };
    runs[run.name] = tools.packed(made, tools.workedFrom(made, tape, run.fine), run.fine);
  }
  drawn.length = 0;
  const ready = await tools.prepare(explanation, design, maker, { runs, voice: kept.voice });
  if ("problem" in ready) return { problem: ready.problem };
  const swapped = explanation.runs.filter((run) => ready.film.stage(run.name).swapped.size > 0);
  const keyFor = (shape) => {
    const at = shape.indexOf(":");
    if (at < 0) return drawn[0].get(shape);
    return drawn[1 + swapped.findIndex((run) => run.name === shape.slice(0, at))]?.get(shape.slice(at + 1));
  };
  const found = tools.allIn(ready.film, (_state, shape) => solids.get(keyFor(shape)) ?? null);
  const scene = { film: ready.film, loaded: ready.loaded, basisOf: tools.basisOf, tan: tools.tan };
  const nameOf = (id) => `'${[...design.parts, ...explanation.coils].find((one) => one.id === id)?.name ?? id}'`;
  return { explanation, design, film: ready.film, missing: ready.missing, scene, found: [...found, ...hiddenIn(scene, design, nameOf), ...undriven(explanation, design, runs, tools)], kept: { ...kept, runs }, readyMades: tools.readyMades };
}

function undriven(explanation, design, runs, tools) {
  return explanation.runs.flatMap((run) => {
    const { joints, progress, moves } = runs[run.name];
    return tools.designFor(design, run).drive.flatMap((phase, k) => {
      const at = progress.findLastIndex((one) => one <= k + 1 + 1e-6);
      if (progress[at] <= k || !joints.includes(phase.joint) || typeof phase.to !== "number" || typeof phase.from !== "number") return [];
      const valueAt = (index) => moves[phase.joint]?.[Math.max(0, index)] ?? 0;
      const went = valueAt(at) - valueAt(progress.findLastIndex((one) => one <= k + 1e-6));
      const asked = (phase.to - phase.from) * Math.min(1, progress[at] - k);
      const near = Math.max(0.5, Math.abs(asked) * 0.1);
      if (Math.abs(went - asked) < near || Math.abs(valueAt(at) - phase.from - asked) < near) return [];
      return [{ moment: `run '${run.name}'`, words: `Step ${k + 1} drives '${phase.joint}' by ${places([asked])}, and it went ${places([went])}: a sprung joint goes where its spring sends it. Take the spring off for this run, with a 'joint' op.` }];
    });
  });
}

export const places = (values) => values.map((value) => (typeof value === "number" ? Math.round(value * 100) / 100 : value)).join(", ");

export function travelsOf(joints, frames, progress = null) {
  return joints.flatMap((joint, k) => {
    const all = frames.map((frame) => frame[k]);
    const steps = all.slice(1).map((value, at) => Math.abs(value - all[at]));
    const jump = Math.max(0, ...steps);
    const usual = steps.filter((one) => one > 0.005).sort((a, b) => a - b);
    const sudden = progress === null ? [] : steps.flatMap((one, at) => (one > 1 && one > (usual[usual.length >> 1] ?? 0) * 4 ? [progress[at + 1]] : []));
    const [from, to, low, high] = [all[0], all.at(-1), Math.min(...all), Math.max(...all)];
    if (high - low < 0.005) return from === 0 ? [] : [`  ${joint} stays at ${places([from])}`];
    return [`  ${joint} goes from ${places([from])} to ${places([to])}${low < Math.min(from, to) - 0.005 || high > Math.max(from, to) + 0.005 ? `, by way of ${places([low])} and ${places([high])}` : ""}; the most in one step is ${places([jump])}${sudden.length === 0 ? "" : `, and it jumps at ${places(sudden.slice(0, 8))}`}`];
  });
}

export const linesOf = ({ kept }) => Object.entries(kept.runs).flatMap(([name, run]) => [
  `run '${name}': ${run.stop === null ? `goes to ${run.progress.at(-1)}` : `stops at ${run.stop.at}. ${run.stop.say}`}`,
  ...travelsOf(run.joints, run.progress.map((_, at) => run.joints.map((joint) => run.moves[joint]?.[at] ?? 0)), run.progress),
]);

export const shownAs = ({ id, labels }) => `${id}${labels.length === 0 ? "" : ` (${labels.join(", ")})`}`;
