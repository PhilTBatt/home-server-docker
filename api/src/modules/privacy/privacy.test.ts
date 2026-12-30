import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { createModes } from "../modes/modes.js";
import { createDogLog } from "../dogs/log.js";
import { createJarvisLogDesk, readReport } from "./jarvis.js";
import { forgetOff, forgetShape, noStore, notForgotten, notInGuest, phoneOnly, privacyOff, reportByJarvis, reportShape, stillWaiting, cantForget } from "./routes.js";
import { bytesOn, createPrivacyStores, StoreRefused, type PersonalStore } from "./stores.js";
import type { LeftoverFiles } from "./leftover.js";
import { diaryNoForget, footballNoForget, guidesNoForget, personalStores } from "./setup.js";

const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off" };
const hub = { authorization: "Bearer test-token-0123456789abcdef0123456789" };
const phone = { hub_token: "test-token-0123456789abcdef0123456789" };
const wall = { wall_token: fewest.WALL_TOKEN };
const at = new Date("2026-11-30T12:00:00.000Z");

const leftIn = (dir: string): LeftoverFiles => ({ events: join(dir, "events"), patterns: join(dir, "patterns.json"), playTime: join(dir, "sessions.json"), devices: join(dir, "devices.json"), football: join(dir, "watched.json"), dealGuides: join(dir, "guides.json"), deckbuilder: join(dir, "deckbuilder"), location: join(dir, "location"), commute: join(dir, "commute.json"), dayTally: join(dir, "daymap"), party: join(dir, "party.json"), deliveries: join(dir, "deliveries.json"), shared: join(dir, "shared.json"), lists: join(dir, "lists.json"), houseMap: join(dir, "house-map.json"), platforms: join(dir, "platforms.json"), claudePages: join(dir, "pages") });

async function appWith(env: Record<string, string>, options: { guest?: boolean; stores?: PersonalStore[] } = {}) {
  const config = readConfig({ ...fewest, ...env });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date());
  if (options.guest === true) await modes.set({ mode: "guest", until: null, by: "phone" }, new Date());
  const dir = await mkdtemp(join(tmpdir(), "p129-"));
  const dogFile = join(dir, "dogs.json");
  const dogLog = createDogLog({ file: dogFile });
  const lines: string[] = [];
  const app = await buildApp({ logger: false, config, modes, dogLog, privacyJarvis: createJarvisLogDesk(), privacyFiles: { ...leftIn(dir), dogs: dogFile }, personalStores: options.stores });
  return { app, dogLog, dogFile, modes, lines };
}

const forgetting = { PRIVACY: "on", PRIVACY_FORGET: "on", DOG_LOG: "on" };

test("PRIVACY and PRIVACY_FORGET are off unless set to on, forgetting needs the list, and anything else is refused", () => {
  assert.equal(readConfig(fewest).privacy, undefined);
  assert.equal(readConfig({ ...fewest, PRIVACY: "off", PRIVACY_FORGET: "off" }).privacy, undefined);
  assert.deepEqual(readConfig({ ...fewest, PRIVACY: "on" }).privacy, { on: true, forget: false });
  assert.deepEqual(readConfig({ ...fewest, PRIVACY: "on", PRIVACY_FORGET: "on" }).privacy, { on: true, forget: true });
  assert.throws(() => readConfig({ ...fewest, PRIVACY_FORGET: "on" }), /PRIVACY_FORGET \(on needs PRIVACY=on too\)/);
  assert.throws(() => readConfig({ ...fewest, PRIVACY: "yes" }), /PRIVACY/);
});

test("with PRIVACY off every route is a 404 that says so, the features list leaves it out, and the dog log works as before", async () => {
  const { app } = await appWith({ DOG_LOG: "on" });
  for (const [method, url, body] of [["GET", "/privacy", undefined], ["POST", "/privacy/dogs/forget", { yes: "dogs" }], ["POST", "/privacy/jarvis", { answers: null, lookUps: null, forgot: [] }]] as const) {
    const reply = await app.inject({ method, url, headers: hub, payload: body });
    assert.equal(reply.statusCode, 404, url);
    assert.deepEqual(reply.json(), privacyOff);
  }
  const features = (await app.inject({ url: "/system/features", headers: hub })).json();
  assert.equal("privacy" in features, false);
  assert.equal((await app.inject({ method: "POST", url: "/dogs", headers: hub, payload: { what: "fed", by: "phone" } })).statusCode, 201);
});

