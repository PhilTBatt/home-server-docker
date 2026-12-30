import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { testPhone, testSessions } from "../auth/test-phone.js";
import { readConfig } from "../../config.js";
import { quietLogger, type QuietLogger } from "../../request-logs.js";
import { guideById } from "../guides/guides.js";
import type { Lockdown } from "../lockdown/lockdown.js";
import { binaryStl } from "../modellibrary/fixtures.js";
import { createModes } from "../modes/modes.js";
import { createNotebook } from "../notebook/book.js";
import { noEntry, noPhoto } from "../notebook/routes.js";
import { fileNameHeader } from "../printer/control-routes.js";
import { cameraPicture } from "../printer/fixtures.js";
import { slicedOf } from "../printer/test-files.js";
import { liveRig, rigEnv, worked } from "../printer/test-rig.js";
import { logFileName } from "./log.js";
import { marksFileName } from "./marks.js";
import { logAllShape, logAlreadySent, logCallers, logEditShape, logFromPhone, logGuest, logHandShape, logLocked, logNoPhoto, logNoSuch, logNotAPhoto } from "./routes.js";
import { projectSettingsName } from "./sliced-file.js";

const fewest = { LOGIN_SESSIONS: "on", API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123", PRIVACY: "on", PRIVACY_FORGET: "on" };
const hub = { authorization: `Bearer ${fewest.API_TOKEN}` };
const jarvis = { authorization: `Bearer ${fewest.JARVIS_API_TOKEN}` };
const wall = { cookie: `wall_token=${fewest.WALL_TOKEN}` };
const phone = testPhone;
const own = { origin: "https://hub.home", "sec-fetch-site": "same-origin" };
const project = { layer_height: "0.2", nozzle_temperature: ["220"], curr_bed_type: "Textured PEI Plate", textured_plate_temp: ["65"], sparse_infill_density: "15%", wall_loops: "2", enable_support: "0", print_settings_id: "0.20mm Standard @BBL A1", filament_settings_id: ["Bambu PLA Basic @BBL A1"] };

const build = (id: string, title: string) => ({ id, kind: "build", at: "2026-12-20T10:00:00.000Z", title, own: true, print: null, guide: null, model: null, tag: null, notes: "", worked: null, wrong: [], photos: [] });

async function hubWith(more: { printer?: boolean; lockdown?: Lockdown; builds?: object[]; lines?: string[] } = {}) {
  const dir = await mkdtemp(join(tmpdir(), "workshop-log-app-"));
  if (more.builds !== undefined) await writeFile(join(dir, logFileName), `${JSON.stringify({ v: 1, entries: more.builds })}\n`);
  const rig = more.printer === true ? await liveRig("developer", { dir }) : null;
  const config = readConfig({ ...fewest, ...(rig === null ? {} : rigEnv), ...(more.lockdown === undefined ? {} : { LOCKDOWN: "on" }) });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date("2026-12-30T10:00:00.000Z"));
  const lines = more.lines;
  const app = await buildApp({ logger: lines === undefined ? false : ({ ...quietLogger, stream: { write: (line: string) => void lines.push(line) } } as QuietLogger), loginSessions: testSessions(), config, modes, workshopLogDir: dir, notebook: createNotebook({ folder: join(dir, "notebook") }), notebookInbox: dir, filamentDir: dir, filamentDealsDir: null, modelsDir: dir, printListFile: join(dir, "print-list.json"), benchBuildsFile: join(dir, "bench-builds.json"), ...(rig === null ? {} : { printer: rig.parts }), ...(more.lockdown === undefined ? {} : { lockdown: more.lockdown }) });
  const tap = (method: "POST" | "PUT" | "DELETE", url: string, payload?: object) => app.inject({ method, url, headers: own, cookies: phone, ...(payload === undefined ? {} : { payload }) });
  const photo = (id: string, bytes: Buffer, headers: Record<string, string> = own, cookies: Record<string, string> | undefined = phone) => app.inject({ method: "POST", url: `/workshop-log/${id}/photos`, headers: { ...headers, "content-type": "image/jpeg" }, ...(cookies === undefined ? {} : { cookies }), payload: bytes });
  const read = async (url = "/workshop-log") => (await app.inject({ url, cookies: phone })).json();
  return { app, rig, tap, photo, read, dir };
}

async function until<T>(read: () => Promise<T>, done: (value: T) => boolean): Promise<T> {
  let value = await read();
  for (let tries = 0; tries < 200 && !done(value); tries++) {
    await new Promise((resolve) => setTimeout(resolve, 10));
    value = await read();
  }
  return value;
}

