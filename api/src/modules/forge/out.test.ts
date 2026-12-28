import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Fastify from "fastify";
import type { Caller } from "../../caller.js";
import { binaryStl, plainThreeMf } from "../modellibrary/fixtures.js";
import { createModelLibrary } from "../modellibrary/library.js";
import { emptyDesign, type Design } from "./model.js";
import { fileNameFor, looksLikeModel, noDesignToSave, noLibrary, notAModel, outFromPhone, outGuest, outReaders } from "./out.js";
import { forgeRoutes } from "./routes.js";
import { createForgeStore, forgeFileBad } from "./store.js";

function block(): Design {
  return { ...emptyDesign(), parts: [{ id: "arm", name: "Example arm", colour: "blue", at: [0, 0, 0], turn: [0, 0, 0], shape: { kind: "box", size: [40, 12, 4] }, does: "" }] };
}

async function build(options: { library?: boolean; damaged?: boolean } = {}) {
  const dir = await mkdtemp(join(tmpdir(), "forge-out-"));
  const shut = { guest: false };
  const store = createForgeStore({ file: join(dir, "forge.json") });
  if (options.damaged === true) await writeFile(join(dir, "broken.json"), "{ not json");
  const library = createModelLibrary({ dir });
  const lines: string[] = [];
  const app = Fastify({ logger: { level: "info", stream: { write: (line: string) => void lines.push(line) } } });
  app.decorateRequest("caller", "none");
  app.addHook("onRequest", async (request) => void (request.caller = (request.headers["x-test-caller"] as Caller | undefined) ?? "login"));
  await app.register(forgeRoutes, { prefix: "/forge", store: options.damaged === true ? createForgeStore({ file: join(dir, "broken.json") }) : store, ...(options.library === false ? {} : { library }), guest: () => shut.guest });
  const saved = await store.add("Example hook (v2)", block(), "phone", new Date("2026-12-24T12:00:00.000Z"));
  await store.setOpen(saved.id);
  const send = (payload: Buffer, more: { caller?: Caller; type?: string; id?: string } = {}) => app.inject({ method: "POST", url: `/forge/designs/${more.id ?? saved.id}/library`, payload, headers: { "x-test-caller": more.caller ?? "login", "content-type": more.type ?? "model/3mf" } });
  const shown = (caller: Caller = "jarvis") => app.inject({ method: "GET", url: "/forge/shown", headers: { "x-test-caller": caller } });
  return { app, store, library, saved, send, shown, shut, lines };
}

test("a design is saved to your models as a 3MF or an STL, marked as designed, under its own name, and only by the phone's login", async () => {
  const { send, library, saved, lines } = await build();
  for (const caller of ["hub", "jarvis", "wall", "none"] as const) assert.deepEqual([(await send(plainThreeMf(), { caller })).statusCode, (await send(plainThreeMf(), { caller })).json()], [403, outFromPhone], caller);
  const first = await send(plainThreeMf());
  assert.equal(first.statusCode, 201);
  const again = await send(plainThreeMf());
  assert.deepEqual([again.statusCode, again.json().model.id], [200, first.json().model.id], "the same version saved twice is one model, not two");
  const second = await send(binaryStl(4), { type: "model/stl" });
  assert.deepEqual([second.statusCode, second.json().kind], [201, "stl"]);
  const models = await library.list();
  assert.deepEqual(models.map((model) => [model.origin, model.title, model.files[0]?.kind, model.files[0]?.as]).sort(), [["designed", "Example hook (v2)", "3mf", "example-hook-v2.3mf"], ["designed", "Example hook (v2)", "stl", "example-hook-v2.stl"]]);
  assert.equal(first.json().model.id, models.find((model) => model.files[0]?.kind === "3mf")?.id);
  assert.ok(lines.some((line) => line.includes('"step":"library"') && line.includes(saved.id)) && !lines.some((line) => line.includes("Example hook")), "the log has ids and sizes, not the name");
});

test("with the saved designs' file damaged a design isn't said to be gone when it's made a model", async () => {
  const { send, library } = await build({ damaged: true });
  const reply = await send(plainThreeMf());
  assert.deepEqual([reply.statusCode, reply.json(), (await library.list()).length], [409, forgeFileBad, 0]);
});

test("what isn't a model, a design that isn't saved, guest mode and a hub with no library are each refused, and nothing is kept", async () => {
  const { send, library, shut } = await build();
  for (const [payload, type] of [[Buffer.from("not a model at all, just some words that go on for a while to be long enough to pass a length check if there were only one"), "model/3mf"], [binaryStl(4).subarray(0, 100), "model/stl"], [binaryStl(4), "model/3mf"], [plainThreeMf(), "model/stl"], [plainThreeMf(), "application/octet-stream"]] as const) {
    const reply = await send(payload, { type });
    assert.equal(reply.statusCode, 415, type);
    if (type !== "application/octet-stream") assert.deepEqual(reply.json(), notAModel);
  }
  assert.deepEqual([(await send(plainThreeMf(), { id: "0000beef" })).statusCode, (await send(plainThreeMf(), { id: "0000beef" })).json()], [404, noDesignToSave]);
  assert.equal((await send(plainThreeMf(), { id: "nope" })).statusCode, 404);
  shut.guest = true;
  assert.deepEqual([(await send(plainThreeMf())).statusCode, (await send(plainThreeMf())).json()], [409, outGuest]);
  assert.deepEqual(await library.list(), []);
  const none = await build({ library: false });
  assert.deepEqual([(await none.send(plainThreeMf())).statusCode, (await none.send(plainThreeMf())).json()], [404, noLibrary]);
  assert.equal(looksLikeModel(plainThreeMf(), "3mf"), true);
  assert.equal(looksLikeModel(binaryStl(1), "stl"), true);
  assert.deepEqual([fileNameFor("Example hook (v2)", "stl"), fileNameFor("???", "3mf")], ["example-hook-v2.stl", "design.3mf"]);
});

test("Jarvis can read which model the open design was last saved as, whether it's still the current version, and nothing once that model is deleted", async () => {
  const { send, shown, store, saved, library } = await build();
  for (const caller of ["wall", "none"] as const) assert.deepEqual([(await shown(caller)).statusCode, (await shown(caller)).json()], [403, outReaders]);
  assert.deepEqual((await shown()).json(), { open: saved.id, model: null });
  const added = (await send(plainThreeMf())).json().model.id as string;
  assert.deepEqual((await shown()).json(), { open: saved.id, model: { id: added, kind: "3mf", current: true } });
  await store.save(saved.id, { design: { ...block(), gap: 0.4 } }, 1, "phone", new Date("2026-12-24T12:05:00.000Z"));
  assert.deepEqual((await shown("hub")).json().model, { id: added, kind: "3mf", current: false });
  await library.remove(added);
  assert.deepEqual((await shown()).json(), { open: saved.id, model: null });
  await store.setOpen(null);
  assert.deepEqual((await shown("login")).json(), { open: null, model: null });
});
