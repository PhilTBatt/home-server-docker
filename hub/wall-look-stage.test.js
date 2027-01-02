// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { handClock, standInCanvas } from "./wall-look-canvas-rig.js";
import { full } from "./wall-look-fixtures/home.js";
import { look as homeLook } from "./wall-look-home.js";
import { Pen } from "./wall-look-pen.js";
import { canPaint, createStage, heldAgainMs, loadingMs, orbReach, settlingMs, wholeEvery } from "./wall-look-stage.js";
import { changeMs, paceLooked, stepKeptMs } from "./wall-look.js";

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

/** @typedef {{ width: number, height: number, getContext: () => any }} Sheet */

/** @param {Partial<import("./wall-look-stage.js").StageParts>} [more] @param {number} [step] */
function watched(more = {}, step = 0) {
  /** @type {any[][]} */
  const log = [];
  /** @type {Sheet[]} */
  const sheets = [];
  /** @type {Set<Sheet>} */
  const orbs = new Set();
  /** @type {number[][]} */
  const kept = [];
  let matrix = [1, 0, 0, 1, 0, 0];
  /** @type {any} */
  const known = { canvas: { width: 1920, height: 1080 } };
  const context = new Proxy(known, {
    get: (from, name) => {
      const key = String(name);
      if (Object.hasOwn(from, key)) return from[key];
      return (/** @type {any[]} */ ...given) => {
        log.push([key, ...given]);
        if (key === "setTransform") matrix = given;
        if (key === "save") kept.push(matrix);
        if (key === "restore") matrix = kept.pop() ?? matrix;
        if (key === "getTransform") return { a: matrix[0], b: matrix[1], c: matrix[2], d: matrix[3], e: matrix[4], f: matrix[5] };
        if (key === "measureText") return { width: String(given[0]).length * 14 };
        if (key === "createImageData" || key === "getImageData") return { width: given[0], height: given[1], data: new Uint8ClampedArray(16) };
        if (key.startsWith("create")) return { addColorStop: () => undefined };
        return undefined;
      };
    },
    set: (from, name, value) => {
      from[String(name)] = value;
      log.push([`${String(name)}=`, value]);
      return true;
    },
  });
  const makeCanvas = (/** @type {number} */ width, /** @type {number} */ height) => {
    const plain = standInCanvas().context;
    /** @type {Sheet} */
    const sheet = { width, height, getContext: () => inner };
    const inner = new Proxy(plain, {
      get: (from, name) => {
        if (name !== "drawImage") return from[name];
        return (/** @type {any[]} */ ...given) => {
          if (given[0] !== known.canvas) return;
          orbs.add(sheet);
          log.push(["copy", sheet, ...given.slice(1)]);
        };
      },
    });
    sheets.push(sheet);
    return /** @type {any} */ (sheet);
  };
  const clock = handClock();
  const stage = createStage(context, { now: clock.now, ask: clock.ask, cancel: clock.cancel, later: clock.later, unlater: clock.unlater, visible: () => true, makeCanvas, ...more }, step);
  /** @param {number} ms @returns {{ at: number, calls: any[][] }[]} */
  const pictures = (ms) => {
    const drawn = [];
    for (let gone = 0; gone < ms; gone += 16) {
      const from = log.length;
      clock.pass(16);
      if (log.length > from) drawn.push({ at: clock.now(), calls: log.slice(from) });
    }
    return drawn;
  };
  /** @param {{ calls: any[][] }} picture */
  const part = (picture) => picture.calls.some(([name, first]) => name === "drawImage" && orbs.has(first));
  /** @param {number} many @returns {{ at: number, calls: any[][] }[]} */
  const next = (many) => {
    /** @type {{ at: number, calls: any[][] }[]} */
    const drawn = [];
    for (let tries = 0; drawn.length < many && tries < many * 40; tries++) drawn.push(...pictures(16));
    return drawn;
  };
  /** @param {{ at: number, calls: any[][] }[]} drawn @returns {string} */
  const said = (drawn) => drawn.map((one) => (part(one) ? "p" : "W")).join("");
  /** @param {number} many @returns {string} */
  const kinds = (many) => said(next(many));
  return { stage, clock, log, sheets, orbs, pictures, next, said, part, kinds, paint: () => void log.push(["paint"]) };
}

