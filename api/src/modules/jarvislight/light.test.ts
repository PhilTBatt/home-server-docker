import assert from "node:assert/strict";
import { test } from "node:test";
import type { Mode } from "../modes/modes.js";
import { modeNames } from "../modes/modes.js";
import { activities, createJarvisDesk, runningMs, type Activity, type JarvisReport } from "../wall/jarvis.js";
import type { Later } from "../wled/lights.js";
import { createJarvisLights, jarvisLightDesk, leastGapMs, lookFor, quietMs, sameLook, type JarvisLight, type JarvisLook } from "./light.js";
import { jarvisLights, withJarvisLight } from "./setup.js";

function clock() {
  let at = 0;
  const waiting: { run: () => void; due: number; live: boolean }[] = [];
  const later: Later = (run, ms) => {
    const one = { run, due: at + ms, live: true };
    waiting.push(one);
    return () => {
      one.live = false;
    };
  };
  const pass = (ms: number) => {
    const until = at + ms;
    for (;;) {
      const next = waiting.filter((one) => one.live && one.due <= until).sort((a, b) => a.due - b.due)[0];
      if (next === undefined) break;
      at = next.due;
      next.live = false;
      next.run();
    }
    at = until;
  };
  return { later, pass, now: () => at };
}

function pretendLight(): JarvisLight & { got: (JarvisLook | null)[]; stops: number } {
  const got: (JarvisLook | null)[] = [];
  const light = { kind: "pretend", got, stops: 0, show: (look: JarvisLook | null) => void got.push(look), settled: async () => undefined, stop: () => void light.stops++ };
  return light;
}

function report(activity: Activity): JarvisReport {
  return { activity, muted: null, heard: null, said: null, lookUp: null };
}

test("a look is the glow's state for what Jarvis is doing, dim at bedtime, and nothing when away or locked", () => {
  assert.deepEqual(activities.map((activity) => lookFor(activity, "normal", false)?.state ?? null), [null, "listening", "listening", "thinking", "thinking", "speaking", null, null]);
  for (const mode of modeNames) {
    const look = lookFor("speaking", mode, false);
    if (mode === "away") assert.equal(look, null);
    else assert.deepEqual(look, { state: "speaking", dim: mode === "bedtime" }, mode);
    assert.equal(lookFor("speaking", mode, true), null, `locked in ${mode}`);
  }
  assert.ok(sameLook(null, null));
  assert.ok(sameLook({ state: "thinking", dim: false }, { state: "thinking", dim: false }));
  assert.ok(!sameLook({ state: "thinking", dim: false }, { state: "thinking", dim: true }));
  assert.ok(!sameLook({ state: "thinking", dim: false }, null));
});

test("every light is told each new state once, the same state again says nothing, and waiting puts them back", () => {
  const time = clock();
  const [one, two] = [pretendLight(), pretendLight()];
  const lights = createJarvisLights({ lights: [one, two], mode: () => "normal", locked: () => false, later: time.later, now: time.now });
  lights.heard("waiting");
  assert.deepEqual(one.got, []);
  lights.heard("heard");
  lights.heard("listening");
  time.pass(leastGapMs);
  lights.heard("thinking");
  time.pass(leastGapMs);
  lights.heard("looking");
  lights.heard("thinking");
  time.pass(leastGapMs);
  lights.heard("speaking");
  time.pass(leastGapMs);
  lights.heard("done");
  time.pass(leastGapMs);
  const wanted = [{ state: "listening", dim: false }, { state: "thinking", dim: false }, { state: "speaking", dim: false }, null];
  assert.deepEqual(one.got, wanted);
  assert.deepEqual(two.got, wanted);
  assert.equal(lights.showing(), null);
});

