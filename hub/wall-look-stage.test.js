// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { handClock, standInCanvas } from "./wall-look-canvas-rig.js";
import { full } from "./wall-look-fixtures/home.js";
import { look as homeLook } from "./wall-look-home.js";
import { Pen } from "./wall-look-pen.js";
import { canPaint, createStage, heldAgainMs, loadingMs, settlingMs } from "./wall-look-stage.js";
import { paceLooked, stepKeptMs } from "./wall-look.js";

/** @typedef {import("./wall-look-stage.js").Scene} Scene */

/** @param {Partial<Scene>} [more] @returns {Scene} */
function scene(more = {}) {
  const page = full.home;
  return { key: "home", page, tab: "next", body: page.tabs[0].body, look: homeLook, flip: false, pick: null, ...more };
}

/** @param {Partial<import("./wall-look-stage.js").StageParts>} [more] @param {number} [step] */
function staged(more = {}, step = 0) {
  const canvas = standInCanvas();
  const clock = handClock();
  const shown = { on: true };
  const stage = createStage(canvas.context, { now: clock.now, ask: clock.ask, cancel: clock.cancel, later: clock.later, unlater: clock.unlater, visible: () => shown.on, makeCanvas: () => /** @type {any} */ ({ width: 64, height: 64, getContext: () => standInCanvas().context }), ...more }, step);
  const frames = () => canvas.calls.setTransform ?? 0;
  return { stage, clock, shown, frames, calls: canvas.calls };
}

/** @param {Partial<import("./wall-look-pen.js").Look>} more */
const drawing = (more) => ({ cont: /** @type {const} */ (0), fits: () => true, paint: () => undefined, ...more });
const mood = { still: false, dim: false, awake: true, spin: 0, turn: null };

test("told to be still it draws once and stops, and again only when something changes", () => {
  const { stage, clock, frames } = staged();
  stage.feel({ ...mood, still: true });
  stage.show(scene());
  clock.pass(3_000);
  assert.equal(frames(), 1);
  assert.equal(clock.waiting(), 0);
  stage.show(scene());
  clock.pass(1_000);
  assert.equal(frames(), 1, "the same thing again isn't a change");
  stage.show(scene({ tab: "outside", body: full.home.tabs[1].body }));
  clock.pass(1_000);
  assert.equal(frames(), 2, "a change is one picture, with no grains between");
});

test("it says a picture is settled only once what's up has been drawn, not while the page before is still on the canvas", () => {
  const { stage, clock } = staged();
  assert.equal(stage.settled(), false);
  stage.show(scene());
  assert.equal(stage.settled(), false, "nothing's drawn yet");
  clock.pass(3_000);
  assert.equal(stage.settled(), true);
  stage.show(scene({ key: "weather" }));
  clock.pass(50);
  assert.equal(stage.settled(), false, "it's half way between the two");
  clock.pass(3_000);
  assert.equal(stage.settled(), true);
});

test("hidden it never draws, and draws what's up when it's back", () => {
  const { stage, clock, shown, frames } = staged();
  shown.on = false;
  stage.show(scene());
  clock.pass(2_000);
  assert.deepEqual([frames(), clock.waiting()], [0, 0]);
  shown.on = true;
  stage.again();
  clock.pass(100);
  assert.ok(frames() >= 1);
  shown.on = false;
  const before = frames();
  clock.pass(2_000);
  assert.ok(frames() <= before + 1);
  assert.equal(clock.waiting(), 0, "nothing is left running behind a hidden page");
});

test("a drawing that rests has no loop, and one that moves runs about sixteen a second, not sixty", () => {
  const resting = staged();
  resting.stage.show(scene({ look: drawing({ rests: () => true }) }));
  resting.clock.pass(2_000);
  assert.deepEqual([resting.frames(), resting.clock.waiting()], [1, 0]);
  const moving = staged();
  moving.stage.show(scene({ look: drawing({}) }));
  moving.clock.pass(4_000);
  assert.ok(moving.frames() > 45 && moving.frames() < 70, String(moving.frames()));
});

