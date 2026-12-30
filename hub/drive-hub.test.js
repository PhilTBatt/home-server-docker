// @ts-check
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";
import { fakeClock } from "./drive-rig.js";
import * as pages from "./drive-shared.js";
import { createEyes, viewLanes } from "./drive-view.js";

registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith(".") && specifier.endsWith(".js") && context.parentURL?.endsWith(".ts")) {
      const typed = new URL(specifier.replace(/\.js$/, ".ts"), context.parentURL);
      if (existsSync(typed)) return next(typed.href, context);
    }
    return next(specifier, context);
  },
});

const module = (/** @type {string} */ name) => import(new URL(`../api/src/modules/drive/${name}.ts`, import.meta.url).href);
const hub = await module("shared");
const readers = await module("messages");
const { createSession } = await module("session");
const examples = JSON.parse(readFileSync(new URL("./drive-examples.json", import.meta.url), "utf8"));

test("the hub's times, limits, buttons, kinds and words are the pages' own", () => {
  for (const name of /** @type {const} */ (["times", "limits", "buttons", "buttonsMost", "wheelKinds", "sticksKinds"])) assert.deepEqual(hub[name], pages[name], name);
  assert.deepEqual([...hub.robotStops, "off", "no-robot", "menu", "let-go"].sort(), Object.keys(pages.stopWords).sort());
});

test("the hub reads every example as it says, good and bad", () => {
  const read = { sticks: readers.readSticks, report: readers.readReport, ready: readers.readReady, setup: readers.readSetup };
  for (const [kind, reader] of Object.entries(read)) {
    assert.ok(examples[kind].length >= 5, kind);
    for (const one of examples[kind]) {
      const found = reader(one.body);
      assert.equal(found !== null, one.ok, `${kind}: ${one.name}`);
      if (one.ok) assert.deepEqual(found, one.body, `${kind}: ${one.name}`);
    }
  }
});

test("a stick is bent and rounded the same on both sides", () => {
  for (const one of examples.bend) assert.equal(hub.bend(one.value, one.dead, one.full, one.curve), one.want, JSON.stringify(one));
  for (const value of [0, -0, 0.12345, -1, 0.0004]) assert.ok(Object.is(hub.tidy(value), pages.tidy(value)), String(value));
});

test("what the hub's session shows is what a page can read, off, driving with an echo and a camera, and with the menu up", () => {
  let at = 1_000;
  const session = createSession({ now: () => at });
  assert.notEqual(pages.readLook(session.look()), null);
  session.start("real");
  const robot = { id: "robot-1", name: "Robot" };
  const pad = { id: "nunchuk-1", name: "Nunchuk" };
  const report = { v: 1, boot: "51d00c7a", n: 1, got: 0, pretend: false, wheels: [0.4, 0.4], stopped: null, sweep: [{ a: -30, mm: 412 }], at: { x: 120, y: -40, turn: 85 }, battery: 5.3, live: { told: [1727, 1273], felt: [true, null] } };
  const sticks = { v: 1, boot: "9f3a1c2e", n: 1, kind: "nunchuk", go: false, drive: 0, slide: 0, spin: 0, buttons: 0 };
  session.robot(robot.id, robot.name, report);
  session.ready("robot", { v: 1, boot: "0a0a0a0a", name: "Robot", kind: "phone", after: -1 });
  session.sticks(pad.id, pad.name, sticks);
  at += 50;
  session.sticks(pad.id, pad.name, { ...sticks, n: 2, go: true, drive: 0.62 });
  const driving = pages.readLook(JSON.parse(JSON.stringify(session.look())));
  assert.deepEqual([driving?.on, driving?.driver?.drive, driving?.stopped, driving?.echoes.length, driving?.cameras.length], [true, 0.62, null, 1, 1]);
  assert.deepEqual([driving?.battery, driving?.live, driving?.wiring], [report.battery, report.live, false]);
  assert.equal(pages.readLook(JSON.parse(JSON.stringify(session.wiring(true))))?.wiring, true);
  at += 50;
  session.sticks(pad.id, pad.name, { ...sticks, n: 3, buttons: pages.buttons.menu });
  const menu = pages.readLook(JSON.parse(JSON.stringify(session.look())));
  assert.deepEqual([menu?.menu, menu?.stopped], [true, "menu"]);
});

test("a screen asks the hub for one picture at a time and waits for the next, however fast the hub answers", async () => {
  const { clock, pass } = fakeClock();
  const session = createSession({ now: clock.now });
  session.start("real");
  session.ready("robot", { v: 1, boot: "0a0a0a0a", name: "Robot", kind: "phone", after: -1 });
  let asks = 0;
  /** @type {Set<() => void>} */
  const waiting = new Set();
  const ask = async (/** @type {string} */ path, /** @type {RequestInit | undefined} */ init) => {
    asks += 1;
    const after = Number(path.split("after=")[1]);
    const end = clock.now() + pages.times.pictureWaitMs;
    let found = session.see("robot", after);
    while (found === "nothing new" && clock.now() < end) {
      await new Promise((done, failed) => {
        const wake = () => {
          waiting.delete(wake);
          clock.unlater(timer);
          done(undefined);
        };
        const timer = clock.later(wake, end - clock.now());
        waiting.add(wake);
        init?.signal?.addEventListener("abort", () => failed(new Error("aborted")));
      });
      found = session.see("robot", after, false);
    }
    await new Promise((done) => clock.later(() => done(undefined), 2));
    return found === "nothing new" ? new Response(null, { status: 204 }) : new Response(new Blob([found.bytes]), { status: 200, headers: { "x-frame": String(found.n), "x-age-ms": String(found.ageMs) } });
  };
  const eyes = createEyes({ ask, clock, trips: { note() {}, least: () => 0 }, heard() {}, failed() {} });
  eyes.watch([{ id: "robot", lanes: viewLanes, gapMs: 0 }]);
  await pass(20);
  const send = async (/** @type {number} */ count) => {
    for (let sent = 0; sent < count; sent += 1) {
      session.picture("robot", "0a0a0a0a", Buffer.from("a picture"));
      for (const wake of [...waiting]) wake();
      await pass(pages.limits.pictureEveryMs);
    }
  };
  await send(3);
  asks = 0;
  await send(10);
  assert.ok(eyes.shot("robot")?.n === 13 && asks <= 12, `${asks} asks for 10 pictures, the newest ${eyes.shot("robot")?.n}`);
  asks = 0;
  await pass(pages.times.pictureWaitMs * 2, 100);
  assert.ok(asks <= 8, `${asks} asks while the camera's stuck`);
  await send(3);
  asks = 0;
  await send(10);
  assert.ok(eyes.shot("robot")?.n === 26 && asks <= 12, `${asks} asks for 10 pictures once it's back, the newest ${eyes.shot("robot")?.n}`);
  eyes.watch([]);
});
