import assert from "node:assert/strict";
import { test } from "node:test";
import { picoPins, type Circuit } from "../circuits/model.js";
import { starters } from "../circuits/starters.js";
import { guides, shownFor, type Guide } from "../guides/guides.js";
import { createWalk, sourceOf, type WalkPlace } from "../guides/walk.js";
import { guidePage } from "../guides/wall.js";
import { nullFacts, readBuild, type Build, type Kind, type Part, type PlugKind } from "../pc/model.js";
import { caseById, caseNamed, caseOutline, cases, caseSteps, fromCase, outerOf } from "./cases.js";
import { fromCircuit } from "./from-circuit.js";
import { fromPc, moneyFacts, pcSteps } from "./from-pc.js";
import { findPin, fromWalk, nth, pinWords, wireFacts } from "./from-walk.js";
import { listed, partName } from "./names.js";
import { endLabel } from "../look/pages/bench.js";
import { starterGuide } from "../guides/open.js";
import { mostStops, nameMost, valueMost, type Fact } from "./types.js";

const boardWidthMm = 165;
const room = shownFor(guides[0] as (typeof guides)[number], (guides[0] as (typeof guides)[number]).steps[0] as (typeof guides)[number]["steps"][number])?.circuit as Circuit;

function placed(id: string, index: number): WalkPlace {
  const guide = guides.find((one) => one.id === id) as (typeof guides)[number];
  return { source: sourceOf(guide), guide, index, since: 0, flash: null, key: 1 };
}

function fits(facts: readonly Fact[], where: string): void {
  for (const [name, value] of facts) assert.ok(name.length >= 1 && name.length <= nameMost && value.length >= 1 && value.length <= valueMost, `${where}: ${name}: ${value}`);
}

function part<K extends Kind>(id: string, kind: K, more: Partial<Part> = {}, facts: Partial<Part["facts"]> = {}): Part {
  return { id, kind, name: `Example ${kind}`, ref: null, guess: false, have: "need", paid: null, at: null, facts: { ...nullFacts(kind), ...facts }, ...more } as Part;
}

export function wholeBuild(): Build {
  const plug = (id: string, kind: PlugKind, from: string, to: string) => ({ id, kind, from, to });
  return {
    v: 1,
    parts: [part("case1", "case"), part("board1", "board", { at: "tray" }, { size: "ATX" }), part("cpu1", "cpu", { at: "socket", have: "bought", paid: 9000 }, { graphics: true, cooler: false }), part("cool1", "cooler", { at: "cooler" }), part("mem1", "memory", { at: "dimm-a2" }, { sticks: 2 }), part("disk1", "storage", { at: "m2-1" }, { form: "m2", type: "ssd" }), part("disk2", "storage", { at: "bay35-1" }, { form: "3.5", type: "hdd" }), part("gpu1", "gpu", { at: "pcie-1" }), part("psu1", "psu", { at: "psu-bay" }), part("fan1", "fan", { at: "fan-rear-1" })],
    plugs: [plug("c1", "atx24", "psu1", "board1.atx24"), plug("c2", "eps", "psu1", "board1.eps-1"), plug("c3", "cpu-fan", "cool1", "board1.cpu-fan"), plug("c4", "fan", "fan1", "board1.sys-fan-1"), plug("c5", "front-panel", "case1", "board1.front-panel"), plug("c6", "monitor", "monitor", "gpu1.video"), plug("c7", "pcie", "psu1", "gpu1.power-1"), plug("c8", "sata-data", "disk2", "board1.sata-1"), plug("c9", "sata-power", "psu1", "disk2.power")],
    standoffs: true,
    budget: 60000,
  };
}

