import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { testPhone, testSessions } from "../auth/test-phone.js";
import { readConfig } from "../../config.js";
import type { Lockdown } from "../lockdown/lockdown.js";
import { createModes } from "../modes/modes.js";
import { printerFromPhone, printerOff } from "../printer/routes.js";
import { liveRig, rigEnv, type PrinterRig } from "../printer/test-rig.js";
import { filamentWantedFile } from "./deals.js";
import { filamentBoxShape, filamentCallers, filamentCountShape, filamentGuest, filamentLocked, filamentNoPrint, filamentNoSuch, filamentOnShape, filamentShape } from "./routes.js";

const fewest = { LOGIN_SESSIONS: "on", API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123", PRIVACY: "on", PRIVACY_FORGET: "on" };
const hub = { authorization: `Bearer ${fewest.API_TOKEN}` };
const jarvis = { authorization: `Bearer ${fewest.JARVIS_API_TOKEN}` };
const wall = { cookie: `wall_token=${fewest.WALL_TOKEN}` };
const phone = testPhone;
const own = { origin: "https://hub.home", "sec-fetch-site": "same-origin" };
const white = { type: "PLA", colour: { name: "White", hex: "#ffffff" }, brand: "Bambu Basic", pricePence: 1800, bought: null, shop: null, gramsNew: 1000, gramsLeft: 200 };

async function hubWith(more: { on?: boolean; lockdown?: Lockdown } = {}) {
  const dir = await mkdtemp(join(tmpdir(), "filament-app-"));
  const rig = await liveRig("cloud", { dir });
  const config = readConfig({ ...fewest, ...(more.on === false ? {} : rigEnv), ...(more.lockdown === undefined ? {} : { LOCKDOWN: "on" }) });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date("2026-12-30T10:00:00.000Z"));
  const app = await buildApp({ logger: false, loginSessions: testSessions(), config, modes, filamentDir: dir, filamentDealsDir: dir, ...(more.on === false ? {} : { printer: rig.parts }), ...(more.lockdown === undefined ? {} : { lockdown: more.lockdown }) });
  const tap = (method: "POST" | "PUT" | "DELETE", url: string, payload?: object) => app.inject({ method, url, headers: own, cookies: phone, ...(payload === undefined ? {} : { payload }) });
  return { app, rig, tap, dir };
}

async function printOn(rig: PrinterRig, name: string): Promise<void> {
  rig.standIn.startPrint(name, "finish", 3);
  do await rig.tick(5_000);
  while (rig.standIn.step());
  for (let index = 0; index < 3; index++) await rig.tick(1000);
  await rig.parts.prints.settled();
  await rig.tick(1000);
}

const changes: ["POST" | "PUT" | "DELETE", string, object | undefined][] = [["POST", "/filament/spools", white], ["PUT", "/filament/spools/00000001", white], ["DELETE", "/filament/spools/00000001", undefined], ["POST", "/filament/spools/00000001/on", { on: "external" }], ["POST", "/filament/spools/00000001/box", { boxed: true }], ["POST", "/filament/prints/0123456789ab/spool", { spool: null }]];

test("with the printer switched off the filament stock is a plain 404, and it isn't on the privacy page", async () => {
  const { app, tap } = await hubWith({ on: false });
  assert.deepEqual([(await app.inject({ url: "/filament", cookies: phone })).statusCode, (await app.inject({ url: "/filament", cookies: phone })).json()], [404, printerOff]);
  for (const [method, url, payload] of changes) assert.equal((await tap(method, url, payload)).statusCode, 404, url);
  assert.ok(!(await app.inject({ url: "/privacy", cookies: phone })).json().stores.some((row: { id: string }) => row.id === "filament"));
});