/** @param {{ calls: any[][] }} picture @param {string} name @returns {number[]} */
const places = (picture, name) => picture.calls.flatMap(([called], i) => (called === name ? [i] : []));
/** @param {{ calls: any[][] }} picture @param {string} name @returns {any[][]} */
const called = (picture, name) => picture.calls.filter(([one]) => one === name);
/** @param {{ at: number }[]} drawn @returns {number[]} */
const gaps = (drawn) => [...new Set(drawn.slice(1).map((one, i) => one.at - drawn[i].at))].sort((a, b) => a - b);
/** @param {any[][]} calls @param {string} name @returns {any[] | undefined} */
const last = (calls, name) => calls.filter(([one]) => one === name).at(-1);
const inner = /** @type {[number, number, number, number]} */ ([900, 300, 1500, 700]);
const other = full.home.tabs[1];

test("a drawing that doesn't say what moves is drawn whole every time, and never clipped, saved or restored", () => {
  const made = watched();
  made.stage.feel(mood);
  made.stage.show(scene({ look: drawing({ paint: made.paint }) }));
  const drawn = made.pictures(8_000);
  assert.ok(drawn.length > wholeEvery * 2, String(drawn.length));
  for (const one of drawn) {
    assert.equal(made.part(one), false);
    assert.deepEqual(one.calls.map(([name]) => name).filter((name) => ["save", "restore", "clip", "rect", "copy", "paint"].includes(name)), ["paint"]);
    assert.deepEqual(one.calls.map(([name]) => name), drawn[0].calls.map(([name]) => name), "every picture is made of the same calls");
  }
  assert.equal(made.orbs.size, 0, "nothing is kept of what's under the ring");
  const real = watched();
  real.stage.feel(mood);
  real.stage.show(scene({ look: { ...homeLook, moves: undefined } }));
  const home = real.pictures(5_000);
  assert.ok(home.length > wholeEvery && home.every((one) => !real.part(one) && places(one, "clip").length === 0));
  assert.equal(real.orbs.size, 0);
});

test("a resting drawing that says what moves is drawn whole once, then only that part, and whole again after every so many", () => {
  const made = watched();
  /** @type {import("./wall-look-pen.js").LookFrame[]} */
  const asked = [];
  made.stage.feel(mood);
  made.stage.show(scene({ look: drawing({ paint: made.paint, moves: (f) => (asked.push(f), inner) }) }));
  const kinds = made.kinds(wholeEvery * 3 + 6);
  const runs = kinds.split("W");
  assert.equal(kinds[0], "W");
  assert.ok(runs.length >= 4, kinds);
  assert.deepEqual([...new Set(runs.slice(1, -1).map((run) => run.length))], [wholeEvery], kinds);
  assert.equal(wholeEvery, 48);
  assert.ok(asked.length > wholeEvery * 2);
  assert.ok(asked.every((f) => f.e === 1 && f.a === 1 && f.from === f.tab && f.tab === "next" && f.still === false && f.draw === full.home.tabs[0].body.draw));
  assert.ok(asked[asked.length - 1].t > asked[0].t, "with the time of the picture it's about to draw");
});

