import assert from "node:assert/strict";
import { test } from "node:test";
import { readCircuit, type Circuit, type Hole, type Part } from "../circuits/model.js";
import { starters } from "../circuits/starters.js";
import { faultsIn, guardOf } from "./faults.js";
import { guideFrom } from "./make.js";
import { netsOf } from "./nets.js";
import { statesOf, troubleIn, workedOut } from "./sums.js";

const pico: Part = { id: "pico1", kind: "pico", at: Array.from({ length: 40 }, (_, index) => (index < 20 ? `c${index + 1}` : `h${40 - index}`)) as Hole[] };
const wired = (parts: Part[], wires: [Hole, Hole][], board: "half" | "full" = "full"): Circuit => {
  const read = readCircuit({ v: 1, board, parts, wires: wires.map(([from, to], index) => ({ id: `w${index + 1}`, from, to, colour: "red" })), code: "" });
  assert.ok("circuit" in read, JSON.stringify(read));
  return read.circuit;
};
const driven = (...more: Part[]): Circuit => wired([pico, { id: "q1", kind: "npn", at: ["h30", "h31", "h32"] }, { id: "r1", kind: "resistor", at: ["i20", "i31"], value: 1000 }, ...more], [["j1", "bp1"], ["j3", "bn3"], ["j30", "bn30"]]);
const motor: Part = { id: "mot1", kind: "motor", at: ["bp35", "j32"] };
const steps = (circuit: Circuit): { id: string; say: string; part?: string }[] => guideFrom(circuit, { id: "circuit-0a1b2c3d", title: "Coils" }).steps.map(({ id, say, part }) => ({ id, say, ...(part === undefined ? {} : { part }) }));

