// @ts-check
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { build } from "esbuild";
import { readyPico } from "./circuits-kept-pico.js";

const here = new URL(".", import.meta.url).pathname;
const built = await build({ stdin: { contents: 'export { createPico } from "./src/circuits/pico-engine.ts"; export { keep } from "./src/circuits/pico-keep.ts"; export { quickSteps } from "./src/circuits/pico-quick.ts"; export { boardSim, boardShared } from "./src/circuits/board-files.ts"; export { Simulator, USBCDC } from "rp2040js";', resolveDir: here, loader: "ts" }, bundle: true, format: "esm", write: false, logLevel: "silent" });
/** @type {any} */
const engine = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
const { boardShared, boardSim, createPico, keep, quickSteps, Simulator, USBCDC } = engine;
const rom = readFileSync(new URL("./circuits/pico/bootrom-b1.bin", import.meta.url));
const firmware = readFileSync(new URL("./circuits/pico/micropython-rp2-pico-v1.29.0.bin", import.meta.url));

/**
 * @param {object[]} roots
 * @returns {string}
 */
function everything(roots) {
  const hash = createHash("sha256");
  const seen = new Map();
  /** @type {object[]} */
  const waiting = [];
  const mark = (/** @type {any} */ value) => {
    if (typeof value === "function") return "a function";
    if (typeof value !== "object" || value === null) return `${typeof value} ${Object.is(value, -0) ? "-0" : value}`;
    if (value instanceof Date) return `at ${value.getTime()}`;
    if (!seen.has(value)) {
      seen.set(value, seen.size);
      waiting.push(value);
    }
    return `number ${seen.get(value)}`;
  };
  roots.forEach(mark);
  for (let at = 0; at < waiting.length; at += 1) {
    const one = /** @type {any} */ (waiting[at]);
    if (ArrayBuffer.isView(one)) hash.update(mark(one.buffer));
    else if (one instanceof ArrayBuffer) hash.update(new Uint8Array(one));
    else if (one instanceof Map || one instanceof Set) hash.update([...one].flat().map(mark).join());
    else hash.update(Object.keys(one).map((key) => `${key}=${mark(one[key])}`).join());
  }
  return `${seen.size} things ${hash.digest("hex")}`;
}

test("a chip that's put back is the same to the last bit, whatever ran on it since, and then runs the same", () => {
  const sim = new Simulator();
  const chip = sim.rp2040;
  chip.logger = { debug() {}, info() {}, warn() {}, error() {} };
  chip.loadBootrom(new Uint32Array(rom.buffer.slice(rom.byteOffset, rom.byteOffset + rom.byteLength)));
  chip.flash.set(firmware, 0);
  chip.core.PC = 0x10000000;
  const steps = quickSteps(chip, () => false);
  const cdc = new USBCDC(chip.usbCtrl);
  let text = "";
  cdc.onDeviceConnected = () => cdc.sendSerialByte(13);
  cdc.onSerialData = (/** @type {Uint8Array} */ bytes) => void (text += Buffer.from(bytes).toString("latin1"));
  const go = (/** @type {string} */ typed, /** @type {string} */ until) => {
    text = "";
    const bytes = Buffer.from(typed, "latin1");
    let sent = 0;
    for (let turn = 0; turn < 40_000 && !text.includes(until); turn += 1) {
      if (chip.core.waiting) sim.clock.tick(sim.clock.nanosToNextAlarm);
      else steps(sim.clock.nanos + 1e6, 1024);
      if (sent < bytes.length && cdc.txFIFO.empty) cdc.sendSerialByte(bytes[sent++]);
    }
    assert.ok(text.includes(until), text);
    return `${text} at ${sim.clock.nanos}`;
  };
  go("", ">>> ");
  const roots = [sim, cdc];
  const before = everything(roots);
  const back = keep(roots);
  assert.equal(everything(roots), before, "keeping it changes nothing");
  const quiet = "\x01import machine, time\nseen = [time.ticks_us()]\nfor turn in range(9):\n    time.sleep_ms(3)\n    seen.append(time.ticks_us())\nprint(seen, machine.Pin(6, machine.Pin.IN, machine.Pin.PULL_UP).value(), 'end' * 2)\n\x04";
  const messy = "\x01import machine, time\nmachine.PWM(machine.Pin(6), freq=900, duty_u16=20000)\nmachine.RTC().datetime((2031, 5, 6, 1, 2, 3, 4, 0))\ntick = machine.Timer(period=2, callback=lambda t: machine.Pin(7, machine.Pin.OUT).toggle())\nmachine.ADC(26).read_u16()\nmachine.Pin(2, machine.Pin.IN).irq(lambda p: None)\nbig = [bytearray(900) for one in range(90)]\ntime.sleep_ms(21)\nmachine.mem32[0x10100000] = 5\nprint('end' * 2)\n\x04";
  const first = go(quiet, "endend");
  const after = everything(roots);
  assert.notEqual(after, before);
  for (const between of [quiet, messy]) {
    back();
    assert.equal(everything(roots), before, "every register, every byte and every alarm is as it was");
    go(between, "endend");
    back();
    assert.equal(go(quiet, "endend"), first);
    assert.equal(everything(roots), after);
  }
});

const names = ["secrets.py", "network.py", "socket.py", "ssl.py", "ntptime.py"];
const boardFiles = { ...Object.fromEntries(names.map((name) => [name, boardSim[name]])), "gadget_link.py": boardShared["gadget_link.py"] };
const greet = `import machine, time
import gadget_link as link
link.start()
print("asked", link.ask("GET", "/gadgets/mine")[0], machine.Pin(3, machine.Pin.IN, machine.Pin.PULL_UP).value(), machine.Pin(4, machine.Pin.IN).value(), machine.ADC(26).read_u16() >> 8)
lamp = machine.Pin(5, machine.Pin.OUT)
for turn in range(4):
    lamp.toggle()
    time.sleep_ms(40)
print("done", link.said())
`;
const mess = `import machine, time
import gadget_link as link
link.EVERY = 1
machine.PWM(machine.Pin(5), freq=700, duty_u16=30000)
dog = machine.WDT(timeout=8000)
lamp = machine.Pin(10, machine.Pin.OUT, value=1)
while True:
    print("still here")
    time.sleep_ms(20)
`;

