import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { testPhone, testSessions } from "../auth/test-phone.js";
import { readConfig } from "../../config.js";
import type { Lockdown } from "../lockdown/lockdown.js";
import { createModes } from "../modes/modes.js";
import type { Notification } from "../notify/notifier.js";
import { openCards, openSheets } from "../opens/ids.js";
import { printerFromPhone, printerGuest, printerLocked, printerOff } from "./routes.js";
import { liveRig, rigEnv } from "./test-rig.js";
import { printerDir } from "./setup.js";
import { noSuchTask, upkeepNotKept } from "./upkeep-routes.js";
import { upkeepFileName } from "./upkeep.js";
import { intervalsNote, upkeepTasks } from "./upkeep-tasks.js";

const fewest = { LOGIN_SESSIONS: "on", API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123", PRIVACY: "on", PRIVACY_FORGET: "on" };
const hub = { authorization: `Bearer ${fewest.API_TOKEN}` };
const jarvis = { authorization: `Bearer ${fewest.JARVIS_API_TOKEN}` };
const wall = { cookie: `wall_token=${fewest.WALL_TOKEN}` };
const phone = testPhone;
const own = { origin: "https://hub.home", "sec-fetch-site": "same-origin" };
const day = 24 * 60 * 60_000;

async function hubWith(lockdown?: Lockdown) {
  const pings: Notification[] = [];
  const clock = { now: Date.parse("2026-12-30T10:00:00.000Z") };
  const dir = await mkdtemp(join(tmpdir(), "upkeep-app-"));
  const rig = await liveRig("developer", { dir, clock, send: async (note) => void pings.push(note) });
  const config = readConfig({ ...fewest, ...rigEnv, ...(lockdown === undefined ? {} : { LOCKDOWN: "on" }) });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date(clock.now));
  const app = await buildApp({ logger: false, loginSessions: testSessions(), config, modes, printer: rig.parts, ...(lockdown === undefined ? {} : { lockdown }) });
  const tap = (url: string) => app.inject({ method: "POST", url, headers: own, cookies: phone, payload: {} });
  const pass = async (ms: number) => {
    clock.now += ms - 1000;
    await rig.tick(1000);
    await rig.parts.upkeep.settled();
  };
  return { app, rig, tap, pass, pings, clock, dir };
}

test("the upkeep list comes with the printer's switch: every job fine at first, due as days pass, pinged once, in the card's brief for Jarvis, and Done and Snooze from the phone", async () => {
  const { app, tap, pass, pings } = await hubWith();
  const first = (await app.inject({ url: "/printer/upkeep", cookies: phone })).json();
  assert.deepEqual([first.hours, first.checked, first.note, first.tasks.length], [0, false, intervalsNote, upkeepTasks.length]);
  assert.ok(first.tasks.every((task: { state: string }) => task.state === "fine" || task.state === "when needed"));
  assert.deepEqual((await app.inject({ url: "/printer", headers: jarvis })).json().upkeep, { due: [], soon: [] });
  await pass(6 * day);
  assert.deepEqual([(await app.inject({ url: "/printer", headers: hub })).json().upkeep, pings.length], [{ due: [], soon: ["Check the fans for dust and strings"] }, 0]);
  await pass(day);
  const due = (await app.inject({ url: "/printer/upkeep", headers: jarvis })).json();
  assert.deepEqual([due.tasks[0].id, due.tasks[0].state, due.tasks[0].daysLeft, due.tasks[0].steps.length > 2], ["fans", "due", 0, true]);
  assert.deepEqual(pings.map((note) => note.message), ["Check the fans for dust and strings is due. The steps are on the Workshop page."]);
  await pass(day);
  assert.equal(pings.length, 1);
  const snoozed = await tap("/printer/upkeep/fans/snooze");
  assert.deepEqual([snoozed.statusCode, typeof snoozed.json().task.snoozedUntil, snoozed.json().upkeep.tasks.length], [200, "string", upkeepTasks.length]);
  assert.deepEqual((await app.inject({ url: "/printer", headers: jarvis })).json().upkeep, { due: [], soon: [] });
  const done = await tap("/printer/upkeep/fans/done");
  assert.deepEqual([done.statusCode, done.json().task.state, done.json().task.doneHours, done.json().task.snoozedUntil], [200, "fine", 0, null]);
  for (const id of ["nothing", "FANS", "x".repeat(21), "fans%2F..", "__proto__"]) for (const what of ["done", "snooze"]) assert.deepEqual([(await tap(`/printer/upkeep/${id}/${what}`)).statusCode, (await tap(`/printer/upkeep/${id}/${what}`)).json()], [404, noSuchTask], id);
  const privacy = (await app.inject({ url: "/privacy", headers: hub })).json();
  assert.ok(JSON.stringify(privacy).includes('"printer-upkeep"'), "listed on the privacy page");
  assert.ok(openCards.includes("upkeep-card") && openSheets.includes("upkeep-sheet"));
  await app.close();
});

