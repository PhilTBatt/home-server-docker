// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createTurned, isTurn } from "./nunchuk-turn.js";
import { createEased, radians, turnsIt } from "./wall-turned.js";

function rig(still = false) {
  /** @type {((now: number) => void)[]} */
  const frames = [];
  let now = 0;
  const seen = { cam: { yaw: 10, pitch: 20, zoom: 2 } };
  const turned = createTurned({ read: () => seen.cam, write: (cam) => void (seen.cam = cam), turned: (cam, by) => ({ yaw: cam.yaw + by.yaw, pitch: Math.min(60, cam.pitch + by.pitch), zoom: cam.zoom * by.zoom }) }, { frame: (run) => frames.push(run), still: () => still });
  const run = (count = 200) => {
    let drawn = 0;
    for (; drawn < count && frames.length > 0; drawn += 1) frames.shift()?.(now += 16);
    return drawn;
  };
  return { seen, turned, run, frames };
}
/** @param {{ yaw: number, pitch: number, zoom: number }} cam */
const near = (cam) => [cam.yaw, cam.pitch, cam.zoom].map((one) => Math.round(one * 10) / 10 + 0);

test("a studio's own camera follows the Nunchuk smoothly, stops asking for frames once it's there, and a pose past its end comes back to where it was", () => {
  const { seen, turned, run, frames } = rig();
  turned.look({ yaw: 40, pitch: 42, zoom: 1.5 });
  turned.look({ yaw: 40, pitch: 42, zoom: 1.5 });
  assert.equal(frames.length, 1);
  run(4);
  assert.ok(seen.cam.yaw > 10 && seen.cam.yaw < 50, "it's on its way");
  assert.ok(run() < 200);
  assert.deepEqual([near(seen.cam), frames.length], [[50, 30, 3], 0]);
  turned.look({ yaw: 40, pitch: 85, zoom: 1.5 });
  run();
  assert.equal(seen.cam.pitch, 60);
  turned.look({ yaw: 350, pitch: 42, zoom: 1.5 });
  run();
  assert.deepEqual(near(seen.cam), [0, 30, 3], "the short way round, and no slack from the end it hit");
});

test("a finger's turn is carried on from, and a tap of Z goes back to where the finger left it", () => {
  const { seen, turned, run } = rig();
  turned.look({ yaw: 40, pitch: 32, zoom: 1 });
  run();
  seen.cam = { yaw: 100, pitch: 5, zoom: 1 };
  turned.look({ yaw: 60, pitch: 32, zoom: 1 });
  run();
  assert.deepEqual(near(seen.cam), [120, 5, 1]);
  turned.look({ yaw: 0, pitch: 32, zoom: 1 });
  run();
  assert.deepEqual(near(seen.cam), [100, 5, 1]);
  turned.end();
  turned.look({ yaw: 90, pitch: 32, zoom: 1 });
  run();
  assert.deepEqual(near(seen.cam), [100, 5, 1]);
});

test("with less motion or low power it goes straight there, and nonsense isn't a turn", () => {
  const { seen, turned, run } = rig(true);
  turned.look({ yaw: 40, pitch: 32, zoom: 1 });
  assert.equal(run(), 1);
  assert.deepEqual(near(seen.cam), [50, 20, 2]);
  assert.deepEqual([null, {}, { yaw: 1, pitch: 2, zoom: 0 }, { yaw: "1", pitch: 2, zoom: 1 }].map(isTurn), [false, false, false, false]);
  const eased = createEased();
  assert.deepEqual(eased(radians(null), 5, true), { yaw: 0, pitch: 0, zoom: 1 });
});

test("the TV and the hub agree on which pages have something to turn", () => {
  const hub = readFileSync(new URL("../api/src/modules/nunchuk/turning.ts", import.meta.url), "utf8");
  for (const word of ['draw.thing === "circuit" || draw.thing === "outline" || draw.thing === "pc"', 'draw.look === "drive"', 'page === "printer" && tab === "printer" && typeof draw.shape === "string"']) assert.ok(hub.includes(word) && turnsIt.toString().includes(word), word);
  assert.deepEqual([turnsIt("bench", "bench", { thing: "circuit" }), turnsIt("bench", "bench", { thing: "none" }), turnsIt("robots", "robots", { look: "walk", settings: { goal: "far" } }), turnsIt("robots", "familytree", { look: "family" }), turnsIt("music", "music", null)], [true, false, true, false, false]);
});
