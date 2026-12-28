import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Fastify from "fastify";
import type { Caller } from "../../caller.js";
import { begin, defaults, generation, type Run } from "./evolve.js";
import { nodeTold, whySay } from "./explain.js";
import { noSuchRun, robotRoutes, robotsRead, showMs, wallGuest, wallLocked, wallShape } from "./routes.js";
import { createRunner } from "./runner.js";
import { createRunStore, type RunRecord } from "./runs.js";
import { createRobotStore } from "./store.js";
import type { Driving } from "./drive.js";
import { fakeEvolver, fakeScore, ids, outcomeOf, walker } from "./test-kit.js";
import { wallTabs } from "../wall/tabs.js";
import { championsOf, createRobotWall, familyOf, familyTab, mostFamilyNodes, mostGenes, mostWalks, robotsLook, runBody, shownWalks, walkedWords, walkOf, wallPageId, wallSays, type Held } from "./wall.js";

const start = new Date("2026-12-24T03:00:00.000Z");

function evolved(generations: number, size = 6): Run {
  let run = begin(walker(), { ...defaults, size });
  for (let at = 0; at < generations; at += 1) run = generation(run, walker(), fakeScore) as Run;
  return run;
}

function recordOf(run: Run, more: Partial<RunRecord> = {}): RunRecord {
  return { id: "0000000a", name: "Go far, Walker", robot: "00000001", robotName: "Walker", base: walker(), parent: null, state: "done", why: null, until: { gen: 20, at: null }, started: start.toISOString(), changed: start.toISOString(), perMinute: 12, memory: 200, pinged: null, run, ...more };
}

test("the family tree the wall draws is the run's own: every dot a robot that beat its branch, parents before children, the best one's line marked, and never more than the wall can draw", () => {
  const run = evolved(20);
  const draw = familyOf({ run }, null);
  assert.ok(draw !== null);
  assert.deepEqual([draw.look, draw.gens, draw.upto, draw.nodes.length], ["family", 20, 20, run.nodes.length]);
  for (const [index, [gen, lane, parent, share, best]] of draw.nodes.entries()) {
    assert.ok(gen >= 0 && gen <= 20 && lane >= 0 && lane < draw.lanes && share >= 0 && share <= 1 && (best === 0 || best === 1));
    assert.ok(parent === -1 || (parent < index && draw.nodes[parent][0] <= gen), "a parent is drawn before its child");
  }
  const line = draw.nodes.filter((node) => node[4] === 1);
  assert.ok(line.length >= 1 && line.at(-1)?.[3] === 1, "the best robot is the top of its own line");
  assert.deepEqual(draw.scores.at(-1), [line.at(-1)?.[0], `${String(Math.round(Math.max(...run.nodes.map((node) => node.score)) * 100) / 100)} m`]);
  assert.equal(familyOf({ run }, 7)?.upto, 7);
  assert.equal(familyOf({ run }, 900)?.upto, 20, "a generation past the end shows the whole tree");
  assert.equal(familyOf({ run: begin(walker(), defaults) }, null), null, "nothing scored, nothing drawn");
  const long = evolved(120, 8);
  const many = { ...long, nodes: Array.from({ length: Math.ceil((mostFamilyNodes + 60) / long.nodes.length) }, (_, copy) => long.nodes.map((node) => ({ ...node, id: copy === 0 ? node.id : `${node.id}x${copy}`, parent: copy === 0 ? node.parent : node.parent === null ? null : `${node.parent}x${copy}` }))).flat() };
  const capped = familyOf({ run: many }, null);
  assert.ok(many.nodes.length > mostFamilyNodes && capped !== null && capped.nodes.length <= mostFamilyNodes);
  for (const [index, node] of (capped?.nodes ?? []).entries()) assert.ok(node[2] === -1 || node[2] < index);
});

