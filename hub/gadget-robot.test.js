// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { bundled, manifold } from "./forge-rig.js";

const { caseFor } = await bundled("./src/gadget/case.ts");
const { robotRules } = await bundled("./src/gadget/robot.ts");
const format = await bundled("./src/gadget/format.ts");
const layout = await bundled("./src/gadget/layout.ts");
const model = await bundled("./src/forge/model.ts");
const { createEngine } = await bundled("./src/forge/engine.ts");
const { checkDesign } = await bundled("./src/forge/checking.ts");
const wasm = await manifold();
const engine = createEngine(wasm);

/** @param {any} design */
const read = (design) => {
  const answer = model.readDesign(JSON.parse(JSON.stringify(design)));
  assert.equal(answer.problem, undefined);
  return answer.design;
};
/** @param {string[]} parts @param {any} [sizes] @param {string} [board] */
const tried = (parts, sizes = {}, board = "auto") => {
  const { gadget, problem } = format.readGadget({ v: 1, name: "Example", board, first: "vcc", parts, sizes, copies: {} });
  assert.equal(problem, undefined);
  const laid = layout.circuitFor(gadget);
  assert.equal(laid.problem, undefined, laid.problem);
  return caseFor(gadget, laid.circuit);
};
/** @param {string[]} parts @param {any} [sizes] */
const made = (parts, sizes) => {
  const answer = tried(parts, sizes);
  assert.equal(answer.problem, undefined, answer.problem);
  return answer;
};
/** @param {any} design */
const built = (design) => {
  const one = engine.build(read(design));
  assert.deepEqual(one.problems, []);
  return one;
};
/** @param {any} a @param {any} b */
const shared = (a, b) => {
  if ([0, 1, 2].some((k) => a.min[k] > b.max[k] || a.max[k] < b.min[k])) return 0;
  const both = a.world.intersect(b.world);
  const volume = both.isEmpty() ? 0 : both.volume();
  both.delete();
  return volume;
};
/** @param {any} design @returns {string[]} */
const meeting = (design) => {
  const { parts, free } = built(design);
  const found = [];
  for (let a = 0; a < parts.length; a += 1) for (let b = a + 1; b < parts.length; b += 1) {
    const volume = shared(parts[a], parts[b]);
    if (volume > 0.05) found.push(`${parts[a].id} in ${parts[b].id}: ${volume.toFixed(2)}`);
  }
  free();
  return found;
};
/** @param {any} one @param {string} id @param {number[]} size @param {number[]} at @param {number[]} [turn] */
const plasticIn = (one, id, size, at, turn = [0, 0, 0]) => {
  const whole = one.look.parts.find((/** @type {any} */ each) => each.id === id);
  const box = { id: "probe", name: "probe", colour: "grey", at, turn, shape: { kind: "box", size }, does: "" };
  const { parts, free } = built({ ...one.look, parts: [whole, box] });
  const volume = shared(parts[0], parts[1]);
  free();
  return volume;
};
const ends = (/** @type {"least" | "most"} */ which, /** @type {string} */ id) => Object.fromEntries(format.measures[id].map((/** @type {any} */ one) => [one.size, one[which]]));
const usual = Object.fromEntries(format.measures.wheels.map((/** @type {any} */ one) => [one.size, one.guess]));

