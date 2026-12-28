import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import Fastify from "fastify";
import { buildApp } from "../../app.js";
import type { Caller } from "../../caller.js";
import { readConfig } from "../../config.js";
import { createLockdown, lockdownPath } from "../lockdown/lockdown.js";
import { createModes } from "../modes/modes.js";
import { builtInLines } from "./lines.js";
import { explainerFromPhone, explainerPhone, explainerRoutes, noSuchExplanation } from "./routes.js";
import { createExplanationStore } from "./store.js";
import { callers, example, hubPage, ids } from "./test-kit.js";
import { madeUpLines, wav } from "./voice-kit.js";
import { clipsFull, filmShape, filmVoiceForJarvis, filmVoiceGuest, filmVoiceLocked, filmVoiceRoutes, lineDoneShape, lineSoundShape, noSuchClip, noSuchFilm, noSuchLine, toldShape } from "./voice-routes.js";
import { clipKey, createFilmVoice, mostClipBytes } from "./voice.js";

type Method = "GET" | "HEAD" | "POST";
const line = "0123456789abcdef";
const saved = "00000001";

async function build(more: { lines?: string[]; mostClips?: number; waitMs?: number } = {}) {
  const dir = await mkdtemp(join(tmpdir(), "explainer-voice-routes-"));
  const mode = { guest: false, locked: false };
  const locks: (() => void)[] = [];
  const store = createExplanationStore({ file: join(dir, "explainer.json"), newId: ids() });
  const voice = createFilmVoice({ store, folder: join(dir, "clips"), lines: madeUpLines, mostClips: more.mostClips });
  const app = Fastify(more.lines === undefined ? {} : { logger: { level: "info", stream: { write: (text: string) => void more.lines?.push(text) } } });
  app.decorateRequest("caller", "none");
  app.addHook("onRequest", async (request) => void (request.caller = (request.headers["x-test-caller"] as Caller | undefined) ?? "login"));
  const shared = { prefix: "/explainer", origins: [hubPage], guest: () => mode.guest, locked: () => mode.locked };
  await app.register(explainerRoutes, { ...shared, store });
  await app.register(filmVoiceRoutes, { ...shared, voice, whenLocked: (listener) => void locks.push(listener), waitMs: more.waitMs ?? 5 });
  const ask = async (method: Method, url: string, payload?: unknown, caller: Caller = "login", headers: Record<string, string> = { origin: hubPage }) => {
    const sound = Buffer.isBuffer(payload) ? { "content-type": "audio/wav" } : {};
    const reply = await app.inject({ method, url, headers: { "x-test-caller": caller, ...headers, ...sound }, ...(payload === undefined ? {} : { payload: payload as object }) });
    const type = String(reply.headers["content-type"] ?? "");
    return { status: reply.statusCode, headers: reply.headers, raw: reply.rawPayload, body: (type.startsWith("application/json") && reply.body !== "" ? reply.json() : null) as Record<string, any> };
  };
  const his = (method: Method, url: string, payload?: unknown) => ask(method, url, payload, "jarvis", {});
  const make = async (ms = 1000) => {
    const made: string[] = [];
    for (let next = await his("GET", "/explainer/voice/next"); next.status === 200; next = await his("GET", "/explainer/voice/next")) {
      made.push(next.body.text);
      assert.equal((await his("POST", `/explainer/voice/${next.body.id}/sound`, wav(ms))).status, 200);
    }
    return made;
  };
  return { app, ask, dir, his, locks, make, mode, store, voice };
}

const phones = [["POST", "/explainer/voice", { film: "demo" }], ["GET", "/explainer/voice/demo", undefined], ["GET", `/explainer/voice/${saved}`, undefined], ["GET", `/explainer/clips/${clipKey("Example ready-made one.")}`, undefined]] as const;
const jarviss = [["GET", "/explainer/voice/next", undefined], ["POST", "/explainer/voice/told", { voice: true }], ["POST", `/explainer/voice/${line}/done`, { failed: "failed" }], ["POST", `/explainer/voice/${line}/sound`, wav()]] as const;

