// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { build } from "esbuild";
import { standInCanvas, handClock } from "./wall-look-canvas-rig.js";
import * as fixtures from "./wall-look-fixtures/bench-live.js";
import { drawn, onTop, outsideArea } from "./wall-look-fixtures/drawn.js";
import { Pen } from "./wall-look-pen.js";
import { createStage } from "./wall-look-stage.js";
import { isLookPage } from "./wall-look.js";

const here = new URL(".", import.meta.url).pathname;
const made = await build({ stdin: { contents: ["look", "live", "marks", "need", "build", "strip"].map((name) => `export * from "./src/bench/${name}.js";`).join("\n") + '\nexport { catalogue, kinds, readCircuit } from "./src/circuits/model.js";', resolveDir: here, loader: "ts" }, bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: here });
/** @type {any} */
const lib = await import(`data:text/javascript;base64,${Buffer.from(made.outputFiles[0].text).toString("base64")}`);
if (!("Path2D" in globalThis)) Object.assign(globalThis, { Path2D: class { arc() {} } });

/** @type {[string, any][]} */
const pages = Object.entries(fixtures).filter(([, page]) => /** @type {any} */ (page)?.kind === "look");
const bodyOf = (/** @type {any} */ page) => page.tabs.find((/** @type {any} */ tab) => tab.id === "bench").body;
const wide = (/** @type {string} */ words, /** @type {number} */ size) => words.length * size * 0.56;
const room = /** @type {const} */ ([716, 190, 1808, 660]);
const area = /** @type {const} */ ([708, 184, 1816, 668]);
const none = { lit: { parts: [], joins: [] }, ends: null };
const quiet = { kind: "wire", mark: null, saw: null };
const settle = async () => {
  for (let one = 0; one < 12; one += 1) await Promise.resolve();
};

/** @param {any} circuit @param {any} draw @param {any} build @param {any} [live] */
function marked(circuit, draw, build, live = circuit.board === "full" ? fixtures.fullLive : fixtures.halfLive) {
  const target = lib.targetOf(circuit, draw, build.mark);
  const view = lib.viewOf(live.board, lib.spotsOf(target.holes, live), room);
  return { view, target, marks: lib.marksFor(circuit, draw, build, live, view, area, wide) };
}
const wire = (/** @type {string} */ id, /** @type {any} */ ends = null) => ({ lit: { parts: [], joins: [id] }, ends });
const part = (/** @type {string} */ id) => ({ lit: { parts: [id], joins: [] }, ends: null });
/** @param {any} view @param {any} at */
const spotOf = (view, at) => [(at.x - view.box[0]) / view.unit + view.x, (at.y - view.box[1]) / view.unit - 1.3].map((one) => Math.round(one * 1000) / 1000);

/** @param {any[]} pills @param {any[]} rings @param {number} radius @param {string} about */
function clear(pills, rings, radius, about) {
  pills.forEach((one, index) => {
    assert.ok(one.x - one.wide / 2 >= area[0] && one.x + one.wide / 2 <= area[2] && one.y - one.tall / 2 >= area[1] && one.y + one.tall / 2 <= area[3], `${about}: ${one.tag} is off the drawing`);
    for (const two of pills.slice(index + 1)) assert.ok(Math.abs(one.x - two.x) >= (one.wide + two.wide) / 2 || Math.abs(one.y - two.y) >= one.tall, `${about}: ${one.tag} is on ${two.tag}`);
    for (const ring of rings) assert.ok(Math.hypot(Math.max(0, Math.abs(ring.x - one.x) - one.wide / 2), Math.max(0, Math.abs(ring.y - one.y) - one.tall / 2)) >= radius, `${about}: ${one.tag} covers the ring at ${ring.hole}`);
  });
}

