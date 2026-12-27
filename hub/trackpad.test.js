// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test, { mock } from "node:test";
import { pageEvent } from "./page-dom.js";
import { pageReplies } from "./page-replies.js";
import { offline, openPage, replied } from "./page-rig.js";
import { hubDownSays } from "./settings-view.js";
import { answerTo, axisRatio, createFingers, createPresses, doneWords, firstStepPx, flickMs, fullSays, holdMs, isDoes, lateWords, lostSays, noScreenSays, oldMs, pressPath, sendMostMs, slowMs, slowSays, stepGapMs, stepPx, tapMostMs, tapMostPx, twoFingerPx, twoSays, unsureSays, waitingMost, wayOf } from "./trackpad.js";

const index = readFileSync(new URL("./index.html", import.meta.url), "utf8");
const css = readFileSync(new URL("./style.css", import.meta.url), "utf8");
const script = readFileSync(new URL("./trackpad.js", import.meta.url), "utf8");
const card = index.slice(index.indexOf('<section id="trackpad-card"'), index.indexOf("</section>", index.indexOf('<section id="trackpad-card"')));

/**
 * @param {number} dx
 * @param {number} dy
 * @param {number} ms
 * @param {{ every?: number, ready?: boolean }} [how]
 * @returns {(string | null)[]}
 */
function dragged(dx, dy, ms, { every = 16, ready = true } = {}) {
  const fingers = createFingers();
  fingers.down(1, 200, 200, 1000, true);
  const found = [];
  for (let at = every; at < ms; at += every) found.push(fingers.move(1, 200 + (dx * at) / ms, 200 + (dy * at) / ms, 1000 + at, ready));
  found.push(fingers.up(1, 200 + dx, 200 + dy, 1000 + ms, ready));
  return found.filter((one) => one !== null);
}

test("a way is up, down, left or right once it's far enough and clearly along one axis", () => {
  assert.deepEqual([wayOf(-firstStepPx, 5, firstStepPx), wayOf(firstStepPx, -5, firstStepPx), wayOf(5, -firstStepPx, firstStepPx), wayOf(-5, firstStepPx, firstStepPx)], ["left", "right", "up", "down"]);
  assert.deepEqual([wayOf(-(firstStepPx - 1), 0, firstStepPx), wayOf(0, firstStepPx - 1, firstStepPx)], [null, null]);
  assert.deepEqual([wayOf(60, 60, firstStepPx), wayOf(90, 60, firstStepPx), wayOf(91, 60, firstStepPx), wayOf(60, 91, firstStepPx)], [null, null, "right", "down"], `a diagonal is nothing: one way has to be more than ${axisRatio} times the other`);
});

test("a quick swipe is one move that way however long it is, and it's sent as the finger moves, not when it lifts", () => {
  for (const [dx, dy, way] of /** @type {[number, number, string][]} */ ([[-90, 0, "left"], [300, 0, "right"], [0, -300, "up"], [10, 90, "down"]])) assert.deepEqual([dragged(dx, dy, 120), dragged(dx, dy, flickMs)], [[way], [way]]);
  const fingers = createFingers();
  fingers.down(1, 200, 200, 0, true);
  assert.deepEqual([fingers.move(1, 200, 200 + firstStepPx - 1, 40), fingers.move(1, 200, 200 + firstStepPx, 50), fingers.up(1, 200, 200 + firstStepPx, 60)], [null, "down", null]);
  const bare = createFingers();
  bare.down(1, 200, 200, 0, true);
  assert.equal(bare.up(1, 200, 90, 80), "up", "a swipe so quick that nothing came between the touch and the lift");
});

