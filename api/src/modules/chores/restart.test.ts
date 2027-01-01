import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, readFile, rename, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { serverNodes } from "../wall/server-map.js";
import { choreJobFor, createChores, readResult } from "./chores.js";
import { restartCallers, restartOff } from "./restart-routes.js";
import { appsAsked, canAgainMs, canFirstMs, canFreshMs, canJob, canKeepMs, canLookIn, createRestarts, downNow, isRestartJob, neverRestarted, readCan, restartApps, restartJobOf, restartWaitMs, restartWhys, type DownTile } from "./restart.js";

const start = Date.parse("2026-12-20T18:00:00Z");
const stamp = (ms: number) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");
const everyApp = restartApps.map((one) => one.service);

type Runner = "new" | "old" | "gone";

async function setUp(runner: Runner = "new", options: { fails?: string[]; tiles?: readonly DownTile[]; acts?: boolean } = {}) {
  const dir = await mkdtemp(join(tmpdir(), "restarts-"));
  await mkdir(join(dir, "requests"));
  await mkdir(join(dir, "results"));
  const state = { runner, ms: start, guest: false, locked: false, ran: [] as string[] };
  const canPath = join(dir, "results", "runner-can.json");
  const pickUp = async () => {
    if (state.runner === "gone") return;
    for (const name of await readdir(join(dir, "requests"))) {
      const id = name.slice(0, 16);
      const job = (await readFile(join(dir, "requests", name), "utf8")).trim();
      await rename(join(dir, "requests", name), join(dir, "results", `.request-${id}`));
      state.ran.push(job);
      const ended = { id, job, startedAt: stamp(state.ms), endedAt: stamp(state.ms), timedOut: false, seconds: 1, limitSeconds: 240 };
      if (state.runner === "old") {
        await writeFile(join(dir, "results", `${id}.json`), JSON.stringify({ id, state: "refused", why: "that job isn't on the runner's list", endedAt: stamp(state.ms) }));
        continue;
      }
      await writeFile(canPath, JSON.stringify({ at: stamp(state.ms), restart: everyApp }));
      await writeFile(join(dir, "results", `${id}.json`), JSON.stringify({ ...ended, state: "done", exit: options.fails?.includes(job) === true ? 76 : 0 }));
    }
  };
  let count = 0;
  const lines: string[] = [];
  const restarts = createRestarts({
    chores: createChores({ dir, jobs: isRestartJob, makeId: () => (++count).toString(16).padStart(16, "0") }),
    canPath,
    actsOn: () => options.acts ?? true,
    guest: () => state.guest,
    locked: () => state.locked,
    tiles: async () => options.tiles ?? null,
    now: () => new Date(state.ms),
    sleep: async (ms) => {
      state.ms += ms;
      await pickUp();
    },
    log: { info: (fields, message) => lines.push(`${message} ${JSON.stringify(fields)}`) },
  });
  return { dir, restarts, state, lines, canPath, pickUp };
}

test("the apps that can be restarted are a fixed list, every container of the server's is on it or named as one that never is, and nothing of Jarvis's is", () => {
  assert.deepEqual(everyApp, ["homepage", "kuma", "jellyfin", "qbittorrent", "prowlarr", "sonarr", "radarr", "byparr", "seerr", "beszel", "beszel-agent"]);
  for (const ours of ["openscad", "blender", "robots"]) assert.ok((neverRestarted as readonly string[]).includes(ours), ours);
  for (const node of serverNodes.filter((one) => one.container !== undefined)) assert.notEqual(everyApp.includes(node.id), (neverRestarted as readonly string[]).includes(node.id), node.id);
  for (const id of ["api", "caddy", "adguard", ...serverNodes.filter((one) => one.group === "jarvis").map((one) => one.id)]) {
    assert.ok(!everyApp.includes(id), id);
    assert.ok(!isRestartJob(restartJobOf(id)), id);
  }
  for (const job of ["restart-", "restart-jellyfin;id", "restart-Jellyfin", "restart-jellyfin api", "xrestart-jellyfin", "restart-toString", "restart"]) assert.ok(!isRestartJob(job), job);
  assert.ok(isRestartJob("restart-jellyfin") && isRestartJob(canJob));
});

test("a restart is never a chore asked for by name, but its result can be read as one", () => {
  for (const app of everyApp) assert.ok(!choreJobFor(true, true)(restartJobOf(app)), app);
  assert.ok(!choreJobFor(true, true)(canJob));
  const id = "0123456789abcdef";
  assert.equal(readResult(id, JSON.stringify({ id, job: "restart-jellyfin", state: "done", exit: 0 }))?.job, "restart-jellyfin");
  assert.equal(readResult(id, JSON.stringify({ id, job: "restart-api", state: "done", exit: 0 }))?.job, null);
});

