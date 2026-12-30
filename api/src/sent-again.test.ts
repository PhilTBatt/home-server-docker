import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp } from "./app.js";
import { readConfig } from "./config.js";
import { testPhone, testSessions } from "./modules/auth/test-phone.js";
import { addReminder } from "./modules/email/setup.js";
import { createStock } from "./modules/filament/stock.js";
import { binaryStl } from "./modules/modellibrary/fixtures.js";
import { createModelLibrary } from "./modules/modellibrary/library.js";
import { createModes } from "./modules/modes/modes.js";
import { createNotebook, mostPhotosEach } from "./modules/notebook/book.js";
import { madeJpeg } from "./modules/notebook/stand-in.js";
import { createDrawer, mostParts, PartsFull, readPartsFile } from "./modules/parts/drawer.js";
import { mostTaps, readTaps, tapsFileName } from "./modules/parts/taps.js";
import { slicedOf } from "./modules/printer/test-files.js";
import { liveRig, printerRig, rigEnv } from "./modules/printer/test-rig.js";
import { createReminders, createReminderStore, mostReminders, readKept, RemindersNotSaved, type Asked, type ReminderStore } from "./modules/reminders/reminders.js";
import { createShared, readSharedFile } from "./modules/shared/shared.js";
import { createWorkshopLog, logFileName, mostEntryPhotos, readLog } from "./modules/workshoplog/log.js";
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
  await drawer.add({ name: "LED" }, at);
  const { parts } = JSON.parse(await readFile(join(dir, "parts.json"), "utf8")) as { parts: { id: string }[] };
  const [other] = parts.filter((part) => part.id !== "0000000a");
  await writeFile(join(dir, "parts.json"), JSON.stringify({ parts: [...parts, ...Array.from({ length: mostParts - 3 }, (_, index) => ({ ...other, id: `1${String(index).padStart(7, "0")}` }))] }));
  const full = createDrawer({ file: join(dir, "parts.json") });
  await full.add({ name: "LED" }, at);
  await assert.rejects(full.add({ name: "One more" }, at, "0000000b"), PartsFull);
  assert.deepEqual([(await full.add({ name: "LED", code: "abc", count: 5 }, new Date(at.getTime() + 1000), "0000000a")).added, (await full.view()).kinds], [at.toISOString(), mostParts]);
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

const everything = { ...fewest, REMINDERS: "on", NTFY_TOPIC: "test-topic", SHARED: "on" };
const phone = { cookies: testPhone, headers: own };
const tokenOf = (token: string) => ({ cookies: {}, headers: { authorization: `Bearer ${token}` } });
const build = (id: string) => ({ id, kind: "build", at: at.toISOString(), title: "Blink board", own: true, print: null, guide: null, model: null, tag: null, notes: "", worked: null, wrong: [], photos: [] });
const logged = "0123456789ab";

async function wholeHubIn(dir: string) {
  const config = readConfig(everything);
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(at);
  const reminders = createReminders({ store: createReminderStore(join(dir, "reminders.json")), send: async () => {}, modes });
  await reminders.load(at);
  const lines: string[] = [];
  const app = await buildApp({ logger: { level: "info", stream: { write: (line: string) => void lines.push(line) } } as never, loginSessions: testSessions(), config, modes, reminders, shared: createShared({ file: join(dir, "shared.json") }), sharedFile: join(dir, "shared.json"), workshopLogDir: dir, notebook: createNotebook({ folder: join(dir, "notebook") }), parts: createDrawer({ file: join(dir, "parts.json") }), modelLibrary: createModelLibrary({ dir }), filamentDir: dir, filamentDealsDir: null, modelsDir: dir });
  const save = (url: string, payload: object | Buffer, saveKey?: string, who: { cookies: Record<string, string>; headers: Record<string, string> } = phone) => app.inject({ method: "POST", url, payload, cookies: who.cookies, headers: { ...who.headers, ...(Buffer.isBuffer(payload) ? { "content-type": "image/jpeg" } : {}), ...(saveKey === undefined ? {} : { [saveKeyHeader]: saveKey }) } });
  const read = async (url: string) => (await app.inject({ url, cookies: testPhone })).json();
  return { app, save, read, lines };
}

