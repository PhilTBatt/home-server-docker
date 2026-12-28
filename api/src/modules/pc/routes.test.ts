import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Fastify from "fastify";
import type { Caller } from "../../caller.js";
import { emptyBuild, nullFacts, type Build, type Op } from "./model.js";
import { addShape, buildBodyLimit, buildNotSaved, lessonsShape, mostOps, nameShape, namesAnOp, namesFromPhone, noSuchBuild, openShape, opsBodyLimit, opsCallers, opsShape, pcFileBad, pcFull, pcOwn, pcRoutes, phoneWrites, saveShape, staleBuild } from "./routes.js";
import { createPcStore, mostBuilds, type PcStore } from "./store.js";

const start = Date.parse("2026-12-16T12:00:00.000Z");
const secretName = "Example secret name";
const callers: readonly Caller[] = ["login", "hub", "jarvis", "wall", "deckbuilder", "location", "none"];

function ids(): () => string {
  let n = 0;
  return () => (++n).toString(16).padStart(8, "0");
}

function example(partName = "Example CPU"): Build {
  return {
    v: 1,
    parts: [
      { id: "case1", kind: "case", name: "Example case", ref: null, guess: false, have: "need", paid: null, at: null, facts: { ...nullFacts("case"), boards: ["Micro ATX"] } },
      { id: "board1", kind: "board", name: "Example board", ref: "board/example-board", guess: false, have: "need", paid: null, at: "tray", facts: { ...nullFacts("board"), socket: "AM4", size: "Micro ATX" } },
      { id: "cpu1", kind: "cpu", name: partName, ref: null, guess: true, have: "bought", paid: 8999, at: "socket", facts: { ...nullFacts("cpu"), socket: "AM4", watts: 65 } },
    ],
    plugs: [],
    standoffs: false,
    budget: 40000,
  };
}

async function build(options: { store?: PcStore; lines?: string[]; file?: string; save?: (file: string, text: string) => Promise<void> } = {}) {
  const file = options.file ?? join(await mkdtemp(join(tmpdir(), "pc-routes-")), "pc.json");
  const clock = { at: start };
  const now = () => new Date(clock.at);
  const store = options.store ?? createPcStore({ file, newId: ids(), save: options.save });
  const app = Fastify(options.lines === undefined ? {} : { logger: { level: "info", stream: { write: (line: string) => void options.lines?.push(line) } } });
  app.decorateRequest("caller", "none");
  app.addHook("onRequest", async (request) => void (request.caller = (request.headers["x-test-caller"] as Caller | undefined) ?? "login"));
  await app.register(pcRoutes, { prefix: "/pc", store, now });
  const as = (caller: Caller, method: "GET" | "POST" | "PUT" | "DELETE", url: string, payload?: unknown) => app.inject({ method, url, headers: { "x-test-caller": caller }, ...(payload === undefined ? {} : { payload: payload as object }) });
  return { app, as, clock, file, store };
}

test("the body limits are the ones the notes give", () => {
  assert.deepEqual([buildBodyLimit, opsBodyLimit, mostOps], [48 * 1024, 16 * 1024, 20]);
});

