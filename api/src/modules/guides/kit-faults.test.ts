import assert from "node:assert/strict";
import { test } from "node:test";
import { catalogue, footprint, kinds, pinsAlong, readCircuit, type Circuit, type Hole, type Kind, type Part } from "../circuits/model.js";
import { nouns } from "../benchcam/words.js";
import { starters } from "../circuits/starters.js";
import { doneMost, sayMost, shortMost } from "./guides.js";
import { missingIn } from "./instead.js";
import { kitFaults } from "./kit-faults.js";
import { bandsOf, lookMost, nameMost, needOf, plainName, shortEnd, shortName } from "./looks.js";
import { guideFrom, jobOf, partOrder } from "./make.js";
import { netsOf } from "./nets.js";

const pico: Part = { id: "pico1", kind: "pico", at: footprint("pico", "full", "c1", 0) as Hole[] };
const row = (from: number, count: number, letter = "a"): Hole[] => Array.from({ length: count }, (_, index) => `${letter}${from + index}`);
const wired = (parts: Part[], wires: [Hole, Hole][]): Circuit => {
  const read = readCircuit({ v: 1, board: "full", parts, wires: wires.map(([from, to], index) => ({ id: `w${index + 1}`, from, to, colour: "green" })), code: "" });
  assert.ok("circuit" in read, JSON.stringify(read));
  return read.circuit;
};
const said = (circuit: Circuit): { stop: string | null; minds: string[] } => {
  const { stops, minds } = kitFaults(circuit, netsOf(circuit));
  return { stop: stops[0]?.say ?? null, minds: minds.map((one) => one.say) };
};
const starter = (id: string): Circuit => (starters.find((one) => one.id === id) as (typeof starters)[number]).circuit;
const moved = (circuit: Circuit, id: string, end: "from" | "to", hole: Hole): Circuit => ({ ...circuit, wires: circuit.wires.map((wire) => (wire.id === id ? { ...wire, [end]: hole } : wire)) });