test("a part picture clips to the box, lays the ground and the drawing inside it, puts back what was under the ring and draws the ring on that", () => {
  const made = watched();
  made.stage.feel(mood);
  made.stage.show(scene({ look: drawing({ paint: made.paint, moves: () => inner }) }));
  const [first, second, third] = made.next(3);
  assert.deepEqual([made.part(first), made.part(second), made.part(third)], [false, true, true]);
  assert.deepEqual(called(first, "copy").map((one) => one.slice(2)), [[132 - orbReach, 96 - orbReach, orbReach * 2, orbReach * 2, 0, 0, orbReach * 2, orbReach * 2]]);
  assert.ok(places(first, "copy")[0] > places(first, "paint")[0], "the copy is of the finished picture");
  const [sheet] = made.orbs;
  assert.deepEqual([sheet.width, sheet.height], [orbReach * 2, orbReach * 2]);
  for (const one of [second, third]) {
    const names = one.calls.map(([name]) => name);
    const at = (/** @type {string} */ name) => names.indexOf(name);
    assert.deepEqual(called(one, "rect"), [["rect", 900, 300, 600, 400]]);
    assert.deepEqual(one.calls[at("rect") - 2], ["setTransform", 1, 0, 0, 1, 0, 0], "the box is set in the canvas's own dots");
    assert.equal(names[at("rect") - 1], "beginPath");
    assert.ok(at("save") < at("rect") && at("rect") < at("clip") && at("clip") < at("paint") && at("paint") < at("restore"));
    const ground = one.calls.findIndex(([name, what], i) => i > at("clip") && name === "drawImage" && made.sheets.includes(what) && !made.orbs.has(what));
    assert.ok(ground > at("clip") && ground < at("paint"), "the ground is laid inside the clip, under the drawing");
    const back = one.calls.findIndex(([name, what]) => name === "drawImage" && what === sheet);
    assert.ok(back > at("restore"));
    assert.deepEqual(one.calls[back], ["drawImage", sheet, 132 - orbReach, 96 - orbReach]);
    assert.deepEqual(last(one.calls.slice(0, back), "setTransform"), ["setTransform", 1, 0, 0, 1, 0, 0]);
    assert.deepEqual(last(one.calls.slice(0, back), "globalAlpha="), ["globalAlpha=", 1]);
    const rings = called(one, "arc");
    assert.deepEqual(rings.map(([, x, y, r]) => [x, y, r]), [[132, 96, 22], [132, 96, 33], [132, 96, 40]]);
    assert.ok(places(one, "arc")[0] > back && places(one, "stroke").length === 3 && places(one, "stroke")[0] > back);
    assert.equal(called(one, "copy").length, 0);
    assert.equal(names.filter((name) => name === "save").length, 1);
    assert.equal(names.filter((name) => name === "restore").length, 1);
  }
  assert.notEqual(called(second, "arc")[1][4], called(third, "arc")[1][4], "the ring has turned");
  assert.ok(second.calls.length < first.calls.length + 12);
});

test("the clip is the box rounded outwards to whole dots of the canvas, wherever the picture has been fitted", () => {
  const made = watched();
  const [s, x, y] = [1.09123, -124.9, -52.95];
  const box = /** @type {[number, number, number, number]} */ ([850.3, 250.7, 1700.2, 850.9]);
  made.stage.feel(mood);
  made.stage.fit(s, x, y);
  made.stage.show(scene({ look: drawing({ paint: made.paint, moves: () => box }) }));
  const [first, second] = made.next(2);
  assert.deepEqual([made.part(first), made.part(second)], [false, true]);
  const left = Math.floor(box[0] * s + x), top = Math.floor(box[1] * s + y);
  const [rect] = called(second, "rect");
  assert.deepEqual(rect, ["rect", left, top, Math.ceil(box[2] * s + x) - left, Math.ceil(box[3] * s + y) - top]);
  assert.deepEqual(rect, ["rect", 802, 220, 929, 656]);
  assert.ok(rect.slice(1).every(Number.isInteger));
  assert.deepEqual(second.calls[places(second, "rect")[0] - 2], ["setTransform", 1, 0, 0, 1, 0, 0]);
  assert.deepEqual(last(second.calls.slice(0, places(second, "paint")[0]), "setTransform"), ["setTransform", s, 0, 0, s, x, y], "the drawing is painted where it always is");
  const orbLeft = Math.floor((132 - orbReach) * s + x), orbTop = Math.floor((96 - orbReach) * s + y);
  const wide = Math.ceil((132 + orbReach) * s + x) - orbLeft, tall = Math.ceil((96 + orbReach) * s + y) - orbTop;
  const [sheet] = made.orbs;
  assert.deepEqual(called(first, "copy"), [["copy", sheet, orbLeft, orbTop, wide, tall, 0, 0, wide, tall]]);
  assert.deepEqual([sheet.width, sheet.height], [wide, tall]);
  assert.deepEqual(second.calls.find(([name, what]) => name === "drawImage" && what === sheet), ["drawImage", sheet, orbLeft, orbTop]);
});

