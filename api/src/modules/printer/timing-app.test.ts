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
import { createOfficeDays } from "../office/days.js";
import { minutesShape, quietShape } from "./control-routes.js";
import { homeAfterMinutes, printDay } from "./day.js";
import { needsDeveloper } from "./mode.js";
import type { DayFacts } from "./print-timing.js";
import { printerFromPhone, printerGuest, printerLocked } from "./routes.js";
import { liveRig, printerRig, rigEnv, worked, type PrinterRig } from "./test-rig.js";
import type { StandInMode } from "./stand-in.js";

const fewest = { LOGIN_SESSIONS: "on", API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123" };
const hub = { authorization: `Bearer ${fewest.API_TOKEN}` };
const jarvis = { authorization: `Bearer ${fewest.JARVIS_API_TOKEN}` };
const phone = testPhone;
const own = { origin: "https://hub.home", "sec-fetch-site": "same-origin" };
const day: DayFacts = { bedtimeFrom: 23 * 60, bedtimeUntil: 8 * 60 + 30, morningAt: 6 * 60 + 45, morningDays: ["tue", "thu"], out: null, officeDay: () => false };

async function hubWith(mode: StandInMode, more: { lockdown?: Lockdown; start?: string } = {}) {
  const clock = { now: Date.parse(more.start ?? "2026-12-29T19:00:00.000Z") };
  const world = { mode: "normal" };
  const rig = await liveRig(mode, { dir: await mkdtemp(join(tmpdir(), "timing-app-")), clock, mode: () => world.mode, day: () => day });
  const config = readConfig({ ...fewest, ...rigEnv, ...(more.lockdown === undefined ? {} : { LOCKDOWN: "on" }) });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date(clock.now));
  const app = await buildApp({ logger: false, loginSessions: testSessions(), config, modes, printer: rig.parts, ...(more.lockdown === undefined ? {} : { lockdown: more.lockdown }) });
  const tap = (url: string, payload: unknown = {}) => worked(rig, app.inject({ method: "POST", url, headers: own, cookies: phone, payload: payload as object }));
  return { app, rig, tap, world, clock };
}

async function printing(rig: PrinterRig): Promise<void> {
  rig.standIn.startPrint("long-part", "finish", 400);
  for (let steps = 0; steps < 8; steps++) {
    rig.standIn.step();
    await rig.tick(1000);
  }
  await rig.parts.prints.settled();
}

async function pass(rig: PrinterRig, seconds: number): Promise<void> {
  for (let passed = 0; passed < seconds; passed++) {
    if (passed % 20 === 0) rig.standIn.say({ wifi_signal: `-${40 + (passed % 7)}dBm` });
    await rig.tick(1000);
    await rig.parts.quiet?.settled();
  }
}

test("an API restart during bedtime still puts the speed back in the morning", async () => {
  const dir = await mkdtemp(join(tmpdir(), "timing-restart-"));
  const world = { mode: "normal" };
  const clock = { now: Date.parse("2026-12-29T22:00:00.000Z") };
  const rig = await liveRig("developer", { dir, clock, mode: () => world.mode });
  await printing(rig);
  await rig.parts.quiet?.set(true);
  world.mode = "bedtime";
  await pass(rig, 10);
  assert.deepEqual([speedNow(rig), rig.parts.quiet?.view().holding], ["silent", true]);
  rig.parts.stop();
  const back = printerRig("developer", { dir, clock, mode: () => world.mode });
  back.standIn.say(rig.standIn.report());
  await back.parts.ready();
  await pass(back, 60);
  assert.deepEqual([back.parts.prints.current()?.name, speedNow(back), back.parts.quiet?.view().holding, speeds(back)], ["long-part", "silent", true, 0]);
  world.mode = "normal";
  await pass(back, 10);
  assert.deepEqual([speeds(back), speedNow(back)], [1, "standard"]);
  back.parts.stop();
});

const speeds = (rig: PrinterRig) => rig.standIn.seen().commands.filter((one) => one === "print_speed").length;
const speedNow = (rig: PrinterRig) => rig.parts.watch.facts().link?.printer?.speed;

