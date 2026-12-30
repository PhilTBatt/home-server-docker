// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { afterEach, test } from "node:test";
import { testMostMs } from "./drive-menu.js";
import { fakeCanvas, lookOf, pictured } from "./drive-rig.js";
import { calm, mix, sticksOf, times } from "./drive-shared.js";
import { troubleWords } from "./drive-view.js";
import { PageElement, pageEvent } from "./page-dom.js";
import { offline, openPage, replied } from "./page-rig.js";

/** @typedef {import("./drive-shared.js").Look} Look */
/** @typedef {{ parts: any, on: boolean, held: any, there: any[], plugged: boolean, starts: number, stops: number, tilts: number, canTilt: boolean }} StandSticks */

const html = readFileSync(new URL("./drive.html", import.meta.url), "utf8");
const here = /** @type {{ sticks: boolean, pretend: boolean }} */ ({ sticks: true, pretend: true });

registerHooks({
  resolve(specifier, context, next) {
    const which = /^\.\/drive-(sticks|pretend)\.js$/.exec(specifier)?.[1];
    if (which === undefined) return next(specifier, context);
    if (!here[/** @type {"sticks" | "pretend"} */ (which)]) throw new Error("not here");
    const made = which === "sticks" ? "export const createSticks = (parts) => globalThis.driveStand.sticks(parts);" : "export const startPretend = (parts) => globalThis.driveStand.pretend(parts);";
    return { url: `data:text/javascript,${encodeURIComponent(made)}`, shortCircuit: true };
  },
});

/** @type {(() => void)[]} */
const after = [];
afterEach(() => {
  for (const run of after.splice(0)) run();
  Object.assign(here, { sticks: true, pretend: true });
});

/** @param {{ look?: Partial<Look>, status?: number, mode?: string, replies?: Record<string, any>, touch?: boolean, search?: string }} [options] */
async function openDrive({ look = { on: false, stopped: "off" }, status = 200, mode = "normal", replies = {}, touch = false } = {}) {
  let count = 10;
  let shut = status;
  let now = lookOf({ n: count, ...look });
  /** @type {Set<() => void>} */
  const waiting = new Set();
  /** @type {StandSticks} */
  const sticks = { parts: null, on: false, held: null, there: [{ kind: "keys", name: "Keyboard" }], plugged: false, starts: 0, stops: 0, tilts: 0, canTilt: true };
  /** @type {{ on: boolean, stops: number, parts: any }[]} */
  const pretends = [];
  Object.defineProperty(globalThis, "driveStand", { configurable: true, value: {
    sticks: (/** @type {any} */ parts) => {
      sticks.parts = parts;
      const tilt = async () => {
        sticks.tilts++;
        if (sticks.canTilt) sticks.there = [{ kind: "tilt", name: "This phone's tilt" }];
        return sticks.canTilt;
      };
      return { start: () => void (sticks.on = true, sticks.starts++), stop: () => void (sticks.on = false, sticks.stops++), now: () => sticks.held, there: () => sticks.there, plugged: () => sticks.plugged, tilt };
    },
    pretend: (/** @type {any} */ parts) => {
      const one = { on: true, stops: 0, parts };
      pretends.push(one);
      return { stop: () => void (one.on = false, one.stops++) };
    },
  } });
  Object.assign(PageElement.prototype, { getContext: () => fakeCanvas().context });
  const set = (/** @type {Partial<Look>} */ more) => {
    now = { ...now, ...more, n: ++count };
    for (const wake of [...waiting]) wake();
    return now;
  };
  const refused = () => replied(shut, { error: "The hub says why" });
  const live = (/** @type {any} */ one, /** @type {AbortSignal} */ signal) => {
    if (shut !== 200) return refused();
    const past = Number(one.path.split("after=")[1]);
    if (now.n > past) return now;
    return new Promise((done, failed) => {
      const wake = () => {
        waiting.delete(wake);
        done(shut === 200 ? now : refused());
      };
      waiting.add(wake);
      signal?.addEventListener("abort", () => failed(new Error("aborted")));
    });
  };
  const picture = (/** @type {any} */ _one, /** @type {AbortSignal} */ signal) => new Promise((_done, failed) => signal?.addEventListener("abort", () => failed(new Error("aborted"))));
  /** @type {string[]} */
  const wakes = [];
  let full = 0;
  const page = await openPage({
    html,
    script: "drive.js",
    replies: {
      "/api/mode": () => ({ mode }),
      "/api/drive/live": live,
      "/api/drive/cameras/robot/frame": picture,
      "/api/drive/cameras/room/frame": picture,
      "POST /api/drive/start": (/** @type {any} */ one) => set({ on: true, stopped: "let-go", want: one.body.robot }),
      "POST /api/drive/stop": () => (set({ on: false, stopped: "off", menu: false }), { on: false }),
      "POST /api/drive/menu": (/** @type {any} */ one) => set({ menu: one.body.open, stopped: one.body.open ? "menu" : "let-go" }),
      "POST /api/drive/view": (/** @type {any} */ one) => set({ view: one.body.to }),
      "PUT /api/drive/setup": (/** @type {any} */ one) => set({ setup: one.body }),
      "POST /api/drive/sticks": (/** @type {any} */ one) => ({ v: 1, on: now.on, yours: true, top: 60, wheels: "two", menu: now.menu, view: now.view, stopped: one.body.go ? null : "let-go", near: null, kind: one.body.kind }),
      ...replies,
    },
    around: {
      requestAnimationFrame: (/** @type {() => void} */ run) => setTimeout(run, 16),
      cancelAnimationFrame: (/** @type {any} */ id) => clearTimeout(id),
      performance: { now: () => Date.now() },
      getComputedStyle: () => ({ getPropertyValue: () => "" }),
      devicePixelRatio: 1,
      matchMedia: (/** @type {string} */ asked) => ({ matches: touch && asked.includes("coarse") }),
      navigator: { wakeLock: { request: async (/** @type {string} */ what) => void wakes.push(what) } },
      createImageBitmap: async () => ({ width: 640, height: 480, close() {} }),
    },
  });
  Object.assign(page.page.documentElement, { requestFullscreen: async () => void full++ });
  after.push(() => void (shut = 404));
  await page.pass(200, 20);
  const body = (/** @type {any} */ one) => one.body;
  return {
    ...page, sticks, pretends, set, wakes,
    now: () => now,
    full: () => full,
    refuse(/** @type {number} */ code) {
      shut = code;
      for (const wake of [...waiting]) wake();
    },
    sent: (/** @type {string} */ path, /** @type {string} */ method = "POST") => page.asks.filter((one) => one.method === method && one.path === `/api/drive${path}`).map(body),
    lit: () => page.page.querySelector(".drv-lit")?.dataset.key ?? null,
    row: (/** @type {string} */ key) => /** @type {any} */ (page.page.querySelector(`[data-key="${key}"]`)),
    async key(/** @type {string} */ name, /** @type {Record<string, unknown>} */ more = {}) {
      const event = pageEvent("keydown", { key: name, ...more });
      page.page.dispatchEvent(event);
      page.page.dispatchEvent(pageEvent("keyup", { key: name }));
      await page.pass(40, 20);
      return event.defaultPrevented;
    },
  };
}

test("before it's on it says what's ready and what isn't, with one big Start, and offers the pretend robot when there's no real one", async () => {
  const drive = await openDrive();
  assert.deepEqual([drive.shown("drv-ready"), drive.text("drv-title"), drive.text("drv-robot-says"), drive.text("drv-cameras-say"), drive.text("drv-controller-says")], [true, "Drive mode", "Ready", "Robot, Room", "Keyboard"]);
  assert.deepEqual([drive.shown("drv-start"), drive.shown("drv-pretend"), drive.sticks.starts], [true, false, 0]);
  drive.set({ robot: null, cameras: [], view: null });
  drive.sticks.there = [];
  await drive.pass(1200, 100);
  assert.deepEqual([drive.text("drv-robot-says"), drive.shown("drv-pretend"), drive.byId("drv-robot").classList.contains("drv-good")], ["Not heard yet. Is it on?", true, false]);
  assert.match(drive.text("drv-cameras-say"), /^None yet/);
  assert.match(drive.text("drv-controller-says"), /^None yet/);
  drive.set({ robot: { id: "login", name: "Pretend robot", pretend: true, there: true, ageMs: 0, backMs: null }, want: "pretend" });
  await drive.pass(200, 20);
  assert.equal(drive.shown("drv-pretend"), true, "the pretend one being there isn't the real one being there");
});

test("Start turns it on with the real robot, reads the controllers, keeps the screen awake, and a tap on the picture fills the screen", async () => {
  const drive = await openDrive();
  assert.deepEqual(drive.wakes, ["screen"]);
  await drive.click("drv-start");
  await drive.pass(200, 20);
  assert.deepEqual([drive.sent("/start"), drive.shown("drv-ready"), drive.sticks.on, drive.shown("drv-open")], [[{ robot: "real" }], false, true, true]);
  await drive.click("drv-view");
  assert.equal(drive.full(), 1);
  await drive.hide(true);
  await drive.hide(false);
  assert.deepEqual(drive.wakes, ["screen", "screen"], "the lock is let go when the page is hidden, so it's asked for again");
});

test("the page wakes by itself when Jarvis turns drive mode on, and goes back when it's off", async () => {
  const drive = await openDrive();
  drive.set({ on: true, stopped: "let-go" });
  await drive.pass(200, 20);
  assert.deepEqual([drive.shown("drv-ready"), drive.sticks.on], [false, true]);
  drive.set({ on: false, stopped: "off" });
  await drive.pass(200, 20);
  assert.deepEqual([drive.shown("drv-ready"), drive.sticks.on], [true, false]);
});

test("guests, a lockdown, the switch and no login each say so, with nothing to press and nothing named", async () => {
  for (const [status, is] of /** @type {[number, import("./drive-view.js").Trouble][]} */ ([[404, "switch"], [423, "locked"], [401, "login"]])) {
    const drive = await openDrive({ status });
    assert.deepEqual([drive.text("drv-title"), drive.text("drv-lead"), drive.shown("drv-list"), drive.shown("drv-go")], [...troubleWords[is], false, false]);
    assert.deepEqual([drive.text("drv-back"), drive.byId("drv-back").getAttribute("href")], is === "login" ? ["Log in", "/#drive"] : ["Workshop", "/#workshop"]);
  }
  const guests = await openDrive({ mode: "guest", look: { on: false, stopped: "off", robot: null, cameras: [], view: null } });
  assert.deepEqual([guests.text("drv-title"), guests.shown("drv-go")], [troubleWords.guests[0], false]);
});

