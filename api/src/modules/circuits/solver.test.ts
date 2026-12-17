import assert from "node:assert/strict";
import test from "node:test";
import { batteryOhms, emptyCircuit, models, netlistOf, readCircuit } from "./model.js";
import type { Element, Netlist } from "./model.js";
import { createSim, solverConstants, solverWords, tiesOf, voltsAt } from "./solver.js";
import type { Solved, Unsolved } from "./solver.js";
import fixtureFile from "./solver-fixture.json" with { type: "json" };

type FixtureElement = Record<string, unknown> & { type: string; id: string; model?: string };
type FixtureDc = {
  name: string;
  nodes: number;
  ground: number;
  elements: FixtureElement[];
  volts: (number | null)[];
  amps: Record<string, number>;
  speeds: Record<string, number>;
  slack?: Record<string, number>;
};
type FixtureTran = {
  name: string;
  nodes: number;
  ground: number;
  elements: FixtureElement[];
  before?: FixtureElement[];
  widen: number;
  times: number[];
  tracks: Record<string, number[]>;
};
type Fixture = {
  ngspice: string;
  tolerance: {
    dc: { voltsRel: number; voltsAbs: number; ampsRel: number; ampsAbs: number; speedRel: number; speedAbs: number };
    tran: { voltsRel: number; voltsAbs: number; ampsRel: number; ampsAbs: number; capacitorAmpsWiden: number; speedRel: number; speedAbs: number };
    tranSim: { stepError: number; maxSolves: number; reltol: number; vntol: number; abstol: number };
  };
  models: Record<string, unknown>;
  dc: FixtureDc[];
  tran: FixtureTran[];
};

const fixture = fixtureFile as unknown as Fixture;

function netlistFrom(nodes: number, ground: number, elements: FixtureElement[]): Netlist {
  const made = elements.map((element) => (element.model === undefined ? element : { ...element, model: fixture.models[element.model] }));
  return { nodes, ground, elements: made as unknown as Element[], nodeOf: {} };
}

function solved(result: Solved | Unsolved): Solved {
  if (!result.ok) assert.fail(`expected a solve, got ${result.why}: ${result.words}`);
  return result;
}

function unsolved(result: Solved | Unsolved): Unsolved {
  if (result.ok) assert.fail("expected no solve");
  return result;
}

function near(actual: number, expected: number, rel: number, abs: number, label: string): void {
  const allowed = rel * Math.max(Math.abs(actual), Math.abs(expected)) + abs;
  assert.ok(Math.abs(actual - expected) <= allowed, `${label}: got ${actual}, expected ${expected}, allowed ${allowed}`);
}

const battery = (id: string, p: number, n: number, volts: number): Element => ({ type: "v", id, p, n, volts, ohms: batteryOhms(volts) });
const supply = (id: string, p: number, n: number, limit: number): Element => ({ type: "v", id, p, n, volts: 5, ohms: 0.1, limit });
const resistor = (id: string, a: number, b: number, ohms: number): Element => ({ type: "r", id, a, b, ohms });
const led = (id: string, a: number, k: number): Element => ({ type: "d", id, a, k, model: models.led.red });
const net = (nodes: number, elements: Element[], nodeOf: Record<string, number> = {}): Netlist => ({ nodes, ground: 0, elements, nodeOf });

const busy = net(8, [
  battery("bat1", 1, 0, 9),
  resistor("r1", 1, 2, 330),
  led("led1", 2, 3),
  { type: "q", id: "q1", c: 3, b: 4, e: 0, model: models.npn },
  resistor("r2", 1, 4, 47000),
  { type: "m", id: "m1", d: 5, g: 6, s: 0, model: models.nmos },
  resistor("r3", 1, 5, 100),
  resistor("r4", 1, 6, 10000),
  resistor("r5", 6, 0, 3300),
  { type: "motor", id: "mot1", p: 1, n: 7, model: models.motor },
  resistor("r6", 7, 0, 10),
  { type: "c", id: "c1", p: 4, n: 0, farads: 1e-6 },
  { type: "d", id: "d1", a: 0, k: 5, model: models.diode },
]);

test("the fixture covers every element type and enough cases", () => {
  assert.ok(fixture.dc.length >= 150, `only ${fixture.dc.length} DC cases`);
  assert.ok(fixture.tran.length >= 30, `only ${fixture.tran.length} transient cases`);
  const seen = new Set<string>();
  for (const item of [...fixture.dc, ...fixture.tran]) for (const element of item.elements) seen.add(element.type);
  assert.deepEqual([...seen].sort(), ["c", "d", "l", "m", "motor", "q", "r", "v"]);
  assert.ok(fixture.dc.some((item) => item.elements.some((element) => element.type === "v" && element["limit"] !== undefined)));
  assert.equal(fixture.ngspice, "ngspice-42");
});

for (const item of fixture.dc) {
  test(`DC matches ngspice: ${item.name}`, () => {
    const netlist = netlistFrom(item.nodes, item.ground, item.elements);
    const result = solved(createSim(netlist).dc());
    const tolerance = fixture.tolerance.dc;
    item.volts.forEach((expected, node) => {
      if (expected === null) return;
      near(result.volts[node] as number, expected, tolerance.voltsRel, tolerance.voltsAbs + (item.slack?.[String(node)] ?? 0), `volts at node ${node}`);
    });
    for (const [id, expected] of Object.entries(item.amps)) near(result.amps[id] as number, expected, tolerance.ampsRel, tolerance.ampsAbs, `amps through ${id}`);
    for (const [id, expected] of Object.entries(item.speeds)) near(result.speeds[id] as number, expected, tolerance.speedRel, tolerance.speedAbs, `speed of ${id}`);
  });
}

function runTran(item: FixtureTran, options: Parameters<typeof createSim>[1], widen: number): void {
  const netlist = netlistFrom(item.nodes, item.ground, item.elements);
  const sim = item.before === undefined ? createSim(netlist, options) : createSim(netlistFrom(item.nodes, item.ground, item.before), options);
  if (item.before !== undefined) {
    solved(sim.dc());
    sim.retarget(netlist);
  }
  const tolerance = fixture.tolerance.tran;
  const scales = new Map<string, number>();
  for (const [quantity, values] of Object.entries(item.tracks)) scales.set(quantity, values.reduce((most, value) => Math.max(most, Math.abs(value)), 0));
  let clock = 0;
  item.times.forEach((time, index) => {
    const result = solved(sim.step(time - clock));
    clock = time;
    for (const [quantity, values] of Object.entries(item.tracks)) {
      const expected = values[index] as number;
      const name = quantity.slice(quantity.indexOf("(") + 1, -1);
      const kind = quantity.startsWith("v(") ? "volts" : quantity.startsWith("i(") ? "amps" : "speed";
      const actual = kind === "volts" ? (result.volts[Number(name)] as number) : kind === "amps" ? (result.amps[name] as number) : (result.speeds[name] as number);
      const stores = kind === "amps" && item.elements.some((element) => element.id === name && element.type === "c");
      const rel = kind === "volts" ? tolerance.voltsRel : kind === "amps" ? tolerance.ampsRel * (stores ? tolerance.capacitorAmpsWiden : 1) : tolerance.speedRel;
      const abs = kind === "volts" ? tolerance.voltsAbs : kind === "amps" ? tolerance.ampsAbs : tolerance.speedAbs;
      const allowed = widen * (rel * (scales.get(quantity) as number) + abs);
      assert.ok(Math.abs(actual - expected) <= allowed, `${quantity} at ${time} s: got ${actual}, expected ${expected}, allowed ${allowed}`);
    }
  });
  near(sim.time(), clock, 1e-12, 0, "time");
}