test("a photo sent again with its first send's key is the one already there, in the log and in the notebook, even after a restart and with no room for more, and the same photo with a key of its own is another", async () => {
  const dir = await mkdtemp(join(tmpdir(), "sent-again-"));
  await writeFile(join(dir, logFileName), `${JSON.stringify({ v: 1, entries: [build(logged), build("0123456789ac")] })}\n`);
  const first = await wholeHubIn(dir);
  const { entry } = (await first.save("/notebook", { kind: "board", title: "Blink board", notes: "" })).json();
  const books = [
    { url: `/workshop-log/${logged}/photos`, most: mostEntryPhotos, folder: join(dir, "workshop-log-photos"), all: async (read: (url: string) => Promise<any>) => (await read("/workshop-log")).entries.find((one: { id: string }) => one.id === logged).photos },
    { url: `/notebook/${entry.id}/photos`, most: mostPhotosEach, folder: join(dir, "notebook", "photos"), all: async (read: (url: string) => Promise<any>) => (await read("/notebook")).entries[0].photos },
  ];
  const kept: unknown[] = [];
  for (const { url, all } of books) {
    const lost = await first.save(url, madeJpeg(), key(1));
    const again = await first.save(url, madeJpeg(), key(1));
    assert.deepEqual([lost.statusCode, again.statusCode, again.json()], [201, 201, lost.json()], `${url} ${again.body}`);
    assert.deepEqual(await all(first.read), [lost.json().photo], url);
    kept.push(lost.json().photo);
  }
  assert.ok(!first.lines.join("").includes(key(1)), "the key is never logged");
  await first.app.close();
  const second = await wholeHubIn(dir);
  for (const [index, { url, most, folder, all }] of books.entries()) {
    const again = await second.save(url, madeJpeg(), key(1));
    assert.deepEqual([again.statusCode, again.json().photo, await all(second.read)], [201, kept[index], [kept[index]]], `${url}: after a restart`);
    const other = await second.save(url, madeJpeg(), key(2));
    assert.notEqual(other.json().photo, kept[index], "the same photo added on purpose is another");
    await second.save(url, madeJpeg());
    await second.save(url, madeJpeg());
    assert.equal((await all(second.read)).length, 4, "an older page sends no key, and each is a new one as before");
    for (let more = 4; more < most; more++) await second.save(url, madeJpeg());
    assert.equal((await second.save(url, madeJpeg(), key(3))).statusCode, 409);
    assert.deepEqual([(await second.save(url, madeJpeg(), key(2))).statusCode, (await all(second.read)).length, (await readdir(folder)).length], [201, most, most], "one that's in isn't told there's no room");
    assert.deepEqual([(await second.save(url, madeJpeg(), "abc")).statusCode, (await second.save(url, madeJpeg(), "abc")).json()], [400, saveKeyBad]);
  }
  const elsewhere = await second.save("/workshop-log/0123456789ac/photos", madeJpeg(), key(1));
  assert.equal(elsewhere.statusCode, 201, "the same key on another entry is that entry's own photo");
  const next = (await second.save("/notebook", { kind: "board", title: "Another", notes: "" })).json().entry;
  const beside = await second.save(`/notebook/${next.id}/photos`, madeJpeg(), key(1));
  assert.ok(beside.statusCode === 201 && beside.json().photo !== kept[1]);
  assert.notEqual(readLog(await readFile(join(dir, logFileName), "utf8")), null, "the file is in the shape it always was");
  await second.app.close();
  const book = createNotebook({ folder: join(dir, "notebook") });
  await book.removePhoto(next.id, beside.json().photo);
  await writeFile(join(dir, "notebook", "photos", "00000000000000aa.jpg"), "half a photo");
  assert.equal((await book.addPhoto(next.id, madeJpeg(), "00000000000000aa")).photo, "00000000000000aa", "a file left by a save that never finished doesn't stop it");
  const log = createWorkshopLog({ dir });
  await log.load();
  await log.removePhoto(logged, String(kept[0]));
  const back = await log.addPhoto(logged, madeJpeg(), String(kept[0]).slice(13));
  assert.deepEqual(back.ok && [back.value.photo, back.value.entry.photos.length], [kept[0], mostEntryPhotos], "one that was removed is kept again");
});