test("a resting page is woken for the picture it's due and once after it, never to find it's too soon", () => {
  let asks = 0;
  /** @type {any} */
  const rig = { clock: null };
  const { stage, clock, frames } = staged({ ask: (run) => (asks++, rig.clock.ask(run)) });
  rig.clock = clock;
  stage.show(scene({ look: drawing({}) }));
  clock.pass(1_000);
  const [askedBefore, drawnBefore] = [asks, frames()];
  clock.pass(8_000);
  const drawn = frames() - drawnBefore;
  assert.ok(drawn > 110, String(drawn));
  assert.ok(asks - askedBefore <= drawn * 2 + 2, `${asks - askedBefore} frames asked for ${drawn} pictures`);
});

/** @param {number} each how long the page is kept busy after a picture's own sums are done */
function busyScreen(each, more = {}) {
  /** @type {any} */
  const rig = { clock: null };
  const made = staged({ ask: (/** @type {() => void} */ run) => rig.clock.ask(run), ...more });
  rig.clock = made.clock;
  const look = drawing({ paint: () => void (rig.owes = each) });
  const pass = (/** @type {number} */ ms) => {
    for (let gone = 0; gone < ms; gone += 16) {
      if (rig.owes > 0) {
        made.clock.move(rig.owes);
        gone += rig.owes;
        rig.owes = 0;
      }
      made.clock.pass(16);
    }
  };
  return { ...made, look, pass };
}

test("where filling a picture in keeps the page busy, a resting page leaves it free as long again before the next, so a press is heard sooner", () => {
  const quick = busyScreen(0);
  quick.stage.show(scene({ look: quick.look }));
  quick.pass(4_000);
  assert.ok(quick.frames() > 45, String(quick.frames()));
  const slow = busyScreen(70);
  slow.stage.show(scene({ look: slow.look }));
  slow.pass(1_000);
  const before = slow.frames();
  slow.pass(4_000);
  const each = 4_000 / (slow.frames() - before);
  assert.ok(each >= 135 && each <= 200, `one every ${each} ms`);
  assert.equal(slow.stage.step(), 0);
});

test("the time it leaves free on purpose is never taken for a slow screen", () => {
  const { stage, pass, look } = busyScreen(75);
  stage.show(scene({ look }));
  pass(settlingMs + 60_000);
  assert.equal(stage.step(), 0, "it takes 75 ms a picture, which was never slow enough to draw less");
  const truly = busyScreen(260);
  truly.stage.show(scene({ look: truly.look }));
  truly.pass(settlingMs + 60_000);
  assert.ok(truly.stage.step() > 0);
});

test("held after a press on a screen that takes its time, a resting page draws nothing till it's let go, but a page that opens is drawn at once and never waits", () => {
  let held = false;
  const { stage, clock, frames } = staged({ held: () => held });
  const slow = drawing({ paint: () => clock.move(20) });
  stage.show(scene({ look: slow }));
  clock.pass(1_000);
  held = true;
  const before = frames();
  clock.pass(1_000);
  assert.equal(frames(), before);
  stage.show(scene({ look: slow, tab: "outside", body: full.home.tabs[1].body }));
  clock.pass(700);
  assert.ok(frames() > before + 4, "the change itself is drawn, held or not");
  clock.pass(1_500);
  const settled = frames();
  clock.pass(1_000);
  assert.equal(frames(), settled);
  stage.show(scene({ look: slow, tab: "outside", body: { ...full.home.tabs[1].body, big: "5°, dry" } }));
  clock.pass(200);
  assert.equal(frames(), settled + 1, "new words for the page that's up are drawn too");
  held = false;
  clock.pass(heldAgainMs + 200);
  assert.ok(frames() > settled, "and it carries on by itself");
});

test("a screen that draws each picture with time to spare is never held, so nothing stops moving when he presses", () => {
  const { stage, clock, frames } = staged({ held: () => true });
  stage.show(scene({ look: drawing({}) }));
  clock.pass(1_000);
  const before = frames();
  clock.pass(1_000);
  assert.ok(frames() > before + 8);
});

test("a change draws both, then settles, and a second change part way starts from what was coming", () => {
  const { stage, clock } = staged();
  /** @type {string[]} */
  const painted = [];
  const look = drawing({ paint: (_pen, f) => void painted.push(f.tab), rests: () => true });
  stage.show(scene({ look }));
  clock.pass(100);
  stage.show(scene({ look, tab: "outside", body: full.home.tabs[1].body }));
  clock.pass(700);
  assert.equal(stage.changing(), true);
  assert.deepEqual([...new Set(painted)], ["next", "outside"]);
  stage.show(scene({ look, tab: "train", body: full.home.tabs[2].body }));
  clock.pass(2_000);
  assert.equal(stage.changing(), false);
  assert.equal(painted.at(-1), "train");
  assert.equal(clock.waiting(), 0);
});

