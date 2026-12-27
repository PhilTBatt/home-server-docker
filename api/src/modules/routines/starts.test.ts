import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import Fastify from "fastify";
import { buildApp } from "../../app.js";
import type { Caller } from "../../caller.js";
import { readConfig, switchKeys } from "../../config.js";
import { createModes } from "../modes/modes.js";
import { createOfficeDays, type OneOff } from "../office/days.js";
import { createRoutines, noOffices, notATurn, notDueNow, readRoutineFile, routineBadId, routineMissing, routineNotSaved, routineRoutes, skipShape, startNotJarvis, startOffWords, startShape, startYours, tooManySkips, turnShape, type RoutineNote } from "./routines.js";
import { dueAt, heldFor, officeFrom, readKeptStart, readSkipAsk, readStartAsk, readTurnAsk, startWindowMs, whenOf, type OfficeOn } from "./starts.js";

const friday = (clock: string) => new Date(`2026-12-18T${clock}:00.000Z`);
const id = "0a1b2c3d";

async function kept(options: { office?: (now: Date) => OfficeOn; held?: (now: Date) => string | null; note?: RoutineNote; save?: (file: string, text: string) => Promise<void> } = {}) {
  const writes: string[] = [];
  const ids = [id, "1a1b2c3d", "2a1b2c3d"];
  const routines = createRoutines({ file: "/nowhere/routines.json", makeId: () => ids.shift() ?? "ffffffff", ...options, save: async (file, text) => (await options.save?.(file, text), void writes.push(text)) });
  await routines.save({ name: "Heading out", steps: ["I'm up", "keep the trains up"] }, friday("07:00"));
  return { routines, writes };
}

test("a start is every day, weekdays or office days with a proper time, or never, and nothing else", () => {
  assert.deepEqual(readStartAsk({ days: "office", at: "08:20" }), { days: "office", at: "08:20" });
  assert.deepEqual(readStartAsk({ days: "never" }), { days: "never" });
  for (const body of [{ days: "never", at: "08:20" }, { days: "sometimes", at: "08:20" }, { days: "daily" }, { days: "daily", at: "8:20" }, { days: "daily", at: "24:00" }, { days: "daily", at: "08:60" }, { days: "daily", at: 820 }, { days: "daily", at: "08:20", steps: ["x"] }, { days: ["daily"], at: "08:20" }, null, "never", []]) assert.equal(readStartAsk(body), null, JSON.stringify(body));
  assert.deepEqual(readSkipAsk({ day: "2026-12-18", skip: true }), { day: "2026-12-18", skip: true });
  for (const body of [{ day: "2026-12-18" }, { day: "2026-02-30", skip: true }, { day: "18/12/2026", skip: true }, { day: "2026-12-18", skip: "yes" }, { day: "2026-12-18", skip: true, all: true }]) assert.equal(readSkipAsk(body), null, JSON.stringify(body));
  assert.deepEqual(readTurnAsk({ day: "2026-12-18", at: "08:20" }), { day: "2026-12-18", at: "08:20" });
  for (const body of [{ day: "2026-12-18" }, { day: "2026-13-01", at: "08:20" }, { day: "2026-12-18", at: "25:00" }]) assert.equal(readTurnAsk(body), null, JSON.stringify(body));
});

test("the file keeps each start, reads one with none as before, and is bad with a start that isn't right", () => {
  const routine = { id, name: "Heading out", steps: ["I'm up"], createdAt: "2026-12-08T12:00:00.000Z" };
  const start = { days: "daily", at: "08:20", done: "2026-12-18 07:00", skip: ["2026-12-19"] };
  assert.deepEqual(readRoutineFile(JSON.stringify({ routines: [routine, { ...routine, start }] })), [routine, { ...routine, start }]);
  assert.deepEqual(readKeptStart(start), start);
  for (const bad of [null, "daily", { ...start, days: "never" }, { ...start, at: "8:20" }, { ...start, done: "today" }, { ...start, done: undefined }, { ...start, skip: "2026-12-19" }, { ...start, skip: ["tomorrow"] }, { ...start, skip: Array(6).fill("2026-12-19") }, { ...start, more: 1 }]) assert.equal(readRoutineFile(JSON.stringify({ routines: [{ ...routine, start: bad }] })), null, JSON.stringify(bad));
});