for (const item of fixture.tran) {
  test(`over time matches ngspice: ${item.name}`, () => {
    runTran(item, fixture.tolerance.tranSim, item.widen);
  });
}

test("the everyday step settings stay within a few percent of ngspice on the smooth transient cases", () => {
  let checked = 0;
  for (const item of fixture.tran) {
    if (item.widen > 1 || item.name.includes("lc-") || item.name.startsWith("random")) continue;
    runTran(item, {}, 40);
    checked += 1;
  }
  assert.ok(checked >= 12, `only ${checked} checked`);
});

test("each recovery path is reachable and lands on the same answer", () => {
  const plain = solved(createSim(busy).dc());
  assert.equal(plain.path, "newton");
  const paths: [Parameters<typeof createSim>[1], Solved["path"]][] = [
    [{ plainCap: 0 }, "damped"],
    [{ plainCap: 0, dampedCap: 0 }, "gmin"],
    [{ plainCap: 0, dampedCap: 0, gminCap: 0 }, "source"],
  ];
  for (const [options, path] of paths) {
    const result = solved(createSim(busy, options).dc());
    assert.equal(result.path, path);
    result.volts.forEach((volts, node) => near(volts, plain.volts[node] as number, 1e-6, 1e-7, `${path} volts at ${node}`));
    for (const id of Object.keys(plain.amps)) near(result.amps[id] as number, plain.amps[id] as number, 1e-5, 1e-10, `${path} amps through ${id}`);
  }
});

test("a circuit that never settles says so in one plain sentence and never loops", () => {
  const began = Date.now();
  const result = unsolved(createSim(busy, { plainCap: 0, dampedCap: 0, gminCap: 0, sourceCap: 0 }).dc());
  assert.equal(result.why, "did-not-settle");
  assert.equal(result.words, "The simulator could not find voltages that settle for this circuit.");
  const starved = unsolved(createSim(busy, { plainCap: 2, dampedCap: 2, gminCap: 2, sourceCap: 2 }).dc());
  assert.equal(starved.why, "did-not-settle");
  const stepped = createSim(busy, { plainCap: 0, dampedCap: 0, gminCap: 0, sourceCap: 0, stepCap: 0, maxSolves: 5 });
  const failed = unsolved(stepped.step(0.01));
  assert.equal(failed.why, "did-not-settle");
  assert.ok(Date.now() - began < 5000);
  for (const words of Object.values(solverWords)) {
    assert.match(words, /^[A-Z][^.]*\.$/);
  }
});

test("a solver that failed can solve again once the circuit is changed", () => {
  const sim = createSim(net(2, [battery("bat1", 1, 0, 9), { type: "r", id: "r1", a: 1, b: 0, ohms: 0 }]));
  assert.equal(unsolved(sim.dc()).why, "bad-circuit");
  sim.retarget(net(2, [battery("bat1", 1, 0, 9), resistor("r1", 1, 0, 100)]));
  near(solved(sim.dc()).volts[1] as number, (9 * 100) / 101.7, 1e-9, 0, "volts");
});

test("values the simulator cannot use are a bad circuit", () => {
  const wrong: Element[][] = [
    [{ type: "r", id: "r1", a: 1, b: 0, ohms: 0 }],
    [{ type: "r", id: "r1", a: 1, b: 0, ohms: Number.NaN }],
    [{ type: "r", id: "r1", a: 1, b: 2, ohms: 10 }],
    [{ type: "r", id: "r1", a: 1, b: -1, ohms: 10 }],
    [{ type: "r", id: "r1", a: 1.5, b: 0, ohms: 10 }],
    [resistor("r1", 1, 0, 10), resistor("r1", 1, 0, 10)],
    [{ type: "v", id: "v1", p: 1, n: 0, volts: 5, ohms: 0 }],
    [{ type: "v", id: "v1", p: 1, n: 0, volts: 5, ohms: 1, limit: 0 }],
    [{ type: "v", id: "v1", p: 1, n: 0, volts: Number.POSITIVE_INFINITY, ohms: 1 }],
    [{ type: "c", id: "c1", p: 1, n: 0, farads: 0 }],
    [{ type: "l", id: "l1", a: 1, b: 0, henries: -1 }],
    [{ type: "d", id: "d1", a: 1, k: 0, model: { is: 0, n: 1, rs: 0 } }],
    [{ type: "q", id: "q1", c: 1, b: 1, e: 0, model: { is: 1e-14, bf: 0, br: 1 } }],
    [{ type: "m", id: "m1", d: 1, g: 1, s: 0, model: { vto: 1, kp: 0, lambda: 0 } }],
    [{ type: "motor", id: "mot1", p: 1, n: 0, model: { ...models.motor, inertia: 0 } }],
    [{ type: "motor", id: "mot1", p: 1, n: 0, model: { ...models.motor, friction: 0 } }],
    [{ type: "x", id: "x1" } as unknown as Element],
  ];
  for (const elements of wrong) {
    const sim = createSim(net(2, elements));
    const result = unsolved(sim.dc());
    assert.equal(result.why, "bad-circuit");
    assert.equal(result.words, "A part in this circuit has a value the simulator cannot use.");
    assert.equal(unsolved(sim.step(0.01)).why, "bad-circuit");
    assert.deepEqual(tiesOf(net(2, elements)), []);
  }
  assert.equal(unsolved(createSim({ nodes: 2, ground: 5, elements: [], nodeOf: {} }).dc()).why, "bad-circuit");
});

test("coils wired in a closed loop have no single answer", () => {
  const loop = net(3, [battery("bat1", 1, 0, 9), resistor("r1", 1, 2, 100), { type: "l", id: "l1", a: 2, b: 0, henries: 0.01 }, { type: "l", id: "l2", a: 2, b: 0, henries: 0.02 }]);
  const result = unsolved(createSim(loop).dc());
  assert.equal(result.why, "bad-circuit");
  assert.equal(result.words, "This circuit has no single answer, such as coils wired in a closed loop.");
  const stepped = solved(createSim(loop).step(0.001));
  near((stepped.amps["l1"] as number) + (stepped.amps["l2"] as number), 0.0885, 0.02, 0, "coil amps while stepping");
});

