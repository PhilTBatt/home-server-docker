import type { FastifyPluginAsync, FastifyReply } from "fastify";
import type { Caller } from "../../caller.js";
import { saveIdOf, saveKeyBad } from "../../sent-again.js";
import { challengeOf, challenges } from "./challenges.js";
import { begin, bestNode, defaults, limits as runLimits, readSettings, robotFor, splitAt, stopBranch, type Genome, type Settings } from "./evolve.js";
import type { Evolver } from "./evolver.js";
import { nodeAt, nodeTold, robotTold, runTold, whySay } from "./explain.js";
import { goalIds, goalOf, type GoalId } from "./goals.js";
import { limits, readName, readRobot, type Robot } from "./model.js";
import type { Runner } from "./runner.js";
import { mostRuns, readUntil, runIdPattern, RunsFull, summaryOfRun, viewOfRun, type RunRecord, type RunStore, type Until } from "./runs.js";
import { mostRobots, ranked, robotIdPattern, RobotsFileBad, robotsFileBad, RobotsFull, Stale, summaryOf, type RobotStore, type Saved, type Try } from "./store.js";
import { wallSays, type RobotWall, type WallOpened } from "./wall.js";

export { robotsFileBad };

export const robotBodyLimit = 96 * 1024;
export const smallBody = 2 * 1024;
export const mostGenerations = 2000;
export const mostMinutes = 24 * 60;
export const saidGenerations = 60;

export const robotsOwn = { error: "Only the hub's token or a login may read or change saved robots" };
export const robotsRead = { error: "Only the hub's token, a login or Jarvis may read this" };
export const phoneWrites = { error: "Only the phone's login may save, copy, remove or steer robots and runs: Jarvis and Claude can only start and stop a run" };
export const noSuchRobot = { error: "There's no saved robot with that id" };
export const noSuchRun = { error: "There's no run with that id" };
export const noSuchNode = { error: "That run has nothing at that point of its family tree" };
export const noSuchChallenge = { error: "There's no such challenge" };
export const robotNotSaved = { error: "The saved robots couldn't be saved" };
export const robotsFull = { error: `At most ${mostRobots} robots can be saved: remove one first` };
export const runsFull = { error: `At most ${mostRuns} runs are kept: remove one first` };
export const staleRobot = "That robot has changed since it was read";
export const nameShape = `name must be 1 to ${limits.name} plain letters, digits, spaces or . , : + & ( ) ' / _ - and start with a letter or digit`;
export const addShape = { error: "Send { name, robot }" };
export const saveShape = { error: "Send { rev, name, robot }: rev a whole number from 1, and a name, a robot or both" };
export const openShape = { error: "Send { id }: a saved robot's id, or null for none" };
export const startShape = { error: `Send { robot, name, settings, until }: robot is a saved robot's id, settings is { goal, seed, size, kind, hidden, bodies }, and until is { generations } up to ${mostGenerations} with minutes up to ${mostMinutes} or null` };
export const saidShape = { error: `Send { robot, goal } with generations up to ${mostGenerations} if you like: robot is a saved robot's id or "open", and goal is one of ${goalIds.join(", ")}` };
export const untilShape = { error: `Send { generations, minutes }: generations is how many more, up to ${mostGenerations}, and minutes is up to ${mostMinutes} or null` };
export const nodeShape = { error: "Send { node }: a point in this run's family tree, like 12-0" };
export const forkShape = { error: `Send { node, name, goal, generations }: a point in the tree, a name for the new line, one of ${goalIds.join(", ")}, and up to ${mostGenerations} generations` };
export const keepShape = { error: "Send { node, name }" };
export const tryShape = { error: "Send { saved } with a saved robot's id, or { run, node } for one from a run's family tree" };
export const runGoing = { error: "Another run is going: stop it first, since the server evolves one at a time" };
export const evolverDown = { error: "The evolver isn't answering, so nothing was started. It's the robots container: docker compose up -d robots" };
export const evolverSlow = { error: "The evolver didn't answer in time" };
export const robotsGuest = { error: "The hub's in guest mode, so robots and their runs stay as they are until that's off" };
export const robotsLocked = { error: "The hub's locked down, so robots and their runs aren't read or changed until that's undone" };
export const wallGuest = { error: "The hub's in guest mode, so no robot goes on the TV until that's off" };
export const wallLocked = { error: "The hub's locked down, so no robot goes on the TV until that's undone" };
export const noMotors = { error: "That robot has no motors, so there's nothing to evolve" };
export const codeBrain = { error: "That robot's brain is its own code, which evolution can't change: pick a pattern or a net" };