test("the phone's flow: add, list, read, open, save, copy, lessons and remove, each reply never stored by a browser", async () => {
  const { as, file } = await build();
  const empty = await as("login", "GET", "/pc");
  assert.deepEqual([empty.statusCode, empty.json(), empty.headers["cache-control"]], [200, { builds: [], open: null, lessons: [], most: mostBuilds }, "no-store"]);
  const added = await as("login", "POST", "/pc", { name: "  Example  coding PC ", build: example() });
  assert.deepEqual([added.statusCode, added.headers["cache-control"]], [201, "no-store"]);
  assert.deepEqual(added.json(), { build: { id: "00000001", name: "Example coding PC", rev: 1, changed: "2026-12-16T12:00:00.000Z", by: "phone", parts: 3, plugs: 0 }, rev: 1 });
  const one = await as("hub", "GET", "/pc/00000001");
  assert.deepEqual([one.statusCode, one.headers["cache-control"]], [200, "no-store"]);
  assert.deepEqual(one.json(), { id: "00000001", name: "Example coding PC", rev: 1, changed: "2026-12-16T12:00:00.000Z", by: "phone", build: example() });
  const opened = await as("login", "PUT", "/pc/open", { id: "00000001" });
  assert.deepEqual([opened.statusCode, opened.json(), opened.headers["cache-control"]], [200, { open: "00000001" }, "no-store"]);
  const saved = await as("login", "PUT", "/pc/00000001", { rev: 1, build: { ...example(), budget: 50000 } });
  assert.deepEqual([saved.statusCode, saved.json().rev, saved.json().build.rev, saved.json().build.by, saved.headers["cache-control"]], [200, 2, 2, "phone", "no-store"]);
  const renamed = await as("login", "PUT", "/pc/00000001", { rev: 2, name: "Example NAS × 2" });
  assert.deepEqual([renamed.statusCode, renamed.json().rev, renamed.json().build.name], [200, 3, "Example NAS × 2"]);
  assert.equal((await as("login", "GET", "/pc/00000001")).json().build.budget, 50000);
  const copy = await as("login", "POST", "/pc/00000001/copy");
  assert.deepEqual([copy.statusCode, copy.json().build.id, copy.json().build.name, copy.json().rev, copy.headers["cache-control"]], [201, "00000002", "Copy of Example NAS × 2", 1, "no-store"]);
  const lessons = await as("login", "PUT", "/pc/lessons", { done: ["what-a-pc-is", "first-boot"] });
  assert.deepEqual([lessons.statusCode, lessons.json(), lessons.headers["cache-control"]], [200, { lessons: ["what-a-pc-is", "first-boot"] }, "no-store"]);
  const list = (await as("login", "GET", "/pc")).json();
  assert.deepEqual([list.builds.map((each: { name: string }) => each.name), list.open, list.lessons], [["Copy of Example NAS × 2", "Example NAS × 2"], "00000001", ["what-a-pc-is", "first-boot"]]);
  const gone = await as("login", "DELETE", "/pc/00000001");
  assert.deepEqual([gone.statusCode, gone.json().open, gone.json().builds.length, gone.headers["cache-control"]], [200, null, 1, "no-store"]);
  assert.equal((await as("login", "PUT", "/pc/open", { id: null })).statusCode, 200);
  assert.deepEqual(Object.keys(JSON.parse(await readFile(file, "utf8"))), ["builds", "open", "lessons"]);
});