test("a step of no time or backwards is refused", () => {
  const sim = createSim(busy);
  for (const seconds of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
    const result = unsolved(sim.step(seconds));
    assert.equal(result.why, "bad-circuit");
    assert.equal(result.words, "The time to step by must be more than zero.");
  }
  assert.equal(sim.time(), 0);
});

test("no source at all, an empty circuit and floating strips are valid solves at 0 V", () => {
  const quiet = solved(createSim(net(4, [resistor("r1", 1, 0, 1000), led("led1", 1, 2), resistor("r2", 2, 0, 330)])).dc());
  assert.ok(quiet.volts.every((volts) => Math.abs(volts) < 1e-12));
  assert.ok(Math.abs(quiet.amps["led1"] as number) < 1e-15);
  assert.equal(quiet.note, null);
  const empty = createSim(netlistOf(emptyCircuit()));
  assert.equal(solved(empty.dc()).volts.length, 0);
  assert.equal(solved(empty.step(0.1)).volts.length, 0);
  assert.equal(empty.time(), 0.1);
  const loose = solved(createSim(net(5, [battery("bat1", 1, 0, 9), resistor("r1", 1, 0, 1000)])).dc());
  assert.deepEqual(Array.from(loose.volts.subarray(2)), [0, 0, 0]);
});

test("a floating island with its own battery is measured from that battery's minus", () => {
  const island = net(5, [battery("bat1", 1, 0, 9), resistor("r1", 1, 0, 1000), battery("bat2", 3, 2, 6), resistor("r2", 3, 4, 1000), resistor("r3", 4, 2, 1000)]);
  assert.deepEqual(tiesOf(island), [{ node: 2, siemens: solverConstants.strongTie }]);
  const result = solved(createSim(island).dc());
  near(result.volts[2] as number, 0, 0, 1e-9, "island minus");
  near(result.volts[4] as number, 3 * (2000 / 2000.6), 1e-9, 1e-9, "island middle");
  const coupled = net(4, [battery("bat1", 1, 0, 9), { type: "c", id: "c1", p: 1, n: 2, farads: 1e-6 }, resistor("r1", 2, 3, 1000)]);
  assert.deepEqual(tiesOf(coupled), [{ node: 2, siemens: solverConstants.weakTie }]);
  assert.deepEqual(tiesOf(net(3, [battery("bat1", 1, 0, 9), { type: "m", id: "m1", d: 1, g: 2, s: 0, model: models.nmos }])), []);
});

test("a supply folds back at its limit and a battery does not", () => {
  const shorted = solved(createSim(net(2, [supply("usb1", 1, 0, 0.5), resistor("w1", 1, 0, 0.02)])).dc());
  assert.equal(shorted.note, "limited");
  near(shorted.amps["usb1"] as number, -0.5, 1e-9, 0, "supply amps");
  near(shorted.volts[1] as number, 0.01, 1e-6, 0, "supply volts");
  near(shorted.amps["w1"] as number, 0.5, 1e-6, 0, "wire amps");
  const loaded = solved(createSim(net(2, [supply("usb1", 1, 0, 0.5), resistor("r1", 1, 0, 2)])).dc());
  assert.equal(loaded.note, "limited");
  near(loaded.volts[1] as number, 1, 1e-6, 0, "sagging volts");
  const easy = solved(createSim(net(2, [supply("usb1", 1, 0, 0.5), resistor("r1", 1, 0, 100)])).dc());
  assert.equal(easy.note, null);
  near(easy.volts[1] as number, (5 * 100) / 100.1, 1e-9, 0, "unlimited volts");
  const cell = solved(createSim(net(2, [battery("bat1", 1, 0, 9), resistor("w1", 1, 0, 0.02)])).dc());
  assert.equal(cell.note, null);
  near(cell.amps["w1"] as number, 9 / 1.72, 1e-9, 0, "short amps");
  const charging = createSim(net(2, [supply("usb1", 1, 0, 0.5), { type: "c", id: "c1", p: 1, n: 0, farads: 4.7e-3 }]));
  const early = solved(charging.step(0.01));
  assert.equal(early.note, "limited");
  near(early.volts[1] as number, (0.5 * 0.01) / 4.7e-3, 1e-3, 0, "ramp volts");
  const late = solved(charging.step(1));
  assert.equal(late.note, null);
  near(late.volts[1] as number, 5, 1e-6, 0, "charged volts");
});

test("amps run from the first terminal to the second and watts are what each element takes in", () => {
  const result = solved(createSim(net(3, [battery("bat1", 1, 0, 9), resistor("r1", 1, 2, 330), led("led1", 2, 0), resistor("r2", 0, 1, 1000)])).dc());
  assert.ok((result.amps["r1"] as number) > 0);
  assert.ok((result.amps["r2"] as number) < 0);
  assert.ok((result.amps["led1"] as number) > 0);
  assert.ok((result.amps["bat1"] as number) < 0);
  assert.ok((result.watts["bat1"] as number) < 0);
  assert.ok((result.watts["r1"] as number) > 0 && (result.watts["r2"] as number) > 0 && (result.watts["led1"] as number) > 0);
  near(result.amps["r1"] as number, result.amps["led1"] as number, 1e-9, 0, "series amps");
  near(-(result.amps["bat1"] as number), (result.amps["r1"] as number) - (result.amps["r2"] as number), 1e-9, 0, "battery amps");
  const backwards = solved(createSim(net(3, [battery("bat1", 1, 0, 9), resistor("r1", 1, 2, 330), led("led1", 0, 2)])).dc());
  assert.ok(Math.abs(backwards.amps["led1"] as number) < 1e-9);
  const charged = solved(createSim(net(2, [battery("bat1", 1, 0, 9), battery("bat2", 1, 0, 6)])).dc());
  assert.ok((charged.amps["bat2"] as number) > 0 && (charged.watts["bat2"] as number) > 0);
  const live = solved(createSim(busy).dc());
  assert.ok((live.amps["q1"] as number) > 0 && (live.amps["q1.b"] as number) > 0);
  const active = solved(createSim(net(4, [battery("bat1", 1, 0, 9), resistor("r1", 1, 2, 1000), resistor("r2", 1, 3, 1e6), { type: "q", id: "q1", c: 2, b: 3, e: 0, model: models.npn }])).dc());
  near((active.amps["q1"] as number) / (active.amps["q1.b"] as number), 200, 1e-3, 0, "gain in the active region");
  near(active.watts["q1"] as number, (active.volts[2] as number) * (active.amps["q1"] as number) + (active.volts[3] as number) * (active.amps["q1.b"] as number), 1e-9, 0, "transistor watts");
  assert.ok((live.amps["m1"] as number) > 0);
  assert.ok((live.amps["mot1"] as number) > 0 && (live.speeds["mot1"] as number) > 0);
  assert.equal(live.amps["c1"], 0);
  const filling = solved(createSim(net(3, [battery("bat1", 1, 0, 9), resistor("r1", 1, 2, 1000), { type: "c", id: "c1", p: 2, n: 0, farads: 1e-4 }])).step(0.01));
  assert.ok((filling.amps["c1"] as number) > 0 && (filling.watts["c1"] as number) > 0);
  near(filling.amps["c1"] as number, filling.amps["r1"] as number, 1e-6, 1e-12, "charging amps");
});

