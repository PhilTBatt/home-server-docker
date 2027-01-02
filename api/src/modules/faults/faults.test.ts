import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { PictureWhy, WallShot } from "../wall/picture-ask.js";
import { createFaults, faultCaps, faultsFileName, faultsKeptDays, faultsMost, pictureTries, readFaultsFile, readPageErrors, readTurn, withoutGuest, type FaultAsk, type FaultScene } from "./faults.js";
import { readFaultAsk } from "./routes.js";

const start = new Date("2027-01-01T12:00:00.000Z");
const later = (ms: number) => new Date(start.getTime() + ms);
const scene: FaultScene = { wall: { page: "map", tab: null }, patch: { number: 1228, at: "2026-12-30T10:00:00.000Z" }, events: [] };
const ask: FaultAsk = { from: "room", words: "the map's stuck", phone: null, pageErrors: [] };
const said = { where: "room", asked: "show me the map", said: "Here's the map.", missing: null } as const;
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 1, 2, 0xff, 0xd9]);
const folderOf = () => mkdtemp(join(tmpdir(), "faults-"));
const settled = async (check: () => Promise<boolean>) => {
  for (let tries = 0; tries < 200; tries++) {
    if (await check()) return;
    await new Promise((done) => setTimeout(done, 5));
  }
  assert.fail("it never settled");
};

test("a report keeps what was said and what failed in the last half hour, and nothing older", async () => {
  const faults = createFaults({ folder: await folderOf() });
  faults.turn({ ...said, asked: "an old thing" }, start);
  faults.failure({ method: "GET", route: "/old", status: 500, ms: 3 }, start);
  faults.turn(said, later(faultCaps.windowMs));
  faults.failure({ method: "GET", route: "/trains", status: 502, ms: 41 }, later(faultCaps.windowMs));
  const { fault } = await faults.save(ask, scene, later(faultCaps.windowMs + 1000));
  assert.deepEqual([fault.turns.map((one) => one.asked), fault.failed.map((one) => one.route)], [["show me the map"], ["/trains"]]);
  assert.deepEqual([fault.words, fault.wall, fault.patch?.number, fault.picture], ["the map's stuck", { page: "map", tab: null }, 1228, "off"]);
});

test("only the last twelve turns and fifteen failures are held, and a lockdown empties both", async () => {
  const faults = createFaults({ folder: await folderOf() });
  for (let at = 0; at < 20; at++) {
    faults.turn({ ...said, asked: `thing ${at}` }, later(at));
    faults.failure({ method: "GET", route: `/r${at}`, status: 500, ms: 1 }, later(at));
  }
  const { fault } = await faults.save(ask, scene, later(100));
  assert.deepEqual([fault.turns.length, fault.turns[0].asked, fault.failed.length, fault.failed[0].route], [12, "thing 8", 15, "/r5"]);
  faults.settle();
  const next = (await faults.save(ask, scene, later(200))).fault;
  assert.deepEqual([next.turns, next.failed], [[], []]);
});

test("reports are kept on disk for only the hub's user, come back after a restart, and go after 7 days or past 20", async () => {
  const folder = await folderOf();
  const first = createFaults({ folder });
  const { fault } = await first.save(ask, scene, start);
  assert.equal((await stat(join(folder, faultsFileName))).mode & 0o777, 0o600);
  const again = createFaults({ folder });
  assert.deepEqual((await again.list(later(1000))).map((one) => one.id), [fault.id]);
  assert.deepEqual(await again.list(later(faultsKeptDays * 86_400_000)), []);
  assert.deepEqual(JSON.parse(await readFile(join(folder, faultsFileName), "utf8")), { faults: [] }, "it's gone from the file too");
  for (let at = 0; at < faultsMost + 3; at++) await again.save({ ...ask, words: `fault ${at}` }, scene, later(at));
  const list = await again.list(later(1000));
  assert.deepEqual([list.length, list[0].words, list.at(-1)?.words], [faultsMost, `fault ${faultsMost + 2}`, "fault 3"]);
});

