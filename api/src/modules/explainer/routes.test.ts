import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import Fastify from "fastify";
import type { Caller } from "../../caller.js";
import { saveKeyBad } from "../../sent-again.js";
import { most } from "./format.js";
import { addShape, explainerFileBad, explainerFromPhone, explainerFull, explainerGuest, explainerLocked, explainerPhone, explainerRoutes, explanationBodyLimit, explanationNotSaved, noSuchExplanation, saveShape, staleExplanation } from "./routes.js";
import { createExplanationStore, designNeeded, mostExplanations } from "./store.js";
import { callers, example, hubPage, ids } from "./test-kit.js";

type Method = "GET" | "HEAD" | "POST" | "PUT" | "DELETE";

async function build(options: { lines?: string[]; file?: string; save?: (file: string, text: string) => Promise<void> } = {}) {
  const file = options.file ?? join(await mkdtemp(join(tmpdir(), "explainer-routes-")), "explainer.json");
  const mode = { guest: false, locked: false };
  const store = createExplanationStore({ file, newId: ids(), save: options.save });
  const app = Fastify(options.lines === undefined ? {} : { logger: { level: "info", stream: { write: (line: string) => void options.lines?.push(line) } } });
  app.decorateRequest("caller", "none");
  app.addHook("onRequest", async (request) => void (request.caller = (request.headers["x-test-caller"] as Caller | undefined) ?? "login"));
  await app.register(explainerRoutes, { prefix: "/explainer", store, origins: [hubPage], guest: () => mode.guest, locked: () => mode.locked, now: () => new Date("2026-12-28T12:00:00.000Z") });
  const ask = async (method: Method, url: string, payload?: unknown, caller: Caller = "login", headers: Record<string, string> = { origin: hubPage, "sec-fetch-site": "same-origin" }) => {
    const reply = await app.inject({ method, url, headers: { "x-test-caller": caller, ...headers }, ...(payload === undefined ? {} : { payload: payload as object }) });
    return { status: reply.statusCode, headers: reply.headers, body: (reply.body === "" ? null : reply.json()) as Record<string, any> };
  };
  return { app, ask, file, mode, store };
}

const every = [
  ["GET", "/explainer", undefined],
  ["GET", "/explainer/", undefined],
  ["GET", "/explainer/00000001", undefined],
  ["POST", "/explainer", { explanation: example() }],
  ["PUT", "/explainer/00000001", { rev: 1, explanation: example() }],
  ["POST", "/explainer/00000001/copy", {}],
  ["DELETE", "/explainer/00000001", undefined],
] as const satisfies readonly (readonly [Method, string, unknown])[];

test("an explanation is saved, listed, read back, saved again by rev, copied and removed, and nothing's left for a browser to keep", async () => {
  const { ask } = await build();
  const added = await ask("POST", "/explainer", { explanation: example() });
  const summary = { id: "00000001", name: "Example film", rev: 1, changed: "2026-12-28T12:00:00.000Z", moments: 2 };
  assert.deepEqual([added.status, added.body, added.headers["cache-control"]], [201, summary, "no-store"]);
  const list = await ask("GET", "/explainer");
  assert.deepEqual([list.body, list.headers["cache-control"]], [{ guest: false, explanations: [summary], most: mostExplanations }, "no-store"]);
  assert.deepEqual((await ask("GET", "/explainer/00000001")).body, { id: "00000001", name: "Example film", rev: 1, changed: "2026-12-28T12:00:00.000Z", by: "phone", explanation: example() });
  const saved = await ask("PUT", "/explainer/00000001", { rev: 1, explanation: example("Example two", ["Example words."]) });
  assert.deepEqual([saved.status, saved.body], [200, { ...summary, name: "Example two", rev: 2, moments: 1 }]);
  const stale = await ask("PUT", "/explainer/00000001", { rev: 1, explanation: example() });
  assert.deepEqual([stale.status, stale.body], [409, { error: staleExplanation, current: { rev: 2, name: "Example two", explanation: example("Example two", ["Example words."]), by: "phone" } }]);
  const copy = await ask("POST", "/explainer/00000001/copy", {});
  assert.deepEqual([copy.status, copy.body.name, copy.body.rev], [201, "Copy of Example two", 1]);
  const gone = await ask("DELETE", "/explainer/00000001");
  assert.deepEqual([gone.status, gone.body.guest, gone.body.explanations.map((one: { id: string }) => one.id)], [200, false, ["00000002"]]);
  for (const [method, url, payload] of [["GET", "/explainer/00000001", undefined], ["PUT", "/explainer/00000001", { rev: 1, explanation: example() }], ["POST", "/explainer/00000001/copy", {}], ["DELETE", "/explainer/00000001", undefined]] as const) {
    const reply = await ask(method, url, payload);
    assert.deepEqual([reply.status, reply.body, reply.headers["cache-control"]], [404, noSuchExplanation, "no-store"], `${method} ${url}`);
  }
});

