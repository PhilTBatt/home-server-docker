import { genesOf, withGenes } from "./brain.js";
import { goalIds, rounded, type GoalId, type Outcome } from "./goals.js";
import { emptyNet, index, limits as bodyLimits, stillBrain, type Brain, type Part, type Robot } from "./model.js";
import { resized } from "./shape.js";
import { rng, type Rng } from "./rng.js";

export type BrainKind = "pattern" | "net";
export type Settings = { goal: GoalId; seed: number; size: number; kind: BrainKind; hidden: number; bodies: boolean };
export type Genome = { brain: number[]; body: number[] };
export type Gene = { low: number; high: number; sigma: number; wrap: boolean };
export type TreeNode = { id: string; gen: number; branch: number; parent: string | null; from: number; score: number; outcome: Outcome; genome: Genome };
export type Branch = { id: number; alive: boolean; born: number; from: string | null; best: string | null; pool: Genome[]; ranks: number[]; scores: number[] };
export type Lane = Omit<Branch, "pool" | "ranks">;
export type Run = { v: 1; settings: Settings; gen: number; rand: number; branches: Branch[]; nodes: TreeNode[] };
export type Score = (robot: Robot) => Outcome;

export const limits = { sizeLow: 4, sizeHigh: 48, alive: 4, branches: 12, nodes: 600, generations: 5000, genes: 1400, seed: 4294967295, bytes: 18 * 1024 * 1024, rooms: 8 };
export const defaults: Settings = { goal: "far", seed: 1, size: 16, kind: "pattern", hidden: 6, bodies: false };
export const startBranches = 3;
export const rate = 0.25;
export const bodyRate = 0.15;
export const keep = 2;
export const scaleLow = 0.6;
export const scaleHigh = 1.6;
export const smallest = 5;
export const boldness = 5;

const turn = 2 * Math.PI;
const hzGene: Gene = { low: 0.3, high: 4, sigma: 0.3, wrap: false };
const ampGene: Gene = { low: 0, high: 1, sigma: 0.15, wrap: false };
const phaseGene: Gene = { low: 0, high: turn, sigma: 0.6, wrap: true };
const midGene: Gene = { low: -1, high: 1, sigma: 0.15, wrap: false };
const weightGene: Gene = { low: -bodyLimits.weight, high: bodyLimits.weight, sigma: 0.4, wrap: false };
const scaleGene: Gene = { low: scaleLow, high: scaleHigh, sigma: 0.08, wrap: false };

export function boldOf(settings: Pick<Settings, "goal" | "kind">): number {
  return settings.goal === "explore" && settings.kind === "net" ? boldness : 1;
}

export function bodyGroups(base: Robot): string[][] {
  const groups: string[][] = [];
  const key = (part: Part): string => `${part.kind}|${part.size.join(",")}|${part.axis}|${part.at[0]}|${part.at[1]}|${Math.abs(part.at[2])}`;
  const seen = new Map<string, string[]>();
  for (const part of base.parts) {
    if (part.kind !== "beam" && part.kind !== "wheel") continue;
    const k = key(part);
    const group = seen.get(k);
    if (group === undefined) {
      const made = [part.id];
      seen.set(k, made);
      groups.push(made);
    } else group.push(part.id);
  }
  return groups;
}

export function seedBrain(base: Robot, settings: Settings): Brain {
  if (base.brain.kind === settings.kind && (base.brain.kind !== "net" || base.brain.hidden === settings.hidden)) return base.brain;
  return settings.kind === "pattern" ? stillBrain(base) : emptyNet(base, settings.hidden);
}

export function genePlan(base: Robot, settings: Settings): { brain: Gene[]; body: Gene[] } {
  const brain: Gene[] = [hzGene];
  const seeded = seedBrain(base, settings);
  if (seeded.kind === "pattern") for (let at = 0; at < seeded.waves.length; at += 1) brain.push(ampGene, phaseGene, midGene);
  else if (seeded.kind === "net") for (let at = 0; at < seeded.weights.length; at += 1) brain.push({ ...weightGene, sigma: weightGene.sigma * boldOf(settings) });
  return { brain, body: settings.bodies ? bodyGroups(base).map(() => scaleGene) : [] };
}

