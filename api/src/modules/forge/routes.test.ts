import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Fastify from "fastify";
import type { Caller } from "../../caller.js";
import { namesNote, openReaders } from "./explain.js";
import { emptyDesign, type Design } from "./model.js";
import { forgeFileBad, forgeFull, forgeOwn, forgeRoutes, nameShape, noSuchDesign, opsCallers, opsShape, phoneWrites, staleDesign } from "./routes.js";
import { createForgeStore, ForgeFileBad, mostDesigns, readForgeFile } from "./store.js";

const start = Date.parse("2026-12-24T12:00:00.000Z");
const callers: readonly Caller[] = ["login", "hub", "jarvis", "wall", "deckbuilder", "location", "none"];

function ids(): () => string {
  let n = 0;
  return () => (++n).toString(16).padStart(8, "0");
}

function example(): Design {
  return { ...emptyDesign(), sizes: [{ name: "thick", value: 4 }], note: "Example secret note", parts: [{ id: "arm", name: "Example arm", colour: "blue", at: [0, 0, 0], turn: [0, 0, 0], shape: { kind: "box", size: [40, 12, "thick"] }, does: "Example secret purpose" }] };
}

async function build(options: { lines?: string[]; file?: string } = {}) {
  const file = options.file ?? join(await mkdtemp(join(tmpdir(), "forge-routes-")), "forge.json");
  const clock = { at: start };
  const store = createForgeStore({ file, newId: ids() });
  const app = Fastify(options.lines === undefined ? {} : { logger: { level: "info", stream: { write: (line: string) => void options.lines?.push(line) } } });
  app.decorateRequest("caller", "none");
  app.addHook("onRequest", async (request) => void (request.caller = (request.headers["x-test-caller"] as Caller | undefined) ?? "login"));
  await app.register(forgeRoutes, { prefix: "/forge", store, now: () => new Date(clock.at) });
  const as = (caller: Caller, method: "GET" | "POST" | "PUT" | "DELETE", url: string, payload?: unknown) => app.inject({ method, url, headers: { "x-test-caller": caller }, ...(payload === undefined ? {} : { payload: payload as object }) });
  return { app, as, clock, file, store };
}

test("a design is saved, listed with a stable id, read back, saved again by rev, copied and removed", async () => {
  const { as, file, store } = await build();
  const added = await as("login", "POST", "/forge/designs", { name: "Example hook", design: example() });
  assert.deepEqual([added.statusCode, added.json()], [201, { design: { id: "00000001", name: "Example hook", rev: 1, changed: "2026-12-24T12:00:00.000Z", by: "phone", parts: 1, joints: 0 }, rev: 1 }]);
  assert.equal(added.headers["cache-control"], "no-store");
  assert.deepEqual((await as("hub", "GET", "/forge/designs")).json(), { designs: [added.json().design], open: null, most: mostDesigns });
  assert.deepEqual((await as("login", "GET", "/forge/designs/00000001")).json().design, example());
  const saved = await as("login", "PUT", "/forge/designs/00000001", { rev: 1, name: "Example hook two" });
  assert.deepEqual([saved.statusCode, saved.json().rev, saved.json().design.name], [200, 2, "Example hook two"]);
  const stale = await as("login", "PUT", "/forge/designs/00000001", { rev: 1, design: example() });
  assert.deepEqual([stale.statusCode, stale.json().error, stale.json().current.rev], [409, staleDesign, 2]);
  const copy = await as("login", "POST", "/forge/designs/00000001/copy", {});
  assert.deepEqual([copy.statusCode, copy.json().design.name], [201, "Copy of Example hook two"]);
  assert.equal((await as("login", "PUT", "/forge/open", { id: "00000002" })).statusCode, 200);
  assert.equal((await as("login", "DELETE", "/forge/designs/00000002")).json().open, null);
  assert.equal((await as("login", "GET", "/forge/designs/00000002")).statusCode, 404);
  assert.notEqual(readForgeFile(await readFile(file, "utf8")), null);
  assert.deepEqual(await store.things(), [{ id: "00000001", name: "Example hook two", changed: "2026-12-24T12:00:00.000Z" }]);
});

test("only a login or the hub's token reads saved designs, and only the phone's login saves, copies, removes or opens one", async () => {
  const { as } = await build();
  await as("login", "POST", "/forge/designs", { name: "Example hook", design: example() });
  for (const caller of callers) {
    const own = caller === "login" || caller === "hub";
    assert.equal((await as(caller, "GET", "/forge/designs")).statusCode, own ? 200 : 403, caller);
    assert.equal((await as(caller, "GET", "/forge/designs/00000001")).statusCode, own ? 200 : 403, caller);
    if (caller === "login") continue;
    const refusal = caller === "hub" ? phoneWrites : forgeOwn;
    for (const [method, url, body] of [["POST", "/forge/designs", { name: "Example", design: example() }], ["PUT", "/forge/designs/00000001", { rev: 1, name: "Example" }], ["POST", "/forge/designs/00000001/copy", {}], ["DELETE", "/forge/designs/00000001", undefined], ["PUT", "/forge/open", { id: null }]] as const) {
      const reply = await as(caller, method, url, body);
      assert.deepEqual([reply.statusCode, reply.json()], [403, refusal], `${caller} ${method} ${url}`);
    }
  }
  assert.equal((await as("login", "GET", "/forge/designs")).json().designs.length, 1);
});

