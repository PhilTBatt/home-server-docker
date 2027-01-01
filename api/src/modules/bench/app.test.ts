import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import Fastify from "fastify";
import { buildApp, wallTokenRoutes } from "../../app.js";
import { readConfig } from "../../config.js";
import { testPhone, testSessions } from "../auth/test-phone.js";
import { createCircuitStore } from "../circuits/store.js";
import { lockedSay } from "../guides/routes.js";
import { createLockdown, lockdownPath } from "../lockdown/lockdown.js";
import { createModes } from "../modes/modes.js";
import { hubOrigin } from "../settings/flip.js";
import { nullFacts, type Build } from "../pc/model.js";
import type { PcStore } from "../pc/store.js";
import type { BenchDesk } from "./bench.js";
import { createBenchLook } from "./look.js";
import { benchGuest, benchLocked, benchLookGuest, benchLookRead, benchLooksBusy, benchMissing, benchNotForJarvis, benchNotUp, benchOwnPage, benchRoutes, benchUnread, benchWalking } from "./routes.js";

const fewest = { LOGIN_SESSIONS: "on", API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "off", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123", PRIVACY: "on", PRIVACY_FORGET: "on", LOCKDOWN: "on" };
const hub = { authorization: `Bearer ${fewest.API_TOKEN}` };
const jarvis = { authorization: `Bearer ${fewest.JARVIS_API_TOKEN}` };
const wall = { authorization: `Bearer ${fewest.WALL_TOKEN}` };
const own = { origin: hubOrigin, "sec-fetch-site": "same-origin" };

async function appWith(guest = false, more: Record<string, string> = {}, damaged: readonly string[] = []) {
  const config = readConfig({ ...fewest, ...more });
  const dir = await mkdtemp(join(tmpdir(), "bench-app-"));
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  if (guest) await modes.set({ mode: "guest", by: "phone", until: null }, new Date());
  const lockdown = createLockdown({ file: lockdownPath(dir) });
  await lockdown.load();
  for (const file of damaged) await writeFile(join(dir, file), "{ half a file");
  const circuits = createCircuitStore({ file: join(dir, "circuits.json") });
  const lamp = damaged.includes("circuits.json") ? null : await circuits.add("Example lamp", { v: 1, board: "half", parts: [{ id: "bat1", kind: "battery", at: ["tp1", "tn1"], value: 9 }, { id: "r1", kind: "resistor", at: ["a5", "a9"], value: 330 }], wires: [], code: "" }, "phone", new Date());
  if (lamp !== null) await circuits.setOpen(lamp.id);
  const app = await buildApp({ logger: false, loginSessions: testSessions(), config, modes, lockdown, circuits, opensFile: join(dir, "app-opens.json"), pcFile: join(dir, "pc.json"), benchBuildsFile: join(dir, "bench-builds.json"), modelsDir: dir });
  const phone = (url: string, payload?: unknown, headers: Record<string, string> = own) => app.inject({ method: payload === undefined ? "GET" : "POST", url, cookies: testPhone, headers, ...(payload === undefined ? {} : { payload: payload as object }) });
  const as = (who: Record<string, string>, url: string, payload?: unknown) => app.inject({ method: payload === undefined ? "GET" : "POST", url, headers: who, ...(payload === undefined ? {} : { payload: payload as object }) });
  const page = async () => ((await as(wall, "/wall/jarvis")).json() as { page: { id: string; by: string } | null }).page;
  return { app, lockdown, modes, phone, as, page };
}

test("the phone starts a walk-through and the wall's page opens for it; the bench shows it, and tapping a step moves it", async () => {
  const { phone, as, page } = await appWith();
  const started = await phone("/guides/open", { guide: "door" });
  assert.equal(started.statusCode, 201, started.body);
  assert.ok(["bench", "circuit"].includes((await page())?.id ?? ""));
  const up = (await as(hub, "/bench")).json();
  assert.deepEqual([up.kind, up.what, up.id, up.at, up.look], ["bench", "walk", "door", 1, { yaw: 0, pitch: 32, zoom: 1 }]);
  assert.equal((await phone("/guides/open/move", { to: "step", step: 6 })).json().open.short, "Black: ground");
  assert.equal((await as(jarvis, "/bench")).json().at, 6);
  assert.deepEqual([(await phone("/bench/show", { what: "circuit" })).statusCode, (await phone("/bench/show", { what: "circuit" })).json()], [409, benchWalking]);
});

test("On the wall puts the open circuit up and says so; its stops move by the same route; what isn't there is a plain 404", async () => {
  const { phone, as, page } = await appWith();
  const shown = await phone("/bench/show", { what: "circuit", id: null });
  assert.deepEqual([shown.statusCode, shown.json()], [200, { shown: true, wall: "opened", say: "It's on the wall." }]);
  assert.ok(["bench", "circuit"].includes((await page())?.id ?? ""));
  assert.equal((await phone("/guides/open/move", { to: "next" })).json().stop, "Apart");
  assert.equal((await as(jarvis, "/guides/open/move", { to: "step", step: 2 })).json().say, "9 V battery.");
  assert.deepEqual((await phone("/bench/show", { what: "pc" })).json(), benchMissing);
  for (const wrong of [{}, { what: "kettle" }, { what: "pc", id: "../x" }, { what: "pc", id: 3 }, { what: "pc", more: 1 }]) assert.equal((await phone("/bench/show", wrong)).statusCode, 400, JSON.stringify(wrong));
});

test("a circuit or a build that can't go up because its file is damaged is never said not to be there", async () => {
  const { phone } = await appWith(false, {}, ["pc.json", "circuits.json"]);
  for (const what of ["circuit", "pc"]) {
    for (const id of [null, "0a1b2c3d"]) {
      const reply = await phone("/bench/show", { what, id });
      assert.deepEqual([reply.statusCode, reply.json()], [409, benchUnread], `${what} ${id}`);
    }
  }
  assert.deepEqual((await phone("/bench/show", { what: "model", id: "0a1b2c3d" })).json(), benchMissing, "the models' own file is fine");
});

test("next step with nothing being built is Jarvis's only while the wall shows the bench, so it never eats the words elsewhere", async () => {
  const { as, phone } = await appWith();
  assert.equal((await as(jarvis, "/guides/open/move", { to: "next" })).statusCode, 404);
  await phone("/bench/show", { what: "circuit" });
  assert.equal((await as(jarvis, "/guides/open/move", { to: "next" })).statusCode, 200);
});

test("only the phone's own page turns it freely, Jarvis by steps and only while it's up; the wall reads the look and can't write it", async () => {
  const { phone, as } = await appWith();
  assert.deepEqual((await phone("/bench/look", { seq: 1, yaw: 10, pitch: 40, zoom: 1.2 })).json().kept, true);
  assert.deepEqual([(await phone("/bench/look", { seq: 2, yaw: 10, pitch: 40, zoom: 1 }, { origin: "https://example.com", "sec-fetch-site": "cross-site" })).statusCode], [403]);
  for (const who of [hub, jarvis]) assert.deepEqual((await as(who, "/bench/look", { seq: 3, yaw: 10, pitch: 40, zoom: 1 })).json(), benchOwnPage);
  for (const who of [hub, jarvis]) assert.equal((await as({ ...who, ...own }, "/bench/look", { seq: 3, yaw: 10, pitch: 40, zoom: 1 })).statusCode, 403, "nor a token that says it's the phone's page");
  assert.deepEqual([(await as(jarvis, "/bench/look", { step: "left" })).statusCode, (await as(jarvis, "/bench/look", { step: "left" })).json()], [409, benchNotUp]);
  const look = await as(wall, "/wall/bench/look?after=-1");
  assert.deepEqual([look.statusCode, look.headers["cache-control"], look.json().yaw, look.json().zoom], [200, "no-store", 10, 1.2]);
  assert.equal((await as(wall, "/wall/bench/look?after=x")).statusCode, 400);
  for (const [url, payload] of [["/bench", undefined], ["/bench/show", { what: "circuit" }], ["/bench/look", { reset: true }]] as const) {
    assert.equal((await as(wall, url, payload)).statusCode, 401, url);
    assert.equal((await as({}, url, payload)).statusCode, 401, url);
  }
  assert.ok(wallTokenRoutes.has(benchLookRead));
  assert.deepEqual([...wallTokenRoutes].filter((route) => /\/bench(?:\/|$)/.test(route)), [benchLookRead]);
  let busy = 0;
  for (let one = 0; one < 40; one += 1) busy += (await phone("/bench/look", { seq: 10 + one, yaw: one, pitch: 40, zoom: 1 })).statusCode === 429 ? 1 : 0;
  assert.ok(busy > 0 && benchLooksBusy.error.includes("30"));
});

test("with guests here only the phone starts a walk-through or a case, nothing is turned, and his circuit isn't on the bench", async () => {
  const { phone, as } = await appWith(true);
  assert.deepEqual([(await as(hub, "/bench")).json().what, (await as(hub, "/bench")).json().guest], ["none", true]);
  assert.deepEqual((await phone("/bench/show", { what: "circuit" })).json(), benchGuest);
  assert.deepEqual((await as(jarvis, "/bench/show", { what: "walk", id: "door" })).json(), benchGuest);
  assert.equal((await phone("/bench/show", { what: "walk", id: "door" })).statusCode, 200);
  assert.equal((await as(hub, "/bench")).json().title, "The door board");
  assert.deepEqual([(await phone("/bench/look", { seq: 1, yaw: 1, pitch: 40, zoom: 1 })).statusCode, (await phone("/bench/look", { reset: true })).json()], [409, benchLookGuest]);
});

test("with the workbench on the private list nothing opens it on the wall while guests are here, and it says so; with them gone it opens", async () => {
  const { app, modes, phone, page } = await appWith(true, { MODES: "on", NTFY_TOPIC: "test-topic", WALL_PRIVATE_PAGES: "bench" });
  const shown = await phone("/bench/show", { what: "walk", id: "door" });
  assert.deepEqual([shown.statusCode, shown.json()], [200, { shown: true, wall: "private", say: "It's ready, but the workbench is private while guests are here." }]);
  assert.equal(await page(), null, "the wall's page stays shut");
  assert.equal((await phone("/guides/open", { guide: "door" })).statusCode, 201);
  assert.equal(await page(), null, "a walk-through started on the phone doesn't open it either");
  await modes.set({ mode: "normal", by: "phone", until: null }, new Date());
  assert.equal((await phone("/bench/show", { what: "walk", id: "door" })).json().wall, "opened");
  assert.equal((await page())?.id, "bench");
  await app.close();
  const open = await appWith(true, { MODES: "on", NTFY_TOPIC: "test-topic" });
  assert.equal((await open.phone("/bench/show", { what: "walk", id: "door" })).json().wall, "opened", "and off the private list guests see it");
  await open.app.close();
});

test("a lockdown puts the bench away: every route is refused, the wall's read too, and the walk-through doesn't come back", async () => {
  const { app, lockdown, phone, as } = await appWith();
  await phone("/guides/open", { guide: "door" });
  await lockdown.lock("phone", new Date());
  assert.deepEqual([(await phone("/bench")).statusCode, (await phone("/bench")).json()], [423, benchLocked]);
  for (const [url, payload] of [["/bench/show", { what: "circuit" }], ["/bench/look", { reset: true }]] as const) assert.equal((await phone(url, payload)).statusCode, 423);
  assert.equal((await phone("/guides/open", { guide: "door" })).json().error, lockedSay);
  assert.equal((await as(wall, "/wall/bench/look?after=-1")).statusCode, 423);
  assert.equal((await phone("/wall/bench/look")).statusCode, 423);
  for (const who of [() => phone("/wall/look/home"), () => as(hub, "/wall/look/home"), () => as(wall, "/wall/look/home")]) assert.equal((await who()).statusCode, 423, "the new look's pages are shut to everybody");
  await app.close();
});

test("a PC being built keeps its own name to itself while guests are here, in what's said as well as what's shown", async () => {
  const config = readConfig(fewest);
  const dir = await mkdtemp(join(tmpdir(), "bench-pc-"));
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  const build = { v: 1, parts: [{ id: "case1", kind: "case", name: "Example case", ref: null, guess: false, have: "need", paid: null, at: null, facts: nullFacts("case") }], plugs: [], budget: null } as unknown as Build;
  const saved = { id: "4567abcd", name: "Quokka tower", rev: 1, changed: "2026-12-20T10:00:00.000Z", build };
  const pc = { opened: async () => saved, get: async () => saved } as unknown as PcStore;
  const app = await buildApp({ logger: false, loginSessions: testSessions(), config, modes, pc, opensFile: join(dir, "app-opens.json"), circuitsFile: join(dir, "circuits.json"), benchBuildsFile: join(dir, "bench-builds.json"), modelsDir: dir });
  const ask = (url: string, payload: object) => app.inject({ method: "POST", url, cookies: testPhone, headers: own, payload });
  assert.match((await ask("/guides/open", { guide: "pc" })).json().say, /^Quokka tower, in /);
  await modes.set({ mode: "guest", by: "phone", until: null }, new Date());
  const said = [await app.inject({ method: "POST", url: "/guides/open/move", headers: jarvis, payload: { to: "where" } }), await ask("/guides/open", { guide: "pc" }), await app.inject({ method: "GET", url: "/guides", headers: jarvis }), await app.inject({ method: "GET", url: "/bench", headers: jarvis })];
  for (const reply of said) {
    assert.ok(reply.statusCode < 300, reply.body);
    assert.doesNotMatch(reply.body, /Quokka|Example case/);
  }
  assert.match(said[0].json().say, /^A PC build, step 1 of /);
  await app.close();
});

test("a model's names came from outside, so Jarvis's token never reads the bench while one's on it, and the phone does", async () => {
  const app = Fastify();
  let caller = "jarvis";
  let what = "model";
  app.decorateRequest("caller", "none");
  app.addHook("onRequest", async (request) => void (request.caller = caller as typeof request.caller));
  app.register(benchRoutes, { prefix: "/bench", bench: { view: async () => ({ what, title: "Somebody else's words" }) } as unknown as BenchDesk, look: createBenchLook(() => 0), guest: () => false, locked: () => false, origins: [], pageUp: () => false });
  const refused = await app.inject("/bench");
  assert.deepEqual([refused.statusCode, refused.json()], [403, benchNotForJarvis]);
  what = "picture";
  assert.deepEqual((await app.inject("/bench")).json(), benchNotForJarvis, "a picture of a model has the model's title");
  what = "walk";
  assert.equal((await app.inject("/bench")).statusCode, 200);
  what = "model";
  for (caller of ["login", "hub"]) assert.equal((await app.inject("/bench")).statusCode, 200, caller);
  await app.close();
});
