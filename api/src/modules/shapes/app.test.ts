import assert from "node:assert/strict";
import { mkdtemp, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp, wallTokenRoutes } from "../../app.js";
import { readConfig } from "../../config.js";
import { testPhone, testSessions } from "../auth/test-phone.js";
import type { Lockdown } from "../lockdown/lockdown.js";
import { createModes } from "../modes/modes.js";
import { slicedOf } from "../printer/test-files.js";
import { liveRig, rigEnv, worked } from "../printer/test-rig.js";
import { noShape, shapeCaching, shapeCallers, shapesGuest, shapesLocked, shapeWallReads } from "./routes.js";
import { isOutline } from "./outline.js";
import { printShapeKey, shapesFolder } from "./shapes.js";

const env = { LOGIN_SESSIONS: "on", API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123", PRIVACY: "on", LOCKDOWN: "on" };
const hub = { authorization: `Bearer ${env.API_TOKEN}` };
const jarvis = { authorization: `Bearer ${env.JARVIS_API_TOKEN}` };
const wall = { cookie: `wall_token=${env.WALL_TOKEN}` };

function boxOf(layers: number): string {
  return ["M83", "G90", ...Array.from({ length: layers }, (_, at) => ["; CHANGE_LAYER", `; Z_HEIGHT: ${((at + 1) * 0.2).toFixed(1)}`, `G1 Z${((at + 1) * 0.2).toFixed(1)}`, "; FEATURE: Outer wall", "G1 X100 Y100", "G1 X150 Y100 E2", "G1 X150 Y140 E2", "G1 X100 Y140 E2", "G1 X100 Y100 E2", "G1 X0 Y0"]).flat(), ""].join("\n");
}

test("a print started from the phone has its shape made from its own file, read by the wall and the phone and nobody else", async () => {
  assert.deepEqual([...shapeWallReads], ["GET /shapes/:key"]);
  for (const route of shapeWallReads) assert.ok(wallTokenRoutes.has(route), route);
  const dir = await mkdtemp(join(tmpdir(), "shapes-app-"));
  const rig = await liveRig("developer", { dir });
  const state = { locked: false };
  const lockdown = { load: async () => {}, locked: () => state.locked, view: () => ({ locked: state.locked }), lock: async () => ({}), undo: async () => ({}) } as unknown as Lockdown;
  const config = readConfig({ ...env, ...rigEnv });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date("2026-12-30T10:00:00.000Z"));
  const app = await buildApp({ logger: false, loginSessions: testSessions(), config, modes, printer: rig.parts, modelsDir: dir, lockdown });
  const taken = await rig.parts.receiveSliced(slicedOf([{ plate: 1, gcode: boxOf(20) }]), "Made-up box");
  assert.ok(taken.ok);
  const key = printShapeKey(taken.file.id, 1);
  const url = `/shapes/${key}`;
  const own = { origin: "https://hub.home", "sec-fetch-site": "same-origin" };
  assert.deepEqual([(await app.inject({ url, cookies: testPhone })).statusCode, (await app.inject({ url, headers: wall })).json()], [404, noShape], "a read makes nothing");
  assert.deepEqual((await readdir(dir)).includes(shapesFolder), false);
  const asked = await worked(rig, app.inject({ method: "POST", url: "/printer/start/ask", cookies: testPhone, headers: own, payload: { file: taken.file.id, plate: 1 } }));
  assert.equal(asked.statusCode, 200, asked.body);
  const started = await worked(rig, app.inject({ method: "POST", url: "/printer/start", cookies: testPhone, headers: own, payload: { challenge: asked.json().challenge } }));
  assert.equal(started.statusCode, 200, started.body);
  for (const until = performance.now() + 20_000; performance.now() < until && (await app.inject({ url, headers: wall })).statusCode === 404; ) {
    await rig.tick(1000);
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  for (const who of [{ headers: wall }, { cookies: testPhone }]) {
    const reply = await app.inject({ url, ...who });
    assert.deepEqual([reply.statusCode, reply.headers["cache-control"]], [200, shapeCaching]);
    assert.deepEqual(Object.keys(reply.json()).sort(), ["key", "outline"]);
    assert.ok(isOutline(reply.json().outline));
    assert.deepEqual(reply.json().outline.size, [500, 400, 40]);
    assert.equal((await app.inject({ url, ...who, headers: { ...who.headers, "if-none-match": String(reply.headers.etag) } })).statusCode, 304);
  }
  for (const headers of [hub, jarvis]) assert.deepEqual([(await app.inject({ url, headers })).statusCode, (await app.inject({ url, headers })).json()], [403, shapeCallers]);
  assert.equal((await app.inject({ url })).statusCode, 401);
  for (const bad of ["nope", "..%2Fpin", "p0123456789", "m0123abcd000"]) assert.equal((await app.inject({ url: `/shapes/${bad}`, headers: wall })).statusCode, 404, bad);
  assert.equal((await app.inject({ method: "POST", url: "/mode", headers: hub, payload: { mode: "guest", by: "phone" } })).statusCode, 200);
  for (const who of [{ headers: wall }, { cookies: testPhone }]) assert.deepEqual([(await app.inject({ url, ...who })).statusCode, (await app.inject({ url, ...who })).json()], [409, shapesGuest]);
  state.locked = true;
  assert.equal((await app.inject({ url, headers: wall })).statusCode, 423);
  assert.deepEqual((await app.inject({ url, cookies: testPhone })).json(), shapesLocked);
  await app.close();
});
