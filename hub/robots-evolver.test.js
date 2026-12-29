// @ts-check
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

const folder = mkdtempSync(join(tmpdir(), "robots-evolver-"));
after(() => rmSync(folder, { recursive: true, force: true }));
const built = await build({ stdin: { contents: 'export * as main from "../robots/src/main.ts"; export * as work from "../robots/src/work.ts"; export * as evolve from "./src/robots/evolve.ts"; export { starters } from "./src/robots/starters.ts"; export { ready } from "./src/physics/world.ts";', resolveDir: new URL(".", import.meta.url).pathname, loader: "ts" }, nodePaths: [new URL("./node_modules", import.meta.url).pathname], bundle: true, format: "esm", platform: "node", write: false, logLevel: "silent" });
writeFileSync(join(folder, "evolver.mjs"), built.outputFiles[0].text);
const { main, work, evolve, starters, ready } = await import(pathToFileURL(join(folder, "evolver.mjs")).href);
await ready();
const read = (/** @type {string} */ name) => readFileSync(new URL(name, import.meta.url), "utf8");
const base = starters[1].robot;

function fakeChild() {
  const child = /** @type {any} */ (new EventEmitter());
  child.sent = [];
  child.signals = [];
  child.send = (/** @type {any} */ message) => child.sent.push(message);
  child.kill = (/** @type {string} */ signal) => child.signals.push(signal);
  return child;
}

test("a run stopped or finished while it's paused leaves the evolver free to answer", async () => {
  for (const end of ["stop", "done"]) {
    /** @type {any[]} */
    const children = [];
    const evolver = main.createEvolver(() => (children.push(fakeChild()), children.at(-1)));
    evolver.begin("0000000a", base, evolve.begin(base, { ...evolve.defaults, size: 4 }), 5);
    children[0].emit("message", { type: "ready" });
    evolver.pause(true);
    if (end === "stop") evolver.stop();
    else children[0].emit("message", { type: "done", why: "reached" });
    assert.equal(evolver.state(-1).job.paused, false, end);
    if (end === "done") assert.equal(children[0].signals.at(-1), "SIGCONT", "never left asleep");
    const answer = evolver.task({ kind: "gait" });
    children.at(-1).emit("message", { type: "ready" });
    const asked = children.at(-1).sent.at(-1);
    children.at(-1).emit("message", { type: "task", id: asked.id, result: { ok: true } });
    assert.deepEqual(await answer, { ok: true });
    evolver.close();
  }
});

test("the evolver starts a worker only when a run or a question arrives, takes one run at a time, and gives back the newest generation", () => {
  const children = [];
  const evolver = main.createEvolver(() => {
    const child = fakeChild();
    children.push(child);
    return child;
  });
  assert.deepEqual([evolver.state(-1), children.length], [{ job: null }, 0], "nothing runs until something is asked");
  const run = evolve.begin(base, { ...evolve.defaults, size: 4 });
  assert.equal(evolver.begin("0000000a", base, run, 5), true);
  assert.equal(children.length, 1);
  assert.deepEqual(children[0].sent, [], "the run waits until the worker says it's ready");
  children[0].emit("message", { type: "ready" });
  assert.deepEqual(children[0].sent.map((/** @type {any} */ one) => [one.type, one.until]), [["job", 5]]);
  assert.equal(evolver.begin("0000000b", base, run, 5), false, "a second run is refused while one is going");
  children[0].emit("message", { type: "gen", run: { ...run, gen: 1 }, rss: 300e6, ms: 1500 });
  assert.deepEqual([evolver.state(0).job.run.gen, evolver.state(1).job.run, evolver.state(1).job.gen, evolver.state(1).job.rss], [1, null, 1, 300e6]);
  assert.equal(evolver.pause(true), true);
  assert.deepEqual([children[0].signals, evolver.state(-1).job.paused], [["SIGSTOP"], true]);
  evolver.pause(false);
  assert.equal(children[0].signals.at(-1), "SIGCONT");
  children[0].emit("message", { type: "done", why: "reached" });
  assert.equal(evolver.state(-1).job.done, "reached");
  assert.equal(evolver.pause(true), false, "a finished run can't be paused");
  assert.equal(evolver.begin("0000000b", base, run, 5), true, "a finished run makes way for the next, in a fresh worker");
  assert.deepEqual([children.length, children[0].signals.at(-1)], [2, "SIGKILL"]);
  children[1].emit("message", { type: "ready" });
  evolver.stop();
  assert.deepEqual([evolver.state(-1).job.done, children[1].signals.at(-1)], ["stopped", "SIGKILL"]);
  evolver.forget();
  assert.deepEqual(evolver.state(-1), { job: null });
  evolver.close();
});