test("a routine is due from its time for ten minutes, once, and never because its start was set just after its time", async () => {
  const { routines, writes } = await kept();
  assert.equal(await routines.due(friday("08:20")), null);
  const set = await routines.start(id, { days: "daily", at: "08:20" }, friday("07:30"));
  assert.deepEqual(set !== null && "routine" in set && { start: set.routine.start, next: set.routine.next, skipped: set.routine.skipped }, { start: { days: "daily", at: "08:20" }, next: { day: "2026-12-18", at: "08:20", when: "today" }, skipped: [] });
  assert.equal(await routines.due(friday("08:19")), null);
  const due = { id, name: "Heading out", day: "2026-12-18", at: "08:20", held: null };
  assert.deepEqual(await routines.due(friday("08:20")), due);
  assert.deepEqual(await routines.due(friday("08:29")), due);
  assert.equal(await routines.due(friday("08:30")), null);
  assert.deepEqual(await routines.began(id, { day: "2026-12-18", at: "08:20" }, friday("08:30")), { refused: notDueNow });
  assert.deepEqual(await routines.began(id, { day: "2026-12-18", at: "08:19" }, friday("08:21")), { refused: notDueNow });
  assert.deepEqual(await routines.began(id, { day: "2026-12-17", at: "08:20" }, friday("08:21")), { refused: notDueNow });
  const began = await routines.began(id, { day: "2026-12-18", at: "08:20" }, friday("08:21"));
  assert.deepEqual(began, { routine: { id, name: "Heading out", steps: ["I'm up", "keep the trains up"], createdAt: "2026-12-18T07:00:00.000Z" } });
  assert.equal(await routines.due(friday("08:22")), null);
  assert.deepEqual(await routines.began(id, { day: "2026-12-18", at: "08:20" }, friday("08:22")), { refused: notDueNow });
  assert.equal(JSON.parse(writes.at(-1) ?? "").routines[0].start.done, "2026-12-18 08:20");
  await routines.start(id, { days: "daily", at: "08:25" }, friday("08:26"));
  assert.equal(await routines.due(friday("08:27")), null);
  assert.deepEqual((await routines.view(friday("08:27"))).next, { id, name: "Heading out", day: "2026-12-19", at: "08:25", when: "tomorrow" });
});

test("started is on the disk before it runs, so a restart doesn't start it twice, and one that can't be saved doesn't start", async () => {
  const folder = await mkdtemp(join(tmpdir(), "starts-"));
  const file = join(folder, "routines.json");
  const before = createRoutines({ file, makeId: () => id });
  await before.save({ name: "Heading out", steps: ["I'm up"] }, friday("07:00"));
  await before.start(id, { days: "daily", at: "08:20" }, friday("07:00"));
  assert.ok("routine" in ((await before.began(id, { day: "2026-12-18", at: "08:20" }, friday("08:20"))) ?? {}));
  const after = createRoutines({ file });
  assert.equal(await after.due(friday("08:21")), null);
  assert.deepEqual(await after.began(id, { day: "2026-12-18", at: "08:20" }, friday("08:21")), { refused: notDueNow });
  assert.equal((await after.due(new Date("2026-12-19T08:20:00.000Z")))?.day, "2026-12-19");
  let broken = false;
  const { routines } = await kept({ save: async () => { if (broken) throw new Error("full"); } });
  await routines.start(id, { days: "daily", at: "08:20" }, friday("07:00"));
  broken = true;
  await assert.rejects(routines.began(id, { day: "2026-12-18", at: "08:20" }, friday("08:20")), /full/);
  broken = false;
  assert.ok("routine" in ((await routines.began(id, { day: "2026-12-18", at: "08:20" }, friday("08:21"))) ?? {}));
});