test("a drag that keeps going moves again each centimetre, never in a burst, and keeps to its own line, so a long list is one gesture", () => {
  const long = dragged(0, 400, 2000);
  assert.deepEqual(long, Array.from({ length: 1 + Math.floor((400 - firstStepPx) / stepPx) }, () => "down"));
  assert.ok(dragged(0, 400, 600).length <= 1 + (600 - flickMs) / stepGapMs + 1, "a fast one is held to the gap");
  const fingers = createFingers();
  fingers.down(1, 200, 200, 0, true);
  assert.equal(fingers.move(1, 200, 240, 400), "down");
  assert.equal(fingers.move(1, 200, 600, 400 + stepGapMs - 1), null, "too soon after the last");
  assert.equal(fingers.move(1, 200, 600, 400 + stepGapMs), "down", "a jump of the finger is one move, not five");
  assert.equal(fingers.move(1, 200, 601, 1000), null);
  assert.equal(fingers.move(1, 400, 610, 1200), null, "a thumb that curves off sideways stays on the list");
  assert.equal(fingers.move(1, 400, 600 - stepPx, 1400), "up", "and dragging back goes back");
  assert.equal(fingers.up(1, 400, 600 - stepPx, 1450), null, "the lift chooses nothing");
  assert.deepEqual(dragged(0, 400, 2000, { ready: false }), ["down"], "while a move is still waiting to go, the drag waits too, so nothing runs on after the finger lifts");
});

test("a tap chooses, and anything between a tap and a swipe says so and sends nothing", () => {
  const touched = (/** @type {number} */ dx, /** @type {number} */ ms) => {
    const fingers = createFingers();
    fingers.down(1, 50, 50, 0, true);
    return fingers.up(1, 50 + dx, 50, ms);
  };
  assert.deepEqual([touched(0, 60), touched(tapMostPx, tapMostMs)], ["choose", "choose"]);
  assert.deepEqual([touched(tapMostPx + 1, 60), touched(0, tapMostMs + 1), touched(firstStepPx - 1, 60)], ["unsure", "unsure", "unsure"]);
});

test("two fingers left or right are the next page and the one before, once each touch, and never also a move", () => {
  const pair = (/** @type {number} */ dx, /** @type {number} */ dy) => {
    const fingers = createFingers();
    const found = [];
    fingers.down(1, 100, 200, 0, true);
    fingers.down(2, 200, 200, 20, false);
    for (let at = 1; at <= 10; at++) found.push(fingers.move(1, 100 + (dx * at) / 10, 200 + (dy * at) / 10, 20 + at * 16), fingers.move(2, 200 + (dx * at) / 10, 200 + (dy * at) / 10, 21 + at * 16));
    found.push(fingers.up(1, 100 + dx, 200 + dy, 200), fingers.up(2, 200 + dx, 200 + dy, 210));
    return found.filter((one) => one !== null);
  };
  assert.deepEqual([pair(-160, 0), pair(160, 10), pair(-twoFingerPx, 0)], [["next"], ["previous"], ["next"]]);
  assert.deepEqual([pair(0, 160), pair(-20, 0)], [["two"], ["two"]], "up, down or hardly at all is said to be nothing");
  const fingers = createFingers();
  fingers.down(1, 100, 200, 0, true);
  fingers.down(2, 200, 200, 20, false);
  assert.equal(fingers.down(3, 250, 200, 30, false), false, "a third finger is left alone");
  fingers.up(2, 200, 200, 40);
  assert.deepEqual([fingers.down(4, 250, 200, 50, false), fingers.move(1, 100, 400, 90), fingers.up(1, 100, 400, 100)], [false, null, "two"], "the finger left behind starts nothing by itself");
  assert.equal(fingers.down(5, 100, 200, 200, true), true, "and with both off the pad it's free again");
});

test("a touch the browser took away, or whose lift never came, never leaves the pad stuck", () => {
  const fingers = createFingers();
  fingers.down(1, 100, 100, 0, true);
  fingers.forget();
  assert.deepEqual([fingers.move(1, 100, 300, 50), fingers.up(1, 100, 300, 60)], [null, null]);
  fingers.down(2, 100, 100, 100, true);
  fingers.down(3, 200, 100, 110, false);
  assert.equal(fingers.down(9, 100, 100, 5000, true), true, "the first finger of a new touch clears what was left");
  assert.equal(fingers.up(9, 100, 180, 5080), "down");
});

