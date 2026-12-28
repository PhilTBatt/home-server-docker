import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, readFile, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { testPhone, testSessions } from "../auth/test-phone.js";
import { readConfig } from "../../config.js";
import type { Lockdown } from "../lockdown/lockdown.js";
import { createModes } from "../modes/modes.js";
import { openSheets } from "../opens/ids.js";
import { isJpeg } from "./camera.js";
import { cameraPictures } from "./fixtures.js";
import { historyName } from "./history.js";
import { filesDamaged, manifestName } from "./prints.js";
import { printerDir } from "./setup.js";
import { slicedOf } from "./test-files.js";
import { upkeepDamaged } from "./upkeep-routes.js";
import { upkeepFileName } from "./upkeep.js";
import { afterWrong, cameraCallers, noSuchPrint, printerGuest, printerLocked, printerOff } from "./routes.js";
import { liveRig, rigEnv, type PrinterRig } from "./test-rig.js";

const fewest = { LOGIN_SESSIONS: "on", API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123" };
const hub = { authorization: `Bearer ${fewest.API_TOKEN}` };
const jarvis = { authorization: `Bearer ${fewest.JARVIS_API_TOKEN}` };
const wall = { cookie: `wall_token=${fewest.WALL_TOKEN}` };
const phone = testPhone;

async function hubWith(more: { lockdown?: Lockdown; on?: boolean } = {}) {
  const rig = await liveRig("cloud", { dir: await mkdtemp(join(tmpdir(), "history-app-")) });
  const config = readConfig({ ...fewest, ...(more.on === false ? {} : rigEnv), PRIVACY: "on", ...(more.lockdown === undefined ? {} : { LOCKDOWN: "on" }) });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date("2026-12-30T10:00:00.000Z"));
  const app = await buildApp({ logger: false, loginSessions: testSessions(), config, modes, ...(more.on === false ? {} : { printer: rig.parts }), ...(more.lockdown === undefined ? {} : { lockdown: more.lockdown }) });
  return { app, rig };
}

async function printOn(rig: PrinterRig, name: string, kind: "finish" | "fail" = "finish"): Promise<void> {
  rig.standIn.startPrint(name, kind, 3);
  do {
    rig.standIn.cameraFrame();
    await rig.tick(5_000);
  } while (rig.standIn.step());
  rig.standIn.cameraFrame();
  await rig.tick(1000);
  await rig.tick(1000);
  await rig.parts.prints.settled();
  await rig.tick(1000);
}

test("switched off, past prints, their pictures and the news are plain 404s", async () => {
  const { app } = await hubWith({ on: false });
  for (const url of ["/printer/prints", "/printer/prints/0123456789ab/frame", "/printer/news"]) assert.deepEqual([(await app.inject({ url, cookies: phone })).statusCode, (await app.inject({ url, cookies: phone })).json()], [404, printerOff], url);
  await app.close();
});

