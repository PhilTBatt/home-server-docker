import assert from "node:assert/strict";
import { mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import Fastify from "fastify";
import { buildApp } from "../../app.js";
import { readConfig, switchKeys } from "../../config.js";
import { createRoutines, mostRoutines, readRoutineAsk, readRoutineFile, routineBadId, routineFileBad, routineMissing, routineRoutes, routinesGuest, routinesOff, routineShape, sameName, type Routines } from "./routines.js";

const at = new Date("2026-12-08T12:00:00.000Z");

function memory(makeIds: string[] = ["0a1b2c3d", "1a1b2c3d", "2a1b2c3d"]) {
  const writes: string[] = [];
  const ids = [...makeIds];
  const routines = createRoutines({ file: "/nowhere/routines.json", save: async (_file, text) => void writes.push(text), makeId: () => ids.shift() ?? "ffffffff" });
  return { routines, writes };
}

test("a routine is a name of 2 to 40 characters and 1 to 5 steps of 2 to 100, with nothing else, tidied of hidden characters and extra spaces", () => {
  assert.deepEqual(readRoutineAsk({ name: " I'm  off ", steps: ["I'm up", "keep the trains up"] }), { name: "I'm off", steps: ["I'm up", "keep the trains up"] });
  for (const body of [{ name: "x", steps: ["ok"] }, { name: "fine", steps: [] }, { name: "fine", steps: ["a"] }, { name: "fine", steps: Array(6).fill("ok go") }, { name: "fine", steps: "ok go" }, { name: "fine", steps: ["ok"], extra: 1 }, { name: "y".repeat(41), steps: ["ok"] }, null, []]) assert.equal(readRoutineAsk(body), null, JSON.stringify(body));
  assert.equal(sameName("I'm off!", "im OFF"), false);
  assert.equal(sameName("I'm off!", "i'm  OFF"), true);
});

test("saving keeps a routine with an id, replaces one with the same name instead of adding another, and stops at the most", async () => {
  const { routines, writes } = memory();
  const first = await routines.save({ name: "I'm off", steps: ["I'm up"] }, at);
  assert.deepEqual(first, { saved: "new", routine: { id: "0a1b2c3d", name: "I'm off", steps: ["I'm up"], createdAt: "2026-12-08T12:00:00.000Z" } });
  const again = await routines.save({ name: "i'm OFF", steps: ["I'm up", "standby"] }, at);
  assert.deepEqual([("saved" in again && again.saved), ("routine" in again && again.routine.id)], ["replaced", "0a1b2c3d"]);
  assert.equal((await routines.view()).routines.length, 1);
  assert.equal(JSON.parse(writes.at(-1) ?? "").routines[0].steps.length, 2);
  const many = memory(Array.from({ length: 30 }, (_, index) => index.toString(16).padStart(8, "0")));
  for (let index = 0; index < mostRoutines; index++) await many.routines.save({ name: `Routine ${index}`, steps: ["ok go"] }, at);
  assert.deepEqual(await many.routines.save({ name: "One more", steps: ["ok go"] }, at), { refused: "20 routines are already saved, the most at once: remove one first" });
});

test("the file is read once, kept as JSON with mode 600's atomic save, and a bad file stops saving until it's fixed", async () => {
  const dir = await mkdtemp(join(tmpdir(), "routines-"));
  const file = join(dir, "routines.json");
  const kept = createRoutines({ file });
  await kept.save({ name: "Bedtime", steps: ["bedtime mode"] }, at);
  assert.equal(readRoutineFile(await readFile(file, "utf8"))?.[0].name, "Bedtime");
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  await writeFile(file, '{"routines":[]}\n');
  assert.deepEqual((await kept.view()).routines.map((one) => one.name), ["Bedtime"], "read once: a change on disk isn't seen until the API starts again");
  await writeFile(file, "{not json");
  const broken = createRoutines({ file });
  assert.deepEqual((await broken.view()).routines, []);
  await assert.rejects(broken.save({ name: "Bedtime", steps: ["bedtime mode"] }, at), /bad/);
  for (const text of ['{"routines":[{"id":"bad","name":"x y","steps":["ok go"],"createdAt":"2026-12-08T12:00:00.000Z"}]}', '{"routines":{}}', `{"routines":[${Array(21).fill('{"id":"0a1b2c3d","name":"x y","steps":["ok go"],"createdAt":"2026-12-08T12:00:00.000Z"}').join(",")}]}`]) assert.equal(readRoutineFile(text), null, text.slice(0, 60));
});

test("the routes list, save and remove routines with no-store, and are a 404 while ROUTINES is off and a 403 in guest mode", async () => {
  const build = (store: Routines | undefined, guest = false) => {
    const app = Fastify();
    app.register(routineRoutes, { prefix: "/routines", routines: store, guest: () => guest, now: () => at });
    return app;
  };
  const { routines } = memory();
  const app = build(routines);
  const saved = await app.inject({ method: "POST", url: "/routines", payload: { name: "I'm off", steps: ["I'm up", "keep the trains up"] } });
  assert.deepEqual([saved.statusCode, saved.json().routine.id], [201, "0a1b2c3d"]);
  const listed = await app.inject({ method: "GET", url: "/routines" });
  assert.deepEqual([listed.statusCode, listed.headers["cache-control"], listed.json().most, listed.json().mostSteps, listed.json().routines.length], [200, "no-store", 20, 5, 1]);
  const bad = await app.inject({ method: "POST", url: "/routines", payload: { name: "x", steps: [] } });
  assert.deepEqual([bad.statusCode, bad.json()], [400, routineShape]);
  for (const [url, code, body] of [["/routines/nope", 400, routineBadId], ["/routines/ffffffff", 404, routineMissing]] as const) {
    const response = await app.inject({ method: "DELETE", url });
    assert.deepEqual([response.statusCode, response.json()], [code, body]);
  }
  const removed = await app.inject({ method: "DELETE", url: "/routines/0a1b2c3d" });
  assert.deepEqual([removed.statusCode, removed.json().removed.name], [200, "I'm off"]);
  for (const [store, guest, code, body] of [[undefined, false, 404, routinesOff], [routines, true, 403, routinesGuest]] as const) {
    const response = await build(store, guest).inject({ method: "GET", url: "/routines" });
    assert.deepEqual([response.statusCode, response.json()], [code, body]);
  }
  assert.ok(routineFileBad.error.includes("/data/routines.json"));
});

test("ROUTINES is off unless set, and only on or off", () => {
  const base = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", LOGIN_GUARD: "off", ...Object.fromEntries(Object.values(switchKeys).map((name) => [name, "off"])), NTFY_TOPIC: "test-topic-0000" };
  assert.equal(readConfig(base).routines, undefined);
  assert.deepEqual(readConfig({ ...base, ROUTINES: "on" }).routines, { on: true });
  assert.throws(() => readConfig({ ...base, ROUTINES: "yes" }), /ROUTINES/);
});

test("the phone page's features say routines only with ROUTINES on, whether or not PHRASES is", async () => {
  const env: Record<string, string> = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "k", JELLYFIN_API_KEY: "k", LOGIN_GUARD: "off" };
  for (const key of Object.values(switchKeys)) env[key] ??= "off";
  const hub = { authorization: `Bearer ${env.API_TOKEN}` };
  const features = async (more: Record<string, string>) => {
    const app = await buildApp({ logger: false, config: readConfig({ ...env, ...more }), routines: memory().routines });
    const reply = (await app.inject({ method: "GET", url: "/system/features", headers: hub })).json();
    await app.close();
    return { routines: reply.routines, phrases: reply.phrases, has: "routines" in reply };
  };
  assert.deepEqual(await features({ ROUTINES: "on" }), { routines: true, phrases: undefined, has: true });
  assert.deepEqual(await features({ ROUTINES: "on", PHRASES: "on" }), { routines: true, phrases: true, has: true });
  assert.deepEqual(await features({ PHRASES: "on" }), { routines: undefined, phrases: true, has: false });
  assert.deepEqual(await features({}), { routines: undefined, phrases: undefined, has: false });
});

test("a full list of the longest routines is read back after a restart, in the widest letters too", async () => {
  for (const letter of ["x", "\u00e9", "\u20ac", "\u{1F600}", '"']) {
    const file = join(await mkdtemp(join(tmpdir(), "routines-full-")), "routines.json");
    const routines = createRoutines({ file });
    for (let i = 0; i < mostRoutines; i++) {
      const asked = readRoutineAsk({ name: `${String(i).padStart(2, "0")}${letter.repeat(38)}`, steps: Array(5).fill(letter.repeat(100)) });
      assert.ok(asked !== null);
      assert.ok("saved" in (await routines.save(asked, at)));
    }
    assert.deepEqual((await createRoutines({ file }).view()).routines, (await routines.view()).routines, letter);
    assert.equal((await createRoutines({ file }).view()).routines.length, mostRoutines);
  }
});
