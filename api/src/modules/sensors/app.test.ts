import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { sessionsOn, testPhone, testSessions } from "../auth/test-phone.js";
import { buildApp } from "../../app.js";
import { readConfig, switchKeys } from "../../config.js";
import { createLockdown, lockdownPath } from "../lockdown/lockdown.js";
import { createModes } from "../modes/modes.js";
import { hashOf, tokenPattern } from "./boards.js";
import { boardAsk, boardFast, boardRefused, boardShape, boardsFromPhone, boardTaken, boardUnknown, sensorsCallers, sensorsGuest, sensorsLocked, sensorsOff } from "./routes.js";
import { automationsView } from "./settings.js";
import { boardPostRoute, loadedSensors } from "./setup.js";

const fewest = { ...Object.fromEntries(Object.values(switchKeys).map((name) => [name, "off"])), MODES: "on", WALL: "on", API_TOKEN: "test-token-0123456789abcdef0123456789", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef01", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", LOGIN_GUARD: "off", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", NTFY_TOPIC: "test-topic" };
const hub = { authorization: `Bearer ${fewest.API_TOKEN}` };
const jarvis = { authorization: `Bearer ${fewest.JARVIS_API_TOKEN}` };
const wall = { authorization: `Bearer ${fewest.WALL_TOKEN}` };
const phone = testPhone;
const page = { origin: "https://hub.home", "sec-fetch-site": "same-origin" };
const board = (token: string) => ({ authorization: `Bearer ${token}`, "x-forwarded-proto": "https" });
const start = Date.parse("2026-12-22T10:00:00.000Z");

async function appWith(settings: Record<string, string> = { SENSORS: "on" }, more: { locked?: boolean } = {}) {
  const dir = await mkdtemp(join(tmpdir(), "sensors-app-"));
  const config = readConfig({ ...fewest, ...sessionsOn, ...settings, ...(more.locked === undefined ? {} : { LOCKDOWN: "on" }) });
  const files = { boards: join(dir, "sensor-boards.json"), readings: join(dir, "sensor-readings.json") };
  const sensors = await loadedSensors(config, { files });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  const lockdown = more.locked === undefined ? undefined : createLockdown({ file: lockdownPath(dir) });
  await lockdown?.load();
  if (more.locked === true) await lockdown?.lock("phone", new Date());
  const clock = { now: start };
  const app = await buildApp({ logger: false, loginSessions: testSessions(), config, modes, lockdown, sensors, sensorsFiles: files, pcFile: join(dir, "pc.json"), circuitsFile: join(dir, "circuits.json"), opensFile: join(dir, "opens.json") });
  const add = async (id: string, name: string, role: string) => {
    const reply = await app.inject({ method: "POST", url: "/sensors/boards", cookies: phone, headers: page, payload: { id, name, role } });
    assert.equal(reply.statusCode, 201, reply.body);
    return reply.json().token as string;
  };
  return { app, modes, lockdown, files, sensors, add, clock };
}

const post = (id: string, readings: Record<string, unknown>, uptime = 60) => ({ v: 1, board: id, uptime, readings });

test("with SENSORS off every route is a 404 that says so, a board gets a 401, and the features list and the wall's pages are as they were", async () => {
  const { app } = await appWith({});
  for (const [method, url] of [["GET", "/sensors"], ["POST", "/sensors/readings"], ["POST", "/sensors/boards"], ["POST", "/sensors/boards/room/token"], ["DELETE", "/sensors/boards/room"]] as const) {
    const reply = await app.inject({ method, url, headers: hub, ...(method === "POST" ? { payload: {} } : {}) });
    assert.deepEqual([reply.statusCode, reply.json()], [404, sensorsOff], url);
  }
  assert.equal((await app.inject({ method: "POST", url: "/sensors/readings", headers: board("x".repeat(43)), payload: post("room", { temp: 20 }) })).statusCode, 401);
  assert.equal("sensors" in (await app.inject({ method: "GET", url: "/system/features", headers: hub })).json(), false);
  assert.equal((await app.inject({ method: "GET", url: "/wall/pages", headers: hub })).json().pages.some((one: { id: string }) => one.id === "sensors"), false);
  assert.equal((await app.inject({ method: "GET", url: "/wall/pages/sensors", headers: hub })).statusCode, 404);
});

test("a board is added on the phone and its token is shown once: no list, reply or file ever carries it again", async () => {
  const { app, files } = await appWith();
  assert.deepEqual((await app.inject({ method: "GET", url: "/sensors", cookies: phone })).json(), { boards: [], roles: ["room", "door", "window", "filament", "other"], most: 16, quietAfterMinutes: 5, automations: automationsView(undefined) });
  const added = await app.inject({ method: "POST", url: "/sensors/boards", cookies: phone, headers: page, payload: { id: "room", name: "  My room ", role: "room" } });
  assert.equal(added.statusCode, 201);
  const { token, board: made } = added.json();
  assert.match(token, tokenPattern);
  assert.deepEqual([made.id, made.name, made.role, added.json().address], ["room", "My room", "room", null]);
  const named = await appWith({ SENSORS: "on", HUB_HOSTNAME: "my-server" });
  const there = await named.app.inject({ method: "POST", url: "/sensors/boards", cookies: phone, headers: page, payload: { id: "room", name: "My room", role: "room" } });
  const again = await named.app.inject({ method: "POST", url: "/sensors/boards/room/token", cookies: phone, headers: page });
  assert.deepEqual([there.json().address, again.json().address], ["https://my-server", "https://my-server"], "the name a home router can look up");
  assert.equal(added.headers["cache-control"], "no-store");
  const list = await app.inject({ method: "GET", url: "/sensors", cookies: phone });
  assert.deepEqual(list.json().boards, [{ id: "room", name: "My room", role: "room", heardAt: null, quiet: true, temp: null, humidity: null, light: null, pressure: null, motion: null, open: null, trend: [] }]);
  assert.equal(list.body.includes(token) || list.body.includes(hashOf(token)), false);
  const kept = await readFile(files.boards, "utf8");
  assert.equal(kept.includes(token), false);
  assert.equal(kept.includes(hashOf(token)), true);
  assert.deepEqual((await app.inject({ method: "POST", url: "/sensors/boards", cookies: phone, headers: page, payload: { id: "room", name: "Again", role: "room" } })).json(), boardTaken);
  for (const payload of [{}, { id: "room2" }, { id: "Room 2", name: "x", role: "room" }, { id: "room2", name: "", role: "room" }, { id: "room2", name: "x", role: "garage" }, { id: "room2", name: "x", role: "room", token: "mine" }, { id: "room2", name: "n".repeat(41), role: "room" }]) {
    const reply = await app.inject({ method: "POST", url: "/sensors/boards", cookies: phone, headers: page, payload });
    assert.deepEqual([reply.statusCode, reply.json()], [400, boardAsk], JSON.stringify(payload));
  }
  assert.equal((await app.inject({ method: "GET", url: "/system/features", headers: hub })).json().sensors, true);
});

test("only the phone's own page adds a board, gives it a new token or removes it: never the hub's token, Jarvis's, the wall's, a board's or another site", async () => {
  const { app, add } = await appWith();
  const token = await add("room", "My room", "room");
  const changes = [["POST", "/sensors/boards", { id: "door", name: "Door", role: "door" }], ["POST", "/sensors/boards/room/token", undefined], ["DELETE", "/sensors/boards/room", undefined]] as const;
  for (const [method, url, payload] of changes) {
    for (const who of [{ headers: hub }, { headers: jarvis }, { cookies: phone, headers: { origin: "https://elsewhere.example", "sec-fetch-site": "cross-site" } }, { cookies: phone, headers: { "sec-fetch-site": "cross-site" } }, { cookies: phone }]) {
      const reply = await app.inject({ method, url, ...who, payload });
      assert.deepEqual([reply.statusCode, reply.json()], [403, boardsFromPhone], `${method} ${url} ${JSON.stringify(who).slice(0, 60)}`);
    }
    for (const who of [{ headers: wall }, { headers: board(token) }, {}]) assert.equal((await app.inject({ method, url, ...who, payload })).statusCode, 401, `${method} ${url}`);
  }
  assert.equal((await app.inject({ method: "GET", url: "/sensors", headers: hub })).json().boards.length, 1);
  assert.equal(boardsFromPhone.error.includes("never with a token"), true);
});

test("a board posts its readings with its own token and gets exactly 204; the phone, the hub's token and Jarvis read them, never the wall's token or a board's", async () => {
  const { app, add } = await appWith();
  const token = await add("room", "My room", "room");
  const door = await add("room-door", "Door", "door");
  const taken = await app.inject({ method: "POST", url: "/sensors/readings", headers: board(token), payload: post("room", { temp: 21.46, humidity: 48.2, motion: true, light: 310 }) });
  assert.deepEqual([taken.statusCode, taken.body], [204, ""]);
  assert.equal((await app.inject({ method: "POST", url: "/sensors/readings", headers: board(door), payload: post("room-door", { open: true }) })).statusCode, 204);
  for (const who of [{ cookies: phone }, { headers: hub }, { headers: jarvis }]) {
    const read = await app.inject({ method: "GET", url: "/sensors", ...who });
    assert.equal(read.statusCode, 200);
    const [room, opened] = read.json().boards;
    assert.deepEqual([room.temp, room.humidity, room.light, room.motion.now, room.quiet, opened.open.now], [21.5, 48.2, 310, true, false, true]);
    assert.equal(read.body.includes(token), false);
  }
  assert.equal((await app.inject({ method: "GET", url: "/sensors", headers: wall })).statusCode, 401);
  assert.equal((await app.inject({ method: "GET", url: "/sensors", headers: board(token) })).statusCode, 401);
  assert.equal((await app.inject({ method: "GET", url: "/sensors" })).statusCode, 401);
  assert.equal(sensorsCallers.error.includes("never by the wall"), true);
});

test("the hub answers a board 401 for a wrong, old or missing token, another board's id, plain http and anyone else's credential, and takes nothing from them", async () => {
  const { app, add, sensors } = await appWith();
  const token = await add("room", "My room", "room");
  const door = await add("room-door", "Door", "door");
  const body = post("room", { temp: 20 });
  const refused: [string, object][] = [
    ["no token", {}],
    ["a wrong token", { headers: board(`${token.slice(0, 42)}_`) }],
    ["an empty token", { headers: board("") }],
    ["the hash itself", { headers: board(hashOf(token)) }],
    ["its token over plain http", { headers: { authorization: `Bearer ${token}` } }],
    ["its token said to be http", { headers: { authorization: `Bearer ${token}`, "x-forwarded-proto": "http" } }],
    ["another board's token", { headers: board(door) }],
    ["the hub's token", { headers: { ...hub, "x-forwarded-proto": "https" } }],
    ["Jarvis's token", { headers: { ...jarvis, "x-forwarded-proto": "https" } }],
    ["the wall's token", { headers: { ...wall, "x-forwarded-proto": "https" } }],
    ["the phone's login", { cookies: phone, headers: { ...page, "x-forwarded-proto": "https" } }],
    ["its token as a cookie", { cookies: { hub_token: token, wall_token: token }, headers: { "x-forwarded-proto": "https" } }],
  ];
  for (const [what, who] of refused) {
    const reply = await app.inject({ method: "POST", url: "/sensors/readings", ...who, payload: body });
    assert.deepEqual([reply.statusCode, reply.json()], [401, boardRefused], what);
  }
  assert.equal(sensors?.sensors.latest("room"), null, "nothing was taken");
  const fresh = (await app.inject({ method: "POST", url: "/sensors/boards/room/token", cookies: phone, headers: page })).json().token;
  assert.match(fresh, tokenPattern);
  assert.equal((await app.inject({ method: "POST", url: "/sensors/readings", headers: board(token), payload: body })).statusCode, 401, "the old token stopped at once");
  assert.equal((await app.inject({ method: "POST", url: "/sensors/readings", headers: board(fresh), payload: body })).statusCode, 204);
  assert.deepEqual((await app.inject({ method: "DELETE", url: "/sensors/boards/room", cookies: phone, headers: page })).json(), { removed: "room" });
  assert.equal((await app.inject({ method: "POST", url: "/sensors/readings", headers: board(fresh), payload: body })).statusCode, 401, "and a removed board's token too");
  assert.deepEqual((await app.inject({ method: "DELETE", url: "/sensors/boards/room", cookies: phone, headers: page })).json(), boardUnknown);
  assert.deepEqual((await app.inject({ method: "POST", url: "/sensors/boards/nope/token", cookies: phone, headers: page })).json(), boardUnknown);
  assert.equal((await app.inject({ method: "GET", url: "/security/tally", headers: hub })).statusCode !== 500, true);
});

test("a board's wrong body is a 400, a body over half a kilobyte is refused, and a second post within two seconds is dropped with a 429", async () => {
  const { app, add, sensors } = await appWith();
  const token = await add("room", "My room", "room");
  for (const payload of [{}, post("room", {}), post("room", { temp: 999 }), post("room", { temp: "20" }), { ...post("room", { temp: 20 }), extra: 1 }, { ...post("room", { temp: 20 }), v: 2 }, post("room", { pressure: 1 })]) {
    const reply = await app.inject({ method: "POST", url: "/sensors/readings", headers: board(token), payload });
    assert.deepEqual([reply.statusCode, reply.json()], [400, boardShape], JSON.stringify(payload).slice(0, 70));
  }
  const big = await app.inject({ method: "POST", url: "/sensors/readings", headers: { ...board(token), "content-type": "application/json" }, payload: JSON.stringify({ ...post("room", { temp: 20 }), pad: "x".repeat(600) }) });
  assert.equal(big.statusCode, 413);
  assert.equal((await app.inject({ method: "POST", url: "/sensors/readings", headers: { ...board(token), "content-type": "application/json" }, payload: "{ not json" })).statusCode, 400);
  assert.equal(sensors?.sensors.latest("room"), null);
  assert.equal((await app.inject({ method: "POST", url: "/sensors/readings", headers: board(token), payload: post("room", { temp: 20 }) })).statusCode, 204);
  const again = await app.inject({ method: "POST", url: "/sensors/readings", headers: board(token), payload: post("room", { temp: 30 }) });
  assert.deepEqual([again.statusCode, again.json()], [429, boardFast]);
  assert.equal(sensors?.sensors.latest("room")?.temp, 20);
});

function routesOf(printed: string): [string, string][] {
  const found: [string, string][] = [];
  const above: string[] = [];
  for (const line of printed.split("\n")) {
    const parts = /^((?:[│ ] {3})*)[├└]── (.*?)(?: \(([A-Z, ]+)\))?$/.exec(line);
    if (parts === null) continue;
    above.length = parts[1].length / 4;
    above.push(parts[2]);
    for (const method of (parts[3] ?? "").split(", ")) if (method !== "" && method !== "HEAD") found.push([method, above.join("")]);
  }
  return found;
}

test("a board's token opens exactly one route, found by sending it to every route the API has", async () => {
  const { app, add } = await appWith({ SENSORS: "on", LAB_NOTEBOOK: "on", WALL_PREACT: "on", CANVAS: "on", CANVAS_PICTURES: "on", SHARED: "on", LISTS: "on", LIGHTS: "on" });
  const token = await add("room", "My room", "room");
  await app.ready();
  const routes = routesOf(app.printRoutes({ commonPrefix: false }));
  assert.ok(routes.length > 300, `only ${routes.length} routes were read from printRoutes`);
  const urlOf = (path: string) => path.replace(/:[A-Za-z]+/g, "0").replace(/\*/g, "x");
  const reached: string[] = [];
  for (const [method, path] of routes) {
    const url = urlOf(path);
    if ((await app.inject({ method: method as never, url })).statusCode !== 401) continue;
    const ways: { headers?: Record<string, string>; cookies?: Record<string, string> }[] = [{ headers: board(token) }, { cookies: { hub_token: token } }, { cookies: { wall_token: token } }, { cookies: { hub_session: token } }];
    for (const way of ways) if ((await app.inject({ method: method as never, url, ...way })).statusCode !== 401) reached.push(`${method} ${path.replace(/(.)\/$/, "$1")}`);
  }
  assert.deepEqual(reached, [boardPostRoute], "a board's token must never open another route");
  await app.close();
});

test("in guest mode readings keep arriving and nothing is shown: the phone's list is emptied, the wall's page is hidden and no board is added or removed", async () => {
  const { app, add, modes } = await appWith();
  const token = await add("room", "My room", "room");
  await modes.set({ mode: "guest", by: "phone", until: null }, new Date());
  assert.equal((await app.inject({ method: "POST", url: "/sensors/readings", headers: board(token), payload: post("room", { temp: 21, humidity: 40 }) })).statusCode, 204);
  for (const who of [{ cookies: phone }, { headers: hub }, { headers: jarvis }]) assert.deepEqual((await app.inject({ method: "GET", url: "/sensors", ...who })).json(), { boards: [], roles: ["room", "door", "window", "filament", "other"], most: 16, quietAfterMinutes: 5, automations: [], guest: true });
  for (const [method, url, payload] of [["POST", "/sensors/boards", { id: "door", name: "Door", role: "door" }], ["POST", "/sensors/boards/room/token", undefined], ["DELETE", "/sensors/boards/room", undefined]] as const) {
    const reply = await app.inject({ method, url, cookies: phone, headers: page, payload });
    assert.deepEqual([reply.statusCode, reply.json()], [409, sensorsGuest], url);
  }
  assert.equal((await app.inject({ method: "GET", url: "/wall/pages", headers: hub })).json().pages.find((one: { id: string }) => one.id === "sensors").private, true, "the wall's page is marked private for guests");
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "sensors", by: "words" } })).statusCode, 403, "and can't be opened");
  for (const who of [{ headers: wall }, { headers: hub }, { headers: jarvis }]) {
    const details = await app.inject({ method: "GET", url: "/wall/pages/sensors", ...who });
    assert.equal(details.statusCode, 403);
    assert.equal(details.body.includes("21"), false);
  }
  await modes.set({ mode: "normal", by: "phone", until: null }, new Date());
  assert.equal((await app.inject({ method: "GET", url: "/sensors", headers: hub })).json().boards[0].temp, 21, "what arrived meanwhile is there afterwards");
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "sensors", by: "words" } })).statusCode, 200);
  const shown = await app.inject({ method: "GET", url: "/wall/pages/sensors", headers: wall });
  assert.equal(shown.statusCode, 200);
  assert.deepEqual(shown.json().details, { kind: "sensors", boards: 1, room: { name: "My room", temp: 21, humidity: 40, quiet: false }, filament: null, door: null, window: null });
});