test("the list says what each store holds, how much, how long it's kept and whether it can be forgotten, for the hub's token or a login but never the wall's", async () => {
  const { app, dogLog } = await appWith({ PRIVACY: "on", DOG_LOG: "on" });
  await dogLog.log("fed", "phone", new Date(Date.now() - 60_000));
  assert.equal((await app.inject({ url: "/privacy", cookies: wall })).statusCode, 401);
  const reply = await app.inject({ url: "/privacy", headers: hub });
  assert.equal(reply.statusCode, 200);
  assert.equal(reply.headers["cache-control"], "no-store");
  const body = reply.json();
  assert.equal(body.forget, false);
  assert.deepEqual(body.stores.map((row: { id: string }) => row.id), ["devices", "dogs", "notebook", "phone-inbox", "app-opens", "robots", "month-tally", "circuits", "bench-builds", "pc", "making", "forge", "explainer", "gadget-studio", "model-library", "model-steps", "model-designs", "lists", "print-list", "five-a-side", "shapes", "workshop-log", "page-review", "speed-checks", "house-map", "phone-cant-do"], "Jarvis's logs are listed only once he reports, so only with JARVIS_PRIVACY on");
  const dogs = body.stores.find((row: { id: string }) => row.id === "dogs");
  assert.deepEqual({ ...dogs, oldest: typeof dogs.oldest, bytes: dogs.bytes > 0 }, { id: "dogs", title: "The dog log", holds: "When the dogs were fed and walked, and whether it was logged by phone or by voice", kept: "8 days, at most 100 entries", place: "disk", read: "ok", items: 1, unit: "entries", bytes: true, oldest: "string", forget: "no", why: null }, "the list's own forget says forgetting is off");
  assert.equal((await app.inject({ url: "/privacy", cookies: phone })).statusCode, 200);
  assert.equal((await app.inject({ url: "/system/features", headers: hub })).json().privacy, true);
  const off = await app.inject({ method: "POST", url: "/privacy/dogs/forget", cookies: phone, payload: { yes: "dogs" } });
  assert.deepEqual([off.statusCode, off.json()], [404, forgetOff]);
});

test("forgetting is only from a login, never a Bearer token, so neither Jarvis nor Claude Code can, and only with the store's own id as the yes", async () => {
  const { app, dogLog, dogFile } = await appWith(forgetting);
  await dogLog.log("fed", "phone", new Date(Date.now() - 60_000));
  const token = await app.inject({ method: "POST", url: "/privacy/dogs/forget", headers: hub, payload: { yes: "dogs" } });
  assert.deepEqual([token.statusCode, token.json()], [403, phoneOnly]);
  const both = await app.inject({ method: "POST", url: "/privacy/dogs/forget", headers: hub, cookies: phone, payload: { yes: "dogs" } });
  assert.equal(both.statusCode, 403, "a token alongside a login is still a token");
  assert.equal((await app.inject({ method: "POST", url: "/privacy/dogs/forget", cookies: wall, payload: { yes: "dogs" } })).statusCode, 401);
  for (const payload of [{}, { yes: "events" }, { yes: "dogs", also: 1 }, { yes: true }, ["dogs"]]) {
    const reply = await app.inject({ method: "POST", url: "/privacy/dogs/forget", cookies: phone, payload });
    assert.deepEqual([reply.statusCode, reply.json()], [400, forgetShape], JSON.stringify(payload));
  }
  const unknown = await app.inject({ method: "POST", url: "/privacy/nothing/forget", cookies: phone, payload: { yes: "nothing" } });
  assert.deepEqual([unknown.statusCode, unknown.json()], [404, noStore]);
  assert.equal((await stat(dogFile)).isFile(), true, "nothing was forgotten yet");
  const done = await app.inject({ method: "POST", url: "/privacy/dogs/forget", cookies: phone, payload: { yes: "dogs" } });
  assert.equal(done.statusCode, 200);
  assert.equal(done.json().done, "forgot");
  assert.equal(done.json().row.items, 0);
  await assert.rejects(stat(dogFile), /ENOENT/);
  assert.deepEqual((await app.inject({ url: "/dogs", headers: hub })).json().recent, []);
});

