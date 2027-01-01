import assert from "node:assert/strict";
import Fastify from "fastify";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { Hand } from "../nunchuk/hand.js";
import { createJarvisDesk } from "../wall/jarvis.js";
import { pageShownMs } from "../wall/pages.js";
import { createFilmStore, type FilmStore } from "./film.js";
import { createLogStore, type LogStore } from "./log-store.js";
import { createRaceStore } from "./race-store.js";
import { filmLong, raceNo } from "./routes.js";
import { usualSetup } from "./shared.js";
import { drivePage, setUpDriveMode, tickEveryMs, type DriveModeSetUp } from "./setup.js";

const noFilms = createFilmStore({ folder: "/nowhere" });
const noRaces = createRaceStore({ file: "/nowhere/race.json" });
const nap = (ms: number) => new Promise((done) => setTimeout(done, ms));
const unheld = { hand: () => ({}) as Hand, choose: async () => "saved" as const, chooseExtras: async () => "saved" as const };

test("while drive mode's on the wall's drive page never goes away by itself, one that was asked to stay longer still does, and another page is left alone", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  let at = 1_000_000;
  const desk = createJarvisDesk();
  const app = Fastify();
  t.after(() => app.close());
  const studio = { join: () => {}, stop: () => {}, look: () => {} } as unknown as DriveModeSetUp["studio"];
  const gadgets = { gadgets: {}, takeOver: () => {} } as unknown as DriveModeSetUp["gadgets"];
  const session = setUpDriveMode(app, { prefix: "/drive", on: true, kept: { load: async () => usualSetup, save: async () => {} }, logs: createLogStore({ folder: "/nowhere" }), films: noFilms, races: noRaces, now: () => at, origins: [], guest: () => false, locked: () => false, held: () => false, gadgets, studio, wall: desk, ...unheld });
  await app.ready();
  const later = async (ms: number) => {
    at += ms;
    t.mock.timers.setTime(at);
    await nap(tickEveryMs * 3);
  };
  const up = () => desk.view(at).page?.id ?? null;
  desk.openPage(drivePage, "jarvis", at, pageShownMs);
  session.start("real");
  for (let minute = 0; minute < 5; minute += 1) {
    await later(60_000);
    assert.equal(up(), drivePage, `after ${minute + 1} minutes`);
  }
  assert.equal(desk.view(at).opens, 1, "and it isn't counted as opened again");
  desk.openPage(drivePage, "words", at, 3_600_000);
  await later(60_000);
  assert.equal(desk.view(at).page?.shownMs, 3_600_000);
  desk.openPage("weather", "words", at, pageShownMs);
  await later(60_000);
  await later(60_000);
  assert.equal(up(), null);
  desk.openPage(drivePage, "words", at, pageShownMs);
  session.stop();
  await later(60_000);
  await later(60_000);
  assert.equal(up(), null, "off, so it goes as any page does");
});

test("if Jarvis's part breaks in the middle of a go, his go ends, the hub stays up and drive mode carries on for a person", async (t) => {
  const app = Fastify();
  t.after(() => app.close());
  const studio = { join: () => {}, stop: () => {}, look: () => {} } as unknown as DriveModeSetUp["studio"];
  const gadgets = { gadgets: { find: () => null }, takeOver: () => {}, heard: () => {} } as unknown as DriveModeSetUp["gadgets"];
  let broken = false;
  const bedtime = (): boolean => {
    if (broken) throw new Error("broken on purpose");
    return false;
  };
  app.addHook("onRequest", async (request) => void Object.assign(request, { caller: "jarvis" }));
  const session = setUpDriveMode(app, { prefix: "/drive", on: true, kept: { load: async () => usualSetup, save: async () => {} }, logs: createLogStore({ folder: "/nowhere" }), films: noFilms, races: noRaces, origins: [], guest: () => false, locked: () => false, held: () => false, gadgets, studio, ...unheld, himself: { on: true, bedtime } });
  await app.ready();
  session.start("pretend");
  const report = (n: number) => session.robot("robot-1", "Rover", { v: 1, boot: "51d00c7a", n, got: 0, pretend: true, wheels: [0, 0], stopped: null, sweep: [], at: null, battery: null });
  report(1);
  session.ready("pretend-robot", { v: 1, boot: "77aa01fe", name: "Robot", kind: "pretend", after: -1 });
  const started = await app.inject({ method: "POST", url: "/drive/himself/go", payload: { goal: "look", words: "have a look round" } });
  assert.equal(started.statusCode, 200, started.body);
  broken = true;
  await nap(tickEveryMs * 4);
  broken = false;
  const told = (await app.inject({ url: "/drive/himself" })).json() as { on: boolean; ended: { why: string } | null };
  assert.deepEqual([told.on, told.ended?.why, session.isOn()], [false, "failed", true]);
  session.sticks("pad-1", "Pad", { v: 1, boot: "9f3a1c2e", n: 1, kind: "pad", go: false, drive: 0, slide: 0, spin: 0, buttons: 0 });
  session.sticks("pad-1", "Pad", { v: 1, boot: "9f3a1c2e", n: 2, kind: "pad", go: true, drive: 0.5, slide: 0, spin: 0, buttons: 0 });
  assert.equal(session.order().go, true);
});

