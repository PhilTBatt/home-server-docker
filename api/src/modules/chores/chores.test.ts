import assert from "node:assert/strict";
import fs from "node:fs";
import { mkdir, mkdtemp, readdir, readFile, rename, stat, unlink, utimes, writeFile } from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import Fastify from "fastify";
import { switchKeys, type Features } from "../../config.js";
import { choreJobFor, choresLockedWhy, createChores, outputLines, pauseChoresWith, pickUpMs, readResult, steppedAside, switchJobOf, switchOfJob } from "./chores.js";
import { isUseJob } from "../use/jobs.js";
import { chores } from "./routes.js";

const allOn: Features = { alerts: true, heartbeat: true, dailySummary: true, memoryInbox: true, memoryUpload: true, deals: true, findPhone: true, trains: true, trainAlerts: true, expiryAlerts: true, watchers: true, catchUp: true, modes: true, reminders: true, chores: true, sessions: true, spotify: true, talk: true, wall: true, projector: true, events: true, morning: true, switches: true };
const now = new Date("2026-11-27T12:00:00.000Z");

async function folder() {
  const dir = await mkdtemp(join(tmpdir(), "chores-"));
  await mkdir(join(dir, "requests"));
  await mkdir(join(dir, "results"));
  return dir;
}

function setUp(dir: string, ids = ["0123456789abcdef", "fedcba9876543210", "00000000000000aa"]) {
  const logs: { level: string; message: string; fields: Record<string, unknown> }[] = [];
  const made = [...ids];
  const kept = createChores({
    dir,
    makeId: () => made.shift() ?? "ffffffffffffffff",
    log: { info: (fields, message) => logs.push({ level: "info", message, fields }), warn: (fields, message) => logs.push({ level: "warn", message, fields }) },
  });
  return { kept, logs };
}

test("a request writes one file naming only the job, readable only by the API's user, and answers with its id", async () => {
  const dir = await folder();
  const { kept, logs } = setUp(dir);
  const asked = await kept.request("rebuild-api", new Date());
  assert.deepEqual(Object.keys(asked), ["id", "job", "requestedAt"]);
  assert.deepEqual(await readdir(join(dir, "requests")), ["0123456789abcdef.job"]);
  assert.equal(await readFile(join(dir, "requests", "0123456789abcdef.job"), "utf8"), "rebuild-api\n");
  assert.equal((await stat(join(dir, "requests", "0123456789abcdef.job"))).mode & 0o777, 0o600);
  assert.deepEqual(logs.at(-1), { level: "info", message: "chore requested", fields: { id: "0123456789abcdef", job: "rebuild-api" } });
});

test("a job that isn't on the list is never written", async () => {
  const dir = await folder();
  const { kept } = setUp(dir);
  for (const job of ["reboot", "rebuild-api\nrun-tests", "../x", ""]) assert.deepEqual(await kept.request(job, now), { refused: "That isn't a chore", status: 409 }, job);
  assert.deepEqual(await readdir(join(dir, "requests")), []);
});

test("while a request waits for the runner, another is refused", async () => {
  const dir = await folder();
  const { kept, logs } = setUp(dir);
  await kept.request("run-tests", new Date());
  assert.deepEqual(await kept.request("pull-images", new Date()), { refused: "A chore is already waiting for the runner to pick it up", status: 409 });
  assert.ok(logs.some((line) => line.message === "chore refused: one is waiting for the runner"));
  assert.deepEqual((await kept.result("0123456789abcdef"))?.state, "waiting");
});