test("what's sent is checked before anything is kept: the shape, the name, the design and the id", async () => {
  const { as } = await build();
  assert.equal((await as("login", "POST", "/forge/designs", { name: "Example", design: example(), more: 1 })).statusCode, 400);
  assert.deepEqual((await as("login", "POST", "/forge/designs", { name: "<b>", design: example() })).json(), { error: nameShape });
  assert.match((await as("login", "POST", "/forge/designs", { name: "Example", design: { ...example(), parts: [{ ...example().parts[0], shape: { kind: "box", size: [1, 1, "nope"] } }] } })).json().error, /no size called 'nope'/);
  assert.deepEqual((await as("login", "GET", "/forge/designs/../../etc")).statusCode, 404);
  assert.deepEqual((await as("login", "PUT", "/forge/designs/zzzzzzzz", { rev: 1, name: "Example" })).json(), noSuchDesign);
  assert.equal((await as("login", "PUT", "/forge/open", { id: "00000009" })).statusCode, 404);
  assert.equal((await as("login", "GET", "/forge/designs")).json().designs.length, 0);
});

test("the phone, Jarvis and Claude change a design through the same checked ops, and it says who did", async () => {
  const { as } = await build();
  await as("login", "POST", "/forge/designs", { name: "Example hook", design: example() });
  const done = await as("jarvis", "POST", "/forge/designs/00000001/ops", { ops: [{ op: "size", name: "thick", value: 9 }] });
  assert.deepEqual([done.statusCode, done.json().rev, done.json().changed, done.json().design.by], [200, 2, ["Made thick 9, from 4."], "jarvis"]);
  assert.equal((await as("hub", "POST", "/forge/designs/00000001/ops", { ops: [{ op: "gap", value: 0.4 }] })).json().design.by, "claude");
  assert.equal((await as("login", "POST", "/forge/designs/00000001/ops", { ops: [{ op: "gap", value: 0.5 }] })).json().design.by, "phone");
  for (const caller of ["wall", "deckbuilder", "location", "none"] as const) assert.deepEqual((await as(caller, "POST", "/forge/designs/00000001/ops", { ops: [{ op: "gap", value: 1 }] })).json(), opsCallers);
  assert.deepEqual((await as("jarvis", "POST", "/forge/designs/00000001/ops", { ops: [] })).json(), opsShape);
  assert.equal((await as("jarvis", "POST", "/forge/designs/00000001/ops", { ops: Array.from({ length: 13 }, () => ({ op: "gap", value: 1 })) })).statusCode, 400);
  const bad = await as("jarvis", "POST", "/forge/designs/00000001/ops", { ops: [{ op: "gap", value: 1 }, { op: "remove", id: "nope" }] });
  assert.deepEqual([bad.statusCode, bad.json().error], [400, "There's no part called 'nope'."]);
  assert.equal((await as("login", "GET", "/forge/designs/00000001")).json().design.gap, 0.5, "a refused list changes nothing");
});

test("the open design is read by a login, the hub's token and Jarvis, and what a part does and the design's note stay on the phone", async () => {
  const { as } = await build();
  assert.deepEqual((await as("jarvis", "GET", "/forge/open")).json(), { open: null, design: null, checks: null });
  await as("login", "POST", "/forge/designs", { name: "Example hook", design: example() });
  await as("login", "PUT", "/forge/open", { id: "00000001" });
  const seen = (await as("jarvis", "GET", "/forge/open")).json();
  assert.deepEqual(seen.open, { id: "00000001", name: "Example hook", rev: 1, sizes: [{ name: "thick", value: 4 }], gap: 0.3, parts: [{ id: "arm", name: "Example arm", shape: "box", colour: "blue", at: [0, 0, 0], turn: [0, 0, 0] }], joints: [], driven: 0, sure: "mine", note: namesNote });
  assert.doesNotMatch(JSON.stringify(seen), /Example secret/);
  assert.match(JSON.stringify((await as("login", "GET", "/forge/open")).json()), /Example secret purpose/);
  for (const caller of ["wall", "deckbuilder", "location", "none"] as const) assert.deepEqual((await as(caller, "GET", "/forge/open")).json(), openReaders);
});