test("the runner's file is read strictly: only apps on the hub's list, and nothing that isn't its shape", () => {
  assert.deepEqual(readCan('{"at":"2026-12-20T18:00:00Z","restart":["jellyfin","api","caddy",5]}'), { at: start, apps: ["jellyfin"] });
  for (const text of ["", "[]", "null", "{}", '{"at":"soon","restart":[]}', '{"at":"2026-12-20T18:00:00Z"}', `{"at":"2026-12-20T18:00:00Z","restart":["${"a".repeat(3000)}"]}`]) assert.equal(readCan(text), null, text.slice(0, 40));
});

test("only a list of different apps, all of them on the list, is asked for", () => {
  assert.deepEqual(appsAsked(["sonarr", "jellyfin"])?.map((one) => one.name), ["Sonarr", "Jellyfin"]);
  for (const bad of [undefined, null, "jellyfin", [], ["api"], ["jellyfin", "adguard"], ["jellyfin", "jellyfin"], [["jellyfin"]], [5], ["Jellyfin"], ["jellyfin "], [...everyApp, "x"]]) assert.equal(appsAsked(bad), null, JSON.stringify(bad));
});

test("what's down is the tiles that show a problem: the ones on the list by name, any other beside them, and null when nothing could be read", () => {
  const tile = (id: string, state: string, line = "Not running"): DownTile => ({ id, state, line });
  assert.deepEqual(downNow([tile("qbittorrent", "problem"), tile("jellyfin", "problem", "Unhealthy"), tile("adguard", "problem"), tile("mcp", "off"), tile("sonarr", "ok"), tile("radarr", "unchecked"), tile("kuma", "warn", "Starting")]), { down: [restartApps[2], restartApps[3]], elsewhere: ["adguard"] });
  assert.deepEqual(downNow([]), { down: [], elsewhere: [] });
  assert.deepEqual(downNow(null), { down: null, elsewhere: [] });
});

test("with a runner that knows the job, two apps are restarted one after the other from one ask, and what became of each is kept for half an hour", async () => {
  const { restarts, state, lines } = await setUp();
  assert.equal(await restarts.refresh(), true);
  const asked = await restarts.ask(["jellyfin", "qbittorrent"]);
  assert.ok("apps" in asked);
  assert.deepEqual(asked.apps.map((row) => [row.name, row.state]), [["Jellyfin", "waiting"], ["qBittorrent", "waiting"]]);
  assert.deepEqual(await restarts.ask(["sonarr"]), { refused: restartWhys.going, status: 409 }, "one lot at a time");
  await restarts.settled();
  assert.deepEqual(state.ran, [canJob, "restart-jellyfin", "restart-qbittorrent"]);
  assert.deepEqual((await restarts.view()).last.map((row) => [row.service, row.state, row.why]), [["jellyfin", "back", null], ["qbittorrent", "back", null]]);
  assert.ok(lines.includes('a restart ended {"app":"jellyfin","state":"back"}'));
  state.ms += 31 * 60_000;
  assert.deepEqual((await restarts.view()).last, []);
});

test("an app that doesn't come back is said to have failed, and the next is still tried", async () => {
  const { restarts } = await setUp("new", { fails: ["restart-jellyfin"] });
  await restarts.refresh();
  await restarts.ask(["jellyfin", "sonarr"]);
  await restarts.settled();
  assert.deepEqual((await restarts.view()).last.map((row) => [row.state, row.why]), [["failed", "It didn't come back up"], ["back", null]]);
});

test("a runner too old to know the job means it isn't set up yet, nothing is offered, and nothing is asked of it but what it can do", async () => {
  const { restarts, state } = await setUp("old");
  assert.equal(await restarts.refresh(), false);
  assert.equal(restarts.canRestart(), false);
  assert.deepEqual(await restarts.ask(["jellyfin"]), { refused: restartWhys.notSetUp, status: 409 });
  assert.deepEqual(state.ran, [canJob]);
  assert.equal((await restarts.view()).why, restartWhys.notSetUp);
});

test("a new runner is noticed when a restart is asked for, or as soon as it has run by hand", async () => {
  const asked = await setUp("old");
  await asked.restarts.refresh();
  asked.state.runner = "new";
  asked.state.ms += 61_000;
  assert.ok("apps" in (await asked.restarts.ask(["jellyfin"])));
  await asked.restarts.settled();
  assert.deepEqual(asked.state.ran, [canJob, canJob, "restart-jellyfin"]);
  const byHand = await setUp("old");
  await byHand.restarts.refresh();
  byHand.state.ms += 5_000;
  await writeFile(byHand.canPath, JSON.stringify({ at: stamp(byHand.state.ms), restart: everyApp }));
  assert.equal((await byHand.restarts.view()).ready, true);
  assert.equal(byHand.restarts.canRestart(["jellyfin"]), true);
});