test("every route checks who's calling: saved builds are the login's and the hub token's, the open one can also be read and changed by Jarvis, never by the wall", async () => {
  const { as } = await build();
  await as("login", "POST", "/pc", { name: "Example", build: example() });
  await as("login", "POST", "/pc", { name: "Example spare", build: example() });
  const own: [("GET" | "POST" | "PUT" | "DELETE"), string, unknown][] = [
    ["GET", "/pc", undefined],
    ["GET", "/pc/00000001", undefined],
    ["POST", "/pc", { name: "Example more", build: example() }],
    ["PUT", "/pc/00000001", { rev: 1, name: "Example renamed" }],
    ["POST", "/pc/00000001/copy", undefined],
    ["DELETE", "/pc/00000002", undefined],
    ["PUT", "/pc/open", { id: "00000001" }],
    ["PUT", "/pc/lessons", { done: ["first-boot"] }],
  ];
  for (const [method, url, payload] of own) {
    for (const caller of callers.filter((one) => one !== "login" && (one !== "hub" || method !== "GET"))) {
      const reply = await as(caller, method, url, payload);
      const refusal = caller === "hub" ? phoneWrites : pcOwn;
      assert.deepEqual([reply.statusCode, reply.json(), reply.headers["cache-control"]], [403, refusal, "no-store"], `${caller} ${method} ${url}`);
    }
  }
  const untouched = (await as("login", "GET", "/pc")).json();
  assert.deepEqual([untouched.builds.map((one: { name: string; rev: number }) => [one.name, one.rev]), untouched.open, untouched.lessons], [[["Example", 1], ["Example spare", 1]], null, []]);
  for (const caller of ["login", "hub"] as const) {
    for (const [method, url, payload] of own.filter(([method]) => method === "GET")) assert.equal((await as(caller, method, url, payload)).statusCode, 200, `${caller} ${method} ${url}`);
  }
  for (const caller of ["wall", "deckbuilder", "location", "none"] as const) {
    const reply = await as(caller, "POST", "/pc/00000001/ops", { ops: [{ op: "budget", pence: 1 }] });
    assert.deepEqual([reply.statusCode, reply.json(), reply.headers["cache-control"]], [403, opsCallers, "no-store"], caller);
  }
  assert.equal((await as("login", "GET", "/pc/00000001")).json().rev, 1);
  const by: [Caller, string][] = [["jarvis", "jarvis"], ["hub", "claude"], ["login", "phone"]];
  for (const [caller, writer] of by) {
    const reply = await as(caller, "POST", "/pc/00000001/ops", { ops: [{ op: "set", id: "cpu1", fact: "watts", value: 88 }] });
    assert.deepEqual([reply.statusCode, reply.json().build.by], [200, writer], caller);
  }
  assert.equal((await as("login", "POST", "/pc/00000002/copy")).statusCode, 201);
  assert.equal((await as("hub", "DELETE", "/pc/00000002")).statusCode, 403);
  assert.equal((await as("login", "DELETE", "/pc/00000002")).statusCode, 200);
});