test("in lockdown readings are still taken and kept, nothing is shown to anyone, and no board is added or removed", async () => {
  const { app, add, lockdown } = await appWith({ SENSORS: "on" }, { locked: false });
  const token = await add("room-window", "Window", "window");
  await lockdown?.lock("phone", new Date());
  assert.equal((await app.inject({ method: "POST", url: "/sensors/readings", headers: board(token), payload: post("room-window", { open: true }) })).statusCode, 204);
  for (const who of [{ cookies: phone }, { headers: hub }, { headers: jarvis }]) {
    const reply = await app.inject({ method: "GET", url: "/sensors", ...who });
    assert.deepEqual([reply.statusCode, reply.json()], [423, sensorsLocked]);
  }
  for (const [method, url, payload] of [["POST", "/sensors/boards", { id: "door", name: "Door", role: "door" }], ["POST", "/sensors/boards/room-window/token", undefined], ["DELETE", "/sensors/boards/room-window", undefined]] as const) {
    const reply = await app.inject({ method, url, cookies: phone, headers: page, payload });
    assert.deepEqual([reply.statusCode, reply.json()], [423, sensorsLocked], url);
  }
  assert.equal((await app.inject({ method: "GET", url: "/wall/pages/sensors", headers: wall })).statusCode, 423);
});

