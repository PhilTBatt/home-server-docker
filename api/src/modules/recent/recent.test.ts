import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Fastify from "fastify";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import type { Caller } from "../../caller.js";
import { createTalkDesk } from "../talk/desk.js";
import { talk } from "../talk/routes.js";
import { createChanges, type Change } from "../changes/changes.js";
import { createPrivacyStores } from "../privacy/stores.js";
import { recentStore } from "./privacy.js";
import { createLockdown, lockdownPath } from "../lockdown/lockdown.js";
import { createRecent, readSaid, recentAllMost, recentKeepMs, recentMost, recentSaidMost, type RecentItem, type RecentView } from "./recent.js";
import { recentByJarvis, recentGuest, recentHidden, recentLocked, recentReaders, recentRoutes, recentShape, recentTalkOff, type RecentShut } from "./routes.js";

const start = Date.parse("2026-12-19T14:00:00.000Z");
const iso = (ms: number) => new Date(ms).toISOString();
const milk = { at: iso(start), where: "phone", said: "add milk to the shopping list", answer: "Milk's on the list.", missing: null } as const;
const added: Change = { id: "0a1b2c3d", at: iso(start + 5_000), what: "added milk to the shopping list", way: "back", why: null };

test("what Jarvis sends is taken only in its own shape, tidied, and anything else is refused whole", () => {
  assert.deepEqual(readSaid(milk, start + 10_000), milk);
  assert.equal(readSaid({ ...milk, said: "add \u202emilk\n\nplease" }, start)?.said, "add milk please");
  assert.equal(readSaid({ ...milk, answer: "Done.\u200b\n\n\n\nMilk." }, start)?.answer, "Done.\n\nMilk.");
  assert.deepEqual(readSaid({ ...milk, at: iso(start + 30_000) }, start)?.at, iso(start), "a clock a little ahead is pulled back to now");
  assert.deepEqual(readSaid({ ...milk, answer: null, missing: "outside" }, start)?.missing, "outside");
  const bad = [null, [], {}, { ...milk, more: 1 }, { ...milk, where: "wall" }, { ...milk, where: "guest" }, { ...milk, said: " " }, { ...milk, said: 5 }, { ...milk, said: "x".repeat(recentSaidMost * 4 + 1) }, { ...milk, answer: "" }, { ...milk, answer: "x".repeat(4001) }, { ...milk, answer: null }, { ...milk, missing: "outside" }, { ...milk, answer: null, missing: "sound" }, { ...milk, at: "now" }, { ...milk, at: iso(start - recentKeepMs) }, { ...milk, at: iso(start + 61_000) }];
  for (const one of bad) assert.equal(readSaid(one, start), null, JSON.stringify(one)?.slice(0, 80));
});

test("Recent keeps the newest 40 and 60,000 characters in all, in time order, for a day", () => {
  const recent = createRecent();
  for (let at = 0; at < recentMost + 5; at++) recent.add({ ...milk, at: iso(start + at * 1000), said: `thing ${at}` }, start + 60_000);
  const changes = createChanges();
  let view = recent.view(changes, true, start + 60_000);
  assert.equal(view.items.length, recentMost);
  assert.deepEqual([view.items[0].kind === "said" && view.items[0].said, view.items.at(-1)?.kind === "said" && view.items.at(-1)], ["thing 5", { kind: "said", ...milk, id: view.items.at(-1)?.id, at: iso(start + 44_000), said: "thing 44" }]);
  const long = createRecent();
  const answer = "a".repeat(4000);
  let dropped = 0;
  for (let at = 0; at < 20; at++) dropped += long.add({ ...milk, at: iso(start + at), answer }, start + 1000)?.dropped ?? 0;
  const held = long.kept(start + 1000).items;
  assert.ok(held * (4000 + milk.said.length) <= recentAllMost && (held + 1) * (4000 + milk.said.length) > recentAllMost, `held ${held}`);
  assert.equal(dropped, 20 - held);
  const early = createRecent();
  early.add({ ...milk, at: iso(start + 2000), said: "second" }, start + 3000);
  early.add({ ...milk, at: iso(start + 1000), said: "first" }, start + 3000);
  assert.deepEqual(early.view(changes, true, start + 3000).items.map((one) => one.kind === "said" && one.said), ["first", "second"]);
  view = early.view(changes, true, start + 1000 + recentKeepMs);
  assert.deepEqual(view.items.map((one) => one.kind === "said" && one.said), ["second"]);
  assert.deepEqual(early.view(changes, true, start + 2000 + recentKeepMs).items, []);
});