test("new words, another tab, a picture that loaded late and being asked again each get a whole picture, then it's parts again", () => {
  const made = watched();
  const look = drawing({ paint: made.paint, moves: () => inner });
  const body = full.home.tabs[0].body;
  made.stage.feel(mood);
  made.stage.show(scene({ look }));
  assert.equal(made.kinds(4), "Wppp");
  made.stage.show(scene({ look }));
  assert.equal(made.kinds(3), "ppp", "the same thing shown again isn't new");
  made.stage.show(scene({ look, body: { ...body, big: "new" } }));
  assert.equal(made.kinds(3), "Wpp");
  made.stage.again();
  assert.equal(made.kinds(3), "Wpp");
  made.stage.pen.again();
  assert.equal(made.kinds(3), "Wpp");
  made.stage.fresh();
  assert.equal(made.kinds(3), "Wpp");
  made.stage.show(scene({ look, pick: "one" }));
  assert.equal(made.kinds(3), "Wpp");
  made.stage.show(scene({ look: { ...look } }));
  assert.equal(made.kinds(3), "Wpp", "another drawing for the same page");
});

test("all through a change to another tab every picture is whole, and parts only begin once it's over", () => {
  const made = watched();
  const look = drawing({ paint: made.paint, moves: () => inner });
  made.stage.feel(mood);
  made.stage.show(scene({ look }));
  assert.equal(made.kinds(4), "Wppp");
  made.stage.show(scene({ look, tab: other.id, body: other.body }));
  const during = made.pictures(changeMs);
  assert.equal(made.stage.changing(), true);
  assert.ok(during.length > 30, String(during.length));
  assert.ok(during.every((one) => !made.part(one) && called(one, "copy").length === 0 && places(one, "clip").length === 0), "nothing under the ring is kept from a picture that's half way");
  const after = made.next(6);
  assert.equal(made.stage.changing(), false);
  assert.equal(after.map((one) => (made.part(one) ? "p" : "W")).join("").replace(/^W+/, "W"), `W${"p".repeat(after.filter(made.part).length)}`);
  assert.ok(after.filter(made.part).length >= 3);
  assert.equal(called(after.filter((one) => !made.part(one)).at(-1) ?? after[0], "copy").length, 1);
});

test("a flip to the other side is whole all the way too", () => {
  const made = watched();
  const look = drawing({ paint: made.paint, moves: () => inner });
  made.stage.feel(mood);
  made.stage.show(scene({ look }));
  made.kinds(4);
  made.stage.show(scene({ look, flip: true }));
  assert.match(made.said(made.pictures(changeMs)), /^W+$/);
  assert.match(made.kinds(6), /^W+p+$/);
});