test("the page says what the run is doing in the hub's own words, with its generation, best and seed, and nothing at all to a guest", async () => {
  const run = evolved(20);
  const body = runBody(recordOf(run, { state: "running" }), null, null);
  assert.deepEqual([body.kick, body.big, body.state, body.tone], ["Evolving now", "Go far, Walker", "ok", "watch"]);
  assert.deepEqual(body.rows.map((row) => row[0]), ["Generation", "Best", "Seed"]);
  assert.deepEqual([body.rows[0][1], body.rows[2][1]], ["20 of 20", String(defaults.seed)]);
  assert.equal(runBody(recordOf(run, { state: "running" }), null, "paused").kick, "Waiting while Jarvis talks");
  assert.deepEqual(["done", "stopped", "failed"].map((state) => runBody(recordOf(run, { state: state as RunRecord["state"] }), null, null).kick), ["Finished", "Stopped", "Stopped with a fault"]);
  assert.match(runBody(recordOf(run), 7, null).sub, /^Up to generation 7\./);
  const waiting = runBody(recordOf(begin(walker(), defaults), { state: "running" }), null, null);
  assert.deepEqual([waiting.state, waiting.draw], ["empty", null]);

  const wall = createRobotWall();
  const records = [recordOf(run), recordOf(evolved(3), { id: "0000000b", name: "Newer", changed: "2026-12-24T05:00:00.000Z" })];
  let going: string | null = null;
  const look = robotsLook({ runs: { list: async () => records }, wall, going: () => going, paused: () => true });
  const ask = { tab: null, guest: false, now: start, picked: null };
  const newest = await look(ask);
  assert.deepEqual([newest.id, newest.title, newest.tabs.length, newest.tabs[0].id, newest.tabs[0].body?.big], [wallPageId, "Robot evolution", 2, wallPageId, "Newer"]);
  going = "0000000a";
  assert.equal((await look(ask)).tabs[0].body?.big, "Go far, Walker", "the one going comes before the newest");
  wall.show({ run: "0000000b", generation: 2 });
  const asked = await look(ask);
  assert.deepEqual([asked.tabs[0].body?.big, (asked.tabs[1].body?.draw as { upto: number }).upto], ["Newer", 2], "the one asked for comes before both");
  wall.forget("0000000b");
  assert.equal((await look(ask)).tabs[0].body?.big, "Go far, Walker");
  const guest = await look({ ...ask, guest: true });
  assert.deepEqual([guest.tabs[0].body?.state, guest.tabs[0].body?.draw, guest.tabs[0].body?.rows], ["empty", null, []]);
  assert.doesNotMatch(JSON.stringify(guest), /Walker|Newer|Go far/);
  const none = await robotsLook({ runs: { list: async () => [] }, wall: createRobotWall(), going: () => null, paused: () => false })(ask);
  assert.deepEqual([none.tabs[0].body?.state, none.tabs[0].body?.big], ["empty", "No runs yet"]);
});

test("a run that ended with nothing scored has no first generation on its way, and one whose evolver isn't answering isn't evolving", async () => {
  const bare = begin(walker(), defaults);
  const said = (state: RunRecord["state"], held: Held = null) => { const body = runBody(recordOf(bare, { state }), null, held); return [body.kick, body.sub]; };
  assert.deepEqual(said("stopped"), ["Stopped", "It ended before any robot was scored."]);
  assert.deepEqual(said("failed"), ["Stopped with a fault", "It ended before any robot was scored."]);
  assert.deepEqual(said("running"), ["Evolving now", "Nothing has been scored yet. The first generation is on its way."]);
  assert.deepEqual(said("running", "down"), ["Waiting for the evolver", "Nothing has been scored yet, and the evolver isn't answering."]);
  const record = recordOf(evolved(3), { id: "0000000a", state: "running" });
  const kick = async (down: boolean, going: string | null) => (await robotsLook({ runs: { list: async () => [record] }, wall: createRobotWall(), going: () => going, paused: () => true, down: () => down })({ tab: null, guest: false, now: start, picked: null })).tabs.map((tab) => tab.body?.kick);
  assert.deepEqual([await kick(false, "0000000a"), await kick(true, "0000000a")], [["Waiting while Jarvis talks", "Waiting while Jarvis talks"], ["Waiting for the evolver", "Waiting for the evolver"]]);
});