test("a motor with no diode across it is said before he builds it, with what it can harm and which way round to put one", () => {
  assert.deepEqual(steps(driven(motor))[0], { id: "mind", say: "One thing before you start. There's no diode across the motor. Its coil kicks back a jolt when it stops, which can kill the transistor. Add a diode across it in the studio, striped end on its plus side, then start again." });
  assert.match(steps(driven({ id: "bz1", kind: "buzzer", at: ["bp35", "j32"] }))[0]?.say ?? "", /There's no diode across the buzzer\./);
  const button = wired([{ id: "bat1", kind: "battery", at: ["tp3", "tn3"], value: 6 }, { id: "btn1", kind: "button", at: ["e8", "e10", "f8", "f10"] }, { id: "mot1", kind: "motor", at: ["a10", "tn12"] }], [["tp8", "a8"]], "half");
  assert.match(steps(button)[0]?.say ?? "", /There's no diode across the motor\. .* whatever switches it\./);
  assert.equal(steps(driven(motor, { id: "d1", kind: "diode", at: ["i32", "bp32"] })).some((step) => step.id === "mind" || step.id === "stop"), false, "with one the right way round there's nothing to say");
});

test("a motor's diode drawn backwards stops the build, and is never said to soak up the kick", () => {
  const circuit = driven(motor, { id: "d1", kind: "diode", at: ["bp32", "i32"] });
  const all = steps(circuit);
  assert.match(all[0]?.say ?? "", /^Stop first\. By the sums, the diode is drawn backwards across the motor, so the current goes straight through it instead and something burns out\./);
  assert.equal(all.some((step) => step.id === "power-pico"), false, "it's never powered");
  const own = all.find((step) => step.part === "d1")?.say ?? "";
  assert.doesNotMatch(own, /soaks up/);
  assert.match(own, /lets the current straight past the motor, so turn it round/);
  assert.equal(guardOf(circuit, netsOf(circuit), circuit.parts.find((part) => part.id === "d1") as Part)?.way, "backwards");
  const right = driven(motor, { id: "d1", kind: "diode", at: ["i32", "bp32"] });
  assert.match(steps(right).find((step) => step.part === "d1")?.say ?? "", /It soaks up the motor's kick when it stops\./);
});

test("an LED or a diode drawn backwards is said first, by name, on a battery and on a Pico's pin", () => {
  const lamp = (at: [Hole, Hole], ...more: Part[]): Circuit => wired([{ id: "bat1", kind: "battery", at: ["tp3", "tn3"], value: 9 }, { id: "r1", kind: "resistor", at: ["tp8", "a8"], value: 470 }, { id: "led1", kind: "led", at, colour: "red" }, ...more], [["a12", "tn12"]], "half");
  assert.match(steps(lamp(["c12", "c8"]))[0]?.say ?? "", /By the sums the red LED is drawn backwards, with its long leg on the minus side, so it never lights\./);
  assert.notEqual(steps(lamp(["c8", "c12"]))[0]?.id, "mind");
  const blink = (at: [Hole, Hole]): Circuit => wired([pico, { id: "r1", kind: "resistor", at: ["b20", "b24"], value: 330 }, { id: "led1", kind: "led", at, colour: "red" }], [["a28", "a18"]]);
  assert.equal(steps(blink(["c28", "c24"]))[0]?.id, "mind");
  assert.notEqual(steps(blink(["c24", "c28"]))[0]?.id, "mind");
  const series = (at: [Hole, Hole]): Circuit => wired([{ id: "bat1", kind: "battery", at: ["tp3", "tn3"], value: 9 }, { id: "r1", kind: "resistor", at: ["tp8", "a8"], value: 330 }, { id: "d1", kind: "diode", at }, { id: "led1", kind: "led", at: ["d14", "d18"], colour: "red" }], [["a18", "tn18"]], "half");
  assert.match(steps(series(["b14", "b8"]))[0]?.say ?? "", /By the sums the diode is drawn backwards, so it blocks the current and the red LED never lights\./);
  assert.notEqual(steps(series(["b8", "b14"]))[0]?.id, "mind");
});

test("nothing is said about a starter: they're all drawn right", () => {
  for (const { id, circuit } of starters) assert.deepEqual(faultsIn(circuit, netsOf(circuit)), { stop: null, minds: [] }, id);
});

test("a diode from the switched side straight to the supply counts across a buzzer with a resistor in line, and one the wrong way round there doesn't", () => {
  const parts = (diode: Hole[]): Part[] => [pico, { id: "r1", kind: "resistor", at: ["b28", "b32"], value: 330 }, { id: "q1", kind: "npn", at: ["c31", "c32", "c33"] }, { id: "d1", kind: "diode", at: diode }, { id: "r2", kind: "resistor", at: ["tp37", "a37"], value: 100 }, { id: "bz1", kind: "buzzer", at: ["d37", "d33"] }];
  const kit = (diode: Hole[]): Circuit => wired(parts(diode), [["j1", "tp1"], ["b18", "tn18"], ["a20", "a28"], ["a31", "tn31"]]);
  const all = steps(kit(["b33", "tp33"]));
  assert.equal(all.some((step) => step.id === "mind" || step.id === "stop"), false, all[0]?.say);
  assert.match(all.find((step) => step.part === "d1")?.say ?? "", /It soaks up the buzzer's kick when it stops\./);
  assert.match(steps(kit(["tp33", "b33"]))[0]?.say ?? "", /^Stop first\./, "backwards it's a short through the transistor");
});

test("a circuit the sums can't settle says first that its volts weren't checked, and an ordinary one never does", () => {
  const odd = (circuit: Circuit, id: string): Circuit => ({ ...circuit, parts: circuit.parts.map((part) => (part.id === id ? { ...part, value: Number.NaN } : part)) });
  const starter = (id: string): Circuit => (starters.find((one) => one.id === id) as (typeof starters)[number]).circuit;
  for (const circuit of [odd(starter("distance-sensor"), "r1"), odd(starter("one-led"), "r1")]) {
    assert.equal(workedOut(circuit), null);
    assert.deepEqual(steps(circuit)[0], { id: "mind", say: "One thing before you start. The sums wouldn't settle for all of this one, so a short or too many volts could be missed. Check every power lead against the drawing before you plug it in." });
  }
  assert.match(steps(odd(driven(motor), "r1")).map((step) => step.say).slice(0, 2).join(" "), /wouldn't settle .* There's no diode across the motor\./);
  for (const { id, circuit } of starters) assert.equal(steps(circuit).some((step) => step.say.includes("so a short or too many volts could be missed")), false, id);
});

test("however many states a big circuit has, its last pin is still tried", () => {
  const sensors = Array.from({ length: 30 }, (_, index): Part => ({ id: `ldr${index + 1}`, kind: "ldr", at: [`a${index + 22}`, `b${index + 22}`], set: 0.5 }));
  const circuit = wired([pico, ...sensors, { id: "led1", kind: "led", at: ["c61", "c63"], colour: "green" }], [["i7", "a61"], ["a63", "tn63"], ["b3", "tn3"]]);
  assert.deepEqual(statesOf(circuit).at(-1), { high: [28] });
  assert.match(troubleIn(circuit)?.say ?? "", /GP28 pin would have to give/);
  assert.equal(steps(circuit)[0]?.id, "stop");
});