test("past prints are read by the phone, the hub's token and Jarvis, newest first with their times; the picture of one only by the phone's login", async () => {
  const { app, rig } = await hubWith();
  const empty = await app.inject({ url: "/printer/prints", cookies: phone });
  assert.deepEqual([empty.statusCode, empty.json().prints, empty.json().hours, empty.headers["cache-control"]], [200, [], 0, "no-store"]);
  await printOn(rig, "hallway-hook");
  await printOn(rig, "second", "fail");
  for (const who of [{ cookies: phone }, { headers: hub }, { headers: jarvis }]) {
    const reply = await app.inject({ url: "/printer/prints", ...who });
    assert.equal(reply.statusCode, 200);
    assert.deepEqual(reply.json().prints.map((one: { name: string; result: string; frame: boolean; startedClock: string; endedClock: string }) => [one.name, one.result, one.frame, /^\d\d:\d\d$/.test(one.startedClock), /^\d\d:\d\d$/.test(one.endedClock)]), [["second", "failed", true, true, true], ["hallway-hook", "finished", true, true, true]]);
  }
  assert.deepEqual([(await app.inject({ url: "/printer/prints", headers: wall })).statusCode, (await app.inject({ url: "/printer/prints" })).statusCode], [401, 401]);
  const list = (await app.inject({ url: "/printer/prints", cookies: phone })).json();
  assert.ok(list.hours >= 0 && list.prints[1].minutes >= 1);
  const id = list.prints[1].id;
  const frame = await app.inject({ url: `/printer/prints/${id}/frame`, cookies: phone });
  assert.deepEqual([frame.statusCode, frame.headers["content-type"], frame.headers["cache-control"], frame.headers["x-content-type-options"], isJpeg(frame.rawPayload)], [200, "image/jpeg", "no-store", "nosniff", true]);
  for (const headers of [hub, jarvis]) assert.deepEqual([(await app.inject({ url: `/printer/prints/${id}/frame`, headers })).statusCode, (await app.inject({ url: `/printer/prints/${id}/frame`, headers })).json()], [403, cameraCallers]);
  assert.equal((await app.inject({ url: `/printer/prints/${id}/frame`, headers: wall })).statusCode, 401);
  for (const bad of ["ffffffffffff", "..%2Fpin", "0123", "0123456789AB"]) assert.deepEqual([(await app.inject({ url: `/printer/prints/${bad}/frame`, cookies: phone })).statusCode, (await app.inject({ url: `/printer/prints/${bad}/frame`, cookies: phone })).json()], [404, noSuchPrint], bad);
  assert.equal(rig.parts.camera?.counts().opens, 2, "looking at past prints never opens the camera: only the two prints did");
  const card = (await app.inject({ url: "/printer", cookies: phone })).json();
  assert.match(card.endedClock, /^\d\d:\d\d$/);
  assert.equal(card.endedAt, list.prints[0].endedAt, "the day it ended goes with the time");
  await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "printer", by: "words" } });
  const page = (await app.inject({ url: "/wall/pages/printer", headers: wall })).json().details;
  assert.deepEqual([page.word, page.tone, page.endedClock, page.camera.last], ["Failed", "red", card.endedClock, list.prints[0].id]);
  const row = (await app.inject({ url: "/privacy", cookies: phone })).json().stores.find((one: { id: string }) => one.id === "past-prints");
  assert.deepEqual([row?.title, row?.items, row?.unit], ["Past prints", 2, "prints"]);
  assert.ok(openSheets.includes("printer-past-sheet"));
  await app.close();
});

test("news of a finished or failed print is there for Jarvis after a number, once, and after must be a number", async () => {
  const { app, rig } = await hubWith();
  const first = (await app.inject({ url: "/printer/news", headers: jarvis })).json();
  assert.deepEqual([first.news, first.quiet, typeof first.seq], [[], false, "number"]);
  await printOn(rig, "hallway-hook");
  const next = (await app.inject({ url: `/printer/news?after=${first.seq}`, headers: jarvis })).json();
  assert.deepEqual(next.news.map((one: { kind: string; name: string }) => [one.kind, one.name]), [["finished", "hallway-hook"]]);
  assert.deepEqual(Object.keys(next.news[0]).sort(), ["at", "kind", "minutes", "name", "seq"]);
  assert.deepEqual((await app.inject({ url: `/printer/news?after=${next.seq}`, headers: hub })).json().news, []);
  for (const bad of ["x", "-1", "1.5", "9".repeat(13)]) assert.deepEqual([(await app.inject({ url: `/printer/news?after=${bad}`, headers: jarvis })).statusCode, (await app.inject({ url: `/printer/news?after=${bad}`, headers: jarvis })).json()], [400, afterWrong], bad);
  assert.equal((await app.inject({ url: "/printer/news", headers: wall })).statusCode, 401);
  await app.close();
});

test("in guest mode past prints are blank, their pictures refused and no news is given; locked down it's all 423", async () => {
  const state = { locked: false };
  const lockdown = { load: async () => {}, locked: () => state.locked, view: () => ({ locked: state.locked }), lock: async () => ({}), undo: async () => ({}) } as unknown as Lockdown;
  const { app, rig } = await hubWith({ lockdown });
  const before = (await app.inject({ url: "/printer/news", headers: jarvis })).json().seq;
  await printOn(rig, "secret-print");
  const id = (await app.inject({ url: "/printer/prints", cookies: phone })).json().prints[0].id;
  assert.equal((await app.inject({ method: "POST", url: "/mode", headers: hub, payload: { mode: "guest", by: "phone" } })).json().mode, "guest");
  const guest = await app.inject({ url: "/printer/prints", cookies: phone });
  assert.deepEqual([guest.json().guest, guest.json().prints, guest.json().hours], [true, [], 0]);
  assert.ok(!guest.body.includes("secret-print"));
  assert.deepEqual((await app.inject({ url: `/printer/prints/${id}/frame`, cookies: phone })).json(), printerGuest);
  const news = await app.inject({ url: `/printer/news?after=${before}`, headers: jarvis });
  assert.deepEqual(news.json().news, []);
  assert.ok(!news.body.includes("secret-print"));
  state.locked = true;
  for (const url of ["/printer/prints", `/printer/prints/${id}/frame`, "/printer/news"]) assert.deepEqual([(await app.inject({ url, cookies: phone })).statusCode, (await app.inject({ url, cookies: phone })).json()], [423, printerLocked], url);
  await app.close();
});