test("two chores asked for at the same moment, by one part of the hub or two, leave one request, and the other is told at once that one is waiting", async () => {
  const dir = await folder();
  const { kept } = setUp(dir);
  const images = createChores({ dir: `${dir}/`, jobs: (job) => job === "image-digests", makeId: () => "00000000000000bb" });
  const waiting = { refused: "A chore is already waiting for the runner to pick it up", status: 409 };
  const [first, ...rest] = await Promise.all([kept.request("rebuild-api", new Date()), kept.request("rebuild-api", new Date()), images.request("image-digests", new Date())]);
  assert.equal("id" in first && first.id, "0123456789abcdef");
  assert.deepEqual(rest, [waiting, waiting]);
  assert.deepEqual(await readdir(join(dir, "requests")), ["0123456789abcdef.job"]);
});

test("a request the runner never picks up is removed after 2 minutes, says why, and lets the next through", async () => {
  const dir = await folder();
  const { kept, logs } = setUp(dir);
  await kept.request("run-tests", new Date());
  const old = (Date.now() - pickUpMs - 1000) / 1000;
  await utimes(join(dir, "requests", "0123456789abcdef.job"), old, old);
  const next = await kept.request("pull-images", new Date());
  assert.equal("id" in next && next.id, "fedcba9876543210");
  assert.deepEqual(await readdir(join(dir, "requests")), ["fedcba9876543210.job"]);
  const dropped = await kept.result("0123456789abcdef");
  assert.deepEqual([dropped?.state, dropped?.why], ["dropped", "the runner didn't pick it up within 2 minutes: is home-hub-runner@<user>.path enabled?"]);
  assert.ok(logs.some((line) => line.level === "warn" && line.message.includes("never picked up")));
});

test("chores sharing one folder each see a drop another made, so a request never goes missing", async () => {
  const dir = await folder();
  const main = createChores({ dir: `${dir}/`, jobs: choreJobFor(true, true), makeId: () => "0123456789abcdef" });
  const explain = createChores({ dir, jobs: (job) => job === "explain", makeId: () => "fedcba9876543210" });
  const images = createChores({ dir, jobs: (job) => job === "image-digests", makeId: () => "00000000000000aa" });
  const other = createChores({ dir: await folder(), makeId: () => "00000000000000bb" });
  await images.request("image-digests", new Date());
  const old = (Date.now() - pickUpMs - 1000) / 1000;
  await utimes(join(dir, "requests", "00000000000000aa.job"), old, old);
  assert.equal("id" in (await main.request("run-tests", new Date())), true);
  const why = "the runner didn't pick it up within 2 minutes: is home-hub-runner@<user>.path enabled?";
  for (const one of [images, main, explain]) assert.deepEqual([(await one.result("00000000000000aa"))?.state, (await one.result("00000000000000aa"))?.why], ["dropped", why]);
  assert.equal(await other.result("00000000000000aa"), null, "a different folder knows nothing of it");
  await utimes(join(dir, "requests", "0123456789abcdef.job"), old, old);
  assert.equal("id" in (await explain.request("explain", new Date())), true);
  assert.equal((await main.result("0123456789abcdef"))?.state, "dropped");
});

test("while the runner says one is running, another is refused, until its time limit is well past", async () => {
  const dir = await folder();
  const { kept } = setUp(dir);
  await writeFile(join(dir, "results", "aaaaaaaaaaaaaaaa.json"), JSON.stringify({ id: "aaaaaaaaaaaaaaaa", job: "rebuild-api", state: "running", startedAt: "2026-11-27T11:50:00Z", limitSeconds: 900 }));
  assert.deepEqual(await kept.request("run-tests", now), { refused: "rebuild-api is already running, since 2026-11-27T11:50:00Z: one at a time", status: 409 });
  const after = await kept.request("run-tests", new Date("2026-11-27T12:07:01.000Z"));
  assert.equal("id" in after, true, "a run that never finished doesn't block for ever");
});

