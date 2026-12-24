import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import Fastify from "fastify";
import { buildApp, wallTokenRoutes } from "../../app.js";
import { readConfig } from "../../config.js";
import { createLockdown, lockdownPath } from "../lockdown/lockdown.js";
import { createModes } from "../modes/modes.js";
import { mostClipBytes } from "../wall/voice.js";
import { jarvisVoiceFailures } from "./desk.js";
import { voiceLookEveryMs, voiceRoutes, voiceDoneShape, voiceFailureSays, voiceFailureWords, voiceForJarvis, voiceFromPhone, voiceGuest, voiceLocked, voiceNoClip, voiceNoJarvis, voiceNoSuchWork, voiceNoWords, voiceNotListed, voiceNotOnline, voiceNotToldYet, voicePickShape, voiceReaders, voiceSayShape, voiceSoundShape, voiceToldShape, voiceWordShape } from "./routes.js";
import type { VoiceState } from "./told.js";
import type { Caller } from "../../caller.js";

const env = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123", NTFY_TOPIC: "test-topic", LOCKDOWN: "on" };
const hub = { headers: { authorization: `Bearer ${env.API_TOKEN}` } };
const jarvis = { headers: { authorization: `Bearer ${env.JARVIS_API_TOKEN}` } };
const wall = { headers: { authorization: `Bearer ${env.WALL_TOKEN}` } };
const phone = { cookies: { hub_token: env.API_TOKEN }, headers: { origin: "https://hub.home", "sec-fetch-site": "same-origin" } };
const butler = "Abcd1234Efgh";
const other = "Wxyz9876Mnop";
const state: VoiceState = {
  engine: "elevenlabs",
  voices: [{ id: butler, name: "The Butler", about: "Dry and calm", made: true }, { id: other, name: "Second try", about: null, made: false }],
  pick: { id: butler, name: "The Butler", steady: 50 },
  trouble: null,
  code: null,
  usage: { month: "2026-12", characters: 12_300, most: 140_000, costEstimateUsd: 0.49 },
  words: [{ word: "Cholmondeley", said: "chumley" }],
};

function wavOf(samples: number): Buffer {
  const wav = Buffer.alloc(44 + samples * 2, 1);
  wav.write("RIFF", 0, "latin1");
  wav.writeUInt32LE(36 + samples * 2, 4);
  wav.write("WAVEfmt ", 8, "latin1");
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(24_000, 24);
  wav.writeUInt32LE(48_000, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36, "latin1");
  wav.writeUInt32LE(samples * 2, 40);
  return wav;
}

type Who = { cookies?: Record<string, string>; headers?: Record<string, string> };

async function made(more: { env?: Record<string, string>; logger?: { level: string; stream: { write(line: string): void } } } = {}) {
  const config = readConfig(more.env ?? env);
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date());
  const lockdown = createLockdown({ file: lockdownPath(await mkdtemp(join(tmpdir(), "voice-lock-"))) });
  await lockdown.load();
  const dir = await mkdtemp(join(tmpdir(), "voice-app-"));
  const app = await buildApp({ logger: (more.logger ?? false) as never, config, modes, lockdown, printListFile: join(dir, "print-list.json"), pcFile: join(dir, "pc.json"), circuitsFile: join(dir, "circuits.json"), modelsDir: dir });
  const post = (url: string, body: unknown, who: Who = phone) => app.inject({ method: "POST", url, payload: JSON.stringify(body), headers: { "content-type": "application/json", ...who.headers }, ...(who.cookies === undefined ? {} : { cookies: who.cookies }) });
  const get = (url: string, who: Who = phone) => app.inject({ method: "GET", url, ...who });
  const sound = (id: string, wav: Buffer, type = "audio/wav") => app.inject({ method: "POST", url: `/voice/${id}/sound`, payload: wav, headers: { "content-type": type, ...jarvis.headers } });
  const tell = (body: unknown = state) => post("/voice/told", body, jarvis);
  const answering = async (answer: (work: Record<string, unknown>) => Promise<unknown>) => {
    const next = await get("/voice/next", jarvis);
    assert.equal(next.statusCode, 200, next.body);
    await answer(next.json());
    return next.json() as Record<string, unknown>;
  };
  return { app, modes, lockdown, post, get, sound, tell, answering };
}