test("a page that keeps failing counts once, so it can't push out the one that matters", async () => {
  const faults = createFaults({ folder: await folderOf() });
  faults.failure({ method: "GET", route: "/real", status: 500, ms: 3 }, start);
  for (let at = 1; at <= faultCaps.failed + 1; at++) faults.failure({ method: "GET", route: "/music", status: 502, ms: at }, later(at));
  const { fault } = await faults.save(ask, scene, later(100));
  assert.deepEqual(fault.failed.map((one) => [one.route, one.ms]), [["/real", 3], ["/music", faultCaps.failed + 1]]);
});

test("a second send with the same id gives back the first, and a report that couldn't be saved says so", async () => {
  const faults = createFaults({ folder: await folderOf() });
  const one = await faults.save(ask, scene, start, "0a1b2c3d");
  const two = await faults.save(ask, scene, later(5), "0a1b2c3d");
  assert.deepEqual([one.again, two.again, two.fault.at, (await faults.list(later(10))).length], [false, true, start.toISOString(), 1]);
  const other = await faults.save({ ...ask, words: "something else" }, scene, later(20), "0a1b2c3d");
  const hours = await faults.save(ask, scene, later(3_600_000), "0a1b2c3d");
  assert.deepEqual([other.again, hours.again, new Set((await faults.list(later(3_600_000))).map((fault) => fault.id)).size], [false, false, 3], "other words, or the same ones an hour on, are a new report");
  const broken = createFaults({ folder: await folderOf(), save: () => Promise.reject(new Error("full")) });
  await assert.rejects(broken.save(ask, scene, start), /full/);
  assert.deepEqual(await broken.list(start), []);
});

test("the wall's picture is saved with the report, waits out Jarvis talking, and goes with the report", async () => {
  const folder = await folderOf();
  const answers: (WallShot | { why: PictureWhy })[] = [{ why: "talk" }, { why: "busy" }, { page: "map", jpeg }];
  let asked = 0;
  const faults = createFaults({ folder, shot: () => Promise.resolve(answers[asked++]), wait: async () => undefined });
  const { fault } = await faults.save(ask, scene, start);
  assert.equal(fault.picture, "waiting");
  await settled(async () => (await faults.list(start))[0].picture === "yes");
  assert.deepEqual([asked, await faults.picture(fault.id, start)], [3, jpeg]);
  assert.equal(await faults.remove(fault.id, start), true);
  assert.deepEqual([await faults.picture(fault.id, start), await readdir(folder), await faults.remove(fault.id, start)], [null, [faultsFileName], false]);
});

test("no picture is asked for once it's been switched off, and the tries stop", async () => {
  let asked = 0;
  const talking = createFaults({ folder: await folderOf(), shot: () => (asked++, Promise.resolve({ why: "talk" as const })), wait: async () => undefined });
  await talking.save(ask, scene, start);
  await settled(async () => (await talking.list(start))[0].picture === "talk");
  assert.equal(asked, pictureTries);
  let on = true;
  const turned = createFaults({ folder: await folderOf(), shot: () => (on ? ((on = false), Promise.resolve({ why: "talk" as const })) : null), wait: async () => undefined });
  await turned.save(ask, scene, start);
  await settled(async () => (await turned.list(start))[0].picture === "off");
});

test("a picture that comes in after its report was deleted isn't kept", async () => {
  const folder = await folderOf();
  const shot = Promise.withResolvers<WallShot>();
  const faults = createFaults({ folder, shot: () => shot.promise });
  const { fault } = await faults.save(ask, scene, start);
  await faults.remove(fault.id, start);
  shot.resolve({ page: "map", jpeg });
  await new Promise((done) => setTimeout(done, 20));
  await faults.list(start);
  assert.deepEqual(await readdir(folder), [faultsFileName]);
});