test("a finished result is read back with its numbers and the last lines of its output", async () => {
  const dir = await folder();
  const { kept } = setUp(dir);
  await writeFile(join(dir, "results", "0123456789abcdef.json"), JSON.stringify({ id: "0123456789abcdef", job: "run-tests", state: "done", exit: 1, timedOut: false, seconds: 312, startedAt: "2026-11-27T11:50:00Z", endedAt: "2026-11-27T11:55:12Z", limitSeconds: 2400 }));
  await writeFile(join(dir, "results", "0123456789abcdef.out"), "== api\n\u001b[1mℹ tests 10\u001b[0m\n\nℹ fail 1\u0007\n");
  assert.deepEqual(await kept.result("0123456789abcdef"), { id: "0123456789abcdef", state: "done", job: "run-tests", exit: 1, timedOut: false, seconds: 312, startedAt: "2026-11-27T11:50:00Z", endedAt: "2026-11-27T11:55:12Z", limitSeconds: 2400, why: null, output: ["== api", "ℹ tests 10", "ℹ fail 1"] });
  assert.equal(await kept.result("1111111111111111"), null);
});

test("a refused result and one that can't be read say so", async () => {
  const dir = await folder();
  const { kept } = setUp(dir);
  await writeFile(join(dir, "results", "0123456789abcdef.json"), JSON.stringify({ id: "0123456789abcdef", state: "refused", why: "that job isn't on the runner's list", endedAt: "2026-11-27T11:55:12Z" }));
  assert.deepEqual([(await kept.result("0123456789abcdef"))?.state, (await kept.result("0123456789abcdef"))?.why], ["refused", "that job isn't on the runner's list"]);
  await writeFile(join(dir, "results", "fedcba9876543210.json"), "{broken");
  assert.deepEqual((await kept.result("fedcba9876543210"))?.why, "the result file couldn't be read");
});

test("readResult takes only a result for the id asked, and only known jobs, states and numbers", () => {
  const id = "0123456789abcdef";
  assert.equal(readResult(id, JSON.stringify({ id: "fedcba9876543210", state: "done" })), null);
  assert.equal(readResult(id, JSON.stringify({ id, state: "exploded" })), null);
  assert.deepEqual(readResult(id, JSON.stringify({ id, state: "done", job: "rm -rf /", exit: -1, seconds: 1.5, startedAt: "yesterday", why: "a\u0000b\u202ec" }))?.job, null);
  const odd = readResult(id, JSON.stringify({ id, state: "done", job: "rm -rf /", exit: -1, seconds: 1.5, startedAt: "yesterday", why: "a\u0000b\u202ec" }));
  assert.deepEqual([odd?.exit, odd?.seconds, odd?.startedAt, odd?.why], [null, null, null, "abc"]);
});

test("outputLines keeps at most 4,000 bytes and 40 lines, with control and hidden characters taken out", () => {
  const lines = outputLines(Array.from({ length: 100 }, (_, i) => `line ${i}`).join("\n"));
  assert.equal(lines.length, 40);
  assert.equal(lines.at(-1), "line 99");
  assert.ok(Buffer.byteLength(outputLines("x".repeat(10_000)).join("\n")) <= 4_000);
  assert.deepEqual(outputLines("ok\u202ehidden\u200b\n"), ["okhidden"]);
});

test("a request can't be written when the folder isn't there, and says so", async () => {
  const { kept, logs } = setUp(join(tmpdir(), "no-such-chores-folder"));
  assert.deepEqual(await kept.request("rebuild-api", now), { refused: "Couldn't write the request: is chores/requests there and mounted?", status: 500 });
  assert.ok(logs.some((line) => line.level === "warn"));
});

async function buildApp(dir: string, features = allOn) {
  const { kept } = setUp(dir);
  const app = Fastify();
  app.register(chores, { prefix: "/chores", features, chores: kept, now: () => new Date() });
  return app;
}