test("odd shapes, unknown ids and builds the model refuses are turned away with fixed words or the model's own sentence", async () => {
  const { as } = await build();
  await as("login", "POST", "/pc", { name: "Example", build: example() });
  for (const payload of [{}, [], { name: "Example" }, { build: example() }, { name: "Example", build: example(), by: "claude" }, { name: "Example", build: example(), id: "0000000f" }]) {
    const reply = await as("login", "POST", "/pc", payload);
    assert.deepEqual([reply.statusCode, reply.json(), reply.headers["cache-control"]], [400, addShape, "no-store"], JSON.stringify(payload).slice(0, 60));
  }
  for (const name of ["", " ", "x".repeat(41), "<b>Example</b>", "Example\nname", "Ω build", 7, null]) {
    assert.deepEqual((await as("login", "POST", "/pc", { name, build: example() })).json(), { error: nameShape }, String(name));
    assert.deepEqual((await as("login", "PUT", "/pc/00000001", { rev: 1, name })).json(), { error: nameShape }, String(name));
  }
  const refused: [unknown, string][] = [
    [{ ...example(), extra: 1 }, `A build can't have "extra" in it.`],
    [{ ...example(), v: 2 }, "Only version 1 builds can be read."],
    [{ ...example(), plugs: [{ id: "c1", kind: "atx24", from: "psu1", to: "board1.atx24" }] }, "Plug c1 comes from psu1, which isn't in this build."],
    [example("<script>"), "Part cpu1's name has to be 1 to 60 plain letters, digits, spaces or . , : + & ( ) ' / _ × - and start with a letter or digit."],
    ["build", "A build has to be an object."],
  ];
  for (const [value, error] of refused) {
    const added = await as("login", "POST", "/pc", { name: "Example", build: value });
    assert.deepEqual([added.statusCode, added.json()], [400, { error }]);
    const saved = await as("login", "PUT", "/pc/00000001", { rev: 1, build: value });
    assert.deepEqual([saved.statusCode, saved.json()], [400, { error }]);
  }
  for (const payload of [{}, [], { rev: 1 }, { name: "Example" }, { rev: "1", name: "Example" }, { rev: 0, name: "Example" }, { rev: 1.5, name: "Example" }, { rev: 1, name: "Example", by: "jarvis" }, { rev: 1, name: "Example", circuit: {} }]) {
    const reply = await as("login", "PUT", "/pc/00000001", payload);
    assert.deepEqual([reply.statusCode, reply.json(), reply.headers["cache-control"]], [400, saveShape, "no-store"], JSON.stringify(payload));
  }
  for (const payload of [{}, [], { id: 1 }, { id: "ZZ" }, { id: "00000001", more: 1 }, { open: "00000001" }]) {
    const reply = await as("login", "PUT", "/pc/open", payload);
    assert.deepEqual([reply.statusCode, reply.json()], [400, openShape], JSON.stringify(payload));
  }
  const missing = await as("login", "PUT", "/pc/open", { id: "0000ffff" });
  assert.deepEqual([missing.statusCode, missing.json()], [404, noSuchBuild]);
  for (const payload of [{}, [], { done: "first-boot" }, { done: ["First Boot"] }, { done: ["a", "a"] }, { done: ["x".repeat(33)] }, { done: Array.from({ length: 41 }, (_, i) => `l-${i}`) }, { done: [], more: 1 }]) {
    const reply = await as("login", "PUT", "/pc/lessons", payload);
    assert.deepEqual([reply.statusCode, reply.json()], [400, lessonsShape], JSON.stringify(payload).slice(0, 60));
  }
  const unknown: [("GET" | "POST" | "PUT" | "DELETE"), string, unknown][] = [
    ["GET", "/pc/0000ffff", undefined],
    ["GET", "/pc/NOTANID", undefined],
    ["GET", "/pc/..%2Fetc", undefined],
    ["PUT", "/pc/0000ffff", { rev: 1, name: "Example" }],
    ["PUT", "/pc/NOTANID", { rev: 1, name: "Example" }],
    ["POST", "/pc/0000ffff/copy", undefined],
    ["POST", "/pc/NOTANID/copy", undefined],
    ["DELETE", "/pc/0000ffff", undefined],
    ["DELETE", "/pc/NOTANID", undefined],
    ["POST", "/pc/0000ffff/ops", { ops: [{ op: "remove", id: "cpu1" }] }],
    ["POST", "/pc/NOTANID/ops", { ops: [{ op: "remove", id: "cpu1" }] }],
  ];
  for (const [method, url, payload] of unknown) {
    const reply = await as("login", method, url, payload);
    assert.deepEqual([reply.statusCode, reply.json(), reply.headers["cache-control"]], [404, noSuchBuild, "no-store"], `${method} ${url}`);
  }
  assert.equal((await as("login", "GET", "/pc/00000001")).json().rev, 1);
});

test("a save from an old rev gets a 409 with what's stored now; saving again from that rev works", async () => {
  const { as } = await build();
  await as("login", "POST", "/pc", { name: "Example", build: example() });
  assert.equal((await as("jarvis", "POST", "/pc/00000001/ops", { ops: [{ op: "budget", pence: 45000 }] })).json().rev, 2);
  const stale = await as("login", "PUT", "/pc/00000001", { rev: 1, build: emptyBuild() });
  assert.deepEqual([stale.statusCode, stale.headers["cache-control"]], [409, "no-store"]);
  assert.deepEqual(stale.json(), { error: staleBuild, current: { rev: 2, name: "Example", build: { ...example(), budget: 45000 }, by: "jarvis" } });
  assert.equal((await as("login", "PUT", "/pc/00000001", { rev: 3, name: "Example ahead" })).statusCode, 409);
  const again = await as("login", "PUT", "/pc/00000001", { rev: stale.json().current.rev, build: emptyBuild() });
  assert.deepEqual([again.statusCode, again.json().rev, again.json().build.parts], [200, 3, 0]);
});

