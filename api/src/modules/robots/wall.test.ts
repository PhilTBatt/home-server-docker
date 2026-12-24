import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Fastify from "fastify";
import type { Caller } from "../../caller.js";
import { begin, defaults, generation, type Run } from "./evolve.js";
import { noSuchRun, robotRoutes, robotsGuest, robotsLocked, robotsRead, wallShape } from "./routes.js";
import { createRunner } from "./runner.js";
import { createRunStore, type RunRecord } from "./runs.js";
import { createRobotStore } from "./store.js";
import { fakeEvolver, fakeScore, ids, walker } from "./test-kit.js";
import { createRobotWall, familyOf, mostFamilyNodes, robotsLook, runBody, wallPageId, wallSays } from "./wall.js";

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
  const body = runBody(recordOf(run, { state: "running" }), null, false);
  assert.deepEqual([body.kick, body.big, body.state, body.tone], ["Evolving now", "Go far, Walker", "ok", "watch"]);
  assert.deepEqual(body.rows.map((row) => row[0]), ["Generation", "Best", "Seed"]);
  assert.deepEqual([body.rows[0][1], body.rows[2][1]], ["20 of 20", String(defaults.seed)]);
  assert.equal(runBody(recordOf(run, { state: "running" }), null, true).kick, "Waiting while Jarvis talks");
  assert.deepEqual(["done", "stopped", "failed"].map((state) => runBody(recordOf(run, { state: state as RunRecord["state"] }), null, false).kick), ["Finished", "Stopped", "Stopped with a fault"]);
  assert.match(runBody(recordOf(run), 7, false).sub, /^Up to generation 7\./);
  const waiting = runBody(recordOf(begin(walker(), defaults), { state: "running" }), null, false);
  assert.deepEqual([waiting.state, waiting.draw], ["empty", null]);

  const wall = createRobotWall();
  const records = [recordOf(run), recordOf(evolved(3), { id: "0000000b", name: "Newer", changed: "2026-12-24T05:00:00.000Z" })];
  let going: string | null = null;
  const look = robotsLook({ runs: { list: async () => records }, wall, going: () => going, paused: () => true });
  const ask = { tab: null, guest: false, now: start, picked: null };
  const newest = await look(ask);
  assert.deepEqual([newest.id, newest.title, newest.tabs.length, newest.tabs[0].id, newest.tabs[0].body?.big], [wallPageId, "Robot evolution", 1, wallPageId, "Newer"]);
  going = "0000000a";
  assert.equal((await look(ask)).tabs[0].body?.big, "Go far, Walker", "the one going comes before the newest");
  wall.show({ run: "0000000b", generation: 2 });
  const asked = await look(ask);
  assert.deepEqual([asked.tabs[0].body?.big, (asked.tabs[0].body?.draw as { upto: number }).upto], ["Newer", 2], "the one asked for comes before both");
  wall.forget("0000000b");
  assert.equal((await look(ask)).tabs[0].body?.big, "Go far, Walker");
  const guest = await look({ ...ask, guest: true });
  assert.deepEqual([guest.tabs[0].body?.state, guest.tabs[0].body?.draw, guest.tabs[0].body?.rows], ["empty", null, []]);
  assert.doesNotMatch(JSON.stringify(guest), /Walker|Newer|Go far/);
  const none = await robotsLook({ runs: { list: async () => [] }, wall: createRobotWall(), going: () => null, paused: () => false })(ask);
  assert.deepEqual([none.tabs[0].body?.state, none.tabs[0].body?.big], ["empty", "No runs yet"]);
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
  let answer: "opened" | "private" | "binned" = "opened";
  const app = Fastify();
  app.decorateRequest("caller", "none");
  app.addHook("onRequest", async (request) => void (request.caller = (request.headers["x-test-caller"] as Caller | undefined) ?? "login"));
  await app.register(robotRoutes, { prefix: "/robots", store, runs, runner, evolver, guest: () => mode.guest, locked: () => mode.locked, now: () => start, wall, openWall: (by) => (opened.push(by), answer) });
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
  answer = "private";
  assert.deepEqual(await ask({}), [200, { shown: true, wall: "private", say: wallSays.private }]);
  for (const bad of [{ run: "nope" }, { run: 7 }, { generation: -1 }, { generation: 1.5 }, { generation: 10000 }, { run: "0000000a", page: "x" }, []]) assert.deepEqual(await ask(bad), [400, wallShape], JSON.stringify(bad));
  assert.deepEqual(await ask({ run: "0000000f" }), [404, noSuchRun]);
  for (const caller of ["wall", "deckbuilder", "location", "board", "none"] as const) assert.deepEqual(await ask({}, caller), [403, robotsRead], caller);
  const before = opened.length;
  mode.guest = true;
  for (const caller of ["login", "hub", "jarvis"] as const) assert.deepEqual(await ask({}, caller), [409, robotsGuest], caller);
  mode.guest = false;
  mode.locked = true;
  for (const caller of ["login", "hub", "jarvis"] as const) assert.deepEqual(await ask({}, caller), [423, robotsLocked], caller);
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