test("the phone names a film, Jarvis gets its words from the hub one at a time, and the phone plays what he made", async () => {
  const { ask, his, store } = await build();
  await store.add(example(), new Date());
  const asked = await ask("POST", "/explainer/voice", { film: saved });
  assert.deepEqual([asked.status, asked.body, asked.headers["cache-control"]], [200, { lines: { m1: null, m2: null }, waiting: 2, jarvis: "away" }, "no-store"]);
  const next = await his("GET", "/explainer/voice/next");
  assert.deepEqual([next.status, Object.keys(next.body), next.body.text, next.headers["cache-control"]], [200, ["id", "text"], "Example words one.", "no-store"]);
  assert.deepEqual((await his("POST", `/explainer/voice/${next.body.id}/sound`, wav(1234))).body, { kept: true });
  const now = await ask("GET", `/explainer/voice/${saved}`);
  assert.deepEqual([now.status, now.body, now.headers["cache-control"]], [200, { lines: { m1: { clip: clipKey("Example words one."), ms: 1234 }, m2: null }, waiting: 1, jarvis: "ready" }, "no-store"]);
  const clip = await ask("GET", `/explainer/clips/${now.body.lines.m1.clip}`);
  assert.deepEqual([clip.status, clip.headers["content-type"], clip.headers["cache-control"], clip.headers["x-content-type-options"], clip.headers["content-security-policy"]], [200, "audio/wav", "no-store", "nosniff", "default-src 'none'; sandbox"]);
  assert.ok(clip.raw.equals(wav(1234)));
  assert.deepEqual((await ask("GET", `/explainer/clips/${"0".repeat(32)}`)).body, noSuchClip);
  assert.deepEqual((await ask("GET", "/explainer/clips/..%2fexplainer.json")).body, noSuchClip);
  assert.deepEqual((await ask("GET", "/explainer/voice")).body, noSuchExplanation, "asking for no film at all is only an id that isn't there");
});

test("nobody can send words to be said: only a film's name or id gets anywhere, and only what the hub holds is ever handed to him", async () => {
  const { ask, his, store } = await build();
  await store.add(example(), new Date());
  for (const payload of [{ film: "demo", text: "Example" }, { text: "Example" }, { say: "Example" }, { lines: ["Example"] }, { film: ["demo"] }, { film: null }, {}, []]) assert.deepEqual([(await ask("POST", "/explainer/voice", payload)).status, (await ask("POST", "/explainer/voice", payload)).body], [400, filmShape], JSON.stringify(payload));
  for (const film of ["Say this out loud.", "00000009", "toString", ""]) assert.deepEqual([(await ask("POST", "/explainer/voice", { film })).status, (await ask("POST", "/explainer/voice", { film })).body], [404, noSuchFilm], film);
  assert.deepEqual((await ask("GET", "/explainer/voice/00000009")).body, noSuchFilm);
  assert.equal((await his("GET", "/explainer/voice/next")).status, 204);
  await ask("POST", "/explainer/voice", { film: "demo" });
  assert.equal((await his("GET", "/explainer/voice/next")).body.text, madeUpLines.demo.first);
});