test("POST /chores/<job> asks for a job on the list and GET /chores/<id> reads its result", async () => {
  const dir = await folder();
  const app = await buildApp(dir);
  const asked = await app.inject({ method: "POST", url: "/chores/pull-images" });
  assert.deepEqual([asked.statusCode, asked.json().id, asked.json().job], [200, "0123456789abcdef", "pull-images"]);
  assert.deepEqual((await app.inject({ method: "GET", url: "/chores/0123456789abcdef" })).json().state, "waiting");
  const again = await app.inject({ method: "POST", url: "/chores/run-tests" });
  assert.deepEqual([again.statusCode, again.json()], [409, { error: "A chore is already waiting for the runner to pick it up" }]);
});

test("the routes refuse a job not on the list, an odd id, and an unknown one, and say when they're switched off", async () => {
  const dir = await folder();
  const app = await buildApp(dir);
  const odd = await app.inject({ method: "POST", url: "/chores/reboot" });
  assert.deepEqual([odd.statusCode, odd.json()], [400, { error: "job must be one of rebuild-api, run-tests, pull-images, or session-start-<name> or session-stop-<name> for a session the runner knows, or switch-on-<switch> or switch-off-<switch> for one of the hub's switches, like switch-on-deals" }]);
  assert.deepEqual((await app.inject({ method: "GET", url: "/chores/xyz" })).json(), { error: "id must be a chore's id, as POST /chores/<job> gave it" });
  assert.deepEqual((await app.inject({ method: "GET", url: "/chores/1111111111111111" })).json(), { error: "No chore with that id" });
  assert.deepEqual(await readdir(join(dir, "requests")), []);
  const off = await buildApp(dir, { ...allOn, chores: false });
  for (const [method, url] of [["POST", "/chores/rebuild-api"], ["GET", "/chores/0123456789abcdef"]] as const) {
    const reply = await off.inject({ method, url });
    assert.deepEqual([reply.statusCode, reply.json()], [404, { error: "Chores are switched off" }]);
  }
  assert.deepEqual(await readdir(join(dir, "requests")), []);
});

test("session jobs are chores only while sessions are on, and only with a plain name", () => {
  const off = choreJobFor(false);
  const on = choreJobFor(true);
  assert.deepEqual(["rebuild-api", "session-start-docker", "session-stop-brain"].map(off), [true, false, false]);
  assert.deepEqual(["rebuild-api", "session-start-docker", "session-stop-brain", "session-start-a-b-9"].map(on), [true, true, true, true]);
  for (const job of ["session-start-", "session-start-Docker", "session-start-x y", "session-restart-docker", "session-start-docker;ls", `session-start-${"a".repeat(21)}`, "session-start-../x"]) assert.equal(on(job), false, job);
});

test("with sessions on, a session job is written like any chore, and with them off it's a 400 naming only the fixed jobs", async () => {
  const dir = await folder();
  const app = Fastify();
  app.register(chores, { prefix: "/chores", features: allOn, chores: createChores({ dir, jobs: choreJobFor(true), makeId: () => "0123456789abcdef" }) });
  assert.equal((await app.inject({ method: "POST", url: "/chores/session-start-docker" })).json().job, "session-start-docker");
  assert.equal(await readFile(join(dir, "requests", "0123456789abcdef.job"), "utf8"), "session-start-docker\n");
  const offDir = await folder();
  const off = Fastify();
  off.register(chores, { prefix: "/chores", features: { ...allOn, sessions: false, switches: false }, chores: createChores({ dir: offDir, jobs: choreJobFor(false) }) });
  const refused = await off.inject({ method: "POST", url: "/chores/session-start-docker" });
  assert.deepEqual([refused.statusCode, refused.json()], [400, { error: "job must be one of rebuild-api, run-tests, pull-images" }]);
  assert.deepEqual(await readdir(join(offDir, "requests")), []);
});

test("a session job's result keeps its name, and a job no list has is dropped from a result", () => {
  const id = "0123456789abcdef";
  assert.equal(readResult(id, JSON.stringify({ id, state: "done", job: "session-stop-brain" }))?.job, "session-stop-brain");
  assert.equal(readResult(id, JSON.stringify({ id, state: "done", job: "session-stop-Brain!" }))?.job, null);
});

