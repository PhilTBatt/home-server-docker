import { driveOf } from "./robots/brain.js";
import { generation, type Run } from "./robots/evolve.js";
import { evaluate, goalOf } from "./robots/goals.js";
import type { Robot } from "./robots/model.js";
import { createSim, ready } from "./physics/world.js";

export type ToEvolve = { type: "start"; base: Robot; run: Run; generations: number } | { type: "stop" };
export type FromEvolve = { type: "gen"; run: Run; ms: number } | { type: "done"; why: "reached" | "stopped" | "failed" };

type Scope = { postMessage(message: FromEvolve): void; onmessage: ((event: MessageEvent<ToEvolve>) => void) | null };
const scope = self as unknown as Scope;
let stopped = false;
let busy = false;

async function evolve(base: Robot, first: Run, generations: number): Promise<void> {
  await ready();
  const goal = goalOf(first.settings.goal);
  if (goal === null) return scope.postMessage({ type: "done", why: "failed" });
  let run = first;
  for (let at = 0; at < generations && !stopped; at += 1) {
    const began = Date.now();
    const next = generation(run, base, (robot) => {
      const sim = createSim(robot, goal.scene);
      try {
        return evaluate(sim, driveOf(robot), goal);
      } finally {
        sim.free();
      }
    });
    if (next === null) break;
    run = next;
    scope.postMessage({ type: "gen", run, ms: Date.now() - began });
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
  scope.postMessage({ type: "done", why: stopped ? "stopped" : "reached" });
}

scope.onmessage = (event) => {
  const message = event.data;
  if (message.type === "stop") {
    stopped = true;
    return;
  }
  if (busy) return;
  busy = true;
  stopped = false;
  void evolve(message.base, message.run, message.generations)
    .catch(() => scope.postMessage({ type: "done", why: "failed" }))
    .finally(() => {
      busy = false;
    });
};
