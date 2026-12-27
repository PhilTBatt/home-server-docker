// @ts-check
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";
import * as pages from "./drive-shared.js";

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
  const report = { v: 1, boot: "51d00c7a", n: 1, got: 0, pretend: false, wheels: [0.4, 0.4], stopped: null, sweep: [{ a: -30, mm: 412 }], at: { x: 120, y: -40, turn: 85 }, battery: null };
  const sticks = { v: 1, boot: "9f3a1c2e", n: 1, kind: "nunchuk", go: false, drive: 0, slide: 0, spin: 0, buttons: 0 };
  session.robot(robot.id, robot.name, report);
  session.ready("robot", { v: 1, boot: "0a0a0a0a", name: "Robot", kind: "phone", after: -1 });
  session.sticks(pad.id, pad.name, sticks);
  at += 50;
  session.sticks(pad.id, pad.name, { ...sticks, n: 2, go: true, drive: 0.62 });
  const driving = pages.readLook(JSON.parse(JSON.stringify(session.look())));
  assert.deepEqual([driving?.on, driving?.driver?.drive, driving?.stopped, driving?.echoes.length, driving?.cameras.length], [true, 0.62, null, 1, 1]);
  at += 50;
  session.sticks(pad.id, pad.name, { ...sticks, n: 3, buttons: pages.buttons.menu });
  const menu = pages.readLook(JSON.parse(JSON.stringify(session.look())));
  assert.deepEqual([menu?.menu, menu?.stopped], [true, "menu"]);
});
