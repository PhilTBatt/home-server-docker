// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { afterEach, test } from "node:test";
import { fakeCanvas, lookOf, replied } from "./drive-rig.js";
import { askMostMs, doingNow, endedMs, heldMostMs, keepEveryMs, lostWords, missedWords, pickHeld, readWander, stripOf } from "./drive-wander.js";
import { PageElement, pageEvent } from "./page-dom.js";
import { openPage } from "./page-rig.js";

registerHooks({
  resolve(specifier, context, next) {
    if (specifier !== "./drive-sticks.js") return next(specifier, context);
    return { url: `data:text/javascript,${encodeURIComponent("export const createSticks = () => globalThis.wanderSticks;")}`, shortCircuit: true };
  },
});

/** @type {(() => void)[]} */
const after = [];
afterEach(() => {
  for (const run of after.splice(0)) run();
});

const toldOf = (/** @type {object} */ more = {}) => /** @type {import("./drive-wander.js").WanderTold} */ ({ v: 1, on: true, go: "ab12cd34", doing: "forward", near: null, seconds: 170, ended: null, ...more });
const endedOf = (/** @type {string} */ say, why = "asked") => toldOf({ on: false, go: null, doing: null, seconds: 180, ended: { why, say, agoMs: 0 } });

/** @param {{ replies?: Record<string, any>, look?: object }} [options] */
async function openDrive({ replies = {}, look = {} } = {}) {
  let n = 10;
  let shut = 200;
  const state = { look: lookOf(look), told: toldOf(), keep: /** @type {any} */ (() => state.told) };
  const sticks = { held: /** @type {any} */ (null), start() {}, stop() {}, now: () => sticks.held, there: () => [], plugged: () => false, tilt: async () => false };
  Object.defineProperty(globalThis, "wanderSticks", { configurable: true, value: sticks });
  Object.assign(PageElement.prototype, { getContext: () => fakeCanvas().context });
  const held = (/** @type {any} */ _ask, /** @type {AbortSignal} */ signal) => new Promise((_done, failed) => signal?.addEventListener("abort", () => failed(new Error("aborted"))));
  const page = await openPage({
    html: readFileSync(new URL("./drive.html", import.meta.url), "utf8"),
    script: "drive.js",
    replies: {
      "/api/mode": () => ({ mode: "normal" }),
      "/api/drive/live": async () => {
        await new Promise((done) => setTimeout(done, 100));
        return shut === 200 ? { ...state.look, n: (n += 1) } : replied({ error: "No" }, shut);
      },
      "/api/drive/cameras/robot/frame": held,
      "/api/drive/cameras/room/frame": held,
      "POST /api/drive/menu": (/** @type {any} */ one) => (state.look = { ...state.look, menu: one.body.open, n: (n += 1) }),
      "/api/drive/wander": () => state.told,
      "POST /api/drive/wander/start": () => state.told,
      "POST /api/drive/wander/keep": () => state.keep(),
      "POST /api/drive/wander/stop": () => (state.told = endedOf("Stopped.")),
      ...replies,
    },
    around: {
      requestAnimationFrame: (/** @type {() => void} */ run) => setTimeout(run, 16),
      cancelAnimationFrame: (/** @type {any} */ id) => clearTimeout(id),
      performance: { now: () => Date.now() },
      getComputedStyle: () => ({ getPropertyValue: () => "" }),
      devicePixelRatio: 1,
      matchMedia: () => ({ matches: false }),
      navigator: { wakeLock: { request: async () => undefined } },
      createImageBitmap: async () => ({ width: 640, height: 480, close() {} }),
    },
  });
  after.push(() => void (shut = 404));
  await page.pass(400, 20);
  const posts = (/** @type {string} */ path) => page.asks.filter((one) => one.method === "POST" && one.path === `/api/drive${path}`);
  const row = (/** @type {string} */ key) => /** @type {any} */ (page.page.querySelector(`[data-key="${key}"]`));
  const strip = () => (page.shown("drv-wander") ? [page.text("drv-wander-big"), page.shown("drv-wander-stop")] : null);
  return {
    ...page, state, sticks, posts, row, strip,
    async begin() {
      state.look = { ...state.look, menu: true };
      await page.pass(300, 20);
      row("wander").click();
      await page.pass(200, 20);
    },
  };
}

test("it reads only what the hub's shape allows, and says what it's doing in plain words", () => {
  assert.ok(readWander(toldOf()) !== null && readWander(endedOf("Stopped.")) !== null);
  for (const odd of [null, "on", {}, toldOf({ v: 2 }), toldOf({ on: 1 }), toldOf({ go: 4 }), toldOf({ doing: "flying" }), toldOf({ near: -1 }), toldOf({ near: "30" }), toldOf({ seconds: -1 }), toldOf({ ended: { why: "asked" } })]) assert.equal(readWander(odd), null);
  assert.deepEqual([doingNow(toldOf()), doingNow(toldOf({ near: 2000 })), doingNow(toldOf({ doing: "turning", near: 304 })), doingNow(toldOf({ doing: "looking", near: 300 }))], ["Going forward", "Going forward", "Turning, something's 30 cm ahead", "Looking for a clear way"]);
  assert.deepEqual(stripOf(toldOf(), { sinceMs: 9000 }), { big: "Going forward", small: "2:41 left. Push a stick to take over", stop: true });
});

