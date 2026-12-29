// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";

/**
 * @param {string} contents
 * @returns {Promise<any>}
 */
async function bundled(contents) {
  const folder = new URL("./src/benchcam/", import.meta.url).pathname;
  const built = await build({ stdin: { contents, resolveDir: folder, loader: "ts" }, bundle: true, format: "esm", write: false, logLevel: "silent", jsx: "automatic", jsxImportSource: "preact", absWorkingDir: new URL(".", import.meta.url).pathname });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

const H = await bundled('export * from "./by-hand.ts"; export * from "./api.ts"; export * from "./page-words.ts"; export { EyeLine, handBody } from "./ui/hand-panel.tsx"; export { focusOf } from "./ui/hand-board.tsx"; export { emptyTalk } from "./talk.ts"; export { focusedView } from "../circuits/ui/board-view.tsx"; export { fitFor, holePoint, pitch } from "../circuits/geometry.ts";');

const view = { guide: "starter-one-led", title: "One LED", step: 2, of: 7, id: "w1", short: "Red: 3V3", say: "Red wire from a5 to bp5.", done: "Both ends are in.", show: { kind: "board", name: "One LED" }, flash: { what: "wire", id: "w1" }, key: 4, colours: ["red"], kind: "wire", need: { kind: "wire", name: "red wire", look: "A jumper wire.", colour: "red" }, mark: { holes: ["a5", "bp5"], wire: { from: "a5", to: "bp5", colour: "red" }, part: null }, board: "half" };
const next = { ...view, step: 3, id: "check", key: 5, say: "Before any power, put the meter on continuity.", kind: "check", need: null, mark: null, flash: null };
const circuit = { v: 1, board: "half", parts: [], wires: [], code: "" };
const rest = async () => {
  for (let turn = 0; turn < 20; turn += 1) await Promise.resolve();
};

/** @param {Record<string, any>} [answers] */
function rig(answers = {}) {
  /** @type {any} */
  const seen = { asked: [], timers: [], hidden: false, held: 0, released: 0, now: 0, between: 1_000 };
  /** @type {Record<string, any>} */
  const replies = { "GET /api/guides/open": { status: 200, json: { open: view } }, "GET /api/bench": { status: 200, json: { what: "walk", draw: { by: "circuit", circuit, frame: null } } }, "GET /api/guides/starter-one-led": { status: 200, json: { steps: [] } }, ...answers };
  const hub = H.createBenchHub(async (/** @type {string} */ method, /** @type {string} */ path, /** @type {any} */ body) => {
    seen.asked.push([`${method} ${path}`, ...(body === undefined ? [] : [body])]);
    const reply = replies[`${method} ${path}`];
    return typeof reply === "function" ? reply() : (reply ?? null);
  });
  const hand = H.createByHand({
    hub,
    every: (/** @type {() => void} */ work, /** @type {number} */ ms) => {
      const timer = { work, ms };
      seen.timers.push(timer);
      return () => seen.timers.splice(seen.timers.indexOf(timer), 1);
    },
    hidden: () => seen.hidden,
    now: () => (seen.now += seen.between),
    awake: async () => ((seen.held += 1), { release: () => (seen.released += 1) }),
    changed: () => undefined,
  });
  const paths = () => seen.asked.map((/** @type {any[]} */ one) => one[0]);
  return { hand, seen, replies, paths };
}

test("with no camera he still gets the step, its drawing and what to light, and the bench camera is never asked anything", async () => {
  const { hand, seen, paths } = rig();
  hand.start();
  await rest();
  const shown = hand.view();
  assert.deepEqual([shown.guide, shown.step.id, shown.step.say, shown.lit, shown.drawing], ["starter-one-led", "w1", view.say, { what: "wire", id: "w1" }, { by: "circuit", circuit }]);
  assert.deepEqual([paths(), seen.timers.map((/** @type {any} */ one) => one.ms), seen.held], [["GET /api/guides/open", "GET /api/bench", "GET /api/guides/starter-one-led"], [H.lookEveryMs], 1]);
  seen.timers[0].work();
  await rest();
  assert.deepEqual(paths().filter((/** @type {string} */ path) => path === "GET /api/bench").length, 1, "the drawing is asked for once a step");
  hand.leave();
  assert.deepEqual([seen.timers.length, seen.released], [0, 1], "and the screen may go off again");
});

test("the drawing has only what should be on the board by now and what goes in next, in the order the steps are in, and all of it if that isn't known", async () => {
  const built = { ...circuit, parts: [{ id: "r1", kind: "resistor", at: ["a1", "a5"], value: 470 }, { id: "led1", kind: "led", at: ["c5", "c6"], colour: "red" }, { id: "bat1", kind: "battery", at: ["tp1", "tn1"], value: 9 }], wires: [{ id: "w1", from: "b1", to: "tp3", colour: "red" }, { id: "w2", from: "d6", to: "tn6", colour: "black" }] };
  const steps = [{ id: "r1", mark: { holes: ["a1", "a5"], wire: null, part: "r1" } }, { id: "w1", mark: { holes: ["tp3", "b1"], wire: { from: "tp3", to: "b1", colour: "red" }, part: null } }, { id: "led1", mark: { holes: ["c5", "c6"], wire: null, part: "led1" } }, { id: "w2", mark: { holes: ["d6", "tn6"], wire: { from: "d6", to: "tn6", colour: "black" }, part: null } }, { id: "check", mark: null }, { id: "bat1", mark: { holes: ["tp1", "tn1"], wire: null, part: "bat1" } }];
  /** @param {string} id @param {any[]} [order] */
  const seen = (id, order = steps) => {
    const drawn = H.soFar(built, order, id);
    return [...drawn.parts, ...drawn.wires].map((/** @type {any} */ one) => one.id);
  };
  assert.deepEqual([seen("r1"), seen("w1"), seen("check"), seen("bat1")], [["r1"], ["r1", "w1"], ["r1", "led1", "w1", "w2"], ["r1", "led1", "bat1", "w1", "w2"]]);
  assert.deepEqual(seen("elsewhere"), ["r1", "led1", "bat1", "w1", "w2"]);
  assert.deepEqual(seen("led1", [steps[2], ...steps.slice(3)]), ["r1", "led1", "w1"], "anything no step places is always there");
  const { hand } = rig({ "GET /api/bench": { status: 200, json: { draw: { by: "circuit", circuit: built } } }, "GET /api/guides/starter-one-led": { status: 200, json: { steps } } });
  hand.start();
  await rest();
  assert.deepEqual(hand.view().drawing.circuit.parts.map((/** @type {any} */ one) => one.id), ["r1"]);
  const alone = rig({ "GET /api/bench": { status: 200, json: { draw: { by: "circuit", circuit: built } } }, "GET /api/guides/starter-one-led": { status: 404, json: null } });
  alone.hand.start();
  await rest();
  assert.equal(alone.hand.view().drawing.circuit.parts.length, 3);
});

test("a drawing or a list of steps the hub didn't answer for is asked for again, and the whole board is never put up in its place", async () => {
  const built = { ...circuit, parts: [{ id: "r1", kind: "resistor", at: ["a1", "a5"], value: 470 }, { id: "led1", kind: "led", at: ["c5", "c6"], colour: "red" }], wires: [] };
  const steps = [{ id: "r1", mark: { holes: ["a1", "a5"], wire: null, part: "r1" } }, { id: "w1", mark: null }, { id: "led1", mark: { holes: ["c5", "c6"], wire: null, part: "led1" } }];
  const there = { status: 200, json: { draw: { by: "circuit", circuit: built } } };
  for (const missed of [null, { status: 502, json: null }]) for (const which of ["GET /api/bench", "GET /api/guides/starter-one-led"]) {
    const { hand, seen, replies, paths } = rig({ "GET /api/bench": there, "GET /api/guides/starter-one-led": { status: 200, json: { steps } }, [which]: missed });
    hand.start();
    await rest();
    assert.equal(hand.view().drawing, null, which);
    replies[which] = which === "GET /api/bench" ? there : { status: 200, json: { steps } };
    seen.timers[0].work();
    await rest();
    assert.deepEqual(hand.view().drawing?.circuit.parts.map((/** @type {any} */ one) => one.id), ["r1"], which);
    seen.timers[0].work();
    await rest();
    assert.equal(paths().filter((/** @type {string} */ path) => path === which).length, 2, "and once it's there it isn't asked for again");
  }
});

test("Done, Back and Do another first move the hub's own walk, a step said to Jarvis shows here too, and a late tap skips nothing", async () => {
  const { hand, seen, replies } = rig({ "POST /api/guides/open/move": { status: 200, json: { open: next, say: "Step 3 of 7. Before any power, put the meter on continuity." } } });
  hand.start();
  await rest();
  await hand.move("next");
  assert.deepEqual([seen.asked.at(-3), hand.view().step.id, hand.view().note, hand.view().busy], [["POST /api/guides/open/move", { to: "next", key: 4 }], "check", null, false], "the key it was tapped on goes with it");
  replies["POST /api/guides/open/move"] = { status: 200, json: { open: view, say: `Take the power out first. Step 2 of 7. ${view.say}` } };
  await hand.move("back");
  assert.deepEqual([seen.asked.findLast((/** @type {any} */ one) => one.length === 2)[1], hand.view().note], [{ to: "back" }, { words: "Take the power out first.", tone: "plain" }]);
  replies["GET /api/guides/open"] = { status: 200, json: { open: next } };
  seen.timers[0].work();
  await rest();
  assert.deepEqual([hand.view().step.id, hand.view().note], ["check", null], "and what was said about the last step goes with it");
});

test("Done tapped twice, or just as the step moves on by itself, does one step, never the next one too", async () => {
  const { hand, seen, replies, paths } = rig();
  const steps = [view, next, { ...next, step: 4, id: "w3", key: 6 }, { ...next, step: 7, id: "usb", key: 7 }];
  let at = 0;
  replies["DELETE /api/guides/open"] = { status: 200, json: {} };
  replies["GET /api/guides/open"] = () => ({ status: 200, json: { open: steps[at] } });
  replies["POST /api/guides/open/move"] = () => ({ status: 200, json: { open: steps[(at += 1)] } });
  hand.start();
  await rest();
  const moves = () => paths().filter((/** @type {string} */ path) => path === "POST /api/guides/open/move").length;
  seen.between = 0;
  await hand.move("next");
  await hand.move("next");
  assert.deepEqual([moves(), hand.view().step.step], [1, 3]);
  await hand.move("back");
  assert.equal(moves(), 2, "Back is never held");
  at = 1;
  seen.now += 800;
  await hand.move("next");
  assert.deepEqual([moves(), hand.view().step.step], [3, 4]);
  at = 3;
  seen.now += 5_000;
  seen.timers[0].work();
  await rest();
  assert.equal(hand.view().step.step, 7, "Jarvis moved it on to the last step");
  await hand.finish();
  assert.equal(paths().includes("DELETE /api/guides/open"), false, "so a tap meant for the step before never finishes the build");
  seen.now += 800;
  await hand.finish();
  assert.notEqual(hand.view().over, null);
});

test("the name at the top keeps the step he'd got to when the login runs out, and goes back to what's open when the build's over", () => {
  const at = { title: view.title, step: view.step, of: view.of };
  const early = { ...at, step: 1 };
  const walked = { ...H.emptyHand, step: view };
  assert.deepEqual(H.reachedNow(early, walked, true), at);
  assert.deepEqual(H.reachedNow(at, { ...H.emptyHand, over: { words: "Log in", login: true } }, true), at, "it went back to the step the page opened at");
  assert.equal(H.reachedNow(at, { ...H.emptyHand, over: { words: H.handFinishedWords, login: false } }, true), null);
  assert.equal(H.reachedNow(at, walked, false), null, "the camera's walk has its own");
});

test("an answer asked for before a tap can't put the old step back", async () => {
  /** @type {(value: any) => void} */
  let answer = () => undefined;
  const { hand, seen, replies } = rig({ "POST /api/guides/open/move": { status: 200, json: { open: next, say: "Step 3 of 7." } } });
  hand.start();
  await rest();
  replies["GET /api/guides/open"] = () => new Promise((done) => (answer = done));
  seen.timers[0].work();
  await hand.move("next");
  answer({ status: 200, json: { open: view } });
  await rest();
  assert.equal(hand.view().step.id, "check");
});

test("a step that's held says why in tapping words and offers Carry on, which asks the bench to let it go", async () => {
  const why = "Stop, take the power off. Plus and minus look swapped. Say carry on when it's sorted.";
  const { hand, seen, replies } = rig({ "POST /api/guides/open/move": { status: 200, json: { open: view, say: why, held: true } }, "POST /api/benchcam/wait": { status: 200, json: { waiting: true, say: why } } });
  hand.start();
  await rest();
  await hand.move("next");
  const { note, held, step } = hand.view();
  assert.deepEqual([held, note.tone, step.id], [true, "wrong", "w1"]);
  assert.match(note.words, /^Stop, take the power off\./);
  await hand.carryOn();
  assert.deepEqual([hand.view().held, seen.asked.at(-1)], [true, ["POST /api/benchcam/wait", { on: false }]], "too soon after it was said");
  replies["POST /api/benchcam/wait"] = { status: 200, json: { waiting: false, say: "Right." } };
  await hand.carryOn();
  assert.deepEqual([hand.view().held, hand.view().note], [false, null]);
});

test("the last Done finishes the build, which is what puts it in the workshop log, and a build closed somewhere else says so", async () => {
  const last = { ...next, step: 7, id: "expect", kind: "words" };
  const done = rig({ "GET /api/guides/open": { status: 200, json: { open: last } }, "DELETE /api/guides/open": { status: 200, json: { open: null, say: "x" } } });
  done.hand.start();
  await rest();
  await done.hand.finish();
  assert.deepEqual([done.paths().at(-1), done.hand.view().step, done.hand.view().over, done.seen.timers.length], ["DELETE /api/guides/open", null, { words: H.handFinishedWords, login: false }, 0]);
  const closed = rig();
  closed.hand.start();
  await rest();
  closed.replies["GET /api/guides/open"] = { status: 200, json: { open: null } };
  closed.seen.timers[0].work();
  await rest();
  assert.equal(closed.hand.view().over.words, H.handClosedWords);
  const locked = rig({ "GET /api/guides/open": { status: 423, json: { error: "The hub's locked down, so no walk-through is open" } } });
  locked.hand.start();
  await rest();
  assert.deepEqual(locked.hand.view().over, { words: "The hub's locked down, so no walk-through is open.", login: false });
});

test("a step whose words are too long for the wall's drawing keeps the board he was just looking at, and never another build's or another drawing's", async () => {
  const { hand, replies } = rig();
  const power = { ...next, id: "power", step: 6, kind: "power" };
  hand.start();
  await rest();
  replies["GET /api/bench"] = { status: 200, json: { what: "walk", draw: { by: "words" } } };
  for (const [open, kept] of /** @type {[any, boolean][]} */ ([[power, true], [{ ...power, id: "strips", show: { kind: "board", name: "Another board" } }, false]])) {
    replies["GET /api/guides/open"] = { status: 200, json: { open } };
    hand.seen();
    await rest();
    assert.deepEqual([hand.view().step.id, hand.view().drawing !== null], [open.id, kept]);
  }
  const words = rig({ "GET /api/guides/open": { status: 200, json: { open: { ...power, show: { kind: "words", name: "One LED" }, board: null } } }, "GET /api/bench": { status: 200, json: { draw: { by: "words" } } } });
  words.hand.start();
  await rest();
  assert.equal(words.hand.view().drawing, null);
});

test("a hub that's away for a moment is said and keeps the step, a page out of view asks nothing, and coming back looks at once", async () => {
  const { hand, seen, replies, paths } = rig();
  hand.start();
  await rest();
  replies["GET /api/guides/open"] = null;
  seen.timers[0].work();
  await rest();
  assert.deepEqual([hand.view().step.id, hand.view().note.words], ["w1", H.unreachableWords]);
  replies["GET /api/guides/open"] = { status: 200, json: { open: view } };
  seen.timers[0].work();
  await rest();
  assert.equal(hand.view().note, null);
  seen.hidden = true;
  const before = paths().length;
  seen.timers[0].work();
  await rest();
  assert.equal(paths().length, before);
  seen.hidden = false;
  hand.seen();
  await rest();
  assert.deepEqual([paths().length, seen.held], [before + 1, 2]);
});

test("a drawing is taken only in its shape, and a step with none is words", () => {
  assert.deepEqual(H.readDrawing({ draw: { by: "diagram", circuit } }), { by: "diagram", circuit });
  for (const odd of [null, {}, { draw: { by: "words" } }, { draw: { by: "circuit" } }, { draw: { by: "circuit", circuit: { v: 1, board: "huge" } } }]) assert.equal(H.readDrawing(odd), null);
  assert.deepEqual(H.readWalk(null), { guide: null, step: null, lit: null, shows: "" });
  assert.equal(H.readWalk({ ...view, kind: "dance" }), null);
  const step = H.readWalk(view).step;
  assert.deepEqual(H.focusOf(step, null), ["a5", "bp5"]);
  const pico = { ...step, mark: { holes: Array.from({ length: 40 }, (_, index) => `c${index + 1}`), wire: null, part: "pico1" } };
  assert.deepEqual([H.focusOf(pico, null), H.focusOf({ ...step, mark: null }, { what: "part", id: "r1" }), H.focusOf({ ...step, mark: null }, null)], [["pico1"], ["r1"], []], "forty rings would hide the part they're round");
});

test("a printed model's step is drawn on the phone from its own pieces, never asked of the workbench", async () => {
  assert.deepEqual(["model-0a1b2c3d", "starter-one-led", "", null].map(H.modelOf), ["0a1b2c3d", null, null, null]);
  const piece = { ...view, guide: "model-0a1b2c3d", kind: "piece", mark: null, flash: null, board: null, need: { kind: "piece", name: "Lid", look: "60 by 40 mm" }, show: { kind: "words", name: "Box" } };
  const { hand, paths } = rig({ "GET /api/guides/open": { status: 200, json: { open: piece } } });
  hand.start();
  await rest();
  assert.deepEqual([hand.view().step.kind, hand.view().drawing, paths()], ["piece", null, ["GET /api/guides/open"]]);
  const board = readFileSync(new URL("./src/benchcam/ui/hand-board.tsx", import.meta.url), "utf8");
  assert.match(board, /const model = modelOf\(guide\);\n  if \(model !== null\) return <PieceDrawing model=\{model\} step=\{step\.step\} \/>;/);
  assert.match(readFileSync(new URL("./src/benchcam/ui/piece-drawing.tsx", import.meta.url), "utf8"), /return \(\) => \{\s*live = false;\s*opened\?\.close\(\);/, "and lets go of its drawing when the page moves on");
});

test("a full board, too small to read whole on a phone, comes up close on the step's holes, and a half one stays as it is", () => {
  const [size, cover] = [{ width: 412, height: 400 }, { top: 0, right: 0, bottom: 0, left: 0 }];
  const whole = H.fitFor({ v: 1, board: "full", parts: [], wires: [], code: "" }, size, cover);
  const [from, to] = [H.holePoint("e42"), H.holePoint("bp42")];
  const box = { x: from.x - 10, y: Math.min(from.y, to.y) - 10, width: 20, height: Math.abs(from.y - to.y) + 20 };
  const near = H.focusedView(whole, box, true, "full", size, cover);
  assert.ok(whole.k * H.pitch < 8 && near.k * H.pitch > 20, `${whole.k * H.pitch} px a hole, then ${near.k * H.pitch}`);
  for (const at of [from, to]) assert.ok(at.x * near.k + near.x > 0 && at.x * near.k + near.x < 412 && at.y * near.k + near.y > 0 && at.y * near.k + near.y < 400, "with both ends in the picture");
  assert.equal(H.focusedView(whole, box, false, "full", size, cover).k, whole.k);
  assert.match(readFileSync(new URL("./src/benchcam/ui/hand-board.tsx", import.meta.url), "utf8"), /near: drawing\.circuit\.board === "full" \}/);
});

/** @param {any} node @returns {string} */
function wordsIn(node) {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return `${node}`;
  if (Array.isArray(node)) return node.map(wordsIn).join(" ");
  if (typeof node.type === "function" && !/^Talk/.test(node.type.name)) return wordsIn(node.type(node.props));
  return wordsIn(node.props?.children);
}
/** @param {any} node @returns {any[]} */
function buttons(node) {
  if (node === null || node === undefined || typeof node !== "object") return [];
  if (Array.isArray(node)) return node.flatMap(buttons);
  if (typeof node.type === "function") return /^Talk/.test(node.type.name) ? [] : buttons(node.type(node.props));
  return [...(node.type === "button" ? [node] : []), ...buttons(node.props?.children)];
}

test("switched off, one line says so and where to turn it on, and no button offers a camera that can't start", () => {
  const off = H.EyeLine({ eye: H.eyeOff, onCamera: () => undefined });
  assert.deepEqual([off.type, off.props.href, wordsIn(off).replace(/\s+/g, " ")], ["a", "switches.html#find=BENCH_CAMERA", "The bench camera's off. Turn it on in Switches"]);
  const there = H.EyeLine({ eye: H.watching, onCamera: () => undefined });
  assert.deepEqual([there.type, wordsIn(there).replace(/\s+/g, " ").replace(" .", ".")], ["button", "The camera's off. Use the camera"]);
  assert.equal(wordsIn(H.EyeLine({ eye: { kind: "guest", words: "Guests are here." }, onCamera: () => undefined })), "Guests are here.");
  const page = readFileSync(new URL("./src/benchcam/ui/bench-page.tsx", import.meta.url), "utf8");
  assert.match(page, /const byHand = session\.plan !== null && !session\.login && \(session\.phase === "ready" \|\| session\.phase === "stopped"\) && \(alone \|\| view\.eye\.kind !== "there"\);/);
  assert.match(page, /\{byHand \? \(\s*<HandPanel [^\n]*\n\s*\) : !running \? \(\s*<StartPanel/, "so Start is never on the page with it off");
});

test("his step by hand has the words in full, only the buttons that do something, and where he got to last time on the first step", () => {
  /** @param {Record<string, any>} over @param {Record<string, any>} [props] */
  const panel = (over, props = {}) => H.handBody({ hand: { move: () => undefined, carryOn: () => undefined, finish: () => undefined }, view: { ...H.emptyHand, ...H.readWalk(view), ...over }, kept: null, talk: null, talkView: H.emptyTalk, ...props });
  const names = (/** @type {any} */ tree) => buttons(tree).map((one) => wordsIn(one).trim());
  assert.deepEqual(names(panel({})), ["Done", "Back", "Do another first"]);
  const checking = { step: H.readWalk(next).step };
  assert.deepEqual(names(panel(checking)), ["Done", "Back"], "the meter check can't be put off");
  assert.deepEqual(names(panel({ ...checking, held: true, note: { words: "Stop.", tone: "wrong" } })), ["Done", "Back", "Carry on"]);
  assert.deepEqual(names(panel({ step: H.readWalk({ ...next, step: 7 }).step })), ["Done, that's the last step", "Back"]);
  assert.match(wordsIn(panel({})), /Red wire from a5 to bp5\./);
  assert.match(wordsIn(panel({})), /Done when:\s+Both ends are in\./);
  assert.ok(buttons(panel({ busy: true })).every((one) => one.props.disabled === true), "one tap at a time");
  const kept = { id: "starter-one-led", title: "One LED", step: 5, of: 7 };
  assert.match(wordsIn(panel({ step: H.readWalk({ ...view, step: 1 }).step }, { kept })), /Carry on from step\s+5/);
  assert.doesNotMatch(wordsIn(panel({}, { kept })), /Carry on from/);
  assert.match(wordsIn(panel({ step: null })), /Getting your step/);
  const first = { step: H.readWalk({ ...view, step: 1 }).step };
  assert.match(wordsIn(panel(first)), /Get the parts out first, and a multimeter/);
  for (const [over, props] of /** @type {[any, any][]} */ ([[{}, {}], [first, { kept }], [{ step: { ...first.step, board: null } }, {}]])) assert.doesNotMatch(wordsIn(panel(over, props)), /Get the parts out/);
});

test("a hub that restarts in the middle of a build by hand has the same build opened again where he was, once, and never one that was closed on purpose or finished", async () => {
  const gone = { status: 200, json: { open: null } };
  /** @param {any} listing @param {boolean} away @param {boolean} closed */
  const after = async (listing, away = true, closed = false) => {
    const one = rig({ "GET /api/guides": { status: 200, json: listing }, "POST /api/guides/open": () => ((one.replies["GET /api/guides/open"] = { status: 200, json: { open: view } }), { status: 200, json: { open: view } }) });
    one.hand.start();
    await rest();
    if (away) {
      one.replies["GET /api/guides/open"] = null;
      one.seen.timers[0].work();
      await rest();
      assert.equal(one.hand.view().note.words, H.unreachableWords);
    }
    one.replies["GET /api/guides/open"] = closed ? { status: 200, json: { open: null, closed: true } } : gone;
    one.seen.timers[0].work();
    await rest();
    await rest();
    return one;
  };
  const kept = { open: null, builds: [{ id: view.guide, title: view.title, step: 2, of: 7, at: "2026-12-25T10:00:00.000Z" }] };
  const back = await after(kept);
  assert.deepEqual([back.hand.view().over, back.hand.view().step?.id, back.hand.view().busy], [null, view.id, false]);
  assert.deepEqual(back.seen.asked.filter((/** @type {any[]} */ one) => one[0] === "POST /api/guides/open"), [["POST /api/guides/open", { resume: view.guide }]]);
  for (const [listing, away, closed] of /** @type {[any, boolean, boolean][]} */ ([[kept, false, false], [{ open: null, builds: [] }, true, false], [kept, true, true]])) {
    const one = await after(listing, away, closed);
    assert.equal(one.hand.view().over.words, H.handClosedWords);
    assert.equal(one.paths().includes("POST /api/guides/open"), false);
  }
});

test("one look the hub answered with an error is said, and goes at the next good look on the same step, but a tap's own note stays", async () => {
  const { hand, seen, replies } = rig();
  hand.start();
  await rest();
  replies["GET /api/guides/open"] = { status: 500, json: { error: "Something went wrong" } };
  seen.timers[0].work();
  await rest();
  assert.notEqual(hand.view().note, null);
  replies["GET /api/guides/open"] = { status: 200, json: { open: view } };
  seen.timers[0].work();
  await rest();
  assert.deepEqual([hand.view().step.id, hand.view().note], ["w1", null]);
  replies["GET /api/guides/open"] = { status: 500, json: { error: "Something went wrong" } };
  seen.timers[0].work();
  await rest();
  replies["GET /api/guides/open"] = { status: 200, json: { open: view } };
  replies["POST /api/guides/open/move"] = { status: 409, json: { error: "That can't wait" } };
  await hand.move("later");
  const told = hand.view().note;
  assert.match(told.words, /can't wait/);
  seen.timers[0].work();
  await rest();
  assert.equal(hand.view().note, told);
});
