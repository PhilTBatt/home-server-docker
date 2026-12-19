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
import { nullFacts, type Build } from "./model.js";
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
