// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { bundled } from "./forge-rig.js";
import { bench, keyNames } from "./gadget-pico-rig.js";

const format = await bundled("./src/gadget/format.ts");
const layout = await bundled("./src/gadget/layout.ts");

/** @param {string[]} parts @param {any} [more] */
const gadget = (parts, more = {}) => {
  const read = format.readGadget({ v: 1, name: "Example", board: "auto", first: "vcc", parts, sizes: {}, copies: {}, ...more });
  assert.equal(read.problem, undefined);
  return read.gadget;
};
/** @param {string[]} parts @param {any} [more] */
const laid = (parts, more = {}) => {
  const made = layout.circuitFor(gadget(parts, more));
  assert.equal(made.problem, undefined, made.problem);
  return made;
};
/** @param {any} circuit @param {string} id */
const legs = (circuit, id) => circuit.parts.find((/** @type {any} */ one) => one.id === id)?.at;

test("the pad's keypad, screen and one dial fit the half-size board, and a second dial or both room sensors with a screen take the full one", () => {
  assert.equal(laid(["keypad", "oled"]).circuit.board, "half");
  const pad = laid(["keypad", "oled", "dial"]).circuit;
  assert.equal(pad.board, "half");
  assert.deepEqual(legs(pad, "oled1"), ["a23", "a22", "a24", "a25"]);
  assert.deepEqual(legs(pad, "kp1"), ["j23", "j24", "j25", "j26", "j27", "j28", "j29", "j30"]);
  assert.equal(laid(["keypad", "oled", "dial", "dialtwo"]).circuit.board, "full");
  assert.equal(laid(["air", "light"]).circuit.board, "half");
  assert.equal(laid(["oled", "air", "light"]).circuit.board, "full");
  assert.match(layout.circuitFor(gadget(["keypad", "oled", "dial", "dialtwo"], { board: "half" })).problem, /more room/);
});

test("a screen whose ground pin comes first is wired the other way round", () => {
  assert.deepEqual(legs(laid(["oled"], { first: "gnd" }).circuit, "oled1"), ["a22", "a23", "a24", "a25"]);
});

test("every mix of parts that's allowed gives a circuit that reads, with each part's power and signals wired", () => {
  let tried = 0;
  for (let mix = 0; mix < 2 ** format.partIds.length; mix += 1) {
    const parts = format.partIds.filter((/** @type {string} */ _, /** @type {number} */ index) => (mix >> index) & 1);
    if (format.partsProblem(parts) !== null) continue;
    const { circuit, ids } = laid(parts);
    assert.deepEqual(Object.keys(ids).sort(), parts.filter((/** @type {string} */ id) => id !== "phone").sort());
    const wired = new Set(circuit.wires.flatMap((/** @type {any} */ one) => [one.from, one.to]).filter((/** @type {string} */ hole) => !/^b[pn]/.test(hole)).map((/** @type {string} */ hole) => `${hole.slice(1)}${"abcde".includes(hole.charAt(0)) ? "low" : "high"}`));
    for (const part of circuit.parts) {
      if (part.kind === "pico" || parts.includes("wheels")) continue;
      part.at.forEach((/** @type {string} */ hole, /** @type {number} */ leg) => {
        const loose = part.kind === "bme" ? leg > 3 : part.kind === "veml" && leg === 1;
        assert.equal(wired.has(`${hole.slice(1)}${"abcde".includes(hole.charAt(0)) ? "low" : "high"}`), !loose, `${part.id} ${hole} in ${parts.join(" ")}`);
      });
    }
    tried += 1;
  }
  assert.ok(tried > 40, String(tried));
});

for (const parts of [["keypad", "oled"], ["keypad", "oled", "dial", "dialtwo"], ["oled", "air", "light"], ["door"]]) {
  test(`its own program runs on the pretend Pico: ${parts.join(", ")}`, () => {
    const { circuit } = laid(parts);
    const b = bench(circuit, circuit.code);
    const programs = layout.programsFor(parts);
    assert.equal(b.until(() => b.lines().some((/** @type {string} */ line) => line === `I am test-1 with ${programs.length} parts`), 8), true, b.state.text);
    b.go(0.5);
    if (parts.includes("keypad")) {
      for (let key = 1; key <= 16; key += 1) {
        const before = b.presses().length;
        b.key(key, true);
        assert.equal(b.until(() => b.presses().length > before, 1), true, `key ${key}`);
        b.go(0.1);
        b.key(key, false);
        b.go(0.2);
        assert.deepEqual(b.presses().slice(before).map((/** @type {any} */ one) => `${one.button} ${one.action}`), [`key-${keyNames[key - 1]} down`, `key-${keyNames[key - 1]} up`]);
      }
    }
    for (const [part, id, name] of [["dial", "dial1", "dial-1"], ["dialtwo", "dial2", "dial-2"]]) {
      if (!parts.includes(part)) continue;
      const before = b.presses().length;
      b.dial({ id, turn: 3 });
      assert.equal(b.until(() => b.presses().length > before, 1), true, id);
      assert.equal(b.presses().at(-1).button, name);
    }
    if (parts.includes("oled")) assert.match(b.picture("oled1"), /[^\s.0]/);
    if (parts.includes("air")) assert.match(b.state.text, /room sensors: air, light.*"temp": 21\.0/s);
    if (parts.includes("door")) assert.match(b.state.text, /door: (?:open|shut)/);
    assert.equal(b.state.error, null, b.state.text);
  });
}