test("a switch job names one of the hub's feature switches, in lower case with dashes, and is a chore only while switch flipping is on", () => {
  assert.deepEqual(switchOfJob("switch-on-deals"), { key: "DEALS", on: true });
  assert.deepEqual(switchOfJob("switch-off-train-alerts"), { key: "TRAIN_ALERTS", on: false });
  assert.deepEqual(switchOfJob("switch-off-switches"), { key: "SWITCHES", on: false });
  for (const key of Object.values(switchKeys)) for (const on of [true, false]) assert.deepEqual(switchOfJob(switchJobOf(key, on)), { key, on }, key);
  for (const job of ["switch-on-login-guard", "switch-on-deals-ai", "switch-on-api-token", "switch-on-reminders", "switch-off-wall", "switch-on-DEALS", "switch-on-deals ", "switch-maybe-deals", "switch-on-", "switch-on-deals;ls", "switch-on-train_alerts", "switch-on-../deals", `switch-on-${"a".repeat(31)}`]) {
    assert.equal(switchOfJob(job), null, job);
    assert.equal(choreJobFor(true, true)(job), false, job);
  }
  assert.deepEqual(["switch-on-deals", "switch-off-chores", "rebuild-api"].map(choreJobFor(true, false)), [false, false, true]);
  assert.deepEqual(["switch-on-deals", "switch-off-chores", "session-start-docker"].map(choreJobFor(false, true)), [true, true, false]);
});

test("with switch flipping on, a switch job is written like any chore, and with it off it's a 400 that doesn't offer one", async () => {
  const dir = await folder();
  const app = Fastify();
  app.register(chores, { prefix: "/chores", features: allOn, chores: createChores({ dir, jobs: choreJobFor(true, true), makeId: () => "0123456789abcdef" }) });
  assert.equal((await app.inject({ method: "POST", url: "/chores/switch-on-deals" })).json().job, "switch-on-deals");
  assert.equal(await readFile(join(dir, "requests", "0123456789abcdef.job"), "utf8"), "switch-on-deals\n");
  const refused = await app.inject({ method: "POST", url: "/chores/switch-on-login-guard" });
  assert.equal(refused.statusCode, 400);
  const offDir = await folder();
  const off = Fastify();
  off.register(chores, { prefix: "/chores", features: { ...allOn, switches: false }, chores: createChores({ dir: offDir, jobs: choreJobFor(true, false) }) });
  const offRefused = await off.inject({ method: "POST", url: "/chores/switch-on-deals" });
  assert.deepEqual([offRefused.statusCode, offRefused.json()], [400, { error: "job must be one of rebuild-api, run-tests, pull-images, or session-start-<name> or session-stop-<name> for a session the runner knows" }]);
  assert.deepEqual(await readdir(join(offDir, "requests")), []);
  assert.equal(readResult("0123456789abcdef", JSON.stringify({ id: "0123456789abcdef", state: "done", job: "switch-off-train-alerts" }))?.job, "switch-off-train-alerts");
  assert.equal(readResult("0123456789abcdef", JSON.stringify({ id: "0123456789abcdef", state: "done", job: "switch-off-login-guard" }))?.job, null);
});