test("POST /robots/wall picks what the page shows and opens it, for the phone, the hub's token and Jarvis; never for a guest or a locked hub, and never anything but a run's id and a generation", async () => {
  const folder = await mkdtemp(join(tmpdir(), "robots-wall-"));
  const store = createRobotStore({ file: join(folder, "robots.json"), newId: ids() });
  const runs = createRunStore({ folder: join(folder, "runs"), newId: ids() });
  const evolver = fakeEvolver();
  const mode = { guest: false, locked: false };
  const runner = createRunner({ runs, evolver, now: () => start, timer: { every: () => 1, clear: () => undefined } });
  const wall = createRobotWall();
  const opened: string[] = [];
  const times: (number | undefined)[] = [];
  let showing = 0;
  let answer: "opened" | "private" | "binned" = "opened";
  const app = Fastify();
  app.decorateRequest("caller", "none");
  app.addHook("onRequest", async (request) => void (request.caller = (request.headers["x-test-caller"] as Caller | undefined) ?? "login"));
  await app.register(robotRoutes, { prefix: "/robots", store, runs, runner, evolver, guest: () => mode.guest, locked: () => mode.locked, now: () => start, wall, openWall: (by, forMs) => (opened.push(by), times.push(forMs), answer), showing: () => void (showing += 1) });
  const ask = async (payload: unknown, caller: Caller = "login") => {
    const reply = await app.inject({ method: "POST", url: "/robots/wall", headers: { "x-test-caller": caller }, payload: payload as object });
    return [reply.statusCode, reply.json()];
  };
  await runs.put(recordOf(evolved(3)));

  assert.deepEqual(await ask({}), [200, { shown: true, wall: "opened", say: wallSays.opened }]);
  assert.deepEqual([wall.shown(), opened], [{ run: null, generation: null }, ["wand"]]);
  assert.deepEqual(await ask({ run: "0000000a", generation: 2, by: "jarvis" }, "jarvis"), [200, { shown: true, wall: "opened", say: wallSays.opened }]);
  assert.deepEqual([wall.shown(), opened], [{ run: "0000000a", generation: 2 }, ["wand", "jarvis"]]);
  assert.equal((await ask({ run: "0000000a" }, "hub"))[0], 200);
  assert.deepEqual([times, showing], [[showMs, showMs, showMs], 3], "long enough to watch a run from its first to its last, and whatever was being driven makes way");
  answer = "private";
  assert.deepEqual(await ask({}), [200, { shown: true, wall: "private", say: wallSays.private }]);
  for (const bad of [{ run: "nope" }, { run: 7 }, { generation: -1 }, { generation: 1.5 }, { generation: 10000 }, { run: "0000000a", page: "x" }, []]) assert.deepEqual(await ask(bad), [400, wallShape], JSON.stringify(bad));
  assert.deepEqual(await ask({ run: "0000000f" }), [404, noSuchRun]);
  for (const caller of ["wall", "deckbuilder", "location", "board", "none"] as const) assert.deepEqual(await ask({}, caller), [403, robotsRead], caller);
  const before = opened.length;
  mode.guest = true;
  for (const caller of ["login", "hub", "jarvis"] as const) assert.deepEqual(await ask({}, caller), [409, wallGuest], caller);
  mode.guest = false;
  mode.locked = true;
  for (const caller of ["login", "hub", "jarvis"] as const) assert.deepEqual(await ask({}, caller), [423, wallLocked], caller);
  assert.equal(opened.length, before, "a refusal opens nothing");
  mode.locked = false;

  wall.show({ run: "0000000a", generation: 2 });
  assert.equal((await app.inject({ method: "DELETE", url: "/robots/runs/0000000a", headers: { "x-test-caller": "login" }, payload: {} })).statusCode, 200);
  assert.deepEqual(wall.shown(), { run: null, generation: null }, "a deleted run isn't left on the wall's mind");

  const plain = Fastify();
  plain.decorateRequest("caller", "login");
  await plain.register(robotRoutes, { prefix: "/robots", store, runs, runner, evolver, guest: () => false, locked: () => false, now: () => start });
  assert.deepEqual((await plain.inject({ method: "POST", url: "/robots/wall", payload: {} })).json(), { shown: false, wall: "off", say: wallSays.off });
  await app.close();
  await plain.close();
});