test("energy balances: the watts of every element sum to nothing", () => {
  const steady = solved(createSim(busy).dc());
  const given = -(steady.watts["bat1"] as number);
  assert.ok(given > 0.1);
  assert.ok(Math.abs(Object.values(steady.watts).reduce((sum, watts) => sum + watts, 0)) < 1e-9 * given);
  const sim = createSim(busy);
  for (let frame = 0; frame < 20; frame += 1) {
    const moving = solved(sim.step(0.002));
    assert.ok(Math.abs(Object.values(moving.watts).reduce((sum, watts) => sum + watts, 0)) < 1e-9 * given, `frame ${frame}`);
  }
});

test("retarget keeps capacitor volts, coil amps and motor speed by id when nodes are renumbered", () => {
  const first = net(5, [
    battery("bat1", 1, 0, 9),
    resistor("r1", 1, 2, 1000),
    { type: "c", id: "c1", p: 2, n: 0, farads: 1e-4 },
    { type: "motor", id: "mot1", p: 1, n: 0, model: models.motor },
    resistor("r2", 1, 3, 100),
    { type: "l", id: "l1", a: 3, b: 4, henries: 0.05 },
    resistor("r3", 4, 0, 100),
  ], { tp: 1, "5t": 2, "9t": 3, "12t": 4, tn: 0 });
  const sim = createSim(first);
  const before = solved(sim.dc());
  const heldVolts = before.volts[2] as number;
  const heldAmps = before.amps["l1"] as number;
  const heldSpeed = before.speeds["mot1"] as number;
  assert.ok(heldVolts > 8 && heldAmps > 0.04 && heldSpeed > 1000);
  const second = net(7, [
    resistor("w9", 6, 5, 0.02),
    { type: "c", id: "c2", p: 5, n: 0, farads: 1e-4 },
    { type: "motor", id: "mot1", p: 6, n: 0, model: models.motor },
    { type: "c", id: "c1", p: 4, n: 0, farads: 1e-4 },
    resistor("r1", 6, 4, 1e6),
    resistor("r2", 6, 3, 100),
    { type: "l", id: "l1", a: 3, b: 2, henries: 0.05 },
    resistor("r3", 2, 0, 100),
    { type: "motor", id: "mot2", p: 6, n: 0, model: models.motor },
    resistor("r9", 1, 0, 50),
  ], { tp: 6, "5t": 4, "9t": 3, "12t": 2, "20t": 5, "3t": 1, tn: 0 });
  sim.retarget(second);
  const after = solved(sim.step(1e-9));
  near(after.volts[4] as number, heldVolts, 1e-4, 0, "kept capacitor volts");
  near(after.amps["l1"] as number, heldAmps, 1e-3, 0, "kept coil amps");
  near(after.speeds["mot1"] as number, heldSpeed, 1e-3, 0, "kept motor speed");
  assert.ok(Math.abs(after.volts[5] as number) < 1, "a new capacitor starts empty");
  assert.ok(Math.abs(after.speeds["mot2"] as number) < 20, "a new motor starts at rest");
  const later = solved(sim.step(0.002));
  assert.ok((later.amps["mot1"] as number) < 0, "a spinning motor with its supply gone gives current back");
  assert.ok((later.speeds["mot1"] as number) < heldSpeed && (later.speeds["mot2"] as number) > 0);
});

test("an id that changes its element type, and elements that come and go, start afresh without trouble", () => {
  const driven = net(3, [supply("usb1", 1, 0, 1), { type: "v", id: "pico1.gp15", p: 2, n: 0, volts: 3.3, ohms: 40 }, resistor("r1", 2, 0, 1000), { type: "c", id: "c1", p: 2, n: 0, farads: 1e-6 }]);
  const pulled = net(3, [supply("usb1", 1, 0, 1), resistor("pico1.gp15", 2, 1, 60000), resistor("r1", 2, 0, 1000), { type: "c", id: "c1", p: 2, n: 0, farads: 1e-6 }, resistor("btn1.s", 1, 2, 0.05)]);
  const sim = createSim(driven);
  near(solved(sim.dc()).volts[2] as number, (3.3 * 1000) / 1040, 1e-9, 0, "driven");
  sim.retarget(pulled);
  near(solved(sim.dc()).volts[2] as number, 5 * (1000 / 1000.15), 1e-4, 0, "pressed");
  sim.retarget(driven);
  near(solved(sim.step(0.1)).volts[2] as number, (3.3 * 1000) / 1040, 1e-6, 0, "driven again");
  sim.retarget(net(0, []));
  assert.equal(solved(sim.dc()).volts.length, 0);
});

test("the same circuit gives the same numbers every time", () => {
  const run = (): number[] => {
    const sim = createSim(busy);
    const out = [...solved(sim.dc()).volts];
    for (let frame = 0; frame < 30; frame += 1) {
      if (frame === 10) sim.retarget({ ...busy, elements: busy.elements.map((element) => (element.id === "r5" ? { ...element, ohms: 100 } : element)) as Element[] });
      const result = solved(sim.step(1 / 60));
      out.push(...result.volts, ...Object.values(result.amps), ...Object.values(result.watts));
    }
    return out;
  };
  assert.deepEqual(run(), run());
});

test("a switch closing onto a capacitor stays stable, even on a tiny budget of work", () => {
  const open = net(4, [battery("bat1", 1, 0, 9), { type: "c", id: "c1", p: 2, n: 0, farads: 1e-4 }, resistor("r1", 2, 3, 470), led("led1", 3, 0)]);
  const closed = { ...open, elements: [...open.elements, resistor("sw1.s", 1, 2, 0.05)] };
  for (const options of [{}, { maxSolves: 3 }, { maxSolves: 0 }]) {
    const sim = createSim(open, options);
    solved(sim.dc());
    sim.retarget(closed);
    let last = 0;
    for (let frame = 0; frame < 30; frame += 1) {
      const result = solved(sim.step(1 / 60));
      const volts = result.volts[2] as number;
      assert.ok(volts >= last - 1e-6 && volts < 9, `frame ${frame}: ${volts}`);
      assert.ok((result.amps["c1"] as number) > -1e-6, `capacitor amps never ring negative: ${result.amps["c1"]}`);
      last = volts;
    }
    near(last, 8.97, 0.01, 0, "settled volts");
  }
});

