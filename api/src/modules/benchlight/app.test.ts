import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import Fastify from "fastify";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { sessionsOn, testPhone, testPhoneCookie, testSessions } from "../auth/test-phone.js";
import { createLockdown, lockdownPath } from "../lockdown/lockdown.js";
import { createModes } from "../modes/modes.js";
import { benchCameraOff } from "../benchcam/routes.js";
import { lightFromPage, lightGuest, lightLocked, lightRoutes, screenShape, showShape, shownShape } from "./routes.js";

const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "off", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123" };
const own = { origin: "https://hub.home", "sec-fetch-site": "same-origin" };
const size = { width: 1920, height: 1080 };
const first = "screen-one";
const dot = { kind: "dot", x: 0.5, y: 0.5, r: 0.02 };
const every: [string, object][] = [["/benchlight/screen", { id: first, ...size, seen: 0 }], ["/benchlight/show", { show: dot }], ["/benchlight/shown", { seq: 0 }]];
const apps: { close(): Promise<unknown> }[] = [];
after(async () => {
  for (const app of apps) await app.close();
});

async function made(settings: Record<string, string> = {}) {
  const config = readConfig({ ...fewest, ...sessionsOn, MODES: "on", LOCKDOWN: "on", BENCH_CAMERA: "on", ...settings });
  const folder = await mkdtemp(join(tmpdir(), "bench-light-"));
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date());
  const lockdown = createLockdown({ file: lockdownPath(folder) });
  await lockdown.load();
  const app = await buildApp({ logger: false, config, modes, lockdown, circuitsFile: join(folder, "circuits.json"), benchBuildsFile: join(folder, "builds.json"), benchLooksFile: join(folder, "looks.json"), workshopLogDir: folder, loginSessions: testSessions() });
  apps.push(app);
  const send = (url: string, payload: object, who: object = { headers: own, cookies: testPhone }) => app.inject({ method: "POST", url, payload, ...who });
  const screen = (seen = 0, id = first) => send("/benchlight/screen", { id, ...size, seen });
  return { app, modes, lockdown, send, screen };
}

const settled = () => new Promise((done) => setTimeout(done, 50));

test("the phone shows a dot, the screen that's waiting gets it, and the phone hears it's been painted", async () => {
  const { send, screen } = await made();
  const start = await screen();
  assert.deepEqual([start.statusCode, start.json().show, start.headers["cache-control"]], [200, { kind: "ready" }, "no-store"]);
  const next = screen(start.json().seq).then((reply) => reply);
  await settled();
  const told = await send("/benchlight/show", { show: dot });
  const here = told.json().screen;
  assert.deepEqual([told.statusCode, here], [200, { ...size, nth: here.nth }]);
  assert.ok(Number.isSafeInteger(here.nth));
  const { seq } = told.json();
  assert.deepEqual((await next).json(), { seq, show: dot });
  const shown = send("/benchlight/shown", { seq }).then((reply) => reply);
  const after = screen(seq).then((reply) => reply);
  assert.deepEqual((await shown).json(), { shown: true, screen: here });
  assert.equal((await screen(0, "screen-two")).statusCode, 200);
  assert.deepEqual((await after).json(), { gone: true });
});

test("nobody but the phone's login on the hub's own page gets in, whether it's switched on or off", async () => {
  const bearer = (key: string) => ({ headers: { ...own, authorization: `Bearer ${key}` } });
  const refused: [string, object, number][] = [
    ["the hub's token", bearer(fewest.API_TOKEN), 403],
    ["Jarvis", bearer(fewest.JARVIS_API_TOKEN), 403],
    ["the wall", bearer(fewest.WALL_TOKEN), 401],
    ["the login from another site", { headers: { origin: "https://elsewhere.example", "sec-fetch-site": "cross-site" }, cookies: testPhone }, 403],
    ["the login from another page of the house", { headers: { origin: "https://hub.home", "sec-fetch-site": "same-site" }, cookies: testPhone }, 403],
    ["the login with no page named", { headers: {}, cookies: testPhone }, 403],
    ["nobody", { headers: own }, 401],
  ];
  for (const camera of ["on", "off"]) {
    const { send } = await made({ BENCH_CAMERA: camera });
    for (const [url, payload] of every) {
      for (const [name, who, code] of refused) {
        const reply = await send(url, payload, who);
        assert.equal(reply.statusCode, code, `${name} at ${url}, ${camera}`);
        if (code === 403) assert.deepEqual(reply.json(), lightFromPage, name);
      }
    }
  }
});

test("with BENCH_CAMERA off every route is a 404 that says so", async () => {
  const { send } = await made({ BENCH_CAMERA: "off" });
  for (const [url, payload] of every) {
    const reply = await send(url, payload);
    assert.deepEqual([reply.statusCode, reply.json()], [404, benchCameraOff], url);
  }
});