test("the phone's routes are for its own login, changed only from the hub's own page, and Jarvis's are for his own token alone", async () => {
  const { ask, voice } = await build();
  for (const caller of callers) {
    for (const [method, url, payload] of phones) if (caller !== "login") assert.deepEqual([(await ask(method, url, payload, caller)).status, (await ask(method, url, payload, caller)).body], [403, explainerPhone], `${caller} ${method} ${url}`);
    for (const [method, url, payload] of jarviss) if (caller !== "jarvis") assert.deepEqual([(await ask(method, url, payload, caller)).status, (await ask(method, url, payload, caller)).body], [403, filmVoiceForJarvis], `${caller} ${method} ${url}`);
  }
  assert.equal((await ask("HEAD", "/explainer/voice/next")).status, 403, "asking for its headers alone doesn't take his work");
  for (const headers of [{}, { origin: "https://example.com" }, { origin: hubPage, "sec-fetch-site": "same-site" }] as Record<string, string>[]) assert.deepEqual([(await ask("POST", "/explainer/voice", { film: "demo" }, "login", headers)).status, (await ask("POST", "/explainer/voice", { film: "demo" }, "login", headers)).body], [403, explainerFromPhone], JSON.stringify(headers));
  assert.equal(voice.waiting(), 0);
  assert.equal((await ask("GET", "/explainer/voice/demo")).body.jarvis, "away", "nobody else asking makes him look as if he's there");
});

test("with guests here only the ready-made films' lines can be read and played, nothing's made or handed out, and a saved film's stay hidden", async () => {
  const { ask, his, make, mode, store } = await build();
  await store.add(example(), new Date());
  for (const film of ["demo", saved]) await ask("POST", "/explainer/voice", { film });
  await make();
  await ask("POST", "/explainer/voice", { film: (await store.add(example("Example two", ["Example words three."]), new Date())).id });
  mode.guest = true;
  const ready = await ask("GET", "/explainer/voice/demo");
  assert.equal(ready.body.lines.first.clip, clipKey(madeUpLines.demo.first));
  assert.equal((await ask("GET", `/explainer/clips/${ready.body.lines.first.clip}`)).status, 200);
  for (const [method, url, payload] of [["POST", "/explainer/voice", { film: "demo" }], ["POST", "/explainer/voice", { film: saved }], ["GET", `/explainer/voice/${saved}`, undefined], ["GET", "/explainer/voice/00000009", undefined], ["GET", `/explainer/clips/${clipKey("Example words one.")}`, undefined], ["GET", `/explainer/clips/${"0".repeat(32)}`, undefined]] as const) assert.deepEqual([(await ask(method, url, payload)).status, (await ask(method, url, payload)).body], [409, filmVoiceGuest], `${method} ${url}`);
  assert.equal((await his("GET", "/explainer/voice/next")).status, 204);
  mode.guest = false;
  assert.deepEqual(await make(), ["Example words three."], "and it's still waiting once they've gone");
});

test("a lockdown refuses all of it, his token's too, and empties what's waiting", async () => {
  const { ask, his, locks, mode, voice } = await build();
  await ask("POST", "/explainer/voice", { film: "demo" });
  mode.locked = true;
  for (const lock of locks) lock();
  for (const [method, url, payload] of phones) assert.deepEqual([(await ask(method, url, payload)).status, (await ask(method, url, payload)).body], [423, filmVoiceLocked], `${method} ${url}`);
  for (const [method, url, payload] of jarviss) assert.deepEqual([(await his(method, url, payload)).status, (await his(method, url, payload)).body], [423, filmVoiceLocked], `${method} ${url}`);
  assert.equal(voice.waiting(), 0);
});

test("a lockdown or guests arriving while he waits hand him nothing", async () => {
  for (const what of ["guest", "locked"] as const) {
    const { app, ask, his, mode, voice } = await build({ waitMs: 60_000 });
    const waiting = his("GET", "/explainer/voice/next");
    await new Promise((resolve) => setTimeout(resolve, 20));
    mode[what] = true;
    await voice.ask("demo");
    assert.equal((await waiting).status, 204, what);
    assert.equal(voice.waiting(), 2, "it's still in the queue");
    mode[what] = false;
    const next = his("GET", "/explainer/voice/next");
    assert.equal((await next).status, 200);
    assert.equal((await ask("GET", "/explainer/voice/demo")).body.jarvis, "ready");
    await app.close();
  }
});

