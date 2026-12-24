import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp, wallTokenRoutes } from "../../app.js";
import { readConfig } from "../../config.js";
import { createLockdown, lockdownPath } from "../lockdown/lockdown.js";
import { createModes } from "../modes/modes.js";
import { guestSay, lockedSay } from "./routes.js";
import { nothingOpen } from "./walk.js";

const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "off", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123", PRIVACY: "on", PRIVACY_FORGET: "on" };
const hub = { authorization: `Bearer ${fewest.API_TOKEN}` };
const jarvis = { authorization: `Bearer ${fewest.JARVIS_API_TOKEN}` };
const wall = { authorization: `Bearer ${fewest.WALL_TOKEN}` };
const phone = { hub_token: fewest.API_TOKEN };

async function appWith(more: { guest?: boolean; locked?: boolean } = {}) {
  const config = readConfig({ ...fewest, ...(more.locked === true ? { LOCKDOWN: "on" } : {}) });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  if (more.guest === true) await modes.set({ mode: "guest", by: "phone", until: null }, new Date());
  const lockdown = more.locked === true ? createLockdown({ file: lockdownPath(await mkdtemp(join(tmpdir(), "guides-lock-"))) }) : undefined;
  await lockdown?.load();
  const app = await buildApp({ logger: false, config, modes, lockdown, circuitsFile: join(await mkdtemp(join(tmpdir(), "guides-")), "circuits.json") });
  return { app, lockdown };
}

test("with no switch the walk-throughs are listed, nothing is open, and every route needs a credential the wall's token isn't", async () => {
  const { app } = await appWith();
  const listed = await app.inject({ url: "/guides", headers: hub });
  assert.equal(listed.statusCode, 200);
  assert.deepEqual(listed.json().open, null);
  assert.deepEqual(listed.json().guides.map((one: { id: string }) => one.id), ["room", "filament-box", "door", "window", "doorway", "room-box", "strips", "door-opener", "shortcut-pad", "controller"]);
  assert.deepEqual((await app.inject({ url: "/guides/open", headers: jarvis })).json(), { open: null });
  assert.deepEqual([...wallTokenRoutes].filter((route) => route.includes("/guides")), []);
  const routes: [string, string, unknown?][] = [["GET", "/guides"], ["GET", "/guides/open"], ["GET", "/guides/room"], ["POST", "/guides/open", { guide: "room" }], ["POST", "/guides/open/move", { to: "next" }], ["POST", "/guides/open/show", { colour: "red" }], ["DELETE", "/guides/open"]];
  for (const [method, url, payload] of routes) {
    for (const headers of [wall, {}]) {
      const reply = await app.inject({ method: method as never, url, headers, ...(payload === undefined ? {} : { payload: payload as object }) });
      assert.equal(reply.statusCode, 401, `${method} ${url}`);
    }
  }
  assert.deepEqual((await app.inject({ url: "/guides", headers: hub })).json().open, null, "none of that started one");
});

test("Jarvis or the phone starts one, moves it, shows a wire and stops it, and both read the same step", async () => {
  const { app } = await appWith();
  for (const [payload, status] of [[{}, 400], [{ guide: 3 }, 400], [{ guide: "x".repeat(61) }, 400], [{ guide: "the kettle" }, 404]] as const) assert.equal((await app.inject({ method: "POST", url: "/guides/open", headers: jarvis, payload })).statusCode, status);
  assert.deepEqual([(await app.inject({ method: "POST", url: "/guides/open/move", headers: jarvis, payload: { to: "next" } })).statusCode, (await app.inject({ method: "POST", url: "/guides/open/move", headers: jarvis, payload: { to: "next" } })).json()], [404, { error: nothingOpen }]);
  assert.equal((await app.inject({ method: "DELETE", url: "/guides/open", headers: hub })).statusCode, 404);
  assert.equal((await app.inject({ method: "POST", url: "/guides/open/show", headers: hub, payload: { colour: "red" } })).statusCode, 404);
  const started = await app.inject({ method: "POST", url: "/guides/open", headers: jarvis, payload: { guide: "room board" } });
  assert.equal(started.statusCode, 201, started.body);
  assert.match(started.json().say, /^The room board, in 19 steps\./);
  const moved = await app.inject({ method: "POST", url: "/guides/open/move", cookies: phone, payload: { to: "next" } });
  assert.deepEqual([moved.statusCode, moved.json().open.step, moved.json().open.flash], [200, 2, { what: "wire", id: "w1" }]);
  assert.equal((await app.inject({ url: "/guides/open", headers: hub })).json().open.step, 2);
  for (const payload of [{}, { to: "sideways" }, { to: 2 }]) assert.equal((await app.inject({ method: "POST", url: "/guides/open/move", headers: hub, payload })).statusCode, 400);
  for (const payload of [{}, { colour: "pink" }, { colour: "red", pick: 4 }, { colour: "red", pick: "x".repeat(81) }]) assert.equal((await app.inject({ method: "POST", url: "/guides/open/show", headers: hub, payload })).statusCode, 400);
  for (const payload of [{ to: "step" }, { to: "step", step: "3" }, { to: "step", step: -1 }, { to: "step", step: 41 }, { to: "step", step: 2.5 }, { to: "next", step: 3 }]) assert.equal((await app.inject({ method: "POST", url: "/guides/open/move", headers: hub, payload })).statusCode, 400, JSON.stringify(payload));
  const jumped = await app.inject({ method: "POST", url: "/guides/open/move", cookies: phone, payload: { to: "step", step: 13 } });
  assert.deepEqual([jumped.statusCode, jumped.json().open.step, jumped.json().open.short], [200, 13, "Blue: light"]);
  await app.inject({ method: "POST", url: "/guides/open/move", headers: jarvis, payload: { to: "step", step: 2 } });
  const asked = await app.inject({ method: "POST", url: "/guides/open/show", headers: jarvis, payload: { colour: "yellow" } });
  assert.deepEqual([asked.json().shown, asked.json().ask.options.length], [false, 2]);
  const picked = await app.inject({ method: "POST", url: "/guides/open/show", headers: jarvis, payload: { colour: "yellow", pick: "the one to pin 5" } });
  assert.deepEqual([picked.json().shown, picked.json().open.flash], [true, { what: "wire", id: "w5" }]);
  const whole = await app.inject({ url: "/guides/room", headers: hub });
  assert.deepEqual([whole.json().steps.length, whole.json().at, whole.json().steps[1].step, whole.json().steps[1].short], [19, 2, 2, "Red: power"]);
  assert.equal((await app.inject({ url: "/guides/door", headers: hub })).json().at, null);
  assert.equal((await app.inject({ url: "/guides/kettle", headers: hub })).statusCode, 404);
  const closed = await app.inject({ method: "DELETE", url: "/guides/open", cookies: phone });
  assert.deepEqual(closed.json(), { open: null, say: "Walk-through closed at step 2 of 19." });
});

