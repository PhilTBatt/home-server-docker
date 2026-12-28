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
const model = await bundled("./src/circuits/model.ts");
const running = await bundled("./src/circuits/runner.ts");
const loop = await bundled("./src/circuits/run-loop.ts");
const files = await bundled("./src/circuits/board-files.ts");
const devices = await bundled("./src/circuits/gadget-devices.ts");
const pad = await bundled("./src/circuits/shortcut-lesson.ts");
const bootrom = readFileSync(new URL("./circuits/pico/bootrom-b1.bin", import.meta.url));
const firmware = readFileSync(new URL("./circuits/pico/micropython-rp2-pico-v1.29.0.bin", import.meta.url));
const partNames = ["part_keypad.py", "part_dial.py", "part_dialtwo.py", "part_oled.py", "part_buzz.py"];
const names = ["1", "2", "3", "a", "4", "5", "6", "b", "7", "8", "9", "c", "star", "0", "hash", "d"];

/** @param {string} name */
const onDisk = (name) => readFileSync(new URL(`./circuits/boards/${name}`, import.meta.url), "utf8");

/** @param {{ screen?: number }} [more] */
function whole(more = {}) {
  const base = pad.shortcutCircuit();
  const second = { id: "dial2", kind: "dial", at: ["a56", "a57", "a58", "a59"], value: 49 };
  const wires = [
    { id: "w30", from: "e56", to: "bn56", colour: "black" },
    { id: "w31", from: "e57", to: "bp57", colour: "red" },
    { id: "w32", from: "d38", to: "d58", colour: "blue" },
    { id: "w33", from: "d39", to: "d59", colour: "yellow" },
  ];
  const circuit = { ...base, parts: [...base.parts.map((/** @type {any} */ part) => (part.id === "oled1" ? { ...part, set: more.screen ?? 0 } : part)), second], wires: [...base.wires, ...wires] };
  const read = model.readCircuit(JSON.parse(JSON.stringify(circuit)));
  assert.ok("circuit" in read, read.problem);
  return read.circuit;
}

/**
 * @param {any} circuit
 * @param {string} code
 */
