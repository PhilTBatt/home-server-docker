import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { createLoginSessions } from "../auth/sessions.js";
import type { Lockdown } from "../lockdown/lockdown.js";
import { createModes } from "../modes/modes.js";
import { cleanJpeg } from "../notebook/jpeg.js";
import { madeJpeg } from "../notebook/stand-in.js";
import { mostBoxPhotosADay, type BoxItem } from "./box.js";
import { boxAddedAlready, boxAnswerShape, boxDayIsFull, boxForJarvis, boxFromPhone, boxGuest, boxLocked, boxNoSuchItem, boxNotAnswered, boxNotOpen, boxOff, boxOneAtATime, boxPickShape, boxReaders, boxTickFromPhone, noSuchBox, notABoxPhoto } from "./box-routes.js";
import { closedLines } from "./closed.js";
import { createDrawer, mostParts } from "./drawer.js";
import { partsFull } from "./routes.js";

const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "off", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "on", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123" };
const hub = { authorization: `Bearer ${fewest.API_TOKEN}` };
const jarvis = { authorization: `Bearer ${fewest.JARVIS_API_TOKEN}` };
const wall = { authorization: `Bearer ${fewest.WALL_TOKEN}` };
const own = { origin: "https://hub.home", "sec-fetch-site": "same-origin" };
const on = { TALK_PHOTO: "on", LOGIN_SESSIONS: "on" };
const picture = madeJpeg({ scan: Buffer.from("EXAMPLE-PICTURE-OF-OLD-PARTS-0123456789", "latin1"), comment: true, exif: true });

function item(change: Partial<BoxItem> = {}): BoxItem {
  return { name: "Toggle switch", what: "A small panel toggle switch.", use: "Switching a low-voltage project on and off.", label: "3A 250V", keep: "keep", why: "Handy and easy to reuse.", unsure: false, power: "none", count: 2, ...change };
}

async function appWith(env: Record<string, string> = on, options: { guest?: boolean; lockdown?: Lockdown; folder?: string } = {}) {
  const folder = options.folder ?? (await mkdtemp(join(tmpdir(), "parts-box-")));
  const file = join(folder, "parts.json");
  const config = readConfig({ ...fewest, ...env, ...(options.guest === true ? { MODES: "on" } : {}), ...(options.lockdown === undefined ? {} : { LOCKDOWN: "on" }) });
  const modes = options.guest === true ? createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} }) : undefined;
  if (modes !== undefined) await modes.load(new Date());
  const app = await buildApp({ logger: false, config, parts: createDrawer({ file }), partsBoxDayFile: join(folder, "parts-box-day.json"), loginSessions: createLoginSessions({ file: join(folder, "sessions.json") }), ...(modes === undefined ? {} : { modes }), ...(options.lockdown === undefined ? {} : { lockdown: options.lockdown }) });
  const loggedIn = config.login.sessions === true ? (await app.inject({ method: "POST", url: "/auth/login", payload: { token: fewest.API_TOKEN } })).cookies.find((one) => one.name === "hub_session")?.value : undefined;
  const phone: Record<string, string> = loggedIn === undefined ? { hub_token: fewest.API_TOKEN } : { hub_session: loggedIn };
  const send = (more: { headers?: Record<string, string>; cookies?: Record<string, string>; payload?: Buffer; type?: string } = {}) => app.inject({ method: "POST", url: "/parts/box", headers: { "content-type": more.type ?? "image/jpeg", ...(more.headers ?? own) }, cookies: more.cookies ?? phone, payload: more.payload ?? picture });
  const next = () => app.inject({ url: "/parts/box/next", headers: jarvis });
  const answer = (check: string, payload: unknown, headers: Record<string, string> = jarvis) => app.inject({ method: "POST", url: `/parts/box/${check}/answer`, headers, payload: payload as object });
  const view = (check: string) => app.inject({ url: `/parts/box/${check}`, cookies: phone });
  const tick = (check: string, picks: unknown, more: { headers?: Record<string, string>; cookies?: Record<string, string> } = {}) => app.inject({ method: "POST", url: `/parts/box/${check}/add`, headers: more.headers ?? own, cookies: more.cookies ?? (more.headers === undefined ? phone : {}), payload: { picks } });
  const drawer = async () => (await app.inject({ url: "/parts", headers: hub })).json().parts as { name: string; count: number }[];
  const answered = async (items: unknown[]) => {
    const check = (await send()).json().check as string;
    await next();
    const sent = await answer(check, { answer: { items } });
    assert.deepEqual(sent.json(), { done: true, kept: true }, sent.body);
    return check;
  };
  return { app, folder, file, modes, phone, send, next, answer, view, tick, drawer, answered };
}