test("fitted to another size, dimmed, or with the ring moved, the next picture is whole and what's under the ring is kept afresh from it", () => {
  const made = watched();
  const look = drawing({ paint: made.paint, moves: () => inner });
  const orb = /** @type {[number, number]} */ ([193, 123]);
  made.stage.feel(mood);
  made.stage.show(scene({ look }));
  assert.equal(made.kinds(3), "Wpp");
  /** @param {() => void} change @param {[number, number]} at @param {number[]} fitted */
  const after = (change, at, fitted) => {
    change();
    const [first, second] = made.next(2);
    assert.deepEqual([made.part(first), made.part(second)], [false, true]);
    const [s, x, y] = fitted;
    const left = Math.floor((at[0] - orbReach) * s + x), top = Math.floor((at[1] - orbReach) * s + y);
    const wide = Math.ceil((at[0] + orbReach) * s + x) - left, tall = Math.ceil((at[1] + orbReach) * s + y) - top;
    const [copy] = called(first, "copy");
    assert.deepEqual(copy.slice(2), [left, top, wide, tall, 0, 0, wide, tall]);
    assert.deepEqual([copy[1].width, copy[1].height], [wide, tall]);
    assert.ok(places(first, "copy")[0] > places(first, "paint")[0]);
    assert.deepEqual(second.calls.filter(([name, what]) => name === "drawImage" && made.orbs.has(what)), [["drawImage", copy[1], left, top]]);
    return { first, second };
  };
  after(() => made.stage.feel({ ...mood, orb }), orb, [1, 0, 0]);
  after(() => made.stage.fit(1.5, -300, -200), orb, [1.5, -300, -200]);
  assert.ok(made.orbs.size >= 2, "a square of another size is a new sheet");
  const dimmed = after(() => made.stage.feel({ ...mood, orb, dim: true }), orb, [1.5, -300, -200]);
  const dark = dimmed.second.calls.findIndex(([name, value]) => name === "fillStyle=" && value === "#040409");
  assert.ok(dark > places(dimmed.second, "paint")[0] && dark < places(dimmed.second, "restore")[0], "a dimmed wall is dimmed inside the part too");
  assert.equal(dimmed.second.calls[dark + 1][0], "fillRect");
  after(() => made.stage.feel({ ...mood, orb, awake: false }), orb, [1.5, -300, -200]);
  after(() => made.stage.fit(1, 0, 0), orb, [1, 0, 0]);
  made.stage.fit(1, 0, 0);
  assert.match(made.kinds(3), /^p+$/, "fitted where it already is, nothing's owed");
});

test("a box of nothing draws only the ring: the drawing isn't painted at all between whole pictures", () => {
  const made = watched();
  let spots = 0;
  made.stage.feel(mood);
  made.stage.show(scene({ look: drawing({ paint: made.paint, moves: () => [0, 0, 0, 0], spots: () => (spots++, [{ key: "one", box: [900, 300, 1000, 400], tab: "one" }]) }) }));
  const drawn = made.next(wholeEvery + 2);
  const parts = drawn.filter(made.part);
  assert.equal(parts.length, wholeEvery);
  assert.equal(drawn.filter((one) => places(one, "paint").length > 0).length, drawn.length - parts.length, "painted only in the whole ones");
  for (const one of parts) {
    assert.deepEqual(one.calls.map(([name]) => name).filter((name) => ["save", "restore", "clip", "rect", "paint", "fillRect"].includes(name)), []);
    assert.equal(called(one, "drawImage").filter(([, what]) => made.orbs.has(what)).length, 1);
    assert.deepEqual(called(one, "arc").map(([, , , r]) => r), [22, 33, 40]);
  }
  assert.equal(new Set(parts.map((one) => called(one, "arc")[1][4])).size, parts.length, "the ring turns in every one");
  assert.equal(spots, drawn.length, "and what can be pressed is still asked for");
  assert.equal(made.stage.spots().length, 1);
  for (const empty of [[500, 300, 500, 700], [500, 300, 900, 300], [900, 300, 500, 700]]) {
    const thin = watched();
    thin.stage.feel(mood);
    thin.stage.show(scene({ look: drawing({ paint: thin.paint, moves: () => /** @type {any} */ (empty) }) }));
    const [, second] = thin.next(2);
    assert.deepEqual([thin.part(second), places(second, "paint").length, places(second, "clip").length], [true, 0, 0], String(empty));
  }
});

