// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { bundled, manifold } from "./forge-rig.js";

const { caseFor, caseRules } = await bundled("./src/gadget/case.ts");
const format = await bundled("./src/gadget/format.ts");
const layout = await bundled("./src/gadget/layout.ts");
const model = await bundled("./src/forge/model.ts");
const { createEngine } = await bundled("./src/forge/engine.ts");
const { checkDesign } = await bundled("./src/forge/checking.ts");
const { holeSpot } = await bundled("./src/circuits/board3d.ts");
const wasm = await manifold();
const engine = createEngine(wasm);

/** @param {any} design */
const read = (design) => {
  const answer = model.readDesign(JSON.parse(JSON.stringify(design)));
  assert.equal(answer.problem, undefined);
  return answer.design;
};
/** @param {any} design @returns {any[]} */
const checked = (design) => {
  const built = engine.build(read(design));
  assert.deepEqual(built.problems, []);
  const checks = checkDesign(wasm, built, read(design));
  built.free();
  return checks;
};
/** @param {any} design @param {string} id */
const drawn = (design, id) => {
  const built = engine.build(read(design));
  const { volume, max, min } = built.parts.find((/** @type {any} */ one) => one.id === id);
  built.free();
  return { volume, size: [0, 1, 2].map((axis) => max[axis] - min[axis]) };
};
/** @param {string[]} parts @param {any} [sizes] */
const made = (parts, sizes = {}) => {
  const { gadget, problem } = format.readGadget({ v: 1, name: "Example", board: "auto", first: "vcc", parts, sizes, copies: {} });
  assert.equal(problem, undefined);
  const { circuit } = layout.circuitFor(gadget);
  const answer = caseFor(gadget, circuit);
  assert.equal(answer.problem, undefined, answer.problem);
  return { ...answer, circuit };
};
/** @param {any} design */
const overlaps = (design) => checked(design).filter((one) => one.id.startsWith("overlap")).map((one) => one.answer);

for (const parts of [["keypad", "oled"], ["keypad", "oled", "dial", "dialtwo"], ["oled", "air", "light"], ["door"], []]) {
  test(`a case the Design studio can build and print, with nothing running into anything: ${parts.join(", ") || "a bare Pico"}`, () => {
    const one = made(parts);
    for (const plate of one.plates) assert.deepEqual(checked(plate).filter((check) => check.answer === "problem").map((check) => check.say), []);
    assert.deepEqual(one.plates.flatMap((/** @type {any} */ plate) => plate.parts.map((/** @type {any} */ each) => each.id)), ["base", "lid"]);
    assert.deepEqual(overlaps(one.look), ["fine"]);
    for (const a of one.face) for (const b of one.face) {
      if (a.id >= b.id) continue;
      assert.ok(Math.abs(a.at[0] - b.at[0]) >= (a.body.size[0] + b.body.size[0]) / 2 || Math.abs(a.at[1] - b.at[1]) >= (a.body.size[1] + b.body.size[1]) / 2, `${a.id} is on ${b.id}`);
    }
  });
}

test("a bigger screen makes a bigger window and a case to match", () => {
  const before = made(["keypad", "oled"]);
  const after = made(["keypad", "oled"], { oled: { wide: 36, deep: 34, window_wide: 31, window_deep: 17, up: 2 } });
  assert.equal(JSON.stringify(after.design).includes("[31,17,4]"), true);
  assert.equal(JSON.stringify(before.design).includes("[31,17,4]"), false);
  assert.ok(after.outside[1] > before.outside[1]);
  assert.deepEqual(overlaps(after.look), ["fine"]);
});

test("taking a part out takes its hole out of the lid", () => {
  const round = (/** @type {any} */ one) => JSON.stringify(one.design).includes('"r":4,');
  assert.deepEqual([round(made(["keypad", "dial"])), round(made(["keypad"]))], [true, false]);
});

test("the screen goes above the keys, so a hand on them doesn't cover it", () => {
  const { face } = made(["keypad", "oled"]);
  const at = Object.fromEntries(face.map((/** @type {any} */ one) => [one.id, one.at[1]]));
  assert.ok(at.oled > at.keypad);
});

test("a jumper wire's 14 mm plug stands up in the breadboard with room to bend, under the deepest part on the lid", () => {
  const { look, face } = made(["keypad", "oled", "dial"]);
  const at = (/** @type {string} */ id) => look.parts.find((/** @type {any} */ one) => one.id === id);
  const boardTop = at("board").at[2] + at("board").shape.size[2];
  const lowest = Math.min(...face.filter((/** @type {any} */ one) => one.body.where === "face").map((/** @type {any} */ one) => at(one.id).at[2]));
  assert.ok(lowest - boardTop >= 19, `${lowest - boardTop} mm`);
});

test("the lid clicks in: its ridges catch grooves in the walls, which they'd run into if the groove weren't there", () => {
  const one = made(["keypad", "oled"]);
  assert.deepEqual(overlaps(one.look), ["fine"]);
  const plain = JSON.parse(JSON.stringify(one.look));
  const base = plain.parts.find((/** @type {any} */ each) => each.id === "base");
  const shell = base.shape.of[0];
  const kept = shell.of.filter((/** @type {any} */ each) => each.kind !== "extrude");
  assert.equal(shell.of.length - kept.length, 2);
  shell.of = kept;
  assert.notDeepEqual(overlaps(plain), ["fine"]);
  assert.ok(caseRules.snap > 0);
});

