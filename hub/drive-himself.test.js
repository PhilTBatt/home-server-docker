// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { afterEach, test } from "node:test";
import { afterMs, himselfPath, liftMs, lostMs, wrongEveryMs } from "./drive-himself-panel.js";
import { cardOf, clockWords, cut, drivingTitle, endedMs, endOf, endWhys, lettersMost, lostSays, lostTitle, penceWords, readTold, stopMissed, wallHow, wordsWhile } from "./drive-himself.js";
import { fakeCanvas, fakeClock, fakeHub, lookOf, pictured, replied, settle } from "./drive-rig.js";
import { stopWords } from "./drive-shared.js";
import { createView, saysFor } from "./drive-view.js";
import { PageDocument, PageElement, PageTarget, pageEvent } from "./page-dom.js";
import { openPage } from "./page-rig.js";

/** @typedef {import("./drive-himself.js").HimselfTold} HimselfTold */

registerHooks({
  resolve(specifier, context, next) {
    const which = /^\.\/drive-(sticks|pretend)\.js$/.exec(specifier)?.[1];
    if (which === undefined) return next(specifier, context);
    const made = which === "sticks" ? "export const createSticks = () => ({ start() {}, stop() {}, now: () => null, there: () => [{ kind: \"touch\", name: \"This screen\" }], plugged: () => globalThis.himPlugged === true, tilt: async () => false });" : "export const startPretend = () => ({ stop() {} });";
    return { url: `data:text/javascript,${encodeURIComponent(made)}`, shortCircuit: true };
  },
});

const plan = /** @type {const} */ ({ way: "forward", much: "little", does: "forward a little", say: "I'll go round the sofa.", saw: "A sofa and a door." });
/** @param {Partial<HimselfTold>} [more] @returns {HimselfTold} */
const toldOf = (more = {}) => ({
  v: 1, n: 5, on: true, go: "0a1b2c3d", goal: "find", asked: "find the red ball", phase: "saying", plan, picture: 3,
  left: { pictures: 9, moves: 1, seconds: 125 }, day: { used: 14, most: 60 }, cost: { eachUsd: 0.013, goUsd: 0.039, dayUsd: 0.2 }, ended: null, ...more,
});
/** @param {Partial<HimselfTold>} [more] */
const doneOf = (more = {}) => toldOf({ n: 9, on: false, go: null, goal: null, asked: null, phase: null, plan: null, picture: null, ended: { why: "found", say: "Found it. It's by the sofa.", agoMs: 0 }, ...more });

test("only an answer of exactly the hub's shape is read", () => {
  for (const good of [toldOf(), doneOf(), toldOf({ phase: "looking", plan: null, picture: null }), toldOf({ n: 0, asked: null })]) assert.deepEqual(readTold(structuredClone(good)), good);
  const odd = /** @type {any[]} */ ([
    null, [], "on", {}, { ...toldOf(), jarvis: 1 }, { ...toldOf(), v: 2 }, { ...toldOf(), n: "5" }, { ...toldOf(), on: 1 }, { ...toldOf(), go: "../../etc" }, { ...toldOf(), goal: "race" }, { ...toldOf(), asked: 4 },
    { ...toldOf(), phase: "dancing" }, { ...toldOf(), plan: { ...plan, way: "up" } }, { ...toldOf(), plan: { ...plan, say: null } }, { ...toldOf(), plan: { ...plan, html: "<b>" } }, { ...toldOf(), picture: -1 }, { ...toldOf(), left: { pictures: 1, moves: 1 } },
    { ...toldOf(), left: { pictures: 1.5, moves: 1, seconds: 3 } }, { ...toldOf(), day: { used: 1 } }, { ...toldOf(), cost: { eachUsd: 0, goUsd: 0, dayUsd: Infinity } }, { ...doneOf(), ended: { why: "bored", say: "", agoMs: 0 } }, { ...doneOf(), ended: { why: "done", say: "", agoMs: -1 } },
  ]);
  const { cost: _cost, ...short } = toldOf();
  for (const bad of [...odd, short]) assert.equal(readTold(bad), null, JSON.stringify(bad));
});