test("guest mode shuts every route, tells a screen that's waiting, and the light's out when it's over", async () => {
  const { modes, send, screen } = await made();
  await screen();
  const { seq } = (await send("/benchlight/show", { show: dot })).json();
  const waiting = screen(seq).then((reply) => reply);
  await settled();
  await modes.set({ mode: "guest", by: "phone", until: null }, new Date());
  const told = await waiting;
  assert.deepEqual([told.statusCode, told.json()], [409, lightGuest]);
  for (const [url, payload] of every) {
    const reply = await send(url, payload);
    assert.deepEqual([reply.statusCode, reply.json()], [409, lightGuest], url);
  }
  await modes.set({ mode: "normal", by: "phone", until: null }, new Date());
  assert.deepEqual((await screen()).json().show, { kind: "ready" });
});

test("a lockdown does the same, at once", async () => {
  const { lockdown, send, screen } = await made();
  await screen();
  const { seq } = (await send("/benchlight/show", { show: dot })).json();
  const waiting = screen(seq).then((reply) => reply);
  await settled();
  await lockdown.lock("phone", new Date());
  const told = await waiting;
  assert.deepEqual([told.statusCode, told.json()], [423, lightLocked]);
  for (const [url, payload] of every) assert.equal((await send(url, payload)).statusCode, 423, url);
});

test("a body of the wrong shape is a 400 that says what to send, and a huge one isn't read", async () => {
  const { send } = await made();
  const shapes: [string, object, object][] = [
    ["/benchlight/screen", { id: first, ...size }, screenShape],
    ["/benchlight/screen", { id: "Nope!", ...size, seen: 0 }, screenShape],
    ["/benchlight/show", { show: { ...dot, x: 2 } }, showShape],
    ["/benchlight/show", dot, showShape],
    ["/benchlight/shown", { seq: "1" }, shownShape],
  ];
  for (const [url, payload, words] of shapes) {
    const reply = await send(url, payload);
    assert.deepEqual([reply.statusCode, reply.json()], [400, words], url);
  }
  const point = { x: -0.1234567890123456, y: -0.1234567890123456 };
  assert.equal((await send("/benchlight/show", { show: { kind: "ring", points: Array.from({ length: 64 }, () => point) } })).statusCode, 200, "the biggest ring fits");
  assert.equal((await send("/benchlight/show", { show: "x".repeat(9_000) })).statusCode, 413);
});

test("the light goes back to ready by itself with nobody asking, once the phone's been quiet for 90 seconds", async () => {
  let time = 1_000;
  const app = Fastify();
  apps.push(app);
  app.decorateRequest("caller", "login");
  app.register(lightRoutes, { prefix: "/benchlight", on: true, origins: [own.origin], guest: () => false, locked: () => false, now: () => time });
  const send = (url: string, payload: object) => app.inject({ method: "POST", url, payload, headers: own });
  await send("/benchlight/screen", { id: first, ...size, seen: 0 });
  const { seq } = (await send("/benchlight/show", { show: dot })).json();
  const waiting = send("/benchlight/screen", { id: first, ...size, seen: seq }).then((reply) => reply);
  await settled();
  time += 90_000;
  assert.deepEqual((await waiting).json(), { seq: seq + 1, show: { kind: "ready" } });
});

test("closing the hub lets go of a screen and a phone that are waiting", async () => {
  const { app, send } = await made();
  const address = await app.listen({ port: 0, host: "127.0.0.1" });
  const headers = { ...own, "content-type": "application/json", cookie: testPhoneCookie };
  const post = (path: string, body: object) => fetch(`${address}${path}`, { method: "POST", headers, body: JSON.stringify(body) });
  const { seq } = (await send("/benchlight/show", { show: dot })).json();
  const ended = (one: Promise<Response>) => one.then((reply) => reply.status, () => 204);
  const phone = ended(post("/benchlight/shown", { seq }));
  await settled();
  const from = Date.now();
  await app.close();
  assert.equal(await phone, 204);
  assert.ok(Date.now() - from < 2_000, "not the 4 seconds it would have waited");
  const again = await made();
  const there = await again.app.listen({ port: 0, host: "127.0.0.1" });
  const up = (await again.screen()).json();
  const screen = ended(fetch(`${there}/benchlight/screen`, { method: "POST", headers, body: JSON.stringify({ id: first, ...size, seen: up.seq }) }));
  await settled();
  const then = Date.now();
  await again.app.close();
  assert.equal(await screen, 204);
  assert.ok(Date.now() - then < 5_000, "nor the screen's 25");
});