test("a tap on + or - sent again changes the count once, even after a restart and with taps from another screen in between, and two quick taps are two", async () => {
  const dir = await mkdtemp(join(tmpdir(), "sent-again-"));
  const first = await wholeHubIn(dir);
  const { id } = (await first.save("/parts", { name: "LED red", count: 5 })).json().part;
  const url = `/parts/${id}/count`;
  const count = async (reply: ReturnType<typeof first.save>) => {
    const { statusCode, json } = await reply;
    const answer = json();
    return [statusCode, answer.part?.count, answer.view?.parts[0].count];
  };
  assert.deepEqual(await count(first.save(url, { by: 1 }, key(1))), [200, 6, 6]);
  assert.deepEqual(await count(first.save(url, { by: 1 }, key(1))), [200, 6, 6], "sent again");
  await Promise.all([first.save(url, { by: 1 }, key(2)), first.save(url, { by: 1 }, key(3))]);
  assert.deepEqual(await count(first.save(url, { by: -1 }, key(4))), [200, 7, 7], "two quick taps are two, and a - is one of its own");
  await first.save(url, { by: 10 });
  await first.save(url, { by: 10 });
  assert.deepEqual(await count(first.save(url, { by: 1 }, key(2))), [200, 27, 27], "two with no key are two, and a tap sent again after them still counts once");
  assert.ok(!first.lines.join("").includes(key(1)), "the key is never logged");
  await first.app.close();
  const second = await wholeHubIn(dir);
  assert.deepEqual(await count(second.save(url, { by: -1 }, key(4))), [200, 27, 27], "sent again after a restart");
  assert.deepEqual(await count(second.save(url, { by: -1 }, key(5))), [200, 26, 26]);
  assert.deepEqual([await count(second.save(url, { by: 1 }, "abc")), (await second.save(url, { by: 1 }, "abc")).json()], [[400, undefined, undefined], saveKeyBad]);
  const other = (await second.save("/parts", { name: "LED blue", count: 1 })).json().part.id;
  assert.equal((await second.save(`/parts/${other}/count`, { by: 1 }, key(1))).json().part.count, 2, "a tap is only ever remembered for its own part");
  await second.app.close();
  assert.deepEqual(readPartsFile(await readFile(join(dir, "parts.json"), "utf8"))?.map((part) => [part.name, part.count]), [["LED red", 26], ["LED blue", 2]], "the drawer's own file is in the shape it always was");
});

