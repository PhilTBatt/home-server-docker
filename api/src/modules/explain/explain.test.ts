import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, readFile, stat, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import Fastify from "fastify";
import type { Features } from "../../config.js";
import type { ChoreResult } from "../chores/chores.js";
import type { DoctorReport } from "../system/doctor.js";
import type { HealthPage } from "../wall/health.js";
import { createExplainer, explainFacts, explanationOf, explanationText, factName, mostExplanation, mostFacts, whyFor, type Explainer } from "./explain.js";
import { explainOff, explainRoutes } from "./routes.js";

const someOn: Features = { alerts: true, heartbeat: false, dailySummary: false, memoryInbox: false, memoryUpload: false, deals: false, findPhone: false, trains: true, trainAlerts: false, expiryAlerts: false, watchers: false, catchUp: false, modes: false, reminders: false, chores: true, sessions: false, spotify: false, talk: false, wall: false, projector: false, events: false, morning: false, switches: false };
const now = new Date("2026-11-29T12:00:00.000Z");
const id = "0123456789abcdef";

const report: DoctorReport = {
  state: "problem",
  summary: "1 problem",
  checkedAt: now.toISOString(),
  checks: [
    { name: "Disk", state: "problem", detail: "Only 3% free on /data, where secret-ish words could be", next: "Delete old downloads" },
    { name: "Brain inbox", state: "ok", detail: "2 notes waiting", next: null },
    { name: "qBittorrent", state: "off", detail: "Switched off", next: null },
  ],
};

const page = {
  kind: "health",
  state: "problem",
  headline: "1 problem",
  unchecked: 0,
  groups: [{ id: "front", title: "Front door", note: "", tiles: [{ id: "caddy", state: "ok", line: "Up 3 days", note: "" }, { id: "rail data", state: "warn", line: "a line", note: "" }, { id: "Tiles named with words; rm -rf and more words than forty letters", state: "ok", line: "", note: "" }] }],
  cards: [{ id: "kuma", title: "Uptime Kuma", state: "unchecked", value: "Not read by the hub", note: "" }],
  others: [{ name: "someone's own container", state: "problem" }],
  memory: null,
  disk: null,
  memoryState: "warn",
  diskState: "problem",
  upSeconds: null,
  beat: false,
  beszel: "failed",
  beszelWhy: "a reason with words",
  cpu: null,
  heat: null,
  cpuState: "ok",
  heatState: "unchecked",
} satisfies HealthPage;

test("a fact's name is lower case letters, digits and dashes, at most 40", () => {
  assert.equal(factName("Brain inbox"), "brain-inbox");
  assert.equal(factName("rail data"), "rail-data");
  assert.equal(factName("Healthchecks.io"), "healthchecks-io");
  assert.equal(factName("  --  "), null);
  assert.equal(factName("x".repeat(41)), null);
});

test("the facts are states only: the checks, the health page's tiles and cards, and the main switches that are on, with nothing said of what's built in", () => {
  const lines = explainFacts(report, page, someOn);
  assert.deepEqual(lines, [
    "check disk problem",
    "check brain-inbox ok",
    "check qbittorrent off",
    "card health-page problem",
    "tile caddy ok",
    "tile rail-data warn",
    "card kuma unchecked",
    "card memory warn",
    "card disk problem",
    "card cpu ok",
    "card heat unchecked",
    "card beszel problem",
    "switch chores on",
  ]);
  const all = lines.join("\n");
  for (const words of ["secret", "Delete", "notes waiting", "Up 3 days", "someone", "reason", "rm -rf"]) assert.ok(!all.includes(words), words);
  for (const line of lines) assert.match(line, /^(check|tile|card|switch) [a-z0-9-]{1,40} (ok|warn|problem|off|on|unchecked|unknown)$/, "the runner's own pattern takes every line");
});

test("with no server check, the facts say so, and there are never more than the most", () => {
  assert.deepEqual(explainFacts(null, null, { ...someOn, alerts: false, trains: false, chores: false }), ["check server-check unknown"]);
  const many = { ...report, checks: Array.from({ length: 300 }, (_, n) => ({ name: `check ${n}`, state: "ok" as const, detail: "", next: null })) };
  assert.equal(explainFacts(many, null, someOn).length, mostFacts);
});

const result = (fields: Partial<ChoreResult>): ChoreResult => ({ id, state: "done", job: "explain", exit: 0, timedOut: false, seconds: 40, startedAt: "2026-11-29T12:00:01Z", endedAt: "2026-11-29T12:00:41Z", limitSeconds: 300, why: null, output: [], ...fields });