/** @param {any} one @param {"base" | "lid"} id @param {number[]} size @param {number[]} at @param {number[]} [turn] */
const plasticIn = (one, id, size, at, turn) => {
  const design = JSON.parse(JSON.stringify(one.look));
  const [whole] = design.parts.filter((/** @type {any} */ each) => each.id === id);
  design.parts = [{ ...whole, shape: { kind: "cut", of: [whole.shape, { kind: "box", size, at: at.map((mm, axis) => mm - whole.at[axis]), ...(turn === undefined ? {} : { turn }) }] } }];
  return drawn(one.look, id).volume - drawn(design, id).volume;
};

test("every hole goes right through where its part is, and the USB lead's is at the Pico's socket", () => {
  const one = made(["keypad", "oled", "dial", "light"]);
  const lid = one.look.parts.find((/** @type {any} */ each) => each.id === "lid").at[2];
  for (const id of ["oled", "dial", "light"]) {
    const { at, body } = one.face.find((/** @type {any} */ each) => each.id === id);
    const [wide, deep] = body.opening.shape === "window" ? body.opening.size.map((/** @type {number} */ mm) => mm - 1) : [body.opening.d * 0.6, body.opening.d * 0.6];
    const spot = [at[0] + body.opening.at[0], at[1] + body.opening.at[1]];
    assert.ok(plasticIn(one, "lid", [wide, deep, 6], [...spot, lid - 2]) < 0.01, `${id}'s hole is blocked`);
    assert.ok(plasticIn(one, "lid", [wide + 4, deep + 4, 6], [...spot, lid - 2]) > 1, `${id}'s hole is no bigger than it says`);
  }
  const keypad = one.face.find((/** @type {any} */ each) => each.id === "keypad");
  assert.ok(plasticIn(one, "lid", [keypad.body.tail.wide, 2.5, 6], [keypad.at[0], keypad.at[1] - keypad.body.size[1] / 2 - 2.25, lid - 2]) < 0.01, "the ribbon's slot is blocked");
  const pico = one.look.parts.find((/** @type {any} */ each) => each.id === "pico");
  const socket = pico.at[2] + pico.shape.size[2];
  assert.ok(plasticIn(one, "base", [8, 11, 6.5], [-one.outside[0] / 2, pico.at[1], socket + 1.4 - 3.25]) < 0.01, "a USB plug can't reach the Pico");
  assert.ok(plasticIn(one, "base", [8, 11, 6.5], [-one.outside[0] / 2, pico.at[1], socket + 13.4 - 3.25]) > 1);
});

test("where a lid part's own plug would hang over a plug standing in the breadboard, the case is a plug's length taller", () => {
  const drop = (/** @type {any} */ one, /** @type {string} */ id) => {
    const board = one.look.parts.find((/** @type {any} */ each) => each.id === "board");
    return one.look.parts.find((/** @type {any} */ each) => each.id === id).at[2] - board.at[2] - board.shape.size[2];
  };
  const over = (/** @type {any} */ one, /** @type {string} */ id, /** @type {number} */ pins) => {
    const { at, body } = one.face.find((/** @type {any} */ each) => each.id === id);
    const holes = [...one.circuit.wires.flatMap((/** @type {any} */ wire) => [wire.from, wire.to]), ...one.circuit.parts.filter((/** @type {any} */ each) => each.kind !== "pico").flatMap((/** @type {any} */ each) => each.at)];
    return holes.some((hole) => {
      const [x, , z] = holeSpot(one.circuit.board, hole);
      return Math.abs(one.inside.board[0] + x - at[0]) < pins * 1.27 + 1 && Math.abs(one.inside.board[1] - z - (at[1] + body.size[1] / 2 - 1.6)) < 2.5;
    });
  };
  const close = made(["oled", "air"]);
  assert.ok(over(close, "oled", 4) || over(close, "air", 6), "this mix is one where they meet");
  for (const [id, pins] of /** @type {const} */ ([["oled", 4], ["air", 6]])) if (over(close, id, pins)) assert.ok(drop(close, id) >= 33, `${id}: ${drop(close, id)} mm`);
  const pad = made(["keypad", "oled"]);
  assert.equal(over(pad, "oled", 4), false);
  assert.ok(drop(pad, "oled") >= 19 && drop(pad, "oled") < 20);
});

test("the door contact's wires get a hole in the wall, as big as he says", () => {
  assert.ok(drawn(made(["door"], { door: { cable: 8 } }).design, "base").volume < drawn(made(["door"], { door: { cable: 4 } }).design, "base").volume);
});

test("a case that wouldn't fit the printer is refused in words", () => {
  const { gadget } = format.readGadget({ v: 1, name: "Example", board: "full", first: "vcc", parts: ["keypad", "oled", "dial", "dialtwo", "air", "light"], sizes: { keypad: { wide: 110, deep: 110 }, dial: { wide: 50, deep: 50 }, dialtwo: { wide: 50, deep: 50 }, oled: { wide: 45, deep: 45 }, air: { wide: 40, deep: 40 }, light: { wide: 40, deep: 40 } }, copies: {} });
  const { circuit } = layout.layOut({ parts: ["keypad"], first: "vcc" }, "half");
  assert.match(caseFor(gadget, circuit).problem, /printer's bed/);
});
