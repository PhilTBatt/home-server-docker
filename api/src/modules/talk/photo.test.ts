import assert from "node:assert/strict";
import { mkdtemp, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Writable } from "node:stream";
import { test } from "node:test";
import Fastify from "fastify";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { quietLogger, type QuietLogger } from "../../request-logs.js";
import { createLoginSessions } from "../auth/sessions.js";
import { createModes } from "../modes/modes.js";
import { cleanJpeg, mostPhotoBytes } from "../notebook/jpeg.js";
import { madeJpeg } from "../notebook/stand-in.js";
import { hubSettings } from "../settings/registry.js";
import { createTalkDesk, mostWrittenChars, notRunning, photosOld, typesOld } from "./desk.js";
import { talk } from "./routes.js";
import { createPhotoHold, mostPhotosADay, photoKeptMs } from "./photo.js";
import { notAPhoto, photoDayFull, photoForJarvis, photoFromPhone, photoGone, photoGuest, photoHeader, photoOff, typedWanted, writtenFromPhone, writtenGuest, writtenLocked, writtenWanted } from "./photo-routes.js";

const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "off", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "on", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123" };
const hub = { authorization: `Bearer ${fewest.API_TOKEN}` };
const jarvis = { authorization: `Bearer ${fewest.JARVIS_API_TOKEN}` };
const wall = { authorization: `Bearer ${fewest.WALL_TOKEN}` };
const own = { origin: "https://hub.home", "sec-fetch-site": "same-origin" };
const on = { TALK_PHOTO: "on", LOGIN_SESSIONS: "on" };
const picture = madeJpeg({ scan: Buffer.from("EXAMPLE-PICTURE-OF-A-ROOM-0123456789", "latin1"), comment: true });
const second = Buffer.alloc(32_000, 1);

async function appWith(env: Record<string, string> = on, options: { stream?: Writable; guest?: boolean } = {}) {
  const config = readConfig({ ...fewest, ...env, ...(options.guest === true ? { MODES: "on" } : {}) });
  const modes = options.guest === true ? createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} }) : undefined;
  if (modes !== undefined) await modes.load(new Date());
  const folder = await mkdtemp(join(tmpdir(), "talk-photo-"));
  const app = await buildApp({ logger: options.stream === undefined ? false : ({ ...quietLogger, stream: options.stream } as QuietLogger & { stream: Writable }), config, loginSessions: createLoginSessions({ file: join(folder, "sessions.json") }), ...(modes === undefined ? {} : { modes }) });
  const login = async (): Promise<Record<string, string>> => (config.login.sessions === true ? { hub_session: (await app.inject({ method: "POST", url: "/auth/login", payload: { token: fewest.API_TOKEN } })).cookies.find((one) => one.name === "hub_session")?.value ?? "" } : { hub_token: fewest.API_TOKEN });
  const phone = await login();
  const next = (looks = true) => app.inject({ url: `/talk/next?taps=1${looks ? "&photos=1" : ""}`, headers: jarvis });
  const seen = async (looks = true) => {
    const waiting = next(looks);
    await new Promise((resolve) => setTimeout(resolve, 20));
    return waiting;
  };
  const photo = (more: { headers?: Record<string, string>; cookies?: Record<string, string>; payload?: Buffer; type?: string } = {}) => app.inject({ method: "POST", url: "/talk/photo", headers: { "content-type": more.type ?? "image/jpeg", ...(more.headers ?? own) }, cookies: more.cookies ?? phone, payload: more.payload ?? picture });
  const say = (key: string | null, more: { headers?: Record<string, string>; cookies?: Record<string, string> } = {}) => app.inject({ method: "POST", url: "/talk", headers: { "content-type": "application/octet-stream", ...(key === null ? {} : { [photoHeader]: key }), ...(more.headers ?? own) }, cookies: more.cookies ?? phone, payload: second });
  const type = (key: string | null, text: unknown = "what is this?", more: { headers?: Record<string, string>; cookies?: Record<string, string> } = {}) => app.inject({ method: "POST", url: "/talk/typed", headers: { ...(key === null ? {} : { [photoHeader]: key }), ...(more.headers ?? own) }, cookies: more.cookies ?? phone, payload: { text } });
  const take = (key: string, headers: Record<string, string> = jarvis) => app.inject({ url: `/talk/photo/${key}`, headers });
  return { app, folder, phone, login, next, seen, photo, say, type, take, modes };
}