test("a tap the hub noted but stopped before it counted is counted when it's sent again, one it couldn't save isn't lost, and the list of taps stays short", async () => {
  const dir = await mkdtemp(join(tmpdir(), "sent-again-"));
  const file = join(dir, "parts.json");
  const taps = join(dir, tapsFileName);
  let full = "";
  const save = async (path: string, text: string) => {
    if (path === full) throw new Error("no room");
    await writeFile(path, text);
  };
  const drawer = createDrawer({ file, save });
  const { id } = await drawer.add({ name: "LED", count: 5 }, at);
  full = file;
  await assert.rejects(drawer.count(id, 1, at, "000000000000000a"));
  assert.equal(readTaps(await readFile(taps, "utf8"))?.length, 1, "noted, and then the count couldn't be saved");
  full = "";
  assert.equal((await createDrawer({ file, save }).count(id, 1, at, "000000000000000a"))?.count, 6, "as after a power cut between the two");
  assert.equal((await createDrawer({ file, save }).count(id, 1, at, "000000000000000a"))?.count, 6);
  full = taps;
  const again = createDrawer({ file, save });
  await assert.rejects(again.count(id, 1, at, "000000000000000b"));
  assert.equal((await again.view()).parts[0].count, 6, "a tap that can't be noted isn't counted, so it's never told as done");
  full = "";
  for (let index = 0; index < mostTaps + 5; index++) await again.count(id, 1, at, index.toString(16).padStart(16, "f"));
  assert.equal(readTaps(await readFile(taps, "utf8"))?.length, mostTaps);
  await again.count(id, 1, new Date(at.getTime() + 2 * sentAgainMs), "000000000000000c");
  assert.deepEqual(readTaps(await readFile(taps, "utf8"))?.map((one) => one.tap), ["000000000000000c"], "and none is kept over a day");
  await writeFile(taps, "{ broken");
  const notes: unknown[] = [];
  const third = createDrawer({ file, save, note: (facts) => void notes.push(facts) });
  assert.equal((await third.count(id, 1, at, "000000000000000d"))?.count, mostTaps + 13);
  assert.deepEqual([notes, await readFile(`${taps}.bad`, "utf8")], [[{ event: "bad taps file" }], "{ broken"], "a damaged list is moved aside and the drawer still works");
  for (const bad of ["", "[]", JSON.stringify({ taps: [{ tap: "x", id, at: at.toISOString() }] }), JSON.stringify({ taps: [], more: 1 }), JSON.stringify({ taps: [{ tap: "000000000000000a", id, at: "today" }] })]) assert.equal(readTaps(bad), null, bad);
});

test("words shared again with their first share's key are kept once, even after a restart, and the same words shared on purpose are kept again", async () => {
  const dir = await mkdtemp(join(tmpdir(), "sent-again-"));
  const words = { title: "Shopping", text: "Red LEDs and a switch", print: false };
  const first = await wholeHubIn(dir);
  const lost = await first.save("/shared", words, key(1));
  await first.save("/shared", { text: "Something since" });
  const again = await first.save("/shared", words, key(1));
  assert.deepEqual([lost.statusCode, again.statusCode, again.json().item], [201, 201, lost.json().item]);
  assert.deepEqual((await first.read("/shared")).items.map((one: { text: string }) => one.text), ["Something since", words.text]);
  assert.ok(!first.lines.join("").includes(key(1)), "the key is never logged");
  await first.app.close();
  const second = await wholeHubIn(dir);
  const ticked = await second.save("/shared", { ...words, print: true }, key(1));
  assert.deepEqual(ticked.json().item, { ...lost.json().item, print: true }, "ticked to print before it's sent again: it's what was ticked last");
  assert.equal((await second.read("/shared")).items.length, 2);
  await second.save("/shared", words, key(2));
  await second.save("/shared", words);
  await second.save("/shared", words);
  assert.equal((await second.read("/shared")).items.length, 5, "shared on purpose, or from an older page with no key, each is its own");
  const link = { text: "Look https://example.com/model/1" };
  const one = await second.save("/shared", link, key(3));
  const two = await second.save("/shared", link, key(4));
  assert.deepEqual([two.json().item.id, two.json().again, (await second.read("/shared")).items.length], [one.json().item.id, true, 6], "a link is still known by itself, whatever its key");
  assert.deepEqual([(await second.save("/shared", words, "abc")).statusCode, (await second.save("/shared", words, "abc")).json()], [400, saveKeyBad]);
  assert.notEqual(readSharedFile(await readFile(join(dir, "shared.json"), "utf8")), null, "the file is in the shape it always was");
  await second.app.close();
});