test("the phone sees what Jarvis told the hub and whether he's there, and nothing before he's told it", async () => {
  const { app, get, tell, post } = await made();
  assert.deepEqual((await get("/voice")).json(), { jarvis: false, token: true, looking: false, state: "never" });
  assert.deepEqual((await post("/voice/play", { voice: butler, steady: 50 })).json(), voiceNoJarvis);
  assert.deepEqual([(await tell({ ...state, key: "x" })).statusCode, (await tell({ ...state, key: "x" })).json()], [400, voiceToldShape]);
  assert.deepEqual((await tell()).json(), { kept: true });
  const { ageMs, ...seen } = (await get("/voice")).json();
  assert.ok(ageMs < 60_000);
  assert.deepEqual(seen, { jarvis: true, token: true, looking: true, state: "known", ...state });
  assert.equal((await get("/voice")).headers["cache-control"], "no-store");
  await app.close();
});

test("Play is handed to Jarvis, his sound comes back as a clip only the phone's login can fetch, and Use this one answers with how things stand after", async () => {
  const { app, get, post, sound, tell, answering } = await made();
  await tell();
  const wav = wavOf(2400);
  const played = post("/voice/play", { voice: other, steady: 80 });
  const work = await answering(async (one) => {
    assert.deepEqual((await post(`/voice/${String(one.id)}/done`, { done: true }, jarvis)).json(), voiceNoSuchWork, "a play is never finished without a sound");
    assert.deepEqual((await sound(String(one.id), wav)).json(), { done: true });
  });
  assert.deepEqual([work.do, work.voice, work.steady], ["sample", other, 80]);
  const reply = await played;
  assert.equal(reply.statusCode, 200, reply.body);
  const clip = `/voice/clip/${reply.json().clip}`;
  const heard = await get(clip);
  assert.deepEqual([heard.statusCode, heard.headers["content-type"], heard.headers["cache-control"], heard.headers["x-content-type-options"], heard.rawPayload.equals(wav)], [200, "audio/wav", "no-store", "nosniff", true]);
  for (const who of [hub, jarvis]) assert.deepEqual([(await get(clip, who)).statusCode, (await get(clip, who)).json()], [403, voiceReaders]);
  assert.equal((await get(clip, wall)).statusCode, 401);
  assert.equal((await get(clip, {})).statusCode, 401);
  assert.deepEqual((await get("/voice/clip/../told")).statusCode, 404);
  assert.deepEqual((await get(`/voice/clip/${"0".repeat(16)}`)).json(), voiceNoClip);
  const used = post("/voice/use", { voice: other, steady: 80 });
  await answering(async (one) => {
    await tell({ ...state, pick: { id: other, name: "Second try", steady: 80 } });
    await post(`/voice/${String(one.id)}/done`, { done: true }, jarvis);
  });
  assert.deepEqual((await used).json().pick, { id: other, name: "Second try", steady: 80 });
  await app.close();
});

test("a word is heard before it's saved, added and taken out, each through Jarvis", async () => {
  const { app, post, sound, tell, answering } = await made();
  await tell();
  for (const [body, text] of [[{ said: "chumley" }, "chumley"], [{ word: "Cholmondeley" }, "Cholmondeley"]] as const) {
    const heard = post("/voice/words/play", body);
    const work = await answering((one) => sound(String(one.id), wavOf(100)));
    assert.deepEqual([work.do, work.text], ["say", text]);
    assert.match((await heard).json().clip, /^[0-9a-f]{16}$/);
  }
  const added = post("/voice/words", { word: "Belvoir", said: "beaver" });
  const work = await answering(async (one) => {
    await tell({ ...state, words: [...(state.words ?? []), { word: "Belvoir", said: "beaver" }] });
    await post(`/voice/${String(one.id)}/done`, { done: true }, jarvis);
  });
  assert.deepEqual([work.do, work.word, work.said], ["add", "Belvoir", "beaver"]);
  assert.equal((await added).json().words.length, 2);
  const removed = post("/voice/words/remove", { word: "Belvoir" });
  assert.deepEqual((await answering((one) => post(`/voice/${String(one.id)}/done`, { done: true }, jarvis))).do, "remove");
  assert.equal((await removed).statusCode, 200);
  await app.close();
});