test("a box that reaches the ring's square is drawn whole, and one that only meets its edge isn't", () => {
  const orb = /** @type {[number, number]} */ ([193, 123]);
  /** @param {number[]} box @param {[number, number]} [at] */
  const kinds = (box, at) => {
    const made = watched();
    made.stage.feel(at === undefined ? mood : { ...mood, orb: at });
    made.stage.show(scene({ look: drawing({ paint: made.paint, moves: () => /** @type {any} */ (box) }) }));
    return made.kinds(4);
  };
  assert.equal(orbReach, 96);
  assert.equal(kinds([132 + orbReach, 0, 600, 400]), "Wppp");
  assert.equal(kinds([132 + orbReach - 1, 0, 600, 400]), "WWWW");
  assert.equal(kinds([0, 96 + orbReach, 600, 400]), "Wppp");
  assert.equal(kinds([0, 96 + orbReach - 1, 600, 400]), "WWWW");
  assert.equal(kinds([0, 0, 1920, 1080]), "WWWW");
  assert.equal(kinds([100, 50, 140, 90]), "WWWW", "one wholly inside the square");
  assert.equal(kinds([193 + orbReach, 0, 600, 400], orb), "Wppp");
  assert.equal(kinds([193 + orbReach - 0.5, 0, 600, 400], orb), "WWWW");
  assert.equal(kinds([132 + orbReach, 0, 600, 400], orb), "WWWW", "the square goes where the ring is");
  assert.equal(kinds([0, 123 + orbReach, 600, 400], orb), "Wppp");
  assert.equal(kinds([0, 0, 193 - orbReach, 400], orb), "Wppp");
  assert.equal(kinds([0, 0, 193 - orbReach + 1, 400], orb), "WWWW");
  assert.equal(kinds([0, 0, 600, 123 - orbReach], orb), "Wppp");
  assert.equal(kinds([0, 0, 600, 123 - orbReach + 1], orb), "WWWW");
});

test("a drawing that can't say where it moves, or breaks saying so, or can't be drawn, gets whole pictures", () => {
  /** @param {Partial<import("./wall-look-pen.js").Look>} more @param {Partial<Scene>} [given] */
  const kinds = (more, given = {}) => {
    const made = watched();
    made.stage.feel(mood);
    made.stage.show(scene({ look: drawing({ paint: made.paint, ...more }), ...given }));
    return { kinds: made.kinds(5), made };
  };
  const none = kinds({ moves: () => null });
  assert.equal(none.kinds, "WWWWW");
  assert.equal(none.made.orbs.size, 0, "nothing is kept under the ring when no part picture can follow");
  const close = kinds({ moves: () => [0, 0, 400, 400] });
  assert.equal(close.kinds, "WWWWW");
  assert.equal(close.made.orbs.size, 0, "nor when the part would reach the ring");
  assert.equal(kinds({ moves: () => { throw new Error("no"); } }).kinds, "WWWWW");
  assert.equal(kinds({ moves: () => inner, fits: () => false }).kinds, "WWWWW");
  assert.equal(kinds({ moves: () => inner, paint: () => { throw new Error("no"); } }).kinds, "WWWWW");
  assert.equal(kinds({ moves: () => inner }, { body: { ...full.home.tabs[0].body, state: "failed" } }).kinds, "WWWWW");
  let painted = 0;
  const sometimes = kinds({ moves: () => (painted % 2 === 0 ? null : inner), paint: () => { painted += 1; } });
  assert.equal(sometimes.kinds, "WpWpW", "asked afresh for every picture");
  let good = true;
  const breaks = watched();
  breaks.stage.feel(mood);
  breaks.stage.show(scene({ look: drawing({ moves: () => inner, paint: () => { if (!good) throw new Error("no"); } }) }));
  assert.equal(breaks.kinds(3), "Wpp");
  good = false;
  assert.match(breaks.kinds(4), /^pW+$/, "one that breaks in a part picture is whole from the next");
});