test("what the hub sends for a build is taken only in its shape, and anything else leaves the page as it was", () => {
  const good = { kind: "wire", need: { kind: "wire", name: "a blue wire", look: "Any length that reaches.", colour: "blue" }, mark: { holes: ["c14", "h20"], wire: { from: "c14", to: "h20", colour: "blue" }, part: null }, live: { board: "half", rails: { top: { x: 0.1, y: -0.2 }, bottom: null }, at: 1_766_640_000_000 }, note: null, saw: null };
  const lost = { kind: "part", need: { kind: "resistor", name: "a 330 Ω resistor", look: "Orange, orange, brown, then gold.", value: 330, bands: ["orange", "orange", "brown", "gold"] }, mark: { holes: ["b5", "b9"], wire: null, part: "r1" }, live: null, note: "lost", saw: null };
  const read = (/** @type {unknown} */ build, thing = "circuit") => lib.buildOf({ thing, build });
  for (const one of [good, lost]) assert.equal(read(one), one);
  assert.equal(read(good, "pc"), null, "a PC's own build is never read as one");
  const far = "x".repeat(161);
  assert.notEqual(lib.buildOf({ thing: "circuit", build: { ...good, saw: { kind: "stop", say: "Stop, take the power off.", hole: null, want: null } } }), null);
  for (const wrong of [undefined, null, [], {}, { ...good, kind: "solder" }, { ...good, saw: { kind: "halt", say: "Stop.", hole: null, want: null } }, { ...good, need: { ...good.need, kind: "kettle" } }, { ...good, need: { ...good.need, look: far } }, { ...good, need: { ...good.need, name: "x".repeat(61) } }, { ...good, need: { ...good.need, colour: "beige" } }, { ...good, mark: { ...good.mark, holes: ["k4"] } }, { ...good, mark: { ...good.mark, wire: { from: "c14", to: "z9", colour: "blue" } } }, { ...good, live: { ...good.live, board: "tiny" } }, { ...good, live: { ...good.live, rails: { top: { x: 9, y: 0 }, bottom: null } } }, { ...good, note: "asleep" }, { ...good, saw: { kind: "ticked", say: far, hole: null, want: null } }]) assert.equal(read(wrong), null, JSON.stringify(wrong)?.slice(0, 80));
  const page = structuredClone(fixtures.wireDrawn);
  bodyOf(page).draw.build = { kind: "wire" };
  assert.equal(lib.look.fits("bench", bodyOf(page).draw), true, "the drawing is still drawn");
  assert.ok(!drawn(lib.look, page, "bench").words.includes("Pick up"));
});

test("a wire's rings are on its two holes, its line stops short of them, and a rail's ring is where this board's own rails are", () => {
  const { view, marks } = marked(fixtures.lampBoard, wire("w2"), quiet);
  assert.deepEqual(marks.rings.map((/** @type {any} */ ring) => [ring.hole, ...spotOf(view, ring)]), [["c9", 8, 12], ["c12", 11, 12]]);
  assert.equal(marks.line.colour, "blue");
  for (const ring of marks.rings) for (const at of marks.line.path) assert.ok(Math.hypot(at.x - ring.x, at.y - ring.y) >= marks.radius, "the hole can be seen");
  const shifted = { board: "half", rails: { top: { x: 0.25, y: -0.5 }, bottom: { x: -0.25, y: 0.5 } }, at: 1 };
  const low = marked(fixtures.lampBoard, wire("w3"), quiet, shifted);
  assert.deepEqual(low.marks.rings.map((/** @type {any} */ ring) => [ring.hole, ...spotOf(low.view, ring)]), [["a13", 12, 14], ["tn20", 18.75, 16.5]]);
  const hidden = marked(fixtures.lampBoard, wire("w3"), quiet, { ...shifted, rails: { ...shifted.rails, bottom: null } });
  assert.deepEqual([hidden.marks.rings.map((/** @type {any} */ ring) => ring.hole), hidden.marks.line], [["a13"], null], "never a ring on a rail he can't see");
  const off = marked({ ...fixtures.lampBoard, parts: [], wires: [] }, none, { ...quiet, mark: { holes: ["a40", "a44"], wire: null, part: null } });
  assert.deepEqual([off.marks.rings, off.marks.pills], [[], []], "nor on a hole this board hasn't got");
});

test("a wire he asked to be shown wins over the step's own holes, and with nothing lit the step's are used", () => {
  const mark = { holes: ["b5", "b9"], wire: null, part: "r1" };
  assert.deepEqual(lib.targetOf(fixtures.lampBoard, wire("w4"), mark).holes, ["j3", "a22"]);
  assert.deepEqual(lib.targetOf(fixtures.lampBoard, none, mark).holes, ["b5", "b9"]);
  assert.deepEqual(lib.targetOf(null, none, { holes: [], wire: { from: "a1", to: "a9", colour: "red" }, part: null }).holes, ["a1", "a9"]);
  assert.deepEqual(lib.targetOf(fixtures.lampBoard, none, null).holes, []);
});

