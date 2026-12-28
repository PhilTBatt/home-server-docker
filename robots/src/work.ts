import { driveOf } from "./robots/brain.js";
import { attempt, challengeOf } from "./robots/challenges.js";
import { fits, generation, readRun, type Run } from "./robots/evolve.js";
import { findGait } from "./robots/gait.js";
import { evaluate, flat, goalOf, tryOut, type Frames } from "./robots/goals.js";
import { motorJoints, readRobot, type Robot } from "./robots/model.js";
import { createSim, ready } from "./physics/world.js";

export type Task = { kind: "replay"; robot: unknown; goal: unknown; every: unknown } | { kind: "attempt"; robot: unknown; challenge: unknown } | { kind: "gait"; robot: unknown; walkers: unknown };
export type ToWorker = { type: "job"; base: unknown; run: unknown; until: unknown } | { type: "task"; id: number; task: Task } | { type: "quit" };
export type FromWorker = { type: "ready" } | { type: "gen"; run: Run; rss: number; ms: number } | { type: "done"; why: string } | { type: "task"; id: number; result: unknown };

export const mostFrames = 400;

export function doTask(task: Task): unknown {
  const read = readRobot(task.robot);
  if ("problem" in read) return { error: read.problem };
  const robot: Robot = read.robot;
  if (task.kind === "attempt") {
    const challenge = typeof task.challenge === "string" ? challengeOf(task.challenge) : null;
    if (challenge === null) return { error: "there's no such challenge" };
    return { result: attempt((scene) => createSim(robot, scene), driveOf(robot), robot, challenge) };
  }
  if (task.kind === "gait") {
    const walkers = task.walkers;
    if (!Array.isArray(walkers) || walkers.length !== motorJoints(robot).length || !walkers.every((one) => typeof one === "boolean")) return { error: "say which motors walk, one for each" };
    return { gait: findGait(() => createSim(robot, flat), robot, walkers) };
  }
  const goal = typeof task.goal === "string" ? (goalOf(task.goal) ?? challengeOf(task.goal)) : null;
  if (goal === null) return { error: "there's no such goal" };
  if ("rooms" in goal && goal.rooms !== undefined) return { error: "a run in rooms is replayed on the page or the wall" };
  const every = typeof task.every === "number" && Number.isInteger(task.every) && task.every >= 2 && task.every <= 30 ? task.every : 6;
  const frames: Frames = { every, parts: robot.parts.length, data: [] };
  const sim = createSim(robot, goal.scene);
  try {
    const outcome = evaluate(sim, driveOf(robot), { seconds: Math.min(goal.seconds, mostFrames * every * sim.dt), scene: goal.scene, score: "score" in goal ? goal.score : () => 0 }, { frames });
    return { frames, outcome };
  } finally {
    sim.free();
  }
}

export async function work(send: (message: FromWorker) => void, receive: (handle: (message: ToWorker) => void) => void, quit: () => void): Promise<void> {
  const tasks: { id: number; task: Task }[] = [];
  let job: { base: Robot; run: Run; until: number } | null = null;
  let stopping = false;
  let wake: (() => void) | null = null;
  receive((message) => {
    if (message.type === "quit") stopping = true;
    else if (message.type === "task") tasks.push({ id: message.id, task: message.task });
    else if (message.type === "job" && job === null) {
      const base = readRobot(message.base);
      const run = readRun(message.run);
      const until = typeof message.until === "number" && Number.isInteger(message.until) ? message.until : 0;
      if ("problem" in base || run === null || !fits(run, base.robot)) send({ type: "done", why: "the run didn't fit its robot" });
      else job = { base: base.robot, run, until };
    }
    wake?.();
  });
  await ready();
  send({ type: "ready" });
  for (;;) {
    while (tasks.length > 0) {
      const next = tasks.shift() as { id: number; task: Task };
      let result: unknown;
      try {
        result = doTask(next.task);
      } catch {
        result = { error: "the simulation broke" };
      }
      send({ type: "task", id: next.id, result });
    }
    if (stopping) break;
    const current: { base: Robot; run: Run; until: number } | null = job;
    if (current === null) {
      await new Promise<void>((resolve) => {
        wake = resolve;
        setTimeout(resolve, 200);
      });
      wake = null;
      continue;
    }
    if (current.run.gen >= current.until) {
      send({ type: "done", why: "reached" });
      job = null;
      continue;
    }
    const goal = goalOf(current.run.settings.goal);
    if (goal === null) {
      send({ type: "done", why: "the run's goal isn't known" });
      job = null;
      continue;
    }
    const began = Date.now();
    const next = generation(current.run, current.base, (robot) => tryOut((scene) => createSim(robot, scene), driveOf(robot), goal));
    if (next === null) break;
    current.run = next;
    send({ type: "gen", run: next, rss: process.memoryUsage().rss, ms: Date.now() - began });
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
  quit();
}
