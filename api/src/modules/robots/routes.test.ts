import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Fastify from "fastify";
import type { Caller } from "../../caller.js";
import { defaults } from "./evolve.js";
import { codeBrain, evolverDown, noMotors, noSuchRobot, noSuchRun, phoneWrites, robotNotSaved, robotRoutes, robotsFileBad, robotsGuest, robotsLocked, robotsOwn, robotsRead, runGoing, saidGenerations, staleRobot, startShape, tryShape } from "./routes.js";
import { createRunner } from "./runner.js";
import { createRunStore } from "./runs.js";
import { createRobotStore } from "./store.js";
import { fakeEvolver, ids, outcomeOf, walker } from "./test-kit.js";

const start = Date.parse("2026-12-24T03:00:00.000Z");
const others: readonly Caller[] = ["wall", "deckbuilder", "location", "board", "none"];

async function build(broken?: string) {
  const folder = await mkdtemp(join(tmpdir(), "robots-routes-"));
  if (broken !== undefined) await writeFile(join(folder, "robots.json"), broken);
  const store = createRobotStore({ file: join(folder, "robots.json"), newId: ids() });
  const runs = createRunStore({ folder: join(folder, "runs"), newId: ids() });
  const evolver = fakeEvolver();
  const mode = { guest: false, locked: false };
  const runner = createRunner({ runs, evolver, now: () => new Date(start), timer: { every: () => 1, clear: () => undefined } });
  const app = Fastify();
  app.decorateRequest("caller", "none");
  app.addHook("onRequest", async (request) => void (request.caller = (request.headers["x-test-caller"] as Caller | undefined) ?? "login"));
  await app.register(robotRoutes, { prefix: "/robots", store, runs, runner, evolver, guest: () => mode.guest, locked: () => mode.locked, now: () => new Date(start) });
  const ask = async (method: "GET" | "POST" | "PUT" | "DELETE", url: string, payload?: unknown, caller: Caller = "login") => {
    const reply = await app.inject({ method, url, headers: { "x-test-caller": caller }, ...(payload === undefined ? {} : { payload: payload as object }) });
    return { status: reply.statusCode, body: reply.json() as Record<string, any>, headers: reply.headers };
  };
  return { app, store, runs, evolver, runner, mode, ask, file: join(folder, "robots.json"), runFile: (id: string) => join(folder, "runs", `${id}.json`) };
}

const settings = { ...defaults, size: 6 };
const going = (id: string) => ({ robot: id, name: "Go far", settings, until: { generations: 20, minutes: null } });

test("saved robots are added, read, saved with a rev, copied and removed, by the phone only", async () => {
  const { ask } = await build();
  const added = await ask("POST", "/robots", { name: "Walker", robot: walker() });
  assert.deepEqual([added.status, added.body.robot.id, added.body.robot.motors, added.body.rev, added.headers["cache-control"]], [201, "00000001", 2, 1, "no-store"]);
  assert.equal((await ask("POST", "/robots", { name: "Bad", robot: { ...walker(), joints: [] } })).status, 400);
  assert.equal((await ask("POST", "/robots", { name: "<b>", robot: walker() })).status, 400);
  const saved = await ask("PUT", "/robots/00000001", { rev: 1, name: "Walker two" });
  assert.deepEqual([saved.status, saved.body.rev], [200, 2]);
  const stale = await ask("PUT", "/robots/00000001", { rev: 1, name: "Late" });
  assert.deepEqual([stale.status, stale.body.error, stale.body.current.rev, stale.body.current.name], [409, staleRobot, 2, "Walker two"]);
  assert.equal((await ask("POST", "/robots/00000001/copy", {})).body.robot.name, "Copy of Walker two");
  assert.deepEqual((await ask("GET", "/robots")).body.robots.map((one: { name: string }) => one.name), ["Copy of Walker two", "Walker two"]);
  assert.equal((await ask("GET", "/robots/00000001")).body.robot.parts.length, 3);
  for (const [method, url, payload] of [["POST", "/robots", { name: "X", robot: walker() }], ["PUT", "/robots/00000001", { rev: 2, name: "X" }], ["POST", "/robots/00000001/copy", {}], ["DELETE", "/robots/00000001", undefined], ["PUT", "/robots/open", { id: null }]] as const) {
    assert.deepEqual([(await ask(method, url, payload, "hub")).body, (await ask(method, url, payload, "jarvis")).body], [phoneWrites, phoneWrites], `${method} ${url}`);
    for (const caller of others) assert.deepEqual((await ask(method, url, payload, caller)).body, robotsOwn, `${method} ${url} ${caller}`);
  }
  assert.deepEqual((await ask("GET", "/robots", undefined, "jarvis")).body, robotsOwn, "Jarvis can't list every robot");
  assert.equal((await ask("DELETE", "/robots/00000001")).status, 200);
  assert.deepEqual((await ask("GET", "/robots/00000001")).body, noSuchRobot);
});