test("only the phone's own login gets in, and it changes something only from the hub's own page", async () => {
  const { ask, store } = await build();
  await store.add(example(), new Date());
  for (const [method, url, payload] of every) {
    for (const caller of callers) {
      if (caller === "login") continue;
      const reply = await ask(method, url, payload, caller);
      assert.deepEqual([reply.status, reply.body], [403, explainerPhone], `${caller} ${method} ${url}`);
    }
    if (method === "GET") {
      assert.equal((await ask("HEAD", url, undefined, "jarvis")).status, 403, `HEAD ${url}`);
      continue;
    }
    for (const headers of [{}, { origin: "https://example.com" }, { origin: hubPage, "sec-fetch-site": "cross-site" }] as Record<string, string>[]) {
      const reply = await ask(method, url, payload, "login", headers);
      assert.deepEqual([reply.status, reply.body], [403, explainerFromPhone], `${method} ${url} ${JSON.stringify(headers)}`);
    }
  }
  assert.deepEqual((await store.list()).map((one) => one.rev), [1], "nothing was changed");
});

test("with guests here the list says so and holds nothing, and everything else is refused; in a lockdown all of it is", async () => {
  const { ask, mode, store } = await build();
  await store.add(example(), new Date());
  mode.guest = true;
  for (const [method, url, payload] of every) {
    const reply = await ask(method, url, payload);
    if (url === "/explainer" && method === "GET" || url === "/explainer/") assert.deepEqual([reply.status, reply.body], [200, { guest: true, explanations: [], most: mostExplanations }], url);
    else assert.deepEqual([reply.status, reply.body], [409, explainerGuest], `${method} ${url}`);
  }
  mode.locked = true;
  for (const [method, url, payload] of every) {
    const reply = await ask(method, url, payload);
    assert.deepEqual([reply.status, reply.body, reply.headers["cache-control"]], [423, explainerLocked, "no-store"], `${method} ${url}`);
  }
  Object.assign(mode, { guest: false, locked: false });
  assert.deepEqual((await ask("GET", "/explainer")).body.explanations.map((one: { rev: number }) => one.rev), [1], "and it's all still there after");
});

