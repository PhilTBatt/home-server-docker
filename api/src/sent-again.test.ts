import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp } from "./app.js";
import { readConfig } from "./config.js";
import { testPhone, testSessions } from "./modules/auth/test-phone.js";
import { createStock } from "./modules/filament/stock.js";
import { binaryStl } from "./modules/modellibrary/fixtures.js";
import { createModelLibrary } from "./modules/modellibrary/library.js";
import { createModes } from "./modules/modes/modes.js";
import { createNotebook } from "./modules/notebook/book.js";
import { createDrawer, mostParts, PartsFull } from "./modules/parts/drawer.js";
import { slicedOf } from "./modules/printer/test-files.js";
import { liveRig, printerRig, rigEnv } from "./modules/printer/test-rig.js";
import { saveIdOf, saveKeyBad, saveKeyHeader, sentAgainMs } from "./sent-again.js";

const fewest = { LOGIN_SESSIONS: "on", API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123", ...rigEnv };
const own = { origin: "https://hub.home", "sec-fetch-site": "same-origin" };
const key = (n: number) => n.toString(16).padStart(32, "0");
const white = { type: "PLA", colour: { name: "White", hex: "#FFFFFF" }, brand: null, pricePence: 1800, bought: null, shop: null, gramsNew: 1000, gramsLeft: 1000 };
const at = new Date("2026-12-25T12:00:00.000Z");

async function hubIn(dir: string) {
  const config = readConfig(fewest);
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(at);
  const rig = await liveRig("cloud", { dir: join(dir, "printer") });
  const lines: string[] = [];
  const app = await buildApp({ logger: { level: "info", stream: { write: (line: string) => void lines.push(line) } } as never, loginSessions: testSessions(), config, modes, printer: rig.parts, filamentDir: dir, filamentDealsDir: dir, notebook: createNotebook({ folder: join(dir, "notebook") }), parts: createDrawer({ file: join(dir, "parts.json") }), modelLibrary: createModelLibrary({ dir }) });
  const save = (url: string, payload: object, saveKey?: string, who: { cookies?: Record<string, string>; headers?: Record<string, string> } = { cookies: testPhone, headers: own }) => app.inject({ method: "POST", url, payload, cookies: who.cookies, headers: { ...who.headers, ...(saveKey === undefined ? {} : { [saveKeyHeader]: saveKey }) } });
  const read = async (url: string) => (await app.inject({ url, cookies: testPhone })).json();
  return { app, rig, save, read, lines };
}

test("a log entry, a part or a spool saved again with its first save's key is the one already kept, even after a restart, and one with a key of its own is another", async () => {
  const dir = await mkdtemp(join(tmpdir(), "sent-again-"));
  const saves = [
    { url: "/notebook", body: { kind: "board", title: "Blink board", notes: "Dim" }, put: { notes: "Dim, 220 ohms" }, all: async (read: (url: string) => Promise<any>) => (await read("/notebook")).entries, one: (reply: any) => reply.entry },
    { url: "/parts", body: { name: "LED red", code: "5012345678900", count: 3 }, put: { count: 20 }, all: async (read: (url: string) => Promise<any>) => (await read("/parts")).parts, one: (reply: any) => reply.part },
    { url: "/filament/spools", body: white, put: { brand: "Bambu Basic" }, all: async (read: (url: string) => Promise<any>) => (await read("/filament")).spools, one: (reply: any) => reply.spool },
  ];
  const first = await hubIn(dir);
  const ids: string[] = [];
  for (const { url, body, all, one } of saves) {
    const lost = await first.save(url, body, key(1));
    const again = await first.save(url, body, key(1));
    assert.deepEqual([lost.statusCode, again.statusCode, one(again.json()).id], [201, 201, one(lost.json()).id], `${url} ${again.body}`);
    assert.equal((await all(first.read)).length, 1, url);
    ids.push(one(lost.json()).id);
  }
  assert.ok(!first.lines.join("").includes(key(1)), "the key is never logged");
  await first.app.close();
  const second = await hubIn(dir);
  for (const [index, { url, body, put, all, one }] of saves.entries()) {
    const changed = await second.save(url, { ...body, ...put }, key(1));
    assert.deepEqual([changed.statusCode, one(changed.json()).id], [201, ids[index]], url);
    const [kept, ...others] = await all(second.read);
    assert.deepEqual([others.length, Object.fromEntries(Object.keys(put).map((name) => [name, kept[name]]))], [0, put], `${url}: put right before it's saved again, it's what was typed last`);
    const other = await second.save(url, url === "/parts" ? { ...body, code: null } : body, key(2));
    assert.equal(other.statusCode, 201, other.body);
    assert.equal((await all(second.read)).length, 2, `${url}: two the same, saved one after the other, are two`);
    await second.save(url, url === "/parts" ? { ...body, code: null } : body);
    await second.save(url, url === "/parts" ? { ...body, code: null } : body);
    assert.equal((await all(second.read)).length, 4, `${url}: an older page sends no key, and each save is a new one as before`);
    for (const bad of ["", "abc", key(3).slice(1), key(10).toUpperCase(), `${key(3)}0`]) assert.deepEqual([(await second.save(url, body, bad)).statusCode, (await second.save(url, body, bad)).json()], [400, saveKeyBad], `${url} ${bad}`);
  }
  await second.app.close();
});

test("only the phone's own login has its key taken, so no other token can use one to write over what's kept", async () => {
  const dir = await mkdtemp(join(tmpdir(), "sent-again-"));
  const { app, save, read } = await hubIn(dir);
  const hub = { headers: { authorization: `Bearer ${fewest.API_TOKEN}` } };
  await save("/notebook", { kind: "board", title: "Blink board", notes: "" }, key(1));
  await save("/parts", { name: "LED red" }, key(1));
  assert.equal((await save("/notebook", { kind: "board", title: "Something else", notes: "" }, key(1), hub)).statusCode, 201);
  assert.equal((await save("/parts", { name: "Something else" }, key(1), hub)).statusCode, 201);
  assert.deepEqual((await read("/notebook")).entries.map((one: { title: string }) => one.title).sort(), ["Blink board", "Something else"]);
  assert.deepEqual((await read("/parts")).parts.map((one: { name: string }) => one.name).sort(), ["LED red", "Something else"]);
  assert.equal(saveIdOf({ caller: "hub", headers: { [saveKeyHeader]: key(1) } }, 8), undefined);
  assert.match(saveIdOf({ caller: "login", headers: { [saveKeyHeader]: key(1) } }, 8) ?? "", /^[0-9a-f]{8}$/);
  await app.close();
});

test("the last thing that fits, saved again, isn't told there's no room, and one that was removed is kept again", async () => {
  const dir = await mkdtemp(join(tmpdir(), "sent-again-"));
  const book = createNotebook({ folder: join(dir, "notebook") });
  const draft = { kind: "board" as const, title: "Last one", notes: "" };
  const { id } = await book.add(draft, at, "00000000000a");
  assert.equal(id, "00000000000a");
  await book.sent(id, at);
  const again = await book.add({ ...draft, title: "Last one, put right" }, new Date(at.getTime() + 60_000), id);
  assert.deepEqual([again.title, again.at, again.sentAt], ["Last one, put right", at.toISOString(), at.toISOString()], "when it was logged and sent stays");
  assert.equal(await book.remove(id), true);
  assert.equal((await book.add(draft, at, id)).id, id);
  const drawer = createDrawer({ file: join(dir, "parts.json") });
  await drawer.add({ name: "LED", code: "ABC" }, at, "0000000a");
  await drawer.count("0000000a", 2, at);
  for (let index = 1; index < mostParts; index++) await drawer.add({ name: "LED" }, at);
  await assert.rejects(drawer.add({ name: "One more" }, at, "0000000b"), PartsFull);
  assert.deepEqual([(await drawer.add({ name: "LED", code: "abc", count: 5 }, new Date(at.getTime() + 1000), "0000000a")).added, (await drawer.view()).kinds], [at.toISOString(), mostParts]);
  const stock = createStock({ file: join(dir, "filament.json"), now: () => at.getTime() });
  await stock.load();
  await stock.add(white, "0000000a");
  await stock.putOn("0000000a", "external");
  const spool = await stock.add(white, "0000000a");
  assert.deepEqual(spool.ok && [spool.value.on, spool.value.boxed, spool.value.uses], ["external", false, []], "where it is and its history stay");
  await stock.started("0123456789ab", "external");
  await stock.ended({ id: "0123456789ab", result: "finished", grams: 300, percent: 100, filaments: [] }, "external");
  const printed = await stock.add({ ...white, brand: "Bambu Basic" }, "0000000a");
  assert.deepEqual(printed.ok && [printed.value.brand, printed.value.gramsLeft, printed.value.uses.length], ["Bambu Basic", 700, 1], "what a print has used since stays used");
});

test("the same model file sent again within a day is the one already kept, on the hub and in the printer's list, and any other file is its own", async () => {
  const dir = await mkdtemp(join(tmpdir(), "sent-again-"));
  const rig = printerRig("developer", { dir: join(dir, "printer") });
  let now = at.getTime();
  const library = createModelLibrary({ dir, now: () => new Date(now) });
  const config = readConfig(fewest);
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(at);
  const app = await buildApp({ logger: false, loginSessions: testSessions(), config, modes, printer: rig.parts, filamentDir: dir, filamentDealsDir: dir, modelLibrary: library });
  const upload = async (bytes: Buffer, name: string, more: Record<string, string> = {}) => (await app.inject({ method: "POST", url: "/model-library/upload", cookies: testPhone, headers: { "content-type": "application/octet-stream", "file-name": encodeURIComponent(name), ...more }, payload: bytes })).json();
  const hook = await upload(binaryStl(), "hook.stl");
  const again = await upload(binaryStl(), "hook.stl", { "shared-from": "share" });
  assert.equal(again.model.id, hook.model.id, "sent from the page, then shared: one model");
  assert.notEqual((await upload(binaryStl(), "hook v2.stl")).model.id, hook.model.id, "another name");
  const bytes = slicedOf([{ plate: 1 }]);
  const sliced = await upload(bytes, "Clip.gcode.3mf");
  const slicedAgain = await upload(bytes, "Clip.gcode.3mf");
  assert.deepEqual([slicedAgain.model.id, slicedAgain.printer], [sliced.model.id, { ready: true }]);
  assert.notEqual((await upload(slicedOf([{ plate: 1 }, { plate: 2 }]), "Clip.gcode.3mf")).model.id, sliced.model.id, "sliced again: another file");
  assert.equal((await library.list()).length, 4);
  assert.equal((await readdir(join(dir, "models", "files"))).length, 4, "no copy is left behind");
  assert.deepEqual((await rig.parts.files.list()).map((file) => file.plates.length).sort(), [1, 2]);
  await library.files.remove(sliced.model.files[0].name);
  const back = await upload(bytes, "Clip.gcode.3mf");
  assert.notEqual(back.model.id, sliced.model.id, "the first one's file has gone, so this one is kept");
  assert.notEqual(await library.path(back.model.id), null);
  now += sentAgainMs;
  assert.notEqual((await upload(binaryStl(), "hook.stl")).model.id, hook.model.id, "a day later it's taken as meant");
  await app.close();
});

test("a sliced file sent from the Printer card twice is one file, and never becomes his own upload because a share had the same bytes", async () => {
  const dir = await mkdtemp(join(tmpdir(), "sent-again-"));
  const rig = printerRig("developer", { dir });
  const handed = await rig.parts.receiveSliced(slicedOf(), "Hallway hook");
  const handedAgain = await rig.parts.receiveSliced(slicedOf(), "Hallway hook");
  assert.deepEqual(handed.ok && handedAgain.ok && [handedAgain.file.id === handed.file.id, handedAgain.file.own], [true, undefined]);
  const put = async () => rig.parts.files.taken(await rig.parts.files.store.put(rig.parts.files.newName(), slicedOf(), rig.parts.files.keep()), "Hallway hook", true);
  const mine = await put();
  const mineAgain = await put();
  assert.deepEqual(mine.ok && mineAgain.ok && [mineAgain.file.id === mine.file.id, mineAgain.file.own, handed.ok && mine.file.id === handed.file.id], [true, true, false]);
  assert.equal((await rig.parts.files.list()).length, 2);
  assert.equal(JSON.parse(await readFile(rig.parts.filesManifest, "utf8")).files.length, 2);
});