test("legs that matter are named beside their holes, and a rail is called a rail", () => {
  const names = (/** @type {any} */ circuit, /** @type {any} */ draw, /** @type {any} */ build = quiet) => marked(circuit, draw, build).marks.pills.map((/** @type {any} */ pill) => `${pill.tag} ${pill.word}`.trim()).sort();
  assert.deepEqual(names(fixtures.lampBoard, part("led1")), ["e12 long leg", "e13 short leg"]);
  assert.deepEqual(names(fixtures.lampBoard, part("r1")), ["b5", "b9"]);
  assert.deepEqual(names(fixtures.roomBoard, part("sht1")), ["a30 VIN", "a34 SDA"]);
  assert.deepEqual(names(fixtures.roomBoard, wire("w1", ["Pin 36", "+ rail"])), ["+ rail", "j5 Pin 36"]);
  assert.deepEqual(names(fixtures.padBoard, part("kp1")), ["b1 R1", "b10 C4", "b2 R2", "b4 R3", "b5 R4", "b6 C1", "b7 C2", "b9 C3"], "each of a keypad's leads has its hole");
  assert.deepEqual(names(fixtures.lampBoard, none, { kind: "check", mark: { holes: ["tp10", "tn10"], wire: null, part: null }, saw: null }), ["+ rail red probe", "− rail black probe"]);
});

test("the names never cover each other or a ring, for every part there is, anywhere on either board", () => {
  for (const board of ["half", "full"]) for (const kind of lib.kinds) {
    if (kind === "pico") continue;
    const entry = lib.catalogue[kind];
    for (const from of [1, 9, (board === "half" ? 30 : 63) - entry.legs.length - 4]) for (const row of ["a", "e", "j"]) {
      if (from < 1) continue;
      const at = kind === "button" ? [`e${from}`, `e${from + 2}`, `f${from}`, `f${from + 2}`] : entry.footprint === "flex" ? [`${row}${from}`, `${row}${from + 3}`] : entry.legs.map((/** @type {string} */ _, /** @type {number} */ i) => `${row}${from + i}`);
      const id = `${entry.prefix}1`;
      const { marks } = marked({ v: 1, board, parts: [{ id, kind, at, ...entry.defaults }], wires: [], code: "" }, part(id), { ...quiet, kind: "part" });
      const about = `${kind} at ${at[0]} on a ${board} board`;
      assert.equal(marks.rings.length, at.length, about);
      assert.ok(marks.pills.length >= Math.min(2, at.length), about);
      if (entry.footprint === "lead" && at.length <= 8) assert.equal(marks.pills.length, at.length, `${about}: every lead has its name`);
      clear(marks.pills, marks.rings, marks.radius, about);
    }
  }
  for (const [from, to] of [["a1", "a2"], ["a1", "j30"], ["tp1", "bn30"], ["e15", "f15"], ["j1", "bp1"], ["a30", "tn30"]]) {
    const { marks } = marked({ v: 1, board: "half", parts: [], wires: [{ id: "w1", from, to, colour: "white" }], code: "" }, wire("w1", ["Temperature sensor", "Pin 40"]), quiet);
    assert.equal(marks.pills.length, 2, `${from} to ${to}`);
    clear(marks.pills, marks.rings, marks.radius, `${from} to ${to}`);
  }
});

test("a Pico is one box over its forty holes with pin 1 ringed and its USB end marked, whichever way it sits", () => {
  const { view, marks } = marked(fixtures.roomBoard, part("pico1"), { ...quiet, kind: "part" });
  assert.deepEqual([marks.rings.map((/** @type {any} */ ring) => ring.hole), marks.body.usb, marks.pills[0].word], [["c1"], "left", "pin 1"]);
  const [x, y, X, Y] = marks.body.box;
  const [left, right] = [spotOf(view, { x, y }), spotOf(view, { x: X, y: Y })];
  assert.ok(left[0] < 0 && right[0] > 19 && left[1] < 5 && right[1] > 12);
  const pico = /** @type {any} */ (fixtures.roomBoard.parts[0]);
  const round = { ...fixtures.roomBoard, parts: [{ ...pico, at: [...pico.at.slice(20), ...pico.at.slice(0, 20)] }] };
  assert.equal(marked(round, part("pico1"), quiet).marks.body.usb, "right");
});

