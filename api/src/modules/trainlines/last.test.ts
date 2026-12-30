import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import Fastify from "fastify";
import type { Caller } from "../../caller.js";
import type { CommuteJourney } from "../commute/record.js";
import { standInPlaces } from "../railstations/stand-in.js";
import { createRttClient } from "../rtt/client.js";
import { londonLocalMs } from "../rtt/clock.js";
import { createBudget } from "../rtt/limits.js";
import { createRttStandIn } from "../rtt/stand-in.js";
import { createTrainExplorer, type RunView } from "../trainexplorer/explorer.js";
import { createOnBoard } from "../trains/change-watch.js";
import { trainsLocked } from "../trains/routes.js";
import type { MyWay } from "../trains/my-train.js";
import { createLastJourney, forgottenFile, lastStore, readLastFile, runKept, withLastTake, withLastTap, type LastOptions, type LastPage } from "./last.js";
import { createTrainMap } from "./map-line.js";
import { placesReader } from "./places.js";
import { lastTrainGuest, lastTrainOff, phoneMapOnly, trainLinesRoutes } from "./routes.js";

const day = "2026-03-10";
const at = (hour: number, minute = 0) => new Date(londonLocalMs(day, hour * 60 + minute));
const places = placesReader([async () => standInPlaces()]);

type Made = { change?: (view: RunView) => RunView; fails?: () => boolean; logged?: () => Promise<CommuteJourney | null>; changes?: boolean; file?: string };

