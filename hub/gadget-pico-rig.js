// @ts-check
import { readFileSync } from "node:fs";
import { bundled } from "./forge-rig.js";

const engine = await bundled("./src/circuits/pico-engine.ts");
const running = await bundled("./src/circuits/runner.ts");
const loop = await bundled("./src/circuits/run-loop.ts");
const files = await bundled("./src/circuits/board-files.ts");
const devices = await bundled("./src/circuits/gadget-devices.ts");
const bootrom = readFileSync(new URL("./circuits/pico/bootrom-b1.bin", import.meta.url));
const firmware = readFileSync(new URL("./circuits/pico/micropython-rp2-pico-v1.29.0.bin", import.meta.url));
export const keyNames = ["1", "2", "3", "a", "4", "5", "6", "b", "7", "8", "9", "c", "star", "0", "hash", "d"];

/**
 * @param {any} circuit
 * @param {string} code
 * @param {Record<string, string>} [own]
 */
export function bench(circuit, code, own = {}) {
  /** @type {any[]} */
  const heard = [];
  const pico = engine.createPico({ bootrom, firmware, emit: (/** @type {any} */ event) => heard.push(event), reportEvery: 4 });
  pico.boot();
  while (pico.state() !== "ready") pico.advance(0.005);
  heard.length = 0;
  const runner = running.createRunner(circuit);
  const wiring = loop.wiringOf(circuit);
  const cosim = loop.createCosim();
  /** @type {any[]} */
  const pins = Array.from({ length: 30 }, (_, gpio) => ({ gpio, mode: "in", pull: "none", level: 0, duty: 0, edges: 0, use: "none" }));
  const port = {
    pins: () => pins,
    setInput: (/** @type {number} */ gpio, /** @type {0 | 1 | null} */ level) => pico.setInput(gpio, level),
    setAdc: (/** @type {number} */ channel, /** @type {number} */ volts) => pico.setAdc(channel, volts),
    setImu: (/** @type {any} */ imu) => pico.setImu(imu),
    setStrips: (/** @type {number[]} */ gpios) => pico.setStrips(gpios),
    setKit: (/** @type {any} */ next) => pico.setKit(next),
    setSensors: (/** @type {any[]} */ sensors) => pico.setSensors(sensors),
    setAir: (/** @type {any} */ air) => pico.setAir(air),
    setGadgets: (/** @type {any[]} */ list) => pico.setGadgets(list),
  };
  /** @type {Record<string, any>} */
  const screens = {};
  const state = { text: "", error: /** @type {string | null} */ (null), ended: false, kit: /** @type {any} */ (null) };
  let taken = 0;
  const drain = () => {
    for (; taken < heard.length; taken += 1) {
      const event = heard[taken];
      if (event.type === "frame") {
        for (const pin of event.pins) pins[pin.gpio] = pin;
        state.text += event.text;
        for (const screen of event.screens ?? []) screens[screen.id] = screen;
      } else if (event.type === "kit") {
        state.kit = event.kit;
        runner.setKit(event.kit);
      }
      else if (event.type === "ended") {
        state.ended = true;
        if (event.error !== null) state.error = event.error.message;
      }
    }
  };
  runner.tick(1 / 60);
  cosim.wire(port, wiring, runner.frame());
  pico.setFiles({ ...files.boardFilesFor(code), ...own });
  pico.run(code);
  const api = {
    state,
    pico,
    /** @param {number} seconds */
    go(seconds) {
      const step = 1 / 100;
      for (let gone = 0; gone < seconds - 1e-9; gone += step) {
        pico.advance(step);
        drain();
        cosim.before(runner, port);
        const frame = runner.tick(step);
        cosim.after(frame, port, wiring);
        cosim.wire(port, wiring, frame);
      }
    },
    /** @param {() => boolean} done @param {number} most */
    until(done, most) {
      for (let gone = 0; gone < most && !done(); gone += 0.05) api.go(0.05);
      return done();
    },
    /** @param {number} key @param {boolean} down */
    key(key, down) {
      runner.press(`kp1.${key}`, down);
      api.go(0.02);
    },
    /** @param {any} move */
    dial: (move) => pico.moveDial(move),
    lines: () => state.text.split(/\r?\n/).map((line) => line.trim()).filter((line) => line !== ""),
    presses: () => files.hubPosts(state.text.replace(/\r/g, "")).map((/** @type {any} */ post) => ({ ...post.body, status: post.status })),
    /** @param {string} id */
    picture: (id) => (screens[id]?.lit ? devices.screenRows(screens[id].bits).join("\n") : ""),
  };
  return api;
}