test("still, turning by hand or gliding round, every picture is whole", () => {
  const made = watched();
  const look = drawing({ paint: made.paint, moves: () => inner });
  made.stage.feel(mood);
  made.stage.show(scene({ look }));
  assert.equal(made.kinds(3), "Wpp");
  made.stage.feel({ ...mood, spin: 1 });
  const gliding = made.pictures(600);
  assert.ok(gliding.length > 8 && gliding.every((one) => !made.part(one)), "while it glides round");
  assert.ok(gliding.slice(0, 8).every((one) => called(one, "copy").length === 0));
  assert.match(made.said(made.pictures(3_000)), /^W+p+$/, "and parts again once it's there");
  made.stage.feel({ ...mood, spin: 1, still: true });
  assert.equal(made.said(made.pictures(1_000)), "W");
  const slow = watched({}, 3);
  slow.stage.feel(mood);
  slow.stage.show(scene({ look }));
  assert.equal(slow.said(slow.pictures(1_000)), "W");
  assert.equal(slow.orbs.size, 0, "a still picture keeps nothing");
});

test("what was kept under the ring at one step of grains is never put back at another", () => {
  const made = watched({}, 1);
  made.stage.feel(mood);
  made.stage.show(scene({ look: drawing({ paint: made.paint, moves: () => inner }) }));
  assert.equal(made.kinds(4), "Wppp", "with thinner grains it's still drawn in parts");
  assert.equal(made.stage.pen.grains, 0.4);
  made.clock.pass(16);
  made.clock.move(stepKeptMs);
  const [first, second] = made.next(2);
  assert.deepEqual([made.stage.step(), made.stage.pen.grains], [0, 1]);
  assert.deepEqual([made.part(first), made.part(second)], [false, true], "the first picture with all its grains back is whole");
  assert.equal(called(first, "copy").length, 1);
});

test("a screen that's stepped down for being slow gets a whole picture at each step", () => {
  /** @type {number[]} */
  const steps = [];
  /** @type {any} */
  const rig = {};
  const made = watched({ stepped: (step) => void steps.push(step) });
  rig.clock = made.clock;
  made.stage.feel(mood);
  made.stage.show(scene({ look: drawing({ paint: () => { made.paint(); rig.clock.move(90); }, moves: () => inner }) }));
  let kinds = "";
  let owed = false;
  while (steps.length < 2 && made.clock.now() < 1_000_000 + 120_000) {
    const before = steps.length;
    const [one] = made.pictures(16);
    if (one === undefined) continue;
    if (owed) assert.equal(made.part(one), false, `the picture after step ${steps.at(-1)}`);
    owed = steps.length > before;
    kinds += made.part(one) ? "p" : "W";
  }
  assert.equal(made.said(made.next(1)), "W");
  assert.deepEqual(steps, [1, 2]);
  assert.ok(kinds.includes("p"));
});

test("drawing in parts doesn't change how often it draws: the same pictures at rest and through a change as a drawing drawn whole", () => {
  /** @param {Partial<import("./wall-look-pen.js").Look>} more */
  const run = (more) => {
    const made = watched();
    const look = drawing({ paint: made.paint, ...more });
    made.stage.show(scene({ look }));
    const rest = made.pictures(8_000);
    made.stage.show(scene({ look, tab: other.id, body: other.body }));
    const change = made.pictures(changeMs - 64);
    const after = made.pictures(4_000);
    return { rest, change, after, made };
  };
  const whole = run({});
  const parts = run({ moves: () => inner });
  const none = run({ moves: () => [0, 0, 0, 0] });
  assert.ok(parts.rest.some(parts.made.part) && none.rest.some(none.made.part) && !whole.rest.some(whole.made.part));
  for (const one of [parts, none]) {
    assert.deepEqual(one.rest.map((each) => each.at), whole.rest.map((each) => each.at));
    assert.deepEqual(one.change.map((each) => each.at), whole.change.map((each) => each.at));
    assert.deepEqual(one.after.map((each) => each.at), whole.after.map((each) => each.at));
  }
  assert.deepEqual(gaps(parts.rest), [64], "one every 62 ms, on the next frame");
  assert.deepEqual(gaps(parts.change), [32], "and every 31 ms through a change");
  assert.equal(parts.rest.length, 125);
  assert.equal(parts.change.length, 39);
});