/**
 * @param {any} pico
 * @param {any[]} heard
 * @param {string} code
 * @param {(at: number) => void} [each]
 */
function run(pico, heard, code, each = () => {}) {
  pico.setFiles(boardFiles);
  pico.setInput(3, 0);
  pico.setInput(4, 1);
  pico.setAdc(0, 1.1);
  const from = heard.length;
  pico.run(code);
  const put = pico.time();
  for (let gone = 0; gone < 4 && pico.state() !== "running"; gone += 0.005) pico.advance(0.005);
  assert.equal(pico.state(), "running");
  const took = pico.time() - put;
  for (let gone = 0; gone < 4 && pico.state() === "running"; gone += 0.005) {
    pico.advance(0.005);
    each(gone);
  }
  const events = heard.slice(from);
  /** @type {any[]} */
  const pins = [];
  for (const event of heard) for (const pin of event.pins ?? []) pins[pin.gpio] = { ...pin, edges: 0 };
  return { took, put, pins, events: JSON.stringify(events), text: events.map((event) => event.text ?? "").join(""), ended: events.filter((event) => event.type === "ended"), lamp: events.flatMap((event) => event.pins ?? []).filter((pin) => pin.gpio === 5).reduce((sum, pin) => sum + pin.edges, 0) };
}

test("a Pico that keeps its loaded files runs a program just as one that loads them again, and gets there without loading them", () => {
  /** @type {any[]} */
  const plainHeard = [];
  const plain = createPico({ bootrom: rom, firmware, reportEvery: 5, emit: (/** @type {any} */ event) => plainHeard.push(event) });
  /** @type {any[]} */
  const heard = [];
  const pico = createPico({ bootrom: rom, firmware, reportEvery: 5, keepLoaded: 2, emit: (/** @type {any} */ event) => heard.push(event) });
  for (const one of [plain, pico]) {
    one.boot();
    while (one.state() !== "ready") one.advance(0.005);
  }
  const wanted = run(plain, plainHeard, greet);
  const loading = run(pico, heard, greet);
  assert.match(wanted.text, /asked 200 0 1 \d+\r\n.*done Connected\r\n$/s);
  assert.deepEqual(wanted.ended, [{ type: "ended", error: null, stopped: false }]);
  assert.equal(loading.events, wanted.events, "the first time it loads them, and keeping them changes nothing it does");
  assert.ok(loading.took > 0.5, `loading took ${loading.took} s of the Pico's time`);
  const again = run(pico, heard, greet);
  const messy = run(pico, heard, mess);
  assert.ok(messy.text.includes("still here") && messy.ended.length === 0, messy.text);
  const after = run(pico, heard, greet);
  assert.equal(after.events, again.events, "what ran in between leaves nothing behind");
  assert.equal(after.text, wanted.text);
  assert.deepEqual(after.ended, wanted.ended);
  assert.deepEqual(after.pins, wanted.pins);
  assert.equal(after.lamp, wanted.lamp);
  for (const one of [again, messy, after]) assert.ok(one.took < 0.25, `nothing was loaded again: the program was running after ${one.took} s of the Pico's time`);
  pico.setFiles({ ...boardFiles, "more.py": "x = 1\n" });
  pico.run("import more, time\ntime.sleep_ms(60)\nprint(more.x)\n");
  const start = pico.time();
  for (let gone = 0; gone < 4 && pico.state() !== "running"; gone += 0.005) pico.advance(0.005);
  assert.equal(pico.state(), "running");
  assert.ok(pico.time() - start > 0.5, "files that aren't the same ones are loaded");
});

test("each test's Pico has nothing left of the one before, and one that was handed on can't be used by mistake", () => {
  /** @type {any[]} */
  const first = [];
  const one = readyPico(engine, { bootrom: rom, firmware, emit: (event) => first.push(event), reportEvery: 5 });
  const before = run(one, first, greet);
  one.setInput(4, 0);
  one.setAdc(0, 3.2);
  one.setHubReply(500);
  one.setKit({ keypads: [{ id: "kp1", lines: [3, 4, 6, 7, 8, 9, 10, 11], down: [0, 1] }], lcds: [], sonars: [], servos: [] });
  one.roughWires("kp1", { low: [0], crossNanos: 5e6, riseNanos: 5e6 });
  one.setGadgets([{ kind: "oled", id: "oled1", sda: 4, scl: 5, sh1106: false }]);
  one.setStrips([12]);
  run(one, first, mess);
  one.setFiles(null);
  one.run("while True:\n    pass\n");
  /** @type {any[]} */
  const second = [];
  const two = readyPico(engine, { bootrom: rom, firmware, emit: (event) => second.push(event), reportEvery: 5 });
  assert.throws(() => one.advance(0.1), /advance: this Pico has gone to a later test/);
  const told = first.length;
  const after = run(two, second, greet);
  assert.equal(first.length, told, "and it hears no more");
  assert.equal(after.text, before.text);
  assert.deepEqual(after.pins, before.pins);
  assert.deepEqual(after.ended, before.ended);
  assert.equal(second.some((event) => event.screens !== undefined), false, "the little screen is gone");
  assert.ok(before.took > 0.5 && after.took < 0.25, `loaded once: ${before.took} s, then ${after.took} s`);
});
