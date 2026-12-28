import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildApp, wallTokenRoutes } from "../../app.js";
import { testPhone, testSessions } from "../auth/test-phone.js";
import { readConfig } from "../../config.js";
import { createLockdown, lockdownPath } from "../lockdown/lockdown.js";
import { createModes } from "../modes/modes.js";
import { createModelParts } from "../models/setup.js";
import type { PrinterParts } from "../printer/setup.js";
import { lines as slicedLines } from "../printer/sliced.js";
import { slicedOf } from "../printer/test-files.js";
import { printerRig, rigEnv } from "../printer/test-rig.js";
import { outsideTextPages, wallFolders } from "../wall/pages.js";
import { bambuParts, binaryStl, makeZip, tinyPng } from "./fixtures.js";
import { createModelLibrary, libraryBroken, libraryFolder, libraryFullSays, ownLicence } from "./library.js";
import { decodeMesh } from "./mesh.js";
import { libraryCallers, libraryDetailsShape, libraryGuest, libraryHasPicture, libraryKind, libraryLocked, libraryNoSuch, libraryNotDrawn, libraryNotFound, libraryNotOpen, libraryNotSaved, libraryShownShape, libraryStepShape, libraryThumbShape, libraryWallReads } from "./routes.js";
import { noPrinterLine, notFromPhoneLine } from "./to-printer.js";

const fewest = { LOGIN_SESSIONS: "on", API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123", NTFY_TOPIC: "test-topic", LOCKDOWN: "on" };
const hub = { authorization: `Bearer ${fewest.API_TOKEN}` };
const jarvis = { authorization: `Bearer ${fewest.JARVIS_API_TOKEN}` };
const phone = testPhone;
const wall = { authorization: `Bearer ${fewest.WALL_TOKEN}` };
const tag = (letters: string) => [...letters].map((letter) => String.fromCodePoint(0xe0000 + letter.charCodeAt(0))).join("");

async function appWith(env: Record<string, string> = {}, mostBytes?: number, printer?: PrinterParts, kept?: string) {
  const config = readConfig({ ...fewest, ...env });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date());
  const lockdown = createLockdown({ file: lockdownPath(await mkdtemp(join(tmpdir(), "library-lock-"))) });
  await lockdown.load();
  const dir = kept ?? (await mkdtemp(join(tmpdir(), "library-app-")));
  let n = 0;
  const fetcher = (async () => new Response(JSON.stringify({ data: { searchPrints2: { items: [{ id: "101", name: "Cable clip v3", slug: "cable-clip-v3", user: { publicUsername: "maker_one" }, license: { abbreviation: "CC BY-NC" } }] } } }), { status: 200, headers: { "content-type": "application/json" } })) as unknown as typeof fetch;
  const modelParts = config.models === undefined ? undefined : createModelParts({ dataDir: dir, thingiverseToken: null, fetcher, wait: async () => undefined, gapMs: 1 });
  const modelLibrary = createModelLibrary({ dir, makeId: () => (++n).toString(16).padStart(8, "0"), pause: async () => undefined, ...(mostBytes === undefined ? {} : { mostBytes }) });
  const app = await buildApp({ logger: false, loginSessions: testSessions(), config, modes, lockdown, modelParts, modelLibrary, ...(printer === undefined ? {} : { printer }), printListFile: join(dir, "print-list.json"), pcFile: join(dir, "pc.json"), circuitsFile: join(dir, "circuits.json") });
  const upload = (bytes: Buffer, name: string, who: Record<string, unknown> = { cookies: phone }, more: Record<string, string> = {}) => app.inject({ method: "POST", url: "/model-library/upload", headers: { "content-type": "application/octet-stream", "file-name": encodeURIComponent(name), ...more, ...((who.headers as Record<string, string>) ?? {}) }, ...(who.cookies === undefined ? {} : { cookies: who.cookies as Record<string, string> }), payload: bytes });
  return { app, modes, lockdown, upload, modelLibrary, dir };
}