test("there and straight back again never breaks up what's still there", () => {
  const { stage, clock } = staged();
  /** @type {[string, number][]} */
  const painted = [];
  const look = drawing({ paint: (_pen, f) => void painted.push([f.tab, f.a]), rests: () => true });
  const other = full.home.tabs[1].body;
  stage.show(scene({ look }));
  clock.pass(100);
  stage.show(scene({ look, tab: "outside", body: other }));
  clock.pass(150);
  stage.show(scene({ look }));
  clock.pass(2_000);
  assert.ok(painted.every(([tab]) => tab === "next"));
  assert.deepEqual([painted.at(-1), stage.changing()], [["next", 1], false]);
  stage.show(scene({ look, tab: "outside", body: other }));
  clock.pass(150);
  stage.show(scene({ look, tab: "train", body: full.home.tabs[2].body }));
  clock.pass(2_000);
  assert.ok(!painted.some(([tab]) => tab === "outside"), "one he went straight past is never drawn");
  assert.equal(painted.at(-1)?.[0], "train");
});

test("a drawing that throws becomes the grey one with its words, once, and never stops the loop", () => {
  for (const broken of [drawing({ paint: () => { throw new Error("no"); } }), drawing({ fits: () => { throw new Error("no"); } }), drawing({ spots: () => { throw new Error("no"); }, rests: () => { throw new Error("no"); } }), drawing({ paint: () => { throw new Error("no"); }, bare: () => { throw new Error("no"); } })]) {
    /** @type {string[]} */
    const failed = [];
    const { stage, clock, frames } = staged({ failed: (key) => void failed.push(key) });
    stage.show(scene({ look: broken }));
    clock.pass(1_000);
    assert.ok(frames() >= 1);
    assert.ok(failed.length <= 1);
    assert.deepEqual(stage.spots(), []);
    const before = frames();
    stage.show(scene({ look: { ...homeLook, spots: () => [{ key: "one", box: [900, 300, 1000, 400], tab: "one" }] } }));
    clock.pass(500);
    assert.ok(frames() > before, "the next good drawing is drawn");
    assert.ok(stage.spots().length > 0);
  }
});

test("one that broke on odd data is tried again when the data changes", () => {
  const { stage, clock } = staged();
  let good = 0;
  const look = drawing({ paint: (_pen, f) => { if (f.body.big === "odd") throw new Error("no"); good++; }, rests: () => true });
  const body = full.home.tabs[0].body;
  stage.show(scene({ look, body: { ...body, big: "odd" } }));
  clock.pass(300);
  assert.equal(good, 0);
  stage.show(scene({ look, body: { ...body, big: "fine" } }));
  clock.pass(300);
  assert.ok(good > 0);
});

test("a failed body, no drawing and a draw that doesn't fit are never painted", () => {
  const body = full.home.tabs[0].body;
  assert.equal(canPaint(scene()), true);
  assert.equal(canPaint(scene({ look: null })), false);
  assert.equal(canPaint(scene({ body: { ...body, state: "failed" } })), false);
  assert.equal(canPaint(scene({ body: { ...body, draw: null } })), false);
  assert.equal(canPaint(scene({ body: { ...body, draw: { thing: "rocket" } } })), false);
});

test("whether a drawing can be drawn is checked once for what it's given, not for every picture, and again for anything new", () => {
  let checks = 0;
  const look = drawing({ fits: (tab, draw) => { checks++; return draw.good === true && tab !== "odd"; } });
  const { stage, clock, frames } = staged();
  const body = { ...full.home.tabs[0].body, draw: { good: true } };
  stage.show(scene({ look, body }));
  clock.pass(3_000);
  assert.ok(frames() > 30);
  assert.equal(checks, 1);
  stage.show(scene({ look, body, tab: "odd" }));
  clock.pass(200);
  assert.equal(checks, 2, "another tab is asked again");
  const bad = { ...body, draw: { good: false } };
  stage.show(scene({ look, body: bad }));
  clock.pass(3_000);
  const once = checks;
  clock.pass(3_000);
  assert.equal(checks, once);
  /** @type {string[]} */
  const painted = [];
  stage.show(scene({ look: drawing({ paint: () => void painted.push("other") }), body: bad }));
  clock.pass(300);
  assert.ok(painted.length > 0, "and another drawing given the same thing is asked for itself");
});

