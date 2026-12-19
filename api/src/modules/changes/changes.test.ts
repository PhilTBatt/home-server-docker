import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import type { Caller } from "../../caller.js";
import { backsOff, backWaiting, createTalkDesk, notRunning, seenMs } from "../talk/desk.js";
import { backHeader, talk } from "../talk/routes.js";
import { createPrivacyStores } from "../privacy/stores.js";
import { changesMost, changesStore, createChanges, readChanges, type Change } from "./changes.js";
import { changesByJarvis, changesFromPhil, changesGuest, changesNoSuch, changesOneWay, changesRoutes, changesShape, changesTalkOff } from "./routes.js";

const milk: Change = { id: "0a1b2c3d", at: "2026-12-18T15:00:00.000Z", what: "added milk to the shopping list", way: "back", why: null };
const film: Change = { id: "0a1b2c3e", at: "2026-12-18T14:00:00.000Z", what: "asked for a film", way: "none", why: "it's already on its way" };

test("Jarvis's list is taken only in the shape he sends, tidied, and anything else is refused whole", () => {
  assert.deepEqual(readChanges({ changes: [milk, film] }), [milk, film]);
  assert.equal(readChanges({ changes: [{ ...milk, what: "added \u202emilk\n\nto it" }] })?.[0].what, "added milk to it");
  for (const bad of [null, [], {}, { changes: {} }, { changes: [], more: 1 }, { changes: [null] }, { changes: [{ ...milk, id: "x" }] }, { changes: [milk, milk] }, { changes: [{ ...milk, at: "now" }] }, { changes: [{ ...milk, what: " " }] }, { changes: [{ ...milk, what: 5 }] }, { changes: [{ ...milk, way: "maybe" }] }, { changes: [{ ...milk, why: "no" }] }, { changes: [{ ...film, why: null }] }, { changes: [{ ...milk, extra: 1 }] }, { changes: Array.from({ length: changesMost + 1 }, (_one, at) => ({ ...milk, id: at.toString(16).padStart(8, "0") })) }]) assert.equal(readChanges(bad), null, JSON.stringify(bad)?.slice(0, 80));
});

async function rig() {
  const clock = { at: 1_000_000 };
  const who: { caller: Caller; guest: boolean } = { caller: "login", guest: false };
  const desk = createTalkDesk();
  const app = Fastify();
  app.decorateRequest("caller", "none");
  app.addHook("onRequest", async (request) => void (request.caller = who.caller));
  app.register(talk, { prefix: "/talk", features: { talk: true } as never, desk, now: () => clock.at, waitMs: 1 });
  app.register(changesRoutes, { prefix: "/changes", changes: createChanges(), desk, guestNow: () => who.guest, now: () => clock.at });
  await app.ready();
  const as = async (caller: Caller, method: "GET" | "PUT" | "POST", url: string, payload?: object) => {
    who.caller = caller;
    const reply = await app.inject({ method, url, ...(payload === undefined ? {} : { payload }) });
    return { status: reply.statusCode, body: reply.body === "" ? null : reply.headers["content-type"]?.toString().startsWith("application/json") === true ? reply.json() : reply.body, headers: reply.headers };
  };
  return { as, clock, who, desk };
}

test("the phone sees what he changed, a tap waits for Jarvis by that change's id, and he takes it once", async () => {
  const { as } = await rig();
  assert.deepEqual((await as("login", "GET", "/changes")).body, { told: false, running: false, changes: [] });
  assert.deepEqual((await as("jarvis", "PUT", "/changes", { changes: [milk, film] })).body, { done: true });
  await as("jarvis", "GET", "/talk/next?backs=1");
  assert.deepEqual((await as("login", "GET", "/changes")).body, { told: true, running: true, changes: [milk, film] });
  const tapped = await as("login", "POST", `/changes/${milk.id}/back`, {});
  assert.equal(tapped.status, 202);
  assert.deepEqual([(await as("login", "POST", `/changes/${milk.id}/back`, {})).status, (await as("login", "POST", `/changes/${milk.id}/back`, {})).body], [409, { error: backWaiting }], "a double tap is one");
  const id = (tapped.body as { id: string }).id;
  assert.equal((await as("jarvis", "GET", "/talk/next")).status, 204, "a Jarvis that doesn't ask for them never gets one");
  const taken = await as("jarvis", "GET", "/talk/next?backs=1");
  assert.deepEqual([taken.status, taken.headers["talk-id"], taken.headers[backHeader], taken.body], [200, id, milk.id, null]);
  assert.equal((await as("jarvis", "GET", "/talk/next?backs=1")).status, 204);
  await as("jarvis", "POST", `/talk/${id}/reply`, { text: "Took milk off.", voice: false });
  assert.equal(((await as("login", "GET", `/talk/${id}`)).body as { text: string }).text, "Took milk off.");
});