test("the latest finished run of a job is read with its output, ignoring other jobs, running ones and odd files", async () => {
  const dir = await folder();
  const chores = createChores({ dir, jobs: choreJobFor(true, true) });
  assert.equal(await chores.latest("run-tests"), null);
  const write = async (id: string, fields: Record<string, unknown>, out = "") => {
    await writeFile(join(dir, "results", `${id}.json`), JSON.stringify({ id, ...fields }));
    if (out !== "") await writeFile(join(dir, "results", `${id}.out`), out);
  };
  await write("aaaaaaaaaaaaaaaa", { job: "run-tests", state: "done", exit: 0, timedOut: false, seconds: 300, startedAt: "2026-11-29T09:00:00Z", endedAt: "2026-11-29T09:05:00Z", limitSeconds: 2400 }, "== api\nℹ tests 1\n");
  await write("bbbbbbbbbbbbbbbb", { job: "run-tests", state: "done", exit: 1, timedOut: false, seconds: 300, startedAt: "2026-11-30T09:00:00Z", endedAt: "2026-11-30T09:05:00Z", limitSeconds: 2400 }, "== api\nℹ tests 2\n");
  await write("cccccccccccccccc", { job: "run-tests", state: "running", startedAt: "2026-11-30T10:00:00Z", limitSeconds: 2400 });
  await write("dddddddddddddddd", { job: "rebuild-api", state: "done", exit: 0, timedOut: false, seconds: 30, startedAt: "2026-11-30T11:00:00Z", endedAt: "2026-11-30T11:00:30Z", limitSeconds: 900 });
  await writeFile(join(dir, "results", "not-a-result.json"), JSON.stringify({ job: "run-tests", state: "done", endedAt: "2026-12-30T09:05:00Z" }));
  await writeFile(join(dir, "results", "eeeeeeeeeeeeeeee.json"), "not json");
  const latest = await chores.latest("run-tests");
  assert.deepEqual([latest?.id, latest?.exit, latest?.output], ["bbbbbbbbbbbbbbbb", 1, ["== api", "ℹ tests 2"]]);
  assert.equal((await chores.latest("rebuild-api"))?.id, "dddddddddddddddd");
  assert.equal(await chores.latest("pull-images"), null);
});

test("a result names the update watch's own jobs, which POST /chores/<job> still never takes", () => {
  const id = "0123456789abcdef";
  for (const job of ["image-digests", "update-jellyfin"]) {
    assert.equal(readResult(id, JSON.stringify({ id, job, state: "done", exit: 0 }))?.job, job);
    assert.equal(choreJobFor(true, true)(job), false);
  }
  assert.equal(readResult(id, JSON.stringify({ id, job: "update-beszel", state: "done", exit: 0 }))?.job, null);
});

test("reading a chore that's waited past two minutes drops it there and then, so a request the runner never took can't run hours later", async () => {
  const dir = await folder();
  const chores = createChores({ dir, makeId: () => "0123456789abcdef" });
  const asked = await chores.request("run-tests", new Date());
  assert.equal("id" in asked, true);
  assert.equal((await chores.result("0123456789abcdef"))?.state, "waiting");
  const soon = new Date(Date.now() + pickUpMs - 5_000);
  assert.equal((await chores.result("0123456789abcdef", soon))?.state, "waiting", "still inside its two minutes");
  assert.deepEqual(await readdir(join(dir, "requests")), ["0123456789abcdef.job"]);
  const late = new Date(Date.now() + pickUpMs + 1_000);
  const dropped = await chores.result("0123456789abcdef", late);
  assert.deepEqual([dropped?.state, dropped?.why], ["dropped", "the runner didn't pick it up within 2 minutes: is home-hub-runner@<user>.path enabled?"]);
  assert.deepEqual(await readdir(join(dir, "requests")), [], "the request file is gone, so the runner can never pick it up");
  assert.equal((await chores.result("0123456789abcdef"))?.state, "dropped", "and it stays dropped for whoever asks next");
  assert.equal("id" in (await chores.request("run-tests", new Date())), true, "the queue is free again");
});

