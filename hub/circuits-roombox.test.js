// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";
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

const partsOn = (/** @type {string[]} */ parts, more = "") => {
  const given = files.boardFilesFor(`import gadget_link\n${parts.map((part) => `import part_${part}`).join("\n")}\n`);
  return { ...given, "secrets.py": `${given["secrets.py"]}GADGET = True\nFITTED = ${JSON.stringify(parts)}\n${more}` };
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
  const given = files.boardFilesFor(files.gadgetProgramWith(["sensors", "tags", "light"]));
  assert.deepEqual(Object.keys(given), ["secrets.py", "network.py", "socket.py", "ssl.py", "ntptime.py", "gadget_link.py", "sht40.py", "bh1750.py", "bme280.py", "veml7700.py", "room_sensors.py", "part_sensors.py", "mfrc522.py", "part_tags.py", "part_light.py"]);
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
  assert.ok(tags.includes("link.keyed(key, number)") && tags.includes("os.urandom(32)"), "the name is a keyed digest with a key made on the Pico");
  const link = onDisk("gadget_link.py");
  assert.ok(link.includes("def keyed(secret, data):") && link.includes("hashlib.sha256(bytes(byte ^ 0x36 for byte in block) + data)"), "and the digest is the link's, the same one a controller signs with");
  for (const name of Object.keys(files.boardShared)) if (name !== "gadget_link.py") assert.doesNotMatch(files.boardShared[name], /0x36 for|0x5C for/i, `${name} has no second one`);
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
  assert.match(guide.setup[server], /PICO_GADGETS, SENSORS and LIGHTS each need to be on in api\/\.env\. Look for each line first: it may be there already, so change one that's there and add only one that isn't\. If you changed anything, run docker compose up -d --wait api\. If the set-up sheet on the Gadgets page says One step on the server is missing, run the command it shows\. Done when: the Gadgets page has Add a gadget on it\.$/);
  assert.match(guide.setup[server + 1], /^On the laptop: open the hub's Gadgets page, tap Add a gadget, pick Room box \(Room sensors is ticked already\) and tap Add it\./);
  assert.match(guide.setup.at(-1), /pick Room box case under Start from a board case \(needs MODEL_DESIGN on\)/);
  const hint = course.lessonById("room-box").steps.find((/** @type {any} */ step) => step.id === "box").hint;
  assert.match(hint, /pick Room box under Starting set\..*three dots, Lessons, lesson 21, and paste it/);
  assert.ok(readFileSync(new URL("./src/circuits/ui/circuits-sheet.tsx", import.meta.url), "utf8").includes(">Starting set<"));
});

/** @param {number} level */
const dutyOf = (level) => (level / 100) ** 2.2;

test("the lamp part on the simulated Pico: off at boot and until told, then PWM on GP22 at the level the hub gives, faded there", () => {
  const untold = bench(box, { code: files.gadgetProgram, files: partsOn(["light"]) });
  untold.go(4);
  assert.ok(untold.lines().includes("I am test-1 with 1 parts"), untold.state.text);
  assert.equal(untold.state.error, null, untold.state.text);
  assert.equal(untold.pins[22].use, "pwm");
  assert.equal(untold.pins[22].duty, 0, "a hub that has said no level leaves the lamp off");
  const told = bench(box, { code: files.gadgetProgram, files: partsOn(["light"], 'LAMP = {"v": 3, "level": 60}\n') });
  /** @type {number[]} */
  const seen = [];
  for (let step = 0; step < 100; step += 1) {
    told.go(0.05);
    seen.push(told.pins[22].duty);
  }
  assert.equal(told.state.error, null, told.state.text);
  near(seen[seen.length - 1], dutyOf(60), 0.01, "the duty for 60 percent");
  const rising = seen.filter((duty) => duty > 0.001 && duty < dutyOf(60) - 0.01);
  assert.ok(rising.length >= 1, "it fades up through levels in between, never one jump");
  assert.equal(told.state.running, true);
});

