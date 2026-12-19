import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import Fastify from "fastify";
import { buildApp } from "../../app.js";
import type { Caller } from "../../caller.js";
import { readConfig, switchKeys } from "../../config.js";
import { createLocation } from "../location/location.js";
import { passedMark } from "../reminders/waits.js";
import { createRoutines, locationOffWords, moveNotSkipped, noHomeWords, noSuchPlace, notDueNow, placesShape, readRoutineFile, routineRoutes, startOffWords, startShape, type RoutineNote } from "./routines.js";
import { heldFor, moveTurn, movesFor, readStartAsk, startWindowMs, type MoveCounts } from "./starts.js";

const friday = (clock: string, seconds = "00") => new Date(`2026-12-18T${clock}:${seconds}.000Z`);
const id = "0a1b2c3d";
const spots = [{ id: "home", name: "Example Home" }, { id: "work", name: "Example Works" }];

function house(options: { home?: boolean; location?: boolean; held?: () => string | null; note?: RoutineNote; places?: () => Promise<Array<{ id: string; name: string }>> } = {}) {
  const tally = new Map<string, number>();
  const counts: MoveCounts = { ...(options.home === false ? {} : { home: () => tally.get("home") ?? 0 }), ...(options.location === false ? {} : { place: (kind, place) => tally.get(`${kind} ${place}`) ?? 0 }) };
  const writes: string[] = [];
  const ids = [id, "1a1b2c3d"];
  const routines = createRoutines({ file: "/nowhere/routines.json", makeId: () => ids.shift() ?? "ffffffff", save: async (_file, text) => void writes.push(text), counts, held: options.held, note: options.note, ...(options.location === false ? {} : { places: options.places ?? (async () => spots) }) });
  const bump = (key: string) => tally.set(key, (tally.get(key) ?? 0) + 1);
  return { routines, bump, writes };
}

async function polled(routines: ReturnType<typeof house>["routines"], from: Date, minutes: number) {
  const seen = [];
  for (let at = from.getTime(); at <= from.getTime() + minutes * 60_000; at += 15_000) seen.push(await routines.due(new Date(at)));
  return seen;
}

test("a start on a move is when I get home, or when I leave or get to a place by its id, and nothing else", () => {
  assert.deepEqual([readStartAsk({ on: "home" }), readStartAsk({ on: "leave", place: "work" }), readStartAsk({ on: "arrive", place: "gym-2" })], [{ on: "home" }, { on: "leave", place: "work" }, { on: "arrive", place: "gym-2" }]);
  for (const body of [{ on: "home", place: "home" }, { on: "leave" }, { on: "arrive", place: "Work" }, { on: "arrive", place: "" }, { on: "stay", place: "work" }, { on: "leave", place: "work", at: "08:20" }, { on: ["home"] }]) assert.equal(readStartAsk(body), null, JSON.stringify(body));
  const routine = { id, name: "Home time", steps: ["lights on"], createdAt: "2026-12-08T12:00:00.000Z" };
  assert.deepEqual(readRoutineFile(JSON.stringify({ routines: [{ ...routine, move: { on: "leave", place: "work" } }] })), [{ ...routine, move: { on: "leave", place: "work" } }]);
  const start = { days: "daily", at: "08:20", done: "2026-12-18 07:00", skip: [] };
  for (const bad of [{ move: { on: "leave" } }, { move: "home" }, { move: { on: "home" }, start }]) assert.equal(readRoutineFile(JSON.stringify({ routines: [{ ...routine, ...bad }] })), null, JSON.stringify(bad));
});

test("the mark is the reminders' own: taken the first time, moved back after a restart, passed only by a newer count", () => {
  const marks = new Map<string, number>();
  assert.deepEqual([passedMark(marks, "a", 3), passedMark(marks, "a", 3), passedMark(marks, "a", 4), passedMark(marks, "a", 1), passedMark(marks, "a", 2)], [false, false, true, false, true]);
  assert.equal(moveTurn(true, friday("18:02"), friday("18:01", "45").getTime())?.at, "18:02");
  assert.equal(moveTurn(false, friday("18:02"), friday("18:01", "45").getTime()), null);
  assert.equal(moveTurn(true, friday("18:02"), friday("18:02").getTime() - startWindowMs - 1), null, "nobody was watching, so it can't say when it happened");
});