test("a request is only called dropped when it really was removed, and a result is never read or removed for something that isn't an id", async () => {
  const dir = await folder();
  const chores = createChores({ dir, makeId: () => "0123456789abcdef" });
  await mkdir(join(dir, "requests", "fedcba9876543210.job"));
  const old = (Date.now() - pickUpMs - 60_000) / 1000;
  await utimes(join(dir, "requests", "fedcba9876543210.job"), old, old);
  assert.equal(await chores.result("fedcba9876543210"), null, "one that couldn't be removed (here, because the runner has just taken it) isn't reported as dropped");
  assert.equal(await chores.result("fedcba9876543210"), null, "and isn't remembered as dropped either");
  await mkdir(join(dir, "other"));
  await writeFile(join(dir, "other", "keep.job"), "run-tests\n");
  await utimes(join(dir, "other", "keep.job"), old, old);
  assert.equal(await chores.result("../other/keep"), null);
  assert.deepEqual(await readdir(join(dir, "other")), ["keep.job"], "a made-up id can't reach a file outside the requests folder");
});

test("a chore the runner has just taken, before it writes that it's running, still counts as waiting, and only one still gone after its two minutes is unknown", async () => {
  const dir = await folder();
  const chores = createChores({ dir, makeId: () => "0123456789abcdef" });
  const asked = new Date();
  await chores.request("run-tests", asked);
  await rename(join(dir, "requests", "0123456789abcdef.job"), join(dir, "results", ".request-0123456789abcdef"));
  assert.equal((await chores.result("0123456789abcdef", new Date(asked.getTime() + 2_000)))?.state, "waiting");
  await writeFile(join(dir, "results", "0123456789abcdef.json"), JSON.stringify({ id: "0123456789abcdef", job: "run-tests", state: "running", startedAt: "2026-11-27T11:50:00Z", limitSeconds: 2400 }));
  assert.equal((await chores.result("0123456789abcdef", new Date(asked.getTime() + 4_000)))?.state, "running");
  await rename(join(dir, "results", "0123456789abcdef.json"), join(dir, "lost.json"));
  assert.equal(await chores.result("0123456789abcdef", new Date(asked.getTime() + pickUpMs + 60_000)), null);
  assert.equal(await chores.result("fedcba9876543210", asked), null, "one nobody asked for is still unknown at once");
});

test("while paused every request is refused before anything is written, and once it's lifted they go again", async () => {
  const dir = await folder();
  const { kept, logs } = setUp(dir);
  let shut = true;
  pauseChoresWith(() => shut);
  try {
    for (const job of ["run-tests", "rebuild-api", "pull-images"]) assert.deepEqual(await kept.request(job, new Date()), { refused: choresLockedWhy, status: 409 }, job);
    assert.deepEqual(await readdir(join(dir, "requests")), []);
    assert.deepEqual(logs.map((line) => line.message), ["chore refused: the hub is locked down", "chore refused: the hub is locked down", "chore refused: the hub is locked down"]);
    shut = false;
    assert.deepEqual(Object.keys(await kept.request("run-tests", new Date())), ["id", "job", "requestedAt"]);
    assert.deepEqual(await readdir(join(dir, "requests")), ["0123456789abcdef.job"]);
  } finally {
    pauseChoresWith(undefined);
  }
});

test("the latest run of twenty jobs asked for together reads the results once, and an ask after that reads them again", async () => {
  const dir = await folder();
  const at = (minute: number) => new Date(now.getTime() - minute * 60_000).toISOString().replace(".000Z", "Z");
  const save = (id: string, job: string, minute: number) => writeFile(join(dir, "results", `${id}.json`), JSON.stringify({ id, state: "done", job, exit: 0, timedOut: false, seconds: 1, startedAt: at(minute + 1), endedAt: at(minute), limitSeconds: 60, why: null }));
  await save("0000000000000001", "run-tests", 30);
  await save("0000000000000002", "rebuild-api", 20);
  const { kept } = setUp(dir);
  const real = fs.promises.readFile;
  let reads = 0;
  fs.promises.readFile = ((...given: unknown[]) => {
    if (String(given[0]).endsWith(".json")) reads += 1;
    return (real as (...args: unknown[]) => unknown)(...given);
  }) as typeof real;
  syncBuiltinESMExports();
  try {
    const together = await Promise.all(Array.from({ length: 20 }, (_, index) => kept.latest(index === 0 ? "run-tests" : index === 1 ? "rebuild-api" : "pull-images")));
    assert.deepEqual(together.slice(0, 3).map((one) => one?.id ?? null), ["0000000000000001", "0000000000000002", null]);
    assert.equal(reads, 2);
    const going = kept.latest("run-tests");
    await new Promise((done) => setImmediate(done));
    await save("0000000000000003", "run-tests", 1);
    assert.equal((await kept.latest("run-tests"))?.id, "0000000000000003", "a run that finished after another ask began is still seen");
    await going;
  } finally {
    fs.promises.readFile = real;
    syncBuiltinESMExports();
  }
});