test("a part that takes 5 volts and answers with it never gets that far onto a pin: the distance sensor's Echo, the screen's RW, a joystick on VBUS", () => {
  const sonar: Part = { id: "dist1", kind: "sonar", at: row(24, 4), value: 20 };
  const straight = wired([pico, sonar], [["b24", "j1"], ["b25", "b19"], ["b26", "b20"], ["b27", "b3"]]);
  assert.match(said(straight).stop ?? "", /^the distance sensor's Echo would put 5 volts on GP15, and a pin is made for 3\.3\. It wants 1 kilohm from Echo to the pin and 2 kilohms from the pin to ground$/);
  const one = wired([pico, sonar, { id: "r1", kind: "resistor", at: ["c26", "c30"], value: 1000 }], [["b24", "j1"], ["b25", "b19"], ["b30", "b20"], ["b27", "b3"]]);
  assert.match(said(one).stop ?? "", /Echo would put (?:5|4\.9) volts on GP15/, "one resistor in line lowers nothing");
  const even = wired([pico, sonar, { id: "r1", kind: "resistor", at: ["c26", "c30"], value: 1000 }, { id: "r2", kind: "resistor", at: ["d30", "d34"], value: 300 }], [["b24", "j1"], ["b25", "b19"], ["b30", "b20"], ["b27", "b3"], ["b34", "d3"]]);
  assert.deepEqual([said(even).stop, said(even).minds.length], [null, 1]);
  assert.match(said(even).minds[0] ?? "", /Echo only reaches GP15 at 1\.\d volts, and a pin needs 2 to see it\./);
  assert.match(said(wired([pico, sonar], [["b24", "j5"], ["b25", "b19"], ["b27", "b3"]])).minds[0] ?? "", /^The distance sensor gets 3\.3 volts and needs 5, so it won't answer\./);
  assert.deepEqual(said(starter("distance-sensor")), { stop: null, minds: [] });

  const lcd = starter("lcd-screen");
  const loose = { ...lcd, wires: lcd.wires.filter((wire) => wire.id !== "w7") };
  assert.match(said(loose).stop ?? "", /^the LCD screen's RW pin isn't on ground, so the screen can push 5 volts into GP12\./);
  assert.match(said(moved(lcd, "w1", "from", "j5")).minds[0] ?? "", /^The LCD screen gets 3\.3 volts and needs 5, so nothing will show\. Move its VDD to VBUS/);
  assert.match(said({ ...lcd, parts: lcd.parts.filter((part) => part.id !== "r1"), wires: lcd.wires.filter((wire) => wire.id !== "w5") }).minds[0] ?? "", /contrast pin, V0, isn't held near ground/);
  assert.deepEqual(said(lcd), { stop: null, minds: [] });

  const stick = starter("joystick");
  assert.match(said(moved(stick, "w2", "to", "j1")).stop ?? "", /^the joystick is fed 5 volts, so pushed to one side it would send that to GP26, and a pin is made for 3\.3\./);
  assert.match(said(moved(stick, "w3", "to", "j12")).minds[0] ?? "", /^The joystick's VRx is on GP22, which can't measure how far it's pushed\. Only GP26, GP27 and GP28 can\./);
});

test("a servo on 3V3 is said before he builds it, and one on 9 volts is never powered", () => {
  const servo = starter("servo-sweep");
  assert.match(said(moved(servo, "w2", "to", "j5")).minds[0] ?? "", /^The servo gets 3\.3 volts on its red lead and needs 5, and it pulls more than the 3V3 pin should give\. Move the red lead to VBUS/);
  const nine = wired([{ id: "bat1", kind: "battery", at: ["tp3", "tn3"], value: 9 }, { id: "srv1", kind: "servo", at: ["tn10", "tp10", "a10"] }], []);
  assert.match(said(nine).stop ?? "", /^the servo would get 9 volts on its red lead, and it's built for 5$/);
  const guide = guideFrom(nine, { id: "drawn-00000001", title: "Nine" });
  assert.deepEqual([guide.steps[0]?.id, guide.steps.some((step) => step.kind === "power")], ["stop", false]);
});

test("a gadget's sensor fed 5 volts or backwards is never powered; one with no power, or its two wires loose, joined or swapped, is said first", () => {
  const air: Part = { id: "bme1", kind: "bme", at: row(30, 6), value: 21, set: 0.45, count: 43 };
  const on = (wires: [Hole, Hole][]) => said(wired([pico, air], wires));
  const right: [Hole, Hole][] = [["e30", "j5"], ["e31", "j3"], ["b32", "b6"], ["b33", "b7"]];
  assert.deepEqual(on(right), { stop: null, minds: [] });
  assert.match(on([["e30", "j1"], ...right.slice(1)]).stop ?? "", /^the air sensor is fed 5 volts, and it pulls the Pico's pins up to whatever feeds it\./);
  assert.match(on([["e31", "j5"], ["e30", "j3"], ...right.slice(2)]).stop ?? "", /^the air sensor's VCC and GND are the wrong way round$/);
  assert.match(on(right.slice(1)).minds[0] ?? "", /^The air sensor gets no power\. Its VCC goes to the Pico's 3V3 and its GND to ground/);
  assert.match(on(right.slice(0, 3)).minds[0] ?? "", /^The air sensor's SCL isn't on a Pico pin/);
  assert.match(on([...right.slice(0, 2), ["b32", "b7"], ["b33", "b6"]]).minds[0] ?? "", /SDA is on GP5 and its SCL on GP4, and the Pico's own I2C has those two the other way round\./);
  assert.match(on([...right, ["d32", "d33"]]).minds[0] ?? "", /SDA and SCL are joined together/);
});

test("a small screen drawn in one order and wired for the other is never powered, whichever way round that is", () => {
  const drawn = (at: Hole[], power: Hole, ground: Hole): Circuit => wired([pico, { id: "oled1", kind: "oled", at, set: 0 }], [[power, "j5"], [ground, "j3"], ["b32", "b7"], ["b33", "b6"]]);
  const [vccFirst, gndFirst] = [["a31", "a30", "a32", "a33"], ["a30", "a31", "a32", "a33"]];
  assert.deepEqual([said(drawn(vccFirst, "e30", "e31")), said(drawn(gndFirst, "e31", "e30"))], [{ stop: null, minds: [] }, { stop: null, minds: [] }]);
  for (const wrong of [drawn(vccFirst, "e31", "e30"), drawn(gndFirst, "e30", "e31")]) {
    assert.match(said(wrong).stop ?? "", /^the small screen's VCC and GND are the wrong way round$/);
    const guide = guideFrom(wrong, { id: "drawn-00000001", title: "Order" });
    assert.deepEqual([guide.steps[0]?.id, guide.steps.some((step) => step.kind === "power")], ["stop", false]);
  }
});

test("every kind of part the studio has is described here: what it's called, what it looks like, its short name, when it goes in and what to say when he hasn't got one", () => {
  for (const kind of kinds) {
    const at = footprint(kind, "full", catalogue[kind].footprint === "button" ? "e10" : catalogue[kind].footprint === "dip" ? "c1" : "a10", 0) as Hole[];
    const part: Part = { id: `${catalogue[kind].prefix}1`, kind, at, ...catalogue[kind].defaults };
    const need = needOf(part);
    assert.ok(need.look.length > 10 && need.look.length <= lookMost, `${kind} has no look: ${need.look}`);
    assert.ok(need.name.length > 1 && need.name.length <= nameMost && (nouns[kind] ?? "") !== "", kind);
    assert.ok(shortName(part).length <= shortMost && shortEnd(kind).length <= shortMost - "yellow: ".length, `${kind}: ${shortName(part)}, ${shortEnd(kind)}`);
    const step = guideFrom({ v: 1, board: "full", parts: [part], wires: [], code: "" }, { id: "drawn-00000001", title: kind }).steps.find((one) => one.part === part.id);
    if (step !== undefined) assert.ok(step.say.length > 20 && step.say.length <= sayMost && step.done.length <= doneMost && step.say.includes(pinsAlong(part)[0] as string), `${kind}: ${step.say}`);
    const asked = missingIn(`I haven't got ${/^[aeiou]/i.test(plainName(kind)) ? "an" : "a"} ${plainName(kind)}`).kind;
    assert.equal(asked === null ? null : plainName(asked as Kind), plainName(kind), `"${plainName(kind)}" isn't in instead.ts`);
  }
  assert.deepEqual([needOf({ id: "bme1", kind: "bme", at: row(1, 6), value: 21, set: 0.4, count: 43 }).value, needOf({ id: "bme1", kind: "bme", at: row(1, 6), value: 21, count: 43 }).count], [undefined, undefined], "the room's own weather isn't something to pick up");
});

test("a part with leads says which lead goes to which hole however they're spread, and never tells him to push it into the board", () => {
  const spread = (kind: Kind, at: Hole[]): string => guideFrom(wired([{ id: `${catalogue[kind].prefix}1`, kind, at, ...catalogue[kind].defaults }], []), { id: "drawn-00000001", title: "Leads" }).steps[0]?.say ?? "";
  assert.match(spread("lcd", ["tn1", "tp1", "b3", "c9", "tn4", "f8", "bn3", "bn4", "bp3", "bp4", "j40", "i41", "h42", "g43", "tp9", "tn9"]), /^The LCD screen, by the names on it: VSS, RW and K in the bottom minus rail, VDD and A in the bottom plus rail, V0 b3, RS c9, E f8, D0 and D1 in the top minus rail, D2 and D3 in the top plus rail, D4 j40, D5 i41, D6 h42 and D7 g43\./);
  assert.match(spread("keypad", ["a1", "b3", "c5", "d7", "tp9", "f2", "g4", "h6"]), /count from the left: row 1 in a1, row 2 b3, row 3 c5, row 4 d7, column 1 in the bottom plus rail, column 2 f2, column 3 g4 and column 4 h6\./);
  assert.match(spread("servo", ["a1", "tp4", "b9"]), /^The servo stays off the board: brown in a1, red in the bottom plus rail and orange b9\. Brown is ground, red is 5 volts/);
  for (const kind of ["joystick", "keypad", "lcd", "servo", "sonar"] as const) {
    const say = spread(kind, footprint(kind, "full", "a10", 0) as Hole[]);
    assert.match(say, /stays off the board/, kind);
    assert.doesNotMatch(say, /press|push|seat/i, kind);
  }
});

test("the newer parts' own resistors are known for what they do, and lead parts go in after everything on the board", () => {
  const jobs = (id: string): Record<string, string> => Object.fromEntries(starter(id).parts.filter((part) => part.kind === "resistor").map((part) => [part.id, jobOf(starter(id), part).does]));
  assert.deepEqual([jobs("distance-sensor"), jobs("lcd-screen")], [{ r1: "echo", r2: "echo" }, { r1: "contrast" }]);
  assert.deepEqual(partOrder(starter("lcd-screen")).map((part) => part.kind), ["pico", "resistor", "lcd"]);
  assert.equal(bandsOf(2200).four?.[0], "red");
});