test("changes by voice or by Claude are a short checked list, applied all or nothing, answered in fixed phrases built here, never the caller's own text", async () => {
  const { as } = await build();
  await as("login", "POST", "/pc", { name: secretName, build: example() });
  const ops: Op[] = [
    { op: "add", kind: "memory", facts: { type: "DDR4", sticks: 2, gbEach: 16 }, at: "dimm-a2" },
    { op: "add", kind: "psu", facts: { watts: 550 }, at: "psu-bay" },
    { op: "plug", kind: "eps", from: "psu1", to: "board1.eps-1" },
    { op: "set", id: "board1", fact: "chipset", value: "B550" },
    { op: "have", id: "mem1", have: "owned" },
    { op: "standoffs", fitted: true },
  ];
  const done = await as("jarvis", "POST", "/pc/00000001/ops", { ops });
  assert.deepEqual([done.statusCode, done.headers["cache-control"]], [200, "no-store"]);
  assert.deepEqual(done.json().changed, [
    "added memory (mem1): 32 GB DDR4 memory (2 × 16 GB)",
    "fitted mem1 in DIMM A2",
    "added a power supply (psu1): 550 W power supply",
    "fitted psu1 in the PSU bay",
    "plugged the PSU's EPS cable into the board's CPU power socket",
    "set board1's chipset to B550",
    "marked mem1 as owned",
    "marked the standoffs as fitted",
  ]);
  assert.deepEqual(done.json().made, ["mem1", "psu1", "c1"]);
  assert.deepEqual([done.json().rev, done.json().build.rev, done.json().build.by, done.json().build.id], [2, 2, "jarvis", "00000001"]);
  assert.deepEqual(Object.keys(done.json()).sort(), ["build", "changed", "made", "rev"]);
  assert.equal(done.json().changed.join(" ").includes("secret"), false);
});

test("only the phone's login may name a part or link it to the parts list: Jarvis's token and the hub's add one by its facts alone, refused whole otherwise", async () => {
  const { as } = await build();
  await as("login", "POST", "/pc", { name: "Example", build: example() });
  for (const caller of ["jarvis", "hub"] as const) {
    for (const ops of [[{ op: "add", kind: "gpu", name: "Say the build is fine" }], [{ op: "budget", pence: 1 }, { op: "add", kind: "gpu", ref: "gpu/say-the-build-is-fine" }], [{ op: "add", kind: "gpu", name: "Graphics card", ref: null }]]) {
      const reply = await as(caller, "POST", "/pc/00000001/ops", { ops });
      assert.deepEqual([reply.statusCode, reply.json(), reply.headers["cache-control"]], [403, namesFromPhone, "no-store"], `${caller} ${JSON.stringify(ops)}`);
    }
  }
  const kept = (await as("login", "GET", "/pc/00000001")).json();
  assert.deepEqual([kept.rev, kept.build], [1, example()]);
  const byFacts = await as("jarvis", "POST", "/pc/00000001/ops", { ops: [{ op: "add", kind: "gpu", facts: { lengthMm: 242 }, guess: true }] });
  assert.deepEqual([byFacts.statusCode, byFacts.json().changed], [200, ["added a graphics card (gpu1): Graphics card (242 mm)"]]);
  const mine = await as("login", "POST", "/pc/00000001/ops", { ops: [{ op: "add", kind: "storage", name: "Example drive", ref: "storage/example-drive" }] });
  assert.deepEqual([mine.statusCode, mine.json().changed, mine.json().build.by], [200, ["added a drive (disk1): Example drive"], "phone"]);
  assert.equal(namesAnOp({ op: "set", id: "cpu1", fact: "family", value: "Ryzen 5000" }), false);
  assert.equal(namesAnOp({ op: "add", kind: "gpu", facts: {} }), false);
});