test("getting home starts it once per arrival, for ten minutes, and it's never due again until the next one", async () => {
  const { routines, bump } = house();
  await routines.save({ name: "Home time", steps: ["lights on"] }, friday("07:00"));
  const set = await routines.start(id, { on: "home" }, friday("07:01"));
  assert.deepEqual(set !== null && "routine" in set && set.routine.move, { on: "home" });
  assert.deepEqual(await polled(routines, friday("17:00"), 1), [null, null, null, null, null]);
  bump("home");
  const due = { id, name: "Home time", day: "2026-12-18", at: "17:01", held: null, on: "home" };
  assert.deepEqual(await routines.due(friday("17:01", "15")), due);
  assert.deepEqual(await routines.due(friday("17:05")), due);
  assert.deepEqual(await routines.began(id, { day: "2026-12-18", at: "17:00" }, friday("17:05")), { refused: notDueNow });
  assert.ok("routine" in ((await routines.began(id, { day: "2026-12-18", at: "17:01" }, friday("17:05"))) ?? {}));
  assert.deepEqual(await routines.began(id, { day: "2026-12-18", at: "17:01" }, friday("17:05")), { refused: notDueNow }, "once");
  assert.ok((await polled(routines, friday("17:05", "15"), 30)).every((one) => one === null));
  bump("home");
  bump("home");
  assert.equal((await routines.due(friday("17:35", "30")))?.at, "17:35", "two counts between looks are one start");
  assert.ok("routine" in ((await routines.began(id, { day: "2026-12-18", at: "17:35" }, friday("17:36"))) ?? {}));
  assert.equal(await routines.due(friday("17:36", "15")), null);
});

test("an arrival nobody was watching for, set before Jarvis was looking or after a long gap, is let go rather than started late", async () => {
  const { routines, bump } = house();
  await routines.save({ name: "Home time", steps: ["lights on"] }, friday("07:00"));
  await routines.start(id, { on: "home" }, friday("07:01"));
  bump("home");
  assert.equal(await routines.due(friday("18:00")), null, "the first look since the hub started");
  assert.equal(await routines.due(friday("18:00", "15")), null);
  bump("home");
  assert.equal(await routines.due(friday("18:30")), null, "half an hour since the last look");
  assert.equal(await routines.due(friday("18:30", "15")), null);
});

test("leaving or getting to a place starts its own routine only, and the window is ten minutes from the look before", async () => {
  const notes: Array<Record<string, string | number>> = [];
  const { routines, bump, writes } = house({ note: (facts) => notes.push(facts) });
  await routines.save({ name: "Off home", steps: ["lights on"] }, friday("07:00"));
  await routines.save({ name: "At work", steps: ["focus"] }, friday("07:00"));
  await routines.start(id, { on: "leave", place: "work" }, friday("07:01"));
  await routines.start("1a1b2c3d", { on: "arrive", place: "work" }, friday("07:01"));
  await routines.due(friday("08:59", "45"));
  bump("arrived home");
  bump("left home");
  assert.equal(await routines.due(friday("09:00")), null);
  bump("arrived work");
  assert.deepEqual(await routines.due(friday("09:00", "15")), { id: "1a1b2c3d", name: "At work", day: "2026-12-18", at: "09:00", held: null, on: "arrive", place: "work" });
  assert.deepEqual(await routines.due(friday("09:09", "45")), { id: "1a1b2c3d", name: "At work", day: "2026-12-18", at: "09:00", held: null, on: "arrive", place: "work" });
  assert.equal(await routines.due(friday("09:10", "15")), null, "ten minutes from when it could first have happened");
  assert.equal((await routines.view(friday("09:11"))).routines[1].missed, "09:00");
  assert.equal((await routines.view(new Date("2026-12-19T09:11:00.000Z"))).routines[1].missed, undefined);
  bump("left work");
  assert.equal((await routines.due(friday("17:30")))?.id, undefined, "the look before was hours ago");
  bump("left work");
  assert.equal((await routines.due(friday("17:30", "15")))?.id, id);
  assert.ok(!JSON.stringify(notes).includes("work") && !JSON.stringify(notes).includes("Example"), "the log has no place in it");
  assert.equal(JSON.parse(writes.at(-1) ?? "").routines[0].move.place, "work");
});