test("each part of a turn has its words: what's next and why only while it's this turn's, then what's left and what today has cost", () => {
  const big = (/** @type {Partial<HimselfTold>} */ more) => cardOf({ told: toldOf(more) }).big;
  assert.deepEqual([big({ phase: "looking" }), big({ phase: "thinking" }), big({ phase: "saying" }), big({ phase: "moving" }), big({ phase: "saying", plan: null })], ["Looking", "Thinking", "Next: forward a little", "Now: forward a little", "Thinking"]);
  assert.deepEqual(cardOf({ told: toldOf(), sinceMs: 5000 }), { title: drivingTitle, big: "Next: forward a little", say: "“I'll go round the sofa.”", saw: "He saw: A sofa and a door.", asked: "You asked: find the red ball", left: "Left: 9 pictures, 1 move, 2:00", day: "Today: 14 of 60 pictures, about 15p", how: "" });
  for (const phase of /** @type {const} */ (["looking", "thinking"])) assert.deepEqual([cardOf({ told: toldOf({ phase }) }).say, cardOf({ told: toldOf({ phase }) }).saw], ["", ""], "the last turn's reason isn't this one's");
  assert.equal(cardOf({ told: toldOf(), wall: true }).how, wallHow);
  assert.deepEqual(cardOf({ told: null }), { title: drivingTitle, big: "", say: "", saw: "", asked: "", left: "", day: "", how: "" });
  assert.deepEqual([cardOf({ told: toldOf(), lost: true, wall: true }).title, cardOf({ told: toldOf(), lost: true, wall: true }).big, cardOf({ told: toldOf(), lost: true, wall: true }).how], [lostTitle, "", ""]);
  assert.deepEqual([clockWords(125), clockWords(59.2), clockWords(9), clockWords(-4)], ["2:05", "1:00", "0:09", "0:00"]);
  assert.deepEqual([penceWords(0), penceWords(0.005), penceWords(0.013), penceWords(0.78), penceWords(2)], ["nothing spent", "under 1p", "about 1p", "about 59p", "about £1.50"]);
});

test("words from outside are one line, capped by letters, and never cut through one", () => {
  assert.equal(cut(" a\n\tb\u0000\u202ec ", 80), "a b c");
  assert.equal(cut("😀".repeat(5), 5), "😀".repeat(5));
  assert.equal(cut("😀".repeat(6), 5), `${"😀".repeat(4)}…`);
  const long = "x".repeat(4000);
  const card = cardOf({ told: toldOf({ asked: long, plan: { ...plan, does: long, say: long, saw: long } }) });
  for (const [words, most] of /** @type {[string, number][]} */ ([[card.big, lettersMost.does], [card.say, lettersMost.say], [card.saw, lettersMost.saw], [card.asked, lettersMost.asked]])) assert.ok(/x…”?$/.test(words) && words.length <= most + 14, `${words.length} for ${most}`);
});

test("how it ended is kept twenty seconds from when it did, with nothing at all for guests or a lockdown", () => {
  for (const why of endWhys) assert.equal(endOf({ why, say: "Why.", agoMs: 0 }) === null, why === "guests" || why === "locked", why);
  assert.deepEqual([endOf({ why: "found", say: "Found it.", agoMs: 5000 }), endOf({ why: "time", say: "Too long.", agoMs: 0 })?.title], [{ title: "Jarvis has finished", say: "Found it.", forMs: endedMs - 5000 }, "Jarvis has stopped"]);
  assert.deepEqual([endOf({ why: "asked", say: "Stopped.", agoMs: 0 })?.say, endOf({ why: "done", say: "x", agoMs: endedMs }), endOf(null)], ["", null, null]);
});

test("Hold to drive isn't said while he's the one driving, but anything that matters still is", () => {
  const says = (/** @type {any} */ look) => saysFor({ look, trouble: null, ageMs: 60, hold: "pad" });
  const said = (/** @type {boolean} */ on, /** @type {any} */ more) => wordsWhile(on, lookOf(more), says);
  assert.deepEqual([said(false, {}).big, said(true, {}).big, said(true, { stopped: "near" })], [stopWords["let-go"], "", { big: stopWords.near, small: "", firm: true }]);
  assert.equal(said(true, { stopped: "no-robot" }).big, stopWords["no-robot"]);
  assert.equal(wordsWhile(true, null, says).small, "Finding the hub");
});

/** @type {(() => void)[]} */
const after = [];
afterEach(() => {
  for (const run of after.splice(0)) run();
});

