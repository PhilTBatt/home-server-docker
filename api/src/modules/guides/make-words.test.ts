import assert from "node:assert/strict";
import { test } from "node:test";
import { footprint, readCircuit, type Board, type Circuit, type Hole, type Kind, type Part } from "../circuits/model.js";
import { starters } from "../circuits/starters.js";
import { guideById, sayMost, type GuideStep } from "./guides.js";
import { guideFrom } from "./make.js";
import { pinStates, statesOf, troubleIn, workedOut } from "./sums.js";

const pico: Part = { id: "pico1", kind: "pico", at: footprint("pico", "full", "c1", 0) as Hole[] };
const wired = (parts: Part[], wires: [Hole, Hole][], board: Board = "full"): Circuit => {
  const read = readCircuit({ v: 1, board, parts, wires: wires.map(([from, to], index) => ({ id: `w${index + 1}`, from, to, colour: "red" })), code: "" });
  assert.ok("circuit" in read, JSON.stringify(read));
  return read.circuit;
};
const starter = (id: string): Circuit => (starters.find((one) => one.id === id) as (typeof starters)[number]).circuit;
const stepsOf = (circuit: Circuit): readonly GuideStep[] => guideFrom(circuit, { id: "circuit-0a1b2c3d", title: "Words" }).steps;
const of = (circuit: Circuit, id: string): GuideStep => stepsOf(circuit).find((step) => step.id === id) as GuideStep;

test("a sensor's pins are gone by their names, since makers put them in different orders", () => {
  for (const [id, part] of [["weather-sensor", "bme1"], ["tilt-sensor", "imu1"], ["light-meter", "veml1"]] as const) assert.match(of(starter(id), part).say, /makers differ: if yours run in another order, each wire goes to its name, not to the hole\.$/, id);
});

test("a small screen's guide has him read its four letters before its first wire, whichever order it's drawn in, and each wire goes to its own letters", () => {
  const vcc = starter("small-screen");
  const gnd: Circuit = { ...vcc, parts: vcc.parts.map((part) => (part.kind === "oled" ? { ...part, at: ["a30", "a31", "a32", "a33"] } : part)), wires: vcc.wires.map((wire) => (wire.id === "w3" ? { ...wire, from: "e31", to: "bp31" } : wire.id === "w4" ? { ...wire, from: "e30", to: "bn30" } : wire)) };
  for (const [circuit, drawn, other, columns] of [[vcc, "VCC GND SCL SDA", "GND", ["e30", "e31"]], [gnd, "GND VCC SCL SDA", "VCC", ["e31", "e30"]]] as const) {
    const steps = stepsOf(circuit);
    const screen = steps.findIndex((step) => step.part === "oled1");
    assert.ok((steps[screen]?.say ?? "").includes(`Read the four letters printed by its pins first: this is drawn ${drawn}. If yours says ${other} first, swap the `), steps[screen]?.say);
    assert.deepEqual(steps.slice(0, screen).filter((step) => step.kind === "wire"), [], "before any wire");
    const [red, black] = columns.map((hole) => steps.find((step) => step.mark?.wire?.from === hole)) as [GuideStep, GuideStep];
    assert.match(red.say, new RegExp(`^Red wire from ${columns[0]}, in line with the small screen's VCC, to the top plus rail`));
    assert.match(black.say, new RegExp(`^Black wire from ${columns[1]}, in line with the small screen's GND, to the top minus rail`));
    assert.equal(steps.some((step) => step.id === "stop" || step.id === "mind"), false, drawn);
  }
});

