import assert from "node:assert/strict";
import { test } from "node:test";
import { catalogue, columnsOf, footprint, holesOf, isHole, kinds, ledColours, pinOrders, placedIn, readCircuit, stripOf, taken, wireColours, type Board, type Circuit, type Hole, type Kind, type Part, type Turn, type Wire } from "../circuits/model.js";
import { starters } from "../circuits/starters.js";
import lessonFile from "./lesson-circuits.json" with { type: "json" };
import { doneMost, mainsLine, sayMost, shapeOf, shortMost, type Guide } from "./guides.js";
import { bandsOf, bandsSaid, calledIn, lookMost, nameMost } from "./looks.js";
import { expected, feedsOf, fitted, guideFrom, jobOf, mostChecks } from "./make.js";
import { netsOf } from "./nets.js";
import { mostSteps } from "./builds.js";
import { reached } from "./reach.js";
import { ampsSaid, ohmsAcross, statesOf, troubleIn, workedOut } from "./sums.js";

const lessons = lessonFile as unknown as Record<string, [Circuit, Circuit]>;
const sources: readonly Kind[] = ["battery", "supply"];
const spoken = (hole: Hole): string => (/^[tb][pn]/.test(hole) ? `the ${hole.startsWith("t") ? "bottom" : "top"} ${hole.charAt(1) === "p" ? "plus" : "minus"} rail at column ${hole.slice(2)}` : hole);
const banned = /!|\b(?:sorry|apolog|certainly|of course|understood|awesome|great job|well done|simply|just|undefined|NaN|null)\b|\bcolor\b|\bcenter\b| {2}|\.\.|,[,.]|\bsafe\b|\bcorrect\b/i;