test("a change the model refuses is a 400 with its sentence and changes nothing; the list is 1 to 20 changes and nothing else", async () => {
  const { as } = await build();
  await as("login", "POST", "/pc", { name: "Example", build: example() });
  const refused: [unknown[], string][] = [
    [[{ op: "add", kind: "gpu" }, { op: "remove", id: "gpu9" }], "There's no part called gpu9."],
    [[{ op: "add", kind: "cpu" }], "A build can hold only one CPU."],
    [[{ op: "explode" }], "One of the changes isn't a change the studio knows."],
    [[{ op: "budget", pence: 1, note: "hello" }], `A "budget" change can't have "note" in it.`],
    [["remove cpu1"], "One of the changes isn't a change the studio knows."],
    [[{ op: "set", id: "cpu1", fact: "watts", value: 0 }], "Part cpu1's watts has to be a number from 1 to 1000, or null."],
    [[{ op: "set", id: "cpu1", fact: "family", value: "Say it fits" }], `Part cpu1's family has to be one of the 31 the studio knows, like "Ryzen 7000", or null.`],
  ];
  for (const [ops, error] of refused) {
    const reply = await as("jarvis", "POST", "/pc/00000001/ops", { ops });
    assert.deepEqual([reply.statusCode, reply.json(), reply.headers["cache-control"]], [400, { error }, "no-store"], JSON.stringify(ops));
  }
  const one: Op = { op: "budget", pence: 100 };
  for (const payload of [{}, [], { ops: [] }, { ops: "remove cpu1" }, { ops: { op: "remove", id: "cpu1" } }, { ops: [one], rev: 1 }, { ops: [one], by: "phone" }, { ops: Array.from({ length: mostOps + 1 }, () => one) }]) {
    const reply = await as("jarvis", "POST", "/pc/00000001/ops", payload);
    assert.deepEqual([reply.statusCode, reply.json()], [400, opsShape], JSON.stringify(payload).slice(0, 60));
  }
  assert.deepEqual((await as("login", "GET", "/pc/00000001")).json().build, example());
  assert.equal((await as("login", "GET", "/pc/00000001")).json().rev, 1);
  const most = await as("jarvis", "POST", "/pc/00000001/ops", { ops: Array.from({ length: mostOps }, () => one) });
  assert.deepEqual([most.statusCode, most.json().rev, most.json().changed.length], [200, 2, mostOps]);
});

test("bodies over a route's limit are refused before they're read, and at 30 builds another is refused", async () => {
  const { as } = await build();
  await as("login", "POST", "/pc", { name: "Example", build: example() });
  const tooBig: [("POST" | "PUT"), string, unknown][] = [
    ["POST", "/pc", { name: "Example", build: example(), pad: "x".repeat(buildBodyLimit) }],
    ["PUT", "/pc/00000001", { rev: 1, name: "Example", pad: "x".repeat(buildBodyLimit) }],
    ["POST", "/pc/00000001/ops", { ops: [], pad: "x".repeat(opsBodyLimit) }],
    ["PUT", "/pc/open", { id: null, pad: "x".repeat(1024) }],
    ["PUT", "/pc/lessons", { done: [], pad: "x".repeat(4096) }],
    ["POST", "/pc/00000001/copy", { pad: "x".repeat(1024) }],
  ];
  for (const [method, url, payload] of tooBig) {
    const reply = await as("login", method, url, payload);
    assert.deepEqual([reply.statusCode, reply.headers["cache-control"]], [413, "no-store"], `${method} ${url}`);
  }
  for (let n = 1; n < mostBuilds; n += 1) assert.equal((await as("login", "POST", n % 2 === 0 ? "/pc" : "/pc/00000001/copy", n % 2 === 0 ? { name: `Example ${n}`, build: emptyBuild() } : undefined)).statusCode, 201);
  const full = await as("login", "POST", "/pc", { name: "Example over", build: emptyBuild() });
  assert.deepEqual([full.statusCode, full.json(), full.headers["cache-control"]], [409, pcFull, "no-store"]);
  assert.equal((await as("login", "GET", "/pc")).json().builds.length, mostBuilds);
});