test("the log needs no switch: empty at first, read by the phone, the hub and Jarvis, never the wall, and on the privacy page", async () => {
  const { app, read } = await hubWith();
  const empty = await read();
  assert.deepEqual([empty.count, empty.entries, empty.damaged, empty.best, empty.asked, empty.most], [0, [], false, { fewest: 3, filaments: [], kinds: [], builds: null, picks: [], unmarked: 0 }, null, { entries: 1000, photos: 6, notes: 600 }]);
  for (const headers of [hub, jarvis]) assert.equal((await app.inject({ url: "/workshop-log", headers })).statusCode, 200);
  assert.deepEqual([(await app.inject({ url: "/workshop-log", headers: wall })).statusCode, (await app.inject({ url: "/workshop-log" })).statusCode, (await app.inject({ url: `/workshop-log?q=${"x".repeat(81)}`, headers: hub })).statusCode], [401, 401, 400]);
  assert.match(logCallers.error, /never by the wall/);
  assert.ok((await app.inject({ url: "/privacy", cookies: phone })).json().stores.some((row: { id: string; items: number }) => row.id === "workshop-log" && row.items === 0));
});

test("a build is marked as working or not, with a photo added and removed, all from the phone's own page only; Jarvis and the hub's token read the entry but never change it or see a photo", async () => {
  const id = "0123456789ab";
  const { app, tap, photo, read } = await hubWith({ builds: [build(id, "Door sensor board")] });
  assert.deepEqual([(await tap("PUT", `/workshop-log/${id}`, { worked: "nearly" })).json(), (await tap("PUT", "/workshop-log/00000000000f", { worked: "yes" })).json()], [logEditShape, logNoSuch]);
  const marked = await tap("PUT", `/workshop-log/${id}`, { worked: "no", wrong: ["wiring"], notes: "The beam was on the wrong pin", tag: "Sensor Board" });
  assert.deepEqual([marked.statusCode, marked.json().entry.worked, marked.json().entry.wrong, marked.json().entry.tag], [200, "no", ["wiring"], "sensor board"]);
  const added = await photo(id, cameraPicture(0));
  assert.equal(added.statusCode, 201, added.body);
  const picture = added.json().photo as string;
  assert.deepEqual([(await photo(id, Buffer.from("nope"))).json(), (await photo("00000000000f", cameraPicture(0))).json()], [logNotAPhoto, logNoSuch]);
  const shown = await app.inject({ url: `/workshop-log/photos/${picture}`, cookies: phone });
  assert.deepEqual([shown.statusCode, shown.headers["content-type"], shown.headers["cache-control"], shown.headers["x-content-type-options"]], [200, "image/jpeg", "no-store", "nosniff"]);
  assert.deepEqual([(await app.inject({ url: "/workshop-log/photos/000000000000-00000000", cookies: phone })).json(), (await app.inject({ url: "/workshop-log/photos/..%2Fworkshop-log.json", cookies: phone })).statusCode], [logNoPhoto, 404]);

  const changes: ["POST" | "PUT" | "DELETE", string, object | undefined][] = [["POST", `/workshop-log/${id}/brain`, undefined], ["PUT", `/workshop-log/notebook/${id}`, { worked: "yes" }], ["DELETE", `/workshop-log/notebook/${id}`, undefined], ["DELETE", `/workshop-log/notebook/${id}/photos/0123456789abcdef`, undefined], ["PUT", `/workshop-log/${id}`, { notes: "x" }], ["DELETE", `/workshop-log/${id}`, undefined], ["DELETE", `/workshop-log/${id}/photos/${picture}`, undefined]];
  for (const headers of [hub, jarvis]) {
    for (const [method, url, payload] of changes) assert.deepEqual([(await app.inject({ method, url, headers, ...(payload === undefined ? {} : { payload }) })).statusCode, (await app.inject({ method, url, headers, ...(payload === undefined ? {} : { payload }) })).json()], [403, logFromPhone], `${method} ${url}`);
    assert.equal((await photo(id, cameraPicture(0), headers, undefined)).statusCode, 403);
    assert.equal((await app.inject({ url: `/workshop-log/photos/${picture}`, headers })).statusCode, 403, "a photo is only ever shown on the phone");
    const seen = (await app.inject({ url: "/workshop-log?q=door", headers })).json();
    assert.deepEqual([seen.entries.map((one: { id: string }) => one.id), seen.asked, seen.best.builds.line], [[id], "door", "Boards you've built: too few to say (0 of 1 worked so far)"]);
  }
  for (const [method, url, payload] of changes) assert.equal((await app.inject({ method, url, cookies: phone, ...(payload === undefined ? {} : { payload }) })).statusCode, 403, "the phone's login from another page");
  assert.deepEqual((await read("/workshop-log?q=kettle")).entries, []);
  assert.equal((await tap("DELETE", `/workshop-log/${id}/photos/${picture}`)).json().entry.photos.length, 0);
  assert.equal((await tap("DELETE", `/workshop-log/${id}`)).statusCode, 200);
  assert.equal((await read()).count, 0);
});

