// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { heardLately, isHandNow, pinsFor } from "./nunchuk-guide.js";
import { pageEvent } from "./page-dom.js";
import { pageReplies } from "./page-replies.js";
import { offline, openPage, replied } from "./page-rig.js";

const path = "/api/drive/hand";
/** @type {any} */
const hand = { pin: "auto", steer: "tilt", set: "menus", driving: false, heardMs: 40, usedMs: 40, does: [{ on: "Tap Z", does: "Pick" }, { on: "Tap C", does: "Back" }], music: true, pointer: false, said: null, sightMs: null };

/** @param {{ replies?: Record<string, unknown>, on?: boolean, pads?: any[] }} [options] */
async function opened({ replies = {}, on = true, pads = [] } = {}) {
  const page = await openPage({ features: { trackpad: true, driveMode: on }, replies: { ...pageReplies(), [path]: hand, ...replies }, around: { performance: { now: () => Date.now() }, navigator: { vibrate: () => true, getGamepads: () => pads } } });
  Object.assign(page.page, { visibilityState: "visible", hasFocus: () => true });
  await page.open("wall/trackpad");
  await page.pass(2100, 100);
  return page;
}
/** @param {any} page @param {string} id @returns {[string, string | null][]} */
const choices = (page, id) => page.byId(id).children.map((/** @type {any} */ one) => [one.textContent, one.getAttribute("aria-pressed")]);

test("the card on the phone says what the Nunchuk's on and what each button does, and is only asked about while it's on the screen", async () => {
  const page = await opened({ replies: { [path]: { ...hand, said: { text: "Now playing", ok: true } } } });
  assert.deepEqual([page.shown("nunchuk-card"), page.text("nunchuk-where"), page.text("nunchuk-does"), page.text("nunchuk-said")], [true, "It works the wall's menus now.", "Tap ZPickTap CBack", "Now playing"]);
  assert.deepEqual([choices(page, "nunchuk-pins"), choices(page, "nunchuk-steers")], [[["Follow the screen", "true"], ["Menus", "false"], ["Music", "false"]], [["Tilt it", "true"], ["Use its stick", "false"]]]);
  await page.open("home");
  page.forget();
  await page.pass(10_000, 500);
  assert.equal(page.asked(path), 0);
  assert.equal((await opened({ on: false })).shown("nunchuk-card"), false, "drive mode's switched off, so it can't work anything");
});

