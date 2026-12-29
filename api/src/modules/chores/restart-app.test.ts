import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import type { BeszelRead } from "../beszel/types.js";
import { createChores } from "./chores.js";
import { restartApps, restartWhys } from "./restart.js";

const env = { API_TOKEN: "a".repeat(32), JARVIS_API_TOKEN: "j".repeat(32), WALL_TOKEN: "w".repeat(32), QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", LOGIN_GUARD: "off", LOGIN_SESSIONS: "off", DEALS: "off", TRAIN_ALERTS: "off", DAILY_SUMMARY: "off", MORNING: "off", SPOTIFY: "off", SESSIONS: "off", SWITCHES: "off", TALK: "off", PROJECTOR: "off", CHORES: "on", MODES: "on", NTFY_TOPIC: "made-up-topic-0123456789", LOCKDOWN: "on", SERVER_BESZEL: "on", BESZEL_URL: "http://beszel:8090", BESZEL_USER: "hub@example.com", BESZEL_PASSWORD: "made-up-password" };
const hub = { authorization: `Bearer ${env.API_TOKEN}` };
const jarvis = { authorization: `Bearer ${env.JARVIS_API_TOKEN}` };
const screen = { wall_token: env.WALL_TOKEN };
const nothingRuns: BeszelRead = { source: { state: "ok", why: null }, host: null, containers: [], dropped: 0, stale: 0 };
const stamp = () => new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
const mostWaitMs = 30_000;

async function until(what: string, done: () => boolean | Promise<boolean>): Promise<void> {
  const end = performance.now() + mostWaitMs;
  while (!(await done())) {
    assert.ok(performance.now() < end, `${what} didn't happen in ${mostWaitMs} ms`);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

async function realHub(t: TestContext) {
  const dir = await mkdtemp(join(tmpdir(), "restart-app-"));
  await mkdir(join(dir, "requests"));
  await mkdir(join(dir, "results"));
  await writeFile(join(dir, "results", "runner-can.json"), JSON.stringify({ at: stamp(), restart: restartApps.map((one) => one.service) }));
  const state = { mode: "normal", locked: false, ran: [] as string[], onJob: (_job: string) => undefined as void };
  const ended: string[] = [];
  const stream = {
    write(line: string) {
      const said = JSON.parse(line) as { msg?: string; restarts?: { app?: string; state?: string } };
      if (said.msg === "a restart ended") ended.push(`${said.restarts?.app} ${said.restarts?.state}`);
    },
  };
  const app = await buildApp({ logger: { stream } as never, config: readConfig(env), chores: createChores({ dir: "/no-such-folder" }), restartDir: dir, opensFile: join(dir, "app-opens.json"), beszel: { read: async () => nothingRuns }, downs: { look: async () => undefined, since: () => null }, modes: { view: () => ({ mode: state.mode, since: null, until: null }), set: () => ({}) }, lockdown: { locked: () => state.locked, view: () => ({ locked: state.locked }) } } as never);
  let stopped = false;
  const runner = (async () => {
    while (!stopped) {
      for (const name of (await readdir(join(dir, "requests"))).filter((one) => one.endsWith(".job"))) {
        const id = name.slice(0, 16);
        const job = (await readFile(join(dir, "requests", name), "utf8")).trim();
        await rename(join(dir, "requests", name), join(dir, "results", `.request-${id}`));
        state.ran.push(job);
        state.onJob(job);
        await writeFile(join(dir, "results", `${id}.json`), JSON.stringify({ id, job, startedAt: stamp(), endedAt: stamp(), timedOut: false, seconds: 1, limitSeconds: 240, state: "done", exit: 0 }));
      }
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
  })();
  t.after(async () => {
    stopped = true;
    await runner;
    await app.close();
    await rm(dir, { recursive: true, force: true });
  });
  const fix = async () => {
    assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "server", by: "words" } })).statusCode, 200);
    const page = await app.inject({ method: "GET", url: "/wall/look/server", cookies: screen });
    assert.equal(page.statusCode, 200);
    return (page.json().tabs[0].body.rows as [string, string][]).filter(([name]) => name === "To fix it, say" || name === "Restarting apps").map((row) => row.join(" "));
  };
  const tells = async (switches: Record<string, string>) => assert.equal((await app.inject({ method: "POST", url: "/wall/jarvis/switches", headers: jarvis, payload: { switches } })).statusCode, 200);
  return { app, state, ended, fix, tells };
}

test("the hub's own restarts offer a restart only once Jarvis has said his changes on the hub are on, whatever an older one says about his old switch", async (t) => {
  const { app, state, fix, tells } = await realHub(t);
  const view = (await app.inject({ method: "GET", url: "/restart", headers: hub })).json();
  assert.deepEqual([view.ready, view.why], [true, null], "the runner's list is read from the folder the app was given");
  assert.deepEqual(await fix(), [], "he hasn't told the hub anything yet");
  const notEnough: Record<string, string>[] = [{ JARVIS_VOICE: "kokoro" }, { JARVIS_HUB_ACTIONS: "off" }, { JARVIS_HUB_TOOLS: "on" }, { JARVIS_HUB_TOOLS: "on", JARVIS_HUB_ACTIONS: "off" }, { JARVIS_HUB_ACTIONS: "words" }];
  for (const switches of notEnough) {
    await tells(switches);
    assert.deepEqual(await fix(), [], JSON.stringify(switches));
  }
  await tells({ JARVIS_HUB_TOOLS: "on", JARVIS_HUB_ACTIONS: "on" });
  assert.equal((await fix()).length, 1, "a Jarvis from before the update");
  await tells({ JARVIS_HUB_ACTIONS: "on" });
  const offered = await fix();
  assert.equal(offered.length, 1);
  assert.match(offered[0] ?? "", /^To fix it, say “restart /);
  assert.deepEqual(state.ran, [], "and looking restarts nothing");
});

for (const [name, why, start] of [
  ["guests arriving", restartWhys.guest, (state: { mode: string; locked: boolean }) => void (state.mode = "guest")],
  ["a lockdown starting", restartWhys.locked, (state: { mode: string; locked: boolean }) => void (state.locked = true)],
] as const)
  test(`${name} part-way through stops the hub's own restarts before the next app`, async (t) => {
    const { app, state, ended } = await realHub(t);
    state.onJob = (job) => {
      if (job === "restart-jellyfin") start(state);
    };
    const asked = await app.inject({ method: "POST", url: "/restart", headers: hub, payload: { apps: ["jellyfin", "sonarr"] } });
    assert.equal(asked.statusCode, 200, asked.body);
    await until("both restarts ending", () => ended.length === 2);
    assert.deepEqual(ended, ["jellyfin back", "sonarr not done"]);
    assert.deepEqual(state.ran, ["restart-jellyfin"], "the second app was never asked for");
    state.mode = "normal";
    state.locked = false;
    const last = (await app.inject({ method: "GET", url: "/restart", headers: hub })).json().last as { service: string; state: string; why: string | null }[];
    assert.deepEqual(last.map((row) => [row.service, row.state, row.why]), [["jellyfin", "back", null], ["sonarr", "not done", why]]);
  });