test("the privacy list has the sensors' readings as a store that can be forgotten, only while the switch is on", async () => {
  const on = await appWith({ SENSORS: "on", PRIVACY: "on", PRIVACY_FORGET: "on" });
  const token = await on.add("room", "My room", "room");
  await on.app.inject({ method: "POST", url: "/sensors/readings", headers: board(token), payload: post("room", { temp: 21 }) });
  const row = (await on.app.inject({ method: "GET", url: "/privacy", headers: hub })).json().stores.find((one: { id: string }) => one.id === "sensors");
  assert.deepEqual([row.items, row.unit, row.forget], [1, "readings", "yes"]);
  const off = await appWith({ PRIVACY: "on" });
  assert.equal((await off.app.inject({ method: "GET", url: "/privacy", headers: hub })).json().stores.some((one: { id: string }) => one.id === "sensors"), false);
});

test("a damaged boards file is said to be damaged, never that there are no boards", async () => {
  const fine = await appWith();
  const list = async (one: typeof fine) => (await one.app.inject({ method: "GET", url: "/sensors", cookies: phone })).json();
  assert.equal("damaged" in (await list(fine)), false);
  await writeFile(fine.files.boards, "{ not json");
  await fine.sensors?.boards.load();
  assert.deepEqual([(await list(fine)).boards, (await list(fine)).damaged], [[], true]);
  assert.equal(await readFile(fine.files.boards, "utf8"), "{ not json");
});

test("the wall's filament box is damp over FILAMENT_DRY_HUMIDITY, the workshop's own setting, and over its usual line without one", async () => {
  const damp = async (settings: Record<string, string>) => {
    const { app, add } = await appWith({ SENSORS: "on", ...settings });
    const token = await add("filament-box", "Filament box", "filament");
    assert.equal((await app.inject({ method: "POST", url: "/sensors/readings", headers: board(token), payload: post("filament-box", { humidity: 46 }) })).statusCode, 204);
    await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "sensors", by: "words" } });
    return (await app.inject({ method: "GET", url: "/wall/pages/sensors", headers: wall })).json().details.filament.damp;
  };
  assert.deepEqual([await damp({}), await damp({ FILAMENT_DRY_HUMIDITY: "45" }), await damp({ FILAMENT_DRY_HUMIDITY: "50" })], [20, 45, undefined]);
});