test("with asking about a photo switched off every route is a 404 that says so, and nothing new is a switch", async () => {
  const { app, send, phone } = await appWith({ LOGIN_SESSIONS: "on" });
  const id = "0123456789abcdef";
  for (const reply of [await send(), await app.inject({ url: "/parts/box/next", headers: jarvis }), await app.inject({ method: "POST", url: `/parts/box/${id}/answer`, headers: jarvis, payload: { failed: "too-slow" } }), await app.inject({ url: `/parts/box/${id}`, cookies: phone }), await app.inject({ method: "POST", url: `/parts/box/${id}/add`, headers: own, cookies: phone, payload: { picks: [0] } })]) assert.deepEqual([reply.statusCode, reply.json()], [404, boxOff]);
  assert.match(boxOff.error, /TALK_PHOTO/);
  assert.equal((await app.inject({ url: "/parts", headers: hub })).statusCode, 200, "the drawer itself is as before");
  assert.ok(!("partsBox" in readConfig({ ...fewest, ...on })));
});

test("a photo comes only from a login on the hub's own page, cleaned, one at a time; Jarvis's token takes it once and only he answers; only the login reads the answer", async () => {
  const { app, send, next, answer, view, phone } = await appWith();
  for (const [reply, why] of [[await send({ cookies: {}, headers: { ...own, ...hub } }), "the hub's token"], [await send({ cookies: {}, headers: { ...own, ...jarvis } }), "Jarvis's token"], [await send({ cookies: {}, headers: { ...own, ...wall } }), "the wall's token"], [await send({ headers: { origin: "https://evil.example", "sec-fetch-site": "cross-site" } }), "another site"], [await send({ headers: {} }), "no origin"]] as const) assert.ok(reply.statusCode === 403 || reply.statusCode === 401, `${why}: ${reply.statusCode}`);
  assert.deepEqual((await send({ cookies: {}, headers: { ...own, ...jarvis } })).json(), boxFromPhone);
  for (const payload of [Buffer.from("not a photo"), Buffer.alloc(0)]) assert.deepEqual([(await send({ payload })).statusCode, (await send({ payload })).json()], [415, notABoxPhoto]);
  const sent = await send();
  assert.equal(sent.statusCode, 202, sent.body);
  assert.deepEqual(Object.keys(sent.json()), ["check", "waitSeconds"]);
  assert.equal(sent.headers["cache-control"], "no-store");
  const check = sent.json().check as string;
  assert.deepEqual([(await send()).statusCode, (await send()).json()], [409, boxOneAtATime]);
  assert.deepEqual((await view(check)).json(), { state: "waiting" });
  for (const headers of [hub, wall]) assert.ok([401, 403].includes((await app.inject({ url: "/parts/box/next", headers })).statusCode));
  assert.deepEqual((await app.inject({ url: "/parts/box/next", headers: hub })).json(), boxForJarvis);
  assert.deepEqual((await app.inject({ url: "/parts/box/next", cookies: phone })).json(), boxForJarvis);
  const taken = await next();
  assert.equal(taken.statusCode, 200);
  assert.deepEqual(Object.keys(taken.json()), ["check", "photo", "width", "height"]);
  const bytes = Buffer.from(taken.json().photo as string, "base64");
  assert.deepEqual(bytes, cleanJpeg(picture)?.bytes, "what Jarvis gets is the cleaned photo");
  assert.ok(bytes.length < picture.length && !bytes.includes("Exif"));
  assert.deepEqual([(await answer(check, { answer: { items: [] } }, hub)).statusCode, (await answer(check, { answer: { items: [] } }, hub)).json()], [403, boxForJarvis]);
  for (const body of [{}, { answer: { items: [] }, failed: "too-slow" }, { failed: "no-jarvis" }, { failed: "because" }, { items: [] }]) assert.deepEqual([(await answer(check, body)).statusCode, (await answer(check, body)).json()], [400, boxAnswerShape], JSON.stringify(body));
  assert.deepEqual([(await answer("0123456789abcdef", { answer: { items: [] } })).statusCode, (await answer("../x", { failed: "too-slow" })).statusCode], [404, 404]);
  assert.deepEqual((await answer(check, { answer: { items: [item()] } })).json(), { done: true, kept: true });
  assert.deepEqual([(await answer(check, { answer: { items: [] } })).statusCode, (await answer(check, { answer: { items: [] } })).json()], [409, boxNotOpen]);
  for (const headers of [hub, jarvis, wall]) {
    const read = await app.inject({ url: `/parts/box/${check}`, headers });
    assert.ok([401, 403].includes(read.statusCode));
    if (read.statusCode === 403) assert.deepEqual(read.json(), boxReaders);
  }
  assert.deepEqual((await view(check)).json(), { state: "answered", items: [{ ...item(), warn: false, added: false }] });
  assert.deepEqual([(await view("0123456789abcdef")).statusCode, (await view("0123456789abcdef")).json()], [404, noSuchBox]);
});