test("in guest mode the list and forgetting are refused, whoever asks", async () => {
  const { app } = await appWith(forgetting, { guest: true });
  for (const reply of [await app.inject({ url: "/privacy", headers: hub }), await app.inject({ url: "/privacy", cookies: phone }), await app.inject({ method: "POST", url: "/privacy/dogs/forget", cookies: phone, payload: { yes: "dogs" } })]) assert.deepEqual([reply.statusCode, reply.json()], [409, notInGuest]);
});

test("Jarvis reports his two logs' sizes with his token; a yes on the phone asks him to forget one in his next reply, and his report that he did clears it", async () => {
  const { app } = await appWith(forgetting);
  const report = (body: unknown) => app.inject({ method: "POST", url: "/privacy/jarvis", headers: hub, payload: body as Record<string, unknown> });
  const early = await app.inject({ method: "POST", url: "/privacy/jarvis-answers/forget", cookies: phone, payload: { yes: "jarvis-answers" } });
  assert.deepEqual([early.statusCode, early.json()], [404, noStore], "not before he's reported");
  const sizes = { answers: { lines: 12, bytes: 3400, oldest: "2026-11-01T09:00:00.000Z" }, lookUps: null, forgot: [] };
  const first = await report(sizes);
  assert.deepEqual([first.statusCode, first.json()], [200, { forget: [] }]);
  const rows = (await app.inject({ url: "/privacy", headers: hub })).json().stores;
  assert.deepEqual(rows.find((row: { id: string }) => row.id === "jarvis-answers"), { id: "jarvis-answers", title: "Jarvis's answer log", holds: "A line per answer: its times, cost, rating and whether it was spoken, typed or from the phone; never the words", kept: "Until it's forgotten: the log isn't trimmed (jarvis/data/answers.jsonl)", place: "jarvis", read: "ok", items: 12, unit: "lines", bytes: 3400, oldest: "2026-11-01T09:00:00.000Z", forget: "yes", why: null });
  assert.equal(rows.find((row: { id: string }) => row.id === "jarvis-look-ups").items, 0, "no look-up log yet");
  assert.equal(rows.find((row: { id: string }) => row.id === "jarvis-look-ups").kept, "Until it's forgotten; past 1 MB only its newest 500 KB is kept (jarvis/data/look-ups.jsonl)");
  const asked = await app.inject({ method: "POST", url: "/privacy/jarvis-answers/forget", cookies: phone, payload: { yes: "jarvis-answers" } });
  assert.equal(asked.json().done, "asked");
  assert.equal(asked.json().row.forget, "waiting");
  const again = await app.inject({ method: "POST", url: "/privacy/jarvis-answers/forget", cookies: phone, payload: { yes: "jarvis-answers" } });
  assert.deepEqual([again.statusCode, again.json()], [409, stillWaiting]);
  assert.deepEqual((await report(sizes)).json(), { forget: ["answers"] });
  assert.deepEqual((await report({ answers: { lines: 0, bytes: 0, oldest: null }, lookUps: null, forgot: ["answers"] })).json(), { forget: [] });
  const after = (await app.inject({ url: "/privacy", headers: hub })).json().stores.find((row: { id: string }) => row.id === "jarvis-answers");
  assert.deepEqual([after.items, after.forget], [0, "yes"]);
  for (const bad of [{}, { ...sizes, forgot: ["chats"] }, { ...sizes, forgot: ["answers", "answers"] }, { ...sizes, answers: { lines: -1, bytes: 0, oldest: null } }, { ...sizes, answers: { lines: 1, bytes: 0, oldest: "yesterday" } }, { ...sizes, answers: { lines: 1, bytes: 0, oldest: null, words: "hi" } }, { ...sizes, extra: 1 }]) {
    const reply = await report(bad);
    assert.deepEqual([reply.statusCode, reply.json()], [400, reportShape], JSON.stringify(bad));
  }
});

test("Jarvis's report is read strictly", () => {
  assert.deepEqual(readReport({ answers: null, lookUps: { lines: 1, bytes: 10, oldest: null }, forgot: ["look-ups"] }), { answers: null, lookUps: { lines: 1, bytes: 10, oldest: null }, forgot: ["look-ups"] });
  assert.equal(readReport({ answers: null, lookUps: null, forgot: "answers" }), null);
  assert.equal(readReport({ answers: { lines: 1.5, bytes: 10, oldest: null }, lookUps: null, forgot: [] }), null);
});