async function asking(one: Awaited<ReturnType<typeof appWith>>, looks = true) {
  const waiting = one.next(looks);
  await new Promise((resolve) => setTimeout(resolve, 20));
  return waiting;
}

test("TALK_PHOTO is left out unless on, needs talking from the phone, a login per device and Jarvis's own token, and is a desk setting", () => {
  assert.ok(!("talkPhoto" in readConfig(fewest)));
  assert.deepEqual(readConfig({ ...fewest, ...on }).talkPhoto, { on: true });
  const needs = /TALK_PHOTO \(on needs TALK=on, LOGIN_SESSIONS=on and Jarvis's own token, JARVIS_API_TOKEN, too\)/;
  for (const missing of [{ TALK: "off" }, { LOGIN_SESSIONS: "off" }, { JARVIS_API_TOKEN: "" }]) assert.throws(() => readConfig({ ...fewest, ...on, ...missing }), { message: needs }, JSON.stringify(missing));
  assert.throws(() => readConfig({ ...fewest, ...on, TALK_PHOTO: "yes" }), { message: /TALK_PHOTO \(off or on\)/ });
  assert.deepEqual(hubSettings.find((one) => one.key === "TALK_PHOTO"), { key: "TALK_PHOTO", name: "asking Jarvis about a photo, by Claude", category: "phone", phone: "desk" });
});

test("with the switch off every photo route is a 404 for every caller, the phone isn't told of it, and talking goes on as it did", async () => {
  const one = await appWith({ LOGIN_SESSIONS: "on" });
  const waiting = asking(one);
  await new Promise((resolve) => setTimeout(resolve, 40));
  for (const headers of [own, hub, jarvis]) {
    for (const reply of [await one.photo({ headers }), await one.type("ab".repeat(16), "what?", { headers }), await one.take("ab".repeat(16), headers === own ? hub : headers)]) assert.deepEqual([reply.statusCode, reply.json()], [404, photoOff]);
  }
  assert.ok(!("talkPhoto" in (await one.app.inject({ url: "/system/features", headers: hub })).json()));
  assert.equal((await one.app.inject({ url: "/talk/status", headers: hub })).json().photos, undefined);
  assert.equal((await one.say("ab".repeat(16))).statusCode, 404, "a recording with a photo isn't sent without it");
  const plain = await one.say(null);
  assert.equal(plain.statusCode, 202);
  const taken = await waiting;
  assert.deepEqual([taken.statusCode, taken.headers["talk-id"]], [200, plain.json().id], "and it isn't left for Jarvis either");
  await one.app.close();
});

test("a photo is cleaned, held for one question, handed to Jarvis once with his own token, and gone", async () => {
  const one = await appWith();
  let work = asking(one);
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.equal((await one.app.inject({ url: "/talk/status", headers: hub })).json().photos, true);
  assert.equal((await one.app.inject({ url: "/system/features", headers: hub })).json().talkPhoto, true);
  const held = await one.photo();
  assert.equal(held.statusCode, 201, held.body);
  const { key, seconds } = held.json() as { key: string; seconds: number };
  assert.match(key, /^[0-9a-f]{32}$/);
  assert.equal(seconds, photoKeptMs / 1000);
  assert.equal((await one.take(key)).statusCode, 404, "he can't have it before it's asked about");
  assert.equal((await one.say(key)).statusCode, 202);
  const asked = await work;
  assert.deepEqual([asked.statusCode, asked.headers[photoHeader], asked.rawPayload.length], [200, key, second.length]);
  for (const headers of [hub, wall, {}]) assert.notEqual((await one.take(key, headers)).statusCode, 200);
  assert.deepEqual((await one.app.inject({ url: `/talk/photo/${key}`, cookies: one.phone, headers: own })).json(), photoForJarvis);
  const taken = await one.take(key);
  assert.deepEqual([taken.statusCode, taken.headers["content-type"], taken.headers["cache-control"]], [200, "image/jpeg", "no-store"]);
  assert.deepEqual(taken.rawPayload, cleanJpeg(picture)?.bytes);
  assert.ok(taken.rawPayload.length < picture.length, "what the phone wrote in it went");
  assert.deepEqual([(await one.take(key)).statusCode, (await one.say(key)).statusCode], [404, 409], "once only, by him or by a question");
  work = asking(one);
  await new Promise((resolve) => setTimeout(resolve, 40));
  const typedKey = (await one.photo()).json().key as string;
  assert.equal((await one.type(typedKey, "  what is\n this? ")).statusCode, 202);
  const typed = await work;
  assert.deepEqual([typed.headers[photoHeader], typed.headers["content-type"], typed.body], [typedKey, "text/plain; charset=utf-8", "what is this?"]);
  await one.app.close();
});

test("only the phone's login on the hub's own page sends one: not the hub's token, Jarvis's, the wall's or another site", async () => {
  const one = await appWith();
  const work = asking(one);
  await new Promise((resolve) => setTimeout(resolve, 40));
  for (const headers of [{ ...own, ...hub }, { ...own, ...jarvis }]) {
    for (const reply of [await one.photo({ headers, cookies: {} }), await one.type("ab".repeat(16), "what?", { headers, cookies: {} })]) assert.deepEqual([reply.statusCode, reply.json()], [403, photoFromPhone]);
  }
  for (const headers of [{}, { origin: "https://example.com" }, { origin: "https://hub.home", "sec-fetch-site": "cross-site" }]) assert.deepEqual((await one.photo({ headers: headers as Record<string, string> })).json(), photoFromPhone);
  const key = (await one.photo()).json().key as string;
  assert.equal((await one.say(key, { headers: hub, cookies: {} })).statusCode, 403, "and a recording with one is the phone's too");
  const other = await one.login();
  assert.deepEqual((await one.say(key, { cookies: other })).json(), photoGone, "one login can't ask about another's");
  assert.equal((await one.say(key)).statusCode, 202);
  await work;
  await one.app.close();
});

test("what isn't a JPEG the hub can clean is refused, and so is a question with none or too long a one", async () => {
  const one = await appWith();
  const work = asking(one);
  await new Promise((resolve) => setTimeout(resolve, 40));
  for (const payload of [Buffer.from("<svg onload=alert(1)>"), Buffer.alloc(1000), madeJpeg({ width: 5000, height: 10 })]) assert.deepEqual((await one.photo({ payload })).json(), notAPhoto);
  assert.equal((await one.photo({ payload: Buffer.alloc(mostPhotoBytes + 1) })).statusCode, 413);
  assert.equal((await one.photo({ type: "image/png" })).statusCode, 415);
  const key = (await one.photo()).json().key as string;
  for (const text of ["", "   ", 7, "x".repeat(201), `What is this?\n\n${"Tell me about the part in the corner. ".repeat(8)}`, `${"x".repeat(200)}\u{1f996}`]) assert.deepEqual((await one.type(key, text)).json(), typedWanted);
  assert.deepEqual((await one.type("../etc/passwd")).json(), photoGone);
  assert.equal((await one.type(key)).statusCode, 202, "a question that was refused didn't use it up");
  await work;
  await one.app.close();
});

test("never in guest mode: none is taken, and one already waiting isn't handed over", async () => {
  const one = await appWith(on, { guest: true });
  const work = asking(one, false);
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.deepEqual([(await one.photo()).statusCode, (await one.photo()).json().error], [409, photosOld], "nor by a Jarvis too old to look");
  const looking = asking(one);
  await new Promise((resolve) => setTimeout(resolve, 40));
  const key = (await one.photo()).json().key as string;
  await one.modes?.set({ mode: "guest", until: null, by: "phone" }, new Date());
  for (const reply of [await one.photo(), await one.say(key), await one.type(key)]) assert.deepEqual([reply.statusCode, reply.json()], [409, photoGuest]);
  assert.equal((await one.app.inject({ url: "/talk/status", headers: hub })).json().photos, undefined, "so the button goes");
  await one.modes?.set({ mode: "normal", until: null, by: "phone" }, new Date());
  assert.equal((await one.say(key)).statusCode, 202);
  const [plain, looked] = await Promise.all([work, looking]);
  assert.deepEqual([plain.statusCode, looked.statusCode, looked.headers[photoHeader]], [204, 200, key], "and an older Jarvis is never handed one");
  await one.modes?.set({ mode: "guest", until: null, by: "phone" }, new Date());
  assert.equal((await one.take(key)).statusCode, 404);
  await one.app.close();
});

test("what he types reaches Jarvis as his words with no photo and photos off, whole up to the most, and only once a Jarvis says he reads it", async () => {
  const lines: string[] = [];
  const stream = new Writable({ write: (chunk, _encoding, done) => void (lines.push(String(chunk)), done()) });
  const one = await appWith({ LOGIN_SESSIONS: "on" }, { stream });
  const status = async () => (await one.app.inject({ url: "/talk/status", headers: hub })).json().types;
  assert.deepEqual([(await one.type(null)).statusCode, (await one.type(null)).json().error, await status()], [503, notRunning, undefined]);
  const older = one.seen(false);
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.deepEqual([(await one.type(null)).statusCode, (await one.type(null)).json().error, await status()], [409, typesOld, undefined], "an older one would cut it short without a word");
  const reads = one.app.inject({ url: "/talk/next?taps=1&types=1", headers: jarvis });
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.equal(await status(), true);
  for (const text of ["", "  \n ", 7, null, "x".repeat(mostWrittenChars + 1)]) assert.deepEqual([(await one.type(null, text)).statusCode, (await one.type(null, text)).json()], [400, writtenWanted]);
  const long = `quiet mode off ${"x".repeat(mostWrittenChars - 15)}`;
  const sent = await one.type(null, `  ${long.replace("mode off", "mode\n off")} `);
  assert.equal(sent.statusCode, 202);
  const taken = (await Promise.all([older, reads])).find((reply) => reply.statusCode === 200);
  assert.deepEqual([taken?.headers["talk-id"], taken?.headers["content-type"], taken?.headers[photoHeader], taken?.body], [sent.json().id, "text/plain; charset=utf-8", undefined, long]);
  assert.ok(lines.some((line) => line.includes("something typed on the phone")) && !lines.some((line) => line.includes("quiet mode")), "the log never has the words");
  await one.app.close();
});

test("only the phone's login on the hub's own page types to him, and never in guest mode or a lockdown", async () => {
  const one = await appWith({ LOGIN_SESSIONS: "on" }, { guest: true });
  const reads = one.app.inject({ url: "/talk/next?taps=1&types=1", headers: jarvis });
  await new Promise((resolve) => setTimeout(resolve, 40));
  for (const headers of [{ ...own, ...hub }, { ...own, ...jarvis }]) assert.deepEqual((await one.type(null, "hello", { headers, cookies: {} })).json(), writtenFromPhone);
  for (const headers of [{}, { origin: "https://example.com" }, { origin: "https://hub.home", "sec-fetch-site": "cross-site" }]) assert.deepEqual((await one.type(null, "hello", { headers: headers as Record<string, string> })).json(), writtenFromPhone);
  await one.modes?.set({ mode: "guest", until: null, by: "phone" }, new Date());
  const said = await one.type(null, "hello");
  assert.deepEqual([said.statusCode, said.json(), (await one.app.inject({ url: "/talk/status", headers: hub })).json().types], [409, writtenGuest, undefined]);
  await one.modes?.set({ mode: "normal", until: null, by: "phone" }, new Date());
  assert.equal((await one.type(null, "hello")).statusCode, 202);
  assert.equal((await reads).body, "hello");
  await one.app.close();
  const shut = Fastify();
  shut.decorateRequest("caller", "login");
  const desk = createTalkDesk();
  desk.take(Date.now());
  desk.knows({ thinks: false, photos: false, types: true }, Date.now());
  await shut.register(talk, { features: readConfig(fewest).features, desk, shut: () => "locked", photo: { on: false, origins: [own.origin], ownerOf: async () => "a" } });
  const locked = await shut.inject({ method: "POST", url: "/typed", headers: own, payload: { text: "hello" } });
  assert.deepEqual([locked.statusCode, locked.json(), (await shut.inject("/status")).json().types], [423, writtenLocked, undefined]);
  await shut.close();
});

test("with no Jarvis running the phone's told that", async () => {
  const one = await appWith();
  const reply = await one.photo();
  assert.deepEqual([reply.statusCode, reply.json().error], [503, notRunning]);
  await one.app.close();
});

test("a photo is one per login, forgotten after two minutes, and 30 a day", () => {
  let keys = 0;
  const hold = createPhotoHold(() => `${++keys}`.padStart(32, "0"));
  const photo = { bytes: Buffer.alloc(10), width: 1, height: 1 };
  const at = Date.parse("2026-12-18T10:00:00Z");
  const keyOf = (held: { key: string } | { refused: string }) => ("key" in held ? held.key : assert.fail(held.refused));
  const first = keyOf(hold.hold("a", photo, at));
  const other = keyOf(hold.hold("b", photo, at));
  const second = keyOf(hold.hold("a", photo, at));
  assert.deepEqual([hold.ask(first, "a", at), hold.held().photos], [false, 2], "a new one takes the old one's place");
  assert.equal(hold.ask(second, "b", at), false);
  assert.equal(hold.ask(second, "a", at + photoKeptMs), true);
  assert.equal(hold.ask(second, "a", at + photoKeptMs), false, "one question each");
  hold.sweep(at + photoKeptMs + 1);
  assert.deepEqual([hold.ask(other, "b", at + photoKeptMs + 1), hold.held().photos], [false, 1], "not asked about in time");
  hold.sweep(at + 2 * photoKeptMs + 1);
  assert.deepEqual([hold.take(second, at + 2 * photoKeptMs + 1), hold.held()], [null, { photos: 0, bytes: 0, today: 3 }], "nor taken in time");
  for (let count = 3; count < mostPhotosADay; count++) hold.hold("a", photo, at);
  assert.deepEqual(hold.hold("a", photo, at), { refused: "day" });
  assert.ok("key" in hold.hold("a", photo, at + 24 * 60 * 60_000), "and the count starts again the next day");
  assert.match(photoDayFull.error, /At most 30 photos a day/);
});

test("the day's photos start again at midnight in London, not an hour later in summer", () => {
  const hold = createPhotoHold();
  const photo = { bytes: Buffer.alloc(10), width: 1, height: 1 };
  for (let count = 0; count < mostPhotosADay; count++) hold.hold("a", photo, Date.parse("2027-06-30T22:50:00Z"));
  assert.deepEqual(hold.hold("a", photo, Date.parse("2027-06-30T22:59:00Z")), { refused: "day" });
  assert.ok("key" in hold.hold("a", photo, Date.parse("2027-06-30T23:01:00Z")));
});

test("no file is written and the log holds sizes, never the key or the picture", async () => {
  const lines: string[] = [];
  const one = await appWith(on, { stream: new Writable({ write: (chunk: Buffer, _encoding, done) => (lines.push(chunk.toString()), done()) }) });
  const before = await readdir(one.folder);
  const work = asking(one);
  await new Promise((resolve) => setTimeout(resolve, 40));
  const key = (await one.photo()).json().key as string;
  await one.type(key, "what is this pineapple?");
  await work;
  await one.take(key);
  assert.deepEqual(await readdir(one.folder), before);
  const log = lines.join("");
  assert.match(log, /a photo from the phone is held for its question/);
  assert.doesNotMatch(log, new RegExp(`pineapple|EXAMPLE-PICTURE|${key}`));
  await one.app.close();
});
