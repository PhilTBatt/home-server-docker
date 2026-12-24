import { bodyOf, emptyBody, pageOf } from "../look/parts.js";
import type { LookBody, LookReader } from "../look/types.js";
import { bestNode, lineOf, type TreeNode } from "./evolve.js";
import { goalOf } from "./goals.js";
import type { RunRecord, RunStore } from "./runs.js";

export type WallShown = { run: string | null; generation: number | null };
export type RobotWall = { shown(): WallShown; show(next: WallShown): void; forget(id: string): void };
export type FamilyNode = [gen: number, branch: number, parent: number, share: number, best: 0 | 1];
export type FamilyDraw = { look: "family"; gens: number; upto: number; lanes: number; nodes: FamilyNode[]; scores: [number, string][] };
export type RobotLookParts = { runs: Pick<RunStore, "list">; wall: RobotWall; going: () => string | null; paused: () => boolean };
export type WallOpened = "opened" | "private" | "binned" | "off";
export const wallSays: Readonly<Record<WallOpened, string>> = { opened: "It's on the wall.", private: "It's ready, but that page is private while guests are here.", binned: "It's ready, but you've put the Robot evolution page away.", off: "The wall is switched off, so there's nowhere to show it." };

export const wallPageId = "robots";
export const wallPageTitle = "Robot evolution";
export const mostFamilyNodes = 240;
export const mostLanes = 12;
export const mostScores = 60;

export function createRobotWall(): RobotWall {
  let shown: WallShown = { run: null, generation: null };
  return {
    shown: () => shown,
    show(next) {
      shown = next;
    },
    forget(id) {
      if (shown.run === id) shown = { run: null, generation: null };
    },
  };
}

function scoreWords(score: number, unit: string): string {
  return `${String(Math.round(score * 100) / 100)} ${unit}`.trim();
}

export function familyOf(record: Pick<RunRecord, "run">, upto: number | null): FamilyDraw | null {
  const all = record.run.nodes;
  const best = bestNode(record.run);
  if (best === null || all.length === 0) return null;
  const unit = goalOf(record.run.settings.goal)?.unit ?? "";
  const line = new Set(lineOf(record.run, best.id).map((node) => node.id));
  const kept: TreeNode[] = all.length <= mostFamilyNodes ? [...all] : [...all.filter((node) => line.has(node.id)), ...all.filter((node) => !line.has(node.id)).slice(-(mostFamilyNodes - Math.min(line.size, mostFamilyNodes)))].slice(0, mostFamilyNodes).sort((a, b) => a.gen - b.gen || a.branch - b.branch);
  const places = new Map(kept.map((node, index) => [node.id, index]));
  const byId = new Map(all.map((node) => [node.id, node]));
  const keptParent = (node: TreeNode): number => {
    let at = node.parent;
    for (let hops = 0; at !== null && hops < all.length; hops++) {
      const place = places.get(at);
      if (place !== undefined) return place;
      at = byId.get(at)?.parent ?? null;
    }
    return -1;
  };
  const top = Math.max(...kept.map((node) => node.score), 0);
  const low = Math.min(...kept.map((node) => node.score), 0);
  const lanes = [...new Set(kept.map((node) => node.branch))].sort((a, b) => a - b).slice(0, mostLanes);
  const shownNodes = kept.filter((node) => lanes.includes(node.branch));
  const nodes: FamilyNode[] = shownNodes.map((node) => [node.gen, lanes.indexOf(node.branch), keptParent(node), top === low ? 1 : Math.round(((node.score - low) / (top - low)) * 100) / 100, line.has(node.id) ? 1 : 0]);
  const gens = Math.max(1, record.run.gen, ...shownNodes.map((node) => node.gen));
  const steps = lineOf(record.run, best.id);
  const scores: [number, string][] = steps.slice(-mostScores).map((node) => [node.gen, scoreWords(node.score, unit)]);
  return { look: "family", gens, upto: upto === null ? gens : Math.max(0, Math.min(gens, upto)), lanes: lanes.length, nodes, scores };
}

function stateWords(record: RunRecord, paused: boolean): string {
  if (record.state === "running") return paused ? "Waiting while Jarvis talks" : "Evolving now";
  return record.state === "done" ? "Finished" : record.state === "stopped" ? "Stopped" : "Stopped with a fault";
}

export function runBody(record: RunRecord, generation: number | null, paused: boolean): LookBody {
  const goal = goalOf(record.run.settings.goal);
  const unit = goal?.unit ?? "";
  const best = bestNode(record.run);
  const draw = familyOf(record, generation);
  if (best === null || draw === null) return emptyBody({ kick: stateWords(record, paused), big: record.name, sub: "Nothing has been scored yet. The first generation is on its way.", tone: "watch" });
  const upto = generation === null ? null : draw.upto;
  return bodyOf({
    kick: stateWords(record, paused),
    big: record.name,
    sub: upto === null ? `${goal?.name ?? "A goal"}, bred from ${record.robotName}. Each dot is a robot that beat its branch's best; the bright line is the family of the best one.` : `Up to generation ${upto}. Each dot is a robot that beat its branch's best.`,
    tone: "watch",
    rows: [
      ["Generation", `${record.run.gen} of ${record.until.gen}`],
      ["Best", scoreWords(best.score, unit)],
      ["Seed", String(record.run.settings.seed)],
    ],
    draw,
  });
}

export function robotsLook(parts: RobotLookParts): LookReader {
  return async ({ guest, now }) => {
    const page = (body: LookBody, under: string) => pageOf({ id: wallPageId, title: wallPageTitle, under, now, guest, tabs: [{ id: wallPageId, name: "Family tree", body }] });
    if (guest) return page(emptyBody({ kick: wallPageTitle, big: "Put away", sub: "Robot runs aren't shown while guests are here.", tone: "watch" }), "Put away with guests here");
    const shown = parts.wall.shown();
    const going = parts.going();
    const all = await parts.runs.list();
    const asked = shown.run === null ? null : (all.find((one) => one.id === shown.run) ?? null);
    const record = asked ?? all.find((one) => one.id === going) ?? [...all].sort((a, b) => b.changed.localeCompare(a.changed))[0] ?? null;
    if (record === null) return page(emptyBody({ kick: wallPageTitle, big: "No runs yet", sub: "Start one in the Robotics studio on your phone, or say “evolve my robot”.", tone: "watch" }), "Robots bred on the server");
    return page(runBody(record, asked === null ? null : shown.generation, record.id === going && parts.paused()), `${goalOf(record.run.settings.goal)?.name ?? "A run"}, from the Robotics studio`);
  };
}