const signed = (/** @type {Response} */ reply, on = true) => {
  if (on) reply.headers.set("x-jarvis", "1");
  return reply;
};

/** @param {{ stops?: boolean[] | null }} [more] */
function viewed({ stops = null } = {}) {
  const page = new PageDocument("<!doctype html><html><body><main id=\"host\"></main></body></html>", /** @type {any} */ (new PageTarget()));
  /** @type {Map<string, ReturnType<typeof fakeCanvas>>} */
  const canvases = new Map();
  Object.assign(PageElement.prototype, {
    /** @this {any} */
    getContext() {
      const kept = canvases.get(this.className) ?? fakeCanvas();
      canvases.set(this.className, kept);
      return kept.context;
    },
  });
  for (const [name, value] of Object.entries({ document: page, getComputedStyle: () => ({ getPropertyValue: () => "" }) })) Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  const time = fakeClock();
  const hub = fakeHub();
  let hidden = false;
  let asked = 0;
  const himStop = stops === null ? undefined : async () => stops[asked++] ?? false;
  const view = createView({ host: /** @type {any} */ (page.getElementById("host")), ask: hub.ask, clock: time.clock, changes: stops !== null, himStop, hidden: () => hidden, size: () => ({ w: 1280, h: 720, sharp: 1 }) });
  after.push(() => view.stop());
  view.start();
  const one = (/** @type {string} */ name) => /** @type {any} */ (page.querySelector(`.${name}`));
  const words = (/** @type {string} */ name) => (one(`drv-him-${name}`)?.hidden === false ? one(`drv-him-${name}`).textContent : "");
  let n = 1;
  const his = () => hub.asks.filter((ask) => ask.path.startsWith(himselfPath));
  const rig = {
    view, hub, time, one, words, page, his,
    stops: () => asked,
    drawn: () => canvases.get("drv-him-picture")?.calls.filter(([what]) => what === "drawImage").map(([, picture]) => /** @type {any} */ (picture).name) ?? [],
    async look(/** @type {any} */ more = {}, on = true) {
      hub.open("/drive/live")[0].answer(signed(replied(lookOf({ n: ++n, ...more })), on));
      await time.pass(100);
    },
    async told(/** @type {unknown} */ body, on = true) {
      hub.open("/himself/live")[0].answer(signed(replied(body), on));
      await time.pass(20);
    },
    async picture(/** @type {number} */ number) {
      hub.open("/himself/frame")[0].answer(signed(pictured(number)));
      await time.pass(20);
    },
    async hide(/** @type {boolean} */ is) {
      hidden = is;
      /** @type {any} */ (page).dispatchEvent(pageEvent("visibilitychange"));
      await settle();
    },
  };
  return rig;
}

test("with no go on nothing of his is asked for or put on the page, and what's there is what was there before", async () => {
  const rig = viewed();
  await rig.look({}, false);
  const before = rig.page.querySelectorAll("*").length;
  for (let turn = 0; turn < 20; turn++) await rig.look({}, false);
  await rig.time.pass(2000);
  assert.deepEqual([rig.his(), rig.one("drv-him"), rig.one("drv").classList.contains("drv-himself"), rig.page.querySelectorAll("*").length, rig.one("drv-big").textContent, rig.view.himself.on(), rig.view.himself.ended()], [[], null, false, before, stopWords["let-go"], false, null]);
});

test("the header on any answer it already gets says he's driving; only then is his asked for, past the last number, and his picture once for each", async () => {
  const rig = viewed();
  await rig.look({}, false);
  rig.hub.open("/robot/frame")[0].answer(signed(pictured(11)));
  await rig.time.pass(20);
  assert.deepEqual([rig.words("title"), rig.his().map((ask) => ask.path)], [drivingTitle, [`${himselfPath}/live?after=-1`]]);
  assert.equal(rig.one("drv").classList.contains("drv-himself"), true);
  await rig.told(toldOf());
  assert.deepEqual([rig.words("big"), rig.words("say"), rig.words("how"), rig.one("drv-him-shot").hidden, rig.one("drv-him-stop")], ["Next: forward a little", "“I'll go round the sofa.”", wallHow, true, null]);
  await rig.picture(3);
  assert.deepEqual([rig.one("drv-him-shot").hidden, rig.drawn(), rig.time.pictures.find((one) => one.name === "picture 3")?.shut], [false, ["picture 3"], true]);
  assert.deepEqual([rig.one("drv-big").textContent, rig.one("drv-words").hidden], ["", true], "it's him driving, so nobody's told to hold anything");
  await rig.time.pass(100);
  assert.equal(rig.his().at(-1)?.path, `${himselfPath}/live?after=5`);
  await rig.told(toldOf({ n: 6, phase: "moving" }));
  assert.deepEqual([rig.words("big"), rig.his().filter((ask) => ask.path.endsWith("/frame")).length], ["Now: forward a little", 1]);
  await rig.time.pass(3000);
  assert.match(rig.words("left"), /, 2:0[23]$/, "the time left runs down between answers");
  assert.ok(rig.his().every((ask) => (ask.init?.method ?? "GET") === "GET"));
});