function held(gene: Gene, value: number): number {
  if (gene.wrap) return ((value % gene.high) + gene.high) % gene.high;
  return value < gene.low ? gene.low : value > gene.high ? gene.high : value;
}

export function reshaped(base: Robot, scales: readonly number[]): Pick<Robot, "parts" | "joints"> {
  if (scales.length === 0) return { parts: base.parts, joints: base.joints };
  let body: Pick<Robot, "parts" | "joints"> = { parts: base.parts, joints: base.joints };
  bodyGroups(base).forEach((group, at) => {
    const scale = scales[at] ?? 1;
    if (scale === 1) return;
    for (const id of group) {
      const part = base.parts.find((one) => one.id === id) as Part;
      const k = part.kind === "wheel" ? (((index(part.axis) + 1) % 3) as 0 | 1 | 2) : index(part.axis);
      body = resized(body, id, k, Math.max(smallest, (part.size[k] as number) * scale));
    }
  });
  return body;
}

export function robotFor(base: Robot, settings: Settings, genome: Genome): Robot {
  const body = reshaped(base, genome.body);
  return { v: 1, parts: body.parts, joints: body.joints, brain: withGenes(seedBrain(base, settings), genome.brain) };
}

function fresh(plan: { brain: Gene[]; body: Gene[] }, settings: Settings, rand: Rng): Genome {
  const brain = plan.brain.map((gene, at) => {
    if (at === 0) return 0.8 + rand.next() * 2.2;
    if (settings.kind === "net") return held(gene, rand.gauss() * boldOf(settings));
    const which = (at - 1) % 3;
    return which === 0 ? rand.next() * 0.8 : which === 1 ? rand.next() * turn : (rand.next() - 0.5) * 0.8;
  });
  return { brain, body: plan.body.map(() => 1) };
}

export function mutated(genome: Genome, plan: { brain: Gene[]; body: Gene[] }, rand: Rng, size: number): Genome {
  const brain = genome.brain.map((value, at) => {
    const gene = plan.brain[at] as Gene;
    return rand.next() > rate ? value : held(gene, value + rand.gauss() * gene.sigma * size);
  });
  const body = genome.body.map((value, at) => {
    const gene = plan.body[at] as Gene;
    return rand.next() > bodyRate ? value : Math.round(held(gene, value + rand.gauss() * gene.sigma * size) * 1000) / 1000;
  });
  return { brain, body };
}

export function crossed(a: Genome, b: Genome, kind: BrainKind, rand: Rng): Genome {
  const brain = [rand.next() < 0.5 ? (a.brain[0] as number) : (b.brain[0] as number)];
  const chunk = kind === "pattern" ? 3 : 1;
  for (let at = 1; at < a.brain.length; at += chunk) {
    const from = rand.next() < 0.5 ? a : b;
    for (let k = 0; k < chunk; k += 1) brain.push(from.brain[at + k] as number);
  }
  const body = a.body.map((value, at) => (rand.next() < 0.5 ? value : (b.body[at] as number)));
  return { brain, body };
}

function isSeeded(base: Robot, settings: Settings): boolean {
  const brain = seedBrain(base, settings);
  return brain === base.brain && genesOf(brain).slice(1).some((gene) => gene !== 0);
}

function pool(base: Robot, settings: Settings, rand: Rng, from: Genome | null, spread: number): Genome[] {
  const plan = genePlan(base, settings);
  const out: Genome[] = [];
  if (from !== null) out.push(from);
  while (out.length < settings.size) out.push(from === null ? fresh(plan, settings, rand) : mutated(from, plan, rand, spread));
  return out;
}

export function begin(base: Robot, settings: Settings, count = startBranches): Run {
  const rand = rng(settings.seed);
  const plan = genePlan(base, settings);
  const seeded = isSeeded(base, settings) ? { brain: genesOf(seedBrain(base, settings)), body: plan.body.map(() => 1) } : null;
  const branches: Branch[] = [];
  for (let id = 0; id < count; id += 1) branches.push({ id, alive: true, born: 0, from: null, best: null, pool: pool(base, settings, rand, seeded, 1 + id * 0.5), ranks: [], scores: [] });
  return { v: 1, settings, gen: 0, rand: rand.state(), branches, nodes: [] };
}