test("an old runner put back is found out, even with the newer one's file still there", async () => {
  const { restarts, state, canPath } = await setUp("old");
  await writeFile(canPath, JSON.stringify({ at: stamp(start - 86_400_000), restart: everyApp }));
  assert.equal(await restarts.refresh(), false);
  state.ms += 1000;
  assert.equal((await restarts.view()).ready, false);
});

test("a runner that isn't there at all is not set up either", async () => {
  const { restarts } = await setUp("gone");
  assert.equal(await restarts.refresh(), false);
  assert.equal(restarts.setUp(), false);
});

test("canRestart is true only when all of it holds: the runner, Jarvis's switches, no guests, no lockdown, and every app that's down on the list", async () => {
  const { restarts, state } = await setUp();
  assert.equal(restarts.canRestart(["jellyfin"]), false, "not before the runner has been heard from");
  await restarts.refresh();
  assert.equal(restarts.canRestart(), true);
  assert.equal(restarts.canRestart(["jellyfin", "sonarr"]), true);
  assert.equal(restarts.canRestart(["jellyfin", "adguard"]), false);
  assert.equal(restarts.canRestart([]), false);
  state.guest = true;
  assert.equal(restarts.canRestart(["jellyfin"]), false);
  state.guest = false;
  state.locked = true;
  assert.equal(restarts.canRestart(["jellyfin"]), false);
  const quiet = await setUp("new", { acts: false });
  await quiet.restarts.refresh();
  assert.equal(quiet.restarts.canRestart(["jellyfin"]), false);
});

test("guests or a lockdown refuse a restart, and stop the ones still waiting part-way through", async () => {
  for (const [key, why, status] of [["guest", restartWhys.guest, 409], ["locked", restartWhys.locked, 423]] as const) {
    const { restarts, state } = await setUp();
    await restarts.refresh();
    state[key] = true;
    assert.deepEqual(await restarts.ask(["jellyfin"]), { refused: why, status });
    state[key] = false;
    await restarts.ask(["jellyfin", "sonarr"]);
    const giveUpAt = performance.now() + 20_000;
    while (!state.ran.includes("restart-jellyfin") && performance.now() < giveUpAt) await new Promise((done) => setImmediate(done));
    assert.ok(state.ran.includes("restart-jellyfin"), `${key}: the first restart was never asked for`);
    state[key] = true;
    await restarts.settled();
    assert.deepEqual(state.ran, [canJob, "restart-jellyfin"], key);
    state[key] = false;
    assert.deepEqual((await restarts.view()).last.at(-1)?.why, why);
  }
});