test("held by guest, away, bedtime, lockdown and the morning like a timed start: due with the reason, refused, then let go", async () => {
  let held: string | null = heldFor({ mode: "away", morning: null, locked: false });
  const { routines, bump } = house({ held: () => held });
  await routines.save({ name: "Home time", steps: ["lights on"] }, friday("07:00"));
  await routines.start(id, { on: "home" }, friday("07:01"));
  await routines.due(friday("18:00"));
  bump("home");
  assert.equal((await routines.due(friday("18:00", "15")))?.held, "away mode");
  assert.deepEqual(await routines.began(id, { day: "2026-12-18", at: "18:00" }, friday("18:01")), { refused: "It's held: away mode" });
  for (const [mode, locked, said] of [["guest", false, "guest mode"], ["bedtime", false, "bedtime"], ["normal", true, "lockdown"]] as const) {
    held = heldFor({ mode, morning: null, locked });
    assert.equal((await routines.due(friday("18:02")))?.held, said);
  }
  held = null;
  assert.ok("routine" in ((await routines.began(id, { day: "2026-12-18", at: "18:00" }, friday("18:03"))) ?? {}), "back to normal inside its ten minutes, it goes");
  held = "guest mode";
  await routines.due(friday("18:59", "45"));
  bump("home");
  await routines.due(friday("19:00"));
  assert.equal(await routines.due(friday("19:10", "15")), null);
  assert.equal((await routines.view(friday("19:11"))).routines[0].missed, "19:00");
});

test("with nothing to go on it says why: no home, location off, no such place; a place taken away or location switched off later leaves it waiting", async () => {
  const none = house({ home: false, location: false });
  await none.routines.save({ name: "Home time", steps: ["lights on"] }, friday("07:00"));
  assert.deepEqual(await none.routines.start(id, { on: "home" }, friday("07:01")), { refused: noHomeWords });
  assert.deepEqual(await none.routines.start(id, { on: "leave", place: "work" }, friday("07:01")), { refused: locationOffWords });
  assert.deepEqual((await none.routines.view(friday("07:01"))).moves, { home: false, places: null });
  let places = spots;
  const some = house({ places: async () => places });
  await some.routines.save({ name: "Home time", steps: ["lights on"] }, friday("07:00"));
  assert.deepEqual(await some.routines.start(id, { on: "leave", place: "gym" }, friday("07:01")), { refused: noSuchPlace });
  const set = await some.routines.start(id, { on: "leave", place: "work" }, friday("07:01"));
  assert.deepEqual(set !== null && "routine" in set && set.routine.move, { on: "leave", place: "work", name: "Example Works" });
  assert.deepEqual(await some.routines.skip(id, { day: "2026-12-18", skip: true }, friday("07:02")), { refused: moveNotSkipped });
  places = [];
  assert.deepEqual((await some.routines.view(friday("07:02"))).routines[0].move, { on: "leave", place: "work", off: "place gone" });
  assert.deepEqual((await some.routines.view(friday("07:02"))).moves, { home: true, places: [] });
  const broken = house({ places: async () => Promise.reject(new Error("unreadable")) });
  assert.deepEqual((await broken.routines.view(friday("07:02"))).moves, { home: true, places: [] });
  const file = join(await mkdtemp(join(tmpdir(), "moves-")), "routines.json");
  await writeFile(file, JSON.stringify({ routines: [{ id, name: "Off home", steps: ["lights on"], createdAt: "2026-12-08T12:00:00.000Z", move: { on: "leave", place: "work" } }, { id: "1a1b2c3d", name: "Home time", steps: ["lights on"], createdAt: "2026-12-08T12:00:00.000Z", move: { on: "home" } }] }));
  const off = createRoutines({ file });
  assert.deepEqual((await off.view(friday("07:01"))).routines.map((one) => one.move), [{ on: "leave", place: "work", off: "location off" }, { on: "home", off: "no home" }]);
  assert.equal(await off.due(friday("07:01")), null);
  assert.equal(await off.due(friday("07:01", "15")), null);
  assert.deepEqual(await off.start(id, { on: "home" }, friday("07:02")), { refused: noHomeWords });
  assert.deepEqual(await off.start(id, { days: "never" }, friday("07:02")), { routine: { id, name: "Off home", steps: ["lights on"], createdAt: "2026-12-08T12:00:00.000Z" } });
});