test("the picture's gone the moment the go ends, one still on its way is shut undrawn, and how it ended stays twenty seconds", async () => {
  const rig = viewed();
  await rig.look();
  await rig.told(toldOf());
  await rig.picture(3);
  await rig.time.pass(100);
  await rig.told(toldOf({ n: 6, picture: 4 }));
  let go = () => {};
  rig.time.slow((name) => (name === "picture 4" ? new Promise((done) => (go = () => done(undefined))) : Promise.resolve()));
  rig.hub.open("/himself/frame")[0].answer(signed(pictured(4)));
  await rig.time.pass(100);
  await rig.told(doneOf(), false);
  go();
  await rig.time.pass(20);
  assert.deepEqual([rig.one("drv-him-shot").hidden, rig.one("drv-him-picture").width, rig.drawn(), rig.time.pictures.find((one) => one.name === "picture 4")?.shut], [true, 1, ["picture 3"], true]);
  assert.deepEqual([rig.words("title"), rig.words("say"), rig.words("big"), rig.words("left"), rig.one("drv").classList.contains("drv-himself"), rig.one("drv-big").textContent], ["Jarvis has finished", "Found it. It's by the sofa.", "", "", false, stopWords["let-go"]]);
  const asked = rig.his().length;
  await rig.look({}, false);
  await rig.time.pass(endedMs - 1000);
  assert.notEqual(rig.one("drv-him"), null);
  await rig.time.pass(1000);
  assert.deepEqual([rig.one("drv-him"), rig.his().length], [null, asked], "then nothing of his is left or asked for");
});

test("a header that comes just behind the end doesn't start it again, and the next go does", async () => {
  const rig = viewed();
  await rig.look();
  await rig.told(doneOf(), false);
  await rig.look();
  assert.equal(rig.words("title"), "Jarvis has finished");
  await rig.time.pass(afterMs);
  await rig.look();
  assert.equal(rig.words("title"), drivingTitle);
});

test("a hidden page drops his picture and words at once and asks for nothing, and it's back when he looks again", async () => {
  const rig = viewed();
  await rig.look();
  await rig.told(toldOf());
  await rig.picture(3);
  await rig.time.pass(100);
  await rig.hide(true);
  assert.deepEqual([rig.one("drv-him"), rig.hub.open("/himself").length], [null, 0]);
  await rig.look();
  await rig.time.pass(3000);
  assert.deepEqual([rig.one("drv-him"), rig.hub.open("/himself").length], [null, 0]);
  await rig.hide(false);
  await rig.look();
  assert.equal(rig.words("title"), drivingTitle);
});

test("guests, a lockdown or being logged out take everything of his away at once, how it ended too", async () => {
  for (const [status, ended] of /** @type {[number, boolean][]} */ ([[409, false], [423, false], [401, true]])) {
    const rig = viewed();
    await rig.look();
    await rig.told(toldOf());
    await rig.picture(3);
    if (ended) {
      await rig.time.pass(100);
      await rig.told(doneOf(), false);
    }
    rig.hub.open("/drive/live")[0].answer(replied({ error: "No" }, status));
    await rig.time.pass(20);
    assert.deepEqual([rig.one("drv-him"), rig.hub.open("/himself").length, rig.one("drv").classList.contains("drv-himself")], [null, 0, false], String(status));
    rig.view.stop();
  }
  const rig = viewed();
  await rig.look();
  await rig.told(toldOf());
  await rig.time.pass(100);
  await rig.told(doneOf({ ended: null }), false);
  assert.equal(rig.one("drv-him"), null, "what the hub says with guests here is nothing");
});