test("the phone asks when a plate would finish before it asks about the plate: the finish time, and a start time when that lands in his sleep", async () => {
  const { app } = await hubWith("developer");
  const short = (await app.inject({ url: "/printer/timing?minutes=95", cookies: phone })).json();
  assert.deepEqual({ ...short, doneAt: String(short.doneAt).slice(0, 16) }, { minutes: 95, doneAt: "2026-12-29T20:35", doneClock: "20:35", lands: "up", line: "Done about 20:35", overnight: false, suggest: null, quiet: null });
  const long = (await app.inject({ url: "/printer/timing?minutes=600", headers: jarvis })).json();
  assert.deepEqual([long.doneClock, long.lands, long.line, long.overnight, long.suggest.line], ["05:00", "asleep", "Done about 05:00, while you're asleep", true, "Start at 22:30 and it's done at 08:30, when you're up"]);
  assert.deepEqual([long.quiet.later, long.quiet.line, long.quiet.suggest.line], [true, "Done some time after 05:00, as Quiet slows it at bedtime", "Start at 08:30 and it's done at 18:30, when you're up"]);
  for (const bad of ["", "?minutes=0", "?minutes=abc", "?minutes=1.5", "?minutes=-5", "?minutes=100001", "?minutes=1e3", "?minutes=0600"]) assert.deepEqual([(await app.inject({ url: `/printer/timing${bad}`, headers: hub })).statusCode, (await app.inject({ url: `/printer/timing${bad}`, headers: hub })).json()], [400, minutesShape], bad);
  assert.equal((await app.inject({ url: "/printer/timing?minutes=95" })).statusCode, 401);
  assert.equal((await app.inject({ method: "POST", url: "/mode", headers: hub, payload: { mode: "guest", by: "phone" } })).json().mode, "guest");
  assert.deepEqual((await app.inject({ url: "/printer/timing?minutes=600", cookies: phone })).json(), printerGuest, "a guest isn't told when he sleeps");
  await app.close();
});

test("his day is read from what the hub already has: bedtime, the morning's time and days, office days, and the train windows as office hours", async () => {
  const base = { ...fewest, BEDTIME_FROM: "00:30", BEDTIME_UNTIL: "08:30", MORNING: "on", MORNING_AT: "06:45", MORNING_DAYS: "tue,thu", OFFICE_DAYS: "tue,thu" };
  const config = readConfig(base);
  const office = createOfficeDays({ settings: { days: ["tue", "thu"] }, store: { load: async () => "missing", save: async () => {} } });
  await office.load(new Date("2026-12-29T10:00:00.000Z"));
  const plain = printDay(config, office);
  assert.deepEqual([plain.bedtimeFrom, plain.bedtimeUntil, plain.morningAt, plain.morningDays, plain.out], [30, 510, 405, ["tue", "thu"], null], "no train windows, so office hours aren't guessed");
  assert.deepEqual([plain.officeDay("2026-12-29", "tue"), plain.officeDay("2026-12-30", "wed")], [true, false]);
  await office.set("tomorrow", true, new Date("2026-12-29T10:00:00.000Z"));
  assert.equal(plain.officeDay("2026-12-30", "wed"), true, "a one-off office day is an office day");
  const windows = printDay({ ...config, features: { ...config.features, trainAlerts: true }, trainAlerts: { days: ["tue", "thu"], start: 450, end: 510, reminder: 440 }, trainWatch: { change: false, home: { trains: config.trains, alerts: { days: ["tue", "thu"], start: 990, end: 1050, reminder: 980 } } } }, office);
  assert.deepEqual(windows.out, { from: 450, to: 1050 + homeAfterMinutes });
  const bare = printDay(readConfig({ ...fewest, MODES: "off" }), undefined);
  assert.deepEqual([bare.bedtimeFrom, bare.morningAt, bare.out, bare.officeDay("2026-12-29", "tue")], [null, null, null, false]);
});

test("Quiet at bedtime: in Developer Mode the hub sets silent when bedtime starts during a print and puts the speed back when it ends, and that's all it ever sends", async () => {
  const { app, rig, tap, world } = await hubWith("developer");
  assert.equal((await app.inject({ url: "/printer", cookies: phone })).json().quiet.on, false, "off until the printer has taken a speed change");
  await printing(rig);
  assert.equal((await tap("/printer/speed", { speed: "sport" })).statusCode, 200);
  await pass(rig, 5);
  const card = (await app.inject({ url: "/printer", cookies: phone })).json();
  assert.deepEqual(card.quiet, { on: true, chosen: false, can: true, why: null, holding: false }, "on by itself once the speed control is known to work");
  assert.deepEqual(JSON.parse(await readFile(join(rig.parts.printsFile, "..", "quiet.json"), "utf8")), { v: 1, on: null, worked: true, night: null });
  const before = speeds(rig);
  await pass(rig, 30);
  assert.equal(speeds(rig), before, "nothing before bedtime");
  world.mode = "bedtime";
  await pass(rig, 10);
  assert.deepEqual([speeds(rig), speedNow(rig), (await app.inject({ url: "/printer", cookies: phone })).json().quiet.holding], [before + 1, "silent", true]);
  await pass(rig, 600);
  assert.equal(speeds(rig), before + 1);
  world.mode = "normal";
  await pass(rig, 10);
  assert.deepEqual([speeds(rig), speedNow(rig), (await app.inject({ url: "/printer", cookies: phone })).json().quiet.holding], [before + 2, "sport", false]);
  await pass(rig, 60);
  const sent = rig.standIn.seen().commands.filter((one) => !["pushall", "get_version", "ledctrl"].includes(one));
  assert.deepEqual(sent, ["print_speed", "print_speed", "print_speed"], "his own change, then silent and back: never a pause, a stop or a start");
  assert.equal(rig.parts.watch.facts().link?.printer?.state, "printing");
  await app.close();
});

