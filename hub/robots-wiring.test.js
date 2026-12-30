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

const { starters } = await bundled("./src/robots/starters.ts");
const model = await bundled("./src/robots/model.ts");
const pins = await bundled("./src/robots/pins.ts");
const real = await bundled("./src/robots/real.ts");
const bridge = await bundled("./src/robots/pico-bridge.ts");
const brain = await bundled("./src/robots/brain.ts");
const { wiredUp } = await bundled("./src/robots/circuit.ts");
const opening = await bundled("./src/robots/open-wiring.ts");
const circuits = await bundled("./src/circuits/model.ts");
const engine = await bundled("./src/circuits/pico-engine.ts");
const running = await bundled("./src/circuits/runner.ts");
const loop = await bundled("./src/circuits/run-loop.ts");
const geometry = await bundled("./src/circuits/geometry.ts");
const bootrom = readFileSync(new URL("./circuits/pico/bootrom-b1.bin", import.meta.url));
const firmware = readFileSync(new URL("./circuits/pico/micropython-rp2-pico-v1.29.0.bin", import.meta.url));

const copy = (/** @type {any} */ value) => JSON.parse(JSON.stringify(value));
const sizes = { tilt: [21, 3, 16], distance: [20, 15, 45], touch: [13, 6, 6] };

/**
 * @param {any} start
 * @param {("tilt" | "distance" | "touch")[]} kinds
 */
function sensing(start, kinds) {
  const robot = copy(start);
  kinds.forEach((kind, at) => {
    robot.parts.push({ id: `s${at}`, kind, at: [0, 40 + at, 0], size: sizes[kind], axis: "y", grams: null, ref: null });
    robot.joints.push({ id: `js${at}`, a: "body", b: `s${at}`, at: [0, 30, 0], axis: "z", kind: "fixed", motor: null, min: 0, max: 0 });
  });
  return robot;
}

/** @param {("sg90" | "mg90s" | "fs90r" | "tt")[]} motors */
function driven(motors) {
  /** @type {any} */
  const robot = { v: 1, parts: [{ id: "body", kind: "plate", at: [0, 0, 0], size: [90, 6, 60], axis: "y", grams: null, ref: null }], joints: [], brain: null };
  motors.forEach((motor, at) => {
    const spins = motor === "fs90r" || motor === "tt";
    robot.parts.push({ id: `m${at}`, kind: "beam", at: [at * 10, -20, 0], size: [8, 30, 8], axis: "y", grams: null, ref: null });
    robot.joints.push({ id: `j${at}`, a: "body", b: `m${at}`, at: [at * 10, 0, 0], axis: "z", kind: spins ? "spin" : "servo", motor, min: spins ? 0 : -60, max: spins ? 0 : 60 });
  });
  robot.brain = model.stillBrain(robot);
  return robot;
}

/** @param {any} robot @param {number} [amp] */
function swinging(robot, amp = 0.7) {
  return { ...robot, brain: { kind: "pattern", hz: 0.8, waves: model.motorJoints(robot).map((/** @type {any} */ _joint, /** @type {number} */ at) => ({ amp, phase: at * 1.3, mid: 0.1 })) } };
}

const legs = starters[0].robot;
const everySensor = /** @type {("tilt" | "distance" | "touch")[]} */ (["tilt", "distance", "touch", "touch", "touch", "touch", "tilt", "distance"]);
const mixes = [
  ...starters.map((/** @type {any} */ one) => one.robot),
  sensing(legs, everySensor),
  sensing(driven(Array(12).fill("sg90")), ["tilt", "tilt", "tilt", "touch", "touch"]),
  sensing(driven(["tt", "sg90", "tt", "fs90r", "mg90s"]), ["distance", "distance", "touch"]),
  sensing(driven(Array(12).fill("tt")), ["tilt", "distance"]),
  sensing(driven([]), ["touch", "touch", "touch", "touch", "touch"]),
  sensing(starters[1].robot, Array(26).fill("touch")),
  sensing(driven(Array(5).fill("sg90")), ["tilt", "distance", "distance", "distance", "distance"]),
  sensing(driven(Array(7).fill("sg90")), ["touch", "touch", "touch", "touch", "distance", "distance", "tilt"]),
  sensing(driven(Array(2).fill("sg90")), Array(6).fill("distance")),
  sensing(legs, ["tilt", "tilt", "distance", "distance", "touch"]),
  sensing(driven([]), ["tilt", "tilt", "tilt", "tilt", "touch"]),
  sensing(driven(Array(3).fill("fs90r")), ["distance", "tilt", "tilt", "tilt", "distance"]),
];

test("a robot with one of each sensor keeps the pins it always had", () => {
  const plan = pins.pinsOf(sensing(legs, ["tilt", "distance", "touch", "touch", "touch"]));
  assert.deepEqual(plan.motors.map((/** @type {any} */ one) => one.pins), [[0], [1], [2], [3], [4], [5], [6], [7]]);
  assert.deepEqual(plan.sensors.map((/** @type {any} */ one) => one.pins), [{ bus: 0, sda: 16, scl: 17, address: 0x68 }, { trig: 18, echo: 19 }, { pin: 20 }, { pin: 21 }, { pin: 22 }]);
  assert.deepEqual(plan.short, []);
});

test("no two things share a pin they can't share, and every pin is one a Pico has", () => {
  for (const robot of mixes) {
    const plan = pins.pinsOf(robot);
    const own = [...plan.motors.flatMap((/** @type {any} */ one) => one.pins), ...plan.sensors.flatMap((/** @type {any} */ one) => (one.pins === null || one.kind === "tilt" ? [] : Object.values(one.pins)))];
    const tilts = plan.sensors.filter((/** @type {any} */ one) => one.kind === "tilt" && one.pins !== null).map((/** @type {any} */ one) => one.pins);
    const buses = new Map(tilts.map((/** @type {any} */ one) => [`${one.sda},${one.scl}`, one]));
    const all = [...own, ...[...buses.values()].flatMap((one) => [one.sda, one.scl])];
    assert.equal(new Set(all).size, all.length, "nothing is on two things' pin");
    for (const pin of all) assert.ok(pins.headerPins.includes(pin), `GP${pin} is on the Pico's edge`);
    assert.equal(new Set(tilts.map((/** @type {any} */ one) => `${one.bus} ${one.address}`)).size, tilts.length, "two tilt sensors on one bus answer at different addresses");
    for (const one of buses.values()) assert.deepEqual([one.sda % 4, one.scl % 4], one.bus === 0 ? [0, 1] : [2, 3], "each pair is one that bus can use");
    const signals = plan.motors.flatMap((/** @type {any} */ one) => one.pins.map((/** @type {number} */ pin) => ({ pin, way: one.way })));
    assert.equal(new Set(signals.map((/** @type {any} */ one) => one.pin % 16)).size, signals.length, "GP0 and GP16 are one signal, so no motor pair may be those");
    const rates = new Map();
    for (const { pin, way } of signals) rates.set(pin >> 1, new Set([...(rates.get(pin >> 1) ?? []), way === "driver" ? "fast" : "servo"]));
    for (const kinds of rates.values()) assert.equal(kinds.size, 1, "two pins side by side pulse at one speed, so a servo never sits beside a driver input");
  }
});