export type RobotRouteOptions = { store: RobotStore; runs: RunStore; runner: Runner; evolver: Evolver; guest: () => boolean; locked: () => boolean; now?: () => Date; wall?: RobotWall; openWall?: (by: "jarvis" | "wand", forMs?: number) => Exclude<WallOpened, "off">; gone?: (id: string) => Promise<void>; showing?: () => void };
export const showMs = 600_000;
export const grownTooFar = { error: "That robot's body was stretched past what the studio can hold, so it can't be kept or entered. Pick an earlier one" };
export const wallShape = { error: "Send { run, generation }: run is a run's id or null for the one going or the newest, and generation is a whole number up to 9999 or null for the whole tree" };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function keysAre(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).sort().join(",") === [...keys].sort().join(",");
}

const isOwn = (caller: Caller): boolean => caller === "login" || caller === "hub";
const canRead = (caller: Caller): boolean => isOwn(caller) || caller === "jarvis";
const nodePattern = /^\d{1,4}-\d{1,2}$/;

function whole(value: unknown, low: number, high: number): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= low && value <= high ? value : null;
}

export function untilFrom(value: unknown, from: number, now: Date): Until | null {
  if (!isObject(value) || !keysAre(value, ["generations", "minutes"])) return null;
  const generations = whole(value.generations, 1, mostGenerations);
  const minutes = value.minutes === null ? null : whole(value.minutes, 1, mostMinutes);
  if (generations === null || (value.minutes !== null && minutes === null) || from + generations > runLimits.generations) return null;
  return readUntil({ gen: from + generations, at: minutes === null ? null : new Date(now.getTime() + minutes * 60_000).toISOString() });
}

export function tryRow(entry: Try): Omit<Try, "robot"> {
  const { robot: _robot, ...row } = entry;
  return row;
}

