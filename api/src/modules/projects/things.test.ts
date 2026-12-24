import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import Fastify from "fastify";
import { buildApp } from "../../app.js";
import { testPhone, testSessions } from "../auth/test-phone.js";
import { createCircuitStore } from "../circuits/store.js";
import { readConfig } from "../../config.js";
import type { Lockdown } from "../lockdown/lockdown.js";
import { createModelLibrary } from "../modellibrary/library.js";
import { createModes } from "../modes/modes.js";
import { lastCallers, lastLocked, lastRoutes, lastWorkedOn, newestFirst, printThing, thingKinds, thingsOf, workedOnKinds, type Thing, type ThingReads } from "./things.js";

const fewest = { LOGIN_SESSIONS: "on", API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123" };
const at = (minute: number) => `2026-12-24T10:${String(minute).padStart(2, "0")}:00.000Z`;
const thing = (id: string, minute: number, more: Partial<Thing> = {}): Thing => ({ id, name: `Thing ${id}`, changed: at(minute), ...more });

test("what was last worked on is the newest change of any circuit, build, design, robot, model or print, and a print that's running comes before them all", async () => {
  const reads: ThingReads = { circuit: async () => [thing("c1", 5), thing("c2", 30)], pc: async () => [thing("p1", 20)], model: async () => [thing("m1", 29)], design: async () => [thing("d1", 31)] };
  assert.deepEqual(await lastWorkedOn(reads), { kind: "design", id: "d1", name: "Thing d1", changed: at(31) });
  assert.deepEqual(await lastWorkedOn({ ...reads, print: async () => [thing("a1", 40), thing("a2", 1, { now: true })] }), { kind: "print", id: "a2", name: "Thing a2", changed: at(1), now: true });
  assert.equal(await lastWorkedOn({}), null);
});

test("adding to the print list, a log entry or code on GitHub isn't something to carry on with", async () => {
  assert.deepEqual(thingKinds.filter((kind) => !workedOnKinds.includes(kind)), ["to-print", "log", "repo"]);
  assert.equal(await lastWorkedOn({ "to-print": async () => [thing("t1", 50)], log: async () => [thing("l1", 51)], repo: async () => [thing("o/r", 52)] }), null);
});

test("one list that can't be read leaves the others standing, and nothing but the id, the name, the time and whether it's going now gets out", async () => {
  const reads: ThingReads = { circuit: async () => { throw new Error("bad file"); }, pc: async () => [{ ...thing("p1", 3), by: "phone", rev: 4 } as Thing] };
  assert.equal(await thingsOf(reads, "circuit"), null);
  assert.equal(await thingsOf(reads, "robot"), null);
  assert.deepEqual(await lastWorkedOn(reads), { kind: "pc", id: "p1", name: "Thing p1", changed: at(3) });
});

test("a thing with no name, an id that isn't one or a time that isn't one is left out, and a long name is cut whole", async () => {
  const reads: ThingReads = { model: async () => [thing("ok", 1, { name: ` ${"n".repeat(79)}\u{1F468}‍\u{1F469} ` }), thing("../up", 2), thing("UP", 3), thing("x", 4, { name: "  " }), thing("y", 5, { changed: "soon" })] };
  assert.deepEqual((await thingsOf(reads, "model"))?.map((one) => [one.id, one.name]), [["ok", "n".repeat(79)]]);
});

test("a print is as old as its end, or its start while it's going or was never seen to end", () => {
  const record = { id: "aabbccddeeff", title: null, name: null, startedAt: at(1), endedAt: at(9), result: "finished" as const };
  assert.deepEqual(printThing(record), { id: "aabbccddeeff", name: "A print", changed: at(9) });
  assert.deepEqual(printThing({ ...record, title: "Cable clip", name: "clip", endedAt: null, result: "running" }), { id: "aabbccddeeff", name: "Cable clip", changed: at(1), now: true });
  assert.equal(printThing({ ...record, name: "clip", endedAt: null, result: "unknown" }).changed, at(1));
  assert.deepEqual(newestFirst([thing("a", 1), thing("b", 2), thing("c", 0, { now: true })]).map((one) => one.id), ["c", "b", "a"]);
});

test("GET /projects/last says it from the real stores to the phone, the hub and Jarvis, never the wall, names nothing with guests here, and is shut while the hub's locked down", async () => {
  const dir = await mkdtemp(join(tmpdir(), "things-"));
  const config = readConfig({ ...fewest, LOCKDOWN: "on" });
  let locked = false;
  const lockdown = { locked: () => locked, view: () => ({}) } as unknown as Lockdown;
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date(at(0)));
  const circuits = createCircuitStore({ file: join(dir, "circuits.json") });
  const library = createModelLibrary({ dir });
  const app = await buildApp({ logger: false, loginSessions: testSessions(), config, modes, lockdown, circuits, modelLibrary: library, pcFile: join(dir, "pc.json"), workshopLogDir: dir, printListFile: join(dir, "print-list.json") });
  const read = (more: object = { cookies: testPhone }) => app.inject({ url: "/projects/last", ...more });
  assert.deepEqual((await read()).json(), { guest: false, last: null });
  const { circuit } = (await circuits.add("Night light", { v: 1, board: "half", parts: [], wires: [], code: null } as never, "phone", new Date("2026-01-05T10:00:00.000Z"))) as { circuit: unknown };
  assert.ok(circuit !== undefined);
  assert.deepEqual((await read()).json().last, { kind: "circuit", id: (await circuits.list()).circuits[0]?.id, name: "Night light", changed: "2026-01-05T10:00:00.000Z" });
  const solid = Buffer.from("solid x\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 1 0 0\nvertex 0 1 0\nendloop\nendfacet\nendsolid x\n");
  const model = await library.add(solid, "hook.stl", { origin: "own", title: "Hook" });
  assert.deepEqual((await read()).json().last, { kind: "model", id: model.id, name: "Hook", changed: model.added });
  const bearer = (token: string) => ({ headers: { authorization: `Bearer ${token}` } });
  for (const token of [fewest.API_TOKEN, fewest.JARVIS_API_TOKEN]) assert.equal((await read(bearer(token))).statusCode, 200);
  for (const shut of [{}, { headers: { cookie: `wall_token=${fewest.WALL_TOKEN}` } }, bearer(fewest.WALL_TOKEN)]) assert.ok([401, 403].includes((await read(shut)).statusCode));
  assert.match(lastCallers.error, /never by the wall/);
  await modes.set({ mode: "guest", until: null, by: "phone" }, new Date());
  assert.deepEqual((await read()).json(), { guest: true, last: null });
  await modes.set({ mode: "normal", until: null, by: "phone" }, new Date());
  locked = true;
  assert.deepEqual([(await read()).statusCode, (await read()).json()], [423, lastLocked]);
  await app.close();
});

test("the routes refuse the wall and anyone they don't know by themselves, whatever let the request through", async () => {
  for (const caller of ["wall", "none"] as const) {
    const app = Fastify();
    app.decorateRequest("caller", caller);
    await app.register(lastRoutes, { prefix: "/projects", reads: {}, guest: () => false, locked: () => false });
    const reply = await app.inject({ url: "/projects/last" });
    assert.deepEqual([reply.statusCode, reply.json()], [403, lastCallers]);
    await app.close();
  }
});