test("a reminder sent again with its first send's key is set once, even after a restart, and Jarvis, the hub's token and an older page set two with the same words as before, whatever key they send", async () => {
  const dir = await mkdtemp(join(tmpdir(), "sent-again-"));
  const bins = { text: "Take the bins out", at: new Date(Date.now() + 60 * 60_000).toISOString() };
  const first = await wholeHubIn(dir);
  const lost = await first.save("/reminders", bins, key(1));
  const [again, atOnce] = await Promise.all([first.save("/reminders", bins, key(1)), first.save("/reminders", bins, key(1))]);
  assert.deepEqual([lost.statusCode, again.statusCode, again.json(), atOnce.json()], [200, 200, lost.json(), lost.json()]);
  assert.equal((await first.read("/reminders")).reminders.length, 1);
  assert.ok(!first.lines.join("").includes(key(1)), "the key is never logged");
  await first.app.close();
  const second = await wholeHubIn(dir);
  assert.deepEqual((await second.save("/reminders", bins, key(1))).json(), lost.json());
  assert.equal((await second.read("/reminders")).reminders.length, 1);
  assert.notEqual((await second.save("/reminders", bins, key(2))).json().id, lost.json().id, "the same words on purpose");
  assert.notEqual((await second.save("/reminders", { ...bins, text: "Post the parcel" }, key(1))).json().id, lost.json().id, "other words are never answered with the first one");
  await second.save("/reminders", bins);
  await second.save("/reminders", bins);
  let set = 5;
  assert.equal((await second.read("/reminders")).reminders.length, set);
  for (const token of [everything.JARVIS_API_TOKEN, everything.API_TOKEN]) {
    for (const given of [undefined, key(1), key(1), "abc"]) assert.equal((await second.save("/reminders", bins, given, tokenOf(token))).statusCode, 200);
    set += 4;
    assert.equal((await second.read("/reminders")).reminders.length, set);
  }
  assert.deepEqual([(await second.save("/reminders", bins, "abc")).statusCode, (await second.save("/reminders", bins, "abc")).json()], [400, saveKeyBad]);
  while (set++ < mostReminders) await second.save("/reminders", bins);
  assert.deepEqual([(await second.save("/reminders", bins, key(3))).statusCode, (await second.save("/reminders", bins, key(1))).json()], [409, lost.json()], "one that's set isn't told there's no room");
  await second.app.close();
  assert.equal(readKept(await readFile(join(dir, "reminders.json"), "utf8"))?.reminders.length, mostReminders, "the file is in the shape it always was");
});

test("a reminder sent again while the first can't be saved is never told as set, and one about an email is set once for its time", async () => {
  const kept: { fails: number; saved: number; free: (() => void)[] } = { fails: 1, saved: 0, free: [] };
  const store: ReminderStore = {
    load: async () => "missing",
    save: async () => {
      if (kept.fails-- > 0) {
        await new Promise<void>((done) => void kept.free.push(done));
        throw new Error("no room");
      }
      kept.saved += 1;
    },
  };
  const reminders = createReminders({ store, send: async () => {} });
  await reminders.load(at);
  const asked: Asked = { text: "Take the bins out", at: new Date(at.getTime() + 60_000), repeat: null, urgent: false, kind: "reminder", mode: null };
  const lost = reminders.add(asked, at, "0000000a");
  const again = reminders.add(asked, at, "0000000a");
  await new Promise((done) => setImmediate(done));
  kept.free[0]();
  await assert.rejects(lost, RemindersNotSaved);
  const answer = await again;
  assert.deepEqual(["added" in answer && answer.added.id, kept.saved, reminders.list().length], ["0000000a", 1, 1], "the second is saved for itself");
  const remind = addReminder(reminders, () => at.getTime());
  const soon = new Date(at.getTime() + 120_000);
  const one = await remind("An email to deal with", soon, "a-one");
  assert.deepEqual(await remind("An email to deal with", soon, "a-one"), one);
  assert.notDeepEqual(await remind("An email to deal with", soon, "a-two"), one, "another email at the same time");
  assert.notDeepEqual(await remind("An email to deal with", new Date(soon.getTime() + 60_000), "a-one"), one, "the same email at another time");
  assert.equal(reminders.list().length, 4);
});
