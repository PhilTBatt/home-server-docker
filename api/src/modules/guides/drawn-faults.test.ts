import assert from "node:assert/strict";
import { test } from "node:test";
import { footprint, readCircuit, type Circuit, type Hole, type Kind, type Part } from "../circuits/model.js";
import { starters } from "../circuits/starters.js";
import { drawnFaults, fedKinds } from "./drawn-faults.js";
import { faultsIn } from "./faults.js";
import { guideFrom } from "./make.js";
import { netsOf } from "./nets.js";

const pico: Part = { id: "pico1", kind: "pico", at: footprint("pico", "full", "c1", 0) as Hole[] };
const wired = (parts: Part[], wires: [Hole, Hole][]): Circuit => {
  const read = readCircuit({ v: 1, board: "full", parts, wires: wires.map(([from, to], index) => ({ id: `w${index + 1}`, from, to, colour: "red" })), code: "" });
  assert.ok("circuit" in read, JSON.stringify(read));
  return read.circuit;
};
const v3: [Hole, Hole][] = [["j5", "bp5"], ["j3", "bn3"]];
const v5: [Hole, Hole][] = [["j1", "bp1"], ["j3", "bn3"]];
const battery = (value: number, at: Hole[] = ["tp60", "tn60"]): Part => ({ id: "bat1", kind: "battery", at, value });
const strip = (at: Hole[], count = 8): Part => ({ id: "px1", kind: "strip", at, count });
const motor = (id: string, at: Hole[]): Part => ({ id, kind: "motor", at });
const first = (circuit: Circuit): string => guideFrom(circuit, { id: "circuit-0a1b2c3d", title: "Drawn" }).steps[0]?.say ?? "";
const minds = (circuit: Circuit): string[] => faultsIn(circuit, netsOf(circuit)).minds.map((one) => one.say);
const powered = (circuit: Circuit): boolean => guideFrom(circuit, { id: "circuit-0a1b2c3d", title: "Drawn" }).steps.some((step) => step.kind === "power");
const row = (letter: string, from: number, count: number): Hole[] => Array.from({ length: count }, (_, index) => `${letter}${from + index}`);
const laid: Readonly<Partial<Record<Kind, Partial<Part>>>> = { sht: { value: 21, set: 0.4 }, lux: { set: 0.4 }, pir: { set: 0 }, sonar: { value: 20 }, beam: { set: 1 }, strip: { count: 8 }, bme: { value: 21, set: 0.4, count: 43 }, veml: { set: 0.4 }, oled: { set: 0 }, dial: { value: 48 } };