test("only Jarvis says what he changed, only Phil asks for it back, and what can't go back or isn't there is refused", async () => {
  const { as, clock, who } = await rig();
  for (const caller of ["login", "wall", "none"] as const) assert.deepEqual((await as(caller, "PUT", "/changes", { changes: [] })).body, changesByJarvis, caller);
  assert.deepEqual((await as("jarvis", "PUT", "/changes", { changes: [{}] })).body, changesShape);
  await as("hub", "PUT", "/changes", { changes: [milk, film] });
  await as("jarvis", "GET", "/talk/next?backs=1");
  assert.deepEqual([(await as("jarvis", "POST", `/changes/${milk.id}/back`, {})).status, (await as("jarvis", "POST", `/changes/${milk.id}/back`, {})).body], [403, changesFromPhil], "he can't ask himself");
  assert.deepEqual((await as("login", "POST", `/changes/${film.id}/back`, {})).body, changesOneWay);
  for (const id of ["ffffffff", "nope", "..%2Fx"]) assert.deepEqual((await as("login", "POST", `/changes/${id}/back`, {})).body, changesNoSuch);
  who.guest = true;
  assert.deepEqual([(await as("login", "GET", "/changes")).body, (await as("login", "POST", `/changes/${milk.id}/back`, {})).body], [{ told: true, running: true, changes: [], guest: true }, changesGuest], "a guest sees nothing and changes nothing");
  who.guest = false;
  clock.at += seenMs + 1;
  assert.deepEqual([(await as("login", "POST", `/changes/${milk.id}/back`, {})).status, (await as("login", "POST", `/changes/${milk.id}/back`, {})).body], [503, { error: notRunning }]);
  await as("jarvis", "GET", "/talk/next");
  assert.deepEqual((await as("login", "POST", `/changes/${milk.id}/back`, {})).body, { error: backsOff }, "an older Jarvis is said, not left waiting");
});

test("a change is listed for a day, can't be asked for after it, and is named on the list of what the hub knows about him", async () => {
  const { as, clock } = await rig();
  await as("jarvis", "PUT", "/changes", { changes: [milk, film] });
  clock.at = Date.parse("2026-12-19T14:30:00.000Z");
  assert.deepEqual(((await as("login", "GET", "/changes")).body as { changes: Change[] }).changes, [milk]);
  clock.at = Date.parse(milk.at) + 86_400_000;
  assert.deepEqual(((await as("login", "GET", "/changes")).body as { changes: Change[] }).changes, []);
  assert.deepEqual((await as("login", "POST", `/changes/${milk.id}/back`, {})).body, changesNoSuch);
  const changes = createChanges();
  changes.tell([milk, film]);
  const stores = createPrivacyStores({ forgetOn: true });
  stores.add(changesStore(changes));
  const [row] = await stores.list(new Date("2026-12-18T15:30:00.000Z"));
  assert.deepEqual([row.id, row.items, row.oldest, row.forget, row.place], ["jarvis-changes", 2, film.at, "no", "jarvis"]);
});

test("with TALK off there's no list and nothing to tap, and the real app guards it like the rest", async () => {
  const switches = ["ALERTS", "HEARTBEAT", "DAILY_SUMMARY", "MEMORY_INBOX", "MEMORY_UPLOAD", "DEALS", "FIND_PHONE", "TRAINS", "TRAIN_ALERTS", "EXPIRY_ALERTS", "WATCHERS", "CATCH_UP", "MODES", "REMINDERS", "CHORES", "SESSIONS", "SPOTIFY", "TALK", "WALL", "PROJECTOR", "MORNING", "SWITCHES", "EVENTS"];
  const env = { API_TOKEN: "test-token-0123456789abcdef0123456789", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef01", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", LOGIN_GUARD: "off", ...Object.fromEntries(switches.map((name) => [name, "off"])) };
  const bearer = { authorization: `Bearer ${env.API_TOKEN}` };
  const off = await buildApp({ logger: false, config: readConfig(env) });
  assert.deepEqual((await off.inject({ method: "GET", url: "/changes", headers: bearer })).json(), changesTalkOff);
  assert.equal((await off.inject({ method: "GET", url: "/changes" })).statusCode, 401);
  const on = await buildApp({ logger: false, config: readConfig({ ...env, TALK: "on" }) });
  assert.equal((await on.inject({ method: "PUT", url: "/changes", headers: { authorization: `Bearer ${env.JARVIS_API_TOKEN}` }, payload: { changes: [{ ...milk, at: new Date().toISOString() }] } })).statusCode, 200);
  assert.equal((await on.inject({ method: "GET", url: "/changes", headers: bearer })).json().changes.length, 1);
});