async function rig() {
  const clock = { at: start + 10_000 };
  const who: { caller: Caller; shut: RecentShut } = { caller: "login", shut: null };
  const desk = createTalkDesk();
  const changes = createChanges();
  const locked = { on: false };
  const recent = createRecent({ locked: () => locked.on });
  const app = Fastify();
  app.decorateRequest("caller", "none");
  app.addHook("onRequest", async (request) => void (request.caller = who.caller));
  app.register(talk, { prefix: "/talk", features: { talk: true } as never, desk, now: () => clock.at, waitMs: 1 });
  app.register(recentRoutes, { prefix: "/recent", recent, changes, desk, shut: () => (locked.on ? "locked" : who.shut), now: () => clock.at });
  await app.ready();
  const as = async (caller: Caller, method: "GET" | "POST" | "DELETE", url: string, payload?: object) => {
    who.caller = caller;
    const reply = await app.inject({ method, url, ...(payload === undefined ? {} : { payload }) });
    return { status: reply.statusCode, body: reply.body === "" ? null : reply.json() };
  };
  return { as, clock, who, desk, changes, recent, locked };
}

test("only Jarvis's own token puts things on Recent, only Phil's login reads or clears it, and the wall never does", async () => {
  const { as, changes } = await rig();
  for (const caller of ["login", "hub", "wall", "none", "deckbuilder", "location"] as const) assert.deepEqual([(await as(caller, "POST", "/recent", milk)).status, (await as(caller, "POST", "/recent", milk)).body], [403, recentByJarvis], caller);
  assert.equal((await as("jarvis", "POST", "/recent", milk)).status, 201);
  assert.deepEqual((await as("jarvis", "POST", "/recent", { ...milk, where: "wall" })).body, recentShape);
  for (const caller of ["jarvis", "hub", "wall", "none"] as const) {
    assert.deepEqual([(await as(caller, "GET", "/recent")).status, (await as(caller, "GET", "/recent")).body], [403, recentReaders], caller);
    assert.deepEqual((await as(caller, "DELETE", "/recent")).body, recentReaders, caller);
  }
  await as("jarvis", "GET", "/talk/next?backs=1");
  changes.tell([added]);
  const view = (await as("login", "GET", "/recent")).body as RecentView;
  assert.deepEqual(view.items.map((one: RecentItem) => one.kind), ["said", "did"], "what he did after the question comes after it");
  assert.deepEqual([view.running, view.told, view.items[1]], [true, true, { kind: "did", ...added }]);
  assert.deepEqual((await as("login", "DELETE", "/recent")).body, { cleared: 1 });
  assert.deepEqual(((await as("login", "GET", "/recent")).body as RecentView).items.map((one) => one.kind), ["did"], "clearing Recent leaves the undo list alone");
});