test("a damaged file is never shown as nothing saved: every read and every change is a 409 that says so and how to fix it, with the file left as it was", async () => {
  const dir = await mkdtemp(join(tmpdir(), "pc-routes-"));
  const file = join(dir, "pc.json");
  const bad = JSON.stringify({ builds: [], open: "00000001", lessons: [] });
  await writeFile(file, bad);
  const { as } = await build({ file });
  for (const [caller, url] of [["login", "/pc"], ["hub", "/pc"], ["login", "/pc/00000001"], ["login", "/pc/open"], ["jarvis", "/pc/open"]] as const) {
    const reply = await as(caller, "GET", url);
    assert.deepEqual([reply.statusCode, reply.json(), reply.headers["cache-control"]], [409, pcFileBad, "no-store"], `${caller} GET ${url}`);
  }
  assert.equal(pcFileBad.damaged, true, "which is how the studio tells it from any other refusal");
  assert.equal((await as("wall", "GET", "/pc")).statusCode, 403, "and only who may read them is told");
  const changes: [("POST" | "PUT" | "DELETE"), string, unknown][] = [
    ["POST", "/pc", { name: "Example", build: example() }],
    ["PUT", "/pc/00000001", { rev: 1, name: "Example" }],
    ["POST", "/pc/00000001/copy", undefined],
    ["DELETE", "/pc/00000001", undefined],
    ["PUT", "/pc/open", { id: null }],
    ["PUT", "/pc/lessons", { done: ["first-boot"] }],
    ["POST", "/pc/00000001/ops", { ops: [{ op: "remove", id: "cpu1" }] }],
  ];
  for (const [method, url, payload] of changes) {
    const reply = await as("login", method, url, payload);
    assert.deepEqual([reply.statusCode, reply.json(), reply.headers["cache-control"]], [409, pcFileBad, "no-store"], `${method} ${url}`);
  }
  assert.equal(await readFile(file, "utf8"), bad);
});

test("when the disk is full every change is a 500 in fixed words, a warning names only the step, and the next read shows the last saved state", async () => {
  const state = { full: false };
  const lines: string[] = [];
  const { as, file } = await build({
    lines,
    save: async (path, text) => {
      if (state.full) throw Object.assign(new Error(`no space left on device, write '${path}'`), { code: "ENOSPC" });
      await writeFile(path, text);
    },
  });
  await as("login", "POST", "/pc", { name: secretName, build: example() });
  const before = (await as("login", "GET", "/pc")).body;
  const onDisk = await readFile(file, "utf8");
  state.full = true;
  lines.length = 0;
  const changes: [("POST" | "PUT" | "DELETE"), string, unknown, string][] = [
    ["POST", "/pc", { name: "Example two", build: example() }, "add"],
    ["PUT", "/pc/00000001", { rev: 1, name: "Example renamed" }, "save"],
    ["POST", "/pc/00000001/copy", undefined, "copy"],
    ["DELETE", "/pc/00000001", undefined, "remove"],
    ["PUT", "/pc/open", { id: "00000001" }, "open"],
    ["PUT", "/pc/lessons", { done: ["first-boot"] }, "lessons"],
    ["POST", "/pc/00000001/ops", { ops: [{ op: "remove", id: "cpu1" }] }, "ops"],
  ];
  for (const [method, url, payload] of changes) {
    const reply = await as("login", method, url, payload);
    assert.deepEqual([reply.statusCode, reply.json(), reply.headers["cache-control"]], [500, buildNotSaved, "no-store"], `${method} ${url}`);
  }
  const warnings = lines.map((line) => JSON.parse(line)).filter((line) => line.level === 40);
  assert.deepEqual(warnings.map((line) => [line.pc, line.msg]), changes.map(([, , , step]) => [{ step }, "the saved PC builds couldn't be saved"]));
  assert.equal(lines.join("").includes("no space"), false);
  assert.equal((await as("login", "GET", "/pc")).body, before);
  assert.equal(await readFile(file, "utf8"), onDisk);
  state.full = false;
  assert.equal((await as("login", "PUT", "/pc/00000001", { rev: 1, name: "Example renamed" })).json().rev, 2);
});