test("however fast he changes, the lights are told at most once in the gap, and only the newest state", () => {
  const time = clock();
  const one = pretendLight();
  const lights = createJarvisLights({ lights: [one], mode: () => "normal", locked: () => false, later: time.later, now: time.now });
  lights.heard("listening");
  for (const activity of ["thinking", "looking", "speaking", "thinking", "speaking"] as const) {
    time.pass(50);
    lights.heard(activity);
  }
  assert.deepEqual(one.got, [{ state: "listening", dim: false }], "nothing more inside the gap");
  time.pass(leastGapMs);
  assert.deepEqual(one.got, [{ state: "listening", dim: false }, { state: "speaking", dim: false }]);
  lights.heard("listening");
  time.pass(leastGapMs - 251);
  assert.equal(one.got.length, 2, "the gap is counted from the last send");
  time.pass(1);
  assert.equal(one.got.length, 3);
  lights.heard("speaking");
  time.pass(10);
  lights.heard("listening");
  time.pass(leastGapMs);
  assert.equal(one.got.length, 3, "back to what's already showing sends nothing");
});

test("away mode and lockdown show nothing and end a look that's showing, and bedtime is dim", () => {
  const time = clock();
  const one = pretendLight();
  let mode: Mode = "away";
  let locked = false;
  const lights = createJarvisLights({ lights: [one], mode: () => mode, locked: () => locked, later: time.later, now: time.now });
  lights.heard("speaking");
  assert.deepEqual(one.got, []);
  mode = "bedtime";
  lights.heard("speaking");
  assert.deepEqual(one.got, [{ state: "speaking", dim: true }]);
  time.pass(leastGapMs);
  locked = true;
  lights.heard("speaking");
  assert.deepEqual(one.got, [{ state: "speaking", dim: true }, null]);
  time.pass(leastGapMs);
  locked = false;
  mode = "guest";
  lights.heard("speaking");
  assert.deepEqual(one.got[2], { state: "speaking", dim: false }, "a guest sees it too: it says nothing private");
  time.pass(leastGapMs);
  mode = "away";
  lights.heard("speaking");
  assert.equal(one.got[3], null);
});

test("when Jarvis goes quiet without saying he's done, the lights are put back by themselves", () => {
  const time = clock();
  const one = pretendLight();
  const lights = createJarvisLights({ lights: [one], mode: () => "normal", locked: () => false, later: time.later, now: time.now });
  assert.equal(quietMs, runningMs, "as long as the wall waits before it calls him not running");
  lights.heard("speaking");
  time.pass(quietMs - 1);
  lights.heard("speaking");
  time.pass(quietMs - 1);
  assert.deepEqual(one.got, [{ state: "speaking", dim: false }], "each report keeps it going");
  time.pass(1);
  assert.deepEqual(one.got, [{ state: "speaking", dim: false }, null]);
  lights.heard("thinking");
  lights.stop();
  time.pass(quietMs * 2);
  lights.heard("speaking");
  assert.equal(one.got.length, 2, "nothing after stop");
  assert.equal(one.stops, 1);
});

test("the desk still takes every report as before and passes what he's doing on", () => {
  const time = clock();
  const one = pretendLight();
  const plain = createJarvisDesk();
  const desk = jarvisLightDesk(plain, createJarvisLights({ lights: [one], mode: () => "normal", locked: () => false, later: time.later, now: time.now }));
  assert.equal(desk.report(report("thinking"), 1000), 1);
  assert.equal(plain.view(1000).activity, "thinking");
  assert.deepEqual(one.got, [{ state: "thinking", dim: false }]);
  assert.equal(desk.view(1000).seq, 1);
});

test("with the switch off there's no Jarvis light and the desk is the one it was given", () => {
  const deps = { shows: [pretendLight()], mode: (): Mode => "normal", locked: () => false };
  const plain = createJarvisDesk();
  assert.equal(jarvisLights({}, deps), undefined);
  assert.equal(withJarvisLight({}, plain, deps), plain);
  assert.equal(withJarvisLight({}, undefined, deps), undefined);
  const on = withJarvisLight({ jarvisLight: { on: true } }, undefined, deps);
  assert.notEqual(on, undefined);
  on?.report(report("listening"), 5);
  assert.deepEqual(deps.shows[0].got, [{ state: "listening", dim: false }]);
  const wrapped = withJarvisLight({ jarvisLight: { on: true } }, plain, { mode: () => "normal", locked: () => false });
  assert.notEqual(wrapped, plain);
  assert.equal(wrapped?.report(report("speaking"), 9), 1, "no light at all yet is fine");
});