test("a wrong end is crossed where it is and ringed where it goes, with no line, and the other end is faint", () => {
  const saw = { kind: "wrong", say: "Example.", hole: "c13", want: "c12" };
  const { marks } = marked(fixtures.lampBoard, wire("w2"), { ...quiet, saw });
  assert.deepEqual(marks.rings.map((/** @type {any} */ ring) => [ring.hole, ring.tone]), [["c9", "faint"], ["c12", "want"], ["c13", "cross"]]);
  assert.deepEqual([marks.line, marks.pills.map((/** @type {any} */ pill) => `${pill.tag} ${pill.word}`.trim())], [null, ["c12 goes here", "c13"]]);
  clear(marks.pills, marks.rings, marks.radius, "a wrong end");
  assert.deepEqual(marked(fixtures.lampBoard, wire("w2"), { ...quiet, saw: { ...saw, hole: null } }).marks.rings.map((/** @type {any} */ ring) => ring.tone), ["faint", "want"]);
  assert.notEqual(marked(fixtures.lampBoard, wire("w2"), { ...quiet, saw: { kind: "ticked", say: "Example.", hole: null, want: null } }).marks.line, null, "a tick is about the step before, so this one's rings stay");
});

test("a full board is shown near enough to read with the step's holes in it, stays put when it can, and whole when the step needs all of it", () => {
  const near = lib.viewOf("full", [{ x: 29, y: 14 }, { x: 33, y: 14 }], room);
  assert.ok(near.x <= 27 && near.x + near.wide >= 35 && near.wide < 50 && near.box[2] - near.box[0] > 1_080);
  assert.equal(lib.viewOf("full", [{ x: 25, y: 14 }], room, near).x, near.x, "it doesn't slide for a hole that's already in view");
  assert.notEqual(lib.viewOf("full", [{ x: 60, y: 14 }], room, near).x, near.x);
  for (const spots of [[], [{ x: 1, y: 13 }, { x: 59, y: 13 }]]) assert.deepEqual([lib.viewOf("full", spots, room).x, lib.viewOf("full", spots, room).wide], [-2, 66]);
  const half = lib.viewOf("half", [{ x: 3, y: 3 }], room);
  assert.deepEqual([half.x, half.wide], [-2, 33]);
  for (const view of [near, half]) assert.ok(view.box[0] >= room[0] - 0.01 && view.box[2] <= room[2] + 0.01 && view.box[1] >= room[1] - 0.01 && view.box[3] <= room[3] + 0.01);
});

test("a white wire and a black one are outlined dark, then white, before their own colour, so either shows on any board", () => {
  for (const [page, hue] of /** @type {[any, string][]} */ ([[fixtures.whiteLive, "#EEF1F4"], [fixtures.blackLive, "#262A30"]])) {
    const { pen, lines } = paintedLive(page);
    const strokes = lines.filter((one) => one.points > 12);
    const at = strokes.findIndex((one) => one.c === hue);
    assert.ok(at >= 2, hue);
    assert.deepEqual(strokes.slice(at - 2, at + 1).map((one) => one.c), ["#0B0E12", "#FFFFFF", hue]);
    assert.ok(strokes[at - 2].w > strokes[at - 1].w && strokes[at - 1].w > strokes[at].w);
    pen.fresh();
  }
});