const model = await bundled("./src/circuits/model.ts");

/** @param {any} circuit */
function joined(circuit) {
  /** @type {Map<string, string>} */
  const up = new Map();
  const strip = (/** @type {string} */ hole) => (/^[bt][pn]/.test(hole) ? hole.slice(0, 2) : `${hole.slice(1)}${"abcde".includes(hole.charAt(0)) ? "low" : "high"}`);
  /** @param {string} one @returns {string} */
  const top = (one) => (up.has(one) ? top(/** @type {string} */ (up.get(one))) : one);
  for (const { from, to } of circuit.wires) if (top(strip(from)) !== top(strip(to))) up.set(top(strip(from)), top(strip(to)));
  return (/** @type {string} */ hole) => top(strip(hole));
}

for (const board of ["half", "full"]) {
  for (const parts of [["wheels"], ["wheels", "phone"]]) {
    test(`a robot's motors run from their own box, and its plus reaches no pin of the Pico: ${parts.join(", ")} on ${board}`, () => {
      const { circuit } = laid(parts, { board });
      const net = joined(circuit);
      const one = (/** @type {string} */ id) => circuit.parts.find((/** @type {any} */ part) => part.id === id);
      const box = one("bat1");
      const pico = one("pico1");
      assert.equal(circuit.board, board);
      assert.deepEqual([box.kind, box.value], ["battery", 6]);
      const plus = net(box.at[0]);
      const pinsOn = (/** @type {string} */ where) => model.picoPins.filter((/** @type {any} */ _, /** @type {number} */ index) => net(pico.at[index]) === where).map((/** @type {any} */ pin) => pin.name);
      assert.deepEqual(pinsOn(plus), []);
      assert.ok(pinsOn(net(box.at[1])).length > 0 && pinsOn(net(box.at[1])).every((/** @type {string} */ name) => name.includes("GND")), "only the minus is shared");
      for (const [side, gpio] of [["left", 0], ["right", 1]]) {
        const [ground, power, signal] = one(layout.motorIds[side]).at;
        assert.deepEqual([net(ground), net(power)], [net(box.at[1]), plus], side);
        assert.deepEqual(pinsOn(net(signal)), [model.picoPins.find((/** @type {any} */ pin) => pin.gpio === gpio).name], side);
      }
    });
  }
}

const drivingHub = `import machine


def hub(method, path, body):
    if method != "POST" or path != "/api/drive/robot":
        return None
    if machine.mem32[0x4005800C] != 20:
        raise OSError(110)
    return 200, {"v": 1, "n": 2, "on": True, "go": True, "drive": 1, "slide": 0, "spin": 0, "top": 100, "wheels": "two", "trim": [0, 0, 0], "flip": [False, False, False]}
`;

test("the robot's own program turns both motors the way it drives through the drawn wires, and stops them when the hub goes quiet", () => {
  const { circuit } = laid(["wheels", "phone"]);
  const b = bench(circuit, circuit.code, { "hub_robot.py": drivingHub });
  b.pico.setHubReply(20);
  const pulses = () => [layout.motorIds.left, layout.motorIds.right].map((id) => b.state.kit?.servos.find((/** @type {any} */ one) => one.id === id)?.pulse ?? null);
  assert.equal(b.until(() => (pulses()[0] ?? 0) > 1900 && (pulses()[1] ?? 9999) < 1100, 12), true, `${JSON.stringify(pulses())}\n${b.state.text.slice(-600)}`);
  assert.match(b.state.text, /I am test-1 with 1 parts?/);
  b.go(1);
  assert.ok(Number(pulses()[0]) > 1900 && Number(pulses()[1]) < 1100, "it keeps going while the hub answers");
  b.pico.setHubReply(21);
  b.go(0.8);
  for (const pulse of pulses()) assert.ok(pulse === null || Math.abs(pulse - 1500) <= 2, JSON.stringify(pulses()));
  assert.equal(b.state.error, null, b.state.text);
});