test("nothing reaches the drawer without a tick, and the tick is the phone's login on the hub's own page: not Jarvis's token, the hub's or the wall's", async () => {
  const { answered, tick, drawer, view, app, phone } = await appWith();
  const check = await answered([item(), item({ name: "Laptop charger", what: "A 19 V laptop charger.", label: "INPUT 100-240V 1.5A", power: "mains", use: "Safe to open for the transformer.", count: 1 }), item({ name: "Mystery board", unsure: true, keep: "maybe", count: 1 })]);
  assert.deepEqual(await drawer(), [], "an answer alone adds nothing");
  for (const headers of [jarvis, hub, wall]) {
    const refused = await tick(check, [0], { headers: { ...own, ...headers } });
    assert.ok([401, 403].includes(refused.statusCode), String(refused.statusCode));
    if (refused.statusCode === 403) assert.deepEqual(refused.json(), boxTickFromPhone);
  }
  assert.equal((await tick(check, [0], { headers: { ...own, ...jarvis } })).statusCode, 403);
  assert.equal((await app.inject({ method: "POST", url: `/parts/box/${check}/add`, headers: { origin: "https://evil.example", "sec-fetch-site": "cross-site" }, cookies: phone, payload: { picks: [0] } })).statusCode, 403);
  assert.deepEqual(await drawer(), []);
  for (const picks of [[], [0, 0], [-1], [1.5], ["0"], [12], null, Array.from({ length: 13 }, (_, n) => n)]) assert.deepEqual([(await tick(check, picks)).statusCode, (await tick(check, picks)).json()], [400, boxPickShape], JSON.stringify(picks));
  assert.deepEqual([(await tick(check, [5])).statusCode, (await tick(check, [5])).json()], [404, boxNoSuchItem]);
  assert.deepEqual([(await tick("0123456789abcdef", [0])).statusCode, (await tick("0123456789abcdef", [0])).json()], [404, noSuchBox]);
  const shown = (await view(check)).json().items as { what: string; use: string; warn: boolean }[];
  assert.deepEqual([shown[1]?.what, shown[1]?.use, shown[1]?.warn], [closedLines.mains.what, "", true], "the claim about opening a mains part never reaches the phone");
  const added = await tick(check, [0, 1]);
  assert.equal(added.statusCode, 201, added.body);
  assert.equal(added.json().added, 2);
  assert.deepEqual((await drawer()).map((part) => [part.name, part.count]), [["Laptop charger", 1], ["Toggle switch", 2]]);
  assert.deepEqual(added.json().box.items.map((one: { added: boolean }) => one.added), [true, true, false]);
  assert.deepEqual([(await tick(check, [1])).statusCode, (await tick(check, [1])).json()], [409, boxAddedAlready]);
  assert.equal((await drawer()).length, 2, "the unticked one stays out");
  const again = await answered([item({ count: 3 })]);
  assert.equal((await tick(again, [0])).statusCode, 201);
  assert.deepEqual((await drawer()).map((part) => [part.name, part.count]), [["Laptop charger", 1], ["Toggle switch", 5]], "more of a part already there is counted on, not listed twice");
});

test("the same tick sent twice at once goes in the drawer once, and the second is told so", async () => {
  const { answered, tick, drawer } = await appWith();
  const check = await answered([item({ count: 2 }), item({ name: "Red LED", count: 5 })]);
  const both = await Promise.all([tick(check, [0, 1]), tick(check, [0, 1])]);
  assert.deepEqual(both.map((one) => one.statusCode), [201, 409]);
  assert.deepEqual(both[1]?.json(), boxAddedAlready);
  assert.deepEqual((await drawer()).map((part) => [part.name, part.count]), [["Red LED", 5], ["Toggle switch", 2]]);
});

test("a tick goes through the drawer's own limits: a full drawer refuses, and a bad file is never written over", async () => {
  const full = await appWith();
  const stamp = "2026-12-24T10:00:00.000Z";
  const { writeFile } = await import("node:fs/promises");
  await writeFile(full.file, JSON.stringify({ parts: Array.from({ length: mostParts }, (_, n) => ({ id: n.toString(16).padStart(8, "0"), name: `Part ${n}`, code: null, count: 1, want: null, place: null, deal: null, added: stamp, changed: stamp })) }));
  const check = await full.answered([item()]);
  const refused = await full.tick(check, [0]);
  assert.deepEqual([refused.statusCode, refused.json()], [409, { ...partsFull, added: 0 }]);
  assert.equal((await full.view(check)).json().items[0].added, false);
  const bad = await appWith();
  await writeFile(bad.file, "{ not json");
  const other = await bad.answered([item()]);
  assert.equal((await bad.tick(other, [0])).statusCode, 409);
  assert.equal(await readFile(bad.file, "utf8"), "{ not json");
});

