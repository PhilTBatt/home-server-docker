// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";

const here = new URL(".", import.meta.url).pathname;

/**
 * @param {string} entry
 * @returns {Promise<any>}
 */
async function bundled(entry) {
  const built = await build({ entryPoints: [new URL(entry, import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: here });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

const engine = await bundled("./src/circuits/pico-engine.ts");
const running = await bundled("./src/circuits/runner.ts");
const loop = await bundled("./src/circuits/run-loop.ts");
const { starters } = await bundled("./src/circuits/starters.ts");
const { readingsOf } = await bundled("../api/src/modules/gadgets/printed.ts");
const bootrom = readFileSync(new URL("./circuits/pico/bootrom-b1.bin", import.meta.url));
const firmware = readFileSync(new URL("./circuits/pico/micropython-rp2-pico-v1.29.0.bin", import.meta.url));

/** @typedef {{ pico: any, runner: any, go: (seconds: number) => void }} Run */
/** @type {Record<string, { reads: Record<string, string | null>, work?: (run: Run) => void }>} */
const wanted = {
  "button-and-led": { reads: {}, work: (run) => run.runner.press("btn1", true) },
  "tilt-sensor": { reads: { pitch: null, roll: null } },
  "night-light": { reads: { light: null } },
  "weather-sensor": { reads: { temp: "C", humidity: "%", pressure: "hPa" } },
  "light-meter": { reads: { light: "lux" } },
  "small-screen": { reads: { drew: null } },
  "dial-board": { reads: { "turned right to": null }, work: (run) => run.pico.moveDial({ id: "dial1", turn: 2 }) },
  joystick: { reads: { across: null, up: null } },
  keypad: { reads: { key: null }, work: (run) => run.runner.press("kp1.6", true) },
  "servo-sweep": { reads: { "horn at": null } },
  "distance-sensor": { reads: { distance: "cm" } },
};

const pico = engine.createPico({ bootrom, firmware, emit: (/** @type {any} */ event) => heard.push(event), reportEvery: 16 });
/** @type {any[]} */
const heard = [];
pico.boot();
while (pico.state() !== "ready") pico.advance(0.005);

/**
 * @param {any} circuit
 * @param {(run: Run) => void} work
 */
function printedBy(circuit, work) {
  heard.length = 0;
  const runner = running.createRunner(circuit);
  const wiring = loop.wiringOf(circuit);
  const cosim = loop.createCosim();
  /** @type {any[]} */
  const pins = Array.from({ length: 30 }, (_, gpio) => ({ gpio, mode: "in", pull: "none", level: 0, duty: 0, edges: 0, use: "none" }));
  const port = { pins: () => pins, setInput: pico.setInput, setAdc: pico.setAdc, setImu: pico.setImu, setStrips: pico.setStrips, setKit: pico.setKit, setSensors: pico.setSensors, setAir: pico.setAir, setGadgets: pico.setGadgets };
  let text = "";
  let ended = false;
  const go = (/** @type {number} */ seconds) => {
    for (let gone = 0; gone < seconds; gone += 0.05) {
      pico.advance(0.05);
      for (const event of heard.splice(0)) {
        if (event.type === "frame") {
          for (const pin of event.pins) pins[pin.gpio] = pin;
          text += event.text;
        } else if (event.type === "kit") runner.setKit(event.kit);
        else if (event.type === "ended") {
          ended = true;
          assert.equal(event.error, null, event.error?.message);
        }
      }
      cosim.before(runner, port);
      const frame = runner.tick(0.05);
      cosim.after(frame, port, wiring);
      cosim.wire(port, wiring, frame);
    }
  };
  cosim.wire(port, wiring, runner.tick(1 / 60));
  pico.run(circuit.code);
  go(1);
  work({ pico, runner, go });
  go(1.5);
  pico.stop();
  for (let turn = 0; turn < 400 && !ended; turn += 1) {
    pico.advance(0.005);
    ended = heard.some((event) => event.type === "ended");
  }
  return text.split(/\r?\n/).filter((line) => line.trim() !== "");
}

test("what every starter really prints on the simulated Pico is read as the readings it is, names, units and all, by the code that keeps them for Jarvis", () => {
  const printing = starters.filter((/** @type {any} */ one) => one.circuit.code.includes("print(") && !/\bsecrets\b|_link\b/.test(one.circuit.code));
  assert.deepEqual(printing.map((/** @type {any} */ one) => one.id).sort(), Object.keys(wanted).sort(), "a starter that prints has its line here");
  for (const one of printing) {
    const { reads, work } = wanted[one.id];
    const lines = printedBy(one.circuit, work ?? (() => undefined));
    assert.ok(lines.length > 0, `${one.id} printed`);
    const found = lines.flatMap((line) => readingsOf(line));
    assert.deepEqual(Object.fromEntries(found.map((reading) => [reading.name, reading.unit])), reads, `${one.id}: ${JSON.stringify(lines.slice(0, 4))}`);
    for (const reading of found) assert.ok(lines.some((line) => line.includes(String(reading.value)) || line.includes(reading.value.toFixed(1))), `${one.id}: ${reading.name} ${reading.value} is what it printed`);
  }
});