test("while drive mode's on a pad's own presses come before a clip-on's of the same controller, and not a moment longer", async (t) => {
  let at = 1_000_000;
  const app = Fastify();
  t.after(() => app.close());
  const studio = { join: () => {}, stop: () => {}, look: () => {} } as unknown as DriveModeSetUp["studio"];
  const padFirst: (() => boolean)[] = [];
  let first: (press: { gadget: { kind: string }; button: string }) => unknown = () => undefined;
  const gadgets = { gadgets: {}, takeOver: (given: typeof first, on: () => boolean) => void ((first = given), padFirst.push(on)) } as unknown as DriveModeSetUp["gadgets"];
  const session = setUpDriveMode(app, { prefix: "/drive", on: true, kept: { load: async () => usualSetup, save: async () => {} }, logs: createLogStore({ folder: "/nowhere" }), films: noFilms, races: noRaces, now: () => at, origins: [], guest: () => false, locked: () => false, held: () => false, gadgets, studio, ...unheld });
  await app.ready();
  const seen = [padFirst.map((on) => on())];
  session.start("real");
  seen.push(padFirst.map((on) => on()));
  const claims = (kind: string) => ["a", "lb", "menu", "x", "dpad-up"].map((button) => first({ gadget: { kind }, button }));
  assert.deepEqual([claims("clipon"), claims("pad"), claims("shortcuts")], [[{}, {}, {}, null, null], [{}, {}, {}, null, null], [null, null, null, null, null]], "a clip-on's of the buttons that drive are taken too");
  assert.deepEqual(first({ gadget: { kind: "clipon" }, button: "b" }), {}, "the hub takes the page off the wall itself, so B does nothing more there");
  assert.equal(session.isOn(), false, "and its B leaves, as the pad's does");
  const b = (kind: string) => first({ gadget: { kind }, button: "b" });
  session.start("real");
  session.stop();
  at += 5000;
  assert.equal(b("pad"), null, "a B long after the one that left is the wall's");
  session.start("real");
  for (const [n, buttons] of [[1, 0], [2, 16]]) session.sticks("pad-1", "Pad", { v: 1, boot: "9f3a1c2e", n, kind: "pad", go: false, drive: 0, slide: 0, spin: 0, buttons });
  assert.equal(session.isOn(), false);
  at += 1200;
  assert.deepEqual([b("clipon"), b("shortcuts")], [{}, null], "the same B heard again by a slow clip-on");
  at += 400;
  assert.equal(b("clipon"), null, "and the next one is the wall's again");
  session.start("real");
  session.stop();
  seen.push(padFirst.map((on) => on()));
  assert.deepEqual(seen, [[false], [true], [false]]);
});