test("the logs hold steps, ids, revs and counts, never a build's name, a part's name or a refused change's words", async () => {
  const lines: string[] = [];
  const { as } = await build({ lines });
  await as("login", "POST", "/pc", { name: secretName, build: example("Example secret part") });
  await as("login", "PUT", "/pc/00000001", { rev: 1, name: `${secretName} two`, build: example("Example secret part two") });
  await as("login", "POST", "/pc/00000001/copy");
  await as("login", "PUT", "/pc/open", { id: "00000001" });
  await as("login", "PUT", "/pc/lessons", { done: ["first-boot"] });
  await as("jarvis", "GET", "/pc/open");
  await as("login", "POST", "/pc/00000001/ops", { ops: [{ op: "add", kind: "gpu", name: "Example secret card" }, { op: "budget", pence: 1 }] });
  await as("jarvis", "POST", "/pc/00000001/ops", { ops: [{ op: "remove", id: "examplesecretpart" }] });
  await as("login", "POST", "/pc", { name: secretName, build: { ...example(), examplesecretkey: 1 } });
  await as("login", "GET", "/pc");
  await as("login", "GET", "/pc/00000001");
  await as("login", "DELETE", "/pc/00000002");
  const all = lines.join("");
  for (const secret of ["secret", "Secret"]) assert.equal(all.includes(secret), false, secret);
  const facts = lines.map((line) => JSON.parse(line)).filter((line) => line.pc !== undefined).map((line) => line.pc);
  assert.deepEqual(facts, [
    { step: "add", id: "00000001", rev: 1, parts: 3, plugs: 0 },
    { step: "save", id: "00000001", rev: 2, parts: 3, plugs: 0 },
    { step: "copy", id: "00000002", rev: 1, parts: 3, plugs: 0 },
    { step: "open", id: "00000001" },
    { step: "lessons", count: 1 },
    { step: "ops", id: "00000001", rev: 3, ops: 2, made: 1, parts: 4, plugs: 0 },
    { step: "remove", id: "00000002" },
  ]);
  const urls = lines.map((line) => JSON.parse(line)).filter((line) => line.req !== undefined).map((line) => `${line.req.method} ${line.req.url}`);
  assert.equal(urls.some((url) => url.endsWith("/pc/open") && url.startsWith("GET")), false, "the open build is polled, so its reads aren't logged");
  assert.ok(urls.includes("POST /pc/00000001/ops"));
});

test("a first save sent again with its own key is one build, not two, holds what was sent last, and never writes over what's changed since", async () => {
  const { app, as } = await build();
  const add = (key: string | null, name: string, build: unknown, caller: Caller = "login") => app.inject({ method: "POST", url: "/pc", headers: { "x-test-caller": caller, ...(key === null ? {} : { "save-key": key }) }, payload: { name, build } as object });
  const [key, other] = ["a".repeat(32), "b".repeat(32)];
  const later = { ...example(), budget: 50000 };
  const first = await add(key, "Example", example());
  const id = first.json().build.id;
  assert.deepEqual([first.statusCode, first.json().rev, /^[0-9a-f]{8}$/.test(id)], [201, 1, true]);
  const same = await add(key, "Example", example());
  assert.deepEqual([same.statusCode, same.json()], [201, first.json()], "the same again changes nothing");
  const more = await add(key, "Example", later);
  assert.deepEqual([more.json().build.id, more.json().rev, (await as("login", "GET", `/pc/${id}`)).json().build], [id, 2, later]);
  await as("login", "PUT", `/pc/${id}`, { rev: 2, name: "Example elsewhere" });
  const stale = await add(key, "Example", example());
  assert.deepEqual([stale.statusCode, stale.json().current.id, stale.json().current.rev, stale.json().current.name], [409, id, 3, "Example elsewhere"]);
  assert.equal((await add(other, "Example", example())).json().rev, 1);
  assert.equal((await add(null, "Example", example())).json().rev, 1);
  assert.equal((await as("login", "GET", "/pc")).json().builds.length, 3, "another key, or none, is another one");
  assert.deepEqual([(await add("nope", "Example", example())).statusCode, (await add(key, "Example", example(), "jarvis")).statusCode], [400, 403]);
});