test("a run in rooms isn't replayed one room at a time as if that were its score", () => {
  assert.match(work.doTask({ kind: "replay", robot: base, goal: "explore", every: 6 }).error, /in rooms/);
});

test("if the worker dies the run says so, and a question waiting on it is answered rather than left hanging", async () => {
  const children = [];
  const evolver = main.createEvolver(() => {
    const child = fakeChild();
    children.push(child);
    return child;
  });
  evolver.begin("0000000a", base, evolve.begin(base, { ...evolve.defaults, size: 4 }), 5);
  children[0].emit("message", { type: "ready" });
  const asked = evolver.task({ kind: "replay", robot: base, goal: "far", every: 6 });
  children[0].emit("exit", 137);
  assert.deepEqual(await asked, { error: "the evolver's worker stopped" });
  assert.equal(evolver.state(-1).job.done, "the evolver's worker stopped");
  evolver.close();
});

test("stopping a run answers a question that was waiting on its worker, drops what was queued for it, and a worker's own error never takes the server down", async () => {
  const children = [];
  const evolver = main.createEvolver(() => {
    const child = fakeChild();
    children.push(child);
    return child;
  });
  const run = evolve.begin(base, { ...evolve.defaults, size: 4 });
  evolver.begin("0000000a", base, run, 5);
  evolver.stop();
  const later = evolver.task({ kind: "replay", robot: base, goal: "far", every: 6 });
  assert.equal(children.length, 2);
  children[1].emit("message", { type: "ready" });
  assert.deepEqual(children[1].sent.map((/** @type {any} */ one) => one.type), ["task"], "the stopped run's job isn't handed to the next worker");
  evolver.begin("0000000b", base, run, 5);
  assert.deepEqual(await later, { error: "the evolver's worker stopped" }, "answered at once, not after a minute");
  assert.doesNotThrow(() => children[2].emit("error", new Error("spawn failed")));
  assert.equal(evolver.state(-1).job.done, "the evolver's worker couldn't start", "a worker that never started ends the run with a reason, so the hub isn't left waiting on it");
  assert.equal(evolver.begin("0000000c", base, run, 5), true, "and the next run can start");
  evolver.close();
});