test("the lamp part shows what Jarvis is doing with brightness, drawn on the Pico from a state: breathing while he thinks, steady while he listens", () => {
  /** @param {string} lamp @param {number} seconds */
  const duties = (lamp, seconds) => {
    const run = bench(box, { code: files.gadgetProgram, files: partsOn(["light"], `LAMP = ${lamp}\n`) });
    run.go(6);
    /** @type {number[]} */
    const seen = [];
    for (let step = 0; step < seconds * 20; step += 1) {
      run.go(0.05);
      seen.push(run.pins[22].duty);
    }
    assert.equal(run.state.error, null, run.state.text);
    return seen;
  };
  const thinking = duties('{"v": 4, "level": 0, "show": "thinking"}', 5);
  near(Math.max(...thinking), dutyOf(70), 0.02, "the top of a breath");
  near(Math.min(...thinking), dutyOf(70 * 0.25), 0.02, "the bottom of a breath");
  const listening = duties('{"v": 5, "level": 0, "show": "listening", "dim": True}', 2);
  near(Math.max(...listening), dutyOf(15), 0.005, "steady and dim at bedtime");
  near(Math.min(...listening), dutyOf(15), 0.005, "steady and dim at bedtime");
  for (const [level, seen] of [[20, 10], [5, 2.5]]) {
    const low = duties(`{"v": 7, "level": ${level}, "show": "listening", "dim": True}`, 1);
    near(Math.max(...low), dutyOf(seen), 0.0002, `a lamp at ${level} goes down at bedtime, never up`);
    near(Math.min(...low), dutyOf(seen), 0.0002, `a lamp at ${level} goes down at bedtime, never up`);
  }
  const odd = duties('{"v": 6, "level": 250, "show": "dancing"}', 1);
  assert.equal(Math.max(...odd), 0, "a level or a show it doesn't know is not taken");
});

test("dim at bedtime never makes the lamp brighter than 15 or than it already was, at any level, and there's always a change to see", () => {
  const run = bench(box, { code: `import gadget_link
import part_light
peaks = {}
for dim in (True, False):
    part_light.names["dim"] = dim
    found = []
    for level in range(101):
        part_light.names["level"] = level
        found.append(part_light.peak())
    print("dim" if dim else "bright", found)
` });
  assert.equal(run.until(() => run.state.ended, 8), true, run.state.text);
  assert.equal(run.state.error, null, run.state.text);
  /** @param {string} word @returns {number[]} */
  const peaks = (word) => JSON.parse(run.lines().find((line) => line.startsWith(`${word} [`))?.slice(word.length + 1) ?? "[]");
  const dim = peaks("dim");
  assert.equal(dim.length, 101);
  assert.equal(dim[0], 15, "a lamp that's off comes on at 15");
  for (let level = 1; level <= 100; level += 1) assert.ok(dim[level] > 0 && dim[level] <= 15 && dim[level] <= level / 2, `${level} goes to ${dim[level]}`);
  assert.deepEqual([dim[1], dim[4], dim[8], dim[30], dim[100]], [0.5, 2, 4, 15, 15]);
  const bright = peaks("bright");
  for (let level = 0; level <= 100; level += 1) assert.ok(Math.abs(bright[level] - level) >= 20, `${level} goes to ${bright[level]}`);
});

