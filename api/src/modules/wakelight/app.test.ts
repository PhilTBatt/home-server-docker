import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig, switchKeys } from "../../config.js";
import { roomParts } from "../lights/setup.js";
import { pretendWiz } from "../lights/stand-in.js";
import { createLockdown, lockdownPath } from "../lockdown/lockdown.js";
import { createModes } from "../modes/modes.js";
import { morningFor } from "../morning/setup.js";
import { lightsOffForWake, wakeLocked } from "./routes.js";
import { wakeLightFor } from "./setup.js";

const fewest = { ...Object.fromEntries(Object.values(switchKeys).map((name) => [name, "off"])), API_TOKEN: "test-token-0123456789abcdef0123456789", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef01", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", LOGIN_GUARD: "off", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", NTFY_TOPIC: "test-topic" };
const hub = { authorization: `Bearer ${fewest.API_TOKEN}` };
const jarvis = { authorization: `Bearer ${fewest.JARVIS_API_TOKEN}` };
const wall = { authorization: `Bearer ${fewest.WALL_TOKEN}` };
const phone = { hub_token: fewest.API_TOKEN };
const all = { LIGHTS: "on", LIGHTS_BULBS: "desk@192.168.1.51", WAKE_LIGHT: "on", MORNING: "on", MORNING_AT: "07:00", MORNING_DAYS: "mon,tue,wed,thu,fri,sat,sun", MODES: "on", BEDTIME_FROM: "00:30", BEDTIME_UNTIL: "07:30" };
const refused = (what: string) => ({ message: `Settings in api/.env with a value that isn't allowed: ${what}` });

async function appWith(settings: Record<string, string>, more: { guest?: boolean; locked?: boolean } = {}) {
  const config = readConfig({ ...fewest, ...settings, ...(more.locked === true ? { LOCKDOWN: "on" } : {}) });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  if (more.guest === true) await modes.set({ mode: "guest", by: "phone", until: null }, new Date());
  const lockdown = more.locked === true ? createLockdown({ file: lockdownPath(await mkdtemp(join(tmpdir(), "wake-lock-"))) }) : undefined;
  await lockdown?.load();
  await lockdown?.lock("phone", new Date());
  const room = roomParts(config, { wiz: pretendWiz().ask }).room;
  const morning = config.features.morning ? morningFor(config, () => modes.view().mode, {}, undefined, await mkdtemp(join(tmpdir(), "wake-morning-"))) : undefined;
  await morning?.load(new Date());
  const wakeLight = wakeLightFor(config, { room, morning, mode: () => modes.view().mode, locked: () => lockdown?.locked() === true });
  return buildApp({ logger: false, config, modes, lockdown, room, morning, wakeLight });
}

test("WAKE_LIGHT is off unless set, needs LIGHTS, and its fade lengths are 20 and 30 minutes unless set", () => {
  assert.equal(readConfig({ ...fewest, LIGHTS: "on" }).room?.wake, null);
  assert.deepEqual(readConfig({ ...fewest, LIGHTS: "on", WAKE_LIGHT: "on" }).room?.wake, { wakeMinutes: 20, windMinutes: 30 });
  assert.deepEqual(readConfig({ ...fewest, LIGHTS: "on", WAKE_LIGHT: "on", WAKE_LIGHT_MINUTES: "0", WIND_DOWN_MINUTES: "45" }).room?.wake, { wakeMinutes: 0, windMinutes: 45 });
  assert.equal(readConfig({ ...fewest, LIGHTS: "on", WAKE_LIGHT_MINUTES: "nonsense" }).room?.wake, null, "the lengths are left unread while it's off");
  assert.throws(() => readConfig({ ...fewest, WAKE_LIGHT: "on" }), refused("WAKE_LIGHT (on needs LIGHTS=on too)"));
  assert.throws(() => readConfig({ ...fewest, LIGHTS: "on", WAKE_LIGHT: "maybe" }), refused("WAKE_LIGHT (off or on)"));
  assert.throws(() => readConfig({ ...fewest, LIGHTS: "on", WAKE_LIGHT: "on", WAKE_LIGHT_MINUTES: "61" }), /WAKE_LIGHT_MINUTES \(how long the lights take to fade up/);
  assert.throws(() => readConfig({ ...fewest, LIGHTS: "on", WAKE_LIGHT: "on", WIND_DOWN_MINUTES: "half an hour" }), /WIND_DOWN_MINUTES \(how long the lights take to dim/);
});

test("with the lights off the route is a 404; with the lights on and the wake-up light off it says which switch it's waiting for", async () => {
  const off = await appWith({});
  const none = await off.inject({ method: "GET", url: "/wake-light", headers: hub });
  assert.deepEqual([none.statusCode, none.json()], [404, lightsOffForWake]);
  const lights = await appWith({ LIGHTS: "on" });
  const reply = await lights.inject({ method: "GET", url: "/wake-light", cookies: phone });
  assert.deepEqual([reply.statusCode, reply.json()], [200, { on: false, switch: "WAKE_LIGHT" }]);
  const features = (await lights.inject({ method: "GET", url: "/system/features", headers: hub })).json();
  assert.deepEqual([features.lights, "wakeLight" in features], [true, false]);
});

test("switched on, the phone, the hub's token and Jarvis read the next fades, and the wall's token never does", async () => {
  const app = await appWith(all);
  for (const who of [{ cookies: phone }, { headers: hub }, { headers: jarvis }]) {
    const reply = await app.inject({ method: "GET", url: "/wake-light", ...who });
    assert.equal(reply.statusCode, 200);
    const view = reply.json();
    assert.deepEqual([view.on, view.wake.from, view.wind.from, view.waits, view.paused], [true, "06:40", "00:00", [], null]);
    assert.match(view.wake.when, /^(?:today|tomorrow|on \w+day)$/, "a bank holiday is passed over, whatever day this runs on");
  }
  assert.equal((await app.inject({ method: "GET", url: "/wake-light", headers: wall })).statusCode, 401);
  assert.equal((await app.inject({ method: "GET", url: "/wake-light" })).statusCode, 401);
  assert.equal((await app.inject({ method: "GET", url: "/system/features", headers: hub })).json().wakeLight, true);
  const waiting = await appWith({ LIGHTS: "on", WAKE_LIGHT: "on" });
  assert.deepEqual((await waiting.inject({ method: "GET", url: "/wake-light", headers: hub })).json(), { on: true, fading: null, wake: null, wind: null, waits: ["MORNING", "BEDTIME_FROM"], paused: null });
});

test("in guest mode the times are blanked, and in lockdown the route is a 423", async () => {
  const guest = await appWith(all, { guest: true });
  assert.deepEqual((await guest.inject({ method: "GET", url: "/wake-light", cookies: phone })).json(), { on: true, guest: true, fading: null, wake: null, wind: null, waits: [], paused: "guest" });
  const locked = await appWith(all, { locked: true });
  for (const who of [{ cookies: phone }, { headers: jarvis }]) {
    const reply = await locked.inject({ method: "GET", url: "/wake-light", ...who });
    assert.deepEqual([reply.statusCode, reply.json()], [423, wakeLocked]);
  }
  assert.equal((await locked.inject({ method: "GET", url: "/lights", cookies: phone })).statusCode, 200, "the lights themselves still answer");
});
