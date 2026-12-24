import { generation, type Run } from "./evolve.js";
import type { Evolver, EvolverTask, JobState } from "./evolver.js";
import type { Outcome } from "./goals.js";
import { stillBrain, type Robot } from "./model.js";

export function walker(): Robot {
  const parts: Robot["parts"] = [
    { id: "body", kind: "plate", at: [0, 0, 0], size: [100, 6, 60], axis: "y", grams: null, ref: null },
    { id: "legl", kind: "beam", at: [40, -23, -36], size: [12, 40, 12], axis: "y", grams: null, ref: null },
    { id: "legr", kind: "beam", at: [40, -23, 36], size: [12, 40, 12], axis: "y", grams: null, ref: null },
  ];
  const joints: Robot["joints"] = [
    { id: "hipl", a: "body", b: "legl", at: [40, -3, -36], axis: "z", kind: "servo", motor: "sg90", min: -60, max: 60 },
    { id: "hipr", a: "body", b: "legr", at: [40, -3, 36], axis: "z", kind: "servo", motor: "sg90", min: -60, max: 60 },
  ];
  return { v: 1, parts, joints, brain: stillBrain({ parts, joints }) };
}

export function outcomeOf(score: number, fell: Outcome["fell"] = null): Outcome {
  return { score, distance: score, side: 0, climbed: 0, upright: 1, fell, energy: 1, stalled: 0.25, crossed: null, reached: 0, seconds: 6, broke: false };
}

export function fakeScore(robot: Robot): Outcome {
  const brain = robot.brain;
  const sum = brain.kind === "pattern" ? brain.waves.reduce((total, wave) => total + wave.amp, 0) : 0;
  return outcomeOf(Math.round(sum * 1000) / 1000);
}

export type FakeEvolver = Evolver & { step(generations?: number): void; lose(): void; calls: string[]; down: boolean; job: (JobState & { base: Robot }) | null; answer: Record<string, unknown> | null; tasks: EvolverTask[] };

export function fakeEvolver(): FakeEvolver {
  const fake: FakeEvolver = {
    calls: [],
    down: false,
    job: null,
    answer: null,
    tasks: [],
    step(generations = 1) {
      const job = fake.job;
      if (job === null || job.done !== null || job.run === null) return;
      let run: Run = job.run;
      for (let at = 0; at < generations && run.gen < job.until; at += 1) run = generation(run, job.base, fakeScore) as Run;
      job.run = run;
      job.gen = run.gen;
      job.ms = 2000;
      job.rss = 300 * 1024 * 1024;
      if (run.gen >= job.until) job.done = "reached";
    },
    lose() {
      fake.job = null;
    },
    async state(after) {
      fake.calls.push("state");
      if (fake.down) return null;
      const job = fake.job;
      if (job === null) return { job: null };
      const { base: _base, ...rest } = job;
      return { job: { ...rest, run: job.run !== null && job.run.gen > after ? job.run : null } };
    },
    async begin(id, base, run, until) {
      fake.calls.push(`begin ${id} ${run.gen} ${until}`);
      if (fake.down) return "down";
      if (fake.job !== null && fake.job.done === null) return "busy";
      fake.job = { id, until, gen: run.gen, done: null, paused: false, rss: 0, ms: 0, run, base };
      return "started";
    },
    async stop() {
      fake.calls.push("stop");
      if (fake.down) return null;
      const job = fake.job;
      if (job === null) return { job: null };
      if (job.done === null) job.done = "stopped";
      const { base: _base, ...rest } = job;
      return { job: rest };
    },
    async forget() {
      fake.calls.push("forget");
      fake.job = null;
    },
    async pause(paused) {
      fake.calls.push(paused ? "pause" : "resume");
      if (fake.job === null || fake.job.done !== null) return false;
      fake.job.paused = paused;
      return true;
    },
    async task(task) {
      fake.calls.push(`task ${task.kind}`);
      fake.tasks.push(task);
      return fake.answer;
    },
  };
  return fake;
}

export function ids(): () => string {
  let n = 0;
  return () => (++n).toString(16).padStart(8, "0");
}