test("finishing a walk-through on its last step logs the build; closing one part-way doesn't", async () => {
  const { app, read } = await hubWith();
  const steps = guideById("room")?.steps.length ?? 0;
  assert.ok(steps > 2);
  await app.inject({ method: "POST", url: "/guides/open", headers: jarvis, payload: { guide: "room" } });
  await app.inject({ method: "POST", url: "/guides/open/move", headers: jarvis, payload: { to: "next" } });
  await app.inject({ method: "DELETE", url: "/guides/open", headers: jarvis });
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal((await read()).count, 0);
  await app.inject({ method: "POST", url: "/guides/open", headers: jarvis, payload: { guide: "room" } });
  for (let step = 1; step < steps; step++) await app.inject({ method: "POST", url: "/guides/open/move", headers: jarvis, payload: { to: "next" } });
  assert.equal((await app.inject({ method: "DELETE", url: "/guides/open", headers: jarvis })).statusCode, 200);
  const log = await until(read, (one) => one.count === 1);
  assert.deepEqual([log.entries[0].kind, log.entries[0].guide, log.entries[0].title, log.entries[0].own, log.entries[0].worked], ["build", "room", guideById("room")?.title, true, null]);
  await app.inject({ method: "POST", url: "/guides/open", headers: jarvis, payload: { guide: "door" } });
  for (let step = 1; step < (guideById("door")?.steps.length ?? 0); step++) await app.inject({ method: "POST", url: "/guides/open/move", headers: jarvis, payload: { to: "next" } });
  await app.inject({ method: "POST", url: "/guides/open", headers: jarvis, payload: { guide: "window" } });
  assert.equal((await until(read, (one) => one.count === 2)).entries[0].guide, "door", "starting the next one from the last step logs the one before");
});

test("a print started from the hub gets its entry by itself when it ends: the model matched by name, the loaded spool, the settings from the sliced file, grams, time, result and cost, with the grams taken off the spool", async () => {
  const { app, rig, tap, read } = await hubWith({ printer: true });
  assert.ok(rig !== null);
  const spool = (await tap("POST", "/filament/spools", { type: "PLA", colour: { name: "White", hex: "#FFFFFF" }, brand: "Bambu Basic", pricePence: 2000, bought: null, shop: null, gramsNew: 1000, gramsLeft: 1000 })).json().spool.id as string;
  await tap("POST", `/filament/spools/${spool}/on`, { on: "external" });
  await tap("POST", "/print-list", { text: "Phone stand" });
  const sent = await app.inject({ method: "POST", url: "/printer/files", headers: { ...own, "content-type": "application/octet-stream", [fileNameHeader]: encodeURIComponent("Phone stand.gcode.3mf") }, cookies: phone, payload: slicedOf([{ plate: 1, grams: 25 }], [{ name: projectSettingsName, data: JSON.stringify(project) }]) });
  assert.equal(sent.statusCode, 201, sent.body);
  const asked = await tap("POST", "/printer/start/ask", { file: sent.json().file.id, plate: 1 });
  assert.equal(asked.statusCode, 200, asked.body);
  assert.equal((await worked(rig, tap("POST", "/printer/start", { challenge: asked.json().challenge }))).statusCode, 200);
  do await rig.tick(5_000);
  while (rig.standIn.step());
  for (let index = 0; index < 3; index++) await rig.tick(1000);
  await rig.parts.prints.settled();
  const log = await until(read, (one) => one.count === 1 && one.entries[0].cost?.filamentPence !== null && one.entries[0].cost !== null);
  const entry = log.entries[0];
  assert.deepEqual([entry.kind, entry.title, entry.own, entry.print.result, entry.print.plate, entry.print.grams, entry.print.filament, entry.model, entry.worked, entry.suggest], ["print", "Phone stand", false, "finished", 1, 25, { type: "PLA", colour: "White", hex: "#FFFFFF", brand: "Bambu Basic", spool }, { kind: "list", id: entry.model.id, title: "Phone stand", by: "name" }, null, "phone stand"]);
  assert.deepEqual([entry.print.settings.layerHeight, entry.print.settings.nozzleTemp, entry.print.settings.bedTemp, entry.print.settings.bedType, entry.print.settings.infill, entry.print.settings.walls, entry.print.settings.supports, entry.print.settings.profile], [0.2, 220, 65, "Textured PEI Plate", 15, 2, false, "0.20mm Standard @BBL A1"]);
  assert.deepEqual([entry.cost.filamentPence, entry.inPast, typeof entry.print.minutes], [50, true, "number"]);
  const stock = (await app.inject({ url: "/filament", headers: jarvis })).json().spools[0];
  assert.deepEqual([stock.gramsLeft, stock.uses[0].grams, stock.uses[0].why, stock.uses[0].pence], [975, 25, "print", 50]);
  assert.equal((await app.inject({ url: "/printer/prints", cookies: phone })).json().prints[0].cost.filamentPence, 50);
  for (let index = 0; index < 3; index++) assert.equal((await tap("PUT", `/workshop-log/${entry.id}`, { worked: "yes", tag: "phone stand" })).statusCode, 200);
  const linked = await tap("PUT", `/workshop-log/${entry.id}`, { model: { kind: "library", id: "000000aa", title: "Stand for a phone" } });
  assert.deepEqual([linked.statusCode, linked.json().entry.model], [200, { kind: "library", id: "000000aa", title: "Stand for a phone", by: "hand" }]);
  assert.equal((await tap("PUT", `/workshop-log/${entry.id}`, { model: null })).json().entry.model, null);
  assert.equal((await read("/workshop-log?q=phone%20stand")).best.filaments[0].line, "PLA, Bambu Basic: too few to say (1 of 1 worked so far)");
});

