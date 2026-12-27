import assert from "node:assert/strict";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig, type Config } from "../../config.js";
import type { LeaveNudge } from "../trains/leave.js";
import { createLocation, type Location } from "./location.js";
import { locationOff, notHttps, notLocationApp, notPositions, notTailnet, notTailnetOrLan, positionsPath } from "./routes.js";
import type { LocationStore } from "./store.js";

const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "off", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off" };
const token = "location-token-0123456789abcdef0123";
const on = { LOCATION: "on", LOCATION_TOKEN: token };
const start = Date.parse("2026-11-30T08:00:00.000Z");
const placesFile = JSON.stringify({ places: [{ id: "home", name: "Example Home", lat: 0.001, lon: 0.001 }] });
const tailnet = { "x-forwarded-for": "100.64.0.2", "x-forwarded-proto": "https" };
const phone = { authorization: `Bearer ${token}`, ...tailnet };
const fix = (at: number) => ({ lat: 0.0011, lon: 0.001, acc: 8, tst: Math.floor(at / 1000), batt: 70, bs: 1 });

function memoryStore(): LocationStore & { lines: () => number } {
  const trail = new Map<string, string[]>();
  const saved = new Map<string, string>();
  return {
    lines: () => [...trail.values()].flat().length,
    places: async () => placesFile,
    append: async (day, lines) => void trail.set(day, [...(trail.get(day) ?? []), ...lines]),
    read: async (day) => trail.get(day) ?? "missing",
    load: async (name) => saved.get(name) ?? "missing",
    save: async (name, text) => void saved.set(name, text),
    trailDays: async () => [...trail.keys()].sort(),
    remove: async (day) => void trail.delete(day),
  };
}

async function appWith(env: Record<string, string>, more: { config?: (config: Config) => Config; leave?: LeaveNudge } = {}) {
  const read = readConfig({ ...fewest, ...env });
  const config = more.config?.(read) ?? read;
  const store = memoryStore();
  const location: Location | undefined = config.location === undefined ? undefined : createLocation(config.location, { store, now: () => start + 2 * 60_000 });
  const app = await buildApp({ logger: false, config, location, leave: more.leave });
  return { app, store, location };
}

test("with LOCATION off, every location route is a 404 that says how, and the location token opens nothing", async () => {
  const { app } = await appWith({});
  for (const [method, url] of [["POST", positionsPath], ["GET", "/location"], ["GET", "/location/places"]] as const) {
    const reply = await app.inject({ method, url, headers: { authorization: "Bearer test-token-0123456789abcdef0123456789", ...tailnet }, payload: method === "POST" ? fix(start) : undefined });
    assert.deepEqual([reply.statusCode, reply.json()], [404, locationOff], url);
  }
  assert.equal((await app.inject({ method: "POST", url: positionsPath, headers: phone, payload: fix(start) })).statusCode, 401);
  assert.equal((await app.inject({ method: "GET", url: "/system/features", headers: { authorization: "Bearer test-token-0123456789abcdef0123456789" } })).json().location, undefined);
});

test("the location token only posts positions, and only as a Bearer header; it reads nothing, and the wall's token can't post", async () => {
  const { app } = await appWith(on);
  assert.equal((await app.inject({ method: "POST", url: positionsPath, headers: phone, payload: fix(start) })).statusCode, 200);
  for (const url of ["/location", "/location/places", "/system/status", "/wall"]) assert.equal((await app.inject({ method: "GET", url, headers: phone })).statusCode, 401, url);
  assert.equal((await app.inject({ method: "POST", url: "/location", headers: phone, payload: fix(start) })).statusCode, 401);
  assert.equal((await app.inject({ method: "POST", url: positionsPath, headers: tailnet, cookies: { hub_token: token }, payload: fix(start) })).statusCode, 401, "never as a cookie");
  assert.equal((await app.inject({ method: "POST", url: positionsPath, headers: { authorization: `Bearer ${fewest.WALL_TOKEN}`, ...tailnet }, payload: fix(start) })).statusCode, 401);
  assert.equal((await app.inject({ method: "POST", url: positionsPath, headers: { authorization: "Bearer wrong-token-0123456789abcdef0123456", ...tailnet }, payload: fix(start) })).statusCode, 401);
  assert.equal((await app.inject({ method: "GET", url: "/system/features", headers: { authorization: "Bearer test-token-0123456789abcdef0123456789" } })).json().location, true);
});