test("a two-transistor flasher flashes at about the textbook rate", () => {
  const flasher = net(6, [
    battery("bat1", 1, 0, 9),
    resistor("r1", 1, 2, 470),
    resistor("r2", 1, 3, 47000),
    resistor("r3", 1, 4, 47000),
    resistor("r4", 1, 5, 470),
    { type: "q", id: "q1", c: 2, b: 4, e: 0, model: models.npn },
    { type: "q", id: "q2", c: 5, b: 3, e: 0, model: models.npn },
    { type: "c", id: "c1", p: 2, n: 3, farads: 1e-5 },
    { type: "c", id: "c2", p: 5, n: 4, farads: 2.2e-5 },
  ]);
  const sim = createSim(flasher);
  const rises: number[] = [];
  let wasHigh = false;
  for (let frame = 0; frame < 400; frame += 1) {
    const high = (solved(sim.step(0.01)).volts[2] as number) > 4.5;
    if (high && !wasHigh) rises.push(sim.time());
    wasHigh = high;
  }
  assert.ok(rises.length >= 3, `rises: ${rises}`);
  near((rises[2] as number) - (rises[1] as number), 0.693 * 47000 * 3.2e-5, 0.08, 0, "period");
});

test("stepping in one go or in many frames lands on the same place", () => {
  const circuit = net(3, [battery("bat1", 1, 0, 9), resistor("r1", 1, 2, 10000), { type: "c", id: "c1", p: 2, n: 0, farads: 1e-5 }]);
  const whole = createSim(circuit);
  const once = solved(whole.step(0.1));
  const framed = createSim(circuit);
  let last = solved(framed.step(0.001));
  for (let frame = 1; frame < 100; frame += 1) last = solved(framed.step(0.001));
  const exact = 9 * (1 - Math.exp(-0.1 / 0.1));
  near(once.volts[2] as number, exact, 5e-3, 0, "one step");
  near(last.volts[2] as number, exact, 5e-3, 0, "many frames");
  near(whole.time(), framed.time(), 1e-9, 0, "time");
  assert.ok(once.steps > 1);
});

test("the helper reads a strip's volts and knows an unknown strip", () => {
  const circuit = net(2, [battery("bat1", 1, 0, 9), resistor("r1", 1, 0, 1000)], { tp: 1, tn: 0 });
  const result = solved(createSim(circuit).dc());
  assert.equal(voltsAt(circuit, result, "tp"), result.volts[1]);
  assert.equal(voltsAt(circuit, result, "tn"), 0);
  assert.equal(voltsAt(circuit, result, "9t"), null);
});

test("it stays quick: a 40-strip circuit solves and steps well inside a frame", () => {
  const elements: Element[] = [supply("usb1", 1, 0, 2)];
  let rail = 1;
  for (let k = 0; k < 12; k += 1) {
    const node = 2 + k * 3;
    elements.push(resistor(`w${k + 1}`, rail, node, 0.02));
    rail = node;
    if (k % 4 === 3) {
      elements.push(resistor(`r${k + 1}`, rail, node + 1, 10000), { type: "q", id: `q${k + 1}`, c: node + 2, b: node + 1, e: 0, model: models.npn }, resistor(`rc${k + 1}`, rail, node + 2, 470));
      elements.push({ type: "c", id: `c${k + 1}`, p: node + 1, n: 0, farads: 1e-5 });
    } else {
      elements.push(resistor(`r${k + 1}`, rail, node + 1, 330), led(`led${k + 1}`, node + 1, node + 2), resistor(`g${k + 1}`, node + 2, 0, 0.02));
    }
  }
  elements.push({ type: "motor", id: "mot1", p: rail, n: 0, model: models.motor });
  const circuit = net(38, elements);
  const sim = createSim(circuit);
  solved(sim.dc());
  for (let warm = 0; warm < 200; warm += 1) solved(sim.step(1 / 60));
  const began = process.hrtime.bigint();
  for (let frame = 0; frame < 500; frame += 1) solved(sim.step(1 / 60));
  for (let again = 0; again < 500; again += 1) solved(sim.dc());
  const each = Number(process.hrtime.bigint() - began) / 1e6 / 1000;
  assert.ok(each < 2, `${each} ms a call`);
});

const fuzzFinds: { name: string; circuit: unknown }[] = [
  {
    name: "two NPNs, a diode and a capacitor on rows held only by junctions",
    circuit: {
      v: 1,
      board: "half",
      parts: [
        { id: "bat1", kind: "battery", at: ["tp1", "tn1"], value: 9 },
        { id: "q1", kind: "npn", at: ["g5", "g6", "g7"] },
        { id: "q2", kind: "npn", at: ["h5", "h4", "h3"] },
        { id: "d2", kind: "diode", at: ["j7", "j11"] },
        { id: "c2", kind: "capacitor", at: ["f5", "f1"], value: 0.00018 },
      ],
      wires: [
        { id: "w10", from: "bp18", to: "j20", colour: "red" },
        { id: "w14", from: "bp1", to: "g11", colour: "red" },
        { id: "w17", from: "h20", to: "tp18", colour: "red" },
        { id: "w28", from: "i6", to: "c22", colour: "blue" },
      ],
      code: "",
    },
  },
  {
    name: "a Pico, a motor, an NPN and two strips",
    circuit: {
      v: 1,
      board: "half",
      parts: [
        { id: "bat1", kind: "battery", at: ["tp1", "tn1"], value: 6 },
        { id: "pico1", kind: "pico", at: [..."cccccccccccccccccccc"].map((row, k) => `${row}${k + 2}`).concat([..."hhhhhhhhhhhhhhhhhhhh"].map((row, k) => `${row}${21 - k}`)) },
        { id: "mot1", kind: "motor", at: ["bn13", "tp20"] },
        { id: "q1", kind: "npn", at: ["e22", "e23", "e24"] },
        { id: "px1", kind: "strip", at: ["e16", "tn22", "d24"], count: 14 },
        { id: "px2", kind: "strip", at: ["bn7", "h23", "j5"], count: 13 },
      ],
      wires: [
        { id: "w3", from: "bn28", to: "b22", colour: "black" },
        { id: "w4", from: "bp20", to: "tp7", colour: "red" },
        { id: "w7", from: "bp21", to: "a23", colour: "red" },
        { id: "w18", from: "tp10", to: "j20", colour: "red" },
        { id: "w19", from: "tn10", to: "bn26", colour: "black" },
      ],
      code: "",
    },
  },
];