test("a refusal comes back as the hub's own words for its code, and any other words of his are refused", async () => {
  const { app, post, tell, answering } = await made();
  await tell();
  for (const failed of jarvisVoiceFailures) {
    const asked = post("/voice/use", { voice: butler, steady: 10 });
    await answering((one) => post(`/voice/${String(one.id)}/done`, { failed }, jarvis));
    const reply = await asked;
    assert.deepEqual([reply.statusCode, reply.json()], [failed === "locked" ? 423 : 409, { error: voiceFailureSays[failed] }], failed);
  }
  for (const failed of ["away", "key"] as const) {
    const coded = post("/voice/use", { voice: butler, steady: 10 });
    await answering((one) => post(`/voice/${String(one.id)}/done`, { failed, code: "unsupported_model" }, jarvis));
    assert.deepEqual((await coded).json(), { error: voiceFailureWords(failed, "unsupported_model") }, "with their word for it when he has one");
  }
  assert.equal(voiceFailureWords("away", "unsupported_model"), "ElevenLabs turned that down. Their word for it: unsupported_model");
  assert.equal(voiceFailureWords("key", "invalid_api_key"), `${voiceFailureSays.key}. Their word for it: invalid_api_key`);
  const asked = post("/voice/use", { voice: butler, steady: 10 });
  await answering(async (one) => {
    for (const bad of [{ failed: "away", code: "The key abc" }, { failed: "away", code: "a".repeat(61) }, { failed: "away", code: null }, { failed: "nonsense", code: "busy" }, { code: "busy" }, { done: true, code: "busy" }, {}, { failed: "the key abc is wrong" }, { done: false }, { done: true, more: 1 }, { failed: "no-jarvis" }]) assert.deepEqual([(await post(`/voice/${String(one.id)}/done`, bad, jarvis)).statusCode, (await post(`/voice/${String(one.id)}/done`, bad, jarvis)).json()], [400, voiceDoneShape], JSON.stringify(bad));
    await post(`/voice/${String(one.id)}/done`, { failed: "away" }, jarvis);
  });
  assert.equal((await asked).statusCode, 409);
  assert.deepEqual((await post(`/voice/${"0".repeat(16)}/done`, { done: true }, jarvis)).json(), voiceNoSuchWork);
  await app.close();
});

test("only Jarvis's own token has his side of the desk, only the phone's login has the phone's, and a change comes only from the hub's own page", async () => {
  const { app, post, get, tell } = await made();
  await tell();
  const his = [["POST", "/voice/told"], ["GET", "/voice/next"], ["POST", `/voice/${"0".repeat(16)}/done`], ["POST", `/voice/${"0".repeat(16)}/sound`]] as const;
  for (const [method, url] of his) for (const who of [hub, phone]) {
    const reply = method === "GET" ? await get(url, who) : await post(url, {}, who);
    assert.deepEqual([reply.statusCode, reply.json()], [403, voiceForJarvis], `${method} ${url}`);
  }
  const changes = ["/voice/play", "/voice/use", "/voice/words", "/voice/words/remove", "/voice/words/play"];
  for (const who of [hub, jarvis]) {
    assert.deepEqual((await get("/voice", who)).json(), voiceReaders);
    for (const url of changes) assert.deepEqual([(await post(url, {}, who)).statusCode, (await post(url, {}, who)).json()], [403, voiceReaders], url);
  }
  for (const headers of [{}, { origin: "https://evil.example" }, { origin: "https://hub.home", "sec-fetch-site": "cross-site" }] as Record<string, string>[]) for (const url of changes) assert.deepEqual((await post(url, {}, { cookies: phone.cookies, headers })).json(), voiceFromPhone, url);
  assert.equal((await get("/voice", { cookies: phone.cookies })).statusCode, 200, "a read needs no origin");
  for (const url of ["/voice", "/voice/next"]) assert.equal((await get(url, wall)).statusCode, 401);
  assert.equal([...wallTokenRoutes].some((route) => / \/voice(\/|$)/.test(route)), false);
  await app.close();
});