export const robotRoutes: FastifyPluginAsync<RobotRouteOptions> = async (app, options) => {
  const now = options.now ?? (() => new Date());
  const { store, runs, runner, evolver } = options;
  const refused = (reply: FastifyReply, error: unknown, step: string) => {
    if (error instanceof RobotsFileBad) return reply.code(409).send(robotsFileBad);
    if (error instanceof RobotsFull) return reply.code(409).send(robotsFull);
    if (error instanceof RunsFull) return reply.code(409).send(runsFull);
    if (error instanceof Stale) return reply.code(409).send({ error: staleRobot, current: { ...(step === "add" ? { id: error.current.id } : {}), rev: error.current.rev, name: error.current.name, robot: error.current.robot } });
    app.log.warn({ robots: { step } }, "the saved robots couldn't be saved");
    return reply.code(500).send(robotNotSaved);
  };
  const noted = (step: string, saved: Saved) => {
    app.log.info({ robots: { step, id: saved.id, rev: saved.rev, parts: saved.robot.parts.length } }, "changed a saved robot");
  };
  const loginOnly = (caller: Caller): typeof robotsOwn | typeof phoneWrites | null => (caller === "login" ? null : canRead(caller) ? phoneWrites : robotsOwn);
  const shut = (reply: FastifyReply): FastifyReply | null => (options.locked() ? reply.code(423).send(robotsLocked) : options.guest() ? reply.code(409).send(robotsGuest) : null);
  const runOf = async (id: string): Promise<RunRecord | null> => (runIdPattern.test(id) ? runs.get(id) : null);
  const builtFrom = (record: RunRecord, genome: Genome): Robot | null => {
    const read = readRobot(JSON.parse(JSON.stringify(robotFor(record.base, record.run.settings, genome))));
    return "problem" in read ? null : read.robot;
  };
  const evolvable = (robot: Robot): typeof noMotors | typeof codeBrain | null => (robot.joints.every((joint) => joint.motor === null) ? noMotors : robot.brain.kind === "code" ? codeBrain : null);
  const started = async (reply: FastifyReply, record: RunRecord, before: RunRecord | null = null) => {
    if (runner.active() !== null) return reply.code(409).send(runGoing);
    try {
      await runs.put(record);
    } catch (error) {
      return refused(reply, error, "run");
    }
    const began = await runner.start(record);
    if (began !== "started") {
      if (before === null) await runs.remove(record.id).catch(() => undefined);
      else if (runner.active() !== record.id) await runs.put(before).catch(() => undefined);
      return reply.code(began === "busy" ? 409 : 503).send(began === "busy" ? runGoing : evolverDown);
    }
    app.log.info({ robots: { step: "run", id: record.id, goal: record.run.settings.goal, until: record.until.gen } }, "started a robot run");
    return reply.code(201).send({ run: summaryOfRun({ ...record, state: "running" }) });
  };
  const fresh = async (saved: { id: string; name: string; robot: Robot }, name: string, settings: Settings, until: Until, parent: RunRecord["parent"]): Promise<RunRecord> => {
    const at = now().toISOString();
    return { id: await runs.newId(), name, robot: saved.id, robotName: saved.name, base: saved.robot, parent, state: "running", why: null, until, started: at, changed: at, perMinute: null, memory: null, pinged: null, run: begin(saved.robot, settings) };
  };

  app.addHook("onSend", async (_request, reply) => {
    reply.header("cache-control", "no-store");
  });

  app.get("/", async (request, reply) => {
    if (!isOwn(request.caller)) return reply.code(403).send(robotsOwn);
    if (request.caller !== "login" && shut(reply) !== null) return reply;
    if (await store.damaged()) return reply.code(409).send(robotsFileBad);
    return reply.send(await store.list());
  });

  app.get("/open", async (request, reply) => {
    if (!canRead(request.caller)) return reply.code(403).send(robotsRead);
    if (request.caller !== "login" && shut(reply) !== null) return reply;
    if (await store.damaged()) return reply.code(409).send(robotsFileBad);
    const opened = await store.opened();
    return reply.send({ open: opened === null ? null : { ...robotTold(opened), rev: opened.rev } });
  });

  app.put("/open", { bodyLimit: smallBody }, async (request, reply) => {
    const no = loginOnly(request.caller);
    if (no !== null) return reply.code(403).send(no);
    const body = request.body;
    if (!isObject(body) || !keysAre(body, ["id"]) || (body.id !== null && (typeof body.id !== "string" || !robotIdPattern.test(body.id)))) return reply.code(400).send(openShape);
    let found: boolean;
    try {
      found = await store.setOpen(body.id);
    } catch (error) {
      return refused(reply, error, "open");
    }
    return found ? reply.send({ open: body.id }) : reply.code(404).send(noSuchRobot);
  });

  app.get("/runs", async (request, reply) => {
    if (!canRead(request.caller)) return reply.code(403).send(robotsRead);
    if (request.caller !== "login" && shut(reply) !== null) return reply;
    const all = await runs.list();
    const status = runner.status();
    return reply.send({ runs: all.map((one) => (request.caller === "login" ? summaryOfRun(one) : runTold(one, 0))), going: status.active, paused: status.paused, down: status.down, most: mostRuns });
  });

  app.post("/runs", { bodyLimit: smallBody }, async (request, reply) => {
    const no = loginOnly(request.caller);
    if (no !== null) return reply.code(403).send(no);
    const body = request.body;
    if (!isObject(body) || !keysAre(body, ["robot", "name", "settings", "until"]) || typeof body.robot !== "string" || !robotIdPattern.test(body.robot)) return reply.code(400).send(startShape);
    const name = readName(body.name);
    const settings = readSettings(body.settings);
    const until = untilFrom(body.until, 0, now());
    if (name === null || settings === null || until === null) return reply.code(400).send(name === null ? { error: nameShape } : startShape);
    if (await store.damaged()) return reply.code(409).send(robotsFileBad);
    const saved = await store.get(body.robot);
    if (saved === null) return reply.code(404).send(noSuchRobot);
    const cant = evolvable(saved.robot);
    if (cant !== null) return reply.code(400).send(cant);
    return started(reply, await fresh(saved, name, settings, until, null));
  });

  app.post("/runs/said", { bodyLimit: smallBody }, async (request, reply) => {
    if (request.caller !== "hub" && request.caller !== "jarvis") return reply.code(403).send({ error: "Only the hub's token or Jarvis starts a run this way: the phone starts one in the studio" });
    if (shut(reply) !== null) return reply;
    const body = request.body;
    if (!isObject(body) || typeof body.robot !== "string" || typeof body.goal !== "string" || !goalIds.includes(body.goal as GoalId) || Object.keys(body).some((key) => !["robot", "goal", "generations"].includes(key))) return reply.code(400).send(saidShape);
    const generations = body.generations === undefined ? saidGenerations : whole(body.generations, 1, mostGenerations);
    if (generations === null || (body.robot !== "open" && !robotIdPattern.test(body.robot))) return reply.code(400).send(saidShape);
    if (await store.damaged()) return reply.code(409).send(robotsFileBad);
    const saved = body.robot === "open" ? await store.opened() : await store.get(body.robot);
    if (saved === null) return reply.code(404).send(body.robot === "open" ? { error: "No robot is open in the studio, so say which one" } : noSuchRobot);
    const cant = evolvable(saved.robot);
    if (cant !== null) return reply.code(400).send(cant);
    const goal = goalOf(body.goal) as NonNullable<ReturnType<typeof goalOf>>;
    const kind = saved.robot.brain.kind === "net" ? "net" : "pattern";
    const settings: Settings = { ...defaults, goal: goal.id, kind, hidden: saved.robot.brain.kind === "net" ? saved.robot.brain.hidden : defaults.hidden, seed: Math.floor(now().getTime() / 1000) % 100000 };
    const name = readName(`${goal.name}, ${saved.name}`.slice(0, limits.name)) ?? goal.name;
    return started(reply, await fresh(saved, name, settings, { gen: generations, at: null }, null));
  });

  app.get<{ Params: { id: string } }>("/runs/:id", async (request, reply) => {
    if (!isOwn(request.caller)) return reply.code(403).send(robotsOwn);
    if (request.caller !== "login" && shut(reply) !== null) return reply;
    const record = await runOf(request.params.id);
    return record === null ? reply.code(404).send(noSuchRun) : reply.send(viewOfRun(record));
  });

  app.get<{ Params: { id: string } }>("/runs/:id/told", async (request, reply) => {
    if (!canRead(request.caller)) return reply.code(403).send(robotsRead);
    if (request.caller !== "login" && shut(reply) !== null) return reply;
    const record = await runOf(request.params.id);
    return record === null ? reply.code(404).send(noSuchRun) : reply.send(runTold(record));
  });

  app.get<{ Params: { id: string; at: string } }>("/runs/:id/why/:at", async (request, reply) => {
    if (!canRead(request.caller)) return reply.code(403).send(robotsRead);
    if (request.caller !== "login" && shut(reply) !== null) return reply;
    const record = await runOf(request.params.id);
    if (record === null) return reply.code(404).send(noSuchRun);
    const at = request.params.at;
    const node = nodePattern.test(at) ? (record.run.nodes.find((one) => one.id === at) ?? null) : /^\d{1,4}$/.test(at) ? nodeAt(record, Number(at)) : at === "best" ? bestNode(record.run) : null;
    if (node === null) return reply.code(404).send(noSuchNode);
    const told = nodeTold(record, node);
    return reply.send({ ...told, say: whySay(told) });
  });

  app.get<{ Params: { id: string; node: string } }>("/runs/:id/replay/:node", async (request, reply) => {
    if (!isOwn(request.caller)) return reply.code(403).send(robotsOwn);
    if (request.caller !== "login" && shut(reply) !== null) return reply;
    const record = await runOf(request.params.id);
    if (record === null) return reply.code(404).send(noSuchRun);
    const node = record.run.nodes.find((one) => one.id === request.params.node);
    if (node === undefined) return reply.code(404).send(noSuchNode);
    const robot = robotFor(record.base, record.run.settings, node.genome);
    const got = await evolver.task({ kind: "replay", robot, goal: record.run.settings.goal, every: 6 });
    if (got === null || got.error !== undefined) return reply.code(503).send(got === null ? evolverSlow : { error: String(got.error).slice(0, 160) });
    return reply.send({ robot, frames: got.frames, outcome: got.outcome });
  });

  app.post<{ Params: { id: string } }>("/runs/:id/stop", { bodyLimit: smallBody }, async (request, reply) => {
    if (!canRead(request.caller)) return reply.code(403).send(robotsRead);
    if (request.caller !== "login" && shut(reply) !== null) return reply;
    const record = runIdPattern.test(request.params.id) ? await runner.stop(request.params.id) : null;
    if (record === null) return reply.code(404).send(noSuchRun);
    app.log.info({ robots: { step: "stop", id: record.id, gen: record.run.gen } }, "stopped a robot run");
    return reply.send({ run: summaryOfRun(record) });
  });

  app.post<{ Params: { id: string } }>("/runs/:id/carry-on", { bodyLimit: smallBody }, async (request, reply) => {
    const no = loginOnly(request.caller);
    if (no !== null) return reply.code(403).send(no);
    const record = await runOf(request.params.id);
    if (record === null) return reply.code(404).send(noSuchRun);
    if (record.state === "running") return reply.code(409).send({ error: "That run is already going" });
    const until = untilFrom(request.body, record.run.gen, now());
    if (until === null) return reply.code(400).send(untilShape);
    return started(reply, { ...record, until, state: "running", why: null }, record);
  });

  app.post<{ Params: { id: string; branch: string } }>("/runs/:id/branches/:branch/stop", { bodyLimit: smallBody }, async (request, reply) => {
    const no = loginOnly(request.caller);
    if (no !== null) return reply.code(403).send(no);
    const branch = /^\d{1,2}$/.test(request.params.branch) ? Number(request.params.branch) : -1;
    const done = runIdPattern.test(request.params.id) ? await runner.steer(request.params.id, (run) => stopBranch(run, branch)) : null;
    if (done === null) return reply.code(404).send(noSuchRun);
    if ("refused" in done) return reply.code(409).send({ error: "That branch can't be stopped: it isn't going, or it's the last one" });
    return reply.send(viewOfRun(done.record));
  });

  app.post<{ Params: { id: string } }>("/runs/:id/split", { bodyLimit: smallBody }, async (request, reply) => {
    const no = loginOnly(request.caller);
    if (no !== null) return reply.code(403).send(no);
    const body = request.body;
    if (!isObject(body) || !keysAre(body, ["node"]) || typeof body.node !== "string" || !nodePattern.test(body.node)) return reply.code(400).send(nodeShape);
    const node = body.node;
    const done = runIdPattern.test(request.params.id) ? await runner.steer(request.params.id, (run, base) => splitAt(run, base, node)) : null;
    if (done === null) return reply.code(404).send(noSuchRun);
    if ("refused" in done) return reply.code(409).send({ error: `A new branch can't start there: a run has at most ${runLimits.alive} going at once and ${runLimits.branches} in all` });
    return reply.send(viewOfRun(done.record));
  });

  app.post<{ Params: { id: string } }>("/runs/:id/fork", { bodyLimit: smallBody }, async (request, reply) => {
    const no = loginOnly(request.caller);
    if (no !== null) return reply.code(403).send(no);
    const body = request.body;
    if (!isObject(body) || !keysAre(body, ["node", "name", "goal", "generations"]) || typeof body.node !== "string" || typeof body.goal !== "string" || !goalIds.includes(body.goal as GoalId)) return reply.code(400).send(forkShape);
    const name = readName(body.name);
    const generations = whole(body.generations, 1, mostGenerations);
    if (name === null || generations === null) return reply.code(400).send(name === null ? { error: nameShape } : forkShape);
    const record = await runOf(request.params.id);
    if (record === null) return reply.code(404).send(noSuchRun);
    const node = record.run.nodes.find((one) => one.id === body.node);
    if (node === undefined) return reply.code(404).send(noSuchNode);
    const robot = builtFrom(record, node.genome);
    if (robot === null) return reply.code(409).send(grownTooFar);
    const settings: Settings = { ...record.run.settings, goal: body.goal as GoalId, seed: (record.run.settings.seed + record.run.gen + 1) % runLimits.seed };
    return started(reply, await fresh({ id: record.robot, name: record.robotName, robot }, name, settings, { gen: generations, at: null }, { run: record.id, node: node.id }));
  });

  app.post<{ Params: { id: string } }>("/runs/:id/keep", { bodyLimit: smallBody }, async (request, reply) => {
    const no = loginOnly(request.caller);
    if (no !== null) return reply.code(403).send(no);
    const body = request.body;
    if (!isObject(body) || !keysAre(body, ["node", "name"]) || typeof body.node !== "string") return reply.code(400).send(keepShape);
    const name = readName(body.name);
    if (name === null) return reply.code(400).send({ error: nameShape });
    const record = await runOf(request.params.id);
    if (record === null) return reply.code(404).send(noSuchRun);
    const node = record.run.nodes.find((one) => one.id === body.node);
    if (node === undefined) return reply.code(404).send(noSuchNode);
    const built = builtFrom(record, node.genome);
    if (built === null) return reply.code(409).send(grownTooFar);
    let saved: Saved;
    try {
      saved = await store.add(name, built, now());
    } catch (error) {
      return refused(reply, error, "keep");
    }
    noted("keep", saved);
    return reply.code(201).send({ robot: summaryOf(saved), rev: saved.rev });
  });

  app.put<{ Params: { id: string } }>("/runs/:id", { bodyLimit: smallBody }, async (request, reply) => {
    const no = loginOnly(request.caller);
    if (no !== null) return reply.code(403).send(no);
    const body = request.body;
    const name = isObject(body) && keysAre(body, ["name"]) ? readName(body.name) : null;
    if (name === null) return reply.code(400).send({ error: nameShape });
    const record = runIdPattern.test(request.params.id) ? await runner.rename(request.params.id, name) : null;
    return record === null ? reply.code(404).send(noSuchRun) : reply.send({ run: summaryOfRun(record) });
  });

  app.delete<{ Params: { id: string } }>("/runs/:id", { bodyLimit: smallBody }, async (request, reply) => {
    const no = loginOnly(request.caller);
    if (no !== null) return reply.code(403).send(no);
    if (!runIdPattern.test(request.params.id)) return reply.code(404).send(noSuchRun);
    await runner.stop(request.params.id);
    let gone: boolean;
    try {
      gone = await runs.remove(request.params.id);
    } catch (error) {
      return refused(reply, error, "remove run");
    }
    if (!gone) return reply.code(404).send(noSuchRun);
    options.wall?.forget(request.params.id);
    return reply.send({ runs: (await runs.list()).map(summaryOfRun) });
  });

  app.post("/wall", { bodyLimit: smallBody }, async (request, reply) => {
    if (!canRead(request.caller)) return reply.code(403).send(robotsRead);
    if (options.locked()) return reply.code(423).send(wallLocked);
    if (options.guest()) return reply.code(409).send(wallGuest);
    const body = request.body ?? {};
    if (!isObject(body) || Object.keys(body).some((key) => !["run", "generation", "by"].includes(key))) return reply.code(400).send(wallShape);
    const run = body.run ?? null;
    const generation = body.generation ?? null;
    if ((run !== null && (typeof run !== "string" || !runIdPattern.test(run))) || (generation !== null && whole(generation, 0, 9999) === null)) return reply.code(400).send(wallShape);
    if (run !== null && (await runOf(run)) === null) return reply.code(404).send(noSuchRun);
    options.wall?.show({ run, generation: generation as number | null });
    options.showing?.();
    const opened: WallOpened = options.wall === undefined ? "off" : (options.openWall?.(request.caller === "jarvis" ? "jarvis" : "wand", showMs) ?? "off");
    return reply.send({ shown: opened !== "off", wall: opened, say: wallSays[opened] });
  });

  app.get("/challenges", async (request, reply) => {
    if (!canRead(request.caller)) return reply.code(403).send(robotsRead);
    if (request.caller !== "login" && shut(reply) !== null) return reply;
    if (await store.damaged()) return reply.code(409).send(robotsFileBad);
    const tries = await store.tries();
    return reply.send({ challenges: challenges.map((one) => ({ id: one.id, name: one.name, rules: one.rules, unit: one.unit, better: one.better, mark: one.mark, board: ranked(tries, one).map(tryRow) })) });
  });

  app.get<{ Params: { id: string } }>("/challenges/tries/:id", async (request, reply) => {
    if (!isOwn(request.caller)) return reply.code(403).send(robotsOwn);
    if (request.caller !== "login" && shut(reply) !== null) return reply;
    if (await store.damaged()) return reply.code(409).send(robotsFileBad);
    const found = (await store.tries()).find((one) => one.id === request.params.id);
    return found === undefined ? reply.code(404).send({ error: "There's no such try" }) : reply.send(found);
  });

  app.delete<{ Params: { id: string } }>("/challenges/tries/:id", { bodyLimit: smallBody }, async (request, reply) => {
    const no = loginOnly(request.caller);
    if (no !== null) return reply.code(403).send(no);
    let gone: boolean;
    try {
      gone = robotIdPattern.test(request.params.id) && (await store.removeTry(request.params.id));
    } catch (error) {
      return refused(reply, error, "try");
    }
    return gone ? reply.send({ removed: true }) : reply.code(404).send({ error: "There's no such try" });
  });

  app.post<{ Params: { id: string } }>("/challenges/:id/tries", { bodyLimit: smallBody }, async (request, reply) => {
    const no = loginOnly(request.caller);
    if (no !== null) return reply.code(403).send(no);
    const challenge = challengeOf(request.params.id);
    if (challenge === null) return reply.code(404).send(noSuchChallenge);
    const body = request.body;
    if (!isObject(body)) return reply.code(400).send(tryShape);
    if (await store.damaged()) return reply.code(409).send(robotsFileBad);
    let robot: Robot;
    let name: string;
    let who: Try["who"];
    if (keysAre(body, ["saved"]) && typeof body.saved === "string" && robotIdPattern.test(body.saved)) {
      const saved = await store.get(body.saved);
      if (saved === null) return reply.code(404).send(noSuchRobot);
      robot = saved.robot;
      name = saved.name;
      who = "you";
    } else if (keysAre(body, ["run", "node"]) && typeof body.run === "string" && typeof body.node === "string") {
      const record = await runOf(body.run);
      const node = record?.run.nodes.find((one) => one.id === body.node);
      if (record === null || node === undefined) return reply.code(404).send(record === null ? noSuchRun : noSuchNode);
      const built = builtFrom(record, node.genome);
      if (built === null) return reply.code(409).send(grownTooFar);
      robot = built;
      name = record.name;
      who = "evolver";
    } else return reply.code(400).send(tryShape);
    const need = challenge.needs(robot);
    if (need !== null) return reply.code(400).send({ error: need });
    const got = await evolver.task({ kind: "attempt", robot, challenge: challenge.id });
    if (got === null || !isObject(got.result)) return reply.code(503).send(got === null ? evolverSlow : { error: String(got.error ?? "the evolver's answer couldn't be read").slice(0, 160) });
    const result = got.result;
    const facts = typeof result.facts === "string" ? result.facts.slice(0, 200) : "";
    if (typeof result.score !== "number" || !Number.isFinite(result.score)) return reply.send({ scored: false, why: typeof result.why === "string" ? result.why.slice(0, 200) : "It didn't score.", facts });
    let added: Awaited<ReturnType<RobotStore["addTry"]>>;
    try {
      added = await store.addTry({ challenge: challenge.id, who, name, score: result.score, facts, at: now().toISOString(), robot });
    } catch (error) {
      return refused(reply, error, "try");
    }
    const tries = await store.tries();
    return reply.code(201).send({ scored: true, score: result.score, facts, place: added?.place ?? -1, board: ranked(tries, challenge).map(tryRow) });
  });

  app.get<{ Params: { id: string } }>("/:id", async (request, reply) => {
    if (!isOwn(request.caller)) return reply.code(403).send(robotsOwn);
    if (request.caller !== "login" && shut(reply) !== null) return reply;
    if (await store.damaged()) return reply.code(409).send(robotsFileBad);
    const saved = robotIdPattern.test(request.params.id) ? await store.get(request.params.id) : null;
    return saved === null ? reply.code(404).send(noSuchRobot) : reply.send(saved);
  });

  app.post("/", { bodyLimit: robotBodyLimit }, async (request, reply) => {
    const no = loginOnly(request.caller);
    if (no !== null) return reply.code(403).send(no);
    const body = request.body;
    if (!isObject(body) || !keysAre(body, ["name", "robot"])) return reply.code(400).send(addShape);
    const name = readName(body.name);
    if (name === null) return reply.code(400).send({ error: nameShape });
    const read = readRobot(body.robot);
    if ("problem" in read) return reply.code(400).send({ error: read.problem });
    const own = saveIdOf(request, 8);
    if (own === null) return reply.code(400).send(saveKeyBad);
    let saved: Saved;
    try {
      saved = await store.add(name, read.robot, now(), own);
    } catch (error) {
      return refused(reply, error, "add");
    }
    noted("add", saved);
    return reply.code(201).send({ robot: summaryOf(saved), rev: saved.rev });
  });

  app.put<{ Params: { id: string } }>("/:id", { bodyLimit: robotBodyLimit }, async (request, reply) => {
    const no = loginOnly(request.caller);
    if (no !== null) return reply.code(403).send(no);
    if (!robotIdPattern.test(request.params.id)) return reply.code(404).send(noSuchRobot);
    const body = request.body;
    if (!isObject(body) || Object.keys(body).some((key) => !["rev", "name", "robot"].includes(key))) return reply.code(400).send(saveShape);
    if (typeof body.rev !== "number" || !Number.isSafeInteger(body.rev) || body.rev < 1 || (body.name === undefined && body.robot === undefined)) return reply.code(400).send(saveShape);
    const fields: { name?: string; robot?: Robot } = {};
    if (body.name !== undefined) {
      const name = readName(body.name);
      if (name === null) return reply.code(400).send({ error: nameShape });
      fields.name = name;
    }
    if (body.robot !== undefined) {
      const read = readRobot(body.robot);
      if ("problem" in read) return reply.code(400).send({ error: read.problem });
      fields.robot = read.robot;
    }
    let saved: Saved | null;
    try {
      saved = await store.save(request.params.id, fields, body.rev, now());
    } catch (error) {
      return refused(reply, error, "save");
    }
    if (saved === null) return reply.code(404).send(noSuchRobot);
    noted("save", saved);
    return reply.send({ robot: summaryOf(saved), rev: saved.rev });
  });

  app.post<{ Params: { id: string } }>("/:id/copy", { bodyLimit: smallBody }, async (request, reply) => {
    const no = loginOnly(request.caller);
    if (no !== null) return reply.code(403).send(no);
    if (!robotIdPattern.test(request.params.id)) return reply.code(404).send(noSuchRobot);
    let saved: Saved | null;
    try {
      saved = await store.copy(request.params.id, now());
    } catch (error) {
      return refused(reply, error, "copy");
    }
    if (saved === null) return reply.code(404).send(noSuchRobot);
    noted("copy", saved);
    return reply.code(201).send({ robot: summaryOf(saved), rev: saved.rev });
  });

  app.delete<{ Params: { id: string } }>("/:id", { bodyLimit: smallBody }, async (request, reply) => {
    const no = loginOnly(request.caller);
    if (no !== null) return reply.code(403).send(no);
    if (!robotIdPattern.test(request.params.id)) return reply.code(404).send(noSuchRobot);
    let gone: boolean;
    try {
      gone = await store.remove(request.params.id);
    } catch (error) {
      return refused(reply, error, "remove");
    }
    if (!gone) return reply.code(404).send(noSuchRobot);
    app.log.info({ robots: { step: "remove", id: request.params.id } }, "changed a saved robot");
    await options.gone?.(request.params.id).catch(() => undefined);
    return reply.send(await store.list());
  });
};
