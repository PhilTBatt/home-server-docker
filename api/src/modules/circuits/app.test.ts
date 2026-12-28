import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildApp, wallTokenRoutes } from "../../app.js";
import { readConfig } from "../../config.js";
import { createLockdown, lockdownPath } from "../lockdown/lockdown.js";
import { wallLockedOut } from "../lockdown/gate.js";
import { openReaders } from "./explain.js";
import type { Circuit } from "./model.js";
import { circuitsStore } from "./privacy.js";
import { circuitsOwn, opsCallers, phoneWrites } from "./routes.js";
import { createCircuitStore, circuitsFile } from "./store.js";

const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "off", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123", PRIVACY: "on", PRIVACY_FORGET: "on" };
const hub = { authorization: `Bearer ${fewest.API_TOKEN}` };
const jarvis = { authorization: `Bearer ${fewest.JARVIS_API_TOKEN}` };
const wall = { authorization: `Bearer ${fewest.WALL_TOKEN}` };
const phone = { hub_token: fewest.API_TOKEN };
const secretCode = "print('example secret code')";

function example(): Circuit {
  return {
    v: 1,
    board: "half",
    parts: [
      { id: "bat1", kind: "battery", at: ["tp1", "tn1"], value: 9 },
      { id: "r1", kind: "resistor", at: ["a5", "a9"], value: 330 },
      { id: "led1", kind: "led", at: ["b9", "b12"], colour: "red" },
    ],
    wires: [
      { id: "w1", from: "tp5", to: "b5", colour: "red" },
      { id: "w2", from: "c12", to: "tn3", colour: "black" },
    ],
    code: secretCode,
  };
}

async function appWith(more: Record<string, string> = {}, lockdown?: ReturnType<typeof createLockdown>) {
  const file = join(await mkdtemp(join(tmpdir(), "circuits-app-")), "circuits.json");
  const app = await buildApp({ logger: false, config: readConfig({ ...fewest, ...more }), circuitsFile: file, lockdown });
  const byHub = await app.inject({ method: "POST", url: "/circuits", headers: hub, payload: { name: "Example secret name", circuit: example() } });
  assert.deepEqual([byHub.statusCode, byHub.json()], [403, phoneWrites], "the hub's token never saves one");
  const added = await app.inject({ method: "POST", url: "/circuits", cookies: phone, payload: { name: "Example secret name", circuit: example() } });
  assert.equal(added.statusCode, 201, added.body);
  const id = added.json().circuit.id as string;
  assert.equal((await app.inject({ method: "PUT", url: "/circuits/open", cookies: phone, payload: { id } })).statusCode, 200);
  return { app, file, id };
}

test("the app with no circuits file starts, lists nothing and writes no file until something is saved", async () => {
  const file = join(await mkdtemp(join(tmpdir(), "circuits-app-")), "circuits.json");
  const app = await buildApp({ logger: false, config: readConfig(fewest), circuitsFile: file });
  assert.deepEqual((await app.inject({ url: "/circuits", headers: hub })).json().circuits, []);
  assert.deepEqual((await app.inject({ url: "/circuits/open", headers: jarvis })).json(), { open: null, numbers: null });
  await assert.rejects(readFile(file, "utf8"), { code: "ENOENT" });
  assert.equal(circuitsFile, "/data/circuits.json");
});

test("the wall's token reads nothing of a circuit, not even the running one (the wall has its own page); Jarvis's reads and changes the open one but never lists, saves or removes", async () => {
  const { app, id } = await appWith();
  assert.deepEqual([...wallTokenRoutes].filter((route) => route.includes("/circuits")), []);
  assert.equal((await app.inject({ url: "/circuits/live", cookies: { wall_token: fewest.WALL_TOKEN } })).statusCode, 401);
  const shut: [string, string, unknown?][] = [["GET", "/circuits/live"], ["GET", "/circuits"], ["GET", "/circuits/open"], ["GET", `/circuits/${id}`], ["PUT", "/circuits/live", {}], ["PUT", "/circuits/open", { id: null }], ["PUT", "/circuits/lessons", { done: [] }], ["POST", "/circuits", {}], ["PUT", `/circuits/${id}`, {}], ["POST", `/circuits/${id}/copy`], ["POST", `/circuits/${id}/ops`, { ops: [{ op: "remove", id: "r1" }] }], ["DELETE", `/circuits/${id}`]];
  for (const [method, url, payload] of shut) {
    const reply = await app.inject({ method: method as never, url, headers: wall, ...(payload === undefined ? {} : { payload: payload as object }) });
    assert.equal(reply.statusCode, 401, `${method} ${url} with the wall's token`);
    assert.doesNotMatch(reply.body, /secret/);
    assert.equal((await app.inject({ method: method as never, url, ...(payload === undefined ? {} : { payload: payload as object }) })).statusCode, 401, `${method} ${url} with no token`);
  }
  const open = await app.inject({ url: "/circuits/open", headers: jarvis });
  assert.deepEqual([open.statusCode, open.json().open.code, open.json().numbers.from], [200, secretCode, "hub"]);
  assert.equal((await app.inject({ url: "/circuits/live", headers: jarvis })).statusCode, 200);
  for (const [method, url, payload] of [["GET", "/circuits"], ["GET", `/circuits/${id}`], ["PUT", "/circuits/open", { id: null }], ["DELETE", `/circuits/${id}`], ["POST", `/circuits/${id}/copy`]] as [string, string, unknown?][]) {
    const reply = await app.inject({ method: method as never, url, headers: jarvis, ...(payload === undefined ? {} : { payload: payload as object }) });
    assert.deepEqual([reply.statusCode, reply.json()], [403, circuitsOwn], `${method} ${url} with Jarvis's token`);
  }
  const changed = await app.inject({ method: "POST", url: `/circuits/${id}/ops`, headers: jarvis, payload: { ops: [{ op: "set", id: "r1", value: 470 }] } });
  assert.deepEqual([changed.statusCode, changed.json().changed, changed.json().circuit.by], [200, ["set r1 to 470 ohms"], "jarvis"]);
  assert.equal(typeof openReaders.error, "string");
  assert.equal(typeof opsCallers.error, "string");
});

