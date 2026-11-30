import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import Fastify from "fastify";
import { createMission, missionKeptMs } from "./mission.js";
import { pulledLine } from "./fixtures.test.js";
import { mission, missionOff } from "./routes.js";

test("GET /mission is a 404 saying how to switch it on while MISSION is off", async () => {
  const app = Fastify();
  app.register(mission, { prefix: "/mission" });
  const reply = await app.inject({ method: "GET", url: "/mission" });
  assert.deepEqual([reply.statusCode, reply.json()], [404, { error: "Mission control is switched off: set MISSION to on in api/.env" }]);
  assert.deepEqual(missionOff, reply.json());
});

test("GET /mission gives what the lab did, kept from the browser's cache; with no lab it says there's nothing yet", async () => {
  const app = Fastify();
  app.register(mission, { prefix: "/mission", mission: createMission({ folder: "/nowhere/mission", now: () => Date.parse("2026-12-01T07:30:00Z") }) });
  const reply = await app.inject({ method: "GET", url: "/mission" });
  assert.deepEqual([reply.statusCode, reply.headers["cache-control"], reply.json().source, reply.json().tries, reply.json().needsYou], [200, "no-store", { state: "empty", why: null }, [], []]);
});

test("the folder is read at most once a minute, and the log holds counts, the state and milliseconds only", async () => {
  const base = await mkdtemp(join(tmpdir(), "mission-kept-"));
  try {
    let clock = Date.parse("2026-12-01T07:30:00Z");
    const logs: Record<string, number | string>[] = [];
    const reader = createMission({ folder: base, now: () => clock, log: (facts) => logs.push(facts) });
    assert.equal((await reader.read()).source.state, "empty");
    await writeFile(join(base, "pulled.json"), pulledLine);
    clock += missionKeptMs - 1;
    assert.equal((await reader.read()).source.state, "empty", "kept");
    clock += 1;
    assert.equal((await reader.read()).source.state, "ok", "read again after a minute");
    assert.deepEqual(logs.at(-1), { state: "ok", tries: 0, nights: 0, skipped: 0, needs: 0, ms: 0 });
    const thrower = createMission({ folder: base, log: () => { throw new Error("log broke"); } });
    assert.equal((await thrower.read()).source.state, "ok", "a broken log never breaks the read");
  } finally {
    await rm(base, { recursive: true, force: true });
  }
});