/** @param {any} page @param {{ still?: boolean, board?: string, shot?: any }} [more] */
function paintedLive(page, more = {}) {
  const { context, calls, texts } = standInCanvas();
  const pen = new Pen(context, () => /** @type {any} */ ({ width: 1920, height: 1080, getContext: () => context }));
  const body = bodyOf(page);
  const full = body.draw.build.live?.board === "full";
  /** @type {any} */
  const shot = more.shot ?? { src: "", naturalWidth: full ? 1320 : 1188, naturalHeight: full ? 420 : 756, decode: () => ({ then: (/** @type {() => void} */ good) => good() }) };
  /** @type {(() => void)[]} */
  const waits = [];
  lib.liveSeams({ shot: () => shot, now: () => 0, later: (/** @type {() => void} */ run, /** @type {number} */ ms) => ms === 0 ? void run() : void waits.push(run), unlater: () => undefined });
  lib.forgetStrip();
  pen.up = () => ({ draw: body.draw, guest: page.guest, still: true });
  /** @type {{ c: string, w: number, points: number }[]} */
  const lines = [];
  const line = pen.line.bind(pen);
  pen.line = (q, c, w, a, o) => {
    lines.push({ c, w, points: q.length });
    line(q, c, w, a, o);
  };
  const f = { t: 6, tab: "bench", from: "bench", e: 1, a: 1, draw: body.draw, draws: {}, body, page, flip: false, pick: null, still: more.still ?? true, spin: 0, look: null };
  lib.look.paint(pen, f);
  lib.look.paint(pen, f);
  return { pen, f, calls, texts, lines, shot, kept: lib.liveKept() };
}

test("every made-up build is one the wall takes and draws without a fault, with nothing to read under 28, off the drawing or on something else", () => {
  for (const [name, page] of pages) {
    assert.equal(isLookPage(page), true, name);
    assert.equal(lib.look.fits("bench", bodyOf(page).draw), true, name);
    assert.notEqual(lib.buildOf(bodyOf(page).draw), null, name);
    for (const still of [true, false]) {
      lib.liveSeams({});
      lib.forgetStrip();
      const { written } = drawn(lib.look, page, "bench", { still });
      assert.deepEqual(outsideArea(written), [], name);
      if (still) assert.deepEqual(onTop(written.filter((one) => !Object.values(bodyOf(page).draw.names).includes(one.words))), [], name);
      for (const one of written) assert.ok(one.box[3] - one.box[1] >= 28, `${name}: ${one.words}`);
    }
    if (bodyOf(page).draw.build.live !== null && !page.guest) assert.equal(paintedLive(page).kept.share, 1, name);
  }
});

test("with the camera on his own board is up in place of the drawing, and guests never see it whatever the page says", () => {
  const live = paintedLive(fixtures.wireLive);
  assert.deepEqual([live.kept.shot, live.kept.share, live.kept.settled, live.shot.src.replace(/\d+$/, "")], [true, 1, true, "/api/benchcam/frame?t="]);
  assert.ok(live.texts.includes("c9") && live.texts.includes("Blue wire"));
  const guest = paintedLive(fixtures.guestLive);
  assert.deepEqual([guest.kept, guest.shot.src], [{ on: false, shot: false, asking: false, share: 0, settled: false }, ""]);
  const parts = structuredClone(fixtures.wireLive);
  bodyOf(parts).draw.apart = true;
  assert.equal(paintedLive(parts).shot.src, "", "nor while the parts are laid out");
  const odd = paintedLive(fixtures.wireLive, { shot: { src: "", naturalWidth: 1320, naturalHeight: 420, decode: () => ({ then: (/** @type {() => void} */ good) => good() }) } });
  assert.equal(odd.kept.share, 0, "a picture of the other board isn't drawn on: every ring would be out");
});

/** @param {any} page */
function onStage(page) {
  const { context, calls, texts } = standInCanvas();
  const clock = handClock();
  let seen = true;
  /** @type {{ shot: any, good: () => void, bad: () => void, at: number }[]} */
  const shots = [];
  const stage = createStage(context, { now: clock.now, ask: clock.ask, cancel: clock.cancel, makeCanvas: () => /** @type {any} */ ({ width: 1920, height: 1080, getContext: () => context }), visible: () => seen, later: clock.later, unlater: clock.unlater });
  lib.liveSeams({
    now: clock.now,
    later: clock.later,
    unlater: clock.unlater,
    shot: () => {
      const full = bodyOf(page).draw.build.live?.board === "full";
      const shot = { src: "", naturalWidth: full ? 1320 : 1188, naturalHeight: full ? 420 : 756, decode: () => new Promise((good, bad) => shots.push({ shot, good: () => good(undefined), bad: () => bad(new Error("none")), at: clock.now() })) };
      return shot;
    },
  });
  const show = (/** @type {any} */ next, draw = bodyOf(next)?.draw) => stage.show({ key: "bench", page: next, tab: "bench", body: { ...bodyOf(next), draw }, look: lib.look, flip: false, pick: null });
  /** @param {number} ms @param {"good" | "bad" | null} [how] */
  const pass = async (ms, how = "good") => {
    for (let gone = 0; gone < ms; gone += 16) {
      clock.pass(16);
      if (how !== null) for (const one of shots) one[how]();
      await settle();
    }
  };
  return { stage, clock, calls, texts, shots, show, pass, hide: (/** @type {boolean} */ on) => void (seen = !on) };
}