test("guest mode records nothing and hides what's there at once, and a lockdown empties it", async () => {
  const { as, who, recent, locked } = await rig();
  await as("jarvis", "POST", "/recent", milk);
  who.shut = "guest";
  assert.deepEqual([(await as("jarvis", "POST", "/recent", { ...milk, said: "a guest's question" })).status, (await as("jarvis", "POST", "/recent", milk)).body], [403, recentGuest]);
  assert.deepEqual((await as("login", "GET", "/recent")).body, { running: false, told: false, items: [], guest: true });
  assert.deepEqual((await as("login", "DELETE", "/recent")).body, recentHidden);
  who.shut = null;
  assert.deepEqual(((await as("login", "GET", "/recent")).body as RecentView).items.map((one) => one.kind === "said" && one.said), [milk.said], "it comes back as it was when guest mode goes, with nothing of the guest's");
  locked.on = true;
  assert.deepEqual([(await as("login", "GET", "/recent")).status, (await as("login", "GET", "/recent")).body], [423, recentLocked]);
  assert.deepEqual([(await as("jarvis", "POST", "/recent", milk)).status, (await as("jarvis", "POST", "/recent", milk)).body], [423, recentLocked]);
  locked.on = false;
  assert.deepEqual(recent.kept(start + 10_000), { items: 0, oldest: null }, "undoing the lockdown doesn't bring it back");
  await as("jarvis", "POST", "/recent", milk);
  locked.on = true;
  assert.equal(recent.kept(start + 10_000).items, 0, "anything that asks while locked finds it empty");
  locked.on = false;
  assert.equal(recent.add(milk, start + 10_000)?.dropped, 0);
});

test("a lockdown is refused at the door and in the store, each on its own", async () => {
  const locked = { on: true };
  const store = createRecent({ locked: () => locked.on });
  assert.equal(store.add(milk, start + 1000), null);
  locked.on = false;
  assert.equal(store.kept(start + 1000).items, 0);
  const open = createRecent();
  open.add(milk, start + 1000);
  const app = Fastify();
  app.decorateRequest("caller", "none");
  app.addHook("onRequest", async (request) => void (request.caller = "jarvis"));
  app.register(recentRoutes, { prefix: "/recent", recent: open, changes: createChanges(), desk: createTalkDesk(), shut: () => "locked", now: () => start + 1000 });
  const reply = await app.inject({ method: "POST", url: "/recent", payload: milk });
  assert.deepEqual([reply.statusCode, reply.json()], [423, recentLocked]);
  assert.equal(open.kept(start + 1000).items, 0, "and what was there is gone");
});

test("Recent is listed under what the hub knows about Phil, and Forget empties it", async () => {
  const recent = createRecent();
  recent.add(milk, start + 1000);
  recent.add({ ...milk, at: iso(start + 500), said: "what's on today" }, start + 1000);
  const stores = createPrivacyStores({ forgetOn: true });
  stores.add(recentStore(recent));
  const [row] = await stores.list(new Date(start + 2000));
  assert.deepEqual([row.id, row.items, row.oldest, row.forget, row.place], ["jarvis-recent", 2, milk.at, "yes", "memory"]);
  const forgot = await stores.forget("jarvis-recent", new Date(start + 2000));
  assert.ok("done" in forgot && forgot.row.items === 0);
  assert.equal(recent.kept(start + 2000).items, 0);
});

