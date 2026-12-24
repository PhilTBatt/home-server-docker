// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { createLookShow } from "./wall-look-show.js";
import * as settings from "./wall-look-fixtures/settings.js";
import { lampshade } from "./wall-look-fixtures/printer.js";
import { cameraShot, holdShape, lapseShot, printerKept, printerSeams } from "./wall-look-printer.js";

/** @returns {any} */
function screen() {
  const context = new Proxy(/** @type {Record<string, unknown>} */ ({}), {
    get: (kept, name) => (name === "createRadialGradient" ? () => ({ addColorStop() {} }) : name === "measureText" ? () => ({ width: 10 }) : name === "createImageData" ? () => ({ data: { buffer: new ArrayBuffer(8) } }) : (kept[String(name)] ?? (() => undefined))),
    set: (kept, name, value) => {
      kept[String(name)] = value;
      return true;
    },
  });
  const canvas = { getContext: () => context, width: 1920, height: 1080 };
  /** @type {{ address: string, answer: (page: any) => void }[]} */
  const asked = [];
  /** @type {any[]} */
  const drawn = [];
  let at = 1_000_000;
  const parts = {
    box: { hidden: true },
    canvas,
    holder: {},
    views: async () => ({ drawFrame: (/** @type {any} */ _holder, /** @type {any} */ view) => drawn.push(view), clearFrame() {} }),
    pages: {},
    ask: (/** @type {string} */ address) => (address.endsWith("/home") ? Promise.resolve({ status: 500, body: null }) : new Promise((resolve) => asked.push({ address, answer: (page) => resolve({ status: 200, body: page }) }))),
    storage: { getItem: () => null, setItem() {}, removeItem() {} },
    now: () => at,
    frame: () => 1,
    cancel() {},
    makeCanvas: () => canvas,
    visible: () => true,
    picked() {},
    again() {},
  };
  const show = createLookShow(/** @type {any} */ (parts));
  const update = (/** @type {boolean} */ guest, /** @type {any} */ open = { id: "settings", tab: null, key: "k" }) => show.update(/** @type {any} */ ({ moment: open === null ? "home" : "page", open, homeTab: null, said: null, clock: "18:24", still: true, reduced: false, dim: false, awake: true, guest, local: null, turn: null, spin: 0 }));
  const settle = async () => {
    for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve));
    at += 1_000;
  };
  return { show, update, settle, asked, drawn };
}

test("the Wi-Fi code goes from the screen the moment guest mode ends or the page closes, and an answer asked for before that isn't shown", async () => {
  const { show, update, settle, asked, drawn } = screen();
  update(true);
  await settle();
  asked[0].answer(settings.guest);
  await settle();
  update(true);
  assert.equal(drawn.at(-1).body.draw.kind, "code");
  update(false);
  assert.equal(drawn.at(-1).body.draw, null);
  assert.equal(show.feed.page("settings").page, null);
  assert.equal(asked.length, 2, "and it asks again at once");
  update(true);
  asked[1].answer(settings.full);
  await settle();
  update(true);
  assert.equal(drawn.at(-1).body.draw, null, "what was asked for out of guest mode never shows in it");
  asked[2].answer(settings.guest);
  await settle();
  update(true, null);
  assert.equal(show.feed.page("settings").page, null);
  assert.ok(!JSON.stringify(drawn.at(-1)).includes("MadeUpWiFi"));
});

function printerHeld() {
  printerSeams({ shot: () => ({ naturalWidth: 1280, naturalHeight: 720, src: "", onload: null, onerror: null }), now: () => 1_000_000 });
  holdShape("p0123abcd01", lampshade);
  cameraShot({ kind: "live", clock: null }, false, () => undefined);
  cameraShot({ kind: "last", id: "0123456789ab", clock: "18:20" }, false, () => undefined);
  lapseShot({ id: "0123456789ab", frames: [1, 2, 3], fps: 8 }, false, () => undefined);
  return printerKept();
}

test("the printer's kept shapes, camera shots and timelapse shots go when guests come, when they leave and when lockdown starts", () => {
  const { show, update } = screen();
  update(false, null);
  const held = printerHeld();
  assert.ok(held.shots === 2 && held.frames === 3 && held.shapes >= 1, JSON.stringify(held));
  update(false, null);
  assert.deepEqual(printerKept(), held, "nothing goes while nothing changes");
  update(true, null);
  assert.deepEqual(printerKept(), { shots: 0, frames: 0, shapes: 0 }, "guests came");
  printerHeld();
  update(false, null);
  assert.deepEqual(printerKept(), { shots: 0, frames: 0, shapes: 0 }, "guests left");
  printerHeld();
  show.update(/** @type {any} */ ({ moment: "locked", open: null, homeTab: null, said: null, clock: "18:24", still: true, reduced: false, dim: false, awake: true, guest: false, local: null, turn: null, spin: 0 }));
  assert.deepEqual(printerKept(), { shots: 0, frames: 0, shapes: 0 }, "locked");
  printerHeld();
  show.update(null);
  assert.equal(printerKept().shots, 2, "the old look taking over forgets nothing, as with the pages");
  printerSeams({});
});