test("a store is checked as it's added: its id, plain words, a place, and a forget or a reason; a second with the same id is refused", () => {
  const stores = createPrivacyStores({ forgetOn: true });
  const good: PersonalStore = { id: "trail", title: "Where you've been", holds: "Points", kept: "90 days", place: "disk", count: async () => ({ items: 1, unit: "points", bytes: 1, oldest: null }), forget: async () => "forgot" };
  stores.add(good);
  assert.throws(() => stores.add(good), StoreRefused);
  assert.throws(() => stores.add({ ...good, id: "Trail" }), StoreRefused);
  assert.throws(() => stores.add({ ...good, id: "x" }), StoreRefused);
  assert.throws(() => stores.add({ ...good, id: "other", title: "<b>bold</b>\u202e" }), StoreRefused);
  assert.throws(() => stores.add({ ...good, id: "other", title: "" }), StoreRefused);
  assert.throws(() => stores.add({ ...good, id: "other", place: "cloud" as "disk" }), StoreRefused);
  assert.throws(() => stores.add({ ...good, id: "other", forget: undefined }), StoreRefused);
  stores.add({ ...good, id: "other", forget: undefined, noForget: "Kept elsewhere" });
  assert.deepEqual(stores.ids(), ["trail", "other"]);
});

test("a store that can't be counted, or is slow, shows failed while the rest show; one that can't be forgotten says so; a forget that throws is a 500 with no words logged", async () => {
  const broken: PersonalStore = { id: "broken", title: "Broken", holds: "Nothing", kept: "Never", place: "disk", count: async () => { throw new Error("secret words"); }, forget: async () => { throw new Error("secret words"); } };
  const slow: PersonalStore = { id: "slow", title: "Slow", holds: "Nothing", kept: "Never", place: "memory", count: () => new Promise(() => undefined), noForget: "It can't be" };
  const stores = createPrivacyStores({ forgetOn: true, waitMs: 20 });
  stores.add(broken);
  stores.add(slow);
  const rows = await stores.list(at);
  assert.deepEqual(rows.map((row) => [row.id, row.read, row.forget, row.why]), [["broken", "failed", "yes", null], ["slow", "failed", "no", "It can't be"]]);
  assert.deepEqual(await stores.forget("slow", at), { refused: "no forget" });
  assert.deepEqual(await stores.forget("broken", at), { refused: "failed" });
  const { app } = await appWith(forgetting, { stores: [broken, slow] });
  const logged: string[] = [];
  app.log.warn = ((...parts: unknown[]) => void logged.push(JSON.stringify(parts))) as typeof app.log.warn;
  const failed = await app.inject({ method: "POST", url: "/privacy/broken/forget", cookies: phone, payload: { yes: "broken" } });
  assert.deepEqual([failed.statusCode, failed.json()], [500, notForgotten]);
  const refused = await app.inject({ method: "POST", url: "/privacy/slow/forget", cookies: phone, payload: { yes: "slow" } });
  assert.deepEqual([refused.statusCode, refused.json()], [409, cantForget]);
  assert.ok(!logged.join("").includes("secret"));
});

test("the standard stores are listed only for the parts that are on, the diary can't be forgotten from here and says why, and sizes on disk add up a folder's files", async () => {
  assert.deepEqual(personalStores({}), []);
  const diary = personalStores({ diary: true });
  assert.deepEqual(diary.map((store) => [store.id, store.place, store.forget === undefined, store.noForget]), [["diary", "brain", true, diaryNoForget]]);
  const dir = await mkdtemp(join(tmpdir(), "p129-bytes-"));
  await writeFile(join(dir, "a.jsonl"), "12345");
  await writeFile(join(dir, "b.jsonl"), "123");
  assert.equal(await bytesOn([dir, join(dir, "missing.json")]), 8);
  assert.equal(await bytesOn([join(dir, "a.jsonl")]), 5);
  assert.equal(await readFile(join(dir, "a.jsonl"), "utf8"), "12345");
});

