import { bodyOf, emptyBody, pageOf } from "../look/parts.js";
import type { LookBody, LookReader } from "../look/types.js";
import { controlRows, type Controls } from "./controls.js";
import type { Driving } from "./drive.js";
import { bestNode, lineOf, type Settings, type TreeNode } from "./evolve.js";
import type { Gait } from "./gait.js";
import { exploredWords, goalOf, type GoalId, type Outcome } from "./goals.js";
import type { Robot } from "./model.js";
import type { RunRecord, RunStore } from "./runs.js";

export type WallShown = { run: string | null; generation: number | null };
export type RobotWall = { shown(): WallShown; show(next: WallShown): void; forget(id: string): void };
export type FamilyNode = [gen: number, branch: number, parent: number, share: number, best: 0 | 1];
export type FamilyDraw = { look: "family"; gens: number; upto: number; lanes: number; nodes: FamilyNode[]; scores: [number, string][] };
export type Walked = { id: string; gen: number; until: number; brain: number[]; body: number[]; said: string; fell: string; out: Outcome };
export type WalkDraw = { look: "walk"; run: string; going: boolean; gens: number; from: number; base: Robot; settings: Settings; walks: Walked[] };
export type DriveDraw = { look: "drive"; key: string; robot: Robot; controls: Controls; gait: Gait | null };
export type RobotLookParts = { runs: Pick<RunStore, "list">; wall: RobotWall; going: () => string | null; paused: () => boolean; down?: () => boolean; driving?: () => Driving | null };
export type WallOpened = "opened" | "private" | "binned" | "off";
export const wallSays: Readonly<Record<WallOpened, string>> = { opened: "It's on the wall.", private: "It's ready, but that page is private while guests are here.", binned: "It's ready, but you've put the Robot evolution page away.", off: "The wall is switched off, so there's nowhere to show it." };

export const wallPageId = "robots";
export const familyTab = "familytree";
export const wallPageTitle = "Robot evolution";
export const mostFamilyNodes = 240;
export const mostLanes = 12;
export const mostScores = 60;
export const mostWalks = 12;
export const mostGenes = 4000;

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

export function championsOf(record: Pick<RunRecord, "run">, upto: number | null): TreeNode[] {
  const last = upto ?? Infinity;
  const best: TreeNode[] = [];
  for (const node of [...record.run.nodes].sort((a, b) => a.gen - b.gen || b.score - a.score || a.branch - b.branch)) {
    const before = best.at(-1);
    if (node.gen > last || (before !== undefined && node.score <= before.score)) continue;
    if (before !== undefined && before.gen === node.gen) best.pop();
    best.push(node);
  }
  return best;
}

export function shownWalks(champions: readonly TreeNode[]): TreeNode[] {
  const genes = Math.max(1, ...champions.map((node) => node.genome.brain.length + node.genome.body.length));
  const most = Math.max(2, Math.min(mostWalks, Math.floor(mostGenes / genes)));
  if (champions.length <= most) return [...champions];
  const gains = champions.map((node, at) => ({ at, gain: at === 0 || at === champions.length - 1 ? Infinity : node.score - (champions[at - 1] as TreeNode).score }));
  const kept = new Set([...gains].sort((a, b) => b.gain - a.gain || a.at - b.at).slice(0, most).map((one) => one.at));
  return champions.filter((_, at) => kept.has(at));
}

export function walkedWords(goal: GoalId, out: Outcome): string {
  if (goal === "explore") return exploredWords(out);
  if (goal === "step") return `climbed ${Math.round(out.climbed)} mm`;
  if (goal === "push") return `up for ${(out.fell === null ? out.seconds : out.fell.t).toFixed(1)} s`;
  if (goal === "turn") return `${Math.round(out.reached * 100)}% of the way`;
  return `${out.distance.toFixed(2)} m`;
}

export function walkOf(record: Pick<RunRecord, "id" | "run" | "base">, upto: number | null, going: boolean): WalkDraw | null {
  const champions = championsOf(record, upto);
  if (champions.length === 0) return null;
  const { settings } = record.run;
  const gens = Math.max(record.run.gen, (champions.at(-1) as TreeNode).gen);
  const walks = shownWalks(champions).map((node): Walked => {
    const next = champions[champions.indexOf(node) + 1];
    return { id: node.id, gen: node.gen, until: next === undefined ? (upto ?? gens) : next.gen - 1, brain: node.genome.brain, body: node.genome.body, said: walkedWords(settings.goal, node.outcome), fell: node.outcome.fell === null ? "" : `fell after ${node.outcome.fell.t.toFixed(1)} s`, out: node.outcome };
  });
  return { look: "walk", run: record.id, going: going && upto === null, gens, from: upto !== null ? walks.length - 1 : going ? Math.max(0, walks.length - 2) : 0, base: record.base, settings, walks };
}

export type Held = "paused" | "down" | null;

