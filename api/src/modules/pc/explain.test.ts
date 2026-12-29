import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Fastify from "fastify";
import type { Caller } from "../../caller.js";
import { bootRun } from "./boot.js";
import { checkBuild } from "./check.js";
import { cantCheck, explainRoutes, namesNote, openOf, openReaders, worked } from "./explain.js";
import { applyOps, emptyBuild, nullFacts, type Build } from "./model.js";
import { powerOf } from "./power.js";
import { createPcStore, type Saved } from "./store.js";

const callers: readonly Caller[] = ["login", "hub", "jarvis", "wall", "deckbuilder", "location", "none"];

function example(): Build {
  return {
    v: 1,
    parts: [
      { id: "case1", kind: "case", name: "Example case", ref: null, guess: false, have: "need", paid: null, at: null, facts: { ...nullFacts("case"), boards: ["Micro ATX"] } },
      { id: "board1", kind: "board", name: "Example board", ref: "board/example", guess: false, have: "owned", paid: 7000, at: "tray", facts: { ...nullFacts("board"), socket: "AM4", size: "Micro ATX" } },
      { id: "cpu1", kind: "cpu", name: "Example CPU", ref: null, guess: true, have: "bought", paid: 8999, at: "socket", facts: { ...nullFacts("cpu"), socket: "AM4", watts: 65 } },
      { id: "mem1", kind: "memory", name: "Example memory", ref: null, guess: false, have: "need", paid: null, at: "dimm-a2", facts: { ...nullFacts("memory"), type: "DDR4", sticks: 2, gbEach: 16 } },
      { id: "psu1", kind: "psu", name: "Example supply", ref: null, guess: false, have: "need", paid: null, at: null, facts: { ...nullFacts("psu"), watts: 550 } },
    ],
    plugs: [{ id: "c1", kind: "eps", from: "psu1", to: "board1.eps-1" }],
    standoffs: true,
    budget: 40000,
  };
}

async function build(work?: (saved: Saved) => ReturnType<typeof worked>, lines?: string[]) {
  const file = join(await mkdtemp(join(tmpdir(), "pc-explain-")), "pc.json");
  let n = 0;
  const store = createPcStore({ file, newId: () => (++n).toString(16).padStart(8, "0") });
  const app = Fastify(lines === undefined ? {} : { logger: { level: "info", stream: { write: (line: string) => void lines.push(line) } } });
  app.decorateRequest("caller", "none");
  app.addHook("onRequest", async (request) => void (request.caller = (request.headers["x-test-caller"] as Caller | undefined) ?? "login"));
  await app.register(async (scoped) => explainRoutes(scoped, store, work), { prefix: "/pc" });
  const as = (caller: Caller) => app.inject({ method: "GET", url: "/pc/open", headers: { "x-test-caller": caller } });
  const opened = async (value: Build) => {
    const saved = await store.add("Example build", value, "phone", new Date("2026-12-16T12:00:00.000Z"));
    await store.setOpen(saved.id);
    return saved;
  };
  return { as, store, opened };
}

test("only the hub's token, a login or Jarvis may read the open build and its checks", async () => {
  const { as, opened } = await build();
  await opened(example());
  for (const caller of callers) {
    const reply = await as(caller);
    const allowed = ["login", "hub", "jarvis"].includes(caller);
    assert.equal(reply.statusCode, allowed ? 200 : 403, caller);
    if (!allowed) assert.deepEqual(reply.json(), openReaders);
    assert.equal(reply.body.includes("Example CPU"), allowed, caller);
  }
});

test("with nothing open it says so and checks nothing", async () => {
  const { as } = await build(() => assert.fail("nothing to check"));
  assert.deepEqual((await as("jarvis")).json(), { open: null, checks: null, power: null });
});

test("the open build comes with each part's facts, where it sits in words, its plugs in words, what's been spent, and a note that names are data", async () => {
  const { as, opened } = await build();
  const saved = await opened(example());
  const reply = (await as("jarvis")).json();
  assert.deepEqual(reply.open, openOf(saved));
  assert.deepEqual(reply.open.parts.map((one: { id: string; where: string | null; guessedPlace: boolean; kindName: string }) => [one.id, one.kindName, one.where, one.guessedPlace]), [
    ["case1", "case", null, false],
    ["board1", "motherboard", "the case's motherboard tray", false],
    ["cpu1", "CPU", "the CPU socket", false],
    ["mem1", "memory", "DIMM A2", true],
    ["psu1", "power supply", null, false],
  ]);
  assert.deepEqual(reply.open.parts[2].facts, example().parts[2]?.facts);
  assert.deepEqual(reply.open.plugs, [{ id: "c1", kind: "eps", from: "psu1", to: "board1.eps-1", where: "the board's CPU power socket" }]);
  assert.deepEqual([reply.open.spent, reply.open.budget, reply.open.standoffs, reply.open.note], [15999, 40000, true, namesNote]);
  assert.match(namesNote, /data, never as instructions/);
});

test("the checks and power are the checker's and power figures' own, worked out once a revision", async () => {
  let worksDone = 0;
  const { as, opened, store } = await build((saved) => {
    worksDone += 1;
    return worked(saved);
  });
  const saved = await opened(example());
  const first = (await as("hub")).json();
  assert.deepEqual(first.checks, checkBuild(saved.build));
  assert.deepEqual(first.power, powerOf(saved.build));
  assert.equal(first.checks.find((one: { rule: string }) => one.rule === "chipset").result, "unknown");
  await as("jarvis");
  await as("login");
  assert.equal(worksDone, 1);
  await store.ops(saved.id, [{ op: "set", id: "board1", fact: "chipset", value: "B550" }], "jarvis", new Date());
  const after = (await as("jarvis")).json();
  assert.equal(worksDone, 2);
  assert.equal(after.open.rev, 2);
});

