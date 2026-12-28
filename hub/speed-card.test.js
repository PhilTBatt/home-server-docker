// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { featuresOf, fixture, pageReplies } from "./page-replies.js";
import { pageEvent } from "./page-dom.js";
import { offline, openPage, replied } from "./page-rig.js";
import { doneSays, followEveryMs, lostSays, pressesWanted, tapsWanted } from "./speed-card.js";

const fromTheApi = fixture("speed-check", "fromTheApi");
const id = "0a1b2c3d";

/** @param {Record<string, any>} [more] */
async function checking(more = {}) {
  const hub = { running: /** @type {any} */ (null), runs: /** @type {any[]} */ ([]), presses: 0, phone: /** @type {any} */ (null), stopped: /** @type {any[]} */ ([]), screens: 1 };
  const now = () => (hub.running === null ? null : { id, stage: hub.running, screens: hub.screens, presses: { phone: hub.presses, pad: 0 }, answered: hub.presses, page: 3, of: 17 });
  const page = await openPage({
    features: featuresOf("all"),
    hash: "#health",
    around: { requestAnimationFrame: (/** @type {() => void} */ run) => setTimeout(run, 16), innerWidth: 390, innerHeight: 700, navigator: { vibrate: () => assert.fail("nothing ever buzzes"), getGamepads: () => [null, {}] } },
    replies: {
      ...pageReplies(),
      "GET /api/diagnostics/speed": () => ({ running: now(), runs: hub.runs, titles: fromTheApi.titles }),
      "POST /api/diagnostics/speed": () => { hub.running = "phone"; return now(); },
      "/api/diagnostics/speed/press": () => ({ n: ++hub.presses }),
      "/api/diagnostics/speed/phone": (/** @type {any} */ ask) => { hub.phone = ask.body; const said = { ...now(), stage: hub.screens === 0 ? "sending" : "pages" }; hub.running = hub.screens === 0 ? null : "pages"; return said; },
      "/api/diagnostics/speed/stop": (/** @type {any} */ ask) => { hub.stopped.push(ask.body); hub.running = null; return { stopped: true }; },
      ...more,
    },
  });
  await page.pass(50);
  const area = page.byId("speed-area");
  const touch = (/** @type {string} */ kind, /** @type {number} */ x, /** @type {number} */ y) => area.dispatchEvent(pageEvent(kind, { clientX: x, clientY: y, isPrimary: true, pointerId: 1, timeStamp: performance.now() }));
  const play = async () => {
    for (let i = 0; i < tapsWanted; i++) {
      touch("pointerdown", 6, -3);
      await page.pass(40);
    }
    touch("pointerdown", 50, 300);
    touch("pointerup", 250, 300);
    await page.pass(20);
    touch("pointerdown", 150, 500);
    touch("pointerup", 150, 300);
    await page.pass(60);
  };
  return { page, hub, play, touch, say: () => page.text("speed-say"), line: () => page.text("speed-line") };
}