export function seeded(seed: number): () => number {
  let now = seed >>> 0;
  return () => {
    now = (now + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(now ^ (now >>> 15), 1 | now);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

const acrossOf = (part: { at: readonly Hole[] }): Hole[] => {
  const across = (hole: Hole | undefined): number => Number(hole?.replace(/^[a-z]+/, ""));
  const way = Math.sign(across(part.at.at(-1)) - across(part.at.at(-2)));
  return [...part.at].sort((one, other) => way * (across(one) - across(other)));
};
const otherWay = (part: Part, order: number): Hole[] => placedIn(pinOrders[part.kind]?.[order] as readonly number[], acrossOf(part));

function madeUp(seed: number): Circuit {
  const chance = seeded(seed);
  const pick = <T>(from: readonly T[]): T => from[Math.floor(chance() * from.length)] as T;
  const board: Board = pick(["half", "full"]);
  let circuit: Circuit = { v: 1, board, parts: [], wires: [], code: chance() < 0.3 ? "print(1)" : "" };
  const numbers = new Map<Kind | "wire", number>();
  const next = (kind: Kind | "wire"): number => {
    numbers.set(kind, (numbers.get(kind) ?? 0) + 1);
    return numbers.get(kind) as number;
  };
  const wanted = 1 + Math.floor(chance() * 14);
  for (let tries = 0; tries < 80 && circuit.parts.length < wanted; tries += 1) {
    const kind = pick(kinds);
    const entry = catalogue[kind];
    const at = footprint(kind, board, `${pick(["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "tp", "tn", "bp", "bn"])}${1 + Math.floor(chance() * columnsOf(board))}`, Math.floor(chance() * 4) as Turn);
    const used = taken(circuit);
    if (at === null || at.some((hole) => used.has(hole))) continue;
    const part: Part = { id: `${entry.prefix}${next(kind)}`, kind, at, ...entry.defaults };
    if (kind === "resistor") part.value = pick([1, 4.7, 47, 100, 220, 333, 470, 1000, 4700, 10000, 123456, 2.2e6, 10e6]);
    if (kind === "capacitor") part.value = pick([1e-11, 1e-7, 1e-6, 4.7e-4, 4.7e-3]);
    if (kind === "battery" || kind === "supply") part.value = pick(entry.values as readonly number[]);
    if (kind === "led") part.colour = pick(ledColours);
    if (part.set !== undefined) part.set = pick([0, 1]);
    if (kind === "oled") part.at = otherWay(part, pick([0, 1]));
    const read = readCircuit({ ...circuit, parts: [...circuit.parts, part] });
    if ("circuit" in read) circuit = read.circuit;
  }
  const wires = Math.floor(chance() * 24);
  for (let tries = 0; tries < 200 && circuit.wires.length < wires; tries += 1) {
    const used = taken(circuit);
    const legs = circuit.parts.flatMap((part) => part.at);
    const by = (): Hole => {
      if (chance() < 0.25 || legs.length === 0) return pick(holesOf(board));
      const strip = stripOf(pick(legs));
      return pick(holesOf(board).filter((hole) => stripOf(hole) === strip));
    };
    const [from, to] = [by(), by()];
    if (from === to || used.has(from) || used.has(to)) continue;
    const wire: Wire = { id: `w${next("wire")}`, from, to, colour: pick(wireColours) };
    circuit = { ...circuit, wires: [...circuit.wires, wire] };
  }
  const read = readCircuit(JSON.parse(JSON.stringify(circuit)));
  assert.ok("circuit" in read, JSON.stringify(read));
  return read.circuit;
}

function reachable(drawn: Circuit, circuit: Circuit, moved: string[], stuck: number, where: string): void {
  const joins = (one: Circuit): string[] => [...one.parts.map((part) => `${part.id} ${part.at.map(stripOf).join(" ")}`), ...one.wires.map((wire) => `${wire.id} ${stripOf(wire.from)} ${stripOf(wire.to)}`)];
  assert.deepEqual(joins(circuit), joins(drawn), `${where}: a moved end joins the same things`);
  assert.ok("circuit" in readCircuit(JSON.parse(JSON.stringify(circuit))), `${where}: it's still a circuit`);
  assert.deepEqual(reached(circuit).circuit, circuit, `${where}: moving it once is enough`);
  const pico = circuit.parts.find((part) => part.kind === "pico");
  const columns = (pico?.at ?? []).map((hole) => Number(hole.slice(1)));
  const under = [...circuit.parts, ...circuit.wires.map((wire) => ({ id: wire.id, at: [wire.from, wire.to] }))].filter((one) => one.id !== pico?.id && one.at.some((hole) => /^[d-g]\d/.test(hole) && columns.includes(Number(hole.slice(1)))));
  assert.ok(stuck > 0 || under.length === 0, `${where}: ${under.map((one) => one.id).join(", ")} under the Pico`);
  for (const id of moved) assert.ok(drawn.wires.some((wire) => wire.id === id) || drawn.parts.some((part) => part.id === id), where);
}

export function holds(drawn: Circuit, guide: Guide, where: string): void {
  const { circuit, was, stuck } = reached(drawn);
  assert.deepEqual(guide.circuit, { ...circuit, code: "" }, `${where}: the drawing that goes with it is the one the words are about`);
  reachable(drawn, circuit, [...was.keys()], stuck.length, where);
  const steps = guide.steps;
  const stopped = steps.some((step) => step.id === "stop");
  const at = (fits: (step: (typeof steps)[number]) => boolean): number => steps.findIndex(fits);
  assert.ok(steps.length >= 3 && steps.length <= mostSteps, `${where} has ${steps.length} steps`);
  assert.equal(new Set(steps.map((step) => step.id)).size, steps.length, `${where}: every step has its own id`);
  assert.equal(new Set(steps.map((step) => step.short.toLowerCase())).size, steps.length, `${where}: every step has its own short name: ${steps.map((step) => step.short).join(", ")}`);
  const placed = steps.flatMap((step) => (step.part === undefined ? [] : [step.part])).sort();
  assert.deepEqual(placed, circuit.parts.filter((part) => !stopped || !sources.includes(part.kind)).map((part) => part.id).sort(), `${where}: every part goes in once`);
  assert.deepEqual(steps.flatMap((step) => (step.wire === undefined ? [] : [step.wire])).sort(), circuit.wires.map((wire) => wire.id).sort(), `${where}: every wire goes in once`);
  const [check, look] = [at((step) => step.id === "check"), at((step) => step.id === "look")];
  const checks = steps.filter((step) => step.kind === "check");
  assert.ok(check > 0 && look === check + checks.length && steps.slice(check, look).every((step) => step.kind === "check"), `${where}: the meter, then the whole board`);
  const feeds = feedsOf(circuit);
  assert.equal(checks.length, Math.min(mostChecks, Math.max(1, feeds.length)), `${where}: the meter goes on everything that feeds it`);
  feeds.slice(0, mostChecks).forEach((feed, index) => assert.deepEqual(shapeOf(guide, checks[index] as (typeof steps)[number]).mark?.holes, feed.holes, where));
  const nets = netsOf(circuit);
  for (const source of circuit.parts.filter((part) => sources.includes(part.kind))) assert.ok(feeds.some((feed) => nets.same(feed.holes[0], source.at[0] as Hole) && nets.same(feed.holes[1], source.at[1] as Hole)), `${where}: ${source.id} is checked`);
  assert.equal(steps.filter((step) => step.kind === "look").length, 1);
  steps.forEach((step, index) => {
    const shape = shapeOf(guide, step);
    if (step.kind === "power") assert.ok(index > look, `${where} ${step.id}: no power before the checks`);
    if (step.kind === "part" || step.kind === "wire") assert.ok(index < check, `${where} ${step.id}: everything's in before the checks`);
    const wire = circuit.wires.find((one) => one.id === step.wire);
    if (wire !== undefined) {
      assert.ok(step.say.toLowerCase().startsWith(`${wire.colour} wire from ${spoken(wire.from)}`) && new RegExp(`\\b${spoken(wire.to)}\\b`).test(step.say), `${where} ${step.id}: ${step.say}`);
      assert.deepEqual(shape.mark, { holes: [wire.from, wire.to], wire: { from: wire.from, to: wire.to, colour: wire.colour }, part: null });
      assert.deepEqual([shape.kind, shape.need?.kind, shape.need?.colour], ["wire", "wire", wire.colour]);
      for (const part of circuit.parts) {
        if (sources.includes(part.kind) || !part.at.some((hole) => [stripOf(wire.from), stripOf(wire.to)].includes(stripOf(hole)))) continue;
        assert.ok(at((one) => one.part === part.id) < index, `${where} ${step.id}: ${part.id} is in before a wire reaches it`);
      }
    }
    const part = circuit.parts.find((one) => one.id === step.part);
    if (part !== undefined) {
      assert.equal(step.kind, sources.includes(part.kind) ? "power" : "part");
      assert.deepEqual([shape.mark?.holes, shape.mark?.part, shape.need?.kind], [part.at, part.id, part.kind]);
      const inOrder = part.at.length > 4 && step.say.includes(`${part.at[0]} to ${part.at[part.at.length - 1]}`);
      for (const hole of inOrder || ["row", "dip"].includes(catalogue[part.kind].footprint) && part.at.length > 3 || part.kind === "pir" ? (part.kind === "oled" ? [acrossOf(part)[0], acrossOf(part)[3]] : [part.at[0], part.at[part.at.length - 1]]) : part.at) assert.match(step.say, new RegExp(`\\b(?:${spoken(hole)}|${hole}|${spoken(hole).replace(/ at column.*/, "")})\\b`), `${where} ${step.id}: ${step.say}`);
    }
    for (const hole of shape.mark?.holes ?? []) assert.ok(isHole(circuit.board, hole), `${where} ${step.id} lights ${hole}`);
    assert.ok(step.say.length <= sayMost, `${where} ${step.id} says ${step.say.length}: ${step.say}`);
    assert.ok(step.done.length <= doneMost, `${where} ${step.id}: ${step.done}`);
    assert.match(step.short, /^[A-Z][A-Za-z0-9_. :+]*$/, `${where} ${step.id}: ${step.short}`);
    assert.ok(step.short.length >= 2 && step.short.length <= shortMost, `${where} ${step.id}: ${step.short}`);
    if (wire !== undefined) assert.ok(step.short.toLowerCase().startsWith(`${wire.colour}:`), `${where} ${step.id}: ${step.short}`);
    for (const text of [step.say, step.done]) {
      assert.match(text, /^[A-Z0-9][^<>{}`]*\.$/, `${where} ${step.id}: ${text}`);
      assert.equal(banned.test(text), false, `${where} ${step.id}: ${text}`);
      assert.equal(/\bmains\b/i.test(text), false, `${where} ${step.id}: ${text}`);
    }
    if (shape.need !== null) {
      assert.ok(shape.need.name.length >= 1 && shape.need.name.length <= nameMost, shape.need.name);
      assert.ok(shape.need.look.length >= 1 && shape.need.look.length <= lookMost, `${shape.need.look.length} ${shape.need.look}`);
      assert.equal(banned.test(shape.need.look), false, shape.need.look);
    }
  });
  const first = steps.findIndex((step) => step.kind === "wire");
  if (first >= 0) assert.ok(steps.slice(first, check).every((step) => step.kind === "wire"), `${where}: parts first, then wires`);
}

test("every starter makes a guide that places each part and wire once, a part before any wire reaches it, and checks before power", () => {
  for (const starter of starters) {
    const guide = guideFrom(starter.circuit, { id: `starter-${starter.id}`, title: starter.name });
    holds(starter.circuit, guide, starter.id);
    assert.equal(guide.steps.some((step) => step.id === "stop" || step.id.startsWith("mind")), false, `${starter.id} has nothing wrong with it: ${guide.steps[0]?.say}`);
    assert.equal(guide.circuit?.code, "", "no program travels with a guide");
    assert.ok(guide.steps.some((step) => step.kind === "power"), starter.id);
  }
});

test("every lesson's circuit makes one too, as it starts and as it's finished, and no finished one has anything wrong with it", () => {
  assert.equal(Object.keys(lessons).length, 21);
  for (const [id, [start, finished]] of Object.entries(lessons)) {
    holds(start, guideFrom(start, { id: "drawn-00000001", title: id }), `${id} at the start`);
    const guide = guideFrom(finished, { id: "drawn-00000002", title: id, coded: true });
    holds(finished, guide, `${id} finished`);
  }
});

test("six hundred made-up circuits hold to the same rules, and the same circuit always makes the same guide", () => {
  let stopped = 0;
  let powered = 0;
  for (let seed = 1; seed <= 600; seed += 1) {
    const circuit = madeUp(seed);
    if (circuit.parts.length + circuit.wires.length === 0) continue;
    const guide = guideFrom(circuit, { id: "circuit-0a1b2c3d", title: `Made up ${seed}` });
    holds(circuit, guide, `made up ${seed}`);
    if (seed % 20 === 0) assert.deepEqual(guideFrom(circuit, { id: "circuit-0a1b2c3d", title: `Made up ${seed}` }), guide);
    if (guide.steps.some((step) => step.id === "stop")) stopped += 1;
    if (guide.steps.some((step) => step.kind === "power")) powered += 1;
  }
  assert.ok(stopped >= 20 && powered >= 80, `${stopped} stopped, ${powered} powered`);
});

test("the biggest circuit the studio holds still fits the walk's most steps", () => {
  const parts: Part[] = [];
  for (let column = 1; column <= 60; column += 1) parts.push({ id: `r${column}`, kind: "resistor", at: [`a${column}`, `f${column}`], value: 1000 });
  const free = holesOf("full").filter((hole) => !parts.some((part) => part.at.includes(hole)));
  const wires: Wire[] = Array.from({ length: 160 }, (_, index) => ({ id: `w${index + 1}`, from: free[index * 2] as Hole, to: free[index * 2 + 1] as Hole, colour: "red" }));
  const read = readCircuit({ v: 1, board: "full", parts, wires, code: "" });
  assert.ok("circuit" in read, JSON.stringify(read).slice(0, 200));
  const guide = guideFrom(read.circuit, { id: "circuit-0a1b2c3d", title: "Big" });
  holds(read.circuit, guide, "big");
  assert.ok(guide.steps.length <= mostSteps && guide.steps.length > 220);
});

const wired = (parts: Part[], wires: [Hole, Hole][], board: Board = "full"): Circuit => {
  const read = readCircuit({ v: 1, board, parts, wires: wires.map(([from, to], index) => ({ id: `w${index + 1}`, from, to, colour: "green" })), code: "" });
  assert.ok("circuit" in read, JSON.stringify(read));
  return read.circuit;
};
const pico: Part = { id: "pico1", kind: "pico", at: footprint("pico", "full", "c1", 0) as Hole[] };
const battery = (value: number): Part => ({ id: "bat1", kind: "battery", at: ["tp3", "tn3"], value });

test("a drawing that would burn something out says so first, by how much, and is never powered: each kind of fault the studio's ratings know", () => {
  const red: Part = { id: "led1", kind: "led", at: ["d8", "d12"], colour: "red" };
  const faulty: [string, Circuit, RegExp][] = [
    ["an LED with too small a resistor", wired([battery(9), { id: "r1", kind: "resistor", at: ["tp8", "c8"], value: 150 }, red], [["a12", "tn12"]], "half"), /^Stop first\. By the sums, the red LED would get about \d+ milliamps, and 30 is the most it takes\./],
    ["a white LED sooner than a red one", wired([battery(9), { id: "r1", kind: "resistor", at: ["tp8", "c8"], value: 220 }, { ...red, colour: "white" }], [["a12", "tn12"]], "half"), /the white LED would get a little over 25 milliamps, the most it takes/],
    ["a short", wired([battery(6)], [["tp10", "tn10"]], "half"), /the battery's plus and minus are joined with next to nothing between them, which is a short/],
    ["a short only when a button's pressed", wired([battery(6), { id: "btn1", kind: "button", at: ["e8", "e10", "f8", "f10"] }], [["tp8", "a8"], ["a10", "tn10"]], "half"), /which is a short/],
    ["a knob turned all the way", wired([battery(9), { id: "pot1", kind: "pot", at: ["c6", "c7", "c8"], value: 1000, set: 0.5 }, red], [["tp6", "a6"], ["a7", "b8"], ["a12", "tn12"]], "half"), /the red LED would get about/],
    ["a resistor too hot", wired([battery(9), { id: "r1", kind: "resistor", at: ["tp8", "tn8"], value: 100 }], [], "half"), /the resistor would get hot: it takes a quarter of a watt, and this gives it 0\.78/],
    ["9 volts on VSYS", wired([pico, battery(9)], [["tp5", "j2"], ["tn5", "j3"]]), /the Pico's VSYS pin would get 9 volts, and 5\.5 is the most it takes/],
    ["5 volts on a pin", wired([pico], [["j1", "j7"]]), /the Pico's GP28 pin would get 5 volts, and a pin is made for 3\.3/],
    ["5 volts on the reference pin", wired([pico], [["j1", "j6"]]), /the Pico's ADC_VREF pin would get 5 volts, and a pin is made for 3\.3/],
    ["an LED straight on a pin", wired([pico, { id: "led1", kind: "led", at: ["b20", "b24"], colour: "red" }], [["a24", "a18"]]), /the red LED would get about 3\d milliamps|GP15 pin would have to give/],
    ["a capacitor the wrong way round", wired([battery(9), { id: "c1", kind: "capacitor", at: ["tn8", "tp8"], value: 1e-4 }], [], "half"), /the capacitor is in backwards, and that kind can pop/],
  ];
  for (const [name, circuit, why] of faulty) {
    const guide = guideFrom(circuit, { id: "circuit-0a1b2c3d", title: "Faulty" });
    holds(circuit, guide, name);
    assert.match(guide.steps[0]?.say ?? "", why, name);
    assert.equal(guide.steps[0]?.kind, "words");
    assert.equal(guide.steps.some((step) => step.kind === "power"), false, `${name} is never powered`);
    assert.match(guide.steps[guide.steps.length - 1]?.say ?? "", /^Leave the power off this one\. By the sums, /, name);
  }
  const reed: Circuit = wired([pico, { id: "reed1", kind: "reed", at: ["a30", "a31"], set: 1 }, { id: "r1", kind: "resistor", at: ["i20", "i24"], value: 330 }, { id: "led1", kind: "led", at: ["h24", "h26"], colour: "red" }], [["b19", "b30"], ["b18", "b31"], ["j26", "j18"]]);
  assert.equal(troubleIn(reed), null, "a contact to ground on another pin isn't a fault, whatever the pins could do");
  assert.equal(statesOf(reed)[1]?.high?.length, 2);
});

test("power goes in last and in a sensible order: a supply before the Pico's USB, and no USB at all when something else feeds the Pico", () => {
  const usb: Part = { id: "usb1", kind: "supply", at: ["tp30", "tn30"], value: 2 };
  const strip: Part = { id: "px1", kind: "strip", at: ["tp29", "a1", "a3"], count: 8 };
  const both = guideFrom(wired([pico, usb, strip], [["b3", "tn3"]]), { id: "drawn-00000001", title: "Strip", coded: true });
  assert.deepEqual(both.steps.slice(-5).map((step) => [step.id, step.kind]), [["check", "check"], ["look", "look"], ["usb1", "power"], ["power-pico", "power"], ["expect", "words"]]);
  assert.match(both.steps.find((step) => step.id === "check")?.say ?? "", /It must not beep between the bottom plus rail and the bottom minus rail\./, "the Pico's own pins feed nothing here");
  const fed = guideFrom(wired([pico, battery(4.5)], [["tp5", "j2"], ["tn5", "j3"]]), { id: "drawn-00000001", title: "Fed", coded: true });
  assert.deepEqual(fed.steps.slice(-3).map((step) => [step.id, step.kind]), [["power-pico", "words"], ["bat1", "power"], ["expect", "words"]]);
  assert.match(fed.steps[fed.steps.length - 3]?.say ?? "", /^The battery is going to feed the Pico as well, so take its USB lead out first/);
  const motor = guideFrom(wired([battery(6), { id: "mot1", kind: "motor", at: ["tp10", "tn10"] }], [], "half"), { id: "drawn-00000001", title: "Motor" });
  assert.match(motor.steps.find((step) => step.id === "check")?.say ?? "", /^Before any power, put the meter on ohms\. Between the bottom plus rail and the bottom minus rail, it should read about 7\.5 ohms, never next to nothing\./, "a motor beeps, and that's not a short");
  assert.equal(Math.round((ohmsAcross(motor.circuit as Circuit, "tp3", "tn3") ?? 0) * 10), 75);
});

test("the meter goes on whatever really feeds the circuit, one pair of probes at a time: VBUS, 3V3, a supply, each battery", () => {
  const checks = (circuit: Circuit): [string, string[], string][] => guideFrom(circuit, { id: "drawn-00000001", title: "Checks" }).steps.filter((step) => step.kind === "check").map((step) => [step.id, step.mark?.holes ?? [], step.say]);
  const rainbow = (starters.find((one) => one.id === "rainbow-strip") as (typeof starters)[number]).circuit;
  const pin = (leg: number): string => (rainbow.parts.find((part) => part.kind === "pico") as Part).at[leg] as string;
  assert.deepEqual(checks(rainbow).map(([id, holes]) => [id, holes]), [["check", [pin(39), pin(37)]]]);
  assert.match(checks(rainbow)[0]?.[2] ?? "", /must not beep between VBUS, the Pico's 5 volt pin, and ground\./);
  const strip: Part = { id: "px1", kind: "strip", at: ["bp40", "a40", "bn40"], count: 8 };
  const lamp: Part[] = [{ id: "r1", kind: "resistor", at: ["tp50", "a50"], value: 330 }, { id: "led1", kind: "led", at: ["b50", "b52"], colour: "red" }];
  const both = checks(wired([pico, strip, ...lamp], [["j1", "bp1"], ["j3", "bn3"], ["j5", "tp5"], ["a52", "tn52"], ["tn58", "bn58"]]));
  assert.deepEqual(both.map(([id, holes]) => [id, holes]), [["check", [pico.at[35], pico.at[37]]], ["check-2", [pico.at[39], pico.at[37]]]]);
  assert.match(both[1]?.[2] ?? "", /^Still no power, and the meter still set to beep\. It must not beep between VBUS, the Pico's 5 volt pin, and ground either\.$/);
  const two = checks(wired([battery(9), { id: "bat2", kind: "battery", at: ["bp1", "bn1"], value: 3 }, { id: "mot1", kind: "motor", at: ["bp10", "bn13"] }], [], "half"));
  assert.deepEqual(two.map(([, holes]) => holes), [["tp3", "tn3"], ["bp1", "bn1"]]);
  assert.match(two[1]?.[2] ?? "", /^Still no power, and the meter on ohms\. Between the top plus rail and the top minus rail, it should read about 7\.5 ohms, never next to nothing\.$/);
});

test("the transistor's step says which print to look for, and that a P2N2222 has its legs the other way round", () => {
  assert.deepEqual(catalogue.npn.legs, ["e", "b", "c"], "the drawing's own is a PN2222A");
  for (const circuit of [(starters.find((one) => one.id === "transistor-switch") as (typeof starters)[number]).circuit, wired([{ id: "q1", kind: "npn", at: ["j61", "j62", "j63"] }], [])]) {
    const step = guideFrom(circuit, { id: "drawn-00000001", title: "Switch" }).steps.find((one) => one.part === "q1");
    assert.match(step?.say ?? "", /Its print should say PN2222\. A P2N2222, BC547 or BC337 has its legs the other way round, so don't fit one: say you haven't got a PN2222\.$/);
    assert.match(step?.done ?? "", /its print says PN2222, not P2N2222\.$/);
    assert.match(step?.need?.look ?? "", /PN2222 in its print, not P2N2222/);
  }
});

test("what should happen is worked out where the sums can tell, and left to the studio where a program decides", () => {
  const of = (id: string): string => expected((starters.find((one) => one.id === id) as (typeof starters)[number]).circuit).say;
  assert.equal(of("one-led"), "Straight away, the red LED should light, on about 15 milliamps. If it doesn't, ask me why.");
  assert.equal(of("light-up-button"), "Hold the button, and the red LED should light. If it doesn't, ask me why.");
  assert.match(of("two-leds"), /Push the slide switch over, and the green LED should light and the red LED should go out\./);
  assert.match(of("dimmer"), /Turn the potentiometer, and the yellow LED should go from dim to bright\./);
  assert.match(of("transistor-switch"), /^Hold the button, and the motor should spin\./);
  assert.match(of("pico-blink"), /up to its program, so run it in the studio first/);
  assert.match(expected(wired([battery(9), { id: "r1", kind: "resistor", at: ["tp8", "tn8"], value: 1000 }], [], "half")).say, /^By the sums nothing here lights, sounds or spins\. The meter on volts, the bottom plus rail to the bottom minus rail, should read about 9\.$/);
  assert.match(expected(wired([{ id: "r1", kind: "resistor", at: ["tp8", "tn8"], value: 1000 }], [], "half")).say, /^There's no battery or supply in this drawing/);
  const lit = wired([pico, { id: "r1", kind: "resistor", at: ["bp23", "h23"], value: 330 }, { id: "led1", kind: "led", at: ["f23", "f25"], colour: "red" }], [["j5", "bp5"], ["j3", "bn3"], ["j25", "bn25"]]);
  const guide = guideFrom(lit, { id: "starter-practice", title: "Practice board" });
  assert.equal(guide.steps.some((step) => /main\.py|program/.test(step.say)), false, "a Pico with no program isn't told where to save one");
  assert.match(guide.steps[guide.steps.length - 1]?.say ?? "", /^Straight away, the red LED should light, on about 4\.\d milliamps\./);
  assert.match(expected(wired([pico, { id: "r1", kind: "resistor", at: ["b20", "b24"], value: 330 }], [["j5", "bp5"]])).say, /^The Pico has no program yet/);
});

test("resistor bands are right both ways, and a value no bands can say goes by the meter", () => {
  assert.deepEqual(bandsOf(220), { four: ["red", "red", "brown", "gold"], five: ["red", "red", "black", "black", "brown"] });
  assert.deepEqual(bandsOf(4700), { four: ["yellow", "purple", "red", "gold"], five: ["yellow", "purple", "black", "brown", "brown"] });
  assert.deepEqual(bandsOf(10e6), { four: ["brown", "black", "blue", "gold"], five: ["brown", "black", "black", "green", "brown"] });
  assert.deepEqual(bandsOf(1), { four: ["brown", "black", "gold", "gold"], five: ["brown", "black", "black", "silver", "brown"] });
  assert.deepEqual(bandsOf(10), { four: ["brown", "black", "black", "gold"], five: ["brown", "black", "black", "gold", "brown"] });
  assert.deepEqual(bandsOf(333), { four: null, five: ["orange", "orange", "orange", "black", "brown"] });
  assert.deepEqual([bandsOf(123456), bandsOf(0), bandsOf(Number.NaN)], [{ four: null, five: null }, { four: null, five: null }, { four: null, five: null }]);
  assert.equal(bandsSaid(333), "Its five bands are orange, orange, orange, black, brown");
  assert.match(bandsSaid(123456), /find it with the meter/);
  const says = (value: number) => guideFrom(wired([battery(9), { id: "r1", kind: "resistor", at: ["tp8", "c8"], value }], [], "half"), { id: "circuit-0123abcd", title: "One" }).steps.find((step) => step.part === "r1");
  assert.doesNotMatch(says(470)?.say ?? "", /bands/, "the bands are drawn on the screen, so he doesn't read them out");
  assert.match(says(470)?.need?.look ?? "", /Its bands are yellow, purple, brown, gold/);
  assert.match(says(123456)?.say ?? "", /find it with the meter/, "but having to use the meter is worth saying");
  assert.deepEqual([ampsSaid(0.0147), ampsSaid(1.2), ampsSaid(0.001), ampsSaid(0.0001)], ["15 milliamps", "1.2 amps", "1 milliamp", "under a milliamp"]);
});

test("a part's name is as short as it can be and still mean one thing, and a resistor's job is read from what it's joined to", () => {
  const two = (starters.find((one) => one.id === "two-leds") as (typeof starters)[number]).circuit;
  const called = (circuit: Circuit, id: string): string => calledIn(circuit, circuit.parts.find((one) => one.id === id) as Part);
  assert.deepEqual([called(two, "led1"), called(two, "r1"), called(two, "sw1"), called(two, "bat1")], ["the red LED", "the 470 ohm resistor at b10", "the slide switch", "the battery"]);
  const jobs = (id: string): Record<string, string> => {
    const circuit = (starters.find((one) => one.id === id) as (typeof starters)[number]).circuit;
    return Object.fromEntries(circuit.parts.filter((part) => part.kind === "resistor").map((part) => [part.id, jobOf(circuit, part).does]));
  };
  assert.deepEqual([jobs("one-led"), jobs("light-up-button"), jobs("transistor-switch"), jobs("rainbow-strip"), jobs("night-light"), jobs("charge-a-capacitor")], [{ r1: "led" }, { r1: "led" }, { r1: "base" }, { r1: "data" }, { r1: "led", r2: "level" }, { r1: "fill", r2: "led" }]);
  assert.equal(fitted(["One.", "", "Two is much longer.", "3."], 9), "One. 3.");
  assert.notEqual(workedOut(two), null);
  assert.equal(mainsLine.length > 0, true);
});

type Ways = { noun: string; legs: Readonly<Record<string, string>>; say: [string, readonly string[]]; done: [string, readonly string[]] };
const longAndShort = "goes in with its long leg in @ and its short leg in @.";
const redAndBlack = "black lead goes in @, then its red lead in @. If anything gets warm or smells, pull the red lead straight out.";
const realWays: Readonly<Partial<Record<Kind, Ways>>> = {
  led: { noun: "LED", legs: { a: "long leg", k: "short leg" }, say: [`${longAndShort} The long leg is plus, and the rim is flat beside the short one.`, ["a", "k"]], done: ["Long leg in @, short leg in @.", ["a", "k"]] },
  capacitor: { noun: "capacitor", legs: { p: "long leg", n: "short leg" }, say: [`${longAndShort} The stripe down its side marks the short leg, and it must be that way round.`, ["p", "n"]], done: ["The striped side is at @.", ["n"]] },
  buzzer: { noun: "buzzer", legs: { p: "long leg", n: "short leg" }, say: [`${longAndShort} The long one is plus, and there's a plus printed above it.`, ["p", "n"]], done: ["The plus printed on it is over @.", ["p"]] },
  diode: { noun: "diode", legs: { a: "plain end", k: "striped end" }, say: ["goes from @ to @, its striped end in @.", ["a", "k", "k"]], done: ["The striped end is in @.", ["k"]] },
  battery: { noun: "battery", legs: { p: "red lead", n: "black lead" }, say: [redAndBlack, ["n", "p"]], done: ["Nothing is getting warm, and nothing smells.", []] },
  supply: { noun: "supply", legs: { p: "red lead", n: "black lead" }, say: [redAndBlack, ["n", "p"]], done: ["Nothing is getting warm, and nothing smells.", []] },
  strip: { noun: "LED strip", legs: { v: "5 volt lead", d: "data lead", g: "ground lead" }, say: ["its 5 volt lead goes in @, its data lead in @ and its ground lead in @.", ["v", "d", "g"]], done: ["Three leads in, at the end the arrows leave from.", []] },
  beam: { noun: "", legs: { led: "the sender's red lead", ledgnd: "the sender's black lead", vcc: "the receiver's red lead", out: "the receiver's white lead", gnd: "the receiver's black lead" }, say: ["The sender's red and black go in @ and @, then the receiver's red, white and black in @, @ and @.", ["led", "ledgnd", "vcc", "out", "gnd"]], done: ["Five leads in, in that order.", []] },
};
const facedLegs: Readonly<Partial<Record<Kind, { noun: string; legs: Readonly<Record<string, string>>; leftToRight: readonly string[] }>>> = {
  npn: { noun: "transistor", legs: { e: "emitter", b: "base", c: "collector" }, leftToRight: ["e", "b", "c"] },
  nmos: { noun: "MOSFET", legs: { g: "gate", d: "drain", s: "source" }, leftToRight: ["g", "d", "s"] },
};
const sensorNouns: Readonly<Partial<Record<Kind, string>>> = { imu: "tilt sensor", sht: "temperature sensor", lux: "light sensor", pir: "motion sensor", bme: "air sensor", veml: "light sensor", oled: "small screen", dial: "dial" };
const offBoard: Readonly<Partial<Record<Kind, { noun: string; leads: readonly string[]; row: string }>>> = {
  joystick: { noun: "joystick", leads: ["GND", "+5V", "VRx", "VRy", "SW"], row: "" },
  keypad: { noun: "keypad", leads: ["row 1", "row 2", "row 3", "row 4", "column 1", "column 2", "column 3", "column 4"], row: "rows 1 to 4 then columns 1 to 4 go in @ to @, in that order." },
  lcd: { noun: "LCD screen", leads: ["VSS", "VDD", "V0", "RS", "RW", "E", "D0", "D1", "D2", "D3", "D4", "D5", "D6", "D7", "A", "K"], row: "1 to 16 go in @ to @, in that order." },
  servo: { noun: "servo", leads: ["brown", "red", "orange"], row: "" },
  sonar: { noun: "distance sensor", leads: ["VCC", "Trig", "Echo", "GND"], row: "" },
};
const wayKinds: readonly Kind[] = [...Object.keys(realWays), ...Object.keys(facedLegs), ...Object.keys(sensorNouns), ...Object.keys(offBoard), "pico"] as Kind[];
const aPlace = "(the (?:top|bottom) (?:plus|minus) rail(?: at column \\d+)?|[a-j]\\d+)";
const column = (hole: Hole): number => Number(hole.replace(/^[a-z]+/, ""));
const holeOf = (part: Part, leg: string): Hole => {
  const hole = part.at[catalogue[part.kind].legs.indexOf(leg)];
  assert.ok(hole !== undefined, `${part.kind} has a leg called ${leg}`);
  return hole;
};
const bothWays = (part: Part): boolean => !wayKinds.includes(part.kind) || (part.kind === "capacitor" && (part.value ?? 0) < 1e-6);
const lies = (part: Part): string[] => {
  const [first, last] = [part.at[0] as Hole, part.at[part.kind === "pico" ? 19 : part.at.length - 1] as Hole];
  const down = [first, last].map((hole) => ["bn", "bp", "j", "i", "h", "g", "f", "e", "d", "c", "b", "a", "tn", "tp"].indexOf(hole.replace(/\d+$/, ""))) as [number, number];
  const across = column(last) - column(first);
  return [across > 0 ? "right" : across < 0 ? "left" : down[1] > down[0] ? "down" : "up", ...(part.at.some((hole) => /^[tb][pn]/.test(hole)) ? ["rail"] : [])];
};

function placesIn(text: string, words: string, where: string): string[] {
  const read = new RegExp(words.replace(/\./g, "\\.").replaceAll("@", aPlace)).exec(text);
  assert.ok(read !== null, `${where} should say "${words}": ${text}`);
  return read.slice(1);
}

function leadsRead(text: string, leads: readonly string[]): Map<string, string> {
  const escaped = [...leads].sort((a, b) => b.length - a.length).map((lead) => lead.replace(/[+]/g, "\\+"));
  const found = new Map<string, string>();
  let waiting: string[] = [];
  for (const [word, place] of text.matchAll(new RegExp(`(?<![A-Za-z0-9+])(?:${aPlace}|${escaped.join("|")})(?![A-Za-z0-9])`, "g"))) {
    if (place === undefined) waiting.push(word);
    else {
      for (const lead of waiting) found.set(lead, place);
      waiting = [];
    }
  }
  return found;
}

function leadsWay(part: Part, step: { say: string }, where: string): void {
  const { leads, row } = offBoard[part.kind] as NonNullable<(typeof offBoard)[Kind]>;
  const places = part.at.map((hole) => spoken(hole).replace(/ at column.*/, ""));
  const inARow = row !== "" && [1, -1].some((step) => part.at.every((hole, index) => !/^[tb][pn]/.test(hole) && hole.charAt(0) === part.at[0]?.charAt(0) && column(hole) === column(part.at[0] as Hole) + step * index));
  if (inARow) return void assert.deepEqual(placesIn(step.say, row, where), [part.at[0], part.at[part.at.length - 1]], `${where}: ${step.say}`);
  const list = step.say.split(/\. (?=Go by|Its backlight|Brown is|One says)/)[0]?.replace(/^.*?(?:: |, by the names on it: |top edge, )/, "") ?? "";
  const read = leadsRead(list, leads);
  assert.deepEqual(leads.map((lead) => read.get(lead)), places, `${where}: ${step.say}`);
}

function partWay(circuit: Circuit, part: Part, step: { say: string; done: string }, where: string): void {
  assert.doesNotMatch(step.say, /either way round/, `${where} only goes in one way round: ${step.say}`);
  const real = realWays[part.kind];
  if (real !== undefined) {
    const named = (legs: readonly string[]): string[] => legs.map((leg) => (part.kind === "beam" ? spoken(holeOf(part, leg)).replace(/ at column.*/, "") : spoken(holeOf(part, leg))));
    assert.deepEqual(placesIn(step.say, real.say[0], where), named(real.say[1]), `${where}: ${step.say}`);
    assert.deepEqual(placesIn(step.done, `^${real.done[0]}$`, where), named(real.done[1]), `${where}: ${step.done}`);
    return;
  }
  const faced = facedLegs[part.kind];
  if (faced !== undefined) {
    const read = /goes in ([a-j]\d+), ([a-j]\d+) and ([a-j]\d+), its (?:flat|printed) face towards the (top|bottom) rails\./.exec(step.say);
    assert.ok(read !== null, `${where}: ${step.say}`);
    const side = read[4] as "top" | "bottom";
    const seen = read.slice(1, 4).sort((one, other) => (side === "bottom" ? column(one) - column(other) : column(other) - column(one)));
    assert.deepEqual(seen, faced.leftToRight.map((leg) => holeOf(part, leg)), `${where}, looking at its face from the ${side} rails, legs down: ${step.say}`);
    const done = /^The (flat face|metal tab) is towards the (top|bottom) rails/.exec(step.done);
    assert.deepEqual(done?.slice(1), part.kind === "npn" ? ["flat face", side] : ["metal tab", side === "top" ? "bottom" : "top"], `${where}: ${step.done}`);
    return;
  }
  if (part.kind === "pico") {
    const read = /pin 1 in ([a-j]\d+) and pin 40 in ([a-j]\d+), its USB socket towards column (\d+)\./.exec(step.say);
    assert.ok(read !== null, `${where}: ${step.say}`);
    assert.deepEqual([read[1], read[2]], [holeOf(part, "p1"), holeOf(part, "p40")], `${where}: ${step.say}`);
    const [usb, away] = ["p1", "p20"].map((pin) => Math.abs(column(holeOf(part, pin)) - Number(read[3]))) as [number, number];
    assert.ok([1, columnsOf(circuit.board)].includes(Number(read[3])) && usb < away, `${where}, pins 1 and 40 are at the USB end: ${step.say}`);
    assert.equal(/^[a-e]/.test(read[1] as string), Number(read[3]) === 1, `${where}, pin 1 is on the left with the USB end up: ${step.say}`);
    return;
  }
  if (offBoard[part.kind] !== undefined) return leadsWay(part, step, where);
  const along = acrossOf(part);
  const names = along.map((hole) => catalogue[part.kind].legs[part.at.indexOf(hole)] as string);
  const read = /goes in ([a-j]\d+) to ([a-j]\d+), its (\S+) pin in column (\d+)\./.exec(step.say);
  assert.ok(read !== null, `${where}: ${step.say}`);
  assert.deepEqual(read.slice(1), [along[0], along[names.length - 1], read[3], String(column(holeOf(part, (read[3] as string).toLowerCase())))], `${where}: ${step.say}`);
  const run = /^The pins run (.+), starting in column (\d+)\.$/.exec(step.done);
  assert.deepEqual([run?.[1]?.toLowerCase().split(/, | and /), run?.[2]], [[...names], String(column(holeOf(part, names[0] as string)))], `${where}: ${step.done}`);
}

function legCalled(part: Part, leg: number): RegExp {
  const name = catalogue[part.kind].legs[leg] as string;
  if (part.kind === "beam") return new RegExp(`^${realWays.beam?.legs[name]}$`);
  if (part.kind === "pico") {
    const pin = ["GP0", "GP1", "", "GP2", "GP3", "GP4", "GP5", "", "GP6", "GP7", "GP8", "GP9", "", "GP10", "GP11", "GP12", "GP13", "", "GP14", "GP15", "GP16", "GP17", "", "GP18", "GP19", "GP20", "GP21", "", "GP22", "RUN", "GP26", "GP27", "", "GP28", "ADC_VREF", "3V3", "3V3_EN", "", "VSYS", "VBUS"][Number(name.slice(1)) - 1] as string;
    return pin === "" ? /^a ground pin$/ : pin.startsWith("GP") ? new RegExp(`^${pin}$`) : new RegExp(`^the Pico's ${pin} pin$`);
  }
  if (part.kind === "motor") return new RegExp(`^the motor's ${name === "p" ? "red" : "black"} lead$`);
  if (part.kind === "pot" || part.kind === "switch") return new RegExp(`'s ${leg === 1 ? "middle" : "outer"} leg$`);
  const off = offBoard[part.kind];
  if (off !== undefined) return new RegExp(`^the (?:[^']+ )?${off.noun}'s ${(off.leads[leg] as string).replace("+", "\\+")} lead$`);
  if (sensorNouns[part.kind] !== undefined) return new RegExp(`^the ${sensorNouns[part.kind]}'s ${name}$`, "i");
  const real = realWays[part.kind] ?? facedLegs[part.kind];
  return real === undefined || bothWays(part) ? /^the [^']+$/ : new RegExp(`^the (?:[^']+ )?${real.noun}'s ${real.legs[name]}$`);
}

function wireWay(circuit: Circuit, wire: Wire, step: { say: string; done: string }, where: string): number {
  const head = `${wire.colour} wire from ${spoken(wire.from)}`;
  assert.ok(step.say.toLowerCase().startsWith(head), `${where}: ${step.say}`);
  const read = new RegExp(`^(?:, in line with (.+?),)? to ${spoken(wire.to)}(?:, in line with (.+?))?\\.(?: |$)`).exec(step.say.slice(head.length));
  assert.ok(read !== null, `${where}: ${step.say}`);
  let named = 0;
  [wire.from, wire.to].forEach((hole, end) => {
    const inLine = circuit.parts.flatMap((part) => part.at.flatMap((at, leg) => (stripOf(at) === stripOf(hole) ? [{ part, leg }] : [])));
    const words = read[end + 1];
    if (words === undefined) {
      assert.ok(/^[tb][pn]/.test(hole) || inLine.length === 0, `${where} says what ${hole} is in line with: ${step.say}`);
      return;
    }
    assert.ok(inLine.some(({ part, leg }) => legCalled(part, leg).test(words)), `${where}, ${hole} isn't in line with ${words}: ${step.say}`);
    if (/'s .*(?:leg|end|lead)$/.test(words) && step.done !== "Both ends are pushed right in.") assert.ok(step.done.toLowerCase().includes(words.toLowerCase()), `${where} means the same leg when it's done: ${step.done}`);
    named += 1;
  });
  return named;
}

type Tally = { circuits: number; parts: Map<string, number>; ends: number };
const tally = (): Tally => ({ circuits: 0, parts: new Map(), ends: 0 });

function waysHold(drawn: Circuit, where: string, count: Tally): void {
  const { circuit } = reached(drawn);
  const guide = guideFrom(circuit, { id: "circuit-0a1b2c3d", title: "Ways" });
  const stopped = guide.steps.some((step) => step.id === "stop");
  count.circuits += 1;
  for (const part of circuit.parts) {
    const step = guide.steps.find((one) => one.part === part.id);
    if (step === undefined) {
      assert.ok(stopped && sources.includes(part.kind), `${where} ${part.id} has a step`);
      continue;
    }
    if (bothWays(part)) {
      if (part.kind === "capacitor") assert.match(step.say, /, either way round\.$/, `${where} ${part.id}: ${step.say}`);
      continue;
    }
    partWay(circuit, part, step, `${where} ${part.id}`);
    for (const key of [part.kind, ...lies(part).map((way) => `${part.kind} ${way}`)]) count.parts.set(key, (count.parts.get(key) ?? 0) + 1);
  }
  for (const wire of circuit.wires) count.ends += wireWay(circuit, wire, guide.steps.find((one) => one.wire === wire.id) as Guide["steps"][number], `${where} ${wire.id}`);
}

test("which leg goes in which hole is said as the drawing and the real part have it, in every starter and lesson and six hundred made-up circuits", () => {
  const drawn = tally();
  for (const starter of starters) waysHold(starter.circuit, starter.id, drawn);
  for (const [id, pair] of Object.entries(lessons)) pair.forEach((circuit, index) => waysHold(circuit, `${id} ${index === 0 ? "at the start" : "finished"}`, drawn));
  assert.equal(drawn.circuits, starters.length + 42);
  assert.deepEqual(["led", "capacitor", "diode", "battery", "npn", "pico"].filter((kind) => !drawn.parts.has(kind)), [], "the starters and lessons use each of these");
  const made = tally();
  for (let seed = 1; seed <= 600; seed += 1) waysHold(madeUp(seed), `made up ${seed}`, made);
  const counted = [...made.parts].map(([key, times]) => `${key} ${times}`).join(", ");
  for (const kind of wayKinds) for (const way of ["left", "right"]) assert.ok((made.parts.get(`${kind} ${way}`) ?? 0) >= (kind === "pico" ? 2 : 10), `${kind} ${way}: ${counted}`);
  assert.ok(made.ends >= 3000, `${made.ends} wire ends say what they're in line with`);
});

test("every part with a right way round is said right wherever it goes and whichever way it's turned, on the rails too", () => {
  const count = tally();
  const turns: readonly Turn[] = [0, 1, 2, 3];
  const rows = ["bn", "bp", "j", "h", "f", "e", "c", "a", "tn", "tp"];
  for (const kind of wayKinds) {
    for (const board of ["half", "full"] as const) {
      const spots = rows.flatMap((row) => [1, 13, 24, columnsOf(board)].flatMap((from) => turns.map((turn) => footprint(kind, board, `${row}${from}`, turn)))).filter((at) => at !== null);
      if (catalogue[kind].footprint === "flex") spots.push(["tp8", "tn8"], ["tn8", "tp8"], ["bp9", "bn14"], ["bn14", "bp9"], ["bp5", "e9"], ["e9", "bp5"]);
      if (kind === "oled") spots.push(...spots.map((at) => otherWay({ id: "oled1", kind, at }, 1)));
      for (const at of spots) waysHold(wired([{ id: `${catalogue[kind].prefix}1`, kind, at, ...catalogue[kind].defaults }], [], board), `${kind} at ${at[0]} to ${at[at.length - 1]}`, count);
    }
    const leads = ["flex", "lead"].includes(catalogue[kind].footprint);
    for (const way of !leads ? ["left", "right"] : catalogue[kind].legs.length > 14 ? ["left", "right", "rail"] : ["left", "right", "up", "down", "rail"]) assert.ok((count.parts.get(`${kind} ${way}`) ?? 0) >= 2, `${kind} ${way} is tried`);
  }
});

test("the words for each part, written out by hand for each way round", () => {
  const pin = (kind: Kind, from: Hole, turn: Turn, board: Board = "half"): Hole[] => footprint(kind, board, from, turn) as Hole[];
  const said: [Partial<Part> & { kind: Kind; at: Hole[] }, string, string, Board?][] = [
    [{ kind: "npn", at: ["e5", "e6", "e7"] }, "goes in e5, e6 and e7, its flat face towards the bottom rails.", "The flat face is towards the bottom rails, and its print says PN2222, not P2N2222."],
    [{ kind: "npn", at: ["e7", "e6", "e5"] }, "goes in e7, e6 and e5, its flat face towards the top rails.", "The flat face is towards the top rails, and its print says PN2222, not P2N2222."],
    [{ kind: "npn", at: ["h20", "h21", "h22"] }, "goes in h20, h21 and h22, its flat face towards the bottom rails.", "The flat face is towards the bottom rails, and its print says PN2222, not P2N2222."],
    [{ kind: "npn", at: ["h22", "h21", "h20"] }, "goes in h22, h21 and h20, its flat face towards the top rails.", "The flat face is towards the top rails, and its print says PN2222, not P2N2222."],
    [{ kind: "nmos", at: ["b5", "b6", "b7"] }, "goes in b5, b6 and b7, its printed face towards the bottom rails.", "The metal tab is towards the top rails."],
    [{ kind: "nmos", at: ["b7", "b6", "b5"] }, "goes in b7, b6 and b5, its printed face towards the top rails.", "The metal tab is towards the bottom rails."],
    [{ kind: "pico", at: pin("pico", "c1", 0) }, "pin 1 in c1 and pin 40 in h1, its USB socket towards column 1.", "All forty pins are in and none is bent under."],
    [{ kind: "pico", at: pin("pico", "h30", 2) }, "pin 1 in h30 and pin 40 in c30, its USB socket towards column 30.", "All forty pins are in and none is bent under."],
    [{ kind: "pico", at: pin("pico", "c40", 0, "full") }, "pin 1 in c40 and pin 40 in h40, its USB socket towards column 1.", "All forty pins are in and none is bent under.", "full"],
    [{ kind: "pico", at: pin("pico", "h20", 2, "full") }, "pin 1 in h20 and pin 40 in c20, its USB socket towards column 63.", "All forty pins are in and none is bent under.", "full"],
    [{ kind: "led", at: ["d8", "d12"], colour: "red" }, "its long leg in d8 and its short leg in d12.", "Long leg in d8, short leg in d12."],
    [{ kind: "led", at: ["tn12", "a8"], colour: "red" }, "its long leg in the bottom minus rail at column 12 and its short leg in a8.", "Long leg in the bottom minus rail at column 12, short leg in a8."],
    [{ kind: "capacitor", at: ["tp4", "tn4"], value: 1e-4 }, "its long leg in the bottom plus rail at column 4 and its short leg in the bottom minus rail at column 4.", "The striped side is at the bottom minus rail at column 4."],
    [{ kind: "capacitor", at: ["c9", "c5"], value: 1e-6 }, "its long leg in c9 and its short leg in c5.", "The striped side is at c5."],
    [{ kind: "buzzer", at: ["i9", "i5"] }, "its long leg in i9 and its short leg in i5.", "The plus printed on it is over i9."],
    [{ kind: "diode", at: ["c28", "c30"] }, "goes from c28 to c30, its striped end in c30.", "The striped end is in c30."],
    [{ kind: "diode", at: ["c30", "bp28"] }, "goes from c30 to the top plus rail at column 28, its striped end in the top plus rail at column 28.", "The striped end is in the top plus rail at column 28."],
    [{ kind: "battery", at: ["tp3", "tn3"], value: 9 }, "black lead goes in the bottom minus rail at column 3, then its red lead in the bottom plus rail at column 3.", "Nothing is getting warm, and nothing smells."],
    [{ kind: "supply", at: ["bp7", "bn7"], value: 1 }, "black lead goes in the top minus rail at column 7, then its red lead in the top plus rail at column 7.", "Nothing is getting warm, and nothing smells."],
    [{ kind: "strip", at: ["a5", "a4", "a3"], count: 8 }, "its 5 volt lead goes in a5, its data lead in a4 and its ground lead in a3.", "Three leads in, at the end the arrows leave from."],
    [{ kind: "pir", at: ["a9", "a8", "a7"], set: 0 }, "goes in a9 to a7, its VCC pin in column 9.", "The pins run VCC, OUT and GND, starting in column 9."],
    [{ kind: "oled", at: ["a8", "a7", "a9", "a10"], set: 0 }, "goes in a7 to a10, its VCC pin in column 7. Read the four letters printed by its pins first: this is drawn VCC GND SCL SDA. If yours says GND first, swap the VCC and GND wires, or tap the screen in the studio and pick its order.", "The pins run VCC, GND, SCL and SDA, starting in column 7."],
    [{ kind: "oled", at: ["j12", "j11", "j10", "j9"], set: 0 }, "goes in j12 to j9, its GND pin in column 12. Read the four letters printed by its pins first: this is drawn GND VCC SCL SDA. If yours says VCC first, swap the GND and VCC wires, or tap the screen in the studio and pick its order.", "The pins run GND, VCC, SCL and SDA, starting in column 12."],
  ];
  for (const [part, say, done, board = "half"] of said) {
    const id = `${catalogue[part.kind].prefix}1`;
    const step = guideFrom(wired([{ ...part, id }], [], board), { id: "drawn-00000001", title: "Way" }).steps.find((one) => one.part === id);
    assert.ok(step !== undefined && step.say.includes(say), `"${say}" isn't in: ${step?.say}`);
    assert.equal(step.done, done);
  }
  const kicked = (at: Hole[]): Guide["steps"] => guideFrom(wired([battery(6), { id: "mot1", kind: "motor", at: ["a10", "a14"] }, { id: "d1", kind: "diode", at }], [["tp10", "c10"], ["tn14", "c14"]], "half"), { id: "drawn-00000001", title: "Kick" }).steps;
  const across = (at: Hole[]): string => kicked(at).find((one) => one.part === "d1")?.say ?? "";
  assert.match(across(["b14", "b10"]), /its striped end in b10\. It soaks up the motor's kick when it stops\.$/);
  assert.match(across(["b10", "b14"]), /its striped end in b14\. Drawn this way round it lets the current straight past the motor, so turn it round in the studio first\.$/);
  assert.match(kicked(["tp12", "tn12"])[0]?.say ?? "", /^Stop first\. By the sums, the diode is drawn backwards across the motor/, "even where its own step has no room to say so");
});