test("a pin's facts come from the Pico's own list: what it is, where to find it, and the one beside it that would hurt", () => {
  assert.deepEqual([pinWords(36), pinWords(40), pinWords(38), pinWords(4), pinWords(30)], ["3.3 volts", "5 volts", "ground", "GP2 in code", "RUN"]);
  assert.equal(picoPins[39]?.name, "VBUS");
  assert.deepEqual([findPin(36), findPin(4), findPin(1), findPin(40), findPin(17)], ["fifth from the USB, j side", "fourth from the USB, a side", "first from the USB, a side", "first from the USB, j side", "17th from the USB, a side"]);
  assert.equal(nth(21), "21");
  const wire = (id: string) => room.wires.find((one) => one.id === id) as Circuit["wires"][number];
  assert.deepEqual(wireFacts(room, wire("w1"), "power"), [["Pin 36", "3.3 volts"], ["Not", "pin 40, that’s 5 volts"], ["Find it", "fifth from the USB, j side"]]);
  assert.deepEqual(wireFacts(room, wire("w5"), "clock"), [["Pin 7", "GP5 in code"], ["Find it", "7th from the USB, a side"], ["Carries", "the clock"]]);
  assert.deepEqual(wireFacts(room, wire("w3"), "air-power"), [["From", "e34, the temperature sensor"], ["To", "bp34, the plus rail"]]);
  for (const one of room.wires) assert.equal(wireFacts(room, one, "x").some(([name]) => name === "Not"), one.id === "w1", "only pin 36 warns of pin 40");
});

test("every step of every walk-through fits the bench: a drawing of its own or words, what it lights, and facts short enough for the panel", () => {
  for (const guide of guides) {
    for (let index = -1; index < guide.steps.length; index += 1) {
      const made = fromWalk(placed(guide.id, index));
      assert.ok(made, `${guide.id} ${index}`);
      assert.deepEqual([made.what, made.id, made.title, made.at, made.steps.length], ["walk", guide.id, guide.title, index + 1, guide.steps.length]);
      const step = guide.steps[index];
      if (step === undefined) {
        assert.equal(made.draw.by, guide.starter === null ? "words" : "circuit");
        continue;
      }
      const lit = made.steps[index];
      assert.deepEqual([lit?.parts, lit?.joins], [step.part === undefined ? [] : [step.part], step.wire === undefined ? [] : [step.wire]]);
      if (made.draw.by === "words") assert.ok(step.wire === undefined && step.part === undefined, `${guide.id} ${step.id} lights something, so it is drawn`);
      else assert.ok("circuit" in made.draw && made.draw.circuit.code === "" && (step.part === undefined || made.draw.circuit.parts.some((one) => one.id === step.part)) && (step.wire === undefined || made.draw.circuit.wires.some((one) => one.id === step.wire)), `${guide.id} ${step.id}`);
      fits(lit?.facts ?? [], `${guide.id} ${step.id}`);
      assert.equal(lit?.facts.at(-1)?.[0] === "Next", index < guide.steps.length - 1);
    }
  }
  const at = (id: string, step: string): number => (guides.find((one) => one.id === id)?.steps ?? []).findIndex((one) => one.id === step);
  const door = fromWalk(placed("door", at("door", "contact")));
  assert.deepEqual(door?.parts.map((one) => one.name), ["Pico", "Contact"]);
  assert.deepEqual(door?.joins.map((one) => [one.id, one.colour, one.fromPin]), [["w1", "yellow", 19], ["w2", "black", 18]]);
  assert.equal(fromWalk(placed("strips", at("strips", "power")))?.draw.by, "diagram");
  assert.deepEqual([fromWalk(placed("room", at("room", "breadboard")))?.draw.by, fromWalk(placed("room", at("room", "kit")))?.draw.by], ["circuit", "words"], "the breadboard is drawn for the step that lays it down");
});

test("a step whose words name a hole is drawn with that hole in use or has words alone, on the wall's old page and on the workbench: the door's 12 volt pair is in no drawing, so the bench pair's isn't shown beside it", () => {
  let named = 0;
  const looks = (guide: Guide, index: number) => {
    const walk = createWalk();
    assert.ok(walk.beginGuide(guide, { index }), guide.id);
    const page = guidePage(walk, undefined, 0);
    const bench = fromWalk(walk.place() as WalkPlace);
    assert.ok(page !== null && bench !== null, `${guide.id} ${index}`);
    return { old: [page.guide.show, page.circuit] as const, bench: [bench.draw.by, "circuit" in bench.draw ? bench.draw.circuit : null] as const };
  };
  for (const guide of [...guides, ...starters.map((one) => starterGuide(one.id) as Guide)]) {
    for (const [index, step] of guide.steps.entries()) {
      const { old, bench } = looks(guide, index);
      const holes = [...`${step.say} ${step.done}`.matchAll(/\b(?:[a-j]|[tb][pn])\d{1,2}\b/g)].map(([hole]) => hole).filter((hole) => !(hole === "b7" && ["breadboard", "pico"].includes(step.id)));
      for (const [look, circuit] of [old, bench]) {
        if (circuit === null) continue;
        const used = new Set([...circuit.parts.flatMap((one) => one.at), ...circuit.wires.flatMap((wire) => [wire.from, wire.to])]);
        for (const hole of holes) assert.ok(used.has(hole), `${guide.id} ${step.id} says ${hole}, and nothing is in it on the ${look} beside the words`);
        named += holes.length;
      }
    }
  }
  assert.ok(named > 1000, String(named));
  const doorway = guides.find((one) => one.id === "doorway") as Guide;
  const from = doorway.steps.findIndex((step) => step.id === "swap-emitter");
  assert.equal(looks(doorway, from - 1).old[0], "board", "the bench pair is still on the board until it comes out");
  for (let index = from; index < doorway.steps.length; index += 1) assert.deepEqual(looks(doorway, index), { old: ["words", null], bench: ["words", null] }, doorway.steps[index]?.id);
});

