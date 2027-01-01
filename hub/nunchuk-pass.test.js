// @ts-check
import assert from "node:assert/strict";
import test, { mock } from "node:test";
import "./drive-sticks.js";
import { passNunchuk } from "./nunchuk-pass.js";

test("an extra button gets through in the quiet minute after a refusal, with the rest before it, and nothing else does", async () => {
  mock.timers.enable({ apis: ["setInterval", "setTimeout", "Date"], now: 1000 });
  const pad = { id: "Home Hub Nunchuk", index: 0, connected: true, mapping: "", axes: [0, 0, 0, 41 / 127], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
  const page = Object.assign(new EventTarget(), { navigator: { getGamepads: () => [pad] }, document: Object.assign(new EventTarget(), { visibilityState: "visible", hasFocus: () => true }), matchMedia: () => ({ matches: false }) });
  /** @type {any[]} */
  const got = [];
  let status = 423;
  const kept = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: page.navigator });
  Object.assign(globalThis, { window: page });
  mock.method(performance, "now", () => Date.now());
  mock.method(globalThis, "fetch", async (/** @type {string} */ _path, /** @type {any} */ ask) => {
    got.push(JSON.parse(ask.body));
    return new Response(JSON.stringify({ v: 1, set: "music" }), { status });
  });
  const beat = async (/** @type {number} */ ms, extra = 0) => {
    for (let gone = 0; gone < ms; gone += 20) {
      const size = extra === 0 ? 41 : 20 + extra;
      pad.axes[3] = (Math.sign(pad.axes[3] ?? 1) * -size) / 127;
      mock.timers.tick(20);
      await new Promise((done) => setImmediate(done));
    }
  };
  try {
    let refused = 0;
    passNunchuk({ refused: () => void (refused += 1) });
    await beat(200);
    await beat(100, 36);
    await beat(3000);
    assert.deepEqual([got.length, refused], [1, 1]);
    status = 200;
    await beat(100, 2);
    await beat(60);
    assert.deepEqual(got.slice(1, 3).map((one) => one.extra ?? 0), [0, 2], "the hub hears it up, then down");
    assert.ok(got[1].n > got[0].n && got[2].n > got[1].n);
    await beat(1500);
    assert.ok(got.length > 4, "and the hub said yes, so it's quiet no more");
  } finally {
    page.dispatchEvent(new Event("gamepaddisconnected"));
    mock.timers.reset();
    mock.restoreAll();
    if (kept !== undefined) Object.defineProperty(globalThis, "navigator", kept);
  }
});

test("a drawn move is posted once, again with the same number after a failure and not after a no, and the page is told what came of it", async () => {
  mock.timers.enable({ apis: ["setInterval", "setTimeout", "Date"], now: 1000 });
  const pad = { id: "Home Hub Nunchuk", index: 0, connected: true, mapping: "", axes: [0, 0, 0, 41 / 127], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
  const page = Object.assign(new EventTarget(), { navigator: { getGamepads: () => [pad] }, document: Object.assign(new EventTarget(), { visibilityState: "visible", hasFocus: () => true }), matchMedia: () => ({ matches: false }) });
  const kept = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: page.navigator });
  Object.assign(globalThis, { window: page });
  mock.method(performance, "now", () => Date.now());
  /** @type {any[]} */
  const drawn = [], told = [];
  /** @type {(number | null)[]} */
  let says = [];
  const ran = { did: "ran", ok: true, said: "Circle: lights off", move: "m1" };
  mock.method(globalThis, "fetch", async (/** @type {string} */ path, /** @type {any} */ ask) => {
    if (path !== "/api/air-moves/drawn") return new Response(JSON.stringify({ v: 1, set: "menus" }));
    drawn.push([ask.method, ask.headers, JSON.parse(ask.body)]);
    const status = says.shift();
    if (status === null || status === undefined) throw new TypeError("no network");
    return new Response(JSON.stringify(status === 200 ? ran : { error: "no" }), { status });
  });
  const beat = async (/** @type {number} */ ms, /** @type {number} */ size) => {
    for (let gone = 0; gone < ms; gone += 20) {
      pad.axes[3] = (Math.sign(pad.axes[3] ?? 1) * -size) / 127;
      mock.timers.tick(20);
      await new Promise((done) => setImmediate(done));
    }
  };
  try {
    passNunchuk({ drew: (answer) => told.push(answer) });
    const cases = /** @type {[(number | null)[], number, any[]][]} */ ([[[200], 1, [ran]], [[null, 200], 2, [ran]], [[503, 200], 2, [ran]], [[null, null], 2, [null]], [[502, 500], 2, [null]], [[404], 1, []], [[400], 1, [null]], [[423], 1, [null]]]);
    for (const [i, [answers, posts, tells]] of cases.entries()) {
      says = [...answers];
      drawn.length = told.length = 0;
      await beat(200, 41);
      pad.axes.splice(0, 3, 10 / 127, 20 / 127, -30 / 127);
      await beat(400, 17);
      pad.axes.splice(0, 3, 0, 0, 0);
      await beat(200, 41);
      assert.deepEqual([drawn.length, told], [posts, tells], String(answers));
      const [method, headers, body] = drawn[0];
      assert.deepEqual([method, headers["Content-Type"], Object.keys(body).sort()], ["POST", "application/json", ["boot", "every", "felt", "from", "n", "v"]]);
      assert.deepEqual([body.v, body.n, body.from, body.every, /^[0-9a-f]{8}$/.test(body.boot)], [1, i + 1, "nunchuk", 20, true]);
      assert.ok(body.felt.length >= 18 && body.felt.every((/** @type {number[]} */ one) => String(one) === "10,20,-30"));
      if (drawn.length === 2) assert.deepEqual(drawn[0], drawn[1]);
    }
  } finally {
    page.dispatchEvent(new Event("gamepaddisconnected"));
    mock.timers.reset();
    mock.restoreAll();
    if (kept !== undefined) Object.defineProperty(globalThis, "navigator", kept);
  }
});