test("a wire to a sensor's address pin is said to set its address, never to be where it gets its power", () => {
  const tilt = (id: string, from: Hole): Part => ({ id, kind: "imu", at: (footprint("imu", "full", from, 0) as Hole[]).reverse() });
  const both = wired([pico, tilt("imu1", "a30"), tilt("imu2", "a40")], [["j5", "bp5"], ["j3", "bn3"], ["e37", "bp37"], ["e36", "bn36"], ["c35", "j19"], ["d34", "j20"], ["e47", "bp47"], ["e46", "bn46"], ["c45", "i19"], ["d44", "i20"], ["e41", "bp41"]]);
  assert.match(of(both, "w11").say, /in line with the tilt sensor's AD0, to the top plus rail at column 41\. That sets which of its two addresses the tilt sensor at a47 answers at\.$/);
  assert.match(of(both, "w7").say, /That's where the tilt sensor at a47 gets its power\.$/);
});

test("the screen's backlight resistor has a place to go: the step for wire 15 says it goes there instead, and a drawing with one already says neither", () => {
  const screen = starter("lcd-screen");
  assert.match(of(screen, "lcd1").say, /put 220 ohms in line with 15\.$/);
  assert.match(of(screen, "w13").say, /^Red wire from e38, .*This one is 15, so a 220 ohm resistor goes here in place of the wire\.$/);
  assert.doesNotMatch(of(screen, "w4").say, /220/, "only that one");
  const fitted: Circuit = { ...screen, parts: [...screen.parts, { id: "r2", kind: "resistor", at: ["e38", "bp42"], value: 220 }], wires: screen.wires.filter((wire) => wire.id !== "w13") };
  assert.doesNotMatch(stepsOf(fitted).map((step) => step.say).join(" "), /220 ohms in line|in place of the wire/);
});

test("a resistor or a diode across two holes stands on its end, and a buzzer's stiff legs are bent or wired", () => {
  const across = (kind: Kind, id: string, at: Hole[]): string => of(wired([pico, { id, kind, at, ...(kind === "resistor" ? { value: 330 } : {}) }], []), id).say;
  assert.match(across("resistor", "r1", ["b30", "b32"]), /too close for it to lie flat, so stand it on one end\./);
  assert.match(across("diode", "d1", ["b30", "b32"]), /stand it on one end/);
  assert.doesNotMatch(across("resistor", "r1", ["b30", "b33"]), /stand it/);
  assert.match(across("buzzer", "bz1", ["b30", "b34"]), /They're stiff, so bend them out gently, or run a jumper wire to one\.$/);
  assert.doesNotMatch(across("buzzer", "bz1", ["b30", "b33"]), /stiff/);
});

test("a rail used on both halves of a full board says to join it where its line has a gap, and a short one or a half board doesn't", () => {
  const gap = /If its printed line has a gap half way, join the two halves with a short wire\.$/;
  for (const wire of ["w1", "w2"]) assert.match(of(starter("room-board"), wire).say, gap, wire);
  assert.doesNotMatch(of(starter("pico-blink"), "w1").say, /gap/, "nothing on it past the middle");
  assert.doesNotMatch(stepsOf(starter("practice")).map((step) => step.say).join(" "), /printed line/, "a half board's rails run right along");
  for (const id of ["room", "room-box"]) assert.match(guideById(id)?.steps.find((step) => step.id === "power")?.say ?? "", /have a gap half way, join each rail's two halves with a short wire\.$/, id);
});

test("a big capacitor across what's being metered gives one chirp, and he's told so", () => {
  const strip: Part = { id: "px1", kind: "strip", at: ["bp40", "a40", "bn40"], count: 8 };
  const across = (value: number): string => of(wired([pico, strip, { id: "c1", kind: "capacitor", at: ["bp30", "bn30"], value }], [["j1", "bp1"], ["j3", "bn3"]]), "check").say;
  assert.match(across(1e-3), /must not beep between VBUS.* One short chirp is the big capacitor filling\./);
  assert.doesNotMatch(across(1e-5), /chirp/);
  assert.ok(across(1e-3).length <= sayMost);
});

test("no wire's moved with the power in: the written guides say which plug to pull, and check with the meter after", () => {
  const say = (guide: string, id: string): string => guideById(guide)?.steps.find((step) => step.id === id)?.say ?? "";
  assert.match(say("door-opener", "own-sensor"), /^Pull the operator's plug first\./);
  assert.match(say("door-opener", "coil"), /^Pull the 12 volt plug first\./);
  assert.match(say("door-opener", "relay"), /^Pull both plugs first\./);
  assert.match(say("shortcut-pad", "diode"), /Before the lead goes back in, the plus rail to the minus rail must still not beep\.$/);
  const strips = (guideById("strips")?.steps ?? []).map((step) => step.id);
  assert.deepEqual(strips.slice(strips.indexOf("inject"), strips.indexOf("limit") + 1), ["inject", "check", "look", "flash", "limit"]);
});

test("every pin and every button is tried, however many there are, so an LED with no resistor on the last pin is still caught", () => {
  const pins: Hole[] = ["b1", "b2", "b4", "b5", "b6", "b7", "b9", "b10", "b11", "b12", "b14", "b15", "b16", "b17", "b19", "b20", "i20", "i19", "i17", "i16", "i15", "i14", "i12", "i10", "i9"];
  const buttons = Array.from({ length: 11 }, (_, index): Part => ({ id: `btn${index + 1}`, kind: "button", at: [`e${22 + index * 3}`, `e${24 + index * 3}`, `f${22 + index * 3}`, `f${24 + index * 3}`] }));
  const pads: Hole[] = [...buttons.map((button) => (button.at[0] as Hole).replace("e", "a")), ...buttons.map((button) => (button.at[1] as Hole).replace("e", "a")), "a57", "a59"];
  const circuit = wired([pico, ...buttons, { id: "led1", kind: "led", at: ["c61", "c63"], colour: "green" }], [...pads.map((hole, index): [Hole, Hole] => [pins[index] as Hole, hole]), ["i7", "a61"], ["a63", "tn63"], ["b3", "tn3"]]);
  const states = statesOf(circuit);
  assert.ok(states.length > 30, `${states.length}`);
  assert.deepEqual(states[states.length - 1], { high: [28] });
  assert.match(troubleIn(circuit)?.say ?? "", /GP28 pin would have to give/);
  assert.equal(workedOut(circuit, { high: [28] }), workedOut(circuit, { high: [28] }), "and each is worked out once");
  assert.notEqual(workedOut(circuit, { high: [28] }), workedOut(circuit, { low: [28] }));
  assert.ok(pinStates(circuit).length > 20);
});
