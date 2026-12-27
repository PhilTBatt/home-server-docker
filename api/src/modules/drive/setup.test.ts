import assert from "node:assert/strict";
import Fastify from "fastify";
import { test } from "node:test";
import { createJarvisDesk } from "../wall/jarvis.js";
import { pageShownMs } from "../wall/pages.js";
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
  const session = setUpDriveMode(app, { prefix: "/drive", on: true, kept: { load: async () => usualSetup, save: async () => {} }, now: () => at, origins: [], guest: () => false, locked: () => false, held: () => false, gadgets, studio, wall: desk });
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