test("words a picture had in it stay words", async () => {
  const rig = viewed();
  const nasty = "<img src=x onerror=alert(1)><b>go</b>";
  await rig.look();
  await rig.told(toldOf({ asked: nasty, plan: { ...plan, does: nasty, say: nasty, saw: nasty } }));
  for (const name of ["big", "say", "saw", "asked"]) assert.ok(rig.words(name).includes(nasty), name);
  assert.deepEqual([rig.page.querySelectorAll("img").length, rig.page.querySelectorAll("b").length], [0, 0]);
  await rig.time.pass(100);
  await rig.told(doneOf({ ended: { why: "done", say: nasty, agoMs: 0 } }), false);
  assert.deepEqual([rig.words("say"), rig.page.querySelectorAll("img").length], [nasty, 0]);
  for (const file of ["drive-himself.js", "drive-himself-panel.js"]) assert.doesNotMatch(readFileSync(new URL(`./${file}`, import.meta.url), "utf8"), /createObjectURL|toDataURL|toBlob|getImageData|localStorage|sessionStorage|indexedDB|caches|innerHTML|insertAdjacentHTML|console\./, file);
});

test("a wrong answer with the header shows that he's driving and nothing else, asked again gently; without it he isn't", async () => {
  const rig = viewed();
  await rig.look();
  await rig.told(toldOf());
  await rig.picture(3);
  await rig.time.pass(100);
  await rig.told({ odd: true });
  assert.deepEqual([rig.words("title"), rig.words("big"), rig.words("say"), rig.words("left"), rig.one("drv-him-shot").hidden, rig.hub.open("/himself").length], [drivingTitle, "", "", "", true, 0]);
  await rig.time.pass(wrongEveryMs);
  assert.equal(rig.hub.open("/himself/live").length, 1);
  await rig.told({ odd: true }, false);
  assert.equal(rig.one("drv-him"), null);
});

test("no picture to show is no picture, never the last one", async () => {
  const rig = viewed();
  await rig.look();
  await rig.told(toldOf());
  await rig.picture(3);
  await rig.time.pass(100);
  await rig.told(toldOf({ n: 6, picture: 4 }));
  rig.hub.open("/himself/frame")[0].answer(signed(new Response(null, { status: 204 })));
  await rig.time.pass(20);
  assert.deepEqual([rig.one("drv-him-shot").hidden, rig.words("big")], [true, "Next: forward a little"]);
});

test("with the hub gone in the middle it stops saying what he's doing, and has it back when the hub has", async () => {
  const rig = viewed({ stops: [] });
  await rig.look();
  await rig.told(toldOf());
  await rig.picture(3);
  for (let turn = 0; turn < 8; turn++) {
    for (const ask of rig.hub.open()) ask.fail();
    await rig.time.pass(lostMs / 4);
  }
  assert.deepEqual([rig.words("title"), rig.words("big"), rig.one("drv-him-shot").hidden, rig.one("drv-him-stop").hidden], [lostTitle, "", true, false]);
  while (rig.hub.open("/himself/live").length === 0 || rig.hub.open("/drive/live").length === 0) await rig.time.pass(100);
  await rig.look();
  while (rig.hub.open("/himself/live").length === 0) await rig.time.pass(100);
  await rig.told(toldOf({ n: 7 }));
  assert.deepEqual([rig.words("title"), rig.words("big"), rig.hub.open("/himself/frame").length], [drivingTitle, "Next: forward a little", 1]);
});

test("a hub that's starting again is one that's gone, not the end of his go", async () => {
  const rig = viewed({ stops: [] });
  await rig.look();
  await rig.told(toldOf());
  await rig.time.pass(100);
  rig.hub.open("/himself/live")[0].answer(replied({}, 502));
  await rig.time.pass(20);
  assert.deepEqual([rig.words("title"), rig.one("drv-him-stop")?.hidden], [drivingTitle, false]);
});

