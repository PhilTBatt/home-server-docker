// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { build } from "esbuild";

const here = new URL(".", import.meta.url).pathname;
const built = await build({ stdin: { contents: 'export { quickSteps } from "./src/circuits/pico-quick.ts"; export { Simulator, USBCDC } from "rp2040js";', resolveDir: here, loader: "ts" }, bundle: true, format: "esm", write: false, logLevel: "silent" });
/** @type {any} */
const { quickSteps, Simulator, USBCDC } = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
const rom = readFileSync(new URL("./circuits/pico/bootrom-b1.bin", import.meta.url));
const bootrom = new Uint32Array(rom.buffer.slice(rom.byteOffset, rom.byteOffset + rom.byteLength));
const firmware = readFileSync(new URL("./circuits/pico/micropython-rp2-pico-v1.29.0.bin", import.meta.url));
const quiet = { debug() {}, info() {}, warn() {}, error() {} };
const flashStart = 0x10000000;
const ramStart = 0x20000000;

function chipWith() {
  const sim = new Simulator();
  sim.rp2040.logger = quiet;
  sim.rp2040.loadBootrom(bootrom);
  sim.rp2040.flash.set(firmware, 0);
  sim.rp2040.core.PC = flashStart;
  return sim;
}

/** @param {any} sim */
function stateOf(sim) {
  const core = sim.rp2040.core;
  return { registers: [...core.registers], flags: [core.N, core.Z, core.C, core.V], cycles: core.cycles, nanos: sim.clock.nanos, waiting: core.waiting, pending: core.pendingInterrupts, status: [core.IPSR, core.PM, core.interruptsUpdated, core.eventRegistered, core.bankedSP] };
}

/** @param {number} seed */
function dice(seed) {
  let at = seed;
  return (/** @type {number} */ most) => {
    at = (at + 0x6d2b79f5) | 0;
    let mix = Math.imul(at ^ (at >>> 15), 1 | at);
    mix = (mix + Math.imul(mix ^ (mix >>> 7), 61 | mix)) ^ mix;
    return ((mix ^ (mix >>> 14)) >>> 0) % most;
  };
}

/** @param {any} sim */
function slowStep(sim) {
  sim.clock.tick(sim.rp2040.core.executeInstruction() * 8);
}

test("every instruction leaves the chip exactly as the library's own reading of it does", () => {
  const roll = dice(41);
  const slow = chipWith();
  const quick = chipWith();
  const steps = quickSteps(quick.rp2040, () => false);
  const edges = [0, 1, 2, 31, 32, 33, 255, 0x7fffffff, 0x80000000, 0x80000001, 0xffffffff, 0xfffffff9];
  const ram = new Uint32Array(64);
  const touched = new Set();
  let known = 0;
  const reads = quick.rp2040.core.executeInstruction.bind(quick.rp2040.core);
  let fellBack = false;
  quick.rp2040.core.executeInstruction = () => {
    fellBack = true;
    return reads();
  };
  const both = [slow, quick];
  for (const { rp2040 } of both) {
    rp2040.peripherals = {};
    for (const part of [rp2040.sio, rp2040.ppb]) Object.assign(part, { readUint32: (/** @type {number} */ offset) => (offset * 2654435761) >>> 0, writeUint32() {} });
  }
  for (let turn = 0; turn < 400_000; turn += 1) {
    let opcode = turn % 65536;
    if (opcode >> 11 === 29 || opcode >> 11 === 31 || (opcode >> 8 === 0xbe) || (opcode >> 8 === 0xde)) opcode = 0xf000 | (opcode & 0x7ff);
    const second = opcode >> 11 === 30 && roll(8) > 0 ? 0xd000 | roll(65536) : roll(65536);
    const inFlash = roll(4) === 0;
    const place = inFlash ? 0x200000 + roll(64) * 2 : 0x20000 + roll(64) * 2;
    const registers = Array.from({ length: 13 }, () => {
      const kind = roll(8);
      if (kind === 0) return edges[roll(edges.length)];
      if (kind === 1) return roll(64);
      if (kind === 2) return flashStart + roll(4096);
      if (kind === 3) return roll(4096) * 4;
      if (kind === 4) return roll(0x10000) * roll(0x10000);
      return ramStart + 0x1000 + roll(256);
    });
    if (roll(200) === 0) registers[roll(8)] = ramStart + 0x42000 - 1 - roll(24);
    const stack = roll(100) === 0 ? ramStart + 0x42000 - 4 * roll(12) : ramStart + 0x1000 + 4 * roll(64);
    const link = roll(4) === 0 ? 0xfffffff9 : flashStart + roll(4096);
    const flags = Array.from({ length: 4 }, () => roll(2) === 0);
    for (let one = 0; one < ram.length; one += 1) ram[one] = roll(3) === 0 ? edges[roll(edges.length)] : roll(0x10000) * roll(0x10000);
    for (const sim of both) {
      const { core, sram, flash16, sramView } = sim.rp2040;
      registers.forEach((value, one) => void (core.registers[one] = value));
      core.registers[13] = stack;
      core.registers[14] = link;
      core.registers[15] = (inFlash ? flashStart : ramStart) + place + (turn % 5 === 0 ? 1 : 0);
      [core.N, core.Z, core.C, core.V] = flags;
      core.waiting = false;
      core.pendingSVCall = false;
      core.interruptsUpdated = false;
      core.PM = false;
      new Uint32Array(sram.buffer, 0x1000, ram.length).set(ram);
      if (inFlash) {
        flash16[place >> 1] = opcode;
        flash16[(place >> 1) + 1] = second;
      } else {
        sramView.setUint16(place, opcode, true);
        sramView.setUint16(place + 2, second, true);
      }
    }
    fellBack = false;
    slowStep(slow);
    assert.equal(steps(Infinity, 1), 1);
    if (!fellBack) {
      known += 1;
      touched.add(opcode >> 6);
    }
    const [wanted, got] = both.map(stateOf);
    const words = (/** @type {any} */ sim) => Buffer.from(sim.rp2040.sram.buffer, 0xf00, 0x300);
    if (words(slow).equals(words(quick)) && JSON.stringify(wanted) === JSON.stringify(got)) continue;
    assert.deepEqual(got, wanted, `${opcode.toString(16)} ${second.toString(16)} at ${place.toString(16)} with ${registers.map((one) => one.toString(16)).join(" ")}`);
    assert.fail(`${opcode.toString(16)} left the memory different`);
  }
  assert.ok(slow.rp2040.sram.every((/** @type {number} */ one, /** @type {number} */ at) => one === quick.rp2040.sram[at]), "all of the memory is the same after every one of them");
  assert.ok(known > 250_000, `the quick way did ${known} of them itself`);
  assert.ok(touched.size > 850, `it knows ${touched.size} of the 1024 kinds`);
});