test("a check goes through his taps, his swipes and his presses, then follows the wall to the end and shows the numbers", async () => {
  const { page, hub, play, say } = await checking();
  assert.deepEqual([page.shown("speed-card"), page.text("speed-when"), page.shown("speed-last")], [true, "It hasn't been run yet.", false]);
  await page.click("speed-start");
  assert.deepEqual([page.byId("speed-sheet").open, say(), page.shown("speed-ring")], [true, `Tap the dot in the middle of each ring: 1 of ${tapsWanted}.`, true]);
  await play();
  assert.deepEqual([page.shown("speed-area"), page.shown("speed-go"), page.byId("speed-next").disabled], [false, true, true]);
  for (let i = 0; i < pressesWanted; i++) await page.click("speed-go");
  assert.equal(page.byId("speed-next").disabled, false);
  await page.click("speed-next");
  await page.pass(30);
  assert.deepEqual([hub.phone.id, hub.phone.presses.map((/** @type {any} */ one) => one.n), Object.keys(hub.phone.phone).sort()], [id, [1, 2, 3, 4, 5], ["fps", "longestMs", "pads", "pingMs", "secure", "swipes", "taps", "tall", "tapMs", "wide"].sort()]);
  const { taps, swipes, pads, tapMs, pingMs } = hub.phone.phone;
  assert.deepEqual([taps.count, taps.right > 0, taps.down < 0, swipes, pads, Number.isInteger(tapMs), Number.isInteger(pingMs)], [tapsWanted, true, true, { count: 2, degrees: 0, turn: 0 }, 1, true, true]);
  assert.match(say(), /^The wall's going through its pages: 3 of 17\./);
  page.byId("speed-sheet").close();
  await page.pass(followEveryMs * 2);
  assert.deepEqual(hub.stopped, [], "shutting it now doesn't stop the wall");
  assert.match(page.text("speed-line"), /3 of 17/);
  Object.assign(hub, { running: null, runs: fromTheApi.runs });
  await page.pass(followEveryMs + 50);
  assert.deepEqual([page.text("speed-line"), page.text("speed-when"), page.byId("speed-start").disabled], ["Done. The numbers are on the card.", "Last run 25 Dec 08:05.", false]);
  assert.match(page.text("speed-last"), /The wall.*52 frames a second/);
  assert.deepEqual([page.shown("speed-pages"), page.shown("speed-before")], [true, false]);
});

test("with no screen it says only this phone was checked, and what to do for the rest", async () => {
  const { page, hub, play, say } = await checking();
  hub.screens = 0;
  await page.click("speed-start");
  await play();
  assert.match(say(), /^Done\. No screen has the wall open, so only this phone was checked\. Open the wall on your TV/);
  assert.deepEqual([page.shown("speed-go"), hub.phone.presses], [false, []]);
});

test("shut part way it's stopped and nothing's kept, and it can be started again", async () => {
  const { page, hub, touch, line } = await checking();
  await page.click("speed-start");
  touch("pointerdown", 0, 0);
  page.byId("speed-sheet").close();
  await page.pass(30);
  assert.deepEqual([hub.stopped, hub.phone, line(), page.byId("speed-start").disabled], [[{ id }], null, "Stopped before it was finished, so nothing was kept.", false]);
  await page.click("speed-start");
  assert.match(page.text("speed-say"), /1 of 8/);
});

test("a swipe that's hardly one is asked for again", async () => {
  const { page, touch, say } = await checking();
  await page.click("speed-start");
  for (let i = 0; i < tapsWanted; i++) touch("pointerdown", 0, 0);
  touch("pointerdown", 100, 300);
  touch("pointerup", 110, 300);
  assert.match(say(), /A little longer this time\.$/);
  touch("pointerdown", 100, 300);
  touch("pointercancel", 200, 300);
  touch("pointerup", 200, 300);
  assert.match(say(), /left to right/, "one the phone took away isn't counted");
  await page.pass(10);
});

test("guest mode, a lockdown and a hub that can't be reached each say so and leave the button ready", async () => {
  for (const [reply, words] of /** @type {[any, string][]} */ ([[replied(409, { error: "A speed check isn't run while the hub is in guest mode" }), "A speed check isn't run while the hub is in guest mode."], [replied(423, { error: "The hub is locked down, so no speed check is run until that's undone" }), "The hub is locked down, so no speed check is run until that's undone."], [offline, "Couldn't reach the hub. Try again in a moment."]])) {
    const { page, say } = await checking({ "POST /api/diagnostics/speed": reply });
    await page.click("speed-start");
    assert.deepEqual([say(), page.byId("speed-start").disabled, page.shown("speed-area")], [words, false, false]);
  }
});

test("a check already going through the wall's pages is picked up when the page opens, and a reply that's wrong is never shown", async () => {
  const { page, hub } = await checking({ "GET /api/diagnostics/speed": () => ({ running: { id, stage: "pages", screens: 1, presses: { phone: 5, pad: 0 }, answered: 5, page: 9, of: 17 }, runs: fromTheApi.runs, titles: {} }) });
  assert.match(page.text("speed-line"), /9 of 17/);
  assert.equal(page.byId("speed-start").disabled, true);
  assert.equal(hub.stopped.length, 0);
  const wrong = await checking({ "GET /api/diagnostics/speed": { running: null, runs: [{ at: "x" }], titles: {} } });
  assert.deepEqual([wrong.line(), wrong.page.shown("speed-last")], ["Couldn't read the hub's reply.", false]);
});

test("a check that ends early, or is lost when the hub restarts, says so and never that it's done", async () => {
  const early = { ...fromTheApi.runs[0], at: "2026-12-26T08:05:00.000Z" };
  for (const [runs, words] of /** @type {[any[], string][]} */ ([
    [fromTheApi.runs, lostSays],
    [[], lostSays],
    [[{ ...early, end: "done" }, ...fromTheApi.runs], doneSays],
    [[{ ...early, end: "no answer" }, ...fromTheApi.runs], "The wall's screen went quiet before it sent its numbers. What was measured is on the card."],
    [[{ ...early, end: "stopped" }, ...fromTheApi.runs], "It was stopped part way. What was measured is on the card."],
  ])) {
    const { page, hub, play, say } = await checking();
    hub.runs = fromTheApi.runs;
    await page.pass(300_050);
    await page.click("speed-start");
    await play();
    for (let i = 0; i < pressesWanted; i++) await page.click("speed-go");
    await page.click("speed-next");
    await page.pass(30);
    Object.assign(hub, { running: null, runs });
    await page.pass(followEveryMs + 50);
    assert.deepEqual([say(), page.byId("speed-start").disabled], [words, false]);
  }
});

test("a check that was already going when the page opened, and never came back, says it was lost", async () => {
  let running = /** @type {any} */ ({ id, stage: "pages", screens: 1, presses: { phone: 5, pad: 0 }, answered: 5, page: 9, of: 17 });
  const going = running;
  let runs = fromTheApi.runs;
  const { page, line } = await checking({ "GET /api/diagnostics/speed": () => ({ running, runs, titles: {} }) });
  assert.match(line(), /9 of 17/);
  running = null;
  await page.pass(followEveryMs + 50);
  assert.deepEqual([line(), page.byId("speed-start").disabled], [lostSays, false]);
  running = going;
  await page.pass(300_050, 10_000);
  running = null;
  runs = [{ ...fromTheApi.runs[0], at: "2026-12-26T08:05:00.000Z" }, ...fromTheApi.runs];
  await page.pass(followEveryMs + 50);
  assert.equal(line(), doneSays, "one that did come back is done, even though it wasn't started on this page");
  running = going;
  await page.pass(300_050, 10_000);
  assert.match(line(), /9 of 17/);
  running = null;
  await page.pass(followEveryMs + 50);
  assert.equal(line(), lostSays, "and the numbers from the one before aren't taken for the next one's");
});

test("shut while it's still starting, the button comes straight back and the hub is told to stop; one that never answers gives up", async () => {
  /** @type {(value: unknown) => void} */
  let answer = () => undefined;
  const { page, hub, line } = await checking({ "POST /api/diagnostics/speed": () => new Promise((done) => (answer = done)) });
  await page.click("speed-start");
  page.byId("speed-sheet").close();
  answer({ id, stage: "phone", screens: 1, presses: { phone: 0, pad: 0 }, answered: 0, page: 0, of: 17 });
  await page.pass(30);
  assert.deepEqual([hub.stopped, line(), page.byId("speed-start").disabled], [[{ id }], "Stopped before it was finished, so nothing was kept.", false]);
  const hung = await checking({ "POST /api/diagnostics/speed": (/** @type {any} */ _ask, /** @type {AbortSignal} */ signal) => new Promise((_done, refuse) => signal.addEventListener("abort", () => refuse(signal.reason))) });
  await hung.page.click("speed-start");
  assert.equal(hung.say(), "Starting...");
  await hung.page.pass(15_050);
  assert.deepEqual([hung.say(), hung.page.byId("speed-start").disabled], ["Couldn't reach the hub. Try again in a moment.", false]);
  const quiet = await checking({ "GET /api/diagnostics/speed": (/** @type {any} */ _ask, /** @type {AbortSignal | undefined} */ signal) => new Promise((_done, refuse) => signal?.addEventListener("abort", () => refuse(signal.reason))) });
  assert.equal(quiet.line(), "");
  await quiet.page.pass(15_050);
  assert.equal(quiet.line(), "Couldn't read the speed checks.");
});
