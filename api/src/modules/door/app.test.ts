import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig, switchKeys } from "../../config.js";
import { checkFacts, eventKinds, titleFor, type EventSink, type Facts } from "../events/feed.js";
import { createLockdown, lockdownPath } from "../lockdown/lockdown.js";
import { createModes } from "../modes/modes.js";
import type { Notification } from "../notify/notifier.js";
import { pollMs, settleMs, watchMsOf } from "./machine.js";
import { doorAway, doorAwayClose, doorAwayMode, doorCallers, doorClearShape, doorFaulted, doorGuest, doorLocked, doorNoFault, doorNoSensor, doorNotClear, doorOff, doorPhoneOnly, doorSessions, doorShape, doorShut, doorSilent, doorStill, doorWrongYes } from "./routes.js";
import { doorParts } from "./setup.js";
import { pretendDoor } from "./stand-in.js";

const fewest = { ...Object.fromEntries(Object.values(switchKeys).map((name) => [name, "off"])), MODES: "on", WALL: "on", EVENTS: "on", API_TOKEN: "test-token-0123456789abcdef0123456789", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef01", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", LOGIN_GUARD: "off", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", NTFY_TOPIC: "test-topic" };
const hub = { authorization: `Bearer ${fewest.API_TOKEN}` };
const jarvis = { authorization: `Bearer ${fewest.JARVIS_API_TOKEN}` };
const wall = { authorization: `Bearer ${fewest.WALL_TOKEN}` };
const own = { origin: "https://hub.home", "sec-fetch-site": "same-origin" };
const atHome = { ...own, "x-forwarded-for": "192.168.1.23" };
const away = { ...own, "x-forwarded-for": "100.101.102.103" };
const on = { DOOR: "on", DOOR_OPENER: "192.168.1.60", DOOR_SENSOR: "192.168.1.61", DOOR_TRAVEL_SECONDS: "4" };

async function appWith(settings: Record<string, string>, more: { guest?: boolean; awayMode?: boolean; locked?: boolean; sessions?: boolean } = {}) {
  const config = readConfig({ ...fewest, ...settings, ...(more.locked === true ? { LOCKDOWN: "on" } : {}), ...(more.sessions === true ? { LOGIN_SESSIONS: "on" } : {}) });
  let at = Date.parse("2026-12-22T10:00:00.000Z");
  const now = () => new Date(at);
  const world = pretendDoor({ now, travelMs: 4000 });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  if (more.guest === true) await modes.set({ mode: "guest", by: "phone", until: null }, new Date());
  if (more.awayMode === true) await modes.set({ mode: "away", by: "phone", until: null }, new Date());
  const lockdown = more.locked === true ? createLockdown({ file: lockdownPath(await mkdtemp(join(tmpdir(), "door-lock-"))) }) : undefined;
  await lockdown?.load();
  const posted: { kind: string; audience: string; facts: Facts; title: string }[] = [];
  const events: EventSink = {
    post(kind, facts = {}) {
      assert.notEqual(checkFacts(kind, facts), null, JSON.stringify(facts));
      posted.push({ kind, audience: eventKinds[kind], facts, title: titleFor(kind, facts) });
      return null;
    },
  };
  const sent: Notification[] = [];
  const door = doorParts(config, { dir: await mkdtemp(join(tmpdir(), "door-")), now, fetcher: world.fetcher, locked: () => lockdown?.locked() === true, events, send: async (notification) => void sent.push(notification) });
  await door?.door.load();
  const app = await buildApp({ logger: false, config, modes, lockdown, door });
  const login = async () => {
    if (more.sessions !== true) return { cookie: `hub_token=${fewest.API_TOKEN}` };
    const reply = await app.inject({ method: "POST", url: "/auth/login", payload: { token: fewest.API_TOKEN } });
    return { cookie: `hub_session=${reply.cookies.find((one) => one.name === "hub_session")?.value ?? ""}` };
  };
  const run = async (ms: number) => {
    for (let passed = 0; passed < ms; passed += pollMs) {
      at += pollMs;
      await door?.door.tick();
    }
  };
  return { app, world, lockdown, posted, sent, login, run, door: door?.door };
}

const routes = [["GET", "/door"], ["POST", "/door/open"], ["POST", "/door/open/ask"], ["POST", "/door/close"], ["POST", "/door/stop"], ["POST", "/door/fault/clear"]] as const;

test("with DOOR off every route is a 404 that says so, nothing is made, and the phone isn't told of a door", async () => {
  const { app, door } = await appWith({});
  assert.equal(door, undefined);
  for (const [method, url] of routes) {
    const reply = await app.inject({ method, url, headers: hub });
    assert.deepEqual([reply.statusCode, reply.json()], [404, doorOff], url);
  }
  assert.equal((await app.inject({ url: "/system/features", headers: hub })).json().door, undefined);
  const lit = await appWith(on);
  assert.equal((await lit.app.inject({ url: "/system/features", headers: hub })).json().door, true);
});

test("every route needs a credential, and the wall's token gets nothing", async () => {
  const { app, world } = await appWith(on);
  for (const [method, url] of routes) {
    assert.equal((await app.inject({ method, url })).statusCode, 401, url);
    assert.ok([401, 403].includes((await app.inject({ method, url, headers: wall })).statusCode), url);
  }
  assert.deepEqual(world.asked.filter((one) => one.includes("Switch.Set")), []);
});

test("at home the phone opens and closes it, reads its state with the doorway's, and can stop it", async () => {
  const { app, world, login, run, posted } = await appWith(on);
  const phone = { ...(await login()), ...atHome };
  await run(pollMs);
  const read = await app.inject({ url: "/door", headers: phone });
  assert.deepEqual([read.statusCode, read.headers["cache-control"], read.json()], [200, "no-store", { state: "open", stopped: null, fault: null, doorway: { clear: true, shut: false, at: "2026-12-22T10:00:00.200Z" }, answering: true, closeWhy: null, away: false }]);
  const close = await app.inject({ method: "POST", url: "/door/close", headers: phone, payload: {} });
  assert.deepEqual([close.statusCode, close.json().state], [200, "checking"]);
  await run(settleMs);
  assert.deepEqual([(await app.inject({ url: "/door", headers: phone })).json().state, world.relayOn()], ["closing", false]);
  const stop = await app.inject({ method: "POST", url: "/door/stop", headers: phone });
  assert.deepEqual([stop.statusCode, stop.json().state, stop.json().stopped, world.relayOn()], [200, "stopped", "asked", true]);
  assert.deepEqual([(await app.inject({ method: "POST", url: "/door/stop", headers: phone })).statusCode, (await app.inject({ method: "POST", url: "/door/stop", headers: phone })).json()], [409, doorStill]);
  await app.inject({ method: "POST", url: "/door/close", headers: phone });
  await run(settleMs + watchMsOf(4000));
  assert.deepEqual([(await app.inject({ url: "/door", headers: phone })).json().state, world.relayOn()], ["closed", false]);
  const again = await app.inject({ method: "POST", url: "/door/close", headers: phone });
  assert.deepEqual([again.statusCode, again.json()], [409, doorShut]);
  const open = await app.inject({ method: "POST", url: "/door/open", headers: phone, payload: {} });
  assert.deepEqual([open.statusCode, open.json().state, world.relayOn()], [200, "opening", true]);
  assert.deepEqual(posted.map((event) => [event.kind, event.audience, event.facts.what, event.facts.by, event.title]), [
    ["door.moved", "owner", "closing", "phone", "The door started closing, from the phone"],
    ["door.moved", "owner", "stopped", "asked", "The door stopped: it was told to stop"],
    ["door.moved", "owner", "closing", "phone", "The door started closing, from the phone"],
    ["door.moved", "owner", "closed", "hub", "The door closed"],
    ["door.moved", "owner", "opened", "phone", "The door was opened, from the phone"],
  ]);
  for (const bad of [{ challenge: 1 }, { extra: true }, []]) assert.deepEqual([(await app.inject({ method: "POST", url: "/door/open", headers: phone, payload: bad })).statusCode], [400], JSON.stringify(bad));
  assert.deepEqual((await app.inject({ method: "POST", url: "/door/open", headers: phone, payload: { extra: 1 } })).json(), doorShape);
});

test("a close is refused while the doorway isn't clear or its sensor is silent, and a silent opener is a 502", async () => {
  const { app, world, login } = await appWith(on);
  const phone = { ...(await login()), ...atHome };
  world.dog(true);
  const blocked = await app.inject({ method: "POST", url: "/door/close", headers: phone });
  assert.deepEqual([blocked.statusCode, blocked.json()], [409, doorNotClear]);
  world.dog(false);
  world.sensorGone(true);
  const silent = await app.inject({ method: "POST", url: "/door/close", headers: phone });
  assert.deepEqual([silent.statusCode, silent.json()], [409, doorNoSensor]);
  world.openerGone(true);
  const gone = await app.inject({ method: "POST", url: "/door/open", headers: phone });
  assert.deepEqual([gone.statusCode, gone.json()], [502, doorSilent]);
  assert.deepEqual(world.asked.filter((one) => one.includes("on=false")), []);
});

test("away from home the phone can't close it at all, and opens it only with a yes asked from the same login, good once and for two minutes", async () => {
  const { app, world, login, run, posted } = await appWith(on, { sessions: true });
  const cookie = await login();
  const phone = { ...cookie, ...away };
  await app.inject({ method: "POST", url: "/door/close", headers: { ...cookie, ...atHome } });
  await run(settleMs + watchMsOf(4000));
  assert.equal(world.relayOn(), false);
  assert.equal((await app.inject({ url: "/door", headers: phone })).json().away, true);
  for (const headers of [phone, { ...cookie, ...own }, { ...cookie, ...own, "x-forwarded-for": "192.168.1.23, 8.8.8.8" }]) {
    const close = await app.inject({ method: "POST", url: "/door/close", headers });
    assert.deepEqual([close.statusCode, close.json()], [403, doorAwayClose]);
    const open = await app.inject({ method: "POST", url: "/door/open", headers });
    assert.deepEqual([open.statusCode, open.json()], [409, doorAway]);
  }
  assert.equal(world.relayOn(), false);
  const guess = await app.inject({ method: "POST", url: "/door/open", headers: phone, payload: { challenge: "0".repeat(32) } });
  assert.deepEqual([guess.statusCode, guess.json()], [403, doorWrongYes]);
  const asked = await app.inject({ method: "POST", url: "/door/open/ask", headers: phone });
  assert.equal(asked.statusCode, 200);
  assert.match(asked.json().challenge, /^[0-9a-f]{32}$/);
  const other = { ...(await login()), ...away };
  assert.equal((await app.inject({ method: "POST", url: "/door/open", headers: other, payload: { challenge: asked.json().challenge } })).statusCode, 403);
  assert.equal((await app.inject({ method: "POST", url: "/door/open", headers: phone, payload: { challenge: asked.json().challenge } })).statusCode, 403, "a yes shown to another login is spent");
  const fresh = (await app.inject({ method: "POST", url: "/door/open/ask", headers: phone })).json().challenge;
  const open = await app.inject({ method: "POST", url: "/door/open", headers: phone, payload: { challenge: fresh } });
  assert.deepEqual([open.statusCode, open.json().state, world.relayOn()], [200, "opening", true]);
  assert.deepEqual([posted.at(-1)?.facts.by, posted.at(-1)?.title], ["away", "The door was opened, from the phone, from away, after a yes"]);
  const replay = await app.inject({ method: "POST", url: "/door/open", headers: phone, payload: { challenge: fresh } });
  assert.deepEqual([replay.statusCode, replay.json()], [403, doorWrongYes]);
  for (const headers of [hub, jarvis, { ...hub, ...away }, { ...cookie, "x-forwarded-for": "100.101.102.103" }, { ...cookie, ...away, origin: "https://evil.example" }]) {
    const reply = await app.inject({ method: "POST", url: "/door/open/ask", headers });
    assert.deepEqual([reply.statusCode, reply.json()], [403, doorPhoneOnly]);
  }
  const stale = (await app.inject({ method: "POST", url: "/door/open/ask", headers: phone })).json().challenge;
  const crossed = await app.inject({ method: "POST", url: "/door/open", headers: { ...cookie, "x-forwarded-for": "100.101.102.103", origin: "https://evil.example" }, payload: { challenge: stale } });
  assert.deepEqual([crossed.statusCode, crossed.json()], [403, doorPhoneOnly]);
});

test("without logins per device an away yes can't be tied to a login, so opening from away says what's needed", async () => {
  const { app, login, world } = await appWith(on);
  const phone = { ...(await login()), ...away };
  const asked = await app.inject({ method: "POST", url: "/door/open/ask", headers: phone });
  assert.deepEqual([asked.statusCode, asked.json()], [403, doorSessions]);
  const open = await app.inject({ method: "POST", url: "/door/open", headers: phone, payload: { challenge: "0".repeat(32) } });
  assert.deepEqual([open.statusCode, open.json()], [403, doorSessions]);
  assert.deepEqual(world.asked.filter((one) => one.includes("Switch.Set")), []);
});

test("Jarvis's token and the hub's open, close and stop it by voice or a tool, but never close it in away mode", async () => {
  const { app, world, run, posted } = await appWith(on);
  const close = await app.inject({ method: "POST", url: "/door/close", headers: jarvis });
  assert.deepEqual([close.statusCode, close.json().state, close.json().away], [200, "checking", false]);
  await run(settleMs);
  assert.equal((await app.inject({ method: "POST", url: "/door/stop", headers: hub })).statusCode, 200);
  assert.equal((await app.inject({ method: "POST", url: "/door/open", headers: hub })).statusCode, 200);
  assert.deepEqual(posted.map((event) => `${String(event.facts.what)} ${String(event.facts.by)}`), ["closing voice", "stopped asked", "opened claude"]);
  assert.equal((await app.inject({ url: "/door", headers: jarvis })).statusCode, 200);
  const gone = await appWith(on, { awayMode: true });
  for (const headers of [jarvis, hub]) {
    const refused = await gone.app.inject({ method: "POST", url: "/door/close", headers });
    assert.deepEqual([refused.statusCode, refused.json()], [403, doorAwayMode]);
  }
  assert.deepEqual(gone.world.asked.filter((one) => one.includes("Switch.Set")), []);
  assert.equal(world.relayOn(), true);
});

test("in guest mode only the phone's login opens or closes it: Jarvis's token and the hub's are refused and read nothing, though they may still stop it", async () => {
  const { app, world, login, run } = await appWith(on, { guest: true });
  for (const headers of [jarvis, hub]) {
    for (const [method, url] of [["GET", "/door"], ["POST", "/door/open"], ["POST", "/door/close"]] as const) {
      const reply = await app.inject({ method, url, headers });
      assert.deepEqual([reply.statusCode, reply.json()], [409, doorGuest], url);
    }
  }
  assert.deepEqual(world.asked.filter((one) => one.includes("Switch.Set")), []);
  const phone = { ...(await login()), ...atHome };
  assert.equal((await app.inject({ url: "/door", headers: phone })).statusCode, 200);
  assert.equal((await app.inject({ method: "POST", url: "/door/close", headers: phone })).statusCode, 200);
  await run(settleMs);
  assert.equal(world.relayOn(), false);
  const stop = await app.inject({ method: "POST", url: "/door/stop", headers: jarvis });
  assert.deepEqual([stop.statusCode, stop.json(), world.relayOn()], [200, { state: "stopped" }, true]);
});

test("in lockdown nothing opens or closes and nothing is read, for anyone; a close under way is stopped", async () => {
  const { app, world, login, lockdown, run, door } = await appWith(on, { locked: true, sessions: true });
  const phone = { ...(await login()), ...atHome };
  assert.equal((await app.inject({ method: "POST", url: "/door/close", headers: phone })).statusCode, 200);
  await run(settleMs);
  assert.equal(world.relayOn(), false);
  await lockdown?.lock("phone", new Date());
  await run(pollMs);
  assert.deepEqual([world.relayOn(), door?.view().state, door?.view().stopped, door?.view().fault], [true, "stopped", "lockdown", null]);
  const sent = world.asked.length;
  for (const headers of [phone, hub, jarvis]) {
    for (const [method, url] of [["GET", "/door"], ["POST", "/door/open"], ["POST", "/door/open/ask"], ["POST", "/door/close"], ["POST", "/door/fault/clear"]] as const) {
      if (url !== "/door" && url !== "/door/open" && url !== "/door/close" && headers !== phone) continue;
      const reply = await app.inject({ method, url, headers, ...(url === "/door/fault/clear" ? { payload: { yes: "clear" } } : {}) });
      assert.deepEqual([reply.statusCode, reply.json()], [423, doorLocked], url);
    }
  }
  assert.equal(world.asked.length, sent);
});

test("a fault pings the phone urgently, refuses every close, and is cleared only by a tap on the phone's own page", async () => {
  const { app, world, login, run, sent, posted } = await appWith(on);
  const phone = { ...(await login()), ...atHome };
  const none = await app.inject({ method: "POST", url: "/door/fault/clear", headers: phone, payload: { yes: "clear" } });
  assert.deepEqual([none.statusCode, none.json()], [409, doorNoFault]);
  await app.inject({ method: "POST", url: "/door/close", headers: phone });
  await run(settleMs + pollMs);
  world.sensorGone(true);
  await run(pollMs);
  assert.equal(world.relayOn(), true);
  assert.deepEqual(sent.map((note) => [note.title, note.urgent, note.unbatched, note.priority, note.click]), [["The door stopped with a fault", true, true, 5, "https://hub.home/#room"]]);
  assert.match(sent[0].message, /the doorway sensor stopped answering while the door was closing/);
  assert.deepEqual(posted.slice(-2).map((event) => event.title), ["The door stopped: the doorway sensor stopped answering", "The door has a fault: the doorway sensor stopped answering"]);
  world.sensorGone(false);
  const read = (await app.inject({ url: "/door", headers: phone })).json();
  assert.deepEqual([read.state, read.stopped, read.fault.why, read.closeWhy], ["stopped", "sensor", "sensor", "fault"]);
  for (const headers of [phone, jarvis, hub]) {
    const refused = await app.inject({ method: "POST", url: "/door/close", headers });
    assert.deepEqual([refused.statusCode, refused.json()], [409, doorFaulted]);
  }
  for (const headers of [jarvis, hub, { ...hub, ...own }, { cookie: phone.cookie }, { ...phone, origin: "https://evil.example" }, { ...phone, "sec-fetch-site": "cross-site" }]) {
    const refused = await app.inject({ method: "POST", url: "/door/fault/clear", headers, payload: { yes: "clear" } });
    assert.deepEqual([refused.statusCode, refused.json()], [403, doorPhoneOnly]);
  }
  for (const payload of [{}, { yes: "yes" }, { yes: "clear", more: 1 }]) assert.deepEqual((await app.inject({ method: "POST", url: "/door/fault/clear", headers: phone, payload })).json(), doorClearShape);
  const cleared = await app.inject({ method: "POST", url: "/door/fault/clear", headers: phone, payload: { yes: "clear" } });
  assert.deepEqual([cleared.statusCode, cleared.json().fault, posted.at(-1)?.title], [200, null, "The door's fault was cleared from the phone"]);
  assert.equal((await app.inject({ method: "POST", url: "/door/close", headers: phone })).statusCode, 200);
  assert.equal(sent.length, 1);
});

test("the callers line is what any other credential is told", async () => {
  assert.match(doorCallers.error, /never by the wall/);
});