test("the lamp part keeps to what the notes say: off at boot, one ask on the link's own connection, a state not frames, and no second connection", () => {
  const text = onDisk("part_light.py");
  assert.equal(files.boardShared["part_light.py"], text);
  assert.ok(text.includes("lamp.duty_u16(0)") && text.indexOf("lamp.duty_u16(0)") < text.indexOf("def take("), "the lamp is put at nothing before anything else");
  assert.ok(text.includes('link.ask("GET", "/gadgets/mine?light=%d.%d" % (have, level))'), "the level rides on the gadget's own read");
  assert.equal(/import (socket|ssl|network|requests)/.test(text), false, "it opens nothing of its own");
  assert.equal(/open\(|json\.dump/.test(text), false, "it keeps no level on the Pico, so it is off again after a restart");
  assert.ok(text.includes('look in ("listening", "thinking", "speaking")'));
  assert.ok(notes.includes("`part_light.py`"));
});

test("the lamp's build steps say what keeps it safe: 5 V from USB and never mains, everything unplugged, the plus wire found with the meter, the resistor left in line, and plainly what needs solder", () => {
  const guide = course.lessonById("room-box").guide;
  const from = guide.wiring.findIndex((/** @type {string} */ line) => line.startsWith("The lamp, with everything unplugged first"));
  const lamp = guide.wiring.slice(from, from + 6).join(" ");
  assert.ok(from > 0 && from + 6 === guide.wiring.length - 1, "the lamp's six steps come just before the soldering step, which stays last");
  for (const words of [/everything unplugged first/, /5 V USB light/, /Nothing here is mains/, /43 ohm resistor stays on the lamp, in line/, /meter on DC volts/, /plus 5 V, the red probe is on plus/, /lever connector/, /VBUS \(pin 40\)/, /GND \(pin 38\)/, /GP22 \(pin 29\)/, /names printed beside the board's socket/, /What needs solder for the lamp: nothing, if its wires hold/, /Never twist and tape them/]) assert.match(lamp, words);
  assert.equal(/\b(230|240) ?V\b|live wire|neutral/i.test(lamp), false, "no step goes near mains");
  assert.equal(Number(/^SIGNAL = (\d+)$/m.exec(onDisk("part_light.py"))?.[1]), 22, "the code switches the pin the steps wire");
  assert.ok(guide.safety.some((/** @type {string} */ line) => line.includes("never join it to anything with a mains plug")));
  assert.ok(guide.checks.some((/** @type {string} */ line) => line.includes("4.5 to 5.2 V")));
  assert.ok(guide.unconfirmed.some((/** @type {string} */ line) => line.includes("about 40 mA is a guess")));
  assert.ok(guide.setup.some((/** @type {string} */ line) => line.startsWith("For the lamp: ")));
  assert.match(lamp, /Put each of the plug end's two bare wires in a lever connector of its own, so they can't touch\. Only then plug it into a USB charger/);
  assert.match(guide.parts.find((/** @type {any} */ part) => part.what.startsWith("Lever connectors")).note, /^For finding the plus wire/);
  assert.match(guide.trouble.join(" "), /After a restart it goes back to the level it had, unless the hub has restarted too/);
  assert.match(guide.notCovered.join(" "), /The wooden lamp\. The studio has no switch board, so the Room box starter runs the sensors only/);
});

test("a part fitted later is ticked behind What's fitted, saved, then taken with Update now, by the buttons' own names, and seen to work without Thonny", () => {
  const { setup } = course.lessonById("room-box").guide;
  const page = readFileSync(new URL("./index.html", import.meta.url), "utf8") + readFileSync(new URL("./gadgets-pico.js", import.meta.url), "utf8") + readFileSync(new URL("./gadgets-card.js", import.meta.url), "utf8");
  for (const name of ["What's fitted", "Save what's fitted", "Update ready", "Update now", "Its tags"]) assert.ok(page.includes(name), name);
  for (const [start, part] of [["For the lamp: ", "Light"], ["After the soldering iron arrives: ", "Tag reader"]]) {
    const line = setup.find((/** @type {string} */ one) => one.startsWith(start));
    assert.match(line, new RegExp(`tap What's fitted.*tick ${part} and tap Save what's fitted\\. When it says Update ready, tap Update now:`), line);
    assert.doesNotMatch(line, /prints/, "Thonny is shut by now");
  }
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
  const given = files.boardFilesFor(`import secrets\n\nsecrets.FITTED = ["tags"]\nimport gadget_link\n`);
  assert.ok(given["part_tags.py"] !== undefined);
  const run = bench(starter("room-box-board"), { code, files: { ...given, "mfrc522.py": "seen = [None]\n\n\nclass MFRC522:\n    def __init__(self, *more):\n        pass\n\n    def uid(self):\n        return seen[0]\n" } });
  assert.equal(run.until(() => run.state.ended, 14), true, run.state.text);
  assert.equal(run.state.error, null, run.state.text);
  assert.deepEqual(run.lines().filter((line) => /^(left|one|lifted|tapped|another) /.test(line)), ["left there 0", "one missed look 0", "lifted 0", "tapped 2", "another 4"], run.state.text);
});

/** @param {ReturnType<typeof bench>} run @param {number} gpio @param {number} seconds @param {(ms: number) => 0 | 1} level */
function rough(run, gpio, seconds, level) {
  for (let ms = 0; ms < seconds * 1000; ms += 1) {
    run.pico.setInput(gpio, level(ms));
    run.pico.advance(0.001);
  }
}

test("noise on a door contact's wire is no door opening: a hum, short dips and a break of 50 ms post nothing, and a real opening is posted in about a tenth of a second", () => {
  const run = bench(starter("door-board"), { code: files.gadgetProgram, files: partsOn(["door"]) });
  assert.equal(run.until(() => run.posts().some((/** @type {any} */ post) => post.status !== null), 8), true, run.state.text);
  assert.deepEqual(run.posts()[0].body.readings, { open: false });
  run.go(5.5);
  for (const level of [(/** @type {number} */ ms) => (ms % 20 < 9 ? 1 : 0), (/** @type {number} */ ms) => ((ms * 7919) % 97 < 29 ? 1 : 0), (/** @type {number} */ ms) => (ms % 200 < 50 ? 1 : 0)]) {
    rough(run, 14, 2, /** @type {(ms: number) => 0 | 1} */ (level));
    run.pico.setInput(14, 0);
    run.go(0.2);
    assert.equal(run.posts().length, 1, run.state.text);
  }
  rough(run, 14, 0.18, () => 1);
  run.go(0.05);
  assert.deepEqual(run.posts().slice(1).map((/** @type {any} */ post) => post.body.readings), [{ open: true }]);
  assert.equal(run.state.error, null, run.state.text);
});

test("what's posted is what the contact settled on, never one glance at a noisy wire, and one that won't settle is left out until it does", () => {
  const run = bench(box, { code: `${pretendClock}import gadget_link
import part_sensors
part_sensors.names["time"] = Clock()
sent = []
answer = [204]
class Link:
    def readings(self, board, values):
        if answer[0] == 204:
            sent.append(values)
        return answer[0]
    def flash(self, ms):
        pass
level = [False, 0]
def look():
    level[1] += 1
    return level[0](level[1]) if callable(level[0]) else level[0]
def go(ms):
    for _ in range(ms // 10):
        part_sensors.step(now[0])
        later(10)
def told():
    said = str(sent)
    del sent[:]
    return said
def fresh(values):
    part_sensors.names.update({"seen": None, "maybe": None, "same": 0, "rough": 0, "changed": False})
    part_sensors.begin(Link(), {"id": "test-1"}, values, look)
level[0] = lambda n: n < 6 and n % 2 == 0
fresh(lambda: {"open": look()})
go(200)
print("first", told())
answer[0] = 0
level[0] = True
go(150)
level[0] = lambda n: n % 3 != 0
go(60000)
answer[0] = 204
print("a minute of noise", told())
level[0] = True
go(200)
print("then open", told())
level[0] = lambda n: n % 3 != 0
fresh(lambda: {"temp": 21, "motion": look()})
go(4000)
print("held back", told())
go(3000)
print("the rest", told())
level[0] = False
go(5000)
print("and then", sent[0]["motion"], len(sent))
` });
  assert.equal(run.until(() => run.state.ended, 60), true, run.state.text);
  assert.equal(run.state.error, null, run.state.text);
  assert.deepEqual(run.lines(), ["first [{'open': False}]", "it won't settle, so nothing is sent", "a minute of noise []", "then open [{'open': True}]", "held back []", "the rest [{'temp': 21}]", "and then False 1"]);
});

const pretendReader = `${pretendClock}import builtins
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

test("a tag lying on the reader is tapped once whatever the wires do: the reader's wire or power out and back, and answers lost or garbled", () => {
  const run = bench(box, { code: `${pretendReader}part_tags.start(link, {"id": "roombox-1"})
looks(1000)
chip.tag = bytes((1, 2, 3, 4))
looks(1000)
print("put down", tapped())
for dead in (0, 255):
    chip.dead = dead
    looks(1200)
    chip.dead = None
    looks(1200)
    print("wire out", tapped())
chip.dead = 0
chip.lose()
looks(1200)
chip.dead = None
looks(1200)
print("power out", tapped())
chip.miss = 0.2
looks(12000)
print("answers lost", tapped())
chip.miss = 0
chip.wild = 0.1
looks(12000)
print("answers garbled", tapped())
chip.wild = 0
looks(300)
chip.tag = None
looks(600)
chip.wild = 0.2
looks(12000)
chip.wild = 0
print("nothing there", tapped())
looks(300)
chip.tag = bytes((1, 2, 3, 4))
looks(400)
print("put down again", tapped())
` });
  assert.equal(run.until(() => run.state.ended, 90), true, run.state.text);
  assert.equal(run.state.error, null, run.state.text);
  assert.deepEqual(run.lines(), ["a tag was tapped: done", "put down 1", "wire out 0", "wire out 0", "power out 0", "answers lost 0", "answers garbled 0", "nothing there 0", "a tag was tapped: done", "put down again 1"]);
});

test("a reader that doesn't answer at the start is looked for once a second, cheaply, and works as soon as it's there", () => {
  const run = bench(box, { code: `${pretendReader}chip.dead = 255
part_tags.start(link, {"id": "roombox-1"})
asks[0] = 0
began = now[0]
looks(10000)
print("asked", asks[0], clock.slept)
chip.dead = None
looks(1700)
chip.tag = bytes((1, 2, 3, 4))
looks(300)
print("tapped", tapped())
` });
  assert.equal(run.until(() => run.state.ended, 30), true, run.state.text);
  assert.equal(run.state.error, null, run.state.text);
  assert.deepEqual(run.lines(), ["the tag reader isn't up, so it's looked for once a second: no tag reader answers", "asked 9 5", "a tag was tapped: done", "tapped 1"]);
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

/**
 * @param {string} part
 * @param {string} id
 */
function slotProgram(part, id) {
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

const slotFiles = () => ({ "secrets.py": `${files.boardSim["secrets.py"]}GADGET = True\n`, "network.py": files.boardSim["network.py"], "socket.py": files.boardSim["socket.py"], "ssl.py": files.boardSim["ssl.py"], "ntptime.py": files.boardSim["ntptime.py"], "gadget_link.py": files.boardShared["gadget_link.py"], "gadget_boot.py": files.gadgetBoot });

for (const [what, id, keys] of /** @type {const} */ ([["filament-box-board", "filament-box", ["humidity", "temp"]], ["room-box-board", "filamentbox-1", ["humidity", "pressure", "temp"]]])) {
  test(`the filament box as a gadget on the ${what}'s sensor: its own program runs as a part out of a slot, past old files beside main.py, and posts ${keys.join(", ")} as ${id}${keys.length === 3 ? ", once a minute" : ""}`, () => {
    const run = bench(starter(what), { code: slotProgram("filament", id), files: slotFiles() });
    assert.equal(run.until(() => run.posts().some((/** @type {any} */ post) => post.status !== null), 20), true, run.state.text);
    assert.equal(run.state.error, null, run.state.text);
    assert.ok(run.lines().includes(`I am ${id} with 1 parts`) && run.lines().includes("filament box sensor: air"), run.state.text);
    const post = run.posts()[0];
    assert.deepEqual([post.status, post.body.board, Object.keys(post.body.readings).sort()], [204, id, [...keys]]);
    near(post.body.readings.temp, 21, 0.1, "temperature");
    assert.equal(run.state.text.includes("an old file"), false);
    if (keys.length === 2) return;
    run.go(57);
    assert.equal(run.posts().length, 1, "nothing in between");
    assert.equal(run.until(() => run.posts().length === 2, 5), true, run.state.text);
    assert.equal(run.state.running, true, "the watchdog was fed all the while");
  });
}