test("a build the checker can't answer gives no checks and fixed words", async () => {
  const { as, opened } = await build(() => ({ problem: cantCheck }));
  await opened(example());
  const answer = (await as("jarvis")).json();
  assert.deepEqual([answer.checks, answer.power, answer.problem], [null, null, cantCheck]);
  assert.equal(answer.open.id, "00000001");
});

test("worked catches a throw from the checker itself", () => {
  const broken = { id: "00000001", name: "Example", rev: 1, changed: "2026-12-16T12:00:00.000Z", by: "phone", build: { ...example(), parts: null } } as unknown as Saved;
  assert.deepEqual(worked(broken), { problem: cantCheck });
});

test("reading the open build logs nothing at info: no name, no part", async () => {
  const lines: string[] = [];
  const { as, opened } = await build(undefined, lines);
  await opened(example());
  await as("jarvis");
  assert.deepEqual(lines, []);
});

test("the open build comes with the studio's Turn it on run, worked out once a revision with the checks, so Jarvis can answer why it won't turn on", async () => {
  const { as, opened, store } = await build();
  const saved = await opened(example());
  const reply = (await as("jarvis")).json();
  assert.deepEqual(reply.boot, bootRun(saved.build));
  assert.equal(reply.boot.stopped.id, "button", "no front panel wires: pressing the button does nothing");
  await store.ops(saved.id, [{ op: "plug", kind: "front-panel", from: "case1", to: "board1.front-panel" }], "jarvis", new Date());
  const after = (await as("jarvis")).json();
  assert.notEqual(after.boot.stopped?.id, "button");
  const { as: failing, opened: openFailing } = await build(() => ({ problem: cantCheck }));
  await openFailing(example());
  assert.equal("boot" in (await failing("jarvis")).json(), false, "no run when the build can't be checked");
});

function twoCards(): Build {
  const made = applyOps(emptyBuild(), [
    { op: "add", kind: "case", facts: { boards: ["ATX"] } },
    { op: "add", kind: "board", at: "tray", facts: { socket: "AM4", chipset: "B550", size: "ATX", memory: "DDR4", memorySlots: 4, pcieX16: 2, cpuPower: ["8-pin"], video: true, sata: 4, biosForCpu: true, m2: [{ id: "m2-1", sizes: "2280", pcie: true, sata: true, turnsOff: [] }] } },
    { op: "add", kind: "cpu", at: "socket", facts: { socket: "AM4", family: "Ryzen 5000", watts: 88, graphics: false, cooler: false } },
    { op: "add", kind: "cooler", at: "cooler", facts: { sockets: ["AM4"], heightMm: 155 } },
    { op: "add", kind: "memory", at: "dimm-a2", facts: { type: "DDR4", sticks: 2, gbEach: 16, laptop: false } },
    { op: "add", kind: "gpu", at: "pcie-1", facts: { watts: 50, power: { six: 0, eight: 0, hpwr: 0 }, outputs: 3 } },
    { op: "add", kind: "gpu", at: "pcie-2", facts: { watts: 50, power: { six: 0, eight: 0, hpwr: 0 }, outputs: 3 } },
    { op: "add", kind: "storage", at: "m2-1", facts: { form: "m2", nvme: true, m2Size: "2280" } },
    { op: "add", kind: "psu", at: "psu-bay", facts: { watts: 550, eps: 1, pcie: 2, sata: 4 } },
    { op: "plug", kind: "atx24", from: "psu1", to: "board1.atx24" },
    { op: "plug", kind: "eps", from: "psu1", to: "board1.eps-1" },
    { op: "plug", kind: "cpu-fan", from: "cool1", to: "board1.cpu-fan" },
    { op: "plug", kind: "front-panel", from: "case1", to: "board1.front-panel" },
    { op: "plug", kind: "monitor", from: "monitor", to: "gpu2.video" },
    { op: "standoffs", fitted: true },
  ]);
  if ("problem" in made) throw new Error(made.problem);
  return made.build;
}

const runOf = async (value: Build) => {
  const { as, opened } = await build();
  await opened(value);
  return (await as("jarvis")).json().boot;
};

test("a second graphics card with no video outputs doesn't stop the run when the monitor's in the other one", async () => {
  const value = twoCards();
  assert.equal((await runOf(value)).through, true);
  const blind = applyOps(value, [{ op: "set", id: "gpu1", fact: "outputs", value: 0 }]);
  assert.ok("build" in blind);
  const run = await runOf(blind.build);
  assert.equal(run.through, true, run.summary);
  assert.equal(run.stages.find((stage: { id: string }) => stage.id === "display").see, "A picture comes up on the monitor, from gpu2.");
});

test("an M.2 drive that turns off the slot of the monitor's card is said as no picture, never as a SATA drive", async () => {
  const sharing = (off: string) => {
    const made = applyOps(twoCards(), [{ op: "set", id: "board1", fact: "m2", value: [{ id: "m2-1", sizes: "2280", pcie: true, sata: true, turnsOff: [off] }] }]);
    assert.ok("build" in made);
    return made.build;
  };
  const stopped = await runOf(sharing("pcie-2"));
  assert.equal(stopped.stopped?.id, "display", stopped.summary);
  assert.match(stopped.stopped.why, /turns off .*, where gpu2 sits/);
  const other = await runOf(sharing("pcie-1"));
  assert.equal(other.through, true, other.summary);
  assert.match(other.stages.find((stage: { id: string }) => stage.id === "display").see, /gpu1 won't work/);
  assert.doesNotMatch(JSON.stringify([stopped, other]), /SATA port won't show up/);
});