test("what's sent is checked before anything is kept, and it says in plain words what's wrong", async () => {
  const { ask, store } = await build();
  await store.add(example(), new Date());
  for (const payload of [{}, [], { explanation: example(), more: 1 }, { name: "Example" }]) assert.deepEqual((await ask("POST", "/explainer", payload)).body, addShape, JSON.stringify(payload).slice(0, 60));
  assert.deepEqual((await ask("POST", "/explainer", { explanation: { ...example(), from: { ready: "lock" } } })).body, { error: designNeeded });
  assert.match((await ask("POST", "/explainer", { explanation: { ...example(), moments: [] } })).body.error, /'moments' needs at least 1/);
  assert.match((await ask("POST", "/explainer", { explanation: { ...example(), name: "<b>" } })).body.error, /Its name has '<'/);
  for (const payload of [{ explanation: example() }, { rev: 0, explanation: example() }, { rev: "1", explanation: example() }, { rev: 1.5, explanation: example() }, { rev: 1 }, { rev: 1, explanation: example(), name: "Example" }]) assert.deepEqual((await ask("PUT", "/explainer/00000001", payload)).body, saveShape, JSON.stringify(payload).slice(0, 60));
  assert.deepEqual((await ask("PUT", "/explainer/00000001", { rev: 1, explanation: { ...example(), from: { ready: "lock" } } })).body, { error: designNeeded });
  for (const id of ["zzzzzzzz", "0000000A", "000000011", "..%2f..%2fetc"]) assert.deepEqual((await ask("GET", `/explainer/${id}`)).body, noSuchExplanation, id);
  assert.equal((await ask("POST", "/explainer", { explanation: { ...example(), about: "x".repeat(explanationBodyLimit) } })).status, 413);
  assert.match((await ask("POST", "/explainer", { explanation: { ...example(), about: "x".repeat(most.jsonBytes) } })).body.error, /too big/);
  assert.deepEqual((await store.list()).map((one) => [one.id, one.rev]), [["00000001", 1]]);
});

test("a save the browser sends twice makes one, and a key of the wrong shape saves nothing", async () => {
  const { ask } = await build();
  const from = { origin: hubPage, "save-key": "0123456789abcdef0123456789abcdef" };
  const first = await ask("POST", "/explainer", { explanation: example() }, "login", from);
  const again = await ask("POST", "/explainer", { explanation: example() }, "login", from);
  assert.deepEqual([first.status, again.status, again.body], [201, 201, first.body]);
  assert.match(first.body.id, /^[0-9a-f]{8}$/);
  assert.notEqual((await ask("POST", "/explainer", { explanation: example() }, "login", { ...from, "save-key": "f".repeat(32) })).body.id, first.body.id);
  assert.equal((await ask("GET", "/explainer")).body.explanations.length, 2);
  assert.deepEqual((await ask("POST", "/explainer", { explanation: example() }, "login", { ...from, "save-key": "short" })).body, saveKeyBad);
});

test("a full list, a damaged file and a full disk each say so and change nothing, and the log holds ids and counts, never a name or a word of it", async () => {
  const lines: string[] = [];
  const { ask } = await build({ lines });
  for (let n = 0; n < mostExplanations; n += 1) assert.equal((await ask("POST", "/explainer", { explanation: example(`Example ${n}`) })).status, 201);
  for (const reply of [await ask("POST", "/explainer", { explanation: example() }), await ask("POST", "/explainer/00000001/copy", {})]) assert.deepEqual([reply.status, reply.body], [409, explainerFull]);
  await ask("PUT", "/explainer/00000001", { rev: 1, explanation: example() });
  await ask("DELETE", "/explainer/00000001");
  assert.ok(lines.some((line) => line.includes('"step":"save"') && line.includes('"moments":2')) && lines.some((line) => line.includes('"step":"remove"')));
  assert.doesNotMatch(lines.join(""), /Example/);
  const file = join(await mkdtemp(join(tmpdir(), "explainer-bad-")), "explainer.json");
  await writeFile(file, "{ not json");
  const bad = await build({ file });
  assert.deepEqual((await bad.ask("GET", "/explainer")).body.explanations, []);
  for (const [method, url, payload] of every) if (method !== "GET") assert.deepEqual([(await bad.ask(method, url, payload)).status, (await bad.ask(method, url, payload)).body], [409, explainerFileBad], `${method} ${url}`);
  assert.equal(await readFile(file, "utf8"), "{ not json");
  const full = await build({ save: async () => { throw new Error("ENOSPC"); } });
  const lost = await full.ask("POST", "/explainer", { explanation: example() });
  assert.deepEqual([lost.status, lost.body, (await full.ask("GET", "/explainer")).body.explanations], [500, explanationNotSaved, []]);
});