test("a video that breaks stops recording and nothing else, and goes with a drive that couldn't be saved", async (t) => {
  const said: string[] = [];
  const app = Fastify({ logger: { level: "warn", stream: { write: (line: string) => void said.push((JSON.parse(line) as { msg: string }).msg) } } });
  t.after(() => app.close());
  const did: string[] = [];
  let write: FilmStore["write"] = (id) => ({ add: () => "kept", end: (keep) => void did.push(`${keep ? "kept" : "dropped"} ${id.length}`) });
  let add: LogStore["add"] = async () => {};
  const films: FilmStore = { ...noFilms, write: (id) => write(id), remove: async () => did.push("removed") > 0 };
  const logs: LogStore = { ...createLogStore({ folder: "/nowhere" }), add: (log) => add(log) };
  const studio = { join: () => {}, stop: () => {}, look: () => {} } as unknown as DriveModeSetUp["studio"];
  const gadgets = { gadgets: {}, takeOver: () => {} } as unknown as DriveModeSetUp["gadgets"];
  const session = setUpDriveMode(app, { prefix: "/drive", on: true, kept: { load: async () => usualSetup, save: async () => {} }, logs, films, races: noRaces, origins: [], guest: () => false, locked: () => false, held: () => false, gadgets, studio, wall: createJarvisDesk(), ...unheld });
  await app.ready();
  let n = 0;
  let again = false;
  const drive = async (steps = 26) => {
    session.start("real");
    session.ready("robot", { v: 1, boot: "77aa01fe", name: "Robot", kind: "phone", after: -1 });
    session.film(true);
    for (let step = 0; step < steps; step += 1) {
      session.sticks("n", "N", { v: 1, boot: "9f3a1c2e", n: (n += 1), kind: "nunchuk", go: step > 1, drive: 0.5, slide: 0, spin: 0, buttons: 0 });
      session.robot("robot-1", "Robot", { v: 1, boot: "51d00c7a", n, got: 0, pretend: false, wheels: [0.5, 0.5], stopped: null, sweep: [], at: { x: 0, y: n, turn: 0 }, battery: null });
      session.see("robot", -1);
      session.picture("robot", "77aa01fe", Buffer.from("a picture"));
      if (again && step === 12) session.film(true);
      await nap(tickEveryMs);
    }
    const still = [session.isOn(), session.filming()];
    session.stop();
    await nap(20);
    return still;
  };
  assert.deepEqual([await drive(), did.splice(0), said.splice(0)], [[true, true], ["kept 8"], []]);
  assert.deepEqual([await drive(10), did.splice(0)], [[true, true], ["dropped 8"]], "too short to be a drive");
  add = async () => {
    throw new Error("the disk is full");
  };
  assert.deepEqual([await drive(), did.splice(0), said.splice(0)], [[true, true], ["kept 8", "removed"], ["a drive's log couldn't be saved"]]);
  add = async () => {};
  write = () => {
    throw new Error("broken");
  };
  assert.deepEqual([await drive(), said.splice(0)], [[true, false], ["the video of this drive stopped by itself"]]);
  write = () => ({ add: () => "full", end: (keep) => void did.push(keep ? "kept" : "dropped") });
  did.length = 0;
  assert.deepEqual([await drive(), did.splice(0), said.splice(0)], [[true, false], ["kept"], ["the video of this drive stopped by itself"]], "what it had is still kept");
  let writers = 0;
  write = () => ({ add: () => ((writers += 1) === 1 ? "gone" : "kept"), end: (keep) => void did.push(keep ? "kept" : "dropped") });
  again = true;
  assert.deepEqual([await drive(), did.splice(0), said.splice(0)], [[true, true], ["dropped", "kept"], ["the video of this drive stopped by itself"]], "Record works again after one was forgotten");
});

test("Record pressed in one go of drive mode never turns on in the next, and one whose video is full says so", async (t) => {
  const app = Fastify();
  t.after(() => app.close());
  app.decorateRequest("caller", "login");
  let answer: (is: boolean) => void = () => {};
  let slow = true;
  const films: FilmStore = { ...noFilms, list: () => Promise.reject(new Error("the disk is broken")), room: () => (slow ? new Promise((done) => (answer = done)) : Promise.resolve(true)), write: () => ({ add: () => "full", end: () => {} }) };
  const studio = { join: () => {}, stop: () => {}, look: () => {} } as unknown as DriveModeSetUp["studio"];
  const gadgets = { gadgets: { byToken: () => null }, takeOver: () => {} } as unknown as DriveModeSetUp["gadgets"];
  const origin = "https://hub.home";
  const session = setUpDriveMode(app, { prefix: "/drive", on: true, kept: { load: async () => usualSetup, save: async () => {} }, logs: createLogStore({ folder: "/nowhere" }), films, races: noRaces, origins: [origin], guest: () => false, locked: () => false, held: () => false, gadgets, studio, wall: createJarvisDesk(), ...unheld });
  const press = () => app.inject({ method: "POST", url: "/drive/film", headers: { origin, "sec-fetch-site": "same-origin", "content-type": "application/json" }, payload: { on: true } });
  await app.ready();
  session.start("real");
  const pressed = press();
  await nap(50);
  session.stop();
  session.start("real");
  answer(true);
  assert.deepEqual([(await pressed).statusCode, session.filming()], [409, false]);
  slow = false;
  assert.deepEqual((await app.inject({ url: "/drive/logs" })).json(), { logs: [], films: {} }, "videos that can't be listed don't hide the drives");
  assert.deepEqual([(await press()).json(), session.filming()], [{ on: true }, true]);
  session.ready("robot", { v: 1, boot: "77aa01fe", name: "Robot", kind: "phone", after: -1 });
  for (let step = 1; step < 8; step += 1) {
    session.sticks("n", "N", { v: 1, boot: "9f3a1c2e", n: step, kind: "nunchuk", go: step > 1, drive: 0.5, slide: 0, spin: 0, buttons: 0 });
    session.robot("robot-1", "Robot", { v: 1, boot: "51d00c7a", n: step, got: 0, pretend: false, wheels: [0.5, 0.5], stopped: null, sweep: [], at: { x: 0, y: step, turn: 0 }, battery: null });
    session.picture("robot", "77aa01fe", Buffer.from("a picture"));
    await nap(tickEveryMs);
  }
  assert.deepEqual([session.filming(), (await press()).json()], [false, filmLong]);
});