test("weekdays leave out the weekend, and office days follow the hub's own with its one-off changes", async () => {
  const { routines } = await kept();
  await routines.start(id, { days: "weekdays", at: "08:20" }, friday("09:00"));
  assert.deepEqual((await routines.view(friday("09:00"))).next, { id, name: "Heading out", day: "2026-12-21", at: "08:20", when: "Monday" });
  assert.equal(await routines.due(new Date("2026-12-19T08:20:00.000Z")), null);
  assert.deepEqual(await routines.start(id, { days: "office", at: "08:20" }, friday("09:00")), { refused: noOffices });
  assert.equal((await routines.view(friday("09:00"))).offices, false);

  let oneOffs: OneOff[] = [];
  const offices = createOfficeDays({ settings: { days: ["tue", "fri"] }, store: { load: async () => oneOffs, save: async (next) => void (oneOffs = next) } });
  const office = await kept({ office: (now) => officeFrom(offices.view(now)) });
  await office.routines.start(id, { days: "office", at: "08:20" }, friday("07:00"));
  const next = async (now: Date) => (await office.routines.view(now)).next?.day ?? null;
  assert.deepEqual([(await office.routines.view(friday("07:00"))).offices, await next(friday("07:00"))], [true, "2026-12-18"]);
  await offices.set("today", false, friday("07:05"));
  assert.deepEqual([await office.routines.due(friday("08:20")), await next(friday("08:20"))], [null, "2026-12-22"]);
  assert.deepEqual(await office.routines.began(id, { day: "2026-12-18", at: "08:20" }, friday("08:20")), { refused: notDueNow });
  await offices.set("tomorrow", true, friday("08:20"));
  assert.equal(await next(friday("08:20")), "2026-12-19");
  assert.equal((await office.routines.due(new Date("2026-12-19T08:20:00.000Z")))?.day, "2026-12-19");
  assert.deepEqual([await next(new Date("2026-12-24T09:00:00.000Z")), await next(new Date("2026-12-29T09:00:00.000Z"))], ["2026-12-29", "2027-01-05"], "Christmas Day and New Year's Day are Fridays, and bank holidays aren't office days");
});

test("times are London's on both sides of a clock change, and an hour that comes twice or never counts once", async () => {
  assert.equal(new Date(dueAt("2027-03-27", "08:20")).toISOString(), "2027-03-27T08:20:00.000Z");
  assert.equal(new Date(dueAt("2027-03-28", "08:20")).toISOString(), "2027-03-28T07:20:00.000Z");
  assert.equal(new Date(dueAt("2027-03-28", "01:30")).toISOString(), "2027-03-28T01:30:00.000Z");
  assert.equal(new Date(dueAt("2027-10-31", "01:30")).toISOString(), "2027-10-31T00:30:00.000Z");
  const { routines } = await kept();
  await routines.start(id, { days: "daily", at: "01:30" }, new Date("2027-10-30T12:00:00.000Z"));
  assert.equal((await routines.due(new Date("2027-10-31T00:31:00.000Z")))?.day, "2027-10-31");
  assert.equal(await routines.due(new Date("2027-10-31T01:31:00.000Z")), null);
  await routines.start(id, { days: "daily", at: "08:20" }, new Date("2027-03-27T12:00:00.000Z"));
  assert.equal(await routines.due(new Date("2027-03-28T07:19:00.000Z")), null);
  assert.equal((await routines.due(new Date("2027-03-28T07:20:00.000Z")))?.at, "08:20");
});

test("a start near midnight is over when the day is", async () => {
  const { routines } = await kept();
  await routines.start(id, { days: "daily", at: "23:55" }, friday("12:00"));
  assert.equal((await routines.due(friday("23:59")))?.day, "2026-12-18");
  assert.equal(await routines.due(new Date("2026-12-19T00:01:00.000Z")), null);
});