test("a print's cost stays on its entry and in Past prints when its spool is removed and when past prints are forgotten; one no spool was marked for says so, and takes the spool picked for it afterwards", async () => {
  const { app, rig, tap, read } = await hubWith({ printer: true });
  assert.ok(rig !== null);
  const add = async (brand: string) => (await tap("POST", "/filament/spools", { type: "PLA", colour: { name: "White", hex: "#FFFFFF" }, brand, pricePence: 2000, bought: null, shop: null, gramsNew: 1000, gramsLeft: 1000 })).json().spool.id as string;
  const past = async () => (await app.inject({ url: "/printer/prints", cookies: phone })).json().prints;
  const sent = await app.inject({ method: "POST", url: "/printer/files", headers: { ...own, "content-type": "application/octet-stream", [fileNameHeader]: encodeURIComponent("Phone stand.gcode.3mf") }, cookies: phone, payload: slicedOf([{ plate: 1, grams: 25, filaments: [{ id: 2, type: "PETG", colour: "#161616", grams: 25 }] }], [{ name: projectSettingsName, data: JSON.stringify({ ...project, nozzle_temperature: ["220", "255"], textured_plate_temp: ["65", "80"] }) }]) });
  const print = async (midway?: () => Promise<unknown>) => {
    const asked = await tap("POST", "/printer/start/ask", { file: sent.json().file.id, plate: 1 });
    assert.equal((await worked(rig, tap("POST", "/printer/start", { challenge: asked.json().challenge }))).statusCode, 200);
    do {
      await rig.tick(5_000);
      if (midway !== undefined && (rig.parts.prints.current()?.percent ?? 0) >= 40) {
        await midway();
        midway = undefined;
      }
    } while (rig.standIn.step());
    for (let index = 0; index < 3; index++) await rig.tick(1000);
    await rig.parts.prints.settled();
  };
  const first = await add("Bambu Basic");
  await tap("POST", `/filament/spools/${first}/on`, { on: "external" });
  await print();
  const paid = await until(read, (log) => log.count === 1 && log.entries[0].print.cost !== null);
  assert.deepEqual([paid.entries[0].print.cost.filamentPence, paid.entries[0].print.settings.nozzleTemp, paid.entries[0].print.settings.bedTemp], [50, 255, 80], "the plate was the project's second filament");
  assert.equal((await tap("DELETE", `/filament/spools/${first}`)).statusCode, 200);
  assert.deepEqual([(await read()).entries[0].cost.filamentPence, (await past())[0].cost.filamentPence], [50, 50]);

  const second = await add("eSun");
  await print();
  const missed = await until(read, (log) => log.count === 2);
  assert.deepEqual([missed.entries[0].cost, missed.entries[0].print.filament.brand, missed.entries[0].print.filament.spool], [null, null, null]);
  const waiting = await until(async () => (await app.inject({ url: "/filament", cookies: phone })).json(), (stock) => stock.uncounted.length === 1);
  const id = missed.entries[0].print.id as string;
  assert.deepEqual(waiting.uncounted.map((one: { print: string; grams: number; why: string }) => [one.print, one.grams, one.why]), [[id, 25, "print"]]);
  const counted = await tap("POST", `/filament/prints/${id}/spool`, { spool: second });
  assert.deepEqual([counted.statusCode, counted.json().spool.gramsLeft, counted.json().filament.uncounted], [200, 975, []]);
  const told = await until(read, (log) => log.entries[0].print.filament.spool !== null);
  assert.deepEqual([told.entries[0].print.filament, told.entries[0].cost.filamentPence, (await past())[0].cost.filamentPence], [{ type: "PLA", colour: "White", hex: "#FFFFFF", brand: "eSun", spool: second }, 50, 50]);

  const third = await add("Bambu Basic");
  await tap("POST", `/filament/spools/${second}/on`, { on: "external" });
  await print(() => tap("POST", `/filament/spools/${third}/on`, { on: "external" }));
  const swapped = await until(read, (log) => log.count === 3 && log.entries[0].print.cost !== null);
  const uses = (await app.inject({ url: "/filament", cookies: phone })).json().spools.map((one: { id: string; uses: { print: string; grams: number }[] }) => [one.id, one.uses.find((use) => use.print === swapped.entries[0].print.id)?.grams]);
  assert.deepEqual(uses.map(([id]: [string]) => id), [third, second]);
  assert.ok(uses.every(([, grams]: [string, number]) => grams > 0 && grams < 25) && Math.abs(uses[0][1] + uses[1][1] - 25) < 0.2, JSON.stringify(uses));
  assert.deepEqual([swapped.entries[0].print.filament.brand, swapped.entries[0].cost.filamentPence], ["Bambu Basic and eSun", 50]);

  assert.equal((await app.inject({ method: "POST", url: "/privacy/past-prints/forget", headers: own, cookies: phone, payload: { yes: "past-prints" } })).statusCode, 200);
  assert.deepEqual([(await past()).length, (await read()).entries.map((one: { cost: { filamentPence: number }; inPast: boolean }) => [one.cost.filamentPence, one.inPast])], [0, [[50, false], [50, false], [50, false]]]);
});