const measurer = (dir: string, id = "00000000000000bb") => createChores({ dir, jobs: isUseJob, makeId: () => id });

test("a measurement waiting for the runner makes way for a chore, and one behind a chore is refused", async () => {
  const dir = await folder();
  const { kept } = setUp(dir);
  const uses = measurer(dir);
  await uses.request("memory-use", new Date());
  assert.ok("id" in (await kept.request("rebuild-api", new Date())));
  assert.deepEqual(await readdir(join(dir, "requests")), ["0123456789abcdef.job"]);
  const gone = await uses.result("00000000000000bb");
  assert.deepEqual([gone?.state, gone?.why], ["dropped", steppedAside]);
  for (const job of ["memory-use", "disk-use"]) assert.equal("refused" in (await uses.request(job, new Date())), true, job);
  assert.deepEqual(await readdir(join(dir, "requests")), ["0123456789abcdef.job"]);
});

test("a chore asked for in the moment the runner has taken a measurement and not said so yet waits for it too", async () => {
  const dir = await folder();
  const { kept } = setUp(dir);
  const uses = measurer(dir);
  await uses.request("disk-use", now);
  await unlink(join(dir, "requests", "00000000000000bb.job"));
  assert.ok("id" in (await kept.request("rebuild-api", now)));
  const end = now.getTime() + 120_000;
  assert.equal((await stat(join(dir, "requests", "0123456789abcdef.job"))).mtimeMs, end);
  assert.equal((await kept.result("0123456789abcdef", new Date(end + pickUpMs - 1000)))?.state, "waiting");
});

test("a chore asked for while a measurement runs waits for it, and isn't called late until it has had its two minutes after", async () => {
  const dir = await folder();
  const { kept } = setUp(dir);
  const uses = measurer(dir);
  const running = (job: string) => writeFile(join(dir, "results", "00000000000000cc.json"), JSON.stringify({ id: "00000000000000cc", job, state: "running", startedAt: "2026-11-27T11:59:50Z", limitSeconds: 180 }));
  await running("run-tests");
  assert.equal("refused" in (await kept.request("rebuild-api", now)), true, "one of the owner's is still one at a time");
  await running("disk-use");
  assert.equal("refused" in (await uses.request("memory-use", now)), true, "a measurement never waits behind anything");
  assert.ok("id" in (await kept.request("rebuild-api", now)));
  const end = Date.parse("2026-11-27T12:02:50Z");
  assert.equal((await stat(join(dir, "requests", "0123456789abcdef.job"))).mtimeMs, end);
  assert.equal((await kept.result("0123456789abcdef", new Date(end + pickUpMs - 1000)))?.state, "waiting");
  assert.equal((await kept.result("0123456789abcdef", new Date(end + pickUpMs + 1000)))?.state, "dropped");
});

test("the two measurements are read back by name, and never asked for as a chore", async () => {
  for (const job of ["memory-use", "disk-use"]) {
    assert.equal(readResult("0123456789abcdef", JSON.stringify({ id: "0123456789abcdef", job, state: "done", exit: 0 }))?.job, job);
    assert.equal(choreJobFor(true, true)(job), false);
  }
});