test("a picture still waiting after a restart reads as failed", async () => {
  const folder = await folderOf();
  await createFaults({ folder, shot: () => new Promise(() => undefined) }).save(ask, scene, start);
  const again = createFaults({ folder });
  assert.equal((await again.list(later(60_000)))[0].picture, "waiting");
  assert.equal((await again.list(later(4 * 60_000)))[0].picture, "failed");
});

test("a damaged file is set aside, and Forget takes it, the pictures and the half hour in memory", async () => {
  const folder = await folderOf();
  await mkdir(folder, { recursive: true });
  await writeFile(join(folder, faultsFileName), "{");
  await writeFile(join(folder, "0a1b2c3d.jpg"), jpeg);
  const faults = createFaults({ folder });
  assert.deepEqual([await faults.list(start), await readdir(folder)], [[], [`${faultsFileName}.bad`]]);
  faults.turn(said, start);
  await faults.save(ask, scene, start);
  assert.equal(await faults.clear(), 1);
  await assert.rejects(readdir(folder), { code: "ENOENT" });
  assert.deepEqual((await faults.save(ask, scene, start)).fault.turns, []);
  assert.equal(readFaultsFile(JSON.stringify({ faults: [{ id: "../../x" }] })), null);
});

test("a turn, a page's error and a report are each taken only in their own shape", () => {
  assert.deepEqual(readTurn(said), said);
  assert.equal(readTurn({ ...said, said: "two\n\nlines \u202e" })?.said, "two lines");
  assert.deepEqual(readTurn({ ...said, said: null, missing: "outside" })?.missing, "outside");
  for (const bad of [null, {}, { ...said, where: "wall" }, { ...said, more: 1 }, { ...said, missing: "outside" }, { ...said, missing: "no" }, { ...said, asked: 4 }]) assert.equal(readTurn(bad), null, JSON.stringify(bad));
  const error = { at: start.toISOString(), what: "x is not a function", where: "app.js:12" };
  assert.deepEqual(readPageErrors([error], start.getTime()), [error]);
  assert.equal(readPageErrors([{ ...error, at: later(99_000).toISOString() }], start.getTime())?.[0].at, start.toISOString());
  for (const bad of [{}, [{ ...error, what: 4 }], [{ ...error, more: 1 }], Array(11).fill(error)]) assert.equal(readPageErrors(bad, 0), null);
  const isPage = (id: string) => id === "travel";
  const pressed = { words: "stuck", from: "button", page: { page: "travel", view: "now" }, errors: [error] };
  assert.deepEqual(readFaultAsk(pressed, true, isPage, start.getTime()), { from: "button", words: "stuck", phone: { page: "travel", view: "now" }, pageErrors: [error] });
  assert.deepEqual(readFaultAsk({ words: "", from: "phone" }, false, isPage, 0), { from: "phone", words: "", phone: null, pageErrors: [] });
  for (const [bad, login] of [[pressed, false], [{ ...pressed, from: "room" }, true], [{ words: "x", from: "room", errors: [] }, false], [{ ...pressed, page: { page: "nowhere", view: null } }, true], [{ ...pressed, words: 4 }, true]] as const) assert.equal(readFaultAsk(bad, login, isPage, 0), null, JSON.stringify(bad));
});

test("nothing that happened in guest mode is in a report, whichever end of it the half hour catches", () => {
  const event = (kind: string, facts = {}) => ({ at: start.toISOString(), kind, facts });
  const to = event("mode.switched", { from: "normal", to: "guest" });
  const from = event("mode.switched", { from: "guest", to: "normal" });
  const kinds = (events: ReturnType<typeof event>[]) => withoutGuest(events).map((one) => one.kind);
  assert.deepEqual(kinds([event("a"), to, event("b"), from, event("c")]), ["a", "c"]);
  assert.deepEqual(kinds([event("b"), from, event("c")]), ["c"], "it was already on when the half hour began");
  assert.deepEqual(kinds([event("a"), to, event("b")]), ["a"]);
  assert.deepEqual(kinds([event("a"), to, event("b"), from, event("c"), to, event("d"), from, event("e")]), ["a", "c", "e"]);
});