test("guests arriving mid-drive, or a Start the hub refuses, put it away, and it's back once they've gone", async () => {
  let mode = "normal";
  const drive = await openDrive({ replies: { "/api/mode": () => ({ mode }), "POST /api/drive/start": () => replied(409, { error: "Not while guests are here" }) } });
  await drive.click("drv-start");
  assert.equal(drive.text("drv-title"), troubleWords.guests[0]);
  mode = "guest";
  await drive.pass(10_000, 500);
  assert.equal(drive.text("drv-title"), troubleWords.guests[0]);
  mode = "normal";
  await drive.pass(10_000, 500);
  assert.deepEqual([drive.text("drv-title"), drive.shown("drv-start")], ["Drive mode", true]);
  drive.set({ on: true, stopped: "let-go" });
  await drive.pass(200, 20);
  drive.replies["/api/drive/cameras/robot/frame"] = () => replied(409, { error: "Not while guests are here" });
  drive.set({ on: false, stopped: "off", robot: null, cameras: [], view: null });
  mode = "guest";
  await drive.pass(10_000, 500);
  assert.equal(drive.text("drv-title"), troubleWords.guests[0]);
});

test("the menu opens and shuts for everyone through the hub, and each thing in it does its own one thing", async () => {
  const drive = await openDrive({ look: {} });
  await drive.click("drv-open");
  await drive.pass(100, 20);
  assert.deepEqual([drive.sent("/menu"), drive.shown("drv-menu"), drive.lit()], [[{ open: true }], true, "drive"]);
  await drive.click(drive.row("view:room"));
  assert.deepEqual(drive.sent("/view"), [{ to: "room" }]);
  await drive.click(drive.row("faster"));
  await drive.click(drive.row("faster"));
  assert.deepEqual(drive.sent("/setup", "PUT").map((one) => one.top), [80, 100]);
  await drive.click(drive.row("wheels"));
  await drive.click(drive.row("wheel:1"));
  assert.deepEqual([drive.lit(), drive.sent("/menu").length], ["spin:1", 1], "going further in is this page's own business");
  await drive.click(drive.row("more:1"));
  await drive.click(drive.row("flip:1"));
  assert.deepEqual([drive.now().setup.trim, drive.now().setup.flip], [[0, 5, 0], [false, true, false]]);
  await drive.click(drive.row("wheels"));
  assert.equal(drive.lit(), "wheel:1");
  await drive.click(drive.row("main"));
  await drive.click(drive.row("drive"));
  await drive.pass(100, 20);
  assert.deepEqual([drive.sent("/menu").at(-1), drive.shown("drv-menu")], [{ open: false }, false]);
  await drive.click("drv-open");
  await drive.pass(100, 20);
  await drive.click(drive.row("leave"));
  await drive.pass(100, 20);
  assert.deepEqual([drive.sent("/stop"), drive.shown("drv-ready"), drive.sticks.on], [[{}], true, false]);
});

test("two quick taps on faster before the hub answers are two steps, not one", async () => {
  /** @type {(() => void)[]} */
  const answers = [];
  const drive = await openDrive({ look: { menu: true, stopped: "menu", setup: { ...lookOf().setup, top: 20 } }, replies: { "PUT /api/drive/setup": (/** @type {any} */ one) => new Promise((done) => answers.push(() => done({ ...lookOf({ menu: true, stopped: "menu" }), n: 100 + answers.length, setup: one.body }))) } });
  await drive.click(drive.row("faster"));
  await drive.click(drive.row("faster"));
  assert.deepEqual(drive.sent("/setup", "PUT").map((one) => one.top), [40, 60]);
  for (const answer of answers) answer();
  await drive.pass(100, 20);
});

test("whoever opened the menu moves it and picks: this page's own controller straight away, a gadget through the look, and never another page's", async () => {
  const drive = await openDrive({ look: {} });
  const own = sticksOf({ boot: "0a0b0c0d", n: 1, kind: "keys", go: false, drive: 0 });
  await drive.sticks.parts.send(own);
  drive.sticks.held = { kind: "keys", name: "Keyboard", go: false, drive: 0, slide: 0, spin: 0, buttons: 0 };
  const driver = (/** @type {string} */ id, /** @type {any} */ more = {}) => ({ id, name: "One", kind: /** @type {const} */ ("nunchuk"), go: false, drive: 0, slide: 0, spin: 0, ...more });
  drive.set({ menu: true, stopped: "menu", driver: driver("page-0a0b0c0d") });
  await drive.pass(200, 20);
  drive.sticks.held.drive = -1;
  await drive.pass(40, 20);
  drive.sticks.held.drive = 0;
  await drive.pass(40, 20);
  assert.equal(drive.lit(), "view:robot", "a tap shorter than the wait between looks isn't missed");
  drive.sticks.held.go = true;
  await drive.pass(40, 20);
  assert.deepEqual(drive.sent("/view"), [{ to: "robot" }]);
  drive.sticks.held = null;

  drive.set({ driver: driver("nunchuk-1", { drive: -0.8 }) });
  await drive.pass(200, 20);
  drive.set({ driver: driver("nunchuk-1") });
  await drive.pass(200, 20);
  assert.equal(drive.lit(), "view:room");
  drive.set({ driver: driver("nunchuk-1", { go: true }) });
  await drive.pass(200, 20);
  assert.deepEqual(drive.sent("/view").at(-1), { to: "room" });

  const before = [drive.lit(), drive.sent("/view").length];
  drive.set({ driver: driver("page-ffffffff") });
  await drive.pass(200, 20);
  drive.set({ driver: driver("page-ffffffff", { drive: -1, go: true }) });
  await drive.pass(300, 20);
  assert.deepEqual([drive.lit(), drive.sent("/view").length], before, "the page it belongs to does that, so nothing's done twice");
});

test("two screens that hear one press each ask for the same thing, because the step is counted from what was showing before it", async () => {
  const drive = await openDrive({ look: { menu: true, stopped: "menu" } });
  const driver = (/** @type {any} */ more = {}) => ({ id: "nunchuk-1", name: "Nunchuk", kind: /** @type {const} */ ("nunchuk"), go: false, drive: 0, slide: 0, spin: 0, ...more });
  drive.set({ driver: driver() });
  await drive.pass(200, 20);
  for (let turn = 0; turn < 4; turn++) await drive.key("ArrowDown");
  assert.equal(drive.lit(), "faster");
  drive.set({ driver: driver({ go: true }), setup: { ...lookOf().setup, top: 80 } });
  await drive.pass(200, 20);
  assert.deepEqual(drive.sent("/setup", "PUT").map((one) => one.top), [80], "the other screen had already gone from 60 to 80");
});

/** @param {Awaited<ReturnType<typeof openDrive>>} drive @param {string} key */
const pressDown = async (drive, key) => {
  drive.row(key).dispatchEvent(pageEvent("pointerdown"));
  await drive.settle();
};
/** @param {Awaited<ReturnType<typeof openDrive>>} drive @param {string} [how] */
const letGo = async (drive, how = "pointerup") => {
  drive.view.dispatchEvent(pageEvent(how));
  await drive.pass(100, 10);
};
/** @param {Awaited<ReturnType<typeof openDrive>>} drive */
const atWheel = async (drive) => {
  await drive.click(drive.row("wheels"));
  await drive.click(drive.row("wheel:0"));
};

test("a wheel turns only while its button is held: the menu shuts, that wheel goes round slowly, and letting go stops it and brings the menu back where it was", async () => {
  const drive = await openDrive({ look: { menu: true, stopped: "menu" } });
  await atWheel(drive);
  await drive.click(drive.row("spin:0"));
  assert.deepEqual([drive.sent("/sticks"), drive.sent("/menu")], [[], []], "a tap does nothing");
  await pressDown(drive, "spin:0");
  await drive.pass(500, 10);
  assert.deepEqual([drive.shown("drv-menu"), drive.now().menu, drive.lit()], [true, false, "spin:0"]);
  await pressDown(drive, "spin:0");
  await drive.pass(200, 10);
  const during = drive.sent("/sticks").length;
  await letGo(drive);
  const sent = drive.sent("/sticks");
  assert.ok(sent.length - during <= 2, "nothing goes on after it's let go");
  assert.deepEqual([sent[0].go, sent.at(-1).go, new Set(sent.map((one) => one.boot)).size, sent.every((one, at) => one.n === at)], [false, false, 1, true]);
  const turning = sent.slice(1, -1);
  assert.ok(turning.every((one) => one.go) && turning.length >= 10 && turning.length <= 15, `${turning.length} messages`);
  const [left, right] = mix("two", turning[0].drive, turning[0].slide, turning[0].spin);
  assert.ok(left > 0.2 && right === 0);
  assert.deepEqual([drive.sent("/menu"), drive.lit()], [[{ open: false }, { open: true }], "spin:0"]);
});

test("a wheel stops for anything that isn't holding it: a cancelled touch, the page losing focus or being hidden, five seconds, or the hub saying no", async () => {
  for (const end of ["pointercancel", "blur"]) {
    const drive = await openDrive({ look: { menu: true, stopped: "menu" } });
    await atWheel(drive);
    await pressDown(drive, "spin:0");
    await drive.pass(300, 10);
    await letGo(drive, end);
    assert.equal(drive.sent("/sticks").at(-1).go, false, end);
  }
  const hidden = await openDrive({ look: { menu: true, stopped: "menu" } });
  await atWheel(hidden);
  await pressDown(hidden, "spin:0");
  await hidden.pass(300, 10);
  await hidden.hide(true);
  await hidden.pass(100, 10);
  const count = hidden.sent("/sticks").length;
  await hidden.pass(500, 10);
  assert.deepEqual([hidden.sent("/sticks").at(-1).go, hidden.sent("/sticks").length], [false, count]);
  const long = await openDrive({ look: { menu: true, stopped: "menu" } });
  await atWheel(long);
  await pressDown(long, "spin:0");
  await long.pass(testMostMs + 300, 10);
  assert.equal(long.sent("/sticks").at(-1).go, false);
});

test("a wheel never starts late: one let go before the hub has shut the menu doesn't turn at all, and a hub that never answers is given up on", async () => {
  /** @type {(() => void)[]} */
  const answers = [];
  const drive = await openDrive({ look: { menu: true, stopped: "menu" }, replies: { "POST /api/drive/menu": (/** @type {any} */ one, /** @type {AbortSignal} */ signal) => new Promise((done, failed) => {
    answers.push(() => done(drive.set({ menu: one.body.open })));
    signal.addEventListener("abort", () => failed(new Error("aborted")));
  }) } });
  await atWheel(drive);
  await pressDown(drive, "spin:0");
  await letGo(drive);
  answers[0]();
  await drive.pass(300, 10);
  assert.deepEqual(drive.sent("/sticks"), []);
  answers[1]();
  await drive.pass(100, 10);
  await pressDown(drive, "spin:0");
  await drive.pass(5100, 100);
  assert.deepEqual([drive.sent("/sticks"), drive.text("drv-said")], [[], troubleWords.lost[0]]);
});