function sameGenome(a: Genome, b: Genome): boolean {
  return a.brain.length === b.brain.length && a.brain.every((value, at) => value === b.brain[at]) && a.body.every((value, at) => value === b.body[at]);
}

export function thinned(nodes: readonly TreeNode[], branches: readonly Branch[]): TreeNode[] {
  if (nodes.length < limits.nodes) return [...nodes];
  const held = new Set(branches.flatMap((branch) => [branch.best, branch.from]));
  const byId = new Map(nodes.map((node) => [node.id, node]));
  let least: TreeNode | null = null;
  let gain = Infinity;
  for (const node of nodes) {
    const before = node.parent === null ? undefined : byId.get(node.parent);
    if (before === undefined || before.branch !== node.branch || held.has(node.id) || node.score - before.score >= gain) continue;
    least = node;
    gain = node.score - before.score;
  }
  if (least === null) return [...nodes];
  const gone = least;
  return nodes.filter((node) => node !== gone).map((node) => (node.parent === gone.id ? { ...node, parent: gone.parent } : node));
}

export function generation(run: Run, base: Robot, score: Score, stop: () => boolean = () => false): Run | null {
  const rand = rng(run.rand);
  const plan = genePlan(base, run.settings);
  let nodes = [...run.nodes];
  const branches: Branch[] = [];
  for (const [place, branch] of run.branches.entries()) {
    if (!branch.alive) {
      branches.push(branch);
      continue;
    }
    const scored: { genome: Genome; outcome: Outcome; rank: number }[] = [];
    for (const [at, genome] of branch.pool.entries()) {
      if (stop()) return null;
      scored.push({ genome, outcome: score(robotFor(base, run.settings, genome)), rank: branch.ranks[at] ?? -1 });
    }
    const order = scored.map((one, at) => ({ one, at })).sort((a, b) => b.one.outcome.score - a.one.outcome.score || a.at - b.at).map((item) => item.one);
    const top = order[0] as (typeof order)[number];
    const before = branch.best === null ? null : (nodes.find((node) => node.id === branch.best) as TreeNode);
    let best = branch.best;
    if (before === null || (top.outcome.score > before.score && !sameGenome(top.genome, before.genome))) {
      nodes = thinned(nodes, [...branches, ...run.branches.slice(place)]);
      best = `${run.gen}-${branch.id}`;
      if (nodes.length < limits.nodes) nodes.push({ id: best, gen: run.gen, branch: branch.id, parent: before === null ? branch.from : before.id, from: top.rank, score: Math.round(top.outcome.score * 10000) / 10000, outcome: rounded(top.outcome), genome: top.genome });
      else best = branch.best;
    }
    const elite = order.slice(0, Math.max(keep, run.settings.size >> 2));
    const next: Genome[] = [];
    const ranks: number[] = [];
    for (let at = 0; at < keep && at < order.length; at += 1) {
      next.push((order[at] as (typeof order)[number]).genome);
      ranks.push(at);
    }
    while (next.length < run.settings.size) {
      const first = Math.floor(rand.next() * elite.length);
      const second = Math.floor(rand.next() * elite.length);
      const a = (elite[first] as (typeof elite)[number]).genome;
      const b = (elite[second] as (typeof elite)[number]).genome;
      next.push(mutated(rand.next() < 0.5 ? crossed(a, b, run.settings.kind, rand) : a, plan, rand, 1));
      ranks.push(first);
    }
    branches.push({ ...branch, best, pool: next, ranks, scores: [...branch.scores, Math.round(top.outcome.score * 10000) / 10000] });
  }
  return { v: 1, settings: run.settings, gen: run.gen + 1, rand: rand.state(), branches, nodes };
}

export function aliveCount(run: Run): number {
  return run.branches.filter((branch) => branch.alive).length;
}

export function stopBranch(run: Run, id: number): Run | null {
  const branch = run.branches.find((one) => one.id === id);
  if (branch === undefined || !branch.alive || aliveCount(run) < 2) return null;
  return { ...run, branches: run.branches.map((one) => (one.id === id ? { ...one, alive: false, pool: [], ranks: [] } : one)) };
}