test("over HTTP it answers health, takes a run only in the right shape, and refuses anything else", async () => {
  const child = fakeChild();
  const evolver = main.createEvolver(() => child);
  const serve = main.handler(evolver);
  const server = createServer((request, response) => void serve(request, response));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(undefined)));
  const port = /** @type {any} */ (server.address()).port;
  /** @param {string} method @param {string} path @param {unknown} [body] */
  const ask = async (method, path, body) => {
    const reply = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers: body === undefined ? {} : { "content-type": "application/json" }, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) });
    return [reply.status, await reply.json()];
  };
  assert.deepEqual(await ask("GET", "/health"), [200, { ok: true }]);
  assert.deepEqual(await ask("GET", "/job"), [200, { job: null }]);
  assert.deepEqual((await ask("GET", "/secrets"))[0], 404);
  assert.deepEqual((await ask("POST", "/job", "{not json"))[0], 400);
  assert.deepEqual((await ask("POST", "/job", { id: "../etc", base, run: {}, until: 5 }))[0], 400);
  assert.deepEqual((await ask("POST", "/job", { id: "0000000a", base, run: {}, until: 0 }))[0], 400);
  assert.deepEqual((await ask("POST", "/task", { task: { kind: "shell", run: "id" } }))[0], 400);
  const asking = ask("POST", "/task", { task: { kind: "gait", robot: base, walkers: [true, true] } });
  while (child.sent.length === 0) await new Promise((resolve) => setTimeout(resolve, 5), child.emit("message", { type: "ready" }));
  assert.deepEqual([child.sent[0].type, child.sent[0].task.kind], ["task", "gait"]);
  child.emit("message", { type: "task", id: child.sent[0].id, result: { gait: null } });
  assert.deepEqual(await asking, [200, { gait: null }]);
  assert.deepEqual((await ask("POST", "/job", "x".repeat(main.limits.bodyBytes + 10)))[0], 400, "a body over the most a run can be isn't read");
  const run = evolve.begin(base, { ...evolve.defaults, size: 4 });
  assert.deepEqual(await ask("POST", "/job", { id: "0000000a", base, run, until: 3 }), [202, { started: true }]);
  assert.deepEqual((await ask("POST", "/job", { id: "0000000b", base, run, until: 3 }))[0], 409);
  evolver.stop();
  assert.deepEqual(await ask("POST", "/job", { id: "0000000c", base, run: { ...run, nodes: Array(8000).fill("x".repeat(500)) }, until: 3 }), [202, { started: true }], "a long run of a big robot's net, about 4 MB, is taken");
  assert.equal((await ask("POST", "/job/stop", {}))[1].job.done, "stopped");
  assert.deepEqual(await ask("POST", "/job/forget", {}), [200, { job: null }]);
  evolver.close();
  server.closeAllConnections();
  await new Promise((resolve) => server.close(() => resolve(undefined)));
});

test("the worker runs a real run to its last generation, answers a replay with frames and a challenge with a score, and refuses what isn't a robot", { timeout: 120000 }, async () => {
  /** @type {any[]} */
  const out = [];
  /** @type {(message: any) => void} */
  let handle = () => undefined;
  const run = evolve.begin(base, { ...evolve.defaults, size: 4 }, 1);
  let quit = false;
  const done = work.work((/** @type {any} */ message) => out.push(message), (/** @type {any} */ taken) => (handle = taken), () => (quit = true));
  handle({ type: "job", base, run, until: 3 });
  handle({ type: "task", id: 1, task: { kind: "replay", robot: base, goal: "far", every: 12 } });
  handle({ type: "task", id: 2, task: { kind: "attempt", robot: base, challenge: "sprint" } });
  handle({ type: "task", id: 3, task: { kind: "replay", robot: { v: 9 }, goal: "far", every: 12 } });
  handle({ type: "task", id: 4, task: { kind: "attempt", robot: base, challenge: "fly" } });
  for (let wait = 0; wait < 400 && !out.some((one) => one.type === "done"); wait += 1) await new Promise((resolve) => setTimeout(resolve, 50));
  handle({ type: "quit" });
  await done;
  assert.equal(quit, true);
  assert.equal(out[0].type, "ready");
  const gens = out.filter((one) => one.type === "gen");
  assert.deepEqual(gens.map((one) => one.run.gen), [1, 2, 3]);
  assert.ok(gens[2].rss > 0 && gens[2].ms >= 0);
  assert.deepEqual(out.filter((one) => one.type === "done").map((one) => one.why), ["reached"]);
  const local = [1, 2, 3].reduce((state) => evolve.generation(state, base, (/** @type {any} */ robot) => /** @type {any} */ (work.doTask({ kind: "replay", robot, goal: "far", every: 30 })).outcome), run);
  assert.deepEqual(gens[2].run.nodes.map((/** @type {any} */ node) => node.score), local.nodes.map((/** @type {any} */ node) => node.score), "the same seed gives the same run here as there");
  const answers = new Map(out.filter((one) => one.type === "task").map((one) => [one.id, one.result]));
  assert.deepEqual([answers.get(1).frames.parts, answers.get(1).frames.data.length, answers.get(1).outcome.broke], [base.parts.length, 60 * base.parts.length * 7, false]);
  assert.equal(answers.get(2).result.score, null, "a still two-wheeler doesn't cross the line");
  assert.deepEqual([answers.get(3), answers.get(4)], [{ error: "a robot needs exactly v, parts, joints and brain" }, { error: "there's no such challenge" }]);
  const stale = [];
  const second = work.work((/** @type {any} */ message) => stale.push(message), (/** @type {any} */ taken) => (handle = taken), () => undefined);
  handle({ type: "job", base: starters[0].robot, run, until: 3 });
  handle({ type: "quit" });
  await second;
  assert.deepEqual(stale.map((one) => [one.type, one.why]), [["done", "the run didn't fit its robot"], ["ready", undefined]]);
});