test("a wheel can be held with this page's own controller or Enter, and waits its turn while the hub still thinks somebody else has the controls", async () => {
  let asked = 0;
  const drive = await openDrive({ look: { menu: true, stopped: "menu" }, replies: { "POST /api/drive/sticks": () => ({ v: 1, on: true, yours: ++asked > 6 }) } });
  await atWheel(drive);
  drive.sticks.held = { kind: "pad", name: "Pad", go: false, drive: 0, slide: 0, spin: 0, buttons: 0 };
  await drive.pass(50, 10);
  drive.sticks.held.go = true;
  await drive.sticks.parts.send(sticksOf({ boot: "0a0b0c0d", n: 1, kind: "pad", go: true }));
  await drive.pass(600, 10);
  assert.ok(asked > 8 && drive.sent("/sticks").at(-1).go === true);
  drive.sticks.held.go = false;
  await drive.pass(100, 10);
  assert.equal(drive.sent("/sticks").at(-1).go, false);
  drive.forget();
  drive.page.dispatchEvent(pageEvent("keydown", { key: "Enter" }));
  await drive.pass(300, 10);
  assert.equal(drive.sent("/sticks").at(-1)?.go, true);
  drive.page.dispatchEvent(pageEvent("keyup", { key: "Enter" }));
  await drive.pass(100, 10);
  assert.equal(drive.sent("/sticks").at(-1).go, false);
});

test("picking with this page's own controller waits till the hub knows it's held, or the hub would shut the menu, hear it a moment later and drive off", async () => {
  for (const [ends, key] of [["he lets go", "drive"], ["the hub's told", "drive"], ["the hub's told", "wheels"], ["the hub can't be told", "drive"]]) {
    const drive = await openDrive({ look: { menu: true, stopped: "menu" } });
    const own = (/** @type {number} */ n, /** @type {boolean} */ go) => drive.sticks.parts.send(sticksOf({ boot: "0a0b0c0d", n, kind: "pad", go }));
    drive.sticks.held = { kind: "pad", name: "Pad", go: false, drive: 0, slide: 0, spin: 0, buttons: 0 };
    await own(1, false);
    if (key === "wheels") {
      await atWheel(drive);
      await drive.pass(50, 10);
    }
    await drive.pass(50, 10);
    drive.sticks.held.go = true;
    await drive.pass(300, 10);
    assert.deepEqual([drive.sent("/menu"), drive.sent("/sticks").length], [[], 1], `${ends}: nothing's done yet`);
    if (ends === "he lets go") drive.sticks.held.go = false;
    else if (ends === "the hub's told") await own(2, true);
    else {
      drive.replies["POST /api/drive/sticks"] = offline;
      await own(2, true);
      await drive.pass(1000, 10);
      assert.deepEqual([drive.sent("/menu"), drive.shown("drv-menu"), drive.text("drv-said")], [[], true, troubleWords.lost[0]]);
      continue;
    }
    await drive.pass(50, 10);
    assert.deepEqual(drive.sent("/menu"), [{ open: false }], ends);
    drive.sticks.held.go = false;
    await drive.pass(100, 10);
  }
});

test("what the hub had heard before he let go isn't what it knows now, and a quick tap's hold may still be on its way: neither shuts the menu too soon", async () => {
  const drive = await openDrive({ look: { menu: true, stopped: "menu" } });
  let n = 0;
  /** @type {(() => void)[]} */
  const answers = [];
  const own = (/** @type {boolean} */ go) => drive.sticks.parts.send(sticksOf({ boot: "0a0b0c0d", n: ++n, kind: "pad", go }));
  const pad = (/** @type {boolean} */ go) => void (drive.sticks.held = { kind: "pad", name: "Pad", go, drive: 0, slide: 0, spin: 0, buttons: 0 });
  pad(true);
  await own(true);
  await drive.pass(50, 10);
  drive.forget();
  drive.replies["POST /api/drive/sticks"] = () => new Promise((done) => answers.push(() => done({ v: 1, on: true, yours: true })));
  pad(false);
  void own(false);
  await drive.pass(50, 10);
  pad(true);
  await drive.pass(300, 10);
  assert.deepEqual(drive.sent("/menu"), [], "the hub's last word was from before he let go");
  answers.shift()?.();
  await drive.pass(20, 10);
  void own(true);
  await drive.pass(100, 10);
  assert.deepEqual(drive.sent("/menu"), []);
  pad(false);
  await drive.pass(100, 10);
  assert.deepEqual(drive.sent("/menu"), [], "he's let go, but the hub will hear that he held first");
  answers.shift()?.();
  await drive.pass(50, 10);
  assert.deepEqual(drive.sent("/menu"), [{ open: false }]);

  await drive.click("drv-open");
  await drive.pass(100, 10);
  drive.forget();
  void own(true);
  void own(false);
  answers.shift()?.();
  await drive.pass(20, 10);
  pad(true);
  await drive.pass(300, 10);
  assert.deepEqual(drive.sent("/menu"), [], "an answer that comes after he's let go is about the one before");
  answers.shift()?.();
  pad(false);
  await drive.pass(50, 10);
  assert.deepEqual(drive.sent("/menu"), [{ open: false }]);
});

test("held while somebody else was driving, it says to let go first, and not in the half second anybody has to wait", async () => {
  const drive = await openDrive({ look: {} });
  const big = () => drive.page.querySelector(".drv-big")?.textContent;
  const own = (/** @type {number} */ n, /** @type {boolean} */ go) => drive.sticks.parts.send(sticksOf({ boot: "0a0b0c0d", n, kind: "keys", go }));
  drive.replies["POST /api/drive/sticks"] = { v: 1, on: true, yours: false, stopped: "let-go" };
  await own(1, true);
  await drive.pass(450, 10);
  await own(2, true);
  assert.equal(big(), "Hold to drive");
  await drive.pass(500, 10);
  await own(3, true);
  await drive.pass(200, 10);
  assert.equal(big(), "Let go, then hold again");
  await own(4, false);
  await drive.pass(600, 10);
  assert.equal(big(), "Hold to drive");
  drive.replies["POST /api/drive/sticks"] = { v: 1, on: true, yours: false, stopped: null };
  await own(5, true);
  await drive.pass(900, 10);
  assert.equal(big(), "Hold to drive", "the one who's driving is going, so there's nothing to say yet");
});