test("a hub that's away is asked less and less, and one that answers at once is asked ten times a second at most", async () => {
  const rig = viewed({ stops: [] });
  await rig.look();
  await rig.told(toldOf());
  let from = rig.his().length;
  for (let turn = 0; turn < 100; turn++) {
    for (const ask of rig.hub.open("/himself")) ask.fail();
    await rig.time.pass(100);
  }
  assert.ok(rig.his().length - from <= 8, `${rig.his().length - from} asks in ten seconds`);
  while (rig.hub.open("/himself/live").length === 0) await rig.time.pass(100);
  await rig.told(toldOf());
  from = rig.his().length;
  for (let turn = 0; turn < 200; turn++) {
    for (const ask of rig.hub.open("/himself/live")) ask.answer(signed(replied(toldOf())));
    await rig.time.pass(10);
  }
  assert.ok(rig.his().length - from <= 22, `${rig.his().length - from} asks in two seconds`);
});

test("a screen reader's told when a Stop missed and why he stopped, and the panel's name is what it says", async () => {
  const rig = viewed({ stops: [false] });
  await rig.look();
  await rig.told(toldOf());
  const said = (/** @type {string} */ name) => rig.one(`drv-him-${name}`).closest("[role]")?.getAttribute("role");
  assert.deepEqual([said("title"), said("say"), said("how"), rig.one("drv-him").getAttribute("aria-label")], ["status", "status", "status", drivingTitle]);
  rig.one("drv-him-stop").click();
  await rig.time.pass(100);
  assert.equal(rig.words("how"), stopMissed);
  assert.match(stopMissed, /switch the robot off$/, "picking it up doesn't stop its wheels");
  await rig.told(doneOf(), false);
  assert.deepEqual([rig.one("drv-him").getAttribute("aria-label"), rig.words("say")], ["Jarvis has finished", "Found it. It's by the sofa."]);
});

test("Stop works as it's touched, stays under the finger until it's up, and says when it didn't get through", async () => {
  const rig = viewed({ stops: [false, true] });
  await rig.look();
  await rig.told(toldOf());
  const button = () => rig.one("drv-him-stop");
  const tap = async () => {
    button().dispatchEvent(pageEvent("pointerdown"));
    await rig.time.pass(20);
  };
  assert.deepEqual([button().hidden, button().textContent, rig.words("how")], [false, "Stop", ""]);
  await tap();
  assert.deepEqual([rig.stops(), rig.words("how"), button().textContent], [1, stopMissed, "Stop"]);
  await tap();
  assert.deepEqual([rig.stops(), button().hidden, button().textContent, rig.view.himself.on(), rig.one("drv-him-shot").hidden], [2, false, "Stopping", true, true]);
  await rig.time.pass(100);
  await rig.told(doneOf({ ended: { why: "asked", say: "Stopped.", agoMs: 0 } }), false);
  await rig.time.pass(1000);
  assert.deepEqual([button().hidden, rig.view.himself.on(), rig.one("drv-him").classList.contains("drv-him-over"), rig.one("drv").classList.contains("drv-himself")], [false, true, false, true], "a long press doesn't uncover what's behind it, and Stop doesn't move from under it");
  /** @type {any} */ (rig.page).dispatchEvent(pageEvent("pointerup"));
  button().click();
  assert.equal(rig.stops(), 2, "the click that follows isn't a second one");
  await rig.time.pass(liftMs);
  assert.deepEqual([button().hidden, rig.view.himself.on(), rig.one("drv-him").classList.contains("drv-him-over"), rig.words("title"), rig.words("say")], [true, false, true, "Jarvis has stopped", ""]);
});

test("Stop works from a keyboard, and from a click with no finger", async () => {
  const rig = viewed({ stops: [false, false] });
  await rig.look();
  await rig.told(toldOf());
  const space = pageEvent("keydown", { key: " " });
  rig.one("drv-him-stop").dispatchEvent(space);
  await rig.time.pass(20);
  rig.one("drv-him-stop").click();
  await rig.time.pass(20);
  assert.deepEqual([space.defaultPrevented, rig.stops()], [true, 2]);
});