test("in guest mode the log reads blank and nothing changes or shows; locked down nothing is read; Forget empties it and its photos", async () => {
  const id = "0123456789ab";
  const { app, tap, photo, read } = await hubWith({ builds: [build(id, "Room sensor board")] });
  const picture = (await photo(id, cameraPicture(0))).json().photo as string;
  assert.equal((await app.inject({ method: "POST", url: "/mode", headers: hub, payload: { mode: "guest", by: "phone" } })).json().mode, "guest");
  for (const who of [{ cookies: phone }, { headers: jarvis }, { headers: hub }]) {
    const blank = (await app.inject({ url: "/workshop-log?q=room", ...who })).json();
    assert.deepEqual([blank.guest, blank.count, blank.entries, blank.best.builds], [true, 0, [], null]);
  }
  assert.deepEqual([(await tap("POST", `/workshop-log/${id}/brain`)).json(), (await tap("PUT", `/workshop-log/${id}`, { notes: "x" })).json(), (await tap("DELETE", `/workshop-log/${id}`)).json(), (await photo(id, cameraPicture(1))).json(), (await app.inject({ url: `/workshop-log/photos/${picture}`, cookies: phone })).json()], [logGuest, logGuest, logGuest, logGuest, logGuest]);
  assert.equal((await app.inject({ method: "POST", url: "/mode", headers: hub, payload: { mode: "normal", by: "phone" } })).json().mode, "normal");
  assert.equal((await read()).count, 1);
  const forgot = await app.inject({ method: "POST", url: "/privacy/workshop-log/forget", headers: own, cookies: phone, payload: { yes: "workshop-log" } });
  assert.equal(forgot.statusCode, 200, forgot.body);
  assert.deepEqual([(await read()).count, (await app.inject({ url: `/workshop-log/photos/${picture}`, cookies: phone })).statusCode], [0, 404]);

  let locked = true;
  const lockdown = { load: async () => {}, locked: () => locked, view: () => ({ locked }), lock: async () => ({}), undo: async () => ({}) } as unknown as Lockdown;
  const shut = await hubWith({ lockdown });
  assert.deepEqual([(await shut.app.inject({ url: "/workshop-log", cookies: phone })).statusCode, (await shut.app.inject({ url: "/workshop-log", headers: jarvis })).json(), (await shut.tap("POST", `/workshop-log/${id}/brain`)).statusCode, (await shut.app.inject({ url: "/workshop-log/photos/000000000000-00000000", cookies: phone })).statusCode], [423, logLocked, 423, 423]);
  locked = false;
  assert.equal((await shut.app.inject({ url: "/workshop-log", cookies: phone })).statusCode, 200);
});

test("one log: what was logged by hand and what logged itself are one list, newest first, with each entry's notes, photos, marks and when it went to the brain, narrowed by what it is and by words", async () => {
  const { app, tap, read, dir } = await hubWith({ builds: [build("0123456789ab", "Room sensor board"), { ...build("0123456789ac", "Door board"), at: "2026-12-01T10:00:00.000Z", worked: "yes" } as never] });
  const notebook = async (kind: string, title: string, notes = "") => (await tap("POST", "/notebook", { kind, title, notes })).json().entry.id as string;
  const board = await notebook("board", "Lamp driver");
  const experiment = await notebook("experiment", "Servo jitter", "a line\n  kept   as typed\n470 uF stopped it");
  const simulation = await notebook("simulation", "RC filter", "cutoff 160 Hz");
  const hand = await notebook("print", "Benchy at the library");
  const sent = await app.inject({ method: "POST", url: `/notebook/${experiment}/brain`, headers: own, cookies: phone });
  assert.equal(sent.statusCode, 201, sent.body);
  const picture = (await app.inject({ method: "POST", url: `/notebook/${experiment}/photos`, headers: { ...own, "content-type": "image/jpeg" }, cookies: phone, payload: cameraPicture(0) })).json().photo as string;

  const all = await read("/workshop-log/all");
  assert.deepEqual(all.rows.map((row: { book: string; show: string; entry: { id: string } }) => [row.book, row.show, row.entry.id]), [["notebook", "prints", hand], ["notebook", "simulations", simulation], ["notebook", "experiments", experiment], ["notebook", "boards", board], ["log", "boards", "0123456789ab"], ["log", "boards", "0123456789ac"]]);
  assert.deepEqual([all.count, all.counts, all.more, all.brain, all.damaged], [6, { boards: 3, prints: 1, simulations: 1, experiments: 1 }, 0, true, { log: false, notebook: false, marks: false }]);
  const kept = all.rows[2];
  assert.deepEqual([kept.entry.notes, kept.entry.photos, kept.sentAt, kept.worked], ["a line\n  kept   as typed\n470 uF stopped it", [picture], kept.entry.sentAt, null]);
  assert.equal(kept.sentAt, sent.json().entry.sentAt);

  const only = async (query: string) => (await read(`/workshop-log/all${query}`)).rows.map((row: { entry: { id: string } }) => row.entry.id);
  assert.deepEqual([await only("?show=boards"), await only("?show=prints"), await only("?show=simulations"), await only("?show=experiments"), await only("?upto=2")], [[board, "0123456789ab", "0123456789ac"], [hand], [simulation], [experiment], [hand, simulation]]);
  assert.equal((await read("/workshop-log/all?upto=2")).more, 4);
  const search = async (payload: object) => (await tap("POST", "/workshop-log/search", payload)).json();
  assert.deepEqual([(await search({ q: "board" })).rows.length, (await search({ q: "servo JITTER" })).rows.map((row: { entry: { id: string } }) => row.entry.id), (await search({ q: "board", show: "experiments" })).rows, (await search({ q: "board" })).counts.boards], [3, [experiment], [], 3]);
  for (const bad of ["?show=cakes", "?upto=0", "?upto=2001", "?upto=1.5", "?q=board"]) assert.deepEqual((await app.inject({ url: `/workshop-log/all${bad}`, cookies: phone })).json(), logAllShape, bad);
  assert.deepEqual((await tap("POST", "/workshop-log/search", { q: "x".repeat(81) })).json(), logAllShape);
  for (const headers of [hub, jarvis]) assert.equal((await app.inject({ url: "/workshop-log/all", headers })).json().count, 6);
  assert.ok([401, 403].includes((await app.inject({ url: "/workshop-log/all", headers: wall })).statusCode));

  assert.deepEqual([(await app.inject({ url: "/notebook", headers: jarvis })).json().count, (await read()).count, (await app.inject({ url: "/workshop-log?q=board", headers: jarvis })).json().entries.length], [4, 2, 2], "the two reads the tools use answer as they did");
  const files = [await readFile(join(dir, logFileName), "utf8"), await readFile(join(dir, "notebook", "entries.json"), "utf8")];
  assert.deepEqual([JSON.parse(files[0] as string).entries.length, JSON.parse(files[1] as string).entries.length], [2, 4], "and each book is kept as it was");
});