test("the football's watched list and the deal watcher's guide prices are listed when they're on, with counts from their own files, and say why they aren't forgotten here", async () => {
  const dir = await mkdtemp(join(tmpdir(), "p129-more-"));
  await writeFile(join(dir, "watched.json"), JSON.stringify({ ids: [11, 12, 13], at: "2026-11-29T23:10:00.000Z" }));
  await writeFile(join(dir, "guides.json"), "{}");
  const football = { load: async () => ({ ids: new Set([11, 12, 13]), at: "2026-11-29T23:10:00.000Z" }), add: async () => assert.fail("never added") };
  const dealGuides = { note: async () => assert.fail("never noted"), read: async () => ({ ssd: [{ pence: 7000, from: "2026-10-02" }, { pence: 6500, from: "2026-11-20" }], ram: [{ pence: 4000, from: "2026-11-01" }] }) };
  const stores = personalStores({ football, dealGuides, files: { football: join(dir, "watched.json"), dealGuides: join(dir, "guides.json") } });
  assert.deepEqual(stores.map((store) => [store.id, store.place, store.forget === undefined, store.noForget]), [["football", "disk", true, footballNoForget], ["deal-guides", "disk", true, guidesNoForget]]);
  const now = new Date("2026-11-30T12:00:00.000Z");
  assert.deepEqual(await stores[0].count(now), { items: 3, unit: "matches", bytes: 50, oldest: "2026-11-29T23:10:00.000Z" });
  assert.deepEqual(await stores[1].count(now), { items: 3, unit: "prices", bytes: 2, oldest: "2026-10-02T00:00:00.000Z" });
  const rows = await (() => {
    const list = createPrivacyStores({ forgetOn: true });
    for (const store of stores) list.add(store);
    return list.list(now);
  })();
  assert.deepEqual(rows.map((row) => [row.id, row.read, row.forget, row.why]), [["football", "ok", "no", footballNoForget], ["deal-guides", "ok", "no", guidesNoForget]]);
});

test("the lab notebook's size counts its photos as well as its entries", async () => {
  const { createNotebook } = await import("../notebook/book.js");
  const { madeJpeg } = await import("../notebook/stand-in.js");
  const folder = join(await mkdtemp(join(tmpdir(), "privacy-notebook-")), "notebook");
  const notebook = createNotebook({ folder });
  const [store] = personalStores({ notebook, files: { notebook: folder } });
  const entry = await notebook.add({ kind: "board", title: "Blink board", notes: "" }, at);
  const words = async () => (await stat(join(folder, "entries.json"))).size;
  assert.deepEqual(await store.count(at), { items: 1, unit: "entries", bytes: await words(), oldest: at.toISOString() }, "no photos folder yet");
  const { photo } = await notebook.addPhoto(entry.id, madeJpeg());
  const picture = (await stat(join(folder, "photos", `${photo}.jpg`))).size;
  assert.ok(picture > 0);
  assert.equal((await store.count(at)).bytes, (await words()) + picture);
});

test("what was played at parties is listed with PARTY on, counted from its own file, and forgetting empties the plays but keeps the games list", async () => {
  const { createParty } = await import("../party/party.js");
  const dir = await mkdtemp(join(tmpdir(), "p146-privacy-"));
  const file = join(dir, "party.json");
  const party = createParty({ file });
  await party.addGame({ name: "Chess", players: 2, rules: null }, new Date("2026-11-28T19:00:00.000Z"));
  await party.start(2, new Date("2026-11-28T19:00:00.000Z"));
  await party.play({ name: "Chess" }, "phone", new Date("2026-11-28T19:05:00.000Z"));
  await party.play({ name: "Jenga" }, "phone", new Date("2026-11-28T19:45:00.000Z"));
  const stores = personalStores({ party, files: { party: file } });
  assert.deepEqual(stores.map((store) => [store.id, store.place, store.forget === undefined]), [["party", "disk", false]]);
  assert.match(stores[0].holds, /Never who played/);
  const now = new Date("2026-11-30T12:00:00.000Z");
  const counted = await stores[0].count(now);
  assert.deepEqual([counted.items, counted.unit, counted.oldest], [2, "games", "2026-11-28T19:05:00.000Z"]);
  assert.equal(await stores[0].forget?.(now), "forgot");
  const saved = JSON.parse(await readFile(file, "utf8"));
  assert.deepEqual([saved.games.length, saved.played], [1, []]);
  assert.equal((await party.view(now)).playing, null);
});