test("an open walk-through takes the wall's circuit page: the starter's board, the step and the wire to pulse, and never his own circuit or a program", async () => {
  const { app } = await appWith();
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "circuit", by: "words" } })).statusCode, 200);
  const before = (await app.inject({ url: "/wall/pages/circuit", headers: wall })).json().details;
  assert.equal("guide" in before, false);
  await app.inject({ method: "POST", url: "/guides/open", headers: hub, payload: { guide: "doorway" } });
  await app.inject({ method: "POST", url: "/guides/open/show", headers: hub, payload: { colour: "white" } });
  const page = (await app.inject({ url: "/wall/pages/circuit", headers: wall })).json().details;
  assert.deepEqual(Object.keys(page).sort(), ["circuit", "frame", "guest", "guide", "heard", "kind", "name", "running"]);
  assert.deepEqual([page.kind, page.guest, page.name, page.frame, page.running, page.heard], ["circuit", false, "The doorway board", null, false, null]);
  assert.deepEqual({ ...page.guide, say: "", done: "", key: 0 }, { step: 1, of: 18, say: "", done: "", show: "board", flash: { what: "wire", id: "w6" }, key: 0 });
  assert.deepEqual([page.circuit.code, page.circuit.wires.length, page.circuit.parts.map((part: { kind: string }) => part.kind)], ["", 7, ["pico", "reed", "beam"]]);
  await app.inject({ method: "POST", url: "/guides/open", headers: hub, payload: { guide: "strips" } });
  const words = (await app.inject({ url: "/wall/pages/circuit", headers: wall })).json().details;
  assert.deepEqual([words.circuit, words.guide.show, words.guide.flash, words.name], [null, "words", null, "More light strips"]);
  await app.inject({ method: "DELETE", url: "/guides/open", headers: hub });
  assert.equal("guide" in (await app.inject({ url: "/wall/pages/circuit", headers: wall })).json().details, false);
});

test("in guest mode only the phone starts one; Jarvis's token and the hub's are refused, though one already open can still be read", async () => {
  const { app } = await appWith({ guest: true });
  for (const headers of [hub, jarvis]) {
    const reply = await app.inject({ method: "POST", url: "/guides/open", headers, payload: { guide: "door" } });
    assert.deepEqual([reply.statusCode, reply.json()], [409, { error: guestSay }]);
  }
  assert.equal((await app.inject({ url: "/guides", headers: hub })).json().open, null);
  assert.equal((await app.inject({ method: "POST", url: "/guides/open", cookies: phone, payload: { guide: "door" } })).statusCode, 201);
  assert.equal((await app.inject({ url: "/guides/open", headers: jarvis })).json().open.guide, "door");
  assert.equal((await app.inject({ method: "POST", url: "/guides/open/move", headers: jarvis, payload: { to: "next" } })).json().open.step, 2, "moving one that is open is not starting one");
});

test("lockdown closes the open walk-through and refuses everything but closing, and it does not come back afterwards", async () => {
  const { app, lockdown } = await appWith({ locked: true });
  assert.equal((await app.inject({ method: "POST", url: "/guides/open", cookies: phone, payload: { guide: "door" } })).statusCode, 201);
  await lockdown?.lock("phone", new Date());
  for (const [method, url, payload] of [["GET", "/guides"], ["GET", "/guides/open"], ["GET", "/guides/door"], ["POST", "/guides/open", { guide: "door" }], ["POST", "/guides/open/move", { to: "next" }], ["POST", "/guides/open/show", { colour: "red" }]] as [string, string, unknown?][]) {
    const reply = await app.inject({ method: method as never, url, cookies: phone, ...(payload === undefined ? {} : { payload: payload as object }) });
    assert.deepEqual([reply.statusCode, reply.json()], [423, { error: lockedSay }], `${method} ${url}`);
  }
  assert.equal((await app.inject({ method: "DELETE", url: "/guides/open", cookies: phone })).statusCode, 404, "already closed");
});
