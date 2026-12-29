// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { build } from "esbuild";
import { readyPico } from "./circuits-kept-pico.js";
import { ramDisk } from "./circuits-pico-bench.js";

/**
 * @typedef {import("./src/circuits/model.js").Circuit} Circuit
 * @typedef {import("./src/circuits/pico-protocol.js").PicoEvent} PicoEvent
 * @typedef {import("./src/circuits/pico-protocol.js").PinReport} PinReport
 */

const here = new URL(".", import.meta.url).pathname;
const folder = new URL("./circuits/boards/", import.meta.url);

/**
 * @param {string} entry
 * @returns {Promise<any>}
 */
async function bundled(entry) {
  const built = await build({ entryPoints: [new URL(entry, import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: here });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

export const engine = await bundled("./src/circuits/pico-engine.ts");
export const model = await bundled("./src/circuits/model.ts");
const running = await bundled("./src/circuits/runner.ts");
export const loop = await bundled("./src/circuits/run-loop.ts");
export const files = await bundled("./src/circuits/board-files.ts");
const { starters } = await bundled("./src/circuits/starters.ts");
export const course = await bundled("./src/circuits/lessons.ts");
export const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
const bootrom = readFileSync(new URL("./circuits/pico/bootrom-b1.bin", import.meta.url));
const firmware = readFileSync(new URL("./circuits/pico/micropython-rp2-pico-v1.29.0.bin", import.meta.url));
export const notes = readFileSync(new URL("../docs/circuits.md", import.meta.url), "utf8");

/** @param {string} name */
export const onDisk = (name) => readFileSync(new URL(name, folder), "utf8");

/**
 * @param {string} id
 * @returns {Circuit}
 */
export function starter(id) {
  const found = starters.find((/** @type {any} */ one) => one.id === id);
  assert.ok(found, `there is a ${id} starter`);
  return found.circuit;
}

/**
 * @param {Circuit} start
 * @param {{ code?: string, files?: Record<string, string> | null }} [extra]
 */
export function bench(start, extra = {}) {
  let circuit = extra.code === undefined ? start : { ...start, code: extra.code };
  /** @type {PicoEvent[]} */
  const heard = [];
  const pico = readyPico(engine, { bootrom, firmware, emit: (/** @type {PicoEvent} */ event) => heard.push(event), reportEvery: 16 });
  heard.length = 0;
  const runner = running.createRunner(circuit);
  let wiring = loop.wiringOf(circuit);
  const cosim = loop.createCosim();
  /** @type {PinReport[]} */
  const pins = Array.from({ length: 30 }, (_, gpio) => ({ gpio, mode: "in", pull: "none", level: 0, duty: 0, edges: 0, use: "none" }));
  const port = {
    pins: () => pins,
    setInput: (/** @type {number} */ gpio, /** @type {0 | 1 | null} */ level) => pico.setInput(gpio, level),
    setAdc: (/** @type {number} */ channel, /** @type {number} */ volts) => pico.setAdc(channel, volts),
    setImu: (/** @type {any} */ imu) => pico.setImu(imu),
    setStrips: (/** @type {number[]} */ gpios) => pico.setStrips(gpios),
    setSensors: (/** @type {any[]} */ sensors) => pico.setSensors(sensors),
    setAir: (/** @type {any} */ air) => pico.setAir(air),
    setGadgets: (/** @type {any[]} */ list) => pico.setGadgets(list),
  };
  const state = { text: "", error: /** @type {string | null} */ (null), running: false, ended: false, times: /** @type {number[]} */ ([]), frame: runner.frame() };
  let taken = 0;
  let counted = 0;
  const drain = () => {
    for (; taken < heard.length; taken += 1) {
      const event = heard[taken];
      if (event.type === "frame") {
        for (const pin of event.pins) pins[pin.gpio] = pin;
        state.text += event.text;
        const now = state.text.split("would post: ").length - 1;
        for (; counted < now; counted += 1) state.times.push(event.time);
      } else if (event.type === "ended") {
        state.running = false;
        state.ended = true;
        if (event.error !== null) state.error = event.error.message;
      } else if (event.type === "state" && event.state === "running") {
        state.running = true;
      }
    }
  };
  pico.setGadgets([]);
  cosim.wire(port, wiring, runner.tick(1 / 60));
  pico.setFiles(extra.files === undefined ? files.boardFilesFor(circuit.code) : extra.files);
  pico.setHubReply(0);
  pico.run(circuit.code);
  const api = {
    state,
    pico,
    pins,
    /** @param {number} seconds */
    go(seconds) {
      const step = 1 / 20;
      for (let gone = 0; gone < seconds - 1e-9; gone += step) {
        pico.advance(step);
        drain();
        cosim.before(runner, port);
        const frame = runner.tick(step);
        cosim.after(frame, port, wiring);
        cosim.wire(port, wiring, frame);
        state.frame = frame;
      }
    },
    /** @param {() => boolean} done @param {number} most */
    until(done, most) {
      for (let gone = 0; gone < most && !done(); gone += 0.05) api.go(0.05);
      return done();
    },
    /** @param {string} id @param {Record<string, number>} fields */
    set(id, fields) {
      const made = model.applyOps(circuit, [{ op: "set", id, ...fields }]);
      assert.ok("circuit" in made, made.problem);
      circuit = made.circuit;
      runner.setCircuit(circuit);
      wiring = loop.wiringOf(circuit);
      cosim.wire(port, wiring, state.frame);
    },
    /** @param {(circuit: Circuit) => Circuit} change */
    swap(change) {
      circuit = change(circuit);
      runner.setCircuit(circuit);
      wiring = loop.wiringOf(circuit);
      cosim.wire(port, wiring, state.frame);
    },
    posts() {
      return files.hubPosts(state.text.replace(/\r/g, ""));
    },
    lines() {
      return state.text.split(/\r?\n/).map((line) => line.trim()).filter((line) => line !== "");
    },
  };
  return api;
}

/**
 * @param {number} got
 * @param {number} wanted
 * @param {number} within
 * @param {string} what
 */
export function near(got, wanted, within, what) {
  assert.ok(typeof got === "number" && Math.abs(got - wanted) <= within, `${what}: wanted ${wanted}, got ${got}`);
}

export const box = starter("room-box-board");

export const partsOn = (/** @type {string[]} */ parts) => {
  const given = files.boardFilesFor(`import gadget_link\n${parts.map((part) => `import part_${part}`).join("\n")}\n`);
  return { ...given, "secrets.py": `${given["secrets.py"]}GADGET = True\nFITTED = ${JSON.stringify(parts)}\n` };
};

/** @param {string} lamp */
export const toldLamp = (lamp) => `import secrets\n\nsecrets.LAMP = ${lamp}\n${files.gadgetProgram}`;

/** @param {number} level */
export const dutyOf = (level) => (level / 100) ** 2.2;

export const pretendClock = `import time
now = [1000]
def later(ms):
    now[0] = time.ticks_add(now[0], ms)
class Clock:
    slept = 0
    def ticks_ms(self):
        return now[0]
    def ticks_add(self, a, b):
        return time.ticks_add(a, b)
    def ticks_diff(self, a, b):
        return time.ticks_diff(a, b)
    def sleep_ms(self, ms):
        self.slept = max(self.slept, ms)
        later(min(ms, 1000))
`;

/** @param {ReturnType<typeof bench>} run @param {number} gpio @param {number} seconds @param {(ms: number) => 0 | 1} level */
export function rough(run, gpio, seconds, level) {
  for (let ms = 0; ms < seconds * 1000; ms += 1) {
    run.pico.setInput(gpio, level(ms));
    run.pico.advance(0.001);
  }
}

export const pretendReader = `${pretendClock}import builtins
import io
import random
builtins.open = lambda name, mode="r": io.BytesIO(b"k" * 32)
import gadget_link
import mfrc522
import part_tags
class Chip:
    def __init__(self):
        self.tag = None
        self.dead = None
        self.miss = self.wild = 0
        self.lose()
    def lose(self):
        self.kept = {mfrc522.VERSION: 0x92, mfrc522.TX_CONTROL: 0x80}
        self.fifo = []
        self.at = 0
    def answer(self, asked):
        tag = self.tag
        if tag is None or self.kept[mfrc522.TX_CONTROL] & 3 != 3 or random.random() < self.miss:
            return []
        whole = list(tag) + [tag[0] ^ tag[1] ^ tag[2] ^ tag[3]]
        if asked == [mfrc522.WAKE]:
            return [4, 0]
        if asked == [0x93, 0x20]:
            return whole
        return [8] + list(mfrc522.crc_a(bytes((8,)))) if asked[:7] == [0x93, 0x70] + whole else []
    def write(self, data):
        if self.dead is not None:
            return
        self.at = data[0] >> 1 & 0x3F
        if data[0] & 0x80:
            return
        if self.at == mfrc522.FIFO:
            self.fifo.append(data[1])
        elif self.at == mfrc522.LEVEL:
            self.fifo = []
        else:
            self.kept[self.at] = data[1]
        if self.at == mfrc522.FRAMING and data[1] & 0x80:
            self.fifo = self.answer(self.fifo)
            self.kept[mfrc522.IRQ] = 0x30 if self.fifo else 0x01
    def read(self, most):
        asks[0] += 1
        if self.dead is not None:
            return bytes((self.dead,))
        if random.random() < self.wild:
            return bytes((random.getrandbits(8),))
        if self.at == mfrc522.FIFO:
            return bytes((self.fifo.pop(0) if self.fifo else 0,))
        return bytes((len(self.fifo) if self.at == mfrc522.LEVEL else self.kept.get(self.at, 0),))
class Link:
    def press(self, button, action, ago=0):
        if action == "down":
            taps[0] += 1
        return {"ok": True}
    def flash(self, ms):
        pass
random.seed(4)
asks = [0]
taps = [0]
chip = Chip()
link = Link()
link.keyed = gadget_link.keyed
clock = Clock()
part_tags.names.update({"time": clock, "SPI": lambda *more, **named: chip})
mfrc522.names["time"] = clock
def looks(ms):
    end = time.ticks_add(now[0], ms)
    while time.ticks_diff(end, now[0]) > 0:
        part_tags.step(now[0])
        later(10)
def tapped():
    count, taps[0] = taps[0], 0
    return count
`;

/**
 * @param {string} part
 * @param {string} id
 */
export function slotProgram(part, id) {
  const names = ["gadget_update.py", ...files.partFiles[part]];
  const slot = Object.fromEntries([["gadget_main.py", files.gadgetProgram], ...names.map((name) => [name, name === "gadget_update.py" ? files.gadgetUpdate : files.boardShared[name]])]);
  return `${ramDisk}import json
import socket
FILES = json.loads(${JSON.stringify(JSON.stringify(slot))})
os.mkdir("a")
os.mkdir("b")
for name in FILES:
    with open("a/" + name, "w") as file:
        file.write(FILES[name])
for name in ("gadget_main.py", "part_sensors.py", "room_sensors.py", "filament_box.py", "door.py", "window.py"):
    with open(name, "w") as file:
        file.write("raise ValueError('an old file beside main.py was used')\\n")
with open("slot", "w") as file:
    file.write('{"use": "a", "state": "good", "version": "v-1"}')
del FILES
socket.PRETEND["GET /api/gadgets/mine"] = {"id": "${id}", "name": "Made up", "parts": ["${part}"], "version": "v-1"}
socket.PRETEND["GET /api/gadgets/update"] = {"version": "v-1", "go": False, "files": []}
import gadget_boot
gadget_boot.start()
`;
}

export const slotFiles = () => ({ "secrets.py": `${files.boardSim["secrets.py"]}GADGET = True\n`, "network.py": files.boardSim["network.py"], "socket.py": files.boardSim["socket.py"], "ssl.py": files.boardSim["ssl.py"], "ntptime.py": files.boardSim["ntptime.py"], "gadget_link.py": files.boardShared["gadget_link.py"], "gadget_boot.py": files.gadgetBoot });