function stateWords(record: RunRecord, held: Held): string {
  if (record.state === "running") return held === "down" ? "Waiting for the evolver" : held === "paused" ? "Waiting while Jarvis talks" : "Evolving now";
  return record.state === "done" ? "Finished" : record.state === "stopped" ? "Stopped" : "Stopped with a fault";
}

function unscored(record: RunRecord, held: Held): LookBody {
  const sub = record.state !== "running" ? "It ended before any robot was scored." : held === "down" ? "Nothing has been scored yet, and the evolver isn't answering." : "Nothing has been scored yet. The first generation is on its way.";
  return emptyBody({ kick: stateWords(record, held), big: record.name, sub, tone: "watch" });
}

export function runBody(record: RunRecord, generation: number | null, held: Held): LookBody {
  const goal = goalOf(record.run.settings.goal);
  const unit = goal?.unit ?? "";
  const best = bestNode(record.run);
  const draw = familyOf(record, generation);
  if (best === null || draw === null) return unscored(record, held);
  const upto = generation === null ? null : draw.upto;
  return bodyOf({
    kick: stateWords(record, held),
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

export function exploringWords(generation: number | null, going: boolean): string {
  const how = "The same brain is in all four rooms at once, and the floor lights up where it has been.";
  return `${generation !== null ? `The best robot there was by generation ${generation}.` : going ? "The best robot so far. A better one sets off as soon as it's found." : "The best robot each time a better one was found, from the first generation to the last."} ${how}`;
}

export function walkBody(record: RunRecord, generation: number | null, going: boolean, held: Held): LookBody {
  const goal = goalOf(record.run.settings.goal);
  const best = bestNode(record.run);
  const draw = walkOf(record, generation, going);
  if (best === null || draw === null) return unscored(record, held);
  const explores = record.run.settings.goal === "explore";
  const sub = explores ? exploringWords(generation, going) : generation !== null ? `The best robot there was by generation ${generation}, doing just what it did in the run.` : going ? "The best robot so far, doing just what it did in the run. A better one walks as soon as it's found." : `The best robot each time a better one was found, from the first generation to the last, doing just what it did in the run.`;
  return bodyOf({
    kick: stateWords(record, held),
    big: record.name,
    sub,
    tone: "watch",
    rows: [
      ["Goal", goal?.name ?? ""],
      ["Generation", `${record.run.gen} of ${record.until.gen}`],
      ["Best", scoreWords(best.score, goal?.unit ?? "")],
    ],
    draw,
  });
}

export function driveBody(driving: Driving): LookBody {
  const rows = controlRows(driving.robot.robot, driving.controls);
  const [first] = rows;
  const goes = first !== undefined && /^Drives/.test(first[1]) ? `The left stick ${first[1].toLowerCase().replace(/,.*$/, "")}. ` : "The sticks move its joints. ";
  const draw: DriveDraw = { look: "drive", key: driving.key, robot: driving.robot.robot, controls: driving.controls, gait: driving.gait };
  return bodyOf({ kick: "Driving", big: driving.robot.name, sub: `${goes}A puts it back where it started. B or Y leaves.`, tone: "watch", rows, draw });
}

export function robotsLook(parts: RobotLookParts): LookReader {
  return async ({ guest, now }) => {
    const page = (body: LookBody, under: string, tree?: LookBody, name = "Learning to walk") => pageOf({ id: wallPageId, title: wallPageTitle, under, now, guest, tabs: [{ id: wallPageId, name, body }, ...(tree === undefined ? [] : [{ id: familyTab, name: "Family tree", body: tree }])] });
    if (guest) return page(emptyBody({ kick: wallPageTitle, big: "Put away", sub: "Robot runs aren't shown while guests are here.", tone: "watch" }), "Put away with guests here");
    const driving = parts.driving?.() ?? null;
    if (driving !== null) return pageOf({ id: wallPageId, title: driving.robot.name, under: "Driven with your controller", now, guest, tabs: [{ id: wallPageId, name: "Driving", body: driveBody(driving) }] });
    const shown = parts.wall.shown();
    const going = parts.going();
    const all = await parts.runs.list();
    const asked = shown.run === null ? null : (all.find((one) => one.id === shown.run) ?? null);
    const record = asked ?? all.find((one) => one.id === going) ?? [...all].sort((a, b) => b.changed.localeCompare(a.changed))[0] ?? null;
    if (record === null) return page(emptyBody({ kick: wallPageTitle, big: "No runs yet", sub: "Start one in the Robotics studio on your phone, or say “evolve my robot”.", tone: "watch" }), "Robots bred on the server");
    const generation = asked === null ? null : shown.generation;
    const held = record.id !== going ? null : parts.down?.() === true ? "down" : parts.paused() ? "paused" : null;
    return page(walkBody(record, generation, record.id === going, held), `${goalOf(record.run.settings.goal)?.name ?? "A run"}, from the Robotics studio`, runBody(record, generation, held), record.run.settings.goal === "explore" ? "Learning to explore" : undefined);
  };
}