test("every part with a plus and a minus of its own drawn the wrong way round stops the build, and the right way round doesn't", () => {
  const prefix: Readonly<Record<string, string>> = { strip: "px", servo: "srv", lcd: "lcd", sonar: "dist", imu: "imu", sht: "sht", lux: "lux", pir: "pir", beam: "beam", bme: "bme", veml: "veml", oled: "oled", dial: "dial" };
  const legs: Readonly<Record<string, number>> = { strip: 3, servo: 3, lcd: 16, sonar: 4, imu: 8, sht: 5, lux: 6, pir: 3, beam: 5, bme: 6, veml: 5, oled: 4, dial: 4 };
  assert.deepEqual(Object.keys(fedKinds).sort(), Object.keys(prefix).sort());
  const pair: Readonly<Record<string, [number, number]>> = { strip: [0, 2], servo: [1, 0], lcd: [1, 0], sonar: [0, 3], imu: [0, 1], sht: [0, 2], lux: [0, 2], pir: [0, 2], beam: [2, 4], bme: [0, 1], veml: [0, 2], oled: [1, 0], dial: [1, 0] };
  for (const kind of Object.keys(prefix) as Kind[]) {
    const part: Part = { id: `${prefix[kind]}1`, kind, at: row("a", 30, legs[kind] as number), ...laid[kind] };
    const [plus, minus] = pair[kind] as [number, number];
    const fed = (from: Hole, to: Hole): Circuit => wired([battery(4.5), part], [[`e${30 + plus}`, from], [`e${30 + minus}`, to]]);
    const back = fed("tn30", "tp31");
    assert.match(first(back), /^Stop first\. By the sums, .* are the wrong way round, which can kill it\./, kind);
    assert.equal(powered(back), false, `${kind} is never powered`);
    assert.deepEqual(drawnFaults(fed("tp30", "tn31"), netsOf(fed("tp30", "tn31"))).stops, [], kind);
  }
  assert.match(first(wired([pico, { id: "srv1", kind: "servo", at: ["bp30", "bn30", "a30"] }], [...v5, ["b20", "b30"]])), /the servo's red and brown leads are the wrong way round/);
});

test("9 volts into a part built for 5 or 3.3 stops the build, and a strip won't take 6 either", () => {
  assert.match(first(wired([battery(9), strip(["tp40", "a40", "tn40"])], [])), /^Stop first\. By the sums, the LED strip would get 9 volts, and it's built for 5\./);
  assert.match(first(wired([battery(6), strip(["tp40", "a40", "tn40"])], [])), /the LED strip would get 6 volts/);
  assert.match(first(wired([battery(9), { id: "dist1", kind: "sonar", at: ["tp40", "a40", "a41", "tn41"], value: 20 }], [])), /the distance sensor would get 9 volts, and it's built for 5/);
  assert.match(first(wired([battery(9), { id: "sht1", kind: "sht", at: row("a", 30, 5), value: 21, set: 0.4 }], [["e30", "tp30"], ["e32", "tn32"]])), /the temperature sensor would get 9 volts, and it's built for 3\.3/);
  assert.doesNotMatch(first(wired([battery(4.5), strip(["tp40", "a40", "tn40"])], [])), /^Stop/);
  assert.match(first(wired([battery(3), strip(["tp40", "a40", "tn40"])], [])), /gets 3 volts and is built for 5, so it won't light/);
});

test("a battery that runs what the Pico works has to share its ground, through any of the Pico's ground pins", () => {
  const servo: Part = { id: "srv1", kind: "servo", at: ["tn30", "tp30", "a30"] };
  const said = "The battery's minus isn't joined to the Pico's ground, so the Pico's signals have no way back and won't work. Join the two in the studio, then start again.";
  assert.deepEqual(minds(wired([pico, battery(6), servo], [["b20", "b30"]])), [said]);
  for (const pin of ["b3", "b8", "b13", "b18", "j18", "j13", "j8", "j3"]) assert.deepEqual(minds(wired([pico, battery(6), servo], [["b20", "b30"], [pin, "tn18"]])), [], pin);
  const lamp: Part[] = [{ id: "r1", kind: "resistor", at: ["tp50", "a50"], value: 470 }, { id: "led1", kind: "led", at: ["b50", "b54"], colour: "red" }];
  assert.deepEqual(minds(wired([pico, battery(9), ...lamp], [["a54", "tn54"]])), [], "a circuit of its own beside the Pico needs nothing joined");
});

test("what asks for more than the Pico's pins or a breadboard give is said, and the starters' own eight LEDs aren't", () => {
  assert.match(minds(wired([pico, strip(["bp40", "a40", "bn40"], 60)], [...v5, ["b20", "b40"]]))[0] ?? "", /^At full white 60 LEDs ask for 3\.6 amps, and USB through the Pico gives half of one\./);
  assert.match(minds(wired([pico, strip(["bp40", "a40", "bn40"], 8)], [...v3, ["b20", "b40"]]))[0] ?? "", /^The LED strip is fed from the 3V3 pin, .*Move its 5 volt lead to VBUS/);
  assert.match(minds(wired([pico, { id: "usb1", kind: "supply", at: ["tp60", "tn60"], value: 3 }, strip(["tp40", "a40", "tn40"], 60)], [["b20", "b40"], ["b18", "tn18"]]))[0] ?? "", /a breadboard's clips take about 1\./);
  assert.match(minds(wired([pico, motor("mot1", ["bp40", "bn40"])], v3))[0] ?? "", /^The motor is fed from the 3V3 pin/);
  assert.deepEqual(minds(wired([pico, motor("mot1", ["bp40", "bn40"])], v5)), [], "one small motor off VBUS is what the kit's own check does");
  assert.match(minds(wired([pico, motor("mot1", ["bp40", "bn40"]), motor("mot2", ["bp41", "bn41"])], v5))[0] ?? "", /^Two motors starting together/);
});

test("a part with both ends joined, and a wire or a leg that joins nothing, are said by name and by hole", () => {
  const led = (at: Hole[]): Part => ({ id: "led1", kind: "led", at, colour: "red" });
  const r1: Part = { id: "r1", kind: "resistor", at: ["tp8", "a8"], value: 470 };
  assert.deepEqual(minds(wired([battery(9, ["tp3", "tn3"]), r1, led(["b8", "d8"])], [["e8", "tn9"]])), ["Both ends of the red LED are in the same half of column 8, which joins them, so it does nothing. Move one in the studio, then start again."]);
  assert.deepEqual(minds(wired([battery(9, ["tp3", "tn3"]), r1, led(["b8", "b12"])], [["a13", "tn13"], ["a12", "tn12"]])), ["The red wire's end in a13 joins nothing: nothing else is in that half of its column. Put it right in the studio, then start again."]);
  assert.match(minds(wired([battery(9, ["tp3", "tn3"]), r1, led(["b8", "b12"])], []))[0] ?? "", /^The red LED's leg in b12 joins nothing/);
  assert.deepEqual(minds(wired([pico, { id: "ldr1", kind: "ldr", at: ["a24", "a28"], set: 0.5 }], [["j5", "bp5"], ["j3", "bn3"], ["b24", "bp24"], ["b28", "j10"]])), [], "a rail that's fed and not used yet is no mistake");
});

test("a button wired on one side only, and a transistor or a MOSFET with its outer legs swapped, are said before he builds it", () => {
  const button: Part = { id: "btn1", kind: "button", at: ["e28", "e30", "f28", "f30"] };
  const said = /^Only one side of the button is joined to anything, so pressing it does nothing\. .*use two on a diagonal/;
  assert.match(minds(wired([pico, button], [["b20", "b28"], ["j28", "j18"]]))[0] ?? "", said);
  assert.match(minds(wired([pico, button], [["b20", "b28"]]))[0] ?? "", said);
  for (const other of ["b30", "j30"]) assert.deepEqual(minds(wired([pico, button], [["b20", "b28"], [other, "j18"]])), [], other);
  assert.deepEqual(minds(wired([pico, button], [])), [], "one that isn't wired yet is no mistake");
  const lamp: Part[] = [{ id: "r1", kind: "resistor", at: ["b20", "b31"], value: 1000 }, { id: "r2", kind: "resistor", at: ["bp40", "j40"], value: 330 }, { id: "led1", kind: "led", at: ["g40", "g44"], colour: "red" }];
  const npn = (first: Hole, last: Hole): Circuit => wired([pico, ...lamp, { id: "q1", kind: "npn", at: ["c30", "c31", "c32"] }], [["j1", "bp1"], ["j3", "bn3"], [first, "bn30"], [last, "j44"]]);
  assert.deepEqual(minds(npn("a30", "a32")), []);
  assert.equal(minds(npn("a32", "a30"))[0], "The transistor is drawn the wrong way round: its collector is on ground, and it's the emitter that goes there. Turn it round in the studio, then start again.");
  const mos = (first: Hole, last: Hole): Circuit => wired([pico, ...lamp.slice(1), { id: "m1", kind: "nmos", at: ["c30", "c31", "c32"] }], [["j1", "bp1"], ["j3", "bn3"], ["b20", "b30"], [first, "bn30"], [last, "j44"]]);
  assert.deepEqual(minds(mos("a32", "a31")), []);
  assert.match(minds(mos("a31", "a32"))[0] ?? "", /^The MOSFET is drawn the wrong way round: its drain is on ground, and it's the source/);
});

test("nothing is said about any starter", () => {
  for (const { id, circuit } of starters) assert.deepEqual(drawnFaults(circuit, netsOf(circuit)), { stops: [], minds: [] }, id);
});