test("anyone the printer's reads allow may read the upkeep; only the phone's own login marks a job; guests see none of it and a lockdown shuts it", async () => {
  const state = { locked: false };
  const lockdown = { load: async () => {}, locked: () => state.locked, view: () => ({ locked: state.locked }), lock: async () => ({}), undo: async () => ({}) } as unknown as Lockdown;
  const { app, tap, rig } = await hubWith(lockdown);
  for (const headers of [hub, jarvis]) assert.equal((await app.inject({ url: "/printer/upkeep", headers })).statusCode, 200);
  assert.equal((await app.inject({ url: "/printer/upkeep", headers: wall })).statusCode, 401, "never the wall's token");
  assert.equal((await app.inject({ url: "/printer/upkeep" })).statusCode, 401);
  for (const what of ["done", "snooze"]) {
    for (const headers of [hub, jarvis]) assert.deepEqual([(await app.inject({ method: "POST", url: `/printer/upkeep/fans/${what}`, headers, payload: {} })).statusCode, (await app.inject({ method: "POST", url: `/printer/upkeep/fans/${what}`, headers, payload: {} })).json()], [403, printerFromPhone]);
    assert.equal((await app.inject({ method: "POST", url: `/printer/upkeep/fans/${what}`, cookies: phone, payload: {} })).statusCode, 403, "the login from another page");
  }
  assert.equal((await app.inject({ method: "POST", url: "/mode", headers: hub, payload: { mode: "guest", by: "phone" } })).json().mode, "guest");
  const guest = (await app.inject({ url: "/printer/upkeep", cookies: phone })).json();
  assert.deepEqual([guest.guest, guest.tasks, guest.hours], [true, [], 0]);
  assert.equal((await app.inject({ url: "/printer", cookies: phone })).json().upkeep, null);
  for (const what of ["done", "snooze"]) assert.deepEqual([(await tap(`/printer/upkeep/fans/${what}`)).statusCode, (await tap(`/printer/upkeep/fans/${what}`)).json()], [409, printerGuest]);
  assert.equal((await app.inject({ method: "POST", url: "/mode", headers: hub, payload: { mode: "normal", by: "phone" } })).json().mode, "normal");
  state.locked = true;
  assert.deepEqual([(await app.inject({ url: "/printer/upkeep", cookies: phone })).statusCode, (await app.inject({ url: "/printer/upkeep", cookies: phone })).json()], [423, printerLocked]);
  for (const what of ["done", "snooze"]) assert.equal((await tap(`/printer/upkeep/fans/${what}`)).statusCode, 423);
  assert.equal(rig.parts.upkeep.view().tasks.find((task) => task.id === "fans")?.doneAt, null, "nothing was marked by any of that");
  await app.close();

  const off = await buildApp({ logger: false, loginSessions: testSessions(), config: readConfig(fewest) });
  assert.deepEqual([(await off.inject({ url: "/printer/upkeep", headers: hub })).statusCode, (await off.inject({ url: "/printer/upkeep", headers: hub })).json()], [404, printerOff]);
  assert.equal((await off.inject({ method: "POST", url: "/printer/upkeep/fans/done", headers: own, cookies: phone, payload: {} })).statusCode, 404);
  await off.close();
});

test("a job marked while the hub can't save says so, not that there's no such job", async () => {
  const { app, tap, dir } = await hubWith();
  const file = join(printerDir(dir), upkeepFileName);
  await rm(file, { force: true });
  await mkdir(file);
  const done = await tap("/printer/upkeep/fans/done");
  assert.deepEqual([done.statusCode, done.json()], [500, upkeepNotKept]);
  assert.equal((await app.inject({ url: "/printer/upkeep", cookies: phone })).json().tasks[0].doneAt, null, "and it isn't shown as done");
  assert.deepEqual((await tap("/printer/upkeep/nonsense/done")).json(), noSuchTask);
  await app.close();
});
