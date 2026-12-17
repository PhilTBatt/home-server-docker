// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { build } from "esbuild";

/**
 * @param {string} file
 * @returns {Promise<any>}
 */
async function bundled(file) {
  const built = await build({ entryPoints: [new URL(file, import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: new URL(".", import.meta.url).pathname });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

/**
 * @param {unknown} value
 * @returns {unknown}
 */
function plain(value) {
  return JSON.parse(JSON.stringify(value));
}

const kitText = readFileSync(new URL("../.claude/skills/wall/examples/circuit-kit.js", import.meta.url), "utf8");
const kit = vm.runInNewContext(`${kitText}\ncircuit;`);
const symbols = await bundled("./src/circuits/symbols.ts");
const model = await bundled("./src/circuits/model.ts");

const spots = [[0, 0], [120, 80], [-37.5, 412.25], [1000.333, 3.777]];
const turns = [undefined, 0, 90, 180, 270, 45];

test("the kit's parts come out identical for the same options", () => {
  let compared = 0;
  for (const name of ["resistor", "led", "battery", "switch", "capacitor", "transistor", "ground"]) {
    for (const at of spots) {
      for (const turn of turns) {
        for (const extra of [{}, { label: "330 Ω" }, { label: 7, color: "#ff5a52" }, { closed: true, polar: true, label: "x" }, { color: "#3ddc84", polar: false, closed: false }]) {
          const options = { at, ...(turn === undefined ? {} : { turn }), ...extra };
          assert.deepEqual(plain(symbols.circuit[name](options)), plain(kit[name](options)), `${name} ${JSON.stringify(options)}`);
          compared += 1;
        }
      }
    }
  }
  assert.equal(compared, 7 * 4 * 6 * 5);
});

test("wires, dots, junctions and labels match the kit", () => {
  const paths = [
    [[0, 0], [80, 0]],
    [[0, 0], [80, 60]],
    [[0, 0], [80, 60], [80, 120], [10, 120.004]],
    [[5, 5], [5, 5], [5, 90], [5, 140], [60, 140]],
    [[40, 0], [40, 60]],
    [[0, 60], [80, 60]],
    [[40, 60], [40, 120]],
  ];
  for (const points of paths) {
    for (const options of [undefined, {}, { first: "v" }, { color: "#ffb454" }, { first: "h", color: "#fff" }]) {
      const [ours, theirs] = options === undefined ? [symbols.circuit.wire(points), kit.wire(points)] : [symbols.circuit.wire(points, options), kit.wire(points, options)];
      assert.deepEqual(plain(ours), plain(theirs));
    }
  }
  const ours = paths.map((points) => symbols.circuit.wire(points));
  const theirs = paths.map((points) => kit.wire(points));
  assert.deepEqual(plain(symbols.circuit.junctions(ours)), plain(kit.junctions(theirs)));
  assert.ok(symbols.circuit.junctions(ours).length > 0);
  assert.deepEqual(plain(symbols.circuit.junctions(ours, { color: "#123456" })), plain(kit.junctions(theirs, { color: "#123456" })));
  assert.deepEqual(plain(symbols.circuit.dot([3, 4])), plain(kit.dot([3, 4])));
  assert.deepEqual(plain(symbols.circuit.dot([3, 4], { color: "#abc" })), plain(kit.dot([3, 4], { color: "#abc" })));
  assert.deepEqual(plain(symbols.circuit.label([10, 20], "9 V")), plain(kit.label([10, 20], "9 V")));
  assert.deepEqual(plain(symbols.circuit.label([10, 20], 12, { size: 30, color: "#fff", anchor: "start" })), plain(kit.label([10, 20], 12, { size: 30, color: "#fff", anchor: "start" })));
});

/**
 * @param {any} node
 * @param {(node: any) => void} visit
 */
function walk(node, visit) {
  visit(node);
  for (const kid of node.kids) walk(kid, visit);
}

test("every kind in the catalogue has a symbol in the kit's style with a pin for every leg", () => {
  for (const kind of model.kinds) {
    for (const turn of [0, 90, 270]) {
      const made = symbols.symbolFor(kind, { at: [200, 300], turn, label: "Example", value: 1e-5, colour: "red", set: 0, count: 8 });
      assert.equal(typeof symbols.symbolNames[kind], "string", kind);
      assert.equal(made.drawn.node.tag, "g");
      assert.equal(made.drawn.node.attrs["stroke-width"], 4);
      assert.equal(made.drawn.node.attrs.stroke, "#e4ecf5");
      assert.equal(made.drawn.node.attrs.fill, "none");
      for (const leg of model.catalogue[kind].legs) {
        const spot = made.pins[leg];
        assert.ok(Array.isArray(spot) && spot.length === 2 && spot.every((n) => Number.isFinite(n)), `${kind} ${leg}`);
      }
      const [x0, y0, x1, y1] = made.bounds;
      assert.ok(x1 > x0 && y1 > y0, kind);
      walk(made.drawn.node, (node) => {
        assert.deepEqual(Object.keys(node).sort(), ["attrs", "kids", "tag", "text"]);
        for (const value of Object.values(node.attrs)) assert.ok(typeof value === "string" || Number.isFinite(value), `${kind} ${node.tag}`);
      });
    }
  }
});

test("the boxed parts only show what they are told to", () => {
  const some = symbols.symbolFor("pico", { at: [0, 0], shown: ["p20", "p36", "p38", "p40"] });
  assert.deepEqual(Object.keys(some.pins).sort(), ["p20", "p36", "p38", "p40"]);
  const words = [];
  walk(some.drawn.node, (node) => node.text !== null && words.push(node.text));
  assert.deepEqual(words, ["Pico", "GP15", "3V3", "GND", "VBUS"]);
  const sensor = symbols.imu({ at: [0, 0] });
  assert.deepEqual(Object.keys(sensor.pins).sort(), ["gnd", "scl", "sda", "vcc"]);
  const lights = [];
  walk(symbols.strip({ at: [0, 0], count: 12 }).node, (node) => node.text !== null && lights.push(node.text));
  assert.deepEqual(lights, ["5V", "LED strip ×12", "GND", "DIN"]);
});

test("an LED keeps a hidden light to glow, a pressed button closes, a slide switch shows its side", () => {
  const lamp = symbols.symbolFor("led", { at: [0, 0], colour: "green" });
  const light = lamp.drawn.node.kids.find((kid) => kid.attrs["data-role"] === "light");
  assert.equal(light.attrs.opacity, 0);
  assert.equal(light.attrs.fill, symbols.lights.green);
  assert.notDeepEqual(plain(symbols.button({ at: [0, 0] })), plain(symbols.button({ at: [0, 0], pressed: true })));
  assert.notDeepEqual(plain(symbols.spdt({ at: [0, 0], set: 0 })), plain(symbols.spdt({ at: [0, 0], set: 1 })));
  const shut = symbols.symbolFor("switch", { at: [0, 0], set: 1, simple: "b" });
  assert.deepEqual(plain(shut.drawn), plain(kit.switch({ at: [0, 0], closed: true })));
  assert.deepEqual(Object.keys(shut.pins).sort(), ["b", "c"]);
});
