import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig, switchKeys } from "../../config.js";
import { createLockdown, lockdownPath } from "../lockdown/lockdown.js";
import { createModes } from "../modes/modes.js";
import { lightsCallers, lightsNoSuch, lightsNone, lightsOff, lightsShape } from "./routes.js";
import { roomParts } from "./setup.js";
import { pretendWiz } from "./stand-in.js";

const fewest = { ...Object.fromEntries(Object.values(switchKeys).map((name) => [name, "off"])), MODES: "on", WALL: "on", API_TOKEN: "test-token-0123456789abcdef0123456789", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef01", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", LOGIN_GUARD: "off", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", NTFY_TOPIC: "test-topic" };
const hub = { authorization: `Bearer ${fewest.API_TOKEN}` };
const jarvis = { authorization: `Bearer ${fewest.JARVIS_API_TOKEN}` };
const wall = { authorization: `Bearer ${fewest.WALL_TOKEN}` };
const phone = { hub_token: fewest.API_TOKEN };
const bulbs = { LIGHTS: "on", LIGHTS_BULBS: "ceiling:big light@192.168.1.50,desk@192.168.1.51" };

async function appWith(settings: Record<string, string>, more: { guest?: boolean; locked?: boolean } = {}) {
  const config = readConfig({ ...fewest, ...settings, ...(more.locked === true ? { LOCKDOWN: "on" } : {}) });
  const wiz = pretendWiz();
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  if (more.guest === true) await modes.set({ mode: "guest", by: "phone", until: null }, new Date());
  const lockdown = more.locked === true ? createLockdown({ file: lockdownPath(await mkdtemp(join(tmpdir(), "lights-lock-"))) }) : undefined;
  if (lockdown !== undefined) {
    await lockdown.load();
    await lockdown.lock("phone", new Date());
  }
  const app = await buildApp({ logger: false, config, modes, lockdown, room: roomParts(config, { wiz: wiz.ask }).room });
  return { app, wiz, modes };
}

test("with LIGHTS off the routes are 404s that say so, and the features list is as it was", async () => {
  const { app } = await appWith({});
  for (const [method, url] of [["GET", "/lights"], ["POST", "/lights/set"]] as const) {
    const reply = await app.inject({ method, url, headers: hub, ...(method === "POST" ? { payload: { target: "all", on: true } } : {}) });
    assert.deepEqual([reply.statusCode, reply.json()], [404, lightsOff], url);
  }
  assert.equal("lights" in (await app.inject({ method: "GET", url: "/system/features", headers: hub })).json(), false);
});

test("with LIGHTS on and nothing set up, the list is empty and names what it's waiting for", async () => {
  const { app } = await appWith({ LIGHTS: "on" });
  const reply = await app.inject({ method: "GET", url: "/lights", headers: hub });
  assert.deepEqual([reply.statusCode, reply.json()], [200, { lights: [], groups: [], colours: ["red", "orange", "yellow", "green", "mint", "blue", "purple", "pink"], waiting: ["LIGHTS_BULBS", "WLED", "PICO_GADGETS"] }]);
  assert.deepEqual((await app.inject({ method: "POST", url: "/lights/set", headers: hub, payload: { target: "all", on: true } })).json(), lightsNone);
  assert.equal((await app.inject({ method: "GET", url: "/system/features", headers: hub })).json().lights, true);
});

test("the phone, the hub's token and Jarvis read and set the lights; the wall's token and no token never do", async () => {
  const { app, wiz } = await appWith(bulbs);
  const read = await app.inject({ method: "GET", url: "/lights", cookies: phone });
  assert.equal(read.statusCode, 200);
  assert.deepEqual(read.json().lights, [
    { id: "big-light", name: "big light", kind: "bulb", role: "ceiling", answering: true, on: false, brightness: 100, warmth: 100, colour: null },
    { id: "desk", name: "desk", kind: "bulb", role: "lamp", answering: true, on: false, brightness: 100, warmth: 100, colour: null },
  ]);
  assert.deepEqual(read.json().groups, ["all", "lamps", "ceiling"]);
  assert.equal("waiting" in read.json(), false);
  for (const who of [{ cookies: phone }, { headers: hub }, { headers: jarvis }]) {
    const set = await app.inject({ method: "POST", url: "/lights/set", ...who, payload: { target: "the lights", on: true, brightness: 40 } });
    assert.deepEqual([set.statusCode, set.json()], [200, { changed: ["big light", "desk"], silent: [] }]);
  }
  assert.deepEqual(wiz.bulbs.get("192.168.1.51")?.pilot, { state: true, dimming: 40, temp: 2700 });
  for (const [method, url] of [["GET", "/lights"], ["POST", "/lights/set"]] as const) {
    assert.equal((await app.inject({ method, url, headers: wall, payload: method === "POST" ? { target: "all", on: false } : undefined })).statusCode, 401, `${url} with the wall's token`);
    assert.equal((await app.inject({ method, url, payload: method === "POST" ? { target: "all", on: false } : undefined })).statusCode, 401, `${url} with no token`);
  }
  assert.equal(wiz.bulbs.get("192.168.1.50")?.pilot.state, true, "nothing the wall sent switched a light");
  assert.equal(lightsCallers.error.includes("never by the wall"), true);
});

test("one light, a group or all can be set, and a wrong ask changes nothing", async () => {
  const { app, wiz } = await appWith(bulbs);
  const set = async (payload: unknown) => {
    const reply = await app.inject({ method: "POST", url: "/lights/set", headers: hub, payload: payload as Record<string, unknown> });
    return [reply.statusCode, reply.json()];
  };
  assert.deepEqual(await set({ target: "ceiling", colour: "blue" }), [200, { changed: ["big light"], silent: [] }]);
  assert.deepEqual(await set({ target: "desk lamp", warmth: 0 }), [200, { changed: ["desk"], silent: [] }]);
  assert.deepEqual(wiz.bulbs.get("192.168.1.50")?.pilot, { state: true, dimming: 100, r: 40, g: 90, b: 255 });
  assert.deepEqual(wiz.bulbs.get("192.168.1.51")?.pilot, { state: true, dimming: 100, temp: 6500 });
  assert.deepEqual(await set({ target: "strips", on: true }), [404, lightsNoSuch]);
  assert.deepEqual(await set({ target: "the fridge", on: true }), [404, lightsNoSuch]);
  for (const bad of [{}, { target: "all" }, { on: true }, { target: "all", on: "yes" }, { target: "all", brightness: 0 }, { target: "all", brightness: 101 }, { target: "all", brightness: 1.5 }, { target: "all", warmth: -1 }, { target: "all", colour: "beige" }, { target: "all", colour: "red", warmth: 10 }, { target: "all", on: false, brightness: 10 }, { target: "all", on: true, effect: 9 }, { target: "x".repeat(61), on: true }, { target: 3, on: true }, []]) assert.deepEqual(await set(bad), [400, lightsShape], JSON.stringify(bad));
  wiz.unplug("192.168.1.51");
  assert.deepEqual(await set({ target: "all", on: false }), [200, { changed: ["big light"], silent: ["desk"] }]);
  const read = (await app.inject({ method: "GET", url: "/lights", headers: hub })).json();
  assert.deepEqual(read.lights[1], { id: "desk", name: "desk", kind: "bulb", role: "lamp", answering: false, on: null, brightness: null, warmth: null, colour: null });
});

test("in guest mode the lights still read and switch, for the phone and for Jarvis's code word", async () => {
  const { app, wiz, modes } = await appWith(bulbs, { guest: true });
  assert.equal(modes.view().mode, "guest");
  assert.equal((await app.inject({ method: "GET", url: "/lights", cookies: phone })).statusCode, 200);
  const set = await app.inject({ method: "POST", url: "/lights/set", headers: jarvis, payload: { target: "lights", on: true } });
  assert.deepEqual([set.statusCode, set.json()], [200, { changed: ["big light", "desk"], silent: [] }]);
  assert.equal(wiz.bulbs.get("192.168.1.50")?.pilot.state, true);
});

test("in lockdown the lights still work for the phone's login and for Jarvis, and the wall's token still gets nothing", async () => {
  const { app, wiz } = await appWith({ ...bulbs, WLED: "on", WLED_URL: "http://192.168.1.40" }, { locked: true });
  assert.equal((await app.inject({ method: "GET", url: "/lockdown", headers: hub })).json().locked, true);
  const read = await app.inject({ method: "GET", url: "/lights", cookies: phone });
  assert.equal(read.statusCode, 200);
  assert.deepEqual(Object.keys(read.json()).sort(), ["colours", "groups", "lights"], "names and states only");
  assert.doesNotMatch(read.body, /192\.168|http/, "no address leaves the hub");
  for (const who of [{ cookies: phone }, { headers: jarvis }]) {
    const set = await app.inject({ method: "POST", url: "/lights/set", ...who, payload: { target: "lamps", on: true } });
    assert.deepEqual([set.statusCode, set.json()], [200, { changed: ["desk"], silent: [] }]);
  }
  assert.equal(wiz.bulbs.get("192.168.1.51")?.pilot.state, true);
  assert.notEqual((await app.inject({ method: "GET", url: "/lights", headers: wall })).statusCode, 200);
});