/** @param {Record<string, any>} replies @param {{ mode?: () => string }} [more] */
async function openDrive(replies, { mode = () => "normal" } = {}) {
  let n = 10;
  const state = { jarvis: true, told: /** @type {any} */ (toldOf()), look: lookOf(), shut: 200 };
  const nap = (/** @type {number} */ ms) => new Promise((done) => setTimeout(done, ms));
  Object.assign(PageElement.prototype, { getContext: () => fakeCanvas().context });
  const held = (/** @type {any} */ _ask, /** @type {AbortSignal} */ signal) => new Promise((_done, failed) => signal?.addEventListener("abort", () => failed(new Error("aborted"))));
  const page = await openPage({
    html: readFileSync(new URL("./drive.html", import.meta.url), "utf8"),
    script: "drive.js",
    replies: {
      "/api/mode": () => ({ mode: mode() }),
      "/api/drive/live": async () => {
        await nap(100);
        return state.shut === 200 ? signed(replied({ ...state.look, n: (n += 1) }), state.jarvis) : replied({ error: "No" }, state.shut);
      },
      "/api/drive/cameras/robot/frame": held,
      "/api/drive/cameras/room/frame": held,
      "/api/drive/himself/live": async () => {
        await nap(100);
        return signed(replied(state.told), state.jarvis);
      },
      "/api/drive/himself/frame": () => signed(pictured(3)),
      ...replies,
    },
    around: {
      requestAnimationFrame: (/** @type {() => void} */ run) => setTimeout(run, 16),
      cancelAnimationFrame: (/** @type {any} */ id) => clearTimeout(id),
      performance: { now: () => Date.now() },
      getComputedStyle: () => ({ getPropertyValue: () => "" }),
      devicePixelRatio: 1,
      matchMedia: (/** @type {string} */ asked) => ({ matches: asked.includes("coarse") }),
      navigator: { wakeLock: { request: async () => undefined } },
      createImageBitmap: async () => ({ width: 640, height: 480, close() {} }),
    },
  });
  let full = 0;
  Object.assign(page.page.documentElement, { requestFullscreen: async () => void full++ });
  after.push(() => void (state.shut = 404));
  await page.pass(600, 20);
  const posts = () => page.asks.filter((ask) => ask.method === "POST").map((ask) => [ask.path, ask.body, ask.outlives]);
  const stop = () => /** @type {any} */ (page.page.querySelector(".drv-him-stop"));
  return { ...page, state, posts, stop, full: () => full };
}

const endPost = ["/api/drive/himself/end", { why: "asked", say: "" }, true];

test("on the page Stop tells the hub to end the go, and only when that fails turns drive mode off", async () => {
  /** @type {[string, any, unknown[]][]} */
  const ways = [
    ["it ends", () => ({ on: false }), [endPost]],
    ["the hub says no", () => replied({ error: "No" }, 500), [endPost, ["/api/drive/stop", {}, true]]],
    ["nothing's there", () => Promise.reject(new TypeError("fetch failed")), [endPost, ["/api/drive/stop", {}, true]]],
  ];
  for (const [how, end, posts] of ways) {
    const drive = await openDrive({ "POST /api/drive/himself/end": end, "POST /api/drive/stop": () => ({ on: false }) });
    assert.equal(drive.stop().hidden, false, how);
    drive.stop().dispatchEvent(pageEvent("pointerdown"));
    await drive.pass(100, 20);
    drive.stop().click();
    await drive.pass(20, 20);
    assert.deepEqual([drive.posts(), drive.full()], [posts, 0], how);
  }
});

test("on a touch screen Stop has the sticks' place while he's driving, and they're back when he's done", async () => {
  const drive = await openDrive({});
  assert.deepEqual([drive.shown("drv-sticks"), drive.stop().hidden], [false, false]);
  Object.assign(drive.state, { jarvis: false, told: doneOf() });
  await drive.pass(400, 20);
  assert.deepEqual([drive.shown("drv-sticks"), drive.stop().hidden, drive.page.querySelector(".drv-him-say")?.textContent], [true, true, "Found it. It's by the sofa."]);
});

test("a phone that's only the controller says he's driving and what's next, keeps its own Stop, and asks for no picture", async () => {
  Object.assign(globalThis, { himPlugged: true });
  after.push(() => void Object.assign(globalThis, { himPlugged: false }));
  const drive = await openDrive({});
  await drive.pass(400, 20);
  assert.deepEqual([drive.shown("drv-hand"), drive.text("drv-hand-big"), drive.text("drv-hand-small"), drive.stop().hidden, /** @type {any} */ (drive.page.querySelector(".drv-him-card")).hidden], [true, drivingTitle, "Next: forward a little", true, true]);
  const asked = drive.asks.filter((ask) => ask.path === "/api/drive/himself/frame").length;
  await drive.pass(1000, 20);
  assert.equal(drive.asks.filter((ask) => ask.path === "/api/drive/himself/frame").length, asked);
});