test("a small screen's facts on the TV are its four holes in line and the letters its drawing has, in either order", () => {
  const facts = (at: string[]): readonly Fact[] => fromCircuit({ id: "0a1b2c3d", name: "Example", circuit: { v: 1, board: "full", parts: [{ id: "oled1", kind: "oled", at, set: 0 }], wires: [], code: "" } }, null).parts[0]?.facts ?? [];
  assert.deepEqual(facts(["a31", "a30", "a32", "a33"]), [["Goes in", "a30 to a33"], ["Pins", "VCC GND SCL SDA"]]);
  assert.deepEqual(facts(["a30", "a31", "a32", "a33"]), [["Goes in", "a30 to a33"], ["Pins", "GND VCC SCL SDA"]]);
  fits(facts(["a31", "a30", "a32", "a33"]), "small screen");
});

test("in a guide the TV calls a part what its step does: a slide switch is a switch, a tilt sensor isn't the motion sensor, and only the opener's relay is a relay", () => {
  const named = (id: string): string[] => {
    const walk = createWalk();
    walk.beginGuide(starterGuide(id) as (typeof guides)[number]);
    return (fromWalk(walk.place() as WalkPlace)?.parts ?? []).map((part) => part.name);
  };
  assert.deepEqual(named("two-leds"), ["Battery", "Switch", "Resistor", "LED", "Resistor", "LED"]);
  assert.ok(named("tilt-sensor").includes("Tilt sensor"));
  const opener = guides.find((one) => one.id === "door-opener") as (typeof guides)[number];
  const relay = fromWalk(placed("door-opener", opener.steps.findIndex((step) => step.id === "relay")));
  assert.deepEqual(relay?.parts.map((part) => part.name), ["Relay", "Button"]);
  assert.deepEqual(["c6", "e12"].map((hole) => endLabel(relay?.draw.by === "diagram" ? relay.draw.circuit : (null as never), hole, true)), ["the relay", "A1"]);
});

test("a circuit goes up with its parts named as the studio names them, its wires, never its program, and a frame only when it's this circuit's", () => {
  const circuit: Circuit = { v: 1, board: "half", parts: [{ id: "bat1", kind: "battery", at: ["tp1", "tn1"], value: 9 }, { id: "r1", kind: "resistor", at: ["a5", "a9"], value: 330 }, { id: "led1", kind: "led", at: ["b9", "b10"], colour: "red" }], wires: [{ id: "w1", from: "tp5", to: "b5", colour: "red" }], code: "print(1)" };
  const frame = { id: "0123abcd", rev: 1, running: true, speed: 1, parts: [{ id: "r1", volts: 4.9, amps: 0.0148, watts: 0.07, state: "ok" as const }], wires: [], faults: [], pins: [] };
  const made = fromCircuit({ id: "0123abcd", name: "Example lamp", circuit }, frame);
  assert.deepEqual([made.title, made.parts.map((one) => one.name), made.steps, made.draw.by === "circuit" ? [made.draw.circuit.code, made.draw.frame?.id] : null], ["Example lamp", ["9 V battery", "330 ohm resistor", "Red LED"], [], ["", "0123abcd"]]);
  assert.deepEqual(made.parts[1]?.facts.slice(0, 2), [["Across it", "4.9 V"], ["Through it", "15 mA"]]);
  const other = fromCircuit({ id: "9999abcd", name: "Example lamp", circuit }, frame);
  assert.equal(other.draw.by === "circuit" ? other.draw.frame : 1, null);
  assert.equal(partName({ id: "c1", kind: "capacitor", at: [], value: 1e-7 }), "100 nF capacitor");
  assert.equal(listed(["Pico", "Temperature sensor", "Light sensor", "Motion sensor"]), "Pico, temperature sensor, light sensor and motion sensor");
  assert.equal(listed(["Red LED", "Red LED", "330 ohm resistor"]), "2 Red LEDs and 330 ohm resistor");
  assert.equal(listed(["9 V battery", "9 V battery", "Switch", "Switch", "USB 5 V supply", "USB 5 V supply", "Box", "Box", "Tray", "Tray"]), "2 9 V batteries, 2 Switches, 2 USB 5 V supplies, 2 Boxes and 2 Trays");
  assert.equal(listed(["A", "B", "C", "D", "E", "F", "G"].map((one) => `${one}x`)), "Ax, bx, cx, dx and 3 more kinds");
});

