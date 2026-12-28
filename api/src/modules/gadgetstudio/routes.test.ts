import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import Fastify from "fastify";
import type { Caller } from "../../caller.js";
import { saveKeyBad } from "../../sent-again.js";
import { addShape, gadgetBodyLimit, gadgetNotSaved, gadgetStudioFileBad, gadgetStudioFromPhone, gadgetStudioFull, gadgetStudioGuest, gadgetStudioLocked, gadgetStudioPhone, gadgetStudioRoutes, noSuchGadget, saveShape, staleGadget } from "./routes.js";
import { createGadgetStudioStore, mostGadgets } from "./store.js";
import { callers, example, hubPage, ids } from "./test-kit.js";

type Method = "GET" | "HEAD" | "POST" | "PUT" | "DELETE";

async function build(options: { lines?: string[]; file?: string; save?: (file: string, text: string) => Promise<void> } = {}) {
  const file = options.file ?? join(await mkdtemp(join(tmpdir(), "gadget-studio-routes-")), "gadget-studio.json");
  const mode = { guest: false, locked: false };
  const store = createGadgetStudioStore({ file, newId: ids(), save: options.save });
  const app = Fastify(options.lines === undefined ? {} : { logger: { level: "info", stream: { write: (line: string) => void options.lines?.push(line) } } });
  app.decorateRequest("caller", "none");
  app.addHook("onRequest", async (request) => void (request.caller = (request.headers["x-test-caller"] as Caller | undefined) ?? "login"));
  await app.register(gadgetStudioRoutes, { prefix: "/gadget-studio", store, origins: [hubPage], guest: () => mode.guest, locked: () => mode.locked, now: () => new Date("2026-12-28T12:00:00.000Z") });
  const ask = async (method: Method, url: string, payload?: unknown, caller: Caller = "login", headers: Record<string, string> = { origin: hubPage, "sec-fetch-site": "same-origin" }) => {
    const reply = await app.inject({ method, url, headers: { "x-test-caller": caller, ...headers }, ...(payload === undefined ? {} : { payload: payload as object }) });
    return { status: reply.statusCode, headers: reply.headers, body: (reply.body === "" ? null : reply.json()) as Record<string, any> };
  };
  return { ask, mode, store };
}

const every = [
  ["GET", "/gadget-studio", undefined],
  ["GET", "/gadget-studio/00000001", undefined],
  ["POST", "/gadget-studio", { gadget: example() }],
  ["PUT", "/gadget-studio/00000001", { rev: 1, gadget: example() }],
  ["DELETE", "/gadget-studio/00000001", undefined],
] as const satisfies readonly (readonly [Method, string, unknown])[];

test("a gadget is saved, listed, read back, saved again by rev and binned, and nothing's left for a browser to keep", async () => {
  const { ask } = await build();
  const added = await ask("POST", "/gadget-studio", { gadget: example() });
  const summary = { id: "00000001", name: "Example pad", rev: 1, changed: "2026-12-28T12:00:00.000Z", parts: 2 };
  assert.deepEqual([added.status, added.body, added.headers["cache-control"]], [201, summary, "no-store"]);
  assert.deepEqual((await ask("GET", "/gadget-studio")).body, { guest: false, gadgets: [summary], most: mostGadgets });
  assert.deepEqual((await ask("GET", "/gadget-studio/00000001")).body, { id: "00000001", name: "Example pad", rev: 1, changed: "2026-12-28T12:00:00.000Z", by: "phone", gadget: example() });
  const saved = await ask("PUT", "/gadget-studio/00000001", { rev: 1, gadget: example("Example two", ["keypad"]) });
  assert.deepEqual([saved.status, saved.body], [200, { ...summary, name: "Example two", rev: 2, parts: 1 }]);
  const stale = await ask("PUT", "/gadget-studio/00000001", { rev: 1, gadget: example() });
  assert.deepEqual([stale.status, stale.body], [409, { error: staleGadget, current: { rev: 2, name: "Example two", gadget: example("Example two", ["keypad"]), by: "phone" } }]);
  assert.deepEqual((await ask("DELETE", "/gadget-studio/00000001")).body, { guest: false, gadgets: [], most: mostGadgets });
  for (const [method, url, payload] of every.filter(([, url]) => url.endsWith("1"))) assert.deepEqual([(await ask(method, url, payload)).status, (await ask(method, url, payload)).body], [404, noSuchGadget], `${method} ${url}`);
});

test("only the phone's own login gets in, and it changes something only from the hub's own page", async () => {
  const { ask, store } = await build();
  await store.add(example(), new Date());
  for (const [method, url, payload] of every) {
    for (const caller of callers) {
      if (caller === "login") continue;
      const reply = await ask(method, url, payload, caller);
      assert.deepEqual([reply.status, reply.body], [403, gadgetStudioPhone], `${caller} ${method} ${url}`);
    }
    if (method === "GET") continue;
    for (const headers of [{}, { origin: "https://example.com" }, { origin: hubPage, "sec-fetch-site": "cross-site" }] as Record<string, string>[]) {
      const reply = await ask(method, url, payload, "login", headers);
      assert.deepEqual([reply.status, reply.body], [403, gadgetStudioFromPhone], `${method} ${url} ${JSON.stringify(headers)}`);
    }
  }
  assert.deepEqual((await store.list()).map((one) => one.rev), [1]);
});