test("pictures are asked for one at a time, about four a second, and half as often when the wall is still", async () => {
  const rig = onStage(fixtures.wireLive);
  rig.show(fixtures.wireLive);
  await rig.pass(3_000, null);
  assert.equal(rig.shots.length, 1, "the next isn't asked for until this one's here");
  await rig.pass(2_000);
  const before = rig.shots.length;
  await rig.pass(4_000);
  assert.ok(Math.abs(rig.shots.length - before - 15) <= 2, `${rig.shots.length - before} in four seconds`);
  rig.stage.feel({ still: true, dim: false, awake: true });
  await rig.pass(1_000);
  const slower = rig.shots.length;
  await rig.pass(4_000);
  assert.ok(Math.abs(rig.shots.length - slower - 8) <= 1, `${rig.shots.length - slower} in four seconds`);
  assert.equal(new Set(rig.shots.map((one) => one.shot.src)).size, rig.shots.length, "each has an address of its own");
});

test("when pictures stop it asks less and less often, takes the last one down within three seconds, and says one quiet thing over the drawing", async () => {
  const rig = onStage(fixtures.wireLive);
  rig.show(fixtures.wireLive);
  await rig.pass(3_000);
  assert.deepEqual([lib.liveKept().shot, lib.liveKept().share], [true, 1]);
  const last = rig.shots.length;
  await rig.pass(3_100, "bad");
  assert.deepEqual([lib.liveKept().shot, lib.liveKept().share], [false, 0]);
  await rig.pass(12_000, "bad");
  const gaps = rig.shots.slice(last).map((one, index, all) => (index === 0 ? 0 : one.at - all[index - 1].at)).slice(1);
  for (const [index, ms] of [500, 1_000, 2_000, 4_000].entries()) assert.ok(Math.abs(gaps[index] - ms) < 60, `${gaps[index]}, not ${ms}`);
  assert.ok(rig.texts.slice(-40).includes(lib.noPicture));
  await rig.pass(6_000);
  assert.equal(lib.liveKept().share, 1, "and it comes back by itself");
});

test("nothing is asked for once the page has gone, is hidden, or is a guest's, and the last picture isn't kept", async () => {
  for (const leave of ["gone", "hidden", "guest", "blank"]) {
    const rig = onStage(fixtures.wireLive);
    rig.show(fixtures.wireLive);
    await rig.pass(2_000);
    assert.equal(lib.liveKept().on, true, leave);
    const asked = rig.shots.length;
    if (leave === "gone") rig.stage.show({ key: "home", page: /** @type {any} */ ({ ...fixtures.wireLive, id: "home" }), tab: "bench", body: { ...bodyOf(fixtures.wireLive), draw: null }, look: null, flip: false, pick: null });
    if (leave === "hidden") rig.hide(true);
    if (leave === "guest") rig.show(fixtures.guestLive);
    if (leave === "blank") rig.stage.blank();
    await rig.pass(4_300);
    assert.equal(rig.shots.length, asked, leave);
    assert.deepEqual([lib.liveKept().on, lib.liveKept().shot], [false, false], leave);
  }
});

test("at rest a new picture is only his board drawn again, never the whole page, and it waits its turn during a change", async () => {
  const rig = onStage(fixtures.wireLive);
  rig.show(fixtures.wireLive);
  await rig.pass(4_000);
  assert.equal(lib.liveKept().settled, true);
  const before = { ...rig.calls };
  const shots = rig.shots.length;
  await rig.pass(2_000);
  const pictures = rig.shots.length - shots;
  assert.ok(pictures >= 7);
  assert.equal(rig.calls.drawImage - before.drawImage, pictures * 2, "the picture, and the marks over it");
  assert.equal(rig.calls.fillText, before.fillText, "and not a word written again");
  rig.show(fixtures.resistorLive);
  await rig.pass(200);
  assert.ok(rig.calls.fillText > before.fillText && lib.liveKept().settled === false);
  await rig.pass(2_500);
  assert.equal(lib.liveKept().settled, true);
});