test("a drawing whose file is still on its way leaves its place empty, not grey, and one that never comes goes grey", () => {
  const { stage, clock, frames, calls } = staged();
  stage.show(scene({ look: null }));
  clock.pass(loadingMs - 200);
  assert.ok(frames() > 0);
  assert.equal(calls.stroke, frames() * 3, "only Jarvis's ring is drawn");
  clock.pass(1_000);
  assert.ok(calls.stroke > frames() * 3);
});

test("a picture that loads late asks for one more frame", () => {
  const { stage, clock, frames } = staged();
  stage.show(scene({ look: drawing({ rests: () => true }) }));
  clock.pass(500);
  stage.pen.again();
  clock.pass(500);
  assert.equal(frames(), 2);
});

test("slow frames step it down to a still picture and it's told so, but not in the first few seconds", () => {
  /** @type {number[]} */
  const steps = [];
  const made = staged({ stepped: (step) => void steps.push(step) });
  const slow = drawing({ paint: () => made.clock.move(90) });
  made.stage.show(scene({ look: slow }));
  made.clock.pass(settlingMs - 200);
  assert.deepEqual(steps, []);
  made.clock.pass(paceLooked * 400);
  assert.deepEqual(steps, [1]);
  assert.equal(made.stage.pen.grains, 0.4, "the grains are thinner first");
  made.clock.pass(paceLooked * 400);
  assert.deepEqual([steps, made.stage.pen.grains], [[1, 2], 0], "then gone");
  made.clock.pass(paceLooked * 400);
  assert.deepEqual(steps, [1, 2, 3]);
  assert.equal(made.stage.step(), 3);
  made.clock.pass(1_000);
  assert.equal(made.clock.waiting(), 0, "a still picture has no loop");
  const kept = staged({}, 3);
  kept.stage.show(scene({ look: slow }));
  kept.clock.pass(2_000);
  assert.equal(kept.frames(), 1, "a screen that needed it starts still");
});

test("a screen that was slow once isn't kept still for ever: a week on it tries everything again, and steps down again if it's still slow", () => {
  let slow = true;
  const made = staged();
  const drawn = drawing({ paint: () => made.clock.move(slow ? 90 : 1) });
  made.stage.show(scene({ look: drawn }));
  made.clock.pass(60_000);
  assert.equal(made.stage.step(), 3);
  slow = false;
  made.clock.move(stepKeptMs - 120_000);
  made.stage.show(scene({ look: drawn, tab: "outside" }));
  made.clock.pass(10_000);
  assert.equal(made.stage.step(), 3, "not before the week's up");
  made.clock.move(120_000);
  made.stage.show(scene({ look: drawn }));
  made.clock.pass(60_000);
  assert.deepEqual([made.stage.step(), made.stage.pen.grains, made.clock.waiting() > 0], [0, 1, true]);
  slow = true;
  made.clock.pass(60_000);
  assert.equal(made.stage.step(), 3);
});

test("with no grains left, a drawing that breaks up fades out and the next one in, and they're never both there", () => {
  const { stage, clock } = staged({}, 2);
  /** @type {[string, string, number][]} */
  const painted = [];
  const look = drawing({ cont: 2, paint: (_pen, f) => void painted.push([f.from, f.tab, f.e]), rests: () => true });
  stage.show(scene({ look }));
  clock.pass(100);
  stage.show(scene({ look, tab: "outside", body: full.home.tabs[1].body }));
  clock.pass(2_000);
  assert.ok(painted.every(([from, tab, e]) => from === tab && e === 1), "nothing is drawn half way between two seats");
  assert.deepEqual([...new Set(painted.map(([, tab]) => tab))], ["next", "outside"]);
  assert.equal(stage.changing(), false);
});