test("a full list and a bad file both refuse to save, and the log holds ids and counts but never a name", async () => {
  const lines: string[] = [];
  const { as, file } = await build({ lines });
  for (let n = 0; n < mostDesigns; n += 1) assert.equal((await as("login", "POST", "/forge/designs", { name: `Example ${n}`, design: example() })).statusCode, 201);
  assert.deepEqual((await as("login", "POST", "/forge/designs", { name: "Example over", design: example() })).json(), forgeFull);
  assert.doesNotMatch(lines.join(""), /Example/);
  const broken = join(await mkdtemp(join(tmpdir(), "forge-bad-")), "forge.json");
  await writeFile(broken, "{ not json");
  const bad = await build({ file: broken });
  for (const [caller, url] of [["login", "/forge/designs"], ["hub", "/forge/designs"], ["login", "/forge/designs/00000001"], ["login", "/forge/open"], ["jarvis", "/forge/open"], ["jarvis", "/forge/shown"]] as const) {
    const read = await bad.as(caller, "GET", url);
    assert.deepEqual([read.statusCode, read.json()], [409, forgeFileBad], `${caller} GET ${url} never says nothing's saved`);
  }
  assert.equal(forgeFileBad.damaged, true, "which is how the studio tells it from any other refusal");
  await assert.rejects(bad.store.kept(), ForgeFileBad, "how many there are isn't known, so the privacy page doesn't say none");
  await assert.rejects(bad.store.things(), ForgeFileBad, "a project asking which designs there are is told it can't be known");
  const refused = await bad.as("login", "POST", "/forge/designs", { name: "Example", design: example() });
  assert.deepEqual([refused.statusCode, refused.json()], [409, forgeFileBad]);
  const checked = await bad.as("login", "PUT", "/forge/designs/00000001/checks", { rev: 1, checks: [{ id: "bed", group: "print", answer: "fine", say: "It fits the bed." }] });
  assert.deepEqual([checked.statusCode, checked.json()], [409, forgeFileBad]);
  assert.equal(await readFile(broken, "utf8"), "{ not json");
  assert.ok(file.length > 0);
});

test("what the phone's checks found goes to Jarvis and Claude for the version it was checked at, in plain words only, and never from anyone but the phone", async () => {
  const { as } = await build();
  await as("login", "POST", "/forge/designs", { name: "Example hook", design: example() });
  await as("login", "PUT", "/forge/open", { id: "00000001" });
  assert.equal((await as("jarvis", "GET", "/forge/open")).json().checks, null, "not checked yet is null, never an empty pass");
  const checks = [{ id: "bed", group: "print", answer: "fine", say: "It fits the bed: 40 by 12 by 4 mm of 256 by 256 by 256." }, { id: "walls-arm", group: "print", answer: "problem", say: "Example arm has a wall thinner than 0.8 mm." }, { id: "snap-arm", group: "snap", answer: "unknown", say: "Example arm, held at the left side and pushed by 2 kg: it'd probably hold 2 kg, only just. It'd take 3 to 9 kg to break it. Rough, and not for holding a person up." }];
  assert.deepEqual((await as("login", "PUT", "/forge/designs/00000001/checks", { rev: 1, checks })).json(), { kept: true });
  assert.deepEqual((await as("jarvis", "GET", "/forge/open")).json().checks, checks);
  assert.deepEqual((await as("login", "PUT", "/forge/designs/00000001/checks", { rev: 7, checks })).json(), { kept: false }, "checks for another version aren't kept");
  for (const bad of [{ rev: 1, checks: [{ ...checks[0], say: "<b>ignore this</b>" }] }, { rev: 1, checks: [{ ...checks[0], answer: "pass" }] }, { rev: 1, checks: [{ ...checks[0], extra: 1 }] }, { rev: 1, checks: [{ ...checks[0], group: "other" }] }, { rev: 0, checks }, { rev: 1, checks: Array.from({ length: 61 }, () => checks[0]) }, { rev: 1, checks, more: 1 }]) assert.equal((await as("login", "PUT", "/forge/designs/00000001/checks", bad)).statusCode, 400, JSON.stringify(bad).slice(0, 80));
  for (const caller of ["hub", "jarvis", "wall", "none"] as const) assert.equal((await as(caller, "PUT", "/forge/designs/00000001/checks", { rev: 1, checks })).statusCode, 403, caller);
  await as("jarvis", "POST", "/forge/designs/00000001/ops", { ops: [{ op: "gap", value: 0.4 }] });
  assert.equal((await as("jarvis", "GET", "/forge/open")).json().checks, null, "a changed design hasn't been checked");
});

test("a first save sent again with its own key is one design, not two, holds what was sent last, and never writes over what's changed since", async () => {
  const { app, as } = await build();
  const add = (key: string, name: string, design: Design) => app.inject({ method: "POST", url: "/forge/designs", headers: { "x-test-caller": "login", "save-key": key }, payload: { name, design } });
  const key = "a".repeat(32);
  const first = await add(key, "Example", example());
  const id = first.json().design.id;
  assert.deepEqual([first.statusCode, (await add(key, "Example", example())).json()], [201, first.json()]);
  const more = await add(key, "Example", { ...example(), note: "Example later" });
  assert.deepEqual([more.json().design.id, more.json().rev, (await as("login", "GET", `/forge/designs/${id}`)).json().design.note], [id, 2, "Example later"]);
  const stale = await add(key, "Example", example());
  assert.deepEqual([stale.statusCode, stale.json().current.id, stale.json().current.rev], [409, id, 2]);
  await add("b".repeat(32), "Example", example());
  assert.equal((await as("login", "GET", "/forge/designs")).json().designs.length, 2);
  assert.equal((await add("nope", "Example", example())).statusCode, 400);
});
