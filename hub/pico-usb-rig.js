// @ts-check
import { readFileSync } from "node:fs";
import { Simulator, USBCDC } from "rp2040js";

const bootrom = readFileSync(new URL("./circuits/pico/bootrom-b1.bin", import.meta.url));
const firmware = readFileSync(new URL("./circuits/pico/micropython-rp2-pico-v1.29.0.bin", import.meta.url));
const flashStart = 0x10000000;
const cycleNanos = 8;
const serialFaces = [
  { interfaceNumber: 0, alternate: { interfaceClass: 2, interfaceSubclass: 2, interfaceProtocol: 0, endpoints: [{ direction: "in", type: "interrupt", endpointNumber: 1, packetSize: 8 }] } },
  { interfaceNumber: 1, alternate: { interfaceClass: 10, interfaceSubclass: 0, interfaceProtocol: 0, endpoints: [{ direction: "out", type: "bulk", endpointNumber: 2, packetSize: 64 }, { direction: "in", type: "bulk", endpointNumber: 2, packetSize: 64 }] } },
];

/**
 * @param {number[]} from
 * @param {Uint8Array} flash
 */
function machineOf(from, flash) {
  const sim = new Simulator();
  const chip = sim.rp2040;
  chip.logger = /** @type {any} */ ({ debug() {}, info() {}, warn() {}, error() {} });
  chip.loadBootrom(new Uint32Array(bootrom.buffer.slice(bootrom.byteOffset, bootrom.byteOffset + bootrom.byteLength)));
  chip.flash.set(flash);
  const half = (/** @type {number} */ at) => bootrom.readUInt16LE(at);
  /** @type {Record<string, number>} */
  const rom = {};
  for (let at = half(0x14); half(at) !== 0; at += 4) rom[bootrom.toString("latin1", at, at + 2)] = half(at + 2) & ~1;
  const core = /** @type {any} */ (chip.core);
  const back = () => void (core.PC = core.LR & ~1);
  /** @type {Map<number, () => void>} */
  const does = new Map(["IF", "EX", "FC", "CX"].map((name) => [rom[name], back]));
  does.set(rom.RE, () => {
    chip.flash.fill(0xff, core.registers[0], core.registers[0] + core.registers[1]);
    back();
  });
  does.set(rom.RP, () => {
    for (let at = 0; at < core.registers[2]; at += 1) chip.flash[core.registers[0] + at] &= chip.readUint8(core.registers[1] + at);
    back();
  });
  let ended = false;
  for (const part of Object.values(chip.peripherals)) if ("onWatchdogTrigger" in part) /** @type {any} */ (part).onWatchdogTrigger = () => void (ended = true);
  const link = new USBCDC(chip.usbCtrl);
  link.onSerialData = (bytes) => from.push(...bytes);
  core.PC = flashStart;
  return {
    link,
    flash: chip.flash,
    ended: () => ended,
    /** @param {number} ms */
    run(ms) {
      const until = sim.clock.nanos + ms * 1e6;
      while (sim.clock.nanos < until && !ended) {
        const act = does.get(core.PC);
        if (act !== undefined) act();
        if (core.waiting) sim.clock.tick(Math.max(cycleNanos, Math.min(sim.clock.nanosToNextAlarm, until - sim.clock.nanos)));
        else sim.clock.tick(core.executeInstruction() * cycleNanos);
      }
    },
  };
}

export function pluggedIn() {
  /** @type {number[]} */
  const from = [];
  let flash = new Uint8Array(16 * 1024 * 1024).fill(0xff);
  flash.set(firmware);
  let pico = machineOf(from, flash);
  let turn = 0;
  let restarts = 0;
  const claimed = /** @type {number[]} */ ([]);
  /** @type {any[]} */
  let devices = [];
  let running = true;
  const make = () => {
    turn += 1;
    const mine = turn;
    const gone = () => mine !== turn;
    let ready = false;
    const left = () => {
      throw new DOMException("The device was disconnected.", "NetworkError");
    };
    /** @type {any} */
    const device = {
      vendorId: 0x2e8a,
      productId: 0x0005,
      opened: false,
      configuration: { interfaces: serialFaces },
      async open() {
        if (gone()) left();
        device.opened = true;
      },
      async close() {
        device.opened = false;
      },
      selectConfiguration: async () => {},
      claimInterface: async (/** @type {number} */ one) => void claimed.push(one),
      async controlTransferOut(/** @type {{ request: number, value: number, index: number }} */ { request, value, index }) {
        if (request === 0x22 && index === 0) ready = (value & 1) === 1;
        return { status: "ok" };
      },
      async transferIn() {
        while (from.length === 0 || !ready) {
          if (gone() || !device.opened) left();
          await new Promise((done) => setImmediate(done));
        }
        const bytes = new Uint8Array(from.splice(0, 64));
        return { status: "ok", data: new DataView(bytes.buffer) };
      },
      async transferOut(/** @type {number} */ _to, /** @type {Uint8Array} */ bytes) {
        for (const byte of bytes) {
          while (pico.link.txFIFO.full) {
            if (gone() || !device.opened) left();
            await new Promise((done) => setImmediate(done));
          }
          if (gone()) left();
          pico.link.sendSerialByte(byte);
        }
        return { status: "ok", bytesWritten: bytes.length };
      },
    };
    devices = [device];
  };
  make();
  const go = () => {
    if (!running) return;
    pico.run(4);
    if (pico.ended()) {
      restarts += 1;
      flash = pico.flash;
      from.length = 0;
      pico = machineOf(from, flash);
      make();
    }
    setImmediate(go);
  };
  go();
  return {
    usb: { getDevices: async () => devices, requestDevice: async () => devices[0] },
    claimed,
    restarts: () => restarts,
    stop: () => void (running = false),
  };
}