test("the model library has no switch: its pages and wall reads are there with nothing on, the wall's model page is private and its words are outside text", async () => {
  const config = readConfig(fewest);
  assert.ok(config.wall.privatePages.includes("model"));
  assert.ok(outsideTextPages.includes("model"));
  assert.ok(wallFolders.some((folder) => folder.sections.some((section) => section.name === "Workshop" && section.ids.includes("printer"))));
  for (const route of libraryWallReads) assert.ok(wallTokenRoutes.has(route), route);
  const { app } = await appWith();
  assert.deepEqual((await app.inject({ method: "GET", url: "/model-library", cookies: phone })).json(), { guest: false, models: [], room: { bytes: 0, mostBytes: 4 * 1024 * 1024 * 1024, models: 0, mostModels: 500, full: false }, mostFileBytes: 100 * 1024 * 1024 });
  await app.close();
});

test("a file sent from the phone becomes a model with a manifest; its name is cleaned, and what isn't a model is refused in plain words", async () => {
  const { app, upload } = await appWith();
  const bytes = makeZip(bambuParts());
  const added = await upload(bytes, `Cable${tag("ignore")} clip.3mf`);
  assert.equal(added.statusCode, 201, added.body);
  const model = added.json().model;
  assert.deepEqual([model.id, model.title, model.author, model.licence, model.source, model.origin, model.type, model.sliced, model.plates, model.picture, model.bytes, model.files[0].as, model.files[0].sha256.length], ["00000001", "Cable clip", null, ownLicence, null, "own", "3mf", false, [1, 2], "plate", bytes.length, "Cable clip.3mf", 64]);
  const shared = await upload(binaryStl(), "hook.stl", { cookies: phone }, { "shared-from": "share" });
  assert.deepEqual([shared.statusCode, shared.json().model.origin, shared.json().model.type, shared.json().model.licence], [201, "shared", "stl", "licence not stated"]);
  const sliced = await upload(makeZip(bambuParts([{ name: "Metadata/plate_1.gcode", data: "G28\n" }])), "clip.gcode.3mf");
  assert.equal(sliced.json().model.sliced, true);
  const long = await upload(binaryStl(), `${"shelf bracket for the spare room ".repeat(4)}v12.stl`);
  assert.deepEqual([long.statusCode, long.json().model?.type, long.json().model?.files[0].as], [201, "stl", "shelf bracket for the spare room shelf bracket for the spare room shelf brac.stl"]);
  const chinese = await upload(makeZip(bambuParts([{ name: "Metadata/plate_1.gcode", data: "G28\n" }])), `${"\u6536\u7eb3\u76d2".repeat(27)}.gcode.3mf`);
  assert.deepEqual([chinese.statusCode, chinese.json().model?.sliced, chinese.json().model?.files[0].as.length], [201, true, 80]);
  for (const [name, body] of [["notes.txt", Buffer.from("hi")], ["", Buffer.from("hi")], ["model.step", Buffer.from("hi")]] as const) {
    const reply = await upload(body, name);
    assert.deepEqual([reply.statusCode, reply.json()], [400, libraryKind], name);
  }
  const fake = await upload(Buffer.from("not a zip, whatever its name says"), "fake.3mf");
  assert.equal(fake.statusCode, 400);
  assert.match(fake.json().error, /^That isn't a 3MF model/);
  const noName = await app.inject({ method: "POST", url: "/model-library/upload", cookies: phone, headers: { "content-type": "application/octet-stream" }, payload: binaryStl() });
  assert.deepEqual([noName.statusCode, noName.json()], [400, libraryKind]);
  const asJson = await app.inject({ method: "POST", url: "/model-library/upload", cookies: phone, headers: { "file-name": "hook.stl" }, payload: { file: "x" } });
  assert.equal(asJson.statusCode, 415);
  assert.equal((await app.inject({ method: "GET", url: "/model-library", headers: hub })).json().models.length, 5);
  await app.close();
});

test("only the phone and the hub's token keep, change or delete models; Jarvis may only say which to show and turn it; the wall only reads what it draws", async () => {
  const { app, upload } = await appWith();
  const id = (await upload(makeZip(bambuParts()), "clip.3mf")).json().model.id as string;
  const stl = (await upload(binaryStl(), "hook.stl")).json().model.id as string;
  for (const who of [{ headers: jarvis }, { headers: wall }]) {
    const reply = await upload(binaryStl(), "theirs.stl", who);
    assert.ok(reply.statusCode === 403 || reply.statusCode === 401, String(reply.statusCode));
  }
  assert.equal((await upload(binaryStl(), "nobody.stl", {})).statusCode, 401);
  for (const [method, url, payload] of [["GET", "/model-library", undefined], ["PUT", `/model-library/${id}/details`, { title: "Theirs" }], ["DELETE", `/model-library/${id}`, undefined], ["GET", `/model-library/${id}/picture`, undefined], ["GET", `/model-library/${id}/mesh/first`, undefined], ["GET", `/model-library/${id}/file`, undefined], ["POST", `/model-library/${id}/picture`, undefined]] as const) {
    const reply = await app.inject({ method, url, headers: jarvis, ...(payload === undefined ? {} : { payload }) });
    assert.deepEqual([reply.statusCode, reply.json()], [403, libraryCallers], `${method} ${url}`);
  }
  for (const [method, url] of [["GET", "/model-library"], ["DELETE", `/model-library/${id}`], ["GET", `/model-library/${id}/picture`], ["POST", "/model-library/shown"], ["POST", "/model-library/view"]] as const) {
    assert.equal((await app.inject({ method, url, headers: wall })).statusCode, 401, `${method} ${url} with the wall's token`);
  }
  const mesh = await app.inject({ method: "GET", url: `/model-library/${id}/mesh/first`, headers: wall });
  assert.deepEqual([mesh.statusCode, mesh.headers["content-type"], mesh.headers["x-content-type-options"], decodeMesh(mesh.rawPayload)?.header.plates], [200, "application/octet-stream", "nosniff", [1, 2]]);
  assert.equal(decodeMesh((await app.inject({ method: "GET", url: `/model-library/${id}/mesh/2`, cookies: phone })).rawPayload)?.header.plate, 2);
  assert.equal((await app.inject({ method: "GET", url: `/model-library/${id}/mesh/9`, cookies: phone })).statusCode, 404);
  const notDrawn = await app.inject({ method: "GET", url: `/model-library/${stl}/mesh/first`, cookies: phone });
  assert.deepEqual([notDrawn.statusCode, notDrawn.json()], [409, libraryNotDrawn]);
  const plate = await app.inject({ method: "GET", url: `/model-library/${id}/plates/2`, headers: wall });
  assert.deepEqual([plate.statusCode, plate.headers["content-type"], plate.headers["x-content-type-options"], plate.rawPayload.equals(tinyPng())], [200, "image/png", "nosniff", true]);
  assert.match(String(plate.headers["cache-control"]), /private/);
  assert.equal((await app.inject({ method: "GET", url: `/model-library/${id}/plates/3`, headers: wall })).statusCode, 404);
  assert.deepEqual([(await app.inject({ method: "GET", url: `/model-library/${stl}/file`, headers: wall })).rawPayload.equals(binaryStl()), (await app.inject({ method: "GET", url: `/model-library/${id}/file`, headers: wall })).statusCode, (await app.inject({ method: "GET", url: `/model-library/${id}/file`, cookies: phone })).statusCode], [true, 404, 200]);
  const small = await app.inject({ method: "GET", url: `/model-library/${id}/picture`, cookies: phone });
  assert.deepEqual([small.statusCode, small.rawPayload.equals(tinyPng(128, 128))], [200, true]);
  for (const bad of ["nope", "0000000g", "../../etc"]) assert.equal((await app.inject({ method: "GET", url: `/model-library/${encodeURIComponent(bad)}/file`, cookies: phone })).statusCode, 404, bad);
  await app.close();
});

test("a picture made on the phone is taken only as a small PNG, only for a model with none of its own, and shown only to the phone and the hub's token", async () => {
  const { app, upload } = await appWith();
  const stl = (await upload(binaryStl(), "hook.stl")).json().model.id as string;
  const bambu = (await upload(makeZip(bambuParts()), "clip.3mf")).json().model.id as string;
  const send = (id: string, body: Buffer, type = "image/png") => app.inject({ method: "POST", url: `/model-library/${id}/picture`, cookies: phone, headers: { "content-type": type }, payload: body });
  assert.equal((await app.inject({ method: "GET", url: `/model-library/${stl}/picture`, cookies: phone })).statusCode, 404);
  for (const bad of [Buffer.from("<svg onload='x()'/>"), tinyPng(1024, 1024)]) {
    const reply = await send(stl, bad);
    assert.deepEqual([reply.statusCode, reply.json()], [400, libraryThumbShape]);
  }
  assert.ok([400, 415].includes((await send(stl, tinyPng(64, 64), "image/svg+xml")).statusCode));
  assert.equal((await send(stl, Buffer.concat([tinyPng(), Buffer.alloc(700 * 1024)]))).statusCode, 413);
  assert.deepEqual((await send(stl, tinyPng(256, 256))).json(), { kept: true });
  const shown = await app.inject({ method: "GET", url: `/model-library/${stl}/picture`, cookies: phone });
  assert.deepEqual([shown.statusCode, shown.headers["content-type"], shown.headers["x-content-type-options"], shown.rawPayload.equals(tinyPng(256, 256))], [200, "image/png", "nosniff", true]);
  assert.equal((await app.inject({ method: "GET", url: `/model-library/${stl}/picture`, headers: wall })).statusCode, 401);
  const has = await send(bambu, tinyPng(64, 64));
  assert.deepEqual([has.statusCode, has.json()], [409, libraryHasPicture]);
  assert.deepEqual((await send("ffffffff", tinyPng(64, 64))).json(), libraryNoSuch);
  await app.close();
});

test("a model can be tied to the found model it came from, which fills in its author, licence and source from the hub's own search, never from what the phone sends", async () => {
  const { app, upload } = await appWith({ MODELS: "on" });
  const id = (await upload(binaryStl(), "download.stl")).json().model.id as string;
  for (const bad of [{}, { title: "" }, { ref: 7 }, { ref: "Printables 101" }, { title: "x", author: "me" }, { licence: "CC0" }]) {
    const reply = await app.inject({ method: "PUT", url: `/model-library/${id}/details`, cookies: phone, payload: bad });
    assert.deepEqual([reply.statusCode, reply.json()], [400, libraryDetailsShape], JSON.stringify(bad));
  }
  await app.inject({ method: "POST", url: "/models/search", cookies: phone, payload: { query: "cable clip" } });
  const tied = (await app.inject({ method: "PUT", url: `/model-library/${id}/details`, cookies: phone, payload: { ref: "printables-101" } })).json().model;
  assert.deepEqual([tied.title, tied.author, tied.licence, tied.source, tied.ref, tied.origin], ["Cable clip v3", "maker_one", "CC BY-NC", "https://www.printables.com/model/101-cable-clip-v3", "printables-101", "found"]);
  const renamed = (await app.inject({ method: "PUT", url: `/model-library/${id}/details`, cookies: phone, payload: { title: "Desk clip" } })).json().model;
  assert.deepEqual([renamed.title, renamed.author, renamed.licence], ["Desk clip", "maker_one", "CC BY-NC"]);
  const own = (await app.inject({ method: "PUT", url: `/model-library/${id}/details`, cookies: phone, payload: { ref: null } })).json().model;
  assert.deepEqual([own.title, own.author, own.licence, own.source, own.ref, own.origin], ["Desk clip", null, ownLicence, null, null, "own"]);
  assert.deepEqual((await app.inject({ method: "PUT", url: "/model-library/ffffffff/details", cookies: phone, payload: { title: "x" } })).json(), libraryNoSuch);
  const off = await appWith();
  const other = (await off.upload(binaryStl(), "download.stl")).json().model.id as string;
  const refused = await off.app.inject({ method: "PUT", url: `/model-library/${other}/details`, cookies: phone, payload: { ref: "printables-101" } });
  assert.deepEqual([refused.statusCode, refused.json()], [409, libraryNotFound]);
  await Promise.all([app.close(), off.app.close()]);
});

test("a damaged list is said to be damaged, not to have missed one read, and a new file isn't taken while it is", async () => {
  const { app, upload, dir } = await appWith();
  await upload(binaryStl(), "cable-clip.stl");
  await writeFile(join(dir, libraryFolder, "library.json"), "{");
  const fresh = await appWith({}, undefined, undefined, dir);
  const read = await fresh.app.inject({ url: "/model-library", cookies: phone });
  assert.deepEqual([read.statusCode, read.json()], [500, { error: libraryBroken }]);
  const sent = await fresh.upload(binaryStl(2), "hook.stl");
  assert.deepEqual([sent.statusCode, sent.json()], [409, { error: libraryBroken }]);
  assert.equal(await readFile(join(dir, libraryFolder, "library.json"), "utf8"), "{");
  await Promise.all([app.close(), fresh.app.close()]);
});

test("a model that can't be renamed, deleted or added because the hub can't save says so in plain words, and is still there after", async () => {
  const { app, upload, dir } = await appWith();
  const id = (await upload(binaryStl(), "cable-clip.stl")).json().model.id as string;
  const list = join(dir, libraryFolder, "library.json");
  await rename(list, `${list}.aside`);
  await mkdir(join(list, "in-the-way"), { recursive: true });
  for (const asked of [{ method: "PUT", url: `/model-library/${id}/details`, payload: { title: "Desk clip" } }, { method: "DELETE", url: `/model-library/${id}` }] as const) {
    const reply = await app.inject({ ...asked, cookies: phone });
    assert.deepEqual([reply.statusCode, reply.json()], [500, libraryNotSaved], asked.method);
  }
  const sent = await upload(binaryStl(2), "hook.stl");
  assert.deepEqual([sent.statusCode, sent.json()], [500, libraryNotSaved]);
  await rm(list, { recursive: true });
  await rename(`${list}.aside`, list);
  const models = (await app.inject({ method: "GET", url: "/model-library", cookies: phone })).json().models as { id: string; title: string }[];
  assert.deepEqual(models.map((model) => [model.id, model.title]), [[id, "cable-clip"]]);
  await app.close();
});

test("the wall's model page shows the model Jarvis or the phone picked, and is only turned while it's open", async () => {
  const { app, upload } = await appWith();
  const id = (await upload(makeZip(bambuParts()), "clip.3mf")).json().model.id as string;
  await upload(binaryStl(), "hook.stl");
  await app.inject({ method: "PUT", url: `/model-library/${id}/details`, cookies: phone, payload: { title: "Cable clip" } });
  for (const bad of [{}, { model: 7 }, { model: "Has Spaces" }]) assert.deepEqual((await app.inject({ method: "POST", url: "/model-library/shown", headers: jarvis, payload: bad })).json(), libraryShownShape);
  assert.deepEqual((await app.inject({ method: "POST", url: "/model-library/shown", headers: jarvis, payload: { model: "printables-999" } })).json(), libraryNoSuch);
  const turnedEarly = await app.inject({ method: "POST", url: "/model-library/view", headers: jarvis, payload: { step: "left" } });
  assert.deepEqual([turnedEarly.statusCode, turnedEarly.json()], [409, libraryNotOpen]);
  assert.deepEqual((await app.inject({ method: "POST", url: "/model-library/shown", headers: jarvis, payload: { model: id } })).json(), { shown: { id, title: "Cable clip", author: null, licence: ownLicence } });
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: jarvis, payload: { page: "model", by: "words" } })).statusCode, 200);
  const page = (await app.inject({ method: "GET", url: "/wall/pages/model", headers: wall })).json().details;
  assert.deepEqual([page.kind, page.model.id, page.model.title, page.model.licence, page.model.plates, page.model.picture, page.view.yaw, page.view.plate], ["model", id, "Cable clip", ownLicence, [1, 2], true, 35, null]);
  assert.equal((await app.inject({ method: "GET", url: "/wall/pages/model", headers: jarvis })).statusCode, 403);
  for (const bad of [{}, { step: "sideways" }, { step: "left", by: 900 }]) assert.deepEqual((await app.inject({ method: "POST", url: "/model-library/view", headers: jarvis, payload: bad })).json(), libraryStepShape);
  const turned = (await app.inject({ method: "POST", url: "/model-library/view", headers: jarvis, payload: { step: "round" } })).json();
  assert.deepEqual([turned.view.yaw, turned.plates], [215, 2]);
  assert.equal((await app.inject({ method: "POST", url: "/model-library/view", cookies: phone, payload: { step: "plate" } })).json().view.plate, 2);
  const after = (await app.inject({ method: "GET", url: "/wall/pages/model", headers: wall })).json().details;
  assert.deepEqual([after.view.yaw, after.view.plate, after.view.rev > page.view.rev], [215, 2, true]);
  assert.equal((await app.inject({ method: "DELETE", url: `/model-library/${id}`, cookies: phone })).statusCode, 200);
  assert.equal((await app.inject({ method: "GET", url: "/wall/pages/model", headers: wall })).json().details.model.title, "hook", "with that one gone the page falls back to the newest");
  await app.close();
});