for (const parts of [["wheels", "phone"], ["wheels"]]) {
  test(`a body that prints with no supports, each plate on the bed, and nothing in it running into anything: ${parts.join(" and ")}`, () => {
    const one = made(parts);
    assert.deepEqual(one.plateNames, ["body", "lid and skid", ...(parts.length > 1 ? ["phone holder"] : [])]);
    assert.equal(one.plates.length, one.plateNames.length);
    for (const plate of [...one.plates, one.design]) {
      const drawn = built(plate);
      const checks = checkDesign(wasm, drawn, read(plate));
      drawn.free();
      assert.deepEqual(checks.filter((/** @type {any} */ check) => check.answer === "problem").map((/** @type {any} */ check) => check.say), []);
    }
    assert.deepEqual(meeting(one.look), []);
    const ids = one.look.parts.map((/** @type {any} */ each) => each.id).sort();
    assert.deepEqual(ids, ["base", "lid", "skid", "board", "pico", "motor-left", "motor-right", "wheel-left", "wheel-right", "pack-motor", "pack-pico", ...(parts.length > 1 ? ["holder", "phone"] : [])].sort());
    const { parts: solids, free } = built(one.look);
    for (const each of solids.filter((/** @type {any} */ solid) => ["base", "lid", "skid", "holder"].includes(solid.id))) assert.equal(each.world.decompose().length, 1, `${each.id} is one piece`);
    free();
  });
}
test("each size at its least and its most either makes a body with nothing overlapping and on the bed, or says in plain words why it can't", () => {
  let good = 0;
  /** @type {string[]} */
  const said = [];
  const tries = [
    ...["wheels", "phone"].flatMap((id) => format.measures[id].flatMap((/** @type {any} */ one) => [one.least, one.most].map((mm) => ({ [id]: { [one.size]: mm } })))),
    { wheels: ends("least", "wheels"), phone: ends("least", "phone") },
    { wheels: ends("most", "wheels"), phone: ends("most", "phone") },
    { wheels: { behind: 30, pack_long: 75 }, phone: {} },
    { wheels: { motor_long: 30, motor_thick: 20, ears: 45, behind: 30, wheel: 80, tread: 20 }, phone: ends("most", "phone") },
  ];
  for (const sizes of tries) {
    const one = tried(["wheels", "phone"], sizes);
    if (one.problem !== undefined) {
      said.push(one.problem);
      continue;
    }
    good += 1;
    assert.deepEqual(meeting(one.look), [], JSON.stringify(sizes));
    for (const plate of [...one.plates, one.design]) {
      const drawn = built(plate);
      const checks = checkDesign(wasm, drawn, read(plate));
      drawn.free();
      assert.deepEqual(checks.filter((/** @type {any} */ check) => check.answer === "problem").map((/** @type {any} */ check) => check.say), [], JSON.stringify(sizes));
    }
  }
  assert.ok(good >= tries.length - 5, `${good} of ${tries.length}: ${said.join(" | ")}`);
  assert.ok(said.every((words) => /^(The|Wheels) [^{}]+\.$/.test(words)));
});