test("a HEAD of his work is his alone too, so the phone's login can't take a tap away from him", async () => {
  const { app, post, tell, answering } = await made();
  await tell();
  const used = post("/voice/use", { voice: butler, steady: 50 });
  await new Promise((resolve) => setTimeout(resolve, 20));
  for (const who of [phone, hub]) assert.equal((await app.inject({ method: "HEAD", url: "/voice/next", ...who })).statusCode, 403);
  assert.equal((await app.inject({ method: "HEAD", url: "/voice", ...jarvis })).statusCode, 403);
  assert.equal((await answering((one) => post(`/voice/${String(one.id)}/done`, { done: true }, jarvis))).do, "use", "still there for Jarvis");
  assert.equal((await used).statusCode, 200);
  await app.close();
});

test("the card hears it when Jarvis has no token of his own, on the hub or in his own settings, and stops hearing it once he's there", async () => {
  const { JARVIS_API_TOKEN: _his, ...without } = env;
  const none = await made({ env: without });
  assert.deepEqual((await none.get("/voice")).json(), { jarvis: false, token: false, looking: false, state: "never" });
  await none.app.close();
  const { app, get, tell } = await made();
  assert.equal((await get("/voice")).json().token, true);
  assert.equal((await get("/voice/next", hub)).statusCode, 403);
  assert.deepEqual([(await get("/voice")).json().token, (await get("/voice")).json().jarvis], [false, false]);
  await tell();
  assert.deepEqual([(await get("/voice")).json().token, (await get("/voice")).json().jarvis], [true, true]);
  await app.close();
});

test("a body that isn't exactly what's wanted, a voice that isn't on his list, and the online voice not being on are refused before Jarvis hears of it", async () => {
  const { app, post, get, sound, tell } = await made();
  await tell();
  for (const bad of [{}, { voice: butler }, { voice: butler, steady: 101 }, { voice: butler, steady: "50" }, { voice: "../x", steady: 50 }, { voice: butler, steady: 50, text: "say this" }]) for (const url of ["/voice/play", "/voice/use"]) assert.deepEqual([(await post(url, bad)).statusCode, (await post(url, bad)).json()], [400, voicePickShape], JSON.stringify(bad));
  assert.deepEqual((await post("/voice/play", { voice: "NotOnTheList1", steady: 50 })).json(), voiceNotListed);
  for (const bad of [{}, { word: "Belvoir" }, { word: "Belvoir", said: "" }, { word: "1st", said: "first" }, { word: "x".repeat(41), said: "x" }, { word: "x", said: "y", more: 1 }]) assert.deepEqual((await post("/voice/words", bad)).json(), voiceWordShape, JSON.stringify(bad));
  assert.deepEqual((await post("/voice/words/remove", { word: 7 })).json(), voiceWordShape);
  for (const bad of [{}, { said: "a", word: "b" }, { said: "https://example.com" }, { text: "a" }]) assert.deepEqual((await post("/voice/words/play", bad)).json(), voiceSayShape, JSON.stringify(bad));
  await tell({ ...state, engine: "kokoro", voices: null, pick: null, usage: null, words: null });
  assert.deepEqual((await post("/voice/use", { voice: butler, steady: 50 })).json(), voiceNotOnline);
  assert.deepEqual((await post("/voice/words", { word: "Belvoir", said: "beaver" })).json(), voiceNoWords);
  assert.deepEqual((await post("/voice/words/remove", { word: "Belvoir" })).json(), voiceNoWords);
  await tell();
  for (const [wav, type] of [[Buffer.from("not a sound"), "audio/wav"], [wavOf(24_000 * 41), "audio/wav"]] as const) assert.deepEqual([(await sound("0".repeat(16), wav, type)).statusCode, (await sound("0".repeat(16), wav, type)).json()], [415, voiceSoundShape]);
  assert.equal((await sound("0".repeat(16), Buffer.alloc(mostClipBytes + 1))).statusCode, 413);
  assert.deepEqual((await sound("0".repeat(16), wavOf(10))).json(), voiceNoSuchWork);
  assert.equal((await get("/voice")).statusCode, 200);
  await app.close();
});