test("when Jarvis fails, answers in the wrong shape or finds nothing, the phone is told which, and there's nothing to tick", async () => {
  const { send, next, answer, view, tick } = await appWith();
  const first = (await send()).json().check as string;
  assert.deepEqual([(await tick(first, [0])).statusCode, (await tick(first, [0])).json()], [409, boxNotAnswered]);
  await next();
  assert.deepEqual((await answer(first, { failed: "claude-failed" })).json(), { done: true, kept: false });
  assert.deepEqual((await view(first)).json(), { state: "failed", why: "claude-failed" });
  assert.equal((await tick(first, [0])).statusCode, 409);
  const second = (await send()).json().check as string;
  await next();
  assert.deepEqual((await answer(second, { answer: { items: [{ ...item(), keep: "definitely" }] } })).json(), { done: true, kept: false });
  assert.deepEqual((await view(second)).json(), { state: "failed", why: "bad-answer" });
  const third = (await send()).json().check as string;
  await next();
  assert.deepEqual((await answer(third, { answer: { items: [] } })).json(), { done: true, kept: true });
  assert.deepEqual((await view(third)).json(), { state: "answered", items: [] });
  assert.deepEqual([(await tick(third, [0])).statusCode, (await tick(third, [0])).json()], [404, boxNoSuchItem]);
});

test("in guest mode no photo is sent, one waiting is dropped before Jarvis takes it, an answer already in is forgotten, and a tick adds nothing", async () => {
  const { modes, send, next, view, tick, drawer, answered } = await appWith(on, { guest: true });
  const check = await answered([item()]);
  await modes?.set({ mode: "guest", until: null, by: "phone" }, new Date());
  assert.deepEqual([(await tick(check, [0])).statusCode, (await tick(check, [0])).json()], [409, boxGuest]);
  assert.deepEqual((await view(check)).json(), { state: "failed", why: "guest" });
  assert.deepEqual([(await send()).statusCode, (await send()).json()], [409, boxGuest]);
  assert.equal((await next()).statusCode, 204);
  assert.deepEqual(await drawer(), []);
  await modes?.set({ mode: "normal", until: null, by: "phone" }, new Date());
  const waiting = (await send()).json().check as string;
  await modes?.set({ mode: "guest", until: null, by: "phone" }, new Date());
  assert.equal((await next()).statusCode, 204);
  assert.deepEqual((await view(waiting)).json(), { state: "failed", why: "guest" });
});

test("while the hub is locked down no photo is sent, one waiting is dropped, and a tick adds nothing", async () => {
  const state = { locked: false };
  const lockdown = { load: async () => {}, locked: () => state.locked, view: () => ({ locked: state.locked }), lock: async () => ({}), undo: async () => ({}) } as unknown as Lockdown;
  const { send, next, view, tick, drawer, answered } = await appWith(on, { lockdown });
  const check = await answered([item()]);
  state.locked = true;
  assert.deepEqual([(await tick(check, [0])).statusCode, (await tick(check, [0])).json()], [423, boxLocked]);
  assert.deepEqual([(await send()).statusCode, (await send()).json()], [423, boxLocked]);
  assert.equal((await next()).statusCode, 204);
  state.locked = false;
  assert.deepEqual((await view(check)).json(), { state: "failed", why: "locked" });
  assert.deepEqual(await drawer(), []);
  const waiting = (await send()).json().check as string;
  state.locked = true;
  assert.equal((await next()).statusCode, 204);
  state.locked = false;
  assert.deepEqual((await view(waiting)).json(), { state: "failed", why: "locked" });
});

test("over the day's limit the next photo is refused with the number in the words", async () => {
  const { app, folder, send, next, answer } = await appWith();
  for (let n = 0; n < mostBoxPhotosADay; n++) {
    const sent = await send();
    assert.equal(sent.statusCode, 202, `${n}: ${sent.body}`);
    await next();
    await answer(sent.json().check as string, { failed: "claude-failed" });
  }
  const over = await send();
  assert.deepEqual([over.statusCode, over.json()], [429, boxDayIsFull]);
  assert.match(boxDayIsFull.error, /At most 10 photos/);
  await app.close();
  const restarted = await appWith(on, { folder });
  assert.deepEqual((await restarted.send()).json(), boxDayIsFull, "a restart the same day doesn't give another ten");
  assert.deepEqual(Object.keys(JSON.parse(await readFile(join(folder, "parts-box-day.json"), "utf8")) as object), ["day", "count"], "a day and a number, and nothing about a photo");
});