test("in guest mode the library is hidden and nothing is kept, changed, drawn or turned; locked down every route is a 423", async () => {
  const { app, modes, lockdown, upload } = await appWith();
  const id = (await upload(makeZip(bambuParts()), "clip.3mf")).json().model.id as string;
  await modes.set({ mode: "guest", until: null, by: "phone" }, new Date());
  assert.deepEqual((await app.inject({ method: "GET", url: "/model-library", cookies: phone })).json(), { guest: true, models: [], room: null, mostFileBytes: 100 * 1024 * 1024 });
  const kept = await upload(binaryStl(), "guest.stl");
  assert.deepEqual([kept.statusCode, kept.json()], [409, libraryGuest]);
  for (const [method, url, headers, payload] of [["PUT", `/model-library/${id}/details`, hub, { title: "x" }], ["DELETE", `/model-library/${id}`, hub, undefined], ["GET", `/model-library/${id}/picture`, hub, undefined], ["GET", `/model-library/${id}/plates/1`, wall, undefined], ["GET", `/model-library/${id}/mesh/first`, wall, undefined], ["GET", `/model-library/${id}/file`, hub, undefined], ["POST", "/model-library/shown", jarvis, { model: id }], ["POST", "/model-library/view", jarvis, { step: "left" }]] as const) {
    const reply = await app.inject({ method, url, headers, ...(payload === undefined ? {} : { payload }) });
    assert.deepEqual([reply.statusCode, reply.json()], [409, libraryGuest], `${method} ${url}`);
  }
  assert.ok(!(await app.inject({ method: "GET", url: "/wall/pages/model", headers: wall })).body.includes("clip"));
  await modes.set({ mode: "normal", until: null, by: "phone" }, new Date());
  assert.equal((await app.inject({ method: "GET", url: "/model-library", cookies: phone })).json().models.length, 1);
  await lockdown.lock("phone", new Date());
  for (const [method, url, headers] of [["GET", "/model-library", hub], ["PUT", `/model-library/${id}/details`, hub], ["DELETE", `/model-library/${id}`, hub], ["GET", `/model-library/${id}/picture`, hub], ["GET", `/model-library/${id}/plates/1`, wall], ["GET", `/model-library/${id}/mesh/first`, wall], ["GET", `/model-library/${id}/file`, wall], ["POST", "/model-library/shown", jarvis], ["POST", "/model-library/view", jarvis]] as const) {
    const reply = await app.inject({ method, url, headers });
    assert.equal(reply.statusCode, 423, `${method} ${url}`);
    if (headers !== wall) assert.deepEqual(reply.json(), libraryLocked);
  }
  const locked = await upload(binaryStl(), "locked.stl");
  assert.deepEqual([locked.statusCode, locked.json()], [423, libraryLocked]);
  await app.close();
});