test("a skip is for one day it was going to start, can be put back while there's time, and isn't kept for ever", async () => {
  const { routines, writes } = await kept();
  assert.deepEqual(await routines.skip(id, { day: "2026-12-18", skip: true }, friday("07:00")), { refused: notATurn });
  await routines.start(id, { days: "weekdays", at: "08:20" }, friday("07:00"));
  const skipped = await routines.skip(id, { day: "2026-12-18", skip: true }, friday("08:00"));
  assert.deepEqual(skipped !== null && "routine" in skipped && [skipped.routine.next?.when, skipped.routine.skipped], ["Monday", [{ day: "2026-12-18", at: "08:20", when: "today" }]]);
  assert.equal(await routines.due(friday("08:20")), null);
  assert.deepEqual(await routines.began(id, { day: "2026-12-18", at: "08:20" }, friday("08:20")), { refused: notDueNow });
  assert.deepEqual((await routines.view(friday("08:40"))).routines[0].skipped, []);
  assert.equal((await routines.view(friday("08:40"))).routines[0].missed, undefined);
  await routines.skip(id, { day: "2026-12-18", skip: false }, friday("08:25"));
  assert.equal((await routines.due(friday("08:26")))?.day, "2026-12-18");
  assert.deepEqual(await routines.skip(id, { day: "2026-12-19", skip: true }, friday("08:26")), { refused: notATurn });
  assert.deepEqual(await routines.skip(id, { day: "2026-12-17", skip: true }, friday("08:26")), { refused: notATurn });
  assert.deepEqual(await routines.skip(id, { day: "2027-03-01", skip: true }, friday("08:26")), { refused: notATurn });
  for (const day of ["2026-12-18", "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24"]) assert.ok("routine" in ((await routines.skip(id, { day, skip: true }, friday("08:26"))) ?? {}), day);
  assert.deepEqual(await routines.skip(id, { day: "2026-12-25", skip: true }, friday("08:26")), { refused: tooManySkips });
  await routines.skip(id, { day: "2026-12-25", skip: true }, new Date("2026-12-22T12:00:00.000Z"));
  assert.deepEqual(JSON.parse(writes.at(-1) ?? "").routines[0].start.skip, ["2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25"]);
});

test("tomorrow can be skipped before today's has started: today's is still next, and tomorrow's is shown as skipped so it can be put back", async () => {
  const { routines } = await kept();
  await routines.start(id, { days: "daily", at: "08:20" }, friday("07:00"));
  const [today, tomorrow] = [{ day: "2026-12-18", at: "08:20", when: "today" }, { day: "2026-12-19", at: "08:20", when: "tomorrow" }];
  const skipped = await routines.skip(id, { day: "2026-12-19", skip: true }, friday("07:00"));
  assert.deepEqual(skipped !== null && "routine" in skipped && [skipped.routine.next, skipped.routine.skipped], [today, [tomorrow]]);
  await routines.began(id, { day: "2026-12-18", at: "08:20" }, friday("08:20"));
  const after = (await routines.view(friday("08:21"))).routines[0];
  assert.deepEqual([after.next?.when, after.skipped], ["Sunday", [tomorrow]]);
  assert.equal(await routines.due(new Date("2026-12-19T08:20:00.000Z")), null);
});

test("nothing is started while the house is resting, and the reason goes with it", async () => {
  assert.equal(heldFor({ mode: "normal", morning: "over", locked: false }), null);
  assert.equal(heldFor({ mode: null, morning: null, locked: false }), null);
  for (const mode of ["gaming", "coding"] as const) assert.equal(heldFor({ mode, morning: "up", locked: false }), null, mode);
  for (const [mode, why] of [["guest", "guest mode"], ["away", "away mode"], ["bedtime", "bedtime"]] as const) assert.equal(heldFor({ mode, morning: null, locked: false }), why);
  for (const morning of ["early", "brightening", "sound", "speaking", "snoozed"] as const) assert.equal(heldFor({ mode: "normal", morning, locked: false }), "the morning wake-up", morning);
  assert.equal(heldFor({ mode: "normal", morning: null, locked: true }), "lockdown");
  let held: string | null = "bedtime";
  const { routines } = await kept({ held: () => held });
  await routines.start(id, { days: "daily", at: "08:20" }, friday("07:00"));
  assert.equal((await routines.due(friday("08:20")))?.held, "bedtime");
  assert.deepEqual(await routines.began(id, { day: "2026-12-18", at: "08:20" }, friday("08:20")), { refused: "It's held: bedtime" });
  held = null;
  assert.ok("routine" in ((await routines.began(id, { day: "2026-12-18", at: "08:20" }, friday("08:25"))) ?? {}));
});

