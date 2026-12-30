import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import type { Caller } from "../../caller.js";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { phrasesByJarvis, phrasesOff, phrasesRoutes } from "./routes.js";
import { createPhrases, mostChars, mostPhrases, mostSays, phrasesShape, readPhrases, staleMs, type Phrase } from "./phrases.js";

const phrase = (more: Partial<Phrase> = {}): Phrase => ({ id: "time", does: "say the time", says: ["what time is it", "what's the time"], parts: null, room: true, phone: "asks first", typed: "to Claude", when: null, switches: ["JARVIS_HUB_ACTIONS"], hub: [], ...more });
const at = new Date("2026-12-05T12:05:00.000Z");
const env: Record<string, string> = { API_TOKEN: "test-token-0123456789abcdef0123456789", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", QBIT_API_KEY: "k", JELLYFIN_API_KEY: "k", LOGIN_GUARD: "off", NTFY_TOPIC: "test-topic", WALL_SPEAKING: "wobble" };
for (const key of ["ALERTS", "HEARTBEAT", "DAILY_SUMMARY", "MEMORY_INBOX", "MEMORY_UPLOAD", "DEALS", "FIND_PHONE", "TRAINS", "TRAIN_ALERTS", "EXPIRY_ALERTS", "WATCHERS", "CATCH_UP", "MODES", "REMINDERS", "CHORES", "SESSIONS", "SPOTIFY", "TALK", "PROJECTOR", "EVENTS", "MORNING", "SWITCHES"]) env[key] = "off";
const hub = { authorization: `Bearer ${env.API_TOKEN}` };
const wall = { authorization: `Bearer ${env.WALL_TOKEN}` };

test("readPhrases takes Jarvis's list: plain words, the ways it works, and his and the hub's setting names", () => {
  assert.deepEqual(readPhrases({ phrases: [] }), []);
  const full = phrase({ id: "reminder-snooze", parts: "snooze it, or remind me again in [any time]", when: "within 5 minutes of a reminder", phone: null, typed: "his code", hub: ["REMINDERS"] });
  assert.deepEqual(readPhrases({ phrases: [phrase(), full] }), [phrase(), full]);
  assert.equal(readPhrases({ phrases: Array.from({ length: mostPhrases }, (_, index) => phrase({ id: `p${index}` })) })?.length, mostPhrases);
});

test("readPhrases refuses anything else: too many, repeats, extra or missing keys, markup, hidden characters, odd ways and odd names", () => {
  const { hub: _gone, ...missing } = phrase();
  const refused: unknown[] = [
    null,
    [],
    {},
    { phrases: [], extra: 1 },
    { phrases: Array.from({ length: mostPhrases + 1 }, (_, index) => phrase({ id: `p${index}` })) },
    { phrases: [phrase(), phrase()] },
    { phrases: [missing] },
    { phrases: [{ ...phrase(), text: "hello" }] },
    { phrases: [phrase({ id: "Time" })] },
    { phrases: [phrase({ does: "<b>say</b> the time" })] },
    { phrases: [phrase({ does: "say\u200b the time" })] },
    { phrases: [phrase({ does: "x".repeat(mostChars + 1) })] },
    { phrases: [phrase({ says: [] })] },
    { phrases: [phrase({ says: Array.from({ length: mostSays + 1 }, () => "what time is it") })] },
    { phrases: [phrase({ says: [""] })] },
    { phrases: [{ ...phrase(), room: "yes" }] },
    { phrases: [{ ...phrase(), phone: "always" }] },
    { phrases: [{ ...phrase(), typed: "sometimes" }] },
    { phrases: [phrase({ switches: ["CLOCK"] })] },
    { phrases: [phrase({ hub: ["reminders"] })] },
    { phrases: ["time"] },
  ];
  for (const body of refused) assert.equal(readPhrases(body), null, JSON.stringify(body).slice(0, 120));
});

test("the store keeps only the last list Jarvis told it, says when, and is stale after 15 minutes", () => {
  const phrases = createPhrases();
  assert.deepEqual(phrases.view(at), { phrases: [], toldAt: null, stale: false });
  phrases.tell([phrase({ id: "date" })], at);
  phrases.tell([phrase()], at);
  assert.deepEqual(phrases.view(at), { phrases: [phrase()], toldAt: at.toISOString(), stale: false });
  assert.equal(phrases.view(new Date(at.getTime() + staleMs + 1)).stale, true);
});

test("the routes take a good list, refuse a bad one with the shape, and are 404s saying how to switch them on when off", async () => {
  const on = Fastify();
  on.decorateRequest("caller", "none");
  on.addHook("onRequest", async (request) => void (request.caller = (request.headers["x-test-caller"] as Caller | undefined) ?? "jarvis"));
  await on.register(phrasesRoutes, { prefix: "/phrases", phrases: createPhrases(), now: () => at });
  const told = await on.inject({ method: "POST", url: "/phrases", payload: { phrases: [phrase()] } });
  assert.deepEqual([told.statusCode, told.json()], [200, { kept: 1 }]);
  const bad = await on.inject({ method: "POST", url: "/phrases", payload: { phrases: [{ ...phrase(), heard: "hello" }] } });
  assert.deepEqual([bad.statusCode, bad.json()], [400, { error: phrasesShape }]);
  const read = await on.inject({ method: "GET", url: "/phrases" });
  assert.deepEqual([read.statusCode, read.headers["cache-control"], read.json().phrases], [200, "no-store", [phrase()]]);
  const off = Fastify();
  off.decorateRequest("caller", "none");
  off.addHook("onRequest", async (request) => void (request.caller = (request.headers["x-test-caller"] as Caller | undefined) ?? "jarvis"));
  await off.register(phrasesRoutes, { prefix: "/phrases" });
  for (const method of ["GET", "POST"] as const) {
    const reply = await off.inject({ method, url: "/phrases", payload: method === "POST" ? { phrases: [] } : undefined });
    assert.deepEqual([reply.statusCode, reply.json()], [404, phrasesOff]);
  }
});

test("in the app, only the hub's token tells and reads /phrases, and the phone page's features say phrases", async () => {
  const app = await buildApp({ logger: false, config: readConfig(env) });
  for (const auth of [{ headers: wall }, { cookies: { wall_token: env.WALL_TOKEN } }, {}]) {
    assert.equal((await app.inject({ method: "POST", url: "/phrases", payload: { phrases: [phrase()] }, ...auth })).statusCode, 401);
    assert.equal((await app.inject({ method: "GET", url: "/phrases", ...auth })).statusCode, 401);
  }
  assert.equal((await app.inject({ method: "POST", url: "/phrases", headers: hub, payload: { phrases: [phrase()] } })).statusCode, 200);
  assert.deepEqual((await app.inject({ method: "GET", url: "/phrases", headers: hub })).json().phrases, [phrase()]);
  assert.equal((await app.inject({ method: "GET", url: "/system/features", headers: hub })).json().phrases, true);
  const off = await buildApp({ logger: false, config: { ...readConfig(env), phrases: undefined } });
  assert.equal((await off.inject({ method: "GET", url: "/phrases", headers: hub })).statusCode, 404);
  assert.equal("phrases" in (await off.inject({ method: "GET", url: "/system/features", headers: hub })).json(), false);
});

test("only Jarvis's token, or the hub's he uses without his own, tells /phrases: the phone's login is refused and still reads, and the wall's token never gets in", async () => {
  const jarvisToken = "test-jarvis-token-0123456789abcdef01";
  const app = await buildApp({ logger: false, config: readConfig({ ...env, JARVIS_API_TOKEN: jarvisToken }) });
  const tell = (auth: Record<string, unknown>) => app.inject({ method: "POST", url: "/phrases", payload: { phrases: [phrase()] }, ...auth });
  const login = await tell({ cookies: { hub_token: env.API_TOKEN } });
  assert.deepEqual([login.statusCode, login.json()], [403, phrasesByJarvis]);
  assert.equal((await tell({ headers: wall })).statusCode, 401);
  assert.equal((await tell({ cookies: { wall_token: env.WALL_TOKEN } })).statusCode, 401);
  assert.deepEqual((await app.inject({ method: "GET", url: "/phrases", cookies: { hub_token: env.API_TOKEN } })).json().phrases, []);
  assert.deepEqual((await tell({ headers: { authorization: `Bearer ${jarvisToken}` } })).json(), { kept: 1 });
  assert.deepEqual((await tell({ headers: hub })).json(), { kept: 1 });
  assert.deepEqual((await app.inject({ method: "GET", url: "/phrases", cookies: { hub_token: env.API_TOKEN } })).json().phrases, [phrase()]);
});