test("what it can't make it says why", () => {
  assert.match(tried(["wheels"], {}, "full").problem, /half-size breadboard/);
  assert.match(tried(["wheels"], { wheels: { wheel: 40, motor_thick: 20 } }).problem, /off the floor/);
  assert.match(tried(["wheels"], { wheels: { motor_long: 30, ears: 26 } }).problem, /ears/);
  assert.match(tried(["wheels"], { wheels: { pack_long: 75, pack_wide: 70, cells_wide: 70, behind: 30, ears: 45 } }).problem, /printer's bed/);
});

test("it stands level: the wheels and the skid touch the same floor, and nothing else reaches it", () => {
  for (const sizes of [{}, { wheels: { wheel: 80 } }, { wheels: { wheel: 45 } }]) {
    const one = made(["wheels", "phone"], sizes);
    const { parts, free } = built(one.look);
    const lowest = Object.fromEntries(parts.map((/** @type {any} */ each) => [each.id, each.min[2]]));
    free();
    assert.ok(Math.abs(lowest.skid + one.robot.low) < 0.05 && Math.abs(lowest["wheel-left"] + one.robot.low) < 0.05 && Math.abs(lowest["wheel-right"] + one.robot.low) < 0.05, JSON.stringify(lowest));
    for (const [id, low] of Object.entries(lowest)) if (!/^(skid|wheel)/.test(id)) assert.ok(low >= -0.001, id);
    assert.equal(one.robot.skid.at[2], -one.robot.low);
    assert.ok(one.robot.low >= robotRules.skid.least);
    for (const side of [-1, 1]) assert.ok(plasticIn(one, "base", [5.5, 5.5, 1], [side * robotRules.skid.screws, one.robot.skid.at[1], 3]) > 20, "a skid screw's head has plastic all round under it");
  }
});

test("the wheels are 150 mm apart as the program expects, turn clear of the body, the ears and the phone, and sit on the motors' shafts", () => {
  const one = made(["wheels", "phone"]);
  const [left, right] = one.robot.motors;
  assert.deepEqual([left.side, right.side], ["left", "right"]);
  assert.ok(left.wheelAt[0] > 0 && right.wheelAt[0] < 0, "forward is -y, so the robot's own left is +x");
  assert.ok(Math.abs(left.wheelAt[0] - right.wheelAt[0] - 150) < 0.01);
  const { parts, free } = built(one.look);
  const the = (/** @type {string} */ id) => parts.find((/** @type {any} */ each) => each.id === id);
  for (const side of ["left", "right"]) {
    for (const id of ["base", "lid", "phone", "holder"]) assert.ok(the(`wheel-${side}`).world.minGap(the(id).world, 20) > 2.5, `${side} wheel and ${id}`);
    const { min, max } = the(`motor-${side}`);
    const hub = the(`wheel-${side}`);
    assert.ok(Math.min(max[0], hub.max[0]) - Math.max(min[0], hub.min[0]) > 2, "its shaft goes into the wheel");
  }
  free();
  for (const tread of [4, 8]) assert.ok(Math.abs(made(["wheels"], { wheels: { tread } }).robot.motors[0].wheelAt[0] - 75) < 0.01);
});

test("a motor goes in from outside with its ears flat on the wall, a screw bites behind each, and a cable tie can go round it", () => {
  const one = made(["wheels"]);
  const { base, screw } = { base: "base", screw: robotRules.servo.screw };
  for (const s of [1, -1]) {
    const motor = one.robot.motors.find((/** @type {any} */ each) => Math.sign(each.at[0]) === s);
    const wallAt = one.outside[0] / 2;
    const z = one.robot.axle.z;
    assert.ok(plasticIn(one, base, [23.4, 23.2, 12.5], [s * (wallAt - 4.8), motor.at[1], z - 6.25]) < 0.01, "the body's way in is clear");
    for (const end of [1, -1]) {
      const y = motor.at[1] + end * 13.95;
      assert.ok(plasticIn(one, base, [4.8, 1, 1], [s * (wallAt - 2.4), y, z - 0.5]) < 0.01, "a hole for its screw");
      assert.ok(plasticIn(one, base, [4.8, 3, 3], [s * (wallAt - 2.4), y, z - 1.5]) > (9 - Math.PI * screw ** 2) * 4.8 * 0.9, "plastic all round it");
      assert.ok(plasticIn(one, base, [4, 1.4, 4], [s * (wallAt - 2 - 3 - 0.5 - 2.25), motor.at[1] + end * (11.6 + 1.4 + 0.9), -1]) < 0.01, "a slot for a cable tie");
    }
  }
});

test("both battery boxes, the board's wires and the Pico's USB plug have room, and all come out with the lid off", () => {
  for (const sizes of [{}, { wheels: { tread: 20 } }, { wheels: { motor_long: 20, motor_thick: 10 } }]) {
    const one = made(["wheels", "phone"], sizes);
    const lid = one.look.parts.find((/** @type {any} */ each) => each.id === "lid");
    const at = (/** @type {string} */ id) => one.look.parts.find((/** @type {any} */ each) => each.id === id);
    assert.ok(one.inside.top - (at("board").at[2] + 9) >= 19, "a plug and its wire's bend");
    for (const id of ["pack-motor", "pack-pico", "board"]) {
      const { size } = at(id).shape;
      assert.ok(plasticIn(one, "base", [size[0], size[1], 60], at(id).at) < 0.01, `${id} lifts straight out`);
    }
    const pico = at("pico");
    const edge = pico.at[0] - pico.shape.size[0] / 2;
    assert.ok(edge + one.inside.wall >= 30, `${edge + one.inside.wall} mm for the plug`);
    assert.ok(plasticIn(one, "base", [30, 11, 7], [edge - 15, pico.at[1], pico.at[2] + 1]) < 0.01);
    assert.ok(plasticIn(one, "lid", [38, 16, 4], [0, one.robot.packs[0].at[1] + 20.5, lid.at[2] - 1]) < 60, "a finger gets to the motors' battery box");
  }
});

test("the phone's back camera sees forward, wherever it is within 45 mm of either end, past the holder, the body and the wheels", () => {
  for (const sizes of [{}, { phone: ends("least", "phone") }, { phone: ends("most", "phone"), wheels: { wheel: 80 } }]) {
    const one = made(["wheels", "phone"], sizes);
    const { at, size } = one.robot.phone;
    const front = at[1] - size[1] / 2;
    const { parts, free } = built({
      ...one.look,
      parts: [...one.look.parts, ...[1, -1].flatMap((s) => [12, size[2] - 12].map((up) => ({ id: `sees${s === 1 ? "a" : "b"}${up > 20 ? "high" : "low"}`, name: "sees", colour: "grey", at: [s * (size[0] / 2 - 18), front - 0.2, at[2] + up], turn: [90, 0, 0], shape: { kind: "cone", r: 4, top: 4 + 200 * Math.tan((33 * Math.PI) / 180), h: 200 }, does: "" })))],
    });
    for (const seen of parts.filter((/** @type {any} */ each) => each.id.startsWith("sees"))) for (const other of parts) if (!other.id.startsWith("sees")) assert.ok(shared(seen, other) < 0.01, `${other.id} is in the picture of a camera at ${seen.id}`);
    free();
  }
});

const grams = { cell: 27, box: 15, board: 45, pico: 6, wires: 15, motor: 9, wheel: 10, phone: 180, plastic: 1.24 * 0.9 };
/** @param {any} one */
const balance = (one) => {
  const { parts, free } = built(one.look);
  const heavy = /** @type {Record<string, number>} */ ({ board: grams.board + grams.wires, pico: grams.pico, "motor-left": grams.motor, "motor-right": grams.motor, "wheel-left": grams.wheel, "wheel-right": grams.wheel, "pack-motor": 4 * grams.cell + grams.box, "pack-pico": 3 * grams.cell + grams.box, phone: grams.phone });
  let [all, x, y, z] = [0, 0, 0, 0];
  for (const each of parts) {
    const mass = heavy[each.id] ?? (each.volume / 1000) * grams.plastic;
    all += mass;
    x += (mass * (each.min[0] + each.max[0])) / 2;
    y += (mass * (each.min[1] + each.max[1])) / 2;
    z += (mass * (each.min[2] + each.max[2])) / 2;
  }
  free();
  const back = y / all - one.robot.axle.y;
  const up = z / all + one.robot.low;
  return { all, side: x / all, back, up, base: one.robot.skid.at[1] - one.robot.axle.y, tips: back / up };
};

test("its weight is between the axle and the skid, most of it on the wheels, and stopping hard doesn't tip it on its nose", () => {
  for (const [parts, sizes] of /** @type {[string[], any][]} */ ([[["wheels", "phone"], {}], [["wheels"], {}], [["wheels", "phone"], { wheels: { wheel: 80 } }]])) {
    const it = balance(made(parts, sizes));
    if (process.env.ROBOT_SUMS !== undefined) console.log(parts.join("+"), JSON.stringify(sizes), Object.entries(it).map(([name, value]) => `${name} ${value.toFixed(2)}`).join(", "));
    assert.ok(Math.abs(it.side) < 6, `${it.side} mm to one side`);
    assert.ok(it.back > 15 && it.back < it.base * 0.55, `${it.back} mm behind the axle, of ${it.base}`);
    assert.ok(it.tips > (sizes.wheels === undefined ? 0.8 : 0.65), `it would nose over at ${it.tips} g`);
    assert.ok(it.tips * 9.81 > 1.5 * (0.35 / 0.1), "half as much again as stopping from 0.35 m/s in a tenth of a second takes");
  }
});

test("each motor's lead has a way past its body, at whichever end it leaves, and the screws keep their plastic", () => {
  for (const sizes of [usual, { ...usual, motor_thick: 10 }, { ...usual, motor_long: 30, motor_thick: 20, ears: 45 }]) {
    const one = made(["wheels"], { wheels: sizes });
    for (const motor of one.robot.motors) {
      const s = Math.sign(motor.at[0]);
      const [off, z] = [sizes.motor_long / 2 + 1, motor.at[2] + 0.1];
      for (const end of [1, -1]) {
        assert.ok(plasticIn(one, "base", [4.8, 1.2, 2.2], [s * (one.outside[0] / 2 - 2.4), motor.at[1] + end * off, z]) < 0.01, "room for the lead");
        const y = motor.at[1] + (end * (sizes.motor_long + sizes.ears)) / 4;
        assert.ok(plasticIn(one, "base", [4.8, 2, 2.4], [s * (one.outside[0] / 2 - 2.4), y, one.robot.axle.z - 1.2]) > (4.8 - Math.PI * robotRules.servo.screw ** 2) * 4.8 * 0.95, "plastic all round the screw");
      }
    }
  }
});

test("the Pico's lead drops into two slots from the rim and loops out by its USB socket, clear of the wheel, and the lid still goes on over it", () => {
  for (const sizes of [{}, { wheels: { wheel: 80 } }, { wheels: ends("least", "wheels") }]) {
    const one = tried(["wheels", "phone"], sizes);
    if (one.problem !== undefined) continue;
    const [x, y, z] = one.robot.stop;
    const wallAt = -one.outside[0] / 2;
    assert.ok(x < wallAt && x > wallAt - 6);
    const pico = one.look.parts.find((/** @type {any} */ each) => each.id === "pico");
    assert.ok(Math.abs(y - 7 - pico.at[1]) < 0.01, "the way out is in line with the socket");
    for (const at of [y - 7, y + 7]) {
      assert.ok(plasticIn(one, "base", [3, 5, 30], [wallAt + 1, at, z - 2]) < 0.01, "open to the rim");
      for (const id of ["base", "lid"]) assert.ok(plasticIn(one, id, [8, 5, 5], [wallAt + 2, at, z - 2.5]) < 0.01, `the ${id} leaves the lead alone`);
    }
    assert.ok(plasticIn(one, "base", [1, 6, 10], [wallAt + 1, y, z - 2]) > 50, "a post of wall between them");
    const right = one.robot.motors[1];
    const back = right.wheelAt[1] + one.robot.wheel.d / 2;
    if (process.env.ROBOT_SUMS !== undefined) console.log("loop", y - 10 - back, "mm behind the wheel");
    assert.ok(y - 10 > back, `the loop is ${y - 10 - back} mm behind the wheel`);
  }
});

test("the front wall is whole", () => {
  const one = made(["wheels", "phone"]);
  assert.ok(plasticIn(one, "base", [40, 1, 20], [0, -one.outside[1] / 2 + 1, 4]) > 799);
});

test("a band or tie goes under the holder and over the phone, twice, clear of the camera", () => {
  for (const sizes of [{}, { phone: ends("least", "phone"), wheels: { wheel: 45 } }, { phone: ends("most", "phone") }]) {
    const one = made(["wheels", "phone"], sizes);
    const { at, size } = one.robot.phone;
    const top = one.outside[2];
    for (const x of [12, -12]) {
      const [front, back] = [at[1] - 4.25 - (size[1] + 0.8) / 2 + 0.05, at[1] + 5.25 + (size[1] + 0.8) / 2 - 0.05];
      for (const y of [front, back]) assert.ok(plasticIn(one, "holder", [5, 2, 60], [x, y, top]) < 0.01, "straight up in front and behind");
      assert.ok(plasticIn(one, "holder", [3, back - front, 1.4], [x, (front + back) / 2, top]) < 0.01, "and through underneath");
      assert.ok(Math.abs(x) + 3 < size[0] / 2 - 18 - 4, "beside the camera");
    }
  }
});

test("it says when stopping hard could tip it, by the same sum as the whole robot weighed", () => {
  const seen = new Set();
  for (const [parts, sizes] of /** @type {[string[], any][]} */ ([
    [["wheels"], {}],
    [["wheels", "phone"], {}],
    [["wheels", "phone"], { wheels: { wheel: 80 } }],
    [["wheels", "phone"], { wheels: { wheel: 80, cells_wide: 20 } }],
    [["wheels", "phone"], { wheels: { wheel: 80, pack_wide: 25, cells_wide: 20 }, phone: ends("most", "phone") }],
    [["wheels", "phone"], { wheels: { wheel: 80, pack_wide: 25, pack_long: 50, behind: 10, cells_wide: 20 }, phone: ends("most", "phone") }],
  ])) {
    const one = made(parts, sizes);
    const { tips } = balance(one);
    if (process.env.ROBOT_SUMS !== undefined) console.log("tippy", one.robot.tippy, tips.toFixed(3), JSON.stringify(sizes));
    if (Math.abs(tips - 0.55) > 0.03) assert.equal(one.robot.tippy, tips < 0.55, `${tips} g ${JSON.stringify(sizes)}`);
    seen.add(one.robot.tippy);
  }
  assert.equal(seen.size, 2);
});