test("a line that's asked for while he waits reaches him at once, and closing the hub lets him go", async () => {
  const { app, ask, his } = await build({ waitMs: 60_000 });
  const waiting = his("GET", "/explainer/voice/next");
  await new Promise((resolve) => setTimeout(resolve, 20));
  await ask("POST", "/explainer/voice", { film: "demo" });
  assert.equal((await waiting).body.text, madeUpLines.demo.first);
  const second = his("GET", "/explainer/voice/next");
  await new Promise((resolve) => setTimeout(resolve, 20));
  await app.close();
  assert.equal((await second).status, 204);
});

test("he says when he has no voice, puts a line off or gives it up in fixed words, and only a real WAV is taken", async () => {
  const { ask, his, dir } = await build();
  assert.deepEqual((await his("POST", "/explainer/voice/told", { voice: false })).body, { told: true });
  assert.equal((await ask("GET", "/explainer/voice/demo")).body.jarvis, "voiceless");
  assert.equal((await ask("POST", "/explainer/voice", { film: "demo" })).body.jarvis, "voiceless", "it's still asked for, and waits for him");
  for (const payload of [{}, { voice: "yes" }, { voice: true, why: "Example" }]) assert.deepEqual((await his("POST", "/explainer/voice/told", payload)).body, toldShape, JSON.stringify(payload));
  const next = async () => (await his("GET", "/explainer/voice/next")).body.id as string;
  const first = await next();
  for (const payload of [{}, { failed: "Example words" }, { failed: "busy", more: 1 }]) assert.deepEqual((await his("POST", `/explainer/voice/${first}/done`, payload)).body, lineDoneShape, JSON.stringify(payload));
  assert.deepEqual((await his("POST", `/explainer/voice/${first}/done`, { failed: "no-speech" })).body, { done: true });
  assert.equal((await ask("GET", "/explainer/voice/demo")).body.jarvis, "voiceless");
  assert.deepEqual((await his("POST", `/explainer/voice/${first}/done`, { failed: "busy" })).body, noSuchLine);
  assert.deepEqual((await his("POST", `/explainer/voice/${line}/sound`, wav())).body, noSuchLine);
  const bad = await his("POST", `/explainer/voice/${await next()}/sound`, Buffer.from("RIFF, but not really"));
  assert.deepEqual([bad.status, bad.body], [415, lineSoundShape]);
  assert.deepEqual([(await his("POST", `/explainer/voice/${await next()}/sound`, { sound: "Example" })).status, (await readdir(join(dir, "clips")).catch(() => []))], [415, []]);
  assert.equal((await his("POST", `/explainer/voice/${line}/sound`, Buffer.alloc(mostClipBytes + 1))).status, 413);
});

test("a full folder is said in plain words, to the phone and to him", async () => {
  const { ask, his } = await build({ mostClips: 1 });
  await ask("POST", "/explainer/voice", { film: "demo" });
  const land = async () => his("POST", `/explainer/voice/${(await his("GET", "/explainer/voice/next")).body.id}/sound`, wav());
  assert.deepEqual([(await land()).status, (await land()).body], [200, clipsFull]);
  const asked = await ask("POST", "/explainer/voice", { film: "demo" });
  assert.deepEqual([asked.status, asked.body], [409, clipsFull]);
});

test("the log holds counts and fixed words, never a line, and a page that asks every second or two isn't written down each time", async () => {
  const lines: string[] = [];
  const { ask, his, make, store } = await build({ lines });
  await store.add(example(), new Date());
  await ask("POST", "/explainer/voice", { film: saved });
  await his("POST", `/explainer/voice/${(await his("GET", "/explainer/voice/next")).body.id}/done`, { failed: "failed" });
  await make();
  assert.ok(lines.some((one) => one.includes('"ended":"kept"') && one.includes('"waiting":0')) && lines.some((one) => one.includes('"ended":"failed"')));
  assert.doesNotMatch(lines.join(""), /Example/);
  const before = lines.length;
  await ask("GET", `/explainer/voice/${saved}`);
  await ask("GET", `/explainer/clips/${clipKey("Example words one.")}`);
  await his("GET", "/explainer/voice/next");
  assert.equal(lines.length, before);
});

