// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";

/**
 * @typedef {[number, number]} Spot
 * @typedef {{ tag: string, attrs: Record<string, string | number>, kids: Shape[], text: string | null }} Shape
 */

/**
 * @param {string} file
 * @returns {Promise<any>}
 */
async function bundled(file) {
  const built = await build({ entryPoints: [new URL(file, import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: new URL(".", import.meta.url).pathname });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

const model = await bundled("./src/circuits/model.ts");
const schematic = await bundled("./src/circuits/schematic.ts");
const { starters } = await bundled("./src/circuits/starters.ts");
const { lessons } = await bundled("./src/circuits/lessons.ts");

/**
 * @param {any[]} ops
 * @param {string} [board]
 * @returns {any}
 */
function made(ops, board = "half") {
  const out = model.applyOps(model.emptyCircuit(board), ops);
  assert.equal(out.problem, undefined);
  return out.circuit;
}

const picoBoard = made([
  { op: "add", kind: "pico", at: model.footprint("pico", "half", "c1", 0) },
  { op: "add", kind: "resistor", at: ["a20", "a26"], value: 330 },
  { op: "add", kind: "led", at: ["d26", "d30"], colour: "green" },
  { op: "connect", from: "a30", to: "tn30" },
  { op: "add", kind: "button", at: ["e22", "e24", "f22", "f24"] },
  { op: "connect", from: "b19", to: "b22" },
  { op: "connect", from: "j24", to: "bn24" },
  { op: "add", kind: "strip", at: ["j1", "j20", "bn5"], count: 8 },
  { op: "connect", from: "i3", to: "bn3" },
  { op: "connect", from: "bn29", to: "tn29" },
]);

const sensorBoard = made(
  [
    { op: "add", kind: "pico", at: model.footprint("pico", "full", "c1", 0) },
    { op: "add", kind: "imu", at: model.footprint("imu", "full", "a30", 0) },
    { op: "connect", from: "g5", to: "b30" },
    { op: "connect", from: "i3", to: "b31" },
    { op: "connect", from: "a7", to: "c32" },
    { op: "connect", from: "a6", to: "c33" },
    { op: "connect", from: "j3", to: "bn3" },
    { op: "connect", from: "a3", to: "bn4" },
    { op: "add", kind: "nmos", at: ["g40", "g41", "g42"] },
    { op: "add", kind: "buzzer", at: ["tp41", "f41"] },
    { op: "connect", from: "j42", to: "bn42" },
    { op: "connect", from: "b20", to: "j40" },
    { op: "add", kind: "ldr", at: ["a45", "a49"], set: 0.5 },
    { op: "add", kind: "resistor", at: ["b49", "b53"], value: 10000 },
    { op: "connect", from: "c53", to: "bn53" },
    { op: "connect", from: "f5", to: "c45" },
    { op: "connect", from: "j7", to: "e49" },
    { op: "connect", from: "j1", to: "tp1" },
  ],
  "full",
);

const oddities = made([
  { op: "add", kind: "battery", at: ["tp1", "tn1"], value: 9 },
  { op: "add", kind: "resistor", at: ["a3", "c3"], value: 220 },
  { op: "add", kind: "led", at: ["a8", "a12"], colour: "blue" },
  { op: "add", kind: "switch", at: ["c15", "c16", "c17"], set: 1 },
  { op: "add", kind: "supply", at: ["bp2", "bn2"], value: 1 },
  { op: "add", kind: "pot", at: ["g20", "g21", "g22"], value: 10000, set: 0.5 },
  { op: "add", kind: "npn", at: ["h25", "h26", "h27"] },
  { op: "connect", from: "j25", to: "j26" },
  { op: "connect", from: "i26", to: "i27" },
  { op: "add", kind: "capacitor", at: ["a5", "a6"], value: 1e-7 },
  { op: "connect", from: "tp16", to: "a16" },
  { op: "connect", from: "a15", to: "b8" },
  { op: "connect", from: "a17", to: "b5" },
  { op: "connect", from: "b6", to: "tn6" },
  { op: "connect", from: "b12", to: "tn12" },
  { op: "connect", from: "f20", to: "bp20" },
  { op: "connect", from: "f22", to: "bn22" },
  { op: "connect", from: "f21", to: "b3" },
]);

const loose = made([
  { op: "add", kind: "resistor", at: ["a3", "a7"], value: 330 },
  { op: "add", kind: "led", at: ["b7", "b11"], colour: "red" },
  { op: "add", kind: "motor", at: ["j1", "j2"] },
  { op: "add", kind: "diode", at: ["g20", "g24"] },
]);

/** @type {{ id: string, circuit: any }[]} */
const named = [...starters.map((/** @type {any} */ one) => ({ id: one.id, circuit: one.circuit })), { id: "pico", circuit: picoBoard }, { id: "sensor", circuit: sensorBoard }, { id: "oddities", circuit: oddities }, { id: "loose", circuit: loose }];

/**
 * @param {any} circuit
 * @returns {Map<string, string>}
 */
function modelNets(circuit) {
  /** @type {Map<string, string>} */
  const parent = new Map();
  /** @param {string} a @returns {string} */
  const find = (a) => {
    let at = a;
    while (parent.has(at) && parent.get(at) !== at) at = /** @type {string} */ (parent.get(at));
    return at;
  };
  /** @param {string} a @param {string} b */
  const join = (a, b) => {
    parent.set(find(a), find(b));
  };
  for (const wire of circuit.wires) join(model.stripOf(wire.from), model.stripOf(wire.to));
  /** @type {Map<string, string>} */
  const out = new Map();
  for (const part of circuit.parts) {
    if (part.kind === "button") {
      join(model.stripOf(part.at[0]), model.stripOf(part.at[2]));
      join(model.stripOf(part.at[1]), model.stripOf(part.at[3]));
    }
  }
  for (const part of circuit.parts) model.catalogue[part.kind].legs.forEach((/** @type {string} */ leg, /** @type {number} */ index) => out.set(`${part.id}.${leg}`, find(model.stripOf(part.at[index]))));
  return out;
}

/**
 * @param {Spot} q
 * @param {Spot} a
 * @param {Spot} b
 * @returns {boolean}
 */
function onSegment(q, a, b) {
  if (a[0] === b[0]) return q[0] === a[0] && q[1] >= Math.min(a[1], b[1]) && q[1] <= Math.max(a[1], b[1]);
  return q[1] === a[1] && q[0] >= Math.min(a[0], b[0]) && q[0] <= Math.max(a[0], b[0]);
}

/**
 * @param {[Spot, Spot]} s
 * @param {[Spot, Spot]} t
 * @returns {boolean}
 */
function joined(s, t) {
  if (onSegment(s[0], t[0], t[1]) || onSegment(s[1], t[0], t[1]) || onSegment(t[0], s[0], s[1]) || onSegment(t[1], s[0], s[1])) return true;
  return false;
}

/**
 * @param {string} d
 * @returns {Spot[]}
 */
function pathPoints(d) {
  return d
    .split(/[ML]/)
    .filter((piece) => piece.trim() !== "")
    .map((piece) => /** @type {Spot} */ (piece.trim().split(" ").map(Number)));
}

/**
 * @param {string} id
 * @param {any} circuit
 * @param {any} [live]
 * @returns {any}
 */
function check(id, circuit, live) {
  const plan = schematic.planSchematic(circuit, live);
  const drawn = schematic.layoutSchematic(circuit, live);
  assert.deepEqual(drawn.nodes, plan.nodes, id);
  assert.ok(plan.width > 0 && plan.height > 0);

  assert.deepEqual(plan.symbols.map((/** @type {any} */ one) => one.id).sort(), circuit.parts.map((/** @type {any} */ part) => part.id).sort(), `${id}: every part once`);
  const groups = plan.nodes.filter((/** @type {Shape} */ node) => node.tag === "g" && node.attrs["data-id"] !== undefined).map((/** @type {Shape} */ node) => node.attrs["data-id"]);
  assert.deepEqual([...groups].sort(), circuit.parts.map((/** @type {any} */ part) => part.id).sort(), `${id}: every part drawn once`);
  assert.equal(new Set(plan.hits.map((/** @type {any} */ hit) => hit.id)).size, circuit.parts.length);

  const paths = plan.nodes.filter((/** @type {Shape} */ node) => node.tag === "path").map((/** @type {Shape} */ node) => pathPoints(String(node.attrs.d)));
  assert.deepEqual(paths, plan.wires.map((/** @type {any} */ wire) => wire.points), `${id}: the wires drawn are the wires planned`);

  /** @type {[Spot, Spot][]} */
  const segments = [];
  for (const points of paths) {
    for (let at = 1; at < points.length; at += 1) {
      const [a, b] = [points[at - 1], points[at]];
      assert.ok(a[0] === b[0] || a[1] === b[1], `${id}: wires run square`);
      assert.ok(a[0] !== b[0] || a[1] !== b[1]);
      segments.push([a, b]);
    }
  }

  /** @type {number[]} */
  const group = [];
  /** @param {number} a @returns {number} */
  const find = (a) => {
    let at = a;
    while (group[at] !== at) at = group[at];
    return at;
  };
  /** @param {number} a @param {number} b */
  const join = (a, b) => {
    group[find(a)] = find(b);
  };
  /** @type {{ name: string, spot: Spot }[]} */
  const pins = [];
  for (const one of plan.symbols) for (const [leg, spot] of Object.entries(one.pins)) pins.push({ name: `${one.id}.${leg}`, spot: /** @type {Spot} */ (spot) });
  for (let at = 0; at < segments.length + pins.length; at += 1) group[at] = at;
  for (let a = 0; a < segments.length; a += 1) for (let b = a + 1; b < segments.length; b += 1) if (joined(segments[a], segments[b])) join(a, b);
  for (let a = 0; a < pins.length; a += 1) {
    for (let b = 0; b < segments.length; b += 1) if (onSegment(pins[a].spot, segments[b][0], segments[b][1])) join(segments.length + a, b);
    for (let b = a + 1; b < pins.length; b += 1) if (pins[a].spot[0] === pins[b].spot[0] && pins[a].spot[1] === pins[b].spot[1]) join(segments.length + a, segments.length + b);
  }

  const nets = modelNets(circuit);
  /** @type {Map<string, number>} */
  const size = new Map();
  for (const net of nets.values()) size.set(net, (size.get(net) ?? 0) + 1);
  const shown = new Set(pins.map((pin) => pin.name));
  for (const [name, net] of nets) {
    if (shown.has(name)) continue;
    const others = [...nets].filter(([other, theirs]) => other !== name && theirs === net && shown.has(other));
    assert.equal(others.length, 0, `${id}: ${name} is joined to something but not drawn`);
  }
  for (let a = 0; a < pins.length; a += 1) {
    for (let b = a + 1; b < pins.length; b += 1) {
      const real = nets.get(pins[a].name) === nets.get(pins[b].name);
      const seen = find(segments.length + a) === find(segments.length + b);
      assert.equal(seen, real, `${id}: ${pins[a].name} and ${pins[b].name} are ${real ? "joined" : "apart"} on the board but ${seen ? "joined" : "apart"} in the diagram`);
    }
  }
  for (let b = 0; b < segments.length; b += 1) assert.ok(pins.some((_, a) => find(segments.length + a) === find(b)), `${id}: a wire goes nowhere`);

  const boxes = plan.symbols.map((/** @type {any} */ one) => ({ id: one.id, bounds: one.bounds, words: one.words, spots: Object.values(one.pins) }));
  /** @param {number[]} a @param {number[]} b @returns {boolean} */
  const overlap = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
  for (let a = 0; a < boxes.length; a += 1) {
    for (let b = a + 1; b < boxes.length; b += 1) {
      assert.ok(!overlap(boxes[a].bounds, boxes[b].bounds), `${id}: ${boxes[a].id} overlaps ${boxes[b].id}`);
      for (const words of boxes[a].words) assert.ok(!overlap(words, boxes[b].bounds), `${id}: the label of ${boxes[a].id} is on ${boxes[b].id}`);
      for (const words of boxes[b].words) assert.ok(!overlap(words, boxes[a].bounds), `${id}: the label of ${boxes[b].id} is on ${boxes[a].id}`);
      for (const mine of boxes[a].words) for (const theirs of boxes[b].words) assert.ok(!overlap(mine, theirs), `${id}: labels of ${boxes[a].id} and ${boxes[b].id} collide`);
    }
  }
  for (const [a, b] of segments) {
    const line = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
    for (const box of boxes) {
      const inner = [box.bounds[0] + 1, box.bounds[1] + 1, box.bounds[2] - 1, box.bounds[3] - 1];
      assert.ok(!(line[0] <= inner[2] && inner[0] <= line[2] && line[1] <= inner[3] && inner[1] <= line[3]), `${id}: a wire runs through ${box.id}`);
      for (const words of box.words) {
        const text = [words[0] + 2, words[1] + 4, words[2] - 2, words[3] - 4];
        assert.ok(!(line[0] <= text[2] && text[0] <= line[2] && line[1] <= text[3] && text[1] <= line[3]), `${id}: a wire runs through the label of ${box.id}`);
      }
    }
  }
  for (const one of plan.symbols) if (one.kind !== "pico") assert.equal(one.shorted, new Set(model.catalogue[one.kind].legs.map((/** @type {string} */ leg) => nets.get(`${one.id}.${leg}`))).size === 1 && model.catalogue[one.kind].legs.length > 1, `${id}: ${one.id} shorted mark`);

  assert.deepEqual(schematic.planSchematic(JSON.parse(JSON.stringify(circuit)), live), plan, `${id}: the same circuit draws the same`);
  return plan;
}

test("the starting circuits and the awkward ones draw electrically exact, with nothing overlapping", () => {
  assert.ok(named.length >= 10);
  for (const { id, circuit } of named) check(id, circuit);
});

test("the starting circuits get rails, the right labels and textbook columns", () => {
  /** @param {any} plan @returns {string[]} */
  const words = (plan) => {
    /** @type {string[]} */
    const out = [];
    /** @param {Shape} node */
    const walk = (node) => {
      if (node.text !== null) out.push(node.text);
      node.kids.forEach(walk);
    };
    plan.nodes.forEach(walk);
    return out;
  };
  const one = check("one-led", named[0].circuit);
  assert.deepEqual(words(one), ["9 V", "470 Ω", "LED1", "red"]);
  assert.ok(one.rails.plus >= 0 && one.rails.ground >= 0);
  /** @param {any} plan @param {string} id @returns {number[]} */
  const middle = (plan, id) => {
    const bounds = plan.symbols.find((/** @type {any} */ s) => s.id === id).bounds;
    return [(bounds[0] + bounds[2]) / 2, (bounds[1] + bounds[3]) / 2];
  };
  assert.ok(Math.abs(one.symbols.find((/** @type {any} */ s) => s.id === "r1").pins.a[0] - one.symbols.find((/** @type {any} */ s) => s.id === "led1").pins.a[0]) < 0.01);
  assert.ok(middle(one, "r1")[1] < middle(one, "led1")[1]);
  assert.ok(middle(one, "bat1")[0] < middle(one, "r1")[0]);
  const two = check("two-leds", named[1].circuit);
  assert.equal(two.symbols.find((/** @type {any} */ s) => s.id === "sw1").symbol, "spdt");
  assert.ok(middle(two, "led1")[0] < middle(two, "sw1")[0] && middle(two, "sw1")[0] < middle(two, "led2")[0]);
  const switched = check("transistor-switch", named[5].circuit);
  const q = switched.symbols.find((/** @type {any} */ s) => s.id === "q1");
  assert.ok(q.pins.c[1] < q.pins.e[1] && q.pins.b[0] < q.pins.c[0]);
  const d = switched.symbols.find((/** @type {any} */ s) => s.id === "d1");
  assert.ok(d.pins.k[1] < d.pins.a[1]);
  assert.ok(words(check("pico", picoBoard)).includes("GP15"));
  const pico = check("pico", picoBoard);
  assert.deepEqual(Object.keys(pico.symbols.find((/** @type {any} */ s) => s.kind === "pico").pins).sort(), ["p19", "p20", "p21", "p38", "p40"]);
  assert.ok(words(check("oddities", oddities)).includes("shorted"));
});

test("a held button is drawn closed and nothing else moves", () => {
  const circuit = named[2].circuit;
  const open = check("button", circuit);
  const held = check("button held", circuit, { pressed: ["btn1"] });
  assert.notDeepEqual(held.nodes, open.nodes);
  assert.deepEqual(held.wires, open.wires);
  assert.deepEqual(held.hits, open.hits);
});

test("a small edit keeps the rest where it was", () => {
  const before = check("before", named[0].circuit);
  const after = check("after", model.applyOps(named[0].circuit, [{ op: "set", id: "r1", value: 1000 }]).circuit);
  assert.deepEqual(after.wires, before.wires);
  assert.deepEqual(after.symbols.map((/** @type {any} */ s) => s.pins), before.symbols.map((/** @type {any} */ s) => s.pins));
});

test("nothing at all, and a circuit it cannot read, still give a picture", () => {
  const empty = schematic.layoutSchematic(model.emptyCircuit());
  assert.deepEqual(empty.nodes, []);
  assert.ok(empty.width > 0 && empty.height > 0);
  assert.doesNotThrow(() => schematic.layoutSchematic({ v: 1, board: "half", parts: [{ id: "r1", kind: "resistor", at: [] }, { id: "x1", kind: "nonsense", at: ["a1"] }], wires: [], code: "" }));
});

test("three hundred random circuits never throw and stay electrically exact", () => {
  let seed = 20261216;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  /** @param {number} n @returns {number} */
  const pick = (n) => Math.floor(random() * n);
  let parts = 0;
  let most = 0;
  for (let round = 0; round < 300; round += 1) {
    const board = round % 5 === 0 ? "full" : "half";
    const holes = model.holesOf(board);
    let circuit = model.emptyCircuit(board);
    const wanted = 1 + pick(round % 7 === 0 ? 26 : 12);
    for (let tries = 0; tries < wanted * 4 && circuit.parts.length < wanted; tries += 1) {
      const kind = model.kinds[pick(model.kinds.length)];
      const at = model.footprint(kind, board, holes[pick(holes.length)], pick(4));
      if (at === null) continue;
      if (model.catalogue[kind].footprint === "flex" && random() < 0.3) at[1] = holes[pick(holes.length)];
      const next = model.applyOps(circuit, [{ op: "add", kind, at }]);
      if (next.problem === undefined) circuit = next.circuit;
    }
    const links = pick(wanted * 2 + 2);
    for (let tries = 0; tries < links; tries += 1) {
      const legs = circuit.parts.flatMap((/** @type {any} */ part) => part.at);
      const near = () => {
        if (legs.length === 0 || random() < 0.25) return holes[pick(holes.length)];
        const strip = model.stripOf(legs[pick(legs.length)]);
        const same = holes.filter((/** @type {string} */ hole) => model.stripOf(hole) === strip);
        return same[pick(same.length)];
      };
      const next = model.applyOps(circuit, [{ op: "connect", from: near(), to: near() }]);
      if (next.problem === undefined) circuit = next.circuit;
    }
    assert.ok("circuit" in model.readCircuit(circuit));
    const pressed = circuit.parts.filter((/** @type {any} */ part) => part.kind === "button" && random() < 0.5).map((/** @type {any} */ part) => part.id);
    check(`random ${round}`, circuit, { pressed });
    parts += circuit.parts.length;
    most = Math.max(most, circuit.parts.length);
  }
  assert.ok(parts > 1200 && most >= 15, `${parts} parts, ${most} at most`);
});

test("a tap picks the nearest symbol within a thumb's reach, at any zoom", async () => {
  const view = await bundled("./src/circuits/ui/diagram-view.tsx");
  const plan = schematic.layoutSchematic(named[0].circuit);
  const lamp = plan.hits.find((/** @type {any} */ hit) => hit.id === "led1");
  for (const k of [0.3, 1, 2.5]) {
    const at = { k, x: 40, y: -10 };
    assert.equal(view.nearestHit(plan.hits, at, { x: lamp.x * k + 40, y: lamp.y * k - 10 }), "led1");
    assert.equal(view.nearestHit(plan.hits, at, { x: (lamp.x + lamp.r) * k + 40 + 21, y: lamp.y * k - 10 }), "led1");
    assert.equal(view.nearestHit(plan.hits, at, { x: 40 + plan.width * k + 200, y: 5000 }), null);
  }
  const zoomed = view.zoomedAbout({ k: 1, x: 0, y: 0 }, { x: 100, y: 50 }, 2, 0.2);
  assert.deepEqual(zoomed, { k: 2, x: -100, y: -50 });
  assert.equal(view.zoomedAbout({ k: 1, x: 0, y: 0 }, { x: 0, y: 0 }, 100, 0.2).k, 3);
  assert.equal(view.zoomedAbout({ k: 1, x: 0, y: 0 }, { x: 0, y: 0 }, 0.001, 0.2).k, 0.2);
});

/** @type {{ id: string, circuit: any }[]} */
const drawnInLessons = [...named.slice(0, starters.length), ...lessons.map((/** @type {any} */ lesson) => ({ id: `lesson ${lesson.id}`, circuit: lesson.start })), { id: "pico", circuit: picoBoard }, { id: "sensor", circuit: sensorBoard }];

test("labels sit on one side, the right unless a side wire leaves that way, and never collide", () => {
  for (const { id, circuit } of drawnInLessons) {
    const plan = check(id, circuit);
    for (const one of plan.symbols) {
      if (one.words.length === 0 || one.kind === "strip" || one.kind === "imu") continue;
      const right = one.words.every((/** @type {number[]} */ box) => box[0] >= one.bounds[2]);
      const left = one.words.every((/** @type {number[]} */ box) => box[2] <= one.bounds[0]);
      assert.ok(right !== left, `${id}: ${one.id} has its words on one side`);
      const outward = Object.values(one.pins).some((/** @type {any} */ spot) => spot[0] >= one.bounds[2] - 0.5 && spot[1] > one.bounds[1] + 0.5 && spot[1] < one.bounds[3] - 0.5);
      assert.equal(left, outward, `${id}: ${one.id} words go ${left ? "left" : "right"}`);
    }
  }
});

test("a starter fits a 412 px phone with every word at 11 px or more", () => {
  for (const { id, circuit } of named.slice(0, starters.length)) {
    const plan = schematic.layoutSchematic(circuit);
    const k = Math.min(1, (412 - 16) / plan.width, (700 - 16) / plan.height);
    /** @type {number[]} */
    const sizes = [];
    /** @param {Shape} node */
    const walk = (node) => {
      if (node.tag === "text" && !["B", "C", "E", "G", "D", "S", "M", "5 V"].includes(String(node.text))) sizes.push(Number(node.attrs["font-size"]));
      node.kids.forEach(walk);
    };
    plan.nodes.forEach(walk);
    assert.ok(Math.min(...sizes) * k >= 11, `${id}: ${plan.width} wide, smallest words ${(Math.min(...sizes) * k).toFixed(1)} px`);
  }
});

test("the Pico box lists its pins in pin order: power, then GPIO by number, then ground", () => {
  /** @param {string} name @returns {number} */
  const key = (name) => (name === "GND" ? 1000 : /^GP\d+/.test(name) ? Number(name.slice(2).split("/")[0]) : -1);
  let boxes = 0;
  for (const { id, circuit } of drawnInLessons) {
    const plan = check(id, circuit);
    const board = plan.nodes.find((/** @type {Shape} */ node) => node.attrs["data-part"] === "pico");
    if (board === undefined) continue;
    boxes += 1;
    const names = board.kids.filter((/** @type {Shape} */ kid) => kid.tag === "text" && kid.text !== "Pico").sort((/** @type {Shape} */ a, /** @type {Shape} */ b) => Number(a.attrs.y) - Number(b.attrs.y)).map((/** @type {Shape} */ kid) => String(kid.text));
    const keys = names.map(key);
    assert.deepEqual(keys, [...keys].sort((a, b) => a - b), `${id}: ${names.join(", ")}`);
    if (id === "pico") assert.deepEqual(names, ["VBUS", "GP14", "GP15", "GP16", "GND"]);
  }
  assert.ok(boxes >= 8);
});

test("a plain loop has no ground symbol; several returns or a Pico get one", () => {
  for (const id of ["one-led", "light-up-button", "dimmer"]) assert.equal(check(id, named.find((one) => one.id === id)?.circuit).grounds.length, 0, id);
  assert.equal(check("lesson loop", lessons[0].start).grounds.length, 0);
  assert.equal(check("two-leds", named[1].circuit).grounds.length, 1);
  assert.equal(check("pico", picoBoard).grounds.length, 1);
});

test("adding one part to a starter, a lesson or the Pico test boards moves at most that part's column", () => {
  let tried = 0;
  for (const { id, circuit } of [...named.filter((one) => one.id !== "oddities" && one.id !== "loose"), ...lessons.map((/** @type {any} */ lesson) => ({ id: lesson.id, circuit: lesson.start }))]) {
    const holes = model.holesOf(circuit.board);
    /** @param {string} hole @returns {boolean} */
    const taken = (hole) => circuit.parts.some((/** @type {any} */ part) => part.at.includes(hole)) || circuit.wires.some((/** @type {any} */ wire) => wire.from === hole || wire.to === hole);
    const used = new Set([...circuit.parts.flatMap((/** @type {any} */ part) => part.at), ...circuit.wires.flatMap((/** @type {any} */ wire) => [wire.from, wire.to])].map((/** @type {string} */ hole) => model.stripOf(hole)));
    const empty = holes.filter((/** @type {string} */ hole) => /^[a-j]/.test(hole) && !used.has(model.stripOf(hole)));
    const rail = holes.find((/** @type {string} */ hole) => hole.startsWith("tn") && !taken(hole));
    /** @type {{ kind: string, at: string[] }[]} */
    const adds = [{ kind: "resistor", at: [empty[0], empty.find((/** @type {string} */ hole) => model.stripOf(hole) !== model.stripOf(empty[0]))] }];
    for (const leg of circuit.parts.flatMap((/** @type {any} */ part) => part.at)) {
      const mate = holes.find((/** @type {string} */ hole) => model.stripOf(hole) === model.stripOf(leg) && !taken(hole));
      if (mate === undefined) continue;
      adds.push({ kind: "resistor", at: [mate, rail] }, { kind: "led", at: [mate, empty[0]] });
    }
    const before = schematic.planSchematic(circuit);
    for (const add of adds) {
      const next = model.applyOps(circuit, [{ op: "add", ...add }]);
      if (next.problem !== undefined) continue;
      tried += 1;
      const after = check(`${id} + ${add.kind}`, next.circuit);
      /** @param {any} plan @param {string} part @returns {number} */
      const column = (plan, part) => plan.symbols.find((/** @type {any} */ one) => one.id === part).column;
      const fresh = next.circuit.parts[next.circuit.parts.length - 1].id;
      const old = circuit.parts.map((/** @type {any} */ part) => part.id).filter((/** @type {string} */ part) => column(after, part) !== column(after, fresh));
      for (const a of old) for (const b of old) assert.equal(Math.sign(column(after, a) - column(after, b)), Math.sign(column(before, a) - column(before, b)), `${id} + ${add.kind} at ${add.at}: ${a} and ${b} swapped`);
    }
  }
  assert.ok(tried >= 60, `${tried} additions`);
});