for (const find of fuzzFinds) {
  test(`the runner's fuzz find now steps: ${find.name}`, () => {
    const read = readCircuit(find.circuit);
    if ("problem" in read) assert.fail(read.problem);
    const sim = createSim(netlistOf(read.circuit));
    const first = solved(sim.step(1e-6));
    assert.ok(first.volts.every((volts) => Number.isFinite(volts)));
    for (let frame = 0; frame < 50; frame += 1) solved(sim.step(1 / 60));
    near(sim.time(), 1e-6 + 50 / 60, 1e-9, 0, "time");
  });
}

test("a step that ran out of solves says it was rushed, and an ordinary one does not", () => {
  const rc = net(3, [battery("bat1", 1, 0, 9), resistor("r1", 1, 2, 5000), { type: "c", id: "c1", p: 2, n: 0, farads: 1e-6 }]);
  assert.equal(solved(createSim(rc).step(1 / 60)).rushed, false);
  assert.equal(solved(createSim(rc).dc()).rushed, false);
  const rushed = solved(createSim(rc, { maxSolves: 4 }).step(1 / 60));
  assert.equal(rushed.rushed, true);
  assert.equal(solved(createSim(net(2, [battery("bat1", 1, 0, 9), resistor("r1", 1, 0, 100)]), { maxSolves: 1 }).step(1)).rushed, false);
});

test("the last-resort loose solve has its own path word", () => {
  const ledCircuit = net(3, [supply("usb1", 1, 0, 3), resistor("r1", 1, 2, 330), led("led1", 2, 0)]);
  const loose = solved(createSim(ledCircuit, { plainCap: 5, dampedCap: 0, gminCap: 0, sourceCap: 0 }).dc());
  assert.equal(loose.path, "relaxed");
  const strict = solved(createSim(ledCircuit).dc());
  assert.equal(strict.path, "newton");
  near(loose.amps["led1"] as number, strict.amps["led1"] as number, 1e-6, 0, "loose answer");
});

test("the first step after a change judges its error from the slope just after the change", () => {
  const rc = (volts: number): Netlist => net(3, [{ type: "v", id: "v1", p: 1, n: 0, volts, ohms: 1e-3 }, resistor("r1", 1, 2, 4999.999), { type: "c", id: "c1", p: 2, n: 0, farads: 1e-6 }]);
  for (const each of [1 / 60, 1e-3, 1e-4]) {
    const sim = createSim(rc(0));
    solved(sim.dc());
    solved(sim.step(0.1));
    sim.retarget(rc(5));
    let clock = 0;
    let worst = 0;
    while (clock < 0.03 - 1e-12) {
      const result = solved(sim.step(each));
      clock += each;
      worst = Math.max(worst, Math.abs((result.volts[2] as number) - 5 * (1 - Math.exp(-clock / 5e-3))));
    }
    assert.ok(worst < 0.005 * 5, `worst ${worst} V stepping ${each} s`);
  }
});

test("a folded supply driven backwards is held near 0 V rather than pushed negative", () => {
  const limited = (id: string, p: number, n: number, limit: number): Element => ({ type: "v", id, p, n, volts: 5, ohms: 0.1, limit });
  const result = solved(createSim(net(3, [limited("usb1", 1, 0, 0.5), limited("usb2", 2, 1, 0.3), resistor("r1", 2, 0, 1)])).dc());
  const across = (result.volts[2] as number) - (result.volts[1] as number);
  assert.ok(across < 0 && across > -0.05, `across ${across}`);
  near(result.amps["r1"] as number, 0.5, 1e-6, 0, "the stronger supply sets the current");
  assert.ok((result.watts["usb2"] as number) < 0.02);
  assert.equal(result.note, "limited");
});

test("the MOSFET's body diode is continuous where its reverse branch begins", () => {
  const edge = -3 * solverConstants.thermalVolts;
  const amps = [edge - 1e-9, edge + 1e-9].map((drain) => solved(createSim(net(3, [{ type: "v", id: "v1", p: 1, n: 0, volts: drain, ohms: 1e-9 }, { type: "m", id: "m1", d: 1, g: 2, s: 0, model: models.nmos }, resistor("r1", 2, 0, 1000)])).dc()).amps["m1"] as number);
  assert.ok(Math.abs((amps[0] as number) - (amps[1] as number)) < 1e-18, `${amps[0]} against ${amps[1]}`);
});

test("held state can be read out and put back by id", () => {
  const circuit = net(4, [battery("bat1", 1, 0, 6), resistor("r1", 1, 2, 1000), { type: "c", id: "c1", p: 2, n: 0, farads: 1e-4 }, { type: "motor", id: "mot1", p: 1, n: 3, model: models.motor }, resistor("r2", 3, 0, 1)]);
  const first = createSim(circuit);
  for (let frame = 0; frame < 6; frame += 1) solved(first.step(1 / 60));
  const held = first.held?.();
  assert.ok(held !== undefined);
  const second = createSim(circuit);
  second.hold?.(held);
  assert.deepEqual(second.held?.(), held);
  const one = solved(first.step(1 / 60));
  const two = solved(second.step(1 / 60));
  near(two.volts[2] as number, one.volts[2] as number, 1e-3, 1e-6, "capacitor");
  near(two.speeds["mot1"] as number, one.speeds["mot1"] as number, 1e-3, 1e-6, "motor speed");
});

test("a settled circuit is not solved again every frame, and a change or a slow drift still moves it", () => {
  const charging = net(3, [battery("bat1", 1, 0, 5), resistor("r1", 1, 2, 1000), { type: "c", id: "c1", p: 2, n: 0, farads: 1e-6 }]);
  const sim = createSim(charging);
  for (let frame = 0; frame < 60; frame += 1) solved(sim.step(1 / 60));
  const first = solved(sim.step(1 / 60));
  const second = solved(sim.step(1 / 60));
  assert.equal(second, first);
  near(second.volts[2] as number, second.volts[1] as number, 1e-9, 1e-9, "settled at the battery's volts");
  const clock = sim.time();
  for (let frame = 0; frame < 120; frame += 1) solved(sim.step(1 / 60));
  near(sim.time(), clock + 2, 1e-9, 0, "time goes on while settled");
  sim.retarget(net(3, [battery("bat1", 1, 0, 3), resistor("r1", 1, 2, 1000), { type: "c", id: "c1", p: 2, n: 0, farads: 1e-6 }]));
  const moved = solved(sim.step(1e-3));
  assert.notEqual(moved, second);
  near(moved.volts[2] as number, 3 + 2 * Math.exp(-1), 1e-3, 1e-3, "one time constant after the change");
  const drifting = createSim(net(3, [battery("bat1", 1, 0, 5), { type: "c", id: "c1", p: 1, n: 2, farads: 1e-7 }, { type: "c", id: "c2", p: 2, n: 0, farads: 1e-7 }, resistor("r1", 2, 0, 1e8)]));
  const start = solved(drifting.step(1e-3)).volts[2] as number;
  let last: Solved | null = null;
  let same = 0;
  for (let frame = 0; frame < 600; frame += 1) {
    const now = solved(drifting.step(1 / 60));
    if (now === last) same += 1;
    last = now;
  }
  assert.equal(same, 0, "a drifting circuit is solved every frame");
  assert.ok((last?.volts[2] as number) < start - 0.05, `the mid-point drifts: ${start} then ${last?.volts[2]}`);
});