test("never if he changed the speed by hand in between, never when unticked, and never outside a print", async () => {
  const { app, rig, tap, world } = await hubWith("developer");
  await printing(rig);
  await tap("/printer/speed", { speed: "standard" });
  await pass(rig, 5);
  world.mode = "bedtime";
  await pass(rig, 10);
  assert.equal(speedNow(rig), "silent");
  assert.equal((await tap("/printer/speed", { speed: "ludicrous" })).statusCode, 200);
  await pass(rig, 30);
  const after = speeds(rig);
  assert.equal(speedNow(rig), "ludicrous", "the hub doesn't turn it back down");
  world.mode = "normal";
  await pass(rig, 30);
  assert.deepEqual([speeds(rig), speedNow(rig)], [after, "ludicrous"], "and puts nothing back in the morning");
  const unticked = await tap("/printer/quiet", { on: false });
  assert.deepEqual([unticked.statusCode, unticked.json().quiet.on, unticked.json().quiet.chosen], [200, false, true]);
  world.mode = "bedtime";
  await pass(rig, 30);
  assert.equal(speeds(rig), after, "unticked");
  world.mode = "normal";
  await pass(rig, 5);
  assert.equal((await tap("/printer/quiet", { on: true })).json().quiet.on, true);
  for (let more = true; more; ) more = rig.standIn.step();
  await pass(rig, 10);
  assert.equal(rig.parts.watch.facts().link?.printer?.state, "finished");
  world.mode = "bedtime";
  await pass(rig, 60);
  assert.equal(speeds(rig), after, "nothing is sent to a printer that isn't printing");
  for (const bad of [{}, { on: "yes" }, { on: true, more: 1 }]) assert.deepEqual((await tap("/printer/quiet", bad)).json(), quietShape);
  await app.close();
});

test("outside Developer Mode the printer refuses it once, the tick is greyed with the reason, and it isn't sent again", async () => {
  const { app, rig, tap, world } = await hubWith("cloud");
  await printing(rig);
  assert.equal((await tap("/printer/quiet", { on: true })).json().quiet.on, true, "he ticked it himself, so the hub may ask the printer once");
  world.mode = "bedtime";
  await pass(rig, 30);
  assert.equal(speeds(rig), 1);
  const quiet = (await app.inject({ url: "/printer", cookies: phone })).json().quiet;
  assert.deepEqual([quiet.can, quiet.why, quiet.holding], [false, needsDeveloper, false]);
  await pass(rig, 600);
  world.mode = "normal";
  await pass(rig, 30);
  world.mode = "bedtime";
  await pass(rig, 30);
  assert.equal(speeds(rig), 1, "refused once, never again on that connection");
  assert.notEqual(speedNow(rig), "silent");
  await app.close();
});

test("only the phone's own login flips the tick; guests and a lockdown change nothing", async () => {
  const state = { locked: false };
  const lockdown = { load: async () => {}, locked: () => state.locked, view: () => ({ locked: state.locked }), lock: async () => ({}), undo: async () => ({}) } as unknown as Lockdown;
  const { app, rig, tap } = await hubWith("developer", { lockdown });
  for (const headers of [hub, jarvis]) assert.deepEqual([(await app.inject({ method: "POST", url: "/printer/quiet", headers, payload: { on: true } })).statusCode, (await app.inject({ method: "POST", url: "/printer/quiet", headers, payload: { on: true } })).json()], [403, printerFromPhone]);
  assert.equal((await app.inject({ method: "POST", url: "/printer/quiet", cookies: phone, payload: { on: true } })).statusCode, 403);
  assert.equal((await app.inject({ method: "POST", url: "/mode", headers: hub, payload: { mode: "guest", by: "phone" } })).json().mode, "guest");
  assert.deepEqual([(await tap("/printer/quiet", { on: true })).statusCode, (await tap("/printer/quiet", { on: true })).json()], [409, printerGuest]);
  assert.equal((await app.inject({ url: "/printer", cookies: phone })).json().quiet, null);
  assert.equal((await app.inject({ method: "POST", url: "/mode", headers: hub, payload: { mode: "normal", by: "phone" } })).json().mode, "normal");
  state.locked = true;
  assert.deepEqual([(await tap("/printer/quiet", { on: true })).statusCode, (await tap("/printer/quiet", { on: true })).json()], [423, printerLocked]);
  assert.equal((await app.inject({ url: "/printer/timing?minutes=60", cookies: phone })).statusCode, 423);
  assert.deepEqual([rig.parts.quiet?.view().on, rig.parts.quiet?.view().chosen], [false, false]);
  await app.close();
});

test("the server gives the printer a log that holds what's said until the app's own log is there", async () => {
  const server = await readFile(new URL("../../../src/server.ts", import.meta.url), "utf8");
  assert.match(server, /createPrinterParts\(\{[^\n]*log: printerLog \}\)/);
  assert.match(server, /appReady = true;\nprinterLog\.to\(/);
});
