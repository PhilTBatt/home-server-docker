import assert from "node:assert/strict";
import Fastify from "fastify";
import { test } from "node:test";
import { createJarvisDesk } from "../wall/jarvis.js";
import { pageShownMs } from "../wall/pages.js";
import { createLogStore, type LogStore } from "./log-store.js";
import { usualSetup } from "./shared.js";
import { drivePage, setUpDriveMode, tickEveryMs, type DriveModeSetUp } from "./setup.js";

const nap = (ms: number) => new Promise((done) => setTimeout(done, ms));

test("while drive mode's on the wall's drive page never goes away by itself, one that was asked to stay longer still does, and another page is left alone", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  let at = 1_000_000;
  const desk = createJarvisDesk();
  const app = Fastify();
  t.after(() => app.close());
  const studio = { join: () => {}, stop: () => {}, look: () => {} } as unknown as DriveModeSetUp["studio"];
  const gadgets = { gadgets: {}, takeOver: () => {} } as unknown as DriveModeSetUp["gadgets"];
  const session = setUpDriveMode(app, { prefix: "/drive", on: true, kept: { load: async () => usualSetup, save: async () => {} }, logs: createLogStore({ folder: "/nowhere" }), now: () => at, origins: [], guest: () => false, locked: () => false, held: () => false, gadgets, studio, wall: desk });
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

test("whatever goes wrong with a drive's log, the drive goes on, stop still stops, and it's said once", async (t) => {
  const said: string[] = [];
  const app = Fastify({ logger: { level: "warn", stream: { write: (line: string) => void said.push((JSON.parse(line) as { msg: string }).msg) } } });
  t.after(() => app.close());
  let add: LogStore["add"] = async () => {
    throw new Error("the disk is full");
  };
  const logs: LogStore = { ...createLogStore({ folder: "/nowhere" }), add: (log) => add(log) };
  const studio = { join: () => {}, stop: () => {}, look: () => {} } as unknown as DriveModeSetUp["studio"];
  const gadgets = { gadgets: {}, takeOver: () => {} } as unknown as DriveModeSetUp["gadgets"];
  const session = setUpDriveMode(app, { prefix: "/drive", on: true, kept: { load: async () => usualSetup, save: async () => {} }, logs, origins: [], guest: () => false, locked: () => false, held: () => false, gadgets, studio, wall: createJarvisDesk() });
  await app.ready();
  let n = 0;
  const drive = async (after: () => void = () => {}) => {
    session.start("real");
    for (let step = 0; step < 26; step += 1) {
      session.sticks("n", "N", { v: 1, boot: "9f3a1c2e", n: (n += 1), kind: "nunchuk", go: step > 1, drive: 0.5, slide: 0, spin: 0, buttons: 0 });
      session.robot("robot-1", "Robot", { v: 1, boot: "51d00c7a", n, got: 0, pretend: false, wheels: [0.5, 0.5], stopped: null, sweep: [], at: { x: 0, y: n, turn: 0 }, battery: null });
      if (step === 5) after();
      await nap(tickEveryMs);
    }
    assert.equal(session.isOn(), true);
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
  });
  assert.deepEqual([said.splice(0), saved], [["this drive's log broke, so it isn't being kept"], 0]);
  session.look = look;
  await drive();
  assert.deepEqual([said, saved], [[], 1], "and the next drive is kept again");
  assert.ok(long > 1000 && long < 2200, `only the next one: ${long}`);
});