async function maker(t: TestContext, made: Made = {}) {
  const dir = await mkdtemp(join(tmpdir(), "last-train-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = made.file ?? join(dir, "data", "last-train.json");
  let time = at(8, 30).getTime();
  let asked = 0;
  let held = 0;
  const standIn = createRttStandIn(() => time);
  const budget = createBudget(() => time);
  budget.addReserve(() => held);
  const client = createRttClient({ standIn: true, token: "", tokenKind: "access" }, { fetcher: async (...sent) => {
    asked += 1;
    if (made.fails?.() === true) return new Response("{}", { status: 500 });
    return standIn(...sent);
  }, now: () => time, budget });
  const plain = createTrainExplorer(client, { now: () => time });
  const explorer = { ...plain, run: async (...sent: Parameters<typeof plain.run>) => (made.change ?? ((view: RunView) => view))(await plain.run(...sent)) };
  const options: LastOptions = { explorer, places, file, ask: async (way, leaves) => (way === "out" ? { from: "XAC", at: leaves, day, to: "XEB" } : { from: "XEB", at: leaves, day, to: "XGL" }), changes: () => made.changes === true, logged: made.logged };
  const last = createLastJourney(options);
  return { file, last, explorer, again: () => createLastJourney(options), asks: () => asked, hold: (count: number) => (held = count), go: (hour: number, minute = 0) => new Date((time = at(hour, minute).getTime())) };
}

const label = (page: LastPage) => page.map.trains.map((one) => one.label);

test("the train he said he was on is kept once it's in, with its stops, when it left and got in and how late, and never before", async (t) => {
  const { file, last, again, asks, go } = await maker(t);
  assert.deepEqual([(await last.page(go(8, 30))).journey, asks()], [null, 0], "none kept yet, and nothing asked");
  await last.note("out", "08:33", go(8, 31));
  const riding = await last.page(go(8, 40));
  assert.deepEqual([riding.journey, riding.on, asks()], [null, "08:33", 0], "it isn't his last journey while he's on it");
  for (let minute = 41; minute < 60; minute += 1) await last.tick(go(8, minute));
  for (let minute = 0; minute < 240; minute += 1) await last.tick(go(9 + Math.floor(minute / 60), minute % 60));
  const page = await last.page(go(20));
  assert.ok(page.journey !== null);
  assert.deepEqual([page.on, page.journey.leaves, page.journey.from, page.journey.to, page.journey.way, page.journey.sure, page.journey.ends], [null, "08:33", "Alpha Central", "Echo Bridge", "out", true, false]);
  assert.match(page.journey.gotIn?.at ?? "", /^\d\d:\d\d$/);
  assert.deepEqual([page.journey.gotIn?.seen, page.journey.left?.seen, typeof page.journey.gotIn?.late], [true, true, "number"]);
  assert.deepEqual([label(page), page.map.trains[0].dot, page.map.trains[0].stops.filter((one) => one.end).map((one) => one.name)], [["08:33 from Alpha Central"], null, ["Alpha Central", "Echo Bridge"]]);
  assert.ok(page.map.trains[0].stops.length > 2 && page.map.trains[0].path.length === 1);
  const used = asks();
  assert.ok(used <= 5, `${used} asks for a whole journey`);
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  assert.deepEqual((await again().page(go(21))).journey, page.journey, "a restart keeps it");
  assert.equal(asks(), used, "and once kept, the outside service is never asked for it again");
});

test("a train that was cancelled is never his last journey: the one before it stays", async (t) => {
  let cancelled = false;
  const { last, go } = await maker(t, { change: (view) => (cancelled ? { ...view, train: { ...view.train, cancelled: true } } : view) });
  await last.note("out", "08:33", go(8, 31));
  await last.tick(go(12));
  cancelled = true;
  await last.note("home", "12:20", go(12, 10));
  const page = await last.page(go(15));
  assert.deepEqual([page.journey?.leaves, page.on], ["08:33", null]);
});

test("when the run can't be had any more only the two ends are drawn and it says so, and with the reads held back nothing's asked", async (t) => {
  const { last, asks, hold, go } = await maker(t, { fails: () => true });
  await last.note("out", "08:33", go(8, 31));
  hold(75);
  await last.tick(go(9));
  assert.equal(asks(), 0);
  hold(0);
  for (let minute = 0; minute < 400; minute += 1) await last.tick(go(9 + Math.floor(minute / 60), minute % 60));
  assert.ok(asks() > 0 && asks() <= 12, `${asks()} asks while it's failing`);
  const used = asks();
  const page = await last.page(go(20));
  assert.deepEqual([page.journey?.ends, page.journey?.left, page.journey?.gotIn, page.journey?.from, page.journey?.to], [true, null, null, "Alpha Central", "Echo Bridge"]);
  assert.deepEqual([page.map.trains[0].path, page.map.trains[0].gaps.length, page.map.trains[0].stops.length, asks()], [[], 1, 2, used]);
});

test("a run whose arrival was never reported says so rather than claiming a time, and taking back a tap takes the journey away", async (t) => {
  const unseen = (view: RunView): RunView => ({ ...view, stops: view.stops.map((stop) => ({ ...stop, arrive: stop.arrive === null ? null : { ...stop.arrive, actual: false } })) });
  const { last, go } = await maker(t, { change: unseen });
  await last.note("home", "08:20", go(8, 15));
  await last.tick(go(12));
  assert.equal((await last.page(go(12, 1))).journey?.gotIn?.seen, false);
  await last.undo(go(12, 2));
  assert.equal((await last.page(go(12, 3))).journey, null);
  await last.note("out", "08:33", go(12, 4));
  await last.undo(go(12, 5));
  assert.equal((await last.page(go(12, 6))).journey?.leaves, "08:33", "only the way home can be taken back");
});

test("a train home either side of midnight is taken back the same evening, and changing to a later one doesn't keep the first", async (t) => {
  const evening = async () => {
    const made = await maker(t);
    const options: LastOptions = { explorer: made.explorer, places, file: made.file, ask: async (_way, leaves) => ({ from: "XEB", at: leaves, day: leaves < "03:00" ? "2026-03-11" : day, to: "XGL" }), changes: () => false };
    return { last: createLastJourney(options), read: async () => JSON.parse(await readFile(made.file, "utf8")) as unknown };
  };
  const after = await evening();
  await after.last.note("home", "00:05", at(23, 50));
  await after.last.undo(at(23, 55));
  assert.deepEqual(await after.read(), { on: null, last: null });
  const before = await evening();
  await before.last.note("home", "23:40", at(23, 35));
  await before.last.undo(at(24, 2));
  assert.deepEqual(await before.read(), { on: null, last: null });
  const changed = await evening();
  await changed.last.note("home", "23:40", at(23, 35));
  await changed.last.note("home", "00:05", at(23, 50));
  await changed.last.undo(at(24, 2));
  assert.deepEqual(await changed.read(), { on: null, last: null });
  const kept = await evening();
  await kept.last.note("home", "00:05", at(23, 50));
  await kept.last.tick(at(26, 50));
  assert.equal((await kept.last.kept())?.journeys, 1);
  await kept.last.undo(at(26, 55));
  assert.equal((await kept.last.kept())?.journeys, 0, "one already kept that evening goes too");
});

test("forgetting it means the commute log's own isn't offered in its place, a restart included, until he makes another journey", async (t) => {
  let logged = { day, way: "morning", taken: "08:33", by: "tap" } as CommuteJourney;
  const { last, again, file, go } = await maker(t, { logged: async () => logged });
  assert.equal((await last.page(go(12))).journey?.leaves, "08:33");
  await last.forget(go(12, 1));
  assert.deepEqual([(await last.page(go(12, 2))).journey, (await again().page(go(12, 3))).journey], [null, null]);
  assert.deepEqual(JSON.parse(await readFile(forgottenFile(file), "utf8")), { at: at(12, 1).getTime() }, "only when, never a journey");
  await assert.rejects(stat(file), /ENOENT/);
  logged = { ...logged, taken: "12:33" };
  assert.equal((await last.page(go(20))).journey?.leaves, "12:33");
  await writeFile(forgottenFile(file), "oops");
  assert.equal((await last.page(go(20, 1))).journey, null, "not offered when it can't tell");
});

test("before the first one's kept, the commute log's own is offered as most likely, never as sure, and only from a tap", async (t) => {
  const journey = { day, way: "morning", taken: "08:33", by: "tap" } as CommuteJourney;
  let logged: CommuteJourney | null = journey;
  const { last, asks, go } = await maker(t, { logged: async () => logged, changes: true });
  const page = await last.page(go(20));
  assert.deepEqual([page.journey?.sure, page.journey?.leaves, page.journey?.gotIn?.seen, page.journey?.changed], [false, "08:33", true, true]);
  const used = asks();
  await last.page(go(20, 30));
  assert.equal(asks(), used, "read once");
  logged = null;
  assert.equal((await last.page(go(20, 31))).journey, null);
  logged = journey;
  await last.note("home", "08:20", go(20, 32));
  assert.equal((await last.page(go(20, 33))).journey?.sure, true, "one he said himself comes first");
});

test("a run that doesn't say where he got off isn't kept, and the file is read strictly and never written over when it's damaged, until it's forgotten", async (t) => {
  const on = { way: "out", day, leaves: "08:33", from: "XAC", to: "XEB" };
  const time = { at: "08:35", late: 2, seen: true };
  const good = { on: null, last: { ...on, run: { stops: [{ code: "XAC", name: "Alpha" }, { code: null, name: "Echo" }], left: time, gotIn: null } } };
  assert.deepEqual(readLastFile(JSON.stringify(good)), good);
  for (const bad of ["", "[]", "{}", { ...good, more: 1 }, { ...good, on: { ...on, from: "xac" } }, { ...good, last: { ...on } }, { ...good, last: { ...good.last, day: "2026-13-40" } }, { ...good, last: { ...good.last, run: { ...good.last.run, stops: [] } } }, { ...good, last: { ...good.last, run: { ...good.last.run, left: { ...time, late: "2" } } } }]) assert.equal(readLastFile(typeof bad === "string" ? bad : JSON.stringify(bad)), null, JSON.stringify(bad));
  const { file, last, again, explorer, go } = await maker(t);
  assert.equal(runKept(await explorer.run({ from: "XAC", at: "08:33", day, to: null }, false)), null);
  await last.note("out", "08:33", go(8, 31));
  await writeFile(file, "{oops");
  const broken = again();
  await broken.note("out", "08:33", go(8, 32));
  const page = await broken.page(go(9));
  assert.deepEqual([page.damaged, page.journey, await readFile(file, "utf8")], [true, null, "{oops"]);
  const store = lastStore(broken, file);
  assert.equal((await store.count(go(9))).items, null);
  assert.equal(await store.forget?.(go(9)), "forgot");
  await assert.rejects(stat(file), /ENOENT/);
  assert.deepEqual([(await store.count(go(9))).items, (await broken.page(go(9))).damaged], [0, false]);
});

test("On my way is noted only when it's known which train it was for", () => {
  const noted: [MyWay, string][] = [];
  const last = { note: async (way: MyWay, leaves: string) => void noted.push([way, leaves]) };
  const board = createOnBoard();
  let state = "sent";
  const nudge = { view: () => ({ state, train: "07:51" }) } as unknown as Parameters<typeof withLastTap>[3];
  const tapped = withLastTap(board, last, () => "home", nudge);
  tapped?.tap(at(7, 30));
  state = "stopped";
  tapped?.tap(at(7, 31));
  tapped?.tap(at(17, 0), "17:14");
  assert.deepEqual([noted, board.peek(at(17, 0))?.leaves], [[["out", "07:51"], ["home", "17:14"]], "17:14"]);
  assert.equal(withLastTap(undefined, last, () => "out"), undefined);
});

test("the train home he says he's on is noted, taking it back takes it away, and one the hub refuses is neither", async () => {
  const told: string[] = [];
  let taken = true;
  const train = withLastTake({ home: async () => ({ trains: [], on: null }), take: async () => taken }, () => ({ note: async (way, leaves) => void told.push(`${way} ${leaves}`), undo: async () => void told.push("undone") }));
  assert.equal(await train.take(at(17), "17:14"), true);
  assert.equal(await train.take(at(17, 1), null), true);
  taken = false;
  assert.equal(await train.take(at(17, 2), "17:44"), false);
  assert.deepEqual(told, ["home 17:14", "undone"]);
});

test("his last journey goes only to the phone's own login, never with guests here or while it's locked down", async (t) => {
  const { last, explorer, go } = await maker(t);
  let caller: Caller = "login";
  let guest = false;
  let locked = false;
  let reads = 0;
  const serve = async (given: boolean) => {
    const app = Fastify();
    app.addHook("onRequest", async (request) => {
      request.caller = caller;
    });
    await app.register(trainLinesRoutes, { explorer, map: createTrainMap(explorer, places), last: given ? { page: () => (reads++, last.page(go(20))) } : undefined, guest: () => guest, locked: () => locked });
    return async (query = "?mine=last") => {
      const got = await app.inject({ method: "GET", url: `/phone${query}` });
      return [got.statusCode, got.json()];
    };
  };
  const get = await serve(true);
  for (const other of ["hub", "jarvis", "wall", "none"] as const) {
    caller = other;
    assert.deepEqual(await get(), [403, phoneMapOnly]);
  }
  caller = "login";
  assert.equal((await get("?mine=last&at=08:33"))[0], 400);
  guest = true;
  assert.deepEqual(await get(), [409, lastTrainGuest]);
  guest = false;
  locked = true;
  assert.deepEqual(await get(), [423, trainsLocked]);
  locked = false;
  assert.equal(reads, 0);
  const [code, body] = await get();
  assert.deepEqual([code, body.kind, reads], [200, "lasttrain", 1]);
  assert.deepEqual(await (await serve(false))(), [404, lastTrainOff]);
});
