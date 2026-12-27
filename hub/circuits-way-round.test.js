// @ts-check
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { build } from "esbuild";

/**
 * @param {string} contents
 * @returns {Promise<any>}
 */
async function together(contents) {
  const built = await build({ stdin: { contents, resolveDir: new URL(".", import.meta.url).pathname, loader: "ts" }, bundle: true, format: "esm", write: false, logLevel: "silent", jsx: "automatic", jsxImportSource: "preact" });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

const lib = await together(`
export { bodyOf, coveredHoles, holePoint, underPico, liesBelow, nearestHole, offBoardSpots, pinsOnTop, rowNames, stripName, stripPath } from "./src/circuits/geometry.js";
export { catalogue, footprint, holeAt, holesOf, picoPins, stripOf } from "./src/circuits/model.js";
export { boundsOf, holeSpot, sceneOf } from "./src/circuits/board3d.js";
export { GadgetShape } from "./src/circuits/ui/gadget-shapes.js";
export { rowWords } from "./src/circuits/photo-check.js";
export { plainStrip } from "./src/circuits/runner.js";
export { PartShape } from "./src/circuits/ui/part-shapes.js";
export { starters } from "./src/circuits/starters.js";
export { kitChecks } from "./src/circuits/kit-checks.js";
export { lessons } from "./src/circuits/lessons.js";
`);

/**
 * @param {any} made
 * @returns {string}
 */
function drawing(made) {
  if (Array.isArray(made)) return made.map(drawing).join("");
  if (made === null || made === undefined || typeof made !== "object") return typeof made === "string" ? JSON.stringify(made) : "";
  if (typeof made.type === "function") return drawing(made.type(made.props));
  const { children, ...rest } = made.props ?? {};
  return `${JSON.stringify(rest)}${drawing(children)}`;
}

/**
 * @param {any} circuit
 * @returns {string[]}
 */
function joinsOf(circuit) {
  /** @type {Map<string, string>} */
  const up = new Map();
  const root = (/** @type {string} */ strip) => {
    let at = strip;
    while (up.has(at)) at = /** @type {string} */ (up.get(at));
    return at;
  };
  const join = (/** @type {string} */ one, /** @type {string} */ other) => {
    if (root(one) !== root(other)) up.set(root(one), root(other));
  };
  for (const wire of circuit.wires) join(lib.stripOf(wire.from), lib.stripOf(wire.to));
  for (const part of circuit.parts) {
    if (part.kind === "button") for (const [one, other] of [[0, 2], [1, 3]]) join(lib.stripOf(part.at[one]), lib.stripOf(part.at[other]));
    if (part.kind === "pico") part.at.forEach((/** @type {string} */ hole, /** @type {number} */ index) => lib.picoPins[index].role === "gnd" && join(lib.stripOf(hole), "ground"));
  }
  /** @type {Map<string, string[]>} */
  const nets = new Map();
  for (const part of circuit.parts) {
    part.at.forEach((/** @type {string} */ hole, /** @type {number} */ index) => {
      const net = root(lib.stripOf(hole));
      nets.set(net, [...(nets.get(net) ?? []), `${part.id}.${lib.catalogue[part.kind].legs[index]}`]);
    });
  }
  return [...nets.values()].map((legs) => legs.sort().join(" ")).sort();
}

/** @type {Record<"starters" | "lessons" | "kitChecks", Record<string, string>>} */
const joinedBefore = {
  starters: { "one-led": "341c34e893", "two-leds": "1c990d4c67", "light-up-button": "80ff9ddc6d", "dimmer": "92f5ece11a", "charge-a-capacitor": "28f1d75cc7", "transistor-switch": "479a0117c9", "pico-blink": "5a5a4282c2", "button-and-led": "dac87563e3", "fading-led": "5a5a4282c2", "rainbow-strip": "7bfd8f05e6", "tilt-sensor": "7711bd81cd", "night-light": "76a88db59e", "weather-sensor": "1f59a65379", "light-meter": "37448c3843", "small-screen": "7659cb876c", "dial-board": "b0d2e4884e", "joystick": "b1e2da6824", "keypad": "0a5e2460b0", "lcd-screen": "a91c38c39b", "servo-sweep": "4df7fee69e", "distance-sensor": "e5feb5b0ff", "room-board": "771680f2ec", "filament-box-board": "fc2678fe13", "door-board": "cdca225790", "window-board": "cdca225790", "doorway-board": "cdb850b7b6", "room-box-board": "7e2aa6f7a2" },
  lessons: { "loop": "c9a284b10c", "ohm": "341c34e893", "breadboard": "e71ac3efa3", "pull-up": "a9d35739ba", "capacitor": "03d2969165", "transistor": "1a67386872", "pico": "3008eb0546", "no-blocking": "a579e8220a", "strip": "afe6ac616f", "power": "5cae1ca47b", "pad": "1be3420592", "lights": "e5b330a776", "glove": "6c21877be7", "room-sensors": "ec4e3ec648", "filament-sensor": "7592970714", "door-sensor": "bd8c8029ca", "window-sensor": "6c780c70af", "doorway-sensor": "5fbf9fe2de", "shortcut-pad": "977239f831", "controller": "bc4ff47250", "room-box": "9ead280529" },
  kitChecks: { "kit-pico": "94a4b6d1c7", "kit-breadboard": "f1af5b8d51", "kit-led": "5a5a4282c2", "kit-resistors": "3977c4e3ff", "kit-buttons": "53b9df9469", "kit-switches": "7093f1a80a", "kit-pots": "8ebf237204", "kit-light": "78cb6ba6ab", "kit-temperature": "9b20af3616", "kit-capacitors": "fc659d0ed8", "kit-diodes": "d3c1c1b376", "kit-transistors": "201019b34d", "kit-buzzers": "18fe6dc109", "kit-relay": "94a4b6d1c7", "kit-motor": "dfb95a7e30", "kit-servo": "4df7fee69e", "kit-stepper": "94a4b6d1c7", "kit-distance": "e5feb5b0ff", "kit-motion": "94a4b6d1c7", "kit-tilt": "252e3c9316", "kit-damp": "94a4b6d1c7", "kit-joystick": "b1e2da6824", "kit-keypad": "0a5e2460b0", "kit-tags": "94a4b6d1c7", "kit-lcd": "a91c38c39b", "kit-matrix": "94a4b6d1c7", "kit-one-digit": "94a4b6d1c7", "kit-four-digits": "94a4b6d1c7", "kit-bars": "94a4b6d1c7", "kit-shift": "94a4b6d1c7", "kit-power-board": "4e362efa24", "kit-battery-clip": "94a4b6d1c7", "kit-pi-breakout": "94a4b6d1c7", "kit-bme280": "1f59a65379", "kit-veml7700": "37448c3843", "kit-oled": "7659cb876c", "kit-dials": "b0d2e4884e", "kit-small-motion": "c79f196a52", "kit-switch-board": "94a4b6d1c7", "kit-buzz-disc": "94a4b6d1c7", "kit-pocket-screen": "94a4b6d1c7" },
};

const photographed = "a real breadboard with column 1 on the left: a minus rail, a plus rail, j down to e's gap, e down to a, a minus rail, a plus rail";

test("the board is drawn the way round a real one is: with column 1 on the left, row j is at the top and row a at the bottom", () => {
  const down = ["bn", "bp", "j", "i", "h", "g", "f", "e", "d", "c", "b", "a", "tn", "tp"];
  assert.deepEqual(lib.rowNames, down, photographed);
  const at = (/** @type {(hole: string) => number} */ of) => down.map((row) => of(`${row}5`));
  for (const heights of [at((hole) => lib.holePoint(hole).y), at((hole) => lib.holeAt(hole).y), at((hole) => lib.holeSpot("half", hole)[2])]) {
    assert.deepEqual([...heights].sort((one, other) => one - other), heights);
  }
  assert.ok(lib.holePoint("a1").x < lib.holePoint("a30").x && lib.holeSpot("half", "a1")[0] < lib.holeSpot("half", "a30")[0]);
  for (const hole of lib.holesOf("full")) assert.equal(lib.nearestHole(lib.holePoint(hole), "full", 1), hole, "a tap on a hole names that hole");
  assert.deepEqual(["tp3", "tn3", "bp3", "bn3"].map(lib.stripName), ["the bottom + rail", "the bottom \u2212 rail", "the top + rail", "the top \u2212 rail"]);
});

test("the light under a joined column runs along the half of it that's joined, and along the whole of a rail", () => {
  assert.equal(lib.stripPath("12t", "half"), `M240 ${lib.holePoint("e12").y}V${lib.holePoint("a12").y}`);
  assert.equal(lib.stripPath("12b", "half"), `M240 ${lib.holePoint("j12").y}V${lib.holePoint("f12").y}`);
  assert.equal(lib.stripPath("tp", "half"), `M20 ${lib.holePoint("tp1").y}H600`);
});

test("the board's reader, the numbers' card and the photo check call each rail by the same side", () => {
  for (const [rail, side] of [["tp", "bottom"], ["tn", "bottom"], ["bp", "top"], ["bn", "top"]]) {
    for (const words of [lib.stripName(`${rail}1`), lib.plainStrip({ solved: true, strips: {} }, rail), lib.rowWords(rail)]) assert.match(words, new RegExp(`the ${side} `), `${rail}: ${words}`);
  }
});

test("a Pico with its USB end on the left has pin 1 at the bottom left and pin 40 at the top left, as the real one has", () => {
  const pico = lib.footprint("pico", "half", "c1", 0).map(lib.holePoint);
  const [first, twentieth, twentyFirst, last] = [pico[0], pico[19], pico[20], pico[39]];
  assert.ok(first.x === last.x && first.y > last.y && twentieth.x === twentyFirst.x && twentieth.y > twentyFirst.y && first.x < twentieth.x);
});

test("the Pico's own light, its BOOTSEL button, its memory and its crystal are on pin 1's side of the board, on the drawing and in 3D, whichever way the USB points", () => {
  for (const [anchor, turn] of /** @type {const} */ ([["c1", 0], ["h20", 2]])) {
    const part = { id: "pico1", kind: "pico", at: lib.footprint("pico", "half", anchor, turn) };
    const body = lib.bodyOf(part);
    const middle = body.y + body.height / 2;
    const low = lib.holePoint(part.at[0]).y > middle;
    const said = drawing(lib.PartShape({ part, spot: undefined }));
    const button = /"cy":([\d.]+),"r":"3\.2"/.exec(said);
    const light = /"y":([\d.]+),"width":"6","height":"4"/.exec(said);
    assert.equal(Number(button?.[1]) > middle, low, `BOOTSEL, ${anchor}`);
    assert.equal(Number(light?.[1]) + 2 > middle, low, `the light, ${anchor}`);
    const solids = lib.sceneOf({ v: 1, board: "half", parts: [part], wires: [], code: "" });
    const near = lib.holeSpot("half", part.at[0])[2] > 0;
    for (const role of ["key", "lamp", "flash", "crystal"]) {
      const solid = solids.find((/** @type {any} */ one) => one.role === role);
      assert.equal(solid.at[2] > 0, near, `${role}, ${anchor}`);
    }
  }
});

test("a sensor's board lies away from you when its first pin is on the left, and towards you when it's turned round, on the drawing and in 3D", () => {
  for (const [kind, pins] of /** @type {const} */ ([["imu", 8], ["sht", 5], ["lux", 6], ["pir", 3], ["veml", 5]])) {
    for (const turned of [false, true]) {
      const columns = Array.from({ length: pins }, (_, index) => 10 + (turned ? pins - 1 - index : index));
      const part = { id: `${kind}1`, kind, at: columns.map((column) => `e${column}`), value: 21, set: 0.4 };
      const box = lib.bodyOf(part);
      const row = lib.holePoint("e10").y;
      assert.ok(turned ? box.y + box.height - row > row - box.y : row - box.y > box.y + box.height - row, `${kind} ${turned}`);
      const body = lib.sceneOf({ v: 1, board: "half", parts: [part], wires: [], code: "" }).find((/** @type {any} */ solid) => solid.part === part.id && solid.role === "body");
      const middle = (lib.boundsOf(body).min[2] + lib.boundsOf(body).max[2]) / 2;
      assert.equal(middle > lib.holeSpot("half", "e10")[2], turned, `${kind} ${turned} in 3D`);
    }
  }
});

test("the OLED's pins run along the top of its screen, so with its first pin on the left the screen hangs towards you, and its picture is upside down only when it's fitted the other way", () => {
  assert.deepEqual(lib.pinsOnTop, ["bme", "oled", "dial"]);
  for (const kind of lib.pinsOnTop) {
    const legs = lib.catalogue[kind].legs.length;
    for (const turned of [false, true]) {
      const part = { id: `${kind}1`, kind, at: Array.from({ length: legs }, (_, index) => `e${10 + (turned ? legs - 1 - index : index)}`), value: 48, set: 0, count: 43 };
      assert.equal(lib.liesBelow(part), !turned, kind);
      const box = lib.bodyOf(part);
      const row = lib.holePoint("e10").y;
      assert.equal(box.y + box.height - row > row - box.y, !turned, `${kind} ${turned}`);
      const body = lib.sceneOf({ v: 1, board: "half", parts: [part], wires: [], code: "" }).find((/** @type {any} */ solid) => solid.part === part.id && solid.role === "body");
      assert.equal((lib.boundsOf(body).min[2] + lib.boundsOf(body).max[2]) / 2 > lib.holeSpot("half", "e10")[2], !turned, `${kind} ${turned} in 3D`);
      if (kind === "oled") assert.equal(drawing(lib.GadgetShape({ part, screen: "M0 0h1v1h-1z" })).includes("rotate(180)"), turned);
    }
  }
});

test("a sensor's words are never drawn upside down or back to front: its board is drawn on the other side, its names still read up the page", () => {
  for (const kind of ["imu", "sht", "lux", "pir", "bme", "veml", "oled", "dial"]) {
    const legs = lib.catalogue[kind].legs.length;
    for (const turned of [false, true]) {
      const at = Array.from({ length: legs }, (_, index) => `e${10 + (turned ? legs - 1 - index : index)}`);
      const said = drawing(lib.PartShape({ part: { id: `${kind}1`, kind, at, value: 21, set: 0, count: 43 }, spot: undefined }));
      assert.ok(said.includes("rotate(-90)") && !said.includes("rotate(180)") && !/scale\(-/.test(said), `${kind} ${turned}`);
      for (const leg of lib.catalogue[kind].legs) assert.ok(said.includes(`"${leg.toUpperCase()}"`), `${kind} ${leg}`);
    }
  }
});

test("no starter, lesson or kit check puts a sensor's board, or the Pico, on top of a hole something else goes in", () => {
  for (const circuit of [...lib.starters.map((/** @type {any} */ one) => one.circuit), ...lib.lessons.map((/** @type {any} */ one) => one.start), ...lib.kitChecks.map((/** @type {any} */ one) => one.circuit)]) {
    const covered = new Set([...lib.coveredHoles(circuit), ...lib.underPico(circuit)]);
    const used = [...circuit.parts.flatMap((/** @type {any} */ part) => part.at), ...circuit.wires.flatMap((/** @type {any} */ wire) => [wire.from, wire.to])];
    assert.deepEqual(used.filter((hole) => covered.has(hole)), []);
  }
});

test("a loose part whose pins run along its bottom edge is wired from above the board, and the screen's, along its top edge, from below, so its pins read left to right as they do in the hand", () => {
  let seen = 0;
  for (const circuit of [...lib.starters.map((/** @type {any} */ one) => one.circuit), ...lib.lessons.map((/** @type {any} */ one) => one.start), ...lib.kitChecks.map((/** @type {any} */ one) => one.circuit)]) {
    for (const part of circuit.parts) {
      const rows = { keypad: /^[f-j]/, sonar: /^[f-j]/, joystick: /^[f-j]/, lcd: /^[a-e]/ }[/** @type {"keypad"} */ (part.kind)];
      if (rows === undefined) continue;
      seen += 1;
      assert.ok(part.at.every((/** @type {string} */ hole, /** @type {number} */ index) => rows.test(hole) && (index === 0 || Number(hole.slice(1)) === Number(part.at[index - 1].slice(1)) + 1)), `${part.kind} in ${part.at[0]}`);
      const spot = lib.offBoardSpots(circuit).get(part.id);
      assert.equal(spot.y < lib.holePoint(part.at[0]).y, part.kind !== "lcd", part.kind);
    }
  }
  assert.ok(seen >= 9, `${seen}`);
});

test("turning the board round changed no circuit: every starter, lesson and kit check joins the same legs as it did when it was drawn as a mirror image", () => {
  const now = { starters: lib.starters.map((/** @type {any} */ one) => [one.id, one.circuit]), lessons: lib.lessons.map((/** @type {any} */ one) => [one.id, one.start]), kitChecks: lib.kitChecks.map((/** @type {any} */ one) => [one.id, one.circuit]) };
  for (const kind of /** @type {("starters" | "lessons" | "kitChecks")[]} */ (Object.keys(now))) {
    const circuits = new Map(now[kind]);
    for (const [id, was] of Object.entries(joinedBefore[kind])) {
      const joined = joinsOf(circuits.get(id));
      assert.equal(createHash("sha256").update(joined.join("\n")).digest("hex").slice(0, 10), was, `${kind} ${id} joins something else now: ${joined.join(" | ")}. If that's meant, put the new sum here`);
    }
  }
});