test("the earliest of two due goes first, one that never got started is said once in the log and on the card, and the next is the soonest", async () => {
  const notes: Record<string, string | number>[] = [];
  const { routines } = await kept({ note: (facts) => void notes.push(facts) });
  await routines.save({ name: "Standby", steps: ["standby"] }, friday("07:00"));
  await routines.start("1a1b2c3d", { days: "daily", at: "08:18" }, friday("07:00"));
  await routines.start(id, { days: "daily", at: "08:20" }, friday("07:00"));
  assert.equal((await routines.view(friday("07:00"))).next?.name, "Standby");
  assert.equal((await routines.due(friday("08:21")))?.name, "Standby");
  await routines.began("1a1b2c3d", { day: "2026-12-18", at: "08:18" }, friday("08:21"));
  assert.equal((await routines.due(friday("08:21")))?.name, "Heading out");
  notes.length = 0;
  for (const clock of ["08:31", "08:32", "12:00"]) assert.equal(await routines.due(friday(clock)), null);
  assert.deepEqual(notes, [{ event: "start missed", id, at: "08:20" }]);
  assert.deepEqual((await routines.view(friday("12:00"))).routines.map((one) => one.missed), ["08:20", undefined]);
});

test("a new version of a routine keeps its start, unless it came from a tool with other steps; never takes the start away", async () => {
  const { routines } = await kept();
  await routines.start(id, { days: "daily", at: "08:20" }, friday("07:00"));
  const same = await routines.save({ name: "HEADING OUT", steps: ["I'm up", "keep the trains up"] }, friday("07:05"), false);
  assert.deepEqual("routine" in same && [same.routine.start, same.startOff], [{ days: "daily", at: "08:20" }, undefined]);
  const his = await routines.save({ name: "Heading out", steps: ["standby"] }, friday("07:06"));
  assert.deepEqual("routine" in his && [his.routine.start, his.startOff], [{ days: "daily", at: "08:20" }, undefined]);
  const theirs = await routines.save({ name: "Heading out", steps: ["standby", "bedtime"] }, friday("07:07"), false);
  assert.deepEqual("routine" in theirs && [theirs.routine.start, theirs.startOff], [undefined, startOffWords]);
  assert.equal(await routines.due(friday("08:20")), null);
  await routines.start(id, { days: "daily", at: "08:20" }, friday("07:08"));
  const never = await routines.start(id, { days: "never" }, friday("07:09"));
  assert.deepEqual(never, { routine: { id, name: "Heading out", steps: ["standby", "bedtime"], createdAt: "2026-12-18T07:07:00.000Z" } });
  assert.equal(await routines.due(friday("08:20")), null);
});

test("a day is said as today, tomorrow, its weekday, or its date a week on", () => {
  assert.deepEqual(["2026-12-18", "2026-12-19", "2026-12-21", "2026-12-24", "2026-12-25"].map((day) => whenOf(day, "2026-12-18")), ["today", "tomorrow", "Monday", "Thursday", "Friday 25 December"]);
  assert.equal(startWindowMs, 600_000);
});