test("the walk the wall shows is the run's own bests: one for each time a better one was found, first to last, each with its generation, how far it got and the brain that did it", () => {
  const run = evolved(20);
  const champions = championsOf({ run }, null);
  assert.ok(champions.length > 2);
  for (const [at, node] of champions.entries()) if (at > 0) assert.ok(node.score > champions[at - 1].score && node.gen > champions[at - 1].gen);
  assert.equal(champions.at(-1)?.score, Math.max(...run.nodes.map((node) => node.score)));
  const draw = walkOf(recordOf(run), null, false);
  assert.ok(draw !== null);
  assert.deepEqual([draw.look, draw.run, draw.going, draw.gens, draw.from], ["walk", "0000000a", false, 20, 0]);
  const shown = shownWalks(champions);
  assert.deepEqual(draw.walks.map((walk) => [walk.id, walk.gen, walk.brain, walk.out]), shown.map((node) => [node.id, node.gen, node.genome.brain, node.outcome]));
  assert.ok(draw.walks.length <= mostWalks);
  assert.deepEqual([draw.walks[0].gen, draw.walks.at(-1)?.gen], [champions[0].gen, champions.at(-1)?.gen], "the first and the last are always there");
  for (const [at, walk] of draw.walks.entries()) assert.ok(walk.until >= walk.gen && (at === draw.walks.length - 1 ? walk.until === 20 : walk.until < draw.walks[at + 1].gen));
  const going = walkOf(recordOf(run), null, true);
  assert.deepEqual([going?.going, going?.from], [true, draw.walks.length - 2], "while it's going it starts near the newest");
  const early = walkOf(recordOf(run), 5, false);
  assert.ok(early !== null && early.walks.every((walk) => walk.gen <= 5));
  assert.deepEqual([early.from, early.walks.at(-1)?.until], [early.walks.length - 1, 5], "a generation asked for shows the best there was by then");
  const one = walkOf(recordOf(run), 5, true);
  assert.deepEqual([one?.going, one?.from], [false, early.walks.length - 1], "one generation asked for stands still while the run goes on past it");
  assert.equal(walkOf(recordOf(begin(walker(), defaults)), null, true), null);
});

test("a long line, or one of big nets, is thinned to the ones that got better by most, so the wall is never sent more than it can hold", () => {
  const node = evolved(2).nodes[0];
  const many = (count: number, genes: number) => Array.from({ length: count }, (_, at) => ({ ...node, id: `n${at}`, gen: at, score: at % 10 === 0 ? at + 9 : at, genome: { brain: Array.from({ length: genes }, () => 0.5), body: [] } }));
  assert.equal(shownWalks(many(60, 10)).length, mostWalks);
  const big = shownWalks(many(60, 900));
  assert.ok(big.length >= 2 && big.length * 900 <= mostGenes);
  assert.deepEqual([big[0].id, big.at(-1)?.id], ["n0", "n59"]);
  assert.equal(shownWalks(many(60, mostGenes)).length, 2, "the first and the last whatever their size");
});

test("how far each got is said the way its goal is measured, and a fall says when", () => {
  const out = { ...outcomeOf(1), distance: 1.234, climbed: 24.6, seconds: 8, reached: 0.456 };
  assert.deepEqual((["far", "fast", "step", "push", "turn", "carry", "energy"] as const).map((goal) => walkedWords(goal, out)), ["1.23 m", "1.23 m", "climbed 25 mm", "up for 8.0 s", "46% of the way", "1.23 m", "1.23 m"]);
  assert.equal(walkedWords("push", { ...out, fell: { t: 2.34, way: "forwards", tilt: 90 } as never }), "up for 2.3 s");
  const run = evolved(3);
  const fallen = { ...run, nodes: run.nodes.map((node) => ({ ...node, outcome: { ...node.outcome, fell: { t: 3.21, way: "forwards", tilt: 90 } as never } })) };
  assert.equal(walkOf(recordOf(fallen), null, false)?.walks[0].fell, "fell after 3.2 s");
});

