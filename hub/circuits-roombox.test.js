// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";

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

const engine = await bundled("./src/circuits/pico-engine.ts");
const model = await bundled("./src/circuits/model.ts");
const running = await bundled("./src/circuits/runner.ts");
const loop = await bundled("./src/circuits/run-loop.ts");
const files = await bundled("./src/circuits/board-files.ts");
const { starters } = await bundled("./src/circuits/starters.ts");
const course = await bundled("./src/circuits/lessons.ts");
const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
const bootrom = readFileSync(new URL("./circuits/pico/bootrom-b1.bin", import.meta.url));
const firmware = readFileSync(new URL("./circuits/pico/micropython-rp2-pico-v1.29.0.bin", import.meta.url));
const notes = readFileSync(new URL("../docs/circuits.md", import.meta.url), "utf8");

/** @param {string} name */
const onDisk = (name) => readFileSync(new URL(name, folder), "utf8");

/**
 * @param {string} id
 * @returns {Circuit}
 */
function starter(id) {
  const found = starters.find((/** @type {any} */ one) => one.id === id);
  assert.ok(found, `there is a ${id} starter`);
  return found.circuit;
}

/**
 * @param {Circuit} start
 * @param {{ code?: string, files?: Record<string, string> | null }} [extra]
 */
function bench(start, extra = {}) {
  let circuit = extra.code === undefined ? start : { ...start, code: extra.code };
  /** @type {PicoEvent[]} */
  const heard = [];
  const pico = engine.createPico({ bootrom, firmware, emit: (/** @type {PicoEvent} */ event) => heard.push(event), reportEvery: 16 });
  pico.boot();
  while (pico.state() !== "ready") pico.advance(0.005);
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
function near(got, wanted, within, what) {
  assert.ok(typeof got === "number" && Math.abs(got - wanted) <= within, `${what}: wanted ${wanted}, got ${got}`);
}

const box = starter("room-box-board");

test("the room box starter is the BME280, the VEML7700 and a motion sensor on the pins the real box uses, with no fault", () => {
  const wiring = loop.wiringOf(box);
  assert.deepEqual(wiring.gadgets.map((/** @type {any} */ one) => [one.kind, one.sda, one.scl]).sort(), [["bme280", 4, 5], ["veml7700", 4, 5]]);
  const run = bench(box, { code: "from machine import I2C, Pin\ni2c = I2C(0, sda=Pin(4), scl=Pin(5), freq=100000)\nprint('found', i2c.scan())\n" });
  assert.equal(run.until(() => run.state.ended, 4), true, run.state.text);
  assert.deepEqual(run.lines(), ["found [16, 119]"]);
  assert.deepEqual(run.state.frame.faults, []);
});

test("the drivers read the simulated BME280 and VEML7700 with real MicroPython: temperature, humidity, pressure and light, and follow the room", () => {
  const code = `from machine import I2C, Pin
import bme280
import veml7700
import time
i2c = I2C(0, sda=Pin(4), scl=Pin(5), freq=100000)
air = bme280.BME280(i2c)
light = veml7700.VEML7700(i2c)
while True:
    print("air", *air.read())
    print("light", light.lux())
    time.sleep_ms(400)
`;
  const run = bench(box, { code });
  const last = (/** @type {string} */ word) => run.lines().filter((line) => line.startsWith(`${word} `)).pop()?.split(" ").slice(1).map(Number) ?? [];
  run.go(2);
  assert.equal(run.state.error, null, run.state.text);
  near(last("air")[0], 21, 0.1, "temperature");
  near(last("air")[1], 45, 0.5, "humidity");
  near(last("air")[2], 1013, 0.2, "pressure");
  near(last("light")[0], model.luxOf(0.5), Math.max(1, model.luxOf(0.5) * 0.02), "light");
  for (const [temp, damp, count] of [[-4.5, 0.83, 12], [38, 0.1, 60], [0, 1, 1]]) {
    run.set("bme1", { value: temp, set: damp, count });
    run.go(1.5);
    near(last("air")[0], temp, 0.1, "temperature");
    near(last("air")[1], model.humidityOf(damp), 0.5, "humidity");
    near(last("air")[2], model.pressureOf(count), 0.2, "pressure");
  }
  for (const set of [0, 0.2, 0.45, 0.7, 0.9, 1]) {
    run.set("veml1", { set });
    run.go(1.5);
    const wanted = model.luxOf(set);
    near(last("light")[0], wanted, Math.max(1, wanted * 0.02), `light at ${set}`);
  }
  assert.equal(run.state.error, null, run.state.text);
});

test("the BME280 is found at 0x76 as well, when its ADDR pin is on ground", () => {
  const code = `from machine import I2C, Pin
import room_sensors
i2c = I2C(0, sda=Pin(4), scl=Pin(5), freq=100000)
print("found", i2c.scan())
sensors = room_sensors.Sensors(i2c, want=())
print("has", sensors.has(), sensors.air.address)
print("read", sorted(sensors.read().items()))
`;
  const low = { ...box, wires: [...box.wires, { id: "w90", from: "c34", to: "bn34", colour: "black" }] };
  const run = bench(low, { code });
  assert.equal(run.until(() => run.state.ended, 5), true, run.state.text);
  assert.equal(run.state.error, null, run.state.text);
  assert.deepEqual(run.lines().slice(0, 2), ["found [16, 118]", "has ['air', 'light'] 118"]);
  assert.match(run.lines()[2], /^read \[\('humidity', 45\.\d\), \('light', \d+\), \('pressure', 1013\.\d\), \('temp', 21\.0\)\]$/);
});

test("room.py on the room box's sensors posts temperature, humidity, pressure, motion and light, and movement at once", () => {
  const run = bench(box, { code: files.boardPrograms.room });
  assert.equal(run.until(() => run.posts().some((/** @type {any} */ post) => post.status !== null), 6), true, run.state.text);
  assert.equal(run.state.error, null, run.state.text);
  const first = run.posts()[0];
  assert.equal(first.status, 204);
  assert.equal(first.body.board, "room");
  assert.deepEqual(Object.keys(first.body.readings).sort(), ["humidity", "light", "motion", "pressure", "temp"]);
  near(first.body.readings.temp, 21, 0.1, "temperature");
  near(first.body.readings.humidity, 45, 0.5, "humidity");
  near(first.body.readings.pressure, 1013, 0.2, "pressure");
  near(first.body.readings.light, model.luxOf(0.5), 4, "light");
  assert.equal(first.body.readings.motion, false);
  run.go(6);
  run.set("pir1", { set: 1 });
  run.go(1);
  assert.equal(run.posts().length, 2, "movement is posted at once");
  assert.equal(run.posts()[1].body.readings.motion, true);
});

test("the old room board still posts through the same room.py: the SHT40 and BH1750 are found by their addresses, and there is no pressure", () => {
  const run = bench(starter("room-board"));
  assert.equal(run.until(() => run.posts().some((/** @type {any} */ post) => post.status !== null), 5), true, run.state.text);
  assert.deepEqual(run.posts()[0].body.readings, { temp: 21, humidity: 45, motion: false, light: model.luxOf(0.5) });
});

test("the filament box program takes a BME280 as well as an SHT40, and posts only temperature, humidity and pressure", () => {
  const run = bench(box, { code: files.boardPrograms["filament-box"] });
  assert.equal(run.until(() => run.posts().some((/** @type {any} */ post) => post.status !== null), 6), true, run.state.text);
  const post = run.posts()[0];
  assert.equal(post.body.board, "filament-box");
  assert.deepEqual(Object.keys(post.body.readings).sort(), ["humidity", "pressure", "temp"]);
  near(post.body.readings.pressure, 1013, 0.2, "pressure");
});

const partsOn = (/** @type {string[]} */ parts) => {
  const given = files.boardFilesFor("import gadget_link\nimport part_sensors\n");
  return { ...given, "secrets.py": `${given["secrets.py"]}GADGET = True\nPARTS = ${JSON.stringify(parts)}\n` };
};

test("the room box's own program: the link first, then the sensors part, which posts as the gadget and at once when something moves or the light changes a lot", () => {
  const run = bench(box, { code: files.gadgetProgram, files: partsOn(["sensors"]) });
  assert.equal(run.until(() => run.posts().some((/** @type {any} */ post) => post.status !== null), 8), true, run.state.text);
  assert.equal(run.state.error, null, run.state.text);
  const lines = run.lines();
  assert.ok(lines.includes("I am test-1 with 1 parts"), run.state.text);
  assert.ok(lines.includes("room sensors: air, light, motion"), run.state.text);
  assert.ok(lines.indexOf("joined Wi-Fi") < lines.indexOf("room sensors: air, light, motion"), "no part before the link");
  const first = run.posts()[0];
  assert.equal(first.status, 204);
  assert.equal(first.body.board, "test-1");
  assert.deepEqual(Object.keys(first.body.readings).sort(), ["humidity", "light", "motion", "pressure", "temp"]);
  run.go(6);
  assert.equal(run.posts().length, 1, "nothing changed, so nothing more is posted");
  run.set("pir1", { set: 1 });
  run.go(1);
  assert.equal(run.posts().length, 2, "movement is posted at once");
  assert.equal(run.posts()[1].body.readings.motion, true);
  run.go(5.5);
  run.set("veml1", { set: 0.8 });
  run.go(2.5);
  assert.equal(run.posts().length, 3, "a big change in the light is posted without waiting the minute");
  near(run.posts()[2].body.readings.light, model.luxOf(0.8), model.luxOf(0.8) * 0.02, "light");
  run.go(6);
  run.set("veml1", { set: 0.805 });
  run.go(3);
  assert.equal(run.posts().length, 3, "a small change waits for the minute");
  assert.equal(run.state.running, true);
  assert.equal(run.state.error, null, run.state.text);
});

test("a room box with a sensor missing posts what it has, and one with none says so and keeps trying", () => {
  const noLight = { ...box, parts: box.parts.filter((/** @type {any} */ part) => part.id !== "veml1") };
  const run = bench(noLight, { code: files.gadgetProgram, files: partsOn(["sensors"]) });
  assert.equal(run.until(() => run.posts().some((/** @type {any} */ post) => post.status !== null), 8), true, run.state.text);
  assert.deepEqual(Object.keys(run.posts()[0].body.readings).sort(), ["humidity", "motion", "pressure", "temp"]);
  const bare = { ...box, parts: box.parts.filter((/** @type {any} */ part) => part.kind === "pico") };
  const none = bench(bare, { code: files.gadgetProgram, files: partsOn(["sensors"]) });
  none.go(8);
  assert.deepEqual(Object.keys(none.posts()[0].body.readings), ["motion"], "the motion pin alone is still posted");
  assert.equal(none.state.error, null, none.state.text);
});

test("a room box set up by its fitted parts gets each part's files after the ones they import, and the whole set fits the simulated Pico", () => {
  const given = files.boardFilesFor(files.gadgetProgramWith(["sensors", "tags"]));
  assert.deepEqual(Object.keys(given), ["secrets.py", "network.py", "socket.py", "ssl.py", "ntptime.py", "gadget_link.py", "sht40.py", "bh1750.py", "bme280.py", "veml7700.py", "room_sensors.py", "part_sensors.py", "mfrc522.py", "part_tags.py"]);
  assert.ok(Object.keys(given).length <= engine.fileRules.most);
  assert.notEqual(engine.installer(given), null);
  assert.deepEqual(Object.keys(files.boardFilesFor("import gadget_link\nimport part_sensors\n")).slice(8), ["bme280.py", "veml7700.py", "room_sensors.py", "part_sensors.py"]);
  for (const [part, names] of Object.entries(files.partFiles)) for (const name of /** @type {string[]} */ (names)) assert.ok(files.boardShared[name] !== undefined || files.boardSim[name] !== undefined, `${part} ${name}`);
});

test("the room box's files are small, have no comments, never print a tag's number, and the notes name them", () => {
  for (const name of ["bme280.py", "veml7700.py", "room_sensors.py", "part_sensors.py", "mfrc522.py", "part_tags.py"]) {
    assert.equal(files.boardShared[name], onDisk(name), name);
    assert.ok(onDisk(name).length < 4000, name);
    assert.ok(notes.includes(`\`${name}\``), `docs/circuits.md names ${name}`);
  }
  const tags = onDisk("part_tags.py");
  assert.equal(/print\([^)]*(number|button|key)/.test(tags), false, "the tags part prints no number, name or key");
  assert.equal(/print\(/.test(onDisk("mfrc522.py")), false, "the driver prints nothing");
  assert.ok(tags.includes('reply = link.press(button, "down", max(0, time.ticks_diff(began, now)))') && tags.includes("button = name_of(number)"), "only the keyed name is sent, as a press");
  assert.equal(tags.split("number").length - 1, tags.split(/number = reader\.uid\(\)|if number is None|if number == held|held = number|name_of\(number\)|keyed\(key, number\)/).length - 1, "the number is read, compared, kept while the tag is there and named, and goes nowhere else");
  assert.ok(tags.includes("hashlib.sha256") && tags.includes("os.urandom(32)"), "the name is a keyed digest with a key made on the Pico");
});

test("the room box's build guide: the pin plan is the parts' own pins with none used twice, the soldering is last and marked, and the heat is dealt with by where the sensor sits", () => {
  const guide = course.lessonById("room-box").guide;
  /** @type {Record<string, string>} */
  const plan = Object.fromEntries(course.roomBoxPins.map((/** @type {any} */ one) => [one.what, one.pin]));
  /** @param {string} file @param {string} name */
  const pinIn = (file, name) => Number(new RegExp(`^${name} = (\\d+)$`, "m").exec(onDisk(file))?.[1]);
  const wanted = {
    "BME280 and VEML7700 SDA": pinIn("part_sensors.py", "SDA"),
    "BME280 and VEML7700 SCL": pinIn("part_sensors.py", "SCL"),
    "Motion sensor OUT": pinIn("part_sensors.py", "MOTION"),
    "Tag reader MISO": pinIn("part_tags.py", "MISO"),
    "Tag reader SDA, its chip select": pinIn("part_tags.py", "CS"),
    "Tag reader SCK": pinIn("part_tags.py", "SCK"),
    "Tag reader MOSI": pinIn("part_tags.py", "MOSI"),
    "Tag reader RST": pinIn("part_tags.py", "RST"),
  };
  for (const [what, gpio] of Object.entries(wanted)) assert.ok(Number.isInteger(gpio) && plan[what].startsWith(`GP${gpio} `), `${what} is on GP${gpio} in the code and ${plan[what]} in the plan`);
  assert.equal(plan["Lamp switch board signal"], "GP22 (pin 29)");
  const used = course.roomBoxPins.map((/** @type {any} */ one) => one.pin).filter((/** @type {string} */ pin) => pin.startsWith("GP"));
  assert.equal(new Set(used).size, used.length, "no pin has two jobs");
  assert.deepEqual([pinIn("part_tags.py", "SCK"), pinIn("part_tags.py", "MOSI"), pinIn("part_tags.py", "MISO")], [18, 19, 16], "the reader is on SPI0's own pins");
  for (const one of course.roomBoxPins) assert.equal(one.solder, one.what.startsWith("Tag reader"), `${one.what}: only the tag reader needs solder`);
  const last = guide.wiring[guide.wiring.length - 1];
  assert.ok(last.startsWith(course.roomBoxSolder) && last.includes("RC522") && last.includes("Never give it 5 V"), "the soldering step is last, marked, and says 3.3 V only");
  assert.equal(guide.wiring.slice(0, -1).some((/** @type {string} */ line) => line.includes(course.roomBoxSolder)), false);
  assert.ok(guide.setup.findIndex((/** @type {string} */ line) => line.startsWith("After the soldering iron arrives")) === guide.setup.length - 2, "and its set-up step is the last before the case");
  assert.ok(guide.parts.some((/** @type {any} */ part) => part.what.includes("RC522") && part.note.startsWith(course.roomBoxSolder)));
  assert.ok(guide.wiring.some((/** @type {string} */ line) => line.includes("a hand's width from the Pico") && line.includes("nothing taken off")), "the sensor goes on its lead away from the Pico, and nothing corrects it in software");
  for (const file of ["part_sensors.py", "room_sensors.py", "bme280.py"]) assert.equal(/offset|correct|calib.*-=|temp\s*-=|- ?[0-9.]+\s*#/.test(onDisk(file).replace(/calibration/g, "")), false, `${file} takes nothing off the temperature`);
  for (const pin of ["GP4 (pin 6), GP5 (pin 7)", "GP15 (pin 20)", "GP22 (pin 29), VBUS (pin 40), GND (pin 38)", "GP16 (pin 21), GP17 (pin 22), GP18 (pin 24), GP19 (pin 25), GP20 (pin 26)", "3V3(OUT) (pin 36)"]) {
    assert.ok(readme.includes(`| ${pin} |`), `README's pin table has ${pin}`);
    assert.ok(notes.includes(`| ${pin} |`), `docs/circuits.md's pin table has ${pin}`);
  }
  for (const list of [guide.parts, guide.wiring, guide.meter, guide.checks, guide.setup, guide.trouble, guide.notCovered, guide.safety, guide.unconfirmed]) assert.ok(list.length >= 3);
  for (const line of guide.setup) assert.ok(/^(On the laptop|On the Pico|On the server, in ~\/docker|On the phone|In Thonny|Where it will live|After the soldering iron arrives|For the lamp|A case): /.test(line) && line.includes("Done when: "), line);
  assert.equal(guide.code, files.gadgetProgram);
  const server = guide.setup.findIndex((/** @type {string} */ line) => line.startsWith("On the server"));
  assert.match(guide.setup[server], /PICO_GADGETS, SENSORS and LIGHTS each need to be on in api\/\.env, then docker compose up -d --wait api\. If the set-up sheet on the Gadgets page says One step on the server is missing, run the command it shows\. Done when: the Gadgets page has Add a gadget on it\.$/);
  assert.match(guide.setup[server + 1], /^On the laptop: open the hub's Gadgets page, tap Add a gadget, pick Room box \(Room sensors is ticked already\) and tap Add it\./);
  assert.match(guide.setup.at(-1), /pick Room box case under Start from a board case \(needs MODEL_DESIGN on\)/);
  const hint = course.lessonById("room-box").steps.find((/** @type {any} */ step) => step.id === "box").hint;
  assert.match(hint, /pick Room box under Starting set\..*three dots, Lessons, lesson 21, and paste it/);
  assert.ok(readFileSync(new URL("./src/circuits/ui/circuits-sheet.tsx", import.meta.url), "utf8").includes(">Starting set<"));
});

const pretendClock = `import time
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

test("the light sensor reads after a week without a six-day sleep, and is set up again after a loose wire instead of saying 0 for ever", () => {
  const run = bench(box, { code: `${pretendClock}import gadget_link
import veml7700
class Bus:
    power = False
    def writeto_mem(self, address, register, data):
        if register == 0:
            self.power = data[0] & 1 == 0
    def readfrom_mem(self, address, register, most):
        return b"\\x90\\x01" if self.power else b"\\x00\\x00"
veml7700.names["time"] = Clock()
bus = Bus()
light = veml7700.VEML7700(bus)
print("first", light.lux(), veml7700.time.slept)
for _ in range(2):
    later(272160000)
print("a week later", light.lux(), veml7700.time.slept)
bus.power = False
print("loose wire", light.lux())
later(1000)
print("back", light.lux())
` });
  assert.equal(run.until(() => run.state.ended, 8), true, run.state.text);
  assert.equal(run.state.error, null, run.state.text);
  assert.deepEqual(run.lines().slice(-4), ["first 219 205", "a week later 219 205", "loose wire 0", "back 219"]);
});

test("the tag reader's aerial and timer are switched on again after a loose wire, and only then", () => {
  const run = bench(box, { code: `import gadget_link
import mfrc522
class Pin:
    def value(self, level):
        pass
class Chip:
    def __init__(self):
        self.lose()
    def lose(self):
        self.kept = {mfrc522.VERSION: 0x92, mfrc522.TX_CONTROL: 0x80}
        self.at = 0
    def write(self, data):
        self.at = data[0] >> 1 & 0x3F
        if len(data) > 1:
            self.kept[self.at] = data[1]
            if self.at == mfrc522.T_PRESCALER:
                sets[0] += 1
    def read(self, most):
        return bytes((self.kept.get(self.at, 0),))
sets = [0]
chip = Chip()
reader = mfrc522.MFRC522(chip, Pin())
def state():
    return sets[0], chip.kept.get(mfrc522.TX_CONTROL), chip.kept.get(mfrc522.T_MODE), chip.kept.get(mfrc522.TX_ASK)
reader.uid()
reader.uid()
print("start", *state())
chip.lose()
reader.uid()
reader.uid()
print("back", *state())
` });
  assert.equal(run.until(() => run.state.ended, 8), true, run.state.text);
  assert.equal(run.state.error, null, run.state.text);
  assert.deepEqual(run.lines().slice(-2), ["start 1 131 128 64", "back 2 131 128 64"]);
});

test("a tag already lying on the reader as the box starts does nothing: it counts once it has been lifted and tapped", () => {
  const code = `import builtins
import io
import time
builtins.open = lambda name, mode="r": io.BytesIO(b"k" * 32)
import gadget_link as link
import mfrc522
import part_tags
link.start()
mine = {"id": "roombox-1"}
part_tags.start(link, mine)
def looks(number, times):
    mfrc522.seen[0] = number
    for _ in range(times):
        link.feed()
        part_tags.step(time.ticks_ms())
        time.sleep_ms(160)
looks(b"\\x01\\x02\\x03\\x04", 8)
print("left there", link.count)
looks(None, 1)
looks(b"\\x01\\x02\\x03\\x04", 3)
print("one missed look", link.count)
looks(None, 4)
print("lifted", link.count)
looks(b"\\x01\\x02\\x03\\x04", 3)
print("tapped", link.count)
looks(None, 4)
looks(b"\\x05\\x06\\x07\\x08", 2)
print("another", link.count)
`;
  const given = files.boardFilesFor(`import secrets\n\nsecrets.PARTS = ["tags"]\nimport gadget_link\n`);
  assert.ok(given["part_tags.py"] !== undefined);
  const run = bench(starter("room-box-board"), { code, files: { ...given, "mfrc522.py": "seen = [None]\n\n\nclass MFRC522:\n    def __init__(self, *more):\n        pass\n\n    def uid(self):\n        return seen[0]\n" } });
  assert.equal(run.until(() => run.state.ended, 14), true, run.state.text);
  assert.equal(run.state.error, null, run.state.text);
  assert.deepEqual(run.lines().filter((line) => /^(left|one|lifted|tapped|another) /.test(line)), ["left there 0", "one missed look 0", "lifted 0", "tapped 2", "another 4"], run.state.text);
});

test("the room box's steps say what a person needs: a line that works in the shell, the watchdog after Stop, the pocket for the BME280, the switch board's printed order and the early Pico 2 W's pull-down", () => {
  const guide = course.lessons.find((/** @type {any} */ one) => one.id === "room-box").guide;
  const trouble = guide.trouble.join("\n");
  assert.match(trouble, /from machine import I2C, Pin; I2C\(0, sda=Pin\(4\), scl=Pin\(5\)\)\.scan\(\)/);
  assert.equal(/i2c\.scan\(\)/.test(trouble), false, "there is no i2c in the shell of a gadget");
  assert.match(trouble, /Thonny loses the board about 8 seconds after you press Stop/);
  assert.match(trouble, /Pico 2 W may do it by itself.*A4/);
  assert.match(guide.setup.join("\n"), /the BME280 in the pocket at its far end/);
});