test("picking it shuts the menu first, then starts it, and keeps telling the hub this screen's still here", async () => {
  const drive = await openDrive();
  await drive.begin();
  const order = drive.asks.filter((one) => one.method === "POST").map((one) => one.path);
  assert.ok(order.indexOf("/api/drive/menu") < order.indexOf("/api/drive/wander/start"));
  assert.deepEqual([drive.posts("/menu").at(-1)?.body, drive.posts("/wander/start").map((one) => one.body), drive.strip()], [{ open: false }, [{}], ["Going forward", true]]);
  await drive.pass(keepEveryMs * 4, 20);
  const kept = drive.posts("/wander/keep");
  assert.ok(kept.length >= 3 && kept.length <= 5, String(kept.length));
  assert.deepEqual(kept[0].body, { go: "ab12cd34" });
});

test("a hidden page says nothing, so the hub stops the robot, and says why when it's looked at again", async () => {
  const drive = await openDrive();
  await drive.begin();
  await drive.hide(true);
  const before = drive.posts("/wander/keep").length;
  await drive.pass(3000, 20);
  assert.equal(drive.posts("/wander/keep").length, before);
  drive.state.keep = () => replied({ error: "The screen that started it went quiet, so it's stopped.", why: "lost" }, 409);
  await drive.hide(false);
  await drive.pass(700, 20);
  assert.deepEqual(drive.strip(), ["The screen that started it went quiet, so it's stopped.", false]);
});

test("Stop is told to the hub at once, and when that can't get through drive mode goes off instead", async () => {
  const drive = await openDrive();
  await drive.begin();
  drive.byId("drv-wander-stop").dispatchEvent(pageEvent("pointerdown"));
  await drive.pass(100, 20);
  assert.deepEqual([drive.posts("/wander/stop").length, drive.posts("/stop").length, drive.strip()], [1, 0, ["Stopped.", false]]);
  const kept = drive.posts("/wander/keep").length;
  await drive.pass(endedMs + 200, 50);
  assert.deepEqual([drive.posts("/wander/keep").length, drive.strip()], [kept, null]);

  const broken = await openDrive({ replies: { "POST /api/drive/wander/stop": () => replied({ error: "No" }, 500), "POST /api/drive/stop": () => ({ on: false }) } });
  await broken.begin();
  broken.byId("drv-wander-stop").dispatchEvent(pageEvent("pointerdown"));
  await broken.pass(100, 20);
  assert.deepEqual([broken.posts("/stop").length, broken.strip()], [1, ["Stopped.", false]]);

  const dead = await openDrive({ replies: { "POST /api/drive/wander/stop": () => replied({}, 502), "POST /api/drive/stop": () => replied({}, 502) } });
  await dead.begin();
  const past = dead.posts("/wander/keep").length;
  dead.byId("drv-wander-stop").dispatchEvent(pageEvent("pointerdown"));
  await dead.pass(1500, 20);
  assert.deepEqual([dead.text("drv-said"), dead.shown("drv-wander-stop"), dead.posts("/wander/keep").length], [missedWords, true, past], "it stops saying it's here, so the hub ends it anyway");
});

test("the hub's own words are shown when it won't start and when somebody takes over, for a few seconds", async () => {
  const no = await openDrive({ replies: { "POST /api/drive/wander/start": () => replied({ error: "The hub can't hear the robot, so it's staying put.", why: "no-robot" }, 409) } });
  await no.begin();
  assert.deepEqual([no.text("drv-said"), no.strip(), no.posts("/wander/start").length], ["The hub can't hear the robot, so it's staying put.", null, 1]);
  const drive = await openDrive();
  await drive.begin();
  drive.state.keep = () => endedOf("You've got the controls, so it's stopped driving itself.", "taken");
  await drive.pass(700, 20);
  assert.deepEqual(drive.strip(), ["You've got the controls, so it's stopped driving itself.", false]);
  await drive.pass(endedMs + 200, 50);
  assert.equal(drive.strip(), null);
});

const takenReply = () => replied({ error: "Somebody's got the controls.", why: "taken" }, 409);
const nunchuk = (/** @type {object} */ more = {}) => ({ id: "gadget-1", name: "Nunchuk", kind: "nunchuk", go: true, drive: 0, slide: 0, spin: 0, ...more });

/** @param {() => any} answer */
async function pickedFar(answer) {
  const drive = await openDrive({ replies: { "POST /api/drive/wander/start": answer } });
  drive.state.look = { ...drive.state.look, menu: true, driver: /** @type {any} */ (nunchuk({ go: false })) };
  await drive.pass(300, 20);
  for (let step = 0; step < 20 && drive.page.querySelector(".drv-lit")?.dataset.key !== "wander"; step++) {
    drive.page.dispatchEvent(pageEvent("keydown", { key: "ArrowDown" }));
  }
  drive.state.look = { ...drive.state.look, driver: /** @type {any} */ (nunchuk()) };
  await drive.pass(260, 20);
  return drive;
}