test("a run that's learning to explore says how much floor it covered, on the page and to Jarvis, and its tab says so", async () => {
  const run = evolved(3);
  const rooms = [{ covered: 0.5, bumps: 0, touching: 0, went: 6 }, { covered: 0.3, bumps: 1, touching: 0, went: 6 }];
  const exploring = { ...run, settings: { ...run.settings, goal: "explore" as const }, nodes: run.nodes.map((node) => ({ ...node, outcome: { ...node.outcome, fell: null, distance: 12, stalled: 0.1, rooms } })) };
  const record = recordOf(exploring, { state: "done" });
  assert.equal(walkOf(record, null, false)?.walks[0].said, "40% of the floor, 1 bump");
  assert.equal(whySay(nodeTold(record, exploring.nodes[0])), "It covered 40% of the floor, 1 bump in 2 rooms, driving 12 m. Its motors were at their limit 10% of the time.");
  assert.match(whySay({ ...nodeTold(record, exploring.nodes[0]), fell: { t: 3, way: "left", tilt: 80 } }), /in one of its rooms\. In all it covered 40% of the floor/);
  const page = await robotsLook({ runs: { list: async () => [record] }, wall: createRobotWall(), going: () => null, paused: () => false })({ guest: false, now: new Date() } as never);
  assert.deepEqual(page.tabs.map((tab) => tab.name), ["Learning to explore", "Family tree"]);
  assert.match(page.tabs[0].body?.sub ?? "", /same brain is in all four rooms/);
});

test("the page has the walk first and the family tree a step away, both of the same run, and while a robot's driven it has only that", async () => {
  const run = evolved(8);
  const record = recordOf(run, { state: "running" });
  let driven: Driving | null = null;
  const look = robotsLook({ runs: { list: async () => [record] }, wall: createRobotWall(), going: () => record.id, paused: () => false, driving: () => driven });
  const ask = { tab: null, guest: false, now: start, picked: null };
  const page = await look(ask);
  assert.deepEqual(page.tabs.map((tab) => [tab.id, tab.name, (tab.body?.draw as { look: string }).look, tab.body?.big, tab.body?.kick]), [[wallPageId, "Learning to walk", "walk", "Go far, Walker", "Evolving now"], [familyTab, "Family tree", "family", "Go far, Walker", "Evolving now"]]);
  assert.deepEqual(page.tabs.map((tab) => tab.id), wallTabs.filter((tab) => tab.page === wallPageId).map((tab) => tab.id), "the words that open a tab open one that's there");
  assert.match(page.tabs[0].body?.sub ?? "", /^The best robot so far/);
  const done = await robotsLook({ runs: { list: async () => [recordOf(run)] }, wall: createRobotWall(), going: () => null, paused: () => false })(ask);
  assert.match(done.tabs[0].body?.sub ?? "", /from the first generation to the last/);
  driven = { key: "0000000d", robot: { id: "00000001", name: "Walker", rev: 1, robot: walker() }, controls: { hipl: { to: "ly", flip: false }, hipr: { to: "rx", flip: true } }, gait: null, since: start.toISOString() };
  const driving = await look(ask);
  assert.deepEqual([driving.title, driving.tabs.map((tab) => [tab.id, tab.name]), driving.tabs[0].body?.rows], ["Walker", [[wallPageId, "Driving"]], [["Left stick", "hipl"], ["Right stick", "hipr"]]]);
  assert.deepEqual(driving.tabs[0].body?.draw, { look: "drive", key: "0000000d", robot: walker(), controls: driven.controls, gait: null });
  const guest = await look({ ...ask, guest: true });
  assert.doesNotMatch(JSON.stringify(guest), /Walker|hipl|legl/, "a guest is sent no robot and no name");
});