test("with TALK off there's no Recent, and in the real app the wall's credential and the hub's token are refused", async () => {
  const switches = ["ALERTS", "HEARTBEAT", "DAILY_SUMMARY", "MEMORY_INBOX", "MEMORY_UPLOAD", "DEALS", "FIND_PHONE", "TRAINS", "TRAIN_ALERTS", "EXPIRY_ALERTS", "WATCHERS", "CATCH_UP", "MODES", "REMINDERS", "CHORES", "SESSIONS", "SPOTIFY", "TALK", "WALL", "PROJECTOR", "MORNING", "SWITCHES", "EVENTS"];
  const env = { API_TOKEN: "test-token-0123456789abcdef0123456789", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef01", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", LOGIN_GUARD: "off", ...Object.fromEntries(switches.map((name) => [name, "off"])) };
  const hub = { authorization: `Bearer ${env.API_TOKEN}` };
  const jarvis = { authorization: `Bearer ${env.JARVIS_API_TOKEN}` };
  const off = await buildApp({ logger: false, config: readConfig(env) });
  assert.deepEqual((await off.inject({ method: "POST", url: "/recent", headers: jarvis, payload: { ...milk, at: new Date().toISOString() } })).json(), recentTalkOff);
  assert.equal((await off.inject({ method: "GET", url: "/recent" })).statusCode, 401);
  const on = await buildApp({ logger: false, config: readConfig({ ...env, TALK: "on", WALL: "on" }) });
  assert.equal((await on.inject({ method: "POST", url: "/recent", headers: jarvis, payload: { ...milk, at: new Date().toISOString() } })).statusCode, 201);
  assert.equal((await on.inject({ method: "POST", url: "/recent", headers: hub, payload: { ...milk, at: new Date().toISOString() } })).statusCode, 403);
  for (const wall of [{ authorization: `Bearer ${env.WALL_TOKEN}` }, { cookie: `wall_token=${env.WALL_TOKEN}` }]) assert.equal((await on.inject({ method: "GET", url: "/recent", headers: wall })).statusCode, 401, JSON.stringify(Object.keys(wall)));
  assert.deepEqual((await on.inject({ method: "GET", url: "/recent", headers: hub })).json(), recentReaders);
  assert.deepEqual((await on.inject({ method: "GET", url: "/recent", headers: { cookie: `hub_token=${env.API_TOKEN}` } })).json().items.map((one: RecentItem) => one.kind === "said" && one.said), [milk.said]);
  const listed = await buildApp({ logger: false, config: readConfig({ ...env, TALK: "on", PRIVACY: "on" }) });
  const rows = (await listed.inject({ method: "GET", url: "/privacy", headers: hub })).json().stores as { id: string }[];
  assert.ok(rows.some((row) => row.id === "jarvis-recent"), "it's on the privacy page");
});

test("a lockdown starting empties Recent at that moment, so one that's undone before anything reads Recent leaves nothing of what was said", async () => {
  const env = { API_TOKEN: "test-token-0123456789abcdef0123456789", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef01", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", LOGIN_GUARD: "off", ...Object.fromEntries(["ALERTS", "HEARTBEAT", "DAILY_SUMMARY", "MEMORY_INBOX", "MEMORY_UPLOAD", "DEALS", "FIND_PHONE", "TRAINS", "TRAIN_ALERTS", "EXPIRY_ALERTS", "WATCHERS", "CATCH_UP", "MODES", "REMINDERS", "CHORES", "SESSIONS", "SPOTIFY", "PROJECTOR", "MORNING", "SWITCHES", "EVENTS"].map((name) => [name, "off"])), TALK: "on", WALL: "on", LOCKDOWN: "on" };
  const jarvis = { authorization: `Bearer ${env.JARVIS_API_TOKEN}` };
  const login = { cookie: `hub_token=${env.API_TOKEN}` };
  const lockdown = createLockdown({ file: lockdownPath(await mkdtemp(join(tmpdir(), "recent-lock-"))) });
  await lockdown.load();
  const now = new Date();
  assert.equal(await lockdown.setPin("246810", null, now), "set");
  const app = await buildApp({ logger: false, config: readConfig(env), lockdown });
  const said = async () => ((await app.inject({ method: "GET", url: "/recent", headers: login })).json() as RecentView).items.filter((one) => one.kind === "said").length;
  assert.equal((await app.inject({ method: "POST", url: "/recent", headers: jarvis, payload: { ...milk, at: now.toISOString() } })).statusCode, 201);
  assert.equal(await said(), 1);
  assert.equal((await lockdown.lock("phone", now)).changed, true);
  const asked = lockdown.askUndo("login test", now);
  assert.equal(await lockdown.undo("login test", asked?.challenge ?? "", "246810", now), "undone");
  assert.equal(lockdown.locked(), false);
  assert.equal(await said(), 0, "nothing read Recent while it was locked, and it was emptied all the same");
  assert.equal((await app.inject({ method: "POST", url: "/recent", headers: jarvis, payload: { ...milk, at: now.toISOString() } })).statusCode, 201, "it takes things again once the lockdown is undone");
  assert.equal(await said(), 1);
  await app.close();
});