test("with guests here the list says so and holds nothing, and everything else is refused; in a lockdown all of it is", async () => {
  const { ask, mode, store } = await build();
  await store.add(example(), new Date());
  mode.guest = true;
  for (const [method, url, payload] of every) {
    const reply = await ask(method, url, payload);
    if (method === "GET" && url === "/gadget-studio") assert.deepEqual([reply.status, reply.body], [200, { guest: true, gadgets: [], most: mostGadgets }]);
    else assert.deepEqual([reply.status, reply.body], [409, gadgetStudioGuest], `${method} ${url}`);
  }
  mode.locked = true;
  for (const [method, url, payload] of every) {
    const reply = await ask(method, url, payload);
    assert.deepEqual([reply.status, reply.body], [423, gadgetStudioLocked], `${method} ${url}`);
  }
  assert.equal((await store.list())[0]?.rev, 1);
});

test("what's sent is checked before anything is kept, and it says in plain words what's wrong", async () => {
  const { ask, store } = await build();
  await store.add(example(), new Date());
  for (const payload of [{}, [], { gadget: example(), more: 1 }]) assert.deepEqual((await ask("POST", "/gadget-studio", payload)).body, addShape);
  for (const [change, said] of [
    [{ parts: ["dialtwo"] }, /second dial needs a first/],
    [{ parts: ["door", "air"] }, /can't share a Pico/],
    [{ parts: ["keypad", "keypad"] }, /different parts/],
    [{ parts: ["laser"] }, /each one of/],
    [{ name: "<b>" }, /plain letters/],
    [{ sizes: { oled: { wide: 400 } } }, /20 to 45 mm/],
    [{ sizes: { oled: { colour: 1 } } }, /no size called/],
    [{ copies: { circuit: { id: "../x", rev: 1 } } }, /\{ id, rev \}/],
    [{ board: "tiny" }, /auto, half or full/],
    [{ first: "sda" }, /first pin/],
    [{ v: 2 }, /version 1/],
  ] as const) assert.match((await ask("POST", "/gadget-studio", { gadget: { ...example(), ...change } })).body.error, said, JSON.stringify(change));
  for (const payload of [{ gadget: example() }, { rev: 0, gadget: example() }, { rev: "1", gadget: example() }]) assert.deepEqual((await ask("PUT", "/gadget-studio/00000001", payload)).body, saveShape);
  for (const id of ["zzzzzzzz", "0000000A", "..%2f..%2fetc"]) assert.deepEqual((await ask("GET", `/gadget-studio/${id}`)).body, noSuchGadget, id);
  assert.equal((await ask("POST", "/gadget-studio", { gadget: { ...example(), name: "x".repeat(gadgetBodyLimit) } })).status, 413);
  assert.deepEqual((await store.list()).map((one) => [one.id, one.rev]), [["00000001", 1]]);
});

test("a save the browser sends twice makes one, and a key of the wrong shape saves nothing", async () => {
  const { ask } = await build();
  const from = { origin: hubPage, "save-key": "0123456789abcdef0123456789abcdef" };
  const first = await ask("POST", "/gadget-studio", { gadget: example() }, "login", from);
  assert.deepEqual((await ask("POST", "/gadget-studio", { gadget: example() }, "login", from)).body, first.body);
  assert.equal((await ask("GET", "/gadget-studio")).body.gadgets.length, 1);
  assert.deepEqual((await ask("POST", "/gadget-studio", { gadget: example() }, "login", { ...from, "save-key": "short" })).body, saveKeyBad);
});

test("a full list, a damaged file and a full disk each say so and change nothing, and the log holds ids and counts, never a name", async () => {
  const lines: string[] = [];
  const { ask } = await build({ lines });
  for (let n = 0; n < mostGadgets; n += 1) assert.equal((await ask("POST", "/gadget-studio", { gadget: example(`Example ${n}`) })).status, 201);
  assert.deepEqual((await ask("POST", "/gadget-studio", { gadget: example() })).body, gadgetStudioFull);
  await ask("DELETE", "/gadget-studio/00000001");
  assert.ok(lines.some((line) => line.includes('"step":"add"') && line.includes('"parts":2')) && lines.some((line) => line.includes('"step":"remove"')));
  assert.doesNotMatch(lines.join(""), /Example/);
  const file = join(await mkdtemp(join(tmpdir(), "gadget-studio-bad-")), "gadget-studio.json");
  await writeFile(file, "{ not json");
  const bad = await build({ file });
  assert.deepEqual((await bad.ask("GET", "/gadget-studio")).body.gadgets, []);
  assert.deepEqual((await bad.ask("POST", "/gadget-studio", { gadget: example() })).body, gadgetStudioFileBad);
  const full = await build({ save: async () => { throw new Error("ENOSPC"); } });
  const lost = await full.ask("POST", "/gadget-studio", { gadget: example() });
  assert.deepEqual([lost.status, lost.body, (await full.ask("GET", "/gadget-studio")).body.gadgets], [500, gadgetNotSaved, []]);
});
