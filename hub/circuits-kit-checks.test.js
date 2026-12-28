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
  const built = await build({ entryPoints: [new URL(entry, import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: here, jsx: "automatic", jsxImportSource: "preact" });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

const kit = await bundled("./src/circuits/kit-checks.ts");
const programs = await bundled("./src/circuits/kit-code.ts");
const course = await bundled("./src/circuits/lessons.ts");
const lessonRun = await bundled("./src/circuits/lesson-run.ts");
const model = await bundled("./src/circuits/model.ts");
const running = await bundled("./src/circuits/runner.ts");
const loop = await bundled("./src/circuits/run-loop.ts");
const parts = await bundled("./src/circuits/kit.ts");
const engine = await bundled("./src/circuits/pico-engine.ts");
const files = await bundled("./src/circuits/board-files.ts");
const schematic = await bundled("./src/circuits/schematic.ts");
const screens = await bundled("./src/circuits/ui/kit-checks.tsx");
const devices = await bundled("./src/circuits/gadget-devices.ts");
const bootrom = readFileSync(new URL("./circuits/pico/bootrom-b1.bin", import.meta.url));
const firmware = readFileSync(new URL("./circuits/pico/micropython-rp2-pico-v1.29.0.bin", import.meta.url));

/** @type {any} */
let shared = null;
/** @type {any[]} */
const heard = [];

function bootedPico() {
  if (shared !== null) return shared;
  shared = engine.createPico({ bootrom, firmware, emit: (/** @type {any} */ event) => heard.push(event), reportEvery: 16 });
  shared.boot();
  while (shared.state() !== "ready") shared.advance(0.005);
  return shared;
}

/** @param {string} id */
function check(id) {
  const found = kit.kitCheckById(id);
  assert.ok(found, `there is a ${id} check`);
  return found;
}

const quiet = `from machine import Pin
for n in list(range(23)) + [25, 26, 27, 28]:
    Pin(n, Pin.IN)
`;

/**
 * @param {any} start
 * @param {Record<string, string> | null} [more]
 */
function bench(start, more = null) {
  const pico = bootedPico();
  let circuit = start;
  const runner = running.createRunner(circuit);
  let wiring = loop.wiringOf(circuit);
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
  /** @type {Set<number>} */
  const used = new Set();
  /** @type {Set<string>} */
  const lit = new Set();
  /** @type {string[]} */
  const faults = [];
  /** @type {Record<string, any>} */
  const pictures = {};
  const state = { text: "", error: /** @type {string | null} */ (null), frame: runner.frame(), used, lit, faults, pictures };
  let taken = heard.length;
  let started = false;
  let ended = false;
  const drain = () => {
    for (; taken < heard.length; taken += 1) {
      const event = heard[taken];
      if (event.type === "frame") {
        for (const pin of event.pins) {
          pins[pin.gpio] = pin;
          if (started && (pin.mode === "out" || pin.pull !== "none")) used.add(pin.gpio);
        }
        state.text += event.text;
        for (const screen of event.screens ?? []) {
          pictures[screen.id] = screen;
          runner.setScreen(screen.id, screen.lit ? devices.screenPath(screen.bits) : "", screen.level);
        }
      } else if (event.type === "kit") runner.setKit(event.kit);
      else if (event.type === "ended") {
        ended = true;
        if (event.error !== null) state.error = `${event.error.message}\n${event.error.trace}`;
      }
    }
  };
  pico.setKit(parts.kitSettingOf(undefined, null));
  pico.setImu(null);
  pico.setSensors([]);
  pico.setGadgets([]);
  for (let gpio = 0; gpio < 30; gpio += 1) pico.setInput(gpio, null);
  for (let channel = 0; channel < 3; channel += 1) pico.setAdc(channel, 0);
  pico.setFiles(null);
  pico.run(quiet);
  for (let turn = 0; turn < 400 && !ended; turn += 1) {
    pico.advance(0.01);
    drain();
  }
  assert.ok(ended, "the pins are let go of before the next program");
  state.text = "";
  started = true;
  pico.setFiles(more ?? files.boardFilesFor(circuit.code));
  cosim.wire(port, wiring, runner.tick(1 / 60));
  if (circuit.code !== "") pico.run(circuit.code);
  const api = {
    state,
    pico,
    /** @param {number} seconds */
    go(seconds) {
      const step = 1 / 40;
      for (let gone = 0; gone < seconds - 1e-9; gone += step) {
        pico.advance(step);
        drain();
        cosim.before(runner, port);
        const frame = runner.tick(step);
        cosim.after(frame, port, wiring);
        cosim.wire(port, wiring, frame);
        state.frame = frame;
        for (const part of frame.parts) if (part.state === "lit" || part.state === "sounding" || part.state === "spinning") lit.add(part.id);
        for (const fault of frame.faults) if (!faults.includes(`${fault.part} ${fault.kind}`)) faults.push(`${fault.part} ${fault.kind}`);
      }
    },
    /** @param {RegExp} words @param {number} most */
    says(words, most) {
      for (let gone = 0; gone < most && !words.test(state.text); gone += 0.05) api.go(0.05);
      assert.match(state.text, words);
      assert.equal(state.error, null);
    },
    /** @param {any[]} ops */
    edit(ops) {
      const made = model.applyOps(circuit, ops);
      assert.ok("circuit" in made, made.problem);
      circuit = made.circuit;
      runner.setCircuit(circuit);
      wiring = loop.wiringOf(circuit);
      state.text = "";
    },
    /** @param {string} id @param {boolean} down */
    press(id, down) {
      runner.press(id, down);
      api.go(0.2);
    },
    /** @param {string} id */
    part: (id) => state.frame.parts.find((/** @type {any} */ one) => one.id === id),
    /** @param {string} id */
    show: (id) => state.frame.kit?.[id] ?? {},
  };
  return api;
}

const pico = (/** @type {any} */ circuit) => circuit.parts.find((/** @type {any} */ part) => part.kind === "pico");
const alone = (/** @type {any} */ circuit) => ({ ...circuit, parts: [pico(circuit)], wires: [] });

const kitList = [
  ["the bare Pico", "kit-pico"],
  ["the breadboard and jumper wires", "kit-breadboard"],
  ["the joystick", "kit-joystick"],
  ["the 4 by 4 keypad", "kit-keypad"],
  ["the LCD1602", "kit-lcd"],
  ["the servo", "kit-servo"],
  ["the stepper and its driver board", "kit-stepper"],
  ["the RC522 and its fob", "kit-tags"],
  ["the HC-SR04", "kit-distance"],
  ["the kit's motion sensor", "kit-motion"],
  ["the GY-521", "kit-tilt"],
  ["the DHT11", "kit-damp"],
  ["the 8 by 8 matrix", "kit-matrix"],
  ["the one-digit display", "kit-one-digit"],
  ["the four-digit display", "kit-four-digits"],
  ["the bar graph", "kit-bars"],
  ["the shift registers", "kit-shift"],
  ["the relay", "kit-relay"],
  ["the buzzers", "kit-buzzers"],
  ["the buttons", "kit-buttons"],
  ["the slide switches", "kit-switches"],
  ["the potentiometers", "kit-pots"],
  ["the light sensors", "kit-light"],
  ["the temperature sensor", "kit-temperature"],
  ["the transistors", "kit-transistors"],
  ["the diodes", "kit-diodes"],
  ["the capacitors", "kit-capacitors"],
  ["the resistors", "kit-resistors"],
  ["the LEDs", "kit-led"],
  ["the small motor and propeller", "kit-motor"],
  ["the breadboard power board", "kit-power-board"],
  ["the 9 V clip", "kit-battery-clip"],
  ["the Raspberry Pi breakout", "kit-pi-breakout"],
  ["the BME280", "kit-bme280"],
  ["the VEML7700", "kit-veml7700"],
  ["the OLED", "kit-oled"],
  ["the dial boards", "kit-dials"],
  ["the small motion sensor", "kit-small-motion"],
  ["the MOSFET board and the wooden light", "kit-switch-board"],
  ["the buzz motor disc", "kit-buzz-disc"],
  ["the 1.3 inch screens", "kit-pocket-screen"],
];
const wordsOnly = ["kit-relay", "kit-stepper", "kit-motion", "kit-damp", "kit-tags", "kit-matrix", "kit-one-digit", "kit-four-digits", "kit-bars", "kit-shift", "kit-battery-clip", "kit-pi-breakout", "kit-switch-board", "kit-buzz-disc", "kit-pocket-screen"];

const everyWord = (/** @type {any} */ one) => [one.name, one.stand ?? "", ...one.warn, ...one.read, ...one.wiring, one.works, ...one.trouble].join("\n");

test("every part in the kit has one check and there are no others, numbered from the bare Pico down", () => {
  assert.equal(kitList.length, 41);
  assert.deepEqual(kitList.map(([, id]) => id).sort(), kit.kitChecks.map((/** @type {any} */ one) => one.id).sort());
  assert.deepEqual(kit.kitChecks.map((/** @type {any} */ one) => one.number), kitList.map((_, index) => index + 1));
  assert.equal(kit.kitChecks[0].id, "kit-pico");
  assert.deepEqual([...new Set(kit.kitChecks.map((/** @type {any} */ one) => one.group))], kit.kitGroups);
  assert.deepEqual(kit.kitChecks.filter((/** @type {any} */ one) => !one.simulated).map((/** @type {any} */ one) => one.id).sort(), [...wordsOnly].sort());
  assert.equal(kit.kitCheckAfter("kit-pico").id, "kit-breadboard");
  assert.equal(kit.kitCheckAfter("kit-pocket-screen"), null);
  assert.equal(kit.kitCheckById("loop"), null);
});

test("each check says how to wire it and what should happen, its circuit reads, and its code is short with no comments", () => {
  for (const one of kit.kitChecks) {
    const read = model.readCircuit(one.circuit);
    assert.ok("circuit" in read, `${one.id}: ${read.problem}`);
    assert.match(one.id, /^kit-[a-z0-9-]{1,28}$/, one.id);
    assert.ok(one.wiring.length > 0 && one.works.length > 20, one.id);
    assert.doesNotMatch(everyWord(one), /[\u2013\u2014]|https?:|undefined|null/, one.id);
    const code = one.circuit.code;
    assert.equal(code === "", one.id === "kit-power-board", `${one.id}: only the power board's check keeps the Pico out of it`);
    assert.equal(pico(one.circuit) === undefined, one.id === "kit-power-board", one.id);
    assert.doesNotMatch(code, /#(?!D"\))/, `${one.id}'s code has no comments`);
    assert.ok(code.split("\n").length <= 90, `${one.id}: ${code.split("\n").length} lines`);
    assert.doesNotMatch(code, /ssid|password|ifconfig|\bstatus\(|config\(/i, `${one.id} prints nothing about the network but yes or no`);
  }
  assert.equal(kit.runWords.includes("Run on my Pico"), true, "it names the one button that sends code to a board");
  assert.match(kit.whichPico, /original Pico, and yours has Wi-Fi and may be a Pico 2 W/, "true of either of his boards");
});

test("a part that needs 5 V, gives 5 V or mustn't have it says so first", () => {
  const warns = (/** @type {string} */ id) => check(id).warn.join(" ");
  assert.match(warns("kit-distance"), /needs 5 V.*Echo pin answers at 5 V.*two resistors.*never leave them out/);
  assert.match(check("kit-distance").wiring.join(" "), /Echo through a 1 kilohm resistor to GP15 \(pin 20\)\. A 2 kilohm resistor from GP15 \(pin 20\) to any GND pin/);
  for (const id of ["kit-motion", "kit-lcd", "kit-servo", "kit-stepper", "kit-relay", "kit-motor", "kit-buzzers", "kit-switch-board"]) assert.match(warns(id), /5 V/, id);
  assert.match(warns("kit-power-board"), /Keep the Pico away.*7 to 12 V/);
  assert.match(warns("kit-power-board"), /ever touch a Pico pin, 3V3 or VBUS/);
  assert.match(warns("kit-battery-clip"), /No battery.*9 V on any Pico pin kills it/);
  assert.match(warns("kit-tags"), /^3\.3 V ONLY\. 5 V kills it/);
  assert.match(warns("kit-dials"), /3\.3 V only/);
  assert.match(warns("kit-buzz-disc"), /Never straight off a Pico pin.*3\.3 V, not 5 V/);
  assert.match(warns("kit-motor"), /Never straight off a Pico pin/);
  assert.match(warns("kit-relay"), /^NO MAINS, EVER\. Leave the relay's switch side empty/);
  assert.match(warns("kit-pi-breakout"), /full-size Raspberry Pi, not a Pico/);
  for (const id of ["kit-motor", "kit-buzz-disc", "kit-buzzers", "kit-relay"]) assert.match(check(id).wiring.join(" "), /to the transistor's base.*A diode across it/, id);
  for (const one of kit.kitChecks) if (one.wiring.some((/** @type {string} */ line) => line.includes("VBUS"))) assert.ok(one.warn.length > 0, `${one.id} uses 5 V, so it warns`);
  for (const one of kit.kitChecks) if (/\bmains\b/i.test(everyWord(one))) assert.match(everyWord(one), /NO MAINS, EVER|nothing with a mains plug belongs here/, one.id);
});

test("where a pin order isn't known the check says to read it off the part", () => {
  for (const id of ["kit-transistors", "kit-temperature", "kit-relay", "kit-motion", "kit-tilt", "kit-damp", "kit-tags", "kit-lcd", "kit-matrix", "kit-one-digit", "kit-four-digits", "kit-shift", "kit-bme280", "kit-veml7700", "kit-oled", "kit-dials", "kit-small-motion", "kit-switch-board", "kit-stepper", "kit-power-board"]) assert.match(check(id).read.join(" "), /names|[Rr]ead the number|printed|the number on|on the side/, id);
  assert.match(check("kit-transistors").read.join(" "), /never guess/);
});

/**
 * @param {any} circuit
 * @returns {string[]}
 */
function wiredPins(circuit) {
  const parent = new Map();
  const net = (/** @type {string} */ strip) => {
    let top = strip;
    while (parent.has(top)) top = parent.get(top);
    return top;
  };
  for (const wire of circuit.wires) {
    const [a, b] = [net(model.stripOf(wire.from)), net(model.stripOf(wire.to))];
    if (a !== b) parent.set(a, b);
  }
  const busy = new Set(circuit.parts.filter((/** @type {any} */ part) => part.kind !== "pico").flatMap((/** @type {any} */ part) => part.at).map((/** @type {string} */ hole) => net(model.stripOf(hole))));
  const joined = new Set(circuit.wires.map((/** @type {any} */ wire) => net(model.stripOf(wire.from))));
  const lone = circuit.parts.length === 1;
  return [...new Set(model.picoPins.filter((/** @type {any} */ _, /** @type {number} */ index) => (lone ? joined : busy).has(net(model.stripOf(pico(circuit).at[index])))).map((/** @type {any} */ pin) => (pin.role === "gnd" ? "GND" : pin.name)))].sort();
}

test("5 V and 3.3 V never share a rail, in one check or from one check to the next", () => {
  /** @type {Record<string, Set<string>>} */
  const rails = { VBUS: new Set(), "3V3(OUT)": new Set() };
  for (const one of kit.kitChecks) {
    if (pico(one.circuit) === undefined) continue;
    for (const name of Object.keys(rails)) {
      const hole = pico(one.circuit).at[model.picoPins.findIndex((/** @type {any} */ pin) => pin.name === name)];
      const reached = new Set([model.stripOf(hole)]);
      for (let before = 0; before !== reached.size; ) {
        before = reached.size;
        for (const wire of one.circuit.wires) {
          const ends = [model.stripOf(wire.from), model.stripOf(wire.to)];
          if (ends.some((end) => reached.has(end))) for (const end of ends) reached.add(end);
        }
      }
      for (const strip of reached) if (/^[tb][pn]$/.test(strip)) rails[name].add(strip);
    }
  }
  assert.deepEqual([...rails.VBUS], ["tp"]);
  assert.deepEqual([...rails["3V3(OUT)"]], ["bp"]);
  assert.match(kit.clearFirst, /^First unplug the Pico's USB lead and take off every wire from the last check, the rails too\./);
});

test("the three checks that could hurt a part say how not to", () => {
  const tilt = check("kit-tilt").trouble.join(" ");
  assert.match(tilt, /Unplug the Pico\. Take SDA and SCL off it, take VCC's wire right off 3V3\(OUT\), and only then run VCC to VBUS\. Plug in and measure those two pins against GND with a meter\. Unplug, and join them again only if both read 3\.4 V or less/);
  assert.match(check("kit-motion").warn.join(" "), /measure OUT against GND before it goes on GP14/);
  assert.match(check("kit-motor").read.join(" "), /collector current of 500 mA or more/);
  assert.match(check("kit-motor").trouble.join(" "), /too hot to touch: unplug it at once/);
  assert.match(check("kit-buzzers").trouble.join(" "), /leave the 100 ohm resistor out for that one\. Never for an open one/);
  assert.match(check("kit-power-board").warn.join(" "), /plus in the middle/);
  const lamp = check("kit-switch-board").wiring.join(" ");
  assert.match(lamp, /cut its lead.*USB charger.*meter.*red probe is on plus/);
  assert.doesNotMatch(everyWord(check("kit-switch-board")), /lesson 21/);
  for (const one of kit.kitChecks) for (const line of one.wiring) assert.doesNotMatch(line, /(?<!can't )\btouch/i, `${one.id}: touching is done with the Pico running, so it isn't wiring`);
});

test("nothing live is held or poked: the relay's signal wire, the light's cut lead and the power board are moved with the power off, the backlight has its resistor and a three-legged sensor its way round", () => {
  assert.match(check("kit-relay").works, /With a small board, unplugged, join its signal pin to GND, then plug in and listen\. Unplug, move that wire to 3V3\(OUT\) \(pin 36\), and plug in again/);
  assert.doesNotMatch(check("kit-relay").works, /touch/i);
  assert.match(check("kit-switch-board").wiring.join(" "), /each of the plug end's two bare wires in a lever connector of its own, so they can't touch\. Only then plug it into a USB charger/);
  assert.match(check("kit-power-board").works, /take the battery off its clip and lift the power board out/);
  assert.ok(check("kit-lcd").wiring.some((/** @type {string} */ line) => line.startsWith("A through a 220 ohm resistor to VBUS (pin 40).")));
  assert.match(check("kit-temperature").read.join(" "), /With the flat face towards you and the legs pointing down, from the left: supply, output, ground\./);
  assert.match(kit.clearFirst, /on these checks' boards 5 V is the bottom one and 3\.3 V the top one, but some starters differ\.$/);
});

test("a part is checked on the pin its gadget uses: the buzz disc on the pad's, the light on the room box's", () => {
  const onDisk = (/** @type {string} */ name) => readFileSync(new URL(`./circuits/boards/${name}`, import.meta.url), "utf8");
  for (const [id, file, name] of [["kit-buzz-disc", "part_buzz.py", "PIN"], ["kit-switch-board", "part_light.py", "SIGNAL"]]) {
    const gpio = Number(new RegExp(`^${name} = (\\d+)$`, "m").exec(onDisk(file))?.[1]);
    assert.ok(check(id).wiring.join(" ").includes(`GP${gpio} (pin `), `${id} is wired to GP${gpio}`);
    assert.match(check(id).circuit.code, new RegExp(`Pin\\(${gpio}\\b`), id);
  }
});

test("the words and the studio's board name the same Pico pins", () => {
  let compared = 0;
  for (const one of kit.kitChecks) {
    if (!one.simulated || pico(one.circuit) === undefined || one.id === "kit-pico") continue;
    compared += 1;
    const said = [...new Set([...one.wiring.join(" ").matchAll(/GP\d+|3V3\(OUT\)|VBUS|any GND pin/g)].map(([name]) => (name === "any GND pin" ? "GND" : name)))].sort();
    assert.deepEqual(said, wiredPins(one.circuit), one.id);
  }
  assert.equal(compared, 24);
});

/** @param {any} one @returns {Set<number>} */
function pinsSaid(one) {
  const said = new Set([...one.wiring.join(" ").matchAll(/GP(\d+)/g)].map(([, n]) => Number(n)));
  for (const [, from, to] of one.wiring.join(" ").matchAll(/to GP(\d+) to GP(\d+), in order/g)) for (let n = Number(from); n <= Number(to); n += 1) said.add(n);
  return said;
}

/** @type {Record<string, RegExp>} */
const unwired = {
  "kit-pico": /Wi-Fi joined: no, this Pico has no Wi-Fi\r\nchip 25\.\d\r\n/,
  "kit-breadboard": /^not joined\r\n$/,
  "kit-led": /the LED should follow\r\non\r\noff\r\n/,
  "kit-resistors": /GP26 is at 0 V: no 10k in yet/,
  "kit-temperature": /nothing sensible on GP26: check both legs/,
  "kit-capacitors": /GP26 never filled: check the 10k/,
  "kit-diodes": /nothing passes: check both legs/,
  "kit-transistors": /^no transistor found: one leg each to GP13, GP14 and GP15/,
  "kit-distance": /no answer: check VCC on VBUS/,
  "kit-tilt": /nothing answers: check power, GND, SDA on GP4 and SCL on GP5/,
  "kit-damp": /no answer: check 3V3, GND and the data wire on GP14/,
  "kit-tags": /the reader doesn't answer: check 3V3, GND and all five wires/,
  "kit-shift": /sent 10110010, got 11111111: check the wires/,
  "kit-battery-clip": /^not joined\r\n$/,
  "kit-pi-breakout": /^not joined\r\n$/,
  "kit-bme280": /nothing answers: check power/,
  "kit-veml7700": /nothing answers: check power/,
  "kit-oled": /nothing answers: check power/,
  "kit-dials": /nothing answers: check power/,
  "kit-relay": /Listen for a click each time\r\non\r\noff/,
  "kit-stepper": /a quarter turn\r\nand back/,
  "kit-motion": /Wave at it, then keep still\r\nstill/,
  "kit-matrix": /rows high - 64 dots, one at a time/,
  "kit-one-digit": /common cathode displays\r\ndigit 1\r\na, top/,
  "kit-four-digits": /common cathode displays\r\ndigit 1\r\na, top/,
  "kit-bars": /bar on GP0\r\nbar on GP1/,
  "kit-switch-board": /brighter\r\ndimmer/,
  "kit-buzz-disc": /buzz\r\nbuzz/,
  "kit-pocket-screen": /Four stripes: red, green, blue, white\r\nNow push the stick/,
};

test("with nothing wired, every check's code runs on real MicroPython, says something useful, and drives only the pins its words name", () => {
  for (const one of kit.kitChecks) {
    if (one.circuit.code === "") continue;
    const b = bench(alone(one.circuit));
    b.go(one.id === "kit-capacitors" ? 16 : one.id === "kit-stepper" ? 4.5 : 3.6);
    assert.equal(b.state.error, null, one.id);
    assert.ok(b.state.text.trim() !== "", `${one.id} says something`);
    if (unwired[one.id] !== undefined) assert.match(b.state.text, /** @type {RegExp} */ (unwired[one.id]), one.id);
    for (const gpio of b.state.used) assert.ok(gpio === 25 || pinsSaid(one).has(gpio) || (one.id === "kit-pocket-screen" && gpio < 22), `${one.id} drives GP${gpio}, which its wiring doesn't name`);
    if (/^kit-(matrix|bars|one-digit|four-digits|stepper|shift)$/.test(one.id)) assert.ok(b.state.used.size >= 3, `${one.id}: ${[...b.state.used]}`);
    if (one.id === "kit-tags") assert.deepEqual([...b.state.used].sort(), [17, 20], "chip select and reset, the other three being the chip's own SPI");
  }
});

test("every pin a check's words name is in its code", () => {
  for (const one of kit.kitChecks) {
    const numbers = new Set([...one.circuit.code.matchAll(/\b\d+\b/g)].map(([n]) => Number(n)));
    if (["kit-matrix", "kit-bars", "kit-one-digit", "kit-four-digits"].includes(one.id)) continue;
    for (const gpio of pinsSaid(one)) assert.ok(numbers.has(gpio), `${one.id}: GP${gpio} isn't in the code`);
  }
  assert.deepEqual([...pinsSaid(check("kit-matrix"))].sort((a, b) => a - b), Array.from({ length: 16 }, (_, n) => n));
  assert.deepEqual([...pinsSaid(check("kit-bars"))].sort((a, b) => a - b), Array.from({ length: 10 }, (_, n) => n));
});

test("the bare Pico blinks its own light, says yes when its Wi-Fi is joined and nothing more about it, and works out its temperature as both chips' sheets do", () => {
  const joined = "STA_IF = 0\nclass WLAN:\n    def __init__(self, which):\n        pass\n    def isconnected(self):\n        return True\n    def config(self, name):\n        raise RuntimeError\n    ifconfig = config\n";
  const b = bench(check("kit-pico").circuit, { "network.py": joined });
  b.go(4.2);
  assert.equal(b.state.error, null);
  assert.match(b.state.text, /^Wi-Fi joined: yes\r\n(chip 25\.\d\r\n){4,5}$/);
  assert.ok(b.state.used.has(25));
  assert.equal(files.boardFilesFor(check("kit-pico").circuit.code), null, "Play needs none of the boards' stand-ins, so the first check starts at once");
  assert.match(check("kit-pico").circuit.code, /ADC\(ADC\.CORE_TEMP\)/, "the name works on both chips, whatever the channel's number");
  assert.match(check("kit-pico").works, /reads warmer than the room/);
});

test("the breadboard check says joined in one column and not joined when a wire moves", () => {
  const b = bench(check("kit-breadboard").circuit);
  b.says(/^joined\r\n$/, 2);
  b.edit([{ op: "disconnect", id: "w2" }, { op: "connect", from: "b18", to: "d31" }]);
  b.says(/^not joined\r\n$/, 1);
});

test("LEDs, resistors, buttons, switches, pots and light sensors do what their checks say", () => {
  const led = bench(check("kit-led").circuit);
  led.says(/on\r\noff\r\non/, 5);
  assert.ok(led.state.lit.has("led1"));
  assert.deepEqual(led.state.faults, []);

  const ohms = bench(check("kit-resistors").circuit);
  ohms.says(/ohms 47\d\d|ohms 46[5-9]\d/, 3);
  ohms.edit([{ op: "set", id: "r2", value: 330 }]);
  ohms.says(/ohms 3[23]\d\r/, 3);
  ohms.edit([{ op: "remove", id: "r2" }]);
  ohms.says(/GP26 is at 3\.3 V: nothing joins it to GND, or it is over 300k/, 3);

  const button = bench(check("kit-buttons").circuit);
  button.go(0.5);
  button.press("btn1", true);
  button.press("btn1", false);
  assert.equal(button.state.text, "Press the button\r\npressed\r\nlet go\r\n");

  const slide = bench(check("kit-switches").circuit);
  slide.go(0.5);
  const first = slide.state.text;
  assert.match(first, /(away from|towards) the GND leg\r\n$/);
  slide.edit([{ op: "set", id: "sw1", set: 1 }]);
  slide.go(0.4);
  slide.edit([{ op: "set", id: "sw1", set: 0 }]);
  slide.says(/towards the GND leg|away from the GND leg/, 1);

  const knob = bench(check("kit-pots").circuit);
  knob.says(/knob 50\r/, 2);
  knob.edit([{ op: "set", id: "pot1", set: 1 }]);
  knob.says(/knob 100\r/, 2);
  knob.edit([{ op: "set", id: "pot1", set: 0 }]);
  knob.says(/knob 0\r/, 2);

  const light = bench(check("kit-light").circuit);
  light.edit([{ op: "set", id: "ldr1", set: 0.9 }]);
  light.says(/light [89]\d\r/, 2);
  light.edit([{ op: "set", id: "ldr1", set: 0.1 }]);
  light.says(/light \d\r/, 2);
});

test("the temperature check reads the usual bead by its own formula, and climbs when it's warmed", () => {
  const b = bench(check("kit-temperature").circuit);
  b.says(/temperature 25\.0\r/, 3);
  b.edit([{ op: "set", id: "r2", value: 6530 }]);
  b.says(/temperature 3[45]\.\d\r/, 3);
  const three = check("kit-temperature").circuit;
  for (const [kind, ohms, degrees] of [["LM35", 147_000, 21], ["TMP36", 36_500, 21]]) {
    const c = bench({ ...three, code: three.code.replace('KIND = "bead"', `KIND = "${kind}"`) });
    c.edit([{ op: "set", id: "r2", value: ohms }]);
    c.go(2.5);
    const last = /temperature ([\d.]+)\r\n$/.exec(c.state.text);
    assert.ok(last !== null && Math.abs(Number(last[1]) - Number(degrees)) < 0.5, `${kind}: ${c.state.text}`);
  }
});

test("a capacitor is timed to within a tenth, and a diode's band and a transistor's base are found whichever way they're in", () => {
  const cap = bench(check("kit-capacitors").circuit);
  cap.says(/uF (9\d|10\d)(\.\d+)?\r/, 8);
  cap.edit([{ op: "set", id: "c1", value: 0.000047 }]);
  cap.says(/uF (4[2-9]|5[0-2])(\.\d+)?\r/, 12);
  assert.deepEqual(cap.state.faults, []);

  const diode = bench(check("kit-diodes").circuit);
  diode.says(/^works: the band is at GP15\r/, 3);
  diode.edit([{ op: "remove", id: "d1" }, { op: "add", kind: "diode", at: ["c34", "c30"] }]);
  diode.says(/works: the band is at GP14\r/, 4);

  const npn = bench(check("kit-transistors").circuit);
  npn.says(/^NPN, and its base is on GP14\r/, 4);
  npn.edit([{ op: "remove", id: "q1" }, { op: "add", kind: "npn", at: ["c32", "c31", "c30"] }]);
  npn.says(/NPN, and its base is on GP14\r\n(NPN, and its base is on GP14\r\n)+/, 8);
  npn.edit([{ op: "remove", id: "q1" }, { op: "add", kind: "diode", at: ["c30", "c32"] }, { op: "add", kind: "diode", at: ["d31", "d32"] }]);
  npn.says(/PNP, and its base is on GP15\r/, 6);
});

test("the buzzer sounds, the motor spins and the servo turns, with nothing over its limit", () => {
  const buzz = bench(check("kit-buzzers").circuit);
  buzz.says(/steady: .*\r\na tone: .*\r\nquiet\r/, 5);
  assert.ok(buzz.state.lit.has("bz1"));
  assert.deepEqual(buzz.state.faults, []);
  const motor = bench(check("kit-motor").circuit);
  motor.says(/speeding up\r\nfull speed\r\nstopping\r/, 5);
  assert.ok(motor.state.lit.has("mot1"));
  assert.deepEqual(motor.state.faults, []);
  const servo = bench(check("kit-servo").circuit);
  servo.says(/horn at 0\r\nhorn at 90\r\nhorn at 180\r/, 5);
  servo.go(0.6);
  assert.equal(servo.show("srv1").angle, 180);
  assert.deepEqual(servo.state.faults, []);
});

test("the distance, motion and tilt checks follow what's in front of the sensor", () => {
  const far = bench(check("kit-distance").circuit);
  far.says(/distance (19\.\d|20\.\d)\r/, 3);
  far.edit([{ op: "set", id: "dist1", value: 150 }]);
  far.says(/distance (149\.\d|150\.\d)\r/, 3);
  far.edit([{ op: "set", id: "dist1", value: 400 }]);
  far.says(/nothing in range\r/, 3);
  assert.deepEqual(far.state.faults, []);

  const tilt = bench(check("kit-tilt").circuit);
  tilt.says(/^answers at 0x68\r\nx 0\.0 {2}y 0\.0 {2}z 1\.0\r/, 3);
  assert.doesNotMatch(tilt.state.text, /-0\.0/);

  const wave = bench(check("kit-small-motion").circuit);
  wave.go(0.6);
  wave.edit([{ op: "set", id: "pir1", set: 1 }]);
  wave.go(0.4);
  assert.equal(wave.state.text, "movement\r\n");
  wave.edit([{ op: "set", id: "pir1", set: 0 }]);
  wave.says(/^still\r\n$/, 1);
});

test("the joystick, all sixteen keys of the keypad and the two-line screen pass their checks", () => {
  const stick = bench(check("kit-joystick").circuit);
  stick.says(/across 50 up 50/, 2);
  stick.edit([{ op: "set", id: "joy1", set: 1, value: 0 }]);
  stick.says(/across (99|100) up 0 /, 2);
  stick.press("joy1", true);
  stick.says(/pressed/, 2);

  const pad = bench(check("kit-keypad").circuit);
  pad.go(0.4);
  const names = [..."123A456B789C*0#D"];
  names.forEach((name, key) => {
    pad.state.text = "";
    pad.press(`kp1.${key + 1}`, true);
    pad.press(`kp1.${key + 1}`, false);
    assert.equal(pad.state.text, `key ${name} and that's ${key + 1} of 16\r\n`);
  });

  const lcd = bench(check("kit-lcd").circuit);
  lcd.says(/^The screen should say Circuit studio/, 2);
  lcd.go(2.5);
  assert.equal(lcd.show("lcd1").lcd.rows[0], "Circuit studio  ");
  assert.match(lcd.show("lcd1").lcd.rows[1], /^count [12]/);
  assert.deepEqual(lcd.state.faults, []);
});

test("the gadgets' four I2C parts are found, read and answered", () => {
  const air = bench(check("kit-bme280").circuit);
  air.says(/^answers at 0x77\r\n[\s\S]*temp 21\.0 C {2}humidity 45 % {2}pressure 1013\.0 hPa/, 4);
  const lux = bench(check("kit-veml7700").circuit);
  lux.says(/^answers at 0x10\r\nlight 1[67]\d lux/, 4);
  const oled = bench(check("kit-oled").circuit);
  oled.says(/^answers at 0x3c\r\ncount 0\r/, 4);
  assert.ok(oled.state.pictures.oled1?.lit);
  const dial = bench(check("kit-dials").circuit);
  dial.says(/^answers at 0x30\r\n/, 3);
  dial.pico.moveDial({ id: "dial1", turn: 3 });
  dial.says(/turned right to 3\r/, 1);
  dial.pico.moveDial({ id: "dial1", press: "click" });
  dial.says(/click\r/, 1);
});

test("the power board's stand-in lights an LED with no Pico anywhere near it", () => {
  const { circuit } = check("kit-power-board");
  const runner = running.createRunner(circuit);
  for (let turn = 0; turn < 30; turn += 1) runner.tick(1 / 60);
  assert.equal(runner.frame().parts.find((/** @type {any} */ one) => one.id === "led1").state, "lit");
  assert.deepEqual(runner.frame().faults, []);
});

const pretendRegister = `IN = 0
OUT = 1
PULL_UP = 1
levels = {}
stages = [0] * 8
class Pin:
    IN = 0
    OUT = 1
    PULL_UP = 1
    def __init__(self, n, mode=0, pull=None, value=0):
        self.n = n
        levels[n] = value
    def value(self, to=None):
        if to is None:
            return stages[7]
        levels[self.n] = to
    def on(self):
        levels[self.n] = 1
        if self.n == 11:
            stages.insert(0, levels[10])
            stages.pop()
    def off(self):
        levels[self.n] = 0
`;

const pretendReader = `levels = {}
clock = [0]
class Pin:
    IN = 0
    OUT = 1
    def __init__(self, n, mode=0, pull=None, value=0):
        self.n = n
    def on(self):
        pass
    def off(self):
        pass
class SPI:
    def __init__(self, which, **more):
        self.kept = {}
        self.asked = 0
        self.wakes = 0
    def write(self, data):
        first = data[0]
        if first & 0x80:
            self.asked = first >> 1 & 0x3F
        else:
            register = first >> 1
            self.kept[register] = data[1]
            if register == 0x0D and data[1] == 0x87:
                self.wakes += 1
    def read(self, count):
        if self.asked == 0x37:
            return b"\\x92"
        if self.asked == 0x04 and self.kept.get(0x09) == 0x52 and self.kept.get(0x01) == 0x0C and self.kept.get(0x14) == 0x83:
            return b"\\x20" if 4 < self.wakes < 14 and self.wakes % 2 else b"\\x00"
        return b"\\x00"
`;

test("the shift register's check reads its eight bits back, and the tag reader's says when a tag comes and goes but never its number", () => {
  const shift = bench(alone(check("kit-shift").circuit), { "machine.py": pretendRegister });
  shift.says(/^works: all eight stages gave their bit back\r\nworks: all eight/, 3);
  const tags = bench(alone(check("kit-tags").circuit), { "machine.py": pretendReader });
  tags.go(6);
  assert.equal(tags.state.error, null);
  assert.equal(tags.state.text, "the reader answers: hold the fob on it\r\na tag is on it\r\nthe tag is gone\r\n");
});

test("the pocket screen's check counts each of its nine buttons once", () => {
  const b = bench(check("kit-pocket-screen").circuit);
  b.says(/Now push the stick/, 3);
  [2, 18, 16, 20, 3, 15, 17, 19, 21].forEach((gpio, index) => {
    b.state.text = "";
    b.pico.setInput(gpio, 0);
    b.go(0.15);
    b.pico.setInput(gpio, null);
    b.go(0.1);
    assert.match(b.state.text, new RegExp(`^\\w+ works, and that's ${index + 1} of 9\\r\\n$`));
  });
});

test("a check opens as a working copy like a lesson does, and is never finished by running it", () => {
  for (const one of kit.kitChecks) {
    const lesson = course.lessonById(one.id);
    assert.equal(lesson.title, one.name);
    assert.equal(lesson.board, one.circuit.board, one.id);
    const kept = JSON.parse(JSON.stringify(lessonRun.toLessonKept(lesson, 0, lesson.start)));
    assert.deepEqual(lessonRun.fromLessonKept(kept), { v: 1, lesson: one.id, reached: 0, circuit: lesson.start }, one.id);
    assert.equal(course.stepNow(lesson, { circuit: lesson.start, frame: null, running: true, events: [], pico: null }, 0), 0);
  }
  assert.equal(course.lessons.some((/** @type {any} */ lesson) => lesson.id.startsWith("kit-")), false, "the checks aren't in the lessons' own list");
  assert.equal(course.lessonById("kit-nothing"), null);
});

test("every lesson and every check can be ticked at once, and a tick taken off while the last save is on its way stays off", () => {
  const all = [...course.lessons, ...kit.kitChecks].map((/** @type {any} */ one) => one.id);
  assert.ok(all.length <= lessonRun.doneMost);
  assert.deepEqual(lessonRun.readDone(all), all);
  const store = readFileSync(new URL("../api/src/modules/circuits/store.ts", import.meta.url), "utf8");
  assert.equal(Number(/export const mostLessons = (\d+);/.exec(store)?.[1]), lessonRun.doneMost, "the hub keeps as many as the page does");
  assert.ok(JSON.stringify({ done: all }).length < 4096, "and they fit in one request");
  assert.deepEqual(lessonRun.doneFrom(["loop", "kit-led"], { "kit-led": false }), ["loop"]);
  assert.equal(lessonRun.doneFrom(Array.from({ length: lessonRun.doneMost }, (_, at) => `kit-${at}`), { ohm: true }).length, lessonRun.doneMost, "a list too long for the hub would be refused whole, every tick with it");
  assert.deepEqual(lessonRun.doneFrom(["loop"], { "kit-led": true }), ["loop", "kit-led"]);
  assert.deepEqual(lessonRun.doneFrom(["loop", "ohm"], { loop: true }), ["loop", "ohm"], "one the hub already had is kept");
  assert.deepEqual(lessonRun.doneLeft({ loop: true, "kit-led": false }, { loop: true, "kit-led": true }), { "kit-led": false }, "what he changed since it was sent is still to send");
  assert.deepEqual([lessonRun.sameDone(["a", "b"], ["b", "a"]), lessonRun.sameDone(["a"], ["a", "b"]), lessonRun.sameDone([], [])], [true, false, true]);
  assert.deepEqual(lessonRun.readChanges({ loop: true, "kit-led": false, "Not An Id": true, ohm: "yes" }), { loop: true, "kit-led": false });
  assert.deepEqual([lessonRun.readChanges(null), lessonRun.readChanges(["loop"]), lessonRun.readChanges("loop")], [null, null, null]);
});

test("each check's diagram fits a 412 px phone with words big enough to read", () => {
  for (const one of kit.kitChecks) {
    const plan = schematic.layoutSchematic(one.circuit);
    const k = Math.min(1, (412 - 16) / plan.width, (700 - 16) / plan.height);
    /** @type {number[]} */
    const sizes = [];
    /** @param {any} node */
    const walk = (node) => {
      if (node.tag === "text" && !["B", "C", "E", "G", "D", "S", "M", "5 V"].includes(String(node.text))) sizes.push(Number(node.attrs["font-size"]));
      node.kids.forEach(walk);
    };
    plan.nodes.forEach(walk);
    if (sizes.length > 0) assert.ok(Math.min(...sizes) * k >= 11, `${one.id}: ${plan.width} wide, smallest words ${(Math.min(...sizes) * k).toFixed(1)} px`);
  }
});

/** @param {any} node @returns {string} */
function textOf(node) {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return `${node} `;
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (typeof node.type === "function" && !/Sheet|Icon/.test(node.type.name)) return textOf(node.type(node.props));
  return textOf(node.props?.children);
}

test("a check's page puts the warning before the wiring, says when the studio can't do it, and offers the code only where there is some", () => {
  const nothing = () => undefined;
  const page = (/** @type {string} */ id, ticked = false) => textOf(screens.KitCheckSheet({ check: check(id), ticked, note: null, onTick: nothing, onClose: nothing, onBoard: nothing, onCode: nothing }));
  const tags = page("kit-tags");
  for (const one of kit.kitChecks) assert.ok(page(one.id).startsWith(kit.clearFirst), `${one.id} opens with taking off the last check's wires`);
  assert.ok(tags.indexOf("3.3 V ONLY") >= 0 && tags.indexOf("3.3 V ONLY") < tags.indexOf("Read it off the part") && tags.indexOf("Read it off the part") < tags.indexOf("Wiring, with the Pico unplugged"), tags);
  assert.ok(tags.includes(kit.notHere) && tags.includes(kit.runWords) && tags.includes("Go to the code") && tags.includes("It works"));
  assert.ok(page("kit-led").includes(kit.onBoard) && !page("kit-led").includes(kit.notHere) && !page("kit-led").includes("Mind this"));
  assert.ok(page("kit-temperature").includes("stands in for it"));
  const board = page("kit-power-board");
  assert.ok(!board.includes("Go to the code") && !board.includes(kit.runWords) && board.includes("See the board"));
  assert.equal(screens.tickedOf(["loop", "kit-led", "kit-pico", "kit-nothing"]), 2);
  const list = textOf(screens.KitChecksSheet({ done: ["kit-pico"], current: null, note: null, onClose: nothing, onOpen: nothing, onAgain: nothing, onLeave: nothing }));
  assert.match(list, /Next to check {1,2}The breadboard and jumper wires/);
  assert.match(list, /1 of 41 ticked\./);
  assert.ok(list.includes(kit.whichPico));
  for (const one of kit.kitChecks) assert.ok(list.includes(one.name), one.name);
});

test("a starter whose code changes under a check is caught instead of quietly losing its first lines", () => {
  assert.throws(() => programs.swapped("a = 1\n", "b = 1\n", "c"), /no longer has/);
  assert.throws(() => programs.swapped("a\na\n", "a\n", "c"), /no longer has/);
  assert.equal(programs.swapped("a\nb\n", "a\n", "$&\n"), "$&\nb\n");
});