test("opening the card has Jarvis fetch the voices afresh, once every twenty seconds at most, only with the online voice and him there, and never in guest mode or a lockdown", async () => {
  let at = 1_000_000;
  let caller: Caller = "jarvis";
  const shut = { guest: false, locked: false };
  const app = Fastify();
  app.decorateRequest("caller", "none");
  app.addHook("onRequest", async (request) => void (request.caller = caller));
  await app.register(voiceRoutes, { prefix: "/voice", token: true, guest: () => shut.guest, locked: () => shut.locked, origins: ["https://hub.home"], now: () => at, waitMs: 5 });
  const as = async (who: Caller, method: "GET" | "POST", url: string, body?: unknown) => {
    caller = who;
    return app.inject({ method, url, ...(body === undefined ? {} : { payload: JSON.stringify(body), headers: { "content-type": "application/json" } }) });
  };
  const looking = async () => (await as("login", "GET", "/voice")).json().looking;
  const next = async () => {
    const reply = await as("jarvis", "GET", "/voice/next");
    return reply.statusCode === 204 ? null : (reply.json() as { id: string; do: string });
  };
  assert.equal(await looking(), false, "he hasn't told anything yet");
  await as("jarvis", "POST", "/voice/told", { ...state, engine: "kokoro", voices: null, pick: null, usage: null });
  assert.deepEqual([await looking(), await next()], [false, null], "Kokoro has no list");
  await as("jarvis", "POST", "/voice/told", state);
  assert.equal(await looking(), true);
  const work = await next();
  assert.deepEqual(work, { id: work?.id, do: "list" });
  at += voiceLookEveryMs + 1;
  assert.deepEqual([await looking(), await next()], [true, null], "one at a time, however long it takes");
  assert.equal((await as("jarvis", "POST", `/voice/${work?.id}/done`, { done: true })).statusCode, 200);
  at += voiceLookEveryMs - 1;
  assert.deepEqual([await looking(), await next()], [false, null], "not again inside twenty seconds");
  at += 1;
  assert.equal(await looking(), true);
  assert.equal((await as("jarvis", "POST", `/voice/${(await next())?.id}/done`, { failed: "away" })).statusCode, 200);
  assert.equal((await as("login", "GET", "/voice")).json().voices.length, 2, "a look that failed leaves the list he told");
  at += voiceLookEveryMs;
  shut.guest = true;
  assert.equal((await as("login", "GET", "/voice")).statusCode, 409);
  shut.guest = false;
  shut.locked = true;
  assert.equal((await as("login", "GET", "/voice")).statusCode, 423);
  shut.locked = false;
  assert.equal(await next(), null, "neither asked for a look");
  at += 46_000;
  assert.equal(await looking(), false, "he's not there to ask");
  await as("jarvis", "POST", "/voice/told", state);
  assert.equal(await looking(), true);
  shut.guest = true;
  assert.equal(await next(), null);
  shut.guest = false;
  assert.deepEqual([await looking(), await next()], [false, null], "one waiting as guest mode came on was dropped");
  await app.close();
});

