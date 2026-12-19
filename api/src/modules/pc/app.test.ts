import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildApp, wallTokenRoutes } from "../../app.js";
import { readConfig } from "../../config.js";
import { openReaders } from "./explain.js";
import { nullFacts, type Build } from "./model.js";
import { opsCallers, pcOwn, phoneWrites } from "./routes.js";
import { pcFile } from "./store.js";

const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "off", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123", PRIVACY: "on", PRIVACY_FORGET: "on" };
const hub = { authorization: `Bearer ${fewest.API_TOKEN}` };
const jarvis = { authorization: `Bearer ${fewest.JARVIS_API_TOKEN}` };
const wall = { authorization: `Bearer ${fewest.WALL_TOKEN}` };
const phone = { hub_token: fewest.API_TOKEN };

function example(): Build {
  return {
    v: 1,
    parts: [
      { id: "board1", kind: "board", name: "Example secret board", ref: null, guess: false, have: "need", paid: null, at: null, facts: { ...nullFacts("board"), socket: "AM4" } },
      { id: "cpu1", kind: "cpu", name: "Example secret CPU", ref: null, guess: false, have: "bought", paid: 8999, at: "socket", facts: { ...nullFacts("cpu"), socket: "AM4" } },
    ],
    plugs: [],
    standoffs: false,
    budget: 40000,
  };
}

async function appWith() {
  const file = join(await mkdtemp(join(tmpdir(), "pc-app-")), "pc.json");
  const app = await buildApp({ logger: false, config: readConfig(fewest), pcFile: file });
  const byHub = await app.inject({ method: "POST", url: "/pc", headers: hub, payload: { name: "Example secret name", build: example() } });
  assert.deepEqual([byHub.statusCode, byHub.json()], [403, phoneWrites], "the hub's token never saves one");
  const added = await app.inject({ method: "POST", url: "/pc", cookies: phone, payload: { name: "Example secret name", build: example() } });
  assert.equal(added.statusCode, 201, added.body);
  const id = added.json().build.id as string;
  assert.equal((await app.inject({ method: "PUT", url: "/pc/open", cookies: phone, payload: { id } })).statusCode, 200);
  return { app, file, id };
}

test("the app with no PC builds file starts, lists nothing and writes no file until something is saved", async () => {
  const file = join(await mkdtemp(join(tmpdir(), "pc-app-")), "pc.json");
  const app = await buildApp({ logger: false, config: readConfig(fewest), pcFile: file });
  assert.deepEqual((await app.inject({ url: "/pc", headers: hub })).json().builds, []);
  assert.deepEqual((await app.inject({ url: "/pc/open", headers: jarvis })).json(), { open: null, checks: null, power: null });
  await assert.rejects(readFile(file, "utf8"), { code: "ENOENT" });
  assert.equal(pcFile, "/data/pc.json");
});

test("the wall's token reads nothing of a build; Jarvis's reads and changes the open one but never lists, saves or removes", async () => {
  const { app, id } = await appWith();
  assert.deepEqual([...wallTokenRoutes].filter((route) => route.includes("/pc")), []);
  const shut: [string, string, unknown?][] = [["GET", "/pc"], ["GET", "/pc/open"], ["GET", `/pc/${id}`], ["PUT", "/pc/open", { id: null }], ["PUT", "/pc/lessons", { done: [] }], ["POST", "/pc", {}], ["PUT", `/pc/${id}`, {}], ["POST", `/pc/${id}/copy`], ["POST", `/pc/${id}/ops`, { ops: [{ op: "remove", id: "cpu1" }] }], ["DELETE", `/pc/${id}`]];
  for (const [method, url, payload] of shut) {
    const reply = await app.inject({ method: method as never, url, headers: wall, ...(payload === undefined ? {} : { payload: payload as object }) });
    assert.equal(reply.statusCode, 401, `${method} ${url} with the wall's token`);
    assert.doesNotMatch(reply.body, /secret/);
    assert.equal((await app.inject({ method: method as never, url, ...(payload === undefined ? {} : { payload: payload as object }) })).statusCode, 401, `${method} ${url} with no token`);
  }
  const open = await app.inject({ url: "/pc/open", headers: jarvis });
  assert.deepEqual([open.statusCode, open.json().open.parts[1].name, open.json().checks[0].rule, open.headers["cache-control"]], [200, "Example secret CPU", "socket", "no-store"]);
  for (const [method, url, payload] of [["GET", "/pc"], ["GET", `/pc/${id}`], ["PUT", "/pc/open", { id: null }], ["DELETE", `/pc/${id}`], ["POST", `/pc/${id}/copy`]] as [string, string, unknown?][]) {
    const reply = await app.inject({ method: method as never, url, headers: jarvis, ...(payload === undefined ? {} : { payload: payload as object }) });
    assert.deepEqual([reply.statusCode, reply.json()], [403, pcOwn], `${method} ${url} with Jarvis's token`);
  }
  const changed = await app.inject({ method: "POST", url: `/pc/${id}/ops`, headers: jarvis, payload: { ops: [{ op: "set", id: "cpu1", fact: "watts", value: 88 }] } });
  assert.deepEqual([changed.statusCode, changed.json().changed, changed.json().build.by], [200, ["set cpu1's power to 88 W"], "jarvis"]);
  assert.equal(typeof openReaders.error, "string");
  assert.equal(typeof opsCallers.error, "string");
});

test("saved builds are on what the hub knows about me, and forgetting them there empties the file: builds, the open one and the lessons", async () => {
  const { app, file } = await appWith();
  assert.equal((await app.inject({ method: "PUT", url: "/pc/lessons", cookies: phone, payload: { done: ["first-boot"] } })).statusCode, 200);
  const row = (await app.inject({ url: "/privacy", cookies: phone })).json().stores.find((one: { id: string }) => one.id === "pc");
  assert.deepEqual([row.title, row.items, row.unit, row.forget, row.place, row.read, row.bytes > 0, typeof row.oldest], ["Your saved PC builds", 1, "builds", "yes", "disk", "ok", true, "string"]);
  assert.doesNotMatch(JSON.stringify(row), /secret/);
  assert.match(await readFile(file, "utf8"), /Example secret CPU/);
  const forgot = await app.inject({ method: "POST", url: "/privacy/pc/forget", cookies: phone, payload: { yes: "pc" } });
  assert.equal(forgot.statusCode, 200, forgot.body);
  assert.equal(await readFile(file, "utf8"), '{"builds":[],"open":null,"lessons":[]}\n');
  assert.deepEqual((await app.inject({ url: "/pc", headers: hub })).json(), { builds: [], open: null, lessons: [], most: 30 });
  assert.deepEqual((await app.inject({ url: "/pc/open", headers: jarvis })).json(), { open: null, checks: null, power: null });
});