test("positions are taken only when Caddy says they came over Tailscale: a LAN address, a faked earlier hop or no proxy at all is refused, with the hub's token too", async () => {
  const { app, store } = await appWith(on);
  for (const forwarded of [undefined, "192.168.1.20", "100.64.0.2, 192.168.1.20", "172.18.0.4", "100.128.0.1"]) {
    for (const authorization of [`Bearer ${token}`, "Bearer test-token-0123456789abcdef0123456789"]) {
      const reply = await app.inject({ method: "POST", url: positionsPath, headers: { authorization, "x-forwarded-proto": "https", ...(forwarded === undefined ? {} : { "x-forwarded-for": forwarded }) }, payload: fix(start) });
      assert.deepEqual([reply.statusCode, reply.json()], [403, notTailnet], `${String(forwarded)} ${authorization.slice(7, 12)}`);
    }
  }
  assert.equal(store.lines(), 0, "nothing refused was kept");
  const ipv6 = await app.inject({ method: "POST", url: positionsPath, headers: { authorization: `Bearer ${token}`, "x-forwarded-for": "fd7a:115c:a1e0::5", "x-forwarded-proto": "https" }, payload: fix(start) });
  assert.equal(ipv6.statusCode, 200);
});

test("where he is is only ever told with the location app's own token: the phone's login, the hub's token and Jarvis's are refused over Tailscale too, and nothing is kept", async () => {
  const { app, store } = await appWith({ ...on, JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef01" });
  const { API_TOKEN: hubToken } = fewest;
  for (const who of [{ headers: { ...tailnet, authorization: `Bearer ${hubToken}` } }, { headers: { ...tailnet, authorization: "Bearer test-jarvis-token-0123456789abcdef01" } }, { headers: tailnet, cookies: { hub_token: hubToken } }]) {
    const reply = await app.inject({ method: "POST", url: positionsPath, ...who, payload: fix(start) });
    assert.deepEqual([reply.statusCode, reply.json()], [403, notLocationApp]);
  }
  assert.equal(store.lines(), 0);
  assert.equal((await app.inject({ method: "POST", url: positionsPath, headers: phone, payload: fix(start) })).statusCode, 200);
});

test("with LOCATION_LAN, positions are also taken from the server's own home /24 as Caddy saw it, still only over https and only with the location token", async () => {
  const { app, store } = await appWith({ ...on, LOCATION_LAN: "192.168.1.0/24" });
  const post = (headers: Record<string, string>) => app.inject({ method: "POST", url: positionsPath, headers, payload: fix(start) });
  const home = { "x-forwarded-for": "192.168.1.20", "x-forwarded-proto": "https" };
  assert.equal((await post({ authorization: `Bearer ${token}`, ...home })).statusCode, 200);
  assert.equal((await post({ authorization: `Bearer ${token}`, ...tailnet })).statusCode, 200, "Tailscale still works");
  assert.equal(store.lines(), 1, "the second was the same fix again");
  for (const forwarded of ["192.168.2.20", "192.168.1.20, 172.18.0.1", "172.18.0.1", "10.0.0.5"]) {
    const reply = await post({ authorization: `Bearer ${token}`, "x-forwarded-for": forwarded, "x-forwarded-proto": "https" });
    assert.deepEqual([reply.statusCode, reply.json()], [403, notTailnetOrLan], forwarded);
  }
  const plain = await post({ authorization: `Bearer ${token}`, "x-forwarded-for": "192.168.1.20", "x-forwarded-proto": "http" });
  assert.deepEqual([plain.statusCode, plain.json()], [403, notHttps]);
  assert.equal((await post({ authorization: `Bearer ${fewest.WALL_TOKEN}`, ...home })).statusCode, 401);
  assert.equal((await post(home)).statusCode, 401);
  assert.equal((await app.inject({ method: "GET", url: "/location", headers: { authorization: `Bearer ${token}`, ...home } })).statusCode, 401, "still reads nothing");
});

test("a Colota post is kept and answered 200 even when its fix is odd, so the phone never retries it forever; a body that isn't a position is a 400", async () => {
  const { app, store } = await appWith(on);
  const reply = await app.inject({ method: "POST", url: positionsPath, headers: phone, payload: [fix(start), fix(start + 60_000), { _type: "transition", event: "enter", desc: "a geofence" }] });
  assert.deepEqual([reply.statusCode, reply.json()], [200, { kept: 2, ignored: 1, changes: 1 }]);
  assert.equal(reply.headers["cache-control"], "no-store");
  assert.deepEqual((await app.inject({ method: "POST", url: positionsPath, headers: phone, payload: { lat: 200, lon: 0, acc: 1, tst: 1 } })).json(), { kept: 0, ignored: 1, changes: 0 });
  const bad = await app.inject({ method: "POST", url: positionsPath, headers: { ...phone, "content-type": "application/json" }, payload: "7" });
  assert.deepEqual([bad.statusCode, bad.json()], [400, notPositions]);
  assert.equal(store.lines(), 2);
  const big = await app.inject({ method: "POST", url: positionsPath, headers: phone, payload: Array(501).fill(fix(start)) });
  assert.equal(big.statusCode, 400);
});

test("the hub's token reads GET /location and GET /location/places, with names and times and never coordinates; the wall's token reads neither", async () => {
  const { app } = await appWith(on);
  await app.inject({ method: "POST", url: positionsPath, headers: phone, payload: [fix(start), fix(start + 60_000)] });
  const hub = { authorization: "Bearer test-token-0123456789abcdef0123456789" };
  const view = await app.inject({ method: "GET", url: "/location", headers: hub });
  assert.equal(view.statusCode, 200);
  assert.deepEqual(view.json().here, { id: "home", name: "Example Home", since: "2026-11-30T08:00:00.000Z" });
  const places = await app.inject({ method: "GET", url: "/location/places", headers: hub });
  assert.deepEqual(places.json().here, { name: "Example Home", since: "2026-11-30T08:00:00.000Z" });
  for (const body of [view.body, places.body]) assert.ok(!/"lat"|"lon"|0\.001/.test(body));
  for (const auth of [{ headers: { authorization: `Bearer ${fewest.WALL_TOKEN}` } }, { cookies: { wall_token: fewest.WALL_TOKEN } }, {}]) {
    for (const url of ["/location", "/location/places"]) assert.equal((await app.inject({ method: "GET", url, ...auth })).statusCode, 401, url);
  }
});

test("with LOCATION_HOME on, leaving the place called home stops the leave-now nudge even without who's home; off, the nudge is never told", async () => {
  for (const homeOn of [true, false]) {
    let watched: (() => number) | null = null;
    const leave = { watchHome: (next: () => number) => void (watched = next) } as unknown as LeaveNudge;
    const { app, location } = await appWith({ ...on, ...(homeOn ? { LOCATION_HOME: "on" } : {}) }, { leave, config: (config) => ({ ...config, features: { ...config.features, trainAlerts: true }, leave: { nudge: true, train: "07:14", walk: 12, spare: 0, link: null } }) });
    await app.inject({ method: "POST", url: positionsPath, headers: phone, payload: [fix(start), fix(start + 60_000)] });
    if (!homeOn) {
      assert.equal(watched, null);
      continue;
    }
    const seen = watched as unknown as () => number;
    assert.equal(seen(), 0);
    const away = (at: number) => ({ ...fix(at), lat: 0.02 });
    await app.inject({ method: "POST", url: positionsPath, headers: phone, payload: [away(start + 2 * 60_000), away(start + 3 * 60_000)] });
    assert.equal(seen(), 1);
    assert.equal(location?.home.departures(), 1);
  }
});

test("positions sent over plain http are refused even from the tailnet, so the token is never accepted in the clear", async () => {
  const { app, store } = await appWith(on);
  for (const proto of [undefined, "http"]) {
    const reply = await app.inject({ method: "POST", url: positionsPath, headers: { authorization: `Bearer ${token}`, "x-forwarded-for": "100.64.0.2", ...(proto === undefined ? {} : { "x-forwarded-proto": proto }) }, payload: fix(start) });
    assert.deepEqual([reply.statusCode, reply.json()], [403, notHttps], String(proto));
  }
  assert.equal(store.lines(), 0);
});