for (const [what, part, id] of [["door-board", "door", "doorboard-1"], ["window-board", "window", "windowboard-1"]]) {
  test(`the ${part} board as a gadget: its own program runs as a part out of a slot, and a change is posted at once, never twice in 5 s`, () => {
    const run = bench(starter(what), { code: slotProgram(part, id), files: slotFiles() });
    assert.equal(run.until(() => run.posts().some((/** @type {any} */ post) => post.status !== null), 20), true, run.state.text);
    assert.equal(run.state.error, null, run.state.text);
    assert.ok(run.lines().includes(`${part}: shut`), run.state.text);
    run.swap((circuit) => ({ ...circuit, code: "" }));
    assert.deepEqual([run.posts()[0].body.board, run.posts()[0].body.readings], [id, { open: false }]);
    run.go(6);
    assert.equal(run.posts().length, 1);
    run.set("reed1", { set: 0 });
    run.go(1);
    assert.deepEqual(run.posts().slice(1).map((/** @type {any} */ post) => post.body.readings), [{ open: true }], "posted at once");
    run.set("reed1", { set: 1 });
    run.go(2);
    assert.equal(run.posts().length, 2, "nothing more inside the 5 s");
    run.go(4);
    assert.deepEqual(run.posts()[2]?.body.readings, { open: false });
    assert.equal(run.state.running, true);
    assert.equal(run.state.text.includes("an old file"), false);
  });
}