test("a PC's steps are made from what's in the build, in the order it goes together, each lighting its own parts, with every safety line", () => {
  const build = wholeBuild();
  assert.deepEqual(readBuild(JSON.parse(JSON.stringify(build))), { build });
  const steps = pcSteps(build);
  assert.deepEqual(steps.map((step) => step.id), ["table", "cpu", "cooler", "memory", "m2", "case", "board", "psu", "power", "drives", "fans", "card", "check", "on"]);
  const step = (id: string) => steps.find((one) => one.id === id);
  assert.deepEqual([step("cpu")?.parts, step("drives")?.parts, step("drives")?.joins, step("card")?.joins, step("fans")?.joins], [["cpu1"], ["disk2"], ["c8", "c9"], ["c6", "c7"], ["c4", "c5"]]);
  const named = steps.flatMap((one) => [...(one.parts ?? [])]);
  for (const one of build.parts) assert.ok(named.includes(one.id), one.id);
  const cables = steps.flatMap((one) => [...(one.joins ?? [])]);
  assert.deepEqual([...cables].sort(), build.plugs.map((plug) => plug.id).sort(), "every cable goes in once");
  const said = steps.map((one) => one.say).join(" ");
  for (const line of [/off the carpet\..*Touch bare metal or wear a wrist strap/, /Never open one: it holds a charge after it's unplugged/, /Use only the cables that came with this power supply/, /by its edges and never force it/, /switch off at the wall and pull the cord first/, /Never without the cooler fitted/]) assert.match(said, line);
  assert.equal(new Set(steps.map((one) => one.short)).size, steps.length);
  for (const one of steps) {
    assert.ok(one.short.length <= 16 && one.say.length <= 200 && one.done.length <= 140 && one.done.length > 0, `${one.id}: ${one.say.length}`);
    assert.equal(/!|\bcolor\b|\bsimply\b|\bjust\b/i.test(one.say), false, one.id);
  }
});

test("a PC with no cooler is never told to switch on, one whose CPU comes with a cooler is, and an empty build still has its table and its check", () => {
  const bare = wholeBuild();
  bare.parts = bare.parts.filter((one) => one.kind !== "cooler");
  const ids = pcSteps(bare).map((step) => step.id);
  assert.equal(ids.includes("on"), false);
  assert.equal(ids.includes("cooler"), false);
  assert.match(pcSteps(bare).at(-1)?.done ?? "", /Still missing: CPU cooler\./);
  const boxed = { ...bare, parts: bare.parts.map((one) => (one.kind === "cpu" ? ({ ...one, facts: { ...one.facts, cooler: true } } as Part) : one)) };
  const boxedIds = pcSteps(boxed).map((step) => step.id);
  assert.ok(boxedIds.indexOf("cooler") > 0 && boxedIds.indexOf("cooler") < boxedIds.indexOf("on"));
  for (const kind of ["cpu", "board", "memory", "psu", "case", "storage"] as const) assert.equal(pcSteps({ ...wholeBuild(), parts: wholeBuild().parts.filter((one) => one.kind !== kind) }).some((step) => step.id === "on"), false, kind);
  assert.deepEqual(pcSteps({ v: 1, parts: [], plugs: [], standoffs: false, budget: null }).map((step) => step.id), ["table", "check"]);
});

test("a PC on the bench names its parts and money for him, and is only shapes and kinds for a guest", () => {
  const saved = { id: "0123abcd", name: "Example desk PC", build: wholeBuild() };
  const total = { spent: 9000, paidParts: 1, unpaidParts: 0, toBuy: 24050, priced: 4, unpriced: 5, guessed: 0, budget: 60000, left: 26950, prices: "live" as const };
  const his = fromPc(saved, 0, false, total);
  assert.deepEqual([his.title, his.parts[2]?.facts], ["Example desk PC", [["It’s", "Example cpu"], ["Got it", "yes, bought"]]]);
  assert.deepEqual(his.notes, [["Spent", "£90 of £600"], ["Left to buy", "£240.50, 5 with no price"], ["Still to buy", "9 of 10"]]);
  assert.deepEqual(moneyFacts({ ...total, toBuy: null, priced: 0, paidParts: 0, prices: "off" }), [], "no price is ever a guess");
  const guest = fromPc(saved, 3, true, total);
  const text = JSON.stringify(guest);
  for (const secret of ["Example", "9000", "£", "60000", "bought"]) assert.equal(text.includes(secret), false, secret);
  assert.deepEqual([guest.title, guest.steps.length, guest.at], ["A PC build", 14, 3]);
  for (const step of [...his.steps, ...guest.steps]) fits(step.facts, step.id);
  fits(his.notes, "notes");
});

test("a board's case is drawn as plain boxes that stay inside its own outside size, never holds a breadboard, and is found by the board's name", () => {
  for (const one of cases) {
    const [long, wide, high] = outerOf(one.sizes);
    const outline = caseOutline(one.sizes);
    for (const piece of outline.pieces) {
      for (const box of piece.boxes) {
        assert.ok(box.size.every((size) => size >= 0), `${one.id} ${piece.id}`);
        if (piece.id === "pico") continue;
        assert.ok(box.at.every((at, axis) => at >= -0.01 && at + (box.size[axis] as number) <= ([long, wide, high][axis] as number) + 0.01), `${one.id} ${piece.id} ${box.role} stays inside`);
      }
    }
    assert.ok(boardWidthMm > long, "a breadboard is longer than any of them");
    assert.deepEqual(caseSteps(one).map((step) => step.short.length <= 16 && step.say.length <= 200 && step.done.length <= 140), caseSteps(one).map(() => true));
    const made = fromCase(one, 1);
    assert.equal(made.draw.by, "outline");
    const ids = made.parts.map((part) => part.id);
    for (const step of made.steps) assert.ok(step.parts.every((id) => ids.includes(id)), `${one.id} ${step.id}`);
  }
  assert.deepEqual(fromCase(caseById("room") as (typeof cases)[number], 0).notes, [["Case", "89 × 59 × 29 mm"]]);
  assert.deepEqual([caseNamed("the room board's case")?.id, caseNamed("door sensor case")?.id, caseNamed("filament box case")?.id, caseNamed("kettle case"), caseNamed("case"), caseNamed("room board")], ["room", "door", "filament-box", null, null, null]);
  assert.ok(mostStops >= 12);
});

test("nothing locks a walk-through made from a case or a PC out of the one position: next, back, a step's number and the parts all work", () => {
  const finished: string[] = [];
  const walk = createWalk({ finished: (guide) => void finished.push(guide.id) });
  const one = caseById("door") as (typeof cases)[number];
  const begun = walk.begin({ what: "case", id: one.id, title: one.title, steps: caseSteps(one) }, -1);
  assert.deepEqual([begun?.view.guide, begun?.view.apart, begun?.view.step, begun?.view.short, begun?.say], ["case-door", true, 1, "The parts", "The door board's case, in 5 steps. The case, taken apart. Say next step to put it together."]);
  assert.deepEqual([walk.move("next")?.view.short, walk.open()?.apart, walk.next()?.step], ["The base", undefined, 2]);
  assert.equal(walk.move("step", 0)?.view.apart, true);
  assert.equal(walk.move("back")?.view.apart, true);
  assert.equal(walk.move("where")?.say, "The door board's case, before the first of 5 steps.");
  assert.deepEqual(walk.show("red"), { kind: "none", say: "This step has no wires to show." });
  assert.equal(walk.move("step", 5)?.view.short, "Plug it in");
  assert.deepEqual(walk.close(), { say: "Walk-through closed at step 5 of 5." });
  assert.deepEqual(finished, [], "only a real walk-through goes in the workshop log");
});