test("a time and a move replace each other, never clears either, and a tool's new steps take the move away and say so", async () => {
  const { routines } = house();
  await routines.save({ name: "Home time", steps: ["lights on"] }, friday("07:00"));
  await routines.start(id, { days: "daily", at: "18:00" }, friday("07:01"));
  let view = (await routines.view(friday("07:02"))).routines[0];
  assert.deepEqual([view.start, view.move], [{ days: "daily", at: "18:00" }, undefined]);
  await routines.start(id, { on: "arrive", place: "home" }, friday("07:03"));
  view = (await routines.view(friday("07:04"))).routines[0];
  assert.deepEqual([view.start, view.next, view.move], [undefined, undefined, { on: "arrive", place: "home", name: "Example Home" }]);
  await routines.start(id, { days: "never" }, friday("07:05"));
  view = (await routines.view(friday("07:06"))).routines[0];
  assert.deepEqual([view.start, view.move], [undefined, undefined]);
  await routines.start(id, { on: "home" }, friday("07:07"));
  const same = await routines.save({ name: "Home time", steps: ["lights on"] }, friday("07:08"), false);
  assert.deepEqual("saved" in same && [same.routine.move, same.startOff], [{ on: "home" }, undefined]);
  const changed = await routines.save({ name: "Home time", steps: ["lights off"] }, friday("07:09"), false);
  assert.deepEqual("saved" in changed && [changed.routine.move, changed.startOff], [undefined, startOffWords]);
});

test("place names and ids go to the phone, and to Jarvis or a tool only when they ask with their places switch on", async () => {
  const who: { caller: Caller } = { caller: "login" };
  const { routines, bump } = house();
  await routines.save({ name: "Off home", steps: ["lights on"] }, friday("07:00"));
  let now = friday("07:01");
  const app = Fastify();
  app.decorateRequest("caller", "none");
  app.addHook("onRequest", async (request) => void (request.caller = who.caller));
  app.register(routineRoutes, { prefix: "/routines", routines, guest: () => false, now: () => now });
  const send = async (caller: Caller, method: "PUT" | "POST" | "GET", url: string, payload?: object) => {
    who.caller = caller;
    const response = await app.inject({ method, url: `/routines${url}`, payload });
    return [response.statusCode, response.json()];
  };
  assert.deepEqual(await send("jarvis", "PUT", `/${id}/start`, { on: "leave", place: "work" }), [403, { error: "Only Phil sets when a routine starts itself, on the phone" }]);
  assert.deepEqual(await send("login", "PUT", `/${id}/start`, { on: "leave" }), [400, startShape]);
  assert.deepEqual((await send("login", "PUT", `/${id}/start`, { on: "leave", place: "work" }))[1].routine.move, { on: "leave", place: "work", name: "Example Works" });
  assert.deepEqual((await send("hub", "PUT", `/${id}/start`, { on: "leave", place: "work" }))[1].routine.move, { on: "leave" });
  const phone = (await send("login", "GET", ""))[1];
  assert.deepEqual([phone.routines[0].move, phone.moves], [{ on: "leave", place: "work", name: "Example Works" }, { home: true, places: spots }]);
  for (const caller of ["jarvis", "hub"] as const) {
    const plain = (await send(caller, "GET", ""))[1];
    assert.deepEqual([plain.routines[0].move, plain.moves], [{ on: "leave" }, undefined], caller);
    assert.ok(!JSON.stringify(plain).includes("work") && !JSON.stringify(plain).includes("Example"), caller);
    assert.deepEqual((await send(caller, "GET", "?places=on"))[1].routines[0].move, { on: "leave", place: "work", name: "Example Works" });
    assert.deepEqual(await send(caller, "GET", "?places=yes"), [400, placesShape]);
  }
  assert.ok(!JSON.stringify((await send("jarvis", "POST", "", { name: "Off home", steps: ["lights on"] }))[1]).includes("work"));
  await send("jarvis", "GET", "/due");
  bump("left work");
  now = friday("07:01", "15");
  assert.deepEqual((await send("jarvis", "GET", "/due"))[1].due, { id, name: "Off home", day: "2026-12-18", at: "07:01", held: null, on: "leave" });
  assert.equal((await send("jarvis", "GET", "/due?places=on"))[1].due.place, "work");
  assert.deepEqual(await send("jarvis", "GET", "/due?places=1"), [400, placesShape]);
  await app.close();
});