test("a finished run's output is the explanation, and a failed one says why in fixed words", () => {
  assert.deepEqual(explanationOf(result({ output: ["Caddy keeps restarting."] })), { id, state: "done", explanation: "Caddy keeps restarting.", why: null, startedAt: "2026-11-29T12:00:01Z", endedAt: "2026-11-29T12:00:41Z", seconds: 40 });
  assert.equal(explanationOf(result({ exit: 68, output: ["claude -p ended with exit 1", "some words"] })).why, whyFor(68, false));
  assert.equal(explanationOf(result({ exit: 68, output: ["some words"] })).explanation, null, "a failed run's output is never shown as the explanation");
  assert.equal(explanationOf(result({ output: [" "] })).state, "failed");
  assert.equal(explanationOf(result({ exit: 124, timedOut: true })).why, "it took longer than its 5 minutes");
  assert.match(explanationOf(result({ exit: 127 })).why ?? "", /home-hub-explain isn't installed/);
  assert.equal(explanationOf(result({ state: "running", exit: null, endedAt: null })).state, "running");
  assert.deepEqual(explanationOf(result({ state: "dropped", why: "the runner didn't pick it up" })).why, "the runner didn't pick it up");
  for (const exit of [65, 66, 67, 69, 3]) assert.ok(whyFor(exit, false).length > 10, String(exit));
});

test("the explanation is one line, without double quotes or broken characters, cut at a word", () => {
  assert.equal(explanationText(["Caddy is \"down\".", "  Check it\ufffd."]), "Caddy is down. Check it.");
  assert.equal(explanationText(["", " "]), null);
  const long = explanationText([Array.from({ length: 400 }, () => "word").join(" ")]) ?? "";
  assert.ok(long.length <= mostExplanation && long.endsWith("word…"));
});

async function folder() {
  const dir = await mkdtemp(join(tmpdir(), "explain-b76-"));
  await mkdir(join(dir, "requests"));
  await mkdir(join(dir, "results"));
  return dir;
}

test("asking writes the facts first, mode 600, then the request beside them, with the same id", async () => {
  const dir = await folder();
  const logs: unknown[] = [];
  const explainer = createExplainer({ dir, facts: async () => ["check disk ok", "switch chores on"], makeId: () => id, log: { info: (fields, message) => logs.push([fields, message]) } });
  assert.deepEqual(await explainer.ask(now), { id, askedAt: now.toISOString(), facts: 2 });
  assert.deepEqual((await readdir(join(dir, "requests"))).sort(), [`${id}.facts`, `${id}.job`]);
  assert.equal(await readFile(join(dir, "requests", `${id}.facts`), "utf8"), "check disk ok\nswitch chores on\n");
  assert.equal(await readFile(join(dir, "requests", `${id}.job`), "utf8"), "explain\n");
  assert.equal((await stat(join(dir, "requests", `${id}.facts`))).mode & 0o777, 0o600);
  assert.deepEqual(logs.at(-1), [{ id, facts: 2 }, "asked for an explanation"], "the log holds the id and a count");
  assert.equal((await explainer.read(id))?.state, "waiting");
});

test("one at a time: while a chore waits, asking is refused and its facts are taken away", async () => {
  const dir = await folder();
  const ids = [id, "fedcba9876543210"];
  const explainer = createExplainer({ dir, facts: async () => ["check disk ok"], makeId: () => ids.shift() ?? "ffffffffffffffff" });
  await explainer.ask(now);
  const again = await explainer.ask(now);
  assert.deepEqual(again, { refused: "A chore is already waiting for the runner to pick it up", status: 409 });
  assert.deepEqual((await readdir(join(dir, "requests"))).sort(), [`${id}.facts`, `${id}.job`]);
});

test("two asks at the same moment: one is filed under its own id with its facts, and the other is refused", async () => {
  for (let round = 0; round < 20; round++) {
    const dir = await folder();
    const ids = [id, "fedcba9876543210"];
    const explainer = createExplainer({ dir, facts: async () => ["check disk ok"], makeId: () => ids.shift() ?? "ffffffffffffffff" });
    const asked = await Promise.all([explainer.ask(now), explainer.ask(now)]);
    const [taken] = asked.flatMap((one) => ("refused" in one ? [] : [one.id]));
    assert.deepEqual(asked.filter((one) => "refused" in one), [{ refused: "A chore is already waiting for the runner to pick it up", status: 409 }]);
    assert.deepEqual((await readdir(join(dir, "requests"))).sort(), [`${taken}.facts`, `${taken}.job`]);
    assert.equal((await explainer.read(taken))?.state, "waiting");
  }
});

test("facts left from a request the runner never ran are removed after 2 minutes", async () => {
  const dir = await folder();
  const old = join(dir, "requests", "aaaaaaaaaaaaaaaa.facts");
  await writeFile(old, "check disk ok\n");
  const stale = new Date(now.getTime() - 3 * 60_000);
  await utimes(old, stale, stale);
  const fresh = join(dir, "requests", "bbbbbbbbbbbbbbbb.facts");
  await writeFile(fresh, "check disk ok\n");
  await utimes(fresh, now, now);
  const explainer = createExplainer({ dir, facts: async () => [], makeId: () => id });
  await explainer.ask(now);
  assert.deepEqual((await readdir(join(dir, "requests"))).sort(), [`${id}.facts`, `${id}.job`, "bbbbbbbbbbbbbbbb.facts"]);
});

test("a fact source that fails still asks, saying the check couldn't be run", async () => {
  const dir = await folder();
  const explainer = createExplainer({ dir, facts: async () => Promise.reject(new Error("no")), makeId: () => id });
  await explainer.ask(now);
  assert.equal(await readFile(join(dir, "requests", `${id}.facts`), "utf8"), "check server-check unknown\n");
});

test("with no requests folder, asking fails with a 500 and nothing is left", async () => {
  const dir = await mkdtemp(join(tmpdir(), "explain-b76-"));
  const explainer = createExplainer({ dir, facts: async () => [], makeId: () => id });
  assert.deepEqual(await explainer.ask(now), { refused: "Couldn't write the facts: is chores/requests there and mounted?", status: 500 });
});

test("the runner's result is read back, and the latest is the newest finished explain, never another chore", async () => {
  const dir = await folder();
  const explainer = createExplainer({ dir, facts: async () => [], makeId: () => id });
  const write = async (name: string, job: string, endedAt: string, output: string) => {
    await writeFile(join(dir, "results", `${name}.json`), JSON.stringify({ id: name, job, state: "done", exit: 0, timedOut: false, seconds: 30, startedAt: "2026-11-29T11:00:00Z", endedAt, limitSeconds: 300 }));
    await writeFile(join(dir, "results", `${name}.out`), output);
  };
  await write("1111111111111111", "explain", "2026-11-29T11:01:00Z", "The older one.\n");
  await write("2222222222222222", "explain", "2026-11-29T11:05:00Z", "The newer one.\n");
  await write("3333333333333333", "run-tests", "2026-11-29T11:09:00Z", "== api\n");
  assert.equal((await explainer.latest())?.explanation, "The newer one.");
  assert.equal((await explainer.read("1111111111111111"))?.explanation, "The older one.");
  assert.equal(await explainer.read("3333333333333333"), null, "another chore's id isn't an explanation");
  assert.equal(await explainer.read("4444444444444444"), null);
  assert.equal(await explainer.read("../../etc/passwd"), null);
  assert.equal(await createExplainer({ dir: await folder(), facts: async () => [] }).latest(), null);
});

function fake(): Explainer & { asked: number } {
  const done = { id, state: "done" as const, explanation: "All fine.", why: null, startedAt: null, endedAt: null, seconds: 3 };
  return {
    asked: 0,
    async ask(at) {
      this.asked++;
      return { id, askedAt: at.toISOString(), facts: 4 };
    },
    async read(asked) {
      return asked === id ? done : null;
    },
    async latest() {
      return done;
    },
  };
}

test("the routes: off is a 404 saying how to turn it on, on asks, reads one and the latest", async () => {
  const off = Fastify();
  await off.register(explainRoutes, { prefix: "/explain" });
  for (const [method, url] of [["POST", "/explain"], ["GET", "/explain/latest"], ["GET", `/explain/${id}`]] as const) {
    const reply = await off.inject({ method, url });
    assert.deepEqual([reply.statusCode, reply.json()], [404, explainOff], url);
  }
  const explainer = fake();
  const app = Fastify();
  await app.register(explainRoutes, { prefix: "/explain", explainer, now: () => now });
  assert.deepEqual((await app.inject({ method: "POST", url: "/explain" })).json(), { id, askedAt: now.toISOString(), facts: 4 });
  assert.equal(explainer.asked, 1);
  assert.equal((await app.inject({ method: "GET", url: `/explain/${id}` })).json().explanation, "All fine.");
  assert.equal((await app.inject({ method: "GET", url: "/explain/fedcba9876543210" })).statusCode, 404);
  assert.equal((await app.inject({ method: "GET", url: "/explain/nope" })).statusCode, 400);
  const latest = await app.inject({ method: "GET", url: "/explain/latest" });
  assert.equal(latest.json().latest.explanation, "All fine.");
  assert.equal(latest.headers["cache-control"], "no-store");
});

test("the API's shape for an explanation: keys and types pinned", async () => {
  const dir = await folder();
  await writeFile(join(dir, "results", `${id}.json`), JSON.stringify({ id, job: "explain", state: "done", exit: 0, timedOut: false, seconds: 30, startedAt: "2026-11-29T11:00:00Z", endedAt: "2026-11-29T11:00:30Z", limitSeconds: 300 }));
  await writeFile(join(dir, "results", `${id}.out`), "Disk is nearly full.\n");
  const app = Fastify();
  await app.register(explainRoutes, { prefix: "/explain", explainer: createExplainer({ dir, facts: async () => [] }) });
  const shape = (await app.inject({ method: "GET", url: "/explain/latest" })).json().latest;
  assert.deepEqual(Object.keys(shape), ["id", "state", "explanation", "why", "startedAt", "endedAt", "seconds"]);
  assert.deepEqual(shape, { id, state: "done", explanation: "Disk is nearly full.", why: null, startedAt: "2026-11-29T11:00:00Z", endedAt: "2026-11-29T11:00:30Z", seconds: 30 });
});

test("the explain files write invisible characters as escapes, never raw", async () => {
  for (const name of ["explain.ts", "explain.test.ts", "routes.ts"]) {
    const text = await readFile(new URL(`../../../src/modules/explain/${name}`, import.meta.url), "utf8");
    assert.equal(/[\u007f-\u009f\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff\ufffd]/.test(text), false, name);
  }
});