test("anything in the log can be marked, changed and sent to the brain, whichever book it's in, and a board logged by hand counts in what works best", async () => {
  const { app, tap, read, dir } = await hubWith({ builds: [{ ...build("0123456789ab", "Room sensor board"), worked: "yes" } as never, { ...build("0123456789ac", "Door board"), worked: "no" } as never] });
  const id = (await tap("POST", "/notebook", { kind: "board", title: "Lamp driver", notes: "" })).json().entry.id as string;
  assert.deepEqual([(await read()).best.builds.line, (await read()).best.unmarked], ["Boards you've built: too few to say (1 of 2 worked so far)", 1]);
  const marked = await tap("PUT", `/workshop-log/notebook/${id}`, { worked: "yes", title: "Lamp driver v2", notes: "Swapped the MOSFET" });
  assert.deepEqual([marked.statusCode, marked.json().worked, marked.json().entry.title, marked.json().entry.notes], [200, "yes", "Lamp driver v2", "Swapped the MOSFET"]);
  const all = await read("/workshop-log/all");
  assert.deepEqual([all.rows[0].worked, all.best.builds.line, all.best.unmarked, (await read()).best.builds.line], ["yes", "Boards you've built: 2 of 3 worked", 0, "Boards you've built: 2 of 3 worked"], "the phone and Jarvis say the same");
  assert.deepEqual(JSON.parse(await readFile(join(dir, marksFileName), "utf8")), { v: 1, worked: { [id]: "yes" }, sent: {} });
  for (const bad of [{}, { worked: "nearly" }, { title: "" }, { title: "a\nb" }, { notes: 4 }, { kind: "print" }]) assert.deepEqual((await tap("PUT", `/workshop-log/notebook/${id}`, bad)).json(), logHandShape, JSON.stringify(bad));
  assert.equal((await tap("PUT", "/workshop-log/notebook/0123456789ab", { worked: "yes" })).statusCode, 404, "an entry of the other book");

  const sent = await tap("POST", "/workshop-log/0123456789ab/brain");
  assert.equal(sent.statusCode, 201, sent.body);
  const note = await readFile(join(dir, sent.json().saved), "utf8");
  assert.match(note, /^# Workshop log: Room sensor board\n\n- Kind: Board\n- Logged: 2026-12-20 10:00 \(London\)\n- Worked\n- Photos: none\n/);
  assert.equal((await read("/workshop-log/all")).rows.find((row: { entry: { id: string } }) => row.entry.id === "0123456789ab").sentAt, sent.json().sentAt);
  assert.deepEqual([(await tap("POST", "/workshop-log/0123456789ab/brain")).json(), (await tap("POST", "/workshop-log/00000000000f/brain")).json()], [{ ...logAlreadySent, sentAt: sent.json().sentAt }, logNoSuch]);

  const picture = (await app.inject({ method: "POST", url: `/notebook/${id}/photos`, headers: { ...own, "content-type": "image/jpeg" }, cookies: phone, payload: cameraPicture(0) })).json().photo as string;
  assert.deepEqual([(await tap("DELETE", `/workshop-log/notebook/${id}/photos/${picture}`)).json().entry.photos, (await tap("DELETE", `/workshop-log/notebook/${id}/photos/${picture}`)).json()], [[], noPhoto]);
  assert.deepEqual([(await tap("DELETE", `/workshop-log/notebook/${id}`)).json(), (await tap("DELETE", `/workshop-log/notebook/${id}`)).json(), (await tap("DELETE", "/workshop-log/notebook/0123456789ab")).json()], [{ removed: id }, noEntry, noEntry]);
  assert.equal((await tap("POST", "/workshop-log/0123456789ac/brain")).statusCode, 201);
  assert.deepEqual(Object.keys(JSON.parse(await readFile(join(dir, marksFileName), "utf8")).worked), [], "a mark goes once its entry has");
  await tap("POST", "/privacy/workshop-log/forget", { yes: "workshop-log" });
  assert.deepEqual(JSON.parse(await readFile(join(dir, marksFileName), "utf8")), { v: 1, worked: {}, sent: {} });
  assert.equal((await read("/workshop-log/all")).count, 0);
});

test("a note that went to the brain but couldn't be marked as sent isn't written a second time when it's sent again, from either book", async () => {
  const { tap, dir } = await hubWith({ builds: [build("0123456789ab", "Room sensor board")] });
  const { id } = (await tap("POST", "/notebook", { kind: "experiment", title: "Servo jitter", notes: "" })).json().entry;
  for (const [url, file] of [[`/notebook/${id}/brain`, join(dir, "notebook", "entries.json")], ["/workshop-log/0123456789ab/brain", join(dir, marksFileName)]] as const) {
    await rm(file, { force: true });
    await mkdir(join(file, "in-the-way"), { recursive: true });
    assert.equal((await tap("POST", url)).statusCode, 500, url);
    await rm(file, { recursive: true });
    assert.equal((await tap("POST", url)).statusCode, 201, url);
  }
  assert.deepEqual((await readdir(dir)).filter((name) => name.endsWith(".md")).map((name) => name.slice(11)).sort(), ["lab-notebook-servo-jitter.md", "workshop-log-room-sensor-board.md"]);
});

test("forgetting the workshop log keeps whether hand-logged entries worked, since those entries stay, and the privacy page says so", async () => {
  const { app, tap, read, dir } = await hubWith({ builds: [build("0123456789ab", "Room sensor board")] });
  const { id } = (await tap("POST", "/notebook", { kind: "board", title: "Lamp driver", notes: "" })).json().entry;
  assert.equal((await tap("PUT", `/workshop-log/notebook/${id}`, { worked: "partly" })).statusCode, 200);
  const forgot = await tap("POST", "/privacy/workshop-log/forget", { yes: "workshop-log" });
  assert.equal(forgot.statusCode, 200, forgot.body);
  assert.deepEqual((await read("/workshop-log/all")).rows.map((row: { entry: { id: string }; worked: string }) => [row.entry.id, row.worked]), [[id, "partly"]]);
  assert.deepEqual(JSON.parse(await readFile(join(dir, marksFileName), "utf8")), { v: 1, worked: { [id]: "partly" }, sent: {} });
  const store = (await app.inject({ url: "/privacy", headers: hub })).json().stores.find((one: { id: string }) => one.id === "workshop-log");
  assert.match(store.kept, /Forgetting it keeps whether your hand-logged ones worked$/);
});

test("a marks file that can't be read is never written over, and the log still shows; guests get none of it and a lockdown shuts it", async () => {
  const { app, tap, read, dir } = await hubWith({ builds: [build("0123456789ab", "Room sensor board")] });
  const id = (await tap("POST", "/notebook", { kind: "experiment", title: "Servo jitter", notes: "" })).json().entry.id as string;
  assert.equal((await app.inject({ method: "POST", url: "/mode", headers: hub, payload: { mode: "guest", by: "phone" } })).json().mode, "guest");
  for (const url of ["/workshop-log/all", "/workshop-log/all?show=boards"]) assert.deepEqual([(await read(url)).guest, (await read(url)).rows, (await read(url)).count, (await read(url)).best.builds], [true, [], 0, null]);
  assert.deepEqual([(await tap("POST", "/workshop-log/search", { q: "servo" })).json().rows, (await tap("PUT", `/workshop-log/notebook/${id}`, { worked: "no" })).json(), (await tap("DELETE", `/workshop-log/notebook/${id}`)).json()], [[], logGuest, logGuest]);
  await writeFile(join(dir, marksFileName), "not json");
  const again = await buildApp({ logger: false, loginSessions: testSessions(), config: readConfig(fewest), workshopLogDir: dir, notebook: createNotebook({ folder: join(dir, "notebook") }), notebookInbox: dir, printListFile: join(dir, "print-list.json"), benchBuildsFile: join(dir, "bench-builds.json"), modelsDir: dir });
  assert.equal((await again.inject({ url: "/workshop-log/all", cookies: phone })).json().count, 2);
  assert.deepEqual((await again.inject({ url: "/workshop-log/all", cookies: phone })).json().damaged, { log: false, notebook: false, marks: true }, "so what he'd marked doesn't look as if it never was");
  assert.equal((await again.inject({ method: "PUT", url: `/workshop-log/notebook/${id}`, headers: own, cookies: phone, payload: { worked: "no" } })).statusCode, 409);
  assert.equal(await readFile(join(dir, marksFileName), "utf8"), "not json");
  await writeFile(join(dir, marksFileName), JSON.stringify({ v: 1, worked: { [id]: "yes" }, sent: {} }));
  assert.equal((await again.inject({ url: "/workshop-log/all", cookies: phone })).json().rows.find((row: { entry: { id: string } }) => row.entry.id === id).worked, "yes", "a mended one shows at once, so saving an entry can't undo it");
  const brain = () => again.inject({ method: "POST", url: "/workshop-log/0123456789ab/brain", headers: own, cookies: phone });
  assert.deepEqual((await Promise.all([brain(), brain()])).map((one) => one.statusCode).sort(), [201, 409], "it goes once however fast he taps, and a file that's been put right is read again by itself");
  await writeFile(join(dir, "notebook", "entries.json"), "not json");
  await writeFile(join(dir, marksFileName), JSON.stringify({ v: 1, worked: { [id]: "yes" }, sent: {} }));
  const hurt = await buildApp({ logger: false, loginSessions: testSessions(), config: readConfig(fewest), workshopLogDir: dir, notebook: createNotebook({ folder: join(dir, "notebook") }), notebookInbox: dir, printListFile: join(dir, "print-list.json"), benchBuildsFile: join(dir, "bench-builds.json"), modelsDir: dir });
  assert.deepEqual((await hurt.inject({ url: "/workshop-log/all", cookies: phone })).json().damaged, { log: false, notebook: true, marks: false });
  assert.equal((await hurt.inject({ method: "POST", url: "/workshop-log/0123456789ab/brain", headers: own, cookies: phone })).statusCode, 201);
  assert.deepEqual(JSON.parse(await readFile(join(dir, marksFileName), "utf8")).worked, { [id]: "yes" }, "a book that can't be read takes no marks with it");
  const shut = await hubWith({ lockdown: { load: async () => {}, locked: () => true, view: () => ({ locked: true }), lock: async () => ({}), undo: async () => ({}) } as unknown as Lockdown });
  assert.deepEqual([(await shut.app.inject({ url: "/workshop-log/all", cookies: phone })).json(), (await shut.tap("POST", "/workshop-log/search", { q: "x" })).json()], [logLocked, logLocked]);
});

test("a model tied to a print is given in that print's filament colour to the phone and the workbench, and one with no print is plain", async () => {
  const printed = { ...build("0123456789ab", "Example hook"), kind: "print", print: { id: "0123456789cd", name: "example-hook", plate: 1, result: "finished", minutes: 12, grams: 4, filament: { type: "PLA", colour: "Orange", hex: "#E2572B", brand: null, spool: null }, settings: null, cost: null } };
  const { app, tap } = await hubWith({ builds: [printed] });
  const add = async (name: string) => (await app.inject({ method: "POST", url: "/model-library/upload", headers: { ...own, "content-type": "application/octet-stream", "file-name": name }, cookies: phone, payload: binaryStl() })).json().model as { id: string; colour: string | null };
  const [hook, plain] = [await add("hook.stl"), await add("other.stl")];
  assert.equal(hook.colour, null);
  assert.equal((await tap("PUT", "/workshop-log/0123456789ab", { model: { kind: "library", id: hook.id, title: "hook" } })).statusCode, 200);
  const listed = (await app.inject({ url: "/model-library", cookies: phone })).json().models as { id: string; colour: string | null }[];
  assert.deepEqual([listed.find((one) => one.id === hook.id)?.colour, listed.find((one) => one.id === plain.id)?.colour], ["#e2572b", null]);
  assert.equal((await app.inject({ method: "PUT", url: `/model-library/${hook.id}/details`, headers: own, cookies: phone, payload: { title: "Hall hook" } })).json().model.colour, "#e2572b");
  for (const [id, colour] of [[hook.id, "#e2572b"], [plain.id, "#8c97a3"]] as const) {
    assert.equal((await tap("POST", "/bench/show", { what: "model", id })).statusCode, 200);
    const up = (await app.inject({ url: "/bench", cookies: phone })).json();
    assert.deepEqual([up.id, up.draw.outline.bed, [...new Set(up.draw.outline.pieces.map((piece: { colour: string }) => piece.colour))]], [id, 256, [colour]]);
  }
});

test("what's searched for in the log never reaches the hub's own log", async () => {
  const lines: string[] = [];
  const { app, read } = await hubWith({ lines });
  assert.deepEqual((await read("/workshop-log?q=quiet-word")).entries, []);
  assert.equal((await app.inject({ url: "/system/features", cookies: phone })).statusCode, 200);
  assert.ok(lines.some((line) => line.includes("/system/features")), "other asks are still logged");
  assert.ok(!lines.join("").includes("quiet-word"));
});