test("a filament box gadget with its sensor unplugged says so and keeps trying, and takes the sensor when it's back", () => {
  const box15 = starter("filament-box-board");
  const run = bench({ ...box15, parts: box15.parts.filter((/** @type {any} */ part) => part.kind === "pico"), wires: [] }, { code: slotProgram("filament", "filamentbox-1"), files: slotFiles() });
  run.go(16);
  assert.equal(run.posts().length, 0, run.state.text);
  assert.ok(run.lines().includes("filament box sensor: nothing answers") && run.lines().includes("no sensor answers yet"), run.state.text);
  assert.equal(run.lines().some((/** @type {string} */ line) => line.startsWith("part ")), false, "the part isn't dropped");
  run.swap(() => ({ ...box15, code: "" }));
  assert.equal(run.until(() => run.posts().length > 0, 25), true, run.state.text);
  assert.deepEqual(Object.keys(run.posts()[0].body.readings).sort(), ["humidity", "temp"]);
});

test("each sensor board's program is written once: it runs by itself as main.py, and as a part it's imported, never copied", () => {
  for (const [part, name, board] of [["filament", "filament_box.py", "filament-box"], ["door", "door.py", "room-door"], ["window", "window.py", "room-window"]]) {
    const program = onDisk(name);
    const wrapped = onDisk(`part_${part}.py`);
    assert.ok(program.endsWith(`if __name__ == "__main__":\n    gadget_link.run("${board}", ${part === "filament" ? "sensors.read" : "read, is_open"})\n`), name);
    assert.equal(program.split("gadget_link.run(").length, 2, `${name} starts its own loop only when it's the program`);
    assert.ok(wrapped.startsWith(`import ${name.slice(0, -3)}\nimport part_sensors\n`) && wrapped.includes("part_sensors.begin(link, mine, ") && wrapped.includes("part_sensors.step(now)"), wrapped);
    assert.equal(/Pin\(|I2C\(|readings\(|ticks/.test(wrapped), false, `part_${part}.py has no pins, no reading and no timing of its own`);
    assert.equal(files.boardPrograms[board], files.boardShared[name], "and the studio's lesson runs the same text");
    assert.equal(files.boardShared[name], program);
    assert.equal(files.boardShared[`part_${part}.py`], wrapped);
    assert.ok(notes.includes(`\`part_${part}.py\``), `docs/circuits.md names part_${part}.py`);
    const given = Object.keys(files.boardFilesFor(files.gadgetProgramWith([part])));
    assert.deepEqual(given.slice(6), files.partFiles[part]);
    assert.ok(given.length <= engine.fileRules.most);
  }
  assert.equal(/gadget_link\.run|part_/.test(onDisk("doorway.py")), false, "the doorway board isn't a gadget");
});