test("a wheel isn't tried with something close in front, since the robot would hold it back or turn the other one: it says so and lets the menu back", async () => {
  let near = /** @type {number | null} */ (390);
  const drive = await openDrive({ look: { menu: true, stopped: "menu" }, replies: { "POST /api/drive/sticks": () => ({ v: 1, on: true, yours: true, near }) } });
  await atWheel(drive);
  await pressDown(drive, "spin:0");
  await drive.pass(300, 10);
  assert.deepEqual([drive.sent("/sticks").map((one) => one.go), drive.sent("/menu"), drive.shown("drv-menu")], [[false], [{ open: false }, { open: true }], true]);
  assert.match(drive.text("drv-said"), /^Something's close in front/);
  await letGo(drive);
  drive.forget();
  near = null;
  await pressDown(drive, "spin:0");
  await drive.pass(300, 10);
  assert.equal(drive.sent("/sticks").at(-1).go, true);
  near = 150;
  await drive.pass(300, 10);
  const count = drive.sent("/sticks").length;
  await drive.pass(300, 10);
  assert.deepEqual([drive.sent("/sticks").at(-1).go, drive.sent("/sticks").length], [false, count], "nor goes on once something is");
  await letGo(drive);
  drive.set({ setup: { ...lookOf().setup, wheels: "three" } });
  await drive.click(drive.row("wheels"));
  await drive.click(drive.row("wheel:1"));
  drive.forget();
  await pressDown(drive, "spin:1");
  await drive.pass(300, 10);
  assert.equal(drive.sent("/sticks").at(-1).go, true, "a wheel that's tried without going forwards isn't held back by it");
  await letGo(drive);
});

test("a wheel isn't tested with no robot there, and the test ends if somebody else goes on driving", async () => {
  const drive = await openDrive({ look: { menu: true, stopped: "no-robot", robot: null } });
  await atWheel(drive);
  await pressDown(drive, "spin:0");
  assert.deepEqual([drive.sent("/sticks"), drive.text("drv-said")], [[], "Can't hear the robot"]);
  const other = await openDrive({ look: { menu: true, stopped: "menu" }, replies: { "POST /api/drive/sticks": { v: 1, on: true, yours: false } } });
  await atWheel(other);
  await pressDown(other, "spin:0");
  await other.pass(1200, 10);
  assert.deepEqual([other.sent("/sticks").at(-1).go, other.text("drv-said")], [false, "Somebody else is driving"]);
});

test("what a gadget can't be seen letting go of, or would send every open screen off to, is left for the screen itself", async () => {
  const drive = await openDrive({ look: { menu: true, stopped: "menu" } });
  const press = async () => {
    const driver = (/** @type {boolean} */ go) => ({ id: "nunchuk-1", name: "Nunchuk", kind: /** @type {const} */ ("nunchuk"), go, drive: 0, slide: 0, spin: 0 });
    drive.set({ driver: driver(false) });
    await drive.pass(200, 20);
    drive.set({ driver: driver(true) });
    await drive.pass(200, 20);
  };
  await drive.key("ArrowUp");
  await drive.key("ArrowUp");
  assert.equal(drive.lit(), "try");
  await press();
  assert.equal(drive.text("drv-said"), "Tap that one on the screen itself");
  await drive.key("ArrowUp");
  await press();
  await atWheel(drive);
  await press();
  assert.deepEqual([drive.text("drv-said"), drive.sent("/sticks"), drive.view.left, drive.sent("/menu")], ["Hold that one on a phone or laptop", [], [], []]);
});

test("a phone can be steered by tilting it, from a tap in the menu, and another tap goes back to the sticks on the screen", async () => {
  const drive = await openDrive({ look: { menu: true, stopped: "menu" }, touch: true });
  const tap = async () => {
    await drive.click(drive.row("tilt"));
    await drive.pass(200, 20);
  };
  const chosen = () => drive.row("tilt")?.classList.contains("drv-chosen");
  assert.ok(drive.row("tilt") === null, "nothing here to tilt");
  drive.sticks.there = [{ kind: "touch", name: "Touch" }];
  drive.set({});
  await drive.pass(200, 20);
  assert.equal(chosen(), false);
  drive.sticks.canTilt = false;
  await tap();
  assert.deepEqual([drive.sticks.tilts, chosen(), drive.text("drv-said")], [1, false, "This device has no tilt to read"]);
  drive.sticks.canTilt = true;
  await tap();
  assert.deepEqual([drive.sticks.tilts, chosen(), drive.sticks.stops], [2, true, 0]);
  await tap();
  assert.deepEqual([drive.sticks.tilts, drive.sticks.stops, drive.sticks.starts, drive.sticks.on], [2, 1, 2, true], "stopping the sticks puts the tilt away");
  const driver = (/** @type {boolean} */ go) => ({ id: "nunchuk-1", name: "Nunchuk", kind: /** @type {const} */ ("nunchuk"), go, drive: 0, slide: 0, spin: 0 });
  drive.set({ driver: driver(false) });
  await drive.pass(200, 20);
  drive.set({ driver: driver(true) });
  await drive.pass(200, 20);
  assert.deepEqual([drive.sticks.tilts, drive.sticks.stops, drive.text("drv-said")], [2, 1, "Tap that one on the screen itself"], "a gadget can't tilt a phone for him");
  const laptop = await openDrive({ look: { menu: true, stopped: "menu" } });
  laptop.sticks.there = [{ kind: "touch", name: "Touch" }];
  laptop.set({});
  await laptop.pass(200, 20);
  assert.ok(laptop.row("tilt") === null, "a laptop with a touch screen isn't shown the sticks, so there's no thumb to tilt with");
});

test("the pretend robot runs in the page that starts it, and stops when drive mode goes off or back to the real one", async () => {
  const drive = await openDrive({ look: { on: false, stopped: "off", robot: null } });
  await drive.click("drv-pretend");
  await drive.pass(200, 20);
  assert.deepEqual([drive.sent("/start"), drive.pretends.length, drive.pretends[0].on], [[{ robot: "pretend" }], 1, true]);
  await drive.click("drv-open");
  await drive.pass(100, 20);
  await drive.click(drive.row("real"));
  await drive.pass(200, 20);
  assert.deepEqual([drive.sent("/start").at(-1), drive.pretends[0].on, drive.shown("drv-menu")], [{ robot: "real" }, false, false]);
  await drive.click("drv-open");
  await drive.pass(100, 20);
  await drive.click(drive.row("pretend"));
  await drive.pass(200, 20);
  assert.equal(drive.pretends[1].on, true);
  drive.set({ on: false, stopped: "off" });
  await drive.pass(200, 20);
  assert.equal(drive.pretends[1].on, false);
});

test("one pretend robot at a time: one that's running on another device is left alone, and one that stops by itself says why", async () => {
  const running = { id: "login", name: "Pretend robot", pretend: true, there: true, ageMs: 20, backMs: 30 };
  const drive = await openDrive({ look: { on: false, stopped: "off", robot: null } });
  drive.replies["POST /api/drive/start"] = () => drive.set({ on: true, want: "pretend", robot: running, stopped: "let-go" });
  await drive.click("drv-pretend");
  await drive.pass(200, 20);
  assert.deepEqual([drive.shown("drv-ready"), drive.pretends.length], [false, 0]);
  drive.set({ robot: null, stopped: "no-robot" });
  await drive.pass(100, 20);
  for (let turn = 0; turn < 3; turn++) {
    drive.set({});
    await drive.pass(1000, 100);
  }
  drive.replies["POST /api/drive/start"] = () => drive.set({});
  await drive.click("drv-again");
  await drive.pass(200, 20);
  assert.equal(drive.pretends.length, 1);
  drive.pretends[0].parts.onStop("Another pretend robot was started somewhere");
  assert.equal(drive.text("drv-said"), "Another pretend robot was started somewhere");
});

test("one waiting on another device is given a moment to answer, since the hub forgets it on a start, and only then is one run here", async () => {
  const running = { id: "login", name: "Pretend robot", pretend: true, there: true, ageMs: 20, backMs: 30 };
  const drive = await openDrive({ look: { on: false, stopped: "off", robot: running } });
  drive.replies["POST /api/drive/start"] = () => drive.set({ on: true, want: "pretend", robot: null, stopped: "no-robot" });
  await drive.click("drv-pretend");
  await drive.pass(400, 20);
  assert.equal(drive.pretends.length, 0, "not while the other might still answer");
  drive.set({ robot: running, stopped: "let-go" });
  await drive.pass(3000, 50);
  assert.equal(drive.pretends.length, 0, "the laptop's goes on being the one");
  drive.set({ on: false, stopped: "off" });
  await drive.pass(100, 20);
  await drive.click("drv-pretend");
  await drive.pass(2000, 50);
  assert.equal(drive.pretends.length, 1, "the other never answered");
  drive.set({ on: false, stopped: "off", robot: running });
  await drive.pass(100, 20);
  await drive.click("drv-pretend");
  await drive.pass(100, 20);
  assert.equal(drive.pretends.length, 2, "the one just heard was this page's own, so there's nobody to wait for");
});

test("a page opened while a pretend robot's wanted and nobody's running one offers to run it here", async () => {
  const drive = await openDrive({ look: { want: "pretend", robot: null, stopped: "no-robot" } });
  assert.equal(drive.shown("drv-again"), false, "not in the moment one takes to get going");
  for (let turn = 0; turn < 3; turn++) {
    drive.set({});
    await drive.pass(1000, 100);
  }
  assert.equal(drive.shown("drv-again"), true);
  await drive.click("drv-again");
  await drive.pass(200, 20);
  assert.deepEqual([drive.pretends.length, drive.shown("drv-again")], [1, false]);
});

test("with no controllers file and no pretend robot it still works, by tap and by key, and says what's missing", async () => {
  Object.assign(here, { sticks: false, pretend: false });
  const drive = await openDrive({ look: { on: false, stopped: "off", robot: null } });
  assert.match(drive.text("drv-controller-says"), /can't read one yet/);
  await drive.click("drv-pretend");
  await drive.pass(100, 20);
  assert.deepEqual([drive.text("drv-said"), drive.sent("/start")], ["The pretend robot isn't here yet", []], "drive mode isn't turned on for a robot that can't come");
  await drive.click("drv-start");
  await drive.pass(200, 20);
  await drive.key("v");
  assert.deepEqual(drive.sent("/view"), [{ to: "room" }]);
  await drive.key("m");
  await drive.pass(100, 20);
  assert.equal(drive.shown("drv-menu"), true);
  await drive.key("ArrowDown");
  await drive.key(" ");
  assert.deepEqual(drive.sent("/view").at(-1), { to: "robot" });
});

test("Space is the controller's: it never presses a button on the page, and M and V are left to the controllers file", async () => {
  const drive = await openDrive({ look: { menu: true, stopped: "menu" } });
  assert.equal(await drive.key(" "), true);
  assert.deepEqual([drive.sent("/menu"), drive.sent("/view")], [[], []]);
  await drive.key("m");
  await drive.key("v");
  assert.deepEqual([drive.sent("/menu"), drive.sent("/view")], [[], []]);
  await drive.key("ArrowDown");
  await drive.key("Enter");
  assert.deepEqual(drive.sent("/view"), [{ to: "robot" }]);
});

test("the controllers file is given what the contract says: how old the picture is, somewhere for the sticks, and the hub's own answer or nothing", async () => {
  const drive = await openDrive({ look: {}, touch: true });
  const { send, ageMs, surface } = drive.sticks.parts;
  assert.deepEqual([ageMs(), surface.id, drive.shown("drv-sticks"), drive.page.body.classList.contains("drv-touch")], [times.pictureForgetMs, "drv-sticks", true, true], "a camera with no picture counts as the oldest one there is, or losing sight would speed him up");
  assert.equal(calm(ageMs()), 0.4);
  const one = sticksOf({ boot: "0a0b0c0d", n: 1, kind: "touch", go: true, drive: 0.5 });
  assert.equal((await send(one)).yours, true);
  assert.deepEqual(drive.sent("/sticks"), [one], "sent as it came: the slowing down is the controllers file's");
  drive.replies["POST /api/drive/sticks"] = offline;
  assert.equal(await send(one), null);
  drive.replies["POST /api/drive/sticks"] = (/** @type {any} */ _one, /** @type {AbortSignal} */ signal) => new Promise((_done, failed) => signal.addEventListener("abort", () => failed(new Error("aborted"))));
  let answer = undefined;
  void send(one).then((/** @type {any} */ got) => (answer = got));
  await drive.pass(1100, 50);
  assert.equal(answer, null, "one that hangs is given up on after a second, so the next can go");
  drive.replies["/api/drive/cameras/robot/frame"] = (/** @type {any} */ asked, /** @type {AbortSignal} */ signal) => (asked.path.endsWith("=-1") ? pictured(3, 90) : new Promise((_done, failed) => signal.addEventListener("abort", () => failed(new Error("aborted")))));
  drive.set({ on: false, stopped: "off" });
  await drive.pass(200, 20);
  drive.set({ on: true, stopped: "let-go" });
  await drive.pass(200, 20);
  assert.ok(ageMs() >= 90 && ageMs() < 400, String(ageMs()));
  drive.set({ cameras: [], view: null });
  await drive.pass(200, 20);
  assert.equal(ageMs(), null, "with no camera at all there's no picture to be old");
  const laptop = await openDrive({ look: {} });
  assert.equal(laptop.shown("drv-sticks"), false);
});

/** @param {number | null} ms @returns {(one?: any) => Response} */
const sighted = (ms) => () => new Response(JSON.stringify({ v: 1, on: true, yours: true, top: 60, wheels: "two", menu: false, view: "robot", stopped: null, near: null }), { headers: { "content-type": "application/json", ...(ms === null ? {} : { "x-sight-ms": String(ms) }) } });

test("a phone with the Nunchuk plugged in is a controller: a small picture that isn't counted as a screen, a big Stop, and full screen a tap away", async () => {
  const drive = await openDrive({ look: {}, touch: true });
  const pictures = () => drive.asks.filter((one) => one.path.includes("/frame")).length;
  drive.replies["/api/drive/cameras/robot/frame"] = (/** @type {any} */ asked, /** @type {AbortSignal} */ signal) => (asked.path.endsWith("=-1") ? pictured(3, 90) : new Promise((_done, failed) => signal.addEventListener("abort", () => failed(new Error("aborted")))));
  drive.set({ on: false, stopped: "off" });
  await drive.pass(200, 20);
  drive.set({ on: true, stopped: "let-go" });
  await drive.pass(200, 20);
  assert.deepEqual([drive.shown("drv-hand"), drive.shown("drv-sticks"), drive.shown("drv-hand-back"), pictures() > 0], [false, true, false, true]);
  drive.sticks.plugged = true;
  const post = async (/** @type {number | null} */ sight) => {
    drive.replies["POST /api/drive/hand"] = sighted(sight);
    await drive.sticks.parts.hand({ ...sticksOf({ boot: "0a0b0c0d", n: 1, kind: "nunchuk", go: false }), y: 0 });
    await drive.pass(300, 20);
  };
  await post(40);
  assert.deepEqual([drive.shown("drv-hand"), drive.shown("drv-sticks"), drive.text("drv-hand-big"), drive.text("drv-hand-small")], [true, false, "Hold to drive", "Hold Z, and tilt it"]);
  assert.equal(drive.asks.filter((one) => one.path === "/api/drive" && one.screen !== undefined).length, 1, "the hub's told this screen has stopped showing it");
  const before = pictures();
  drive.replies["/api/drive/cameras/robot/frame"] = () => pictured(before + pictures(), 90);
  const from = drive.asks.length;
  await drive.pass(1000, 50);
  const small = drive.asks.slice(from).filter((one) => one.path.includes("/frame"));
  assert.ok(small.length >= 2 && small.length <= 5, `${small.length} in a second`);
  assert.ok(small.every((one) => one.screen === undefined), "or the hub would take this for the screen he's watching");
  assert.deepEqual([drive.shown("drv-hand-view"), drive.text("drv-hand-none")], [true, ""]);
  drive.set({ stopped: null });
  await drive.pass(100, 20);
  assert.equal(drive.text("drv-hand-big"), "Driving");
  await drive.click("drv-hand-menu");
  await drive.pass(100, 20);
  assert.deepEqual([drive.sent("/menu"), drive.shown("drv-menu")], [[{ open: true }], true]);
  const filled = drive.full();
  await drive.click("drv-hand-view");
  await drive.pass(300, 20);
  assert.deepEqual([drive.shown("drv-hand"), drive.shown("drv-hand-back"), drive.full()], [false, true, filled + 1]);
  assert.ok(drive.asks.slice(from).some((one) => one.path.includes("/frame") && one.screen !== undefined), "now this is the screen he's watching");
  await drive.click("drv-hand-back");
  assert.deepEqual([drive.shown("drv-hand"), drive.shown("drv-hand-back")], [true, false]);
  await drive.click("drv-hand-view");
  for (const plugged of [false, true]) {
    drive.sticks.plugged = plugged;
    await drive.pass(300, 20);
    assert.deepEqual([drive.shown("drv-hand"), drive.shown("drv-hand-back")], [plugged, false], "plugging it in again starts as the controller");
  }
  await post(null);
  assert.deepEqual([drive.shown("drv-hand"), drive.shown("drv-hand-back")], [false, true], "no other screen has the picture, so it's here");
  await post(40);
  assert.equal(drive.shown("drv-hand"), true, "and a big one showing it takes it back");
  drive.replies["POST /api/drive/hand"] = () => replied(500, { error: "no" });
  await drive.sticks.parts.hand({ ...sticksOf({ boot: "0a0b0c0d", n: 2, kind: "nunchuk", go: false }), y: 0 });
  await drive.pass(300, 20);
  assert.equal(drive.shown("drv-hand"), true, "a hub that didn't answer hasn't said nobody's watching");
  await drive.click("drv-hand-stop");
  await drive.pass(100, 20);
  assert.deepEqual([drive.sent("/stop"), drive.sticks.on, drive.shown("drv-hand"), drive.shown("drv-ready")], [[{}], false, false, true]);
  const laptop = await openDrive({ look: {} });
  laptop.sticks.plugged = true;
  await laptop.pass(300, 20);
  assert.equal(laptop.shown("drv-hand"), false, "a laptop is the screen he's watching");
});

test("the small picture keeps its place with no camera on, so Stop doesn't move when one joins or goes", async () => {
  const drive = await openDrive({ look: { cameras: [], view: null }, touch: true });
  drive.sticks.plugged = true;
  await drive.pass(300, 20);
  const box = () => [drive.shown("drv-hand"), drive.shown("drv-hand-view"), drive.text("drv-hand-none")];
  assert.deepEqual(box(), [true, true, "No camera is on"]);
  drive.set({ cameras: lookOf().cameras, view: "robot" });
  await drive.pass(300, 20);
  assert.deepEqual(box(), [true, true, "Waiting for a picture"]);
  drive.set({ cameras: [], view: null });
  await drive.pass(300, 20);
  assert.deepEqual(box(), [true, true, "No camera is on"]);
});

test("Stop lets go here first, so it works with the hub gone, and what's held has to be let go before it drives again", async () => {
  const drive = await openDrive({ look: {}, touch: true, replies: { "POST /api/drive/stop": offline } });
  drive.sticks.plugged = true;
  await drive.pass(300, 20);
  const { stops, starts } = drive.sticks;
  drive.byId("drv-hand-stop").dispatchEvent(pageEvent("pointerdown", {}));
  assert.deepEqual([drive.sticks.stops, drive.sticks.on], [stops + 1, false], "as the finger lands, not as it lifts");
  await drive.pass(100, 20);
  assert.equal(drive.text("drv-said"), troubleWords.lost[0]);
  drive.set({});
  await drive.pass(200, 20);
  assert.deepEqual([drive.sticks.on, drive.sticks.starts], [true, starts + 1]);
});

/** @param {any} [more] */
const handOf = (more = {}) => ({ pin: "auto", steer: "tilt", set: "robot", driving: true, heardMs: 40, usedMs: 40, does: [{ on: "Hold Z", does: "Go. Let go and it stops" }], music: true, pointer: false, said: null, sightMs: 60, ...more });

test("a Nunchuk on the Wi-Fi puts the phone on its buttons while another screen has the picture, with what each does, the top speed and what's ahead", async () => {
  let hand = handOf({ heardMs: null });
  const drive = await openDrive({ look: {}, touch: true, replies: { "/api/drive/hand": () => hand } });
  await drive.pass(1200, 50);
  assert.deepEqual([drive.shown("drv-hand"), drive.shown("drv-sticks")], [false, true], "none has been heard");
  await drive.click("drv-open");
  await drive.pass(100, 20);
  assert.equal(drive.row("nunchuk"), null, "so the menu has nothing about it");
  await drive.click(drive.row("drive"));
  hand = handOf({ usedMs: null });
  await drive.pass(1200, 50);
  assert.equal(drive.shown("drv-hand"), false, "one lying on the table doesn't take the phone");
  hand = handOf();
  drive.set({ echoes: [{ i: 1, a: 5, mm: 830, at: null, ageMs: 100 }, { i: 2, a: 60, mm: 200, at: null, ageMs: 100 }, { i: 3, a: 0, mm: 100, at: null, ageMs: 2500 }] });
  await drive.pass(1200, 50);
  assert.deepEqual([drive.shown("drv-hand"), drive.shown("drv-sticks"), drive.text("drv-hand-set"), drive.text("drv-hand-does"), drive.text("drv-hand-facts"), drive.text("drv-hand-sight")], [true, false, "What it does now: the robot", "Hold ZGo. Let go and it stops", "Top speed 60%. Nearest thing ahead 0.8 m", ""]);
  hand = handOf({ steer: "stick", sightMs: null });
  await drive.pass(1200, 50);
  assert.deepEqual([drive.shown("drv-hand"), drive.shown("drv-hand-back")], [false, true], "nobody else is showing it");
  await drive.click("drv-hand-back");
  assert.deepEqual([drive.shown("drv-hand"), drive.text("drv-hand-small")], [true, "Hold Z, and push the stick"]);
  hand = handOf({ pin: "music", set: "music" });
  await drive.pass(1200, 50);
  assert.deepEqual([drive.text("drv-hand-big"), drive.text("drv-hand-small")], ["It works music now", "Pick Follow the screen in the menu to drive with it"]);
  hand = handOf({ heardMs: 9000 });
  await drive.pass(1200, 50);
  assert.deepEqual([drive.shown("drv-hand"), drive.shown("drv-sticks")], [false, true], "it's gone quiet, so the thumbs are back");
});

test("the menu swaps how the Nunchuk steers and what it works, one that can't be saved is said, and its own stick moves the highlight", async () => {
  const hand = handOf();
  const drive = await openDrive({ look: {}, replies: { "/api/drive/hand": () => hand, "PUT /api/drive/hand": (/** @type {any} */ one) => Object.assign(hand, one.body) } });
  await drive.click("drv-open");
  await drive.pass(100, 20);
  await drive.click(drive.row("nunchuk"));
  assert.deepEqual([drive.lit(), drive.row("steer:tilt").getAttribute("aria-pressed"), drive.row("pin:pointer")], ["steer:tilt", "true", null], "no pointer with the wand off");
  await drive.click(drive.row("steer:stick"));
  await drive.click(drive.row("pin:music"));
  assert.deepEqual(drive.sent("/hand", "PUT"), [{ pin: "auto", steer: "stick" }, { pin: "music", steer: "stick" }]);
  assert.deepEqual([drive.row("steer:stick").getAttribute("aria-pressed"), drive.row("pin:music").getAttribute("aria-pressed")], ["true", "true"]);
  drive.replies["PUT /api/drive/hand"] = () => replied(500, { error: "That couldn't be saved" });
  await drive.click(drive.row("pin:auto"));
  assert.deepEqual([drive.text("drv-said"), drive.row("pin:music").getAttribute("aria-pressed")], ["That couldn't be saved", "true"]);
  await drive.click(drive.row("main"));
  assert.equal(drive.lit(), "nunchuk");
  const own = { kind: "nunchuk", name: "Nunchuk", go: false, drive: -1, slide: 0, spin: 0, buttons: 0, y: 0 };
  drive.sticks.held = own;
  await drive.pass(100, 20);
  assert.equal(drive.lit(), "nunchuk", "leaning it isn't choosing");
  drive.sticks.held = { ...own, y: -1 };
  await drive.pass(100, 20);
  assert.equal(drive.lit(), "camera");
});

test("Stop stays under the finger until it lifts, so the tap can't land on Start, and the space bar presses it too", async () => {
  const drive = await openDrive({ look: {}, touch: true });
  drive.sticks.plugged = true;
  await drive.pass(300, 20);
  drive.byId("drv-hand-stop").dispatchEvent(pageEvent("pointerdown", {}));
  await drive.pass(1000, 50);
  assert.deepEqual([drive.sent("/stop").length, drive.shown("drv-hand"), drive.shown("drv-ready")], [1, true, false]);
  drive.view.dispatchEvent(pageEvent("pointerup", {}));
  assert.equal(drive.shown("drv-ready"), false, "the click comes just after");
  await drive.pass(500, 50);
  assert.deepEqual([drive.shown("drv-hand"), drive.shown("drv-ready")], [false, true]);
  const keyed = await openDrive({ look: {}, touch: true });
  keyed.sticks.plugged = true;
  await keyed.pass(300, 20);
  keyed.byId("drv-hand-stop").dispatchEvent(pageEvent("keydown", { key: " " }));
  await keyed.pass(100, 20);
  assert.deepEqual([keyed.sent("/stop").length, keyed.sticks.on], [1, false]);
});

test("with no picture of its own the phone slows by the screen he's watching, and as if blind when nobody's showing one", async () => {
  const drive = await openDrive({ look: {}, touch: true });
  drive.sticks.plugged = true;
  await drive.pass(300, 20);
  const { send, ageMs } = drive.sticks.parts;
  const one = sticksOf({ boot: "0a0b0c0d", n: 1, kind: "nunchuk", go: true, drive: 0.5 });
  assert.equal(ageMs(), times.pictureForgetMs, "nothing's been said yet");
  assert.match(drive.text("drv-hand-sight"), /^No other screen/);
  drive.replies["POST /api/drive/sticks"] = sighted(80);
  await send(one);
  assert.match(drive.asks.findLast((ask) => ask.path === "/api/drive/sticks")?.screen ?? "", /^[0-9a-f]{8}$/, "so the hub can leave this phone's own last picture out");
  await drive.pass(300, 20);
  assert.deepEqual([ageMs(), calm(ageMs()), drive.text("drv-hand-sight")], [80, 1, ""]);
  drive.replies["POST /api/drive/sticks"] = sighted(600);
  await send(one);
  await drive.pass(300, 20);
  assert.deepEqual([ageMs(), drive.text("drv-hand-sight")], [600, "The screen you're watching is 600 ms behind, so it goes slower"]);
  drive.replies["POST /api/drive/sticks"] = sighted(null);
  await send(one);
  assert.equal(calm(ageMs()), 0.4);
  drive.replies["POST /api/drive/sticks"] = sighted(80);
  await send(one);
  drive.replies["POST /api/drive/sticks"] = offline;
  await send(one);
  assert.equal(calm(ageMs()), 0.4, "an answer that never came says nothing about the screen");
  drive.set({ cameras: [], view: null });
  await drive.pass(300, 20);
  assert.deepEqual([ageMs(), drive.text("drv-hand-sight")], [null, ""]);
  let late = /** @type {(reply: Response) => void} */ (() => undefined);
  drive.replies["POST /api/drive/sticks"] = () => new Promise((done) => (late = done));
  const first = send(one);
  drive.replies["POST /api/drive/sticks"] = sighted(700);
  await send(one);
  late(sighted(80)());
  await first;
  assert.equal(ageMs(), 700, "an older answer that comes last doesn't count");
});

test("a page that isn't there yet is said, never opened, and going off to be a camera shuts the menu behind it", async () => {
  const drive = await openDrive({ look: { menu: true, stopped: "menu" } });
  await drive.click(drive.row("try"));
  await drive.pass(100, 20);
  assert.deepEqual([drive.text("drv-said"), drive.view.left], ["That page isn't here yet", []]);
  drive.replies["HEAD drive-try.html"] = () => new Response(null, { status: 200 });
  await drive.click(drive.row("try"));
  await drive.pass(100, 20);
  assert.deepEqual([drive.view.left.splice(0).map((one) => one.to), drive.sent("/menu")], [["drive-try.html"], []], "the menu stays open while a controller's being tried, so nothing moves");
  drive.replies["HEAD drive-camera.html"] = () => new Response(null, { status: 200 });
  await drive.click(drive.row("camera"));
  await drive.pass(100, 20);
  assert.deepEqual([drive.view.left.map((one) => one.to), drive.sent("/menu")], [["drive-camera.html"], [{ open: false }]]);
});

test("recording is off until it's pressed, says so in red words on the button, and is only told to the hub", async () => {
  let on = false;
  const drive = await openDrive({ look: {}, replies: { "POST /api/drive/film": (/** @type {any} */ one) => ({ on: (on = one.body.on) }) } });
  const button = () => [drive.text("drv-film"), drive.page.getElementById("drv-film")?.getAttribute("aria-pressed"), drive.shown("drv-film")];
  assert.deepEqual([button(), drive.sent("/film")], [["Record", "false", true], []]);
  await drive.click("drv-film");
  await drive.pass(40, 20);
  assert.deepEqual([button(), drive.sent("/film"), on], [["Recording", "true", true], [{ on: true }], true]);
  assert.match(drive.text("drv-said"), /kept on the server/);
  await drive.click("drv-film");
  await drive.pass(40, 20);
  assert.deepEqual([button(), drive.sent("/film").at(-1)], [["Record", "false", true], { on: false }]);
});

test("the picture can be turned while he drives, only while there's a camera to turn, and the hub isn't told", async () => {
  let given = 0;
  const drive = await openDrive({ look: {}, replies: { "/api/drive/cameras/robot/frame": () => (given++ === 0 ? pictured(11) : new Promise(() => undefined)) } });
  const canvas = fakeCanvas();
  Object.assign(PageElement.prototype, { getContext: () => canvas.context });
  assert.deepEqual([drive.shown("drv-turn"), drive.text("drv-turn")], [true, "Turn picture"]);
  const bar = [...drive.page.querySelectorAll("button")].map((one) => one.id);
  assert.ok(bar.indexOf("drv-turn") > bar.indexOf("drv-open"), "after Menu, or Menu goes down under the sticks on a small phone");
  await drive.click("drv-turn");
  await drive.pass(100, 20);
  assert.deepEqual(canvas.calls.find(([what]) => what === "setTransform")?.slice(1, 5), [0, 1, -1, 0]);
  assert.equal(drive.asks.some((/** @type {any} */ one) => one.method !== "GET" && !one.path.endsWith("/sticks")), false);
  drive.set({ menu: true, stopped: "menu" });
  await drive.pass(100, 20);
  assert.equal(drive.shown("drv-turn"), false);
  drive.set({ menu: false, stopped: "let-go", view: null, cameras: [] });
  await drive.pass(100, 20);
  assert.equal(drive.shown("drv-turn"), false);
});

test("a hub that says no to recording leaves it off, in the hub's own words", async () => {
  const drive = await openDrive({ look: {}, replies: { "POST /api/drive/film": () => replied(409, { error: "The disk is full" }) } });
  await drive.click("drv-film");
  await drive.pass(40, 20);
  assert.deepEqual([drive.text("drv-film"), drive.text("drv-said")], ["Record", "The disk is full"]);
});

test("recording that ends straight after it's pressed is still said, once the button has settled", async () => {
  const now = lookOf({ n: 50 });
  const live = () => new Promise((done) => setTimeout(() => done(new Response(JSON.stringify({ ...now, n: (now.n += 1) }), { status: 200, headers: { "content-type": "application/json" } })), 100));
  const drive = await openDrive({ look: {}, replies: { "/api/drive/live": live, "POST /api/drive/film": () => ({ on: true }) } });
  await drive.click("drv-film");
  await drive.pass(300, 50);
  assert.equal(drive.text("drv-film"), "Recording");
  await drive.pass(1200, 50);
  assert.deepEqual([drive.text("drv-film"), drive.text("drv-said")], ["Record", "Recording has stopped"]);
});

test("another screen's recording shows here too, on the controller's page as well, and one that stops by itself is said", async () => {
  let filming = true;
  const now = lookOf({ n: 50 });
  const live = () => new Promise((done) => setTimeout(() => done(new Response(JSON.stringify({ ...now, n: (now.n += 1) }), { status: 200, headers: { "content-type": "application/json", ...(filming ? { "x-filming": "1" } : {}) } })), 100));
  const drive = await openDrive({ look: {}, replies: { "/api/drive/live": live } });
  await drive.pass(1500, 50);
  assert.deepEqual([drive.text("drv-film"), drive.text("drv-hand-film")], ["Recording", "Recording"]);
  filming = false;
  await drive.pass(400, 50);
  assert.deepEqual([drive.text("drv-film"), drive.text("drv-hand-film"), drive.text("drv-said")], ["Record", "Record", "Recording has stopped"]);
});

test("the drives already done are one tap from the page you start on", async () => {
  const drive = await openDrive({ replies: { "HEAD drive-log.html": () => new Response(null, { status: 200 }) } });
  assert.equal(drive.shown("drv-links"), true);
  await drive.click("drv-past");
  await drive.pass(100, 20);
  assert.deepEqual(drive.view.left.map((one) => one.to), ["drive-log.html"]);
});

test("what the hub says no to is shown in its own words, and goes again", async () => {
  const drive = await openDrive({ look: { menu: true, stopped: "menu" }, replies: { "POST /api/drive/view": () => replied(404, { error: "No camera of that name is on" }) } });
  await drive.click(drive.row("view:room"));
  assert.deepEqual([drive.text("drv-said"), drive.shown("drv-said")], ["No camera of that name is on", true]);
  await drive.pass(5100, 500);
  assert.equal(drive.shown("drv-said"), false);
});

test("a race is started from the menu, which shuts to let him drive, and one the hub refuses says why and stays open", async () => {
  /** @type {any} */
  let race = { v: 1, n: 3, racing: false, lined: false, start: null, finish: null, rings: [], next: 0, lapMs: null, best: null, last: null, laps: 0 };
  let no = false;
  const drive = await openDrive({
    look: { on: true, stopped: "let-go" },
    replies: {
      "/api/drive/race": () => race,
      "POST /api/drive/race": (/** @type {any} */ one) => (no ? replied(409, { error: "Can't hear the robot" }) : (race = { ...race, n: race.n + 1, racing: one.body.do !== "stop", lined: true, start: { x: 0, y: 120, turn: 0 } })),
    },
  });
  await drive.click("drv-open");
  drive.row("race").click();
  await drive.pass(40, 20);
  assert.equal(drive.lit(), "race:start");
  no = true;
  drive.row("race:start").click();
  await drive.pass(60, 20);
  assert.deepEqual([drive.now().menu, drive.page.getElementById("drv-said").textContent], [true, "Can't hear the robot"]);
  no = false;
  drive.row("race:start").click();
  await drive.pass(100, 20);
  assert.deepEqual([drive.sent("/race"), drive.now().menu], [[{ do: "start" }, { do: "start" }], false]);
  assert.equal(drive.page.querySelector(".drv-race")?.textContent, "Cross the line to start");
  await drive.click("drv-open");
  assert.equal(drive.row("race").getAttribute("aria-pressed"), "true");
  drive.row("race").click();
  await drive.pass(40, 20);
  assert.deepEqual([drive.lit(), drive.row("race:finish").getAttribute("aria-disabled")], ["race:start", "true"]);
  drive.row("main").click();
  await drive.pass(40, 20);
  assert.equal(drive.lit(), "race");
});

/**
 * @param {{ volts?: number | null, near?: () => number | null, look?: any, replies?: Record<string, any>, reports?: boolean, turns?: boolean }} [options]
 */
async function atCheck({ volts = 5.9, near = () => null, look = {}, replies = {}, reports = true, turns = true } = {}) {
  /** @type {number[]} */
  let going = [0, 0];
  const drive = await openDrive({ look: { menu: true, stopped: "menu", battery: volts, live: null, wiring: false, ...look }, replies: { "POST /api/drive/sticks": (/** @type {any} */ one) => {
    const { go, drive: ahead, slide, spin } = one.body;
    going = go && turns ? mix(drive.now().setup.wheels, ahead, slide, spin).map((share) => (share * drive.now().setup.top) / 100) : drive.now().setup.wheels === "three" ? [0, 0, 0] : [0, 0];
    return { v: 1, on: true, yours: go, near: near() };
  }, ...replies } });
  let count = 0;
  const run = async (/** @type {number} */ ms) => {
    for (let past = 0; past < ms; past += 10) {
      if (reports && ++count % 10 === 0) drive.set(/** @type {any} */ ({ wheels: going, battery: volts === null ? null : volts - (going.some((one) => one !== 0) ? 0.5 : 0), live: { told: going.map((one) => 1500 + Math.round(one * 500)), felt: going.map(() => true) }, robot: { ...lookOf().robot, ageMs: 0 } }));
      await drive.pass(10, 10);
    }
  };
  await drive.click(drive.row("wires"));
  const told = () => ({ head: drive.page.querySelector(".drv-told-head")?.textContent ?? "", says: [...drive.page.querySelectorAll(".drv-told-says")].map((one) => one.textContent) });
  return { ...drive, run, told };
}
/** @param {any[]} sent */
const wheelsTurned = (sent, kind = /** @type {"two" | "three"} */ ("two")) => sent.map((one) => (one.go ? mix(kind, one.drive, one.slide, one.spin).flatMap((share, at) => (Math.abs(share) > 0.02 ? [at] : [])).join("+") : "-")).filter((one, at, all) => one !== all[at - 1]);

test("showing the wiring is told to the hub from the menu, the other way each time, and two screens that hear one press ask for the same", async () => {
  let on = false;
  const drive = await openDrive({ look: /** @type {any} */ ({ menu: true, stopped: "menu", live: null, wiring: false }), replies: { "POST /api/drive/wiring": (/** @type {any} */ one) => (on = one.body.on, drive.set(/** @type {any} */ ({ wiring: on }))) } });
  assert.equal(drive.row("wiring").getAttribute("aria-pressed"), "false");
  await drive.click(drive.row("wiring"));
  await drive.pass(50, 10);
  assert.equal(drive.row("wiring").getAttribute("aria-pressed"), "true");
  await drive.click(drive.row("wiring"));
  assert.deepEqual([drive.sent("/wiring"), drive.shown("drv-menu")], [[{ on: true }, { on: false }], true]);
  const driver = (/** @type {boolean} */ go) => ({ id: "nunchuk-1", name: "Nunchuk", kind: /** @type {const} */ ("nunchuk"), go, drive: 0, slide: 0, spin: 0 });
  drive.set({ driver: driver(false) });
  await drive.pass(200, 20);
  drive.set(/** @type {any} */ ({ driver: driver(true), wiring: true }));
  await drive.pass(200, 20);
  assert.deepEqual(drive.sent("/wiring").at(-1), { on: true }, "the other screen had already turned it on");
});

test("the wire check turns nothing on a tap, and held it watches at rest, turns each wheel alone and slowly, stops by itself and says what it saw until the menu's left", async () => {
  const drive = await atCheck();
  assert.equal(drive.lit(), "check");
  await drive.click(drive.row("check"));
  assert.deepEqual([drive.sent("/sticks"), drive.sent("/menu")], [[], []]);
  await pressDown(drive, "check");
  await drive.run(300);
  assert.ok(drive.sent("/sticks").every((one) => !one.go), "at rest first");
  assert.match(drive.told().head, /^Keep holding\. Watching/);
  await drive.run(4000);
  const sent = drive.sent("/sticks");
  assert.deepEqual(wheelsTurned(sent), ["-", "0", "-", "1", "-"]);
  assert.ok(sent.filter((one) => one.go).every((one) => mix("two", one.drive, one.slide, one.spin).every((share) => share * 0.6 <= 0.255)));
  assert.ok(sent.filter((one) => one.go).length <= 30, "about half a second each");
  assert.equal(new Set(sent.map((one) => one.boot)).size, 1);
  assert.deepEqual(drive.told(), { head: "Finished. This is what it saw", says: ["5.9 V at rest, and steady", "The signal's there on GP0", "Dipped 0.5 V while it was told to turn, from 5.9 to 5.4 V", "The signal's there on GP1", "Dipped 0.5 V while it was told to turn, from 5.9 to 5.4 V"] });
  await letGo(drive);
  assert.deepEqual([drive.sent("/menu"), drive.sent("/sticks").length], [[{ open: false }, { open: true }], sent.length]);
  await drive.click(drive.row("main"));
  assert.equal(drive.lit(), "wires");
  await drive.click(drive.row("wires"));
  assert.match(drive.told().head, /^Finished/, "still there while the menu's open");
  await drive.click(drive.row("main"));
  await drive.click(drive.row("drive"));
  await drive.pass(100, 20);
  await drive.click("drv-open");
  await drive.pass(100, 20);
  await drive.click(drive.row("wires"));
  assert.equal(drive.told().head, "");
});

test("with three wheels the check turns all three, one at a time", async () => {
  const drive = await atCheck({ volts: null, look: { setup: { ...lookOf().setup, wheels: "three" }, wheels: [0, 0, 0] } });
  await pressDown(drive, "check");
  await drive.run(4000);
  assert.deepEqual(wheelsTurned(drive.sent("/sticks"), "three"), ["-", "0", "-", "1", "-", "2", "-"]);
  assert.match(drive.told().says[0], /^No battery reading/);
});

test("the wire check stops for everything a held wheel does: let go, a hidden page, the hub gone, the robot gone, something close, drive mode off", async () => {
  /** @type {Record<string, (drive: Awaited<ReturnType<typeof atCheck>>) => unknown>} */
  const ends = {
    "let go": (drive) => letGo(drive),
    cancelled: (drive) => letGo(drive, "pointercancel"),
    hidden: (drive) => drive.hide(true),
    "robot gone": (drive) => drive.set({ robot: { .../** @type {any} */ (lookOf().robot), there: false }, stopped: "no-robot", wheels: [] }),
    "drive mode off": (drive) => drive.set({ on: false, stopped: "off", menu: false }),
    "hub gone": (drive) => drive.refuse(500),
    "guests": (drive) => drive.refuse(404),
  };
  for (const [why, end] of Object.entries(ends)) {
    const drive = await atCheck();
    await pressDown(drive, "check");
    await drive.run(750);
    assert.equal(drive.sent("/sticks").at(-1).go, true, `${why}: it was turning`);
    await end(drive);
    await drive.pass(why === "hub gone" ? 2500 : 300, 10);
    const count = drive.sent("/sticks").length;
    await drive.pass(1500, 10);
    assert.deepEqual([drive.sent("/sticks").at(-1).go, drive.sent("/sticks").length, wheelsTurned(drive.sent("/sticks"))], [false, count, ["-", "0", "-"]], why);
    if (why === "let go" || why === "hidden") {
      assert.equal(drive.told().head, "Stopped early. It got as far as the left wheel");
      assert.equal(drive.told().says.at(-1), "Not reached, so nothing to say");
    }
  }
  let near = /** @type {number | null} */ (390);
  const close = await atCheck({ near: () => near });
  await pressDown(close, "check");
  await close.run(300);
  assert.deepEqual([close.sent("/sticks").map((one) => one.go), close.told().head], [[false], ""]);
  assert.match(close.text("drv-said"), /^Something's close in front/);
  await letGo(close);
  near = null;
  await pressDown(close, "check");
  await close.run(750);
  near = 150;
  await close.run(500);
  assert.deepEqual([close.sent("/sticks").at(-1).go, wheelsTurned(close.sent("/sticks"))], [false, ["-", "0", "-"]]);
});

test("the wire check never starts late, never without a robot, and is left to the screen itself by a gadget on the Wi-Fi", async () => {
  /** @type {(() => void)[]} */
  const answers = [];
  const drive = await atCheck({ replies: { "POST /api/drive/menu": (/** @type {any} */ one) => new Promise((done) => answers.push(() => done(drive.set({ menu: one.body.open })))) } });
  await pressDown(drive, "check");
  await letGo(drive);
  answers[0]();
  await drive.run(1500);
  assert.deepEqual([drive.sent("/sticks"), drive.told().head], [[], ""]);
  const none = await atCheck({ look: { robot: null, stopped: "no-robot" }, reports: false });
  await pressDown(none, "check");
  await none.run(300);
  assert.deepEqual([none.sent("/sticks"), none.sent("/menu"), none.text("drv-said")], [[], [], "Can't hear the robot"]);
  const far = await atCheck();
  const driver = (/** @type {boolean} */ go) => ({ id: "nunchuk-1", name: "Nunchuk", kind: /** @type {const} */ ("nunchuk"), go, drive: 0, slide: 0, spin: 0 });
  far.set({ driver: driver(false) });
  await far.pass(200, 20);
  far.set({ driver: driver(true) });
  await far.pass(1200, 20);
  assert.deepEqual([far.sent("/sticks"), far.sent("/menu"), far.text("drv-said")], [[], [], "Hold that one on a phone or laptop"]);
});

test("a wire check held with this page's own controller waits till the hub knows, and stops when he lets go of it", async () => {
  const drive = await atCheck();
  drive.sticks.held = { kind: "pad", name: "Pad", go: false, drive: 0, slide: 0, spin: 0, buttons: 0 };
  await drive.pass(50, 10);
  drive.sticks.held.go = true;
  await drive.run(300);
  assert.deepEqual(drive.sent("/menu"), []);
  await drive.sticks.parts.send(sticksOf({ boot: "0a0b0c0d", n: 1, kind: "pad", go: true }));
  await drive.run(900);
  assert.deepEqual([drive.sent("/menu"), drive.sent("/sticks").at(-1).go], [[{ open: false }], true]);
  drive.sticks.held.go = false;
  await drive.run(200);
  assert.deepEqual([drive.sent("/sticks").at(-1).go, drive.told().head], [false, "Stopped early. It got as far as the left wheel"]);
  drive.sticks.held.go = true;
  await drive.sticks.parts.send(sticksOf({ boot: "0a0b0c0d", n: 2, kind: "pad", go: true }));
  await drive.run(900);
  assert.equal(drive.sent("/sticks").at(-1).go, true);
  await drive.hide(true);
  await drive.run(100);
  assert.equal(drive.sent("/sticks").at(-1).go, false, "a page that's put away can't see him let go");
});

test("a robot that hears but never says it's turning, or stops reporting, gets no wheel held longer than a second and a half, and nothing's made of it", async () => {
  const drive = await atCheck({ turns: false });
  await pressDown(drive, "check");
  await drive.run(6000);
  assert.ok(drive.sent("/sticks").filter((one) => one.go).length <= 2 * 32);
  assert.deepEqual(drive.told().says.slice(1), Array(2).fill("The robot never said it was turning this one, so there's nothing to say"));
});

/** @param {boolean} go @param {string} [id] */
const theirs = (go, id = "nunchuk-1") => ({ id, name: "One", kind: /** @type {const} */ ("nunchuk"), go, drive: 0.5, slide: 0, spin: 0 });
/** @param {any[]} sent */
const wentOn = (sent) => sent.some((one) => one.go);

test("while the check watches with everything still, anybody else who starts driving ends it, by the hub's own answer or by the look, and it says so", async () => {
  for (const how of ["answer", "look", "held back", "Jarvis"]) {
    for (const when of ["rest", "settling"]) {
      let going = false;
      const drive = await atCheck({ replies: how === "answer" ? { "POST /api/drive/sticks": (/** @type {any} */ one) => {
        if (one.body.go) drive.set({ wheels: [0.25, 0] });
        return { v: 1, on: true, yours: one.body.go, near: null, stopped: one.body.go || going ? null : "let-go" };
      } } : {}, reports: how !== "answer" || when === "rest" });
      await pressDown(drive, "check");
      if (when === "rest") await drive.run(100);
      else for (let turn = 0; turn < 300 && wheelsTurned(drive.sent("/sticks")).join() !== "-,0,-"; turn++) await drive.run(10);
      const before = drive.sent("/sticks").filter((one) => one.go).length;
      assert.equal(drive.sent("/sticks").at(-1).go, false, `${how} ${when}`);
      going = true;
      if (how === "look") drive.set({ driver: theirs(true), stopped: null });
      if (how === "held back") drive.set({ driver: theirs(true), stopped: "near" });
      if (how === "Jarvis") drive.set({ driver: theirs(false, "jarvis"), stopped: "let-go" });
      await drive.run(how === "held back" && when === "rest" ? 900 : 200);
      if (how !== "held back" || when !== "rest") assert.equal(drive.sent("/sticks").filter((one) => one.go).length, before, `${how} ${when}`);
      assert.deepEqual([drive.text("drv-said"), drive.now().menu], ["Somebody else is driving", true], `${how} ${when}`);
      await letGo(drive);
    }
  }
});

test("a short push from another controller between two answers still ends the check", async () => {
  const drive = await atCheck();
  await pressDown(drive, "check");
  await drive.run(110);
  drive.replies["POST /api/drive/sticks"] = () => new Promise((done) => setTimeout(() => done({ v: 1, on: true, yours: false, near: null, stopped: "let-go" }), 500));
  await drive.run(60);
  drive.set({ driver: theirs(true), stopped: null });
  await drive.run(150);
  drive.set({ driver: null, stopped: "let-go" });
  await drive.run(500);
  assert.equal(drive.text("drv-said"), "Somebody else is driving");
  await letGo(drive);
});

test("neither the check nor a wheel starts while Jarvis is driving, and his go isn't ended by trying", async () => {
  for (const [key, jarvis] of /** @type {[string, "look" | "panel"][]} */ ([["check", "look"], ["check", "panel"], ["spin:0", "look"]])) {
    const drive = await atCheck();
    if (key === "spin:0") {
      await drive.click(drive.row("main"));
      await atWheel(drive);
    }
    if (jarvis === "look") drive.set({ driver: theirs(false, "jarvis") });
    else {
      drive.replies["/api/drive/himself/live?after=-1"] = () => new Response(JSON.stringify({}), { status: 200, headers: { "x-jarvis": "1" } });
      drive.replies["/api/drive/live"] = () => new Response(JSON.stringify(lookOf({ n: 5000, menu: true, stopped: "menu" })), { status: 200, headers: { "content-type": "application/json", "x-jarvis": "1" } });
      drive.set({});
    }
    await drive.pass(300, 10);
    await pressDown(drive, key);
    await drive.pass(300, 10);
    assert.deepEqual([drive.sent("/sticks"), drive.sent("/menu"), drive.text("drv-said")], [[], [], "Jarvis is driving. Stop him first"], `${key} ${jarvis}`);
    await letGo(drive);
  }
});

test("letting go and pressing again during a slow answer still ends it, for a finger and for his own controller, for the check and for one wheel", async () => {
  for (const key of ["check", "spin:0"]) {
    for (const by of ["finger", "own"]) {
      const drive = await atCheck();
      if (key === "spin:0") {
        await drive.click(drive.row("main"));
        await atWheel(drive);
      }
      drive.sticks.held = { kind: "pad", name: "Pad", go: false, drive: 0, slide: 0, spin: 0, buttons: 0 };
      await drive.pass(50, 10);
      if (by === "finger") await pressDown(drive, key);
      else {
        drive.sticks.held.go = true;
        await drive.sticks.parts.send(sticksOf({ boot: "0a0b0c0d", n: 1, kind: "pad", go: true }));
      }
      await drive.run(900);
      assert.equal(drive.sent("/sticks").at(-1).go, true, `${key} ${by}`);
      drive.replies["POST /api/drive/sticks"] = () => new Promise((done) => setTimeout(() => done({ v: 1, on: true, yours: true, near: null }), 400));
      await drive.run(100);
      if (by === "finger") {
        await letGo(drive);
        drive.view.dispatchEvent(pageEvent("pointerup"));
        await pressDown(drive, key);
      } else {
        drive.sticks.held.go = false;
        await drive.run(50);
        drive.sticks.held.go = true;
      }
      const count = drive.sent("/sticks").length;
      await drive.run(450);
      assert.deepEqual([drive.sent("/sticks").length, drive.sent("/sticks").at(-1).go], [count + 1, false], `${key} ${by}`);
    }
  }
});

test("another screen opening the menu ends the check, even if it's shut again before the next answer", async () => {
  const drive = await atCheck();
  await pressDown(drive, "check");
  await drive.run(900);
  assert.equal(drive.sent("/sticks").at(-1).go, true);
  drive.replies["POST /api/drive/sticks"] = () => new Promise((done) => setTimeout(() => done({ v: 1, on: true, yours: true, near: null }), 500));
  await drive.run(60);
  drive.set({ menu: true, stopped: "menu" });
  await drive.run(120);
  drive.set({ menu: false, stopped: "let-go" });
  const count = drive.sent("/sticks").length;
  await drive.run(600);
  assert.deepEqual([drive.sent("/sticks").length, drive.sent("/sticks").at(-1).go], [count + 1, false]);
  await drive.run(600);
  assert.match(drive.told().head, /^Stopped early/);
  await letGo(drive);
});

test("what an old check saw goes when a new one's held, even one that's refused", async () => {
  const drive = await atCheck();
  await pressDown(drive, "check");
  await drive.run(4000);
  await letGo(drive);
  assert.match(drive.told().head, /^Finished/);
  drive.set({ robot: null, stopped: "no-robot" });
  await drive.pass(200, 10);
  await pressDown(drive, "check");
  await drive.pass(100, 10);
  assert.deepEqual([drive.text("drv-said"), drive.told().head], ["Can't hear the robot", ""]);
  await letGo(drive);
});

test("no wheel starts until the hub has answered once, since only that says how near things are", async () => {
  for (const key of ["check", "spin:0"]) {
    let lost = 2;
    const drive = await atCheck({ near: () => 390 });
    const answers = drive.replies["POST /api/drive/sticks"];
    drive.replies["POST /api/drive/sticks"] = (/** @type {any} */ one) => (lost-- > 0 ? replied(500, {}) : answers(one));
    if (key === "spin:0") {
      await drive.click(drive.row("main"));
      await atWheel(drive);
    }
    await pressDown(drive, key);
    await drive.run(600);
    assert.deepEqual([wentOn(drive.sent("/sticks")), drive.sent("/sticks").length], [false, 3], key);
    assert.match(drive.text("drv-said"), /^Something's close in front/, key);
    await letGo(drive);
    lost = Infinity;
    drive.forget();
    await pressDown(drive, key);
    await drive.run(900);
    assert.deepEqual([wentOn(drive.sent("/sticks")), drive.text("drv-said")], [false, troubleWords.lost[0]], key);
    await letGo(drive);
  }
});

test("a check where the robot never says it's stopped between wheels says nothing about the next one's power", async () => {
  let turned = 0;
  const drive = await atCheck({ reports: false, replies: { "POST /api/drive/sticks": (/** @type {any} */ one) => {
    if (one.body.go) turned = one.body.spin > 0 ? 1 : 2;
    return { v: 1, on: true, yours: one.body.go, near: null };
  } } });
  await pressDown(drive, "check");
  for (let turn = 0; turn < 40; turn++) {
    const wheels = [turned === 1 ? 0.25 : 0, turned === 2 ? 0.25 : 0];
    drive.set({ wheels, battery: turned === 0 ? 5.9 : 5.4, live: { told: wheels.map((one) => 1500 + one * 400), felt: [true, true] }, robot: { .../** @type {any} */ (lookOf().robot), ageMs: 0 } });
    await drive.run(100);
  }
  assert.deepEqual(drive.told().says.slice(1), ["The signal's there on GP0", "Dipped 0.5 V while it was told to turn, from 5.9 to 5.4 V", "The signal's there on GP1", "Can't tell about its power, because the robot never said it was still first"]);
  await letGo(drive);
});