test("a full library refuses the next upload before reading it, in one plain line, and Forget on the privacy page empties it", async () => {
  const { app, upload } = await appWith({ PRIVACY: "on", PRIVACY_FORGET: "on" }, binaryStl().length);
  assert.equal((await upload(binaryStl(), "one.stl")).statusCode, 201);
  const full = await upload(binaryStl(), "two.stl");
  assert.deepEqual([full.statusCode, full.json()], [409, { error: libraryFullSays }]);
  const row = (await app.inject({ method: "GET", url: "/privacy", cookies: phone })).json().stores.find((one: { id: string }) => one.id === "model-library");
  assert.deepEqual([row.title, row.items], ["Your 3D models", 1]);
  await app.close();
});

test("a sliced file that reaches the library is handed to the printer's files while the printer is switched on, and only a sliced one; with the printer off it just stays in the library", async () => {
  const rig = printerRig("developer", { dir: await mkdtemp(join(tmpdir(), "library-printer-")) });
  const { app, upload } = await appWith(rigEnv, undefined, rig.parts);
  const plain = await upload(makeZip(bambuParts()), "Cable clip.3mf");
  assert.deepEqual([plain.statusCode, plain.json().model.sliced, plain.json().printer], [201, false, undefined]);
  const bytes = slicedOf([{ plate: 1 }, { plate: 2 }]);
  const sliced = await upload(bytes, "Hallway hook.gcode.3mf", { cookies: phone }, { "shared-from": "share" });
  assert.deepEqual([sliced.statusCode, sliced.json().model.sliced, sliced.json().model.origin, sliced.json().printer], [201, true, "shared", { ready: true }], sliced.body);
  const files = await rig.parts.files.list();
  assert.deepEqual(files.map((file) => [file.title, file.bytes, file.plates.map((plate) => plate.plate)]), [["Hallway hook", bytes.length, [1, 2]]]);
  assert.equal((await app.inject({ method: "GET", url: "/model-library", cookies: phone })).json().models.length, 2);
  const other = await upload(slicedOf([{ plate: 1, model: "C12" }]), "Bracket.gcode.3mf", { cookies: phone }, { "shared-from": "share" });
  assert.deepEqual([other.statusCode, other.json().model.sliced, other.json().printer], [201, true, { ready: false, line: slicedLines["other printer"] }], "kept as a model, with the printer side's own reason");
  const byToken = await upload(slicedOf([{ plate: 1 }]), "Planted.gcode.3mf", { headers: hub });
  assert.deepEqual([byToken.statusCode, byToken.json().model.sliced, byToken.json().printer], [201, true, { ready: false, line: notFromPhoneLine }], byToken.body);
  assert.deepEqual((await rig.parts.files.list()).map((file) => file.title), ["Hallway hook"], "the hub's token keeps a sliced file in the library but never puts one in the printer's list");
  await app.close();
  const off = await appWith();
  const kept = await off.upload(bytes, "Hallway hook.gcode.3mf");
  assert.deepEqual([kept.statusCode, kept.json().model.sliced, kept.json().printer], [201, true, { ready: false, line: noPrinterLine }]);
  assert.equal((await rig.parts.files.list()).length, 1);
  await off.app.close();
});