test("half a video is cleared up as the hub starts, with nobody opening the page, and with drive mode switched off too", async (t) => {
  for (const on of [true, false]) {
    const folder = await mkdtemp(join(tmpdir(), "drive-half-"));
    t.after(() => rm(folder, { recursive: true, force: true }));
    await writeFile(join(folder, "0000000a.film.part"), "a picture of a room");
    const app = Fastify();
    t.after(() => app.close());
    const studio = { join: () => {}, stop: () => {}, look: () => {} } as unknown as DriveModeSetUp["studio"];
    const gadgets = { gadgets: {}, takeOver: () => {} } as unknown as DriveModeSetUp["gadgets"];
    setUpDriveMode(app, { prefix: "/drive", on, kept: { load: async () => usualSetup, save: async () => {} }, logs: createLogStore({ folder: "/nowhere" }), films: createFilmStore({ folder }), races: noRaces, origins: [], guest: () => false, locked: () => false, held: () => false, gadgets, studio, wall: createJarvisDesk(), ...unheld });
    await app.ready();
    await nap(50);
    assert.deepEqual(await readdir(folder), [], String(on));
  }
});

test("whatever goes wrong with a drive's log, the drive goes on, stop still stops, and it's said once", async (t) => {
  const said: string[] = [];
  const app = Fastify({ logger: { level: "warn", stream: { write: (line: string) => void said.push((JSON.parse(line) as { msg: string }).msg) } } });
  t.after(() => app.close());
  app.decorateRequest("caller", "login");
  let add: LogStore["add"] = async () => {
    throw new Error("the disk is full");
  };
  const logs: LogStore = { ...createLogStore({ folder: "/nowhere" }), add: (log) => add(log) };
  const origin = "http://hub.home";
  const studio = { join: () => {}, stop: () => {}, look: () => {} } as unknown as DriveModeSetUp["studio"];
  const gadgets = { gadgets: { byToken: () => null }, takeOver: () => {} } as unknown as DriveModeSetUp["gadgets"];
  const session = setUpDriveMode(app, { prefix: "/drive", on: true, kept: { load: async () => usualSetup, save: async () => {} }, logs, films: noFilms, races: noRaces, origins: [origin], guest: () => false, locked: () => false, held: () => false, gadgets, studio, wall: createJarvisDesk(), ...unheld });
  await app.ready();
  let n = 0;
  const drive = async (after: () => void = () => {}, last: () => Promise<void> = async () => {}) => {
    session.start("real");
    for (let step = 0; step < 26; step += 1) {
      session.sticks("n", "N", { v: 1, boot: "9f3a1c2e", n: (n += 1), kind: "nunchuk", go: step > 1, drive: 0.5, slide: 0, spin: 0, buttons: 0 });
      session.robot("robot-1", "Robot", { v: 1, boot: "51d00c7a", n, got: 0, pretend: false, wheels: [0.5, 0.5], stopped: null, sweep: [], at: { x: 0, y: n, turn: 0 }, battery: null });
      if (step === 5) after();
      await nap(tickEveryMs);
    }
    assert.equal(session.isOn(), true);
    await last();
    session.stop();
    await nap(20);
    assert.equal(session.isOn(), false);
  };
  await drive();
  assert.deepEqual(said.splice(0), ["a drive's log couldn't be saved"]);
  add = () => {
    throw new Error("straight away");
  };
  await drive();
  assert.deepEqual(said.splice(0), ["this drive's log broke, so it isn't being kept"]);
  let saved = 0;
  let long = 0;
  add = async (log) => {
    saved += 1;
    long = log.head.lengthMs;
  };
  const { look } = session;
  await drive(() => {
    session.look = () => {
      throw new Error("a tick that breaks");
    };
  }, async () => {
    const race = await app.inject({ method: "POST", url: "/drive/race", headers: { origin, "sec-fetch-site": "same-origin", "content-type": "application/json" }, payload: { do: "start" } });
    assert.deepEqual([race.statusCode, race.json()], [409, { error: raceNo["no robot"] }], "a race that's broken doesn't take a start line it would never time");
  });
  assert.deepEqual([said.splice(0), saved], [["this drive's log broke, so it isn't being kept", "the race broke, so there's no more of it in this drive"], 0]);
  session.look = look;
  await drive();
  assert.deepEqual([said, saved], [[], 1], "and the next drive is kept again");
  assert.ok(long > 1000 && long < 2200, `only the next one: ${long}`);
});