test("in guest mode nothing is shown, asked or handed out, and what was waiting is dropped", async () => {
  const { app, modes, post, get, tell, sound, answering } = await made();
  await tell();
  const played = post("/voice/play", { voice: butler, steady: 50 });
  await answering((one) => sound(String(one.id), wavOf(10)));
  const clip = (await played).json().clip;
  const asked = post("/voice/use", { voice: butler, steady: 50 });
  await new Promise((resolve) => setTimeout(resolve, 20));
  await modes.set({ mode: "guest", until: null, by: "phone" }, new Date());
  assert.equal((await get("/voice/next", jarvis)).statusCode, 204);
  assert.deepEqual([(await asked).statusCode, (await asked).json()], [409, voiceGuest]);
  for (const reply of [await get("/voice"), await get(`/voice/clip/${clip}`), await post("/voice/play", { voice: butler, steady: 50 }), await post("/voice/words", { word: "Belvoir", said: "beaver" })]) assert.deepEqual([reply.statusCode, reply.json()], [409, voiceGuest]);
  await app.close();
});

test("a lockdown empties the sounds and what he told, ends what's waiting, and takes nothing until it's undone", async () => {
  const { app, lockdown, post, get, tell, sound, answering } = await made();
  const pin = "482916";
  assert.equal(await lockdown.setPin(pin, null, new Date()), "set");
  await tell();
  const played = post("/voice/play", { voice: butler, steady: 50 });
  await answering((one) => sound(String(one.id), wavOf(10)));
  const clip = (await played).json().clip;
  assert.equal((await get(`/voice/clip/${clip}`)).statusCode, 200);
  const asked = post("/voice/use", { voice: butler, steady: 50 });
  let taken = "";
  let lockedAt = 0;
  await answering(async (one) => {
    taken = String(one.id);
    lockedAt = Date.now();
    await lockdown.lock("phone", new Date());
  });
  assert.deepEqual([(await asked).statusCode, (await asked).json()], [423, voiceLocked]);
  assert.ok(Date.now() - lockedAt < 6000, "ended by the lock, not by waiting out the 12 seconds");
  assert.deepEqual((await post(`/voice/${taken}/done`, { done: true }, jarvis)).json(), voiceNoSuchWork);
  assert.equal((await get("/voice/next", jarvis)).statusCode, 204);
  assert.deepEqual([(await tell()).statusCode, (await tell()).json()], [423, voiceLocked]);
  for (const reply of [await get("/voice"), await get(`/voice/clip/${clip}`), await post("/voice/play", { voice: butler, steady: 50 })]) assert.deepEqual([reply.statusCode, reply.json()], [423, voiceLocked]);
  const undo = lockdown.askUndo("login a", new Date());
  assert.equal(await lockdown.undo("login a", undo?.challenge ?? "", pin, new Date()), "undone");
  assert.deepEqual([(await get("/voice")).json().state, (await get(`/voice/clip/${clip}`)).json()], ["never", voiceNoClip], "nothing from before the lock is left");
  assert.deepEqual((await post("/voice/play", { voice: butler, steady: 50 })).json(), voiceNotToldYet);
  await app.close();
});

test("the log holds counts, milliseconds and fixed words, never a voice's name, a word or how it's said", async () => {
  const lines: string[] = [];
  const { app, post, get, tell, sound, answering } = await made({ logger: { level: "info", stream: { write: (line) => void lines.push(line) } } });
  await tell();
  const heard = post("/voice/words/play", { said: "chumley" });
  await answering((one) => sound(String(one.id), wavOf(10)));
  await get(`/voice/clip/${(await heard).json().clip}`);
  const asked = post("/voice/words", { word: "Belvoir", said: "beaver" });
  await answering((one) => post(`/voice/${String(one.id)}/done`, { failed: "word-refused" }, jarvis));
  await asked;
  const log = lines.join("");
  assert.match(log, /"voice":\{"event":"told","engine":"elevenlabs","voices":2,"picked":true,"trouble":null,"words":1\}/);
  assert.match(log, /"voice":\{"event":"add","ended":"word-refused","ms":\d+\}/);
  assert.doesNotMatch(log, /Butler|Second try|Cholmondeley|chumley|Belvoir|beaver|Dry and calm/);
  assert.equal(log.includes(butler), false);
  await app.close();
  const source = await readFile(new URL("../../../src/modules/voice/routes.ts", import.meta.url), "utf8");
  assert.doesNotMatch(source, /elevenlabs\.io|process\.env/, "the hub never talks to the voice company itself");
});