test("Jarvis and Claude read the open robot as facts, never its whole file, and not in guest mode or a lockdown", async () => {
  const { ask, mode } = await build();
  await ask("POST", "/robots", { name: "Walker", robot: walker() });
  const told = await ask("GET", "/robots/open", undefined, "jarvis");
  assert.deepEqual(told.body.open, { id: "00000001", name: "Walker", parts: 3, motors: ["hipl: sg90", "hipr: sg90"], sensors: [], grams: told.body.open.grams, brain: "pattern", rev: 1 });
  for (const caller of others) assert.deepEqual((await ask("GET", "/robots/open", undefined, caller)).body, robotsRead);
  mode.guest = true;
  assert.deepEqual([(await ask("GET", "/robots/open", undefined, "jarvis")).body, (await ask("GET", "/robots/runs", undefined, "hub")).body], [robotsGuest, robotsGuest]);
  assert.equal((await ask("GET", "/robots/open")).status, 200, "the phone still reads its own");
  const everyRead = ["/robots", "/robots/00000001", "/robots/open", "/robots/runs", "/robots/runs/00000001", "/robots/runs/00000001/told", "/robots/runs/00000001/why/best", "/robots/runs/00000001/replay/0-0", "/robots/challenges", "/robots/challenges/tries/00000001"];
  for (const url of everyRead) for (const caller of ["hub", "jarvis"] as const) assert.equal((await ask("GET", url, undefined, caller)).status === 409 || (await ask("GET", url, undefined, caller)).status === 403, true, `${url} for ${caller} with guests here`);
  for (const url of everyRead) assert.deepEqual([(await ask("GET", url, undefined, "hub")).status, (await ask("GET", url, undefined, "hub")).body], [409, robotsGuest], url);
  assert.equal((await ask("GET", "/robots/00000001")).status, 200, "and its whole robot");
  mode.guest = false;
  mode.locked = true;
  assert.deepEqual([(await ask("GET", "/robots/open", undefined, "jarvis")).status, (await ask("GET", "/robots/open", undefined, "jarvis")).body], [423, robotsLocked]);
  for (const url of everyRead) assert.deepEqual([(await ask("GET", url, undefined, "hub")).status, (await ask("GET", url, undefined, "hub")).body], [423, robotsLocked], url);
});

test("a servo whose range rounds away to nothing is refused when it's sent, not found unreadable after a restart", async () => {
  const { ask } = await build();
  const robot = walker();
  robot.joints[0] = { ...robot.joints[0], min: 0.01, max: 0.04 };
  const sent = await ask("POST", "/robots", { name: "Walker", robot });
  assert.deepEqual([sent.status, sent.body.error], [400, "joint 1 is a servo, so min has to be under max and both within 90 degrees of the middle"]);
});