const quietCases: Record<string, (Netlist | "dc" | "hold" | number)[]> = {
  "seed 7 case 865": [
    { nodes: 3, ground: 0, nodeOf: {}, elements: [{ type: "v", id: "v0", p: 1, n: 0, volts: 3.3, ohms: 1.1707088271155954, limit: 0.5 }, { type: "l", id: "l0", a: 0, b: 1, henries: 0.01 }, { type: "m", id: "m1", d: 1, g: 2, s: 2, model: { vto: 1.5, kp: 11.43, lambda: 0.01 } }, { type: "r", id: "r2", a: 1, b: 2, ohms: 28252.321276598173 }, { type: "d", id: "d3", a: 0, k: 1, model: { is: 2.52e-9, n: 1.752, rs: 0.568 } }, { type: "c", id: "c4", p: 2, n: 1, farads: 1e-7 }] },
    0.016666666666666666,
    0.25,
    0.016666666666666666,
    0.05,
    0.00016666666666666666,
    0.016666666666666666,
    { nodes: 3, ground: 0, nodeOf: {}, elements: [{ type: "v", id: "v0", p: 1, n: 0, volts: 5, ohms: 1.1707088271155954, limit: 0.5 }, { type: "l", id: "l0", a: 0, b: 1, henries: 0.01 }, { type: "m", id: "m1", d: 1, g: 2, s: 2, model: { vto: 1.5, kp: 11.43, lambda: 0.01 } }, { type: "r", id: "r2", a: 1, b: 2, ohms: 28252.321276598173 }, { type: "d", id: "d3", a: 0, k: 1, model: { is: 2.52e-9, n: 1.752, rs: 0.568 } }, { type: "c", id: "c4", p: 2, n: 1, farads: 1e-7 }] },
    0.016666666666666666,
    0.016666666666666666,
    { nodes: 3, ground: 0, nodeOf: {}, elements: [{ type: "v", id: "v0", p: 1, n: 0, volts: 5, ohms: 1.1707088271155954, limit: 0.5 }, { type: "l", id: "l0", a: 0, b: 1, henries: 0.01 }, { type: "m", id: "m1", d: 1, g: 2, s: 2, model: { vto: 1.5, kp: 11.43, lambda: 0.01 } }, { type: "r", id: "r2", a: 1, b: 2, ohms: 194.6992548922902 }, { type: "d", id: "d3", a: 0, k: 1, model: { is: 2.52e-9, n: 1.752, rs: 0.568 } }, { type: "c", id: "c4", p: 2, n: 1, farads: 1e-7 }] },
    0.05,
    0.05,
    0.05,
    0.25,
    0.016666666666666666,
    0.016666666666666666,
    0.05,
    0.0016666666666666668,
    0.25,
  ],
  "seed 7 case 925": [
    { nodes: 6, ground: 0, nodeOf: {}, elements: [{ type: "v", id: "v0", p: 1, n: 0, volts: 3, ohms: 1.368466319423169, limit: 0.5 }, { type: "c", id: "c0", p: 4, n: 5, farads: 0.000001 }, { type: "r", id: "r1", a: 3, b: 4, ohms: 35.81618898125134 }, { type: "r", id: "r2", a: 2, b: 0, ohms: 1005.230698596108 }, { type: "d", id: "d3", a: 3, k: 2, model: { is: 1.084e-18, n: 3.2, rs: 10 } }, { type: "l", id: "l4", a: 0, b: 1, henries: 0.01 }] },
    "dc",
    0.05,
    0.016666666666666666,
    0.0016666666666666668,
    0.25,
    0.05,
    0.016666666666666666,
    0.25,
  ],
  "seed 9 case 1935": [
    { nodes: 4, ground: 0, nodeOf: {}, elements: [{ type: "v", id: "v0", p: 1, n: 0, volts: 5, ohms: 1.346585000306368, limit: 0.5 }, { type: "r", id: "r0", a: 3, b: 0, ohms: 8.024498253484255 }, { type: "m", id: "m1", d: 3, g: 2, s: 0, model: { vto: 1.5, kp: 11.43, lambda: 0.01 } }, { type: "q", id: "q2", c: 1, b: 2, e: 3, model: { is: 1e-14, bf: 200, br: 5 } }, { type: "r", id: "r3", a: 2, b: 0, ohms: 607.4771809977617 }, { type: "d", id: "d4", a: 0, k: 2, model: { is: 1.084e-18, n: 3.2, rs: 10 } }, { type: "d", id: "d5", a: 0, k: 3, model: { is: 1.084e-18, n: 3.2, rs: 10 } }, { type: "m", id: "m6", d: 3, g: 2, s: 1, model: { vto: 1.5, kp: 11.43, lambda: 0.01 } }, { type: "r", id: "r7", a: 0, b: 2, ohms: 232.7729182138037 }, { type: "m", id: "m8", d: 0, g: 2, s: 3, model: { vto: 1.5, kp: 11.43, lambda: 0.01 } }] },
    "dc",
    0.016666666666666666,
    0.00016666666666666666,
    "hold",
    0.0016666666666666668,
    0.05,
    0.016666666666666666,
    "hold",
    0.00016666666666666666,
    0.016666666666666666,
    0.00016666666666666666,
    { nodes: 4, ground: 0, nodeOf: {}, elements: [{ type: "v", id: "v0", p: 1, n: 0, volts: 5, ohms: 1.346585000306368, limit: 0.5 }, { type: "r", id: "r0", a: 3, b: 0, ohms: 8.024498253484255 }, { type: "m", id: "m1", d: 3, g: 2, s: 0, model: { vto: 1.5, kp: 11.43, lambda: 0.01 } }, { type: "q", id: "q2", c: 1, b: 2, e: 3, model: { is: 1e-14, bf: 200, br: 5 } }, { type: "r", id: "r3", a: 2, b: 0, ohms: 308.3170594901785 }, { type: "d", id: "d4", a: 0, k: 2, model: { is: 1.084e-18, n: 3.2, rs: 10 } }, { type: "d", id: "d5", a: 0, k: 3, model: { is: 1.084e-18, n: 3.2, rs: 10 } }, { type: "m", id: "m6", d: 3, g: 2, s: 1, model: { vto: 1.5, kp: 11.43, lambda: 0.01 } }, { type: "r", id: "r7", a: 0, b: 2, ohms: 232.7729182138037 }, { type: "m", id: "m8", d: 0, g: 2, s: 3, model: { vto: 1.5, kp: 11.43, lambda: 0.01 } }] },
    0.016666666666666666,
    0.016666666666666666,
    { nodes: 4, ground: 0, nodeOf: {}, elements: [{ type: "v", id: "v0", p: 1, n: 0, volts: 3, ohms: 2.0899743599817158, limit: 0.5 }, { type: "m", id: "m0", d: 0, g: 3, s: 3, model: { vto: 1.5, kp: 11.43, lambda: 0.01 } }, { type: "r", id: "r1", a: 3, b: 2, ohms: 161134.17178821447 }, { type: "m", id: "m2", d: 3, g: 2, s: 3, model: { vto: 1.5, kp: 11.43, lambda: 0.01 } }, { type: "l", id: "l3", a: 0, b: 1, henries: 0.001 }, { type: "r", id: "r4", a: 0, b: 3, ohms: 2.007590617433967 }, { type: "c", id: "c5", p: 3, n: 1, farads: 0.00001 }, { type: "r", id: "r6", a: 2, b: 0, ohms: 32021.54145794609 }] },
    0.05,
    0.00016666666666666666,
    0.05,
    0.016666666666666666,
    0.016666666666666666,
    0.25,
    0.00016666666666666666,
    0.00016666666666666666,
    0.05,
    0.0016666666666666668,
    0.25,
    0.00016666666666666666,
    0.016666666666666666,
    0.00016666666666666666,
    0.016666666666666666,
    0.05,
    0.016666666666666666,
    { nodes: 4, ground: 0, nodeOf: {}, elements: [{ type: "v", id: "v0", p: 1, n: 0, volts: 5, ohms: 2.0899743599817158, limit: 0.5 }, { type: "m", id: "m0", d: 0, g: 3, s: 3, model: { vto: 1.5, kp: 11.43, lambda: 0.01 } }, { type: "r", id: "r1", a: 3, b: 2, ohms: 161134.17178821447 }, { type: "m", id: "m2", d: 3, g: 2, s: 3, model: { vto: 1.5, kp: 11.43, lambda: 0.01 } }, { type: "l", id: "l3", a: 0, b: 1, henries: 0.001 }, { type: "r", id: "r4", a: 0, b: 3, ohms: 1060.0056363724846 }, { type: "c", id: "c5", p: 3, n: 1, farads: 1e-7 }, { type: "r", id: "r6", a: 2, b: 0, ohms: 7573.789816784449 }] },
    0.0016666666666666668,
    0.05,
    0.0016666666666666668,
    { nodes: 4, ground: 0, nodeOf: {}, elements: [{ type: "v", id: "v0", p: 1, n: 0, volts: 9, ohms: 2.0899743599817158, limit: 0.5 }, { type: "m", id: "m0", d: 0, g: 3, s: 3, model: { vto: 1.5, kp: 11.43, lambda: 0.01 } }, { type: "r", id: "r1", a: 3, b: 2, ohms: 161134.17178821447 }, { type: "m", id: "m2", d: 3, g: 2, s: 3, model: { vto: 1.5, kp: 11.43, lambda: 0.01 } }, { type: "l", id: "l3", a: 0, b: 1, henries: 0.001 }, { type: "r", id: "r4", a: 0, b: 3, ohms: 1060.0056363724846 }, { type: "c", id: "c5", p: 3, n: 1, farads: 1e-7 }, { type: "r", id: "r6", a: 2, b: 0, ohms: 7573.789816784449 }] },
    0.016666666666666666,
    { nodes: 4, ground: 0, nodeOf: {}, elements: [{ type: "v", id: "v0", p: 1, n: 0, volts: 9, ohms: 2.0899743599817158, limit: 0.5 }, { type: "m", id: "m0", d: 0, g: 3, s: 3, model: { vto: 1.5, kp: 11.43, lambda: 0.01 } }, { type: "r", id: "r1", a: 3, b: 2, ohms: 946.826347897883 }, { type: "m", id: "m2", d: 3, g: 2, s: 3, model: { vto: 1.5, kp: 11.43, lambda: 0.01 } }, { type: "l", id: "l3", a: 0, b: 1, henries: 0.001 }, { type: "r", id: "r4", a: 0, b: 3, ohms: 982122.0152122609 }, { type: "c", id: "c5", p: 3, n: 1, farads: 1e-7 }, { type: "r", id: "r6", a: 2, b: 0, ohms: 7573.789816784449 }] },
    0.05,
    0.0016666666666666668,
    0.25,
    0.016666666666666666,
    0.00016666666666666666,
    0.25,
    "hold",
    0.016666666666666666,
    0.016666666666666666,
    0.016666666666666666,
  ],
};

