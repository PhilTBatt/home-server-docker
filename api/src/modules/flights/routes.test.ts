import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import Fastify from "fastify";
import type { Caller } from "../../caller.js";
import { saveKeyBad } from "../../sent-again.js";
import { strictChecks } from "../../validation.js";
import { mostFilmBytes } from "./film.js";
import { mostCrafts } from "./flights.js";
import { changeShape, craftNotKnown, craftsFull, craftShape, flightBodyLimit, flightNotRemoved, flightsFileBad, flightsFromPhone, flightShape, flightsGuest, flightsLocked, flightsNotSaved, flightsPhone, flightsRoutes, noFilm, noSuchCraft, noSuchFlight, notAFilm, pathLost } from "./routes.js";
import { createFlightStore } from "./store.js";
import { callers, craft, draft, film, hubPage, ids, savedAt } from "./test-kit.js";

type Method = "GET" | "HEAD" | "POST" | "PUT" | "PATCH" | "DELETE";
const fromPage = { origin: hubPage, "sec-fetch-site": "same-origin" };
const id = "abcdefabcdef";

async function build(t: TestContext, options: { lines?: string[]; folder?: string; save?: (file: string, text: string) => Promise<void> } = {}) {
  const dir = await mkdtemp(join(tmpdir(), "flights-routes-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const folder = options.folder ?? join(dir, "flights");
  const mode = { guest: false, locked: false };
  const store = createFlightStore({ folder, newId: ids(), save: options.save });
  const app = Fastify({ ajv: strictChecks, ...(options.lines === undefined ? {} : { logger: { level: "info", stream: { write: (line: string) => void options.lines?.push(line) } } }) });
  app.decorateRequest("caller", "none");
  app.addHook("onRequest", async (request) => void (request.caller = (request.headers["x-test-caller"] as Caller | undefined) ?? "login"));
  await app.register(flightsRoutes, { prefix: "/flights", store, origins: [hubPage], guest: () => mode.guest, locked: () => mode.locked, now: () => savedAt });
  const ask = async (method: Method, url: string, payload?: unknown, caller: Caller = "login", headers: Record<string, string> = fromPage) => {
    const reply = await app.inject({ method, url, headers: { "x-test-caller": caller, ...(Buffer.isBuffer(payload) ? { "content-type": "application/octet-stream" } : {}), ...headers }, ...(payload === undefined ? {} : { payload: payload as object }) });
    const json = String(reply.headers["content-type"]).startsWith("application/json") && reply.body !== "";
    return { status: reply.statusCode, headers: reply.headers, body: (json ? reply.json() : null) as Record<string, any>, raw: reply.rawPayload };
  };
  return { ask, mode, store, folder };
}

const every = [
  ["GET", "/flights", undefined],
  ["GET", `/flights/${id}`, undefined],
  ["GET", `/flights/${id}/film`, undefined],
  ["POST", "/flights", draft()],
  ["PATCH", `/flights/${id}`, { note: "changed" }],
  ["PUT", `/flights/${id}/film`, film()],
  ["DELETE", `/flights/${id}`, undefined],
  ["POST", "/flights/crafts", craft()],
  ["PUT", `/flights/crafts/${id}`, craft({ note: "changed" })],
  ["DELETE", `/flights/crafts/${id}`, undefined],
] as const satisfies readonly (readonly [Method, string, unknown])[];

async function filled(t: TestContext, options: Parameters<typeof build>[1] = {}) {
  const made = await build(t, options);
  await made.store.add(draft(), savedAt, id);
  await made.store.putFilm(id, film());
  await made.store.addCraft(craft(), id);
  return made;
}

test("a flight is saved, listed without its path, read with it, changed, given a film and deleted, and nothing's left for a browser to keep", async (t) => {
  const { ask } = await build(t);
  const added = await ask("POST", "/flights", draft());
  const { path, ...row } = draft();
  const flight = added.body.flight as { id: string };
  const shown = { id: flight.id, savedAt: savedAt.toISOString(), ...row, film: null };
  assert.deepEqual([added.status, added.body, added.headers["cache-control"]], [201, { flight: { ...shown, path } }, "no-store"]);
  assert.deepEqual((await ask("GET", "/flights")).body, { crafts: [], flights: [shown] });
  assert.deepEqual((await ask("GET", `/flights/${flight.id}`)).body, { flight: { ...shown, path } });
  assert.deepEqual((await ask("PATCH", `/flights/${flight.id}`, { note: "nose up" })).body, { flight: { ...shown, note: "nose up", path } });
  const about = { frames: 2, width: 320, height: 180, bytes: film().length };
  const put = await ask("PUT", `/flights/${flight.id}/film`, film());
  assert.deepEqual([put.status, put.body], [200, { film: about }]);
  const got = await ask("GET", `/flights/${flight.id}/film`);
  assert.deepEqual([got.status, got.raw.equals(film()), got.headers["content-type"], got.headers["cache-control"], got.headers["x-content-type-options"], got.headers["content-security-policy"]], [200, true, "application/octet-stream", "private, no-store", "nosniff", "default-src 'none'; sandbox"]);
  assert.deepEqual((await ask("GET", "/flights")).body.flights[0].film, about);
  assert.deepEqual((await ask("DELETE", `/flights/${flight.id}`)).body, { deleted: flight.id });
  assert.deepEqual([(await ask("GET", `/flights/${flight.id}/film`)).body, (await ask("DELETE", `/flights/${flight.id}`)).status], [noSuchFlight, 404]);
});

test("a glider is saved, changed and deleted", async (t) => {
  const { ask } = await build(t);
  const added = await ask("POST", "/flights/crafts", craft());
  const made = added.body.craft as { id: string };
  assert.deepEqual([added.status, added.body], [201, { craft: { id: made.id, ...craft() } }]);
  assert.deepEqual((await ask("PUT", `/flights/crafts/${made.id}`, craft({ weight: 10.1 }))).body, { craft: { id: made.id, ...craft({ weight: 10.1 }) } });
  assert.deepEqual((await ask("GET", "/flights")).body.crafts, [{ id: made.id, ...craft({ weight: 10.1 }) }]);
  assert.deepEqual((await ask("DELETE", `/flights/crafts/${made.id}`)).body, { deleted: made.id });
});

test("the phone's login does it all from the hub's own page; the hub's token and Jarvis read the numbers and never the pictures; nobody else gets in", async (t) => {
  const { ask, store } = await filled(t);
  const before = await store.list();
  for (const [method, url, payload] of every) {
    for (const caller of callers) {
      if (caller === "login") continue;
      const open = (caller === "hub" || caller === "jarvis") && method === "GET" && !url.endsWith("/film");
      const reply = await ask(method, url, payload, caller, {});
      assert.deepEqual([reply.status, open ? null : reply.body], open ? [200, null] : [403, flightsPhone], `${caller} ${method} ${url}`);
      if (method === "GET") assert.equal((await ask("HEAD", url, undefined, caller, {})).status, open ? 200 : 403, `${caller} HEAD ${url}`);
    }
    if (method === "GET") continue;
    for (const headers of [{}, { origin: "https://example.com" }, { origin: hubPage, "sec-fetch-site": "cross-site" }] as Record<string, string>[]) {
      const reply = await ask(method, url, payload, "login", headers);
      assert.deepEqual([reply.status, reply.body], [403, flightsFromPhone], `${method} ${url} ${JSON.stringify(headers)}`);
    }
  }
  assert.deepEqual(await store.list(), before);
});

test("with guests here or in a lockdown every route is refused, whoever asks", async (t) => {
  const { ask, mode, store } = await filled(t);
  const before = await store.list();
  for (const [facts, status, body] of [[{ guest: true, locked: false }, 409, flightsGuest], [{ guest: true, locked: true }, 423, flightsLocked]] as const) {
    Object.assign(mode, facts);
    for (const [method, url, payload] of every) {
      const reply = await ask(method, url, payload);
      assert.deepEqual([reply.status, reply.body], [status, body], `${method} ${url}`);
    }
    assert.equal((await ask("GET", "/flights", undefined, "jarvis")).status, status);
  }
  assert.deepEqual(await store.list(), before);
});

test("what's sent is checked before anything is kept, and it says what's wrong", async (t) => {
  const { ask, store } = await filled(t);
  const before = await store.list();
  const nowhere = "ffffffffffff";
  for (const [method, url, payload, status, body] of [
    ["POST", "/flights", { ...draft(), film: null }, 400, flightShape],
    ["POST", "/flights", [], 400, flightShape],
    ["POST", "/flights", undefined, 400, flightShape],
    ["POST", "/flights/crafts", craft({ name: "" }), 400, craftShape],
    ["PUT", `/flights/crafts/${id}`, { id, ...craft() }, 400, craftShape],
    ["PUT", `/flights/crafts/${nowhere}`, craft(), 404, noSuchCraft],
    ["PUT", "/flights/crafts/x", craft(), 404, noSuchCraft],
    ["DELETE", `/flights/crafts/${nowhere}`, undefined, 404, noSuchCraft],
    ["PATCH", `/flights/${id}`, {}, 400, changeShape],
    ["PATCH", `/flights/${id}`, { note: "x", path: [] }, 400, changeShape],
    ["PATCH", `/flights/${id}`, { craftId: nowhere }, 400, craftNotKnown],
    ["PATCH", `/flights/${nowhere}`, { note: "x" }, 404, noSuchFlight],
    ["PATCH", "/flights/crafts", { note: "x" }, 404, noSuchFlight],
    ["GET", "/flights/..%2f..%2fetc", undefined, 404, noSuchFlight],
    ["GET", "/flights/crafts", undefined, 404, noSuchFlight],
    ["PUT", `/flights/${id}/film`, film().subarray(1), 400, notAFilm],
    ["PUT", `/flights/${id}/film`, { film: "words" }, 400, notAFilm],
    ["PUT", `/flights/${id}/film`, undefined, 400, notAFilm],
    ["PUT", `/flights/${nowhere}/film`, film(), 404, noSuchFlight],
  ] as const) {
    const reply = await ask(method, url, payload);
    assert.deepEqual([reply.status, reply.body], [status, body], `${method} ${url}`);
  }
  assert.equal((await ask("POST", "/flights", { ...draft(), note: "x".repeat(flightBodyLimit) })).status, 413);
  assert.equal((await ask("PUT", `/flights/${id}/film`, Buffer.alloc(mostFilmBytes + 1))).status, 413);
  assert.deepEqual(await store.list(), before);
});

test("a save the browser sends twice makes one flight and one glider, and a key of the wrong shape saves nothing", async (t) => {
  const { ask } = await build(t);
  const keyed = (key: string) => ({ ...fromPage, "save-key": key });
  for (const [url, body] of [["/flights", draft()], ["/flights/crafts", craft()]] as const) {
    const first = await ask("POST", url, body, "login", keyed("0123456789abcdef0123456789abcdef"));
    assert.deepEqual((await ask("POST", url, body, "login", keyed("0123456789abcdef0123456789abcdef"))).body, first.body);
    const bad = await ask("POST", url, body, "login", keyed("short"));
    assert.deepEqual([bad.status, bad.body], [400, saveKeyBad]);
  }
  const { crafts, flights } = (await ask("GET", "/flights")).body;
  assert.deepEqual([crafts.length, flights.length], [1, 1]);
});

test("a damaged file is a 409 that says which, a lost path says so, a full shelf too, and a full disk is a 500 that never says done", async (t) => {
  const bad = await build(t);
  await mkdir(bad.folder, { recursive: true });
  await writeFile(join(bad.folder, "flights.json"), "{ half");
  for (const [method, url, payload] of every) {
    const reply = await bad.ask(method, url, payload);
    assert.deepEqual([reply.status, reply.body], method === "GET" && url === "/flights" ? [200, { crafts: [], flights: [], damaged: true }] : [409, flightsFileBad], `${method} ${url}`);
  }
  const lost = await filled(t);
  await rm(join(lost.folder, "paths"), { recursive: true });
  const reply = await lost.ask("GET", `/flights/${id}`);
  assert.deepEqual([reply.status, reply.body], [409, pathLost]);
  for (let n = 1; n < mostCrafts; n += 1) await lost.store.addCraft(craft());
  const full = await lost.ask("POST", "/flights/crafts", craft());
  assert.deepEqual([full.status, full.body], [409, craftsFull]);
  const disk = await filled(t);
  const broken = await build(t, { folder: disk.folder, save: async () => Promise.reject(Object.assign(new Error("full"), { code: "ENOSPC" })) });
  for (const [method, url, payload] of every.filter(([method]) => method !== "GET")) {
    const said = await broken.ask(method, url, payload);
    assert.deepEqual([said.status, said.body], [500, method === "DELETE" && !url.includes("crafts") ? flightNotRemoved : flightsNotSaved], `${method} ${url}`);
  }
  assert.deepEqual((await broken.ask("GET", `/flights/${id}/film`)).body, noFilm);
});

test("the log holds ids and counts, never a name or a note", async (t) => {
  const lines: string[] = [];
  const { ask } = await filled(t, { lines });
  for (const [method, url, payload] of every) await ask(method, url, payload);
  for (const step of ["add", "change", "remove", "film", "add craft", "change craft", "remove craft"]) assert.ok(lines.some((line) => line.includes(`"step":"${step}"`)), step);
  assert.doesNotMatch(lines.join(""), /Example|flaps|changed"/);
});