test("a run is started from the phone with its settings checked, one at a time, and refused for a robot that can't evolve", async () => {
  const { ask, evolver, runner } = await build();
  await ask("POST", "/robots", { name: "Walker", robot: walker() });
  for (const bad of [{ ...going("00000001"), extra: 1 }, { ...going("00000001"), settings: { ...settings, size: 500 } }, { ...going("00000001"), settings: { ...settings, goal: "fly" } }, { ...going("00000001"), until: { generations: 0, minutes: null } }, { ...going("00000001"), until: { generations: 5, minutes: 100000 } }]) assert.deepEqual((await ask("POST", "/robots/runs", bad)).body, startShape);
  assert.deepEqual((await ask("POST", "/robots/runs", going("0000000f"))).body, noSuchRobot);
  await ask("POST", "/robots", { name: "Slab", robot: { ...walker(), parts: [walker().parts[0]], joints: [], brain: { kind: "pattern", hz: 1, waves: [] } } });
  assert.deepEqual((await ask("POST", "/robots/runs", going("00000002"))).body, noMotors);
  await ask("POST", "/robots", { name: "Coded", robot: { ...walker(), brain: { kind: "code", source: "print(1)" } } });
  assert.deepEqual((await ask("POST", "/robots/runs", going("00000003"))).body, codeBrain);
  evolver.down = true;
  const down = await ask("POST", "/robots/runs", going("00000001"));
  assert.deepEqual([down.status, down.body, runner.active()], [503, evolverDown, null]);
  assert.deepEqual((await ask("GET", "/robots/runs")).body.runs, [], "nothing was started, so there's no empty line left behind");
  evolver.down = false;
  const began = await ask("POST", "/robots/runs", going("00000001"));
  assert.deepEqual([began.status, began.body.run.state, began.body.run.until.gen, began.body.run.goal, runner.active()], [201, "running", 20, "far", began.body.run.id]);
  assert.deepEqual([(await ask("POST", "/robots/runs", going("00000001"))).status, (await ask("POST", "/robots/runs", going("00000001"))).body], [409, runGoing]);
  for (const caller of ["hub", "jarvis"] as const) assert.deepEqual((await ask("POST", "/robots/runs", going("00000001"), caller)).body, phoneWrites);
});

test("Jarvis and Claude start a run of the open robot by its goal, and stop one, but never in guest mode or a lockdown and never from any other caller", async () => {
  const { ask, evolver, mode, runner } = await build();
  await ask("POST", "/robots", { name: "Walker", robot: walker() });
  for (const bad of [{ robot: "open" }, { robot: "open", goal: "fly" }, { robot: "open", goal: "far", generations: 0 }, { robot: "open", goal: "far", name: "x" }, { robot: "nope", goal: "far" }]) assert.equal((await ask("POST", "/robots/runs/said", bad, "jarvis")).status, 400);
  assert.equal((await ask("POST", "/robots/runs/said", { robot: "open", goal: "far" })).status, 403, "the phone starts one in the studio");
  for (const caller of others) assert.equal((await ask("POST", "/robots/runs/said", { robot: "open", goal: "far" }, caller)).status, 403);
  mode.guest = true;
  assert.deepEqual((await ask("POST", "/robots/runs/said", { robot: "open", goal: "far" }, "jarvis")).body, robotsGuest);
  mode.guest = false;
  mode.locked = true;
  assert.deepEqual((await ask("POST", "/robots/runs/said", { robot: "open", goal: "far" }, "jarvis")).body, robotsLocked);
  mode.locked = false;
  const began = await ask("POST", "/robots/runs/said", { robot: "open", goal: "push" }, "jarvis");
  assert.deepEqual([began.status, began.body.run.name, began.body.run.goal, began.body.run.until.gen, began.body.run.kind], [201, "Stay up when pushed, Walker", "push", saidGenerations, "pattern"]);
  evolver.step(3);
  mode.guest = true;
  assert.deepEqual((await ask("POST", `/robots/runs/${began.body.run.id}/stop`, {}, "jarvis")).body, robotsGuest);
  mode.guest = false;
  const stopped = await ask("POST", `/robots/runs/${began.body.run.id}/stop`, {}, "jarvis");
  assert.deepEqual([stopped.status, stopped.body.run.state, stopped.body.run.gen, runner.active()], [200, "stopped", 3, null]);
  assert.deepEqual((await ask("POST", "/robots/runs/0000000f/stop", {}, "hub")).body, noSuchRun);
  for (const caller of others) assert.deepEqual((await ask("POST", `/robots/runs/${began.body.run.id}/stop`, {}, caller)).body, robotsRead);
});