test("a whole program runs the same, instruction for instruction and to the nanosecond", () => {
  const program = "import machine, time\nled = machine.Pin(25, machine.Pin.OUT)\nseen = []\ntimer = machine.Timer(period=3, callback=lambda t: seen.append(time.ticks_ms()))\nfor turn in range(12):\n    led.toggle()\n    seen.append(turn / 7 * 3.5)\n    time.sleep_ms(2)\nprint(len(seen) > 12, sum(range(300)), '%.4f' % (2 ** 0.5))\n";
  const roll = dice(7);
  const sides = [chipWith(), chipWith()].map((sim) => {
    const side = { sim, text: "", cdc: new USBCDC(sim.rp2040.usbCtrl), sent: 0 };
    side.cdc.onDeviceConnected = () => side.cdc.sendSerialByte(13);
    side.cdc.onSerialData = (/** @type {Uint8Array} */ bytes) => void (side.text += Buffer.from(bytes).toString("latin1"));
    return side;
  });
  const [slow, quick] = sides;
  const steps = quickSteps(quick.sim.rp2040, () => false);
  const typed = Buffer.from(`\x01${program}\x04`, "latin1");
  let done = 0;
  for (let turns = 0; turns < 200_000 && !quick.text.includes("44850"); turns += 1) {
    const most = 1 + roll(3000);
    const core = quick.sim.rp2040.core;
    if (core.waiting) {
      for (const { sim } of sides) sim.clock.tick(sim.clock.nanosToNextAlarm);
    } else {
      const target = quick.sim.clock.nanos + 8 * (1 + roll(6000));
      const did = steps(target, most);
      for (let one = 0; one < did; one += 1) {
        assert.ok(!slow.sim.rp2040.core.waiting && slow.sim.clock.nanos < target, "it goes no further than the library would");
        slowStep(slow.sim);
      }
      if (did < most) assert.ok(core.waiting || quick.sim.clock.nanos >= target, "and stops no sooner");
      done += did;
    }
    if (JSON.stringify(stateOf(quick.sim)) !== JSON.stringify(stateOf(slow.sim))) assert.deepEqual(stateOf(quick.sim), stateOf(slow.sim), `after ${done}`);
    if (!quick.text.includes(">>> ") || quick.sent === typed.length || !quick.cdc.txFIFO.empty) continue;
    for (const side of sides) side.cdc.sendSerialByte(typed[side.sent++]);
  }
  assert.match(quick.text, /True 44850 1\.4142/);
  assert.equal(quick.text, slow.text);
  assert.ok(Buffer.from(quick.sim.rp2040.sram).equals(Buffer.from(slow.sim.rp2040.sram)), "every byte of the memory is the same");
});

test("it stops as soon as it's told to, and says how far it got", () => {
  const sim = chipWith();
  let asked = 0;
  const steps = quickSteps(sim.rp2040, () => {
    asked += 1;
    return true;
  });
  const did = steps(Infinity, 1_000_000);
  assert.ok(did > 0 && did < 1_000_000, String(did));
  assert.equal(asked, 1);
  assert.ok(sim.clock.nanos > 0);
});