function bench(circuit, code) {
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
  const state = { text: "", error: /** @type {string | null} */ (null), ended: false, buzzes: 0, high: false };
  let taken = 0;
  const drain = () => {
    for (; taken < heard.length; taken += 1) {
      const event = heard[taken];
      if (event.type === "frame") {
        for (const pin of event.pins) {
          pins[pin.gpio] = pin;
          if (pin.gpio === pad.shortcutPins.buzz) {
            const high = pin.mode === "out" && pin.level >= 0.5;
            if (high && !state.high) state.buzzes += 1;
            state.high = high;
          }
        }
        state.text += event.text;
        for (const screen of event.screens ?? []) screens[screen.id] = screen;
      } else if (event.type === "kit") runner.setKit(event.kit);
      else if (event.type === "ended") {
        state.ended = true;
        if (event.error !== null) state.error = event.error.message;
      }
    }
  };
  runner.tick(1 / 60);
  cosim.wire(port, wiring, runner.frame());
  pico.setFiles(files.boardFilesFor(code));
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

const every = ["keypad", "dial", "dialtwo", "oled", "buzz"];

/** @param {any} b */
function started(b) {
  assert.equal(b.until(() => b.lines().includes("I am test-1 with 5 parts"), 8), true, b.state.text);
  b.go(0.3);
  assert.equal(b.state.error, null, b.state.text);
}

test("the pad's part files in the studio are the files in the repo, with no comments, and a program that names its parts gets just those", () => {
  for (const name of partNames) {
    assert.equal(files.boardShared[name], onDisk(name), name);
    assert.equal(/#/.test(onDisk(name)), false, `${name} has no comments`);
    assert.match(onDisk(name), /^def start\(/m);
    assert.match(onDisk(name), /^def step\(now\):$/m);
  }
  const code = files.gadgetProgramWith(every);
  assert.ok(code.endsWith(files.gadgetProgram), "the program is the gadget's own, after the line that stands in for the phone's list of parts");
  assert.deepEqual(Object.keys(files.boardFilesFor(code)), ["secrets.py", "network.py", "socket.py", "ssl.py", "ntptime.py", "gadget_link.py", "part_keypad.py", "part_dial.py", "part_dialtwo.py", "part_oled.py", "part_buzz.py"]);
  assert.ok(Object.keys(files.boardFilesFor(code)).length <= engine.fileRules.most);
  assert.deepEqual(Object.keys(files.boardFilesFor(files.gadgetProgramWith(["dialtwo"]))).slice(-2), ["part_dial.py", "part_dialtwo.py"], "the second dial brings the first one's file, before its own");
  assert.notEqual(engine.installer(files.boardFilesFor(code)), null);
  assert.equal(pad.shortcutCode, files.gadgetProgramWith(["keypad", "dial", "oled", "buzz"]));
  assert.deepEqual(pad.shortcutPins, { i2c: { bus: 0, sda: 4, scl: 5 }, addresses: { oled: 0x3c, dial: 0x30, dialtwo: 0x31 }, keypadRows: [6, 7, 8, 9], keypadColumns: [10, 11, 12, 13], buzz: 22 });
  const used = [pad.shortcutPins.i2c.sda, pad.shortcutPins.i2c.scl, ...pad.shortcutPins.keypadRows, ...pad.shortcutPins.keypadColumns, pad.shortcutPins.buzz];
  assert.equal(new Set(used).size, used.length, "no pin is used twice");
  assert.match(onDisk("part_keypad.py"), /^ROWS = \(6, 7, 8, 9\)\nCOLS = \(10, 11, 12, 13\)$/m);
  assert.match(onDisk("part_buzz.py"), /^PIN = 22$/m);
  assert.match(onDisk("part_dial.py"), /I2C\(0, sda=Pin\(4\), scl=Pin\(5\)/);
});

test("the pad's real program starts every part on the simulated Pico, shows its name on the small screen, and sends each key once with the name printed on it", () => {
  const b = bench(whole(), files.gadgetProgramWith(every));
  started(b);
  for (const line of ["keypad rows on GP6 to GP9, columns on GP10 to GP13", "dial-1 at 0x30", "dial-2 at 0x31", "small screen at 0x3c as an SSD1306", "buzz on GP22"]) assert.ok(b.lines().includes(line), line);
  const name = b.picture("oled1");
  assert.ok(name.includes("#") || /[^\s.0]/.test(name), "the screen shows a picture at the start");
  for (let key = 1; key <= 16; key += 1) {
    const before = b.presses().length;
    b.key(key, true);
    assert.equal(b.until(() => b.presses().length > before, 1), true, `key ${key}`);
    b.go(0.2);
    b.key(key, false);
    b.go(0.2);
    const sent = b.presses().slice(before);
    assert.deepEqual(sent.map((/** @type {any} */ one) => `${one.button} ${one.action} ${one.status}`), [`key-${names[key - 1]} down 200`, `key-${names[key - 1]} up 200`], `key ${key}`);
    assert.ok(sent[0].ago >= 0 && sent[0].ago <= 200, `ago ${sent[0].ago}`);
  }
  assert.equal(b.state.buzzes, 16, "one short buzz for each press that worked");
  assert.notEqual(b.picture("oled1"), name, "the screen says what the last key did");
  assert.equal(b.state.error, null, b.state.text);
});

test("two keys held at once are both sent, and a third that would look like a fourth is refused, with the one it looks like", () => {
  const b = bench(whole(), files.gadgetProgramWith(every));
  started(b);
  b.key(1, true);
  b.go(0.2);
  b.key(6, true);
  b.go(0.3);
  assert.deepEqual(b.presses().map((/** @type {any} */ one) => `${one.button} ${one.action}`), ["key-1 down", "key-5 down"]);
  b.key(2, true);
  b.go(0.3);
  assert.equal(b.presses().length, 2, "keys 1, 2 and 5 held look like key 4 too: neither is taken");
  b.key(1, false);
  b.key(2, false);
  b.go(0.3);
  b.key(6, false);
  b.go(0.2);
  assert.deepEqual(b.presses().slice(2).map((/** @type {any} */ one) => `${one.button} ${one.action}`), ["key-1 up", "key-5 up"]);
});

test("a dial's turn is sent as steps from the program's own running difference, a spin is a few sends, and the level is drawn while it turns", () => {
  const b = bench(whole(), files.gadgetProgramWith(every));
  started(b);
  const before = b.picture("oled1");
  b.dial({ id: "dial1", turn: 3 });
  assert.equal(b.until(() => b.presses().length === 1, 1), true);
  b.go(0.2);
  assert.deepEqual(b.presses().map((/** @type {any} */ one) => [one.button, one.action, one.steps, one.status]), [["dial-1", "turn", 3, 200]]);
  const shown = b.picture("oled1");
  assert.notEqual(shown, before);
  b.dial({ id: "dial2", turn: -2 });
  b.go(0.3);
  assert.deepEqual(b.presses().slice(1).map((/** @type {any} */ one) => [one.button, one.steps]), [["dial-2", -2]]);
  for (let click = 0; click < 30; click += 1) {
    b.dial({ id: "dial1", turn: 1 });
    b.go(0.01);
  }
  b.go(0.4);
  const spun = b.presses().slice(2);
  assert.ok(spun.length >= 2 && spun.length <= 8, `thirty clicks in a third of a second were ${spun.length} sends`);
  assert.equal(spun.reduce((sum, /** @type {any} */ one) => sum + one.steps, 0), 30);
  assert.ok(spun.every((/** @type {any} */ one) => Math.abs(one.steps) <= 20));
  assert.equal(b.state.buzzes, 0, "a turn that worked doesn't buzz");
  b.dial({ id: "dial1", press: "click" });
  b.go(0.5);
  assert.deepEqual(b.presses().slice(-2).map((/** @type {any} */ one) => `${one.button} ${one.action}`), ["dial-1 down", "dial-1 up"]);
  assert.equal(b.state.buzzes, 1);
  b.dial({ id: "dial2", press: "hold" });
  b.go(0.5);
  b.dial({ id: "dial2", press: "release" });
  b.go(0.5);
  assert.deepEqual(b.presses().slice(-2).map((/** @type {any} */ one) => `${one.button} ${one.action}`), ["dial-2 down", "dial-2 up"]);
  assert.equal(b.state.error, null, b.state.text);
});

test("a press the hub turns down buzzes twice and the screen says so, and with the buzz switched off it stays still", () => {
  const b = bench(whole(), files.gadgetProgramWith(every));
  started(b);
  b.pico.setHubReply(401);
  const before = b.picture("oled1");
  b.key(8, true);
  b.go(0.6);
  b.key(8, false);
  b.go(0.4);
  assert.equal(b.state.buzzes, 2);
  assert.notEqual(b.picture("oled1"), before);
  b.go(1.6);
  for (let click = 0; click < 5; click += 1) {
    b.dial({ id: "dial1", turn: 1 });
    b.go(0.15);
  }
  b.go(0.4);
  assert.equal(b.state.buzzes, 4, "refused turns buzz again, but not once a click");
  const quiet = bench(whole(), files.gadgetProgramWith(every).replace("\n\nimport json", '\nsecrets.OPTIONS = {"buzz": False}\n\nimport json'));
  started(quiet);
  quiet.key(3, true);
  quiet.go(0.4);
  quiet.key(3, false);
  quiet.go(0.3);
  assert.equal(quiet.presses().length, 2);
  assert.equal(quiet.state.buzzes, 0);
});

test("the same picture comes out on an SH1106 once its option is on, and sits two dots off without it", () => {
  const plain = bench(whole(), files.gadgetProgramWith(["oled"]));
  assert.equal(plain.until(() => plain.lines().includes("I am test-1 with 1 parts"), 8), true, plain.state.text);
  plain.go(0.3);
  const wanted = plain.picture("oled1");
  assert.ok(wanted.length > 0);
  const told = bench(whole({ screen: 1 }), files.gadgetProgramWith(["oled"]).replace("\n\nimport json", '\nsecrets.OPTIONS = {"shifted": True}\n\nimport json'));
  assert.equal(told.until(() => told.lines().includes("small screen at 0x3c as an SH1106"), 8), true, told.state.text);
  told.go(0.3);
  assert.equal(told.picture("oled1"), wanted);
  const untold = bench(whole({ screen: 1 }), files.gadgetProgramWith(["oled"]));
  assert.equal(untold.until(() => untold.lines().includes("I am test-1 with 1 parts"), 8), true, untold.state.text);
  untold.go(0.3);
  assert.notEqual(untold.picture("oled1"), wanted);
});

test("the lesson's own board carries the real keypad on the pins the build guide gives, and an LED where the buzz motor goes", () => {
  const circuit = pad.shortcutCircuit();
  assert.deepEqual(model.readCircuit(JSON.parse(JSON.stringify(circuit))), { circuit });
  assert.deepEqual(circuit.parts.map((/** @type {any} */ part) => part.kind), ["pico", "oled", "dial", "keypad", "resistor", "led"]);
  assert.deepEqual(loop.wiringOf(circuit).kit.keypads, [{ part: "kp1", lines: [...pad.shortcutPins.keypadRows, ...pad.shortcutPins.keypadColumns] }]);
  const b = bench(circuit, pad.shortcutCode);
  assert.equal(b.until(() => b.lines().includes("I am test-1 with 4 parts"), 8), true, b.state.text);
  b.go(0.3);
  b.key(6, true);
  assert.equal(b.until(() => b.presses().length > 0, 1), true, b.state.text);
  b.key(6, false);
  b.go(0.3);
  assert.deepEqual(b.presses().map((/** @type {any} */ one) => `${one.button} ${one.action} ${one.status}`), ["key-5 down 200", "key-5 up 200"]);
  assert.equal(b.state.buzzes, 1);
  assert.equal(b.state.error, null, b.state.text);
});

test("every part the hub offers one of his gadgets has its own pins, so nothing fitted together ever shares one that isn't the I2C pair", () => {
  const listed = readFileSync(new URL("../api/src/modules/gadgets/pico.ts", import.meta.url), "utf8");
  const offered = [...listed.matchAll(/^  \{ id: "(\w+)", name: "[^"]+", files: \[([^\]]*)\], kinds: \[([^\]]*)\](?:, presses: true)?(, reads: true)? \},$/gm)].map((found) => ({ id: found[1], reads: found[4] !== undefined, files: [...found[2].matchAll(/"([^"]+)"/g)].map((one) => one[1]), kinds: [...found[3].matchAll(/"([^"]+)"/g)].map((one) => one[1]) }));
  assert.ok(offered.some((part) => part.id === "buzz" && part.kinds.includes("shortcuts")));
  /** @param {string} text */
  const pinsOf = (text) => {
    const named = Object.fromEntries([...text.matchAll(/^([A-Z]+) = (\d+)$/gm)].map((found) => [found[1], Number(found[2])]));
    const used = [...text.matchAll(/\bPin\((\w+)/g)].flatMap((found) => (/^\d+$/.test(found[1]) ? [Number(found[1])] : named[found[1]] === undefined ? [] : [named[found[1]]]));
    const rows = [...text.matchAll(/^(?:ROWS|COLS|COILS) = \(([\d, ]+)\)$/gm)].flatMap((found) => found[1].split(",").map(Number));
    const keys = [...(/^KEYS = \((.*)\)$/m.exec(text)?.[1] ?? "").matchAll(/, (\d+)\)/g)].map((found) => Number(found[1]));
    return new Set([...used, ...rows, ...keys]);
  };
  assert.equal(offered.length, [...listed.matchAll(/^  \{ id: "/gm)].length, "every part is read");
  const apart = [...listed.matchAll(/^  \{ parts: \["(\w+)", "(\w+)"\], error: "[^"]*use the same pin, GP(\d+): fit one at a time" \},$/gm)].map((found) => `${found[1]} ${found[2]} ${found[3]}`);
  assert.ok(apart.length > 0);
  /** @type {Set<string>} */
  const met = new Set();
  const shared = new Set([4, 5]);
  for (const kind of [...(/^export const picoKinds = \[(.*)\] as const;$/m.exec(listed)?.[1] ?? "").matchAll(/"(\w+)"/g)].map((found) => found[1])) {
    const parts = offered.filter((one) => one.kinds.includes(kind) && one.files.length > 0);
    /** @type {Map<number, any>} */
    const taken = new Map();
    for (const part of parts) {
      for (const pin of new Set(part.files.filter((/** @type {string} */ name) => part.id !== "trolley" || name !== "part_wheels.py").flatMap((/** @type {string} */ name) => [...pinsOf(onDisk(name))]))) {
        if (shared.has(pin)) continue;
        for (const other of taken.get(pin) ?? []) {
          if (other.reads && part.reads) continue;
          const pair = `${other.id} ${part.id} ${pin}`;
          assert.ok(apart.includes(pair), `GP${pin} on the ${kind} is both ${other.id} and ${part.id}, and the hub would take the two together`);
          met.add(pair);
        }
        taken.set(pin, [...(taken.get(pin) ?? []), part]);
      }
    }
    if (kind === "shortcuts") assert.deepEqual([22, 6, 13].map((pin) => taken.get(pin)?.map((/** @type {any} */ one) => one.id)), [["buzz"], ["keypad"], ["keypad"]]);
  }
  assert.deepEqual([...met], apart, "the hub refuses together only what really shares a pin");
});

test("a transfer the small screen misses is tried again, so its picture still comes out, and one that's off for a while stops nothing and catches up when it's back", () => {
  const b = bench(whole(), files.gadgetProgramWith(every));
  b.pico.missTransfers("oled1", 1000);
  started(b);
  assert.equal(b.picture("oled1"), "", "it isn't there as the pad starts");
  b.key(6, true);
  b.go(0.3);
  b.key(6, false);
  b.go(0.3);
  b.dial({ id: "dial1", turn: 2 });
  b.go(0.4);
  assert.deepEqual(b.presses().map((/** @type {any} */ one) => `${one.button} ${one.action}`), ["key-5 down", "key-5 up", "dial-1 turn"], "the keypad and the dial carry on");
  assert.equal(b.lines().filter((line) => line.startsWith("the small screen didn't answer:")).length, 3, b.state.text);
  b.pico.missTransfers("oled1", 0);
  b.go(1.4);
  const level = b.picture("oled1");
  assert.notEqual(level, "", "what it was last told shows once it answers");
  b.pico.missTransfers("oled1", 2);
  b.key(1, true);
  b.go(0.3);
  b.key(1, false);
  b.go(0.3);
  assert.notEqual(b.picture("oled1"), level, "two misses cost nothing");
  assert.equal(b.lines().filter((line) => line.startsWith("the small screen didn't answer:")).length, 3);
  b.pico.missTransfers("oled1", 1);
  b.go(21.5);
  assert.equal(b.picture("oled1"), "", "a miss as it goes dark is tried again");
  assert.equal(b.lines().some((line) => /^part .* stopped/.test(line) || line.includes("not started")), false, b.state.text);
  assert.equal(b.state.error, null, b.state.text);
});

test("one part's fault doesn't end it or stop the others: it tries again after a pause that grows", () => {
  const clumsy = `import part_buzz as _buzz
_tries = []
def _step(now):
    _tries.append(now)
    if len(_tries) < 3:
        raise MemoryError("no room")
    if len(_tries) == 3:
        print("back to work")
_buzz.names["step"] = _step`;
  const b = bench(whole(), files.gadgetProgramWith(["buzz", "keypad"]).replace("\n\nimport json", `\n${clumsy}\n\nimport json`));
  assert.equal(b.until(() => b.lines().includes("I am test-1 with 2 parts"), 8), true, b.state.text);
  b.go(0.4);
  b.key(7, true);
  b.go(0.2);
  b.key(7, false);
  b.go(0.2);
  assert.deepEqual(b.presses().map((/** @type {any} */ one) => `${one.button} ${one.action}`), ["key-6 down", "key-6 up"], "the keypad carries on");
  b.go(3);
  assert.deepEqual(b.lines().filter((line) => line.startsWith("part part_buzz") || line === "back to work"), ["part part_buzz stopped, and tries again in 1 s: no room", "part part_buzz stopped, and tries again in 2 s: no room", "back to work"]);
});

test("a dial let go of is always let go: a letting-go that's lost on the wires, or overwritten by a turn, still ends the hold", () => {
  const b = bench(whole(), files.gadgetProgramWith(["dial"]));
  assert.equal(b.until(() => b.lines().includes("I am test-1 with 1 parts"), 8), true, b.state.text);
  b.go(0.3);
  const actions = () => b.presses().map((/** @type {any} */ one) => one.action);
  b.dial({ id: "dial1", press: "hold" });
  b.go(0.5);
  assert.deepEqual(actions(), ["down"]);
  b.dial({ id: "dial1", press: "release" });
  b.dial({ id: "dial1", turn: 1 });
  b.go(0.5);
  assert.deepEqual(actions().slice(1).sort(), ["turn", "up"], "the turn wrote over the letting-go, and it was still let go");
  b.dial({ id: "dial1", press: "hold" });
  b.go(0.5);
  b.pico.missTransfers("dial1", 1);
  b.go(0.5);
  assert.deepEqual(actions().slice(3), ["down"], "one missed read isn't a letting-go");
  b.dial({ id: "dial1", press: "release" });
  b.dial({ id: "dial1", press: "click" });
  b.go(0.5);
  assert.deepEqual(actions().slice(4), ["up", "down", "up"], "a click straight after is its own press");
  assert.equal(b.state.error, null, b.state.text);
});

const pretendClock = `import time
now = [1000]
def later(ms):
    now[0] = time.ticks_add(now[0], ms)
class Clock:
    slept = 0
    def ticks_ms(self):
        return now[0]
    def ticks_us(self):
        return time.ticks_add(0, now[0] * 1000)
    def ticks_add(self, a, b):
        return time.ticks_add(a, b)
    def ticks_diff(self, a, b):
        return time.ticks_diff(a, b)
    def sleep_ms(self, ms):
        self.slept = max(self.slept, ms)
        later(min(ms, 1000))
`;

const pretendFinger = `${pretendClock}import gadget_link
class Link:
    answer = 20
    def press(self, button, action, ago=0, steps=None):
        sent.append((action, ago) if steps is None else (action, steps))
        later(self.answer if action == "down" else 20)
        return {"ok": True, "hold": 250} if action == "down" else {"ok": True, "holding": action == "held"}
link = Link()
sent = []
finger = [0, 0]
def touching():
    return finger[0] <= now[0] < finger[1]
def told():
    said = " ".join(one[0] for one in sent)
    del sent[:]
    return said
`;

test("a key's tap stays a tap when something else on the pad was slow, a slow answer doesn't lose it, a hold is still a hold, and a tap says how long ago it was", () => {
  const b = bench(whole(), `${pretendFinger}import part_keypad
part_keypad.names.update({"time": Clock(), "link": link, "mine": {}, "scan": lambda: 1 if touching() else 0, "sampler": True, "refused": 0})
passes = later
def later(ms):
    for _ in range(ms // 3):
        passes(3)
        part_keypad.sample(None)
def press(ms, busy=0):
    now[0] = 1000
    part_keypad.names["sampled"] = 0
    finger[0] = 1010
    finger[1] = 1010 + ms
    while now[0] < 5000:
        part_keypad.step(now[0])
        later(12)
        if busy and sent:
            later(busy)
            busy = 0
    ago = sent[-1][1]
    return told(), ago
print("busy", press(120, 400)[0])
print("held", press(900)[0])
link.answer = 1200
said, ago = press(150)
print("slow", said, 900 < ago < 1200)
link.answer = 2400
said, ago = press(150)
print("too slow", said, ago > 1500)
`);
  assert.equal(b.until(() => b.state.ended, 30), true, b.state.text);
  assert.equal(b.state.error, null, b.state.text);
  assert.deepEqual(b.lines().slice(-4), ["busy down up", "held down held up", "slow down up True", "too slow down up True"]);
});

const pretendDial = `${pretendFinger}import part_dial
class Bus:
    there = True
    count = 0
    was = 0
    asked = 0
    def writeto(self, address, data):
        self.asked += 1
        if not self.there:
            raise OSError(5)
    def readfrom(self, address, most):
        self.writeto(address, b"")
        said = 3 if touching() else 6 if self.count > self.was else 5 if self.count < self.was else 0
        self.was = self.count
        return (self.count & 0xFFFFFFFF).to_bytes(4, "little") + bytes((said,))
part_dial.names["time"] = Clock()
bus = Bus()
dial = part_dial.Dial(link, {"bus0": bus}, 1)
def go(ms):
    for _ in range(ms // 10):
        dial.step(now[0])
        later(10)
`;

test("a dial let go of before the hub answers never sends the hold: it looks again first, and one still pressed does", () => {
  const b = bench(whole(), `${pretendDial}def press(ms):
    finger[0] = now[0]
    finger[1] = time.ticks_add(now[0], ms)
    go(1500)
    return told()
link.answer = 400
print("tapped", press(120))
print("held", press(900))
`);
  assert.equal(b.until(() => b.state.ended, 8), true, b.state.text);
  assert.equal(b.state.error, null, b.state.text);
  assert.deepEqual(b.lines().slice(-2), ["tapped down up", "held down held up"]);
});

test("a dial's click made while the pad was waiting for the hub is sent with its real age, so the hub can drop it, and one still held down is a press now", () => {
  const b = bench(whole(), `${pretendDial}class Remembers(Bus):
    event = 0
    def readfrom(self, address, most):
        data = super().readfrom(address, most)
        if data[4] == 3 or not self.event:
            return data
        event, self.event = self.event, 0
        return data[:4] + bytes((event,))
bus = dial.bus = Remembers()
wait = [0, 0]
def press(button, action, ago=0, steps=None):
    if steps is None:
        sent.append((action, ago))
    if wait[0]:
        ms, bus.event = wait
        wait[0] = 0
        while ms > 0:
            later(1000)
            ms -= 1000
        return None
    later(20)
    return {"ok": True}
link.press = press
def ages():
    said = ["%s %s" % (one[0], "old" if one[1] >= 14000 else "new" if one[1] < 100 else one[1]) for one in sent]
    del sent[:]
    return " ".join(said)
go(100)
bus.event = 1
go(100)
print("click", ages())
for event in (1, 2):
    wait[:] = [14000, event]
    bus.count += 1
    go(200)
    print("waited", ages())
bus.event = 1
go(100)
print("after", ages())
wait[:] = [14000, 0]
bus.count += 1
finger[0] = now[0]
finger[1] = time.ticks_add(now[0], 14200)
go(100)
print("held", ages())
`);
  assert.equal(b.until(() => b.state.ended, 8), true, b.state.text);
  assert.equal(b.state.error, null, b.state.text);
  assert.deepEqual(b.lines().slice(-5), ["click down new up new", "waited down old up old", "waited down old up old down old up old", "after down new up new", "held down new"]);
});

test("a dial's lead out and back in turns nothing, and one left alone for over six days turns at the first click", () => {
  const b = bench(whole(), `${pretendDial}bus.count = 43
go(200)
print("turned", sent)
del sent[:]
bus.there = False
go(600)
bus.there = True
bus.count = 0
go(300)
print("back", sent)
bus.count = 1
go(100)
print("then", sent)
del sent[:]
for _ in range(2):
    later(272160000)
dial.due = now[0]
bus.count = 3
go(100)
print("a week later", sent)
`);
  assert.equal(b.until(() => b.state.ended, 8), true, b.state.text);
  assert.equal(b.state.error, null, b.state.text);
  assert.deepEqual(b.lines().slice(-4), ["turned [('turn', 20)]", "back []", "then [('turn', 1)]", "a week later [('turn', 2)]"]);
});

test("a dial's answer that comes back wrong turns nothing and presses nothing, and a real turn beside it is counted whole", () => {
  const b = bench(whole(), files.gadgetProgramWith(["dial"]));
  assert.equal(b.until(() => b.lines().includes("I am test-1 with 1 parts"), 8), true, b.state.text);
  b.go(0.3);
  const said = () => b.presses().map((/** @type {any} */ one) => `${one.action} ${one.steps ?? ""}`.trim());
  b.dial({ id: "dial1", turn: 12 });
  b.go(0.2);
  assert.deepEqual(said(), ["turn 12"]);
  for (const [reads, byte, after] of [[1, 255, 0], [3, 255, 0], [1, 0, 0], [3, 0, 0], [1, 255, 1], [1, 255, 3], [1, 1, 0], [3, 1, 0], [1, 3, 0], [3, 3, 0], [1, 6, 0], [1, 3, 4]]) {
    b.pico.spoilReads("dial1", reads, byte, after);
    b.go(0.2);
    assert.deepEqual(said(), ["turn 12"], `${reads} of ${byte} from byte ${after}`);
  }
  for (let click = 0; click < 10; click += 1) {
    b.pico.spoilReads("dial1", 1, click % 2 === 0 ? 255 : 0, click % 4);
    b.dial({ id: "dial1", turn: 1 });
    b.go(0.1);
  }
  assert.equal(b.presses().slice(1).reduce((sum, /** @type {any} */ one) => sum + one.steps, 0), 10, "ten clicks, each with a wrong answer beside it");
  assert.ok(b.presses().every((/** @type {any} */ one) => one.action === "turn" && one.steps > 0));
  assert.equal(b.state.error, null, b.state.text);
});

test("a dial that isn't plugged in, or whose first message fails, is looked for once a second and works as soon as it answers", () => {
  const b = bench(whole(), files.gadgetProgramWith(["dial", "dialtwo"]));
  b.pico.missTransfers("dial1", 1_000_000);
  b.pico.missTransfers("dial2", 1);
  assert.equal(b.until(() => b.lines().includes("I am test-1 with 2 parts"), 8), true, b.state.text);
  b.go(2.5);
  assert.equal(b.lines().some((line) => line.startsWith("part ")), false, b.state.text);
  assert.deepEqual(b.lines().filter((line) => line.startsWith("dial-")), ["dial-1 isn't answering, so it's looked for once a second", "dial-2 isn't answering, so it's looked for once a second", "dial-2 at 0x31"]);
  b.dial({ id: "dial2", turn: 2 });
  b.dial({ id: "dial1", turn: 5 });
  b.dial({ id: "dial1", press: "click" });
  b.go(0.3);
  b.pico.missTransfers("dial1", 0);
  b.go(1.2);
  assert.deepEqual(b.presses().map((/** @type {any} */ one) => `${one.button} ${one.action} ${one.steps}`), ["dial-2 turn 2"], "nothing for what was done to it while it couldn't be heard");
  assert.equal(b.lines().at(-1)?.startsWith("dial-1 at 0x30") || b.lines().includes("dial-1 at 0x30"), true, b.state.text);
  b.dial({ id: "dial1", turn: 3 });
  b.go(0.2);
  assert.deepEqual(b.presses().slice(1).map((/** @type {any} */ one) => `${one.button} ${one.action} ${one.steps}`), ["dial-1 turn 3"]);
  assert.equal(b.state.error, null, b.state.text);
});

test("a dial that starts again in a blink turns nothing, one that's gone is asked once a second at most, and one that comes back held in waits to be let go", () => {
  const b = bench(whole(), `${pretendDial}bus.count = 20
go(100)
print("turned", sent)
del sent[:]
bus.count = bus.was = 0
go(100)
print("again between two looks", sent)
bus.count = 8
go(100)
del sent[:]
bus.there = False
go(30)
bus.there = True
bus.count = bus.was = 0
go(100)
print("again after a miss", sent)
bus.there = False
go(20000)
bus.asked = 0
go(10000)
print("asked", bus.asked)
bus.there = True
finger[0] = now[0]
finger[1] = time.ticks_add(now[0], 3000)
go(4000)
print("back held in", sent)
finger[0] = now[0]
finger[1] = time.ticks_add(now[0], 200)
go(500)
print("pressed", told())
`);
  assert.equal(b.until(() => b.state.ended, 12), true, b.state.text);
  assert.equal(b.state.error, null, b.state.text);
  assert.deepEqual(b.lines().slice(-9), ["dial-1 at 0x30", "turned [('turn', 20)]", "again between two looks []", "again after a miss []", "dial-1 isn't answering", "asked 10", "dial-1 at 0x30", "back held in []", "pressed down held up"]);
});

test("a dial turned while the pad waited for the hub says how long ago, so the hub can leave it, and the next turn is a turn now", () => {
  const b = bench(whole(), `${pretendDial}wait = [3000]
def press(button, action, ago=0, steps=None):
    sent.append((action, steps, "old" if ago >= 3000 else "new" if ago < 200 else ago))
    if wait[0]:
        later(wait[0])
        wait[0] = 0
        bus.count += 9
    later(20)
    return None
link.press = press
bus.count = 1
go(300)
print("waited", sent)
del sent[:]
bus.count += 2
go(300)
print("then", sent)
`);
  assert.equal(b.until(() => b.state.ended, 8), true, b.state.text);
  assert.equal(b.state.error, null, b.state.text);
  assert.deepEqual(b.lines().slice(-2), ["waited [('turn', 1, 'new'), ('turn', 9, 'old')]", "then [('turn', 2, 'new')]"]);
});

test("a double click while the hub is slow says how old its second click is by the time it's sent, and so does a letting-go", () => {
  const b = bench(whole(), `${pretendDial}class Remembers(Bus):
    event = 0
    def readfrom(self, address, most):
        data = super().readfrom(address, most)
        if data[4] == 3 or not self.event:
            return data
        event, self.event = self.event, 0
        return data[:4] + bytes((event,))
bus = dial.bus = Remembers()
wait = [0]
def press(button, action, ago=0, steps=None):
    sent.append("%s %s" % (action, "old" if ago >= 3000 else "new" if ago < 200 else ago))
    ms, wait[0] = wait[0], 0
    later(ms or 20)
    return {"ok": True}
link.press = press
go(100)
wait[0] = 3000
bus.event = 2
go(200)
print("double", " ".join(sent))
del sent[:]
finger[0] = now[0]
finger[1] = time.ticks_add(now[0], 1500)
go(200)
wait[0] = 3000
bus.count += 1
go(400)
print("held", " ".join(sent))
`);
  assert.equal(b.until(() => b.state.ended, 8), true, b.state.text);
  assert.equal(b.state.error, null, b.state.text);
  assert.deepEqual(b.lines().slice(-2), ["double down new up old down old up old", "held down new turn new up old"]);
});

test("the motor stops by itself while the hub is slow to answer, and a refused turn still buzzes after a week without one", () => {
  const b = bench(whole(), `${pretendClock}import gadget_link
import part_buzz
part_buzz.start(gadget_link, {})
part_buzz.hear("down", None)
part_buzz.step(time.ticks_ms())
print("on", part_buzz.motor.value())
time.sleep_ms(300)
print("off", part_buzz.motor.value())
part_buzz.names.update({"time": Clock(), "refused": 1000})
del part_buzz.plan[:]
part_buzz.hear("turn", None)
print("first", len(part_buzz.plan))
del part_buzz.plan[:]
later(500)
part_buzz.hear("turn", None)
print("again", len(part_buzz.plan))
for _ in range(2):
    later(272160000)
part_buzz.hear("turn", None)
print("a week later", len(part_buzz.plan))
`);
  assert.equal(b.until(() => b.state.ended, 8), true, b.state.text);
  assert.equal(b.state.error, null, b.state.text);
  assert.deepEqual(b.lines().slice(-5), ["on 1", "off 0", "first 4", "again 0", "a week later 4"]);
});

test("the small screen is set up again each time it lights, so one whose lead came off isn't dark until the pad restarts", () => {
  const b = bench(whole(), `import gadget_link
import time
import part_oled
class Bus:
    ready = False
    def writeto(self, address, data):
        if data[0] == 0 and b"\\x8d\\x14" in bytes(data):
            self.ready = True
bus = Bus()
part_oled.start(gadget_link, {"bus0": bus})
print("at the start", bus.ready)
bus.ready = False
part_oled.names["until"] = time.ticks_ms()
part_oled.step(time.ticks_ms())
part_oled.hear("down", {"said": "Lights on"})
print("after its lead came off", bus.ready)
`);
  assert.equal(b.until(() => b.state.ended, 8), true, b.state.text);
  assert.equal(b.state.error, null, b.state.text);
  assert.deepEqual(b.lines().slice(-2), ["at the start True", "after its lead came off True"]);
});

test("a key or a dial already held down as the pad starts is no press: it counts once it has been let go", () => {
  const b = bench(whole(), files.gadgetProgramWith(every));
  b.key(4, true);
  b.dial({ id: "dial1", press: "hold" });
  started(b);
  b.go(1.5);
  assert.deepEqual(b.presses(), [], "nothing is sent for what was down before it started");
  b.key(4, false);
  b.dial({ id: "dial1", press: "release" });
  b.go(0.3);
  assert.deepEqual(b.presses(), [], "nor for letting go of it");
  b.key(4, true);
  b.go(0.3);
  b.key(4, false);
  b.go(0.2);
  b.dial({ id: "dial1", press: "hold" });
  b.go(0.3);
  b.dial({ id: "dial1", press: "release" });
  b.go(0.3);
  assert.deepEqual(b.presses().map((/** @type {any} */ one) => `${one.button} ${one.action}`), ["key-a down", "key-a up", "dial-1 down", "dial-1 up"]);
  assert.equal(b.state.error, null, b.state.text);
});

test("the motor is switched off before an update stops the program, even in the middle of a buzz", () => {
  const b = bench(whole(), `import gadget_link
import time
import part_buzz
mine = {}
part_buzz.start(gadget_link, mine)
part_buzz.buzz(2)
part_buzz.step(time.ticks_ms())
print("on", part_buzz.motor.value(), len(part_buzz.plan))
part_buzz.rest()
time.sleep_ms(400)
print("off", part_buzz.motor.value(), len(part_buzz.plan))
`);
  assert.equal(b.until(() => b.state.ended, 4), true, b.state.text);
  assert.ok(b.lines().includes("on 1 3") && b.lines().includes("off 0 0"), b.state.text);
});

test("the pad's build steps say what a person needs: which way up to read the transistor, a line that works in the shell, and what the watchdog does after Stop", () => {
  const guide = pad.shortcutLesson(19, ["a", "b", "c", "d"]).guide;
  const check = guide.checks.find((/** @type {string} */ line) => line.startsWith("The transistor:"));
  assert.match(check, /legs pointing down, those four are emitter, base, collector.*P2N2222A/);
  const setup = guide.setup.join("\n");
  assert.match(setup, /^On the server, in ~\/docker: PICO_GADGETS and LIGHTS \(dial 1 dims the room's lights\) each need to be on in api\/\.env\. Look for each line first: it may be there already, so change one that's there and add only one that isn't\. If you changed anything, run docker compose up -d --wait api\. If the set-up sheet on the Gadgets page says One step on the server is missing, run the command it shows\. Done when: the Gadgets page has Add a gadget on it\.$/m);
  assert.ok(setup.indexOf("On the server") < setup.indexOf("On the laptop, the hub's Gadgets page: tap Add a gadget and pick Shortcut pad. Untick Buzz motor until it's wired"), setup);
  assert.match(setup, /Once the motor is fitted, it gives one short buzz too\./);
  assert.match(setup, /For the buzz motor, once it's wired: .*tick Buzz motor and tap Save what's fitted\. When it says Update ready, tap Update now\./, "left unticked at first, so it's ticked when it's there");
  assert.match(setup, /each one's flat minus end against the spring/);
  assert.match(setup, /pick Shortcut pad case and knob under Start from a board case \(needs MODEL_DESIGN on\)/);
  const trouble = guide.trouble.join("\n");
  assert.match(trouble, /from machine import I2C, Pin; I2C\(0, sda=Pin\(4\), scl=Pin\(5\)\)\.scan\(\)/);
  assert.equal(/i2c\.scan\(\)/.test(trouble), false, "there is no i2c in the shell of a gadget");
  assert.match(trouble, /never buzzes, or only weakly: the transistor's collector and emitter are swapped/);
  assert.match(trouble, /buzzes all the time and stops for a key: the transistor is a PNP/);
  assert.match(trouble, /Thonny loses the board about 8 seconds after you press Stop/);
  assert.match(guide.wiring.join("\n"), /GP22 \(pin 29\) through the 1 kilohm/);
  const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
  assert.match(readme, /\| Buzz motor, through a transistor \| GP22 \(pin 29\) \|/);
});