test("the stock is read by the phone, the hub and Jarvis, never the wall or no one, and changed only by the phone's own tap", async () => {
  const { app, tap } = await hubWith();
  for (const headers of [hub, jarvis]) assert.equal((await app.inject({ url: "/filament", headers })).statusCode, 200);
  assert.deepEqual([(await app.inject({ url: "/filament", headers: wall })).statusCode, (await app.inject({ url: "/filament" })).statusCode], [401, 401]);
  assert.match(filamentCallers.error, /never by the wall/);
  for (const [method, url, payload] of changes) {
    for (const headers of [hub, jarvis]) assert.deepEqual([(await app.inject({ method, url, headers, ...(payload === undefined ? {} : { payload }) })).statusCode, (await app.inject({ method, url, headers, ...(payload === undefined ? {} : { payload }) })).json()], [403, printerFromPhone], `${method} ${url}`);
    assert.equal((await app.inject({ method, url, cookies: phone, ...(payload === undefined ? {} : { payload }) })).statusCode, 403, "the phone's login from another page");
  }
  const made = await tap("POST", "/filament/spools", white);
  assert.deepEqual([made.statusCode, made.json().spool.colour, made.json().spool.boxed, made.json().filament.spools.length], [201, { name: "White", hex: "#FFFFFF" }, true, 1]);
  const id = made.json().spool.id as string;
  assert.deepEqual([(await tap("POST", "/filament/spools", { ...white, gramsLeft: 2000 })).statusCode, (await tap("POST", "/filament/spools", { ...white, gramsLeft: 2000 })).json()], [400, filamentShape]);
  assert.deepEqual([(await tap("POST", `/filament/spools/${id}/on`, { on: "printer" })).json(), (await tap("POST", `/filament/spools/${id}/box`, { boxed: "yes" })).json(), (await tap("PUT", "/filament/spools/0000000f", white)).json()], [filamentOnShape, filamentBoxShape, filamentNoSuch]);
  const on = await tap("POST", `/filament/spools/${id}/on`, { on: "external" });
  assert.deepEqual([on.statusCode, on.json().spool.on, on.json().spool.boxed, on.json().filament.positions[0].spool], [200, "external", false, id]);
  const read = (await app.inject({ url: "/filament", headers: jarvis })).json();
  assert.deepEqual([read.spools[0].gramsLeft, read.spools[0].perKg, read.spools[0].outMinutes, read.box.state, read.types, read.lowGrams, read.deals], [200, 18, 0, "no sensor", [{ type: "PLA", grams: 200, spools: 1, low: true, guide: 18, guideFrom: "paid", watched: true }], 250, true]);
  assert.equal((await tap("PUT", `/filament/spools/${id}`, { ...white, gramsLeft: 150 })).json().spool.uses[0].why, "by hand");
  const { gramsLeft: _left, ...rest } = white;
  assert.deepEqual((await tap("PUT", `/filament/spools/${id}`, { ...rest, pricePence: 1500 })).json().spool.gramsLeft, 150, "a change that doesn't send the grams keeps the count");
  assert.deepEqual([(await tap("POST", "/filament/prints/0123456789ab/spool", { spool: "x" })).json(), (await tap("POST", "/filament/prints/0123456789ab/spool", { spool: id })).json()], [filamentCountShape, filamentNoPrint]);
  assert.ok((await app.inject({ url: "/privacy", cookies: phone })).json().stores.some((row: { id: string; items: number }) => row.id === "filament" && row.items === 1));
  assert.equal((await tap("DELETE", `/filament/spools/${id}`)).statusCode, 200);
  assert.deepEqual((await app.inject({ url: "/filament", cookies: phone })).json().spools, []);
});

test("a print the hub didn't slice has no known grams: the loaded spool is left alone and its history says so, and running low writes the deal watcher's file", async () => {
  const { app, rig, tap, dir } = await hubWith();
  const id = (await tap("POST", "/filament/spools", white)).json().spool.id as string;
  await tap("POST", `/filament/spools/${id}/on`, { on: "external" });
  await printOn(rig, "hallway-hook");
  let spool = (await app.inject({ url: "/filament", cookies: phone })).json().spools[0];
  for (let tries = 0; tries < 100 && spool.uses.length === 0; tries++) {
    await new Promise((resolve) => setTimeout(resolve, 10));
    spool = (await app.inject({ url: "/filament", cookies: phone })).json().spools[0];
  }
  assert.deepEqual([spool.gramsLeft, spool.uses.map((use: { why: string; grams: number | null }) => [use.why, use.grams])], [200, [["not known", null]]]);
  assert.equal((await app.inject({ url: "/printer/prints", cookies: phone })).json().prints[0].cost, null);
  assert.deepEqual(JSON.parse(await readFile(join(dir, filamentWantedFile), "utf8")).searches.map((one: { id: string; switch: string; guidePrice: number }) => [one.id, one.switch, one.guidePrice]), [["filament-pla", "off", 18]]);
});

test("in guest mode the stock reads blank and nothing changes; in a lockdown it isn't read at all; Forget empties it", async () => {
  const { app, tap } = await hubWith();
  const id = (await tap("POST", "/filament/spools", white)).json().spool.id as string;
  assert.equal((await app.inject({ method: "POST", url: "/mode", headers: hub, payload: { mode: "guest", by: "phone" } })).json().mode, "guest");
  const blank = (await app.inject({ url: "/filament", headers: jarvis })).json();
  assert.deepEqual([blank.guest, blank.spools, blank.positions, blank.box, blank.types], [true, [], [], null, []]);
  for (const [method, url, payload] of changes) assert.deepEqual([(await tap(method, url.replace("00000001", id), payload)).statusCode, (await tap(method, url.replace("00000001", id), payload)).json()], [409, filamentGuest], url);
  assert.equal((await app.inject({ method: "POST", url: "/mode", headers: hub, payload: { mode: "normal", by: "phone" } })).json().mode, "normal");
  assert.equal((await app.inject({ url: "/filament", cookies: phone })).json().spools.length, 1);
  const forgot = await app.inject({ method: "POST", url: "/privacy/filament/forget", headers: own, cookies: phone, payload: { yes: "filament" } });
  assert.equal(forgot.statusCode, 200, forgot.body);
  assert.deepEqual((await app.inject({ url: "/filament", cookies: phone })).json().spools, []);

  let locked = true;
  const lockdown = { load: async () => {}, locked: () => locked, view: () => ({ locked }), lock: async () => ({}), undo: async () => ({}) } as unknown as Lockdown;
  const shut = await hubWith({ lockdown });
  assert.deepEqual([(await shut.app.inject({ url: "/filament", cookies: phone })).statusCode, (await shut.app.inject({ url: "/filament", cookies: phone })).json()], [423, filamentLocked]);
  for (const [method, url, payload] of changes) assert.equal((await shut.tap(method, url, payload)).statusCode, 423, url);
  locked = false;
  assert.equal((await shut.app.inject({ url: "/filament", cookies: phone })).statusCode, 200);
});