test("one that's never been heard, one that's gone quiet, guests and a hub that can't be reached each say so", async () => {
  const says = async (/** @type {any} */ reply) => (await opened({ replies: { [path]: reply } })).text("nunchuk-where");
  assert.match(await says({ ...hand, heardMs: null }), /hasn't heard it since it started/);
  assert.match(await says({ ...hand, heardMs: 60_000 }), /can't hear it just now/);
  assert.equal(await says(() => replied(423, { error: "The hub is locked down" })), "The hub is locked down");
  const page = await opened({ replies: { [path]: offline } });
  assert.deepEqual([page.text("nunchuk-where"), page.shown("nunchuk-body")], ["The hub isn't answering.", false]);
});

test("a set is pinned and the steering swapped with a tap, each keeping the other, and one that wasn't saved goes back", async () => {
  let now = hand;
  const page = await opened({ replies: { [path]: () => now, [`PUT ${path}`]: (/** @type {any} */ one) => (now = { ...now, ...one.body }) } });
  await page.click(page.byId("nunchuk-steers").children[1]);
  await page.click(page.byId("nunchuk-pins").children[2]);
  assert.deepEqual(page.asks.filter((one) => one.method === "PUT").map((one) => one.body), [{ pin: "auto", steer: "stick" }, { pin: "music", steer: "stick" }]);
  assert.deepEqual([choices(page, "nunchuk-pins")[2], choices(page, "nunchuk-steers")[1]], [["Music", "true"], ["Use its stick", "true"]]);
  page.replies[`PUT ${path}`] = () => replied(409, { error: "Not while guests are here" });
  await page.click(page.byId("nunchuk-pins").children[0]);
  assert.deepEqual([page.text("nunchuk-where"), choices(page, "nunchuk-pins")[2]], ["Not while guests are here", ["Music", "true"]]);
});

test("plugged into the phone it's passed on from the hub app, and a hub that won't have it is left alone for a minute", async () => {
  const pad = { id: "Home Hub Nunchuk", index: 0, connected: true, mapping: "", axes: [0, 0, 0, 41 / 127], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
  /** @type {any[]} */
  const pads = [null];
  let sight = /** @type {number | null} */ (null);
  const page = await opened({ pads, replies: { [`POST ${path}`]: (/** @type {any} */ one) => new Response(JSON.stringify({ v: 1, set: "robot", kind: one.body.kind }), { headers: { "content-type": "application/json", ...(sight === null ? {} : { "x-sight-ms": String(sight) }) } }) } });
  assert.equal(page.asked(path, "POST"), 0);
  pads[0] = pad;
  page.view.dispatchEvent(pageEvent("gamepadconnected"));
  for (let i = 0; i < 40; i += 1) {
    pad.axes[3] = (i % 2 === 0 ? 1 : -1) * (i > 10 && i < 20 ? 56 : 41) / 127;
    await page.pass(40, 40);
  }
  assert.match(page.text("nunchuk-where"), /^Plugged into this device/);
  const sent = page.asks.filter((one) => one.method === "POST" && one.path === path).map((one) => /** @type {any} */ (one.body));
  assert.ok(sent.length >= 2 && sent.every((one) => one.kind === "nunchuk" && one.go === false) && sent.some((one) => one.y === 1) && sent.at(-1).y === 0, `${sent.length} ${JSON.stringify(sent.at(-1))}`);
  const driving = async () => {
    pad.buttons[5] = { pressed: true, value: 1 };
    pad.axes[1] = -1;
    page.forget();
    for (let i = 0; i < 20; i += 1) {
      pad.axes[3] = -(pad.axes[3] ?? 0);
      await page.pass(40, 40);
    }
    pad.buttons[5] = { pressed: false, value: 0 };
    return /** @type {any} */ (page.asks.findLast((one) => one.method === "POST" && one.path === path)?.body).drive;
  };
  assert.equal(await driving(), 0.4, "no screen has the picture, so it drives slowly");
  sight = 60;
  assert.equal(await driving(), 1);
  page.replies[`POST ${path}`] = () => replied(403, { error: "no" });
  const beating = async (/** @type {number} */ ms) => {
    for (let i = 0; i < ms / 40; i += 1) {
      pad.axes[3] = -(pad.axes[3] ?? 0);
      await page.pass(40, 40);
    }
  };
  await beating(1000);
  page.forget();
  await beating(5000);
  assert.equal(page.asked(path, "POST"), 0);
  pads[0] = null;
  page.view.dispatchEvent(pageEvent("gamepaddisconnected"));
  await page.pass(100, 20);
  assert.match(page.text("nunchuk-where"), /^It works the wall's menus/);
});

test("extra buttons are folded away, light up as they're pressed, and each has its own job, kept if the hub won't save another", async () => {
  /** @type {any} */
  let now = { ...hand, extras: [9, 10, 13, 14].map((gpio) => ({ gpio, does: "none", pressedMs: null })) };
  const page = await opened({ replies: { [path]: () => now, [`PUT ${path}`]: (/** @type {any} */ one) => (now = { ...now, extras: now.extras.map((/** @type {any} */ extra, /** @type {number} */ at) => ({ ...extra, does: one.body.extras[at] })) }) } });
  const rows = () => page.byId("nunchuk-extras").children;
  const lights = () => rows().map((/** @type {any} */ row) => row.children[0].dataset.lit);
  assert.deepEqual([page.shown("nunchuk-extra"), Boolean(page.byId("nunchuk-extra").open), rows().length], [true, false, 4]);
  assert.deepEqual(rows().map((/** @type {any} */ row) => row.children[1].textContent), ["Button 1GP9, pin 12", "Button 2GP10, pin 14", "Button 3GP13, pin 17", "Button 4GP14, pin 19"]);
  page.byId("nunchuk-extra").open = true;
  now.extras[1].pressedMs = 120;
  await page.pass(900, 100);
  assert.deepEqual(lights(), ["false", "true", "false", "false"]);
  now.extras[1].pressedMs = 3000;
  await page.pass(900, 100);
  assert.deepEqual(lights(), ["false", "false", "false", "false"]);
  const pick = async (/** @type {number} */ row, /** @type {string} */ does) => {
    const chooser = rows()[row].children[2];
    chooser.value = does;
    chooser.dispatchEvent(pageEvent("change"));
    await page.pass(200, 50);
    return chooser.value;
  };
  assert.deepEqual([await pick(0, "stop"), await pick(3, "next-set")], ["stop", "next-set"]);
  assert.deepEqual(page.asks.filter((one) => one.method === "PUT").map((one) => one.body), [{ extras: ["stop", "none", "none", "none"] }, { extras: ["stop", "none", "none", "next-set"] }]);
  page.replies[`PUT ${path}`] = () => replied(409, { error: "Not while guests are here" });
  assert.equal(await pick(0, "home"), "stop");
  assert.equal((await opened()).shown("nunchuk-extra"), false, "a hub from before them");
  for (const extras of [{}, [{ gpio: 9, does: "yes", pressedMs: null }], [{ gpio: 9, does: "stop" }]]) assert.equal(isHandNow({ ...hand, extras }), false);
});

test("only a whole answer is read, and only what the hub has is offered", () => {
  assert.equal(isHandNow(hand), true);
  for (const odd of [null, {}, { ...hand, set: "toString" }, { ...hand, steer: "both" }, { ...hand, heardMs: "1" }, { ...hand, does: [{ on: "Z" }] }, { ...hand, said: "x" }, { ...hand, pin: "robot" }]) assert.equal(isHandNow(odd), false, JSON.stringify(odd));
  assert.deepEqual([pinsFor({ music: false, pointer: true }), pinsFor({ music: true, pointer: true })], [["auto", "menus", "pointer"], ["auto", "menus", "music", "pointer"]]);
  assert.deepEqual([pinsFor({ music: false, lights: true, pointer: false }), pinsFor({ music: true, lights: false, pointer: false })], [["auto", "menus", "lights"], ["auto", "menus", "music"]], "the lights are there once there are some");
  assert.deepEqual([heardLately(null), heardLately({ ...hand, heardMs: null }), heardLately(hand), heardLately({ ...hand, heardMs: 5000 })], [false, false, true, false]);
});