const env = { API_TOKEN: "a".repeat(32), JARVIS_API_TOKEN: "j".repeat(32), WALL_TOKEN: "w".repeat(32), QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", LOGIN_GUARD: "off", LOGIN_SESSIONS: "off", DEALS: "off", TRAIN_ALERTS: "off", DAILY_SUMMARY: "off", MORNING: "off", SPOTIFY: "off", SESSIONS: "off", SWITCHES: "off", TALK: "off", PROJECTOR: "off", CHORES: "on" };
const hub = { authorization: `Bearer ${"a".repeat(32)}` };
const jarvis = { authorization: `Bearer ${"j".repeat(32)}` };
const wall = { authorization: `Bearer ${"w".repeat(32)}` };

async function app(over: Record<string, string> = {}, more: Record<string, unknown> = {}) {
  const { restarts, state } = await setUp();
  await restarts.refresh();
  const built = await buildApp({ logger: false, config: readConfig({ ...env, ...over }), chores: createChores({ dir: "/no-such-folder" }), restarts, ...more } as never);
  return { built, restarts, state };
}

test("the restart route takes the hub's token and Jarvis's only: never the wall's, by header or cookie, nobody's, or the phone's login", async () => {
  const { built, restarts, state } = await app();
  for (const method of ["GET", "POST"] as const) {
    const payload = method === "POST" ? { payload: { apps: ["jellyfin"] } } : {};
    assert.equal((await built.inject({ method, url: "/restart", ...payload })).statusCode, 401);
    assert.equal((await built.inject({ method, url: "/restart", headers: wall, ...payload })).statusCode, 401);
    assert.equal((await built.inject({ method, url: "/restart", cookies: { wall_token: env.WALL_TOKEN }, ...payload })).statusCode, 401);
    const phone = await built.inject({ method, url: "/restart", cookies: { hub_token: env.API_TOKEN }, headers: { origin: "http://hub.home", "sec-fetch-site": "same-origin" }, ...payload });
    assert.deepEqual([phone.statusCode, phone.json()], [403, restartCallers]);
  }
  assert.deepEqual(state.ran, [canJob]);
  for (const payload of [{}, { apps: ["api"] }, { apps: ["jellyfin"], force: true }, { apps: "jellyfin" }, { app: "jellyfin" }]) assert.equal((await built.inject({ method: "POST", url: "/restart", headers: jarvis, payload })).statusCode, 400, JSON.stringify(payload));
  const asked = await built.inject({ method: "POST", url: "/restart", headers: jarvis, payload: { apps: ["jellyfin"] } });
  assert.equal(asked.statusCode, 200);
  await restarts.settled();
  assert.deepEqual(state.ran, [canJob, "restart-jellyfin"]);
  assert.equal((await built.inject({ method: "GET", url: "/restart", headers: hub })).json().last[0].state, "back");
  for (const job of ["restart-jellyfin", canJob]) assert.equal((await built.inject({ method: "POST", url: `/chores/${job}`, headers: hub })).statusCode, 400, "never by its chore's name");
  await built.close();
});

test("guest mode and a lockdown refuse it at the route, and with CHORES off it's a 404 that says so", async () => {
  const guests = await app({}, { modes: { view: () => ({ mode: "guest", since: null, until: null }) } });
  for (const method of ["GET", "POST"] as const) assert.equal((await guests.built.inject({ method, url: "/restart", headers: jarvis, ...(method === "POST" ? { payload: { apps: ["jellyfin"] } } : {}) })).statusCode, 409);
  await guests.built.close();
  const locked = await app({ LOCKDOWN: "on" }, { lockdown: { locked: () => true, view: () => ({ locked: true }) } });
  const shut = await locked.built.inject({ method: "POST", url: "/restart", headers: jarvis, payload: { apps: ["jellyfin"] } });
  assert.deepEqual([shut.statusCode, shut.json()], [423, { error: restartWhys.locked }]);
  await locked.built.close();
  const off = await app({ CHORES: "off" });
  assert.deepEqual([(await off.built.inject({ method: "GET", url: "/restart", headers: hub })).json(), (await off.built.inject({ method: "POST", url: "/restart", headers: hub, payload: { apps: ["jellyfin"] } })).json()], [restartOff, restartOff]);
  await off.built.close();
});

test("a runner that knows some of the apps is never asked for one it doesn't", async () => {
  const { restarts, state, canPath } = await setUp("gone");
  await writeFile(canPath, JSON.stringify({ at: stamp(start), restart: ["jellyfin"] }));
  assert.deepEqual(await restarts.ask(["jellyfin", "sonarr"]), { refused: restartWhys.notSetUp, status: 409 });
  assert.deepEqual([restarts.canRestart(["jellyfin"]), restarts.canRestart(["jellyfin", "sonarr"]), state.ran], [true, false, []]);
});

test("a runner's file more than a day old counts as not set up, until a runner that's alive writes a new one", async () => {
  const { restarts, state, pickUp } = await setUp();
  assert.equal(await restarts.refresh(), true);
  state.runner = "gone";
  state.ms += canFreshMs - 60_000;
  assert.deepEqual([restarts.setUp(), restarts.canRestart(["jellyfin"])], [true, true]);
  state.ms += 2 * 60_000;
  assert.deepEqual([restarts.setUp(), restarts.canRestart(["jellyfin"])], [false, false]);
  const view = await restarts.view();
  assert.deepEqual([view.ready, view.why], [false, restartWhys.notSetUp]);
  assert.deepEqual(await restarts.ask(["jellyfin"]), { refused: restartWhys.notSetUp, status: 409 });
  assert.ok(!state.ran.includes("restart-jellyfin"));
  state.runner = "new";
  state.ms += 2 * 60_000;
  await pickUp();
  assert.equal(await restarts.refresh(), true);
  assert.equal(restarts.canRestart(["jellyfin"]), true);
});

test("the hub keeps asking what the runner can do while it's set up, often enough that a live runner's file is never a day old", () => {
  assert.deepEqual([0, 1, 2, 3, 4, 9].map(canLookIn), [canFirstMs, ...canAgainMs, canAgainMs[2], canAgainMs[2]]);
  assert.equal(canLookIn(-1), canKeepMs);
  assert.ok(canKeepMs * 3 < canFreshMs);
});

test("when the runner never answers the first app, the rest are not done at once, never seven minutes each", async () => {
  const { restarts, state } = await setUp();
  await restarts.refresh();
  state.runner = "gone";
  const from = state.ms;
  await restarts.ask(["jellyfin", "sonarr", "radarr"]);
  await restarts.settled();
  assert.deepEqual((await restarts.view()).last.map((row) => [row.service, row.state, row.why]), [["jellyfin", "failed", restartWhys.slow], ["sonarr", "not done", restartWhys.afterSlow], ["radarr", "not done", restartWhys.afterSlow]]);
  assert.ok(state.ms - from < restartWaitMs + 60_000, `${state.ms - from} ms`);
  assert.equal((await restarts.view()).last.every((row) => row.endedAt !== null), true);
});