test("locked or not, the wall's token gets nothing from the running circuit", async () => {
  const lockdown = createLockdown({ file: lockdownPath(await mkdtemp(join(tmpdir(), "circuits-lock-"))) });
  await lockdown.load();
  const { app } = await appWith({ LOCKDOWN: "on" }, lockdown);
  assert.equal((await app.inject({ url: "/circuits/live", headers: wall })).statusCode, 401);
  await lockdown.lock("voice", new Date());
  const locked = await app.inject({ url: "/circuits/live", headers: wall });
  assert.notEqual(locked.statusCode, 200);
  assert.notDeepEqual(locked.json(), wallLockedOut);
});

test("saved circuits are on what the hub knows about me, and forgetting them there empties the file: circuits, the open one and the lessons", async () => {
  const { app, file } = await appWith();
  assert.equal((await app.inject({ method: "PUT", url: "/circuits/lessons", cookies: phone, payload: { done: ["first-led"] } })).statusCode, 200);
  const row = (await app.inject({ url: "/privacy", cookies: phone })).json().stores.find((one: { id: string }) => one.id === "circuits");
  assert.deepEqual([row.title, row.items, row.unit, row.forget, row.place, row.read, row.bytes > 0, typeof row.oldest], ["Your saved circuits", 1, "circuits", "yes", "disk", "ok", true, "string"]);
  assert.doesNotMatch(JSON.stringify(row), /secret/);
  assert.match(await readFile(file, "utf8"), /example secret code/);
  const forgot = await app.inject({ method: "POST", url: "/privacy/circuits/forget", cookies: phone, payload: { yes: "circuits" } });
  assert.equal(forgot.statusCode, 200, forgot.body);
  assert.equal(await readFile(file, "utf8"), '{"circuits":[],"open":null,"lessons":[]}\n');
  assert.deepEqual((await app.inject({ url: "/circuits", headers: hub })).json(), { circuits: [], open: null, lessons: [], most: 30 });
  assert.deepEqual((await app.inject({ url: "/circuits/open", headers: jarvis })).json(), { open: null, numbers: null });
  const after = (await app.inject({ url: "/privacy", cookies: phone })).json().stores.find((one: { id: string }) => one.id === "circuits");
  assert.deepEqual([after.items, after.oldest], [0, null]);
});

test("forgetting also clears a circuits file that couldn't be read, so saving works again", async () => {
  const file = join(await mkdtemp(join(tmpdir(), "circuits-app-")), "circuits.json");
  await writeFile(file, "not circuits");
  const notes: string[] = [];
  const store = createCircuitStore({ file, note: (facts) => void notes.push(String(facts.event)) });
  await assert.rejects(store.add("Example", example(), "phone", new Date()));
  const personal = circuitsStore(store, file);
  assert.equal((await personal.count(new Date())).items, null, "how many there were isn't known, so it doesn't say none");
  assert.equal(await personal.forget?.(new Date()), "forgot");
  assert.equal(await readFile(file, "utf8"), '{"circuits":[],"open":null,"lessons":[]}\n');
  assert.equal((await store.add("Example", example(), "phone", new Date())).rev, 1);
  assert.deepEqual(notes, ["bad file", "forgotten"]);
  assert.deepEqual(await store.kept(), { items: 1, oldest: (await store.list()).circuits[0].changed });
});
