// @ts-check
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";
import { cardOf, endedMs, endOf, endWhys, goals, lettersMost, muches, readTold, ways } from "./drive-himself.js";

registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith(".") && specifier.endsWith(".js") && context.parentURL?.endsWith(".ts")) {
      const typed = new URL(specifier.replace(/\.js$/, ".ts"), context.parentURL);
      if (existsSync(typed)) return next(typed.href, context);
    }
    return next(specifier, context);
  },
});

const module = (/** @type {string} */ name) => import(new URL(`../api/src/modules/${name}.ts`, import.meta.url).href);
const hub = await module("drive/himself-shared");
const { createHimself } = await module("drive/himself");
const { createSession } = await module("drive/session");
const { createLookCount } = await module("benchcam/looks");
const { jpegOf } = await module("drive/test-jpeg");

test("the page knows every goal, way and ending the hub has, room for all its words, and how long an ending's kept", () => {
  assert.deepEqual([[...hub.goals], [...hub.ways], [...hub.muches]], [[...goals], [...ways], [...muches]]);
  assert.deepEqual(Object.keys(hub.endWords).sort(), [...endWhys].sort());
  assert.deepEqual([hub.selfTimes.endedKeptMs, hub.selfLimits.asked <= lettersMost.asked, hub.selfLimits.words <= lettersMost.say, hub.selfLimits.words <= lettersMost.saw], [endedMs, true, true, true]);
  for (const say of Object.values(hub.endWords)) assert.ok(say.length <= lettersMost.ended, say);
  for (const way of ways) for (const much of muches) assert.ok(hub.doesOf(way, much).length <= lettersMost.does);
});

test("the hub's own answer is one the page reads at every step of a go, and after it", () => {
  let at = 1_000_000;
  const session = createSession({ now: () => at });
  const himself = createHimself({ session, now: () => at, guest: () => false, locked: () => false, bedtime: () => false, looks: createLookCount(60), ended: () => undefined });
  const told = () => readTold(JSON.parse(JSON.stringify(himself.told())));
  const photo = jpegOf(160, 120, (/** @type {number} */ x, /** @type {number} */ y) => 128 + 90 * Math.sin(x / 9) * Math.cos(y / 7));
  let n = 0;
  const pass = (/** @type {number} */ ms) => {
    for (const end = at + ms; at < end; at += 50) {
      session.picture("robot", "77aa01fe", photo);
      session.robotTold("robot-1");
      session.robot("robot-1", "Rover", { v: 1, boot: "51d00c7a", n: (n += 1), got: 0, pretend: false, wheels: [0, 0], stopped: null, sweep: [{ a: 0, mm: 2000 }], at: { x: 0, y: 0, turn: 0 }, battery: 5 });
      session.tick();
      himself.tick();
    }
  };
  assert.equal(told()?.on, false);
  session.start("real");
  session.ready("robot", { v: 1, boot: "77aa01fe", name: "Robot", kind: "phone", after: -1 });
  himself.signs("robot", "77aa01fe");
  pass(500);
  const { go } = himself.start({ goal: "find", words: "find the red ball" });
  assert.equal(cardOf({ told: told() }).big, "Looking");
  /** @type {any} */
  let looked = "wait";
  for (let turn = 0; turn < 60 && looked === "wait"; turn++) {
    pass(100);
    looked = himself.look(go);
  }
  assert.equal(cardOf({ told: told() }).big, "Thinking", JSON.stringify(himself.told()));
  assert.ok("does" in himself.plan({ go, picture: looked.picture, way: "forward", much: "little", say: "I'll go forward a little.", saw: "A sofa." }));
  const next = cardOf({ told: told() });
  assert.deepEqual([next.big, next.say, next.saw, next.asked, told()?.picture], ["Next: forward a little", "“I'll go forward a little.”", "He saw: A sofa.", "You asked: find the red ball", himself.frame()?.n]);
  himself.move(go, looked.picture);
  for (let turn = 0; turn < 40 && told()?.phase !== "moving"; turn++) pass(50);
  assert.equal(cardOf({ told: told() }).big, "Now: forward a little");
  himself.end("found", "Found it.");
  assert.deepEqual([told()?.on, told()?.picture, endOf(told()?.ended ?? null)?.say, himself.frame()], [false, null, "Found it.", null]);
});