test("only Phil sets a start, only Jarvis starts one, either can skip one, and a bad body, id or save says so", async () => {
  const who: { caller: Caller } = { caller: "login" };
  let broken = false;
  const { routines } = await kept({ save: async () => { if (broken) throw new Error("full"); } });
  let now = friday("08:00");
  const app = Fastify();
  app.decorateRequest("caller", "none");
  app.addHook("onRequest", async (request) => void (request.caller = who.caller));
  app.register(routineRoutes, { prefix: "/routines", routines, guest: () => false, now: () => now });
  const send = async (caller: Caller, method: "PUT" | "POST" | "GET", url: string, payload?: object) => {
    who.caller = caller;
    const response = await app.inject({ method, url: `/routines${url}`, payload });
    return [response.statusCode, response.json()];
  };
  const start = { days: "daily", at: "08:20" };
  assert.deepEqual(await send("jarvis", "PUT", `/${id}/start`, start), [403, startYours]);
  assert.deepEqual(await send("jarvis", "PUT", `/${id}/start`, { days: "never" }), [403, startYours]);
  assert.equal((await routines.view(now)).next, null);
  assert.deepEqual(await send("login", "PUT", `/${id}/start`, { days: "daily" }), [400, startShape]);
  assert.deepEqual(await send("login", "PUT", "/nope/start", start), [400, routineBadId]);
  assert.deepEqual(await send("login", "PUT", "/ffffffff/start", start), [404, routineMissing]);
  assert.deepEqual(await send("login", "PUT", `/${id}/start`, { days: "office", at: "08:20" }), [409, { error: noOffices }]);
  assert.equal((await send("hub", "PUT", `/${id}/start`, start))[0], 200);
  assert.equal((await send("login", "PUT", `/${id}/start`, start))[0], 200);
  assert.deepEqual(await send("jarvis", "POST", `/${id}/skip`, { day: "today", skip: true }), [400, skipShape]);
  assert.equal((await send("jarvis", "POST", `/${id}/skip`, { day: "2026-12-18", skip: true }))[0], 200);
  assert.equal((await send("login", "POST", `/${id}/skip`, { day: "2026-12-18", skip: false }))[0], 200);
  now = friday("08:20");
  assert.deepEqual((await send("jarvis", "GET", "/due"))[1], { due: { id, name: "Heading out", day: "2026-12-18", at: "08:20", held: null } });
  const turn = { day: "2026-12-18", at: "08:20" };
  assert.deepEqual(await send("login", "POST", `/${id}/started`, turn), [403, startNotJarvis]);
  assert.deepEqual(await send("jarvis", "POST", `/${id}/started`, { day: "2026-12-18" }), [400, turnShape]);
  broken = true;
  assert.deepEqual(await send("jarvis", "POST", `/${id}/started`, turn), [500, routineNotSaved]);
  broken = false;
  const started = await send("jarvis", "POST", `/${id}/started`, turn);
  assert.deepEqual([started[0], started[1].routine.steps], [200, ["I'm up", "keep the trains up"]]);
  assert.deepEqual(await send("jarvis", "POST", `/${id}/started`, turn), [409, { error: notDueNow }]);
  assert.deepEqual((await send("jarvis", "GET", "/due"))[1], { due: null });
  for (const [caller, steps, off] of [["login", ["standby"], undefined], ["jarvis", ["standby"], undefined], ["jarvis", ["bedtime"], startOffWords], ["hub", ["standby"], startOffWords]] as const) {
    await send("login", "PUT", `/${id}/start`, start);
    assert.equal((await send(caller, "POST", "", { name: "Heading out", steps }))[1].startOff, off, `${caller} ${steps}`);
  }
  await app.close();
});

test("in the hub itself, office days, the mode and Jarvis's own token all count", async () => {
  const jarvis = "jarvis-token-0123456789abcdef012345";
  const env: Record<string, string> = { API_TOKEN: "test-token-0123456789abcdef0123456789", JARVIS_API_TOKEN: jarvis, QBIT_API_KEY: "k", JELLYFIN_API_KEY: "k", LOGIN_GUARD: "off" };
  for (const key of Object.values(switchKeys)) env[key] ??= "off";
  const config = readConfig({ ...env, ROUTINES: "on", MODES: "on", OFFICE_DAYS: "mon,tue,wed,thu,fri,sat,sun" });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: { bedtimeFrom: null, bedtimeUntil: null }, send: async () => {}, topic: "" });
  await modes.load(new Date());
  const office = createOfficeDays({ settings: { days: config.officeDays?.days ?? [] }, store: { load: async () => "missing", save: async () => {} } });
  const app = await buildApp({ logger: false, config, modes, office, routinesFile: join(await mkdtemp(join(tmpdir(), "starts-")), "routines.json") });
  const call = async (token: string, method: "PUT" | "POST" | "GET", url: string, payload?: object) => {
    const response = await app.inject({ method, url: `/routines${url}`, payload, headers: { authorization: `Bearer ${token}` } });
    return { code: response.statusCode, body: response.json() };
  };
  const made = (await call(jarvis, "POST", "", { name: "Heading out", steps: ["I'm up"] })).body.routine.id;
  assert.deepEqual(await call(jarvis, "PUT", `/${made}/start`, { days: "daily", at: "08:20" }), { code: 403, body: startYours });
  assert.equal((await call(env.API_TOKEN, "PUT", `/${made}/start`, { days: "office", at: "08:20" })).code, 200);
  const before = (await call(jarvis, "GET", "")).body;
  assert.equal(before.offices, true);
  await office.set("tomorrow", false, new Date());
  const after = (await call(jarvis, "GET", "")).body;
  assert.notEqual(after.next.when, "tomorrow");
  await modes.set({ mode: "guest", until: null, by: "owner" }, new Date());
  for (const [method, url] of [["GET", "/due"], ["POST", `/${made}/started`], ["POST", `/${made}/skip`], ["PUT", `/${made}/start`]] as const) assert.equal((await call(env.API_TOKEN, method, url, method === "GET" ? undefined : {})).code, 403, url);
  await app.close();
});