export function splitAt(run: Run, base: Robot, nodeId: string): Run | null {
  const node = run.nodes.find((one) => one.id === nodeId);
  if (node === undefined || aliveCount(run) >= limits.alive || run.branches.length >= limits.branches) return null;
  const rand = rng(run.rand);
  const id = run.branches.reduce((most, one) => Math.max(most, one.id), -1) + 1;
  const made: Branch = { id, alive: true, born: run.gen, from: node.id, best: null, pool: pool(base, run.settings, rand, node.genome, 2), ranks: [], scores: [] };
  return { ...run, rand: rand.state(), branches: [...run.branches, made] };
}

export function bestNode(run: Run): TreeNode | null {
  let best: TreeNode | null = null;
  for (const node of run.nodes) if (best === null || node.score > best.score) best = node;
  return best;
}

export function lineOf(run: Run, nodeId: string): TreeNode[] {
  const line: TreeNode[] = [];
  let at: string | null = nodeId;
  while (at !== null && line.length <= limits.nodes) {
    const node: TreeNode | undefined = run.nodes.find((one) => one.id === at);
    if (node === undefined) break;
    line.unshift(node);
    at = node.parent;
  }
  return line;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function numbers(value: unknown, most: number, low: number, high: number): number[] | null {
  if (!Array.isArray(value) || value.length > most) return null;
  for (const one of value as unknown[]) if (typeof one !== "number" || !Number.isFinite(one) || one < low || one > high) return null;
  return value as number[];
}

function whole(value: unknown, low: number, high: number): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= low && value <= high ? value : null;
}

export function readSettings(value: unknown): Settings | null {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "bodies,goal,hidden,kind,seed,size") return null;
  const seed = whole(value.seed, 0, limits.seed);
  const size = whole(value.size, limits.sizeLow, limits.sizeHigh);
  const hidden = whole(value.hidden, 1, bodyLimits.hidden);
  if (typeof value.goal !== "string" || !goalIds.includes(value.goal as GoalId) || seed === null || size === null || hidden === null) return null;
  if ((value.kind !== "pattern" && value.kind !== "net") || typeof value.bodies !== "boolean") return null;
  return { goal: value.goal as GoalId, seed, size, kind: value.kind, hidden, bodies: value.bodies };
}

function readGenome(value: unknown): Genome | null {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "body,brain") return null;
  const brain = numbers(value.brain, limits.genes, -1000, 1000);
  const body = numbers(value.body, bodyLimits.parts, scaleLow, scaleHigh);
  return brain === null || body === null ? null : { brain, body };
}

const outcomeKeys = "broke,climbed,crossed,distance,energy,fell,reached,score,seconds,side,stalled,upright";
const ways = ["forward", "back", "left", "right"];

function readRooms(value: unknown): boolean {
  if (!Array.isArray(value) || value.length < 1 || value.length > limits.rooms) return false;
  return (value as unknown[]).every((one) => isObject(one) && Object.keys(one).sort().join(",") === "bumps,covered,touching,went" && Object.values(one).every((each) => typeof each === "number" && Number.isFinite(each) && each >= 0) && (one.covered as number) <= 1 && (one.touching as number) <= 1 && Number.isInteger(one.bumps));
}

export function readOutcome(value: unknown): Outcome | null {
  if (!isObject(value)) return null;
  const { rooms, ...rest } = value;
  if (Object.keys(rest).sort().join(",") !== outcomeKeys || ("rooms" in value && !readRooms(rooms))) return null;
  for (const key of ["climbed", "distance", "energy", "reached", "score", "seconds", "side", "stalled", "upright"]) if (typeof value[key] !== "number" || !Number.isFinite(value[key] as number)) return null;
  if (typeof value.broke !== "boolean" || (value.crossed !== null && (typeof value.crossed !== "number" || !Number.isFinite(value.crossed)))) return null;
  if (value.fell !== null) {
    const fell = value.fell;
    if (!isObject(fell) || Object.keys(fell).sort().join(",") !== "t,tilt,way" || typeof fell.t !== "number" || !Number.isFinite(fell.t) || typeof fell.tilt !== "number" || !Number.isFinite(fell.tilt) || typeof fell.way !== "string" || !ways.includes(fell.way)) return null;
  }
  return value as unknown as Outcome;
}

export const nodeId = /^\d{1,4}-\d{1,2}$/;