test("lists that can't be read are said to be damaged, never empty; their files, timelapses and hours are left alone, and a change is refused in words", async () => {
  const data = await mkdtemp(join(tmpdir(), "history-damaged-"));
  const dir = printerDir(data);
  await mkdir(join(dir, "files"), { recursive: true });
  for (const name of [historyName, manifestName, upkeepFileName]) await writeFile(join(dir, name), "{ broken");
  const sliced = join(dir, "files", "0000beef.gcode.3mf");
  await writeFile(sliced, "one of his");
  const long = new Date("2026-01-01T00:00:00.000Z");
  await utimes(sliced, long, long);
  const rig = await liveRig("cloud", { dir: data });
  const config = readConfig({ ...fewest, ...rigEnv, PRIVACY: "on" });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date("2026-12-30T10:00:00.000Z"));
  const project = { id: "0a0b0c0d", name: "Walker", next: null, notes: "", made: "2026-12-24T10:00:00.000Z", changed: "2026-12-24T10:00:00.000Z", links: [{ kind: "print", id: "0123456789ab", name: "hallway-hook", at: "2026-12-24T10:00:00.000Z" }] };
  await writeFile(join(data, "making.json"), JSON.stringify({ v: 1, projects: [project] }));
  const app = await buildApp({ logger: false, loginSessions: testSessions(), config, modes, printer: rig.parts, makingFile: join(data, "making.json"), workshopLogDir: join(data, "log") });
  await rig.parts.lapses.layer("0123456789ab", 1, 3, { jpeg: Buffer.from(cameraPictures[0], "base64"), at: rig.now() });
  const lapse = await readdir(join(dir, "timelapses"));
  assert.equal(lapse.length, 1);
  await printOn(rig, "after");
  for (let turn = 0; turn < 20; turn++) {
    await rig.tick(100);
    await rig.parts.lapses.kept();
  }
  const read = async (url: string) => (await app.inject({ url, cookies: phone })).json();
  assert.deepEqual([(await read("/printer/prints")).damaged, (await read("/printer/files")).damaged, (await read("/printer/files")).files, (await read("/printer/upkeep")).damaged, (await read("/printer/upkeep")).hoursUnread], [true, true, [], true, true]);
  assert.deepEqual(await Promise.all([historyName, manifestName, upkeepFileName].map((name) => readFile(join(dir, name), "utf8"))), ["{ broken", "{ broken", "{ broken"]);
  assert.equal(await readFile(sliced, "utf8"), "one of his");
  assert.equal((await read("/projects/making")).projects[0].links[0].here, null, "a print in a project isn't said to have gone");
  for (const name of lapse) assert.ok((await readdir(join(dir, "timelapses"))).includes(name), "a timelapse whose print can't be looked up stays");
  const own = { origin: "https://hub.home", "sec-fetch-site": "same-origin" };
  const upload = await app.inject({ method: "POST", url: "/printer/files", headers: { ...own, "content-type": "application/octet-stream", "x-file-name": "hook.gcode.3mf" }, cookies: phone, payload: slicedOf() });
  assert.deepEqual([upload.statusCode, upload.json()], [409, { error: filesDamaged }]);
  const removed = await app.inject({ method: "DELETE", url: "/printer/files/0000beef", headers: own, cookies: phone });
  assert.deepEqual([removed.statusCode, removed.json()], [409, { error: filesDamaged }]);
  const done = await app.inject({ method: "POST", url: "/printer/upkeep/plate/done", headers: own, cookies: phone, payload: {} });
  assert.deepEqual([done.statusCode, done.json()], [409, upkeepDamaged]);
  await app.close();
});