test("what doesn't fit is said in words and left without a pin, never given one that isn't there", () => {
  const four = pins.pinsOf(sensing(legs, ["touch", "touch", "touch", "touch"]));
  assert.deepEqual(four.sensors.map((/** @type {any} */ one) => one.pins.pin), [20, 21, 22, 28], "a fourth touch switch goes to a pin a Pico has");
  const five = pins.pinsOf(sensing(legs, ["tilt", "tilt", "tilt", "tilt", "tilt"]));
  assert.equal(five.sensors[4].pins, null);
  assert.match(five.short.join(" "), /^s4 can't be wired: .*four is the most\.$/);
  const wheels = pins.pinsOf(driven(Array(12).fill("tt")));
  assert.deepEqual(wheels.motors.map((/** @type {any} */ one) => one.pins.length), [2, 2, 2, 2, 2, 2, 2, 2, 0, 0, 0, 0]);
  assert.match(wheels.short.join(" "), /^j8, j9, j10 and j11 can't be wired: a Pico sends 16 motor signals/);
  const crowd = pins.pinsOf(sensing(starters[1].robot, Array(26).fill("touch")));
  assert.equal(crowd.sensors.filter((/** @type {any} */ one) => one.pins === null).length, 2);
  assert.match(crowd.short.join(" "), /every one of the Pico's 26 pins is taken/);
  assert.deepEqual(real.wiringOf(sensing(legs, ["tilt", "tilt", "tilt", "tilt", "tilt"])).short, five.short, "the page is told too");
});

/** @param {any} circuit */
function netsOf(circuit) {
  /** @type {Map<string, string>} */
  const parent = new Map();
  /** @param {string} strip @returns {string} */
  const top = (strip) => (parent.has(strip) ? top(/** @type {string} */ (parent.get(strip))) : strip);
  for (const wire of circuit.wires) {
    const [a, b] = [top(circuits.stripOf(wire.from)), top(circuits.stripOf(wire.to))];
    if (a !== b) parent.set(a, b);
  }
  return (/** @type {string} */ hole) => top(circuits.stripOf(hole));
}

test("the pin list, the program, the simulated Pico and the circuit all put each thing on the same pin", () => {
  for (const robot of mixes) {
    const plan = pins.pinsOf(robot);
    const listed = real.wiringOf(robot).pins;
    const code = real.microPython(robot);
    const wired = wiredUp(robot);
    assert.equal(wired.problem, undefined);
    const net = netsOf(wired.circuit);
    const pico = wired.circuit.parts.find((/** @type {any} */ one) => one.kind === "pico");
    const pinNet = (/** @type {number} */ gp) => net(pico.at[circuits.picoPins.findIndex((/** @type {any} */ one) => one.gpio === gp)]);
    const of = (/** @type {string} */ kind) => wired.circuit.parts.filter((/** @type {any} */ one) => one.kind === kind);
    let servo = 0;
    const reports = Array.from({ length: 30 }, (_, gpio) => ({ gpio, mode: "out", pull: "none", level: 0, duty: 0, edges: 0, use: "pwm" }));
    plan.motors.forEach((/** @type {any} */ motor, /** @type {number} */ at) => {
      assert.deepEqual(listed.filter((/** @type {any} */ one) => new RegExp(`(?:^|\\()${motor.joint.id}\\)?: `).test(one.what)).map((/** @type {any} */ one) => one.gp), motor.pins);
      const row = motor.pins.length === 0 ? "None" : motor.pins.length === 1 ? String(motor.pins[0]) : `\\(${motor.pins.join(", ")}\\)`;
      assert.match(code, new RegExp(`\\n    \\(${row}, (True|False), [-0-9., ]+\\),  # ${motor.joint.id}\\b`));
      for (const one of reports) one.duty = motor.pins[0] === one.gpio ? (motor.way === "driver" ? 1 : 2500 / 20000) : 0;
      /** @type {number[]} */
      const commands = [];
      bridge.commandsFrom(robot, reports, commands);
      if (motor.pins.length > 0) assert.equal(commands[at], motor.flip ? -1 : 1, "the simulated Pico listens on that pin");
      if (motor.pins.length === 1) {
        assert.equal(net(of("servo")[servo].at[2]), pinNet(motor.pins[0]));
        servo += 1;
      }
    });
    assert.equal(of("servo").length, servo);
    const counts = { imu: 0, sonar: 0, button: 0 };
    for (const sensor of plan.sensors) {
      const mine = listed.filter((/** @type {any} */ one) => one.what.startsWith(`${sensor.part.id}:`)).map((/** @type {any} */ one) => one.gp);
      if (sensor.pins === null) {
        assert.deepEqual(mine, []);
        assert.match(code, new RegExp(`out \\+= \\[.*\\]  # ${sensor.part.id} has no pin`));
        continue;
      }
      if (sensor.kind === "tilt") {
        assert.deepEqual(mine, [sensor.pins.sda, sensor.pins.scl]);
        assert.ok(code.includes(`i2c${sensor.pins.bus} = I2C(${sensor.pins.bus}, sda=Pin(${sensor.pins.sda}), scl=Pin(${sensor.pins.scl}), freq=400000)`) && code.includes(`(i2c${sensor.pins.bus}, 0x${sensor.pins.address.toString(16)})`));
        const second = sensor.pins.address === 0x69;
        assert.deepEqual(bridge.imusOf(robot)[counts.imu], { id: sensor.part.id, sda: sensor.pins.sda, scl: sensor.pins.scl, ad0: second });
        const part = of("imu")[counts.imu];
        if (part === undefined) assert.match(wired.left.join(" "), new RegExp(`\\b${sensor.part.id}\\b.*no room left`));
        else {
          assert.deepEqual([net(part.at[2]), net(part.at[3])], [pinNet(sensor.pins.scl), pinNet(sensor.pins.sda)]);
          assert.equal(net(part.at[6]) === net(part.at[0]), second, "AD0 goes to 3V3 on the one at 0x69 and nowhere on the one at 0x68");
          assert.equal(listed.some((/** @type {any} */ one) => one.what.startsWith(`${sensor.part.id}:`) && one.note.includes("AD0 goes to 3V3")), second);
        }
        counts.imu += 1;
      } else if (sensor.kind === "distance") {
        assert.deepEqual(mine, [sensor.pins.trig, sensor.pins.echo]);
        assert.ok(code.includes(`trig${sensor.pins.trig}, echo${sensor.pins.echo} = Pin(${sensor.pins.trig}, Pin.OUT), Pin(${sensor.pins.echo}, Pin.IN)`));
        const part = of("sonar")[counts.sonar];
        if (part !== undefined) {
          assert.equal(net(part.at[1]), pinNet(sensor.pins.trig));
          const [one, two] = of("resistor").slice(counts.sonar * 2, counts.sonar * 2 + 2);
          assert.deepEqual([net(one.at[0]), net(one.at[1]), one.value, net(two.at[0]), two.value], [net(part.at[2]), pinNet(sensor.pins.echo), 1000, pinNet(sensor.pins.echo), 2000], "Echo reaches its pin through 1k, with 2k to ground");
        }
        counts.sonar += 1;
      } else {
        assert.deepEqual(mine, [sensor.pins.pin]);
        assert.ok(code.includes(`touch${sensor.pins.pin} = Pin(${sensor.pins.pin}, Pin.IN, Pin.PULL_UP)`));
        const part = of("button")[counts.button];
        if (part !== undefined) assert.equal(net(part.at[2]), pinNet(sensor.pins.pin));
        counts.button += 1;
      }
    }
  }
});

test("on the board the motors have their own power, all the grounds are joined and 5 V, 3.3 V and the battery never meet", () => {
  for (const robot of mixes) {
    const { circuit } = wiredUp(robot);
    const net = netsOf(circuit);
    const pico = circuit.parts.find((/** @type {any} */ one) => one.kind === "pico");
    const named = (/** @type {string} */ name) => net(pico.at[circuits.picoPins.findIndex((/** @type {any} */ one) => one.name === name)]);
    const pack = circuit.parts.find((/** @type {any} */ one) => one.kind === "battery");
    const servos = circuit.parts.filter((/** @type {any} */ one) => one.kind === "servo");
    assert.equal(pack === undefined, servos.length === 0);
    const live = [named("VBUS"), named("3V3(OUT)"), ...(pack === undefined ? [] : [net(pack.at[0])])];
    assert.equal(new Set(live).size, live.length);
    const grounds = circuits.picoPins.flatMap((/** @type {any} */ one, /** @type {number} */ at) => (one.role === "gnd" ? [net(pico.at[at])] : []));
    for (const one of live) assert.ok(!grounds.includes(one), "no supply is on ground");
    for (const servo of servos) assert.deepEqual([net(servo.at[1]), grounds.includes(net(servo.at[0]))], [net(pack.at[0]), true]);
    if (pack !== undefined) assert.ok(grounds.includes(net(pack.at[1])) && pack.value === 6);
    for (const part of circuit.parts) {
      if (part.kind === "sonar") assert.deepEqual([net(part.at[0]), grounds.includes(net(part.at[3]))], [named("VBUS"), true]);
      if (part.kind === "imu") assert.deepEqual([net(part.at[0]), grounds.includes(net(part.at[1]))], [named("3V3(OUT)"), true]);
      if (part.kind === "button") assert.ok(grounds.includes(net(part.at[3])));
      if (part.kind === "resistor" && part.value === 2000) assert.ok(grounds.includes(net(part.at[1])));
    }
  }
});

/** @param {any} robot */
function allPlaced(robot) {
  const wired = wiredUp(robot);
  const kinds = robot.parts.map((/** @type {any} */ one) => one.kind).filter((/** @type {string} */ kind) => kind in sizes);
  const about = `${model.motorJoints(robot).map((/** @type {any} */ one) => one.motor).join(" ")} with ${kinds.join(" ")}`;
  assert.equal(wired.problem, undefined, about);
  const drawn = wired.circuit.parts.filter((/** @type {any} */ one) => ["imu", "sonar", "button"].includes(one.kind)).length;
  assert.equal(drawn + new Set(wired.left.join("\n").match(/\bs\d+\b/g)).size, kinds.length, `${about}: each sensor is on the board or named beside it`);
}

test("nothing on a robot's board lies over a hole a wire of its goes in, or over another part", () => {
  let tilts = 0;
  for (const robot of mixes) {
    const { circuit } = wiredUp(robot);
    const boards = circuit.parts.filter((/** @type {any} */ one) => one.kind === "imu").map((/** @type {any} */ one) => ({ id: one.id, own: one.at, box: geometry.bodyOf(one) }));
    tilts += boards.length;
    const holes = [...circuit.wires.flatMap((/** @type {any} */ one) => [one.from, one.to]), ...circuit.parts.flatMap((/** @type {any} */ one) => one.at)];
    for (const { id, own, box } of boards) {
      for (const other of boards.filter((one) => one.id !== id)) assert.ok(box.x + box.width < other.box.x || other.box.x + other.box.width < box.x || box.y + box.height < other.box.y || other.box.y + other.box.height < box.y, `${id} lies over ${other.id}`);
      for (const hole of holes.filter((one) => !own.includes(one))) {
        const at = geometry.holePoint(hole);
        assert.ok(at.x < box.x || at.x > box.x + box.width || at.y < box.y || at.y > box.y + box.height, `${id} covers ${hole}`);
      }
    }
  }
  assert.ok(tilts > 15);
});

test("every mix of servos and sensors a Pico has pins for gets a circuit, with the tilt sensors added first or last", { timeout: 240000 }, () => {
  let tried = 0;
  for (let servos = 0; servos <= model.limits.motors; servos += 1) {
    const body = driven(Array(servos).fill("sg90"));
    for (const tilts of [0, 1, 2, 3, 4]) {
      const spare = pins.headerPins.length - servos - 2 * Math.ceil(tilts / 2);
      const level = Array(tilts).fill("tilt");
      for (let distances = 0; 2 * distances <= spare; distances += 1) {
        for (let touches = 0; touches <= spare - 2 * distances; touches += 1) {
          const others = [...Array(touches).fill("touch"), ...Array(distances).fill("distance")];
          if (tilts > 1 && (distances + touches) % 3 !== 0) continue;
          allPlaced(sensing(body, [...level, ...others]));
          if (tilts > 0) allPlaced(sensing(body, [...others, ...level]));
          tried += 1;
        }
      }
    }
  }
  assert.equal(tried, 4145);
});

test("so does any other robot: every kind of motor, sensors in any order and more of them than there are pins", { timeout: 240000 }, () => {
  let seed = 25;
  const under = (/** @type {number} */ most) => {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    return Math.floor((seed / 2 ** 32) * most);
  };
  for (let at = 0; at < 1500; at += 1) {
    const robot = sensing(driven(Array.from({ length: under(13) }, () => /** @type {const} */ (["sg90", "mg90s", "fs90r", "tt"])[under(4)])), Array.from({ length: under(28) }, () => /** @type {const} */ (["tilt", "distance", "touch"])[under(3)]));
    assert.ok(robot.parts.length <= model.limits.parts);
    allPlaced(robot);
  }
});

test("what the studio hasn't got is named, a turning servo says how it's drawn and a brain that does nothing says so", () => {
  const mixed = wiredUp(sensing(driven(["tt", "sg90", "tt", "fs90r"]), ["tilt", "tilt"]));
  assert.match(mixed.left.join("\n"), /^j0 and j2: TT motors need a driver board, which the studio hasn't got\. The code still sends to their pins \(GP2 and GP3, GP4 and GP5\)\.$/);
  assert.match(mixed.notes.join("\n"), /j3: the studio draws a turning servo as an ordinary one/);
  assert.match(mixed.notes.join("\n"), /holds every motor still, so nothing will move yet/);
  assert.deepEqual([wiredUp(swinging(legs)).left, wiredUp(swinging(legs)).notes], [[], []]);
  const crowd = wiredUp(sensing(starters[1].robot, Array(26).fill("touch")));
  assert.match(crowd.left.join("\n"), /no room left on the studio's biggest board/);
  const eyes = wiredUp(sensing(driven(["sg90", "sg90"]), Array(6).fill("distance")));
  assert.equal(eyes.circuit.parts.filter((/** @type {any} */ one) => one.kind === "sonar").length, 5);
  assert.deepEqual(eyes.left, ["s5: there's no room left on the studio's biggest board."]);
  const empty = wiredUp({ ...legs, brain: model.emptyNet(legs, 4) });
  assert.match(empty.notes.join("\n"), /Its net is empty/);
  const table = real.wiringOf(driven(["tt", "sg90"]));
  assert.match(table.power.join(" "), /TT motors never touch the Pico/);
  assert.ok(table.pins.every((/** @type {any} */ one) => !one.what.startsWith("j0:") || /driver board's (first|second) input/.test(one.what)), "a TT motor's own wires never go to the Pico");
  assert.ok(real.partsList(driven(["tt", "tt", "tt"])).some((/** @type {any} */ line) => line.count === 2 && line.what.startsWith("Motor driver board")));
  const resistors = (/** @type {number} */ count) => real.partsList(sensing(legs, Array(count).fill("distance"))).find((/** @type {any} */ line) => line.what.startsWith("Resistors"))?.count;
  assert.deepEqual([0, 1, 3].map(resistors), [undefined, 2, 6], "two resistors for each distance sensor");
  assert.match(real.centringOf(driven(["tt", "sg90", "fs90r"])), /for pin in \(0, 1,\):/, "the centring program leaves a driver's inputs alone");
});

/** @param {any} circuit */
function bench(circuit) {
  const read = circuits.readCircuit(circuit);
  assert.ok("circuit" in read, read.problem);
  /** @type {any[]} */
  const heard = [];
  const pico = engine.createPico({ bootrom, firmware, emit: (/** @type {any} */ event) => heard.push(event), reportEvery: 16 });
  pico.boot();
  while (pico.state() !== "ready") pico.advance(0.005);
  heard.length = 0;
  const runner = running.createRunner(circuit);
  const wiring = loop.wiringOf(circuit);
  const cosim = loop.createCosim();
  /** @type {any[]} */
  const now = Array.from({ length: 30 }, (_, gpio) => ({ gpio, mode: "in", pull: "none", level: 0, duty: 0, edges: 0, use: "none" }));
  const port = { pins: () => now, setInput: pico.setInput, setAdc: pico.setAdc, setImu: pico.setImu, setStrips: pico.setStrips, setKit: pico.setKit, setSensors: pico.setSensors, setAir: pico.setAir };
  const state = { text: "", error: /** @type {string | null} */ (null), frame: runner.frame(), pins: now };
  let taken = 0;
  runner.tick(1 / 60);
  cosim.wire(port, wiring, runner.frame());
  pico.run(circuit.code);
  return {
    state,
    runner,
    pico,
    /** @param {number} seconds */
    go(seconds) {
      for (let gone = 0; gone < seconds - 1e-9; gone += 1 / 50) {
        pico.advance(1 / 50);
        for (; taken < heard.length; taken += 1) {
          const event = heard[taken];
          if (event.type === "frame") {
            for (const pin of event.pins) now[pin.gpio] = pin;
            state.text += event.text;
          } else if (event.type === "kit") runner.setKit(event.kit);
          else if (event.type === "ended" && event.error !== null) state.error = event.error.message;
        }
        cosim.before(runner, port);
        state.frame = runner.tick(1 / 50);
        cosim.after(state.frame, port, wiring);
        cosim.wire(port, wiring, state.frame);
      }
    },
  };
}

test("each starter's wiring runs on the simulated Pico with no fault, and its horns swing as far as its joints do", { timeout: 240000 }, () => {
  for (const starter of starters) {
    const robot = swinging(starter.robot);
    const { circuit } = wiredUp(robot);
    const run = bench(circuit);
    run.go(1.2);
    const joints = model.motorJoints(robot);
    const { motors } = pins.pinsOf(robot);
    const seen = joints.map(() => ({ low: 999, high: -999 }));
    for (let at = 0; at < 70; at += 1) {
      run.go(1 / 50);
      assert.deepEqual(run.state.frame.faults, [], starter.name);
      joints.forEach((/** @type {any} */ _joint, /** @type {number} */ one) => {
        const angle = run.state.frame.kit[`srv${one + 1}`].angle;
        seen[one].low = Math.min(seen[one].low, angle);
        seen[one].high = Math.max(seen[one].high, angle);
      });
    }
    assert.equal(run.state.error, null);
    joints.forEach((/** @type {any} */ joint, /** @type {number} */ at) => {
      const half = joint.kind === "spin" ? 45 : (joint.max - joint.min) / 2;
      const middle = 90 + (joint.kind === "spin" ? 0 : (joint.max + joint.min) / 2);
      const tolerance = 5;
      const [up, down] = motors[at].flip ? [0.6, 0.8] : [0.8, 0.6];
      assert.ok(Math.abs(seen[at].high - (middle + up * half)) < tolerance && Math.abs(seen[at].low - (middle - down * half)) < tolerance, `${starter.name} ${joint.id}: ${JSON.stringify(seen[at])}`);
    });
  }
});

test("a robot with every kind of sensor runs too: the program reads both tilt sensors, both distances and all four switches", { timeout: 240000 }, () => {
  const robot = sensing(swinging(starters[1].robot), everySensor);
  const { circuit } = wiredUp(robot);
  assert.deepEqual(["imu", "sonar", "button"].map((kind) => circuit.parts.filter((/** @type {any} */ one) => one.kind === kind).length), [2, 2, 4]);
  const code = circuit.code.replace("    out = think(t, senses())\n", "    seen = senses()\n    print(' '.join('%.2f' % x for x in seen))\n    out = think(t, seen)\n");
  assert.notEqual(code, circuit.code);
  const run = bench({ ...circuit, code, parts: circuit.parts.map((/** @type {any} */ part) => (part.id === "dist2" ? { ...part, value: 300 } : part)) });
  run.go(1.5);
  const last = () => (run.state.text.trim().split(/\r?\n/).filter((line) => /^[-0-9. ]+$/.test(line)).at(-2) ?? "").split(" ").map(Number);
  assert.equal(run.state.error, null);
  assert.doesNotMatch(run.state.text, /No tilt sensor answers/);
  assert.deepEqual(run.state.frame.faults, []);
  const still = last();
  [0, 0, 0.25, 0, 0, 0, 0, 0, 0, 0.75].forEach((want, at) => assert.ok(Math.abs(still[at] - want) <= 0.02, `${at}: ${still.join(" ")}`));
  run.runner.press("btn4", true);
  run.pico.setMotion({ ax: Math.SQRT1_2, ay: 0, az: Math.SQRT1_2, gx: 0, gy: 0, gz: 0 });
  run.go(0.5);
  const tilted = last();
  [0.5, 0, 0.25, 0, 0, 0, 1, 0.5, 0, 0.75].forEach((want, at) => assert.ok(Math.abs(tilted[at] - want) <= 0.02, `${at}: ${tilted.join(" ")}`));
  run.pico.setImu(null);
  run.go(0.5);
  assert.equal(run.state.error, null, "a tilt sensor that drops off its wires doesn't stop the program");
  assert.deepEqual(last().slice(0, 3), [0, 0, 0.25]);
  const unmoved = bench({ ...circuit, wires: circuit.wires.filter((/** @type {any} */ one) => circuits.stripOf(one.from) !== circuits.stripOf(circuit.parts.find((/** @type {any} */ part) => part.id === "imu2").at[6])) });
  unmoved.go(0.5);
  assert.match(unmoved.state.text, /No tilt sensor answers at 0x69 so it reads as level/, "it's the AD0 wire that moves the second to 0x69");
});

test("in the Robotics studio its program reads every tilt sensor and every distance it has pins for, each its own", { timeout: 240000 }, () => {
  const robot = sensing(swinging(driven(["sg90", "sg90"])), ["tilt", "distance", "distance", "tilt", "distance", "distance", "distance", "distance", "tilt", "touch", "tilt", "distance"]);
  assert.deepEqual(pins.pinsOf(robot).short, []);
  const code = real.microPython(robot).replace("    out = think(t, senses())\n", "    seen = senses()\n    print(' '.join('%.2f' % x for x in seen))\n    out = think(t, seen)\n");
  let text = "";
  /** @type {any} */
  let ended = null;
  const pico = engine.createPico({
    bootrom,
    firmware,
    reportEvery: 16,
    emit: (/** @type {any} */ event) => {
      if (event.type === "frame") text += event.text;
      else if (event.type === "ended") ended = event;
    },
  });
  pico.boot();
  while (pico.state() !== "ready") pico.advance(0.005);
  text = "";
  pico.setImu(bridge.imusOf(robot));
  pico.run(code);
  const senses = [0.1, -0.2, 0.05, 0.1, -0.3, 0.4, 0.15, 0.2, 0.25, 0.3, 0.5, 0, 1, 0, -0.6, 0.35];
  bridge.createSenseFeed(robot, pico).feed(senses);
  pico.advance(1.5);
  assert.equal(ended, null);
  assert.doesNotMatch(text, /No tilt sensor answers/);
  const seen = (text.trim().split(/\r?\n/).filter((line) => /^[-0-9. ]+$/.test(line)).at(-2) ?? "").split(" ").map(Number);
  assert.equal(seen.length, senses.length);
  const angle = (/** @type {number} */ a, /** @type {number} */ b) => (Math.atan2(Math.sin((a * Math.PI) / 2), Math.cos((a * Math.PI) / 2) * Math.cos((b * Math.PI) / 2)) * 2) / Math.PI;
  const wanted = [...senses];
  for (const at of [0, 4, 10, 13]) [wanted[at], wanted[at + 1]] = [angle(senses[at], senses[at + 1]), angle(senses[at + 1], senses[at])];
  wanted.forEach((want, at) => assert.ok(Math.abs(seen[at] - want) <= 0.02, `${at}: ${seen.join(" ")} against ${wanted.map((one) => one.toFixed(2)).join(" ")}`));
});

test("a TT motor's two pins go forwards and backwards, a turning servo keeps its own scale, and the signs of its two ends say which way it goes", () => {
  const robot = driven(["tt", "fs90r", "sg90"]);
  const reports = Array.from({ length: 30 }, (_, gpio) => ({ gpio, mode: "out", pull: "none", level: 0, duty: 0, edges: 0, use: "pwm" }));
  const plan = pins.pinsOf(robot);
  const [ahead, back] = plan.motors[0].pins;
  /** @type {number[]} */
  const out = [];
  reports[back].duty = 0.4;
  reports[plan.motors[1].pins[0]].duty = 1250 / 20000;
  reports[plan.motors[2].pins[0]].duty = 1500 / 20000;
  bridge.commandsFrom(robot, reports, out);
  assert.deepEqual(out.map((one) => Math.round(one * 100) / 100), [-0.4, -0.5, 0]);
  assert.equal(ahead % 2, 0);
  const code = real.microPython(robot);
  assert.ok(code.includes(`((${ahead}, ${back}), True, -1, 1),  # j0`) && code.includes("(0, True, -1, 1),  # j1") && code.includes("return [PWM(Pin(p), freq=1000, duty_u16=0) for p in pin]"));
  assert.ok(!real.microPython(legs).includes("SPIN_US") && !real.microPython(legs).includes("isinstance"), "a robot with only servos gets only the lines for servos");
});

test("wheels on the two sides of a body are driven opposite ways, as their motors face opposite ways, so the real one goes straight", { timeout: 120000 }, () => {
  const wheels = starters[1].robot;
  const ahead = (/** @type {any} */ robot) => ({ ...robot, brain: { kind: "pattern", hz: 1, waves: [{ amp: 0, phase: 0, mid: 1 }, { amp: 0, phase: 0, mid: 1 }] } });
  const run = bench(wiredUp(ahead(wheels)).circuit);
  run.go(1);
  const micros = [0, 1].map((pin) => Math.round(run.state.pins[pin].duty * 20000));
  assert.deepEqual(micros, [2000, 1000], "the left one turns anticlockwise seen from its wheel and the right one clockwise, which is forwards for both");
  /** @type {number[]} */
  const commands = [];
  bridge.commandsFrom(wheels, run.state.pins, commands);
  assert.deepEqual(commands.map((one) => Math.round(one * 100) / 100), [1, 1], "on screen the same program drives it straight ahead");
  bridge.commandsFrom(wheels, run.state.pins.map((/** @type {any} */ pin) => ({ ...pin, duty: 1500 / 20000 })), commands);
  assert.deepEqual(commands, [0, 0]);
  const geared = ahead(copy(wheels));
  for (const joint of geared.joints) if (joint.motor !== null) joint.motor = "tt";
  const { circuit } = wiredUp(geared);
  const turning = bench(circuit);
  turning.go(1);
  assert.equal(turning.state.error, null);
  assert.deepEqual([0, 1, 2, 3].map((pin) => Math.round(turning.state.pins[pin].duty)), [1, 0, 0, 1], "a TT motor's other input");
  bridge.commandsFrom(geared, turning.state.pins, commands);
  assert.deepEqual(commands.map((one) => Math.round(one)), [1, 1]);
  assert.match(wiredUp(wheels).notes.join(" "), /Wheels on the two sides lean opposite ways when it drives straight/);
  assert.match(bridge.pinWords(wheels).join("; "), /^GP0: Left wheel \(axlel\); GP1: Right wheel \(axler\), facing the other way, so under 1500 µs is forwards$/);
  assert.deepEqual(pins.pinsOf(legs).motors.map((/** @type {any} */ one) => one.flip), Array(8).fill(false), "which way round a leg's servo goes on is his to choose");
});

test("the fix the guide gives for a motor that goes the wrong way puts it right, for a wheel and for a servo whose range is lopsided", { timeout: 120000 }, () => {
  const robot = driven(["fs90r", "sg90"]);
  Object.assign(robot.joints[1], { min: -20, max: 70 });
  robot.brain = { kind: "pattern", hz: 1, waves: [{ amp: 0, phase: 0, mid: 0.6 }, { amp: 0, phase: 0, mid: 0.6 }] };
  const { circuit } = wiredUp(robot);
  const angles = (/** @type {string} */ code) => {
    const run = bench({ ...circuit, code });
    run.go(1.5);
    assert.equal(run.state.error, null);
    return [0, 1].map((pin) => Math.round(run.state.pins[pin].duty * 20000) - 1500);
  };
  assert.ok(real.walkThrough(robot).some((/** @type {any} */ step) => step.say.includes("change the sign of both its last two numbers in MOTORS")));
  assert.ok(circuit.code.includes("# One that goes the wrong way: change the sign of both its last two numbers."));
  const fixed = circuit.code.replace("(0, True, -1, 1)", "(0, True, 1, -1)").replace("(1, False, -20, 70)", "(1, False, 20, -70)");
  assert.notEqual(fixed, circuit.code);
  const [before, after] = [angles(circuit.code), angles(fixed)];
  before.forEach((micros, at) => assert.ok(Math.abs(micros) > 200 && Math.abs(micros + after[at]) <= 2, `${before} then ${after}`));
});

test("his own program gets each tilt by its own name, each distance as an echo and each switch as a level", () => {
  const robot = sensing(legs, ["distance", "tilt", "touch", "tilt"]);
  /** @type {any[]} */
  const sent = [];
  const pico = { setMotion: (/** @type {any[]} */ ...given) => sent.push(["motion", ...given]), setInput: (/** @type {any[]} */ ...given) => sent.push(["input", ...given]), setKit: (/** @type {any} */ kit) => sent.push(["kit", kit.sonars]) };
  const feed = bridge.createSenseFeed(robot, pico);
  feed.feed([0.25, 0.5, 0, 0, -0.9, -0.9]);
  assert.deepEqual(sent.map((one) => (one[0] === "motion" ? one[2] : one[0])), ["s1", "input", "s3", "kit"], "the second tilt sensor never writes over the first");
  assert.ok(Math.abs(sent[0][1].ax - Math.SQRT1_2) < 1e-9 && sent[2][1].ax < -0.9);
  assert.deepEqual(sent[1], ["input", 20, 1]);
  assert.deepEqual(sent[3], ["kit", [{ id: "s0", trig: 18, echo: 19, micros: 100 * 58.3 }]]);
  sent.length = 0;
  feed.feed([0.25, 0.5, 0, 0, 0, 0]);
  assert.deepEqual(sent.map((one) => one[0]), ["motion", "motion"], "a switch and an echo are told only when they change");
  feed.feed([1, 0.5, 0, 1, 0, 0]);
  assert.deepEqual(sent.filter((one) => one[0] !== "motion"), [["input", 20, 0], ["kit", [{ id: "s0", trig: 18, echo: 19, micros: null }]]]);
  const listed = bridge.pinWords(robot).join("\n");
  assert.match(listed, /GP16 and GP17: s1, an MPU-6050 at 0x68\nGP20: s2, low while it touches\nGP16 and GP17: s3, an MPU-6050 at 0x69$/);
  assert.match(listed, /GP18 and GP19: s0, Trig and Echo/);
});

test("the program a new code brain starts with drives every motor on its own pins", { timeout: 120000 }, () => {
  const robot = driven(["tt", "sg90", "fs90r"]);
  const source = bridge.starterFor(robot);
  const run = bench({ v: 1, board: "full", parts: wiredUp(robot).circuit.parts.filter((/** @type {any} */ one) => one.kind === "pico"), wires: [], code: source });
  run.go(0.6);
  assert.equal(run.state.error, null);
  for (const pin of pins.pinsOf(robot).motors.flatMap((/** @type {any} */ one) => one.pins)) assert.equal(run.state.pins[pin].use, "pwm", `GP${pin}`);
});

const oldStarter = (/** @type {number} */ motors) => `from machine import Pin, PWM
import math, time

servos = [PWM(Pin(p)) for p in range(${motors})]
for s in servos:
    s.freq(50)

def angle(i, degrees):
    servos[i].duty_ns(int((1500 + degrees / 90 * 500) * 1000))

t = 0
while True:
    for i in range(${motors}):
        angle(i, 30 * math.sin(t * 6 + i * math.pi / 2))
    t += 0.02
    time.sleep_ms(20)
`;
const oldMade = "LOW_US, MID_US, HIGH_US = 1000, 1500, 2000\n";

/** @param {any} robot @param {string} source */
const coded = (robot, source) => ({ ...robot, brain: { kind: "code", source } });

test("a program from before the pulses changed goes half as far, Brain says what to change, and changing it puts it right", { timeout: 120000 }, () => {
  const furthest = (/** @type {string} */ source) => {
    const run = bench(wiredUp(coded(legs, source)).circuit);
    let far = 0;
    run.go(0.5);
    for (let at = 0; at < 60; at += 1) {
      run.go(1 / 50);
      far = Math.max(far, run.state.frame.kit.srv1.angle - 90);
    }
    assert.equal(run.state.error, null);
    return far;
  };
  const before = oldStarter(8);
  const [words, ...more] = bridge.outOfDate(coded(legs, before));
  assert.deepEqual(more, []);
  assert.match(words, /half as far as this program asks: it takes 1000 and 2000 µs .* 500 and 2500 here now\. Change 90 \* 500 to 90 \* 1000, unless/);
  assert.ok(Math.abs(furthest(before) - 15) < 1.5, "it asks for 30 degrees and gets 15");
  const after = before.replace("90 * 500", "90 * 1000");
  assert.deepEqual(bridge.outOfDate(coded(legs, after)), []);
  assert.ok(Math.abs(furthest(after) - 30) < 1.5);
  assert.match(bridge.outOfDate(coded(legs, oldMade)).join("\n"), /Change 1000, 1500, 2000 to 500, 1500, 2500, unless/);
});

test("Brain's words about an old program come only when they're true of this robot", () => {
  const mixed = driven(["sg90", "fs90r", "tt"]);
  const words = bridge.outOfDate(coded(mixed, oldStarter(3)));
  assert.equal(words.length, 2);
  assert.match(words[0], /A turning servo hasn't changed: 500 µs from the middle is still flat out\.$/);
  assert.match(words[1], /^j2: a TT motor has two pins now/);
  const reports = Array.from({ length: 30 }, (_, gpio) => ({ gpio, mode: "out", pull: "none", level: 0, duty: gpio < 3 ? (1500 + (90 / 90) * 500) / 20000 : 0, edges: 0, use: "pwm" }));
  /** @type {number[]} */
  const out = [];
  bridge.commandsFrom(mixed, reports, out);
  assert.deepEqual([out[1], Math.abs(out[2]) <= 0.1], [1, true], "the same pulse is still flat out for a turning servo, and next to nothing for a TT motor");
  assert.deepEqual(bridge.outOfDate(coded(starters[1].robot, oldStarter(2))), [], "turning servos alone are as they were");
  assert.match(bridge.outOfDate(coded(driven(Array(12).fill("tt")), oldStarter(12)))[0], /^j0, j1, j2, j3, j4, j5, j6 and j7: /, "the four with no pins left aren't said to have two");
  assert.deepEqual(bridge.outOfDate(coded(legs, "us = 1500 + degrees / 90 * 5000\n")), []);
  const eye = sensing(legs, ["distance"]);
  const reads = "from machine import ADC\neye = ADC(26)\n";
  assert.match(bridge.outOfDate(coded(eye, reads)).join("\n"), /^A distance sensor isn't a voltage any more, so ADC reads 0 here/);
  assert.deepEqual(bridge.outOfDate(coded(legs, reads)), [], "no distance sensor, nothing to say");
  assert.deepEqual(bridge.outOfDate(coded(eye, "from machine import ADC\n")), []);
  const made = sensing(driven(["sg90", "fs90r", "tt"]), ["tilt", "distance", "touch"]);
  for (const source of [bridge.starterFor(made), real.microPython(swinging(made))]) assert.deepEqual(bridge.outOfDate(coded(made, source)), [], "nothing the studio writes now is called old");
  assert.deepEqual(bridge.outOfDate(made), [], "a pattern has no program to change");
  assert.match(readFileSync(new URL("./src/robots/ui/brain-tab.tsx", import.meta.url), "utf8"), /\{outOfDate\(robot\)\.map\(\(line\) => \(\s*<Note tone="warn">\{line\}<\/Note>/);
});

/** @param {{ circuits?: any[]; most?: number }} [start] */
function pretendHub(start = {}) {
  const kept = { circuits: copy(start.circuits ?? []), open: /** @type {string | null} */ (null), next: 1 };
  const summary = (/** @type {any} */ one) => ({ id: one.id, name: one.name, rev: one.rev, changed: one.changed, by: "phone", parts: 1, wires: 1 });
  return {
    kept,
    list: async () => ({ ok: true, value: { circuits: kept.circuits.map(summary), open: kept.open, most: 30, lessons: [] } }),
    get: async (/** @type {string} */ id) => ({ ok: true, value: copy(kept.circuits.find((/** @type {any} */ one) => one.id === id)) }),
    add: async (/** @type {string} */ name, /** @type {any} */ circuit) => {
      if (kept.circuits.length >= (start.most ?? 30)) return { ok: false, why: "refused", words: "At most 30 circuits can be saved: remove one first" };
      const made = { id: `0000000${kept.next}`, name, rev: 1, changed: `2026-12-25T0${kept.next}:00:00.000Z`, by: "phone", circuit: copy(circuit) };
      kept.next += 1;
      kept.circuits.push(made);
      return { ok: true, value: { circuit: summary(made), rev: 1 } };
    },
    save: async (/** @type {string} */ id, /** @type {number} */ rev, /** @type {any} */ fields) => {
      const one = kept.circuits.find((/** @type {any} */ saved) => saved.id === id);
      assert.equal(one.rev, rev);
      Object.assign(one, copy(fields), { rev: rev + 1 });
      return { ok: true, value: { circuit: summary(one), rev: rev + 1 } };
    },
    open: async (/** @type {string} */ id) => {
      kept.open = id;
      return { ok: true, value: true };
    },
  };
}

const him = { id: "1a2b3c4d", name: "Walker" };
const first = wiredUp(swinging(legs)).circuit;
const second = wiredUp(swinging(legs, 0.3)).circuit;

test("the first time a circuit is made and named after the robot, and after that the same one opens", async () => {
  const hub = pretendHub();
  const made = await opening.openWiring(hub, him, first);
  assert.deepEqual([made.did, made.name, hub.kept.open], ["made", "Walker wiring", made.id]);
  assert.match(hub.kept.circuits[0].circuit.code, /^# From the Robotics studio: robot 1a2b3c4d, wiring [0-9a-f]{8}\. /);
  assert.ok(opening.isUntouched(hub.kept.circuits[0].circuit));
  assert.ok("circuit" in circuits.readCircuit(hub.kept.circuits[0].circuit));
  assert.equal((await opening.openWiring(hub, him, first)).did, "same");
  assert.deepEqual([hub.kept.circuits.length, hub.kept.circuits[0].rev], [1, 1]);
});

test("a robot that has changed updates its circuit, as long as he hasn't touched it", async () => {
  const hub = pretendHub();
  const made = await opening.openWiring(hub, him, first);
  hub.kept.circuits[0].name = "Walker wiring";
  const after = await opening.openWiring(hub, him, second);
  assert.deepEqual([after.did, after.id, hub.kept.circuits.length], ["updated", made.id, 1]);
  assert.ok(opening.isUntouched(hub.kept.circuits[0].circuit) && hub.kept.circuits[0].circuit.code.includes("(0.3, 0, 0.1)"));
  const sensed = wiredUp(sensing(legs, ["distance"])).circuit;
  const withEye = pretendHub();
  await opening.openWiring(withEye, him, sensed);
  withEye.kept.circuits[0].circuit.parts.find((/** @type {any} */ one) => one.kind === "sonar").value = 33;
  assert.equal((await opening.openWiring(withEye, him, sensed)).did, "same", "sliding how far away something is isn't a change to the circuit");
});

test("his own changes are never written over: his opens as it is, and if the robot moved on too he's asked which", async () => {
  const hub = pretendHub();
  await opening.openWiring(hub, him, first);
  hub.kept.circuits[0].circuit.wires.push({ id: "w9", from: "a40", to: "a45", colour: "blue" });
  const his = copy(hub.kept.circuits[0]);
  assert.equal((await opening.openWiring(hub, him, first)).did, "his");
  const asked = await opening.openWiring(hub, him, second);
  assert.deepEqual([asked.did, asked.name], ["ask", "Walker wiring"]);
  assert.match(asked.words, /never written over/);
  assert.equal((await opening.openWiring(hub, him, second, "his")).did, "his");
  assert.deepEqual(hub.kept.circuits, [his], "nothing of his has changed");
  const fresh = await opening.openWiring(hub, him, second, "fresh");
  assert.deepEqual([fresh.did, fresh.name, hub.kept.circuits.length], ["made", "Walker wiring 2", 2]);
  assert.deepEqual(hub.kept.circuits[0], his);
  assert.equal((await opening.openWiring(hub, him, first)).did, "updated", "the fresh one is the one kept in step from then on");
  assert.deepEqual(hub.kept.circuits[0], his);
});

test("a circuit of his that only shares the name is left alone, and what the hub refuses is said", async () => {
  const hub = pretendHub({ circuits: [{ id: "aaaaaaaa", name: "Walker wiring", rev: 4, changed: "2026-12-24T00:00:00.000Z", by: "phone", circuit: { v: 1, board: "half", parts: [], wires: [], code: "" } }] });
  const before = copy(hub.kept.circuits[0]);
  const made = await opening.openWiring(hub, him, first);
  assert.deepEqual([made.did, made.name], ["made", "Walker wiring 2"]);
  assert.deepEqual(hub.kept.circuits[0], before);
  const full = await opening.openWiring(pretendHub({ most: 0 }), him, first);
  assert.deepEqual(full, { did: "failed", words: "Couldn't make the circuit: At most 30 circuits can be saved: remove one first" });
  const long = await opening.openWiring(pretendHub(), him, { ...first, code: "#".repeat(11990) });
  assert.match(long.words, /^The Circuit studio can't take this one: The code can be at most 12000 characters/);
  assert.equal(opening.wiringName("A robot with a very long name of forty ch", 2).length <= 40, true);
  assert.deepEqual([opening.hasUnsaved({ dirty: true }), opening.hasUnsaved({ dirty: false }), opening.hasUnsaved(null)], [true, null, null]);
});

test("the brain in the program is the brain on the screen, to a hundredth of a degree", () => {
  const robot = swinging(legs);
  const drive = brain.driveOf(robot);
  /** @type {number[]} */
  const out = [];
  drive(0.4, [], out);
  const code = real.microPython(robot);
  const waves = [...code.matchAll(/^ {4}\(([-0-9.]+), ([-0-9.]+), ([-0-9.]+)\),$/gm)].map((one) => one.slice(1).map(Number));
  assert.equal(waves.length, 8);
  waves.forEach(([amp, phase, mid], at) => assert.ok(Math.abs(mid + amp * Math.sin(2 * Math.PI * 0.8 * 0.4 + phase) - out[at]) < 1e-3));
});

test("the Robots and Gadget studios read circuits without downloading the Circuit studio's lessons", async () => {
  for (const page of ["robots", "gadget"]) {
    const built = await build({ entryPoints: [`src/${page}.tsx`], bundle: true, splitting: true, format: "esm", target: "es2020", minify: true, outdir: "out", write: false, metafile: true, logLevel: "silent", absWorkingDir: here });
    const read = Object.keys(built.metafile.inputs);
    assert.ok(read.includes("src/circuits/api.ts"), page);
    for (const name of ["lessons", "lesson-run", "shortcut-lesson", "kit-checks", "starters"]) assert.ok(!read.includes(`src/circuits/${name}.ts`), `${page} brings in ${name}.ts`);
  }
});