test("time skipped while settled is stepped apart from the next frame, so no frame fails where single frames pass and the clock keeps up", () => {
  for (const [name, [first, ...ops]] of Object.entries(quietCases)) {
    const sim = createSim(first as Netlist);
    let due = 0;
    ops.forEach((op, index) => {
      if (op === "dc") sim.dc();
      else if (op === "hold") sim.hold?.(sim.held?.() ?? {});
      else if (typeof op === "object") sim.retarget(op);
      else {
        due += op;
        const result = sim.step(op);
        assert.ok(result.ok, `${name}, call ${index + 1}: ${result.ok ? "" : result.why}`);
        near(sim.time(), due, 0, 1e-9, `${name}, call ${index + 1}: time`);
      }
    });
  }
});

test("new values on the same circuit give what a fresh solver gives", () => {
  const shaped = (ohms: number, volts: number, farads: number): Netlist =>
    net(5, [battery("bat1", 1, 0, volts), resistor("r1", 1, 2, ohms), { type: "q", id: "q1", c: 3, b: 2, e: 0, model: models.npn }, resistor("r2", 1, 4, 220), led("led1", 4, 3), { type: "c", id: "c1", p: 2, n: 0, farads }]);
  const sim = createSim(shaped(10000, 9, 1e-6));
  solved(sim.dc());
  for (const [ohms, volts, farads] of [[4700, 9, 1e-6], [100000, 6, 2e-6], [1000, 3, 1e-6], [22000, 9, 1e-5]] as const) {
    const next = shaped(ohms, volts, farads);
    sim.retarget(next);
    const kept = solved(sim.dc());
    const fresh = solved(createSim(next).dc());
    kept.volts.forEach((value, node) => near(value, fresh.volts[node] as number, 1e-6, 1e-9, `${ohms} Ω, ${volts} V: volts at ${node}`));
    for (const id of ["r1", "r2", "led1", "q1", "q1.b", "bat1"]) near(kept.amps[id] as number, fresh.amps[id] as number, 1e-6, 1e-12, `${ohms} Ω, ${volts} V: amps in ${id}`);
  }
});