test("the stage says what's up, and a turn that's the same isn't a reason to draw the page again", async () => {
  const rig = onStage(fixtures.wireLive);
  assert.equal(rig.stage.pen.up(), null);
  rig.show(fixtures.wireLive);
  await rig.pass(4_000);
  assert.deepEqual([rig.stage.pen.up()?.still, rig.stage.pen.up()?.guest], [true, false]);
  const turn = { yaw: 0, pitch: 32, zoom: 1 };
  rig.stage.feel({ still: false, dim: false, awake: true, turn });
  await rig.pass(100, null);
  const words = rig.calls.fillText;
  rig.stage.feel({ still: false, dim: false, awake: true, turn: { ...turn } });
  assert.equal(rig.stage.pen.up()?.still, true);
  await rig.pass(200, null);
  assert.equal(rig.calls.fillText, words);
  rig.stage.feel({ still: false, dim: true, awake: true, turn });
  await rig.pass(200, null);
  assert.equal(rig.stage.pen.up()?.still, false, "a dimmed page is drawn whole, or the picture would be brighter than the rest");
});

test("the step's words are laid on the page's own ground, drawn again under them, whether the page has settled or is still coming in", () => {
  for (const share of [0, 0.5, 1]) {
    const { context } = standInCanvas();
    /** @type {any[]} */
    const images = [];
    context.drawImage = (/** @type {any} */ what) => void images.push(what);
    const canvas = () => /** @type {any} */ ({ width: 1920, height: 1080, getContext: () => context });
    const pen = new Pen(context, canvas);
    pen.ground("civic", "watch", share);
    const body = bodyOf(fixtures.wireLive);
    const shot = { src: "", naturalWidth: 1188, naturalHeight: 756, decode: () => ({ then: (/** @type {() => void} */ good) => good() }) };
    lib.liveSeams({ shot: () => shot, now: () => 0, later: (/** @type {() => void} */ run, /** @type {number} */ ms) => void (ms === 0 && run()), unlater: () => undefined });
    pen.up = () => ({ draw: body.draw, guest: false, still: true });
    images.length = 0;
    const f = { t: 6, tab: "bench", from: "bench", e: 1, a: 1, draw: body.draw, draws: {}, body, page: pages[0][1], flip: false, pick: null, still: true, spin: 0, look: null };
    lib.look.paint(pen, f);
    lib.look.paint(pen, f);
    const under = pen.under;
    assert.ok(under !== null && images.includes(under.first), `${share}: the ground is drawn again`);
    for (const what of images) assert.ok(what === shot || typeof what?.getContext === "function", `${share}: only a picture can be drawn, never a list of them`);
  }
});

test("what to pick up is drawn for every part there is, named large, with only whole sentences about it", () => {
  const pen = { wrap: Pen.prototype.wrap, clip: Pen.prototype.clip, wide };
  const strip = (/** @type {any} */ build) => lib.stripFor(pen, { kind: "part", need: null, mark: null, live: null, note: null, saw: null, ...build }, 848);
  for (const kind of lib.kinds) {
    const part = lib.inHand({ kind, name: "x", look: "" });
    assert.ok("circuit" in lib.readCircuit({ v: 1, board: "half", parts: [part], wires: [], code: "" }), kind);
    let asked = 0;
    const { context } = standInCanvas();
    const real = new Pen(context, () => /** @type {any} */ ({ getContext: () => context }));
    lib.drawStrip(real, strip({ need: { kind, name: kind, look: "" } }), { part: () => void (asked += 1), piece: () => false });
    assert.equal(asked, ["resistor", "led", "diode"].includes(kind) ? 0 : 1, kind);
  }
  const resistor = strip({ need: fixtures.needs.resistor });
  assert.deepEqual([resistor.kick, resistor.name, resistor.look.join(" ")], ["Pick up", ["330 ohm resistor"], "Bands: orange, orange, brown, gold, or orange, orange, black, black, brown"]);
  assert.deepEqual(strip({ need: { kind: "button", name: "a push button", look: "", count: 2 } }).name, ["Push button ×2"]);
  const long = "One small board with six pins, and their names beside them. Keep it away from anything warm, or it reads high. And another sentence that can’t fit in here at all, however hard it’s pushed.";
  const told = strip({ need: { kind: "sht", name: "sensor", look: long } }).look.join(" ");
  assert.ok(told.endsWith(".") && long.startsWith(told) && told.length < long.length);
  for (const [name, page] of pages) for (const line of lib.stripFor(pen, bodyOf(page).draw.build, 848)?.look ?? []) assert.ok(!line.includes("…"), name);
});

