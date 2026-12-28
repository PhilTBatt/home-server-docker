import assert from "node:assert/strict";
import test from "node:test";
import {
  applyOps,
  batteryOhms,
  buzzer,
  catalogue,
  circuitVersion,
  columnsOf,
  emptyCircuit,
  footprint,
  holeAt,
  holesOf,
  isHole,
  kinds,
  ldrOhms,
  limits,
  models,
  netlistOf,
  nextId,
  orderNames,
  picoPins,
  pinOrder,
  pinOrders,
  pinsAlong,
  readCircuit,
  stripOf,
  taken,
} from "./model.js";
import type { Circuit, DiodeModel, Element, Kind, Netlist, Op, Part, Wire } from "./model.js";

function made(parts: Part[], wires: Wire[] = [], board: "half" | "full" = "half", code = ""): Circuit {
  return { v: 1, board, parts, wires, code };
}

function good(value: unknown): Circuit {
  const read = readCircuit(value);
  if ("problem" in read) throw new Error(read.problem);
  return read.circuit;
}

function problem(value: unknown): string {
  const read = readCircuit(value);
  if ("circuit" in read) throw new Error("the circuit was read when it should have been refused");
  assert.match(read.problem, /^[A-Z"].*\.$/);
  assert.ok(!read.problem.includes("\n"));
  return read.problem;
}

function changed(circuit: Circuit, ops: readonly Op[]): { circuit: Circuit; made: string[] } {
  const result = applyOps(circuit, ops);
  if ("problem" in result) throw new Error(result.problem);
  return result;
}

function refused(circuit: Circuit, ops: readonly unknown[]): string {
  const before = JSON.stringify(circuit);
  const result = applyOps(circuit, ops as readonly Op[]);
  assert.equal(JSON.stringify(circuit), before);
  if ("circuit" in result) throw new Error("the changes were made when they should have been refused");
  return result.problem;
}

function element(netlist: Netlist, id: string): Element {
  const found = netlist.elements.find((candidate) => candidate.id === id);
  if (!found) throw new Error(`no element ${id}`);
  return found;
}

function resistor(netlist: Netlist, id: string): { a: number; b: number; ohms: number } {
  const found = element(netlist, id);
  if (found.type !== "r") throw new Error(`${id} is not a resistor`);
  return found;
}

function source(netlist: Netlist, id: string): { p: number; n: number; volts: number; ohms: number; limit?: number } {
  const found = element(netlist, id);
  if (found.type !== "v") throw new Error(`${id} is not a source`);
  return found;
}

function forwardVolts(model: DiodeModel, amps: number): number {
  return model.n * 0.025865 * Math.log(amps / model.is + 1) + amps * model.rs;
}

const picoAt = footprint("pico", "half", "c5", 0) as string[];
const lamp: Circuit = made(
  [
    { id: "bat1", kind: "battery", at: ["tp1", "tn1"], value: 9 },
    { id: "r1", kind: "resistor", at: ["a5", "a9"], value: 330 },
    { id: "led1", kind: "led", at: ["b9", "b13"], colour: "red" },
  ],
  [
    { id: "w1", from: "tp2", to: "c5", colour: "red" },
    { id: "w2", from: "c13", to: "tn2", colour: "black" },
  ],
);

test("the format's fixed numbers are the contract's", () => {
  assert.equal(circuitVersion, 1);
  assert.deepEqual(limits, { parts: 60, wires: 160, codeChars: 12000, jsonBytes: 65536 });
  assert.equal(kinds.length, 31);
  assert.deepEqual([...kinds].sort(), Object.keys(catalogue).sort());
  assert.deepEqual(emptyCircuit(), { v: 1, board: "half", parts: [], wires: [], code: "" });
  assert.equal(emptyCircuit("full").board, "full");
  assert.deepEqual(good(emptyCircuit("full")), emptyCircuit("full"));
});

test("the catalogue gives every kind its prefix, legs and fields", () => {
  const prefixes = kinds.map((kind) => catalogue[kind].prefix);
  assert.equal(new Set(prefixes).size, kinds.length);
  assert.ok(!prefixes.includes("w"));
  assert.deepEqual(catalogue.npn.legs, ["e", "b", "c"]);
  assert.deepEqual(catalogue.nmos.legs, ["g", "d", "s"]);
  assert.deepEqual(catalogue.switch.legs, ["a", "c", "b"]);
  assert.deepEqual(catalogue.pot.legs, ["a", "w", "b"]);
  assert.deepEqual(catalogue.button.legs, ["a1", "a2", "b1", "b2"]);
  assert.deepEqual(catalogue.imu.legs, ["vcc", "gnd", "scl", "sda", "xda", "xcl", "ad0", "int"]);
  assert.deepEqual(catalogue.strip.legs, ["v", "d", "g"]);
  assert.equal(catalogue.pico.legs.length, 40);
  assert.equal(catalogue.pico.legs[39], "p40");
  assert.deepEqual(catalogue.battery.values, [3, 4.5, 6, 9]);
  assert.deepEqual(catalogue.supply.values, [0.5, 1, 2, 3]);
  assert.deepEqual(catalogue.resistor.range, [1, 10e6]);
  for (const kind of kinds) {
    const entry = catalogue[kind];
    assert.deepEqual(Object.keys(entry.defaults).sort(), [...entry.fields].sort(), kind);
    const row = kind === "button" ? "e" : entry.footprint === "dip" ? "c" : "a";
    const at = footprint(kind, "half", `${row}3`, 0);
    assert.ok(at, kind);
    assert.deepEqual(good(made([{ id: `${entry.prefix}1`, kind, at, ...entry.defaults }])).parts[0]?.at, at, kind);
  }
});

test("holes, grid positions and strips follow the board", () => {
  assert.equal(columnsOf("half"), 30);
  assert.equal(columnsOf("full"), 63);
  assert.equal(holesOf("half").length, 14 * 30);
  assert.equal(holesOf("full").length, 14 * 63);
  assert.equal(new Set(holesOf("full")).size, 14 * 63);
  for (const hole of holesOf("full")) assert.ok(isHole("full", hole), hole);
  for (const hole of ["a1", "j30", "tp1", "tn30", "bp7", "bn30", "e12"]) assert.ok(isHole("half", hole), hole);
  for (const hole of ["a0", "a31", "k1", "A1", "a01", "tp0", "tp31", "t1", "bq1", "", "a", "a1 ", "a1.5", "tp", "c100"]) assert.ok(!isHole("half", hole), hole);
  assert.ok(isHole("full", "a63"));
  assert.ok(!isHole("full", "a64"));
  assert.ok(!isHole("half", 12 as unknown as string));
  assert.deepEqual(holeAt("tp7"), { x: 7, y: 17 });
  assert.deepEqual(holeAt("tn7"), { x: 7, y: 16 });
  assert.deepEqual(holeAt("a1"), { x: 1, y: 14 });
  assert.deepEqual(holeAt("e12"), { x: 12, y: 10 });
  assert.deepEqual(holeAt("f12"), { x: 12, y: 7 });
  assert.deepEqual(holeAt("j63"), { x: 63, y: 3 });
  assert.deepEqual(holeAt("bp2"), { x: 2, y: 1 });
  assert.deepEqual(holeAt("bn2"), { x: 2, y: 0 });
  assert.deepEqual(holeAt("b3"), { x: 3, y: 13 });
  for (const row of ["a", "b", "c", "d", "e"]) assert.equal(stripOf(`${row}12`), "12t");
  for (const row of ["f", "g", "h", "i", "j"]) assert.equal(stripOf(`${row}12`), "12b");
  assert.equal(stripOf("tp1"), "tp");
  assert.equal(stripOf("tp30"), "tp");
  assert.equal(stripOf("tn4"), "tn");
  assert.equal(stripOf("bp9"), "bp");
  assert.equal(stripOf("bn9"), "bn");
  assert.equal(stripOf("b9"), "9t");
  assert.notEqual(stripOf("e3"), stripOf("f3"));
  assert.notEqual(stripOf("a3"), stripOf("a4"));
});

test("the Pico's pins are the real board's", () => {
  assert.equal(picoPins.length, 40);
  assert.deepEqual(picoPins.map((pin) => pin.pin), Array.from({ length: 40 }, (_, index) => index + 1));
  const named = (pin: number): string => picoPins[pin - 1]?.name ?? "";
  assert.deepEqual(picoPins.filter((pin) => pin.name === "GND").map((pin) => pin.pin), [3, 8, 13, 18, 23, 28, 38]);
  assert.equal(named(33), "AGND");
  assert.equal(picoPins[32]?.role, "gnd");
  assert.equal(named(30), "RUN");
  assert.equal(picoPins[29]?.role, "run");
  assert.equal(named(35), "ADC_VREF");
  assert.equal(picoPins[34]?.role, "adcref");
  assert.deepEqual([36, 37, 39, 40].map(named), ["3V3(OUT)", "3V3_EN", "VSYS", "VBUS"]);
  for (const pin of [36, 37, 39, 40]) assert.equal(picoPins[pin - 1]?.role, "power");
  const gpio = picoPins.filter((pin) => pin.role === "gpio");
  assert.deepEqual(gpio.map((pin) => pin.gpio), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 26, 27, 28]);
  for (const pin of gpio) assert.equal(pin.name, `GP${pin.gpio}`);
  for (const pin of picoPins) assert.equal(pin.gpio === null, pin.role !== "gpio");
  assert.deepEqual([1, 2, 20, 21, 25, 29, 31, 32, 34].map(named), ["GP0", "GP1", "GP15", "GP16", "GP19", "GP22", "GP26", "GP27", "GP28"]);
});

test("a good circuit is read back as it was given", () => {
  const read = good(JSON.parse(JSON.stringify(lamp)));
  assert.deepEqual(read, lamp);
  assert.notEqual(read, lamp);
  const code = "from machine import Pin\n\tled = Pin(25)\n# café µ\n";
  assert.equal(good({ ...lamp, code }).code, code);
});

test("the wrong shape, version, board or an unknown key is refused", () => {
  for (const value of [null, undefined, 3, "circuit", [], [lamp]]) problem(value);
  assert.match(problem({ ...lamp, name: "Example lamp" }), /"name"/);
  assert.match(problem({ ...lamp, v: 2 }), /version 1/);
  problem({ ...lamp, v: "1" });
  problem({ board: "half", parts: [], wires: [], code: "" });
  assert.match(problem({ ...lamp, board: "mini" }), /board/);
  problem({ ...lamp, parts: {} });
  problem({ ...lamp, wires: "none" });
  problem({ ...lamp, code: 5 });
  problem({ v: 1, board: "half", parts: [], wires: [] });
  problem({ ...lamp, parts: [null] });
  problem({ ...lamp, parts: ["r1"] });
  problem({ ...lamp, wires: [[]] });
  assert.match(problem(made([{ ...lamp.parts[1], note: "Example" } as unknown as Part])), /r1 .*"note"/);
  assert.match(problem(made([], [{ id: "w1", from: "a1", to: "a2", colour: "red", note: "Example" } as unknown as Wire])), /w1 .*"note"/);
});

test("bad ids, wrong prefixes and duplicates are refused", () => {
  const part = (id: unknown, at: string[] = ["a1", "a5"]): Part => ({ id, kind: "resistor", at, value: 100 }) as Part;
  for (const id of ["R1", "r0", "r01", "r1000", "1", "r", "abcde1", "r-1", "r 1", "", "r1.a", 7, null]) problem(made([part(id)]));
  assert.match(problem(made([part("led1")])), /starting with "r"/);
  assert.match(problem(made([part("w1")])), /starting with "r"/);
  assert.match(problem(made([part("r1"), part("r1", ["b1", "b5"])])), /called r1/);
  good(made([part("r999")]));
  good(made([{ id: "pico1", kind: "pico", at: picoAt }]));
  const wire = (id: unknown, from = "a1", to = "a5"): Wire => ({ id, from, to, colour: "red" }) as Wire;
  for (const id of ["w0", "w01", "w1000", "x1", "W1", "wire1", "", 3]) problem(made([], [wire(id)]));
  assert.match(problem(made([], [wire("w1"), wire("w1", "b1", "b5")])), /called w1/);
  good(made([], [wire("w999")]));
});

test("an unknown kind, the wrong number of legs or a leg off the board is refused", () => {
  problem(made([{ id: "r1", kind: "fuse" as Kind, at: ["a1", "a5"], value: 100 }]));
  problem(made([{ id: "r1", at: ["a1", "a5"], value: 100 } as unknown as Part]));
  assert.match(problem(made([{ id: "r1", kind: "resistor", at: ["a1"], value: 100 }])), /r1 needs 2 legs/);
  assert.match(problem(made([{ id: "r1", kind: "resistor", at: ["a1", "a5", "a9"], value: 100 }])), /2 legs/);
  assert.match(problem(made([{ id: "q1", kind: "npn", at: ["a1", "a2"] }])), /3 legs/);
  assert.match(problem(made([{ id: "pico1", kind: "pico", at: picoAt.slice(0, 39) }])), /40 legs/);
  problem(made([{ id: "r1", kind: "resistor", at: "a1a5" as unknown as string[], value: 100 }]));
  problem(made([{ id: "r1", kind: "resistor", value: 100 } as unknown as Part]));
  assert.match(problem(made([{ id: "r1", kind: "resistor", at: ["a1", "a31"], value: 100 }])), /hole on the board/);
  problem(made([{ id: "r1", kind: "resistor", at: ["a1", "k2"], value: 100 }]));
  problem(made([{ id: "r1", kind: "resistor", at: ["a1", 5 as unknown as string], value: 100 }]));
  good(made([{ id: "r1", kind: "resistor", at: ["a30", "a31"], value: 100 }], [], "full"));
});

test("a hole holds one thing", () => {
  const first: Part = { id: "r1", kind: "resistor", at: ["a1", "a5"], value: 100 };
  assert.match(problem(made([first, { id: "r2", kind: "resistor", at: ["a5", "a9"], value: 100 }])), /hole a5/);
  assert.match(problem(made([first], [{ id: "w1", from: "a1", to: "tp1", colour: "red" }])), /hole a1/);
  assert.match(problem(made([], [{ id: "w1", from: "c3", to: "tp1", colour: "red" }, { id: "w2", from: "tn1", to: "c3", colour: "red" }])), /hole c3/);
  assert.match(problem(made([], [{ id: "w1", from: "c3", to: "c3", colour: "red" }])), /hole c3/);
  assert.match(problem(made([{ id: "bat1", kind: "battery", at: ["tp1", "tp1"], value: 9 }])), /hole tp1/);
  good(made([first, { id: "r2", kind: "resistor", at: ["b5", "b9"], value: 100 }], [{ id: "w1", from: "c1", to: "tp1", colour: "red" }]));
});

test("each footprint class refuses a shape it can't take", () => {
  const flex = (at: string[]): Circuit => made([{ id: "led1", kind: "led", at, colour: "red" }], [], "full");
  good(flex(["a1", "a13"]));
  good(flex(["tp1", "f13"]));
  good(flex(["a5", "e5"]));
  good(flex(["a13", "a1"]));
  assert.match(problem(flex(["a1", "a14"])), /more than 12/);
  assert.match(problem(flex(["tp1", "j1"])), /more than 12/);
  assert.match(problem(flex(["tp1", "bp1"])), /more than 12/);
  assert.match(problem(flex(["a1", "a1"])), /different holes/);

  const far = made([{ id: "bat1", kind: "battery", at: ["tp1", "bn63"], value: 9 }, { id: "px1", kind: "strip", at: ["a1", "j63", "tp30"], count: 8 }], [], "full");
  good(far);

  const row = (at: string[]): Circuit => made([{ id: "q1", kind: "npn", at }]);
  good(row(["a1", "a2", "a3"]));
  good(row(["j30", "j29", "j28"]));
  for (const at of [["a1", "a2", "a4"], ["a1", "b1", "c1"], ["a1", "a2", "b3"], ["a2", "a1", "a3"], ["a1", "a3", "a5"], ["a3", "a2", "a3"]]) assert.match(problem(row(at)), /side by side/, at.join());
  assert.match(problem(row(["tp1", "tp2", "tp3"])), /rail/);
  assert.match(problem(row(["bn3", "bn2", "bn1"])), /rail/);
  good(made([{ id: "imu1", kind: "imu", at: ["a8", "a7", "a6", "a5", "a4", "a3", "a2", "a1"] }]));
  problem(made([{ id: "imu1", kind: "imu", at: ["a8", "a7", "a6", "a5", "a4", "a3", "a2", "b1"] }]));
  problem(made([{ id: "pot1", kind: "pot", at: ["a1", "a2", "a2"], value: 1000, set: 0 }]));
  problem(made([{ id: "sw1", kind: "switch", at: ["a1", "b2", "a3"], set: 0 }]));

  const button = (at: string[]): Circuit => made([{ id: "btn1", kind: "button", at }]);
  good(button(["e5", "e7", "f5", "f7"]));
  good(button(["f7", "f5", "e7", "e5"]));
  for (const at of [["e5", "e6", "f5", "f6"], ["d5", "d7", "g5", "g7"], ["e5", "e7", "f7", "f5"], ["f5", "f7", "e5", "e7"], ["e7", "e5", "f7", "f5"], ["e5", "f5", "e7", "f7"], ["a5", "a7", "b5", "b7"], ["tp5", "tp7", "tn5", "tn7"]]) {
    assert.match(problem(button(at)), /middle gap/, at.join());
  }

  const pico = (at: string[]): Circuit => made([{ id: "pico1", kind: "pico", at }]);
  good(pico(picoAt));
  assert.equal(picoAt[0], "c5");
  assert.equal(picoAt[19], "c24");
  assert.equal(picoAt[20], "h24");
  assert.equal(picoAt[39], "h5");
  good(pico(footprint("pico", "half", "h24", 2) as string[]));
  const swapped = [...picoAt];
  swapped[20] = picoAt[21] as string;
  swapped[21] = picoAt[20] as string;
  assert.match(problem(pico(swapped)), /middle gap/);
  assert.match(problem(pico([...picoAt.slice(0, 20).reverse(), ...picoAt.slice(20)])), /middle gap/);
  assert.match(problem(pico(picoAt.map((hole) => hole.replace("c", "d")))), /middle gap/);
  assert.match(problem(pico(picoAt.map((hole) => hole.replace("h", "g")))), /middle gap/);
  assert.match(problem(pico([...picoAt.slice(0, 20), ...picoAt.slice(20).reverse()])), /middle gap/);
  assert.match(problem(pico(picoAt.map((hole) => hole.replace("h", "c")))), /middle gap/);
});

test("only one Pico and one SHT40 fit a circuit, and as many motion sensors as there are holes for", () => {
  const second = footprint("pico", "full", "c30", 0) as string[];
  assert.match(problem(made([{ id: "pico1", kind: "pico", at: picoAt }, { id: "pico2", kind: "pico", at: second }], [], "full")), /only one Raspberry Pi Pico/);
  const one = footprint("imu", "full", "a1", 0) as string[];
  const two = footprint("imu", "full", "a20", 0) as string[];
  good(made([{ id: "pico1", kind: "pico", at: second }, { id: "imu1", kind: "imu", at: one }, { id: "imu2", kind: "imu", at: two }], [], "full"));
  const air = (from: string): string[] => footprint("sht", "full", from, 0) as string[];
  assert.match(problem(made([{ id: "sht1", kind: "sht", at: air("a1"), value: 21, set: 0.5 }, { id: "sht2", kind: "sht", at: air("a20"), value: 21, set: 0.5 }], [], "full")), /only one/);
  good(made([{ id: "pico1", kind: "pico", at: second }, { id: "imu1", kind: "imu", at: one }], [], "full"));
});

test("a field the kind doesn't take, a missing one or a bad value is refused", () => {
  const one = (part: Record<string, unknown>): Circuit => made([part as unknown as Part]);
  const resistor = { id: "r1", kind: "resistor", at: ["a1", "a5"], value: 100 };
  assert.match(problem(one({ ...resistor, colour: "red" })), /doesn't take "colour"/);
  assert.match(problem(one({ ...resistor, set: 0.5 })), /doesn't take "set"/);
  assert.match(problem(one({ ...resistor, count: 3 })), /doesn't take "count"/);
  assert.match(problem(one({ id: "r1", kind: "resistor", at: ["a1", "a5"] })), /needs "value"/);
  assert.match(problem(one({ id: "d1", kind: "diode", at: ["a1", "a5"], value: 1 })), /doesn't take "value"/);
  assert.match(problem(one({ id: "btn1", kind: "button", at: ["e5", "e7", "f5", "f7"], set: 1 })), /doesn't take "set"/);
  assert.match(problem(one({ id: "led1", kind: "led", at: ["a1", "a5"] })), /needs "colour"/);
  assert.match(problem(one({ id: "led1", kind: "led", at: ["a1", "a5"], colour: "red", value: 2 })), /doesn't take "value"/);
  assert.match(problem(one({ id: "pot1", kind: "pot", at: ["a1", "a2", "a3"], value: 1000 })), /needs "set"/);
  assert.match(problem(one({ id: "pot1", kind: "pot", at: ["a1", "a2", "a3"], set: 0.5 })), /needs "value"/);
  assert.match(problem(one({ id: "px1", kind: "strip", at: ["a1", "a2", "a3"] })), /needs "count"/);
  assert.match(problem(one({ id: "ldr1", kind: "ldr", at: ["a1", "a5"] })), /needs "set"/);

  for (const value of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, "100", null, true, 0, 0.5, -100, 10e6 + 1]) problem(one({ ...resistor, value }));
  for (const value of [1, 4.7, 10e6]) good(one({ ...resistor, value }));
  for (const value of [5, 1.5, 0, 12, Number.NaN]) problem(one({ id: "bat1", kind: "battery", at: ["tp1", "tn1"], value }));
  for (const value of [3, 4.5, 6, 9]) good(one({ id: "bat1", kind: "battery", at: ["tp1", "tn1"], value }));
  for (const value of [5, 0.1, 4, Number.POSITIVE_INFINITY]) problem(one({ id: "usb1", kind: "supply", at: ["tp1", "tn1"], value }));
  for (const value of [0.5, 1, 2, 3]) good(one({ id: "usb1", kind: "supply", at: ["tp1", "tn1"], value }));
  for (const value of [99, 1e6 + 1]) problem(one({ id: "pot1", kind: "pot", at: ["a1", "a2", "a3"], value, set: 0.5 }));
  for (const value of [0, 1e-12, 5e-3, Number.NaN]) problem(one({ id: "c1", kind: "capacitor", at: ["a1", "a5"], value }));
  for (const value of [1e-11, 1e-7, 4.7e-3]) good(one({ id: "c1", kind: "capacitor", at: ["a1", "a5"], value }));
  for (const set of [-0.01, 1.01, Number.NaN, Number.POSITIVE_INFINITY, "0.5", null]) {
    problem(one({ id: "pot1", kind: "pot", at: ["a1", "a2", "a3"], value: 1000, set }));
    problem(one({ id: "ldr1", kind: "ldr", at: ["a1", "a5"], set }));
  }
  for (const set of [0, 0.25, 1]) good(one({ id: "ldr1", kind: "ldr", at: ["a1", "a5"], set }));
  for (const set of [0.5, 2, -1, Number.NaN, true]) assert.match(problem(one({ id: "sw1", kind: "switch", at: ["a1", "a2", "a3"], set })), /0 or 1|number/);
  for (const set of [0, 1]) good(one({ id: "sw1", kind: "switch", at: ["a1", "a2", "a3"], set }));
  for (const colour of ["orange", "purple", "RED", "", 3, null]) problem(one({ id: "led1", kind: "led", at: ["a1", "a5"], colour }));
  for (const colour of ["red", "yellow", "green", "blue", "white"]) good(one({ id: "led1", kind: "led", at: ["a1", "a5"], colour }));
  for (const count of [0, 61, 1.5, Number.NaN, Number.POSITIVE_INFINITY, "8"]) problem(one({ id: "px1", kind: "strip", at: ["a1", "a2", "a3"], count }));
  for (const count of [1, 60]) good(one({ id: "px1", kind: "strip", at: ["a1", "a2", "a3"], count }));
});

test("a wire needs two holes on the board and a known colour", () => {
  const wire = (from: unknown, to: unknown, colour: unknown): Circuit => made([], [{ id: "w1", from, to, colour } as Wire]);
  good(wire("a1", "bn30", "purple"));
  good(wire("a1", "b1", "white"));
  problem(wire("a1", "a31", "red"));
  problem(wire("z1", "a1", "red"));
  problem(wire("a1", undefined, "red"));
  problem(wire(3, "a1", "red"));
  assert.match(problem(wire("a1", "a2", "pink")), /colour/);
  problem(wire("a1", "a2", undefined));
  problem(made([], [{ from: "a1", to: "a2", colour: "red" } as Wire]));
});

test("too many parts, too many wires, too much code and too big a file are refused", () => {
  const holes = holesOf("full").filter((hole) => /^[a-j]/.test(hole));
  const strips = (count: number): Part[] => Array.from({ length: count }, (_, index) => ({ id: `px${index + 1}`, kind: "strip" as const, at: holes.slice(index * 3, index * 3 + 3), count: 1 }));
  good(made(strips(60), [], "full"));
  assert.match(problem(made(strips(61), [], "full")), /at most 60 parts/);
  const wires = (count: number): Wire[] => Array.from({ length: count }, (_, index) => ({ id: `w${index + 1}`, from: holes[index * 2] as string, to: holes[index * 2 + 1] as string, colour: "blue" as const }));
  good(made([], wires(160), "full"));
  assert.match(problem(made([], wires(161), "full")), /at most 160 wires/);
  good(made([], [], "half", "x".repeat(12000)));
  assert.match(problem(made([], [], "half", "x".repeat(12001))), /12000 characters/);
  good(made([], [], "half", "é".repeat(12000)));
  good(made([], [], "half", "\u{1F600}".repeat(6000)));
  assert.match(problem(made([], [], "half", " ".repeat(3))), /invisible/);
});

test("code with an invisible or control character is refused, never cleaned", () => {
  for (const character of ["\r", "\u0000", "\u0007", "\u001b", "\u007f", "\u0085", "­", "​", "‍", "‎", "‮", " ", " ", "⁠", "﻿", "⠀", "ㅤ", "\ud800", "\udc00", "\u{e0041}", "️"]) {
    assert.match(problem(made([], [], "half", `print(1)${character}`)), /invisible/, `U+${(character.codePointAt(0) ?? 0).toString(16)}`);
  }
  for (const character of ["\n", "\t", " ", " ", "é", "\u{1F600}", "中"]) good(made([], [], "half", `print(1)${character}`));
});

test("footprint gives a flex part its second leg four holes away", () => {
  assert.deepEqual(footprint("resistor", "half", "a5", 0), ["a5", "a9"]);
  assert.deepEqual(footprint("resistor", "half", "a5", 2), ["a5", "a1"]);
  assert.deepEqual(footprint("resistor", "half", "a5", 3), ["a5", "e5"]);
  assert.deepEqual(footprint("resistor", "half", "e5", 1), ["e5", "a5"]);
  assert.deepEqual(footprint("led", "half", "c5", 3), ["c5", "g5"]);
  assert.deepEqual(footprint("led", "half", "tp5", 3), ["tp5", "c5"]);
  assert.deepEqual(footprint("led", "half", "j5", 3), null);
  assert.deepEqual(footprint("led", "half", "h5", 3), ["h5", "bn5"]);
  assert.deepEqual(footprint("led", "half", "b5", 1), null);
  assert.deepEqual(footprint("led", "half", "tp5", 0), ["tp5", "tp9"]);
  assert.deepEqual(footprint("capacitor", "half", "a26", 0), ["a26", "a30"]);
  assert.equal(footprint("capacitor", "half", "a27", 0), null);
  assert.deepEqual(footprint("capacitor", "full", "a27", 0), ["a27", "a31"]);
  assert.equal(footprint("buzzer", "half", "a4", 2), null);
  assert.equal(footprint("ldr", "half", "a31", 0), null);
  assert.equal(footprint("diode", "half", "z9", 0), null);
  assert.equal(footprint("diode", "half", "a5", 4 as 0), null);
  for (const kind of ["resistor", "led", "capacitor", "diode", "buzzer", "ldr"] as const) {
    for (const turn of [0, 1, 2, 3] as const) {
      const at = footprint(kind, "half", "c12", turn);
      assert.ok(at, `${kind} ${turn}`);
      good(made([{ id: `${catalogue[kind].prefix}1`, kind, at, ...catalogue[kind].defaults }]));
    }
  }
});

test("footprint lays an off-board part's leads out one hole apart", () => {
  assert.deepEqual(footprint("battery", "half", "tp1", 3), ["tp1", "tn1"]);
  assert.deepEqual(footprint("battery", "half", "tp1", 0), ["tp1", "tp2"]);
  assert.deepEqual(footprint("supply", "half", "bn3", 1), ["bn3", "bp3"]);
  assert.deepEqual(footprint("motor", "half", "a2", 2), ["a2", "a1"]);
  assert.equal(footprint("motor", "half", "a1", 2), null);
  assert.equal(footprint("battery", "half", "tp1", 1), null);
  assert.equal(footprint("battery", "half", "bn1", 3), null);
  assert.deepEqual(footprint("strip", "half", "a28", 0), ["a28", "a29", "a30"]);
  assert.equal(footprint("strip", "half", "a29", 0), null);
  assert.deepEqual(footprint("strip", "half", "tn4", 3), ["tn4", "a4", "b4"]);
});

test("a small screen's holes say which order its four pins are in: one saved GND first reads back as it was, a new one is VCC first, and nothing else fits", () => {
  const saved = JSON.stringify(made([{ id: "oled1", kind: "oled", at: ["a5", "a6", "a7", "a8"], set: 0 }], [{ id: "w1", from: "e5", to: "tn5", colour: "black" }, { id: "w2", from: "e6", to: "tp6", colour: "red" }]));
  const read = readCircuit(JSON.parse(saved));
  assert.ok("circuit" in read);
  assert.equal(JSON.stringify(read.circuit), saved, "opening it changes nothing");
  const screen = (at: string[]) => ({ kind: "oled" as Kind, at });
  const names = (at: string[]) => orderNames("oled", pinOrder(screen(at))).join(" ");
  assert.deepEqual([names(["a5", "a6", "a7", "a8"]), names(["a8", "a7", "a6", "a5"]), names(["a6", "a5", "a7", "a8"]), names(["a7", "a8", "a6", "a5"])], ["GND VCC SCL SDA", "GND VCC SCL SDA", "VCC GND SCL SDA", "VCC GND SCL SDA"]);
  for (const at of [["a5", "a6", "a7", "a8"], ["a6", "a5", "a7", "a8"]]) assert.deepEqual(pinsAlong(screen(at)), ["a5", "a6", "a7", "a8"]);
  assert.deepEqual(pinsAlong(screen(["a7", "a8", "a6", "a5"])), ["a8", "a7", "a6", "a5"]);
  for (const at of [["a5", "a6", "a8", "a7"], ["a7", "a6", "a5", "a8"], ["a6", "a5", "a8", "a7"], ["a6", "a5", "a7", "a9"], ["a6", "b5", "a7", "a8"], ["tp6", "tp5", "tp7", "tp8"]]) assert.ok("problem" in readCircuit(made([{ id: "oled1", kind: "oled", at, set: 0 }])), at.join(" "));
  assert.ok("problem" in readCircuit(made([{ id: "dial1", kind: "dial", at: ["a6", "a5", "a7", "a8"], value: 48 }])), "only the screen comes in two orders");
  assert.deepEqual([footprint("oled", "half", "a5", 0), footprint("oled", "half", "a8", 2), footprint("oled", "half", "a28", 0)], [["a6", "a5", "a7", "a8"], ["a7", "a8", "a6", "a5"], null], "the hole that's tapped takes VCC");
  assert.deepEqual(kinds.filter((kind) => pinOrders[kind] !== undefined), ["oled"]);
  for (const kind of kinds) if (kind !== "oled") assert.deepEqual(orderNames(kind), catalogue[kind].legs.map((leg) => leg.toUpperCase()), kind);
});

test("a small screen's power, ground and two signal wires are found in the solver by its letters, in either order", () => {
  for (const at of [["a5", "a6", "a7", "a8"], ["a6", "a5", "a7", "a8"], ["a7", "a8", "a6", "a5"]]) {
    const netlist = netlistOf(made([{ id: "oled1", kind: "oled", at, set: 0 }]));
    const [gnd, vcc, scl, sda] = at.map((hole) => netlist.nodeOf[stripOf(hole)]);
    const joins = netlist.elements.map((one) => (one.type === "r" ? [one.id, one.a, one.b] : []));
    assert.deepEqual(joins, [["oled1", vcc, gnd], ["oled1.scl", vcc, scl], ["oled1.sda", vcc, sda]], at.join(" "));
    assert.deepEqual([...taken(made([{ id: "oled1", kind: "oled", at, set: 0 }]))].map(([hole, what]) => [hole, "leg" in what ? what.leg : ""]), at.map((hole, leg) => [hole, ["gnd", "vcc", "scl", "sda"][leg]]));
  }
});

test("footprint keeps rigid parts in one row, forwards or turned right round", () => {
  assert.deepEqual(footprint("npn", "half", "a5", 0), ["a5", "a6", "a7"]);
  assert.deepEqual(footprint("npn", "half", "a5", 2), ["a5", "a4", "a3"]);
  assert.equal(footprint("npn", "half", "a5", 1), null);
  assert.equal(footprint("npn", "half", "a5", 3), null);
  assert.equal(footprint("npn", "half", "a29", 0), null);
  assert.deepEqual(footprint("nmos", "half", "j28", 0), ["j28", "j29", "j30"]);
  assert.equal(footprint("nmos", "half", "a2", 2), null);
  assert.equal(footprint("pot", "half", "tp5", 0), null);
  assert.equal(footprint("switch", "half", "bn5", 2), null);
  assert.deepEqual(footprint("imu", "half", "f23", 0), ["f23", "f24", "f25", "f26", "f27", "f28", "f29", "f30"]);
  assert.equal(footprint("imu", "half", "f24", 0), null);
  assert.deepEqual(footprint("imu", "half", "f8", 2)?.[7], "f1");
  assert.equal(footprint("imu", "half", "f7", 2), null);
});

test("footprint puts a button across the gap and a Pico across rows c and h", () => {
  assert.deepEqual(footprint("button", "half", "e5", 0), ["e5", "e7", "f5", "f7"]);
  assert.deepEqual(footprint("button", "half", "f7", 2), ["f7", "f5", "e7", "e5"]);
  assert.equal(footprint("button", "half", "e5", 2), null);
  assert.equal(footprint("button", "half", "f7", 0), null);
  assert.equal(footprint("button", "half", "d5", 0), null);
  assert.equal(footprint("button", "half", "e5", 1), null);
  assert.equal(footprint("button", "half", "e5", 3), null);
  assert.equal(footprint("button", "half", "e29", 0), null);
  assert.deepEqual(footprint("button", "half", "e28", 0), ["e28", "e30", "f28", "f30"]);
  assert.equal(footprint("button", "half", "f2", 2), null);

  const pico = footprint("pico", "half", "c11", 0);
  assert.ok(pico);
  assert.equal(pico.length, 40);
  assert.deepEqual([pico[0], pico[19], pico[20], pico[39]], ["c11", "c30", "h30", "h11"]);
  for (let pin = 1; pin <= 20; pin += 1) assert.equal(holeAt(pico[pin - 1] as string).x, holeAt(pico[40 - pin] as string).x);
  assert.equal(footprint("pico", "half", "c12", 0), null);
  assert.ok(footprint("pico", "full", "c44", 0));
  assert.equal(footprint("pico", "full", "c45", 0), null);
  assert.equal(footprint("pico", "half", "d1", 0), null);
  assert.equal(footprint("pico", "half", "c1", 1), null);
  assert.equal(footprint("pico", "half", "c1", 3), null);
  const turned = footprint("pico", "half", "h20", 2);
  assert.ok(turned);
  assert.deepEqual([turned[0], turned[19], turned[20], turned[39]], ["h20", "h1", "c1", "c20"]);
  assert.equal(footprint("pico", "half", "h19", 2), null);
  assert.equal(footprint("pico", "half", "c20", 2), null);
});

test("taken says what sits in each hole", () => {
  const map = taken(lamp);
  assert.equal(map.size, 10);
  assert.deepEqual(map.get("tp1"), { part: "bat1", leg: "p" });
  assert.deepEqual(map.get("tn1"), { part: "bat1", leg: "n" });
  assert.deepEqual(map.get("b13"), { part: "led1", leg: "k" });
  assert.deepEqual(map.get("tp2"), { wire: "w1", end: "from" });
  assert.deepEqual(map.get("c5"), { wire: "w1", end: "to" });
  assert.equal(map.get("a6"), undefined);
  assert.deepEqual(taken(made([{ id: "pico1", kind: "pico", at: picoAt }])).get("h5"), { part: "pico1", leg: "p40" });
});

test("nextId gives the lowest free number for the kind", () => {
  assert.equal(nextId(emptyCircuit(), "resistor"), "r1");
  assert.equal(nextId(emptyCircuit(), "wire"), "w1");
  assert.equal(nextId(emptyCircuit(), "pico"), "pico1");
  assert.equal(nextId(lamp, "resistor"), "r2");
  assert.equal(nextId(lamp, "led"), "led2");
  assert.equal(nextId(lamp, "wire"), "w3");
  assert.equal(nextId(lamp, "battery"), "bat2");
  assert.equal(nextId(lamp, "strip"), "px1");
  const gap = made([{ id: "r1", kind: "resistor", at: ["a1", "a5"], value: 1 }, { id: "r3", kind: "resistor", at: ["b1", "b5"], value: 1 }], [{ id: "w2", from: "c1", to: "c5", colour: "red" }]);
  assert.equal(nextId(gap, "resistor"), "r2");
  assert.equal(nextId(gap, "wire"), "w1");
  for (const kind of kinds) assert.equal(nextId(emptyCircuit(), kind), `${catalogue[kind].prefix}1`);
});

test("add puts a part in with the next id, filling the kind's defaults", () => {
  const result = changed(lamp, [
    { op: "add", kind: "resistor", at: ["f1", "f5"], value: 1000 },
    { op: "add", kind: "led", at: ["g5", "g9"] },
    { op: "add", kind: "button", at: ["e20", "e22", "f20", "f22"] },
  ]);
  assert.deepEqual(result.made, ["r2", "led2", "btn1"]);
  assert.deepEqual(result.circuit.parts.slice(3), [
    { id: "r2", kind: "resistor", at: ["f1", "f5"], value: 1000 },
    { id: "led2", kind: "led", at: ["g5", "g9"], colour: "red" },
    { id: "btn1", kind: "button", at: ["e20", "e22", "f20", "f22"] },
  ]);
  assert.equal(lamp.parts.length, 3);
  assert.deepEqual(good(result.circuit), result.circuit);
  assert.match(refused(lamp, [{ op: "add", kind: "resistor", at: ["a9", "a13"], value: 100 }]), /hole a9/);
  assert.match(refused(lamp, [{ op: "add", kind: "resistor", at: ["c5", "c9"], value: 100 }]), /hole c5/);
  assert.match(refused(lamp, [{ op: "add", kind: "resistor", at: ["f1", "f5"], colour: "red" }]), /colour/);
  assert.match(refused(lamp, [{ op: "add", kind: "resistor", at: ["f1", "f5"], value: 0 }]), /value/);
  refused(lamp, [{ op: "add", kind: "fuse", at: ["f1", "f5"] }]);
  refused(lamp, [{ op: "add", kind: "resistor", at: ["f1"] }]);
  refused(lamp, [{ op: "add", kind: "resistor" }]);
  refused(lamp, [{ op: "add", kind: "resistor", at: ["f1", "f5"], id: "r9" }]);
  refused(lamp, [{ op: "add", kind: "npn", at: ["f1", "f2", "g3"] }]);
  const pico = changed(emptyCircuit(), [{ op: "add", kind: "pico", at: footprint("pico", "half", "c11", 0) as string[] }]);
  assert.deepEqual(pico.made, ["pico1"]);
  assert.match(refused(made([{ id: "pico1", kind: "pico", at: picoAt }], [], "full"), [{ op: "add", kind: "pico", at: footprint("pico", "full", "c30", 0) }]), /only one/);
});

test("set changes a part's fields and nothing else", () => {
  const result = changed(lamp, [{ op: "set", id: "r1", value: 470 }, { op: "set", id: "led1", colour: "blue" }]);
  assert.deepEqual(result.made, []);
  assert.deepEqual(result.circuit.parts[1], { id: "r1", kind: "resistor", at: ["a5", "a9"], value: 470 });
  assert.equal(result.circuit.parts[2]?.colour, "blue");
  assert.equal(lamp.parts[1]?.value, 330);
  assert.deepEqual(result.circuit.wires, lamp.wires);
  assert.match(refused(lamp, [{ op: "set", id: "r1", colour: "blue" }]), /colour/);
  assert.match(refused(lamp, [{ op: "set", id: "r1", value: Number.NaN }]), /value/);
  assert.match(refused(lamp, [{ op: "set", id: "bat1", value: 5 }]), /one of/);
  assert.match(refused(lamp, [{ op: "set", id: "r7", value: 5 }]), /no part called r7/);
  assert.match(refused(lamp, [{ op: "set", id: "w1", value: 5 }]), /no part/);
  assert.match(refused(lamp, [{ op: "set", id: "r1" }]), /Nothing/);
  refused(lamp, [{ op: "set", id: "r1", value: 5, at: ["a1", "a2"] }]);
  refused(lamp, [{ op: "set", value: 5 }]);
});

test("move lifts a part to new holes, its own old holes included", () => {
  const result = changed(lamp, [{ op: "move", id: "r1", at: ["a9", "a13"] }]);
  assert.deepEqual(result.circuit.parts[1], { id: "r1", kind: "resistor", at: ["a9", "a13"], value: 330 });
  assert.deepEqual(lamp.parts[1]?.at, ["a5", "a9"]);
  assert.match(refused(lamp, [{ op: "move", id: "r1", at: ["b9", "b5"] }]), /hole b9/);
  assert.match(refused(lamp, [{ op: "move", id: "r1", at: ["a1", "a14"] }]), /12/);
  assert.match(refused(lamp, [{ op: "move", id: "r1", at: ["a1"] }]), /2 legs/);
  assert.match(refused(lamp, [{ op: "move", id: "r1", at: ["a1", "a40"] }]), /hole on the board/);
  assert.match(refused(lamp, [{ op: "move", id: "led9", at: ["a1", "a2"] }]), /no part/);
  refused(lamp, [{ op: "move", id: "r1" }]);
});

test("connect adds a wire and disconnect takes one away", () => {
  const result = changed(lamp, [
    { op: "connect", from: "d5", to: "d20", colour: "green" },
    { op: "connect", from: "bp1", to: "j1" },
    { op: "connect", from: "j2", to: "bn1" },
    { op: "connect", from: "j3", to: "j9" },
    { op: "disconnect", id: "w1" },
    { op: "connect", from: "tp2", to: "c5" },
  ]);
  assert.deepEqual(result.made, ["w3", "w4", "w5", "w6", "w1"]);
  assert.deepEqual(result.circuit.wires.map((wire) => `${wire.id} ${wire.from} ${wire.to} ${wire.colour}`), [
    "w2 c13 tn2 black",
    "w3 d5 d20 green",
    "w4 bp1 j1 red",
    "w5 j2 bn1 black",
    "w6 j3 j9 blue",
    "w1 tp2 c5 red",
  ]);
  assert.equal(lamp.wires.length, 2);
  assert.match(refused(lamp, [{ op: "connect", from: "a5", to: "d20" }]), /hole a5/);
  assert.match(refused(lamp, [{ op: "connect", from: "d1", to: "tp2" }]), /hole tp2/);
  assert.match(refused(lamp, [{ op: "connect", from: "d1", to: "d1" }]), /hole d1/);
  assert.match(refused(lamp, [{ op: "connect", from: "d1", to: "d99" }]), /hole on the board/);
  assert.match(refused(lamp, [{ op: "connect", from: "d1", to: "d2", colour: "pink" }]), /colour/);
  refused(lamp, [{ op: "connect", from: "d1" }]);
  assert.match(refused(lamp, [{ op: "disconnect", id: "w9" }]), /no wire called w9/);
  assert.match(refused(lamp, [{ op: "disconnect", id: "r1" }]), /no wire/);
});

test("remove takes one part away and leaves its wires where they were", () => {
  const result = changed(lamp, [{ op: "remove", id: "r1" }]);
  assert.deepEqual(result.circuit.parts.map((part) => part.id), ["bat1", "led1"]);
  assert.deepEqual(result.circuit.wires, lamp.wires);
  assert.deepEqual(result.made, []);
  assert.equal(lamp.parts.length, 3);
  assert.deepEqual(changed(lamp, [{ op: "remove", id: "r1" }, { op: "add", kind: "resistor", at: ["a5", "a9"], value: 10 }]).made, ["r1"]);
  assert.match(refused(lamp, [{ op: "remove", id: "r2" }]), /no part called r2/);
  assert.match(refused(lamp, [{ op: "remove", id: "w1" }]), /no part/);
  refused(lamp, [{ op: "remove" }]);
});

test("code replaces the program and is checked like any other", () => {
  const result = changed(lamp, [{ op: "code", code: "print('Example')\n" }]);
  assert.equal(result.circuit.code, "print('Example')\n");
  assert.equal(lamp.code, "");
  assert.match(refused(lamp, [{ op: "code", code: "x".repeat(12001) }]), /12000/);
  assert.match(refused(lamp, [{ op: "code", code: "a​b" }]), /invisible/);
  assert.match(refused(lamp, [{ op: "code", code: "a\r\nb" }]), /invisible/);
  refused(lamp, [{ op: "code", code: 5 }]);
  refused(lamp, [{ op: "code" }]);
  refused(lamp, [{ op: "code", code: "", name: "Example" }]);
});

test("changes are all or nothing and start from a valid circuit", () => {
  const ops: Op[] = [
    { op: "add", kind: "resistor", at: ["f1", "f5"], value: 100 },
    { op: "connect", from: "g1", to: "g9" },
    { op: "remove", id: "r1" },
    { op: "connect", from: "f1", to: "tp9" },
  ];
  assert.match(refused(lamp, ops), /hole f1/);
  assert.deepEqual(changed(lamp, ops.slice(0, 3)).made, ["r2", "w3"]);
  assert.deepEqual(changed(lamp, []), { circuit: lamp, made: [] });
  assert.notEqual(changed(lamp, []).circuit, lamp);
  refused(lamp, [{ op: "erase" }]);
  refused(lamp, [null]);
  refused(lamp, ["remove"]);
  refused(lamp, [{ op: "constructor" }]);
  refused(lamp, [{ id: "r1" }]);
  assert.ok("problem" in applyOps(lamp, { op: "remove", id: "r1" } as unknown as Op[]));
  assert.ok("problem" in applyOps({ ...lamp, board: "mini" } as unknown as Circuit, []));
  const full = made(Array.from({ length: 60 }, (_, index) => ({ id: `r${index + 1}`, kind: "resistor" as const, at: [`a${index + 1}`, `b${index + 1}`], value: 100 })), [], "full");
  assert.match(refused(full, [{ op: "add", kind: "resistor", at: ["f1", "f5"], value: 100 }]), /at most 60 parts/);
  assert.deepEqual(changed(full, [{ op: "remove", id: "r7" }, { op: "add", kind: "resistor", at: ["f1", "f5"], value: 100 }]).made, ["r7"]);
});

test("the netlist makes a node of every strip touched and grounds the battery's minus", () => {
  const netlist = netlistOf(lamp);
  assert.deepEqual(Object.keys(netlist.nodeOf).sort(), ["13t", "5t", "9t", "tn", "tp"]);
  assert.equal(netlist.nodes, 5);
  assert.equal(netlist.ground, 0);
  assert.equal(netlist.nodeOf.tn, 0);
  assert.deepEqual(netlist.nodeOf, { tn: 0, tp: 1, "5t": 2, "9t": 3, "13t": 4 });
  assert.equal(new Set(Object.values(netlist.nodeOf)).size, 5);
  assert.deepEqual(netlist.elements, [
    { type: "v", id: "bat1", p: 1, n: 0, volts: 9, ohms: 1.7 },
    { type: "r", id: "r1", a: 2, b: 3, ohms: 330 },
    { type: "d", id: "led1", a: 3, k: 4, model: models.led.red },
    { type: "r", id: "w1", a: 1, b: 2, ohms: 0.02 },
    { type: "r", id: "w2", a: 4, b: 0, ohms: 0.02 },
  ]);
  assert.deepEqual(netlistOf(emptyCircuit()), { nodes: 0, ground: 0, elements: [], nodeOf: {} });
});

test("ground is the supply's minus, then the battery's, then a Pico ground pin, then the lowest strip", () => {
  const battery: Part = { id: "bat1", kind: "battery", at: ["a1", "a2"], value: 3 };
  const supply: Part = { id: "usb1", kind: "supply", at: ["bp1", "bn1"], value: 2 };
  const second: Part = { id: "usb2", kind: "supply", at: ["j1", "j2"], value: 1 };
  const pico: Part = { id: "pico1", kind: "pico", at: picoAt };
  assert.equal(netlistOf(made([battery, pico, supply, second])).nodeOf.bn, 0);
  assert.equal(netlistOf(made([second, battery, pico, supply])).nodeOf["2b"], 0);
  assert.equal(netlistOf(made([pico, battery])).nodeOf["2t"], 0);
  assert.equal(netlistOf(made([pico])).nodeOf["7t"], 0);
  assert.equal(netlistOf(made([{ id: "r1", kind: "resistor", at: ["f9", "bp9"], value: 5 }, { id: "r2", kind: "resistor", at: ["tn3", "a4"], value: 5 }])).nodeOf.tn, 0);
  assert.equal(netlistOf(made([{ id: "r1", kind: "resistor", at: ["f9", "bp9"], value: 5 }, { id: "r2", kind: "resistor", at: ["a12", "a4"], value: 5 }])).nodeOf["4t"], 0);
  for (const circuit of [made([battery, pico, supply, second]), made([pico]), lamp]) {
    const netlist = netlistOf(circuit);
    assert.equal(netlist.ground, 0);
    const numbers = Object.values(netlist.nodeOf).sort((left, right) => left - right);
    assert.deepEqual(numbers, numbers.map((_, index) => index));
    for (const one of netlist.elements) {
      for (const [key, node] of Object.entries(one)) {
        if (["a", "b", "p", "n", "k", "c", "e", "d", "g", "s"].includes(key)) assert.ok(Number.isInteger(node) && node >= 0 && node < netlist.nodes, `${one.id}.${key}`);
      }
    }
  }
});

test("a wire is its own 20 milliohm element, left out when both ends share a strip", () => {
  const netlist = netlistOf(made([], [
    { id: "w1", from: "a1", to: "a9", colour: "red" },
    { id: "w2", from: "b1", to: "e1", colour: "red" },
    { id: "w3", from: "tp1", to: "tp30", colour: "red" },
    { id: "w4", from: "e9", to: "f9", colour: "red" },
    { id: "w5", from: "c9", to: "c1", colour: "red" },
  ]));
  assert.deepEqual(netlist.elements.map((one) => one.id), ["w1", "w4", "w5"]);
  assert.deepEqual(Object.keys(netlist.nodeOf).sort(), ["1t", "9b", "9t", "tp"]);
  assert.deepEqual(resistor(netlist, "w1"), { type: "r", id: "w1", a: netlist.nodeOf["1t"], b: netlist.nodeOf["9t"], ohms: 0.02 });
  assert.deepEqual(resistor(netlist, "w5"), { type: "r", id: "w5", a: netlist.nodeOf["9t"], b: netlist.nodeOf["1t"], ohms: 0.02 });
  assert.equal(resistor(netlist, "w4").b, netlist.nodeOf["9b"]);
});

test("batteries and the USB supply become sources with their internal resistance", () => {
  const parts: Part[] = [
    { id: "usb1", kind: "supply", at: ["tp1", "tn1"], value: 2 },
    { id: "bat1", kind: "battery", at: ["a1", "a2"], value: 3 },
    { id: "bat2", kind: "battery", at: ["a3", "a4"], value: 4.5 },
    { id: "bat3", kind: "battery", at: ["a5", "a6"], value: 6 },
    { id: "bat4", kind: "battery", at: ["a7", "a8"], value: 9 },
  ];
  const netlist = netlistOf(made(parts));
  assert.deepEqual(source(netlist, "usb1"), { type: "v", id: "usb1", p: netlist.nodeOf.tp, n: 0, volts: 5, ohms: 0.1, limit: 2 });
  assert.deepEqual([1, 2, 3, 4].map((number) => source(netlist, `bat${number}`).volts), [3, 4.5, 6, 9]);
  assert.deepEqual([1, 2, 3, 4].map((number) => Number(source(netlist, `bat${number}`).ohms.toFixed(6))), [0.3, 0.45, 0.6, 1.7]);
  assert.equal(source(netlist, "bat1").limit, undefined);
  assert.equal(source(netlist, "bat1").p, netlist.nodeOf["1t"]);
  assert.equal(source(netlist, "bat1").n, netlist.nodeOf["2t"]);
  assert.equal(batteryOhms(9), 1.7);
});

test("a button always joins the legs facing each other across the gap and joins its two columns only while pressed", () => {
  const circuit = made([{ id: "btn1", kind: "button", at: ["e5", "e7", "f5", "f7"] }, { id: "btn2", kind: "button", at: ["f17", "f15", "e17", "e15"] }]);
  const up = netlistOf(circuit);
  assert.deepEqual(up.elements.map((one) => one.id), ["btn1.a", "btn1.b", "btn2.a", "btn2.b"]);
  assert.deepEqual(resistor(up, "btn1.a"), { type: "r", id: "btn1.a", a: up.nodeOf["5t"], b: up.nodeOf["5b"], ohms: 0.001 });
  assert.deepEqual(resistor(up, "btn1.b"), { type: "r", id: "btn1.b", a: up.nodeOf["7t"], b: up.nodeOf["7b"], ohms: 0.001 });
  const down = netlistOf(circuit, { pressed: ["btn1"] });
  assert.deepEqual(down.elements.map((one) => one.id), ["btn1.a", "btn1.b", "btn1.s", "btn2.a", "btn2.b"]);
  assert.deepEqual(resistor(down, "btn1.s"), { type: "r", id: "btn1.s", a: down.nodeOf["5t"], b: down.nodeOf["7t"], ohms: 0.05 });
  assert.deepEqual(down.nodeOf, up.nodeOf);
  assert.equal(down.nodes, up.nodes);
  const both = netlistOf(circuit, { pressed: ["btn2", "btn1", "btn9"] });
  assert.deepEqual(resistor(both, "btn2.s"), { type: "r", id: "btn2.s", a: both.nodeOf["17b"], b: both.nodeOf["15b"], ohms: 0.05 });
  assert.deepEqual(resistor(both, "btn2.a"), { type: "r", id: "btn2.a", a: both.nodeOf["17b"], b: both.nodeOf["17t"], ohms: 0.001 });
});

test("a switch joins its middle leg to one side or the other", () => {
  const at = ["a3", "a4", "a5"];
  const left = netlistOf(made([{ id: "sw1", kind: "switch", at, set: 0 }]));
  const right = netlistOf(made([{ id: "sw1", kind: "switch", at, set: 1 }]));
  assert.equal(left.elements.length, 1);
  assert.equal(right.elements.length, 1);
  assert.deepEqual(resistor(left, "sw1.s"), { type: "r", id: "sw1.s", a: left.nodeOf["4t"], b: left.nodeOf["3t"], ohms: 0.05 });
  assert.deepEqual(resistor(right, "sw1.s"), { type: "r", id: "sw1.s", a: right.nodeOf["4t"], b: right.nodeOf["5t"], ohms: 0.05 });
  assert.equal(left.nodes, 3);
});

test("a pot splits its resistance at the wiper and never goes below an ohm", () => {
  const pot = (set: number): Netlist => netlistOf(made([{ id: "pot1", kind: "pot", at: ["a3", "a4", "a5"], value: 10000, set }]));
  const quarter = pot(0.25);
  assert.deepEqual(resistor(quarter, "pot1.a"), { type: "r", id: "pot1.a", a: quarter.nodeOf["3t"], b: quarter.nodeOf["4t"], ohms: 2500 });
  assert.deepEqual(resistor(quarter, "pot1.b"), { type: "r", id: "pot1.b", a: quarter.nodeOf["4t"], b: quarter.nodeOf["5t"], ohms: 7500 });
  assert.deepEqual([resistor(pot(0), "pot1.a").ohms, resistor(pot(0), "pot1.b").ohms], [1, 10000]);
  assert.deepEqual([resistor(pot(1), "pot1.a").ohms, resistor(pot(1), "pot1.b").ohms], [10000, 1]);
});

test("the simple two-leg parts map to one element named after the part", () => {
  const netlist = netlistOf(made([
    { id: "c1", kind: "capacitor", at: ["a1", "a2"], value: 1e-6 },
    { id: "d1", kind: "diode", at: ["a3", "a4"] },
    { id: "led1", kind: "led", at: ["a5", "a6"], colour: "blue" },
    { id: "mot1", kind: "motor", at: ["a7", "a8"] },
    { id: "bz1", kind: "buzzer", at: ["a9", "a10"] },
    { id: "ldr1", kind: "ldr", at: ["a11", "a12"], set: 0.6 },
    { id: "q1", kind: "npn", at: ["a13", "a14", "a15"] },
    { id: "m1", kind: "nmos", at: ["a18", "a17", "a16"] },
  ]));
  const node = (strip: string): number => netlist.nodeOf[strip] as number;
  assert.deepEqual(netlist.elements, [
    { type: "c", id: "c1", p: node("1t"), n: node("2t"), farads: 1e-6 },
    { type: "d", id: "d1", a: node("3t"), k: node("4t"), model: models.diode },
    { type: "d", id: "led1", a: node("5t"), k: node("6t"), model: models.led.blue },
    { type: "motor", id: "mot1", p: node("7t"), n: node("8t"), model: models.motor },
    { type: "r", id: "bz1", a: node("9t"), b: node("10t"), ohms: buzzer.ohms },
    { type: "r", id: "ldr1", a: node("11t"), b: node("12t"), ohms: ldrOhms(0.6) },
    { type: "q", id: "q1", c: node("15t"), b: node("14t"), e: node("13t"), model: models.npn },
    { type: "m", id: "m1", d: node("17t"), g: node("18t"), s: node("16t"), model: models.nmos },
  ]);
  assert.equal(netlist.nodeOf["1t"], 0);
});

test("the device models stay within what the parts' datasheets say", () => {
  const typical = { red: 2.0, yellow: 2.1, green: 2.2, blue: 3.3, white: 3.3 };
  for (const [colour, volts] of Object.entries(typical)) {
    const model = models.led[colour as keyof typeof typical];
    assert.ok(Math.abs(forwardVolts(model, 0.02) - volts) < 0.005, colour);
    assert.ok(forwardVolts(model, 0.001) < volts - 0.1, colour);
  }
  const small = forwardVolts(models.diode, 0.01);
  assert.ok(small > 0.6 && small < 1, String(small));
  assert.ok(models.npn.bf >= 100 && models.npn.bf <= 300);
  assert.ok(models.nmos.vto >= 1 && models.nmos.vto <= 2);
  const on = 1 / (models.nmos.kp * (4 - models.nmos.vto));
  assert.ok(on > 0.02 && on <= 0.035, String(on));
  const motor = models.motor;
  const speed = (volts: number): number => (motor.backEmf * volts) / (motor.ohms * motor.friction + motor.backEmf ** 2);
  const amps = (volts: number): number => (motor.friction * speed(volts)) / motor.backEmf;
  assert.ok(Math.abs((speed(6) * 60) / (2 * Math.PI) - 11500) < 150, String(speed(6)));
  assert.ok(Math.abs(amps(6) - 0.07) < 0.003, String(amps(6)));
  assert.ok(Math.abs(6 / motor.ohms - 0.8) < 1e-9);
  const settle = (3 * motor.inertia * motor.ohms) / (motor.ohms * motor.friction + motor.backEmf ** 2);
  assert.ok(settle > 0.1 && settle < 0.3, String(settle));
  assert.ok(5 / buzzer.ohms <= 0.03);
  assert.ok(buzzer.soundsAbove >= 3 && buzzer.soundsAbove < 5);
  assert.equal(ldrOhms(0), 1e6);
  assert.ok(Math.abs(ldrOhms(0.6) - 15000) < 1);
  assert.ok(ldrOhms(1) > 300 && ldrOhms(1) < 1000);
  assert.ok(Math.abs(Math.log10(ldrOhms(0.6) / ldrOhms(0.8)) - 0.7) < 1e-9);
  for (let step = 0; step < 20; step += 1) assert.ok(ldrOhms(step / 20) >= ldrOhms((step + 1) / 20));
  assert.equal(ldrOhms(-1), ldrOhms(0));
  assert.equal(ldrOhms(2), ldrOhms(1));
});

test("a light strip and a motion sensor load their supply pins", () => {
  const netlist = netlistOf(made([
    { id: "px1", kind: "strip", at: ["a1", "a2", "a3"], count: 30 },
    { id: "imu1", kind: "imu", at: ["f1", "f2", "f3", "f4", "f5", "f6", "f7", "f8"] },
  ]));
  const node = (strip: string): number => netlist.nodeOf[strip] as number;
  assert.deepEqual(netlist.elements.map((one) => one.id), ["px1", "px1.d", "imu1", "imu1.scl", "imu1.sda", "imu1.xda", "imu1.xcl", "imu1.ad0", "imu1.int"]);
  assert.deepEqual([resistor(netlist, "px1").a, resistor(netlist, "px1").b], [node("1t"), node("3t")]);
  assert.ok(Math.abs(5 / resistor(netlist, "px1").ohms - 0.03) < 1e-9);
  assert.deepEqual(resistor(netlist, "px1.d"), { type: "r", id: "px1.d", a: node("2t"), b: node("3t"), ohms: 10e6 });
  assert.deepEqual(resistor(netlist, "imu1"), { type: "r", id: "imu1", a: node("1b"), b: node("2b"), ohms: 825 });
  assert.deepEqual(resistor(netlist, "imu1.scl"), { type: "r", id: "imu1.scl", a: node("1b"), b: node("3b"), ohms: 4700 });
  assert.deepEqual(resistor(netlist, "imu1.sda"), { type: "r", id: "imu1.sda", a: node("1b"), b: node("4b"), ohms: 4700 });
  assert.deepEqual(resistor(netlist, "imu1.int"), { type: "r", id: "imu1.int", a: node("8b"), b: node("2b"), ohms: 10e6 });
});

test("the Pico's power, ground and other pins hang off one inside ground node", () => {
  const netlist = netlistOf(made([{ id: "pico1", kind: "pico", at: picoAt }]));
  assert.equal(Object.keys(netlist.nodeOf).length, 40);
  assert.equal(netlist.nodes, 41);
  assert.equal(netlist.elements.length, 40);
  const inside = 40;
  assert.ok(!Object.values(netlist.nodeOf).includes(inside));
  const strip = (pin: number): number => netlist.nodeOf[stripOf(picoAt[pin - 1] as string)] as number;
  assert.equal(strip(3), 0);
  for (const pin of [3, 8, 13, 18, 23, 28, 38]) assert.deepEqual(resistor(netlist, `pico1.gnd${pin}`), { type: "r", id: `pico1.gnd${pin}`, a: strip(pin), b: inside, ohms: 0.001 });
  assert.deepEqual(resistor(netlist, "pico1.agnd"), { type: "r", id: "pico1.agnd", a: strip(33), b: inside, ohms: 0.001 });
  assert.deepEqual(source(netlist, "pico1.vbus"), { type: "v", id: "pico1.vbus", p: strip(40), n: inside, volts: 5, ohms: 0.3, limit: 0.5 });
  assert.deepEqual(source(netlist, "pico1.3v3"), { type: "v", id: "pico1.3v3", p: strip(36), n: inside, volts: 3.3, ohms: 0.2, limit: 0.3 });
  for (const [name, pin] of [["run", 30], ["vref", 35], ["en", 37], ["vsys", 39]] as const) {
    assert.deepEqual(resistor(netlist, `pico1.${name}`), { type: "r", id: `pico1.${name}`, a: strip(pin), b: inside, ohms: 10e6 });
  }
  for (const pin of picoPins.filter((one) => one.gpio !== null)) {
    assert.deepEqual(resistor(netlist, `pico1.gp${pin.gpio}`), { type: "r", id: `pico1.gp${pin.gpio}`, a: strip(pin.pin), b: inside, ohms: 10e6 });
  }
  assert.equal(new Set(netlist.elements.map((one) => one.id)).size, 40);
});

test("the Pico's GPIO pins follow the live pin drives", () => {
  const circuit = made([{ id: "pico1", kind: "pico", at: picoAt }, { id: "usb1", kind: "supply", at: ["tp1", "tn1"], value: 1 }]);
  const netlist = netlistOf(circuit, {
    pins: {
      15: { mode: "out", level: 1 },
      16: { mode: "out", level: 0 },
      17: { mode: "out", level: 0.25 },
      18: { mode: "out", level: 7 },
      19: { mode: "out", level: Number.NaN },
      20: { mode: "in", pull: "up" },
      21: { mode: "in", pull: "down" },
      22: { mode: "in", pull: "none" },
      23: { mode: "out", level: 1 },
    },
  });
  assert.equal(netlist.nodeOf.tn, 0);
  assert.equal(netlist.nodes, 43);
  const inside = 42;
  const strip = (pin: number): number => netlist.nodeOf[stripOf(picoAt[pin - 1] as string)] as number;
  assert.deepEqual(source(netlist, "pico1.gp15"), { type: "v", id: "pico1.gp15", p: strip(20), n: inside, volts: 3.3, ohms: 40 });
  assert.equal(source(netlist, "pico1.gp16").volts, 0);
  assert.equal(source(netlist, "pico1.gp17").volts, 0.825);
  assert.equal(source(netlist, "pico1.gp18").volts, 3.3);
  assert.equal(source(netlist, "pico1.gp19").volts, 0);
  assert.equal(source(netlist, "pico1.gp19").p, strip(25));
  assert.deepEqual(resistor(netlist, "pico1.gp20"), { type: "r", id: "pico1.gp20", a: strip(26), b: strip(36), ohms: 60000 });
  assert.deepEqual(resistor(netlist, "pico1.gp21"), { type: "r", id: "pico1.gp21", a: strip(27), b: inside, ohms: 60000 });
  assert.deepEqual(resistor(netlist, "pico1.gp22"), { type: "r", id: "pico1.gp22", a: strip(29), b: inside, ohms: 10e6 });
  assert.deepEqual(resistor(netlist, "pico1.gp0"), { type: "r", id: "pico1.gp0", a: strip(1), b: inside, ohms: 10e6 });
  assert.equal(netlist.elements.filter((one) => one.id.startsWith("pico1.")).length, 40);
  assert.ok(!netlist.elements.some((one) => one.id === "pico1.gp23"));
});

test("every element's id leads back to its part or wire", () => {
  const start = made([{ id: "pico1", kind: "pico", at: picoAt }], [], "full");
  const spread: Op[] = kinds.filter((kind) => kind !== "pico").map((kind, index) => {
    const anchor = kind === "button" ? `e${26 + index * 2}` : kind === "lcd" ? "j48" : `${["a", "b", "c", "d", "g", "h", "i", "j"][index % 8]}${26 + Math.floor(index / 8) * 9}`;
    return { op: "add", kind, at: footprint(kind, "full", anchor, 0) as string[] } as Op;
  });
  assert.equal(spread.length, 30);
  const built = changed(start, [...spread, { op: "connect", from: "tp1", to: "a1" }, { op: "connect", from: "tn1", to: "tn2" }]);
  const netlist = netlistOf(built.circuit, { pressed: ["btn1"], pins: { 0: { mode: "out", level: 1 } } });
  const owners = new Set([...built.circuit.parts.map((part) => part.id), ...built.circuit.wires.map((wire) => wire.id)]);
  const seen = new Set<string>();
  for (const one of netlist.elements) {
    assert.match(one.id, /^[a-z]+[1-9][0-9]{0,2}(\.[a-z0-9]+)?$/);
    const owner = one.id.split(".")[0] as string;
    assert.ok(owners.has(owner), one.id);
    seen.add(owner);
  }
  assert.equal(new Set(netlist.elements.map((one) => one.id)).size, netlist.elements.length);
  assert.deepEqual([...seen].sort(), [...owners].filter((id) => id !== "w2").sort());
});
