import { bestNode, lineOf, type TreeNode } from "./evolve.js";
import { exploredWords, goalOf, type Outcome } from "./goals.js";
import { motorJoints, sensorParts, totalGrams, type Robot } from "./model.js";
import { summaryOfRun, type RunRecord, type RunSummary } from "./runs.js";
import type { Saved } from "./store.js";

export type RobotTold = { id: string; name: string; parts: number; motors: string[]; sensors: string[]; grams: number; brain: string };
export type NodeTold = { id: string; generation: number; branch: number; score: number; unit: string; distance: number; upright: number; fell: Outcome["fell"]; stalled: number; energy: number; explored?: string };
export type RunTold = RunSummary & { unit: string; line: NodeTold[]; say: string };

const percent = (share: number): number => Math.round(share * 100);

export function robotTold(saved: Saved): RobotTold {
  const robot: Robot = saved.robot;
  return { id: saved.id, name: saved.name, parts: robot.parts.length, motors: motorJoints(robot).map((joint) => `${joint.id}: ${joint.motor ?? ""}`), sensors: sensorParts(robot).map((part) => part.kind), grams: totalGrams(robot), brain: robot.brain.kind };
}

export function nodeTold(record: Pick<RunRecord, "run">, node: TreeNode): NodeTold {
  return { id: node.id, generation: node.gen, branch: node.branch, score: node.score, unit: goalOf(record.run.settings.goal)?.unit ?? "", distance: node.outcome.distance, upright: node.outcome.upright, fell: node.outcome.fell, stalled: node.outcome.stalled, energy: node.outcome.energy, ...(node.outcome.rooms === undefined ? {} : { explored: `${exploredWords(node.outcome)} in ${node.outcome.rooms.length} rooms` }) };
}

export function whySay(told: NodeTold): string {
  const pushed = `Its motors were at their limit ${percent(told.stalled)}% of the time`;
  if (told.explored !== undefined && told.fell === null) return `It covered ${told.explored}, driving ${told.distance} m. ${pushed}.`;
  if (told.fell === null) return `It didn't fall over: it was upright for ${percent(told.upright)}% of the run and got ${told.distance} m. ${pushed}.`;
  return `It went over ${told.fell.way === "forward" ? "forwards" : told.fell.way === "back" ? "backwards" : `to its ${told.fell.way}`} ${told.fell.t} seconds in, tipped ${told.fell.tilt} degrees, ${told.explored === undefined ? `after getting ${told.distance} m` : `in one of its rooms. In all it covered ${told.explored}`}. ${pushed}.`;
}

export function runSay(summary: RunSummary, unit: string): string {
  const state = summary.state === "running" ? "is running" : summary.state === "done" ? "has finished" : summary.state === "stopped" ? "is stopped" : "stopped with a fault";
  const best = summary.best === null ? "nothing scored yet" : `best ${Math.round(summary.best * 100) / 100} ${unit}`.trim();
  return `${summary.name} ${state} at generation ${summary.gen} of ${summary.until.gen}: ${best}, ${summary.alive} ${summary.alive === 1 ? "branch" : "branches"} going.`;
}

export function runTold(record: RunRecord, most = 12): RunTold {
  const summary = summaryOfRun(record);
  const unit = goalOf(record.run.settings.goal)?.unit ?? "";
  const best = bestNode(record.run);
  const line = best === null || most < 1 ? [] : lineOf(record.run, best.id).slice(-most).map((node) => nodeTold(record, node));
  return { ...summary, unit, line, say: runSay(summary, unit) };
}

export function nodeAt(record: Pick<RunRecord, "run">, generation: number): TreeNode | null {
  const best = bestNode(record.run);
  if (best === null) return null;
  let found: TreeNode | null = null;
  for (const node of lineOf(record.run, best.id)) if (node.gen <= generation) found = node;
  return found ?? record.run.nodes.filter((node) => node.gen <= generation).sort((a, b) => b.score - a.score)[0] ?? null;
}