test("changes that are slow step it down too, though each is over in a few frames", () => {
  /** @type {number[]} */
  const steps = [];
  const made = staged({ stepped: (step) => void steps.push(step) });
  const slow = drawing({ paint: () => made.clock.move(made.stage.changing() ? 70 : 0) });
  const tabs = full.home.tabs.slice(0, 2);
  made.stage.show(scene({ look: slow }));
  made.clock.pass(settlingMs);
  for (let i = 1; i <= 12; i++) {
    made.stage.show(scene({ look: slow, tab: tabs[i % 2].id, body: tabs[i % 2].body }));
    made.clock.pass(3_000);
  }
  assert.equal(steps[0], 1);
});

test("a resting page that's sent something new every few seconds is never taken for a slow one", () => {
  /** @type {number[]} */
  const steps = [];
  const { stage, clock, frames } = staged({ stepped: (step) => void steps.push(step) });
  const look = drawing({ rests: () => true });
  for (let i = 0; i < 200; i++) {
    stage.show(scene({ look, body: { ...full.home.tabs[0].body } }));
    clock.pass(1_500);
  }
  assert.equal(frames(), 200);
  assert.deepEqual(steps, []);
});

test("turning it glides to where he turned it and stops", () => {
  const { stage, clock } = staged();
  /** @type {number[]} */
  const seen = [];
  const look = drawing({ paint: (_pen, f) => void seen.push(f.spin), rests: () => true });
  stage.feel(mood);
  stage.show(scene({ look }));
  clock.pass(200);
  stage.feel({ ...mood, spin: 1 });
  clock.pass(3_000);
  assert.ok(seen.some((spin) => spin > 0.1 && spin < 0.9));
  assert.equal(seen.at(-1), 1);
  assert.equal(clock.waiting(), 0);
});

test("blanked, it paints over everything, forgets what it had and stops", () => {
  const { stage, clock, frames } = staged();
  stage.show(scene());
  clock.pass(300);
  stage.blank();
  const before = frames();
  clock.pass(1_000);
  stage.again();
  clock.pass(1_000);
  assert.deepEqual([frames(), clock.waiting(), stage.spots()], [before, 0, []]);
});

test("two fills laid on each other are one fill of the same colour, over any ground", () => {
  /** @type {{ alpha: number, colour: number[] }[]} */
  const fills = [];
  const context = /** @type {any} */ ({ globalAlpha: 1, fillStyle: "", beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, fill() { fills.push({ alpha: this.globalAlpha, colour: /** @type {string} */ (this.fillStyle).match(/\d+/g)?.map(Number) ?? [] }); } });
  const pen = new Pen(context, () => /** @type {any} */ ({}));
  const under = [20, 40, 60], over = [200, 100, 250];
  pen.areas([[0, 0], [9, 0], [9, 9]], "#14283C", 0.94, "#C864FA", 0.5);
  assert.equal(fills.length, 1);
  for (const ground of [0, 128, 255]) {
    under.forEach((channel, i) => {
      const twice = (ground * 0.06 + channel * 0.94) * 0.5 + over[i] * 0.5;
      const once = ground * (1 - fills[0].alpha) + fills[0].colour[i] * fills[0].alpha;
      assert.ok(Math.abs(twice - once) < 1, `${ground} ${i}: ${twice} ${once}`);
    });
  }
});

test("a drawing that keeps something of its own outside the picture is told the moment another takes its place or the wall goes blank, and not while it stays up", () => {
  const { stage, clock } = staged();
  /** @type {string[]} */
  const told = [];
  const mine = drawing({ left: () => void told.push("left") });
  stage.show(scene({ look: mine }));
  clock.pass(500);
  stage.show(scene({ look: mine, tab: "outside", body: full.home.tabs[1].body }));
  clock.pass(500);
  assert.deepEqual(told, []);
  stage.show(scene({ key: "other", look: drawing({}) }));
  assert.deepEqual(told, ["left"], "at once, not when the change is over");
  stage.show(scene({ look: mine }));
  stage.show(scene({ look: mine, body: { ...full.home.tabs[0].body, state: "empty", draw: null } }));
  assert.deepEqual(told, ["left", "left"], "the same page with nothing to draw: guests are here, or a run has only just begun");
  stage.show(scene({ look: mine }));
  stage.blank();
  assert.deepEqual(told, ["left", "left", "left"]);
});