test("a run's tree is read whole by the phone and as plain facts by Jarvis, with why one fell from its own numbers", async () => {
  const { ask, evolver, runs } = await build();
  await ask("POST", "/robots", { name: "Walker", robot: walker() });
  const began = await ask("POST", "/robots/runs", going("00000001"));
  const id = began.body.run.id as string;
  evolver.step(6);
  await ask("POST", `/robots/runs/${id}/stop`, {});
  const view = await ask("GET", `/robots/runs/${id}`);
  assert.equal(view.status, 200);
  assert.ok(view.body.tree.length > 0 && view.body.tree[0].genome.brain.length === 7 && view.body.branches.length === 3);
  assert.deepEqual((await ask("GET", `/robots/runs/${id}`, undefined, "jarvis")).body, robotsOwn);
  const told = await ask("GET", `/robots/runs/${id}/told`, undefined, "jarvis");
  assert.equal(JSON.stringify(told.body).includes("genome"), false);
  assert.match(told.body.say, /^Go far is stopped at generation 6 of 20: best [\d.]+ m, 3 branches going\.$/);
  assert.ok(told.body.line.length > 0 && told.body.line.length <= 12);
  const listed = await ask("GET", "/robots/runs", undefined, "hub");
  assert.deepEqual([listed.body.runs.length, listed.body.runs[0].line, listed.body.going], [1, [], null]);
  const record = await runs.get(id);
  assert.ok(record !== null);
  const first = record.run.nodes[0];
  assert.ok(first !== undefined);
  first.outcome = outcomeOf(0.4, { t: 2.35, way: "left", tilt: 71 });
  await runs.put(record);
  const why = await ask("GET", `/robots/runs/${id}/why/${first.id}`, undefined, "jarvis");
  assert.equal(why.body.say, "It went over to its left 2.35 seconds in, tipped 71 degrees, after getting 0.4 m. Its motors were at their limit 25% of the time.");
  assert.match((await ask("GET", `/robots/runs/${id}/why/best`, undefined, "hub")).body.say, /^It didn't fall over: it was upright for 100% of the run/);
  assert.equal((await ask("GET", `/robots/runs/${id}/why/5`, undefined, "hub")).body.generation <= 5, true);
  assert.equal((await ask("GET", `/robots/runs/${id}/why/99-9`, undefined, "hub")).status, 404);
});

test("the phone steers a run: stop a branch, branch from an ancestor, fork a new line with another goal, keep one as a robot, carry on, rename and remove", async () => {
  const { ask, evolver, runner } = await build();
  await ask("POST", "/robots", { name: "Walker", robot: walker() });
  const id = (await ask("POST", "/robots/runs", going("00000001"))).body.run.id as string;
  evolver.step(4);
  const pruned = await ask("POST", `/robots/runs/${id}/branches/1/stop`, {});
  assert.deepEqual([pruned.status, pruned.body.branches[1].alive, pruned.body.gen, evolver.job?.run?.branches[1]?.alive], [200, false, 4, false]);
  assert.equal((await ask("POST", `/robots/runs/${id}/branches/1/stop`, {})).status, 409);
  const node = pruned.body.tree[0].id as string;
  const split = await ask("POST", `/robots/runs/${id}/split`, { node });
  assert.deepEqual([split.status, split.body.branches.length, split.body.branches[3].from], [200, 4, node]);
  assert.equal((await ask("POST", `/robots/runs/${id}/split`, { node: "bad" })).status, 400);
  const kept = await ask("POST", `/robots/runs/${id}/keep`, { node, name: "Kept walker" });
  assert.deepEqual([kept.status, kept.body.robot.name], [201, "Kept walker"]);
  assert.deepEqual((await ask("POST", `/robots/runs/${id}/fork`, { node, name: "Stay up", goal: "push", generations: 10 })).body, runGoing);
  await ask("POST", `/robots/runs/${id}/stop`, {});
  const fork = await ask("POST", `/robots/runs/${id}/fork`, { node, name: "Stay up", goal: "push", generations: 10 });
  assert.deepEqual([fork.status, fork.body.run.goal, fork.body.run.parent, fork.body.run.robotName], [201, "push", { run: id, node }, "Walker"]);
  await ask("POST", `/robots/runs/${fork.body.run.id}/stop`, {});
  const wasLine = (await ask("GET", `/robots/runs/${id}`)).body;
  evolver.down = true;
  assert.equal((await ask("POST", `/robots/runs/${id}/carry-on`, { generations: 10, minutes: 30 })).status, 503);
  assert.deepEqual((await ask("GET", `/robots/runs/${id}`)).body, wasLine, "a line that couldn't be carried on is left as it was");
  evolver.down = false;
  const on = await ask("POST", `/robots/runs/${id}/carry-on`, { generations: 10, minutes: 30 });
  assert.deepEqual([on.status, on.body.run.until.gen, on.body.run.until.at, runner.active()], [201, 14, new Date(start + 30 * 60_000).toISOString(), id]);
  assert.equal((await ask("POST", `/robots/runs/${id}/carry-on`, { generations: 10, minutes: null })).status, 409);
  assert.equal((await ask("PUT", `/robots/runs/${id}`, { name: "Renamed" })).body.run.name, "Renamed");
  for (const [method, url, payload] of [["POST", `/robots/runs/${id}/split`, { node }], ["POST", `/robots/runs/${id}/keep`, { node, name: "X" }], ["PUT", `/robots/runs/${id}`, { name: "X" }], ["DELETE", `/robots/runs/${id}`, undefined], ["POST", `/robots/runs/${id}/branches/0/stop`, {}]] as const) assert.deepEqual((await ask(method, url, payload, "jarvis")).body, phoneWrites, url);
  const gone = await ask("DELETE", `/robots/runs/${id}`);
  assert.deepEqual([gone.status, gone.body.runs.length, runner.active()], [200, 1, null]);
});

test("carry on tapped twice at once starts it once, and it's still kept as going", async () => {
  const { ask, runs, runner, evolver } = await build();
  await ask("POST", "/robots", { name: "Walker", robot: walker() });
  const id = (await ask("POST", "/robots/runs", going("00000001"))).body.run.id as string;
  await ask("POST", `/robots/runs/${id}/stop`, {});
  const both = await Promise.all([10, 10].map((generations) => ask("POST", `/robots/runs/${id}/carry-on`, { generations, minutes: null })));
  assert.deepEqual([both.map((one) => one.status).sort(), runner.active(), (await runs.get(id))?.state], [[201, 409], id, "running"]);
  evolver.step(1);
  await runner.tick();
  assert.equal((await runs.get(id))?.state, "running");
});

test("removing a run whose file won't go says so, and the run is still there", async () => {
  const { ask, runFile } = await build();
  await ask("POST", "/robots", { name: "Walker", robot: walker() });
  const id = (await ask("POST", "/robots/runs", going("00000001"))).body.run.id as string;
  await ask("POST", `/robots/runs/${id}/stop`, {});
  await rm(runFile(id));
  await mkdir(runFile(id));
  const kept = await ask("DELETE", `/robots/runs/${id}`);
  assert.deepEqual([kept.status, kept.body, (await ask("GET", `/robots/runs/${id}`)).status], [500, robotNotSaved, 200]);
  await rm(runFile(id), { recursive: true });
  assert.deepEqual((await ask("DELETE", `/robots/runs/${id}`)).body, { runs: [] });
});

test("a challenge try is scored by the evolver, never by what the phone says, and the board keeps who made it", async () => {
  const { ask, evolver } = await build();
  await ask("POST", "/robots", { name: "Walker", robot: walker() });
  assert.deepEqual((await ask("POST", "/robots/challenges/sprint/tries", { saved: "00000001", score: 0.1 })).body, tryShape);
  assert.equal((await ask("POST", "/robots/challenges/fly/tries", { saved: "00000001" })).status, 404);
  const needs = await ask("POST", "/robots/challenges/throw/tries", { saved: "00000001" });
  assert.deepEqual([needs.status, needs.body.error], [400, "It needs a ball resting on it: add one from a part's top."]);
  assert.equal((await ask("POST", "/robots/challenges/sprint/tries", { saved: "00000001" })).status, 503, "no answer from the evolver is no score");
  evolver.answer = { result: { score: null, why: "It didn't cross the line upright: it got 0.40 m.", facts: "" } };
  assert.deepEqual((await ask("POST", "/robots/challenges/sprint/tries", { saved: "00000001" })).body, { scored: false, why: "It didn't cross the line upright: it got 0.40 m.", facts: "" });
  evolver.answer = { result: { score: 6.5, why: null, facts: "0.15 m/s." } };
  const scored = await ask("POST", "/robots/challenges/sprint/tries", { saved: "00000001" });
  assert.deepEqual([scored.status, scored.body.score, scored.body.place, scored.body.board[0].who, scored.body.board[0].robot], [201, 6.5, 0, "you", undefined]);
  assert.deepEqual(evolver.tasks.at(-1)?.kind === "attempt" && evolver.tasks.at(-1)?.robot.parts.length, 3);
  const board = await ask("GET", "/robots/challenges", undefined, "jarvis");
  assert.deepEqual([board.body.challenges.length, board.body.challenges.find((one: { id: string }) => one.id === "sprint").board.length], [7, 1]);
  const tryId = scored.body.board[0].id as string;
  assert.equal((await ask("GET", `/robots/challenges/tries/${tryId}`)).body.robot.parts.length, 3);
  assert.deepEqual((await ask("DELETE", `/robots/challenges/tries/${tryId}`, undefined, "hub")).body, phoneWrites);
  assert.equal((await ask("DELETE", `/robots/challenges/tries/${tryId}`)).status, 200);
});

test("a damaged file is never shown as nothing saved: every read, run, try and change is a 409 that says so, with the file left as it was", async () => {
  const { ask, file, store } = await build("{ not json");
  for (const [method, url, payload, caller] of [
    ["GET", "/robots", undefined, "login"],
    ["GET", "/robots", undefined, "hub"],
    ["GET", "/robots/00000001", undefined, "login"],
    ["GET", "/robots/open", undefined, "jarvis"],
    ["GET", "/robots/challenges", undefined, "login"],
    ["GET", "/robots/challenges/tries/00000001", undefined, "login"],
    ["POST", "/robots/challenges/sprint/tries", { saved: "00000001" }, "login"],
    ["POST", "/robots/runs", going("00000001"), "login"],
    ["POST", "/robots/runs/said", { robot: "open", goal: "far" }, "jarvis"],
    ["POST", "/robots", { name: "Walker", robot: walker() }, "login"],
    ["PUT", "/robots/00000001", { rev: 1, name: "Walker" }, "login"],
    ["POST", "/robots/00000001/copy", {}, "login"],
    ["DELETE", "/robots/00000001", undefined, "login"],
    ["PUT", "/robots/open", { id: null }, "login"],
  ] as const) {
    const reply = await ask(method, url, payload, caller);
    assert.deepEqual([reply.status, reply.body], [409, robotsFileBad], `${caller} ${method} ${url}`);
  }
  assert.equal(robotsFileBad.damaged, true, "which is how the studio tells it from any other refusal");
  await assert.rejects(store.kept(), "how many there are isn't known, so the privacy page doesn't say none");
  assert.equal(await readFile(file, "utf8"), "{ not json");
});

test("a first save sent again with its own key is one robot, not two, holds what was sent last, and never writes over what's changed since", async () => {
  const { app, ask } = await build();
  const add = async (key: string, name: string) => (await app.inject({ method: "POST", url: "/robots", headers: { "x-test-caller": "login", "save-key": key }, payload: { name, robot: walker() } })).json() as Record<string, any>;
  const key = "a".repeat(32);
  const first = await add(key, "Walker");
  assert.deepEqual(await add(key, "Walker"), first);
  const more = await add(key, "Walker two");
  assert.deepEqual([more.robot.id, more.rev], [first.robot.id, 2]);
  const stale = await add(key, "Walker");
  assert.deepEqual([stale.error, stale.current.id, stale.current.name], [staleRobot, first.robot.id, "Walker two"]);
  await add("b".repeat(32), "Walker");
  assert.equal((await ask("GET", "/robots")).body.robots.length, 2);
  assert.match((await add("nope", "Walker")).error, /save key/);
});