test("nothing in it reaches a voice company or the room", async () => {
  for (const name of ["voice.ts", "voice-routes.ts"]) {
    const source = await readFile(new URL(`../../../src/modules/explainer/${name}`, import.meta.url), "utf8");
    assert.doesNotMatch(source, /fetch\(|https?:|eleven|online|from "\.\.\/wall/i, name);
  }
});

const env = { API_TOKEN: "test-token-0123456789abcdef0123456789", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef01", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "off", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", PRIVACY: "on", PRIVACY_FORGET: "on", LOCKDOWN: "on" };

test("in the hub itself: the phone saves a film and asks for its lines, Jarvis makes them with his own token, guests and a lockdown shut it, and Forget takes the clips too", async () => {
  const config = readConfig(env);
  const dir = await mkdtemp(join(tmpdir(), "explainer-hub-"));
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date());
  const lockdown = createLockdown({ file: lockdownPath(dir) });
  await lockdown.load();
  const folder = join(dir, "clips");
  const app = await buildApp({ logger: false, config, modes, lockdown, explanationsFile: join(dir, "explainer.json"), explainerClipsFolder: folder });
  const phone = (method: "GET" | "POST", url: string, payload?: object) => app.inject({ method, url, cookies: { hub_token: env.API_TOKEN }, headers: { origin: hubPage, "sec-fetch-site": "same-origin" }, ...(payload === undefined ? {} : { payload }) });
  const his = { authorization: `Bearer ${env.JARVIS_API_TOKEN}` };
  const id = (await phone("POST", "/explainer", { explanation: example("Example film", ["Example words one."]) })).json().id as string;
  const [ready] = Object.keys(builtInLines);
  for (const film of [id, ready]) assert.equal((await phone("POST", "/explainer/voice", { film })).statusCode, 200, film);
  const next = (await app.inject({ url: "/explainer/voice/next", headers: his })).json();
  assert.equal(next.text, "Example words one.");
  assert.equal((await app.inject({ method: "POST", url: `/explainer/voice/${next.id}/sound`, headers: { ...his, "content-type": "audio/wav" }, payload: wav() })).statusCode, 200);
  assert.deepEqual(await readdir(folder), [`${clipKey("Example words one.")}.wav`]);
  await modes.set({ mode: "guest", until: null, by: "phone" }, new Date());
  assert.deepEqual([(await phone("GET", "/explainer")).json().explanations, (await phone("GET", `/explainer/voice/${id}`)).statusCode, (await phone("GET", `/explainer/voice/${ready}`)).statusCode], [[], 409, 200]);
  await modes.set({ mode: "normal", until: null, by: "phone" }, new Date());
  assert.equal((await phone("POST", "/privacy/explainer/forget", { yes: "explainer" })).json().done, "forgot");
  assert.deepEqual([await readdir(folder), (await phone("GET", "/explainer")).json().explanations], [[], []]);
  assert.ok((await phone("GET", `/explainer/voice/${ready}`)).json().waiting > 0);
  await lockdown.setPin("482913", null, new Date());
  await lockdown.lock("phone", new Date());
  assert.deepEqual([(await phone("GET", "/explainer")).statusCode, (await phone("GET", `/explainer/voice/${ready}`)).statusCode, (await app.inject({ url: "/explainer/voice/next", headers: his })).statusCode], [423, 423, 423]);
  assert.equal(await lockdown.undo("a login", lockdown.askUndo("a login", new Date())?.challenge ?? "", "482913", new Date()), "undone");
  assert.equal((await phone("GET", `/explainer/voice/${ready}`)).json().waiting, 0, "the lockdown emptied what was waiting, and undoing it doesn't bring it back");
  await app.close();
});