export function readNodes(value: unknown): TreeNode[] | null {
  if (!Array.isArray(value) || value.length > limits.nodes) return null;
  const nodes: TreeNode[] = [];
  const ids = new Set<string>();
  for (const one of value as unknown[]) {
    if (!isObject(one) || Object.keys(one).sort().join(",") !== "branch,from,gen,genome,id,outcome,parent,score") return null;
    const genome = readGenome(one.genome);
    const outcome = readOutcome(one.outcome);
    const branch = whole(one.branch, 0, 99);
    const at = whole(one.gen, 0, limits.generations);
    const from = whole(one.from, -1, limits.sizeHigh);
    if (typeof one.id !== "string" || !nodeId.test(one.id) || ids.has(one.id) || genome === null || outcome === null || branch === null || at === null || from === null) return null;
    if (one.parent !== null && (typeof one.parent !== "string" || !ids.has(one.parent))) return null;
    if (typeof one.score !== "number" || !Number.isFinite(one.score)) return null;
    ids.add(one.id);
    nodes.push({ id: one.id, gen: at, branch, parent: one.parent, from, score: one.score, outcome, genome });
  }
  return nodes;
}

function readLane(one: Record<string, unknown>, ids: ReadonlySet<string>): Lane | null {
  const id = whole(one.id, 0, 99);
  const born = whole(one.born, 0, limits.generations);
  const scores = numbers(one.scores, limits.generations, -1e9, 1e9);
  if (id === null || born === null || scores === null || typeof one.alive !== "boolean") return null;
  if ((one.from !== null && (typeof one.from !== "string" || !ids.has(one.from))) || (one.best !== null && (typeof one.best !== "string" || !ids.has(one.best)))) return null;
  return { id, alive: one.alive, born, from: one.from, best: one.best, scores };
}

export function readLanes(value: unknown, nodes: readonly TreeNode[]): Lane[] | null {
  if (!Array.isArray(value) || value.length < 1 || value.length > limits.branches) return null;
  const ids = new Set(nodes.map((node) => node.id));
  const lanes: Lane[] = [];
  for (const one of value as unknown[]) {
    const lane = isObject(one) && Object.keys(one).sort().join(",") === "alive,best,born,from,id,scores" ? readLane(one, ids) : null;
    if (lane === null || lanes.some((other) => other.id === lane.id)) return null;
    lanes.push(lane);
  }
  return lanes;
}

export function readRun(value: unknown): Run | null {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "branches,gen,nodes,rand,settings,v" || value.v !== 1) return null;
  const settings = readSettings(value.settings);
  const gen = whole(value.gen, 0, limits.generations);
  const rand = whole(value.rand, 0, limits.seed);
  const nodes = readNodes(value.nodes);
  if (settings === null || gen === null || rand === null || nodes === null || !Array.isArray(value.branches) || value.branches.length < 1 || value.branches.length > limits.branches) return null;
  const ids = new Set(nodes.map((node) => node.id));
  const branches: Branch[] = [];
  for (const one of value.branches as unknown[]) {
    if (!isObject(one) || Object.keys(one).sort().join(",") !== "alive,best,born,from,id,pool,ranks,scores") return null;
    const lane = readLane(one, ids);
    const ranks = numbers(one.ranks, limits.sizeHigh, -1, limits.sizeHigh);
    if (lane === null || branches.some((other) => other.id === lane.id) || ranks === null || !Array.isArray(one.pool) || one.pool.length > limits.sizeHigh) return null;
    const genomes: Genome[] = [];
    for (const raw of one.pool as unknown[]) {
      const genome = readGenome(raw);
      if (genome === null) return null;
      genomes.push(genome);
    }
    if (lane.alive && genomes.length !== settings.size) return null;
    branches.push({ id: lane.id, alive: lane.alive, born: lane.born, from: lane.from, best: lane.best, pool: genomes, ranks, scores: lane.scores });
  }
  return { v: 1, settings, gen, rand, branches, nodes };
}

export function fits(run: Run, base: Robot): boolean {
  const plan = genePlan(base, run.settings);
  const right = (genome: Genome): boolean => genome.brain.length === plan.brain.length && genome.body.length === plan.body.length;
  return run.nodes.every((node) => right(node.genome)) && run.branches.every((branch) => branch.pool.every(right));
}