test("the worker works out how a robot with legs turns, for the legs that walk, and refuses a list that isn't one for each motor", () => {
  const crawler = { ...starters[2].robot, brain: { kind: "pattern", hz: 1.5, waves: [{ amp: 0.9, phase: 0, mid: 0 }, { amp: 0.9, phase: 0, mid: 0 }] } };
  const { gait } = /** @type {any} */ (work.doTask({ kind: "gait", robot: crawler, walkers: [true, true] }));
  assert.deepEqual(Object.keys(gait).sort(), ["ahead", "back", "left", "right"]);
  for (const walkers of [undefined, "yes", [true], [true, 1], [true, true, true]]) assert.deepEqual(work.doTask({ kind: "gait", robot: crawler, walkers }), { error: "say which motors walk, one for each" }, String(walkers));
  assert.deepEqual(work.doTask({ kind: "gait", robot: { v: 9 }, walkers: [] }), { error: "a robot needs exactly v, parts, joints and brain" });
});

test("the container is built from its own folder on the API's pinned Node image, runs as node with only its two built files, and the server never loads the physics", () => {
  const dockerfile = read("../robots/Dockerfile");
  const apiImage = /^FROM (\S+)/m.exec(read("../api/Dockerfile"))?.[1];
  assert.deepEqual([...dockerfile.matchAll(/^FROM (\S+)/gm)].map(([, image]) => image), [apiImage, apiImage]);
  assert.match(dockerfile, /^RUN npm ci && npx esbuild --version \|\| \(npm ci && npx esbuild --version\)$/m, "an esbuild whose own package never arrived is asked for once more, and never kept as a finished step");
  assert.match(dockerfile, /COPY --from=build \/app\/dist \.\/dist\nUSER node\nCMD \["node", "\/app\/dist\/main\.js"\]\n$/);
  const server = read("../robots/src/main.ts");
  assert.doesNotMatch(server, /^import (?!type)[^;]*(work|physics|rapier)/m, "only the worker loads Rapier, so the idle server stays small");
  assert.match(server, /fork\(join\(dirname\(here\), "worker\.js"\), \[\], \{ execArgv: workerFlags, serialization: "json" \}\)/);
  assert.match(server, /setPriority\(made\.pid, 19\)/);
  assert.deepEqual(main.workerFlags, ["--max-old-space-size=192"], "only a flag every Node takes is on the command line, so a renamed engine flag can't stop the worker starting");
  assert.match(read("../robots/src/worker.ts"), /^export const engineFlags = \["--no-wasm-tier-up", "--no-wasm-dynamic-tiering"\];\nfor \(const flag of engineFlags\) setFlagsFromString\(flag\);$/m, "the worker keeps the physics in its first, small compile, which is what holds its memory down");
  assert.doesNotMatch(server + read("../robots/src/work.ts") + read("../robots/src/worker.ts"), /node:fs|writeFile|exec\(|execSync|spawn\(|process\.env|fetch\(/, "it reads and writes no files, runs no commands, reads no settings and calls nothing");
  assert.match(JSON.parse(read("../robots/package.json")).scripts.build, /^esbuild src\/main\.ts src\/worker\.ts --bundle --platform=node --format=esm /);
});