test("in the hub itself, getting home follows who's home or LOCATION_HOME, and leaving a place follows where you are", async () => {
  assert.deepEqual(movesFor(undefined, undefined), { counts: {} });
  const token = "location-token-0123456789abcdef0123";
  const env: Record<string, string> = { API_TOKEN: "test-token-0123456789abcdef0123456789", JARVIS_API_TOKEN: "jarvis-token-0123456789abcdef012345", QBIT_API_KEY: "k", JELLYFIN_API_KEY: "k", LOGIN_GUARD: "off" };
  for (const key of Object.values(switchKeys)) env[key] ??= "off";
  const plain = await buildApp({ logger: false, config: readConfig({ ...env, ROUTINES: "on" }), routinesFile: join(await mkdtemp(join(tmpdir(), "moves-")), "routines.json") });
  const made = (await plain.inject({ method: "POST", url: "/routines", payload: { name: "Home time", steps: ["lights on"] }, headers: { authorization: `Bearer ${env.API_TOKEN}` } })).json().routine.id;
  const refused = await plain.inject({ method: "PUT", url: `/routines/${made}/start`, payload: { on: "home" }, headers: { authorization: `Bearer ${env.API_TOKEN}` } });
  assert.deepEqual([refused.statusCode, refused.json()], [409, { error: noHomeWords }]);
  assert.equal((await plain.inject({ method: "PUT", url: `/routines/${made}/start`, payload: { on: "leave", place: "home" }, headers: { authorization: `Bearer ${env.API_TOKEN}` } })).json().error, locationOffWords);
  await plain.close();
  const config = readConfig({ ...env, ROUTINES: "on", LOCATION: "on", LOCATION_TOKEN: token, LOCATION_HOME: "on" });
  const start = Date.now() - 2 * 60_000;
  const placesFile = JSON.stringify({ places: [{ id: "home", name: "Example Home", lat: 0.001, lon: 0.001 }] });
  const trail = new Map<string, string[]>();
  const location = createLocation(config.location ?? { on: true, token, keepDays: 90, home: true }, { store: { places: async () => placesFile, append: async (day, lines) => void trail.set(day, [...(trail.get(day) ?? []), ...lines]), read: async (day) => trail.get(day) ?? "missing", load: async () => "missing", save: async () => {}, trailDays: async () => [...trail.keys()], remove: async () => {} } });
  const app = await buildApp({ logger: false, config, location, routinesFile: join(await mkdtemp(join(tmpdir(), "moves-")), "routines.json") });
  const call = async (method: "PUT" | "POST" | "GET", url: string, payload?: object) => (await app.inject({ method, url: `/routines${url}`, payload, headers: { authorization: `Bearer ${env.API_TOKEN}` } })).json();
  const saved = (await call("POST", "", { name: "Home time", steps: ["lights on"] })).routine.id;
  assert.deepEqual((await call("PUT", `/${saved}/start`, { on: "home" })).routine.move, { on: "home" });
  assert.deepEqual((await call("GET", "?places=on")).moves, { home: true, places: [{ id: "home", name: "Example Home" }] });
  assert.equal((await call("GET", "/due")).due, null);
  await location.take([{ lat: 0.001, lon: 0.001, acc: 10, tst: Math.floor(start / 1000) }, { lat: 0.001, lon: 0.001, acc: 10, tst: Math.floor(start / 1000) + 60 }]);
  assert.deepEqual((await call("GET", "/due")).due?.on, "home");
  await app.close();
});