test("the button that picked it from the Nunchuk is still down for a moment, so it's asked again until it's let go, and not for ever", async () => {
  let held = true;
  const answer = () => (held ? takenReply() : toldOf());
  const drive = await pickedFar(answer);
  assert.deepEqual([drive.posts("/wander/start").length > 0, drive.strip(), drive.text("drv-said")], [true, null, ""]);
  held = false;
  await drive.pass(400, 20);
  assert.deepEqual(drive.strip(), ["Going forward", true]);
  held = true;
  const stuck = await pickedFar(answer);
  await stuck.pass(heldMostMs + 500, 50);
  assert.equal(stuck.text("drv-said"), "Somebody's got the controls.");
});

test("driving just after picking it, somebody else driving, Stop, or a pick with nothing held ends the wait, so it never sets off by itself later", async () => {
  /** @type {[string, (drive: Awaited<ReturnType<typeof pickedFar>>) => void][]} */
  const ways = [
    ["pushed", (drive) => void (drive.state.look = { ...drive.state.look, driver: /** @type {any} */ (nunchuk({ drive: 0.9 })) })],
    ["another driver", (drive) => void (drive.state.look = { ...drive.state.look, driver: /** @type {any} */ (nunchuk({ id: "page-ffffffff" })) })],
    ["this device's stick", (drive) => void (drive.sticks.held = { go: true, drive: 0.8, slide: 0, spin: 0 })],
    ["Stop", (drive) => drive.byId("drv-hand-stop").dispatchEvent(pageEvent("pointerdown"))],
  ];
  for (const [how, act] of ways) {
    let held = true;
    const drive = await pickedFar(() => (held ? takenReply() : toldOf()));
    act(drive);
    await drive.pass(300, 20);
    held = false;
    const asked = drive.posts("/wander/start").length;
    await drive.pass(1000, 20);
    assert.deepEqual([drive.posts("/wander/start").length, drive.strip()], [asked, null], how);
  }
  const tapped = await openDrive({ replies: { "POST /api/drive/wander/start": takenReply } });
  await tapped.begin();
  await tapped.pass(1000, 20);
  assert.deepEqual([tapped.posts("/wander/start").length, tapped.text("drv-said")], [1, "Somebody's got the controls."]);
});

test("the button on this device's own controller is waited for until it's let go, and a second press isn't", () => {
  const now = { own: /** @type {any} */ ({ go: true, drive: 0, spin: 0 }), driver: null };
  const waits = pickHeld(() => now);
  assert.equal(waits(), true);
  now.own = { go: false, drive: 0, spin: 0 };
  assert.equal(waits(), true);
  now.own = { go: true, drive: 0, spin: 0 };
  assert.equal(waits(), false);
  now.own = { go: false, drive: 0, spin: 0 };
  assert.equal(waits(), false, "it stays ended");
  const other = { own: /** @type {any} */ ({ go: true, drive: 0, spin: 0 }), driver: /** @type {any} */ (null) };
  const still = pickHeld(() => other);
  assert.equal(still(), true);
  other.driver = nunchuk();
  assert.equal(still(), false, "somebody else took it while this one was down");
  const far = { own: null, driver: /** @type {any} */ (nunchuk()) };
  const again = pickHeld(() => far);
  far.driver = null;
  assert.equal(again(), true);
  far.driver = nunchuk();
  assert.equal(again(), false, "the same one, pressed again");
});

test("this page waits longer for an answer than the hub waits for the robot", () => {
  const most = Number(/wanderRobotWaitMs = ([\d_]+)/.exec(readFileSync(new URL("../api/src/modules/drive/wander-routes.ts", import.meta.url), "utf8"))?.[1].replace("_", ""));
  assert.ok(most > 0 && most + 300 <= askMostMs, `${most} against ${askMostMs}`);
});

test("another screen shows it and can stop it, but never keeps it going", async () => {
  const drive = await openDrive({ look: { driver: { id: "wander", name: "The robot itself", kind: "controller", go: true, drive: 0.4, slide: 0, spin: 0 }, stopped: null } });
  await drive.pass(1500, 20);
  assert.deepEqual([drive.strip(), drive.posts("/wander/keep").length], [["Going forward", true], 0]);
  drive.byId("drv-wander-stop").dispatchEvent(pageEvent("pointerdown"));
  await drive.pass(60, 20);
  assert.equal(drive.posts("/wander/stop").length, 1);
});

test("losing the hub says so, and it carries on when the hub's back", async () => {
  const drive = await openDrive();
  await drive.begin();
  drive.state.keep = () => Promise.reject(new TypeError("fetch failed"));
  await drive.pass(700, 20);
  assert.deepEqual(drive.strip(), [lostWords, true]);
  drive.state.keep = () => toldOf({ doing: "turning" });
  await drive.pass(700, 20);
  assert.deepEqual(drive.strip(), ["Turning", true]);
});