test("with nothing to pick up a check, a look and power say what to do with his hands, words alone say nothing, and what the camera saw takes its place", () => {
  const pen = { wrap: Pen.prototype.wrap, clip: Pen.prototype.clip, wide };
  const strip = (/** @type {any} */ build) => lib.stripFor(pen, { kind: "words", need: null, mark: null, live: null, note: null, saw: null, ...build }, 848);
  assert.deepEqual(["check", "look", "power"].map((kind) => strip({ kind }).name[0]), ["The meter", "Nothing to pick up", "Keep a hand on the plug"]);
  assert.equal(strip({}), null);
  assert.equal(strip({ kind: "look", live: fixtures.halfLive }), null, "a look with the camera on has his board and the drawing to itself");
  const saw = strip({ kind: "wire", need: fixtures.needs.blue, saw: { kind: "wrong", say: "That looks like it's in c13, and it wants c12. Check it.", hole: "c13", want: "c12" } });
  assert.deepEqual([saw.kick, saw.look, saw.name.join(" ")], ["", [], "That looks like it’s in c13, and it wants c12. Check it."]);
  assert.equal(saw.tall, strip({ kind: "wire", need: fixtures.needs.blue }).tall, "so his board doesn't jump when it comes and goes");
  const stop = strip({ kind: "look", saw: { kind: "stop", say: "Stop, take the power off. Plus and minus look swapped.", hole: null, want: null } });
  assert.deepEqual([stop.kick, stop.look, stop.name.join(" ")], ["", [], "Stop, take the power off. Plus and minus look swapped."]);
  assert.deepEqual(lib.sawTone, { ticked: "watch", wrong: "next", stop: "bad" }, "a stop is red");
});

test("a look at the whole board has the drawing beside his own, straight on and as big", () => {
  for (const page of [fixtures.lookLive, fixtures.lookFullLive]) {
    const { texts, kept } = paintedLive(page);
    assert.ok(texts.includes("Your board") && texts.includes("The drawing"));
    assert.equal(kept.settled, true);
  }
  assert.ok(!paintedLive(fixtures.wireLive).texts.includes("The drawing"));
});

test("the two boards' names stand clear above their own boards, on one line when the boards are side by side", () => {
  for (const board of ["half", "full"]) {
    const { photo, drawing, names: [mine, drawn] } = lib.panes(board, 848);
    assert.deepEqual([mine[0], drawn[0]], ["Your board", "The drawing"]);
    assert.ok(mine[2] <= photo[1] - 26 && drawn[2] <= drawing[1] - 26, `${board}: a 32 px word and its tail`);
    if (board === "half") assert.equal(mine[2], drawn[2]);
    else assert.ok(drawn[2] - 16 >= photo[3] - 1, "nor on the photo above it");
  }
});

test("the camera's picture is only ever an image drawn on the wall: never read back, kept, sent or asked for from anywhere else", () => {
  const text = ["live", "strip", "need", "marks", "build"].map((name) => readFileSync(new URL(`./src/bench/${name}.ts`, import.meta.url), "utf8")).join("\n");
  assert.doesNotMatch(text, /toDataURL|toBlob|getImageData|captureStream|createImageBitmap|fetch\(|localStorage|sessionStorage|indexedDB|crossOrigin|postMessage|https?:/);
  assert.deepEqual([...text.matchAll(/["'`](\/api\/[^"'`]*)/g)].map((one) => one[1]), ["/api/benchcam/frame"]);
  assert.ok(lib.frameEveryMs >= 250 && lib.frameStillMs >= 500 && lib.frameGoneMs <= 3_000);
});