test("a Jarvis that keeps the can't-do list reports it too, and it's listed and forgotten like his logs; one that doesn't leaves no row", async () => {
  const { app } = await appWith(forgetting);
  const report = (body: unknown) => app.inject({ method: "POST", url: "/privacy/jarvis", headers: hub, payload: body as Record<string, unknown> });
  const rowOf = async () => (await app.inject({ url: "/privacy", headers: hub })).json().stores.find((row: { id: string }) => row.id === "jarvis-cant-do");
  assert.deepEqual((await report({ answers: null, lookUps: null, forgot: [] })).json(), { forget: [] });
  assert.equal(await rowOf(), undefined, "not shown for a Jarvis without it");
  const sizes = { answers: null, lookUps: null, cantDo: { lines: 3, bytes: 300, oldest: "2026-12-02T07:00:00.000Z" }, forgot: [] };
  assert.deepEqual((await report(sizes)).json(), { forget: [] });
  const row = await rowOf();
  assert.deepEqual([row.title, row.items, row.place, row.forget], ["Jarvis's can't-do list", 3, "jarvis", "yes"]);
  assert.match(row.holds, /in your own words/);
  const asked = await app.inject({ method: "POST", url: "/privacy/jarvis-cant-do/forget", cookies: phone, payload: { yes: "jarvis-cant-do" } });
  assert.equal(asked.json().done, "asked");
  assert.deepEqual((await report(sizes)).json(), { forget: ["cant-do"] });
  assert.deepEqual((await report({ ...sizes, cantDo: { lines: 0, bytes: 0, oldest: null }, forgot: ["cant-do"] })).json(), { forget: [] });
  for (const bad of [{ ...sizes, cantDo: { lines: -1, bytes: 0, oldest: null } }, { ...sizes, cantDo: "lots" }, { ...sizes, forgot: ["cant-do", "cant-do"] }]) assert.equal((await report(bad)).statusCode, 400, JSON.stringify(bad));
});

test("only Jarvis's token, or the hub's he uses without his own, reports his logs: the phone's login and the wall's token can't say he forgot, so a forget asked for on the phone still reaches him", async () => {
  const jarvisToken = "test-jarvis-token-0123456789abcdef01";
  const { app } = await appWith({ ...forgetting, JARVIS_API_TOKEN: jarvisToken });
  const jarvis = { authorization: `Bearer ${jarvisToken}` };
  const sizes = { answers: { lines: 12, bytes: 3400, oldest: "2026-11-01T09:00:00.000Z" }, lookUps: null, forgot: [] };
  const done = { answers: { lines: 0, bytes: 0, oldest: null }, lookUps: null, forgot: ["answers"] };
  const report = (auth: Record<string, unknown>, payload: Record<string, unknown>) => app.inject({ method: "POST", url: "/privacy/jarvis", payload, ...auth });
  assert.deepEqual((await report({ headers: jarvis }, sizes)).json(), { forget: [] });
  assert.equal((await app.inject({ method: "POST", url: "/privacy/jarvis-answers/forget", cookies: phone, payload: { yes: "jarvis-answers" } })).json().done, "asked");
  const login = await report({ cookies: phone }, done);
  assert.deepEqual([login.statusCode, login.json()], [403, reportByJarvis]);
  assert.equal((await report({ cookies: wall }, done)).statusCode, 401);
  assert.equal((await report({ headers: { authorization: `Bearer ${fewest.WALL_TOKEN}` } }, done)).statusCode, 401);
  const row = (await app.inject({ url: "/privacy", cookies: phone })).json().stores.find((one: { id: string }) => one.id === "jarvis-answers");
  assert.deepEqual([row.items, row.forget], [12, "waiting"]);
  assert.deepEqual((await report({ headers: jarvis }, sizes)).json(), { forget: ["answers"] }, "he is still told to forget it");
  assert.deepEqual((await report({ headers: hub }, done)).json(), { forget: [] });
  const after = (await app.inject({ url: "/privacy", cookies: phone })).json().stores.find((one: { id: string }) => one.id === "jarvis-answers");
  assert.deepEqual([after.items, after.forget], [0, "yes"]);
});
