import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { createChores } from "../chores/chores.js";
import { useOff, useWhys } from "./use.js";

const env = { API_TOKEN: "a".repeat(32), JARVIS_API_TOKEN: "j".repeat(32), WALL_TOKEN: "w".repeat(32), QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", LOGIN_GUARD: "off", LOGIN_SESSIONS: "off", DEALS: "off", TRAIN_ALERTS: "off", DAILY_SUMMARY: "off", MORNING: "off", SPOTIFY: "off", SESSIONS: "off", SWITCHES: "off", TALK: "off", PROJECTOR: "off", CHORES: "on", MODES: "on", NTFY_TOPIC: "made-up-topic-0123456789", LOCKDOWN: "on" };
const hub = { authorization: `Bearer ${env.API_TOKEN}` };
const jarvis = { authorization: `Bearer ${env.JARVIS_API_TOKEN}` };
const screen = { wall_token: env.WALL_TOKEN };
const url = "/system/use";

async function realHub(t: TestContext, chores = "on") {
  const dir = await mkdtemp(join(tmpdir(), "use-app-"));
  for (const name of ["requests", "results"]) await mkdir(join(dir, name));
  const state = { mode: "normal", locked: false };
  const app = await buildApp({ logger: false, config: readConfig({ ...env, CHORES: chores }), chores: createChores({ dir: "/no-such-folder" }), restartDir: dir, opensFile: join(dir, "app-opens.json"), status: async () => ({ uptimeSeconds: 1, memoryTotalMB: 7_800, memoryAvailableMB: 2_800, diskTotalGB: 460, diskAvailableGB: 300 }), modes: { view: () => ({ mode: state.mode, since: null, until: null }), set: () => ({}) }, lockdown: { locked: () => state.locked, view: () => ({ locked: state.locked }) } } as never);
  t.after(async () => {
    await app.close();
    await rm(dir, { recursive: true, force: true });
  });
  const jobs = async () => Promise.all((await readdir(join(dir, "requests"))).filter((name) => name.endsWith(".job")).map(async (name) => (await readFile(join(dir, "requests", name), "utf8")).trim()));
  const until = async (count: number) => {
    const end = performance.now() + 20_000;
    while ((await jobs()).length < count) {
      assert.ok(performance.now() < end, "the request was never written");
      await new Promise((done) => setTimeout(done, 5));
    }
    return jobs();
  };
  return { app, state, dir, jobs, until };
}

test("the hub, the phone and Jarvis can read it, the wall can't, and a job of its own is no chore", async (t) => {
  const { app, dir, until } = await realHub(t);
  await writeFile(join(dir, "results", "disk-use.json"), JSON.stringify({ at: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"), images: null, oldImages: null, buildLeftovers: null, volumes: null, folders: [], missed: [] }));
  assert.equal((await app.inject({ url, cookies: screen })).statusCode, 401);
  assert.equal((await app.inject({ method: "POST", url: `${url}/measure`, cookies: screen, payload: { what: "memory" } })).statusCode, 401);
  for (const who of [{ headers: hub }, { headers: jarvis }, { cookies: { hub_token: env.API_TOKEN } }]) {
    const got = await app.inject({ url, ...who });
    assert.equal(got.statusCode, 200);
    assert.equal(got.headers["cache-control"], "no-store");
    assert.deepEqual([got.json().memory, got.json().disk.parts.length, got.json().measuring], [null, 1, { memory: true, disk: false }]);
  }
  assert.deepEqual(await until(1), ["memory-use"]);
  for (const job of ["memory-use", "disk-use"]) assert.equal((await app.inject({ method: "POST", url: `/chores/${job}`, headers: hub })).statusCode, 400);
  for (const payload of [{}, { what: "all" }, { what: "memory", job: "run-tests" }, ["memory"]]) assert.equal((await app.inject({ method: "POST", url: `${url}/measure`, headers: hub, payload })).statusCode, 400);
});

test("guests are told nothing, and lockdown measures nothing", async (t) => {
  const { app, state, jobs } = await realHub(t);
  const press = () => app.inject({ method: "POST", url: `${url}/measure`, headers: hub, payload: { what: "memory" } });
  state.mode = "guest";
  for (const got of [await app.inject({ url, headers: hub }), await press()]) assert.deepEqual([got.statusCode, got.json()], [409, { error: useWhys.guest }]);
  state.mode = "normal";
  state.locked = true;
  assert.equal((await press()).statusCode, 423);
  const got = await app.inject({ url, headers: hub });
  if (got.statusCode === 200) assert.equal(got.json().why.memory, useWhys.locked);
  assert.deepEqual(await jobs(), []);
});

test("with chores off it says what to switch on", async (t) => {
  const { app } = await realHub(t, "off");
  assert.deepEqual((await app.inject({ url, headers: hub })).json(), useOff);
  assert.equal((await app.inject({ method: "POST", url: `${url}/measure`, headers: hub, payload: { what: "memory" } })).statusCode, 404);
});

test("the wall's server page asks for memory alone, only while it's open, and shows what was measured", async (t) => {
  const { app, dir, jobs, until } = await realHub(t);
  const look = () => app.inject({ url: "/wall/look/server", cookies: screen });
  const open = (page: string) => app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page, by: "words" } });
  await look();
  assert.deepEqual(await jobs(), [], "not open");
  assert.equal((await open("server")).statusCode, 200);
  assert.equal((await look()).statusCode, 200);
  assert.deepEqual(await until(1), ["memory-use"]);
  await writeFile(join(dir, "results", "memory-use.json"), JSON.stringify({ at: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"), apps: [{ name: "kokoro", bytes: 900 * 1024 ** 2 }] }));
  const tab = (await look()).json().tabs.find((one: { id: string }) => one.id === "memory").body;
  assert.equal(tab.sub, "Kokoro is the hungry one.");
  assert.equal(tab.draw.bands[0].name, "Kokoro");
});