test("the card says what happened in plain words, and outside text is cut short", () => {
  assert.deepEqual(Object.keys(doneWords).sort(), ["all", "back", "choose", "down", "home", "left", "menu", "more", "next", "previous", "right", "up"], "what the hub's press route takes");
  assert.deepEqual([isDoes("up"), isDoes("toString"), isDoes(undefined)], [true, false, false]);
  assert.deepEqual(answerTo("down", 200, { ok: true }), { words: "Down.", went: true, stop: false });
  assert.deepEqual(answerTo("all", 200, { ok: true }).words, "What you can do: look at the wall.");
  assert.deepEqual(answerTo("up", 200, null), { words: "Couldn't read the hub's reply.", went: false, stop: false });
  const no = (/** @type {number} */ status, /** @type {unknown} */ reply = null) => answerTo("up", status, reply);
  assert.equal(no(409, { error: "No screen has the wall open: open it on the TV" }).words, "No screen has the wall open: open it on the TV.");
  assert.equal(no(409, "<html>").words, noScreenSays);
  assert.equal(no(409, { error: "y".repeat(500) }).words.length, 121);
  const old = readFileSync(new URL("../api/src/modules/wall/moves.ts", import.meta.url), "utf8");
  const beside = /export const nothingBeside = \{ error: "([^"]+)" \};/.exec(old)?.[1] ?? "";
  const tails = [...old.matchAll(/\$\{nothingBeside\.error\}([^`]+)`/g)].map((one) => one[1]);
  assert.equal(tails.length, 2);
  for (const tail of [": swipe up for its folder", ": swipe down to close it"]) assert.equal(no(409, { error: `${beside}${tail}` }).words, `${beside}.`, "what the old swipes did is never the advice, from a hub that still says it");
  for (const tail of tails) assert.equal(no(409, { error: `${beside}${tail}` }).words, `${beside}${tail}.`);
  assert.equal(no(401).words, "You're logged out. Log in on the hub page again.");
  assert.equal(no(403).words, "That's private while the hub is in guest mode.");
  assert.equal(no(404).words, "The hub needs its update first: it doesn't know the trackpad's new moves yet.");
  assert.equal(no(423).words, "The hub's locked down, so nothing moves the wall.");
  assert.deepEqual([no(502).words, no(503).words, no(504).words, no(500).words], [hubDownSays, hubDownSays, hubDownSays, "The hub replied 500."]);
  assert.deepEqual([401, 403, 404, 423].map((status) => no(status).stop), [true, true, true, true], "a refusal of one is a refusal of what's behind it");
  assert.deepEqual([409, 500, 502].map((status) => no(status).stop), [false, false, false], "one with nowhere to go says nothing about the next");
  assert.deepEqual([lateWords(0), lateWords(1), lateWords(3)], ["", " The hub was slow, so 1 move was too old to send.", " The hub was slow, so 3 moves were too old to send."]);
});

/**
 * @returns {{ sent: string[], says: string[], answer: (answer?: Partial<import("./trackpad.js").Answer>) => Promise<void>, ask: (...does: import("./trackpad.js").Does[]) => void, ready: () => boolean, pass: (ms: number) => void }}
 */
function rig() {
  mock.timers.reset();
  mock.timers.enable({ apis: ["setTimeout", "Date"], now: 10_000 });
  /** @type {string[]} */
  const sent = [];
  /** @type {string[]} */
  const says = [];
  /** @type {((answer: import("./trackpad.js").Answer) => void)[]} */
  const answers = [];
  const presses = createPresses({ post: (does) => (sent.push(does), new Promise((done) => answers.push(done))), say: (words) => void says.push(words) });
  return {
    sent,
    says,
    answer: async (answer = {}) => {
      answers.shift()?.({ words: "ok", went: true, stop: false, ...answer });
      for (let turn = 0; turn < 4; turn++) await Promise.resolve();
    },
    ask: (...does) => void does.forEach((one) => void presses.ask(one)),
    ready: presses.ready,
    pass: (ms) => mock.timers.tick(ms),
  };
}

test("a second swipe while the first is on its way isn't dropped: they go in order, one after another", async () => {
  const one = rig();
  one.ask("down", "down", "right", "choose");
  assert.deepEqual([one.sent, one.ready()], [["down"], false]);
  await one.answer();
  assert.deepEqual(one.sent, ["down", "down"]);
  for (let at = 0; at < 3; at++) await one.answer();
  assert.deepEqual([one.sent, one.ready()], [["down", "down", "right", "choose"], true]);
  assert.deepEqual(one.says, ["ok", "ok", "ok", "ok"]);
  one.ask("up");
  assert.equal(one.sent.at(-1), "up", "and it's free again after");
  mock.timers.reset();
});

test("only a few wait, one older than a second and a half is left out and the line says so, and a slow hub is said to be slow", async () => {
  const one = rig();
  one.ask("down");
  one.ask(...Array.from({ length: waitingMost }, () => /** @type {const} */ ("up")));
  assert.deepEqual(one.says, []);
  one.ask("left");
  assert.deepEqual(one.says, [fullSays]);
  one.pass(slowMs);
  assert.equal(one.says.at(-1), slowSays);
  one.pass(oldMs - slowMs);
  await one.answer();
  assert.equal(one.sent.length, 2, "exactly a second and a half is still sent");
  one.pass(1);
  await one.answer({ words: "Up." });
  assert.deepEqual([one.sent.length, one.says.at(-1)], [2, "Up. The hub was slow, so 3 moves were too old to send."]);
  one.ask("up");
  await one.answer({ words: "Up." });
  assert.equal(one.says.at(-1), "Up.", "the next one starts afresh");
  mock.timers.reset();
});

test("nothing's chosen behind a move that didn't get through, since the highlight isn't where he thought", async () => {
  const late = rig();
  late.ask("down");
  late.ask("down");
  late.pass(oldMs);
  late.ask("choose", "all", "back");
  late.pass(1);
  await late.answer();
  assert.deepEqual([late.sent, late.says.at(-1)], [["down", "back"], `${lostSays}${lateWords(1)}`]);
  await late.answer({ words: "Back." });
  assert.equal(late.says.at(-1), `Back.${lateWords(1)}`);
  const lost = rig();
  lost.ask("down", "choose");
  await lost.answer({ words: "Couldn't reach the hub.", went: false });
  assert.deepEqual([lost.sent, lost.says.at(-1)], [["down"], `Couldn't reach the hub. ${lostSays}`], "the reason stays on the line");
  lost.ask("choose");
  assert.deepEqual(lost.sent, ["down", "choose"], "a tap after that is his own look at it");
  const refused = rig();
  refused.ask("down", "down", "back");
  await refused.answer({ words: "You're logged out.", went: false, stop: true });
  assert.deepEqual([refused.sent, refused.says], [["down"], ["You're logged out."]], "what's behind one that's refused for all of them isn't sent either");
  mock.timers.reset();
});

/**
 * @param {Record<string, unknown>} [replies]
 */
async function opened(replies = {}) {
  const page = await openPage({ features: { trackpad: true }, replies: { ...pageReplies(), [pressPath]: { ok: true }, ...replies } });
  await page.open("wall/trackpad");
  const on = (/** @type {string} */ id) => (/** @type {string} */ kind, /** @type {object} */ more = {}) => page.byId(id).dispatchEvent(pageEvent(kind, { isPrimary: true, button: 0, pointerId: 7, clientX: 100, clientY: 100, timeStamp: 0, ...more }));
  return { page, pad: on("trackpad-pad"), back: on("trackpad-back"), sent: () => page.asks.filter((one) => one.path === pressPath).map((one) => /** @type {{ do: string }} */ (one.body).do) };
}

test("on the page a swipe, a tap and every button post one press each, as { do } and nothing else, and the old route for moving pages is never asked", async () => {
  const { page, pad, sent } = await opened();
  assert.equal(page.shown("trackpad-card"), true);
  pad("pointerdown", { timeStamp: 1000 });
  pad("pointermove", { clientY: 100 + firstStepPx, timeStamp: 1040 });
  pad("pointerup", { clientY: 180, timeStamp: 1080 });
  pad("pointerdown", { timeStamp: 1150 });
  pad("pointerup", { clientY: 180, timeStamp: 1200 });
  pad("pointerdown", { timeStamp: 1300 });
  pad("pointerup", { timeStamp: 1340 });
  await page.settle();
  assert.deepEqual(sent(), ["down", "down", "choose"], "two quick swipes and a tap straight after are all sent, in order");
  assert.deepEqual(page.asks.find((one) => one.path === pressPath), { method: "POST", path: pressPath, body: { do: "down" } });
  assert.equal(page.text("trackpad-status"), "Chosen.");
  page.forget();
  const buttons = page.byId("trackpad-card").querySelectorAll("button[data-do]");
  for (const button of buttons) await page.click(button);
  assert.deepEqual(sent(), buttons.map((/** @type {any} */ one) => one.dataset.do));
  assert.deepEqual([...new Set(sent())].sort(), Object.keys(doneWords).sort(), "every move a swipe makes has a button too");
  pad("pointerdown", { button: 2, timeStamp: 9000 });
  pad("pointerup", { button: 2, timeStamp: 9040 });
  pad("pointerdown", { timeStamp: 9100 });
  pad("pointercancel", { timeStamp: 9110 });
  pad("pointerup", { clientY: 180, timeStamp: 9120 });
  pad("pointerdown", { timeStamp: 9200 });
  pad("pointerup", { clientX: 120, timeStamp: 9240 });
  assert.equal(page.text("trackpad-status"), unsureSays);
  pad("pointerdown", { timeStamp: 9300 });
  pad("pointerdown", { pointerId: 8, isPrimary: false, clientX: 200, timeStamp: 9310 });
  pad("pointerup", { timeStamp: 9340 });
  pad("pointerup", { pointerId: 8, clientX: 200, timeStamp: 9350 });
  assert.equal(page.text("trackpad-status"), twoSays);
  await page.settle();
  assert.equal(sent().length, buttons.length, "none of those is a press");
  assert.equal(page.asks.some((one) => one.path.startsWith("/api/wall/page")), false);
});

test("Back goes back once on the lift, held it goes Home once instead, and sliding off it does neither", async () => {
  const { page, back, sent } = await opened();
  back("pointerdown");
  await page.pass(holdMs - 1, holdMs);
  back("pointerup");
  back("click");
  await page.settle();
  assert.deepEqual(sent(), ["back"], "a press just short of a hold still counts, though the browser may send no click for it");
  await page.pass(500);
  back("pointerdown");
  await page.pass(holdMs);
  assert.deepEqual(sent(), ["back", "home"], "Home goes while it's still held");
  back("pointerup");
  back("click");
  await page.pass(500);
  assert.deepEqual(sent(), ["back", "home"]);
  back("pointerdown");
  back("pointerleave");
  await page.pass(holdMs);
  back("pointerup");
  await page.settle();
  assert.deepEqual(sent(), ["back", "home"]);
  await page.pass(500);
  back("click");
  await page.settle();
  assert.deepEqual(sent(), ["back", "home", "back"], "a keyboard or a screen reader, which only clicks, goes back");
});

test("on the page each refusal is said in its own words, and the pad works again after", async () => {
  const { page, pad, sent } = await opened();
  const swiped = async (/** @type {unknown} */ reply) => {
    page.replies[pressPath] = reply;
    pad("pointerdown", { timeStamp: 1000 });
    pad("pointerup", { clientX: 20, timeStamp: 1080 });
    await page.settle();
    return page.text("trackpad-status");
  };
  assert.equal(await swiped(() => replied(409, { error: "No screen has the wall open" })), noScreenSays);
  assert.equal(await swiped(() => replied(401, { error: "no" })), "You're logged out. Log in on the hub page again.");
  assert.equal(await swiped(() => replied(403, { error: "no" })), "That's private while the hub is in guest mode.");
  assert.equal(await swiped(() => replied(423, { error: "no" })), "The hub's locked down, so nothing moves the wall.");
  assert.equal(await swiped(undefined), "The hub needs its update first: it doesn't know the trackpad's new moves yet.", "an older hub");
  assert.equal(await swiped(offline), "Couldn't reach the hub. Is the phone on the Wi-Fi, or on Tailscale?");
  assert.equal(await swiped(() => Promise.reject(Object.assign(new Error("too slow"), { name: "TimeoutError" }))), "The hub didn't answer in time. Look at the wall to see whether it moved.");
  assert.equal(await swiped(() => new Response("<html>", { status: 502 })), hubDownSays);
  assert.equal(await swiped({ ok: true }), "Left.");
  assert.deepEqual(sent(), Array.from({ length: 9 }, () => "left"));
});

test("with its switch off there's no card, and the hub is asked for nothing", async () => {
  const page = await openPage({ features: { wand: true }, replies: pageReplies() });
  await page.open("wall");
  assert.equal(page.byId("trackpad-card").hidden, true);
  page.byId("trackpad-pad").dispatchEvent(pageEvent("pointerdown", { isPrimary: true, button: 0, pointerId: 1, clientX: 0, clientY: 0, timeStamp: 0 }));
  page.byId("trackpad-pad").dispatchEvent(pageEvent("pointerup", { isPrimary: true, button: 0, pointerId: 1, clientX: 0, clientY: 90, timeStamp: 50 }));
  assert.equal(page.asked(pressPath, "POST"), 0);
  assert.match(readFileSync(new URL("./app.js", import.meta.url), "utf8"), /showTrackpad\(features\.trackpad === true\);/);
});

test("the pad takes the touch away from the page, its buttons are big enough, every word is in the page or a constant, and it never buzzes", () => {
  const rule = (/** @type {string} */ name) => css.slice(css.indexOf(`\n${name} {`), css.indexOf("}", css.indexOf(`\n${name} {`)));
  assert.match(card, /<section id="trackpad-card" class="card" aria-labelledby="trackpad-heading" hidden>/);
  const pad = rule(".trackpad-pad");
  assert.match(pad, /touch-action: none;/, "or the page would scroll and pull to refresh under the finger");
  assert.match(pad, /margin: 0 8px;/, "kept off the screen's edge, where a sideways swipe is the browser's own back");
  assert.ok(Number(/height: (\d+)px;/.exec(pad)?.[1]) >= firstStepPx + 3 * stepPx, "room for four moves without leaving it");
  assert.match(rule(".trackpad-pad > p"), /pointer-events: none;/, "its words are never what's touched");
  const buttons = rule(".trackpad-row > button,\n.trackpad-keys > button");
  assert.ok(Number(/min-height: (\d+)px;/.exec(buttons)?.[1]) >= 44);
  assert.match(buttons, /touch-action: manipulation;/);
  const between = Number(/gap: (\d+)px;/.exec(rule(".trackpad-row"))?.[1]);
  const [least, all] = [0.8, 1.35 + 0.8 + 1 + 1.1];
  assert.match(rule(".trackpad-row"), /grid-template-columns: 1\.35fr 0\.8fr 1fr 1\.1fr;/);
  assert.ok(((346 - 2 * 16 - 2 * 15 - 2 * 8 - 3 * between) * least) / all >= 44, "Menu, the narrowest, is wide enough until the row becomes two");
  assert.match(css, /@media \(max-width: 345px\) \{\n  \.trackpad-row \{\n    grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/);
  assert.match(card, /<div id="trackpad-pad" class="trackpad-pad" role="group" aria-label="[^"]+">/);
  assert.match(card, /<p id="trackpad-status" class="small trackpad-status" aria-live="polite"><\/p>/);
  assert.match(card, /<button id="trackpad-back" type="button">Back<span class="trackpad-hold">Hold for Home<\/span><\/button>/);
  assert.match(script, /pad\.setPointerCapture\(event\.pointerId\);/, "the pad keeps the finger even if it leaves the box");
  assert.match(script, /button\.releasePointerCapture\(event\.pointerId\);/, "and Back lets it go, so sliding off it is a change of mind");
  assert.match(script, /AbortSignal\.timeout\(sendMostMs\)/, "a stalled press gives up");
  assert.ok(sendMostMs > oldMs);
  assert.doesNotMatch(script, /vibrate|buzz|innerHTML|insertAdjacentHTML|outerHTML|document\.write|touchstart|wall\/page/);
  assert.deepEqual(script.split("\n").filter((line) => /^\s*\/\/(?! @ts-check)/.test(line)), [], "no comments but the type check line");
});