test("a phone that's only the controller says it can't tell what he's doing when the hub's gone", async () => {
  Object.assign(globalThis, { himPlugged: true });
  after.push(() => void Object.assign(globalThis, { himPlugged: false }));
  let gone = false;
  const drive = await openDrive({ "/api/drive/himself/live": async () => {
    await new Promise((done) => setTimeout(done, 100));
    if (gone) throw new TypeError("away");
    return signed(replied(toldOf()));
  } });
  await drive.pass(400, 20);
  gone = true;
  Object.assign(drive.state, { shut: 502, jarvis: false });
  await drive.pass(6000, 100);
  assert.deepEqual([drive.text("drv-hand-big"), drive.text("drv-hand-small")], [lostTitle, lostSays]);
});

test("drive mode going off under him leaves the page to its own Start, with why he stopped in its words", async () => {
  const drive = await openDrive({});
  Object.assign(drive.state, { jarvis: false, told: doneOf({ ended: { why: "stopped", say: "Drive mode's off, so I've stopped.", agoMs: 0 } }), look: lookOf({ on: false, stopped: "off", view: null }) });
  await drive.pass(400, 20);
  assert.deepEqual([drive.shown("drv-ready"), drive.stop().hidden, /** @type {any} */ (drive.page.querySelector(".drv-him-card")).hidden, drive.text("drv-lead")], [true, true, true, "Jarvis: Drive mode's off, so I've stopped."]);
  await drive.pass(endedMs, 500);
  assert.deepEqual([drive.text("drv-lead"), drive.page.querySelector(".drv-him")], ["Ready when you are", null]);
});

test("a page that knows guests are here shows nothing of his, whatever the hub's last answer was", async () => {
  let mode = "normal";
  const drive = await openDrive({}, { mode: () => mode });
  assert.notEqual(drive.page.querySelector(".drv-him"), null);
  mode = "guest";
  drive.state.shut = 409;
  drive.state.jarvis = false;
  await drive.pass(300, 20);
  assert.deepEqual([drive.page.querySelector(".drv-him"), drive.shown("drv-ready"), drive.text("drv-title")], [null, true, "Not while guests are here"]);
});

test("guests that only the hub's mode tells the page of clear why he stopped too", async () => {
  let mode = "normal";
  const drive = await openDrive({}, { mode: () => mode });
  Object.assign(drive.state, { jarvis: false, told: doneOf(), look: lookOf({ on: false, stopped: "off", view: null }) });
  await drive.pass(400, 20);
  assert.notEqual(drive.page.querySelector(".drv-him"), null);
  mode = "guest";
  for (let turn = 0; turn < 15 && drive.text("drv-title") !== "Not while guests are here"; turn++) await drive.pass(1000, 100);
  assert.deepEqual([drive.text("drv-title"), drive.page.querySelector(".drv-him")], ["Not while guests are here", null]);
});

test("a Stop that missed is said first, where a small phone can't cut it off", () => {
  const css = readFileSync(new URL("./drive.css", import.meta.url), "utf8");
  assert.match(css, /\n\.drv-page \.drv-him-how \{\n {2}order: -1;\n\}/);
  assert.match(css, /@media \(max-height: 680px\) \{\n {2}\.drv-page \.drv-him-card:has\(\.drv-him-how:not\(\[hidden\]\)\) :is\(\.drv-him-asked, \.drv-him-left, \.drv-him-day\) \{\n {4}display: none;/);
});

test("nothing of his hides what's hidden, and Stop is big enough for a thumb on every screen", () => {
  const css = readFileSync(new URL("./drive.css", import.meta.url), "utf8");
  const heights = [...css.matchAll(/\.drv-him-stop \{[^}]*?min-height: (?:max\()?(\d+)px/g)].map((found) => Number(found[1]));
  assert.ok(heights.length >= 3 && heights.every((high) => high >= 60), String(heights));
  assert.match(css, /\.drv \[hidden\]/);
  for (const [, selector] of css.matchAll(/([^{}]+)\{[^{}]*display: (?:grid|flex|-webkit-box)/g)) for (const one of selector.split(",")) if (one.includes("drv-him")) assert.ok((one.match(/\./g) ?? []).length < 2, `${one.trim()} would beat hidden`);
});
