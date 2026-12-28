import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig, switchKeys } from "../../config.js";
import { roomParts } from "../lights/setup.js";
import { pretendWiz } from "../lights/stand-in.js";
import { createLockdown, lockdownPath } from "../lockdown/lockdown.js";
import { createModes } from "../modes/modes.js";
import { scenesCallers, scenesFull, scenesGuest, scenesLocked, scenesNoSuch, scenesOff, scenesOtherWord, scenesPhoneOnly, scenesSetShape, scenesShape, scenesTaken } from "./routes.js";
import { mostScenes } from "./scenes.js";

const fewest = { ...Object.fromEntries(Object.values(switchKeys).map((name) => [name, "off"])), API_TOKEN: "test-token-0123456789abcdef0123456789", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef01", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", LOGIN_GUARD: "off", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", NTFY_TOPIC: "test-topic" };
const hub = { authorization: `Bearer ${fewest.API_TOKEN}` };
const jarvis = { authorization: `Bearer ${fewest.JARVIS_API_TOKEN}` };
const wall = { authorization: `Bearer ${fewest.WALL_TOKEN}` };
const phone = { hub_token: fewest.API_TOKEN };
const lit = { LIGHTS: "on", LIGHTS_BULBS: "ceiling:big light@192.168.1.50,desk@192.168.1.51" };
const mine = { name: "reading", lights: [{ target: "desk", on: true, brightness: 60, warmth: 80 }], tv: null, music: null };

async function appWith(settings: Record<string, string>, more: { guest?: boolean; locked?: boolean; stores?: boolean; file?: string } = {}) {
  const config = readConfig({ ...fewest, ...settings, ...(more.locked === true ? { LOCKDOWN: "on" } : {}), ...(more.stores === true ? { PRIVACY: "on", PRIVACY_FORGET: "on" } : {}) });
  const wiz = pretendWiz();
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  const lockdown = more.locked === true ? createLockdown({ file: lockdownPath(await mkdtemp(join(tmpdir(), "scenes-lock-"))) }) : undefined;
  await lockdown?.load();
  const app = await buildApp({ logger: false, config, modes, lockdown, room: roomParts(config, { wiz: wiz.ask }).room, scenesFile: more.file ?? join(await mkdtemp(join(tmpdir(), "scenes-app-")), "scenes.json") });
  return { app, wiz, modes, lockdown };
}

test("with the room's lights off, every scenes route is a 404 that says what it needs, whatever else is on", async () => {
  const { app } = await appWith({ SPOTIFY: "on", SPOTIFY_CLIENT_ID: "0123456789abcdef0123456789abcdef", SPOTIFY_REDIRECT_URI: "https://hub.home/spotify.html" });
  for (const [method, url] of [["GET", "/scenes"], ["POST", "/scenes"], ["PUT", "/scenes/film"], ["DELETE", "/scenes/film"], ["POST", "/scenes/film/set"]] as const) {
    const reply = await app.inject({ method, url, cookies: phone, ...(method === "POST" || method === "PUT" ? { payload: mine } : {}) });
    assert.deepEqual([reply.statusCode, reply.json()], [404, scenesOff], `${method} ${url}`);
  }
  assert.equal("scenes" in (await app.inject({ method: "GET", url: "/system/features", headers: hub })).json(), false);
});

test("when the file his scenes are in is damaged, the list says so beside the built-in ones", async () => {
  const file = join(await mkdtemp(join(tmpdir(), "scenes-bad-")), "scenes.json");
  await writeFile(file, "{ not what the hub wrote");
  const { app } = await appWith(lit, { file });
  const read = (await app.inject({ url: "/scenes", cookies: phone })).json();
  assert.deepEqual([read.damaged, read.scenes.length], [true, 3]);
});

test("the built-in scenes are listed, and one is set by the phone, the hub's token or Jarvis, never the wall", async () => {
  const { app, wiz } = await appWith(lit);
  const read = await app.inject({ method: "GET", url: "/scenes", headers: hub });
  assert.deepEqual([read.statusCode, "damaged" in read.json()], [200, false]);
  assert.deepEqual([read.json().scenes.map((scene: { id: string }) => scene.id), read.json().most, read.json().tvs, read.json().parts], [["gaming", "film", "bed"], mostScenes, [], { lights: true, tv: false, music: false }]);
  for (const who of [{ cookies: phone }, { headers: hub }, { headers: jarvis }]) {
    const set = await app.inject({ method: "POST", url: "/scenes/film/set", ...who });
    assert.deepEqual([set.statusCode, set.json().said], [200, "Film: lights set."]);
  }
  assert.deepEqual([wiz.bulbs.get("192.168.1.50")?.pilot.state, wiz.bulbs.get("192.168.1.51")?.pilot], [false, { state: true, dimming: 15, temp: 2700 }]);
  assert.deepEqual((await app.inject({ method: "POST", url: "/scenes/bed/set", headers: jarvis, payload: { without: ["tv", "music"] } })).json().said, "Bed: lights set.");
  assert.equal(wiz.bulbs.get("192.168.1.51")?.pilot.state, false);
  assert.deepEqual((await app.inject({ method: "POST", url: "/scenes/disco/set", headers: hub })).json(), scenesNoSuch);
  assert.deepEqual((await app.inject({ method: "POST", url: "/scenes/..%2Fetc/set", headers: hub })).json(), scenesNoSuch);
  for (const bad of [{ without: ["lights"] }, { without: "tv" }, { only: ["tv"] }, []]) assert.deepEqual((await app.inject({ method: "POST", url: "/scenes/film/set", headers: hub, payload: bad as Record<string, unknown> })).json(), scenesSetShape, JSON.stringify(bad));
  for (const [method, url] of [["GET", "/scenes"], ["POST", "/scenes/film/set"]] as const) {
    assert.equal((await app.inject({ method, url, headers: wall })).statusCode, 401);
    assert.equal((await app.inject({ method, url })).statusCode, 401);
  }
  assert.ok(scenesCallers.error.includes("never by the wall"));
  assert.equal((await app.inject({ method: "GET", url: "/system/features", headers: hub })).json().scenes, true);
});

test("only the phone makes, changes and removes a scene: the hub's token, Jarvis's, the wall's and no token are refused, and one with a door, a printer or a plug in it is refused from the phone too", async () => {
  const { app } = await appWith(lit);
  for (const who of [hub, jarvis]) {
    for (const [method, url] of [["POST", "/scenes"], ["PUT", "/scenes/film"], ["DELETE", "/scenes/film"]] as const) {
      const reply = await app.inject({ method, url, headers: who, ...(method === "DELETE" ? {} : { payload: mine }) });
      assert.deepEqual([reply.statusCode, reply.json()], [403, scenesPhoneOnly], `${method} ${url}`);
    }
  }
  for (const who of [{ headers: wall }, {}]) {
    for (const [method, url] of [["POST", "/scenes"], ["PUT", "/scenes/film"], ["DELETE", "/scenes/film"]] as const) assert.equal((await app.inject({ method, url, ...who, ...(method === "DELETE" ? {} : { payload: mine }) })).statusCode, 401, `${method} ${url}`);
  }
  for (const thing of ["door", "printer", "plug"]) assert.deepEqual((await app.inject({ method: "POST", url: "/scenes", cookies: phone, payload: { ...mine, [thing]: { on: false } } })).json(), scenesShape, thing);
  const made = await app.inject({ method: "POST", url: "/scenes", cookies: phone, payload: mine });
  assert.deepEqual([made.statusCode, made.json().scene], [201, { ...mine, id: "reading", builtIn: false, changed: false }]);
  assert.deepEqual((await app.inject({ method: "POST", url: "/scenes", cookies: phone, payload: mine })).json(), scenesTaken);
  assert.deepEqual((await app.inject({ method: "POST", url: "/scenes", cookies: phone, payload: { ...mine, name: "film" } })).json(), scenesTaken);
  assert.deepEqual((await app.inject({ method: "POST", url: "/scenes", cookies: phone, payload: { ...mine, lights: [{ target: "desk", on: true, effect: 9 }] } })).json(), scenesShape);
  const changed = await app.inject({ method: "PUT", url: "/scenes/reading", cookies: phone, payload: { ...mine, music: { play: "https://open.spotify.com/album/0123456789abcdefghijkl", device: null, volume: 20 } } });
  assert.deepEqual([changed.statusCode, changed.json().scene.music], [200, { play: "spotify:album:0123456789abcdefghijkl", device: null, volume: 20 }]);
  const set = await app.inject({ method: "POST", url: "/scenes/reading/set", headers: jarvis });
  assert.equal(set.json().said, "Reading: lights set; Spotify isn't switched on in settings.");
  assert.equal((await app.inject({ method: "PUT", url: "/scenes/nowhere", cookies: phone, payload: mine })).statusCode, 404);
  assert.deepEqual((await app.inject({ method: "DELETE", url: "/scenes/reading", cookies: phone })).json(), { removed: true, reset: false });
  assert.deepEqual((await app.inject({ method: "DELETE", url: "/scenes/reading", cookies: phone })).json(), scenesNoSuch);
  for (let i = 0; i < mostScenes; i++) assert.equal((await app.inject({ method: "POST", url: "/scenes", cookies: phone, payload: { ...mine, name: `scene${i}` } })).statusCode, 201);
  assert.deepEqual((await app.inject({ method: "POST", url: "/scenes", cookies: phone, payload: { ...mine, name: "one more" } })).json(), scenesFull);
});

test("a name that already means something else to the hub is refused in a few plain words, for a new scene and a changed one", async () => {
  const { app } = await appWith(lit);
  assert.equal((await app.inject({ method: "POST", url: "/scenes", cookies: phone, payload: mine })).statusCode, 201);
  for (const name of ["lights", " Bedtime ", "ALL"]) {
    for (const [method, url] of [["POST", "/scenes"], ["PUT", "/scenes/reading"]] as const) {
      const reply = await app.inject({ method, url, cookies: phone, payload: { ...mine, name } });
      assert.deepEqual([reply.statusCode, reply.json()], [409, scenesOtherWord], `${method} ${name}`);
    }
  }
  assert.ok(scenesOtherWord.error.length < 80);
});

test("in guest mode the list is blank, a built-in scene sets its lights only, and nothing of Phil's own can be set or changed", async () => {
  const { app, wiz, modes } = await appWith(lit);
  await app.inject({ method: "POST", url: "/scenes", cookies: phone, payload: mine });
  await app.inject({ method: "PUT", url: "/scenes/film", cookies: phone, payload: { name: "film", lights: [{ target: "desk", on: true, brightness: 15, warmth: 100 }], tv: { id: "bedroom", on: true }, music: { play: "spotify:playlist:0123456789abcdefghijkl", device: null, volume: null } } });
  await modes.set({ mode: "guest", by: "phone", until: null }, new Date());
  const read = await app.inject({ method: "GET", url: "/scenes", cookies: phone });
  assert.deepEqual([read.statusCode, read.json().guest, read.json().scenes, read.json().tvs], [200, true, [], []]);
  const set = await app.inject({ method: "POST", url: "/scenes/film/set", headers: jarvis });
  assert.deepEqual([set.statusCode, set.json().said, Object.keys(set.json().parts)], [200, "Film: lights set.", ["lights"]], "no TV and no music for a guest, and neither is named");
  assert.equal(wiz.bulbs.get("192.168.1.51")?.pilot.dimming, 15);
  const own = await app.inject({ method: "POST", url: "/scenes/reading/set", headers: jarvis });
  assert.deepEqual([own.statusCode, own.json()], [409, scenesGuest]);
  for (const [method, url] of [["POST", "/scenes"], ["PUT", "/scenes/reading"], ["DELETE", "/scenes/reading"]] as const) assert.equal((await app.inject({ method, url, cookies: phone, ...(method === "DELETE" ? {} : { payload: { ...mine, name: "other" } }) })).statusCode, 409, `${method} ${url}`);
});

test("in lockdown every scenes route is a 423, while the lights themselves still answer", async () => {
  const { app, lockdown } = await appWith(lit, { locked: true });
  await lockdown?.lock("phone", new Date());
  for (const [method, url] of [["GET", "/scenes"], ["POST", "/scenes"], ["PUT", "/scenes/film"], ["DELETE", "/scenes/film"], ["POST", "/scenes/film/set"]] as const) {
    const reply = await app.inject({ method, url, cookies: phone, ...(method === "POST" && url === "/scenes" || method === "PUT" ? { payload: mine } : {}) });
    assert.deepEqual([reply.statusCode, reply.json()], [423, scenesLocked], `${method} ${url}`);
  }
  assert.equal((await app.inject({ method: "POST", url: "/scenes/film/set", headers: jarvis })).statusCode, 423);
  assert.equal((await app.inject({ method: "POST", url: "/lights/set", cookies: phone, payload: { target: "all", on: true } })).statusCode, 200);
});

test("the scenes are listed on What the hub knows about me, and forgetting them puts the built-in ones back", async () => {
  const { app } = await appWith(lit, { stores: true });
  await app.inject({ method: "POST", url: "/scenes", cookies: phone, payload: mine });
  const row = (await app.inject({ method: "GET", url: "/privacy", headers: hub })).json().stores.find((one: { id: string }) => one.id === "scenes");
  assert.deepEqual([row.items, row.unit, row.forget], [1, "scenes", "yes"]);
  const forgot = await app.inject({ method: "POST", url: "/privacy/scenes/forget", cookies: phone, payload: { yes: "scenes" } });
  assert.equal(forgot.statusCode, 200, forgot.body);
  assert.deepEqual((await app.inject({ method: "GET", url: "/scenes", headers: hub })).json().scenes.map((scene: { id: string }) => scene.id), ["gaming", "film", "bed"]);
});
